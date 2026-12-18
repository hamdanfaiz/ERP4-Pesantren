import React, { useCallback, useEffect, useRef, useState } from "react";
import { ERPEmptyState, ERPErrorState, ERPLoadingState } from "../components/ERPDesignSystem";
import { useAuth } from "../contexts/AuthContext";
import { normalizeTenantTimeZone, tenantLocalDateTimeToIso } from "../lib/tenantTimeZone";
import { isRolePermissionAllowed } from "../rbac";
import { changeGuardianVisit, createGuardianVisit, listGuardianVisits, type VisitSnapshot } from "../services/boardingVisitsApi";

const statusLabels: Record<string, string> = { pending: "Menunggu persetujuan", approved: "Disetujui",
  rejected: "Ditolak", cancelled: "Dibatalkan", checked_in: "Sedang berkunjung", completed: "Selesai" };
const field = "rounded-lg border border-slate-400/40 bg-transparent px-3 py-2 text-sm";
export function SupabaseBoardingVisitsManager() {
  const { role, user } = useAuth();
  const zone = normalizeTenantTimeZone(user?.tenantTimeZone);
  const canContacts = isRolePermissionAllowed(role, "boarding.field.visit-contacts", user?.modulePermissions);
  const canRequest = canContacts && isRolePermissionAllowed(role, "boarding.action.request-visit", user?.modulePermissions);
  const canProcess = canContacts && isRolePermissionAllowed(role, "boarding.action.process-visit", user?.modulePermissions);
  const [data, setData] = useState<VisitSnapshot | null>(null), [error, setError] = useState("");
  const [busy, setBusy] = useState(false), [student, setStudent] = useState("");
  const [names, setNames] = useState<string[]>([""]), [start, setStart] = useState(""), [end, setEnd] = useState("");
  const [rejectId, setRejectId] = useState(""), [reason, setReason] = useState("");
  const pending = useRef<{ fingerprint: string; id: string } | null>(null);
  const reload = useCallback(async () => { setData(await listGuardianVisits()); }, []);
  useEffect(() => { let active = true;
    listGuardianVisits().then(d => { if (active) setData(d); }).catch(e => { if (active) setError(e.message); });
    return () => { active = false; };
  }, []);
  async function mutate(payload: object, visitId?: string) {
    const fingerprint = JSON.stringify([visitId, payload]);
    if (pending.current?.fingerprint !== fingerprint) pending.current = { fingerprint, id: crypto.randomUUID() };
    setBusy(true); setError("");
    try {
      const body = { ...payload, clientRequestId: pending.current.id };
      if (visitId) await changeGuardianVisit(visitId, body); else await createGuardianVisit(body);
      pending.current = null; setRejectId(""); setReason("");
      if (!visitId) { setNames([""]); setStart(""); setEnd(""); setStudent(""); }
      await reload();
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  const format = (date: string) => new Intl.DateTimeFormat("id-ID", { timeZone: zone, dateStyle: "medium", timeStyle: "short" }).format(new Date(date));
  return <section className="space-y-5">
    <header><h2 className="text-xl font-semibold">Kunjungan Wali</h2>
      <p className="text-sm text-slate-500">Jadwal kunjungan santri dan persetujuan petugas.</p></header>
    {error && <ERPErrorState description={error} action={<button className={field} onClick={() => { setError(""); void reload().catch(e => setError(e.message)); }}>Muat ulang</button>} />}
    {!data && !error && <ERPLoadingState label="Memuat kunjungan…" />}
    {data && canRequest && <form className="space-y-3 rounded-xl border border-slate-500/40 p-4" onSubmit={e => {
      e.preventDefault();
      try {
        const startsAt = tenantLocalDateTimeToIso(start, zone), endsAt = tenantLocalDateTimeToIso(end, zone);
        void mutate({ studentId: student, visitors: names.map(n => n.trim()), startsAt, endsAt });
      } catch { setError("Tanggal atau waktu tidak valid."); }
    }}>
      <h3 className="font-semibold">Ajukan kunjungan</h3>
      <label className="grid gap-1 text-sm">Santri
        <select className={field} value={student} onChange={e => setStudent(e.target.value)} required>
          <option value="">Pilih santri</option>{data.students.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select></label>
      {names.map((name, i) => <div key={i} className="flex items-end gap-2">
        <label className="grid gap-1 text-sm">Nama pengunjung {i + 1}
          <input className={field} required maxLength={120} value={name}
            onChange={e => setNames(old => old.map((n, j) => i === j ? e.target.value : n))} /></label>
        {names.length > 1 && <button type="button" className={field} onClick={() => setNames(old => old.filter((_, j) => j !== i))}>Hapus</button>}
      </div>)}
      {names.length < 4 && <button type="button" className={field} onClick={() => setNames(old => [...old, ""])}>Tambah pengunjung</button>}
      <div className="flex flex-wrap gap-3">
        <label className="grid gap-1 text-sm">Mulai ({zone})<input className={field} type="datetime-local" required value={start} onChange={e => setStart(e.target.value)} /></label>
        <label className="grid gap-1 text-sm">Selesai ({zone})<input className={field} type="datetime-local" required value={end} onChange={e => setEnd(e.target.value)} /></label>
      </div>
      <button className={field} disabled={busy || !student}>Kirim pengajuan</button>
    </form>}
    {data && <div className="space-y-3">
      <h3 className="font-semibold">Daftar kunjungan</h3>
      <p className="text-sm text-slate-500">Menampilkan hingga 1.000 kunjungan terbaru.</p>
      {!data.visits.length && <ERPEmptyState title="Belum ada kunjungan" />}
      {data.visits.map(v => <article key={v.id} className="space-y-2 rounded-xl border border-slate-500/40 p-4">
        <div className="font-semibold">{v.studentName} · {statusLabels[v.status] || v.status}</div>
        <p className="text-sm">{format(v.startsAt)} – {format(v.endsAt)}</p>
        {v.visitors && <p className="text-sm">Pengunjung: {v.visitors.join(", ")}</p>}
        {v.note && <p className="text-sm">Alasan penolakan: {v.note}</p>}
        <div className="flex flex-wrap gap-2">
          {canRequest && v.requesterId === user?.uid && ["pending", "approved"].includes(v.status) &&
            <button disabled={busy} className={field} onClick={() => void mutate({ status: "cancelled" }, v.id)}>Batalkan</button>}
          {canProcess && v.status === "pending" && <>
            <button disabled={busy} className={field} onClick={() => void mutate({ status: "approved" }, v.id)}>Setujui</button>
            <button disabled={busy} className={field} onClick={() => { setRejectId(v.id); setReason(""); }}>Tolak</button>
          </>}
          {canProcess && v.status === "approved" && <button disabled={busy} className={field}
            onClick={() => void mutate({ status: "checked_in" }, v.id)}>Catat kedatangan</button>}
          {canProcess && v.status === "checked_in" && <button disabled={busy} className={field}
            onClick={() => void mutate({ status: "completed" }, v.id)}>Catat selesai</button>}
        </div>
        {rejectId === v.id && <form className="flex flex-wrap gap-2" onSubmit={e => {
          e.preventDefault(); void mutate({ status: "rejected", note: reason.trim() }, v.id);
        }}><input className={field} required maxLength={500} placeholder="Alasan penolakan" value={reason} onChange={e => setReason(e.target.value)} />
          <button className={field} disabled={busy || !reason.trim()}>Konfirmasi penolakan</button>
          <button type="button" className={field} onClick={() => setRejectId("")}>Batal</button></form>}
      </article>)}
    </div>}
  </section>;
}
