export const MIDTRANS_VA_BANKS = ["bca", "bni", "bri", "cimb", "permata"] as const;
export const XENDIT_VA_BANKS = ["bsi"] as const;
export const VA_BANKS = [...MIDTRANS_VA_BANKS, ...XENDIT_VA_BANKS] as const;
export type MidtransVaBank = typeof MIDTRANS_VA_BANKS[number];
export type VaBank = typeof VA_BANKS[number];
export type GatewayState = "pending" | "settled" | "expired" | "failed" | "review";

export function isVaBank(value: unknown): value is VaBank {
  return typeof value === "string" && (VA_BANKS as readonly string[]).includes(value);
}

export function isMidtransVaBank(value: unknown): value is MidtransVaBank {
  return typeof value === "string" && (MIDTRANS_VA_BANKS as readonly string[]).includes(value);
}

export function isXenditVaBank(value: unknown): value is typeof XENDIT_VA_BANKS[number] {
  return typeof value === "string" && (XENDIT_VA_BANKS as readonly string[]).includes(value);
}

/** Only settlement of a bank transfer is final. Unknown states need review. */
export function midtransState(status: unknown, fraud?: unknown): GatewayState {
  if (fraud != null && fraud !== "accept") return "review";
  switch (status) {
    case "pending": return "pending";
    case "settlement": return "settled";
    case "expire": return "expired";
    case "deny": case "cancel": case "failure": return "failed";
    default: return "review";
  }
}

export function simulateVirtualAccount(bank: VaBank, amount: number, scenario: "pending" | "settled" | "expired" | "failed") {
  if (!isVaBank(bank) || !Number.isSafeInteger(amount) || amount < 1 ||
      !["pending", "settled", "expired", "failed"].includes(scenario)) throw new Error("Parameter simulasi tidak valid.");
  return { bank, amount, state: scenario, virtualAccount: "SIMULASI", synthetic: true as const };
}

/** Models duplicate and out-of-order notifications without changing a real bill. */
export function applySimulatedGatewayEvent(current: GatewayState, incoming: GatewayState): GatewayState {
  if (current === "review" || current === incoming || incoming === "pending") return current;
  if (current === "settled") return current;
  if (current === "expired" || current === "failed") return incoming === "settled" ? "review" : current;
  return incoming;
}
