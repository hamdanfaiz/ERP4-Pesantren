import React, { useMemo, useState } from "react";
import { buildDonationReceiptReport, DONATION_FUND_LABELS } from "../lib/donationReceiptReport";
import { normalizeTenantTimeZone, tenantDate } from "../lib/tenantTimeZone";
import { downloadAccountingPdf, downloadAccountingWorkbook, type ExportTable } from "../utils/accountingReportExport";

type Receipts = Parameters<typeof buildDonationReceiptReport>[0];
const money = (decimal: string) => {
  const [whole, fraction] = decimal.split(".");
  return "Rp " + BigInt(whole).toLocaleString("id-ID") + (fraction && fraction !== "00" ? "," + fraction : "");
};

export function DonationReceiptReport({ receipts, timeZone }: { receipts: Receipts; timeZone?: string }) {
  const today = tenantDate(new Date(), normalizeTenantTimeZone(timeZone));
  const [from, setFrom] = useState(today.slice(0, 7) + "-01"), [until, setUntil] = useState(today);
  const [error, setError] = useState("");
  const report = useMemo(() => {
    try { return buildDonationReceiptReport(receipts, from, until, timeZone); }
    catch { return null; }
  }, [receipts, from, until, timeZone]);
  const download = async (format: "pdf" | "xlsx") => {
    if (!report) return;
    const table: ExportTable = {
      title: "Laporan Penerimaan Donasi", subtitle: from + " – " + until,
      headers: ["Bulan", "Jenis dana", "Jumlah transaksi", "Nominal (Rp)"],
      rows: report.rows.map(r => [{ text: r.month }, { text: DONATION_FUND_LABELS[r.fund] },
        { text: String(r.count), numeric: true }, { text: r.amount, numeric: true }]),
      summary: ["Transaksi · " + report.count, "Total · " + money(report.total)],
    };
    try {
      setError("");
      if (format === "pdf") await downloadAccountingPdf(table, "penerimaan-donasi-" + until + ".pdf");
      else downloadAccountingWorkbook(table, "penerimaan-donasi-" + until + ".xlsx");
    } catch { setError("Laporan belum dapat diunduh. Silakan coba kembali."); }
  };
  return <details className="rounded-xl border border-slate-200 p-4 dark:border-slate-700">
    <summary className="cursor-pointer font-semibold">Laporan penerimaan donasi</summary>
    <div className="mt-3 flex flex-wrap gap-3">{([["Dari", from, setFrom], ["Sampai", until, setUntil]] as const).map(([label, value, set]) =>
      <label key={label} className="text-sm">{label}<input type="date" value={value} onChange={e => set(e.target.value)}
        className="mt-1 block rounded-lg border bg-transparent p-2" /></label>)}</div>
    {report ? <><p className="mt-3 text-sm">{report.count} transaksi terkonfirmasi · {money(report.total)}</p>
      <div className="mt-2 space-y-1 text-sm">{report.rows.map(row => <p key={row.month + row.fund}>
        {row.month} · {DONATION_FUND_LABELS[row.fund]} · {row.count} transaksi · {money(row.amount)}</p>)}</div>
      <div className="mt-3 flex gap-2"><button type="button" className="rounded-lg border px-3 py-2 text-sm" onClick={() => void download("pdf")}>Unduh PDF</button>
        <button type="button" className="rounded-lg border px-3 py-2 text-sm" onClick={() => void download("xlsx")}>Unduh Excel</button></div></>
      : <p role="alert" className="mt-3 text-sm text-red-600">Periksa rentang tanggal dan catatan penerimaan.</p>}
    {error && <p role="alert">{error}</p>}
  </details>;
}
