import { toERPUserMessage } from "../utils/userMessages";
import React, { lazy, Suspense, useCallback, useEffect, useState } from "react";
import { ERPSectionNavigation, groupERPSections } from "../components/ERPSectionNavigation";
import { FleetTrips } from "../components/FleetTrips";
import { AssetMaintenance } from "../components/AssetMaintenance";
import { SupabaseModuleReferenceSettings } from "../components/SupabaseReferenceCatalogManager";
import { getAccessToken } from "../authSession";
import { useAuth } from "../contexts/AuthContext";
import { isRolePermissionAllowed } from "../rbac";
import { AlertCircle, Box, CalendarDays, ClipboardCheck, ClipboardList, Database, Loader2, Pencil, Plus, ShoppingCart } from "lucide-react";
import { canOpenFleet, fleetAssetCategories, transportAssets } from "../lib/gaNavigation";

const AssetsInventory = lazy(() => import("./SupabaseGeneralAffairsAssets").then((module) => ({ default: module.SupabaseGeneralAffairsAssets })));
const FacilityBooking = lazy(() => import("../components/FacilityBooking").then((module) => ({ default: module.FacilityBooking })));
const FacilityOps = lazy(() => import("./SupabaseBoardingFacilityOpsManager").then((module) => ({ default: module.SupabaseBoardingFacilityOpsManager })));
const Procurement = lazy(() => import("../components/GaProcurementWorkspace").then(module => ({ default: module.GaProcurementWorkspace })));

type Tab = "master" | "maintenance" | "asset-service" | "assets" | "booking" | "procurement" | "housekeeping";
type Facility = { id: string; asset_code: string; name: string; category: string; category_reference_id: string | null; location: string; condition: string; status: string; custodian: string | null };
type InventoryItem = { id: string; item_code: string; name: string; category: string; quantity: number; minimum_quantity: number; unit: string; location: string; stockStatus: string };
type Movement = { id: string; itemName: string; reason: string; quantity_delta: number; balance_after: number; created_at: string };
type GaSnap = { facilities: Facility[]; inventory: InventoryItem[]; movements: Movement[]; movementCount: number | null; assetCategories: { id: string; code: string; name: string; status: string }[] };

const TABS: Array<{ id: Tab; label: string; icon: React.ReactNode }> = [
  { id: "master", label: "Master Data", icon: <Database className="h-4 w-4" /> },
  { id: "maintenance", label: "Tiket & Pemeliharaan", icon: <ClipboardList className="h-4 w-4" /> },
  { id: "asset-service", label: "Servis aset", icon: <ClipboardCheck className="h-4 w-4" /> },
  { id: "assets", label: "Aset & Inventaris", icon: <Box className="h-4 w-4" /> },
  { id: "booking", label: "Pemesanan Fasilitas", icon: <CalendarDays className="h-4 w-4" /> },
  { id: "procurement", label: "Pengadaan", icon: <ShoppingCart className="h-4 w-4" /> },
  { id: "housekeeping", label: "Housekeeping", icon: <CalendarDays className="h-4 w-4" /> },
];

async function requestGa(path: string, init: RequestInit = {}) {
  const token = await getAccessToken();
  if (!token) throw new Error("Sesi Anda telah berakhir. Silakan masuk kembali.");
  const headers = new Headers(init.headers || {});
  headers.set("Authorization", `Bearer ${token}`);
  headers.set("Accept", "application/json");
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  const response = await fetch(path, { ...init, headers, cache: "no-store" });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || "Data sarana belum dapat dimuat.");
  return body;
}

function GaLinkedPanel({ mode, canAdjustStock }: { mode: "procurement" | "fleet"; canAdjustStock: boolean }) {
  const { role, user } = useAuth();
  const canManageFleet = isRolePermissionAllowed(role, "ga.action.manage-fleet", user?.modulePermissions);
  const canInspectFleet = isRolePermissionAllowed(role, "ga.action.inspect-fleet", user?.modulePermissions);
  const [fleetDraft, setFleetDraft] = useState<{ action: "create" | "update" | "opname"; id?: string;
    categoryReferenceId: string; name: string; location: string; condition: string; requestId: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [snapshot, setSnapshot] = useState<GaSnap>({ facilities: [], inventory: [], movements: [], movementCount: null, assetCategories: [] });
  const [transportCategory, setTransportCategory] = useState("");
  const [restockQty, setRestockQty] = useState<Record<string, string>>({});
  const refresh = useCallback(async () => {
    const result = await requestGa(mode === "fleet" ? "/api/ga/fleet" : "/api/ga/assets-snapshot");
    setSnapshot({
      facilities: Array.isArray(result.facilities) ? result.facilities : [],
      inventory: Array.isArray(result.inventory) ? result.inventory : [],
      movements: Array.isArray(result.movements) ? result.movements : [],
      movementCount: Number.isSafeInteger(result.movementCount) && result.movementCount >= 0 ? result.movementCount : null,
      assetCategories: Array.isArray(result.assetCategories) ? result.assetCategories : [],
    });
  }, [mode]);
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    refresh()
      .catch((cause: unknown) => { if (active) setError(toERPUserMessage(cause, "Data belum dapat dimuat.")); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [refresh]);

  const restock = async (item: InventoryItem) => {
    const quantity = Math.floor(Number(restockQty[item.id] || "0"));
    if (quantity < 1) { setError("Isi jumlah restock minimal 1."); return; }
    setBusy(true); setError(""); setNotice("");
    try {
      await requestGa("/api/ga/stock-adjustments", {
        method: "POST",
        body: JSON.stringify({
          itemId: item.id,
          delta: quantity,
          reason: "Restock pengadaan",
          clientRequestId: crypto.randomUUID(),
        }),
      });
      setRestockQty((current) => ({ ...current, [item.id]: "" }));
      setNotice(`Stok ${item.name} ditambah ${quantity}.`);
      await refresh();
    } catch (cause: unknown) {
      setError(toERPUserMessage(cause, "Mutasi stok belum dapat dicatat."));
    } finally { setBusy(false); }
  };

  const openFleet = (action: "create" | "update" | "opname", item?: Facility) => {
    setError(""); setNotice("");
    setFleetDraft({ action, id: item?.id, categoryReferenceId: item?.category_reference_id || transportCategory || "",
      name: item?.name || "", location: item?.location || "", condition: item?.condition || "Baik", requestId: crypto.randomUUID() });
  };
  const saveFleet = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!fleetDraft) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const { action, id, categoryReferenceId, name, location, condition, requestId } = fleetDraft;
      const payload = action === "opname" ? { action, id, condition, clientRequestId: requestId }
        : { action, ...(id ? { id } : {}), ...(action === "create" ? { categoryReferenceId, assetCode: "AUTO" } : {}),
          name, location, condition, clientRequestId: requestId };
      await requestGa("/api/ga/fleet", { method: "POST", body: JSON.stringify(payload) });
      setFleetDraft(null); setNotice(action === "opname" ? "Pemeriksaan armada tercatat." : "Data armada tersimpan.");
      await refresh();
    } catch (cause: unknown) { setError(toERPUserMessage(cause, "Data armada belum dapat disimpan.")); }
    finally { setBusy(false); }
  };

  if (loading) return <div role="status" className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white p-10 text-sm text-slate-500 dark:border-white/10 dark:bg-slate-900"><Loader2 className="h-4 w-4 animate-spin" /> Memuat data pesantren…</div>;
  if (error && snapshot.inventory.length === 0 && snapshot.facilities.length === 0) return <div role="alert" className="flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-200"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />{error}</div>;

  if (mode === "procurement") {
    const reorder = snapshot.inventory.filter((item) => Number(item.quantity) <= Number(item.minimum_quantity));
    return <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-slate-900">
      <div><h2 className="text-lg font-semibold text-slate-900 dark:text-white">Kebutuhan pengadaan</h2><p className="mt-1 text-sm text-slate-500">Item di atau di bawah stok minimum. Setiap penambahan stok tercatat dalam riwayat inventaris pesantren.</p></div>
      {error && <div role="alert" className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />{error}</div>}
      {notice && <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{notice}</div>}
      <div className="grid gap-3 sm:grid-cols-3"><Metric label="SKU inventaris" value={snapshot.inventory.length} /><Metric label="Perlu restock" value={reorder.length} /><Metric label="Mutasi tercatat" value={snapshot.movementCount ?? "—"} /></div>
      {reorder.length === 0 ? <p className="rounded-xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500 dark:border-white/15">Tidak ada item di bawah stok minimum.</p>
        : <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-white/10"><table className="w-full min-w-[760px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500 dark:bg-white/5"><tr><th className="px-4 py-3">Item</th><th className="px-4 py-3">Lokasi</th><th className="px-4 py-3 text-right">Stok</th><th className="px-4 py-3 text-right">Minimum</th><th className="px-4 py-3">Restock</th></tr></thead><tbody className="divide-y divide-slate-100 dark:divide-white/5">{reorder.map((item) => <tr key={item.id}><td className="px-4 py-3 font-medium">{item.name}<div className="text-xs text-slate-400">{item.item_code} · {item.category}</div></td><td className="px-4 py-3">{item.location}</td><td className="px-4 py-3 text-right tabular-nums">{item.quantity} {item.unit}</td><td className="px-4 py-3 text-right tabular-nums">{item.minimum_quantity}</td><td className="px-4 py-3">{canAdjustStock ? <div className="flex flex-wrap items-center gap-2"><input type="number" min={1} className="w-24 rounded-lg border border-slate-200 px-2 py-1.5 text-sm dark:border-white/10 dark:bg-slate-950" value={restockQty[item.id] || ""} onChange={(event) => setRestockQty((current) => ({ ...current, [item.id]: event.target.value }))} aria-label={`Jumlah restock ${item.name}`} /><button type="button" disabled={busy} onClick={() => void restock(item)} className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50">Catat masuk</button></div> : <span className="text-xs text-slate-500">Akses pencatatan dibatasi</span>}</td></tr>)}</tbody></table></div>}
    </section>;
  }

  if (mode === "fleet") {
    const activeAssets = transportCategory ? transportAssets(snapshot.facilities, transportCategory)
      : snapshot.facilities.filter(item => String(item.status || "").toLowerCase() !== "disposed");
    const actionButton = (item: Facility) => <div className="flex flex-wrap gap-2">
      {item.status === "active" && canManageFleet && <button type="button" onClick={() => openFleet("update", item)} className="inline-flex items-center gap-1 text-sm font-semibold text-emerald-700 dark:text-emerald-300"><Pencil className="h-4 w-4" />Ubah</button>}
      {item.status === "active" && canInspectFleet && <button type="button" onClick={() => openFleet("opname", item)} className="inline-flex items-center gap-1 text-sm font-semibold text-emerald-700 dark:text-emerald-300"><ClipboardCheck className="h-4 w-4" />Periksa</button>}
    </div>;
    const field = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-900";
    return <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-slate-900">
      <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-lg font-semibold text-slate-900 dark:text-white">Aset transportasi & logistik</h2><p className="mt-1 text-sm text-slate-500">Aset terhubung ke kategori Kendaraan atau Logistik pada katalog Facilities.</p></div>
        {canManageFleet && <button type="button" disabled={!snapshot.assetCategories.length} onClick={() => openFleet("create")} className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50"><Plus className="h-4 w-4" />Tambah armada</button>}</div>
      {error && <p role="alert" className="text-sm text-rose-700 dark:text-rose-300">{error}</p>}
      {notice && <p role="status" className="text-sm text-emerald-700 dark:text-emerald-300">{notice}</p>}
      {fleetDraft && <form onSubmit={saveFleet} className="space-y-3 rounded-xl border border-slate-300 p-4 dark:border-slate-700">
        <h3 className="font-semibold">{fleetDraft.action === "create" ? "Daftarkan armada" : fleetDraft.action === "update" ? "Ubah armada" : "Pemeriksaan armada"}</h3>
        {fleetDraft.action !== "opname" && <>
          {fleetDraft.action === "create" && <label className="grid gap-1 text-sm">Kategori<select required className={field} value={fleetDraft.categoryReferenceId} onChange={e => setFleetDraft({ ...fleetDraft, categoryReferenceId: e.target.value })}>
            <option value="">Pilih kategori</option>{fleetAssetCategories(snapshot.assetCategories).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>}
          <label className="grid gap-1 text-sm">Nama armada<input required maxLength={180} className={field} value={fleetDraft.name} onChange={e => setFleetDraft({ ...fleetDraft, name: e.target.value })} /></label>
          <label className="grid gap-1 text-sm">Lokasi<input maxLength={180} className={field} value={fleetDraft.location} onChange={e => setFleetDraft({ ...fleetDraft, location: e.target.value })} /></label>
        </>}
        <label className="grid gap-1 text-sm">Kondisi<select className={field} value={fleetDraft.condition} onChange={e => setFleetDraft({ ...fleetDraft, condition: e.target.value })}>
          {["Baik", "Perlu Servis", "Rusak Berat"].map(c => <option key={c}>{c}</option>)}</select></label>
        <div className="flex gap-3"><button disabled={busy} className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Simpan</button>
          <button type="button" disabled={busy} onClick={() => setFleetDraft(null)} className="text-sm">Batal</button></div>
      </form>}
      <label className="grid gap-1 text-sm">Kategori aset<select value={transportCategory} onChange={e => setTransportCategory(e.target.value)}
        className="rounded-lg border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-900">
        <option value="">Semua kategori transportasi dan logistik</option>
        {fleetAssetCategories(snapshot.assetCategories).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
      </select></label>
      <div className="grid gap-3 sm:grid-cols-2"><Metric label="Aset terdaftar" value={activeAssets.length} /><Metric label="Kondisi selain baik" value={activeAssets.filter((item) => item.condition !== "Baik").length} /></div>
      {activeAssets.length === 0 ? <p className="rounded-xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500 dark:border-white/15">Belum ada aset dalam kategori ini.</p>
        : <>
          <div className="grid gap-3 md:hidden">{activeAssets.map(item => <article key={item.id}
            className="space-y-2 rounded-xl border border-slate-200 p-3 dark:border-white/10">
            <strong>{item.name}</strong><p className="text-xs text-slate-500">{item.asset_code} · {item.category}</p>
            <p className="text-sm">{item.location} · {item.condition}</p>
            {item.custodian && <p className="text-sm text-slate-500">{item.custodian}</p>}
            {actionButton(item)}
          </article>)}</div>
          <div className="hidden overflow-x-auto rounded-xl border border-slate-200 dark:border-white/10 md:block"><table className="w-full text-left text-sm"><thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500 dark:bg-white/5"><tr><th className="px-4 py-3">Aset</th><th className="px-4 py-3">Kategori</th><th className="px-4 py-3">Lokasi / penanggung jawab</th><th className="px-4 py-3">Kondisi</th><th className="px-4 py-3">Tindakan</th></tr></thead><tbody className="divide-y divide-slate-100 dark:divide-white/5">{activeAssets.map((item) => <tr key={item.id}><td className="px-4 py-3 font-medium">{item.name}<div className="text-xs text-slate-400">{item.asset_code}</div></td><td className="px-4 py-3">{item.category}</td><td className="px-4 py-3">{item.location}<div className="text-xs text-slate-400">{item.custodian || "—"}</div></td><td className="px-4 py-3">{item.condition}</td><td className="px-4 py-3">{actionButton(item)}</td></tr>)}</tbody></table></div>
        </>}
    </section>;
  }

  return null;
}

export function GaFleetWorkspace() {
  const { role, user } = useAuth();
  const [section, setSection] = useState("assets");
  if (!canOpenFleet(role, user?.modulePermissions)) return <p role="alert">Akses transportasi dan logistik dibatasi.</p>;
  return <section className="mx-auto max-w-7xl space-y-6">
    <header className="border-b border-slate-200 pb-5 dark:border-slate-800">
      <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">Fleet & Logistics</h1>
      <p className="mt-1 text-sm text-slate-500">Pantau aset kendaraan dan logistik pesantren.</p>
    </header>
    <ERPSectionNavigation label="Bagian Fleet & Logistics" value={section} onChange={setSection}
      items={[{ id: "assets", label: "Aset armada" }, { id: "trips", label: "Perjalanan armada" }, { id: "maintenance", label: "Servis armada" }]}>
      {section === "assets" ? <GaLinkedPanel mode="fleet" canAdjustStock={false} /> : section === "trips" ? <FleetTrips /> : <AssetMaintenance scope="fleet" />}
    </ERPSectionNavigation>
  </section>;
}

function Metric({ label, value }: { label: string; value: number | string }) {
  return <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-white/10 dark:bg-slate-950/50"><div className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</div><div className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">{value}</div></div>;
}

export function SupabaseGeneralAffairManager() {
  const [activeTab, setActiveTab] = useState<Tab>("assets");
  const { role, user } = useAuth();
  const can = (permissionId: string) => isRolePermissionAllowed(role, permissionId, user?.modulePermissions);
  const canReadFacilities = ["Admin", "SuperAdmin"].includes(role) && can("ga.tab.facilities");
  const canReadInventory = ["Admin", "SuperAdmin"].includes(role) && can("ga.tab.inventory");
  const canAdjustStock = can("ga.action.adjust-stock");
  const canUseFacilityOps = can("boarding.tab.facility-ops");
  const canReadFacilityAudits = can("boarding.field.facility-audits");
  const visibleTabs = TABS.filter((tab) => {
    if (tab.id === "master" || tab.id === "assets") return canReadFacilities || canReadInventory;
    if (tab.id === "asset-service") return canReadFacilities;
    if (tab.id === "maintenance") return canUseFacilityOps;
    if (tab.id === "housekeeping") return canUseFacilityOps && canReadFacilityAudits;
    if (tab.id === "booking") return canReadFacilities;
    if (tab.id === "procurement") return can("ga.tab.procurement");
    return false;
  });
  const selectedTab = visibleTabs.some((tab) => tab.id === activeTab) ? activeTab : visibleTabs[0]?.id;
  const activeLabel = visibleTabs.find((tab) => tab.id === selectedTab)?.label || "Sarana & Prasarana";
  if (!selectedTab) return <main className="mx-auto max-w-4xl rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-900 dark:border-amber-400/20 dark:bg-amber-400/10 dark:text-amber-100">Akses tab sarana, fasilitas, dan inventaris belum diberikan kepada akun ini.</main>;
  return <div className="mx-auto max-w-7xl space-y-6">
    <header className="border-b border-slate-200 pb-5 dark:border-slate-800"><h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">Facilities</h1><p className="mt-1 text-sm text-slate-500">{activeLabel} · operasi pesantren.</p></header>
    <ERPSectionNavigation label="Bagian Facilities" value={selectedTab} onChange={(id) => setActiveTab(id as Tab)}
      items={groupERPSections(visibleTabs, { "Data & Aset": ["master", "assets", "asset-service"],
        "Operasional": ["maintenance", "booking", "housekeeping"], "Pengadaan": ["procurement"] })}>
    {selectedTab === "master" ? <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-slate-900"><h2 className="text-lg font-semibold text-slate-900 dark:text-white">Katalog referensi sarana</h2><p className="text-sm text-slate-500">Kategori dan fasilitas di bawah dipakai register aset, inventaris, dan pemesanan.</p>{canReadFacilities && <SupabaseModuleReferenceSettings domains={["facility_resource", "ga_asset_category"]} editable={can("ga.action.manage-assets")} />}{canReadInventory && <SupabaseModuleReferenceSettings domains={["ga_inventory_category", "ga_inventory_unit"]} editable={can("ga.action.manage-inventory")} />}</section>
      : selectedTab === "maintenance" || selectedTab === "housekeeping" ? <Suspense fallback={<div role="status" className="rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-500 dark:border-white/10 dark:bg-slate-900">Memuat tiket & audit fasilitas…</div>}><FacilityOps /></Suspense>
      : selectedTab === "asset-service" ? <AssetMaintenance scope="facilities" />
      : selectedTab === "assets" ? <Suspense fallback={<div role="status" className="rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-500 dark:border-white/10 dark:bg-slate-900">Memuat register aset pesantren…</div>}><AssetsInventory /></Suspense>
      : selectedTab === "booking" ? <Suspense fallback={<div role="status" className="rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-500 dark:border-white/10 dark:bg-slate-900">Memuat pemesanan fasilitas pesantren…</div>}><FacilityBooking /></Suspense>
      : selectedTab === "procurement" ? <div className="space-y-5"><Suspense fallback={<p role="status">Memuat pengadaan…</p>}><Procurement /></Suspense>
        {canReadInventory && <details><summary className="cursor-pointer text-sm font-semibold">Kebutuhan stok dan restock</summary>
          <div className="mt-3"><GaLinkedPanel mode="procurement" canAdjustStock={canAdjustStock} /></div></details>}</div>
      : null}
    </ERPSectionNavigation>
  </div>;
}
