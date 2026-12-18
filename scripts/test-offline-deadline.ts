import assert from "node:assert/strict";
import { withOfflineDeadline } from "../src/lib/offlineDeadline";

assert.equal(await withOfflineDeadline(async () => 201, 1000), 201);
await assert.rejects(withOfflineDeadline(async () => { throw new Error("network"); }, 1000), /network/);
let signal: AbortSignal | undefined;
await assert.rejects(withOfflineDeadline(s => {
  signal = s;
  return new Promise<number>(() => {});
}, 15), /Waktu sinkronisasi/);
assert.equal(signal?.aborted, true);
console.log("Batas waktu sesi dan pengiriman offline lulus.");
