export type PreparedTaxType = "pph23" | "pph_final" | "ppn_input" | "ppn_output";

// A prepared draft carries amounts only. The user must select an approved rule,
// a posted journal line, the date and evidence before submitting it.
export function prepareAccountingTaxDraft(base: number, tax: number) {
  if (!Number.isSafeInteger(base) || !Number.isSafeInteger(tax) || base < 0 || tax < 0 || tax > base)
    throw new Error("Nominal simulasi pajak tidak valid.");
  return { baseAmount: String(base), taxAmount: String(tax) };
}
