import type { ExportTable } from "./accountingReportExport";

const amounts = ["basic", "allowance", "bonus", "tax", "deduction", "net"] as const;
export type AnnualPayrollLine = Record<typeof amounts[number], string> & {
  employeeId: string; number: string; name: string; months: number;
};

export function annualPayrollReport(items: AnnualPayrollLine[], year: string, unit: string): ExportTable {
  if (!/^\d{4}$/.test(year) || !items.length || items.length > 5000 ||
      new Set(items.map(x => x.employeeId)).size !== items.length) throw new Error("Data rekap tahunan tidak valid.");
  const totals = amounts.map(() => 0n);
  for (const x of items) {
    if (!x.employeeId || typeof x.name !== "string" || typeof x.number !== "string" ||
        !Number.isInteger(x.months) || x.months < 1 || x.months > 12 ||
        amounts.some(k => typeof x[k] !== "string" || !/^\d{1,18}$/.test(x[k])) ||
        BigInt(x.basic) + BigInt(x.allowance) + BigInt(x.bonus) - BigInt(x.tax) - BigInt(x.deduction) !== BigInt(x.net)) {
      throw new Error("Nominal rekap penggajian tidak seimbang.");
    }
    amounts.forEach((k, i) => { totals[i] += BigInt(x[k]); });
  }
  const text = (value: string) => ({ text: value });
  const number = (value: string) => ({ text: value, numeric: true });
  return { title: "Rekap penggajian tahunan", subtitle: year + " · " + unit,
    headers: ["Nomor pegawai", "Nama", "Bulan tercatat", "Gaji pokok", "Tunjangan", "Bonus", "Pajak dipotong", "Potongan lain", "Bersih"],
    rows: items.map(x => [text(x.number), text(x.name), number(String(x.months)), ...amounts.map(k => number(x[k]))]),
    sections: [{ title: "Jumlah", headers: ["Gaji pokok", "Tunjangan", "Bonus", "Pajak dipotong", "Potongan lain", "Bersih"],
      rows: [totals.map(n => number(n.toString()))] }],
    summary: ["Hanya penggajian disetujui pada unit dan tahun terpilih. Bulan tanpa catatan tidak dihitung."] };
}
