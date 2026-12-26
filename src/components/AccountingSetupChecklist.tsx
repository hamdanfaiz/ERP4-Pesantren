import React from "react";
import type { AccountingSetupStep } from "../lib/accountingSetupReadiness";

export function AccountingSetupChecklist({
  steps,
  canManage,
  canOpenJournals,
  onNavigate,
}: {
  steps: AccountingSetupStep[];
  canManage: boolean;
  canOpenJournals: boolean;
  onNavigate: (tab: AccountingSetupStep["tab"]) => void;
}) {
  if (steps.length === 0) return null;
  return <section role="status" aria-labelledby="accounting-setup-title" className="rounded-xl border border-amber-500/40 bg-amber-50 p-4 text-sm text-amber-950 dark:bg-amber-950/20 dark:text-amber-100">
    <h3 id="accounting-setup-title" className="font-semibold">Persiapan data akuntansi</h3>
    <ul className="mt-2 grid gap-3 sm:grid-cols-2">
      {steps.map((step) => {
        const canNavigate = step.tab === "journals" ? canOpenJournals : step.tab !== null && canManage;
        return <li key={step.id} className="rounded-lg border border-amber-900/10 bg-white/70 p-3 dark:border-amber-100/10 dark:bg-slate-950/30">
          <p className="font-semibold">{step.title}</p>
          <p className="mt-1 text-amber-900/80 dark:text-amber-100/80">{step.description}</p>
          {canNavigate && step.tab && <button type="button" className="mt-2 rounded-lg border border-amber-800/30 px-3 py-1.5 font-semibold text-amber-950 hover:bg-amber-100 dark:text-amber-100 dark:hover:bg-amber-900/30" onClick={() => onNavigate(step.tab)}>
            {step.tab === "entities" ? "Buka Badan Hukum" : step.tab === "masters" ? "Buka Bagan Akun" : step.tab === "periods" ? "Buka Periode Fiskal" : "Buka Jurnal"}
          </button>}
          {!canNavigate && <p className="mt-2 text-xs font-medium">{step.tab ? "Hubungi Admin atau pengguna akuntansi berwenang untuk menyiapkan bagian ini." : "Pilih badan hukum pada bagian atas."}</p>}
        </li>;
      })}
    </ul>
  </section>;
}
