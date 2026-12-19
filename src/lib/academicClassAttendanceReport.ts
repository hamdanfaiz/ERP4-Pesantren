import type { ExportTable } from "../utils/accountingReportExport";

export const ACADEMIC_ATTENDANCE_STATUSES = ["Hadir", "Sakit", "Izin", "Alfa", "Terlambat"] as const;
export type AcademicAttendanceStatus = typeof ACADEMIC_ATTENDANCE_STATUSES[number];

// Only counts are exported. Student identifiers and names are never included.
export function academicClassAttendanceReport(
  students: { status: AcademicAttendanceStatus | null }[], date: string, className: string,
): ExportTable {
  const counts = ACADEMIC_ATTENDANCE_STATUSES.map(status => students.filter(student => student.status === status).length);
  const unmarked = students.length - counts.reduce((sum, count) => sum + count, 0);
  return {
    title: "Rekap Kehadiran Kelas",
    subtitle: date + " · " + className,
    notes: "Belum dicatat berarti status kehadiran belum disimpan.",
    headers: [...ACADEMIC_ATTENDANCE_STATUSES, "Belum dicatat", "Total"],
    rows: [[...counts, unmarked, students.length].map(count => ({ text: String(count), numeric: true }))],
  };
}
