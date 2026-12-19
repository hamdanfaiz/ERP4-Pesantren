import assert from "node:assert/strict";
import { planAccountingAccruals } from "../src/lib/accountingAccrualPlan";

const rules = [
  { id: "old", event: "accrual", status: "approved", effective_on: "2026-01-01" },
  { id: "new", event: "accrual", status: "approved", effective_on: "2026-07-01" },
  { id: "draft", event: "accrual", status: "draft", effective_on: "2026-08-01" },
  { id: "payment", event: "settlement", status: "approved", effective_on: "2026-09-01" },
];
const bill = (id: string, date: string, linked = false) => ({
  source_id: id, source_kind: "bill", source_date: date, linked,
});
assert.deepEqual(planAccountingAccruals(rules, [
  bill("a", "2026-06-30"), bill("b", "2026-09-01"), bill("c", "2025-12-31"),
  bill("d", "2026-02-30"), bill("e", "2026-02-01", true),
  { ...bill("f", "2026-02-01"), source_kind: "ledger" }, bill("g", "2026-02-01"), bill("g", "2026-02-01"),
]).drafts, [
  { sourceId: "a", ruleId: "old", date: "2026-06-30" },
  { sourceId: "b", ruleId: "new", date: "2026-09-01" },
]);
assert.equal(planAccountingAccruals([...rules, { ...rules[1], id: "ambiguous" }], [bill("a", "2026-08-01")]).drafts.length, 0);
const batch = planAccountingAccruals(rules, Array.from({ length: 30 }, (_, i) => bill(String(i).padStart(2, "0"), "2026-06-01")));
assert.equal(batch.drafts.length, 25);
assert.equal(batch.remaining, 5);
console.log("Usulan akrual berdasarkan tanggal dan aturan disetujui lulus.");
