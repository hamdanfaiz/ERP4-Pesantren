import React, { useCallback, useEffect, useState } from "react";
import { getAccessToken } from "../authSession";
import { useAuth } from "../contexts/AuthContext";
import { isRolePermissionAllowed, type UserRole } from "../rbac";
import { pendingMutationIds } from "../utils/pendingMutationId";
import { ERPTabs } from "./ERPDesignSystem";
import { compareAccountingReports, type ReportSnapshot } from "../utils/accountingReportComparison";
import { cashFlowSection, comparativeReportTable, financialStatementSections, downloadAccountingPdf, downloadAccountingWorkbook, type ExportTable } from "../utils/accountingReportExport";

type Row = Record<string, any>;
type Snapshot = { entities: Row[]; units: Row[]; accounts: Row[]; funds: Row[]; periods: Row[]; journals: Row[]; trialBalance: Row[] };
const empty: Snapshot = { entities: [], units: [], accounts: [], funds: [], periods: [], journals: [], trialBalance: [] };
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
async function request(path: string, body?: unknown): Promise<Row> {
  const token = await getAccessToken();
  if (!token) throw new Error("Sesi berakhir. Silakan masuk kembali.");
  const res = await fetch("/api/erp/accounting/" + path, {
    method: body ? "POST" : "GET", headers: { Authorization: "Bearer " + token, ...(body ? { "Content-Type": "application/json" } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const result = await res.json();
  if (!res.ok) throw new Error(result.error || "Data akuntansi belum dapat diproses.");
  return result;
}
function Select({ value, onChange, items, placeholder }: {
  value: string; onChange: (value: string) => void; items: Row[]; placeholder: string;
}) {
  return <select className={field} value={value} onChange={(e) => onChange(e.target.value)}>
    <option value="">{placeholder}</option>{items.map((x) => <option key={x.id} value={x.id}>{x.code ? x.code + " · " : ""}{x.name}</option>)}
  </select>;
}
export function AccountingWorkspace() {
  const { role, user } = useAuth();
  const can = (id: string) => Boolean(role && isRolePermissionAllowed(role as UserRole, id, user?.modulePermissions));
  const amounts = can("erp.field.accounting-amounts");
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
  const [offset, setOffset] = useState(0);
  const [selectedJournal, setSelectedJournal] = useState("");
  const set = (key: string, value: string) => setForm((old) => ({ ...old, [key]: value }));
  const reload = useCallback(async () => {
    const params = new URLSearchParams();
    if (entity) params.set("entity", entity);
    if (period) params.set("period", period);
    const result = await request("snapshot?" + params);
    setData(result as Snapshot);
    if (!entity && result.entities?.length) setEntity(result.entities[0].id);
  }, [entity, period]);
  useEffect(() => {
    let active = true;
    setError("");
    reload().catch((e) => { if (active) setError(e.message); });
    return () => { active = false; };
  }, [reload, user?.uid, user?.tenantId]);
  useEffect(() => { setDetail([]); setSelectedJournal(""); setLedger([]); setOffset(0); }, [entity, period]);
  async function mutate(payload: Row) {
    setBusy(true); setError(""); setNotice("");
    try {
      const lease = await pendingMutationIds.acquire("erp:accounting:" + payload.action,
        { tenantId: user?.tenantId, actorId: user?.uid, payload });
      const result = await request("mutations", { requestId: lease.requestId, payload: { ...payload, ...(payload.action === "create_entity" ? {} : { entityId: entity }) } });
      lease.clear();
      setNotice("Perubahan berhasil disimpan."); setForm({}); setDetail([]); setSelectedJournal("");
      if (payload.action === "create_entity") { setEntity(result.id); setPeriod(""); }
      if (payload.action === "create_journal") setLines([{ accountId: "", debit: "", credit: "" }, { accountId: "", debit: "", credit: "" }]);
      await reload();
    } catch (e) { setError(e instanceof Error ? e.message : "Perubahan belum dapat disimpan."); }
    finally { setBusy(false); }
  }
  async function journal(id: string) {
    setError(""); setSelectedJournal(id); setDetail([]);
    try { const result = await request("journal?" + new URLSearchParams({ entity, id })); setDetail(result.lines || []); }
    catch (e) { setError((e as Error).message); }
  }
  async function loadLedger(start: number) {
    setError("");
    try {
      const params = new URLSearchParams({ entity, account: ledgerAccount, offset: String(start) });
      if (period) params.set("period", period);
      const result = await request("ledger?" + params); setLedger(result.rows || []); setOffset(start);
    } catch (e) { setError((e as Error).message); }
  }
  const input = (key: string, label: string, type = "text") => <label className="grid gap-1 text-sm">{label}
    <input className={field} type={type} value={form[key] || ""} onChange={(e) => set(key, e.target.value)} /></label>;
  const submit = (action: string, extra: Row = {}) => <button className={button} disabled={busy || (action !== "create_entity" && !entity)}
    onClick={() => mutate({ action, ...form, ...extra })}>Simpan</button>;
  const updateLine = (i: number, key: string, value: string) => setLines((old) => old.map((l, n) => n === i ? { ...l, [key]: value } : l));
  const postingAccounts = data.accounts.filter((a) => a.active && a.posting_allowed);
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
        <button className={field} onClick={() => reload().catch((e) => setError(e.message))}>Muat ulang</button>
      </div>
    </div>
    <ERPTabs ariaLabel="Bagian Akuntansi" value={tab} onChange={(v) => { setTab(v); setForm({}); setNotice(""); setError(""); }}
      tabs={[{ id: "masters", label: "Bagan Akun & Periode" }, { id: "journals", label: "Jurnal" },
        ...(amounts ? [{ id: "balance", label: "Neraca Saldo" }, { id: "ledger", label: "Buku Besar" }, { id: "reports", label: "Laporan Keuangan" }, { id: "bank", label: "Pencocokan Bank" }] : []),
        ...(amounts ? [{ id: "payables", label: "Utang Pemasok" }] : []),
        ...(amounts ? [{ id: "funds", label: "Penggunaan Dana" }] : []),
        ...(assetAccess ? [{ id: "assets", label: "Aset Tetap" }] : []),
        ...(budgetAccess ? [{ id: "budget", label: "RKAT vs Buku Besar" }] : []),
        ...(expenseAccess ? [{ id: "expenses", label: "Jurnal Pengeluaran" }] : []),
        ...(inventoryAccess ? [{ id: "inventory", label: "Persediaan Sarana" }] : []),
        ...(cooperativeAccess ? [{ id: "cooperative", label: "Jurnal Koperasi" }] : []),
        ...(sppAccess ? [{ id: "spp", label: "Pratinjau SPP" }] : []),
        ...(donationAccess ? [{ id: "donations", label: "Jurnal Donasi" }] : [])]} />
    {error && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-rose-800">{error}</p>}
    {notice && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-emerald-800">{notice}</p>}
    {tab === "masters" && <div className="space-y-4">
      {manage && <div className={panel}><h3 className="font-semibold">Badan hukum</h3><div className="flex flex-wrap gap-3">
        {input("code", "Kode")}{input("name", "Nama")}{submit("create_entity")}</div></div>}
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
      <div className={panel}><h3 className="font-semibold">Periode fiskal</h3>
        {data.periods.map((p) => <div key={p.id} className="flex flex-wrap items-center gap-2 text-sm">
          <span>{p.name} · {p.starts_on} – {p.ends_on} · {p.status === "open" ? "Terbuka" : "Ditutup"}</span>
          {((p.status === "open" && can("erp.action.close-period")) || (p.status === "closed" && can("erp.action.reopen-period"))) &&
            <><input className={field} placeholder="Alasan perubahan" value={form["reason-" + p.id] || ""} onChange={(e) => set("reason-" + p.id, e.target.value)} />
            <button className={field} disabled={busy || !form["reason-" + p.id]} onClick={() => mutate({ action: p.status === "open" ? "close_period" : "reopen_period", id: p.id, reason: form["reason-" + p.id] })}>{p.status === "open" ? "Tutup" : "Buka kembali"}</button></>}
        </div>)}
        {manage && entity && <div className="flex flex-wrap items-end gap-3">{input("name", "Nama periode")}{input("startsOn", "Mulai", "date")}{input("endsOn", "Akhir", "date")}{submit("create_period")}</div>}
      </div>
      <div className={panel}><h3 className="font-semibold">Dana</h3>
        {data.funds.map((f) => <p key={f.id}>{f.code} · {f.name} · {f.restriction}</p>)}
        {manage && entity && <div className="flex flex-wrap items-end gap-3">{input("code", "Kode dana")}{input("name", "Nama dana")}
          <label className="grid gap-1">Pembatasan<Select value={form.restriction || ""} onChange={(v) => set("restriction", v)}
            items={[{ id: "unrestricted", name: "Tanpa pembatasan" }, { id: "external", name: "Pembatasan eksternal" }, { id: "unclassified", name: "Belum ditetapkan" }]} placeholder="Pilih pembatasan" /></label>
          {input("terms", "Ketentuan dana")}{submit("create_fund")}</div>}
      </div>
      {manage && entity && <div className={panel}><h3 className="font-semibold">Hubungkan unit organisasi</h3>
        <Select value={form.unitId || ""} onChange={(v) => set("unitId", v)} items={data.units.filter((u) => !u.entityId)} placeholder="Pilih unit" /> {submit("link_unit")}</div>}
    </div>}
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
          {["debit", "credit"].map((k) => <input key={k} className={field + " w-32"} inputMode="numeric" placeholder={k === "debit" ? "Debit" : "Kredit"} value={l[k] || ""} onChange={(e) => updateLine(i, k, e.target.value)} />)}
          {lines.length > 2 && <button className={field} onClick={() => setLines((old) => old.filter((_, n) => n !== i))}>Hapus</button>}
        </div>)}
        <p>Debit {money(balance[0].toString())} · Kredit {money(balance[1].toString())}</p>
        <button className={field} disabled={lines.length >= 100} onClick={() => setLines((old) => [...old, { accountId: "", debit: "", credit: "" }])}>Tambah baris</button>{" "}
        {submit("create_journal", { kind: form.kind || "general", lines: lines.map((l) => ({ ...l, debit: l.debit || "0", credit: l.credit || "0" })) })}
      </div>}
      <div className={panel}><h3 className="font-semibold">Daftar jurnal · maksimal 200 terbaru</h3>
        {data.journals.map((j) => <div key={j.id} className="flex flex-wrap items-center gap-2 text-sm">
          <span>{j.number} · {j.journal_date} · {j.description} · {j.status === "posted" ? "Terposting" : "Rancangan"}</span>
          {amounts && <button className={field} onClick={() => journal(j.id)}>Rincian</button>}
          {j.status === "draft" && post && j.created_by !== user?.uid && <button className={button} disabled={busy} onClick={() => mutate({ action: "post_journal", id: j.id })}>Setujui & posting</button>}
          {j.status === "draft" && create && j.created_by === user?.uid && <button className={field} disabled={busy} onClick={() => { if (window.confirm("Batalkan rancangan ini?")) mutate({ action: "discard_journal", id: j.id }); }}>Batalkan</button>}
          {j.status === "posted" && j.kind !== "reversal" && create && <button className={field} onClick={() => { set("reverseId", j.id); setNotice("Isi tanggal dan uraian pembalik pada formulir di bawah."); }}>Buat pembalik</button>}
        </div>)}
        {form.reverseId && create && <div className="flex flex-wrap items-end gap-2">{input("date", "Tanggal pembalik", "date")}{input("description", "Alasan pembalikan")}
          <button className={button} disabled={busy} onClick={() => mutate({ action: "reverse_journal", id: form.reverseId, date: form.date, description: form.description })}>Simpan pembalik</button>
          <button className={field} onClick={() => setForm({})}>Batal</button></div>}
        {selectedJournal && detail.map((l) => <p key={l.lineNo} className="text-sm">{l.code} · {l.name} · Debit {money(l.debit)} · Kredit {money(l.credit)}</p>)}
      </div>
    </div>}
    {tab === "balance" && amounts && <div className={panel}><h3 className="font-semibold">Neraca saldo</h3>
      {data.trialBalance.map((a) => <p key={a.accountId}>{a.code} · {a.name} · Debit {money(a.debit)} · Kredit {money(a.credit)}</p>)}
      {!data.trialBalance.length && <p>Belum ada jurnal terposting pada periode ini.</p>}</div>}
    {tab === "ledger" && amounts && <div className={panel}><h3 className="font-semibold">Buku besar</h3>
      <Select value={ledgerAccount} onChange={(v) => { setLedgerAccount(v); setLedger([]); setOffset(0); }} items={data.accounts} placeholder="Pilih akun" />{" "}
      <button className={button} disabled={!ledgerAccount} onClick={() => loadLedger(0)}>Tampilkan</button>
      {ledger.map((l) => <p key={l.journal_id + ":" + l.line_no}>{l.journal_date} · {l.number} · {l.description} · Debit {money(l.debit)} · Kredit {money(l.credit)}</p>)}
      {offset > 0 && <button className={field} onClick={() => loadLedger(Math.max(0, offset - 100))}>Sebelumnya</button>}{" "}
      {ledger.length === 100 && <button className={field} onClick={() => loadLedger(offset + 100)}>Berikutnya</button>}
    </div>}
    {tab === "spp" && sppAccess && <div className="space-y-4">
      <SppPreview key={"preview-" + entity} entity={entity} accounts={postingAccounts} />
      <SppPosting key={"posting-" + entity} entity={entity} accounts={postingAccounts} onChanged={reload} />
      <SppReconciliation key={"reconciliation-" + entity} entity={entity} />
    </div>}
    {tab === "reports" && amounts && <FinancialReports key={entity} entity={entity} period={period}
      accounts={postingAccounts} funds={data.funds} periods={data.periods} units={data.units} />}
    {tab === "bank" && amounts && <BankReconciliation key={entity} entity={entity} accounts={postingAccounts} />}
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
  </section>;
}

function InventoryPosting({ entity, accounts, units, funds, onChanged }: {
  entity: string; accounts: Row[]; units: Row[]; funds: Row[]; onChanged: () => Promise<void>;
}) {
  const { role, user } = useAuth();
  const create = Boolean(role && isRolePermissionAllowed(role as UserRole, "erp.action.create-journal", user?.modulePermissions));
  const [sources, setSources] = useState<Row[]>([]);
  const [form, setForm] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const refresh = useCallback(async () => {
    if (entity) setSources((await request("inventory?" + new URLSearchParams({ entity }))).sources || []);
  }, [entity]);
  useEffect(() => { refresh().catch(e => setError(e.message)); }, [refresh]);
  const set = (key: string, value: string) => setForm(old => ({ ...old, [key]: value }));
  const source = sources.find(s => s.id === form.movementId);
  async function save() {
    setBusy(true); setError("");
    try {
      const payload = { action: "create_journal", entityId: entity, ...form };
      const lease = await pendingMutationIds.acquire("erp:accounting:inventory", { tenantId: user?.tenantId, actorId: user?.uid, payload });
      await request("inventory-mutations", { requestId: lease.requestId, payload });
      lease.clear(); setForm({}); await refresh(); await onChanged();
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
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
    </div>
  </div>;
}

function CooperativePosting({ entity, accounts, units, onChanged }: {
  entity: string; accounts: Row[]; units: Row[]; onChanged: () => Promise<void>;
}) {
  const { role, user } = useAuth();
  const can = (id: string) => Boolean(role && isRolePermissionAllowed(role as UserRole, id, user?.modulePermissions));
  const [data, setData] = useState<Row>({ rules: [], sources: [] });
  const [form, setForm] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const refresh = useCallback(async () => {
    if (entity) setData(await request("cooperative?" + new URLSearchParams({ entity })));
  }, [entity]);
  useEffect(() => { refresh().catch(e => setError(e.message)); }, [refresh]);
  const set = (key: string, value: string) => setForm(old => ({ ...old, [key]: value }));
  async function mutate(payload: Row) {
    setBusy(true); setError("");
    try {
      const full = { ...payload, entityId: entity };
      const lease = await pendingMutationIds.acquire("erp:accounting:cooperative:" + payload.action,
        { tenantId: user?.tenantId, actorId: user?.uid, payload: full });
      await request("cooperative-mutations", { requestId: lease.requestId, payload: full });
      lease.clear(); setForm({}); await refresh(); await onChanged();
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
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
            items={data.rules.filter((r: Row) => r.approved_by && r.event === s.event && r.starts_on <= s.date)
              .map((r: Row) => ({ id: r.id, name: r.starts_on + " · " + r.rationale }))} placeholder="Aturan" />
          <button className={button} disabled={busy || !form["rule-" + s.ledgerId]}
            onClick={() => mutate({ action: "create_journal", ledgerId: s.ledgerId, ruleId: form["rule-" + s.ledgerId] })}>Buat jurnal</button>
        </>}
      </div>)}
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
  useEffect(() => { refresh().catch(e => setError(e.message)); }, [refresh]);
  const set = (key: string, value: string) => setForm(old => ({ ...old, [key]: value }));
  async function mutate(payload: Row) {
    setBusy(true); setError("");
    try {
      const full = { ...payload, entityId: entity };
      const lease = await pendingMutationIds.acquire("erp:accounting:expense:" + payload.action,
        { tenantId: user?.tenantId, actorId: user?.uid, payload: full });
      await request("expense-mutations", { requestId: lease.requestId, payload: full });
      lease.clear(); setForm({}); await refresh(); await onChanged();
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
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
  useEffect(() => { refresh().catch(e => setError(e.message)); }, [refresh]);
  const set = (key: string, value: string) => setForm(old => ({ ...old, [key]: value }));
  async function mutate(payload: Row) {
    setBusy(true); setError("");
    try {
      const full = { ...payload, entityId: entity };
      const lease = await pendingMutationIds.acquire("erp:accounting:funds:" + payload.action,
        { tenantId: user?.tenantId, actorId: user?.uid, payload: full });
      await request("fund-mutations", { requestId: lease.requestId, payload: full });
      lease.clear(); setForm({}); await refresh();
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  const input = (key: string, label: string, type = "text") => <label className="grid gap-1 text-sm">{label}
    <input className={field} type={type} value={form[key] || ""} onChange={e => set(key,e.target.value)} /></label>;
  return <div className="space-y-4">
    {error && <p role="alert">{error}</p>}
    <div className={panel}><h3 className="font-semibold">Penggunaan dana</h3>
      <p className="text-sm text-slate-500">Penghasilan dan beban dihitung dari jurnal terposting. Nilai ini tidak menunjukkan saldo kas.</p>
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
  useEffect(() => { refresh().catch(e => setError(e.message)); }, [refresh]);
  const set = (key: string, value: string) => setSelection(old => ({ ...old, [key]: value }));
  async function mutate(payload: Row) {
    setBusy(true); setError("");
    try {
      const full = { ...payload, entityId: entity, planId: plan };
      const lease = await pendingMutationIds.acquire("erp:accounting:budget:" + payload.action,
        { tenantId: user?.tenantId, actorId: user?.uid, payload: full });
      await request("budget-mutations", { requestId: lease.requestId, payload: full });
      lease.clear(); setSelection({}); await refresh();
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  return <div className="space-y-4">
    {error && <p role="alert">{error}</p>}
    <div className={panel}><h3 className="font-semibold">Realisasi RKAT dari buku besar</h3>
      <p className="text-sm text-slate-500">Realisasi dihitung dari beban terposting pada unit dan rentang tanggal RKAT. Satu akun dipetakan ke satu alokasi per rencana.</p>
      <Select value={plan} onChange={v => { setPlan(v); setLines([]); setError(""); }} items={plans} placeholder="Pilih RKAT disetujui" />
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
  useEffect(() => { refresh().catch(e => setError(e.message)); }, [refresh]);
  async function mutate(payload: Row, post = false) {
    setBusy(true); setError(""); setNotice("");
    try {
      const full = { ...payload, entityId: entity };
      const lease = await pendingMutationIds.acquire("erp:accounting:assets:" + payload.action,
        { tenantId: user?.tenantId, actorId: user?.uid, payload: full });
      await request(post ? "mutations" : "fixed-asset-mutations", { requestId: lease.requestId, payload: full });
      lease.clear(); setForm({}); setNotice(post ? "Jurnal berhasil diposting." : "Perubahan berhasil disimpan.");
      await refresh(); await onChanged();
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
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
    <div className={panel}><h3 className="font-semibold">Register aset tetap</h3>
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
  const [form, setForm] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (key: string, value: string) => setForm((old) => ({ ...old, [key]: value }));
  const refresh = useCallback(async () => {
    if (entity && cutoff) setData(await request("payables?" + new URLSearchParams({ entity, cutoff, offset: String(offset) })));
  }, [entity, cutoff, offset]);
  useEffect(() => { refresh().catch((e) => setError(e.message)); }, [refresh]);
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
    } catch (e) { setError((e as Error).message); }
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
      <div className="flex flex-wrap items-end gap-2">
        <Select value={form.supplierId || ""} onChange={(v) => set("supplierId",v)} items={data.suppliers} placeholder="Pemasok" />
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
        <p className="font-semibold">{p.supplier} · {p.reference}</p>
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
  const [cutoff, setCutoff] = useState("");
  const [result, setResult] = useState<Row | null>(null);
  const [offset, setOffset] = useState(0);
  const [error, setError] = useState("");
  async function load(start: number) {
    setError(""); setResult(null);
    try {
      const r = await request("spp-reconciliation?" + new URLSearchParams({ entity, cutoff, offset: String(start) }));
      setResult(r); setOffset(start);
    } catch (e) { setError((e as Error).message); }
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
      .catch((e) => { if (active) setError(e.message); });
    return () => { active = false; };
  }, [entity]);
  async function preview() {
    setError(""); setResult(null);
    try {
      const r = await request("spp-preview?" + new URLSearchParams({ entity, bill, event, amount, debit, credit }));
      setResult(r);
    } catch (e) { setError((e as Error).message); }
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
  const [rules, setRules] = useState<Row[]>([]);
  const [sources, setSources] = useState<Row[]>([]);
  const [advances, setAdvances] = useState<Row[]>([]);
  const [form, setForm] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k: string, v: string) => setForm((old) => ({ ...old, [k]: v }));
  const refresh = useCallback(async () => {
    if (!entity) return;
    const [r, a] = await Promise.all([
      request("spp-rules?" + new URLSearchParams({ entity })),
      request("spp-advances?" + new URLSearchParams({ entity })),
    ]);
    setRules(r.rules || []); setSources(r.sources || []);
    setAdvances(Array.isArray(a) ? a : []);
  }, [entity]);
  useEffect(() => { refresh().catch((e) => setError(e.message)); }, [refresh]);
  async function mutate(payload: Row) {
    setBusy(true); setError(""); setNotice("");
    try {
      const full = { ...payload, entityId: entity };
      const lease = await pendingMutationIds.acquire("erp:accounting:spp:" + payload.action,
        { tenantId: user?.tenantId, actorId: user?.uid, payload: full });
      await request("spp-mutations", { requestId: lease.requestId, payload: full });
      lease.clear(); setForm({}); setNotice("Perubahan berhasil disimpan.");
      await refresh(); await onChanged();
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }
  const scenario = scenarios.find((s) => s.id === form.event);
  const selectedRule = rules.find((r) => r.id === form.ruleId);
  const sourceKind = selectedRule?.event === "accrual" ? "bill" : "ledger";
  const eventName = (event: string) => scenarios.find((s) => s.id === event)?.name || event;
  return <div className={panel}>
    <h3 className="font-semibold">Aturan dan jurnal SPP</h3>
    <p className="text-sm text-slate-500">Aturan memerlukan persetujuan pengguna lain. Pembuatan jurnal menghasilkan rancangan untuk ditinjau sebelum posting.</p>
    {error && <p role="alert">{error}</p>}{notice && <p role="status">{notice}</p>}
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
    {can("erp.action.create-journal") && <div className="flex flex-wrap items-end gap-2">
      <Select value={form.ruleId || ""} onChange={(v) => setForm({ ruleId: v })} items={rules.filter((r) => r.status === "approved")
        .map((r) => ({ id: r.id, name: eventName(r.event) + " · Versi " + r.version }))} placeholder="Aturan disetujui" />
      <Select value={form.sourceId || ""} onChange={(v) => set("sourceId", v)} items={sources.filter((s) => s.source_kind === sourceKind && !s.linked)
        .map((s) => ({ id: s.source_id, name: s.source_date + " · " + money(s.amount) + " · " + s.source_id.slice(0, 8) }))} placeholder="Sumber transaksi" />
      <label className="grid gap-1 text-sm">Tanggal jurnal<input className={field} type="date" value={form.date || ""} onChange={(e) => set("date", e.target.value)} /></label>
      <input className={field} placeholder="Uraian jurnal" value={form.description || ""} onChange={(e) => set("description", e.target.value)} />
      <button className={button} disabled={busy || !form.ruleId || !form.sourceId || !form.date || !form.description}
        onClick={() => mutate({ action: "create_from_source", ruleId: form.ruleId, sourceId: form.sourceId, date: form.date, description: form.description })}>Buat rancangan jurnal</button>
    </div>}
    {can("erp.action.create-journal") && <div className="space-y-2">
      <h4 className="font-semibold">Penerapan penerimaan di muka</h4>
      <p className="text-sm text-slate-500">Terapkan penerimaan yang sudah terposting ke tagihan yang sudah diakru. Jurnal hasilnya memerlukan persetujuan terpisah.</p>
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
function DonationPosting({ entity, accounts, funds }: { entity: string; accounts: Row[]; funds: Row[] }) {
  const { role, user } = useAuth();
  const can = (id: string) => Boolean(role && isRolePermissionAllowed(role as UserRole, id, user?.modulePermissions));
  const [data, setData] = useState<Row>({ campaigns: [], rules: [], receipts: [] });
  const [form, setForm] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const refresh = useCallback(async () => {
    if (entity) setData(await request("donations?" + new URLSearchParams({ entity })));
  }, [entity]);
  useEffect(() => { refresh().catch((e) => setError(e.message)); }, [refresh]);
  const set = (k: string, v: string) => setForm((old) => ({ ...old, [k]: v }));
  async function mutate(payload: Row) {
    setBusy(true); setError(""); setNotice("");
    try {
      const full = { ...payload, entityId: entity };
      const lease = await pendingMutationIds.acquire("erp:accounting:donation:" + payload.action,
        { tenantId: user?.tenantId, actorId: user?.uid, payload: full });
      await request("donation-mutations", { requestId: lease.requestId, payload: full });
      lease.clear(); setForm({}); setNotice("Perubahan berhasil disimpan."); await refresh();
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  const rule = (data.rules || []).find((r: Row) => r.id === form.ruleId);
  const receipts = (data.receipts || []).filter((d: Row) => d.status === "confirmed" && !d.linked &&
    d.campaign_id === rule?.campaign_id && d.payment_method === rule?.payment_method);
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
    <p className="text-xs text-slate-500">Maksimal 200 penerimaan terbaru ditampilkan. Donasi yang dibatalkan setelah posting memerlukan jurnal pembalik yang ditinjau.</p>
  </div>;
}
function BankReconciliation({ entity, accounts }: { entity: string; accounts: Row[] }) {
  const { role, user } = useAuth();
  const can = (id: string) => Boolean(role && isRolePermissionAllowed(role as UserRole, id, user?.modulePermissions));
  const [records, setRecords] = useState<Row[]>([]);
  const [selected, setSelected] = useState("");
  const [detail, setDetail] = useState<Row | null>(null);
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
  useEffect(() => { refresh().catch((e) => setError(e.message)); }, [refresh]);
  const load = useCallback(async (id: string) => {
    setSelected(id); setDetail(null); setMatches({}); setGroups({});
    if (id) setDetail(await request("bank?" + new URLSearchParams({ entity, id })));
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
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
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
      <Select value={selected} onChange={(id) => load(id).catch((e) => setError(e.message))}
        items={records.map((r) => ({ id: r.id, name: r.reference + " · " + r.ends_on + (r.status === "approved" ? " · Disetujui" : " · Rancangan") }))}
        placeholder="Pilih pencocokan" />
      {detail && <>
        <p>{detail.reference} · Saldo awal {money(detail.opening)} · Saldo akhir {money(detail.closing)}</p>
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
const reportSectionLabels: Record<string, string> = Object.fromEntries(
  Object.values(reportSections).flat().map((s) => [s.id, s.name]),
);
function FinancialReports({ entity, period, accounts, funds, periods, units }: {
  entity: string; period: string; accounts: Row[]; funds: Row[]; periods: Row[]; units: Row[];
}) {
  const { role, user } = useAuth();
  const can = (id: string) => Boolean(role && isRolePermissionAllowed(role as UserRole, id, user?.modulePermissions));
  const [data, setData] = useState<Row>({ templates: [], mappings: [], runs: [] });
  const [template, setTemplate] = useState("");
  const [unit, setUnit] = useState("");
  const [fund, setFund] = useState("");
  const [name, setName] = useState("");
  const [maps, setMaps] = useState<Row[]>([{ accountId: "", section: "", label: "", isCash: false }]);
  const [result, setResult] = useState<Row | null>(null);
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [cashAccount, setCashAccount] = useState("");
  const [cashRows, setCashRows] = useState<Row[]>([]);
  const [cashOffset, setCashOffset] = useState(0);
  const [tags, setTags] = useState<Record<string, Row>>({});
  const [archived, setArchived] = useState(false);
  const [archivedNotes, setArchivedNotes] = useState("");
  const [comparisonCurrent, setComparisonCurrent] = useState("");
  const [comparisonPrevious, setComparisonPrevious] = useState("");
  const [comparison, setComparison] = useState<ReturnType<typeof compareAccountingReports> | null>(null);
  const [comparisonScope, setComparisonScope] = useState<Parameters<typeof comparativeReportTable>[1] | null>(null);
  const [comparing, setComparing] = useState(false);
  const refresh = useCallback(async () => {
    if (entity) setData(await request("reports?" + new URLSearchParams({ entity })));
  }, [entity]);
  useEffect(() => { refresh().catch((e) => setError(e.message)); }, [refresh]);
  useEffect(() => { setResult(null); setArchived(false); setArchivedNotes(""); setCashRows([]); setCashOffset(0); }, [period, template, unit, fund, cashAccount]);
  async function mutate(payload: Row) {
    setBusy(true); setError(""); setNotice("");
    try {
      const full = { ...payload, entityId: entity };
      const lease = await pendingMutationIds.acquire("erp:accounting:report:" + payload.action,
        { tenantId: user?.tenantId, actorId: user?.uid, payload: full });
      await request("report-mutations", { requestId: lease.requestId, payload: full });
      lease.clear(); setNotice("Perubahan berhasil disimpan."); await refresh();
      if (payload.action === "create_template") { setName(""); setMaps([{ accountId: "", section: "", label: "", isCash: false }]); }
      if (payload.action === "save_report") setNotes("");
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  async function preview() {
    setError(""); setResult(null); setArchived(false); setArchivedNotes("");
    try {
      const q = new URLSearchParams({ entity, template, period, unit, fund });
      setResult(await request("report-preview?" + q));
    } catch (e) { setError((e as Error).message); }
  }
  async function openRun(id: string) {
    setError(""); setResult(null);
    try { const run = await request("report-run?" + new URLSearchParams({ entity, id })); setResult(run.snapshot); setArchived(true); setArchivedNotes(run.notes || ""); }
    catch (e) { setError((e as Error).message); }
  }
  async function compareRuns() {
    setError(""); setComparison(null); setComparing(true);
    try {
      const runs = await Promise.all([comparisonCurrent, comparisonPrevious].map((id) =>
        request("report-run?" + new URLSearchParams({ entity, id }))));
      if (runs.some((r) => !r.approved_at)) throw new Error("Pilih laporan yang telah disetujui.");
      const [current, previous] = runs.map((r) => r.snapshot as ReportSnapshot);
      if (current.startsOn <= previous.startsOn) throw new Error("Periode pembanding harus lebih awal.");
      setComparison(compareAccountingReports(current, previous));
      setComparisonScope({ current: current.startsOn, previous: previous.startsOn,
        unit: current.unitId ? units.find(u => u.id === current.unitId)?.name || current.unitId : "Semua unit",
        fund: current.fundId ? funds.find(f => f.id === current.fundId)?.name || current.fundId : "Semua dana",
        fundNames: Object.fromEntries(funds.map(f => [f.id, f.name])) });
    } catch (e) { setError((e as Error).message); }
    finally { setComparing(false); }
  }
  async function loadCash(offset: number) {
    setError("");
    try {
      const r = await request("ledger?" + new URLSearchParams({ entity, account: cashAccount, period, offset: String(offset) }));
      setCashRows(r.rows || []); setCashOffset(offset);
    } catch (e) { setError((e as Error).message); }
  }
  const changeMap = (i: number, value: Row) => setMaps((old) => old.map((m, n) => n === i ? { ...m, ...value } : m));
  const selectedPeriod = periods.find((p) => p.id === period);
  const templates = data.templates || [];
  const cashAccounts = accounts.filter((a) => (data.mappings || []).some((m: Row) =>
    m.template_id === template && m.account_id === a.id && m.is_cash));
  function exportTable(): ExportTable | null {
    if (!result) return null;
    const cell = (value: unknown, numeric = false) => ({ text: String(value ?? ""), numeric });
    const unitName = result.unitId ? units.find(u => u.id === result.unitId)?.name || result.unitId : "Semua unit";
    const fundName = result.fundId ? funds.find(f => f.id === result.fundId)?.name || result.fundId : "Semua dana";
    return {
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
    };
  }
  async function exportPdf() {
    const table = exportTable();
    if (!table) return;
    try { await downloadAccountingPdf(table); } catch { setError("Laporan PDF belum dapat diunduh."); }
  }
  function exportCsv() {
    if (!result) return;
    const escape = (v: unknown) => {
      let s = String(v ?? "");
      if (/^\s*[=+@]/.test(s) || /^\s*-[^\d]/.test(s) || /^[\t\r]/.test(s)) s = "'" + s;
      return '"' + s.replace(/"/g, '""') + '"';
    };
    const rows = [["Kode", "Akun", "Kelompok", "Awal", "Mutasi", "Akhir"],
      ...(result.rows || []).map((r: Row) => [r.code, r.label, r.section, r.opening, r.movement, r.closing])];
    const blob = new Blob(["\uFEFF" + rows.map((r) => r.map(escape).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob); const link = document.createElement("a");
    link.href = url; link.download = "laporan-keuangan.csv"; link.click(); URL.revokeObjectURL(url);
  }
  return <div className="space-y-4">
    <div className={panel}>
      <h3 className="font-semibold">Laporan keuangan</h3>
      <p className="text-sm text-slate-500">Pilih templat yang telah disetujui dan periode dari bagian atas. Laporan tersimpan menggunakan jurnal terposting pada periode tertutup.</p>
      {error && <p role="alert">{error}</p>}{notice && <p role="status">{notice}</p>}
      <div className="flex flex-wrap gap-2">
        <Select value={template} onChange={setTemplate} items={templates.filter((t: Row) => t.status === "approved")
          .map((t: Row) => ({ id: t.id, name: t.name + " · Versi " + t.version }))} placeholder="Templat disetujui" />
        <Select value={unit} onChange={setUnit} items={units.filter((u) => u.entityId === entity)} placeholder="Semua unit" />
        <Select value={fund} onChange={setFund} items={funds} placeholder="Semua dana" />
        <button className={button} disabled={!entity || !template || !period} onClick={preview}>Tampilkan laporan</button>
      </div>
      {result && <>
        <p className="font-semibold">{archived ? "Laporan tersimpan" : "Pratinjau"} · {result.startsOn} – {result.endsOn}</p>
        <p>Aset {money(result.assets)} · Liabilitas {money(result.liabilities)} · Aset neto {money(result.netAssetsIncludingResult)}</p>
        <p>Penghasilan {money(result.periodIncome)} · Beban {money(result.periodExpense)}</p>
        <p>Kas awal {money(result.openingCash)} · Arus kas terklasifikasi {money(result.classifiedCashFlow)} · Kas akhir {money(result.closingCash)}</p>
        {[...financialStatementSections(result.rows || []), cashFlowSection(result.cashFlows || [])].map(section =>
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
          {["Akun", "Kelompok", "Awal", "Mutasi", "Akhir"].map((h) => <th key={h} className="p-2">{h}</th>)}
        </tr></thead><tbody>{(result.rows || []).map((r: Row) => <tr key={r.accountId + ":" + r.fundId} className="border-t border-slate-300 dark:border-slate-700">
          <td className="p-2">{r.code} · {r.label}</td><td>{reportSectionLabels[r.section] || r.section}</td>
          <td>{money(r.opening)}</td><td>{money(r.movement)}</td><td>{money(r.closing)}</td>
        </tr>)}</tbody></table></div>
        <div className="flex flex-wrap gap-2">
          <button className={field} onClick={exportCsv}>Ekspor CSV</button>
          <button className={field} onClick={() => {
            const table = exportTable(); if (!table) return;
            try { downloadAccountingWorkbook(table); } catch { setError("Laporan Excel belum dapat diunduh."); }
          }}>Ekspor Excel</button>
          <button className={field} onClick={exportPdf}>Ekspor PDF</button>
        </div>
        {!archived && selectedPeriod?.status === "closed" && can("erp.action.create-journal") && <div className="flex flex-wrap gap-2">
          <textarea className={field} placeholder="Catatan atas laporan keuangan" value={notes} onChange={(e) => setNotes(e.target.value)} />
          <button className={button} disabled={busy || notes.trim().length < 3 || !result.balanced || !result.cashReconciled
            || !!result.unmapped || !!result.untaggedCash || !!result.invalidInternal}
            onClick={() => mutate({ action: "save_report", templateId: template, periodId: period, unitId: unit, fundId: fund, notes })}>Simpan laporan</button>
        </div>}
      </>}
      <div className={panel}>
        <h3 className="font-semibold">Perbandingan laporan</h3>
        <p className="text-sm text-slate-500">Bandingkan dua laporan yang telah disetujui dengan templat, unit, dan dana yang sama.</p>
        <fieldset disabled={comparing} className="flex flex-wrap gap-2">
          <Select value={comparisonCurrent} onChange={(v) => { setComparisonCurrent(v); setComparisonPrevious(""); setComparison(null); }}
            items={(data.runs || []).filter((r: Row) => r.approved_at).map((r: Row) => ({ id: r.id,
              name: (periods.find((p) => p.id === r.period_id)?.name || r.period_id) + " · " + r.created_at }))} placeholder="Laporan utama" />
          <Select value={comparisonPrevious} onChange={(v) => { setComparisonPrevious(v); setComparison(null); }}
            items={(data.runs || []).filter((r: Row) => {
              const current = (data.runs || []).find((x: Row) => x.id === comparisonCurrent);
              return current && r.approved_at && r.period_id !== current.period_id && r.template_id === current.template_id &&
                r.unit_id === current.unit_id && r.fund_id === current.fund_id;
            }).map((r: Row) => ({ id: r.id, name: (periods.find((p) => p.id === r.period_id)?.name || r.period_id) + " · " + r.created_at }))}
            placeholder="Laporan pembanding" />
          <button className={button} disabled={!comparisonCurrent || !comparisonPrevious || comparing} onClick={compareRuns}>Bandingkan</button>
        </fieldset>
        {comparison && <><div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr>
          {["Akun", "Mutasi utama", "Mutasi pembanding", "Saldo utama", "Saldo pembanding", "Selisih saldo"].map((h) => <th key={h} className="p-2">{h}</th>)}
        </tr></thead><tbody>{comparison.map((r) => <tr key={r.accountId + ":" + r.fundId} className="border-t border-slate-300 dark:border-slate-700">
          <td className="p-2">{r.code} · {r.label}</td><td>{money(r.currentMovement)}</td><td>{money(r.previousMovement)}</td>
          <td>{money(r.currentClosing)}</td><td>{money(r.previousClosing)}</td><td>{money(r.closingDifference)}</td>
        </tr>)}</tbody></table></div>
        {comparisonScope && <div className="flex flex-wrap gap-2">
          <button className={field} onClick={() => {
            try { downloadAccountingWorkbook(comparativeReportTable(comparison, comparisonScope), "perbandingan-laporan.xlsx"); }
            catch { setError("Perbandingan Excel belum dapat diunduh."); }
          }}>Ekspor perbandingan Excel</button>
          <button className={field} onClick={async () => {
            try { await downloadAccountingPdf(comparativeReportTable(comparison, comparisonScope), "perbandingan-laporan.pdf"); }
            catch { setError("Perbandingan PDF belum dapat diunduh."); }
          }}>Ekspor perbandingan PDF</button>
        </div>}</>}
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
      {maps.map((m, i) => {
        const account = accounts.find((a) => a.id === m.accountId);
        return <div key={i} className="flex flex-wrap items-center gap-2">
          <Select value={m.accountId} onChange={(v) => changeMap(i, { accountId: v, section: "", isCash: false,
            label: accounts.find((a) => a.id === v)?.name || "" })} items={accounts} placeholder="Akun" />
          <Select value={m.section} onChange={(v) => changeMap(i, { section: v })} items={reportSections[account?.kind] || []} placeholder="Kelompok laporan" />
          <input className={field} value={m.label} onChange={(e) => changeMap(i, { label: e.target.value })} placeholder="Nama laporan" />
          {account?.kind === "asset" && <label><input type="checkbox" checked={m.isCash} onChange={(e) => changeMap(i, { isCash: e.target.checked })} /> Akun kas</label>}
          {maps.length > 1 && <button className={field} onClick={() => setMaps((old) => old.filter((_, n) => n !== i))}>Hapus</button>}
        </div>;
      })}
      <button className={field} onClick={() => setMaps((old) => [...old, { accountId: "", section: "", label: "", isCash: false }])}>Tambah pemetaan</button>{" "}
      <button className={button} disabled={busy || !entity || !name || maps.some((m) => !m.accountId || !m.section || !m.label)}
        onClick={() => mutate({ action: "create_template", name, mappings: maps })}>Simpan rancangan templat</button>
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
