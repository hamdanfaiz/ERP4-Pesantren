type ReceivableBill = {
  id: string; santriName: string; type: string; period: string; amount: number;
  paidAmount: number; dueDate?: string | null; unitName?: string;
};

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
