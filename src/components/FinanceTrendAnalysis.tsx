import React, { useMemo, useState } from "react";
import { analyzeDashboardFinanceTrend, backtestDashboardCashflowForecast, forecastDashboardCashflow, type DashboardFinanceTrendPoint } from "../utils/dashboardFinanceTrend";
import { downloadAccountingPdf, downloadAccountingWorkbook, type ExportTable } from "../utils/accountingReportExport";

const money = (value: number) => new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(value);
const percent = (value: number) => new Intl.NumberFormat("id-ID", { maximumFractionDigits: 1 }).format(value) + "%";

export function FinanceTrendAnalysis({ points, canExport, timeZone }: { points: DashboardFinanceTrendPoint[]; canExport: boolean; timeZone?: string }) {
  const rows = useMemo(() => points.some(p => p.income || p.expense || p.walletDeposits || p.walletRedemptions)
    ? analyzeDashboardFinanceTrend(points) : [], [points]);
  const [error, setError] = useState("");
  const forecast = useMemo(() => forecastDashboardCashflow(points, new Date(), timeZone), [points, timeZone]);
  const backtest = useMemo(() => backtestDashboardCashflowForecast(points), [points]);
  async function exportFile(format: "pdf" | "xlsx") {
    const backtestNote = backtest
      ? `Uji historis proyeksi tiga bulan: ${backtest.originCount} titik awal, ${backtest.scoredComparisons} perbandingan prediksi-hasil bulanan, rata-rata galat ${money(backtest.meanAbsoluteError)} per bulan; pembanding rata-rata tiga bulan ${money(backtest.trailingAverageBaselineError)}. ${backtest.horizons.map(item => `Jarak ${item.monthsAhead} bulan: rata-rata galat ${money(item.meanAbsoluteError)}, pembanding ${money(item.trailingAverageBaselineError)}.`).join(" ")}`
      : "Uji historis proyeksi tiga bulan belum dihitung karena histori belum memenuhi syarat.";
    const table: ExportTable = {
      title: "Analisis Tren Arus Kas", subtitle: "Bulan yang sudah berakhir",
      notes: `Sumber: jurnal Keuangan yang sudah terposting. Arus kas bersih = pendapatan + titipan masuk − pengeluaran; bukan saldo bank. Bulan berjalan tidak disertakan. Perlu ditinjau jika arus kas negatif atau selisih terhadap rata-rata tiga bulan sebelumnya mencapai 20%. ${backtestNote} Rata-rata galat menggambarkan hasil historis, bukan jaminan atau tingkat keyakinan.`,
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
    {latest && <p className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs leading-5 text-slate-600 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-300">
      Sumber data: jurnal Keuangan yang sudah terposting. Cakupan aktual: {rows[0]?.month}–{latest.month} ({rows.length} bulan); bulan berjalan tidak dihitung. Arus kas bersih dihitung dari pendapatan + titipan masuk − pengeluaran, sehingga bukan saldo bank.
    </p>}
    <div className="space-y-2 rounded-lg border border-slate-200 p-3 dark:border-slate-700">
      <h3 className="font-semibold">Proyeksi arus kas tiga bulan</h3>
      {forecast ? <>
        <p className="text-sm text-slate-500">Metode {forecast.method === "linear" ? "tren linear" : "rata-rata tiga bulan"} untuk proyeksi berikutnya dipilih dari perbandingan pada {forecast.validationCount} bulan ({forecast.validationStartMonth}–{forecast.validationEndMonth}). Simulasi walk-forward, yang saat memilih metode hanya memakai galat dari bulan sebelumnya, menghasilkan MAE {money(forecast.meanAbsoluteError)} per bulan; baseline rata-rata tiga bulan menghasilkan {money(forecast.baselineError)}. Model memakai {forecast.historyMonths} bulan data ({forecast.historyStartMonth}–{forecast.historyEndMonth}).</p>
        <div className="grid gap-2 sm:grid-cols-3">{forecast.forecasts.map(p => <div key={p.month} className="rounded-lg bg-slate-100 p-3 dark:bg-slate-800"><p className="text-xs text-slate-500">{p.month}</p><p className="font-semibold">{money(p.netCashflow)}</p></div>)}</div>
        <p className="text-xs text-slate-500">Perkiraan berdasarkan riwayat arus kas. Perubahan kebijakan dan musim dapat memengaruhi hasil.</p>
        <p className="text-xs text-slate-500">MAE adalah rerata galat pada periode historis yang divalidasi, bukan persentase keyakinan atau jaminan hasil mendatang. Tinjau proyeksi bersama konteks lembaga sebelum mengambil keputusan.</p>
      </> : <p className="text-sm text-slate-500">Proyeksi memerlukan sedikitnya enam bulan lengkap berturut-turut dan data hingga bulan terakhir yang telah berakhir.</p>}
    </div>
    <div className="space-y-2 rounded-lg border border-slate-200 p-3 dark:border-slate-700">
      <h3 className="font-semibold">Uji historis proyeksi tiga bulan</h3>
      {backtest ? <>
        <p className="text-sm text-slate-500">Proyeksi diuji ulang dari {backtest.originCount} titik awal historis dan menghasilkan {backtest.scoredComparisons} perbandingan prediksi dengan realisasi bulanan lembaga ini. Jendela pengujian dapat saling tumpang tindih. Rata-rata galat proyeksi {money(backtest.meanAbsoluteError)} per bulan; pembanding rata-rata tiga bulan {money(backtest.trailingAverageBaselineError)}. Angka ini menggambarkan galat historis, bukan jaminan atau tingkat keyakinan.</p>
        <div className="grid gap-2 sm:grid-cols-3" aria-label="Galat historis per jarak proyeksi">
          {backtest.horizons.map(item => <div key={item.monthsAhead} className="rounded-lg bg-slate-100 p-3 text-sm dark:bg-slate-800">
            <p className="text-xs text-slate-500">{item.monthsAhead} bulan ke depan</p>
            <p className="mt-1 font-semibold">{money(item.meanAbsoluteError)}</p>
            <p className="mt-1 text-xs text-slate-500">Baseline: {money(item.trailingAverageBaselineError)}</p>
          </div>)}
        </div>
      </> : <p className="text-sm text-slate-500">Uji historis memerlukan sedikitnya sembilan bulan lengkap berturut-turut agar proyeksi dapat dibandingkan dengan tiga bulan hasil sesudahnya.</p>}
    </div>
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
