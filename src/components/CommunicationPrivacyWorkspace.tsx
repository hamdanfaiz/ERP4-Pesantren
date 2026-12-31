import React, { useCallback, useEffect, useRef, useState } from "react";
import { toERPUserMessage } from "../utils/userMessages";
import { downloadTransferCsv } from "../utils/dataTransferCsv";
import { buildCommunicationPrivacyAuditRows, COMMUNICATION_PRIVACY_AUDIT_HEADERS } from "../utils/communicationPrivacyExport";
import { getAccessToken } from "../authSession";

type Event = { status: string; actorDisplayName: string; actorRole: string; created_at: string };
type Request = { id: string; case_reference: string; request_type: string; status: string; created_at: string; events: Event[] };
const types: Record<string, string> = {
  access: "Akses", correction: "Koreksi", deletion: "Penghapusan", withdrawal: "Penarikan persetujuan", other: "Lainnya",
};
const statuses: Record<string, string> = {
  received: "Diterima", verified: "Terverifikasi", in_review: "Ditinjau", completed: "Selesai", rejected: "Ditolak",
};
const next: Record<string, string[]> = {
  received: ["verified", "rejected"], verified: ["in_review", "rejected"], in_review: ["completed", "rejected"],
};
const field = "rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100";
const button = "rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white disabled:opacity-50";

async function privacyApi(path: string, body?: object) {
  const token = await getAccessToken();
  if (!token) throw new Error("Silakan masuk kembali.");
  const response = await fetch("/api/communication/privacy-requests" + path, {
    method: body ? "POST" : "GET", cache: "no-store",
    headers: { Authorization: "Bearer " + token, ...(body ? { "Content-Type": "application/json" } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Permintaan belum dapat diproses.");
  return data;
}

export function CommunicationPrivacyWorkspace() {
  const [rows, setRows] = useState<Request[]>([]);
  const [reference, setReference] = useState("");
  const [type, setType] = useState("access");
  const [offset, setOffset] = useState(0);
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const retry = useRef<{ payload: string; key: string } | null>(null);
  const load = useCallback(async (start: number) => {
    const data = await privacyApi("?offset=" + start);
    setRows(data.requests || []); setMore(Boolean(data.hasMore)); setOffset(start);
  }, []);
  useEffect(() => {
    let active = true;
    privacyApi("?offset=0").then(data => {
      if (active) { setRows(data.requests || []); setMore(Boolean(data.hasMore)); }
    }).catch(e => { if (active) setError(toERPUserMessage(e, "Permintaan belum dapat diproses. Silakan coba kembali.")); });
    return () => { active = false; };
  }, []);
  async function save(payload: object) {
    const signature = JSON.stringify(payload);
    if (retry.current?.payload !== signature) retry.current = { payload: signature, key: crypto.randomUUID() };
    setBusy(true); setError("");
    try {
      await privacyApi("", { ...payload, requestKey: retry.current.key });
      retry.current = null;
      if (!("id" in payload)) setReference("");
      await load(0);
    } catch (e) { setError(toERPUserMessage(e, "Permintaan belum dapat diproses.")); }
    finally { setBusy(false); }
  }
  async function page(start: number) {
    setBusy(true); setError("");
    try { await load(start); } catch (e) { setError(toERPUserMessage(e, "Data belum dapat dimuat.")); }
    finally { setBusy(false); }
  }
  function exportCurrentPage() {
    const date = new Date().toISOString().slice(0, 10);
    downloadTransferCsv(
      `audit-permintaan-hak-data-${date}.csv`,
      COMMUNICATION_PRIVACY_AUDIT_HEADERS,
      buildCommunicationPrivacyAuditRows(rows),
    );
  }
  return <section className="space-y-4 rounded-xl border border-slate-300 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="text-lg font-semibold text-slate-900 dark:text-white">Permintaan hak data</h2>
      <button type="button" className={button} disabled={busy || !rows.length} onClick={exportCurrentPage}>Ekspor halaman CSV</button>
    </div>
    <p className="text-sm text-slate-600 dark:text-slate-300">Catat nomor referensi internal. Verifikasi identitas dan tindak lanjut dilakukan sesuai kebijakan lembaga. Ekspor hanya memuat halaman yang sedang tampil (maksimal 100 permintaan), tanpa nama orang atau isi permintaan.</p>
    <form className="flex flex-wrap items-end gap-3" onSubmit={e => {
      e.preventDefault(); void save({ caseReference: reference.trim().toUpperCase(), requestType: type });
    }}>
      <label className="grid gap-1 text-sm">Referensi kasus
        <input className={field} required pattern="[A-Za-z0-9][A-Za-z0-9_-]{2,39}" maxLength={40}
          value={reference} onChange={e => setReference(e.target.value)} placeholder="Contoh KASUS-001" />
      </label>
      <label className="grid gap-1 text-sm">Jenis permintaan
        <select className={field} value={type} onChange={e => setType(e.target.value)}>
          {Object.entries(types).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
      </label>
      <button className={button} disabled={busy}>Catat permintaan</button>
    </form>
    {error && <p role="alert" className="text-sm text-rose-600 dark:text-rose-300">{error}</p>}
    {!rows.length && <p className="text-sm text-slate-600 dark:text-slate-300">Belum ada permintaan tercatat.</p>}
    {rows.map(row => <article key={row.id} className="space-y-2 rounded-lg border border-slate-300 p-3 dark:border-slate-700">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <strong>{row.case_reference} · {types[row.request_type] || row.request_type}</strong>
        <span className="text-sm">{statuses[row.status] || row.status}</span>
      </div>
      <div className="flex flex-wrap gap-2">
        {(next[row.status] || []).map(status => <button key={status} type="button" disabled={busy}
          className="rounded-lg border border-slate-400 px-3 py-1 text-sm disabled:opacity-50"
          onClick={() => void save({ id: row.id, status })}>{statuses[status]}</button>)}
      </div>
      <details className="text-sm text-slate-600 dark:text-slate-300"><summary>Riwayat perubahan</summary>
        <ul className="mt-2 space-y-1">{row.events.map((event, i) => <li key={i}>
          {statuses[event.status]} · {new Date(event.created_at).toLocaleString("id-ID")} · {event.actorDisplayName} ({event.actorRole})
        </li>)}</ul>
      </details>
    </article>)}
    <div className="flex gap-2">
      <button className={button} disabled={busy || !offset} onClick={() => void page(Math.max(0, offset - 100))}>Sebelumnya</button>
      <button className={button} disabled={busy || !more} onClick={() => void page(offset + 100)}>Berikutnya</button>
    </div>
  </section>;
}

