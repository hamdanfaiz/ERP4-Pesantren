import type { ExportSection, ExportTable } from "../utils/accountingReportExport";
import type { ReportLetterhead } from "../utils/reportLetterhead";
import { ACADEMIC_SIGNATURE_ROLES, isAcademicSignatureRoles, type AcademicSignatureRole } from "./academicReportLayout";

export type AcademicReportTemplate = { version: number; title: string; footer: string; showFollowUp: boolean; showScoreSummary?: boolean; signatureRoles?: AcademicSignatureRole[] };
const defaultTemplate: AcademicReportTemplate = { version: 1, title: "Rapor Akademik", footer: "", showFollowUp: true, showScoreSummary: true, signatureRoles: [] };
const reportStatuses: Record<string, string> = { unstarted: "Belum dimulai", draft: "Draf", validated: "Tervalidasi", published: "Terbit" };

type PublishedCard = {
  studentName: string; nis: string; className: string; status: string; comment: string | null;
  lines: { subject: string; assessmentType: string; category: string; score: number; remedialStatus: string }[] | null;
  publicationIdentity?: { version: number; studentName: string; nis: string; className: string; termName: string; letterhead: ReportLetterhead; template?: Omit<AcademicReportTemplate, "version"> } | null;
};

// Descriptive averages keep formative and summative assessments separate.
// They do not replace a school's official weighted final grade.
function academicScoreGroups(lines: NonNullable<PublishedCard["lines"]>) {
  const groups = new Map<string, { subject: string; category: string; total: number; count: number }>();
  for (const line of lines) {
    if (!line.subject?.trim() || !line.category?.trim() || typeof line.score !== "number"
      || !Number.isFinite(line.score) || line.score < 0 || line.score > 100) throw new Error("Nilai rapor belum valid.");
    const subject = line.subject.trim(), category = line.category.trim();
    const key = JSON.stringify([subject, category]);
    const group = groups.get(key) || { subject, category, total: 0, count: 0 };
    group.total += line.score; group.count++; groups.set(key, group);
  }
  return groups;
}

const categoryLabel = (category: string) => category === "Formative" ? "Formatif" : category === "Summative" ? "Sumatif" : category;

export function academicScoreSummary(lines: NonNullable<PublishedCard["lines"]>): ExportSection | undefined {
  const groups = academicScoreGroups(lines);
  if (!groups.size) return undefined;
  return { title: "Rata-rata penilaian per mata pelajaran · bobot sama", headers: ["Mata pelajaran", "Kategori", "Jumlah penilaian", "Rata-rata"],
    scoreScale: { column: 3, max: 100 },
    rows: [...groups.values()].map(group => [
      { text: group.subject }, { text: categoryLabel(group.category) }, { text: String(group.count), numeric: true },
      { text: String(Number((group.total / group.count).toFixed(2))), numeric: true },
    ]) };
}

// A class summary uses the same published assessment lines and visibility settings as the cards.
function academicClassScoreSummary(students: PublishedCard[]): ExportSection | undefined {
  if (students.some(student => (student.publicationIdentity?.version ?? 0) >= 1 && student.publicationIdentity?.template?.showScoreSummary === false)) return undefined;
  const groups = new Map<string, { subject: string; category: string; total: number; count: number; students: number }>();
  for (const student of students) {
    for (const [key, score] of academicScoreGroups(student.lines || [])) {
      const group = groups.get(key) || { subject: score.subject, category: score.category, total: 0, count: 0, students: 0 };
      group.total += score.total; group.count += score.count; group.students++; groups.set(key, group);
    }
  }
  if (!groups.size) return undefined;
  return { title: "Rata-rata penilaian kelas · bobot sama", headers: ["Mata pelajaran", "Kategori", "Santri", "Penilaian", "Rata-rata"],
    scoreScale: { column: 4, max: 100 }, rows: [...groups.values()].map(group => [
      { text: group.subject }, { text: categoryLabel(group.category) }, { text: String(group.students), numeric: true },
      { text: String(group.count), numeric: true }, { text: String(Number((group.total / group.count).toFixed(2))), numeric: true },
    ]) };
}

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
  const scoreSummary = template.showScoreSummary !== false ? academicScoreSummary(student.lines) : undefined;
  const roles = isAcademicSignatureRoles(template.signatureRoles) ? template.signatureRoles : [];
  const signatureBlocks = ACADEMIC_SIGNATURE_ROLES.filter(role => roles.includes(role.key)).map(role => role.label);
  return {
    title: (preview && student.status !== "published" ? "Pratinjau " : "") + template.title,
    orientation: "portrait", subtitle: [termName, name, nis ? "NIS " + nis : "", className].filter(Boolean).join(" · "),
    ...(identity ? { letterhead: identity.letterhead } : {}),
    identity: [{ label: "Nama santri", value: name }, ...(nis ? [{ label: "NIS", value: nis }] : []),
      { label: "Kelas", value: className }, { label: "Semester", value: termName },
      { label: "Status", value: reportStatuses[student.status] || "Status belum tersedia" },
      ...(identity ? [{ label: "Versi templat", value: String(identity.version) }] : [])],
    headers: ["Mata pelajaran", "Jenis penilaian", "Kategori", "Nilai", ...(template.showFollowUp ? ["Tindak lanjut"] : [])],
    rows: student.lines.map(line => [{ text: line.subject }, { text: line.assessmentType }, { text: categoryLabel(line.category) },
      { text: String(line.score), numeric: true }, ...(template.showFollowUp ? [{ text: followUp(line.remedialStatus) }] : [])]),
    ...(scoreSummary ? { sections: [scoreSummary] } : {}),
    ...(signatureBlocks.length ? { signatureBlocks } : {}),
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
      { text: line.assessmentType }, { text: categoryLabel(line.category) }, { text: String(line.score), numeric: true },
      { text: identity?.template?.showFollowUp === false ? "" : line.remedialStatus === "Needed" ? "Perlu tindak lanjut" : line.remedialStatus === "None" ? "Tuntas" : "Status belum tersedia" },
      { text: "Terbit" }, { text: identity ? String(identity.version) : "" },
    ];
  }));
  if (!rows.length || rows.length > 5000) throw new Error("Jumlah rincian rapor berada di luar batas unduhan.");
  const summary = academicClassScoreSummary(students);
  return { title: "Rekap Rapor Akademik Kelas", subtitle: [term, className].filter(Boolean).join(" · "),
    headers: ["Santri", "NIS", "Mata pelajaran", "Jenis penilaian", "Kategori", "Nilai", "Tindak lanjut", "Status", "Versi templat"], rows,
    ...(summary ? { sections: [summary] } : {}) };
}

export function academicClassReportCards(students: PublishedCard[], term: string, className: string): ExportTable[] {
  if (!students.length || students.length > 500 || students.some(student => student.className !== className)) {
    throw new Error("Rapor kelas belum dapat dicetak.");
  }
  return students.map(student => academicReportCardTable(student, term));
}
