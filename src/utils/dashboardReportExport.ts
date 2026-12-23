import type { ExportTable } from "./accountingReportExport";
import type { ReportLetterhead } from "./reportLetterhead";
import { calculateDashboardNetCashflow } from "./dashboardCashflow";
import { accountingVisualSeries } from "./accountingReportVisuals";
import type { DashboardLayoutItem, DashboardWidgetId } from "../lib/dashboardLayout";

export type DashboardReportSource = {
  periodStart?: string; periodEnd?: string;
  ppdb: { enabled: boolean; total?: number; accepted?: number; pending?: number; stages?: Array<{ stage: string; count: number }> };
  masterData: { enabled: boolean; activeStudents?: number; maleStudents?: number; femaleStudents?: number };
  finance: { enabled: boolean; openBillCount?: number; outstandingAmount?: number; unpaidCount?: number; partialCount?: number;
    verificationCount?: number; periodIncome?: number; periodExpense?: number; periodWalletDeposits?: number; walletLiability?: number;
    monthlyTrend?: Array<{ month: string; income: number; expense: number; walletDeposits?: number }> };
};

export function dashboardAdmissionStageLabel(stage: string): string {
  return ({ Registered: "Terdaftar", "Document Review": "Verifikasi", "Entry Exam": "Ujian", Interview: "Wawancara", Accepted: "Diterima", Rejected: "Ditolak", Withdrawn: "Mengundurkan diri" } as Record<string, string>)[stage] || stage;
}

// Input is the permission-filtered dashboard response. Omit unavailable sections.
export function dashboardReportTable(source: DashboardReportSource, letterhead?: ReportLetterhead): ExportTable {
  const rows: ExportTable["rows"] = [];
  const add = (label: string, value: number | undefined) => {
    if (typeof value === "number" && Number.isFinite(value)) rows.push([{ text: label }, { text: String(value), numeric: true }]);
  };
  if (source.ppdb.enabled) {
    add("Total pendaftar", source.ppdb.total);
    add("Diterima", source.ppdb.accepted);
    add("Dalam proses", source.ppdb.pending);
  }
  if (source.masterData.enabled) {
    add("Santri aktif", source.masterData.activeStudents);
    add("Putra", source.masterData.maleStudents);
    add("Putri", source.masterData.femaleStudents);
  }
  if (source.finance.enabled) {
    const f = source.finance;
    add("Tagihan terbuka", f.openBillCount); add("Sisa tagihan (Rp)", f.outstandingAmount);
    add("Belum dibayar", f.unpaidCount); add("Pembayaran sebagian", f.partialCount); add("Menunggu verifikasi", f.verificationCount);
    add("Saldo titipan (Rp)", f.walletLiability); add("Pendapatan (Rp)", f.periodIncome);
    add("Titipan masuk (Rp)", f.periodWalletDeposits); add("Pengeluaran (Rp)", f.periodExpense);
    if ([f.periodIncome, f.periodWalletDeposits, f.periodExpense].every(v => typeof v === "number" && Number.isFinite(v))) {
      add("Arus kas bersih (Rp)", calculateDashboardNetCashflow(f));
    }
  }
  const sections: NonNullable<ExportTable["sections"]> = [];
  const visuals: NonNullable<ExportTable["visuals"]> = [];
  if (source.finance.enabled) {
    const f = source.finance;
    const series = accountingVisualSeries([
      { label: "Pendapatan", amount: f.periodIncome }, { label: "Titipan masuk", amount: f.periodWalletDeposits },
      { label: "Pengeluaran", amount: f.periodExpense },
    ]);
    if (series) visuals.push({ title: "Arus kas periode", series });
  }
  if (source.ppdb.enabled && source.ppdb.stages?.length) sections.push({
    title: "Tahap PPDB", headers: ["Tahap", "Jumlah"],
    rows: source.ppdb.stages.filter(s => typeof s.stage === "string" && Number.isFinite(s.count))
      .map(s => [{ text: dashboardAdmissionStageLabel(s.stage) }, { text: String(s.count), numeric: true }]),
  });
  if (source.finance.enabled && source.finance.monthlyTrend?.length) sections.push({
    title: "Tren arus kas 12 bulan terakhir", headers: ["Bulan", "Pendapatan (Rp)", "Titipan masuk (Rp)", "Pengeluaran (Rp)"],
    rows: source.finance.monthlyTrend.filter(m => typeof m.month === "string" && Number.isFinite(m.income) && Number.isFinite(m.expense))
      .map(m => [{ text: m.month }, { text: String(m.income), numeric: true },
        { text: typeof m.walletDeposits === "number" && Number.isFinite(m.walletDeposits) ? String(m.walletDeposits) : "", numeric: true },
        { text: String(m.expense), numeric: true }]),
  });
  return { title: "Ringkasan Dashboard", subtitle: "Ringkasan pesantren", letterhead,
    identity: [{ label: "Awal periode", value: source.periodStart || "Belum tersedia" },
      { label: "Akhir periode", value: source.periodEnd || "Belum tersedia" }],
    headers: ["Indikator", "Nilai"], rows, sections, visuals };
}

// Restrict the permission-filtered report to the user's saved, visible widgets.
// The source remains the freshly authorized server snapshot.
export function dashboardLayoutReportTable(source: DashboardReportSource, layout: DashboardLayoutItem[], letterhead?: ReportLetterhead): ExportTable {
  const full = dashboardReportTable(source, letterhead);
  const rowLabels: Partial<Record<DashboardWidgetId, string[]>> = {
    admissions: ["Total pendaftar", "Diterima", "Dalam proses"], students: ["Santri aktif", "Putra", "Putri"],
    outstanding: ["Tagihan terbuka", "Sisa tagihan (Rp)"], wallet: ["Saldo titipan (Rp)"],
    cashflow: ["Pendapatan (Rp)", "Titipan masuk (Rp)", "Pengeluaran (Rp)", "Arus kas bersih (Rp)"],
    "payment-status": ["Belum dibayar", "Pembayaran sebagian", "Menunggu verifikasi"],
  };
  const rows: ExportTable["rows"] = [];
  const sections: NonNullable<ExportTable["sections"]> = [];
  const visuals: NonNullable<ExportTable["visuals"]> = [];
  const usedSections = new Set<string>();
  for (const item of layout) {
    if (!item.visible) continue;
    const labels = rowLabels[item.id] || [];
    for (const label of labels) {
      const row = full.rows.find(r => r[0]?.text === label);
      if (row) rows.push(row);
    }
    const title = item.id === "admission-chart" ? "Tahap PPDB"
      : item.id === "cashflow-chart" || item.id === "cashflow-trend" ? "Tren arus kas 12 bulan terakhir" : "";
    const section = full.sections?.find(s => s.title === title);
    if (section && !usedSections.has(title)) { sections.push(section); usedSections.add(title); }
    if (item.id === "cashflow") visuals.push(...(full.visuals || []));
  }
  return { ...full, title: "Ringkasan Dashboard Tersimpan", rows, sections, visuals };
}
