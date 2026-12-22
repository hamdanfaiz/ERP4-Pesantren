import { toERPUserMessage } from "../utils/userMessages";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Activity, AlertCircle, BookOpen, CheckCircle2, RefreshCw, TrendingUp, Users, Wallet } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { getAccessToken } from "../authSession";
import { useAuth } from "../contexts/AuthContext";
import { isRolePermissionAllowed, type UserRole } from "../rbac";
import { calculateDashboardNetCashflow } from "../utils/dashboardCashflow";
import { consecutiveDashboardMonths, getCompletedDashboardFinanceTrend, hasDashboardFinanceActivity } from "../utils/dashboardFinanceTrend";
import { dashboardDataQuality } from "../utils/dashboardDataQuality";
import { FinanceTrendAnalysis } from "../components/FinanceTrendAnalysis";
import { TahfidzCohortAnalysis } from "../components/TahfidzCohortAnalysis";
import { ERPSectionNavigation, groupERPSections } from "../components/ERPSectionNavigation";
import { ReportDownloads } from "../components/ReportDownloads";
import { useReportLetterhead } from "../hooks/useReportLetterhead";
import { dashboardAdmissionStageLabel, dashboardReportTable, type DashboardReportSource } from "../utils/dashboardReportExport";
import type { ExportTable } from "../utils/accountingReportExport";
import { DashboardWidgetLayout } from "../components/DashboardWidgetLayout";
import type { DashboardWidgetId } from "../lib/dashboardLayout";

const SupabaseDashboardBarChart = React.lazy(() => import("../components/SupabaseDashboardBarChart").then((module) => ({ default: module.SupabaseDashboardBarChart })));

type DashboardPeriod = "today" | "week" | "month" | "year";
type IntelligenceTab = "executive" | "predictive" | "tahfidz-ai" | "warehouse" | "knowledge";
const INTELLIGENCE_TABS: Array<{ id: IntelligenceTab; label: string }> = [
  { id: "executive", label: "Ringkasan Eksekutif" },
  { id: "predictive", label: "Tren Keuangan" },
  { id: "tahfidz-ai", label: "Capaian Tahfidz" },
  { id: "warehouse", label: "Kualitas Data" },
  { id: "knowledge", label: "Pencarian Dokumen" },
];
type DashboardSnapshot = DashboardReportSource & {
  ppdb: { enabled: boolean; total?: number; accepted?: number; pending?: number; stages?: Array<{ stage: string; count: number }> };
  masterData: { enabled: boolean; activeStudents?: number; maleStudents?: number; femaleStudents?: number };
  operationalSignals?: Array<"pending-admissions" | "payment-verification" | "open-bills" | "negative-cashflow">;
  finance: { enabled: boolean; openBillCount?: number; outstandingAmount?: number; unpaidCount?: number; partialCount?: number; verificationCount?: number; periodIncome?: number; periodExpense?: number; periodWalletDeposits?: number; periodWalletRedemptions?: number; walletLiability?: number; monthlyTrend?: Array<{ month: string; income: number; expense: number; walletDeposits?: number; walletRedemptions?: number }> };
};
type DocumentSearchResult = {
  id: string;
  documentNumber: string;
  direction: "incoming" | "outgoing" | "internal";
  subject: string;
  senderName: string | null;
  recipientName: string | null;
  documentDate: string;
  status: string;
};

const emptySnapshot: DashboardSnapshot = {
  ppdb: { enabled: false }, masterData: { enabled: false }, finance: { enabled: false },
};

function rupiah(value: number) {
  return new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(Number(value || 0));
}

function monthLabel(month: string) {
  const date = new Date(`${month}-01T00:00:00.000Z`);
  return Number.isFinite(date.getTime())
    ? new Intl.DateTimeFormat("id-ID", { month: "long", year: "numeric", timeZone: "UTC" }).format(date)
    : month;
}

function monthChangeCaption(current: number, previous: number, previousMonth: string) {
  const difference = current - previous;
  const movement = difference > 0 ? "Naik" : difference < 0 ? "Turun" : "Tidak berubah";
  const percentage = previous === 0 ? "" : ` (${new Intl.NumberFormat("id-ID", { maximumFractionDigits: 1 }).format(Math.abs(difference / Math.abs(previous) * 100))}%)`;
  return `${movement} ${rupiah(Math.abs(difference))}${percentage} dibanding ${monthLabel(previousMonth)}.`;
}

async function loadDashboard(period: DashboardPeriod, surface: "dashboard" | "intelligence", signal?: AbortSignal, view?: IntelligenceTab, exportSummary = false) {
  const token = await getAccessToken();
  if (!token) throw new Error("Sesi Anda telah berakhir. Silakan masuk kembali.");
  const query = new URLSearchParams({ period, surface });
  if (surface === "intelligence" && view) query.set("view", view);
  if (exportSummary) query.set("export", "1");
  const response = await fetch(`/api/dashboard/snapshot?${query.toString()}`, {
    headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
    cache: "no-store",
    signal,
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || "Ringkasan dashboard belum dapat dimuat.");
  return payload as DashboardSnapshot;
}

function MetricCard({ title, value, caption, icon: Icon, accent = "emerald" }: {
  title: string; value: string; caption: string; icon: LucideIcon; accent?: "emerald" | "blue" | "amber" | "rose";
}) {
  const accents = {
    emerald: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300",
    blue: "bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300",
    amber: "bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-200",
    rose: "bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300",
  };
  return <article className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
    <div className="flex items-start justify-between gap-3"><div><p className="text-sm font-medium text-slate-500">{title}</p><p className="mt-3 text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">{value}</p></div><span className={`rounded-lg p-2 ${accents[accent]}`}><Icon className="h-5 w-5" /></span></div>
    <p className="mt-3 text-xs text-slate-500">{caption}</p>
  </article>;
}

export function SupabaseDashboardOverview({ surface = "dashboard" }: { surface?: "dashboard" | "intelligence" }) {
  const { role, user } = useAuth();
  const letterhead = useReportLetterhead();
  const isIntelligence = surface === "intelligence";
  const permission = (id: string) => Boolean(role && isRolePermissionAllowed(role as UserRole, id, user?.modulePermissions));
  const canViewDashboard = permission("dashboard.tab.overview");
  const canExportSummary = !isIntelligence && canViewDashboard && permission("dashboard.action.export-summary");
  const intelligenceTabs = useMemo(() => INTELLIGENCE_TABS.filter((tab) => permission(`intelligence.tab.${tab.id}`)), [role, user?.modulePermissions]);
  const canViewTahfidz = permission("tahfidz.tab.dashboard")
    && permission("intelligence.tab.tahfidz-ai")
    && permission("intelligence.field.tahfidz-leaderboard")
    && user?.modulePermissions?.tahfidz !== false;
  const canSearchDocuments = permission("intelligence.tab.knowledge")
    && permission("intelligence.field.document-search")
    && user?.modulePermissions?.document !== false;
  const canReadAdmissions = isIntelligence ? permission("intelligence.field.operational-metrics") : permission("dashboard.field.admissions-summary");
  const canReadStudents = isIntelligence ? permission("intelligence.field.operational-metrics") : permission("dashboard.field.student-summary");
  const canReadFinance = isIntelligence ? permission("intelligence.field.operational-metrics") : permission("dashboard.field.finance-summary");
  const canReadSignals = isIntelligence ? permission("intelligence.field.operational-metrics") : permission("dashboard.field.operational-signals");
  const [period, setPeriod] = useState<DashboardPeriod>("year");
  const [snapshot, setSnapshot] = useState<DashboardSnapshot>(emptySnapshot);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [reloadVersion, setReloadVersion] = useState(0);
  const [intelligenceTab, setIntelligenceTab] = useState<IntelligenceTab>("executive");
  const effectiveIntelligenceTab = intelligenceTabs.some((tab) => tab.id === intelligenceTab)
    ? intelligenceTab
    : intelligenceTabs[0]?.id || "executive";
  const [documentSearchQuery, setDocumentSearchQuery] = useState("");
  const [documentSearchResults, setDocumentSearchResults] = useState<DocumentSearchResult[]>([]);
  const [documentSearchLoading, setDocumentSearchLoading] = useState(false);
  const [documentSearchError, setDocumentSearchError] = useState("");
  const notifyReloadRef = useRef(false);
  const exportRequest = useRef<AbortController | null>(null);
  const [exportTable, setExportTable] = useState<ExportTable | null>(null);
  const [exportLoading, setExportLoading] = useState(false);
  const [exportError, setExportError] = useState("");

  useEffect(() => {
    exportRequest.current?.abort();
    setExportTable(null); setExportLoading(false); setExportError("");
    return () => exportRequest.current?.abort();
  }, [period, surface, role, user?.tenantId, user?.uid, user?.modulePermissions, canExportSummary, reloadVersion]);

  async function prepareSummaryExport() {
    if (!canExportSummary) return;
    exportRequest.current?.abort();
    const controller = new AbortController();
    exportRequest.current = controller;
    setExportLoading(true); setExportError(""); setExportTable(null);
    try {
      const fresh = await loadDashboard(period, "dashboard", controller.signal, undefined, true);
      if (!controller.signal.aborted) {
        const table = dashboardReportTable(fresh, letterhead);
        if (!table.rows.length) throw new Error("Belum ada indikator yang dapat diekspor untuk akun ini.");
        setExportTable(table);
      }
    } catch (cause) {
      if (!controller.signal.aborted) setExportError(toERPUserMessage(cause, "Ringkasan belum dapat disiapkan."));
    } finally {
      if (!controller.signal.aborted) setExportLoading(false);
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    setSnapshot(emptySnapshot);
    setError("");
    if (!(isIntelligence ? intelligenceTabs.length > 0 : canViewDashboard)) {
      setLoading(false);
      return () => controller.abort();
    }
    setLoading(true);
    loadDashboard(period, surface, controller.signal, isIntelligence ? effectiveIntelligenceTab : undefined)
      .then((result) => {
        if (controller.signal.aborted) return;
        setSnapshot(result);
        if (notifyReloadRef.current) {
          setNotice("Ringkasan berhasil dimuat ulang.");
          notifyReloadRef.current = false;
        }
      })
      .catch((loadError: any) => {
        if (controller.signal.aborted) return;
        setNotice("");
        notifyReloadRef.current = false;
        setError(toERPUserMessage(loadError, "Ringkasan dashboard belum dapat dimuat."));
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [canViewDashboard, effectiveIntelligenceTab, intelligenceTabs.length, isIntelligence, period, reloadVersion, role, surface, user?.tenantId, user?.uid]);

  useEffect(() => {
    const query = documentSearchQuery.trim();
    if (!isIntelligence || effectiveIntelligenceTab !== "knowledge" || !canSearchDocuments || query.length < 2) {
      setDocumentSearchResults([]);
      setDocumentSearchError("");
      setDocumentSearchLoading(false);
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setDocumentSearchLoading(true);
      setDocumentSearchError("");
      try {
        const token = await getAccessToken();
        if (!token) throw new Error("Sesi Anda telah berakhir. Silakan masuk kembali.");
        const params = new URLSearchParams({ search: query, surface: "intelligence" });
        const response = await fetch(`/api/documents?${params.toString()}`, {
          headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
          cache: "no-store",
          signal: controller.signal,
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(payload.error || "Pencarian dokumen belum dapat diproses.");
        if (!payload || !Array.isArray(payload.documents)) throw new Error("Hasil pencarian dokumen tidak valid.");
        if (!controller.signal.aborted) setDocumentSearchResults(payload.documents.slice(0, 20));
      } catch (searchError: any) {
        if (!controller.signal.aborted) {
          setDocumentSearchResults([]);
          setDocumentSearchError(toERPUserMessage(searchError, "Pencarian dokumen belum dapat diproses."));
        }
      } finally {
        if (!controller.signal.aborted) setDocumentSearchLoading(false);
      }
    }, 300);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [canSearchDocuments, documentSearchQuery, effectiveIntelligenceTab, isIntelligence, user?.tenantId, user?.uid]);

  const finance = snapshot.finance;
  const netCashflow = calculateDashboardNetCashflow(finance);
  const hasMonthlyFinanceActivity = hasDashboardFinanceActivity(finance.monthlyTrend);
  const periodLabel: Record<DashboardPeriod, string> = { today: "Hari ini", week: "7 hari terakhir", month: "30 hari terakhir", year: "365 hari terakhir" };
  const financeTrend = useMemo(
    () => getCompletedDashboardFinanceTrend(finance.monthlyTrend || [], new Date(), user?.tenantTimeZone),
    [finance.monthlyTrend, user?.tenantTimeZone],
  );
  const financeComparison = financeTrend.length >= 2 && consecutiveDashboardMonths(financeTrend[financeTrend.length - 2].month, financeTrend[financeTrend.length - 1].month)
    ? { previous: financeTrend[financeTrend.length - 2], latest: financeTrend[financeTrend.length - 1] }
    : null;
  const stageRows = useMemo(() => (snapshot.ppdb.stages || []).map((entry) => ({
    stage: dashboardAdmissionStageLabel(entry.stage),
    jumlah: Number(entry.count || 0),
  })), [snapshot.ppdb.stages]);
  const operationalSignals = useMemo(() => {
    const kinds = new Set(snapshot.operationalSignals || []);
    const signals: Array<{ title: string; detail: string; tone: "amber" | "rose" | "blue" }> = [];
    if (kinds.has("pending-admissions")) signals.push({
      title: "Tindak lanjut pendaftar",
      detail: snapshot.ppdb.enabled ? `${Number(snapshot.ppdb.pending || 0)} calon santri masih berada dalam proses seleksi.` : "Ada calon santri yang masih berada dalam proses seleksi.",
      tone: "blue",
    });
    if (kinds.has("payment-verification")) signals.push({
      title: "Verifikasi pembayaran",
      detail: finance.enabled ? `${Number(finance.verificationCount || 0)} pembayaran menunggu pemeriksaan petugas.` : "Ada pembayaran yang menunggu pemeriksaan petugas.",
      tone: "amber",
    });
    if (kinds.has("open-bills")) signals.push({
      title: "Tagihan belum berstatus lunas",
      detail: finance.enabled ? `${Number(finance.openBillCount || 0)} tagihan masih terbuka dengan sisa tercatat ${rupiah(finance.outstandingAmount || 0)}.` : "Ada tagihan yang masih terbuka.",
      tone: "amber",
    });
    if (kinds.has("negative-cashflow")) signals.push({
      title: "Arus kas bersih negatif",
      detail: finance.enabled ? `Arus kas bersih tercatat negatif sebesar ${rupiah(Math.abs(netCashflow))} pada rentang yang dipilih.` : "Arus kas bersih tercatat negatif pada rentang yang dipilih.",
      tone: "rose",
    });
    return signals;
  }, [snapshot, finance, netCashflow]);

  if (!(["Admin", "SuperAdmin"].includes(role || ""))) {
    return <main className="mx-auto max-w-4xl rounded-xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/20 dark:text-amber-100">
      Ringkasan untuk peran {role || "ini"} belum tersedia. Aplikasi tidak mengambil data dari arsip lama.
    </main>;
  }

  if (isIntelligence ? intelligenceTabs.length === 0 : !canViewDashboard) {
    return <main className="mx-auto max-w-4xl rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
      Akses ke ringkasan ini belum diberikan untuk akun Anda.
    </main>;
  }

  const dashboardWidgets: Partial<Record<DashboardWidgetId, React.ReactNode>> = {};
  if (!isIntelligence) {
    if (canReadAdmissions) dashboardWidgets.admissions = <MetricCard title="Total pendaftar PPDB" value={loading ? "—" : snapshot.ppdb.enabled ? String(snapshot.ppdb.total || 0) : "—"}
      caption={loading ? "Memuat ringkasan pesantren…" : snapshot.ppdb.enabled ? `${snapshot.ppdb.accepted || 0} diterima · ${snapshot.ppdb.pending || 0} masih dalam proses` : "Ringkasan PPDB belum tersedia."} icon={Users} accent="blue" />;
    if (canReadStudents) dashboardWidgets.students = <MetricCard title="Santri aktif" value={loading ? "—" : snapshot.masterData.enabled ? String(snapshot.masterData.activeStudents || 0) : "—"}
      caption={loading ? "Memuat ringkasan pesantren…" : snapshot.masterData.enabled ? `${snapshot.masterData.maleStudents || 0} putra · ${snapshot.masterData.femaleStudents || 0} putri` : "Ringkasan santri belum tersedia."} icon={BookOpen} />;
    if (canReadFinance) {
      dashboardWidgets.outstanding = <MetricCard title="Sisa tagihan" value={loading || !finance.enabled ? "—" : rupiah(finance.outstandingAmount || 0)}
        caption={loading ? "Memuat ringkasan pesantren…" : finance.enabled ? `${finance.openBillCount || 0} tagihan terbuka` : "Ringkasan keuangan belum tersedia."} icon={Wallet} accent="amber" />;
      dashboardWidgets.wallet = <MetricCard title="Saldo titipan santri" value={loading || !finance.enabled ? "—" : rupiah(finance.walletLiability || 0)}
        caption="Kewajiban dompet santri yang masih tersisa" icon={Wallet} accent="blue" />;
      dashboardWidgets.cashflow = <MetricCard title={`Arus kas · ${periodLabel[period]}`} value={loading || !finance.enabled ? "—" : rupiah(netCashflow)}
        caption={finance.enabled ? `${rupiah(finance.periodIncome || 0)} pendapatan + ${rupiah(finance.periodWalletDeposits || 0)} titipan masuk − ${rupiah(finance.periodExpense || 0)} pengeluaran. Bukan saldo bank.` : "Ringkasan keuangan belum tersedia."} icon={TrendingUp} accent={netCashflow < 0 ? "rose" : "emerald"} />;
      dashboardWidgets["cashflow-chart"] = <article className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="font-semibold text-slate-900 dark:text-white">Arus kas tercatat</h2><p className="mt-1 text-xs text-slate-500">Pendapatan, titipan dan pengeluaran per bulan.</p>
        {loading ? <p className="mt-8 text-sm">Memuat data…</p> : !finance.enabled ? <p className="mt-8 text-sm">Ringkasan keuangan belum tersedia.</p> : hasMonthlyFinanceActivity && finance.monthlyTrend?.length
          ? <div className="mt-5 h-64"><React.Suspense fallback={<p>Memuat grafik…</p>}><SupabaseDashboardBarChart kind="finance-monthly" data={finance.monthlyTrend} /></React.Suspense></div>
          : <p className="mt-8 text-sm text-slate-500">Belum ada transaksi keuangan pada buku besar.</p>}
      </article>;
      dashboardWidgets["cashflow-trend"] = <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="font-semibold text-slate-900 dark:text-white">Perbandingan arus kas bulanan</h2><p className="mt-1 text-xs text-slate-500">Hanya bulan yang sudah berakhir dibandingkan.</p>
        {finance.enabled && financeComparison && <p className="mt-2 text-sm">{monthLabel(financeComparison.latest.month)}: {financeComparison.latest.netCashflow >= financeComparison.previous.netCashflow ? "naik" : "turun"} {rupiah(Math.abs(financeComparison.latest.netCashflow - financeComparison.previous.netCashflow))} dibanding {monthLabel(financeComparison.previous.month)}</p>}
        {loading ? <p className="mt-6 text-sm">Memuat data…</p> : finance.enabled && financeTrend.length ? <div className="mt-5 h-64"><React.Suspense fallback={<p>Memuat grafik…</p>}><SupabaseDashboardBarChart kind="finance-completed" data={financeTrend} /></React.Suspense></div>
          : <p className="mt-6 text-sm text-slate-500">{!finance.enabled ? "Ringkasan keuangan belum tersedia." : hasMonthlyFinanceActivity ? "Belum ada bulan lengkap untuk dibandingkan." : "Belum ada transaksi keuangan pada periode sebelumnya."}</p>}
      </section>;
      dashboardWidgets["payment-status"] = <section className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="font-semibold">Status pembayaran</h2><div className="mt-3 grid gap-3 sm:grid-cols-3">
          {[{ label: "Belum dibayar", value: finance.unpaidCount }, { label: "Pembayaran sebagian", value: finance.partialCount }, { label: "Menunggu verifikasi", value: finance.verificationCount }].map(item =>
            <div key={item.label} className="rounded-lg border border-slate-200 p-3 dark:border-slate-700"><p className="text-xs text-slate-500">{item.label}</p><p className="mt-2 text-xl font-semibold">{loading || !finance.enabled ? "—" : item.value || 0}</p></div>)}
        </div></section>;
    }
    if (canReadAdmissions) dashboardWidgets["admission-chart"] = <article className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
      <h2 className="font-semibold text-slate-900 dark:text-white">Alur pendaftaran PPDB</h2><p className="mt-1 text-xs text-slate-500">Jumlah calon santri per tahap seleksi.</p>
      {loading ? <p className="mt-8 text-sm">Memuat data…</p> : !snapshot.ppdb.enabled ? <p className="mt-8 text-sm">Ringkasan PPDB belum tersedia.</p> : stageRows.length
        ? <div className="mt-5 h-64"><React.Suspense fallback={<p>Memuat grafik…</p>}><SupabaseDashboardBarChart kind="ppdb-stages" data={stageRows} /></React.Suspense></div>
        : <p className="mt-8 text-sm text-slate-500">Belum ada calon santri.</p>}
    </article>;
  }

  return <main className="mx-auto max-w-7xl space-y-6 pb-10">
    <header className="flex flex-col gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-end sm:justify-between dark:border-slate-800">
      <div><p className="text-xs font-semibold uppercase tracking-[0.16em] text-emerald-700 dark:text-emerald-300">{isIntelligence ? "Analitik operasional" : "Ringkasan pesantren"}</p><h1 className="mt-2 text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">{isIntelligence ? "Research Center" : "Dashboard"}</h1><p className="mt-1 text-sm text-slate-500">Indikator PPDB, santri aktif, tagihan, dan arus kas pesantren.</p></div>
      <div className="flex flex-wrap gap-2">
        <label className="sr-only" htmlFor="dashboard-period">Rentang arus kas</label>
        <select id="dashboard-period" value={period} onChange={(event) => setPeriod(event.target.value as DashboardPeriod)} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
          <option value="today">Hari ini</option><option value="week">7 hari</option><option value="month">30 hari</option><option value="year">365 hari</option>
        </select>
        <button onClick={() => { notifyReloadRef.current = true; setNotice(""); setReloadVersion((value) => value + 1); }} disabled={loading} aria-label="Muat ulang ringkasan" className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-600 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"><RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /> Muat ulang</button>
        {canExportSummary && <button type="button" disabled={loading || exportLoading || !!error}
          onClick={() => void prepareSummaryExport()} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium disabled:opacity-50 dark:border-slate-700">
          {exportLoading ? "Menyiapkan…" : "Siapkan laporan"}
        </button>}
      </div>
    </header>
    {exportError && <p role="alert" className="text-sm text-rose-700 dark:text-rose-300">{exportError}</p>}
    {canExportSummary && exportTable && <section aria-label="Unduh laporan dashboard" className="space-y-3 rounded-xl border border-slate-200 p-4 dark:border-slate-800">
      <h2 className="font-semibold">Laporan ringkasan</h2>
      <p className="text-sm text-slate-500">Laporan memakai data terbaru sesuai izin dan rentang yang dipilih.</p>
      <ReportDownloads table={exportTable} filename="ringkasan-dashboard" printable />
      <button type="button" className="text-sm underline" onClick={() => setExportTable(null)}>Tutup</button>
    </section>}

    <div role="note" className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">{isIntelligence ? "Indikator dihitung dari data yang tersedia. Informasi tiap modul hanya ditampilkan jika akun Anda memiliki izin akses." : "Ringkasan dihitung dari data pesantren ini. Pesantren baru dimulai tanpa data; tambahkan catatan melalui modul terkait untuk mengisi indikator."}</div>
    {notice && <div role="status" className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />{notice}</div>}
    {error && <div role="alert" className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-200"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />{error}</div>}

    {!isIntelligence && <DashboardWidgetLayout key={String(user?.tenantId) + ":" + String(user?.uid)} tenantId={user?.tenantId} userId={user?.uid} widgets={dashboardWidgets} />}

    <IntelligenceSections enabled={isIntelligence} items={intelligenceTabs} value={effectiveIntelligenceTab}
      onChange={(id) => setIntelligenceTab(id as IntelligenceTab)}>

    {isIntelligence && effectiveIntelligenceTab !== "executive" ? <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
      <div>
        <h2 className="font-semibold text-slate-900 dark:text-white">{({ predictive: "Tren Keuangan", "tahfidz-ai": "Capaian Tahfidz", warehouse: "Kualitas Data", knowledge: "Pencarian Dokumen" } as Record<Exclude<IntelligenceTab, "executive">, string>)[effectiveIntelligenceTab as Exclude<IntelligenceTab, "executive">]}</h2>
        <p className="mt-1 text-sm text-slate-500">{({
          predictive: "Perubahan arus kas dan indikator tinjauan dari bulan yang sudah berakhir.",
          "tahfidz-ai": "Ringkasan ini menggunakan aturan yang jelas dari data operasional.",
          warehouse: "Periksa kelengkapan dan pengelompokan catatan operasional sesuai akses Anda.",
          knowledge: "Cari dokumen berdasarkan nomor atau pokok surat sesuai hak akses.",
        } as Record<Exclude<IntelligenceTab, "executive">, string>)[effectiveIntelligenceTab as Exclude<IntelligenceTab, "executive">]}</p>
      </div>
      {effectiveIntelligenceTab === "warehouse" && permission("intelligence.field.operational-metrics") && <div className="space-y-3">
        {loading ? <p>Memuat pemeriksaan data…</p> : error ? null : (() => {
          const checks = dashboardDataQuality(snapshot);
          if (!checks.length) return <p>Belum ada agregat yang dapat diperiksa pada cakupan akses ini.</p>;
          return checks.map(check => <article key={check.id} className="rounded-xl border border-slate-200 p-4 dark:border-slate-700">
            <h3 className="font-semibold text-slate-900 dark:text-white">{check.title}</h3>
            <p className="mt-2 text-sm">{check.total ? `${check.classified} dari ${check.total} · ${new Intl.NumberFormat("id-ID", { maximumFractionDigits: 1 }).format(check.classified / check.total * 100)}%` : "Belum ada catatan."}</p>
            {check.total > check.classified && <p className="mt-1 text-sm text-amber-700 dark:text-amber-300">
              {check.total - check.classified} catatan perlu ditinjau. {check.guidance}</p>}
          </article>);
        })()}
      </div>}
      {effectiveIntelligenceTab === "knowledge" && canSearchDocuments && <section className="space-y-3">
        <label className="block text-sm font-medium text-slate-700 dark:text-slate-200" htmlFor="intelligence-document-search">Cari dokumen pesantren</label>
        <input id="intelligence-document-search" className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950" value={documentSearchQuery} onChange={(event) => setDocumentSearchQuery(event.target.value)} placeholder="Masukkan nomor atau pokok surat…" />
        {documentSearchError && <p role="alert" className="text-sm text-rose-700 dark:text-rose-300">{documentSearchError}</p>}
        {documentSearchLoading && <p role="status" className="text-sm text-slate-500">Mencari dokumen…</p>}
        {documentSearchResults.length > 0 && <ul className="divide-y divide-slate-200 rounded-lg border border-slate-200 dark:divide-slate-800 dark:border-slate-800">{documentSearchResults.map((item) => <li key={item.id} className="p-3"><p className="font-medium text-slate-900 dark:text-white">{item.documentNumber} · {item.subject}</p><p className="mt-1 text-xs text-slate-500">{item.documentDate} · {item.direction === "incoming" ? "Surat masuk" : item.direction === "outgoing" ? "Surat keluar" : "Surat internal"} · {item.status}</p></li>)}</ul>}
      </section>}
      {effectiveIntelligenceTab === "tahfidz-ai" && canViewTahfidz && <TahfidzCohortAnalysis scopeKey={String(user?.tenantId) + ":" + String(user?.uid)} />}
    </section> : <>

    {isIntelligence && (effectiveIntelligenceTab === "executive" || effectiveIntelligenceTab === "warehouse") && canReadSignals && <section aria-labelledby="operational-signals-heading" className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
      <div className="flex items-start justify-between gap-3"><div><h2 id="operational-signals-heading" className="font-semibold text-slate-900 dark:text-white">Hal yang perlu diperhatikan</h2><p className="mt-1 text-xs text-slate-500">Antrian dan tagihan menunjukkan kondisi saat ini; arus kas mengikuti rentang yang dipilih.</p></div><Activity className="h-5 w-5 text-emerald-600 dark:text-emerald-300" /></div>
      {loading ? <p className="mt-5 text-sm text-slate-500">Menghitung indikator…</p> : operationalSignals.length > 0 ? <ul className="mt-4 grid gap-3 md:grid-cols-2">{operationalSignals.map((signal) => <li key={signal.title} className={`rounded-lg border p-4 ${signal.tone === "rose" ? "border-rose-200 bg-rose-50 dark:border-rose-900/60 dark:bg-rose-950/20" : signal.tone === "amber" ? "border-amber-200 bg-amber-50 dark:border-amber-900/60 dark:bg-amber-950/20" : "border-blue-200 bg-blue-50 dark:border-blue-900/60 dark:bg-blue-950/20"}`}><p className="text-sm font-semibold text-slate-900 dark:text-slate-100">{signal.title}</p><p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{signal.detail}</p></li>)}</ul> : <p className="mt-5 text-sm text-slate-600 dark:text-slate-300">Belum ada hal yang memerlukan tindak lanjut pada data dan modul yang dapat Anda lihat.</p>}
    </section>}

    {isIntelligence && effectiveIntelligenceTab === "predictive" && canReadFinance && finance.enabled && !loading && !error &&
      <FinanceTrendAnalysis points={financeTrend} timeZone={user?.tenantTimeZone} canExport={permission("finance.action.export-ledger")
        && permission("finance.field.ledger") && user?.modulePermissions?.finance !== false} />}

    {isIntelligence && effectiveIntelligenceTab === "executive" && <>
    <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5" aria-label="Indikator utama">
      {canReadAdmissions && <MetricCard title="Total pendaftar PPDB" value={loading ? "—" : snapshot.ppdb.enabled ? String(snapshot.ppdb.total || 0) : "—"} caption={loading ? "Memuat ringkasan pesantren…" : snapshot.ppdb.enabled ? `${snapshot.ppdb.accepted || 0} diterima · ${snapshot.ppdb.pending || 0} masih dalam proses` : error ? "Data PPDB belum dapat dimuat." : "Izin modul PPDB tidak diberikan"} icon={Users} accent="blue" />}
      {canReadStudents && <MetricCard title="Santri aktif" value={loading ? "—" : snapshot.masterData.enabled ? String(snapshot.masterData.activeStudents || 0) : "—"} caption={loading ? "Memuat ringkasan pesantren…" : snapshot.masterData.enabled ? `${snapshot.masterData.maleStudents || 0} putra · ${snapshot.masterData.femaleStudents || 0} putri` : error ? "Data Induk belum dapat dimuat." : "Izin Data Induk tidak diberikan"} icon={BookOpen} />}
      {canReadFinance && <MetricCard title="Sisa tagihan" value={loading ? "—" : finance.enabled ? rupiah(finance.outstandingAmount || 0) : "—"} caption={loading ? "Memuat ringkasan pesantren…" : finance.enabled ? `${finance.openBillCount || 0} tagihan terbuka` : error ? "Data keuangan belum dapat dimuat." : "Izin modul keuangan tidak diberikan"} icon={Wallet} accent="amber" />}
      {canReadFinance && <MetricCard title="Saldo titipan santri" value={loading ? "—" : finance.enabled ? rupiah(finance.walletLiability || 0) : "—"} caption={loading ? "Memuat ringkasan pesantren…" : finance.enabled ? "Kewajiban dompet santri yang masih tersisa" : error ? "Data keuangan belum dapat dimuat." : "Izin modul keuangan tidak diberikan"} icon={Wallet} accent="blue" />}
      {canReadFinance && <MetricCard title={`Arus kas · ${periodLabel[period]}`} value={loading ? "—" : finance.enabled ? rupiah(netCashflow) : "—"} caption={loading ? "Memuat ringkasan pesantren…" : finance.enabled ? `${rupiah(finance.periodIncome || 0)} pendapatan + ${rupiah(finance.periodWalletDeposits || 0)} titipan masuk − ${rupiah(finance.periodExpense || 0)} pengeluaran; belanja dari saldo titipan tidak dihitung lagi sebagai arus keluar kas. Bukan saldo bank.` : error ? "Data keuangan belum dapat dimuat." : "Izin modul keuangan tidak diberikan"} icon={TrendingUp} accent={netCashflow < 0 ? "rose" : "emerald"} />}
    </section>

    <section className="grid gap-6 xl:grid-cols-2">
      {canReadAdmissions && <article className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-start justify-between gap-3"><div><h2 className="font-semibold text-slate-900 dark:text-white">Alur pendaftaran PPDB</h2><p className="mt-1 text-xs text-slate-500">Jumlah calon santri per tahap seleksi.</p></div><Activity className="h-5 w-5 text-blue-600 dark:text-blue-300" /></div>
        {loading ? <p className="mt-8 text-sm text-slate-500">Memuat data…</p> : !snapshot.ppdb.enabled ? <p className="mt-8 text-sm text-slate-500">{error ? "Ringkasan PPDB belum dapat dimuat." : "Data PPDB disembunyikan karena izin modul tidak tersedia."}</p> : stageRows.length ? <div className="mt-5 h-64"><React.Suspense fallback={<p className="pt-16 text-center text-sm text-slate-500">Memuat grafik…</p>}><SupabaseDashboardBarChart kind="ppdb-stages" data={stageRows} /></React.Suspense></div> : <p className="mt-8 text-sm text-slate-500">Belum ada calon santri.</p>}
      </article>}

      {canReadFinance && <article className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-start justify-between gap-3"><div><h2 className="font-semibold text-slate-900 dark:text-white">Arus kas tercatat</h2><p className="mt-1 text-xs text-slate-500">Pendapatan, titipan masuk/pemakaian, dan pengeluaran per bulan.</p></div><TrendingUp className="h-5 w-5 text-emerald-600 dark:text-emerald-300" /></div>
        {loading ? <p className="mt-8 text-sm text-slate-500">Memuat data…</p> : !finance.enabled ? <p className="mt-8 text-sm text-slate-500">{error ? "Ringkasan keuangan belum dapat dimuat." : "Data keuangan disembunyikan karena izin modul tidak tersedia."}</p> : hasMonthlyFinanceActivity && finance.monthlyTrend?.length ? <div className="mt-5 h-64"><React.Suspense fallback={<p className="pt-16 text-center text-sm text-slate-500">Memuat grafik…</p>}><SupabaseDashboardBarChart kind="finance-monthly" data={finance.monthlyTrend} /></React.Suspense></div> : <p className="mt-8 text-sm text-slate-500">Belum ada transaksi keuangan pada buku besar.</p>}
      </article>}
    </section>

    {canReadFinance && finance.enabled && <section aria-labelledby="completed-finance-trend-heading" className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h2 id="completed-finance-trend-heading" className="font-semibold text-slate-900 dark:text-white">Perbandingan arus kas bulanan</h2><p className="mt-1 text-xs text-slate-500">Grafik hanya membandingkan bulan yang sudah berakhir; bulan berjalan belum dihitung sebagai periode penuh.</p></div>
        {financeComparison && <p className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700 dark:bg-white/5 dark:text-slate-200">
          {monthLabel(financeComparison.latest.month)}: {financeComparison.latest.netCashflow >= financeComparison.previous.netCashflow ? "naik" : "turun"} {rupiah(Math.abs(financeComparison.latest.netCashflow - financeComparison.previous.netCashflow))} dibanding {monthLabel(financeComparison.previous.month)}
        </p>}
      </div>
      {financeTrend.length ? <div className="mt-5 h-64"><React.Suspense fallback={<p className="pt-16 text-center text-sm text-slate-500">Memuat grafik…</p>}><SupabaseDashboardBarChart kind="finance-completed" data={financeTrend} /></React.Suspense></div> : <p className="mt-6 rounded-lg border border-dashed border-slate-300 p-5 text-sm text-slate-500 dark:border-slate-700">{hasMonthlyFinanceActivity ? "Belum ada bulan lengkap untuk dibandingkan." : "Belum ada transaksi keuangan pada periode sebelumnya."}</p>}
    </section>}

    {canReadFinance && finance.enabled && <section className="grid gap-4 sm:grid-cols-3">
      {[{ label: "Belum dibayar", value: finance.unpaidCount || 0 }, { label: "Pembayaran sebagian", value: finance.partialCount || 0 }, { label: "Menunggu verifikasi", value: finance.verificationCount || 0 }].map((item) => <div key={item.label} className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"><p className="text-xs font-medium text-slate-500">{item.label}</p><p className="mt-2 text-xl font-semibold text-slate-900 dark:text-white">{loading ? "—" : item.value}</p></div>)}
    </section>}
    </>}
    </>}
    </IntelligenceSections>
  </main>;
}

function IntelligenceSections({ enabled, items, value, onChange, children }: {
  enabled: boolean; items: Array<{ id: IntelligenceTab; label: string }>; value: IntelligenceTab;
  onChange: (id: string) => void; children: React.ReactNode;
}) {
  if (!enabled) return <>{children}</>;
  return <ERPSectionNavigation label="Bagian pusat data analitik" value={value} onChange={onChange}
    items={groupERPSections(items, { "Ringkasan": ["executive"], "Analisis": ["predictive", "tahfidz-ai"],
      "Data & Dokumen": ["warehouse", "knowledge"] })}>{children}</ERPSectionNavigation>;
}

