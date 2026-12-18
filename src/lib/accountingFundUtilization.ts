type FundReportRow = { fundId: string | null; section: string; movement: string };
type FundReportSource = { rows: FundReportRow[]; periodIncome: string; periodExpense: string; unmapped: number };

function rupiah(value: string): bigint {
  if (typeof value !== "string" || !/^-?\d+(?:\.0+)?$/.test(value)) throw new Error("Nominal laporan tidak valid.");
  return BigInt(value.split(".")[0]);
}

/** Uses period movements from a single approved-template snapshot, including unassigned funds. */
export function accountingFundUtilization(source: FundReportSource) {
  const groups = new Map<string | null, { fundId: string | null; income: bigint; expense: bigint }>();
  let income = 0n, expense = 0n;
  for (const row of source.rows) {
    const isIncome = ["income", "income_without", "income_with"].includes(row.section);
    const isExpense = ["expense", "expense_without", "expense_with"].includes(row.section);
    if (!isIncome && !isExpense) continue;
    const amount = rupiah(row.movement);
    const group = groups.get(row.fundId) || { fundId: row.fundId, income: 0n, expense: 0n };
    if (isIncome) { group.income += amount; income += amount; }
    else { group.expense += amount; expense += amount; }
    groups.set(row.fundId, group);
  }
  const reconciled = !source.unmapped && income === rupiah(source.periodIncome) && expense === rupiah(source.periodExpense);
  return { reconciled, income: String(income), expense: String(expense), rows: [...groups.values()].map(g => ({
    fundId: g.fundId, income: String(g.income), expense: String(g.expense), difference: String(g.income - g.expense),
  })).sort((a, b) => (a.fundId || "").localeCompare(b.fundId || "")) };
}
