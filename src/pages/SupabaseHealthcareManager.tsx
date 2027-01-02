import { ERPSectionNavigation, groupERPSections } from "../components/ERPSectionNavigation";
import { toERPUserMessage } from "../utils/userMessages";
import { publicRuntimeConfigValue } from "../runtimeConfig";
import { legacyArchiveImportEnabled } from "../runtimeBackend";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Activity, AlertCircle, CheckCircle2, ClipboardList, Download, FileText, Package, Plus, RefreshCw, ShieldCheck, Stethoscope, UserRound } from "lucide-react";
import { getAccessToken } from "../authSession";
import { useAuth } from "../contexts/AuthContext";
import { ERPLoadingSkeleton } from "../components/ERPDesignSystem";
import { SupabaseModuleReferenceSettings } from "../components/SupabaseReferenceCatalogManager";
import { isRolePermissionAllowed } from "../rbac";

type Student = { id: string; name: string; nis: string; grade: string; status: string };
type HealthcareRecord = { id: string; student_id: string | null; blood_type: string; height_cm: number | null; weight_kg: number | null; allergies: string; chronic_conditions: string; last_check: string | null; student: Student | null };
type GrowthAssessment = { id: string; student_id: string | null; measured_on: string; height_cm: number; weight_kg: number; bmi: number; observation: string; student: Student | null };
type DentalAssessment = { id: string; student_id: string | null; examined_on: string; oral_status: string; brushing_status: string; findings: string; care_plan: string; student: Student | null };
type Visit = { id: string; student_id: string | null; visit_date: string; visit_time: string; complaint: string; temperature_c: number | null; diagnosis: string; action_taken: string; status: string; student: Student | null };
type Medicine = { id: string; name: string; category: string; category_reference_id: string | null; stock_quantity: number; min_stock: number; unit: string; unit_reference_id: string | null; expires_on: string | null; stockStatus: string };
type ReferenceChoice = { id: string; name: string; description: string };
type Movement = { id: string; medicine_id: string; medicineName: string; quantity_delta: number; reason: string; created_at: string };
type Snapshot = { students: Student[]; records: HealthcareRecord[]; visits: Visit[]; medicines: Medicine[]; movements: Movement[]; growthAssessments: GrowthAssessment[]; dentalAssessments: DentalAssessment[]; medicineCategories: ReferenceChoice[]; medicineUnits: ReferenceChoice[] };
type ImportPreview = { snapshotFingerprint: string; counts: Record<string, number>; issues: Array<{ code: string; recordRef: string }>; issueCount: number; blockingCount: number; canApply: boolean };
type Tab = "visits" | "records" | "growth-assessments" | "dental-assessments" | "medicines" | "overview" | "daily-stats";
const HEALTHCARE_TABS: Array<{ id: Tab; label: string }> = [
  { id: "visits", label: "Riwayat Kunjungan UKS" },
  { id: "records", label: "Profil Medis Santri" },
  { id: "growth-assessments", label: "Pertumbuhan" },
  { id: "dental-assessments", label: "Kesehatan Gigi" },
  { id: "medicines", label: "Inventaris Obat" },
  { id: "overview", label: "Ringkasan" },
  { id: "daily-stats", label: "Statistik Harian" },
];

const EMPTY: Snapshot = { students: [], records: [], visits: [], medicines: [], movements: [], growthAssessments: [], dentalAssessments: [], medicineCategories: [], medicineUnits: [] };
const FIELD = "mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-rose-500 focus:ring-2 focus:ring-rose-100 dark:border-white/10 dark:bg-slate-950 dark:text-slate-100";
const LABEL = "block text-sm font-medium text-slate-700 dark:text-slate-300";
const BUTTON = "inline-flex items-center justify-center gap-2 rounded-xl bg-rose-700 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-rose-800 disabled:cursor-not-allowed disabled:opacity-50";
const IMPORT_ENABLED = legacyArchiveImportEnabled;

function medicineStockStatusLabel(status: string) {
  switch (status) {
    case "Sufficient": return "Stok mencukupi";
    case "Low Stock": return "Stok menipis";
    case "Out of Stock": return "Stok habis";
    default: return "Status stok belum diketahui";
  }
}

async function requestHealthcare(path: string, init: RequestInit = {}) {
  const token = await getAccessToken();
  if (!token) throw new Error("Sesi Anda telah berakhir. Silakan masuk kembali.");
  const headers = new Headers(init.headers || {});
  headers.set("Authorization", "Bearer " + token); headers.set("Accept", "application/json");
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  const response = await fetch(path, { ...init, headers, cache: "no-store" });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || "Layanan UKS belum dapat diproses.");
  return result;
}

export function SupabaseHealthcareManager() {
  const { role, user } = useAuth();
  const can = (permissionId: string) => isRolePermissionAllowed(role, permissionId, user?.modulePermissions);
  const canReadStudentIdentifiers = can("healthcare.field.student-identifiers");
  const canReadMedicalRecords = can("healthcare.field.medical-records");
  const canReadGrowthAssessments = can("healthcare.field.growth-assessments") && can("healthcare.field.student-identifiers");
  const canReadDentalAssessments = can("healthcare.field.dental-assessments") && can("healthcare.field.student-identifiers");
  const canReadVisitDetails = can("healthcare.field.visit-details");
  const canReadMedicineInventory = can("healthcare.field.medicine-inventory");
  const canReadStockMovements = can("healthcare.field.stock-movements");
  const canManageRecords = can("healthcare.action.manage-records") && canReadMedicalRecords && canReadStudentIdentifiers;
  const canRecordGrowthAssessment = can("healthcare.action.record-growth-assessment") && canReadGrowthAssessments;
  const canRecordDentalAssessment = can("healthcare.action.record-dental-assessment") && canReadDentalAssessments;
  const canCreateVisit = can("healthcare.action.create-visit") && canReadVisitDetails && canReadStudentIdentifiers;
  const canManageMedicines = can("healthcare.action.manage-medicines") && canReadMedicineInventory;
  const canAdjustStock = can("healthcare.action.adjust-stock") && canReadMedicineInventory && canReadStockMovements;
  const canManageMedicineCatalog = can("healthcare.action.manage-medicine-catalog");
  const canExportVisits = can("healthcare.action.export-report") && canReadVisitDetails;
  const visibleTabs = HEALTHCARE_TABS.filter((item) => {
    if (!can(`healthcare.tab.${item.id}`)) return false;
    if (item.id === "visits") return canReadVisitDetails;
    if (item.id === "records") return canReadMedicalRecords;
    if (item.id === "growth-assessments") return canReadGrowthAssessments;
    if (item.id === "dental-assessments") return canReadDentalAssessments;
    if (item.id === "medicines") return canReadMedicineInventory;
    if (item.id === "overview") return canReadVisitDetails || canReadMedicineInventory;
    if (item.id === "daily-stats") return canReadVisitDetails && canReadMedicineInventory && canReadStockMovements;
    return true;
  });
  const [snapshot, setSnapshot] = useState<Snapshot>(EMPTY);
  const [tab, setTab] = useState<Tab>("visits");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState("");
  const [recordDraft, setRecordDraft] = useState({ studentId: "", bloodType: "", heightCm: "", weightKg: "", allergies: "", chronicConditions: "", lastCheck: "" });
  const [growthDraft, setGrowthDraft] = useState({ studentId: "", measuredOn: new Date().toISOString().slice(0, 10), heightCm: "", weightKg: "", observation: "" });
  const [dentalDraft, setDentalDraft] = useState({ studentId: "", examinedOn: new Date().toISOString().slice(0, 10), oralStatus: "routine", brushingStatus: "not_assessed", findings: "", carePlan: "" });
  const [visitDraft, setVisitDraft] = useState({ studentId: "", visitDate: new Date().toISOString().slice(0, 10), visitTime: new Date().toTimeString().slice(0, 5), complaint: "", temperatureC: "", diagnosis: "", actionTaken: "", status: "monitoring" });
  const [medicineDraft, setMedicineDraft] = useState({ name: "", categoryReferenceId: "", initialStock: "0", minStock: "0", unitReferenceId: "", expiresOn: "" });
  const [adjustmentDraft, setAdjustmentDraft] = useState<Record<string, { direction: "in" | "out"; quantity: string; reason: string }>>({});
  const [importPreview, setImportPreview] = useState<ImportPreview | null>(null);

  const visibleTabIds = visibleTabs.map((item) => item.id).join("|");
  const firstVisibleTab = visibleTabs[0]?.id || "visits";
  const currentTabIsVisible = visibleTabs.some((item) => item.id === tab);
  useEffect(() => {
    if (currentTabIsVisible) return;
    setTab(firstVisibleTab);
  }, [currentTabIsVisible, firstVisibleTab, visibleTabIds]);

  const refresh = useCallback(async () => {
    setLoading(true); setError("");
    try { setSnapshot({ ...EMPTY, ...(await requestHealthcare("/api/healthcare/snapshot")) }); }
    catch (cause: any) { setSnapshot(EMPTY); setError(toERPUserMessage(cause, "Data UKS belum dapat dimuat.")); }
    finally { setLoading(false); }
  }, [user?.tenantId, user?.uid]);
  useEffect(() => { void refresh(); }, [refresh]);

  const save = async (path: string, body: Record<string, unknown>, message: string) => {
    setBusy(true); setError(""); setNotice("");
    try { await requestHealthcare(path, { method: "POST", body: JSON.stringify(body) }); setNotice(message); await refresh(); return true; }
    catch (cause: any) { setError(toERPUserMessage(cause, "Data belum tersimpan.")); return false; }
    finally { setBusy(false); }
  };

  const saveRecord = async (event: React.FormEvent) => {
    event.preventDefault();
    const ok = await save("/api/healthcare/records", { ...recordDraft, heightCm: recordDraft.heightCm || null, weightKg: recordDraft.weightKg || null, lastCheck: recordDraft.lastCheck || null }, "Profil medis tersimpan.");
    if (ok) setRecordDraft({ studentId: "", bloodType: "", heightCm: "", weightKg: "", allergies: "", chronicConditions: "", lastCheck: "" });
  };
  const saveGrowthAssessment = async (event: React.FormEvent) => {
    event.preventDefault();
    const ok = await save("/api/healthcare/growth-assessments", {
      ...growthDraft, heightCm: Number(growthDraft.heightCm), weightKg: Number(growthDraft.weightKg), clientRequestId: crypto.randomUUID(),
    }, "Pengukuran pertumbuhan tercatat sebagai riwayat baru.");
    if (ok) setGrowthDraft((old) => ({ ...old, heightCm: "", weightKg: "", observation: "" }));
  };
  const saveDentalAssessment = async (event: React.FormEvent) => {
    event.preventDefault();
    const ok = await save("/api/healthcare/dental-assessments", {
      ...dentalDraft, clientRequestId: crypto.randomUUID(),
    }, "Pemeriksaan kesehatan gigi tercatat.");
    if (ok) setDentalDraft((old) => ({ ...old, findings: "", carePlan: "" }));
  };
  const editRecord = (record: HealthcareRecord) => setRecordDraft({ studentId: record.student_id || "", bloodType: record.blood_type, heightCm: record.height_cm == null ? "" : String(record.height_cm), weightKg: record.weight_kg == null ? "" : String(record.weight_kg), allergies: record.allergies, chronicConditions: record.chronic_conditions, lastCheck: record.last_check || "" });
  const saveVisit = async (event: React.FormEvent) => {
    event.preventDefault();
    const ok = await save("/api/healthcare/visits", { ...visitDraft, temperatureC: visitDraft.temperatureC || null, clientRequestId: crypto.randomUUID() }, "Kunjungan UKS tersimpan.");
    if (ok) setVisitDraft((old) => ({ ...old, complaint: "", temperatureC: "", diagnosis: "", actionTaken: "" }));
  };
  const saveMedicine = async (event: React.FormEvent) => {
    event.preventDefault();
    const ok = await save("/api/healthcare/medicines", { ...medicineDraft, initialStock: Number(medicineDraft.initialStock), minStock: Number(medicineDraft.minStock), expiresOn: medicineDraft.expiresOn || null, clientRequestId: crypto.randomUUID() }, "Obat ditambahkan dan saldo awal dicatat.");
    if (ok) setMedicineDraft({ name: "", categoryReferenceId: "", initialStock: "0", minStock: "0", unitReferenceId: "", expiresOn: "" });
  };
  const adjustStock = async (medicine: Medicine) => {
    const draft = adjustmentDraft[medicine.id] || { direction: "in" as const, quantity: "", reason: "" };
    const quantity = Number(draft.quantity);
    if (!Number.isInteger(quantity) || quantity <= 0 || !draft.reason.trim()) return;
    const ok = await save("/api/healthcare/stock-adjustments", { medicineId: medicine.id, delta: draft.direction === "in" ? quantity : -quantity, reason: draft.reason, requestId: crypto.randomUUID() }, "Mutasi stok tercatat.");
    if (ok) setAdjustmentDraft((old) => ({ ...old, [medicine.id]: { ...draft, quantity: "", reason: "" } }));
  };

  const previewLegacyImport = async () => {
    setBusy(true); setError(""); setNotice(""); setImportPreview(null);
    try { const result = await requestHealthcare("/api/healthcare/legacy/import", { method: "POST", body: JSON.stringify({ action: "preview" }) }); setImportPreview(result); setNotice("Pratinjau UKS selesai. Tinjau konflik pemetaan sebelum menerapkan."); }
    catch (cause: any) { setError(toERPUserMessage(cause, "Pratinjau data UKS gagal.")); }
    finally { setBusy(false); }
  };
  const applyLegacyImport = async () => {
    if (!importPreview?.canApply || !window.confirm(`Impor ${importPreview.counts.ready} data UKS yang dipetakan ke daftar santri pesantren ini?`)) return;
    setBusy(true); setError(""); setNotice("");
    try { const result = await requestHealthcare("/api/healthcare/legacy/import", { method: "POST", body: JSON.stringify({ action: "apply", expectedFingerprint: importPreview.snapshotFingerprint }) }); setNotice(`Impor selesai: ${result.imported} data ditambahkan, ${result.skipped} dilewati karena sudah sama.`); setImportPreview(null); await refresh(); }
    catch (cause: any) { setError(toERPUserMessage(cause, "Impor UKS gagal.")); }
    finally { setBusy(false); }
  };

  const filteredVisits = useMemo(() => snapshot.visits.filter((visit) => `${visit.student?.name || ""} ${visit.student?.nis || ""} ${visit.complaint}`.toLowerCase().includes(search.toLowerCase())), [snapshot.visits, search]);
  const filteredRecords = useMemo(() => snapshot.records.filter((record) => `${record.student?.name || ""} ${record.student?.nis || ""} ${record.allergies} ${record.chronic_conditions}`.toLowerCase().includes(search.toLowerCase())), [snapshot.records, search]);
  const filteredMedicines = useMemo(() => snapshot.medicines.filter((medicine) => `${medicine.name} ${medicine.category}`.toLowerCase().includes(search.toLowerCase())), [snapshot.medicines, search]);
  const lowStock = snapshot.medicines.filter((item) => item.stockStatus !== "Sufficient").length;
  const metricItems = [
    ...(canReadVisitDetails ? [{ label: "Kunjungan", value: snapshot.visits.length, icon: Stethoscope }] : []),
    ...(canReadMedicalRecords ? [{ label: "Profil medis", value: snapshot.records.length, icon: UserRound }] : []),
    ...(canReadMedicineInventory ? [{ label: "Jenis obat", value: snapshot.medicines.length, icon: Package }] : []),
    ...(canReadMedicineInventory && canReadStockMovements ? [{ label: "Stok perlu perhatian", value: lowStock, icon: Activity }] : []),
  ];
  const dailyStats = useMemo(() => {
    const byDate = new Map<string, { date: string; visits: number; monitoring: number; completed: number; referred: number; stockOut: number }>();
    for (const visit of snapshot.visits) {
      const date = String(visit.visit_date || "").slice(0, 10);
      if (!date) continue;
      const row = byDate.get(date) || { date, visits: 0, monitoring: 0, completed: 0, referred: 0, stockOut: 0 };
      row.visits += 1;
      if (visit.status === "monitoring") row.monitoring += 1;
      else if (visit.status === "completed") row.completed += 1;
      else if (visit.status === "referred") row.referred += 1;
      byDate.set(date, row);
    }
    for (const movement of snapshot.movements) {
      const date = String(movement.created_at || "").slice(0, 10);
      if (!date || Number(movement.quantity_delta) >= 0) continue;
      const row = byDate.get(date) || { date, visits: 0, monitoring: 0, completed: 0, referred: 0, stockOut: 0 };
      row.stockOut += Math.abs(Number(movement.quantity_delta) || 0);
      byDate.set(date, row);
    }
    return [...byDate.values()].sort((a, b) => b.date.localeCompare(a.date));
  }, [snapshot.visits, snapshot.movements]);

  const exportVisits = () => {
    if (!canExportVisits || !snapshot.visits.length) return;
    const rows = [["Tanggal", "Waktu", "NIS", "Santri", "Keluhan", "Suhu C", "Diagnosis", "Tindakan", "Status"], ...snapshot.visits.map((visit) => [visit.visit_date, visit.visit_time, visit.student?.nis || "", visit.student?.name || "", visit.complaint, visit.temperature_c ?? "", visit.diagnosis, visit.action_taken, visit.status])];
    const csv = rows.map((row) => row.map((value) => `"${String(value ?? "").replace(/"/g, '""')}"`).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a"); link.href = url; link.download = `kunjungan-uks-${new Date().toISOString().slice(0, 10)}.csv`; link.click(); URL.revokeObjectURL(url);
  };

  if (!["Admin", "SuperAdmin"].includes(role || "")) return <div className="mx-auto max-w-3xl rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-900">Rekam medis UKS hanya dapat dibuka oleh Admin yang memiliki izin Kesehatan.</div>;
  if (!visibleTabs.length) return <div className="mx-auto max-w-3xl rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-700 dark:border-white/10 dark:bg-slate-900 dark:text-slate-200">Belum ada bagian Kesehatan dan UKS yang diberikan kepada akun ini.</div>;

  return <main className="mx-auto max-w-7xl space-y-6 p-4 sm:p-7">
    <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between"><div><div className="mb-2 inline-flex items-center gap-2 rounded-full bg-rose-50 px-3 py-1 text-xs font-semibold text-rose-800 dark:bg-rose-400/10 dark:text-rose-200"><ShieldCheck className="h-3.5 w-3.5" />Data pesantren</div><h1 className="text-2xl font-bold text-slate-900 dark:text-white">Clinic</h1><p className="mt-1 text-sm text-slate-500">Kelola profil medis, catatan kunjungan, dan persediaan obat santri.</p></div><div className="flex gap-2">{canExportVisits && <button type="button" onClick={exportVisits} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 dark:border-white/10 dark:text-slate-200"><Download className="h-4 w-4" />Ekspor CSV</button>}<button type="button" onClick={() => void refresh()} disabled={loading} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 disabled:opacity-50 dark:border-white/10 dark:bg-slate-900 dark:text-slate-200"><RefreshCw className={loading ? "h-4 w-4 animate-spin" : "h-4 w-4"} />Muat ulang</button></div></header>
    <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900 dark:border-rose-400/20 dark:bg-rose-400/10 dark:text-rose-100"><strong>Jaga kerahasiaan data kesehatan.</strong> Catatan medis hanya untuk pengguna yang berwenang dan keperluan pelayanan UKS.</div>
    {error && <div role="alert" className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800 dark:border-rose-400/20 dark:bg-rose-400/10 dark:text-rose-200"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />{error}</div>}{notice && <div role="status" className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800 dark:border-emerald-400/20 dark:bg-emerald-400/10 dark:text-emerald-200"><CheckCircle2 className="h-4 w-4" />{notice}</div>}
    {IMPORT_ENABLED && <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-slate-900"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-semibold">Impor data UKS lama</h2><p className="mt-1 text-sm text-slate-500">Mencocokkan NIS dan nama ke daftar santri. Notifikasi yang berisi informasi kesehatan tidak ikut diimpor.</p></div><button type="button" onClick={() => void previewLegacyImport()} disabled={busy} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold disabled:opacity-50 dark:border-white/10"><RefreshCw className="h-4 w-4" />Pratinjau</button></div><p className="rounded-lg bg-slate-50 p-3 text-xs text-slate-600 dark:bg-white/5 dark:text-slate-300">Sumber lama tidak memiliki ambang stok yang konsisten; impor mempertahankan kuantitas dan mengatur ambang awal ke 0 agar tidak mengarang tingkat minimum.</p>{importPreview && <><div className="flex flex-wrap gap-2 text-xs">{[["Profil", importPreview.counts.profiles], ["Kunjungan", importPreview.counts.visits], ["Obat", importPreview.counts.medicines], ["Siap", importPreview.counts.ready]].map(([label, value]) => <span key={String(label)} className="rounded-lg bg-slate-100 px-3 py-2 dark:bg-white/5">{label}: <strong>{value}</strong></span>)}</div>{importPreview.issueCount > 0 && <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-400/20 dark:bg-amber-400/10 dark:text-amber-100"><strong>{importPreview.blockingCount} konflik memblokir impor.</strong><ul className="mt-2 space-y-1">{importPreview.issues.slice(0, 8).map((issue, i) => <li key={`${issue.recordRef}-${i}`}>{issue.code} · {issue.recordRef}</li>)}</ul></div>}<button type="button" disabled={busy || !importPreview.canApply} onClick={() => void applyLegacyImport()} className={BUTTON}><FileText className="h-4 w-4" />Terapkan impor</button></>}</section>}
    {loading
      ? <ERPLoadingSkeleton variant="metrics" label="Memuat ringkasan UKS…" rows={4} />
      : <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{metricItems.map((item) => <article key={item.label} className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-slate-900"><div className="flex items-center justify-between text-sm text-slate-500">{item.label}<item.icon className="h-4 w-4 text-rose-700" /></div><p className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">{item.value}</p></article>)}</div>}
    <ERPSectionNavigation label="Bagian modul UKS" items={groupERPSections(visibleTabs, { "Pelayanan": ["visits", "records", "growth-assessments", "dental-assessments"], "Persediaan": ["medicines"], "Laporan": ["overview", "daily-stats"] })} value={tab} onChange={(id) => { setTab(id as Tab); setSearch(""); }}>
    {canManageMedicineCatalog && can("healthcare.tab.medicines") && <SupabaseModuleReferenceSettings domains={["healthcare_medicine_category", "healthcare_medicine_unit"]} label="Pengaturan obat dan satuan" />}
    {tab === "daily-stats" ? (loading ? <ERPLoadingSkeleton variant="panel" label="Memuat statistik harian UKS…" rows={4} /> : <section className="space-y-4">
      <div><h2 className="font-semibold text-slate-900 dark:text-white">Statistik Harian</h2><p className="mt-1 text-sm text-slate-500">Agregasi dari kunjungan dan mutasi stok yang termuat pada data pesantren. Status kunjungan mengikuti alur pemantauan / selesai / dirujuk.</p></div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{[{ label: "Hari tercatat", value: dailyStats.length }, { label: "Total kunjungan", value: snapshot.visits.length }, { label: "Pemantauan aktif", value: snapshot.visits.filter((item) => item.status === "monitoring").length }, { label: "Stok perlu perhatian", value: lowStock }].map((item) => <article key={item.label} className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-slate-900"><p className="text-xs text-slate-500">{item.label}</p><p className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">{item.value}</p></article>)}</div>
      {dailyStats.length ? <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white dark:border-white/10 dark:bg-slate-900"><table className="w-full min-w-[720px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500 dark:bg-slate-950"><tr>{["Tanggal", "Kunjungan", "Pemantauan", "Selesai", "Dirujuk", "Stok keluar"].map((title) => <th key={title} className="px-4 py-3 font-semibold">{title}</th>)}</tr></thead><tbody className="divide-y divide-slate-100 dark:divide-white/5">{dailyStats.map((row) => <tr key={row.date}><td className="px-4 py-3 font-medium text-slate-900 dark:text-white">{row.date}</td><td className="px-4 py-3">{row.visits}</td><td className="px-4 py-3">{row.monitoring}</td><td className="px-4 py-3">{row.completed}</td><td className="px-4 py-3">{row.referred}</td><td className="px-4 py-3">{row.stockOut}</td></tr>)}</tbody></table></div> : <Empty message="Belum ada kunjungan atau mutasi untuk diringkas per hari." />}
    </section>) : loading ? <ERPLoadingSkeleton variant="panel" label="Memuat data UKS…" rows={4} /> : <>
      {tab !== "overview" && <label className={LABEL}>Cari<input className={FIELD} value={search} onChange={(event) => setSearch(event.target.value)} placeholder={canReadStudentIdentifiers ? "Nama santri, NIS, keluhan, atau nama obat" : "Cari keluhan atau nama obat"} /></label>}
      {tab === "visits" && <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(320px,0.72fr)]"><section className="space-y-3">{filteredVisits.length ? filteredVisits.map((visit) => <article key={visit.id} className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-slate-900"><div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="font-semibold text-slate-900 dark:text-white">{visit.student?.name || (canReadStudentIdentifiers ? "Santri diarsipkan" : "Identitas disamarkan")} <span className="font-normal text-slate-500">· {visit.student?.nis || ""}</span></h2><p className="mt-1 text-xs text-slate-500">{visit.visit_date} · {String(visit.visit_time).slice(0, 5)} · {visit.status}</p></div>{visit.temperature_c != null && <span className="rounded-lg bg-rose-50 px-2 py-1 text-xs text-rose-800 dark:bg-rose-400/10 dark:text-rose-200">{visit.temperature_c} °C</span>}</div><p className="mt-3 text-sm text-slate-700 dark:text-slate-200">Keluhan: {visit.complaint}</p>{visit.diagnosis && <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">Diagnosis: {visit.diagnosis}</p>}{visit.action_taken && <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">Tindakan: {visit.action_taken}</p>}</article>) : <Empty message="Belum ada kunjungan UKS." />}</section><form onSubmit={saveVisit} hidden={!canCreateVisit} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-slate-900"><h2 className="font-semibold">Catat kunjungan</h2><label className={LABEL}>Santri<select required className={FIELD} value={visitDraft.studentId} onChange={(e) => setVisitDraft({ ...visitDraft, studentId: e.target.value })}><option value="">Pilih dari daftar santri</option>{snapshot.students.map((student) => <option key={student.id} value={student.id}>{student.name} · {student.nis}</option>)}</select></label><div className="grid gap-3 sm:grid-cols-2"><label className={LABEL}>Tanggal<input required type="date" className={FIELD} value={visitDraft.visitDate} onChange={(e) => setVisitDraft({ ...visitDraft, visitDate: e.target.value })} /></label><label className={LABEL}>Waktu<input required type="time" className={FIELD} value={visitDraft.visitTime} onChange={(e) => setVisitDraft({ ...visitDraft, visitTime: e.target.value })} /></label></div><label className={LABEL}>Keluhan<input required maxLength={3000} className={FIELD} value={visitDraft.complaint} onChange={(e) => setVisitDraft({ ...visitDraft, complaint: e.target.value })} /></label><div className="grid gap-3 sm:grid-cols-2"><label className={LABEL}>Suhu °C<input type="number" min="25" max="45" step="0.1" className={FIELD} value={visitDraft.temperatureC} onChange={(e) => setVisitDraft({ ...visitDraft, temperatureC: e.target.value })} /></label><label className={LABEL}>Status<select className={FIELD} value={visitDraft.status} onChange={(e) => setVisitDraft({ ...visitDraft, status: e.target.value })}><option value="monitoring">Pemantauan</option><option value="completed">Selesai</option><option value="referred">Dirujuk</option></select></label></div><label className={LABEL}>Diagnosis<textarea maxLength={3000} rows={2} className={FIELD} value={visitDraft.diagnosis} onChange={(e) => setVisitDraft({ ...visitDraft, diagnosis: e.target.value })} /></label><label className={LABEL}>Tindakan<textarea maxLength={5000} rows={3} className={FIELD} value={visitDraft.actionTaken} onChange={(e) => setVisitDraft({ ...visitDraft, actionTaken: e.target.value })} /></label><button disabled={busy || !snapshot.students.length} className={BUTTON}><Plus className="h-4 w-4" />Simpan kunjungan</button></form></div>}
      {tab === "records" && <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(320px,0.72fr)]"><section className="space-y-3">{filteredRecords.length ? filteredRecords.map((record) => <article key={record.id} className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-slate-900"><div className="flex items-start justify-between gap-3"><div><h2 className="font-semibold text-slate-900 dark:text-white">{record.student?.name || (canReadStudentIdentifiers ? "Santri diarsipkan" : "Identitas disamarkan")} <span className="font-normal text-slate-500">· {record.student?.nis || ""}</span></h2><p className="mt-1 text-sm text-slate-500">Golongan darah: {record.blood_type || "Belum dicatat"} · TB {record.height_cm ?? "—"} cm · BB {record.weight_kg ?? "—"} kg</p></div><button type="button" onClick={() => editRecord(record)} hidden={!canManageRecords} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold dark:border-white/10">Ubah</button></div><div className="mt-3 grid gap-2 text-sm sm:grid-cols-2"><p><strong>Alergi:</strong> {record.allergies || "Tidak dicatat"}</p><p><strong>Kondisi kronis:</strong> {record.chronic_conditions || "Tidak dicatat"}</p></div><p className="mt-2 text-xs text-slate-500">Pemeriksaan terakhir: {record.last_check || "Belum dicatat"}</p></article>) : <Empty message="Belum ada profil medis." />}</section><form onSubmit={saveRecord} hidden={!canManageRecords} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-slate-900"><h2 className="font-semibold">Simpan profil medis</h2><label className={LABEL}>Santri<select required className={FIELD} value={recordDraft.studentId} onChange={(e) => setRecordDraft({ ...recordDraft, studentId: e.target.value })}><option value="">Pilih dari daftar santri</option>{snapshot.students.map((student) => <option key={student.id} value={student.id}>{student.name} · {student.nis}</option>)}</select></label><label className={LABEL}>Golongan darah<select className={FIELD} value={recordDraft.bloodType} onChange={(e) => setRecordDraft({ ...recordDraft, bloodType: e.target.value })}><option value="">Belum dicatat</option>{["A","B","AB","O","A+","A-","B+","B-","AB+","AB-","O+","O-"].map((value) => <option key={value}>{value}</option>)}</select></label><div className="grid gap-3 sm:grid-cols-2"><label className={LABEL}>Tinggi cm<input type="number" min="20" max="250" step="0.1" className={FIELD} value={recordDraft.heightCm} onChange={(e) => setRecordDraft({ ...recordDraft, heightCm: e.target.value })} /></label><label className={LABEL}>Berat kg<input type="number" min="1" max="400" step="0.1" className={FIELD} value={recordDraft.weightKg} onChange={(e) => setRecordDraft({ ...recordDraft, weightKg: e.target.value })} /></label></div><label className={LABEL}>Alergi<textarea maxLength={3000} rows={2} className={FIELD} value={recordDraft.allergies} onChange={(e) => setRecordDraft({ ...recordDraft, allergies: e.target.value })} /></label><label className={LABEL}>Kondisi kronis<textarea maxLength={3000} rows={2} className={FIELD} value={recordDraft.chronicConditions} onChange={(e) => setRecordDraft({ ...recordDraft, chronicConditions: e.target.value })} /></label><label className={LABEL}>Tanggal pemeriksaan<input type="date" className={FIELD} value={recordDraft.lastCheck} onChange={(e) => setRecordDraft({ ...recordDraft, lastCheck: e.target.value })} /></label><div className="flex gap-2"><button disabled={busy} className={BUTTON}><Plus className="h-4 w-4" />Simpan</button>{snapshot.records.some((record) => record.student_id === recordDraft.studentId) && <button type="button" onClick={() => setRecordDraft({ studentId: "", bloodType: "", heightCm: "", weightKg: "", allergies: "", chronicConditions: "", lastCheck: "" })} className="rounded-xl border px-4 py-2.5 text-sm dark:border-white/10">Kosongkan</button>}</div></form></div>}
      {tab === "growth-assessments" && <GrowthAssessmentsSection snapshot={snapshot} canRecord={canRecordGrowthAssessment} busy={busy} draft={growthDraft} setDraft={setGrowthDraft} onSubmit={saveGrowthAssessment} />}
      {tab === "dental-assessments" && <DentalAssessmentsSection snapshot={snapshot} canRecord={canRecordDentalAssessment} busy={busy} draft={dentalDraft} setDraft={setDentalDraft} onSubmit={saveDentalAssessment} />}      {tab === "medicines" && <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(320px,0.72fr)]"><section className="space-y-3">{filteredMedicines.length ? filteredMedicines.map((medicine) => { const draft = adjustmentDraft[medicine.id] || { direction: "in" as const, quantity: "", reason: "" }; return <article key={medicine.id} className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-slate-900"><div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="font-semibold text-slate-900 dark:text-white">{medicine.name}</h2><p className="mt-1 text-sm text-slate-500">{medicine.category || "Tanpa kategori"} · {medicine.stock_quantity} {medicine.unit} · ambang {medicine.min_stock}</p><p className="mt-1 text-xs text-slate-500">Kedaluwarsa: {medicine.expires_on || "Tidak dicatat"} · {medicineStockStatusLabel(medicine.stockStatus)}</p></div><span className={`rounded-lg px-2 py-1 text-xs font-semibold ${medicine.stockStatus === "Sufficient" ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-400/10 dark:text-emerald-200" : "bg-amber-50 text-amber-800 dark:bg-amber-400/10 dark:text-amber-200"}`}>{medicineStockStatusLabel(medicine.stockStatus)}</span></div><div hidden={!canAdjustStock} className="mt-4 grid gap-2 sm:grid-cols-[120px_110px_1fr_auto]"><select aria-label="Jenis mutasi" className={FIELD + " mt-0"} value={draft.direction} onChange={(e) => setAdjustmentDraft((old) => ({ ...old, [medicine.id]: { ...draft, direction: e.target.value as "in" | "out" } }))}><option value="in">Stok masuk</option><option value="out">Stok keluar</option></select><input aria-label="Jumlah mutasi" type="number" min="1" step="1" className={FIELD + " mt-0"} placeholder="Jumlah" value={draft.quantity} onChange={(e) => setAdjustmentDraft((old) => ({ ...old, [medicine.id]: { ...draft, quantity: e.target.value } }))} /><input aria-label="Alasan mutasi" maxLength={1000} className={FIELD + " mt-0"} placeholder="Alasan mutasi" value={draft.reason} onChange={(e) => setAdjustmentDraft((old) => ({ ...old, [medicine.id]: { ...draft, reason: e.target.value } }))} /><button type="button" disabled={busy || !draft.quantity || !draft.reason.trim()} onClick={() => void adjustStock(medicine)} className="rounded-xl border border-rose-200 px-3 py-2 text-sm font-semibold text-rose-800 disabled:opacity-50 dark:border-rose-400/20 dark:text-rose-200">Catat</button></div></article>; }) : <Empty message="Belum ada inventaris obat." />}{snapshot.movements.length > 0 && <section className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-slate-900"><h2 className="mb-3 font-semibold">Riwayat mutasi terbaru</h2><div className="space-y-2">{snapshot.movements.slice(0, 15).map((item) => <div key={item.id} className="flex flex-wrap justify-between gap-2 border-b border-slate-100 pb-2 text-sm last:border-0 dark:border-white/10"><span>{item.medicineName} · {item.reason}</span><span className={item.quantity_delta > 0 ? "text-emerald-700 dark:text-emerald-300" : "text-rose-700 dark:text-rose-300"}>{item.quantity_delta > 0 ? "+" : ""}{item.quantity_delta} · {new Date(item.created_at).toLocaleString("id-ID")}</span></div>)}</div></section>}</section><form onSubmit={saveMedicine} hidden={!canManageMedicines} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-slate-900"><h2 className="font-semibold">Tambah inventaris obat</h2><label className={LABEL}>Nama<input required maxLength={180} className={FIELD} value={medicineDraft.name} onChange={(e) => setMedicineDraft({ ...medicineDraft, name: e.target.value })} /></label><label className={LABEL}>Kategori<select required className={FIELD} value={medicineDraft.categoryReferenceId} onChange={(e) => setMedicineDraft({ ...medicineDraft, categoryReferenceId: e.target.value })}><option value="">Pilih kategori obat</option>{snapshot.medicineCategories.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select><span className="mt-1 block text-xs font-normal">{snapshot.medicineCategories.find((item) => item.id === medicineDraft.categoryReferenceId)?.description || (!snapshot.medicineCategories.length ? "Buka Pengaturan kategori modul ini untuk menambahkan pilihan baku." : "Pilih jenis obat yang sesuai.")}</span></label><div className="grid gap-3 sm:grid-cols-2"><label className={LABEL}>Stok awal<input required type="number" min="0" step="1" className={FIELD} value={medicineDraft.initialStock} onChange={(e) => setMedicineDraft({ ...medicineDraft, initialStock: e.target.value })} /></label><label className={LABEL}>Ambang rendah<input type="number" min="0" step="1" className={FIELD} value={medicineDraft.minStock} onChange={(e) => setMedicineDraft({ ...medicineDraft, minStock: e.target.value })} /></label></div><div className="grid gap-3 sm:grid-cols-2"><label className={LABEL}>Satuan<select required className={FIELD} value={medicineDraft.unitReferenceId} onChange={(e) => setMedicineDraft({ ...medicineDraft, unitReferenceId: e.target.value })}><option value="">Pilih satuan</option>{snapshot.medicineUnits.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select><span className="mt-1 block text-xs font-normal">{snapshot.medicineUnits.find((item) => item.id === medicineDraft.unitReferenceId)?.description || (!snapshot.medicineUnits.length ? "Atur satuan pada Pengaturan kategori dan referensi modul Layanan Kesehatan." : "Pilih satuan stok obat.")}</span></label><label className={LABEL}>Kedaluwarsa<input type="date" className={FIELD} value={medicineDraft.expiresOn} onChange={(e) => setMedicineDraft({ ...medicineDraft, expiresOn: e.target.value })} /></label></div><button disabled={busy || !medicineDraft.categoryReferenceId || !medicineDraft.unitReferenceId} className={BUTTON}><Plus className="h-4 w-4" />Simpan obat</button></form></div>}
      {tab === "overview" && <section className="grid gap-5 lg:grid-cols-2"><article className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-slate-900"><div className="flex items-center gap-2 font-semibold"><ClipboardList className="h-4 w-4 text-rose-700" />Status stok</div><div className="mt-4 space-y-3">{snapshot.medicines.filter((item) => item.stockStatus !== "Sufficient").map((item) => <div key={item.id} className="flex justify-between gap-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-400/10 dark:text-amber-100"><span>{item.name}</span><strong>{item.stock_quantity} {item.unit}</strong></div>)}{!lowStock && <Empty message="Semua stok di atas ambang." />}</div></article><article className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-slate-900"><div className="flex items-center gap-2 font-semibold"><Activity className="h-4 w-4 text-rose-700" />Kunjungan terbaru</div><div className="mt-4 space-y-3">{snapshot.visits.slice(0, 8).map((visit) => <div key={visit.id} className="rounded-xl bg-slate-50 p-3 text-sm dark:bg-white/5"><div className="font-medium">{visit.student?.name || "Santri diarsipkan"} · {visit.visit_date}</div><p className="mt-1 text-slate-500">{visit.complaint} · {visit.status}</p></div>)}{!snapshot.visits.length && <Empty message="Belum ada kunjungan." />}</div></article></section>}
    </>}
      </ERPSectionNavigation>
</main>;
}

function Empty({ message }: { message: string }) { return <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500 dark:border-white/10 dark:bg-slate-900">{message}</div>; }

function GrowthAssessmentsSection({
  snapshot, canRecord, busy, draft, setDraft, onSubmit,
}: {
  snapshot: Snapshot;
  canRecord: boolean;
  busy: boolean;
  draft: { studentId: string; measuredOn: string; heightCm: string; weightKg: string; observation: string };
  setDraft: React.Dispatch<React.SetStateAction<{ studentId: string; measuredOn: string; heightCm: string; weightKg: string; observation: string }>>;
  onSubmit: (event: React.FormEvent) => void;
}) {
  return <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(320px,0.72fr)]">
    <section className="space-y-3">
      {snapshot.growthAssessments.length ? snapshot.growthAssessments.map((item) => <article key={item.id} className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-slate-900">
        <h2 className="font-semibold text-slate-900 dark:text-white">{item.student?.name || "Santri diarsipkan"} <span className="font-normal text-slate-500">· {item.student?.nis || ""}</span></h2>
        <p className="mt-1 text-sm text-slate-500">{item.measured_on} · TB {item.height_cm} cm · BB {item.weight_kg} kg · BMI {item.bmi}</p>
        {item.observation && <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">Catatan: {item.observation}</p>}
      </article>) : <Empty message="Belum ada pengukuran pertumbuhan." />}
      <p className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-slate-300">BMI adalah hasil hitung pengukuran, bukan diagnosis atau penilaian status pertumbuhan. Interpretasi memerlukan standar usia dan jenis kelamin yang tervalidasi serta tenaga kesehatan.</p>
    </section>
    <form onSubmit={onSubmit} hidden={!canRecord} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-slate-900">
      <h2 className="font-semibold">Catat pengukuran baru</h2>
      <label className={LABEL}>Santri<select required className={FIELD} value={draft.studentId} onChange={(e) => setDraft({ ...draft, studentId: e.target.value })}><option value="">Pilih dari daftar santri</option>{snapshot.students.map((student) => <option key={student.id} value={student.id}>{student.name} · {student.nis}</option>)}</select></label>
      <label className={LABEL}>Tanggal ukur<input required type="date" className={FIELD} value={draft.measuredOn} onChange={(e) => setDraft({ ...draft, measuredOn: e.target.value })} /></label>
      <div className="grid gap-3 sm:grid-cols-2"><label className={LABEL}>Tinggi (cm)<input required type="number" min="20" max="250" step="0.1" className={FIELD} value={draft.heightCm} onChange={(e) => setDraft({ ...draft, heightCm: e.target.value })} /></label><label className={LABEL}>Berat (kg)<input required type="number" min="1" max="400" step="0.1" className={FIELD} value={draft.weightKg} onChange={(e) => setDraft({ ...draft, weightKg: e.target.value })} /></label></div>
      <label className={LABEL}>Catatan pengukuran<textarea maxLength={1500} rows={3} className={FIELD} value={draft.observation} onChange={(e) => setDraft({ ...draft, observation: e.target.value })} /></label>
      <button disabled={busy || !draft.studentId || !draft.heightCm || !draft.weightKg} className={BUTTON}><Plus className="h-4 w-4" />Catat riwayat</button>
    </form>
  </div>;
}

function DentalAssessmentsSection({
  snapshot, canRecord, busy, draft, setDraft, onSubmit,
}: {
  snapshot: Snapshot;
  canRecord: boolean;
  busy: boolean;
  draft: { studentId: string; examinedOn: string; oralStatus: string; brushingStatus: string; findings: string; carePlan: string };
  setDraft: React.Dispatch<React.SetStateAction<{ studentId: string; examinedOn: string; oralStatus: string; brushingStatus: string; findings: string; carePlan: string }>>;
  onSubmit: (event: React.FormEvent) => void;
}) {
  const statusLabel = (status: string) => status === "routine" ? "Pemantauan rutin" : status === "monitor" ? "Perlu dipantau" : "Disarankan dirujuk";
  const brushingLabel = (status: string) => ({ regular: "teratur", inconsistent: "belum konsisten", needs_guidance: "perlu edukasi", not_assessed: "belum dinilai" }[status] || "belum dinilai");
  return <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(320px,0.72fr)]">
    <section className="space-y-3">
      {snapshot.dentalAssessments.length ? snapshot.dentalAssessments.map((item) => <article key={item.id} className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-slate-900">
        <h2 className="font-semibold text-slate-900 dark:text-white">{item.student?.name || "Santri diarsipkan"} <span className="font-normal text-slate-500">· {item.student?.nis || ""}</span></h2>
        <p className="mt-1 text-sm text-slate-500">{item.examined_on} · {statusLabel(item.oral_status)} · Kebiasaan sikat: {brushingLabel(item.brushing_status)}</p>
        {item.findings && <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">Temuan: {item.findings}</p>}
        {item.care_plan && <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">Tindak lanjut: {item.care_plan}</p>}
      </article>) : <Empty message="Belum ada pemeriksaan kesehatan gigi." />}
      <p className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-slate-300">Catatan ini adalah pemantauan UKS dan tidak menggantikan pemeriksaan atau diagnosis dokter gigi.</p>
    </section>
    <form onSubmit={onSubmit} hidden={!canRecord} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-slate-900">
      <h2 className="font-semibold">Catat pemeriksaan gigi</h2>
      <label className={LABEL}>Santri<select required className={FIELD} value={draft.studentId} onChange={(e) => setDraft({ ...draft, studentId: e.target.value })}><option value="">Pilih dari daftar santri</option>{snapshot.students.map((student) => <option key={student.id} value={student.id}>{student.name} · {student.nis}</option>)}</select></label>
      <label className={LABEL}>Tanggal pemeriksaan<input required type="date" className={FIELD} value={draft.examinedOn} onChange={(e) => setDraft({ ...draft, examinedOn: e.target.value })} /></label>
      <div className="grid gap-3 sm:grid-cols-2"><label className={LABEL}>Kondisi umum<select className={FIELD} value={draft.oralStatus} onChange={(e) => setDraft({ ...draft, oralStatus: e.target.value })}><option value="routine">Pemantauan rutin</option><option value="monitor">Perlu dipantau</option><option value="referral_recommended">Disarankan dirujuk</option></select></label><label className={LABEL}>Kebiasaan sikat gigi<select className={FIELD} value={draft.brushingStatus} onChange={(e) => setDraft({ ...draft, brushingStatus: e.target.value })}><option value="not_assessed">Belum dinilai</option><option value="regular">Teratur</option><option value="inconsistent">Belum konsisten</option><option value="needs_guidance">Perlu edukasi</option></select></label></div>
      <label className={LABEL}>Temuan<textarea maxLength={1500} rows={3} className={FIELD} value={draft.findings} onChange={(e) => setDraft({ ...draft, findings: e.target.value })} /></label>
      <label className={LABEL}>Rencana tindak lanjut<textarea maxLength={1500} rows={3} className={FIELD} value={draft.carePlan} onChange={(e) => setDraft({ ...draft, carePlan: e.target.value })} /></label>
      <button disabled={busy || !draft.studentId} className={BUTTON}><Plus className="h-4 w-4" />Simpan pemeriksaan</button>
    </form>
  </div>;
}
