import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { jsPDF } from "jspdf";
import { strFromU8, unzipSync } from "fflate";
import { accountingReportCsv, accountingWorkbook, cashFlowSection, comparativeReportTable, financialStatementSections, financialReportIdentity, withAccountingComparisonPresentation, withAccountingReportPresentation, withMonthlyAccountingActivity } from "../src/utils/accountingReportExport";
import { accountingVisualSeries, cashFlowVisualSeries, financialVisualSource, monthlyAccountingActivity, monthlyActivityChart } from "../src/utils/accountingReportVisuals";
import { entityReportLetterhead, letterheadDetails, reportLetterhead } from "../src/utils/reportLetterhead";
import { documentLetterTable, initialLetterheadUnit, LETTER_TEMPLATES, type DocumentLetter } from "../src/lib/documentLetter";
import { academicClassReportTable, academicReportCardTable } from "../src/lib/academicReportExport";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { FinancialReportVisuals } from "../src/components/FinancialReportVisuals";
import { buildFinanceStudentStatement, financeStudentStatementTable } from "../src/lib/financeStudentStatement";
import { buildInstallmentReceipt } from "../src/lib/financeBillReceipt";
import { buildPpdbApplicationPrint } from "../src/lib/ppdbApplicationPrint";
import { compareAccountingReports, type ReportSnapshot } from "../src/utils/accountingReportComparison";
import { nonprofitComparativeTable, nonprofitReportTable, nonprofitSections, type NonprofitComparisonSnapshot } from "../src/utils/accountingNonprofitReports";
import { nonprofitCategoryReport, nonprofitCategoryComparativeReport } from "../src/utils/accountingNonprofitCategories";
import { payrollReportTable } from "../src/utils/payrollReports";
import { buildBudgetRealizationReport } from "../src/lib/budgetRealizationReport";
import { emkmComparativeTable, emkmReportTable } from "../src/utils/accountingEmkmReports";
import { privateEntityComparativeTable, privateEntityReport } from "../src/utils/accountingPrivateEntityReports";
import { prepareAccountingDraftBatch } from "../src/lib/accountingDraftBatch";
import { reportNoteAmounts } from "../src/utils/accountingReportNoteAmounts";
import { compareConsolidations, type ConsolidationReport } from "../src/utils/accountingConsolidationComparison";

const ppdbCandidate = { registrationId: "PPDB-001", name: "Calon Uji", gender: "P", grade: "SMP",
  previousSchool: "Sekolah Uji", phone: "081234", email: "uji@example.invalid", dateApplied: "2026-12-20" };
const restrictedForm = buildPpdbApplicationPrint(ppdbCandidate, { contact: false, selectionStatus: false }, { name: "Kop Uji" });
assert.equal(restrictedForm.letterhead?.name, "Kop Uji");
assert.ok(!JSON.stringify(restrictedForm.rows).includes(ppdbCandidate.email));
assert.ok(!JSON.stringify(restrictedForm.rows).includes(ppdbCandidate.dateApplied));
const fullForm = buildPpdbApplicationPrint(ppdbCandidate, { contact: true, selectionStatus: true, stageLabel: "Terdaftar" });
assert.ok(JSON.stringify(fullForm.rows).includes(ppdbCandidate.email));
assert.ok(JSON.stringify(fullForm.rows).includes("Terdaftar"));
assert.throws(() => buildPpdbApplicationPrint({ ...ppdbCandidate, registrationId: "" }, { contact: false, selectionStatus: false }));

const testLetter: DocumentLetter = { documentId: "uji", number: "001/UJI", subject: "Undangan",
  date: "2026-12-21", sender: "Pimpinan", recipient: "Wali", status: "approved", version: 1,
  template: "invitation", body: "Dengan hormat,\n\nHadir pada hari Senin." };
const letterTable = documentLetterTable(testLetter, { name: "Pesantren Uji" });
assert.equal(documentLetterTable({ ...testLetter, publicationLetterhead: { name: "Kop Terbit", logoUrl: "/logo-lama.png" } },
  { name: "Kop Baru" }).letterhead?.name, "Kop Terbit");
assert.equal(documentLetterTable({ ...testLetter, publicationLetterhead: { name: "Kop Terbit", logoUrl: "/logo-lama.png" } },
  undefined).letterhead?.logoUrl, "/logo-lama.png");
assert.equal(letterTable.letter?.body, testLetter.body);
assert.equal(documentLetterTable({ ...testLetter, signatory: { id: "uji", name: "Admin Uji" } },
  { name: "Pesantren Uji" }).letter?.signatoryName, "Admin Uji");
assert.equal(letterTable.letterhead?.name, "Pesantren Uji");
assert.throws(() => documentLetterTable({ ...testLetter, status: "in_review" }, { name: "Pesantren Uji" }));
assert.throws(() => documentLetterTable({ ...testLetter, version: 0 }, { name: "Pesantren Uji" }));
assert.throws(() => documentLetterTable(testLetter, undefined));
assert.ok(LETTER_TEMPLATES.invitation.body.includes("\n"));
const units = [{ id: "unit-a", name: "Unit A", location: "Alamat A" }];
const newLetter = { ...testLetter, status: "registered", version: 0 };
assert.equal(initialLetterheadUnit(newLetter, units, "unit-a"), "unit-a");
assert.equal(initialLetterheadUnit(newLetter, units, "unit-b"), "");
assert.equal(initialLetterheadUnit(newLetter, units, null), "");
assert.equal(initialLetterheadUnit({ ...newLetter, version: 1 }, units, "unit-a"), "");
assert.equal(initialLetterheadUnit({ ...newLetter, status: "approved" }, units, "unit-a"), "");

const letterhead = reportLetterhead({ schoolName: "  Pesantren\nUji ", address: "Jalan Uji",
  phone: "123", email: "uji@example.invalid" });
assert.equal(letterhead?.name, "Pesantren Uji");
assert.deepEqual(letterheadDetails(letterhead!), ["Jalan Uji", "Telp. 123 · Email uji@example.invalid"]);
assert.equal(reportLetterhead({ schoolName: " " }), undefined);
assert.deepEqual(entityReportLetterhead("Yayasan Lain", { schoolName: "Pesantren Uji", address: "Alamat lain" }),
  { name: "Yayasan Lain" });
assert.equal(entityReportLetterhead("pesantren uji", { schoolName: "Pesantren Uji", address: "Jalan Uji" })?.address, "Jalan Uji");
assert.equal(entityReportLetterhead(""), undefined);

assert.deepEqual(accountingVisualSeries([{ label: "Aset", amount: "9007199254740993" },
  { label: "Defisit", amount: "-9007199254740993" }]), {
  zero: 50, points: [
    { label: "Aset", amount: "9007199254740993", left: 50, width: 50 },
    { label: "Defisit", amount: "-9007199254740993", left: 0, width: 50 },
  ],
});
assert.deepEqual(accountingVisualSeries([{ label: "Nol", amount: "0" }]), {
  zero: 0, points: [{ label: "Nol", amount: "0", left: 0, width: 0 }],
});
assert.equal(accountingVisualSeries([{ label: "Tidak tersedia", amount: null }]), null);
assert.equal(accountingVisualSeries([{ label: "Tidak valid", amount: "12abc" }]), null);
assert.equal(accountingVisualSeries([{ label: "Tidak presisi", amount: Number.MAX_SAFE_INTEGER + 1 }]), null);
const cashVisual = cashFlowVisualSeries([
  { category: "operating", receipt: "9007199254740993", payment: "3" },
  { category: "investing", receipt: "0", payment: "12" },
  { category: "financing", receipt: "7", payment: "2" },
  { category: "internal", receipt: "500", payment: "0" },
]);
assert.deepEqual(cashVisual?.points.map(p => [p.label, p.amount]),
  [["Operasi", "9007199254740990"], ["Investasi", "-12"], ["Pendanaan", "5"]]);
assert.equal(cashFlowVisualSeries([]), null);
assert.equal(cashFlowVisualSeries([{ category: "internal", receipt: "5", payment: "5" }]), null);
assert.equal(cashFlowVisualSeries([{ category: "unknown", receipt: "5", payment: "0" }]), null);
assert.equal(cashFlowVisualSeries([{ category: "operating", receipt: "invalid", payment: "0" }]), null);
const visualReport = renderToStaticMarkup(React.createElement(FinancialReportVisuals, {
  report: { rows: [{}], profile: "sak_emkm", assets: "100", liabilities: "30",
    netAssetsIncludingResult: "70", periodIncome: "40", periodExpense: "10", unmapped: 1,
    cashFlows: [{ category: "investing", receipt: "0", payment: "12" }], cashReconciled: false },
  formatAmount: value => "Rp " + value,
}));
assert.match(visualReport, /Posisi keuangan/);
assert.match(visualReport, /Ekuitas/);
assert.match(visualReport, /Kinerja periode/);
assert.match(visualReport, /Rp 100/);
assert.match(visualReport, /belum dipetakan/);
assert.match(visualReport, /Arus kas neto per aktivitas/);
assert.match(visualReport, /Rp -12/);
assert.match(visualReport, /Arus kas belum cocok/);
const emptyVisual = renderToStaticMarkup(React.createElement(FinancialReportVisuals, {
  report: { rows: [] }, formatAmount: value => value,
}));
assert.match(emptyVisual, /Belum ada akun terpetakan/);

const monthly = { rows: [{}], periodIncome: "9007199254740990", periodExpense: "8", monthlyActivity: [
  { month: "2026-01-01", income: "9007199254740993", expense: "10", lines: 2 },
  { month: "2026-02-01", income: "-3", expense: "-2", lines: 2 },
] };
const months = monthlyAccountingActivity(monthly)!;
assert.equal(months[0].net, "9007199254740983");
assert.equal(months[1].net, "-1");
assert.ok(monthlyActivityChart(months).zero > 0);
const chart = monthlyActivityChart(months);
assert.equal(chart.labels.length, 2);
assert.deepEqual(chart.labels.map(l => l.month), ["2026-01-01", "2026-02-01"]);
assert.ok(chart.ticks.some(t => t.amount === "0"));
assert.ok(chart.ticks.some(t => t.amount === "9007199254740993"));
assert.ok(chart.ticks.every(t => t.y >= 20 && t.y <= 180));
const zeroChart = monthlyActivityChart([{ month: "2026-01-01", income: "0", expense: "0", net: "0", lines: 0 }]);
assert.deepEqual(zeroChart.ticks, [{ amount: "0", y: 180 }]);
assert.equal(zeroChart.labels[0].x, 500);
assert.equal(monthlyAccountingActivity({ ...monthly, periodIncome: "1" }), null);
assert.equal(monthlyAccountingActivity({ ...monthly, monthlyActivity: [...monthly.monthlyActivity].reverse() }), null);
assert.equal(monthlyAccountingActivity({ ...monthly, monthlyActivity: [{ ...monthly.monthlyActivity[0], income: "bad" }] }), null);
const monthlyMarkup = renderToStaticMarkup(React.createElement(FinancialReportVisuals, { report: monthly, formatAmount: v => v }));
assert.match(monthlyMarkup, /Penghasilan dan beban bulanan/);
assert.match(monthlyMarkup, /2026-02/);
const monthlyTable = withMonthlyAccountingActivity({ title: "Laporan", subtitle: "Uji", headers: ["Akun"], rows: [] }, monthly);
assert.equal(monthlyTable.sections?.[0].rows[1][3].text, "-1");
const monthlySheet = strFromU8(unzipSync(accountingWorkbook(monthlyTable))["xl/worksheets/sheet1.xml"]);
assert.match(monthlySheet, /2026-02/);

// Native Excel charts reference the same numeric cells as the reconciled report.
const chartActivity = [{ month: "2026-01-01", income: "125000", expense: "45000", net: "80000", lines: 2 },
  { month: "2026-02-01", income: "80000", expense: "32000", net: "48000", lines: 3 }];
const chartTable = { title: "Keuangan", subtitle: "Periode", headers: ["Akun"], rows: [], monthlyActivity: chartActivity,
  sections: [{ title: "Penghasilan dan beban bulanan", headers: ["Bulan", "Penghasilan", "Beban"], rows: chartActivity.map(p =>
    [{ text: p.month.slice(0, 7) }, { text: p.income, numeric: true }, { text: p.expense, numeric: true }]) }] };
for (const separateSheets of [false, true]) {
  const book = unzipSync(accountingWorkbook({ ...chartTable, separateSheets }));
  const chart = strFromU8(book["xl/charts/chart1.xml"]);
  const chartSheet = separateSheets ? "sheet2" : "sheet1";
  const sheet = strFromU8(book[`xl/worksheets/${chartSheet}.xml`]);
  assert.match(sheet, /<drawing .*r:id="rId1"/);
  assert.match(chart, /Penghasilan dan beban bulanan/);
  assert.match(chart, /\$B\$\d+:\$B\$\d+/);
  assert.match(chart, /<c:v>125000<\/c:v>/);
  assert.match(chart, separateSheets ? /2 Penghasilan dan beban bulanan/ : /Laporan/);
  assert.match(strFromU8(book[`xl/worksheets/_rels/${chartSheet}.xml.rels`]), /drawings\/drawing1.xml/);
  if (separateSheets) assert.equal(book["xl/worksheets/_rels/sheet1.xml.rels"], undefined);
  assert.match(strFromU8(book["xl/drawings/_rels/drawing1.xml.rels"]), /charts\/chart1.xml/);
}
const oversizedChart = unzipSync(accountingWorkbook({ ...chartTable, monthlyActivity: [{ ...chartActivity[0], income: "9007199254740993" }] }));
assert.equal(oversizedChart["xl/charts/chart1.xml"], undefined);
assert.match(strFromU8(oversizedChart["xl/worksheets/sheet1.xml"]), /Grafik Excel tidak dibuat/);

const visualChart = { title: "Posisi keuangan", series: { zero: 0, points: [
  { label: "Aset", amount: "200000", left: 0, width: 100 },
  { label: "Liabilitas", amount: "50000", left: 0, width: 25 },
] } };
for (const separateSheets of [false, true]) {
  const book = unzipSync(accountingWorkbook({ ...chartTable, visuals: [visualChart], separateSheets }));
  const position = strFromU8(book["xl/charts/chart1.xml"]);
  const monthly = strFromU8(book["xl/charts/chart2.xml"]);
  assert.match(position, /<c:barChart>/);
  assert.match(position, /<c:v>200000<\/c:v>/);
  assert.match(position, /\$B\$\d+:\$B\$\d+/);
  assert.match(monthly, /<c:lineChart>/);
  const drawing = strFromU8(book["xl/drawings/_rels/drawing1.xml.rels"]);
  assert.match(drawing, /charts\/chart1.xml/);
  if (separateSheets) {
    assert.match(strFromU8(book["xl/drawings/_rels/drawing2.xml.rels"]), /charts\/chart2.xml/);
    assert.match(strFromU8(book["xl/worksheets/_rels/sheet2.xml.rels"]), /drawing2.xml/);
  } else assert.match(drawing, /charts\/chart2.xml/);
}
const oversizedVisual = unzipSync(accountingWorkbook({ ...chartTable, monthlyActivity: undefined,
  visuals: [{ ...visualChart, series: { ...visualChart.series, points: [
    { label: "Aset", amount: "9007199254740993", left: 0, width: 100 },
  ] } }] }));
assert.equal(oversizedVisual["xl/charts/chart1.xml"], undefined);
assert.match(strFromU8(oversizedVisual["xl/worksheets/sheet1.xml"]), /9007199254740993/);
assert.match(strFromU8(oversizedVisual["xl/worksheets/sheet1.xml"]), /Grafik tidak dibuat/);

const installmentReceipt = buildInstallmentReceipt({ santriName: "Santri Uji", type: "SPP", period: "A" },
  { receiptNo: "KWT-UJI", amount: 25000, method: "Tunai Kasir", date: "2026-12-20T10:00:00Z" }, "Pesantren", "Asia/Jakarta",
  { name: "Lembaga Uji", address: "Alamat Uji", logoUrl: "/logo.png" });
assert.equal(installmentReceipt.letterhead?.name, "Lembaga Uji");
assert.equal(installmentReceipt.letterhead?.logoUrl, "/logo.png");
assert.equal(installmentReceipt.rows.at(-1)?.[1].text, "25000");
assert.throws(() => buildInstallmentReceipt({ santriName: "Santri Uji", type: "SPP", period: "A" },
  { receiptNo: null, amount: 25000, method: null, date: "2026-12-20" }, "Pesantren"));

const priorConsolidation: ConsolidationReport = {
  parent_id: "parent", status: "approved", current_source: true,
  config: { members: ["parent", "child"], mappings: [{ entity_id: "child", account_id: "c", target_id: "a" }] },
  snapshot: { starts_on: "2025-01-01", ends_on: "2025-12-31", rows: [
    { account_id: "a", code: "01", name: "Kas", opening: "0", debit: "9007199254740993", credit: "0", closing: "9007199254740993" },
  ] },
};
const currentConsolidation: ConsolidationReport = {
  ...priorConsolidation, config: { ...priorConsolidation.config, members: ["child", "parent"] },
  snapshot: { starts_on: "2026-01-01", ends_on: "2026-12-31", rows: [
    { ...priorConsolidation.snapshot.rows[0], opening: "9007199254740993", debit: "5", closing: "9007199254740998" },
  ] },
};
const consolidatedComparison = compareConsolidations(currentConsolidation, priorConsolidation);
assert.equal(consolidatedComparison.rows[0][4].text, "5");
assert.equal(consolidatedComparison.sections?.[0].rows[0][4].text, "5");
const consolidatedSheets = unzipSync(accountingWorkbook(consolidatedComparison));
assert.match(strFromU8(consolidatedSheets["xl/worksheets/sheet1.xml"]), /9007199254740998/);
assert.match(strFromU8(consolidatedSheets["xl/worksheets/sheet2.xml"]), /9007199254740993/);
assert.throws(() => compareConsolidations({ ...currentConsolidation, current_source: false }, priorConsolidation));
assert.throws(() => compareConsolidations({ ...currentConsolidation, status: "draft" }, priorConsolidation));
assert.throws(() => compareConsolidations({ ...currentConsolidation, config: { ...currentConsolidation.config, mappings: [] } }, priorConsolidation));
assert.throws(() => compareConsolidations(priorConsolidation, currentConsolidation));

const previous: ReportSnapshot = { templateId: "t", periodId: "p1", unitId: null, fundId: null, startsOn: "2026-01-01",
  rows: [{ accountId: "a", fundId: "f", code: "001", label: "Kas & bank", section: "asset", movement: "-10", closing: "9007199254740993" }] };
const comparison = compareAccountingReports({ ...previous, periodId: "p2", startsOn: "2027-01-01",
  rows: [{ ...previous.rows[0], movement: "5", closing: "9007199254740998" }] }, previous);
const comparisonTable = comparativeReportTable(comparison, { current: "2027-01-01", previous: "2026-01-01",
  unit: "Semua unit", fund: "Semua dana", fundNames: { f: "Dana pendidikan" } });
assert.deepEqual(comparisonTable.rows[0].map(c => c.text), ["001", "Kas & bank", "Dana pendidikan", "5", "-10", "9007199254740998", "9007199254740993", "5"]);
assert.equal(comparisonTable.visuals?.[0].series.points[0].amount, "5");
const comparisonSheet = strFromU8(unzipSync(accountingWorkbook(comparisonTable))["xl/worksheets/sheet1.xml"]);
assert.match(comparisonSheet, /9007199254740998/);
assert.match(comparisonSheet, /Kas &amp; bank/);
assert.match(comparisonSheet, /<v>-10<\/v>/);
assert.ok(unzipSync(accountingWorkbook(comparisonTable))["xl/charts/chart1.xml"]);

const statementRows = [
  ["asset", "0", "100", "100"], ["liability", "0", "20", "20"],
  ["net_without", "40", "10", "50"], ["income_with", "0", "40", "40"],
  ["expense_with", "0", "10", "10"],
].map(([section, opening, movement, closing]) => ({ section, code: section, label: section, opening, movement, closing }));
const [position, changes] = financialStatementSections(statementRows);
const nonprofit = { startsOn: "2026-01-01", endsOn: "2026-12-31", templateVersion: 1, rows: statementRows,
  cashFlows: [{ category: "operating", receipt: "40", payment: "10" }],
  openingCash: "70", closingCash: "100", unmapped: 0, untaggedCash: 0 };
const nonprofitParts = nonprofitSections(nonprofit, "Kebijakan uji");
const categorySource = { ...nonprofit, periodIncome: "40", periodExpense: "10" };
const categoryMappings = [{ code: "income_with", category: "operating" }, { code: "expense_with", category: "financing" }];
const categoryReport = nonprofitCategoryReport(categorySource, categoryMappings, 2, "Semua unit");
assert.deepEqual(categoryReport.rows.at(-1)?.slice(3).map(c => c.text), ["0", "30", "30"]);
assert.equal(categoryReport.rows.find(r => r[1].text === "Jumlah Pendanaan")?.at(-1)?.text, "-10");
assert.deepEqual(categoryReport.rows.find(r => r[1].text === "Surplus / defisit operasi")?.slice(3).map(c => c.text),
  ["0", "40", "40"]);
assert.deepEqual(categoryReport.rows.find(r => r[1].text === "Surplus / defisit sebelum pendanaan dan pajak penghasilan")
  ?.slice(3).map(c => c.text), ["0", "40", "40"]);
const investingSource = { ...categorySource, rows: [...categorySource.rows, {
  section: "income_without", code: "investing", label: "Investasi", opening: "0", movement: "7", closing: "7",
}], periodIncome: "47" };
const investing = nonprofitCategoryReport(investingSource, [...categoryMappings, { code: "investing", category: "investing" }], 2, "");
assert.deepEqual(investing.rows.find(r => r[1].text === "Surplus / defisit sebelum pendanaan dan pajak penghasilan")
  ?.slice(3).map(c => c.text), ["7", "40", "47"]);
assert.deepEqual(investing.rows.at(-1)?.slice(3).map(c => c.text), ["7", "30", "37"]);
assert.match(strFromU8(unzipSync(accountingWorkbook(categoryReport))["xl/worksheets/sheet1.xml"]), /Kinerja Nonlaba/);
assert.throws(() => nonprofitCategoryReport(categorySource, categoryMappings.slice(0, 1), 2, ""));
assert.throws(() => nonprofitCategoryReport({ ...categorySource, periodIncome: "41" }, categoryMappings, 2, ""));
assert.throws(() => nonprofitCategoryReport(categorySource, [...categoryMappings, { code: "income_with", category: "investing" }], 2, ""));
assert.throws(() => nonprofitCategoryReport({ ...categorySource, unmapped: 1 }, categoryMappings, 2, ""));
assert.equal(nonprofitParts.performance.rows.at(-1)?.at(-1)?.text, "30");
assert.deepEqual(nonprofitParts.cash.rows.slice(-2).map(r => r.at(-1)?.text), ["70", "100"]);
const nonprofitBook = unzipSync(accountingWorkbook(nonprofitReportTable(nonprofit, "Kebijakan uji", "bundle", "Semua unit")));
const disclosedNonprofit = { ...nonprofit, releaseDisclosures: [
  { id: "r1", number: 12, date: "2026-06-01", fromFund: "Terikat", toFund: "Bebas", evidence: "Bukti uji", amount: "60", movement: "Pelepasan" },
  { id: "r1", number: 12, date: "2026-07-01", fromFund: "Terikat", toFund: "Bebas", evidence: "Koreksi uji", amount: "-60", movement: "Pembalikan" },
] };
const disclosedBook = unzipSync(accountingWorkbook(nonprofitReportTable(disclosedNonprofit, "Catatan", "bundle", "Semua unit")));
assert.match(strFromU8(disclosedBook["xl/workbook.xml"]), /Pengungkapan pelepasan dana/);
assert.ok(nonprofitReportTable(disclosedNonprofit, "", "changes", "").sections?.[0].rows.some(r => r[5].text === "-60"));
assert.equal(Object.keys(nonprofitBook).filter(n => /^xl\/worksheets\/sheet\d+\.xml$/.test(n)).length, 6);
assert.match(strFromU8(nonprofitBook["xl/workbook.xml"]), /Catatan atas laporan keuangan/);
assert.match(strFromU8(nonprofitBook["xl/worksheets/sheet5.xml"]), /Kebijakan uji/);
assert.match(strFromU8(nonprofitBook["xl/worksheets/sheet6.xml"]), /Rincian angka catatan/);
assert.equal(reportNoteAmounts([{ section: "asset", code: "1", label: "Kas", opening: "0", movement: "9007199254740993", closing: "9007199254740993" },
  { section: "asset", code: "2", label: "Kosong", opening: "0", movement: "0", closing: "0" }]).rows.length, 1);
assert.throws(() => reportNoteAmounts([{ section: "asset", code: "1", label: "Kas", opening: "0", movement: "1.5", closing: "1.5" }]));
assert.equal(reportNoteAmounts([{ section: "asset", code: "1", label: "Kas", fundId: "dana-1",
  opening: "0", movement: "1", closing: "1" }]).rows[0][3].text, "dana-1");
assert.match(nonprofitReportTable({ ...nonprofit, unmapped: 1 }, "", "position", "Semua unit").summary!.join(" "), /Draf/);
const previousNonprofit: NonprofitComparisonSnapshot = { ...nonprofit, templateId: "t", periodId: "p1", unitId: null, fundId: null,
  rows: nonprofit.rows.map((row, i) => ({ ...row, accountId: String(i), fundId: null })) };
const currentNonprofit: NonprofitComparisonSnapshot = { ...previousNonprofit, periodId: "p2", startsOn: "2027-01-01", endsOn: "2027-12-31",
  rows: previousNonprofit.rows.map(row => row.section === "asset" ? { ...row, closing: "9007199254740993" } : row) };
const categoryComparison = nonprofitCategoryComparativeReport(currentNonprofit, previousNonprofit, categoryMappings, 2, "Semua unit");
assert.deepEqual(categoryComparison.rows.find(r => r[1].text === "Surplus / defisit operasi" && r[3].text === "Total")
  ?.slice(-3).map(c => c.text), ["40", "40", "0"]);
const changedCategory = { ...currentNonprofit, rows: currentNonprofit.rows.map(r => r.section === "income_with"
  ? { ...r, label: "Nama baru", movement: "60" } : r) };
const changedComparison = nonprofitCategoryComparativeReport(changedCategory, previousNonprofit, categoryMappings, 2, "");
assert.deepEqual(changedComparison.rows.find(r => r[1].text === "Nama baru" && r[3].text === "Total")
  ?.slice(-3).map(c => c.text), ["60", "40", "20"]);
assert.equal(changedComparison.rows.filter(r => r[0].text === "income_with").length, 3);
assert.throws(() => nonprofitCategoryComparativeReport(currentNonprofit, { ...previousNonprofit, unitId: "other" }, categoryMappings, 2, ""));
assert.throws(() => nonprofitCategoryComparativeReport(previousNonprofit, currentNonprofit, categoryMappings, 2, ""));
assert.throws(() => nonprofitCategoryComparativeReport(currentNonprofit, previousNonprofit, categoryMappings.slice(0, 1), 2, ""));
assert.match(strFromU8(unzipSync(accountingWorkbook(changedComparison))["xl/worksheets/sheet1.xml"]), /<v>20<\/v>/);
const nonprofitComparison = nonprofitComparativeTable(currentNonprofit, previousNonprofit, "Catatan kini", "Catatan lalu", "Semua unit");
const emkmRows = [
  ["asset", "100", "0", "100"], ["liability", "20", "0", "20"], ["equity", "50", "0", "50"],
  ["income", "30", "40", "70"], ["expense", "0", "10", "10"],
].map(([section, opening, movement, closing], i) => ({
  section, opening, movement, closing, code: String(i), label: section, accountId: String(i), fundId: null,
}));
const emkm = { ...previousNonprofit, profile: "sak_emkm", rows: emkmRows, balanced: true, cashReconciled: true, invalidInternal: 0 };
const emkmTable = emkmReportTable(emkm, "Catatan uji", "Semua unit");
assert.equal(emkmTable.rows.at(-1)?.at(-1)?.text, "60");
assert.equal(emkmTable.sections?.[0].rows.at(-1)?.at(-1)?.text, "30");
assert.match(emkmReportTable(emkm, "", "Semua unit").summary!.join(" "), /Draf/);
assert.throws(() => emkmReportTable({ ...emkm, profile: "pesantren_2024" }, "", ""));
assert.throws(() => emkmReportTable({ ...emkm, rows: [{ ...emkmRows[0], section: "net_with" }] }, "", ""));
assert.throws(() => emkmReportTable({ ...emkm, rows: [{ ...emkmRows[0], closing: "101" }] }, "", ""));
const emkmComparison = emkmComparativeTable({ ...emkm, periodId: "p2", startsOn: "2027-01-01", endsOn: "2027-12-31" },
  emkm, "Catatan kini", "Catatan lalu", "Semua unit");
assert.deepEqual(emkmComparison.rows[0].slice(-2).map(c => c.text), ["100", "100"]);
assert.equal(Object.keys(unzipSync(accountingWorkbook(emkmTable))).filter(n => /^xl\/worksheets\/sheet\d+\.xml$/.test(n)).length, 4);
const privateEntity = { ...emkm, profile: "sak_ep", rows: [...emkmRows,
  { section: "oci", opening: "0", movement: "-5", closing: "-5", code: "OCI", label: "Penghasilan lain", accountId: "oci", fundId: null }] };
const privateTable = privateEntityReport(privateEntity, "Catatan uji", "Semua unit");
assert.equal(privateTable.rows.at(-1)?.at(-1)?.text, "55");
assert.equal(privateTable.sections?.[0].rows.at(-2)?.at(-1)?.text, "30");
assert.equal(privateTable.sections?.[0].rows.at(-1)?.at(-1)?.text, "25");
assert.equal(Object.keys(unzipSync(accountingWorkbook(privateTable))).filter(n => /^xl\/worksheets\/sheet\d+\.xml$/.test(n)).length, 6);
const privateComparison = privateEntityComparativeTable({ ...privateEntity, periodId: "p2", startsOn: "2027-01-01", endsOn: "2027-12-31" },
  privateEntity, "Catatan kini", "Catatan lalu", "Semua unit");
assert.deepEqual(privateComparison.rows.at(-1)?.slice(-2).map(c => c.text), ["55", "55"]);
assert.throws(() => privateEntityReport(emkm, "", ""));
assert.deepEqual(nonprofitComparison.rows[0].slice(-2).map(c => c.text), ["9007199254740993", "100"]);
assert.deepEqual(nonprofitComparison.sections?.map(s => s.title), ["Kinerja keuangan", "Perubahan aset neto", "Arus kas langsung", "Catatan atas laporan keuangan",
  "Rincian angka catatan · 2027-12-31", "Rincian angka catatan · 2026-12-31"]);
assert.equal(nonprofitComparison.sections?.[2].rows.at(-1)?.at(-1)?.text, "100");
assert.equal(Object.keys(unzipSync(accountingWorkbook(nonprofitComparison))).filter(n => /^xl\/worksheets\/sheet\d+\.xml$/.test(n)).length, 7);
assert.throws(() => nonprofitComparativeTable(currentNonprofit, { ...previousNonprofit, unitId: "other" }, "", "", ""));
assert.throws(() => nonprofitComparativeTable(previousNonprofit, currentNonprofit, "", "", ""));
const historicalOnly = nonprofitComparativeTable({ ...currentNonprofit, rows: currentNonprofit.rows.filter(r => r.section !== "asset") },
  previousNonprofit, "", "", "Semua unit");
assert.deepEqual(historicalOnly.rows[0].slice(0, 3).map(c => c.text), ["asset", "asset", "Aset"]);
assert.deepEqual(historicalOnly.rows[0].slice(-2).map(c => c.text), ["0", "100"]);
const payrollLine = { number: "P01", name: "Pegawai Uji", basic: "1000", allowance: "100", bonus: "50", tax: "100", deduction: "50", net: "1000" };
assert.equal(payrollReportTable([payrollLine], "2027-01-01", "Unit Uji", true).title, "Slip penggajian");
assert.equal(payrollReportTable([payrollLine], "2027-01-01", "Unit Uji").rows[0].at(-1)?.text, "1000");
assert.match(payrollReportTable([payrollLine], "2027-01-01", "Unit Uji", false, "75").subtitle || "", /Iuran pemberi kerja/);
assert.doesNotMatch(payrollReportTable([payrollLine], "2027-01-01", "Unit Uji", true, "75").subtitle || "", /Iuran pemberi kerja/);
assert.throws(() => payrollReportTable([payrollLine], "2027-01-01", "Unit Uji", false, "-1"));
assert.equal(payrollReportTable([{ ...payrollLine, employerAllocation: "75" }], "2027-01-01", "Unit Uji", false, "75").rows[0].at(-1)?.text, "75");
assert.throws(() => payrollReportTable([{ ...payrollLine, employerAllocation: "74" }], "2027-01-01", "Unit Uji", false, "75"));
assert.equal(payrollReportTable([{ ...payrollLine, employerAllocation: "75" }], "2027-01-01", "Unit Uji", true, "75").rows[0].at(-1)?.text, "1000");
const budgetLine = { department: "Pendidikan", category: "Alat", allocatedAmount: 100, actualAmount: 125 };
assert.equal(buildBudgetRealizationReport([budgetLine]).remaining, -25);
assert.equal(buildBudgetRealizationReport([budgetLine, { ...budgetLine, actualAmount: 0 }]).allocated, 200);
assert.throws(() => buildBudgetRealizationReport([{ ...budgetLine, actualAmount: null }]));
assert.throws(() => buildBudgetRealizationReport([{ ...budgetLine, allocatedAmount: 1.5 }]));
assert.throws(() => payrollReportTable([{ ...payrollLine, net: "999" }], "2027-01-01", "Unit Uji"));
assert.throws(() => payrollReportTable([payrollLine, payrollLine], "2027-01-01", "Unit Uji", true));
assert.deepEqual(position.rows.slice(-3).map(row => row[3].text), ["100", "20", "80"]);
assert.deepEqual(changes.rows.map(row => row.map(cell => cell.text)), [
  ["Tanpa pembatasan", "40", "10", "50"], ["Dengan pembatasan", "0", "30", "30"], ["Total", "40", "40", "80"],
]);

const cash = cashFlowSection([
  { category: "operating", receipt: "9007199254740993", payment: "3" },
  { category: "operating", receipt: "2", payment: "0" },
  { category: "internal", receipt: "500", payment: "0" },
  { category: "investing", receipt: "0", payment: "25" },
]);
assert.deepEqual(cash.rows.map(row => row.map(cell => cell.text)), [
  ["Operasi", "9007199254740995", "3", "9007199254740992"],
  ["Investasi", "0", "25", "-25"], ["Pendanaan", "0", "0", "0"],
]);

const workbook = unzipSync(accountingWorkbook({
  title: "Laporan & <uji>", subtitle: "Periode 2027", notes: "Catatan",
  headers: ["Akun", "Nilai"], sections: [cash],
  rows: [
    [{ text: '=HYPERLINK("x")' }, { text: "12345", numeric: true }],
    [{ text: "00100" }, { text: "9007199254740993", numeric: true }],
    [{ text: "Negatif" }, { text: "-25", numeric: true }],
    [{ text: "Kontrol\u0001" }, { text: "=1+1", numeric: true }],
  ],
}));
assert.deepEqual(Object.keys(workbook).sort(), [
  "[Content_Types].xml", "_rels/.rels", "xl/_rels/workbook.xml.rels", "xl/styles.xml", "xl/workbook.xml", "xl/worksheets/sheet1.xml",
].sort());
const sheet = strFromU8(workbook["xl/worksheets/sheet1.xml"]);
assert.match(sheet, /Laporan &amp; &lt;uji&gt;/);
assert.match(sheet, /<c r="B5"><v>12345<\/v><\/c>/);
assert.match(sheet, /t="inlineStr"><is><t xml:space="preserve">9007199254740993/);
assert.match(sheet, /t="inlineStr"><is><t xml:space="preserve">00100/);
assert.match(sheet, /<c r="B7"><v>-25<\/v><\/c>/);
assert.doesNotMatch(sheet, /<f>|\u0001/);
assert.match(sheet, /Arus kas langsung/);
assert.match(sheet, /<cols><col min="1" max="1" width="\d+" customWidth="1"\/>/);
assert.match(sheet, /<autoFilter ref="A4:B8"\/>/);
assert.match(strFromU8(workbook["xl/styles.xml"]), /patternType="solid"/);
assert.match(strFromU8(workbook["xl/_rels/workbook.xml.rels"]), /styles\.xml/);

const scoreSection = { title: "Nilai", headers: ["Mapel", "Skor"], scoreScale: { column: 1, max: 100 },
  rows: [[{ text: "Fikih" }, { text: "80", numeric: true }], [{ text: "Nahwu" }, { text: "100", numeric: true }]] };
const scoreWorkbook = unzipSync(accountingWorkbook({ title: "Rapor", subtitle: "Semester", headers: ["Nama"], rows: [], sections: [scoreSection], separateSheets: true }));
const scoreSheet = strFromU8(scoreWorkbook["xl/worksheets/sheet2.xml"]);
assert.match(scoreSheet, /<conditionalFormatting sqref="B4:B5">/);
assert.match(scoreSheet, /<c r="B4"><v>80<\/v><\/c>/);
assert.match(scoreSheet, /<cfvo type="num" val="0"\/><cfvo type="num" val="100"\/>/);
const inlineScoreSheet = strFromU8(unzipSync(accountingWorkbook({ title: "Rapor", subtitle: "", headers: ["Nama"], rows: [], sections: [scoreSection] }))["xl/worksheets/sheet1.xml"]);
assert.match(inlineScoreSheet, /<conditionalFormatting sqref="B7:B8">/);
const invalidScoreSheet = strFromU8(unzipSync(accountingWorkbook({ title: "Rapor", subtitle: "", headers: ["Nama"], rows: [],
  sections: [{ ...scoreSection, rows: [[{ text: "Fikih" }, { text: "101", numeric: true }]] }] }))["xl/worksheets/sheet1.xml"]);
assert.doesNotMatch(invalidScoreSheet, /conditionalFormatting/);

// Published report identity and permissions must survive the actual XLSX export.
const publishedCard = { studentName: "Nama sekarang", nis: "", className: "VII", status: "published", comment: "Baik",
  publicationIdentity: { version: 3, studentName: "Nama terbit", nis: "NIS-RAHASIA", className: "VII", termName: "Semester lama",
    letterhead: { name: "Kop terbit", address: "Alamat terbit", logoUrl: "https://example.invalid/logo" } },
  lines: [{ subject: "Matematika", assessmentType: "Ujian", category: "Nilai", score: 90, remedialStatus: "None" }] };
const cardSheet = strFromU8(unzipSync(accountingWorkbook(academicReportCardTable(publishedCard, "Semester baru")))["xl/worksheets/sheet1.xml"]);
for (const value of ["Kop terbit", "Alamat terbit", "Nama terbit", "Semester lama", "Versi templat", "Terbit", "<v>90</v>", "Baik"])
  assert.ok(cardSheet.includes(value), value);
assert.doesNotMatch(cardSheet, /NIS-RAHASIA|Nama sekarang|example\.invalid\/logo/);
const classSheet = strFromU8(unzipSync(accountingWorkbook(academicClassReportTable([publishedCard], "Semester baru", "VII")))["xl/worksheets/sheet1.xml"]);
assert.match(classSheet, /Versi templat/);
assert.match(classSheet, /Rata-rata penilaian kelas/);
assert.match(classSheet, /<v>90<\/v>/);
assert.doesNotMatch(classSheet, /NIS-RAHASIA/);
const hiddenFollowUp = academicClassReportTable([{ ...publishedCard, lines: [{ ...publishedCard.lines[0], remedialStatus: "Needed" }],
  publicationIdentity: { ...publishedCard.publicationIdentity, template: { title: "Rapor", footer: "", showFollowUp: false } } }], "Semester", "VII");
assert.equal(hiddenFollowUp.rows[0][6].text, "");

const letterSheet = strFromU8(unzipSync(accountingWorkbook(documentLetterTable({ ...testLetter,
  approval: { name: "Admin Uji", at: "2026-12-21T10:00:00Z" }, signatory: { id: "uji", name: "Pimpinan Uji" },
}, { name: "Kop Uji" })))["xl/worksheets/sheet1.xml"]);
for (const value of ["Kop Uji", "001/UJI", "Hadir pada hari Senin.", "Admin Uji", "Pimpinan Uji", "2026-12-21T10:00:00Z"])
  assert.ok(letterSheet.includes(value), value);

const visualWorkbook = unzipSync(accountingWorkbook({ title: "Laporan", subtitle: "Periode", headers: ["Akun"], rows: [],
  visualNotice: "Pemetaan belum lengkap", visuals: [{ title: "Posisi", series: { zero: 0,
    points: [{ label: "Aset", amount: "12345", left: 0, width: 100 }] } }], separateSheets: true,
  identity: [{ label: "Status", value: "Disetujui" }], letterhead: { name: "Yayasan" },
  sections: [{ title: "Rincian", headers: ["Akun"], rows: [[{ text: "Aset" }]] }] }));
const visualSheet = strFromU8(visualWorkbook["xl/worksheets/sheet1.xml"]);
assert.match(visualSheet, /Pemetaan belum lengkap/);
assert.match(visualSheet, /<v>12345<\/v>/);
const detailSheet = strFromU8(visualWorkbook["xl/worksheets/sheet2.xml"]);
assert.match(detailSheet, /Yayasan/);
assert.match(detailSheet, /Disetujui/);
assert.match(strFromU8(visualWorkbook["xl/_rels/workbook.xml.rels"]), /styles\.xml/);
const financialIdentity = financialReportIdentity({ entity: "Yayasan Uji", startsOn: "2026-01-01", endsOn: "2026-12-31",
  unit: "Unit A", fund: "Dana B", templateVersion: 4, status: "Disetujui" });
assert.deepEqual(financialIdentity.map(item => item.value), ["Yayasan Uji", "2026-01-01 – 2026-12-31", "Unit A", "Dana B", "4", "Disetujui"]);
const financialSheet = strFromU8(unzipSync(accountingWorkbook({ title: "Laporan", subtitle: "", identity: financialIdentity,
  headers: ["Akun"], rows: [] }))["xl/worksheets/sheet1.xml"]);
for (const value of ["Yayasan Uji", "Unit A", "Dana B", "Versi templat", "Disetujui"]) assert.ok(financialSheet.includes(value), value);
const scopedTable = { title: "Laporan", subtitle: "Periode", headers: ["Akun"], rows: [], separateSheets: true };
const scopedOptions = { letterhead: { name: "Kop Uji" }, scope: { entity: "Yayasan Uji", startsOn: "2026-01-01",
  endsOn: "2026-02-28", unit: "Unit A", fund: "Dana B", templateVersion: 4, status: "Disetujui" as const } };
const scopedSingle = withAccountingReportPresentation(scopedTable, monthly, scopedOptions);
assert.deepEqual(scopedSingle.identity, financialIdentity.map((item, i) => i === 1
  ? { ...item, value: "2026-01-01 – 2026-02-28" } : item));
assert.equal(scopedSingle.letterhead?.name, "Kop Uji");
assert.equal(scopedSingle.visuals, undefined);
assert.equal(scopedSingle.sections, undefined);
const scopedFull = withAccountingReportPresentation(scopedTable, monthly, { ...scopedOptions, fullReport: true });
assert.ok(scopedFull.sections?.some(section => section.title.includes("bulanan")));
const reportCsv = accountingReportCsv({ ...scopedFull, title: "Laporan keuangan", summary: ["Saldo akhir Rp 125000"],
  notes: "Catatan, dengan pemisah", headers: ["Akun", "Saldo"], rows: [
    [{ text: "=HYPERLINK(\"https://example.invalid\")" }, { text: "9007199254740993", numeric: true }],
  ], visuals: [{ title: "Posisi keuangan", series: { zero: 0, points: [
    { label: "Aset", amount: "125000", left: 0, width: 100 },
  ] } }] });
assert.ok(reportCsv.startsWith("\uFEFF"));
for (const value of ["Kop Uji", "Yayasan Uji", "2026-01-01", "Saldo akhir Rp 125000", "Catatan, dengan pemisah",
  "Posisi keuangan", "Aset", "125000", "'=HYPERLINK(" , "'9007199254740993"])
  assert.ok(reportCsv.includes(value), value);
assert.match(reportCsv, /"Catatan, dengan pemisah"/);
assert.match(accountingReportCsv({ title: "Uji", subtitle: "", headers: ["Catatan"], rows: [[{ text: "-1+2" }]] }), /"'-1\+2"/);
const scopedWorkbook = unzipSync(accountingWorkbook(scopedFull));
for (const sheet of Object.entries(scopedWorkbook).filter(([name]) => /^xl\/worksheets\/sheet\d+\.xml$/.test(name))) {
  const xml = strFromU8(sheet[1]);
  for (const value of ["Kop Uji", "Yayasan Uji", "Unit A", "Dana B", "Disetujui"]) assert.ok(xml.includes(value), value);
}
const comparisonOutput = withAccountingComparisonPresentation(scopedTable, {
  entity: "Yayasan Uji", unit: "Unit A", fund: "Dana B", letterhead: { name: "Kop Uji" },
  current: { startsOn: "2026-01-01", endsOn: "2026-12-31", templateVersion: 4 },
  previous: { startsOn: "2025-01-01", endsOn: "2025-12-31", templateVersion: 3 },
});
assert.equal(comparisonOutput.letterhead?.name, "Kop Uji");
assert.deepEqual(comparisonOutput.identity?.map(i => i.value), ["Yayasan Uji", "Unit A", "Dana B",
  "2026-01-01 – 2026-12-31", "2025-01-01 – 2025-12-31", "4", "3", "Disetujui"]);
const comparisonIdentitySheet = strFromU8(unzipSync(accountingWorkbook(comparisonOutput))["xl/worksheets/sheet1.xml"]);
for (const value of ["Kop Uji", "Periode utama", "Periode pembanding", "2025-12-31", "Disetujui"]) assert.ok(comparisonIdentitySheet.includes(value), value);
const font = readFileSync("src/assets/fonts/Amiri-Regular.ttf");
const traceReport = { profile: "sak_ep", rows: [
  { accountId: "a", fundId: null, code: "1", label: "Kas", section: "asset", closing: "100", movement: "40" },
  { accountId: "i", code: "4", label: "Pendapatan", section: "income", closing: "90", movement: "70" },
  { accountId: "e", code: "5", label: "Beban", section: "expense", closing: "30", movement: "20" },
  { accountId: "o", code: "6", label: "Komprehensif", section: "oci", closing: "5", movement: "5" },
], cashFlows: [{ journalId: "j", lineNo: 1, category: "operating", receipt: "50", payment: "10" },
  { journalId: "j", lineNo: 2, category: "internal", receipt: "10", payment: "0" }] };
assert.equal(financialVisualSource(traceReport, "Posisi keuangan", "Aset", "100")?.entries[0].account, "a");
assert.deepEqual(financialVisualSource(traceReport, "Posisi keuangan", "Ekuitas", "65")?.entries.map(e => e.amount), ["90", "-30", "5"]);
assert.deepEqual(financialVisualSource(traceReport, "Kinerja periode", "Laba / rugi", "50")?.entries.map(e => e.amount), ["70", "-20"]);
assert.equal(financialVisualSource(traceReport, "Kinerja periode", "Penghasilan", "71"), null);
assert.equal(financialVisualSource(traceReport, "Arus kas neto per aktivitas", "Operasi", "40")?.entries[0].journal, "j");
assert.equal(financialVisualSource(traceReport, "Arus kas neto per aktivitas", "Investasi", "0")?.entries.length, 0);
assert.equal(financialVisualSource({ ...traceReport, rows: [{ ...traceReport.rows[0], closing: "bad" }] }, "Posisi keuangan", "Aset", "100"), null);
assert.equal(createHash("sha256").update(font).digest("hex"), "ab391c4147d054c48976e98322ad0eefe1427aa0e0502a12a4c75d80a70cfcd7");
const pdf = new jsPDF();
pdf.addFileToVFS("Amiri-Regular.ttf", font.toString("base64"));
pdf.addFont("Amiri-Regular.ttf", "Amiri", "normal");
pdf.setFont("Amiri");
for (const char of "Aالعربية") assert.ok(pdf.getFont().metadata.characterToGlyph(char.codePointAt(0)!) > 0);
pdf.text("Laporan العربية", 10, 10);
assert.match(pdf.output(), /\/FontFile2/);
const studentStatement = buildFinanceStudentStatement([
  { id: "b", subjectKey: "student:a", type: "SPP", period: "Desember", amount: 100, paidAmount: 100,
    date: "2026-12-01", status: "paid" },
], [{ id: "l", sourceType: "bill", sourceId: "b", type: "income", amount: 100, date: "2026-12-02T00:00:00Z", receiptNo: "R-1" }],
"student:a", "2026-12-01", "2026-12-18", "2026-12-18", "Asia/Jakarta");
const statementWorkbook = accountingWorkbook(financeStudentStatementTable(studentStatement, "Santri Uji", "student:a", "2026-12-01", "2026-12-18", "Unit"));
const statementSheet = strFromU8(unzipSync(statementWorkbook)["xl/worksheets/sheet1.xml"]);
assert.match(statementSheet, /R-1/);
assert.match(statementSheet, /Saldo akhir/);
assert.match(statementSheet, /<v>100<\/v>/);
console.log("Ekspor laporan akuntansi lulus.");

async function testDraftBatch() {
  const attempted: string[] = [];
  const result = await prepareAccountingDraftBatch(["a", "b", "c"], async id => {
    attempted.push(id);
    if (id === "b") throw new Error("Konflik");
  });
  assert.deepEqual(attempted, ["a", "b"]);
  assert.deepEqual(result, { completed: ["a"], failed: "b", error: "Konflik" });
  assert.deepEqual(await prepareAccountingDraftBatch(["a"], async () => {}), { completed: ["a"] });
  await assert.rejects(prepareAccountingDraftBatch(["a", "a"], async () => {}));
  await assert.rejects(prepareAccountingDraftBatch(Array.from({ length: 26 }, (_, i) => String(i)), async () => {}));
}
void testDraftBatch();
