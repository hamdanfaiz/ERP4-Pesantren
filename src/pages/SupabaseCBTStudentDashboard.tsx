import { toERPUserMessage } from "../utils/userMessages";
import { displayCbtQuestionText } from "../utils/cbtQuestionText";
import { areCbtAnswerSnapshotsEqual, createCbtAnswerSyncQueue, flushCbtAnswerSnapshot } from "../lib/cbtAnswerSync";
import { withCbtRequestTimeout } from "../lib/cbtRequestTimeout";
import { offlineDeviceEnabled, type OfflineScope } from "../lib/offlineOutbox";
import { clearCbtDraft, loadCbtDraft, openCbtDraftTab, resolveCbtDraft, saveCbtDraft, type CbtDraftTab } from "../lib/offlineCbtDraft";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { AlertCircle, CheckCircle2, ChevronLeft, ChevronRight, Clock, Loader2, Play, RefreshCw, ShieldCheck, Send } from "lucide-react";
import { getAccessToken } from "../authSession";
import { useAuth } from "../contexts/AuthContext";
import { isRolePermissionAllowed } from "../rbac";
import { DEFAULT_TENANT_TIME_ZONE, formatTenantDateTime } from "../lib/tenantTimeZone";

type AssignedExam = {
  assignmentId: string; id: string; title: string; subject: string; grade: string; startsAt: string; endsAt: string;
  durationMinutes: number; status: string; attemptId: string | null; attemptExpiresAt: string | null;
  score: number | null; passed: boolean | null; submittedAt: string | null;
};
type Question = { id: string; text: string; options: string[] };
type Attempt = {
  attemptId: string; examId: string; title: string; startsAt: string; expiresAt: string; serverNow: string;
  expired: boolean; submitted: boolean; questions: Question[]; answers: Record<string, number>;
};
type AnswerSyncState = "pending" | "saving" | "saved" | "unsaved";

class CbtRequestError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}
const isCbtSnapshotConflict = (cause: unknown) => cause instanceof CbtRequestError
  && cause.status === 409 && cause.message.startsWith("Jawaban berubah di perangkat lain.");

async function requestCbt(path: string, init: RequestInit = {}) {
  const token = await getAccessToken();
  if (!token) throw new Error("Sesi Anda telah berakhir. Silakan masuk kembali.");
  const headers = new Headers(init.headers || {});
  headers.set("Authorization", "Bearer " + token);
  headers.set("Accept", "application/json");
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  const { response, result } = await withCbtRequestTimeout(async (signal) => {
    const response = await fetch(path, { ...init, headers, cache: "no-store", signal });
    const result = await response.json().catch(() => ({}));
    return { response, result };
  }, init.signal);
  if (!response.ok) throw new CbtRequestError(result.error || "Layanan ujian belum dapat diproses.", response.status);
  return result;
}

export function SupabaseCBTStudentDashboard() {
  const { role, user } = useAuth();
  const canStartExam = isRolePermissionAllowed(role, "cbt.action.start-exam", user?.modulePermissions);
  const canSaveAnswer = isRolePermissionAllowed(role, "cbt.action.save-answer", user?.modulePermissions);
  const canSubmitExam = isRolePermissionAllowed(role, "cbt.action.submit-exam", user?.modulePermissions);
  const canTakeExam = canStartExam && canSaveAnswer && canSubmitExam;
  const tenantTimeZone = user?.tenantTimeZone || DEFAULT_TENANT_TIME_ZONE;
  const [exams, setExams] = useState<AssignedExam[]>([]);
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [currentIndex, setCurrentIndex] = useState(0);
  const [timeLeft, setTimeLeft] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [confirmSubmit, setConfirmSubmit] = useState(false);
  const [answerSyncState, setAnswerSyncState] = useState<AnswerSyncState>("saved");
  const submitLock = useRef(false);
  const answerSaveQueue = useRef(createCbtAnswerSyncQueue());
  const latestAnswers = useRef<Record<string, number>>({});
  const restoreComplete = useRef(false);
  const attemptDeadline = useRef(0);
  const conflict = useRef(false);
  const [hasConflict, setHasConflict] = useState(false);
  const draftTab = useRef<CbtDraftTab | null>(null);
  const draftContext = useRef<{ scope: OfflineScope; attemptId: string; tabId: string; validUntil: number } | null>(null);
  const draftWrites = useRef<Promise<void>>(Promise.resolve());
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; draftTab.current?.close(); draftTab.current = null; };
  }, []);
  const queueDraft = (base: Readonly<Record<string, number>>, values: Record<string, number> | null) => {
    const context = draftContext.current;
    if (!context) return Promise.resolve();
    const stableBase = { ...base }, stableValues = values && { ...values };
    const operation = draftWrites.current.then(() => stableValues
      ? saveCbtDraft(context.scope, context.attemptId, context.tabId, stableBase, stableValues, context.validUntil)
      : clearCbtDraft(context.scope, context.attemptId, context.tabId));
    // Local storage failures must not prevent online submission.
    draftWrites.current = operation.catch(() => {});
    return draftWrites.current;
  };

  const refresh = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const result = await requestCbt("/api/cbt/student");
      setExams(Array.isArray(result.exams) ? result.exams : []);
    } catch (cause: any) { setExams([]); setError(toERPUserMessage(cause, "Daftar ujian belum dapat dimuat.")); }
    finally { setLoading(false); }
  }, [user?.tenantId, user?.uid]);

  useEffect(() => {
    void refresh();
    const timer = setInterval(() => void refresh(), 60_000);
    return () => clearInterval(timer);
  }, [refresh]);

  const startExam = async (examId: string) => {
    setBusy(true); setError(""); setNotice(""); setConfirmSubmit(false); restoreComplete.current = false;
    try {
      const requestStartedAt = performance.now();
      const result = await requestCbt("/api/cbt/exams/" + encodeURIComponent(examId) + "/start", { method: "POST" });
      const responseReceivedAt = performance.now();
      const nextAttempt = result as Attempt;
      const serverNow = Date.parse(nextAttempt.serverNow);
      const expiresAt = Date.parse(nextAttempt.expiresAt);
      if (!Number.isFinite(serverNow) || !Number.isFinite(expiresAt)) {
        throw new Error("Waktu ujian tidak valid. Silakan muat ulang ujian.");
      }
      const remainingMs = Math.max(0, expiresAt - serverNow - (responseReceivedAt - requestStartedAt));
      attemptDeadline.current = responseReceivedAt + remainingMs;
      const restoredAnswers = { ...(nextAttempt.answers || {}) };
      await answerSaveQueue.current.reset(restoredAnswers);
      conflict.current = false;
      setHasConflict(false);
      draftContext.current = null;
      const scope = user?.tenantId && user?.uid ? { tenantId: user.tenantId, actorId: user.uid } : null;
      let draftResolution: ReturnType<typeof resolveCbtDraft> = { state: "none" };
      if (scope && canTakeExam && remainingMs > 0 && offlineDeviceEnabled(scope)) {
        if (!draftTab.current) {
          const tab = await openCbtDraftTab();
          if (!mounted.current) { tab?.close(); return; }
          draftTab.current = tab;
        }
        if (draftTab.current) {
          draftContext.current = { scope, attemptId: nextAttempt.attemptId, tabId: draftTab.current.id, validUntil: Date.now() + remainingMs };
          try {
            await draftWrites.current;
            draftResolution = resolveCbtDraft(restoredAnswers, await loadCbtDraft(scope, nextAttempt.attemptId, draftTab.current.id));
          } catch { /* Online operation remains available if local storage fails. */ }
        }
      }
      const localAnswers = draftResolution.state === "restore" || draftResolution.state === "conflict"
        ? draftResolution.answers : restoredAnswers;
      if (draftResolution.state === "conflict") { conflict.current = true; setHasConflict(true); }
      if (draftResolution.state === "synced") void queueDraft(restoredAnswers, null);
      latestAnswers.current = localAnswers;
      setAttempt(nextAttempt);
      setAnswers(localAnswers);
      setCurrentIndex(0);
      setTimeLeft(Math.ceil(remainingMs / 1000));
      setAnswerSyncState(conflict.current ? "unsaved" : draftResolution.state === "restore" ? "pending" : "saved");
      restoreComplete.current = true;
      if (nextAttempt.expired || remainingMs <= 0) {
        await submitAttempt(nextAttempt.attemptId, true);
      }
    } catch (cause: any) { setError(toERPUserMessage(cause, "Ujian tidak dapat dimulai.")); }
    finally { setBusy(false); }
  };

  const persistAnswersInOrder = (attemptId: string, snapshot: Record<string, number>) => {
    const stableSnapshot = { ...snapshot };
    const save = answerSaveQueue.current.enqueue(stableSnapshot, async (orderedSnapshot) => {
      if (conflict.current) throw new CbtRequestError("Jawaban berubah di perangkat lain.", 409);
      setAnswerSyncState("saving");
      try {
        return await requestCbt("/api/cbt/attempts/" + encodeURIComponent(attemptId) + "/answers", {
          method: "PUT", body: JSON.stringify({ answers: orderedSnapshot, expectedAnswers: answerSaveQueue.current.getPersisted() }),
        });
      } catch (cause) {
        if (isCbtSnapshotConflict(cause)) {
          conflict.current = true;
          setHasConflict(true);
        }
        throw cause;
      }
    });
    void save.then(() => {
      if (areCbtAnswerSnapshotsEqual(latestAnswers.current, stableSnapshot)) setAnswerSyncState("saved");
      void queueDraft(answerSaveQueue.current.getPersisted(),
        areCbtAnswerSnapshotsEqual(latestAnswers.current, stableSnapshot) ? null : latestAnswers.current);
    }, () => {
      if (areCbtAnswerSnapshotsEqual(latestAnswers.current, stableSnapshot)) setAnswerSyncState("unsaved");
    });
    return save;
  };

  const updateAnswer = (questionId: string, optionIndex: number) => {
    if (submitLock.current || conflict.current) return;
    const nextAnswers = { ...latestAnswers.current, [questionId]: optionIndex };
    latestAnswers.current = nextAnswers;
    setAnswers(nextAnswers);
    void queueDraft(answerSaveQueue.current.getPersisted(), nextAnswers);
    setAnswerSyncState("pending");
    setError("");
  };

  const submitAttempt = async (attemptId = attempt?.attemptId || "", automatic = false) => {
    if (!attemptId || submitLock.current || conflict.current) return;
    submitLock.current = true; setBusy(true); setError(""); setNotice("");
    try {
      const finalAnswers = { ...latestAnswers.current };
      const answersPersisted = await flushCbtAnswerSnapshot(
        answerSaveQueue.current,
        finalAnswers,
        async (orderedSnapshot) => {
          setAnswerSyncState("saving");
          return requestCbt("/api/cbt/attempts/" + encodeURIComponent(attemptId) + "/answers", {
            method: "PUT", body: JSON.stringify({ answers: orderedSnapshot, expectedAnswers: answerSaveQueue.current.getPersisted() }),
          });
        },
        () => performance.now() < attemptDeadline.current,
      );
      setAnswerSyncState(answersPersisted ? "saved" : "unsaved");
      const result = await requestCbt("/api/cbt/attempts/" + encodeURIComponent(attemptId) + "/submit", {
        method: "POST", body: JSON.stringify({ expectedAnswers: answerSaveQueue.current.getPersisted() }),
      });
      await queueDraft(answerSaveQueue.current.getPersisted(), null);
      draftContext.current = null;
      const syncWarning = answersPersisted ? "" : " Perubahan terakhir belum tersinkron; nilai dihitung dari jawaban yang tersimpan.";
      setNotice((automatic ? "Waktu habis. Ujian dikumpulkan otomatis." : "Ujian selesai.")
        + syncWarning + " Nilai " + Number(result.score || 0) + " — " + (result.passed ? "Lulus." : "Belum lulus."));
      setAttempt(null); setAnswers({}); setConfirmSubmit(false); attemptDeadline.current = 0;
      latestAnswers.current = {};
      await answerSaveQueue.current.reset({});
      setAnswerSyncState("saved");
      await refresh();
    } catch (cause: any) {
      if (isCbtSnapshotConflict(cause)) {
        conflict.current = true;
        setHasConflict(true);
      }
      setError(toERPUserMessage(cause, "Jawaban belum dapat dikumpulkan."));
    }
    finally { setBusy(false); submitLock.current = false; }
  };

  useEffect(() => {
    if (!attempt || !restoreComplete.current || !attempt.attemptId || busy || performance.now() >= attemptDeadline.current) return;
    const saveTimer = setTimeout(() => {
      if (performance.now() >= attemptDeadline.current) {
        setAnswerSyncState(answerSaveQueue.current.isPersisted(answers) ? "saved" : "unsaved");
        return;
      }
      void persistAnswersInOrder(attempt.attemptId, answers)
        .catch((cause: any) => setError(toERPUserMessage(cause, "Jawaban belum tersinkron.")));
    }, 250);
    return () => clearTimeout(saveTimer);
  }, [answers, attempt?.attemptId, attempt?.expiresAt, busy]);

  useEffect(() => {
    if (!attempt || answerSyncState !== "unsaved" || hasConflict) return;
    const retry = () => {
      if (submitLock.current || conflict.current || performance.now() >= attemptDeadline.current) return;
      void persistAnswersInOrder(attempt.attemptId, latestAnswers.current).catch(() => {});
    };
    const timer = window.setInterval(retry, 5000);
    window.addEventListener("online", retry);
    return () => { clearInterval(timer); window.removeEventListener("online", retry); };
  }, [attempt?.attemptId, answerSyncState, hasConflict]);

  useEffect(() => {
    if (!attempt) return;
    const timer = setInterval(() => {
      const remaining = Math.max(0, Math.ceil((attemptDeadline.current - performance.now()) / 1000));
      setTimeLeft(remaining);
      if (remaining === 0 && !submitLock.current) void submitAttempt(attempt.attemptId, true);
    }, 1000);
    return () => clearInterval(timer);
  }, [attempt?.attemptId, attempt?.expiresAt, answers]);

  const currentQuestion = attempt?.questions[currentIndex];
  const answeredCount = Object.keys(answers).length;
  const formatTime = (value: number) => {
    const hours = Math.floor(value / 3600), minutes = Math.floor((value % 3600) / 60), seconds = value % 60;
    return [hours, minutes, seconds].map((part) => String(part).padStart(2, "0")).join(":");
  };
  const canStart = (exam: AssignedExam) => {
    if (exam.status === "completed" || exam.submittedAt || exam.status === "missed") return false;
    if (exam.attemptId) return true;
    const now = Date.now();
    return exam.status === "assigned" && now >= Date.parse(exam.startsAt) && now < Date.parse(exam.endsAt);
  };

  if (role !== "Santri") return <div className="mx-auto max-w-3xl rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-900 dark:border-amber-400/20 dark:bg-amber-400/10 dark:text-amber-100">Portal pengerjaan ujian ini hanya tersedia untuk akun Santri yang tertaut ke daftar santri pesantren.</div>;

  if (attempt && currentQuestion) return <main className="fixed inset-0 z-50 flex flex-col bg-slate-50 font-sans dark:bg-slate-950">
    <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-4 shadow-sm dark:border-white/10 dark:bg-slate-900 sm:px-7">
      <div><div className="text-xs font-semibold text-indigo-700 dark:text-indigo-300">{attempt.title}</div><h1 className="mt-1 text-lg font-bold text-slate-900 dark:text-white">Soal {currentIndex + 1} dari {attempt.questions.length}</h1></div>
      <div className={"flex items-center gap-2 rounded-xl border px-3 py-2 font-mono text-lg font-bold " + (timeLeft < 300 ? "border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-400/20 dark:bg-rose-400/10 dark:text-rose-200" : "border-slate-200 text-slate-700 dark:border-white/10 dark:text-slate-200")}><Clock className="h-4 w-4" />{formatTime(timeLeft)}</div>
    </header>
    {error && <div role="alert" className="m-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800 dark:border-rose-400/20 dark:bg-rose-400/10 dark:text-rose-200">{error}</div>}
    {hasConflict && <div role="alert" className="m-4 rounded-xl border border-amber-400/30 bg-amber-400/10 p-3 text-sm">
      Jawaban telah berubah di perangkat lain. Periksa jawaban yang tersimpan sebelum melanjutkan.
      <button type="button" className="ml-3 font-semibold underline" onClick={() => {
        if (window.confirm("Muat jawaban terakhir? Perubahan yang belum tersimpan di tab ini akan diganti.")) {
          void queueDraft(answerSaveQueue.current.getPersisted(), null).then(() => startExam(attempt.examId));
        }
      }}>Muat jawaban terakhir</button>
    </div>}
    <section className="mx-auto w-full max-w-4xl flex-1 overflow-y-auto p-4 sm:p-8">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500"><span>{answeredCount} jawaban dipilih</span><span role="status" aria-live="polite">{answerSyncState === "pending" ? "Menunggu penyimpanan…" : answerSyncState === "saving" ? "Menyimpan jawaban…" : answerSyncState === "unsaved" ? "Perubahan terakhir belum tersinkron" : "Jawaban tersimpan"}</span><span>{attempt.questions.length} soal</span></div>
      <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-slate-900 sm:p-8">
        <div className="whitespace-pre-wrap text-base leading-7 text-slate-900 dark:text-white">{displayCbtQuestionText(currentQuestion.text)}</div>
        {canSaveAnswer ? <div className="mt-6 space-y-3">{currentQuestion.options.map((option, index) => <label key={index} className={"flex cursor-pointer items-start gap-3 rounded-xl border p-4 text-sm transition " + (answers[currentQuestion.id] === index ? "border-indigo-500 bg-indigo-50 text-indigo-950 dark:bg-indigo-400/10 dark:text-indigo-100" : "border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-white/10 dark:text-slate-200 dark:hover:bg-white/5")}><input type="radio" name={currentQuestion.id} checked={answers[currentQuestion.id] === index} disabled={busy} onChange={() => updateAnswer(currentQuestion.id, index)} />{displayCbtQuestionText(option)}</label>)}</div> : <p role="note" className="mt-6 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-400/20 dark:bg-amber-400/10 dark:text-amber-100">Akses untuk menyimpan jawaban tidak diberikan kepada akun ini.</p>}
      </article>
    </section>
    <footer className="border-t border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-slate-900">
      <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-3">
        <button type="button" onClick={() => setCurrentIndex((index) => Math.max(0, index - 1))} disabled={currentIndex === 0} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold disabled:opacity-40 dark:border-white/10 dark:text-slate-200"><ChevronLeft className="h-4 w-4" />Sebelumnya</button>
        <div className="flex flex-wrap gap-2">{attempt.questions.map((question, index) => <button key={question.id} type="button" onClick={() => setCurrentIndex(index)} aria-label={"Buka soal " + (index + 1)} className={"h-8 w-8 rounded-lg text-xs font-bold " + (currentIndex === index ? "bg-indigo-700 text-white" : answers[question.id] !== undefined ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-400/10 dark:text-emerald-200" : "bg-slate-100 text-slate-600 dark:bg-white/5 dark:text-slate-300")}>{index + 1}</button>)}</div>
        {currentIndex + 1 < attempt.questions.length ? <button type="button" onClick={() => setCurrentIndex((index) => Math.min(attempt.questions.length - 1, index + 1))} className="inline-flex items-center gap-2 rounded-xl bg-indigo-700 px-4 py-2.5 text-sm font-semibold text-white"><span>Berikutnya</span><ChevronRight className="h-4 w-4" /></button> : canSubmitExam ? confirmSubmit ? <div className="flex gap-2"><button type="button" onClick={() => setConfirmSubmit(false)} className="rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-white/10 dark:text-slate-200">Batal</button><button type="button" onClick={() => void submitAttempt()} disabled={busy} className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"><Send className="h-4 w-4" />Kumpulkan</button></div> : <button type="button" onClick={() => setConfirmSubmit(true)} className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white"><Send className="h-4 w-4" />Selesai</button> : <span role="note" className="text-xs text-amber-700 dark:text-amber-200">Izin mengumpulkan ujian tidak tersedia.</span>}
      </div>
    </footer>
  </main>;

  return <main className="mx-auto max-w-5xl space-y-6 p-4 sm:p-7">
    <header><div className="mb-2 inline-flex items-center gap-2 rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-800 dark:bg-indigo-400/10 dark:text-indigo-200"><ShieldCheck className="h-3.5 w-3.5" />Data pesantren</div><h1 className="text-2xl font-bold text-slate-900 dark:text-white">Ujian Saya</h1><p className="mt-1 text-sm text-slate-500">Jadwal dan jawaban ujian terhubung dengan akun santri Anda.</p></header>
    <div className="rounded-2xl border border-sky-200 bg-sky-50 p-4 text-sm text-sky-900 dark:border-sky-400/20 dark:bg-sky-400/10 dark:text-sky-100">Hanya ujian yang ditugaskan kepada Anda yang ditampilkan. Jawaban diperiksa setelah ujian dikumpulkan.</div>
    {error && <div role="alert" className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800 dark:border-rose-400/20 dark:bg-rose-400/10 dark:text-rose-200"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />{error}</div>}
    {notice && <div role="status" className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800 dark:border-emerald-400/20 dark:bg-emerald-400/10 dark:text-emerald-200"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />{notice}</div>}
    {loading ? <div role="status" className="flex justify-center gap-2 rounded-2xl border border-slate-200 bg-white p-10 text-sm text-slate-500 dark:border-white/10 dark:bg-slate-900"><Loader2 className="h-4 w-4 animate-spin" />Memuat jadwal ujian…</div> : exams.length ? <div className="grid gap-4 sm:grid-cols-2">{exams.map((exam) => {
      const now = Date.now(), start = Date.parse(exam.startsAt), end = Date.parse(exam.endsAt);
      const isSubmitted = Boolean(exam.submittedAt);
      const available = canStart(exam);
      const statusText = isSubmitted ? "Selesai" : exam.status === "in_progress" ? "Sedang dikerjakan" : exam.status === "completed" ? "Selesai" : now < start ? "Terjadwal" : now >= end ? "Jendela berakhir" : "Tersedia";
      return <article key={exam.assignmentId} className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-slate-900">
        <div className="flex items-start justify-between gap-3"><div><h2 className="font-semibold text-slate-900 dark:text-white">{exam.title}</h2><p className="mt-1 text-sm text-slate-500">{exam.subject} · {exam.grade}</p></div><span className="rounded-lg bg-slate-100 px-2 py-1 text-xs text-slate-600 dark:bg-white/5 dark:text-slate-300">{statusText}</span></div>
        <div className="mt-4 space-y-1 text-xs text-slate-500"><p>Mulai: {formatTenantDateTime(exam.startsAt, tenantTimeZone)}</p><p>Batas sesi: {formatTenantDateTime(exam.endsAt, tenantTimeZone)}</p><p>Durasi: {exam.durationMinutes} menit</p></div>
        {isSubmitted && <div className="mt-4 rounded-xl bg-slate-50 p-3 text-sm dark:bg-white/5">Nilai: <strong>{exam.score}</strong> · {exam.passed ? "Lulus" : "Belum lulus"}</div>}
        <button type="button" onClick={() => void startExam(exam.id)} disabled={busy || !available || !canTakeExam} className={"mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50 " + (available && canTakeExam ? "bg-indigo-700 text-white hover:bg-indigo-800" : "border border-slate-200 text-slate-500 dark:border-white/10")}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}{canTakeExam ? exam.attemptId ? "Lanjutkan / kumpulkan" : "Mulai ujian" : "Akses ujian belum lengkap"}</button>
      </article>;
    })}</div> : <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500 dark:border-white/10 dark:bg-slate-900"><RefreshCw className="mx-auto mb-3 h-5 w-5 opacity-50" />Belum ada ujian yang ditugaskan untuk akun ini.</div>}
  </main>;
}
