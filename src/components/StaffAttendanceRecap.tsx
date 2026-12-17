import React, { useMemo, useState } from "react";
import { buildStaffAttendanceRecap, validAttendanceRange, type StaffAttendanceEmployee, type StaffAttendanceRecord } from "../lib/staffAttendanceRecap";
import { downloadTransferCsv } from "../utils/dataTransferCsv";
import { downloadAccountingPdf, downloadAccountingWorkbook, type ExportTable } from "../utils/accountingReportExport";

type Unit = { id: string; name: string };
const fieldClass = "mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-white/10 dark:bg-slate-900";

export function StaffAttendanceRecap({ employees, records, units, today }: {
  employees: StaffAttendanceEmployee[]; records: StaffAttendanceRecord[]; units: Unit[]; today: string;
}) {
  const [start, setStart] = useState(today.slice(0, 7) + "-01");
  const [end, setEnd] = useState(today);
  const [unitId, setUnitId] = useState("");
  const [exportError, setExportError] = useState("");
  const valid = validAttendanceRange(start, end);
  const rows = useMemo(() => buildStaffAttendanceRecap(employees, records, start, end, unitId), [employees, records, start, end, unitId]);
  const unitNames = new Map(units.map((unit) => [unit.id, unit.name]));
  const exportRows = () => {
    if (!valid) return;
    const headers = ["Nomor pegawai", "Nama", "Unit", "Hadir", "Terlambat", "Jarak jauh", "Tidak hadir", "Cuti", "Total catatan"];
    downloadTransferCsv("rekap-kehadiran-pegawai-" + start + "-" + end + ".csv", headers, rows.map((row) => ({
      "Nomor pegawai": row.employeeNumber, "Nama": row.fullName, "Unit": unitNames.get(row.organizationUnitId || "") || "",
      "Hadir": row.present, "Terlambat": row.late, "Jarak jauh": row.remote, "Tidak hadir": row.absent,
      "Cuti": row.leave, "Total catatan": row.total,
    })));
  };
  const exportReport = async (format: "pdf" | "xlsx") => {
    if (!valid || !rows.length) return;
    const table: ExportTable = {
      title: "Rekap Kehadiran Pegawai",
      subtitle: start + " – " + end + " · " + (unitNames.get(unitId) || "Semua unit"),
      notes: "Jumlah mengikuti catatan kehadiran yang tersedia. Hari tanpa catatan tidak dihitung sebagai tidak hadir.",
      headers: ["Nomor pegawai", "Nama", "Unit", "Hadir", "Terlambat", "Jarak jauh", "Tidak hadir", "Cuti", "Total"],
      rows: rows.map(row => [{ text: row.employeeNumber }, { text: row.fullName }, { text: unitNames.get(row.organizationUnitId || "") || "—" },
        ...[row.present, row.late, row.remote, row.absent, row.leave, row.total].map(n => ({ text: String(n), numeric: true }))]),
    };
    try {
      setExportError("");
      const filename = "rekap-kehadiran-pegawai-" + start + "-" + end;
      if (format === "pdf") await downloadAccountingPdf(table, filename + ".pdf");
      else downloadAccountingWorkbook(table, filename + ".xlsx");
    } catch { setExportError("Laporan belum dapat diunduh. Silakan coba kembali."); }
  };
  return <section className="space-y-4 border-t border-slate-200 pt-5 dark:border-white/10">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><h3 className="font-semibold text-slate-900 dark:text-white">Rekap kehadiran pegawai</h3>
        <p className="text-sm text-slate-500">Jumlah berdasarkan catatan pada rentang tanggal yang dipilih.</p></div>
      <div className="flex flex-wrap gap-2">{(["pdf", "xlsx"] as const).map(format => <button key={format} type="button"
        onClick={() => void exportReport(format)} disabled={!valid || !rows.length} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold disabled:opacity-50 dark:border-white/10">Unduh {format === "pdf" ? "PDF" : "Excel"}</button>)}
        <button type="button" onClick={exportRows} disabled={!valid || !rows.length} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold disabled:opacity-50 dark:border-white/10">Ekspor CSV</button></div>
    </div>
    {exportError && <p role="alert" className="text-sm text-red-600">{exportError}</p>}
    <div className="grid gap-3 sm:grid-cols-3">
      <label className="text-sm">Dari<input type="date" value={start} onChange={(event) => setStart(event.target.value)} className={fieldClass} /></label>
      <label className="text-sm">Sampai<input type="date" value={end} onChange={(event) => setEnd(event.target.value)} className={fieldClass} /></label>
      <label className="text-sm">Unit<select value={unitId} onChange={(event) => setUnitId(event.target.value)} className={fieldClass}><option value="">Semua unit</option>{units.map((unit) => <option key={unit.id} value={unit.id}>{unit.name}</option>)}</select></label>
    </div>
    {!valid ? <p role="alert" className="text-sm text-amber-700 dark:text-amber-300">Pilih rentang tanggal yang valid, maksimal 366 hari.</p> :
      !rows.length ? <p className="text-sm text-slate-500">Belum ada pegawai dalam cakupan ini.</p> :
      <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-white/10"><table className="w-full min-w-[680px] text-left text-sm">
        <thead className="bg-slate-50 text-xs text-slate-600 dark:bg-white/5 dark:text-slate-300"><tr>{["Pegawai", "Hadir", "Terlambat", "Jarak jauh", "Tidak hadir", "Cuti", "Total"].map((label) => <th key={label} className="px-3 py-2">{label}</th>)}</tr></thead>
        <tbody className="divide-y divide-slate-100 dark:divide-white/5">{rows.map((row) => <tr key={row.id}>
          <td className="px-3 py-2 font-medium">{row.fullName} <span className="text-xs text-slate-500">{row.employeeNumber}</span></td>
          {[row.present, row.late, row.remote, row.absent, row.leave, row.total].map((count, index) => <td key={index} className="px-3 py-2">{count}</td>)}
        </tr>)}</tbody>
      </table></div>}
  </section>;
}
