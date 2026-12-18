import React, { useMemo, useState } from "react";
import { accountingFundUtilization } from "../lib/accountingFundUtilization";
import { downloadAccountingPdf, downloadAccountingWorkbook, type ExportTable } from "../utils/accountingReportExport";

type Source = Parameters<typeof accountingFundUtilization>[0] & { startsOn: string; endsOn: string };
export function AccountingFundPeriodReport({ source, fundNames, scope, canExport }: {
  source: Source; fundNames: Record<string, string>; scope: string; canExport: boolean;
}) {
  const [error, setError] = useState("");
  const report = useMemo(() => { try { return accountingFundUtilization(source); } catch { return null; } }, [source]);
  const name = (id: string | null) => id ? fundNames[id] || id : "Tanpa dana";
  const table: ExportTable | null = report?.reconciled ? {
    title: "Penggunaan dana per periode", subtitle: `${source.startsOn} – ${source.endsOn} · ${scope}`,
    notes: "Mutasi penghasilan dan beban dari jurnal terposting sesuai templat. Selisih bukan saldo kas atau saldo dana.",
    headers: ["Dana", "Penghasilan", "Beban", "Selisih"],
    rows: report.rows.map(r => [{ text: name(r.fundId) }, ...[r.income, r.expense, r.difference].map(text => ({ text, numeric: true }))]),
    summary: [`Penghasilan Rp${report.income} · Beban Rp${report.expense}`],
  } : null;
  async function download(format: "pdf" | "xlsx") {
    if (!table || !canExport) return;
    setError("");
    try {
      if (format === "pdf") await downloadAccountingPdf(table, "penggunaan-dana-periode.pdf");
      else downloadAccountingWorkbook(table, "penggunaan-dana-periode.xlsx");
    } catch { setError("Laporan belum dapat diunduh. Silakan coba kembali."); }
  }
  return <section className="space-y-2 rounded-xl border border-slate-300 p-4 dark:border-white/15">
    <h4 className="font-semibold">Penggunaan dana per periode</h4>
    <p className="text-sm text-slate-500">{source.startsOn} – {source.endsOn} · {scope}. Selisih menunjukkan penghasilan dikurangi beban, tanpa menghitung saldo kas.</p>
    {!table ? <p role="status" className="text-sm text-amber-700 dark:text-amber-300">Periksa pemetaan dan pencocokan penghasilan serta beban sebelum mengunduh.</p> : <>
      <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr>{table.headers.map(h => <th key={h} className="p-2">{h}</th>)}</tr></thead>
        <tbody>{table.rows.map((r, i) => <tr key={i} className="border-t border-slate-300 dark:border-white/10">{r.map((c, n) => <td key={n} className="p-2">{c.numeric ? new Intl.NumberFormat("id-ID").format(BigInt(c.text)) : c.text}</td>)}</tr>)}</tbody></table></div>
      {canExport && <div className="flex gap-2">{(["pdf", "xlsx"] as const).map(f => <button key={f} className="rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-white/15" onClick={() => void download(f)}>Unduh {f === "pdf" ? "PDF" : "Excel"}</button>)}</div>}
    </>}
    {error && <p role="alert">{error}</p>}
  </section>;
}
