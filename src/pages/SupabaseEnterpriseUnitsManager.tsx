import { ERPSectionNavigation, groupERPSections } from "../components/ERPSectionNavigation";
import { toERPUserMessage } from "../utils/userMessages";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { AlertCircle, Building2, Check, CircleOff, Loader2, Pencil, Plus, RefreshCw, Search, X } from "lucide-react";
import { getAccessToken } from "../authSession";
import { useAuth } from "../contexts/AuthContext";
import { isModuleAccessible, isRolePermissionAllowed, type UserRole } from "../rbac";
import { pendingMutationIds } from "../utils/pendingMutationId";
import { ERPFeatureStatus } from "../components/ERPDesignSystem";

type UnitType = "pesantren" | "sekolah" | "klinik" | "usaha" | "yayasan" | "lainnya";
type UnitStatus = "active" | "inactive";
type Unit = {
  id: string;
  code: string;
  name: string;
  unitType: UnitType;
  location: string;
  status: UnitStatus;
  createdAt: string;
  updatedAt: string;
};
type UnitEvent = {
  id: string;
  action: "create" | "update" | "set_status";
  after: Record<string, unknown>;
  createdAt: string;
};
type Snapshot = { units: Unit[]; events: UnitEvent[]; summary?: { totalUnits: number; activeUnits: number; auditEvents: number | null } | null };
type UnmappedCandidate = { id: string; name: string; registrationId: string; stage: string | null; createdAt: string | null; hasLinkedStudent: boolean };
type UnmappedStudent = { id: string; name: string; nis: string; grade: string | null };
type UnmappedSnapshot = { candidates: UnmappedCandidate[]; candidateCount: number; students: UnmappedStudent[]; studentCount: number; limit: number; offset: number };
type UnmappedExpense = { id: string; category: string; description: string; department: string; amount: number | null; date: string; status: string; requesterName: string; hasLedgerEntry: boolean };
type UnmappedFinanceSnapshot = { expenses: UnmappedExpense[]; expenseCount: number; limit: number; offset: number };
type FinanceBill = { id: string; santriName: string; type: string; period: string; amount: number | null; paidAmount: number | null; status: string; date: string; unitId?: string | null; unitName?: string };
type FinanceExpense = { id: string; description: string; category: string; amount: number | null; date: string; status: string; unitId: string | null; unitName: string; department: string };
type FinanceLedger = { id: string; type: string; description: string; amount: number | null; date: string; unitId?: string | null; unitName?: string | null };
type FinanceLinkSnapshot = { bills: FinanceBill[]; expenses: FinanceExpense[]; ledger: FinanceLedger[] };
type Draft = { code: string; name: string; unitType: UnitType; location: string };
type PendingUnitAssignment =
  | { kind: "master-data"; entityType: "candidate" | "student"; entityId: string; unitId: string; recordName: string; unitName: string; linkedStudent: boolean }
  | { kind: "finance-expense"; expenseId: string; unitId: string; description: string; amount: number; unitName: string };
type EnterpriseTab = "dashboard" | "registry" | "transfers" | "billing" | "analytics";
const EMPTY_FINANCE_LINK: FinanceLinkSnapshot = { bills: [], expenses: [], ledger: [] };

const ENTERPRISE_TABS: Array<{ id: EnterpriseTab; label: string }> = [
  { id: "dashboard", label: "Ringkasan Gabungan" },
  { id: "registry", label: "Registri Unit" },
  { id: "transfers", label: "Transfer Antar-Unit" },
  { id: "billing", label: "Tagihan Antar-Unit" },
  { id: "analytics", label: "Analitik Keuangan" },
];

const EMPTY: Snapshot = { units: [], events: [], summary: null };
const EMPTY_UNMAPPED: UnmappedSnapshot = { candidates: [], candidateCount: 0, students: [], studentCount: 0, limit: 100, offset: 0 };
const EMPTY_UNMAPPED_FINANCE: UnmappedFinanceSnapshot = { expenses: [], expenseCount: 0, limit: 100, offset: 0 };
const EMPTY_DRAFT: Draft = { code: "", name: "", unitType: "pesantren", location: "" };
const FIELD = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100";
const PRIMARY = "inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-700 px-3 py-2 text-sm font-semibold text-white transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50";
const OUTLINE = "inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-white/5";

const UNIT_TYPES: Array<{ value: UnitType; label: string }> = [
  { value: "pesantren", label: "Pesantren" }, { value: "sekolah", label: "Sekolah" },
  { value: "klinik", label: "Klinik" }, { value: "usaha", label: "Unit usaha" },
  { value: "yayasan", label: "Yayasan" }, { value: "lainnya", label: "Lainnya" },
];

function formatDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? "—" : new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short" }).format(date);
}

async function requestUnits(path: string, init: RequestInit = {}) {
  const token = await getAccessToken();
  if (!token) throw new Error("Sesi Anda telah berakhir. Silakan masuk kembali.");
  const headers = new Headers(init.headers || {});
  headers.set("Authorization", "Bearer " + token);
  headers.set("Accept", "application/json");
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  const response = await fetch(path, { ...init, headers, cache: "no-store" });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || "Layanan Manajemen Multi-Unit belum dapat diproses.");
  return body;
}

function typeLabel(value: UnitType) {
  return UNIT_TYPES.find((item) => item.value === value)?.label || "Lainnya";
}

function actionLabel(value: UnitEvent["action"]) {
  return value === "create" ? "Unit dibuat" : value === "update" ? "Data unit diperbarui" : "Status unit diubah";
}

function currencyIdr(value: number | null | undefined) {
  if (value == null) return "Tidak ditampilkan";
  return new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(Number(value || 0));
}

export function SupabaseEnterpriseUnitsManager() {
  const { user } = useAuth();
  const can = (id: string) => Boolean(user?.role && isRolePermissionAllowed(user.role as UserRole, id, user.modulePermissions));
  const visibleTabs = useMemo(() => ENTERPRISE_TABS.filter((tab) => can(`enterprise.tab.${tab.id}`)), [user?.role, user?.modulePermissions]);
  const [snapshot, setSnapshot] = useState<Snapshot>(EMPTY);
  const [unmapped, setUnmapped] = useState<UnmappedSnapshot>(EMPTY_UNMAPPED);
  const [unmappedFinance, setUnmappedFinance] = useState<UnmappedFinanceSnapshot>(EMPTY_UNMAPPED_FINANCE);
  const [loading, setLoading] = useState(true);
  const [mappingLoading, setMappingLoading] = useState(true);
  const [backendReady, setBackendReady] = useState(false);
  const [mappingReady, setMappingReady] = useState(false);
  const [financeMappingLoading, setFinanceMappingLoading] = useState(true);
  const [financeMappingReady, setFinanceMappingReady] = useState(false);
  const [saving, setSaving] = useState(false);
  const [mappingRequest, setMappingRequest] = useState("");
  const [mappingSelections, setMappingSelections] = useState<Record<string, string>>({});
  const [pendingUnitAssignment, setPendingUnitAssignment] = useState<PendingUnitAssignment | null>(null);
  const [error, setError] = useState("");
  const [mappingError, setMappingError] = useState("");
  const [financeMappingError, setFinanceMappingError] = useState("");
  const [notice, setNotice] = useState("");
  const [query, setQuery] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const [activeTab, setActiveTab] = useState<EnterpriseTab>("dashboard");
  const effectiveTab = visibleTabs.some((tab) => tab.id === activeTab) ? activeTab : visibleTabs[0]?.id || "dashboard";
  const [financeLink, setFinanceLink] = useState<FinanceLinkSnapshot>(EMPTY_FINANCE_LINK);
  const [financeLinkLoading, setFinanceLinkLoading] = useState(false);
  const [financeLinkError, setFinanceLinkError] = useState("");
  const canReadMasterDataRecords = Boolean(user?.role && isModuleAccessible(user.role as UserRole, "master-data", user.modulePermissions))
    && can("enterprise.field.master-data-records");
  const canMapMasterData = Boolean(user?.role && isModuleAccessible(user.role as UserRole, "master-data", user.modulePermissions))
    && can("enterprise.action.map-master-data");
  const canReadFinanceMappingRecords = Boolean(user?.role && isModuleAccessible(user.role as UserRole, "finance", user.modulePermissions))
    && can("enterprise.field.finance-mapping-records");
  const canMapFinanceRecords = Boolean(user?.role && isModuleAccessible(user.role as UserRole, "finance", user.modulePermissions))
    && can("enterprise.action.map-finance-records");
  const canReadFinanceForTab = effectiveTab === "transfers"
    ? can("enterprise.field.finance-ledger") || can("enterprise.field.finance-expenses")
    : effectiveTab === "billing"
      ? can("enterprise.field.finance-bills")
      : effectiveTab === "analytics"
        ? can("enterprise.field.finance-bills") || can("enterprise.field.finance-expenses")
        : false;
  const canManageUnits = can("enterprise.action.manage-units");

  const refresh = useCallback(async () => {
    try {
      const result = await requestUnits(`/api/enterprise/units/snapshot?view=${effectiveTab}`);
      setSnapshot({ units: Array.isArray(result.units) ? result.units : [], events: Array.isArray(result.events) ? result.events : [], summary: result.summary || null });
      setBackendReady(true);
    } catch (error) {
      setBackendReady(false);
      throw error;
    }
  }, [effectiveTab]);

  const refreshUnmapped = useCallback(async (offset = 0) => {
    setMappingLoading(true);
    setMappingError("");
    try {
      const result = await requestUnits(`/api/enterprise/master-data/unit-assignment/unmapped?offset=${offset}`);
      setUnmapped({
        candidates: Array.isArray(result.candidates) ? result.candidates : [],
        candidateCount: Number(result.candidateCount || 0),
        students: Array.isArray(result.students) ? result.students : [],
        studentCount: Number(result.studentCount || 0),
        limit: Number(result.limit || 100),
        offset: Number(result.offset || 0),
      });
      setMappingReady(true);
    } catch (loadError: unknown) {
      setMappingReady(false);
      setMappingError(toERPUserMessage(loadError, "Daftar data yang belum memiliki unit tidak dapat dimuat."));
    } finally { setMappingLoading(false); }
  }, []);

  const refreshUnmappedFinance = useCallback(async (offset = 0) => {
    setFinanceMappingLoading(true);
    setFinanceMappingError("");
    try {
      const result = await requestUnits(`/api/enterprise/finance/unit-assignment/unmapped?offset=${offset}`);
      setUnmappedFinance({
        expenses: Array.isArray(result.expenses) ? result.expenses : [],
        expenseCount: Number(result.expenseCount || 0),
        limit: Number(result.limit || 100),
        offset: Number(result.offset || 0),
      });
      setFinanceMappingReady(true);
    } catch (loadError: unknown) {
      setFinanceMappingReady(false);
      setFinanceMappingError(toERPUserMessage(loadError, "Daftar pengeluaran tanpa unit tidak dapat dimuat."));
    } finally { setFinanceMappingLoading(false); }
  }, []);

  useEffect(() => {
    let current = true;
    setLoading(true);
    setBackendReady(false);
    setError("");
    requestUnits(`/api/enterprise/units/snapshot?view=${effectiveTab}`)
      .then((result) => {
        if (current) {
          setSnapshot({ units: Array.isArray(result.units) ? result.units : [], events: Array.isArray(result.events) ? result.events : [], summary: result.summary || null });
          setBackendReady(true);
        }
      })
      .catch((loadError: unknown) => { if (current) { setBackendReady(false); setError(toERPUserMessage(loadError, "Data unit belum dapat dimuat.")); } })
      .finally(() => { if (current) setLoading(false); });
    if (canReadMasterDataRecords) void refreshUnmapped();
    else { setMappingReady(false); setMappingLoading(false); }
    if (canReadFinanceMappingRecords) void refreshUnmappedFinance();
    else { setFinanceMappingReady(false); setFinanceMappingLoading(false); }
    return () => { current = false; };
  }, [refresh, refreshUnmapped, refreshUnmappedFinance, canReadMasterDataRecords, canReadFinanceMappingRecords, effectiveTab, user?.tenantId, user?.uid]);

  useEffect(() => {
    if (effectiveTab !== "transfers" && effectiveTab !== "billing" && effectiveTab !== "analytics") return;
    if (!canReadFinanceForTab || !user?.role || !isModuleAccessible(user.role as UserRole, "finance", user.modulePermissions)) {
      setFinanceLink(EMPTY_FINANCE_LINK);
      setFinanceLinkError("Akses data Keuangan pada bagian ini belum diberikan kepada akun ini.");
      setFinanceLinkLoading(false);
      return;
    }
    let active = true;
    setFinanceLinkLoading(true);
    setFinanceLinkError("");
    requestUnits(`/api/enterprise/finance/snapshot?view=${effectiveTab}`)
      .then((result) => {
        if (!active) return;
        setFinanceLink({
          bills: Array.isArray(result.bills) ? result.bills : [],
          expenses: Array.isArray(result.expenses) ? result.expenses : [],
          ledger: Array.isArray(result.ledger) ? result.ledger : [],
        });
      })
      .catch((loadError: unknown) => {
        if (!active) return;
        setFinanceLink(EMPTY_FINANCE_LINK);
        setFinanceLinkError(toERPUserMessage(loadError, "Data keuangan per unit belum dapat dimuat."));
      })
      .finally(() => { if (active) setFinanceLinkLoading(false); });
    return () => { active = false; };
  }, [effectiveTab, canReadFinanceForTab, user?.role, user?.modulePermissions, user?.tenantId, user?.uid]);

  const filteredUnits = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase("id-ID");
    if (!needle) return snapshot.units;
    return snapshot.units.filter((unit) => [unit.code, unit.name, unit.location, typeLabel(unit.unitType), unit.status]
      .some((value) => String(value || "").toLocaleLowerCase("id-ID").includes(needle)));
  }, [query, snapshot.units]);

  const resetForm = () => { setFormOpen(false); setEditingId(null); setDraft(EMPTY_DRAFT); };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!backendReady) { setError("Layanan unit belum siap. Muat ulang data sebelum menyimpan."); return; }
    if (!user?.tenantId || !user.uid) { setError("Profil pesantren tidak tersedia. Muat ulang sesi Anda."); return; }
    const payload = { action: editingId ? "update" : "create", ...(editingId ? { unitId: editingId } : {}), unit: draft };
    setSaving(true); setError(""); setNotice("");
    try {
      const lease = await pendingMutationIds.acquire(`erp:enterprise-unit:${payload.action}`, {
        tenantId: user.tenantId, actorId: user.uid, unitId: editingId, unit: draft,
      });
      await requestUnits("/api/enterprise/units/mutations", {
        method: "POST", body: JSON.stringify({ ...payload, clientRequestId: lease.requestId }),
      });
      lease.clear();
      resetForm();
      setNotice(editingId ? "Perubahan unit tersimpan." : "Unit baru berhasil ditambahkan.");
      try { await refresh(); }
      catch { setError("Perubahan tersimpan, tetapi daftar belum dapat dimuat ulang. Gunakan tombol muat ulang."); }
    } catch (saveError: unknown) {
      setError(toERPUserMessage(saveError, "Perubahan unit belum berhasil disimpan."));
    } finally { setSaving(false); }
  };

  const toggleStatus = async (unit: Unit) => {
    if (!backendReady || !user?.tenantId || !user.uid) return;
    const status = unit.status === "active" ? "inactive" : "active";
    setSaving(true); setError(""); setNotice("");
    try {
      const lease = await pendingMutationIds.acquire("erp:enterprise-unit:set_status", {
        tenantId: user.tenantId, actorId: user.uid, unitId: unit.id, status,
      });
      await requestUnits("/api/enterprise/units/mutations", {
        method: "POST", body: JSON.stringify({ action: "set_status", unitId: unit.id, status, clientRequestId: lease.requestId }),
      });
      lease.clear();
      setNotice(status === "active" ? "Unit diaktifkan kembali." : "Unit dinonaktifkan.");
      try { await refresh(); }
      catch { setError("Status tersimpan, tetapi daftar belum dapat dimuat ulang. Gunakan tombol muat ulang."); }
    } catch (saveError: unknown) {
      setError(toERPUserMessage(saveError, "Status unit belum berhasil diubah."));
    } finally { setSaving(false); }
  };

  const assignUnit = async (entityType: "candidate" | "student", entityId: string, unitId: string) => {
    if (!mappingReady || !user?.tenantId || !user.uid || !unitId) return;
    const record = entityType === "candidate"
      ? unmapped.candidates.find((item) => item.id === entityId)
      : unmapped.students.find((item) => item.id === entityId);
    const label = record?.name || "data ini";
    const selectedUnit = snapshot.units.find((item) => item.id === unitId && item.status === "active");
    if (!record || !selectedUnit) {
      setMappingError("Data atau unit aktif tidak lagi tersedia. Muat ulang daftar sebelum mencoba kembali.");
      return;
    }
    const key = `${entityType}:${entityId}`;
    setMappingRequest(key); setMappingError(""); setNotice("");
    try {
      const lease = await pendingMutationIds.acquire("erp:master-data-unit-assignment", {
        tenantId: user.tenantId, actorId: user.uid, entityType, entityId, unitId,
      });
      await requestUnits("/api/enterprise/master-data/unit-assignment", {
        method: "POST",
        body: JSON.stringify({ entityType, entityId, unitId, clientRequestId: lease.requestId }),
      });
      lease.clear();
      setNotice(`${label} berhasil dipetakan ke unit ${selectedUnit.name}.`);
      await refreshUnmapped(unmapped.offset);
    } catch (mappingSaveError: unknown) {
      setMappingError(toERPUserMessage(mappingSaveError, "Pemetaan unit belum berhasil disimpan."));
    } finally { setMappingRequest(""); }
  };

  const assignFinanceExpenseUnit = async (expenseId: string, unitId: string) => {
    if (!financeMappingReady || !user?.tenantId || !user.uid || !unitId) return;
    const expense = unmappedFinance.expenses.find((item) => item.id === expenseId);
    const selectedUnit = snapshot.units.find((item) => item.id === unitId && item.status === "active");
    if (!expense || !selectedUnit) {
      setFinanceMappingError("Pengeluaran atau unit aktif tidak lagi tersedia. Muat ulang daftar sebelum mencoba kembali.");
      return;
    }
    const key = `finance-expense:${expenseId}`;
    setMappingRequest(key); setFinanceMappingError(""); setNotice("");
    try {
      const lease = await pendingMutationIds.acquire("erp:finance-legacy-unit-assignment", {
        tenantId: user.tenantId, actorId: user.uid, expenseId, unitId,
      });
      await requestUnits("/api/enterprise/finance/unit-assignment", {
        method: "POST",
        body: JSON.stringify({ expenseId, unitId, clientRequestId: lease.requestId }),
      });
      lease.clear();
      setNotice(`Pengeluaran berhasil dipetakan ke unit ${selectedUnit.name}.`);
      await refreshUnmappedFinance(unmappedFinance.offset);
    } catch (mappingSaveError: unknown) {
      setFinanceMappingError(toERPUserMessage(mappingSaveError, "Pemetaan pengeluaran belum berhasil disimpan."));
    } finally { setMappingRequest(""); }
  };

  const requestUnitAssignment = (entityType: "candidate" | "student", entityId: string, unitId: string) => {
    if (!mappingReady || mappingRequest) return;
    const record = entityType === "candidate"
      ? unmapped.candidates.find((item) => item.id === entityId)
      : unmapped.students.find((item) => item.id === entityId);
    const unit = snapshot.units.find((item) => item.id === unitId && item.status === "active");
    if (!record || !unit) {
      setMappingError("Data atau unit aktif tidak lagi tersedia. Muat ulang daftar sebelum mencoba kembali.");
      return;
    }
    setMappingError("");
    setFinanceMappingError("");
    setNotice("");
    setPendingUnitAssignment({
      kind: "master-data",
      entityType,
      entityId,
      unitId,
      recordName: record.name,
      unitName: unit.name,
      linkedStudent: "hasLinkedStudent" in record && record.hasLinkedStudent,
    });
  };

  const requestFinanceExpenseAssignment = (expenseId: string, unitId: string) => {
    if (!financeMappingReady || mappingRequest) return;
    const expense = unmappedFinance.expenses.find((item) => item.id === expenseId);
    const unit = snapshot.units.find((item) => item.id === unitId && item.status === "active");
    if (!expense || !unit) {
      setFinanceMappingError("Pengeluaran atau unit aktif tidak lagi tersedia. Muat ulang daftar sebelum mencoba kembali.");
      return;
    }
    setMappingError("");
    setFinanceMappingError("");
    setNotice("");
    setPendingUnitAssignment({
      kind: "finance-expense",
      expenseId,
      unitId,
      description: expense.description,
      amount: expense.amount,
      unitName: unit.name,
    });
  };

  const confirmPendingUnitAssignment = () => {
    const pending = pendingUnitAssignment;
    if (!pending || mappingRequest) return;
    setPendingUnitAssignment(null);
    if (pending.kind === "master-data") {
      void assignUnit(pending.entityType, pending.entityId, pending.unitId);
    } else {
      void assignFinanceExpenseUnit(pending.expenseId, pending.unitId);
    }
  };

  const changeMappingPage = (offset: number) => { void refreshUnmapped(offset); };
  const changeFinanceMappingPage = (offset: number) => { void refreshUnmappedFinance(offset); };

  const startEdit = (unit: Unit) => {
    setEditingId(unit.id);
    setDraft({ code: unit.code, name: unit.name, unitType: unit.unitType, location: unit.location });
    setFormOpen(true);
    setError(""); setNotice("");
  };

  const unitDirectoryAllowed = can("enterprise.field.unit-directory");
  const unitSummaryAllowed = can("enterprise.field.unit-summary");
  const financeAmountsAllowed = can("enterprise.field.finance-amounts");
  const financeBillsAllowed = can("enterprise.field.finance-bills");
  const financeExpensesAllowed = can("enterprise.field.finance-expenses");
  const financeLedgerAllowed = can("enterprise.field.finance-ledger");
  const canReadUnmappedFinanceCount = canReadFinanceMappingRecords;
  const canShowPaidAmounts = financeBillsAllowed && financeAmountsAllowed;
  const canShowExpenseAmounts = financeExpensesAllowed && financeAmountsAllowed;
  const canShowFinanceDifference = canShowPaidAmounts && canShowExpenseAmounts;
  const unitCount = unitSummaryAllowed ? snapshot.summary?.totalUnits ?? null : unitDirectoryAllowed ? snapshot.units.length : null;
  const activeUnitCount = unitSummaryAllowed ? snapshot.summary?.activeUnits ?? null : unitDirectoryAllowed ? snapshot.units.filter((unit) => unit.status === "active").length : null;
  const unitTypeCount = unitDirectoryAllowed ? new Set(snapshot.units.map((unit) => unit.unitType)).size : null;
  return (
    <section className="mx-auto max-w-7xl space-y-6" aria-labelledby="enterprise-units-title">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-emerald-700 dark:text-emerald-400">Organisasi pesantren</p>
          <h1 id="enterprise-units-title" className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">Multi-unit</h1>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600 dark:text-slate-400">Kelola daftar unit di dalam pesantren. Perubahan dicatat pada riwayat audit dan aman untuk dicoba ulang saat koneksi terputus.</p>
        </div>
        {effectiveTab === "registry" && canManageUnits && <button type="button" className={PRIMARY} disabled={loading || saving || !backendReady} onClick={() => { setEditingId(null); setDraft(EMPTY_DRAFT); setFormOpen(true); setError(""); setNotice(""); }}>
          <Plus className="h-4 w-4" /> Tambah unit
        </button>}
      </header>

      {error && <div role="alert" className="flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-200"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /><span>{error}</span></div>}
      {notice && <div role="status" className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-200"><Check className="mt-0.5 h-4 w-4 shrink-0" /><span>{notice}</span></div>}

      {visibleTabs.length === 0 && <p className="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">Akses ke bagian Manajemen Multi-Unit belum diberikan.</p>}
      {visibleTabs.length > 0 && <ERPSectionNavigation label="Bagian Manajemen Multi-Unit" items={groupERPSections(visibleTabs, { "Ringkasan": ["dashboard", "analytics"], "Pengelolaan Unit": ["registry", "transfers", "billing"] })} value={effectiveTab} onChange={(id) => { setPendingUnitAssignment(null); setActiveTab(id as EnterpriseTab); }}>

      {effectiveTab === "dashboard" ? <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-3">
          {can("enterprise.field.unit-summary") && <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"><p className="text-sm text-slate-500 dark:text-slate-400">Total unit terdaftar</p><p className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">{loading ? "—" : snapshot.summary?.totalUnits ?? 0}</p></div>}
          {can("enterprise.field.unit-summary") && <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"><p className="text-sm text-slate-500 dark:text-slate-400">Unit aktif</p><p className="mt-2 text-2xl font-bold text-emerald-700 dark:text-emerald-400">{loading ? "—" : snapshot.summary?.activeUnits ?? 0}</p></div>}
          {can("enterprise.field.audit-history") && <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"><p className="text-sm text-slate-500 dark:text-slate-400">Peristiwa audit</p><p className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">{loading ? "—" : snapshot.summary?.auditEvents ?? 0}</p></div>}
        </div>
        <ERPFeatureStatus title="Ringkasan lintas unit" status="Terhubung ke registri & Keuangan" tone="available" description="Jumlah unit dan audit berasal dari registri pesantren. Mutasi, tagihan, dan ringkasan keuangan per unit ada di tab Transfer, Tagihan, dan Analitik." />
      </div> : effectiveTab === "registry" ? <>
      <div className="grid gap-4 sm:grid-cols-3">
        {can("enterprise.field.unit-summary") && <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"><p className="text-sm text-slate-500 dark:text-slate-400">Total unit</p><p className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">{loading ? "—" : snapshot.summary?.totalUnits ?? 0}</p></div>}
        {can("enterprise.field.unit-summary") && <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"><p className="text-sm text-slate-500 dark:text-slate-400">Unit aktif</p><p className="mt-2 text-2xl font-bold text-emerald-700 dark:text-emerald-400">{loading ? "—" : snapshot.summary?.activeUnits ?? 0}</p></div>}
        {can("enterprise.field.audit-history") && <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"><p className="text-sm text-slate-500 dark:text-slate-400">Peristiwa audit</p><p className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">{loading ? "—" : snapshot.summary?.auditEvents ?? 0}</p></div>}
      </div>

      <aside className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm leading-6 text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/20 dark:text-amber-200">
        Tagihan dan pengeluaran harus dikaitkan dengan unit yang benar. Periksa unit pada setiap transaksi sebelum menyimpan.
      </aside>

      {canReadMasterDataRecords && <section className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" aria-labelledby="unit-assignment-title">
        <div className="flex flex-col gap-3 border-b border-slate-200 p-4 dark:border-slate-800 sm:flex-row sm:items-center sm:justify-between">
          <div><h2 id="unit-assignment-title" className="font-semibold text-slate-900 dark:text-white">Pemetaan calon santri dan santri</h2><p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Pemetaan tersimpan sekali. Jika calon santri sudah menjadi santri, keduanya dipetakan dalam satu transaksi.</p></div>
          <div className="flex items-center gap-2"><span className="rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-900 dark:bg-amber-900/40 dark:text-amber-200">{unmapped.candidateCount + unmapped.studentCount} belum dipetakan</span><button type="button" className={OUTLINE} onClick={() => changeMappingPage(unmapped.offset)} disabled={mappingLoading || Boolean(mappingRequest) || Boolean(pendingUnitAssignment)} aria-label="Muat ulang data yang belum memiliki unit"><RefreshCw className={`h-4 w-4 ${mappingLoading ? "animate-spin" : ""}`} /></button></div>
        </div>
        {!canMapMasterData && <p className="mx-4 mt-4 rounded-lg bg-slate-50 p-3 text-xs text-slate-600 dark:bg-white/5 dark:text-slate-300">Daftar ini hanya dapat dilihat. Izin untuk menyimpan pemetaan belum diberikan.</p>}
        {mappingError && <div role="alert" className="m-4 flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-200"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /><span>{mappingError}</span></div>}
        {canMapMasterData && pendingUnitAssignment?.kind === "master-data" && (
          <div role="group" aria-labelledby="master-unit-assignment-confirm-title" className="m-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/20 dark:text-amber-100">
            <h3 id="master-unit-assignment-confirm-title" className="font-semibold">Konfirmasi pemetaan data</h3>
            <p className="mt-2">Anda akan memetakan {pendingUnitAssignment.entityType === "candidate" ? "calon santri" : "santri"} <strong>{pendingUnitAssignment.recordName}</strong> ke unit <strong>{pendingUnitAssignment.unitName}</strong>.</p>
            {pendingUnitAssignment.linkedStudent && <p className="mt-2">Calon santri ini sudah tertaut ke santri; keduanya akan dipetakan dalam satu transaksi.</p>}
            <p className="mt-2">Pemetaan ini hanya dapat dilakukan sekali dan tidak dapat dibatalkan. Pastikan unit yang dipilih sudah benar.</p>
            <div className="mt-4 flex flex-wrap gap-2">
              <button type="button" className={PRIMARY} disabled={Boolean(mappingRequest)} onClick={confirmPendingUnitAssignment}>Konfirmasi &amp; simpan</button>
              <button type="button" className={OUTLINE} disabled={Boolean(mappingRequest)} onClick={() => setPendingUnitAssignment(null)}>Batal</button>
            </div>
          </div>
        )}
        {mappingLoading ? <div role="status" className="flex items-center justify-center gap-2 p-10 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> Memuat data yang belum dipetakan…</div>
          : !mappingReady ? <div className="p-8 text-center text-sm text-slate-500">Pemetaan belum tersedia saat ini.</div>
          : unmapped.candidateCount + unmapped.studentCount === 0 ? <div className="p-8 text-center text-sm text-slate-500">Semua calon santri dan santri telah memiliki unit.</div>
          : <>
            {unmapped.candidates.length > 0 && <div className="overflow-x-auto"><table className="w-full min-w-[760px] text-left text-sm"><caption className="px-4 pb-2 pt-4 text-left font-semibold text-slate-800 dark:text-slate-200">Calon santri tanpa unit ({unmapped.candidateCount})</caption><thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500 dark:bg-slate-950/50 dark:text-slate-400"><tr><th className="px-4 py-3">Calon santri</th><th className="px-4 py-3">Pendaftaran</th><th className="px-4 py-3">Tahap</th>{canMapMasterData && <><th className="px-4 py-3">Unit yang benar</th><th className="px-4 py-3 text-right">Tindakan</th></>}</tr></thead><tbody className="divide-y divide-slate-100 dark:divide-slate-800">{unmapped.candidates.map((candidate) => { const selectionKey = `candidate:${candidate.id}`; const selected = mappingRequest === selectionKey; const chosenUnitId = mappingSelections[selectionKey] || ""; return <tr key={selectionKey}><td className="px-4 py-3"><p className="font-medium text-slate-900 dark:text-white">{candidate.name}</p>{candidate.hasLinkedStudent && <p className="mt-1 text-xs text-emerald-700 dark:text-emerald-300">Sudah menjadi santri; unit akan tersinkron</p>}</td><td className="px-4 py-3 text-slate-600 dark:text-slate-300">{candidate.registrationId}</td><td className="px-4 py-3 text-slate-600 dark:text-slate-300">{candidate.stage || "—"}</td>{canMapMasterData && <><td className="px-4 py-3"><select aria-label={`Unit untuk calon santri ${candidate.name}`} className={FIELD} disabled={Boolean(mappingRequest) || Boolean(pendingUnitAssignment)} value={chosenUnitId} onChange={(event) => setMappingSelections((current) => ({ ...current, [selectionKey]: event.target.value }))}><option value="">Pilih unit</option>{snapshot.units.filter((unit) => unit.status === "active").map((unit) => <option key={unit.id} value={unit.id}>{unit.code} · {unit.name}</option>)}</select></td><td className="px-4 py-3 text-right"><button type="button" className={PRIMARY} disabled={!chosenUnitId || Boolean(mappingRequest) || Boolean(pendingUnitAssignment)} onClick={() => requestUnitAssignment("candidate", candidate.id, chosenUnitId)}>{selected ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}Tetapkan</button></td></>}</tr>; })}</tbody></table></div>}
            {unmapped.students.length > 0 && <div className="overflow-x-auto"><table className="w-full min-w-[760px] text-left text-sm"><caption className="px-4 pb-2 pt-5 text-left font-semibold text-slate-800 dark:text-slate-200">Santri tanpa calon pendaftaran tertaut ({unmapped.studentCount})</caption><thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500 dark:bg-slate-950/50 dark:text-slate-400"><tr><th className="px-4 py-3">Santri</th><th className="px-4 py-3">NIS</th><th className="px-4 py-3">Kelas</th>{canMapMasterData && <><th className="px-4 py-3">Unit yang benar</th><th className="px-4 py-3 text-right">Tindakan</th></>}</tr></thead><tbody className="divide-y divide-slate-100 dark:divide-slate-800">{unmapped.students.map((student) => { const selectionKey = `student:${student.id}`; const selected = mappingRequest === selectionKey; const chosenUnitId = mappingSelections[selectionKey] || ""; return <tr key={selectionKey}><td className="px-4 py-3 font-medium text-slate-900 dark:text-white">{student.name}</td><td className="px-4 py-3 text-slate-600 dark:text-slate-300">{student.nis}</td><td className="px-4 py-3 text-slate-600 dark:text-slate-300">{student.grade || "—"}</td>{canMapMasterData && <><td className="px-4 py-3"><select aria-label={`Unit untuk santri ${student.name}`} className={FIELD} disabled={Boolean(mappingRequest) || Boolean(pendingUnitAssignment)} value={chosenUnitId} onChange={(event) => setMappingSelections((current) => ({ ...current, [selectionKey]: event.target.value }))}><option value="">Pilih unit</option>{snapshot.units.filter((unit) => unit.status === "active").map((unit) => <option key={unit.id} value={unit.id}>{unit.code} · {unit.name}</option>)}</select></td><td className="px-4 py-3 text-right"><button type="button" className={PRIMARY} disabled={!chosenUnitId || Boolean(mappingRequest) || Boolean(pendingUnitAssignment)} onClick={() => requestUnitAssignment("student", student.id, chosenUnitId)}>{selected ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}Tetapkan</button></td></>}</tr>; })}</tbody></table></div>}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 p-4 text-xs text-slate-500 dark:border-slate-800"><span>Menampilkan baris {unmapped.offset + 1}–{Math.min(unmapped.offset + unmapped.limit, Math.max(unmapped.candidateCount, unmapped.studentCount))} dari {Math.max(unmapped.candidateCount, unmapped.studentCount)} per jenis data.</span><div className="flex gap-2"><button type="button" className={OUTLINE} disabled={unmapped.offset === 0 || mappingLoading || Boolean(mappingRequest) || Boolean(pendingUnitAssignment)} onClick={() => changeMappingPage(Math.max(0, unmapped.offset - unmapped.limit))}>Sebelumnya</button><button type="button" className={OUTLINE} disabled={unmapped.offset + unmapped.limit >= Math.max(unmapped.candidateCount, unmapped.studentCount) || mappingLoading || Boolean(mappingRequest) || Boolean(pendingUnitAssignment)} onClick={() => changeMappingPage(unmapped.offset + unmapped.limit)}>Berikutnya</button></div></div>
          </>}
      </section>}

      {canReadFinanceMappingRecords && <section className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" aria-labelledby="finance-unit-assignment-title">
        <div className="flex flex-col gap-3 border-b border-slate-200 p-4 dark:border-slate-800 sm:flex-row sm:items-center sm:justify-between">
          <div><h2 id="finance-unit-assignment-title" className="font-semibold text-slate-900 dark:text-white">Pemetaan pengeluaran lama</h2><p className="mt-1 max-w-3xl text-xs leading-5 text-slate-500 dark:text-slate-400">Pengeluaran tanpa unit tidak masuk ringkasan per unit. Pengeluaran yang disetujui dan catatan buku besarnya dipetakan bersama dalam satu transaksi.</p></div>
          <div className="flex items-center gap-2"><span className="rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-900 dark:bg-amber-900/40 dark:text-amber-200">{unmappedFinance.expenseCount} belum dipetakan</span><button type="button" className={OUTLINE} onClick={() => changeFinanceMappingPage(unmappedFinance.offset)} disabled={financeMappingLoading || Boolean(mappingRequest) || Boolean(pendingUnitAssignment)} aria-label="Muat ulang pengeluaran yang belum memiliki unit"><RefreshCw className={`h-4 w-4 ${financeMappingLoading ? "animate-spin" : ""}`} /></button></div>
        </div>
        {!canMapFinanceRecords && <p className="mx-4 mt-4 rounded-lg bg-slate-50 p-3 text-xs text-slate-600 dark:bg-white/5 dark:text-slate-300">Daftar ini hanya dapat dilihat. Izin untuk menyimpan pemetaan belum diberikan.</p>}
        {financeMappingError && <div role="alert" className="m-4 flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-200"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /><span>{financeMappingError}</span></div>}
        {canMapFinanceRecords && pendingUnitAssignment?.kind === "finance-expense" && (
          <div role="group" aria-labelledby="finance-unit-assignment-confirm-title" className="m-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/20 dark:text-amber-100">
            <h3 id="finance-unit-assignment-confirm-title" className="font-semibold">Konfirmasi pemetaan pengeluaran</h3>
            <p className="mt-2">Pengeluaran <strong>“{pendingUnitAssignment.description}”</strong> senilai <strong>{currencyIdr(pendingUnitAssignment.amount)}</strong> akan dipetakan ke unit <strong>{pendingUnitAssignment.unitName}</strong>.</p>
            <p className="mt-2">Pemetaan ini turut mengubah pengelompokan catatan buku besar. Setelah disimpan, pengeluaran tidak dapat dipindahkan ke unit lain. Pastikan rinciannya benar.</p>
            <div className="mt-4 flex flex-wrap gap-2">
              <button type="button" className={PRIMARY} disabled={Boolean(mappingRequest)} onClick={confirmPendingUnitAssignment}>Konfirmasi &amp; simpan pemetaan</button>
              <button type="button" className={OUTLINE} disabled={Boolean(mappingRequest)} onClick={() => setPendingUnitAssignment(null)}>Batal</button>
            </div>
          </div>
        )}
        {financeMappingLoading ? <div role="status" className="flex items-center justify-center gap-2 p-10 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> Memuat pengeluaran lama…</div>
          : !financeMappingReady ? <div className="p-8 text-center text-sm text-slate-500">Pemetaan Keuangan belum tersedia saat ini.</div>
          : unmappedFinance.expenseCount === 0 ? <div className="p-8 text-center text-sm text-slate-500">Semua pengeluaran lama sudah memiliki unit.</div>
          : <>
            <div className="overflow-x-auto"><table className="w-full min-w-[900px] text-left text-sm"><caption className="sr-only">Pengeluaran lama yang belum dipetakan ke unit</caption><thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500 dark:bg-slate-950/50 dark:text-slate-400"><tr><th className="px-4 py-3">Pengeluaran</th><th className="px-4 py-3">Tanggal / status</th><th className="px-4 py-3">Buku besar</th>{canMapFinanceRecords && <><th className="px-4 py-3">Unit yang benar</th><th className="px-4 py-3 text-right">Tindakan</th></>}</tr></thead><tbody className="divide-y divide-slate-100 dark:divide-slate-800">{unmappedFinance.expenses.map((expense) => { const selectionKey = `finance-expense:${expense.id}`; const selected = mappingRequest === selectionKey; const chosenUnitId = mappingSelections[selectionKey] || ""; const status = expense.status === "approved" ? "Disetujui" : expense.status === "rejected" ? "Ditolak" : "Menunggu persetujuan"; return <tr key={selectionKey}><td className="px-4 py-3"><p className="font-medium text-slate-900 dark:text-white">{expense.description}</p><p className="mt-1 text-xs text-slate-500">{expense.category} · {expense.department}</p></td><td className="px-4 py-3 text-slate-600 dark:text-slate-300"><p>{expense.date}</p><p className="mt-1 text-xs">{status}</p></td><td className="px-4 py-3">{expense.hasLedgerEntry ? <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-medium text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300">Tercatat</span> : <span className="text-xs text-slate-500">Belum ada</span>}<p className="mt-1 font-semibold text-slate-800 dark:text-slate-200">{currencyIdr(expense.amount)}</p></td>{canMapFinanceRecords && <><td className="px-4 py-3"><select aria-label={`Unit untuk pengeluaran ${expense.description}`} className={FIELD} disabled={Boolean(mappingRequest) || Boolean(pendingUnitAssignment)} value={chosenUnitId} onChange={(event) => setMappingSelections((current) => ({ ...current, [selectionKey]: event.target.value }))}><option value="">Pilih unit</option>{snapshot.units.filter((unit) => unit.status === "active").map((unit) => <option key={unit.id} value={unit.id}>{unit.code} · {unit.name}</option>)}</select></td><td className="px-4 py-3 text-right"><button type="button" className={PRIMARY} disabled={!chosenUnitId || Boolean(mappingRequest) || Boolean(pendingUnitAssignment) || !backendReady} onClick={() => requestFinanceExpenseAssignment(expense.id, chosenUnitId)}>{selected ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}Tetapkan</button></td></>}</tr>; })}</tbody></table></div>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 p-4 text-xs text-slate-500 dark:border-slate-800"><span>Menampilkan baris {unmappedFinance.offset + 1}–{Math.min(unmappedFinance.offset + unmappedFinance.limit, unmappedFinance.expenseCount)} dari {unmappedFinance.expenseCount} pengeluaran.</span><div className="flex gap-2"><button type="button" className={OUTLINE} disabled={unmappedFinance.offset === 0 || financeMappingLoading || Boolean(mappingRequest) || Boolean(pendingUnitAssignment)} onClick={() => changeFinanceMappingPage(Math.max(0, unmappedFinance.offset - unmappedFinance.limit))}>Sebelumnya</button><button type="button" className={OUTLINE} disabled={unmappedFinance.offset + unmappedFinance.limit >= unmappedFinance.expenseCount || financeMappingLoading || Boolean(mappingRequest) || Boolean(pendingUnitAssignment)} onClick={() => changeFinanceMappingPage(unmappedFinance.offset + unmappedFinance.limit)}>Berikutnya</button></div></div>
          </>}
      </section>}

      {formOpen && <form onSubmit={submit} className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-4 flex items-center justify-between gap-3"><h2 className="text-lg font-semibold text-slate-900 dark:text-white">{editingId ? "Ubah data unit" : "Tambah unit"}</h2><button type="button" className={OUTLINE} onClick={resetForm} disabled={saving} aria-label="Tutup formulir"><X className="h-4 w-4" /></button></div>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="space-y-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">Kode unit<input className={FIELD} required minLength={2} maxLength={32} pattern="[A-Za-z0-9][A-Za-z0-9_-]{1,31}" value={draft.code} onChange={(event) => setDraft({ ...draft, code: event.target.value.toUpperCase() })} placeholder="CONTOH: PUSAT" /></label>
          <label className="space-y-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">Nama unit<input className={FIELD} required minLength={2} maxLength={120} value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} placeholder="Nama unit organisasi" /></label>
          <label className="space-y-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">Jenis unit<select className={FIELD} value={draft.unitType} onChange={(event) => setDraft({ ...draft, unitType: event.target.value as UnitType })}>{UNIT_TYPES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
          <label className="space-y-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">Lokasi<input className={FIELD} maxLength={240} value={draft.location} onChange={(event) => setDraft({ ...draft, location: event.target.value })} placeholder="Lokasi atau alamat ringkas" /></label>
        </div>
        <div className="mt-5 flex flex-wrap gap-2"><button className={PRIMARY} type="submit" disabled={saving || !backendReady}>{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}{editingId ? "Simpan perubahan" : "Simpan unit"}</button><button className={OUTLINE} type="button" onClick={resetForm} disabled={saving}>Batal</button></div>
      </form>}

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col gap-3 border-b border-slate-200 p-4 dark:border-slate-800 sm:flex-row sm:items-center sm:justify-between">
          <div><h2 className="font-semibold text-slate-900 dark:text-white">Daftar unit</h2><p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Kode unit unik untuk setiap pesantren.</p></div>
          <div className="flex gap-2"><label className="relative block"><span className="sr-only">Cari unit</span><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /><input className={`${FIELD} pl-9 sm:w-64`} value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Cari unit…" /></label><button type="button" className={OUTLINE} onClick={() => { setLoading(true); setError(""); refresh().catch((refreshError: unknown) => setError(toERPUserMessage(refreshError, "Data unit belum dapat dimuat."))).finally(() => setLoading(false)); }} disabled={loading || saving} aria-label="Muat ulang daftar"><RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /></button></div>
        </div>
        {!can("enterprise.field.unit-directory") ? <p className="p-10 text-center text-sm text-slate-500">Akses daftar unit belum diberikan kepada akun ini.</p> : loading ? <div className="flex items-center justify-center gap-2 p-12 text-sm text-slate-500" role="status"><Loader2 className="h-4 w-4 animate-spin" /> Memuat data unit…</div>
          : filteredUnits.length === 0 ? <div className="p-12 text-center"><Building2 className="mx-auto h-9 w-9 text-slate-400" /><h3 className="mt-3 font-semibold text-slate-800 dark:text-slate-200">{snapshot.units.length ? "Unit tidak ditemukan" : "Belum ada unit"}</h3><p className="mt-1 text-sm text-slate-500">{snapshot.units.length ? "Ubah kata pencarian atau bersihkan pencarian." : canManageUnits ? "Tambahkan unit organisasi pertama untuk pesantren ini." : "Belum ada unit yang ditampilkan."}</p></div>
          : <div className="overflow-x-auto"><table className="w-full min-w-[720px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500 dark:bg-slate-950/50 dark:text-slate-400"><tr><th className="px-4 py-3">Unit</th><th className="px-4 py-3">Jenis</th>{can("enterprise.field.unit-location") && <th className="px-4 py-3">Lokasi</th>}<th className="px-4 py-3">Status</th>{canManageUnits && <th className="px-4 py-3 text-right">Tindakan</th>}</tr></thead><tbody className="divide-y divide-slate-100 dark:divide-slate-800">{filteredUnits.map((unit) => <tr key={unit.id}><td className="px-4 py-4"><p className="font-semibold text-slate-900 dark:text-white">{unit.name}</p><p className="mt-1 font-mono text-xs text-slate-500">{unit.code}</p></td><td className="px-4 py-4 text-slate-600 dark:text-slate-300">{typeLabel(unit.unitType)}</td>{can("enterprise.field.unit-location") && <td className="px-4 py-4 text-slate-600 dark:text-slate-300">{unit.location || "—"}</td>}<td className="px-4 py-4"><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${unit.status === "active" ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300" : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"}`}>{unit.status === "active" ? "Aktif" : "Nonaktif"}</span></td>{canManageUnits && <td className="px-4 py-4"><div className="flex justify-end gap-2"><button className={OUTLINE} type="button" onClick={() => startEdit(unit)} disabled={saving || !backendReady} aria-label={`Ubah ${unit.name}`}><Pencil className="h-4 w-4" /><span className="sr-only">Ubah</span></button><button className={OUTLINE} type="button" onClick={() => toggleStatus(unit)} disabled={saving || !backendReady} aria-label={unit.status === "active" ? `Nonaktifkan ${unit.name}` : `Aktifkan ${unit.name}`}>{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : unit.status === "active" ? <CircleOff className="h-4 w-4" /> : <Check className="h-4 w-4" />}<span className="sr-only">{unit.status === "active" ? "Nonaktifkan" : "Aktifkan"}</span></button></div></td>}</tr>)}</tbody></table></div>}
      </div>

      {can("enterprise.field.audit-history") && <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" aria-labelledby="enterprise-units-audit-title">
        <div className="border-b border-slate-200 p-4 dark:border-slate-800"><h2 id="enterprise-units-audit-title" className="font-semibold text-slate-900 dark:text-white">Riwayat perubahan</h2><p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Menampilkan hingga 100 perubahan unit terbaru.</p></div>
        {loading ? <div className="p-6 text-sm text-slate-500">Memuat riwayat…</div> : snapshot.events.length === 0 ? <div className="p-8 text-center text-sm text-slate-500">Belum ada perubahan yang tercatat.</div> : <ol className="divide-y divide-slate-100 dark:divide-slate-800">{snapshot.events.map((item) => <li key={item.id} className="flex flex-col gap-1 p-4 sm:flex-row sm:items-center sm:justify-between"><div><p className="text-sm font-medium text-slate-800 dark:text-slate-200">{actionLabel(item.action)} <span className="font-semibold">{String(item.after.name || item.after.code || "unit")}</span></p></div><time className="text-xs text-slate-500" dateTime={item.createdAt}>{formatDate(item.createdAt)}</time></li>)}</ol>}
      </section>}
      </> : effectiveTab === "transfers" ? <div className="space-y-4">
        <aside className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-900 dark:border-sky-900/60 dark:bg-sky-950/20 dark:text-sky-200">Mutasi di bawah diambil dari buku besar dan pengeluaran modul Keuangan yang sudah punya unit. Pengajuan baru tetap dibuat di Keuangan; pemetaan pengeluaran lama ada di Registri Unit.</aside>
        {financeLinkError && <div role="alert" className="flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-200"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /><span>{financeLinkError}</span></div>}
        {financeLinkLoading ? <div role="status" className="flex items-center justify-center gap-2 p-10 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> Memuat mutasi keuangan…</div>
          : <>
            {(financeLedgerAllowed || financeExpensesAllowed || canReadUnmappedFinanceCount) && <div className="grid gap-4 sm:grid-cols-3">
              {financeLedgerAllowed && <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"><p className="text-sm text-slate-500">Entri buku besar</p><p className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">{financeLink.ledger.length}</p></div>}
              {financeExpensesAllowed && <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"><p className="text-sm text-slate-500">Pengeluaran bertunit</p><p className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">{financeLink.expenses.filter((item) => item.unitId).length}</p></div>}
              {canReadUnmappedFinanceCount && <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"><p className="text-sm text-slate-500">Belum dipetakan</p><p className="mt-2 text-2xl font-bold text-amber-700 dark:text-amber-300">{unmappedFinance.expenseCount}</p></div>}
            </div>}
            {financeLedgerAllowed && <section className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
              <div className="border-b border-slate-200 p-4 dark:border-slate-800"><h2 className="font-semibold text-slate-900 dark:text-white">Buku besar per unit</h2></div>
              {financeLink.ledger.length === 0 ? <p className="p-8 text-center text-sm text-slate-500">Belum ada posting buku besar bertunit.</p>
                : <div className="overflow-x-auto"><table className="w-full min-w-[640px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500 dark:bg-slate-950/50"><tr><th className="px-4 py-3">Tanggal</th><th className="px-4 py-3">Unit</th><th className="px-4 py-3">Jenis</th><th className="px-4 py-3">Uraian</th>{financeAmountsAllowed && <th className="px-4 py-3 text-right">Nominal</th>}</tr></thead><tbody className="divide-y divide-slate-100 dark:divide-slate-800">{financeLink.ledger.slice(0, 50).map((row) => <tr key={row.id}><td className="px-4 py-3 text-slate-600 dark:text-slate-300">{formatDate(row.date)}</td><td className="px-4 py-3">{row.unitName || "Belum dipetakan"}</td><td className="px-4 py-3">{row.type === "income" ? "Penerimaan" : row.type === "expense" ? "Pengeluaran" : row.type}</td><td className="px-4 py-3">{row.description}</td>{financeAmountsAllowed && <td className="px-4 py-3 text-right tabular-nums">{currencyIdr(row.amount)}</td>}</tr>)}</tbody></table></div>}
            </section>}
            {financeExpensesAllowed && <section className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
              <div className="border-b border-slate-200 p-4 dark:border-slate-800"><h2 className="font-semibold text-slate-900 dark:text-white">Pengeluaran per unit</h2></div>
              {financeLink.expenses.length === 0 ? <p className="p-8 text-center text-sm text-slate-500">Belum ada pengeluaran pesantren.</p>
                : <div className="overflow-x-auto"><table className="w-full min-w-[600px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500 dark:bg-slate-950/50"><tr><th className="px-4 py-3">Tanggal</th><th className="px-4 py-3">Unit</th><th className="px-4 py-3">Uraian</th><th className="px-4 py-3">Status</th>{financeAmountsAllowed && <th className="px-4 py-3 text-right">Nominal</th>}</tr></thead><tbody className="divide-y divide-slate-100 dark:divide-slate-800">{financeLink.expenses.slice(0, 50).map((row) => <tr key={row.id}><td className="px-4 py-3 text-slate-600 dark:text-slate-300">{row.date}</td><td className="px-4 py-3">{row.unitName || "Belum dipetakan"}</td><td className="px-4 py-3"><p className="font-medium text-slate-900 dark:text-white">{row.description}</p><p className="text-xs text-slate-500">{row.category} · {row.department}</p></td><td className="px-4 py-3">{row.status === "approved" ? "Disetujui" : row.status === "rejected" ? "Ditolak" : "Menunggu"}</td>{financeAmountsAllowed && <td className="px-4 py-3 text-right tabular-nums">{currencyIdr(row.amount)}</td>}</tr>)}</tbody></table></div>}
            </section>}
          </>}
      </div> : effectiveTab === "billing" ? <div className="space-y-4">
        <aside className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-900 dark:border-sky-900/60 dark:bg-sky-950/20 dark:text-sky-200">Tagihan di bawah adalah tagihan santri/calon dari modul Keuangan yang sudah tertaut unit. Penerbitan tagihan baru tetap di menu Keuangan.</aside>
        {financeLinkError && <div role="alert" className="flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-200"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /><span>{financeLinkError}</span></div>}
        {financeLinkLoading ? <div role="status" className="flex items-center justify-center gap-2 p-10 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> Memuat tagihan…</div>
          : financeLink.bills.length === 0 ? <p className="rounded-xl border border-dashed border-slate-300 p-10 text-center text-sm text-slate-500 dark:border-white/15">Belum ada tagihan pada pesantren ini.</p>
          : <section className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <div className="border-b border-slate-200 p-4 dark:border-slate-800"><h2 className="font-semibold text-slate-900 dark:text-white">Tagihan per unit</h2><p className="mt-1 text-xs text-slate-500">{financeLink.bills.length} tagihan dari Keuangan</p></div>
            <div className="overflow-x-auto"><table className="w-full min-w-[640px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500 dark:bg-slate-950/50"><tr><th className="px-4 py-3">Unit</th><th className="px-4 py-3">Santri / perihal</th><th className="px-4 py-3">Periode</th><th className="px-4 py-3">Status</th>{financeAmountsAllowed && <><th className="px-4 py-3 text-right">Tagihan</th><th className="px-4 py-3 text-right">Terbayar</th></>}</tr></thead><tbody className="divide-y divide-slate-100 dark:divide-slate-800">{financeLink.bills.slice(0, 80).map((bill) => <tr key={bill.id}><td className="px-4 py-3">{bill.unitName || "Belum dipetakan"}</td><td className="px-4 py-3"><p className="font-medium text-slate-900 dark:text-white">{bill.santriName}</p><p className="text-xs text-slate-500">{bill.type}</p></td><td className="px-4 py-3 text-slate-600 dark:text-slate-300">{bill.period}</td><td className="px-4 py-3">{bill.status}</td>{financeAmountsAllowed && <><td className="px-4 py-3 text-right tabular-nums">{currencyIdr(bill.amount)}</td><td className="px-4 py-3 text-right tabular-nums">{currencyIdr(bill.paidAmount)}</td></>}</tr>)}</tbody></table></div>
          </section>}
      </div> : effectiveTab === "analytics" ? <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-3">
          {(unitSummaryAllowed || unitDirectoryAllowed) && <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"><p className="text-sm text-slate-500 dark:text-slate-400">Total unit</p><p className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">{loading ? "—" : unitCount ?? "—"}</p></div>}
          {(unitSummaryAllowed || unitDirectoryAllowed) && <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"><p className="text-sm text-slate-500 dark:text-slate-400">Unit aktif</p><p className="mt-2 text-2xl font-bold text-emerald-700 dark:text-emerald-400">{loading ? "—" : activeUnitCount ?? "—"}</p></div>}
          {unitDirectoryAllowed && <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"><p className="text-sm text-slate-500 dark:text-slate-400">Jenis unit</p><p className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">{loading ? "—" : unitTypeCount ?? "—"}</p></div>}
        </div>
        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="border-b border-slate-200 p-4 dark:border-slate-800"><h2 className="font-semibold text-slate-900 dark:text-white">Sebaran jenis unit</h2><p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Dihitung dari registri unit pesantren.</p></div>
          {loading ? <div role="status" className="flex items-center justify-center gap-2 p-10 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> Memuat…</div>
            : unitDirectoryAllowed ? <div className="overflow-x-auto"><table className="w-full min-w-[480px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500 dark:bg-slate-950/50 dark:text-slate-400"><tr><th className="px-4 py-3">Jenis</th><th className="px-4 py-3 text-right">Jumlah</th><th className="px-4 py-3 text-right">Aktif</th></tr></thead><tbody className="divide-y divide-slate-100 dark:divide-slate-800">{UNIT_TYPES.map((type) => { const rows = snapshot.units.filter((unit) => unit.unitType === type.value); if (!rows.length) return null; return <tr key={type.value}><td className="px-4 py-3 font-medium text-slate-900 dark:text-white">{type.label}</td><td className="px-4 py-3 text-right tabular-nums">{rows.length}</td><td className="px-4 py-3 text-right tabular-nums">{rows.filter((unit) => unit.status === "active").length}</td></tr>; })}</tbody></table></div> : <p className="p-8 text-center text-sm text-slate-500">Akses ke rincian registri unit belum diberikan.</p>}
        </section>
        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="border-b border-slate-200 p-4 dark:border-slate-800"><h2 className="font-semibold text-slate-900 dark:text-white">Ringkasan keuangan per unit</h2><p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Penerimaan dari tagihan terbayar dan pengeluaran disetujui pada modul Keuangan.</p></div>
          {financeLinkError && <div role="alert" className="m-4 flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /><span>{financeLinkError}</span></div>}
          {financeLinkLoading ? <div role="status" className="flex items-center justify-center gap-2 p-10 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> Memuat…</div>
            : !unitDirectoryAllowed ? <p className="p-8 text-center text-sm text-slate-500">Akses daftar unit belum diberikan kepada akun ini.</p>
              : !canShowPaidAmounts && !canShowExpenseAmounts ? <p className="p-8 text-center text-sm text-slate-500">Akses nominal keuangan untuk ringkasan ini belum diberikan.</p>
                : <div className="overflow-x-auto"><table className="w-full min-w-[480px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500 dark:bg-slate-950/50"><tr><th className="px-4 py-3">Unit</th>{canShowPaidAmounts && <th className="px-4 py-3 text-right">Tagihan terbayar</th>}{canShowExpenseAmounts && <th className="px-4 py-3 text-right">Pengeluaran disetujui</th>}{canShowFinanceDifference && <th className="px-4 py-3 text-right">Selisih</th>}</tr></thead><tbody className="divide-y divide-slate-100 dark:divide-slate-800">{snapshot.units.map((unit) => {
              const paid = canShowPaidAmounts ? financeLink.bills.filter((bill) => bill.unitId === unit.id).reduce((sum, bill) => sum + Number(bill.paidAmount || 0), 0) : null;
              const spent = canShowExpenseAmounts ? financeLink.expenses.filter((expense) => expense.unitId === unit.id && expense.status === "approved").reduce((sum, expense) => sum + Number(expense.amount || 0), 0) : null;
              const difference = canShowFinanceDifference && paid != null && spent != null ? paid - spent : null;
              return <tr key={unit.id}><td className="px-4 py-3 font-medium text-slate-900 dark:text-white">{unit.name}<div className="text-xs text-slate-400">{unit.code}</div></td>{canShowPaidAmounts && <td className="px-4 py-3 text-right tabular-nums">{currencyIdr(paid)}</td>}{canShowExpenseAmounts && <td className="px-4 py-3 text-right tabular-nums">{currencyIdr(spent)}</td>}{canShowFinanceDifference && <td className={`px-4 py-3 text-right tabular-nums ${difference != null && difference < 0 ? "text-rose-700" : "text-emerald-700"}`}>{currencyIdr(difference)}</td>}</tr>;
            })}</tbody></table></div>}
        </section>
      </div> : null}
      </ERPSectionNavigation>}
    </section>
  );
}
