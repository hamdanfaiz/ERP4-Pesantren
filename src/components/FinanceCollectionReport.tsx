import React, { useMemo, useState } from "react";
import { buildFinanceCollections } from "../lib/financeCollections";
import { normalizeTenantTimeZone, tenantDate } from "../lib/tenantTimeZone";
import { downloadAccountingPdf, downloadAccountingWorkbook, type ExportTable } from "../utils/accountingReportExport";

type Ledger = Parameters<typeof buildFinanceCollections>[0];
type Bills = Parameters<typeof buildFinanceCollections>[1];
const money = (n: number) => new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(n);

export function FinanceCollectionReport({ ledger, bills, date, timeZone, unit }: {
  ledger: Ledger; bills: Bills; date: string; timeZone?: string; unit: string;
}) {
  const [from, setFrom] = useState(date.slice(0, 7) + "-01");
  const [until, setUntil] = useState(date);
  const [error, setError] = useState("");
  const dateFields: [string, string, (value: string) => void][] = [["Dari", from, setFrom], ["Sampai", until, setUntil]];
  const report = useMemo(() => {
    try { return buildFinanceCollections(ledger, bills, from, until, d => tenantDate(d, normalizeTenantTimeZone(timeZone))); }
    catch { return null; }
  }, [ledger, bills, from, until, timeZone]);
  const exportFile = async (format: "pdf" | "xlsx") => {
    if (!report) return;
    const table: ExportTable = {
      title: "Laporan Penerimaan Tagihan", subtitle: from + " – " + until + " · " + unit,
      headers: ["Tanggal", "Santri / calon santri", "Jenis", "Periode", "Unit", "Nominal (Rp)"],
      rows: report.rows.map(r => [{ text: r.date }, { text: r.student }, { text: r.fee }, { text: r.period },
        { text: r.unitName || "—" }, { text: String(r.amount), numeric: true }]),
      summary: [...report.totals.map(([fee, amount]) => fee + " · " + money(amount)), "Total · " + money(report.total)],
    };
    try {
      setError("");
      if (format === "pdf") await downloadAccountingPdf(table, "penerimaan-tagihan-" + until + ".pdf");
      else downloadAccountingWorkbook(table, "penerimaan-tagihan-" + until + ".xlsx");
    } catch { setError("Laporan belum dapat diunduh. Silakan coba kembali."); }
  };
  return <details className="m-3 rounded-xl border border-slate-200 p-4 dark:border-slate-700">
    <summary className="cursor-pointer font-semibold">Laporan penerimaan tagihan</summary>
    <div className="mt-3 flex flex-wrap gap-3">{dateFields.map(([label, value, change]) =>
      <label key={label} className="text-sm">{label}<input type="date" value={value}
        onChange={e => change(e.target.value)} className="mt-1 block rounded-lg border bg-transparent p-2" /></label>)}</div>
    {report ? <>
      <p className="mt-3 text-sm">{unit} · {report.rows.length} penerimaan · {money(report.total)}</p>
      <div className="mt-2 grid gap-2 sm:grid-cols-3">{report.totals.map(([fee, amount]) => <div key={fee} className="rounded-lg bg-slate-100 p-3 dark:bg-slate-800">
        <p className="text-xs text-slate-500">{fee}</p><p className="font-semibold">{money(amount)}</p></div>)}</div>
      <div className="mt-3 flex gap-2"><button type="button" onClick={() => void exportFile("pdf")} className="rounded-lg border px-3 py-2 text-sm">Unduh PDF</button>
        <button type="button" onClick={() => void exportFile("xlsx")} className="rounded-lg border px-3 py-2 text-sm">Unduh Excel</button></div>
    </> : <p role="alert" className="mt-2 text-sm text-red-600">Periksa rentang tanggal dan catatan penerimaan.</p>}
    {error && <p role="alert" className="mt-2 text-sm text-red-600">{error}</p>}
  </details>;
}
