import { cashFlowSection, type ExportCell, type ExportSection, type ExportTable } from "./accountingReportExport";
import { emkmReportTable } from "./accountingEmkmReports";
import { compareAccountingReports } from "./accountingReportComparison";
import type { NonprofitComparisonSnapshot, NonprofitSnapshot } from "./accountingNonprofitReports";
import { reportNoteAmounts } from "./accountingReportNoteAmounts";

type PrivateSnapshot = NonprofitSnapshot & { profile?: string };
const text = (value: string): ExportCell => ({ text: value });
const amount = (value: bigint): ExportCell => ({ text: value.toString(), numeric: true });

export function privateEntityReport(snapshot: PrivateSnapshot, notes: string, scope: string): ExportTable {
  if (snapshot.profile !== "sak_ep") throw new Error("Profil laporan bukan SAK Entitas Privat.");
  // Reuse the position projection with signed OCI included in accumulated equity.
  const base = emkmReportTable({ ...snapshot, profile: "sak_emkm",
    rows: snapshot.rows.map(row => row.section === "oci" ? { ...row, section: "income" } : row) }, notes, scope);
  const performance: ExportCell[][] = [];
  let income = 0n, expense = 0n, oci = 0n, openingResult = 0n, closingResult = 0n;
  for (const row of snapshot.rows) {
    const opening = BigInt(row.opening), closing = BigInt(row.closing), movement = BigInt(row.movement);
    if (row.section === "income" || row.section === "expense" || row.section === "oci") {
      const sign = row.section === "expense" ? -1n : 1n;
      openingResult += sign * opening; closingResult += sign * closing;
      if (row.section === "income") income += movement;
      else if (row.section === "expense") expense += movement;
      else oci += movement;
      performance.push([text(row.code), text(row.label), text(row.section === "income" ? "Pendapatan"
        : row.section === "expense" ? "Beban" : "Penghasilan komprehensif lain"), amount(movement)]);
    }
  }
  performance.push([text(""), text("Laba / rugi"), text(""), amount(income - expense)],
    [text(""), text("Total penghasilan komprehensif"), text(""), amount(income - expense + oci)]);
  base.rows[base.rows.length - 1] = [text(""), text("Hasil dan penghasilan komprehensif kumulatif"), text("Ekuitas"),
    amount(openingResult), amount(closingResult)];
  const equity: ExportSection = { title: "Perubahan ekuitas", headers: ["Kode", "Komponen", "Awal", "Perubahan", "Akhir"],
    rows: snapshot.rows.filter(r => r.section === "equity").map(r =>
      [text(r.code), text(r.label), amount(BigInt(r.opening)), amount(BigInt(r.movement)), amount(BigInt(r.closing))]) };
  equity.rows.push([text(""), text("Hasil dan penghasilan komprehensif kumulatif"), amount(openingResult),
    amount(closingResult - openingResult), amount(closingResult)]);
  const cash = cashFlowSection(snapshot.cashFlows);
  cash.rows.push([text("Saldo kas awal"), text(""), text(""), amount(BigInt(snapshot.openingCash))],
    [text("Saldo kas akhir"), text(""), text(""), amount(BigInt(snapshot.closingCash))]);
  return { title: "Posisi keuangan · SAK Entitas Privat", subtitle: base.subtitle, summary: base.summary,
    headers: base.headers, rows: base.rows, separateSheets: true,
    sections: [{ title: "Laba rugi dan penghasilan komprehensif", headers: ["Kode", "Akun", "Kelompok", "Periode"], rows: performance },
      equity, cash, base.sections![1], reportNoteAmounts(snapshot.rows)] };
}

export function privateEntityComparativeTable(
  current: NonprofitComparisonSnapshot & { profile?: string }, previous: NonprofitComparisonSnapshot & { profile?: string },
  currentNotes: string, previousNotes: string, scope: string,
): ExportTable {
  compareAccountingReports(current, previous);
  if (current.startsOn <= previous.startsOn) throw new Error("Periode pembanding harus lebih awal.");
  const a = privateEntityReport(current, currentNotes, scope), b = privateEntityReport(previous, previousNotes, scope);
  function compare(left: ExportSection, right: ExportSection, prefix: number, metrics: number, lastOnly: boolean): ExportSection {
    type Item = { labels: ExportCell[]; values: bigint[] };
    const collect = (section: ExportSection) => {
      const map = new Map<string, Item>();
      for (const row of section.rows) {
        const labels = row.slice(0, prefix), key = JSON.stringify(labels.map(c => c.text));
        const cells = lastOnly ? row.slice(-metrics) : row.slice(prefix, prefix + metrics);
        const values = cells.map(c => c.numeric ? BigInt(c.text) : 0n), old = map.get(key);
        map.set(key, { labels, values: values.map((v, i) => v + (old?.values[i] || 0n)) });
      }
      return map;
    };
    const l = collect(left), r = collect(right);
    const headers = lastOnly ? [left.headers.at(-1)!] : left.headers.slice(prefix, prefix + metrics);
    return { title: left.title, headers: [...left.headers.slice(0, prefix), ...headers.flatMap(h => [h + " utama", h + " pembanding"])],
      rows: [...new Set([...l.keys(), ...r.keys()])].map(key => [
        ...(l.get(key) || r.get(key))!.labels, ...headers.flatMap((_, i) =>
          [amount(l.get(key)?.values[i] || 0n), amount(r.get(key)?.values[i] || 0n)]),
      ]) };
  }
  const pos = compare({ title: a.title, headers: a.headers, rows: a.rows }, { title: b.title, headers: b.headers, rows: b.rows }, 3, 1, true);
  return { title: "Posisi keuangan komparatif · SAK Entitas Privat", subtitle: current.endsOn + " dibanding " + previous.endsOn + " · " + scope,
    headers: pos.headers, rows: pos.rows, separateSheets: true, sections: [
      compare(a.sections![0], b.sections![0], 3, 1, true), compare(a.sections![1], b.sections![1], 2, 1, true),
      compare(a.sections![2], b.sections![2], 1, 3, false),
      { title: "Catatan atas laporan keuangan", headers: ["Periode", "Catatan"], rows: [
        [text(current.startsOn), text(currentNotes || "Catatan belum diisi.")],
        [text(previous.startsOn), text(previousNotes || "Catatan belum diisi.")]] },
      reportNoteAmounts(current.rows, current.endsOn), reportNoteAmounts(previous.rows, previous.endsOn),
    ] };
}
