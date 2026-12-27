import React, { useEffect, useState } from "react";
import { toERPUserMessage } from "../utils/userMessages";
import { useAuth } from "../contexts/AuthContext";
import { isRolePermissionAllowed, type UserRole } from "../rbac";
import { pendingMutationIds } from "../utils/pendingMutationId";
import { isCalendarDate, tenantBusinessDate } from "../utils/businessDate";

type Row = Record<string, any>;
const labels: Record<string, string> = { net: "Gaji bersih", tax: "Pajak dipotong", deduction: "Potongan lain", employer: "Iuran pemberi kerja" };
const money = (n: string | bigint) => "Rp " + BigInt(n).toLocaleString("id-ID");
const input = "rounded-lg border border-slate-300 bg-white px-2 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100";

export function PayrollSettlements({ entity, run, accounts, request, onChanged }: {
  entity: string; run: string; accounts: Row[]; request: (path: string, body?: unknown) => Promise<Row>; onChanged: () => Promise<void>;
}) {
  const { user, role } = useAuth();
  const can = (id: string) => Boolean(role && isRolePermissionAllowed(role as UserRole, id, user?.modulePermissions));
  const canWrite = can("hris.action.review-payroll") && can("erp.action.create-journal");
  const [data, setData] = useState<Row | null>(null);
  const [component, setComponent] = useState("net");
  const [cash, setCash] = useState("");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(tenantBusinessDate);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const load = () => request("payroll-settlements?" + new URLSearchParams({ entity, run }));
  useEffect(() => {
    let active = true;
    load().then(r => { if (active) setData(r); }).catch(e => { if (active) setMessage(toERPUserMessage(e, "Pelunasan penggajian belum dapat dimuat.")); });
    return () => { active = false; };
  }, [entity, run, request]);
  useEffect(() => {
    if (!data) return;
    const available = (data.components || []).filter((c: Row) => BigInt(c.amount) > BigInt(c.settled));
    if (available.length && !available.some((c: Row) => c.component === component)) setComponent(available[0].component);
  }, [data, component]);
  async function mutate(payload: Row) {
    setBusy(true); setMessage("");
    try {
      const full = { ...payload, entityId: entity, runId: run };
      const lease = await pendingMutationIds.acquire("erp:payroll-settlement:" + payload.action, { tenant: user?.tenantId, actor: user?.uid, payload: full });
      await request("payroll-mutations", { requestId: lease.requestId, payload: full });
      lease.clear(); setAmount(""); setData(await load()); await onChanged();
      setMessage("Perubahan tersimpan. Periksa jurnal pada menu Jurnal.");
    } catch (e) { setMessage(toERPUserMessage(e, "Perubahan pelunasan belum dapat disimpan.")); } finally { setBusy(false); }
  }
  const remaining = (c: Row) => BigInt(c.amount) - BigInt(c.settled);
  return <section className="space-y-3 rounded-xl border border-slate-300 p-3 dark:border-slate-700">
    <h4 className="font-semibold">Pelunasan penggajian</h4>
    {message && <p role="status" className="text-sm">{message}</p>}
    {!data ? <p className="text-sm">Memuat pelunasan.</p> : <>
      {!data.sourcePosted && <p className="text-sm">Jurnal penggajian harus diposting sebelum pelunasan dibuat.</p>}
      <div className="overflow-x-auto"><table className="text-left text-sm"><thead><tr><th>Komponen</th><th>Terutang</th><th>Terposting</th><th>Sisa</th></tr></thead>
        <tbody>{(data.components || []).filter((c: Row) => BigInt(c.amount) > 0n).map((c: Row) => <tr key={c.component}>
          <td>{labels[c.component]}</td><td>{money(c.amount)}</td><td>{money(c.settled)}</td><td>{money(remaining(c))}</td></tr>)}</tbody></table></div>
      {canWrite && data.sourcePosted && <div className="flex flex-wrap items-end gap-2">
        <label className="grid gap-1 text-sm">Komponen<select className={input} value={component} onChange={e => setComponent(e.target.value)}>
          {(data.components || []).filter((c: Row) => remaining(c) > 0n).map((c: Row) => <option key={c.component} value={c.component}>{labels[c.component]}</option>)}</select></label>
        <label className="grid gap-1 text-sm">Akun kas/bank<select className={input} value={cash} onChange={e => setCash(e.target.value)}>
          <option value="">Pilih akun</option>{accounts.filter(a => a.kind === "asset").map(a => <option key={a.id} value={a.id}>{a.code} · {a.name}</option>)}</select></label>
        <label className="grid gap-1 text-sm">Nominal (Rp)<input className={input} inputMode="numeric" value={amount} onChange={e => setAmount(e.target.value)} /></label>
        <label className="grid gap-1 text-sm">Tanggal<input className={input} type="date" value={date} onChange={e => setDate(e.target.value)} /></label>
        <button className={input} disabled={busy || !cash || !isCalendarDate(date) || !/^\d{1,14}$/.test(amount)
          || !data.components?.some((c: Row) => c.component === component && BigInt(amount || "0") > 0n && BigInt(amount || "0") <= remaining(c))}
          onClick={() => void mutate({ action: "settle", component, cashAccountId: cash, amount, date })}>Buat jurnal pelunasan</button>
      </div>}
      {(data.events || []).map((x: Row) => <div key={x.journalId} className="flex flex-wrap items-center gap-2 text-sm">
        <span>Jurnal {x.number} · {labels[x.component]} · {money(x.amount)} · {x.date} · {x.status === "posted" ? "Terposting" : "Rancangan"}{x.reversesJournalId ? " · Pembalikan" : ""}</span>
        {canWrite && x.status === "draft" && x.createdBy === user?.uid && <button className={input} disabled={busy}
          onClick={() => void mutate({ action: "cancel", journalId: x.journalId })}>Batalkan rancangan</button>}
        {canWrite && x.status === "posted" && !x.reversesJournalId &&
          !data.events.some((r: Row) => r.reversesJournalId === x.journalId) && <button className={input} disabled={busy || !isCalendarDate(date)}
            onClick={() => void mutate({ action: "reverse", journalId: x.journalId, date })}>Buat pembalikan ({date})</button>}
      </div>)}
    </>}
  </section>;
}
