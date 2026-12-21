export type ReportVisualPoint = { label: string; amount: string; left: number; width: number };
export type ReportVisualSeries = { zero: number; points: ReportVisualPoint[] };

// Rupiah amounts are integer strings from PostgreSQL. Keep calculations exact
// until converting bounded percentages for the display.
export function accountingVisualSeries(values: { label: string; amount: unknown }[]): ReportVisualSeries | null {
  const parsed = values.map(({ label, amount }) => {
    const text = typeof amount === "string" ? amount : typeof amount === "number" && Number.isSafeInteger(amount) ? String(amount) : "";
    return /^-?\d+$/.test(text) ? { label, amount: text, value: BigInt(text) } : null;
  });
  if (parsed.some(value => value === null) || !parsed.length) return null;
  const points = parsed as { label: string; amount: string; value: bigint }[];
  const positive = points.reduce((max, p) => p.value > max ? p.value : max, 0n);
  const negative = points.reduce((max, p) => -p.value > max ? -p.value : max, 0n);
  const range = positive + negative;
  const percent = (n: bigint) => range ? Number(n * 10000n / range) / 100 : 0;
  const zero = percent(negative);
  return { zero, points: points.map(({ label, amount, value }) => ({
    label, amount, left: value < 0n ? percent(negative + value) : zero,
    width: percent(value < 0n ? -value : value),
  })) };
}
