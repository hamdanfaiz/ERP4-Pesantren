import React, { useMemo, useState } from "react";
import { buildFinanceDiscountReport } from "../lib/financeDiscountReport";
import { downloadAccountingPdf, downloadAccountingWorkbook, type ExportTable } from "../utils/accountingReportExport";

type Bills = Parameters<typeof buildFinanceDiscountReport>[0];
const money = (n: string) => "Rp" + BigInt(n).toLocaleString("id-ID");
const reasonLabel = (r: string) => r === "scholarship" ? "Beasiswa" : "Diskon";

export function FinanceDiscountReport({ bills, date, unit }: { bills: Bills; date: string; unit: string }) {
  const [from, setFrom] = useState(date.slice(0, 7) + "-01");
  const [until, setUntil] = useState(date);
  const [error, setError] = useState("");
  const report = useMemo(() => {
    try { return buildFinanceDiscountReport(bills, from, until); } catch { return null; }
  }, [bills, from, until]);
  async function exportFile(format: "pdf" | "xlsx") {
    if (!report?.count) return;
    const table: ExportTable = {
      title: "Laporan Potongan dan Beasiswa Tagihan", subtitle: from + " – " + until + " · " + unit,
      notes: "Berdasarkan tanggal penerbitan tagihan. Tidak memuat identitas santri.",
      headers: ["Bulan", "Unit", "Jenis", "Jumlah", "Nominal awal (Rp)", "Potongan (Rp)", "Bersih (Rp)"],
      rows: report.rows.map(r => [{ text: r.month }, { text: r.unit }, { text: reasonLabel(r.reason) },
        { text: String(r.count), numeric: true }, { text: r.gross, numeric: true },
        { text: r.discount, numeric: true }, { text: r.net, numeric: true }]),
      summary: ["Nominal awal · " + money(report.gross), "Potongan · " + money(report.discount), "Bersih · " + money(report.net)],
    };
    try {
      setError("");
      if (format === "pdf") await downloadAccountingPdf(table, "potongan-tagihan-" + until + ".pdf");
      else downloadAccountingWorkbook(table, "potongan-tagihan-" + until + ".xlsx");
    } catch { setError("Laporan belum dapat diunduh. Silakan coba kembali."); }
  }
  return <details open className="rounded-xl border border-slate-200 p-4 dark:border-slate-700">
    <summary className="cursor-pointer font-semibold">Laporan potongan dan beasiswa</summary>
    <div className="mt-3 flex flex-wrap gap-3">{([["Dari", from, setFrom], ["Sampai", until, setUntil]] as const).map(([label, value, change]) =>
      <label key={label} className="text-sm">{label}<input type="date" value={value} onChange={e => change(e.target.value)}
        className="mt-1 block rounded-lg border bg-transparent p-2" /></label>)}</div>
    {report ? <>
      <p className="mt-3 text-sm">{unit} · {report.count} tagihan · Potongan {money(report.discount)}</p>
      <div className="mt-2 grid gap-2 sm:grid-cols-3">{report.rows.map(r =>
        <div key={JSON.stringify([r.month, r.unit, r.reason])} className="rounded-lg bg-slate-100 p-3 dark:bg-slate-800">
          <p className="text-xs text-slate-500">{r.month} · {r.unit} · {reasonLabel(r.reason)}</p>
          <p className="font-semibold">{money(r.discount)}</p><p className="text-xs">{r.count} tagihan</p>
        </div>)}</div>
      <div className="mt-3 flex gap-2">{(["pdf", "xlsx"] as const).map(format => <button key={format} type="button"
        disabled={!report.count} onClick={() => void exportFile(format)} className="rounded-lg border px-3 py-2 text-sm disabled:opacity-50">
        Unduh {format === "pdf" ? "PDF" : "Excel"}</button>)}</div>
    </> : <p role="alert" className="mt-2 text-sm text-red-600">Periksa rentang tanggal dan rincian potongan.</p>}
    {error && <p role="alert" className="mt-2 text-sm text-red-600">{error}</p>}
  </details>;
}
