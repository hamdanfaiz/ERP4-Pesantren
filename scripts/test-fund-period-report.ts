import assert from "node:assert/strict";
import { accountingFundUtilization } from "../src/lib/accountingFundUtilization";

const source = { rows: [
  { fundId: "restricted", section: "income_with", movement: "10000000000000001" },
  { fundId: "restricted", section: "expense_with", movement: "450" },
  { fundId: null, section: "income_without", movement: "9" },
  { fundId: null, section: "expense_without", movement: "-10" },
  { fundId: "restricted", section: "asset", movement: "999" },
], periodIncome: "10000000000000010", periodExpense: "440", unmapped: 0 };
const report = accountingFundUtilization(source);
assert.equal(report.reconciled, true);
assert.deepEqual(report.rows[0], { fundId: null, income: "9", expense: "-10", difference: "19" });
assert.equal(report.rows[1].difference, "9999999999999551");
assert.equal(accountingFundUtilization({ ...source, unmapped: 1 }).reconciled, false);
assert.equal(accountingFundUtilization({ ...source, periodExpense: "441" }).reconciled, false);
assert.throws(() => accountingFundUtilization({ ...source, periodIncome: "1.5" }), /Nominal/);
assert.equal(accountingFundUtilization({ rows: [], periodIncome: "0", periodExpense: "0", unmapped: 0 }).reconciled, true);
console.log("Rekap dana per periode dan pencocokan laporan lulus.");
