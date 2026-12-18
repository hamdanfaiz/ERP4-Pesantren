import assert from "node:assert/strict";
import { boardingReturnDelay } from "../src/lib/boardingReturnTiming";
import { tenantLocalDateTimeToIso } from "../src/lib/tenantTimeZone";

assert.equal(boardingReturnDelay(null, "2026-11-02T10:00:00Z"), null);
assert.equal(boardingReturnDelay("invalid", "2026-11-02T10:00:00Z"), null);
assert.equal(boardingReturnDelay("2026-11-02T10:00:00Z", "2026-11-02T09:59:00Z"), 0);
assert.equal(boardingReturnDelay("2026-11-02T10:00:00Z", "2026-11-02T10:40:59Z"), 40);
assert.equal(tenantLocalDateTimeToIso("2026-11-02T17:00", "Asia/Jakarta"), "2026-11-02T10:00:00.000Z");
console.log("Waktu kembali dan keterlambatan Asrama lulus.");
