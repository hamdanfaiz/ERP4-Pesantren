import React, { useEffect, useState } from "react";
import { toERPUserMessage } from "../utils/userMessages";
import type { SelectionPolicy } from "../lib/ppdbSelectionPreview";
import { pendingMutationIds } from "../utils/pendingMutationId";

export type DecisionPreviewRow = { id: string; name: string; registrationId: string; rank: number | null;
  score: number | null; stage: string; evidenceHash: string };
export type DecisionScope = { gradeId: string; trackId: string; trackRevision: number | null; policy: SelectionPolicy };
type Request = (path: string, init: RequestInit) => Promise<any>;
const control = "rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white";
const post = (body: unknown): RequestInit => ({ method: "POST", body: JSON.stringify(body) });
const outcomes: Record<string, string> = { accepted: "Diterima", reserve: "Cadangan", rejected: "Ditolak" };
const states: Record<string, string> = { pending: "Menunggu", approved: "Disetujui", declined: "Usulan ditolak", superseded: "Digantikan" };

export function PpdbSelectionDecisions({ rows, scope, actor, canRequest, canReview, request, onReviewed }: {
  rows: DecisionPreviewRow[] | null; scope: DecisionScope | null; actor?: string;
  canRequest: boolean; canReview: boolean; request: Request; onReviewed: () => void;
}) {
  const [decisions, setDecisions] = useState<any[]>([]);
  const [view, setView] = useState<"pending" | "history">("pending");
  const [nextCursor, setNextCursor] = useState<{ createdAt: string; id: string } | null>(null);
  const [loading, setLoading] = useState(false);
  const [candidate, setCandidate] = useState(""); const [outcome, setOutcome] = useState("accepted");
  const [order, setOrder] = useState(1); const [reason, setReason] = useState("");
  const [reviewReasons, setReviewReasons] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false); const [error, setError] = useState(""); const [message, setMessage] = useState("");
  async function reload(cursor?: { createdAt: string; id: string }) {
    setLoading(true);
    try {
    const result = await request("/api/ppdb/selection-decisions/read", post({ state: view, cursor }));
    if (!Array.isArray(result.decisions)) throw new Error("Daftar keputusan belum dapat dimuat.");
    setDecisions(current => cursor ? [...current, ...result.decisions] : result.decisions);
    setNextCursor(result.nextCursor || null);
    } finally { setLoading(false); }
  }
  useEffect(() => { setDecisions([]); setNextCursor(null); setError(""); void reload().catch(e => setError(toERPUserMessage(e, "Permintaan belum dapat diproses. Silakan coba kembali."))); }, [view]);
  async function save(payload: Record<string, unknown>) {
    setBusy(true); setError(""); setMessage("");
    try {
      const lease = await pendingMutationIds.acquire("erp:ppdb:decision:" + actor + ":" + payload.action, payload);
      await request("/api/ppdb/selection-decisions", post({ ...payload, requestId: lease.requestId }));
      lease.clear();
      setCandidate(""); setReason(""); setReviewReasons({});
      if (payload.action === "approve") onReviewed();
      await reload(); setMessage("Keputusan diperbarui.");
    } catch (e: any) { setError(toERPUserMessage(e, "Keputusan belum dapat disimpan.")); } finally { setBusy(false); }
  }
  const eligible = (rows || []).filter(r => r.stage === "Interview" && r.rank !== null && r.score !== null);
  function submit(e: React.FormEvent) {
    e.preventDefault();
    const row = eligible.find(r => r.id === candidate);
    if (!row || !scope?.trackId || !scope.trackRevision) return;
    void save({ action: "request", candidateId: row.id, gradeId: scope.gradeId, trackId: scope.trackId,
      trackRevision: scope.trackRevision, weights: scope.policy.weights, quota: scope.policy.quota,
      rank: row.rank, evidenceHash: row.evidenceHash, outcome, reserveOrder: outcome === "reserve" ? order : null, reason });
  }
  return <section className="space-y-3 rounded-xl border border-slate-200 p-4 dark:border-slate-700">
    <h3 className="font-semibold">Keputusan seleksi dan cadangan</h3>
    <p className="text-sm text-slate-500">Pilih jalur dan tampilkan pratinjau. Usulan memerlukan alasan dan persetujuan pengguna lain. Penerimaan mengikuti kuota jalur.</p>
    {canRequest && scope?.trackId && rows && <form onSubmit={submit} className="flex flex-wrap items-end gap-2">
      <label className="grid text-sm">Calon<select className={control} required value={candidate} disabled={busy} onChange={e => setCandidate(e.target.value)}>
        <option value="">Pilih calon</option>{eligible.map(r => <option key={r.id} value={r.id}>{r.registrationId} · {r.name} · {r.rank}</option>)}</select></label>
      <label className="grid text-sm">Usulan<select className={control} value={outcome} onChange={e => setOutcome(e.target.value)}>
        {Object.entries(outcomes).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
      {outcome === "reserve" && <label className="grid text-sm">Urutan cadangan<input className={control} type="number" required min={1} max={5000} value={order} onChange={e => setOrder(Number(e.target.value))} /></label>}
      <label className="grid text-sm">Alasan<input className={control} required minLength={3} maxLength={1000} value={reason} onChange={e => setReason(e.target.value)} /></label>
      <button className={control} disabled={busy || !candidate}>Ajukan</button>
    </form>}
    {error && <p role="alert" className="text-sm text-rose-600">{error}</p>}
    {message && <p role="status" className="text-sm text-emerald-600">{message}</p>}
    <div className="flex flex-wrap gap-2">
      {(["pending", "history"] as const).map(v => <button type="button" className={control} key={v} disabled={busy || loading}
        aria-pressed={view === v} onClick={() => setView(v)}>{v === "pending" ? "Menunggu" : "Riwayat"}</button>)}
      <button type="button" className={control} disabled={busy || loading} onClick={() => void reload().catch(e => setError(toERPUserMessage(e, "Permintaan belum dapat diproses. Silakan coba kembali.")))}>Muat ulang</button>
    </div>
    {decisions.map(d => <div key={d.id} className="space-y-2 border-t border-slate-200 py-2 text-sm dark:border-slate-700">
      <p><strong>{d.registration_id} · {d.name}</strong> · {outcomes[d.outcome]}{d.reserve_order ? " #" + d.reserve_order : ""} · {states[d.state]}</p>
      <p>Peringkat {d.rank} · Nilai {d.score} · {d.reason}</p>
      {d.review_reason && <p>Catatan pemeriksa {d.review_reason}</p>}
      {canReview && d.state === "pending" && d.requested_by !== actor && <div className="flex flex-wrap gap-2">
        <input className={control} placeholder="Alasan pemeriksaan" maxLength={1000} value={reviewReasons[d.id] || ""}
          onChange={e => setReviewReasons(v => ({ ...v, [d.id]: e.target.value }))} />
        {(["approve", "decline"] as const).map(action => <button type="button" key={action} className={control}
          disabled={busy || (reviewReasons[d.id] || "").trim().length < 3}
          onClick={() => { if (window.confirm(action === "approve" ? "Setujui keputusan ini?" : "Tolak usulan ini?"))
            void save({ action, id: d.id, reason: reviewReasons[d.id].trim() }); }}>{action === "approve" ? "Setujui" : "Tolak usulan"}</button>)}
      </div>}
    </div>)}
    {nextCursor && <button type="button" className={control} disabled={busy || loading}
      onClick={() => void reload(nextCursor).catch(e => setError(toERPUserMessage(e, "Permintaan belum dapat diproses. Silakan coba kembali.")))}>Muat berikutnya</button>}
  </section>;
}
