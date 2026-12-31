import React, { useRef, useState } from "react";
import { toERPUserMessage } from "../utils/userMessages";
import { DEFAULT_EXAM_GRADES, DEFAULT_EXAM_WEIGHTS, EXAM_COMPONENTS, validExamRubric, type ExamGrades, type ExamRubric, type ExamScores, type ExamType } from "../lib/tahfidzExamRubric";

const field = "mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 text-sm dark:border-white/10 dark:bg-slate-950";
export function TahfidzExamRubrics({ rubrics, onSave }: {
  rubrics: ExamRubric[]; onSave: (rubric: { examType: ExamType; weights: ExamScores; grades: ExamGrades; clientRequestId: string }) => Promise<void>;
}) {
  const [type, setType] = useState<ExamType>("munaqasyah");
  const initialWeights = rubrics.find((r) => r.exam_type === "munaqasyah")?.weights || DEFAULT_EXAM_WEIGHTS;
  const initialGrades = rubrics.find((r) => r.exam_type === "munaqasyah")?.grades || DEFAULT_EXAM_GRADES;
  const [weights, setWeights] = useState<Record<keyof ExamScores, string>>({ tajwid: String(initialWeights.tajwid), makhraj: String(initialWeights.makhraj), kelancaran: String(initialWeights.kelancaran) });
  const [grades, setGrades] = useState<Record<keyof ExamGrades, string>>({ mumtaz: String(initialGrades.mumtaz), jayyid_jiddan: String(initialGrades.jayyid_jiddan), jayyid: String(initialGrades.jayyid), maqbul: String(initialGrades.maqbul) });
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const pending = useRef<{ signature: string; id: string } | null>(null);
  const load = (next: ExamType) => {
    setType(next); setMessage("");
    const existing = rubrics.find((r) => r.exam_type === next);
    const w = existing?.weights || DEFAULT_EXAM_WEIGHTS, g = existing?.grades || DEFAULT_EXAM_GRADES;
    setWeights({ tajwid: String(w.tajwid), makhraj: String(w.makhraj), kelancaran: String(w.kelancaran) });
    setGrades({ mumtaz: String(g.mumtaz), jayyid_jiddan: String(g.jayyid_jiddan), jayyid: String(g.jayyid), maqbul: String(g.maqbul) });
  };
  const submit = async (event: React.FormEvent) => {
    event.preventDefault(); setMessage("");
    const w = Object.fromEntries(Object.entries(weights).map(([k,v]) => [k, Number(v)])) as ExamScores;
    const g = Object.fromEntries(Object.entries(grades).map(([k,v]) => [k, Number(v)])) as ExamGrades;
    if ([...Object.values(weights), ...Object.values(grades)].some((v) => !v.trim()) || !validExamRubric(w, g)) {
      setMessage("Bobot harus berjumlah 100% dan batas predikat harus menurun."); return;
    }
    const signature = JSON.stringify({ type, w, g });
    if (pending.current?.signature !== signature) pending.current = { signature, id: crypto.randomUUID() };
    setBusy(true);
    try {
      await onSave({ examType: type, weights: w, grades: g, clientRequestId: pending.current.id });
      pending.current = null; setMessage("Versi rubrik berhasil disimpan.");
    } catch (error) { setMessage(toERPUserMessage(error, "Rubrik belum dapat disimpan.")); }
    finally { setBusy(false); }
  };
  return <details className="rounded-xl border border-slate-200 p-4 dark:border-white/10">
    <summary className="cursor-pointer font-semibold">Pengaturan bobot dan predikat ujian</summary>
    <form onSubmit={(event) => void submit(event)} className="mt-4 grid gap-3 sm:grid-cols-2">
      <label className="text-sm">Jenis ujian<select value={type} onChange={(event) => load(event.target.value as ExamType)} className={field}>
        <option value="munaqasyah">Munaqasyah</option><option value="tasmi">Tasmi'</option></select></label>
      <p className="self-end text-sm text-slate-500">Versi aktif {rubrics.find((r) => r.exam_type === type)?.version || "belum diatur"}.</p>
      {(Object.keys(EXAM_COMPONENTS) as Array<keyof ExamScores>).map((key) => <label key={key} className="text-sm">Bobot {EXAM_COMPONENTS[key]} (%)<input required type="number" min="0" max="100" step="0.01" value={weights[key]} onChange={(event) => setWeights({ ...weights, [key]: event.target.value })} className={field} /></label>)}
      {([["mumtaz","Mumtaz"],["jayyid_jiddan","Jayyid Jiddan"],["jayyid","Jayyid"],["maqbul","Maqbul"]] as const).map(([key,label]) => <label key={key} className="text-sm">Nilai minimum {label}<input required type="number" min="0" max="100" step="0.01" value={grades[key]} onChange={(event) => setGrades({ ...grades, [key]: event.target.value })} className={field} /></label>)}
      <button disabled={busy} className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{busy ? "Menyimpan…" : "Simpan versi rubrik"}</button>
      {message && <p role="status" className="text-sm">{message}</p>}
    </form>
  </details>;
}
