import type { BoardingAttendanceRecord } from "../services/boardingAttendanceApi";
import type { ExportTable } from "../utils/accountingReportExport";

// The recap contains room totals only. Student names and identifiers are excluded.
export function boardingAttendanceReport(records: BoardingAttendanceRecord[], date: string): ExportTable {
  const rooms = new Map<string, { name: string; present: number; absent: number; unmarked: number }>();
  for (const record of records) {
    const name = record.room || "Belum ditempatkan";
    const key = record.roomId || "label:" + name;
    const room = rooms.get(key) || { name, present: 0, absent: 0, unmarked: 0 };
    if (record.status === "Hadir") room.present++;
    else if (record.status === "Ghaib") room.absent++;
    else room.unmarked++;
    rooms.set(key, room);
  }
  const text = (value: string) => ({ text: value });
  const count = (value: number) => ({ text: String(value), numeric: true });
  return {
    title: "Rekap Kehadiran Malam Santri",
    subtitle: date + " · Sesuai daftar yang ditampilkan",
    notes: "Belum ditandai berarti status kehadiran belum dicatat.",
    headers: ["Kamar", "Hadir", "Ghaib", "Belum ditandai", "Total"],
    rows: [...rooms.values()].sort((a, b) => a.name.localeCompare(b.name, "id-ID")).map(room => [
      text(room.name), count(room.present), count(room.absent), count(room.unmarked), count(room.present + room.absent + room.unmarked),
    ]),
  };
}
