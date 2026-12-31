import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Clock3, RefreshCw, ShieldCheck, Users } from "lucide-react";
import { getAccessToken } from "../authSession";
import { toERPUserMessage } from "../utils/userMessages";
import type { UserAccessMonthlyReviewState } from "../server/supabaseUserAccessReview";

function formatMonth(value: string) {
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("id-ID", { month: "long", year: "numeric", timeZone: "UTC" }).format(date);
}

function formatDateTime(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short" }).format(date);
}

async function requestReview<T>(method: "GET" | "POST", body?: Record<string, unknown>): Promise<T> {
  const token = await getAccessToken();
  const response = await fetch("/api/users/access-reviews/monthly", {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(toERPUserMessage(payload.error, "Tinjauan akses belum dapat dimuat."));
  return payload as T;
}

export function UserAccessMonthlyReview({ enabled }: { enabled: boolean }) {
  const [state, setState] = useState<UserAccessMonthlyReviewState | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const next = await requestReview<UserAccessMonthlyReviewState>("GET");
      setState(next);
      setConfirmed(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Ringkasan tinjauan akses belum dapat dimuat.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (enabled) void refresh();
  }, [enabled, refresh]);

  if (!enabled) return null;
  const alreadyReviewed = Boolean(state?.history.some((entry) =>
    entry.reviewMonth === state.reviewMonth && entry.snapshotSha256 === state.snapshotSha256));

  const recordReview = async () => {
    if (!state || !confirmed || saving) return;
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const result = await requestReview<{ alreadyApplied: boolean }>("POST", { snapshotSha256: state.snapshotSha256 });
      setSuccess(result.alreadyApplied ? "Snapshot akses ini sudah pernah ditinjau pada bulan ini." : "Tinjauan akses bulan ini berhasil dicatat.");
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Tinjauan akses belum dapat dicatat.");
    } finally {
      setSaving(false);
      setConfirmed(false);
    }
  };

  return <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-slate-900" aria-labelledby="user-access-review-title">
    <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
      <div className="flex items-start gap-3">
        <span className="rounded-xl border border-emerald-500/20 bg-emerald-500/10 p-2 text-emerald-600 dark:text-emerald-400"><ShieldCheck className="h-5 w-5" /></span>
        <div>
          <h2 id="user-access-review-title" className="font-semibold text-slate-900 dark:text-slate-100">Tinjauan akses bulanan</h2>
          <p className="mt-1 max-w-3xl text-sm text-slate-600 dark:text-slate-400">
            Periksa status, peran, unit, dan izin tersimpan pada daftar akun tenant ini. Catatan hanya menyimpan jumlah akun, waktu, peran peninjau, dan fingerprint snapshot; nama, email, serta isi izin tidak disalin.
          </p>
        </div>
      </div>
      <button type="button" onClick={() => void refresh()} disabled={loading || saving}
        className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/10 dark:text-slate-200 dark:hover:bg-white/5">
        <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /> Muat ulang
      </button>
    </div>

    {loading && !state ? <p role="status" className="mt-4 text-sm text-slate-500 dark:text-slate-400">Memuat ringkasan akses…</p> : null}
    {error ? <p role="alert" className="mt-4 rounded-xl border border-rose-500/20 bg-rose-500/10 p-3 text-sm text-rose-700 dark:text-rose-300">{error}</p> : null}
    {success ? <p role="status" className="mt-4 flex items-center gap-2 rounded-xl border border-emerald-500/20 bg-emerald-500/10 p-3 text-sm text-emerald-700 dark:text-emerald-300"><CheckCircle2 className="h-4 w-4" />{success}</p> : null}

    {state ? <>
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-white/10 dark:bg-white/[0.03]"><p className="text-xs text-slate-500 dark:text-slate-400">Periode</p><p className="mt-1 font-semibold text-slate-900 dark:text-slate-100">{formatMonth(state.reviewMonth)}</p></div>
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-white/10 dark:bg-white/[0.03]"><p className="text-xs text-slate-500 dark:text-slate-400">Akun aktif</p><p className="mt-1 flex items-center gap-2 font-semibold text-slate-900 dark:text-slate-100"><Users className="h-4 w-4 text-emerald-600" />{state.activeProfileCount} dari {state.profileCount}</p></div>
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-white/10 dark:bg-white/[0.03]"><p className="text-xs text-slate-500 dark:text-slate-400">Akun nonaktif</p><p className="mt-1 font-semibold text-slate-900 dark:text-slate-100">{state.inactiveProfileCount}</p></div>
      </div>
      <div className="mt-4 flex flex-col gap-3 border-t border-slate-200 pt-4 dark:border-white/10">
        {alreadyReviewed ? <p role="status" className="text-sm text-emerald-700 dark:text-emerald-300">Snapshot saat ini sudah ditinjau bulan ini. Perubahan akses baru akan membuat snapshot berikutnya berbeda.</p> : <>
          <label className="flex items-start gap-2 text-sm text-slate-700 dark:text-slate-300">
            <input type="checkbox" className="mt-0.5 accent-emerald-600" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} disabled={saving} />
            <span>Saya telah memeriksa daftar pengguna dan meninjau status, peran, unit, serta izin tersimpan pada tenant ini.</span>
          </label>
          <button type="button" onClick={() => void recordReview()} disabled={!confirmed || saving || loading}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50 sm:w-fit">
            <ShieldCheck className="h-4 w-4" /> {saving ? "Mencatat…" : "Catat peninjauan akses"}
          </button>
        </>}
      </div>
      <div className="mt-4 border-t border-slate-200 pt-4 dark:border-white/10">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-800 dark:text-slate-200"><Clock3 className="h-4 w-4" /> Riwayat terbaru</h3>
        {state.history.length ? <ul className="mt-2 space-y-2">
          {state.history.map((entry) => <li key={entry.id} className="flex flex-col gap-1 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:bg-white/[0.03] dark:text-slate-400 sm:flex-row sm:items-center sm:justify-between">
            <span>{formatMonth(entry.reviewMonth)} · {entry.reviewerRole === "super_admin" ? "SuperAdmin" : "Admin"} · {entry.activeProfileCount} aktif / {entry.inactiveProfileCount} nonaktif dari {entry.profileCount} akun</span>
            <time dateTime={entry.reviewedAt}>{formatDateTime(entry.reviewedAt)}</time>
          </li>)}
        </ul> : <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">Belum ada tinjauan yang dicatat.</p>}
      </div>
    </> : null}
  </section>;
}

