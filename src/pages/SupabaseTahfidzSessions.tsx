import { toERPUserMessage } from "../utils/userMessages";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CalendarClock, CheckCircle2, ClipboardCheck, Loader2, Plus, RefreshCw, X } from "lucide-react";
import { getAccessToken } from "../authSession";
import { useAuth } from "../contexts/AuthContext";
import { isRolePermissionAllowed } from "../rbac";
import { TahfidzStudentSearchSelect } from "../components/TahfidzStudentSearchSelect";
import { TahfidzCertificate } from "../components/TahfidzCertificate";
import { TahfidzExamRubrics } from "../components/TahfidzExamRubrics";
import { calculateExamResult, EXAM_COMPONENTS, EXAM_PREDICATES, type ExamRubric, type ExamScores } from "../lib/tahfidzExamRubric";
import { canPrintTahfidzCertificate } from "../lib/tahfidzCertificate";
import { DEFAULT_TENANT_TIME_ZONE, formatTenantDateTime, normalizeTenantTimeZone, tenantLocalDateTime, tenantLocalDateTimeToIso } from "../lib/tenantTimeZone";

type Kind = "talaqqi" | "exam";
type Student = { id: string; name: string; nis?: string; halaqahId?: string | null; halaqah?: string };
type Halaqah = { id: string; name: string; ustadzUserId?: string | null; ustadz?: string };
type Session = {
  id: string; kind: Kind; studentId: string; studentName: string; nis: string;
  halaqahId: string; halaqahName: string; teacherName: string; examType: string | null;
  juzStart: number | null; juzEnd: number | null; scheduledAt: string; durationMinutes: number;
  focus: string; status: "scheduled" | "completed" | "cancelled"; score: number | null;
  outcome: "pass" | "retest" | null; notes: string; completedAt?: string | null;
  predicate?: string | null; certificateNumber?: string | null;
};

async function requestSessions(path: string, init: RequestInit = {}) {
  const token = await getAccessToken();
  if (!token) throw new Error("Sesi Anda telah berakhir. Silakan masuk kembali.");
  const headers = new Headers(init.headers || {});
  headers.set("Authorization", `Bearer ${token}`);
  headers.set("Accept", "application/json");
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  const response = await fetch(path, { ...init, headers, cache: "no-store" });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || "Sesi Tahfidz belum dapat diproses.");
  return payload;
}

async function searchTahfidzSessionRoster(search: string, cursor?: string) {
  const params = new URLSearchParams({ search });
  if (cursor) params.set("cursor", cursor);
  const page = await requestSessions(`/api/tahfidz/roster?${params.toString()}`);
  return {
    students: Array.isArray(page.roster) ? page.roster.map((student: any): Student => ({
      id: String(student.id || ""),
      name: String(student.name || "Santri"),
      nis: String(student.nis || ""),
      halaqahId: student.halaqahId ? String(student.halaqahId) : null,
      halaqah: String(student.halaqah || ""),
    })) : [],
    hasMore: page.hasMore === true,
    nextCursor: typeof page.nextCursor === "string" ? page.nextCursor : null,
  };
}

export function SupabaseTahfidzSessions({ kind, students, halaqahs, tenantTimeZone, rosterHasMore = false, rosterLoadingMore = false, onLoadMoreRoster }: { kind: Kind; students: Student[]; halaqahs: Halaqah[]; tenantTimeZone?: string; rosterHasMore?: boolean; rosterLoadingMore?: boolean; onLoadMoreRoster?: () => void }) {
  const { role, user } = useAuth();
  const timeZone = normalizeTenantTimeZone(tenantTimeZone || user?.tenantTimeZone || DEFAULT_TENANT_TIME_ZONE);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMoreSessions, setLoadingMoreSessions] = useState(false);
  const [hasMoreSessions, setHasMoreSessions] = useState(false);
  const [nextSessionCursor, setNextSessionCursor] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [completeSession, setCompleteSession] = useState<Session | null>(null);
  const [certificateSession, setCertificateSession] = useState<Session | null>(null);
  const [selectedRosterStudent, setSelectedRosterStudent] = useState<Student | null>(null);
  const [form, setForm] = useState(() => ({ studentId: "", scheduledAt: tenantLocalDateTime(1, timeZone), durationMinutes: "30", focus: "", examType: "munaqasyah", juzStart: "1", juzEnd: "1" }));
  const [resultForm, setResultForm] = useState({ score: "", outcome: "pass", notes: "" });
  const [rubrics, setRubrics] = useState<ExamRubric[] | null>(null);
  const [componentScores, setComponentScores] = useState<Record<keyof ExamScores, string>>({ tajwid: "", makhraj: "", kelancaran: "" });
  const requestIds = useRef(new Map<string, string>());
  const sessionListSequence = useRef(0);
  const loadingMoreSequence = useRef(0);
  const loadingMoreGuard = useRef(false);
  const canManage = isRolePermissionAllowed(role, "tahfidz.action.manage-sessions", user?.modulePermissions);
  const canPrint = isRolePermissionAllowed(role, "tahfidz.action.print-certificate", user?.modulePermissions);
  const canIssue = isRolePermissionAllowed(role, "tahfidz.action.issue-certificate", user?.modulePermissions);
  const issueCertificate = async (session: Session) => {
    setSaving(true);
    setError("");
    try {
      const result = await requestSessions("/api/tahfidz/certificates", { method: "POST", body: JSON.stringify({ sessionId: session.id }) });
      if (typeof result.certificateNumber !== "string") throw new Error("Nomor sertifikat belum dapat diverifikasi.");
      const updated = { ...session, certificateNumber: result.certificateNumber };
      setSessions((current) => current.map((item) => item.id === session.id ? updated : item));
      setCertificateSession(updated);
    } catch (problem) { setError(toERPUserMessage(problem, "Sertifikat belum dapat diterbitkan.")); }
    finally { setSaving(false); }
  };
  const canManageRubrics = isRolePermissionAllowed(role, "tahfidz.action.manage-exam-rubrics", user?.modulePermissions);
  const refreshRubrics = useCallback(async () => {
    const result = await requestSessions("/api/tahfidz/exam-rubrics");
    if (!Array.isArray(result.rubrics)) throw new Error("Rubrik ujian belum dapat dimuat.");
    setRubrics(result.rubrics);
  }, []);
  useEffect(() => {
    setRubrics(null);
    if (kind === "exam") void refreshRubrics().catch((problem) => setError(toERPUserMessage(problem, "Rubrik ujian belum dapat dimuat.")));
  }, [kind, user?.tenantId, user?.uid, refreshRubrics]);
  const activeRubric = rubrics?.find((r) => r.exam_type === completeSession?.examType);
  const saveRubric = async (rubric: Parameters<React.ComponentProps<typeof TahfidzExamRubrics>["onSave"]>[0]) => {
    await requestSessions("/api/tahfidz/exam-rubrics", { method: "POST", body: JSON.stringify({ rubric }) });
    await refreshRubrics();
  };

  const requestIdFor = (signature: string) => {
    const existing = requestIds.current.get(signature);
    if (existing) return existing;
    const requestId = crypto.randomUUID();
    requestIds.current.set(signature, requestId);
    while (requestIds.current.size > 32) {
      const oldestSignature = requestIds.current.keys().next().value;
      if (oldestSignature === undefined) break;
      requestIds.current.delete(oldestSignature);
    }
    return requestId;
  };

  const releaseRequestId = (signature: string, requestId: string) => {
    if (requestIds.current.get(signature) === requestId) requestIds.current.delete(signature);
  };

  useEffect(() => {
    setCreateOpen(false);
    setCompleteSession(null);
    setCertificateSession(null);
    setSelectedRosterStudent(null);
    setForm({ studentId: "", scheduledAt: tenantLocalDateTime(1, timeZone), durationMinutes: "30", focus: "", examType: "munaqasyah", juzStart: "1", juzEnd: "1" });
    requestIds.current.clear();
  }, [user?.tenantId, user?.uid, timeZone]);

  const refresh = useCallback(async () => {
    const sequence = ++sessionListSequence.current;
    loadingMoreSequence.current += 1;
    loadingMoreGuard.current = false;
    setLoadingMoreSessions(false);
    setLoading(true);
    setError("");
    try {
      const payload = await requestSessions(`/api/tahfidz/sessions?kind=${kind}`);
      if (sequence !== sessionListSequence.current) return;
      setSessions(Array.isArray(payload.sessions) ? payload.sessions : []);
      setHasMoreSessions(payload.hasMore === true);
      setNextSessionCursor(typeof payload.nextCursor === "string" ? payload.nextCursor : null);
    } catch (loadError: any) {
      if (sequence === sessionListSequence.current) setError(toERPUserMessage(loadError, "Jadwal Tahfidz belum dapat dimuat."));
      throw loadError;
    } finally {
      if (sequence === sessionListSequence.current) setLoading(false);
    }
  }, [kind]);

  useEffect(() => {
    setSessions([]);
    setHasMoreSessions(false);
    setNextSessionCursor(null);
    void refresh().catch(() => undefined);
    return () => {
      sessionListSequence.current += 1;
      loadingMoreSequence.current += 1;
      loadingMoreGuard.current = false;
    };
  }, [refresh, user?.tenantId, user?.uid]);

  const loadMoreSessions = async () => {
    const cursor = nextSessionCursor;
    const sequence = sessionListSequence.current;
    if (!hasMoreSessions || !cursor || loadingMoreGuard.current) return;
    const loadSequence = ++loadingMoreSequence.current;
    loadingMoreGuard.current = true;
    setLoadingMoreSessions(true);
    setError("");
    try {
      const params = new URLSearchParams({ kind, cursor });
      const payload = await requestSessions(`/api/tahfidz/sessions?${params.toString()}`);
      if (sequence !== sessionListSequence.current) return;
      const incoming = Array.isArray(payload.sessions) ? payload.sessions as Session[] : [];
      setSessions((current) => {
        const knownIds = new Set(current.map((session) => session.id));
        return [...current, ...incoming.filter((session) => !knownIds.has(session.id))];
      });
      setHasMoreSessions(payload.hasMore === true);
      setNextSessionCursor(typeof payload.nextCursor === "string" ? payload.nextCursor : null);
    } catch (loadError: any) {
      if (sequence === sessionListSequence.current) setError(toERPUserMessage(loadError, "Halaman jadwal berikutnya belum dapat dimuat."));
    } finally {
      if (loadSequence === loadingMoreSequence.current) {
        loadingMoreGuard.current = false;
        if (sequence === sessionListSequence.current) setLoadingMoreSessions(false);
      }
    }
  };

  const eligibleStudents = useMemo(() => students.filter((student) => {
    const halaqah = halaqahs.find((item) => item.id === student.halaqahId);
    return Boolean(halaqah?.ustadzUserId);
  }), [students, halaqahs]);

  const submitCreate = async (event: React.FormEvent) => {
    event.preventDefault(); setSaving(true); setError("");
    try {
      const student = eligibleStudents.find((item) => item.id === form.studentId)
        || (selectedRosterStudent?.id === form.studentId ? selectedRosterStudent : null);
      const halaqah = student && halaqahs.find((item) => item.id === student.halaqahId);
      if (!student || !halaqah?.ustadzUserId) throw new Error("Pilih santri dengan penempatan halaqah aktif.");
      const focus = kind === "exam" ? (form.focus.trim() || `Ujian juz ${form.juzStart}–${form.juzEnd}`) : form.focus;
      const session = {
        kind, studentId: student.id, halaqahId: halaqah.id, teacherUserId: halaqah.ustadzUserId,
        scheduledAt: tenantLocalDateTimeToIso(form.scheduledAt, timeZone), durationMinutes: Number(form.durationMinutes), focus,
        examType: kind === "exam" ? form.examType : null,
        juzStart: kind === "exam" ? Number(form.juzStart) : null,
        juzEnd: kind === "exam" ? Number(form.juzEnd) : null,
      };
      const signature = JSON.stringify({ action: "create", tenantId: user?.tenantId || "", userId: user?.uid || "", ...session });
      const clientRequestId = requestIdFor(signature);
      await requestSessions("/api/tahfidz/sessions", {
        method: "POST",
        body: JSON.stringify({ session: { ...session, clientRequestId } }),
      });
      await refresh();
      releaseRequestId(signature, clientRequestId);
      setCreateOpen(false); setSelectedRosterStudent(null); setForm({ studentId: "", scheduledAt: tenantLocalDateTime(1, timeZone), durationMinutes: "30", focus: "", examType: "munaqasyah", juzStart: "1", juzEnd: "1" });
    } catch (saveError: any) { setError(toERPUserMessage(saveError, "Jadwal belum dapat disimpan.")); }
    finally { setSaving(false); }
  };

  const mutateStatus = async (session: Session, status: "completed" | "cancelled", score: number | null = null, outcome: string | null = null, notes = "", scores?: ExamScores) => {
    setSaving(true); setError(""); setNotice("");
    try {
      const command = { sessionId: session.id, kind, status, score, outcome, notes: notes.trim(), ...(scores ? { componentScores: scores } : {}) };
      const signature = JSON.stringify({ tenantId: user?.tenantId || "", userId: user?.uid || "", ...command });
      const clientRequestId = requestIdFor(signature);
      const result = await requestSessions("/api/tahfidz/sessions", {
        method: "POST",
        body: JSON.stringify({ session: { ...command, clientRequestId } }),
      });
      if (result.certificatePending) setNotice("Hasil ujian tersimpan. Nomor sertifikat belum terbit. Petugas berizin dapat menerbitkannya dari daftar ujian.");
      await refresh();
      releaseRequestId(signature, clientRequestId);
      setCompleteSession(null);
    } catch (saveError: any) { setError(toERPUserMessage(saveError, "Perubahan sesi belum dapat disimpan.")); }
    finally { setSaving(false); }
  };

  const submitResult = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!completeSession) return;
    if (kind === "exam" && rubrics === null) { setError("Rubrik ujian belum dapat diperiksa."); return; }
    if (kind === "exam" && activeRubric) {
      if (Object.values(componentScores).some((value) => !value.trim())) { setError("Semua nilai komponen wajib diisi."); return; }
      const scores = { tajwid: Number(componentScores.tajwid), makhraj: Number(componentScores.makhraj), kelancaran: Number(componentScores.kelancaran) };
      try { calculateExamResult(scores, activeRubric); } catch (problem) { setError(toERPUserMessage(problem, "Nilai komponen tidak valid.")); return; }
      await mutateStatus(completeSession, "completed", null, null, resultForm.notes, scores); return;
    }
    const score = Number(resultForm.score);
    if (!Number.isFinite(score) || score < 0 || score > 100) { setError("Nilai ujian harus berada antara 0 sampai 100."); return; }
    await mutateStatus(completeSession, "completed", score, resultForm.outcome, resultForm.notes);
  };

  const title = kind === "talaqqi" ? "Jadwal Talaqqi" : "Jadwal Munaqasyah";
  const statusLabel = (session: Session) => session.status === "completed" ? "Selesai" : session.status === "cancelled" ? "Dibatalkan" : "Terjadwal";

  return (
    <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-slate-900">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div><h2 className="flex items-center gap-2 text-lg font-semibold text-slate-900 dark:text-white"><CalendarClock className="h-5 w-5 text-emerald-600" />{title}</h2><p className="mt-1 text-sm text-slate-500">Jadwal dan hasil disimpan untuk pesantren ini setelah penempatan santri dan pengampu diperiksa.</p></div>
        <div className="flex gap-2">
          <button type="button" onClick={() => void refresh().catch(() => undefined)} aria-label="Muat ulang jadwal" className="rounded-lg border border-slate-200 p-2 text-slate-500 hover:bg-slate-50 dark:border-white/10 dark:hover:bg-white/5"><RefreshCw className="h-4 w-4" /></button>
          {canManage && <button type="button" disabled={!eligibleStudents.length && !rosterHasMore} onClick={() => { setError(""); setCreateOpen(true); }} className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"><Plus className="h-4 w-4" /> Jadwalkan</button>}
        </div>
      </div>
      {error && <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-200">{error}</div>}
      {notice && <div role="status" className="rounded-lg border border-amber-500/40 px-3 py-2 text-sm">{notice}</div>}
      {kind === "exam" && canManageRubrics && rubrics && <TahfidzExamRubrics key={rubrics.map((r) => r.id).join(",")} rubrics={rubrics} onSave={saveRubric} />}
      {loading ? <div role="status" className="flex items-center justify-center gap-2 p-10 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> Memuat jadwal pesantren…</div>
        : sessions.length ? <><div className="grid gap-3">{sessions.map((session) => <article key={session.id} className="flex flex-col gap-4 rounded-xl border border-slate-200 p-4 dark:border-white/10 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><h3 className="font-semibold text-slate-900 dark:text-white">{session.studentName}</h3><span className="text-xs text-slate-500">{session.nis || "—"}</span><span className={`rounded-full px-2.5 py-1 text-xs font-medium ${session.status === "completed" ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300" : session.status === "cancelled" ? "bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300" : "bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-200"}`}>{statusLabel(session)}</span></div>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{formatTenantDateTime(session.scheduledAt, timeZone)} ({timeZone}) · {session.durationMinutes} menit · {session.halaqahName}</p>
            <p className="mt-1 text-sm text-slate-500">{kind === "exam" ? `${session.examType === "tasmi" ? "Tasmi'" : "Munaqasyah"} juz ${session.juzStart}–${session.juzEnd}` : session.focus} · Pengampu: {session.teacherName}</p>
            {session.status === "completed" && kind === "exam" && <p className="mt-1 text-sm font-medium text-emerald-700 dark:text-emerald-300">Nilai {session.score} · {session.predicate ? EXAM_PREDICATES[session.predicate as keyof typeof EXAM_PREDICATES] : session.outcome === "pass" ? "Lulus" : "Ujian ulang"}{session.notes ? ` · ${session.notes}` : ""}</p>}
            {session.status === "completed" && kind === "talaqqi" && session.notes && <p className="mt-1 text-sm text-slate-500">Catatan: {session.notes}</p>}
          </div>
          {canPrint && canPrintTahfidzCertificate(session) && <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => setCertificateSession(session)} className="rounded-lg border border-emerald-500 px-3 py-2 text-sm font-semibold text-emerald-700 dark:text-emerald-300">{session.certificateNumber ? "Sertifikat" : "Pratinjau sertifikat"}</button>
            {canIssue && canPrint && !session.certificateNumber && <button type="button" disabled={saving} onClick={() => void issueCertificate(session)} className="rounded-lg border border-emerald-500 px-3 py-2 text-sm font-semibold text-emerald-700 disabled:opacity-50 dark:text-emerald-300">Terbitkan nomor sertifikat</button>}
          </div>}
          {canManage && session.status === "scheduled" && <div className="flex shrink-0 gap-2"><button type="button" disabled={saving} onClick={() => { setError(""); setCompleteSession(session); setComponentScores({ tajwid: "", makhraj: "", kelancaran: "" }); setResultForm({ score: "", outcome: "pass", notes: "" }); }} className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 px-3 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-50 disabled:opacity-50 dark:border-emerald-500/20 dark:text-emerald-300 dark:hover:bg-emerald-950/30"><CheckCircle2 className="h-4 w-4" /> Selesaikan</button><button type="button" disabled={saving} onClick={() => { if (window.confirm("Batalkan jadwal ini?")) void mutateStatus(session, "cancelled"); }} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/5">Batalkan</button></div>}
        </article>)}</div>{hasMoreSessions && <div className="flex justify-center"><button type="button" onClick={() => void loadMoreSessions()} disabled={loadingMoreSessions} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-wait disabled:opacity-60 dark:border-white/10 dark:text-slate-200 dark:hover:bg-white/5">{loadingMoreSessions && <Loader2 className="h-4 w-4 animate-spin" />}{loadingMoreSessions ? "Memuat sesi…" : "Muat sesi berikutnya"}</button></div>}</>
        : <div className="rounded-xl border border-dashed border-slate-300 p-10 text-center dark:border-white/15"><ClipboardCheck className="mx-auto h-8 w-8 text-slate-300" /><p className="mt-3 font-medium text-slate-800 dark:text-slate-200">Belum ada {kind === "talaqqi" ? "jadwal talaqqi" : "jadwal munaqasyah"}</p><p className="mt-1 text-sm text-slate-500">Tidak ada data contoh yang dimasukkan otomatis.</p></div>}

      {certificateSession && canPrint && <TahfidzCertificate session={certificateSession} institution={user?.tenantName || "Pesantren"} timeZone={timeZone} onClose={() => setCertificateSession(null)} />}
      {createOpen && <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"><form onSubmit={submitCreate} className="w-full max-w-xl rounded-xl border border-slate-200 bg-white shadow-xl dark:border-white/10 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 p-5 dark:border-white/10"><div><h3 className="font-semibold text-slate-900 dark:text-white">{title} baru</h3><p className="mt-1 text-xs text-slate-500">Setiap jadwal diperiksa agar tidak bertabrakan dengan jadwal pengampu.</p></div><button type="button" onClick={() => setCreateOpen(false)} aria-label="Tutup" className="rounded-md p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10"><X className="h-5 w-5" /></button></div>
        <div className="grid gap-4 p-5 sm:grid-cols-2">
          <div className="sm:col-span-2"><span className="text-sm font-medium text-slate-700 dark:text-slate-200">Santri dan halaqah</span><TahfidzStudentSearchSelect
            key={`${user?.tenantId || ""}:${user?.uid || ""}:${role}`}
            scopeKey={`${user?.tenantId || ""}:${user?.uid || ""}:${role}`}
            searchStudents={searchTahfidzSessionRoster}
            initialStudents={eligibleStudents}
            selectedStudentId={form.studentId}
            selectedStudent={eligibleStudents.find((student) => student.id === form.studentId) || selectedRosterStudent}
            filterStudent={(student) => Boolean(halaqahs.find((halaqah) => halaqah.id === student.halaqahId)?.ustadzUserId)}
            onSelect={(student) => { setSelectedRosterStudent(student); setForm((current) => ({ ...current, studentId: String(student?.id || "") })); }}
            disabled={saving}
          />{rosterHasMore && <button type="button" onClick={onLoadMoreRoster} disabled={rosterLoadingMore} className="mt-1 text-xs font-semibold text-emerald-700 underline underline-offset-2 disabled:opacity-50 dark:text-emerald-300">{rosterLoadingMore ? "Memuat santri…" : "Santri belum terlihat? Muat halaman berikutnya"}</button>}</div>
          <label className="text-sm font-medium text-slate-700 dark:text-slate-200">Tanggal dan waktu ({timeZone})<input required type="datetime-local" value={form.scheduledAt} onChange={(event) => setForm({ ...form, scheduledAt: event.target.value })} className="mt-1.5 w-full rounded-lg border border-slate-200 bg-transparent p-2.5 text-sm dark:border-white/10" /></label>
          <label className="text-sm font-medium text-slate-700 dark:text-slate-200">Durasi (menit)<input required type="number" min="15" max="240" step="15" value={form.durationMinutes} onChange={(event) => setForm({ ...form, durationMinutes: event.target.value })} className="mt-1.5 w-full rounded-lg border border-slate-200 bg-transparent p-2.5 text-sm dark:border-white/10" /></label>
          {kind === "exam" && <><label className="text-sm font-medium text-slate-700 dark:text-slate-200">Jenis ujian<select value={form.examType} onChange={(event) => setForm({ ...form, examType: event.target.value })} className="mt-1.5 w-full rounded-lg border border-slate-200 bg-transparent p-2.5 text-sm dark:border-white/10"><option value="munaqasyah">Munaqasyah</option><option value="tasmi">Tasmi'</option></select></label><div className="grid grid-cols-2 gap-3"><label className="text-sm font-medium text-slate-700 dark:text-slate-200">Juz mulai<input required type="number" min="1" max="30" value={form.juzStart} onChange={(event) => setForm({ ...form, juzStart: event.target.value })} className="mt-1.5 w-full rounded-lg border border-slate-200 bg-transparent p-2.5 text-sm dark:border-white/10" /></label><label className="text-sm font-medium text-slate-700 dark:text-slate-200">Juz akhir<input required type="number" min={form.juzStart} max="30" value={form.juzEnd} onChange={(event) => setForm({ ...form, juzEnd: event.target.value })} className="mt-1.5 w-full rounded-lg border border-slate-200 bg-transparent p-2.5 text-sm dark:border-white/10" /></label></div></>}
          <label className="text-sm font-medium text-slate-700 dark:text-slate-200 sm:col-span-2">{kind === "exam" ? "Fokus / catatan ujian (opsional)" : "Fokus talaqqi"}<textarea required={kind === "talaqqi"} maxLength={500} value={form.focus} onChange={(event) => setForm({ ...form, focus: event.target.value })} placeholder={kind === "exam" ? `Ujian juz ${form.juzStart}–${form.juzEnd}` : "Contoh: makharijul huruf dan ghunnah"} className="mt-1.5 min-h-20 w-full rounded-lg border border-slate-200 bg-transparent p-2.5 text-sm dark:border-white/10" /></label>
        </div>
        <div className="flex justify-end gap-2 border-t border-slate-200 p-4 dark:border-white/10"><button type="button" onClick={() => { setCreateOpen(false); setSelectedRosterStudent(null); setForm((current) => ({ ...current, studentId: "" })); }} className="rounded-lg border border-slate-200 px-4 py-2 text-sm dark:border-white/10">Batal</button><button type="submit" disabled={saving || !form.studentId} className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">{saving ? "Menyimpan…" : "Simpan jadwal"}</button></div>
      </form></div>}

      {completeSession && <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"><form onSubmit={submitResult} className="w-full max-w-md rounded-xl border border-slate-200 bg-white shadow-xl dark:border-white/10 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 p-5 dark:border-white/10"><div><h3 className="font-semibold text-slate-900 dark:text-white">Selesaikan sesi</h3><p className="mt-1 text-xs text-slate-500">{completeSession.studentName} · {kind === "exam" ? "Ujian" : "Talaqqi"}</p></div><button type="button" onClick={() => setCompleteSession(null)} aria-label="Tutup" className="rounded-md p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10"><X className="h-5 w-5" /></button></div>
        <div className="grid gap-4 p-5">{kind === "exam" && activeRubric && <>
          {(Object.keys(EXAM_COMPONENTS) as Array<keyof ExamScores>).map((key) => <label key={key} className="text-sm font-medium">{EXAM_COMPONENTS[key]} (bobot {activeRubric.weights[key]}%)
            <input required type="number" min="0" max="100" step="0.01" value={componentScores[key]} onChange={(event) => setComponentScores({ ...componentScores, [key]: event.target.value })} className="mt-1.5 w-full rounded-lg border border-slate-200 bg-transparent p-2.5 text-sm dark:border-white/10" /></label>)}
          <p className="text-sm text-slate-500">{(() => {
            if (Object.values(componentScores).some((v) => !v.trim())) return "Nilai akhir dihitung dari komponen.";
            try {
              const result = calculateExamResult({ tajwid: Number(componentScores.tajwid), makhraj: Number(componentScores.makhraj), kelancaran: Number(componentScores.kelancaran) }, activeRubric);
              return "Nilai akhir " + result.score.toLocaleString("id-ID") + " · " + EXAM_PREDICATES[result.predicate];
            } catch { return "Nilai komponen belum valid."; }
          })()}</p>
        </>}{kind === "exam" && !activeRubric && <><label className="text-sm font-medium text-slate-700 dark:text-slate-200">Nilai (0–100)<input required type="number" min="0" max="100" step="0.01" value={resultForm.score} onChange={(event) => setResultForm({ ...resultForm, score: event.target.value })} className="mt-1.5 w-full rounded-lg border border-slate-200 bg-transparent p-2.5 text-sm dark:border-white/10" /></label><label className="text-sm font-medium text-slate-700 dark:text-slate-200">Keputusan<select value={resultForm.outcome} onChange={(event) => setResultForm({ ...resultForm, outcome: event.target.value })} className="mt-1.5 w-full rounded-lg border border-slate-200 bg-transparent p-2.5 text-sm dark:border-white/10"><option value="pass">Lulus</option><option value="retest">Ujian ulang</option></select></label></>}
          <label className="text-sm font-medium text-slate-700 dark:text-slate-200">Catatan (opsional)<textarea maxLength={2000} value={resultForm.notes} onChange={(event) => setResultForm({ ...resultForm, notes: event.target.value })} className="mt-1.5 min-h-24 w-full rounded-lg border border-slate-200 bg-transparent p-2.5 text-sm dark:border-white/10" /></label>
        </div><div className="flex justify-end gap-2 border-t border-slate-200 p-4 dark:border-white/10"><button type="button" onClick={() => setCompleteSession(null)} className="rounded-lg border border-slate-200 px-4 py-2 text-sm dark:border-white/10">Batal</button><button type="submit" disabled={saving} className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">{saving ? "Menyimpan…" : "Tandai selesai"}</button></div>
      </form></div>}
    </section>
  );
}
