import assert from "node:assert/strict";
import { ACCOUNTING_REPORT_MAX_REFRESH_MS, ACCOUNTING_REPORT_REFRESH_MS, accountingReportRefreshDelay } from "../src/lib/accountingReportRefresh";

assert.equal(accountingReportRefreshDelay(0, 0), 30_000);
assert.equal(accountingReportRefreshDelay(0, 1), 36_000);
assert.equal(accountingReportRefreshDelay(1, 0), 60_000);
assert.equal(accountingReportRefreshDelay(2, 0), 120_000);
assert.equal(accountingReportRefreshDelay(3, 1), 288_000);
assert.equal(accountingReportRefreshDelay(4, 1), ACCOUNTING_REPORT_MAX_REFRESH_MS);
assert.equal(accountingReportRefreshDelay(999, 1), ACCOUNTING_REPORT_MAX_REFRESH_MS);
assert.equal(accountingReportRefreshDelay(NaN, NaN), ACCOUNTING_REPORT_REFRESH_MS);
// Simultaneously opened reports spread their first refresh across six seconds.
const delays = Array.from({ length: 1000 }, (_, i) => accountingReportRefreshDelay(0, i / 999));
assert.ok(delays.every(delay => delay >= 30_000 && delay <= 36_000));
assert.equal(new Set(delays.map(delay => Math.floor(delay / 1000))).size, 7);
console.log("Accounting report refresh policy checks passed.");
