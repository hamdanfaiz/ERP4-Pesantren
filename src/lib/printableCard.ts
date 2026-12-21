export type PrintableCard = {
  kind: "student" | "alumni" | "wallet";
  sourceId?: string;
  name: string;
  number: string;
  detail?: string;
  walletId?: string;
};

const walletUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

// The reference selects an existing wallet in an authenticated POS session.
// It never authorizes payment and contains no balance or personal information.
export function walletCardReference(id: string): string | undefined {
  return walletUuid.test(id) ? JSON.stringify({ type: "erp4-wallet-reference", id: id.toLowerCase() }) : undefined;
}

export function parseWalletCardReference(value: string): string | undefined {
  try {
    const data = JSON.parse(value);
    return data?.type === "erp4-wallet-reference" && typeof data.id === "string" && walletUuid.test(data.id)
      ? data.id.toLowerCase() : undefined;
  } catch { return undefined; }
}
