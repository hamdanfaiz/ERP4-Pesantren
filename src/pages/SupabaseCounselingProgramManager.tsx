import React, { useEffect, useMemo, useState } from "react";
import { CalendarDays, ClipboardList, LoaderCircle, Plus, RefreshCw, Users } from "lucide-react";
import { useAuth } from "../contexts/AuthContext";
import { isRolePermissionAllowed } from "../rbac";
import {
  CounselingProgram, CounselingProgramTerm, CounselingServiceArea, CounselingServiceFacilitator,
  CounselingServiceSession, CounselingServiceStudent, createCounselingProgram, createCounselingServiceSession,
  listCounselingPrograms, listCounselingServiceFacilitators, listCounselingServiceStudents,
  recordCounselingServiceAttendance, setCounselingProgramStatus,
} from "../services/counselingProgramsApi";

const AREA_LABEL: Record<CounselingServiceArea, string> = {
  personal: "Pribadi", social: "Sosial", learning: "Belajar", career: "Karier",
};
const KIND_LABEL: Record<CounselingServiceSession["kind"], string> = {
  classical: "Klasikal", group: "Kelompok", cross_class: "Lintas kelas",
};

function requestId() {
  return crypto.randomUUID();
}

export function SupabaseCounselingProgramManager() {
  const { role, user } = useAuth();
  const canManage = isRolePermissionAllowed(role, "boarding.action.manage-counseling-programs", user?.modulePermissions);
  const canRecordAttendance = isRolePermissionAllowed(role, "boarding.action.record-counseling-service-attendance", user?.modulePermissions)
    && isRolePermissionAllowed(role, "boarding.field.counseling-service-student-identifiers", user?.modulePermissions);
  const [terms, setTerms] = useState<CounselingProgramTerm[]>([]);
  const [programs, setPrograms] = useState<CounselingProgram[]>([]);
  const [sessions, setSessions] = useState<CounselingServiceSession[]>([]);
  const [facilitators, setFacilitators] = useState<CounselingServiceFacilitator[]>([]);
  const [students, setStudents] = useState<CounselingServiceStudent[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [selectedSessionId, setSelectedSessionId] = useState("");
  const [selectedStudentId, setSelectedStudentId] = useState("");
  const [attendanceStatus, setAttendanceStatus] = useState<"present" | "absent" | "excused" | "late">("present");
  const [programForm, setProgramForm] = useState({ termId: "", title: "", serviceArea: "learning" as CounselingServiceArea, outline: "", startsOn: "", endsOn: "" });
  const [sessionForm, setSessionForm] = useState({ programId: "", kind: "classical" as CounselingServiceSession["kind"], title: "", startsAt: "", endsAt: "", material: "", facilitatorUserId: "" });

  async function reload() {
    setLoading(true);
    setError("");
    try {
      const [data, studentData, facilitatorData] = await Promise.all([
        listCounselingPrograms(),
        canRecordAttendance ? listCounselingServiceStudents() : Promise.resolve({ students: [] as CounselingServiceStudent[] }),
        canManage ? listCounselingServiceFacilitators() : Promise.resolve({ facilitators: [] as CounselingServiceFacilitator[] }),
      ]);
      setTerms(data.terms);
      setPrograms(data.programs);
      setSessions(data.sessions);
      setStudents(studentData.students);
      setFacilitators(facilitatorData.facilitators);
      setProgramForm((current) => ({
        ...current,
        termId: current.termId || data.terms[0]?.id || "",
        startsOn: current.startsOn || data.terms[0]?.startsOn || "",
        endsOn: current.endsOn || data.terms[0]?.endsOn || "",
      }));
      setSessionForm((current) => ({
        ...current,
        programId: data.programs.find((item) => item.status === "published")?.id || current.programId,
        facilitatorUserId: current.facilitatorUserId || facilitatorData.facilitators[0]?.userId || "",
      }));
      setSelectedSessionId((current) => current || data.sessions.find((item) => item.status === "scheduled")?.id || "");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Program konseling belum dapat dimuat.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void reload(); }, [role, user?.uid]);

  const selectedProgram = useMemo(() => programs.find((item) => item.id === sessionForm.programId), [programs, sessionForm.programId]);
  const scheduledSessions = useMemo(() => sessions.filter((item) => item.status === "scheduled"), [sessions]);

  async function saveProgram(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true); setError(""); setNotice("");
    try {
      const generatedCode = `KNS-${new Date().getFullYear()}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
      await createCounselingProgram({ ...programForm, code: generatedCode, clientRequestId: requestId() });
      setNotice("Program RPL tersimpan.");
      setProgramForm((current) => ({ ...current, title: "", outline: "" }));
      await reload();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Program belum dapat disimpan."); }
    finally { setSaving(false); }
  }

  async function changeProgramStatus(program: CounselingProgram, action: "publish" | "close") {
    setSaving(true); setError(""); setNotice("");
    try {
      await setCounselingProgramStatus(program.id, action);
      setNotice(action === "publish" ? "Program diterbitkan." : "Program ditutup.");
      await reload();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Status program belum dapat diubah."); }
    finally { setSaving(false); }
  }

  async function saveSession(event: React.FormEvent) {
    event.preventDefault();
    if (!selectedProgram) return;
    setSaving(true); setError(""); setNotice("");
    try {
      await createCounselingServiceSession({
        ...sessionForm, serviceArea: selectedProgram.serviceArea, clientRequestId: requestId(),
      });
      setNotice("Jadwal layanan tersimpan.");
      setSessionForm((current) => ({ ...current, title: "", material: "" }));
      await reload();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Jadwal layanan belum dapat disimpan."); }
    finally { setSaving(false); }
  }

  async function saveAttendance(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true); setError(""); setNotice("");
    try {
      await recordCounselingServiceAttendance({ sessionId: selectedSessionId, studentId: selectedStudentId, status: attendanceStatus, clientRequestId: requestId() });
      setNotice("Presensi peserta tersimpan.");
      await reload();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Presensi belum dapat disimpan."); }
    finally { setSaving(false); }
  }

  return <section className="space-y-5" aria-busy={loading || saving}>
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div><div className="flex items-center gap-2 text-sm font-medium text-emerald-600"><CalendarDays className="h-4 w-4" /> Program layanan</div>
        <h2 className="mt-1 text-xl font-semibold text-slate-900 dark:text-white">RPL, layanan kelompok, dan klasikal</h2>
        <p className="mt-1 max-w-3xl text-sm text-slate-500">Rencana layanan terikat ke periode akademik. Materi kelompok disimpan terpisah dari catatan kasus individual.</p></div>
      <button type="button" onClick={() => void reload()} disabled={loading || saving} className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-white/15 dark:text-slate-200 dark:hover:bg-white/5"><RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /> Muat ulang</button>
    </header>
    {error && <div role="alert" className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm text-rose-800 dark:border-rose-400/25 dark:bg-rose-400/10 dark:text-rose-100">{error}</div>}
    {notice && <div role="status" className="rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-100">{notice}</div>}

    {canManage && <form onSubmit={saveProgram} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-slate-900">
      <div className="mb-4 flex items-center gap-2"><ClipboardList className="h-5 w-5 text-emerald-600" /><h3 className="font-semibold text-slate-900 dark:text-white">Tambah rencana layanan (RPL)</h3></div>
      {terms.length === 0 ? <p className="text-sm text-slate-500">Belum ada periode akademik terbuka untuk dijadikan dasar program.</p> : <>
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          <Field label="Periode akademik"><select required value={programForm.termId} onChange={(e) => { const term = terms.find((item) => item.id === e.target.value); setProgramForm((current) => ({ ...current, termId: e.target.value, startsOn: term?.startsOn || "", endsOn: term?.endsOn || "" })); }} className={inputClass}><option value="">Pilih periode</option>{terms.map((term) => <option key={term.id} value={term.id}>{term.name}</option>)}</select></Field>
          <Field label="Nama program"><input required minLength={3} maxLength={160} value={programForm.title} onChange={(e) => setProgramForm((current) => ({ ...current, title: e.target.value }))} className={inputClass} placeholder="Contoh: Penguatan Kemandirian Belajar" /></Field>
          <Field label="Bidang layanan"><select value={programForm.serviceArea} onChange={(e) => setProgramForm((current) => ({ ...current, serviceArea: e.target.value as CounselingServiceArea }))} className={inputClass}>{Object.entries(AREA_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></Field>
          <Field label="Mulai"><input required type="date" value={programForm.startsOn} min={terms.find((item) => item.id === programForm.termId)?.startsOn} max={terms.find((item) => item.id === programForm.termId)?.endsOn} onChange={(e) => setProgramForm((current) => ({ ...current, startsOn: e.target.value }))} className={inputClass} /></Field>
          <Field label="Selesai"><input required type="date" value={programForm.endsOn} min={programForm.startsOn} max={terms.find((item) => item.id === programForm.termId)?.endsOn} onChange={(e) => setProgramForm((current) => ({ ...current, endsOn: e.target.value }))} className={inputClass} /></Field>
          <Field label="Rancangan kegiatan"><textarea maxLength={5000} rows={3} value={programForm.outline} onChange={(e) => setProgramForm((current) => ({ ...current, outline: e.target.value }))} className={inputClass} placeholder="Tujuan dan garis besar layanan" /></Field>
        </div>
        <button type="submit" disabled={saving || !programForm.termId} className={primaryButton}><Plus className="h-4 w-4" /> Simpan RPL</button>
      </>}
    </form>}

    <Panel title="Program RPL" icon={<ClipboardList className="h-5 w-5 text-emerald-600" />}>
      {loading ? <Loading /> : programs.length === 0 ? <Empty text="Belum ada program layanan pada periode ini." /> : <div className="overflow-x-auto"><table className="w-full min-w-[760px] text-left text-sm"><thead><tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500 dark:border-white/10"><th className="px-3 py-3">Program</th><th className="px-3 py-3">Periode</th><th className="px-3 py-3">Rentang</th><th className="px-3 py-3">Bidang</th><th className="px-3 py-3">Layanan/peserta</th><th className="px-3 py-3">Status</th>{canManage && <th className="px-3 py-3">Tindakan</th>}</tr></thead><tbody>{programs.map((program) => <tr key={program.id} className="border-b border-slate-100 align-top last:border-0 dark:border-white/5"><td className="px-3 py-3"><div className="font-medium text-slate-900 dark:text-white">{program.title}</div><div className="text-xs text-slate-500">{program.code}</div>{program.outline && <p className="mt-2 max-w-sm whitespace-pre-wrap text-xs text-slate-500">{program.outline}</p>}</td><td className="px-3 py-3 text-slate-600 dark:text-slate-300">{program.termName}</td><td className="px-3 py-3 text-slate-600 dark:text-slate-300">{program.startsOn} — {program.endsOn}</td><td className="px-3 py-3 text-slate-600 dark:text-slate-300">{AREA_LABEL[program.serviceArea]}</td><td className="px-3 py-3 text-slate-600 dark:text-slate-300">{program.sessionCount} sesi · {program.attendanceCount} presensi</td><td className="px-3 py-3"><Status value={program.status} /></td>{canManage && <td className="px-3 py-3">{program.status === "draft" ? <button type="button" disabled={saving} onClick={() => void changeProgramStatus(program, "publish")} className={smallButton}>Terbitkan</button> : program.status === "published" ? <button type="button" disabled={saving} onClick={() => void changeProgramStatus(program, "close")} className={smallButton}>Tutup program</button> : <span className="text-xs text-slate-400">—</span>}</td>}</tr>)}</tbody></table></div>}
    </Panel>

    {canManage && <form onSubmit={saveSession} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-slate-900">
      <div className="mb-4 flex items-center gap-2"><CalendarDays className="h-5 w-5 text-emerald-600" /><h3 className="font-semibold text-slate-900 dark:text-white">Jadwalkan layanan</h3></div>
      {programs.filter((item) => item.status === "published").length === 0 ? <p className="text-sm text-slate-500">Terbitkan program RPL terlebih dahulu untuk menjadwalkan sesi.</p> : <>
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          <Field label="Program"><select required value={sessionForm.programId} onChange={(e) => setSessionForm((current) => ({ ...current, programId: e.target.value }))} className={inputClass}><option value="">Pilih program</option>{programs.filter((item) => item.status === "published").map((item) => <option key={item.id} value={item.id}>{item.title} · {AREA_LABEL[item.serviceArea]}</option>)}</select></Field>
          <Field label="Bentuk layanan"><select value={sessionForm.kind} onChange={(e) => setSessionForm((current) => ({ ...current, kind: e.target.value as CounselingServiceSession["kind"] }))} className={inputClass}>{Object.entries(KIND_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></Field>
          <Field label="Nama sesi"><input required minLength={3} maxLength={160} value={sessionForm.title} onChange={(e) => setSessionForm((current) => ({ ...current, title: e.target.value }))} className={inputClass} /></Field>
          <Field label="Mulai"><input required type="datetime-local" value={sessionForm.startsAt} onChange={(e) => setSessionForm((current) => ({ ...current, startsAt: e.target.value }))} className={inputClass} /></Field>
          <Field label="Selesai"><input required type="datetime-local" min={sessionForm.startsAt} value={sessionForm.endsAt} onChange={(e) => setSessionForm((current) => ({ ...current, endsAt: e.target.value }))} className={inputClass} /></Field>
          <Field label="Fasilitator"><select required value={sessionForm.facilitatorUserId} onChange={(e) => setSessionForm((current) => ({ ...current, facilitatorUserId: e.target.value }))} className={inputClass}><option value="">Pilih ustadz</option>{facilitators.map((item) => <option key={item.userId} value={item.userId}>{item.name}</option>)}</select></Field>
          <Field label="Materi bersama"><textarea rows={3} maxLength={5000} value={sessionForm.material} onChange={(e) => setSessionForm((current) => ({ ...current, material: e.target.value }))} className={inputClass} placeholder="Materi umum sesi; jangan menulis catatan kasus individual di sini." /></Field>
        </div>
        {selectedProgram && <p className="mb-3 text-xs text-slate-500">Bidang sesi mengikuti program: {AREA_LABEL[selectedProgram.serviceArea]}.</p>}
        <button type="submit" disabled={saving || !selectedProgram || !sessionForm.facilitatorUserId} className={primaryButton}><Plus className="h-4 w-4" /> Simpan jadwal</button>
      </>}
    </form>}

    <Panel title="Jadwal layanan" icon={<CalendarDays className="h-5 w-5 text-emerald-600" />}>
      {loading ? <Loading /> : sessions.length === 0 ? <Empty text="Belum ada layanan kelompok atau klasikal yang dijadwalkan." /> : <div className="space-y-3">{sessions.map((session) => <article key={session.id} className="rounded-xl border border-slate-200 p-4 dark:border-white/10"><div className="flex flex-wrap items-start justify-between gap-3"><div><h4 className="font-semibold text-slate-900 dark:text-white">{session.title}</h4><p className="mt-1 text-sm text-slate-500">{session.programTitle} · {KIND_LABEL[session.kind]} · {AREA_LABEL[session.serviceArea]}</p><p className="mt-1 text-xs text-slate-500">{new Date(session.startsAt).toLocaleString("id-ID")} – {new Date(session.endsAt).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })} · Fasilitator: {session.facilitatorName}</p>{session.material && <p className="mt-2 whitespace-pre-wrap text-sm text-slate-600 dark:text-slate-300">{session.material}</p>}</div><div className="text-right"><Status value={session.status} /><p className="mt-2 text-xs text-slate-500">{session.attendanceCount} peserta tercatat</p></div></div></article>)}</div>}
    </Panel>

    {canRecordAttendance && <form onSubmit={saveAttendance} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-slate-900">
      <div className="mb-4 flex items-center gap-2"><Users className="h-5 w-5 text-emerald-600" /><h3 className="font-semibold text-slate-900 dark:text-white">Catat presensi</h3></div>
      {scheduledSessions.length === 0 || students.length === 0 ? <p className="text-sm text-slate-500">{students.length === 0 ? "Tidak ada peserta yang berada dalam cakupan akses akun ini." : "Belum ada sesi aktif untuk dicatat presensinya."}</p> : <div className="flex flex-wrap items-end gap-3">
        <Field label="Sesi"><select required value={selectedSessionId} onChange={(e) => setSelectedSessionId(e.target.value)} className={`${inputClass} min-w-64`}>{scheduledSessions.map((item) => <option key={item.id} value={item.id}>{item.title} · {new Date(item.startsAt).toLocaleDateString("id-ID")}</option>)}</select></Field>
        <Field label="Santri"><select required value={selectedStudentId} onChange={(e) => setSelectedStudentId(e.target.value)} className={`${inputClass} min-w-64`}><option value="">Pilih santri</option>{students.map((item) => <option key={item.id} value={item.id}>{item.name}{item.grade ? ` · ${item.grade}` : ""}</option>)}</select></Field>
        <Field label="Status"><select value={attendanceStatus} onChange={(e) => setAttendanceStatus(e.target.value as typeof attendanceStatus)} className={inputClass}><option value="present">Hadir</option><option value="late">Terlambat</option><option value="excused">Izin</option><option value="absent">Tidak hadir</option></select></Field>
        <button type="submit" disabled={saving || !selectedSessionId || !selectedStudentId} className={primaryButton}>Simpan presensi</button>
      </div>}
    </form>}
  </section>;
}

const inputClass = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 dark:border-white/15 dark:bg-slate-950 dark:text-white";
const primaryButton = "mt-4 inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50";
const smallButton = "rounded-lg border border-emerald-500/50 px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-50 disabled:opacity-50 dark:text-emerald-300 dark:hover:bg-emerald-500/10";

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block space-y-1.5 text-sm font-medium text-slate-700 dark:text-slate-200"><span>{label}</span>{children}</label>;
}
function Panel({ title, icon, children }: { title: string; icon: React.ReactNode; children: React.ReactNode }) {
  return <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-slate-900"><div className="mb-4 flex items-center gap-2">{icon}<h3 className="font-semibold text-slate-900 dark:text-white">{title}</h3></div>{children}</section>;
}
function Status({ value }: { value: string }) {
  const label: Record<string, string> = { draft: "Draf", published: "Aktif", closed: "Ditutup", scheduled: "Terjadwal", completed: "Selesai", cancelled: "Dibatalkan" };
  const tone = value === "published" || value === "scheduled" ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300" : value === "closed" || value === "cancelled" ? "bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300" : "bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300";
  return <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${tone}`}>{label[value] || value}</span>;
}
function Loading() { return <div className="flex items-center gap-2 py-8 text-sm text-slate-500"><LoaderCircle className="h-4 w-4 animate-spin" /> Memuat layanan konseling…</div>; }
function Empty({ text }: { text: string }) { return <p className="py-8 text-center text-sm text-slate-500">{text}</p>; }
