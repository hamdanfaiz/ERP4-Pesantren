export type ExamType = "munaqasyah" | "tasmi";
export type ExamScores = { tajwid: number; makhraj: number; kelancaran: number };
export type ExamGrades = { mumtaz: number; jayyid_jiddan: number; jayyid: number; maqbul: number };
export type ExamRubric = { id: string; exam_type: ExamType; version: number; weights: ExamScores; grades: ExamGrades };
export const EXAM_COMPONENTS = { tajwid: "Tajwid", makhraj: "Makhraj", kelancaran: "Kelancaran" } as const;
export const EXAM_PREDICATES = { mumtaz: "Mumtaz", jayyid_jiddan: "Jayyid Jiddan", jayyid: "Jayyid", maqbul: "Maqbul", retest: "Ujian ulang" } as const;
export const DEFAULT_EXAM_WEIGHTS: ExamScores = { tajwid: 40, makhraj: 30, kelancaran: 30 };
export const DEFAULT_EXAM_GRADES: ExamGrades = { mumtaz: 90, jayyid_jiddan: 80, jayyid: 70, maqbul: 60 };

function validNumber(value: number) {
  return Number.isFinite(value) && value >= 0 && value <= 100 && Math.abs(value * 100 - Math.round(value * 100)) < 0.000001;
}
export function validExamRubric(weights: ExamScores, grades: ExamGrades) {
  const w = Object.keys(EXAM_COMPONENTS).map((key) => weights[key as keyof ExamScores]);
  const g = ["mumtaz", "jayyid_jiddan", "jayyid", "maqbul"].map((key) => grades[key as keyof ExamGrades]);
  return w.every(validNumber) && Math.round(w.reduce((a, b) => a + b, 0) * 100) === 10000
    && g.every((n, i) => validNumber(n) && (i === 0 || n < g[i - 1]));
}
export function calculateExamResult(scores: ExamScores, rubric: Pick<ExamRubric, "weights" | "grades">) {
  if (!validExamRubric(rubric.weights, rubric.grades) || !Object.keys(EXAM_COMPONENTS).every((key) => validNumber(scores[key as keyof ExamScores]))) {
    throw new Error("Nilai atau rubrik ujian tidak valid.");
  }
  const sum = (Object.keys(EXAM_COMPONENTS) as Array<keyof ExamScores>).reduce((total, key) =>
    total + Math.round(scores[key] * 100) * Math.round(rubric.weights[key] * 100), 0);
  const score = Math.floor((sum + 5000) / 10000) / 100;
  const predicate = (["mumtaz", "jayyid_jiddan", "jayyid", "maqbul"] as const).find((key) => score >= rubric.grades[key]) || "retest";
  return { score, predicate, outcome: predicate === "retest" ? "retest" : "pass" } as const;
}
