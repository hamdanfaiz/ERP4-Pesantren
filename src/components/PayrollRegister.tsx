import React, { useCallback, useEffect, useState } from "react";
import { toERPUserMessage } from "../utils/userMessages";
import { useAuth } from "../contexts/AuthContext";
import { isRolePermissionAllowed, type UserRole } from "../rbac";
import { pendingMutationIds } from "../utils/pendingMutationId";
import { downloadAccountingPdf, downloadAccountingWorkbook } from "../utils/accountingReportExport";
import { payrollReportTable } from "../utils/payrollReports";
import { PayrollPph21Assistant } from "./PayrollPph21Assistant";
import { PayrollPph21FinalAssistant } from "./PayrollPph21FinalAssistant";
import { PayrollAnnualReport } from "./PayrollAnnualReport";
import { PayrollSettlements } from "./PayrollSettlements";

type Row = Record<string, any>;
type Line = { employeeId: string; basic: string; allowance: string; bonus: string; tax: string; deduction: string };
const emptyLine = (): Line => ({ employeeId: "", basic: "", allowance: "0", bonus: "0", tax: "0", deduction: "0" });
const fields = [["basic", "Gaji pokok"], ["allowance", "Tunjangan"], ["bonus", "Bonus"], ["tax", "Pajak dipotong"], ["deduction", "Potongan lain"]] as const;
const validLine = (l: Line) => Boolean(l.employeeId && fields.every(([k]) => /^\d{1,14}$/.test(l[k]))
  && BigInt(l.basic) + BigInt(l.allowance) + BigInt(l.bonus) > 0n
  && BigInt(l.tax) + BigInt(l.deduction) <= BigInt(l.basic) + BigInt(l.allowance) + BigInt(l.bonus));
const input = "rounded-lg border border-slate-300 bg-white px-2 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100";
const action = "rounded-lg bg-emerald-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50";
const panel = "space-y-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900";
const money = (n: string | bigint) => "Rp " + BigInt(n).toLocaleString("id-ID");

export function PayrollRegister({ entity, accounts, units, request, onChanged }: {
  entity: string; accounts: Row[]; units: Row[]; request: (path: string, body?: unknown) => Promise<Row>; onChanged: () => Promise<void>;
}) {
  const { role, user } = useAuth();
  const can = (id: string) => Boolean(role && isRolePermissionAllowed(role as UserRole, id, user?.modulePermissions));
  const [unit, setUnit] = useState("");
  const [month, setMonth] = useState("");
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [employerAmount, setEmployerAmount] = useState("0");
  const [allocateEmployer, setAllocateEmployer] = useState(false);
  const [allocations, setAllocations] = useState<Record<string, string>>({});
  const [lines, setLines] = useState<Line[]>([emptyLine()]);
  const [data, setData] = useState<{ employees: Row[]; runs: Row[] }>({ employees: [], runs: [] });
  const [detail, setDetail] = useState<Row | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    let active = true;
    setLoaded(false); setData({ employees: [], runs: [] }); setDetail(null); setError("");
    request("payroll?" + new URLSearchParams({ entity, ...(unit ? { unit } : {}) })).then(r => {
      if (active) { setData({ employees: r.employees || [], runs: r.runs || [] }); setLoaded(true); }
    }).catch(e => { if (active) setError(toERPUserMessage(e, "Permintaan belum dapat diproses. Silakan coba kembali.")); });
    return () => { active = false; };
  }, [entity, unit, request]);
  const updateLine = (i: number, key: keyof Line, value: string) => setLines(old => old.map((l, n) => n === i ? { ...l, [key]: value } : l));
  const selected = new Set(lines.map(l => l.employeeId).filter(Boolean));
  const allocationValid = lines.every(l => l.employeeId && /^\d{1,14}$/.test(allocations[l.employeeId] || ""));
  const allocationTotal = allocationValid ? lines.reduce((sum, l) => sum + BigInt(allocations[l.employeeId]), 0n).toString() : "";
  const effectiveEmployerAmount = allocateEmployer ? allocationTotal : employerAmount;
  const validEmployer = /^\d{1,14}$/.test(effectiveEmployerAmount) && (BigInt(effectiveEmployerAmount) === 0n || Boolean(mapping.employerExpenseAccountId
    && mapping.employerLiabilityAccountId && ![mapping.payableAccountId, mapping.taxAccountId, mapping.deductionAccountId].includes(mapping.employerLiabilityAccountId)));
  const valid = Boolean(unit && month && validEmployer && ["expenseAccountId", "payableAccountId", "taxAccountId", "deductionAccountId"].every(k => mapping[k])
    && new Set([mapping.payableAccountId, mapping.taxAccountId, mapping.deductionAccountId]).size === 3
    && selected.size === lines.length && lines.every(validLine)
    && lines.reduce((sum, l) => sum + BigInt(l.basic || "0") + BigInt(l.allowance || "0") + BigInt(l.bonus || "0"), 0n) <= 99999999999999n);
  async function mutate(payload: Row) {
    setBusy(true); setError("");
    try {
      const full = { ...payload, entityId: entity };
      const lease = await pendingMutationIds.acquire("erp:payroll:" + payload.action, { tenant: user?.tenantId, actor: user?.uid, payload: full });
      await request("payroll-mutations", { requestId: lease.requestId, payload: full });
      lease.clear(); setLines([emptyLine()]); setEmployerAmount("0"); setAllocateEmployer(false); setAllocations({}); setReason(""); setDetail(null);
      const r = await request("payroll?" + new URLSearchParams({ entity, ...(unit ? { unit } : {}) }));
      setData({ employees: r.employees || [], runs: r.runs || [] }); await onChanged();
    } catch (e) { setError(toERPUserMessage(e, "Permintaan belum dapat diproses. Silakan coba kembali.")); } finally { setBusy(false); }
  }
  async function openRun(id: string) {
    setBusy(true); setError(""); setDetail(null); setReason("");
    try { const r = await request("payroll-detail?" + new URLSearchParams({ entity, run: id })); setDetail({ ...data.runs.find(x => x.id === id), items: r.items }); }
    catch (e) { setError(toERPUserMessage(e, "Permintaan belum dapat diproses. Silakan coba kembali.")); } finally { setBusy(false); }
  }
  async function exportRun(format: "pdf" | "xlsx", employeeId?: string) {
    if (!detail) return;
    setError("");
    try {
      const lines = employeeId ? detail.items.filter((x: Row) => x.employeeId === employeeId) : detail.items;
      const table = payrollReportTable(lines, detail.month, units.find(u => u.id === detail.unit_id)?.name || "Unit", Boolean(employeeId), detail.employerAmount);
      const name = (employeeId ? "slip" : "register") + "-penggajian-" + detail.month.slice(0, 7) + "." + format;
      if (format === "pdf") await downloadAccountingPdf(table, name);
      else downloadAccountingWorkbook(table, name);
    } catch (e) { setError(toERPUserMessage(e, "Laporan belum dapat diunduh.")); }
  }
  const accountSelect = (key: string, label: string, kind: string) => <label className="grid gap-1 text-sm">{label}
    <select className={input} value={mapping[key] || ""} onChange={e => setMapping(old => ({ ...old, [key]: e.target.value }))}>
      <option value="">Pilih akun</option>{accounts.filter(a => a.kind === kind).map(a => <option key={a.id} value={a.id}>{a.code} · {a.name}</option>)}
    </select></label>;
  return <div className="space-y-4">
    {error && <p role="alert">{error}</p>}
    <div className={panel}><h3 className="font-semibold">Register penggajian</h3>
      <label className="grid gap-1 text-sm">Unit<select className={input} value={unit} disabled={busy} onChange={e => { setUnit(e.target.value); setLines([emptyLine()]); setAllocations({}); }}>
        <option value="">Semua unit</option>{units.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
      </select></label>
      {unit && loaded && data.employees.length > 500 && <p role="alert">Daftar pegawai melebihi 500. Pembagian unit perlu ditinjau sebelum pengajuan.</p>}
    </div>
    {unit && loaded && data.employees.length <= 500 && can("hris.action.submit-payroll") && <div className={panel}>
      <h3 className="font-semibold">Ajukan penggajian</h3>
      <label className="grid gap-1 text-sm">Bulan penggajian<input className={input} type="month" value={month} onChange={e => setMonth(e.target.value)} /></label>
      <div className="flex flex-wrap gap-3">{accountSelect("expenseAccountId", "Akun beban gaji", "expense")}
        {accountSelect("payableAccountId", "Utang gaji bersih", "liability")}{accountSelect("taxAccountId", "Utang pajak", "liability")}
        {accountSelect("deductionAccountId", "Utang potongan lain", "liability")}</div>
      <label className="flex gap-2 text-sm"><input type="checkbox" checked={allocateEmployer} onChange={e => { setAllocateEmployer(e.target.checked); setAllocations({}); }} />Rinci iuran pemberi kerja per pegawai</label>
      <label className="grid gap-1 text-sm">Total iuran pemberi kerja (Rp)<input className={input} inputMode="numeric" value={effectiveEmployerAmount} readOnly={allocateEmployer} onChange={e => setEmployerAmount(e.target.value)} /></label>
      {allocateEmployer && <p className="text-sm">Masukkan nominal iuran yang telah ditetapkan untuk setiap pegawai, termasuk 0 bila tidak ada. Iuran tidak mengurangi gaji bersih.</p>}
      {/^\d{1,14}$/.test(effectiveEmployerAmount) && BigInt(effectiveEmployerAmount) > 0n && <div className="flex flex-wrap gap-3">
        {accountSelect("employerExpenseAccountId", "Beban iuran pemberi kerja", "expense")}
        {accountSelect("employerLiabilityAccountId", "Utang iuran pemberi kerja", "liability")}</div>}
      <div className="overflow-x-auto"><table className="text-left text-sm"><thead><tr><th>Pegawai</th>{fields.map(([k, label]) => <th key={k}>{label}</th>)}{allocateEmployer && <th>Iuran pemberi kerja</th>}<th>Aksi</th></tr></thead>
        <tbody>{lines.map((l, i) => <tr key={i}><td><select className={input} value={l.employeeId} onChange={e => updateLine(i, "employeeId", e.target.value)}>
          <option value="">Pilih pegawai</option>{data.employees.filter(x => x.id === l.employeeId || !selected.has(x.id)).map(x =>
            <option key={x.id} value={x.id}>{x.employee_number} · {x.full_name}</option>)}</select></td>
          {fields.map(([k, label]) => <td key={k}><input aria-label={label + " baris " + (i + 1)} className={input + " w-28"} inputMode="numeric"
            value={l[k]} onChange={e => updateLine(i, k, e.target.value)} /></td>)}
          {allocateEmployer && <td><input aria-label={"Iuran pemberi kerja baris " + (i + 1)} className={input + " w-28"} inputMode="numeric" disabled={!l.employeeId}
            value={allocations[l.employeeId] || ""} onChange={e => setAllocations(old => ({ ...old, [l.employeeId]: e.target.value }))} /></td>}
          <td><button className={input} disabled={lines.length === 1} onClick={() => setLines(old => old.filter((_, n) => n !== i))}>Hapus</button></td></tr>)}</tbody></table></div>
      {/^\d{4}-(0[1-9]|1[01])$/.test(month) && <PayrollPph21Assistant employees={data.employees as Array<{ id: string; full_name: string; employee_number: string }>}
        selectedIds={[...selected]} onApply={(employeeId, tax) => setLines(old => old.map(l => l.employeeId === employeeId ? { ...l, tax } : l))} />}
      <PayrollPph21FinalAssistant employees={data.employees as Array<{ id: string; full_name: string; employee_number: string }>}
        selectedIds={[...selected]} month={month} onApply={(employeeId, tax) => setLines(old => old.map(l => l.employeeId === employeeId ? { ...l, tax } : l))} />
      <div className="flex flex-wrap gap-2"><button className={input} disabled={lines.length >= 500 || selected.size >= data.employees.length}
        onClick={() => setLines(old => [...old, emptyLine()])}>Tambah pegawai</button>
        <button className={action} disabled={busy || !valid} onClick={() => void mutate({ action: "submit", unitId: unit, month: month + "-01", ...mapping,
          employerAmount: effectiveEmployerAmount, items: lines, ...(allocateEmployer ? { employerAllocations: lines.map(l => ({ employeeId: l.employeeId, amount: allocations[l.employeeId] })) } : {}) })}>Ajukan</button></div>
    </div>}
    {can("hris.action.export-payroll") &&
      <PayrollAnnualReport entity={entity} unit={unit} unitName={units.find(u => u.id === unit)?.name || "Unit"} request={request} />}
    <div className={panel}><h3 className="font-semibold">Daftar penggajian</h3>
      {data.runs.length === 200 && <p>Daftar menampilkan 200 penggajian terbaru. Pilih unit untuk mempersempit.</p>}
      {!data.runs.length && <p>Belum ada penggajian.</p>}
      {data.runs.map(r => <div key={r.id} className="flex flex-wrap items-center gap-3 text-sm">
        <span>{r.month} · {units.find(u => u.id === r.unit_id)?.name || "Unit"} · {r.employee_count} pegawai · {money(r.net)}</span>
        <span>{{ pending: "Menunggu pemeriksaan", approved: "Disetujui", rejected: "Ditolak" }[r.status as string] || r.status}</span>
        <button className={input} disabled={busy} onClick={() => void openRun(r.id)}>Rincian</button></div>)}
      {detail && <div className="space-y-3">{BigInt(detail.employerAmount || "0") > 0n && <p>Iuran pemberi kerja: {money(detail.employerAmount)}</p>}<div className="overflow-x-auto"><table className="text-left text-sm"><thead><tr><th>Pegawai</th>{fields.map(([k, label]) => <th key={k}>{label}</th>)}<th>Bersih</th>{detail.items?.some((x: Row) => x.employerAllocation != null) && <th>Iuran pemberi kerja</th>}{can("hris.action.export-payroll") && <th>Aksi</th>}</tr></thead>
        <tbody>{(detail.items || []).map((x: Row) => <tr key={x.employeeId}><td>{x.number} · {x.name}</td>
          {fields.map(([k]) => <td key={k}>{money(x[k])}</td>)}<td>{money(x.net)}</td>
          {detail.items?.some((row: Row) => row.employerAllocation != null) && <td>{x.employerAllocation == null ? "—" : money(x.employerAllocation)}</td>}
          {can("hris.action.export-payroll") && <td><button className={input} onClick={() => void exportRun("pdf", x.employeeId)}>Slip PDF</button></td>}</tr>)}</tbody></table></div>
        {can("hris.action.export-payroll") && <div className="flex flex-wrap gap-2">
          <button className={input} onClick={() => void exportRun("pdf")}>Unduh register PDF</button>
          <button className={input} onClick={() => void exportRun("xlsx")}>Unduh register Excel</button>
        </div>}
        {detail.status === "approved" && <PayrollSettlements key={detail.id} entity={entity} run={detail.id}
          accounts={accounts} request={request} onChanged={onChanged} />}
        {detail.status === "pending" && detail.created_by !== user?.uid && can("hris.action.review-payroll") && <div className="flex flex-wrap gap-2">
          {can("erp.action.create-journal") && <button className={action} disabled={busy} onClick={() => void mutate({ action: "approve", id: detail.id })}>Setujui dan buat jurnal rancangan</button>}
          <input className={input} placeholder="Alasan penolakan" value={reason} onChange={e => setReason(e.target.value)} />
          <button className={input} disabled={busy || reason.trim().length < 3} onClick={() => void mutate({ action: "reject", id: detail.id, reason })}>Tolak</button>
        </div>}
      </div>}
    </div>
  </div>;
}
