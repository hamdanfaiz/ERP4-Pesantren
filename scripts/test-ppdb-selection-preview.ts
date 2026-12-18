import assert from "node:assert/strict";
import { rankSelection, selectionCandidateQuery, selectionScore, validSelectionPolicy } from "../src/lib/ppdbSelectionPreview";

const weights = { exam: 50, interview: 25, religious: 25 };
const tenant = "e5200000-0000-4000-8000-000000000009";
const grade = "e5200000-0000-4000-8000-000000000010";
const candidate = "e5200000-0000-4000-8000-000000000011";
const page = new URLSearchParams(selectionCandidateQuery(tenant, grade, {
  createdAt: "2026-12-18T10:33:55.123456+00:00", id: candidate,
}));
assert.equal(page.get("tenant_id"), "eq." + tenant);
assert.equal(page.get("grade_level_reference_id"), "eq." + grade);
assert.equal(page.get("stage"), "neq.Rejected");
assert.ok(page.get("or")?.includes("id.lt." + candidate));
assert.throws(() => selectionCandidateQuery(tenant, grade, { createdAt: "invalid", id: candidate }));
assert.throws(() => selectionCandidateQuery(tenant, "grade-name", null));
const track = "e5200000-0000-4000-8000-000000000012";
assert.equal(new URLSearchParams(selectionCandidateQuery(tenant, grade, null, track)).get("selection_track_id"), "eq." + track);
assert.throws(() => selectionCandidateQuery(tenant, grade, null, "free-text"));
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
  ["a", 1, "review"], ["b", 1, "review"], ["c", 3, "reserve"], ["d", null, "incomplete"],
]);
assert.deepEqual(rankSelection([
  { id: "a", registrationId: "01", name: "A", workflow: full },
  { id: "b", registrationId: "02", name: "B", workflow: full },
  { id: "c", registrationId: "03", name: "C", workflow: { ...full, examScores: { ...full.examScores, math: 0 } } },
], { weights, quota: 2 }).map(x => x.group), ["within", "within", "reserve"]);
console.log("Pratinjau seleksi PPDB lulus.");
