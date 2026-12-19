import { isValidTenantTimeZone, tenantDate } from "./tenantTimeZone";
import type { ExportTable } from "../utils/accountingReportExport";

type Bill = { id: string; subjectKey: string; type: string; period: string; amount: number; paidAmount: number;
  date: string; status: string; waivedAt?: string | null };
type Ledger = { id: string; sourceType: string; sourceId: string; type: string; amount: number; date: string;
  receiptNo?: string | null; paymentMethod?: string | null };
type Movement = { date: string; billId: string; kind: "issue" | "payment" | "waiver"; description: string;
  receipt: string; debit: number; credit: number; balance: number };

function validDay(value: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value))
    && new Date(value).toISOString().slice(0, 10) === value;
}
function amount(value: number) {
  if (!Number.isSafeInteger(value) || value < 0) throw new Error("Nominal tagihan tidak valid.");
  return value;
}
function sum(a: number, b: number) {
  const result = a + b;
  if (!Number.isSafeInteger(result)) throw new Error("Total melampaui batas perhitungan aman.");
  return result;
}

/** Reconstruct a single participant's statement only when receipts match current bill balances. */
export function buildFinanceStudentStatement(bills: Bill[], ledger: Ledger[], subject: string,
  from: string, until: string, today: string, timeZone: string) {
  if (!subject || !validDay(from) || !validDay(until) || !validDay(today) || from > until || until > today
    || !isValidTenantTimeZone(timeZone)) throw new Error("Rentang atau cakupan laporan tidak valid.");
  const selected = bills.filter(b => b.subjectKey === subject);
  const byId = new Map(selected.map(b => [b.id, b]));
  if (!selected.length || byId.size !== selected.length) throw new Error("Identitas tagihan belum dapat diverifikasi.");
  const receipts = new Map<string, Array<{ date: string; amount: number; receipt: string; method: string }>>();
  const seen = new Set<string>();
  for (const entry of ledger) {
    const bill = byId.get(entry.sourceId);
    if (entry.sourceType !== "bill" || !bill) continue;
    const date = tenantDate(entry.date, timeZone);
    if (!entry.id || seen.has(entry.id) || entry.type !== "income" || !date || date < bill.date
      || date > today || amount(entry.amount) === 0) throw new Error("Riwayat penerimaan belum dapat diverifikasi.");
    seen.add(entry.id);
    const rows = receipts.get(bill.id) || [];
    rows.push({ date, amount: entry.amount, receipt: entry.receiptNo || "", method: entry.paymentMethod || "" });
    receipts.set(bill.id, rows);
  }
  const events: Movement[] = [];
  for (const bill of selected) {
    if (!bill.id || !validDay(bill.date) || amount(bill.amount) === 0 || amount(bill.paidAmount) > bill.amount
      || !["unpaid", "partial", "verification", "paid", "waived"].includes(bill.status))
      throw new Error("Data tagihan belum dapat diverifikasi.");
    const payments = receipts.get(bill.id) || [];
    if (payments.reduce((n, p) => sum(n, p.amount), 0) !== bill.paidAmount
      || (bill.status === "paid" && bill.paidAmount !== bill.amount)
      || (bill.status === "unpaid" && bill.paidAmount !== 0)
      || (bill.status === "partial" && (bill.paidAmount === 0 || bill.paidAmount >= bill.amount))
      || (bill.status === "verification" && bill.paidAmount >= bill.amount)
      || (bill.status === "waived" && bill.paidAmount !== 0)) throw new Error("Riwayat penerimaan belum cocok dengan saldo tagihan.");
    const description = bill.type + " · " + bill.period;
    events.push({ date: bill.date, billId: bill.id, kind: "issue", description, receipt: "", debit: bill.amount, credit: 0, balance: 0 });
    for (const p of payments) events.push({ date: p.date, billId: bill.id, kind: "payment",
      description: description + (p.method ? " · " + p.method : ""), receipt: p.receipt, debit: 0, credit: p.amount, balance: 0 });
    if (bill.status === "waived") {
      const date = bill.waivedAt ? tenantDate(bill.waivedAt, timeZone) : "";
      if (!date || date < bill.date || date > today) throw new Error("Tanggal pembebasan belum dapat diverifikasi.");
      events.push({ date, billId: bill.id, kind: "waiver", description, receipt: "", debit: 0, credit: bill.amount, balance: 0 });
    }
  }
  const order = { issue: 0, payment: 1, waiver: 2 };
  events.sort((a, b) => a.date.localeCompare(b.date) || order[a.kind] - order[b.kind] || a.billId.localeCompare(b.billId)
    || a.receipt.localeCompare(b.receipt));
  let opening = 0;
  for (const e of events) if (e.date < from) opening = sum(opening, e.debit - e.credit);
  let balance = opening, charges = 0, payments = 0, waivers = 0;
  const rows = events.filter(e => e.date >= from && e.date <= until).map(e => {
    balance = sum(balance, e.debit - e.credit);
    if (balance < 0) throw new Error("Saldo tagihan belum dapat direkonsiliasi.");
    if (e.kind === "issue") charges = sum(charges, e.debit);
    if (e.kind === "payment") payments = sum(payments, e.credit);
    if (e.kind === "waiver") waivers = sum(waivers, e.credit);
    return { ...e, balance };
  });
  if (opening < 0) throw new Error("Saldo awal belum dapat direkonsiliasi.");
  return { opening, charges, payments, waivers, closing: balance, rows };
}

export const financeStatementLabels = { issue: "Penerbitan", payment: "Penerimaan", waiver: "Pembebasan" };
const rupiah = (n: number) => new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(n);

export function financeStudentStatementTable(report: ReturnType<typeof buildFinanceStudentStatement>,
  name: string, subject: string, from: string, until: string, unit: string): ExportTable {
  return {
    title: "Mutasi Tagihan Santri", subtitle: name + " · " + subject.slice(-6) + " · " + from + " – " + until + " · " + unit,
    notes: "Saldo awal dan mutasi dihitung dari penerbitan, penerimaan tercatat dan pembebasan. Nominal dalam rupiah.",
    headers: ["Tanggal", "Jenis", "Keterangan", "Kuitansi", "Tagihan", "Pengurang", "Saldo"],
    rows: report.rows.map(r => [{ text: r.date }, { text: financeStatementLabels[r.kind] }, { text: r.description }, { text: r.receipt || "—" },
      { text: String(r.debit), numeric: true }, { text: String(r.credit), numeric: true }, { text: String(r.balance), numeric: true }]),
    summary: ["Saldo awal · " + rupiah(report.opening), "Tagihan · " + rupiah(report.charges),
      "Penerimaan · " + rupiah(report.payments), "Pembebasan · " + rupiah(report.waivers), "Saldo akhir · " + rupiah(report.closing)],
  };
}
