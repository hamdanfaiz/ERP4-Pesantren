import type { ExportTable } from "../utils/accountingReportExport";
import type { ReportLetterhead } from "../utils/reportLetterhead";

export type AcademicReportTemplate = { version: number; title: string; footer: string; showFollowUp: boolean };
const defaultTemplate: AcademicReportTemplate = { version: 1, title: "Rapor Akademik", footer: "", showFollowUp: true };
const reportStatuses: Record<string, string> = { unstarted: "Belum dimulai", draft: "Draf", validated: "Tervalidasi", published: "Terbit" };

type PublishedCard = {
  studentName: string; nis: string; className: string; status: string; comment: string | null;
  lines: { subject: string; assessmentType: string; category: string; score: number; remedialStatus: string }[] | null;
  publicationIdentity?: { version: number; studentName: string; nis: string; className: string; termName: string; letterhead: ReportLetterhead; template?: Omit<AcademicReportTemplate, "version"> } | null;
};

function academicCardTable(student: PublishedCard, term: string, preview: boolean, draftTemplate?: AcademicReportTemplate): ExportTable {
  if (!Array.isArray(student.lines)) throw new Error("Rincian rapor belum tersedia.");
  const identity = student.status === "published" && student.publicationIdentity && student.publicationIdentity.version >= 1
    ? student.publicationIdentity : null;
  const template = identity ? { ...defaultTemplate, ...identity.template, version: identity.version }
    : student.status !== "published" ? draftTemplate || defaultTemplate : defaultTemplate;
  const name = identity?.studentName ?? student.studentName;
  const nis = identity ? (student.nis ? identity.nis : "") : student.nis;
  const className = identity?.className ?? student.className;
  const termName = identity?.termName ?? term;
  const followUp = (status: string) => status === "Needed" ? "Perlu tindak lanjut" : status === "None" ? "Tuntas" : "Status belum tersedia";
  return {
    title: (preview && student.status !== "published" ? "Pratinjau " : "") + template.title,
    orientation: "portrait", subtitle: [termName, name, nis ? "NIS " + nis : "", className].filter(Boolean).join(" · "),
    ...(identity ? { letterhead: identity.letterhead } : {}),
    identity: [{ label: "Nama santri", value: name }, ...(nis ? [{ label: "NIS", value: nis }] : []),
      { label: "Kelas", value: className }, { label: "Semester", value: termName },
      { label: "Status", value: reportStatuses[student.status] || "Status belum tersedia" },
      ...(identity ? [{ label: "Versi templat", value: String(identity.version) }] : [])],
    headers: ["Mata pelajaran", "Jenis penilaian", "Kategori", "Nilai", ...(template.showFollowUp ? ["Tindak lanjut"] : [])],
    rows: student.lines.map(line => [{ text: line.subject }, { text: line.assessmentType }, { text: line.category },
      { text: String(line.score), numeric: true }, ...(template.showFollowUp ? [{ text: followUp(line.remedialStatus) }] : [])]),
    ...((student.comment || template.footer) ? { notes: [student.comment && "Catatan wali kelas: " + student.comment, template.footer].filter(Boolean).join("\n\n") } : {}),
  };
}

// Legacy reports and drafts use the current letterhead until a publication snapshot exists.
export function withAcademicReportLetterhead(table: ExportTable, current?: ReportLetterhead): ExportTable {
  return { ...table, letterhead: table.letterhead ?? current };
}

export function academicReportCardTable(student: PublishedCard, term: string): ExportTable {
  if (student.status !== "published") throw new Error("Rapor belum diterbitkan.");
  return academicCardTable(student, term, false);
}

export function academicReportCardPreviewTable(student: PublishedCard, term: string, template?: AcademicReportTemplate): ExportTable {
  if (!["unstarted", "draft", "validated", "published"].includes(student.status)) throw new Error("Status rapor tidak valid.");
  return academicCardTable(student, term, true, template);
}

export function academicClassReportTable(students: PublishedCard[], term: string, className: string): ExportTable {
  if (!students.length || students.some(student => student.status !== "published" || !Array.isArray(student.lines) || student.className !== className)) {
    throw new Error("Rapor kelas belum dapat diunduh.");
  }
  const rows = students.flatMap(student => (student.lines || []).map(line => {
    const identity = student.publicationIdentity && student.publicationIdentity.version >= 1 ? student.publicationIdentity : null;
    return [
      { text: identity ? identity.studentName : student.studentName },
      { text: student.nis ? (identity ? identity.nis : student.nis) : "" }, { text: line.subject },
      { text: line.assessmentType }, { text: line.category }, { text: String(line.score), numeric: true },
      { text: identity?.template?.showFollowUp === false ? "" : line.remedialStatus === "Needed" ? "Perlu tindak lanjut" : line.remedialStatus === "None" ? "Tuntas" : "Status belum tersedia" },
      { text: "Terbit" }, { text: identity ? String(identity.version) : "" },
    ];
  }));
  if (!rows.length || rows.length > 5000) throw new Error("Jumlah rincian rapor berada di luar batas unduhan.");
  return { title: "Rekap Rapor Akademik Kelas", subtitle: [term, className].filter(Boolean).join(" · "),
    headers: ["Santri", "NIS", "Mata pelajaran", "Jenis penilaian", "Kategori", "Nilai", "Tindak lanjut", "Status", "Versi templat"], rows };
}

export function academicClassReportCards(students: PublishedCard[], term: string, className: string): ExportTable[] {
  if (!students.length || students.length > 500 || students.some(student => student.className !== className)) {
    throw new Error("Rapor kelas belum dapat dicetak.");
  }
  return students.map(student => academicReportCardTable(student, term));
}
