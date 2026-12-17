import React, { useMemo, useState } from "react";
import { buildReceivableAging } from "../lib/financeReceivableAging";
import { downloadAccountingPdf, downloadAccountingWorkbook, type ExportTable } from "../utils/accountingReportExport";

type Bill = Parameters<typeof buildReceivableAging>[0][number];
const labels = { undated: "Tanpa jatuh tempo", current: "Belum jatuh tempo", d1: "1–30 hari", d31: "31–60 hari", d61: "61–90 hari", d91: "Lebih dari 90 hari" };
const money = (n: number) => new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(n);

export function FinanceReceivableAging({ bills, date, unit }: { bills: Bill[]; date: string; unit: string }) {
  const [error, setError] = useState("");
  const report = useMemo(() => {
    try { return buildReceivableAging(bills, date); } catch { return null; }
  }, [bills, date]);
  const table = (): ExportTable => {
    if (!report) throw new Error("Laporan belum tersedia.");
    return {
      title: "Umur Piutang Tagihan", subtitle: date + " · " + unit,
      notes: "Posisi saldo tagihan saat laporan dibuat. Tagihan tanpa tanggal jatuh tempo ditampilkan terpisah.",
      headers: ["Santri / calon santri", "Unit", "Jenis", "Periode", "Jatuh tempo", "Hari lewat", "Saldo (Rp)"],
      rows: report.rows.map(r => [{ text: r.santriName }, { text: r.unitName || "—" }, { text: r.type }, { text: r.period },
        { text: r.dueDate || "—" }, { text: r.days === null ? "—" : String(r.days), numeric: r.days !== null },
        { text: String(r.outstanding), numeric: true }]),
      summary: (Object.keys(labels) as (keyof typeof labels)[]).map(key => labels[key] + " · " + money(report.buckets[key])),
    };
  };
  const exportFile = async (format: "pdf" | "xlsx") => {
    try {
      setError("");
      if (format === "pdf") await downloadAccountingPdf(table(), "umur-piutang-" + date + ".pdf");
      else downloadAccountingWorkbook(table(), "umur-piutang-" + date + ".xlsx");
    } catch { setError("Laporan belum dapat diunduh. Silakan coba kembali."); }
  };
  return <details className="m-3 rounded-xl border border-slate-200 p-4 dark:border-slate-700">
    <summary className="cursor-pointer font-semibold">Laporan umur piutang</summary>
    {report ? <>
      <p className="mt-2 text-sm text-slate-500">Posisi {date} · {unit} · Total {money(report.total)}</p>
      <div className="mt-3 grid gap-2 sm:grid-cols-3">{(Object.keys(labels) as (keyof typeof labels)[]).map(key =>
        <div key={key} className="rounded-lg bg-slate-100 p-3 dark:bg-slate-800"><p className="text-xs text-slate-500">{labels[key]}</p><p className="font-semibold">{money(report.buckets[key])}</p></div>)}</div>
      <div className="mt-3 flex gap-2"><button type="button" onClick={() => void exportFile("pdf")} className="rounded-lg border px-3 py-2 text-sm">Unduh PDF</button>
        <button type="button" onClick={() => void exportFile("xlsx")} className="rounded-lg border px-3 py-2 text-sm">Unduh Excel</button></div>
    </> : <p role="alert" className="mt-2 text-sm text-red-600">Data piutang belum dapat dihitung dengan aman.</p>}
    {error && <p role="alert" className="mt-2 text-sm text-red-600">{error}</p>}
  </details>;
}
