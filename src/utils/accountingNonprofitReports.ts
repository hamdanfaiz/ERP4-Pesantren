import { cashFlowSection, financialStatementSections, type ExportCell, type ExportSection, type ExportTable, type StatementRow } from "./accountingReportExport";
import { compareAccountingReports, type ReportSnapshot } from "./accountingReportComparison";
import { reportNoteAmounts } from "./accountingReportNoteAmounts";

export type NonprofitSnapshot = {
  periodId?: string;
  periodIncome?: string; periodExpense?: string;
  startsOn: string; endsOn: string; templateVersion: number;
  rows: StatementRow[]; cashFlows: { category: string; receipt: string; payment: string }[];
  openingCash: string; closingCash: string; unmapped: number; untaggedCash: number;
  balanced?: boolean; cashReconciled?: boolean; invalidInternal?: number;
  releaseDisclosures?: Array<{ id: string; number: number; date: string; fromFund: string; toFund: string;
    evidence: string; amount: string; movement: string }>;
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

export function nonprofitReleaseSection(snapshot: NonprofitSnapshot): ExportSection | null {
  if (!snapshot.releaseDisclosures?.length) return null;
  return { title: "Pengungkapan pelepasan dana", headers: ["Tanggal", "Jurnal", "Dari dana", "Ke dana", "Jenis", "Nominal", "Dasar"],
    rows: snapshot.releaseDisclosures.map(r => [text(r.date), text(String(r.number)), text(r.fromFund), text(r.toFund),
      text(r.movement), amount(BigInt(r.amount)), text(r.evidence)]) };
}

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
  const releases = nonprofitReleaseSection(snapshot);
  const selected = report === "bundle" ? sections.position : sections[report];
  return {
    title: report === "bundle" ? "Paket laporan nonlaba" : selected.title,
    subtitle: snapshot.startsOn + " – " + snapshot.endsOn + " · Templat " + snapshot.templateVersion + " · " + scope,
    summary: ["Penyajian nonlaba · ISAK 335 (sebelumnya ISAK 35)",
      ...(snapshot.unmapped || snapshot.untaggedCash || snapshot.invalidInternal || snapshot.balanced === false || snapshot.cashReconciled === false
        ? ["Draf: pemetaan, keseimbangan atau rekonsiliasi perlu diperiksa."] : [])],
    headers: selected.headers, rows: selected.rows,
    sections: report === "bundle" ? [sections.performance, sections.changes, sections.cash, sections.notes, reportNoteAmounts(snapshot.rows), ...(releases ? [releases] : [])]
      : report === "notes" ? [reportNoteAmounts(snapshot.rows), ...(releases ? [releases] : [])]
      : report === "changes" && releases ? [releases] : [],
    separateSheets: report === "bundle" || report === "notes",
  };
}

export type NonprofitComparisonSnapshot = Omit<NonprofitSnapshot, "rows"> & Omit<ReportSnapshot, "rows"> & {
  rows: Array<ReportSnapshot["rows"][number] & StatementRow>;
};

// Compare approved snapshots without recomputing or modifying either report.
export function nonprofitComparativeTable(current: NonprofitComparisonSnapshot, previous: NonprofitComparisonSnapshot,
  currentNotes: string, previousNotes: string, scope: string): ExportTable {
  compareAccountingReports(current, previous);
  if (current.startsOn <= previous.startsOn) throw new Error("Periode pembanding harus lebih awal.");
  const a = nonprofitSections(current, currentNotes), b = nonprofitSections(previous, previousNotes);
  const compareSection = (left: ExportSection, right: ExportSection, prefix: number, lastOnly: boolean): ExportSection => {
    type Entry = { labels: ExportCell[]; values: Array<bigint | null> };
    const collect = (section: ExportSection) => {
      const entries = new Map<string, Entry>();
      for (const row of section.rows) {
        const labels = row.slice(0, prefix), key = JSON.stringify(labels.map(c => c.text));
        const values = (lastOnly ? row.slice(-1) : row.slice(prefix)).map(c => c.numeric ? BigInt(c.text) : null);
        const old = entries.get(key);
        if (!old) entries.set(key, { labels, values });
        else old.values = old.values.map((v, i) => v === null && values[i] === null ? null : (v ?? 0n) + (values[i] ?? 0n));
      }
      return entries;
    };
    const l = collect(left), r = collect(right);
    const metricHeaders = lastOnly ? [left.headers.at(-1)!] : left.headers.slice(prefix);
    const before = new Map<string, string[]>(), trailing: string[] = [];
    let next: string | undefined;
    for (const key of [...r.keys()].reverse()) {
      if (l.has(key)) { next = key; continue; }
      if (next === undefined) trailing.push(key);
      else { const list = before.get(next) || []; list.push(key); before.set(next, list); }
    }
    const keys = [...l.keys()].flatMap(key => [...(before.get(key) || []).reverse(), key]).concat(trailing.reverse());
    const rows = keys.map(key => {
      const x = l.get(key), y = r.get(key), labels = (x || y)!.labels;
      const cells = metricHeaders.flatMap((_, i) => {
        const value = (entry: Entry | undefined) => {
          const n = entry ? entry.values[i] : 0n;
          return n === null ? text("") : amount(n ?? 0n);
        };
        return [value(x), value(y)];
      });
      return [...labels, ...cells];
    });
    return { title: left.title, headers: [...left.headers.slice(0, prefix),
      ...metricHeaders.flatMap(h => [h + " utama", h + " pembanding"])], rows };
  };
  const position = compareSection(a.position, b.position, 3, true);
  const performance = compareSection(a.performance, b.performance, 4, true);
  const changes = compareSection(a.changes, b.changes, 1, false);
  const cash = compareSection(a.cash, b.cash, 1, false);
  const notes: ExportSection = { title: "Catatan atas laporan keuangan", headers: ["Periode", "Catatan"],
    rows: [[text(current.startsOn), text(currentNotes || "Catatan belum diisi.")],
      [text(previous.startsOn), text(previousNotes || "Catatan belum diisi.")]] };
  const releases: ExportSection = { title: "Pelepasan dana komparatif", headers: ["Periode", "Tanggal", "Jurnal", "Dari dana", "Ke dana", "Jenis", "Nominal", "Dasar"],
    rows: [current, previous].flatMap(s => (nonprofitReleaseSection(s)?.rows || []).map(row => [text(s.startsOn), ...row])) };
  return { title: "Laporan nonlaba komparatif", subtitle: `${current.startsOn} – ${current.endsOn} dibanding ${previous.startsOn} – ${previous.endsOn} · ${scope}`,
    summary: ["Penyajian nonlaba · ISAK 335"], headers: position.headers, rows: position.rows,
    sections: [performance, changes, cash, notes, reportNoteAmounts(current.rows, current.endsOn),
      reportNoteAmounts(previous.rows, previous.endsOn), ...(releases.rows.length ? [releases] : [])], separateSheets: true };
}
