import { toERPUserMessage } from "../utils/userMessages";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { AlertCircle, Check, FileText, Loader2 } from "lucide-react";
import { getAccessToken } from "../authSession";
import { academicClassReportCards, academicClassReportTable, academicReportCardTable, academicReportCardPreviewTable, withAcademicReportLetterhead, type AcademicReportTemplate } from "../lib/academicReportExport";
import { downloadAccountingPdf, downloadAccountingPdfBatch, downloadAccountingWorkbook, type ExportTable } from "../utils/accountingReportExport";
import { ACADEMIC_SIGNATURE_ROLES } from "../lib/academicReportLayout";
import { ACADEMIC_REPORT_STATUSES, academicReportReadiness } from "../lib/academicReportReadiness";
import { printReport, printReports } from "../utils/printReport";
import { useReportLetterhead } from "../hooks/useReportLetterhead";
import { AcademicReportCardPreview } from "../components/AcademicReportCardPreview";
import { AcademicClassReportPreview } from "../components/AcademicClassReportPreview";

type ReportTerm = { id: string; name: string; startsOn: string; endsOn: string; status: string };
type ReportChoice = { id: string; name: string };
type ReportLine = { subject: string; assessmentType: string; category: string; score: number; remedialStatus: string };
type ReportStudent = {
  studentId: string;
  studentName: string;
  nis: string;
  classId: string;
  className: string;
  status: string;
  comment: string | null;
  lines: ReportLine[] | null;
  publishedAt: string | null;
  publicationIdentity?: { version: number; studentName: string; nis: string; className: string; termName: string; letterhead: import("../utils/reportLetterhead").ReportLetterhead; template?: Omit<AcademicReportTemplate, "version"> } | null;
};
type ReportWorkspace = {
  template: AcademicReportTemplate;
  threshold: number;
  term: ReportTerm | null;
  homerooms: Array<{ classId: string; className: string; teacherUserId: string; teacherName: string }>;
  students: ReportStudent[];
  classes: ReportChoice[];
  teachers: ReportChoice[];
};

const fieldClass = "mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 dark:border-white/10 dark:bg-slate-950 dark:text-slate-100";
const buttonClass = "inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50";

async function reportRequest(path: string, init: RequestInit = {}) {
  const token = await getAccessToken();
  if (!token) throw new Error("Sesi Anda telah berakhir. Silakan masuk kembali.");
  const headers = new Headers(init.headers || {});
  headers.set("Authorization", `Bearer ${token}`);
  headers.set("Accept", "application/json");
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  const response = await fetch(path, { ...init, headers, cache: "no-store" });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || "Rapor akademik belum dapat diproses.");
  return payload;
}

function statusLabel(status: string) {
  if (status === "draft") return "Draf";
  if (status === "validated") return "Menunggu pengesahan";
  if (status === "published") return "Terbit";
  return "Belum disusun";
}

function lineLabel(status: string) {
  return status === "Needed" ? "Perlu tindak lanjut" : status === "None" ? "Tuntas" : "Status belum tersedia";
}

export function SupabaseAcademicReportPanel({ isAdmin, canExportClass = false, canManageTemplate = false }: { isAdmin: boolean; canExportClass?: boolean; canManageTemplate?: boolean }) {
  const letterhead = useReportLetterhead();
  const [workspace, setWorkspace] = useState<ReportWorkspace | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [termName, setTermName] = useState("");
  const [startsOn, setStartsOn] = useState("");
  const [endsOn, setEndsOn] = useState("");
  const [threshold, setThreshold] = useState("75");
  const [templateDraft, setTemplateDraft] = useState<AcademicReportTemplate>({ version: 1, title: "Rapor Akademik", footer: "", showFollowUp: true, showScoreSummary: true, signatureRoles: [] });
  const [classId, setClassId] = useState("");
  const [teacherUserId, setTeacherUserId] = useState("");
  const [comments, setComments] = useState<Record<string, string>>({});
  const [exportClassId, setExportClassId] = useState("");
  const [exporting, setExporting] = useState(false);
  const [rosterClassId, setRosterClassId] = useState("");
  const [rosterStatus, setRosterStatus] = useState("");
  const readiness = useMemo(() => academicReportReadiness(workspace?.students || [], rosterClassId, rosterStatus), [workspace, rosterClassId, rosterStatus]);
  const [previewLoading, setPreviewLoading] = useState("");
  const [preview, setPreview] = useState<{ table: ExportTable; published: boolean } | null>(null);
  const [classPreview, setClassPreview] = useState<{ cards: ExportTable[]; classId: string } | null>(null);

  const openPreview = async (student: ReportStudent) => {
    if (previewLoading) return;
    setPreviewLoading(student.studentId); setError("");
    try {
      const result = await reportRequest("/api/academic/report-card-preview?studentId=" + encodeURIComponent(student.studentId)) as {
        term: ReportTerm; student: ReportStudent; template: AcademicReportTemplate; isPublished: boolean;
      };
      if (!result.term || result.student?.studentId !== student.studentId) throw new Error("Pratinjau rapor belum dapat dibaca.");
      setPreview({ table: withAcademicReportLetterhead(academicReportCardPreviewTable(result.student, result.term.name, result.template), letterhead), published: result.isPublished === true });
    } catch (cause) { setError(toERPUserMessage(cause, "Pratinjau rapor belum dapat dibuka.")); }
    finally { setPreviewLoading(""); }
  };

  const exportClass = async (format: "pdf" | "xlsx" | "print" | "preview") => {
    if (!exportClassId || !canExportClass || exporting) return;
    setExporting(true);
    setError("");
    try {
      const data = await reportRequest("/api/academic/class-report-export?classId=" + encodeURIComponent(exportClassId)) as {
        term: ReportTerm | null; className: string; students: ReportStudent[];
      };
      const table = { ...academicClassReportTable(data.students, data.term?.name || "Semester", data.className), letterhead };
      if (format === "preview") setPreview({ table, published: true });
      else if (format === "print") printReport(table);
      else if (format === "pdf") await downloadAccountingPdf(table, "rekap-rapor-kelas.pdf");
      else downloadAccountingWorkbook(table, "rekap-rapor-kelas.xlsx");
    } catch (cause) { setError(toERPUserMessage(cause, "Rekap rapor kelas belum dapat diunduh.")); }
    finally { setExporting(false); }
  };

  const exportCard = async (student: ReportStudent, format: "pdf" | "xlsx" | "print") => {
    try {
      setError("");
      const table = withAcademicReportLetterhead(academicReportCardTable(student, workspace?.term?.name || "Semester"), letterhead);
      const filename = "rapor-akademik-" + student.studentId;
      if (format === "print") printReport(table);
      else if (format === "pdf") await downloadAccountingPdf(table, filename + ".pdf");
      else downloadAccountingWorkbook(table, filename + ".xlsx");
    } catch (cause) { setError(toERPUserMessage(cause, "Rapor belum dapat diunduh.")); }
  };

  const exportClassCards = async (format: "pdf" | "print" | "preview") => {
    if (!exportClassId || !canExportClass || exporting) return;
    setExporting(true); setError("");
    try {
      const data = await reportRequest("/api/academic/class-report-export?classId=" + encodeURIComponent(exportClassId)) as {
        term: ReportTerm | null; className: string; students: ReportStudent[];
      };
      const cards = academicClassReportCards(data.students, data.term?.name || "Semester", data.className)
        .map(card => withAcademicReportLetterhead(card, letterhead));
      if (format === "preview") setClassPreview({ cards, classId: exportClassId });
      else if (format === "print") printReports(cards);
      else await downloadAccountingPdfBatch(cards, "rapor-kelas-" + exportClassId + ".pdf");
    } catch (cause) { setError(toERPUserMessage(cause, "Rapor kelas belum dapat dicetak.")); }
    finally { setExporting(false); }
  };

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const payload = await reportRequest("/api/academic/report-cards") as ReportWorkspace;
      setWorkspace(payload);
      if (payload.template) setTemplateDraft(payload.template);
      setThreshold(String(payload.threshold ?? 75));
      if (payload.term) {
        setTermName(payload.term.name);
        setStartsOn(payload.term.startsOn);
        setEndsOn(payload.term.endsOn);
      }
      setComments(Object.fromEntries((payload.students || []).map((student) => [student.studentId, student.comment || ""])));
    } catch (cause) {
      setError(toERPUserMessage(cause, "Rapor akademik belum dapat dimuat."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const act = async (action: string, payload: Record<string, unknown>) => {
    setSaving(true);
    setError("");
    setNotice("");
    try {
      await reportRequest("/api/academic/report-cards", {
        method: "POST",
        body: JSON.stringify({ action, payload, clientRequestId: crypto.randomUUID() }),
      });
      setNotice("Perubahan rapor tersimpan.");
      await load();
    } catch (cause) {
      setError(toERPUserMessage(cause, "Perubahan rapor belum tersimpan."));
    } finally {
      setSaving(false);
    }
  };

  return <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-slate-900">
    {preview && <AcademicReportCardPreview table={preview.table} published={preview.published} onClose={() => setPreview(null)} />}
    {classPreview && <AcademicClassReportPreview cards={classPreview.cards} filename={"rapor-kelas-" + classPreview.classId + ".pdf"} onClose={() => setClassPreview(null)} />}
    <div>
      <h2 className="flex items-center gap-2 font-semibold text-slate-900 dark:text-white"><FileText className="h-4 w-4 text-emerald-700" />E-Rapor semester</h2>
      <p className="mt-1 text-sm leading-6 text-slate-500">Satu semester terbuka menampung catatan wali kelas. Validasi mengunci susunan nilai saat itu. Penerbitan oleh Admin membekukan rapor. Nilai yang berubah sesudah validasi harus divalidasi ulang.</p>
    </div>
    {error && <div role="alert" className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800 dark:border-rose-400/20 dark:bg-rose-400/10 dark:text-rose-200"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />{error}</div>}
    {notice && <div role="status" className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800 dark:border-emerald-400/20 dark:bg-emerald-400/10 dark:text-emerald-200"><Check className="h-4 w-4" />{notice}</div>}
    {loading ? <div role="status" className="flex items-center gap-2 py-8 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" />Memuat rapor semester…</div> : workspace && <>
      {canExportClass && workspace.homerooms.length > 0 && <div className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 p-4 dark:border-white/10">
        <label className="min-w-48 flex-1 text-sm text-slate-600 dark:text-slate-300">Rapor terbit per kelas
          <select className={fieldClass} value={exportClassId} onChange={event => setExportClassId(event.target.value)}>
            <option value="">Pilih kelas</option>{workspace.homerooms.map(room => <option key={room.classId} value={room.classId}>{room.className}</option>)}
          </select>
        </label>
        <button type="button" disabled={!exportClassId || exporting} onClick={() => void exportClass("preview")} className={buttonClass}>Pratinjau rekap kelas</button>
        {(["print", "pdf", "xlsx"] as const).map(format => <button key={format} type="button" disabled={!exportClassId || exporting}
          onClick={() => void exportClass(format)} className={buttonClass}>{format === "print" ? "Cetak rekap" : "Rekap " + (format === "pdf" ? "PDF" : "Excel")}</button>)}
        <button type="button" disabled={!exportClassId || exporting} onClick={() => void exportClassCards("preview")} className={buttonClass}>Pratinjau rapor kelas</button>
        <button type="button" disabled={!exportClassId || exporting} onClick={() => void exportClassCards("print")} className={buttonClass}>Cetak rapor kelas</button>
        <button type="button" disabled={!exportClassId || exporting} onClick={() => void exportClassCards("pdf")} className={buttonClass}>PDF rapor kelas</button>
        <p className="w-full text-xs text-slate-500">Rekap mencakup rapor yang sudah diterbitkan pada semester terbuka.</p>
      </div>}
      {isAdmin && <div className="grid gap-4 lg:grid-cols-3">
        <form className="space-y-3 rounded-xl border border-slate-200 p-4 dark:border-white/10" onSubmit={(event) => { event.preventDefault(); void act("save_term", { name: termName.trim(), startsOn, endsOn }); }}>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Semester terbuka</h3>
          <label className="block text-sm text-slate-600 dark:text-slate-300">Nama<input required maxLength={80} className={fieldClass} value={termName} onChange={(event) => setTermName(event.target.value)} /></label>
          <label className="block text-sm text-slate-600 dark:text-slate-300">Mulai<input required type="date" className={fieldClass} value={startsOn} onChange={(event) => setStartsOn(event.target.value)} /></label>
          <label className="block text-sm text-slate-600 dark:text-slate-300">Selesai<input required type="date" className={fieldClass} value={endsOn} onChange={(event) => setEndsOn(event.target.value)} /></label>
          <button type="submit" disabled={saving} className={buttonClass}>Simpan semester</button>
          {workspace.term && <button type="button" disabled={saving} onClick={() => void act("close_term", { termId: workspace.term?.id })} className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-white/10 dark:text-slate-200">Tutup semester</button>}
        </form>
        <form className="space-y-3 rounded-xl border border-slate-200 p-4 dark:border-white/10" onSubmit={(event) => { event.preventDefault(); void act("save_threshold", { threshold: Number(threshold) }); }}>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Ambang KKTP</h3>
          <p className="text-xs leading-5 text-slate-500">Nilai di bawah ambang ditandai perlu tindak lanjut. Mengubah ambang membuka kembali rapor yang sudah divalidasi tetapi belum terbit.</p>
          <label className="block text-sm text-slate-600 dark:text-slate-300">Ambang 0–100<input required type="number" min="0" max="100" step="0.01" className={fieldClass} value={threshold} onChange={(event) => setThreshold(event.target.value)} /></label>
          <button type="submit" disabled={saving} className={buttonClass}>Simpan ambang</button>
        </form>
        <form className="space-y-3 rounded-xl border border-slate-200 p-4 dark:border-white/10" onSubmit={(event) => { event.preventDefault(); void act("assign_homeroom", { classId, teacherUserId }); }}>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Wali kelas</h3>
          <label className="block text-sm text-slate-600 dark:text-slate-300">Kelas<select required className={fieldClass} value={classId} onChange={(event) => setClassId(event.target.value)}><option value="">Pilih kelas</option>{workspace.classes.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
          <label className="block text-sm text-slate-600 dark:text-slate-300">Pengajar<select required className={fieldClass} value={teacherUserId} onChange={(event) => setTeacherUserId(event.target.value)}><option value="">Pilih pengajar</option>{workspace.teachers.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
          <button type="submit" disabled={saving || !workspace.term} className={buttonClass}>Tetapkan wali kelas</button>
        </form>
      </div>}
      {!isAdmin && <p className="text-sm text-slate-500">Ambang KKTP semester ini {workspace.threshold}. Anda melihat kelas yang menunjuk Anda sebagai wali.</p>}
      {isAdmin && canManageTemplate && workspace.template && <form className="space-y-3 rounded-xl border border-slate-200 p-4 dark:border-white/10"
        onSubmit={event => { event.preventDefault(); void act("save_report_template", templateDraft); }}>
        <h3 className="font-semibold">Templat rapor · versi {workspace.template.version}</h3>
        <p className="text-sm text-slate-500">Perubahan membuat versi baru untuk rapor yang diterbitkan selanjutnya. Rapor terbit mempertahankan templatnya.</p>
        <label className="block text-sm">Judul rapor<input required maxLength={80} className={fieldClass} value={templateDraft.title}
          onChange={event => setTemplateDraft({ ...templateDraft, title: event.target.value })} /></label>
        <label className="block text-sm">Teks penutup<input maxLength={500} className={fieldClass} value={templateDraft.footer}
          onChange={event => setTemplateDraft({ ...templateDraft, footer: event.target.value })} /></label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={templateDraft.showFollowUp}
          onChange={event => setTemplateDraft({ ...templateDraft, showFollowUp: event.target.checked })} />Tampilkan kolom tindak lanjut</label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={templateDraft.showScoreSummary !== false}
          onChange={event => setTemplateDraft({ ...templateDraft, showScoreSummary: event.target.checked })} />Tampilkan ringkasan nilai</label>
        <fieldset className="space-y-2"><legend className="text-sm font-medium">Kolom tanda tangan</legend>
          {ACADEMIC_SIGNATURE_ROLES.map(role => <label key={role.key} className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={templateDraft.signatureRoles?.includes(role.key) ?? false}
              onChange={event => {
                const selected = new Set(templateDraft.signatureRoles || []);
                if (event.target.checked) selected.add(role.key); else selected.delete(role.key);
                setTemplateDraft({ ...templateDraft, signatureRoles: ACADEMIC_SIGNATURE_ROLES.filter(item => selected.has(item.key)).map(item => item.key) });
              }} />{role.label}
          </label>)}
        </fieldset>
        <div className="rounded-lg border border-slate-200 p-3 text-sm dark:border-white/10">
          <p className="text-xs text-slate-500">Pratinjau format</p>
          <p className="font-semibold">{templateDraft.title || "Judul rapor"}</p>
          <p className="mt-1 text-slate-500">Mata pelajaran · Jenis penilaian · Kategori · Nilai{templateDraft.showFollowUp && " · Tindak lanjut"}</p>
          {templateDraft.footer && <p className="mt-1">{templateDraft.footer}</p>}
        </div>
        <button type="submit" disabled={saving || !templateDraft.title.trim()} className={buttonClass}>Simpan versi baru</button>
      </form>}
      {workspace.homerooms.length > 0 && <p className="text-xs text-slate-500">{workspace.homerooms.map((item) => `${item.className}: ${item.teacherName}`).join(" · ")}</p>}
      {workspace.students.length > 0 && <section className="space-y-3 rounded-xl border border-slate-200 p-4 dark:border-white/10" aria-label="Status rapor">
        <div><h3 className="font-semibold text-slate-900 dark:text-white">Status rapor</h3><p className="text-sm text-slate-500">{readiness.total} santri dalam cakupan kelas.</p></div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{ACADEMIC_REPORT_STATUSES.map(status => <div key={status} className="rounded-lg bg-slate-100 p-3 dark:bg-slate-800">
          <p className="text-xs text-slate-600 dark:text-slate-300">{statusLabel(status)}</p><p className="text-xl font-semibold text-slate-900 dark:text-white">{readiness.counts[status]}</p>
        </div>)}</div>
        {readiness.counts.unknown > 0 && <p className="text-sm text-amber-700 dark:text-amber-300">Status belum dikenali · {readiness.counts.unknown}</p>}
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm text-slate-600 dark:text-slate-300">Filter kelas<select className={fieldClass} value={readiness.selectedClass} onChange={event => setRosterClassId(event.target.value)}>
            <option value="">Semua kelas</option>{readiness.classes.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select></label>
          <label className="text-sm text-slate-600 dark:text-slate-300">Filter status<select className={fieldClass} value={rosterStatus} onChange={event => setRosterStatus(event.target.value)}>
            <option value="">Semua status</option>{ACADEMIC_REPORT_STATUSES.map(status => <option key={status} value={status}>{statusLabel(status)}</option>)}
            {(readiness.counts.unknown > 0 || rosterStatus === "unknown") && <option value="unknown">Status belum dikenali</option>}
          </select></label>
        </div>
      </section>}
      {workspace.students.length === 0 ? <p className="rounded-xl border border-slate-200 p-4 text-sm text-slate-500 dark:border-white/10">Belum ada santri pada kelas yang sudah memiliki wali untuk semester ini.</p> : readiness.visible.length === 0 ? <p role="status" className="text-sm text-slate-500">Tidak ada rapor yang sesuai dengan filter.</p> : <div className="space-y-3">{readiness.visible.map((student) => <article key={student.studentId} className="rounded-xl border border-slate-200 p-4 dark:border-white/10">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div><h3 className="font-medium text-slate-900 dark:text-white">{student.studentName}</h3><p className="mt-1 text-xs text-slate-500">{student.className}{student.nis ? ` · NIS ${student.nis}` : ""} · {statusLabel(student.status)}</p></div>
        </div>
        <label className="mt-3 block text-sm text-slate-600 dark:text-slate-300">Catatan wali kelas<textarea maxLength={2000} rows={3} className={fieldClass} value={comments[student.studentId] || ""} onChange={(event) => setComments((current) => ({ ...current, [student.studentId]: event.target.value }))} disabled={student.status === "validated" || student.status === "published"} /></label>
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" disabled={!!previewLoading || (comments[student.studentId] || "") !== (student.comment || "")}
            onClick={() => void openPreview(student)} className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold disabled:opacity-50 dark:border-white/10">
            {previewLoading === student.studentId ? "Memuat pratinjau…" : "Pratinjau rapor"}
          </button>
                {student.status === "published" && Array.isArray(student.lines) && (["print", "pdf", "xlsx"] as const).map(format =>
            <button key={format} type="button" onClick={() => void exportCard(student, format)}
              className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold dark:border-white/10">
                    {format === "print" ? "Cetak rapor" : "Unduh " + (format === "pdf" ? "PDF" : "Excel")}</button>)}
          {student.status !== "validated" && student.status !== "published" && <button type="button" disabled={saving} onClick={() => void act("save_comment", { studentId: student.studentId, comment: (comments[student.studentId] || "").trim() })} className={buttonClass}>Simpan catatan</button>}
          {student.status === "draft" && <button type="button" disabled={saving} onClick={() => void act("validate_card", { studentId: student.studentId })} className={buttonClass}>Validasi</button>}
          {student.status === "validated" && <button type="button" disabled={saving} onClick={() => void act("reopen_card", { studentId: student.studentId })} className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-white/10 dark:text-slate-200">Buka kembali</button>}
          {isAdmin && student.status === "validated" && <button type="button" disabled={saving} onClick={() => void act("publish_card", { studentId: student.studentId })} className={buttonClass}>Terbitkan</button>}
        </div>
        {(comments[student.studentId] || "") !== (student.comment || "") && <p className="mt-2 text-xs text-slate-500">Simpan catatan sebelum membuka pratinjau.</p>}
        {student.status === "published" && Array.isArray(student.lines) && <ul className="mt-3 space-y-1 text-sm text-slate-600 dark:text-slate-300">{student.lines.map((line, index) => <li key={`${line.subject}-${line.assessmentType}-${index}`}>{line.subject} · {line.assessmentType} · {line.score} · {lineLabel(line.remedialStatus)}</li>)}</ul>}
      </article>)}</div>}
    </>}
  </section>;
}
