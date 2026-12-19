import type { ExportSection, StatementRow } from "./accountingReportExport";

const groups: Record<string, string> = {
  asset: "Aset", liability: "Liabilitas", equity: "Ekuitas", income: "Penghasilan", expense: "Beban",
  oci: "Penghasilan komprehensif lain", net_without: "Aset neto tanpa pembatasan", net_with: "Aset neto dengan pembatasan",
  income_without: "Penghasilan tanpa pembatasan", income_with: "Penghasilan dengan pembatasan",
  expense_without: "Beban tanpa pembatasan", expense_with: "Beban dengan pembatasan",
};

// These amounts come from the same snapshot as the statements.
export function reportNoteAmounts(rows: Array<StatementRow & { fundId?: string | null }>, period?: string): ExportSection {
  const text = (value: string) => ({ text: value });
  const amount = (value: string) => {
    if (!/^-?\d+$/.test(value)) throw new Error("Nominal catatan laporan belum valid.");
    return { text: value, numeric: true };
  };
  return {
    title: "Rincian angka catatan" + (period ? " · " + period : ""),
    headers: ["Kode", "Akun", "Kelompok", "ID dana", "Awal", "Mutasi", "Akhir"],
    rows: rows.filter(r => [r.opening, r.movement, r.closing].some(v => !/^-?0+$/.test(v)))
      .map(r => [text(r.code), text(r.label), text(groups[r.section] || "Kelompok lain"),
        text(r.fundId === undefined ? "Tidak tercatat" : r.fundId || "Tanpa dana"),
        amount(r.opening), amount(r.movement), amount(r.closing)]),
  };
}
