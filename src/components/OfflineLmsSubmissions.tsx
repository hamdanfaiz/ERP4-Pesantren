import React, { useEffect, useState } from "react";
import type { AuthUser } from "../contexts/AuthContext";
import { canQueueLmsSubmission, loadOfflineLmsSubmissions } from "../lib/offlineLmsSubmissions";
import { enqueueOffline } from "../lib/offlineOutbox";

export function OfflineLmsSubmissions({ user }: { user: AuthUser }) {
  const [reference, setReference] = useState<Awaited<ReturnType<typeof loadOfflineLmsSubmissions>>>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [queued, setQueued] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => {
    let active = true;
    let timer: number | undefined;
    void loadOfflineLmsSubmissions(user).catch(() => null).then(ref => {
      if (!active) return;
      setReference(ref);
      if (ref) timer = window.setTimeout(() => setReference(null), Math.max(0, ref.savedAt + 14400000 - Date.now()));
    });
    return () => { active = false; window.clearTimeout(timer); };
  }, [user]);
  if (!reference || !canQueueLmsSubmission(user)) return null;
  async function queue(id: string) {
    const responseText = (drafts[id] || "").trim();
    if (busy || !responseText || !reference?.assignments.some(a => a.id === id)) return;
    setBusy(true); setMessage("");
    try {
      const clientRequestId = crypto.randomUUID();
      await enqueueOffline({ tenantId: user.tenantId, actorId: user.uid }, clientRequestId, "lms-submission",
        { clientRequestId, assignmentId: id, responseText, resourceUrl: "" });
      setQueued(old => [...old, id]);
      setMessage("Jawaban masuk antrean. Pengumpulan dikonfirmasi setelah koneksi pulih.");
    } catch { setMessage("Jawaban belum dapat disimpan ke antrean."); }
    finally { setBusy(false); }
  }
  return <section className="space-y-3">
    <h2 className="text-lg font-semibold">Tugas tersimpan untuk luring</h2>
    <p className="text-sm text-slate-500">Salinan {new Date(reference.savedAt).toLocaleString("id-ID")}. Hanya pengumpulan pertama berbentuk teks. Tenggat dan izin diperiksa kembali saat sinkronisasi.</p>
    {reference.partial && <p className="text-sm">Sebagian tugas ditampilkan.</p>}
    {reference.assignments.map(a => {
      const expired = !a.allowLate && !!a.dueAt && Date.now() >= Date.parse(a.dueAt);
      return <article key={a.id} className="space-y-3 rounded-xl border border-slate-300 p-4 dark:border-white/15">
        <h3 className="font-semibold">{a.title}</h3>
        {a.dueAt && <p className="text-sm">Tenggat {new Date(a.dueAt).toLocaleString("id-ID")}</p>}
        <p className="whitespace-pre-wrap text-sm">{a.instructions}</p>
        {queued.includes(a.id) ? <p role="status">Menunggu sinkronisasi</p> : <>
          <textarea aria-label={"Jawaban " + a.title} className="w-full rounded-lg border border-slate-300 bg-transparent p-2 dark:border-white/20"
            maxLength={12000} value={drafts[a.id] || ""} onChange={e => setDrafts(old => ({ ...old, [a.id]: e.target.value }))} />
          <button type="button" disabled={busy || expired || !drafts[a.id]?.trim()} onClick={() => void queue(a.id)}
            className="rounded-lg bg-indigo-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">{expired ? "Tenggat berakhir" : "Simpan ke antrean"}</button>
        </>}
      </article>;
    })}
    {message && <p role="status" className="text-sm">{message}</p>}
  </section>;
}
