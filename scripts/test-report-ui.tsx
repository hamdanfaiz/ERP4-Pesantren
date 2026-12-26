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
import { accountingReportPreviewUsable, accountingReportReadiness } from "../src/lib/accountingReportReadiness";
import { accountingSetupSteps } from "../src/lib/accountingSetupReadiness";
import { AccountingSetupChecklist } from "../src/components/AccountingSetupChecklist";
import { FinancialReportVisuals } from "../src/components/FinancialReportVisuals";

assert.deepEqual(accountingSetupSteps({ entityCount: 0, hasSelectedEntity: false, accountCount: 0,
  postingAccountCount: 0, periodCount: 0, hasPostedJournal: false }).map(step => step.id), ["entity"]);
assert.deepEqual(accountingSetupSteps({ entityCount: 1, hasSelectedEntity: false, accountCount: 0,
  postingAccountCount: 0, periodCount: 0, hasPostedJournal: false }).map(step => step.id), ["select-entity"]);
assert.deepEqual(accountingSetupSteps({ entityCount: 1, hasSelectedEntity: true, accountCount: 0,
  postingAccountCount: 0, periodCount: 0, hasPostedJournal: false }).map(step => step.id), ["accounts", "period"]);
assert.deepEqual(accountingSetupSteps({ entityCount: 1, hasSelectedEntity: true, accountCount: 3,
  postingAccountCount: 0, periodCount: 1, hasPostedJournal: false }).map(step => step.id), ["posting-account"]);
assert.deepEqual(accountingSetupSteps({ entityCount: 1, hasSelectedEntity: true, accountCount: 3,
  postingAccountCount: 2, periodCount: 0, hasPostedJournal: false }).map(step => step.id), ["period"]);
const readyForFirstPosting = accountingSetupSteps({ entityCount: 1, hasSelectedEntity: true, accountCount: 3,
  postingAccountCount: 2, periodCount: 1, hasPostedJournal: false });
assert.deepEqual(readyForFirstPosting.map(step => step.id), ["journal"]);
assert.equal(accountingSetupSteps({ entityCount: 1, hasSelectedEntity: true, accountCount: 3,
  postingAccountCount: 2, periodCount: 1, hasPostedJournal: true }).length, 0);
const setupMarkup = renderToStaticMarkup(<AccountingSetupChecklist steps={readyForFirstPosting} canManage={false}
  canOpenJournals={true} onNavigate={() => {}} />);
assert.match(setupMarkup, /Persiapan data akuntansi/);
assert.match(setupMarkup, /jurnal seimbang/);
assert.match(setupMarkup, /Buka Jurnal/);
const restrictedSetupMarkup = renderToStaticMarkup(<AccountingSetupChecklist steps={readyForFirstPosting} canManage={false}
  canOpenJournals={false} onNavigate={() => {}} />);
assert.match(restrictedSetupMarkup, /Hubungi Admin/);
assert.doesNotMatch(restrictedSetupMarkup, /<button/);

const readinessReport = (overrides: Record<string, unknown> = {}) => ({
  profile: "sak_emkm", templateId: "template-1", templateVersion: 1, periodId: "period-1",
  startsOn: "2026-01-01", endsOn: "2026-12-31", unitId: null, fundId: null,
  rows: [
    { accountId: "account-1", fundId: null, code: "1-01", name: "Kas", section: "asset",
      label: "Kas", opening: "100", movement: "20", closing: "120" },
    { accountId: "account-2", fundId: null, code: "3-01", name: "Ekuitas", section: "equity",
      label: "Ekuitas", opening: "120", movement: "0", closing: "120" },
  ],
  cashFlows: [{ journalId: "journal-1", lineNo: 1, category: "operating", receipt: "20", payment: "0" }],
  assets: "120", liabilities: "0", netAssetsIncludingResult: "120", periodIncome: "0", periodExpense: "0",
  openingCash: "100", closingCash: "120", classifiedCashFlow: "20", unmapped: 0, untaggedCash: 0,
  invalidInternal: 0, balanced: true, cashReconciled: true,
  monthlyActivity: [{ month: "2026-12-01", income: "0", expense: "0", lines: 0 }],
  ...overrides,
});
const emptyReadinessReport = (overrides: Record<string, unknown> = {}) => readinessReport({
  rows: [], assets: "0", liabilities: "0", netAssetsIncludingResult: "0", periodIncome: "0", periodExpense: "0",
  openingCash: "0", closingCash: "0", classifiedCashFlow: "0", cashFlows: [], ...overrides,
});
assert.equal(accountingReportReadiness(null), "unknown");
assert.equal(accountingReportReadiness({ ...readinessReport(), profile: "unknown" }), "unknown");
assert.equal(accountingReportReadiness(emptyReadinessReport()), "no-posted-journals");
assert.equal(accountingReportReadiness(emptyReadinessReport({ unmapped: 2 })), "unmapped-accounts");
assert.equal(accountingReportReadiness(readinessReport()), "available");
assert.equal(accountingReportReadiness(readinessReport({ unmapped: -1 })), "unknown");
assert.equal(accountingReportReadiness(readinessReport({ unmapped: "0" })), "unknown");
assert.equal(accountingReportReadiness(readinessReport({ rows: [null] })), "unknown");
assert.equal(accountingReportReadiness(readinessReport({ rows: [[]] })), "unknown");
assert.equal(accountingReportReadiness(readinessReport({ rows: [{ id: "line" }] })), "unknown");
assert.equal(accountingReportReadiness(readinessReport({ startsOn: "2026-02-30" })), "unknown");
assert.equal(accountingReportReadiness(readinessReport({ cashFlows: undefined })), "unknown");
assert.equal(accountingReportReadiness(readinessReport({ cashFlows: [{ category: "unknown", receipt: "5", payment: "0", journalId: "j", lineNo: 1 }] })), "unknown");
assert.equal(accountingReportReadiness(readinessReport({ monthlyActivity: [{ month: "2026-12-01", income: "bad", expense: "0", lines: 0 }] })), "unknown");
assert.equal(accountingReportReadiness(readinessReport({ monthlyActivity: undefined })), "available");
assert.equal(accountingReportReadiness(readinessReport({ rows: [{ ...readinessReport().rows[0], closing: "121" }] })), "unknown");
assert.equal(accountingReportReadiness(readinessReport({ assets: "119" })), "unknown");
assert.equal(accountingReportReadiness(readinessReport({ periodIncome: "1" })), "unknown");
assert.equal(accountingReportReadiness(readinessReport({ classifiedCashFlow: "19" })), "unknown");
assert.equal(accountingReportReadiness(readinessReport({ balanced: false })), "unknown");
assert.equal(accountingReportReadiness(readinessReport({ cashReconciled: false })), "unknown");
const largeInteger = "9007199254740993";
assert.equal(accountingReportReadiness(readinessReport({
  rows: [
    { accountId: "large-asset", fundId: null, code: "1", name: "Kas", section: "asset", label: "Kas", opening: "0", movement: largeInteger, closing: largeInteger },
    { accountId: "large-equity", fundId: null, code: "3", name: "Ekuitas", section: "equity", label: "Ekuitas", opening: largeInteger, movement: "0", closing: largeInteger },
  ],
  cashFlows: [{ journalId: "large-journal", lineNo: 1, category: "operating", receipt: largeInteger, payment: "0" }],
  assets: largeInteger, liabilities: "0", netAssetsIncludingResult: largeInteger,
  openingCash: "0", closingCash: largeInteger, classifiedCashFlow: largeInteger,
})), "available");
const nonprofitReadinessRows = [
  { accountId: "a", fundId: null, code: "1", name: "Kas", section: "asset", label: "Kas", opening: "0", movement: "80", closing: "80" },
  { accountId: "l", fundId: null, code: "2", name: "Utang", section: "liability", label: "Utang", opening: "0", movement: "20", closing: "20" },
  { accountId: "nw", fundId: null, code: "3", name: "Bebas", section: "net_without", label: "Bebas", opening: "0", movement: "30", closing: "30" },
  { accountId: "nr", fundId: null, code: "4", name: "Terikat", section: "net_with", label: "Terikat", opening: "0", movement: "10", closing: "10" },
  { accountId: "iw", fundId: null, code: "5", name: "Pendapatan bebas", section: "income_without", label: "Pendapatan bebas", opening: "0", movement: "20", closing: "20" },
  { accountId: "ir", fundId: null, code: "6", name: "Pendapatan terikat", section: "income_with", label: "Pendapatan terikat", opening: "0", movement: "10", closing: "10" },
  { accountId: "ew", fundId: null, code: "7", name: "Beban bebas", section: "expense_without", label: "Beban bebas", opening: "0", movement: "5", closing: "5" },
  { accountId: "er", fundId: null, code: "8", name: "Beban terikat", section: "expense_with", label: "Beban terikat", opening: "0", movement: "5", closing: "5" },
];
assert.equal(accountingReportReadiness(readinessReport({ profile: "pesantren_2024", rows: nonprofitReadinessRows,
  assets: "80", liabilities: "20", netAssetsIncludingResult: "60", periodIncome: "30", periodExpense: "10" })), "available");
const privateReadinessRows = [
  { ...nonprofitReadinessRows[0], movement: "100", closing: "100" },
  nonprofitReadinessRows[1],
  { ...nonprofitReadinessRows[2], section: "equity", movement: "55", closing: "55" },
  { ...nonprofitReadinessRows[4], section: "income", movement: "40", closing: "40" },
  { ...nonprofitReadinessRows[6], section: "expense", movement: "10", closing: "10" },
  { accountId: "oci", fundId: null, code: "OCI", name: "OCI", section: "oci", label: "OCI", opening: "0", movement: "-5", closing: "-5" },
];
assert.equal(accountingReportReadiness(readinessReport({ profile: "sak_ep", rows: privateReadinessRows,
  assets: "100", liabilities: "20", netAssetsIncludingResult: "80", periodIncome: "40", periodExpense: "10" })), "available");
const completeReportState = { archived: false, scopeMatches: true, stale: false, refreshing: false };
assert.equal(accountingReportPreviewUsable(readinessReport(), completeReportState), true);
assert.equal(accountingReportPreviewUsable({ rows: [] }, completeReportState), false);
assert.equal(accountingReportPreviewUsable(emptyReadinessReport(), completeReportState), true);
assert.equal(accountingReportPreviewUsable(emptyReadinessReport(), { ...completeReportState, stale: true }), false);
assert.equal(accountingReportPreviewUsable(emptyReadinessReport(), { ...completeReportState, refreshing: true }), false);
assert.equal(accountingReportPreviewUsable(emptyReadinessReport(), { ...completeReportState, scopeMatches: false }), false);
assert.equal(accountingReportPreviewUsable(readinessReport(), {
  archived: true, scopeMatches: false, stale: true, refreshing: true,
}), true);
assert.equal(accountingReportPreviewUsable(readinessReport({ rows: [null] }), {
  archived: true, scopeMatches: false, stale: true, refreshing: true,
}), false);

const financialVisualReport = {
  profile: "sak_emkm", assets: "100", liabilities: "35", netAssetsIncludingResult: "65",
  periodIncome: "70", periodExpense: "20", unmapped: 0, untaggedCash: 0, invalidInternal: 0, cashReconciled: true,
  rows: [
    { accountId: "asset", code: "1-01", label: "Kas", fundId: "", section: "asset", closing: "100", movement: "100" },
    { accountId: "debt", code: "2-01", label: "Utang", fundId: "", section: "liability", closing: "35", movement: "35" },
    { accountId: "capital", code: "3-01", label: "Ekuitas", fundId: "", section: "equity", closing: "90", movement: "0" },
    { accountId: "income", code: "4-01", label: "Iuran", fundId: "", section: "income", closing: "5", movement: "70" },
    { accountId: "expense", code: "5-01", label: "Operasional", fundId: "", section: "expense", closing: "30", movement: "20" },
  ],
  cashFlows: [
    { category: "operating", receipt: "50", payment: "10", journalId: "journal-op", lineNo: 1 },
    { category: "investing", receipt: "0", payment: "0", journalId: "journal-invest", lineNo: 2 },
    { category: "financing", receipt: "0", payment: "0", journalId: "journal-finance", lineNo: 3 },
  ],
  monthlyActivity: [
    { month: "2026-11-01", income: "30", expense: "10", lines: 2 },
    { month: "2026-12-01", income: "40", expense: "10", lines: 2 },
  ],
};
const financialVisualMarkup = renderToStaticMarkup(<FinancialReportVisuals report={financialVisualReport}
  formatAmount={amount => "Rp " + amount} onAccount={() => {}} />);
assert.match(financialVisualMarkup, /aria-label="Ringkasan visual laporan"/);
assert.match(financialVisualMarkup, /Posisi keuangan/);
assert.match(financialVisualMarkup, /Kinerja periode/);
assert.match(financialVisualMarkup, /Arus kas neto per aktivitas/);
assert.match(financialVisualMarkup, /Penghasilan dan beban bulanan/);
assert.match(financialVisualMarkup, /Lihat rincian Aset/);
assert.match(financialVisualMarkup, /Rincian bulanan/);
const emptyFinancialVisualMarkup = renderToStaticMarkup(<FinancialReportVisuals report={{ ...financialVisualReport, rows: [] }}
  formatAmount={amount => "Rp " + amount} />);
assert.match(emptyFinancialVisualMarkup, /Belum ada akun terpetakan dalam laporan ini/);
assert.doesNotMatch(emptyFinancialVisualMarkup, /Penghasilan dan beban bulanan/);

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
