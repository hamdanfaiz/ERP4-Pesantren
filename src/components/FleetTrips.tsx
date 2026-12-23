import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { getAccessToken } from "../authSession";
import { useAuth } from "../contexts/AuthContext";
import { isRolePermissionAllowed } from "../rbac";
import { toERPUserMessage } from "../utils/userMessages";

type Asset = { id: string; asset_code: string; name: string; status: string };
type Driver = { id: string; employee_number: string; full_name: string };
type Trip = { id: string; facility_id: string; driver_employee_id: string; destination: string; purpose: string;
  departure_odometer: number; return_odometer: number | null; departed_at: string; returned_at: string | null;
  asset: { asset_code: string; name: string }; driver: { employee_number: string; full_name: string } };
type Page = { rows: Trip[]; nextOffset: number | null };
type Draft = { action: "depart" | "return"; requestId: string; facilityId: string; driverId: string;
  tripId: string; destination: string; purpose: string; odometer: string };

const field = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100";
const button = "rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold dark:border-slate-700 disabled:opacity-50";
const primary = "rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50";
async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = await getAccessToken();
  if (!token) throw new Error("Sesi Anda telah berakhir. Silakan masuk kembali.");
  const headers = new Headers(init.headers);
  headers.set("Authorization", "Bearer " + token);
  if (init.body) headers.set("Content-Type", "application/json");
  const response = await fetch(path, { ...init, headers, cache: "no-store" });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || "Data perjalanan belum dapat diproses.");
  return body as T;
}
function Dialog({ close, children }: { close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const el = ref.current; el?.showModal(); return () => { if (el?.open) el.close(); }; }, []);
  return <dialog ref={ref} aria-label="Form perjalanan armada" onCancel={e => { e.preventDefault(); close(); }}
    className="m-auto max-h-[92dvh] w-[min(94vw,36rem)] max-w-none overflow-y-auto rounded-xl border border-slate-300 bg-white p-5 text-slate-900 shadow-xl backdrop:bg-slate-950/60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
    {children}
  </dialog>;
}
function formatDate(value: string) {
  return new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta" }).format(new Date(value));
}
export function FleetTrips() {
  const { role, user } = useAuth();
  const canRecord = isRolePermissionAllowed(role, "ga.action.record-fleet-trip", user?.modulePermissions);
  const [page, setPage] = useState<Page>({ rows: [], nextOffset: null });
  const [assets, setAssets] = useState<Asset[]>([]);
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [query, setQuery] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState("");
  const [formError, setFormError] = useState("");
  const [driverError, setDriverError] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState("");
  const sequence = useRef(0);
  const load = useCallback(async (offset = 0) => {
    const current = ++sequence.current;
    setLoading(true); setError("");
    try {
      const result = await api<Page>("/api/ga/fleet/trips?offset=" + offset);
      if (current === sequence.current) setPage(result);
    } catch (e) { if (current === sequence.current) setError(toERPUserMessage(e, "Riwayat perjalanan belum dapat dimuat.")); }
    finally { if (current === sequence.current) setLoading(false); }
  }, []);
  useEffect(() => { void load(); return () => { ++sequence.current; }; }, [load]);
  useEffect(() => {
    if (draft?.action !== "depart" || query.trim().length < 2) { setDrivers([]); setDriverError(""); return; }
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setDriverError("");
      void api<Driver[]>("/api/ga/fleet/drivers?" + new URLSearchParams({ q: query.trim() }), { signal: controller.signal })
        .then(rows => { if (!controller.signal.aborted) setDrivers(rows); })
        .catch(e => { if (!controller.signal.aborted) { setDrivers([]); setDriverError(toERPUserMessage(e, "Pengemudi belum dapat dicari.")); } });
    }, 300);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [query, draft?.action]);
  const open = async (trip?: Trip) => {
    setFormError(""); setNotice(""); setQuery(""); setDrivers([]); setDriverError("");
    setDraft({ action: trip ? "return" : "depart", requestId: crypto.randomUUID(), facilityId: trip?.facility_id || "",
      driverId: "", tripId: trip?.id || "", destination: "", purpose: "", odometer: "" });
    if (!trip) {
      try { const result = await api<{ facilities: Asset[] }>("/api/ga/fleet"); setAssets(result.facilities.filter(a => a.status === "active")); }
      catch (e) { setFormError(toERPUserMessage(e, "Daftar armada belum dapat dimuat.")); }
    }
  };
  const close = () => { if (!busy) setDraft(null); };
  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!draft || busy) return;
    const odometer = Number(draft.odometer);
    if (!draft.odometer.trim() || !Number.isSafeInteger(odometer) || odometer < 0 || odometer > 10000000) {
      setFormError("Odometer harus berupa bilangan bulat yang valid."); return;
    }
    const payload = draft.action === "depart" ? { action: "depart", facilityId: draft.facilityId, driverId: draft.driverId,
      destination: draft.destination.trim(), purpose: draft.purpose.trim(), odometer } : { action: "return", tripId: draft.tripId, odometer };
    setBusy(true); setFormError("");
    try {
      await api("/api/ga/fleet/trips", { method: "POST", body: JSON.stringify({ requestId: draft.requestId, payload }) });
      setDraft(null); setNotice(draft.action === "depart" ? "Keberangkatan tercatat." : "Kepulangan tercatat.");
      await load();
    } catch (e) { setFormError(toERPUserMessage(e, "Perjalanan belum dapat disimpan.")); }
    finally { setBusy(false); }
  };
  return <section className="space-y-4 rounded-xl border border-slate-300 p-4 dark:border-slate-700">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div><h2 className="text-lg font-semibold">Riwayat perjalanan</h2><p className="text-sm text-slate-500">Keberangkatan, kepulangan, dan odometer armada.</p></div>
      {canRecord && <button type="button" className={primary} onClick={() => void open()}>Catat keberangkatan</button>}
    </header>
    {error && <p role="alert">{error}</p>}{notice && <p role="status">{notice}</p>}
    {loading ? <p role="status">Memuat perjalanan…</p> : !page.rows.length ? <p>Belum ada perjalanan tercatat.</p> :
      <div className="grid gap-3 md:grid-cols-2">{page.rows.map(trip => <article key={trip.id} className="space-y-2 rounded-lg border border-slate-300 p-3 dark:border-slate-700">
        <div className="flex flex-wrap justify-between gap-2"><strong>{trip.asset?.name} · {trip.asset?.asset_code}</strong><span className="text-sm">{trip.returned_at ? "Selesai" : "Dalam perjalanan"}</span></div>
        <p className="text-sm">{trip.driver?.full_name} · {trip.driver?.employee_number}</p>
        <p className="text-sm">{trip.destination} · {trip.purpose}</p>
        <p className="text-xs text-slate-500">Berangkat {formatDate(trip.departed_at)} WIB · {trip.departure_odometer} km</p>
        {trip.returned_at && <p className="text-xs text-slate-500">Kembali {formatDate(trip.returned_at)} WIB · {trip.return_odometer} km</p>}
        {!trip.returned_at && canRecord && <button type="button" className={button} onClick={() => void open(trip)}>Catat kepulangan</button>}
      </article>)}</div>}
    <div className="flex gap-2">{page.nextOffset !== null && <button className={button} disabled={loading} onClick={() => void load(page.nextOffset!)}>Riwayat sebelumnya</button>}
      <button className={button} disabled={loading} onClick={() => void load()}>Muat ulang</button></div>
    {draft && <Dialog close={close}><form onSubmit={save} className="space-y-4">
      <h3 className="text-lg font-semibold">{draft.action === "depart" ? "Catat keberangkatan" : "Catat kepulangan"}</h3>
      {draft.action === "depart" && <>
        <label className="grid gap-1 text-sm">Armada<select required className={field} value={draft.facilityId} onChange={e => setDraft({ ...draft, facilityId: e.target.value })}>
          <option value="">Pilih armada</option>{assets.map(a => <option key={a.id} value={a.id}>{a.asset_code} · {a.name}</option>)}</select></label>
        <label className="grid gap-1 text-sm">Cari nama pengemudi<input className={field} value={query} onChange={e => { setQuery(e.target.value); setDraft({ ...draft, driverId: "" }); }} /></label>
        <label className="grid gap-1 text-sm">Pengemudi<select required className={field} value={draft.driverId} onChange={e => setDraft({ ...draft, driverId: e.target.value })}>
          <option value="">Pilih pegawai aktif</option>{drivers.map(d => <option key={d.id} value={d.id}>{d.full_name} · {d.employee_number}</option>)}</select></label>
        {driverError && <p role="alert">{driverError}</p>}
        <label className="grid gap-1 text-sm">Tujuan<input required maxLength={180} className={field} value={draft.destination} onChange={e => setDraft({ ...draft, destination: e.target.value })} /></label>
        <label className="grid gap-1 text-sm">Keperluan<textarea required maxLength={500} className={field} value={draft.purpose} onChange={e => setDraft({ ...draft, purpose: e.target.value })} /></label>
      </>}
      <label className="grid gap-1 text-sm">Odometer (km)<input required type="number" min="0" max="10000000" step="1" className={field} value={draft.odometer} onChange={e => setDraft({ ...draft, odometer: e.target.value })} /></label>
      {formError && <p role="alert" className="text-sm text-rose-700 dark:text-rose-300">{formError}</p>}
      <div className="flex justify-end gap-2"><button type="button" className={button} disabled={busy} onClick={close}>Batal</button>
        <button className={primary} disabled={busy || (draft.action === "depart" && (!draft.facilityId || !draft.driverId))}>Simpan</button></div>
    </form></Dialog>}
  </section>;
}
