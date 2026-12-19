type QualitySnapshot = {
  masterData: { enabled: boolean; activeStudents?: number; maleStudents?: number; femaleStudents?: number };
  ppdb: { enabled: boolean; total?: number; stages?: Array<{ stage: string; count: number }> };
  finance: { enabled: boolean; openBillCount?: number; unpaidCount?: number; partialCount?: number; verificationCount?: number };
};
export type QualityIndicator = { id: string; title: string; total: number; classified: number; guidance: string };

function count(value: unknown): number | null {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : null;
}

// Missing or inconsistent aggregates are omitted instead of being counted as zero.
export function dashboardDataQuality(snapshot: QualitySnapshot): QualityIndicator[] {
  const result: QualityIndicator[] = [];
  const add = (id: string, title: string, total: number | null, parts: Array<number | null>, guidance: string) => {
    if (total === null || parts.some(n => n === null)) return;
    const classified = parts.reduce<number>((sum, n) => sum + (n ?? 0), 0);
    if (classified > total) return;
    result.push({ id, title, total, classified, guidance });
  };
  const m = snapshot.masterData;
  if (m.enabled) add("students", "Jenis kelamin santri aktif tercatat", count(m.activeStudents),
    [count(m.maleStudents), count(m.femaleStudents)], "Periksa identitas santri aktif di Data Induk.");
  const p = snapshot.ppdb;
  if (p.enabled && Array.isArray(p.stages)) {
    const counts = p.stages.map(s => count(s.count));
    const total = count(p.total);
    if (total !== null && counts.every(n => n !== null) && counts.reduce<number>((sum, n) => sum + (n ?? 0), 0) === total) {
      add("admissions", "Tahap pendaftaran tercatat", total,
        p.stages.filter(s => s.stage && s.stage !== "Belum ditentukan").map(s => count(s.count)),
        "Periksa tahap pendaftar pada Penerimaan Santri.");
    }
  }
  const f = snapshot.finance;
  if (f.enabled) add("bills", "Tagihan terbuka dalam kelompok status utama", count(f.openBillCount),
    [count(f.unpaidCount), count(f.partialCount), count(f.verificationCount)],
    "Tinjau status lain pada daftar Tagihan sesuai kebijakan keuangan.");
  return result;
}
