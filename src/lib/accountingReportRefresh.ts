// Spread visible report refreshes across clients and back off after failures.
export const ACCOUNTING_REPORT_REFRESH_MS = 30_000;
export const ACCOUNTING_REPORT_MAX_REFRESH_MS = 300_000;

export function accountingReportRefreshDelay(failures: number, random = Math.random()): number {
  const count = Number.isFinite(failures) ? Math.max(0, Math.min(4, Math.floor(failures))) : 0;
  const jitter = Number.isFinite(random) ? Math.max(0, Math.min(1, random)) : 0;
  const base = Math.min(ACCOUNTING_REPORT_MAX_REFRESH_MS, ACCOUNTING_REPORT_REFRESH_MS * 2 ** count);
  return Math.min(ACCOUNTING_REPORT_MAX_REFRESH_MS, Math.round(base * (1 + 0.2 * jitter)));
}
