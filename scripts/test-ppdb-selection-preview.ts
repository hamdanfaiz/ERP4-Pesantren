import assert from "node:assert/strict";
import { rankSelection, selectionScore, validSelectionPolicy } from "../src/lib/ppdbSelectionPreview";

const weights = { exam: 50, interview: 25, religious: 25 };
const full = {
  examScores: { math: 100, science: 80, english: 90, tpa: 90, quran: 90 },
  interviewScores: { academicPotential: 4, personality: 4, communication: 4 },
  religiousScores: { quranFluency: 80, tajweedMastery: 80, worshipPractice: 80 },
};
assert.equal(selectionScore(full, weights), 85);
assert.equal(selectionScore({ ...full, examScores: { math: 100 } }, weights), null);
assert.equal(selectionScore({ ...full, interviewScores: { academicPotential: 0, personality: 4, communication: 4 } }, weights), null);
assert.equal(selectionScore({ examScores: full.examScores }, { exam: 100, interview: 0, religious: 0 }), 90);
assert.equal(validSelectionPolicy({ weights, quota: 0 }), false);
assert.equal(validSelectionPolicy({ weights: { ...weights, exam: 51 }, quota: 2 }), false);
const ranked = rankSelection([
  { id: "b", registrationId: "02", name: "B", workflow: full },
  { id: "a", registrationId: "01", name: "A", workflow: full },
  { id: "c", registrationId: "03", name: "C", workflow: { ...full, examScores: { ...full.examScores, math: 0 } } },
  { id: "d", registrationId: "04", name: "D", workflow: {} },
], { weights, quota: 1 });
assert.deepEqual(ranked.map(x => [x.id, x.rank, x.group]), [
  ["a", 1, "within"], ["b", 1, "within"], ["c", 3, "reserve"], ["d", null, "incomplete"],
]);
console.log("Pratinjau seleksi PPDB lulus.");
