import React, { useMemo, useState } from "react";
import { buildHistoricalReceivableAging, buildReceivableAging } from "../lib/financeReceivableAging";
import { buildCollectionFollowUp } from "../lib/financeCollectionFollowUp";
import { downloadAccountingPdf, downloadAccountingWorkbook, type ExportTable } from "../utils/accountingReportExport";

type Bill = Parameters<typeof buildReceivableAging>[0][number] & { status?: string };
type Ledger = Parameters<typeof buildHistoricalReceivableAging>[1][number];
const labels = { undated: "Tanpa jatuh tempo", current: "Belum jatuh tempo", d1: "1–30 hari", d31: "31–60 hari", d61: "61–90 hari", d91: "Lebih dari 90 hari" };
const money = (n: number) => new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(n);

export function FinanceReceivableAging({ bills, date, unit, ledger, timeZone }: {
  bills: Bill[]; date: string; unit: string; ledger?: Ledger[]; timeZone?: string;
}) {
  const [error, setError] = useState("");
  const [selectedDate, setSelectedDate] = useState("");
  const reportDate = selectedDate || date;
  const historical = reportDate !== date;
  const report = useMemo(() => {
    try {
      if (historical) {
        if (!ledger || !timeZone) return null;
        return buildHistoricalReceivableAging(bills, ledger, reportDate, date, timeZone);
      }
      return buildReceivableAging(bills, date);
    } catch { return null; }
  }, [bills, date, historical, ledger, reportDate, timeZone]);
  const followUp = useMemo(() => {
    try { return buildCollectionFollowUp(bills.map(bill => ({ ...bill, status: bill.status || "" })), date); }
    catch { return null; }
  }, [bills, date]);
  const table = (): ExportTable => {
    if (!report) throw new Error("Laporan belum tersedia.");
    return {
      title: "Umur Piutang Tagihan", subtitle: reportDate + " · " + unit,
      notes: historical ? "Posisi berdasarkan tanggal penerimaan yang tercatat di buku besar. Tagihan tanpa jatuh tempo ditampilkan terpisah."
        : "Posisi saldo tagihan saat laporan dibuat. Tagihan tanpa tanggal jatuh tempo ditampilkan terpisah.",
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
      if (format === "pdf") await downloadAccountingPdf(table(), "umur-piutang-" + reportDate + ".pdf");
      else downloadAccountingWorkbook(table(), "umur-piutang-" + reportDate + ".xlsx");
    } catch { setError("Laporan belum dapat diunduh. Silakan coba kembali."); }
  };
  const exportFollowUp = async (format: "pdf" | "xlsx") => {
    if (!followUp?.length) return;
    const table: ExportTable = {
      title: "Daftar Tindak Lanjut Tagihan", subtitle: date + " · " + unit,
      notes: "Tagihan lewat jatuh tempo yang belum lunas. Pembayaran yang menunggu verifikasi tidak disertakan.",
      headers: ["Santri / calon santri", "Unit", "Jenis", "Periode", "Jatuh tempo", "Hari lewat", "Saldo (Rp)"],
      rows: followUp.map(row => [{ text: row.santriName }, { text: row.unitName || "—" }, { text: row.type },
        { text: row.period }, { text: row.dueDate || "—" }, { text: String(row.days), numeric: true },
        { text: String(row.outstanding), numeric: true }]),
    };
    try {
      setError("");
      const filename = "tindak-lanjut-tagihan-" + date;
      if (format === "pdf") await downloadAccountingPdf(table, filename + ".pdf");
      else downloadAccountingWorkbook(table, filename + ".xlsx");
    } catch { setError("Laporan belum dapat diunduh. Silakan coba kembali."); }
  };
  return <details open className="rounded-xl border border-slate-200 p-4 dark:border-slate-700">
    <summary className="cursor-pointer font-semibold">Laporan umur piutang</summary>
    {ledger && timeZone && <label className="mt-3 flex flex-wrap items-center gap-2 text-sm">Tanggal posisi
      <input type="date" value={reportDate} max={date} onChange={event => { setError(""); setSelectedDate(event.target.value); }}
        className="rounded-lg border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700" />
    </label>}
    {report ? <>
      <p className="mt-2 text-sm text-slate-500">Posisi {reportDate} · {unit} · Total {money(report.total)}</p>
      <div className="mt-3 grid gap-2 sm:grid-cols-3">{(Object.keys(labels) as (keyof typeof labels)[]).map(key =>
        <div key={key} className="rounded-lg bg-slate-100 p-3 dark:bg-slate-800"><p className="text-xs text-slate-500">{labels[key]}</p><p className="font-semibold">{money(report.buckets[key])}</p></div>)}</div>
      <div className="mt-3 flex gap-2"><button type="button" onClick={() => void exportFile("pdf")} className="rounded-lg border px-3 py-2 text-sm">Unduh PDF</button>
        <button type="button" onClick={() => void exportFile("xlsx")} className="rounded-lg border px-3 py-2 text-sm">Unduh Excel</button></div>
      {!historical && <div className="mt-4 border-t border-slate-200 pt-3 dark:border-slate-700">
        <h3 className="font-semibold">Daftar tindak lanjut</h3>
        {followUp === null ? <p role="alert" className="text-sm text-red-600">Daftar tindak lanjut belum dapat dihitung.</p> : <>
          <p className="mt-1 text-sm text-slate-500">{followUp.length} tagihan lewat jatuh tempo yang dapat ditindaklanjuti.</p>
          <div className="mt-2 flex gap-2">{(["pdf", "xlsx"] as const).map(format => <button key={format} type="button"
            disabled={!followUp.length} onClick={() => void exportFollowUp(format)} className="rounded-lg border px-3 py-2 text-sm disabled:opacity-50">Unduh {format === "pdf" ? "PDF" : "Excel"} tindak lanjut</button>)}</div>
        </>}
      </div>}
    </> : <p role="alert" className="mt-2 text-sm text-red-600">{historical ? "Riwayat penerimaan belum cocok dengan saldo tagihan. Cocokkan riwayat penerimaan dengan saldo tagihan sebelum mengunduh." : "Data piutang belum dapat dihitung dengan aman."}</p>}
    {error && <p role="alert" className="mt-2 text-sm text-red-600">{error}</p>}
  </details>;
}
