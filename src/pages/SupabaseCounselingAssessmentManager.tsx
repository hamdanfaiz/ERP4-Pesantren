import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, ClipboardList, Plus, RefreshCw, Send, ShieldCheck, X } from "lucide-react";
import { ERPErrorState, ERPLoadingState, ERPNotice } from "../components/ERPDesignSystem";
import { useAuth } from "../contexts/AuthContext";
import { isRolePermissionAllowed } from "../rbac";
import { toERPUserMessage } from "../utils/userMessages";
import { createCounselingAssessmentTemplate, hasUnconfiguredPmbChoices, listCounselingAssessmentTemplates } from "../lib/counselingAssessmentTemplates";
import {
  assignCounselingAssessment,
  createCounselingAssessmentForm,
  getCounselingAssessmentReport,
  listCounselingAssessmentAssignments,
  listCounselingAssessmentCounselors,
  listCounselingAssessmentForms,
  listCounselingAssessmentStudents,
  publishCounselingAssessmentForm,
  submitCounselingAssessment,
  type CounselingAssessmentAssignment,
  type CounselingAssessmentCounselor,
  type CounselingAssessmentForm,
  type CounselingAssessmentQuestion,
  type CounselingAssessmentReport,
  type CounselingAssessmentStudent,
} from "../services/counselingAssessmentApi";

const DOMAIN_LABEL: Record<string, string> = {
  personal: "Pribadi", social: "Sosial", learning: "Belajar", career: "Karier",
};
const TYPE_LABEL: Record<string, string> = {
  akpd: "Angket Kebutuhan Peserta Didik (AKPD)",
  learning_style: "Gaya belajar",
  interest_talent: "Penelusuran Minat dan Bakat",
  sociometry: "Sosiometri",
  service_evaluation: "Evaluasi Proses & Hasil (LAISSEG)",
};
const OUTCOME_OPTIONS: Record<string, Array<{ value: string; label: string }>> = {
  akpd: [
    { value: "priority-high", label: "Kebutuhan prioritas tinggi" },
    { value: "priority-medium", label: "Kebutuhan berkembang" },
    { value: "priority-low", label: "Kebutuhan prioritas rendah" },
  ],
  learning_style: [
    { value: "visual", label: "Visual" }, { value: "auditory", label: "Auditori" }, { value: "kinesthetic", label: "Praktik/kinestetik" },
  ],
  interest_talent: [
    { value: "science-technology", label: "Sains dan teknologi" }, { value: "social-service", label: "Sosial dan pelayanan" },
    { value: "arts", label: "Seni dan kreativitas" }, { value: "sports", label: "Olahraga" },
    { value: "religious-studies", label: "Studi keagamaan" }, { value: "leadership", label: "Kepemimpinan" },
  ],
  sociometry: [
    { value: "peer-support", label: "Dukungan teman" }, { value: "collaboration", label: "Kolaborasi" },
    { value: "group-participation", label: "Partisipasi kelompok" },
  ],
  service_evaluation: [
    { value: "service-strength", label: "Kekuatan layanan" }, { value: "service-developing", label: "Perlu pengembangan" },
    { value: "service-follow-up", label: "Perlu tindak lanjut" },
  ],
};
const FIELD = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100";
const BUTTON = "inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-700 px-3 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50";
const SECONDARY = "inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/15 dark:text-slate-200";
const ASSESSMENT_TEMPLATES = listCounselingAssessmentTemplates();

function blankQuestion(index: number): CounselingAssessmentQuestion {
  return { id: `question-${index}`, prompt: "", domain: "personal", options: [
    { id: `question-${index}-a`, label: "", score: 0 },
    { id: `question-${index}-b`, label: "", score: 1 },
  ] };
}

function dateLabel(value: string | null) {
  if (!value) return "Tanpa batas tanggal";
  const date = new Date(`${value}T00:00:00`);
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat("id-ID", { dateStyle: "medium" }).format(date);
}

function QuestionEditor({
  question, index, onChange, onRemove, canRemove, outcomeChoices,
}: {
  question: CounselingAssessmentQuestion; index: number; onChange: (next: CounselingAssessmentQuestion) => void;
  onRemove: () => void; canRemove: boolean; outcomeChoices: Array<{ value: string; label: string }>;
}) {
  const updateOption = (optionIndex: number, patch: Partial<CounselingAssessmentQuestion["options"][number]>) => {
    onChange({ ...question, options: question.options.map((option, current) => current === optionIndex ? { ...option, ...patch } : option) });
  };
  return <fieldset className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-white/10 dark:bg-slate-950/40">
    <legend className="px-1 text-sm font-semibold">Pertanyaan {index + 1}</legend>
    <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_180px]">
      <label className="space-y-1 text-xs font-semibold">Pertanyaan
        <input className={FIELD} maxLength={500} value={question.prompt} onChange={(event) => onChange({ ...question, prompt: event.target.value })} placeholder="Tulis pertanyaan asesmen" />
      </label>
      <label className="space-y-1 text-xs font-semibold">Bidang
        <select className={FIELD} value={question.domain} onChange={(event) => onChange({ ...question, domain: event.target.value as CounselingAssessmentQuestion["domain"] })}>
          {Object.entries(DOMAIN_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
    </div>
    <div className="grid gap-2 sm:grid-cols-2">
      {question.options.map((option, optionIndex) => <div key={option.id} className="grid gap-2 rounded-lg border border-slate-200 bg-white p-3 dark:border-white/10 dark:bg-slate-900 sm:grid-cols-[minmax(0,1fr)_92px_minmax(150px,0.6fr)]">
        <label className="space-y-1 text-xs font-semibold">Pilihan {optionIndex + 1}
          <input className={FIELD} maxLength={160} value={option.label} onChange={(event) => updateOption(optionIndex, { label: event.target.value })} placeholder="Teks pilihan" />
        </label>
        <label className="space-y-1 text-xs font-semibold">Skor
          <input className={FIELD} type="number" min={-20} max={20} step={1} value={option.score ?? 0} onChange={(event) => updateOption(optionIndex, { score: Number(event.target.value) })} />
        </label>
        <label className="space-y-1 text-xs font-semibold">Pemetaan hasil
          <select className={FIELD} value={option.outcomeCode || ""} onChange={(event) => updateOption(optionIndex, { outcomeCode: event.target.value || undefined })}>
            <option value="">Tanpa kategori</option>{outcomeChoices.map((choice) => <option key={choice.value} value={choice.value}>{choice.label}</option>)}
          </select>
        </label>
      </div>)}
      {question.options.length < 8 && <button type="button" className={`${SECONDARY} min-h-14`} onClick={() => onChange({ ...question, options: [...question.options, { id: `${question.id}-option-${question.options.length + 1}`, label: "", score: 0 }] })}>
        <Plus className="h-4 w-4" />Tambah pilihan
      </button>}
    </div>
    {canRemove && <div className="flex justify-end"><button type="button" className="text-xs font-semibold text-rose-700 dark:text-rose-300" onClick={onRemove}>Hapus pertanyaan</button></div>}
  </fieldset>;
}

export function SupabaseCounselingAssessmentManager() {
  const { role, user } = useAuth();
  const canManage = isRolePermissionAllowed(role, "boarding.action.manage-counseling-assessments", user?.modulePermissions);
  const canAssign = isRolePermissionAllowed(role, "boarding.action.assign-counseling-assessments", user?.modulePermissions)
    && isRolePermissionAllowed(role, "boarding.field.counseling-assessment-student-identifiers", user?.modulePermissions);
  const canReadResults = isRolePermissionAllowed(role, "boarding.action.read-counseling-assessment-results", user?.modulePermissions)
    && isRolePermissionAllowed(role, "boarding.field.counseling-assessment-responses", user?.modulePermissions);
  const canComplete = isRolePermissionAllowed(role, "boarding.action.complete-counseling-assessment", user?.modulePermissions);
  const canViewForms = isRolePermissionAllowed(role, "boarding.field.counseling-assessment-forms", user?.modulePermissions);
  const [forms, setForms] = useState<CounselingAssessmentForm[]>([]);
  const [assignments, setAssignments] = useState<CounselingAssessmentAssignment[]>([]);
  const [students, setStudents] = useState<CounselingAssessmentStudent[]>([]);
  const [counselors, setCounselors] = useState<CounselingAssessmentCounselor[]>([]);
  const [report, setReport] = useState<CounselingAssessmentReport | null>(null);
  const [reportFormId, setReportFormId] = useState("");
  const [selectedFormId, setSelectedFormId] = useState("");
  const [selectedStudentId, setSelectedStudentId] = useState("");
  const [dueOn, setDueOn] = useState("");
  const [questions, setQuestions] = useState<CounselingAssessmentQuestion[]>([blankQuestion(1)]);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [consent, setConsent] = useState(false);
  const [formDraft, setFormDraft] = useState({ code: "", title: "", assessmentType: "interest_talent", description: "" });
  const outcomeChoices = OUTCOME_OPTIONS[formDraft.assessmentType] || [];
  const [formCounselors, setFormCounselors] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [expandedAssignmentId, setExpandedAssignmentId] = useState("");
  const requestIds = useRef(new Map<string, string>());

  const refresh = useCallback(async () => {
    setError("");
    try {
      const [formsResult, assignmentResult, studentsResult, counselorsResult] = await Promise.all([
        canReadResults ? listCounselingAssessmentForms() : Promise.resolve({ forms: [] }),
        canReadResults || canComplete ? listCounselingAssessmentAssignments() : Promise.resolve({ assignments: [] }),
        canAssign ? listCounselingAssessmentStudents() : Promise.resolve({ students: [] }),
        canManage ? listCounselingAssessmentCounselors() : Promise.resolve({ counselors: [] }),
      ]);
      setForms(formsResult.forms);
      setAssignments(assignmentResult.assignments);
      setStudents(studentsResult.students);
      setCounselors(counselorsResult.counselors);
      setSelectedFormId((current) => formsResult.forms.some((form) => form.id === current) ? current : formsResult.forms.find((form) => form.status === "published")?.id || "");
      setSelectedStudentId((current) => studentsResult.students.some((student) => student.id === current) ? current : studentsResult.students[0]?.id || "");
    } catch (cause) {
      setError(toERPUserMessage(cause, "Data asesmen belum dapat dimuat."));
    } finally { setLoading(false); }
  }, [canAssign, canComplete, canManage, canReadResults]);

  useEffect(() => { void refresh(); }, [refresh]);

  const updateQuestion = (index: number, next: CounselingAssessmentQuestion) => setQuestions((current) => current.map((question, itemIndex) => itemIndex === index ? next : question));
  const addQuestion = () => setQuestions((current) => [...current, blankQuestion(current.length + 1)]);
  const removeQuestion = (index: number) => setQuestions((current) => current.filter((_, itemIndex) => itemIndex !== index));
  const toggleCounselor = (userId: string) => setFormCounselors((current) => current.includes(userId) ? current.filter((id) => id !== userId) : [...current, userId]);
  const nextRequestId = (key: string) => {
    if (!requestIds.current.has(key)) requestIds.current.set(key, crypto.randomUUID());
    return requestIds.current.get(key)!;
  };

  const createForm = async (event: React.FormEvent) => {
    event.preventDefault(); setBusy(true); setError(""); setNotice("");
    try {
      await createCounselingAssessmentForm({ ...formDraft, questions, counselorUserIds: formCounselors, clientRequestId: nextRequestId("form") });
      requestIds.current.delete("form"); setFormDraft({ code: "", title: "", assessmentType: "interest_talent", description: "" });
      setQuestions([blankQuestion(1)]); setFormCounselors([]); setNotice("Formulir berhasil disimpan sebagai draf."); await refresh();
    } catch (cause) { setError(toERPUserMessage(cause, "Formulir asesmen belum dapat disimpan.")); }
    finally { setBusy(false); }
  };

  const applyTemplate = (templateId: string) => {
    const template = createCounselingAssessmentTemplate(templateId);
    if (!template) return;
    setFormDraft({ code: "", title: template.title, assessmentType: template.assessmentType, description: template.description });
    setQuestions(template.questions);
    setFormCounselors([]);
    setError("");
    setNotice(template.assessmentType === "interest_talent"
      ? "Template PMB untuk santri aktif dimuat. Sebelum diterbitkan, ganti slot universitas dan program studi dengan pilihan nyata yang relevan untuk angkatan ini. Isi kode formulir dan pilih konselor sebelum menyimpan."
      : "Template LAISSEG dimuat. Gunakan untuk evaluasi terstruktur setelah layanan; hindari meminta uraian kasus rahasia. Isi kode formulir dan pilih konselor sebelum menyimpan.");
  };

  const changeFormStatus = async (form: CounselingAssessmentForm, action: "publish" | "close") => {
    if (action === "publish" && hasUnconfiguredPmbChoices(form.questions)) {
      setError("Sesuaikan semua pilihan universitas dan program studi sebelum menerbitkan formulir PMB."); setNotice(""); return;
    }
    setBusy(true); setError(""); setNotice("");
    try { await publishCounselingAssessmentForm(form.id, action); setNotice(action === "publish" ? "Formulir diterbitkan." : "Formulir ditutup."); await refresh(); }
    catch (cause) { setError(toERPUserMessage(cause, "Status formulir belum dapat diubah.")); }
    finally { setBusy(false); }
  };

  const assign = async (event: React.FormEvent) => {
    event.preventDefault(); setBusy(true); setError(""); setNotice("");
    try {
      await assignCounselingAssessment({ formId: selectedFormId, studentId: selectedStudentId, dueOn: dueOn || null, clientRequestId: nextRequestId(`assign:${selectedFormId}:${selectedStudentId}`) });
      requestIds.current.delete(`assign:${selectedFormId}:${selectedStudentId}`); setNotice("Asesmen ditugaskan kepada santri."); await refresh();
    } catch (cause) { setError(toERPUserMessage(cause, "Asesmen belum dapat ditugaskan.")); }
    finally { setBusy(false); }
  };

  const submitAnswers = async (assignment: CounselingAssessmentAssignment) => {
    setBusy(true); setError(""); setNotice("");
    try {
      await submitCounselingAssessment(assignment.id, { answers, studentConsent: true, clientRequestId: nextRequestId(`submit:${assignment.id}`) });
      requestIds.current.delete(`submit:${assignment.id}`); setAnswers({}); setConsent(false); setExpandedAssignmentId("");
      setNotice("Jawaban asesmen berhasil dikirim. Isian tidak dapat diubah setelah dikirim."); await refresh();
    } catch (cause) { setError(toERPUserMessage(cause, "Jawaban asesmen belum dapat dikirim.")); }
    finally { setBusy(false); }
  };

  const loadReport = async (formId: string) => {
    setReportFormId(formId); setReport(null); setError("");
    try { setReport(await getCounselingAssessmentReport(formId)); }
    catch (cause) { setError(toERPUserMessage(cause, "Rekap asesmen belum dapat dimuat.")); }
  };

  const openAssignments = useMemo(() => assignments.filter((assignment) => assignment.status === "assigned"), [assignments]);
  if (loading) return <ERPLoadingState label="Memuat asesmen" />;
  if (error && !forms.length && !assignments.length && !students.length) return <ERPErrorState title="Asesmen belum dapat dibuka" description={error} />;

  return <div className="space-y-5">
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <div className="flex items-center gap-2"><ClipboardList className="h-5 w-5 text-emerald-700 dark:text-emerald-300" /><h2 className="text-xl font-semibold text-slate-900 dark:text-white">Penelusuran Minat dan Bakat (PMB)</h2></div>
        <p className="mt-1 max-w-3xl text-sm text-slate-600 dark:text-slate-300">Angket digital untuk pemetaan minat, bakat, dan kebutuhan belajar. PMB ini berbeda dari PPDB (penerimaan peserta didik baru). Jawaban tidak menyediakan kolom teks bebas; hasil petugas ditampilkan sebagai rekap kelompok.</p>
      </div>
      <button type="button" className={SECONDARY} disabled={busy} onClick={() => { setLoading(true); void refresh(); }}><RefreshCw className="h-4 w-4" />Muat ulang</button>
    </header>
    {error && <ERPNotice tone="error">{error}</ERPNotice>}
    {notice && <ERPNotice tone="success">{notice}</ERPNotice>}

    {canManage && <section className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-3"><h3 className="font-semibold text-slate-900 dark:text-white">Buat angket</h3>
        {ASSESSMENT_TEMPLATES.map((template) => <button key={template.id} type="button" className={SECONDARY} disabled={busy} onClick={() => applyTemplate(template.id)}>Gunakan template: {template.label}</button>)}
      </div>
      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">PMB ditujukan kepada santri aktif; alumni tetap dikelola melalui tracer study. Formulir baru tersimpan sebagai draf. Sesuaikan daftar universitas dan program studi, lalu pilih konselor sebelum menerbitkan.</p>
      <form className="mt-4 space-y-4" onSubmit={(event) => void createForm(event)}>
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          <label className="space-y-1 text-xs font-semibold">Kode formulir<input required className={FIELD} maxLength={40} value={formDraft.code} onChange={(event) => setFormDraft({ ...formDraft, code: event.target.value.toUpperCase() })} placeholder="PMB-2027-01" /></label>
          <label className="space-y-1 text-xs font-semibold">Nama formulir<input required className={FIELD} minLength={3} maxLength={160} value={formDraft.title} onChange={(event) => setFormDraft({ ...formDraft, title: event.target.value })} placeholder="Penelusuran Minat dan Bakat" /></label>
          <label className="space-y-1 text-xs font-semibold">Jenis<select className={FIELD} value={formDraft.assessmentType} onChange={(event) => setFormDraft({ ...formDraft, assessmentType: event.target.value })}>{Object.entries(TYPE_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
          <label className="space-y-1 text-xs font-semibold">Keterangan<input className={FIELD} maxLength={1200} value={formDraft.description} onChange={(event) => setFormDraft({ ...formDraft, description: event.target.value })} placeholder="Tujuan dan petunjuk pengisian" /></label>
        </div>
        <div className="space-y-3">
          {questions.map((question, index) => <QuestionEditor key={question.id} question={question} index={index}
            onChange={(next) => updateQuestion(index, next)} onRemove={() => removeQuestion(index)} canRemove={questions.length > 1} outcomeChoices={outcomeChoices} />)}
          {questions.length < 80 && <button type="button" className={SECONDARY} onClick={addQuestion}><Plus className="h-4 w-4" />Tambah pertanyaan</button>}
        </div>
        <fieldset className="rounded-xl border border-slate-200 p-3 dark:border-white/10">
          <legend className="px-1 text-xs font-semibold">Konselor yang ditugaskan</legend>
          {counselors.length ? <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{counselors.map((counselor) => <label key={counselor.userId} className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-white/10">
            <input type="checkbox" checked={formCounselors.includes(counselor.userId)} onChange={() => toggleCounselor(counselor.userId)} />{counselor.name}
          </label>)}</div> : <p className="text-sm text-slate-500">Belum ada akun Ustadz dengan izin asesmen yang sesuai.</p>}
        </fieldset>
        <button className={BUTTON} disabled={busy || counselors.length === 0 || formCounselors.length === 0 || questions.some((question) => !question.prompt.trim() || question.options.some((option) => !option.label.trim()))}>
          <Check className="h-4 w-4" />{busy ? "Menyimpan…" : "Simpan draf"}
        </button>
      </form>
    </section>}

    {canReadResults && <section className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-slate-900">
      <h3 className="font-semibold text-slate-900 dark:text-white">Formulir asesmen</h3>
      {forms.length ? <div className="mt-3 space-y-2">{forms.map((form) => <article key={form.id} className="flex flex-col gap-3 rounded-xl border border-slate-200 p-3 dark:border-white/10 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><h4 className="font-semibold text-slate-900 dark:text-white">{form.title}</h4><span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs dark:bg-white/10">{form.status === "draft" ? "Draf" : form.status === "published" ? "Diterbitkan" : "Ditutup"}</span></div>
          <p className="mt-1 text-xs text-slate-500">{TYPE_LABEL[form.assessmentType] || "Asesmen"} · {form.code} · {form.questions.length} pertanyaan · {form.submittedCount}/{form.assignmentCount} terkirim</p></div>
        <div className="flex flex-wrap gap-2">
          {canManage && form.status === "draft" && <button type="button" className={BUTTON} disabled={busy} onClick={() => void changeFormStatus(form, "publish")}>Terbitkan</button>}
          {canManage && form.status === "published" && <button type="button" className={SECONDARY} disabled={busy} onClick={() => void changeFormStatus(form, "close")}>Tutup pengisian</button>}
          {canReadResults && form.status !== "draft" && <button type="button" className={SECONDARY} onClick={() => void loadReport(form.id)}>Lihat rekap</button>}
        </div>
      </article>)}</div> : <p className="mt-3 text-sm text-slate-500">Belum ada formulir asesmen.</p>}
    </section>}

    {report && reportFormId && <section className="rounded-2xl border border-emerald-300/60 bg-white p-4 dark:border-emerald-400/20 dark:bg-slate-900" aria-live="polite">
      <div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="font-semibold text-slate-900 dark:text-white">Rekap kelompok</h3><p className="mt-1 text-xs text-slate-500">Identitas dan jawaban per santri tidak dikirim ke tampilan ini.</p></div>
        <button type="button" className={SECONDARY} onClick={() => { setReport(null); setReportFormId(""); }}>Tutup rekap</button></div>
      {report.suppressed ? <p className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-400/10 dark:text-amber-100">Rekap belum ditampilkan. Diperlukan sedikitnya {report.minimumCohort} respons agar kelompok kecil tidak mudah dikenali. Saat ini ada {report.responseCount} respons.</p>
        : <div className="mt-4 space-y-4"><p className="text-sm text-slate-600 dark:text-slate-300">Jumlah respons: {report.responseCount}</p>
          {report.domains.length > 0 && <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{report.domains.map((item) => <div key={item.domain} className="rounded-xl border border-slate-200 p-3 dark:border-white/10"><p className="text-xs font-semibold text-slate-500">{DOMAIN_LABEL[item.domain] || item.domain}</p><p className="mt-1 text-xl font-bold text-slate-900 dark:text-white">{item.averageScore}</p><p className="text-xs text-slate-500">rata-rata skor · {item.answerCount} jawaban</p>{item.mappingSuppressed ? <p className="mt-2 text-xs text-amber-700 dark:text-amber-300">Pemetaan kategori disamarkan untuk melindungi kelompok kecil.</p> : item.mappedOutcomes.length > 0 && <ul className="mt-2 space-y-1 text-xs">{item.mappedOutcomes.map((outcome) => <li key={outcome.code} className="flex justify-between gap-2"><span>{outcome.label}</span><span>{outcome.count} · {outcome.percent}%</span></li>)}</ul>}</div>)}</div>}
          {report.groupMappings.length > 0 && <div><h4 className="text-sm font-semibold">Pemetaan hasil per kelas, angkatan, jenjang, dan asrama</h4><p className="mt-1 text-xs text-slate-500">Hasil kelompok hanya ditampilkan jika sedikitnya {report.minimumCohort} respons memenuhi ambang privasi.</p><div className="mt-2 grid gap-3 lg:grid-cols-2">{report.groupMappings.map((group, index) => <article key={`${group.dimension}:${group.label}:${index}`} className="rounded-xl border border-slate-200 p-3 dark:border-white/10"><div className="flex flex-wrap items-center justify-between gap-2"><h5 className="font-semibold">{group.dimension === "class" ? "Kelas" : group.dimension === "cohort" ? "Angkatan" : group.dimension === "grade" ? "Jenjang" : "Asrama"} · {group.label}</h5><span className="text-xs text-slate-500">{group.responseCount} respons</span></div><div className="mt-3 grid gap-2 sm:grid-cols-2">{group.domains.map((item) => <div key={item.domain} className="rounded-lg bg-slate-50 p-2.5 dark:bg-white/5"><p className="text-xs font-semibold">{DOMAIN_LABEL[item.domain] || item.domain}</p><p className="mt-1 text-sm font-bold">Rerata {item.averageScore} · {item.answerCount} jawaban</p>{item.mappingSuppressed ? <p className="mt-1 text-xs text-amber-700 dark:text-amber-300">Sebaran kategori disamarkan untuk menjaga privasi.</p> : item.mappedOutcomes.length ? <ul className="mt-2 space-y-1 text-xs">{item.mappedOutcomes.map((outcome) => <li key={outcome.code} className="flex justify-between gap-2"><span>{outcome.label}</span><span>{outcome.count} · {outcome.percent}%</span></li>)}</ul> : <p className="mt-1 text-xs text-slate-500">Formulir belum memiliki kode pemetaan hasil pada bidang ini.</p>}</div>)}</div></article>)}</div></div>}
          <div className="grid gap-3 xl:grid-cols-2">{report.questions.map((question) => <article key={question.id} className="rounded-xl border border-slate-200 p-3 dark:border-white/10"><h4 className="text-sm font-semibold">{question.prompt}</h4><p className="mt-1 text-xs text-slate-500">Bidang {DOMAIN_LABEL[question.domain] || question.domain}</p>{question.suppressed ? <p className="mt-3 rounded-lg bg-amber-50 p-3 text-xs text-amber-900 dark:bg-amber-400/10 dark:text-amber-100">Distribusi jawaban disamarkan untuk melindungi kelompok kecil.</p> : <div className="mt-3 space-y-2">{question.options.map((option) => <div key={option.id}><div className="flex justify-between gap-2 text-xs"><span>{option.label}</span><span>{option.count} · {option.percent}%</span></div><div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-white/10"><div className="h-full rounded-full bg-emerald-600" style={{ width: `${option.percent || 0}%` }} /></div></div>)}</div>}</article>)}</div>
          {report.groups.length > 0 && <div><h4 className="text-sm font-semibold">Cakupan kelompok yang memenuhi ambang privasi</h4><div className="mt-2 flex flex-wrap gap-2">{report.groups.map((group) => <span key={group.dimension} className="rounded-full bg-slate-100 px-3 py-1 text-xs dark:bg-white/10">{group.dimension === "class" ? "Kelas" : group.dimension === "cohort" ? "Angkatan" : group.dimension === "grade" ? "Jenjang" : "Asrama"} · {group.groupCount} kelompok · {group.responseCount} respons</span>)}</div></div>}
        </div>}
    </section>}

    {canAssign && <section className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-slate-900">
      <h3 className="font-semibold text-slate-900 dark:text-white">Tugaskan asesmen</h3>
      <form onSubmit={(event) => void assign(event)} className="mt-3 grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_190px_auto] md:items-end">
        <label className="space-y-1 text-xs font-semibold">Formulir<select required className={FIELD} value={selectedFormId} onChange={(event) => setSelectedFormId(event.target.value)}><option value="">Pilih formulir terbit</option>{forms.filter((form) => form.status === "published").map((form) => <option key={form.id} value={form.id}>{form.title}</option>)}</select></label>
        <label className="space-y-1 text-xs font-semibold">Santri<select required className={FIELD} value={selectedStudentId} onChange={(event) => setSelectedStudentId(event.target.value)}><option value="">Pilih santri</option>{students.map((student) => <option key={student.id} value={student.id}>{student.name}{student.grade ? ` · ${student.grade}` : ""}</option>)}</select></label>
        <label className="space-y-1 text-xs font-semibold">Batas pengisian<input className={FIELD} type="date" value={dueOn} onChange={(event) => setDueOn(event.target.value)} /></label>
        <button className={BUTTON} disabled={busy || !selectedFormId || !selectedStudentId}><Send className="h-4 w-4" />Tugaskan</button>
      </form>
      {students.length === 0 && <p className="mt-2 text-xs text-slate-500">Tidak ada santri pada cakupan izin akun ini.</p>}
    </section>}

    <section className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-slate-900">
      <div className="flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-emerald-700 dark:text-emerald-300" /><h3 className="font-semibold text-slate-900 dark:text-white">{canComplete ? "Asesmen saya" : "Penugasan asesmen"}</h3></div>
      {assignments.length ? <div className="mt-3 space-y-3">{assignments.map((assignment) => <article key={assignment.id} className="rounded-xl border border-slate-200 p-3 dark:border-white/10">
        <div className="flex flex-wrap items-start justify-between gap-3"><div><h4 className="font-semibold text-slate-900 dark:text-white">{assignment.formTitle}</h4><p className="mt-1 text-xs text-slate-500">{TYPE_LABEL[assignment.assessmentType] || "Asesmen"} · {canComplete ? `Batas ${dateLabel(assignment.dueOn)}` : `${assignment.studentName || "Santri"} · ${assignment.studentGrade || ""}`} · {assignment.status === "submitted" ? "Terkirim" : "Menunggu pengisian"}</p></div>
          {canComplete && assignment.status === "assigned" && <button type="button" className={BUTTON} onClick={() => { setExpandedAssignmentId(expandedAssignmentId === assignment.id ? "" : assignment.id); setAnswers({}); setConsent(false); }}>{expandedAssignmentId === assignment.id ? "Tutup" : "Isi asesmen"}</button>}
        </div>
        {canComplete && expandedAssignmentId === assignment.id && assignment.status === "assigned" && <div className="mt-4 space-y-4 border-t border-slate-200 pt-4 dark:border-white/10">
          <p className="text-sm text-slate-600 dark:text-slate-300">Baca pertanyaan dan pilih satu jawaban pada tiap pertanyaan. Pengiriman akan menyimpan jawaban secara terenkripsi dan tidak dapat diubah melalui portal.</p>
          {assignment.questions.map((question) => <fieldset key={question.id} className="rounded-xl border border-slate-200 p-3 dark:border-white/10"><legend className="px-1 text-sm font-semibold">{question.prompt}</legend><div className="mt-2 grid gap-2 sm:grid-cols-2">{question.options.map((option) => <label key={option.id} className="flex items-start gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-white/10"><input type="radio" name={`${assignment.id}:${question.id}`} checked={answers[question.id] === option.id} onChange={() => setAnswers((current) => ({ ...current, [question.id]: option.id }))} />{option.label}</label>)}</div></fieldset>)}
          <label className="flex items-start gap-2 rounded-xl bg-slate-50 p-3 text-xs leading-5 dark:bg-white/5"><input type="checkbox" className="mt-1" checked={consent} onChange={(event) => setConsent(event.target.checked)} />Saya telah membaca tujuan asesmen ini dan setuju mengirim jawaban untuk pemetaan serta pendampingan pendidikan oleh petugas yang ditugaskan.</label>
          <button type="button" className={BUTTON} disabled={busy || !consent || assignment.questions.some((question) => !answers[question.id])} onClick={() => void submitAnswers(assignment)}>{busy ? "Mengirim…" : "Kirim jawaban"}</button>
        </div>}
      </article>)}</div> : <p className="mt-3 text-sm text-slate-500">Belum ada penugasan asesmen.</p>}
    </section>
  </div>;
}
