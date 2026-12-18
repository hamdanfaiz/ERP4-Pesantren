import type { ExportTable } from "./accountingReportExport";

export type PayrollReportLine = { number: string; name: string; basic: string; allowance: string; bonus: string; tax: string; deduction: string; net: string; employerAllocation?: string | null };
const components = [["basic", "Gaji pokok"], ["allowance", "Tunjangan"], ["bonus", "Bonus"], ["tax", "Pajak dipotong"], ["deduction", "Potongan lain"], ["net", "Bersih"]] as const;

export function payrollReportTable(lines: PayrollReportLine[], month: string, unit: string, slip = false, employerAmount = "0"): ExportTable {
  if (!lines.length || (slip && lines.length !== 1) || !/^20\d\d-(0[1-9]|1[0-2])-01$/.test(month)) throw new Error("Data laporan tidak valid.");
  if (!/^\d{1,14}$/.test(employerAmount)) throw new Error("Iuran pemberi kerja tidak valid.");
  const allocated = !slip && lines.some(l => l.employerAllocation != null);
  if (allocated && (lines.some(l => !/^\d{1,14}$/.test(l.employerAllocation || "")) ||
    lines.reduce((sum, l) => sum + BigInt(l.employerAllocation!), 0n) !== BigInt(employerAmount)))
    throw new Error("Rincian iuran pemberi kerja tidak seimbang.");
  for (const line of lines) {
    if (components.some(([k]) => !/^\d{1,14}$/.test(line[k])) ||
      BigInt(line.basic) + BigInt(line.allowance) + BigInt(line.bonus) - BigInt(line.tax) - BigInt(line.deduction) !== BigInt(line.net)) {
      throw new Error("Nominal penggajian tidak seimbang.");
    }
  }
  const text = (value: string) => ({ text: value });
  const amount = (value: string) => ({ text: value, numeric: true });
  return { title: slip ? "Slip penggajian" : "Register penggajian", subtitle: month.slice(0, 7) + " · " + unit
      + (!slip && BigInt(employerAmount) > 0n ? " · Iuran pemberi kerja Rp " + BigInt(employerAmount).toLocaleString("id-ID") : ""),
    headers: ["Nomor pegawai", "Nama", ...components.map(([, label]) => label), ...(allocated ? ["Iuran pemberi kerja"] : [])],
    rows: lines.map(line => [text(line.number), text(line.name), ...components.map(([k]) => amount(line[k])),
      ...(allocated ? [amount(line.employerAllocation!)] : [])]) };
}
