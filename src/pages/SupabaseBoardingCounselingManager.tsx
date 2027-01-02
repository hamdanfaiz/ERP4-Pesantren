import React, { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { Check, Download, FileText, LockKeyhole, Paperclip, Plus, Printer, RotateCcw, Settings2, UsersRound, X } from "lucide-react";
import { ERPEmptyState, ERPErrorState, ERPLoadingState, ERPNotice } from "../components/ERPDesignSystem";
import { useAuth } from "../contexts/AuthContext";
import { formatTenantDateTime, normalizeTenantTimeZone, tenantCurrentDateTimeInput, tenantDate, tenantDateTimeInputValue, tenantLocalDateTime, tenantLocalDateTimeToIso } from "../lib/tenantTimeZone";
import { isRolePermissionAllowed } from "../rbac";
import {
  COUNSELING_SERVICE_KINDS, HOME_VISIT_ATTENDEES, HOME_VISIT_DOCUMENTATION_CONSENT, HOME_VISIT_OUTCOMES, HOME_VISIT_PURPOSES,
  MEDIATION_ISSUES, MEDIATION_OUTCOMES, composeCounselingServiceNote, counselingServiceKindLabel,
  type CounselingServiceDetails, type CounselingServiceKind,
} from "../lib/boardingCounselingServiceKind";
import { toERPUserMessage } from "../utils/userMessages";
import {
  BoardingCounselingHttpError,
  createSupabaseBoardingCounselingConsentRequest,
  createSupabaseBoardingCounseling,
  createSupabaseBoardingCounselingMediationBap,
  auditSupabaseBoardingCounselingOutputRequest,
  appendSupabaseBoardingCounselingCorrection,
  downloadSupabaseBoardingCounselingAttachment,
  listSupabaseBoardingCounselingAttachments,
  listSupabaseBoardingCounselorCandidates,
  listSupabaseBoardingCounseling,
  listSupabaseBoardingCounselingMediationBaps,
  listSupabaseBoardingCounselingAccessReviews,
  listSupabaseBoardingCounselingAccessEvents,
  listSupabaseBoardingCounselingCorrections,
  listSupabaseBoardingCounselingStudents,
  listSupabaseBoardingCounselingConsentRequests,
  listSupabaseBoardingCounselingGuardians,
  recordSupabaseBoardingCounselingAccessReview,
  setSupabaseBoardingCaseCounselors,
  setSupabaseBoardingCounselingCaseOutputPolicy,
  setSupabaseBoardingCounselingSharedSummary,
  setSupabaseBoardingCounselingAttachmentsEnabled,
  uploadSupabaseBoardingCounselingAttachment,
  type BoardingCounselingAttachment,
  type BoardingCounselingAccessReview,
  type BoardingCounselingAccessEvent,
  type BoardingCounselingCorrection,
  type BoardingCounselingConsentRequest,
  type BoardingCounselingMediationBap,
  type BoardingCounselingSession,
  type BoardingCounselingSnapshot,
} from "../services/boardingCounselingApi";

const TOPICS = [
  ["academic", "Akademik"], ["adaptation", "Adaptasi"], ["social", "Relasi sosial"],
  ["behavior", "Perilaku"], ["family", "Keluarga"], ["wellbeing", "Kesejahteraan"], ["other", "Lainnya"],
] as const;
const COUNSELING_EVENT_LABELS: Record<string, string> = {
  session_recorded: "Sesi dicatat", session_read: "Catatan dibaca", counselor_assigned: "Konselor ditambahkan",
  counselor_revoked: "Akses konselor dicabut", case_output_policy_changed: "Kebijakan keluaran diubah",
  session_print_requested: "Cetak diminta", session_export_requested: "Ekspor diminta",
  case_attachment_policy_changed: "Kebijakan lampiran diubah", session_attachment_uploaded: "Lampiran disimpan",
  session_attachment_download_requested: "Lampiran diunduh", session_correction_recorded: "Koreksi dicatat",
  session_correction_read: "Riwayat koreksi dibaca",
  counseling_summary_published: "Ringkasan konseling diterbitkan",
  counseling_summary_revoked: "Publikasi ringkasan dicabut",
  counseling_summary_read: "Ringkasan konseling dibaca",
  mediation_bap_recorded: "Berita acara mediasi dicatat",
  mediation_bap_read: "Berita acara mediasi dibaca",
};
const today = (timeZone: string) => tenantDate(new Date(), timeZone);
const dateLabel = (value: string) => {
  const date = new Date(`${value}T00:00:00`);
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat("id-ID", { dateStyle: "medium" }).format(date);
};

const fieldClass = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100";

function CounselingSharedSummaryEditor({
  sessionId, initialStudentSummary, initialGuardianSummary, canManage,
}: {
  sessionId: string;
  initialStudentSummary: string | null;
  initialGuardianSummary: string | null;
  canManage: boolean;
}) {
  const [studentSummary, setStudentSummary] = useState(initialStudentSummary || "");
  const [guardianSummary, setGuardianSummary] = useState(initialGuardianSummary || "");
  const [hasPublication, setHasPublication] = useState(Boolean(initialStudentSummary || initialGuardianSummary));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const requestRef = useRef<{ payload: string; id: string } | null>(null);
  if (!canManage) return null;

  const save = async (revoke = false) => {
    setSaving(true); setError(""); setNotice("");
    const payload = JSON.stringify({ studentSummary, guardianSummary, revoke });
    if (!requestRef.current || requestRef.current.payload !== payload) {
      requestRef.current = { payload, id: crypto.randomUUID() };
    }
    try {
      await setSupabaseBoardingCounselingSharedSummary(sessionId, {
        clientRequestId: requestRef.current.id,
        studentSummary: revoke ? "" : studentSummary,
        guardianSummary: revoke ? "" : guardianSummary,
        ...(revoke ? { revoke: true } : {}),
      });
      requestRef.current = null;
      setHasPublication(!revoke);
      if (revoke) { setStudentSummary(""); setGuardianSummary(""); }
      setNotice(revoke ? "Ringkasan tidak lagi tersedia bagi penerima." : "Ringkasan terpisah berhasil diterbitkan.");
    } catch (cause) {
      setError(toERPUserMessage(cause, "Ringkasan belum dapat disimpan."));
    } finally { setSaving(false); }
  };

  const studentBytes = new TextEncoder().encode(studentSummary.trim()).length;
  const guardianBytes = new TextEncoder().encode(guardianSummary.trim()).length;
  const hasNewSummary = Boolean(studentSummary.trim() || guardianSummary.trim());
  return <fieldset className="mt-3 space-y-3 rounded-lg border border-emerald-300/70 bg-emerald-50/40 p-3 dark:border-emerald-400/20 dark:bg-emerald-950/10">
    <legend className="px-1 text-xs font-semibold text-emerald-900 dark:text-emerald-200">Ringkasan terpilih untuk penerima</legend>
    <p className="text-xs text-slate-600 dark:text-slate-300">Tulis ringkasan baru khusus penerima. Sistem tidak menyalin catatan rahasia. Ringkasan hanya terlihat oleh Santri terkait atau Wali yang dipilih pada persetujuan sesi; catatan mentah tetap tertutup.</p>
    <label className="block space-y-1.5 text-sm font-medium">Ringkasan untuk Santri
      <textarea maxLength={2000} rows={3} value={studentSummary} onChange={(event) => setStudentSummary(event.target.value)} className={fieldClass}
        placeholder="Opsional · hanya ditampilkan kepada Santri terkait" />
      <span className={studentBytes > 2000 ? "block text-xs text-red-700 dark:text-red-300" : "block text-xs text-slate-500"}>{studentBytes.toLocaleString("id-ID")} / 2.000 byte UTF-8</span>
    </label>
    <label className="block space-y-1.5 text-sm font-medium">Ringkasan untuk Wali terpilih
      <textarea maxLength={2000} rows={3} value={guardianSummary} onChange={(event) => setGuardianSummary(event.target.value)} className={fieldClass}
        placeholder="Opsional · hanya ditampilkan kepada Wali yang menyetujui sesi" />
      <span className={guardianBytes > 2000 ? "block text-xs text-red-700 dark:text-red-300" : "block text-xs text-slate-500"}>{guardianBytes.toLocaleString("id-ID")} / 2.000 byte UTF-8</span>
    </label>
    {error && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{error}</p>}
    {notice && <p role="status" className="text-sm text-emerald-800 dark:text-emerald-200">{notice}</p>}
    <div className="flex flex-wrap justify-end gap-2">
      {hasPublication && <button type="button" disabled={saving} onClick={() => void save(true)} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold disabled:opacity-50 dark:border-white/15">Cabut ringkasan</button>}
      <button type="button" disabled={saving || !hasNewSummary || studentBytes > 2000 || guardianBytes > 2000} onClick={() => void save(false)} className="rounded-lg bg-emerald-700 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">
        {saving ? "Menyimpan…" : "Terbitkan ringkasan terpilih"}
      </button>
    </div>
  </fieldset>;
}

function CounselingCorrectionsPanel({ sessionId, canAppend }: { sessionId: string; canAppend: boolean }) {
  const [corrections, setCorrections] = useState<BoardingCounselingCorrection[] | null>(null);
  const [reason, setReason] = useState("");
  const [correctedNote, setCorrectedNote] = useState("");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const requestId = useRef<string | null>(null);

  const refresh = async () => {
    setLoading(true); setError("");
    try {
      const result = await listSupabaseBoardingCounselingCorrections(sessionId);
      setCorrections(result.corrections);
    } catch (cause) {
      setError(toERPUserMessage(cause, "Riwayat koreksi belum dapat dimuat."));
    } finally { setLoading(false); }
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true); setError(""); setNotice("");
    try {
      requestId.current ||= crypto.randomUUID();
      const result = await appendSupabaseBoardingCounselingCorrection(sessionId, {
        reason, correctedNote, clientRequestId: requestId.current,
      });
      requestId.current = null;
      setReason(""); setCorrectedNote("");
      setNotice(result.alreadyApplied ? "Koreksi ini sudah pernah tercatat." : "Koreksi baru ditambahkan; catatan awal tetap tersimpan.");
      await refresh();
    } catch (cause) {
      if (cause instanceof BoardingCounselingHttpError && cause.status < 500) requestId.current = null;
      setError(toERPUserMessage(cause, "Koreksi belum dapat ditambahkan."));
    } finally { setSaving(false); }
  };

  return <details className="mt-3 rounded-lg border border-slate-200 px-3 py-2 dark:border-white/10"
    onToggle={(event) => {
      const nextOpen = event.currentTarget.open;
      if (nextOpen && corrections === null && !loading) void refresh();
    }}>
    <summary className="cursor-pointer text-sm font-semibold text-slate-700 dark:text-slate-200">
      Riwayat koreksi · catatan awal tidak ditimpa
    </summary>
    <div className="mt-3 space-y-3">
      <p className="text-xs text-slate-500 dark:text-slate-400">Setiap koreksi disimpan sebagai entri terenkripsi baru dengan alasan, petugas, dan waktu. Isi hanya tersedia bagi pembaca kasus yang berizin.</p>
      {loading ? <p role="status" className="text-sm text-slate-500">Memuat riwayat koreksi…</p>
        : corrections?.length ? <ol className="space-y-2">{corrections.map((correction) => <li key={correction.id} className="rounded-lg border border-slate-200 p-3 dark:border-white/10">
          <div className="flex flex-wrap justify-between gap-2 text-xs text-slate-500"><span>{correction.actorName}</span><time dateTime={correction.createdAt}>{new Date(correction.createdAt).toLocaleString("id-ID")}</time></div>
          <p className="mt-2 text-sm font-medium text-slate-700 dark:text-slate-200">Alasan: {correction.reason}</p>
          <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-6 text-slate-700 dark:text-slate-300">{correction.correctedNote}</p>
        </li>)}</ol> : corrections && <p className="text-sm text-slate-500">Belum ada koreksi.</p>}
      {canAppend && <form onSubmit={(event) => void submit(event)} className="space-y-2 rounded-lg bg-slate-50 p-3 dark:bg-slate-950/60">
        <label className="block space-y-1 text-xs font-semibold">Alasan koreksi
          <textarea required minLength={8} maxLength={500} rows={2} value={reason} onChange={(event) => setReason(event.target.value)} className={fieldClass} />
        </label>
        <label className="block space-y-1 text-xs font-semibold">Isi koreksi
          <textarea required maxLength={5000} rows={4} value={correctedNote} onChange={(event) => setCorrectedNote(event.target.value)} className={fieldClass} />
        </label>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-slate-500">Menyimpan tambahan baru; isi sebelumnya tidak diubah.</span>
          <button type="submit" disabled={saving || reason.trim().length < 8 || !correctedNote.trim()} className="rounded-lg bg-emerald-700 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">{saving ? "Menyimpan…" : "Tambahkan koreksi"}</button>
        </div>
      </form>}
      {error && <p role="alert" className="text-sm text-rose-700 dark:text-rose-300">{error}</p>}
      {notice && <p role="status" className="text-sm text-emerald-700 dark:text-emerald-300">{notice}</p>}
    </div>
  </details>;
}

function CounselingAccessReviewPanel({ canReview }: { canReview: boolean }) {
  const [reviews, setReviews] = useState<BoardingCounselingAccessReview[]>([]);
  const [events, setEvents] = useState<BoardingCounselingAccessEvent[]>([]);
  const [totalEventCount, setTotalEventCount] = useState(0);
  const [inspected, setInspected] = useState(false);
  const [eventsLoading, setEventsLoading] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const now = new Date();
  const reviewMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1)).toISOString().slice(0, 10);
  const monthLabel = (value: string) => new Intl.DateTimeFormat("id-ID", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${value}T00:00:00Z`));
  const load = useCallback(async () => {
    setLoading(true); setError("");
    try { setReviews((await listSupabaseBoardingCounselingAccessReviews()).reviews); }
    catch (cause) { setError(toERPUserMessage(cause, "Riwayat tinjauan akses belum dapat dimuat.")); }
    finally { setLoading(false); }
  }, []);
  const inspect = async () => {
    setEventsLoading(true); setError(""); setEvents([]); setInspected(false);
    try {
      const page = await listSupabaseBoardingCounselingAccessEvents(reviewMonth, 0, 100);
      setEvents(page.events); setTotalEventCount(page.totalCount); setInspected(true);
    } catch (cause) { setError(toERPUserMessage(cause, "Aktivitas tinjauan akses belum dapat dimuat.")); }
    finally { setEventsLoading(false); }
  };
  const loadNext = async () => {
    setEventsLoading(true); setError("");
    try {
      const page = await listSupabaseBoardingCounselingAccessEvents(reviewMonth, events.length, 100);
      setEvents((current) => [...current, ...page.events.filter((event) => !current.some((item) => item.id === event.id))]);
      setTotalEventCount(page.totalCount);
    } catch (cause) { setError(toERPUserMessage(cause, "Halaman aktivitas berikutnya belum dapat dimuat.")); }
    finally { setEventsLoading(false); }
  };
  useEffect(() => { if (canReview) void load(); }, [canReview, load]);
  if (!canReview) return null;

  const submit = async () => {
    setSaving(true); setError(""); setNotice("");
    try {
      const result = await recordSupabaseBoardingCounselingAccessReview(reviewMonth);
      setNotice(result.alreadyApplied ? `Tinjauan ${monthLabel(reviewMonth)} sudah tercatat sebelumnya.` : `Tinjauan ${monthLabel(reviewMonth)} tercatat.`);
      await load();
    } catch (cause) { setError(toERPUserMessage(cause, "Tinjauan akses belum dapat dicatat.")); }
    finally { setSaving(false); }
  };

  return <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-slate-900" aria-labelledby="counseling-access-review-title">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><h2 id="counseling-access-review-title" className="font-semibold text-slate-900 dark:text-slate-100">Tinjauan akses bulanan</h2>
        <p className="mt-1 max-w-2xl text-xs text-slate-500 dark:text-slate-400">Admin dan SuperAdmin dapat mencatat tinjauan bulan yang sudah berakhir. Rekap hanya berisi jumlah jenis aktivitas, tanpa nama santri, isi catatan, atau daftar kasus.</p></div>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => void inspect()} disabled={eventsLoading || saving}
          className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 disabled:opacity-50 dark:border-white/15 dark:text-slate-200">{eventsLoading ? "Memuat…" : `Periksa aktivitas ${monthLabel(reviewMonth)}`}</button>
        <button type="button" onClick={() => void submit()} disabled={saving || loading || !inspected || events.length !== totalEventCount}
          className="rounded-lg bg-emerald-700 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">{saving ? "Mencatat…" : `Catat tinjauan ${monthLabel(reviewMonth)}`}</button>
      </div>
    </div>
    {error && <p role="alert" className="text-sm text-rose-700 dark:text-rose-300">{error}</p>}
    {notice && <p role="status" className="text-sm text-emerald-700 dark:text-emerald-300">{notice}</p>}
    {inspected && <div className="space-y-2">
      <p className="text-xs text-slate-500">Aktivitas ditampilkan: {events.length.toLocaleString("id-ID")} dari {totalEventCount.toLocaleString("id-ID")}. Tampilan hanya berisi jenis aktivitas, petugas, dan waktu.</p>
      {events.length > 0 && <div className="max-h-72 overflow-auto rounded-lg border border-slate-200 dark:border-white/10"><table className="w-full min-w-[520px] text-left text-xs">
        <thead className="sticky top-0 bg-slate-50 text-slate-500 dark:bg-slate-800"><tr><th className="px-3 py-2 font-semibold">Waktu</th><th className="px-3 py-2 font-semibold">Petugas</th><th className="px-3 py-2 font-semibold">Aktivitas</th></tr></thead>
        <tbody className="divide-y divide-slate-100 dark:divide-white/10">{events.map((event) => <tr key={event.id}>
          <td className="whitespace-nowrap px-3 py-2 text-slate-500">{new Date(event.createdAt).toLocaleString("id-ID")}</td>
          <td className="px-3 py-2 text-slate-700 dark:text-slate-200">{event.actorName}</td>
          <td className="px-3 py-2 text-slate-700 dark:text-slate-200">{COUNSELING_EVENT_LABELS[event.eventType] || "Aktivitas konseling"}</td>
        </tr>)}</tbody>
      </table></div>}
      {events.length < totalEventCount && <button type="button" onClick={() => void loadNext()} disabled={eventsLoading}
        className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold disabled:opacity-50 dark:border-white/15">{eventsLoading ? "Memuat…" : "Muat aktivitas berikutnya"}</button>}
    </div>}
    {loading ? <p className="text-xs text-slate-500">Memuat riwayat tinjauan…</p> : reviews.length > 0 && <ul className="divide-y divide-slate-200 dark:divide-white/10">{reviews.map((review) => <li key={`${review.reviewMonth}-${review.reviewerUserId}`} className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs">
      <span className="font-medium text-slate-700 dark:text-slate-200">{monthLabel(review.reviewMonth)} · {review.reviewerName}</span>
      <span className="text-slate-500">{Object.values(review.eventCounts).reduce((sum, count) => sum + count, 0).toLocaleString("id-ID")} aktivitas tercakup</span>
    </li>)}</ul>}
  </section>;
}

function CounselingAttachmentsPanel({ sessionId, enabled, canRead, canManage }: {
  sessionId: string; enabled: boolean; canRead: boolean; canManage: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [attachments, setAttachments] = useState<BoardingCounselingAttachment[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File>();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const requestId = useRef<string | undefined>(undefined);

  useEffect(() => {
    if (!open || !enabled || !canRead) { setAttachments([]); return; }
    let active = true;
    setLoading(true); setError("");
    void listSupabaseBoardingCounselingAttachments(sessionId)
      .then((result) => { if (active) setAttachments(result.attachments); })
      .catch((cause) => { if (active) setError(toERPUserMessage(cause, "Daftar lampiran belum dapat dimuat.")); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [canRead, enabled, open, sessionId]);

  const upload = async () => {
    if (!selectedFile || !canManage || !enabled || busy) return;
    setBusy(true); setError(""); setNotice("");
    try {
      requestId.current ||= crypto.randomUUID();
      await uploadSupabaseBoardingCounselingAttachment(sessionId, selectedFile, requestId.current);
      requestId.current = undefined;
      setSelectedFile(undefined);
      setNotice("Lampiran terenkripsi tersimpan pada kasus ini.");
      const result = await listSupabaseBoardingCounselingAttachments(sessionId);
      setAttachments(result.attachments);
    } catch (cause) {
      setError(toERPUserMessage(cause, "Lampiran belum dapat disimpan."));
    } finally { setBusy(false); }
  };

  const download = async (attachment: BoardingCounselingAttachment) => {
    setBusy(true); setError(""); setNotice("");
    try {
      const blob = await downloadSupabaseBoardingCounselingAttachment(sessionId, attachment.id);
      const url = URL.createObjectURL(blob);
      const extension = attachment.contentType === "application/pdf" ? "pdf" : attachment.contentType === "image/png" ? "png" : "jpg";
      const link = document.createElement("a");
      link.href = url; link.download = `lampiran-konseling-${attachment.id.slice(0, 8)}.${extension}`;
      document.body.appendChild(link); link.click(); link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 30000);
      setNotice("Unduhan dicatat dalam audit akses kasus.");
    } catch (cause) { setError(toERPUserMessage(cause, "Lampiran belum dapat diunduh.")); }
    finally { setBusy(false); }
  };

  if (!enabled && !canManage) return null;
  return <details className="mt-3 rounded-lg border border-slate-200 px-3 py-2 dark:border-white/10"
    onToggle={(event) => setOpen(event.currentTarget.open)}>
    <summary className="flex cursor-pointer items-center gap-2 text-sm font-semibold text-slate-700 dark:text-slate-200">
      <Paperclip className="h-4 w-4" />Lampiran kasus · {enabled ? "aktif" : "nonaktif"}
    </summary>
    <div className="mt-3 space-y-3">
      <p className="text-xs text-slate-500 dark:text-slate-400">
        Berkas terenkripsi dan hanya dapat diakses melalui izin catatan kasus. Santri dan Wali tidak menerima lampiran.
        Menonaktifkan lampiran menghentikan akses berikutnya, tetapi tidak menghapus berkas tersimpan.
      </p>
      {enabled && canRead && <>
        {loading ? <p role="status" className="text-sm text-slate-500">Memuat lampiran…</p>
          : attachments.length ? <ul className="space-y-2">
            {attachments.map((attachment) => <li key={attachment.id} className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-200 px-3 py-2 text-sm dark:border-white/10">
              <span>{attachment.contentType === "application/pdf" ? "PDF" : attachment.contentType === "image/png" ? "Gambar PNG" : "Gambar JPEG"}
                {" · "}{(attachment.fileSize / 1024).toLocaleString("id-ID", { maximumFractionDigits: 0 })} KB
                {" · "}{new Intl.DateTimeFormat("id-ID", { dateStyle: "medium" }).format(new Date(attachment.createdAt))}</span>
              <button type="button" disabled={busy} onClick={() => void download(attachment)}
                className="inline-flex items-center gap-1 rounded border border-slate-300 px-2 py-1 text-xs font-semibold disabled:opacity-50 dark:border-white/15">
                <Download className="h-3.5 w-3.5" />Unduh
              </button>
            </li>)}</ul> : !error && <p className="text-sm text-slate-500">Belum ada lampiran pada kasus ini.</p>}
        {canManage && <div className="flex flex-wrap items-end gap-2">
          <label className="space-y-1 text-xs font-medium">Tambah PDF atau gambar (maks. 10 MB)
            <input type="file" accept="application/pdf,image/png,image/jpeg" disabled={busy}
              onChange={(event) => {
                const file = event.target.files?.[0]; event.target.value = "";
                requestId.current = undefined; setSelectedFile(file); setError(""); setNotice("");
              }} />
          </label>
          <button type="button" disabled={!selectedFile || busy} onClick={() => void upload()}
            className="rounded-lg bg-emerald-700 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">
            {busy ? "Memproses…" : "Unggah lampiran"}
          </button>
          {selectedFile && <p className="w-full text-xs text-slate-500">Berkas dipilih di perangkat; nama berkas tidak disimpan.</p>}
        </div>}
      </>}
      {!enabled && <p className="text-sm text-slate-500">Lampiran belum diizinkan untuk kasus ini.</p>}
      {error && <p role="alert" className="text-sm text-rose-600 dark:text-rose-300">{error}</p>}
      {notice && <p role="status" className="text-sm text-emerald-700 dark:text-emerald-300">{notice}</p>}
    </div>
  </details>;
}

function csvCell(value: string) {
  const safe = /^[\s]*[=+\-@]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

const MEDIATION_BAP_OUTCOMES: Array<[BoardingCounselingMediationBap["outcomeCode"], string]> = [
  ["agreement", "Kesepakatan tercapai"], ["follow_up", "Perlu tindak lanjut"],
  ["referred", "Dirujuk"], ["unresolved", "Belum terselesaikan"],
];

function CounselingMediationBapPanel({ sessions }: { sessions: BoardingCounselingSession[] }) {
  const [baps, setBaps] = useState<BoardingCounselingMediationBap[]>([]);
  const [selectedSessionIds, setSelectedSessionIds] = useState<string[]>([]);
  const [outcomeCode, setOutcomeCode] = useState<BoardingCounselingMediationBap["outcomeCode"]>("agreement");
  const [followUpOn, setFollowUpOn] = useState("");
  const [note, setNote] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const requestId = useRef<string | null>(null);
  const byteLength = new TextEncoder().encode(note.trim()).length;
  const selected = sessions.filter((session) => selectedSessionIds.includes(session.id));
  const selectedDate = selected[0]?.sessionOn || "";
  const usedSessionIds = new Set(baps.flatMap((bap) => bap.participants.map((participant) => participant.sessionId)));
  const mediationSessions = sessions.filter((session) => session.serviceKind === "mediation")
    .sort((a, b) => b.sessionOn.localeCompare(a.sessionOn) || a.studentName.localeCompare(b.studentName));

  const refresh = useCallback(async () => {
    setError("");
    try { setBaps((await listSupabaseBoardingCounselingMediationBaps()).baps); }
    catch (cause) { setError(toERPUserMessage(cause, "Berita acara mediasi belum dapat dimuat.")); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  const toggleSession = (session: BoardingCounselingSession, checked: boolean) => {
    requestId.current = null;
    setError(""); setNotice("");
    if (!checked) {
      setSelectedSessionIds((current) => current.filter((id) => id !== session.id));
      return;
    }
    if (usedSessionIds.has(session.id)) return;
    if (selectedDate && session.sessionOn !== selectedDate) {
      setError("Sesi yang dipilih harus berasal dari tanggal mediasi yang sama.");
      return;
    }
    if (selected.some((item) => item.studentId === session.studentId)) {
      setError("Pilih satu sesi untuk setiap Santri yang berbeda.");
      return;
    }
    setSelectedSessionIds((current) => [...current, session.id]);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (selected.length < 2 || selected.length > 12 || !selectedDate || !note.trim() || byteLength > 5000) return;
    setSaving(true); setError(""); setNotice("");
    try {
      requestId.current ||= crypto.randomUUID();
      const result = await createSupabaseBoardingCounselingMediationBap({
        clientRequestId: requestId.current, sessionIds: selected.map((session) => session.id),
        sessionOn: selectedDate, outcomeCode, followUpOn: followUpOn || null, note: note.trim(),
      });
      requestId.current = null;
      setSelectedSessionIds([]); setFollowUpOn(""); setNote("");
      setNotice(result.alreadyApplied ? "Berita acara ini sudah pernah tersimpan." : "Berita acara mediasi tersimpan.");
      await refresh();
    } catch (cause) {
      if (cause instanceof BoardingCounselingHttpError && cause.status < 500) requestId.current = null;
      setError(toERPUserMessage(cause, "Berita acara mediasi belum dapat disimpan."));
    }
    finally { setSaving(false); }
  };

  return <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-slate-900" aria-labelledby="counseling-mediation-bap-title">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><h2 id="counseling-mediation-bap-title" className="flex items-center gap-2 text-lg font-semibold text-slate-900 dark:text-slate-100">
        <FileText className="h-5 w-5 text-emerald-700 dark:text-emerald-300" />Berita acara mediasi antarsantri</h2>
        <p className="mt-1 max-w-3xl text-sm text-slate-600 dark:text-slate-300">BAP menggabungkan sesi mediasi yang telah memiliki persetujuan tersendiri. Catatan individual tetap terpisah; BAP hanya dapat dibaca oleh konselor yang berwenang pada semua kasus peserta serta Admin/SuperAdmin berizin.</p></div>
      <button type="button" onClick={() => void refresh()} disabled={loading || saving}
        className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold dark:border-white/15">Muat ulang BAP</button>
    </div>
    {error && <ERPNotice tone="error">{error}</ERPNotice>}
    {notice && <ERPNotice tone="success">{notice}</ERPNotice>}
    <form onSubmit={(event) => void submit(event)} className="space-y-3 rounded-lg border border-slate-200 p-3 dark:border-white/10">
      <fieldset className="space-y-2">
        <legend className="text-sm font-semibold">Pilih sesi yang disetujui · 2–12 Santri · tanggal sama</legend>
        {mediationSessions.length ? <div className="grid gap-2 sm:grid-cols-2">
          {mediationSessions.map((session) => {
            const used = usedSessionIds.has(session.id);
            const dateMismatch = Boolean(selectedDate && session.sessionOn !== selectedDate);
            const duplicateStudent = selected.some((item) => item.studentId === session.studentId && item.id !== session.id);
            return <label key={session.id} className={`flex items-start gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-white/10 ${used ? "opacity-60" : ""}`}>
              <input type="checkbox" checked={selectedSessionIds.includes(session.id)} disabled={used || dateMismatch || duplicateStudent || saving}
                onChange={(event) => toggleSession(session, event.target.checked)} />
              <span><strong>{session.studentName}</strong><span className="block text-xs text-slate-500">{dateLabel(session.sessionOn)} · {session.counselorName}{used ? " · sudah tercatat di BAP" : ""}</span></span>
            </label>;
          })}
        </div> : <p className="text-sm text-slate-500">Belum ada sesi mediasi yang dapat Anda baca.</p>}
      </fieldset>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="space-y-1 text-sm font-medium">Hasil
          <select className={fieldClass} value={outcomeCode} onChange={(event) => { requestId.current = null; setOutcomeCode(event.target.value as BoardingCounselingMediationBap["outcomeCode"]); }}>
            {MEDIATION_BAP_OUTCOMES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <label className="space-y-1 text-sm font-medium">Tanggal tindak lanjut (opsional)
          <input className={fieldClass} type="date" min={selectedDate || undefined} value={followUpOn} onChange={(event) => { requestId.current = null; setFollowUpOn(event.target.value); }} />
        </label>
      </div>
      <label className="block space-y-1 text-sm font-medium">Isi berita acara
        <textarea className={fieldClass} rows={4} maxLength={5000} required value={note} onChange={(event) => { requestId.current = null; setNote(event.target.value); }} placeholder="Catat kesepakatan bersama dan langkah tindak lanjut. Hindari rincian konseling individual yang tidak diperlukan." />
        <span className="block text-xs font-normal text-slate-500">{byteLength.toLocaleString("id-ID")} / 5.000 byte UTF-8 · dienkripsi saat disimpan · tidak dibagikan ke portal Santri/Wali.</span>
      </label>
      <div className="flex items-center justify-between gap-3">
        <span className="text-xs text-slate-500">{selected.length} sesi dipilih</span>
        <button type="submit" disabled={saving || selected.length < 2 || selected.length > 12 || !selectedDate || !note.trim() || byteLength > 5000 || Boolean(followUpOn && followUpOn < selectedDate)}
          className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{saving ? "Menyimpan…" : "Simpan BAP"}</button>
      </div>
    </form>
    <div className="space-y-2">
      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">BAP tersimpan</h3>
      {loading ? <p role="status" className="text-sm text-slate-500">Memuat berita acara…</p>
        : baps.length ? baps.map((bap) => <details key={bap.id} className="rounded-lg border border-slate-200 px-3 py-2 dark:border-white/10">
          <summary className="cursor-pointer text-sm font-semibold">{dateLabel(bap.sessionOn)} · {MEDIATION_BAP_OUTCOMES.find(([value]) => value === bap.outcomeCode)?.[1] || bap.outcomeCode} · {bap.participants.map((participant) => participant.studentName).join(", ")}</summary>
          <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6">{bap.note}</p>
          <p className="mt-2 text-xs text-slate-500">Dicatat oleh {bap.recordedByName}{bap.followUpOn ? ` · Tindak lanjut ${dateLabel(bap.followUpOn)}` : ""}</p>
        </details>) : !error && <p className="text-sm text-slate-500">Belum ada berita acara mediasi.</p>}
    </div>
  </section>;
}

export function SupabaseBoardingCounselingManager() {
  const { role, user } = useAuth();
  const timeZone = normalizeTenantTimeZone(user?.tenantTimeZone);
  const initialScheduledAt = tenantLocalDateTime(1, timeZone);
  const [snapshot, setSnapshot] = useState<BoardingCounselingSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [recordingRequest, setRecordingRequest] = useState<BoardingCounselingConsentRequest | null>(null);
  const [consentRequests, setConsentRequests] = useState<BoardingCounselingConsentRequest[]>([]);
  const [guardianCandidates, setGuardianCandidates] = useState<Array<{ userId: string; name: string }>>([]);
  const [guardianLoading, setGuardianLoading] = useState(false);
  const [guardianError, setGuardianError] = useState("");
  const [selectedGuardianUserId, setSelectedGuardianUserId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [counselorCandidates, setCounselorCandidates] = useState<Array<{ userId: string; name: string }>>([]);
  const [selectedCounselorIds, setSelectedCounselorIds] = useState<string[]>([]);
  const [candidateLoading, setCandidateLoading] = useState(false);
  const [candidateError, setCandidateError] = useState("");
  const [assignmentContext, setAssignmentContext] = useState<{ sessionId: string; studentId: string } | null>(null);
  const [assignmentSaving, setAssignmentSaving] = useState(false);
  const [outputSavingSessionId, setOutputSavingSessionId] = useState("");
  const [attachmentPolicySavingSessionId, setAttachmentPolicySavingSessionId] = useState("");
  const requestId = useRef<string | null>(null);
  const [form, setForm] = useState({ studentId: "", sessionOn: initialScheduledAt.slice(0, 10), scheduledAtLocal: initialScheduledAt, topicCode: "academic", serviceKind: "individual" as CounselingServiceKind, caseVisibility: "restricted" as "restricted" | "assigned_counselors", note: "", followUpOn: "" });
  const [mediationDetails, setMediationDetails] = useState<CounselingServiceDetails["mediation"]>({ issue: MEDIATION_ISSUES[0][0], studentPerspective: "", outcome: MEDIATION_OUTCOMES[0][0], studentCommitment: "" });
  const [homeVisitDetails, setHomeVisitDetails] = useState<CounselingServiceDetails["home_visit"]>({ purpose: HOME_VISIT_PURPOSES[0][0], address: "", attendees: ["guardian", "counselor"], outcome: HOME_VISIT_OUTCOMES[0][0], agreedActions: "", documentationConsent: HOME_VISIT_DOCUMENTATION_CONSENT[0][0] });
  const canReadStudentIdentifiers = isRolePermissionAllowed(role, "boarding.field.counseling-student-identifiers", user?.modulePermissions);
  const canReadNotes = isRolePermissionAllowed(role, "boarding.field.counseling-notes", user?.modulePermissions);
  const canRecord = isRolePermissionAllowed(role, "boarding.action.record-counseling", user?.modulePermissions)
    && canReadStudentIdentifiers && canReadNotes;
  const canCorrectCounseling = isRolePermissionAllowed(role, "boarding.action.correct-counseling", user?.modulePermissions)
    && canReadStudentIdentifiers && canReadNotes;
  const canReviewCounselingAccess = isRolePermissionAllowed(role, "boarding.action.review-counseling-access", user?.modulePermissions);
  const canManageCounselorAssignments = isRolePermissionAllowed(role,
    "boarding.action.manage-counseling-assignees", user?.modulePermissions) && canReadStudentIdentifiers && canReadNotes;
  const canManageCaseOutputs = isRolePermissionAllowed(role,
    "boarding.action.manage-counseling-output", user?.modulePermissions) && canReadStudentIdentifiers && canReadNotes;
  const canPublishCaseSummary = isRolePermissionAllowed(role,
    "boarding.action.publish-counseling-summary", user?.modulePermissions) && canReadStudentIdentifiers && canReadNotes;
  const canManageCaseAttachments = isRolePermissionAllowed(role,
    "boarding.action.manage-counseling-attachments", user?.modulePermissions) && canReadStudentIdentifiers && canReadNotes;
  const canReadCaseAttachments = (isRolePermissionAllowed(role,
    "boarding.action.read-counseling-attachments", user?.modulePermissions) || canManageCaseAttachments)
    && canReadStudentIdentifiers && canReadNotes;
  const canPrintCase = isRolePermissionAllowed(role, "boarding.action.print-counseling", user?.modulePermissions)
    && canReadStudentIdentifiers && canReadNotes;
  const canExportCase = isRolePermissionAllowed(role, "boarding.action.export-counseling", user?.modulePermissions)
    && canReadStudentIdentifiers && canReadNotes;
  const serviceDetails = form.serviceKind === "mediation" ? mediationDetails
    : form.serviceKind === "home_visit" ? homeVisitDetails : null;
  const composedNote = composeCounselingServiceNote(form.serviceKind, serviceDetails, form.note);
  const noteByteLength = new TextEncoder().encode(composedNote || "").length;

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

  useEffect(() => {
    if (!showForm || recordingRequest || !form.studentId) {
      setGuardianCandidates([]); setGuardianLoading(false); setGuardianError("");
      return;
    }
    let active = true;
    setGuardianLoading(true); setGuardianError("");
    void listSupabaseBoardingCounselingGuardians(form.studentId)
      .then((result) => {
        if (!active) return;
        setGuardianCandidates(result.guardians);
        setSelectedGuardianUserId((current) => result.guardians.some((item) => item.userId === current)
          ? current : result.guardians[0]?.userId || "");
      })
      .catch((cause) => {
        if (active) { setGuardianCandidates([]); setSelectedGuardianUserId(""); setGuardianError(toERPUserMessage(cause, "Daftar Wali belum dapat dimuat.")); }
      })
      .finally(() => { if (active) setGuardianLoading(false); });
    return () => { active = false; };
  }, [form.studentId, recordingRequest, showForm]);

  const refresh = useCallback(async () => {
    setError("");
    try {
      const [data, studentData, consentData] = await Promise.all([
        listSupabaseBoardingCounseling(),
        canRecord ? listSupabaseBoardingCounselingStudents() : Promise.resolve({ students: [] }),
        listSupabaseBoardingCounselingConsentRequests(),
      ]);
      const nextSnapshot = { ...data, students: studentData.students };
      setSnapshot(nextSnapshot);
      setConsentRequests(consentData.requests);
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
      const clientRequestId = recordingRequest?.clientRequestId || requestId.current;
      const common = {
        clientRequestId,
        studentId: form.studentId,
        sessionOn: form.sessionOn,
        topicCode: form.topicCode,
        serviceKind: form.serviceKind,
        caseVisibility: form.caseVisibility,
        counselorUserIds: form.caseVisibility === "assigned_counselors" ? selectedCounselorIds : [],
        followUpOn: form.followUpOn || null,
      };
      const result = recordingRequest
        ? await createSupabaseBoardingCounseling({ ...common, note: form.note,
          serviceDetails: form.serviceKind === "mediation" ? mediationDetails
            : form.serviceKind === "home_visit" ? homeVisitDetails : null })
        : await createSupabaseBoardingCounselingConsentRequest({
          ...common,
          scheduledAt: tenantLocalDateTimeToIso(form.scheduledAtLocal, timeZone),
          guardianUserId: selectedGuardianUserId,
        });
      requestId.current = null;
      setRecordingRequest(null);
      const nextScheduledAt = tenantLocalDateTime(1, timeZone);
      setForm((current) => ({ ...current, sessionOn: nextScheduledAt.slice(0, 10), scheduledAtLocal: nextScheduledAt, topicCode: "academic", serviceKind: "individual", caseVisibility: "restricted", note: "", followUpOn: "" }));
      setMediationDetails({ issue: MEDIATION_ISSUES[0][0], studentPerspective: "", outcome: MEDIATION_OUTCOMES[0][0], studentCommitment: "" });
      setHomeVisitDetails({ purpose: HOME_VISIT_PURPOSES[0][0], address: "", attendees: ["guardian", "counselor"], outcome: HOME_VISIT_OUTCOMES[0][0], agreedActions: "", documentationConsent: HOME_VISIT_DOCUMENTATION_CONSENT[0][0] });
      setSelectedCounselorIds([]); setCounselorCandidates([]); setAssignmentContext(null); setSelectedGuardianUserId("");
      setShowForm(false);
      setNotice(recordingRequest
        ? (result.alreadyApplied ? "Catatan sesi sudah pernah tersimpan." : "Catatan sesi berhasil disimpan setelah persetujuan lengkap.")
        : (result.alreadyApplied ? "Permintaan persetujuan sudah pernah dikirim." : "Permintaan persetujuan telah dikirim kepada Santri dan Wali yang dipilih."));
      await refresh();
    } catch (cause) {
      if (cause instanceof BoardingCounselingHttpError && cause.status < 500) requestId.current = null;
      setError(toERPUserMessage(cause, recordingRequest ? "Catatan sesi belum dapat disimpan." : "Permintaan persetujuan belum dapat dikirim."));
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

  const saveCaseOutputPolicy = async (sessionId: string, printEnabled: boolean, exportEnabled: boolean) => {
    setOutputSavingSessionId(sessionId); setError(""); setNotice("");
    try {
      await setSupabaseBoardingCounselingCaseOutputPolicy(sessionId, { printEnabled, exportEnabled }, crypto.randomUUID());
      setNotice("Pilihan keluaran kasus berhasil diperbarui.");
      await refresh();
    } catch (cause) {
      setError(toERPUserMessage(cause, "Pilihan keluaran kasus belum dapat diperbarui."));
    } finally { setOutputSavingSessionId(""); }
  };

  const saveCaseAttachmentPolicy = async (sessionId: string, enabled: boolean) => {
    setAttachmentPolicySavingSessionId(sessionId); setError(""); setNotice("");
    try {
      await setSupabaseBoardingCounselingAttachmentsEnabled(sessionId, enabled, crypto.randomUUID());
      setNotice(enabled ? "Lampiran diizinkan untuk kasus ini." : "Lampiran dinonaktifkan untuk kasus ini.");
      await refresh();
    } catch (cause) {
      setError(toERPUserMessage(cause, "Pilihan lampiran kasus belum dapat diperbarui."));
    } finally { setAttachmentPolicySavingSessionId(""); }
  };

  const auditOutputRequest = async (sessionId: string, outputType: "print" | "export") => {
    await auditSupabaseBoardingCounselingOutputRequest(sessionId, outputType, crypto.randomUUID());
  };

  const exportCase = async (session: BoardingCounselingSnapshot["sessions"][number]) => {
    setError("");
    try {
      await auditOutputRequest(session.id, "export");
      const rows = [
        ["Tanggal sesi", dateLabel(session.sessionOn)],
        ["Jenis layanan", counselingServiceKindLabel(session.serviceKind)],
        ["Santri", session.studentName],
        ["Topik", TOPICS.find(([value]) => value === session.topicCode)?.[1] || "Lainnya"],
        ["Konselor pencatat", session.counselorName],
        ["Catatan", session.note],
        ["Tindak lanjut", session.followUpOn ? dateLabel(session.followUpOn) : ""],
      ];
      const csv = `\uFEFF${rows.map((row) => row.map(([key, value]) => csvCell(`${key}: ${value}`)).join(",")).join("\r\n")}`;
      const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
      const link = document.createElement("a");
      link.href = url; link.download = `catatan-konseling-${session.sessionOn}-${session.id}.csv`;
      document.body.appendChild(link); link.click(); link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setNotice("Permintaan ekspor satu kasus dicatat. Berkas yang sudah diunduh tidak dapat ditarik kembali.");
    } catch (cause) {
      setError(toERPUserMessage(cause, "Ekspor kasus ditolak atau belum dapat disiapkan."));
    }
  };

  const printCase = (session: BoardingCounselingSnapshot["sessions"][number]) => {
    const printWindow = window.open("about:blank", "_blank");
    if (!printWindow) { setError("Browser memblokir jendela cetak. Izinkan pop-up untuk situs ini lalu coba lagi."); return; }
    setError("");
    void auditOutputRequest(session.id, "print").then(() => {
      const document = printWindow.document;
      document.title = `${counselingServiceKindLabel(session.serviceKind)} ${session.sessionOn}`;
      const style = document.createElement("style");
      style.textContent = "body{font:14px/1.55 system-ui,sans-serif;color:#111827;margin:32px}h1{font-size:20px;margin:0 0 4px}h2{font-size:14px;margin:20px 0 6px}p{margin:4px 0}.note{white-space:pre-wrap;border-top:1px solid #cbd5e1;padding-top:12px}.meta{color:#475569;font-size:12px}@media print{body{margin:16mm}}";
      document.head.replaceChildren(style);
      const main = document.createElement("main");
      const title = document.createElement("h1"); title.textContent = counselingServiceKindLabel(session.serviceKind); main.append(title);
      const summary = document.createElement("p"); summary.className = "meta";
      summary.textContent = `${session.studentName} · ${dateLabel(session.sessionOn)} · ${TOPICS.find(([value]) => value === session.topicCode)?.[1] || "Lainnya"}`;
      main.append(summary);
      const counselor = document.createElement("p"); counselor.className = "meta"; counselor.textContent = `Konselor pencatat: ${session.counselorName}`; main.append(counselor);
      const noteTitle = document.createElement("h2"); noteTitle.textContent = "Catatan"; main.append(noteTitle);
      const note = document.createElement("p"); note.className = "note"; note.textContent = session.note; main.append(note);
      if (session.followUpOn) {
        const followUp = document.createElement("p"); followUp.className = "meta";
        followUp.textContent = `Tindak lanjut: ${dateLabel(session.followUpOn)}`; main.append(followUp);
      }
      document.body.replaceChildren(main);
      printWindow.addEventListener("afterprint", () => printWindow.close(), { once: true });
      printWindow.focus();
      window.setTimeout(() => printWindow.print(), 100);
      setNotice("Permintaan cetak satu kasus dicatat. Salinan cetak tidak dapat ditarik kembali.");
    }).catch((cause) => {
      printWindow.close();
      setError(toERPUserMessage(cause, "Cetak kasus ditolak atau belum dapat disiapkan."));
    });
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
        {canRecord && <button type="button" onClick={() => { setNotice(""); setError(""); setRecordingRequest(null); setSelectedGuardianUserId(""); setSelectedCounselorIds([]); setAssignmentContext(null); setForm((current) => ({ ...current, serviceKind: "individual", caseVisibility: "restricted", note: "", followUpOn: "" })); requestId.current = crypto.randomUUID(); setShowForm(true); }}
          disabled={!snapshot?.students.length} className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50"><Plus className="h-4 w-4" />Minta persetujuan sesi</button>}
      </div>
    </header>

    <ERPNotice tone="warning" title="Persetujuan sebelum sesi">
      Sesi hanya dapat dicatat jika Santri dan satu Wali yang dipilih menyetujui sebelum waktu mulai yang dijadwalkan. Isi catatan tidak disertakan dalam pemberitahuan persetujuan.
    </ERPNotice>
    {notice && <ERPNotice tone="success">{notice}</ERPNotice>}
    {error && <ERPNotice tone="error">{error}</ERPNotice>}
    <CounselingAccessReviewPanel canReview={canReviewCounselingAccess} />
    {canRecord && <CounselingMediationBapPanel sessions={snapshot?.sessions || []} />}

    <section className="space-y-3" aria-labelledby="counseling-requests-title">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div><h2 id="counseling-requests-title" className="text-lg font-semibold text-slate-900 dark:text-slate-100">Permintaan persetujuan</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">Catatan belum dibuat sampai kedua pihak memberi persetujuan.</p></div>
      </div>
      {consentRequests.length === 0 ? <p className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600 dark:border-white/10 dark:bg-slate-900 dark:text-slate-300">Belum ada permintaan sesi.</p>
        : <div className="grid gap-2">{consentRequests.map((request) => <article key={request.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3 dark:border-white/10 dark:bg-slate-900">
          <div className="min-w-0">
            <p className="font-semibold text-slate-900 dark:text-slate-100">{request.studentName} · {formatTenantDateTime(request.scheduledAt, timeZone)}</p>
            <p className="mt-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300">{counselingServiceKindLabel(request.serviceKind)}</p>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">Santri: {request.studentDecision === "approved" ? "setuju" : request.studentDecision === "declined" ? "menolak" : request.studentDecision === "withdrawn" ? "menarik persetujuan" : "menunggu"} · Wali {request.guardianName}: {request.guardianDecision === "approved" ? "setuju" : request.guardianDecision === "declined" ? "menolak" : request.guardianDecision === "withdrawn" ? "menarik persetujuan" : "menunggu"}</p>
          </div>
          {request.status === "approved" && <button type="button" onClick={() => {
            setNotice(""); setError(""); setRecordingRequest(request); setSelectedGuardianUserId(request.guardianUserId);
            setSelectedCounselorIds(request.assignedCounselorUserIds);
            setMediationDetails({ issue: MEDIATION_ISSUES[0][0], studentPerspective: "", outcome: MEDIATION_OUTCOMES[0][0], studentCommitment: "" });
            setHomeVisitDetails({ purpose: HOME_VISIT_PURPOSES[0][0], address: "", attendees: ["guardian", "counselor"], outcome: HOME_VISIT_OUTCOMES[0][0], agreedActions: "", documentationConsent: HOME_VISIT_DOCUMENTATION_CONSENT[0][0] });
            setForm((current) => ({ ...current, studentId: request.studentId, sessionOn: request.sessionOn,
              scheduledAtLocal: tenantDateTimeInputValue(request.scheduledAt, timeZone),
              topicCode: request.topicCode, serviceKind: request.serviceKind, caseVisibility: request.caseVisibility,
              followUpOn: request.followUpOn || "", note: "" }));
            requestId.current = request.clientRequestId; setShowForm(true);
          }} className="rounded-lg bg-emerald-700 px-3 py-2 text-sm font-semibold text-white">Catat sesi</button>}
          <span className={request.status === "approved"
            ? "rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-semibold text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200"
            : request.status === "declined"
              ? "rounded-full bg-rose-100 px-2.5 py-1 text-xs font-semibold text-rose-800 dark:bg-rose-900/40 dark:text-rose-200"
              : request.status === "consumed"
                ? "rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                : "rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-900 dark:bg-amber-900/40 dark:text-amber-200"}>
            {request.status === "approved" ? "Disetujui · siap dicatat" : request.status === "declined" ? "Ditolak" : request.status === "consumed" ? "Sesi sudah dicatat" : "Menunggu persetujuan"}
          </span>
        </article>)}</div>}
    </section>

    {showForm && <form onSubmit={submit} autoComplete="off" className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-slate-900">
      <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">{recordingRequest ? "Catat sesi yang disetujui" : "Minta persetujuan sesi"}</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="space-y-1.5 text-sm font-medium">Santri
          <select required disabled={Boolean(recordingRequest)} value={form.studentId} onChange={(event) => { setSelectedCounselorIds([]); setSelectedGuardianUserId(""); setForm((current) => ({ ...current, studentId: event.target.value })); }} className={fieldClass}>
            <option value="">Pilih santri</option>{snapshot?.students.map((student) => <option key={student.id} value={student.id}>{student.name}</option>)}
          </select>
        </label>
        <label className="space-y-1.5 text-sm font-medium">Waktu mulai sesi ({timeZone})
          <input required type="datetime-local" min={tenantCurrentDateTimeInput(timeZone)} disabled={Boolean(recordingRequest)} value={form.scheduledAtLocal} onChange={(event) => setForm((current) => {
            const sessionOn = event.target.value.slice(0, 10);
            return { ...current, scheduledAtLocal: event.target.value, sessionOn,
              followUpOn: current.followUpOn && current.followUpOn < sessionOn ? "" : current.followUpOn };
          })} className={fieldClass} />
          <span className="block text-xs font-normal text-slate-500">Santri dan Wali terpilih harus menyetujui sebelum waktu ini.</span>
        </label>
        <label className="space-y-1.5 text-sm font-medium">Topik
          <select disabled={Boolean(recordingRequest)} value={form.topicCode} onChange={(event) => setForm((current) => ({ ...current, topicCode: event.target.value }))} className={fieldClass}>
            {TOPICS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <label className="space-y-1.5 text-sm font-medium">Jenis layanan
          <select required disabled={Boolean(recordingRequest)} value={form.serviceKind} onChange={(event) => setForm((current) => ({
            ...current, serviceKind: event.target.value as CounselingServiceKind,
          }))} className={fieldClass}>
            {Object.entries(COUNSELING_SERVICE_KINDS).map(([value, config]) => <option key={value} value={value}>{config.label}</option>)}
          </select>
          <span className="block text-xs font-normal text-slate-500">Jenis layanan ditampilkan kepada Santri dan Wali sebelum mereka menyetujui.</span>
        </label>
        <label className="space-y-1.5 text-sm font-medium">Cakupan akses catatan
          <select value={form.caseVisibility} onChange={(event) => { setSelectedCounselorIds([]); setForm((current) => ({ ...current,
            caseVisibility: event.target.value as "restricted" | "assigned_counselors",
          })); }} disabled={Boolean(recordingRequest) || role !== "Ustadz"} className={fieldClass}>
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
          <input type="date" min={form.sessionOn || today(timeZone)} disabled={Boolean(recordingRequest)} value={form.followUpOn} onChange={(event) => setForm((current) => ({ ...current, followUpOn: event.target.value }))} className={fieldClass} />
        </label>
      </div>
      {!recordingRequest && <label className="block space-y-1.5 text-sm font-medium">Wali yang diminta menyetujui
        <select required value={selectedGuardianUserId} disabled={guardianLoading || guardianCandidates.length === 0} onChange={(event) => setSelectedGuardianUserId(event.target.value)} className={fieldClass}>
          <option value="">{guardianLoading ? "Memuat Wali…" : guardianError || (guardianCandidates.length ? "Pilih satu Wali" : "Tidak ada akun Wali aktif yang terhubung")}</option>
          {guardianCandidates.map((guardian) => <option key={guardian.userId} value={guardian.userId}>{guardian.name}</option>)}
        </select>
        <span className="block text-xs font-normal text-slate-500">Permintaan dikirim hanya kepada Santri ini dan satu Wali yang Anda pilih, melalui kotak persetujuan di aplikasi.</span>
      </label>}
      {form.serviceKind !== "individual" && <ERPNotice tone={form.serviceKind === "mediation" ? "warning" : "info"} title={counselingServiceKindLabel(form.serviceKind)}>
        {COUNSELING_SERVICE_KINDS[form.serviceKind].guidance}
      </ERPNotice>}
      {!recordingRequest && role === "Ustadz" && form.caseVisibility === "assigned_counselors" && counselorPicker("Pilih konselor untuk kasus ini")}
      {recordingRequest && form.serviceKind === "mediation" && <fieldset className="grid gap-3 rounded-xl border border-amber-300/70 bg-amber-50/50 p-4 dark:border-amber-400/20 dark:bg-amber-950/10 sm:grid-cols-2">
        <legend className="px-1 text-sm font-semibold">Form berita acara mediasi per Santri</legend>
        <label className="space-y-1.5 text-sm font-medium">Pokok masalah
          <select required value={mediationDetails.issue} onChange={(event) => setMediationDetails((current) => ({ ...current, issue: event.target.value }))} className={fieldClass}>
            {MEDIATION_ISSUES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <label className="space-y-1.5 text-sm font-medium">Hasil
          <select required value={mediationDetails.outcome} onChange={(event) => setMediationDetails((current) => ({ ...current, outcome: event.target.value }))} className={fieldClass}>
            {MEDIATION_OUTCOMES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <label className="space-y-1.5 text-sm font-medium sm:col-span-2">Perspektif dan kebutuhan Santri ini
          <textarea required minLength={10} maxLength={1800} rows={3} value={mediationDetails.studentPerspective}
            onChange={(event) => setMediationDetails((current) => ({ ...current, studentPerspective: event.target.value }))} className={fieldClass}
            placeholder="Catat sudut pandang Santri ini tanpa menyebut atau mengutip isi catatan Santri lain." />
        </label>
        <label className="space-y-1.5 text-sm font-medium sm:col-span-2">Komitmen Santri ini
          <textarea required minLength={5} maxLength={1200} rows={2} value={mediationDetails.studentCommitment}
            onChange={(event) => setMediationDetails((current) => ({ ...current, studentCommitment: event.target.value }))} className={fieldClass}
            placeholder="Tuliskan langkah yang disepakati untuk Santri ini." />
        </label>
        <p className="text-xs text-slate-600 dark:text-slate-300 sm:col-span-2">Catatan tetap terpisah per Santri. Buat permintaan dan persetujuan tersendiri untuk setiap peserta; jangan memasukkan identitas atau catatan peserta lain.</p>
      </fieldset>}
      {recordingRequest && form.serviceKind === "home_visit" && <fieldset className="grid gap-3 rounded-xl border border-sky-300/70 bg-sky-50/50 p-4 dark:border-sky-400/20 dark:bg-sky-950/10 sm:grid-cols-2">
        <legend className="px-1 text-sm font-semibold">Form laporan kunjungan rumah</legend>
        <label className="space-y-1.5 text-sm font-medium">Tujuan kunjungan
          <select required value={homeVisitDetails.purpose} onChange={(event) => setHomeVisitDetails((current) => ({ ...current, purpose: event.target.value }))} className={fieldClass}>
            {HOME_VISIT_PURPOSES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <label className="space-y-1.5 text-sm font-medium">Hasil kunjungan
          <select required value={homeVisitDetails.outcome} onChange={(event) => setHomeVisitDetails((current) => ({ ...current, outcome: event.target.value }))} className={fieldClass}>
            {HOME_VISIT_OUTCOMES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <label className="space-y-1.5 text-sm font-medium sm:col-span-2">Persetujuan dokumentasi dari Wali
          <select required value={homeVisitDetails.documentationConsent} onChange={(event) => setHomeVisitDetails((current) => ({ ...current, documentationConsent: event.target.value }))} className={fieldClass}>
            {HOME_VISIT_DOCUMENTATION_CONSENT.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
          <span className="block text-xs font-normal text-slate-500">Lampiran hanya bisa diaktifkan jika persetujuan Wali untuk dokumentasi sudah diperoleh. Persetujuan sesi biasa tidak otomatis mencakup foto atau dokumen.</span>
        </label>
        <label className="space-y-1.5 text-sm font-medium sm:col-span-2">Lokasi/alamat kunjungan
          <input required maxLength={300} value={homeVisitDetails.address} onChange={(event) => setHomeVisitDetails((current) => ({ ...current, address: event.target.value }))}
            className={fieldClass} autoComplete="off" />
          <span className="block text-xs font-normal text-slate-500">Alamat masuk ke catatan terenkripsi dan hanya terlihat oleh pembaca kasus yang berhak.</span>
        </label>
        <fieldset className="space-y-2 rounded-lg border border-slate-200 p-3 dark:border-white/10 sm:col-span-2">
          <legend className="px-1 text-sm font-semibold">Pihak yang hadir</legend>
          <div className="flex flex-wrap gap-x-4 gap-y-2">{HOME_VISIT_ATTENDEES.map(([value, label]) => <label key={value} className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={homeVisitDetails.attendees.includes(value)} onChange={(event) => setHomeVisitDetails((current) => ({
              ...current, attendees: event.target.checked ? [...current.attendees, value] : current.attendees.filter((item) => item !== value),
            }))} />{label}
          </label>)}</div>
        </fieldset>
        <label className="space-y-1.5 text-sm font-medium sm:col-span-2">Tindak lanjut yang disepakati
          <textarea required minLength={5} maxLength={1200} rows={3} value={homeVisitDetails.agreedActions}
            onChange={(event) => setHomeVisitDetails((current) => ({ ...current, agreedActions: event.target.value }))} className={fieldClass}
            placeholder="Ringkas dukungan atau langkah lanjutan yang disetujui." />
        </label>
        <p className="text-xs text-slate-600 dark:text-slate-300 sm:col-span-2">Persetujuan Santri dan Wali terpilih wajib ada sebelum kunjungan. Status persetujuan dokumentasi dicatat terpisah dalam catatan terenkripsi; lampiran tetap nonaktif sampai konselor mengaktifkannya pada kasus ini.</p>
      </fieldset>}
      {recordingRequest && <label className="block space-y-1.5 text-sm font-medium">{form.serviceKind === "individual" ? "Catatan rahasia" : "Catatan tambahan rahasia (opsional)"} · {counselingServiceKindLabel(form.serviceKind)}
        <textarea required={form.serviceKind === "individual"} maxLength={2500} rows={5} value={form.note} onChange={(event) => setForm((current) => ({ ...current, note: event.target.value }))}
          className={fieldClass} placeholder={form.serviceKind === "individual" ? COUNSELING_SERVICE_KINDS[form.serviceKind].noteTemplate : "Catat detail tambahan yang diperlukan; hindari identitas peserta lain."} />
        <span className={noteByteLength > 5000
          ? "block text-xs font-normal text-red-700 dark:text-red-300"
          : "block text-xs font-normal text-slate-500"}>
          {noteByteLength.toLocaleString("id-ID")} / 5.000 byte UTF-8. Rincian tersimpan terenkripsi dan tidak masuk antrean luring.
        </span>
      </label>}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={() => { setShowForm(false); setRecordingRequest(null); setSelectedCounselorIds([]); setForm((current) => ({ ...current, caseVisibility: "restricted", note: "", followUpOn: "" })); requestId.current = null; }} disabled={saving} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold">Batal</button>
        <button type="submit" disabled={saving || !form.studentId || (recordingRequest && (!composedNote || noteByteLength > 5000))
          || (!recordingRequest && (!selectedGuardianUserId || guardianLoading || Boolean(guardianError)))
          || candidateLoading || Boolean(candidateError) || (form.caseVisibility === "assigned_counselors" && selectedCounselorIds.length === 0)} className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{saving ? "Menyimpan…" : recordingRequest ? "Simpan catatan" : "Kirim permintaan persetujuan"}</button>
      </div>
    </form>}

    {!snapshot?.sessions.length ? <ERPEmptyState title="Belum ada sesi konseling" description="Catatan sesi yang diizinkan akan tampil di sini." />
      : <div className="space-y-3">{snapshot.sessions.map((session) => <article key={session.id} className="rounded-xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-slate-900">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div><h2 className="font-semibold text-slate-900 dark:text-slate-100">{session.studentName}</h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{dateLabel(session.sessionOn)} · {counselingServiceKindLabel(session.serviceKind)} · {TOPICS.find(([value]) => value === session.topicCode)?.[1] || "Lainnya"}</p></div>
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
        <CounselingCorrectionsPanel sessionId={session.id} canAppend={canCorrectCounseling
          && (role === "Admin" || role === "SuperAdmin" || session.counselorUserId === user?.uid
            || session.assignedCounselors.some((item) => item.userId === user?.uid))} />
        {(session.studentSummary || session.guardianSummary) && <section className="mt-3 rounded-lg border border-emerald-300/60 bg-emerald-50/50 p-3 text-sm dark:border-emerald-400/20 dark:bg-emerald-950/10">
          <h3 className="font-semibold text-emerald-900 dark:text-emerald-200">Ringkasan yang dibagikan</h3>
          {session.studentSummary && <p className="mt-2 whitespace-pre-wrap"><strong>Santri:</strong> {session.studentSummary}</p>}
          {session.guardianSummary && <p className="mt-2 whitespace-pre-wrap"><strong>Wali terpilih:</strong> {session.guardianSummary}</p>}
        </section>}
        <CounselingSharedSummaryEditor sessionId={session.id}
          initialStudentSummary={session.studentSummary} initialGuardianSummary={session.guardianSummary}
          canManage={canPublishCaseSummary && role === "Ustadz" && (session.counselorUserId === user?.uid
            || session.assignedCounselors.some((item) => item.userId === user?.uid))} />
        {canManageCaseOutputs && (session.counselorUserId === user?.uid
          || session.assignedCounselors.some((item) => item.userId === user?.uid)) && <fieldset className="mt-3 space-y-2 rounded-lg border border-slate-200 p-3 dark:border-white/10">
          <legend className="inline-flex items-center gap-1 px-1 text-xs font-semibold"><Settings2 className="h-3.5 w-3.5" />Pilihan keluaran kasus</legend>
          <p className="text-xs text-slate-500 dark:text-slate-400">Keluaran dimulai nonaktif. Mengaktifkan cetak/ekspor tidak memberi hak baca baru. Salinan yang sudah dibuat tidak dapat ditarik kembali.</p>
          <div className="flex flex-wrap gap-x-5 gap-y-2">
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={session.printEnabled} disabled={outputSavingSessionId === session.id}
                onChange={(event) => void saveCaseOutputPolicy(session.id, event.target.checked, session.exportEnabled)} />
              Izinkan cetak kasus ini
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={session.exportEnabled} disabled={outputSavingSessionId === session.id}
                onChange={(event) => void saveCaseOutputPolicy(session.id, session.printEnabled, event.target.checked)} />
              Izinkan ekspor kasus ini
            </label>
          </div>
          {outputSavingSessionId === session.id && <p className="text-xs text-slate-500">Menyimpan pilihan…</p>}
        </fieldset>}
        {canManageCaseAttachments && role === "Ustadz" && (session.counselorUserId === user?.uid
          || session.assignedCounselors.some((item) => item.userId === user?.uid)) && <fieldset className="mt-3 space-y-2 rounded-lg border border-slate-200 p-3 dark:border-white/10">
          <legend className="inline-flex items-center gap-1 px-1 text-xs font-semibold"><Paperclip className="h-3.5 w-3.5" />Kebijakan lampiran kasus</legend>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" checked={session.attachmentsEnabled} disabled={attachmentPolicySavingSessionId === session.id}
              onChange={(event) => void saveCaseAttachmentPolicy(session.id, event.target.checked)} />
            Izinkan lampiran privat untuk kasus ini
          </label>
          <p className="text-xs text-slate-500 dark:text-slate-400">Lampiran default nonaktif, dienkripsi sebelum disimpan, dan hanya tersedia bagi pembaca catatan kasus yang memiliki izin lampiran. Santri dan Wali tidak melihat berkas mentah.</p>
          {attachmentPolicySavingSessionId === session.id && <p role="status" className="text-xs text-slate-500">Menyimpan pilihan…</p>}
        </fieldset>}
        <CounselingAttachmentsPanel sessionId={session.id} enabled={session.attachmentsEnabled}
          canRead={canReadCaseAttachments} canManage={canManageCaseAttachments && role === "Ustadz"
            && (session.counselorUserId === user?.uid || session.assignedCounselors.some((item) => item.userId === user?.uid))} />
        {((session.printEnabled && canPrintCase) || (session.exportEnabled && canExportCase)) && <div className="mt-3 flex flex-wrap gap-2">
          {session.printEnabled && canPrintCase && <button type="button" onClick={() => printCase(session)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:text-slate-200 dark:hover:bg-white/5"><Printer className="h-4 w-4" />Cetak satu kasus</button>}
          {session.exportEnabled && canExportCase && <button type="button" onClick={() => void exportCase(session)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:text-slate-200 dark:hover:bg-white/5"><Download className="h-4 w-4" />Ekspor satu kasus</button>}
        </div>}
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
