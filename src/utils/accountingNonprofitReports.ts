import { cashFlowSection, financialStatementSections, type ExportCell, type ExportSection, type ExportTable, type StatementRow } from "./accountingReportExport";

export type NonprofitSnapshot = {
  startsOn: string; endsOn: string; templateVersion: number;
  rows: StatementRow[]; cashFlows: { category: string; receipt: string; payment: string }[];
  openingCash: string; closingCash: string; unmapped: number; untaggedCash: number;
  balanced?: boolean; cashReconciled?: boolean; invalidInternal?: number;
};
export const nonprofitReports = [
  { id: "bundle", name: "Paket laporan nonlaba" },
  { id: "position", name: "Posisi keuangan" },
  { id: "performance", name: "Kinerja keuangan" },
  { id: "changes", name: "Perubahan aset neto" },
  { id: "cash", name: "Arus kas langsung" },
  { id: "notes", name: "Catatan atas laporan keuangan" },
] as const;
export type NonprofitReport = typeof nonprofitReports[number]["id"];
const text = (value: string): ExportCell => ({ text: value });
const amount = (value: bigint): ExportCell => ({ text: value.toString(), numeric: true });

// Presentation uses the approved account and fund mappings in the report snapshot.
export function nonprofitSections(snapshot: NonprofitSnapshot, notes: string): Record<Exclude<NonprofitReport, "bundle">, ExportSection> {
  const [, changes] = financialStatementSections(snapshot.rows);
  const groups: Record<string, string> = { asset: "Aset", liability: "Liabilitas" };
  const position: ExportSection = { title: "Posisi keuangan", headers: ["Kode", "Akun", "Kelompok", "Awal", "Akhir"],
    rows: snapshot.rows.filter(r => r.section in groups).map(r =>
      [text(r.code), text(r.label), text(groups[r.section]), amount(BigInt(r.opening)), amount(BigInt(r.closing))]) };
  for (const row of changes.rows) {
    position.rows.push([text(""), text("Aset neto · " + row[0].text), text("Aset neto"),
      amount(BigInt(row[1].text)), amount(BigInt(row[3].text))]);
  }
  for (const [key, label] of Object.entries(groups)) {
    const rows = snapshot.rows.filter(r => r.section === key);
    position.rows.push([text(""), text("Total " + label.toLowerCase()), text(""),
      amount(rows.reduce((n, r) => n + BigInt(r.opening), 0n)), amount(rows.reduce((n, r) => n + BigInt(r.closing), 0n))]);
  }
  const totals = { without: { income: 0n, expense: 0n }, with: { income: 0n, expense: 0n } };
  const performance: ExportCell[][] = [];
  for (const row of snapshot.rows) {
    const match = /^(income|expense)_(without|with)$/.exec(row.section);
    if (!match) continue;
    const kind = match[1] as "income" | "expense", group = match[2] as "without" | "with";
    const value = BigInt(row.movement);
    totals[group][kind] += value;
    performance.push([text(row.code), text(row.label), text(kind === "income" ? "Penghasilan" : "Beban"),
      text(group === "with" ? "Dengan pembatasan" : "Tanpa pembatasan"), amount(value)]);
  }
  for (const [label, group] of [["Tanpa pembatasan", totals.without], ["Dengan pembatasan", totals.with]] as const) {
    performance.push([text(""), text("Surplus / defisit · " + label), text(""), text(""), amount(group.income - group.expense)]);
  }
  performance.push([text(""), text("Total surplus / defisit"), text(""), text(""),
    amount(totals.without.income + totals.with.income - totals.without.expense - totals.with.expense)]);
  const cash = cashFlowSection(snapshot.cashFlows);
  cash.rows.push([text("Saldo kas awal"), text(""), text(""), amount(BigInt(snapshot.openingCash))],
    [text("Saldo kas akhir"), text(""), text(""), amount(BigInt(snapshot.closingCash))]);
  return {
    position, changes, cash,
    performance: { title: "Kinerja keuangan", headers: ["Kode", "Akun", "Kelompok", "Pembatasan", "Periode berjalan"], rows: performance },
    notes: { title: "Catatan atas laporan keuangan", headers: ["Catatan"], rows: [[text(notes.trim() || "Catatan belum diisi.")]] },
  };
}

export function nonprofitReportTable(snapshot: NonprofitSnapshot, notes: string, report: NonprofitReport, scope: string): ExportTable {
  const sections = nonprofitSections(snapshot, notes);
  const selected = report === "bundle" ? sections.position : sections[report];
  return {
    title: report === "bundle" ? "Paket laporan nonlaba" : selected.title,
    subtitle: snapshot.startsOn + " – " + snapshot.endsOn + " · Templat " + snapshot.templateVersion + " · " + scope,
    summary: ["Penyajian nonlaba · ISAK 335 (sebelumnya ISAK 35)",
      ...(snapshot.unmapped || snapshot.untaggedCash || snapshot.invalidInternal || snapshot.balanced === false || snapshot.cashReconciled === false
        ? ["Draf: pemetaan, keseimbangan atau rekonsiliasi perlu diperiksa."] : [])],
    headers: selected.headers, rows: selected.rows,
    sections: report === "bundle" ? [sections.performance, sections.changes, sections.cash, sections.notes] : [],
    separateSheets: report === "bundle",
  };
}
