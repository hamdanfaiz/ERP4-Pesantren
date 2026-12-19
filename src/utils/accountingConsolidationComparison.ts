import type { ExportCell, ExportTable } from "./accountingReportExport";

type Balance = { account_id: string; code: string; name: string; opening: string; debit: string; credit: string; closing: string };
export type ConsolidationReport = {
  parent_id: string; status: string; current_source: boolean;
  config: { members: string[]; mappings: Array<{ entity_id: string; account_id: string; target_id: string }> };
  snapshot: { starts_on: string; ends_on: string; rows: Balance[] };
};

function rupiah(value: string): bigint {
  if (!/^-?\d+(?:\.0+)?$/.test(value)) throw new Error("Nominal konsolidasi tidak valid.");
  return BigInt(value.split(".")[0]);
}
function scope(report: ConsolidationReport): string {
  const mappings = report.config.mappings.map(m => JSON.stringify([m.entity_id, m.account_id, m.target_id])).sort();
  return JSON.stringify([[...report.config.members].sort(), mappings]);
}

export function compareConsolidations(current: ConsolidationReport, previous: ConsolidationReport): ExportTable {
  if (current.status !== "approved" || previous.status !== "approved" || !current.current_source || !previous.current_source)
    throw new Error("Pilih dua laporan disetujui dengan sumber yang masih sesuai.");
  if (current.parent_id !== previous.parent_id || scope(current) !== scope(previous))
    throw new Error("Badan hukum anggota dan pemetaan akun harus sama.");
  if (previous.snapshot.ends_on >= current.snapshot.starts_on)
    throw new Error("Periode pembanding harus berakhir sebelum periode utama.");
  const a = new Map(current.snapshot.rows.map(r => [r.account_id, r]));
  const b = new Map(previous.snapshot.rows.map(r => [r.account_id, r]));
  const ids = [...new Set([...a.keys(), ...b.keys()])].sort((x, y) =>
    (a.get(x) || b.get(x))!.code.localeCompare((a.get(y) || b.get(y))!.code, "id") || x.localeCompare(y));
  const text = (value: string): ExportCell => ({ text: value });
  const amount = (value: bigint): ExportCell => ({ text: String(value), numeric: true });
  const value = (row: Balance | undefined, key: "opening" | "debit" | "credit" | "closing") => rupiah(row?.[key] || "0");
  const rows = ids.map(id => {
    const x = a.get(id), y = b.get(id), label = (x || y)!;
    const primary = value(x, "closing"), prior = value(y, "closing");
    return [text(label.code), text(label.name), amount(primary), amount(prior), amount(primary - prior)];
  });
  const movements = ids.map(id => {
    const x = a.get(id), y = b.get(id), label = (x || y)!;
    return [text(label.code), text(label.name), ...(["opening", "debit", "credit"] as const)
      .flatMap(key => [amount(value(x, key)), amount(value(y, key))])];
  });
  return {
    title: "Neraca saldo konsolidasi komparatif",
    subtitle: `${current.snapshot.starts_on} – ${current.snapshot.ends_on} dibanding ${previous.snapshot.starts_on} – ${previous.snapshot.ends_on}`,
    summary: ["Badan hukum dan pemetaan akun sama. Saldo mencakup eliminasi masing-masing periode."],
    headers: ["Kode", "Akun", "Saldo utama", "Saldo pembanding", "Selisih saldo"], rows,
    sections: [{ title: "Rincian mutasi", headers: ["Kode", "Akun", "Awal utama", "Awal pembanding", "Debit utama", "Debit pembanding", "Kredit utama", "Kredit pembanding"], rows: movements }],
    separateSheets: true,
  };
}
