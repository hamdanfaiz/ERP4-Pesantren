export const DINIYAH_FAMILIES = {
  quran: "Al-Qur’an", hadis: "Hadis", fikih: "Fikih", akidah_akhlak: "Akidah Akhlak",
  bahasa_arab: "Bahasa Arab", nahwu_sharaf: "Nahwu Sharaf", tarikh: "Tarikh",
  ushul_fikih: "Ushul Fikih", lainnya: "Lainnya",
} as const;
export type DiniyahFamily = keyof typeof DINIYAH_FAMILIES;
export type DiniyahComponents = { knowledge: number; practice: number; attitude: number };

function hundred(value: unknown) {
  if ((typeof value !== "number" && typeof value !== "string") || (typeof value === "string" && !value.trim())) throw new Error("Nilai wajib diisi.");
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0 || n > 100 || Math.abs(n * 100 - Math.round(n * 100)) > 0.000001) {
    throw new Error("Nilai harus 0–100 dengan maksimal dua angka desimal.");
  }
  return Math.round(n * 100);
}

export function calculateDiniyahScore(weights: DiniyahComponents, scores: DiniyahComponents) {
  const w = [hundred(weights.knowledge), hundred(weights.practice), hundred(weights.attitude)];
  const s = [hundred(scores.knowledge), hundred(scores.practice), hundred(scores.attitude)];
  if (w.reduce((a, b) => a + b, 0) !== 10000) throw new Error("Jumlah bobot harus 100%.");
  return Math.floor((w.reduce((sum, weight, index) => sum + weight * s[index], 0) + 5000) / 10000) / 100;
}
