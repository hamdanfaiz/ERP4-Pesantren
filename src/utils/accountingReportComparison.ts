import { accountingVisualSeries, type FinancialVisual } from "./accountingReportVisuals";

type ReportRow = {
  accountId: string; fundId: string | null; code: string; label: string; section: string;
  movement: string; closing: string;
};

export type ReportSnapshot = {
  templateId: string; periodId: string; unitId: string | null; fundId: string | null;
  startsOn: string;
  rows: ReportRow[];
};

function wholeRupiah(value: string): bigint {
  if (!/^-?\d+(?:\.0+)?$/.test(value)) throw new Error("Nominal laporan tidak valid.");
  return BigInt(value.split(".")[0]);
}

export function compareAccountingReports(current: ReportSnapshot, previous: ReportSnapshot) {
  if (current.templateId !== previous.templateId || current.unitId !== previous.unitId ||
      current.fundId !== previous.fundId || current.periodId === previous.periodId) {
    throw new Error("Pilih dua periode berbeda dengan templat, unit, dan dana yang sama.");
  }
  const key = (row: ReportRow) => row.accountId + ":" + (row.fundId || "");
  const currentRows = new Map(current.rows.map((row) => [key(row), row]));
  const previousRows = new Map(previous.rows.map((row) => [key(row), row]));
  return [...new Set([...currentRows.keys(), ...previousRows.keys()])].map((id) => {
    const a = currentRows.get(id), b = previousRows.get(id), row = a || b!;
    const currentMovement = wholeRupiah(a?.movement || "0"), previousMovement = wholeRupiah(b?.movement || "0");
    const currentClosing = wholeRupiah(a?.closing || "0"), previousClosing = wholeRupiah(b?.closing || "0");
    return { ...row, currentMovement: String(currentMovement), previousMovement: String(previousMovement),
      currentClosing: String(currentClosing), previousClosing: String(previousClosing),
      closingDifference: String(currentClosing - previousClosing) };
  }).sort((a, b) => a.code.localeCompare(b.code, "id") || key(a).localeCompare(key(b)));
}
/** Largest signed closing-balance changes, kept exact until chart scaling. */
export function accountingComparisonVisual(rows: ReturnType<typeof compareAccountingReports>, fundNames: Record<string, string> = {}): FinancialVisual | null {
  const magnitude = (n: bigint) => n < 0n ? -n : n;
  const ranked = rows.filter(r => r.closingDifference !== "0").slice().sort((a, b) => {
    const x = magnitude(BigInt(a.closingDifference)), y = magnitude(BigInt(b.closingDifference));
    return x > y ? -1 : x < y ? 1 : a.code.localeCompare(b.code, "id") ||
      (a.accountId + ":" + (a.fundId || "")).localeCompare(b.accountId + ":" + (b.fundId || ""));
  }).slice(0, 8);
  const series = accountingVisualSeries(ranked.map(r => ({
    label: [r.code, r.label, ...(r.fundId ? [fundNames[r.fundId] || r.fundId] : [])].join(" · "),
    amount: r.closingDifference,
  })));
  return series ? { title: "Perubahan saldo terbesar per akun", series } : null;
}
