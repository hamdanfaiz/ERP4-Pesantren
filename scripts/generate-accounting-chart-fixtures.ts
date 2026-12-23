import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { accountingWorkbook } from "../src/utils/accountingReportExport";

const directory = process.argv[2];
if (!directory) throw new Error("Folder keluaran diperlukan.");
mkdirSync(directory, { recursive: true });
const monthlyActivity = [
  { month: "2026-01-01", income: "125000", expense: "45000", net: "80000", lines: 2 },
  { month: "2026-02-01", income: "80000", expense: "32000", net: "48000", lines: 3 },
];
const table = { title: "Keuangan", subtitle: "Periode uji", headers: ["Akun"], rows: [], monthlyActivity,
  sections: [{ title: "Penghasilan dan beban bulanan", headers: ["Bulan", "Penghasilan", "Beban"],
    rows: monthlyActivity.map(p => [{ text: p.month.slice(0, 7) }, { text: p.income, numeric: true }, { text: p.expense, numeric: true }]) }] };
for (const separateSheets of [false, true]) {
  writeFileSync(path.join(directory, separateSheets ? "multiple.xlsx" : "single.xlsx"), accountingWorkbook({ ...table, separateSheets }));
}
writeFileSync(path.join(directory, "precision.xlsx"), accountingWorkbook({ ...table,
  monthlyActivity: [{ ...monthlyActivity[0], income: "9007199254740993" }] }));
