export type ZakatMalCategory = "gold" | "savings" | "trade";
export type ZakatMalInput = {
  category: ZakatMalCategory;
  eligibleValue: string;
  goldPricePerGram: string;
  haulConfirmed: boolean;
};
export function estimateZakatMal(input: ZakatMalInput) {
  if (!["gold", "savings", "trade"].includes(input.category) ||
    !/^[0-9]{1,14}$/.test(input.eligibleValue) || !/^[0-9]{1,14}$/.test(input.goldPricePerGram) ||
    typeof input.haulConfirmed !== "boolean") throw new Error("Masukkan nominal dan harga emas yang valid.");
  const value = BigInt(input.eligibleValue), price = BigInt(input.goldPricePerGram);
  if (value <= 0n || price <= 0n) throw new Error("Nominal dan harga emas harus lebih dari nol.");
  const nisab = price * 85n;
  const status = value < nisab ? "below_nisab" : !input.haulConfirmed ? "haul_pending" : "eligible";
  // Round to the nearest rupiah using integer arithmetic.
  return { nisab: String(nisab), status, amount: status === "eligible" ? String((value * 25n + 500n) / 1000n) : "0" };
}
