import assert from "node:assert/strict";
import { donationReceiptDay, planAccountingDonations } from "../src/lib/accountingDonationPlan";

const campaigns = [{ id: "c", fundType: "zakat" }, { id: "w", fundType: "waqf" }];
const rule = { id: "old", campaign_id: "c", payment_method: "cash", effective_on: "2026-01-01", status: "approved" };
const rules = [rule, { ...rule, id: "new", effective_on: "2026-07-01" },
  { ...rule, id: "draft", effective_on: "2026-08-01", status: "draft" }];
const receipt = (id: string, received_at: string) => ({
  id, received_at, campaign_id: "c", payment_method: "cash", fund_type: "zakat",
  status: "confirmed", linked: false, amount: "1000.00",
});
assert.equal(donationReceiptDay("2026-06-30T18:00:00Z"), "2026-07-01");
assert.equal(donationReceiptDay("2026-02-30T12:00:00Z"), null);
assert.equal(donationReceiptDay("2026-06-30T12:00:00"), null);
assert.deepEqual(planAccountingDonations(rules, [
  receipt("a", "2026-06-30T12:00:00Z"), receipt("b", "2026-06-30T18:00:00Z"),
  receipt("c", "2025-12-01T00:00:00Z"), { ...receipt("d", "2026-06-01T00:00:00Z"), linked: true },
  { ...receipt("e", "2026-06-01T00:00:00Z"), fund_type: "waqf" },
  { ...receipt("f", "2026-06-01T00:00:00Z"), status: "voided" },
  { ...receipt("g", "2026-06-01T00:00:00Z"), amount: "10.5" },
  receipt("h", "2026-06-01T00:00:00Z"), receipt("h", "2026-06-01T00:00:00Z"),
], campaigns).drafts, [
  { sourceId: "a", ruleId: "old", date: "2026-06-30" },
  { sourceId: "b", ruleId: "new", date: "2026-07-01" },
]);
assert.equal(planAccountingDonations([...rules, { ...rules[1], id: "ambiguous" }],
  [receipt("a", "2026-08-01T00:00:00Z")], campaigns).drafts.length, 0);
const batch = planAccountingDonations(rules, Array.from({ length: 30 }, (_, i) =>
  receipt(String(i), "2026-06-01T00:00:00Z")), campaigns);
assert.equal(batch.drafts.length, 25);
assert.equal(batch.remaining, 5);
console.log("Usulan jurnal donasi berdasarkan aturan disetujui lulus.");
