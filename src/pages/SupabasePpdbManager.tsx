import { toERPUserMessage } from "../utils/userMessages";
import { publicRuntimeConfigValue } from "../runtimeConfig";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { AlertCircle, CheckCircle2, Download, FileSpreadsheet, Loader2, Plus, RefreshCw, Search, ShieldAlert, UserCheck, X } from "lucide-react";
import { getAccessToken } from "../authSession";
import { useAuth } from "../contexts/AuthContext";
import { listSupabaseMasterDataStructures, type SupabaseStructureRecord } from "../services/masterDataApi";
import { parsePpdbCsv, type PpdbCsvCandidate } from "../utils/ppdbCsvImport";
import { pendingMutationIds } from "../utils/pendingMutationId";
import { getEligibleSupabaseOnboardingRooms, isActiveOnboardingStructure } from "../utils/ppdbOnboardingRooms";
import { isRolePermissionAllowed } from "../rbac";
import { applyPpdbBulkStage, PPDB_BULK_STAGE_LIMIT, PPDB_STAGES, type PpdbStage } from "../utils/ppdbBulkStage";
import { PpdbStageBoard } from "../components/PpdbStageBoard";
import { PpdbSelectionPreview } from "../components/PpdbSelectionPreview";
import { ERPSectionNavigation } from "../components/ERPSectionNavigation";
import { PpdbCandidateDetailDialog } from "../components/PpdbCandidateDetailDialog";
import { PpdbApplicationPrint } from "../components/PpdbApplicationPrint";
import { PpdbSelectionTracks } from "../components/PpdbSelectionTracks";

type Stage = PpdbStage;
type CandidateBill = { id: string; feeType: string; period: string; amount: number; paidAmount: number; status: string };
type CandidateDocumentKey = "kk" | "birthCertificate" | "reportCards" | "ijazah" | "skhun" | "pasPhoto";
type Candidate = {
  id: string; registrationId: string; name: string; previousSchool: string; grade: string; phone: string;
  email: string; gender: "L" | "P"; stage: Stage; score?: number; dateApplied: string; notes: string;
  onboardingStatus?: string; syncToMasterData?: boolean; nis?: string;
  examScores: Record<string, number>; interviewScores: Record<string, number>;
  religiousScores: {
    quranFluency?: number; tajweedMastery?: number; worshipPractice?: number;
    memorizedJuz?: string; notes?: string; totalScore?: number; evaluatedAt?: string; evaluator?: string;
  };
  bills?: { registration?: CandidateBill | null; tuition?: CandidateBill | null };
  documents: {
    kk: boolean; birthCertificate: boolean; reportCards: boolean; ijazah: boolean; skhun: boolean; pasPhoto: boolean;
    downloadable: Record<CandidateDocumentKey, boolean>;
  };
};
type CandidatePageCursor = { createdAt: string; id: string };
type CandidateDraft = {
  stage: Stage;
  notes: string;
  examScores: Record<string, string>;
  interviewScores: Record<string, string>;
  religiousScores: Record<string, string>;
};
type OnboardingDraft = { classId: string; roomId: string; guardianName: string; guardianPhone: string };
type NewCandidateDraft = PpdbCsvCandidate;
type CsvPreviewRow = { row: number; registrationId: string; status: "ready" | "conflict"; issues: string[] };

const EMPTY_NEW_CANDIDATE: NewCandidateDraft = {
  registrationId: "", name: "", gender: "L", grade: "", previousSchool: "", phone: "", whatsappPhone: "",
  email: "", nik: "", nisn: "", pob: "", dob: "", address: "", fatherName: "", motherName: "",
  fatherJob: "", motherJob: "", fatherEducation: "", motherEducation: "", familyIncome: "",
};

const PPDB_ONBOARDING_ENABLED = publicRuntimeConfigValue("VITE_SUPABASE_PPDB_ONBOARDING_RUNTIME_ENABLED") === "true";
const PPDB_RUNTIME_ENABLED = publicRuntimeConfigValue("VITE_SUPABASE_PPDB_RUNTIME_ENABLED") === "true";
const PPDB_DOCUMENTS_ENABLED = PPDB_RUNTIME_ENABLED
  && publicRuntimeConfigValue("VITE_SUPABASE_PPDB_DOCUMENTS_RUNTIME_ENABLED") === "true";
const PPDB_FINANCE_BILLS_ENABLED = publicRuntimeConfigValue("VITE_SUPABASE_PPDB_FINANCE_BILLS_ENABLED") === "true";
const PPDB_INTERVIEW_SCHEDULE_ENABLED = publicRuntimeConfigValue("VITE_SUPABASE_PPDB_INTERVIEW_SCHEDULE_ENABLED") === "true";
const FORM_CONTROL = "mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-emerald-500 dark:border-white/10 dark:bg-slate-950 dark:text-white";

const STAGES = PPDB_STAGES;
const STAGE_LABELS: Record<Stage, string> = {
  Registered: "Terdaftar",
  "Document Review": "Pemeriksaan dokumen",
  "Entry Exam": "Ujian masuk",
  Interview: "Wawancara",
  Accepted: "Diterima",
  Rejected: "Ditolak",
};
const EXAM_FIELDS = ["math", "science", "english", "tpa", "quran"] as const;
const INTERVIEW_FIELDS = [
  { key: "academicPotential", label: "Potensi akademik" },
  { key: "personality", label: "Kepribadian" },
  { key: "communication", label: "Komunikasi" },
] as const;
const RELIGIOUS_FIELDS = [
  { key: "quranFluency", label: "Kelancaran & fashahah" },
  { key: "tajweedMastery", label: "Tajwid" },
  { key: "worshipPractice", label: "Praktik ibadah" },
] as const;
const PPDB_CSV_TEMPLATE = [
  "Nomor pendaftaran", "Nama lengkap", "Jenis kelamin", "Jenjang/kelas", "Asal sekolah", "Telepon",
  "WhatsApp", "Email", "NIK", "NISN", "Tempat lahir", "Tanggal lahir", "Alamat", "Nama ayah",
  "Pekerjaan ayah", "Pendidikan ayah", "Nama ibu", "Pekerjaan ibu", "Pendidikan ibu", "Penghasilan keluarga",
].join(",") + "\r\n";

async function requestPpdb(path: string, init: RequestInit = {}) {
  const token = await getAccessToken();
  if (!token) throw new Error("Sesi Anda telah berakhir. Silakan masuk kembali.");
  const headers = new Headers(init.headers || {});
  headers.set("Authorization", `Bearer ${token}`);
  headers.set("Accept", "application/json");
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  const response = await fetch(path, { ...init, headers, cache: "no-store" });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || "Data PPDB belum dapat diproses.");
  return payload;
}

async function downloadPpdbCandidateCsv(search: string, stage: string) {
  const token = await getAccessToken();
  if (!token) throw new Error("Sesi Anda telah berakhir. Silakan masuk kembali.");
  const response = await fetch("/api/ppdb/candidates/export", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", Accept: "text/csv" },
    body: JSON.stringify({ search, stage: stage || null }),
    cache: "no-store",
  });
  if (!response.ok) {
    const payload = await response.json().catch(() => ({}));
    throw new Error(payload.error || "Daftar calon santri belum dapat diekspor.");
  }
  const count = Number(response.headers.get("x-export-count") || "0");
  const blob = await response.blob();
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = objectUrl;
  link.download = `ppdb-pendaftar-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  return count;
}

async function downloadPpdbDocument(candidate: Candidate, key: CandidateDocumentKey, label: string) {
  const token = await getAccessToken();
  if (!token) throw new Error("Sesi Anda telah berakhir. Silakan masuk kembali.");
  const response = await fetch(`/api/ppdb/candidates/${encodeURIComponent(candidate.id)}/documents/${encodeURIComponent(key)}`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
  });
  if (!response.ok) {
    const payload = await response.json().catch(() => ({}));
    throw new Error(payload.error || "Berkas PPDB belum dapat diunduh.");
  }
  const blob = await response.blob();
  const mime = response.headers.get("content-type") || "";
  const extension = mime === "application/pdf" ? "pdf" : mime === "image/png" ? "png" : mime === "image/jpeg" ? "jpg" : "bin";
  const safeId = candidate.registrationId.replace(/[^a-zA-Z0-9_-]/g, "_");
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = objectUrl;
  link.download = `${safeId}-${label.replace(/[^a-zA-Z0-9_-]/g, "_")}.${extension}`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}

async function fileAsBase64(file: File) {
  const arrayBuffer = await file.arrayBuffer();
  const bytes = new Uint8Array(arrayBuffer);
  const digest = await crypto.subtle.digest("SHA-256", arrayBuffer);
  const sha256 = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, Math.min(offset + 0x8000, bytes.length)));
  }
  return { base64: btoa(binary), sha256 };
}

type PpdbInterviewer = { id: string; fullName: string; jobTitle: string; department: string };
type PpdbInterviewAppointment = {
  id: string;
  candidateId: string;
  interviewerEmployeeId: string;
  interviewerName: string;
  interviewerJobTitle: string;
  interviewerActive: boolean;
  startsAt: string;
  endsAt: string;
  notes: string;
  status: "scheduled" | "completed" | "cancelled";
};

function toDateTimeLocal(value: string | Date) {
  const date = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.getTime())) return "";
  const offsetMilliseconds = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offsetMilliseconds).toISOString().slice(0, 16);
}

function defaultInterviewTime() {
  const startsAt = new Date();
  startsAt.setMinutes(0, 0, 0);
  startsAt.setHours(startsAt.getHours() + 1);
  const endsAt = new Date(startsAt.getTime() + 60 * 60_000);
  return { startsAt: toDateTimeLocal(startsAt), endsAt: toDateTimeLocal(endsAt) };
}

function PpdbInterviewAppointmentPanel({
  candidate,
  canManage,
  canCancel,
  canReadNotes,
}: {
  candidate: Candidate;
  canManage: boolean;
  canCancel: boolean;
  canReadNotes: boolean;
}) {
  const [interviewers, setInterviewers] = useState<PpdbInterviewer[]>([]);
  const [appointment, setAppointment] = useState<PpdbInterviewAppointment | null>(null);
  const [interviewerEmployeeId, setInterviewerEmployeeId] = useState("");
  const [times, setTimes] = useState(defaultInterviewTime);
  const [notes, setNotes] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let disposed = false;
    setLoading(true);
    setError("");
    setNotice("");
    void requestPpdb(`/api/ppdb/candidates/${encodeURIComponent(candidate.id)}/interview-appointment`)
      .then((payload) => {
        if (disposed) return;
        const choices = Array.isArray(payload.interviewers)
          ? payload.interviewers.filter((item: any) => item && typeof item.id === "string" && typeof item.fullName === "string") as PpdbInterviewer[]
          : [];
        const current = payload.appointment && typeof payload.appointment.id === "string"
          ? payload.appointment as PpdbInterviewAppointment
          : null;
        setInterviewers(choices);
        setAppointment(current);
        setInterviewerEmployeeId(current?.interviewerEmployeeId || choices[0]?.id || "");
        setTimes(current
          ? { startsAt: toDateTimeLocal(current.startsAt), endsAt: toDateTimeLocal(current.endsAt) }
          : defaultInterviewTime());
        setNotes(current?.notes || "");
      })
      .catch((loadError: any) => {
        if (!disposed) setError(toERPUserMessage(loadError, "Jadwal wawancara belum dapat dimuat."));
      })
      .finally(() => { if (!disposed) setLoading(false); });
    return () => { disposed = true; };
  }, [candidate.id]);

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canManage || candidate.stage !== "Interview" || !interviewerEmployeeId) return;
    const startsAt = new Date(times.startsAt);
    const endsAt = new Date(times.endsAt);
    if (!Number.isFinite(startsAt.getTime()) || !Number.isFinite(endsAt.getTime()) || endsAt <= startsAt || endsAt.getTime() - startsAt.getTime() > 8 * 60 * 60_000) {
      setError("Waktu selesai harus setelah waktu mulai dan durasi maksimal 8 jam.");
      return;
    }
    setSaving(true); setError(""); setNotice("");
    try {
      const result = await requestPpdb(`/api/ppdb/candidates/${encodeURIComponent(candidate.id)}/interview-appointment`, {
        method: "POST",
        body: JSON.stringify({
          interviewerEmployeeId,
          startsAt: startsAt.toISOString(),
          endsAt: endsAt.toISOString(),
          ...(canReadNotes ? { notes } : {}),
        }),
      });
      const selected = interviewers.find((item) => item.id === interviewerEmployeeId);
      setAppointment({
        id: String(result.appointmentId),
        candidateId: candidate.id,
        interviewerEmployeeId,
        interviewerName: selected?.fullName || "Pewawancara",
        interviewerJobTitle: selected?.jobTitle || "",
        interviewerActive: true,
        startsAt: startsAt.toISOString(),
        endsAt: endsAt.toISOString(),
        notes: canReadNotes ? notes.trim() : "",
        status: "scheduled",
      });
      setNotice(result.alreadyApplied ? "Jadwal ini sudah tersimpan." : appointment ? "Jadwal wawancara berhasil diperbarui." : "Jadwal wawancara berhasil disimpan.");
    } catch (saveError: any) {
      setError(toERPUserMessage(saveError, "Jadwal wawancara belum dapat disimpan."));
    } finally { setSaving(false); }
  };

  const transition = async (action: "cancel" | "complete") => {
    if (!appointment || (action === "cancel" && !canCancel) || (action === "complete" && !canManage)) return;
    setSaving(true); setError(""); setNotice("");
    try {
      const result = await requestPpdb(`/api/ppdb/interview-appointments/${encodeURIComponent(appointment.id)}/transition`, {
        method: "POST",
        body: JSON.stringify({ action }),
      });
      setAppointment((current) => current ? { ...current, status: result.status } : current);
      setNotice(action === "complete" ? "Wawancara ditandai selesai." : "Jadwal wawancara dibatalkan.");
    } catch (transitionError: any) {
      setError(toERPUserMessage(transitionError, "Status jadwal wawancara belum dapat diperbarui."));
    } finally { setSaving(false); }
  };

  return <section aria-labelledby={`ppdb-interview-${candidate.id}`} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-slate-900">
    <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
      <div><h3 id={`ppdb-interview-${candidate.id}`} className="font-semibold text-slate-900 dark:text-white">Jadwal wawancara</h3><p className="mt-1 text-xs text-slate-500">{candidate.name} · {candidate.registrationId}</p></div>
      {appointment && <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${appointment.status === "scheduled" ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200" : "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300"}`}>{appointment.status === "scheduled" ? "Terjadwal" : appointment.status === "completed" ? "Selesai" : "Dibatalkan"}</span>}
    </div>
    {loading ? <div role="status" className="flex items-center gap-2 py-5 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" />Memuat jadwal dan pewawancara…</div> : <>
      {error && <div role="alert" className="mb-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-200">{error}</div>}
      {notice && <div role="status" className="mb-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-200">{notice}</div>}
      {appointment && <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm dark:border-white/10 dark:bg-slate-950/60">
        <div><div className="font-medium text-slate-900 dark:text-slate-100">{appointment.interviewerName}{appointment.interviewerJobTitle ? ` · ${appointment.interviewerJobTitle}` : ""}{appointment.interviewerActive ? "" : " · tidak aktif"}</div><div className="mt-1 text-slate-600 dark:text-slate-300">{new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short" }).format(new Date(appointment.startsAt))}–{new Intl.DateTimeFormat("id-ID", { timeStyle: "short" }).format(new Date(appointment.endsAt))}</div>{canReadNotes && appointment.notes && <div className="mt-1 text-xs text-slate-500">{appointment.notes}</div>}</div>
        <div className="flex flex-wrap gap-2">
          {appointment.status === "scheduled" && canManage && new Date(appointment.startsAt).getTime() <= Date.now() && <button type="button" onClick={() => void transition("complete")} disabled={saving} className="rounded-lg border border-emerald-200 px-3 py-2 text-xs font-semibold text-emerald-800 disabled:opacity-50 dark:border-emerald-800 dark:text-emerald-200">Tandai selesai</button>}
          {appointment.status === "scheduled" && canCancel && <button type="button" onClick={() => void transition("cancel")} disabled={saving} className="rounded-lg border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-700 disabled:opacity-50 dark:border-rose-900 dark:text-rose-200">Batalkan</button>}
        </div>
      </div>}
      {candidate.stage === "Interview" && canManage && <form onSubmit={(event) => void save(event)} className="grid gap-3 md:grid-cols-2">
        <label className="text-sm font-medium text-slate-700 dark:text-slate-200">Pewawancara<select required value={interviewerEmployeeId} onChange={(event) => setInterviewerEmployeeId(event.target.value)} disabled={!canManage || saving || interviewers.length === 0} className={FORM_CONTROL}><option value="">Pilih pegawai aktif</option>{appointment && !interviewers.some((item) => item.id === appointment.interviewerEmployeeId) && <option value={appointment.interviewerEmployeeId} disabled>{appointment.interviewerName} · tidak aktif</option>}{interviewers.map((item) => <option key={item.id} value={item.id}>{item.fullName}{item.jobTitle ? ` · ${item.jobTitle}` : ""}</option>)}</select></label>
        <label className="text-sm font-medium text-slate-700 dark:text-slate-200">Waktu mulai<input required type="datetime-local" value={times.startsAt} onChange={(event) => setTimes((current) => ({ ...current, startsAt: event.target.value }))} disabled={!canManage || saving} className={FORM_CONTROL} /></label>
        <label className="text-sm font-medium text-slate-700 dark:text-slate-200">Waktu selesai<input required type="datetime-local" value={times.endsAt} onChange={(event) => setTimes((current) => ({ ...current, endsAt: event.target.value }))} disabled={!canManage || saving} className={FORM_CONTROL} /></label>
        {canReadNotes && <label className="text-sm font-medium text-slate-700 dark:text-slate-200">Catatan jadwal (opsional)<textarea maxLength={1000} rows={2} value={notes} onChange={(event) => setNotes(event.target.value)} disabled={!canManage || saving} className={FORM_CONTROL} /></label>}
        {canManage && <div className="md:col-span-2"><button type="submit" disabled={saving || interviewers.length === 0} className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">{saving && <Loader2 className="h-4 w-4 animate-spin" />}{appointment ? "Jadwalkan ulang wawancara" : "Jadwalkan wawancara"}</button></div>}
        {interviewers.length === 0 && <p role="note" className="md:col-span-2 text-sm text-slate-500">Belum ada pegawai aktif pada direktori SDM untuk dipilih sebagai pewawancara.</p>}
      </form>}
      {candidate.stage !== "Interview" && !appointment && <p role="note" className="text-sm text-slate-500">Penjadwalan tersedia setelah calon santri berada pada tahap wawancara.</p>}
      {candidate.stage !== "Interview" && appointment && <p role="note" className="text-xs text-slate-500">Perubahan jadwal baru tersedia ketika tahap calon santri kembali ke wawancara; jadwal ini tetap dapat diselesaikan atau dibatalkan sesuai hak akses.</p>}
    </>}
  </section>;
}

export function SupabasePpdbManager() {
  const { user, role } = useAuth();
  const isAdmin = ["Admin", "SuperAdmin"].includes(role);
  const can = (permissionId: string) => isRolePermissionAllowed(role, permissionId, user?.modulePermissions);
  const canManagePpdb = isAdmin && (role === "SuperAdmin" || user?.modulePermissions?.ppdb !== false) && can("ppdb.tab.candidates");
  const canReadCandidateDirectory = can("ppdb.field.candidate-directory");
  const canCreateCandidate = can("ppdb.action.create-candidate") && canReadCandidateDirectory;
  const canImportCandidates = can("ppdb.action.import-candidates") && canReadCandidateDirectory;
  const canExportCandidates = can("ppdb.action.export-candidates") && canReadCandidateDirectory;
  const canReadSelectionStatus = can("ppdb.field.selection-status");
  const canUpdateStage = can("ppdb.action.update-stage") && canReadSelectionStatus && canReadCandidateDirectory;
  const canEvaluateEntryExam = can("ppdb.action.evaluate-entry-exam") && can("ppdb.field.assessment-scores") && canReadCandidateDirectory;
  const canEvaluateInterview = can("ppdb.action.evaluate-interview") && can("ppdb.field.assessment-scores") && canReadCandidateDirectory;
  const canEvaluateReligious = can("ppdb.action.evaluate-religious") && can("ppdb.field.religious-assessment") && canReadCandidateDirectory;
  const canManageNotes = can("ppdb.action.manage-notes") && can("ppdb.field.internal-notes") && canReadCandidateDirectory;
  const canReadContact = can("ppdb.field.candidate-contact");
  const canReadDocuments = can("ppdb.field.document-status");
  const canReadBilling = can("ppdb.field.billing-status");
  const canReadInterviewSchedule = PPDB_INTERVIEW_SCHEDULE_ENABLED
    && canReadCandidateDirectory && canReadSelectionStatus
    && can("ppdb.field.interview-schedule") && can("ppdb.field.interviewers")
    && can("hris.field.employee-directory");
  const canManageInterviews = canReadInterviewSchedule && can("ppdb.action.manage-interviews");
  const canCancelInterviews = canReadInterviewSchedule && can("ppdb.action.cancel-interviews");
  const canReadInterviewNotes = canReadInterviewSchedule && can("ppdb.field.interview-notes");
  const canReadOnboarding = can("ppdb.field.onboarding-status");
  const canUploadDocuments = can("ppdb.action.upload-documents") && canReadDocuments && canReadCandidateDirectory;
  const canDownloadDocuments = can("ppdb.action.download-documents") && canReadDocuments && canReadCandidateDirectory;
  const canManageCandidateBills = isAdmin && user?.modulePermissions?.finance !== false && can("ppdb.action.issue-bills") && canReadBilling && canReadCandidateDirectory;
  const canOnboardCandidate = can("ppdb.action.onboard-student") && canReadOnboarding && canReadCandidateDirectory;
  const canSaveCandidate = canUpdateStage || canEvaluateEntryExam || canEvaluateInterview || canEvaluateReligious || canManageNotes;
  const [trackVersion, setTrackVersion] = useState(0);
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [gradeLevels, setGradeLevels] = useState<Array<{ id: string; name: string }>>([]);
  const [drafts, setDrafts] = useState<Record<string, CandidateDraft>>({});
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [detailSection, setDetailSection] = useState("");
  const detailSections = [
    ...(can("ppdb.field.assessment-scores") && canReadCandidateDirectory ? [{ id: "exam", label: "Ujian masuk" }] : []),
    ...(canReadDocuments || canReadBilling ? [{ id: "documents", label: "Dokumen & tagihan" }] : []),
    ...(can("ppdb.field.religious-assessment") && canReadCandidateDirectory ? [{ id: "religious", label: "Al-Qur’an & Tahfidz" }] : []),
    ...(can("ppdb.field.assessment-scores") && canReadCandidateDirectory || can("ppdb.field.internal-notes") && canReadCandidateDirectory || canReadInterviewSchedule
      ? [{ id: "interview", label: "Wawancara & catatan" }] : []),
  ];
  const activeDetailSection = detailSections.some(item => item.id === detailSection) ? detailSection : detailSections[0]?.id || "";
  const [search, setSearch] = useState("");
  const [stageFilter, setStageFilter] = useState<"All" | Stage>("All");
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [nextCursor, setNextCursor] = useState<CandidatePageCursor | null>(null);
  const [loadedQueryKey, setLoadedQueryKey] = useState("");
  const [savingId, setSavingId] = useState("");
  const [bulkSelected, setBulkSelected] = useState<Set<string>>(new Set());
  const [boardView, setBoardView] = useState(false);
  const [bulkStage, setBulkStage] = useState<Stage | "">("");
  const [bulkConfirm, setBulkConfirm] = useState(false);
  const [bulkSaving, setBulkSaving] = useState(false);
  const [bulkUnconfirmed, setBulkUnconfirmed] = useState<string[]>([]);
  const bulkRunning = useRef(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [createSaving, setCreateSaving] = useState(false);
  const [createError, setCreateError] = useState("");
  const [newCandidate, setNewCandidate] = useState<NewCandidateDraft>({ ...EMPTY_NEW_CANDIDATE });
  const [csvImportOpen, setCsvImportOpen] = useState(false);
  const [csvFileName, setCsvFileName] = useState("");
  const [csvCandidates, setCsvCandidates] = useState<NewCandidateDraft[]>([]);
  const [csvPreview, setCsvPreview] = useState<CsvPreviewRow[] | null>(null);
  const [csvError, setCsvError] = useState("");
  const [csvLoading, setCsvLoading] = useState(false);
  const [csvSaving, setCsvSaving] = useState(false);
  const [onboardingCandidate, setOnboardingCandidate] = useState<Candidate | null>(null);
  const [onboardingStructures, setOnboardingStructures] = useState<SupabaseStructureRecord[]>([]);
  const [onboardingDraft, setOnboardingDraft] = useState<OnboardingDraft>({ classId: "", roomId: "", guardianName: "", guardianPhone: "" });
  const [onboardingLoading, setOnboardingLoading] = useState(false);
  const [onboardingSaving, setOnboardingSaving] = useState(false);
  const [onboardingError, setOnboardingError] = useState("");
  const requestSequence = useRef(0);
  const searchTerm = search.trim();
  const serverSearch = canReadCandidateDirectory && searchTerm.length >= 3 ? searchTerm : "";
  const queryKey = JSON.stringify([serverSearch, stageFilter === "All" ? null : stageFilter]);
  const showBoard = boardView && canReadCandidateDirectory && canReadSelectionStatus;
  const onboardingClasses = onboardingStructures.filter((item) => item.category === "Kelas" && isActiveOnboardingStructure(item));
  const onboardingRooms = getEligibleSupabaseOnboardingRooms(onboardingStructures, onboardingCandidate?.gender);

  const refresh = useCallback(async () => {
    const requestId = ++requestSequence.current;
    if (!isAdmin || !canManagePpdb || !user?.tenantId) {
      setCandidates([]); setGradeLevels([]); setHasMore(false); setNextCursor(null); setLoadedQueryKey(queryKey); setLoading(false); setLoadingMore(false);
      return;
    }
    setLoading(true);
    setLoadingMore(false);
    setError("");
    setCandidates([]); setHasMore(false); setNextCursor(null); setDrafts({});
    setBulkSelected(new Set()); setBulkConfirm(false);
    try {
      const payload = await requestPpdb("/api/ppdb/candidates/search", {
        method: "POST",
        body: JSON.stringify({ limit: 250, search: serverSearch, stage: stageFilter === "All" ? null : stageFilter }),
      });
      if (requestId !== requestSequence.current) return;
      setCandidates(Array.isArray(payload.candidates) ? payload.candidates : []);
      setGradeLevels(Array.isArray(payload.gradeLevels) ? payload.gradeLevels.filter((item: any) => item && typeof item.id === "string" && typeof item.name === "string") : []);
      setHasMore(Boolean(payload.hasMore));
      setNextCursor(payload.nextCursor && typeof payload.nextCursor.createdAt === "string" && typeof payload.nextCursor.id === "string" ? payload.nextCursor : null);
      setLoadedQueryKey(queryKey);
    } catch (loadError: any) {
      if (requestId !== requestSequence.current) return;
      setCandidates([]);
      setGradeLevels([]);
      setHasMore(false); setNextCursor(null); setLoadedQueryKey(queryKey);
      setError(toERPUserMessage(loadError, "Daftar calon santri belum dapat dimuat."));
    } finally {
      if (requestId === requestSequence.current) setLoading(false);
    }
  }, [isAdmin, canManagePpdb, user?.tenantId, user?.uid, serverSearch, stageFilter, queryKey]);

  const loadMore = async () => {
    if (!hasMore || nextCursor == null || loadingMore || loadedQueryKey !== queryKey) return;
    const requestId = requestSequence.current;
    setLoadingMore(true); setError("");
    try {
      const payload = await requestPpdb("/api/ppdb/candidates/search", {
        method: "POST",
        body: JSON.stringify({ limit: 250, search: serverSearch, stage: stageFilter === "All" ? null : stageFilter, cursor: nextCursor }),
      });
      if (requestId !== requestSequence.current) return;
      const incoming = Array.isArray(payload.candidates) ? payload.candidates as Candidate[] : [];
      setCandidates((current) => {
        const existingIds = new Set(current.map((candidate) => candidate.id));
        return [...current, ...incoming.filter((candidate) => !existingIds.has(candidate.id))];
      });
      setHasMore(Boolean(payload.hasMore));
      setNextCursor(payload.nextCursor && typeof payload.nextCursor.createdAt === "string" && typeof payload.nextCursor.id === "string" ? payload.nextCursor : null);
    } catch (loadError: any) { if (requestId === requestSequence.current) setError(toERPUserMessage(loadError, "Data berikutnya belum dapat dimuat.")); }
    finally { if (requestId === requestSequence.current) setLoadingMore(false); }
  };

  const exportCandidates = async () => {
    if (!canExportCandidates || loading || loadingMore || exporting || (searchTerm.length > 0 && searchTerm.length < 3)) return;
    setExporting(true); setError(""); setNotice("");
    try {
      const count = await downloadPpdbCandidateCsv(serverSearch, stageFilter === "All" ? "" : stageFilter);
      setNotice(`Ekspor selesai. ${count} calon santri masuk ke berkas CSV.`);
    } catch (exportError: any) {
      setError(toERPUserMessage(exportError, "Daftar calon santri belum dapat diekspor."));
    } finally { setExporting(false); }
  };

  useEffect(() => {
    requestSequence.current += 1;
    const timeout = window.setTimeout(() => { void refresh(); }, 300);
    return () => window.clearTimeout(timeout);
  }, [refresh]);
  const queryLoading = loading || loadedQueryKey !== queryKey;

  const draftFor = (candidate: Candidate): CandidateDraft => drafts[candidate.id] || {
    stage: candidate.stage,
    notes: candidate.notes || "",
    examScores: Object.fromEntries(EXAM_FIELDS.map((field) => [field, candidate.examScores?.[field] == null ? "" : String(candidate.examScores[field])])),
    interviewScores: Object.fromEntries(INTERVIEW_FIELDS.map(({ key }) => [key, candidate.interviewScores?.[key] == null ? "" : String(candidate.interviewScores[key])])),
    religiousScores: Object.fromEntries([
      ...RELIGIOUS_FIELDS.map(({ key }) => [key, candidate.religiousScores?.[key] == null ? "" : String(candidate.religiousScores[key])] as const),
      ["memorizedJuz", candidate.religiousScores?.memorizedJuz || ""] as const,
      ["notes", candidate.religiousScores?.notes || ""] as const,
    ]),
  };

  const updateDraft = (candidate: Candidate, patch: Partial<CandidateDraft>) => {
    setDrafts((current) => ({ ...current, [candidate.id]: { ...draftFor(candidate), ...patch } }));
  };

  const changeCandidateView = (board: boolean) => {
    if (bulkRunning.current) return;
    setBoardView(board); setBulkSelected(new Set()); setBulkStage(""); setBulkConfirm(false);
    if (board) setStageFilter("All");
  };

  const requestBoardMove = (id: string, stage: Stage) => {
    if (!canUpdateStage || bulkRunning.current || queryLoading || Object.keys(drafts).length) return;
    if (!candidates.some((candidate) => candidate.id === id && candidate.stage !== stage)) return;
    setBulkSelected(new Set([id])); setBulkStage(stage); setBulkConfirm(true);
  };

  const toggleBulkCandidate = (id: string) => {
    if (!canUpdateStage || bulkRunning.current) return;
    setBulkSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else if (next.size < PPDB_BULK_STAGE_LIMIT) next.add(id);
      return next;
    });
    setBulkConfirm(false);
  };

  const saveBulkStage = async () => {
    if (!canUpdateStage || !bulkStage || !bulkConfirm || bulkRunning.current || loadedQueryKey !== queryKey || Object.keys(drafts).length) return;
    const selected = candidates.filter((candidate) => bulkSelected.has(candidate.id));
    if (!selected.length || selected.length !== bulkSelected.size) return;
    bulkRunning.current = true;
    setBulkSaving(true); setError(""); setNotice(""); setBulkUnconfirmed([]);
    try {
      const results = await applyPpdbBulkStage(selected, bulkStage, (id, stage) =>
        requestPpdb(`/api/ppdb/candidates/${encodeURIComponent(id)}`, {
          method: "PATCH", body: JSON.stringify({ core: { stage } }),
        }));
      const saved = results.filter((item) => item.outcome === "saved").length;
      const unchanged = results.filter((item) => item.outcome === "unchanged").length;
      const unconfirmed = new Set(results.filter((item) => item.outcome === "unconfirmed").map((item) => item.id));
      setBulkUnconfirmed(selected.filter((candidate) => unconfirmed.has(candidate.id)).map((candidate) => candidate.registrationId || candidate.id));
      setNotice(`${saved} perubahan tersimpan, ${unchanged} sudah pada tahap tujuan, ${unconfirmed.size} belum terkonfirmasi.`);
      setBulkStage(""); setBulkConfirm(false);
      await refresh();
    } catch (saveError) {
      setError(toERPUserMessage(saveError, "Perubahan tahap belum dapat diproses."));
    } finally {
      bulkRunning.current = false;
      setBulkSaving(false);
    }
  };

  const saveCandidate = async (candidate: Candidate) => {
    const draft = draftFor(candidate);
    const examScores: Record<string, number> = {};
    for (const field of canEvaluateEntryExam ? EXAM_FIELDS : []) {
      const value = draft.examScores[field];
      if (value !== undefined && value !== "") {
        const score = Number(value);
        if (!Number.isInteger(score) || score < 0 || score > 100) { setError("Nilai ujian masuk harus berupa bilangan bulat 0–100."); return; }
        examScores[field] = score;
      }
    }
    const interviewScores: Record<string, number> = {};
    for (const { key } of canEvaluateInterview ? INTERVIEW_FIELDS : []) {
      const value = draft.interviewScores[key];
      if (value !== undefined && value !== "") {
        const score = Number(value);
        if (!Number.isInteger(score) || score < 1 || score > 5) { setError("Nilai wawancara harus berupa bilangan bulat 1–5."); return; }
        interviewScores[key] = score;
      }
    }
    const religiousScoresChanged = canEvaluateReligious && [
      ...RELIGIOUS_FIELDS.map(({ key }) => key), "memorizedJuz", "notes",
    ].some((field) => (draft.religiousScores[field] || "") !== String(candidate.religiousScores?.[field as keyof Candidate["religiousScores"]] ?? ""));
    const religiousScores: Record<string, number | string> = {};
    if (religiousScoresChanged) {
      for (const { key } of RELIGIOUS_FIELDS) {
        const value = draft.religiousScores[key];
        const score = Number(value);
        if (value === "" || !Number.isInteger(score) || score < 0 || score > 100) {
          setError("Penilaian Al-Qur’an dan Tahfidz harus mengisi tiga nilai bilangan bulat 0–100."); return;
        }
        religiousScores[key] = score;
      }
      const memorizedJuz = draft.religiousScores.memorizedJuz || "";
      const religiousNotes = draft.religiousScores.notes || "";
      if (memorizedJuz.length > 500 || religiousNotes.length > 4000) { setError("Keterangan hafalan maksimal 500 karakter dan catatan maksimal 4.000 karakter."); return; }
      religiousScores.memorizedJuz = memorizedJuz;
      religiousScores.notes = religiousNotes;
    }
    const core: Record<string, unknown> = {};
    if (canUpdateStage) core.stage = draft.stage;
    if (canManageNotes) core.notes = draft.notes;
    const workflow: Record<string, unknown> = {};
    if (canEvaluateEntryExam) workflow.examScores = examScores;
    if (canEvaluateInterview) workflow.interviewScores = interviewScores;
    if (religiousScoresChanged) workflow.religiousScores = religiousScores;
    if (Object.keys(core).length === 0 && Object.keys(workflow).length === 0) {
      setError("Tidak ada perubahan yang diizinkan untuk disimpan.");
      return;
    }
    setSavingId(candidate.id); setError(""); setNotice("");
    try {
      await requestPpdb(`/api/ppdb/candidates/${encodeURIComponent(candidate.id)}`, {
        method: "PATCH",
        body: JSON.stringify({
          core,
          workflow,
        }),
      });
      setNotice(`Perubahan ${candidate.registrationId} tersimpan.`);
      setExpandedId(null);
      await refresh();
    } catch (saveError: any) {
      setError(toERPUserMessage(saveError, "Perubahan PPDB belum dapat disimpan."));
    } finally { setSavingId(""); }
  };

  const createCandidate = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!user?.tenantId || !user.uid) { setError("Profil Admin dan pesantren aktif diperlukan."); return; }
    const candidate = { ...newCandidate, email: newCandidate.email.trim().toLowerCase() };
    const gradeReference = gradeLevels.find((item) => item.name === candidate.grade);
    if (!gradeReference) { setCreateError("Pilih jenjang aktif dari modul Akademik sebelum menyimpan."); return; }
    const candidateWithGradeReference = { ...candidate, gradeLevelReferenceId: gradeReference.id };
    setCreateSaving(true); setCreateError(""); setError(""); setNotice("");
    let lease: Awaited<ReturnType<typeof pendingMutationIds.acquire>> | null = null;
    try {
      lease = await pendingMutationIds.acquire(`ppdb-candidate-create:${user.tenantId}:${user.uid}`, candidateWithGradeReference);
      const result = await requestPpdb("/api/ppdb/candidates", {
        method: "POST",
        body: JSON.stringify({ clientRequestId: lease.requestId, candidates: [candidateWithGradeReference] }),
      });
      lease.clear();
      const created = Array.isArray(result.candidates) ? result.candidates[0] : null;
      setNotice(result.alreadyApplied
        ? `Permintaan sebelumnya sudah tersimpan${created?.registrationId ? ` (${created.registrationId})` : ""}.`
        : `Pendaftar ${created?.registrationId || "baru"} berhasil ditambahkan dengan nomor ${created?.registrationId || "otomatis"}.`);
      setNewCandidate({ ...EMPTY_NEW_CANDIDATE });
      setCreateOpen(false);
      await refresh();
    } catch (createError: any) {
      setCreateError(toERPUserMessage(createError, "Pendaftar PPDB belum dapat ditambahkan. Data formulir dipertahankan agar bisa dicoba kembali."));
    } finally { setCreateSaving(false); }
  };

  const handleCsvFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    setCsvError(""); setCsvPreview(null); setCsvCandidates([]); setCsvFileName(file?.name || "");
    if (!file) return;
    setCsvLoading(true);
    try { setCsvCandidates(await parsePpdbCsv(file)); }
    catch (parseError: any) { setCsvFileName(""); setCsvError(toERPUserMessage(parseError, "Berkas CSV belum dapat dibaca.")); }
    finally { setCsvLoading(false); }
  };

  const previewCsv = async () => {
    if (!csvCandidates.length) { setCsvError("Pilih berkas CSV yang memiliki data pendaftar."); return; }
    setCsvLoading(true); setCsvError(""); setCsvPreview(null);
    try {
      const result = await requestPpdb("/api/ppdb/candidates/preview", {
        method: "POST",
        body: JSON.stringify({ candidates: csvCandidates }),
      });
      if (!Array.isArray(result.rows) || result.rows.length !== csvCandidates.length) {
        throw new Error("Pemeriksaan belum selesai untuk semua baris. Periksa data lalu coba lagi.");
      }
      setCsvPreview(result.rows as CsvPreviewRow[]);
    } catch (previewError: any) { setCsvError(toERPUserMessage(previewError, "Pratinjau CSV belum dapat diselesaikan.")); }
    finally { setCsvLoading(false); }
  };

  const applyCsvImport = async () => {
    if (!user?.tenantId || !user.uid) { setCsvError("Akun Admin belum terhubung dengan pesantren aktif."); return; }
    if (!csvPreview?.length || csvPreview.some((row) => row.status !== "ready")) {
      setCsvError("Perbaiki semua baris yang ditandai duplikat atau tidak valid, lalu buat pratinjau kembali."); return;
    }
    setCsvSaving(true); setCsvError(""); setError(""); setNotice("");
    let lease: Awaited<ReturnType<typeof pendingMutationIds.acquire>> | null = null;
    try {
      lease = await pendingMutationIds.acquire(`ppdb-candidate-csv:${user.tenantId}:${user.uid}`, csvCandidates);
      const result = await requestPpdb("/api/ppdb/candidates", {
        method: "POST",
        body: JSON.stringify({ operation: "import", clientRequestId: lease.requestId, candidates: csvCandidates }),
      });
      lease.clear();
      const count = Array.isArray(result.candidates) ? result.candidates.length : csvCandidates.length;
      setNotice(result.alreadyApplied ? `Permintaan impor sebelumnya sudah tersimpan (${count} pendaftar).` : `${count} pendaftar berhasil diimpor.`);
      setCsvImportOpen(false); setCsvFileName(""); setCsvCandidates([]); setCsvPreview(null);
      await refresh();
    } catch (saveError: any) {
      setCsvError(toERPUserMessage(saveError, "Impor belum dapat disimpan karena ditemukan nomor pendaftaran yang sama."));
    } finally { setCsvSaving(false); }
  };

  const downloadCsvTemplate = () => {
    const blob = new Blob(["\uFEFF", PPDB_CSV_TEMPLATE], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url; link.download = "templat-impor-ppdb.csv"; link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const closeCsvImport = () => {
    if (csvSaving || csvLoading) return;
    setCsvImportOpen(false); setCsvError(""); setCsvFileName(""); setCsvCandidates([]); setCsvPreview(null);
  };

  const openOnboarding = async (candidate: Candidate) => {
    setOnboardingCandidate(candidate);
    setOnboardingDraft({ classId: "", roomId: "", guardianName: "", guardianPhone: candidate.phone || "" });
    setOnboardingStructures([]);
    setOnboardingError("");
    setOnboardingLoading(true);
    try {
      const structures = await listSupabaseMasterDataStructures();
      setOnboardingStructures(structures);
    } catch (loadError: any) {
      setOnboardingError(toERPUserMessage(loadError, "Data kelas, kamar, atau NIS belum dapat dimuat."));
    } finally { setOnboardingLoading(false); }
  };

  const submitOnboarding = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!onboardingCandidate) return;
    setOnboardingSaving(true); setOnboardingError("");
    try {
      const room = onboardingRooms.find((item) => item.id === onboardingDraft.roomId);
      if (!room || !onboardingClasses.some((item) => item.id === onboardingDraft.classId)) {
        throw new Error("Pilih kelas aktif dan kamar yang sesuai jenis kelamin serta kapasitas santri.");
      }
      const result = await requestPpdb(`/api/ppdb/candidates/${encodeURIComponent(onboardingCandidate.id)}/onboard`, {
        method: "POST",
        body: JSON.stringify({ clientRequestId: crypto.randomUUID(), assignment: {
          classId: onboardingDraft.classId,
          roomId: onboardingDraft.roomId,
          buildingId: room.parentId || room.parentCode || null,
          waliName: onboardingDraft.guardianName,
          waliPhone: onboardingDraft.guardianPhone,
        } }),
      });
      setNotice(`${onboardingCandidate.name} berhasil didaftarkan sebagai santri dengan NIS ${result.nis}. Data santri, wali, dan reservasi NIS tersimpan melalui transaksi sistem.`);
      setOnboardingCandidate(null);
      await refresh();
    } catch (saveError: any) {
      setOnboardingError(toERPUserMessage(saveError, "Pendaftaran santri belum dapat disimpan."));
    } finally { setOnboardingSaving(false); }
  };

  if (!canManagePpdb) return <div className="mx-auto max-w-3xl p-6"><div role="alert" className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200"><ShieldAlert className="mb-2 h-5 w-5" />Akses ke daftar pendaftar PPDB tidak diberikan kepada akun ini.</div></div>;

  return (
    <div className="mx-auto max-w-7xl space-y-5 p-4 md:p-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div><h1 className="text-2xl font-bold text-slate-900 dark:text-white">PPDB</h1><p className="mt-1 text-sm text-slate-500">Data calon santri dimuat di sini. Perubahan status, nilai, dan catatan diperiksa sebelum disimpan.</p></div>
        <div className="flex flex-wrap gap-2">
          {PPDB_RUNTIME_ENABLED && canImportCandidates && <button type="button" onClick={() => { setCsvImportOpen(true); setCsvError(""); }} className="inline-flex items-center justify-center gap-2 rounded-lg border border-emerald-200 bg-white px-4 py-2 text-sm font-semibold text-emerald-800 hover:bg-emerald-50 dark:border-emerald-800 dark:bg-slate-900 dark:text-emerald-200 dark:hover:bg-emerald-950/30"><FileSpreadsheet className="h-4 w-4" />Impor CSV</button>}
          {PPDB_RUNTIME_ENABLED && canExportCandidates && <button type="button" onClick={() => void exportCandidates()} disabled={exporting || loading || loadingMore || queryLoading || (searchTerm.length > 0 && searchTerm.length < 3)} className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/10 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-white/5"><Download className={`h-4 w-4 ${exporting ? "animate-pulse" : ""}`} />{exporting ? "Menyiapkan CSV…" : "Ekspor CSV"}</button>}
          {PPDB_RUNTIME_ENABLED && canCreateCandidate && <button type="button" onClick={() => { setError(""); setCreateError(""); setCreateOpen(true); }} className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"><Plus className="h-4 w-4" />Tambah pendaftar</button>}
          <button type="button" onClick={() => void refresh()} disabled={loading} className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-white/10 dark:bg-slate-900 dark:text-slate-200"><RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />Muat ulang</button>
        </div>
      </header>

      <div role="status" className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-900 dark:border-sky-900/60 dark:bg-sky-950/30 dark:text-sky-200">
        Kelola pendaftar, tahapan seleksi, nilai ujian, penilaian Al-Qur’an dan Tahfidz, serta pendaftaran santri.{" "}
        {PPDB_DOCUMENTS_ENABLED
          ? "Berkas pendaftar disimpan secara privat dan hanya dapat diakses oleh pengguna yang berwenang."
          : "Pengelolaan berkas pendaftar belum tersedia."}{" "}
        {PPDB_FINANCE_BILLS_ENABLED
          ? "Tagihan pendaftar dapat diterbitkan pada detail calon santri oleh pengguna yang berwenang."
          : "Penerbitan tagihan pendaftar belum tersedia."}
      </div>
      {PPDB_RUNTIME_ENABLED && canReadCandidateDirectory && canReadSelectionStatus && (can("ppdb.field.assessment-scores") || can("ppdb.action.manage-selection-tracks")) &&
        <details className="space-y-2"><summary className="cursor-pointer font-semibold">Peringkat seleksi</summary>
          {can("ppdb.action.manage-selection-tracks") && <PpdbSelectionTracks grades={gradeLevels} candidates={candidates} request={async (path, init) => { const result = await requestPpdb(path, init); if (path === "/api/ppdb/selection-tracks") setTrackVersion(v => v + 1); return result; }} />}
          {can("ppdb.field.assessment-scores") && <PpdbSelectionPreview key={String(can("ppdb.field.religious-assessment"))} trackVersion={trackVersion} grades={gradeLevels} canExport={canExportCandidates}
            actor={user?.uid} canRequestDecision={can("ppdb.action.request-selection-decision")} canReviewDecision={can("ppdb.action.review-selection-decision")}
            religious={can("ppdb.field.religious-assessment")} request={requestPpdb} />}
        </details>}
      {error && <div role="alert" className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-200"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />{error}</div>}
      {notice && <div role="status" className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-200"><CheckCircle2 className="h-4 w-4" />{notice}</div>}

      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-slate-900">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row">
          <div className="relative flex-1"><label className="relative block"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={canReadCandidateDirectory ? "Cari nama, nomor pendaftaran, sekolah, telepon" : "Pencarian identitas tidak diizinkan"} disabled={!canReadCandidateDirectory} className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 outline-none focus:border-emerald-500 dark:border-white/10 dark:bg-slate-950 dark:text-white" /></label>{searchTerm.length > 0 && searchTerm.length < 3 && <p role="note" className="mt-1 text-xs text-slate-500">Pencarian seluruh pesantren memerlukan minimal 3 karakter.</p>}</div>
          <select aria-label="Filter tahap PPDB" value={stageFilter} disabled={!canReadSelectionStatus || showBoard} onChange={(event) => setStageFilter(event.target.value as "All" | Stage)} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/10 dark:bg-slate-950 dark:text-white"><option value="All">{canReadSelectionStatus ? "Semua tahap" : "Filter tahap tidak diizinkan"}</option>{canReadSelectionStatus && STAGES.map((stage) => <option key={stage} value={stage}>{STAGE_LABELS[stage]}</option>)}</select>
        </div>
        {canExportCandidates && <p className="-mt-2 mb-4 text-xs text-slate-500">Ekspor mengikuti pencarian dan tahap yang dipilih. Kolom yang tidak diizinkan tidak ikut disertakan; maksimal 10.000 calon per berkas.</p>}
        {canReadCandidateDirectory && canReadSelectionStatus && <div className="mb-4 flex flex-wrap items-center gap-2">
          <span className="text-sm text-slate-500">Tampilan</span>
          {[false, true].map((board) => <button key={String(board)} type="button" aria-pressed={showBoard === board}
            disabled={bulkSaving} onClick={() => changeCandidateView(board)}
            className={`rounded-lg px-3 py-1.5 text-sm font-medium ${showBoard === board ? "bg-emerald-600 text-white" : "border border-slate-300 dark:border-white/15"}`}>
            {board ? "Papan tahap" : "Daftar"}
          </button>)}
        </div>}
        {canUpdateStage && !showBoard && <div className="mb-4 space-y-3 rounded-xl border border-slate-200 p-3 dark:border-white/10">
          <div className="flex flex-wrap items-center gap-2">
            <span className="mr-2 text-sm font-semibold text-slate-700 dark:text-slate-200">Perubahan tahap massal</span>
            <button type="button" disabled={queryLoading || bulkSaving || candidates.length === 0} onClick={() => {
              setBulkSelected(new Set(candidates.slice(0, PPDB_BULK_STAGE_LIMIT).map((candidate) => candidate.id))); setBulkConfirm(false);
            }} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium dark:border-white/15 disabled:opacity-50">Pilih hingga {PPDB_BULK_STAGE_LIMIT} data termuat</button>
            <button type="button" disabled={bulkSaving || bulkSelected.size === 0} onClick={() => { setBulkSelected(new Set()); setBulkConfirm(false); }} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium dark:border-white/15 disabled:opacity-50">Hapus pilihan</button>
            <span className="text-xs text-slate-500">{bulkSelected.size} dipilih</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select aria-label="Tahap tujuan massal" value={bulkStage} disabled={bulkSaving} onChange={(event) => { setBulkStage(event.target.value as Stage | ""); setBulkConfirm(false); }} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-white/10 dark:bg-slate-950 dark:text-white">
              <option value="">Pilih tahap tujuan</option>{STAGES.map((stage) => <option key={stage} value={stage}>{STAGE_LABELS[stage]}</option>)}
            </select>
            <button type="button" disabled={!bulkStage || !bulkSelected.size || queryLoading || bulkSaving || Object.keys(drafts).length > 0} onClick={() => setBulkConfirm(true)} className="rounded-lg bg-emerald-600 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">Tinjau perubahan</button>
          </div>
          {Object.keys(drafts).length > 0 && <p className="text-xs text-amber-700 dark:text-amber-300">Simpan atau muat ulang perubahan formulir individual sebelum mengubah tahap secara massal.</p>}
        </div>}
        {canUpdateStage && bulkUnconfirmed.length > 0 && <div role="alert" className="mb-4 text-xs text-amber-700 dark:text-amber-300">Periksa kembali tahap untuk nomor pendaftaran berikut sebelum mencoba lagi. {bulkUnconfirmed.join(", ")}</div>}
        {showBoard && canUpdateStage && Object.keys(drafts).length > 0 && <p className="mb-3 text-xs text-amber-700 dark:text-amber-300">Simpan atau muat ulang perubahan formulir individual sebelum memindahkan tahap.</p>}
        {showBoard && <p className="mb-3 text-xs text-slate-500">Jumlah pada papan mengikuti data yang sudah dimuat. Gunakan tombol muat berikutnya untuk menampilkan data tambahan.</p>}
        {bulkConfirm && bulkStage && canUpdateStage && <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <section role="dialog" aria-modal="true" aria-labelledby="ppdb-bulk-title" className="w-full max-w-md space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xl dark:border-white/10 dark:bg-slate-900">
            <h2 id="ppdb-bulk-title" className="text-lg font-semibold text-slate-900 dark:text-white">Konfirmasi perubahan tahap</h2>
            <p className="text-sm text-slate-600 dark:text-slate-300">Ubah tahap {bulkSelected.size} calon santri menjadi {STAGE_LABELS[bulkStage]}? Setiap perubahan diperiksa oleh aturan seleksi dan dicatat dalam riwayat.</p>
            <div className="flex justify-end gap-2">
              <button type="button" disabled={bulkSaving} onClick={() => setBulkConfirm(false)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-white/15">Batal</button>
              <button type="button" disabled={bulkSaving} onClick={() => void saveBulkStage()} className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">{bulkSaving && <Loader2 className="h-4 w-4 animate-spin" />}Simpan tahap</button>
            </div>
          </section>
        </div>}
        {queryLoading ? <div role="status" className="flex items-center justify-center gap-2 p-12 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" />Memuat daftar PPDB pesantren…</div>
          : candidates.length === 0 ? <div className="rounded-xl border border-dashed border-slate-200 p-10 text-center text-sm text-slate-500 dark:border-white/10">{searchTerm.length > 0 && searchTerm.length < 3 ? "Masukkan minimal 3 karakter untuk mencari semua pendaftar pesantren." : serverSearch || stageFilter !== "All" ? "Tidak ada calon santri yang cocok dengan filter." : "Belum ada calon santri untuk pesantren ini."}</div>
          : showBoard ? <PpdbStageBoard candidates={candidates} labels={STAGE_LABELS} canMove={canUpdateStage && !bulkSaving && !queryLoading && Object.keys(drafts).length === 0} onMove={requestBoardMove} />
          : <div className="overflow-x-auto"><table className="w-full min-w-[760px] text-left text-sm"><thead><tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500 dark:border-white/10"><th className="px-3 py-3">Pendaftar</th><th className="px-3 py-3">Sekolah / jenjang</th><th className="px-3 py-3">Tanggal</th><th className="px-3 py-3">Tahap</th><th className="px-3 py-3"></th></tr></thead><tbody>{candidates.map((candidate) => {
            const draft = draftFor(candidate);
            const expanded = expandedId === candidate.id;
            return <React.Fragment key={candidate.id}><tr className="border-b border-slate-100 dark:border-white/5"><td className="px-3 py-3"><div className="flex items-start gap-2">{canUpdateStage && <input type="checkbox" aria-label={`Pilih ${candidate.registrationId}`} checked={bulkSelected.has(candidate.id)} disabled={bulkSaving || (!bulkSelected.has(candidate.id) && bulkSelected.size >= PPDB_BULK_STAGE_LIMIT)} onChange={() => toggleBulkCandidate(candidate.id)} className="mt-1 h-4 w-4 accent-emerald-600" />}<div><div className="font-semibold text-slate-900 dark:text-white">{canReadCandidateDirectory ? (candidate.name || "Nama disembunyikan") : "Identitas disembunyikan"}</div><div className="text-xs text-slate-500">{canReadCandidateDirectory ? candidate.registrationId : "Identitas disembunyikan"} · {canReadContact ? (candidate.phone || "Tanpa telepon") : "Kontak disembunyikan"}</div></div></div></td><td className="px-3 py-3 text-slate-700 dark:text-slate-300">{canReadCandidateDirectory ? (candidate.previousSchool || "—") : "Data calon disembunyikan"}<div className="text-xs text-slate-500">{canReadCandidateDirectory ? (candidate.grade || "—") : "Jenjang disembunyikan"}</div></td><td className="px-3 py-3 text-slate-600 dark:text-slate-400">{canReadSelectionStatus ? (candidate.dateApplied || "—") : "Tanggal disembunyikan"}</td><td className="px-3 py-3">{canReadSelectionStatus ? <select aria-label={`Tahap untuk ${candidate.name || "calon santri"}`} disabled={!canUpdateStage} value={draft.stage} onChange={(event) => updateDraft(candidate, { stage: event.target.value as Stage })} className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs disabled:cursor-not-allowed disabled:opacity-60 dark:border-white/10 dark:bg-slate-950 dark:text-white">{STAGES.map((stage) => <option key={stage} value={stage}>{STAGE_LABELS[stage]}</option>)}</select> : <span className="text-xs text-slate-500">Tahap seleksi disembunyikan</span>}{canReadOnboarding && canReadSelectionStatus && candidate.onboardingStatus === "Completed" && <span className="mt-1 block text-[11px] font-medium text-emerald-700 dark:text-emerald-300">Sudah menjadi santri · NIS {candidate.nis || "tersimpan"}</span>}</td><td className="px-3 py-3 text-right"><div className="flex flex-wrap justify-end gap-1"><button type="button" onClick={() => { setError(""); setDetailSection(""); setExpandedId(expanded ? null : candidate.id); }} className="rounded-lg px-3 py-1.5 text-xs font-medium text-emerald-700 hover:bg-emerald-50 dark:text-emerald-300 dark:hover:bg-emerald-950/30">{expanded ? "Tutup" : "Detail & nilai"}</button>{PPDB_ONBOARDING_ENABLED && canOnboardCandidate && canReadOnboarding && candidate.stage === "Accepted" && candidate.onboardingStatus !== "Completed" && <button type="button" onClick={() => void openOnboarding(candidate)} className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"><UserCheck className="h-3.5 w-3.5" />Daftarkan</button>}</div></td></tr>
              </React.Fragment>;
          })}</tbody></table></div>}
        {hasMore && <div className="mt-4 flex justify-center border-t border-slate-100 pt-4 dark:border-white/5"><button type="button" onClick={() => void loadMore()} disabled={loadingMore || loading || loadedQueryKey !== queryKey} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-white/10 dark:text-slate-200 dark:hover:bg-white/5">{loadingMore && <Loader2 className="h-4 w-4 animate-spin" />}Muat 250 pendaftar berikutnya</button></div>}
      </section>
      {candidates.filter(candidate => candidate.id === expandedId).map(candidate => {
        const draft = draftFor(candidate);
        return <PpdbCandidateDetailDialog key={candidate.id} name={canReadCandidateDirectory ? candidate.name || "Calon santri" : "Calon santri"} onClose={() => setExpandedId(null)}>
<div className="space-y-4">
{canExportCandidates && candidate.registrationId && candidate.name && <PpdbApplicationPrint candidate={candidate}
  contact={canReadContact} selectionStatus={canReadSelectionStatus} stageLabel={canReadSelectionStatus ? STAGE_LABELS[candidate.stage] : undefined} />}
{error && <p role="alert" className="rounded-lg border border-rose-300 p-3 text-sm text-rose-700 dark:text-rose-300">{error}</p>}
<ERPSectionNavigation label="Bagian detail calon santri" items={detailSections} value={activeDetailSection} onChange={setDetailSection}>
{activeDetailSection === "exam" && <div className="space-y-3"><div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Nilai ujian masuk (0–100)</div><div className="grid grid-cols-2 gap-3 sm:grid-cols-5">{EXAM_FIELDS.map((field) => <label key={field} className="text-xs capitalize text-slate-500">{field}<input type="number" min="0" max="100" disabled={!canEvaluateEntryExam} value={draft.examScores[field] || ""} onChange={(event) => updateDraft(candidate, { examScores: { ...draft.examScores, [field]: event.target.value } })} className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-2 text-sm text-slate-900 dark:border-white/10 dark:bg-slate-900 dark:text-white" /></label>)}</div></div>}
<div hidden={activeDetailSection !== "documents"} className="space-y-3"><div hidden={!canReadDocuments} className="text-xs font-semibold uppercase tracking-wide text-slate-500">Dokumen tercatat</div><div hidden={!canReadDocuments} className="flex flex-wrap gap-2">{[["KK", candidate.documents.kk], ["Akta", candidate.documents.birthCertificate], ["Rapor", candidate.documents.reportCards], ["Ijazah", candidate.documents.ijazah], ["SKHUN", candidate.documents.skhun], ["Pas foto", candidate.documents.pasPhoto]].map(([label, complete]) => <span key={String(label)} className={`rounded-full px-2.5 py-1 text-xs ${complete ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300" : "bg-slate-200 text-slate-600 dark:bg-white/10 dark:text-slate-400"}`}>{String(label)} · {complete ? "lengkap" : "belum"}</span>)}</div>{canReadBilling && <CandidateBilling candidate={candidate} enabled={PPDB_FINANCE_BILLS_ENABLED} canManage={canManageCandidateBills} onCreated={() => { void refresh(); }} />}
{(canUploadDocuments || canDownloadDocuments) && <CandidateDocumentManager candidate={candidate} enabled={PPDB_DOCUMENTS_ENABLED} canUpload={canUploadDocuments} canDownload={canDownloadDocuments} tenantId={user?.tenantId || ""} actorUserId={user?.uid || ""} onUpdated={() => { void refresh(); }} />}
</div>
{activeDetailSection === "religious" && <div className="space-y-3"><div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Penilaian Al-Qur’an & Tahfidz (0–100)</div><div className="space-y-3 rounded-xl border border-slate-200 p-3 dark:border-white/10"><div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Rincian penilaian</div><div className="grid gap-3 sm:grid-cols-3">{RELIGIOUS_FIELDS.map(({ key, label }) => <label key={key} className="text-xs text-slate-500">{label}<input type="number" min="0" max="100" step="1" disabled={!canEvaluateReligious} value={draft.religiousScores[key] || ""} onChange={(event) => updateDraft(candidate, { religiousScores: { ...draft.religiousScores, [key]: event.target.value } })} className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-2 text-sm text-slate-900 dark:border-white/10 dark:bg-slate-900 dark:text-white" /></label>)}</div><label className="block text-xs text-slate-500">Hafalan yang sudah dikuasai<input maxLength={500} disabled={!canEvaluateReligious} value={draft.religiousScores.memorizedJuz || ""} onChange={(event) => updateDraft(candidate, { religiousScores: { ...draft.religiousScores, memorizedJuz: event.target.value } })} placeholder="Contoh: Juz 30" className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-white/10 dark:bg-slate-900 dark:text-white" /></label><label className="block text-xs text-slate-500">Catatan penilaian<textarea rows={2} maxLength={4000} disabled={!canEvaluateReligious} value={draft.religiousScores.notes || ""} onChange={(event) => updateDraft(candidate, { religiousScores: { ...draft.religiousScores, notes: event.target.value } })} className="mt-1 w-full rounded-lg border border-slate-200 bg-white p-3 text-sm text-slate-900 dark:border-white/10 dark:bg-slate-900 dark:text-white" /></label>{candidate.religiousScores?.totalScore != null && <div role="note" className="rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200">Rata-rata {candidate.religiousScores.totalScore}/100 · {candidate.religiousScores.evaluatedAt || "tanggal tidak tersedia"}{candidate.religiousScores.evaluator ? ` · Dinilai oleh ${candidate.religiousScores.evaluator}` : ""}</div>}</div></div>}
<div hidden={activeDetailSection !== "interview"} className="space-y-3">
{can("ppdb.field.assessment-scores") && canReadCandidateDirectory && <div className="space-y-3"><div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Penilaian wawancara (1–5)</div><div className="grid gap-3 sm:grid-cols-3">{INTERVIEW_FIELDS.map(({ key, label }) => <label key={key} className="text-xs text-slate-500">{label}<select disabled={!canEvaluateInterview} value={draft.interviewScores[key] || ""} onChange={(event) => updateDraft(candidate, { interviewScores: { ...draft.interviewScores, [key]: event.target.value } })} className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-2 text-sm text-slate-900 dark:border-white/10 dark:bg-slate-900 dark:text-white"><option value="">Pilih nilai</option>{[1,2,3,4,5].map((score) => <option key={score} value={score}>{score}</option>)}</select></label>)}</div></div>}
{can("ppdb.field.internal-notes") && canReadCandidateDirectory && <label className="block text-xs text-slate-500">Catatan panitia<textarea rows={4} maxLength={4000} disabled={!canManageNotes} value={draft.notes} onChange={(event) => updateDraft(candidate, { notes: event.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 bg-white p-3 text-sm text-slate-900 dark:border-white/10 dark:bg-slate-900 dark:text-white" /></label>}

{canReadInterviewSchedule && <PpdbInterviewAppointmentPanel candidate={candidate} canManage={canManageInterviews} canCancel={canCancelInterviews} canReadNotes={canReadInterviewNotes} />}
</div>
</ERPSectionNavigation>
<button type="button" onClick={() => void saveCandidate(candidate)} hidden={!canSaveCandidate} disabled={savingId === candidate.id} className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">{savingId === candidate.id && <Loader2 className="h-4 w-4 animate-spin" />}Simpan perubahan</button>
</div>
        </PpdbCandidateDetailDialog>;
      })}
      {csvImportOpen && <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-3 sm:p-5"><section role="dialog" aria-modal="true" aria-labelledby="ppdb-csv-title" className="max-h-[94vh] w-full max-w-4xl overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-white/10 dark:bg-slate-900">
        <header className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-slate-900"><div><h2 id="ppdb-csv-title" className="text-lg font-bold text-slate-900 dark:text-white">Impor pendaftar dari CSV</h2><p className="mt-1 text-sm text-slate-500">Pratinjau memeriksa kelengkapan dan duplikasi pada pesantren ini. Tidak ada data yang disimpan sebelum Anda menekan “Impor pendaftar”.</p></div><button type="button" aria-label="Tutup impor CSV" onClick={closeCsvImport} disabled={csvSaving || csvLoading} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 disabled:opacity-50 dark:hover:bg-white/5"><X className="h-5 w-5" /></button></header>
        <div className="space-y-4 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-sky-200 bg-sky-50 p-3 text-sm text-sky-900 dark:border-sky-500/20 dark:bg-sky-950/30 dark:text-sky-200"><p>Gunakan CSV UTF-8, maksimal 100 pendaftar dan 1 MB per berkas. Tanggal lahir harus berformat YYYY-MM-DD. NIK dan NISN diperiksa secara aman dan tidak ditampilkan dalam hasil.</p><button type="button" onClick={downloadCsvTemplate} className="shrink-0 rounded-lg border border-sky-300 bg-white px-3 py-2 text-xs font-semibold text-sky-800 hover:bg-sky-100 dark:border-sky-700 dark:bg-slate-900 dark:text-sky-200">Unduh templat</button></div>
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-200">Berkas CSV<input type="file" accept=".csv,text/csv" onChange={(event) => void handleCsvFile(event)} disabled={csvLoading || csvSaving} className="mt-1.5 block w-full rounded-lg border border-slate-200 bg-white p-2 text-sm text-slate-700 file:mr-3 file:rounded-md file:border-0 file:bg-emerald-50 file:px-3 file:py-2 file:text-sm file:font-semibold file:text-emerald-800 hover:file:bg-emerald-100 dark:border-white/10 dark:bg-slate-950 dark:text-slate-200" /></label>
          {csvFileName && <div className="text-xs text-slate-500">{csvFileName} · {csvCandidates.length} baris pendaftar siap diperiksa.</div>}
          {csvLoading && <div role="status" className="flex items-center gap-2 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" />Memeriksa data CSV…</div>}
          {csvError && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-200">{csvError}</div>}
          {csvPreview && <div className="space-y-3"><div role="status" className={`rounded-xl border p-3 text-sm ${csvPreview.every((row) => row.status === "ready") ? "border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-200" : "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200"}`}>{csvPreview.filter((row) => row.status === "ready").length} baris siap · {csvPreview.filter((row) => row.status !== "ready").length} baris perlu diperbaiki. Duplikasi akan diperiksa kembali saat disimpan.</div><div className="max-h-72 overflow-auto rounded-xl border border-slate-200 dark:border-white/10"><table className="w-full min-w-[620px] text-left text-sm"><thead className="sticky top-0 bg-slate-50 text-xs uppercase tracking-wide text-slate-500 dark:bg-slate-950"><tr><th className="px-3 py-2">Baris</th><th className="px-3 py-2">Nomor pendaftaran</th><th className="px-3 py-2">Hasil pemeriksaan</th></tr></thead><tbody>{csvPreview.map((row) => <tr key={row.row} className="border-t border-slate-100 align-top dark:border-white/5"><td className="px-3 py-2">{row.row}</td><td className="px-3 py-2">{row.registrationId || "—"}</td><td className={`px-3 py-2 text-xs ${row.status === "ready" ? "text-emerald-700 dark:text-emerald-300" : "text-rose-700 dark:text-rose-300"}`}>{row.status === "ready" ? "Siap diimpor" : row.issues.join(" · ")}</td></tr>)}</tbody></table></div></div>}
        </div><footer className="sticky bottom-0 flex flex-wrap justify-end gap-2 border-t border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-slate-900"><button type="button" onClick={closeCsvImport} disabled={csvSaving || csvLoading} className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-white/10 dark:text-slate-200 dark:hover:bg-white/5">Tutup</button><button type="button" onClick={() => void previewCsv()} disabled={csvLoading || csvSaving || !csvCandidates.length} className="inline-flex items-center gap-2 rounded-lg border border-emerald-200 px-4 py-2 text-sm font-semibold text-emerald-800 hover:bg-emerald-50 disabled:opacity-50 dark:border-emerald-800 dark:text-emerald-200 dark:hover:bg-emerald-950/30">{csvLoading && <Loader2 className="h-4 w-4 animate-spin" />}Buat pratinjau</button><button type="button" onClick={() => void applyCsvImport()} disabled={csvSaving || csvLoading || !csvPreview?.length || csvPreview.some((row) => row.status !== "ready")} className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">{csvSaving && <Loader2 className="h-4 w-4 animate-spin" />}{csvSaving ? "Menyimpan batch…" : `Impor ${csvCandidates.length || ""} pendaftar`}</button></footer>
      </section></div>}
      {createOpen && <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-3 sm:p-5"><form onSubmit={(event) => void createCandidate(event)} className="max-h-[94vh] w-full max-w-4xl overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-white/10 dark:bg-slate-900">
        <header className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-slate-900"><div><h2 className="text-lg font-bold text-slate-900 dark:text-white">Tambah pendaftar</h2><p className="mt-1 text-sm text-slate-500">Nomor pendaftaran dibuat otomatis dan diperiksa agar tidak digunakan lebih dari sekali.</p></div><button type="button" aria-label="Tutup formulir" onClick={() => setCreateOpen(false)} disabled={createSaving} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 disabled:opacity-50 dark:hover:bg-white/5"><X className="h-5 w-5" /></button></header>
        <div className="space-y-5 p-5"><p role="note" className="rounded-xl border border-sky-200 bg-sky-50 p-3 text-sm text-sky-900 dark:border-sky-500/20 dark:bg-sky-950/30 dark:text-sky-200">Nomor pendaftaran dibuat otomatis saat data disimpan. NIK dan NISN dienkripsi sebelum disimpan. Formulir ini belum mengunggah lampiran; dokumen pendaftar berstatus belum diterima.</p>
          {createError && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-200">{createError}</div>}
          <section className="space-y-3"><h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100">Data pendaftar</h3><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <label className="text-sm font-medium text-slate-700 dark:text-slate-200">Nama lengkap<input required maxLength={120} value={newCandidate.name} onChange={(event) => setNewCandidate({ ...newCandidate, name: event.target.value })} className={FORM_CONTROL} /></label>
            <label className="text-sm font-medium text-slate-700 dark:text-slate-200">Jenis kelamin<select value={newCandidate.gender} onChange={(event) => setNewCandidate({ ...newCandidate, gender: event.target.value as "L" | "P" })} className={FORM_CONTROL}><option value="L">Laki-laki</option><option value="P">Perempuan</option></select></label>
            <label className="text-sm font-medium text-slate-700 dark:text-slate-200">Jenjang tujuan<select required value={gradeLevels.find((item) => item.name === newCandidate.grade)?.id || ""} onChange={(event) => { const selected = gradeLevels.find((item) => item.id === event.target.value); setNewCandidate({ ...newCandidate, grade: selected?.name || "" }); }} className={FORM_CONTROL}><option value="">Pilih jenjang aktif</option>{gradeLevels.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select>{!gradeLevels.length && <span className="mt-1 block text-xs font-normal text-amber-700 dark:text-amber-300">Atur jenjang pada modul Akademik → Pengaturan kategori dan referensi.</span>}</label>
            <label className="text-sm font-medium text-slate-700 dark:text-slate-200">Asal sekolah<input required maxLength={160} value={newCandidate.previousSchool} onChange={(event) => setNewCandidate({ ...newCandidate, previousSchool: event.target.value })} className={FORM_CONTROL} /></label>
            <label className="text-sm font-medium text-slate-700 dark:text-slate-200">NIK (16 digit)<input required inputMode="numeric" pattern="[0-9]{16}" maxLength={16} value={newCandidate.nik} onChange={(event) => setNewCandidate({ ...newCandidate, nik: event.target.value.replace(/\D/g, "") })} className={FORM_CONTROL} /></label>
            <label className="text-sm font-medium text-slate-700 dark:text-slate-200">NISN (opsional, 10 digit)<input inputMode="numeric" pattern="[0-9]{10}" maxLength={10} value={newCandidate.nisn} onChange={(event) => setNewCandidate({ ...newCandidate, nisn: event.target.value.replace(/\D/g, "") })} className={FORM_CONTROL} /></label>
            <label className="text-sm font-medium text-slate-700 dark:text-slate-200">Telepon calon santri<input required maxLength={24} value={newCandidate.phone} onChange={(event) => setNewCandidate({ ...newCandidate, phone: event.target.value })} className={FORM_CONTROL} /></label>
            <label className="text-sm font-medium text-slate-700 dark:text-slate-200">WhatsApp<input required maxLength={24} value={newCandidate.whatsappPhone} onChange={(event) => setNewCandidate({ ...newCandidate, whatsappPhone: event.target.value })} className={FORM_CONTROL} /></label>
            <label className="text-sm font-medium text-slate-700 dark:text-slate-200">Email (opsional)<input type="email" maxLength={254} value={newCandidate.email} onChange={(event) => setNewCandidate({ ...newCandidate, email: event.target.value })} className={FORM_CONTROL} /></label>
            <label className="text-sm font-medium text-slate-700 dark:text-slate-200">Tempat lahir<input required maxLength={100} value={newCandidate.pob} onChange={(event) => setNewCandidate({ ...newCandidate, pob: event.target.value })} className={FORM_CONTROL} /></label>
            <label className="text-sm font-medium text-slate-700 dark:text-slate-200">Tanggal lahir<input required type="date" max={new Date().toISOString().slice(0, 10)} value={newCandidate.dob} onChange={(event) => setNewCandidate({ ...newCandidate, dob: event.target.value })} className={FORM_CONTROL} /></label>
            <label className="text-sm font-medium text-slate-700 dark:text-slate-200 sm:col-span-2 lg:col-span-3">Alamat<textarea required maxLength={500} rows={2} value={newCandidate.address} onChange={(event) => setNewCandidate({ ...newCandidate, address: event.target.value })} className={FORM_CONTROL} /></label>
          </div></section>
          <section className="space-y-3"><h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100">Data orang tua/wali</h3><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <label className="text-sm font-medium text-slate-700 dark:text-slate-200">Nama ayah<input required maxLength={120} value={newCandidate.fatherName} onChange={(event) => setNewCandidate({ ...newCandidate, fatherName: event.target.value })} className={FORM_CONTROL} /></label>
            <label className="text-sm font-medium text-slate-700 dark:text-slate-200">Pekerjaan ayah<input maxLength={100} value={newCandidate.fatherJob} onChange={(event) => setNewCandidate({ ...newCandidate, fatherJob: event.target.value })} className={FORM_CONTROL} /></label>
            <label className="text-sm font-medium text-slate-700 dark:text-slate-200">Pendidikan ayah<input maxLength={80} value={newCandidate.fatherEducation} onChange={(event) => setNewCandidate({ ...newCandidate, fatherEducation: event.target.value })} className={FORM_CONTROL} /></label>
            <label className="text-sm font-medium text-slate-700 dark:text-slate-200">Nama ibu<input required maxLength={120} value={newCandidate.motherName} onChange={(event) => setNewCandidate({ ...newCandidate, motherName: event.target.value })} className={FORM_CONTROL} /></label>
            <label className="text-sm font-medium text-slate-700 dark:text-slate-200">Pekerjaan ibu<input maxLength={100} value={newCandidate.motherJob} onChange={(event) => setNewCandidate({ ...newCandidate, motherJob: event.target.value })} className={FORM_CONTROL} /></label>
            <label className="text-sm font-medium text-slate-700 dark:text-slate-200">Pendidikan ibu<input maxLength={80} value={newCandidate.motherEducation} onChange={(event) => setNewCandidate({ ...newCandidate, motherEducation: event.target.value })} className={FORM_CONTROL} /></label>
            <label className="text-sm font-medium text-slate-700 dark:text-slate-200">Penghasilan keluarga<input maxLength={80} value={newCandidate.familyIncome} onChange={(event) => setNewCandidate({ ...newCandidate, familyIncome: event.target.value })} className={FORM_CONTROL} /></label>
          </div></section>
        </div><footer className="sticky bottom-0 flex justify-end gap-2 border-t border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-slate-900"><button type="button" onClick={() => setCreateOpen(false)} disabled={createSaving} className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-white/10 dark:text-slate-200 dark:hover:bg-white/5">Batal</button><button type="submit" disabled={createSaving || !gradeLevels.length || !newCandidate.grade} className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">{createSaving && <Loader2 className="h-4 w-4 animate-spin" />}{createSaving ? "Menyimpan…" : "Simpan pendaftar"}</button></footer>
      </form></div>}
      {onboardingCandidate && <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"><form onSubmit={(event) => void submitOnboarding(event)} className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-white/10 dark:bg-slate-900"><header className="flex items-start justify-between gap-4 border-b border-slate-200 p-5 dark:border-white/10"><div><h2 className="flex items-center gap-2 text-lg font-bold text-slate-900 dark:text-white"><UserCheck className="h-5 w-5 text-emerald-600" />Pendaftaran santri diterima</h2><p className="mt-1 text-sm text-slate-500">{onboardingCandidate.name || "Calon santri"} · {onboardingCandidate.registrationId || "identitas terbatas"} · {onboardingCandidate.grade || "jenjang terbatas"}</p></div><button type="button" aria-label="Tutup" onClick={() => setOnboardingCandidate(null)} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-white/5"><X className="h-5 w-5" /></button></header>
        <div className="space-y-4 p-5"><p className="rounded-xl border border-sky-200 bg-sky-50 p-3 text-sm text-sky-900 dark:border-sky-500/20 dark:bg-sky-950/30 dark:text-sky-200">Sebelum menyimpan pendaftaran, sistem memeriksa identitas, ketersediaan NIS, relasi wali, dan kapasitas kamar. Pendaftaran tidak disimpan jika ditemukan data yang berbenturan.</p>
          {onboardingLoading && <div role="status" className="flex items-center gap-2 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" />Memuat struktur pesantren dan nomor NIS…</div>}
          {!onboardingLoading && !onboardingError && onboardingClasses.length === 0 && <div role="alert" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200">Belum ada kelas aktif di Master Data. Lengkapi data kelas sebelum mendaftarkan calon santri.</div>}
          {!onboardingLoading && !onboardingError && onboardingRooms.length === 0 && <div role="alert" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200">Belum ada kamar aktif yang sesuai jenis kelamin dan kapasitas calon santri. Atur jenis kelamin kamar atau gedung, hubungan gedung–kamar, dan kapasitas di Master Data terlebih dahulu.</div>}
          <div className="grid gap-4 sm:grid-cols-2"><div role="note" className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-200 sm:col-span-2">NIS 10 digit dibuat otomatis berdasarkan tahun masuk, jenjang, dan nomor urut. NIS yang sudah digunakan tidak dapat dipakai kembali.</div>
            <label className="text-sm font-medium text-slate-700 dark:text-slate-200">Kelas awal<select required value={onboardingDraft.classId} onChange={(event) => setOnboardingDraft({ ...onboardingDraft, classId: event.target.value })} className={FORM_CONTROL}><option value="">Pilih kelas</option>{onboardingClasses.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
            <label className="text-sm font-medium text-slate-700 dark:text-slate-200">Kamar asrama<select required value={onboardingDraft.roomId} onChange={(event) => setOnboardingDraft({ ...onboardingDraft, roomId: event.target.value })} className={FORM_CONTROL}><option value="">Pilih kamar</option>{onboardingRooms.map((item) => <option key={item.id} value={item.id}>{item.name}{item.building ? ` · ${item.building}` : ""} · tersisa {Math.max(0, Number(item.capacity) - Number(item.occupied || 0))}</option>)}</select></label>
            <label className="text-sm font-medium text-slate-700 dark:text-slate-200">Nama wali santri<input required minLength={2} maxLength={180} value={onboardingDraft.guardianName} onChange={(event) => setOnboardingDraft({ ...onboardingDraft, guardianName: event.target.value })} className={FORM_CONTROL} /></label>
            <label className="text-sm font-medium text-slate-700 dark:text-slate-200 sm:col-span-2">Nomor telepon wali<input required minLength={5} maxLength={24} value={onboardingDraft.guardianPhone} onChange={(event) => setOnboardingDraft({ ...onboardingDraft, guardianPhone: event.target.value })} className={FORM_CONTROL} /></label></div>
          {onboardingError && <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-200">{onboardingError}</div>}
        </div><footer className="flex justify-end gap-2 border-t border-slate-200 p-4 dark:border-white/10"><button type="button" onClick={() => setOnboardingCandidate(null)} disabled={onboardingSaving} className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-white/10 dark:text-slate-200 dark:hover:bg-white/5">Batal</button><button type="submit" disabled={onboardingLoading || onboardingSaving || onboardingClasses.length === 0 || onboardingRooms.length === 0} className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">{onboardingSaving && <Loader2 className="h-4 w-4 animate-spin" />}{onboardingSaving ? "Menyimpan pendaftaran…" : "Simpan pendaftaran"}</button></footer></form></div>}
    </div>
  );
}

function CandidateBilling({
  candidate,
  enabled,
  canManage,
  onCreated,
}: {
  candidate: Candidate;
  enabled: boolean;
  canManage: boolean;
  onCreated: () => void;
}) {
  const [amounts, setAmounts] = useState<Record<"registration" | "tuition", string>>({ registration: "", tuition: "" });
  const [savingType, setSavingType] = useState<"registration" | "tuition" | "">("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const issueBill = async (paymentType: "registration" | "tuition") => {
    const amount = Number(amounts[paymentType]);
    if (!Number.isSafeInteger(amount) || amount <= 0) {
      setError("Nominal tagihan harus berupa bilangan bulat positif.");
      return;
    }
    const label = paymentType === "registration" ? "biaya pendaftaran" : "uang pangkal";
    if (!window.confirm(`Terbitkan ${label} ${new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(amount)} untuk ${candidate.name}?`)) return;
    setSavingType(paymentType);
    setError("");
    setNotice("");
    try {
      const result = await requestPpdb(`/api/ppdb/candidates/${encodeURIComponent(candidate.id)}/bills`, {
        method: "POST",
        body: JSON.stringify({ bill: { paymentType, amount, clientRequestId: crypto.randomUUID() } }),
      });
      setNotice(result.alreadyExists ? "Tagihan jenis ini sudah ada; tidak dibuat ulang." : "Tagihan diterbitkan dan masuk ke modul Keuangan.");
      setAmounts((current) => ({ ...current, [paymentType]: "" }));
      onCreated();
    } catch (issueError: any) {
      setError(toERPUserMessage(issueError, "Tagihan PPDB belum dapat diterbitkan."));
    } finally {
      setSavingType("");
    }
  };

  const renderBill = (paymentType: "registration" | "tuition", label: string, bill: CandidateBill | null | undefined) => {
    const eligible = paymentType === "registration" ? candidate.stage !== "Rejected" : candidate.stage === "Accepted";
    const status = bill?.status === "paid" ? "Lunas" : bill?.status === "verification" ? "Menunggu verifikasi" : bill?.status === "partial" ? "Dibayar sebagian" : "Belum dibayar";
    return <div key={paymentType} className="rounded-lg border border-slate-200 p-3 dark:border-white/10">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div><div className="text-sm font-semibold text-slate-800 dark:text-slate-100">{label}</div>{bill && <div className="mt-1 text-xs text-slate-500">{new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(bill.amount)} · {status}</div>}</div>
        {!bill && enabled && canManage && eligible && <div className="flex flex-wrap items-end gap-2"><label className="text-xs text-slate-500">Nominal (Rp)<input aria-label={`Nominal ${label} ${candidate.name}`} type="number" min="1" step="1" inputMode="numeric" value={amounts[paymentType]} onChange={(event) => setAmounts((current) => ({ ...current, [paymentType]: event.target.value }))} className="mt-1 w-36 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-sm text-slate-900 dark:border-white/10 dark:bg-slate-900 dark:text-white" /></label><button type="button" onClick={() => void issueBill(paymentType)} disabled={savingType !== ""} className="rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">{savingType === paymentType ? "Menerbitkan…" : "Terbitkan"}</button></div>}
        {!bill && paymentType === "tuition" && !eligible && <span className="text-xs text-slate-500">Tersedia setelah status diterima</span>}
      </div>
    </div>;
  };

  return <section className="space-y-2 rounded-xl border border-slate-200 bg-white p-3 dark:border-white/10 dark:bg-slate-900">
    <div><h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Tagihan PPDB</h3><p className="mt-1 text-xs text-slate-500">Tagihan masuk ke modul Keuangan dan tertaut ke santri saat pendaftaran selesai. Wali melihatnya setelah akun wali dan santri terhubung.</p></div>
    {renderBill("registration", "Biaya pendaftaran", candidate.bills?.registration)}
    {candidate.stage === "Accepted" && renderBill("tuition", "Uang pangkal", candidate.bills?.tuition)}
    {!enabled && <p className="text-xs text-amber-700 dark:text-amber-300">Penerbitan tagihan belum tersedia.</p>}
    {enabled && !canManage && <p className="text-xs text-amber-700 dark:text-amber-300">Akses modul Keuangan diperlukan untuk menerbitkan tagihan.</p>}
    {error && <p role="alert" className="text-xs text-rose-700 dark:text-rose-300">{error}</p>}
    {notice && <p role="status" className="text-xs text-emerald-700 dark:text-emerald-300">{notice}</p>}
  </section>;
}

const PPDB_DOCUMENT_LABELS: Array<{ key: CandidateDocumentKey; label: string }> = [
  { key: "kk", label: "Kartu keluarga" },
  { key: "birthCertificate", label: "Akta kelahiran" },
  { key: "reportCards", label: "Rapor" },
  { key: "ijazah", label: "Ijazah" },
  { key: "skhun", label: "SKHUN" },
  { key: "pasPhoto", label: "Pas foto" },
];

function CandidateDocumentManager({
  candidate,
  enabled,
  canUpload,
  canDownload,
  tenantId,
  actorUserId,
  onUpdated,
}: {
  candidate: Candidate;
  enabled: boolean;
  canUpload: boolean;
  canDownload: boolean;
  tenantId: string;
  actorUserId: string;
  onUpdated: () => void;
}) {
  const [downloading, setDownloading] = useState<CandidateDocumentKey | "">("");
  const [uploading, setUploading] = useState<CandidateDocumentKey | "">("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const download = async (key: CandidateDocumentKey, label: string) => {
    setDownloading(key);
    setError("");
    setNotice("");
    try {
      await downloadPpdbDocument(candidate, key, label);
      setNotice(`${label} berhasil diunduh. Akses tercatat untuk audit.`);
    } catch (issue: any) {
      setError(toERPUserMessage(issue, "Berkas PPDB belum dapat diunduh."));
    } finally {
      setDownloading("");
    }
  };

  const upload = async (key: CandidateDocumentKey, label: string, event: React.ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    setError(""); setNotice("");
    if (file.size < 1 || file.size > 1024 * 1024) {
      setError("Pilih berkas berukuran maksimal 1 MB."); return;
    }
    if (!["application/pdf", "image/jpeg", "image/png"].includes(file.type)) {
      setError("Pilih berkas PDF, JPG, atau PNG."); return;
    }
    if (!tenantId || !actorUserId) { setError("Profil Admin dan pesantren aktif diperlukan."); return; }
    setUploading(key);
    try {
      const { base64, sha256 } = await fileAsBase64(file);
      const lease = await pendingMutationIds.acquire(
        `ppdb-document-upload:${tenantId}:${actorUserId}`,
        { candidateId: candidate.id, documentKey: key, sha256 },
      );
      try {
        const result = await requestPpdb(`/api/ppdb/candidates/${encodeURIComponent(candidate.id)}/documents/${encodeURIComponent(key)}`, {
          method: "POST",
          body: JSON.stringify({ clientRequestId: lease.requestId, file: { mimeType: file.type, base64 } }),
        });
        lease.clear();
        setNotice(`${label} ${result.alreadyApplied ? "sudah tersimpan dari percobaan sebelumnya." : "berhasil diunggah dan tercatat."}`);
        onUpdated();
      } catch (uploadError) {
        // Keep the lease so reselecting the same file safely retries the same idempotency key.
        throw uploadError;
      }
    } catch (uploadError: any) {
      setError(toERPUserMessage(uploadError, `Berkas ${label} belum dapat diunggah. Pilih berkas yang sama untuk mencoba kembali.`));
    } finally { setUploading(""); }
  };

  return <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-slate-900">
    <div><h3 className="text-sm font-semibold text-slate-900 dark:text-white">Lampiran PPDB · {candidate.name || "calon santri"}</h3><p className="mt-1 text-xs text-slate-500">Berkas disimpan secara privat. Unggah dan akses hanya tersedia bagi Admin yang berwenang.</p></div>
    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{PPDB_DOCUMENT_LABELS.map(({ key, label }) => {
      const hasFile = candidate.documents.downloadable[key];
      const isRecorded = candidate.documents[key];
      return <div key={key} className="flex min-w-0 items-center justify-between gap-2 rounded-lg border border-slate-200 p-2.5 dark:border-white/10">
        <div className="min-w-0"><div className="truncate text-xs font-semibold text-slate-800 dark:text-slate-100">{label}</div><div className="text-[11px] text-slate-500">{hasFile ? "Berkas tersedia" : isRecorded ? "Tercatat tanpa berkas" : "Belum tersedia"}</div></div>
        {hasFile && canDownload ? <button type="button" onClick={() => void download(key, label)} disabled={!enabled || downloading !== "" || uploading !== ""} className="shrink-0 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/10 dark:text-slate-200 dark:hover:bg-white/5">{downloading === key ? "Mengunduh…" : "Unduh"}</button>
          : !hasFile && canUpload ? <label className={`shrink-0 cursor-pointer rounded-lg border border-emerald-200 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-50 dark:border-emerald-800 dark:text-emerald-200 dark:hover:bg-emerald-950/30 ${!enabled || !canUpload || uploading !== "" ? "pointer-events-none opacity-50" : ""}`}>
            {uploading === key ? "Mengunggah…" : "Unggah"}
            <input type="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" className="sr-only" disabled={!enabled || !canUpload || uploading !== ""} onChange={(event) => void upload(key, label, event)} />
          </label> : null}
      </div>;
    })}</div>
    <p className="text-[11px] text-slate-500">Maksimal 1 MB per lampiran. Format PDF, JPG, dan PNG. Lampiran yang sudah ada tidak dapat ditimpa dari layar ini.</p>
    {!enabled && <p className="text-xs text-amber-700 dark:text-amber-300">Fitur unggah dan unduh berkas belum tersedia.</p>}
    {error && <p role="alert" className="text-xs text-rose-700 dark:text-rose-300">{error}</p>}
    {notice && <p role="status" className="text-xs text-emerald-700 dark:text-emerald-300">{notice} Jika status belum berubah, muat ulang detail pendaftar.</p>}
  </section>;
}

