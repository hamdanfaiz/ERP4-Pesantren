type Bill = { id: string; date: string; unitName?: string; amount: number;
  discount?: { grossAmount: number; amount: number; reason: string } };

function validDay(day: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(day) && Number.isFinite(Date.parse(day))
    && new Date(day).toISOString().slice(0, 10) === day;
}

// Report by issue date. No student identifiers are included.
export function buildFinanceDiscountReport(bills: Bill[], from: string, until: string) {
  if (!validDay(from) || !validDay(until) || from > until) throw new Error("Rentang tanggal tidak valid.");
  const groups = new Map<string, { month: string; unit: string; reason: string; count: number; gross: bigint; discount: bigint; net: bigint }>();
  const seen = new Set<string>();
  let gross = 0n, discount = 0n, net = 0n, count = 0;
  for (const bill of bills) {
    if (!bill.discount) continue;
    if (!validDay(bill.date)) throw new Error("Tanggal tagihan tidak valid.");
    if (bill.date < from || bill.date > until) continue;
    const d = bill.discount;
    if (!bill.id || seen.has(bill.id) || !["scholarship", "discount"].includes(d.reason)
      || ![d.grossAmount, d.amount, bill.amount].every(Number.isSafeInteger)
      || d.amount <= 0 || bill.amount <= 0 || d.grossAmount - d.amount !== bill.amount)
      throw new Error("Rincian potongan tagihan tidak valid.");
    seen.add(bill.id);
    const month = bill.date.slice(0, 7), unit = bill.unitName || "Belum dipetakan";
    const key = JSON.stringify([month, unit, d.reason]);
    const row = groups.get(key) || { month, unit, reason: d.reason, count: 0, gross: 0n, discount: 0n, net: 0n };
    row.count++; row.gross += BigInt(d.grossAmount); row.discount += BigInt(d.amount); row.net += BigInt(bill.amount);
    groups.set(key, row);
    count++; gross += BigInt(d.grossAmount); discount += BigInt(d.amount); net += BigInt(bill.amount);
  }
  const rows = [...groups.values()].sort((a, b) => a.month.localeCompare(b.month) || a.unit.localeCompare(b.unit) || a.reason.localeCompare(b.reason))
    .map(row => ({ ...row, gross: String(row.gross), discount: String(row.discount), net: String(row.net) }));
  return { rows, count, gross: String(gross), discount: String(discount), net: String(net) };
}
