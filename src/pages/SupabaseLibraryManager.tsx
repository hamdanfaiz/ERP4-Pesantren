import { serviceIsOnline } from "../lib/serviceConnection";
import { toERPUserMessage } from "../utils/userMessages";
import { legacyArchiveImportEnabled } from "../runtimeBackend";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle, Archive, BookOpen, Check, Clock3, Download, FileText, Loader2, Music, Plus, RefreshCw, Search, UploadCloud, Users, X } from "lucide-react";
import { getAccessToken } from "../authSession";
import { useAuth } from "../contexts/AuthContext";
import { supabase } from "../utils/supabase";
import { addCalendarDays, isCalendarDate, tenantBusinessDate } from "../utils/businessDate";
import { pendingMutationIds } from "../utils/pendingMutationId";
import { ERPFeatureStatus } from "../components/ERPDesignSystem";
import { ERPSectionNavigation, groupERPSections } from "../components/ERPSectionNavigation";
import { SupabaseModuleReferenceSettings } from "../components/SupabaseReferenceCatalogManager";
import { isRolePermissionAllowed } from "../rbac";
import { loadOfflineLibraryCatalog, saveOfflineLibraryCatalog } from "../lib/offlineLibraryCatalog";
import { canQueueLibraryCirculation, loadOfflineLibraryCirculation, saveOfflineLibraryCirculation, validateQueuedLibraryCirculation, withLibraryQueueLock } from "../lib/offlineLibraryCirculation";
import { readOfflineProfile } from "../lib/offlineProfile";
import { enqueueOffline, listOfflineEntries, OFFLINE_PREF_CHANGED, OUTBOX_SYNCED, offlineDeviceEnabled, readQueuedOffline, removeOfflineReference } from "../lib/offlineOutbox";
import { scheduleAccessFingerprint } from "../lib/offlineAcademicSchedule";

type Book = { id: string; title: string; author: string; category: string; categoryReferenceId: string; isbn: string; totalCopies: number; shelf: string; availableCopies: number };
type BookCategory = { id: string; code: string; name: string; description: string };
type Student = { id: string; name: string; nis: string };
type Circulation = { id: string; bookId: string; bookTitle: string; studentId: string; student: string; nis: string; borrowDate: string; dueDate: string; returnedDate: string | null; status: string; fine: number };
type DigitalAsset = { id: string; title: string; description: string | null; fileName: string; contentType: string; fileSize: number; uploadedAt: string };
type Snapshot = { businessDate: string; books: Book[]; bookCategories: BookCategory[]; students: Student[]; circulations: Circulation[]; digitalAssets: DigitalAsset[] };
type CirculationImportRecord = { recordRef: string; borrower: string; sourceBookTitle: string; targetBookTitle: string; borrowedOn: string | null; dueOn: string | null; returnedOn: string | null; status: "active" | "returned" | null; studentId: string; studentName: string; alreadyImported: boolean; issues: string[]; warnings: string[] };
type CirculationImportPreview = { snapshotFingerprint: string; counts: { source: number; ready: number; alreadyImported: number; active: number; returned: number; invalid: number }; issueCount: number; blockingCount: number; canApply: boolean; issues: Array<{ code: string; recordRef: string }>; records: CirculationImportRecord[]; studentOptions: Array<{ id: string; name: string; nis: string; status: string }> };
type LibraryFinePolicy = { enabled: boolean; feeTypeReferenceId: string; feeTypeName: string; dailyRate: number; graceDays: number; maximumAmount: number | null; version: number; updatedAt: string };
type LibraryFineAssessment = { id: string; circulationId: string; studentId: string; student: string; nis: string; bookTitle: string; feeTypeName: string; financePeriod: string; policyVersion: number; dueOn: string; returnedOn: string; daysLate: number; graceDays: number; chargedDays: number; dailyRate: number; maximumAmount: number | null; amount: number; status: "assessed" | "issued" | "waived"; financeBillId: string | null; assessedAt: string; decidedAt: string | null; waiverReason: string | null };
type LibraryFineFeeType = { id: string; name: string; status: string; organizationUnitId: string | null };
type LibraryFineSnapshot = { policy: LibraryFinePolicy; feeTypes: LibraryFineFeeType[]; assessments: LibraryFineAssessment[] };

class LibraryRequestError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

async function requestLibrary(path: string, init: RequestInit = {}) {
  const token = await getAccessToken();
  if (!token) throw new Error("Sesi Anda telah berakhir. Silakan masuk kembali.");
  const headers = new Headers(init.headers || {});
  headers.set("Authorization", "Bearer " + token);
  headers.set("Accept", "application/json");
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  const response = await fetch(path, { ...init, headers, cache: "no-store" });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new LibraryRequestError(payload.error || "Data perpustakaan belum dapat dimuat. Silakan coba lagi.", response.status);
  return payload;
}

async function runIdempotentLibraryMutation<T>(operation: string, tenantId: string, actorId: string, payload: unknown, send: (clientRequestId: string) => Promise<T>): Promise<T> {
  const lease = await pendingMutationIds.acquire(`library:${operation}`, { tenantId, actorId, payload });
  const result = await send(lease.requestId);
  lease.clear();
  return result;
}

function markOverdue(circulations: Circulation[], today: string) {
  return circulations.map((item) => item.status === "Active" && item.dueDate < today ? { ...item, status: "Overdue" } : item);
}

function circulationImportIssueLabel(code: string) {
  const labels: Record<string, string> = {
    borrower_name_missing: "Nama peminjam sumber tidak tersedia",
    book_title_missing: "Judul buku sumber tidak tersedia",
    book_not_imported_by_source_id: "Buku belum dipetakan melalui ID sumber",
    invalid_borrow_date: "Tanggal pinjam sumber tidak valid",
    invalid_due_date: "Tanggal jatuh tempo sumber tidak valid",
    due_date_out_of_range: "Rentang pinjam melebihi batas 90 hari",
    unsupported_status: "Status sumber tidak dikenali",
    returned_date_missing_or_invalid: "Tanggal kembali wajib untuk peminjaman yang sudah selesai",
    active_record_has_returned_date: "Status aktif bertentangan dengan tanggal kembali",
    fine_requires_finance_reconciliation: "Denda harus direkonsiliasi dengan Finance",
    student_mapping_required: "Santri tujuan belum dipilih",
    student_not_found_in_tenant: "Santri tidak ditemukan pada pesantren ini",
    student_name_mismatch_review_identity: "Nama berbeda; identitas perlu direkonsiliasi",
    imported_record_changed_or_mapping_conflict: "Data berubah sejak terakhir kali diproses",
    duplicate_source_record: "ID transaksi sumber terduplikasi",
  };
  return labels[code] || code.replaceAll("_", " ");
}

const emptySnapshot: Snapshot = { businessDate: tenantBusinessDate(), books: [], bookCategories: [], students: [], circulations: [], digitalAssets: [] };

const idr = new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 });

function LibraryFinePanel({ canManage, canIssue }: { canManage: boolean; canIssue: boolean }) {
  const [data, setData] = useState<LibraryFineSnapshot | null>(null);
  const [form, setForm] = useState({ enabled: false, feeTypeReferenceId: "", dailyRate: "", graceDays: "0", maximumAmount: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    const next = await requestLibrary("/api/library/fines") as LibraryFineSnapshot;
    setData(next);
    setForm({ enabled: next.policy.enabled, feeTypeReferenceId: next.policy.feeTypeReferenceId,
      dailyRate: next.policy.dailyRate ? String(next.policy.dailyRate) : "",
      graceDays: String(next.policy.graceDays), maximumAmount: next.policy.maximumAmount == null ? "" : String(next.policy.maximumAmount) });
  }, []);

  useEffect(() => { let active = true; void load().catch((loadError: unknown) => {
    if (active) setError(toERPUserMessage(loadError, "Pengaturan dan penilaian denda belum dapat dimuat."));
  }); return () => { active = false; }; }, [load]);

  const savePolicy = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!data || !canManage) return;
    setBusy(true); setError(""); setNotice("");
    try {
      await requestLibrary("/api/library/fines/policy", { method: "PUT", body: JSON.stringify({ policy: {
        enabled: form.enabled, feeTypeReferenceId: form.feeTypeReferenceId,
        dailyRate: Number(form.dailyRate || 0), graceDays: Number(form.graceDays || 0),
        maximumAmount: form.maximumAmount === "" ? null : Number(form.maximumAmount), expectedVersion: data.policy.version,
      } }) });
      setNotice("Kebijakan denda berhasil disimpan. Perubahan berlaku untuk pengembalian berikutnya.");
      await load();
    } catch (saveError: unknown) { setError(toERPUserMessage(saveError, "Kebijakan denda belum dapat disimpan.")); }
    finally { setBusy(false); }
  };

  const decide = async (assessment: LibraryFineAssessment, action: "issue" | "waive") => {
    if (action === "issue" && !canIssue) return;
    const reason = action === "waive" ? window.prompt("Alasan pembebasan denda (10–500 karakter):")?.trim() || "" : "";
    if (action === "waive" && reason.length < 10) return;
    const actionLabel = action === "issue" ? "Terbitkan tagihan Finance" : "Bebaskan denda";
    if (!window.confirm(`${actionLabel} sebesar ${idr.format(assessment.amount)} untuk ${assessment.student}?`)) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const path = `/api/library/fines/${encodeURIComponent(assessment.id)}/${action}`;
      const result = await requestLibrary(path, { method: "POST", body: JSON.stringify({ reason, clientRequestId: crypto.randomUUID() }) });
      setNotice(action === "issue" ? `Tagihan Finance diterbitkan (${String(result.financeBillId || "").slice(0, 8)}). Pembayaran hanya diposting setelah diselesaikan melalui Finance.` : "Denda dibebaskan dan keputusan tercatat pada audit.");
      await load();
    } catch (decisionError: unknown) { setError(toERPUserMessage(decisionError, "Keputusan denda belum dapat disimpan.")); }
    finally { setBusy(false); }
  };

  const activeFeeTypes = (data?.feeTypes || []).filter((item) => item.status === "active");
  return <section className="space-y-4 border-b border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/30 sm:p-5">
    <header><h3 className="font-semibold text-slate-900 dark:text-white">Denda keterlambatan</h3><p className="mt-1 text-sm text-slate-500">Penilaian dibekukan saat buku dikembalikan. Tagihan dibuat setelah Admin menerbitkannya melalui Finance; pembayaran memakai alur Finance yang ada.</p></header>
    {error && <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-200">{error}</div>}
    {notice && <div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200">{notice}</div>}
    {canManage && <form onSubmit={savePolicy} className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-3"><div><h4 className="text-sm font-semibold text-slate-900 dark:text-white">Kebijakan tenant</h4><p className="mt-1 text-xs text-slate-500">Saat nonaktif, pengembalian tidak membuat penilaian denda.</p></div><label className="inline-flex items-center gap-2 text-sm font-medium text-slate-700 dark:text-slate-200"><input type="checkbox" checked={form.enabled} onChange={(event) => setForm((current) => ({ ...current, enabled: event.target.checked }))} />Aktifkan penilaian</label></div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Jenis tagihan Finance<select required={form.enabled} disabled={busy || activeFeeTypes.length === 0} value={form.feeTypeReferenceId} onChange={(event) => setForm((current) => ({ ...current, feeTypeReferenceId: event.target.value }))} className="mt-1.5 w-full rounded-lg border border-slate-200 bg-transparent p-2.5 text-sm dark:border-slate-700"><option value="">Pilih jenis tagihan</option>{activeFeeTypes.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Tarif per hari (Rp)<input required={form.enabled} disabled={busy} type="number" min="0" max="1000000000" step="1" value={form.dailyRate} onChange={(event) => setForm((current) => ({ ...current, dailyRate: event.target.value }))} className="mt-1.5 w-full rounded-lg border border-slate-200 bg-transparent p-2.5 text-sm dark:border-slate-700" /></label>
        <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Hari toleransi<input disabled={busy} type="number" min="0" max="90" step="1" value={form.graceDays} onChange={(event) => setForm((current) => ({ ...current, graceDays: event.target.value }))} className="mt-1.5 w-full rounded-lg border border-slate-200 bg-transparent p-2.5 text-sm dark:border-slate-700" /></label>
        <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Batas maksimum (Rp)<input disabled={busy} type="number" min="1" max="999999999999" step="1" value={form.maximumAmount} onChange={(event) => setForm((current) => ({ ...current, maximumAmount: event.target.value }))} placeholder="Tanpa batas" className="mt-1.5 w-full rounded-lg border border-slate-200 bg-transparent p-2.5 text-sm dark:border-slate-700" /></label>
      </div>
      {form.enabled && activeFeeTypes.length === 0 && <p className="text-xs text-amber-700 dark:text-amber-300">Tambahkan jenis tagihan Finance aktif pada referensi tenant sebelum mengaktifkan kebijakan.</p>}
      <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-xs text-slate-500">Tarif baru tidak mengubah penilaian yang sudah tercatat.</p><button type="submit" disabled={busy || !data || (form.enabled && (!form.feeTypeReferenceId || Number(form.dailyRate) <= 0))} className="rounded-lg bg-indigo-600 px-3.5 py-2 text-sm font-medium text-white disabled:opacity-50">{busy ? "Menyimpan…" : "Simpan kebijakan"}</button></div>
    </form>}
    {!data ? <p role="status" className="text-sm text-slate-500">Memuat denda…</p> : data.assessments.length ? <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"><table className="w-full min-w-[900px] text-left text-sm"><thead className="bg-slate-100 text-xs uppercase tracking-wide text-slate-500 dark:bg-slate-950/60"><tr><th className="p-3">Buku / Santri</th><th className="p-3">Terlambat</th><th className="p-3">Perhitungan</th><th className="p-3">Nominal</th><th className="p-3">Status</th><th className="p-3 text-right">Tindakan</th></tr></thead><tbody className="divide-y divide-slate-200 dark:divide-slate-800">{data.assessments.map((item) => <tr key={item.id}><td className="p-3"><div className="font-medium text-slate-900 dark:text-white">{item.bookTitle}</div><div className="mt-1 text-xs text-slate-500">{item.student}{item.nis ? ` · ${item.nis}` : ""}</div><div className="mt-1 text-xs text-slate-500">Kembali {item.returnedOn} · Jatuh tempo {item.dueOn}</div></td><td className="p-3">{item.daysLate} hari</td><td className="p-3 text-xs text-slate-600 dark:text-slate-300">{item.chargedDays} × {idr.format(item.dailyRate)}{item.graceDays ? ` · toleransi ${item.graceDays} hari` : ""}{item.maximumAmount != null ? ` · batas ${idr.format(item.maximumAmount)}` : ""}</td><td className="p-3 font-semibold text-slate-900 dark:text-white">{idr.format(item.amount)}</td><td className="p-3"><span className={`rounded-full px-2.5 py-1 text-xs font-medium ${item.status === "issued" ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300" : item.status === "waived" ? "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300" : "bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300"}`}>{item.status === "issued" ? "Tagihan diterbitkan" : item.status === "waived" ? "Dibebaskan" : "Menunggu keputusan"}</span>{item.financeBillId && <div className="mt-1 font-mono text-[10px] text-slate-500">Finance · {item.financeBillId.slice(0, 8)}</div>}{item.waiverReason && <div className="mt-1 max-w-56 text-xs text-slate-500">{item.waiverReason}</div>}</td><td className="p-3 text-right">{item.status === "assessed" && <div className="flex justify-end gap-2">{canIssue && <button type="button" disabled={busy} onClick={() => void decide(item, "issue")} className="rounded-md bg-indigo-600 px-2.5 py-1.5 text-xs font-medium text-white disabled:opacity-50">Terbitkan</button>}{canManage && <button type="button" disabled={busy} onClick={() => void decide(item, "waive")} className="rounded-md border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200">Bebaskan</button>}</div>}</td></tr>)}</tbody></table></div> : <div className="rounded-xl border border-dashed border-slate-300 bg-white px-4 py-8 text-center text-sm text-slate-500 dark:border-slate-700 dark:bg-slate-900">Belum ada penilaian denda. Penilaian dibuat saat buku dikembalikan setelah masa keterlambatan dan toleransi.</div>}
  </section>;
}

export function SupabaseLibraryManager() {
  const { role, user } = useAuth();
  const [snapshot, setSnapshot] = useState<Snapshot>(emptySnapshot);
  const [loading, setLoading] = useState(true);
  const [offlineCatalog, setOfflineCatalog] = useState<{ savedAt: number; partial: boolean; circulation?: boolean } | null>(null);
  const scopeRef = useRef("");
  scopeRef.current = user ? scheduleAccessFingerprint(user) : "";
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [activeTab, setActiveTab] = useState<"dashboard" | "catalog" | "circulation" | "digital">("dashboard");
  const [digitalAssetsEnabled, setDigitalAssetsEnabled] = useState(false);
  const [search, setSearch] = useState("");
  const [bookModal, setBookModal] = useState(false);
  const [checkoutModal, setCheckoutModal] = useState(false);
  const [digitalAssetModal, setDigitalAssetModal] = useState(false);
  const [digitalAssetForm, setDigitalAssetForm] = useState({ title: "", description: "" });
  const [digitalAssetFile, setDigitalAssetFile] = useState<File | null>(null);
  const [circulationImportOpen, setCirculationImportOpen] = useState(false);
  const [circulationImportBusy, setCirculationImportBusy] = useState(false);
  const [circulationImportError, setCirculationImportError] = useState("");
  const [circulationImportPreview, setCirculationImportPreview] = useState<CirculationImportPreview | null>(null);
  const [circulationStudentMappings, setCirculationStudentMappings] = useState<Record<string, string>>({});
  const [previewedMappingKey, setPreviewedMappingKey] = useState("");
  const [editingBook, setEditingBook] = useState<Book | null>(null);
  const [bookForm, setBookForm] = useState({ title: "", author: "", categoryReferenceId: "", isbn: "", totalCopies: 1, shelf: "" });
  const [checkoutForm, setCheckoutForm] = useState({ studentId: "", bookId: "", borrowedOn: emptySnapshot.businessDate, dueOn: addCalendarDays(emptySnapshot.businessDate, 14) });
  const canManageCatalog = !offlineCatalog && isRolePermissionAllowed(role, "library.action.manage-catalog", user?.modulePermissions);
  const canManageCirculation = (!offlineCatalog || offlineCatalog.circulation === true) && isRolePermissionAllowed(role, "library.action.manage-circulation", user?.modulePermissions);
  const canManageDigitalAssets = !offlineCatalog && isRolePermissionAllowed(role, "library.action.manage-digital-assets", user?.modulePermissions);
  const canReadFineAssessments = !offlineCatalog && isRolePermissionAllowed(role, "library.field.fine-assessments", user?.modulePermissions);
  const canManageFines = canReadFineAssessments && isRolePermissionAllowed(role, "library.action.manage-fines", user?.modulePermissions);
  const canIssueFines = canManageFines && isRolePermissionAllowed(role, "library.action.issue-fine", user?.modulePermissions);
  const canReadCirculationRoster = isRolePermissionAllowed(role, "library.field.circulation-roster", user?.modulePermissions);
  const canReadDigitalAssets = isRolePermissionAllowed(role, "library.tab.digital", user?.modulePermissions)
    && isRolePermissionAllowed(role, "library.field.digital-assets", user?.modulePermissions);
  const canImportLegacy = !offlineCatalog && legacyArchiveImportEnabled && ["Admin", "SuperAdmin"].includes(role) && user?.modulePermissions?.library !== false;
  const visibleLibraryTabs = ([
    { id: "dashboard", label: "Ringkasan" },
    { id: "catalog", label: "Katalog" },
    { id: "circulation", label: "Sirkulasi" },
    { id: "digital", label: "Perpustakaan Digital" },
  ] as const).filter((item) => (!offlineCatalog || item.id === "catalog" || (offlineCatalog.circulation && item.id === "circulation")) && isRolePermissionAllowed(role, `library.tab.${item.id}`, user?.modulePermissions));
  const visibleLibraryTabKey = visibleLibraryTabs.map((item) => item.id).join("|");
  const effectiveActiveTab = visibleLibraryTabs.some((item) => item.id === activeTab) ? activeTab : (visibleLibraryTabs[0]?.id || null);
  const mappingKey = JSON.stringify(Object.entries(circulationStudentMappings).sort(([left], [right]) => left.localeCompare(right)));

  const refresh = useCallback(async (): Promise<Snapshot> => {
    let results;
    try {
      results = await Promise.all([requestLibrary("/api/library/snapshot"),
        canReadDigitalAssets ? requestLibrary("/api/library/assets") : Promise.resolve({ enabled: false, assets: [] })]);
    } catch (error) {
      if (error instanceof LibraryRequestError && [401, 403].includes(error.status)) {
        if (user) await removeOfflineReference({ tenantId: user.tenantId, actorId: user.uid }, "library-catalog").catch(() => {});
        if (user) await removeOfflineReference({ tenantId: user.tenantId, actorId: user.uid }, "library-circulation").catch(() => {});
        setOfflineCatalog(null); setSnapshot(emptySnapshot);
      }
      throw error;
    }
    const [payload, assetPayload] = results;
    if (user && scopeRef.current !== scheduleAccessFingerprint(user)) throw new Error("Sesi pengguna berubah.");
    const businessDate = isCalendarDate(payload.businessDate) ? payload.businessDate : tenantBusinessDate();
    const nextSnapshot: Snapshot = {
      businessDate,
      books: Array.isArray(payload.books) ? payload.books : [],
      bookCategories: Array.isArray(payload.bookCategories) ? payload.bookCategories : [],
      students: Array.isArray(payload.students) ? payload.students : [],
      circulations: markOverdue(Array.isArray(payload.circulations) ? payload.circulations : [], businessDate),
      digitalAssets: Array.isArray(assetPayload.assets) ? assetPayload.assets : [],
    };
    setDigitalAssetsEnabled(assetPayload.enabled === true);
    setSnapshot(nextSnapshot);
    setOfflineCatalog(null);
    if (user) void saveOfflineLibraryCatalog(user, nextSnapshot.books).catch(() => {});
    if (user) void saveOfflineLibraryCirculation(user, nextSnapshot).catch(() => {});
    return nextSnapshot;
  }, [canReadDigitalAssets, user]);

  const showOfflineCatalog = useCallback(async () => {
    if (!user) return false;
    const { data } = await supabase.auth.getSession();
    if (data.session?.user.id !== user.uid) return false;
    const verified = await readOfflineProfile(user.uid, data.session?.expires_at);
    if (!verified || scheduleAccessFingerprint(verified) !== scheduleAccessFingerprint(user)) return false;
    const circulation = await loadOfflineLibraryCirculation(verified);
    if (circulation && scopeRef.current === scheduleAccessFingerprint(user)) {
      const businessDate = tenantBusinessDate();
      setSnapshot({ ...emptySnapshot, businessDate, books: circulation.books,
        students: circulation.students, circulations: markOverdue(circulation.circulations, businessDate) });
      setOfflineCatalog({ savedAt: circulation.savedAt, partial: circulation.partial, circulation: true });
      setBookModal(false); setDigitalAssetModal(false); setCirculationImportOpen(false);
      setDigitalAssetsEnabled(false); setError("");
      return true;
    }
    const cached = await loadOfflineLibraryCatalog(verified);
    if (!cached || scopeRef.current !== scheduleAccessFingerprint(user)) return false;
    setSnapshot({ ...emptySnapshot, books: cached.books });
    setOfflineCatalog({ savedAt: cached.savedAt, partial: cached.partial });
    setActiveTab("catalog"); setBookModal(false); setCheckoutModal(false); setDigitalAssetModal(false); setCirculationImportOpen(false);
    setDigitalAssetsEnabled(false); setError("");
    return true;
  }, [user]);

  useEffect(() => {
    if (visibleLibraryTabs.length === 0) {
      setSnapshot(emptySnapshot);
      setDigitalAssetsEnabled(false);
      setLoading(false);
      return;
    }
    let active = true;
    setSnapshot(emptySnapshot); setOfflineCatalog(null);
    setLoading(true); setError("");
    setDigitalAssetsEnabled(false);
    void refresh().catch(async (loadError: unknown) => {
      if (!active) return;
      if (loadError instanceof LibraryRequestError && [401, 403].includes(loadError.status)) {
        if (user) await removeOfflineReference({ tenantId: user.tenantId, actorId: user.uid }, "library-catalog").catch(() => {});
        if (user) await removeOfflineReference({ tenantId: user.tenantId, actorId: user.uid }, "library-circulation").catch(() => {});
        setOfflineCatalog(null); setSnapshot(emptySnapshot);
      } else if (loadError instanceof TypeError || (loadError instanceof LibraryRequestError && [502, 503, 504].includes(loadError.status))) {
        if (await showOfflineCatalog().catch(() => false)) return;
      }
      if (active) setError(toERPUserMessage(loadError, "Data perpustakaan belum dapat dimuat."));
    })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [visibleLibraryTabKey, refresh, showOfflineCatalog]);

  useEffect(() => {
    const disconnected = () => { void showOfflineCatalog().catch(() => false).then(shown => {
      if (!shown) { setSnapshot(emptySnapshot); setOfflineCatalog({ savedAt: 0, partial: false }); }
    }); };
    const connected = () => { setLoading(true); void refresh().catch(() => {}).finally(() => setLoading(false)); };
    const synced = () => { if (serviceIsOnline()) void refresh().catch(() => {}); };
    window.addEventListener("offline", disconnected); window.addEventListener("erp4:service-offline", disconnected); window.addEventListener("online", connected); window.addEventListener("erp4:service-online", connected);
    window.addEventListener(OUTBOX_SYNCED, synced);
    const preferenceChanged = () => { if (offlineCatalog) disconnected(); };
    window.addEventListener(OFFLINE_PREF_CHANGED, preferenceChanged);
    return () => { window.removeEventListener("offline", disconnected); window.removeEventListener("erp4:service-offline", disconnected); window.removeEventListener("online", connected); window.removeEventListener("erp4:service-online", connected);
      window.removeEventListener(OUTBOX_SYNCED, synced);
      window.removeEventListener(OFFLINE_PREF_CHANGED, preferenceChanged); };
  }, [refresh, showOfflineCatalog, offlineCatalog]);

  useEffect(() => {
    if (!offlineCatalog?.savedAt) return;
    const timer = window.setInterval(() => {
      void showOfflineCatalog().catch(() => false).then(valid => {
        if (!valid) { setSnapshot(emptySnapshot); setOfflineCatalog({ savedAt: 0, partial: false }); }
      });
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [offlineCatalog?.savedAt, showOfflineCatalog]);

  const filteredBooks = useMemo(() => {
    const needle = search.trim().toLocaleLowerCase("id-ID");
    if (!needle) return snapshot.books;
    return snapshot.books.filter((book) => [book.title, book.author, book.category, book.isbn, book.shelf]
      .some((value) => String(value || "").toLocaleLowerCase("id-ID").includes(needle)));
  }, [search, snapshot.books]);
  const filteredCirculations = useMemo(() => {
    const needle = search.trim().toLocaleLowerCase("id-ID");
    return snapshot.circulations.filter((item) => !needle || [item.bookTitle, item.student, item.nis]
      .some((value) => String(value || "").toLocaleLowerCase("id-ID").includes(needle)));
  }, [search, snapshot.circulations]);
  const filteredDigitalAssets = useMemo(() => {
    const needle = search.trim().toLocaleLowerCase("id-ID");
    return snapshot.digitalAssets.filter((asset) => !needle || [asset.title, asset.fileName, asset.description || ""]
      .some((value) => String(value).toLocaleLowerCase("id-ID").includes(needle)));
  }, [search, snapshot.digitalAssets]);
  const isOverdue = (item: Circulation) => item.status !== "Returned" && item.dueDate < snapshot.businessDate;
  const activeLoans = snapshot.circulations.filter((item) => item.status !== "Returned").length;
  const overdueLoans = snapshot.circulations.filter(isOverdue).length;
  const availableCopies = snapshot.books.reduce((sum, book) => sum + book.availableCopies, 0);

  const openBookForm = (book?: Book) => {
    setError(""); setNotice(""); setEditingBook(book || null);
    setBookForm(book ? { title: book.title, author: book.author, categoryReferenceId: book.categoryReferenceId, isbn: book.isbn, totalCopies: book.totalCopies, shelf: book.shelf } : { title: "", author: "", categoryReferenceId: "", isbn: "", totalCopies: 1, shelf: "" });
    setBookModal(true);
  };

  const libraryForCirculation = async () => {
    if (!offlineCatalog && serviceIsOnline()) {
      try { return await refresh(); }
      catch (e) { if (!(e instanceof TypeError || e instanceof LibraryRequestError && [502, 503, 504].includes(e.status))) throw e; }
    }
    if (!user || !canQueueLibraryCirculation(user)) throw new Error("Akses pencatatan luring tidak tersedia.");
    const cached = await loadOfflineLibraryCirculation(user);
    if (!cached) throw new Error("Muat data sirkulasi saat terhubung terlebih dahulu.");
    return { ...cached, businessDate: tenantBusinessDate() };
  };

  const submitCirculation = async (action: "checkout" | "return", payload: Record<string, string>) => {
    if (!user || !canQueueLibraryCirculation(user)) throw new Error("Akses sirkulasi tidak diberikan.");
    const scope = { tenantId: user.tenantId, actorId: user.uid };
    const lease = await pendingMutationIds.acquire(`library:${action}`, { ...scope, payload });
    const queue = async () => {
      if (!offlineDeviceEnabled(scope)) throw new Error("Aktifkan mode luring pada perangkat tepercaya terlebih dahulu.");
      const ref = await loadOfflineLibraryCirculation(user);
      if (!ref) throw new Error("Data sirkulasi tersimpan belum tersedia atau kedaluwarsa.");
      const pending = await readQueuedOffline(scope, "library-circulation");
      const operations = pending.map(row => row.record as { action?: string; payload?: Record<string, string> });
      validateQueuedLibraryCirculation(ref, action, payload, operations);
      await enqueueOffline(scope, lease.requestId, "library-circulation",
        { action, payload: { ...payload, clientRequestId: lease.requestId }, clientRequestId: lease.requestId });
      lease.clear();
      return true;
    };
    const queueSafely = () => withLibraryQueueLock(scope, queue);
    if (!serviceIsOnline() || offlineCatalog) return queueSafely();
    if (offlineDeviceEnabled(scope) && (await listOfflineEntries(scope)).length) return queueSafely();
    try {
      const result = await requestLibrary(action === "checkout" ? "/api/library/checkout" : "/api/library/returns",
        { method: "POST", body: JSON.stringify({ [action]: { ...payload, clientRequestId: lease.requestId } }) });
      if (result?.success !== true || typeof result.circulationId !== "string") throw new LibraryRequestError("Hasil penyimpanan belum dapat dikonfirmasi.", 503);
      lease.clear(); return false;
    } catch (e) {
      if ((e instanceof TypeError || e instanceof LibraryRequestError && [502, 503, 504].includes(e.status)) && offlineDeviceEnabled(scope)) return queueSafely();
      if (e instanceof LibraryRequestError && [401, 403].includes(e.status)) {
        await removeOfflineReference(scope, "library-circulation").catch(() => {});
        setOfflineCatalog(null); setSnapshot(emptySnapshot);
      }
      throw e;
    }
  };

  const openCheckoutForm = async () => {
    setError(""); setNotice("");
    try {
      const latest = await libraryForCirculation();
      if (!latest.students.length || !latest.books.some((book) => book.availableCopies > 0)) {
        setError("Tidak ada santri atau eksemplar buku yang tersedia saat ini.");
        return;
      }
      setCheckoutForm({ studentId: "", bookId: "", borrowedOn: latest.businessDate, dueOn: addCalendarDays(latest.businessDate, 14) });
      setCheckoutModal(true);
    } catch (loadError: any) {
      setError(toERPUserMessage(loadError, "Data terbaru belum dapat dimuat."));
    }
  };

  const submitBook = async (event: React.FormEvent) => {
    event.preventDefault(); setSaving(true); setError(""); setNotice("");
    const book = { ...bookForm, id: editingBook?.id || null };
    try {
      await runIdempotentLibraryMutation(editingBook ? "update-book" : "create-book", user?.tenantId || "", user?.uid || "", book, (clientRequestId) =>
        requestLibrary("/api/library/books", { method: "POST", body: JSON.stringify({ book: { ...book, clientRequestId } }) }));
      setBookModal(false);
      setNotice(editingBook ? "Data buku berhasil diperbarui." : "Buku berhasil ditambahkan.");
      try { await refresh(); } catch { setNotice("Buku berhasil disimpan, tetapi daftar belum berhasil dimuat ulang. Gunakan tombol Muat ulang."); }
    } catch (saveError: any) { setError(toERPUserMessage(saveError, "Buku belum dapat disimpan.")); }
    finally { setSaving(false); }
  };

  const submitCheckout = async (event: React.FormEvent) => {
    event.preventDefault(); setSaving(true); setError(""); setNotice("");
    const checkout = { ...checkoutForm };
    try {
      const queued = await submitCirculation("checkout", checkout);
      setCheckoutModal(false);
      setCheckoutForm({ studentId: "", bookId: "", borrowedOn: snapshot.businessDate, dueOn: addCalendarDays(snapshot.businessDate, 14) });
      if (queued) { setNotice("Peminjaman masuk antrean lokal untuk disinkronkan."); return; }
      setNotice("Peminjaman berhasil dicatat.");
      try { await refresh(); } catch { setNotice("Peminjaman berhasil dicatat, tetapi daftar belum berhasil dimuat ulang. Gunakan tombol Muat ulang."); }
    } catch (checkoutError: any) { setError(toERPUserMessage(checkoutError, "Peminjaman belum dapat dicatat.")); }
    finally { setSaving(false); }
  };

  const submitDigitalAsset = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!digitalAssetFile) { setError("Pilih berkas yang akan diunggah."); return; }
    setSaving(true); setError(""); setNotice("");
    let committed = false;
    try {
      const extension = digitalAssetFile.name.split(".").pop()?.toLowerCase() || "";
      const contentType = ({ pdf: "application/pdf", epub: "application/epub+zip", mp3: "audio/mpeg", m4a: "audio/mp4" } as Record<string, string>)[extension] || digitalAssetFile.type;
      const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", await digitalAssetFile.arrayBuffer()));
      const contentSha256 = Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
      const payload = { title: digitalAssetForm.title.trim(), description: digitalAssetForm.description.trim(), fileName: digitalAssetFile.name, contentType, fileSize: digitalAssetFile.size, contentSha256 };
      const lease = await pendingMutationIds.acquire("library:upload-digital-asset", {
        tenantId: user?.tenantId || "", actorId: user?.uid || "", payload,
      });
      const reservation = await requestLibrary("/api/library/assets/upload-url", {
        method: "POST",
        body: JSON.stringify({ asset: { ...payload, clientRequestId: lease.requestId } }),
      });
      if (!reservation.alreadyCompleted && !reservation.objectAlreadyUploaded) {
        const { error: uploadError } = await supabase.storage.from("erp4-private-library-assets")
          .uploadToSignedUrl(reservation.storagePath, reservation.uploadToken, digitalAssetFile, { contentType, upsert: false });
        if (uploadError) throw new Error("Unggahan berkas gagal. Periksa koneksi lalu coba lagi.");
      }
      const result = reservation.alreadyCompleted
        ? reservation
        : await requestLibrary("/api/library/assets/finalize", { method: "POST", body: JSON.stringify({ clientRequestId: lease.requestId }) });
      lease.clear();
      committed = true;
      setDigitalAssetModal(false); setDigitalAssetFile(null); setDigitalAssetForm({ title: "", description: "" });
      setNotice("Berkas berhasil disimpan secara privat untuk pesantren ini.");
      try { await refresh(); } catch { setNotice("Berkas tersimpan, tetapi daftar belum berhasil dimuat ulang. Gunakan tombol Muat ulang."); }
      return result;
    } catch (uploadError: any) {
      setError(toERPUserMessage(uploadError, "Berkas belum dapat disimpan. Anda dapat mencoba kembali dengan berkas yang sama."));
    } finally {
      setSaving(false);
      if (committed) setDigitalAssetFile(null);
    }
  };

  const openDigitalAsset = async (asset: DigitalAsset) => {
    setError(""); setNotice("");
    try {
      const result = await requestLibrary(`/api/library/assets/${encodeURIComponent(asset.id)}/download-url`);
      window.location.assign(result.signedUrl);
    } catch (downloadError: any) {
      setError(toERPUserMessage(downloadError, "Berkas belum dapat dibuka."));
    }
  };

  const returnBook = async (circulation: Circulation) => {
    if (!window.confirm(`Catat pengembalian ${circulation.bookTitle} dari ${circulation.student}?`)) return;
    setSaving(true); setError(""); setNotice("");
    try {
      const latest = await libraryForCirculation();
      const current = latest.circulations.find((item) => item.id === circulation.id);
      if (!current) throw new Error("Transaksi peminjaman tidak ditemukan pada data terbaru.");
      if (current.status === "Returned") {
        setNotice("Pengembalian ini sudah tercatat. Data terbaru sudah diperiksa.");
        return;
      }
      const payload = { circulationId: circulation.id, returnedOn: latest.businessDate };
      const queued = await submitCirculation("return", payload);
      if (queued) { setNotice("Pengembalian masuk antrean lokal untuk disinkronkan."); return; }
      setNotice("Pengembalian berhasil dicatat.");
      try { await refresh(); } catch { setNotice("Pengembalian berhasil dicatat, tetapi daftar belum berhasil dimuat ulang. Gunakan tombol Muat ulang."); }
    } catch (returnError: any) { setError(toERPUserMessage(returnError, "Pengembalian belum dapat dicatat.")); }
    finally { setSaving(false); }
  };

  const previewLegacyCirculations = async (mappings = circulationStudentMappings, mappingsKey = mappingKey) => {
    setCirculationImportBusy(true); setCirculationImportError("");
    try {
      const payload = await requestLibrary("/api/library/circulations/legacy/import", {
        method: "POST", body: JSON.stringify({ action: "preview", studentMappings: mappings }),
      });
      setCirculationImportPreview(payload as CirculationImportPreview);
      setPreviewedMappingKey(mappingsKey);
    } catch (previewError: any) {
      setCirculationImportError(toERPUserMessage(previewError, "Pratinjau riwayat peminjaman belum dapat dimuat."));
      setCirculationImportPreview(null);
    } finally { setCirculationImportBusy(false); }
  };

  const openLegacyCirculationImport = () => {
    setCirculationImportOpen(true); setCirculationImportError("");
    setCirculationImportPreview(null); setCirculationStudentMappings({}); setPreviewedMappingKey("");
    window.setTimeout(() => { void previewLegacyCirculations({}, "[]"); }, 0);
  };

  const applyLegacyCirculations = async () => {
    if (!circulationImportPreview?.canApply || previewedMappingKey !== mappingKey) return;
    setCirculationImportBusy(true); setCirculationImportError("");
    try {
      await requestLibrary("/api/library/circulations/legacy/import", {
        method: "POST",
        body: JSON.stringify({ action: "apply", expectedFingerprint: circulationImportPreview.snapshotFingerprint, studentMappings: circulationStudentMappings }),
      });
      await refresh();
      setCirculationImportOpen(false); setCirculationImportPreview(null);
    } catch (applyError: any) {
      setCirculationImportError(toERPUserMessage(applyError, "Riwayat peminjaman belum dapat diimpor. Buat pratinjau ulang."));
    } finally { setCirculationImportBusy(false); }
  };

  return (
    <main className="mx-auto max-w-7xl space-y-6">
      <header className="flex flex-col gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-end sm:justify-between dark:border-slate-800">
        <div><div className="mb-2 inline-flex rounded-lg bg-slate-100 p-2.5 dark:bg-slate-800"><BookOpen className="h-5 w-5 text-slate-700 dark:text-slate-200" /></div><h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">Library</h1><p className="mt-1 text-sm text-slate-500">Kelola katalog dan peminjaman untuk pesantren ini.</p></div>
        <div className="flex flex-wrap gap-2">{canManageCatalog && effectiveActiveTab === "catalog" && <button onClick={() => openBookForm()} className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"><Plus className="h-4 w-4" /> Tambah buku</button>}{canManageCirculation && effectiveActiveTab === "circulation" && <button onClick={openCheckoutForm} disabled={!snapshot.students.length || !snapshot.books.some((book) => book.availableCopies > 0)} className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"><Plus className="h-4 w-4" /> Catat peminjaman</button>}{canManageDigitalAssets && digitalAssetsEnabled && effectiveActiveTab === "digital" && <button onClick={() => { setError(""); setDigitalAssetForm({ title: "", description: "" }); setDigitalAssetFile(null); setDigitalAssetModal(true); }} className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"><UploadCloud className="h-4 w-4" /> Unggah berkas</button>}{effectiveActiveTab && <button onClick={() => { setLoading(true); setError(""); void refresh().catch((refreshError: any) => setError(toERPUserMessage(refreshError, "Data belum dapat dimuat."))).finally(() => setLoading(false)); }} aria-label="Muat ulang perpustakaan" className="rounded-lg border border-slate-200 p-2 text-slate-500 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"><RefreshCw className="h-4 w-4" /></button>}</div>
      </header>
      {!offlineCatalog && <SupabaseModuleReferenceSettings domains={["library_book_category"]} />}

      {canImportLegacy && effectiveActiveTab === "circulation" && <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800 dark:bg-slate-900"><div><p className="text-sm font-semibold text-slate-900 dark:text-white">Riwayat arsip</p><p className="mt-1 text-xs text-slate-500">Pemetaan santri dilakukan manual; data yang belum dapat dicocokkan akan ditahan.</p></div><button type="button" onClick={openLegacyCirculationImport} className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"><Archive className="h-4 w-4" /> Pratinjau impor arsip</button></div>}

      {circulationImportOpen && <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/60 p-3 sm:p-6"><section role="dialog" aria-modal="true" aria-labelledby="legacy-circulation-title" className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900"><header className="flex items-center justify-between border-b border-slate-200 p-4 sm:p-5 dark:border-slate-800"><div><h2 id="legacy-circulation-title" className="font-semibold text-slate-900 dark:text-white">Pratinjau impor riwayat peminjaman</h2><p className="mt-1 text-xs text-slate-500">Hanya Admin pesantren. Tidak ada data ditulis sampai Anda memilih Terapkan.</p></div><button type="button" onClick={() => setCirculationImportOpen(false)} disabled={circulationImportBusy} aria-label="Tutup pratinjau" className="rounded-md p-1 text-slate-400 hover:bg-slate-100 disabled:opacity-50 dark:hover:bg-slate-800"><X className="h-5 w-5" /></button></header><div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 sm:p-5"><div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/20 dark:text-amber-200">Katalog buku harus sudah diimpor. Santri dipilih manual per transaksi; judul dan nama tidak dipakai sebagai relasi otomatis. Denda dan tanggal kembali yang tidak tersedia akan memblokir penerapan.</div>{circulationImportError && <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-200">{circulationImportError}</div>}{circulationImportBusy && !circulationImportPreview ? <div role="status" className="flex items-center gap-2 p-6 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> Memeriksa data terdahulu…</div> : circulationImportPreview ? <><div className="grid gap-3 sm:grid-cols-4">{[{label:"Sumber",value:circulationImportPreview.counts.source},{label:"Siap",value:circulationImportPreview.counts.ready},{label:"Sudah diimpor",value:circulationImportPreview.counts.alreadyImported},{label:"Perlu koreksi",value:circulationImportPreview.counts.invalid}].map(({label,value})=><div key={label} className="rounded-lg border border-slate-200 p-3 dark:border-slate-800"><p className="text-xs text-slate-500">{label}</p><p className="mt-1 text-xl font-semibold text-slate-900 dark:text-white">{value}</p></div>)}</div>{circulationImportPreview.records.length ? <div className="space-y-3">{circulationImportPreview.records.map((record)=><article key={record.recordRef} className="rounded-lg border border-slate-200 p-3 dark:border-slate-800"><div className="flex flex-wrap items-start justify-between gap-2"><div><p className="font-medium text-slate-900 dark:text-white">{record.borrower || "Nama tidak tersedia"}</p><p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{record.sourceBookTitle || "Judul buku tidak tersedia"}{record.targetBookTitle && record.targetBookTitle !== record.sourceBookTitle ? ` → ${record.targetBookTitle}` : ""}</p><p className="mt-1 text-xs text-slate-500">{record.borrowedOn || "Tanggal pinjam tidak valid"} · Jatuh tempo {record.dueOn || "tidak valid"} · {record.status === "returned" ? `Kembali ${record.returnedOn || "tanggal tidak ada"}` : record.status === "active" ? "Belum kembali" : "Status tidak dikenal"}</p></div>{record.alreadyImported && <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">Sudah diimpor</span>}</div><label className="mt-3 block text-sm font-medium text-slate-700 dark:text-slate-200">Pilih santri tujuan<select value={circulationStudentMappings[record.recordRef] || (record.alreadyImported ? record.studentId : "")} onChange={(event)=>setCirculationStudentMappings((current)=>({...current,[record.recordRef]:event.target.value}))} className="mt-1.5 w-full rounded-lg border border-slate-200 bg-transparent p-2.5 text-sm dark:border-slate-700 dark:text-slate-200"><option value="">Pilih santri yang sesuai</option>{circulationImportPreview.studentOptions.map((student)=><option key={student.id} value={student.id}>{student.name}{student.nis ? ` · ${student.nis}` : ""}{student.status && student.status.toLowerCase() !== "active" ? ` · ${student.status}` : ""}</option>)}</select></label>{record.issues.length>0 && <ul className="mt-3 space-y-1 text-xs text-rose-700 dark:text-rose-300">{record.issues.map((code,index)=><li key={`${code}-${index}`}>• {circulationImportIssueLabel(code)}</li>)}</ul>}</article>)}</div> : <div className="rounded-lg border border-slate-200 p-6 text-center text-sm text-slate-500 dark:border-slate-800">Tidak ada data sirkulasi yang dapat diimpor.</div>}{previewedMappingKey !== mappingKey && <p role="status" className="text-sm text-amber-700 dark:text-amber-300">Pemetaan berubah. Jalankan pratinjau ulang sebelum menerapkan.</p>}{circulationImportPreview.canApply && <p className="text-sm text-emerald-700 dark:text-emerald-300">Semua data memiliki pemetaan yang valid. Tinjau setiap baris sebelum menerapkan.</p>}</> : null}</div><footer className="flex flex-wrap justify-end gap-2 border-t border-slate-200 p-4 dark:border-slate-800"><button type="button" onClick={()=>setCirculationImportOpen(false)} disabled={circulationImportBusy} className="rounded-lg px-4 py-2 text-sm text-slate-600 hover:bg-slate-100 disabled:opacity-50 dark:text-slate-300 dark:hover:bg-slate-800">Tutup</button><button type="button" onClick={()=>void previewLegacyCirculations()} disabled={circulationImportBusy} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200">{circulationImportBusy && <Loader2 className="h-4 w-4 animate-spin" />}Pratinjau ulang</button><button type="button" onClick={()=>{if(circulationImportPreview?.canApply && previewedMappingKey===mappingKey && window.confirm(`Terapkan ${circulationImportPreview.counts.source} riwayat peminjaman yang sudah dipetakan? Data sumber tidak akan diubah.`)) void applyLegacyCirculations();}} disabled={circulationImportBusy || !circulationImportPreview?.canApply || previewedMappingKey!==mappingKey} className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"><Archive className="h-4 w-4" />Terapkan impor</button></footer></section></div>}

      <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600 dark:border-slate-800 dark:bg-slate-900/70 dark:text-slate-300">Kelola katalog, peminjaman, pengembalian, dan berkas digital pesantren ini.</div>
      {offlineCatalog && <p role="status" className="rounded-lg border border-amber-300 p-3 text-sm">{offlineCatalog.savedAt ? `Data luring · disimpan ${new Date(offlineCatalog.savedAt).toLocaleString("id-ID")}. Ketersediaan eksemplar dapat berubah. ` : "Data luring belum tersedia. "}{offlineCatalog.partial && "Daftar dibatasi pada 500 entri per jenis. "}{offlineCatalog.circulation ? "Peminjaman dan pengembalian akan diperiksa saat tersambung kembali." : "Peminjaman memerlukan data sirkulasi tersimpan."} Perubahan katalog memerlukan koneksi.</p>}
      {error && <div role="alert" className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-200"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />{error}</div>}
      {notice && <div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/20 dark:text-emerald-200">{notice}</div>}

      {effectiveActiveTab !== "dashboard" && <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{[
        { label: "Judul aktif", value: snapshot.books.length, icon: BookOpen },
        { label: "Eksemplar tersedia", value: availableCopies, icon: Check },
        { label: "Sedang dipinjam", value: activeLoans, icon: Users },
        { label: "Terlambat", value: overdueLoans, icon: Clock3 },
      ].map(({ label, value, icon: Icon }) => <div key={label} className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"><div className="flex items-center justify-between"><p className="text-sm font-medium text-slate-500">{label}</p><Icon className="h-4 w-4 text-slate-400" /></div><p className="mt-3 text-3xl font-semibold text-slate-900 dark:text-white">{loading ? "—" : value}</p></div>)}</section>}

      {visibleLibraryTabs.length === 0
        ? <ERPFeatureStatus title="Akses belum tersedia" description="Akun ini belum memiliki izin untuk bagian Perpustakaan." />
        : <section className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <ERPSectionNavigation label="Bagian Perpustakaan" items={groupERPSections(visibleLibraryTabs, { "Perpustakaan": ["dashboard", "catalog", "digital"], "Layanan": ["circulation"] })} value={effectiveActiveTab || ""} onChange={(id) => { setActiveTab(id as "dashboard" | "catalog" | "circulation" | "digital"); setSearch(""); }}><div className="space-y-3">{(effectiveActiveTab === "catalog" || effectiveActiveTab === "circulation") && <label className="relative mt-3 block w-full sm:max-w-xs"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={effectiveActiveTab === "catalog" ? "Cari buku, penulis, ISBN…" : "Cari santri atau buku…"} className="w-full rounded-lg border border-slate-200 bg-transparent py-2 pl-9 pr-3 text-sm outline-none focus:ring-2 focus:ring-indigo-500/30 dark:border-slate-700" /></label>}</div>
        {effectiveActiveTab === "circulation" && canReadFineAssessments && !offlineCatalog && <LibraryFinePanel canManage={canManageFines} canIssue={canIssueFines} />}
        {loading ? <div role="status" className="flex items-center justify-center gap-2 p-12 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> Memuat data perpustakaan pesantren…</div>
          : effectiveActiveTab === "dashboard" ? <div className="space-y-5 p-4 sm:p-5"><div><h2 className="font-semibold text-slate-900 dark:text-white">Ringkasan perpustakaan pesantren</h2><p className="mt-1 text-sm text-slate-500">Indikator dihitung dari katalog dan sirkulasi yang dapat diakses akun ini.</p></div><div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{[{ label: "Judul buku", value: snapshot.books.length }, { label: "Eksemplar tersedia", value: availableCopies }, { label: "Sedang dipinjam", value: activeLoans }, { label: "Terlambat", value: overdueLoans }].map((item) => <article key={item.label} className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/40"><p className="text-xs font-medium text-slate-500">{item.label}</p><p className="mt-2 text-2xl font-semibold text-slate-900 dark:text-white">{loading ? "—" : item.value}</p></article>)}</div><article className="rounded-xl border border-slate-200 p-4 dark:border-slate-800"><div className="flex items-center justify-between gap-3"><div><h3 className="font-medium text-slate-900 dark:text-white">Bahan digital</h3><p className="mt-1 text-sm text-slate-500">Berkas privat yang tersedia pada pesantren ini.</p></div><span className="text-xl font-semibold text-slate-900 dark:text-white">{digitalAssetsEnabled ? snapshot.digitalAssets.length : "—"}</span></div>{!digitalAssetsEnabled && <p className="mt-2 text-xs text-amber-700 dark:text-amber-200">Penyimpanan berkas digital belum tersedia.</p>}</article></div>
          : effectiveActiveTab === "catalog" ? (filteredBooks.length ? <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500 dark:bg-slate-950/40"><tr><th className="p-4">Judul / Penulis</th><th className="p-4">Kategori</th><th className="p-4">ISBN</th><th className="p-4">Rak</th><th className="p-4 text-right">Tersedia</th>{canManageCatalog && <th className="p-4 text-right">Aksi</th>}</tr></thead><tbody className="divide-y divide-slate-200 dark:divide-slate-800">{filteredBooks.map((book) => <tr key={book.id}><td className="p-4"><div className="font-medium text-slate-900 dark:text-white">{book.title}</div><div className="mt-1 text-xs text-slate-500">{book.author}</div></td><td className="p-4 text-slate-600 dark:text-slate-300">{book.category}</td><td className="p-4 text-slate-500">{book.isbn || "—"}</td><td className="p-4 text-slate-500">{book.shelf || "—"}</td><td className="p-4 text-right font-medium text-slate-800 dark:text-slate-200">{book.availableCopies}/{book.totalCopies}</td>{canManageCatalog && <td className="p-4 text-right"><button onClick={() => openBookForm(book)} className="rounded-md px-3 py-1.5 text-xs font-medium text-indigo-700 hover:bg-indigo-50 dark:text-indigo-300 dark:hover:bg-indigo-950/40">Ubah</button></td>}</tr>)}</tbody></table></div> : <div className="p-12 text-center"><BookOpen className="mx-auto h-8 w-8 text-slate-300" /><p className="mt-3 font-medium text-slate-800 dark:text-slate-200">{search ? "Buku tidak ditemukan" : "Katalog masih kosong"}</p><p className="mt-1 text-sm text-slate-500">Data lama tidak dimasukkan otomatis. Tinjau hasil pencocokan sebelum memulai impor.</p></div>)
          : effectiveActiveTab === "circulation" ? (filteredCirculations.length ? <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500 dark:bg-slate-950/40"><tr><th className="p-4">Buku</th><th className="p-4">Santri</th><th className="p-4">Tanggal pinjam</th><th className="p-4">Jatuh tempo</th><th className="p-4">Status</th>{canReadCirculationRoster && canManageCirculation && <th className="p-4 text-right">Aksi</th>}</tr></thead><tbody className="divide-y divide-slate-200 dark:divide-slate-800">{filteredCirculations.map((item) => <tr key={item.id}><td className="p-4 font-medium text-slate-900 dark:text-white">{item.bookTitle}</td><td className="p-4 text-slate-600 dark:text-slate-300">{item.student}<div className="text-xs text-slate-500">{item.nis}</div></td><td className="p-4 text-slate-500">{item.borrowDate}</td><td className="p-4 text-slate-500">{item.dueDate}</td><td className="p-4"><span className={`rounded-full px-2.5 py-1 text-xs ${item.status === "Returned" ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300" : item.status === "Overdue" ? "bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300" : "bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300"}`}>{item.status === "Returned" ? `Kembali ${item.returnedDate}` : item.status === "Overdue" ? "Terlambat" : "Dipinjam"}</span></td>{canReadCirculationRoster && canManageCirculation && <td className="p-4 text-right">{item.status !== "Returned" && <button disabled={saving} onClick={() => void returnBook(item)} className="rounded-md px-3 py-1.5 text-xs font-medium text-indigo-700 hover:bg-indigo-50 disabled:opacity-50 dark:text-indigo-300 dark:hover:bg-indigo-950/40">Catat kembali</button>}</td>}</tr>)}</tbody></table></div> : <div className="p-12 text-center"><Users className="mx-auto h-8 w-8 text-slate-300" /><p className="mt-3 font-medium text-slate-800 dark:text-slate-200">Belum ada transaksi peminjaman</p><p className="mt-1 text-sm text-slate-500">Data peminjaman lama dapat diimpor setelah kecocokan buku dan santri diperiksa.</p></div>) : null}
        {effectiveActiveTab === "digital" && !digitalAssetsEnabled && <ERPFeatureStatus title="Perpustakaan Digital" description="Penyimpanan berkas digital belum tersedia. Silakan hubungi administrator pesantren." />}
        {effectiveActiveTab === "digital" && digitalAssetsEnabled && (filteredDigitalAssets.length ? <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500 dark:bg-slate-950/40"><tr><th className="p-4">Judul / Berkas</th><th className="p-4">Jenis</th><th className="p-4">Ukuran</th><th className="p-4">Diunggah</th><th className="p-4 text-right">Aksi</th></tr></thead><tbody className="divide-y divide-slate-200 dark:divide-slate-800">{filteredDigitalAssets.map((asset) => <tr key={asset.id}><td className="p-4"><div className="font-medium text-slate-900 dark:text-white">{asset.title}</div><div className="mt-1 text-xs text-slate-500">{asset.fileName}{asset.description ? ` · ${asset.description}` : ""}</div></td><td className="p-4 text-slate-600 dark:text-slate-300">{asset.contentType === "audio/mpeg" || asset.contentType === "audio/mp4" ? <span className="inline-flex items-center gap-1"><Music className="h-4 w-4" /> Audio</span> : <span className="inline-flex items-center gap-1"><FileText className="h-4 w-4" /> {asset.contentType === "application/epub+zip" ? "EPUB" : "PDF"}</span>}</td><td className="p-4 text-slate-500">{(asset.fileSize / (1024 * 1024)).toFixed(2)} MB</td><td className="p-4 text-slate-500">{asset.uploadedAt ? new Date(asset.uploadedAt).toLocaleDateString("id-ID") : "—"}</td><td className="p-4 text-right"><button onClick={() => void openDigitalAsset(asset)} className="inline-flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-medium text-indigo-700 hover:bg-indigo-50 dark:text-indigo-300 dark:hover:bg-indigo-950/40"><Download className="h-4 w-4" /> Buka privat</button></td></tr>)}</tbody></table></div> : <div className="p-12 text-center"><FileText className="mx-auto h-8 w-8 text-slate-300" /><p className="mt-3 font-medium text-slate-800 dark:text-slate-200">{search ? "Berkas tidak ditemukan" : "Belum ada bahan digital"}</p><p className="mt-1 text-sm text-slate-500">Unggah bahan PDF, EPUB, MP3, atau M4A. Berkas disimpan privat dan tautan hanya berlaku singkat.</p></div>)}
      </ERPSectionNavigation></section>}

      {digitalAssetModal && <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"><form onSubmit={submitDigitalAsset} className="w-full max-w-lg rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900"><div className="flex items-center justify-between border-b border-slate-200 p-5 dark:border-slate-800"><div><h2 className="font-semibold text-slate-900 dark:text-white">Unggah bahan digital</h2><p className="mt-1 text-xs text-slate-500">PDF, EPUB, MP3, atau M4A · maksimal 25 MB · penyimpanan privat.</p></div><button type="button" onClick={() => setDigitalAssetModal(false)} disabled={saving} aria-label="Tutup" className="rounded-md p-1 text-slate-400 hover:bg-slate-100 disabled:opacity-50 dark:hover:bg-slate-800"><X className="h-5 w-5" /></button></div><div className="space-y-4 p-5"><label className="block text-sm font-medium text-slate-700 dark:text-slate-200">Judul bahan<input required maxLength={240} value={digitalAssetForm.title} onChange={(event) => setDigitalAssetForm({ ...digitalAssetForm, title: event.target.value })} className="mt-1.5 w-full rounded-lg border border-slate-200 bg-transparent p-2.5 text-sm dark:border-slate-700" /></label><label className="block text-sm font-medium text-slate-700 dark:text-slate-200">Keterangan <span className="font-normal text-slate-400">(opsional)</span><textarea maxLength={1200} rows={3} value={digitalAssetForm.description} onChange={(event) => setDigitalAssetForm({ ...digitalAssetForm, description: event.target.value })} className="mt-1.5 w-full rounded-lg border border-slate-200 bg-transparent p-2.5 text-sm dark:border-slate-700" /></label><label className="block text-sm font-medium text-slate-700 dark:text-slate-200">Berkas<input required type="file" accept=".pdf,.epub,.mp3,.m4a,application/pdf,application/epub+zip,audio/mpeg,audio/mp4" onChange={(event) => setDigitalAssetFile(event.target.files?.[0] || null)} className="mt-1.5 block w-full rounded-lg border border-slate-200 bg-transparent p-2.5 text-sm file:mr-3 file:rounded-md file:border-0 file:bg-indigo-50 file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-indigo-700 dark:border-slate-700 dark:file:bg-indigo-950/40 dark:file:text-indigo-300" /></label>{digitalAssetFile && <p className="text-xs text-slate-500">{digitalAssetFile.name} · {(digitalAssetFile.size / (1024 * 1024)).toFixed(2)} MB</p>}</div><div className="flex justify-end gap-2 border-t border-slate-200 p-4 dark:border-slate-800"><button type="button" onClick={() => setDigitalAssetModal(false)} disabled={saving} className="rounded-lg px-4 py-2 text-sm text-slate-600 hover:bg-slate-100 disabled:opacity-50 dark:text-slate-300 dark:hover:bg-slate-800">Batal</button><button type="submit" disabled={saving || !digitalAssetFile} className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <UploadCloud className="h-4 w-4" />}{saving ? "Mengunggah…" : "Simpan berkas"}</button></div></form></div>}

      {bookModal && <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"><form onSubmit={submitBook} className="w-full max-w-lg rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900"><div className="flex items-center justify-between border-b border-slate-200 p-5 dark:border-slate-800"><div><h2 className="font-semibold text-slate-900 dark:text-white">{editingBook ? "Ubah data buku" : "Tambah buku"}</h2><p className="mt-1 text-xs text-slate-500">Jumlah eksemplar tidak bisa di bawah peminjaman aktif.</p></div><button type="button" onClick={() => setBookModal(false)} aria-label="Tutup" className="rounded-md p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"><X className="h-5 w-5" /></button></div><div className="grid gap-4 p-5 sm:grid-cols-2"><label className="text-sm font-medium text-slate-700 dark:text-slate-200 sm:col-span-2">Judul<input required maxLength={240} value={bookForm.title} onChange={(event) => setBookForm({ ...bookForm, title: event.target.value })} className="mt-1.5 w-full rounded-lg border border-slate-200 bg-transparent p-2.5 text-sm dark:border-slate-700" /></label><label className="text-sm font-medium text-slate-700 dark:text-slate-200">Penulis<input required maxLength={180} value={bookForm.author} onChange={(event) => setBookForm({ ...bookForm, author: event.target.value })} className="mt-1.5 w-full rounded-lg border border-slate-200 bg-transparent p-2.5 text-sm dark:border-slate-700" /></label><label className="text-sm font-medium text-slate-700 dark:text-slate-200">Kategori<select required value={bookForm.categoryReferenceId} onChange={(event) => setBookForm({ ...bookForm, categoryReferenceId: event.target.value })} className="mt-1.5 w-full rounded-lg border border-slate-200 bg-transparent p-2.5 text-sm dark:border-slate-700"><option value="">Pilih kategori buku</option>{snapshot.bookCategories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select>{!snapshot.bookCategories.length && <span className="mt-1 block text-xs text-amber-700">Buka Pengaturan kategori modul ini untuk menambahkan pilihan baku.</span>}</label><label className="text-sm font-medium text-slate-700 dark:text-slate-200">ISBN<input maxLength={32} value={bookForm.isbn} onChange={(event) => setBookForm({ ...bookForm, isbn: event.target.value })} className="mt-1.5 w-full rounded-lg border border-slate-200 bg-transparent p-2.5 text-sm dark:border-slate-700" /></label><label className="text-sm font-medium text-slate-700 dark:text-slate-200">Jumlah eksemplar<input required type="number" min={0} max={100000} value={bookForm.totalCopies} onChange={(event) => setBookForm({ ...bookForm, totalCopies: Number(event.target.value) })} className="mt-1.5 w-full rounded-lg border border-slate-200 bg-transparent p-2.5 text-sm dark:border-slate-700" /></label><label className="text-sm font-medium text-slate-700 dark:text-slate-200 sm:col-span-2">Lokasi rak<input maxLength={80} value={bookForm.shelf} onChange={(event) => setBookForm({ ...bookForm, shelf: event.target.value })} className="mt-1.5 w-full rounded-lg border border-slate-200 bg-transparent p-2.5 text-sm dark:border-slate-700" /></label></div><div className="flex justify-end gap-2 border-t border-slate-200 p-4 dark:border-slate-800"><button type="button" onClick={() => setBookModal(false)} disabled={saving} className="rounded-lg px-4 py-2 text-sm text-slate-600 hover:bg-slate-100 disabled:opacity-50 dark:text-slate-300 dark:hover:bg-slate-800">Batal</button><button type="submit" disabled={saving || !bookForm.categoryReferenceId} className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">{saving && <Loader2 className="h-4 w-4 animate-spin" />}Simpan</button></div></form></div>}

      {checkoutModal && <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"><form onSubmit={submitCheckout} className="w-full max-w-md rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900"><div className="flex items-center justify-between border-b border-slate-200 p-5 dark:border-slate-800"><div><h2 className="font-semibold text-slate-900 dark:text-white">Catat peminjaman</h2><p className="mt-1 text-xs text-slate-500">Ketersediaan dan jumlah eksemplar diperiksa kembali sebelum peminjaman dicatat.</p></div><button type="button" onClick={() => setCheckoutModal(false)} aria-label="Tutup" className="rounded-md p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"><X className="h-5 w-5" /></button></div><div className="space-y-4 p-5"><label className="block text-sm font-medium text-slate-700 dark:text-slate-200">Santri<select required value={checkoutForm.studentId} onChange={(event) => setCheckoutForm({ ...checkoutForm, studentId: event.target.value })} className="mt-1.5 w-full rounded-lg border border-slate-200 bg-transparent p-2.5 text-sm dark:border-slate-700"><option value="">Pilih santri</option>{snapshot.students.map((student) => <option key={student.id} value={student.id}>{student.name}{student.nis ? ` · ${student.nis}` : ""}</option>)}</select></label><label className="block text-sm font-medium text-slate-700 dark:text-slate-200">Buku<select required value={checkoutForm.bookId} onChange={(event) => setCheckoutForm({ ...checkoutForm, bookId: event.target.value })} className="mt-1.5 w-full rounded-lg border border-slate-200 bg-transparent p-2.5 text-sm dark:border-slate-700"><option value="">Pilih buku tersedia</option>{snapshot.books.filter((book) => book.availableCopies > 0).map((book) => <option key={book.id} value={book.id}>{book.title} · tersedia {book.availableCopies}</option>)}</select></label><div className="grid grid-cols-2 gap-3"><label className="text-sm font-medium text-slate-700 dark:text-slate-200">Tanggal pinjam<input required type="date" value={checkoutForm.borrowedOn} onChange={(event) => setCheckoutForm({ ...checkoutForm, borrowedOn: event.target.value })} className="mt-1.5 w-full rounded-lg border border-slate-200 bg-transparent p-2.5 text-sm dark:border-slate-700" /></label><label className="text-sm font-medium text-slate-700 dark:text-slate-200">Jatuh tempo<input required type="date" value={checkoutForm.dueOn} onChange={(event) => setCheckoutForm({ ...checkoutForm, dueOn: event.target.value })} className="mt-1.5 w-full rounded-lg border border-slate-200 bg-transparent p-2.5 text-sm dark:border-slate-700" /></label></div></div><div className="flex justify-end gap-2 border-t border-slate-200 p-4 dark:border-slate-800"><button type="button" onClick={() => setCheckoutModal(false)} disabled={saving} className="rounded-lg px-4 py-2 text-sm text-slate-600 hover:bg-slate-100 disabled:opacity-50 dark:text-slate-300 dark:hover:bg-slate-800">Batal</button><button type="submit" disabled={saving || !checkoutForm.studentId || !checkoutForm.bookId} className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">{saving && <Loader2 className="h-4 w-4 animate-spin" />}Simpan peminjaman</button></div></form></div>}
    </main>
  );
}

