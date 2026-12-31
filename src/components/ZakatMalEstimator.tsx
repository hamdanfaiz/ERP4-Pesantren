import React, { useState } from "react";
import { toERPUserMessage } from "../utils/userMessages";
import { estimateZakatMal, type ZakatMalCategory } from "../lib/zakatMalEstimate";

const field = "rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100";
const rupiah = (v: string) => "Rp " + BigInt(v).toLocaleString("id-ID");
export function ZakatMalEstimator({ onPrepare }: { onPrepare?: (amount: string) => void }) {
  const [category, setCategory] = useState<ZakatMalCategory>("savings");
  const [eligibleValue, setValue] = useState(""), [goldPricePerGram, setPrice] = useState("");
  const [haulConfirmed, setHaul] = useState(false);
  const [result, setResult] = useState<ReturnType<typeof estimateZakatMal> | null>(null);
  const [error, setError] = useState("");
  const clear = () => { setResult(null); setError(""); };
  return <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-slate-900">
    <h2 className="font-semibold">Simulasi Zakat Mal</h2>
    <p className="text-sm text-slate-500">Perkiraan untuk emas, tabungan, dan perdagangan dengan nisab 85 gram emas serta kadar 2,5% setelah haul terpenuhi.</p>
    <form className="flex flex-wrap items-end gap-3" onSubmit={e => {
      e.preventDefault(); clear();
      try { setResult(estimateZakatMal({ category, eligibleValue, goldPricePerGram, haulConfirmed })); }
      catch (err: any) { setError(toERPUserMessage(err, "Permintaan belum dapat diproses. Silakan coba kembali.")); }
    }}>
      <label className="grid gap-1 text-sm">Jenis harta<select className={field} value={category} onChange={e => { clear(); setHaul(false); setCategory(e.target.value as ZakatMalCategory); }}>
        <option value="gold">Emas</option><option value="savings">Tabungan</option><option value="trade">Perdagangan</option>
      </select></label>
      <label className="grid gap-1 text-sm">Nilai harta yang diperhitungkan (Rp)<input required pattern="[0-9]{1,14}" inputMode="numeric" className={field} value={eligibleValue} onChange={e => { clear(); setValue(e.target.value); }} /></label>
      <label className="grid gap-1 text-sm">Harga emas per gram (Rp)<input required pattern="[0-9]{1,14}" inputMode="numeric" className={field} value={goldPricePerGram} onChange={e => { clear(); setPrice(e.target.value); }} /></label>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={haulConfirmed} onChange={e => { clear(); setHaul(e.target.checked); }} />Haul telah terpenuhi</label>
      <button className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white">Hitung</button>
    </form>
    {error && <p role="alert" className="text-rose-600">{error}</p>}
    {result && <div role="status" className="space-y-2 rounded-lg border border-emerald-700/30 p-3 text-sm">
      <p>Nisab {rupiah(result.nisab)}</p>
      <p>{result.status === "below_nisab" ? "Nilai harta belum mencapai nisab." : result.status === "haul_pending" ? "Nisab tercapai. Konfirmasi haul terlebih dahulu." : "Estimasi zakat " + rupiah(result.amount)}</p>
      {result.status === "eligible" && onPrepare && <button type="button" className="rounded-lg border border-emerald-600 px-3 py-2 text-emerald-700 dark:text-emerald-300" onClick={() => onPrepare(result.amount)}>Siapkan pencatatan</button>}
    </div>}
    <p className="text-xs text-slate-500">Gunakan harga emas acuan pada tanggal penilaian dan pastikan harta serta haul sesuai kebijakan amil. Hasil simulasi belum mencatat penerimaan.</p>
  </section>;
}
