import React, { useCallback, useEffect, useState } from "react";
import { Activity, AlertTriangle, ClipboardList, HeartPulse, RefreshCw, ShieldCheck, UserRound } from "lucide-react";
import { useAuth } from "../contexts/AuthContext";
import { isRolePermissionAllowed } from "../rbac";
import { ERPLoadingSkeleton } from "../components/ERPDesignSystem";
import { getCounselingEarlyWarningReport, getCounselingStudentRecord, listCounselingRecordStudents, type CounselingRiskReport, type CounselingStudentRecord, type CounselingStudentListItem } from "../services/counselingStudentRecordApi";
import { toERPUserMessage } from "../utils/userMessages";

const field = "w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 dark:border-white/10 dark:bg-slate-950 dark:text-white";
const button = "inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-white/10 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-white/5";
const fmt = (value: unknown) => typeof value === "number" && Number.isFinite(value) ? new Intl.NumberFormat("id-ID", { maximumFractionDigits: 1 }).format(value) : "—";
const date = (value: unknown) => typeof value === "string" && value ? new Date(value).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" }) : "—";

function SourceState({ state }: { state?: string }) {
  if (state === "restricted") return <p className="text-sm text-slate-500">Bagian ini tidak tersedia untuk hak akses akun.</p>;
  if (state === "module_unavailable") return <p className="text-sm text-slate-500">Sumber layanan ini belum diaktifkan.</p>;
  return null;
}

function SummaryCard({ title, icon, children }: { title: string; icon: React.ReactNode; children: React.ReactNode }) {
  return <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-slate-900">
    <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-800 dark:text-slate-100">{icon}{title}</h3>{children}
  </section>;
}

export function SupabaseCounselingStudentRecordManager() {
  const { role, user } = useAuth();
  const canRead = isRolePermissionAllowed(role, "boarding.tab.counseling-student-record", user?.modulePermissions)
    && isRolePermissionAllowed(role, "boarding.action.read-counseling-student-record", user?.modulePermissions);
  const [students, setStudents] = useState<CounselingStudentListItem[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [record, setRecord] = useState<CounselingStudentRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const reload = useCallback(async () => {
    if (!canRead) { setLoading(false); return; }
    setLoading(true); setError("");
    try {
      const result = await listCounselingRecordStudents();
      setStudents(result.students);
      const id = result.students.some((item) => item.id === selectedId) ? selectedId : result.students[0]?.id || "";
      setSelectedId(id);
      setRecord(id ? await getCounselingStudentRecord(id) : null);
    } catch (cause) { setError(toERPUserMessage(cause, "Buku pribadi siswa belum dapat dimuat.")); }
    finally { setLoading(false); }
  }, [canRead, selectedId]);
  useEffect(() => { void reload(); }, [reload]);
  const selectStudent = async (id: string) => {
    setSelectedId(id); setRecord(null); setError("");
    if (!id) return;
    setLoading(true);
    try { setRecord(await getCounselingStudentRecord(id)); }
    catch (cause) { setError(toERPUserMessage(cause, "Ringkasan siswa belum dapat dimuat.")); }
    finally { setLoading(false); }
  };

  if (!canRead) return <AccessNotice />;
  const sources = record?.sources || {};
  const identifiers = isRolePermissionAllowed(role, "boarding.field.student-identifiers", user?.modulePermissions);
  return <section className="space-y-5" aria-busy={loading}>
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div><div className="flex items-center gap-2 text-sm font-medium text-emerald-700 dark:text-emerald-300"><UserRound className="h-4 w-4" /> Buku pribadi siswa</div>
        <h2 className="mt-1 text-xl font-semibold text-slate-900 dark:text-white">Ringkasan lintas layanan</h2>
        <p className="mt-1 max-w-3xl text-sm text-slate-600 dark:text-slate-300">Ringkasan terbatas dari data akademik, kehadiran, UKS, kedisiplinan, relasi keluarga, dan status tindak lanjut. Catatan mentah konseling, diagnosis, isi lampiran, serta kontak wali tidak ditampilkan.</p>
      </div>
      <button type="button" className={button} onClick={() => void reload()} disabled={loading}><RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /> Muat ulang</button>
    </header>
    <label className="block max-w-2xl space-y-1.5 text-sm font-medium text-slate-700 dark:text-slate-200"><span>Pilih siswa</span>
      <select className={field} value={selectedId} onChange={(event) => void selectStudent(event.target.value)} aria-label="Pilih siswa untuk buku pribadi">
        <option value="">Pilih siswa…</option>{students.map((student) => <option key={student.id} value={student.id}>{student.name}{identifiers && student.nis ? ` · NIS ${student.nis}` : ""}{student.grade ? ` · ${student.grade}` : ""}</option>)}
      </select>
    </label>
    {error && <div role="alert" className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm text-rose-800 dark:border-rose-400/25 dark:bg-rose-400/10 dark:text-rose-100">{error}</div>}
    {loading ? <ERPLoadingSkeleton variant="list" label="Memuat buku pribadi siswa…" rows={4} /> : !record ? <div role="status" className="rounded-2xl border border-dashed border-slate-300 px-5 py-10 text-center text-sm text-slate-600 dark:border-white/15 dark:text-slate-300">Belum ada siswa aktif pada cakupan akun ini.</div> : <>
      <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 dark:border-emerald-400/20 dark:bg-emerald-400/5">
        <h3 className="font-semibold text-slate-900 dark:text-white">{record.student.name}</h3><p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{record.student.grade || "Rombel belum tercatat"}{identifiers && record.student.nis ? ` · NIS ${record.student.nis}` : ""}</p>
      </div>
      <div className="grid gap-3 lg:grid-cols-2">
        <SummaryCard title="Akademik" icon={<ClipboardList className="h-4 w-4 text-sky-600" />}>
          <SourceState state={sources.academic?.state} />{sources.academic?.state === "available" && (sources.academic.records?.length ? <><p className="mb-2 text-xs text-slate-500">{sources.academic.count} hasil tersedia; menampilkan hingga 200 catatan terbaru.</p><div className="max-h-64 overflow-auto"><table className="w-full text-left text-sm"><thead className="text-xs text-slate-500"><tr><th className="py-2">Tanggal</th><th>Mata pelajaran</th><th>Penilaian</th><th>Nilai</th></tr></thead><tbody>{sources.academic.records.map((row: any, index: number) => <tr key={`${row.date}-${index}`} className="border-t border-slate-100 dark:border-white/10"><td className="py-2 pr-2">{date(row.date)}</td><td className="pr-2">{row.subject}</td><td className="pr-2">{row.assessmentType}</td><td>{fmt(row.score)}</td></tr>)}</tbody></table></div></> : <p className="text-sm text-slate-500">Belum ada hasil akademik yang tersimpan.</p>)}</SummaryCard>
        <SummaryCard title="Kehadiran 30 hari" icon={<Activity className="h-4 w-4 text-indigo-600" />}>
          <SourceState state={sources.attendance?.state} />{sources.attendance?.state === "available" && <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">{Object.entries(sources.attendance.counts || {}).map(([label, count]) => <Metric key={label} label={label} value={Number(count)} />)}</div>}
        </SummaryCard>
        <SummaryCard title="Kesehatan dan pertumbuhan" icon={<HeartPulse className="h-4 w-4 text-rose-600" />}>
          <SourceState state={sources.growth?.state} />{sources.growth?.state === "available" && <div><p className="mb-2 text-xs font-semibold text-slate-600 dark:text-slate-300">Pengukuran tubuh</p>{sources.growth.records?.length ? <RecordList rows={sources.growth.records} render={(row: any) => `${date(row.date)} · ${fmt(row.heightCm)} cm · ${fmt(row.weightKg)} kg · IMT ${fmt(row.bmi)}`} /> : <p className="text-sm text-slate-500">Belum ada pengukuran tubuh.</p>}</div>}
          <div className="mt-3 border-t border-slate-100 pt-3 dark:border-white/10"><p className="mb-2 text-xs font-semibold text-slate-600 dark:text-slate-300">Pemeriksaan gigi</p><SourceState state={sources.dental?.state} />{sources.dental?.state === "available" && (sources.dental.records?.length ? <RecordList rows={sources.dental.records} render={(row: any) => `${date(row.date)} · kondisi ${row.oralStatus || "—"} · kebiasaan sikat ${row.brushingStatus || "—"}`} /> : <p className="text-sm text-slate-500">Belum ada pemeriksaan kesehatan gigi.</p>)}</div>
        </SummaryCard>
        <SummaryCard title="Kedisiplinan 30 hari" icon={<ShieldCheck className="h-4 w-4 text-amber-600" />}>
          <SourceState state={sources.discipline?.state} />{sources.discipline?.state === "available" && <p className="text-sm text-slate-700 dark:text-slate-200">{sources.discipline.count} catatan · {fmt(sources.discipline.points)} poin</p>}
        </SummaryCard>
        <SummaryCard title="Relasi keluarga" icon={<UserRound className="h-4 w-4 text-violet-600" />}>
          <SourceState state={sources.family?.state} />{sources.family?.state === "available" && <p className="text-sm text-slate-700 dark:text-slate-200">{sources.family.guardianCount} relasi wali tercatat{sources.family.relationships?.length ? ` · ${sources.family.relationships.join(", ")}` : ""}</p>}
        </SummaryCard>
        <SummaryCard title="Status tindak lanjut" icon={<ShieldCheck className="h-4 w-4 text-emerald-600" />}>
          <SourceState state={sources.counseling?.state} />{sources.counseling?.state === "available" && <><p className="text-sm text-slate-700 dark:text-slate-200">{sources.counseling.activeFollowUps} tindak lanjut aktif</p><div className="mt-2 flex flex-wrap gap-2">{Object.entries(sources.counseling.statusCounts || {}).map(([status, count]) => <span key={status} className="rounded-full bg-slate-100 px-2.5 py-1 text-xs text-slate-700 dark:bg-white/10 dark:text-slate-200">{status}: {String(count)}</span>)}</div></>}
        </SummaryCard>
      </div>
      <p className="text-xs text-slate-500">{record.privacy}</p>
    </>}
  </section>;
}

export function SupabaseCounselingEarlyWarningManager() {
  const { role, user } = useAuth();
  const canRead = isRolePermissionAllowed(role, "boarding.tab.counseling-early-warning", user?.modulePermissions)
    && isRolePermissionAllowed(role, "boarding.action.read-counseling-early-warning", user?.modulePermissions);
  const [report, setReport] = useState<CounselingRiskReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const reload = useCallback(async () => {
    if (!canRead) { setLoading(false); return; }
    setLoading(true); setError("");
    try { setReport(await getCounselingEarlyWarningReport()); }
    catch (cause) { setError(toERPUserMessage(cause, "Indikator deteksi dini belum dapat dimuat.")); }
    finally { setLoading(false); }
  }, [canRead]);
  useEffect(() => { void reload(); }, [reload]);
  if (!canRead) return <AccessNotice />;
  return <section className="space-y-5" aria-busy={loading}>
    <header className="flex flex-wrap items-start justify-between gap-3"><div><div className="flex items-center gap-2 text-sm font-medium text-amber-700 dark:text-amber-300"><AlertTriangle className="h-4 w-4" /> Peninjauan dini</div><h2 className="mt-1 text-xl font-semibold text-slate-900 dark:text-white">Indikator yang perlu ditinjau</h2><p className="mt-1 max-w-3xl text-sm text-slate-600 dark:text-slate-300">Menggabungkan pola perubahan nilai, kehadiran, kedisiplinan, dan status tindak lanjut. Indikator membantu konselor melakukan peninjauan; bukan diagnosis dan tidak mengambil keputusan otomatis.</p></div><button type="button" className={button} onClick={() => void reload()} disabled={loading}><RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /> Muat ulang</button></header>
    {error && <div role="alert" className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm text-rose-800 dark:border-rose-400/25 dark:bg-rose-400/10 dark:text-rose-100">{error}</div>}
    {loading ? <ERPLoadingSkeleton variant="list" label="Menghitung indikator peninjauan…" rows={4} /> : !report || !report.items.length ? <div role="status" className="rounded-2xl border border-dashed border-slate-300 px-5 py-10 text-center text-sm text-slate-600 dark:border-white/15 dark:text-slate-300">Tidak ada indikator yang melewati ambang saat ini. Ketersediaan mengikuti data dan hak akses sumber.</div> : <>
      <div className="grid gap-3 sm:grid-cols-3"><Metric label="Perlu ditinjau" value={report.total} /><Metric label="Prioritas tinggi" value={report.highPriority} /><Metric label="Peninjauan awal" value={report.needsReview} /></div>
      <div className="grid gap-3">{report.items.map((item) => <article key={item.studentId} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-slate-900"><div className="flex flex-wrap items-start justify-between gap-2"><div><h3 className="font-semibold text-slate-900 dark:text-white">{item.studentName}</h3><p className="text-sm text-slate-500">{item.grade || "Rombel belum tercatat"}</p></div><span className={`rounded-full px-3 py-1 text-xs font-semibold ${item.priority === "high" ? "bg-rose-100 text-rose-800 dark:bg-rose-400/15 dark:text-rose-200" : "bg-amber-100 text-amber-800 dark:bg-amber-400/15 dark:text-amber-200"}`}>{item.priority === "high" ? "Prioritas tinggi" : "Perlu ditinjau"}</span></div><ul className="mt-3 grid gap-2 sm:grid-cols-2">{item.signals.map((signal) => <li key={signal.code} className="rounded-xl bg-slate-50 p-3 dark:bg-white/5"><p className="text-sm font-semibold text-slate-800 dark:text-slate-100">{signal.label}</p><p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{signal.evidence}</p></li>)}</ul></article>)}</div>
      <p className="text-xs text-slate-500">{report.notice}</p>
    </>}
  </section>;
}

function Metric({ label, value }: { label: string; value: number }) { return <div className="rounded-xl bg-slate-50 px-3 py-2.5 dark:bg-white/5"><div className="text-xs text-slate-500">{label}</div><div className="mt-1 text-lg font-semibold text-slate-900 dark:text-white">{fmt(value)}</div></div>; }
function RecordList({ rows, render }: { rows: any[]; render: (row: any) => string }) { return <ul className="space-y-1.5 text-sm text-slate-700 dark:text-slate-200">{rows.map((row, index) => <li key={index} className="rounded-lg bg-slate-50 px-3 py-2 dark:bg-white/5">{render(row)}</li>)}</ul>; }
function AccessNotice() { return <section role="status" className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-950 dark:border-amber-400/20 dark:bg-amber-400/10 dark:text-amber-100">Ringkasan siswa tidak tersedia untuk akun ini. Hubungi Admin pesantren untuk meminta hak akses yang sesuai.</section>; }
