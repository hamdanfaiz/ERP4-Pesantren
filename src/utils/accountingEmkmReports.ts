import type { ExportCell, ExportTable, StatementRow } from "./accountingReportExport";
import { compareAccountingReports, type ReportSnapshot } from "./accountingReportComparison";
import { reportNoteAmounts } from "./accountingReportNoteAmounts";

type EmkmSnapshot = {
  profile?: string; startsOn: string; endsOn: string; templateVersion: number; rows: StatementRow[];
  balanced?: boolean; cashReconciled?: boolean; unmapped?: number; untaggedCash?: number; invalidInternal?: number;
};
const text = (value: string): ExportCell => ({ text: value });
const amount = (value: bigint): ExportCell => ({ text: value.toString(), numeric: true });

// Only use explicitly mapped EMKM templates. Never reinterpret nonprofit restrictions as equity.
export function emkmReportTable(snapshot: EmkmSnapshot, notes: string, scope: string): ExportTable {
  if (snapshot.profile !== "sak_emkm") throw new Error("Profil laporan bukan SAK EMKM.");
  const position: ExportCell[][] = [], income: ExportCell[][] = [];
  let openingResult = 0n, closingResult = 0n, revenue = 0n, expense = 0n;
  const totals = { asset: [0n, 0n], liability: [0n, 0n], equity: [0n, 0n] };
  for (const row of snapshot.rows) {
    if (!/^-?\d+$/.test(row.opening) || !/^-?\d+$/.test(row.movement) || !/^-?\d+$/.test(row.closing))
      throw new Error("Nominal laporan belum valid.");
    const opening = BigInt(row.opening), movement = BigInt(row.movement), closing = BigInt(row.closing);
    if (opening + movement !== closing) throw new Error("Mutasi laporan tidak cocok dengan saldo.");
    if (row.section === "asset" || row.section === "liability" || row.section === "equity") {
      const group = row.section, label = { asset: "Aset", liability: "Liabilitas", equity: "Ekuitas" }[group];
      totals[group][0] += opening; totals[group][1] += closing;
      position.push([text(row.code), text(row.label), text(label), amount(opening), amount(closing)]);
    } else if (row.section === "income" || row.section === "expense") {
      const isIncome = row.section === "income";
      if (isIncome) { revenue += movement; openingResult += opening; closingResult += closing; }
      else { expense += movement; openingResult -= opening; closingResult -= closing; }
      income.push([text(row.code), text(row.label), text(isIncome ? "Pendapatan" : "Beban"), amount(movement)]);
    } else throw new Error("Pemetaan akun tidak sesuai profil SAK EMKM.");
  }
  for (const [key, label] of [["asset", "Total aset"], ["liability", "Total liabilitas"], ["equity", "Total ekuitas akun"]] as const)
    position.push([text(""), text(label), text(""), amount(totals[key][0]), amount(totals[key][1])]);
  position.push([text(""), text("Hasil kumulatif yang belum ditutup"), text("Ekuitas"), amount(openingResult), amount(closingResult)]);
  income.push([text(""), text("Laba / rugi"), text(""), amount(revenue - expense)]);
  const ready = snapshot.balanced === true && snapshot.cashReconciled === true && snapshot.unmapped === 0
    && snapshot.untaggedCash === 0 && snapshot.invalidInternal === 0 && notes.trim().length >= 3;
  return {
    title: "Posisi keuangan · SAK EMKM",
    subtitle: `${snapshot.startsOn} – ${snapshot.endsOn} · Templat ${snapshot.templateVersion} · ${scope}`,
    summary: [ready ? "Penyajian berdasarkan pemetaan templat." : "Draf: periksa pemetaan, rekonsiliasi dan catatan."],
    headers: ["Kode", "Akun", "Kelompok", "Awal", "Akhir"], rows: position,
    sections: [
      { title: "Laporan laba rugi", headers: ["Kode", "Akun", "Kelompok", "Periode"], rows: income },
      { title: "Catatan atas laporan keuangan", headers: ["Catatan"], rows: [[text(notes.trim() || "Catatan belum diisi.")]] },
      reportNoteAmounts(snapshot.rows),
    ], separateSheets: true,
  };
}

export function emkmComparativeTable(
  current: EmkmSnapshot & ReportSnapshot, previous: EmkmSnapshot & ReportSnapshot,
  currentNotes: string, previousNotes: string, scope: string,
): ExportTable {
  compareAccountingReports(current, previous);
  if (current.startsOn <= previous.startsOn) throw new Error("Periode pembanding harus lebih awal.");
  const a = emkmReportTable(current, currentNotes, scope), b = emkmReportTable(previous, previousNotes, scope);
  function compareRows(left: ExportCell[][], right: ExportCell[][], prefix: number, lastOnly: boolean) {
    type Item = { labels: ExportCell[]; value: bigint };
    function collect(rows: ExportCell[][]) {
      const result = new Map<string, Item>();
      for (const row of rows) {
        const labels = row.slice(0, prefix), key = JSON.stringify(labels.map(c => c.text));
        const cell = lastOnly ? row.at(-1)! : row[prefix];
        const value = cell?.numeric ? BigInt(cell.text) : 0n;
        const old = result.get(key);
        result.set(key, { labels, value: (old?.value || 0n) + value });
      }
      return result;
    }
    const l = collect(left), r = collect(right);
    return [...new Set([...l.keys(), ...r.keys()])].map(key => [
      ...(l.get(key) || r.get(key))!.labels, amount(l.get(key)?.value || 0n), amount(r.get(key)?.value || 0n),
    ]);
  }
  const position = compareRows(a.rows, b.rows, 3, true);
  const income = compareRows(a.sections![0].rows, b.sections![0].rows, 3, true);
  return { title: "Posisi keuangan komparatif · SAK EMKM",
    subtitle: `${current.endsOn} dibanding ${previous.endsOn} · ${scope}`,
    headers: ["Kode", "Akun", "Kelompok", "Utama", "Pembanding"], rows: position,
    sections: [{ title: "Laba rugi komparatif", headers: ["Kode", "Akun", "Kelompok", "Utama", "Pembanding"], rows: income },
      { title: "Catatan atas laporan keuangan", headers: ["Periode", "Catatan"],
        rows: [[text(current.startsOn), text(currentNotes || "Catatan belum diisi.")],
          [text(previous.startsOn), text(previousNotes || "Catatan belum diisi.")]] },
      reportNoteAmounts(current.rows, current.endsOn), reportNoteAmounts(previous.rows, previous.endsOn)], separateSheets: true };
}
