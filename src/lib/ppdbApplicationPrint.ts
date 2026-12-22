import type { ExportTable } from "../utils/accountingReportExport";
import type { ReportLetterhead } from "../utils/reportLetterhead";

type ApplicationCandidate = {
  registrationId: string; name: string; gender: string; grade: string; previousSchool: string;
  phone: string; email: string; dateApplied: string;
};

export function buildPpdbApplicationPrint(candidate: ApplicationCandidate, access: {
  contact: boolean; selectionStatus: boolean; stageLabel?: string;
}, letterhead?: ReportLetterhead): ExportTable {
  if (!candidate.registrationId || !candidate.name) throw new Error("Identitas pendaftaran belum tersedia.");
  const fields: Array<[string, string]> = [
    ["Nomor pendaftaran", candidate.registrationId], ["Nama lengkap", candidate.name],
    ["Jenis kelamin", candidate.gender === "L" ? "Laki-laki" : candidate.gender === "P" ? "Perempuan" : ""],
    ["Jenjang tujuan", candidate.grade], ["Asal sekolah", candidate.previousSchool],
  ];
  if (access.contact) fields.push(["Telepon", candidate.phone], ["Email", candidate.email]);
  if (access.selectionStatus) fields.push(["Tanggal pendaftaran", candidate.dateApplied], ["Tahap seleksi", access.stageLabel || ""]);
  return {
    title: "Formulir pendaftaran PPDB", subtitle: letterhead?.name || "Pesantren", letterhead, orientation: "portrait",
    headers: ["Keterangan", "Data pendaftar"],
    rows: fields.map(([label, value]) => [{ text: label }, { text: value?.trim() || "—" }]),
  };
}
