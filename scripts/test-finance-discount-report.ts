import assert from "node:assert/strict";
import { buildFinanceDiscountReport } from "../src/lib/financeDiscountReport";

const bills = [
  { id: "a", date: "2026-12-01", unitName: "Unit A", amount: 75000, discount: { grossAmount: 100000, amount: 25000, reason: "scholarship" } },
  { id: "b", date: "2026-12-18", unitName: "Unit A", amount: 80000, discount: { grossAmount: 100000, amount: 20000, reason: "discount" } },
  { id: "c", date: "2026-11-30", amount: 10 },
  { id: "d", date: "2027-01-01", amount: 50, discount: { grossAmount: 100, amount: 50, reason: "discount" } },
];
const result = buildFinanceDiscountReport(bills, "2026-12-01", "2026-12-31");
assert.equal(result.count, 2);
assert.equal(result.gross, "200000");
assert.equal(result.discount, "45000");
assert.equal(result.net, "155000");
assert.equal(result.rows.length, 2);
assert.throws(() => buildFinanceDiscountReport(bills, "2026-02-30", "2026-12-31"));
assert.throws(() => buildFinanceDiscountReport([bills[0], bills[0]], "2026-12-01", "2026-12-31"));
assert.throws(() => buildFinanceDiscountReport([{ ...bills[0], amount: 1 }], "2026-12-01", "2026-12-31"));
console.log("Finance discount report passed.");
