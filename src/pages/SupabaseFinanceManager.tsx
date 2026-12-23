import { serviceIsOnline } from "../lib/serviceConnection";
import { toERPUserMessage } from "../utils/userMessages";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle, ArrowDownRight, ArrowUpRight, CheckCircle2, Download, FileCheck2, Lock, LockOpen, Plus, RefreshCw, Upload, Wallet, X } from "lucide-react";
import { getAccessToken } from "../authSession";
import { useAuth, type AuthUser } from "../contexts/AuthContext";
import { ERPLoadingSkeleton } from "../components/ERPDesignSystem";
import { ERPSectionNavigation } from "../components/ERPSectionNavigation";
import { BulkBillStudents } from "../components/BulkBillStudents";
import { FinanceInstallmentForm } from "../components/FinanceInstallmentForm";
import { FinanceReceivableAging } from "../components/FinanceReceivableAging";
import { FinanceCollectionReport } from "../components/FinanceCollectionReport";
import { FinanceDiscountReport } from "../components/FinanceDiscountReport";
import { FinanceBillEmailSchedule } from "../components/FinanceBillEmailSchedule";
import { FinanceBillPortalSchedule } from "../components/FinanceBillPortalSchedule";
import { FinanceWaiverManager } from "../components/FinanceWaiverManager";
import { FinancePaymentGateway } from "../components/FinancePaymentGateway";
import { FinanceBillReceipt } from "../components/FinanceBillReceipt";
import { FinanceCashier } from "../components/FinanceCashier";
import { FinanceStudentStatement } from "../components/FinanceStudentStatement";
import { buildFinanceInstallments } from "../lib/financeInstallments";
import { buildGuardianBillReminders } from "../lib/financeCollectionFollowUp";
import { SupabaseModuleReferenceSettings } from "../components/SupabaseReferenceCatalogManager";
import { normalizeTenantTimeZone, tenantDate } from "../lib/tenantTimeZone";
import { pendingMutationIds } from "../utils/pendingMutationId";
import { FINANCE_ALL_UNITS, filterFinanceRowsByUnit, getFinanceUnitFilterOptions } from "../lib/financeUnitFilter";
import { isRolePermissionAllowed } from "../rbac";
import { canReadOfflineBills, invalidateOfflineBills, loadOfflineBills, offlineBillAccess, saveOfflineBills } from "../lib/offlineFinanceBills";
import { OFFLINE_PREF_CHANGED, OUTBOX_CHANGED } from "../lib/offlineOutbox";
import { canQueueFinanceExpense, clearOfflineExpenseOptions, listQueuedFinanceExpenses, loadOfflineExpenseOptions, queueFinanceExpense,
  saveOfflineExpenseOptions } from "../lib/offlineFinanceExpenses";

type Tab = "bills" | "expenses" | "ledger" | "gateway";
type Bill = { id: string; santriId: string; subjectKey: string; santriName: string; grade: string; isCandidate?: boolean; type: string; period: string; amount: number; paidAmount: number; status: string; date: string; dueDate?: string | null; waivedAt?: string | null; discount?: { grossAmount: number; amount: number; reason: string }; unitId?: string | null; unitName?: string; paymentMethod?: string | null; proofFile?: string | null; proofAvailable?: boolean; uploadedAt?: string | null; rejectionReason?: string; receiptNo?: string | null; paidAt?: string | null; lastPaymentAmount?: number | null };
type FinanceUnit = { id: string; code: string; name: string; unitType: string };
type Expense = { id: string; category: string; description: string; amount: number; date: string; status: string; department: string; unitId: string | null; unitName: string; requester: string; isOwnRequest: boolean; rejectionReason?: string };
type Student = { id: string; name: string; grade: string; classId?: string; className?: string };
type Ledger = { id: string; type: string; sourceType: string; sourceId: string; description: string; amount: number; paymentMethod?: string | null; receiptNo?: string | null; unitId?: string | null; unitName?: string | null; date: string };
type FinanceReference = { id: string; code: string; name: string; description: string };
type Snapshot = { bills: Bill[]; units: FinanceUnit[]; expenses: Expense[]; students: Student[]; ledger: Ledger[]; feeTypes: FinanceReference[]; expenseCategories: FinanceReference[]; financeLocked: boolean };

const emptySnapshot: Snapshot = { bills: [], units: [], expenses: [], students: [], ledger: [], feeTypes: [], expenseCategories: [], financeLocked: false };
const today = (timeZone?: string) => tenantDate(new Date(), normalizeTenantTimeZone(timeZone));
class FinanceHttpError extends Error {
  constructor(public status: number, message: string, public code?: string) { super(message); }
}

async function runIdempotentFinanceMutation<T>(
  operation: string,
  tenantId: string,
  actorId: string,
  payload: unknown,
  send: (clientRequestId: string) => Promise<T>,
): Promise<T> {
  const lease = await pendingMutationIds.acquire(`finance:${operation}`, { tenantId, actorId, payload });
  const result = await send(lease.requestId);
  lease.clear();
  return result;
}

async function requestFinance(path: string, init: RequestInit = {}) {
  const token = await getAccessToken();
  if (!token) throw new Error("Sesi Anda telah berakhir. Silakan masuk kembali.");
  const headers = new Headers(init.headers || {});
  headers.set("Authorization", `Bearer ${token}`);
  headers.set("Accept", "application/json");
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  const response = await fetch(path, { ...init, headers, cache: "no-store" });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new FinanceHttpError(response.status, payload.error || "Layanan Finance belum dapat diproses.", payload.code);
  return payload;
}

function currency(value: number) {
  return new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(Number(value || 0));
}

function statusText(value: string) {
  const map: Record<string, string> = { unpaid: "Belum dibayar", partial: "Sebagian", verification: "Menunggu verifikasi", paid: "Lunas", waived: "Dibebaskan", pending: "Menunggu persetujuan", approved: "Disetujui", rejected: "Ditolak" };
  return map[value] || value;
}

function OfflineExpenseRequests({ user, options, reload }: {
  user: AuthUser; options: NonNullable<Awaited<ReturnType<typeof loadOfflineExpenseOptions>>>; reload: () => void;
}) {
  const [form, setForm] = useState({ unitId: "", categoryReferenceId: "", description: "", amount: "", expenseDate: today(user.tenantTimeZone) });
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [queued, setQueued] = useState<Awaited<ReturnType<typeof listQueuedFinanceExpenses>>>([]);
  useEffect(() => {
    let active = true, generation = 0;
    const refresh = () => {
      const current = ++generation;
      void listQueuedFinanceExpenses(user).then(rows => {
        if (active && current === generation) setQueued(rows);
      }).catch(() => { if (active && current === generation) setQueued([]); });
    };
    refresh();
    window.addEventListener(OUTBOX_CHANGED, refresh);
    const timer = window.setInterval(refresh, 15000);
    return () => { active = false; window.removeEventListener(OUTBOX_CHANGED, refresh); window.clearInterval(timer); };
  }, [user]);
  const set = (key: keyof typeof form, value: string) => setForm(old => ({ ...old, [key]: value }));
  const submit = async (event: React.FormEvent) => {
    event.preventDefault(); setBusy(true); setError(""); setMessage("");
    try {
      if (!options.units.some(x => x.id === form.unitId) || !options.categories.some(x => x.id === form.categoryReferenceId))
        throw new Error("Pilih unit dan kategori dari daftar tersimpan.");
      const draft = { ...form, description: form.description.trim(), amount: Number(form.amount) };
      const lease = await pendingMutationIds.acquire("finance:create-expense", { tenantId: user.tenantId, actorId: user.uid, payload: draft });
      await queueFinanceExpense(user, lease.requestId, draft);
      lease.clear();
      setForm(old => ({ ...old, description: "", amount: "" }));
      setMessage("Pengajuan masuk antrean dan akan dikirim saat layanan tersedia.");
    } catch (e) { setError(toERPUserMessage(e, "Pengajuan belum dapat diantrekan.")); }
    finally { setBusy(false); }
  };
  return <main className="mx-auto max-w-3xl space-y-4 pb-10">
    <header className="flex items-center justify-between gap-3"><h1 className="text-2xl font-semibold">Pengajuan pengeluaran</h1>
      <button className="rounded-lg border border-slate-400 px-3 py-2 text-sm" onClick={reload}>Muat ulang</button></header>
    <p role="status" className="rounded-lg border border-amber-500/40 p-3 text-sm">Mode luring · Pilihan disimpan {new Date(options.savedAt).toLocaleString("id-ID")}. Pengajuan akan diperiksa saat koneksi pulih.</p>
    {message && <p role="status">{message}</p>}{error && <p role="alert">{error}</p>}
    <form onSubmit={submit} className="grid gap-3 rounded-xl border border-slate-400/40 p-4">
      <label>Unit organisasi<select required className="block w-full rounded-lg border border-slate-400 p-2" value={form.unitId} onChange={e => set("unitId", e.target.value)}>
        <option value="">Pilih unit</option>{options.units.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
      <label>Kategori<select required className="block w-full rounded-lg border border-slate-400 p-2" value={form.categoryReferenceId} onChange={e => set("categoryReferenceId", e.target.value)}>
        <option value="">Pilih kategori</option>{options.categories.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
      <label>Uraian<textarea required maxLength={1000} className="block w-full rounded-lg border border-slate-400 p-2" value={form.description} onChange={e => set("description", e.target.value)} /></label>
      <label>Nominal (Rp)<input required type="number" min="1" step="1" className="block w-full rounded-lg border border-slate-400 p-2" value={form.amount} onChange={e => set("amount", e.target.value)} /></label>
      <label>Tanggal<input required type="date" className="block w-full rounded-lg border border-slate-400 p-2" value={form.expenseDate} onChange={e => set("expenseDate", e.target.value)} /></label>
      <button disabled={busy || !options.units.length || !options.categories.length} className="rounded-lg bg-emerald-700 p-2 font-semibold text-white disabled:opacity-50">Antrekan pengajuan</button>
    </form>
    {queued.length > 0 && <section className="rounded-xl border border-slate-400/40 p-4">
      <h2 className="text-lg font-semibold">Pengajuan dalam antrean</h2>
      <ul className="divide-y divide-slate-400/30">{queued.map(item => <li key={item.id} className="py-2 text-sm">
        <p className="font-medium">{item.category} · {currency(item.amount)}</p>
        <p>{item.unit} · {item.date} · {item.state === "blocked" ? "Perlu ditinjau" : item.state === "leased" ? "Sedang dikirim" : "Menunggu pengiriman"}</p>
      </li>)}</ul>
    </section>}
  </main>;
}

export function SupabaseFinanceManager() {
  const { role, user } = useAuth();
  const isAdmin = role === "Admin" || role === "SuperAdmin";
  const canIssueBill = isRolePermissionAllowed(role, "finance.action.issue-bill", user?.modulePermissions);
  const canSubmitPayment = isRolePermissionAllowed(role, "finance.action.submit-payment", user?.modulePermissions);
  const canRequestExpense = isRolePermissionAllowed(role, "finance.action.submit-expense", user?.modulePermissions);
  const canReviewPayments = isRolePermissionAllowed(role, "finance.action.review-payment", user?.modulePermissions);
  const canManageWaiver = isRolePermissionAllowed(role, "finance.action.manage-waiver-policy", user?.modulePermissions);
  const canRequestWaiver = isRolePermissionAllowed(role, "finance.action.request-waiver", user?.modulePermissions);
  const canReviewWaiver = isRolePermissionAllowed(role, "finance.action.review-waiver", user?.modulePermissions);
  const canApproveExpenses = isRolePermissionAllowed(role, "finance.action.approve-expense", user?.modulePermissions);
  const canManageFinanceLock = isRolePermissionAllowed(role, "finance.action.manage-lock", user?.modulePermissions);
  const canExportFinanceLedger = isRolePermissionAllowed(role, "finance.action.export-ledger", user?.modulePermissions);
  const canReadFinanceLedger = isRolePermissionAllowed(role, "finance.tab.ledger", user?.modulePermissions)
    && isRolePermissionAllowed(role, "finance.field.ledger", user?.modulePermissions);
  const canReadAdminFinanceSummary = isRolePermissionAllowed(role, "finance.field.admin-summary", user?.modulePermissions);
  const canReadExpenseRequests = isRolePermissionAllowed(role, "finance.field.expense-requests", user?.modulePermissions);
  const canReadExpenseApprovalFields = isRolePermissionAllowed(role, "finance.field.expense-approval", user?.modulePermissions);
  const canReadPaymentProof = isRolePermissionAllowed(role, "finance.tab.bills", user?.modulePermissions)
    && isRolePermissionAllowed(role, "finance.field.student-billing", user?.modulePermissions)
    && isRolePermissionAllowed(role, "finance.field.payment-proof", user?.modulePermissions)
    && (role === "Walisantri" ? canSubmitPayment : canReviewPayments);
  const isParent = role === "Walisantri";
  const isSupportedRole = ["Admin", "SuperAdmin", "Walisantri", "Ustadz"].includes(role) || (role === "Pegawai" && canRequestExpense);
  const [snapshot, setSnapshot] = useState<Snapshot>(emptySnapshot);
  const [offlineBills, setOfflineBills] = useState<Awaited<ReturnType<typeof loadOfflineBills>>>(null);
  const [offlineExpenseOptions, setOfflineExpenseOptions] = useState<Awaited<ReturnType<typeof loadOfflineExpenseOptions>>>(null);
  const [offlineQuery, setOfflineQuery] = useState("");
  const [preferenceVersion, setPreferenceVersion] = useState(0);
  const refreshGeneration = useRef(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const [billSection, setBillSection] = useState("bills");
  const [extraSection, setExtraSection] = useState<"collections" | "references" | null>(null);
  const [tab, setTab] = useState<Tab>(isAdmin || isParent ? "bills" : "expenses");
  const [financeUnitFilter, setFinanceUnitFilter] = useState(FINANCE_ALL_UNITS);
  const [createType, setCreateType] = useState<"bill" | "expense" | null>(null);
  const [installmentOpen, setInstallmentOpen] = useState(false);
  const [billMode, setBillMode] = useState<"single" | "bulk">("single");
  const [billStudentIds, setBillStudentIds] = useState<string[]>([]);
  const [billForm, setBillForm] = useState({ studentId: "", feeTypeReferenceId: "", period: "", amount: "", dueDate: "", paymentType: "" });
  const [billDiscount, setBillDiscount] = useState({ amount: "", reason: "" });
  const [expenseForm, setExpenseForm] = useState({ categoryReferenceId: "", description: "", amount: "", unitId: "" });
  const expenseDateRef = useRef(today(user?.tenantTimeZone));
  const [paymentBill, setPaymentBill] = useState<Bill | null>(null);
  const [paymentFile, setPaymentFile] = useState<File | null>(null);
  const [paymentChannel, setPaymentChannel] = useState("BSI");
  const guardianReminders = useMemo(() => {
    if (!isParent || loading || error) return [];
    try { return buildGuardianBillReminders(snapshot.bills, today(user?.tenantTimeZone)); }
    catch { return []; }
  }, [isParent, loading, error, snapshot.bills, user?.tenantTimeZone]);

  const refresh = useCallback(async (allowOffline = false) => {
    const generation = ++refreshGeneration.current;
    let result: any;
    try {
      result = await requestFinance("/api/finance/snapshot", { signal: AbortSignal.timeout(15000) });
    } catch (error) {
      const unavailable = error instanceof TypeError || (error instanceof DOMException && error.name === "TimeoutError")
        || (error instanceof FinanceHttpError && [502, 503, 504].includes(error.status) && error.code !== "FEATURE_UNAVAILABLE");
      if (allowOffline && unavailable && user) {
        const [bills, expenses] = await Promise.all([
          canReadOfflineBills(user) ? loadOfflineBills(user).catch(() => null) : null,
          canQueueFinanceExpense(user) ? loadOfflineExpenseOptions(user).catch(() => null) : null,
        ]);
        if (generation !== refreshGeneration.current) return;
        if (bills || expenses) {
          setSnapshot(emptySnapshot); setOfflineBills(bills); setOfflineExpenseOptions(expenses); setError(""); return;
        }
      }
      if (allowOffline && unavailable && user && canReadOfflineBills(user)) {
        const saved = await loadOfflineBills(user).catch(() => null);
        if (generation !== refreshGeneration.current) return;
        if (saved) { setSnapshot(emptySnapshot); setOfflineBills(saved); setError(""); return; }
      }
      if (user && error instanceof FinanceHttpError
        && ([401, 403, 404].includes(error.status) || error.code === "FEATURE_UNAVAILABLE")) {
        await invalidateOfflineBills(user).catch(() => {});
        await clearOfflineExpenseOptions(user).catch(() => {});
      }
      if (generation !== refreshGeneration.current) return;
      setOfflineBills(null);
      setOfflineExpenseOptions(null);
      if (allowOffline) setSnapshot(emptySnapshot);
      throw error;
    }
    if (generation !== refreshGeneration.current) return;
    setOfflineBills(null);
    setOfflineExpenseOptions(null);
    setError("");
    setSnapshot({
      bills: Array.isArray(result.bills) ? result.bills : [],
      units: Array.isArray(result.units) ? result.units : [],
      expenses: Array.isArray(result.expenses) ? result.expenses : [],
      students: Array.isArray(result.students) ? result.students : [],
      ledger: Array.isArray(result.ledger) ? result.ledger : [],
      feeTypes: Array.isArray(result.feeTypes) ? result.feeTypes : [],
      expenseCategories: Array.isArray(result.expenseCategories) ? result.expenseCategories : [],
      financeLocked: result.financeLocked === true,
    });
    if (user && canReadOfflineBills(user) && Array.isArray(result.bills)) void saveOfflineBills(user, result.bills).catch(() => {});
    if (user && canQueueFinanceExpense(user)) {
      if (result.financeLocked === true) void clearOfflineExpenseOptions(user).catch(() => {});
      else if (Array.isArray(result.units) && Array.isArray(result.expenseCategories))
        void saveOfflineExpenseOptions(user, result.units, result.expenseCategories).catch(() => {});
    }
  }, [user]);

  useEffect(() => {
    let active = true;
    setLoading(true); setError("");
    refresh(true)
      .catch((loadError: any) => { if (active) setError(toERPUserMessage(loadError, "Data keuangan belum dapat dimuat.")); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; refreshGeneration.current++; };
  }, [refresh, preferenceVersion]);

  useEffect(() => {
    const reload = () => { void refresh(true).catch(e => setError(toERPUserMessage(e, "Data keuangan belum dapat dimuat."))); };
    const preference = () => setPreferenceVersion(v => v + 1);
    window.addEventListener("online", reload); window.addEventListener("erp4:service-online", reload);
    window.addEventListener("offline", reload); window.addEventListener("erp4:service-offline", reload);
    window.addEventListener(OFFLINE_PREF_CHANGED, preference);
    return () => {
      window.removeEventListener("online", reload); window.removeEventListener("erp4:service-online", reload);
      window.removeEventListener("offline", reload); window.removeEventListener("erp4:service-offline", reload);
      window.removeEventListener(OFFLINE_PREF_CHANGED, preference);
    };
  }, [refresh]);
  useEffect(() => {
    if (!offlineBills && !offlineExpenseOptions) return;
    const timer = window.setInterval(() => { void refresh(true).catch(e => setError(toERPUserMessage(e, "Data keuangan belum dapat dimuat."))); }, 30000);
    return () => window.clearInterval(timer);
  }, [offlineBills, offlineExpenseOptions, refresh]);

  useEffect(() => {
    if (role === "Walisantri") setTab("bills");
    else if (role === "Ustadz" || role === "Pegawai") setTab("expenses");
  }, [role]);

  useEffect(() => {
    setFinanceUnitFilter(FINANCE_ALL_UNITS);
  }, [user?.tenantId, user?.uid]);

  useEffect(() => {
    if (!snapshot.units.length) {
      if (expenseForm.unitId) setExpenseForm((current) => ({ ...current, unitId: "" }));
      return;
    }
    if (!snapshot.units.some((unit) => unit.id === expenseForm.unitId)) {
      setExpenseForm((current) => ({ ...current, unitId: snapshot.units[0].id }));
    }
  }, [snapshot.units, expenseForm.unitId]);

  const unitFilterOptions = useMemo(() => getFinanceUnitFilterOptions(
    snapshot.units,
    [...snapshot.bills, ...snapshot.expenses, ...snapshot.ledger],
  ), [snapshot.units, snapshot.bills, snapshot.expenses, snapshot.ledger]);
  const visibleBills = useMemo(() => filterFinanceRowsByUnit(snapshot.bills, financeUnitFilter), [snapshot.bills, financeUnitFilter]);
  const visibleExpenses = useMemo(() => filterFinanceRowsByUnit(snapshot.expenses, financeUnitFilter), [snapshot.expenses, financeUnitFilter]);
  const visibleLedger = useMemo(() => filterFinanceRowsByUnit(snapshot.ledger, financeUnitFilter), [snapshot.ledger, financeUnitFilter]);
  const selectedUnitLabel = unitFilterOptions.find((option) => option.id === financeUnitFilter)?.label || "Semua unit";

  const totals = useMemo(() => {
    const billed = visibleBills.reduce((sum, item) => sum + (item.status === "waived" ? 0 : item.amount), 0);
    const collected = visibleBills.reduce((sum, item) => sum + item.paidAmount, 0);
    const approvedExpenses = visibleExpenses.filter((item) => item.status === "approved").reduce((sum, item) => sum + item.amount, 0);
    return { billed, collected, outstanding: Math.max(0, billed - collected), approvedExpenses };
  }, [visibleBills, visibleExpenses]);

  const showToast = (message: string) => { setToast(message); window.setTimeout(() => setToast(""), 4000); };

  const refreshAfterMutation = async (successMessage: string) => {
    showToast(successMessage);
    try {
      await refresh();
    } catch {
      setError("Perubahan sudah tersimpan, tetapi daftar belum berhasil dimuat. Gunakan tombol Muat ulang.");
    }
  };

  const submitBill = async (event: React.FormEvent) => {
    event.preventDefault(); setSaving(true); setError("");
    try {
      const ids = billMode === "bulk" ? [...new Set(billStudentIds)] : [billForm.studentId];
      if (!ids.length || ids.length > 500 || ids.some((id) => !snapshot.students.some((student) => student.id === id))) throw new Error("Pilih 1–500 santri aktif.");
      if (billDiscount.reason && (!Number.isSafeInteger(Number(billDiscount.amount)) || Number(billDiscount.amount) <= 0 || Number(billDiscount.amount) >= Number(billForm.amount))) throw new Error("Potongan harus lebih dari nol dan lebih kecil dari nominal tagihan.");
      const batch = { ...(billDiscount.reason ? { discount: { amount: Number(billDiscount.amount), reason: billDiscount.reason } } : {}), items: ids.map((studentId) => ({ studentId, feeTypeReferenceId: billForm.feeTypeReferenceId, period: billForm.period.trim(), amount: Number(billForm.amount), dueDate: billForm.dueDate, paymentType: billForm.paymentType })) };
      const result = await runIdempotentFinanceMutation<{ created?: number; skipped?: number }>("create-bills", user?.tenantId || "", user?.uid || "", batch, (clientRequestId) =>
        requestFinance("/api/finance/bills", { method: "POST", body: JSON.stringify({ batch: { ...batch, clientRequestId } }) }));
      setBillDiscount({ amount: "", reason: "" });
      setCreateType(null); setBillStudentIds([]); setBillMode("single"); setBillForm({ studentId: "", feeTypeReferenceId: "", period: "", amount: "", dueDate: "", paymentType: "" }); await refreshAfterMutation("Tagihan diterbitkan: " + Number(result.created || 0) + ". Sudah ada: " + Number(result.skipped || 0) + ".");
    } catch (saveError: any) { setError(toERPUserMessage(saveError, "Tagihan belum dapat diterbitkan.")); }
    finally { setSaving(false); }
  };

  const submitInstallments = async (items: ReturnType<typeof buildFinanceInstallments>) => {
    setSaving(true);
    try {
      const result = await runIdempotentFinanceMutation<{ created?: number; skipped?: number }>(
        "create-installment-bills", user?.tenantId || "", user?.uid || "", items, (clientRequestId) =>
          requestFinance("/api/finance/installments", { method: "POST", body: JSON.stringify({ batch: { items, clientRequestId } }) }));
      setInstallmentOpen(false);
      await refreshAfterMutation("Tagihan cicilan diterbitkan: " + Number(result.created || 0) + ". Sudah ada: " + Number(result.skipped || 0) + ".");
    } finally { setSaving(false); }
  };

  const submitExpense = async (event: React.FormEvent) => {
    event.preventDefault(); setSaving(true); setError("");
    try {
      const expense = {
        categoryReferenceId: expenseForm.categoryReferenceId, description: expenseForm.description.trim(),
        amount: Number(expenseForm.amount), unitId: expenseForm.unitId, expenseDate: expenseDateRef.current,
      };
      let queued = false;
      await runIdempotentFinanceMutation("create-expense", user?.tenantId || "", user?.uid || "", expense, async (clientRequestId) => {
        try {
          if (!serviceIsOnline()) throw new TypeError("Offline");
          return await requestFinance("/api/finance/expenses", { method: "POST", signal: AbortSignal.timeout(20000),
            body: JSON.stringify({ expense: { ...expense, clientRequestId } }) });
        } catch (e) {
          const unavailable = e instanceof TypeError || (e instanceof DOMException && e.name === "TimeoutError")
            || (e instanceof FinanceHttpError && [502, 503, 504].includes(e.status) && e.code !== "FEATURE_UNAVAILABLE");
          const options = user && unavailable ? await loadOfflineExpenseOptions(user).catch(() => null) : null;
          if (!user || !options?.units.some(x => x.id === expense.unitId)
            || !options.categories.some(x => x.id === expense.categoryReferenceId)) throw e;
          await queueFinanceExpense(user, clientRequestId, expense); queued = true;
          return null;
        }
      });
      setCreateType(null); setExpenseForm({ categoryReferenceId: "", description: "", amount: "", unitId: snapshot.units[0]?.id || "" });
      expenseDateRef.current = today(user?.tenantTimeZone);
      if (queued) { setToast("Pengajuan masuk antrean lokal dan akan dikirim saat layanan tersedia."); await refresh(true).catch(() => {}); }
      else await refreshAfterMutation("Pengajuan pengeluaran tersimpan untuk diperiksa.");
    } catch (saveError: any) { setError(toERPUserMessage(saveError, "Pengajuan pengeluaran gagal disimpan.")); }
    finally { setSaving(false); }
  };

  const reviewBill = async (bill: Bill, action: "settle" | "reject") => {
    const methodOrReason = action === "settle" ? (bill.status === "verification" ? "Transfer manual" : "Tunai Kasir") : window.prompt("Alasan penolakan bukti pembayaran:")?.trim() || "";
    if (!methodOrReason) return;
    if (action === "settle" && !window.confirm(`Catat pelunasan ${bill.santriName} sebesar ${currency(bill.amount - bill.paidAmount)}?`)) return;
    setSaving(true); setError("");
    try {
      const review = { billId: bill.id, action, methodOrReason };
      await runIdempotentFinanceMutation("review-bill", user?.tenantId || "", user?.uid || "", review, (clientRequestId) =>
        requestFinance("/api/finance/bills/review", { method: "POST", body: JSON.stringify({ review: { ...review, clientRequestId } }) }));
      await refreshAfterMutation(action === "settle" ? "Pembayaran disahkan dan masuk ledger." : "Bukti ditolak dan alasan dicatat.");
    } catch (reviewError: any) { setError(toERPUserMessage(reviewError, "Keputusan tagihan belum dapat disimpan.")); }
    finally { setSaving(false); }
  };

  const reviewExpense = async (expense: Expense, action: "approve" | "reject") => {
    const rejectionReason = action === "reject" ? window.prompt("Alasan penolakan pengeluaran:")?.trim() || "" : "";
    if (action === "reject" && !rejectionReason) return;
    if (action === "approve" && !window.confirm(`Setujui pengeluaran ${currency(expense.amount)} untuk ${expense.description}?`)) return;
    setSaving(true); setError("");
    try {
      const review = { expenseId: expense.id, action, rejectionReason };
      await runIdempotentFinanceMutation("review-expense", user?.tenantId || "", user?.uid || "", review, (clientRequestId) =>
        requestFinance("/api/finance/expenses/review", { method: "POST", body: JSON.stringify({ review: { ...review, clientRequestId } }) }));
      await refreshAfterMutation(action === "approve" ? "Pengeluaran disetujui dan masuk ledger." : "Pengeluaran ditolak.");
    } catch (reviewError: any) { setError(toERPUserMessage(reviewError, "Keputusan pengeluaran gagal disimpan.")); }
    finally { setSaving(false); }
  };

  const toggleLock = async () => {
    const locked = !snapshot.financeLocked;
    if (!window.confirm(locked ? "Tutup buku keuangan pesantren?" : "Buka kembali buku keuangan pesantren?")) return;
    setSaving(true); setError("");
    try {
      const change = { locked };
      await runIdempotentFinanceMutation("set-book-lock", user?.tenantId || "", user?.uid || "", change, (clientRequestId) =>
        requestFinance("/api/finance/lock", { method: "POST", body: JSON.stringify({ lock: { ...change, clientRequestId } }) }));
      await refreshAfterMutation(locked ? "Buku keuangan ditutup." : "Buku keuangan dibuka.");
    } catch (lockError: any) { setError(toERPUserMessage(lockError, "Status buku gagal disimpan.")); }
    finally { setSaving(false); }
  };

  const uploadProof = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!paymentBill || !paymentFile) { setError("Pilih bukti pembayaran terlebih dahulu."); return; }
    setSaving(true); setError("");
    try {
      if (!globalThis.crypto?.subtle) throw new Error("Peramban ini tidak mendukung pemeriksaan keamanan berkas.");
      const fileDigest = await crypto.subtle.digest("SHA-256", await paymentFile.arrayBuffer());
      const fileSha256 = Array.from(new Uint8Array(fileDigest), (byte) => byte.toString(16).padStart(2, "0")).join("");
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => typeof reader.result === "string" ? resolve(reader.result) : reject(new Error("Berkas tidak dapat dibaca."));
        reader.onerror = () => reject(new Error("Berkas tidak dapat dibaca."));
        reader.readAsDataURL(paymentFile);
      });
      const base64 = dataUrl.slice(dataUrl.indexOf(",") + 1);
      const identity = { billingId: paymentBill.id, fileName: paymentFile.name, mimeType: paymentFile.type, payChannel: paymentChannel, fileSha256 };
      await runIdempotentFinanceMutation("payment-proof", user?.tenantId || "", user?.uid || "", identity, (clientRequestId) =>
        requestFinance("/api/finance/payment-proofs", { method: "POST", body: JSON.stringify({ billingId: paymentBill.id, fileName: paymentFile.name, mimeType: paymentFile.type, base64, payChannel: paymentChannel, clientRequestId }) }));
      setPaymentBill(null); setPaymentFile(null); await refreshAfterMutation("Bukti pembayaran terkirim untuk verifikasi.");
    } catch (uploadError: any) { setError(toERPUserMessage(uploadError, "Bukti pembayaran belum dapat diunggah.")); }
    finally { setSaving(false); }
  };

  const openProof = async (bill: Bill) => {
    const proofWindow = window.open("about:blank", "_blank");
    if (!proofWindow) { setError("Izinkan pop-up agar bukti transfer dapat dibuka."); return; }
    proofWindow.opener = null;
    try {
      const token = await getAccessToken();
      const response = await fetch("/api/finance/payment-proofs/" + encodeURIComponent(bill.id), { headers: { Authorization: "Bearer " + token }, cache: "no-store" });
      if (!response.ok) { const payload = await response.json().catch(() => ({})); throw new Error(payload.error || "Bukti transfer tidak dapat diakses."); }
      const objectUrl = URL.createObjectURL(await response.blob());
      proofWindow.location.replace(objectUrl); window.setTimeout(() => URL.revokeObjectURL(objectUrl), 5 * 60 * 1000);
    } catch (openError: any) { proofWindow.close(); setError(toERPUserMessage(openError, "Bukti transfer tidak dapat diakses.")); }
  };

  const exportLedger = () => {
    if (!canExportFinanceLedger || !isRolePermissionAllowed(role, "finance.field.ledger", user?.modulePermissions)) {
      setError("Anda tidak memiliki akses untuk mengekspor buku besar.");
      return;
    }
    const rows = [["Tanggal", "Jenis", "Unit", "Deskripsi", "Nominal", "Metode", "Kuitansi"], ...visibleLedger.map((item) => [item.date, item.type === "custodial_inflow" ? "Titipan diterima" : item.type === "custodial_release" ? "Titipan digunakan" : item.type === "income" ? "Pemasukan" : "Pengeluaran", item.unitName || "", item.description, String(item.amount), item.paymentMethod || "", item.receiptNo || ""])];
    const csv = rows.map((row) => row.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a"); link.href = url; link.download = `ledger-finance-${today(user?.tenantTimeZone)}.csv`; link.click(); URL.revokeObjectURL(url);
  };

  const canSeeBills = isRolePermissionAllowed(role, "finance.field.student-billing", user?.modulePermissions);
  const financeTabs = [
    ...(isRolePermissionAllowed(role, "finance.tab.gateway", user?.modulePermissions) && isRolePermissionAllowed(role, "finance.action.create-gateway-payment", user?.modulePermissions) && canSeeBills ? [{ id: "gateway" as const, label: "Gateway Pembayaran" }] : []),
    ...(canSeeBills ? [{ id: "bills" as const, label: "Tagihan" }] : []),
    ...(canReadExpenseRequests ? [{ id: "expenses" as const, label: "Pengeluaran" }] : []),
    ...(isRolePermissionAllowed(role, "finance.tab.ledger", user?.modulePermissions) && isRolePermissionAllowed(role, "finance.field.ledger", user?.modulePermissions) ? [{ id: "ledger" as const, label: "Buku Besar" }] : []),
  ].filter((item) => isRolePermissionAllowed(role, `finance.tab.${item.id}`, user?.modulePermissions));
  const effectiveFinanceTab = financeTabs.some((item) => item.id === tab) ? tab : (financeTabs[0]?.id || "bills");

  const billSections = [
    { id: "bills", label: "Daftar Tagihan" },
    ...(isAdmin && canSeeBills && canReviewPayments ? [{ id: "cashier", label: "Loket Pembayaran" }] : []),
    ...(isAdmin && (canManageWaiver || canRequestWaiver || canReviewWaiver) ? [{ id: "waivers", label: "Pembebasan Tagihan" }] : []),
    ...(isAdmin && canExportFinanceLedger && canSeeBills ? [
      { id: "aging", label: "Laporan Umur Tagihan" }, { id: "discounts", label: "Laporan Potongan dan Beasiswa" }
    ] : []),
    ...(isAdmin && canExportFinanceLedger && canReadFinanceLedger && canSeeBills ? [{ id: "student-statement", label: "Mutasi Tagihan per Santri" }] : []),
    ...(isAdmin && canSeeBills && isRolePermissionAllowed(role, "finance.tab.bills", user?.modulePermissions)
      && (isRolePermissionAllowed(role, "finance.action.schedule-bill-email", user?.modulePermissions)
        || isRolePermissionAllowed(role, "finance.action.schedule-bill-portal", user?.modulePermissions)) ? [{ id: "reminders", label: "Pengingat Tagihan" }] : []),
  ];
  const activeBillSection = billSections.some(item => item.id === billSection) ? billSection : "bills";
  const canShowCollections = isAdmin && canExportFinanceLedger && canSeeBills && financeTabs.some(item => item.id === "ledger");
  const effectiveExtra = extraSection === "collections" && canShowCollections ? "collections"
    : extraSection === "references" && isAdmin ? "references" : null;
  const billSectionGroups: Record<string, string> = {
    bills: "Tagihan", waivers: "Tagihan", reminders: "Tagihan",
    cashier: "Pembayaran", aging: "Laporan", discounts: "Laporan", "student-statement": "Laporan",
  };
  const financeSections = [...financeTabs.flatMap(item => item.id === "bills"
    ? billSections.map(section => ({ ...section, group: billSectionGroups[section.id] }))
    : [{ ...item, group: item.id === "gateway" ? "Pembayaran" : item.id === "ledger" ? "Buku & Rekonsiliasi" : "Pengeluaran" }]),
    ...(canShowCollections ? [{ id: "collections", label: "Laporan Penerimaan", group: "Laporan" }] : []),
    ...(isAdmin ? [{ id: "references", label: "Pengaturan Referensi", group: "Pengaturan" }] : [])]
    .sort((a, b) => ["Tagihan", "Pembayaran", "Pengeluaran", "Buku & Rekonsiliasi", "Laporan", "Pengaturan"].indexOf(a.group)
      - ["Tagihan", "Pembayaran", "Pengeluaran", "Buku & Rekonsiliasi", "Laporan", "Pengaturan"].indexOf(b.group));
  const activeFinanceSection = effectiveExtra || (effectiveFinanceTab === "bills" ? activeBillSection : effectiveFinanceTab);
  const selectFinanceSection = (id: string) => {
    if (id === "collections" || id === "references") { setExtraSection(id); return; }
    setExtraSection(null);
    if (billSections.some(item => item.id === id)) { setTab("bills"); setBillSection(id); }
    else setTab(id as Tab);
  };
  if (!isSupportedRole) return <main className="mx-auto max-w-5xl rounded-xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/20 dark:text-amber-100">Akses Keuangan tidak diberikan untuk akun ini.</main>;
  if (offlineExpenseOptions && user && canQueueFinanceExpense(user) && (!offlineBills || tab === "expenses")) {
    return <>
      {offlineBills && <button className="mb-3 rounded-lg border border-slate-400 px-3 py-2 text-sm" onClick={() => setTab("bills")}>Lihat tagihan tersimpan</button>}
      <OfflineExpenseRequests key={user.uid} user={user} options={offlineExpenseOptions}
        reload={() => void refresh(true).catch(e => setError(toERPUserMessage(e, "Data belum dapat dimuat.")))} />
    </>;
  }
  if (offlineBills && user && canReadOfflineBills(user) && offlineBills.access === offlineBillAccess(user)) {
    const term = offlineQuery.trim().toLocaleLowerCase("id-ID");
    const rows = offlineBills.bills.filter(b => !term || [b.santriName, b.type, b.period, b.unitName]
      .some(value => value.toLocaleLowerCase("id-ID").includes(term)));
    return <main className="mx-auto max-w-7xl space-y-4 pb-10">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Tagihan tersimpan</h1>
        <button type="button" className="rounded-lg border border-slate-400 px-3 py-2 text-sm" onClick={() => void refresh(true).catch(e => setError(toERPUserMessage(e, "Tagihan belum dapat dimuat.")))}>Muat ulang</button>
      </header>
      {offlineExpenseOptions && canQueueFinanceExpense(user) && <button className="rounded-lg border border-slate-400 px-3 py-2 text-sm"
        onClick={() => setTab("expenses")}>Ajukan pengeluaran</button>}
      <p role="status" className="rounded-lg border border-amber-500/40 p-3 text-sm">Mode baca luring · Disimpan {new Date(offlineBills.savedAt).toLocaleString("id-ID")}. Status dapat berubah. Pembayaran, bukti, dan perubahan memerlukan koneksi.{offlineBills.partial && " Daftar ini sebagian."}</p>
      <input aria-label="Cari tagihan tersimpan" placeholder="Cari santri, jenis atau periode" value={offlineQuery} onChange={e => setOfflineQuery(e.target.value)}
        className="w-full rounded-lg border border-slate-400 bg-transparent px-3 py-2 text-sm" />
      <div className="overflow-x-auto rounded-xl border border-slate-400/40"><table className="w-full text-left text-sm">
        <thead><tr>{["Santri", "Tagihan", "Periode", "Nominal", "Dibayar", "Status", "Jatuh tempo"].map(h => <th key={h} className="p-3">{h}</th>)}</tr></thead>
        <tbody>{rows.map(b => <tr key={b.id} className="border-t border-slate-400/30"><td className="p-3">{b.santriName}</td><td className="p-3">{b.type}</td>
          <td className="p-3">{b.period}</td><td className="p-3">{currency(b.amount)}</td><td className="p-3">{currency(b.paidAmount)}</td>
          <td className="p-3">{statusText(b.status)}</td><td className="p-3">{b.dueDate || "—"}</td></tr>)}</tbody>
      </table>{!rows.length && <p className="p-4 text-sm">Tidak ada tagihan yang cocok dalam salinan tersimpan.</p>}</div>
      {error && <p role="alert">{error}</p>}
    </main>;
  }

  return (
    <main className="mx-auto max-w-7xl space-y-6 pb-10">
      <header className="flex flex-col gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-end sm:justify-between dark:border-slate-800">
        <div><div className="mb-2 inline-flex rounded-lg bg-emerald-50 p-2.5 dark:bg-emerald-950/40"><Wallet className="h-5 w-5 text-emerald-700 dark:text-emerald-300" /></div><h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">Finance</h1><p className="mt-1 text-sm text-slate-500">Kelola tagihan, pengajuan, verifikasi, dan buku besar pesantren dari modul ini.</p></div>
        <div className="flex flex-wrap gap-2">{!effectiveExtra && canIssueBill && effectiveFinanceTab === "bills" && activeBillSection === "bills" && <button onClick={() => { setError(""); setBillMode("single"); setBillStudentIds([]); setCreateType("bill"); }} className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700"><Plus className="h-4 w-4" /> Terbitkan tagihan</button>}{!effectiveExtra && canRequestExpense && effectiveFinanceTab === "expenses" && <button onClick={() => { expenseDateRef.current = today(user?.tenantTimeZone); setError(""); setCreateType("expense"); }} className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700"><Plus className="h-4 w-4" /> Ajukan pengeluaran</button>}{canManageFinanceLock && <button onClick={() => void toggleLock()} disabled={saving} className={`inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium ${snapshot.financeLocked ? "border-amber-300 text-amber-800 hover:bg-amber-50 dark:border-amber-700 dark:text-amber-200" : "border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"}`}>{snapshot.financeLocked ? <LockOpen className="h-4 w-4" /> : <Lock className="h-4 w-4" />}{snapshot.financeLocked ? "Buka buku" : "Tutup buku"}</button>}<button onClick={() => { setLoading(true); setError(""); void refresh().catch((e: any) => setError(toERPUserMessage(e, "Data belum dapat dimuat."))).finally(() => setLoading(false)); }} aria-label="Muat ulang Finance" className="rounded-lg border border-slate-200 p-2 text-slate-500 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"><RefreshCw className="h-4 w-4" /></button></div>
      </header>

      {guardianReminders.length > 0 && <div role="status" className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200">Pengingat tagihan · {guardianReminders.filter(r => r.phase === "overdue").length} melewati jatuh tempo, {guardianReminders.filter(r => r.phase === "due_today").length} jatuh tempo hari ini, dan {guardianReminders.filter(r => r.phase === "due_soon").length} jatuh tempo dalam 3 hari. Periksa daftar tagihan di bawah.</div>}

      {snapshot.financeLocked && <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/20 dark:text-amber-200"><Lock className="h-4 w-4" /> Buku keuangan pesantren ditutup. Pengajuan dan perubahan tagihan ditolak sampai Admin membukanya kembali.</div>}
      {error && <div role="alert" className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-200"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />{error}</div>}
      {toast && <div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200">{toast}</div>}
      <ERPSectionNavigation label="Finance" items={financeSections} value={activeFinanceSection} onChange={selectFinanceSection}>
      {effectiveExtra === "references" && <SupabaseModuleReferenceSettings domains={["finance_fee_type", "finance_expense_category"]} />}
      {effectiveExtra === "collections" && !loading && !error &&
        <FinanceCollectionReport ledger={visibleLedger} bills={snapshot.bills} date={today(user?.tenantTimeZone)}
          timeZone={user?.tenantTimeZone} unit={selectedUnitLabel} />}
      {!effectiveExtra && <>
      {!loading && !error && isAdmin && canSeeBills && effectiveFinanceTab === "bills" && activeBillSection === "cashier" &&
        canReviewPayments && <FinanceCashier bills={visibleBills} locked={snapshot.financeLocked}
        institution={user?.tenantName || "Pesantren"} timeZone={user?.tenantTimeZone}
        record={async payment => {
          const result = await runIdempotentFinanceMutation<{ receiptNo: string; remaining: number }>(
            "bill-installment", user?.tenantId || "", user?.uid || "", payment, clientRequestId =>
              requestFinance("/api/finance/bills/installment-payment", { method: "POST", body: JSON.stringify({ payment: { ...payment, clientRequestId } }) }));
          void refresh();
          return result;
        }} history={billId => requestFinance("/api/finance/bills/installment-payment?billId=" + encodeURIComponent(billId))}
        settle={async payment => {
          const result = await runIdempotentFinanceMutation("cashier", user?.tenantId || "", user?.uid || "", payment, clientRequestId =>
            requestFinance("/api/finance/bills/cashier", { method: "POST", body: JSON.stringify({ cashier: { ...payment, clientRequestId } }) }));
          void refresh();
          return result;
        }} />}
      {!loading && !error && isAdmin && canSeeBills && effectiveFinanceTab === "bills" && activeBillSection === "reminders" &&
        isRolePermissionAllowed(role, "finance.action.schedule-bill-portal", user?.modulePermissions) &&
        <FinanceBillPortalSchedule bills={visibleBills} timeZone={normalizeTenantTimeZone(user?.tenantTimeZone)} request={requestFinance} />}
      {!loading && !error && isAdmin && canSeeBills && effectiveFinanceTab === "bills" && activeBillSection === "reminders" &&
        isRolePermissionAllowed(role, "finance.tab.bills", user?.modulePermissions) &&
        isRolePermissionAllowed(role, "finance.action.schedule-bill-email", user?.modulePermissions) &&
        <FinanceBillEmailSchedule bills={visibleBills} timeZone={normalizeTenantTimeZone(user?.tenantTimeZone)} request={requestFinance} />}
      {!loading && isAdmin && effectiveFinanceTab === "bills" && activeBillSection === "waivers" && (canManageWaiver || canRequestWaiver || canReviewWaiver) &&
        <FinanceWaiverManager bills={visibleBills} fees={snapshot.feeTypes} actor={user?.uid} manage={canManageWaiver}
          submit={canRequestWaiver} review={canReviewWaiver} locked={snapshot.financeLocked} request={requestFinance} onChanged={refresh} />}

      {isAdmin && canExportFinanceLedger && canSeeBills && effectiveFinanceTab === "bills" && activeBillSection === "aging" && !loading && !error &&
        <FinanceReceivableAging bills={visibleBills} date={today(user?.tenantTimeZone)} unit={selectedUnitLabel}
          ledger={canReadFinanceLedger ? snapshot.ledger : undefined} timeZone={normalizeTenantTimeZone(user?.tenantTimeZone)} />}
      {isAdmin && canExportFinanceLedger && canSeeBills && effectiveFinanceTab === "bills" && activeBillSection === "discounts" && !loading && !error &&
        <FinanceDiscountReport bills={visibleBills} date={today(user?.tenantTimeZone)} unit={selectedUnitLabel} />}
      {isAdmin && canExportFinanceLedger && canReadFinanceLedger && canSeeBills && effectiveFinanceTab === "bills" && activeBillSection === "student-statement" && !loading && !error &&
        <FinanceStudentStatement bills={visibleBills} ledger={snapshot.ledger} date={today(user?.tenantTimeZone)}
          timeZone={normalizeTenantTimeZone(user?.tenantTimeZone)} unit={selectedUnitLabel} />}

      {canReadAdminFinanceSummary && effectiveFinanceTab === "bills" && activeBillSection === "bills" && (loading
        ? <ERPLoadingSkeleton variant="metrics" label="Memuat ringkasan keuangan…" rows={4} />
        : <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{[
        { label: "Total tagihan", value: totals.billed, icon: ArrowUpRight },
        { label: "Terkumpul", value: totals.collected, icon: CheckCircle2 },
        { label: "Sisa tagihan", value: totals.outstanding, icon: ArrowDownRight },
        { label: "Pengeluaran disetujui", value: totals.approvedExpenses, icon: Wallet },
      ].map(({ label, value, icon: Icon }) => <div key={label} className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"><div className="flex items-center justify-between"><p className="text-sm font-medium text-slate-500">{label}</p><Icon className="h-4 w-4 text-slate-400" /></div><p className="mt-3 text-2xl font-semibold text-slate-900 dark:text-white">{currency(value)}</p></div>)}</section>)}

      {(effectiveFinanceTab !== "bills" || activeBillSection === "bills") && <section className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 p-3 dark:border-slate-800">

          {canIssueBill && effectiveFinanceTab === "bills" && !snapshot.financeLocked && <div className="flex justify-end">
            <button type="button" onClick={() => setInstallmentOpen(true)} className="rounded-lg border border-emerald-600 px-4 py-2 text-sm font-medium text-emerald-700 dark:text-emerald-400">Terbitkan cicilan</button>
          </div>}
          {installmentOpen && canIssueBill && <FinanceInstallmentForm students={snapshot.students} fees={snapshot.feeTypes} saving={saving} onClose={() => setInstallmentOpen(false)} onSubmit={submitInstallments} />}
          <div className="flex flex-wrap items-center gap-3">
            {isAdmin && <label className="flex items-center gap-2 text-xs font-medium text-slate-500">Tampilkan unit<select aria-label="Filter keuangan menurut unit" value={financeUnitFilter} onChange={(event) => setFinanceUnitFilter(event.target.value)} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">{unitFilterOptions.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}</select></label>}
            <span className="text-xs text-slate-400">{isAdmin ? `Unit: ${selectedUnitLabel}` : "Sumber: pesantren"}</span>
          </div>
        </div>
        {loading ? <div className="p-4"><ERPLoadingSkeleton variant="list" label="Memuat data keuangan…" rows={5} /></div> : effectiveFinanceTab === "gateway" ? <FinancePaymentGateway bills={visibleBills} locked={snapshot.financeLocked} /> : effectiveFinanceTab === "bills" ? (visibleBills.length ? <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500 dark:bg-slate-950/40"><tr><th className="p-4">Santri / calon santri</th><th className="p-4">Tagihan</th><th className="p-4">Periode</th><th className="p-4 text-right">Nominal</th><th className="p-4">Status</th><th className="p-4 text-right">Aksi</th></tr></thead><tbody className="divide-y divide-slate-200 dark:divide-slate-800">{visibleBills.map((bill) => <tr key={bill.id}><td className="p-4"><div className="font-medium text-slate-900 dark:text-white">{bill.santriName}</div><div className="text-xs text-slate-500">{bill.isCandidate ? "Calon santri · tagihan PPDB" : bill.grade || "—"}</div>{isAdmin && <div className="mt-1 text-xs text-slate-500">{bill.unitName || "Belum dipetakan"}</div>}</td><td className="p-4 text-slate-700 dark:text-slate-300">{bill.type}</td><td className="p-4 text-slate-500">{bill.period}{bill.dueDate && <div className="text-xs text-slate-500">Jatuh tempo {bill.dueDate}</div>}</td><td className="p-4 text-right font-medium text-slate-800 dark:text-slate-200">{currency(bill.amount)}{bill.discount && <div className="text-xs font-normal text-slate-500">{bill.discount.reason === "scholarship" ? "Beasiswa" : "Diskon"} {currency(bill.discount.amount)} dari {currency(bill.discount.grossAmount)}</div>}{bill.paidAmount > 0 && <div className="text-xs text-slate-500">Dibayar {currency(bill.paidAmount)}</div>}</td><td className="p-4"><span className={`rounded-full px-2.5 py-1 text-xs font-medium ${bill.status === "paid" ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300" : bill.status === "verification" ? "bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300" : "bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-200"}`}>{statusText(bill.status)}</span>{bill.rejectionReason && <div className="mt-1 max-w-56 text-xs text-rose-600">{bill.rejectionReason}</div>}</td><td className="p-4 text-right"><div className="flex justify-end gap-2">{canReadPaymentProof && <FinanceBillReceipt bill={bill} institution={user?.tenantName || "Pesantren"} timeZone={user?.tenantTimeZone} />}{canReadPaymentProof && bill.proofAvailable && <button onClick={() => void openProof(bill)} title="Lihat bukti" className="rounded-md border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 dark:border-white/10 dark:text-slate-300"><FileCheck2 className="h-4 w-4" /></button>}{canSubmitPayment && ["unpaid", "partial"].includes(bill.status) && <button disabled={saving || snapshot.financeLocked} onClick={() => { setPaymentBill(bill); setPaymentFile(null); setError(""); }} className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"><Upload className="h-3.5 w-3.5" /> Bayar</button>}{canReviewPayments && ["unpaid", "partial", "verification"].includes(bill.status) && <><button disabled={saving || snapshot.financeLocked} onClick={() => void reviewBill(bill, "settle")} className="rounded-md border border-emerald-200 px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-50 disabled:opacity-50 dark:border-emerald-500/20 dark:text-emerald-300">{bill.status === "verification" ? "Setujui" : "Tunai"}</button>{bill.status === "verification" && <button disabled={saving || snapshot.financeLocked} onClick={() => void reviewBill(bill, "reject")} className="rounded-md border border-rose-200 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50 dark:border-rose-500/20 dark:text-rose-300">Tolak</button>}</>}</div></td></tr>)}</tbody></table></div> : <div className="p-12 text-center"><Wallet className="mx-auto h-8 w-8 text-slate-300" /><p className="mt-3 font-medium text-slate-800 dark:text-slate-200">{financeUnitFilter === FINANCE_ALL_UNITS ? "Belum ada tagihan" : "Tidak ada tagihan untuk unit ini"}</p><p className="mt-1 text-sm text-slate-500">{isParent ? "Tagihan PPDB akan tampil di sini setelah email Wali terverifikasi." : "Admin dapat menerbitkan tagihan dari tombol di atas."}</p></div>)
          : effectiveFinanceTab === "expenses" ? (visibleExpenses.length ? <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500 dark:bg-slate-950/40"><tr><th className="p-4">Uraian</th><th className="p-4">Unit / Bagian / Kategori</th><th className="p-4">Pengaju</th><th className="p-4 text-right">Nominal</th><th className="p-4">Status</th>{canApproveExpenses && <th className="p-4 text-right">Aksi</th>}</tr></thead><tbody className="divide-y divide-slate-200 dark:divide-slate-800">{visibleExpenses.map((expense) => <tr key={expense.id}><td className="p-4"><div className="font-medium text-slate-900 dark:text-white">{expense.description}</div><div className="text-xs text-slate-500">{expense.date}</div>{expense.rejectionReason && <div className="mt-1 text-xs text-rose-600">{expense.rejectionReason}</div>}</td><td className="p-4 text-slate-600 dark:text-slate-300">{expense.unitName}<div className="text-xs text-slate-500">{expense.department} · {expense.category}</div></td><td className="p-4 text-slate-600 dark:text-slate-300">{expense.requester}</td><td className="p-4 text-right font-medium">{currency(expense.amount)}</td><td className="p-4"><span className={`rounded-full px-2.5 py-1 text-xs ${expense.status === "approved" ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300" : expense.status === "rejected" ? "bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300" : "bg-amber-50 text-amber-800 dark:bg-amber-950/20 dark:text-amber-200"}`}>{statusText(expense.status)}</span></td>{canApproveExpenses && <td className="p-4 text-right">{expense.status === "pending" && <div className="flex justify-end gap-2"><button disabled={saving || snapshot.financeLocked || expense.isOwnRequest} onClick={() => void reviewExpense(expense, "approve")} className="rounded-md border border-emerald-200 px-3 py-1.5 text-xs font-semibold text-emerald-700 disabled:opacity-50 dark:border-emerald-500/20 dark:text-emerald-300">Setujui</button><button disabled={saving || snapshot.financeLocked || expense.isOwnRequest} onClick={() => void reviewExpense(expense, "reject")} className="rounded-md border border-rose-200 px-3 py-1.5 text-xs font-semibold text-rose-700 disabled:opacity-50 dark:border-rose-500/20 dark:text-rose-300">Tolak</button></div>}</td>}</tr>)}</tbody></table></div> : <div className="p-12 text-center"><Wallet className="mx-auto h-8 w-8 text-slate-300" /><p className="mt-3 font-medium text-slate-800 dark:text-slate-200">{financeUnitFilter === FINANCE_ALL_UNITS ? "Belum ada pengajuan pengeluaran" : "Tidak ada pengeluaran untuk unit ini"}</p></div>)
          : (visibleLedger.length ? <div><div className="flex justify-end p-3">{canExportFinanceLedger && <button onClick={exportLedger} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-white/10 dark:text-slate-300"><Download className="h-4 w-4" /> Ekspor CSV</button>}</div><div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500 dark:bg-slate-950/40"><tr><th className="p-4">Tanggal</th><th className="p-4">Deskripsi</th><th className="p-4">Jenis</th><th className="p-4">Unit</th><th className="p-4 text-right">Nominal</th><th className="p-4">Metode / kuitansi</th></tr></thead><tbody className="divide-y divide-slate-200 dark:divide-slate-800">{visibleLedger.map((item) => <tr key={item.id}><td className="p-4 text-slate-500">{new Date(item.date).toLocaleDateString("id-ID")}</td><td className="p-4 font-medium text-slate-800 dark:text-slate-200">{item.description}</td><td className="p-4 text-slate-500">{item.type === "custodial_inflow" ? "Titipan diterima" : item.type === "custodial_release" ? "Titipan digunakan" : item.type === "income" ? "Pemasukan" : "Pengeluaran"}</td><td className="p-4 text-slate-500">{item.unitName || "—"}</td><td className="p-4 text-right font-medium">{currency(item.amount)}</td><td className="p-4 text-slate-500">{item.paymentMethod || "—"}<div className="text-xs">{item.receiptNo || "—"}</div></td></tr>)}</tbody></table></div></div> : <div className="p-12 text-center"><FileCheck2 className="mx-auto h-8 w-8 text-slate-300" /><p className="mt-3 font-medium text-slate-800 dark:text-slate-200">Buku besar masih kosong</p><p className="mt-1 text-sm text-slate-500">Pelunasan, pengeluaran yang disetujui, dan pengisian saldo dompet tercatat pada buku besar.</p></div>)}
      </section>}
      </>}
      </ERPSectionNavigation>

      {createType === "bill" && <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"><form onSubmit={submitBill} className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900"><div className="flex items-center justify-between border-b border-slate-200 p-5 dark:border-slate-800"><div><h2 className="font-semibold text-slate-900 dark:text-white">Terbitkan tagihan</h2><p className="mt-1 text-xs text-slate-500">Tagihan dengan santri, jenis, dan periode yang sama tidak dapat dibuat lebih dari satu kali.</p></div><button type="button" onClick={() => setCreateType(null)} aria-label="Tutup" className="rounded-md p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"><X className="h-5 w-5" /></button></div><div className="grid gap-4 p-5"><label className="text-sm font-medium text-slate-700 dark:text-slate-200">Penerbitan<select value={billMode} onChange={(event) => setBillMode(event.target.value as "single" | "bulk")} className="mt-1.5 w-full rounded-lg border border-slate-200 bg-transparent p-2.5 text-sm dark:border-slate-700"><option value="single">Satu santri</option><option value="bulk">Banyak santri</option></select></label>
          {billMode === "bulk" ? <BulkBillStudents students={snapshot.students} selected={billStudentIds} onChange={setBillStudentIds} /> : <label className="text-sm font-medium text-slate-700 dark:text-slate-200">Santri<select required value={billForm.studentId} onChange={(event) => setBillForm({ ...billForm, studentId: event.target.value })} className="mt-1.5 w-full rounded-lg border border-slate-200 bg-transparent p-2.5 text-sm dark:border-slate-700"><option value="">Pilih santri…</option>{snapshot.students.map((student) => <option key={student.id} value={student.id}>{student.name} · {student.className || student.grade || "—"}</option>)}</select></label>}
          <label className="text-sm font-medium text-slate-700 dark:text-slate-200">Jenis tagihan<select required value={billForm.feeTypeReferenceId} onChange={(event) => setBillForm({ ...billForm, feeTypeReferenceId: event.target.value })} className="mt-1.5 w-full rounded-lg border border-slate-200 bg-transparent p-2.5 text-sm dark:border-slate-700"><option value="">Pilih kategori jenis tagihan…</option>{snapshot.feeTypes.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select>{snapshot.feeTypes.length === 0 && <span className="mt-1 block text-xs font-normal text-amber-700 dark:text-amber-300">Buka Pengaturan kategori modul Keuangan untuk menambahkan jenis tagihan.</span>}</label><div className="grid gap-4 sm:grid-cols-2"><label className="text-sm font-medium text-slate-700 dark:text-slate-200">Periode<input required maxLength={80} placeholder="Contoh: Oktober 2026" value={billForm.period} onChange={(event) => setBillForm({ ...billForm, period: event.target.value })} className="mt-1.5 w-full rounded-lg border border-slate-200 bg-transparent p-2.5 text-sm dark:border-slate-700" /></label><label className="text-sm font-medium text-slate-700 dark:text-slate-200">Nominal (Rupiah)<input required type="number" min="1" step="1" value={billForm.amount} onChange={(event) => setBillForm({ ...billForm, amount: event.target.value })} className="mt-1.5 w-full rounded-lg border border-slate-200 bg-transparent p-2.5 text-sm dark:border-slate-700" /></label></div><label className="text-sm font-medium text-slate-700 dark:text-slate-200">Jatuh tempo (opsional)<input type="date" value={billForm.dueDate} onChange={(event) => setBillForm({ ...billForm, dueDate: event.target.value })} className="mt-1.5 w-full rounded-lg border border-slate-200 bg-transparent p-2.5 text-sm dark:border-slate-700" /></label><label className="text-sm font-medium text-slate-700 dark:text-slate-200">Potongan (opsional)<select value={billDiscount.reason} onChange={(event) => setBillDiscount({ reason: event.target.value, amount: "" })} className="mt-1.5 w-full rounded-lg border border-slate-200 bg-transparent p-2.5 text-sm dark:border-slate-700"><option value="">Tanpa potongan</option><option value="scholarship">Beasiswa</option><option value="discount">Diskon</option></select></label>{billDiscount.reason && <label className="text-sm font-medium text-slate-700 dark:text-slate-200">Potongan per santri (Rupiah)<input required type="number" min="1" step="1" value={billDiscount.amount} onChange={(event) => setBillDiscount({ ...billDiscount, amount: event.target.value })} className="mt-1.5 w-full rounded-lg border border-slate-200 bg-transparent p-2.5 text-sm dark:border-slate-700" />{Number(billForm.amount) > Number(billDiscount.amount) && Number(billDiscount.amount) > 0 && <span className="mt-1 block text-xs text-slate-500">Tagihan bersih per santri {currency(Number(billForm.amount) - Number(billDiscount.amount))}</span>}</label>}<label className="text-sm font-medium text-slate-700 dark:text-slate-200">Jenis pencatatan<select value={billForm.paymentType} onChange={(event) => setBillForm({ ...billForm, paymentType: event.target.value })} className="mt-1.5 w-full rounded-lg border border-slate-200 bg-transparent p-2.5 text-sm dark:border-slate-700"><option value="">Tagihan umum</option><option value="tuition">SPP / pendidikan</option></select></label></div><div className="flex justify-end gap-2 border-t border-slate-200 p-4 dark:border-slate-800"><button type="button" onClick={() => { setBillDiscount({ amount: "", reason: "" }); setCreateType(null); }} className="rounded-lg border border-slate-200 px-4 py-2 text-sm dark:border-slate-700">Batal</button><button type="submit" disabled={saving || snapshot.financeLocked || (billMode === "single" ? !billForm.studentId : !billStudentIds.length) || !billForm.feeTypeReferenceId} className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">{saving ? "Menyimpan…" : "Terbitkan"}</button></div></form></div>}

      {createType === "expense" && <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"><form onSubmit={submitExpense} className="w-full max-w-lg rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900"><div className="flex items-center justify-between border-b border-slate-200 p-5 dark:border-slate-800"><div><h2 className="font-semibold text-slate-900 dark:text-white">Ajukan pengeluaran</h2><p className="mt-1 text-xs text-slate-500">Pilih unit pemilik biaya. Pengaju tidak dapat menyetujui pengajuannya sendiri.</p></div><button type="button" onClick={() => setCreateType(null)} aria-label="Tutup" className="rounded-md p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"><X className="h-5 w-5" /></button></div><div className="grid gap-4 p-5"><label className="text-sm font-medium text-slate-700 dark:text-slate-200">Unit organisasi<select required value={expenseForm.unitId} onChange={(event) => setExpenseForm({ ...expenseForm, unitId: event.target.value })} disabled={saving || !snapshot.units.length || role === "Ustadz" || role === "Pegawai"} className="mt-1.5 w-full rounded-lg border border-slate-200 bg-transparent p-2.5 text-sm disabled:opacity-60 dark:border-slate-700"><option value="">Pilih unit…</option>{snapshot.units.map((unit) => <option key={unit.id} value={unit.id}>{unit.name} · {unit.code}</option>)}</select>{!snapshot.units.length && <span className="mt-1 block text-xs font-normal text-amber-700 dark:text-amber-300">Belum ada unit aktif yang tersedia untuk akun ini. Admin perlu menyiapkan unit organisasi terlebih dahulu.</span>}</label><label className="text-sm font-medium text-slate-700 dark:text-slate-200">Kategori pengeluaran<select required value={expenseForm.categoryReferenceId} onChange={(event) => setExpenseForm({ ...expenseForm, categoryReferenceId: event.target.value })} className="mt-1.5 w-full rounded-lg border border-slate-200 bg-transparent p-2.5 text-sm dark:border-slate-700"><option value="">Pilih kategori pengeluaran…</option>{snapshot.expenseCategories.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select>{snapshot.expenseCategories.length === 0 && <span className="mt-1 block text-xs font-normal text-amber-700 dark:text-amber-300">Admin perlu menambahkan kategori pengeluaran pada Kategori &amp; Referensi.</span>}</label><label className="text-sm font-medium text-slate-700 dark:text-slate-200">Uraian<textarea required maxLength={1000} value={expenseForm.description} onChange={(event) => setExpenseForm({ ...expenseForm, description: event.target.value })} className="mt-1.5 min-h-24 w-full rounded-lg border border-slate-200 bg-transparent p-2.5 text-sm dark:border-slate-700" /></label><label className="text-sm font-medium text-slate-700 dark:text-slate-200">Nominal (Rupiah)<input required type="number" min="1" step="1" value={expenseForm.amount} onChange={(event) => setExpenseForm({ ...expenseForm, amount: event.target.value })} className="mt-1.5 w-full rounded-lg border border-slate-200 bg-transparent p-2.5 text-sm dark:border-slate-700" /></label></div><div className="flex justify-end gap-2 border-t border-slate-200 p-4 dark:border-slate-800"><button type="button" onClick={() => setCreateType(null)} className="rounded-lg border border-slate-200 px-4 py-2 text-sm dark:border-slate-700">Batal</button><button type="submit" disabled={saving || snapshot.financeLocked || !expenseForm.unitId || !expenseForm.categoryReferenceId} className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">{saving ? "Mengirim…" : "Ajukan"}</button></div></form></div>}

      {paymentBill && <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"><form onSubmit={uploadProof} className="w-full max-w-lg rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900"><div className="flex items-center justify-between border-b border-slate-200 p-5 dark:border-slate-800"><div><h2 className="font-semibold text-slate-900 dark:text-white">Unggah bukti pembayaran</h2><p className="mt-1 text-xs text-slate-500">{paymentBill.type} · {currency(paymentBill.amount - paymentBill.paidAmount)} tersisa</p></div><button type="button" disabled={saving} onClick={() => { setPaymentBill(null); setPaymentFile(null); }} aria-label="Tutup" className="rounded-md p-1 text-slate-400 hover:bg-slate-100 disabled:opacity-50 dark:hover:bg-slate-800"><X className="h-5 w-5" /></button></div><div className="grid gap-4 p-5"><label className="text-sm font-medium text-slate-700 dark:text-slate-200">Bank tujuan<select disabled={saving} value={paymentChannel} onChange={(event) => setPaymentChannel(event.target.value)} className="mt-1.5 w-full rounded-lg border border-slate-200 bg-transparent p-2.5 text-sm dark:border-slate-700"><option>BSI</option><option>Muamalat</option><option>MandiriSyariah</option></select></label><label className="text-sm font-medium text-slate-700 dark:text-slate-200">Berkas bukti <input required disabled={saving} type="file" accept="image/png,image/jpeg,application/pdf" onChange={(event) => { const file = event.target.files?.[0] || null; setPaymentFile(file); }} className="mt-1.5 block w-full rounded-lg border border-slate-200 p-2 text-sm dark:border-slate-700" /></label><p className="text-xs text-slate-500">PNG, JPG, atau PDF; maksimal 3 MB. Berkas disimpan pada Storage privat pesantren.</p></div><div className="flex justify-end gap-2 border-t border-slate-200 p-4 dark:border-slate-800"><button type="button" disabled={saving} onClick={() => { setPaymentBill(null); setPaymentFile(null); }} className="rounded-lg border border-slate-200 px-4 py-2 text-sm disabled:opacity-50 dark:border-slate-700">Batal</button><button type="submit" disabled={saving || !paymentFile} className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">{saving ? "Mengunggah…" : "Kirim bukti"}</button></div></form></div>}
    </main>
  );
}

