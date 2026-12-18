// Scope: ordinary land/building rent under PP 34/2017, article 4.
export function estimateFinalRentTax(gross: number, scopeConfirmed: boolean) {
  if (!scopeConfirmed) throw new Error("Pastikan transaksi termasuk sewa yang dikenai PPh final.");
  if (!Number.isSafeInteger(gross) || gross < 0) throw new Error("Nilai bruto sewa tidak valid.");
  return { rate: 10, tax: Number(BigInt(gross) / 10n) };
}
