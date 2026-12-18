import { normalizeTenantTimeZone, tenantDate } from "./tenantTimeZone";

type Receipt = { status: string; fund_type: string; received_at: string; amountExact?: string | null };
export const DONATION_FUND_LABELS: Record<string, string> = {
  zakat: "Zakat", infaq: "Infak", sadaqah: "Sedekah", waqf: "Wakaf",
  education: "Pendidikan", infrastructure: "Infrastruktur", other: "Lainnya",
};
const validDay = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
const decimal = (cents: bigint) => (cents / 100n).toString() + "." + (cents % 100n).toString().padStart(2, "0");

// Summarize confirmed receipts without exposing donor or receipt identifiers.
export function buildDonationReceiptReport(receipts: Receipt[], from: string, until: string, zone?: string) {
  if (!validDay(from) || !validDay(until) || from > until) throw new Error("Rentang tanggal tidak valid.");
  const timeZone = normalizeTenantTimeZone(zone);
  const groups = new Map<string, { month: string; fund: string; count: number; cents: bigint }>();
  let total = 0n, count = 0;
  for (const receipt of receipts) {
    if (receipt.status !== "confirmed") continue;
    const day = tenantDate(receipt.received_at, timeZone);
    if (!day) throw new Error("Tanggal penerimaan tidak valid.");
    if (day < from || day > until) continue;
    if (typeof receipt.amountExact !== "string" || !/^\d{1,14}(?:\.\d{1,2})?$/.test(receipt.amountExact))
      throw new Error("Nominal penerimaan tidak valid.");
    const [whole, fraction = ""] = receipt.amountExact.split(".");
    const cents = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"));
    if (cents <= 0n) throw new Error("Nominal penerimaan harus lebih dari nol.");
    const month = day.slice(0, 7), fund = Object.hasOwn(DONATION_FUND_LABELS, receipt.fund_type) ? receipt.fund_type : "other";
    const key = month + ":" + fund;
    const group = groups.get(key) || { month, fund, count: 0, cents: 0n };
    group.count++; group.cents += cents; groups.set(key, group);
    total += cents; count++;
  }
  const rows = [...groups.values()].sort((a, b) => a.month.localeCompare(b.month) || a.fund.localeCompare(b.fund))
    .map(({ month, fund, count, cents }) => ({ month, fund, count, amount: decimal(cents) }));
  return { rows, count, total: decimal(total) };
}
