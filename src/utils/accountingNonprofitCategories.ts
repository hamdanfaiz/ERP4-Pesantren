import type { ExportTable } from "./accountingReportExport";
import type { NonprofitComparisonSnapshot, NonprofitSnapshot } from "./accountingNonprofitReports";
import { compareAccountingReports } from "./accountingReportComparison";

const categories = [
  ["operating", "Operasi"], ["investing", "Investasi"], ["financing", "Pendanaan"],
  ["income_tax", "Pajak penghasilan"], ["discontinued", "Operasi dihentikan"],
] as const;
type Category = typeof categories[number][0];
type Mapping = { code: string; category: string | null };
type Source = Pick<NonprofitSnapshot, "rows" | "startsOn" | "endsOn" | "unmapped"> & {
  periodIncome?: string; periodExpense?: string;
};

function integer(value: string) {
  if (!/^-?\d+$/.test(value)) throw new Error("Nominal laporan belum valid.");
  return BigInt(value);
}

/** Derive a category view from the selected non-profit snapshot and an approved account policy. */
export function nonprofitCategoryReport(source: Source, mappings: Mapping[], policyVersion: number, scope: string): ExportTable {
  if (source.unmapped || !Number.isSafeInteger(policyVersion) || policyVersion < 1) {
    throw new Error("Pemetaan laporan belum lengkap.");
  }
  const byCode = new Map<string, string | null>();
  for (const row of mappings) {
    if (byCode.has(row.code) && byCode.get(row.code) !== row.category) throw new Error("Kategori akun bertentangan.");
    byCode.set(row.code, row.category);
  }
  type Amounts = { without: bigint; with: bigint };
  const zero = (): Amounts => ({ without: 0n, with: 0n });
  const totals = new Map<Category, Amounts>(categories.map(([key]) => [key, zero()]));
  const accounts = new Map<string, { code: string; label: string; category: Category; amounts: Amounts }>();
  let income = 0n, expense = 0n;
  for (const row of source.rows) {
    const match = /^(income|expense)_(without|with)$/.exec(row.section);
    if (!match) continue;
    const value = integer(row.movement);
    if (match[1] === "income") income += value; else expense += value;
    if (value === 0n) continue;
    const category = byCode.get(row.code);
    if (!categories.some(([key]) => key === category)) throw new Error("Kategori akun belum dipetakan.");
    const key = category as Category;
    const entry = accounts.get(row.code) || { code: row.code, label: row.label, category: key, amounts: zero() };
    const restriction = match[2] as keyof Amounts;
    const signed = match[1] === "income" ? value : -value;
    entry.amounts[restriction] += signed;
    totals.get(key)![restriction] += signed;
    accounts.set(row.code, entry);
  }
  if ((source.periodIncome !== undefined && income !== integer(source.periodIncome)) ||
      (source.periodExpense !== undefined && expense !== integer(source.periodExpense))) {
    throw new Error("Total laporan belum cocok dengan sumber.");
  }
  const text = (value: string) => ({ text: value });
  const amount = (value: bigint) => ({ text: value.toString(), numeric: true });
  const rowFor = (code: string, label: string, category: string, v: Amounts) =>
    [text(code), text(label), text(category), amount(v.without), amount(v.with), amount(v.without + v.with)];
  const rows: ExportTable["rows"] = [];
  const grand = zero();
  const beforeFinancing = zero();
  for (const [category, label] of categories) {
    for (const entry of [...accounts.values()].filter(a => a.category === category).sort((a, b) => a.code.localeCompare(b.code))) {
      rows.push(rowFor(entry.code, entry.label, label, entry.amounts));
    }
    const subtotal = totals.get(category)!;
    rows.push(rowFor("", "Jumlah " + label, label, subtotal));
    if (category === "operating") {
      rows.push(rowFor("", "Surplus / defisit operasi", "", subtotal));
    }
    if (category === "operating" || category === "investing") {
      beforeFinancing.without += subtotal.without;
      beforeFinancing.with += subtotal.with;
    }
    if (category === "investing") {
      rows.push(rowFor("", "Surplus / defisit sebelum pendanaan dan pajak penghasilan", "", beforeFinancing));
    }
    grand.without += subtotal.without; grand.with += subtotal.with;
  }
  rows.push(rowFor("", "Total surplus / defisit", "", grand));
  return { title: "Kinerja Nonlaba Menurut Kategori", subtitle: source.startsOn + " – " + source.endsOn + " · " + scope,
    notes: "Penyajian turunan dari laporan terpilih dengan kebijakan kategori versi " + policyVersion +
      ". Beban mengurangi surplus. Tinjau kebijakan dan pengungkapan sebelum penerbitan.",
    headers: ["Kode", "Akun", "Kategori", "Tanpa pembatasan", "Dengan pembatasan", "Total"], rows };
}

// Apply one approved policy to both approved snapshots with identical scope.
export function nonprofitCategoryComparativeReport(current: NonprofitComparisonSnapshot, previous: NonprofitComparisonSnapshot,
  mappings: Mapping[], policyVersion: number, scope: string): ExportTable {
  compareAccountingReports(current, previous);
  if (current.startsOn <= previous.startsOn) throw new Error("Periode pembanding harus lebih awal.");
  const a = nonprofitCategoryReport(current, mappings, policyVersion, scope);
  const b = nonprofitCategoryReport(previous, mappings, policyVersion, scope);
  const key = (row: ExportTable["rows"][number]) => JSON.stringify(
    row[0].text ? ["account", row[0].text, row[2].text] : ["subtotal", row[1].text, row[2].text]);
  const left = new Map(a.rows.map(row => [key(row), row]));
  const right = new Map(b.rows.map(row => [key(row), row]));
  const before = new Map<string, string[]>(), trailing: string[] = [];
  let next: string | undefined;
  for (const k of [...right.keys()].reverse()) {
    if (left.has(k)) { next = k; continue; }
    if (next === undefined) trailing.push(k);
    else { const list = before.get(next) || []; list.push(k); before.set(next, list); }
  }
  const keys = [...left.keys()].flatMap(k => [...(before.get(k) || []).reverse(), k]).concat(trailing.reverse());
  const rows: ExportTable["rows"] = keys.flatMap(k => {
    const l = left.get(k), r = right.get(k), label = (l || r)!.slice(0, 3);
    return ["Tanpa pembatasan", "Dengan pembatasan", "Total"].map((restriction, i) => {
      const x = BigInt(l?.[i + 3].text || "0"), y = BigInt(r?.[i + 3].text || "0");
      return [...label, { text: restriction }, ...[x, y, x - y].map(n => ({ text: n.toString(), numeric: true }))];
    });
  });
  return { title: "Kinerja nonlaba komparatif menurut kategori",
    subtitle: current.startsOn + " – " + current.endsOn + " dibanding " + previous.startsOn + " – " + previous.endsOn + " · " + scope,
    notes: "Kedua periode menggunakan kebijakan kategori versi " + policyVersion + ".",
    headers: ["Kode", "Akun", "Kategori", "Pembatasan", "Utama", "Pembanding", "Selisih"], rows };
}
