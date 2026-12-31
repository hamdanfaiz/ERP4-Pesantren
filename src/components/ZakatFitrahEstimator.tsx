import React, { useState } from "react";
import { toERPUserMessage } from "../utils/userMessages";
import { estimateZakatFitrah } from "../lib/zakatFitrahEstimate";

const field = "rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100";
export function ZakatFitrahEstimator({ onPrepare }: { onPrepare?: (amount: string) => void }) {
  const [people, setPeople] = useState(""), [rate, setRate] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [total, setTotal] = useState(""), [error, setError] = useState("");
  const clear = () => { setTotal(""); setError(""); };
  return <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-slate-900">
    <h2 className="font-semibold">Simulasi Zakat Fitrah</h2>
    <p className="text-sm text-slate-500">Hitung perkiraan dalam rupiah menggunakan nilai per jiwa yang ditetapkan amil untuk wilayah dan periode terkait.</p>
    <form className="flex flex-wrap items-end gap-3" onSubmit={event => {
      event.preventDefault(); clear();
      try { setTotal(estimateZakatFitrah(people, rate, confirmed)); }
      catch (e) { setError(toERPUserMessage(e, "Simulasi belum dapat dihitung.")); }
    }}>
      <label className="grid gap-1 text-sm">Jumlah jiwa<input className={field} inputMode="numeric" required pattern="[0-9]{1,7}" value={people} onChange={e => { clear(); setPeople(e.target.value); }} /></label>
      <label className="grid gap-1 text-sm">Nilai per jiwa (Rp)<input className={field} inputMode="numeric" required pattern="[0-9]{1,14}" value={rate} onChange={e => { clear(); setRate(e.target.value); }} /></label>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" required checked={confirmed} onChange={e => { clear(); setConfirmed(e.target.checked); }} />Nilai telah ditetapkan amil setempat</label>
      <button type="submit" className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white">Hitung</button>
    </form>
    {error && <p role="alert" className="text-sm text-rose-600">{error}</p>}
    {total && <div role="status" className="space-y-2 rounded-lg border border-emerald-700/30 p-3 text-sm">
      <p>Estimasi zakat Rp {BigInt(total).toLocaleString("id-ID")}</p>
      {onPrepare && <button type="button" className="rounded-lg border border-emerald-600 px-3 py-2 text-emerald-700 dark:text-emerald-300" onClick={() => onPrepare(total)}>Siapkan pencatatan</button>}
    </div>}
    <p className="text-xs text-slate-500">Simulasi ini untuk pembayaran uang. Penerimaan belum dicatat sampai formulir transaksi disimpan.</p>
  </section>;
}
