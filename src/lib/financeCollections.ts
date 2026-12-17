type LedgerEntry = { id: string; type: string; sourceType: string; sourceId: string; amount: number; date: string; unitName?: string };
type BillInfo = { id: string; santriName: string; type: string; period: string };

export function buildFinanceCollections(ledger: LedgerEntry[], bills: BillInfo[], from: string, until: string, businessDay: (instant: Date) => string) {
  const validDay = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s;
  if (!validDay(from) || !validDay(until) || from > until) throw new Error("Rentang tanggal tidak valid.");
  const byId = new Map(bills.map(b => [b.id, b]));
  const rows = ledger.filter(l => l.type === "income" && l.sourceType === "bill").flatMap(entry => {
    const instant = new Date(entry.date);
    if (!Number.isFinite(instant.getTime()) || !Number.isSafeInteger(entry.amount) || entry.amount < 0) throw new Error("Catatan penerimaan tidak valid.");
    const date = businessDay(instant);
    if (date < from || date > until) return [];
    const bill = byId.get(entry.sourceId);
    return [{ ...entry, date, student: bill?.santriName || "Tagihan tidak terpetakan", fee: bill?.type || "Tidak terpetakan", period: bill?.period || "—" }];
  }).sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
  const totals = new Map<string, number>();
  for (const row of rows) totals.set(row.fee, (totals.get(row.fee) || 0) + row.amount);
  const total = rows.reduce((sum, row) => sum + row.amount, 0);
  if (!Number.isSafeInteger(total)) throw new Error("Total penerimaan melampaui batas perhitungan aman.");
  return { rows, total, totals: [...totals].sort(([a], [b]) => a.localeCompare(b, "id-ID")) };
}
