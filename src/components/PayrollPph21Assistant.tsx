import React, { useState } from "react";
import { toERPUserMessage } from "../utils/userMessages";
import { estimateMonthlyPph21, PTKP_CATEGORIES, type PtkpStatus } from "../lib/pph21MonthlyEstimate";

export function PayrollPph21Assistant({ employees, selectedIds, onApply }: {
  employees: Array<{ id: string; full_name: string; employee_number: string }>;
  selectedIds: string[]; onApply: (employeeId: string, tax: string) => void;
}) {
  const [employee, setEmployee] = useState("");
  const [gross, setGross] = useState("");
  const [ptkp, setPtkp] = useState<PtkpStatus | "">("");
  const [period, setPeriod] = useState<"" | "regular" | "last">("");
  const [confirmed, setConfirmed] = useState(false);
  const [result, setResult] = useState<ReturnType<typeof estimateMonthlyPph21> | null>(null);
  const [error, setError] = useState("");
  const clear = () => { setResult(null); setError(""); setConfirmed(false); };
  const field = "rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950";
  function calculate() {
    setResult(null); setError("");
    if (!employee || !selectedIds.includes(employee) || !ptkp || !period || !confirmed || !/^\d{1,14}$/.test(gross)) return;
    try { setResult(estimateMonthlyPph21(Number(gross), ptkp, period)); }
    catch (e) { setError(toERPUserMessage(e, "Estimasi belum dapat dihitung.")); }
  }
  return <details className="rounded-lg border border-slate-300 p-3 dark:border-slate-700">
    <summary className="cursor-pointer font-semibold">Bantuan estimasi PPh 21</summary>
    <p className="my-2 text-sm">Untuk pegawai tetap pada masa selain masa pajak terakhir. Masukkan bruto pajak yang telah diperiksa. Nilai ini dapat berbeda dari gaji dalam register.</p>
    <div className="flex flex-wrap items-end gap-3">
      <label className="grid gap-1 text-sm">Pegawai<select className={field} value={employee} onChange={e => { setEmployee(e.target.value); clear(); }}>
        <option value="">Pilih pegawai</option>{employees.filter(e => selectedIds.includes(e.id)).map(e => <option key={e.id} value={e.id}>{e.employee_number} · {e.full_name}</option>)}</select></label>
      <label className="grid gap-1 text-sm">Bruto pajak (Rp)<input className={field} inputMode="numeric" value={gross} onChange={e => { setGross(e.target.value); clear(); }} /></label>
      <label className="grid gap-1 text-sm">PTKP<select className={field} value={ptkp} onChange={e => { setPtkp(e.target.value as PtkpStatus | ""); clear(); }}>
        <option value="">Pilih status</option>{Object.keys(PTKP_CATEGORIES).map(k => <option key={k} value={k}>{k}</option>)}</select></label>
      <label className="grid gap-1 text-sm">Masa pajak<select className={field} value={period} onChange={e => { setPeriod(e.target.value as typeof period); clear(); }}>
        <option value="">Pilih masa</option><option value="regular">Selain masa terakhir</option><option value="last">Masa terakhir</option></select></label>
    </div>
    <label className="my-3 flex gap-2 text-sm"><input type="checkbox" checked={confirmed} onChange={e => { setConfirmed(e.target.checked); setResult(null); setError(""); }} />Status PTKP, bruto pajak dan cakupan pegawai telah diperiksa.</label>
    <button type="button" className={field} disabled={!confirmed || !employee || !selectedIds.includes(employee) || !ptkp || !period || !/^\d{1,14}$/.test(gross)} onClick={calculate}>Hitung estimasi</button>
    {error && <p role="alert">{error}</p>}
    {result && <div className="mt-3 flex flex-wrap items-center gap-3"><p role="status">Kategori {result.category} · Estimasi Rp {result.tax.toLocaleString("id-ID")}</p>
      <button type="button" className={field} disabled={!selectedIds.includes(employee)} onClick={() => { if (selectedIds.includes(employee)) { onApply(employee, String(result.tax)); clear(); } }}>Terapkan ke potongan pajak</button></div>}
    <p className="mt-2 text-xs text-slate-500">Masa terakhir dan fasilitas khusus memerlukan penghitungan tersendiri. Periksa hasil sebelum mengajukan register.</p>
  </details>;
}
