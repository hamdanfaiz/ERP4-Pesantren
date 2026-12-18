// Advisory only. Inputs must be confirmed for the legal entity and fiscal year.
export function annualReportDeadline(yearEnd: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(yearEnd)) return null;
  const [year, month, day] = yearEnd.split("-").map(Number);
  const end = new Date(Date.UTC(year, month - 1, day));
  if (year < 1900 || year > 9990 || end.getUTCFullYear() !== year ||
      end.getUTCMonth() !== month - 1 || end.getUTCDate() !== day) return null;
  const targetMonth = new Date(Date.UTC(year, month - 1 + 5, 1));
  const lastDay = new Date(Date.UTC(targetMonth.getUTCFullYear(), targetMonth.getUTCMonth() + 1, 0)).getUTCDate();
  targetMonth.setUTCDate(Math.min(day, lastDay));
  return targetMonth.toISOString().slice(0, 10);
}

export function foundationAuditIndicator(aid: string, assetsExcludingWaqf: string): "review" | "below" | "incomplete" | "invalid" {
  const valid = (value: string) => value === "" || /^\d{1,24}$/.test(value);
  if (!valid(aid) || !valid(assetsExcludingWaqf)) return "invalid";
  if ((aid && BigInt(aid) >= 500_000_000n) || (assetsExcludingWaqf && BigInt(assetsExcludingWaqf) >= 20_000_000_000n)) return "review";
  return aid && assetsExcludingWaqf ? "below" : "incomplete";
}
