import { isValidTenantTimeZone, tenantDate } from "./tenantTimeZone";

type ReceivableBill = {
  id: string; santriName: string; type: string; period: string; amount: number;
  paidAmount: number; dueDate?: string | null; unitName?: string; date?: string; status?: string; waivedAt?: string | null;
};

type ReceivableLedgerEntry = { sourceType: string; sourceId: string; type: string; amount: number; date: string };

const day = 86400000;
function dateValue(value: string | null | undefined): number | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const n = Date.parse(value);
  return Number.isFinite(n) && new Date(n).toISOString().slice(0, 10) === value ? n : null;
}

export function buildReceivableAging(bills: ReceivableBill[], businessDate: string) {
  const today = dateValue(businessDate);
  if (today === null) throw new Error("Tanggal laporan tidak valid.");
  const buckets = { undated: 0, current: 0, d1: 0, d31: 0, d61: 0, d91: 0 };
  const rows = bills.flatMap(bill => {
    if (bill.status === "waived") {
      if (!bill.waivedAt) throw new Error("Tanggal pembebasan belum dapat diverifikasi.");
      return [];
    }
    if (!Number.isSafeInteger(bill.amount) || !Number.isSafeInteger(bill.paidAmount)
      || bill.amount < 0 || bill.paidAmount < 0 || bill.paidAmount > bill.amount) throw new Error("Nominal tagihan tidak valid.");
    const outstanding = bill.amount - bill.paidAmount;
    if (!outstanding) return [];
    const due = dateValue(bill.dueDate);
    if (bill.dueDate && due === null) throw new Error("Tanggal jatuh tempo tidak valid.");
    const days = due === null ? null : Math.max(0, Math.floor((today - due) / day));
    const bucket = days === null ? "undated" : days === 0 ? "current" : days <= 30 ? "d1" : days <= 60 ? "d31" : days <= 90 ? "d61" : "d91";
    buckets[bucket] += outstanding;
    return [{ ...bill, outstanding, days, bucket }];
  });
  const total = Object.values(buckets).reduce((a, b) => a + b, 0);
  if (!Number.isSafeInteger(total)) throw new Error("Total piutang melampaui batas perhitungan aman.");
  return { rows, buckets, total };
}

/** Reconstruct only when the posted receipts reconcile to each bill's current paid amount. */
export function buildHistoricalReceivableAging(
  bills: ReceivableBill[], ledger: ReceivableLedgerEntry[], businessDate: string, today: string, timeZone: string,
) {
  if (dateValue(businessDate) === null || dateValue(today) === null || businessDate > today || !isValidTenantTimeZone(timeZone)) {
    throw new Error("Tanggal laporan tidak valid.");
  }
  const billIds = new Set(bills.map(bill => bill.id));
  if (billIds.size !== bills.length) throw new Error("Tagihan ganda tidak dapat direkonsiliasi.");
  const receipts = new Map<string, { total: number; atDate: number }>();
  for (const entry of ledger) {
    if (entry.sourceType !== "bill" || !billIds.has(entry.sourceId)) continue;
    const postedDate = tenantDate(entry.date, timeZone);
    if (entry.type !== "income" || !Number.isSafeInteger(entry.amount) || entry.amount <= 0 || !postedDate) {
      throw new Error("Penerimaan tagihan belum dapat direkonsiliasi.");
    }
    const previous = receipts.get(entry.sourceId) || { total: 0, atDate: 0 };
    const next = { total: previous.total + entry.amount, atDate: previous.atDate + (postedDate <= businessDate ? entry.amount : 0) };
    if (!Number.isSafeInteger(next.total)) throw new Error("Nominal penerimaan melampaui batas aman.");
    receipts.set(entry.sourceId, next);
  }
  const reconstructed = bills.flatMap(bill => {
    if (dateValue(bill.date) === null || !Number.isSafeInteger(bill.paidAmount) || bill.paidAmount < 0) {
      throw new Error("Tanggal atau nominal tagihan belum dapat direkonsiliasi.");
    }
    const receipt = receipts.get(bill.id) || { total: 0, atDate: 0 };
    if (receipt.total !== bill.paidAmount || bill.paidAmount > bill.amount) {
      throw new Error("Riwayat penerimaan belum cocok dengan saldo tagihan.");
    }
    if (bill.status === "waived") {
      const waivedDate = bill.waivedAt && tenantDate(bill.waivedAt, timeZone);
      if (!waivedDate) throw new Error("Tanggal pembebasan belum dapat diverifikasi.");
      if (waivedDate <= businessDate) return [];
    }
    return bill.date! > businessDate ? [] : [{ ...bill, status: "unpaid", paidAmount: receipt.atDate }];
  });
  return buildReceivableAging(reconstructed, businessDate);
}
