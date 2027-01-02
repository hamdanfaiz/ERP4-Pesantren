import React, { useEffect, useMemo, useState } from "react";
import { CalendarClock, CalendarDays, LoaderCircle, Plus, RefreshCw } from "lucide-react";
import { useAuth } from "../contexts/AuthContext";
import { isRolePermissionAllowed } from "../rbac";
import {
  CounselingAppointment, CounselingAppointmentArea, CounselingAppointmentCounselor, CounselingAppointmentStudent,
  createCounselingAppointmentRequest, decideCounselingAppointmentRequest, listCounselingAppointmentCounselors,
  listCounselingAppointmentRequests, listCounselingAppointmentStudents,
} from "../services/counselingAppointmentsApi";

const AREA_LABEL: Record<CounselingAppointmentArea, string> = {
  personal: "Pribadi", social: "Sosial", learning: "Belajar", career: "Karier",
};
const inputClass = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 dark:border-white/15 dark:bg-slate-950 dark:text-white";
const buttonClass = "inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50";
const secondaryClass = "inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-white/15 dark:text-slate-200 dark:hover:bg-white/5";

function requestId() { return crypto.randomUUID(); }
function toLocalInput(value?: string) {
  if (!value) return "";
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "";
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}
function localTime(value: string) {
  return value ? new Date(value).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" }) : "—";
}

export function SupabaseCounselingAppointmentManager() {
  const { role, user } = useAuth();
  const canRequest = isRolePermissionAllowed(role, "boarding.action.request-counseling-appointment", user?.modulePermissions);
  const canManage = isRolePermissionAllowed(role, "boarding.action.manage-counseling-appointments", user?.modulePermissions)
    && isRolePermissionAllowed(role, "boarding.field.counseling-appointment-identifiers", user?.modulePermissions);
  const isUstadz = role === "Ustadz";
  const [appointments, setAppointments] = useState<CounselingAppointment[]>([]);
  const [students, setStudents] = useState<CounselingAppointmentStudent[]>([]);
  const [counselors, setCounselors] = useState<CounselingAppointmentCounselor[]>([]);
  const [form, setForm] = useState({ studentId: "", serviceArea: "learning" as CounselingAppointmentArea, preferredStartAt: "", preferredEndAt: "" });
  const [scheduleDraft, setScheduleDraft] = useState<Record<string, { start: string; end: string; counselorUserId: string }>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function reload() {
    setLoading(true); setError("");
    try {
      const [requestData, studentData, counselorData] = await Promise.all([
        listCounselingAppointmentRequests(),
        canRequest || canManage ? listCounselingAppointmentStudents() : Promise.resolve({ students: [] as CounselingAppointmentStudent[] }),
        canManage && role !== "Ustadz" ? listCounselingAppointmentCounselors() : Promise.resolve({ counselors: [] as CounselingAppointmentCounselor[] }),
      ]);
      setAppointments(requestData.appointments);
      setStudents(studentData.students);
      setCounselors(counselorData.counselors);
      setForm((current) => ({ ...current, studentId: current.studentId || studentData.students[0]?.id || "" }));
      setScheduleDraft((current) => {
        const next = { ...current };
        for (const appointment of requestData.appointments) if (!next[appointment.id]) next[appointment.id] = {
          start: toLocalInput(appointment.scheduledStartAt || appointment.preferredStartAt),
          end: toLocalInput(appointment.scheduledEndAt || appointment.preferredEndAt),
          counselorUserId: isUstadz ? user?.uid || "" : counselorData.counselors[0]?.userId || "",
        };
        return next;
      });
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Permintaan janji belum dapat dimuat."); }
    finally { setLoading(false); }
  }

  useEffect(() => { void reload(); }, [role, user?.uid]);

  const activeStudents = useMemo(() => students.filter((student) => student.id), [students]);

  async function submitRequest(event: React.FormEvent) {
    event.preventDefault(); setSaving(true); setError(""); setNotice("");
    try {
      await createCounselingAppointmentRequest({
        studentId: form.studentId, serviceArea: form.serviceArea,
        preferredStartAt: new Date(form.preferredStartAt).toISOString(), preferredEndAt: new Date(form.preferredEndAt).toISOString(),
        clientRequestId: requestId(),
      });
      setNotice("Permintaan jadwal konseling sudah dikirim.");
      setForm((current) => ({ ...current, preferredStartAt: "", preferredEndAt: "" }));
      await reload();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Permintaan janji belum dapat dikirim."); }
    finally { setSaving(false); }
  }

  async function decide(appointment: CounselingAppointment, action: "accept" | "decline" | "cancel") {
    setSaving(true); setError(""); setNotice("");
    try {
      const draft = scheduleDraft[appointment.id];
      await decideCounselingAppointmentRequest(appointment.id, {
        action, clientRequestId: requestId(),
        ...(action === "accept" ? {
          scheduledStartAt: new Date(draft?.start || "").toISOString(), scheduledEndAt: new Date(draft?.end || "").toISOString(),
          assignedCounselorUserId: draft?.counselorUserId || (isUstadz ? user?.uid : undefined),
        } : {}),
      });
      setNotice(action === "accept" ? "Jadwal janji diterima." : action === "decline" ? "Permintaan janji ditolak." : "Permintaan janji dibatalkan.");
      await reload();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Perubahan janji belum dapat disimpan."); }
    finally { setSaving(false); }
  }

  return <section className="space-y-5" aria-busy={loading || saving}>
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div><div className="flex items-center gap-2 text-sm font-medium text-emerald-600"><CalendarClock className="h-4 w-4" /> Penjadwalan layanan</div>
        <h2 className="mt-1 text-xl font-semibold text-slate-900 dark:text-white">Janji konseling</h2>
        <p className="mt-1 max-w-3xl text-sm text-slate-500">Santri, Wali, atau petugas yang berwenang dapat meminta waktu layanan. Form ini hanya mencatat jadwal dan bidang layanan, tanpa uraian kasus.</p></div>
      <button type="button" onClick={() => void reload()} disabled={loading || saving} className={secondaryClass}><RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /> Muat ulang</button>
    </header>

    <aside className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm leading-6 text-sky-950 dark:border-sky-400/20 dark:bg-sky-400/10 dark:text-sky-100">
      Persetujuan jadwal bukan persetujuan untuk mencatat kasus. Catatan konseling individual tetap memerlukan persetujuan Santri dan Wali yang dipilih sebelum sesi.
    </aside>
    {error && <div role="alert" className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm text-rose-800 dark:border-rose-400/25 dark:bg-rose-400/10 dark:text-rose-100">{error}</div>}
    {notice && <div role="status" className="rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-100">{notice}</div>}

    {(canRequest || canManage) && <form onSubmit={submitRequest} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-slate-900">
      <div className="mb-4 flex items-center gap-2"><Plus className="h-5 w-5 text-emerald-600" /><h3 className="font-semibold text-slate-900 dark:text-white">Ajukan waktu konseling</h3></div>
      {activeStudents.length === 0 ? <p className="text-sm text-slate-500">Tidak ada Santri dalam cakupan akun ini untuk diajukan.</p> : <>
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          <Field label="Santri"><select required value={form.studentId} onChange={(event) => setForm((current) => ({ ...current, studentId: event.target.value }))} className={inputClass}><option value="">Pilih Santri</option>{activeStudents.map((student) => <option key={student.id} value={student.id}>{student.name}{student.grade ? ` · ${student.grade}` : ""}</option>)}</select></Field>
          <Field label="Bidang layanan"><select value={form.serviceArea} onChange={(event) => setForm((current) => ({ ...current, serviceArea: event.target.value as CounselingAppointmentArea }))} className={inputClass}>{Object.entries(AREA_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></Field>
          <Field label="Waktu pilihan mulai"><input required type="datetime-local" value={form.preferredStartAt} onChange={(event) => setForm((current) => ({ ...current, preferredStartAt: event.target.value }))} className={inputClass} /></Field>
          <Field label="Waktu pilihan selesai"><input required type="datetime-local" min={form.preferredStartAt || undefined} value={form.preferredEndAt} onChange={(event) => setForm((current) => ({ ...current, preferredEndAt: event.target.value }))} className={inputClass} /></Field>
        </div>
        <p className="mt-3 text-xs text-slate-500">Jangan masukkan informasi pribadi atau uraian kasus ke kolom jadwal. Gunakan kanal lembaga untuk menghubungi petugas bila perlu.</p>
        <button type="submit" disabled={saving || !form.studentId || !form.preferredStartAt || !form.preferredEndAt} className={`${buttonClass} mt-4`}><Plus className="h-4 w-4" /> Kirim permintaan</button>
      </>}
    </form>}

    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-slate-900">
      <div className="mb-4 flex items-center gap-2"><CalendarDays className="h-5 w-5 text-emerald-600" /><h3 className="font-semibold text-slate-900 dark:text-white">Daftar permintaan</h3></div>
      {loading ? <div className="flex items-center justify-center gap-2 py-8 text-sm text-slate-500"><LoaderCircle className="h-4 w-4 animate-spin" /> Memuat permintaan janji…</div>
        : appointments.length === 0 ? <p className="py-8 text-center text-sm text-slate-500">Belum ada permintaan janji konseling dalam cakupan akun ini.</p>
          : <div className="space-y-3">{appointments.map((appointment) => {
            const draft = scheduleDraft[appointment.id] || { start: toLocalInput(appointment.preferredStartAt), end: toLocalInput(appointment.preferredEndAt), counselorUserId: isUstadz ? user?.uid || "" : counselors[0]?.userId || "" };
            const canCancel = (canRequest || appointment.requesterUserId === user?.uid) && ["pending", "accepted"].includes(appointment.status);
            return <article key={appointment.id} className="rounded-xl border border-slate-200 p-4 dark:border-white/10">
              <div className="flex flex-wrap items-start justify-between gap-3"><div>
                <h4 className="font-semibold text-slate-900 dark:text-white">{appointment.studentName}{appointment.studentGrade ? ` · ${appointment.studentGrade}` : ""}</h4>
                {canManage && <p className="mt-1 text-xs text-slate-500">Pemohon: {appointment.requesterName}</p>}
                <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">{AREA_LABEL[appointment.serviceArea]} · waktu pilihan {localTime(appointment.preferredStartAt)}–{new Date(appointment.preferredEndAt).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })}</p>
                {appointment.status === "accepted" && <p className="mt-1 text-sm text-emerald-700 dark:text-emerald-300">Terjadwal {localTime(appointment.scheduledStartAt)} · Konselor: {appointment.assignedCounselorName || "ditetapkan"}</p>}
              </div><Status value={appointment.status} /></div>
              {canManage && appointment.status === "pending" && <div className="mt-4 grid gap-3 border-t border-slate-100 pt-4 dark:border-white/5 md:grid-cols-3">
                <Field label="Jadwal yang disepakati"><input type="datetime-local" required value={draft.start} onChange={(event) => setScheduleDraft((current) => ({ ...current, [appointment.id]: { ...draft, start: event.target.value } }))} className={inputClass} /></Field>
                <Field label="Selesai"><input type="datetime-local" required min={draft.start || undefined} value={draft.end} onChange={(event) => setScheduleDraft((current) => ({ ...current, [appointment.id]: { ...draft, end: event.target.value } }))} className={inputClass} /></Field>
                {!isUstadz ? <Field label="Konselor yang ditugaskan"><select required value={draft.counselorUserId} onChange={(event) => setScheduleDraft((current) => ({ ...current, [appointment.id]: { ...draft, counselorUserId: event.target.value } }))} className={inputClass}><option value="">Pilih konselor</option>{counselors.map((counselor) => <option key={counselor.userId} value={counselor.userId}>{counselor.name}</option>)}</select></Field> : <p className="self-end text-sm text-slate-500">Ditetapkan kepada akun Ustadz ini.</p>}
                <div className="flex flex-wrap items-end gap-2 md:col-span-3"><button type="button" disabled={saving || (!isUstadz && !draft.counselorUserId)} onClick={() => void decide(appointment, "accept")} className={buttonClass}>Terima jadwal</button><button type="button" disabled={saving} onClick={() => void decide(appointment, "decline")} className={secondaryClass}>Tolak</button></div>
              </div>}
              {canCancel && <div className="mt-3 flex justify-end"><button type="button" disabled={saving} onClick={() => void decide(appointment, "cancel")} className={secondaryClass}>Batalkan permintaan</button></div>}
            </article>;
          })}</div>}
    </section>
  </section>;
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block space-y-1.5 text-sm font-medium text-slate-700 dark:text-slate-200"><span>{label}</span>{children}</label>;
}
function Status({ value }: { value: string }) {
  const label: Record<string, string> = { pending: "Menunggu", accepted: "Terjadwal", declined: "Ditolak", cancelled: "Dibatalkan" };
  const tone = value === "accepted" ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300"
    : value === "pending" ? "bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300"
      : "bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300";
  return <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${tone}`}>{label[value] || value}</span>;
}
