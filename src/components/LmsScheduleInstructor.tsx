import React, { useState } from "react";
import { toERPUserMessage } from "../utils/userMessages";

type Schedule = { id: string; updatedAt: string; teacherName?: string; subject?: string; className?: string; day?: string; time?: string };
type Link = { schedule_id: string; state: "active" | "review" };
type Result = { link: Link | null };
type Props = {
  courseId: string;
  disabled: boolean;
  schedules: (cursor?: string) => Promise<{ records: Schedule[]; nextCursor: string | null }>;
  manage: (item: { courseId: string; operation: "inspect" | "enable" | "disable"; scheduleId?: string; expectedUpdatedAt?: string }) => Promise<Result>;
  onChange: () => Promise<void>;
};
const input = "mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm dark:border-white/10 dark:bg-slate-950";

export function LmsScheduleInstructor({ courseId, disabled, schedules, manage, onChange }: Props) {
  const [records, setRecords] = useState<Schedule[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [selected, setSelected] = useState("");
  const [link, setLink] = useState<Link | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  async function load(next?: string) {
    setBusy(true); setError(""); setMessage("");
    try {
      const [page, current] = await Promise.all([schedules(next), manage({ courseId, operation: "inspect" })]);
      setRecords(old => next ? [...old, ...page.records.filter(r => !old.some(p => p.id === r.id))] : page.records);
      setCursor(page.nextCursor); setLink(current.link); setLoaded(true);
    } catch (e) { setError(toERPUserMessage(e, "Jadwal belum dapat dimuat.")); }
    finally { setBusy(false); }
  }
  async function change(operation: "enable" | "disable") {
    const record = records.find(r => r.id === selected);
    if (operation === "enable" && !record) return;
    if (!window.confirm(operation === "enable"
      ? "Hubungkan pengajar kursus ke jadwal ini? Pengajar kursus akan diperbarui dan mengikuti perubahan pengajar jadwal."
      : "Lepaskan hubungan jadwal? Pengajar kursus saat ini tetap dipertahankan.")) return;
    setBusy(true); setError(""); setMessage("");
    try {
      const result = await manage({ courseId, operation, scheduleId: record?.id, expectedUpdatedAt: record?.updatedAt });
      setLink(result.link); setMessage(operation === "enable" ? "Hubungan pengajar disimpan." : "Hubungan jadwal dilepas.");
      await onChange();
    } catch (e) { setError(toERPUserMessage(e, "Hubungan pengajar belum dapat disimpan.")); }
    finally { setBusy(false); }
  }
  return <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-slate-900">
    <h2 className="font-semibold">Pengajar dari jadwal akademik</h2>
    <p className="text-sm text-slate-500">Hubungkan satu jadwal ke kursus terpilih. Perubahan pengajar pada jadwal yang terhubung memperbarui pengajar kursus. Jika jadwal dibatalkan atau pengajar diubah manual, hubungan ditandai untuk ditinjau dan pengajar kursus tetap dipertahankan.</p>
    {!loaded ? <button type="button" disabled={disabled || busy} onClick={() => void load()} className="rounded-xl border px-4 py-2 text-sm">Muat jadwal dan hubungan</button> : <>
      <p className="text-sm">{link ? (link.state === "active" ? "Hubungan aktif" : "Hubungan perlu ditinjau") + " · " + (records.find(r => r.id === link.schedule_id)?.subject || link.schedule_id) : "Belum ada hubungan jadwal."}</p>
      <label className="block text-sm">Jadwal sumber<select className={input} value={selected} disabled={disabled || busy} onChange={e => setSelected(e.target.value)}>
        <option value="">Pilih jadwal</option>
        {records.map(r => <option key={r.id} value={r.id}>{[r.subject, r.className, r.teacherName, r.day, r.time].filter(Boolean).join(" · ")}</option>)}
      </select></label>
      {cursor && <button type="button" disabled={disabled || busy} onClick={() => void load(cursor)} className="text-sm underline">Muat jadwal berikutnya</button>}
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={disabled || busy || !selected} onClick={() => void change("enable")} className="rounded-xl border px-4 py-2 text-sm">Hubungkan jadwal</button>
        {link && <button type="button" disabled={disabled || busy} onClick={() => void change("disable")} className="rounded-xl border px-4 py-2 text-sm">Lepaskan hubungan</button>}
        <button type="button" disabled={disabled || busy} onClick={() => void load()} className="rounded-xl border px-4 py-2 text-sm">Muat ulang</button>
      </div>
    </>}
    {message && <p role="status" className="text-sm">{message}</p>}
    {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
  </section>;
}
