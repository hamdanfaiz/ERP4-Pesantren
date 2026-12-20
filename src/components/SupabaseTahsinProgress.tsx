import { serviceIsOnline } from "../lib/serviceConnection";
import { useEffect, useState } from "react";
import { TahfidzStudentSearchSelect, type TahfidzStudentSearchPage } from "./TahfidzStudentSearchSelect";
import { pendingMutationIds } from "../utils/pendingMutationId";
import { toERPUserMessage } from "../utils/userMessages";
import { formatTenantDateTime, normalizeTenantTimeZone } from "../lib/tenantTimeZone";
import { enqueueOffline, offlineDeviceEnabled, OUTBOX_CHANGED, OUTBOX_SYNCED, readQueuedOffline, type OfflineScope } from "../lib/offlineOutbox";

const books: Record<string, string> = { iqra: "Iqra", qiroati: "Qiroati", tilawati: "Tilawati", ummi: "Ummi" };
const results: Record<string, string> = { lanjut: "Lanjut", ulang: "Ulang", tuntas: "Tuntas" };
type Entry = { id: string; studentName: string; nis: string; bookCode: string; volume: number;
  pageStart: number; pageEnd: number; result: string; performedAt: string };
type Props = {
  scopeKey: string; canRecord: boolean; students: any[]; timeZone?: string; offlineScope?: OfflineScope;
  searchStudents: (search: string, cursor?: string) => Promise<TahfidzStudentSearchPage>;
  request: (path: string, init?: RequestInit) => Promise<any>;
};
const control = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-white/15 dark:bg-slate-900 dark:text-slate-100";

export function SupabaseTahsinProgress({ scopeKey, canRecord, students, timeZone, offlineScope, searchStudents, request }: Props) {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [student, setStudent] = useState<any>(null);
  const [bookCode, setBookCode] = useState("");
  const [volume, setVolume] = useState("1");
  const [start, setStart] = useState("1");
  const [end, setEnd] = useState("1");
  const [result, setResult] = useState("lanjut");
  const [performedAt, setPerformedAt] = useState(() => new Date().toISOString());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [reload, setReload] = useState(0);
  const [queued, setQueued] = useState(0);
  const tenantId = offlineScope?.tenantId, actorId = offlineScope?.actorId;
  const zone = normalizeTenantTimeZone(timeZone);

  useEffect(() => {
    if (!tenantId || !actorId) { setQueued(0); return; }
    let active = true;
    const refresh = () => {
      void readQueuedOffline({ tenantId, actorId }, "tahsin").then(rows => {
        if (active) setQueued(rows.length);
      }).catch(() => { if (active) setQueued(0); });
    };
    const synced = () => { refresh(); setReload(v => v + 1); };
    refresh();
    window.addEventListener(OUTBOX_CHANGED, refresh);
    window.addEventListener(OUTBOX_SYNCED, synced);
    window.addEventListener("online", synced); window.addEventListener("erp4:service-online", synced);
    return () => { active = false; window.removeEventListener(OUTBOX_CHANGED, refresh); window.removeEventListener(OUTBOX_SYNCED, synced); window.removeEventListener("online", synced); window.removeEventListener("erp4:service-online", synced); };
  }, [tenantId, actorId]);
  useEffect(() => {
    let active = true;
    setEntries([]); setCursor(null); setError("");
    if (!serviceIsOnline()) return () => { active = false; };
    void request("/api/tahfidz/tahsin").then(page => {
      if (!active) return;
      if (!Array.isArray(page.records)) throw new Error("Riwayat tahsin belum dapat dimuat.");
      setEntries(page.records); setCursor(page.nextCursor || null);
    }).catch(problem => { if (active) setError(toERPUserMessage(problem, "Riwayat tahsin belum dapat dimuat.")); });
    return () => { active = false; };
  }, [scopeKey, reload, request]);

  const loadMore = async () => {
    if (!cursor || busy) return;
    setBusy(true); setError("");
    try {
      const page = await request("/api/tahfidz/tahsin?cursor=" + encodeURIComponent(cursor));
      if (!Array.isArray(page.records)) throw new Error("Riwayat tahsin belum dapat dimuat.");
      setEntries(current => [...current, ...page.records]); setCursor(page.nextCursor || null);
    } catch (problem) { setError(toERPUserMessage(problem, "Riwayat tahsin belum dapat dimuat.")); }
    finally { setBusy(false); }
  };
  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy || !student?.id || !student?.halaqahId || !bookCode) return;
    const payload = { studentId: String(student.id), halaqahId: String(student.halaqahId), bookCode,
      volume: Number(volume), pageStart: Number(start), pageEnd: Number(end), result, performedAt };
    setBusy(true); setError(""); setNotice("");
    try {
      const lease = await pendingMutationIds.acquire("erp:tahsin", { scopeKey, ...payload });
      const record = { ...payload, clientRequestId: lease.requestId };
      if (!serviceIsOnline() && offlineScope && offlineDeviceEnabled(offlineScope)) {
        await enqueueOffline(offlineScope, lease.requestId, "tahsin", record);
        setNotice("Catatan tahsin masuk antrean lokal untuk disinkronkan.");
      } else {
        if (!serviceIsOnline()) throw new Error("Mode luring belum diaktifkan.");
        await request("/api/tahfidz/tahsin", { method: "POST", body: JSON.stringify(record) });
        setNotice("Catatan tahsin berhasil disimpan.");
        setReload(value => value + 1);
      }
      lease.clear();
      setStudent(null); setBookCode(""); setVolume("1"); setStart("1"); setEnd("1"); setResult("lanjut");
      setPerformedAt(new Date().toISOString());
    } catch (problem) { setError(toERPUserMessage(problem, "Catatan tahsin belum dapat disimpan.")); }
    finally { setBusy(false); }
  };
  return <section className="space-y-4 rounded-2xl border border-slate-300 p-4 dark:border-white/10 dark:bg-slate-900/60">
    <h2 className="text-xl font-semibold">Riwayat Tahsin</h2>
    {queued > 0 && <p role="status">{queued} catatan tahsin berada di antrean lokal. Periksa status sinkronisasi untuk hasil pengiriman.</p>}
    {canRecord && <form onSubmit={save} className="grid gap-3 md:grid-cols-3">
      <label className="text-sm">Santri
        <TahfidzStudentSearchSelect scopeKey={scopeKey} initialStudents={students}
          selectedStudentId={String(student?.id || "")} selectedStudent={student} onSelect={setStudent}
          searchStudents={searchStudents} filterStudent={item => Boolean(item.halaqahId)} disabled={busy} />
      </label>
      <label className="text-sm">Buku
        <select className={control} value={bookCode} onChange={e => setBookCode(e.target.value)} required>
          <option value="">Pilih buku</option>{Object.entries(books).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
      </label>
      <label className="text-sm">Jilid<input className={control} type="number" min="1" max="30" required value={volume} onChange={e => setVolume(e.target.value)} /></label>
      <label className="text-sm">Dari halaman<input className={control} type="number" min="1" max="1000" required value={start} onChange={e => setStart(e.target.value)} /></label>
      <label className="text-sm">Sampai halaman<input className={control} type="number" min={start || "1"} max="1000" required value={end} onChange={e => setEnd(e.target.value)} /></label>
      <label className="text-sm">Hasil<select className={control} value={result} onChange={e => setResult(e.target.value)}>
        {Object.entries(results).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select></label>
      <button type="submit" disabled={busy || !student?.halaqahId || !bookCode} className="rounded-lg bg-emerald-700 px-4 py-2 text-white disabled:opacity-50">Simpan tahsin</button>
    </form>}
    {error && <p role="alert" className="text-red-600 dark:text-red-300">{error} <button type="button" className="underline" onClick={() => setReload(v => v + 1)}>Muat ulang</button></p>}
    {notice && <p role="status" className="text-emerald-700 dark:text-emerald-300">{notice}</p>}
    {!entries.length && !error && <p className="text-sm text-slate-500">Belum ada catatan tahsin.</p>}
    {entries.length > 0 && <div className="overflow-x-auto"><table className="w-full text-left text-sm">
      <thead><tr><th>Santri</th><th>Buku</th><th>Halaman</th><th>Hasil</th><th>Waktu</th></tr></thead>
      <tbody>{entries.map(entry => <tr key={entry.id} className="border-t border-slate-300 dark:border-white/10">
        <td className="py-2">{entry.studentName} · {entry.nis}</td><td>{books[entry.bookCode] || entry.bookCode} {entry.volume}</td>
        <td>{entry.pageStart}–{entry.pageEnd}</td><td>{results[entry.result] || entry.result}</td>
        <td>{formatTenantDateTime(entry.performedAt, zone)}</td>
      </tr>)}</tbody>
    </table></div>}
    {cursor && <button type="button" disabled={busy} onClick={() => void loadMore()} className="underline">Muat berikutnya</button>}
  </section>;
}
