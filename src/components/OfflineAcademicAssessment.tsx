import React, { useEffect, useState } from "react";
import type { AuthUser } from "../contexts/AuthContext";
import { canQueueAssessment, loadOfflineAssessment, type OfflineAssessment } from "../lib/offlineAcademicAssessment";
import { enqueueOffline, offlineDeviceEnabled } from "../lib/offlineOutbox";
import { calculateDiniyahScore } from "../lib/diniyahScoring";

export function OfflineAcademicAssessment({ user }: { user: AuthUser }) {
  const [ref, setRef] = useState<OfflineAssessment | null>(null);
  const [form, setForm] = useState({ student: "", teacher: "", subject: "", type: "", category: "Formative",
    rule: "", score: "", knowledge: "", practice: "", attitude: "" });
  const [message, setMessage] = useState(""), [busy, setBusy] = useState(false);
  const scope = { tenantId: user.tenantId, actorId: user.uid };
  useEffect(() => {
    let active = true, timer: number | undefined;
    void loadOfflineAssessment(user).catch(() => null).then(value => {
      if (!active) return;
      setRef(value);
      if (value) timer = window.setTimeout(() => setRef(null), Math.max(0, value.savedAt + 14400000 - Date.now()));
    });
    return () => { active = false; window.clearTimeout(timer); };
  }, [user]);
  if (!ref || !canQueueAssessment(user) || !offlineDeviceEnabled(scope)) return null;
  const student = ref.students.find(s => s.id === form.student);
  const inUnit = (item: { organizationUnitId: string | null }) =>
    !ref.unitsEnabled || !item.organizationUnitId || item.organizationUnitId === student?.organizationUnitId;
  const rule = ref.rules.find(r => r.id === form.rule && r.subjectId === form.subject);
  const change = (key: keyof typeof form, value: string) => setForm(old => ({ ...old, [key]: value }));
  const field = "mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 dark:border-white/20 dark:bg-slate-900";
  const select = (key: "student" | "teacher" | "subject" | "type", label: string, options: { id: string; name: string }[]) =>
    <label className="block text-sm">{label}<select required className={field} value={form[key]} onChange={e => {
      const value = e.target.value;
      setForm(old => ({ ...old, [key]: value, ...(key === "student" ? { teacher: "", subject: "", type: "", rule: "" } : {}),
        ...(key === "subject" ? { rule: "" } : {}) }));
    }}><option value="">Pilih {label.toLowerCase()}</option>{options.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}</select></label>;
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!ref || !student || busy || !canQueueAssessment(user) || !offlineDeviceEnabled(scope)
      || Date.now() - ref.savedAt >= 14400000) return;
    setBusy(true); setMessage("");
    try {
      if (rule) calculateDiniyahScore(rule.weights, { knowledge: Number(form.knowledge), practice: Number(form.practice), attitude: Number(form.attitude) });
      const id = crypto.randomUUID();
      await enqueueOffline(scope, id, "academic-assessment", {
        clientRequestId: id,
        studentId: student.id, teacherUserId: user.role === "Ustadz" ? user.uid : form.teacher,
        subjectReferenceId: form.subject, assessmentTypeReferenceId: form.type, category: form.category,
        score: form.score, expectedClassName: student.className, expectedUnitId: student.organizationUnitId || "",
        expectedThreshold: ref.threshold, ...(rule ? { diniyahRuleId: rule.id, diniyahScores: {
          knowledge: Number(form.knowledge), practice: Number(form.practice), attitude: Number(form.attitude),
        } } : {}),
      });
      setMessage("Penilaian masuk antrean lokal dan akan dikirim saat koneksi tersedia.");
      setForm(old => ({ ...old, score: "", knowledge: "", practice: "", attitude: "" }));
    } catch { setMessage("Penilaian belum dapat disimpan ke antrean lokal."); }
    finally { setBusy(false); }
  }
  return <section className="space-y-3 rounded-xl border border-slate-300 p-4 dark:border-white/15">
    <h2 className="text-lg font-semibold">Input penilaian offline</h2>
    <p className="text-sm text-slate-500">Referensi {new Date(ref.savedAt).toLocaleString("id-ID")}. {ref.partial && "Sebagian daftar tersedia."}</p>
    <form className="space-y-3" onSubmit={e => void submit(e)}>
      {select("student", "Santri", ref.students)}
      {user.role !== "Ustadz" && select("teacher", "Pengajar", ref.teachers.filter(inUnit))}
      {select("subject", "Mata pelajaran", ref.subjects.filter(inUnit))}
      {select("type", "Jenis penilaian", ref.types.filter(inUnit))}
      <label className="block text-sm">Kategori<select className={field} value={form.category} onChange={e => change("category", e.target.value)}>
        <option value="Formative">Formatif</option><option value="Summative">Sumatif</option></select></label>
      <label className="block text-sm">Aturan penilaian<select className={field} value={form.rule} onChange={e => change("rule", e.target.value)}>
        <option value="">Nilai langsung</option>{ref.rules.filter(r => r.subjectId === form.subject
          && (!ref.unitsEnabled || !r.organizationUnitId || r.organizationUnitId === student?.organizationUnitId))
          .map(r => <option key={r.id} value={r.id}>{r.curriculumName} · versi {r.version}</option>)}</select></label>
      {rule ? (["knowledge", "practice", "attitude"] as const).map((key, i) =>
        <label key={key} className="block text-sm">{["Pengetahuan", "Praktik", "Sikap"][i]} ({rule.weights[key]}%)
          <input required type="number" min="0" max="100" step="0.01" className={field} value={form[key]} onChange={e => change(key, e.target.value)} /></label>)
        : <label className="block text-sm">Nilai (0–100)<input required type="number" min="0" max="100" step="0.01"
          className={field} value={form.score} onChange={e => change("score", e.target.value)} /></label>}
      <button disabled={busy || !student} className="rounded-lg bg-emerald-700 px-4 py-2 text-white disabled:opacity-50">Simpan ke antrean</button>
    </form>
    {message && <p role="status" className="text-sm">{message}</p>}
  </section>;
}
