import assert from "node:assert/strict";
import "./test-report-ui";
import { calculateDiniyahScore } from "../src/lib/diniyahScoring";
import { buildStaffAttendanceRecap, validAttendanceRange, type StaffAttendanceRecord } from "../src/lib/staffAttendanceRecap";
import { canPrintTahfidzCertificate } from "../src/lib/tahfidzCertificate";
import { calculateExamResult, DEFAULT_EXAM_GRADES, DEFAULT_EXAM_WEIGHTS, validExamRubric } from "../src/lib/tahfidzExamRubric";
import { estimateZakatMal } from "../src/lib/zakatMalEstimate";
import { estimateZakatFitrah } from "../src/lib/zakatFitrahEstimate";
import { buildDonationReceiptReport } from "../src/lib/donationReceiptReport";
import { buildFinanceInstallments } from "../src/lib/financeInstallments";
import { buildHistoricalReceivableAging, buildReceivableAging } from "../src/lib/financeReceivableAging";
import { buildCollectionFollowUp, buildGuardianBillReminders } from "../src/lib/financeCollectionFollowUp";
import { buildFinanceCollections } from "../src/lib/financeCollections";
import { buildFinanceStudentStatement, financeStudentStatementTable } from "../src/lib/financeStudentStatement";
import { buildBillReceipt } from "../src/lib/financeBillReceipt";
import { ppdbSelectionReport } from "../src/lib/ppdbSelectionPreview";
import { academicClassAttendanceReport } from "../src/lib/academicClassAttendanceReport";

const attendanceReport = academicClassAttendanceReport([
  { status: "Hadir" }, { status: "Hadir" }, { status: "Sakit" }, { status: "Izin" },
  { status: "Alfa" }, { status: "Terlambat" }, { status: null },
], "2026-12-19", "Kelas A");
assert.deepEqual(attendanceReport.rows[0].map(cell => cell.text), ["2", "1", "1", "1", "1", "1", "7"]);
assert.ok(attendanceReport.rows[0].every(cell => cell.numeric));

const statementBills = [
  { id: "a", subjectKey: "student:a", type: "SPP", period: "November", amount: 100, paidAmount: 100, date: "2026-11-01", status: "paid" },
  { id: "b", subjectKey: "student:a", type: "Asrama", period: "Desember", amount: 50, paidAmount: 0, date: "2026-12-01", status: "waived", waivedAt: "2026-12-04T01:00:00Z" },
  { id: "c", subjectKey: "student:b", type: "SPP", period: "Desember", amount: 999, paidAmount: 0, date: "2026-12-01", status: "unpaid" },
];
const statementLedger = [{ id: "payment", sourceType: "bill", sourceId: "a", type: "income", amount: 100,
  date: "2026-12-02T18:00:00Z", receiptNo: "R-1", paymentMethod: "Tunai" }];
const statement = buildFinanceStudentStatement(statementBills, statementLedger, "student:a", "2026-12-01", "2026-12-31", "2026-12-31", "Asia/Jakarta");
assert.deepEqual([statement.opening, statement.charges, statement.payments, statement.waivers, statement.closing], [100, 50, 100, 50, 0]);
assert.deepEqual(statement.rows.map(row => [row.date, row.kind, row.balance]), [
  ["2026-12-01", "issue", 150], ["2026-12-03", "payment", 50], ["2026-12-04", "waiver", 0],
]);
assert.equal(buildFinanceStudentStatement(statementBills, statementLedger, "student:a", "2026-12-01", "2026-12-02", "2026-12-31", "Asia/Jakarta").closing, 150);
assert.throws(() => buildFinanceStudentStatement(statementBills, [], "student:a", "2026-12-01", "2026-12-31", "2026-12-31", "Asia/Jakarta"));
assert.throws(() => buildFinanceStudentStatement(statementBills, [...statementLedger, ...statementLedger], "student:a", "2026-12-01", "2026-12-31", "2026-12-31", "Asia/Jakarta"));
assert.throws(() => buildFinanceStudentStatement(statementBills, statementLedger, "student:a", "2026-02-30", "2026-12-31", "2026-12-31", "Asia/Jakarta"));
assert.throws(() => buildFinanceStudentStatement(statementBills, statementLedger, "student:a", "2026-12-01", "2027-01-01", "2026-12-31", "Asia/Jakarta"));
const statementExport = financeStudentStatementTable(statement, "Santri A", "student:a", "2026-12-01", "2026-12-31", "Unit A");
assert.equal(statementExport.rows[1][3].text, "R-1");
assert.equal(statementExport.rows[1][5].numeric, true);
assert.match(statementExport.summary!.join(" "), /Saldo awal.*Saldo akhir/);
assert.doesNotMatch(JSON.stringify(statementExport), /999/);

const selectionPolicy = { weights: { exam: 60, interview: 40, religious: 0 }, quota: 2 };
const selectionRows = [{ registrationId: "UAT-01", name: "Calon Uji", rank: 1, score: 85, group: "review" as const }];
const selectionReport = ppdbSelectionReport(selectionRows, selectionPolicy, "Jenjang Uji", "Jalur Uji");
assert.match(selectionReport.subtitle, /Jenjang Uji.*Jalur Uji/);
assert.match(selectionReport.notes || "", /Kuota 2.*60%.*40%/);
assert.equal(selectionReport.rows[0][4].text, "Perlu ditinjau pada batas kuota");
assert.throws(() => ppdbSelectionReport(selectionRows, { ...selectionPolicy, quota: 0 }, "Jenjang", ""));
assert.throws(() => ppdbSelectionReport([{ ...selectionRows[0], score: 101 }], selectionPolicy, "Jenjang", ""));

const collections = buildFinanceCollections([
  { id: "1", type: "income", sourceType: "bill", sourceId: "b", amount: 100, date: "2026-12-17T20:00:00Z" },
  { id: "2", type: "custodial_inflow", sourceType: "cooperative_wallet", sourceId: "w", amount: 900, date: "2026-12-18T00:00:00Z" },
  { id: "3", type: "income", sourceType: "bill", sourceId: "other", amount: 40, date: "2026-12-16T00:00:00Z" },
], [{ id: "b", santriName: "Santri", type: "SPP", period: "Desember" }], "2026-12-18", "2026-12-18",
  d => new Date(d.getTime() + 7 * 3600000).toISOString().slice(0, 10));
const donationReport = buildDonationReceiptReport([
  { status: "confirmed", fund_type: "zakat", received_at: "2026-12-17T18:00:00Z", amountExact: "100.25" },
  { status: "confirmed", fund_type: "zakat", received_at: "2026-12-18T10:00:00Z", amountExact: "200.75" },
  { status: "void", fund_type: "zakat", received_at: "2026-12-18T10:00:00Z", amountExact: "500.00" },
  { status: "confirmed", fund_type: "infaq", received_at: "2026-12-18T18:00:00Z", amountExact: "999.00" },
], "2026-12-18", "2026-12-18", "Asia/Jakarta");
assert.deepEqual(donationReport, { rows: [{ month: "2026-12", fund: "zakat", count: 2, amount: "301.00" }], count: 2, total: "301.00" });
assert.throws(() => buildDonationReceiptReport([], "2026-02-30", "2026-03-01"));
assert.throws(() => buildDonationReceiptReport([{ status: "confirmed", fund_type: "zakat", received_at: "2026-12-18T00:00:00Z", amountExact: null }], "2026-12-18", "2026-12-18"));
assert.equal(collections.total, 100);
assert.deepEqual(collections.totals, [["SPP", 100]]);
assert.throws(() => buildFinanceCollections([], [], "2026-02-30", "2026-03-01", () => ""));

const agingBill = { id: "1", santriName: "Santri", type: "SPP", period: "A", amount: 100, paidAmount: 20 };
const paidBill = { ...agingBill, paidAmount: 100, status: "paid", receiptNo: "K-001", paidAt: "2026-12-18T20:00:00Z" };
const receipt = buildBillReceipt(paidBill, "Pesantren Uji", "Asia/Jakarta");
assert.equal(receipt.rows.find(r => r[0].text === "Tanggal pelunasan")?.[1].text, "2026-12-19");
assert.equal(buildBillReceipt({ ...paidBill, paidAt: "2026-12-18" }, "Uji", "America/New_York").rows[4][1].text, "2026-12-18");
assert.equal(receipt.rows.at(-1)?.[1].text, "100");
assert.throws(() => buildBillReceipt({ ...paidBill, status: "partial" }, ""));
assert.throws(() => buildBillReceipt({ ...paidBill, receiptNo: null }, ""));
assert.throws(() => buildBillReceipt({ ...paidBill, paidAmount: 90 }, ""));
const aging = buildReceivableAging([null, "2026-12-18", "2026-12-17", "2026-11-18", "2026-10-19", "2026-09-19", "2026-09-18"]
  .map((dueDate, i) => ({ ...agingBill, id: String(i), dueDate })), "2026-12-18");
assert.deepEqual(aging.buckets, { undated: 80, current: 80, d1: 160, d31: 80, d61: 80, d91: 80 });
assert.equal(aging.total, 560);
assert.equal(buildReceivableAging([{ ...agingBill, paidAmount: 100 }], "2026-12-18").rows.length, 0);
assert.throws(() => buildReceivableAging([{ ...agingBill, paidAmount: 101 }], "2026-12-18"));
assert.throws(() => buildReceivableAging([{ ...agingBill, dueDate: "2026-02-30" }], "2026-12-18"));
const waivedBill = { ...agingBill, date: "2026-12-01", paidAmount: 0, status: "waived", waivedAt: "2026-12-19T00:00:00Z" };
assert.equal(buildReceivableAging([waivedBill], "2026-12-20").total, 0);
assert.equal(buildHistoricalReceivableAging([waivedBill], [], "2026-12-18", "2026-12-20", "Asia/Jakarta").total, 100);
assert.equal(buildHistoricalReceivableAging([waivedBill], [], "2026-12-19", "2026-12-20", "Asia/Jakarta").total, 0);
assert.throws(() => buildReceivableAging([{ ...waivedBill, waivedAt: null }], "2026-12-20"));

const historicalBills = [
  { ...agingBill, id: "historic", date: "2026-12-01", paidAmount: 100 },
  { ...agingBill, id: "future", date: "2026-12-19", paidAmount: 0 },
];
const historicalLedger = [
  { sourceType: "bill", sourceId: "historic", type: "income", amount: 40, date: "2026-12-17T18:00:00Z" },
  { sourceType: "bill", sourceId: "historic", type: "income", amount: 60, date: "2026-12-18T18:00:00Z" },
];
const historic = buildHistoricalReceivableAging(historicalBills, historicalLedger, "2026-12-18", "2026-12-20", "Asia/Jakarta");
assert.equal(historic.total, 60);
assert.deepEqual(historic.rows.map(row => row.id), ["historic"]);
assert.throws(() => buildHistoricalReceivableAging(historicalBills, historicalLedger.slice(0, 1), "2026-12-18", "2026-12-20", "Asia/Jakarta"));
assert.throws(() => buildHistoricalReceivableAging(historicalBills, historicalLedger, "2026-12-21", "2026-12-20", "Asia/Jakarta"));
assert.throws(() => buildHistoricalReceivableAging(historicalBills, [{ ...historicalLedger[0], date: "invalid" }], "2026-12-18", "2026-12-20", "Asia/Jakarta"));
assert.throws(() => buildHistoricalReceivableAging([...historicalBills, historicalBills[0]], historicalLedger, "2026-12-18", "2026-12-20", "Asia/Jakarta"));

const followUp = buildCollectionFollowUp([
  { ...agingBill, id: "overdue", status: "unpaid", dueDate: "2026-12-01" },
  { ...agingBill, id: "partial", status: "partial", dueDate: "2026-12-10" },
  { ...agingBill, id: "pending", status: "verification", dueDate: "2026-12-01" },
  { ...agingBill, id: "today", status: "unpaid", dueDate: "2026-12-18" },
  { ...agingBill, id: "undated", status: "unpaid" },
  { ...agingBill, id: "paid", status: "paid", paidAmount: 100, dueDate: "2026-12-01" },
], "2026-12-18");
assert.deepEqual(followUp.map(row => [row.id, row.days, row.outstanding]), [["overdue", 17, 80], ["partial", 8, 80]]);
const reminders = buildGuardianBillReminders([
  { ...agingBill, id: "late", status: "partial", dueDate: "2026-12-17" },
  { ...agingBill, id: "today", status: "unpaid", dueDate: "2026-12-18" },
  { ...agingBill, id: "soon", status: "unpaid", dueDate: "2026-12-21" },
  { ...agingBill, id: "later", status: "unpaid", dueDate: "2026-12-22" },
  { ...agingBill, id: "pending", status: "verification", dueDate: "2026-12-18" },
  { ...agingBill, id: "paid", status: "paid", paidAmount: 100, dueDate: "2026-12-18" },
  { ...agingBill, id: "undated", status: "unpaid" },
], "2026-12-18");
assert.deepEqual(reminders.map(row => [row.id, row.phase, row.daysUntilDue]),
  [["late", "overdue", -1], ["today", "due_today", 0], ["soon", "due_soon", 3]]);
assert.throws(() => buildGuardianBillReminders([{ ...agingBill, status: "unpaid", dueDate: "2026-02-30" }], "2026-12-18"));
assert.throws(() => buildCollectionFollowUp([{ ...agingBill, status: "unpaid", dueDate: "2026-02-30" }], "2026-12-18"));

const installmentDates = ["2027-01-10", "2027-02-10", "2027-03-10"];
const installmentItems = buildFinanceInstallments(["a", "b"], "fee", "Semester 1", 100, installmentDates);
assert.deepEqual(installmentItems.map(item => item.amount), [34, 33, 33, 34, 33, 33]);
assert.equal(installmentItems[2].period, "Semester 1 · Cicilan 3/3");
assert.equal(buildFinanceInstallments(["a"], "fee", "P", 100, installmentDates, "tuition")[0].paymentType, "tuition");
assert.throws(() => buildFinanceInstallments(["a", "a"], "fee", "P", 100, installmentDates));
assert.throws(() => buildFinanceInstallments(["a"], "fee", "P", 100, ["2027-02-30", "2027-03-01"]));
assert.throws(() => buildFinanceInstallments(["a"], "fee", "P", 1, installmentDates));
assert.throws(() => buildFinanceInstallments(["a"], "fee", "P", 100, ["2027-03-01", "2027-02-01"]));
assert.throws(() => buildFinanceInstallments(Array.from({ length: 251 }, (_, i) => String(i)), "fee", "P", 100, installmentDates.slice(0, 2)));

assert.equal(calculateDiniyahScore({ knowledge: 40, practice: 40, attitude: 20 }, { knowledge: 80, practice: 90, attitude: 100 }), 88);
assert.equal(calculateDiniyahScore({ knowledge: 33.33, practice: 33.33, attitude: 33.34 }, { knowledge: 100, practice: 100, attitude: 100 }), 100);
assert.equal(calculateDiniyahScore({ knowledge: 50, practice: 50, attitude: 0 }, { knowledge: 0.01, practice: 0, attitude: 0 }), 0.01);
assert.throws(() => calculateDiniyahScore({ knowledge: 40, practice: 40, attitude: 10 }, { knowledge: 80, practice: 80, attitude: 80 }));
assert.throws(() => calculateDiniyahScore({ knowledge: 100, practice: 0, attitude: 0 }, { knowledge: 101, practice: 0, attitude: 0 }));
assert.throws(() => calculateDiniyahScore({ knowledge: 100, practice: 0, attitude: 0 }, { knowledge: NaN, practice: 0, attitude: 0 }));
assert.equal(validAttendanceRange("2026-02-30", "2026-03-01"), false);
assert.equal(validAttendanceRange("2026-01-01", "2027-01-02"), false);
assert.equal(validAttendanceRange("2026-01-01", "2027-01-01"), true);
const employees = [
  { id: "a", employeeNumber: "01", fullName: "Ayu", organizationUnitId: "unit-a" },
  { id: "b", employeeNumber: "02", fullName: "Budi", organizationUnitId: "unit-b" },
];
const records: StaffAttendanceRecord[] = [
  { employeeId: "a", workDate: "2026-12-01", status: "present" },
  { employeeId: "a", workDate: "2026-12-02", status: "late" },
  { employeeId: "a", workDate: "2026-11-30", status: "absent" },
  { employeeId: "unknown", workDate: "2026-12-02", status: "absent" },
];
const recap = buildStaffAttendanceRecap(employees, records, "2026-12-01", "2026-12-31", "unit-a");
assert.equal(recap.length, 1);
assert.deepEqual([recap[0].present, recap[0].late, recap[0].absent, recap[0].total], [1, 1, 0, 2]);
assert.equal(buildStaffAttendanceRecap(employees, [], "2026-12-01", "2026-12-31")[1].total, 0);
const exam = { kind: "exam", status: "completed", outcome: "pass", score: 85, juzStart: 1, juzEnd: 5 };
assert.equal(canPrintTahfidzCertificate(exam), true);
assert.equal(canPrintTahfidzCertificate({ ...exam, outcome: "retest" }), false);
assert.equal(canPrintTahfidzCertificate({ ...exam, status: "scheduled" }), false);
assert.equal(canPrintTahfidzCertificate({ ...exam, juzEnd: 31 }), false);
assert.equal(canPrintTahfidzCertificate({ ...exam, kind: "talaqqi" }), false);
const rubric = { weights: DEFAULT_EXAM_WEIGHTS, grades: DEFAULT_EXAM_GRADES };
assert.deepEqual(calculateExamResult({ tajwid: 90, makhraj: 80, kelancaran: 70 }, rubric), { score: 81, predicate: "jayyid_jiddan", outcome: "pass" });
assert.equal(calculateExamResult({ tajwid: 59, makhraj: 59, kelancaran: 59 }, rubric).outcome, "retest");
assert.equal(validExamRubric({ tajwid: 40, makhraj: 30, kelancaran: 20 }, DEFAULT_EXAM_GRADES), false);
assert.equal(validExamRubric(DEFAULT_EXAM_WEIGHTS, { ...DEFAULT_EXAM_GRADES, maqbul: 75 }), false);
assert.throws(() => calculateExamResult({ tajwid: 101, makhraj: 80, kelancaran: 70 }, rubric));
const zakat = { category: "savings" as const, eligibleValue: "85000000", goldPricePerGram: "1000000", haulConfirmed: true };
assert.deepEqual(estimateZakatMal(zakat), { nisab: "85000000", status: "eligible", amount: "2125000" });
assert.equal(estimateZakatMal({ ...zakat, eligibleValue: "84999999" }).status, "below_nisab");
assert.equal(estimateZakatMal({ ...zakat, haulConfirmed: false }).status, "haul_pending");
assert.equal(estimateZakatMal({ ...zakat, category: "trade", eligibleValue: "85000020" }).amount, "2125001");
assert.throws(() => estimateZakatMal({ ...zakat, goldPricePerGram: "0" }));
assert.throws(() => estimateZakatMal({ ...zakat, eligibleValue: "1e6" }));
assert.equal(estimateZakatFitrah("4", "50000", true), "200000");
assert.throws(() => estimateZakatFitrah("4", "50000", false));
assert.throws(() => estimateZakatFitrah("0", "50000", true));
assert.throws(() => estimateZakatFitrah("1.5", "50000", true));
assert.throws(() => estimateZakatFitrah("9999999", "99999999999999", true));
console.log("Uji kemampuan Diniyah, rekap kehadiran, dan penilaian Tahfidz lulus.");
