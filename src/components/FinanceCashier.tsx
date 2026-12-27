import { useMemo, useState } from "react";
import { buildInstallmentReceipt } from "../lib/financeBillReceipt";
import { downloadAccountingPdf } from "../utils/accountingReportExport";
import { printReport } from "../utils/printReport";
import { useReportLetterhead } from "../hooks/useReportLetterhead";
import { toERPUserMessage } from "../utils/userMessages";

type CashierBill = { id: string; subjectKey: string; santriName: string; type: string; period: string;
  amount: number; paidAmount: number; status: string };
type Settlement = { total: number; tendered: number; change: number; receipts: Array<{ billId: string; receiptNo: string }> };
type Payment = { billIds: string[]; total: number; tendered: number };
type PaymentHistory = { receiptNo: string | null; amount: number; method: string | null; date: string };
const money = (value: number) => new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(value);

export function FinanceCashier({ bills, locked, settle, record, history, institution, timeZone }: { bills: CashierBill[]; locked: boolean;
  institution: string; timeZone?: string;
  settle: (payment: Payment) => Promise<Settlement>;
  record: (payment: { billId: string; amount: number }) => Promise<{ receiptNo: string; remaining: number }>;
  history: (billId: string) => Promise<{ rows: PaymentHistory[] }> }) {
  const [open, setOpen] = useState(false);
  const [subject, setSubject] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [tendered, setTendered] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<Settlement | null>(null);
  const [installment, setInstallment] = useState("");
  const [amount, setAmount] = useState("");
  const [historyBill, setHistoryBill] = useState("");
  const [historyRows, setHistoryRows] = useState<PaymentHistory[] | null>(null);
  const [notice, setNotice] = useState("");
  const letterhead = useReportLetterhead();
  const eligible = useMemo(() => bills.filter(b => b.subjectKey && ["unpaid", "partial"].includes(b.status)
    && b.amount > b.paidAmount), [bills]);
  const subjects = useMemo(() => Array.from(new Map(bills.filter(b => b.subjectKey).map(b => [b.subjectKey, b.santriName])).entries()), [bills]);
  const choices = eligible.filter(b => b.subjectKey === subject);
  const chosen = choices.filter(b => selected.includes(b.id));
  const total = chosen.reduce((sum, b) => sum + b.amount - b.paidAmount, 0);
  const cash = Number(tendered);
  const valid = chosen.length > 0 && chosen.length <= 25 && chosen.length === selected.length
    && Number.isSafeInteger(total) && Number.isSafeInteger(cash) && cash >= total && cash <= 999999999999;
  const partialBill = choices.find(b => b.id === installment);
  const validAmount = !!partialBill && Number.isSafeInteger(Number(amount)) && Number(amount) > 0
    && Number(amount) <= partialBill.amount - partialBill.paidAmount && Number(amount) <= 999999999999;
  async function submitInstallment() {
    if (!validAmount || locked || busy) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const saved = await record({ billId: installment, amount: Number(amount) });
      setNotice("Pembayaran tercatat · Kuitansi " + saved.receiptNo + " · Sisa " + money(saved.remaining));
      setInstallment(""); setAmount(""); setSelected([]); setHistoryRows(null); setHistoryBill("");
    } catch (e) { setError(toERPUserMessage(e, "Pembayaran belum dapat dicatat.")); }
    finally { setBusy(false); }
  }
  async function showHistory(id: string) {
    setBusy(true); setError(""); setHistoryRows(null); setHistoryBill(id);
    try { setHistoryRows((await history(id)).rows); }
    catch (e) { setError(toERPUserMessage(e, "Riwayat belum dapat dimuat.")); }
    finally { setBusy(false); }
  }
  async function outputReceipt(payment: PaymentHistory, format: "pdf" | "print") {
    const bill = bills.find(b => b.id === historyBill);
    if (!bill) return;
    try {
      setError("");
      const receipt = buildInstallmentReceipt(bill, payment, institution, timeZone, letterhead);
      if (format === "print") printReport(receipt);
      else await downloadAccountingPdf(receipt, "kuitansi-pembayaran.pdf");
    } catch { setError("Kuitansi belum dapat disiapkan."); }
  }
  async function submit() {
    if (!valid || locked || busy) return;
    setBusy(true); setError("");
    try {
      const receipt = await settle({ billIds: chosen.map(b => b.id).sort(), total, tendered: cash });
      setResult(receipt); setSelected([]); setTendered(""); setSubject("");
    } catch (e) { setError(toERPUserMessage(e, "Pembayaran belum dapat dicatat.")); }
    finally { setBusy(false); }
  }
  return <section className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
    <button type="button" onClick={() => setOpen(!open)} aria-expanded={open}
      className="font-semibold text-emerald-700 dark:text-emerald-300">Loket pembayaran {open ? "▴" : "▾"}</button>
    {open && <div className="mt-4 grid gap-4">
      {result && <div role="status" className="rounded-lg border border-emerald-500 p-3 text-sm">
        Pembayaran {money(result.total)} tercatat. Tunai {money(result.tendered)} · Kembalian {money(result.change)}.
        <div className="mt-1">Kuitansi {result.receipts.map(r => r.receiptNo).join(", ")}</div></div>}
      {error && <p role="alert" className="text-sm text-rose-600">{error}</p>}
      {notice && <p role="status" className="text-sm text-emerald-700 dark:text-emerald-300">{notice}</p>}
      <label className="text-sm">Santri / calon santri
        <select value={subject} disabled={busy} onChange={e => { setSubject(e.target.value); setSelected([]); setResult(null); setError(""); setInstallment(""); setAmount(""); setHistoryRows(null); setHistoryBill(""); setNotice(""); }}
          className="mt-1 block w-full rounded-lg border border-slate-300 bg-transparent p-2 dark:border-slate-700">
          <option value="">Pilih peserta</option>{subjects.map(([id, name]) => <option key={id} value={id}>{name} · {id.slice(-6)}</option>)}
        </select></label>
      {subject && <fieldset disabled={busy || locked} className="grid gap-2">
        <legend className="mb-2 text-sm">Pilih tagihan untuk dilunasi</legend>
        {choices.map(b => <label key={b.id} className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={selected.includes(b.id)} disabled={!selected.includes(b.id) && selected.length >= 25}
            onChange={e => setSelected(e.target.checked ? [...selected, b.id] : selected.filter(id => id !== b.id))} />
          {b.type} · {b.period} · {money(b.amount - b.paidAmount)}</label>)}
      </fieldset>}
      {subject && <div className="grid gap-2 text-sm">
        <p className="font-semibold">Pembayaran per tagihan</p>
        {bills.filter(b => b.subjectKey === subject).map(b => <div key={b.id} className="flex flex-wrap items-center gap-2">
          <span>{b.type} · {b.period} · Sisa {money(b.amount - b.paidAmount)}</span>
          {choices.some(c => c.id === b.id) && <button type="button" disabled={busy || locked}
            className="rounded border px-2 py-1" onClick={() => { setInstallment(b.id); setAmount(""); setNotice(""); }}>Bayar sebagian</button>}
          {b.paidAmount > 0 && <button type="button" disabled={busy} className="rounded border px-2 py-1"
            onClick={() => void showHistory(b.id)}>Riwayat</button>}
        </div>)}
        {partialBill && <div className="grid gap-2 rounded-lg border p-3">
          <label>Nominal tunai diterima untuk {partialBill.type} · {partialBill.period}
            <input type="number" min="1" max={partialBill.amount - partialBill.paidAmount} step="1" value={amount}
              disabled={busy || locked} onChange={e => setAmount(e.target.value)}
              className="mt-1 block w-full rounded border bg-transparent p-2" /></label>
          <div className="flex gap-2"><button type="button" disabled={!validAmount || busy || locked}
            onClick={() => void submitInstallment()} className="rounded bg-emerald-600 px-3 py-2 text-white disabled:opacity-50">Catat pembayaran</button>
            <button type="button" disabled={busy} onClick={() => setInstallment("")}>Batal</button></div>
        </div>}
        {historyBill && historyRows && <div className="rounded-lg border p-3">
          <p className="font-semibold">Riwayat pembayaran</p>
          {historyRows.length ? historyRows.map((h, i) => <div key={i} className="flex flex-wrap items-center gap-2">
            <span>{new Date(h.date).toLocaleDateString("id-ID")} · {h.receiptNo || "Tanpa nomor"} · {money(h.amount)} · {h.method || "—"}</span>
            {h.receiptNo && <><button type="button" className="rounded border px-2 py-1" onClick={() => void outputReceipt(h, "print")}>Cetak kuitansi</button>
              <button type="button" className="rounded border px-2 py-1" onClick={() => void outputReceipt(h, "pdf")}>Kuitansi PDF</button></>}
          </div>)
            : <p>Belum ada pembayaran tercatat.</p>}
        </div>}
      </div>}
      {chosen.length > 0 && <div className="grid gap-2 text-sm">
        <p>Total tagihan <strong>{money(total)}</strong></p>
        <label>Uang diterima (rupiah)<input type="number" min={total} max="999999999999" step="1" value={tendered}
          disabled={busy || locked} onChange={e => setTendered(e.target.value)}
          className="mt-1 block w-full rounded-lg border border-slate-300 bg-transparent p-2 dark:border-slate-700" /></label>
        {valid && <p>Kembalian <strong>{money(cash - total)}</strong></p>}
        <button type="button" disabled={!valid || busy || locked} onClick={() => void submit()}
          className="rounded-lg bg-emerald-600 px-4 py-2 font-medium text-white disabled:opacity-50">
          {busy ? "Mencatat…" : "Catat pembayaran tunai"}</button>
      </div>}
    </div>}
  </section>;
}
