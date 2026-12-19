import React, { useEffect, useState } from "react";
import type { AuthUser } from "../contexts/AuthContext";
import { ACADEMIC_ATTENDANCE_STATUSES, type AcademicAttendanceStatus } from "../lib/academicClassAttendanceReport";
import { loadOfflineClassAttendance, queueOfflineClassAttendance, type OfflineClassAttendance } from "../lib/offlineAcademicClassAttendance";
import { OFFLINE_PREF_CHANGED, OUTBOX_CHANGED, OUTBOX_SYNCED } from "../lib/offlineOutbox";

export const CLASS_ATTENDANCE_REFERENCE_CHANGED = "erp4:class-attendance-reference";
export function OfflineAcademicClassAttendance({ user }: { user: AuthUser }) {
  const [ref, setRef] = useState<OfflineClassAttendance | null>(null);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Record<string, AcademicAttendanceStatus>>({});
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true, timer: number | undefined;
    const reload = () => {
      void loadOfflineClassAttendance(user).catch(() => null).then(value => {
        if (!active) return;
        setRef(value); window.clearTimeout(timer);
        if (!value) { setOpen(false); setDraft({}); }
        else timer = window.setTimeout(() => { setRef(null); setOpen(false); setDraft({}); }, Math.max(0, value.savedAt + 14400000 - Date.now()));
      });
    };
    reload();
    for (const event of [OFFLINE_PREF_CHANGED, OUTBOX_CHANGED, OUTBOX_SYNCED, CLASS_ATTENDANCE_REFERENCE_CHANGED]) window.addEventListener(event, reload);
    return () => {
      active = false; window.clearTimeout(timer);
      for (const event of [OFFLINE_PREF_CHANGED, OUTBOX_CHANGED, OUTBOX_SYNCED, CLASS_ATTENDANCE_REFERENCE_CHANGED]) window.removeEventListener(event, reload);
    };
  }, [user]);
  async function submit() {
    if (!ref || busy) return;
    setBusy(true); setMessage("");
    try {
      await queueOfflineClassAttendance(user, draft);
      setRef(null); setOpen(false); setDraft({});
      setMessage("Kehadiran masuk antrean. Periksa hasil sinkronisasi saat layanan tersedia.");
    } catch { setMessage("Kehadiran belum dapat dimasukkan ke antrean. Muat ulang saat daring."); }
    finally { setBusy(false); }
  }
  if (!ref) return message ? <p role="status" className="text-sm">{message}</p> : null;
  return <section className="space-y-3 rounded-xl border border-slate-300 p-4 dark:border-white/15">
    <button type="button" className="font-semibold underline" onClick={() => setOpen(v => !v)}>
      Catat dari salinan luring · {ref.className} · {ref.date}</button>
    {open && <>
      <p className="text-sm text-slate-500">Hanya santri yang belum dicatat pada salinan terakhir. Perubahan yang bertentangan akan ditahan untuk ditinjau.</p>
      {ref.students.map(s => <label key={s.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
        {s.name}<select className="rounded-lg border border-slate-300 bg-transparent p-2 dark:border-white/20" value={draft[s.id] || ""}
          onChange={e => setDraft(old => { const next = { ...old }; if (e.target.value) next[s.id] = e.target.value as AcademicAttendanceStatus; else delete next[s.id]; return next; })}>
          <option value="">Belum dicatat</option>{ACADEMIC_ATTENDANCE_STATUSES.map(status => <option key={status}>{status}</option>)}
        </select></label>)}
      <button type="button" disabled={busy || !Object.keys(draft).length} className="rounded-lg bg-emerald-700 px-3 py-2 text-white disabled:opacity-50"
        onClick={() => void submit()}>Simpan ke antrean</button>
    </>}
    {message && <p role="status" className="text-sm">{message}</p>}
  </section>;
}
