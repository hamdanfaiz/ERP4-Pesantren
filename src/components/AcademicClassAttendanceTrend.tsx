import { useState } from "react";
import { getAccessToken } from "../authSession";
import { downloadAccountingPdf, downloadAccountingWorkbook, type ExportTable } from "../utils/accountingReportExport";
import { toERPUserMessage } from "../utils/userMessages";

type Day = { date: string; recorded: boolean; locked: boolean; hadir: number; terlambat: number; sakit: number; izin: number; alfa: number };
const field = "rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-white/10 dark:bg-slate-950";
const button = "rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold disabled:opacity-50 dark:border-white/10";
function earlier(date: string, days: number) {
  const d = new Date(date + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 10);
}
function rate(row: Day) {
  const total = row.hadir + row.terlambat + row.sakit + row.izin + row.alfa;
  return total ? ((row.hadir + row.terlambat) * 100 / total).toFixed(1) : null;
}
export function AcademicClassAttendanceTrend({ classId, className, date, canExport }: {
  classId: string; className: string; date: string; canExport: boolean;
}) {
  const [from, setFrom] = useState(() => earlier(date, 6));
  const [to, setTo] = useState(date);
  const [rows, setRows] = useState<Day[] | null>(null);
  const [range, setRange] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function load() {
    setBusy(true); setError(""); setRows(null);
    try {
      const token = await getAccessToken();
      if (!token) throw new Error("Silakan masuk kembali.");
      const response = await fetch("/api/academic/class-attendance-trend?" + new URLSearchParams({ classId, from, to }), {
        headers: { Authorization: "Bearer " + token }, cache: "no-store",
      });
      const data = await response.json();
      if (!response.ok || !Array.isArray(data.rows)) throw new Error(data.error || "Tren kehadiran belum dapat dimuat.");
      setRows(data.rows); setRange(from + " – " + to);
    } catch (e) { setError(toERPUserMessage(e, "Tren kehadiran belum dapat dimuat.")); }
    finally { setBusy(false); }
  }
  const total = (rows || []).reduce<Day>((a, r) => ({ ...a, hadir: a.hadir + r.hadir, terlambat: a.terlambat + r.terlambat,
    sakit: a.sakit + r.sakit, izin: a.izin + r.izin, alfa: a.alfa + r.alfa }),
    { date: "", recorded: false, locked: false, hadir: 0, terlambat: 0, sakit: 0, izin: 0, alfa: 0 });
  const table: ExportTable = {
    title: "Tren Kehadiran Kelas", subtitle: className + " · " + range,
    notes: "Persentase memakai catatan yang tersimpan. Hari tanpa catatan tidak dihitung sebagai ketidakhadiran.",
    headers: ["Tanggal", "Hadir", "Terlambat", "Sakit", "Izin", "Alfa", "Kehadiran (%)", "Status"],
    rows: (rows || []).map(r => [{ text: r.date }, ...[r.hadir, r.terlambat, r.sakit, r.izin, r.alfa]
      .map(n => ({ text: String(n), numeric: true })), { text: rate(r) ?? "", numeric: rate(r) !== null },
      { text: !r.recorded ? "Belum ada catatan" : r.locked ? "Terkunci" : "Terbuka" }]),
  };
  async function download(format: "pdf" | "xlsx") {
    setError("");
    try {
      const name = "tren-kehadiran-kelas-" + from + "-" + to + "." + format;
      if (format === "pdf") await downloadAccountingPdf(table, name); else downloadAccountingWorkbook(table, name);
    } catch { setError("Laporan belum dapat diunduh."); }
  }
  return <section className="space-y-3 rounded-xl border border-slate-200 p-4 dark:border-white/10">
    <h3 className="font-semibold">Tren Kehadiran Kelas</h3>
    <p className="text-sm text-slate-500">Persentase hadir mencakup hadir dan terlambat dari seluruh status tercatat. Rentang maksimal 31 hari.</p>
    <div className="flex flex-wrap items-end gap-2">
      <label className="grid gap-1 text-sm">Dari<input className={field} type="date" value={from} disabled={busy}
        onChange={e => { setFrom(e.target.value); setRows(null); }} /></label>
      <label className="grid gap-1 text-sm">Sampai<input className={field} type="date" value={to} disabled={busy}
        onChange={e => { setTo(e.target.value); setRows(null); }} /></label>
      <button className={button} disabled={busy || !from || !to || from > to} onClick={() => void load()}>Tampilkan tren</button>
    </div>
    {error && <p role="alert">{error}</p>}
    {rows && <>
      <p className="text-sm">Hadir {total.hadir} · Terlambat {total.terlambat} · Sakit {total.sakit} · Izin {total.izin} · Alfa {total.alfa}
        {" · "}{rate(total) === null ? "Belum ada status tercatat" : rate(total) + "% hadir"}</p>
      <div className="space-y-2">{rows.map(r => <div key={r.date} className="grid grid-cols-[7rem_1fr_5rem] items-center gap-2 text-sm">
        <span>{r.date}</span><div className="h-2 rounded bg-slate-200 dark:bg-slate-700">
          <div className="h-2 rounded bg-emerald-600" style={{ width: (rate(r) ?? "0") + "%" }} /></div>
        <span>{rate(r) === null ? "—" : rate(r) + "%"}</span>
      </div>)}</div>
      {canExport && <div className="flex gap-2"><button className={button} onClick={() => void download("pdf")}>Unduh PDF</button>
        <button className={button} onClick={() => void download("xlsx")}>Unduh Excel</button></div>}
    </>}
  </section>;
}
