import React, { useEffect, useState } from "react";
import { toERPUserMessage } from "../utils/userMessages";

export type PpdbSelectionTrack = { id: string; gradeId: string; name: string; quota: number; active: boolean; revision: number };
type Request = (path: string, init: RequestInit) => Promise<any>;
const control = "rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white";
const post = (body: unknown): RequestInit => ({ method: "POST", body: JSON.stringify(body) });

export function PpdbSelectionTracks({ grades, candidates, request }: {
  grades: Array<{ id: string; name: string }>;
  candidates: Array<{ id: string; name: string; registrationId: string }>;
  request: Request;
}) {
  const [tracks, setTracks] = useState<PpdbSelectionTrack[]>([]);
  const [gradeId, setGradeId] = useState("");
  const [editing, setEditing] = useState<PpdbSelectionTrack | null>(null);
  const [name, setName] = useState("");
  const [quota, setQuota] = useState(1);
  const [active, setActive] = useState(true);
  const [candidateId, setCandidateId] = useState("");
  const [candidateTrack, setCandidateTrack] = useState<{ gradeId: string | null; trackId: string | null } | null>(null);
  const [trackId, setTrackId] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  async function reload() {
    const result = await request("/api/ppdb/selection-tracks/read", post({}));
    if (!Array.isArray(result.tracks)) throw new Error("Daftar jalur belum dapat dimuat.");
    setTracks(result.tracks);
  }
  useEffect(() => { void reload().catch(e => setError(toERPUserMessage(e, "Permintaan belum dapat diproses. Silakan coba kembali."))); }, []);
  function reset() { setEditing(null); setName(""); setQuota(1); setActive(true); setGradeId(""); }
  async function save(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError(""); setMessage("");
    try {
      await request("/api/ppdb/selection-tracks", post({ action: "save", gradeId, name: name.trim(), quota, active,
        id: editing?.id, revision: editing?.revision }));
      await reload(); reset(); setMessage("Jalur seleksi disimpan.");
    } catch (e: any) { setError(toERPUserMessage(e, "Permintaan belum dapat diproses. Silakan coba kembali.")); } finally { setBusy(false); }
  }
  async function chooseCandidate(id: string) {
    setCandidateId(id); setCandidateTrack(null); setTrackId(""); setError(""); setMessage("");
    if (!id) return;
    setBusy(true);
    try {
      const result = await request("/api/ppdb/selection-tracks/read", post({ candidateId: id }));
      setCandidateTrack(result); setTrackId(result.trackId || "");
    } catch (e: any) { setError(toERPUserMessage(e, "Permintaan belum dapat diproses. Silakan coba kembali.")); } finally { setBusy(false); }
  }
  async function assign(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError(""); setMessage("");
    try {
      await request("/api/ppdb/selection-tracks", post({ action: "assign", candidateId, trackId: trackId || null,
        expectedTrackId: candidateTrack?.trackId || null }));
      setCandidateTrack(current => current ? { ...current, trackId: trackId || null } : current);
      setMessage("Jalur calon disimpan.");
    } catch (e: any) { setError(toERPUserMessage(e, "Permintaan belum dapat diproses. Silakan coba kembali.")); } finally { setBusy(false); }
  }
  return <section className="space-y-4 rounded-xl border border-slate-200 p-4 dark:border-slate-700">
    <h2 className="font-semibold">Jalur dan kuota seleksi</h2>
    {error && <p role="alert" className="text-sm text-rose-600">{error}</p>}
    {message && <p role="status" className="text-sm text-emerald-600">{message}</p>}
    <form onSubmit={save} className="flex flex-wrap items-end gap-3">
      <label className="grid gap-1 text-sm">Jenjang<select required className={control} value={gradeId} disabled={busy || !!editing} onChange={e => setGradeId(e.target.value)}>
        <option value="">Pilih jenjang</option>{grades.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}</select></label>
      <label className="grid gap-1 text-sm">Nama jalur<input required maxLength={120} className={control} value={name} onChange={e => setName(e.target.value)} /></label>
      <label className="grid gap-1 text-sm">Kuota<input required type="number" min={1} max={5000} className={control} value={quota} onChange={e => setQuota(Number(e.target.value))} /></label>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={active} onChange={e => setActive(e.target.checked)} />Aktif</label>
      <button disabled={busy} className={control}>{editing ? "Simpan perubahan" : "Tambah jalur"}</button>
      {editing && <button type="button" onClick={reset} className={control}>Batal</button>}
    </form>
    <div className="space-y-1">{tracks.map(t => <div key={t.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 py-2 text-sm dark:border-slate-700">
      <span>{grades.find(g => g.id === t.gradeId)?.name || "Jenjang"} · {t.name} · {t.quota} tempat · {t.active ? "Aktif" : "Nonaktif"}</span>
      <button type="button" disabled={busy} className={control} onClick={() => { setEditing(t); setGradeId(t.gradeId); setName(t.name); setQuota(t.quota); setActive(t.active); }}>Ubah</button>
    </div>)}</div>
    <form onSubmit={assign} className="flex flex-wrap items-end gap-3">
      <label className="grid gap-1 text-sm">Calon pada halaman ini<select className={control} value={candidateId} disabled={busy} onChange={e => void chooseCandidate(e.target.value)}>
        <option value="">Pilih calon</option>{candidates.map(c => <option key={c.id} value={c.id}>{c.registrationId} · {c.name}</option>)}</select></label>
      <label className="grid gap-1 text-sm">Jalur calon<select className={control} disabled={busy || !candidateTrack?.gradeId} value={trackId} onChange={e => setTrackId(e.target.value)}>
        <option value="">Belum ditetapkan</option>{tracks.filter(t => t.gradeId === candidateTrack?.gradeId && (t.active || t.id === candidateTrack?.trackId)).map(t => <option key={t.id} value={t.id} disabled={!t.active}>{t.name}{!t.active ? " · Nonaktif" : ""}</option>)}</select></label>
      <button disabled={busy || !candidateTrack?.gradeId} className={control}>Simpan jalur calon</button>
    </form>
  </section>;
}
