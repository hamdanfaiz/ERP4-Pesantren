import React, { useEffect, useState } from "react";
import { toERPUserMessage } from "../utils/userMessages";

type Enrollment = { id: string; studentName: string; status: string; updatedAt: string };
type Page = { rows: Enrollment[]; hasMore: boolean };
type Change = { enrollmentId: string; expectedUpdatedAt: string; status: string; reason: string };
type Props = {
  courses: Array<{ id: string; title: string }>; disabled: boolean;
  load: (courseId: string, offset: number) => Promise<Page>;
  save: (change: Change) => Promise<boolean>;
};
const field = "w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-white/10 dark:bg-slate-950";
const labels: Record<string, string> = { active: "Aktif", withdrawn: "Ditarik", completed: "Selesai" };

export function LmsEnrollmentLifecycle({ courses, disabled, load, save }: Props) {
  const [course, setCourse] = useState(""), [offset, setOffset] = useState(0);
  const [page, setPage] = useState<Page | null>(null), [selected, setSelected] = useState("");
  const [target, setTarget] = useState(""), [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [version, setVersion] = useState(0);
  const item = page?.rows.find(r => r.id === selected);
  const choices = item?.status === "active" ? ["withdrawn", "completed"] : item?.status === "withdrawn" ? ["active"] : [];
  useEffect(() => {
    let live = true;
    setPage(null); setSelected(""); setTarget(""); setReason(""); setError("");
    if (!course) { setBusy(false); return; }
    setBusy(true);
    load(course, offset).then(result => { if (live) setPage(result); })
      .catch(cause => { if (live) setError(toERPUserMessage(cause, "Riwayat belum dapat dimuat.")); })
      .finally(() => { if (live) setBusy(false); });
    return () => { live = false; };
  }, [course, offset, version, load]);
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!item || !choices.includes(target) || reason.trim().length < 5 || busy) return;
    setBusy(true); setError("");
    try {
      const ok = await save({ enrollmentId: item.id, expectedUpdatedAt: item.updatedAt, status: target, reason: reason.trim() });
      if (ok) setVersion(v => v + 1);
      else setError("Perubahan belum terkonfirmasi. Muat ulang riwayat sebelum mencoba kembali.");
    } catch (cause) { setError(toERPUserMessage(cause, "Perubahan belum dapat disimpan.")); }
    finally { setBusy(false); }
  }
  return <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-slate-900">
    <h2 className="font-semibold">Status pendaftaran kursus</h2>
    <p className="text-sm text-slate-500">Tinjau riwayat sebelum mengubah status. Penyelesaian bersifat final. Setiap perubahan mencatat alasan dan petugas.</p>
    <label className="block space-y-1 text-sm">Kursus<select className={field} value={course} disabled={disabled || busy}
      onChange={e => { setCourse(e.target.value); setOffset(0); }}>
      <option value="">Pilih kursus</option>{courses.map(c => <option key={c.id} value={c.id}>{c.title}</option>)}
    </select></label>
    {page && <><label className="block space-y-1 text-sm">Pendaftaran<select className={field} value={selected} disabled={disabled || busy}
      onChange={e => { setSelected(e.target.value); setTarget(""); setReason(""); setError(""); }}>
      <option value="">Pilih pendaftaran</option>{page.rows.map(r => <option key={r.id} value={r.id}>{r.studentName} · {labels[r.status] || r.status}</option>)}
    </select></label>
    {!page.rows.length && <p className="text-sm">Belum ada pendaftaran.</p>}
    <div className="flex gap-3 text-sm"><button type="button" disabled={busy || !offset} onClick={() => setOffset(n => Math.max(0, n - 100))}>Sebelumnya</button>
      <button type="button" disabled={busy || !page.hasMore} onClick={() => setOffset(n => n + 100)}>Berikutnya</button></div></>}
    {!!choices.length && <form onSubmit={submit} className="space-y-2">
      <label className="block space-y-1 text-sm">Status baru<select required className={field} value={target} onChange={e => setTarget(e.target.value)}>
        <option value="">Pilih status</option>{choices.map(s => <option key={s} value={s}>{labels[s]}</option>)}
      </select></label>
      <label className="block space-y-1 text-sm">Alasan<textarea required minLength={5} maxLength={500} className={field} value={reason} onChange={e => setReason(e.target.value)} /></label>
      <button className="rounded-xl bg-indigo-700 px-4 py-2 text-white disabled:opacity-50" disabled={disabled || busy || !target || reason.trim().length < 5}>Simpan perubahan status</button>
    </form>}
    <button type="button" disabled={busy || !course} onClick={() => setVersion(v => v + 1)} className="text-sm underline">Muat ulang riwayat</button>
    {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
  </section>;
}
