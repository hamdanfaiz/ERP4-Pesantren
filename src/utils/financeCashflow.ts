import type { ExportTable } from "./accountingReportExport";

export type FinanceCashflowEntry = {
  type?: unknown;
  amount?: unknown;
  date?: unknown;
  unitId?: unknown;
};

export type FinanceCashflowMonth = {
  key: string;
  label: string;
  income: number;
  custodialInflows: number;
  expenses: number;
  custodialReleases: number;
  netCashflow: number;
  entryCount: number;
};

function jakartaMonthKey(value: unknown): string | null {
  if (typeof value !== "string" || !value.trim()) return null;
  const date = new Date(value);
  if (!Number.isFinite(date.valueOf())) return null;
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(date);
  const year = parts.find((part) => part.type === "year")?.value;
  const month = parts.find((part) => part.type === "month")?.value;
  return year && month ? `${year}-${month}` : null;
}

function monthRange(now: Date, count: number): Array<{ key: string; label: string }> {
  const currentKey = jakartaMonthKey(now.toISOString());
  if (!currentKey) return [];
  const [currentYear, currentMonth] = currentKey.split("-").map(Number);
  const currentIndex = currentYear * 12 + currentMonth - 1;
  return Array.from({ length: count }, (_, index) => {
    const monthIndex = currentIndex - (count - 1 - index);
    const year = Math.floor(monthIndex / 12);
    const month = monthIndex % 12 + 1;
    const key = `${year}-${String(month).padStart(2, "0")}`;
    return {
      key,
      label: new Intl.DateTimeFormat("id-ID", { month: "long", year: "numeric", timeZone: "UTC" })
        .format(new Date(Date.UTC(year, month - 1, 1))),
    };
  });
}

/**
 * Aggregate posted finance cashbook rows in Jakarta calendar months.
 * Wallet top-ups are cash received but remain custodial funds. Their later
 * release is shown separately and is excluded from net cashflow to avoid
 * counting the same funds as a second cash outflow.
 */
export function summarizeFinanceCashflow(
  entries: FinanceCashflowEntry[],
  now = new Date(),
  periodCount = 12,
): FinanceCashflowMonth[] {
  const safeCount = Number.isFinite(periodCount) ? Math.min(36, Math.max(1, Math.floor(periodCount))) : 12;
  const months = monthRange(now, safeCount).map((month) => ({
    ...month,
    income: 0,
    custodialInflows: 0,
    expenses: 0,
    custodialReleases: 0,
    netCashflow: 0,
    entryCount: 0,
  }));
  const byMonth = new Map(months.map((month) => [month.key, month]));

  for (const entry of entries) {
    const month = byMonth.get(jakartaMonthKey(entry.date) || "");
    if (entry.amount == null || typeof entry.amount === "boolean" || (typeof entry.amount === "string" && !entry.amount.trim())) continue;
    const value = typeof entry.amount === "number" ? entry.amount : Number(entry.amount);
    if (!month || !Number.isFinite(value) || value < 0) continue;

    if (entry.type === "income") month.income += value;
    else if (entry.type === "custodial_inflow") month.custodialInflows += value;
    else if (entry.type === "expense") month.expenses += value;
    else if (entry.type === "custodial_release") month.custodialReleases += value;
    else continue;
    month.entryCount += 1;
  }

  return months.map((month) => ({
    ...month,
    netCashflow: month.income + month.custodialInflows - month.expenses,
  }));
}

export function financeCashflowReport(months: FinanceCashflowMonth[]): ExportTable {
  if (!months.length || months.some(m => ![m.income, m.custodialInflows, m.expenses, m.netCashflow, m.custodialReleases]
    .every(Number.isSafeInteger))) throw new Error("Nominal arus kas belum valid untuk laporan.");
  const amount = (value: number) => ({ text: String(value), numeric: true });
  return {
    title: "Arus kas tercatat per bulan", subtitle: `${months[0].key} – ${months[months.length - 1].key}`,
    notes: "Dana titipan masuk termasuk arus kas bersih. Pelepasan titipan disajikan terpisah untuk menghindari penghitungan ganda.",
    headers: ["Bulan", "Penerimaan operasional (Rp)", "Dana titipan masuk (Rp)", "Pengeluaran (Rp)", "Arus kas bersih (Rp)", "Pelepasan titipan (Rp)"],
    rows: months.map(m => [{ text: m.label }, amount(m.income), amount(m.custodialInflows), amount(m.expenses), amount(m.netCashflow), amount(m.custodialReleases)]),
  };
}
