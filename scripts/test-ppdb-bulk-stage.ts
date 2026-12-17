import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { PpdbStageBoard } from "../src/components/PpdbStageBoard";
import { applyPpdbBulkStage, groupPpdbCandidatesByStage, PPDB_BULK_STAGE_LIMIT, PPDB_STAGES, type PpdbStage } from "../src/utils/ppdbBulkStage";

const board = groupPpdbCandidatesByStage([
  { id: "a", stage: "Registered" as const },
  { id: "b", stage: "Interview" as const },
  { id: "c", stage: "Registered" as const },
]);
assert.deepEqual(Object.keys(board), [...PPDB_STAGES]);
assert.deepEqual(board.Registered.map((candidate) => candidate.id), ["a", "c"]);
assert.deepEqual(board.Interview.map((candidate) => candidate.id), ["b"]);
assert.equal(board.Accepted.length, 0);

const labels = Object.fromEntries(PPDB_STAGES.map((stage) => [stage, stage])) as Record<PpdbStage, string>;
const cards = Array.from({ length: 26 }, (_, index) => ({
  id: String(index), registrationId: `PPDB-${index}`, name: `Calon ${index}`, stage: "Registered" as const,
}));
const renderBoard = (canMove: boolean) => renderToStaticMarkup(React.createElement(PpdbStageBoard, {
  candidates: cards, labels, canMove, onMove: () => {},
}));
assert.doesNotMatch(renderBoard(false), /<select|draggable="true"/, "read-only boards cannot move candidates");
const editableBoard = renderBoard(true);
assert.match(editableBoard, /<select/, "keyboard-accessible moves are available to authorized users");
assert.match(editableBoard, /Tampilkan 25 berikutnya/);
assert.doesNotMatch(editableBoard, /PPDB-25<\/div>/, "large columns render incrementally");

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
