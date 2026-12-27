import React, { useState } from "react";
import { toERPUserMessage } from "../utils/userMessages";
import { estimatePpn, type PpnBasis } from "../lib/ppnEstimate";

export function PpnEstimator({ onPrepare, prepareDisabled = false }: {
  onPrepare?: (base: number, tax: number, direction: "ppn_input" | "ppn_output") => void; prepareDisabled?: boolean;
} = {}) {
  const [price, setPrice] = useState("");
  const [basis, setBasis] = useState<PpnBasis | "">("");
  const [confirmed, setConfirmed] = useState(false);
  const [result, setResult] = useState<{ tax: number; dpp: number } | null>(null);
  const [error, setError] = useState("");
  const clear = () => { setResult(null); setError(""); };
  const field = "rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900";
  const money = (value: number) => new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(value);
  const calculate = (event: React.FormEvent) => {
    event.preventDefault(); clear();
    if (!basis || !price.trim()) return;
    try {
      const estimate = estimatePpn(Number(price), basis, confirmed);
      setResult({ tax: estimate.tax, dpp: Number(estimate.basisNumerator / estimate.basisDenominator) });
    } catch (e) { setError(toERPUserMessage(e, "Simulasi belum dapat dihitung.")); }
  };
  return <details className="rounded-xl border border-slate-200 p-4 dark:border-slate-700">
    <summary className="cursor-pointer font-semibold">Simulasi PPN</summary>
    <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">Pilih dasar yang telah ditetapkan petugas pajak. Simulasi mencakup penyerahan dalam negeri dengan dasar umum sesuai PMK 131/2024.</p>
    <form className="mt-3 space-y-3" onSubmit={calculate}>
      <div className="flex flex-wrap items-end gap-3">
        <label className="grid gap-1 text-sm">Harga sebelum PPN (Rp)<input type="number" min="0" step="1" required className={field} value={price} onChange={e => { setPrice(e.target.value); clear(); }} /></label>
        <label className="grid gap-1 text-sm">Dasar pengenaan<select required className={field} value={basis} onChange={e => { setBasis(e.target.value as PpnBasis | ""); clear(); }}>
          <option value="">Pilih dasar</option><option value="other11of12">Nilai lain 11/12</option><option value="full">Harga jual penuh untuk barang mewah</option></select></label>
      </div>
      <label className="flex items-start gap-2 text-sm"><input type="checkbox" required checked={confirmed} onChange={e => { setConfirmed(e.target.checked); clear(); }} />Transaksi terutang PPN dengan dasar yang dipilih dan tidak memakai fasilitas atau dasar khusus lainnya.</label>
      <button className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white" type="submit">Hitung estimasi</button>
    </form>
    {error && <p role="alert" className="mt-3 text-sm text-red-600">{error}</p>}
    {result && <p role="status" className="mt-3 text-sm font-semibold">Estimasi DPP {money(result.dpp)} · PPN {money(result.tax)}</p>}
    {result && onPrepare && <div className="mt-3 flex flex-wrap gap-2">
      {([['ppn_input', 'Siapkan PPN masukan'], ['ppn_output', 'Siapkan PPN keluaran']] as const).map(([direction, label]) =>
        <button key={direction} type="button" disabled={prepareDisabled} className="rounded-lg border px-3 py-2 text-sm disabled:opacity-50"
          onClick={() => onPrepare(result.dpp, result.tax, direction)}>{label}</button>)}
    </div>}
    {result && onPrepare && prepareDisabled && <p className="mt-2 text-xs">Selesaikan atau kosongkan formulir pajak yang sedang diisi terlebih dahulu.</p>}
    <p className="mt-2 text-xs text-slate-500">Hasil dibulatkan ke bawah ke rupiah penuh. Periksa pengecualian, fasilitas, dan ketentuan faktur sebelum mencatat pajak. Hasil tidak disimpan.</p>
  </details>;
}
