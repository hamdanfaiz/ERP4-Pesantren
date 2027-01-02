import { useCallback, useEffect, useState } from "react";
import { Check, Clock3, LockKeyhole, X } from "lucide-react";
import { useAuth } from "../contexts/AuthContext";
import { formatTenantDateTime, normalizeTenantTimeZone } from "../lib/tenantTimeZone";
import { counselingConsentDisclosure } from "../lib/boardingCounselingConsent";
import { counselingServiceKindLabel } from "../lib/boardingCounselingServiceKind";
import { isRolePermissionAllowed } from "../rbac";
import {
  BoardingCounselingConsentRequest,
  BoardingCounselingHttpError,
  listSupabaseBoardingCounselingConsentRequests,
  listSupabaseBoardingCounselingSharedSummaries,
  respondSupabaseBoardingCounselingConsentRequest,
  type BoardingCounselingSharedSummary,
} from "../services/boardingCounselingApi";

const TOPIC_LABELS: Record<string, string> = {
  academic: "Akademik", adaptation: "Adaptasi", social: "Sosial", behavior: "Perilaku",
  family: "Keluarga", wellbeing: "Kesejahteraan", other: "Lainnya",
};

function userMessage(error: unknown) {
  if (error instanceof BoardingCounselingHttpError) return error.message;
  return "Permintaan persetujuan belum dapat diproses.";
}

function decisionLabel(value: BoardingCounselingConsentRequest["studentDecision"]) {
  return value === "approved" ? "Setuju" : value === "declined" ? "Tidak setuju" : value === "withdrawn" ? "Persetujuan ditarik" : "Menunggu";
}

export function SupabaseBoardingCounselingConsentInbox() {
  const { role, user } = useAuth();
  const timeZone = normalizeTenantTimeZone(user?.tenantTimeZone);
  const [requests, setRequests] = useState<BoardingCounselingConsentRequest[]>([]);
  const [summaries, setSummaries] = useState<BoardingCounselingSharedSummary[]>([]);
  const [summaryError, setSummaryError] = useState("");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const canRespond = isRolePermissionAllowed(role, "boarding.action.respond-counseling-consent", user?.modulePermissions);
  const isGuardian = role === "Walisantri";

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    setSummaryError("");
    try {
      const result = await listSupabaseBoardingCounselingConsentRequests();
      setRequests(result.requests);
    } catch (cause) {
      setError(userMessage(cause));
      setRequests([]);
    }
    try {
      const result = await listSupabaseBoardingCounselingSharedSummaries();
      setSummaries(result.summaries);
      setSummaryError("");
    } catch (cause) {
      setSummaries([]);
      setSummaryError(userMessage(cause));
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  const decide = async (request: BoardingCounselingConsentRequest, decision: "approved" | "declined" | "withdrawn") => {
    setBusyId(request.id); setError(""); setNotice("");
    try {
      await respondSupabaseBoardingCounselingConsentRequest(
        request.id, decision, request.consentTextVersion, crypto.randomUUID(),
      );
      setNotice(decision === "approved" ? "Persetujuan Anda telah dicatat." : decision === "declined"
        ? "Penolakan Anda telah dicatat. Sesi tidak dapat dicatat." : "Persetujuan Anda telah ditarik.");
      await refresh();
    } catch (cause) { setError(userMessage(cause)); }
    finally { setBusyId(""); }
  };

  return <section className="space-y-4" aria-labelledby="counseling-consent-title" aria-busy={loading}>
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h2 id="counseling-consent-title" className="text-xl font-semibold text-slate-900 dark:text-slate-100">Persetujuan Konseling</h2>
        <p className="mt-1 max-w-3xl text-sm text-slate-600 dark:text-slate-300">
          Persetujuan Santri dan Wali yang dipilih harus lengkap sebelum sesi dapat dicatat. Catatan konseling mentah tidak ditampilkan di portal ini.
        </p>
      </div>
      <button type="button" disabled={loading || Boolean(busyId)} onClick={() => void refresh()} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold disabled:opacity-50 dark:border-white/15">Muat ulang</button>
    </header>
    {notice && <p role="status" className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm text-emerald-900 dark:border-emerald-400/30 dark:bg-emerald-950/30 dark:text-emerald-100">{notice}</p>}
    {error && <p role="alert" className="rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-sm text-rose-900 dark:border-rose-400/30 dark:bg-rose-950/30 dark:text-rose-100">{error}</p>}
    {loading ? <p role="status" className="rounded-xl border border-slate-200 p-5 text-sm text-slate-600 dark:border-white/10 dark:text-slate-300">Memuat permintaan…</p>
      : requests.length === 0 ? <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600 dark:border-white/10 dark:bg-slate-900 dark:text-slate-300">Belum ada permintaan persetujuan konseling.</div>
        : <div className="grid gap-3">{requests.map((request) => {
          const ownDecision = isGuardian ? request.guardianDecision : request.studentDecision;
          const ownLabel = isGuardian ? "Wali" : "Santri";
          const disclosure = counselingConsentDisclosure(request);
          const mayDecide = canRespond && disclosure?.canDecide === true
            && request.status !== "declined" && request.status !== "consumed";
          return <article key={request.id} className="rounded-xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-slate-900">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="font-semibold text-slate-900 dark:text-slate-100">{isGuardian ? request.studentName : `Sesi konseling · ${request.sessionOn}`}</h3>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">Mulai {formatTenantDateTime(request.scheduledAt, timeZone)} · {TOPIC_LABELS[request.topicCode] || "Lainnya"}</p>
                <p className="mt-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300">{counselingServiceKindLabel(request.serviceKind)}</p>
                <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">Status persetujuan: Santri {decisionLabel(request.studentDecision)} · Wali {decisionLabel(request.guardianDecision)}</p>
              </div>
              <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                {request.status === "approved" ? <Check className="h-3.5 w-3.5" /> : request.status === "consumed" ? <LockKeyhole className="h-3.5 w-3.5" /> : <Clock3 className="h-3.5 w-3.5" />}
                {request.status === "approved" ? "Disetujui · menunggu konselor" : request.status === "declined" ? "Ditolak" : request.status === "consumed" ? "Sesi tercatat" : "Menunggu persetujuan"}
              </span>
            </div>
            {disclosure ? <div className="mt-3 space-y-2 rounded-lg bg-slate-50 p-3 text-sm text-slate-700 dark:bg-slate-800/70 dark:text-slate-200" aria-label={`Informasi persetujuan konseling ${disclosure.version}`}>
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Informasi persetujuan versi {disclosure.version}</p>
              {disclosure.paragraphs.map((paragraph, index) => <p key={`${disclosure.version}-${index}`}>{paragraph}</p>)}
            </div> : <p role="alert" className="mt-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-400/30 dark:bg-amber-950/20 dark:text-amber-100">
              Versi informasi persetujuan ini belum mencantumkan penerima catatan secara lengkap. Jangan setujui versi ini; minta konselor mengirim permintaan baru.
            </p>}
            {disclosure && !disclosure.canDecide && <p role="alert" className="mt-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-400/30 dark:bg-amber-950/20 dark:text-amber-100">
              Identitas pembaca catatan belum dapat diverifikasi. Keputusan dinonaktifkan sampai konselor atau Admin memperbaiki permintaan.
            </p>}
            {mayDecide && <div className="mt-3 flex flex-wrap gap-2">
              {ownDecision === "pending" || ownDecision === "withdrawn" ? <>
                <button type="button" disabled={Boolean(busyId)} onClick={() => void decide(request, "approved")}
                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50"><Check className="h-4 w-4" />Setuju</button>
                <button type="button" disabled={Boolean(busyId)} onClick={() => void decide(request, "declined")}
                  className="inline-flex items-center gap-1 rounded-lg border border-rose-300 px-3 py-2 text-sm font-semibold text-rose-800 disabled:opacity-50 dark:border-rose-400/30 dark:text-rose-200"><X className="h-4 w-4" />Tidak setuju</button>
              </> : ownDecision === "approved" && request.status !== "declined" && request.status !== "consumed" ? <button type="button" disabled={Boolean(busyId)} onClick={() => void decide(request, "withdrawn")}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold disabled:opacity-50 dark:border-white/15">Tarik persetujuan</button> : <p className="text-sm text-slate-600 dark:text-slate-300">{ownLabel}: {decisionLabel(ownDecision)}.</p>}
            </div>}
          </article>;
        })}</div>}
    <section className="space-y-3" aria-labelledby="counseling-shared-summaries-title">
      <div>
        <h2 id="counseling-shared-summaries-title" className="text-lg font-semibold text-slate-900 dark:text-slate-100">Ringkasan yang dibagikan</h2>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">Ringkasan ditulis terpisah oleh konselor. Catatan konseling mentah tidak tersedia di portal ini.</p>
      </div>
      {summaryError ? <p role="status" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-400/30 dark:bg-amber-950/20 dark:text-amber-100">Ringkasan belum dapat dimuat.</p>
        : summaries.length === 0 ? <p className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600 dark:border-white/10 dark:bg-slate-900 dark:text-slate-300">Belum ada ringkasan yang dibagikan kepada akun ini.</p>
          : <div className="grid gap-3">{summaries.map((summary) => <article key={summary.sessionId} className="rounded-xl border border-emerald-300/60 bg-white p-4 dark:border-emerald-400/20 dark:bg-slate-900">
            <h3 className="font-semibold text-slate-900 dark:text-slate-100">{isGuardian ? summary.studentName : "Ringkasan sesi konseling"}</h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{summary.sessionOn} · {TOPIC_LABELS[summary.topicCode] || "Lainnya"} · Konselor: {summary.counselorName}</p>
            <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-6 text-slate-700 dark:text-slate-200">{summary.summary}</p>
          </article>)}</div>}
    </section>
  </section>;
}
