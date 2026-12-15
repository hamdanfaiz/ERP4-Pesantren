import assert from "node:assert/strict";
import { applyPpdbBulkStage, PPDB_BULK_STAGE_LIMIT, type PpdbStage } from "../src/utils/ppdbBulkStage";

const calls: Array<[string, PpdbStage]> = [];
let active = 0;
let peak = 0;
const results = await applyPpdbBulkStage([
  { id: "a", stage: "Registered" },
  { id: "a", stage: "Registered" },
  { id: "b", stage: "Interview" },
  { id: "c", stage: "Registered" },
  { id: "d", stage: "Registered" },
  { id: "e", stage: "Registered" },
  { id: "f", stage: "Registered" },
], "Interview", async (id, stage) => {
  calls.push([id, stage]);
  active++; peak = Math.max(peak, active);
  await new Promise((resolve) => setTimeout(resolve, 5));
  active--;
  if (id === "c") throw new Error("Connection interrupted");
});
assert.deepEqual(results.map((item) => item.outcome), ["saved", "unchanged", "unconfirmed", "saved", "saved", "saved"]);
assert.equal(calls.length, 5, "duplicates and unchanged stages do not create writes");
assert.equal(calls.filter(([id]) => id === "c").length, 1, "an uncertain write is never retried");
assert.ok(calls.every(([, stage]) => stage === "Interview"));
assert.ok(peak <= 4, "concurrency is bounded");
let invalidCalls = 0;
const rejectWrite = async () => { invalidCalls++; };
await assert.rejects(() => applyPpdbBulkStage([{ id: "", stage: "Registered" }], "Interview", rejectWrite));
await assert.rejects(() => applyPpdbBulkStage([{ id: "a", stage: "Registered" }], "invalid" as PpdbStage, rejectWrite));
await assert.rejects(() => applyPpdbBulkStage(
  Array.from({ length: PPDB_BULK_STAGE_LIMIT + 1 }, (_, index) => ({ id: String(index), stage: "Registered" as const })),
  "Interview", rejectWrite,
));
assert.equal(invalidCalls, 0, "invalid requests must fail before any write");
assert.deepEqual(await applyPpdbBulkStage([], "Registered", rejectWrite), []);
console.log("PPDB bulk stage tests passed.");
