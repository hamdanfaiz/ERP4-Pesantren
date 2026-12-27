import React, { useState } from "react";
import { toERPUserMessage } from "../utils/userMessages";
import { estimatePph23, PPH23_TYPES, type Pph23Type } from "../lib/pph23Estimate";

export function Pph23Estimator({ onPrepare, prepareDisabled = false }: {
  onPrepare?: (base: number, tax: number) => void; prepareDisabled?: boolean;
} = {}) {
  const [base, setBase] = useState("");
  const [type, setType] = useState<Pph23Type | "">("");
  const [confirmed, setConfirmed] = useState(false);
  const [result, setResult] = useState<ReturnType<typeof estimatePph23> | null>(null);
  const [error, setError] = useState("");
  const clear = () => { setResult(null); setError(""); };
  const field = "rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900";
  const calculate = (event: React.FormEvent) => {
    event.preventDefault(); clear();
    if (!type || !base.trim()) return;
    try { setResult(estimatePph23(Number(base), type, confirmed)); }
    catch (e) { setError(toERPUserMessage(e, "Simulasi belum dapat dihitung.")); }
  };
  return <details className="rounded-xl border border-slate-200 p-4 dark:border-slate-700">
    <summary className="cursor-pointer font-semibold">Simulasi PPh 23</summary>
    <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">Masukkan dasar pemotongan yang berlaku, tanpa PPN. Periksa jenis transaksi dan pengecualian sebelum menghitung.</p>
    <form className="mt-3 space-y-3" onSubmit={calculate}>
      <div className="flex flex-wrap items-end gap-3">
        <label className="grid gap-1 text-sm">Jenis transaksi<select required className={field} value={type} onChange={e => { setType(e.target.value as Pph23Type | ""); clear(); }}>
          <option value="">Pilih jenis</option>{(Object.keys(PPH23_TYPES) as Pph23Type[]).map(key => <option key={key} value={key}>{PPH23_TYPES[key].label}</option>)}</select></label>
        <label className="grid gap-1 text-sm">Dasar pemotongan (Rp)<input type="number" min="0" step="1" required className={field} value={base} onChange={e => { setBase(e.target.value); clear(); }} /></label>
      </div>
      <label className="flex items-start gap-2 text-sm"><input type="checkbox" required checked={confirmed} onChange={e => { setConfirmed(e.target.checked); clear(); }} />Penerima wajib pajak dalam negeri dengan NPWP valid dan transaksi tidak dikecualikan atau dikenai PPh final.</label>
      <button className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white" type="submit">Hitung estimasi</button>
    </form>
    {error && <p role="alert" className="mt-3 text-sm text-red-600">{error}</p>}
    {result && <p role="status" className="mt-3 text-sm font-semibold">Tarif {result.rate}% · Estimasi PPh 23 {new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(result.tax)}</p>}
    {result && onPrepare && <button type="button" disabled={prepareDisabled} className="mt-3 rounded-lg border px-3 py-2 text-sm disabled:opacity-50"
      onClick={() => onPrepare(Number(base), result.tax)}>Siapkan catatan PPh 23</button>}
    {result && onPrepare && prepareDisabled && <p className="mt-2 text-xs">Selesaikan atau kosongkan formulir pajak yang sedang diisi terlebih dahulu.</p>}
    <p className="mt-2 text-xs text-slate-500">Estimasi dibulatkan ke bawah ke rupiah penuh. Periksa perlakuan khusus bersama petugas pajak. Hasil tidak disimpan.</p>
  </details>;
}
