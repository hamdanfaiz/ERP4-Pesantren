export type DashboardFinanceTrendInput = {
  month: string;
  income?: unknown;
  expense?: unknown;
  walletDeposits?: unknown;
  walletRedemptions?: unknown;
};

export type DashboardFinanceTrendPoint = {
  month: string;
  income: number;
  expense: number;
  walletDeposits: number;
  walletRedemptions: number;
  netCashflow: number;
};

function finiteAmount(value: unknown): number {
  const amount = typeof value === "number" ? value : typeof value === "string" && value.trim() ? Number(value) : 0;
  return Number.isFinite(amount) ? amount : 0;
}

export function dashboardTenantMonth(now: Date, timeZone = "Asia/Jakarta"): string | null {
  if (!Number.isFinite(now.getTime())) return null;
  try {
    const parts = new Intl.DateTimeFormat("en-US", { timeZone, year: "numeric", month: "2-digit" }).formatToParts(now);
    const key = parts.find(p => p.type === "year")?.value + "-" + parts.find(p => p.type === "month")?.value;
    return /^\d{4}-(0[1-9]|1[0-2])$/.test(key) ? key : null;
  } catch { return null; }
}

export function hasDashboardFinanceActivity(rows: DashboardFinanceTrendInput[] | undefined): boolean {
  return Array.isArray(rows) && rows.some((row) =>
    [row?.income, row?.expense, row?.walletDeposits, row?.walletRedemptions].some((value) => finiteAmount(value) !== 0),
  );
}

/** Return closed months in the tenant calendar, excluding the partial current month. */
export function getCompletedDashboardFinanceTrend(
  rows: DashboardFinanceTrendInput[],
  now: Date = new Date(),
  timeZone = "Asia/Jakarta",
): DashboardFinanceTrendPoint[] {
  const currentMonth = dashboardTenantMonth(now, timeZone);
  if (!Array.isArray(rows) || !currentMonth) return [];
  return rows
    .filter((row) => typeof row?.month === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(row.month) && row.month < currentMonth)
    .sort((left, right) => left.month.localeCompare(right.month))
    .slice(-12)
    .map((row) => {
      const income = finiteAmount(row.income);
      const expense = finiteAmount(row.expense);
      const walletDeposits = finiteAmount(row.walletDeposits);
      const walletRedemptions = finiteAmount(row.walletRedemptions);
      return {
        month: row.month,
        income,
        expense,
        walletDeposits,
        walletRedemptions,
        // Wallet top-ups are cash received; spending from an already-funded wallet is not counted twice.
        netCashflow: income + walletDeposits - expense,
      };
    });
}

function monthIndex(month: string) {
  const [year, number] = month.split("-").map(Number);
  return year * 12 + number - 1;
}

export function consecutiveDashboardMonths(previous: string, current: string) {
  const valid = (month: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(month);
  return valid(previous) && valid(current) && monthIndex(current) - monthIndex(previous) === 1;
}

/** Compare closed months only. Missing months never become zero-valued observations. */
export function analyzeDashboardFinanceTrend(points: DashboardFinanceTrendPoint[]) {
  const sorted = [...points].sort((a, b) => a.month.localeCompare(b.month));
  const unique = new Set(sorted.map(p => p.month));
  if (unique.size !== sorted.length) return [];
  return sorted.map((point, index) => {
    const previous = sorted[index - 1];
    const consecutive = previous && monthIndex(point.month) - monthIndex(previous.month) === 1;
    const prior = sorted.slice(Math.max(0, index - 3), index);
    const complete = prior.length === 3 && prior.every((p, i) => monthIndex(point.month) - monthIndex(p.month) === 3 - i);
    const average = complete ? prior.reduce((sum, p) => sum + p.netCashflow, 0) / 3 : null;
    const difference = average === null ? null : point.netCashflow - average;
    const variancePercent = average === null || average === 0 ? null : difference! / Math.abs(average) * 100;
    return { ...point, change: consecutive ? point.netCashflow - previous.netCashflow : null,
      priorThreeMonthAverage: average, variancePercent,
      review: point.netCashflow < 0 || (variancePercent !== null && Math.abs(variancePercent) >= 20) };
  });
}

/** One-step rolling validation selects a simple model using only earlier closed months. */
export function forecastDashboardCashflow(points: DashboardFinanceTrendPoint[], now = new Date(), timeZone = "Asia/Jakarta") {
  if (!Array.isArray(points) || points.length < 6) return null;
  const sorted = [...points].sort((a, b) => a.month.localeCompare(b.month));
  if (sorted.some((p, i) => !/^\d{4}-(0[1-9]|1[0-2])$/.test(p.month) || !Number.isFinite(p.netCashflow)
    || (i > 0 && monthIndex(p.month) - monthIndex(sorted[i - 1].month) !== 1))) return null;
  const currentMonth = dashboardTenantMonth(now, timeZone);
  // A stale series would otherwise label already completed months as future projections.
  if (!currentMonth || !consecutiveDashboardMonths(sorted[sorted.length - 1].month, currentMonth)) return null;
  // Leading zero months can predate the institution's first recorded transaction.
  const firstActivity = sorted.findIndex(p => p.income !== 0 || p.expense !== 0 || p.walletDeposits !== 0 || p.walletRedemptions !== 0);
  const history = firstActivity < 0 ? [] : sorted.slice(firstActivity).slice(-9);
  if (history.length < 6) return null;
  const values = history.map(p => p.netCashflow);
  const average = (v: number[]) => v.slice(-3).reduce((a, b) => a + b, 0) / 3;
  const linear = (v: number[], step: number) => {
    const sample = v.slice(-6), n = sample.length, xMean = (n - 1) / 2;
    const yMean = sample.reduce((a, b) => a + b, 0) / n;
    const slope = sample.reduce((sum, y, x) => sum + (x - xMean) * (y - yMean), 0)
      / sample.reduce((sum, _, x) => sum + (x - xMean) ** 2, 0);
    return yMean + slope * (n - 1 + step - xMean);
  };
  let averageError = 0, linearError = 0, walkForwardError = 0;
  const validationCount = Math.min(3, values.length - 3);
  const validationStart = values.length - validationCount;
  for (let i = validationStart; i < values.length; i++) {
    const prior = values.slice(0, i);
    const averagePrediction = average(prior);
    const linearPrediction = linear(prior, 1);
    // Each validation month chooses only from forecast errors observed before that month.
    const walkForwardMethod = i === validationStart || linearError >= averageError ? "average" : "linear";
    walkForwardError += Math.abs((walkForwardMethod === "linear" ? linearPrediction : averagePrediction) - values[i]);
    averageError += Math.abs(averagePrediction - values[i]);
    linearError += Math.abs(linearPrediction - values[i]);
  }
  const method = linearError < averageError ? "linear" as const : "average" as const;
  const last = history[history.length - 1].month;
  const forecasts = Array.from({ length: 3 }, (_, i) => {
    const index = monthIndex(last) + i + 1;
    const month = `${Math.floor(index / 12)}-${String(index % 12 + 1).padStart(2, "0")}`;
    return { month, netCashflow: Math.round(method === "linear" ? linear(values, i + 1) : average(values)) };
  });
  return {
    method,
    historyStartMonth: history[0].month,
    historyEndMonth: last,
    historyMonths: history.length,
    validationStartMonth: history[values.length - validationCount].month,
    validationEndMonth: last,
    validationCount,
    // This is the error of the sequential selection rule, not the in-sample error of the final selected method.
    meanAbsoluteError: walkForwardError / validationCount,
    baselineError: averageError / validationCount,
    forecasts,
  };
}

export type DashboardCashflowBacktest = {
  originCount: number;
  scoredComparisons: number;
  meanAbsoluteError: number;
  trailingAverageBaselineError: number;
  horizons: Array<{ monthsAhead: number; meanAbsoluteError: number; trailingAverageBaselineError: number }>;
};

/**
 * Replays three-month forecasts from earlier cutoffs and scores them against
 * the observed tenant history that followed each cutoff. Each forecast receives
 * only the rows available at its origin; later outcomes are used only for scoring.
 */
export function backtestDashboardCashflowForecast(points: DashboardFinanceTrendPoint[]): DashboardCashflowBacktest | null {
  if (!Array.isArray(points) || points.length < 9) return null;
  const sorted = [...points].sort((a, b) => a.month.localeCompare(b.month));
  if (sorted.some((point, index) => !/^\d{4}-(0[1-9]|1[0-2])$/.test(point.month)
    || !Number.isFinite(point.netCashflow)
    || (index > 0 && monthIndex(point.month) - monthIndex(sorted[index - 1].month) !== 1))) return null;

  const modelErrors = [0, 0, 0];
  const baselineErrors = [0, 0, 0];
  let originCount = 0;
  for (let origin = 5; origin <= sorted.length - 4; origin++) {
    const training = sorted.slice(0, origin + 1);
    const nextMonth = monthIndex(training[training.length - 1].month) + 1;
    const year = Math.floor(nextMonth / 12);
    const month = nextMonth % 12 + 1;
    // Mid-month UTC keeps the simulated cutoff unambiguously inside its month.
    const cutoffNow = new Date(Date.UTC(year, month - 1, 15, 12));
    const forecast = forecastDashboardCashflow(training, cutoffNow, "UTC");
    if (!forecast) continue;
    const firstActivity = training.findIndex(point => point.income !== 0 || point.expense !== 0
      || point.walletDeposits !== 0 || point.walletRedemptions !== 0);
    if (firstActivity < 0) continue;
    const effectiveHistory = training.slice(firstActivity).slice(-9);
    if (effectiveHistory.length < 6) continue;
    const baseline = effectiveHistory.slice(-3).reduce((sum, point) => sum + point.netCashflow, 0) / 3;
    for (let horizon = 0; horizon < 3; horizon++) {
      const actual = sorted[origin + horizon + 1].netCashflow;
      modelErrors[horizon] += Math.abs(forecast.forecasts[horizon].netCashflow - actual);
      baselineErrors[horizon] += Math.abs(baseline - actual);
    }
    originCount += 1;
  }
  if (originCount === 0) return null;
  const horizons = modelErrors.map((error, index) => ({
    monthsAhead: index + 1,
    meanAbsoluteError: error / originCount,
    trailingAverageBaselineError: baselineErrors[index] / originCount,
  }));
  return {
    originCount,
    scoredComparisons: originCount * 3,
    meanAbsoluteError: modelErrors.reduce((sum, error) => sum + error, 0) / (originCount * 3),
    trailingAverageBaselineError: baselineErrors.reduce((sum, error) => sum + error, 0) / (originCount * 3),
    horizons,
  };
}

