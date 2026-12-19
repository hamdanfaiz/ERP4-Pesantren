import { useMemo, useState } from "react";

type CashierBill = { id: string; subjectKey: string; santriName: string; type: string; period: string;
  amount: number; paidAmount: number; status: string };
type Settlement = { total: number; tendered: number; change: number; receipts: Array<{ billId: string; receiptNo: string }> };
type Payment = { billIds: string[]; total: number; tendered: number };
const money = (value: number) => new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(value);

export function FinanceCashier({ bills, locked, settle }: { bills: CashierBill[]; locked: boolean;
  settle: (payment: Payment) => Promise<Settlement> }) {
  const [open, setOpen] = useState(false);
  const [subject, setSubject] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [tendered, setTendered] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<Settlement | null>(null);
  const eligible = useMemo(() => bills.filter(b => b.subjectKey && ["unpaid", "partial"].includes(b.status)
    && b.amount > b.paidAmount), [bills]);
  const subjects = useMemo(() => Array.from(new Map(eligible.map(b => [b.subjectKey, b.santriName])).entries()), [eligible]);
  const choices = eligible.filter(b => b.subjectKey === subject);
  const chosen = choices.filter(b => selected.includes(b.id));
  const total = chosen.reduce((sum, b) => sum + b.amount - b.paidAmount, 0);
  const cash = Number(tendered);
  const valid = chosen.length > 0 && chosen.length <= 25 && chosen.length === selected.length
    && Number.isSafeInteger(total) && Number.isSafeInteger(cash) && cash >= total && cash <= 999999999999;
  async function submit() {
    if (!valid || locked || busy) return;
    setBusy(true); setError("");
    try {
      const receipt = await settle({ billIds: chosen.map(b => b.id).sort(), total, tendered: cash });
      setResult(receipt); setSelected([]); setTendered(""); setSubject("");
    } catch (e) { setError(e instanceof Error ? e.message : "Pembayaran belum dapat dicatat."); }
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
      <label className="text-sm">Santri / calon santri
        <select value={subject} disabled={busy || locked} onChange={e => { setSubject(e.target.value); setSelected([]); setResult(null); setError(""); }}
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
