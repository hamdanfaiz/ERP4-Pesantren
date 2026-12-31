import React, { useEffect, useState } from "react";
import { toERPUserMessage } from "../utils/userMessages";
import { useAuth } from "../contexts/AuthContext";
import { pendingMutationIds } from "../utils/pendingMutationId";

type Row = Record<string, any>;
type Props = {
  entity: string;
  programs: Row[];
  call: (path: string, body?: unknown) => Promise<Row>;
  onSaved: () => Promise<void>;
};
const field = "rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100";
const button = "rounded-lg bg-emerald-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50";
const validAmount = (v: string) => /^[0-9]{1,14}$/.test(v) && BigInt(v) > 0n;

export function StudentSavingsBulkDeposits({ entity, programs, call, onSaved }: Props) {
  const { user } = useAuth();
  const [classes, setClasses] = useState<Row[]>([]);
  const [students, setStudents] = useState<Row[]>([]);
  const [classId, setClassId] = useState("");
  const [programId, setProgramId] = useState("");
  const [reference, setReference] = useState("");
  const [common, setCommon] = useState("");
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  useEffect(() => {
    let active = true;
    setLoading(true); setStudents([]); setAmounts({}); setError("");
    call("/class-options", { entity, classId: classId || null }).then(result => {
      if (active) { setClasses(result.classes || []); setStudents(result.students || []); }
    }).catch(e => { if (active) setError(toERPUserMessage(e, "Permintaan belum dapat diproses. Silakan coba kembali.")); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [entity, classId, call]);

  const selected = students.filter(s => Object.prototype.hasOwnProperty.call(amounts, s.id));
  const valid = selected.length > 0 && selected.every(s => validAmount(amounts[s.id]));
  const total = valid ? selected.reduce((sum, s) => sum + BigInt(amounts[s.id]), 0n) : 0n;
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!valid || !programId || !classId || reference.trim().length < 3) return;
    if (!window.confirm(`Ajukan ${selected.length} setoran sejumlah Rp ${total.toLocaleString("id-ID")}? Setoran memerlukan persetujuan pemeriksa lain.`)) return;
    setSaving(true); setError(""); setNotice("");
    try {
      const payload = { action: "bulk_deposit", entityId: entity, programId, classId, reference: reference.trim(),
        items: selected.map(s => ({ studentId: s.id, amount: amounts[s.id] })) };
      const lease = await pendingMutationIds.acquire("erp:student-savings:bulk-deposit", { tenantId: user?.tenantId, actorId: user?.uid, payload });
      await call("/bulk-deposits", { requestId: lease.requestId, payload });
      lease.clear(); setAmounts({}); setReference(""); setNotice("Setoran berhasil diajukan untuk persetujuan.");
      try { await onSaved(); } catch { setError("Setoran tersimpan. Muat ulang daftar untuk melihat perubahan."); }
    } catch (e: any) { setError(toERPUserMessage(e, "Permintaan belum dapat diproses. Silakan coba kembali.")); } finally { setSaving(false); }
  }
  return <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
    <h4 className="font-semibold">Setoran sekaligus per kelas</h4>
    <form className="space-y-3" onSubmit={submit}>
      <div className="flex flex-wrap gap-3">
        <label className="grid gap-1 text-sm">Kelas<select className={field} required value={classId} disabled={saving} onChange={e => { setClassId(e.target.value); setNotice(""); }}>
          <option value="">Pilih kelas</option>{classes.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
        <label className="grid gap-1 text-sm">Program<select className={field} required value={programId} disabled={saving} onChange={e => setProgramId(e.target.value)}>
          <option value="">Pilih program</option>{programs.filter(p => p.status === "approved").map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
        <label className="grid gap-1 text-sm">Referensi<input className={field} required minLength={3} maxLength={500} value={reference} onChange={e => setReference(e.target.value)} /></label>
      </div>
      {loading && <p role="status">Memuat daftar santri…</p>}
      {error && <p role="alert" className="text-rose-600">{error}</p>}
      {notice && <p role="status" className="text-emerald-600">{notice}</p>}
      {classId && !loading && <>
        <div className="flex flex-wrap items-end gap-2">
          <label className="grid gap-1 text-sm">Nominal bersama<input className={field} inputMode="numeric" value={common} onChange={e => setCommon(e.target.value)} /></label>
          <button type="button" className={field} disabled={!validAmount(common) || saving} onClick={() => setAmounts(Object.fromEntries(students.map(s => [s.id, common])))}>Pilih semua dengan nominal ini</button>
          <button type="button" className={field} disabled={saving} onClick={() => setAmounts({})}>Kosongkan pilihan</button>
        </div>
        {!students.length && <p>Belum ada santri aktif di kelas ini.</p>}
        <div className="max-h-80 overflow-auto">
          {students.map(s => {
            const checked = Object.prototype.hasOwnProperty.call(amounts, s.id);
            return <div key={s.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 py-2 dark:border-slate-700">
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={checked} disabled={saving} onChange={e => {
                const next = { ...amounts }; if (e.target.checked) next[s.id] = validAmount(common) ? common : ""; else delete next[s.id]; setAmounts(next);
              }} />{s.nis} · {s.name}</label>
              <input aria-label={"Nominal " + s.name} className={field} inputMode="numeric" disabled={!checked || saving} value={amounts[s.id] || ""}
                onChange={e => setAmounts({ ...amounts, [s.id]: e.target.value })} />
            </div>;
          })}
        </div>
        <p className="text-sm">{selected.length} santri dipilih · {valid ? "Rp " + total.toLocaleString("id-ID") : "Periksa nominal"}</p>
        <button className={button} disabled={!valid || !programId || saving || reference.trim().length < 3}>Ajukan setoran</button>
      </>}
    </form>
  </section>;
}
