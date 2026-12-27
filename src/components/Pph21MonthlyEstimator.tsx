import React, { useState } from "react";
import { toERPUserMessage } from "../utils/userMessages";
import { estimateAnnualPph21, estimateMonthlyPph21, PTKP_CATEGORIES, type PtkpStatus } from "../lib/pph21MonthlyEstimate";

export function Pph21MonthlyEstimator() {
  const [gross, setGross] = useState("");
  const [ptkp, setPtkp] = useState<PtkpStatus | "">("");
  const [period, setPeriod] = useState<"" | "regular" | "last">("");
  const [result, setResult] = useState<ReturnType<typeof estimateMonthlyPph21> | null>(null);
  const [error, setError] = useState("");
  const field = "rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900";
  const clear = () => { setResult(null); setError(""); };
  const calculate = (event: React.FormEvent) => {
    event.preventDefault();
    clear();
    if (!ptkp || !period || !gross.trim()) return;
    try { setResult(estimateMonthlyPph21(Number(gross), ptkp, period)); }
    catch (e) { setError(toERPUserMessage(e, "Simulasi belum dapat dihitung.")); }
  };
  return <details className="rounded-xl border border-slate-200 p-4 dark:border-slate-700">
    <summary className="cursor-pointer font-semibold">Simulasi PPh 21 bulanan</summary>
    <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">Untuk pegawai tetap dalam masa pajak selain masa terakhir. Masukkan bruto satu bulan dan status PTKP yang telah ditetapkan.</p>
    <form className="mt-3 flex flex-wrap items-end gap-3" onSubmit={calculate}>
      <label className="grid gap-1 text-sm">Bruto bulanan (Rp)<input className={field} type="number" min="0" step="1" required value={gross} onChange={e => { setGross(e.target.value); clear(); }} /></label>
      <label className="grid gap-1 text-sm">Status PTKP<select className={field} required value={ptkp} onChange={e => { setPtkp(e.target.value as PtkpStatus | ""); clear(); }}>
        <option value="">Pilih status</option>{Object.keys(PTKP_CATEGORIES).map(key => <option key={key} value={key}>{key}</option>)}</select></label>
      <label className="grid gap-1 text-sm">Masa pajak<select className={field} required value={period} onChange={e => { setPeriod(e.target.value as typeof period); clear(); }}>
        <option value="">Pilih masa</option><option value="regular">Selain masa terakhir</option><option value="last">Masa terakhir</option></select></label>
      <button className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white" type="submit">Hitung estimasi</button>
    </form>
    {error && <p role="alert" className="mt-3 text-sm text-red-600 dark:text-red-400">{error}</p>}
    {result && <p role="status" className="mt-3 text-sm font-semibold">Kategori {result.category} · TER {new Intl.NumberFormat("id-ID", { style: "percent", maximumFractionDigits: 2 }).format(result.basisPoints / 10000)} · Estimasi PPh 21 {new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(result.tax)}</p>}
    <p className="mt-2 text-xs text-slate-500">Estimasi dibulatkan ke bawah ke rupiah penuh. Masa terakhir, fasilitas pajak khusus, dan jenis penerima lain memerlukan penghitungan tersendiri.</p>
  </details>;
}

export function Pph21AnnualEstimator() {
  const [net, setNet] = useState("");
  const [withheld, setWithheld] = useState("");
  const [ptkp, setPtkp] = useState<PtkpStatus | "">("");
  const [confirmed, setConfirmed] = useState(false);
  const [result, setResult] = useState<ReturnType<typeof estimateAnnualPph21> | null>(null);
  const [error, setError] = useState("");
  const clear = () => { setResult(null); setError(""); };
  const field = "rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900";
  const money = (value: number) => new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(value);
  const calculate = (event: React.FormEvent) => {
    event.preventDefault(); clear();
    if (!ptkp || !net.trim() || !withheld.trim()) return;
    try { setResult(estimateAnnualPph21(Number(net), ptkp, Number(withheld), confirmed)); }
    catch (e) { setError(toERPUserMessage(e, "Simulasi belum dapat dihitung.")); }
  };
  return <details className="rounded-xl border border-slate-200 p-4 dark:border-slate-700">
    <summary className="cursor-pointer font-semibold">Simulasi PPh 21 setahun</summary>
    <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">Untuk pegawai tetap wajib pajak dalam negeri, satu pemberi kerja selama satu tahun penuh, tanpa fasilitas khusus. Masukkan neto setahun setelah pengurang yang sah dan PPh yang telah dipotong sebelumnya.</p>
    <form className="mt-3 space-y-3" onSubmit={calculate}>
      <div className="flex flex-wrap items-end gap-3">
        <label className="grid gap-1 text-sm">Neto setahun (Rp)<input type="number" min="0" step="1" required className={field} value={net} onChange={e => { setNet(e.target.value); clear(); }} /></label>
        <label className="grid gap-1 text-sm">PPh dipotong sebelumnya (Rp)<input type="number" min="0" step="1" required className={field} value={withheld} onChange={e => { setWithheld(e.target.value); clear(); }} /></label>
        <label className="grid gap-1 text-sm">Status PTKP<select className={field} required value={ptkp} onChange={e => { setPtkp(e.target.value as PtkpStatus | ""); clear(); }}>
          <option value="">Pilih status</option>{Object.keys(PTKP_CATEGORIES).map(key => <option key={key} value={key}>{key}</option>)}</select></label>
      </div>
      <label className="flex items-start gap-2 text-sm"><input type="checkbox" required checked={confirmed} onChange={e => { setConfirmed(e.target.checked); clear(); }} />Kondisi pegawai sesuai cakupan simulasi ini.</label>
      <button className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white" type="submit">Hitung estimasi</button>
    </form>
    {error && <p role="alert" className="mt-3 text-sm text-red-600">{error}</p>}
    {result && <div role="status" className="mt-3 space-y-1 text-sm"><p>PKP {money(result.taxable)} · PPh setahun {money(result.annualTax)}</p>
      <p className="font-semibold">{result.difference < 0 ? "Selisih lebih potong" : "Sisa estimasi potongan"} {money(Math.abs(result.difference))}</p></div>}
    <p className="mt-2 text-xs text-slate-500">Pegawai yang berhenti di tengah tahun, memiliki pemberi kerja lain, atau menerima fasilitas khusus memerlukan penghitungan tersendiri. Hasil tidak disimpan.</p>
  </details>;
}
