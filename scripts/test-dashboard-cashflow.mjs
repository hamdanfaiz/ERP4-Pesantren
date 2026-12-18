import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sourcePath = path.join(root, "src", "utils", "dashboardCashflow.ts");
const source = fs.readFileSync(sourcePath, "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  fileName: sourcePath,
}).outputText;
const moduleUrl = `data:text/javascript;base64,${Buffer.from(compiled).toString("base64")}`;
const { calculateDashboardNetCashflow } = await import(moduleUrl);

assert.equal(
  calculateDashboardNetCashflow({
    periodIncome: 1_000_000,
    periodWalletDeposits: 200_000,
    periodWalletRedemptions: 75_000,
    periodExpense: 350_000,
  }),
  850_000,
  "cash flow counts wallet top-ups as cash received and does not double-count wallet-funded cooperative purchases as a cash outflow",
);

assert.equal(
  calculateDashboardNetCashflow({ periodIncome: 100_000, periodExpense: 175_000 }),
  -75_000,
  "cash flow remains negative when posted expenses exceed receipts",
);

assert.equal(
  calculateDashboardNetCashflow({ periodIncome: "not-a-number", periodWalletDeposits: Number.POSITIVE_INFINITY }),
  0,
  "malformed aggregate values do not poison the executive metric with NaN or Infinity",
);

const financeCashflowPath = path.join(root, "src", "utils", "financeCashflow.ts");
const financeCashflowSource = fs.readFileSync(financeCashflowPath, "utf8");
const financeCashflowCompiled = ts.transpileModule(financeCashflowSource, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  fileName: financeCashflowPath,
}).outputText;
const financeCashflowUrl = `data:text/javascript;base64,${Buffer.from(financeCashflowCompiled).toString("base64")}`;
const { summarizeFinanceCashflow, financeCashflowReport } = await import(financeCashflowUrl);
const financeCashflow = summarizeFinanceCashflow([
  { type: "income", amount: 1_000_000, date: "2026-12-14T02:00:00Z" },
  { type: "custodial_inflow", amount: 200_000, date: "2026-12-14T02:00:00Z" },
  { type: "expense", amount: 350_000, date: "2026-12-14T02:00:00Z" },
  { type: "custodial_release", amount: 75_000, date: "2026-12-14T02:00:00Z" },
  { type: "income", amount: 25, date: "2026-11-30T16:59:00Z" },
  { type: "expense", amount: 10, date: "2026-11-30T17:01:00Z" },
  { type: "income", amount: 99, date: "not-a-date" },
  { type: "unknown", amount: 99, date: "2026-12-14T02:00:00Z" },
  { type: "income", amount: null, date: "2026-12-14T02:00:00Z" },
], new Date("2026-12-14T02:00:00Z"), 2);
assert.deepEqual(financeCashflow.map(({ key }) => key), ["2026-11", "2026-12"], "cashflow shows the requested Jakarta month range");
assert.equal(financeCashflow[0].income, 25, "month boundaries follow Asia/Jakarta rather than UTC");
assert.equal(financeCashflow[1].income, 1_000_000);
assert.equal(financeCashflow[1].custodialInflows, 200_000, "wallet top-ups remain visible as custodial cash receipts");
assert.equal(financeCashflow[1].expenses, 350_010, "month boundaries include payments after midnight Jakarta time");
assert.equal(financeCashflow[1].custodialReleases, 75_000, "wallet releases are disclosed separately");
assert.equal(financeCashflow[1].netCashflow, 849_990, "wallet releases are not double-counted as cash outflow");
assert.equal(financeCashflow[1].entryCount, 5, "invalid dates and unknown ledger entry types are excluded");
const report = financeCashflowReport(financeCashflow);
assert.equal(report.subtitle, "2026-11 – 2026-12");
assert.deepEqual(report.rows[1].slice(1).map(c => c.text), ["1000000", "200000", "350010", "849990", "75000"]);
assert.ok(report.rows.every(row => row.slice(1).every(cell => cell.numeric)));
assert.throws(() => financeCashflowReport([]));
assert.throws(() => financeCashflowReport([{ ...financeCashflow[0], income: Number.MAX_SAFE_INTEGER + 1 }]));

console.log("Dashboard and ERP finance cash-flow accounting passed: Jakarta periods and custodial movements are handled without double counting.");
