import { useMemo, useState } from "react";
import { boardingOccupancyExport, boardingOccupancyReport } from "../lib/boardingOccupancyReport";
import { normalizeTenantTimeZone, tenantDate } from "../lib/tenantTimeZone";
import type { SupabaseBoardingStudent, SupabaseStructureRecord } from "../services/masterDataApi";
import { downloadAccountingPdf, downloadAccountingWorkbook } from "../utils/accountingReportExport";

export function BoardingOccupancyReport({ students, structures, canExport, timeZone }: {
  students: SupabaseBoardingStudent[]; structures: SupabaseStructureRecord[]; canExport: boolean; timeZone?: string;
}) {
  const report = useMemo(() => boardingOccupancyReport(students, structures), [students, structures]);
  const [error, setError] = useState("");
  const exportReport = async (format: "pdf" | "xlsx") => {
    if (!canExport || !report.rows.length) return;
    const date = tenantDate(new Date(), normalizeTenantTimeZone(timeZone));
    const table = boardingOccupancyExport(report, date);
    setError("");
    try {
      const filename = `kapasitas-kamar-${date}.${format}`;
      if (format === "pdf") await downloadAccountingPdf(table, filename);
      else downloadAccountingWorkbook(table, filename);
    } catch { setError("Laporan belum dapat diunduh. Silakan coba kembali."); }
  };
  return <details className="rounded-xl border border-slate-200 p-4 dark:border-white/10 dark:bg-slate-900">
    <summary className="cursor-pointer font-semibold">Rekap kapasitas kamar</summary>
    <div className="mt-3 space-y-3 text-sm">
      <p>Penempatan santri aktif sesuai cakupan akun. Rekap menunjukkan penempatan saat ini.</p>
      <p>Tanpa kamar · {report.unassigned} | Kamar tidak aktif atau belum terpetakan · {report.unmapped}</p>
      {canExport && <div className="flex gap-2">{(["pdf", "xlsx"] as const).map(format => <button key={format} type="button"
        disabled={!report.rows.length} onClick={() => void exportReport(format)}
        className="rounded-lg border border-slate-300 px-3 py-2 disabled:opacity-50 dark:border-white/15">Unduh {format === "pdf" ? "PDF" : "Excel"}</button>)}</div>}
      {!report.rows.length ? <p>Belum ada kamar aktif dalam cakupan ini.</p> : <div className="overflow-x-auto"><table className="w-full text-left">
        <thead><tr>{["Gedung", "Kamar", "Kapasitas", "Santri terdaftar", "Sisa kapasitas"].map(h => <th key={h} className="border-b p-2">{h}</th>)}</tr></thead>
        <tbody>{report.rows.map(row => <tr key={row.id} className="border-b border-slate-300/30">
          <td className="p-2">{row.building}</td><td className="p-2">{row.room}</td><td className="p-2">{row.capacity ?? "—"}</td>
          <td className="p-2">{row.residents}</td><td className="p-2">{row.available ?? "—"}</td>
        </tr>)}</tbody></table></div>}
      {error && <p role="alert">{error}</p>}
    </div>
  </details>;
}
