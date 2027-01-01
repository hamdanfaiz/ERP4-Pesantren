import React, { useCallback, useEffect, useState } from "react";
import { Activity, CalendarRange, RefreshCw } from "lucide-react";
import { useAuth } from "../contexts/AuthContext";
import { isRolePermissionAllowed } from "../rbac";
import { ERPLoadingSkeleton } from "../components/ERPDesignSystem";
import { listCounselingWorkload, type CounselingWorkloadItem } from "../services/counselingCasesApi";

const inputClass = "w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 dark:border-white/10 dark:bg-slate-950 dark:text-white";
const buttonClass = "inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/10 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-white/5";

function localDate(value: Date) {
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, "0");
  const day = String(value.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function defaultRange() {
  const end = new Date();
  const start = new Date(end);
  start.setDate(start.getDate() - 29);
  return { from: localDate(start), to: localDate(end) };
}

function number(value: number, maximumFractionDigits = 0) {
  return new Intl.NumberFormat("id-ID", { maximumFractionDigits }).format(value);
}

export function SupabaseCounselingWorkloadReport() {
  const { role, user } = useAuth();
  const canRead = isRolePermissionAllowed(role, "boarding.tab.counseling-workload", user?.modulePermissions)
    && isRolePermissionAllowed(role, "boarding.action.read-counseling-workload", user?.modulePermissions)
    && isRolePermissionAllowed(role, "boarding.field.counseling-workload", user?.modulePermissions);
  const [range, setRange] = useState(defaultRange);
  const [rows, setRows] = useState<CounselingWorkloadItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const reload = useCallback(async () => {
    if (!canRead) { setLoading(false); setRows([]); return; }
    setLoading(true); setError("");
    try { setRows((await listCounselingWorkload(range.from, range.to)).counselors); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Rekap beban layanan belum dapat dimuat."); }
    finally { setLoading(false); }
  }, [canRead, range.from, range.to]);

  useEffect(() => { void reload(); }, [reload]);

  if (!canRead) return <section role="status" className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-950 dark:border-amber-400/20 dark:bg-amber-400/10 dark:text-amber-100">
    Rekap beban layanan tidak tersedia untuk akun ini. Hubungi Admin pesantren untuk meminta hak akses yang sesuai.
  </section>;

  const totals = rows.reduce((result, row) => ({
    individualSessions: result.individualSessions + row.individualSessions,
    activeCases: result.activeCases + row.activeCases,
    classicalSessions: result.classicalSessions + row.classicalSessions,
    classicalServiceHours: result.classicalServiceHours + row.classicalServiceHours,
    groupSessions: result.groupSessions + row.groupSessions,
    activeReferrals: result.activeReferrals + row.activeReferrals,
    scheduledAppointments: result.scheduledAppointments + row.scheduledAppointments,
  }), { individualSessions: 0, activeCases: 0, classicalSessions: 0, classicalServiceHours: 0, groupSessions: 0, activeReferrals: 0, scheduledAppointments: 0 });

  return <section className="space-y-5" aria-busy={loading}>
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <div className="flex items-center gap-2 text-sm font-medium text-emerald-700 dark:text-emerald-300"><Activity className="h-4 w-4" /> Laporan Pendampingan & Konseling</div>
        <h2 className="mt-1 text-xl font-semibold text-slate-900 dark:text-white">Beban layanan konselor</h2>
        <p className="mt-1 max-w-3xl text-sm text-slate-600 dark:text-slate-300">Rekap layanan membantu Admin membagi tindak lanjut secara seimbang. Laporan menghitung sesi perorangan, jam layanan klasikal, layanan kelompok, dan santri tertangani per konselor; tanpa nama santri atau isi catatan konseling.</p>
      </div>
      <button type="button" onClick={() => void reload()} disabled={loading} className={buttonClass}>
        <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /> Muat ulang
      </button>
    </header>

    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-slate-900">
      <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-800 dark:text-slate-100"><CalendarRange className="h-4 w-4 text-emerald-600" /> Periode laporan</div>
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end">
        <label className="block space-y-1.5 text-sm font-medium text-slate-700 dark:text-slate-200"><span>Dari tanggal</span><input aria-label="Dari tanggal" type="date" value={range.from} max={range.to} onChange={(event) => setRange((current) => ({ ...current, from: event.target.value }))} className={inputClass} /></label>
        <label className="block space-y-1.5 text-sm font-medium text-slate-700 dark:text-slate-200"><span>Sampai tanggal</span><input aria-label="Sampai tanggal" type="date" value={range.to} min={range.from} onChange={(event) => setRange((current) => ({ ...current, to: event.target.value }))} className={inputClass} /></label>
        <p className="pb-2 text-xs text-slate-500">Maksimal 366 hari · Mengikuti zona waktu pesantren</p>
      </div>
    </section>

    {error && <div role="alert" className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm text-rose-800 dark:border-rose-400/25 dark:bg-rose-400/10 dark:text-rose-100">{error}</div>}

    {loading ? <ERPLoadingSkeleton variant="list" label="Memuat rekap layanan konselor…" rows={4} /> : rows.length === 0 ? <div role="status" className="rounded-2xl border border-dashed border-slate-300 px-5 py-10 text-center text-sm text-slate-600 dark:border-white/15 dark:text-slate-300">Belum ada penugasan konselor atau layanan pada periode ini.</div> : <>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <Metric label="Sesi perorangan" value={totals.individualSessions} />
        <Metric label="Jam layanan klasikal" value={totals.classicalServiceHours} decimals={2} />
        <Metric label="Kasus berjalan" value={totals.activeCases} />
        <Metric label="Layanan kelompok" value={totals.groupSessions} />
        <Metric label="Rujukan aktif" value={totals.activeReferrals} />
      </div>
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-white/10 dark:bg-slate-900">
        <div className="border-b border-slate-200 px-4 py-3 dark:border-white/10"><h3 className="font-semibold text-slate-900 dark:text-white">Rekap per konselor</h3></div>
        <div className="grid gap-3 p-3 sm:hidden">{rows.map((row) => <CounselorCard key={row.counselorUserId} row={row} />)}</div>
        <div className="hidden overflow-x-auto sm:block"><table className="min-w-[1180px] w-full text-left text-sm">
          <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500 dark:bg-slate-950/60"><tr>
            <th scope="col" className="px-4 py-3">Konselor</th><th scope="col" className="px-4 py-3">Sesi perorangan</th><th scope="col" className="px-4 py-3">Kasus berjalan</th><th scope="col" className="px-4 py-3">Layanan klasikal</th><th scope="col" className="px-4 py-3">Layanan kelompok</th><th scope="col" className="px-4 py-3">Santri tertangani</th><th scope="col" className="px-4 py-3">Rujukan aktif</th><th scope="col" className="px-4 py-3">Janji terjadwal</th>
          </tr></thead>
          <tbody className="divide-y divide-slate-100 dark:divide-white/5">{rows.map((row) => <tr key={row.counselorUserId}>
            <th scope="row" className="px-4 py-3 font-medium text-slate-900 dark:text-white"><span className="block">{row.counselorName}</span>{!row.counselorActive && <span className="mt-1 inline-block rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600 dark:bg-white/10 dark:text-slate-300">Akun nonaktif · perlu alih tugas</span>}</th>
            <td className="px-4 py-3 text-slate-700 dark:text-slate-200">{number(row.individualSessions)}</td><td className="px-4 py-3 text-slate-700 dark:text-slate-200">{number(row.activeCases)}</td><td className="px-4 py-3 text-slate-700 dark:text-slate-200">{number(row.classicalServiceHours, 2)} jam ({number(row.classicalSessions)} sesi)</td><td className="px-4 py-3 text-slate-700 dark:text-slate-200">{number(row.groupSessions)}</td><td className="px-4 py-3 text-slate-700 dark:text-slate-200">{number(row.studentsHandled)}</td><td className="px-4 py-3 text-slate-700 dark:text-slate-200">{number(row.activeReferrals)}</td><td className="px-4 py-3 text-slate-700 dark:text-slate-200">{number(row.scheduledAppointments)}</td>
          </tr>)}</tbody>
        </table></div>
        <div className="border-t border-slate-100 px-4 py-3 text-xs text-slate-500 dark:border-white/5 dark:text-slate-400">Santri tertangani dihitung unik per konselor dari sesi perorangan dan kehadiran layanan; santri yang ditangani beberapa konselor akan tercatat pada masing-masing konselor. Kasus berjalan dan rujukan aktif adalah posisi saat laporan dimuat.</div>
      </div>
    </>}
  </section>;
}

function Metric({ label, value, decimals = 0 }: { label: string; value: number; decimals?: number }) {
  return <article className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-slate-900"><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p><p className="mt-2 text-2xl font-semibold text-slate-900 dark:text-white">{number(value, decimals)}</p></article>;
}

function CounselorCard({ row }: { row: CounselingWorkloadItem }) {
  return <article className="rounded-xl border border-slate-200 p-4 dark:border-white/10"><div className="flex items-start justify-between gap-2"><h3 className="font-semibold text-slate-900 dark:text-white">{row.counselorName}</h3>{!row.counselorActive && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600 dark:bg-white/10 dark:text-slate-300">Nonaktif</span>}</div>
    <dl className="mt-3 grid grid-cols-2 gap-2 text-sm"><Count label="Sesi perorangan" value={row.individualSessions} /><Count label="Kasus berjalan" value={row.activeCases} /><Count label="Layanan klasikal" value={row.classicalServiceHours} suffix="jam" decimals={2} /><Count label="Sesi klasikal" value={row.classicalSessions} /><Count label="Layanan kelompok" value={row.groupSessions} /><Count label="Santri tertangani" value={row.studentsHandled} /><Count label="Rujukan aktif" value={row.activeReferrals} /><Count label="Janji terjadwal" value={row.scheduledAppointments} /></dl>
    {!row.counselorActive && <p className="mt-3 text-xs text-amber-700 dark:text-amber-200">Alihkan kasus dan rujukan aktif ke konselor yang masih bertugas.</p>}
  </article>;
}

function Count({ label, value, suffix = "", decimals = 0 }: { label: string; value: number; suffix?: string; decimals?: number }) {
  return <div className="rounded-lg bg-slate-50 px-3 py-2 dark:bg-white/[0.04]"><dt className="text-xs text-slate-500">{label}</dt><dd className="mt-1 font-semibold text-slate-900 dark:text-white">{number(value, decimals)}{suffix ? ` ${suffix}` : ""}</dd></div>;
}

