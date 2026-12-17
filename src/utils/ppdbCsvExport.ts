import type { PpdbCandidateReadAccess } from "../server/ppdbPermissions";

export type PpdbCsvExportCandidate = {
  registrationId?: string | null;
  name?: string | null;
  previousSchool?: string | null;
  grade?: string | null;
  gender?: string | null;
  phone?: string | null;
  email?: string | null;
  dateApplied?: string | null;
  stage?: string | null;
};

function csvCell(value: unknown) {
  let text = value == null ? "" : String(value);
  // Spreadsheet programs can execute formula-like CSV cells. Prefix them even
  // when a value starts with whitespace or a control character.
  if (/^[\u0000-\u0020]*[=+@-]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

const STAGE_LABELS: Record<string, string> = {
  Registered: "Terdaftar",
  "Document Review": "Pemeriksaan dokumen",
  "Entry Exam": "Ujian masuk",
  Interview: "Wawancara",
  Accepted: "Diterima",
  Rejected: "Ditolak",
};

/** Export only the directory fields whose read permissions are granted. */
export function buildPpdbCandidatesCsv(
  candidates: PpdbCsvExportCandidate[],
  access: Pick<PpdbCandidateReadAccess, "candidateDirectory" | "candidateContact" | "selectionStatus">,
) {
  const columns: Array<{ label: string; value: (candidate: PpdbCsvExportCandidate) => unknown }> = [];
  if (access.candidateDirectory) {
    columns.push(
      { label: "Nomor pendaftaran", value: (candidate) => candidate.registrationId },
      { label: "Nama calon santri", value: (candidate) => candidate.name },
      { label: "Asal sekolah", value: (candidate) => candidate.previousSchool },
      { label: "Jenjang tujuan", value: (candidate) => candidate.grade },
      { label: "Jenis kelamin", value: (candidate) => candidate.gender === "P" ? "Perempuan" : candidate.gender === "L" ? "Laki-laki" : "" },
    );
  }
  if (access.candidateContact) {
    columns.push(
      { label: "Telepon", value: (candidate) => candidate.phone },
      { label: "Email", value: (candidate) => candidate.email },
    );
  }
  if (access.selectionStatus) {
    columns.push(
      { label: "Tanggal mendaftar", value: (candidate) => candidate.dateApplied },
      { label: "Tahap seleksi", value: (candidate) => STAGE_LABELS[String(candidate.stage || "")] || "" },
    );
  }
  if (!columns.length || !access.candidateDirectory) {
    throw new Error("Izin identitas calon santri diperlukan untuk mengekspor daftar PPDB.");
  }
  const lines = [
    columns.map((column) => csvCell(column.label)).join(","),
    ...candidates.map((candidate) => columns.map((column) => csvCell(column.value(candidate))).join(",")),
  ];
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}
