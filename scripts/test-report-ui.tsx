import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { FinanceReceivableAging } from "../src/components/FinanceReceivableAging";
import { FinanceCollectionReport } from "../src/components/FinanceCollectionReport";
import { FinanceStudentStatement } from "../src/components/FinanceStudentStatement";
import { TahfidzRankingExport } from "../src/components/TahfidzRankingExport";
import { academicClassReportTable, academicReportCardTable, academicReportCardPreviewTable, academicScoreSummary } from "../src/lib/academicReportExport";
import { AcademicReportCardPreview } from "../src/components/AcademicReportCardPreview";
import { AcademicClassReportPreview } from "../src/components/AcademicClassReportPreview";
import { isAcademicSignatureRoles } from "../src/lib/academicReportLayout";
import { academicReportReadiness } from "../src/lib/academicReportReadiness";
import { boardingAttendanceReport } from "../src/lib/boardingAttendanceReport";

const boarding = boardingAttendanceReport([
  { studentId: "s1", studentName: "Rahasia A", nis: "111", roomId: "r1", room: "Kamar A", status: "Hadir", markedAt: null },
  { studentId: "s2", studentName: "Rahasia B", nis: "222", roomId: "r1", room: "Kamar A", status: "Ghaib", markedAt: null },
  { studentId: "s3", studentName: "Rahasia C", nis: "333", roomId: "r2", room: "Kamar B", status: null, markedAt: null },
], "2026-12-18");
assert.deepEqual(boarding.rows.map(row => row.map(cell => cell.text)), [["Kamar A", "1", "1", "0", "2"], ["Kamar B", "0", "0", "1", "1"]]);
assert.doesNotMatch(JSON.stringify(boarding), /Rahasia|111|222|333/);
assert.equal(boardingAttendanceReport([], "2026-12-18").rows.length, 0);

const card = { studentName: "Santri Uji", nis: "123", className: "VII", status: "published", comment: "Baik",
  lines: [{ subject: "Fikih", assessmentType: "Ujian", category: "Pengetahuan", score: 85, remedialStatus: "None" }] };
const roster = [
  { classId: "a", className: "VII", status: "draft" }, { classId: "a", className: "VII", status: "published" },
  { classId: "b", className: "VIII", status: "validated" }, { classId: "b", className: "VIII", status: "unexpected" },
];
const readiness = academicReportReadiness(roster, "a", "published");
assert.equal(readiness.total, 2);
assert.deepEqual(readiness.counts, { unstarted: 0, draft: 1, validated: 0, published: 1, unknown: 0 });
assert.deepEqual(readiness.visible, [roster[1]]);
assert.deepEqual(academicReportReadiness(roster, "b", "unknown").visible, [roster[3]]);
assert.equal(academicReportReadiness(roster, "missing").total, 4);
const cardTable = academicReportCardTable(card, "Semester 1");
const batchMarkup = renderToStaticMarkup(<AcademicClassReportPreview cards={[cardTable, cardTable]} filename="rapor.pdf" onClose={() => {}} />);
assert.match(batchMarkup, /1 dari 2/);
assert.match(batchMarkup, /Cetak semua rapor/);
assert.match(batchMarkup, /Unduh semua PDF/);
assert.equal(renderToStaticMarkup(<AcademicClassReportPreview cards={[]} filename="rapor.pdf" onClose={() => {}} />), "");
assert.equal(cardTable.rows[0][3].text, "85");
assert.equal(cardTable.rows[0][4].text, "Tuntas");
assert.throws(() => academicReportCardTable({ ...card, status: "validated" }, "Semester 1"));
const classTable = academicClassReportTable([card, { ...card, studentName: "Santri B", nis: "" }], "Semester 1", "VII");
assert.equal(classTable.rows.length, 2);
assert.equal(classTable.rows[1][1].text, "");
assert.equal(classTable.rows[0][5].text, "85");
assert.throws(() => academicClassReportTable([], "Semester 1", "VII"));
assert.throws(() => academicClassReportTable([{ ...card, status: "validated" }], "Semester 1", "VII"));
assert.throws(() => academicClassReportTable([card], "Semester 1", "VIII"));

const scored = { ...card, lines: [
  { subject: "Fikih", assessmentType: "Latihan", category: "Formative", score: 70, remedialStatus: "Needed" },
  { subject: "Fikih", assessmentType: "Tugas", category: "Formative", score: 90, remedialStatus: "None" },
  { subject: "Fikih", assessmentType: "Ujian", category: "Summative", score: 95, remedialStatus: "None" },
  { subject: "Nahwu", assessmentType: "Ujian", category: "Summative", score: 0, remedialStatus: "Needed" },
] };
const summary = academicScoreSummary(scored.lines)!;
assert.deepEqual(summary.rows.map(row => row.map(cell => cell.text)), [
  ["Fikih", "Formatif", "2", "80"], ["Fikih", "Sumatif", "1", "95"], ["Nahwu", "Sumatif", "1", "0"],
]);
assert.deepEqual(summary.scoreScale, { column: 3, max: 100 });
const classSummary = academicClassReportTable([scored, { ...card, lines: [
  { ...scored.lines[0], score: 100 }, { ...scored.lines[2], score: 75 },
] }], "Semester 1", "VII").sections![0];
assert.deepEqual(classSummary.rows.map(row => row.map(cell => cell.text)), [
  ["Fikih", "Formatif", "2", "3", "86.67"], ["Fikih", "Sumatif", "2", "2", "85"], ["Nahwu", "Sumatif", "1", "1", "0"],
]);
assert.deepEqual(classSummary.scoreScale, { column: 4, max: 100 });
assert.equal(academicClassReportTable([scored, { ...card, publicationIdentity: {
  version: 1, studentName: card.studentName, nis: card.nis, className: card.className, termName: "Semester 1",
  letterhead: { name: "Pesantren" }, template: { title: "Rapor", footer: "", showFollowUp: true, showScoreSummary: false },
} }], "Semester 1", "VII").sections, undefined);
assert.match(renderToStaticMarkup(<AcademicReportCardPreview table={{ ...classTable, sections: [classSummary] }} published onClose={() => {}} />), /width:86.67%/);
assert.equal(academicScoreSummary([]), undefined);
assert.throws(() => academicScoreSummary([{ ...scored.lines[0], score: 101 }]));
assert.throws(() => academicScoreSummary([{ ...scored.lines[0], score: NaN }]));
const previewTable = academicReportCardPreviewTable({ ...scored, status: "draft" }, "Semester 1");
assert.deepEqual(previewTable.rows.map(row => row[2].text), ["Formatif", "Formatif", "Sumatif", "Sumatif"]);
assert.deepEqual(academicClassReportTable([scored], "Semester 1", "VII").rows.map(row => row[4].text), ["Formatif", "Formatif", "Sumatif", "Sumatif"]);
assert.deepEqual(previewTable.sections, [summary]);
const previewMarkup = renderToStaticMarkup(<AcademicReportCardPreview table={previewTable} published={false} onClose={() => {}} />);
assert.match(previewMarkup, /Rata-rata penilaian per mata pelajaran/);
assert.match(previewMarkup, /width:80%/);
assert.match(previewMarkup, /Formatif/);
assert.equal(isAcademicSignatureRoles(["homeroom", "guardian"]), true);
assert.equal(isAcademicSignatureRoles(["homeroom", "homeroom"]), false);
assert.equal(isAcademicSignatureRoles(["unknown"]), false);
const layout = { version: 2, title: "Rapor Semester", footer: "", showFollowUp: true,
  showScoreSummary: false, signatureRoles: ["homeroom", "principal"] as ("homeroom" | "principal")[] };
const configured = academicReportCardPreviewTable({ ...scored, status: "draft" }, "Semester 1", layout);
assert.equal(configured.sections, undefined);
assert.deepEqual(configured.signatureBlocks, ["Wali kelas", "Kepala pesantren"]);
assert.match(renderToStaticMarkup(<AcademicReportCardPreview table={configured} published={false} onClose={() => {}} />), /Kepala pesantren/);
const frozen = academicReportCardTable({ ...scored, publicationIdentity: { version: 2, studentName: scored.studentName,
  nis: scored.nis, className: scored.className, termName: "Semester 1", letterhead: { name: "Pesantren" }, template: layout } }, "Semester 1");
assert.deepEqual(frozen.signatureBlocks, configured.signatureBlocks);
assert.equal(frozen.sections, undefined);
// A cleared current NIS suppresses the snapshot NIS on both individual and class outputs.
const changedIdentity = { ...scored, nis: "NIS-BARU", publicationIdentity: { version: 2, studentName: "Nama saat terbit",
  nis: "NIS-TERBIT", className: scored.className, termName: "Semester 1", letterhead: { name: "Pesantren" }, template: layout } };
assert.equal(academicReportCardTable(changedIdentity, "Semester 1").identity?.find(item => item.label === "NIS")?.value, "NIS-TERBIT");
assert.equal(academicClassReportTable([changedIdentity], "Semester 1", "VII").rows[0][1].text, "NIS-TERBIT");
const clearedNis = { ...changedIdentity, nis: "" };
assert.equal(academicReportCardTable(clearedNis, "Semester 1").identity?.some(item => item.label === "NIS"), false);
assert.equal(academicClassReportTable([clearedNis], "Semester 1", "VII").rows[0][1].text, "");
const noPublishedNis = { ...changedIdentity, publicationIdentity: { ...changedIdentity.publicationIdentity, nis: "" } };
assert.equal(academicReportCardTable(noPublishedNis, "Semester 1").identity?.some(item => item.label === "NIS"), false);
assert.equal(academicClassReportTable([noPublishedNis], "Semester 1", "VII").rows[0][1].text, "");

const bill = { id: "b", santriName: "Santri Uji", type: "SPP", period: "Desember", amount: 100, paidAmount: 20, dueDate: "2026-12-01" };
const aging = renderToStaticMarkup(<FinanceReceivableAging bills={[bill]} date="2026-12-18" unit="Semua unit" />);
assert.match(aging, /Laporan umur piutang/);
assert.match(aging, /1–30 hari/);
assert.match(aging, /Unduh Excel/);
const invalid = renderToStaticMarkup(<FinanceReceivableAging bills={[{ ...bill, paidAmount: 101 }]} date="2026-12-18" unit="Semua unit" />);
assert.match(invalid, /Data piutang belum dapat dihitung/);
assert.doesNotMatch(invalid, /Unduh Excel/);
const collections = renderToStaticMarkup(<FinanceCollectionReport ledger={[
  { id: "l", type: "income", sourceType: "bill", sourceId: "b", amount: 20, date: "2026-12-18T01:00:00Z" },
]} bills={[bill]} date="2026-12-18" timeZone="Asia/Jakarta" unit="Semua unit" />);
assert.match(collections, /Laporan penerimaan tagihan/);
assert.match(collections, /SPP/);
const statement = renderToStaticMarkup(<FinanceStudentStatement bills={[
  { ...bill, subjectKey: "student:a", date: "2026-12-01", status: "unpaid", paidAmount: 0 },
]} ledger={[]} date="2026-12-18" timeZone="Asia/Jakarta" unit="Semua unit" />);
assert.match(statement, /Mutasi tagihan per santri/);
assert.match(statement, /Santri Uji/);
assert.doesNotMatch(statement, /Unduh PDF/);
const rankingData = {
  rankingMode: "lifetime_hafalan" as const, periodStart: null, businessDate: "2026-12-18", hasMore: true,
  students: [{ rank: 1, name: "Santri Uji", grade: "VII", halaqah: "A", hafalanAyahs: 100, ziyadahAyahs: null, ziyadahRecords: 2, ziyadahActiveDays: 2 }],
};
const ranking = renderToStaticMarkup(<TahfidzRankingExport ranking={rankingData} loadRanking={async () => rankingData} />);
assert.match(ranking, /PDF/);
assert.match(ranking, /Excel/);
