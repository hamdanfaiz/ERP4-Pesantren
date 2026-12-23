import assert from "node:assert/strict";
import { accountingComparisonVisual, compareAccountingReports, type ReportSnapshot } from "../src/utils/accountingReportComparison";

const previous: ReportSnapshot = {
  templateId: "template", periodId: "old", startsOn: "2026-01-01", unitId: null, fundId: null,
  rows: [{ accountId: "a", fundId: null, code: "100", label: "Kas", section: "asset", movement: "-10", closing: "9007199254740993" },
    { accountId: "b", fundId: "f", code: "200", label: "Utang", section: "liability", movement: "5", closing: "5" }],
};
const current: ReportSnapshot = { ...previous, periodId: "new", startsOn: "2027-01-01", rows: [
  { ...previous.rows[0], movement: "2.00", closing: "9007199254740995" },
  { accountId: "c", fundId: null, code: "300", label: "Dana", section: "net_without", movement: "4", closing: "4" },
] };
const result = compareAccountingReports(current, previous);
assert.deepEqual(result.map((r) => [r.accountId, r.closingDifference]), [["a", "2"], ["b", "-5"], ["c", "4"]]);
assert.equal(result[0].currentMovement, "2");
assert.equal(result[1].currentClosing, "0");
const visual = accountingComparisonVisual(result, { f: "Dana pendidikan" })!;
assert.deepEqual(visual.series.points.map(p => [p.label, p.amount]), [["200 · Utang · Dana pendidikan", "-5"], ["300 · Dana", "4"], ["100 · Kas", "2"]]);
assert.ok(visual.series.zero > 0 && visual.series.zero < 100);
assert.equal(accountingComparisonVisual(result.map(r => ({ ...r, closingDifference: "0" }))), null);
const many = Array.from({ length: 12 }, (_, i) => ({ ...result[0], accountId: String(i), code: String(i), closingDifference: String(i) }));
assert.deepEqual(accountingComparisonVisual(many)?.series.points.map(p => p.amount), ["11", "10", "9", "8", "7", "6", "5", "4"]);
for (const mismatch of [{ templateId: "other" }, { unitId: "unit" }, { fundId: "fund" }, { periodId: "old" }]) {
  assert.throws(() => compareAccountingReports({ ...current, ...mismatch }, previous), /Pilih dua periode/);
}
assert.throws(() => compareAccountingReports({ ...current, rows: [{ ...current.rows[0], closing: "1.2" }] }, previous), /Nominal/);
console.log("Accounting report comparison checks passed.");
