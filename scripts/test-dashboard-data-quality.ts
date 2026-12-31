import assert from "node:assert/strict";
import { dashboardDataQuality } from "../src/utils/dashboardDataQuality";
import { dashboardOperationalSignalExplanation } from "../src/utils/dashboardOperationalSignalExplanation";
import { dashboardReportTable, dashboardLayoutReportTable } from "../src/utils/dashboardReportExport";
import { availableDashboardLayout, defaultDashboardLayout, isDashboardLayout, moveDashboardWidget, normalizeDashboardLayout, type DashboardWidgetId } from "../src/lib/dashboardLayout";

const layout = defaultDashboardLayout();
assert.equal(layout.length, 9);
assert.equal(isDashboardLayout(layout), true);
assert.equal(isDashboardLayout(layout.map(item => ({ ...item, visible: false }))), false);
assert.equal(isDashboardLayout([...layout.slice(1), layout[1]]), false);
const moved = moveDashboardWidget(layout, "students", "admissions");
assert.equal(moved[0].id, "students"); assert.equal(layout[0].id, "admissions");
const normalized = normalizeDashboardLayout([{ id: "students", visible: false, width: 4 },
  { id: "students", visible: true }, { id: "unknown", visible: true }, { id: "admissions", width: -1 }]);
assert.equal(normalized.length, 9);
assert.deepEqual(normalized[0], { id: "students", visible: false, width: 4 });
assert.equal(normalized[1].width, 1);
const saved = layout.map(item => ({ ...item, visible: item.id === "admissions" }));
const permitted = new Set<DashboardWidgetId>(["students", "cashflow"]);
const adjusted = availableDashboardLayout(saved, permitted);
assert.deepEqual(adjusted.filter(item => permitted.has(item.id) && item.visible).map(item => item.id), ["students", "cashflow"]);
assert.equal(saved.find(item => item.id === "students")?.visible, false);
assert.equal(availableDashboardLayout(saved, new Set()), saved);
assert.equal(availableDashboardLayout(saved, new Set(["admissions"])), saved);

assert.deepEqual(
  (["pending-admissions", "payment-verification", "open-bills", "negative-cashflow"] as const).map(dashboardOperationalSignalExplanation),
  [
    { source: "Penerimaan Santri", trigger: "Ada calon santri yang masih berada dalam proses seleksi." },
    { source: "Finance", trigger: "Ada pembayaran yang menunggu pemeriksaan petugas." },
    { source: "Finance", trigger: "Ada tagihan yang belum berstatus lunas; jumlah mengikuti sisa tagihan tercatat." },
    { source: "Accounting", trigger: "Pendapatan + titipan masuk − pengeluaran tercatat bernilai negatif pada rentang yang dipilih. Belanja dari saldo titipan tidak dihitung lagi sebagai arus keluar kas; ini bukan saldo bank." },
  ],
);

const source = {
  masterData: { enabled: true, activeStudents: 10, maleStudents: 4, femaleStudents: 5 },
  ppdb: { enabled: true, total: 5, stages: [{ stage: "Accepted", count: 3 }, { stage: "Belum ditentukan", count: 2 }] },
  finance: { enabled: true, openBillCount: 8, unpaidCount: 3, partialCount: 2, verificationCount: 1 },
};
assert.deepEqual(dashboardDataQuality(source).map(x => [x.id, x.total, x.classified]), [
  ["students", 10, 9], ["admissions", 5, 3], ["bills", 8, 6],
]);
assert.deepEqual(dashboardDataQuality({
  masterData: { enabled: false, activeStudents: 10, maleStudents: 4, femaleStudents: 5 },
  ppdb: { enabled: true, total: 5, stages: [{ stage: "Accepted", count: 4 }] },
  finance: { enabled: true, openBillCount: 1, unpaidCount: 2, partialCount: 0, verificationCount: 0 },
}), []);
assert.deepEqual(dashboardDataQuality({
  masterData: { enabled: true, activeStudents: 0, maleStudents: 0, femaleStudents: 0 },
  ppdb: { enabled: false }, finance: { enabled: true, openBillCount: 1 },
}).map(x => [x.id, x.total, x.classified]), [["students", 0, 0]]);
console.log("Pemeriksaan kualitas data lulus.");

const report = dashboardReportTable({ ...source, periodStart: "2026-11-01", periodEnd: "2026-11-30",
  finance: { enabled: true, periodIncome: 100, periodWalletDeposits: 20, periodExpense: 30,
    monthlyTrend: [{ month: "2026-11", income: 100, expense: 30, walletDeposits: 20 }] } }, { name: "Lembaga Uji" });
assert.equal(report.letterhead?.name, "Lembaga Uji");
assert.deepEqual(report.rows.find(row => row[0].text === "Arus kas bersih (Rp)")?.[1], { text: "90", numeric: true });
assert.equal(report.sections?.find(section => section.title === "Tren arus kas 12 bulan terakhir")?.rows.length, 1);
assert.deepEqual(report.visuals?.[0].series.points.map(point => point.amount), ["100", "20", "30"]);
const hidden = dashboardReportTable({ ppdb: { enabled: false, total: 99 }, masterData: { enabled: false, activeStudents: 99 },
  finance: { enabled: false, outstandingAmount: 999 } });
assert.deepEqual(hidden.rows, []);
assert.deepEqual(hidden.sections, []);

const reportSource = { ...source, finance: { enabled: true, openBillCount: 8, unpaidCount: 3, partialCount: 2,
  verificationCount: 1, periodIncome: 100, periodWalletDeposits: 20, periodExpense: 30,
  monthlyTrend: [{ month: "2026-11", income: 100, expense: 30 }] } };
const selection = moveDashboardWidget(layout.map(item => ({ ...item,
  visible: ["students", "payment-status", "cashflow-chart", "cashflow-trend"].includes(item.id) })), "students", "admissions");
const selectedReport = dashboardLayoutReportTable(reportSource, selection, { name: "Lembaga Uji" });
assert.deepEqual(selectedReport.rows.map(row => row[0].text), ["Santri aktif", "Putra", "Putri", "Belum dibayar", "Pembayaran sebagian", "Menunggu verifikasi"]);
assert.deepEqual(selectedReport.sections?.map(section => section.title), ["Tren arus kas 12 bulan terakhir"]);
assert.deepEqual(selectedReport.visuals, []);
assert.equal(selectedReport.letterhead?.name, "Lembaga Uji");
const forbiddenReport = dashboardLayoutReportTable({ ppdb: { enabled: false, total: 99 },
  masterData: { enabled: false, activeStudents: 99 }, finance: { enabled: false, periodIncome: 999 } }, layout);
assert.deepEqual(forbiddenReport.rows, []);
assert.deepEqual(forbiddenReport.sections, []);
assert.deepEqual(forbiddenReport.visuals, []);
const cashOnly = dashboardLayoutReportTable(reportSource, layout.map(item => ({ ...item, visible: item.id === "cashflow" })));
assert.deepEqual(cashOnly.visuals?.[0].series.points.map(point => point.amount), ["100", "20", "30"]);
assert.equal(cashOnly.sections?.length, 0);
