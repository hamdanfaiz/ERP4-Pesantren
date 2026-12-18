import React, { useEffect, useState } from "react";
import type { AuthUser } from "../contexts/AuthContext";
import { canQueueJournal, loadOfflineJournal, type OfflineJournalReference } from "../lib/offlineAcademicJournal";
import { enqueueOffline, offlineDeviceEnabled } from "../lib/offlineOutbox";
import { normalizeTenantTimeZone, tenantDate } from "../lib/tenantTimeZone";

export async function queueAcademicJournal(user: AuthUser, record: Record<string, unknown>) {
  if (!canQueueJournal(user)) throw new Error("Izin jurnal KBM tidak tersedia.");
  const scope = { tenantId: user.tenantId, actorId: user.uid };
  const id = String(record.clientRequestId || "");
  await enqueueOffline(scope, id, "academic-journal", record);
}

export function OfflineAcademicJournal({ user }: { user: AuthUser }) {
  const [reference, setReference] = useState<OfflineJournalReference | null | undefined>(undefined);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ date: tenantDate(new Date(), normalizeTenantTimeZone(user.tenantTimeZone)),
    classReferenceId: "", subjectReferenceId: "", teacherUserId: "", topic: "", competency: "",
    attendancePresent: "0", attendanceAbsent: "0", attendanceExcused: "0" });
  const scope = { tenantId: user.tenantId, actorId: user.uid };
  useEffect(() => {
    let active = true;
    let timer: number | undefined;
    void loadOfflineJournal(user).catch(() => null).then((value) => {
      if (!active) return;
      setReference(value);
      if (value) timer = window.setTimeout(() => setReference(null), Math.max(0, value.savedAt + 4 * 60 * 60 * 1000 - Date.now()));
    });
    return () => { active = false; window.clearTimeout(timer); };
  }, [user]);
  const change = (key: keyof typeof form, value: string) => setForm((current) => ({ ...current, [key]: value }));
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (saving || !reference || !offlineDeviceEnabled(scope) || !canQueueJournal(user)) return;
    setSaving(true); setError(""); setMessage("");
    try {
      await queueAcademicJournal(user, { ...form, ...(reference.unitsEnabled ? { organizationUnitId: reference.unitId } : {}),
        teacherUserId: user.role === "Ustadz" ? user.uid : form.teacherUserId, clientRequestId: crypto.randomUUID() });
      setMessage("Jurnal masuk antrean lokal dan akan dikirim saat koneksi tersedia.");
      setForm((current) => ({ ...current, topic: "", competency: "", attendancePresent: "0", attendanceAbsent: "0", attendanceExcused: "0" }));
    } catch { setError("Jurnal belum dapat disimpan ke antrean lokal."); }
    finally { setSaving(false); }
  }
  if (!canQueueJournal(user) || !offlineDeviceEnabled(scope) || !reference) return null;
  const field = "mt-1 w-full rounded-lg border border-slate-300 bg-transparent p-2 dark:border-white/20";
  const label = "block text-sm font-medium";
  return <section className="space-y-4 rounded-xl border border-slate-300 p-4 dark:border-white/15">
    <h2 className="text-lg font-semibold">Jurnal KBM offline</h2>
    <p className="text-sm text-slate-500">Referensi terakhir {new Date(reference.savedAt).toLocaleString("id-ID")}{reference.unitName ? ` · ${reference.unitName}` : ""}. {reference.partial && "Sebagian pilihan tersedia."}</p>
    <form onSubmit={submit} className="space-y-3">
      <label className={label}>Tanggal<input type="date" required className={field} value={form.date} onChange={(e) => change("date", e.target.value)} /></label>
      {([["classReferenceId", "Kelas", reference.classes], ["subjectReferenceId", "Mata pelajaran", reference.subjects],
        ...(user.role === "Ustadz" ? [] : [["teacherUserId", "Pengajar", reference.teachers]])] as [keyof typeof form, string, { id: string; name: string }[]][]).map(([key, title, options]) =>
        <label key={key} className={label}>{title}<select required className={field} value={form[key]} onChange={(e) => change(key, e.target.value)}>
          <option value="">Pilih {title.toLowerCase()}</option>{options.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select></label>)}
      <label className={label}>Materi<textarea required maxLength={2000} className={field} value={form.topic} onChange={(e) => change("topic", e.target.value)} /></label>
      <label className={label}>Kompetensi / catatan<textarea maxLength={4000} className={field} value={form.competency} onChange={(e) => change("competency", e.target.value)} /></label>
      <div className="grid grid-cols-3 gap-2">{([["attendancePresent", "Hadir"], ["attendanceAbsent", "Absen"], ["attendanceExcused", "Izin/sakit"]] as const).map(([key, title]) =>
        <label key={key} className={label}>{title}<input type="number" min="0" max="500" required className={field} value={form[key]} onChange={(e) => change(key, e.target.value)} /></label>)}</div>
      <button disabled={saving || !reference.classes.length || !reference.subjects.length} className="rounded-lg bg-emerald-700 px-4 py-2 font-semibold text-white disabled:opacity-50">Simpan ke antrean</button>
    </form>
    {message && <p role="status" className="text-sm">{message}</p>}{error && <p role="alert" className="text-sm text-rose-600">{error}</p>}
  </section>;
}
