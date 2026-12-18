import React, { useState } from "react";
import { annualPayrollReport, type AnnualPayrollLine } from "../utils/payrollAnnualReport";
import { downloadAccountingPdf, downloadAccountingWorkbook } from "../utils/accountingReportExport";

export function PayrollAnnualReport({ entity, unit, unitName, request }: {
  entity: string; unit: string; unitName: string;
  request: (path: string, body?: unknown) => Promise<Record<string, any>>;
}) {
  const [year, setYear] = useState(String(new Date().getFullYear()));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function download(format: "pdf" | "xlsx") {
    setBusy(true); setMessage("");
    try {
      const data = await request("payroll-annual?" + new URLSearchParams({ entity, unit, year }));
      const items = data.items as AnnualPayrollLine[];
      if (!Array.isArray(items) || data.year !== Number(year) || data.unitId !== unit) throw new Error("Respons rekap tidak valid.");
      if (!items.length) { setMessage("Belum ada penggajian disetujui pada tahun ini."); return; }
      const table = annualPayrollReport(items, year, unitName);
      const name = "rekap-penggajian-" + year + "." + format;
      if (format === "pdf") await downloadAccountingPdf(table, name);
      else downloadAccountingWorkbook(table, name);
      setMessage("Rekap berhasil diunduh.");
    } catch (e) { setMessage((e as Error).message || "Rekap belum dapat diunduh."); }
    finally { setBusy(false); }
  }
  return <div className="space-y-3 rounded-xl border border-slate-700 p-4">
    <h3 className="font-semibold">Rekap penggajian tahunan</h3>
    <p className="text-sm">Unduh rekap penggajian disetujui untuk unit terpilih.</p>
    <label className="grid gap-1 text-sm">Tahun<input type="number" min="2000" max="9998" value={year}
      className="rounded border border-slate-500 p-2" onChange={e => { setYear(e.target.value); setMessage(""); }} /></label>
    <div className="flex gap-2">{(["pdf", "xlsx"] as const).map(format =>
      <button key={format} className="rounded border border-slate-500 px-3 py-2 disabled:opacity-50"
        disabled={busy || !unit || !/^\d{4}$/.test(year) || Number(year) < 2000 || Number(year) > 9998}
        onClick={() => void download(format)}>Unduh {format === "pdf" ? "PDF" : "Excel"}</button>)}</div>
    {!unit && <p className="text-sm">Pilih unit pada register penggajian terlebih dahulu.</p>}
    {message && <p role="status" className="text-sm">{message}</p>}
  </div>;
}
