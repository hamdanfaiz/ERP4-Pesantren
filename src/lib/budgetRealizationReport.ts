type BudgetReportLine = { department: string; category: string; allocatedAmount: number | null; actualAmount: number | null };

export function buildBudgetRealizationReport(lines: BudgetReportLine[]) {
  if (!lines.length) throw new Error("Rencana belum memiliki rincian anggaran.");
  const rows = lines.map(line => {
    const { allocatedAmount: allocated, actualAmount: actual } = line;
    if (allocated === null || actual === null || !Number.isSafeInteger(allocated) || !Number.isSafeInteger(actual)
      || allocated <= 0 || actual < 0) throw new Error("Nominal anggaran belum tersedia atau tidak valid.");
    return { ...line, allocated, actual, remaining: allocated - actual };
  });
  const allocated = rows.reduce((sum, row) => sum + row.allocated, 0);
  const actual = rows.reduce((sum, row) => sum + row.actual, 0);
  if (!Number.isSafeInteger(allocated) || !Number.isSafeInteger(actual)) throw new Error("Total anggaran melampaui batas aman.");
  return { rows, allocated, actual, remaining: allocated - actual };
}
