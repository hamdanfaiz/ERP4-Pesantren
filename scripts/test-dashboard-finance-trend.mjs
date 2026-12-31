import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sourcePath = path.join(root, "src", "utils", "dashboardFinanceTrend.ts");
const source = fs.readFileSync(sourcePath, "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  fileName: sourcePath,
}).outputText;
const moduleUrl = `data:text/javascript;base64,${Buffer.from(compiled).toString("base64")}`;
const { getCompletedDashboardFinanceTrend, hasDashboardFinanceActivity, analyzeDashboardFinanceTrend, forecastDashboardCashflow, backtestDashboardCashflowForecast, consecutiveDashboardMonths } = await import(moduleUrl);
const now = new Date("2026-11-15T01:00:00.000Z");

assert.deepEqual(
  getCompletedDashboardFinanceTrend([
    { month: "2026-09", income: 500, expense: 120, walletDeposits: 80, walletRedemptions: 40 },
    { month: "2026-11", income: 900, expense: 100, walletDeposits: 25 },
    { month: "2026-10", income: 700, expense: 200, walletDeposits: 60, walletRedemptions: 15 },
  ], now),
  [
    { month: "2026-09", income: 500, expense: 120, walletDeposits: 80, walletRedemptions: 40, netCashflow: 460 },
    { month: "2026-10", income: 700, expense: 200, walletDeposits: 60, walletRedemptions: 15, netCashflow: 560 },
  ],
  "closed month trend is chronological and excludes the current partial month",
);

assert.deepEqual(
  getCompletedDashboardFinanceTrend([
    { month: "2026-08", income: "bad", expense: Number.POSITIVE_INFINITY, walletDeposits: "30" },
    { month: "2026-13", income: 10 },
    { month: "2026-07-01", income: 10 },
  ], now),
  [{ month: "2026-08", income: 0, expense: 0, walletDeposits: 30, walletRedemptions: 0, netCashflow: 30 }],
  "malformed month keys and non-finite aggregates are ignored or safely normalized",
);

assert.deepEqual(getCompletedDashboardFinanceTrend([], new Date("invalid")), [], "invalid clock input returns no trend");
assert.equal(hasDashboardFinanceActivity(Array.from({ length: 12 }, (_, index) => ({ month: `2026-${String(index + 1).padStart(2, "0")}`, income: 0, expense: 0, walletDeposits: 0, walletRedemptions: 0 }))), false, "generated empty months do not appear as financial activity");
assert.equal(hasDashboardFinanceActivity([{ month: "2026-10", walletDeposits: 50 }]), true, "wallet receipts count as activity");
assert.equal(hasDashboardFinanceActivity([{ month: "2026-10", income: "NaN", expense: 0 }]), false, "invalid aggregates do not create a false activity chart");
const analysis = analyzeDashboardFinanceTrend(getCompletedDashboardFinanceTrend([
  { month: "2026-06", income: 100 }, { month: "2026-07", income: 100 },
  { month: "2026-08", income: 100 }, { month: "2026-09", income: 130 },
  { month: "2026-10", income: 0, expense: 10 },
], now));
assert.equal(analysis[3].priorThreeMonthAverage, 100);
assert.equal(analysis[3].variancePercent, 30);
assert.equal(analysis[3].review, true);
assert.equal(analysis[4].review, true);
assert.equal(analyzeDashboardFinanceTrend([analysis[0], analysis[2]])[1].change, null, "missing month is not zero");
assert.deepEqual(analyzeDashboardFinanceTrend([analysis[0], analysis[0]]), [], "duplicate months are ambiguous");

const history = getCompletedDashboardFinanceTrend(Array.from({ length: 6 }, (_, i) => ({
  month: `2026-${String(i + 4).padStart(2, "0")}`, income: 100 + i * 10,
})), now);
const forecastAt = points => forecastDashboardCashflow(points, new Date("2026-10-15T00:00:00Z"), "Asia/Jakarta");
const forecast = forecastAt(history);
assert.equal(forecast.method, "linear");
assert.equal(forecast.historyStartMonth, "2026-04");
assert.equal(forecast.historyEndMonth, "2026-09");
assert.equal(forecast.historyMonths, 6);
assert.equal(forecast.validationStartMonth, "2026-07");
assert.equal(forecast.validationEndMonth, "2026-09");
assert.equal(forecast.meanAbsoluteError, 20 / 3, "walk-forward score includes the first baseline-only validation month instead of evaluating the final model on its selection window");
assert.equal(forecast.baselineError, 20);
assert.deepEqual(forecast.forecasts, [
  { month: "2026-10", netCashflow: 160 }, { month: "2026-11", netCashflow: 170 }, { month: "2026-12", netCashflow: 180 },
]);
assert.equal(forecastAt(history.slice(1)), null, "minimum history");
assert.equal(forecastAt(history.filter((_, i) => i !== 2)), null, "gaps are not treated as zero");
assert.equal(forecastAt([...history, history[0]]), null, "duplicate months rejected");
assert.equal(forecastAt(history.map(p => ({ ...p, income: 0, netCashflow: 0 }))), null, "empty history");
assert.equal(forecastDashboardCashflow(history, now), null, "stale data cannot forecast past months");
assert.equal(forecastDashboardCashflow(history, new Date("invalid")), null, "invalid clock rejected");
assert.equal(consecutiveDashboardMonths("2026-12", "2027-01"), true, "year boundary is consecutive");
assert.equal(consecutiveDashboardMonths("2026-10", "2026-12"), false, "comparison cannot skip months");
assert.equal(consecutiveDashboardMonths("2026-13", "2027-02"), false, "invalid month rejected");
assert.equal(forecastDashboardCashflow(history, now, "invalid-zone"), null, "invalid timezone rejected");
assert.ok(forecastDashboardCashflow(history, new Date("2026-09-30T17:30:00Z"), "Asia/Jakarta"), "tenant month rolls over");
assert.equal(forecastDashboardCashflow(history, new Date("2026-09-30T17:30:00Z"), "UTC"), null, "open month cannot be forecast as closed");
const flat = forecastAt(history.map(p => ({ ...p, income: 100, netCashflow: 100 })));
assert.equal(flat.method, "average", "prefer baseline on equal error");
assert.equal(flat.validationCount, 3);
assert.equal(flat.meanAbsoluteError, 0, "walk-forward strategy reports its own sequential score");

const longHistory = Array.from({ length: 12 }, (_, i) => {
  const monthIndex = 2026 * 12 + i;
  const month = `${Math.floor(monthIndex / 12)}-${String(monthIndex % 12 + 1).padStart(2, "0")}`;
  const netCashflow = 100 + i * 10;
  return { month, income: netCashflow, expense: 0, walletDeposits: 0, walletRedemptions: 0, netCashflow };
});
const backtest = backtestDashboardCashflowForecast(longHistory);
assert.equal(backtest.originCount, 4, "the trailing three actual months remain held out at every forecast origin");
assert.equal(backtest.scoredComparisons, 12, "overlapping forecast origins count each monthly forecast-to-outcome comparison");
assert.equal(backtest.meanAbsoluteError, 0, "rolling-origin forecasts are compared with later actual outcomes");
assert.ok(backtest.trailingAverageBaselineError > backtest.meanAbsoluteError, "the trend beats the simple trailing-average baseline on this synthetic trend");
assert.deepEqual(backtest.horizons.map(item => item.monthsAhead), [1, 2, 3]);
assert.equal(backtestDashboardCashflowForecast(longHistory.slice(0, 8)), null, "at least nine closed months are needed for a 3-month holdout");
assert.equal(backtestDashboardCashflowForecast(longHistory.filter((_, i) => i !== 3)), null, "gaps invalidate rolling-origin scores");
assert.equal(backtestDashboardCashflowForecast([...longHistory, longHistory[0]]), null, "duplicate months invalidate rolling-origin scores");

const dashboardPage = fs.readFileSync(path.join(root, "src", "pages", "SupabaseDashboardOverview.tsx"), "utf8");
const financeTrendComponent = fs.readFileSync(path.join(root, "src", "components", "FinanceTrendAnalysis.tsx"), "utf8");
assert.match(financeTrendComponent, /Sumber data: jurnal Keuangan yang sudah terposting/);
assert.match(financeTrendComponent, /validationStartMonth}–\{forecast\.validationEndMonth/);
assert.match(financeTrendComponent, /bukan saldo bank/);
assert.ok(financeTrendComponent.includes("MAE adalah rerata galat pada periode historis yang divalidasi, bukan persentase keyakinan atau jaminan hasil mendatang."), "forecast MAE is explained as historical error, not confidence");
assert.match(financeTrendComponent, /Uji historis proyeksi tiga bulan/);
assert.match(financeTrendComponent, /menghasilkan \{backtest\.scoredComparisons\} perbandingan prediksi dengan realisasi bulanan tenant ini/);
assert.match(financeTrendComponent, /Uji historis bergulir tiga bulan/);
assert.match(financeTrendComponent, /horizons\.map\(item => `Horizon/);
assert.doesNotMatch(dashboardPage, /from\s+["']recharts["']/, "dashboard overview does not eagerly import the charting library");
assert.match(dashboardPage, /React\.lazy\(\(\)\s*=>\s*import\(["']\.\.\/components\/SupabaseDashboardBarChart["']\)/, "dashboard charts are split into an on-demand component");
assert.equal((dashboardPage.match(/<SupabaseDashboardBarChart\b/g) || []).length, 3, "all three dashboard charts use the deferred chart component");

const boundary = [{ month: "2026-01", income: 10 }, { month: "2026-02", income: 20 }];
assert.deepEqual(getCompletedDashboardFinanceTrend(boundary, new Date("2026-01-31T17:30:00Z"), "Asia/Jakarta").map(p => p.month), ["2026-01"], "Jakarta month closes before UTC");
assert.deepEqual(getCompletedDashboardFinanceTrend(boundary, new Date("2026-01-31T17:30:00Z"), "UTC").map(p => p.month), [], "UTC month remains open");
assert.deepEqual(getCompletedDashboardFinanceTrend(boundary, now, "invalid-zone"), [], "invalid timezone fails closed");

console.log("Dashboard finance trend checks passed.");

