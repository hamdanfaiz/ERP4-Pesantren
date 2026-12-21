import { useCallback, useEffect, useState } from "react";
import { getAccessToken } from "../authSession";
import { useAuth } from "../contexts/AuthContext";
import { isRolePermissionAllowed } from "../rbac";
import { pendingMutationIds } from "../utils/pendingMutationId";
import { toERPUserMessage } from "../utils/userMessages";
import { ERPSectionNavigation } from "./ERPSectionNavigation";

type Row = Record<string, any>;
type Snapshot = { entities: Row[]; suppliers: Row[]; inventory: Row[]; purchases: Row[] };
const empty: Snapshot = { entities: [], suppliers: [], inventory: [], purchases: [] };
const field = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900";
const button = "rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50";
const panel = "space-y-4 rounded-xl border border-slate-200 p-4 dark:border-slate-700";
const labels: Record<string, string> = { pending: "Menunggu pemeriksaan", rejected: "Ditolak", approved: "Draf pesanan",
  issued: "Diterbitkan", partial: "Diterima sebagian", received: "Diterima", cancelled: "Dibatalkan" };
const actions: Record<string, string> = { create: "Diajukan", approve: "Disetujui", reject: "Ditolak", issue: "Diterbitkan", receive: "Diterima", cancel: "Dibatalkan" };
const newLine = () => ({ inventoryId: "", description: "", quantity: "1" });
const money = (value: unknown) => new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR" }).format(Number(value) || 0);

async function request(path: string, body?: Row) {
  const token = await getAccessToken();
  if (!token) throw new Error("Sesi berakhir. Silakan masuk kembali.");
  const response = await fetch(path, { method: body ? "POST" : "GET", cache: "no-store",
    headers: { Authorization: "Bearer " + token, ...(body ? { "Content-Type": "application/json" } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Pengadaan belum dapat diproses.");
  return data;
}

export function GaProcurementWorkspace() {
  const { role, user } = useAuth();
  const can = (id: string) => isRolePermissionAllowed(role, id, user?.modulePermissions);
  const create = can("ga.action.request-procurement"), review = can("ga.action.review-procurement") && can("ga.field.procurement-prices");
  const issue = can("ga.action.issue-procurement"), receive = can("ga.action.receive-procurement") && can("ga.action.adjust-stock");
  const prices = can("ga.field.procurement-prices");
  const manageSuppliers = review && can("erp.action.manage-accounting") && can("erp.field.accounting-amounts") && can("erp.tab.accounting");
  const [data, setData] = useState<Snapshot>(empty);
  const [tab, setTab] = useState("requests");
  const [loading, setLoading] = useState(true), [busy, setBusy] = useState(false);
  const [error, setError] = useState(""), [notice, setNotice] = useState("");
  const [title, setTitle] = useState(""), [entity, setEntity] = useState("");
  const [lines, setLines] = useState([newLine()]);
  const [selected, setSelected] = useState(""), [supplier, setSupplier] = useState("");
  const [expected, setExpected] = useState(""), [note, setNote] = useState("");
  const [values, setValues] = useState<Record<string, string>>({});
  const [supplierCode, setSupplierCode] = useState(""), [supplierName, setSupplierName] = useState(""), [supplierEntity, setSupplierEntity] = useState("");
  const refresh = useCallback(async () => {
    const result = await request("/api/ga/procurement");
    setData(result);
  }, []);
  useEffect(() => {
    let active = true;
    refresh().catch(e => { if (active) setError(toERPUserMessage(e, "Pengadaan belum dapat dimuat.")); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [refresh]);
  const entityName = (id: string) => data.entities.find(e => e.id === id)?.name || "Badan hukum";
  const supplierNameFor = (id: string) => data.suppliers.find(s => s.id === id)?.name || "Pemasok";
  async function send(payload: Row, supplierAction = false) {
    setBusy(true); setError(""); setNotice("");
    try {
      const lease = await pendingMutationIds.acquire(supplierAction ? "ga:procurement:supplier" : "ga:procurement:" + payload.action,
        { tenantId: user?.tenantId, actorId: user?.uid, payload });
      await request(supplierAction ? "/api/ga/procurement/suppliers" : "/api/ga/procurement",
        supplierAction ? { ...payload, requestId: lease.requestId } : { payload, requestId: lease.requestId });
      lease.clear();
      setNotice("Perubahan berhasil disimpan."); setSelected(""); setValues({}); setNote(""); setSupplier(""); setExpected("");
      if (payload.action === "create") { setTitle(""); setLines([newLine()]); }
      if (supplierAction) { setSupplierCode(""); setSupplierName(""); }
      await refresh();
    } catch (e) { setError(toERPUserMessage(e, "Pengadaan belum dapat disimpan.")); }
    finally { setBusy(false); }
  }
  function open(id: string) { setSelected(selected === id ? "" : id); setValues({}); setNote(""); setSupplier(""); setExpected(""); setError(""); }
  function changeLine(index: number, update: Partial<ReturnType<typeof newLine>>) {
    setLines(old => old.map((line, i) => i === index ? { ...line, ...update } : line));
  }
  const createRequest = () => {
    if (!entity || !title.trim() || lines.some(l => !l.description.trim() || !Number.isInteger(Number(l.quantity)) || Number(l.quantity) < 1)) {
      setError("Pilih badan hukum dan lengkapi judul, uraian, serta jumlah setiap baris."); return;
    }
    void send({ action: "create", entityId: entity, title: title.trim(), lines });
  };
  function approve(p: Row) {
    if (!supplier || p.lines.some((l: Row) => !/^\d+(\.\d{1,2})?$/.test(values[l.id] || "") || Number(values[l.id]) <= 0)) {
      setError("Pilih pemasok dan isi harga setiap baris."); return;
    }
    void send({ action: "approve", purchaseId: p.id, supplierId: supplier, expectedOn: expected,
      lines: p.lines.map((l: Row) => ({ id: l.id, unitPrice: values[l.id] })) });
  }
  function receiveLines(p: Row) {
    const chosen = p.lines.filter((l: Row) => Number(values[l.id]) > 0);
    if (!chosen.length || chosen.some((l: Row) => !Number.isInteger(Number(values[l.id])) || Number(values[l.id]) > l.quantity-l.received)) {
      setError("Isi jumlah penerimaan sesuai sisa setiap baris."); return;
    }
    void send({ action: "receive", purchaseId: p.id, lines: chosen.map((l: Row) => ({ id: l.id, quantity: Number(values[l.id]) })) });
  }
  if (loading) return <p role="status">Memuat pengadaan…</p>;
  return <section className="space-y-4">
    <header><h2 className="text-xl font-semibold">Pengadaan</h2><p className="text-sm text-slate-500">Kelola permintaan, pesanan, dan penerimaan barang atau jasa.</p></header>
    {error && <p role="alert" className="rounded-lg bg-rose-100 p-3 text-rose-900">{error}</p>}
    {notice && <p role="status" className="rounded-lg bg-emerald-100 p-3 text-emerald-900">{notice}</p>}
    <ERPSectionNavigation label="Bagian Pengadaan" value={tab} onChange={setTab}
      items={[{ id: "requests", label: "Permintaan" }, { id: "orders", label: "Pesanan & Penerimaan" }, { id: "suppliers", label: "Pemasok" }]}>
    {tab === "requests" && create && <div className={panel}>
      <h3 className="font-semibold">Ajukan permintaan</h3>
      <label className="grid gap-1 text-sm">Badan hukum<select className={field} value={entity} onChange={e => setEntity(e.target.value)}>
        <option value="">Pilih badan hukum</option>{data.entities.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}</select></label>
      <label className="grid gap-1 text-sm">Judul permintaan<input className={field} maxLength={180} value={title} onChange={e => setTitle(e.target.value)} /></label>
      {lines.map((l, i) => <div key={i} className="grid gap-2 rounded-lg border border-slate-200 p-3 dark:border-slate-700 sm:grid-cols-2">
        <label className="grid gap-1 text-sm">Barang inventaris<select className={field} value={l.inventoryId} onChange={e => {
          const item = data.inventory.find(x => x.id === e.target.value);
          changeLine(i, { inventoryId: e.target.value, description: item?.name || l.description });
        }}><option value="">Barang lain atau jasa</option>{data.inventory.map(x => <option key={x.id} value={x.id}>{x.item_code} · {x.name}</option>)}</select></label>
        <label className="grid gap-1 text-sm">Uraian<input className={field} maxLength={180} value={l.description} onChange={e => changeLine(i, { description: e.target.value })} /></label>
        <label className="grid gap-1 text-sm">Jumlah<input type="number" min="1" max="1000000" className={field} value={l.quantity} onChange={e => changeLine(i, { quantity: e.target.value })} /></label>
        {lines.length > 1 && <button type="button" onClick={() => setLines(old => old.filter((_, n) => n !== i))}>Hapus baris</button>}
      </div>)}
      <div className="flex flex-wrap gap-3"><button type="button" disabled={lines.length >= 50} onClick={() => setLines(old => [...old, newLine()])}>Tambah baris</button>
        <button type="button" className={button} disabled={busy} onClick={createRequest}>Ajukan</button></div>
    </div>}
    {tab === "suppliers" && <>
      {manageSuppliers && <div className={panel}><h3 className="font-semibold">Tambah pemasok bersama</h3>
        <label className="grid gap-1 text-sm">Badan hukum<select className={field} value={supplierEntity} onChange={e => setSupplierEntity(e.target.value)}>
          <option value="">Pilih badan hukum</option>{data.entities.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}</select></label>
        <label className="grid gap-1 text-sm">Kode<input className={field} maxLength={40} value={supplierCode} onChange={e => setSupplierCode(e.target.value)} /></label>
        <label className="grid gap-1 text-sm">Nama pemasok<input className={field} maxLength={180} value={supplierName} onChange={e => setSupplierName(e.target.value)} /></label>
        <button className={button} disabled={busy || !supplierEntity || !supplierCode.trim() || !supplierName.trim()} onClick={() => void send({ entityId: supplierEntity, code: supplierCode.trim(), name: supplierName.trim() }, true)}>Simpan pemasok</button>
      </div>}
      {data.suppliers.length ? data.suppliers.map(s => <div key={s.id} className={panel}><strong>{s.code} · {s.name}</strong><p className="text-sm text-slate-500">{entityName(s.entity_id)}</p></div>) : <p>Belum ada pemasok.</p>}
    </>}
    {tab !== "suppliers" && (() => {
      const list = data.purchases.filter(p => tab === "requests" ? !p.order : Boolean(p.order));
      return list.length ? list.map(p => <article key={p.id} className={panel}>
        <div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="font-semibold">{p.title}</h3>
          <p className="break-all text-xs text-slate-500">{p.order?.number || p.number} · {entityName(p.entity_id)}</p>
          <p className="text-sm">{labels[p.status]}{p.order ? " · " + supplierNameFor(p.order.supplier_id) : ""}</p></div>
          <button type="button" className={field + " w-auto"} onClick={() => open(p.id)}>{selected === p.id ? "Tutup" : "Rincian"}</button></div>
        {selected === p.id && <>
          {p.lines.map((l: Row) => <div key={l.id} className="grid gap-2 border-t border-slate-200 pt-3 dark:border-slate-700">
            <p className="text-sm">{l.description} · {l.received}/{l.quantity} diterima {prices && l.unit_price ? " · " + money(l.unit_price) : ""}</p>
            {p.status === "pending" && review && <label className="grid gap-1 text-sm">Harga satuan<input type="number" min="0.01" step="0.01" className={field} value={values[l.id] || ""} onChange={e => setValues(v => ({ ...v, [l.id]: e.target.value }))} /></label>}
            {["issued", "partial"].includes(p.status) && receive && l.received < l.quantity && <label className="grid gap-1 text-sm">Jumlah diterima sekarang<input type="number" min="0" max={l.quantity-l.received} className={field} value={values[l.id] || ""} onChange={e => setValues(v => ({ ...v, [l.id]: e.target.value }))} /></label>}
          </div>)}
          {p.status === "pending" && review && <>
            <label className="grid gap-1 text-sm">Pemasok<select className={field} value={supplier} onChange={e => setSupplier(e.target.value)}>
              <option value="">Pilih pemasok</option>{data.suppliers.filter(s => s.entity_id === p.entity_id).map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
            <label className="grid gap-1 text-sm">Perkiraan kedatangan<input type="date" className={field} value={expected} onChange={e => setExpected(e.target.value)} /></label>
            <label className="grid gap-1 text-sm">Alasan penolakan<input className={field} maxLength={500} value={note} onChange={e => setNote(e.target.value)} /></label>
            <div className="flex gap-3"><button className={button} disabled={busy || p.created_by === user?.uid} onClick={() => approve(p)}>Setujui & buat pesanan</button>
              <button disabled={busy || !note.trim() || p.created_by === user?.uid} onClick={() => void send({ action: "reject", purchaseId: p.id, note })}>Tolak</button></div>
            {p.created_by === user?.uid && <p className="text-sm text-slate-500">Permintaan diperiksa oleh pengguna lain.</p>}
          </>}
          {p.status === "approved" && issue && <button className={button} disabled={busy} onClick={() => void send({ action: "issue", purchaseId: p.id })}>Terbitkan pesanan</button>}
          {["pending", "approved", "issued"].includes(p.status) && review && <div className="grid gap-2">
            <label className="grid gap-1 text-sm">Alasan pembatalan<input className={field} maxLength={500} value={note} onChange={e => setNote(e.target.value)} /></label>
            <button disabled={busy || !note.trim()} onClick={() => void send({ action: "cancel", purchaseId: p.id, note })}>Batalkan pesanan</button>
          </div>}
          {["issued", "partial"].includes(p.status) && receive && <button className={button} disabled={busy} onClick={() => receiveLines(p)}>Catat penerimaan</button>}
          {p.review_note && <p className="text-sm">Catatan pemeriksaan · {p.review_note}</p>}
          <ol className="space-y-1 text-xs text-slate-500">{p.events.map((e: Row, i: number) => <li key={i}>{actions[e.action] || e.action} · {new Date(e.createdAt).toLocaleString("id-ID")}</li>)}</ol>
        </>}
      </article>) : <p className="rounded-lg border border-dashed border-slate-300 p-6 text-sm">Belum ada {tab === "requests" ? "permintaan" : "pesanan"}.</p>;
    })()}
    </ERPSectionNavigation>
  </section>;
}
