import { toERPUserMessage } from "../utils/userMessages";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Archive, AlertCircle, Check, ClipboardList, Loader2, Plus, RefreshCw, Save, X } from "lucide-react";
import { getAccessToken } from "../authSession";
import { useAuth } from "../contexts/AuthContext";
import { isRolePermissionAllowed, type UserRole } from "../rbac";
import { pendingMutationIds } from "../utils/pendingMutationId";
import { financeCashflowReport, summarizeFinanceCashflow } from "../utils/financeCashflow";
import { ERPSectionNavigation, groupERPSections, type ERPSectionItem } from "../components/ERPSectionNavigation";
import { SupabaseModuleReferenceSettings } from "../components/SupabaseReferenceCatalogManager";
import { AccountingWorkspace } from "../components/AccountingWorkspace";
import { publicRuntimeConfigValue } from "../runtimeConfig";
import { buildBudgetRealizationReport } from "../lib/budgetRealizationReport";
import { downloadAccountingPdf, downloadAccountingWorkbook, type ExportTable } from "../utils/accountingReportExport";

type BudgetLine = {
  id: string;
  department: string;
  category: string;
  allocatedAmount: number | null;
  actualAmount: number | null;
};

type BudgetPlan = {
  id: string;
  unitId: string | null;
  unitCode?: string | null;
  unitName?: string | null;
  unitStatus?: "active" | "inactive" | null;
  needsUnitMapping: boolean;
  periodLabel: string;
  periodStart: string;
  periodEnd: string;
  notes: string;
  status: "draft" | "approved" | "closed";
  createdByUserId: string;
  updatedByUserId: string;
  approvedByUserId?: string | null;
  approvedAt?: string | null;
  closedByUserId?: string | null;
  closedAt?: string | null;
  createdAt: string;
  updatedAt: string;
  lines: BudgetLine[];
};

type OrganizationUnit = { id: string; code: string; name: string; status: "active" | "inactive" };
type BudgetCategory = { id: string; code: string; name: string; description: string };
type Snapshot = { plans: BudgetPlan[]; units: OrganizationUnit[]; budgetCategories: BudgetCategory[]; financeLocked: boolean | null };
type FinanceBookRow = { id: string; type: string; description: string; amount: number | null; date: string; unitId?: string | null; unitName?: string | null };
type FinanceBillRow = { paidAmount: number | null; unitId?: string | null };
type FinanceExpenseRow = { amount: number | null; status: string; unitId?: string | null };
type DraftLine = { categoryReferenceId: string; allocatedAmount: string };
type Draft = { unitId: string; periodLabel: string; periodStart: string; periodEnd: string; notes: string; lines: DraftLine[] };
type BudgetTab = "budget" | "forecast" | "expenses" | "approvals" | "books" | "statements" | "cashflow" | "accounting";
const BUDGET_TABS: Array<{ id: BudgetTab; label: string }> = [
  { id: "budget", label: "Budget & RKAT" },
  { id: "forecast", label: "Proyeksi Anggaran" },
  { id: "expenses", label: "Pelacakan Pengeluaran" },
  { id: "approvals", label: "Persetujuan Anggaran" },
  { id: "books", label: "Buku Multi-Entitas" },
  { id: "statements", label: "Laporan Keuangan" },
  { id: "cashflow", label: "Analisis Arus Kas" },
  { id: "accounting", label: "Akuntansi" },
];

const EMPTY: Snapshot = { plans: [], units: [], budgetCategories: [], financeLocked: false };
const EMPTY_DRAFT: Draft = { unitId: "", periodLabel: "", periodStart: "", periodEnd: "", notes: "", lines: [{ categoryReferenceId: "", allocatedAmount: "" }] };
const FIELD = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100";
const PRIMARY = "inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-700 px-3 py-2 text-sm font-semibold text-white transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50";
const OUTLINE = "inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-white/5";

function currency(value: number | null | undefined) {
  if (value == null) return "Tidak ditampilkan";
  return new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(Number(value || 0));
}

function sumAmounts<T>(rows: T[], selectAmount: (row: T) => number | null | undefined, allowed: boolean): number | null {
  if (!allowed) return null;
  return rows.reduce((sum, row) => sum + Number(selectAmount(row) || 0), 0);
}

function subtractAmounts(left: number | null, right: number | null): number | null {
  return left == null || right == null ? null : left - right;
}

function dateLabel(value: string) {
  if (!value) return "—";
  const date = new Date(`${value.slice(0, 10)}T00:00:00`);
  return Number.isNaN(date.valueOf()) ? value : new Intl.DateTimeFormat("id-ID", { dateStyle: "medium" }).format(date);
}

function statusLabel(status: BudgetPlan["status"]) {
  if (status === "approved") return "Disetujui";
  if (status === "closed") return "Ditutup";
  return "Rancangan";
}

async function requestBudget(path: string, init: RequestInit = {}) {
  const token = await getAccessToken();
  if (!token) throw new Error("Sesi Anda telah berakhir. Silakan masuk kembali.");
  const headers = new Headers(init.headers || {});
  headers.set("Authorization", `Bearer ${token}`);
  headers.set("Accept", "application/json");
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  const response = await fetch(path, { ...init, headers, cache: "no-store" });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || "Layanan anggaran belum dapat diproses.");
  return payload;
}

async function runIdempotentBudgetMutation<T>(
  action: string,
  tenantId: string,
  actorId: string,
  payload: unknown,
  send: (clientRequestId: string) => Promise<T>,
) {
  const lease = await pendingMutationIds.acquire(`erp:finance-budget:${action}`, { tenantId, actorId, payload });
  const result = await send(lease.requestId);
  lease.clear();
  return result;
}

export function SupabaseFinanceBudgetManager() {
  const { role, user } = useAuth();
  const can = (id: string) => Boolean(role && isRolePermissionAllowed(role as UserRole, id, user?.modulePermissions));
  const visibleTabs = useMemo(() => BUDGET_TABS.filter((tab) => can(`erp.tab.${tab.id}`) &&
    (tab.id !== "accounting" || publicRuntimeConfigValue("VITE_SUPABASE_ACCOUNTING_RUNTIME_ENABLED").toLowerCase() === "true")), [role, user?.modulePermissions]);
  const [view, setView] = useState<BudgetTab>(() => visibleTabs.find(tab => tab.id === "accounting")?.id || visibleTabs[0]?.id || "budget");
  const [lastBudgetView, setLastBudgetView] = useState<BudgetTab>(() => visibleTabs.find(tab => tab.id !== "accounting")?.id || "budget");
  const effectiveView = visibleTabs.some((tab) => tab.id === view) ? view : visibleTabs[0]?.id || "budget";
  const budgetTabs = visibleTabs.filter(tab => tab.id !== "accounting");
  const hasAccounting = visibleTabs.some(tab => tab.id === "accounting");
  const openView = (id: BudgetTab) => {
    setView(id);
    if (id !== "accounting") setLastBudgetView(id);
    setError(""); setNotice("");
  };
  const canReadPlans = can("erp.field.budget-plans");
  const canReadAllocations = can("erp.field.budget-allocations");
  const canReadActuals = can("erp.field.budget-actuals");
  const canReadFinanceAmounts = can("erp.field.finance-amounts");
  const canManagePlans = can("erp.action.manage-plans");
  const canApprovePlans = can("erp.action.approve-plans");
  const canClosePlans = can("erp.action.close-plans");
  const canMapLegacyUnit = can("erp.action.map-legacy-unit");
  const [snapshot, setSnapshot] = useState<Snapshot>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [selectedUnitId, setSelectedUnitId] = useState("");
  const [selectedRealizationPlanId, setSelectedRealizationPlanId] = useState("");
  const [mappingUnitSelections, setMappingUnitSelections] = useState<Record<string, string>>({});
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const [financeBooks, setFinanceBooks] = useState<{ ledger: FinanceBookRow[]; bills: FinanceBillRow[]; expenses: FinanceExpenseRow[] }>({ ledger: [], bills: [], expenses: [] });
  const [financeBooksLoading, setFinanceBooksLoading] = useState(false);
  const [financeBooksError, setFinanceBooksError] = useState("");

  const refresh = useCallback(async () => {
    if (effectiveView === "accounting") return;
    const result = await requestBudget(`/api/erp/budget/snapshot?view=${effectiveView}`);
    const units = Array.isArray(result.units) ? result.units : [];
    setSnapshot({ plans: Array.isArray(result.plans) ? result.plans : [], units, budgetCategories: Array.isArray(result.budgetCategories) ? result.budgetCategories : [], financeLocked: result.financeLocked === null ? null : result.financeLocked === true });
    setSelectedUnitId((current) => current || units.find((unit: OrganizationUnit) => unit.status === "active")?.id || "");
  }, [effectiveView]);

  useEffect(() => {
    if (effectiveView === "accounting") { setLoading(false); return; }
    let active = true;
    setLoading(true);
    setError("");
    requestBudget(`/api/erp/budget/snapshot?view=${effectiveView}`)
      .then((result) => {
        if (active) {
          const units = Array.isArray(result.units) ? result.units : [];
          setSnapshot({ plans: Array.isArray(result.plans) ? result.plans : [], units, budgetCategories: Array.isArray(result.budgetCategories) ? result.budgetCategories : [], financeLocked: result.financeLocked === null ? null : result.financeLocked === true });
          setSelectedUnitId((current) => current || units.find((unit: OrganizationUnit) => unit.status === "active")?.id || "");
        }
      })
      .catch((loadError: any) => { if (active) setError(toERPUserMessage(loadError, "Data anggaran belum dapat dimuat.")); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [refresh, effectiveView, user?.tenantId, user?.uid]);

  useEffect(() => {
    if (effectiveView !== "books" && effectiveView !== "statements" && effectiveView !== "cashflow") return;
    let active = true;
    setFinanceBooksLoading(true);
    setFinanceBooksError("");
    requestBudget(`/api/finance/snapshot?surface=erp-budget&view=${effectiveView}`)
      .then((result) => {
        if (!active) return;
        setFinanceBooks({
          ledger: Array.isArray(result.ledger) ? result.ledger : [],
          bills: Array.isArray(result.bills) ? result.bills : [],
          expenses: Array.isArray(result.expenses) ? result.expenses : [],
        });
      })
      .catch((loadError: any) => {
        if (!active) return;
        setFinanceBooks({ ledger: [], bills: [], expenses: [] });
        setFinanceBooksError(toERPUserMessage(loadError, "Data buku Keuangan belum dapat dimuat."));
      })
      .finally(() => { if (active) setFinanceBooksLoading(false); });
    return () => { active = false; };
  }, [effectiveView, user?.tenantId, user?.uid]);

  const activeUnits = useMemo(() => snapshot.units.filter((unit) => unit.status === "active"), [snapshot.units]);
  const selectedUnit = snapshot.units.find((unit) => unit.id === selectedUnitId) || null;
  const unitPlans = useMemo(() => snapshot.plans.filter((plan) => plan.unitId === selectedUnitId), [snapshot.plans, selectedUnitId]);
  const unmappedPlans = useMemo(() => snapshot.plans.filter((plan) => !plan.unitId), [snapshot.plans]);
  const activePlan = useMemo(() => (effectiveView === "expenses"
    ? unitPlans.find((plan) => plan.id === selectedRealizationPlanId && plan.status !== "closed") : null)
    || unitPlans.find((plan) => plan.status !== "closed") || null, [unitPlans, selectedRealizationPlanId, effectiveView]);
  async function exportRealization(format: "pdf" | "xlsx") {
    if (!activePlan || !can("erp.action.export-budget-realization") || !canReadAllocations || !canReadActuals) return;
    try {
      setError("");
      const report = buildBudgetRealizationReport(activePlan.lines);
      const amount = (n: number) => ({ text: String(n), numeric: true });
      const table: ExportTable = {
        title: "Realisasi terhadap anggaran", subtitle: `${activePlan.unitName || "Unit"} · ${activePlan.periodLabel} · ${statusLabel(activePlan.status)}`,
        notes: `${activePlan.periodStart} – ${activePlan.periodEnd}. Realisasi dari pengeluaran tercatat pada unit dan periode yang sama.`,
        headers: ["Bagian", "Kategori", "Alokasi (Rp)", "Realisasi (Rp)", "Sisa (Rp)"],
        rows: report.rows.map(row => [{ text: row.department }, { text: row.category }, amount(row.allocated), amount(row.actual), amount(row.remaining)]),
        summary: [`Alokasi ${currency(report.allocated)}`, `Realisasi ${currency(report.actual)}`, `Sisa ${currency(report.remaining)}`],
      };
      const name = "realisasi-anggaran-" + activePlan.periodStart;
      if (format === "pdf") await downloadAccountingPdf(table, name + ".pdf");
      else downloadAccountingWorkbook(table, name + ".xlsx");
    } catch (e) { setError(toERPUserMessage(e, "Laporan anggaran belum dapat diunduh.")); }
  }
  async function exportCashflow(format: "pdf" | "xlsx") {
    if (effectiveView !== "cashflow" || financeBooksLoading || financeBooksError || !can("erp.action.export-cashflow")
      || !can("erp.field.finance-ledger") || !canReadFinanceAmounts) return;
    try {
      setError("");
      const months = summarizeFinanceCashflow(financeBooks.ledger);
      if (months.every(month => month.entryCount === 0)) return;
      const report = financeCashflowReport(months);
      const name = "arus-kas-" + months[0].key + "-" + months[months.length - 1].key;
      if (format === "pdf") await downloadAccountingPdf(report, name + ".pdf");
      else downloadAccountingWorkbook(report, name + ".xlsx");
    } catch (e) { setError(toERPUserMessage(e, "Laporan arus kas belum dapat diunduh.")); }
  }
  const totals = useMemo(() => {
    const lines = activePlan?.lines || [];
    const allocated = canReadAllocations ? lines.reduce((sum, line) => sum + Number(line.allocatedAmount || 0), 0) : null;
    const actual = canReadActuals ? lines.reduce((sum, line) => sum + Number(line.actualAmount ?? 0), 0) : null;
    return { allocated, actual, remaining: allocated == null || actual == null ? null : allocated - actual };
  }, [activePlan, canReadAllocations, canReadActuals]);

  const clearForm = () => { setEditingId(null); setDraft({ ...EMPTY_DRAFT, unitId: selectedUnitId }); };

  const mutation = async (action: "save_draft" | "approve" | "close" | "map_legacy_unit", plan: Draft | { unitId: string } | null, planId: string | null) => {
    setSaving(true);
    setError("");
    setNotice("");
    const mutationPayload = { action, planId, plan };
    try {
      const result = await runIdempotentBudgetMutation(action, user?.tenantId || "", user?.uid || "", mutationPayload,
        (clientRequestId) => requestBudget("/api/erp/budget/mutations", {
          method: "POST",
          body: JSON.stringify({ ...mutationPayload, clientRequestId }),
        }));
      setNotice(result.alreadyApplied ? "Permintaan ini sudah diterapkan sebelumnya." : action === "approve" ? "Rencana anggaran disetujui." : action === "close" ? "Rencana anggaran ditutup." : action === "map_legacy_unit" ? "Unit untuk rencana lama berhasil dipetakan." : "Rancangan anggaran tersimpan.");
      if (action === "save_draft") clearForm();
      try { await refresh(); }
      catch { setError("Perubahan sudah tersimpan, tetapi daftar belum berhasil dimuat. Tekan Muat ulang."); }
    } catch (saveError: any) {
      setError(toERPUserMessage(saveError, "Perubahan anggaran belum dapat disimpan."));
    } finally {
      setSaving(false);
    }
  };

  const startEditing = (plan: BudgetPlan) => {
    setEditingId(plan.id);
    setDraft({
      unitId: plan.unitId && activeUnits.some((unit) => unit.id === plan.unitId) ? plan.unitId : "",
      periodLabel: plan.periodLabel,
      periodStart: plan.periodStart.slice(0, 10),
      periodEnd: plan.periodEnd.slice(0, 10),
      notes: plan.notes || "",
      lines: plan.lines.length ? plan.lines.map((line) => ({ categoryReferenceId: snapshot.budgetCategories.find((category) => category.name === line.category)?.id || "", allocatedAmount: String(line.allocatedAmount) })) : [{ categoryReferenceId: "", allocatedAmount: "" }],
    });
    setError("");
  };

  const formValid = useMemo(() => {
    if (!draft.unitId || !draft.periodLabel.trim() || !draft.periodStart || !draft.periodEnd || draft.periodEnd < draft.periodStart || !draft.lines.length) return false;
    const seen = new Set<string>();
    return draft.lines.every((line) => {
      const categoryReferenceId = line.categoryReferenceId;
      const amount = Number(line.allocatedAmount);
      if (!categoryReferenceId || !Number.isSafeInteger(amount) || amount <= 0 || seen.has(categoryReferenceId)) return false;
      const key = categoryReferenceId;
      seen.add(key);
      return true;
    });
  }, [draft]);

  const addLine = () => setDraft((current) => ({ ...current, lines: [...current.lines, { categoryReferenceId: "", allocatedAmount: "" }] }));
  const removeLine = (index: number) => setDraft((current) => ({ ...current, lines: current.lines.length === 1 ? current.lines : current.lines.filter((_, lineIndex) => lineIndex !== index) }));

  if (role !== "Admin" && role !== "SuperAdmin") {
    return <main className="mx-auto max-w-5xl rounded-xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/20 dark:text-amber-100">Anggaran hanya dapat dikelola Admin pesantren.</main>;
  }
  if (visibleTabs.length === 0) return <main className="mx-auto max-w-5xl rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">Akses ke Keuangan &amp; Anggaran belum diberikan kepada akun ini.</main>;

  return (
    <main className="mx-auto w-full max-w-7xl space-y-6 pb-12">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="mb-2 inline-flex rounded-lg bg-emerald-50 p-2.5 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300"><ClipboardList className="h-5 w-5" /></div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">Accounting</h1>
          <p className="mt-1 max-w-3xl text-sm text-slate-500">{effectiveView === "accounting"
            ? "Kelola bagan akun, jurnal, buku besar, dan laporan keuangan sesuai badan hukum serta periode."
            : "Susun RKAT per periode dan pantau realisasi dari pengeluaran yang disetujui serta tercatat di buku Keuangan."}</p>
        </div>
        {effectiveView !== "accounting" && <button type="button" className={OUTLINE} disabled={loading || saving} onClick={() => { setLoading(true); setError(""); refresh().catch((e: any) => setError(toERPUserMessage(e, "Data anggaran belum dapat dimuat."))).finally(() => setLoading(false)); }}>
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />Muat ulang
        </button>}
      </header>

      {budgetTabs.length > 0 && hasAccounting && <nav aria-label="Submodul Accounting" className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-900">
        <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Submodul</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" aria-pressed={effectiveView === "accounting"} onClick={() => openView("accounting")}
            className={`rounded-lg px-4 py-2 text-sm font-semibold ${effectiveView === "accounting" ? "bg-emerald-700 text-white" : "text-slate-700 hover:bg-slate-200 dark:text-slate-200 dark:hover:bg-slate-800"}`}>Akuntansi</button>
          <button type="button" aria-pressed={effectiveView !== "accounting"} onClick={() => openView(
            budgetTabs.some(tab => tab.id === lastBudgetView) ? lastBudgetView : budgetTabs[0].id)}
            className={`rounded-lg px-4 py-2 text-sm font-semibold ${effectiveView !== "accounting" ? "bg-emerald-700 text-white" : "text-slate-700 hover:bg-slate-200 dark:text-slate-200 dark:hover:bg-slate-800"}`}>Anggaran & Keuangan</button>
        </div>
      </nav>}
      <BudgetSectionNavigation view={effectiveView} items={budgetTabs} onChange={(id) => openView(id as BudgetTab)}>
      {effectiveView !== "accounting" && canManagePlans && <SupabaseModuleReferenceSettings domains={["finance_expense_category"]} />}
      {effectiveView === "accounting" && <AccountingWorkspace />}

      {error && <div role="alert" className="flex gap-2 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-200"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />{error}</div>}
      {notice && <div role="status" className="flex gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200"><Check className="mt-0.5 h-4 w-4 shrink-0" />{notice}</div>}

      {effectiveView === "budget" ? <>
      {snapshot.financeLocked === true && <div role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-100">Buku Keuangan sedang ditutup. Pengelolaan RKAT tidak memposting transaksi; pengeluaran tetap mengikuti kontrol buku Keuangan.</div>}

      <section aria-label="Ringkasan anggaran aktif" className="grid gap-3 sm:grid-cols-3">
        {[
          ...(canReadAllocations ? [{ label: "Alokasi rencana aktif", value: currency(totals.allocated), tone: "text-slate-900 dark:text-white" }] : []),
          ...(canReadActuals ? [{ label: "Realisasi tercatat", value: currency(totals.actual), tone: "text-blue-700 dark:text-blue-300" }] : []),
          ...(canReadAllocations && canReadActuals ? [{ label: "Sisa alokasi", value: currency(totals.remaining), tone: (totals.remaining ?? 0) < 0 ? "text-rose-700 dark:text-rose-300" : "text-emerald-700 dark:text-emerald-300" }] : []),
        ].map((item) => <article key={item.label} className="rounded-xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-slate-900"><p className="text-xs font-medium text-slate-500">{item.label}</p><p className={`mt-2 text-xl font-semibold tabular-nums ${item.tone}`}>{item.value}</p>{!activePlan && <p className="mt-1 text-xs text-slate-500">Buat rancangan periode untuk melihat ringkasan.</p>}</article>)}
      </section>

      {canManagePlans && <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-slate-900">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div><h2 className="font-semibold text-slate-900 dark:text-white">{editingId ? "Ubah rancangan" : "Buat rancangan RKAT"}</h2><p className="mt-1 text-xs text-slate-500">Setiap bagian dan kategori hanya dapat dicatat satu kali dalam satu rencana.</p></div>
          {editingId && <button type="button" className={OUTLINE} onClick={clearForm}><X className="h-4 w-4" />Batal ubah</button>}
        </div>
        <form onSubmit={(event) => { event.preventDefault(); void mutation("save_draft", draft, editingId); }} className="space-y-4">
          <label className="block max-w-xl text-sm font-medium text-slate-700 dark:text-slate-200">Unit pesantren<select required className={`${FIELD} mt-1.5`} value={draft.unitId} onChange={(event) => { setDraft({ ...draft, unitId: event.target.value }); setSelectedUnitId(event.target.value); }}><option value="">Pilih unit aktif</option>{activeUnits.map((unit) => <option key={unit.id} value={unit.id}>{unit.code} · {unit.name}</option>)}</select></label>
          <div className="grid gap-3 md:grid-cols-3">
            <label className="text-sm font-medium text-slate-700 dark:text-slate-200">Nama periode<input required maxLength={120} className={`${FIELD} mt-1.5`} placeholder="Tahun ajaran 2026/2027" value={draft.periodLabel} onChange={(event) => setDraft({ ...draft, periodLabel: event.target.value })} /></label>
            <label className="text-sm font-medium text-slate-700 dark:text-slate-200">Mulai<input required type="date" className={`${FIELD} mt-1.5`} value={draft.periodStart} onChange={(event) => setDraft({ ...draft, periodStart: event.target.value })} /></label>
            <label className="text-sm font-medium text-slate-700 dark:text-slate-200">Selesai<input required type="date" className={`${FIELD} mt-1.5`} value={draft.periodEnd} onChange={(event) => setDraft({ ...draft, periodEnd: event.target.value })} /></label>
          </div>
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-200">Catatan<textarea maxLength={2000} rows={2} className={`${FIELD} mt-1.5`} value={draft.notes} onChange={(event) => setDraft({ ...draft, notes: event.target.value })} /></label>
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2"><h3 className="text-sm font-semibold text-slate-900 dark:text-white">Alokasi per bagian dan kategori</h3><button type="button" className={OUTLINE} onClick={addLine} disabled={saving || draft.lines.length >= 500}><Plus className="h-4 w-4" />Tambah alokasi</button></div>
            {draft.lines.map((line, index) => <div key={index} className="grid gap-2 rounded-lg border border-slate-200 p-3 sm:grid-cols-[1fr_1fr_1fr_auto] sm:items-end dark:border-white/10">
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Bagian / unit<input readOnly value={selectedUnit?.name || "Pilih unit rencana"} className={`${FIELD} mt-1`} /><span className="mt-1 block text-[11px] font-normal">Bagian mengikuti unit yang dipilih untuk rencana ini.</span></label>
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Kategori<select required className={`${FIELD} mt-1`} value={line.categoryReferenceId} onChange={(event) => setDraft((current) => ({ ...current, lines: current.lines.map((item, row) => row === index ? { ...item, categoryReferenceId: event.target.value } : item) }))}><option value="">Pilih kategori pengeluaran</option>{snapshot.budgetCategories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select>{!snapshot.budgetCategories.length && <span className="mt-1 block text-[11px] font-normal text-amber-700">Buka Pengaturan kategori modul Keuangan untuk menambahkan kategori.</span>}</label>
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Alokasi (Rp)<input required type="number" min="1" max="999999999999" step="1" className={`${FIELD} mt-1`} placeholder="500000" value={line.allocatedAmount} onChange={(event) => setDraft((current) => ({ ...current, lines: current.lines.map((item, row) => row === index ? { ...item, allocatedAmount: event.target.value } : item) }))} /></label>
              <button type="button" className="inline-flex h-10 items-center justify-center rounded-lg border border-slate-300 px-3 text-slate-500 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-40 dark:border-slate-700" aria-label={`Hapus alokasi ${index + 1}`} disabled={saving || draft.lines.length <= 1} onClick={() => removeLine(index)}><X className="h-4 w-4" /></button>
            </div>)}
          </div>
          <div className="flex justify-end"><button type="submit" className={PRIMARY} disabled={saving || !formValid}><Save className="h-4 w-4" />{saving ? "Menyimpan…" : "Simpan rancangan"}</button></div>
        </form>
      </section>}

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-white/10 dark:bg-slate-900">
        <div className="flex flex-col gap-3 border-b border-slate-200 px-5 py-4 sm:flex-row sm:items-end sm:justify-between dark:border-white/10"><div><h2 className="font-semibold text-slate-900 dark:text-white">Rencana anggaran per unit</h2><p className="mt-1 text-xs text-slate-500">Realisasi hanya menghitung pengeluaran dan posting buku Keuangan dari unit serta periode yang sama.</p></div><label className="text-sm font-medium text-slate-700 dark:text-slate-200">Tampilkan unit<select className={`${FIELD} mt-1 min-w-64`} value={selectedUnitId} onChange={(event) => { setSelectedUnitId(event.target.value); if (!editingId) setDraft((current) => ({ ...current, unitId: event.target.value })); }}>{snapshot.units.map((unit) => <option key={unit.id} value={unit.id}>{unit.code} · {unit.name}{unit.status === "inactive" ? " (nonaktif)" : ""}</option>)}</select></label><span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600 dark:bg-white/5 dark:text-slate-300">{unitPlans.length} rencana</span></div>
        {canMapLegacyUnit && unmappedPlans.length > 0 && <div className="border-b border-amber-200 bg-amber-50 p-5 dark:border-amber-900 dark:bg-amber-950/20"><h3 className="font-semibold text-amber-950 dark:text-amber-100">Rencana lama perlu dipetakan ke unit</h3><p className="mt-1 text-sm text-amber-900 dark:text-amber-200">Rencana ini tidak dihitung pada ringkasan unit sampai Admin memilih unit yang benar. Pemetaan dicatat dan tidak dilakukan otomatis.</p><ul className="mt-3 space-y-2">{unmappedPlans.map((plan) => <li key={plan.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-200 bg-white/70 px-3 py-2 dark:border-amber-900 dark:bg-black/10"><span className="min-w-56 flex-1 text-sm font-medium text-slate-800 dark:text-slate-100">{plan.periodLabel} · {dateLabel(plan.periodStart)} – {dateLabel(plan.periodEnd)} · {statusLabel(plan.status)}</span><label className="text-xs font-medium text-slate-600 dark:text-slate-300">Unit yang benar<select className={`${FIELD} mt-1 min-w-64`} value={mappingUnitSelections[plan.id] || ""} onChange={(event) => setMappingUnitSelections((current) => ({ ...current, [plan.id]: event.target.value }))}><option value="">Pilih unit</option>{snapshot.units.map((unit) => <option key={unit.id} value={unit.id}>{unit.code} · {unit.name}{unit.status === "inactive" ? " (nonaktif)" : ""}</option>)}</select></label><button type="button" className={OUTLINE} disabled={saving || !mappingUnitSelections[plan.id]} onClick={() => { const unitId = mappingUnitSelections[plan.id]; if (!unitId || !window.confirm(`Petakan rencana ${plan.periodLabel} ke unit yang dipilih? Perubahan ini akan dicatat sebagai tindakan Admin.`)) return; setSelectedUnitId(unitId); void mutation("map_legacy_unit", { unitId }, plan.id); }}>Terapkan pemetaan</button></li>)}</ul></div>}
        {loading ? <div role="status" className="flex items-center justify-center gap-2 p-10 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" />Memuat rencana anggaran…</div> : unitPlans.length === 0 ? <div className="p-10 text-center"><ClipboardList className="mx-auto h-8 w-8 text-slate-300 dark:text-slate-600" /><p className="mt-3 font-medium text-slate-700 dark:text-slate-200">Belum ada rencana anggaran untuk unit ini</p><p className="mt-1 text-sm text-slate-500">{selectedUnit ? `${selectedUnit.name} dapat mulai dengan membuat rencana sendiri.` : "Pilih atau buat unit aktif sebelum menambahkan RKAT."}</p></div> : <div className="divide-y divide-slate-100 dark:divide-white/5">{unitPlans.map((plan) => {
          const allocated = plan.lines.reduce((sum, line) => sum + Number(line.allocatedAmount || 0), 0);
          const actual = plan.lines.reduce((sum, line) => sum + Number(line.actualAmount ?? 0), 0);
          const statusColor = plan.status === "approved" ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-400/10 dark:text-emerald-200" : plan.status === "closed" ? "bg-slate-100 text-slate-700 dark:bg-white/10 dark:text-slate-300" : "bg-amber-50 text-amber-800 dark:bg-amber-400/10 dark:text-amber-200";
          return <article key={plan.id} className="space-y-4 p-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between"><div><div className="flex flex-wrap items-center gap-2"><h3 className="font-semibold text-slate-900 dark:text-white">{plan.periodLabel}</h3><span className={`rounded-full px-2.5 py-1 text-xs font-medium ${statusColor}`}>{statusLabel(plan.status)}</span>{plan.unitCode && <span className="rounded-full bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-800 dark:bg-blue-400/10 dark:text-blue-200">{plan.unitCode} · {plan.unitName}</span>}</div><p className="mt-1 text-xs text-slate-500">{dateLabel(plan.periodStart)} – {dateLabel(plan.periodEnd)} · {plan.lines.length} alokasi</p>{plan.notes && <p className="mt-2 max-w-3xl whitespace-pre-wrap text-sm text-slate-600 dark:text-slate-300">{plan.notes}</p>}</div>
              <div className="flex flex-wrap gap-2">{plan.status === "draft" && <>{canManagePlans && <button type="button" className={OUTLINE} disabled={saving} onClick={() => startEditing(plan)}>Ubah</button>}{canApprovePlans && <button type="button" className={PRIMARY} disabled={saving || plan.lines.length === 0} onClick={() => void mutation("approve", null, plan.id)}><Check className="h-4 w-4" />Setujui</button>}</>}{plan.status === "approved" && canClosePlans && <button type="button" className={OUTLINE} disabled={saving} onClick={() => { if (window.confirm(`Tutup rencana ${plan.periodLabel}? Rencana tertutup tidak dapat diubah.`)) void mutation("close", null, plan.id); }}><Archive className="h-4 w-4" />Tutup rencana</button>}</div>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">{canReadAllocations && <Metric label="Total alokasi" value={currency(allocated)} />}{canReadActuals && <Metric label="Realisasi" value={currency(actual)} />}{canReadAllocations && canReadActuals && <Metric label="Sisa" value={currency(subtractAmounts(allocated, actual))} />}</div>
            {plan.lines.length > 0 && (canReadAllocations || canReadActuals) && <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-white/10"><table className="min-w-full text-left text-sm"><thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500 dark:bg-white/5"><tr><th className="px-3 py-2.5 font-semibold">Bagian</th><th className="px-3 py-2.5 font-semibold">Kategori</th>{canReadAllocations && <th className="px-3 py-2.5 text-right font-semibold">Alokasi</th>}{canReadActuals && <th className="px-3 py-2.5 text-right font-semibold">Realisasi</th>}{canReadAllocations && canReadActuals && <th className="px-3 py-2.5 text-right font-semibold">Sisa</th>}</tr></thead><tbody className="divide-y divide-slate-100 dark:divide-white/5">{plan.lines.map((line) => { const remaining = subtractAmounts(line.allocatedAmount, line.actualAmount); return <tr key={line.id}><td className="px-3 py-2.5 text-slate-700 dark:text-slate-200">{line.department}</td><td className="px-3 py-2.5 text-slate-700 dark:text-slate-200">{line.category}</td>{canReadAllocations && <td className="px-3 py-2.5 text-right tabular-nums">{currency(line.allocatedAmount)}</td>}{canReadActuals && <td className="px-3 py-2.5 text-right tabular-nums">{currency(line.actualAmount)}</td>}{canReadAllocations && canReadActuals && <td className={`px-3 py-2.5 text-right tabular-nums ${remaining != null && remaining < 0 ? "font-semibold text-rose-700 dark:text-rose-300" : "text-slate-700 dark:text-slate-200"}`}>{currency(remaining)}</td>}</tr>; })}</tbody></table></div>}
            {plan.status !== "draft" && <p className="text-xs text-slate-500">{plan.approvedAt ? `Disetujui ${dateLabel(plan.approvedAt)}.` : ""}{plan.closedAt ? ` Ditutup ${dateLabel(plan.closedAt)}.` : ""} Rencana yang disetujui tidak dapat diubah.</p>}
          </article>;
        })}</div>}
      </section>
      </> : effectiveView === "approvals" ? <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-slate-900">
        <div><h2 className="font-semibold text-slate-900 dark:text-white">Antrian persetujuan RKAT</h2><p className="mt-1 text-sm text-slate-500">Rancangan yang masih berstatus draf dapat disetujui di sini. Alur multi-tahap terpisah belum tersedia.</p></div>
        {loading ? <div role="status" className="flex items-center justify-center gap-2 p-10 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" />Memuat antrian…</div>
          : snapshot.plans.filter((plan) => plan.status === "draft").length === 0 ? <p className="rounded-lg border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500 dark:border-white/15">Tidak ada rancangan yang menunggu persetujuan.</p>
          : <ul className="divide-y divide-slate-100 dark:divide-white/5">{snapshot.plans.filter((plan) => plan.status === "draft").map((plan) => {
            const allocated = plan.lines.reduce((sum, line) => sum + Number(line.allocatedAmount || 0), 0);
            return <li key={plan.id} className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between"><div><p className="font-medium text-slate-900 dark:text-white">{plan.periodLabel}</p><p className="mt-1 text-xs text-slate-500">{plan.unitCode ? `${plan.unitCode} · ${plan.unitName}` : "Unit belum dipetakan"} · {dateLabel(plan.periodStart)} – {dateLabel(plan.periodEnd)}{canReadAllocations ? ` · ${currency(allocated)}` : ""}</p></div>{canApprovePlans && <button type="button" className={PRIMARY} disabled={saving || plan.lines.length === 0 || plan.needsUnitMapping} onClick={() => void mutation("approve", null, plan.id)}><Check className="h-4 w-4" />Setujui</button>}</li>;
          })}</ul>}
      </section> : effectiveView === "expenses" ? <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-slate-900">
        <div><h2 className="font-semibold text-slate-900 dark:text-white">Realisasi terhadap anggaran</h2><p className="mt-1 text-sm text-slate-500">Realisasi diambil dari pengeluaran yang sudah disetujui dan tercatat pada buku Keuangan untuk unit serta periode yang sama. Catat pengeluaran baru di modul Keuangan.</p></div>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="grid gap-1 text-sm">Unit<select className={FIELD} value={selectedUnitId} onChange={e => { setSelectedUnitId(e.target.value); setSelectedRealizationPlanId(""); }}>
            {snapshot.units.map(u => <option key={u.id} value={u.id}>{u.code} · {u.name}</option>)}
          </select></label>
          <label className="grid gap-1 text-sm">Rencana<select className={FIELD} value={activePlan?.id || ""} onChange={e => setSelectedRealizationPlanId(e.target.value)}>
            {!activePlan && <option value="">Belum ada rencana</option>}
            {unitPlans.filter(p => p.status !== "closed").map(p => <option key={p.id} value={p.id}>{p.periodLabel} · {statusLabel(p.status)}</option>)}
          </select></label>
        </div>
        {activePlan?.lines.length ? can("erp.action.export-budget-realization") && canReadAllocations && canReadActuals && <div className="flex flex-wrap gap-2">
          <button type="button" className={OUTLINE} onClick={() => void exportRealization("pdf")}>Unduh PDF</button>
          <button type="button" className={OUTLINE} onClick={() => void exportRealization("xlsx")}>Unduh Excel</button>
        </div> : null}
        <div className="grid gap-3 sm:grid-cols-3">{canReadAllocations && <Metric label="Alokasi aktif" value={currency(totals.allocated)} />}{canReadActuals && <Metric label="Realisasi" value={currency(totals.actual)} />}{canReadAllocations && canReadActuals && <Metric label="Sisa" value={currency(totals.remaining)} />}</div>
        {!activePlan ? <p className="rounded-lg border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500 dark:border-white/15">Belum ada rencana aktif untuk unit terpilih.</p>
          : activePlan.lines.length === 0 ? <p className="text-sm text-slate-500">Rencana aktif belum memiliki baris alokasi.</p>
          : (canReadAllocations || canReadActuals) && <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-white/10"><table className="min-w-full text-left text-sm"><thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500 dark:bg-white/5"><tr><th className="px-3 py-2.5">Bagian</th><th className="px-3 py-2.5">Kategori</th>{canReadAllocations && <th className="px-3 py-2.5 text-right">Alokasi</th>}{canReadActuals && <th className="px-3 py-2.5 text-right">Realisasi</th>}{canReadAllocations && canReadActuals && <th className="px-3 py-2.5 text-right">Sisa</th>}</tr></thead><tbody className="divide-y divide-slate-100 dark:divide-white/5">{activePlan.lines.map((line) => { const remaining = subtractAmounts(line.allocatedAmount, line.actualAmount); return <tr key={line.id}><td className="px-3 py-2.5">{line.department}</td><td className="px-3 py-2.5">{line.category}</td>{canReadAllocations && <td className="px-3 py-2.5 text-right tabular-nums">{currency(line.allocatedAmount)}</td>}{canReadActuals && <td className="px-3 py-2.5 text-right tabular-nums">{currency(line.actualAmount)}</td>}{canReadAllocations && canReadActuals && <td className={`px-3 py-2.5 text-right tabular-nums ${remaining != null && remaining < 0 ? "font-semibold text-rose-700" : ""}`}>{currency(remaining)}</td>}</tr>; })}</tbody></table></div>}
      </section> : effectiveView === "forecast" ? <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-slate-900">
        <div><h2 className="font-semibold text-slate-900 dark:text-white">Proyeksi sisa alokasi</h2><p className="mt-1 text-sm text-slate-500">Dihitung dari rencana aktif dan realisasi tercatat. Model tren multi-tahun belum tersedia.</p></div>
        <div className="grid gap-3 sm:grid-cols-3">{canReadAllocations && <Metric label="Alokasi aktif" value={currency(totals.allocated)} />}{canReadActuals && <Metric label="Realisasi" value={currency(totals.actual)} />}{canReadAllocations && canReadActuals && <Metric label="Proyeksi sisa" value={currency(totals.remaining)} />}</div>
        {snapshot.plans.filter((plan) => plan.status !== "closed").length === 0 ? <p className="rounded-lg border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500 dark:border-white/15">Belum ada rencana aktif untuk diproyeksikan.</p>
          : <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-white/10"><table className="min-w-full text-left text-sm"><thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500 dark:bg-white/5"><tr><th className="px-3 py-2.5">Periode</th><th className="px-3 py-2.5">Unit</th><th className="px-3 py-2.5">Status</th>{canReadAllocations && <th className="px-3 py-2.5 text-right">Alokasi</th>}{canReadActuals && <th className="px-3 py-2.5 text-right">Realisasi</th>}{canReadAllocations && canReadActuals && <th className="px-3 py-2.5 text-right">Sisa</th>}</tr></thead><tbody className="divide-y divide-slate-100 dark:divide-white/5">{snapshot.plans.filter((plan) => plan.status !== "closed").map((plan) => {
            const allocated = sumAmounts(plan.lines, (line) => line.allocatedAmount, canReadAllocations);
            const actual = sumAmounts(plan.lines, (line) => line.actualAmount, canReadActuals);
            const remaining = subtractAmounts(allocated, actual);
            return <tr key={plan.id}><td className="px-3 py-2.5 font-medium">{plan.periodLabel}</td><td className="px-3 py-2.5">{plan.unitCode ? `${plan.unitCode} · ${plan.unitName}` : "Belum dipetakan"}</td><td className="px-3 py-2.5">{statusLabel(plan.status)}</td>{canReadAllocations && <td className="px-3 py-2.5 text-right tabular-nums">{currency(allocated)}</td>}{canReadActuals && <td className="px-3 py-2.5 text-right tabular-nums">{currency(actual)}</td>}{canReadAllocations && canReadActuals && <td className={`px-3 py-2.5 text-right tabular-nums ${remaining != null && remaining < 0 ? "text-rose-700" : ""}`}>{currency(remaining)}</td>}</tr>;
          })}</tbody></table></div>}
      </section> : effectiveView === "books" ? <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-slate-900">
        <div><h2 className="font-semibold text-slate-900 dark:text-white">Buku Keuangan pesantren</h2><p className="mt-1 text-sm text-slate-500">Entri berasal dari modul Keuangan. Buku besar akuntansi tersedia pada tab Akuntansi.</p></div>
        {financeBooksError && <div role="alert" className="flex gap-2 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />{financeBooksError}</div>}
        {financeBooksLoading ? <div role="status" className="flex items-center justify-center gap-2 p-10 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" />Memuat buku besar…</div>
          : financeBooks.ledger.length === 0 ? <p className="rounded-lg border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500 dark:border-white/15">Belum ada posting buku besar.</p>
          : <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-white/10"><table className="min-w-full text-left text-sm"><thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500 dark:bg-white/5"><tr><th className="px-3 py-2.5">Tanggal</th><th className="px-3 py-2.5">Unit</th><th className="px-3 py-2.5">Jenis</th><th className="px-3 py-2.5">Uraian</th>{canReadFinanceAmounts && <th className="px-3 py-2.5 text-right">Nominal</th>}</tr></thead><tbody className="divide-y divide-slate-100 dark:divide-white/5">{financeBooks.ledger.slice(0, 80).map((row) => <tr key={row.id}><td className="px-3 py-2.5">{dateLabel(String(row.date).slice(0, 10))}</td><td className="px-3 py-2.5">{row.unitName || "Belum dipetakan"}</td><td className="px-3 py-2.5">{row.type === "income" ? "Penerimaan" : row.type === "expense" ? "Pengeluaran" : row.type}</td><td className="px-3 py-2.5">{row.description}</td>{canReadFinanceAmounts && <td className="px-3 py-2.5 text-right tabular-nums">{currency(row.amount)}</td>}</tr>)}</tbody></table></div>}
      </section> : effectiveView === "statements" ? <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-slate-900">
        <div><h2 className="font-semibold text-slate-900 dark:text-white">Ringkasan laporan operasional</h2><p className="mt-1 text-sm text-slate-500">Bukan laporan akuntansi formal. Angka diambil dari tagihan terbayar dan pengeluaran disetujui pada Keuangan.</p></div>
        {financeBooksError && <div role="alert" className="flex gap-2 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />{financeBooksError}</div>}
        {financeBooksLoading ? <div role="status" className="flex items-center justify-center gap-2 p-10 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" />Memuat ringkasan…</div>
          : (() => {
            const income = sumAmounts(financeBooks.bills, (bill) => bill.paidAmount, canReadFinanceAmounts);
            const expense = sumAmounts(financeBooks.expenses.filter((item) => item.status === "approved"), (item) => item.amount, canReadFinanceAmounts);
            const difference = subtractAmounts(income, expense);
            return <>
              <div className="grid gap-3 sm:grid-cols-3">{canReadFinanceAmounts && <><Metric label="Penerimaan terbayar" value={currency(income)} /><Metric label="Pengeluaran disetujui" value={currency(expense)} /><Metric label="Selisih operasional" value={currency(difference)} /></>}</div>
              <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-white/10"><table className="min-w-full text-left text-sm"><thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500 dark:bg-white/5"><tr><th className="px-3 py-2.5">Unit</th>{canReadFinanceAmounts && <><th className="px-3 py-2.5 text-right">Penerimaan</th><th className="px-3 py-2.5 text-right">Pengeluaran</th><th className="px-3 py-2.5 text-right">Selisih</th></>}</tr></thead><tbody className="divide-y divide-slate-100 dark:divide-white/5">{snapshot.units.map((unit) => {
                const unitBills = financeBooks.bills.filter((bill) => bill.unitId === unit.id);
                const unitExpenses = financeBooks.expenses.filter((item) => item.unitId === unit.id && item.status === "approved");
                const unitIncome = sumAmounts(unitBills, (bill) => bill.paidAmount, canReadFinanceAmounts);
                const unitExpense = sumAmounts(unitExpenses, (item) => item.amount, canReadFinanceAmounts);
                const unitDifference = subtractAmounts(unitIncome, unitExpense);
                return <tr key={unit.id}><td className="px-3 py-2.5 font-medium">{unit.code} · {unit.name}</td>{canReadFinanceAmounts && <><td className="px-3 py-2.5 text-right tabular-nums">{currency(unitIncome)}</td><td className="px-3 py-2.5 text-right tabular-nums">{currency(unitExpense)}</td><td className="px-3 py-2.5 text-right tabular-nums">{currency(unitDifference)}</td></>}</tr>;
              })}</tbody></table></div>
            </>;
          })()}
      </section> : effectiveView === "cashflow" ? <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-slate-900">
        <div><h2 className="font-semibold text-slate-900 dark:text-white">Arus kas tercatat · 12 bulan</h2><p className="mt-1 text-sm text-slate-500">Berdasarkan pencatatan Keuangan pesantren. Setoran dompet santri ditampilkan sebagai dana titipan; penggunaannya tidak dihitung lagi sebagai pengeluaran kas. Ringkasan ini tidak menggantikan laporan akuntansi lengkap.</p></div>
        {financeBooksError && <div role="alert" className="flex gap-2 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />{financeBooksError}</div>}
        {financeBooksLoading ? <div role="status" className="flex items-center justify-center gap-2 p-10 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" />Memuat arus kas…</div>
          : !can("erp.field.finance-ledger") ? <p className="rounded-lg border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500 dark:border-white/15">Izin membaca posting buku Keuangan belum diberikan.</p>
          : !canReadFinanceAmounts ? <p className="rounded-lg border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500 dark:border-white/15">Izin melihat nominal arus kas belum diberikan.</p>
          : (() => {
            const months = summarizeFinanceCashflow(financeBooks.ledger);
            const totals = months.reduce((sum, month) => ({
              income: sum.income + month.income,
              custodialInflows: sum.custodialInflows + month.custodialInflows,
              expenses: sum.expenses + month.expenses,
              custodialReleases: sum.custodialReleases + month.custodialReleases,
              netCashflow: sum.netCashflow + month.netCashflow,
            }), { income: 0, custodialInflows: 0, expenses: 0, custodialReleases: 0, netCashflow: 0 });
            return months.every((month) => month.entryCount === 0)
              ? <p className="rounded-lg border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500 dark:border-white/15">Belum ada posting buku Keuangan dalam 12 bulan terakhir.</p>
              : <>
                {can("erp.action.export-cashflow") && !financeBooksError && <div className="flex flex-wrap gap-2">
                  <button type="button" className={OUTLINE} onClick={() => void exportCashflow("pdf")}>Unduh PDF</button>
                  <button type="button" className={OUTLINE} onClick={() => void exportCashflow("xlsx")}>Unduh Excel</button>
                </div>}
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
                  <Metric label="Penerimaan operasional" value={currency(totals.income)} />
                  <Metric label="Dana titipan masuk" value={currency(totals.custodialInflows)} />
                  <Metric label="Pengeluaran kas" value={currency(totals.expenses)} />
                  <Metric label="Arus kas bersih" value={currency(totals.netCashflow)} />
                  <Metric label="Pelepasan dana titipan" value={currency(totals.custodialReleases)} />
                </div>
                <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-white/10"><table className="min-w-full text-left text-sm"><thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500 dark:bg-white/5"><tr><th className="px-3 py-2.5">Bulan</th><th className="px-3 py-2.5 text-right">Penerimaan</th><th className="px-3 py-2.5 text-right">Dana titipan masuk</th><th className="px-3 py-2.5 text-right">Pengeluaran</th><th className="px-3 py-2.5 text-right">Arus kas bersih</th><th className="px-3 py-2.5 text-right">Pelepasan titipan</th></tr></thead><tbody className="divide-y divide-slate-100 dark:divide-white/5">{months.map((month) => <tr key={month.key}><td className="px-3 py-2.5 font-medium capitalize">{month.label}</td><td className="px-3 py-2.5 text-right tabular-nums">{currency(month.income)}</td><td className="px-3 py-2.5 text-right tabular-nums">{currency(month.custodialInflows)}</td><td className="px-3 py-2.5 text-right tabular-nums">{currency(month.expenses)}</td><td className={`px-3 py-2.5 text-right tabular-nums ${month.netCashflow < 0 ? "font-semibold text-rose-700 dark:text-rose-300" : ""}`}>{currency(month.netCashflow)}</td><td className="px-3 py-2.5 text-right tabular-nums">{currency(month.custodialReleases)}</td></tr>)}</tbody></table></div>
              </>;
          })()}
      </section> : null}
      </BudgetSectionNavigation>
    </main>
  );
}

function BudgetSectionNavigation({ view, items, onChange, children }: {
  view: BudgetTab; items: readonly ERPSectionItem[]; onChange: (id: string) => void; children: React.ReactNode;
}) {
  if (view === "accounting") return <>{children}</>;
  return <ERPSectionNavigation label="Bagian Anggaran & Keuangan" items={groupERPSections(items, {
    "Perencanaan": ["budget", "forecast"], "Pengendalian": ["expenses", "approvals"],
    "Buku & Laporan": ["books", "statements", "cashflow"],
  })} value={view} onChange={onChange}>
    {children}
  </ERPSectionNavigation>;
}

function Metric({ label, value }: { label: string; value: string }) {
  return <div className="rounded-lg bg-slate-50 px-3 py-2.5 dark:bg-white/5"><p className="text-[11px] font-medium text-slate-500">{label}</p><p className="mt-1 text-sm font-semibold tabular-nums text-slate-900 dark:text-white">{value}</p></div>;
}
