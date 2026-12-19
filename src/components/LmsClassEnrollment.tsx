import React, { useState } from "react";

type Preview = { fingerprint: string; total: number; existing: number; newCount: number; added: number };
type Props = {
  courses: Array<{ id: string; title: string; status: string }>;
  classes: Array<{ id: string; name: string }>;
  disabled: boolean;
  request: (item: { courseId: string; classId: string; apply: boolean; fingerprint?: string }) => Promise<Preview>;
  onApplied: (added: number) => Promise<void>;
};
const input = "mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm dark:border-white/10 dark:bg-slate-950";

export function LmsClassEnrollment({ courses, classes, disabled, request, onApplied }: Props) {
  const [courseId, setCourseId] = useState("");
  const [classId, setClassId] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const inspect = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true); setError(""); setPreview(null);
    try { setPreview(await request({ courseId, classId, apply: false })); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Pratinjau belum dapat dimuat."); }
    finally { setBusy(false); }
  };
  const apply = async () => {
    if (!preview || !preview.newCount) return;
    setBusy(true); setError("");
    try {
      const result = await request({ courseId, classId, apply: true, fingerprint: preview.fingerprint });
      setPreview(null);
      await onApplied(result.added);
    } catch (cause) {
      setPreview(null);
      setError(cause instanceof Error ? cause.message : "Pendaftaran belum dapat disimpan.");
    } finally { setBusy(false); }
  };
  return <form onSubmit={inspect} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-slate-900">
    <h2 className="font-semibold">Daftarkan per kelas</h2>
    <p className="text-sm text-slate-500">Tinjau anggota kelas aktif sebelum mendaftarkan. Riwayat pendaftaran yang sudah ada tetap dipertahankan.</p>
    <label className="block text-sm">Kursus
      <select required className={input} disabled={disabled || busy} value={courseId} onChange={e => { setCourseId(e.target.value); setPreview(null); setError(""); }}>
        <option value="">Pilih kursus terbit</option>
        {courses.filter(c => c.status === "published").map(c => <option key={c.id} value={c.id}>{c.title}</option>)}
      </select>
    </label>
    <label className="block text-sm">Kelas
      <select required className={input} disabled={disabled || busy} value={classId} onChange={e => { setClassId(e.target.value); setPreview(null); setError(""); }}>
        <option value="">Pilih kelas</option>
        {classes.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
      </select>
    </label>
    <button disabled={disabled || busy || !courseId || !classId} className="rounded-xl border px-4 py-2 text-sm disabled:opacity-50">Tinjau pendaftaran</button>
    {preview && <div className="space-y-2 rounded-xl bg-slate-100 p-3 text-sm dark:bg-slate-950">
      <p>{preview.total} santri aktif · {preview.existing} sudah terdaftar · {preview.newCount} pendaftaran baru</p>
      <button type="button" disabled={disabled || busy || !preview.newCount} onClick={() => void apply()} className="rounded-xl bg-indigo-700 px-4 py-2 text-white disabled:opacity-50">Simpan pendaftaran</button>
    </div>}
    {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
  </form>;
}
