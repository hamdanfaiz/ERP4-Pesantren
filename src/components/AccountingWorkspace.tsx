import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { getAccessToken } from "../authSession";
import { useAuth } from "../contexts/AuthContext";
import { toERPUserMessage } from "../utils/userMessages";
import { isRolePermissionAllowed, type UserRole } from "../rbac";
import { pendingMutationIds } from "../utils/pendingMutationId";
import { ERPNotice, ERPLoadingSkeleton } from "./ERPDesignSystem";
import { ERPSectionNavigation } from "./ERPSectionNavigation";
import { StudentSavingsWorkspace } from "./StudentSavingsWorkspace";
import { PayrollRegister } from "./PayrollRegister";
import { FoundationReportingAdvisory } from "./FoundationReportingAdvisory";
import { accountingComparisonVisual, compareAccountingReports, type ReportSnapshot } from "../utils/accountingReportComparison";
import { AccountingFundPeriodReport } from "./AccountingFundPeriodReport";
import { FinancialComparisonVisual, FinancialReportVisuals } from "./FinancialReportVisuals";
import { ReportDownloads } from "./ReportDownloads";
import { useReportLetterhead } from "../hooks/useReportLetterhead";
import { publishAccountingReportUpdate, subscribeAccountingReportUpdates } from "../lib/accountingReportUpdates";
import { accountingReportRefreshDelay } from "../lib/accountingReportRefresh";
import { printReport } from "../utils/printReport";
import { accountingReportCsv, cashFlowSection, comparativeReportTable, financialStatementSections, withAccountingReportPresentation, withAccountingComparisonPresentation, downloadAccountingPdf, downloadAccountingWorkbook, type ExportTable } from "../utils/accountingReportExport";
import { Pph21AnnualEstimator, Pph21MonthlyEstimator } from "./Pph21MonthlyEstimator";
import { Pph23Estimator } from "./Pph23Estimator";
import { PphFinalRentEstimator } from "./PphFinalRentEstimator";
import { PpnEstimator } from "./PpnEstimator";
import { prepareAccountingTaxDraft, type PreparedTaxType } from "../lib/accountingTaxDraft";
import { nonprofitComparativeTable, nonprofitReportTable, nonprofitReports, nonprofitSections, nonprofitReleaseSection, type NonprofitComparisonSnapshot, type NonprofitReport, type NonprofitSnapshot } from "../utils/accountingNonprofitReports";
import { nonprofitCategoryReport, nonprofitCategoryComparativeReport } from "../utils/accountingNonprofitCategories";
import { emkmComparativeTable, emkmReportTable } from "../utils/accountingEmkmReports";
import { compareConsolidations, type ConsolidationReport } from "../utils/accountingConsolidationComparison";
import { privateEntityComparativeTable, privateEntityReport } from "../utils/accountingPrivateEntityReports";
import { prepareAccountingDraftBatch } from "../lib/accountingDraftBatch";
import { planAccountingAccruals } from "../lib/accountingAccrualPlan";
import { planAccountingDonations } from "../lib/accountingDonationPlan";
import { accountingReportPreviewUsable, accountingReportReadiness } from "../lib/accountingReportReadiness";
import { accountingGroup } from "../lib/accountingNavigation";
import { accountingSetupSteps } from "../lib/accountingSetupReadiness";
import { AccountingSetupChecklist } from "./AccountingSetupChecklist";

type Row = Record<string, any>;
type PrepareAccountingReport = (table: ExportTable, fullReport?: boolean) => ExportTable;
type ComparisonPresentation = Parameters<typeof withAccountingComparisonPresentation>[1];
type Snapshot = { entities: Row[]; units: Row[]; accounts: Row[]; funds: Row[]; periods: Row[]; journals: Row[]; trialBalance: Row[]; dimensions: Row[] };
const empty: Snapshot = { entities: [], units: [], accounts: [], funds: [], periods: [], journals: [], trialBalance: [], dimensions: [] };
const field = "rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100";
const button = "rounded-lg bg-emerald-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50";
const panel = "space-y-4 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900";
const kinds: Row[] = [
  { id: "asset", name: "Aset" }, { id: "liability", name: "Liabilitas" },
  { id: "net_asset", name: "Aset neto" }, { id: "income", name: "Penghasilan" }, { id: "expense", name: "Beban" },
];
const money = (n: string | undefined) => {
  if (n == null) return "—";
  const value = String(n);
  const parts = /^(-?)(\d+)(?:\.(\d+))?$/.exec(value);
  if (!parts) return "—";
  const fraction = (parts[3] || "").replace(/0+$/, "");
  return "Rp " + parts[1] + BigInt(parts[2]).toLocaleString("id-ID") + (fraction ? "," + fraction : "");
};
type Column = [label: string, key: string, numeric?: boolean];
function tabularReport(title: string, subtitle: string, columns: Column[], rows: Row[]): ExportTable {
  return { title, subtitle, headers: columns.map(c => c[0]), rows: rows.map(row => columns.map(([, key, numeric]) =>
    ({ text: String(row[key] ?? ""), numeric }))) };
}

function useAccountingExportPermission(permission = "erp.action.export-accounting-reports") {
  const { role, user } = useAuth();
  return Boolean(role && isRolePermissionAllowed(role as UserRole, permission, user?.modulePermissions));
}
async function request(path: string, body?: unknown): Promise<Row> {
  const token = await getAccessToken();
  if (!token) throw new Error("Sesi berakhir. Silakan masuk kembali.");
  const res = await fetch("/api/erp/accounting/" + path, {
    method: body ? "POST" : "GET", headers: { Authorization: "Bearer " + token, ...(body ? { "Content-Type": "application/json" } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const result = await res.json();
  if (!res.ok) throw new Error(toERPUserMessage(result.error, "Data akuntansi belum dapat diproses."));
  if (body && (path === "mutations" || path.endsWith("-mutations"))) {
    const payload = (body as { payload?: { entityId?: unknown } }).payload;
    publishAccountingReportUpdate(payload?.entityId);
  }
  return result;
}
function accountingUserMessage(error: unknown, fallback = "Permintaan belum dapat diselesaikan. Silakan coba kembali.") {
  return toERPUserMessage(error, fallback);
}
function Select({ value, onChange, items, placeholder }: {
  value: string; onChange: (value: string) => void; items: Row[]; placeholder: string;
}) {
  return <select aria-label={placeholder} className={field} value={value} onChange={(e) => onChange(e.target.value)}>
    <option value="">{placeholder}</option>{items.map((x) => <option key={x.id} value={x.id}>{x.code ? x.code + " · " : ""}{x.name}</option>)}
  </select>;
}
export function AccountingWorkspace() {
  const { role, user } = useAuth();
  const can = (id: string) => Boolean(role && isRolePermissionAllowed(role as UserRole, id, user?.modulePermissions));
  const amounts = can("erp.field.accounting-amounts");
  const payrollAccess = amounts && ["hris.tab.payroll", "hris.field.employee-directory", "hris.field.payroll-amounts"].every(can);
  const sppAccess = amounts && can("finance.tab.bills") && can("finance.field.student-billing");
  const donationAccess = amounts && can("donation.tab.transactions") && can("donation.field.donation-amounts")
    && can("donation.field.receipt-identifiers");
  const assetAccess = amounts && can("ga.tab.facilities") && can("ga.field.asset-values");
  const budgetAccess = amounts && ["erp.tab.budget", "erp.field.budget-plans", "erp.field.budget-allocations",
    "erp.field.budget-actuals"].every(can);
  const expenseAccess = amounts && ["finance.tab.expenses", "finance.field.expense-requests", "finance.field.expense-approval"].every(can);
  const inventoryAccess = amounts && ["ga.tab.inventory", "ga.field.inventory-costs", "ga.field.inventory-movements"].every(can);
  const cooperativeAccess = amounts && ["cooperative.tab.transactions", "cooperative.field.transaction-costs",
    "cooperative.tab.wallets", "cooperative.field.wallet-ledger"].every(can);
  const manage = can("erp.action.manage-accounting");
  const create = can("erp.action.create-journal") && amounts;
  const post = can("erp.action.post-journal") && amounts;
  const [data, setData] = useState<Snapshot>(empty);
  const [snapshotLoaded, setSnapshotLoaded] = useState(false);
  const [entity, setEntity] = useState("");
  const [period, setPeriod] = useState("");
  const [tab, setTab] = useState("masters");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [form, setForm] = useState<Record<string, string>>({});
  const [lines, setLines] = useState<Row[]>([{ accountId: "", debit: "", credit: "" }, { accountId: "", debit: "", credit: "" }]);
  const [detail, setDetail] = useState<Row[]>([]);
  const [ledgerAccount, setLedgerAccount] = useState("");
  const [ledger, setLedger] = useState<Row[]>([]);
  const [ledgerMeta, setLedgerMeta] = useState<Row | null>(null);
  const [ledgerExporting, setLedgerExporting] = useState(false);
  const [offset, setOffset] = useState(0);
  const [selectedJournal, setSelectedJournal] = useState("");
  const [journalRows, setJournalRows] = useState<Row[]>([]);
  const [journalOffset, setJournalOffset] = useState(0);
  const [journalSearch, setJournalSearch] = useState("");
  const [journalStatus, setJournalStatus] = useState("");
  const [journalHasMore, setJournalHasMore] = useState(false);
  const [journalLoading, setJournalLoading] = useState(false);
  const [journalError, setJournalError] = useState("");
  const [journalRevision, setJournalRevision] = useState(0);
  const reloadSequence = useRef(0);
  const set = (key: string, value: string) => setForm((old) => ({ ...old, [key]: value }));
  const navigateSection = (id: string) => {
    setTab(id); setForm({}); setNotice(""); setError("");
  };
  const reload = useCallback(async () => {
    const sequence = ++reloadSequence.current;
    setSnapshotLoaded(false);
    const params = new URLSearchParams();
    if (entity) params.set("entity", entity);
    if (period) params.set("period", period);
    const result = await request("snapshot?" + params);
    if (sequence !== reloadSequence.current) return;
    setData(result as Snapshot);
    setSnapshotLoaded(true);
    if (!entity && result.entities?.length) setEntity(current => current || result.entities[0].id);
  }, [entity, period]);
  useEffect(() => {
    let active = true;
    setError("");
    reload().catch((e) => { if (active) setError(accountingUserMessage(e)); });
    return () => { active = false; };
  }, [reload, user?.uid, user?.tenantId]);
  useEffect(() => { setDetail([]); setSelectedJournal(""); setLedger([]); setLedgerMeta(null); setOffset(0); }, [entity, period]);
  useLayoutEffect(() => {
    setJournalRows([]); setJournalOffset(0); setJournalHasMore(false);
    setSelectedJournal(""); setDetail([]);
  }, [entity, period, user?.uid, user?.tenantId]);
  useEffect(() => {
    if (tab !== "journals" || !entity) return;
    let active = true;
    setJournalRows([]); setJournalHasMore(false); setJournalError(""); setJournalLoading(true);
    const timer = window.setTimeout(() => {
      const params = new URLSearchParams({ entity, offset: String(journalOffset), search: journalSearch, status: journalStatus });
      if (period) params.set("period", period);
      request("journals?" + params).then(result => {
        if (active) { setJournalRows(result.rows || []); setJournalHasMore(Boolean(result.hasMore)); }
      }).catch(e => { if (active) setJournalError(accountingUserMessage(e)); })
        .finally(() => { if (active) setJournalLoading(false); });
    }, 250);
    return () => { active = false; window.clearTimeout(timer); };
  }, [tab, entity, period, journalOffset, journalSearch, journalStatus, journalRevision, user?.uid, user?.tenantId]);
  async function mutate(payload: Row) {
    setBusy(true); setError(""); setNotice("");
    try {
      const lease = await pendingMutationIds.acquire("erp:accounting:" + payload.action,
        { tenantId: user?.tenantId, actorId: user?.uid, payload });
      const result = await request("mutations", { requestId: lease.requestId, payload: { ...payload, ...(payload.action === "create_entity" ? {} : { entityId: entity }) } });
      lease.clear();
      setNotice(payload.action === "post_journal" ? "Jurnal berhasil diposting." : "Perubahan berhasil disimpan.");
      setForm({}); setDetail([]); setSelectedJournal("");
      setJournalRevision(v => v + 1);
      if (payload.action === "create_entity") { setEntity(result.id); setPeriod(""); }
      if (payload.action === "create_journal") setLines([{ accountId: "", debit: "", credit: "" }, { accountId: "", debit: "", credit: "" }]);
      await reload();
    } catch (e) { setError(accountingUserMessage(e, "Perubahan belum dapat disimpan.")); }
    finally { setBusy(false); }
  }
  async function journal(id: string) {
    setError(""); setSelectedJournal(id); setDetail([]);
    try { const result = await request("journal?" + new URLSearchParams({ entity, id })); setDetail(result.lines || []); }
    catch (e) { setError(accountingUserMessage(e)); }
  }
  async function loadLedger(start: number) {
    setError("");
    try {
      const params = new URLSearchParams({ entity, account: ledgerAccount, offset: String(start) });
      if (period) params.set("period", period);
      const result = await request("ledger?" + params); setLedger(result.rows || []); setLedgerMeta(result); setOffset(start);
    } catch (e) { setError(accountingUserMessage(e)); }
  }
  async function exportLedger(format: "pdf" | "xlsx") {
    if (!can("erp.action.export-accounting-reports") || !ledgerMeta || !ledgerAccount) return;
    setLedgerExporting(true); setError("");
    try {
      if (ledgerMeta.count > 10000) throw new Error("Pilih periode dengan maksimal 10.000 baris.");
      const rows: Row[] = [];
      for (let n = 0; n < ledgerMeta.count; n += 100) {
        const params = new URLSearchParams({ entity, account: ledgerAccount, offset: String(n) });
        if (period) params.set("period", period);
        const page = await request("ledger?" + params);
        if (page.revision !== ledgerMeta.revision || page.count !== ledgerMeta.count) throw new Error("Buku besar berubah. Muat ulang sebelum ekspor.");
        rows.push(...(page.rows || []));
      }
      if (rows.length !== ledgerMeta.count) throw new Error("Buku besar berubah. Muat ulang sebelum ekspor.");
      const account = data.accounts.find(a => a.id === ledgerAccount);
      const table = tabularReport("Buku besar", [account?.code, account?.name,
        data.periods.find(p => p.id === period)?.name || "Semua periode"].filter(Boolean).join(" · "),
      [["Tanggal", "journal_date"], ["Nomor", "number"], ["Uraian", "description"], ["Debit", "debit", true],
        ["Kredit", "credit", true], ["Saldo debit bersih", "balance", true]], rows);
      table.summary = ["Saldo awal debit bersih " + money(ledgerMeta.opening), "Saldo akhir debit bersih " + money(ledgerMeta.closing)];
      if (format === "pdf") await downloadAccountingPdf(table, "buku-besar.pdf");
      else downloadAccountingWorkbook(table, "buku-besar.xlsx");
    } catch (e) { setError(accountingUserMessage(e)); } finally { setLedgerExporting(false); }
  }
  const input = (key: string, label: string, type = "text") => <label className="grid gap-1 text-sm">{label}
    <input className={field} type={type} value={form[key] || ""} onChange={(e) => set(key, e.target.value)} /></label>;
  const submit = (action: string, extra: Row = {}) => <button className={button} disabled={busy || (action !== "create_entity" && !entity)}
    onClick={() => mutate({ action, ...form, ...extra })}>Simpan</button>;
  const updateLine = (i: number, key: string, value: string) => setLines((old) => old.map((l, n) => n === i ? { ...l, [key]: value } : l));
  const postingAccounts = data.accounts.filter((a) => a.active && a.posting_allowed);
  const selectedAccounts = entity ? data.accounts.filter((a) => a.entity_id === entity) : [];
  const selectedPostingAccounts = selectedAccounts.filter((a) => a.active && a.posting_allowed);
  const selectedPeriods = entity ? data.periods.filter((p) => p.entity_id === entity) : [];
  const setupSteps = accountingSetupSteps({
    entityCount: data.entities.length,
    hasSelectedEntity: Boolean(entity && data.entities.some((item) => item.id === entity)),
    accountCount: selectedAccounts.length,
    postingAccountCount: selectedPostingAccounts.length,
    periodCount: selectedPeriods.length,
    hasPostedJournal: Boolean(data.trialBalance.length),
  });
  const balance = lines.reduce((acc, l) => {
    const d = String(l.debit || "0"), c = String(l.credit || "0");
    return /^\d{1,14}$/.test(d) && /^\d{1,14}$/.test(c) ? [acc[0] + BigInt(d), acc[1] + BigInt(c)] : acc;
  }, [0n, 0n]);
  return <section className="space-y-4">
    <div className={panel}>
      <h2 className="text-lg font-semibold">Akuntansi</h2>
      <div className="flex flex-wrap gap-3">
        <Select value={entity} onChange={(v) => { setEntity(v); setPeriod(""); setForm({}); }} items={data.entities} placeholder="Pilih badan hukum" />
        <Select value={period} onChange={setPeriod} items={data.periods} placeholder="Semua periode" />
        <button className={field} onClick={() => reload().catch((e) => setError(accountingUserMessage(e)))}>Muat ulang</button>
      </div>
    </div>
    {snapshotLoaded && <AccountingSetupChecklist steps={setupSteps} canManage={manage} canOpenJournals={amounts}
      onNavigate={(next) => { if (next) navigateSection(next); }} />}
    <ERPSectionNavigation label="Bagian Akuntansi" value={tab} onChange={navigateSection}
      items={[{ id: "masters", label: "Bagan Akun" }, ...(manage ? [{ id: "entities", label: "Badan Hukum" }] : []),
        { id: "periods", label: "Periode Fiskal" }, { id: "funds-master", label: "Dana" },
        { id: "dimensions-master", label: "Pusat Biaya & Proyek" }, ...(manage ? [{ id: "unit-links", label: "Relasi Unit" }] : []),
        { id: "journals", label: "Jurnal" },
        ...(amounts ? [{ id: "balance", label: "Neraca Saldo" }, { id: "ledger", label: "Buku Besar" }, { id: "reports", label: "Laporan Keuangan" }, { id: "bank", label: "Pencocokan Bank" }] : []),
        ...(amounts ? [{ id: "dimensions", label: "Laporan Pusat Biaya & Proyek" }] : []),
        ...(amounts && can("erp.field.consolidation-data") ? [{ id: "consolidation", label: "Konsolidasi" }] : []),
        ...(amounts ? [{ id: "presentation", label: "Penyajian PSAK 118" }] : []),
        ...(amounts ? [{ id: "tax", label: "Perpajakan" }] : []),
        ...(payrollAccess ? [{ id: "payroll", label: "Penggajian" }] : []),
        ...(amounts ? [{ id: "payables", label: "Utang Pemasok" }] : []),
        ...(amounts ? [{ id: "funds", label: "Penggunaan Dana" }] : []),
        ...(assetAccess ? [{ id: "assets", label: "Aset Tetap" }] : []),
        ...(budgetAccess ? [{ id: "budget", label: "RKAT vs Buku Besar" }] : []),
        ...(expenseAccess ? [{ id: "expenses", label: "Jurnal Pengeluaran" }] : []),
        ...(inventoryAccess ? [{ id: "inventory", label: "Persediaan Sarana" }] : []),
        ...(cooperativeAccess ? [{ id: "cooperative", label: "Jurnal Koperasi" }] : []),
        ...(sppAccess ? [{ id: "spp", label: "Pratinjau SPP" }] : []),
        ...(sppAccess ? [{ id: "savings", label: "Tabungan Santri" }] : []),
        ...(donationAccess ? [{ id: "donations", label: "Jurnal Donasi" }] : [])].map(item => ({ ...item, group: accountingGroup(item.id) }))}>
    {error && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-rose-800">{error}</p>}
    {notice && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-emerald-800">{notice}</p>}
    {tab === "entities" && manage && <div className={panel}><h3 className="font-semibold">Badan hukum</h3><div className="flex flex-wrap gap-3">
      {input("code", "Kode")}{input("name", "Nama")}{submit("create_entity")}</div></div>}
    {tab === "masters" && <div className="space-y-4">
      <div className={panel}><h3 className="font-semibold">Bagan akun</h3>
        {data.accounts.map((a) => <div key={a.id} className="flex items-center justify-between text-sm">
          <span>{a.code} · {a.name} · {kinds.find((k) => k.id === a.kind)?.name}{!a.active && " · Nonaktif"}</span>
          {manage && <button className={field} disabled={busy} onClick={() => mutate({ action: "set_account_active", id: a.id, active: !a.active })}>{a.active ? "Nonaktifkan" : "Aktifkan"}</button>}
        </div>)}
        {manage && entity && <div className="flex flex-wrap items-end gap-3">
          {input("code", "Kode akun")}{input("name", "Nama akun")}
          <label className="grid gap-1">Klasifikasi<Select value={form.kind || ""} onChange={(v) => set("kind", v)} items={kinds} placeholder="Pilih klasifikasi" /></label>
          <label className="grid gap-1">Saldo normal<Select value={form.normalSide || ""} onChange={(v) => set("normalSide", v)}
            items={[{ id: "debit", name: "Debit" }, { id: "credit", name: "Kredit" }]} placeholder="Pilih saldo" /></label>
          <label className="grid gap-1">Akun induk<Select value={form.parentId || ""} onChange={(v) => set("parentId", v)}
            items={data.accounts.filter((a) => !a.posting_allowed && a.active && a.kind === form.kind)} placeholder="Tanpa induk" /></label>
          <label><input type="checkbox" checked={form.postingAllowed === "true"} onChange={(e) => set("postingAllowed", String(e.target.checked))} /> Dapat diposting</label>
          {submit("create_account", { postingAllowed: form.postingAllowed === "true" })}
        </div>}
      </div>
    </div>}
    {tab === "periods" && <div className={panel}><h3 className="font-semibold">Periode fiskal</h3>
        {data.periods.map((p) => <div key={p.id} className="flex flex-wrap items-center gap-2 text-sm">
          <span>{p.name} · {p.starts_on} – {p.ends_on} · {p.status === "open" ? "Terbuka" : "Ditutup"}</span>
          {((p.status === "open" && can("erp.action.close-period")) || (p.status === "closed" && can("erp.action.reopen-period"))) &&
            <><input className={field} placeholder="Alasan perubahan" value={form["reason-" + p.id] || ""} onChange={(e) => set("reason-" + p.id, e.target.value)} />
            <button className={field} disabled={busy || !form["reason-" + p.id]} onClick={() => mutate({ action: p.status === "open" ? "close_period" : "reopen_period", id: p.id, reason: form["reason-" + p.id] })}>{p.status === "open" ? "Tutup" : "Buka kembali"}</button></>}
        </div>)}
        {manage && entity && <div className="flex flex-wrap items-end gap-3">{input("name", "Nama periode")}{input("startsOn", "Mulai", "date")}{input("endsOn", "Akhir", "date")}{submit("create_period")}</div>}
      </div>}
    {tab === "funds-master" && <div className={panel}><h3 className="font-semibold">Dana</h3>
        {data.funds.map((f) => <p key={f.id}>{f.code} · {f.name} · {f.restriction}</p>)}
        {manage && entity && <div className="flex flex-wrap items-end gap-3">{input("code", "Kode dana")}{input("name", "Nama dana")}
          <label className="grid gap-1">Pembatasan<Select value={form.restriction || ""} onChange={(v) => set("restriction", v)}
            items={[{ id: "unrestricted", name: "Tanpa pembatasan" }, { id: "external", name: "Pembatasan eksternal" }, { id: "unclassified", name: "Belum ditetapkan" }]} placeholder="Pilih pembatasan" /></label>
          {input("terms", "Ketentuan dana")}{submit("create_fund")}</div>}
      </div>}
    {tab === "dimensions-master" && <div className={panel}><h3 className="font-semibold">Pusat biaya dan proyek</h3>
        {(data.dimensions || []).map(d => <p key={d.id}>{d.kind === "cost_center" ? "Pusat biaya" : "Proyek"} · {d.code} · {d.name}</p>)}
        {manage && entity && <div className="flex flex-wrap items-end gap-3">
          <label className="grid gap-1">Jenis<Select value={form.dimensionKind || ""} onChange={v => set("dimensionKind", v)}
            items={[{ id: "cost_center", name: "Pusat biaya" }, { id: "project", name: "Proyek" }]} placeholder="Pilih jenis" /></label>
          {input("code", "Kode")}{input("name", "Nama")}{submit("create_dimension")}
        </div>}
      </div>}
    {tab === "unit-links" && manage && entity && <div className={panel}><h3 className="font-semibold">Hubungkan unit organisasi</h3>
      <Select value={form.unitId || ""} onChange={(v) => set("unitId", v)} items={data.units.filter((u) => !u.entityId)} placeholder="Pilih unit" /> {submit("link_unit")}</div>}
    {tab !== "masters" && tab !== "entities" && !entity && <p className={panel}>Buat atau pilih badan hukum untuk membuka bagian ini.</p>}
    {entity && <>
    {tab === "journals" && <div className="space-y-4">
      {create && entity && <div className={panel}><h3 className="font-semibold">Buat rancangan jurnal</h3>
        <div className="flex flex-wrap items-end gap-3">{input("date", "Tanggal", "date")}{input("description", "Uraian")}
          <label className="grid gap-1">Jenis<Select value={form.kind || ""} onChange={(v) => set("kind", v)}
            items={[{ id: "general", name: "Umum" }, { id: "opening", name: "Saldo awal" }, { id: "adjustment", name: "Penyesuaian" }]} placeholder="Umum" /></label>
        </div>
        {lines.map((l, i) => <div key={i} className="flex flex-wrap items-center gap-2">
          <Select value={l.accountId} onChange={(v) => updateLine(i, "accountId", v)} items={postingAccounts} placeholder="Akun" />
          <Select value={l.unitId || ""} onChange={(v) => updateLine(i, "unitId", v)} items={data.units.filter((u) => u.entityId === entity)} placeholder="Unit (opsional)" />
          <Select value={l.fundId || ""} onChange={(v) => updateLine(i, "fundId", v)} items={data.funds} placeholder="Dana (opsional)" />
          <Select value={l.costCenterId || ""} onChange={v => updateLine(i, "costCenterId", v)}
            items={(data.dimensions || []).filter(d => d.kind === "cost_center")} placeholder="Pusat biaya (opsional)" />
          <Select value={l.projectId || ""} onChange={v => updateLine(i, "projectId", v)}
            items={(data.dimensions || []).filter(d => d.kind === "project")} placeholder="Proyek (opsional)" />
          {["debit", "credit"].map((k) => <input key={k} className={field + " w-32"} inputMode="numeric" placeholder={k === "debit" ? "Debit" : "Kredit"} value={l[k] || ""} onChange={(e) => updateLine(i, k, e.target.value)} />)}
          {lines.length > 2 && <button className={field} onClick={() => setLines((old) => old.filter((_, n) => n !== i))}>Hapus</button>}
        </div>)}
        <p>Debit {money(balance[0].toString())} · Kredit {money(balance[1].toString())}</p>
        <button className={field} disabled={lines.length >= 100} onClick={() => setLines((old) => [...old, { accountId: "", debit: "", credit: "" }])}>Tambah baris</button>{" "}
        {submit("create_journal", { kind: form.kind || "general", lines: lines.map((l) => ({ ...l, debit: l.debit || "0", credit: l.credit || "0" })) })}
      </div>}
      <div className={panel}><h3 className="font-semibold">Daftar jurnal</h3>
        <div className="flex flex-wrap gap-3">
          <input className={field} aria-label="Cari nomor atau uraian jurnal" placeholder="Cari nomor atau uraian jurnal" maxLength={100}
            value={journalSearch} onChange={e => { setJournalSearch(e.target.value); setJournalOffset(0); }} />
          <select className={field} aria-label="Status jurnal" value={journalStatus}
            onChange={e => { setJournalStatus(e.target.value); setJournalOffset(0); }}>
            <option value="">Semua status</option><option value="draft">Rancangan</option><option value="posted">Terposting</option>
          </select>
        </div>
        {journalLoading && <p role="status">Memuat jurnal…</p>}
        {journalError && <p role="alert">{journalError}</p>}
        {!journalLoading && !journalError && !journalRows.length && <p>Jurnal tidak ditemukan.</p>}
        {journalRows.map((j) => <div key={j.id} className="flex flex-wrap items-center gap-2 text-sm">
          <span>{j.number} · {j.journal_date} · {j.description} · {j.status === "posted" ? "Terposting" : "Rancangan"}</span>
          {amounts && <button className={field} onClick={() => journal(j.id)}>Rincian</button>}
          {j.status === "draft" && post && j.created_by !== user?.uid && <button className={button} disabled={busy} onClick={() => mutate({ action: "post_journal", id: j.id })}>Setujui & posting</button>}
          {j.status === "draft" && create && j.created_by === user?.uid && <button className={field} disabled={busy} onClick={() => { if (window.confirm("Batalkan rancangan ini?")) mutate({ action: "discard_journal", id: j.id }); }}>Batalkan</button>}
          {j.status === "posted" && j.kind !== "reversal" && create && <button className={field} onClick={() => { set("reverseId", j.id); setNotice("Isi tanggal dan uraian pembalik pada formulir di bawah."); }}>Buat pembalik</button>}
        </div>)}
        <div className="flex flex-wrap items-center gap-2">
          <button className={field} disabled={journalLoading || journalOffset === 0}
            onClick={() => setJournalOffset(v => Math.max(0, v - 100))}>Sebelumnya</button>
          <span className="text-sm">Halaman {journalOffset / 100 + 1}</span>
          <button className={field} disabled={journalLoading || !journalHasMore}
            onClick={() => setJournalOffset(v => v + 100)}>Berikutnya</button>
        </div>
        {form.reverseId && create && <div className="flex flex-wrap items-end gap-2">{input("date", "Tanggal pembalik", "date")}{input("description", "Alasan pembalikan")}
          <button className={button} disabled={busy} onClick={() => mutate({ action: "reverse_journal", id: form.reverseId, date: form.date, description: form.description })}>Simpan pembalik</button>
          <button className={field} onClick={() => setForm({})}>Batal</button></div>}
        {selectedJournal && detail.map((l) => <p key={l.lineNo} className="text-sm">{l.code} · {l.name} · Debit {money(l.debit)} · Kredit {money(l.credit)}</p>)}
        {can("erp.action.export-accounting-reports") && selectedJournal && !!detail.length && <ReportDownloads filename="rincian-jurnal" table={tabularReport(
          "Rincian jurnal", journalRows.find(j => j.id === selectedJournal)?.number || "Jurnal terpilih",
          [["Kode", "code"], ["Akun", "name"], ["Debit", "debit", true], ["Kredit", "credit", true]], detail)} />}
      </div>
    </div>}
    {tab === "balance" && amounts && <div className={panel}><h3 className="font-semibold">Neraca saldo</h3>
      {data.trialBalance.map((a) => <p key={a.accountId}>{a.code} · {a.name} · Debit {money(a.debit)} · Kredit {money(a.credit)}</p>)}
      {can("erp.action.export-accounting-reports") && !!data.trialBalance.length && <ReportDownloads filename="neraca-saldo" table={tabularReport("Neraca saldo", "Jurnal terposting",
        [["Kode", "code"], ["Akun", "name"], ["Debit", "debit", true], ["Kredit", "credit", true]], data.trialBalance)} />}
      {!data.trialBalance.length && <p>Belum ada jurnal terposting pada periode ini.</p>}</div>}
    {tab === "ledger" && amounts && <div className={panel}><h3 className="font-semibold">Buku besar</h3>
      <Select value={ledgerAccount} onChange={(v) => { setLedgerAccount(v); setLedger([]); setLedgerMeta(null); setOffset(0); }} items={data.accounts} placeholder="Pilih akun" />{" "}
      <button className={button} disabled={!ledgerAccount} onClick={() => loadLedger(0)}>Tampilkan</button>
      {ledger.map((l) => <p key={l.journal_id + ":" + l.line_no}>{l.journal_date} · {l.number} · {l.description} · Debit {money(l.debit)} · Kredit {money(l.credit)}</p>)}
      {!!ledgerMeta && <div className="flex flex-wrap gap-2">
        <span>{ledgerMeta.count} baris · Saldo akhir debit bersih {money(ledgerMeta.closing)}</span>
        {can("erp.action.export-accounting-reports") && <>
          <button className={field} disabled={ledgerExporting} onClick={() => void exportLedger("xlsx")}>Ekspor buku besar Excel</button>
          <button className={field} disabled={ledgerExporting} onClick={() => void exportLedger("pdf")}>Ekspor buku besar PDF</button>
        </>}
      </div>}
      {offset > 0 && <button className={field} onClick={() => loadLedger(Math.max(0, offset - 100))}>Sebelumnya</button>}{" "}
      {ledger.length === 100 && <button className={field} onClick={() => loadLedger(offset + 100)}>Berikutnya</button>}
    </div>}
    {tab === "dimensions" && amounts && <DimensionReport key={entity + ":" + period} entity={entity} period={period}
      dimensions={data.dimensions || []} />}
    {tab === "consolidation" && amounts && can("erp.field.consolidation-data") && entity && <ConsolidationWorkspace key={entity + ":" + period} parent={entity}
      entities={data.entities} accounts={data.accounts} period={data.periods.find(p => p.id === period)} />}
    {tab === "presentation" && amounts && entity && <PresentationReport key={entity} entity={entity} period={period}
      periods={data.periods} accounts={postingAccounts} dimensions={data.dimensions} />}
    {tab === "tax" && amounts && <TaxRegister key={entity + ":" + period} entity={entity}
      period={data.periods.find(p => p.id === period)} />}
    {tab === "spp" && sppAccess && <div className="space-y-4">
      <SppPreview key={"preview-" + entity} entity={entity} accounts={postingAccounts} />
      <SppPosting key={"posting-" + entity} entity={entity} accounts={postingAccounts} onChanged={reload} />
      <SppReconciliation key={"reconciliation-" + entity} entity={entity} />
    </div>}
    {tab === "reports" && amounts && <FinancialReports key={entity} entity={entity} period={period}
      entityName={data.entities.find(e => e.id === entity)?.name || ""}
      accounts={postingAccounts} funds={data.funds} periods={data.periods} units={data.units}
      onOpenJournals={create || post ? () => navigateSection("journals") : undefined} />}
    {tab === "bank" && amounts && <BankReconciliation key={entity} entity={entity} accounts={postingAccounts} />}
    {tab === "payroll" && payrollAccess && <PayrollRegister key={entity} entity={entity} accounts={postingAccounts}
      units={data.units.filter(u => u.entityId === entity)} request={request} onChanged={reload} />}
    {tab === "savings" && sppAccess && <StudentSavingsWorkspace key={entity} entity={entity} accounts={postingAccounts} />}
    {tab === "payables" && amounts && <Payables key={entity} entity={entity} accounts={postingAccounts}
      units={data.units.filter((u) => u.entityId === entity)} funds={data.funds} onChanged={reload} />}
    {tab === "assets" && assetAccess && <FixedAssets key={entity} entity={entity} accounts={postingAccounts} onChanged={reload} />}
    {tab === "budget" && budgetAccess && <BudgetComparison key={entity} entity={entity} accounts={postingAccounts} />}
    {tab === "funds" && amounts && <FundControls key={entity} entity={entity} accounts={postingAccounts} />}
    {tab === "expenses" && expenseAccess && <ExpensePosting key={entity} entity={entity} accounts={postingAccounts}
      units={data.units.filter(u => u.entityId === entity)} funds={data.funds} onChanged={reload} />}
    {tab === "inventory" && inventoryAccess && <InventoryPosting key={entity} entity={entity} accounts={postingAccounts}
      units={data.units.filter(u => u.entityId === entity)} funds={data.funds} onChanged={reload} />}
    {tab === "cooperative" && cooperativeAccess && <CooperativePosting key={entity} entity={entity} accounts={postingAccounts}
      units={data.units.filter(u => u.entityId === entity)} onChanged={reload} />}
    {tab === "donations" && donationAccess && <DonationPosting key={entity} entity={entity} accounts={postingAccounts} funds={data.funds} />}
    </>}
    </ERPSectionNavigation>
  </section>;
}

const presentationCategories: Row[] = [
  { id: "operating", name: "Operasi" }, { id: "investing", name: "Investasi" }, { id: "financing", name: "Pendanaan" },
  { id: "income_tax", name: "Pajak penghasilan" }, { id: "discontinued", name: "Operasi dihentikan" },
  { id: "oci_reclassifiable", name: "Penghasilan komprehensif lain · dapat direklasifikasi" },
  { id: "oci_nonreclassifiable", name: "Penghasilan komprehensif lain · tidak direklasifikasi" },
];
const taxTypes: Row[] = [
  { id: "pph21", name: "PPh 21" }, { id: "pph23", name: "PPh 23" }, { id: "pph_final", name: "PPh final / 4(2)" },
  { id: "pph_other", name: "PPh lainnya" }, { id: "ppn_input", name: "PPN masukan" },
  { id: "ppn_output", name: "PPN keluaran" }, { id: "other", name: "Pajak lainnya" },
];
function TaxReconciliation({ entity, starts, ends, canExport }: { entity: string; starts: string; ends: string; canExport: boolean }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function load() {
    setBusy(true); setError(""); setRows(null);
    try {
      const result = await request("tax-reconciliation?" + new URLSearchParams({ entity, starts, ends }));
      setRows(result.rows || []);
    } catch (e) { setError(accountingUserMessage(e)); } finally { setBusy(false); }
  }
  const display: Row[] = (rows || []).map(r => ({ ...r, month: String(r.month).slice(0, 7),
    type: taxTypes.find(t => t.id === r.tax_type)?.name || r.tax_type,
    directionName: r.direction === "payable" ? "Utang" : "Piutang" }));
  async function exportReport(format: "pdf" | "xlsx") {
    const table = tabularReport("Rekonsiliasi pajak bulanan", starts + " – " + ends,
      [["Bulan", "month"], ["Jenis", "type"], ["Arah", "directionName"], ["Awal", "opening", true],
       ["Tercatat", "added", true], ["Dilunasi", "settled", true], ["Koreksi", "corrected", true], ["Akhir", "closing", true]], display);
    table.summary = ["Laporan pencocokan internal berdasarkan tanggal efektif jurnal. Verifikasi dengan dokumen dan pelaporan pajak resmi."];
    try {
      if (format === "pdf") await downloadAccountingPdf(table, "rekonsiliasi-pajak.pdf");
      else downloadAccountingWorkbook(table, "rekonsiliasi-pajak.xlsx");
    } catch (e) { setError(accountingUserMessage(e)); }
  }
  return <div className={panel}><h3 className="font-semibold">Pencocokan saldo pajak bulanan</h3>
    <p className="text-sm text-slate-500">Saldo awal, pencatatan, pelunasan, koreksi, dan saldo akhir menurut tanggal efektif. Gunakan periode di atas, maksimal 366 hari.</p>
    <div className="flex flex-wrap gap-2"><button className={button} disabled={busy || !entity || !starts || !ends} onClick={() => void load()}>Tampilkan saldo pajak</button>
      {rows && canExport && <><button className={field} onClick={() => void exportReport("pdf")}>Unduh PDF</button>
        <button className={field} onClick={() => void exportReport("xlsx")}>Unduh Excel</button></>}</div>
    {error && <p role="alert">{error}</p>}
    {rows?.length === 0 && <p className="text-sm">Belum ada catatan pajak pada periode ini.</p>}
    {display.length > 0 && <div className="overflow-x-auto"><table className="w-full text-sm text-left">
      <thead><tr>{["Bulan", "Jenis", "Arah", "Awal", "Tercatat", "Dilunasi", "Koreksi", "Akhir"].map(h => <th key={h} className="p-2">{h}</th>)}</tr></thead>
      <tbody>{display.map(r => <tr key={r.month + r.tax_type + r.direction} className="border-t border-slate-700">
        <td className="p-2">{r.month}</td><td>{r.type}</td><td>{r.directionName}</td>
        {["opening", "added", "settled", "corrected", "closing"].map(k => <td key={k} className="p-2 whitespace-nowrap">{money(r[k])}</td>)}
      </tr>)}</tbody></table></div>}
  </div>;
}
function TaxRegister({ entity, period }: { entity: string; period?: Row }) {
  const { role, user } = useAuth();
  const can = (id: string) => Boolean(role && isRolePermissionAllowed(role as UserRole, id, user?.modulePermissions));
  const year = new Date(Date.now() + 7 * 3600000).getUTCFullYear();
  const [starts, setStarts] = useState(period?.starts_on || year + "-01-01");
  const [ends, setEnds] = useState(period?.ends_on || year + "-12-31");
  const [data, setData] = useState<Row | null>(null);
  const [offset, setOffset] = useState(0);
  const [form, setForm] = useState<Record<string, string>>({});
  const [preparedType, setPreparedType] = useState<PreparedTaxType | null>(null);
  const taxFormRef = useRef<HTMLDivElement>(null);
  const [search, setSearch] = useState("");
  const [lines, setLines] = useState<Row[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (key: string, value: string) => setForm(old => ({ ...old, [key]: value }));
  const prepareTax = (type: PreparedTaxType, base: number, tax: number) => {
    if (!entity || Object.values(form).some(Boolean)) return;
    setForm(prepareAccountingTaxDraft(base, tax));
    setPreparedType(type); setLines([]); setSearch("");
    taxFormRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  const page = (n: number) => request("tax?" + new URLSearchParams({ entity, starts, ends, offset: String(n) }));
  async function load(n: number) {
    setBusy(true); setError("");
    try { setData(await page(n)); setOffset(n); }
    catch (e) { setError(accountingUserMessage(e)); setData(null); } finally { setBusy(false); }
  }
  useEffect(() => { if (entity) void load(0); }, [entity]);
  async function mutate(payload: Row) {
    setBusy(true); setError("");
    try {
      const full = { ...payload, entityId: entity };
      const lease = await pendingMutationIds.acquire("erp:accounting:tax:" + payload.action,
        { tenantId: user?.tenantId, actorId: user?.uid, payload: full });
      await request("tax-mutations", { requestId: lease.requestId, payload: full });
      lease.clear(); setForm({}); setPreparedType(null); setLines([]); setSearch("");
      await load(0);
    } catch (e) { setError(accountingUserMessage(e)); } finally { setBusy(false); }
  }
  async function findLines() {
    setBusy(true); setError(""); setLines([]); set("line", "");
    try { setLines((await request("tax-lines?" + new URLSearchParams({ entity, search }))).lines || []); }
    catch (e) { setError(accountingUserMessage(e)); } finally { setBusy(false); }
  }
  async function exportRegister(format: "pdf" | "xlsx") {
    if (!data || busy || !can("erp.action.export-tax-register") || !can("erp.field.accounting-amounts")) return;
    setBusy(true); setError("");
    try {
      if (data.count > 10000) throw new Error("Persempit periode hingga maksimal 10.000 catatan.");
      const entries: Row[] = [];
      for (let n = 0; n < data.count; n += 100) {
        const p = await page(n);
        if (p.revision !== data.revision || p.count !== data.count) throw new Error("Data berubah. Muat ulang laporan.");
        entries.push(...(p.entries || []));
      }
      if (entries.length !== data.count) throw new Error("Data berubah. Muat ulang laporan.");
      const rows: Row[] = entries.map(r => ({ ...r, type: taxTypes.find(t => t.id === r.tax_type)?.name || r.tax_type,
        directionName: r.direction === "payable" ? "Utang" : "Piutang", status: r.voided ? "Dikoreksi" : r.approved_at ? "Disetujui" : "Rancangan" }));
      const table = tabularReport("Register pajak", starts + " – " + ends,
        [["Tanggal", "tax_date"], ["Jenis", "type"], ["Arah", "directionName"], ["Dasar", "base_amount", true],
          ["Pajak", "tax_amount", true], ["Dilunasi", "settled", true], ["Sisa", "outstanding", true],
          ["Status", "status"], ["Bukti", "evidence"]], rows);
      const groups = taxTypes.flatMap(t => ["payable", "receivable"].map(direction => {
        const group = rows.filter(r => r.tax_type === t.id && r.direction === direction && r.approved_at && !r.voided);
        const sum = (key: string) => group.reduce((n, r) => n + BigInt(r[key]), 0n).toString();
        return { type: t.name, directionName: direction === "payable" ? "Utang" : "Piutang",
          tax: sum("tax_amount"), settled: sum("settled"), outstanding: sum("outstanding") };
      }).filter(r => r.tax !== "0"));
      table.sections = [{ title: "Ringkasan catatan disetujui", headers: ["Jenis", "Arah", "Pajak", "Dilunasi", "Sisa"],
        rows: groups.map(r => [{ text: r.type }, { text: r.directionName }, ...[r.tax, r.settled, r.outstanding].map(text => ({ text, numeric: true }))]) }];
      table.summary = ["Register internal untuk pencocokan. Verifikasi dengan dokumen dan pelaporan pajak resmi."];
      table.separateSheets = true;
      if (format === "pdf") await downloadAccountingPdf(table, "register-pajak.pdf");
      else downloadAccountingWorkbook(table, "register-pajak.xlsx");
    } catch (e) { setError(accountingUserMessage(e)); } finally { setBusy(false); }
  }
  const input = (key: string, label: string, type = "text") => <label className="grid gap-1 text-sm">{label}
    <input className={field} type={type} value={form[key] || ""} onChange={e => set(key, e.target.value)} /></label>;
  const submit = (action: string, keys: string[]) => <button className={button} disabled={busy || keys.some(k => !form[k])}
    onClick={() => void mutate({ action, ...form, ...(form.line ? { journalId: form.line.split(":")[0], lineNo: Number(form.line.split(":")[1]) } : {}) })}>
    Simpan</button>;
  const rules = (data?.rules || []) as Row[];
  const entries = (data?.entries || []) as Row[];
  return <div className="space-y-4"><div className={panel}><h3 className="font-semibold">Register perpajakan</h3>
    <p className="text-sm text-slate-500">Catatan pajak ditautkan ke jurnal terposting. Dasar dan perlakuan pajak ditinjau sesuai status badan hukum dan ketentuan yang berlaku.</p>
    <div className="flex flex-wrap items-end gap-2">
      <label className="grid gap-1">Mulai<input className={field} type="date" disabled={busy} value={starts} onChange={e => { setStarts(e.target.value); setData(null); }} /></label>
      <label className="grid gap-1">Sampai<input className={field} type="date" disabled={busy} value={ends} onChange={e => { setEnds(e.target.value); setData(null); }} /></label>
      <button className={button} disabled={busy || !entity || !starts || !ends} onClick={() => void load(0)}>Tampilkan</button>
    </div>
    {data && <><div className="flex flex-wrap gap-2">
      <button className={field} disabled={busy || !offset} onClick={() => void load(Math.max(0, offset - 100))}>Sebelumnya</button>
      <button className={field} disabled={busy || offset + 100 >= data.count} onClick={() => void load(offset + 100)}>Berikutnya</button>
      {can("erp.action.export-tax-register") && <>
        <button className={field} disabled={busy} onClick={() => void exportRegister("pdf")}>Unduh PDF</button>
        <button className={field} disabled={busy} onClick={() => void exportRegister("xlsx")}>Unduh Excel</button>
      </>}
    </div>
    {entries.map(e => <div key={e.id} className="flex flex-wrap items-center gap-2 text-sm">
      <span>{e.tax_date} · {taxTypes.find(t => t.id === e.tax_type)?.name} · {e.direction === "payable" ? "Utang" : "Piutang"}
        {" · "}{money(e.tax_amount)} · Sisa {money(e.outstanding)} · {e.voided ? "Dikoreksi" : e.approved_at ? "Disetujui" : "Rancangan"}</span>
      {!e.approved_at && e.created_by !== user?.uid && can("erp.action.post-journal") &&
        <button className={button} disabled={busy} onClick={() => void mutate({ action: "approve_entry", id: e.id })}>Setujui</button>}
      {e.approved_at && !e.void_id && BigInt(e.outstanding) > 0n && can("erp.action.manage-accounting") &&
        <button className={field} onClick={() => { setForm({ entryId: e.id }); setPreparedType(null); setLines([]); }}>Catat pelunasan</button>}
      {e.approved_at && !e.void_id && e.settled === "0" && can("erp.action.manage-accounting") &&
        <button className={field} onClick={() => { setForm({ voidEntryId: e.id }); setPreparedType(null); setLines([]); }}>Ajukan koreksi</button>}
      {e.void_id && !e.void_approved && <>
        <span>Koreksi menunggu persetujuan</span>
        {e.void_by !== user?.uid && can("erp.action.post-journal") &&
          <button className={button} disabled={busy} onClick={() => void mutate({ action: "approve_void", id: e.void_id })}>Setujui koreksi</button>}
        {e.void_by === user?.uid && can("erp.action.manage-accounting") &&
          <button className={field} disabled={busy} onClick={() => void mutate({ action: "cancel_void", id: e.void_id })}>Batalkan koreksi</button>}
      </>}
    </div>)}</>}
    {error && <p role="alert">{error}</p>}
  </div>
  {can("erp.field.accounting-amounts") && <TaxReconciliation key={entity + starts + ends} entity={entity} starts={starts} ends={ends}
    canExport={can("erp.action.export-tax-register")} />}
  <Pph21MonthlyEstimator />
  <Pph21AnnualEstimator />
  <Pph23Estimator onPrepare={can("erp.action.manage-accounting") ? (base, tax) => prepareTax("pph23", base, tax) : undefined}
    prepareDisabled={!entity || Object.values(form).some(Boolean)} />
  <PphFinalRentEstimator onPrepare={can("erp.action.manage-accounting") ? (base, tax) => prepareTax("pph_final", base, tax) : undefined}
    prepareDisabled={!entity || Object.values(form).some(Boolean)} />
  <PpnEstimator onPrepare={can("erp.action.manage-accounting") ? (base, tax, type) => prepareTax(type, base, tax) : undefined}
    prepareDisabled={!entity || Object.values(form).some(Boolean)} />
  <div className={panel}><h3 className="font-semibold">Kebijakan pajak</h3>
    {rules.map(r => <div key={r.id} className="flex flex-wrap items-center gap-2 text-sm"><span>{r.name} · {r.starts_on} ·
      {r.approved_at ? " Disetujui" : " Rancangan"}</span>
      {!r.approved_at && r.created_by !== user?.uid && can("erp.action.post-journal") &&
        <button className={button} disabled={busy} onClick={() => void mutate({ action: "approve_rule", id: r.id })}>Setujui</button>}
    </div>)}
    {can("erp.action.manage-accounting") && <details><summary className="cursor-pointer">Buat kebijakan pajak</summary>
      <div className="flex flex-wrap items-end gap-2">
        <Select value={form.taxType || ""} onChange={v => set("taxType", v)} items={taxTypes} placeholder="Jenis pajak" />
        <Select value={form.direction || ""} onChange={v => set("direction", v)}
          items={[{ id: "payable", name: "Utang pajak" }, { id: "receivable", name: "Piutang pajak" }]} placeholder="Arah" />
        {input("name", "Nama")}{input("legalBasis", "Dasar hukum / kebijakan")}{input("startsOn", "Berlaku mulai", "date")}
        {input("endsOn", "Berakhir (opsional)", "date")}{submit("create_rule", ["taxType", "direction", "name", "legalBasis", "startsOn"])}
      </div></details>}
  </div>
  {can("erp.action.manage-accounting") && <div className={panel} ref={taxFormRef}><h3 className="font-semibold">Catat pajak atau pelunasan</h3>
    {preparedType && <p role="status" className="text-sm">Draf {taxTypes.find(t => t.id === preparedType)?.name} disiapkan. Pilih kebijakan yang berlaku dan baris jurnal terposting yang sesuai, lalu lengkapi tanggal serta bukti.</p>}
    {Object.values(form).some(Boolean) && <button className={field} onClick={() => { setForm({}); setPreparedType(null); setLines([]); setSearch(""); }}>Kosongkan formulir pajak</button>}
    <div className="flex flex-wrap gap-2"><input className={field} placeholder="Nomor atau uraian jurnal" value={search} onChange={e => setSearch(e.target.value)} />
      <button className={field} disabled={busy || !search.trim()} onClick={() => void findLines()}>Cari jurnal terposting</button>
      <Select value={form.line || ""} onChange={v => set("line", v)} items={lines.map(l => ({ id: l.journal_id + ":" + l.line_no,
        name: l.number + " · " + l.account + " · D " + money(l.debit) + " / K " + money(l.credit) }))} placeholder="Pilih baris akun pajak" />
    </div>
    <div className="flex flex-wrap items-end gap-2">
      <Select value={form.ruleId || ""} onChange={v => set("ruleId", v)} items={rules.filter(r => r.approved_at && (!preparedType || r.tax_type === preparedType))} placeholder="Kebijakan disetujui" />
      {input("date", "Tanggal pajak", "date")}{input("baseAmount", "Dasar pengenaan (Rp)")}{input("taxAmount", "Pajak aktual (Rp)")}
      {input("evidence", "Referensi bukti")}{submit("create_entry", ["line", "ruleId", "date", "baseAmount", "taxAmount", "evidence"])}
    </div>
    {form.entryId && <div className="flex flex-wrap items-end gap-2"><span>Pelunasan catatan terpilih</span>
      <button className={button} disabled={busy || !form.line || !form.evidence} onClick={() => void mutate({
        action: "settle", id: form.entryId, journalId: form.line.split(":")[0], lineNo: Number(form.line.split(":")[1]), evidence: form.evidence,
      })}>Simpan pelunasan</button><button className={field} onClick={() => setForm({})}>Batal</button>
    </div>}
    {form.voidEntryId && <div className="flex flex-wrap items-end gap-2">
      <span>Koreksi memerlukan baris jurnal pembalik terposting.</span>{input("reason", "Alasan koreksi")}
      <button className={button} disabled={busy || !form.line || !form.reason}
        onClick={() => void mutate({ action: "request_void", id: form.voidEntryId, journalId: form.line.split(":")[0],
          lineNo: Number(form.line.split(":")[1]), reason: form.reason })}>Ajukan koreksi</button>
      <button className={field} onClick={() => setForm({})}>Batal</button>
    </div>}
  </div>}
  </div>;
}
function PresentationReport({ entity, period, periods, accounts, dimensions }: {
  entity: string; period: string; periods: Row[]; accounts: Row[]; dimensions: Row[];
}) {
  const { role, user } = useAuth();
  const can = (id: string) => Boolean(role && isRolePermissionAllowed(role as UserRole, id, user?.modulePermissions));
  const [policies, setPolicies] = useState<Row[]>([]);
  const [policy, setPolicy] = useState("");
  const [previous, setPrevious] = useState("");
  const [name, setName] = useState("");
  const [rationale, setRationale] = useState("");
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [report, setReport] = useState<Row | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const refresh = useCallback(async () => {
    if (entity) setPolicies((await request("presentation?" + new URLSearchParams({ entity }))).policies || []);
  }, [entity]);
  useEffect(() => { refresh().catch(e => setError(accountingUserMessage(e))); }, [refresh]);
  useEffect(() => { setReport(null); }, [policy, period, previous]);
  async function mutate(payload: Row) {
    setBusy(true); setError("");
    try {
      const full = { ...payload, entityId: entity };
      const lease = await pendingMutationIds.acquire("erp:accounting:presentation:" + payload.action,
        { tenantId: user?.tenantId, actorId: user?.uid, payload: full });
      await request("presentation-mutations", { requestId: lease.requestId, payload: full });
      lease.clear(); setName(""); setRationale(""); setMapping({}); await refresh();
    } catch (e) { setError(accountingUserMessage(e)); } finally { setBusy(false); }
  }
  async function show() {
    setBusy(true); setError(""); setReport(null);
    try { setReport(await request("presentation?" + new URLSearchParams({ entity, policy, period, previous }))); }
    catch (e) { setError(accountingUserMessage(e)); } finally { setBusy(false); }
  }
  const rows: Row[] = report?.rows || [];
  const categoryName = (id: string) => presentationCategories.find(c => c.id === id)?.name || "Belum dipetakan";
  const display: Row[] = [];
  const total = (ids: string[], label: string) => {
    const group = rows.filter(r => ids.includes(r.category));
    display.push({ code: "", name: label, categoryName: "",
      current_amount: group.reduce((n, r) => n + BigInt(r.current_amount), 0n).toString(),
      previous_amount: group.reduce((n, r) => n + BigInt(r.previous_amount), 0n).toString() });
  };
  for (const category of presentationCategories) {
    display.push(...rows.filter(r => r.category === category.id).map(r => ({ ...r, categoryName: category.name })));
    total([category.id], "Total · " + category.name);
    if (category.id === "operating") total(["operating"], "Surplus / defisit operasi");
    if (category.id === "investing") total(["operating", "investing"], "Sebelum pendanaan dan pajak penghasilan");
  }
  display.push(...rows.filter(r => !r.category).map(r => ({ ...r, categoryName: "Belum dipetakan" })));
  total(["operating", "investing", "financing", "income_tax", "discontinued"], "Total surplus / defisit");
  total(["operating", "investing", "financing", "income_tax", "discontinued", "oci_reclassifiable", "oci_nonreclassifiable"],
    "Total penghasilan komprehensif");
  const table = report ? tabularReport("Penyajian PSAK 118", [report.period, report.previous].filter(Boolean).join(" · "),
    [["Kode", "code"], ["Akun", "name"], ["Kategori", "categoryName"], ["Periode", "current_amount", true],
      ...(previous ? [["Pembanding", "previous_amount", true] as Column] : [])], display) : null;
  if (table && report) {
    table.notes = report.policy?.rationale;
    table.summary = ["Kebijakan versi " + report.policy?.version,
      ...(report.unmapped ? ["Draf: terdapat akun yang belum dipetakan."] : []),
      "Pengungkapan material dan ukuran kinerja tetapan manajemen perlu ditinjau akuntan."];
  }
  return <div className="space-y-4">
    <div className={panel}><h3 className="font-semibold">Penyajian PSAK 118</h3>
      <p className="text-sm text-slate-500">Kategori ditetapkan berdasarkan kebijakan badan hukum. Tinjau kegiatan utama, penghasilan komprehensif lain, dan pengungkapan sebelum menerbitkan laporan.</p>
      {can("erp.action.manage-accounting") && <details><summary className="cursor-pointer">Buat kebijakan versi baru</summary>
        <div className="space-y-2">
          <input className={field} placeholder="Nama kebijakan" value={name} onChange={e => setName(e.target.value)} />
          <textarea className={field} placeholder="Dasar klasifikasi dan pengungkapan" value={rationale} onChange={e => setRationale(e.target.value)} />
          {accounts.filter(a => ["income", "expense"].includes(a.kind)).map(a => <div key={a.id} className="flex flex-wrap items-center gap-2">
            <span>{a.code} · {a.name}</span><Select value={mapping[a.id] || ""} onChange={v => setMapping(old => ({ ...old, [a.id]: v }))}
              items={presentationCategories} placeholder="Belum dipetakan" /></div>)}
          <button className={button} disabled={busy || name.trim().length < 3 || rationale.trim().length < 3 || !Object.values(mapping).some(Boolean)}
            onClick={() => void mutate({ action: "create", name, rationale, mappings: Object.entries(mapping).filter(([, v]) => v)
              .map(([accountId, category]) => ({ accountId, category })) })}>Simpan rancangan</button>
        </div></details>}
      {policies.map(p => <div key={p.id} className="flex flex-wrap items-center gap-2">
        <span>{p.name} · Versi {p.version} · {p.approved_at ? "Disetujui" : "Rancangan"}</span>
        {!p.approved_at && p.created_by !== user?.uid && can("erp.action.post-journal") &&
          <button className={button} disabled={busy} onClick={() => void mutate({ action: "approve", id: p.id })}>Setujui</button>}
      </div>)}
      <Select value={policy} onChange={setPolicy} items={policies.filter(p => p.approved_at).map(p => ({ id: p.id, name: p.name + " · " + p.version }))}
        placeholder="Kebijakan disetujui" />
      <Select value={previous} onChange={setPrevious} items={periods.filter(p => p.id !== period &&
        (!period || p.ends_on < (periods.find(x => x.id === period)?.starts_on || "")))} placeholder="Tanpa pembanding" />
      <button className={button} disabled={busy || !policy || !period} onClick={() => void show()}>Tampilkan penyajian</button>
    </div>
    {table && <div className={panel}><h3 className="font-semibold">Kinerja keuangan</h3>
      {!!report?.unmapped && <p role="status">Draf · {report.unmapped} akun belum dipetakan.</p>}
      {display.map((r, i) => <p key={i} className="text-sm">{r.code} {r.name} · {r.categoryName} · {money(r.current_amount)}
        {previous && <> · Pembanding {money(r.previous_amount)}</>}</p>)}
      {can("erp.action.export-accounting-reports") && <ReportDownloads table={table} filename="penyajian-psak-118" />}
    </div>}
    {entity && <ExpenseNatureNotes key={[entity, policy, period, previous].join(":")} entity={entity} policy={policy}
      period={period} previous={previous} accounts={accounts} dimensions={dimensions} />}
    <ManagementMeasures key={entity} entity={entity} period={period} periods={periods} policies={policies} />
    <IndirectCashFlow key={entity} entity={entity} periods={periods} policies={policies} />
    {error && <p role="alert">{error}</p>}
  </div>;
}

const expenseNatures: Row[] = [
  { id: "depreciation", name: "Penyusutan" }, { id: "amortisation", name: "Amortisasi" },
  { id: "employee_benefits", name: "Imbalan kerja" }, { id: "impairment", name: "Penurunan nilai" },
  { id: "inventory_write_down", name: "Penurunan nilai persediaan" }, { id: "other", name: "Lainnya" },
];
const expenseModes = [{ id: "nature", name: "Menurut sifat" }, { id: "function", name: "Menurut fungsi" }];
function ExpenseNatureNotes({ entity, policy, period, previous, accounts, dimensions }: {
  entity: string; policy: string; period: string; previous: string; accounts: Row[]; dimensions: Row[];
}) {
  const { role, user } = useAuth();
  const can = (id: string) => Boolean(role && isRolePermissionAllowed(role as UserRole, id, user?.modulePermissions));
  const [notes, setNotes] = useState<Row[]>([]);
  const [mappings, setMappings] = useState<Row[]>([]);
  const [supplements, setSupplements] = useState<Row[]>([]);
  const [explanation, setExplanation] = useState("");
  const [preview, setPreview] = useState<Row | null>(null);
  const [selected, setSelected] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const expenses = accounts.filter(a => a.kind === "expense");
  const centers = dimensions.filter(d => d.kind === "cost_center");
  const refresh = useCallback(async () => {
    setNotes((await request("expense-nature?" + new URLSearchParams({ entity }))).notes || []);
  }, [entity]);
  useEffect(() => { refresh().catch(e => setError(accountingUserMessage(e))); }, [refresh]);
  const updateMapping = (index: number, changes: Row) => {
    setMappings(old => old.map((m, i) => i === index ? { ...m, ...changes } : m)); setPreview(null);
  };
  const updateSupplement = (index: number, changes: Row) => {
    setSupplements(old => old.map((m, i) => i === index ? { ...m, ...changes } : m)); setPreview(null);
  };
  const config = () => ({ explanation, mappings: mappings.filter(m => m.nature), supplements });
  const payload = () => ({ entityId: entity, policyId: policy, periodId: period, previousId: previous || null, configuration: config() });
  async function show() {
    setBusy(true); setError(""); setSelected("");
    try { setPreview(await request("expense-nature-preview", payload())); }
    catch (e) { setError(accountingUserMessage(e)); } finally { setBusy(false); }
  }
  async function mutate(p: Row) {
    setBusy(true); setError("");
    try {
      const lease = await pendingMutationIds.acquire("erp:accounting:expense-nature:" + p.action,
        { tenantId: user?.tenantId, actorId: user?.uid, payload: p });
      const result = await request("expense-nature-mutations", { requestId: lease.requestId, payload: p });
      lease.clear(); setSelected(result.id); setPreview(null); await refresh();
    } catch (e) { setError(accountingUserMessage(e)); } finally { setBusy(false); }
  }
  const visible = notes.filter(n => n.policy_id === policy && n.period_id === period && (n.previous_id || "") === previous);
  const chosen = visible.find(n => n.id === selected);
  const snap = preview || chosen?.snapshot;
  const complete = snap && !Number(snap.current?.unmapped || 0) && !Number(snap.previous?.unmapped || 0);
  const natureName = (id: string) => expenseNatures.find(n => n.id === id)?.name || id;
  const modeName = (id: string) => expenseModes.find(n => n.id === id)?.name || id;
  const categoryName = (id: string) => presentationCategories.find(n => n.id === id)?.name || id;
  const detail = (snap?.current?.rows || []).map((r: Row) => ({ ...r, natureName: natureName(r.nature), modeName: modeName(r.mode) }));
  const comparison: Row[] = snap?.previous?.rows || [];
  const key = (r: Row) => JSON.stringify([r.category, r.nature, r.mode, r.line]);
  const detailRows = [...detail, ...comparison.filter(r => !detail.some((d: Row) => key(d) === key(r)))
    .map(r => ({ ...r, amount: "0", natureName: natureName(r.nature), modeName: modeName(r.mode) }))]
    .map(r => ({ ...r, previousAmount: comparison.find(p => key(p) === key(r))?.amount || "0" }));
  const totals = expenseNatures.filter(n => n.id !== "other").map(n => {
    const sum = (rows: Row[]) => rows.filter(r => r.category === "operating" && r.nature === n.id)
      .reduce((a, r) => a + BigInt(r.amount), 0n);
    const extra = (which: string) => (snap?.supplements || []).filter((s: Row) => s.nature === n.id && s.period === which)
      .reduce((a: bigint, s: Row) => a + BigInt(s.amount), 0n);
    return { name: n.name, current: sum(detail).toString(), previous: sum(comparison).toString(),
      currentExtra: extra("current").toString(), previousExtra: extra("previous").toString(),
      currentTotal: (sum(detail) + extra("current")).toString(), previousTotal: (sum(comparison) + extra("previous")).toString() };
  });
  const report = tabularReport("Pengungkapan beban menurut sifat", "Kategori operasi · " + (snap?.current?.periodName || ""),
    [["Sifat", "name"], ["Beban operasi", "current", true], ["Tambahan kapitalisasi", "currentExtra", true], ["Jumlah", "currentTotal", true],
      ...(previous ? [["Beban pembanding", "previous", true], ["Tambahan pembanding", "previousExtra", true], ["Jumlah pembanding", "previousTotal", true]] as Column[] : [])], totals);
  report.notes = snap?.explanation;
  report.summary = (snap?.supplements || []).map((s: Row) => natureName(s.nature) + " · " + s.period + " · " + s.evidence);
  const breakdown = tabularReport("Rincian pengungkapan beban", snap?.current?.periodName || "",
    [["Kategori", "categoryName"], ["Pos", "line"], ["Sifat", "natureName"], ["Penyajian", "modeName"],
      ["Periode", "amount", true], ...(previous ? [["Pembanding", "previousAmount", true] as Column] : [])],
    detailRows.map(r => ({ ...r, categoryName: categoryName(r.category) })));
  breakdown.notes = snap?.explanation;
  return <div className={panel}><h3 className="font-semibold">Pengungkapan beban menurut sifat</h3>
    <p className="text-sm text-slate-500">Pilih kebijakan dan periode tertutup. Pemetaan akun dapat diperinci menurut pusat biaya. Tambahan kapitalisasi memerlukan bukti.</p>
    {(!policy || !period) && <p className="text-sm">Pilih kebijakan dan periode di atas.</p>}
    {policy && period && can("erp.action.manage-accounting") && <details><summary className="cursor-pointer">Susun pengungkapan</summary>
      <div className="space-y-3 pt-3">
        <textarea className={field} placeholder="Penjelasan sifat dan fungsi beban" value={explanation}
          onChange={e => { setExplanation(e.target.value); setPreview(null); }} />
        {expenses.map(a => {
          const index = mappings.findIndex(m => m.accountId === a.id && !m.costCenterId);
          const m = mappings[index] || {};
          const change = (changes: Row) => index < 0
            ? (setMappings(old => [...old, { accountId: a.id, mode: "function", line: a.name, ...changes }]), setPreview(null))
            : updateMapping(index, changes);
          return <div key={a.id} className="flex flex-wrap items-center gap-2"><span>{a.code} · {a.name}</span>
            <Select value={m.nature || ""} onChange={v => change({ nature: v })} items={expenseNatures} placeholder="Pilih sifat" />
            <Select value={m.mode || "function"} onChange={v => change({ mode: v })} items={expenseModes} placeholder="Penyajian" />
            <input className={field} aria-label="Nama pos" value={m.line ?? a.name} onChange={e => change({ line: e.target.value })} /></div>;
        })}
        {mappings.map((m, i) => m.costCenterId !== undefined && <div key={i} className="flex flex-wrap gap-2">
          <Select value={m.accountId || ""} onChange={v => updateMapping(i, { accountId: v })} items={expenses} placeholder="Akun beban" />
          <Select value={m.costCenterId || ""} onChange={v => updateMapping(i, { costCenterId: v })} items={centers} placeholder="Pusat biaya" />
          <Select value={m.nature || ""} onChange={v => updateMapping(i, { nature: v })} items={expenseNatures} placeholder="Sifat" />
          <Select value={m.mode || ""} onChange={v => updateMapping(i, { mode: v })} items={expenseModes} placeholder="Penyajian" />
          <input className={field} placeholder="Nama pos" value={m.line || ""} onChange={e => updateMapping(i, { line: e.target.value })} />
          <button className={field} onClick={() => { setMappings(old => old.filter((_, j) => i !== j)); setPreview(null); }}>Hapus</button>
        </div>)}
        <button className={field} disabled={!centers.length} onClick={() => { setMappings(old => [...old, { accountId: "", costCenterId: "", nature: "", mode: "function", line: "" }]); setPreview(null); }}>Tambah rincian pusat biaya</button>
        {supplements.map((s, i) => <div key={i} className="flex flex-wrap gap-2">
          <Select value={s.nature || ""} onChange={v => updateSupplement(i, { nature: v })} items={expenseNatures.filter(n => ["depreciation", "employee_benefits"].includes(n.id))} placeholder="Sifat" />
          <Select value={s.period || ""} onChange={v => updateSupplement(i, { period: v })} items={[{ id: "current", name: "Periode berjalan" }, ...(previous ? [{ id: "previous", name: "Pembanding" }] : [])]} placeholder="Periode" />
          <input className={field} placeholder="Jumlah rupiah" value={s.amount || ""} onChange={e => updateSupplement(i, { amount: e.target.value })} />
          <input className={field} placeholder="Referensi bukti" value={s.evidence || ""} onChange={e => updateSupplement(i, { evidence: e.target.value })} />
          <button className={field} onClick={() => { setSupplements(old => old.filter((_, j) => i !== j)); setPreview(null); }}>Hapus</button>
        </div>)}
        <button className={field} onClick={() => { setSupplements(old => [...old, { nature: "depreciation", period: "current", amount: "", evidence: "" }]); setPreview(null); }}>Tambah biaya dikapitalisasi</button>
        <button className={button} disabled={busy || explanation.trim().length < 3 || !mappings.some(m => m.nature)} onClick={() => void show()}>Pratinjau</button>
        {preview && <button className={button} disabled={busy || !complete || mappings.some(m => m.costCenterId !== undefined && (!m.costCenterId || !m.accountId || !m.nature || !m.line))}
          onClick={() => void mutate({ action: "create", ...payload() })}>Simpan rancangan</button>}
      </div></details>}
    {visible.map(n => <div key={n.id} className="flex flex-wrap gap-2 items-center">
      <span>{n.approved_at ? "Disetujui" : "Rancangan"} · {new Date(n.created_at).toLocaleString("id-ID")}</span>
      <button className={field} onClick={() => { setSelected(n.id); setPreview(null); }}>Lihat</button>
      {!n.approved_at && n.created_by !== user?.uid && can("erp.action.post-journal") &&
        <button className={button} disabled={busy} onClick={() => void mutate({ action: "approve", entityId: entity, id: n.id })}>Setujui</button>}
    </div>)}
    {snap && <div className="space-y-2"><p>{preview ? "Pratinjau" : chosen?.approved_at ? "Pengungkapan disetujui" : "Rancangan"} · {snap.explanation}</p>
      {!complete && <p role="status">Pemetaan belum lengkap. Periksa akun dan pusat biaya pada jurnal periode terpilih.</p>}
      {totals.map(n => <p key={n.name}>{n.name} · {money(n.currentTotal)} {previous && <> · Pembanding {money(n.previousTotal)}</>}</p>)}
      <details><summary className="cursor-pointer">Rincian pos dan bukti</summary>
        {detailRows.map((r, i) => <p key={i}>{categoryName(r.category)} · {r.line} · {r.natureName} · {r.modeName} · {money(r.amount)}
          {previous && <> · {money(r.previousAmount)}</>}</p>)}
        {(snap.supplements || []).map((s: Row, i: number) => <p key={i}>{natureName(s.nature)} · {money(s.amount)} · {s.evidence}</p>)}
      </details>
      {chosen?.approved_at && can("erp.action.export-accounting-reports") && <><ReportDownloads table={report} filename="pengungkapan-beban" />
        <ReportDownloads table={breakdown} filename="rincian-pengungkapan-beban" /></>}
    </div>}
    {error && <p role="alert">{error}</p>}
  </div>;
}

const measureBases: Row[] = [
  { id: "operating", name: "Surplus / defisit operasi" },
  { id: "before_financing_tax", name: "Sebelum pendanaan dan pajak penghasilan" },
  { id: "total", name: "Total surplus / defisit" },
];
function ManagementMeasures({ entity, period, periods, policies }: {
  entity: string; period: string; periods: Row[]; policies: Row[];
}) {
  const { role, user } = useAuth();
  const can = (id: string) => Boolean(role && isRolePermissionAllowed(role as UserRole, id, user?.modulePermissions));
  const [measures, setMeasures] = useState<Row[]>([]);
  const [form, setForm] = useState<Record<string, string>>({});
  const [items, setItems] = useState<Row[]>([{}]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState("");
  const refresh = useCallback(async () => {
    setMeasures((await request("management-measures?" + new URLSearchParams({ entity }))).measures || []);
  }, [entity]);
  useEffect(() => { refresh().catch(e => setError(accountingUserMessage(e))); }, [refresh]);
  const set = (key: string, value: string) => setForm(old => ({ ...old, [key]: value }));
  const update = (i: number, key: string, value: string) => setItems(old => old.map((x, n) => n === i ? { ...x, [key]: value } : x));
  async function mutate(payload: Row) {
    setBusy(true); setError("");
    try {
      const full = { ...payload, entityId: entity };
      const lease = await pendingMutationIds.acquire("erp:accounting:management:" + payload.action,
        { tenantId: user?.tenantId, actorId: user?.uid, payload: full });
      await request("management-measures", { requestId: lease.requestId, payload: full });
      lease.clear(); setForm({}); setItems([{}]); await refresh();
    } catch (e) { setError(accountingUserMessage(e)); } finally { setBusy(false); }
  }
  const chosen = measures.find(m => m.id === selected);
  const snapshot = chosen?.snapshot;
  const table: ExportTable | null = chosen && snapshot ? {
    title: "Pengungkapan ukuran kinerja tetapan manajemen · " + chosen.name,
    subtitle: snapshot.source.period + " · Kebijakan versi " + snapshot.source.policyVersion,
    summary: [chosen.approved_at ? "Disetujui" : "Rancangan", "Subtotal: " + (measureBases.find(b => b.id === snapshot.source.base)?.name || "")],
    notes: chosen.explanation, headers: ["Unsur", "Pos laporan", "Alasan", "Penyesuaian", "Dampak pajak", "Dampak KNP"],
    rows: (snapshot.items || []).map((x: Row) => [x.label, x.line, x.reason, x.amount, x.tax, x.nci]
      .map((v, i) => ({ text: String(v), numeric: i >= 3 }))),
    sections: [{ title: "Rincian penyesuaian", headers: ["Uraian", "Nilai"], rows: [
      [{ text: "Subtotal terbandingkan" }, { text: snapshot.source.baseAmount, numeric: true }],
      [{ text: "Ukuran kinerja manajemen" }, { text: snapshot.measureAmount, numeric: true }],
    ] }],
  } : null;
  const validItems = items.every(x => ["label", "line", "reason"].every(k => String(x[k] || "").trim().length >= 3) &&
    ["amount", "tax", "nci"].every(k => /^-?\d{1,18}$/.test(String(x[k] ?? ""))));
  const selectedPeriod = form.periodId || (periods.some(p => p.id === period && p.status === "closed") ? period : "");
  return <div className={panel}><h3 className="font-semibold">Ukuran kinerja tetapan manajemen</h3>
    <p className="text-sm text-slate-500">Siapkan rincian penyesuaian ukuran yang digunakan dalam komunikasi publik bila berlaku. Isi dampak pajak dan kepentingan nonpengendali untuk setiap unsur, termasuk nol bila tidak ada.</p>
    {can("erp.action.manage-accounting") && <details><summary className="cursor-pointer">Buat pengungkapan</summary>
      <div className="space-y-2">
        <input className={field} placeholder="Nama ukuran" value={form.name || ""} onChange={e => set("name", e.target.value)} />
        <textarea className={field} placeholder="Cara perhitungan dan manfaat bagi pengguna laporan" value={form.explanation || ""}
          onChange={e => set("explanation", e.target.value)} />
        <div className="flex flex-wrap gap-2">
          <Select value={selectedPeriod} onChange={v => set("periodId", v)} items={periods.filter(p => p.status === "closed")} placeholder="Periode tertutup" />
          <Select value={form.policyId || ""} onChange={v => set("policyId", v)} items={policies.filter(p => p.approved_at)} placeholder="Kebijakan disetujui" />
          <Select value={form.base || ""} onChange={v => set("base", v)} items={measureBases} placeholder="Subtotal terbandingkan" />
        </div>
        {items.map((x, i) => <div key={i} className="flex flex-wrap gap-2">
          {([["label", "Unsur penyesuaian"], ["line", "Pos laporan"], ["reason", "Alasan penyesuaian"],
            ["amount", "Nilai bertanda"], ["tax", "Dampak pajak"], ["nci", "Dampak KNP"]] as Column[]).map(([k, label]) =>
            <input key={k} className={field} placeholder={label} value={x[k] || ""} onChange={e => update(i, k, e.target.value)} />)}
          {items.length > 1 && <button className={field} onClick={() => setItems(old => old.filter((_, n) => n !== i))}>Hapus</button>}
        </div>)}
        <button className={field} disabled={items.length >= 100} onClick={() => setItems(old => [...old, {}])}>Tambah unsur</button>{" "}
        <button className={button} disabled={busy || !validItems || !form.policyId || !form.base || !selectedPeriod ||
          (form.name || "").trim().length < 3 || (form.explanation || "").trim().length < 3}
          onClick={() => void mutate({ action: "create", ...form, periodId: selectedPeriod, items })}>Simpan rancangan</button>
      </div></details>}
    {measures.map(m => <div key={m.id} className="flex flex-wrap gap-2">
      <span>{m.name} · {periods.find(p => p.id === m.period_id)?.name} · {m.approved_at ? "Disetujui" : "Rancangan"}</span>
      <button className={field} onClick={() => setSelected(m.id)}>Lihat</button>
      {!m.approved_at && m.created_by !== user?.uid && can("erp.action.post-journal") &&
        <button className={button} disabled={busy} onClick={() => void mutate({ action: "approve", id: m.id })}>Setujui</button>}
    </div>)}
    {table && can("erp.action.export-accounting-reports") && <ReportDownloads table={table} filename="pengungkapan-uktm" />}
    {error && <p role="alert">{error}</p>}
  </div>;
}

function IndirectCashFlow({ entity, periods, policies }: { entity: string; periods: Row[]; policies: Row[] }) {
  const previewSequence = useRef(0);
  const { role, user } = useAuth();
  const can = (id: string) => Boolean(role && isRolePermissionAllowed(role as UserRole, id, user?.modulePermissions));
  const [templates, setTemplates] = useState<Row[]>([]);
  const [reports, setReports] = useState<Row[]>([]);
  const [policy, setPolicy] = useState("");
  const [template, setTemplate] = useState("");
  const [period, setPeriod] = useState("");
  const [source, setSource] = useState<Row | null>(null);
  const [items, setItems] = useState<Row[]>([]);
  const [selected, setSelected] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const refresh = useCallback(async () => {
    if (!entity) return;
    const [r, t] = await Promise.all([request("indirect-cashflow?" + new URLSearchParams({ entity })),
      request("reports?" + new URLSearchParams({ entity }))]);
    setReports(r.reports || []);
    setTemplates((t.templates || []).filter((x: Row) => x.status === "approved" && x.profile === "pesantren_2024"));
  }, [entity]);
  useEffect(() => { refresh().catch(e => setError(accountingUserMessage(e))); }, [refresh]);
  const clearPreview = () => { previewSequence.current += 1; setSource(null); setItems([]); setError(""); };
  async function preview() {
    setBusy(true); clearPreview();
    const sequence = previewSequence.current;
    try {
      const result = await request("indirect-cashflow?" + new URLSearchParams({ entity, policy, template, period }));
      if (sequence === previewSequence.current) setSource(result);
    }
    catch (e) { setError(accountingUserMessage(e)); } finally { setBusy(false); }
  }
  const update = (i: number, key: string, value: string) =>
    setItems(old => old.map((x, n) => n === i ? { ...x, [key]: value } : x));
  const valid = items.every(x => ["label", "reference"].every(k => String(x[k] || "").trim().length >= 3)
    && ["noncash", "working_capital", "reclassification", "other"].includes(x.kind)
    && /^-?\d{1,18}$/.test(String(x.amount || "")));
  const difference = source && valid ? (BigInt(source.operatingSurplus) + items.reduce((n, x) => n + BigInt(x.amount), 0n)
    - BigInt(source.directOperating)).toString() : null;
  async function mutate(payload: Row) {
    setBusy(true); setError("");
    try {
      const full = { ...payload, entityId: entity };
      const lease = await pendingMutationIds.acquire("erp:accounting:indirect:" + payload.action,
        { tenantId: user?.tenantId, actorId: user?.uid, payload: full });
      await request("indirect-cashflow", { requestId: lease.requestId, payload: full });
      lease.clear(); clearPreview(); await refresh();
    } catch (e) { setError(accountingUserMessage(e)); } finally { setBusy(false); }
  }
  const chosen = reports.find(r => r.id === selected);
  const snapshot = chosen?.snapshot;
  const table: ExportTable | null = snapshot ? {
    title: "Laporan arus kas metode tidak langsung", subtitle: snapshot.source.period + " · Kebijakan versi " + snapshot.source.policyVersion,
    headers: ["Uraian", "Referensi", "Nilai"],
    rows: [
      [{ text: "Surplus / defisit operasi" }, { text: "" }, { text: snapshot.source.operatingSurplus, numeric: true }],
      ...(snapshot.items || []).map((x: Row) => [{ text: x.label }, { text: x.reference }, { text: x.amount, numeric: true }]),
      ...[["Arus kas operasi", snapshot.indirectOperating], ["Arus kas investasi", snapshot.source.investing],
        ["Arus kas pendanaan", snapshot.source.financing], ["Kas awal", snapshot.source.openingCash],
        ["Kas akhir", snapshot.source.closingCash]].map(([label, amount]) => [{ text: label }, { text: "" }, { text: amount, numeric: true }]),
    ],
  } : null;
  return <div className={panel}><h3 className="font-semibold">Arus kas metode tidak langsung</h3>
    <p className="text-sm text-slate-500">Mulai dari surplus operasi. Masukkan penyesuaian bertanda beserta bukti, lalu cocokkan dengan arus kas operasi tercatat.</p>
    <div className="flex flex-wrap gap-2">
      <Select value={policy} onChange={v => { setPolicy(v); clearPreview(); }} items={policies.filter(p => p.approved_at)} placeholder="Kebijakan disetujui" />
      <Select value={template} onChange={v => { setTemplate(v); clearPreview(); }} items={templates} placeholder="Templat nonlaba disetujui" />
      <Select value={period} onChange={v => { setPeriod(v); clearPreview(); }} items={periods.filter(p => p.status === "closed")} placeholder="Periode tertutup" />
      <button className={button} disabled={busy || !policy || !template || !period} onClick={() => void preview()}>Tampilkan dasar</button>
    </div>
    {source && <div className="space-y-3">
      <p>Surplus operasi {money(source.operatingSurplus)} · Arus kas operasi tercatat {money(source.directOperating)}</p>
      {can("erp.action.manage-accounting") && <>
        {items.map((x, i) => <div key={i} className="flex flex-wrap gap-2">
          <Select value={x.kind || ""} onChange={v => update(i, "kind", v)} placeholder="Jenis penyesuaian" items={[
            { id: "noncash", name: "Nonkas" }, { id: "working_capital", name: "Modal kerja" },
            { id: "reclassification", name: "Reklasifikasi" }, { id: "other", name: "Lainnya" }]} />
          {([["label", "Uraian"], ["reference", "Referensi bukti"], ["amount", "Nominal bertanda"]] as const).map(([k, label]) =>
            <input key={k} className={field} placeholder={label} value={x[k] || ""} onChange={e => update(i, k, e.target.value)} />)}
          <button className={field} onClick={() => setItems(old => old.filter((_, n) => n !== i))}>Hapus</button>
        </div>)}
        <button className={field} disabled={items.length >= 100} onClick={() => setItems(old => [...old, {}])}>Tambah penyesuaian</button>
        <p>Selisih terhadap arus kas tercatat · {money(difference || undefined)}</p>
        <button className={button} disabled={busy || difference !== "0"} onClick={() => void mutate({
          action: "create", policyId: policy, templateId: template, periodId: period, items,
        })}>Simpan rancangan</button>
      </>}
    </div>}
    {reports.map(r => <div key={r.id} className="flex flex-wrap items-center gap-2">
      <span>{r.snapshot.source.period} · {r.approved_at ? "Disetujui" : "Rancangan"} · {money(r.snapshot.indirectOperating)}</span>
      <button className={field} onClick={() => setSelected(r.id)}>Lihat rincian</button>
      {!r.approved_at && r.created_by !== user?.uid && can("erp.action.post-journal") &&
        <button className={button} disabled={busy || r.snapshot.difference !== "0"} onClick={() => void mutate({ action: "approve", id: r.id })}>Setujui</button>}
    </div>)}
    {table && <div className="space-y-2">
      <p className="font-semibold">{chosen?.approved_at ? "Laporan disetujui" : "Rancangan laporan"} · {snapshot.source.period}</p>
      {table.rows.map((row, i) => <p key={i} className="text-sm">{row[0].text} · {row[1].text} · {money(row[2].text)}</p>)}
      {chosen?.approved_at && can("erp.action.export-cashflow") && <ReportDownloads table={table} filename="arus-kas-tidak-langsung" />}
    </div>}
    {error && <p role="alert">{error}</p>}
  </div>;
}
function CashBook({ entity, template, period, unit, fund, accounts }: {
  entity: string; template: string; period: string; unit: string; fund: string; accounts: Row[];
}) {
  const canExport = useAccountingExportPermission();
  const [account, setAccount] = useState("");
  const [result, setResult] = useState<Row | null>(null);
  const [offset, setOffset] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const page = (start: number) => request("cashbook-report?" + new URLSearchParams({
    entity, template, period, account, unit, fund, offset: String(start),
  }));
  async function load(start: number) {
    setBusy(true); setError(""); setResult(null);
    try { setResult(await page(start)); setOffset(start); }
    catch (e) { setError(accountingUserMessage(e)); } finally { setBusy(false); }
  }
  async function exportBook(format: "pdf" | "xlsx") {
    if (!canExport || !result) return;
    setBusy(true); setError("");
    try {
      if (result.count > 10000) throw new Error("Persempit periode atau unit laporan hingga maksimal 10.000 baris.");
      const rows: Row[] = [];
      for (let n = 0; n < result.count; n += 100) {
        const part = await page(n);
        if (part.revision !== result.revision || part.count !== result.count) throw new Error("Data berubah. Muat ulang laporan.");
        rows.push(...(part.rows || []));
      }
      if (rows.length !== result.count) throw new Error("Data berubah. Muat ulang laporan.");
      const table = tabularReport("Buku kas dan bank", (accounts.find(a => a.id === account)?.name || "") +
        " · " + result.startsOn + " – " + result.endsOn,
        [["Tanggal", "journal_date"], ["Jurnal", "number"], ["Uraian", "description"], ["Penerimaan", "debit", true],
          ["Pengeluaran", "credit", true], ["Saldo", "balance", true]], rows);
      table.summary = ["Saldo awal " + money(result.opening), "Saldo akhir " + money(result.closing)];
      if (format === "pdf") await downloadAccountingPdf(table, "buku-kas-bank.pdf");
      else downloadAccountingWorkbook(table, "buku-kas-bank.xlsx");
    } catch (e) { setError(accountingUserMessage(e, "Laporan belum dapat diunduh.")); }
    finally { setBusy(false); }
  }
  return <div className={panel}><h4 className="font-semibold">Buku kas dan bank</h4>
    <div className="flex flex-wrap gap-2"><Select value={account} onChange={v => { setAccount(v); setResult(null); }}
      items={accounts} placeholder="Akun kas atau bank" />
      <button className={button} disabled={!account || busy} onClick={() => void load(0)}>Tampilkan buku</button></div>
    {result && <>
      <p>Saldo awal {money(result.opening)} · Saldo akhir {money(result.closing)}</p>
      {(result.rows || []).map((r: Row) => <p key={r.journal_id + ":" + r.line_no} className="text-sm">
        {r.journal_date} · {r.number} · {r.description} · Masuk {money(r.debit)} · Keluar {money(r.credit)} · Saldo {money(r.balance)}</p>)}
      <div className="flex flex-wrap gap-2">
        <button className={field} disabled={busy || !offset} onClick={() => void load(Math.max(0, offset - 100))}>Sebelumnya</button>
        <button className={field} disabled={busy || offset + 100 >= result.count} onClick={() => void load(offset + 100)}>Berikutnya</button>
        {canExport && <><button className={field} disabled={busy} onClick={() => void exportBook("pdf")}>Unduh PDF</button>
          <button className={field} disabled={busy} onClick={() => void exportBook("xlsx")}>Unduh Excel</button></>}
      </div>
    </>}
    {error && <p role="alert">{error}</p>}
  </div>;
}

function ConsolidationWorkspace({ parent, entities, accounts, period }: {
  parent: string; entities: Row[]; accounts: Row[]; period?: Row;
}) {
  const { role, user } = useAuth();
  const can = (id: string) => Boolean(role && isRolePermissionAllowed(role as UserRole, id, user?.modulePermissions));
  const [members, setMembers] = useState<string[]>([]);
  const [sourceAccounts, setSourceAccounts] = useState<Record<string, Row[]>>({});
  const [mappings, setMappings] = useState<Record<string, string>>({});
  const [adjustments, setAdjustments] = useState<Row[]>([]);
  const [noAdjustments, setNoAdjustments] = useState(false);
  const [title, setTitle] = useState("");
  const [starts, setStarts] = useState(period?.starts_on || "");
  const [ends, setEnds] = useState(period?.ends_on || "");
  const [runs, setRuns] = useState<Row[]>([]);
  const [run, setRun] = useState<Row | null>(null);
  const [selected, setSelected] = useState("");
  const [previous, setPrevious] = useState("");
  const [comparison, setComparison] = useState<ReturnType<typeof compareConsolidations> | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [loadingMembers, setLoadingMembers] = useState<string[]>([]);
  const sequence = useRef(0);
  const alive = useRef(true);
  const refresh = useCallback(async () => {
    const data = await request("consolidation?" + new URLSearchParams({ entity: parent }));
    if (alive.current) setRuns(data.runs || []);
  }, [parent]);
  useEffect(() => {
    alive.current = true;
    refresh().catch(e => { if (alive.current) setError(accountingUserMessage(e)); });
    return () => { alive.current = false; ++sequence.current; };
  }, [refresh]);
  async function selectRun(id: string) {
    const current = ++sequence.current;
    setPrevious(""); setComparison(null);
    setSelected(id); setRun(null);
    if (!id) return;
    const result = await request("consolidation?" + new URLSearchParams({ entity: parent, id }));
    if (current === sequence.current) setRun(result);
  }
  async function compare(format?: "pdf" | "xlsx") {
    if (!selected || !previous) return;
    const current = ++sequence.current;
    setBusy(true); setError("");
    try {
      const [main, prior] = await Promise.all([selected, previous].map(id =>
        request("consolidation?" + new URLSearchParams({ entity: parent, id }))));
      if (current !== sequence.current) return;
      const table = compareConsolidations(main as ConsolidationReport, prior as ConsolidationReport);
      setComparison(table);
      if (format === "pdf") await downloadAccountingPdf(table, "konsolidasi-komparatif.pdf");
      if (format === "xlsx") downloadAccountingWorkbook(table, "konsolidasi-komparatif.xlsx");
    } catch (e) { setComparison(null); setError(accountingUserMessage(e)); }
    finally { setBusy(false); }
  }
  async function toggleMember(id: string, checked: boolean) {
    setError("");
    if (!checked) {
      setMembers(old => old.filter(x => x !== id));
      return;
    }
    setMembers(old => [...old, id]);
    setLoadingMembers(old => [...old, id]);
    try {
      const data = await request("snapshot?" + new URLSearchParams({ entity: id }));
      if (alive.current) setSourceAccounts(old => ({ ...old, [id]: data.accounts || [] }));
    } catch (e) {
      if (alive.current) { setError(accountingUserMessage(e)); setMembers(old => old.filter(x => x !== id)); }
    } finally {
      if (alive.current) setLoadingMembers(old => old.filter(x => x !== id));
    }
  }
  const updateAdjustment = (i: number, value: Row) => setAdjustments(old => old.map((a, n) => n === i ? { ...a, ...value } : a));
  async function mutate(action: string) {
    setBusy(true); setError("");
    try {
      const config = {
        members: [parent, ...members], starts_on: starts, ends_on: ends, no_adjustments_confirmed: noAdjustments,
        mappings: members.flatMap(entity => (sourceAccounts[entity] || []).filter(a => mappings[a.id])
          .map(a => ({ entity_id: entity, account_id: a.id, target_id: mappings[a.id] }))),
        adjustments: adjustments.map(a => ({ account_id: a.account_id, phase: a.phase, debit: a.debit || "0",
          credit: a.credit || "0", evidence: a.evidence })),
      };
      const payload = { action, entity_id: parent, ...(action === "create" ? { title, config } : { id: selected }) };
      const lease = await pendingMutationIds.acquire("erp:accounting:consolidation:" + action,
        { tenantId: user?.tenantId, actorId: user?.uid, payload });
      const result = await request("consolidation-mutations", { requestId: lease.requestId, payload });
      lease.clear(); await refresh(); await selectRun(result.id);
    } catch (e) { setError(accountingUserMessage(e)); } finally { setBusy(false); }
  }
  async function download(format: "pdf" | "xlsx") {
    setError(""); setBusy(true);
    try {
      const fresh = await request("consolidation?" + new URLSearchParams({ entity: parent, id: selected }));
      if (fresh.status !== "approved" || !fresh.current_source) throw new Error("Sumber berubah. Buat dan setujui laporan baru.");
      setRun(fresh);
      const snap = fresh.snapshot;
      const table = tabularReport(fresh.title, snap.starts_on + " – " + snap.ends_on,
        [["Kode akun", "code"], ["Akun", "name"], ["Saldo awal", "opening", true], ["Debit", "debit", true],
          ["Kredit", "credit", true], ["Saldo akhir", "closing", true]], snap.rows);
      table.notes = "Neraca saldo gabungan dengan penyesuaian khusus laporan. Nominal negatif menunjukkan saldo kredit.";
      const cells = (values: string[], numericFrom = 99) => values.map((text, i) => ({ text, numeric: i >= numericFrom }));
      table.sections = [
        { title: "Sumber per badan hukum", headers: ["Badan hukum", "Akun", "Akun tujuan", "Awal", "Debit", "Kredit"],
          rows: snap.sources.map((s: Row) => cells([s.entity_code, s.account_code,
            snap.rows.find((r: Row) => r.account_id === s.target_id)?.code || s.target_id, s.opening, s.debit, s.credit], 3)) },
        { title: "Penyesuaian eliminasi", headers: ["Akun", "Tahap", "Debit", "Kredit", "Dasar"],
          rows: fresh.config.adjustments.map((a: Row) => [
            { text: accounts.find(x => x.id === a.account_id)?.code || a.account_id },
            { text: a.phase === "opening" ? "Awal" : "Mutasi" }, { text: a.debit, numeric: true },
            { text: a.credit, numeric: true }, { text: a.evidence }]) },
      ];
      if (format === "pdf") await downloadAccountingPdf(table, "neraca-saldo-konsolidasi.pdf");
      else downloadAccountingWorkbook(table, "neraca-saldo-konsolidasi.xlsx");
    } catch (e) { setError(accountingUserMessage(e)); } finally { setBusy(false); }
  }
  return <div className="space-y-4">
    {error && <p role="alert">{error}</p>}
    <section className={panel}>
      <h3 className="font-semibold">Neraca saldo konsolidasi</h3>
      <p className="text-sm">Badan hukum yang dipilih di atas menjadi induk pelaporan. Petakan akun anggota ke akun induk dan masukkan eliminasi yang telah ditelaah. Setiap tahap penyesuaian harus seimbang.</p>
      {can("erp.action.create-journal") && <>
        <div className="flex flex-wrap gap-3">
          <label className="grid gap-1 text-sm">Judul<input className={field} value={title} onChange={e => setTitle(e.target.value)} /></label>
          <label className="grid gap-1 text-sm">Mulai<input type="date" className={field} value={starts} onChange={e => setStarts(e.target.value)} /></label>
          <label className="grid gap-1 text-sm">Berakhir<input type="date" className={field} value={ends} onChange={e => setEnds(e.target.value)} /></label>
        </div>
        <fieldset className="space-y-2"><legend className="font-semibold">Badan hukum anggota</legend>
          {entities.filter(e => e.id !== parent).map(e => <label key={e.id} className="flex items-center gap-2">
            <input type="checkbox" checked={members.includes(e.id)} disabled={loadingMembers.includes(e.id)}
              onChange={event => void toggleMember(e.id, event.target.checked)} />{e.code} · {e.name}
          </label>)}
        </fieldset>
        {members.map(id => <details key={id} className="rounded-lg border border-slate-300 p-2 dark:border-slate-700">
          <summary className="cursor-pointer font-semibold">Pemetaan · {entities.find(e => e.id === id)?.name}</summary>
          <div className="max-h-96 space-y-2 overflow-y-auto">
            {loadingMembers.includes(id) && <p>Memuat akun…</p>}
            {(sourceAccounts[id] || []).map(a => <div key={a.id} className="flex flex-wrap items-center gap-2 text-sm">
              <span>{a.code} · {a.name}</span>
              <Select value={mappings[a.id] || ""} onChange={v => setMappings(old => ({ ...old, [a.id]: v }))}
                items={accounts.filter(t => t.kind === a.kind && t.normal_side === a.normal_side)} placeholder="Akun induk" />
            </div>)}
          </div>
        </details>)}
        <div className="space-y-2"><h4 className="font-semibold">Penyesuaian eliminasi</h4>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={noAdjustments} disabled={!!adjustments.length}
            onChange={e => setNoAdjustments(e.target.checked)} />Tidak ada eliminasi untuk periode ini</label>
          {adjustments.map((a, i) => <div key={i} className="flex flex-wrap items-center gap-2">
            <Select value={a.account_id || ""} onChange={v => updateAdjustment(i, { account_id: v })} items={accounts} placeholder="Akun induk" />
            <Select value={a.phase || ""} onChange={v => updateAdjustment(i, { phase: v })}
              items={[{ id: "opening", name: "Saldo awal" }, { id: "movement", name: "Mutasi" }]} placeholder="Tahap" />
            {["debit", "credit", "evidence"].map(k => <input key={k} className={field} placeholder={{ debit: "Debit", credit: "Kredit", evidence: "Dasar eliminasi" }[k]}
              value={a[k] || ""} onChange={e => updateAdjustment(i, { [k]: e.target.value })} />)}
            <button className={field} onClick={() => setAdjustments(old => old.filter((_, n) => n !== i))}>Hapus</button>
          </div>)}
          <button className={field} disabled={adjustments.length >= 1000} onClick={() => {
            setNoAdjustments(false); setAdjustments(old => [...old, { phase: "movement", debit: "", credit: "", evidence: "" }]);
          }}>Tambah eliminasi</button>
        </div>
        <button className={button} disabled={busy || !!loadingMembers.length || !members.length || !title || !starts || !ends || (!adjustments.length && !noAdjustments)}
          onClick={() => void mutate("create")}>Simpan rancangan</button>
      </>}
    </section>
    <section className={panel}>
      <h3 className="font-semibold">Riwayat konsolidasi</h3>
      <Select value={selected} onChange={id => void selectRun(id).catch(e => setError(accountingUserMessage(e)))}
        items={runs.map(r => ({ id: r.id, name: r.title + " · " + ({ draft: "Rancangan", approved: "Disetujui", discarded: "Dibatalkan" }[r.status as string] || r.status) }))}
        placeholder="Pilih laporan" />
      {run && <>
        <p>{run.snapshot.starts_on} – {run.snapshot.ends_on} · {run.current_source ? "Sumber sesuai" : "Sumber berubah"}</p>
        {!run.current_source && <p role="status">Buat rancangan baru untuk mencerminkan sumber terbaru.</p>}
        <div className="overflow-x-auto"><table className="w-full text-left text-sm">
          <thead><tr>{["Akun", "Saldo awal", "Debit", "Kredit", "Saldo akhir"].map(h => <th key={h} className="p-2">{h}</th>)}</tr></thead>
          <tbody>{run.snapshot.rows.map((r: Row) => <tr key={r.account_id} className="border-t border-slate-300 dark:border-slate-700">
            <td className="p-2">{r.code} · {r.name}</td>{["opening","debit","credit","closing"].map(k => <td key={k} className="p-2">{money(r[k])}</td>)}
          </tr>)}</tbody>
        </table></div>
        <details><summary className="cursor-pointer">Rincian sumber dan eliminasi</summary>
          {run.snapshot.sources.map((s: Row) => <p key={s.account_id} className="text-sm">{s.entity_code} · {s.account_code} → {accounts.find(a => a.id === s.target_id)?.code || s.target_id}
            {" · "}Awal {money(s.opening)} · Debit {money(s.debit)} · Kredit {money(s.credit)}</p>)}
          {run.config.adjustments.map((a: Row, i: number) => <p key={i} className="text-sm">
            {accounts.find(x => x.id === a.account_id)?.code} · {a.phase === "opening" ? "Awal" : "Mutasi"} · Debit {money(a.debit)} · Kredit {money(a.credit)} · {a.evidence}
          </p>)}
        </details>
        {run.status === "draft" && run.created_by !== user?.uid && can("erp.action.post-journal") &&
          <button className={button} disabled={busy || !run.current_source} onClick={() => void mutate("approve")}>Setujui</button>}
        {run.status === "draft" && run.created_by === user?.uid && can("erp.action.create-journal") &&
          <button className={field} disabled={busy} onClick={() => void mutate("discard")}>Batalkan rancangan</button>}
        {run.status === "approved" && run.current_source && can("erp.action.export-consolidation") &&
          <div className="flex gap-2"><button className={field} disabled={busy} onClick={() => void download("pdf")}>Unduh PDF</button>
            <button className={field} disabled={busy} onClick={() => void download("xlsx")}>Unduh Excel</button></div>}
        {run.status === "approved" && run.current_source && <div className="space-y-3 border-t border-slate-400/40 pt-3">
          <h4 className="font-semibold">Perbandingan konsolidasi</h4>
          <Select value={previous} onChange={id => { ++sequence.current; setPrevious(id); setComparison(null); }}
            items={runs.filter(r => r.id !== selected && r.status === "approved").map(r => ({ id: r.id, name: r.title }))}
            placeholder="Pilih laporan pembanding" />
          <button className={field} disabled={busy || !previous} onClick={() => void compare()}>Bandingkan</button>
          {comparison && <>
            <p className="text-sm">{comparison.subtitle}</p>
            <div className="overflow-x-auto"><table className="w-full text-left text-sm">
              <thead><tr>{comparison.headers.map(h => <th key={h} className="p-2">{h}</th>)}</tr></thead>
              <tbody>{comparison.rows.map((row, i) => <tr key={i} className="border-t border-slate-400/40">
                {row.map((cell, j) => <td key={j} className="p-2">{cell.numeric ? money(cell.text) : cell.text}</td>)}
              </tr>)}</tbody>
            </table></div>
            {can("erp.action.export-consolidation") && <div className="flex gap-2">
              <button className={field} disabled={busy} onClick={() => void compare("pdf")}>Unduh perbandingan PDF</button>
              <button className={field} disabled={busy} onClick={() => void compare("xlsx")}>Unduh perbandingan Excel</button>
            </div>}
          </>}
        </div>}
      </>}
    </section>
  </div>;
}

function DimensionReport({ entity, period, dimensions }: { entity: string; period: string; dimensions: Row[] }) {
  const canExport = useAccountingExportPermission();
  const [costCenter, setCostCenter] = useState("");
  const [project, setProject] = useState("");
  const [rows, setRows] = useState<Row[]>([]);
  const [count, setCount] = useState(0);
  const [revision, setRevision] = useState("");
  const [offset, setOffset] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function page(start: number) {
    return request("dimension-report?" + new URLSearchParams({ entity, period, costCenter, project, offset: String(start) }));
  }
  async function load(start: number) {
    setBusy(true); setError(""); setLoaded(false);
    try {
      const result = await page(start);
      setRows(result.rows || []); setCount(Number(result.count)); setRevision(result.revision); setOffset(start); setLoaded(true);
    } catch (e) { setError(accountingUserMessage(e)); }
    finally { setBusy(false); }
  }
  function reset() { setLoaded(false); setRows([]); setOffset(0); setError(""); }
  async function exportAll(format: "pdf" | "xlsx") {
    if (!canExport) return;
    setBusy(true); setError("");
    try {
      if (count > 10000) throw new Error("Persempit pilihan laporan hingga maksimal 10.000 baris.");
      const all: Row[] = [];
      for (let n = 0; n < count; n += 100) {
        const result = await page(n);
        if (Number(result.count) !== count || result.revision !== revision) throw new Error("Data berubah. Muat ulang laporan.");
        all.push(...(result.rows || []));
      }
      if (all.length !== count) throw new Error("Data berubah. Muat ulang laporan.");
      const cell = (value: unknown, numeric = false) => ({ text: String(value ?? ""), numeric });
      const table: ExportTable = { title: "Buku besar menurut pusat biaya dan proyek",
        subtitle: (dimensions.find(d => d.id === costCenter)?.name || "Semua pusat biaya") + " · " +
          (dimensions.find(d => d.id === project)?.name || "Semua proyek"),
        headers: ["Kode akun", "Akun", "Pusat biaya", "Proyek", "Debit", "Kredit"],
        rows: all.map(r => [cell(r.account_code), cell(r.account_name), cell(r.cost_center_name || "Tanpa pusat biaya"),
          cell(r.project_name || "Tanpa proyek"), cell(r.debit, true), cell(r.credit, true)]) };
      if (format === "pdf") await downloadAccountingPdf(table, "buku-besar-dimensi.pdf");
      else downloadAccountingWorkbook(table, "buku-besar-dimensi.xlsx");
    } catch (e) { setError(accountingUserMessage(e, "Laporan belum dapat diunduh.")); }
    finally { setBusy(false); }
  }
  return <div className={panel}><h3 className="font-semibold">Buku besar menurut pusat biaya dan proyek</h3>
    <div className="flex flex-wrap gap-2">
      <Select value={costCenter} onChange={v => { setCostCenter(v); reset(); }}
        items={dimensions.filter(d => d.kind === "cost_center")} placeholder="Semua pusat biaya" />
      <Select value={project} onChange={v => { setProject(v); reset(); }}
        items={dimensions.filter(d => d.kind === "project")} placeholder="Semua proyek" />
      <button className={button} disabled={!entity || busy} onClick={() => void load(0)}>Tampilkan</button>
    </div>
    {loaded && <>
      {rows.map((r, i) => <p key={i}>{r.account_code} · {r.account_name} · {r.cost_center_name || "Tanpa pusat biaya"} · {r.project_name || "Tanpa proyek"} · Debit {money(r.debit)} · Kredit {money(r.credit)}</p>)}
      <div className="flex flex-wrap gap-2">
        <button className={field} disabled={busy || !offset} onClick={() => void load(Math.max(0, offset - 100))}>Sebelumnya</button>
        <button className={field} disabled={busy || offset + 100 >= count} onClick={() => void load(offset + 100)}>Berikutnya</button>
        {canExport && <><button className={field} disabled={busy} onClick={() => void exportAll("pdf")}>Unduh PDF</button>
          <button className={field} disabled={busy} onClick={() => void exportAll("xlsx")}>Unduh Excel</button></>}
      </div>
    </>}
    {error && <p role="alert">{error}</p>}
  </div>;
}

function useOperationalSources(kind: "inventory" | "cooperative", entity: string) {
  const [data, setData] = useState<Row>({ rules: [], sources: [], nextCursor: null });
  const [loadingMore, setLoadingMore] = useState(false);
  const generation = useRef(0);
  const refresh = useCallback(async () => {
    const current = ++generation.current;
    setLoadingMore(false);
    if (!entity) return;
    const result = await request(kind + "?" + new URLSearchParams({ entity }));
    if (current === generation.current) setData(result);
  }, [kind, entity]);
  const loadMore = async () => {
    const cursor = data.nextCursor;
    if (!cursor || loadingMore) return;
    const current = generation.current;
    setLoadingMore(true);
    try {
      const query = new URLSearchParams({ entity, id: cursor.id, ...(kind === "inventory" ? { at: cursor.at } : { date: cursor.date }) });
      const result = await request(kind + "?" + query);
      if (current !== generation.current) return;
      const key = kind === "inventory" ? "id" : "ledgerId";
      setData(old => {
        const merged = new Map<string, Row>(old.sources.map((row: Row) => [row[key], row]));
        for (const row of result.sources) merged.set(row[key], row);
        return { ...old, sources: [...merged.values()], nextCursor: result.nextCursor };
      });
    } finally { if (current === generation.current) setLoadingMore(false); }
  };
  useEffect(() => { return () => { generation.current++; }; }, []);
  return { data, refresh, loadMore, loadingMore };
}

function InventoryPosting({ entity, accounts, units, funds, onChanged }: {
  entity: string; accounts: Row[]; units: Row[]; funds: Row[]; onChanged: () => Promise<void>;
}) {
  const { role, user } = useAuth();
  const create = Boolean(role && isRolePermissionAllowed(role as UserRole, "erp.action.create-journal", user?.modulePermissions));
  const { data, refresh, loadMore, loadingMore } = useOperationalSources("inventory", entity);
  const sources: Row[] = data.sources;
  const [form, setForm] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { refresh().catch(e => setError(accountingUserMessage(e))); }, [refresh]);
  const set = (key: string, value: string) => setForm(old => ({ ...old, [key]: value }));
  const source = sources.find(s => s.id === form.movementId);
  async function save() {
    setBusy(true); setError("");
    try {
      const payload = { action: "create_journal", entityId: entity, ...form };
      const lease = await pendingMutationIds.acquire("erp:accounting:inventory", { tenantId: user?.tenantId, actorId: user?.uid, payload });
      await request("inventory-mutations", { requestId: lease.requestId, payload });
      lease.clear(); setForm({}); await refresh(); await onChanged();
    } catch (e) { setError(accountingUserMessage(e)); } finally { setBusy(false); }
  }
  return <div className="space-y-4">
    {error && <p role="alert">{error}</p>}
    <div className={panel}><h3 className="font-semibold">Penilaian mutasi persediaan sarana</h3>
      <p className="text-sm text-slate-500">Pilih mutasi penerimaan atau pemakaian yang memiliki bukti biaya. Jurnal memerlukan persetujuan pengguna lain.</p>
      {create && <div className="flex flex-wrap items-end gap-2">
        <Select value={form.movementId || ""} onChange={v => set("movementId",v)} items={sources.filter(s => !s.linked)
          .map(s => ({ id: s.id, name: s.item_code + " · " + s.name + " · " + s.quantity_delta + " · " + s.created_at.slice(0,10) }))} placeholder="Mutasi" />
        <Select value={form.unitId || ""} onChange={v => set("unitId",v)} items={units} placeholder="Unit pemilik" />
        <Select value={form.inventoryAccountId || ""} onChange={v => set("inventoryAccountId",v)} items={accounts.filter(a => a.kind === "asset")} placeholder="Akun persediaan" />
        <Select value={form.counterpartAccountId || ""} onChange={v => set("counterpartAccountId",v)}
          items={accounts.filter(a => source?.quantity_delta > 0 ? ["asset","liability"].includes(a.kind) : a.kind === "expense")}
          placeholder="Akun lawan" />
        <Select value={form.fundId || ""} onChange={v => set("fundId",v)} items={funds} placeholder="Dana (opsional)" />
        <label className="grid gap-1 text-sm">Tanggal jurnal<input className={field} type="date" value={form.date || ""} onChange={e => set("date",e.target.value)} /></label>
        <input className={field} inputMode="decimal" placeholder="Biaya per unit (Rp)" value={form.unitCost || ""} onChange={e => set("unitCost",e.target.value)} />
        <input className={field} maxLength={800} placeholder="Bukti dan dasar penilaian" value={form.evidence || ""} onChange={e => set("evidence",e.target.value)} />
        <button className={button} disabled={busy || ["movementId","unitId","inventoryAccountId","counterpartAccountId","date","unitCost","evidence"].some(k => !form[k])}
          onClick={save}>Buat rancangan jurnal</button>
      </div>}
    </div>
    <div className={panel}><h3 className="font-semibold">Mutasi terbaru</h3>
      {sources.map(s => <div key={s.id} className="flex flex-wrap gap-2 text-sm"><span>{s.item_code} · {s.name} · {s.quantity_delta} · {s.created_at.slice(0,10)}</span>
        {s.linked && <span>Jurnal {s.journal_status === "posted" ? "terposting" : s.journal_id ? "rancangan" : "terkait"} {s.amount && "· " + money(s.amount)} {s.evidence && "· " + s.evidence}</span>}</div>)}
      {data.nextCursor && <button className={field} disabled={loadingMore} onClick={() => void loadMore().catch(e => setError(accountingUserMessage(e)))}>
        {loadingMore ? "Memuat…" : "Muat mutasi sebelumnya"}</button>}
    </div>
  </div>;
}

function CooperativePosting({ entity, accounts, units, onChanged }: {
  entity: string; accounts: Row[]; units: Row[]; onChanged: () => Promise<void>;
}) {
  const { role, user } = useAuth();
  const can = (id: string) => Boolean(role && isRolePermissionAllowed(role as UserRole, id, user?.modulePermissions));
  const { data, refresh, loadMore, loadingMore } = useOperationalSources("cooperative", entity);
  const [form, setForm] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { refresh().catch(e => setError(accountingUserMessage(e))); }, [refresh]);
  const set = (key: string, value: string) => setForm(old => ({ ...old, [key]: value }));
  async function mutate(payload: Row) {
    setBusy(true); setError("");
    try {
      const full = { ...payload, entityId: entity };
      const lease = await pendingMutationIds.acquire("erp:accounting:cooperative:" + payload.action,
        { tenantId: user?.tenantId, actorId: user?.uid, payload: full });
      await request("cooperative-mutations", { requestId: lease.requestId, payload: full });
      lease.clear(); setForm({}); await refresh(); await onChanged();
    } catch (e) { setError(accountingUserMessage(e)); } finally { setBusy(false); }
  }
  const event = form.event || "";
  const account = (key: string, label: string, kind: string) => <Select value={form[key] || ""}
    onChange={v => set(key,v)} items={accounts.filter(a => a.kind === kind)} placeholder={label} />;
  const required = ["event","unitId","liabilityId","startsOn","rationale",
    ...(event === "topup" ? ["cashId"] : ["revenueId","expenseId","inventoryId"])];
  return <div className="space-y-4">
    {error && <p role="alert">{error}</p>}
    <div className={panel}><h3 className="font-semibold">Aturan jurnal koperasi</h3>
      <p className="text-sm text-slate-500">Pilih badan hukum dan unit pemilik transaksi. Isi akun sesuai kebijakan yang disetujui. Isi saldo dompet dicatat sebagai titipan.</p>
      {can("erp.action.manage-accounting") && <div className="flex flex-wrap items-end gap-2">
        <Select value={event} onChange={v => setForm({ event: v })} items={[{ id: "topup", name: "Isi saldo dompet" },
          { id: "sale", name: "Penjualan dari dompet" }]} placeholder="Jenis transaksi" />
        <Select value={form.unitId || ""} onChange={v => set("unitId",v)} items={units} placeholder="Unit" />
        {account("liabilityId","Akun titipan","liability")}
        {event === "topup" && account("cashId","Akun kas","asset")}
        {event === "sale" && <>{account("revenueId","Akun pendapatan","income")}
          {account("expenseId","Akun beban pokok","expense")}{account("inventoryId","Akun persediaan","asset")}</>}
        <label className="grid gap-1 text-sm">Berlaku mulai<input className={field} type="date" value={form.startsOn || ""}
          onChange={e => set("startsOn",e.target.value)} /></label>
        <input className={field} placeholder="Dasar kebijakan" value={form.rationale || ""} onChange={e => set("rationale",e.target.value)} />
        <button className={button} disabled={busy || required.some(k => !form[k])}
          onClick={() => mutate({ action: "create_rule", ...form })}>Simpan rancangan</button>
      </div>}
      {data.rules.map((r: Row) => <div key={r.id} className="flex flex-wrap items-center gap-2 text-sm">
        <span>{r.event === "topup" ? "Isi saldo" : "Penjualan"} · {units.find(u => u.id === r.unit_id)?.name}
          {" · "}{r.starts_on} · {r.rationale} · {r.approved_by ? "Disetujui" : "Rancangan"}</span>
        {!r.approved_by && r.created_by !== user?.uid && can("erp.action.post-journal") &&
          <button className={button} disabled={busy} onClick={() => mutate({ action: "approve_rule", id: r.id })}>Setujui</button>}
        {!r.approved_by && r.created_by === user?.uid && can("erp.action.manage-accounting") &&
          <button className={field} disabled={busy} onClick={() => mutate({ action: "discard_rule", id: r.id })}>Batalkan</button>}
      </div>)}
    </div>
    <div className={panel}><h3 className="font-semibold">Transaksi koperasi</h3>
      {data.sources.map((s: Row) => <div key={s.ledgerId} className="flex flex-wrap items-center gap-2 text-sm">
        <span>{s.date} · {s.event === "topup" ? "Isi saldo" : "Penjualan"} · {money(s.amount)}
          {s.event === "sale" && <> · Beban pokok {money(s.cost)}</>}</span>
        {s.linked ? <span>Jurnal sudah dibuat</span> : can("erp.action.create-journal") && <>
          <Select value={form["rule-" + s.ledgerId] || ""} onChange={v => set("rule-" + s.ledgerId,v)}
            items={data.rules.filter((r: Row) => r.approved_by && r.event === s.event && r.starts_on <= s.date
              && !data.rules.some((newer: Row) => newer.approved_by && newer.event === r.event && newer.unit_id === r.unit_id
                && newer.starts_on <= s.date && newer.starts_on > r.starts_on))
              .map((r: Row) => ({ id: r.id, name: (units.find(u => u.id === r.unit_id)?.name || "Unit") + " · " + r.starts_on + " · " + r.rationale }))} placeholder="Aturan" />
          <button className={button} disabled={busy || !form["rule-" + s.ledgerId]}
            onClick={() => mutate({ action: "create_journal", ledgerId: s.ledgerId, ruleId: form["rule-" + s.ledgerId] })}>Buat jurnal</button>
        </>}
      </div>)}
      {data.nextCursor && <button className={field} disabled={loadingMore} onClick={() => void loadMore().catch(e => setError(accountingUserMessage(e)))}>
        {loadingMore ? "Memuat…" : "Muat transaksi sebelumnya"}</button>}
    </div>
  </div>;
}

function ExpensePosting({ entity, accounts, units, funds, onChanged }: {
  entity: string; accounts: Row[]; units: Row[]; funds: Row[]; onChanged: () => Promise<void>;
}) {
  const { role, user } = useAuth();
  const can = (id: string) => Boolean(role && isRolePermissionAllowed(role as UserRole, id, user?.modulePermissions));
  const [data, setData] = useState<Row>({ categories: [], rules: [], sources: [] });
  const [form, setForm] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const refresh = useCallback(async () => {
    if (entity) setData(await request("expenses?" + new URLSearchParams({ entity })));
  }, [entity]);
  useEffect(() => { refresh().catch(e => setError(accountingUserMessage(e))); }, [refresh]);
  const set = (key: string, value: string) => setForm(old => ({ ...old, [key]: value }));
  async function mutate(payload: Row) {
    setBusy(true); setError("");
    try {
      const full = { ...payload, entityId: entity };
      const lease = await pendingMutationIds.acquire("erp:accounting:expense:" + payload.action,
        { tenantId: user?.tenantId, actorId: user?.uid, payload: full });
      await request("expense-mutations", { requestId: lease.requestId, payload: full });
      lease.clear(); setForm({}); await refresh(); await onChanged();
    } catch (e) { setError(accountingUserMessage(e)); } finally { setBusy(false); }
  }
  return <div className="space-y-4">
    {error && <p role="alert">{error}</p>}
    <div className={panel}><h3 className="font-semibold">Aturan jurnal pengeluaran</h3>
      <p className="text-sm text-slate-500">Pilih akun lawan sesuai kebijakan pembayaran atau kewajiban. Jurnal sumber dibuat sebagai rancangan untuk disetujui pengguna lain.</p>
      {can("erp.action.manage-accounting") && <div className="flex flex-wrap items-end gap-2">
        <Select value={form.unitId || ""} onChange={v => set("unitId",v)} items={units} placeholder="Unit" />
        <Select value={form.categoryId || ""} onChange={v => set("categoryId",v)} items={data.categories} placeholder="Kategori" />
        <Select value={form.debitAccountId || ""} onChange={v => set("debitAccountId",v)} items={accounts.filter(a => a.kind === "expense")} placeholder="Akun beban" />
        <Select value={form.creditAccountId || ""} onChange={v => set("creditAccountId",v)} items={accounts.filter(a => ["asset","liability"].includes(a.kind))} placeholder="Akun lawan" />
        <Select value={form.fundId || ""} onChange={v => set("fundId",v)} items={funds} placeholder="Dana (opsional)" />
        <label className="grid gap-1 text-sm">Berlaku mulai<input className={field} type="date" value={form.startsOn || ""} onChange={e => set("startsOn",e.target.value)} /></label>
        <input className={field} placeholder="Dasar kebijakan" value={form.rationale || ""} onChange={e => set("rationale",e.target.value)} />
        <button className={button} disabled={busy || ["unitId","categoryId","debitAccountId","creditAccountId","startsOn","rationale"].some(k => !form[k])}
          onClick={() => mutate({ action: "create_rule", ...form })}>Simpan rancangan</button>
      </div>}
      {data.rules.map((r: Row) => <div key={r.id} className="flex flex-wrap items-center gap-2 text-sm">
        <span>{units.find(u => u.id === r.unit_id)?.name} · {data.categories.find((c: Row) => c.id === r.category_id)?.name}
          {" · "}{accounts.find(a => a.id === r.debit_account_id)?.name} → {accounts.find(a => a.id === r.credit_account_id)?.name}
          {" · "}{r.starts_on} · {r.approved_by ? "Disetujui" : "Rancangan"}</span>
        {!r.approved_by && r.created_by !== user?.uid && can("erp.action.post-journal") &&
          <button className={button} disabled={busy} onClick={() => mutate({ action: "approve_rule", id: r.id })}>Setujui</button>}
        {!r.approved_by && r.created_by === user?.uid && can("erp.action.manage-accounting") &&
          <button className={field} disabled={busy} onClick={() => mutate({ action: "discard_rule", id: r.id })}>Batalkan</button>}
      </div>)}
    </div>
    <div className={panel}><h3 className="font-semibold">Pengeluaran disetujui</h3>
      {data.sources.map((s: Row) => <div key={s.ledger_id} className="flex flex-wrap items-center gap-2 text-sm">
        <span>{s.expense_date} · {units.find(u => u.id === s.unit_id)?.name} · {data.categories.find((c: Row) => c.id === s.category_id)?.name}
          {" · "}{money(s.amount)}</span>
        {s.linked ? <span>Jurnal sudah dibuat</span> : can("erp.action.create-journal") && <>
          <Select value={form["rule-" + s.ledger_id] || ""} onChange={v => set("rule-" + s.ledger_id,v)}
            items={data.rules.filter((r: Row) => r.approved_by && r.unit_id === s.unit_id && r.category_id === s.category_id && r.starts_on <= s.expense_date)
              .map((r: Row) => ({ id: r.id, name: r.starts_on + " · " + r.rationale }))} placeholder="Aturan" />
          <button className={button} disabled={busy || !form["rule-" + s.ledger_id]}
            onClick={() => mutate({ action: "create_journal", ledgerId: s.ledger_id, ruleId: form["rule-" + s.ledger_id] })}>Buat jurnal</button>
        </>}
      </div>)}
    </div>
  </div>;
}

function FundControls({ entity, accounts }: { entity: string; accounts: Row[] }) {
  const { role, user } = useAuth();
  const can = (id: string) => Boolean(role && isRolePermissionAllowed(role as UserRole, id, user?.modulePermissions));
  const [data, setData] = useState<Row>({ funds: [], rules: [] });
  const [form, setForm] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const refresh = useCallback(async () => {
    if (entity) setData(await request("funds?" + new URLSearchParams({ entity })));
  }, [entity]);
  useEffect(() => { refresh().catch(e => setError(accountingUserMessage(e))); }, [refresh]);
  const set = (key: string, value: string) => setForm(old => ({ ...old, [key]: value }));
  async function mutate(payload: Row) {
    setBusy(true); setError("");
    try {
      const full = { ...payload, entityId: entity };
      const lease = await pendingMutationIds.acquire("erp:accounting:funds:" + payload.action,
        { tenantId: user?.tenantId, actorId: user?.uid, payload: full });
      await request("fund-mutations", { requestId: lease.requestId, payload: full });
      lease.clear(); setForm({}); await refresh();
    } catch (e) { setError(accountingUserMessage(e)); } finally { setBusy(false); }
  }
  const input = (key: string, label: string, type = "text") => <label className="grid gap-1 text-sm">{label}
    <input className={field} type={type} value={form[key] || ""} onChange={e => set(key,e.target.value)} /></label>;
  return <div className="space-y-4">
    {error && <p role="alert">{error}</p>}
    <RestrictedFundReport entity={entity} canExport={can("erp.action.export-restricted-funds")} />
    <RestrictedFundActivity entity={entity} canExport={can("erp.action.export-restricted-funds")} />
    <RestrictedReleaseDisclosure entity={entity} can={can} />
    <div className={panel}><h3 className="font-semibold">Penggunaan dana</h3>
      <p className="text-sm text-slate-500">Penghasilan dan beban dihitung dari jurnal terposting. Nilai ini tidak menunjukkan saldo kas.</p>
      {can("erp.action.export-accounting-reports") && !!data.funds.length && <ReportDownloads filename="penggunaan-dana" table={tabularReport("Penggunaan dana", "Jurnal terposting",
        [["Kode", "code"], ["Dana", "name"], ["Pembatasan", "restriction"], ["Penghasilan", "income", true], ["Beban", "expense", true]], data.funds)} />}
      {data.funds.map((f: Row) => <div key={f.id} className="border-t border-slate-300 pt-2 dark:border-slate-700">
        <p className="font-semibold">{f.code} · {f.name}</p>
        <p className="text-sm">{{ unrestricted: "Tanpa pembatasan", external: "Pembatasan eksternal", unclassified: "Belum diklasifikasikan" }[f.restriction as string]}
          {" · "}Penghasilan {money(f.income)} · Beban {money(f.expense)}</p>
        {f.terms && <p className="text-sm">{f.terms}</p>}
      </div>)}
    </div>
    <div className={panel}><h3 className="font-semibold">Aturan pengeluaran dana terikat</h3>
      {can("erp.action.manage-accounting") && <div className="flex flex-wrap items-end gap-2">
        <Select value={form.fundId || ""} onChange={v => set("fundId",v)} items={data.funds.filter((f: Row) => f.restriction === "external")} placeholder="Dana terikat" />
        <Select value={form.accountId || ""} onChange={v => set("accountId",v)} items={accounts.filter(a => a.kind === "expense")} placeholder="Akun beban" />
        {input("startsOn","Mulai","date")}{input("endsOn","Berakhir","date")}{input("ceiling","Batas Rp")}{input("evidence","Dasar pembatasan")}
        <button className={button} disabled={busy || ["fundId","accountId","startsOn","endsOn","ceiling","evidence"].some(k => !form[k])}
          onClick={() => mutate({ action: "create_rule", ...form })}>Simpan rancangan</button>
      </div>}
      {data.rules.map((r: Row) => <div key={r.id} className="flex flex-wrap items-center gap-2 text-sm">
        <span>{data.funds.find((f: Row) => f.id === r.fund_id)?.name} · {accounts.find(a => a.id === r.account_id)?.name}
          {" · "}{r.starts_on}–{r.ends_on} · {money(r.ceiling)} · {r.approved_by ? "Disetujui" : "Rancangan"}</span>
        {!r.approved_by && r.created_by !== user?.uid && can("erp.action.post-journal") &&
          <button className={button} disabled={busy} onClick={() => mutate({ action: "approve_rule", id: r.id })}>Setujui</button>}
        {!r.approved_by && r.created_by === user?.uid && can("erp.action.manage-accounting") &&
          <button className={field} disabled={busy} onClick={() => mutate({ action: "discard_rule", id: r.id })}>Batalkan</button>}
      </div>)}
    </div>
  </div>;
}

export function RestrictedReleaseDisclosure({ entity, can }: { entity: string; can: (id: string) => boolean }) {
  const { user } = useAuth();
  const [from, setFrom] = useState(""), [to, setTo] = useState("");
  const [data, setData] = useState<Row | null>(null), [journal, setJournal] = useState(""), [evidence, setEvidence] = useState("");
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const sequence = useRef(0);
  useEffect(() => () => { ++sequence.current; }, []);
  useEffect(() => {
    ++sequence.current; setData(null); setJournal(""); setEvidence(""); setAmount(""); setError(""); setBusy(false);
  }, [entity]);
  function reset() { ++sequence.current; setData(null); setJournal(""); setEvidence(""); setAmount(""); setError(""); setBusy(false); }
  async function load(offset = 0) {
    const current = ++sequence.current;
    setBusy(true); setError("");
    if (!offset) { setData(null); setJournal(""); setAmount(""); }
    try {
      const result = await request("restricted-releases?" + new URLSearchParams({ entity, from, to, offset: String(offset) }));
      if (current !== sequence.current) return;
      if (!offset) setData(result);
      else {
        if (!data?.revision || result.revision !== data.revision || result.entriesCount !== data.entriesCount
          || result.allocationsCount !== data.allocationsCount || (result.nextOffset != null && result.nextOffset <= offset)) {
          setData(null); setJournal(""); setAmount("");
          throw new Error("Data pengungkapan berubah. Tampilkan kembali laporan sebelum mengunduh.");
        }
        const entries = [...(data.entries || []), ...(result.entries || [])];
        const allocations = [...(data.allocation_candidates || []), ...(result.allocation_candidates || [])];
        if (result.nextOffset == null && (entries.length !== result.entriesCount || allocations.length !== result.allocationsCount)) {
          setData(null); setJournal(""); setAmount("");
          throw new Error("Halaman pengungkapan belum lengkap. Muat ulang laporan.");
        }
        setData({ ...result, entries, allocation_candidates: allocations });
      }
    } catch (e) { if (current === sequence.current) setError(accountingUserMessage(e)); }
    finally { if (current === sequence.current) setBusy(false); }
  }
  async function save(payload: Row) {
    setBusy(true); setError("");
    try {
      const full = { ...payload, entityId: entity };
      const lease = await pendingMutationIds.acquire("erp:accounting:release:" + payload.action,
        { tenantId: user?.tenantId, actorId: user?.uid, payload: full });
      await request("restricted-release-mutations", { requestId: lease.requestId, payload: full });
      lease.clear(); setJournal(""); setEvidence(""); setAmount(""); await load();
    } catch (e) { setError(accountingUserMessage(e)); } finally { setBusy(false); }
  }
  const events: Row[] = [];
  const choices: Row[] = (data?.allocation_candidates || []).map((r: Row) => ({ ...r,
    id: [r.journal_id, r.debit_line_no, r.credit_line_no].join(":"),
    name: r.number + " · " + r.date + " · " + r.from_fund + " → " + r.to_fund
      + " · Baris " + r.debit_line_no + "/" + r.credit_line_no + " · " + money(r.amount) }));
  const selected = choices.find(r => r.id === journal);
  const validAmount = Boolean(selected && /^\d{1,20}$/.test(amount) && BigInt(amount) > 0n && BigInt(amount) <= BigInt(selected.amount));
  for (const r of data?.entries || []) {
    if (r.status !== "approved") continue;
    if (r.date >= from && r.date <= to) events.push({ ...r, event_date: r.date, movement: "Pelepasan", value: r.amount });
    if (r.reversal_date && r.reversal_date >= from && r.reversal_date <= to)
      events.push({ ...r, event_date: r.reversal_date, movement: "Pembalikan", value: (-BigInt(r.amount)).toString() });
  }
  events.sort((a, b) => String(a.event_date).localeCompare(String(b.event_date)));
  const total = events.reduce((sum, r) => sum + BigInt(r.value), 0n).toString();
  const table = tabularReport("Pelepasan pembatasan dana", from + " – " + to,
    [["Tanggal","event_date"],["Jurnal","number"],["Baris debit","debit_line_no"],["Baris kredit","credit_line_no"],["Dari dana","from_fund"],["Ke dana","to_fund"],
      ["Jenis","movement"],["Nominal","value",true],["Dasar","evidence"]], events);
  return <section className={panel}>
    <h3 className="font-semibold">Pengungkapan pelepasan pembatasan dana</h3>
    <p className="text-sm">Pilih pasangan baris aset neto pada jurnal terposting dan tentukan nominal pelepasan. Nominal tersedia memperhitungkan alokasi yang masih diperiksa dan yang disetujui. Persetujuan tidak mengubah jurnal. Pembalikan terposting diperhitungkan pada tanggal pembalikan.</p>
    <div className="flex flex-wrap items-end gap-2">
      <label className="grid gap-1 text-sm">Mulai<input type="date" className={field} value={from} onChange={e => { reset(); setFrom(e.target.value); }} /></label>
      <label className="grid gap-1 text-sm">Sampai<input type="date" className={field} value={to} onChange={e => { reset(); setTo(e.target.value); }} /></label>
      <button className={button} disabled={busy || !entity || !from || !to || from > to} onClick={() => void load()}>Tampilkan pengungkapan</button>
    </div>
    {error && <p role="alert">{error}</p>}
    {data && <>
      {data.nextOffset == null && <p className="font-semibold">Pelepasan bersih {money(total)}</p>}
      {data.nextOffset == null && !!events.length && can("erp.action.export-restricted-funds") && <ReportDownloads filename="pelepasan-dana" table={table} />}
      {data.nextOffset == null && !events.length && <p>Belum ada pelepasan yang disetujui pada periode ini.</p>}
      {data.nextOffset != null && <div><p className="text-sm">Muat seluruh halaman untuk melihat total dan mengunduh laporan.</p>
        <button type="button" className={field} disabled={busy} onClick={() => void load(data.nextOffset)}>Muat pengungkapan berikutnya</button></div>}
      {events.map(r => <p key={r.id + r.movement} className="text-sm">{r.event_date} · Jurnal {r.number} · Baris {r.debit_line_no}/{r.credit_line_no} · {r.from_fund} → {r.to_fund} · {r.movement} {money(r.value)}</p>)}
      {can("erp.action.manage-accounting") && <div className="flex flex-wrap items-end gap-2">
        <Select value={journal} onChange={v => { setJournal(v); setAmount(choices.find(r => r.id === v)?.amount || ""); }}
          placeholder="Pasangan baris jurnal" items={choices} />
        <label className="grid gap-1 text-sm">Nominal pelepasan<input className={field} inputMode="numeric" value={amount} onChange={e => setAmount(e.target.value)} /></label>
        <label className="grid gap-1 text-sm">Dasar pelepasan<input className={field} value={evidence} maxLength={1000} onChange={e => setEvidence(e.target.value)} /></label>
        <button className={button} disabled={busy || !validAmount || evidence.trim().length < 3} onClick={() => selected && void save({
          action: "create", journalId: selected.journal_id, debitLine: selected.debit_line_no, creditLine: selected.credit_line_no, amount, evidence
        })}>Ajukan pengungkapan</button>
      </div>}
      {(data.entries || []).filter((r: Row) => r.status === "draft").map((r: Row) => <div key={r.id} className="flex flex-wrap items-center gap-2 text-sm">
        <span>Menunggu pemeriksaan · Jurnal {r.number} · {r.evidence}</span>
        {can("erp.action.post-journal") && <><button className={button} disabled={busy || r.created_by === user?.uid}
          onClick={() => void save({ action: "approve", id: r.id })}>Setujui</button>
          <button className={field} disabled={busy || r.created_by === user?.uid} onClick={() => void save({ action: "discard", id: r.id })}>Tolak</button></>}
      </div>)}
    </>}
  </section>;
}

function RestrictedFundActivity({ entity, canExport }: { entity: string; canExport: boolean }) {
  const [from, setFrom] = useState(""), [to, setTo] = useState("");
  const [report, setReport] = useState<Row | null>(null), [detail, setDetail] = useState<Row[]>([]);
  const [fund, setFund] = useState(""), [offset, setOffset] = useState(0);
  const [journal, setJournal] = useState(""), [journalLines, setJournalLines] = useState<Row[]>([]);
  const [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const sequence = useRef(0);
  useEffect(() => () => { ++sequence.current; }, []);
  function reset() {
    ++sequence.current; setReport(null); setDetail([]); setFund(""); setOffset(0); setJournal(""); setJournalLines([]); setError(""); setBusy(false);
  }
  async function load(selected = "", page = 0) {
    const current = ++sequence.current;
    setBusy(true); setError("");
    try {
      const params = new URLSearchParams({ entity, from, to, offset: String(page) });
      if (selected) params.set("fund", selected);
      const result = await request("restricted-fund-activity?" + params);
      if (current !== sequence.current) return;
      if (selected) { setDetail(result.detail || []); setFund(selected); setOffset(page); setJournal(""); setJournalLines([]); }
      else { setReport(result); setDetail([]); setFund(""); setOffset(0); }
    } catch (e) { if (current === sequence.current) setError(accountingUserMessage(e)); }
    finally { if (current === sequence.current) setBusy(false); }
  }
  async function openJournal(id: string) {
    const current = ++sequence.current;
    setBusy(true); setError(""); setJournal(""); setJournalLines([]);
    try {
      const result = await request("journal?" + new URLSearchParams({ entity, id }));
      if (current === sequence.current) { setJournal(id); setJournalLines(result.lines || []); }
    } catch (e) { if (current === sequence.current) setError(accountingUserMessage(e)); }
    finally { if (current === sequence.current) setBusy(false); }
  }
  const rows: Row[] = report?.rows || [];
  const table = report && tabularReport("Mutasi aset neto dana terikat", from + " – " + to,
    [["Kode dana","code"],["Dana","name"],["Saldo awal","opening",true],["Penghasilan","income",true],
      ["Beban","expense",true],["Mutasi aset neto","netAssetMovement",true],["Saldo akhir","closing",true]], rows);
  return <section className={panel}>
    <h3 className="font-semibold">Mutasi aset neto dana terikat</h3>
    <p className="text-sm">Rincian analitis berdasarkan akun penghasilan, beban, dan aset neto pada jurnal terposting. Mutasi aset neto mencakup penutupan dan reklasifikasi yang dicatat. Nilai ini tidak otomatis menunjukkan pelepasan pembatasan atau saldo kas.</p>
    <div className="flex flex-wrap items-end gap-2">
      <label className="grid gap-1 text-sm">Mulai<input type="date" className={field} value={from} onChange={e => { reset(); setFrom(e.target.value); }} /></label>
      <label className="grid gap-1 text-sm">Sampai<input type="date" className={field} value={to} onChange={e => { reset(); setTo(e.target.value); }} /></label>
      <button className={button} disabled={!entity || !from || !to || from > to || busy} onClick={() => void load()}>Tampilkan</button>
    </div>
    {error && <p role="alert">{error}</p>}
    {report && !rows.length && <p>Belum ada jurnal dana terikat dalam cakupan laporan.</p>}
    {!!rows.length && <>
      <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr>
        {["Dana","Saldo awal","Penghasilan","Beban","Mutasi aset neto","Saldo akhir","Rincian"].map(h => <th key={h} className="p-2">{h}</th>)}
      </tr></thead><tbody>{rows.map(r => <tr key={r.id} className="border-t border-slate-300 dark:border-white/10">
        <td className="p-2">{r.code} · {r.name}</td>
        {["opening","income","expense","netAssetMovement","closing"].map(k => <td key={k} className="p-2">{money(r[k])}</td>)}
        <td className="p-2"><button className={field} disabled={busy} onClick={() => void load(r.id)}>Jurnal</button></td>
      </tr>)}</tbody></table></div>
      {canExport && table && <ReportDownloads filename="mutasi-aset-neto-dana-terikat" table={table} />}
    </>}
    {fund && <div className="space-y-2"><h4 className="font-semibold">Rincian jurnal · {rows.find(r => r.id === fund)?.name}</h4>
      {detail.slice(0,100).map(r => <div key={r.journal_id + ":" + r.line_no} className="flex flex-wrap items-center gap-2 text-sm">
        <span>{r.date} · Jurnal {r.number} · {r.account_code} {r.account_name} · Debit {money(r.debit)} · Kredit {money(r.credit)}</span>
        <button className={field} disabled={busy} onClick={() => void openJournal(r.journal_id)}>Lihat jurnal</button>
      </div>)}
      {!detail.length && <p>Belum ada mutasi pada periode ini.</p>}
      <div className="flex gap-2">
        <button className={field} disabled={busy || !offset} onClick={() => void load(fund, Math.max(0,offset-100))}>Sebelumnya</button>
        <button className={field} disabled={busy || detail.length <= 100 || offset >= 1000000} onClick={() => void load(fund,offset+100)}>Berikutnya</button>
      </div>
      {journal && <div className="space-y-1 rounded-lg border border-slate-300 p-3 dark:border-white/15">
        <h4 className="font-semibold">Rincian jurnal</h4>
        {journalLines.map((l, i) => <p key={i} className="text-sm">{l.code} · {l.name} · Debit {money(l.debit)} · Kredit {money(l.credit)}</p>)}
      </div>}
    </div>}
  </section>;
}

export function RestrictedFundReport({ entity, canExport }: { entity: string; canExport: boolean }) {
  const [cutoff, setCutoff] = useState("");
  const [report, setReport] = useState<Row | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const sequence = useRef(0);
  useEffect(() => {
    ++sequence.current; setReport(null); setError(""); setBusy(false);
    return () => { ++sequence.current; };
  }, [entity]);
  async function load() {
    const current = ++sequence.current;
    setBusy(true); setError(""); setReport(null);
    try {
      const result = await request("restricted-fund-report?" + new URLSearchParams({ entity, cutoff }));
      if (current === sequence.current) setReport(result);
    } catch (e) {
      if (current === sequence.current) setError(accountingUserMessage(e));
    } finally { if (current === sequence.current) setBusy(false); }
  }
  async function loadMore() {
    const offset = report?.nextOffset;
    if (offset == null || busy) return;
    const current = ++sequence.current;
    setBusy(true); setError("");
    try {
      const result = await request("restricted-fund-report?" + new URLSearchParams({ entity, cutoff, offset: String(offset) }));
      if (current !== sequence.current) return;
      if (!report.revision || result.revision !== report.revision) {
        throw new Error("Data laporan berubah. Tampilkan kembali laporan sebelum mengunduh.");
      }
      if (result.nextOffset != null && result.nextOffset <= offset) throw new Error("Posisi laporan tidak berubah. Muat ulang laporan.");
      setReport(previous => {
        if (!previous) return previous;
        const key = (row: Row) => row.rule_id || row.fund_code + ":" + row.account_code;
        const merged = new Map<string, Row>((previous.rows || []).map((row: Row) => [key(row), row]));
        for (const row of result.rows || []) merged.set(key(row), row);
        return { ...previous, rows: [...merged.values()], nextOffset: result.nextOffset };
      });
    } catch (e) { if (current === sequence.current) setError(accountingUserMessage(e)); }
    finally { if (current === sequence.current) setBusy(false); }
  }
  const rows: Row[] = report?.rows || [];
  const table = report && tabularReport("Pertanggungjawaban dana terikat", "Sampai " + report.cutoff,
    [["Kode dana", "fund_code"], ["Dana", "fund_name"], ["Akun", "account_code"], ["Nama akun", "account_name"],
      ["Mulai", "starts_on"], ["Berakhir", "ends_on"], ["Batas", "ceiling", true], ["Terpakai", "spent", true],
      ["Sisa batas", "remaining", true], ["Dasar", "evidence"]], rows);
  return <section className={panel}>
    <h3 className="font-semibold">Pertanggungjawaban dana terikat</h3>
    <p className="text-sm">Tinjau beban terposting terhadap batas pengeluaran yang disetujui, termasuk beban tanpa aturan. Angka ini tidak menunjukkan saldo kas.</p>
    <div className="flex flex-wrap items-end gap-2">
      <label className="grid gap-1 text-sm">Tanggal batas
        <input type="date" className={field} value={cutoff} onChange={e => {
          ++sequence.current; setCutoff(e.target.value); setReport(null); setError(""); setBusy(false);
        }} />
      </label>
      <button className={button} disabled={!entity || !cutoff || busy} onClick={() => void load()}>Tampilkan laporan</button>
    </div>
    {error && <p role="alert">{error}</p>}
    {report && !rows.length && <p>Belum ada aturan atau beban dana terikat sampai tanggal ini.</p>}
    {!!rows.length && <>
      <div className="overflow-x-auto"><table className="w-full text-left text-sm">
        <thead><tr>{["Dana / akun", "Masa aturan", "Batas", "Terpakai", "Sisa batas"].map(h => <th key={h} className="p-2">{h}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={r.rule_id || "unmapped-" + i} className="border-t border-slate-300 dark:border-slate-700">
          <td className="p-2">{r.fund_code} · {r.fund_name}<br />{r.account_code} · {r.account_name}</td>
          <td className="p-2">{r.rule_id ? r.starts_on + " – " + r.ends_on : "Belum dipetakan"}</td>
          <td className="p-2">{money(r.ceiling ?? undefined)}</td><td className="p-2">{money(r.spent)}</td>
          <td className="p-2">{money(r.remaining ?? undefined)}</td>
        </tr>)}</tbody>
      </table></div>
      {canExport && table && report?.nextOffset == null && <ReportDownloads filename="pertanggungjawaban-dana-terikat" table={table} />}
    </>}
    {report?.nextOffset != null && <div className="space-y-2">
      <button type="button" className={field} disabled={busy} onClick={() => void loadMore()}>Muat baris berikutnya</button>
      <p className="text-sm">Muat seluruh halaman untuk mengunduh laporan lengkap.</p>
    </div>}
  </section>;
}

function BudgetComparison({ entity, accounts }: { entity: string; accounts: Row[] }) {
  const { role, user } = useAuth();
  const can = (id: string) => Boolean(role && isRolePermissionAllowed(role as UserRole, id, user?.modulePermissions));
  const [plans, setPlans] = useState<Row[]>([]);
  const [plan, setPlan] = useState("");
  const [lines, setLines] = useState<Row[]>([]);
  const [selection, setSelection] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const refresh = useCallback(async () => {
    if (!entity) return;
    const data = await request("budget?" + new URLSearchParams({ entity, ...(plan ? { plan } : {}) }));
    if (!plan) setPlans(data.plans || []);
    setLines(data.lines || []);
  }, [entity, plan]);
  useEffect(() => { refresh().catch(e => setError(accountingUserMessage(e))); }, [refresh]);
  const set = (key: string, value: string) => setSelection(old => ({ ...old, [key]: value }));
  async function mutate(payload: Row) {
    setBusy(true); setError("");
    try {
      const full = { ...payload, entityId: entity, planId: plan };
      const lease = await pendingMutationIds.acquire("erp:accounting:budget:" + payload.action,
        { tenantId: user?.tenantId, actorId: user?.uid, payload: full });
      await request("budget-mutations", { requestId: lease.requestId, payload: full });
      lease.clear(); setSelection({}); await refresh();
    } catch (e) { setError(accountingUserMessage(e)); } finally { setBusy(false); }
  }
  return <div className="space-y-4">
    {error && <p role="alert">{error}</p>}
    <div className={panel}><h3 className="font-semibold">Realisasi RKAT dari buku besar</h3>
      <p className="text-sm text-slate-500">Realisasi dihitung dari beban terposting pada unit dan rentang tanggal RKAT. Satu akun dipetakan ke satu alokasi per rencana.</p>
      <Select value={plan} onChange={v => { setPlan(v); setLines([]); setError(""); }} items={plans} placeholder="Pilih RKAT disetujui" />
      {can("erp.action.export-budget-realization") && !!lines.length && <ReportDownloads filename="realisasi-rkat" table={tabularReport("Realisasi RKAT", "RKAT terpilih",
        [["Kategori", "category"], ["Alokasi", "allocated", true], ["Realisasi", "actual", true]], lines)} />}
    </div>
    {lines.map((l: Row) => <div key={l.id} className={panel}>
      <h4 className="font-semibold">{l.category}</h4><p className="text-sm">Alokasi {money(l.allocated)} · Realisasi {money(l.actual)}
        {l.actual != null && <> · Sisa {money((BigInt(l.allocated) - BigInt(l.actual)).toString())}</>}</p>
      {l.mapping && <p className="text-sm">{accounts.find(a => a.id === l.mapping.accountId)?.name || "Akun beban"} ·
        {l.mapping.approvedBy ? " Disetujui" : " Menunggu persetujuan"}</p>}
      {!l.mapping && can("erp.action.manage-accounting") && <div className="flex flex-wrap gap-2">
        <Select value={selection["account-" + l.id] || ""} onChange={v => set("account-" + l.id,v)}
          items={accounts.filter(a => a.kind === "expense")} placeholder="Akun beban" />
        <input className={field} placeholder="Dasar pemetaan" value={selection["reason-" + l.id] || ""}
          onChange={e => set("reason-" + l.id,e.target.value)} />
        <button className={button} disabled={busy || !selection["account-" + l.id] || !selection["reason-" + l.id]}
          onClick={() => mutate({ action: "create_mapping", lineId: l.id, accountId: selection["account-" + l.id],
            rationale: selection["reason-" + l.id] })}>Simpan pemetaan</button>
      </div>}
      {l.mapping && !l.mapping.approvedBy && <div className="flex gap-2">
        {l.mapping.createdBy !== user?.uid && can("erp.action.post-journal") &&
          <button className={button} disabled={busy} onClick={() => mutate({ action: "approve_mapping", id: l.mapping.id })}>Setujui</button>}
        {l.mapping.createdBy === user?.uid && can("erp.action.manage-accounting") &&
          <button className={field} disabled={busy} onClick={() => mutate({ action: "discard_mapping", id: l.mapping.id })}>Batalkan</button>}
      </div>}
    </div>)}
  </div>;
}

export function FixedAssetRollforward({ entity, canExport }: { entity: string; canExport: boolean }) {
  const [from, setFrom] = useState(""); const [to, setTo] = useState("");
  const [report, setReport] = useState<Row | null>(null); const [error, setError] = useState("");
  const [busy, setBusy] = useState(false); const sequence = useRef(0);
  useEffect(() => {
    ++sequence.current; setReport(null); setError(""); setBusy(false);
    return () => { ++sequence.current; };
  }, [entity]);
  function change(setter: (v: string) => void, value: string) {
    ++sequence.current; setter(value); setReport(null); setError(""); setBusy(false);
  }
  async function load() {
    const current = ++sequence.current; setBusy(true); setError(""); setReport(null);
    try {
      const result = await request("fixed-asset-rollforward?" + new URLSearchParams({ entity, from, to }));
      if (current === sequence.current) setReport(result);
    } catch (e) { if (current === sequence.current) setError(accountingUserMessage(e)); }
    finally { if (current === sequence.current) setBusy(false); }
  }
  async function loadMore() {
    const cursor = report?.nextCursor;
    if (!cursor || busy) return;
    const current = ++sequence.current; setBusy(true); setError("");
    try {
      const result = await request("fixed-asset-rollforward?" + new URLSearchParams({
        entity, from, to, code: cursor.code, id: cursor.id,
      }));
      if (current !== sequence.current) return;
      if (!report.revision || result.revision !== report.revision) {
        throw new Error("Data laporan berubah. Tampilkan kembali laporan sebelum mengunduh.");
      }
      if (result.nextCursor?.id === cursor.id && result.nextCursor?.code === cursor.code) {
        throw new Error("Posisi laporan tidak berubah. Muat ulang laporan.");
      }
      setReport(previous => {
        if (!previous) return previous;
        const merged = new Map<string, Row>((previous.rows || []).map((row: Row) => [row.id, row]));
        for (const row of result.rows || []) merged.set(row.id, row);
        return { ...previous, rows: [...merged.values()], nextCursor: result.nextCursor };
      });
    } catch (e) { if (current === sequence.current) setError(accountingUserMessage(e)); }
    finally { if (current === sequence.current) setBusy(false); }
  }
  const columns: Column[] = [["Kode", "code"], ["Aset", "name"], ["Biaya awal", "openingCost", true],
    ["Penambahan", "additions", true], ["Pelepasan neto", "disposals", true], ["Biaya akhir", "closingCost", true],
    ["Akumulasi awal", "openingAccum", true], ["Akumulasi bawaan", "openingAdjustment", true],
    ["Penyusutan neto", "depreciation", true], ["Akumulasi pelepasan", "disposalAccum", true],
    ["Akumulasi akhir", "closingAccum", true], ["Nilai buku", "bookValue", true]];
  const rows: Row[] = report?.rows || [];
  return <section className={panel}>
    <h3 className="font-semibold">Laporan mutasi aset tetap</h3>
    <div className="flex flex-wrap items-end gap-2">
      <label className="grid gap-1 text-sm">Dari<input className={field} type="date" value={from} onChange={e => change(setFrom, e.target.value)} /></label>
      <label className="grid gap-1 text-sm">Sampai<input className={field} type="date" value={to} onChange={e => change(setTo, e.target.value)} /></label>
      <button className={button} disabled={busy || !entity || !from || !to || to < from} onClick={() => void load()}>Tampilkan laporan</button>
    </div>
    {error && <p role="alert">{error}</p>}
    {report && <><div className="overflow-x-auto"><table className="min-w-full text-left text-sm">
      <thead><tr>{columns.map(([label]) => <th key={label} className="p-2">{label}</th>)}</tr></thead>
      <tbody>{rows.map(row => <tr key={row.id}>{columns.map(([, key, numeric]) =>
        <td key={key} className="whitespace-nowrap p-2">{numeric ? money(row[key]) : row[key]}</td>)}</tr>)}</tbody>
    </table></div>{!rows.length && <p>Belum ada aset disetujui pada periode ini.</p>}
      {report.nextCursor && <button type="button" className={field} disabled={busy}
        onClick={() => void loadMore()}>Muat aset berikutnya</button>}
      {report.nextCursor && <p className="text-sm">Muat seluruh halaman untuk mengunduh laporan lengkap.</p>}
      {canExport && !report.nextCursor && !!rows.length && <ReportDownloads filename="mutasi-aset-tetap" table={tabularReport("Mutasi aset tetap", from + " – " + to, columns, rows)} />}</>}
  </section>;
}

function FixedAssetReconciliation({ entity, canExport }: { entity: string; canExport: boolean }) {
  const [cutoff, setCutoff] = useState("");
  const [report, setReport] = useState<Row | null>(null); const [error, setError] = useState("");
  const [busy, setBusy] = useState(false); const sequence = useRef(0);
  useEffect(() => () => { ++sequence.current; }, []);
  async function load() {
    const current = ++sequence.current; setBusy(true); setError(""); setReport(null);
    try {
      const result = await request("fixed-asset-reconciliation?" + new URLSearchParams({ entity, cutoff }));
      if (current === sequence.current) setReport(result);
    } catch (e) { if (current === sequence.current) setError(accountingUserMessage(e)); }
    finally { if (current === sequence.current) setBusy(false); }
  }
  const columns: Column[] = [["Kode akun", "code"], ["Nama akun", "name"], ["Register", "registerBalance", true],
    ["Buku besar", "ledgerBalance", true], ["Selisih", "difference", true]];
  const rows: Row[] = report?.rows || [];
  return <section className={panel}>
    <h3 className="font-semibold">Pencocokan aset tetap</h3>
    <p className="text-sm">Bandingkan saldo register dengan buku besar untuk akun aset dan akumulasi yang dipetakan. Saldo menggunakan debit dikurangi kredit.</p>
    <div className="flex flex-wrap items-end gap-2">
      <label className="grid gap-1 text-sm">Tanggal batas<input className={field} type="date" value={cutoff} onChange={e => {
        ++sequence.current; setCutoff(e.target.value); setReport(null); setError(""); setBusy(false);
      }} /></label>
      <button className={button} disabled={busy || !entity || !cutoff} onClick={() => void load()}>Tampilkan pencocokan</button>
    </div>
    {error && <p role="alert">{error}</p>}
    {report && <><div className="overflow-x-auto"><table className="min-w-full text-left text-sm">
      <thead><tr>{columns.map(([label]) => <th key={label} className="p-2">{label}</th>)}<th className="p-2">Status</th></tr></thead>
      <tbody>{rows.map(row => <tr key={row.id}>{columns.map(([, key, numeric]) =>
        <td key={key} className="whitespace-nowrap p-2">{numeric ? money(row[key]) : row[key]}</td>)}
        <td className="p-2">{BigInt(row.difference) === 0n ? "Sesuai" : "Perlu ditinjau"}</td></tr>)}</tbody>
    </table></div>{!rows.length && <p>Belum ada register aset yang disetujui pada tanggal ini.</p>}
      {canExport && !!rows.length && <ReportDownloads filename="rekonsiliasi-aset-tetap" table={tabularReport("Rekonsiliasi aset tetap", cutoff, columns, rows)} />}</>}
  </section>;
}

function FixedAssets({ entity, accounts, onChanged }: { entity: string; accounts: Row[]; onChanged: () => Promise<void> }) {
  const { role, user } = useAuth();
  const can = (id: string) => Boolean(role && isRolePermissionAllowed(role as UserRole, id, user?.modulePermissions));
  const [data, setData] = useState<Row>({ facilities: [], basisLines: [], assets: [] });
  const [form, setForm] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const set = (k: string, v: string) => setForm(old => ({ ...old, [k]: v }));
  const refresh = useCallback(async () => {
    if (entity) setData(await request("fixed-assets?" + new URLSearchParams({ entity })));
  }, [entity]);
  useEffect(() => { refresh().catch(e => setError(accountingUserMessage(e))); }, [refresh]);
  async function mutate(payload: Row, post = false) {
    setBusy(true); setError(""); setNotice("");
    try {
      const full = { ...payload, entityId: entity };
      const lease = await pendingMutationIds.acquire("erp:accounting:assets:" + payload.action,
        { tenantId: user?.tenantId, actorId: user?.uid, payload: full });
      await request(post ? "mutations" : "fixed-asset-mutations", { requestId: lease.requestId, payload: full });
      lease.clear(); setForm({}); setNotice(post ? "Jurnal berhasil diposting." : "Perubahan berhasil disimpan.");
      await refresh(); await onChanged();
    } catch (e) { setError(accountingUserMessage(e)); } finally { setBusy(false); }
  }
  const input = (key: string, label: string, type = "text") => <label className="grid gap-1 text-sm">{label}
    <input className={field} type={type} value={form[key] || ""} onChange={e => set(key, e.target.value)} /></label>;
  const select = (key: string, label: string, items: Row[]) => <Select value={form[key] || ""} onChange={v => set(key, v)}
    items={items} placeholder={label} />;
  const basisItems = (credit: boolean) => data.basisLines.filter((l: Row) => BigInt(credit ? l.credit : l.debit) > 0n).map((l: Row) => ({
    id: l.journal_id + ":" + l.line_no, name: `${l.number} · ${l.journal_date} · ${l.account_name} · ${money(credit ? l.credit : l.debit)}`
  }));
  const line = (key: string) => data.basisLines.find((l: Row) => l.journal_id + ":" + l.line_no === form[key]);
  const createRegister = () => {
    const basis = line("basis"), opening = line("opening");
    if (!basis) return;
    void mutate({ action: "create_register", facilityId: form.facilityId, basisJournalId: basis.journal_id,
      basisLine: basis.line_no, assetAccountId: basis.account_id, accumulatedAccountId: form.accumulatedAccountId,
      expenseAccountId: form.expenseAccountId, residual: form.residual, openingAccumulated: opening ? opening.credit : "0",
      ...(opening ? { openingJournalId: opening.journal_id, openingLine: opening.line_no } : {}),
      startsOn: form.startsOn, remainingMonths: Number(form.remainingMonths), evidence: form.evidence });
  };
  const available = data.facilities.filter((f: Row) => f.status === "active" && !data.assets.some((a: Row) => a.facility_id === f.id));
  return <div className="space-y-4">
    {error && <p role="alert">{error}</p>}{notice && <p role="status">{notice}</p>}
    <FixedAssetRollforward entity={entity} canExport={can("erp.action.export-accounting-reports")} />
    <FixedAssetReconciliation entity={entity} canExport={can("erp.action.export-accounting-reports")} />
    <div className={panel}><h3 className="font-semibold">Register aset tetap</h3>
      {can("erp.action.export-accounting-reports") && !!data.assets.length && <ReportDownloads filename="register-aset-tetap" table={tabularReport("Register aset tetap", "Badan hukum terpilih",
        [["Kode", "code"], ["Aset", "name"], ["Perolehan", "cost", true], ["Residu", "residual", true],
          ["Masa manfaat (bulan)", "remaining_months", true], ["Status", "status"]], data.assets)} />}
      <p className="text-sm text-slate-500">Hubungkan aset operasional dengan jurnal perolehan terposting. Tetapkan masa manfaat dan nilai residu sesuai kebijakan yang disetujui.</p>
      {can("erp.action.manage-accounting") && <div className="flex flex-wrap items-end gap-2">
        {select("facilityId", "Aset operasional", available)}
        {select("basis", "Baris debit perolehan", basisItems(false))}
        {select("opening", "Akumulasi awal (jika ada)", basisItems(true))}
        {select("accumulatedAccountId", "Akun akumulasi", accounts.filter(a => a.kind === "asset" && a.normal_side === "credit"))}
        {select("expenseAccountId", "Akun beban penyusutan", accounts.filter(a => a.kind === "expense"))}
        {input("residual", "Nilai residu (Rp)")}{input("startsOn", "Awal bulan penyusutan", "date")}
        {input("remainingMonths", "Sisa masa manfaat (bulan)")}{input("evidence", "Dasar kebijakan / dokumen")}
        <button className={button} disabled={busy || !entity || !form.facilityId || !form.basis || !form.accumulatedAccountId ||
          !form.expenseAccountId || !form.residual || !form.startsOn || !form.remainingMonths || !form.evidence}
          onClick={createRegister}>Simpan register</button>
      </div>}
    </div>
    {data.assets.map((a: Row) => <div key={a.id} className={panel}>
      <h3 className="font-semibold">{a.code} · {a.name}</h3>
      <p className="text-sm">{money(a.cost)} · Residu {money(a.residual)} · {a.state.months}/{a.remaining_months} bulan
        {" · "}Akumulasi {money((BigInt(a.opening_accumulated) + BigInt(a.state.depreciation)).toString())}
        {" · "}{a.status === "approved" ? "Disetujui" : "Rancangan"}</p>
      {a.status === "draft" && <div className="flex gap-2">
        {can("erp.action.post-journal") && a.created_by !== user?.uid &&
          <button className={button} disabled={busy} onClick={() => mutate({ action: "approve_register", assetId: a.id })}>Setujui register</button>}
        {can("erp.action.manage-accounting") && a.created_by === user?.uid &&
          <button className={field} disabled={busy} onClick={() => mutate({ action: "discard_register", assetId: a.id })}>Batalkan rancangan</button>}
      </div>}
      {a.events.map((ev: Row) => <div key={ev.journalId} className="flex flex-wrap items-center gap-2 text-sm">
        <span>{{ depreciation: "Penyusutan", disposal: "Pelepasan", reverse_depreciation: "Pembalikan penyusutan",
          reverse_disposal: "Pembalikan pelepasan" }[ev.kind as string]} · {ev.date} · {money(ev.amount)} ·
          {ev.status === "posted" ? "Terposting" : "Rancangan"}</span>
        {ev.status === "draft" && can("erp.action.post-journal") && ev.createdBy !== user?.uid &&
          <button className={button} disabled={busy} onClick={() => mutate({ action: "post_journal", id: ev.journalId }, true)}>Setujui & posting</button>}
        {ev.status === "draft" && can("erp.action.create-journal") && ev.createdBy === user?.uid &&
          <button className={field} disabled={busy} onClick={() => mutate({ action: "discard_draft", assetId: a.id, journalId: ev.journalId })}>Batalkan rancangan</button>}
        {ev.status === "posted" && ["depreciation", "disposal"].includes(ev.kind) && can("erp.action.create-journal") &&
          <><input className={field} placeholder="Alasan pembalikan" value={form["reason-" + ev.journalId] || ""}
            onChange={e => set("reason-" + ev.journalId, e.target.value)} />
            <button className={field} disabled={busy || !form["reason-" + ev.journalId]}
              onClick={() => mutate({ action: "reverse_event", assetId: a.id, journalId: ev.journalId,
                reason: form["reason-" + ev.journalId] })}>Buat pembalikan</button></>}
      </div>)}
      {a.status === "approved" && can("erp.action.create-journal") && !a.events.some((ev: Row) => ev.status === "draft") &&
        <div className="flex flex-wrap items-end gap-2">
          {!a.state.disposed && a.state.months < a.remaining_months &&
            <button className={button} disabled={busy} onClick={() => mutate({ action: "depreciate", assetId: a.id })}>Buat penyusutan bulan berikutnya</button>}
          {!a.state.disposed && a.facility_status === "disposed" && <>
            {input("disposeDate-" + a.id, "Tanggal pelepasan", "date")}{input("proceeds-" + a.id, "Hasil pelepasan (Rp)")}
            {select("cash-" + a.id, "Akun kas", accounts.filter(x => x.kind === "asset"))}
            {select("loss-" + a.id, "Akun rugi", accounts.filter(x => x.kind === "expense"))}
            {select("gain-" + a.id, "Akun laba", accounts.filter(x => x.kind === "income"))}
            <button className={button} disabled={busy || !form["disposeDate-" + a.id] || !form["proceeds-" + a.id]}
              onClick={() => mutate({ action: "dispose", assetId: a.id, date: form["disposeDate-" + a.id],
                proceeds: form["proceeds-" + a.id], cashAccountId: form["cash-" + a.id],
                lossAccountId: form["loss-" + a.id], gainAccountId: form["gain-" + a.id] })}>Buat jurnal pelepasan</button>
          </>}
        </div>}
    </div>)}
  </div>;
}

function Payables({ entity, accounts, units, funds, onChanged }: {
  entity: string; accounts: Row[]; units: Row[]; funds: Row[]; onChanged: () => Promise<void>;
}) {
  const { role, user } = useAuth();
  const can = (id: string) => Boolean(role && isRolePermissionAllowed(role as UserRole, id, user?.modulePermissions));
  const today = new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);
  const [cutoff, setCutoff] = useState(today);
  const [offset, setOffset] = useState(0);
  const [data, setData] = useState<Row>({ suppliers: [], payables: [], aging: {} });
  const [procurementOrders, setProcurementOrders] = useState<Row[]>([]);
  const [procurementAvailable, setProcurementAvailable] = useState(false);
  const [form, setForm] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const canReadProcurement = can("erp.action.create-journal") && can("erp.field.accounting-amounts")
    && can("ga.tab.procurement") && can("ga.field.procurement-prices");
  const set = (key: string, value: string) => setForm((old) => ({ ...old, [key]: value }));
  const refresh = useCallback(async () => {
    if (entity && cutoff) setData(await request("payables?" + new URLSearchParams({ entity, cutoff, offset: String(offset) })));
  }, [entity, cutoff, offset]);
  useEffect(() => { refresh().catch((e) => setError(accountingUserMessage(e))); }, [refresh]);
  useEffect(() => {
    let active = true;
    if (!entity || !canReadProcurement) { setProcurementOrders([]); setProcurementAvailable(false); return () => { active = false; }; }
    request("payables/procurement-orders?" + new URLSearchParams({ entity }))
      .then((result) => { if (active) { setProcurementAvailable(result.available !== false); setProcurementOrders(result.orders || []); } })
      .catch((e) => { if (active) { setProcurementAvailable(false); setError(accountingUserMessage(e)); } });
    return () => { active = false; };
  }, [entity, canReadProcurement]);
  async function mutate(payload: Row, post = false) {
    setBusy(true); setError(""); setNotice("");
    try {
      const full = { ...payload, entityId: entity };
      const lease = await pendingMutationIds.acquire("erp:accounting:payables:" + payload.action,
        { tenantId: user?.tenantId, actorId: user?.uid, payload: full });
      const result = await request(post ? "mutations" : "payable-mutations", { requestId: lease.requestId, payload: full });
      lease.clear(); setForm({}); setNotice(post ? "Jurnal berhasil diposting." : "Perubahan berhasil disimpan.");
      await refresh(); await onChanged();
      return result;
    } catch (e) { setError(accountingUserMessage(e)); }
    finally { setBusy(false); }
  }
  const input = (key: string, label: string, type = "text") => <label className="grid gap-1 text-sm">{label}
    <input className={field} type={type} value={form[key] || ""} onChange={(e) => set(key, e.target.value)} /></label>;
  const submit = (action: string, required: string[]) => <button className={button} disabled={busy || !entity || required.some((k) => !form[k])}
    onClick={() => mutate({ action, ...form })}>Simpan rancangan</button>;
  const agingLabels = [["current","Belum jatuh tempo"],["days1to30","1–30 hari"],["days31to60","31–60 hari"],
    ["days61to90","61–90 hari"],["over90","Lebih dari 90 hari"]];
  return <div className="space-y-4">
    <div className={panel}>
      <h3 className="font-semibold">Utang pemasok</h3>
      <p className="text-sm text-slate-500">Catat tagihan kredit dan pembayarannya. Periksa transaksi yang sudah dibayar di buku operasional sebelum membuat tagihan.</p>
      <label className="grid gap-1 text-sm">Tanggal laporan<input className={field} type="date" value={cutoff}
        onChange={(e) => { setCutoff(e.target.value); setOffset(0); setError(""); }} /></label>
      <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-5">{agingLabels.map(([key, label]) =>
        <div key={key} className="rounded-lg border border-slate-300 p-3 dark:border-slate-700">
          <p className="text-xs text-slate-500">{label}</p><p className="font-semibold">{money(data.aging?.[key] || "0")}</p>
        </div>)}</div>
      {can("erp.action.export-accounting-reports") && data.aging && <ReportDownloads filename="umur-utang-pemasok" table={tabularReport("Umur utang pemasok", "Tanggal batas " + cutoff,
        [["Kelompok", "label"], ["Saldo", "amount", true]], agingLabels.map(([key, label]) => ({ label, amount: data.aging[key] || "0" })))} />}
    </div>
    {error && <p role="alert">{error}</p>}{notice && <p role="status">{notice}</p>}
    {can("erp.action.manage-accounting") && <div className={panel}>
      <h3 className="font-semibold">Daftar pemasok</h3>
      {data.suppliers.map((s: Row) => <p key={s.id} className="text-sm">{s.code} · {s.name}</p>)}
      <div className="flex flex-wrap items-end gap-2">{input("code","Kode pemasok")}{input("name","Nama pemasok")}
        {submit("create_supplier", ["code","name"])}</div>
    </div>}
    {can("erp.action.create-journal") && <div className={panel}>
      <h3 className="font-semibold">Rancangan tagihan kredit</h3>
      <p className="text-sm text-slate-500">Tautan pesanan hanya memberi konteks penerimaan. Cocokkan dengan faktur pemasok dan isi nominal faktur sebenarnya; sistem tidak membuat jurnal terposting otomatis.</p>
      <div className="flex flex-wrap items-end gap-2">
        {canReadProcurement && procurementAvailable && <label className="grid gap-1 text-sm">Pesanan pengadaan (opsional)
          <Select value={form.purchaseOrderId || ""} onChange={(id) => {
            const order = procurementOrders.find((candidate) => candidate.id === id);
            setForm((old) => ({ ...old, purchaseOrderId: id, ...(order ? { supplierId: order.supplier_id } : {}) }));
          }} items={procurementOrders.map((order) => ({ id: order.id,
            name: `${order.number} · ${order.supplier} · diterima ${money(order.received_value)}` }))} placeholder="Pilih pesanan diterbitkan" />
        </label>}
        <Select value={form.supplierId || ""} onChange={(v) => setForm((old) => ({ ...old, supplierId: v, purchaseOrderId: "" }))}
          items={data.suppliers} placeholder="Pemasok" />
        {input("reference","Nomor faktur")}{input("date","Tanggal faktur","date")}{input("dueDate","Jatuh tempo","date")}{input("amount","Nominal rupiah")}
        <Select value={form.debitAccountId || ""} onChange={(v) => set("debitAccountId",v)} items={accounts.filter((a) => ["expense","asset"].includes(a.kind))} placeholder="Akun debit" />
        <Select value={form.liabilityAccountId || ""} onChange={(v) => set("liabilityAccountId",v)} items={accounts.filter((a) => a.kind === "liability")} placeholder="Akun utang" />
        <Select value={form.unitId || ""} onChange={(v) => set("unitId",v)} items={units} placeholder="Unit (opsional)" />
        <Select value={form.fundId || ""} onChange={(v) => set("fundId",v)} items={funds} placeholder="Dana (opsional)" />
        {submit("create_invoice", ["supplierId","reference","date","dueDate","amount","debitAccountId","liabilityAccountId"])}
      </div>
    </div>}
    <div className={panel}><h3 className="font-semibold">Tagihan dan pembayaran</h3>
      {data.payables.map((p: Row) => <div key={p.id} className="space-y-2 border-t border-slate-300 pt-3 dark:border-slate-700">
        <p className="font-semibold">{p.supplier} · {p.reference}{p.purchase_order_number ? " · PO " + p.purchase_order_number : ""}</p>
        <p className="text-sm">Jatuh tempo {p.due_date} · {p.overdue_days} hari lewat · Saldo {money(p.balance)}</p>
        {p.events.map((ev: Row) => <div key={ev.journalId} className="flex flex-wrap items-center gap-2 text-sm">
          <span>{{ invoice: "Faktur", payment: "Pembayaran", reverse_invoice: "Pembalikan faktur", reverse_payment: "Pembalikan pembayaran" }[ev.kind as string] || ev.kind}
            {" · "}{ev.date} · {money(ev.amount)} · {ev.status === "posted" ? "Terposting" : "Rancangan"}</span>
          {ev.status === "draft" && can("erp.action.post-journal") && ev.createdBy !== user?.uid &&
            <button className={button} disabled={busy} onClick={() => mutate({ action: "post_journal", id: ev.journalId }, true)}>Setujui & posting</button>}
          {ev.status === "draft" && can("erp.action.create-journal") && ev.createdBy === user?.uid &&
            <button className={field} disabled={busy} onClick={() => mutate({ action: "discard_draft", journalId: ev.journalId })}>Batalkan rancangan</button>}
          {ev.status === "posted" && ["invoice","payment"].includes(ev.kind) && can("erp.action.create-journal") &&
            !p.events.some((x: Row) => x.kind === (ev.kind === "invoice" ? "reverse_invoice" : "reverse_payment") && x.status === "posted" && x.amount === ev.amount) &&
            <div className="flex flex-wrap gap-2">
              <input className={field} type="date" aria-label="Tanggal pembalikan" value={form["rev-date-" + ev.journalId] || ""} onChange={(e) => set("rev-date-" + ev.journalId,e.target.value)} />
              <input className={field} placeholder="Alasan pembalikan" value={form["rev-reason-" + ev.journalId] || ""} onChange={(e) => set("rev-reason-" + ev.journalId,e.target.value)} />
              <button className={field} disabled={busy || !form["rev-date-" + ev.journalId] || !form["rev-reason-" + ev.journalId]}
                onClick={() => mutate({ action: "reverse_event", journalId: ev.journalId, date: form["rev-date-" + ev.journalId], reason: form["rev-reason-" + ev.journalId] })}>Buat pembalikan</button>
            </div>}
        </div>)}
        {p.status === "posted" && BigInt(p.balance) > 0n && can("erp.action.create-journal") && <div className="flex flex-wrap items-end gap-2">
          <label className="grid gap-1 text-sm">Tanggal pembayaran<input className={field} type="date" value={form["pay-date-" + p.id] || ""} onChange={(e) => set("pay-date-" + p.id,e.target.value)} /></label>
          <input className={field} placeholder="Nominal pembayaran" value={form["pay-amount-" + p.id] || ""} onChange={(e) => set("pay-amount-" + p.id,e.target.value)} />
          <Select value={form["pay-account-" + p.id] || ""} onChange={(v) => set("pay-account-" + p.id,v)}
            items={accounts.filter((a) => a.kind === "asset")} placeholder="Akun kas atau bank" />
          <button className={button} disabled={busy || !form["pay-date-" + p.id] || !form["pay-amount-" + p.id] || !form["pay-account-" + p.id]}
            onClick={() => mutate({ action: "create_payment", payableId: p.id, date: form["pay-date-" + p.id],
              amount: form["pay-amount-" + p.id], cashAccountId: form["pay-account-" + p.id] })}>Buat pembayaran</button>
        </div>}
      </div>)}
      {offset > 0 && <button className={field} onClick={() => setOffset(Math.max(0, offset-100))}>Sebelumnya</button>}{" "}
      {offset + data.payables.length < data.count && <button className={field} onClick={() => setOffset(offset+100)}>Berikutnya</button>}
    </div>
  </div>;
}

function SppReconciliation({ entity }: { entity: string }) {
  const canExport = useAccountingExportPermission();
  const [cutoff, setCutoff] = useState("");
  const [result, setResult] = useState<Row | null>(null);
  const [offset, setOffset] = useState(0);
  const [error, setError] = useState("");
  async function load(start: number) {
    setError(""); setResult(null);
    try {
      const r = await request("spp-reconciliation?" + new URLSearchParams({ entity, cutoff, offset: String(start) }));
      setResult(r); setOffset(start);
    } catch (e) { setError(accountingUserMessage(e)); }
  }
  return <div className={panel}>
    <h3 className="font-semibold">Pencocokan piutang SPP</h3>
    <p className="text-sm text-slate-500">Bandingkan tagihan dan penerimaan operasional dengan jurnal SPP terposting yang terhubung. Keterlambatan dihitung dari tanggal jatuh tempo.</p>
    <label className="grid gap-1 text-sm">Tanggal batas<input className={field} type="date" value={cutoff}
      onChange={(e) => { setCutoff(e.target.value); setResult(null); }} /></label>
      <button className={button} disabled={!entity || !cutoff} onClick={() => load(0)}>Tampilkan hasil pencocokan</button>
    {error && <p role="alert">{error}</p>}
    {result && <>
      <p>Saldo operasional {money(result.operational)} · Buku besar terhubung {money(result.linkedGl)} · Selisih {money(result.difference)}</p>
      {result.aging && <div className="space-y-2">
        <h4 className="font-semibold">Umur piutang SPP</h4>
        <p className="text-sm text-slate-500">Dihitung dari jatuh tempo hingga tanggal batas. Tagihan tanpa jatuh tempo dikelompokkan terpisah. Saldo kredit ditampilkan terpisah.</p>
        {canExport && <ReportDownloads filename="umur-piutang-spp" table={tabularReport("Umur piutang SPP", "Tanggal batas " + cutoff,
          [["Kelompok", "label"], ["Operasional", "operational", true], ["Buku besar", "linkedGl", true]],
          [...(result.aging.buckets || []), { label: "Saldo kredit", operational: result.aging.operationalCredits, linkedGl: result.aging.linkedGlCredits }])} />}
        <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr>
          {["Umur", "Operasional", "Buku besar"].map(h => <th key={h} className="p-2">{h}</th>)}
        </tr></thead><tbody>{(result.aging.buckets || []).map((b: Row) => <tr key={b.label} className="border-t border-slate-300 dark:border-slate-700">
          <td className="p-2">{b.label}</td><td>{money(b.operational)}</td><td>{money(b.linkedGl)}</td>
        </tr>)}<tr><td className="p-2">Saldo kredit</td><td>{money(result.aging.operationalCredits)}</td><td>{money(result.aging.linkedGlCredits)}</td></tr></tbody></table></div>
      </div>}
      {!!result.reversalReview && <p role="status">Ada jurnal pembalik yang perlu ditinjau secara manual sebelum menyimpulkan selisih.</p>}
      <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr>
        {["Tagihan", "Jatuh tempo", "Hari lewat tempo", "Operasional", "Buku besar"].map((h) => <th key={h} className="p-2">{h}</th>)}
      </tr></thead><tbody>{(result.rows || []).map((r: Row) => <tr key={r.id} className="border-t border-slate-300 dark:border-slate-700">
        <td className="p-2">{r.fee_type} · {r.id.slice(0, 8)}</td><td>{r.due_date || "Belum ditetapkan"}</td><td>{r.age_days == null ? "—" : Math.max(0, r.age_days) + " hari"}</td>
        <td>{money(r.operational_balance)}</td><td>{money(r.linked_gl_balance)}</td>
      </tr>)}</tbody></table></div>
      {offset > 0 && <button className={field} onClick={() => load(Math.max(0, offset - 100))}>Sebelumnya</button>}{" "}
      {offset + (result.rows || []).length < result.count && <button className={field} onClick={() => load(offset + 100)}>Berikutnya</button>}
    </>}
  </div>;
}

const scenarios = [
  { id: "accrual", name: "Pengakuan piutang", debit: "asset", credit: "income" },
  { id: "settlement", name: "Pelunasan piutang", debit: "asset", credit: "asset" },
  { id: "advance", name: "Penerimaan di muka", debit: "asset", credit: "liability" },
  { id: "recognition_advance", name: "Pengakuan pendapatan di muka", debit: "liability", credit: "income" },
];
function SppPreview({ entity, accounts }: { entity: string; accounts: Row[] }) {
  const [bills, setBills] = useState<Row[]>([]);
  const [bill, setBill] = useState("");
  const [event, setEvent] = useState("");
  const [amount, setAmount] = useState("");
  const [debit, setDebit] = useState("");
  const [credit, setCredit] = useState("");
  const [result, setResult] = useState<Row | null>(null);
  const [error, setError] = useState("");
  const scenario = scenarios.find((s) => s.id === event);
  useEffect(() => {
    let active = true;
    if (entity) request("spp-preview?" + new URLSearchParams({ entity }))
      .then((r) => { if (active) setBills(r.bills || []); })
      .catch((e) => { if (active) setError(accountingUserMessage(e)); });
    return () => { active = false; };
  }, [entity]);
  async function preview() {
    setError(""); setResult(null);
    try {
      const r = await request("spp-preview?" + new URLSearchParams({ entity, bill, event, amount, debit, credit }));
      setResult(r);
    } catch (e) { setError(accountingUserMessage(e)); }
  }
  const billOptions = bills.map((b) => ({ id: b.id, name: b.fee_type + " · " + b.period + " · " + money(b.amount) }));
  return <div className={panel}>
    <h3 className="font-semibold">Pratinjau jurnal SPP</h3>
    <p className="text-sm text-slate-500">Simulasikan pengakuan sesuai kebijakan yang dipilih. Pratinjau tidak memposting jurnal atau mengubah tagihan.</p>
    {!entity && <p>Pilih badan hukum terlebih dahulu.</p>}
    <div className="flex flex-wrap gap-3">
      <Select value={bill} onChange={(v) => { setBill(v); setResult(null); setAmount(bills.find((b) => b.id === v)?.amount || ""); }}
        items={billOptions} placeholder="Pilih tagihan pendidikan" />
      <Select value={event} onChange={(v) => { setEvent(v); setDebit(""); setCredit(""); setResult(null); }}
        items={scenarios} placeholder="Pilih skenario" />
      <input className={field} inputMode="numeric" placeholder="Nominal rupiah" value={amount}
        onChange={(e) => { setAmount(e.target.value); setResult(null); }} />
      <Select value={debit} onChange={(v) => { setDebit(v); setResult(null); }} items={accounts.filter((a) => a.kind === scenario?.debit)} placeholder="Akun debit" />
      <Select value={credit} onChange={(v) => { setCredit(v); setResult(null); }} items={accounts.filter((a) => a.kind === scenario?.credit && a.id !== debit)} placeholder="Akun kredit" />
      <button className={button} disabled={!bill || !event || !amount || !debit || !credit || debit === credit} onClick={preview}>Pratinjau</button>
    </div>
    {!bills.length && entity && <p>Belum ada tagihan pendidikan dengan unit yang terhubung ke badan hukum ini.</p>}
    {error && <p role="alert">{error}</p>}
    {result?.lines?.map((l: Row) => <p key={l.accountId}>{accounts.find((a) => a.id === l.accountId)?.name} · Debit {money(l.debit)} · Kredit {money(l.credit)}</p>)}
  </div>;
}

function SppPosting({ entity, accounts, onChanged }: { entity: string; accounts: Row[]; onChanged: () => Promise<void> }) {
  const { role, user } = useAuth();
  const can = (id: string) => Boolean(role && isRolePermissionAllowed(role as UserRole, id, user?.modulePermissions));
  const manageAutomation = can("erp.action.manage-accounting") && can("erp.action.create-journal") && can("erp.field.accounting-amounts");
  const [automation, setAutomation] = useState<Row | null>(null);
  const [automationRule, setAutomationRule] = useState("");
  const loadAutomation = useCallback(async () => {
    if (!entity || !manageAutomation) return;
    const result = await request("spp-automation?" + new URLSearchParams({ entity }));
    setAutomation(result); setAutomationRule(result.config?.rule_id || "");
  }, [entity, manageAutomation]);
  useEffect(() => {
    setAutomation(null); setAutomationRule("");
    void loadAutomation().catch(e => setError(accountingUserMessage(e)));
  }, [loadAutomation]);
  const [rules, setRules] = useState<Row[]>([]);
  const [sources, setSources] = useState<Row[]>([]);
  const [sourceCursor, setSourceCursor] = useState<{ date: string; id: string; kind: string } | null>(null);
  const [advances, setAdvances] = useState<Row[]>([]);
  const [advanceCursor, setAdvanceCursor] = useState<{ date: string; id: string } | null>(null);
  const [form, setForm] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [batchSources, setBatchSources] = useState<string[]>([]);
  const set = (k: string, v: string) => setForm((old) => ({ ...old, [k]: v }));
  const refresh = useCallback(async () => {
    if (!entity) return;
    const [r, a] = await Promise.all([
      request("spp-rules?" + new URLSearchParams({ entity })),
      request("spp-advance-page?" + new URLSearchParams({ entity })),
    ]);
    setRules(r.rules || []); setSources(r.sources || []); setSourceCursor(r.nextCursor || null);
    setAdvances(a.sources || []); setAdvanceCursor(a.nextCursor || null);
  }, [entity]);
  useEffect(() => { refresh().catch((e) => setError(accountingUserMessage(e))); }, [refresh]);
  async function loadMoreSources() {
    if (!sourceCursor || busy) return;
    setBusy(true); setError("");
    try {
      const result = await request("spp-rules?" + new URLSearchParams({ entity, ...sourceCursor }));
      setSources(old => {
        const keys = new Set(old.map(s => s.source_kind + ":" + s.source_id));
        return [...old, ...(result.sources || []).filter((s: Row) => !keys.has(s.source_kind + ":" + s.source_id))];
      });
      setSourceCursor(result.nextCursor || null);
    } catch (e) { setError(accountingUserMessage(e)); }
    finally { setBusy(false); }
  }
  async function loadMoreAdvances() {
    if (!advanceCursor || busy) return;
    setBusy(true); setError("");
    try {
      const result = await request("spp-advance-page?" + new URLSearchParams({ entity, ...advanceCursor }));
      setAdvances(old => {
        const keys = new Set(old.map(s => s.source_id));
        return [...old, ...(result.sources || []).filter((s: Row) => !keys.has(s.source_id))];
      });
      setAdvanceCursor(result.nextCursor || null);
    } catch (e) { setError(accountingUserMessage(e)); }
    finally { setBusy(false); }
  }
  async function mutate(payload: Row) {
    setBusy(true); setError(""); setNotice("");
    try {
      const full = { ...payload, entityId: entity };
      const lease = await pendingMutationIds.acquire("erp:accounting:spp:" + payload.action,
        { tenantId: user?.tenantId, actorId: user?.uid, payload: full });
      await request("spp-mutations", { requestId: lease.requestId, payload: full });
      lease.clear(); setForm({}); setNotice("Perubahan berhasil disimpan.");
      await refresh(); await onChanged();
    } catch (e) { setError(accountingUserMessage(e)); }
    finally { setBusy(false); }
  }
  async function configureAutomation(enabled: boolean, ruleId = automationRule) {
    if (!ruleId || busy || !window.confirm(enabled
      ? "Aktifkan persiapan rancangan otomatis untuk penerimaan SPP baru? Rancangan tetap memerlukan persetujuan posting."
      : "Nonaktifkan persiapan otomatis? Antrean yang belum diproses akan memerlukan peninjauan.")) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const payload = { action: "configure_settlement_automation", entityId: entity, ruleId, enabled };
      const lease = await pendingMutationIds.acquire("erp:accounting:spp:automation",
        { tenantId: user?.tenantId, actorId: user?.uid, payload });
      await request("spp-automation", { requestId: lease.requestId, payload });
      lease.clear(); await loadAutomation(); setNotice("Pengaturan otomatisasi disimpan.");
    } catch (e) { setError(accountingUserMessage(e)); }
    finally { setBusy(false); }
  }
  const scenario = scenarios.find((s) => s.id === form.event);
  const selectedRule = rules.find((r) => r.id === form.ruleId);
  const sourceKind = selectedRule?.event === "accrual" ? "bill" : "ledger";
  const eventName = (event: string) => scenarios.find((s) => s.id === event)?.name || event;
  const availableSources = sources.filter((s) => s.source_kind === sourceKind && !s.linked);
  const [showAccrualPlan, setShowAccrualPlan] = useState(false);
  const [recognitionDate, setRecognitionDate] = useState("");
  const [recognitionEvidence, setRecognitionEvidence] = useState("");
  const accrualPlan = planAccountingAccruals(
    rules.map(r => ({ id: String(r.id), event: String(r.event), status: String(r.status), effective_on: String(r.effective_on) })),
    sources.filter(s => recognitionDate && String(s.source_date) <= recognitionDate)
      .map(s => ({ source_id: String(s.source_id), source_kind: String(s.source_kind), source_date: recognitionDate, linked: Boolean(s.linked) })),
  );
  async function prepareAccruals() {
    if (busy || !accrualPlan.drafts.length || recognitionEvidence.trim().length < 3) return;
    if (!window.confirm(`Konfirmasi hak pendapatan untuk ${accrualPlan.drafts.length} tagihan pada ${recognitionDate} berdasarkan bukti yang Anda isi?`)) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const plans = new Map(accrualPlan.drafts.map(d => [d.sourceId, d]));
      const outcome = await prepareAccountingDraftBatch([...plans.keys()], async sourceId => {
        const draft = plans.get(sourceId)!;
        const payload = { action: "recognize_accrual", entityId: entity, ruleId: draft.ruleId,
          sourceId, date: draft.date, evidence: recognitionEvidence.trim() };
        const lease = await pendingMutationIds.acquire("erp:accounting:spp:recognize_accrual",
          { tenantId: user?.tenantId, actorId: user?.uid, payload });
        await request("spp-mutations", { requestId: lease.requestId, payload });
        lease.clear();
      });
      setNotice(outcome.completed.length + " rancangan akrual disiapkan untuk ditinjau.");
      if (outcome.failed) setError("Sumber " + outcome.failed.slice(0, 8) + " belum selesai. " + (outcome.error || ""));
      setShowAccrualPlan(false);
      await refresh(); await onChanged();
    } catch (e) { setError(accountingUserMessage(e)); }
    finally { setBusy(false); }
  }
  async function prepareBatch() {
    if (busy || !form.ruleId || !form.date || !form.description || !batchSources.length) return;
    if (selectedRule?.event === "accrual" && form.description.trim().length < 3) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const outcome = await prepareAccountingDraftBatch(batchSources, async sourceId => {
        const payload = selectedRule?.event === "accrual"
          ? { action: "recognize_accrual", entityId: entity, ruleId: form.ruleId, sourceId, date: form.date, evidence: form.description }
          : { action: "create_from_source", entityId: entity, ruleId: form.ruleId, sourceId, date: form.date, description: form.description };
        const lease = await pendingMutationIds.acquire("erp:accounting:spp:create_from_source",
          { tenantId: user?.tenantId, actorId: user?.uid, payload });
        await request("spp-mutations", { requestId: lease.requestId, payload });
        lease.clear();
      });
      setBatchSources(old => old.filter(id => !outcome.completed.includes(id)));
      setNotice(`${outcome.completed.length} rancangan jurnal disiapkan untuk ditinjau.`);
      if (outcome.failed) setError(`Sumber ${outcome.failed.slice(0, 8)} belum selesai. ${outcome.error || ""}`);
      await refresh(); await onChanged();
    } catch (e) { setError(accountingUserMessage(e)); }
    finally { setBusy(false); }
  }
  return <div className={panel}>
    <h3 className="font-semibold">Aturan dan jurnal SPP</h3>
    <p className="text-sm text-slate-500">Aturan memerlukan persetujuan pengguna lain. Pembuatan jurnal menghasilkan rancangan untuk ditinjau sebelum posting.</p>
    {error && <p role="alert">{error}</p>}{notice && <p role="status">{notice}</p>}
    {manageAutomation && <div className="space-y-2">
      <h4 className="font-semibold">Rancangan pelunasan otomatis</h4>
      <p className="text-sm text-slate-500">Penerimaan SPP baru disiapkan sebagai rancangan jika akrual terposting telah tersedia. Posting tetap memerlukan persetujuan terpisah.</p>
      <Select value={automationRule} onChange={setAutomationRule} items={rules.filter(r => r.event === "settlement" && r.status === "approved")
        .map(r => ({ id: r.id, name: "Pelunasan · Versi " + r.version + " · " + r.effective_on }))} placeholder="Aturan pelunasan disetujui" />
      <span className="text-sm">{automation?.config?.enabled ? "Aktif" : "Nonaktif"}</span>
      <button type="button" className={button} disabled={busy || !automation || !automationRule || (automation?.config?.enabled && automation.config.rule_id === automationRule)}
        onClick={() => void configureAutomation(true)}>Aktifkan aturan</button>
      <button type="button" className={button} disabled={busy || !automation?.config?.enabled}
        onClick={() => void configureAutomation(false, automation.config.rule_id)}>Nonaktifkan</button>
      {(automation?.jobs || []).map((j: Row) => <p key={j.source_id} className="text-sm">
        {j.source_date} · {String(j.source_id).slice(0, 8)} · {j.status === "done" ? "Rancangan siap" : j.status === "review" ? "Perlu ditinjau" : "Menunggu"}
        {j.reason ? " · " + j.reason : ""}</p>)}
    </div>}
    {sourceCursor && can("erp.action.create-journal") && <button type="button" className={button}
      disabled={busy} onClick={() => void loadMoreSources()}>Muat sumber SPP lebih lama</button>}
    {can("erp.action.manage-accounting") && entity && <div className="flex flex-wrap items-end gap-2">
      <Select value={form.event || ""} onChange={(v) => setForm({ event: v })} items={scenarios.filter((s) => s.id !== "recognition_advance")} placeholder="Kejadian" />
      <Select value={form.debitAccountId || ""} onChange={(v) => set("debitAccountId", v)} items={accounts.filter((a) => a.kind === scenario?.debit)} placeholder="Akun debit" />
      <Select value={form.creditAccountId || ""} onChange={(v) => set("creditAccountId", v)} items={accounts.filter((a) => a.kind === scenario?.credit && a.id !== form.debitAccountId)} placeholder="Akun kredit" />
      <label className="grid gap-1 text-sm">Berlaku mulai<input className={field} type="date" value={form.effectiveOn || ""} onChange={(e) => set("effectiveOn", e.target.value)} /></label>
      <input className={field} placeholder="Dasar kebijakan" value={form.rationale || ""} onChange={(e) => set("rationale", e.target.value)} />
      <button className={button} disabled={busy || !scenario || !form.debitAccountId || !form.creditAccountId || !form.effectiveOn || !form.rationale}
        onClick={() => mutate({ action: "create_rule", ...form })}>Simpan rancangan aturan</button>
    </div>}
    {rules.map((r) => <div key={r.id} className="flex flex-wrap items-center gap-2 text-sm">
      <span>{eventName(r.event)} · Versi {r.version} · {r.effective_on} · {r.status === "approved" ? "Disetujui" : "Rancangan"} · {r.rationale}</span>
      {r.status === "draft" && can("erp.action.post-journal") && r.created_by !== user?.uid &&
        <button className={button} disabled={busy} onClick={() => mutate({ action: "approve_rule", id: r.id })}>Setujui aturan</button>}
    </div>)}
    {can("erp.action.create-journal") && <div className="space-y-2">
      <h4 className="font-semibold">Persiapan akrual berdasarkan pengakuan</h4>
      <p className="text-sm text-slate-500">Pilih tanggal hak pendapatan dan dasar pengakuan yang berlaku untuk seluruh tagihan terpilih. Maksimal 25 rancangan per proses, dengan posting terpisah.</p>
      <div className="flex flex-wrap items-end gap-2">
        <label className="grid gap-1 text-sm">Tanggal pengakuan<input className={field} type="date"
          value={recognitionDate} onChange={e => setRecognitionDate(e.target.value)} /></label>
        <label className="grid gap-1 text-sm">Dasar pengakuan<input className={field} maxLength={1000}
          value={recognitionEvidence} onChange={e => setRecognitionEvidence(e.target.value)} /></label>
      </div>
      <button type="button" className={button} disabled={busy || !recognitionDate || recognitionEvidence.trim().length < 3} onClick={() => setShowAccrualPlan(v => !v)}>
        {showAccrualPlan ? "Tutup pratinjau" : "Tinjau usulan akrual"}
      </button>
      {showAccrualPlan && <div className="space-y-2">
        {accrualPlan.drafts.length ? <ul className="max-h-56 overflow-y-auto text-sm">
          {accrualPlan.drafts.map(d => <li key={d.sourceId}>{d.date} · {d.sourceId.slice(0, 8)} · Versi {rules.find(r => r.id === d.ruleId)?.version}</li>)}
        </ul> : <p className="text-sm">Tidak ada tagihan yang memenuhi aturan akrual.</p>}
        {accrualPlan.remaining > 0 && <p className="text-sm">{accrualPlan.remaining} sumber lain dapat ditinjau setelah proses ini.</p>}
        <button type="button" className={button} disabled={busy || !accrualPlan.drafts.length} onClick={() => void prepareAccruals()}>
          Siapkan {accrualPlan.drafts.length} rancangan
        </button>
      </div>}
    </div>}
    {can("erp.action.create-journal") && <div className="flex flex-wrap items-end gap-2">
      <Select value={form.ruleId || ""} onChange={(v) => { setForm({ ruleId: v }); setBatchSources([]); }} items={rules.filter((r) => r.status === "approved")
        .map((r) => ({ id: r.id, name: eventName(r.event) + " · Versi " + r.version }))} placeholder="Aturan disetujui" />
      <Select value={form.sourceId || ""} onChange={(v) => set("sourceId", v)} items={sources.filter((s) => s.source_kind === sourceKind && !s.linked)
        .map((s) => ({ id: s.source_id, name: s.source_date + " · " + money(s.amount) + " · " + s.source_id.slice(0, 8) }))} placeholder="Sumber transaksi" />
      <label className="grid gap-1 text-sm">{selectedRule?.event === "accrual" ? "Tanggal pengakuan" : "Tanggal jurnal"}<input className={field} type="date" value={form.date || ""} onChange={(e) => set("date", e.target.value)} /></label>
      <input className={field} maxLength={1000} placeholder={selectedRule?.event === "accrual" ? "Dasar pengakuan" : "Uraian jurnal"} value={form.description || ""} onChange={(e) => set("description", e.target.value)} />
      <button className={button} disabled={busy || !form.ruleId || !form.sourceId || !form.date || (form.description || "").trim().length < (selectedRule?.event === "accrual" ? 3 : 1)}
        onClick={() => mutate(selectedRule?.event === "accrual"
          ? { action: "recognize_accrual", ruleId: form.ruleId, sourceId: form.sourceId, date: form.date, evidence: form.description }
          : { action: "create_from_source", ruleId: form.ruleId, sourceId: form.sourceId, date: form.date, description: form.description })}>Buat rancangan jurnal</button>
    </div>}
    {can("erp.action.create-journal") && selectedRule && <div className="space-y-2">
      <h4 className="font-semibold">Siapkan beberapa rancangan jurnal</h4>
      <p className="text-sm text-slate-500">Pilih maksimal 25 sumber untuk aturan, tanggal, dan uraian di atas. Setiap rancangan tetap memerlukan persetujuan posting terpisah.</p>
      <div className="max-h-56 space-y-1 overflow-y-auto">{availableSources.map(s => <label key={s.source_id} className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={batchSources.includes(s.source_id)} disabled={busy || (batchSources.length >= 25 && !batchSources.includes(s.source_id))}
          onChange={e => setBatchSources(old => e.target.checked ? [...old, s.source_id] : old.filter(id => id !== s.source_id))} />
        {s.source_date} · {money(s.amount)} · {s.source_id.slice(0, 8)}
      </label>)}</div>
      <button className={button} disabled={busy || !batchSources.length || !form.date || !form.description} onClick={() => void prepareBatch()}>
        Buat {batchSources.length} rancangan
      </button>
    </div>}
    {can("erp.action.create-journal") && <div className="space-y-2">
      <h4 className="font-semibold">Penerapan penerimaan di muka</h4>
      <p className="text-sm text-slate-500">Terapkan penerimaan yang sudah terposting ke tagihan yang sudah diakru. Jurnal hasilnya memerlukan persetujuan terpisah.</p>
      {advanceCursor && <button type="button" className={button} disabled={busy}
        onClick={() => void loadMoreAdvances()}>Muat penerimaan di muka lebih lama</button>}
      <div className="flex flex-wrap items-end gap-2">
        <Select value={form.advanceSource || ""} onChange={(v) => set("advanceSource", v)} items={advances.map((a) => ({
          id: a.source_id, name: a.advance_date + " · " + money(a.amount) + " · " + a.bill_id.slice(0, 8),
        }))} placeholder="Penerimaan di muka" />
        <label className="grid gap-1 text-sm">Tanggal penerapan<input className={field} type="date" value={form.applyDate || ""}
          onChange={(e) => set("applyDate", e.target.value)} /></label>
        <button className={button} disabled={busy || !form.advanceSource || !form.applyDate}
          onClick={() => mutate({ action: "apply_advance", sourceId: form.advanceSource, date: form.applyDate })}>Buat rancangan penerapan</button>
      </div>
    </div>}
    <p className="text-xs text-slate-500">Daftar sumber menampilkan maksimal 200 transaksi terbaru yang unitnya sudah dihubungkan.</p>
  </div>;
}

const reportSections: Record<string, Row[]> = {
  asset: [{ id: "asset", name: "Aset" }],
  liability: [{ id: "liability", name: "Liabilitas" }],
  net_asset: [{ id: "net_without", name: "Aset neto tanpa pembatasan" }, { id: "net_with", name: "Aset neto dengan pembatasan" }],
  income: [{ id: "income_without", name: "Penghasilan tanpa pembatasan" }, { id: "income_with", name: "Penghasilan dengan pembatasan" }],
  expense: [{ id: "expense_without", name: "Beban tanpa pembatasan" }, { id: "expense_with", name: "Beban dengan pembatasan" }],
};
const cashCategories = [
  { id: "operating", name: "Operasi" }, { id: "investing", name: "Investasi" },
  { id: "financing", name: "Pendanaan" }, { id: "internal", name: "Perpindahan internal" },
];
const donationMethods = [
  { id: "cash", name: "Tunai" }, { id: "bank_transfer", name: "Transfer bank" }, { id: "qris", name: "QRIS" },
  { id: "e_wallet", name: "Dompet digital" }, { id: "other", name: "Lainnya" },
];
function donationMoney(value: string) {
  const [whole, fraction] = String(value).split(".");
  return money(whole) + (fraction && /[1-9]/.test(fraction) ? "," + fraction : "");
}
const donationFundLabels: Record<string, string> = { zakat: "Zakat", infaq: "Infak", sadaqah: "Sedekah",
  waqf: "Wakaf", education: "Pendidikan", infrastructure: "Infrastruktur", other: "Lainnya" };

function DonationLedgerReconciliation({ entity, canExport }: { entity: string; canExport: boolean }) {
  const [from, setFrom] = useState(""), [to, setTo] = useState("");
  const [report, setReport] = useState<Row | null>(null), [offset, setOffset] = useState(0);
  const [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const sequence = useRef(0);
  useEffect(() => () => { ++sequence.current; }, []);
  function reset() { ++sequence.current; setReport(null); setOffset(0); setError(""); setBusy(false); }
  async function load(page = 0) {
    const current = ++sequence.current;
    setBusy(true); setError("");
    try {
      const result = await request("donation-reconciliation?" + new URLSearchParams({ entity, from, to, offset: String(page) }));
      if (current === sequence.current) { setReport(result); setOffset(page); }
    } catch (e) { if (current === sequence.current) { setReport(null); setError(accountingUserMessage(e)); } }
    finally { if (current === sequence.current) setBusy(false); }
  }
  const groups: Row[] = report?.groups || [];
  const table = report && tabularReport("Rekonsiliasi jurnal donasi", report.from + " – " + report.to,
    [["Bulan","month"],["Jenis dana","fundLabel"],["Penerimaan","receipts",true],["Pembalikan","reversals",true],
      ["Bruto","gross",true],["Dibalik","reversed",true],["Neto","net",true],["Perlu ditinjau","reviewCount",true]],
    groups.map(r => ({ ...r, fundLabel: donationFundLabels[r.fund] || r.fund })));
  return <section className={panel}>
    <h3 className="font-semibold">Ringkasan penerimaan dan pembalikan</h3>
    <p className="text-sm">Ringkasan penerimaan dan pembalikan berdasarkan tanggal jurnal terposting yang terhubung ke badan hukum. Penerimaan yang belum ditautkan tidak termasuk.</p>
    <div className="flex flex-wrap items-end gap-2">
      {([["Mulai",from,setFrom],["Sampai",to,setTo]] as const).map(([label,value,set]) =>
        <label key={label} className="grid gap-1 text-sm">{label}<input type="date" className={field} value={value}
          onChange={e => { reset(); set(e.target.value); }} /></label>)}
      <button className={button} disabled={!entity || !from || !to || from > to || busy} onClick={() => void load()}>Tampilkan laporan</button>
    </div>
    {error && <p role="alert">{error}</p>}
    {report && <><p className="text-sm">{report.count} pergerakan · {report.reviewCount} perlu ditinjau</p>
      {!groups.length && <p>Belum ada jurnal terkait pada periode ini.</p>}
      {!!groups.length && <div className="overflow-x-auto"><table className="w-full text-left text-sm">
        <thead><tr>{["Bulan","Jenis dana","Penerimaan","Pembalikan","Bruto","Dibalik","Neto","Tinjau"].map(h => <th key={h} className="p-2">{h}</th>)}</tr></thead>
        <tbody>{groups.map(r => <tr key={r.month + r.fund} className="border-t border-slate-300 dark:border-slate-700">
          <td className="p-2">{r.month}</td><td className="p-2">{donationFundLabels[r.fund] || r.fund}</td>
          <td className="p-2">{r.receipts}</td><td className="p-2">{r.reversals}</td>
          <td className="p-2">{money(r.gross)}</td><td className="p-2">{money(r.reversed)}</td>
          <td className="p-2">{money(r.net)}</td><td className="p-2">{r.reviewCount}</td>
        </tr>)}</tbody></table></div>}
      {canExport && table && <ReportDownloads filename="rekonsiliasi-jurnal-donasi" table={table} />}
      <h4 className="font-semibold">Rincian jurnal</h4>
      {(report.rows || []).map((r: Row) => <p key={r.journalId} className="text-sm">{r.date} · {r.receipt} · Jurnal {r.number} ·
        {" "}{r.movement === "receipt" ? "Penerimaan" : "Pembalikan"} · {money(r.amount)}{r.review ? " · Perlu ditinjau" : ""}</p>)}
      <div className="flex gap-2"><button className={field} disabled={busy || !offset} onClick={() => void load(Math.max(0, offset-100))}>Sebelumnya</button>
        <button className={field} disabled={busy || offset+100 >= report.count || offset >= 1000000} onClick={() => void load(offset+100)}>Berikutnya</button></div>
    </>}
  </section>;
}
function DonationPosting({ entity, accounts, funds }: { entity: string; accounts: Row[]; funds: Row[] }) {
  const { role, user } = useAuth();
  const can = (id: string) => Boolean(role && isRolePermissionAllowed(role as UserRole, id, user?.modulePermissions));
  const [data, setData] = useState<Row>({ campaigns: [], rules: [], receipts: [] });
  const [form, setForm] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [showPlan, setShowPlan] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const generation = useRef(0);
  const refresh = useCallback(async () => {
    const current = ++generation.current;
    setLoadingMore(false);
    if (!entity) return;
    const result = await request("donations?" + new URLSearchParams({ entity }));
    if (current === generation.current) setData(result);
  }, [entity]);
  useEffect(() => {
    refresh().catch((e) => setError(accountingUserMessage(e)));
    return () => { generation.current++; };
  }, [refresh]);
  async function loadMore() {
    const cursor = data.nextCursor;
    if (!cursor || loadingMore) return;
    const current = generation.current;
    setLoadingMore(true); setError("");
    try {
      const result = await request("donations?" + new URLSearchParams({ entity, at: cursor.at, id: cursor.id }));
      if (current !== generation.current) return;
      setData(old => {
        const receipts = new Map<string, Row>((old.receipts || []).map((row: Row) => [row.id, row]));
        for (const row of result.receipts || []) receipts.set(row.id, row);
        return { ...old, receipts: [...receipts.values()], nextCursor: result.nextCursor };
      });
    } catch (e) { if (current === generation.current) setError(accountingUserMessage(e)); }
    finally { if (current === generation.current) setLoadingMore(false); }
  }
  const set = (k: string, v: string) => setForm((old) => ({ ...old, [k]: v }));
  async function mutate(payload: Row) {
    setBusy(true); setError(""); setNotice("");
    try {
      const full = { ...payload, entityId: entity };
      const lease = await pendingMutationIds.acquire("erp:accounting:donation:" + payload.action,
        { tenantId: user?.tenantId, actorId: user?.uid, payload: full });
      await request("donation-mutations", { requestId: lease.requestId, payload: full });
      lease.clear(); setForm({}); setNotice("Perubahan berhasil disimpan."); await refresh();
    } catch (e) { setError(accountingUserMessage(e)); } finally { setBusy(false); }
  }
  const rule = (data.rules || []).find((r: Row) => r.id === form.ruleId);
  const receipts = (data.receipts || []).filter((d: Row) => d.status === "confirmed" && !d.linked &&
    d.campaign_id === rule?.campaign_id && d.payment_method === rule?.payment_method);
  const plan = planAccountingDonations(data.rules || [], data.receipts || [], data.campaigns || []);
  async function prepareDonations() {
    if (busy || !entity || !plan.drafts.length) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const drafts = new Map(plan.drafts.map(d => [d.sourceId, d]));
      const outcome = await prepareAccountingDraftBatch([...drafts.keys()], async sourceId => {
        const draft = drafts.get(sourceId)!;
        const payload = { action: "create_journal", entityId: entity, ruleId: draft.ruleId, sourceId };
        const lease = await pendingMutationIds.acquire("erp:accounting:donation:create_journal",
          { tenantId: user?.tenantId, actorId: user?.uid, payload });
        await request("donation-mutations", { requestId: lease.requestId, payload });
        lease.clear();
      });
      setNotice(outcome.completed.length + " rancangan jurnal donasi disiapkan untuk ditinjau.");
      if (outcome.failed) setError("Sumber " + outcome.failed.slice(0, 8) + " belum selesai. " + (outcome.error || ""));
      setShowPlan(false);
      await refresh();
    } catch (e) { setError(accountingUserMessage(e)); }
    finally { setBusy(false); }
  }
  return <div className={panel}>
    <h3 className="font-semibold">Jurnal donasi</h3>
    <p className="text-sm text-slate-500">Hubungkan penerimaan kampanye ke badan hukum dan dana melalui aturan yang disetujui. Jurnal dibuat sebagai rancangan.</p>
    {error && <p role="alert">{error}</p>}{notice && <p role="status">{notice}</p>}
    {can("erp.action.manage-accounting") && <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <Select value={form.campaignId || ""} onChange={(v) => set("campaignId", v)} items={data.campaigns || []} placeholder="Kampanye" />
        <Select value={form.paymentMethod || ""} onChange={(v) => set("paymentMethod", v)} items={donationMethods} placeholder="Metode pembayaran" />
        <Select value={form.debitAccountId || ""} onChange={(v) => set("debitAccountId", v)} items={accounts.filter((a) => a.kind === "asset")} placeholder="Akun debit" />
        <Select value={form.creditAccountId || ""} onChange={(v) => set("creditAccountId", v)} items={accounts.filter((a) => ["income", "liability"].includes(a.kind))} placeholder="Akun kredit" />
        <Select value={form.fundId || ""} onChange={(v) => set("fundId", v)} items={funds.filter((f) => f.restriction !== "unclassified")} placeholder="Dana terklasifikasi" />
        <label className="grid gap-1 text-sm">Berlaku mulai<input className={field} type="date" value={form.effectiveOn || ""} onChange={(e) => set("effectiveOn", e.target.value)} /></label>
        <input className={field} placeholder="Dasar kebijakan" value={form.rationale || ""} onChange={(e) => set("rationale", e.target.value)} />
      </div>
      <button className={button} disabled={busy || !entity || ["campaignId","paymentMethod","debitAccountId","creditAccountId","fundId","effectiveOn","rationale"].some((k) => !form[k])}
        onClick={() => mutate({ action: "create_rule", ...form })}>Simpan rancangan aturan</button>
    </div>}
    {(data.rules || []).map((r: Row) => <div key={r.id} className="flex flex-wrap items-center gap-2 text-sm">
      <span>{(data.campaigns || []).find((c: Row) => c.id === r.campaign_id)?.name} · {donationMethods.find((m) => m.id === r.payment_method)?.name}
        {" "}· Versi {r.version} · {r.status === "approved" ? "Disetujui" : "Rancangan"}</span>
      {r.status === "draft" && r.created_by !== user?.uid && can("erp.action.post-journal") &&
        <button className={button} disabled={busy} onClick={() => mutate({ action: "approve_rule", id: r.id })}>Setujui aturan</button>}
    </div>)}
    {can("erp.action.create-journal") && <div className="flex flex-wrap gap-2">
      <Select value={form.ruleId || ""} onChange={(v) => setForm({ ruleId: v })} items={(data.rules || []).filter((r: Row) => r.status === "approved")
        .map((r: Row) => ({ id: r.id, name: (data.campaigns || []).find((c: Row) => c.id === r.campaign_id)?.name + " · Versi " + r.version }))} placeholder="Aturan disetujui" />
      <Select value={form.sourceId || ""} onChange={(v) => set("sourceId", v)} items={receipts.map((d: Row) => ({
        id: d.id, name: d.receipt_number + " · " + donationMoney(d.amount),
      }))} placeholder="Penerimaan donasi" />
      <button className={button} disabled={busy || !form.ruleId || !form.sourceId} onClick={() => mutate({ action: "create_journal", ruleId: form.ruleId, sourceId: form.sourceId })}>Buat rancangan jurnal</button>
    </div>}
    {can("erp.action.create-journal") && <div className="space-y-2">
      <h4 className="font-semibold">Persiapan jurnal donasi</h4>
      <p className="text-sm text-slate-500">Tinjau penerimaan terkonfirmasi dengan aturan yang berlaku pada tanggal penerimaan. Maksimal 25 rancangan per proses. Posting memerlukan persetujuan terpisah.</p>
      <button type="button" className={button} disabled={busy} onClick={() => setShowPlan(v => !v)}>
        {showPlan ? "Tutup pratinjau" : "Tinjau usulan jurnal donasi"}
      </button>
      {showPlan && <>
        {plan.drafts.length ? <ul className="max-h-56 overflow-y-auto text-sm">
          {plan.drafts.map(d => {
            const receipt = (data.receipts || []).find((r: Row) => r.id === d.sourceId);
            const rule = (data.rules || []).find((r: Row) => r.id === d.ruleId);
            const campaign = (data.campaigns || []).find((c: Row) => c.id === receipt?.campaign_id);
            return <li key={d.sourceId}>{d.date} · {campaign?.name} · {receipt?.receipt_number} · {donationMoney(receipt?.amount || "0")} · Versi {rule?.version}</li>;
          })}
        </ul> : <p className="text-sm">Tidak ada penerimaan yang memenuhi aturan.</p>}
        {plan.remaining > 0 && <p className="text-sm">{plan.remaining} sumber lain dapat ditinjau setelah proses ini.</p>}
        <button type="button" className={button} disabled={busy || !plan.drafts.length} onClick={() => void prepareDonations()}>
          Siapkan {plan.drafts.length} rancangan
        </button>
      </>}
    </div>}
    {data.nextCursor && <button type="button" className={field} disabled={loadingMore || busy} onClick={() => void loadMore()}>
      {loadingMore ? "Memuat penerimaan…" : "Muat penerimaan lebih lama"}</button>}
    <p className="text-xs text-slate-500">Donasi yang dibatalkan setelah posting memerlukan jurnal pembalik yang ditinjau.</p>
    <DonationLedgerReconciliation entity={entity} canExport={can("erp.action.export-accounting-reports") && can("donation.action.export-report")} />
  </div>;
}
function BankReconciliation({ entity, accounts }: { entity: string; accounts: Row[] }) {
  const { role, user } = useAuth();
  const can = (id: string) => Boolean(role && isRolePermissionAllowed(role as UserRole, id, user?.modulePermissions));
  const [records, setRecords] = useState<Row[]>([]);
  const [selected, setSelected] = useState("");
  const [detail, setDetail] = useState<Row | null>(null);
  const [statement, setStatement] = useState<Row | null>(null);
  const [statementError, setStatementError] = useState("");
  const loadSequence = useRef(0);
  const [form, setForm] = useState<Record<string, string>>({});
  const [lines, setLines] = useState<Row[]>([{ date: "", description: "", amount: "" }]);
  const [matches, setMatches] = useState<Record<number, string>>({});
  const [groups, setGroups] = useState<Record<number, string[]>>({});
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const refresh = useCallback(async () => {
    if (!entity) return;
    const list = await request("bank?" + new URLSearchParams({ entity }));
    setRecords(list.reconciliations || []);
  }, [entity]);
  useEffect(() => {
    ++loadSequence.current;
    setSelected(""); setDetail(null); setStatement(null); setStatementError(""); setError(""); setRecords([]);
    refresh().catch((e) => setError(accountingUserMessage(e)));
    return () => { ++loadSequence.current; };
  }, [refresh]);
  const load = useCallback(async (id: string) => {
    const sequence = ++loadSequence.current;
    setSelected(id); setDetail(null); setStatement(null); setStatementError(""); setMatches({}); setGroups({});
    if (!id) return;
    const query = new URLSearchParams({ entity, id });
    const result = await request("bank?" + query);
    if (sequence !== loadSequence.current) return;
    setDetail(result);
    try {
      const report = await request("bank-statement?" + query);
      if (sequence === loadSequence.current) setStatement(report);
    } catch (e) {
      if (sequence === loadSequence.current) setStatementError(accountingUserMessage(e));
    }
  }, [entity]);
  async function mutate(payload: Row) {
    setBusy(true); setError(""); setNotice("");
    try {
      const full = { ...payload, entityId: entity };
      const lease = await pendingMutationIds.acquire("erp:accounting:bank:" + payload.action,
        { tenantId: user?.tenantId, actorId: user?.uid, payload: full });
      const saved = await request("bank-mutations", { requestId: lease.requestId, payload: full });
      lease.clear(); setNotice("Perubahan berhasil disimpan.");
      if (payload.action === "create") { setForm({}); setLines([{ date: "", description: "", amount: "" }]); }
      await refresh(); await load(payload.action === "create" ? saved.id : selected);
    } catch (e) { setError(accountingUserMessage(e)); } finally { setBusy(false); }
  }
  const set = (key: string, value: string) => setForm((old) => ({ ...old, [key]: value }));
  const changeLine = (i: number, value: Row) => setLines((old) => old.map((l, n) => n === i ? { ...l, ...value } : l));
  const input = (key: string, label: string, type = "text") => <label className="grid gap-1 text-sm">{label}
    <input className={field} type={type} value={form[key] || ""} onChange={(e) => set(key, e.target.value)} /></label>;
  return <div className="space-y-4">
    <div className={panel}>
    <h3 className="font-semibold">Pencocokan kas dan bank</h3>
      <p className="text-sm text-slate-500">Cocokkan rekening koran dengan jurnal terposting. Persetujuan memerlukan periode tertutup dan pengguna lain.</p>
      {error && <p role="alert">{error}</p>}{notice && <p role="status">{notice}</p>}
      <Select value={selected} onChange={(id) => load(id).catch((e) => setError(accountingUserMessage(e)))}
        items={records.map((r) => ({ id: r.id, name: r.reference + " · " + r.ends_on + (r.status === "approved" ? " · Disetujui" : " · Rancangan") }))}
        placeholder="Pilih pencocokan" />
      {detail && <>
        <p>{detail.reference} · Saldo awal {money(detail.opening)} · Saldo akhir {money(detail.closing)}</p>
        {statementError && <p role="alert">{statementError}</p>}
        {statement && <BankStatementReport statement={statement} canExport={can("erp.action.export-accounting-reports")} />}
        {can("erp.action.export-accounting-reports") && <ReportDownloads filename="pencocokan-bank" table={tabularReport("Pencocokan kas dan bank", String(detail.reference),
          [["Tanggal", "line_date"], ["Uraian", "description"], ["Nominal", "amount", true], ["Jurnal", "matchStatus"]],
          (detail.lines || []).map((l: Row) => ({ ...l, matchStatus: l.journal_id ? "Terhubung" : "Belum terhubung" })))} />}
        {(detail.lines || []).map((line: Row) => {
          const choices = (detail.unmatchedGl || []).map((g: Row) => ({ id: g.journal_id + ":" + g.line_no,
            name: g.journal_date + " · " + g.number + " · " + money(g.amount), ...g }));
          const match = matches[line.line_no] || "";
          const chosen = choices.find((c: Row) => c.id === match);
          const group = groups[line.line_no] || [];
          const groupRows = choices.filter((c: Row) => group.includes(c.id));
          const groupTotal = groupRows.reduce((sum: bigint, c: Row) => sum + BigInt(c.amount), 0n);
          return <div key={line.line_no} className="flex flex-wrap items-center gap-2 text-sm">
            <span>{line.line_date} · {line.description} · {money(line.amount)}</span>
            {line.journal_id ? <><span>Terhubung · {detail.matchCounts?.[line.line_no] || 1} baris buku besar</span>{detail.status === "draft" && can("erp.action.create-journal") &&
              <button className={field} disabled={busy} onClick={() => mutate({ action: "unmatch", id: selected, lineNo: line.line_no })}>Lepaskan</button>}</> :
              detail.status === "draft" && can("erp.action.create-journal") && <>
                <Select value={match} onChange={(v) => setMatches((old) => ({ ...old, [line.line_no]: v }))}
                  items={choices.filter((c: Row) => c.amount === line.amount)} placeholder="Jurnal dengan nominal sama" />
                <button className={button} disabled={busy || !chosen} onClick={() => mutate({ action: "match", id: selected,
                  lineNo: line.line_no, journalId: chosen?.journal_id, journalLine: chosen?.line_no })}>Cocokkan</button>
                <details className="w-full">
                  <summary className="cursor-pointer text-sm">Cocokkan beberapa baris buku besar</summary>
                  <div className="max-h-48 overflow-y-auto space-y-1">
                    {choices.filter((c: Row) => (BigInt(c.amount) > 0n) === (BigInt(line.amount) > 0n)).map((c: Row) =>
                      <label key={c.id} className="flex items-center gap-2">
                        <input type="checkbox" checked={group.includes(c.id)} disabled={busy || (group.length >= 50 && !group.includes(c.id))}
                          onChange={(event) => setGroups(old => ({ ...old, [line.line_no]: event.target.checked
                            ? [...(old[line.line_no] || []), c.id] : (old[line.line_no] || []).filter(id => id !== c.id) }))} />
                        {c.name}
                      </label>)}
                  </div>
                  <p>Jumlah terpilih {money(groupTotal.toString())}</p>
                  <button className={button} disabled={busy || groupRows.length < 2 || groupTotal.toString() !== String(line.amount)}
                    onClick={() => mutate({ action: "match_group", id: selected, lineNo: line.line_no,
                      lines: groupRows.map((c: Row) => ({ journalId: c.journal_id, journalLine: c.line_no })) })}>
                    Cocokkan kelompok
                  </button>
                </details>
              </>}
          </div>;
        })}
        {detail.status === "draft" && detail.created_by !== user?.uid && can("erp.action.post-journal") &&
      <button className={button} disabled={busy} onClick={() => mutate({ action: "approve", id: selected })}>Setujui pencocokan</button>}
      </>}
    </div>
    {can("erp.action.create-journal") && <div className={panel}>
      <h3 className="font-semibold">Rekening koran baru</h3>
      <Select value={form.accountId || ""} onChange={(v) => set("accountId", v)}
        items={accounts.filter((a) => a.kind === "asset")} placeholder="Akun kas atau bank" />
      <div className="flex flex-wrap gap-2">{input("reference", "Referensi")}{input("startsOn", "Mulai", "date")}
        {input("endsOn", "Sampai", "date")}{input("opening", "Saldo awal")}{input("closing", "Saldo akhir")}</div>
      <p className="text-sm text-slate-500">Masukkan penerimaan sebagai angka positif dan pengeluaran sebagai angka negatif.</p>
      {lines.map((line, i) => <div key={i} className="flex flex-wrap gap-2">
        <input className={field} type="date" value={line.date} onChange={(e) => changeLine(i, { date: e.target.value })} />
        <input className={field} placeholder="Uraian" value={line.description} onChange={(e) => changeLine(i, { description: e.target.value })} />
        <input className={field} placeholder="Nominal" value={line.amount} onChange={(e) => changeLine(i, { amount: e.target.value })} />
        {lines.length > 1 && <button className={field} onClick={() => setLines((old) => old.filter((_, n) => n !== i))}>Hapus</button>}
      </div>)}
      <button className={field} disabled={lines.length >= 500} onClick={() => setLines((old) => [...old, { date: "", description: "", amount: "" }])}>Tambah baris</button>{" "}
      <button className={button} disabled={busy || !entity || !form.accountId || !form.reference || !form.startsOn || !form.endsOn
        || !form.opening || !form.closing || lines.some((l) => !l.date || !l.description || !l.amount)}
        onClick={() => mutate({ action: "create", ...form, lines })}>Simpan rancangan</button>
    </div>}
  </div>;
}

function BankStatementReport({ statement: s, canExport }: { statement: Row; canExport: boolean }) {
  const rows = [
    { name: "Saldo awal", bank: s.bankOpening, book: s.bookOpening },
    { name: "Saldo akhir", bank: s.bankClosing, book: s.bookClosing },
    { name: "Mutasi belum cocok", bank: s.bankUnmatched, book: s.bookUnmatched },
    { name: "Saldo setelah simulasi", bank: s.adjustedBank, book: s.adjustedBook },
  ];
  const table = tabularReport("Laporan pencocokan bank", `${s.reference} · ${s.startsOn} – ${s.endsOn}`,
    [["Keterangan", "name"], ["Bank", "bank", true], ["Buku besar", "book", true]], rows);
  table.notes = "Mutasi belum cocok diasumsikan sebagai selisih waktu untuk simulasi. Periksa bukti sebelum membuat penyesuaian.";
  table.summary = ["Selisih simulasi: " + money(s.difference),
    "Belum cocok: " + s.bankUnmatchedCount + " baris bank dan " + s.bookUnmatchedCount + " baris buku besar"];
  return <section className="space-y-2 rounded-lg border border-slate-300 p-3 dark:border-slate-700">
    <h4 className="font-semibold">Laporan pencocokan bank</h4>
    <p className="text-sm">{table.notes}</p>
    <div className="overflow-x-auto"><table className="w-full text-left text-sm">
      <thead><tr><th>Keterangan</th><th>Bank</th><th>Buku besar</th></tr></thead>
      <tbody>{rows.map(row => <tr key={row.name}><td>{row.name}</td><td>{money(row.bank)}</td><td>{row.book ? money(row.book) : "—"}</td></tr>)}</tbody>
    </table></div>
    <p className="text-sm">Selisih simulasi · {money(s.difference)}</p>
    <p className="text-sm">Belum cocok · {s.bankUnmatchedCount} baris bank · {s.bookUnmatchedCount} baris buku besar</p>
    {canExport && <ReportDownloads filename="laporan-rekonsiliasi-bank" table={table} />}
  </section>;
}
const reportSectionLabels: Record<string, string> = Object.fromEntries(
  [...Object.values(reportSections).flat().map((s) => [s.id, s.name]),
    ["equity", "Ekuitas"], ["income", "Pendapatan"], ["expense", "Beban"], ["oci", "Penghasilan komprehensif lain"]],
);
const emkmSections: Record<string, Row[]> = {
  asset: [{ id: "asset", name: "Aset" }], liability: [{ id: "liability", name: "Liabilitas" }],
  net_asset: [{ id: "equity", name: "Ekuitas" }], income: [{ id: "income", name: "Pendapatan" }],
  expense: [{ id: "expense", name: "Beban" }],
};
const privateSections: Record<string, Row[]> = {
  ...emkmSections,
  income: [...emkmSections.income, { id: "oci", name: "Penghasilan komprehensif lain" }],
  expense: [...emkmSections.expense, { id: "oci", name: "Penghasilan komprehensif lain" }],
};
function EmkmExports({ snapshot, notes, onNotes, archived, scope, canExport, prepare }: {
  snapshot: NonprofitSnapshot & { profile?: string }; notes: string; onNotes: (value: string) => void; archived: boolean; scope: string; canExport: boolean; prepare: PrepareAccountingReport;
}) {
  const [error, setError] = useState("");
  let table: ExportTable;
  const isPrivate = snapshot.profile === "sak_ep";
  try { table = isPrivate ? privateEntityReport(snapshot, notes, scope) : emkmReportTable(snapshot, notes, scope); }
  catch { return <p role="alert">Pemetaan laporan belum dapat ditampilkan.</p>; }
  async function exportReport(format: "pdf" | "xlsx") {
    if (!canExport) return;
    try {
      setError("");
      const name = isPrivate ? "laporan-entitas-privat" : "laporan-emkm";
      const output = prepare(table, true);
      if (format === "pdf") await downloadAccountingPdf(output, name + ".pdf");
      else downloadAccountingWorkbook(output, name + ".xlsx");
    } catch { setError("Laporan belum dapat diunduh."); }
  }
  return <div className={panel}>
    <h4 className="font-semibold">{isPrivate ? "Penyajian SAK Entitas Privat" : "Penyajian SAK EMKM"}</h4>
    <p className="text-sm text-slate-500">Gunakan setelah kelayakan standar dan pemetaan akun ditinjau oleh penyusun laporan.</p>
    <p role="status" className="text-sm">{table.summary?.[0]}</p>
    {!archived && <label className="grid gap-1 text-sm">Catatan atas laporan keuangan
      <textarea className={field} value={notes} onChange={e => onNotes(e.target.value)} /></label>}
    {[{ title: table.title, headers: table.headers, rows: table.rows }, ...(table.sections || [])].map(section =>
      <div key={section.title} className="overflow-x-auto"><table className="w-full text-left text-sm">
        <caption className="text-left font-semibold">{section.title}</caption>
        <thead><tr>{section.headers.map(h => <th key={h} className="p-2">{h}</th>)}</tr></thead>
        <tbody>{section.rows.map((row, i) => <tr key={i} className="border-t border-slate-300 dark:border-slate-700">
          {row.map((cell, j) => <td key={j} className="p-2 whitespace-pre-wrap">{cell.numeric ? money(cell.text) : cell.text}</td>)}</tr>)}</tbody>
      </table></div>)}
    {canExport && <div className="flex gap-2"><button className={field} onClick={() => void exportReport("pdf")}>Unduh PDF</button>
      <button className={field} onClick={() => void exportReport("xlsx")}>Unduh Excel</button></div>}
    {error && <p role="alert">{error}</p>}
  </div>;
}
function NonprofitCategoryView({ entity, snapshot, scope, canExport, prepare }: { entity: string; snapshot: NonprofitSnapshot; scope: string; canExport: boolean; prepare: PrepareAccountingReport }) {
  const [policies, setPolicies] = useState<Row[]>([]);
  const [policy, setPolicy] = useState("");
  const [table, setTable] = useState<ExportTable | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const generation = useRef(0);
  useEffect(() => {
    let active = true;
    setPolicies([]); setPolicy(""); setTable(null); setError(""); setBusy(false);
    request("presentation?" + new URLSearchParams({ entity })).then(r => {
      if (active) setPolicies((r.policies || []).filter((p: Row) => p.approved_at));
    }).catch(e => { if (active) setError(accountingUserMessage(e)); });
    return () => { active = false; generation.current++; };
  }, [entity, snapshot]);
  async function show() {
    if (!policy || !snapshot.periodId) return;
    const current = ++generation.current;
    setBusy(true); setError(""); setTable(null);
    try {
      const result = await request("presentation?" + new URLSearchParams({ entity, policy, period: snapshot.periodId }));
      if (current !== generation.current) return;
      if (result.policy?.id !== policy || !result.policy?.approved_at || !Array.isArray(result.rows)) {
        throw new Error("Kebijakan penyajian belum dapat diverifikasi.");
      }
      setTable(nonprofitCategoryReport(snapshot, result.rows, Number(result.policy.version), scope));
    } catch (e) { if (current === generation.current) setError(accountingUserMessage(e)); }
    finally { if (current === generation.current) setBusy(false); }
  }
  if (!snapshot.periodId) return null;
  return <div className={panel}>
    <h4 className="font-semibold">Kinerja nonlaba menurut kategori</h4>
    <p className="text-sm text-slate-500">Gunakan kebijakan penyajian yang disetujui untuk mengelompokkan mutasi laporan terpilih. Hasil ini merupakan penyajian turunan dan tidak mengubah laporan tersimpan.</p>
    <Select value={policy} onChange={v => { generation.current++; setBusy(false); setPolicy(v); setTable(null); setError(""); }}
      items={policies.map(p => ({ id: p.id, name: p.name + " · Versi " + p.version }))} placeholder="Kebijakan disetujui" />
    <button className={button} disabled={!policy || busy} onClick={() => void show()}>Tampilkan kategori</button>
    {table && <><div className="overflow-x-auto"><table className="w-full text-left text-sm">
      <thead><tr>{table.headers.map(h => <th key={h} className="p-2">{h}</th>)}</tr></thead>
      <tbody>{table.rows.map((row, i) => <tr key={i} className="border-t border-slate-300 dark:border-slate-700">
        {row.map((cell, j) => <td key={j} className="p-2">{cell.numeric ? money(cell.text) : cell.text}</td>)}
      </tr>)}</tbody></table></div>{canExport && <ReportDownloads table={prepare(table)} filename="kinerja-nonlaba-kategori" />}</>}
    {error && <p role="alert">{error}</p>}
  </div>;
}

function NonprofitCategoryComparison({ entity, current, previous, scope, canExport, presentation }: {
  entity: string; current: NonprofitComparisonSnapshot; previous: NonprofitComparisonSnapshot; scope: string; canExport: boolean; presentation: ComparisonPresentation;
}) {
  const [policies, setPolicies] = useState<Row[]>([]);
  const [policy, setPolicy] = useState("");
  const [table, setTable] = useState<ExportTable | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const generation = useRef(0);
  useEffect(() => {
    let active = true;
    request("presentation?" + new URLSearchParams({ entity })).then(r => {
      if (active) setPolicies((r.policies || []).filter((p: Row) => p.approved_at));
    }).catch(e => { if (active) setError(accountingUserMessage(e)); });
    return () => { active = false; generation.current++; };
  }, [entity]);
  async function show() {
    if (!policy || !current.periodId || !previous.periodId) return;
    const id = ++generation.current;
    setBusy(true); setError(""); setTable(null);
    try {
      const result = await request("presentation?" + new URLSearchParams({
        entity, policy, period: current.periodId, previous: previous.periodId
      }));
      if (id !== generation.current) return;
      if (result.policy?.id !== policy || !result.policy?.approved_at || !Array.isArray(result.rows))
        throw new Error("Kebijakan penyajian belum dapat diverifikasi.");
      setTable(nonprofitCategoryComparativeReport(current, previous, result.rows, Number(result.policy.version), scope));
    } catch (e) { if (id === generation.current) setError(accountingUserMessage(e)); }
    finally { if (id === generation.current) setBusy(false); }
  }
  return <div className={panel}>
    <h4 className="font-semibold">Perbandingan kategori nonlaba</h4>
    <p className="text-sm text-slate-500">Gunakan satu kebijakan yang disetujui untuk kedua periode laporan.</p>
    <Select value={policy} onChange={v => { generation.current++; setBusy(false); setPolicy(v); setTable(null); setError(""); }}
      items={policies.map(p => ({ id: p.id, name: p.name + " · Versi " + p.version }))} placeholder="Kebijakan disetujui" />
    <button className={button} disabled={!policy || busy} onClick={() => void show()}>Tampilkan perbandingan kategori</button>
    {table && <><div className="overflow-x-auto"><table className="w-full text-left text-sm">
      <thead><tr>{table.headers.map(h => <th key={h} className="p-2">{h}</th>)}</tr></thead>
      <tbody>{table.rows.map((row, i) => <tr key={i} className="border-t border-slate-300 dark:border-slate-700">
        {row.map((cell, j) => <td key={j} className="p-2">{cell.numeric ? money(cell.text) : cell.text}</td>)}
      </tr>)}</tbody></table></div>{canExport && <ReportDownloads table={withAccountingComparisonPresentation(table, presentation)} filename="perbandingan-kategori-nonlaba" />}</>}
    {error && <p role="alert">{error}</p>}
  </div>;
}

function NonprofitExports({ snapshot, notes, onNotes, archived, scope, entity, canExport, prepare }: {
  snapshot: NonprofitSnapshot; notes: string; onNotes: (value: string) => void; archived: boolean; scope: string; entity: string; canExport: boolean; prepare: PrepareAccountingReport;
}) {
  const [report, setReport] = useState<NonprofitReport>("bundle");
  const [error, setError] = useState("");
  const sections = nonprofitSections(snapshot, notes);
  const releases = nonprofitReleaseSection(snapshot);
  const visible = report === "bundle" ? [...Object.values(sections), ...(releases ? [releases] : [])]
    : [sections[report], ...((report === "notes" || report === "changes") && releases ? [releases] : [])];
  async function exportReport(format: "pdf" | "xlsx") {
    if (!canExport) return;
    setError("");
    try {
      const table = prepare(nonprofitReportTable(snapshot, notes, report, scope), report === "bundle");
      const filename = "laporan-nonlaba-" + report + "." + format;
      if (format === "pdf") await downloadAccountingPdf(table, filename);
      else downloadAccountingWorkbook(table, filename);
    } catch { setError("Laporan belum dapat diunduh."); }
  }
  return <div className={panel}>
    <h4 className="font-semibold">Laporan nonlaba · ISAK 335 (sebelumnya ISAK 35)</h4>
    <p className="text-sm text-slate-500">Penyajian menggunakan jurnal terposting dan pemetaan templat. Kebijakan dan pengungkapan perlu ditinjau oleh akuntan.</p>
    <label className="grid gap-1 text-sm">Jenis laporan
      <select className={field} value={report} onChange={e => setReport(e.target.value as NonprofitReport)}>
        {nonprofitReports.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select>
    </label>
    {!archived && <label className="grid gap-1 text-sm">Catatan atas laporan keuangan
      <textarea className={field} value={notes} onChange={e => onNotes(e.target.value)}
        placeholder="Kebijakan akuntansi, rincian dan pengungkapan yang telah ditinjau" />
    </label>}
    {visible.map(section => <div key={section.title} className="overflow-x-auto">
      <table className="w-full text-left text-sm"><caption className="text-left font-semibold">{section.title}</caption>
        <thead><tr>{section.headers.map(h => <th key={h} className="p-2">{h}</th>)}</tr></thead>
        <tbody>{section.rows.map((row, i) => <tr key={i} className="border-t border-slate-300 dark:border-slate-700">
          {row.map((cell, j) => <td key={j} className="p-2 whitespace-pre-wrap">{cell.numeric ? money(cell.text) : cell.text}</td>)}
        </tr>)}</tbody>
      </table>
    </div>)}
    {canExport && <div className="flex flex-wrap gap-2">
      <button className={field} onClick={() => void exportReport("xlsx")}>Unduh laporan Excel</button>
      <button className={field} onClick={() => void exportReport("pdf")}>Unduh laporan PDF</button>
    </div>}
    <NonprofitCategoryView entity={entity} snapshot={snapshot} scope={scope} canExport={canExport} prepare={prepare} />
    {error && <p role="alert">{error}</p>}
  </div>;
}

function ReportSourceLedger({ entity, period, unit, account, fund, label, onClose }: {
  entity: string; period: string; unit: string; account: string; fund: string; label: string; onClose: () => void;
}) {
  const [page, setPage] = useState<Row | null>(null);
  const [offset, setOffset] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const sequence = useRef(0);
  const load = useCallback(async (start: number) => {
    const current = ++sequence.current;
    setBusy(true); setError(""); setPage(null);
    try {
      const data = await request("report-ledger?" + new URLSearchParams({
        entity, period, unit, account, fund, offset: String(start),
      }));
      if (current === sequence.current) { setPage(data); setOffset(start); }
    } catch (e) { if (current === sequence.current) setError(accountingUserMessage(e)); }
    finally { if (current === sequence.current) setBusy(false); }
  }, [entity, period, unit, account, fund]);
  useEffect(() => { void load(0); return () => { sequence.current++; }; }, [load]);
  return <section aria-label="Sumber jurnal laporan" className={panel}>
    <header className="flex flex-wrap items-center justify-between gap-2">
      <h4 className="font-semibold">Sumber jurnal · {label}</h4>
      <button type="button" className={field} onClick={onClose}>Tutup</button>
    </header>
    <p className="text-sm text-slate-500">Jurnal terposting terkini pada cakupan laporan. Saldo sumber memakai debit dikurangi kredit. Muat ulang laporan jika angka berubah.</p>
    {busy && <p role="status">Memuat sumber jurnal…</p>}
    {error && <p role="alert">{error} <button className={field} onClick={() => void load(offset)}>Coba lagi</button></p>}
    {page && <>
      <p className="text-sm">Saldo awal {money(page.opening)} · Mutasi {money(page.movement)} · Saldo akhir {money(page.closing)}</p>
      {!page.count && <p>Belum ada jurnal terposting pada periode ini.</p>}
      <div className="overflow-x-auto"><table className="w-full text-left text-sm">
        <thead><tr>{["Tanggal", "Nomor jurnal", "Uraian", "Debit", "Kredit"].map(h => <th key={h} className="p-2">{h}</th>)}</tr></thead>
        <tbody>{(page.rows || []).map((r: Row) => <tr key={r.journal_id + ":" + r.line_no} className="border-t border-slate-300 dark:border-slate-700">
          <td className="p-2">{r.journal_date}</td><td>{r.number}</td><td>{r.description}</td><td>{money(r.debit)}</td><td>{money(r.credit)}</td>
        </tr>)}</tbody>
      </table></div>
      <div className="flex flex-wrap gap-2">
        {offset > 0 && <button className={field} onClick={() => void load(Math.max(0, offset - 100))}>Sebelumnya</button>}
        {offset + 100 < page.count && <button className={field} onClick={() => void load(offset + 100)}>Berikutnya</button>}
      </div>
    </>}
  </section>;
}

function ReportMappingDiagnostics({ scope, funds }: { scope: Record<string, string>; funds: Row[] }) {
  const [rows, setRows] = useState<Row[]>([]);
  const [total, setTotal] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  async function load() {
    if (loading) return;
    setLoading(true); setError("");
    try {
      const page = await request("report-mapping-diagnostics?" + new URLSearchParams({ ...scope, offset: String(rows.length) }));
      if (!mounted.current) return;
      if (!Array.isArray(page.rows) || !Number.isSafeInteger(page.total)) throw new Error("Rincian pemetaan tidak valid.");
      setRows(previous => [...previous, ...page.rows]); setTotal(page.total);
    } catch (e) { if (mounted.current) setError(accountingUserMessage(e)); }
    finally { if (mounted.current) setLoading(false); }
  }
  return <section className="space-y-2 rounded-lg border border-amber-500/40 p-3 text-sm" aria-label="Rincian pemetaan akun">
    <h4 className="font-semibold">Akun yang perlu dipetakan</h4>
    <p>Periksa akun terposting pada cakupan laporan ini di panel Pemetaan templat laporan pada bagian Laporan Keuangan. Buat dan setujui versi templat yang memuat akun tersebut.</p>
    {error && <p role="alert">{error}</p>}
    {total !== null && <p role="status">Menampilkan {rows.length} dari {total} kombinasi akun dan dana.</p>}
    {!!rows.length && <ul className="divide-y divide-slate-300 dark:divide-slate-700">{rows.map(row => <li key={row.accountId + ":" + (row.fundId || "")} className="py-2">
      {row.code} · {row.name} <span className="text-slate-500">· {row.fundId ? funds.find(f => f.id === row.fundId)?.name || row.fundId : "Tanpa dana"}</span>
    </li>)}</ul>}
    {(total === null || rows.length < total) && <button type="button" className={field} disabled={loading} onClick={() => void load()}>
      {loading ? "Memuat…" : total === null ? "Lihat akun" : "Muat berikutnya"}</button>}
  </section>;
}

export function FinancialReports({ entity, entityName, period, accounts, funds, periods, units, onOpenJournals }: {
  entity: string; entityName: string; period: string; accounts: Row[]; funds: Row[]; periods: Row[]; units: Row[];
  onOpenJournals?: () => void;
}) {
  const { role, user } = useAuth();
  const letterhead = useReportLetterhead(entityName);
  const can = (id: string) => Boolean(role && isRolePermissionAllowed(role as UserRole, id, user?.modulePermissions));
  const canExport = can("erp.action.export-accounting-reports");
  const [data, setData] = useState<Row>({ templates: [], mappings: [], runs: [] });
  const [dataLoaded, setDataLoaded] = useState(false);
  const [template, setTemplate] = useState("");
  const [profile, setProfile] = useState<"pesantren_2024" | "sak_emkm" | "sak_ep">("pesantren_2024");
  const [unit, setUnit] = useState("");
  const [fund, setFund] = useState("");
  const [name, setName] = useState("");
  const [maps, setMaps] = useState<Row[]>([{ accountId: "", section: "", label: "", isCash: false }]);
  const [result, setResult] = useState<Row | null>(null);
  const [resultScope, setResultScope] = useState<string | null>(null);
  const scopeKey = JSON.stringify([entity, template, period, unit, fund]);
  const [lastRead, setLastRead] = useState<Date | null>(null);
  const [previewStale, setPreviewStale] = useState(false);
  const [refreshingPreview, setRefreshingPreview] = useState(false);
  const previewSequence = useRef(0);
  const previewInFlight = useRef(false);
  const previewUpdatePending = useRef(false);
  const previewFailures = useRef(0);
  const pendingAutoPreview = useRef<number | undefined>(undefined);
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [cashAccount, setCashAccount] = useState("");
  const [cashRows, setCashRows] = useState<Row[]>([]);
  const [cashOffset, setCashOffset] = useState(0);
  const [tags, setTags] = useState<Record<string, Row>>({});
  const [archived, setArchived] = useState(false);
  const [archiveStatus, setArchiveStatus] = useState<"Tersimpan" | "Disetujui">("Tersimpan");
  const [sourceRow, setSourceRow] = useState<{ account: string; fund: string; label: string } | null>(null);
  const sourceLedgerRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (sourceRow) sourceLedgerRef.current?.focus(); }, [sourceRow]);
  const [archivedNotes, setArchivedNotes] = useState("");
  const [comparisonCurrent, setComparisonCurrent] = useState("");
  const [comparisonPrevious, setComparisonPrevious] = useState("");
  const [comparison, setComparison] = useState<ReturnType<typeof compareAccountingReports> | null>(null);
  const [comparisonScope, setComparisonScope] = useState<Parameters<typeof comparativeReportTable>[1] | null>(null);
  const [comparisonPresentation, setComparisonPresentation] = useState<ComparisonPresentation | null>(null);
  const [nonprofitComparison, setNonprofitComparison] = useState<ExportTable | null>(null);
  const [categoryPair, setCategoryPair] = useState<{ current: NonprofitComparisonSnapshot; previous: NonprofitComparisonSnapshot; scope: string } | null>(null);
  const [comparing, setComparing] = useState(false);
  const comparisonSequence = useRef(0);
  const clearComparison = useCallback(() => {
    ++comparisonSequence.current;
    setComparison(null); setComparisonScope(null); setComparisonPresentation(null);
    setNonprofitComparison(null); setCategoryPair(null); setComparing(false);
  }, []);
  useLayoutEffect(() => {
    clearComparison(); setComparisonCurrent(""); setComparisonPrevious("");
    return () => { ++comparisonSequence.current; };
  }, [entity, clearComparison]);
  const refresh = useCallback(async () => {
    if (entity) {
      const reports = await request("reports?" + new URLSearchParams({ entity }));
      setData(reports); setDataLoaded(true);
    }
  }, [entity]);
  useEffect(() => { refresh().catch((e) => setError(accountingUserMessage(e))); }, [refresh]);
  useLayoutEffect(() => {
    ++previewSequence.current; previewInFlight.current = false; previewUpdatePending.current = false; previewFailures.current = 0;
    setRefreshingPreview(false); setLastRead(null); setPreviewStale(false); setResult(null); setResultScope(null); setArchived(false); setSourceRow(null);
    setArchivedNotes(""); setCashRows([]); setCashOffset(0);
    return () => { ++previewSequence.current; previewInFlight.current = false; };
  }, [entity, period, template, unit, fund]);
  useEffect(() => { setCashRows([]); setCashOffset(0); }, [cashAccount]);
  async function mutate(payload: Row) {
    if (payload.action === "save_report" && (previewStale || refreshingPreview || !result || resultScope !== scopeKey || archived)) {
      setError("Perbarui laporan sebelum menyimpan."); return;
    }
    setBusy(true); setError(""); setNotice("");
    try {
      const full = { ...payload, entityId: entity };
      const lease = await pendingMutationIds.acquire("erp:accounting:report:" + payload.action,
        { tenantId: user?.tenantId, actorId: user?.uid, payload: full });
      await request("report-mutations", { requestId: lease.requestId, payload: full });
      lease.clear(); setNotice("Perubahan berhasil disimpan."); await refresh();
      if (payload.action === "create_template") { setName(""); setMaps([{ accountId: "", section: "", label: "", isCash: false }]); }
      if (payload.action === "save_report") setNotes("");
    } catch (e) { setError(accountingUserMessage(e)); } finally { setBusy(false); }
  }
  const refreshPreview = useCallback(async (): Promise<void> => {
    if (!entity || !template || !period) return;
    if (previewInFlight.current) return;
    const sequence = ++previewSequence.current;
    previewInFlight.current = true; setRefreshingPreview(true); setError("");
    try {
      const q = new URLSearchParams({ entity, template, period, unit, fund });
      const report = await request("report-preview?" + q);
      if (sequence === previewSequence.current) {
        previewFailures.current = 0; setResult(report); setResultScope(scopeKey); setLastRead(new Date()); setPreviewStale(false);
      }
    } catch (e) {
      if (sequence === previewSequence.current) {
        previewFailures.current++; setPreviewStale(true); setError(accountingUserMessage(e));
      }
    }
    finally {
      if (sequence === previewSequence.current) {
        previewInFlight.current = false; setRefreshingPreview(false);
        if (previewUpdatePending.current) {
          previewUpdatePending.current = false;
          queueMicrotask(() => { if (sequence === previewSequence.current) void refreshPreview(); });
        }
      }
    }
  }, [entity, template, period, unit, fund, scopeKey]);
  // Refresh the selected scope as soon as it is complete. Delay briefly while
  // filters change so rapid selections do not create redundant report queries.
  useEffect(() => {
    if (!entity || !template || !period) return;
    pendingAutoPreview.current = window.setTimeout(() => {
      pendingAutoPreview.current = undefined;
      void refreshPreview();
    }, 300);
    return () => {
      window.clearTimeout(pendingAutoPreview.current);
      pendingAutoPreview.current = undefined;
    };
  }, [entity, template, period, unit, fund, refreshPreview]);
  const livePreview = Boolean(entity && template && period) && !archived;
  useEffect(() => {
    if (!livePreview) return;
    let stopped = false;
    let timer: number | undefined;
    let notification: number | undefined;
    const clearTimer = () => { window.clearTimeout(timer); timer = undefined; };
    const schedule = () => {
      if (stopped || document.visibilityState !== "visible" || timer !== undefined) return;
      timer = window.setTimeout(() => { timer = undefined; void tick(); }, accountingReportRefreshDelay(previewFailures.current));
    };
    const tick = async () => {
      if (stopped || document.visibilityState !== "visible") return;
      await refreshPreview();
      schedule();
    };
    const onVisibility = () => {
      clearTimer();
      if (document.visibilityState === "visible") void tick();
    };
    schedule();
    document.addEventListener("visibilitychange", onVisibility);
    const unsubscribe = subscribeAccountingReportUpdates(entity, () => {
      if (document.visibilityState !== "visible" || notification !== undefined) return;
      notification = window.setTimeout(() => {
        notification = undefined;
        if (previewInFlight.current) previewUpdatePending.current = true;
        else void refreshPreview();
      }, 1000);
    });
    return () => {
      stopped = true; clearTimer(); window.clearTimeout(notification);
      document.removeEventListener("visibilitychange", onVisibility); unsubscribe();
    };
  }, [entity, livePreview, refreshPreview]);
  async function preview() {
    window.clearTimeout(pendingAutoPreview.current);
    pendingAutoPreview.current = undefined;
    setResult(null); setResultScope(null); setArchived(false); setPreviewStale(false); setLastRead(null); setArchivedNotes("");
    await refreshPreview();
  }
  async function openRun(id: string) {
    window.clearTimeout(pendingAutoPreview.current);
    pendingAutoPreview.current = undefined;
    const sequence = ++previewSequence.current;
    previewInFlight.current = false; previewUpdatePending.current = false; setRefreshingPreview(false); setLastRead(null); setPreviewStale(false); setArchived(true); setSourceRow(null);
    setError(""); setResult(null); setResultScope(null);
    try {
      const run = await request("report-run?" + new URLSearchParams({ entity, id }));
      if (sequence === previewSequence.current) {
        setResult(run.snapshot); setArchived(true); setArchivedNotes(run.notes || "");
        setArchiveStatus(run.approved_at ? "Disetujui" : "Tersimpan");
      }
    }
    catch (e) { if (sequence === previewSequence.current) { setArchived(false); setError(accountingUserMessage(e)); } }
  }
  async function compareRuns() {
    clearComparison();
    const sequence = comparisonSequence.current;
    setError(""); setComparing(true);
    try {
      const runs = await Promise.all([comparisonCurrent, comparisonPrevious].map((id) =>
        request("report-run?" + new URLSearchParams({ entity, id }))));
      if (sequence !== comparisonSequence.current) return;
      if (runs.some((r) => !r.approved_at)) throw new Error("Pilih laporan yang telah disetujui.");
      const [current, previous] = runs.map((r) => r.snapshot as ReportSnapshot);
      if (current.startsOn <= previous.startsOn) throw new Error("Periode pembanding harus lebih awal.");
      setComparison(compareAccountingReports(current, previous));
      const unitName = current.unitId ? units.find(u => u.id === current.unitId)?.name || current.unitId : "Semua unit";
      const fundName = current.fundId ? funds.find(f => f.id === current.fundId)?.name || current.fundId : "Semua dana";
      setComparisonScope({ current: current.startsOn, previous: previous.startsOn, unit: unitName, fund: fundName,
        fundNames: Object.fromEntries(funds.map(f => [f.id, f.name])) });
      const scope = unitName + " · " + fundName;
      const project = current as NonprofitComparisonSnapshot & { profile?: string };
      const prior = previous as NonprofitComparisonSnapshot & { profile?: string };
      const presentation: ComparisonPresentation = { entity: entityName, unit: unitName, fund: fundName,
        current: project, previous: prior, letterhead };
      setComparisonPresentation(presentation);
      if (project.profile === "sak_emkm" && prior.profile === "sak_emkm") {
        setNonprofitComparison(withAccountingComparisonPresentation(emkmComparativeTable(project, prior, runs[0].notes || "", runs[1].notes || "", scope), presentation));
      } else if (project.profile === "sak_ep" && prior.profile === "sak_ep") {
        setNonprofitComparison(withAccountingComparisonPresentation(privateEntityComparativeTable(project, prior, runs[0].notes || "", runs[1].notes || "", scope), presentation));
      } else if (project.profile === "pesantren_2024" && prior.profile === "pesantren_2024") {
        setNonprofitComparison(withAccountingComparisonPresentation(nonprofitComparativeTable(project, prior, runs[0].notes || "", runs[1].notes || "", scope), presentation));
        setCategoryPair({ current: project, previous: prior, scope });
      }
    } catch (e) { if (sequence === comparisonSequence.current) setError(accountingUserMessage(e)); }
    finally { if (sequence === comparisonSequence.current) setComparing(false); }
  }
  async function loadCash(offset: number) {
    setError("");
    try {
      const r = await request("ledger?" + new URLSearchParams({ entity, account: cashAccount, period, offset: String(offset) }));
      setCashRows(r.rows || []); setCashOffset(offset);
    } catch (e) { setError(accountingUserMessage(e)); }
  }
  const changeMap = (i: number, value: Row) => setMaps((old) => old.map((m, n) => n === i ? { ...m, ...value } : m));
  const selectedPeriod = periods.find((p) => p.id === period);
  const templates = data.templates || [];
  const approvedTemplates = templates.filter((t: Row) => t.status === "approved");
  const reportStatus = accountingReportReadiness(result);
  const reportContractValid = reportStatus !== "unknown";
  const reportOutputReady = accountingReportPreviewUsable(result, {
    archived,
    scopeMatches: resultScope === scopeKey,
    stale: previewStale,
    refreshing: refreshingPreview,
  });
  const cashAccounts = accounts.filter((a) => (data.mappings || []).some((m: Row) =>
    m.template_id === template && m.account_id === a.id && m.is_cash));
  const prepareReport: PrepareAccountingReport = (table, fullReport = false) => {
    if (!reportOutputReady)
      throw new Error("Status kesiapan laporan belum dapat dipastikan. Perbarui laporan sebelum mencetak atau mengekspor.");
    const unitName = result.unitId ? units.find(u => u.id === result.unitId)?.name || result.unitId : "Semua unit";
    const fundName = result.fundId ? funds.find(f => f.id === result.fundId)?.name || result.fundId : "Semua dana";
    return withAccountingReportPresentation(table, result, { letterhead, fullReport, scope: {
      entity: entityName, startsOn: result.startsOn, endsOn: result.endsOn, unit: unitName, fund: fundName,
      templateVersion: result.templateVersion, status: archived ? archiveStatus : "Pratinjau",
    } });
  };
  function exportTable(): ExportTable | null {
    if (!canExport || !reportOutputReady || !result) return null;
    const unitName = result.unitId ? units.find(u => u.id === result.unitId)?.name || result.unitId : "Semua unit";
    const fundName = result.fundId ? funds.find(f => f.id === result.fundId)?.name || result.fundId : "Semua dana";
    if (result.profile === "sak_emkm" || result.profile === "sak_ep") {
      const scope = (result.unitId ? units.find(u => u.id === result.unitId)?.name || result.unitId : "Semua unit")
        + " · " + (result.fundId ? funds.find(f => f.id === result.fundId)?.name || result.fundId : "Semua dana");
      const snapshot = result as NonprofitSnapshot & { profile?: string };
      const table = result.profile === "sak_ep" ? privateEntityReport(snapshot, archived ? archivedNotes : notes, scope)
        : emkmReportTable(snapshot, archived ? archivedNotes : notes, scope);
      return prepareReport(table, true);
    }
    const cell = (value: unknown, numeric = false) => ({ text: String(value ?? ""), numeric });
    return prepareReport({
      title: "Laporan keuangan",
      subtitle: String(result.startsOn || "") + " – " + String(result.endsOn || "") +
        " · Versi templat " + String(result.templateVersion || "") + " · " + unitName + " · " + fundName,
      summary: [
        "Aset " + money(result.assets) + " · Liabilitas " + money(result.liabilities) + " · Aset neto " + money(result.netAssetsIncludingResult),
        "Penghasilan " + money(result.periodIncome) + " · Beban " + money(result.periodExpense),
        "Kas awal " + money(result.openingCash) + " · Arus kas terklasifikasi " + money(result.classifiedCashFlow) + " · Kas akhir " + money(result.closingCash),
      ],
      notes: archived ? archivedNotes : undefined,
      headers: ["Kode", "Akun", "Kelompok", "Dana", "Awal", "Mutasi", "Akhir"],
      rows: (result.rows || []).map((r: Row) => [cell(r.code), cell(r.label), cell(reportSectionLabels[r.section] || r.section),
        cell(r.fundId ? funds.find(f => f.id === r.fundId)?.name || r.fundId : "Tanpa dana"),
        cell(r.opening, true), cell(r.movement, true), cell(r.closing, true)]),
      sections: [...financialStatementSections(result.rows || []), cashFlowSection(result.cashFlows || [])],
    }, true);
  }
  async function exportPdf() {
    const table = exportTable();
    if (!table) return;
    try { await downloadAccountingPdf(table); } catch { setError("Laporan PDF belum dapat diunduh."); }
  }
  function exportCsv() {
    const table = exportTable();
    if (!table) return;
    const blob = new Blob([accountingReportCsv(table)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob); const link = document.createElement("a");
    link.href = url; link.download = "laporan-keuangan.csv"; link.click(); URL.revokeObjectURL(url);
  }
  return <div className="space-y-4">
    <div className={panel}>
      <h3 className="font-semibold">Laporan keuangan</h3>
      <p className="text-sm text-slate-500">Pilih templat yang telah disetujui dan periode dari bagian atas. Laporan tersimpan menggunakan jurnal terposting pada periode tertutup.</p>
      {entity && period && <FoundationReportingAdvisory key={entity + ":" + period} />}
      {error && <p role="alert">{error}</p>}{notice && <p role="status">{notice}</p>}
      {(!period || (dataLoaded && !approvedTemplates.length)) && <div role="status" className="rounded-lg border border-amber-500/40 p-3 text-sm text-amber-800 dark:text-amber-300">
        <p className="font-semibold">Persiapan laporan</p>
        <ul className="mt-1 list-disc space-y-1 pl-5">
          {!period && <li>Pilih periode pada bagian Akuntansi. Jika belum tersedia, buat periode melalui Pengaturan → Periode Fiskal.</li>}
          {dataLoaded && !approvedTemplates.length && <li>Belum ada templat disetujui. Siapkan pemetaan akun pada panel Pemetaan templat laporan di bagian Laporan Keuangan, lalu minta pengguna berwenang menyetujuinya.</li>}
        </ul>
      </div>}
      <div className="flex flex-wrap gap-2">
        <Select value={template} onChange={setTemplate} items={approvedTemplates
          .map((t: Row) => ({ id: t.id, name: t.name + " · Versi " + t.version }))} placeholder="Templat disetujui" />
        <Select value={unit} onChange={setUnit} items={units.filter((u) => u.entityId === entity)} placeholder="Semua unit" />
        <Select value={fund} onChange={setFund} items={funds} placeholder="Semua dana" />
        <button className={button} disabled={!entity || !template || !period || refreshingPreview} onClick={preview}>Tampilkan laporan</button>
      </div>
      {entity && template && period && !archived && <p className="text-xs text-slate-500">Laporan dimuat otomatis saat templat, periode, unit, atau dana berubah.</p>}
      {refreshingPreview && !result && <ERPLoadingSkeleton variant="panel" label="Memuat laporan keuangan…" />}
      {entity && template && period && cashAccounts.length > 0 && <CashBook
        key={[entity, template, period, unit, fund].join(":")} entity={entity} template={template} period={period}
        unit={unit} fund={fund} accounts={cashAccounts} />}
      {result && (archived || resultScope === scopeKey) && <>
        {!archived && <div className="flex flex-wrap items-center gap-3 text-sm">
          <span role="status">{lastRead ? "Terakhir dibaca " + lastRead.toLocaleTimeString("id-ID") : ""} · Pembaruan otomatis sekitar 30–36 detik saat koneksi normal</span>
          <button className={field} disabled={refreshingPreview} onClick={() => void refreshPreview()}>
            {refreshingPreview ? "Memuat laporan…" : "Perbarui laporan"}
          </button>
        </div>}
        {!archived && previewStale && <p role="alert" className="rounded-lg border border-amber-500/50 p-3 text-sm text-amber-800 dark:text-amber-300">Pembaruan gagal. Angka yang terlihat berasal dari pembacaan terakhir. Perbarui laporan sebelum mencetak, mengunduh, atau menyimpan.</p>}
        {!reportContractValid && <ERPNotice tone="warning" title="Status kesiapan laporan belum dapat dipastikan">
          {archived
            ? "Riwayat laporan tersimpan ini tidak lengkap atau belum dapat diperiksa. Pilih laporan lain; cetak dan ekspor tidak tersedia untuk data ini."
            : "Respons laporan belum memiliki struktur baris atau metadata yang valid. Perbarui laporan; cetak, ekspor, dan penyimpanan tidak tersedia sampai datanya dapat diperiksa."}
        </ERPNotice>}
        <fieldset disabled={!reportOutputReady} className="min-w-0 space-y-4 border-0 p-0">
        {reportContractValid && <>
        {!archived && !previewStale && !refreshingPreview && resultScope === scopeKey && reportStatus === "no-posted-journals" && <ERPNotice tone="info" title="Belum ada jurnal pada laporan ini">
          Posting jurnal pada bagian Jurnal, lalu perbarui laporan untuk melihat hasilnya.
          {onOpenJournals && <div className="mt-3"><button type="button" className={button} onClick={onOpenJournals}>Buka bagian Jurnal</button></div>}
        </ERPNotice>}
        {!archived && Number(result.unmapped) > 0 && <ReportMappingDiagnostics
          key={[entity, period, template, unit, fund, result.unmapped].join(":")}
          scope={{ entity, period, template, unit, fund }} funds={funds} />}
        <FinancialReportVisuals key={[entity, period, template, unit, fund, archived ? "archive" : "live"].join(":")}
          report={result} formatAmount={money} onAccount={archived ? undefined : entry => {
            if (entry.account) setSourceRow({ account: entry.account, fund: entry.fund || "", label: entry.label });
          }} />
        {result.profile === "sak_emkm" || result.profile === "sak_ep" ? <EmkmExports prepare={prepareReport} canExport={canExport && reportOutputReady} snapshot={result as NonprofitSnapshot} notes={archived ? archivedNotes : notes}
          onNotes={setNotes} archived={archived} scope={(result.unitId ? units.find(u => u.id === result.unitId)?.name || result.unitId : "Semua unit")
            + " · " + (result.fundId ? funds.find(f => f.id === result.fundId)?.name || result.fundId : "Semua dana")} />
        : <NonprofitExports prepare={prepareReport} canExport={canExport && reportOutputReady} entity={entity} snapshot={result as NonprofitSnapshot} notes={archived ? archivedNotes : notes}
          onNotes={setNotes} archived={archived} scope={
            (result.unitId ? units.find(u => u.id === result.unitId)?.name || result.unitId : "Semua unit") + " · " +
            (result.fundId ? funds.find(f => f.id === result.fundId)?.name || result.fundId : "Semua dana")} />}
        <AccountingFundPeriodReport source={{ rows: result.rows || [], periodIncome: result.periodIncome, periodExpense: result.periodExpense, unmapped: result.unmapped, startsOn: result.startsOn, endsOn: result.endsOn }} fundNames={Object.fromEntries(funds.map(f => [f.id, f.name]))}
          scope={result.unitId ? units.find(u => u.id === result.unitId)?.name || result.unitId : "Semua unit"}
          canExport={canExport && reportOutputReady} />
        <p className="font-semibold">{archived ? "Laporan tersimpan" : "Pratinjau"} · {result.startsOn} – {result.endsOn}</p>
        <p>Aset {money(result.assets)} · Liabilitas {money(result.liabilities)} · {result.profile === "sak_emkm" || result.profile === "sak_ep" ? "Ekuitas" : "Aset neto"} {money(result.netAssetsIncludingResult)}</p>
        <p>Penghasilan {money(result.periodIncome)} · Beban {money(result.periodExpense)}</p>
        <p>Kas awal {money(result.openingCash)} · Arus kas terklasifikasi {money(result.classifiedCashFlow)} · Kas akhir {money(result.closingCash)}</p>
        {(result.profile === "sak_emkm" || result.profile === "sak_ep" ? [] : [...financialStatementSections(result.rows || []), cashFlowSection(result.cashFlows || [])]).map(section =>
          <div key={section.title} className="overflow-x-auto"><table className="w-full text-left text-sm">
            <caption className="text-left font-semibold">{section.title}</caption>
            <thead><tr>{section.headers.map(h => <th key={h} className="p-2">{h}</th>)}</tr></thead>
            <tbody>{section.rows.map((row, n) => <tr key={n} className="border-t border-slate-300 dark:border-slate-700">
              {row.map((c, i) => <td key={i} className="p-2">{c.numeric ? money(c.text) : c.text}</td>)}
            </tr>)}</tbody></table></div>)}
        <p role="status">{result.balanced && result.cashReconciled && !result.unmapped && !result.untaggedCash && !result.invalidInternal
        ? "Pencocokan seimbang." : "Periksa pemetaan akun dan klasifikasi arus kas sebelum menyimpan."}
          {" "}Akun belum dipetakan {result.unmapped} · Baris kas belum diklasifikasi {result.untaggedCash} · Perpindahan internal tidak seimbang {result.invalidInternal}</p>
        <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr>
          {["Akun", "Kelompok", "Awal", "Mutasi", "Akhir", ...(!archived ? ["Sumber"] : [])].map((h) => <th key={h} className="p-2">{h}</th>)}
        </tr></thead><tbody>{(result.rows || []).map((r: Row) => <tr key={r.accountId + ":" + r.fundId} className="border-t border-slate-300 dark:border-slate-700">
          <td className="p-2">{r.code} · {r.label}<span className="block text-xs text-slate-500">{r.fundId ? (funds.find(f => f.id === r.fundId)?.name || "Dana terpilih") : "Tanpa dana"}</span></td><td>{reportSectionLabels[r.section] || r.section}</td>
          <td>{money(r.opening)}</td><td>{money(r.movement)}</td><td>{money(r.closing)}</td>
          {!archived && <td className="p-2"><button className={field} onClick={() => setSourceRow({ account: r.accountId, fund: r.fundId || "", label: r.code + " · " + r.label })}>Lihat jurnal</button></td>}
        </tr>)}</tbody></table></div>
        {!archived && sourceRow && <div ref={sourceLedgerRef} tabIndex={-1}><ReportSourceLedger key={[entity, period, unit, sourceRow.account, sourceRow.fund].join(":")} entity={entity} period={period} unit={unit} account={sourceRow.account} fund={sourceRow.fund} label={sourceRow.label} onClose={() => setSourceRow(null)} /></div>}
        {canExport && <div className="flex flex-wrap gap-2">
          <button className={field} onClick={() => {
            const table = exportTable(); if (!table) return;
            try { printReport(table); } catch { setError("Laporan belum dapat dicetak."); }
          }} disabled={!reportOutputReady}>Cetak laporan</button>
          <button className={field} onClick={exportCsv} disabled={!reportOutputReady}>Ekspor CSV</button>
          <button className={field} onClick={() => {
            const table = exportTable(); if (!table) return;
            try { downloadAccountingWorkbook(table); } catch { setError("Laporan Excel belum dapat diunduh."); }
          }} disabled={!reportOutputReady}>Ekspor Excel</button>
          <button className={field} onClick={exportPdf} disabled={!reportOutputReady}>Ekspor PDF</button>
        </div>}
        {!archived && selectedPeriod?.status === "closed" && can("erp.action.create-journal") && <div className="flex flex-wrap gap-2">
          <textarea className={field} placeholder="Catatan atas laporan keuangan" value={notes} onChange={(e) => setNotes(e.target.value)} />
          <button className={button} disabled={busy || notes.trim().length < 3 || !result.balanced || !result.cashReconciled
            || !!result.unmapped || !!result.untaggedCash || !!result.invalidInternal}
            onClick={() => mutate({ action: "save_report", templateId: template, periodId: period, unitId: unit, fundId: fund, notes })}>Simpan laporan</button>
        </div>}
        </>}
        </fieldset>
      </>}
      <div className={panel}>
        <h3 className="font-semibold">Perbandingan laporan</h3>
        <p className="text-sm text-slate-500">Bandingkan dua laporan yang telah disetujui dengan templat, unit, dan dana yang sama.</p>
        <fieldset disabled={comparing} className="flex flex-wrap gap-2">
          <Select value={comparisonCurrent} onChange={(v) => { clearComparison(); setComparisonCurrent(v); setComparisonPrevious(""); }}
            items={(data.runs || []).filter((r: Row) => r.approved_at).map((r: Row) => ({ id: r.id,
              name: (periods.find((p) => p.id === r.period_id)?.name || r.period_id) + " · " + r.created_at }))} placeholder="Laporan utama" />
          <Select value={comparisonPrevious} onChange={(v) => { clearComparison(); setComparisonPrevious(v); }}
            items={(data.runs || []).filter((r: Row) => {
              const current = (data.runs || []).find((x: Row) => x.id === comparisonCurrent);
              return current && r.approved_at && r.period_id !== current.period_id && r.template_id === current.template_id &&
                r.unit_id === current.unit_id && r.fund_id === current.fund_id;
            }).map((r: Row) => ({ id: r.id, name: (periods.find((p) => p.id === r.period_id)?.name || r.period_id) + " · " + r.created_at }))}
            placeholder="Laporan pembanding" />
          <button className={button} disabled={!comparisonCurrent || !comparisonPrevious || comparing} onClick={compareRuns}>Bandingkan</button>
        </fieldset>
        {comparison && <><FinancialComparisonVisual visual={accountingComparisonVisual(comparison, comparisonScope?.fundNames)} />
        <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr>
          {["Akun", "Mutasi utama", "Mutasi pembanding", "Saldo utama", "Saldo pembanding", "Selisih saldo"].map((h) => <th key={h} className="p-2">{h}</th>)}
        </tr></thead><tbody>{comparison.map((r) => <tr key={r.accountId + ":" + r.fundId} className="border-t border-slate-300 dark:border-slate-700">
          <td className="p-2">{r.code} · {r.label}</td><td>{money(r.currentMovement)}</td><td>{money(r.previousMovement)}</td>
          <td>{money(r.currentClosing)}</td><td>{money(r.previousClosing)}</td><td>{money(r.closingDifference)}</td>
        </tr>)}</tbody></table></div>
        {canExport && comparisonScope && comparisonPresentation && <div className="flex flex-wrap gap-2">
          <button className={field} onClick={() => {
            try { downloadAccountingWorkbook(withAccountingComparisonPresentation(comparativeReportTable(comparison, comparisonScope), comparisonPresentation), "perbandingan-laporan.xlsx"); }
            catch { setError("Perbandingan Excel belum dapat diunduh."); }
          }}>Ekspor perbandingan Excel</button>
          <button className={field} onClick={async () => {
            try { await downloadAccountingPdf(withAccountingComparisonPresentation(comparativeReportTable(comparison, comparisonScope), comparisonPresentation), "perbandingan-laporan.pdf"); }
            catch { setError("Perbandingan PDF belum dapat diunduh."); }
          }}>Ekspor perbandingan PDF</button>
          <button className={field} onClick={() => {
            try { printReport(withAccountingComparisonPresentation(comparativeReportTable(comparison, comparisonScope), comparisonPresentation)); }
            catch { setError("Perbandingan belum dapat dicetak."); }
          }}>Cetak perbandingan</button>
        </div>}</>}
        {categoryPair && comparisonPresentation && <NonprofitCategoryComparison presentation={comparisonPresentation} canExport={canExport} key={entity + ":" + comparisonCurrent + ":" + comparisonPrevious} entity={entity} {...categoryPair} />}
        {canExport && nonprofitComparison && <div className="flex flex-wrap gap-2">
          <button className={field} onClick={() => {
            try { downloadAccountingWorkbook(nonprofitComparison, "laporan-komparatif.xlsx"); }
            catch { setError("Laporan komparatif Excel belum dapat diunduh."); }
          }}>Unduh paket komparatif Excel</button>
          <button className={field} onClick={async () => {
            try { await downloadAccountingPdf(nonprofitComparison, "laporan-komparatif.pdf"); }
            catch { setError("Laporan komparatif PDF belum dapat diunduh."); }
          }}>Unduh paket komparatif PDF</button>
        </div>}
      </div>
      {(data.runs || []).map((r: Row) => <div key={r.id} className="flex flex-wrap items-center gap-2 text-sm">
        <span>{r.created_at} · {r.approved_by ? "Disetujui" : "Menunggu persetujuan"}</span>
        <button className={field} onClick={() => openRun(r.id)}>Lihat laporan</button>
        {!r.approved_by && r.created_by !== user?.uid && can("erp.action.post-journal") &&
          <button className={button} disabled={busy} onClick={() => mutate({ action: "approve_report", id: r.id })}>Setujui laporan</button>}
      </div>)}
    </div>
    {can("erp.action.manage-accounting") && <div className={panel}>
      <h3 className="font-semibold">Pemetaan templat laporan</h3>
      <p className="text-sm text-slate-500">Tetapkan kelompok akun dan akun kas. Templat baru memerlukan persetujuan pengguna lain.</p>
      <input className={field} placeholder="Nama templat" value={name} onChange={(e) => setName(e.target.value)} />
      <label className="grid gap-1 text-sm">Profil penyajian
        <select className={field} value={profile} onChange={e => {
          setProfile(e.target.value as typeof profile); setMaps([{ accountId: "", section: "", label: "", isCash: false }]);
        }}>
          <option value="pesantren_2024">Pedoman Pesantren · nonlaba</option>
          <option value="sak_emkm">SAK EMKM · jika memenuhi syarat</option>
          <option value="sak_ep">SAK Entitas Privat · jika memenuhi syarat</option>
        </select>
      </label>
      {maps.map((m, i) => {
        const account = accounts.find((a) => a.id === m.accountId);
        return <div key={i} className="flex flex-wrap items-center gap-2">
          <Select value={m.accountId} onChange={(v) => changeMap(i, { accountId: v, section: "", isCash: false,
            label: accounts.find((a) => a.id === v)?.name || "" })} items={accounts} placeholder="Akun" />
          <Select value={m.section} onChange={(v) => changeMap(i, { section: v })} items={(profile === "sak_emkm" ? emkmSections : profile === "sak_ep" ? privateSections : reportSections)[account?.kind] || []} placeholder="Kelompok laporan" />
          <input className={field} value={m.label} onChange={(e) => changeMap(i, { label: e.target.value })} placeholder="Nama laporan" />
          {account?.kind === "asset" && <label><input type="checkbox" checked={m.isCash} onChange={(e) => changeMap(i, { isCash: e.target.checked })} /> Akun kas</label>}
          {maps.length > 1 && <button className={field} onClick={() => setMaps((old) => old.filter((_, n) => n !== i))}>Hapus</button>}
        </div>;
      })}
      <button className={field} onClick={() => setMaps((old) => [...old, { accountId: "", section: "", label: "", isCash: false }])}>Tambah pemetaan</button>{" "}
      <button className={button} disabled={busy || !entity || !name || maps.some((m) => !m.accountId || !m.section || !m.label)}
        onClick={() => mutate({ action: "create_template", name, profile, mappings: maps })}>Simpan rancangan templat</button>
    </div>}
    {(templates || []).filter((t: Row) => t.status === "draft").map((t: Row) => <div key={t.id} className={panel}>
      <p>{t.name} · Versi {t.version} · Rancangan</p>
      {t.created_by !== user?.uid && can("erp.action.post-journal") &&
        <button className={button} disabled={busy} onClick={() => mutate({ action: "approve_template", id: t.id })}>Setujui templat</button>}
    </div>)}
    {can("erp.action.post-journal") && <div className={panel}>
      <h3 className="font-semibold">Klasifikasi arus kas</h3>
      <Select value={cashAccount} onChange={setCashAccount} items={cashAccounts} placeholder="Akun kas pada templat" />{" "}
      <button className={button} disabled={!cashAccount || !period || selectedPeriod?.status !== "open"} onClick={() => loadCash(0)}>Tampilkan baris</button>
      {cashRows.map((l) => {
        const key = l.journal_id + ":" + l.line_no, tag = tags[key] || {};
        return <div key={key} className="flex flex-wrap items-center gap-2 text-sm">
          <span>{l.journal_date} · {l.number} · Debit {money(l.debit)} · Kredit {money(l.credit)}</span>
          <Select value={tag.category || ""} onChange={(v) => setTags((old) => ({ ...old, [key]: { ...tag, category: v } }))}
            items={cashCategories} placeholder="Jenis arus" />
          <input className={field} placeholder="Alasan" value={tag.reason || ""} onChange={(e) => setTags((old) => ({ ...old, [key]: { ...tag, reason: e.target.value } }))} />
          <button className={button} disabled={busy || !tag.category || (tag.reason || "").trim().length < 3}
            onClick={() => mutate({ action: "tag_cashflow", journalId: l.journal_id, lineNo: l.line_no, ...tag })}>Simpan klasifikasi</button>
        </div>;
      })}
      {cashOffset > 0 && <button className={field} onClick={() => loadCash(Math.max(0, cashOffset - 100))}>Sebelumnya</button>}
      {cashRows.length === 100 && <button className={field} onClick={() => loadCash(cashOffset + 100)}>Berikutnya</button>}
    </div>}
  </div>;
}
