export type PpnBasis = "other11of12" | "full";

// Only for transactions already classified under the selected PMK 131/2024 basis.
export function estimatePpn(price: number, basis: PpnBasis, confirmed: boolean) {
  if (!confirmed) throw new Error("Pastikan dasar pengenaan dan perlakuan PPN telah ditetapkan.");
  if (!Number.isSafeInteger(price) || price < 0 || !["other11of12", "full"].includes(basis))
    throw new Error("Harga atau dasar pengenaan tidak valid.");
  const gross = BigInt(price);
  const numerator = basis === "other11of12" ? gross * 11n : gross * 12n;
  return { tax: Number(numerator / 100n), basisNumerator: basis === "other11of12" ? gross * 11n : gross * 12n,
    basisDenominator: 12n };
}
