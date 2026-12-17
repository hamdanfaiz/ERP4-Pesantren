export const PPDB_STAGES = ["Registered", "Document Review", "Entry Exam", "Interview", "Accepted", "Rejected"] as const;
export type PpdbStage = typeof PPDB_STAGES[number];
export const PPDB_BULK_STAGE_LIMIT = 100;

type CandidateStage = { id: string; stage: PpdbStage };
export type PpdbBulkStageResult = { id: string; outcome: "saved" | "unchanged" | "unconfirmed" };

export function groupPpdbCandidatesByStage<T extends { stage: PpdbStage }>(candidates: readonly T[]): Record<PpdbStage, T[]> {
  const groups: Record<PpdbStage, T[]> = {
    Registered: [], "Document Review": [], "Entry Exam": [], Interview: [], Accepted: [], Rejected: [],
  };
  for (const candidate of candidates) {
    if (PPDB_STAGES.includes(candidate.stage)) groups[candidate.stage].push(candidate);
  }
  return groups;
}

// Each write uses the existing guarded, tenant-scoped candidate endpoint.
// A rejected or interrupted request may have reached the server, so never retry it automatically.
export async function applyPpdbBulkStage(
  candidates: readonly CandidateStage[],
  stage: PpdbStage,
  save: (id: string, stage: PpdbStage) => Promise<unknown>,
): Promise<PpdbBulkStageResult[]> {
  if (!PPDB_STAGES.includes(stage)) throw new Error("Tahap PPDB tidak valid.");
  const unique = new Map<string, CandidateStage>();
  for (const candidate of candidates) {
    if (!candidate.id || !PPDB_STAGES.includes(candidate.stage)) throw new Error("Calon santri tidak valid.");
    if (!unique.has(candidate.id)) unique.set(candidate.id, candidate);
  }
  if (unique.size > PPDB_BULK_STAGE_LIMIT) throw new Error(`Pilih maksimal ${PPDB_BULK_STAGE_LIMIT} calon santri.`);
  const items = [...unique.values()];
  const results: PpdbBulkStageResult[] = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const index = next++;
      const candidate = items[index];
      if (candidate.stage === stage) {
        results[index] = { id: candidate.id, outcome: "unchanged" };
        continue;
      }
      try {
        await save(candidate.id, stage);
        results[index] = { id: candidate.id, outcome: "saved" };
      } catch {
        results[index] = { id: candidate.id, outcome: "unconfirmed" };
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(4, items.length) }, worker));
  return results;
}
