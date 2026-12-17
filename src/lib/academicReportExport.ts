import type { ExportTable } from "../utils/accountingReportExport";

type PublishedCard = {
  studentName: string; nis: string; className: string; status: string; comment: string | null;
  lines: { subject: string; assessmentType: string; category: string; score: number; remedialStatus: string }[] | null;
};

export function academicReportCardTable(student: PublishedCard, term: string): ExportTable {
  if (student.status !== "published" || !Array.isArray(student.lines)) throw new Error("Rapor belum diterbitkan.");
  const followUp = (status: string) => status === "Needed" ? "Perlu tindak lanjut" : status === "None" ? "Tuntas" : "Status belum tersedia";
  return {
    title: "Rapor Akademik", subtitle: [term, student.studentName, student.nis ? "NIS " + student.nis : "", student.className].filter(Boolean).join(" · "),
    headers: ["Mata pelajaran", "Jenis penilaian", "Kategori", "Nilai", "Tindak lanjut"],
    rows: student.lines.map(line => [{ text: line.subject }, { text: line.assessmentType }, { text: line.category },
      { text: String(line.score), numeric: true }, { text: followUp(line.remedialStatus) }]),
    ...(student.comment ? { notes: "Catatan wali kelas: " + student.comment } : {}),
  };
}
