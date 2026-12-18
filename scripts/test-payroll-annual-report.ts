import assert from "node:assert/strict";
import { annualPayrollReport } from "../src/utils/payrollAnnualReport";
import { accountingWorkbook } from "../src/utils/accountingReportExport";

const row = { employeeId: "one", number: "001", name: "Pegawai Uji", months: 2,
  basic: "2000000", allowance: "100000", bonus: "50000", tax: "100000", deduction: "50000", net: "2000000" };
const table = annualPayrollReport([row, { ...row, employeeId: "two", number: "002" }], "2027", "Unit Uji");
assert.equal(table.rows.length, 2);
assert.equal(table.sections![0].rows[0][5].text, "4000000");
assert.ok(accountingWorkbook(table).length > 100);
assert.throws(() => annualPayrollReport([row, row], "2027", "Unit"), /tidak valid/);
assert.throws(() => annualPayrollReport([{ ...row, net: "1" }], "2027", "Unit"), /tidak seimbang/);
assert.throws(() => annualPayrollReport([{ ...row, months: 13 }], "2027", "Unit"), /tidak seimbang/);
assert.throws(() => annualPayrollReport([{ ...row, tax: "-1" }], "2027", "Unit"), /tidak seimbang/);
console.log("Rekap penggajian tahunan tervalidasi.");
