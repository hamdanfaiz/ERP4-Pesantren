import React, { useCallback, useEffect, useState } from "react";
import { toERPUserMessage } from "../utils/userMessages";
import { pendingMutationIds } from "../utils/pendingMutationId";

type Row = Record<string, any>;
const field = "rounded-lg border border-slate-500 bg-transparent p-2 text-sm";
const button = "rounded-lg border border-slate-500 px-3 py-2 text-sm disabled:opacity-50";
export function FinanceWaiverManager({ bills, fees, actor, manage, submit, review, locked, request, onChanged }: {
  bills: Row[]; fees: Row[]; actor?: string; manage: boolean; submit: boolean; review: boolean; locked: boolean;
  request: (path: string, init?: RequestInit) => Promise<Row>; onChanged: () => Promise<void>;
}) {
  const [data, setData] = useState<{ policies: Row[]; requests: Row[] }>({ policies: [], requests: [] });
  const [form, setForm] = useState({ code: "", name: "", feeTypeId: "", startsOn: "", endsOn: "" });
  const [billId, setBillId] = useState(""); const [policyId, setPolicyId] = useState("");
  const [reason, setReason] = useState(""); const [busy, setBusy] = useState(false); const [message, setMessage] = useState("");
  const load = useCallback(async () => {
    const r = await request("/api/finance/waivers");
    setData({ policies: r.policies || [], requests: r.requests || [] });
  }, [request]);
  useEffect(() => { void load().catch(e => setMessage(toERPUserMessage(e, "Pembebasan tagihan belum dapat dimuat."))); }, [load]);
  async function mutate(payload: Row) {
    setBusy(true); setMessage("");
    try {
      const lease = await pendingMutationIds.acquire("erp:finance:waiver:" + payload.action, { actor, payload });
      await request("/api/finance/waivers", { method: "POST", body: JSON.stringify({ requestId: lease.requestId, payload }) });
      lease.clear(); setReason(""); setBillId(""); setPolicyId("");
      await load(); await onChanged(); setMessage("Pembebasan diperbarui.");
    } catch (e) { setMessage(toERPUserMessage(e, "Perubahan pembebasan belum dapat disimpan.")); } finally { setBusy(false); }
  }
  const eligible = bills.filter(b => b.status === "unpaid" && b.paidAmount === 0 &&
    !data.requests.some(w => w.bill_id === b.id && w.status !== "rejected"));
  const pending = data.requests.filter(w => w.status === "pending");
  const askReview = (id: string, action: "approve" | "reject") => {
    const why = window.prompt(action === "approve" ? "Alasan persetujuan" : "Alasan penolakan")?.trim() || "";
    if (why.length >= 3 && why.length <= 1000 && window.confirm("Simpan keputusan pembebasan ini?"))
      void mutate({ action, id, reason: why });
  };
  return <details open className="rounded-xl border border-slate-500/40 p-4">
    <summary className="cursor-pointer font-semibold">Pembebasan tagihan</summary>
    <div className="mt-4 space-y-4">
      <p className="text-sm">Pembebasan penuh memerlukan kebijakan aktif dan persetujuan pengguna lain. Tagihan yang sudah dibayar atau memiliki riwayat gateway tidak dapat dibebaskan.</p>
      {manage && <form className="flex flex-wrap gap-2" onSubmit={e => { e.preventDefault(); void mutate({ action: "create_policy", ...form }); }}>
        <input className={field} required maxLength={40} placeholder="Kode kebijakan" value={form.code} onChange={e => setForm({ ...form, code: e.target.value })} />
        <input className={field} required minLength={3} maxLength={160} placeholder="Nama kebijakan" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} />
        <select className={field} required value={form.feeTypeId} onChange={e => setForm({ ...form, feeTypeId: e.target.value })}>
          <option value="">Jenis tagihan</option>{fees.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}</select>
        {(["startsOn", "endsOn"] as const).map((k, i) => <label key={k} className="grid text-xs">{i ? "Sampai" : "Mulai"}
          <input className={field} type="date" required value={form[k]} onChange={e => setForm({ ...form, [k]: e.target.value })} /></label>)}
        <button className={button} disabled={busy || locked}>Buat kebijakan</button>
      </form>}
      <div className="space-y-2">{data.policies.map(p => <div key={p.id} className="flex flex-wrap items-center gap-2 text-sm">
        <span>{p.code} · {p.name} · {p.starts_on} – {p.ends_on} · {p.active ? "Aktif" : "Nonaktif"}</span>
        {manage && p.active && <button className={button} disabled={busy || locked} onClick={() => {
          if (window.confirm("Nonaktifkan kebijakan ini?")) void mutate({ action: "disable_policy", id: p.id });
        }}>Nonaktifkan</button>}</div>)}</div>
      {submit && <form className="flex flex-wrap gap-2" onSubmit={e => { e.preventDefault();
        if (window.confirm("Ajukan pembebasan penuh untuk tagihan ini?")) void mutate({ action: "request", billId, policyId, reason });
      }}>
        <select className={field} required value={billId} onChange={e => { setBillId(e.target.value); setPolicyId(""); }}>
          <option value="">Pilih tagihan</option>{eligible.map(b => <option key={b.id} value={b.id}>{b.santriName} · {b.type} · {b.period}</option>)}</select>
        <select className={field} required value={policyId} onChange={e => setPolicyId(e.target.value)}>
          <option value="">Pilih kebijakan</option>{data.policies.filter(p => p.active &&
            fees.some(f => f.id === p.fee_type_id && f.name === bills.find(b => b.id === billId)?.type))
            .map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
        <input className={field} required minLength={3} maxLength={1000} placeholder="Alasan pengajuan" value={reason} onChange={e => setReason(e.target.value)} />
        <button className={button} disabled={busy || locked || !billId || !policyId}>Ajukan</button>
      </form>}
      <div className="space-y-2">{data.requests.map(w => <div key={w.id} className="flex flex-wrap items-center gap-2 text-sm">
        <span>{w.studentName} · {data.policies.find(p => p.id === w.policy_id)?.name} · {w.reason} ·
          {" "}{({ pending: "Menunggu", approved: "Disetujui", rejected: "Ditolak" } as Record<string, string>)[w.status]}</span>
        {review && pending.includes(w) && w.requested_by !== actor && <>
          <button className={button} disabled={busy || locked} onClick={() => askReview(w.id, "approve")}>Setujui</button>
          <button className={button} disabled={busy || locked} onClick={() => askReview(w.id, "reject")}>Tolak</button></>}
      </div>)}</div>
      {message && <p role="status" className="text-sm">{message}</p>}
    </div>
  </details>;
}
