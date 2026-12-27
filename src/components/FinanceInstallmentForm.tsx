import React, { useState } from "react";
import { BulkBillStudents } from "./BulkBillStudents";
import { buildFinanceInstallments } from "../lib/financeInstallments";
import { toERPUserMessage } from "../utils/userMessages";

type Student = { id: string; name: string; grade: string; classId?: string; className?: string };
type Fee = { id: string; name: string };
type Items = ReturnType<typeof buildFinanceInstallments>;
const field = "mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 text-sm dark:border-white/10 dark:bg-slate-900";
const rupiah = (n: number) => new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(n);

export function FinanceInstallmentForm({ students, fees, saving, onClose, onSubmit }: {
  students: Student[]; fees: Fee[]; saving: boolean; onClose: () => void; onSubmit: (items: Items) => Promise<void>;
}) {
  const [selected, setSelected] = useState<string[]>([]);
  const [fee, setFee] = useState("");
  const [period, setPeriod] = useState("");
  const [total, setTotal] = useState("");
  const [tuition, setTuition] = useState(false);
  const [dates, setDates] = useState(["", ""]);
  const [error, setError] = useState("");
  let preview: Items = [];
  try { preview = buildFinanceInstallments(selected, fee, period, Number(total), dates, tuition ? "tuition" : undefined); } catch { /* incomplete form */ }
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    try {
      const items = buildFinanceInstallments(selected, fee, period, Number(total), dates, tuition ? "tuition" : undefined);
      setError(""); await onSubmit(items);
    } catch (e) { setError(toERPUserMessage(e, "Cicilan belum dapat diterbitkan.")); }
  };
  return <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
    <form onSubmit={submit} className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-800 dark:bg-slate-900">
      <h2 className="text-lg font-semibold">Terbitkan tagihan cicilan</h2>
      <p className="mt-1 text-sm text-slate-500">Total per santri dibagi ke setiap tanggal jatuh tempo. Periksa rincian sebelum menerbitkan.</p>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <label className="text-sm">Jenis tagihan<select required className={field} value={fee} onChange={e => setFee(e.target.value)}>
          <option value="">Pilih jenis</option>{fees.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}</select></label>
        <label className="text-sm">Periode<input required maxLength={55} className={field} value={period} onChange={e => setPeriod(e.target.value)} placeholder="Contoh: SPP Semester 1" /></label>
        <label className="text-sm">Total per santri (Rp)<input required type="number" min="2" max="999999999999" step="1" className={field} value={total} onChange={e => setTotal(e.target.value)} /></label>
        <label className="text-sm">Jumlah cicilan<select className={field} value={dates.length} onChange={e => {
          const count = Number(e.target.value); setDates(current => Array.from({ length: count }, (_, i) => current[i] || ""));
        }}>{Array.from({ length: 11 }, (_, i) => i + 2).map(n => <option key={n} value={n}>{n}</option>)}</select></label>
      </div>
      <label className="mt-3 flex items-center gap-2 text-sm"><input type="checkbox" checked={tuition} onChange={e => setTuition(e.target.checked)} />
        Tandai sebagai SPP pada laporan piutang</label>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">{dates.map((date, i) => <label key={i} className="text-sm">Jatuh tempo {i + 1}
        <input required type="date" className={field} value={date} onChange={e => setDates(current => current.map((d, j) => j === i ? e.target.value : d))} /></label>)}</div>
      <div className="mt-4"><BulkBillStudents students={students} selected={selected} onChange={setSelected} /></div>
      {preview.length > 0 && <div className="mt-4 rounded-lg border border-slate-300 p-3 text-sm dark:border-white/10">
        <p className="font-semibold">{preview.length} tagihan akan diterbitkan</p>
        {preview.slice(0, dates.length).map(item => <p key={item.period}>{item.dueDate} · {rupiah(item.amount)}</p>)}
      </div>}
      {error && <p role="alert" className="mt-3 text-sm text-red-600 dark:text-red-400">{error}</p>}
      <div className="mt-5 flex justify-end gap-3">
        <button type="button" disabled={saving} onClick={onClose} className="rounded-lg border px-4 py-2 text-sm">Batal</button>
        <button type="submit" disabled={saving || !preview.length} className="rounded-lg bg-emerald-600 px-4 py-2 text-sm text-white disabled:opacity-50">{saving ? "Menyimpan…" : "Terbitkan cicilan"}</button>
      </div>
    </form>
  </div>;
}
