import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle, CheckCircle2, DoorOpen, Download, LoaderCircle, RotateCcw, Upload } from "lucide-react";
import { useAuth } from "../contexts/AuthContext";
import { ERPNotice } from "../components/ERPDesignSystem";
import { isRolePermissionAllowed } from "../rbac";
import { toERPUserMessage } from "../utils/userMessages";
import { boardingGateCsvTemplate, parseBoardingGateCsv, type BoardingGateCsvRow } from "../utils/boardingGateCsv";
import {
  applyBoardingGateImport,
  createBoardingGateDevice,
  listBoardingGateDevices,
  listBoardingGateEvents,
  previewBoardingGateImport,
  setBoardingGateDeviceStatus,
  type BoardingGateDevice,
  type BoardingGateEvent,
  type BoardingGateImportReport,
} from "../services/boardingGateEventsApi";

function localDate(offset = 0) {
  const date = new Date(); date.setDate(date.getDate() + offset);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
function formatDate(value: string, timeZone: string) {
  try { return new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone }).format(new Date(value)); }
  catch { return value; }
}

export function SupabaseBoardingGateEventsManager() {
  const { role, user } = useAuth();
  const canManageDevices = isRolePermissionAllowed(role, "boarding.action.manage-gate-devices", user?.modulePermissions);
  const canImport = isRolePermissionAllowed(role, "boarding.action.import-gate-events", user?.modulePermissions);
  const canReadIdentifiers = isRolePermissionAllowed(role, "boarding.field.student-identifiers", user?.modulePermissions);
  const [devices, setDevices] = useState<BoardingGateDevice[]>([]);
  const [events, setEvents] = useState<BoardingGateEvent[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState("");
  const [from, setFrom] = useState(() => localDate(-6));
  const [to, setTo] = useState(() => localDate());
  const [form, setForm] = useState({ name: "", location: "", timeZone: "Asia/Jakarta" });
  const [rows, setRows] = useState<BoardingGateCsvRow[]>([]);
  const [fileName, setFileName] = useState("");
  const [report, setReport] = useState<BoardingGateImportReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const createRequestId = useRef<string | null>(null);
  const statusRequestIds = useRef(new Map<string, string>());
  const canViewEvents = canReadIdentifiers;

  const refreshDevices = useCallback(async () => {
    const result = await listBoardingGateDevices();
    setDevices(result);
    setSelectedDeviceId((current) => current && result.some((device) => device.id === current)
      ? current : result.find((device) => device.status === "active")?.id || result[0]?.id || "");
    return result;
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true); setError("");
    listBoardingGateDevices().then((result) => {
      if (!active) return;
      setDevices(result);
      setSelectedDeviceId((current) => current && result.some((device) => device.id === current)
        ? current : result.find((device) => device.status === "active")?.id || result[0]?.id || "");
    }).catch((cause) => { if (active) setError(toERPUserMessage(cause, "Daftar perangkat gerbang belum dapat dimuat.")); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const refreshEvents = useCallback(async () => {
    if (!canViewEvents || !from || !to) { setEvents([]); return; }
    setLoading(true); setError("");
    try { setEvents(await listBoardingGateEvents({ from, to, deviceId: selectedDeviceId || undefined })); }
    catch (cause) { setEvents([]); setError(toERPUserMessage(cause, "Riwayat log gerbang belum dapat dimuat.")); }
    finally { setLoading(false); }
  }, [canViewEvents, from, to, selectedDeviceId]);
  useEffect(() => { void refreshEvents(); }, [refreshEvents]);

  const activeDevices = useMemo(() => devices.filter((device) => device.status === "active"), [devices]);
  const registerDevice = async (event: React.FormEvent) => {
    event.preventDefault(); setSaving("device"); setError(""); setNotice("");
    try {
      const clientRequestId = createRequestId.current || (createRequestId.current = crypto.randomUUID());
      const result = await createBoardingGateDevice({ ...form, clientRequestId });
      createRequestId.current = null;
      setForm({ name: "", location: "", timeZone: "Asia/Jakarta" });
      await refreshDevices();
      setSelectedDeviceId(result.deviceId);
      setNotice(result.alreadyApplied ? "Perangkat sudah terdaftar." : "Perangkat gerbang berhasil didaftarkan.");
    } catch (cause) { setError(toERPUserMessage(cause, "Perangkat gerbang belum dapat disimpan.")); }
    finally { setSaving(""); }
  };

  const changeDeviceStatus = async (device: BoardingGateDevice) => {
    const status = device.status === "active" ? "inactive" : "active";
    setSaving(device.id); setError(""); setNotice("");
    try {
      const requestId = statusRequestIds.current.get(device.id) || crypto.randomUUID();
      statusRequestIds.current.set(device.id, requestId);
      await setBoardingGateDeviceStatus({ clientRequestId: requestId, deviceId: device.id, status });
      statusRequestIds.current.delete(device.id);
      await refreshDevices();
      setNotice(status === "active" ? "Perangkat diaktifkan." : "Perangkat dinonaktifkan. Log lama tetap tersimpan.");
    } catch (cause) { setError(toERPUserMessage(cause, "Status perangkat belum dapat diubah.")); }
    finally { setSaving(""); }
  };

  const chooseFile = async (file?: File) => {
    setRows([]); setFileName(""); setReport(null); setError(""); setNotice("");
    if (!file) return;
    try {
      const parsed = await parseBoardingGateCsv(file);
      setRows(parsed); setFileName(file.name);
      setNotice(`${parsed.length} baris CSV siap diperiksa.`);
    } catch (cause) { setError(toERPUserMessage(cause, "Berkas CSV belum dapat diproses.")); }
  };

  const preview = async () => {
    if (!selectedDeviceId || rows.length === 0) return;
    setSaving("preview"); setError(""); setNotice(""); setReport(null);
    try {
      const result = await previewBoardingGateImport(selectedDeviceId, rows);
      setReport(result);
      setNotice(result.canApply ? "Pratinjau valid. Periksa ringkasan sebelum menyimpan log." : "Ada baris yang perlu diperbaiki sebelum impor.");
    } catch (cause) { setError(toERPUserMessage(cause, "Pratinjau impor belum dapat dibuat.")); }
    finally { setSaving(""); }
  };

  const apply = async () => {
    if (!selectedDeviceId || !rows.length || !report?.canApply || !report.fingerprint) return;
    setSaving("import"); setError(""); setNotice("");
    try {
      const result = await applyBoardingGateImport(selectedDeviceId, rows, report.fingerprint);
      setReport(result); setRows([]); setFileName("");
      await refreshEvents();
      setNotice(`Impor selesai: ${result.imported} log baru, ${result.duplicates} sudah tercatat.`);
    } catch (cause) { setError(toERPUserMessage(cause, "Log gerbang belum dapat disimpan.")); }
    finally { setSaving(""); }
  };

  const downloadTemplate = () => {
    const blob = new Blob([boardingGateCsvTemplate()], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a"); anchor.href = url; anchor.download = "template-log-gerbang.csv";
    document.body.appendChild(anchor); anchor.click(); anchor.remove(); URL.revokeObjectURL(url);
  };

  return <section className="space-y-5">
    <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div><div className="flex items-center gap-2 text-sm font-semibold text-emerald-700 dark:text-emerald-300"><DoorOpen className="h-4 w-4" />Asrama · Log gerbang</div>
        <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">Perangkat dan log gerbang</h1>
        <p className="mt-1 max-w-3xl text-sm text-slate-600 dark:text-slate-300">Impor hasil pindai perangkat sebagai riwayat masuk dan keluar. Log ini tidak otomatis mengubah Kehadiran Malam.</p></div>
      <button type="button" onClick={() => void refreshDevices().then(() => refreshEvents())} disabled={loading} className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 disabled:opacity-50 dark:border-white/15 dark:bg-slate-900 dark:text-slate-200"><RotateCcw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />Muat ulang</button>
    </header>
    {notice && <div role="status" className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-400/20 dark:bg-emerald-950/30 dark:text-emerald-200"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />{notice}</div>}
    {error && <div role="alert" className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 dark:border-rose-400/20 dark:bg-rose-950/30 dark:text-rose-200"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />{error}</div>}
    {!canReadIdentifiers && <ERPNotice tone="info">Akses ke identitas santri belum diberikan. Admin dapat meninjau izin bidang identitas untuk bagian ini.</ERPNotice>}

    {canManageDevices && <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-slate-900">
      <div className="mb-3"><h2 className="font-semibold text-slate-900 dark:text-slate-100">Daftar perangkat</h2><p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Daftarkan perangkat terlebih dahulu. Perangkat nonaktif tidak menerima impor baru.</p></div>
      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <form onSubmit={(event) => void registerDevice(event)} className="grid gap-3 rounded-lg border border-slate-200 p-3 sm:grid-cols-2 dark:border-white/10">
          <label className="text-sm font-medium text-slate-700 dark:text-slate-300">Nama perangkat<input required minLength={2} maxLength={120} value={form.name} onChange={(event) => { createRequestId.current = null; setForm({ ...form, name: event.target.value }); }} placeholder="Gerbang utama" className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 dark:border-white/15 dark:bg-slate-950" /></label>
          <label className="text-sm font-medium text-slate-700 dark:text-slate-300">Lokasi<input required minLength={2} maxLength={180} value={form.location} onChange={(event) => { createRequestId.current = null; setForm({ ...form, location: event.target.value }); }} placeholder="Pintu masuk pesantren" className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 dark:border-white/15 dark:bg-slate-950" /></label>
          <label className="text-sm font-medium text-slate-700 dark:text-slate-300 sm:col-span-2">Zona waktu perangkat<input required maxLength={80} value={form.timeZone} onChange={(event) => { createRequestId.current = null; setForm({ ...form, timeZone: event.target.value }); }} placeholder="Asia/Jakarta" className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 dark:border-white/15 dark:bg-slate-950" /><span className="mt-1 block text-xs font-normal text-slate-500">Gunakan nama zona IANA, misalnya Asia/Jakarta.</span></label>
          <button type="submit" disabled={saving === "device"} className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50 sm:col-span-2">{saving === "device" ? "Menyimpan…" : "Daftarkan perangkat"}</button>
        </form>
        <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-white/10">{devices.length ? <table className="w-full min-w-[520px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500 dark:bg-slate-800 dark:text-slate-400"><tr><th className="px-3 py-2">Perangkat / lokasi</th><th className="px-3 py-2">Zona waktu</th><th className="px-3 py-2">Status</th><th className="px-3 py-2 text-right">Aksi</th></tr></thead><tbody className="divide-y divide-slate-100 dark:divide-white/5">{devices.map((device) => <tr key={device.id}><td className="px-3 py-2"><div className="font-medium">{device.name}</div><div className="text-xs text-slate-500">{device.location}</div></td><td className="px-3 py-2 text-xs">{device.timeZone}</td><td className="px-3 py-2"><span className={`rounded-full px-2 py-1 text-xs font-semibold ${device.status === "active" ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-400/10 dark:text-emerald-200" : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"}`}>{device.status === "active" ? "Aktif" : "Nonaktif"}</span></td><td className="px-3 py-2 text-right"><button type="button" onClick={() => void changeDeviceStatus(device)} disabled={Boolean(saving)} className="rounded-md border border-slate-300 px-2.5 py-1.5 text-xs font-semibold disabled:opacity-50 dark:border-white/15">{saving === device.id ? "Menyimpan…" : device.status === "active" ? "Nonaktifkan" : "Aktifkan"}</button></td></tr>)}</tbody></table> : <div className="p-6 text-sm text-slate-500">Belum ada perangkat terdaftar.</div>}</div>
      </div>
    </section>}

    {canImport && <section className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-4 dark:border-indigo-400/20 dark:bg-indigo-950/30">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between"><div><h2 className="font-semibold text-indigo-950 dark:text-indigo-100">Impor log dari CSV</h2><p className="mt-1 max-w-3xl text-sm text-indigo-900/80 dark:text-indigo-200">File berisi ID peristiwa, NIS santri, arah entry/exit, dan waktu ISO 8601 dengan zona waktu. Baris diperiksa dahulu; tidak ada status hadir atau ghaib yang dibuat.</p></div>
        <button type="button" onClick={downloadTemplate} className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg border border-indigo-300 bg-white px-3 py-2 text-sm font-semibold text-indigo-900 hover:bg-indigo-100 dark:border-indigo-300/20 dark:bg-slate-900 dark:text-indigo-100 dark:hover:bg-white/5"><Download className="h-4 w-4" />Unduh template</button></div>
      <div className="mt-4 grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end">
        <label className="text-sm font-medium text-indigo-950 dark:text-indigo-100">Perangkat<select value={selectedDeviceId} onChange={(event) => { setSelectedDeviceId(event.target.value); setReport(null); }} className="mt-1 w-full rounded-lg border border-indigo-200 bg-white px-3 py-2 dark:border-white/15 dark:bg-slate-950">{activeDevices.map((device) => <option key={device.id} value={device.id}>{device.name} · {device.location}</option>)}</select></label>
        <label className="text-sm font-medium text-indigo-950 dark:text-indigo-100">Berkas CSV<input type="file" accept=".csv,text/csv" onChange={(event) => { const file = event.target.files?.[0]; event.currentTarget.value = ""; void chooseFile(file); }} className="mt-1 block w-full rounded-lg border border-indigo-200 bg-white text-sm file:mr-3 file:border-0 file:bg-indigo-100 file:px-3 file:py-2 file:font-semibold file:text-indigo-900 dark:border-white/15 dark:bg-slate-950 dark:text-indigo-100 dark:file:bg-slate-800 dark:file:text-indigo-100" /></label>
        <button type="button" onClick={() => void preview()} disabled={!selectedDeviceId || !rows.length || Boolean(saving)} className="inline-flex items-center justify-center gap-2 rounded-lg border border-indigo-300 bg-white px-4 py-2 text-sm font-semibold text-indigo-900 disabled:opacity-50 dark:border-indigo-300/20 dark:bg-slate-900 dark:text-indigo-100"><Upload className="h-4 w-4" />{saving === "preview" ? "Memeriksa…" : "Buat pratinjau"}</button>
      </div>
      {fileName && <p className="mt-2 text-xs text-indigo-900 dark:text-indigo-200">{fileName} · {rows.length} baris</p>}
      {report && <div className="mt-4 rounded-lg border border-indigo-200 bg-white p-3 text-sm dark:border-white/10 dark:bg-slate-950">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between"><div><h3 className="font-semibold text-slate-900 dark:text-slate-100">Ringkasan pratinjau</h3><p className="mt-1 text-slate-600 dark:text-slate-300">{report.sourceCount} baris · {report.ready} cocok dengan santri · {report.alreadyImported} sudah ada · {report.issues.length} perlu diperbaiki</p></div>
          {report.canApply && report.dryRun && <button type="button" onClick={() => void apply()} disabled={Boolean(saving)} className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50">{saving === "import" ? "Menyimpan…" : "Simpan log terpilih"}</button>}</div>
        {report.issues.length > 0 && <ul className="mt-3 max-h-40 list-disc space-y-1 overflow-auto border-t border-slate-200 pt-3 pl-5 text-xs text-rose-700 dark:border-white/10 dark:text-rose-200">{report.issues.map((issue) => <li key={`${issue.line}-${issue.reason}`}>Baris {issue.line}: {issue.reason}</li>)}</ul>}
      </div>}
    </section>}

    <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm dark:border-white/10 dark:bg-slate-900">
      <div className="flex flex-col gap-3 border-b border-slate-200 p-4 dark:border-white/10"><div><h2 className="font-semibold text-slate-900 dark:text-slate-100">Riwayat pindai</h2><p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Tanggal untuk semua perangkat mengikuti Asia/Jakarta; bila perangkat dipilih, gunakan zona waktunya.</p></div>
        <div className="grid gap-2 sm:grid-cols-3"><label className="text-xs font-medium text-slate-600 dark:text-slate-300">Dari<input aria-label="Tanggal awal log gerbang" type="date" value={from} onChange={(event) => setFrom(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-white/15 dark:bg-slate-950" /></label><label className="text-xs font-medium text-slate-600 dark:text-slate-300">Sampai<input aria-label="Tanggal akhir log gerbang" type="date" value={to} onChange={(event) => setTo(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-white/15 dark:bg-slate-950" /></label><label className="text-xs font-medium text-slate-600 dark:text-slate-300">Perangkat<select value={selectedDeviceId} onChange={(event) => setSelectedDeviceId(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-white/15 dark:bg-slate-950"><option value="">Semua perangkat</option>{devices.map((device) => <option key={device.id} value={device.id}>{device.name}</option>)}</select></label></div>
      </div>
      {loading ? <div className="flex items-center justify-center gap-2 p-10 text-sm text-slate-500"><LoaderCircle className="h-4 w-4 animate-spin" />Memuat log…</div>
        : !canViewEvents ? <div className="p-8"><ERPNotice tone="info">Riwayat log memuat identitas santri; izin bidang identitas dibutuhkan untuk membacanya.</ERPNotice></div>
        : events.length === 0 ? <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">Belum ada log pada rentang tanggal ini.</div>
        : <div className="overflow-x-auto"><table className="w-full min-w-[760px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500 dark:bg-slate-800 dark:text-slate-400"><tr><th className="px-4 py-3">Waktu</th><th className="px-4 py-3">Perangkat / lokasi</th><th className="px-4 py-3">Santri</th><th className="px-4 py-3">Arah</th><th className="px-4 py-3">ID perangkat</th></tr></thead><tbody className="divide-y divide-slate-100 dark:divide-white/5">{events.map((item) => <tr key={item.id}><td className="px-4 py-3 whitespace-nowrap">{formatDate(item.occurredAt, item.timeZone)}</td><td className="px-4 py-3">{item.device}<div className="text-xs text-slate-500 dark:text-slate-400">{item.location}</div></td><td className="px-4 py-3">{item.studentName}{canReadIdentifiers && item.nis ? <div className="text-xs text-slate-500 dark:text-slate-400">NIS {item.nis}</div> : null}</td><td className="px-4 py-3"><span className={`rounded-full px-2 py-1 text-xs font-semibold ${item.direction === "entry" ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-400/10 dark:text-emerald-200" : "bg-sky-50 text-sky-700 dark:bg-sky-400/10 dark:text-sky-200"}`}>{item.direction === "entry" ? "Masuk" : "Keluar"}</span></td><td className="px-4 py-3 font-mono text-xs">{item.eventId}</td></tr>)}</tbody></table></div>}
    </section>
  </section>;
}
