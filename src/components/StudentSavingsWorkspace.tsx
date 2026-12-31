import React, { useCallback, useEffect, useState } from "react";
import { toERPUserMessage } from "../utils/userMessages";
import { getAccessToken } from "../authSession";
import { useAuth } from "../contexts/AuthContext";
import { pendingMutationIds } from "../utils/pendingMutationId";
import { isRolePermissionAllowed } from "../rbac";
import { StudentSavingsBulkDeposits } from "./StudentSavingsBulkDeposits";

type Row = Record<string, any>;
const field = "rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100";
const button = "rounded-lg bg-emerald-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50";
const panel = "space-y-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900";
const months = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
const statuses: Record<string, string> = { draft: "Rancangan", pending: "Menunggu", approved: "Disetujui", rejected: "Ditolak" };
const rupiah = (n: unknown) => /^\d+$/.test(String(n)) ? "Rp " + BigInt(String(n)).toLocaleString("id-ID") : "—";

async function call(path: string, body?: unknown): Promise<Row> {
  const token = await getAccessToken();
  if (!token) throw new Error("Sesi berakhir. Silakan masuk kembali.");
  const res = await fetch("/api/erp/accounting/student-savings" + path, {
    method: body ? "POST" : "GET", cache: "no-store",
    headers: { Authorization: "Bearer " + token, ...(body ? { "Content-Type": "application/json" } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const result = await res.json();
  if (!res.ok) throw new Error(result.error || "Tabungan belum dapat dimuat.");
  return result;
}
export function StudentSavingsWorkspace({ entity, accounts }: { entity: string; accounts: Row[] }) {
  const { role, user } = useAuth();
  const can = (id: string) => Boolean(role && isRolePermissionAllowed(role, id, user?.modulePermissions));
  const manage = can("erp.action.manage-accounting"), review = can("erp.action.post-journal");
  const [data, setData] = useState<Row>({});
  const [error, setError] = useState(""), [notice, setNotice] = useState(""), [busy, setBusy] = useState(false);
  const [offset, setOffset] = useState(0), [search, setSearch] = useState("");
  const [students, setStudents] = useState<Row[]>([]), [selected, setSelected] = useState("");
  const [program, setProgram] = useState({ code: "", name: "", cash: "", liability: "", minimum: "0", months: [] as number[] });
  const [movement, setMovement] = useState({ program: "", kind: "deposit", amount: "", reference: "" });
  const reload = useCallback(async () => {
    if (!entity) return;
    const result = await call("?entity=" + encodeURIComponent(entity) + "&offset=" + offset);
    setData(result);
  }, [entity, offset]);
  useEffect(() => {
    let active = true;
    setData({}); setError(""); setNotice(""); setStudents([]); setSelected("");
    reload().catch(e => { if (active) setError(toERPUserMessage(e, "Permintaan belum dapat diproses. Silakan coba kembali.")); });
    return () => { active = false; };
  }, [reload]);
  async function mutate(payload: Row) {
    setBusy(true); setError(""); setNotice("");
    try {
      const p: Row = { ...payload, entityId: entity };
      const lease = await pendingMutationIds.acquire("erp:student-savings:" + p.action, { tenantId: user?.tenantId, actorId: user?.uid, payload: p });
      await call("", { requestId: lease.requestId, payload: p });
      lease.clear(); setNotice("Perubahan tersimpan.");
      if (p.action === "create_program") setProgram({ code: "", name: "", cash: "", liability: "", minimum: "0", months: [] });
      if (p.action === "request") { setMovement({ program: "", kind: "deposit", amount: "", reference: "" }); setSelected(""); setStudents([]); setSearch(""); }
      await reload();
    } catch (e: any) { setError(toERPUserMessage(e, "Permintaan belum dapat diproses. Silakan coba kembali.")); } finally { setBusy(false); }
  }
  async function findStudents() {
    setBusy(true); setError(""); setSelected(""); setStudents([]);
    try { const result = await call("/search", { entity, search }); setStudents(result.students || []); }
    catch (e: any) { setError(toERPUserMessage(e, "Permintaan belum dapat diproses. Silakan coba kembali.")); } finally { setBusy(false); }
  }
  const programs: Row[] = data.programs || [], movements: Row[] = data.movements || [], balances: Row[] = data.balances || [];
  const programName = (id: string) => programs.find(p => p.id === id)?.name || "Program";
  const selectAccount = (kind: string, value: string, change: (v: string) => void) =>
    <select className={field} value={value} onChange={e => change(e.target.value)}>
      <option value="">Pilih akun</option>{accounts.filter(a => a.kind === kind && a.normal_side === (kind === "asset" ? "debit" : "credit") && a.active && a.posting_allowed)
        .map(a => <option key={a.id} value={a.id}>{a.code} · {a.name}</option>)}
    </select>;
  return <div className="space-y-4">
    <div className={panel}><h3 className="font-semibold">Tabungan Santri</h3>
      <p className="text-sm text-slate-500">Setoran dan penarikan yang disetujui tercatat pada buku besar.</p></div>
    {!entity && <p>Pilih badan hukum terlebih dahulu.</p>}
    {error && <p role="alert" className="text-rose-600">{error}</p>}
    {notice && <p role="status" className="text-emerald-600">{notice}</p>}
    {entity && <>
      <div className={panel}><h4 className="font-semibold">Program tabungan</h4>
        {programs.map(p => <div key={p.id} className="flex flex-wrap items-center gap-3 text-sm">
          <span>{p.code} · {p.name} · {statuses[p.status]}</span>
          {review && p.status === "draft" && p.created_by !== user?.uid &&
            <button disabled={busy} className={button} onClick={() => void mutate({ action: "approve_program", id: p.id })}>Setujui program</button>}
        </div>)}
        {manage && <form className="flex flex-wrap items-end gap-3" onSubmit={e => { e.preventDefault(); void mutate({ action: "create_program",
          code: program.code, name: program.name, cashAccountId: program.cash, liabilityAccountId: program.liability,
          minimumBalance: program.minimum, withdrawalMonths: program.months }); }}>
          <label className="grid gap-1 text-sm">Kode<input required maxLength={40} className={field} value={program.code} onChange={e => setProgram({ ...program, code: e.target.value })} /></label>
          <label className="grid gap-1 text-sm">Nama<input required maxLength={160} className={field} value={program.name} onChange={e => setProgram({ ...program, name: e.target.value })} /></label>
          <label className="grid gap-1 text-sm">Akun kas/bank{selectAccount("asset", program.cash, cash => setProgram({ ...program, cash }))}</label>
          <label className="grid gap-1 text-sm">Liabilitas tabungan{selectAccount("liability", program.liability, liability => setProgram({ ...program, liability }))}</label>
          <label className="grid gap-1 text-sm">Saldo minimum<input required pattern="[0-9]{1,14}" className={field} value={program.minimum} onChange={e => setProgram({ ...program, minimum: e.target.value })} /></label>
          <fieldset className="flex flex-wrap gap-2 text-xs"><legend>Bulan penarikan (kosong berarti setiap bulan)</legend>
            {months.map((m, i) => <label key={m}><input type="checkbox" checked={program.months.includes(i + 1)}
              onChange={e => setProgram({ ...program, months: e.target.checked ? [...program.months, i + 1] : program.months.filter(x => x !== i + 1) })} /> {m}</label>)}
          </fieldset>
          <button className={button} disabled={busy || !program.cash || !program.liability}>Buat program</button>
        </form>}
      </div>
      {manage && <StudentSavingsBulkDeposits key={entity} entity={entity} programs={programs} call={call} onSaved={reload} />}
      {manage && <div className={panel}><h4 className="font-semibold">Ajukan transaksi</h4>
        <form className="flex flex-wrap gap-2" onSubmit={e => { e.preventDefault(); void findStudents(); }}>
          <input className={field} minLength={2} maxLength={100} required placeholder="Cari nama atau NIS" value={search} onChange={e => setSearch(e.target.value)} />
          <button className={button} disabled={busy}>Cari santri</button>
        </form>
        <form className="flex flex-wrap items-end gap-3" onSubmit={e => { e.preventDefault(); void mutate({ action: "request", programId: movement.program,
          studentId: selected, kind: movement.kind, amount: movement.amount, reference: movement.reference }); }}>
          <label className="grid gap-1 text-sm">Santri<select className={field} required value={selected} onChange={e => setSelected(e.target.value)}>
            <option value="">Pilih santri</option>{students.map(s => <option key={s.id} value={s.id}>{s.nis} · {s.name}</option>)}</select></label>
          <label className="grid gap-1 text-sm">Program<select className={field} required value={movement.program} onChange={e => setMovement({ ...movement, program: e.target.value })}>
            <option value="">Pilih program</option>{programs.filter(p => p.status === "approved").map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
          <label className="grid gap-1 text-sm">Jenis<select className={field} value={movement.kind} onChange={e => setMovement({ ...movement, kind: e.target.value })}>
            <option value="deposit">Setoran</option><option value="withdrawal">Penarikan</option></select></label>
          <label className="grid gap-1 text-sm">Nominal<input required pattern="[0-9]{1,14}" className={field} value={movement.amount} onChange={e => setMovement({ ...movement, amount: e.target.value })} /></label>
          <label className="grid gap-1 text-sm">Referensi<input required minLength={3} maxLength={500} className={field} value={movement.reference} onChange={e => setMovement({ ...movement, reference: e.target.value })} /></label>
          <button className={button} disabled={busy || !selected}>Ajukan</button>
        </form>
      </div>}
      <div className={panel}><h4 className="font-semibold">Saldo santri</h4>
        {balances.length ? balances.slice(0, 100).map(b => <p className="text-sm" key={b.program_id + b.student_id}>{b.student_name} · {programName(b.program_id)} · {rupiah(b.balance)}</p>) : <p className="text-sm text-slate-500">Belum ada saldo pada halaman ini.</p>}
      </div>
      <div className={panel}><h4 className="font-semibold">Riwayat transaksi</h4>
        {movements.slice(0, 100).map(m => <div key={m.id} className="flex flex-wrap items-center gap-3 text-sm">
          <span>{m.student_name} · {programName(m.program_id)} · {m.kind === "deposit" ? "Setoran" : "Penarikan"} · {rupiah(m.amount)} · {statuses[m.status]} · {m.reference}</span>
          {review && m.status === "pending" && m.created_by !== user?.uid && <>
            <button disabled={busy} className={button} onClick={() => void mutate({ action: "approve", id: m.id })}>Setujui</button>
            <button disabled={busy} className={field} onClick={() => void mutate({ action: "reject", id: m.id })}>Tolak</button>
          </>}
        </div>)}
        <div className="flex gap-2"><button className={field} disabled={!offset} onClick={() => setOffset(Math.max(0, offset - 100))}>Sebelumnya</button>
          <button className={field} disabled={movements.length <= 100 && balances.length <= 100} onClick={() => setOffset(offset + 100)}>Berikutnya</button></div>
      </div>
    </>}
  </div>;
}
