import type { SupabaseBoardingStudent, SupabaseStructureRecord } from "../services/masterDataApi";
import { isOperationalBoardingStudent } from "../server/boardingStatus";
import type { ExportTable } from "../utils/accountingReportExport";

type OccupancyRow = { id: string; building: string; room: string; capacity: number | null; residents: number; available: number | null };

/** Current assignments in the authorized snapshot, including empty active rooms. */
export function boardingOccupancyReport(students: SupabaseBoardingStudent[], structures: SupabaseStructureRecord[]) {
  const active = (s: SupabaseStructureRecord) => ["active", "aktif"].includes(String(s.status || "").trim().toLowerCase());
  const buildings = new Map(structures.filter(s => s.category === "Gedung").map(s => [s.id, s.name]));
  const rooms = structures.filter(s => s.category === "Kamar" && active(s));
  const counts = new Map(rooms.map(r => [r.id, 0]));
  let unassigned = 0, unmapped = 0;
  for (const student of students) {
    if (!isOperationalBoardingStudent(student.status)) continue;
    if (!student.roomId) { unassigned++; continue; }
    if (!counts.has(student.roomId)) { unmapped++; continue; }
    counts.set(student.roomId, counts.get(student.roomId)! + 1);
  }
  const rows: OccupancyRow[] = rooms.map(room => {
    const raw = room.capacity;
    const n = raw == null || String(raw).trim() === "" ? NaN : Number(raw);
    const capacity = Number.isSafeInteger(n) && n > 0 ? n : null;
    const residents = counts.get(room.id) || 0;
    return { id: room.id, building: buildings.get(room.parentId || "") || "Belum terpetakan", room: room.name,
      capacity, residents, available: capacity === null ? null : capacity - residents };
  }).sort((a, b) => a.building.localeCompare(b.building, "id-ID") || a.room.localeCompare(b.room, "id-ID") || a.id.localeCompare(b.id));
  return { rows, unassigned, unmapped };
}

export function boardingOccupancyExport(report: ReturnType<typeof boardingOccupancyReport>, date: string): ExportTable {
  const number = (n: number | null) => n === null ? { text: "—" } : { text: String(n), numeric: true };
  return { title: "Rekap kapasitas dan penempatan kamar", subtitle: date + " · Sesuai cakupan akun",
    notes: `Santri tanpa kamar: ${report.unassigned}. Kamar tidak aktif atau belum terpetakan: ${report.unmapped}. Angka negatif menunjukkan kapasitas terlampaui.`,
    headers: ["Gedung", "Kamar", "Kapasitas", "Santri terdaftar", "Sisa kapasitas"],
    rows: report.rows.map(r => [{ text: r.building }, { text: r.room }, number(r.capacity), number(r.residents), number(r.available)]) };
}
