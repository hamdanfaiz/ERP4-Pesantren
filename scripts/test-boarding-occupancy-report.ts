import assert from "node:assert/strict";
import { boardingOccupancyExport, boardingOccupancyReport } from "../src/lib/boardingOccupancyReport";
import type { SupabaseBoardingStudent, SupabaseStructureRecord } from "../src/services/masterDataApi";

const room = (id: string, capacity: number | undefined, status = "Active"): SupabaseStructureRecord =>
  ({ id, name: id, category: "Kamar", parentId: "building", capacity, status });
const student = (id: string, roomId: string | null, status = "Active") => ({ id, roomId, status }) as SupabaseBoardingStudent;
const result = boardingOccupancyReport([
  student("s1", "r1"), student("s2", "r1"), student("s3", null), student("s4", "missing"),
  student("s5", "r2", "Alumni"), student("s6", "inactive"),
], [{ id: "building", name: "Gedung A", category: "Gedung", status: "Active" },
  room("r1", 1), room("r2", undefined), room("inactive", 10, "Inactive")]);
assert.deepEqual(result.rows.map(r => [r.id, r.building, r.capacity, r.residents, r.available]),
  [["r1", "Gedung A", 1, 2, -1], ["r2", "Gedung A", null, 0, null]]);
assert.equal(result.unassigned, 1);
assert.equal(result.unmapped, 2);
const exported = boardingOccupancyExport(result, "2026-12-21");
assert.equal(exported.rows.length, 2);
assert.deepEqual(exported.rows[0][4], { text: "-1", numeric: true });
assert.ok(!JSON.stringify(exported).includes("s1"));
assert.equal(boardingOccupancyReport([], []).rows.length, 0);
console.log("Rekap kapasitas kamar lulus.");
