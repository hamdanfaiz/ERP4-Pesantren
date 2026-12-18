// Stop on the first failure so the operator can inspect the remaining sources.
export async function prepareAccountingDraftBatch(
  sourceIds: string[], prepare: (sourceId: string) => Promise<void>,
): Promise<{ completed: string[]; failed?: string; error?: string }> {
  if (!sourceIds.length || sourceIds.length > 25 || new Set(sourceIds).size !== sourceIds.length)
    throw new Error("Pilih 1–25 sumber transaksi yang berbeda.");
  const completed: string[] = [];
  for (const id of sourceIds) {
    try { await prepare(id); completed.push(id); }
    catch (error) { return { completed, failed: id, error: error instanceof Error ? error.message : "Jurnal belum dapat disiapkan." }; }
  }
  return { completed };
}
