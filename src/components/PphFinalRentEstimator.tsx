import React, { useState } from "react";
import { toERPUserMessage } from "../utils/userMessages";
import { estimateFinalRentTax } from "../lib/pphFinalRentEstimate";

export function PphFinalRentEstimator({ onPrepare, prepareDisabled = false }: {
  onPrepare?: (base: number, tax: number) => void; prepareDisabled?: boolean;
} = {}) {
  const [gross, setGross] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [result, setResult] = useState<ReturnType<typeof estimateFinalRentTax> | null>(null);
  const [error, setError] = useState("");
  const clear = () => { setResult(null); setError(""); };
  const calculate = (event: React.FormEvent) => {
    event.preventDefault(); clear();
    if (!gross.trim()) return;
    try { setResult(estimateFinalRentTax(Number(gross), confirmed)); }
    catch (e) { setError(toERPUserMessage(e, "Simulasi belum dapat dihitung.")); }
  };
  return <details className="rounded-xl border border-slate-200 p-4 dark:border-slate-700">
    <summary className="cursor-pointer font-semibold">Simulasi PPh final sewa tanah dan bangunan</summary>
    <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">Masukkan nilai bruto sewa termasuk biaya layanan dan fasilitas terkait yang menjadi bagian dasar pajak.</p>
    <form className="mt-3 space-y-3" onSubmit={calculate}>
      <label className="grid gap-1 text-sm">Bruto sewa (Rp)<input type="number" min="0" step="1" required className="rounded-lg border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-900" value={gross} onChange={e => { setGross(e.target.value); clear(); }} /></label>
      <label className="flex items-start gap-2 text-sm"><input type="checkbox" required checked={confirmed} onChange={e => { setConfirmed(e.target.checked); clear(); }} />Transaksi telah ditetapkan sebagai sewa biasa yang dikenai PPh final berdasarkan PP 34/2017.</label>
      <button className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white" type="submit">Hitung estimasi</button>
    </form>
    {error && <p role="alert" className="mt-3 text-sm text-red-600">{error}</p>}
    {result && <p role="status" className="mt-3 text-sm font-semibold">Tarif {result.rate}% · Estimasi PPh final {new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(result.tax)}</p>}
    {result && onPrepare && <button type="button" disabled={prepareDisabled} className="mt-3 rounded-lg border px-3 py-2 text-sm disabled:opacity-50"
      onClick={() => onPrepare(Number(gross), result.tax)}>Siapkan catatan PPh final</button>}
    {result && onPrepare && prepareDisabled && <p className="mt-2 text-xs">Selesaikan atau kosongkan formulir pajak yang sedang diisi terlebih dahulu.</p>}
    <p className="mt-2 text-xs text-slate-500">Estimasi dibulatkan ke bawah ke rupiah penuh. Periksa transaksi khusus bersama petugas pajak. Hasil tidak disimpan.</p>
  </details>;
}
