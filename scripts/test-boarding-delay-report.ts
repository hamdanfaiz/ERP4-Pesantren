import assert from "node:assert/strict";
import { boardingLateReturnReport } from "../src/lib/boardingLateReturnReport";
import type { BoardingPermit } from "../src/services/boardingPermitsApi";

const base: BoardingPermit = { id: "1", studentId: "s1", santriName: "A", nis: "001", roomId: "r", room: "R",
  type: "Pulang", reason: "", startDate: "2026-12-01", endDate: "2026-12-02", status: "Returned", createdAt: "2026-12-01",
  expectedReturnAt: "2026-12-01T17:00:00Z", returnedAt: "2026-12-01T17:42:59Z" };
const rows = [base, base, { ...base, id: "2", returnedAt: "2026-12-01T16:00:00Z" },
  { ...base, id: "3", studentId: "s2", santriName: "B", expectedReturnAt: null },
  { ...base, id: "4", status: "Active" }, { ...base, id: "5", returnedAt: "invalid" },
  { ...base, id: "6", studentId: "s3", santriName: "C", returnedAt: "2026-12-01T18:00:00Z" }];
const result = boardingLateReturnReport(rows, "2026-12-02", "2026-12-02", "Asia/Jakarta");
assert.deepEqual(result.rows.map(r => [r.studentId, r.returns, r.lateReturns, r.lateMinutes]), [["s3", 1, 1, 60], ["s1", 1, 1, 42]]);
assert.equal(result.unknownTiming, 2);
assert.equal(boardingLateReturnReport(rows, "2026-12-01", "2026-12-01", "Asia/Jakarta").rows[0].returns, 1);
assert.equal(boardingLateReturnReport(rows, "2026-12-03", "2026-12-01", "Asia/Jakarta").rows.length, 0);
console.log("Rekap keterlambatan Asrama lulus.");
