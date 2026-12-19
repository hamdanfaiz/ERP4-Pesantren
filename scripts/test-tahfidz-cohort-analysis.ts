import assert from "node:assert/strict";
import { normalizeTahfidzCohortAnalysis, summarizeTahfidzCohort } from "../src/lib/tahfidzCohortAnalysis";

const fixture = {
  tooManyGroups: false, startMonth: "2026-10", endMonth: "2027-04",
  groups: [{ id: "d2000000-0000-4000-8000-000000000301", name: "Halaqah A",
    months: ["2026-10","2026-11","2026-12","2027-01","2027-02","2027-03"].map((month, i) => ({
      month, ayahs: [0, 3, 0, 4, 6, 2][i], students: [0, 1, 0, 2, 2, 1][i],
    })) }],
};
const parsed = normalizeTahfidzCohortAnalysis(fixture);
assert.ok(parsed);
assert.deepEqual(summarizeTahfidzCohort(parsed.groups[0]), {
  totalAyahs: 15, latestAyahs: 2, previousAyahs: 6, change: -4,
});
for (const mutate of [
  (f: typeof fixture) => { f.tooManyGroups = true; },
  (f: typeof fixture) => { f.endMonth = "2027-03"; },
  (f: typeof fixture) => { f.groups[0].months.reverse(); },
  (f: typeof fixture) => { f.groups[0].months[0].students = 1; },
  (f: typeof fixture) => { f.groups.push(f.groups[0]); },
  (f: typeof fixture) => { f.groups[0].months[1].ayahs = -1; },
]) {
  const changed = structuredClone(fixture); mutate(changed);
  assert.equal(normalizeTahfidzCohortAnalysis(changed), null);
}
console.log("Tahfidz cohort analysis checks passed.");
