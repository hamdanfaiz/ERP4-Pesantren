import { useCallback, useEffect, useMemo, useState } from "react";
import { getAccessToken } from "../authSession";
import { useAuth } from "../contexts/AuthContext";
import { isRolePermissionAllowed } from "../rbac";
import { pendingMutationIds } from "../utils/pendingMutationId";
import { toERPUserMessage } from "../utils/userMessages";
import { ERPSectionNavigation } from "./ERPSectionNavigation";
import { SupabaseModuleReferenceSettings } from "./SupabaseReferenceCatalogManager";
import { ReportDownloads } from "./ReportDownloads";
import { useReportLetterhead } from "../hooks/useReportLetterhead";
import { kitchenRequirementsExport } from "../lib/kitchenRequirementsExport";
import { addKitchenDays, kitchenMaterialRequirements, kitchenToday } from "../lib/kitchenMaterialRequirements";
import { kitchenAllergens as allergens, kitchenMeals as meals, kitchenMenuExport, kitchenMenuReport } from "../lib/kitchenMenuReport";
import { kitchenProductionExport, kitchenProductionReport } from "../lib/kitchenProductionReport";

type Item = { id: string; item_code: string; name: string; unit: string; quantity: number; minimum_quantity?: number; category?: string };
type Recipe = { id: string; name: string; yield_portions: number; allergens: string[]; allergen_reviewed: boolean; active: boolean };
type Ingredient = { recipe_id: string; item_id: string; quantity: number };
type Plan = { id: string; recipe_id: string; planned_on: string; meal: string; portions: number; status: string };
type Production = { planId: string; actualPortions: number; items: { itemId: string; quantity: number }[]; reason: string; recordedAt: string };
type Reference = { id: string; name: string };
type Snapshot = { inventory: Item[]; archivedInventory: Item[]; recipes: Recipe[]; ingredients: Ingredient[]; plans: Plan[]; categories: Reference[]; units: Reference[]; productions: Production[] };
const empty: Snapshot = { inventory: [], archivedInventory: [], recipes: [], ingredients: [], plans: [], categories: [], units: [], productions: [] };
const sections = [{ id: "plans", label: "Rencana Menu", group: "Operasional" },
  { id: "requirements", label: "Kebutuhan Bahan", group: "Operasional" },
  { id: "production", label: "Produksi & Pemakaian", group: "Operasional" },
  { id: "menu-report", label: "Laporan Menu", group: "Laporan" },
  { id: "production-report", label: "Laporan Pemakaian", group: "Laporan" },
  { id: "recipes", label: "Resep", group: "Referensi" },
  { id: "stock", label: "Stok Bahan", group: "Referensi" }];
const field = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900";
const panel = "space-y-4 rounded-xl border border-slate-200 p-4 dark:border-slate-700";
const button = "rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50";
const newLine = () => ({ itemId: "", quantity: "1" });

async function request(body?: object): Promise<Snapshot> {
  const token = await getAccessToken();
  if (!token) throw new Error("Sesi berakhir. Silakan masuk kembali.");
  const response = await fetch("/api/ga/kitchen", { method: body ? "POST" : "GET", cache: "no-store",
    headers: { Authorization: "Bearer " + token, ...(body ? { "Content-Type": "application/json" } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}) });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || "Data dapur belum dapat diproses.");
  return result;
}

export function GaKitchenWorkspace() {
  const { role, user } = useAuth();
  const letterhead = useReportLetterhead();
  const can = (id: string) => isRolePermissionAllowed(role, id, user?.modulePermissions);
  const [data, setData] = useState<Snapshot>(empty);
  const [section, setSection] = useState("plans");
  const [from, setFrom] = useState(() => kitchenToday(new Date(), user?.tenantTimeZone));
  const [to, setTo] = useState(() => addKitchenDays(from, 6));
  const [menuFrom, setMenuFrom] = useState(from);
  const [menuTo, setMenuTo] = useState(() => addKitchenDays(from, 6));
  const [productionFrom, setProductionFrom] = useState(from), [productionTo, setProductionTo] = useState(() => addKitchenDays(from, 6));
  const productionReport = useMemo(() => kitchenProductionReport({ ...data, inventory: [...data.inventory, ...(data.archivedInventory || [])], productions: data.productions || [] },
    productionFrom, productionTo), [data, productionFrom, productionTo]);
  const menuReport = useMemo(() => kitchenMenuReport(data, menuFrom, menuTo), [data, menuFrom, menuTo]);
  const materialReport = useMemo(() => kitchenMaterialRequirements(data, from, to), [data, from, to]);
  const [reportScope, setReportScope] = useState<"all" | "shortages">("shortages");
  const [refreshedAt, setRefreshedAt] = useState<string | null>(null);
  const menuExport = kitchenMenuExport(menuReport, { from: menuFrom, to: menuTo, refreshedAt, timeZone: user?.tenantTimeZone, letterhead });
  const productionExport = kitchenProductionExport(productionReport, { from: productionFrom, to: productionTo, refreshedAt, timeZone: user?.tenantTimeZone, letterhead });
  const exportTable = kitchenRequirementsExport(materialReport, { from, to, scope: reportScope, refreshedAt, timeZone: user?.tenantTimeZone, letterhead });
  const [loading, setLoading] = useState(true), [busy, setBusy] = useState(false);
  const [error, setError] = useState(""), [notice, setNotice] = useState("");
  const [name, setName] = useState(""), [yieldCount, setYieldCount] = useState("1");
  const [lines, setLines] = useState([newLine()]);
  const [tags, setTags] = useState<string[]>([]), [reviewed, setReviewed] = useState(false);
  const [recipeId, setRecipeId] = useState(""), [date, setDate] = useState("");
  const [meal, setMeal] = useState("lunch"), [portions, setPortions] = useState("1");
  const [stockName, setStockName] = useState(""), [categoryId, setCategoryId] = useState(""), [unitId, setUnitId] = useState("");
  const [initialStock, setInitialStock] = useState("0"), [minimumStock, setMinimumStock] = useState("0");
  const [adjustItem, setAdjustItem] = useState(""), [adjustDelta, setAdjustDelta] = useState(""), [adjustReason, setAdjustReason] = useState("");
  const [candidates, setCandidates] = useState<Item[] | null>(null), [transferItem, setTransferItem] = useState("");
  const [isKitchenConsumable, setIsKitchenConsumable] = useState(false);
  const [transferCategory, setTransferCategory] = useState("");
  const [productionPlan, setProductionPlan] = useState(""), [actualPortions, setActualPortions] = useState("");
  const [actualItems, setActualItems] = useState<Record<string, string>>({}), [productionReason, setProductionReason] = useState("");
  const refresh = useCallback(async () => {
    setRefreshedAt(null);
    const snapshot = await request();
    setData(snapshot);
    setRefreshedAt(new Date().toISOString());
  }, []);
  useEffect(() => {
    let active = true;
    refresh().catch(e => { if (active) setError(toERPUserMessage(e, "Data dapur belum dapat dimuat.")); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [refresh]);
  async function send(payload: Record<string, unknown>) {
    setBusy(true); setError(""); setNotice("");
    try {
      const lease = await pendingMutationIds.acquire("ga:kitchen:" + payload.action,
        { tenantId: user?.tenantId, actorId: user?.uid, payload });
      await request({ requestId: lease.requestId, payload });
      lease.clear();
      if (payload.action === "recipe") { setName(""); setYieldCount("1"); setLines([newLine()]); setTags([]); setReviewed(false); }
      if (payload.action === "plan") { setRecipeId(""); setPortions("1"); }
      if (payload.action === "stock-create") { setStockName(""); setCategoryId(""); setUnitId(""); setInitialStock("0"); setMinimumStock("0"); }
      if (payload.action === "stock-adjust") { setAdjustItem(""); setAdjustDelta(""); setAdjustReason(""); }
      if (payload.action === "stock-transfer") { setCandidates(null); setTransferItem(""); setIsKitchenConsumable(false); setTransferCategory(""); }
      if (payload.action === "produce-actual") { setProductionPlan(""); setActualItems({}); setProductionReason(""); }
      setNotice("Perubahan berhasil disimpan.");
      await refresh();
    } catch (e) { setError(toERPUserMessage(e, "Perubahan dapur belum dapat disimpan.")); }
    finally { setBusy(false); }
  }
  const positive = (v: string) => /^\d+$/.test(v) && Number(v) >= 1 && Number(v) <= 1000000;
  function saveRecipe() {
    if (!name.trim() || !positive(yieldCount) || lines.some(l => !l.itemId || !positive(l.quantity))
      || new Set(lines.map(l => l.itemId)).size !== lines.length) {
      setError("Lengkapi nama, hasil resep, dan bahan yang berbeda dengan jumlah positif."); return;
    }
    void send({ action: "recipe", name: name.trim(), yield: Number(yieldCount), allergens: tags, reviewed,
      ingredients: lines.map(l => ({ itemId: l.itemId, quantity: Number(l.quantity) })) });
  }
  function savePlan() {
    if (!recipeId || !date || !positive(portions)) { setError("Pilih resep, tanggal, dan jumlah porsi."); return; }
    void send({ action: "plan", recipeId, date, meal, portions: Number(portions) });
  }
  const recipe = (id: string) => data.recipes.find(r => r.id === id);
  const item = (id: string) => data.inventory.find(i => i.id === id);
  const requirements = (p: Plan) => {
    const r = recipe(p.recipe_id);
    const batches = r ? Math.ceil(p.portions / r.yield_portions) : 0;
    return data.ingredients.filter(i => i.recipe_id === p.recipe_id).map(i => ({
      id: i.item_id, name: item(i.item_id)?.name || "Bahan diarsipkan", unit: item(i.item_id)?.unit || "",
      quantity: i.quantity * batches, available: item(i.item_id)?.quantity ?? 0,
    }));
  };
  function openProduction(p: Plan) {
    setError(""); setNotice(""); setProductionPlan(p.id); setActualPortions(String(p.portions));
    setActualItems(Object.fromEntries(requirements(p).map(i => [i.id, String(i.quantity)]))); setProductionReason("");
  }
  const updateLine = (index: number, patch: Partial<ReturnType<typeof newLine>>) =>
    setLines(old => old.map((line, i) => i === index ? { ...line, ...patch } : line));
  if (loading) return <p role="status">Memuat data dapur…</p>;
  return <section className="min-w-0 space-y-4">
    <ERPSectionNavigation label="Kitchen" items={sections} value={section}
      onChange={id => { setSection(id); setError(""); setNotice(""); }}>
    {error && <p role="alert" className="rounded-lg bg-rose-100 p-3 text-sm text-rose-900">{error}</p>}
    {notice && <p role="status" className="rounded-lg bg-emerald-100 p-3 text-sm text-emerald-900">{notice}</p>}
    {section === "stock" && <>
      <div className={panel}><h2 className="font-semibold">Persediaan bahan dapur</h2>
        {!data.inventory.length && <p className="text-sm text-slate-500">Belum ada bahan dapur.</p>}
        {data.inventory.map(i => {
          const minimum = i.minimum_quantity ?? 0;
          const stockState = i.quantity <= 0 ? "Habis" : minimum > 0 && i.quantity <= minimum ? "Menipis" : "Cukup";
          const stockTone = stockState === "Habis" ? "border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200"
            : stockState === "Menipis" ? "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200"
              : "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200";
          return <div key={i.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3 dark:border-slate-700">
            <span className="min-w-0"><span className="block font-medium">{i.name}</span><small className="text-slate-500">{i.item_code} · {i.category || "Kategori belum tersedia"} · Minimum {minimum} {i.unit}</small></span>
            <span aria-label={`Stok ${stockState}: ${i.quantity} ${i.unit}`} className={`shrink-0 rounded-full border px-2.5 py-1 text-xs font-semibold ${stockTone}`}>
              {i.quantity} {i.unit} · {stockState}
            </span>
          </div>;
        })}
      </div>
      {can("ga.action.manage-kitchen") && <>
        <SupabaseModuleReferenceSettings domains={["kitchen_inventory_category"]} label="Pengaturan kategori bahan Kitchen" />
        <form className={panel} onSubmit={e => {
          e.preventDefault();
          if (!stockName.trim() || !categoryId || !unitId || !/^\d+$/.test(initialStock) || !/^\d+$/.test(minimumStock)) { setError("Lengkapi data bahan dan jumlah stok."); return; }
          void send({ action: "stock-create", item: { action: "create", name: stockName.trim(), categoryReferenceId: categoryId, unitReferenceId: unitId,
            initialQuantity: initialStock, minimumQuantity: minimumStock, unitCost: "0", location: "" } });
        }}>
          <h2 className="font-semibold">Tambah bahan dapur</h2>
          <label className="grid gap-1 text-sm">Nama bahan<input required maxLength={180} className={field} value={stockName} onChange={e => setStockName(e.target.value)} /></label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1 text-sm">Kategori<select required className={field} value={categoryId} onChange={e => setCategoryId(e.target.value)}><option value="">Pilih kategori</option>{data.categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
            <label className="grid gap-1 text-sm">Satuan<select required className={field} value={unitId} onChange={e => setUnitId(e.target.value)}><option value="">Pilih satuan</option>{data.units.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}</select></label>
            <label className="grid gap-1 text-sm">Stok awal<input required type="number" min={0} max={2147483647} className={field} value={initialStock} onChange={e => setInitialStock(e.target.value)} /></label>
            <label className="grid gap-1 text-sm">Stok minimum<input required type="number" min={0} max={2147483647} className={field} value={minimumStock} onChange={e => setMinimumStock(e.target.value)} /></label>
          </div><button className={button} disabled={busy}>Simpan bahan</button>
        </form>
        {can("ga.tab.inventory") && can("ga.action.manage-inventory") && <div className={panel}>
          <h2 className="font-semibold">Pindahkan bahan dari Facilities</h2>
          <p className="text-sm text-slate-500">Pilih hanya bahan habis pakai dapur. Peralatan dapur tetap tercatat di Facilities.</p>
          {!candidates ? <button type="button" className={button} disabled={busy} onClick={() => {
            setError(""); void getAccessToken().then(async token => {
              if (!token) throw new Error("Sesi berakhir. Silakan masuk kembali.");
              const response = await fetch("/api/ga/kitchen/transfer-candidates", { cache: "no-store", headers: { Authorization: "Bearer " + token } });
              const body = await response.json(); if (!response.ok) throw new Error(body.error || "Daftar barang belum tersedia.");
              setCandidates(Array.isArray(body.records) ? body.records : []);
            }).catch(cause => setError(toERPUserMessage(cause, "Daftar barang belum tersedia.")));
          }}>Tampilkan barang Facilities</button> : <>
            <select aria-label="Barang Facilities" className={field} value={transferItem} onChange={e => { setTransferItem(e.target.value); setIsKitchenConsumable(false); }}>
              <option value="">Pilih bahan habis pakai</option>{candidates.map(i => <option key={i.id} value={i.id}>{i.item_code} · {i.name} · {i.category || "Tanpa kategori"} · {i.quantity} {i.unit}</option>)}
            </select>
            {transferItem && <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={isKitchenConsumable}
              onChange={e => setIsKitchenConsumable(e.target.checked)} />Barang ini bahan makanan atau bahan habis pakai dapur. Peralatan dapur tetap di Facilities.</label>}
            {transferItem && <label className="grid gap-1 text-sm">Kategori bahan Kitchen
              <select className={field} value={transferCategory} onChange={e => setTransferCategory(e.target.value)}>
                <option value="">Pilih kategori bahan</option>{data.categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </label>}
            <button type="button" className={button} disabled={!transferItem || !isKitchenConsumable || !transferCategory || busy} onClick={() => {
              if (window.confirm("Pindahkan bahan dan saldo stoknya ke Kitchen? Riwayat tetap tersimpan.")) void send({ action: "stock-transfer", itemId: transferItem, categoryId: transferCategory, classification: "kitchen-consumable" });
            }}>Pindahkan ke Kitchen</button>
          </>}
        </div>}
        <form className={panel} onSubmit={e => {
          e.preventDefault(); const delta = Number(adjustDelta);
          if (!adjustItem || !Number.isSafeInteger(delta) || !delta || !adjustReason.trim()) { setError("Pilih bahan, jumlah mutasi, dan alasan."); return; }
          void send({ action: "stock-adjust", item: { itemId: adjustItem, delta, reason: adjustReason.trim() } });
        }}>
          <h2 className="font-semibold">Mutasi stok bahan</h2>
          <label className="grid gap-1 text-sm">Bahan<select required className={field} value={adjustItem} onChange={e => setAdjustItem(e.target.value)}><option value="">Pilih bahan</option>{data.inventory.map(i => <option key={i.id} value={i.id}>{i.name} · {i.unit}</option>)}</select></label>
          <label className="grid gap-1 text-sm">Jumlah masuk (+) atau keluar (−)<input required type="number" className={field} value={adjustDelta} onChange={e => setAdjustDelta(e.target.value)} /></label>
          <label className="grid gap-1 text-sm">Alasan<input required maxLength={1000} className={field} value={adjustReason} onChange={e => setAdjustReason(e.target.value)} /></label>
          <button className={button} disabled={busy}>Catat mutasi</button>
        </form>
      </>}
    </>}
    {section === "recipes" && <>
      {can("ga.action.manage-kitchen") && <form className={panel} onSubmit={e => { e.preventDefault(); saveRecipe(); }}>
        <h2 className="font-semibold">Tambah resep</h2>
        <label className="grid gap-1 text-sm">Nama resep<input required maxLength={180} className={field} value={name} onChange={e => setName(e.target.value)} /></label>
        <label className="grid gap-1 text-sm">Hasil per resep (porsi)<input className={field} type="number" min={1} max={1000000} value={yieldCount} onChange={e => setYieldCount(e.target.value)} /></label>
        <h3 className="text-sm font-semibold">Bahan per resep</h3>
        {lines.map((line, index) => <div key={index} className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_8rem_auto]">
          <select aria-label={"Bahan " + (index + 1)} className={field} value={line.itemId} onChange={e => updateLine(index, { itemId: e.target.value })}>
            <option value="">Pilih bahan inventaris</option>{data.inventory.map(i => <option key={i.id} value={i.id}>{i.item_code} · {i.name} ({i.unit})</option>)}
          </select>
          <input aria-label={"Jumlah bahan " + (index + 1)} className={field} type="number" min={1} max={1000000} value={line.quantity} onChange={e => updateLine(index, { quantity: e.target.value })} />
          <button type="button" disabled={lines.length === 1} onClick={() => setLines(old => old.filter((_, i) => i !== index))} className="text-sm text-rose-700 disabled:opacity-40 dark:text-rose-300">Hapus</button>
        </div>)}
        <button type="button" disabled={lines.length >= 100} onClick={() => setLines(old => [...old, newLine()])} className="text-sm font-semibold text-emerald-700 dark:text-emerald-300">+ Tambah bahan</button>
        <fieldset className="space-y-2"><legend className="text-sm font-semibold">Alergen yang diketahui</legend>
          <div className="flex flex-wrap gap-3">{Object.entries(allergens).map(([id, label]) => <label key={id} className="flex items-center gap-1 text-sm">
            <input type="checkbox" checked={tags.includes(id)} onChange={e => setTags(old => e.target.checked ? [...old, id] : old.filter(t => t !== id))} />{label}</label>)}</div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={reviewed} onChange={e => setReviewed(e.target.checked)} />Bahan dan alergen sudah ditinjau</label>
        </fieldset>
        <button className={button} disabled={busy}>Simpan resep</button>
      </form>}
      <div className={panel}><h2 className="font-semibold">Daftar resep</h2>
        {!data.recipes.length && <p className="text-sm text-slate-500">Belum ada resep.</p>}
        {data.recipes.map(r => <article key={r.id} className="border-t border-slate-200 pt-3 dark:border-slate-700">
          <h3 className="font-medium">{r.name} · {r.yield_portions} porsi</h3>
          <p className="text-sm text-slate-500">{r.allergen_reviewed ? "Alergen ditinjau" : "Alergen belum ditinjau"} · {r.allergens.map(a => allergens[a] || a).join(", ") || "Tidak ada yang dicatat"}</p>
          <ul className="mt-1 text-sm">{data.ingredients.filter(i => i.recipe_id === r.id).map(i => <li key={i.item_id}>{item(i.item_id)?.name || "Bahan diarsipkan"} · {i.quantity} {item(i.item_id)?.unit}</li>)}</ul>
          {r.active && can("ga.action.manage-kitchen") && <button type="button" disabled={busy} className="mt-2 text-sm text-rose-700 dark:text-rose-300"
            onClick={() => { if (window.confirm("Arsipkan resep ini? Rencana yang sudah dibuat tetap tersimpan.")) void send({ action: "archive", recipeId: r.id }); }}>Arsipkan resep</button>}
          {!r.active && <p className="text-xs text-slate-500">Diarsipkan</p>}
        </article>)}
      </div>
    </>}
    {section === "production-report" && <div className={panel}>
      <h2 className="font-semibold">Laporan pemakaian bahan</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1 text-sm">Dari tanggal<input type="date" className={field} value={productionFrom} onChange={e => setProductionFrom(e.target.value)} /></label>
        <label className="grid gap-1 text-sm">Sampai tanggal<input type="date" className={field} value={productionTo} onChange={e => setProductionTo(e.target.value)} /></label>
      </div>
      {!productionReport.validRange ? <p role="alert">Pilih rentang tanggal yang valid.</p> : <>
        {!!productionReport.issues.length && <div role="alert" className="text-amber-700 dark:text-amber-300">
          <p>Lengkapi data produksi sebelum mengunduh laporan.</p><ul className="list-disc pl-5">{productionReport.issues.map(issue => <li key={issue}>{issue}</li>)}</ul>
        </div>}
        {!productionReport.rows.length && <p className="text-sm text-slate-500">Belum ada produksi pada rentang ini.</p>}
        {productionExport && <ReportDownloads table={productionExport} filename={"pemakaian-kitchen-" + productionFrom + "-" + productionTo} printable />}
        {productionReport.rows.map(row => <article key={row.id} className="space-y-3 border-t border-slate-200 pt-3 dark:border-slate-700">
          <h3 className="font-medium">{row.recipe} · {row.date} · {meals[row.meal]}</h3>
          <p className="text-sm">Porsi rencana {row.planned} · aktual {row.actual ?? "belum tercatat"}</p>
          {row.actual !== null && <div className="grid max-w-xl gap-1 text-xs" aria-label="Perbandingan porsi">
            {[["Rencana", row.planned], ["Aktual", row.actual]].map(([label, value]) => <div key={String(label)} className="grid grid-cols-[5rem_1fr_4rem] items-center gap-2">
              <span>{label}</span><div className="h-2 overflow-hidden rounded bg-slate-200 dark:bg-slate-700"><div className={"h-full rounded " + (label === "Aktual" ? "bg-emerald-500" : "bg-slate-500")}
                style={{ width: `${Number(value) / Math.max(row.planned, row.actual || 0) * 100}%` }} /></div><span>{value}</span>
            </div>)}
          </div>}
          <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="text-slate-500">
            <th className="p-2">Bahan</th><th className="p-2">Rencana</th><th className="p-2">Aktual</th><th className="p-2">Selisih</th>
          </tr></thead><tbody>{row.items.map(i => <tr key={i.id} className="border-t border-slate-200 dark:border-slate-700">
            <td className="p-2">{i.name} · {i.unit}</td><td className="p-2">{i.planned}</td><td className="p-2">{i.actual ?? "Belum tercatat"}</td>
            <td className="p-2">{i.variance === null ? "—" : i.variance > 0 ? "+" + i.variance : i.variance}</td>
          </tr>)}</tbody></table></div>
          {row.reason && <p className="text-sm">Alasan selisih · {row.reason}</p>}
        </article>)}
      </>}
    </div>}
    {section === "menu-report" && <>
      <div className={panel}>
        <h2 className="font-semibold">Laporan jadwal menu</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="grid gap-1 text-sm">Dari tanggal<input type="date" className={field} value={menuFrom} onChange={e => setMenuFrom(e.target.value)} /></label>
          <label className="grid gap-1 text-sm">Sampai tanggal<input type="date" className={field} value={menuTo} onChange={e => setMenuTo(e.target.value)} /></label>
        </div>
        {!menuReport.validRange ? <p role="alert" className="text-sm text-rose-700 dark:text-rose-300">Pilih rentang tanggal yang valid.</p> : <>
          {!!menuReport.issues.length && <div role="alert" className="text-sm text-rose-700 dark:text-rose-300"><p>Lengkapi rencana sebelum mencetak laporan.</p>
            <ul className="list-disc pl-5">{menuReport.issues.map(issue => <li key={issue}>{issue}</li>)}</ul></div>}
          {!menuReport.rows.length && <p className="text-sm text-slate-500">Belum ada menu pada rentang ini.</p>}
          {menuExport && <ReportDownloads table={menuExport} filename={"jadwal-menu-kitchen-" + menuFrom + "-" + menuTo} printable />}
          {menuReport.rows.map(row => <article key={row.id} className="border-t border-slate-200 pt-3 dark:border-slate-700">
            <h3 className="font-medium">{row.recipe} · {row.portions} porsi</h3>
            <p className="text-sm">{row.date} · {meals[row.meal]} · {row.status}</p>
            <p className={"text-sm " + (row.reviewed ? "text-slate-500 dark:text-slate-400" : "text-amber-700 dark:text-amber-300")}>Alergen · {row.allergenText}</p>
          </article>)}
        </>}
      </div>
    </>}
    {section === "plans" && <>
      {can("ga.action.plan-kitchen") && <form className={panel} onSubmit={e => { e.preventDefault(); savePlan(); }}>
        <h2 className="font-semibold">Susun rencana menu</h2>
        <label className="grid gap-1 text-sm">Resep<select className={field} value={recipeId} onChange={e => setRecipeId(e.target.value)}>
          <option value="">Pilih resep</option>{data.recipes.filter(r => r.active).map(r => <option key={r.id} value={r.id}>{r.name}</option>)}</select></label>
        {!data.recipes.some(r => r.active) && <p className="text-sm text-slate-500">Tambahkan resep aktif di bagian Resep & Bahan terlebih dahulu.</p>}
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="grid gap-1 text-sm">Tanggal<input type="date" className={field} value={date} onChange={e => setDate(e.target.value)} /></label>
          <label className="grid gap-1 text-sm">Waktu makan<select className={field} value={meal} onChange={e => setMeal(e.target.value)}>{Object.entries(meals).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
          <label className="grid gap-1 text-sm">Porsi<input type="number" min={1} max={1000000} className={field} value={portions} onChange={e => setPortions(e.target.value)} /></label>
        </div><button className={button} disabled={busy}>Simpan rencana</button>
      </form>}
      <div className={panel}><h2 className="font-semibold">Jadwal menu</h2>
        {!data.plans.length && <p className="text-sm text-slate-500">Belum ada rencana menu.</p>}
        {data.plans.map(p => <article key={p.id} className="border-t border-slate-200 pt-3 dark:border-slate-700">
          <p className="font-medium">{recipe(p.recipe_id)?.name || "Resep"} · {p.portions} porsi</p>
          <p className="text-sm text-slate-500">{p.planned_on} · {meals[p.meal]} · {p.status === "planned" ? "Direncanakan" : p.status === "produced" ? "Diproduksi" : "Dibatalkan"}</p>
          {p.status === "planned" && can("ga.action.plan-kitchen") && <button type="button" disabled={busy} className="mt-2 text-sm text-rose-700 dark:text-rose-300"
            onClick={() => { if (window.confirm("Batalkan rencana ini?")) void send({ action: "cancel", planId: p.id }); }}>Batalkan rencana</button>}
        </article>)}
      </div>
    </>}
    {section === "requirements" && <div className={panel}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">Rekap kebutuhan bahan</h2>
        <button type="button" className={button} disabled={busy} onClick={async () => {
          setBusy(true); setError("");
          try { await refresh(); } catch (e) { setError(toERPUserMessage(e, "Data dapur belum dapat dimuat.")); }
          finally { setBusy(false); }
        }}>Muat ulang stok</button>
      </div>
      <p className="text-sm text-slate-500">Kebutuhan dari rencana yang belum diproduksi dibandingkan dengan stok Kitchen saat ini.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1 text-sm">Dari tanggal<input type="date" className={field} value={from} onChange={e => setFrom(e.target.value)} /></label>
        <label className="grid gap-1 text-sm">Sampai tanggal<input type="date" className={field} value={to} onChange={e => setTo(e.target.value)} /></label>
      </div>
      {!materialReport.validRange ? <p role="alert" className="text-sm text-rose-700 dark:text-rose-300">Pilih rentang tanggal yang valid.</p> : <>
        <p className="text-sm font-medium" role="status">{materialReport.planCount} rencana · {materialReport.rows.length} bahan</p>
        {!!materialReport.issues.length && <div role="alert" className="rounded-lg bg-amber-100 p-3 text-sm text-amber-950">
          <p>Rekap belum lengkap. Periksa rencana atau stok berikut.</p>
          <ul className="list-disc pl-5">{materialReport.issues.map(issue => <li key={issue}>{issue}</li>)}</ul>
        </div>}
        {!materialReport.rows.length && <p className="text-sm text-slate-500">Belum ada kebutuhan bahan untuk rentang ini.</p>}
        {!!materialReport.rows.length && <div className="space-y-2 rounded-lg border border-slate-200 p-3 dark:border-slate-700">
          <label className="grid gap-1 text-sm">Isi laporan
            <select className={field} value={reportScope} onChange={e => setReportScope(e.target.value as "all" | "shortages")}>
              <option value="shortages">Kekurangan untuk pembelian</option><option value="all">Semua kebutuhan bahan</option>
            </select>
          </label>
          {exportTable ? <ReportDownloads table={exportTable} filename={"kebutuhan-kitchen-" + from + "-" + to} printable />
            : <p className="text-sm text-slate-500">{materialReport.issues.length || !refreshedAt
              ? "Muat ulang dan lengkapi data sebelum mencetak laporan." : "Tidak ada kekurangan bahan untuk dicetak."}</p>}
        </div>}
        {materialReport.rows.map(row => <article key={row.id} className="space-y-1 border-t border-slate-200 pt-3 dark:border-slate-700">
          <h3 className="font-medium">{row.name} {row.code && <small className="text-slate-500">· {row.code}</small>}</h3>
          <p className="text-sm">Kebutuhan {row.required} {row.unit} · Stok {row.available === null ? "belum diketahui" : row.available + " " + row.unit}</p>
          <p className={"text-sm font-semibold " + (row.shortage !== null && row.shortage > 0 ? "text-rose-700 dark:text-rose-300" : "text-slate-500")}>
            {row.shortage === null ? "Kekurangan belum dapat dihitung" : row.shortage > 0 ? "Kurang " + row.shortage + " " + row.unit : "Stok mencukupi"}
          </p>
          <details className="text-sm"><summary className="cursor-pointer">Rincian per rencana</summary>
            <ul className="mt-1 list-disc pl-5">{row.plans.map(plan => <li key={plan.id}>{plan.date} · {meals[plan.meal] || plan.meal} · {plan.recipe} · {plan.quantity} {row.unit}</li>)}</ul>
          </details>
        </article>)}
      </>}
    </div>}
    {section === "production" && <div className={panel}><h2 className="font-semibold">Produksi & pemakaian bahan</h2>
        <p className="text-sm text-slate-500">Catat hasil dan pemakaian aktual. Stok berkurang sesuai bahan yang digunakan.</p>
      {!data.plans.length && <p className="text-sm text-slate-500">Belum ada rencana menu.</p>}
        {data.plans.map(p => {
          const required = requirements(p), production = data.productions?.find(x => x.planId === p.id);
          const validItems = required.length > 0 && required.every(i => /^\d+$/.test(actualItems[i.id] ?? "") && Number(actualItems[i.id]) <= 2147483647)
            && required.some(i => Number(actualItems[i.id]) > 0);
          const variance = Number(actualPortions) !== p.portions || required.some(i => Number(actualItems[i.id]) !== i.quantity);
          return <article key={p.id} className="space-y-2 border-t border-slate-200 pt-3 dark:border-slate-700">
        <h3 className="font-medium">{recipe(p.recipe_id)?.name || "Resep"} · {p.planned_on} · {p.portions} porsi</h3>
        <ul className="text-sm">{requirements(p).map(i => <li key={i.id}>{i.name} · {i.quantity} {i.unit}
          {p.status === "planned" && <span className={i.available < i.quantity ? "text-rose-700 dark:text-rose-300" : "text-slate-500"}> · stok {i.available}</span>}</li>)}</ul>
          {p.status === "planned" && can("ga.action.produce-kitchen") && can("ga.action.adjust-stock") && (productionPlan !== p.id
            ? <button type="button" className={button} disabled={busy} onClick={() => openProduction(p)}>Catat produksi</button>
            : <form className={panel} onSubmit={e => {
              e.preventDefault();
              if (!positive(actualPortions) || !validItems || (variance && !productionReason.trim())) return;
              void send({ action: "produce-actual", planId: p.id, actualPortions: Number(actualPortions),
                items: required.map(i => ({ itemId: i.id, quantity: Number(actualItems[i.id]) })), reason: productionReason.trim() });
            }}>
              <label className="grid gap-1 text-sm">Porsi aktual<input className={field} type="number" required min={1} max={1000000} step={1}
                value={actualPortions} onChange={e => setActualPortions(e.target.value)} /></label>
              {required.map(i => <label key={i.id} className="grid gap-1 text-sm">{i.name} · rencana {i.quantity} {i.unit} · stok {i.available}
                <input className={field} type="number" required min={0} max={2147483647} step={1} value={actualItems[i.id] ?? ""}
                  onChange={e => setActualItems(old => ({ ...old, [i.id]: e.target.value }))} />
                {Number(actualItems[i.id]) > i.available && <span className="text-rose-700 dark:text-rose-300">Stok tidak mencukupi.</span>}
              </label>)}
              <label className="grid gap-1 text-sm">Alasan selisih{variance ? " (wajib)" : " (opsional)"}
                <textarea className={field} required={variance} maxLength={1000} value={productionReason} onChange={e => setProductionReason(e.target.value)} />
              </label>
              <div className="flex flex-wrap gap-2"><button className={button} disabled={busy || !positive(actualPortions) || !validItems
                || (variance && !productionReason.trim()) || required.some(i => Number(actualItems[i.id]) > i.available)}>Simpan produksi</button>
                <button type="button" className={field + " !w-auto"} disabled={busy} onClick={() => setProductionPlan("")}>Batal</button></div>
            </form>)}
          {production && <div className="text-sm"><p>Porsi aktual · {production.actualPortions}</p>
            <ul>{production.items.map(i => <li key={i.itemId}>{item(i.itemId)?.name || "Bahan diarsipkan"} · {i.quantity} {item(i.itemId)?.unit || ""}</li>)}</ul>
            {production.reason && <p>Alasan selisih · {production.reason}</p>}</div>}
        {p.status !== "planned" && <p className="text-sm text-slate-500">{p.status === "produced" ? "Produksi tercatat" : "Dibatalkan"}</p>}
        </article>; })}
    </div>}
    </ERPSectionNavigation>
  </section>;
}
