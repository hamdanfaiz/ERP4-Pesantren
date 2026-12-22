import type { ExportTable } from "../utils/accountingReportExport";
import type { ReportLetterhead } from "../utils/reportLetterhead";
import { kitchenMaterialRequirements } from "./kitchenMaterialRequirements";
import { formatTenantDateTime, normalizeTenantTimeZone } from "./tenantTimeZone";

export function kitchenRequirementsExport(
  report: ReturnType<typeof kitchenMaterialRequirements>,
  options: { from: string; to: string; scope: "all" | "shortages"; refreshedAt: string | null; timeZone?: string; letterhead?: ReportLetterhead },
): ExportTable | null {
  if (!report.validRange || report.issues.length || !options.refreshedAt) return null;
  const rows = report.rows.filter(row => options.scope === "all" || (row.shortage !== null && row.shortage > 0));
  if (!rows.length || rows.some(row => row.available === null || row.shortage === null)) return null;
  return {
    title: options.scope === "shortages" ? "Daftar kekurangan bahan Kitchen" : "Rekap kebutuhan bahan Kitchen",
    subtitle: options.from + " s.d. " + options.to,
    letterhead: options.letterhead,
    orientation: "landscape",
    identity: [{ label: "Stok diperbarui", value: formatTenantDateTime(options.refreshedAt, normalizeTenantTimeZone(options.timeZone)) },
      { label: "Rencana", value: String(report.planCount) }],
    headers: ["Kode", "Bahan", "Satuan", "Kebutuhan", "Stok", "Kekurangan"],
    rows: rows.map(row => [
      { text: row.code }, { text: row.name }, { text: row.unit },
      { text: String(row.required), numeric: true }, { text: String(row.available), numeric: true },
      { text: String(row.shortage), numeric: true },
    ]),
    notes: "Kebutuhan dihitung dari rencana yang belum diproduksi. Stok mengikuti saldo saat laporan dimuat.",
  };
}
