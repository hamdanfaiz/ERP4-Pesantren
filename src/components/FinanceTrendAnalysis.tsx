import React, { useMemo, useState } from "react";
import { analyzeDashboardFinanceTrend, type DashboardFinanceTrendPoint } from "../utils/dashboardFinanceTrend";
import { downloadAccountingPdf, downloadAccountingWorkbook, type ExportTable } from "../utils/accountingReportExport";

const money = (value: number) => new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(value);
const percent = (value: number) => new Intl.NumberFormat("id-ID", { maximumFractionDigits: 1 }).format(value) + "%";

export function FinanceTrendAnalysis({ points, canExport }: { points: DashboardFinanceTrendPoint[]; canExport: boolean }) {
  const rows = useMemo(() => points.some(p => p.income || p.expense || p.walletDeposits || p.walletRedemptions)
    ? analyzeDashboardFinanceTrend(points) : [], [points]);
  const [error, setError] = useState("");
  async function exportFile(format: "pdf" | "xlsx") {
    const table: ExportTable = {
      title: "Analisis Tren Arus Kas", subtitle: "Bulan yang sudah berakhir",
      notes: "Perlu ditinjau jika arus kas negatif atau selisih terhadap rata-rata tiga bulan sebelumnya mencapai 20%.",
      headers: ["Bulan", "Pendapatan", "Titipan masuk", "Pengeluaran", "Arus kas bersih", "Rata-rata 3 bulan", "Selisih (%)", "Tinjauan"],
      rows: rows.map(r => [{ text: r.month }, ...[r.income, r.walletDeposits, r.expense, r.netCashflow].map(n => ({ text: String(n), numeric: true })),
        { text: r.priorThreeMonthAverage === null ? "—" : String(Math.round(r.priorThreeMonthAverage)), numeric: r.priorThreeMonthAverage !== null },
        { text: r.variancePercent === null ? "—" : percent(r.variancePercent) }, { text: r.review ? "Perlu ditinjau" : "—" }]),
    };
    try {
      setError("");
      if (format === "pdf") await downloadAccountingPdf(table, "analisis-arus-kas.pdf");
      else downloadAccountingWorkbook(table, "analisis-arus-kas.xlsx");
    } catch { setError("Laporan belum dapat diunduh. Silakan coba kembali."); }
  }
  const latest = rows[rows.length - 1];
  return <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
    <h2 className="font-semibold text-slate-900 dark:text-white">Analisis perubahan arus kas</h2>
    <p className="text-sm text-slate-500">Membandingkan bulan yang sudah berakhir dengan bulan sebelumnya dan rata-rata tiga bulan sebelumnya. Tinjau perubahan 20% atau arus kas negatif.</p>
    {latest ? <>
      <div className="rounded-lg bg-slate-100 p-3 text-sm dark:bg-slate-800">
        <p className="font-semibold">{latest.month} · {money(latest.netCashflow)}</p>
        <p className="mt-1 text-slate-600 dark:text-slate-300">{latest.review ? "Perlu ditinjau" : "Tidak ada penanda tinjauan"} · {latest.change === null ? "Perbandingan bulan sebelumnya belum tersedia" : "Perubahan " + money(latest.change)}</p>
      </div>
      <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="text-xs text-slate-500">
        <th className="p-2">Bulan</th><th className="p-2">Arus kas</th><th className="p-2">Rata-rata 3 bulan</th><th className="p-2">Selisih</th><th className="p-2">Tinjauan</th>
      </tr></thead><tbody>{[...rows].reverse().map(r => <tr key={r.month} className="border-t border-slate-200 dark:border-slate-800">
        <td className="p-2">{r.month}</td><td className="p-2">{money(r.netCashflow)}</td>
        <td className="p-2">{r.priorThreeMonthAverage === null ? "—" : money(r.priorThreeMonthAverage)}</td>
        <td className="p-2">{r.variancePercent === null ? "—" : percent(r.variancePercent)}</td><td className="p-2">{r.review ? "Perlu ditinjau" : "—"}</td>
      </tr>)}</tbody></table></div>
      {canExport && <div className="flex gap-2">{(["pdf", "xlsx"] as const).map(format => <button key={format} type="button"
        onClick={() => void exportFile(format)} className="rounded-lg border px-3 py-2 text-sm">Unduh {format === "pdf" ? "PDF" : "Excel"}</button>)}</div>}
    </> : <p className="text-sm text-slate-500">Belum ada bulan lengkap untuk dianalisis.</p>}
    {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
  </section>;
}
