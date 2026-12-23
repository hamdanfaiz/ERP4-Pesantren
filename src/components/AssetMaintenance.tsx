import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { getAccessToken } from "../authSession";
import { useAuth } from "../contexts/AuthContext";
import { isRolePermissionAllowed } from "../rbac";
import { toERPUserMessage } from "../utils/userMessages";

type Scope = "facilities" | "fleet";
type Asset = { id: string; asset_code: string; name: string; category_reference_id: string | null; condition: string; status: string };
type Snapshot = { facilities: Asset[]; assetCategories: { id: string; code: string }[] };
type Entry = { id: string; asset_code: string; name: string; performed_on: string; service_type: string; condition: string; notes: string };
type Page = { rows: Entry[]; nextOffset: number | null };
type Draft = { requestId: string; facilityId: string; performedOn: string; serviceType: string; condition: string; notes: string };
const field = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100";
const outline = "rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold dark:border-slate-700 disabled:opacity-50";
const primary = "rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50";
const today = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Jakarta" }).format(new Date());
async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = await getAccessToken();
  if (!token) throw new Error("Sesi Anda telah berakhir. Silakan masuk kembali.");
  const headers = new Headers(init.headers);
  headers.set("Authorization", "Bearer " + token);
  if (init.body) headers.set("Content-Type", "application/json");
  const response = await fetch(path, { ...init, headers, cache: "no-store" });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || "Data servis belum dapat diproses.");
  return body as T;
}
export function AssetMaintenance({ scope }: { scope: Scope }) {
  const { role, user } = useAuth();
  const canRecord = isRolePermissionAllowed(role, scope === "fleet" ? "ga.action.record-fleet-maintenance" : "ga.action.record-asset-maintenance", user?.modulePermissions);
  const [page, setPage] = useState<Page>({ rows: [], nextOffset: null });
  const [assets, setAssets] = useState<Asset[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const sequence = useRef(0);
  const load = useCallback(async (offset = 0) => {
    const seq = ++sequence.current;
    setLoading(true); setError("");
    try {
      const result = await api<Page>("/api/ga/maintenance?" + new URLSearchParams({ scope, offset: String(offset) }));
      if (seq === sequence.current) setPage(result);
    } catch (e) { if (seq === sequence.current) setError(toERPUserMessage(e, "Riwayat servis belum dapat dimuat.")); }
    finally { if (seq === sequence.current) setLoading(false); }
  }, [scope]);
  useEffect(() => { void load(); return () => { ++sequence.current; }; }, [load]);
  const open = async () => {
    setError(""); setNotice(""); setAssets([]);
    setDraft({ requestId: crypto.randomUUID(), facilityId: "", performedOn: today(), serviceType: "preventive", condition: "Baik", notes: "" });
    try {
      const snapshot = await api<Snapshot>(scope === "fleet" ? "/api/ga/fleet" : "/api/ga/assets-snapshot");
      const fleetIds = new Set(snapshot.assetCategories.filter(c => ["KENDARAAN", "LOGISTIK"].includes(c.code)).map(c => c.id));
      setAssets(snapshot.facilities.filter(a => a.status === "active" && (scope === "fleet") === fleetIds.has(a.category_reference_id || "")));
    } catch (e) { setError(toERPUserMessage(e, "Daftar aset belum dapat dimuat.")); }
  };
  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!draft || busy) return;
    const { requestId, ...payload } = draft;
    setBusy(true); setError("");
    try {
      await api("/api/ga/maintenance", { method: "POST", body: JSON.stringify({ scope, requestId, payload }) });
      setDraft(null); setNotice("Riwayat servis tersimpan."); await load();
    } catch (e) { setError(toERPUserMessage(e, "Servis belum dapat disimpan.")); }
    finally { setBusy(false); }
  };
  return <section className="space-y-4 rounded-xl border border-slate-300 p-4 dark:border-slate-700">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div><h2 className="text-lg font-semibold">Riwayat servis {scope === "fleet" ? "armada" : "aset"}</h2>
        <p className="text-sm text-slate-500">Catatan pemeliharaan berkala dan perbaikan.</p></div>
      {canRecord && <button type="button" className={primary} onClick={() => void open()}>Catat servis</button>}
    </header>
    {error && <p role="alert" className="text-sm text-rose-700 dark:text-rose-300">{error}</p>}
    {notice && <p role="status" className="text-sm text-emerald-700 dark:text-emerald-300">{notice}</p>}
    {draft && <form onSubmit={save} className="space-y-3 rounded-lg border border-slate-300 p-4 dark:border-slate-700">
      <h3 className="font-semibold">Catat pekerjaan servis</h3>
      <label className="grid gap-1 text-sm">Aset<select required className={field} value={draft.facilityId} onChange={e => setDraft({ ...draft, facilityId: e.target.value })}>
        <option value="">Pilih aset</option>{assets.map(a => <option key={a.id} value={a.id}>{a.asset_code} · {a.name}</option>)}</select></label>
      <label className="grid gap-1 text-sm">Tanggal servis<input required type="date" max={today()} className={field} value={draft.performedOn} onChange={e => setDraft({ ...draft, performedOn: e.target.value })} /></label>
      <label className="grid gap-1 text-sm">Jenis servis<select className={field} value={draft.serviceType} onChange={e => setDraft({ ...draft, serviceType: e.target.value })}>
        <option value="preventive">Pemeliharaan berkala</option><option value="corrective">Perbaikan</option></select></label>
      <label className="grid gap-1 text-sm">Kondisi setelah servis<select className={field} value={draft.condition} onChange={e => setDraft({ ...draft, condition: e.target.value })}>
        {["Baik", "Perlu Servis", "Rusak Berat"].map(c => <option key={c}>{c}</option>)}</select></label>
      <label className="grid gap-1 text-sm">Pekerjaan dan hasil<textarea required minLength={3} maxLength={1000} className={field} value={draft.notes} onChange={e => setDraft({ ...draft, notes: e.target.value })} /></label>
      <p className="text-xs text-slate-500">Catatan tanggal sebelumnya disimpan sebagai riwayat. Servis hari ini memperbarui kondisi aset.</p>
      <div className="flex gap-2"><button className={primary} disabled={busy || !draft.facilityId}>Simpan</button>
        <button type="button" className={outline} disabled={busy} onClick={() => setDraft(null)}>Batal</button></div>
    </form>}
    {loading ? <p role="status">Memuat riwayat…</p> : !page.rows.length ? <p>Belum ada servis tercatat.</p> :
      <div className="grid gap-3 md:grid-cols-2">{page.rows.map(e => <article key={e.id} className="space-y-1 rounded-lg border border-slate-300 p-3 dark:border-slate-700">
        <strong>{e.name} · {e.asset_code}</strong><p className="text-sm">{e.performed_on} · {e.service_type === "preventive" ? "Pemeliharaan berkala" : "Perbaikan"} · {e.condition}</p>
        <p className="whitespace-pre-wrap text-sm">{e.notes}</p></article>)}</div>}
    <div className="flex flex-wrap gap-2">{page.nextOffset !== null && <button className={outline} disabled={loading} onClick={() => void load(page.nextOffset!)}>Riwayat sebelumnya</button>}
      <button className={outline} disabled={loading} onClick={() => void load()}>Muat ulang</button></div>
  </section>;
}
