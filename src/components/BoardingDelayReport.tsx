import React, { useMemo, useState } from "react";
import type { BoardingPermit } from "../services/boardingPermitsApi";
import { boardingLateReturnReport } from "../lib/boardingLateReturnReport";
import { tenantDate } from "../lib/tenantTimeZone";
import { downloadAccountingPdf, downloadAccountingWorkbook, type ExportTable } from "../utils/accountingReportExport";

export function BoardingDelayReport({ permits, timeZone, canExport }: { permits: BoardingPermit[]; timeZone: string; canExport: boolean }) {
  const today = tenantDate(new Date(), timeZone);
  const [from, setFrom] = useState(today.slice(0, 7) + "-01");
  const [until, setUntil] = useState(today);
  const [error, setError] = useState("");
  const report = useMemo(() => boardingLateReturnReport(permits, from, until, timeZone), [permits, from, until, timeZone]);
  const valid = Boolean(from && until && from <= until);
  const exportReport = async (format: "pdf" | "xlsx") => {
    if (!valid || !report.rows.length || !canExport) return;
    const table: ExportTable = {
      title: "Rekap keterlambatan kembali santri", subtitle: `${from} s.d. ${until} · ${timeZone}`,
      notes: `Catatan tanpa waktu lengkap tidak dihitung. ${report.unknownTiming} catatan waktu tidak lengkap pada data yang dimuat.`,
      headers: ["Santri", "NIS", "Kembali tercatat", "Terlambat", "Menit terlambat"],
      rows: report.rows.map(r => [{ text: r.name }, { text: r.nis }, ...[r.returns, r.lateReturns, r.lateMinutes].map(n => ({ text: String(n), numeric: true }))]),
    };
    setError("");
    try {
      const filename = `rekap-keterlambatan-${from}-${until}.${format}`;
      if (format === "pdf") await downloadAccountingPdf(table, filename);
      else downloadAccountingWorkbook(table, filename);
    } catch { setError("Laporan belum dapat diunduh. Silakan coba kembali."); }
  };
  return <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-slate-900">
    <div><h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">Rekap keterlambatan per santri</h2>
      <p className="text-sm text-slate-600 dark:text-slate-400">Berdasarkan tanggal kembali dan waktu yang tercatat.</p></div>
    <div className="flex flex-wrap items-end gap-3 text-sm">
      {[["Dari", from, setFrom], ["Sampai", until, setUntil]].map(([label, value, setter]) =>
        <label key={String(label)} className="grid gap-1">{String(label)}<input type="date" value={String(value)}
          onChange={e => (setter as React.Dispatch<React.SetStateAction<string>>)(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 dark:border-white/15 dark:bg-slate-900" /></label>)}
      {canExport && (["pdf", "xlsx"] as const).map(format => <button key={format} type="button" disabled={!valid || !report.rows.length}
        onClick={() => void exportReport(format)} className="rounded-lg border border-slate-300 px-3 py-2 font-medium disabled:opacity-50 dark:border-white/15">Unduh {format === "pdf" ? "PDF" : "Excel"}</button>)}
    </div>
    {!valid ? <p role="status">Pilih rentang tanggal yang valid.</p> : report.rows.length === 0 ? <p className="text-sm text-slate-500">Belum ada catatan waktu lengkap pada periode ini.</p> :
      <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr>{["Santri", "NIS", "Kembali", "Terlambat", "Menit terlambat"].map(h => <th key={h} className="border-b border-slate-300 p-2">{h}</th>)}</tr></thead>
      <tbody>{report.rows.map(r => <tr key={r.studentId} className="border-b border-slate-200 dark:border-white/10"><td className="p-2">{r.name}</td><td className="p-2">{r.nis || "—"}</td><td className="p-2">{r.returns}</td><td className="p-2">{r.lateReturns}</td><td className="p-2">{r.lateMinutes}</td></tr>)}</tbody></table></div>}
    {report.unknownTiming > 0 && <p className="text-sm text-amber-700 dark:text-amber-300">{report.unknownTiming} catatan pada data yang dimuat tidak memiliki waktu lengkap dan tidak dihitung.</p>}
    {error && <p role="alert" className="text-sm text-rose-700 dark:text-rose-300">{error}</p>}
  </section>;
}
