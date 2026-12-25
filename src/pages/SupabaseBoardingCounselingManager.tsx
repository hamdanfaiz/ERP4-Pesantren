import React, { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { Check, LockKeyhole, Plus, RotateCcw, UsersRound, X } from "lucide-react";
import { ERPEmptyState, ERPErrorState, ERPLoadingState, ERPNotice } from "../components/ERPDesignSystem";
import { useAuth } from "../contexts/AuthContext";
import { isRolePermissionAllowed } from "../rbac";
import { toERPUserMessage } from "../utils/userMessages";
import {
  BoardingCounselingHttpError,
  createSupabaseBoardingCounseling,
  listSupabaseBoardingCounselorCandidates,
  listSupabaseBoardingCounseling,
  listSupabaseBoardingCounselingStudents,
  setSupabaseBoardingCaseCounselors,
  type BoardingCounselingSnapshot,
} from "../services/boardingCounselingApi";

const TOPICS = [
  ["academic", "Akademik"], ["adaptation", "Adaptasi"], ["social", "Relasi sosial"],
  ["behavior", "Perilaku"], ["family", "Keluarga"], ["wellbeing", "Kesejahteraan"], ["other", "Lainnya"],
] as const;
const today = () => new Date().toISOString().slice(0, 10);
const dateLabel = (value: string) => {
  const date = new Date(`${value}T00:00:00`);
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat("id-ID", { dateStyle: "medium" }).format(date);
};

const fieldClass = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100";

export function SupabaseBoardingCounselingManager() {
  const { role, user } = useAuth();
  const [snapshot, setSnapshot] = useState<BoardingCounselingSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [counselorCandidates, setCounselorCandidates] = useState<Array<{ userId: string; name: string }>>([]);
  const [selectedCounselorIds, setSelectedCounselorIds] = useState<string[]>([]);
  const [candidateLoading, setCandidateLoading] = useState(false);
  const [candidateError, setCandidateError] = useState("");
  const [assignmentContext, setAssignmentContext] = useState<{ sessionId: string; studentId: string } | null>(null);
  const [assignmentSaving, setAssignmentSaving] = useState(false);
  const requestId = useRef<string | null>(null);
  const [form, setForm] = useState({ studentId: "", sessionOn: today(), topicCode: "academic", caseVisibility: "restricted" as "restricted" | "assigned_counselors", note: "", followUpOn: "" });
  const canReadStudentIdentifiers = isRolePermissionAllowed(role, "boarding.field.counseling-student-identifiers", user?.modulePermissions);
  const canReadNotes = isRolePermissionAllowed(role, "boarding.field.counseling-notes", user?.modulePermissions);
  const canRecord = isRolePermissionAllowed(role, "boarding.action.record-counseling", user?.modulePermissions)
    && canReadStudentIdentifiers && canReadNotes;
  const canManageCounselorAssignments = isRolePermissionAllowed(role,
    "boarding.action.manage-counseling-assignees", user?.modulePermissions) && canReadStudentIdentifiers && canReadNotes;
  const noteByteLength = new TextEncoder().encode(form.note.trim()).length;

  useEffect(() => {
    const target = assignmentContext || (showForm && role === "Ustadz" && form.caseVisibility === "assigned_counselors"
      ? { sessionId: "", studentId: form.studentId } : null);
    if (!target?.studentId) {
      setCounselorCandidates([]); setCandidateError(""); setCandidateLoading(false);
      return;
    }
    let active = true;
    setCandidateLoading(true); setCandidateError("");
    void listSupabaseBoardingCounselorCandidates(target.studentId, target.sessionId || undefined)
      .then((result) => { if (active) setCounselorCandidates(result.counselors); })
      .catch((cause) => { if (active) { setCounselorCandidates([]); setCandidateError(toERPUserMessage(cause, "Daftar konselor belum dapat dimuat.")); } })
      .finally(() => { if (active) setCandidateLoading(false); });
    return () => { active = false; };
  }, [assignmentContext, form.caseVisibility, form.studentId, role, showForm]);

  const refresh = useCallback(async () => {
    setError("");
    try {
      const data = await listSupabaseBoardingCounseling();
      const studentData = canRecord ? await listSupabaseBoardingCounselingStudents() : { students: [] };
      const nextSnapshot = { ...data, students: studentData.students };
      setSnapshot(nextSnapshot);
      setForm((current) => ({ ...current,
        studentId: nextSnapshot.students.some((student) => student.id === current.studentId)
          ? current.studentId : nextSnapshot.students[0]?.id || "" }));
    } catch (cause) {
      setSnapshot(null);
      setError(toERPUserMessage(cause, "Data konseling belum dapat dimuat."));
    } finally { setLoading(false); }
  }, [canRecord]);

  useEffect(() => {
    void refresh();
    return () => { requestId.current = null; };
  }, [refresh]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true); setError(""); setNotice("");
    try {
      requestId.current ||= crypto.randomUUID();
      const result = await createSupabaseBoardingCounseling({
        clientRequestId: requestId.current,
        studentId: form.studentId,
        sessionOn: form.sessionOn,
        topicCode: form.topicCode,
        caseVisibility: form.caseVisibility,
        counselorUserIds: form.caseVisibility === "assigned_counselors" ? selectedCounselorIds : [],
        note: form.note,
        followUpOn: form.followUpOn || null,
      });
      requestId.current = null;
      setForm((current) => ({ ...current, sessionOn: today(), topicCode: "academic", caseVisibility: "restricted", note: "", followUpOn: "" }));
      setSelectedCounselorIds([]); setCounselorCandidates([]); setAssignmentContext(null);
      setShowForm(false);
      setNotice(result.alreadyApplied ? "Catatan sesi sudah pernah tersimpan." : "Catatan sesi berhasil disimpan.");
      await refresh();
    } catch (cause) {
      if (cause instanceof BoardingCounselingHttpError && cause.status < 500) requestId.current = null;
      setError(toERPUserMessage(cause, "Catatan sesi belum dapat disimpan."));
    } finally { setSaving(false); }
  };

  const saveCounselorAssignments = async () => {
    if (!assignmentContext) return;
    setAssignmentSaving(true); setError(""); setNotice("");
    try {
      await setSupabaseBoardingCaseCounselors(assignmentContext.sessionId, selectedCounselorIds, crypto.randomUUID());
      setAssignmentContext(null); setSelectedCounselorIds([]); setCounselorCandidates([]);
      setNotice("Daftar konselor kasus berhasil diperbarui.");
      await refresh();
    } catch (cause) {
      setError(toERPUserMessage(cause, "Daftar konselor kasus belum dapat diperbarui."));
    } finally { setAssignmentSaving(false); }
  };

  const toggleCounselor = (userId: string) => setSelectedCounselorIds((current) =>
    current.includes(userId) ? current.filter((id) => id !== userId) : [...current, userId]);

  const counselorPicker = (label: string) => <fieldset className="space-y-2 rounded-lg border border-slate-200 p-3 dark:border-white/10">
    <legend className="px-1 text-sm font-semibold">{label}</legend>
    <p className="text-xs text-slate-500 dark:text-slate-400">Pilih konselor secara khusus untuk kasus ini. Penempatan Asrama tidak memberi atau membatasi akses ke catatan.</p>
    {candidateLoading ? <p className="text-sm text-slate-500">Memuat konselor…</p>
      : candidateError ? <p role="alert" className="text-sm text-rose-700 dark:text-rose-300">{candidateError}</p>
      : counselorCandidates.length ? <div className="grid gap-2 sm:grid-cols-2">{counselorCandidates.map((counselor) => <label key={counselor.userId}
        className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-white/10">
        <input type="checkbox" checked={selectedCounselorIds.includes(counselor.userId)} onChange={() => toggleCounselor(counselor.userId)} />
        <span>{counselor.name}</span>
      </label>)}</div> : <p className="text-sm text-slate-500">Belum ada konselor lain yang memenuhi syarat untuk kasus ini.</p>}
    {!assignmentContext && !candidateLoading && !candidateError && selectedCounselorIds.length === 0 && <p className="text-xs font-medium text-amber-700 dark:text-amber-300">Pilih setidaknya satu konselor atau ubah cakupan menjadi Terbatas.</p>}
    {assignmentContext && !candidateLoading && !candidateError && selectedCounselorIds.length === 0 && <p className="text-xs text-slate-500">Daftar kosong akan mencabut akses semua konselor tambahan.</p>}
  </fieldset>;

  if (loading) return <ERPLoadingState label="Memuat catatan konseling…" />;
  if (error && !snapshot) return <ERPErrorState title="Catatan konseling belum dapat dibuka" description={error}
    action={<button type="button" onClick={() => { setLoading(true); void refresh(); }} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold">Coba lagi</button>} />;

  return <section className="space-y-5">
    <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <div className="flex items-center gap-2 text-sm font-semibold text-emerald-700 dark:text-emerald-300"><LockKeyhole className="h-4 w-4" />Asrama · Konseling</div>
        <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">Catatan Konseling</h1>
        <p className="mt-1 max-w-2xl text-sm text-slate-600 dark:text-slate-300">Catatan terbatas untuk petugas yang diberi hak akses. Isi catatan dienkripsi sebelum disimpan.</p>
      </div>
      <div className="flex gap-2">
        <button type="button" onClick={() => { setLoading(true); void refresh(); }} disabled={loading}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-white/15 dark:bg-slate-900 dark:text-slate-300"><RotateCcw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />Muat ulang</button>
        {canRecord && <button type="button" onClick={() => { setNotice(""); setError(""); setSelectedCounselorIds([]); setAssignmentContext(null); setForm((current) => ({ ...current, caseVisibility: "restricted", note: "", followUpOn: "" })); requestId.current = crypto.randomUUID(); setShowForm(true); }}
          disabled={!snapshot?.students.length} className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50"><Plus className="h-4 w-4" />Catat sesi</button>}
      </div>
    </header>

    <ERPNotice tone="warning" title="Akses terbatas">
      Catatan konseling bersifat rahasia. Isi catatan hanya dimuat saat halaman dibuka dan tidak tersedia secara luring. Ikuti kebijakan kerahasiaan dan penyimpanan data lembaga.
    </ERPNotice>
    {notice && <ERPNotice tone="success">{notice}</ERPNotice>}
    {error && <ERPNotice tone="error">{error}</ERPNotice>}

    {showForm && <form onSubmit={submit} autoComplete="off" className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-slate-900">
      <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">Catat sesi baru</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="space-y-1.5 text-sm font-medium">Santri
          <select required value={form.studentId} onChange={(event) => { setSelectedCounselorIds([]); setForm((current) => ({ ...current, studentId: event.target.value })); }} className={fieldClass}>
            <option value="">Pilih santri</option>{snapshot?.students.map((student) => <option key={student.id} value={student.id}>{student.name}</option>)}
          </select>
        </label>
        <label className="space-y-1.5 text-sm font-medium">Tanggal sesi
          <input required type="date" value={form.sessionOn} onChange={(event) => setForm((current) => ({ ...current, sessionOn: event.target.value }))} className={fieldClass} />
        </label>
        <label className="space-y-1.5 text-sm font-medium">Topik
          <select value={form.topicCode} onChange={(event) => setForm((current) => ({ ...current, topicCode: event.target.value }))} className={fieldClass}>
            {TOPICS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <label className="space-y-1.5 text-sm font-medium">Cakupan akses catatan
          <select value={form.caseVisibility} onChange={(event) => { setSelectedCounselorIds([]); setForm((current) => ({ ...current,
            caseVisibility: event.target.value as "restricted" | "assigned_counselors",
          })); }} disabled={role !== "Ustadz"} className={fieldClass}>
            <option value="restricted">Terbatas · konselor pencatat, Admin, dan SuperAdmin</option>
            {canManageCounselorAssignments && <option value="assigned_counselors">Konselor pencatat, konselor pilihan, Admin, dan SuperAdmin</option>}
          </select>
          <span className="block text-xs font-normal text-slate-500">
            {role === "Ustadz"
              ? "Konselor pencatat memilih konselor lain satu per satu untuk kasus ini. Penempatan Asrama tidak memberi akses otomatis. Akses Santri dan Wali tidak dibuka melalui pilihan ini."
              : "Catatan yang dibuat Admin atau SuperAdmin tetap terbatas pada pencatat, Admin, dan SuperAdmin."}
          </span>
        </label>
        <label className="space-y-1.5 text-sm font-medium">Tindak lanjut (opsional)
          <input type="date" min={form.sessionOn} value={form.followUpOn} onChange={(event) => setForm((current) => ({ ...current, followUpOn: event.target.value }))} className={fieldClass} />
        </label>
      </div>
      {role === "Ustadz" && form.caseVisibility === "assigned_counselors" && counselorPicker("Pilih konselor untuk kasus ini")}
      <label className="block space-y-1.5 text-sm font-medium">Catatan rahasia
        <textarea required maxLength={5000} rows={5} value={form.note} onChange={(event) => setForm((current) => ({ ...current, note: event.target.value }))}
          className={fieldClass} placeholder="Hindari memasukkan informasi yang tidak diperlukan." />
        <span className={`block text-xs font-normal ${noteByteLength > 5000 ? "text-red-700 dark:text-red-300" : "text-slate-500"}`}>
          {noteByteLength.toLocaleString("id-ID")} / 5.000 byte UTF-8. Catatan ini tidak masuk antrean luring.
        </span>
      </label>
      <div className="flex justify-end gap-2">
        <button type="button" onClick={() => { setShowForm(false); setSelectedCounselorIds([]); setForm((current) => ({ ...current, caseVisibility: "restricted", note: "", followUpOn: "" })); requestId.current = null; }} disabled={saving} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold">Batal</button>
        <button type="submit" disabled={saving || !form.studentId || !form.note.trim() || noteByteLength > 5000
          || candidateLoading || Boolean(candidateError) || (form.caseVisibility === "assigned_counselors" && selectedCounselorIds.length === 0)} className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{saving ? "Menyimpan…" : "Simpan catatan"}</button>
      </div>
    </form>}

    {!snapshot?.sessions.length ? <ERPEmptyState title="Belum ada sesi konseling" description="Catatan sesi yang diizinkan akan tampil di sini." />
      : <div className="space-y-3">{snapshot.sessions.map((session) => <article key={session.id} className="rounded-xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-slate-900">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div><h2 className="font-semibold text-slate-900 dark:text-slate-100">{session.studentName}</h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{dateLabel(session.sessionOn)} · {TOPICS.find(([value]) => value === session.topicCode)?.[1] || "Lainnya"}</p></div>
        <div className="text-xs text-slate-500">Petugas: {session.counselorName}
          {session.caseVisibility === "assigned_counselors" && <p className="mt-1">Konselor terpilih: {session.assignedCounselors.map((item) => item.name).join(", ") || "tidak ada konselor aktif"}</p>}
        </div>
        </div>
        <details className="mt-3 rounded-lg border border-slate-200 px-3 py-2 dark:border-white/10">
          <summary className="cursor-pointer text-sm font-semibold text-slate-700 dark:text-slate-200">
            Lihat catatan · {session.caseVisibility === "assigned_counselors" ? "konselor terkait" : "terbatas"}
          </summary>
          <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6 text-slate-700 dark:text-slate-300">{session.note}</p>
          {session.followUpOn && <p className="mt-3 text-xs font-medium text-slate-500">Tindak lanjut: {dateLabel(session.followUpOn)}</p>}
        </details>
        {canManageCounselorAssignments && session.counselorUserId === user?.uid && <div className="mt-3">
          {assignmentContext?.sessionId === session.id ? <div className="space-y-3">
            {counselorPicker("Konselor yang dapat membaca kasus ini")}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => { setAssignmentContext(null); setSelectedCounselorIds([]); }} disabled={assignmentSaving}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold"><X className="h-4 w-4" />Batal</button>
              <button type="button" onClick={() => void saveCounselorAssignments()} disabled={assignmentSaving || candidateLoading || Boolean(candidateError)}
                className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50"><Check className="h-4 w-4" />{assignmentSaving ? "Menyimpan…" : "Simpan pilihan"}</button>
            </div>
          </div> : <button type="button" onClick={() => { setShowForm(false); requestId.current = null; setSelectedCounselorIds(session.assignedCounselors.map((item) => item.userId)); setAssignmentContext({ sessionId: session.id, studentId: session.studentId }); }}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:text-slate-200 dark:hover:bg-white/5"><UsersRound className="h-4 w-4" />Atur konselor kasus</button>}
        </div>}
      </article>)}</div>}
  </section>;
}
