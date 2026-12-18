export type SelectionWeights = { exam: number; interview: number; religious: number };
export type SelectionPolicy = { weights: SelectionWeights; quota: number };
const fields = {
  exam: ["math", "science", "english", "tpa", "quran"],
  interview: ["academicPotential", "personality", "communication"],
  religious: ["quranFluency", "tajweedMastery", "worshipPractice"],
} as const;

export function validSelectionPolicy(value: unknown): value is SelectionPolicy {
  if (!value || typeof value !== "object") return false;
  const p = value as SelectionPolicy;
  const w = p.weights;
  return Boolean(w && [w.exam, w.interview, w.religious].every(n => Number.isInteger(n) && n >= 0 && n <= 100)
    && w.exam + w.interview + w.religious === 100 && Number.isInteger(p.quota) && p.quota >= 1 && p.quota <= 5000);
}

export function selectionScore(workflow: Record<string, any>, weights: SelectionWeights): number | null {
  let total = 0;
  for (const [kind, values, minimum, maximum] of [
    ["exam", workflow.examScores, 0, 100],
    ["interview", workflow.interviewScores, 1, 5],
    ["religious", workflow.religiousScores, 0, 100],
  ] as const) {
    if (!weights[kind]) continue;
    const scores = fields[kind].map(field => values?.[field]);
    if (scores.some(n => !Number.isInteger(n) || n < minimum || n > maximum)) return null;
    const average = scores.reduce((sum: number, n: number) => sum + n, 0) / scores.length;
    total += (kind === "interview" ? average * 20 : average) * weights[kind] / 100;
  }
  return Math.round((total + Number.EPSILON) * 100) / 100;
}

export function rankSelection(rows: Array<{ id: string; registrationId: string; name: string; workflow: Record<string, any> }>,
  policy: SelectionPolicy) {
  if (!validSelectionPolicy(policy)) throw new Error("Bobot dan kuota tidak valid.");
  const scored = rows.map(({ id, registrationId, name, workflow }) => ({ id, registrationId, name, score: selectionScore(workflow, policy.weights) }));
  scored.sort((a, b) => (b.score ?? -1) - (a.score ?? -1) || a.registrationId.localeCompare(b.registrationId) || a.id.localeCompare(b.id));
  let rank = 0, previous: number | null = null;
  return scored.map((row, index) => {
    if (row.score === null) return { ...row, rank: null, group: "incomplete" as const };
    if (row.score !== previous) rank = index + 1;
    previous = row.score;
    return { ...row, rank, group: rank <= policy.quota ? "within" as const : "reserve" as const };
  });
}
