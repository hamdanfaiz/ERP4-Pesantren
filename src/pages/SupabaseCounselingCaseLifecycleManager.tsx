import React, { useCallback, useEffect, useState } from "react";
import { Activity, ArrowRight, ClipboardList, LoaderCircle, Plus, RefreshCw, ShieldCheck } from "lucide-react";
import { useAuth } from "../contexts/AuthContext";
import { isRolePermissionAllowed } from "../rbac";
import {
  CounselingCaseStatus, CounselingCaseStatusItem, CounselingCaseStatusReason, CounselingCaseStatusTarget, CounselingReferral,
  CounselingReferralAction, CounselingReferralArea, CounselingReferralCounselor, CounselingReferralReason,
  CounselingReferralStudent, createCounselingReferral, listCounselingCaseStatuses,
  listCounselingReferralCounselors, listCounselingReferralStudents, listCounselingReferrals,
  setCounselingCaseStatus, transitionCounselingReferral,
} from "../services/counselingCasesApi";

const inputClass = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 dark:border-white/15 dark:bg-slate-950 dark:text-white";
const buttonClass = "inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 px-3.5 py-2 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50";
const secondaryClass = "inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/15 dark:text-slate-200 dark:hover:bg-white/5";
const AREA_LABEL: Record<CounselingReferralArea, string> = { personal: "Pribadi", social: "Sosial", learning: "Belajar", career: "Karier", health: "Dukungan kesehatan" };
const REASON_LABEL: Record<CounselingReferralReason, string> = {
  academic_progress: "Perkembangan belajar", attendance: "Kehadiran", peer_relationship: "Relasi teman sebaya",
  adaptation: "Adaptasi", family_transition: "Transisi keluarga", health_support: "Dukungan kesehatan",
  career_planning: "Perencanaan karier", other: "Lainnya",
};
const STATUS_LABEL: Record<CounselingCaseStatus, string> = { needs_review: "Perlu ditinjau", open: "Terbuka", in_progress: "Berjalan", monitoring: "Pemantauan", closed: "Ditutup", referred: "Dirujuk" };
const REFERRAL_STATUS_LABEL: Record<string, string> = {
  submitted: "Diajukan", assigned: "Ditugaskan", accepted: "Diterima konselor", declined: "Ditolak",
  in_progress: "Berjalan", monitoring: "Pemantauan", referred_external: "Rujukan eksternal", closed: "Ditutup",
};
const PROVIDER_LABEL: Record<string, string> = {
  psychologist: "Psikolog", psychiatrist: "Psikiater", doctor: "Dokter", child_protection: "Perlindungan anak",
  education: "Layanan pendidikan", other: "Layanan lain",
};
const STATUS_REASONS: Record<CounselingCaseStatusTarget, CounselingCaseStatusReason> = {
  open: "case_opened", in_progress: "follow_up_needed", monitoring: "progress_review", closed: "goal_met", referred: "external_referral",
};

function requestId() { return crypto.randomUUID(); }
function localDate(value: string) {
  if (!value) return "—";
  const parsed = new Date(`${value}T00:00:00`);
  return Number.isFinite(parsed.getTime()) ? parsed.toLocaleDateString("id-ID", { dateStyle: "medium" }) : "—";
}
function caseTransitions(status: CounselingCaseStatus): CounselingCaseStatusTarget[] {
  const transitions: Record<CounselingCaseStatus, CounselingCaseStatusTarget[]> = {
    needs_review: ["open", "in_progress", "closed"], open: ["in_progress", "closed"], in_progress: ["monitoring", "closed", "referred"],
    monitoring: ["in_progress", "closed", "referred"], referred: ["monitoring", "closed"], closed: [],
  };
  return transitions[status] || [];
}

export function SupabaseCounselingCaseLifecycleManager() {
  const { role, user } = useAuth();
  const canReadCases = isRolePermissionAllowed(role, "boarding.action.read-counseling-case-status", user?.modulePermissions)
    && isRolePermissionAllowed(role, "boarding.field.counseling-case-status", user?.modulePermissions)
    && isRolePermissionAllowed(role, "boarding.field.counseling-student-identifiers", user?.modulePermissions);
  const canManageCases = canReadCases && isRolePermissionAllowed(role, "boarding.action.manage-counseling-case-status", user?.modulePermissions);
  const canReadReferrals = isRolePermissionAllowed(role, "boarding.action.read-counseling-referrals", user?.modulePermissions)
    && isRolePermissionAllowed(role, "boarding.field.counseling-referral-identifiers", user?.modulePermissions);
  const canSubmitReferral = isRolePermissionAllowed(role, "boarding.action.submit-counseling-referral", user?.modulePermissions)
    && isRolePermissionAllowed(role, "boarding.field.counseling-referral-student-identifiers", user?.modulePermissions);
  const canManageReferral = canReadReferrals && isRolePermissionAllowed(role, "boarding.action.manage-counseling-referrals", user?.modulePermissions);
  const canAssignReferral = canManageReferral && isRolePermissionAllowed(role, "boarding.action.assign-counseling-referrals", user?.modulePermissions);
  const canReadExternalProvider = isRolePermissionAllowed(role, "boarding.field.counseling-referral-external-provider", user?.modulePermissions);
  const [cases, setCases] = useState<CounselingCaseStatusItem[]>([]);
  const [referrals, setReferrals] = useState<CounselingReferral[]>([]);
  const [students, setStudents] = useState<CounselingReferralStudent[]>([]);
  const [counselors, setCounselors] = useState<Record<string, CounselingReferralCounselor[]>>({});
  const [selectedCounselors, setSelectedCounselors] = useState<Record<string, string>>({});
  const [form, setForm] = useState({ studentId: "", serviceArea: "learning" as CounselingReferralArea, reasonCode: "academic_progress" as CounselingReferralReason, priority: "routine" as "routine" | "soon" });
  const [externalDraft, setExternalDraft] = useState<Record<string, { providerType: string; providerName: string; followUpOn: string }>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const reload = useCallback(async () => {
    setError(""); setLoading(true);
    try {
      const [caseData, referralData, studentData] = await Promise.all([
        canReadCases ? listCounselingCaseStatuses() : Promise.resolve({ cases: [] as CounselingCaseStatusItem[] }),
        canReadReferrals ? listCounselingReferrals() : Promise.resolve({ referrals: [] as CounselingReferral[] }),
        canSubmitReferral ? listCounselingReferralStudents() : Promise.resolve({ students: [] as CounselingReferralStudent[] }),
      ]);
      setCases(caseData.cases); setReferrals(referralData.referrals); setStudents(studentData.students);
      setForm((current) => ({ ...current, studentId: current.studentId || studentData.students[0]?.id || "" }));
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Data pendampingan belum dapat dimuat."); }
    finally { setLoading(false); }
  }, [canReadCases, canReadReferrals, canSubmitReferral]);

  useEffect(() => { void reload(); }, [reload, role, user?.uid]);

  async function submitReferral(event: React.FormEvent) {
    event.preventDefault(); setSaving(true); setError(""); setNotice("");
    try {
      await createCounselingReferral({ ...form, clientRequestId: requestId() });
      setNotice("Rujukan terstruktur sudah dikirim ke antrean konseling.");
      await reload();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Rujukan belum dapat dikirim."); }
    finally { setSaving(false); }
  }

  async function saveCaseStatus(item: CounselingCaseStatusItem, status: CounselingCaseStatusTarget) {
    setSaving(true); setError(""); setNotice("");
    try {
      await setCounselingCaseStatus(item.sessionId, { status, reasonCode: STATUS_REASONS[status], clientRequestId: requestId() });
      setNotice(`Status kasus ${item.studentName} diperbarui menjadi ${STATUS_LABEL[status]}.`);
      await reload();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Status kasus belum dapat disimpan."); }
    finally { setSaving(false); }
  }

  async function loadCounselors(referral: CounselingReferral) {
    setError("");
    try {
      const data = await listCounselingReferralCounselors(referral.studentId);
      setCounselors((current) => ({ ...current, [referral.id]: data.counselors }));
      setSelectedCounselors((current) => ({ ...current, [referral.id]: current[referral.id] || data.counselors[0]?.userId || "" }));
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Daftar konselor belum dapat dimuat."); }
  }

  async function transition(referral: CounselingReferral, action: CounselingReferralAction) {
    const external = externalDraft[referral.id] || { providerType: "psychologist", providerName: "", followUpOn: "" };
    setSaving(true); setError(""); setNotice("");
    try {
      await transitionCounselingReferral(referral.id, {
        action, clientRequestId: requestId(),
        ...(action === "assign" ? { assignedCounselorUserId: selectedCounselors[referral.id] || "" } : {}),
        ...(action === "refer_external" ? { externalProviderType: external.providerType, externalProviderName: external.providerName, externalFollowUpOn: external.followUpOn || undefined } : {}),
      });
      setNotice(`Rujukan ${referral.studentName} diperbarui: ${REFERRAL_STATUS_LABEL[action === "start" ? "in_progress" : action === "refer_external" ? "referred_external" : action === "monitor" ? "monitoring" : action === "assign" ? "assigned" : action === "accept" ? "accepted" : action === "decline" ? "declined" : "closed"]}.`);
      await reload();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Perubahan rujukan belum dapat disimpan."); }
    finally { setSaving(false); }
  }

  return <section className="space-y-5" aria-busy={loading || saving}>
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div><div className="flex items-center gap-2 text-sm font-medium text-emerald-600"><Activity className="h-4 w-4" /> Pemantauan layanan</div>
        <h2 className="mt-1 text-xl font-semibold text-slate-900 dark:text-white">Status kasus dan rujukan</h2>
        <p className="mt-1 max-w-3xl text-sm text-slate-500">Status operasional dan alasan rujukan tersimpan sebagai pilihan terstruktur. Catatan konseling rahasia tetap berada pada ruang kasus dengan akses yang ditugaskan.</p></div>
      <button type="button" onClick={() => void reload()} disabled={loading || saving} className={secondaryClass}><RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /> Muat ulang</button>
    </header>
    {error && <div role="alert" className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm text-rose-800 dark:border-rose-400/25 dark:bg-rose-400/10 dark:text-rose-100">{error}</div>}
    {notice && <div role="status" className="rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-100">{notice}</div>}

    {canSubmitReferral && <form onSubmit={submitReferral} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-slate-900">
      <div className="mb-1 flex items-center gap-2"><Plus className="h-5 w-5 text-emerald-600" /><h3 className="font-semibold text-slate-900 dark:text-white">Ajukan rujukan terstruktur</h3></div>
      <p className="mb-4 text-sm text-slate-500">Form ini tidak menerima uraian kasus. Konselor meninjau detail melalui ruang kasus setelah penugasan yang sesuai.</p>
      {students.length === 0 ? <p className="text-sm text-slate-500">Tidak ada santri pada cakupan akun ini.</p> : <>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Field label="Santri"><select required value={form.studentId} onChange={(event) => setForm((current) => ({ ...current, studentId: event.target.value }))} className={inputClass}><option value="">Pilih santri</option>{students.map((student) => <option key={student.id} value={student.id}>{student.name}</option>)}</select></Field>
          <Field label="Bidang layanan"><select value={form.serviceArea} onChange={(event) => setForm((current) => ({ ...current, serviceArea: event.target.value as CounselingReferralArea }))} className={inputClass}>{Object.entries(AREA_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></Field>
          <Field label="Alasan rujukan"><select value={form.reasonCode} onChange={(event) => setForm((current) => ({ ...current, reasonCode: event.target.value as CounselingReferralReason }))} className={inputClass}>{Object.entries(REASON_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></Field>
          <Field label="Prioritas"><select value={form.priority} onChange={(event) => setForm((current) => ({ ...current, priority: event.target.value as "routine" | "soon" }))} className={inputClass}><option value="routine">Rutin</option><option value="soon">Perlu segera</option></select></Field>
        </div>
        <button type="submit" disabled={saving || !form.studentId} className={`${buttonClass} mt-4`}><Plus className="h-4 w-4" /> Kirim rujukan</button>
      </>}
    </form>}

    {canReadCases && <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-slate-900">
      <div className="mb-4 flex items-center gap-2"><ShieldCheck className="h-5 w-5 text-emerald-600" /><h3 className="font-semibold text-slate-900 dark:text-white">Status kasus berjalan</h3></div>
      {loading ? <Loading /> : cases.length === 0 ? <Empty text="Belum ada status kasus dalam cakupan akun ini." /> : <div className="space-y-3">{cases.map((item) => <article key={item.sessionId} className="rounded-xl border border-slate-200 p-4 dark:border-white/10">
        <div className="flex flex-wrap items-center justify-between gap-3"><div><h4 className="font-semibold text-slate-900 dark:text-white">{item.studentName}</h4><p className="mt-1 text-sm text-slate-500">Sesi {localDate(item.sessionOn)} · ID kasus {item.sessionId.slice(0, 8)}</p></div><Badge label={STATUS_LABEL[item.status] || item.status} tone={item.status} /></div>
        {canManageCases && <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3 dark:border-white/5"><span className="text-xs font-medium text-slate-500">Perbarui status</span>{caseTransitions(item.status).map((status) => <button key={status} type="button" disabled={saving} onClick={() => void saveCaseStatus(item, status)} className={secondaryClass}>{STATUS_LABEL[status]} <ArrowRight className="h-3.5 w-3.5" /></button>)}</div>}
      </article>)}</div>}
    </section>}

    {canReadReferrals && <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-slate-900">
      <div className="mb-4 flex items-center gap-2"><ClipboardList className="h-5 w-5 text-emerald-600" /><h3 className="font-semibold text-slate-900 dark:text-white">Antrean rujukan</h3></div>
      {loading ? <Loading /> : referrals.length === 0 ? <Empty text="Belum ada rujukan pada cakupan akun ini." /> : <div className="space-y-3">{referrals.map((referral) => <ReferralCard key={referral.id} referral={referral} role={role} actorUserId={user?.uid || ""} canAssign={canAssignReferral} canManage={canManageReferral}
        canReadExternalProvider={canReadExternalProvider} counselors={counselors[referral.id] || []} selectedCounselorId={selectedCounselors[referral.id] || ""} externalDraft={externalDraft[referral.id] || { providerType: "psychologist", providerName: "", followUpOn: "" }}
        saving={saving} onLoadCounselors={() => void loadCounselors(referral)} onChooseCounselor={(value) => setSelectedCounselors((current) => ({ ...current, [referral.id]: value }))}
        onExternalDraft={(value) => setExternalDraft((current) => ({ ...current, [referral.id]: value }))} onTransition={(action) => void transition(referral, action)} />)}</div>}
    </section>}
    {!canReadCases && !canReadReferrals && <Empty text="Tidak ada bagian status kasus atau rujukan yang diizinkan untuk akun ini." />}
  </section>;
}

function ReferralCard({ referral, role, actorUserId, canAssign, canManage, canReadExternalProvider, counselors, selectedCounselorId, externalDraft, saving,
  onLoadCounselors, onChooseCounselor, onExternalDraft, onTransition,
}: { referral: CounselingReferral; role: string; actorUserId: string; canAssign: boolean; canManage: boolean; canReadExternalProvider: boolean; counselors: CounselingReferralCounselor[];
  selectedCounselorId: string; externalDraft: { providerType: string; providerName: string; followUpOn: string }; saving: boolean;
  onLoadCounselors: () => void; onChooseCounselor: (value: string) => void;
  onExternalDraft: (value: { providerType: string; providerName: string; followUpOn: string }) => void; onTransition: (action: CounselingReferralAction) => void;
}) {
  const [showExternalForm, setShowExternalForm] = useState(false);
  const adminish = role === "Admin" || role === "SuperAdmin";
  const isAssignedCounselor = referral.assignedCounselorUserId !== "" && referral.assignedCounselorUserId === actorUserId;
  const canRespond = canManage && (adminish || isAssignedCounselor);
  return <article className="rounded-xl border border-slate-200 p-4 dark:border-white/10">
    <div className="flex flex-wrap items-start justify-between gap-3"><div><h4 className="font-semibold text-slate-900 dark:text-white">{referral.studentName}</h4>
      <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{AREA_LABEL[referral.serviceArea]} · {REASON_LABEL[referral.reasonCode]} · Prioritas {referral.priority === "soon" ? "perlu segera" : "rutin"}</p>
      <p className="mt-1 text-xs text-slate-500">Pemohon: {referral.requesterName}{referral.assignedCounselorName ? ` · Konselor: ${referral.assignedCounselorName}` : " · Belum ditugaskan"}</p>
      {referral.status === "referred_external" && canReadExternalProvider && <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">{PROVIDER_LABEL[referral.externalProviderType] || "Layanan eksternal"}{referral.externalProviderName ? ` · ${referral.externalProviderName}` : ""}{referral.externalFollowUpOn ? ` · Tindak lanjut ${localDate(referral.externalFollowUpOn)}` : ""}</p>}
    </div><Badge label={REFERRAL_STATUS_LABEL[referral.status] || referral.status} tone={referral.status} /></div>
    {canAssign && ["submitted", "assigned"].includes(referral.status) && <div className="mt-4 flex flex-wrap items-end gap-2 border-t border-slate-100 pt-3 dark:border-white/5">
      {counselors.length === 0 ? <button type="button" onClick={onLoadCounselors} className={secondaryClass}>Muat konselor yang dapat mengakses santri</button> : <Field label="Konselor yang ditugaskan"><select value={selectedCounselorId} onChange={(event) => onChooseCounselor(event.target.value)} className={`${inputClass} min-w-64`}><option value="">Pilih konselor</option>{counselors.map((counselor) => <option key={counselor.userId} value={counselor.userId}>{counselor.name}</option>)}</select></Field>}
      <button type="button" disabled={saving || !selectedCounselorId} onClick={() => onTransition("assign")} className={buttonClass}>Tugaskan</button>
    </div>}
    {canManage && adminish && referral.status === "submitted" && <div className="mt-3"><button type="button" disabled={saving} onClick={() => onTransition("decline")} className={secondaryClass}>Tolak rujukan</button></div>}
    {canRespond && referral.status === "assigned" && <div className="mt-3 flex flex-wrap gap-2"><button type="button" disabled={saving} onClick={() => onTransition("accept")} className={buttonClass}>Terima</button><button type="button" disabled={saving} onClick={() => onTransition("decline")} className={secondaryClass}>Tolak</button></div>}
    {canRespond && referral.status === "accepted" && <div className="mt-3 flex flex-wrap gap-2"><button type="button" disabled={saving} onClick={() => onTransition("start")} className={buttonClass}>Mulai tindak lanjut</button><button type="button" disabled={saving} onClick={() => onTransition("close")} className={secondaryClass}>Tutup rujukan</button></div>}
    {canRespond && ["in_progress", "monitoring"].includes(referral.status) && <div className="mt-3 flex flex-wrap gap-2"><button type="button" disabled={saving} onClick={() => onTransition("monitor")} className={secondaryClass}>Catat pemantauan</button><button type="button" disabled={saving} onClick={() => setShowExternalForm((value) => !value)} className={secondaryClass}>Rujuk ke layanan luar</button><button type="button" disabled={saving} onClick={() => onTransition("close")} className={secondaryClass}>Tutup rujukan</button></div>}
    {canRespond && referral.status === "referred_external" && <div className="mt-3 flex flex-wrap gap-2"><button type="button" disabled={saving} onClick={() => onTransition("monitor")} className={secondaryClass}>Catat pemantauan</button><button type="button" disabled={saving} onClick={() => onTransition("close")} className={secondaryClass}>Tutup rujukan</button></div>}
    {canManage && referral.status === "assigned" && (adminish || isAssignedCounselor) && <div className="mt-3"><button type="button" disabled={saving} onClick={() => onTransition("decline")} className={secondaryClass}>Tolak penugasan</button></div>}
    {showExternalForm && <div className="mt-4 rounded-xl border border-sky-200 bg-sky-50 p-4 dark:border-sky-400/20 dark:bg-sky-400/5">
      <p className="mb-3 text-sm text-sky-950 dark:text-sky-100">Nama penyedia dienkripsi sebelum disimpan. Jangan tulis isi kasus pada kolom ini.</p>
      <div className="grid gap-3 sm:grid-cols-3"><Field label="Jenis layanan"><select value={externalDraft.providerType} onChange={(event) => onExternalDraft({ ...externalDraft, providerType: event.target.value })} className={inputClass}>{Object.entries(PROVIDER_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></Field>
        <Field label="Nama penyedia"><input maxLength={200} required value={externalDraft.providerName} onChange={(event) => onExternalDraft({ ...externalDraft, providerName: event.target.value })} className={inputClass} /></Field>
        <Field label="Tanggal tindak lanjut"><input type="date" value={externalDraft.followUpOn} onChange={(event) => onExternalDraft({ ...externalDraft, followUpOn: event.target.value })} className={inputClass} /></Field></div>
      <div className="mt-3 flex gap-2"><button type="button" disabled={saving || !externalDraft.providerName.trim()} onClick={() => { setShowExternalForm(false); onTransition("refer_external"); }} className={buttonClass}>Simpan rujukan luar</button><button type="button" onClick={() => setShowExternalForm(false)} className={secondaryClass}>Batal</button></div>
    </div>}
  </article>;
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block space-y-1.5 text-sm font-medium text-slate-700 dark:text-slate-200"><span>{label}</span>{children}</label>;
}
function Badge({ label, tone }: { label: string; tone: string }) {
  const style = ["closed", "declined"].includes(tone) ? "bg-slate-100 text-slate-700 dark:bg-white/10 dark:text-slate-300"
    : ["monitoring", "referred", "referred_external"].includes(tone) ? "bg-sky-50 text-sky-700 dark:bg-sky-400/10 dark:text-sky-200"
      : ["soon", "needs_review"].includes(tone) ? "bg-amber-50 text-amber-800 dark:bg-amber-400/10 dark:text-amber-200" : "bg-emerald-50 text-emerald-700 dark:bg-emerald-400/10 dark:text-emerald-200";
  return <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${style}`}>{label}</span>;
}
function Loading() { return <div className="flex items-center justify-center gap-2 py-8 text-sm text-slate-500"><LoaderCircle className="h-4 w-4 animate-spin" /> Memuat data…</div>; }
function Empty({ text }: { text: string }) { return <p className="rounded-xl border border-dashed border-slate-300 px-4 py-8 text-center text-sm text-slate-500 dark:border-white/15">{text}</p>; }
