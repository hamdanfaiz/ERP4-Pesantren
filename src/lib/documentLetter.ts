import type { ExportTable } from "../utils/accountingReportExport";
import type { ReportLetterhead } from "../utils/reportLetterhead";

export const LETTER_TEMPLATES = {
  custom: { label: "Isi bebas", body: "" },
  notification: { label: "Pemberitahuan", body: "Dengan hormat,\n\nKami menyampaikan pemberitahuan mengenai [isi pemberitahuan].\n\nDemikian pemberitahuan ini disampaikan. Terima kasih atas perhatian Anda." },
  invitation: { label: "Undangan", body: "Dengan hormat,\n\nKami mengundang Anda untuk menghadiri [nama kegiatan] pada [tanggal, waktu, dan tempat].\n\nAtas perhatian dan kehadiran Anda, kami ucapkan terima kasih." },
  assignment: { label: "Surat tugas", body: "Dengan ini menugaskan [nama penerima tugas] untuk [uraian tugas] pada [waktu dan tempat].\n\nMohon tugas dilaksanakan sesuai ketentuan yang berlaku." },
} as const;
export type LetterTemplate = keyof typeof LETTER_TEMPLATES;

export type DocumentLetter = {
  documentId: string; number: string; subject: string; date: string; sender: string | null;
  recipient: string | null; status: string; version: number; template: LetterTemplate | null; body: string | null;
  templateId?: string | null; templateVersion?: number | null;
  approval?: { name: string; at: string } | null;
  signatory?: { id: string; name: string } | null;
  unitLetterhead?: LetterheadUnit | null;
  publicationLetterhead?: ReportLetterhead | null;
};
export type LetterheadUnit = { id: string; name: string; location: string };

// Suggest only a currently permitted profile unit for an unsaved letter.
export function initialLetterheadUnit(letter: DocumentLetter, units: LetterheadUnit[], profileUnitId: string | null) {
  if (letter.version !== 0 || !["registered", "rejected"].includes(letter.status)) return "";
  return units.some(unit => unit.id === profileUnitId) ? profileUnitId || "" : "";
}

export function unitReportLetterhead(unit: LetterheadUnit): ReportLetterhead {
  return { name: unit.name, address: unit.location || undefined };
}

export function documentLetterTable(letter: DocumentLetter, letterhead: ReportLetterhead | undefined): ExportTable {
  letterhead = letter.publicationLetterhead || letterhead;
  if (letter.status !== "approved" || !letter.version || !letter.body?.trim() || !letterhead) {
    throw new Error("Surat harus disetujui dan kop lembaga tersedia sebelum dicetak.");
  }
  return { title: letter.subject, subtitle: letter.number, letterhead, headers: [], rows: [],
    letter: { number: letter.number, date: letter.date, recipient: letter.recipient, sender: letter.sender, body: letter.body,
      approvedBy: letter.approval?.name, approvedAt: letter.approval?.at, signatoryName: letter.signatory?.name } };
}
