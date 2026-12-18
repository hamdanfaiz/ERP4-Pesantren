export const PPH23_TYPES = {
  service: { label: "Jasa yang dikenai PPh 23", rate: 2 },
  movableRent: { label: "Sewa harta selain tanah dan bangunan", rate: 2 },
  royalty: { label: "Royalti", rate: 15 },
  interest: { label: "Bunga yang dikenai PPh 23", rate: 15 },
} as const;
export type Pph23Type = keyof typeof PPH23_TYPES;

// The caller must confirm the domestic, NPWP-valid, non-exempt PPh 23 scope.
// The base is the applicable gross amount after exclusions, without VAT.
export function estimatePph23(base: number, type: Pph23Type, scopeConfirmed: boolean) {
  if (!scopeConfirmed) throw new Error("Pastikan transaksi memenuhi cakupan PPh 23 pada simulasi ini.");
  if (!Number.isSafeInteger(base) || base < 0 || !Object.hasOwn(PPH23_TYPES, type))
    throw new Error("Dasar pemotongan atau jenis transaksi tidak valid.");
  const rate = PPH23_TYPES[type].rate;
  return { rate, tax: Number(BigInt(base) * BigInt(rate) / 100n) };
}
