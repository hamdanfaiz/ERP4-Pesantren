export type ReportVisualPoint = { label: string; amount: string; left: number; width: number };
export type ReportVisualSeries = { zero: number; points: ReportVisualPoint[] };
export type FinancialVisualSource = {
  assets?: unknown; liabilities?: unknown; netAssetsIncludingResult?: unknown;
  periodIncome?: unknown; periodExpense?: unknown; rows?: unknown[]; profile?: string;
  cashFlows?: unknown; untaggedCash?: number; invalidInternal?: number; cashReconciled?: boolean; unmapped?: number;
  monthlyActivity?: unknown;
};
export type FinancialVisual = { title: string; series: ReportVisualSeries };
export type VisualSourceEntry = { key: string; label: string; amount: string; account?: string; fund?: string; journal?: string };
export type VisualSourceDetail = { title: string; basis: string; total: string; entries: VisualSourceEntry[] };

// Use the same signed sections as accounting_report_preview. Only offer a
// breakdown when its exact total reconciles with the displayed figure.
export function financialVisualSource(report: FinancialVisualSource, panel: string, label: string, amount: string): VisualSourceDetail | null {
  if (!/^-?\d+$/.test(amount)) return null;
  const income = ["income_without", "income_with", "income"];
  const expense = ["expense_without", "expense_with", "expense"];
  const net = ["net_without", "net_with", "equity", ...income, "oci"];
  const equityLabel = report.profile === "sak_emkm" || report.profile === "sak_ep" ? "Ekuitas" : "Aset neto";
  const definitions: Record<string, { basis: "closing" | "movement"; plus: string[]; minus?: string[] }> = {
    "Posisi keuangan:Aset": { basis: "closing", plus: ["asset"] },
    "Posisi keuangan:Liabilitas": { basis: "closing", plus: ["liability"] },
    ["Posisi keuangan:" + equityLabel]: { basis: "closing", plus: net, minus: expense },
    "Kinerja periode:Penghasilan": { basis: "movement", plus: income },
    "Kinerja periode:Beban": { basis: "movement", plus: expense },
    ["Kinerja periode:" + (equityLabel === "Ekuitas" ? "Laba / rugi" : "Surplus / defisit")]:
      { basis: "movement", plus: income, minus: expense },
  };
  const entries: VisualSourceEntry[] = [];
  let basis: string;
  if (panel === "Arus kas neto per aktivitas") {
    const category: Record<string, string> = { Operasi: "operating", Investasi: "investing", Pendanaan: "financing" };
    if (!category[label] || !Array.isArray(report.cashFlows)) return null;
    basis = "Arus kas neto";
    for (const f of report.cashFlows) {
      if (!f || f.category !== category[label]) continue;
      if (typeof f.receipt !== "string" || typeof f.payment !== "string" || !/^\d+$/.test(f.receipt) || !/^\d+$/.test(f.payment)
        || typeof f.journalId !== "string" || !Number.isSafeInteger(f.lineNo)) return null;
      const value = BigInt(f.receipt) - BigInt(f.payment);
      if (value) entries.push({ key: f.journalId + ":" + f.lineNo, label: "Baris " + f.lineNo, journal: f.journalId, amount: String(value) });
    }
  } else {
    const def = definitions[panel + ":" + label];
    if (!def || !Array.isArray(report.rows)) return null;
    basis = def.basis === "closing" ? "Saldo akhir" : "Mutasi periode";
    for (const item of report.rows) {
      if (!item || typeof item !== "object") return null;
      const r = item as Record<string, any>;
      if (!def.plus.includes(r.section) && !def.minus?.includes(r.section)) continue;
      if (typeof r[def.basis] !== "string" || !/^-?\d+$/.test(r[def.basis]) || typeof r.accountId !== "string") return null;
      const value = BigInt(r[def.basis]) * (def.minus?.includes(r.section) ? -1n : 1n);
      if (value) entries.push({ key: r.accountId + ":" + (r.fundId || ""), label: `${r.code} · ${r.label}`,
        account: r.accountId, fund: r.fundId || "", amount: String(value) });
    }
  }
  if (entries.reduce((sum, entry) => sum + BigInt(entry.amount), 0n) !== BigInt(amount)) return null;
  return { title: label, basis, total: amount, entries };
}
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
  const tickValues = new Set<bigint>([min, max, 0n]);
  if (max > min) for (let i = 1; i < 4; i++) tickValues.add(min + (max - min) * BigInt(i) / 4n);
  const ticks = [...tickValues].sort((a, b) => a < b ? -1 : a > b ? 1 : 0)
    .map(value => ({ amount: String(value), y: y(value) }));
  const labelCount = Math.min(4, points.length);
  const labels = Array.from({ length: labelCount }, (_, i) => {
    const index = labelCount === 1 ? 0 : Math.round(i * (points.length - 1) / (labelCount - 1));
    return { month: points[index].month, x: x(index) };
  });
  return { zero: y(0n), income: points.map((p, i) => `${x(i)},${y(BigInt(p.income))}`).join(" "),
    expense: points.map((p, i) => `${x(i)},${y(BigInt(p.expense))}`).join(" "),
    ticks, labels, dots: points.map((p, i) => ({ x: x(i), income: y(BigInt(p.income)), expense: y(BigInt(p.expense)) })) };
}

export function formatAccountingMonth(month: string, short = false) {
  return new Intl.DateTimeFormat("id-ID", {
    timeZone: "UTC", month: short ? "short" : "long", year: short ? "2-digit" : "numeric",
  }).format(new Date(month + "T00:00:00Z"));
}

export function compactAccountingRupiah(amount: string) {
  return "Rp " + new Intl.NumberFormat("id-ID", { notation: "compact", maximumFractionDigits: 1 }).format(BigInt(amount));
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
