import React, { useCallback, useEffect, useRef, useState } from "react";
import { getAccessToken } from "../authSession";
import { useAuth } from "../contexts/AuthContext";
import { isRolePermissionAllowed } from "../rbac";
import { toERPUserMessage } from "../utils/userMessages";
import { academicClassAttendanceReport } from "../lib/academicClassAttendanceReport";
import { downloadAccountingPdf, downloadAccountingWorkbook } from "../utils/accountingReportExport";
import { OfflineAcademicClassAttendance, CLASS_ATTENDANCE_REFERENCE_CHANGED } from "./OfflineAcademicClassAttendance";
import { saveOfflineClassAttendance } from "../lib/offlineAcademicClassAttendance";
import { OFFLINE_PREF_CHANGED, OUTBOX_SYNCED, removeOfflineReference } from "../lib/offlineOutbox";
import { AcademicClassAttendanceTrend } from "./AcademicClassAttendanceTrend";

const STATUSES = ["Hadir", "Sakit", "Izin", "Alfa", "Terlambat"] as const;
type Status = typeof STATUSES[number];
type Student = { id: string; name: string; status: Status | null };
type Class = { id: string; name: string; unitName: string | null };
type Snapshot = { revision: number; locked: boolean; students: Student[] };
const field = "rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-white/10 dark:bg-slate-950 dark:text-slate-100";
const button = "rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold disabled:opacity-50 dark:border-white/10";
function localDate(zone?: string) {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", { timeZone: zone || "Asia/Jakarta", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
    const part = (type: string) => parts.find(p => p.type === type)?.value;
    return [part("year"), part("month"), part("day")].join("-");
  } catch { return new Date().toISOString().slice(0, 10); }
}
async function api(query: URLSearchParams, body?: unknown) {
  const token = await getAccessToken();
  if (!token) throw new Error("Silakan masuk kembali.");
  const response = await fetch("/api/academic/class-attendance?" + query, {
    method: body ? "POST" : "GET", cache: "no-store",
    headers: { Authorization: "Bearer " + token, ...(body ? { "Content-Type": "application/json" } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const data = await response.json();
  if (!response.ok) throw Object.assign(new Error(data.error || "Kehadiran belum dapat diproses."), { status: response.status });
  return data;
}
export function AcademicClassAttendance() {
  const { role, user } = useAuth();
  const canMark = isRolePermissionAllowed(role, "academic.action.record-attendance", user?.modulePermissions);
  const canLock = isRolePermissionAllowed(role, "academic.action.lock-attendance", user?.modulePermissions);
  const canExport = isRolePermissionAllowed(role, "academic.action.export-attendance", user?.modulePermissions);
  const [date, setDate] = useState(() => localDate(user?.tenantTimeZone));
  const [classes, setClasses] = useState<Class[]>([]);
  const [classId, setClassId] = useState("");
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [draft, setDraft] = useState<Record<string, Status>>({});
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [refresh, setRefresh] = useState(0);
  const pending = useRef<{ fingerprint: string; id: string } | null>(null);
  useEffect(() => {
    const reload = () => {
      if (Object.keys(draft).length) { setNotice("Data mungkin berubah. Simpan atau muat ulang setelah meninjau perubahan."); return; }
      setRefresh(v => v + 1);
    };
    window.addEventListener(OFFLINE_PREF_CHANGED, reload);
    window.addEventListener(OUTBOX_SYNCED, reload);
    return () => { window.removeEventListener(OFFLINE_PREF_CHANGED, reload); window.removeEventListener(OUTBOX_SYNCED, reload); };
  }, [draft]);
  useEffect(() => {
    let live = true;
    setClasses([]); setClassId(""); setSnapshot(null); setDraft({}); setReason(""); setError(""); setBusy(true);
    api(new URLSearchParams({ date })).then(data => {
      if (live) setClasses(Array.isArray(data.classes) ? data.classes : []);
    }).catch(e => { if (live) setError(toERPUserMessage(e, "Daftar kelas belum dapat dimuat.")); })
      .finally(() => { if (live) setBusy(false); });
    return () => { live = false; };
  }, [date, user?.uid, user?.tenantId]);
  const load = useCallback(async () => {
    if (!classId) return;
    const data = await api(new URLSearchParams({ date, classId }));
    return data as Snapshot;
  }, [date, classId]);
  useEffect(() => {
    let live = true;
    setSnapshot(null); setDraft({}); setReason(""); setError("");
    if (!classId) return () => { live = false; };
    setBusy(true);
    load().then(data => {
      if (!live || !data) return;
      setSnapshot(data);
      const selected = classes.find(c => c.id === classId);
      if (user && selected) void saveOfflineClassAttendance(user, { ...data, date, classId, className: selected.name })
        .then(() => window.dispatchEvent(new Event(CLASS_ATTENDANCE_REFERENCE_CHANGED))).catch(() => {});
    })
      .catch(e => {
        if (live) setError(toERPUserMessage(e, "Kehadiran belum dapat dimuat."));
        if (user && [401, 403, 404].includes(e?.status)) void removeOfflineReference(
          { tenantId: user.tenantId, actorId: user.uid }, "academic-class-attendance")
          .then(() => window.dispatchEvent(new Event(CLASS_ATTENDANCE_REFERENCE_CHANGED))).catch(() => {});
      })
      .finally(() => { if (live) setBusy(false); });
    return () => { live = false; };
  }, [load, classId, refresh, classes, user]);
  const save = async (action: "mark" | "lock" | "unlock") => {
    if (!snapshot || busy) return;
    const changes = action === "mark" ? Object.entries(draft).map(([id, status]) => ({ id, status })).sort((a,b) => a.id.localeCompare(b.id)) : [];
    const payload = { date, classId, revision: snapshot.revision, action, changes, reason: reason.trim() || null };
    const fingerprint = JSON.stringify(payload);
    if (pending.current?.fingerprint !== fingerprint) pending.current = { fingerprint, id: crypto.randomUUID() };
    setBusy(true); setError(""); setNotice("");
    try {
      await api(new URLSearchParams(), { ...payload, requestId: pending.current.id });
      if (user) void removeOfflineReference({ tenantId: user.tenantId, actorId: user.uid }, "academic-class-attendance")
        .then(() => window.dispatchEvent(new Event(CLASS_ATTENDANCE_REFERENCE_CHANGED))).catch(() => {});
      pending.current = null;
      setNotice(action === "mark" ? "Kehadiran tersimpan." : action === "lock" ? "Kehadiran dikunci." : "Kunci dibuka.");
      setRefresh(v => v + 1);
    } catch (e) { setError(toERPUserMessage(e, "Perubahan belum dapat disimpan. Muat ulang jika data berubah.")); }
    finally { setBusy(false); }
  };
  const changed = Object.keys(draft).length;
  const discardDraft = () => !changed || window.confirm("Perubahan kehadiran belum disimpan. Abaikan perubahan?");
  const exportReport = async (format: "pdf" | "xlsx") => {
    const selected = classes.find(c => c.id === classId);
    if (!canExport || !snapshot || !selected || busy || exporting || changed || !snapshot.students.length) return;
    setExporting(true); setError("");
    try {
      const table = academicClassAttendanceReport(snapshot.students, date, selected.name);
      const filename = "rekap-kehadiran-kelas-" + date;
      if (format === "pdf") await downloadAccountingPdf(table, filename + ".pdf");
      else downloadAccountingWorkbook(table, filename + ".xlsx");
    } catch { setError("Laporan belum dapat diunduh. Silakan coba kembali."); }
    finally { setExporting(false); }
  };
  const correction = Boolean(snapshot?.students.some(s => s.status && draft[s.id] && draft[s.id] !== s.status));
  const complete = Boolean(snapshot?.students.length && snapshot.students.every(s => s.status));
  return <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-slate-900">
    {user && <OfflineAcademicClassAttendance user={user} />}
    <div><h2 className="text-lg font-semibold">Kehadiran Kelas</h2><p className="text-sm text-slate-500">Catat kehadiran harian per santri. Wali kelas mengakses kelas yang ditugaskan.</p></div>
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="grid gap-1 text-sm">Tanggal<input type="date" className={field} value={date} disabled={busy} onChange={e => { if (e.target.value && discardDraft()) { setNotice(""); setDate(e.target.value); } }} /></label>
      <label className="grid gap-1 text-sm">Kelas<select className={field} value={classId} disabled={busy} onChange={e => { if (discardDraft()) { setNotice(""); setClassId(e.target.value); } }}>
        <option value="">Pilih kelas</option>{classes.map(c => <option key={c.id} value={c.id}>{c.name}{c.unitName ? " · " + c.unitName : ""}</option>)}
      </select></label>
    </div>
    {error && <p role="alert" className="text-sm text-rose-600">{error}</p>}
    {notice && <p role="status" className="text-sm text-emerald-600">{notice}</p>}
    {classId && classes.some(c => c.id === classId) && <AcademicClassAttendanceTrend key={classId + ":" + date}
      classId={classId} className={classes.find(c => c.id === classId)?.name || ""} date={date} canExport={canExport} />}
    {snapshot && <>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm">{snapshot.students.filter(s => s.status).length}/{snapshot.students.length} tercatat{snapshot.locked ? " · Terkunci" : ""}</span>
        <button type="button" className={button} disabled={busy} onClick={() => { if (discardDraft()) { setNotice(""); setRefresh(v => v + 1); } }}>Muat ulang</button>
        {canExport && (["pdf", "xlsx"] as const).map(format => <button key={format} type="button" className={button}
          disabled={busy || exporting || Boolean(changed) || !snapshot.students.length} onClick={() => void exportReport(format)}>
          Unduh {format === "pdf" ? "PDF" : "Excel"}</button>)}
        {canMark && !snapshot.locked && <button type="button" className={button} disabled={busy} onClick={() => setDraft(old => {
          const next = { ...old }; for (const s of snapshot.students) if (!s.status && !next[s.id]) next[s.id] = "Hadir"; return next;
        })}>Tandai yang belum diisi hadir</button>}
      </div>
      <div className="divide-y divide-slate-200 dark:divide-white/10">{snapshot.students.map(s => <div key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
        <span className="text-sm font-medium">{s.name}</span>
        <select aria-label={"Kehadiran " + s.name} className={field} value={draft[s.id] || s.status || ""} disabled={busy || snapshot.locked || !canMark}
          onChange={e => setDraft(old => { const next = { ...old }; if (e.target.value === s.status || !e.target.value) delete next[s.id]; else next[s.id] = e.target.value as Status; return next; })}>
          <option value="">Belum dicatat</option>{STATUSES.map(status => <option key={status}>{status}</option>)}
        </select>
      </div>)}</div>
      {(correction || (canLock && snapshot.locked)) && <label className="grid gap-1 text-sm">Alasan koreksi / membuka kunci
        <input className={field} maxLength={500} value={reason} onChange={e => setReason(e.target.value)} /></label>}
      <div className="flex flex-wrap gap-2">
        {canMark && !snapshot.locked && <button type="button" className={button} disabled={busy || !changed || (correction && !reason.trim())} onClick={() => void save("mark")}>Simpan kehadiran</button>}
        {canLock && <button type="button" className={button} disabled={busy || Boolean(changed) || (snapshot.locked ? !reason.trim() : !complete)}
          onClick={() => void save(snapshot.locked ? "unlock" : "lock")}>{snapshot.locked ? "Buka kunci" : "Kunci kehadiran"}</button>}
      </div>
    </>}
  </section>;
}
