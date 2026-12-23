import React from "react";
import { financialReportVisuals, financialVisualSource, monthlyAccountingActivity, monthlyActivityChart, formatAccountingMonth, compactAccountingRupiah, formatVisualRupiah, type FinancialVisual, type FinancialVisualSource, type ReportVisualSeries, type VisualSourceEntry } from "../utils/accountingReportVisuals";

function VisualPanel({ title, series, formatAmount, canTrace, onTrace }: {
  title: string; series: ReportVisualSeries | null; formatAmount: (value: string) => string;
  canTrace: (label: string, amount: string) => boolean; onTrace: (label: string) => void;
}) {
  if (!series) return null;
  return <figure className="space-y-3 rounded-xl border border-slate-200 p-4 dark:border-slate-700">
    <figcaption className="font-semibold">{title}</figcaption>
    <div className="space-y-3">
      {series.points.map(point => <div key={point.label} className="space-y-1 text-sm">
        <div className="flex flex-wrap justify-between gap-x-3 gap-y-1">
          <span>{point.label}</span><span className="font-semibold tabular-nums">{formatAmount(point.amount)}</span>
        </div>
        <div aria-hidden="true" className="relative h-2.5 overflow-hidden rounded bg-slate-100 dark:bg-slate-800">
          <span className={`absolute inset-y-0 rounded ${point.amount.startsWith("-") ? "bg-rose-600" : "bg-emerald-600"}`}
            style={{ left: `${point.left}%`, width: `${point.width}%` }} />
          {series.zero > 0 && series.zero < 100 &&
            <span className="absolute inset-y-0 w-px bg-slate-500" style={{ left: `${series.zero}%` }} />}
        </div>
        {canTrace(point.label, point.amount) && <button type="button" className="text-xs font-medium text-emerald-700 underline dark:text-emerald-300"
          onClick={() => onTrace(point.label)} aria-label={`Lihat rincian ${point.label}`}>Lihat rincian</button>}
      </div>)}
    </div>
  </figure>;
}

export function FinancialComparisonVisual({ visual }: { visual: FinancialVisual | null }) {
  if (!visual) return <p className="text-sm text-slate-500">Tidak ada perubahan saldo pada akun yang dibandingkan.</p>;
  return <div className="space-y-1"><VisualPanel {...visual} formatAmount={formatVisualRupiah} canTrace={() => false} onTrace={() => {}} />
    <p className="text-xs text-slate-500">Hingga 8 perubahan absolut terbesar. Selisih adalah saldo utama dikurangi saldo pembanding.</p></div>;
}

export function FinancialReportVisuals({ report, formatAmount, onAccount }: {
  report: FinancialVisualSource; formatAmount: (value: string) => string; onAccount?: (entry: VisualSourceEntry) => void;
}) {
  const [selection, setSelection] = React.useState<{ panel: string; label: string } | null>(null);
  const [selectedMonth, setSelectedMonth] = React.useState("");
  const detailRef = React.useRef<HTMLElement>(null);
  React.useEffect(() => { if (selection && detailRef.current) detailRef.current.focus(); }, [selection]);
  if (!Array.isArray(report.rows) || !report.rows.length) {
    return <p className="text-sm text-slate-600 dark:text-slate-300">Belum ada akun terpetakan dalam laporan ini.</p>;
  }
  const activity = monthlyAccountingActivity(report);
  const chart = activity ? monthlyActivityChart(activity) : null;
  const monthIndex = activity ? Math.max(0, activity.findIndex(p => p.month === selectedMonth)) : 0;
  const activeIndex = activity && !activity.some(p => p.month === selectedMonth) ? activity.length - 1 : monthIndex;
  const activeMonth = activity?.[activeIndex];
  const panels = financialReportVisuals(report);
  const selectedPoint = panels.find(p => p.title === selection?.panel)?.series.points.find(p => p.label === selection?.label);
  const detail = selection && selectedPoint ? financialVisualSource(report, selection.panel, selection.label, selectedPoint.amount) : null;
  return <section aria-label="Ringkasan visual laporan" className="space-y-2">
    <div className="grid gap-3 md:grid-cols-2">
      {panels.map(panel => <VisualPanel key={panel.title} {...panel} formatAmount={formatAmount}
        canTrace={(label, amount) => Boolean(financialVisualSource(report, panel.title, label, amount))}
        onTrace={label => setSelection({ panel: panel.title, label })} />)}
    </div>
    {detail && <section ref={detailRef} tabIndex={-1} aria-label="Rincian sumber ringkasan" className="space-y-3 rounded-xl border border-slate-300 p-4 dark:border-slate-700">
      <header className="flex flex-wrap items-center justify-between gap-2"><h4 className="font-semibold">Rincian · {detail.title}</h4>
        <button type="button" className="text-sm underline" onClick={() => setSelection(null)}>Tutup rincian</button></header>
      <p className="text-sm">{detail.basis} · Total {formatAmount(detail.total)}</p>
      {!detail.entries.length && <p className="text-sm">Tidak ada kontribusi pada cakupan ini.</p>}
      <ul className="divide-y divide-slate-300 dark:divide-slate-700">{detail.entries.map(entry => <li key={entry.key} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
        <span>{entry.journal ? `Jurnal ${entry.journal} · ${entry.label}` : entry.label}</span><span className="tabular-nums">{formatAmount(entry.amount)}</span>
        {entry.account && onAccount && <button type="button" className="underline" onClick={() => onAccount(entry)}>Lihat jurnal</button>}
      </li>)}</ul>
    </section>}
    {chart && activity && <figure className="space-y-3 rounded-xl border border-slate-200 p-4 dark:border-slate-700">
      <figcaption className="font-semibold">Penghasilan dan beban bulanan</figcaption>
      <div className="flex flex-wrap gap-4 text-sm"><span className="text-emerald-700 dark:text-emerald-300">● Penghasilan</span>
        <span className="text-blue-700 dark:text-blue-300">● Beban</span></div>
      <div className="grid grid-cols-[minmax(4.5rem,auto)_minmax(0,1fr)] gap-x-2">
        <div className="relative h-40" aria-hidden="true">
          {chart.ticks.map(tick => <span key={tick.amount} className="absolute right-0 -translate-y-1/2 whitespace-nowrap text-[10px] text-slate-600 dark:text-slate-300"
            style={{ top: tick.y / 2 + "%" }}>{compactAccountingRupiah(tick.amount)}</span>)}
        </div>
        <div className="min-w-0">
          <svg viewBox="0 0 1000 200" role="img" aria-label="Tren penghasilan dan beban per bulan. Rincian tersedia pada tabel."
            className="h-40 w-full" preserveAspectRatio="none">
            {chart.ticks.map(tick => <line key={tick.amount} x1="20" x2="980" y1={tick.y} y2={tick.y}
              stroke="currentColor" opacity={tick.amount === "0" ? "0.5" : "0.15"} vectorEffect="non-scaling-stroke" />)}
            {chart.dots[activeIndex] && <line x1={chart.dots[activeIndex].x} x2={chart.dots[activeIndex].x} y1="20" y2="180"
              stroke="currentColor" opacity="0.3" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />}
            <polyline points={chart.income} fill="none" stroke="#059669" strokeWidth="3" vectorEffect="non-scaling-stroke" />
            <polyline points={chart.expense} fill="none" stroke="#2563eb" strokeWidth="3" vectorEffect="non-scaling-stroke" />
            {chart.dots.map((p, i) => <g key={i}><circle cx={p.x} cy={p.income} r={i === activeIndex ? 6 : 4} fill="#059669" />
              <circle cx={p.x} cy={p.expense} r={i === activeIndex ? 6 : 4} fill="#2563eb" /></g>)}
          </svg>
          <div className="relative h-5 text-[10px] text-slate-600 dark:text-slate-300" aria-hidden="true">
            {chart.labels.map((tick, i) => <span key={tick.month} className="absolute whitespace-nowrap"
              style={{ left: tick.x / 10 + "%", transform: chart.labels.length === 1 ? "translateX(-50%)" :
                i === 0 ? undefined : i === chart.labels.length - 1 ? "translateX(-100%)" : "translateX(-50%)" }}>
              {formatAccountingMonth(tick.month, true)}</span>)}
          </div>
        </div>
      </div>
      <label className="flex flex-wrap items-center gap-2 text-sm">Bulan laporan
        <select aria-label="Bulan laporan" className="rounded-lg border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-900"
          value={activeMonth?.month || ""} onChange={event => setSelectedMonth(event.target.value)}>
          {activity.map(p => <option key={p.month} value={p.month}>{formatAccountingMonth(p.month)}</option>)}
        </select>
      </label>
      {activeMonth && <p role="status" className="text-sm tabular-nums">{formatAccountingMonth(activeMonth.month)} · Penghasilan {formatAmount(activeMonth.income)}
        {" · "}Beban {formatAmount(activeMonth.expense)} · Selisih {formatAmount(activeMonth.net)}</p>}
      {!activity.some(p => p.lines > 0) && <p className="text-sm text-slate-500">Belum ada jurnal terposting untuk penghasilan atau beban pada cakupan ini.</p>}
      <details><summary className="cursor-pointer text-sm font-medium">Rincian bulanan</summary>
        <div className="overflow-x-auto"><table className="w-full text-left text-sm tabular-nums">
          <thead><tr>{["Bulan", "Penghasilan", "Beban", "Selisih"].map(h => <th key={h} className="p-2">{h}</th>)}</tr></thead>
          <tbody>{activity.map(p => <tr key={p.month} className="border-t border-slate-200 dark:border-slate-700">
            <th scope="row" className="p-2">{p.month.slice(0, 7)}</th><td>{formatAmount(p.income)}</td>
            <td>{formatAmount(p.expense)}</td><td>{formatAmount(p.net)}</td></tr>)}</tbody>
        </table></div>
      </details>
    </figure>}
    {report.monthlyActivity != null && !activity && <p role="status" className="text-sm text-amber-700 dark:text-amber-300">
      Rincian bulanan belum dapat dicocokkan dengan total laporan.
    </p>}
    {!!report.unmapped && <p role="status" className="text-sm text-amber-700 dark:text-amber-300">
      Ringkasan belum lengkap. Ada akun yang belum dipetakan.
    </p>}
    {!!(report.untaggedCash || report.invalidInternal || report.cashReconciled === false) &&
      <p role="status" className="text-sm text-amber-700 dark:text-amber-300">
        Arus kas belum cocok. Periksa klasifikasi dan perpindahan kas internal.
      </p>}
  </section>;
}
