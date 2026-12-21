import React from "react";
import { accountingVisualSeries, cashFlowVisualSeries, type ReportVisualSeries } from "../utils/accountingReportVisuals";

type ReportValues = {
  assets?: unknown; liabilities?: unknown; netAssetsIncludingResult?: unknown;
  periodIncome?: unknown; periodExpense?: unknown; rows?: unknown[];
  profile?: string; unmapped?: number;
  cashFlows?: unknown; untaggedCash?: number; invalidInternal?: number; cashReconciled?: boolean;
};

function VisualPanel({ title, series, formatAmount }: {
  title: string; series: ReportVisualSeries | null; formatAmount: (value: string) => string;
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
      </div>)}
    </div>
  </figure>;
}

export function FinancialReportVisuals({ report, formatAmount }: {
  report: ReportValues; formatAmount: (value: string) => string;
}) {
  if (!Array.isArray(report.rows) || !report.rows.length) {
    return <p className="text-sm text-slate-600 dark:text-slate-300">Belum ada akun terpetakan dalam laporan ini.</p>;
  }
  const equity = report.profile === "sak_emkm" || report.profile === "sak_ep" ? "Ekuitas" : "Aset neto";
  const position = accountingVisualSeries([
    { label: "Aset", amount: report.assets }, { label: "Liabilitas", amount: report.liabilities },
    { label: equity, amount: report.netAssetsIncludingResult },
  ]);
  const incomeValues = [
    { label: "Penghasilan", amount: report.periodIncome }, { label: "Beban", amount: report.periodExpense },
  ];
  const incomeBase = accountingVisualSeries(incomeValues);
  const income = incomeBase ? accountingVisualSeries([...incomeValues, {
    label: equity === "Ekuitas" ? "Laba / rugi" : "Surplus / defisit",
    amount: (BigInt(incomeBase.points[0].amount) - BigInt(incomeBase.points[1].amount)).toString(),
  }]) : null;
  const cashFlow = cashFlowVisualSeries(report.cashFlows);
  return <section aria-label="Ringkasan visual laporan" className="space-y-2">
    <div className="grid gap-3 md:grid-cols-2">
      <VisualPanel title="Posisi keuangan" series={position} formatAmount={formatAmount} />
      <VisualPanel title="Kinerja periode" series={income} formatAmount={formatAmount} />
      <VisualPanel title="Arus kas neto per aktivitas" series={cashFlow} formatAmount={formatAmount} />
    </div>
    {!!report.unmapped && <p role="status" className="text-sm text-amber-700 dark:text-amber-300">
      Ringkasan belum lengkap. Ada akun yang belum dipetakan.
    </p>}
    {!!(report.untaggedCash || report.invalidInternal || report.cashReconciled === false) &&
      <p role="status" className="text-sm text-amber-700 dark:text-amber-300">
        Arus kas belum cocok. Periksa klasifikasi dan perpindahan kas internal.
      </p>}
  </section>;
}
