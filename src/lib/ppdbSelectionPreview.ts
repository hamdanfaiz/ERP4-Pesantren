import type { ExportTable } from "../utils/accountingReportExport";

export type SelectionWeights = { exam: number; interview: number; religious: number };
export type SelectionPolicy = { weights: SelectionWeights; quota: number };
export type SelectionCursor = { createdAt: string; id: string };
export type SelectionReportRow = { registrationId: string; name: string; score: number | null; rank: number | null;
  group: "within" | "reserve" | "incomplete" | "review" };

export function ppdbSelectionReport(rows: SelectionReportRow[], policy: SelectionPolicy, grade: string, track: string): ExportTable {
  if (!validSelectionPolicy(policy) || !grade.trim() || !Array.isArray(rows) || rows.length > 5000) {
    throw new Error("Pratinjau seleksi belum dapat diekspor.");
  }
  const labels = { within: "Dalam batas kuota", reserve: "Di luar batas kuota", incomplete: "Nilai belum lengkap", review: "Perlu ditinjau pada batas kuota" };
  return {
    title: "Pratinjau Peringkat Seleksi PPDB", subtitle: grade + " · " + (track || "Seluruh jenjang"),
    notes: `Kuota ${policy.quota} · Bobot ujian ${policy.weights.exam}%, wawancara ${policy.weights.interview}%, keagamaan ${policy.weights.religious}%. Pratinjau belum menetapkan keputusan penerimaan.`,
    headers: ["Peringkat", "Nomor pendaftaran", "Nama", "Nilai", "Pratinjau"],
    rows: rows.map(row => {
      if (!row || typeof row.registrationId !== "string" || typeof row.name !== "string" || !Object.prototype.hasOwnProperty.call(labels, row.group)
        || (row.score !== null && (!Number.isFinite(row.score) || row.score < 0 || row.score > 100))
        || (row.rank !== null && (!Number.isSafeInteger(row.rank) || row.rank < 1))) throw new Error("Peringkat seleksi tidak valid.");
      return [{ text: row.rank === null ? "—" : String(row.rank), numeric: row.rank !== null },
        { text: row.registrationId }, { text: row.name }, { text: row.score === null ? "—" : String(row.score), numeric: row.score !== null },
        { text: labels[row.group] }];
    }),
  };
}
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function selectionCandidateQuery(tenantId: string, gradeId: string, cursor: SelectionCursor | null, trackId?: string) {
  if (!uuid.test(tenantId) || !uuid.test(gradeId) || (trackId && !uuid.test(trackId)) || (cursor && (!uuid.test(cursor.id)
    || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/.test(cursor.createdAt)))) {
    throw new Error("Referensi halaman seleksi tidak valid.");
  }
  const query = new URLSearchParams({
    select: "id,registration_id,name,grade_level_reference_id,stage,workflow_data,created_at",
    tenant_id: "eq." + tenantId, grade_level_reference_id: "eq." + gradeId,
    stage: "neq.Rejected", order: "created_at.desc,id.desc", limit: "251",
  });
  if (trackId) query.set("selection_track_id", "eq." + trackId);
  if (cursor) query.set("or", "(created_at.lt." + cursor.createdAt
    + ",and(created_at.eq." + cursor.createdAt + ",id.lt." + cursor.id + "))");
  return query.toString();
}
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
  const scoreCounts = new Map<number, number>();
  for (const row of scored) {
    if (row.score !== null) scoreCounts.set(row.score, (scoreCounts.get(row.score) ?? 0) + 1);
  }
  let rank = 0, previous: number | null = null;
  return scored.map((row, index) => {
    if (row.score === null) return { ...row, rank: null, group: "incomplete" as const };
    if (row.score !== previous) rank = index + 1;
    previous = row.score;
    const crossesQuota = rank <= policy.quota && rank + (scoreCounts.get(row.score) ?? 1) - 1 > policy.quota;
    return { ...row, rank, group: crossesQuota ? "review" as const : rank <= policy.quota ? "within" as const : "reserve" as const };
  });
}
