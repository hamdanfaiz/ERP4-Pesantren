export type ReportVisualPoint = { label: string; amount: string; left: number; width: number };
export type ReportVisualSeries = { zero: number; points: ReportVisualPoint[] };
export type FinancialVisualSource = {
  assets?: unknown; liabilities?: unknown; netAssetsIncludingResult?: unknown;
  periodIncome?: unknown; periodExpense?: unknown; rows?: unknown[]; profile?: string;
  cashFlows?: unknown; untaggedCash?: number; invalidInternal?: number; cashReconciled?: boolean; unmapped?: number;
  monthlyActivity?: unknown;
};
export type FinancialVisual = { title: string; series: ReportVisualSeries };
export const formatVisualRupiah = (amount: string) => "Rp " + BigInt(amount).toLocaleString("id-ID");

export type MonthlyActivity = { month: string; income: string; expense: string; net: string; lines: number };

// Reject incomplete or inconsistent series so a chart cannot contradict its statement.
export function monthlyAccountingActivity(report: FinancialVisualSource): MonthlyActivity[] | null {
  if (!Array.isArray(report.monthlyActivity) || !report.monthlyActivity.length || report.monthlyActivity.length > 120
    || typeof report.periodIncome !== "string" || !/^-?\d+$/.test(report.periodIncome)
    || typeof report.periodExpense !== "string" || !/^-?\d+$/.test(report.periodExpense)) return null;
  const result: MonthlyActivity[] = [];
  let income = 0n, expense = 0n, previous = "";
  for (const entry of report.monthlyActivity) {
    if (!entry || typeof entry.month !== "string" || !/^\d{4}-(0[1-9]|1[0-2])-01$/.test(entry.month)
      || entry.month <= previous || typeof entry.income !== "string" || !/^-?\d+$/.test(entry.income)
      || typeof entry.expense !== "string" || !/^-?\d+$/.test(entry.expense)
      || !Number.isSafeInteger(entry.lines) || entry.lines < 0) return null;
    previous = entry.month;
    income += BigInt(entry.income); expense += BigInt(entry.expense);
    result.push({ month: entry.month, income: entry.income, expense: entry.expense,
      net: String(BigInt(entry.income) - BigInt(entry.expense)), lines: entry.lines });
  }
  return income === BigInt(report.periodIncome) && expense === BigInt(report.periodExpense) ? result : null;
}

export function monthlyActivityChart(points: MonthlyActivity[]) {
  const values = points.flatMap(p => [BigInt(p.income), BigInt(p.expense)]);
  const min = values.reduce((a, b) => b < a ? b : a, 0n);
  const max = values.reduce((a, b) => b > a ? b : a, 0n);
  const range = max - min || 1n;
  const y = (value: bigint) => 180 - Number((value - min) * 16000n / range) / 100;
  const x = (index: number) => points.length === 1 ? 500 : Math.round(20 + index * 960 / (points.length - 1));
  return { zero: y(0n), income: points.map((p, i) => `${x(i)},${y(BigInt(p.income))}`).join(" "),
    expense: points.map((p, i) => `${x(i)},${y(BigInt(p.expense))}`).join(" "),
    dots: points.map((p, i) => ({ x: x(i), income: y(BigInt(p.income)), expense: y(BigInt(p.expense)) })) };
}

export function financialVisualNotice(report: FinancialVisualSource): string | undefined {
  if (report.unmapped || report.untaggedCash || report.invalidInternal || report.cashReconciled === false)
    return "Ringkasan belum lengkap. Periksa pemetaan akun dan klasifikasi arus kas.";
  return undefined;
}

export function financialReportVisuals(report: FinancialVisualSource): FinancialVisual[] {
  if (!report.rows?.length) return [];
  const equity = report.profile === "sak_emkm" || report.profile === "sak_ep" ? "Ekuitas" : "Aset neto";
  const position = accountingVisualSeries([{ label: "Aset", amount: report.assets },
    { label: "Liabilitas", amount: report.liabilities }, { label: equity, amount: report.netAssetsIncludingResult }]);
  const incomeValues = [{ label: "Penghasilan", amount: report.periodIncome }, { label: "Beban", amount: report.periodExpense }];
  const incomeBase = accountingVisualSeries(incomeValues);
  const income = incomeBase ? accountingVisualSeries([...incomeValues, {
    label: equity === "Ekuitas" ? "Laba / rugi" : "Surplus / defisit",
    amount: (BigInt(incomeBase.points[0].amount) - BigInt(incomeBase.points[1].amount)).toString(),
  }]) : null;
  const panels = [{ title: "Posisi keuangan", series: position }, { title: "Kinerja periode", series: income },
    { title: "Arus kas neto per aktivitas", series: cashFlowVisualSeries(report.cashFlows) }];
  return panels.filter((panel): panel is FinancialVisual => panel.series !== null);
}

// Match the direct cash flow statement. Internal transfers do not contribute
// to operating, investing or financing cash flows.
export function cashFlowVisualSeries(flows: unknown): ReportVisualSeries | null {
  if (!Array.isArray(flows) || !flows.length) return null;
  const totals = { operating: 0n, investing: 0n, financing: 0n };
  let classified = false;
  for (const flow of flows) {
    if (!flow || typeof flow !== "object" || typeof flow.receipt !== "string" || typeof flow.payment !== "string"
      || !/^\d+$/.test(flow.receipt) || !/^\d+$/.test(flow.payment)) return null;
    if (flow.category === "internal") continue;
    if (flow.category !== "operating" && flow.category !== "investing" && flow.category !== "financing") return null;
    totals[flow.category] += BigInt(flow.receipt) - BigInt(flow.payment);
    classified = true;
  }
  if (!classified) return null;
  return accountingVisualSeries([
    { label: "Operasi", amount: totals.operating.toString() },
    { label: "Investasi", amount: totals.investing.toString() },
    { label: "Pendanaan", amount: totals.financing.toString() },
  ]);
}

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
