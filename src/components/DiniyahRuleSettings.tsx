import React, { useState } from "react";
import { toERPUserMessage } from "../utils/userMessages";
import { calculateDiniyahScore, DINIYAH_FAMILIES, type DiniyahComponents } from "../lib/diniyahScoring";

export type DiniyahRule = { id: string; subjectId: string; curriculumId: string; subjectName: string; curriculumName: string;
  organizationUnitId: string; family: string; version: number; threshold: number; weights: DiniyahComponents };
type Reference = { id: string; name: string; organizationUnitId?: string | null };
const field = "mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-white/10 dark:bg-slate-950";

export function DiniyahRuleSettings({ subjects, curricula, rules, canManage, error, onSave }: {
  subjects: Reference[]; curricula: Reference[]; rules: DiniyahRule[]; canManage: boolean; error: string;
  onSave: (rule: { subjectId: string; curriculumId: string; family: string; threshold: number; weights: DiniyahComponents }) => Promise<void>;
}) {
  const [subjectId, setSubject] = useState("");
  const [curriculumId, setCurriculum] = useState("");
  const [family, setFamily] = useState("lainnya");
  const [threshold, setThreshold] = useState("75");
  const [weights, setWeights] = useState({ knowledge: "40", practice: "40", attitude: "20" });
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (event: React.FormEvent) => {
    event.preventDefault(); setMessage("");
    try {
      const numbers = { knowledge: Number(weights.knowledge), practice: Number(weights.practice), attitude: Number(weights.attitude) };
      if (Object.values(weights).some((value) => value === "") || threshold === "") throw new Error("Ambang dan bobot wajib diisi.");
      calculateDiniyahScore(numbers, { knowledge: 0, practice: 0, attitude: 0 });
      const limit = Number(threshold);
      if (!Number.isFinite(limit) || limit < 0 || limit > 100 || Math.abs(limit * 100 - Math.round(limit * 100)) > 0.000001) throw new Error("Ambang harus 0–100, maksimal dua desimal.");
      setBusy(true);
      await onSave({ subjectId, curriculumId, family, threshold: limit, weights: numbers });
      setMessage("Versi aturan baru berhasil disimpan.");
    } catch (problem) { setMessage(toERPUserMessage(problem, "Aturan belum dapat disimpan.")); }
    finally { setBusy(false); }
  };
  return <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-slate-900">
    <div><h2 className="font-semibold text-slate-900 dark:text-white">Penilaian Diniyah</h2>
      <p className="mt-1 text-sm text-slate-500">Atur ambang dan bobot per mata pelajaran serta kurikulum. Perubahan membuat versi baru.</p></div>
    {error && <p role="alert" className="text-sm text-rose-600">{error}</p>}
    {canManage && <form onSubmit={(event) => void submit(event)} className="grid gap-3 sm:grid-cols-2">
      <label className="text-sm">Mata pelajaran<select required value={subjectId} onChange={(event) => setSubject(event.target.value)} className={field}><option value="">Pilih mata pelajaran</option>{subjects.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      <label className="text-sm">Kurikulum / jenjang<select required value={curriculumId} onChange={(event) => setCurriculum(event.target.value)} className={field}><option value="">Pilih kurikulum</option>{curricula.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      <label className="text-sm">Kelompok pelajaran<select value={family} onChange={(event) => setFamily(event.target.value)} className={field}>{Object.entries(DINIYAH_FAMILIES).map(([key, name]) => <option key={key} value={key}>{name}</option>)}</select></label>
      <label className="text-sm">Ambang ketuntasan<input required type="number" min="0" max="100" step="0.01" value={threshold} onChange={(event) => setThreshold(event.target.value)} className={field} /></label>
      {([["knowledge", "Pengetahuan"], ["practice", "Praktik"], ["attitude", "Sikap"]] as const).map(([key, label]) =>
        <label key={key} className="text-sm">Bobot {label.toLowerCase()} (%)<input required type="number" min="0" max="100" step="0.01" value={weights[key]} onChange={(event) => setWeights({ ...weights, [key]: event.target.value })} className={field} /></label>)}
      <button type="submit" disabled={busy || !subjectId || !curriculumId} className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50 sm:col-span-2">{busy ? "Menyimpan…" : "Simpan versi aturan"}</button>
      {message && <p role="status" className="text-sm sm:col-span-2">{message}</p>}
    </form>}
    {rules.length ? <div className="divide-y divide-slate-100 dark:divide-white/10">{rules.map((rule) => <article key={rule.id} className="py-3 text-sm">
      <p className="font-semibold">{rule.subjectName} · {rule.curriculumName}</p><p className="text-slate-500">{DINIYAH_FAMILIES[rule.family as keyof typeof DINIYAH_FAMILIES] || rule.family} · versi {rule.version} · ambang {rule.threshold} · bobot {rule.weights.knowledge}/{rule.weights.practice}/{rule.weights.attitude}</p>
    </article>)}</div> : <p className="text-sm text-slate-500">Belum ada aturan Diniyah.</p>}
  </section>;
}

export function DiniyahScoreFields({ rule, scores, onChange }: {
  rule: DiniyahRule; scores: { knowledge: string; practice: string; attitude: string };
  onChange: (scores: { knowledge: string; practice: string; attitude: string }) => void;
}) {
  let result: number | null = null;
  try {
    if (Object.values(scores).every((value) => value !== "")) result = calculateDiniyahScore(rule.weights, {
      knowledge: Number(scores.knowledge), practice: Number(scores.practice), attitude: Number(scores.attitude),
    });
  } catch { /* native inputs and server validate the values */ }
  return <div className="space-y-2">
    {([["knowledge", "Pengetahuan"], ["practice", "Praktik"], ["attitude", "Sikap"]] as const).map(([key, label]) =>
      <label key={key} className="block text-sm">{label} (bobot {rule.weights[key]}%)<input required type="number" min="0" max="100" step="0.01" value={scores[key]} onChange={(event) => onChange({ ...scores, [key]: event.target.value })} className={field} /></label>)}
    <p className="text-sm text-slate-500">Nilai akhir {result === null ? "—" : result.toLocaleString("id-ID")} · ambang {rule.threshold}</p>
  </div>;
}
