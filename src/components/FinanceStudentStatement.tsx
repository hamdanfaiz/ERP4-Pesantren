import React, { useMemo, useState } from "react";
import { buildFinanceStudentStatement, financeStatementLabels as labels, financeStudentStatementTable } from "../lib/financeStudentStatement";
import { downloadAccountingPdf, downloadAccountingWorkbook } from "../utils/accountingReportExport";

type Bill = Parameters<typeof buildFinanceStudentStatement>[0][number] & { santriName: string };
type Ledger = Parameters<typeof buildFinanceStudentStatement>[1][number];
const money = (n: number) => new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(n);

export function FinanceStudentStatement({ bills, ledger, date, timeZone, unit }: {
  bills: Bill[]; ledger: Ledger[]; date: string; timeZone: string; unit: string;
}) {
  const [subject, setSubject] = useState("");
  const [from, setFrom] = useState(date.slice(0, 7) + "-01");
  const [until, setUntil] = useState(date);
  const [error, setError] = useState("");
  const subjects = useMemo(() => [...new Map(bills.filter(b => b.subjectKey)
    .map(b => [b.subjectKey, b.santriName])).entries()].sort((a, b) => a[1].localeCompare(b[1], "id-ID")), [bills]);
  const name = subjects.find(([key]) => key === subject)?.[1] || "";
  const report = useMemo(() => {
    if (!name) return null;
    try { return buildFinanceStudentStatement(bills, ledger, subject, from, until, date, timeZone); }
    catch { return null; }
  }, [bills, ledger, subject, name, from, until, date, timeZone]);
  async function exportFile(format: "pdf" | "xlsx") {
    if (!report) return;
    const table = financeStudentStatementTable(report, name, subject, from, until, unit);
    try {
      setError("");
      if (format === "pdf") await downloadAccountingPdf(table, "mutasi-tagihan-" + until + ".pdf");
      else downloadAccountingWorkbook(table, "mutasi-tagihan-" + until + ".xlsx");
    } catch { setError("Laporan belum dapat diunduh. Silakan coba kembali."); }
  }
  return <details open className="rounded-xl border border-slate-200 p-4 dark:border-slate-700">
    <summary className="cursor-pointer font-semibold">Mutasi tagihan per santri</summary>
    <div className="mt-3 grid gap-3 sm:grid-cols-3">
      <label className="text-sm">Santri / calon santri<select value={name ? subject : ""} onChange={e => { setSubject(e.target.value); setError(""); }}
        className="mt-1 block w-full rounded-lg border bg-transparent p-2">
        <option value="">Pilih peserta</option>{subjects.map(([key, label]) => <option key={key} value={key}>{label} · {key.slice(-6)}</option>)}
      </select></label>
      <label className="text-sm">Dari<input type="date" value={from} max={until} onChange={e => { setFrom(e.target.value); setError(""); }}
        className="mt-1 block w-full rounded-lg border bg-transparent p-2" /></label>
      <label className="text-sm">Sampai<input type="date" value={until} min={from} max={date} onChange={e => { setUntil(e.target.value); setError(""); }}
        className="mt-1 block w-full rounded-lg border bg-transparent p-2" /></label>
    </div>
    {name && (report ? <>
      <p className="mt-3 text-sm">Saldo awal {money(report.opening)} · Tagihan {money(report.charges)} · Penerimaan {money(report.payments)} · Pembebasan {money(report.waivers)}</p>
      <p className="mt-1 font-semibold">Saldo akhir {money(report.closing)}</p>
      <div className="mt-3 overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr>
        {["Tanggal", "Jenis", "Keterangan", "Kuitansi", "Tagihan", "Pengurang", "Saldo"].map(h => <th className="p-2" key={h}>{h}</th>)}
      </tr></thead><tbody>{report.rows.map((r, i) => <tr key={r.billId + ":" + r.kind + ":" + i}>
        {[r.date, labels[r.kind], r.description, r.receipt || "—", money(r.debit), money(r.credit), money(r.balance)].map((v, j) => <td key={j} className="border-t p-2">{v}</td>)}
      </tr>)}</tbody></table></div>
      {!report.rows.length && <p className="mt-2 text-sm">Tidak ada mutasi pada rentang ini.</p>}
      <div className="mt-3 flex gap-2">{(["pdf", "xlsx"] as const).map(format => <button key={format} type="button"
        onClick={() => void exportFile(format)} className="rounded-lg border px-3 py-2 text-sm">Unduh {format === "pdf" ? "PDF" : "Excel"}</button>)}</div>
    </> : <p role="alert" className="mt-3 text-sm text-red-600">Periksa rentang tanggal dan kecocokan riwayat penerimaan dengan saldo tagihan.</p>)}
    {error && <p role="alert" className="mt-2 text-sm text-red-600">{error}</p>}
  </details>;
}
