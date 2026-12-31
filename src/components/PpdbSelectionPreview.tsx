import React, { useEffect, useState } from "react";
import { toERPUserMessage } from "../utils/userMessages";
import type { PpdbSelectionTrack } from "./PpdbSelectionTracks";
import { ppdbSelectionReport, validSelectionPolicy, type SelectionPolicy, type SelectionReportRow } from "../lib/ppdbSelectionPreview";
import { downloadAccountingPdf, downloadAccountingWorkbook } from "../utils/accountingReportExport";
import { PpdbSelectionDecisions, type DecisionPreviewRow, type DecisionScope } from "./PpdbSelectionDecisions";

type ResultRow = SelectionReportRow & DecisionPreviewRow;
type Props = {
  grades: Array<{ id: string; name: string }>;
  religious: boolean;
  trackVersion: number;
  canExport: boolean;
  actor?: string;
  canRequestDecision: boolean;
  canReviewDecision: boolean;
  request: (path: string, init: RequestInit) => Promise<any>;
};
const field = "mt-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white";
export function PpdbSelectionPreview({ grades, religious, request, trackVersion, canExport, actor, canRequestDecision, canReviewDecision }: Props) {
  const [gradeId, setGradeId] = useState("");
  const [trackId, setTrackId] = useState("");
  const [tracks, setTracks] = useState<PpdbSelectionTrack[]>([]);
  useEffect(() => {
    let live = true;
    void request("/api/ppdb/selection-tracks/read", { method: "POST", body: "{}" })
      .then(result => { if (live && Array.isArray(result.tracks)) setTracks(result.tracks); })
      .catch(() => { if (live) setTracks([]); });
    return () => { live = false; };
  }, [trackVersion]);
  const [policy, setPolicy] = useState<SelectionPolicy>({ weights: religious
    ? { exam: 50, interview: 25, religious: 25 } : { exam: 60, interview: 40, religious: 0 }, quota: 1 });
  const [rows, setRows] = useState<ResultRow[] | null>(null);
  const [scope, setScope] = useState<{ grade: string; track: string; policy: SelectionPolicy; decision: DecisionScope } | null>(null);
  const [exporting, setExporting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [page, setPage] = useState(0);
  function change(next: SelectionPolicy) { setPolicy(next); setRows(null); setError(""); setPage(0); }
  async function preview(e: React.FormEvent) {
    e.preventDefault();
    if (!gradeId || !validSelectionPolicy(policy)) return;
    setBusy(true); setError(""); setRows(null); setPage(0);
    try {
      const result = await request("/api/ppdb/selection-preview", { method: "POST", body: JSON.stringify({ gradeId, ...policy, ...(trackId ? { trackId } : {}) }) });
      if (!Array.isArray(result.rows) || typeof result.gradeName !== "string" || !Number.isInteger(result.quota)) throw new Error("Pratinjau belum dapat dimuat.");
      const reportPolicy = { ...policy, quota: result.quota };
      ppdbSelectionReport(result.rows, reportPolicy, result.gradeName, String(result.trackName || ""));
      setScope({ grade: result.gradeName, track: String(result.trackName || ""), policy: reportPolicy,
        decision: { gradeId, trackId, trackRevision: result.trackRevision ?? null, policy: reportPolicy } });
      setRows(result.rows);
    } catch (e: any) { setError(toERPUserMessage(e, "Pratinjau belum dapat dimuat.")); } finally { setBusy(false); }
  }
  async function exportReport(format: "pdf" | "xlsx") {
    if (!canExport || !rows?.length || !scope || exporting) return;
    setExporting(true); setError("");
    try {
      const table = ppdbSelectionReport(rows, scope.policy, scope.grade, scope.track);
      if (format === "pdf") await downloadAccountingPdf(table, "pratinjau-seleksi-ppdb.pdf");
      else downloadAccountingWorkbook(table, "pratinjau-seleksi-ppdb.xlsx");
    } catch { setError("Laporan belum dapat diunduh. Silakan coba kembali."); } finally { setExporting(false); }
  }
  return <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
    <h2 className="font-semibold">Pratinjau peringkat seleksi</h2>
    <p className="text-sm text-slate-500">Atur bobot dan kuota untuk membandingkan hasil. Keputusan jalur memerlukan pengajuan dan persetujuan terpisah.</p>
    <form onSubmit={preview} className="space-y-3">
      <div className="flex flex-wrap items-end gap-3">
        <label className="grid text-sm">Jenjang tujuan<select required disabled={busy} className={field} value={gradeId} onChange={e => { setGradeId(e.target.value); setTrackId(""); setRows(null); setError(""); setPage(0); }}>
          <option value="">Pilih jenjang</option>{grades.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}</select></label>
        <label className="grid text-sm">Jalur<select className={field} disabled={busy || !gradeId} value={trackId} onChange={e => {
          const id = e.target.value; setTrackId(id); setRows(null); setPage(0); setError("");
          const track = tracks.find(t => t.id === id); if (track) setPolicy(p => ({ ...p, quota: track.quota }));
        }}><option value="">Seluruh jenjang</option>{tracks.filter(t => t.gradeId === gradeId && t.active).map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
        {([["exam", "Ujian masuk (%)"], ["interview", "Wawancara (%)"], ...(religious ? [["religious", "Keagamaan (%)"]] : [])] as Array<[keyof SelectionPolicy["weights"], string]>).map(([key, label]) =>
          <label key={key} className="grid text-sm">{label}<input className={field} disabled={busy} required type="number" min={0} max={100} step={1} value={policy.weights[key]}
            onChange={e => change({ ...policy, weights: { ...policy.weights, [key]: Number(e.target.value) } })} /></label>)}
        <label className="grid text-sm">Kuota<input className={field} disabled={busy} required type="number" min={1} max={5000} step={1} value={policy.quota} readOnly={!!trackId}
          onChange={e => change({ ...policy, quota: Number(e.target.value) })} /></label>
        <button className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50" disabled={busy || !gradeId || !validSelectionPolicy(policy)}>{busy ? "Menghitung…" : "Tampilkan peringkat"}</button>
      </div>
      {policy.weights.exam + policy.weights.interview + policy.weights.religious !== 100 && <p className="text-sm text-amber-700">Jumlah bobot harus 100%.</p>}
    </form>
    {error && <p role="alert" className="text-sm text-rose-600">{error}</p>}
    {rows && <div className="space-y-2">
      <p className="text-sm text-slate-500">{rows.length} pendaftar. Nilai seri mendapat peringkat yang sama. Hasil pada batas kuota perlu ditinjau panitia.</p>
      {canExport && rows.length > 0 && <div className="flex gap-2">{(["pdf", "xlsx"] as const).map(format => <button key={format} type="button"
        className={field} disabled={exporting || busy} onClick={() => void exportReport(format)}>Unduh {format === "pdf" ? "PDF" : "Excel"}</button>)}</div>}
      <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr><th>Peringkat</th><th>Pendaftar</th><th>Nilai</th><th>Pratinjau</th></tr></thead>
        <tbody>{rows.slice(page * 100, (page + 1) * 100).map(row => <tr key={row.id} className="border-t border-slate-200 dark:border-slate-700">
          <td className="py-2">{row.rank ?? "—"}</td><td>{row.registrationId} · {row.name}</td><td>{row.score?.toLocaleString("id-ID") ?? "—"}</td>
          <td>{row.group === "within" ? "Dalam batas kuota" : row.group === "reserve" ? "Di luar batas kuota" : row.group === "review" ? "Nilai seri pada batas kuota · perlu ditinjau" : "Nilai belum lengkap"}</td>
        </tr>)}</tbody></table></div>
      {!rows.length && <p>Belum ada pendaftar untuk jenjang ini.</p>}
      <div className="flex gap-3"><button className={field} disabled={!page} onClick={() => setPage(page - 1)}>Sebelumnya</button>
        <button className={field} disabled={(page + 1) * 100 >= rows.length} onClick={() => setPage(page + 1)}>Berikutnya</button></div>
    </div>}
    {(canRequestDecision || canReviewDecision) && <PpdbSelectionDecisions rows={rows} scope={rows ? scope?.decision || null : null}
      actor={actor} canRequest={canRequestDecision} canReview={canReviewDecision} request={request}
      onReviewed={() => { setRows(null); setScope(null); }} />}
  </section>;
}
