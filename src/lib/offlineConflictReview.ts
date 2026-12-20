import type { OfflineOperation } from "./offlineOutbox";
import { isCalendarDate } from "../utils/businessDate";

export const offlineOperationLabels: Record<OfflineOperation, string> = {
  tahfidz: "Setoran Tahfidz",
  tahsin: "Catatan Tahsin",
  "boarding-attendance": "Kehadiran Asrama",
  "boarding-permit": "Permohonan Izin Asrama",
  "boarding-discipline": "Kedisiplinan Asrama",
  "academic-journal": "Jurnal Akademik",
  "academic-assessment": "Penilaian Akademik",
  "academic-class-attendance": "Kehadiran Kelas",
  "hris-attendance": "Kehadiran Pegawai",
  "library-circulation": "Sirkulasi Perpustakaan",
  "lms-submission": "Pengumpulan Tugas",
  "communication-ticket": "Tiket Layanan",
  "finance-expense": "Pengajuan Pengeluaran",
};

// Only calendar dates are projected. Free text, personal identifiers and attachments stay encrypted.
export function describeOfflineConflict(kind: OfflineOperation, record: Record<string, unknown>) {
  const fields: Partial<Record<OfflineOperation, string>> = {
    "boarding-attendance": "attendanceDate", "boarding-permit": "startDate",
    "boarding-discipline": "incidentDate", "academic-journal": "date", "academic-class-attendance": "date", "hris-attendance": "workDate",
    "finance-expense": "expenseDate",
  };
  const field = fields[kind];
  const date = field && isCalendarDate(record[field]) ? record[field] as string : null;
  return { operation: offlineOperationLabels[kind], date };
}
