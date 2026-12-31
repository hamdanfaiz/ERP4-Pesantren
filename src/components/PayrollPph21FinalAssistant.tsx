import React, { useEffect, useState } from "react";
import { toERPUserMessage } from "../utils/userMessages";
import { estimateAnnualPph21, PTKP_CATEGORIES, type PtkpStatus } from "../lib/pph21MonthlyEstimate";

export function PayrollPph21FinalAssistant({ employees, selectedIds, month, onApply }: {
  employees: Array<{ id: string; full_name: string; employee_number: string }>;
  selectedIds: string[]; month: string; onApply: (employeeId: string, tax: string) => void;
}) {
  const [employee, setEmployee] = useState("");
  const [net, setNet] = useState("");
  const [withheld, setWithheld] = useState("");
  const [ptkp, setPtkp] = useState<PtkpStatus | "">("");
  const [confirmed, setConfirmed] = useState(false);
  const [result, setResult] = useState<ReturnType<typeof estimateAnnualPph21> | null>(null);
  const [error, setError] = useState("");
  const clear = () => { setResult(null); setConfirmed(false); setError(""); };
  useEffect(() => { setEmployee(""); setNet(""); setWithheld(""); setPtkp(""); setResult(null); setConfirmed(false); setError(""); }, [month]);
  const field = "rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950";
  const valid = month.endsWith("-12") && selectedIds.includes(employee) && !!ptkp && confirmed
    && /^\d{1,14}$/.test(net) && /^\d{1,14}$/.test(withheld);
  function calculate() {
    setResult(null); setError("");
    if (!valid || !ptkp) return;
    try { setResult(estimateAnnualPph21(Number(net), ptkp, Number(withheld), confirmed)); }
    catch (e) { setError(toERPUserMessage(e, "Estimasi belum dapat dihitung.")); }
  }
  if (!/^\d{4}-12$/.test(month)) return null;
  return <details className="rounded-lg border border-slate-300 p-3 dark:border-slate-700">
    <summary className="cursor-pointer font-semibold">Bantuan PPh 21 masa terakhir</summary>
    <p className="my-2 text-sm">Untuk pegawai tetap dalam negeri dengan satu pemberi kerja selama setahun penuh tanpa fasilitas khusus. Masukkan neto setahun setelah pengurang yang sah dan potongan sebelum Desember.</p>
    <div className="flex flex-wrap items-end gap-3">
      <label className="grid gap-1 text-sm">Pegawai<select className={field} value={employee} onChange={e => { setEmployee(e.target.value); clear(); }}>
        <option value="">Pilih pegawai</option>{employees.filter(e => selectedIds.includes(e.id)).map(e => <option key={e.id} value={e.id}>{e.employee_number} · {e.full_name}</option>)}</select></label>
      <label className="grid gap-1 text-sm">Neto setahun (Rp)<input className={field} inputMode="numeric" value={net} onChange={e => { setNet(e.target.value); clear(); }} /></label>
      <label className="grid gap-1 text-sm">PPh dipotong sebelumnya (Rp)<input className={field} inputMode="numeric" value={withheld} onChange={e => { setWithheld(e.target.value); clear(); }} /></label>
      <label className="grid gap-1 text-sm">PTKP<select className={field} value={ptkp} onChange={e => { setPtkp(e.target.value as PtkpStatus | ""); clear(); }}>
        <option value="">Pilih status</option>{Object.keys(PTKP_CATEGORIES).map(k => <option key={k} value={k}>{k}</option>)}</select></label>
    </div>
    <label className="my-3 flex gap-2 text-sm"><input type="checkbox" checked={confirmed} onChange={e => { setConfirmed(e.target.checked); setResult(null); setError(""); }} />
      Cakupan pegawai, PTKP, neto dan potongan sebelumnya telah diperiksa.</label>
    <button type="button" className={field} disabled={!valid} onClick={calculate}>Hitung estimasi</button>
    {error && <p role="alert">{error}</p>}
    {result && <div className="mt-3 space-y-2 text-sm" role="status">
      <p>PKP Rp {result.taxable.toLocaleString("id-ID")} · PPh setahun Rp {result.annualTax.toLocaleString("id-ID")}</p>
      <p>{result.difference < 0 ? "Lebih potong untuk ditinjau" : "Sisa estimasi potongan"} Rp {Math.abs(result.difference).toLocaleString("id-ID")}</p>
      {result.difference >= 0 ? <button type="button" className={field} disabled={!selectedIds.includes(employee)} onClick={() => {
        if (selectedIds.includes(employee)) { onApply(employee, String(result.difference)); clear(); }
      }}>Terapkan ke potongan pajak</button> : <p>Pengembalian lebih potong perlu diproses terpisah setelah pemeriksaan.</p>}
    </div>}
  </details>;
}
