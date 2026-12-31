import { toERPUserMessage } from "../utils/userMessages";
import { publicRuntimeConfigValue } from "../runtimeConfig";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Activity, CheckCircle2, Clock3, Loader2, Package, Plus, RefreshCw, Search, ShoppingBag, ShoppingCart, Store, Truck, X } from "lucide-react";
import { ERPSectionNavigation, groupERPSections } from "../components/ERPSectionNavigation";
import { SupabaseModuleReferenceSettings } from "../components/SupabaseReferenceCatalogManager";
import { getAccessToken } from "../authSession";
import { useAuth } from "../contexts/AuthContext";
import { pendingMutationIds } from "../utils/pendingMutationId";
import { isRolePermissionAllowed, type UserRole } from "../rbac";

type Product = { id: string; sku: string; name: string; category: string; price: number | null; stock: number | null; seller: string; image: string; status: string };
type OrderLine = { id: string; product_id: string | null; product_sku_snapshot: string; product_name_snapshot: string; product_category_code_snapshot: string | null; product_category_name_snapshot: string | null; quantity: number; unit_price: number | null; line_total: number | null };
type Order = { id: string; customer: string; type: string; status: string; total: number | null; items: number | null; date: string; lines: OrderLine[]; source_system?: string; legacy_date_known?: boolean };
type PublicOrderRequest = { id: string; customer: string; phone: string; consentAt: string; consentVersion: string; status: string; total: number | null; items: number | null; date: string; acceptedOrderId: string | null; lines: OrderLine[] };
type Movement = { id: string; product_id: string; productName: string; quantity_delta: number; balance_after: number; reason: string; created_at: string };
type ReferenceChoice = { id: string; code: string; name: string; description: string };
type CategorySalesMetric = { categoryCode: string | null; categoryName: string; units: number; total: number; orderCount: number };
type DailyOrderDateComparison = { businessDate: string; currentStart: string; currentEnd: string; previousStart: string; previousEnd: string; current: { orderCount: number; orderValue: number | null }; previous: { orderCount: number; orderValue: number | null }; currentDaily: Array<{ date: string; orderCount: number; orderValue: number | null }> };
type Snapshot = { products: Product[]; orders: Order[]; publicOrderRequests: PublicOrderRequest[]; movements: Movement[]; productCategories: ReferenceChoice[]; analytics?: { completedOrders: number | null; completedOrderValue: number | null; averageCompletedOrderValue: number | null; salesByCategory: CategorySalesMetric[] | null; dailyOrderDateComparison: DailyOrderDateComparison | null; pendingOrders: number | null; activeStockValue: number | null; publicStore?: { sessions: number; convertedSessions: number; conversionRate: number; startDate: string; endDate: string } | null } | null };
type Tab = "storefront" | "orders" | "inventory" | "analytics";
const EMPTY: Snapshot = { products: [], orders: [], publicOrderRequests: [], movements: [], productCategories: [] };
const FIELD = "mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-pink-500 focus:ring-2 focus:ring-pink-100 dark:border-white/10 dark:bg-slate-950 dark:text-slate-100";
const LABEL = "block text-sm font-medium text-slate-700 dark:text-slate-300";
const BUTTON = "inline-flex items-center justify-center gap-2 rounded-xl bg-pink-700 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-pink-800 disabled:cursor-not-allowed disabled:opacity-50";
const OUTLINE = "inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50 dark:border-white/10 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-white/5";
const TABS: Array<{ id: Tab; label: string; icon: React.ReactNode }> = [
  { id: "storefront", label: "Etalase", icon: <Store className="h-4 w-4" /> },
  { id: "orders", label: "Pesanan", icon: <ShoppingBag className="h-4 w-4" /> },
  { id: "inventory", label: "Inventaris", icon: <Package className="h-4 w-4" /> },
  { id: "analytics", label: "Ringkasan", icon: <Activity className="h-4 w-4" /> },
];
function money(value: number) { return new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(Number(value) || 0); }
function statusLabel(status: string) { return ({ pending: "Menunggu", processing: "Diproses", ready_to_ship: "Siap dikirim", delivered: "Selesai", cancelled: "Dibatalkan" } as Record<string, string>)[status] || status; }
function nextStatuses(status: string) { return status === "pending" ? ["processing", "cancelled"] : status === "processing" ? ["ready_to_ship", "cancelled"] : status === "ready_to_ship" ? ["delivered"] : []; }

async function runIdempotentMarketplaceMutation<T>(operation: string, tenantId: string, actorId: string, payload: unknown, send: (clientRequestId: string) => Promise<T>): Promise<T> {
  const lease = await pendingMutationIds.acquire(`marketplace:${operation}`, { tenantId, actorId, payload });
  const result = await send(lease.requestId);
  lease.clear();
  return result;
}

async function requestMarketplace(path: string, init: RequestInit = {}) {
  const token = await getAccessToken();
  if (!token) throw new Error("Sesi Anda telah berakhir. Silakan masuk kembali.");
  const headers = new Headers(init.headers || {}); headers.set("Authorization", "Bearer " + token); headers.set("Accept", "application/json");
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  const response = await fetch(path, { ...init, headers, cache: "no-store" });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || "Layanan Marketplace belum dapat diproses.");
  return result;
}
const emptyProduct = () => ({ id: "", sku: "AUTO", name: "", categoryReferenceId: "", price: "0", initialStock: "0", seller: "Koperasi", imageLabel: "📦" });

export function SupabaseMarketplaceManager() {
  const { user, role } = useAuth();
  const [snapshot, setSnapshot] = useState<Snapshot>(EMPTY);
  const [tab, setTab] = useState<Tab>("storefront");
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("All");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [cart, setCart] = useState<Record<string, number>>({});
  const [customer, setCustomer] = useState({ name: "", type: "Parent" });
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [productModal, setProductModal] = useState(false);
  const [productDraft, setProductDraft] = useState(emptyProduct());
  const [stockDraft, setStockDraft] = useState<Record<string, { delta: string; reason: string }>>({});
  const can = (permissionId: string) => isRolePermissionAllowed(role as UserRole, permissionId, user?.modulePermissions);
  const canManage = ["Admin", "SuperAdmin"].includes(role) && user?.modulePermissions?.marketplace !== false;
  const visibleTabs = TABS.filter((item) => can(`marketplace.tab.${item.id}`)
    && (item.id !== "storefront" && item.id !== "inventory" || can("marketplace.field.product-catalog"))
    && (item.id !== "analytics" || can("marketplace.field.analytics-metrics")));
  const effectiveTab = visibleTabs.some((item) => item.id === tab) ? tab : (visibleTabs[0]?.id || "storefront");
  const canManageProducts = can("marketplace.action.manage-products");
  const canAdjustStock = can("marketplace.action.adjust-stock");
  const canCreateOrder = can("marketplace.action.create-order");
  const canTransitionOrder = can("marketplace.action.transition-order");
  const canReadPrices = can("marketplace.field.product-prices");
  const canReadStock = can("marketplace.field.stock-balances");
  const canReadOrderIdentities = can("marketplace.field.order-identities");
  const canReadOrderValues = can("marketplace.field.order-values");
  const canReadOrderItems = can("marketplace.field.order-items");
  const canReadOrderStatus = can("marketplace.field.order-status");
  const canReadMovements = can("marketplace.field.inventory-movements");
  const editingProduct = Boolean(productDraft.id);

  const refresh = useCallback(async () => {
    setLoading(true); setError("");
    try { setSnapshot({ ...EMPTY, ...(await requestMarketplace(`/api/marketplace/snapshot?view=${effectiveTab}`)) }); }
    catch (cause: any) { setSnapshot(EMPTY); setError(toERPUserMessage(cause, "Data marketplace belum dapat dimuat.")); }
    finally { setLoading(false); }
  }, [effectiveTab, user?.tenantId, user?.uid]);
  useEffect(() => {
    if (!visibleTabs.length) { setSnapshot(EMPTY); setLoading(false); return; }
    void refresh();
  }, [refresh, visibleTabs.length]);

  const categories = useMemo(() => ["All", ...new Set(snapshot.productCategories.map((item) => item.name).filter(Boolean))], [snapshot.productCategories]);
  const filteredProducts = useMemo(() => {
    const needle = search.trim().toLocaleLowerCase("id-ID");
    return snapshot.products.filter((item) => item.status === "active" && (category === "All" || item.category === category) && (!needle || [item.sku, item.name, item.category, item.seller].some((value) => String(value || "").toLocaleLowerCase("id-ID").includes(needle))));
  }, [snapshot.products, category, search]);
  const cartLines = snapshot.products.filter((item) => (cart[item.id] || 0) > 0).map((product) => ({ product, quantity: cart[product.id] }));
  const cartTotal = cartLines.reduce((sum, line) => sum + Number(line.product.price || 0) * line.quantity, 0);
  const cartCount = cartLines.reduce((sum, line) => sum + line.quantity, 0);
  const deliveredTotal = snapshot.analytics?.completedOrderValue ?? 0;
  const pendingCount = snapshot.analytics?.pendingOrders ?? null;
  const categorySales = snapshot.analytics?.salesByCategory ?? null;
  const categorySalesValue = categorySales?.reduce((sum, item) => sum + item.total, 0) ?? 0;

  const checkout = async (event: React.FormEvent) => {
    event.preventDefault(); if (!canCreateOrder || !cartLines.length || !customer.name.trim()) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const order = {
        customerName: customer.name.trim(), customerType: customer.type,
        items: cartLines.map(({ product, quantity }) => ({ productId: product.id, quantity })).sort((a, b) => a.productId.localeCompare(b.productId)),
      };
      await runIdempotentMarketplaceMutation("create-order", user?.tenantId || "", user?.uid || "", order, (clientRequestId) =>
        requestMarketplace("/api/marketplace/orders", { method: "POST", body: JSON.stringify({ ...order, clientRequestId }) }));
      setCart({}); setCheckoutOpen(false); setCustomer({ name: "", type: "Parent" }); setTab("orders"); setNotice("Pesanan berhasil dicatat dan stok telah diperbarui."); await refresh();
    } catch (cause: any) { setError(toERPUserMessage(cause, "Pesanan belum dapat dicatat.")); await refresh(); }
    finally { setBusy(false); }
  };
  const openCreateProduct = () => { setProductDraft(emptyProduct()); setProductModal(true); };
  const openEditProduct = (product: Product) => {
    const categoryId = snapshot.productCategories.find((item) => item.name === product.category)?.id || "";
    setProductDraft({
      id: product.id,
      sku: product.sku,
      name: product.name,
      categoryReferenceId: categoryId,
      price: String(product.price),
      initialStock: String(product.stock),
      seller: product.seller || "Koperasi",
      imageLabel: product.image || "📦",
    });
    setProductModal(true);
  };
  const saveProduct = async (event: React.FormEvent) => {
    event.preventDefault(); if (!canManageProducts) return; setBusy(true); setError(""); setNotice("");
    try {
      const product = editingProduct
        ? { action: "update", id: productDraft.id, sku: productDraft.sku.trim(), name: productDraft.name.trim(), categoryReferenceId: productDraft.categoryReferenceId, unitPrice: Number(productDraft.price), seller: productDraft.seller.trim(), imageLabel: productDraft.imageLabel.trim() }
        : { action: "create", sku: productDraft.sku.trim(), name: productDraft.name.trim(), categoryReferenceId: productDraft.categoryReferenceId, unitPrice: Number(productDraft.price), initialStock: Number(productDraft.initialStock), seller: productDraft.seller.trim(), imageLabel: productDraft.imageLabel.trim() };
      await runIdempotentMarketplaceMutation(editingProduct ? "update-product" : "create-product", user?.tenantId || "", user?.uid || "", product, (clientRequestId) =>
        requestMarketplace("/api/marketplace/products", { method: "POST", body: JSON.stringify({ ...product, clientRequestId }) }));
      setProductDraft(emptyProduct()); setProductModal(false); setNotice(editingProduct ? "Produk diperbarui." : "Produk berhasil disimpan ke katalog."); await refresh();
    } catch (cause: any) { setError(toERPUserMessage(cause, "Produk belum dapat disimpan.")); }
    finally { setBusy(false); }
  };
  const archiveProduct = async (product: Product) => {
    if (!canManageProducts) return;
    if (product.stock !== 0) { setError("Stok harus 0 sebelum produk diarsipkan."); return; }
    if (!window.confirm(`Arsipkan produk ${product.name}? Produk tidak lagi muncul di etalase.`)) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const payload = { action: "archive", id: product.id };
      await runIdempotentMarketplaceMutation("archive-product", user?.tenantId || "", user?.uid || "", payload, (clientRequestId) =>
        requestMarketplace("/api/marketplace/products", { method: "POST", body: JSON.stringify({ ...payload, clientRequestId }) }));
      setNotice("Produk diarsipkan."); await refresh();
    } catch (cause: any) { setError(toERPUserMessage(cause, "Produk belum dapat diarsipkan.")); }
    finally { setBusy(false); }
  };
  const adjustStock = async (product: Product) => {
    if (!canAdjustStock) return;
    const draft = stockDraft[product.id]; const delta = Math.trunc(Number(draft?.delta));
    if (!draft?.reason.trim() || !Number.isFinite(delta) || delta === 0) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const adjustment = { productId: product.id, delta, reason: draft.reason.trim() };
      await runIdempotentMarketplaceMutation("adjust-stock", user?.tenantId || "", user?.uid || "", adjustment, (clientRequestId) =>
        requestMarketplace("/api/marketplace/stock-adjustments", { method: "POST", body: JSON.stringify({ ...adjustment, clientRequestId }) }));
      setStockDraft((old) => ({ ...old, [product.id]: { delta: "", reason: "" } })); setNotice("Perubahan inventaris tersimpan."); await refresh();
    } catch (cause: any) { setError(toERPUserMessage(cause, "Mutasi inventaris belum dapat dicatat.")); }
    finally { setBusy(false); }
  };
  const transitionOrder = async (order: Order, next: string) => {
    if (!canTransitionOrder) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const transition = { orderId: order.id, status: next };
      await runIdempotentMarketplaceMutation("transition-order", user?.tenantId || "", user?.uid || "", transition, (clientRequestId) =>
        requestMarketplace(`/api/marketplace/orders/${encodeURIComponent(order.id)}/status`, { method: "PATCH", body: JSON.stringify({ status: next, clientRequestId }) }));
      setNotice(next === "cancelled" ? "Pesanan dibatalkan dan stok dikembalikan." : `Status pesanan menjadi ${statusLabel(next)}.`); await refresh();
    } catch (cause: any) { setError(toERPUserMessage(cause, "Status pesanan belum dapat diperbarui.")); }
    finally { setBusy(false); }
  };
  const acceptPublicRequest = async (request: PublicOrderRequest) => {
    if (!canCreateOrder || request.status !== "pending") return;
    setBusy(true); setError(""); setNotice("");
    try {
      await runIdempotentMarketplaceMutation("accept-public-request", user?.tenantId || "", user?.uid || "", { requestId: request.id }, (clientRequestId) =>
        requestMarketplace(`/api/marketplace/public-order-requests/${encodeURIComponent(request.id)}/accept`, { method: "POST", body: JSON.stringify({ clientRequestId }) }));
      setNotice("Permintaan diterima sebagai pesanan Marketplace dan stok berhasil dipesan."); await refresh();
    } catch (cause: any) { setError(toERPUserMessage(cause, "Permintaan belum dapat diterima. Periksa harga dan ketersediaan produk.")); }
    finally { setBusy(false); }
  };
  const declinePublicRequest = async (request: PublicOrderRequest) => {
    if (!canTransitionOrder || request.status !== "pending") return;
    if (!window.confirm("Tutup permintaan ini tanpa membuat pesanan?")) return;
    setBusy(true); setError(""); setNotice("");
    try {
      await requestMarketplace(`/api/marketplace/public-order-requests/${encodeURIComponent(request.id)}/decline`, { method: "POST", body: "{}" });
      setNotice("Permintaan ditutup tanpa memotong stok."); await refresh();
    } catch (cause: any) { setError(toERPUserMessage(cause, "Permintaan belum dapat ditutup.")); }
    finally { setBusy(false); }
  };
  if (!canManage) return <main className="mx-auto max-w-4xl rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-900 dark:border-amber-400/20 dark:bg-amber-400/10">Marketplace pesantren pada tahap ini hanya tersedia untuk Admin yang memiliki hak akses Marketplace.</main>;
  if (!visibleTabs.length) return <main className="mx-auto max-w-4xl rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-600 dark:border-white/10 dark:bg-slate-900 dark:text-slate-300">Akun ini belum memiliki akses ke bagian Marketplace yang tersedia.</main>;
  return <main className="mx-auto max-w-7xl space-y-5 pb-10">
    <header className="flex flex-col gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-end sm:justify-between dark:border-slate-800"><div><div className="mb-2 inline-flex items-center gap-2 rounded-full bg-pink-50 px-3 py-1 text-xs font-semibold text-pink-800 dark:bg-pink-400/10 dark:text-pink-200"><Store className="h-3.5 w-3.5" />Data pesantren</div><h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">Marketplace Pesantren</h1><p className="mt-1 text-sm text-slate-500">Kelola katalog, pesanan, dan persediaan dengan penyesuaian stok otomatis.</p></div><div className="flex gap-2">{canCreateOrder && <button type="button" className={OUTLINE} onClick={() => setCheckoutOpen(true)}><ShoppingCart className="h-4 w-4" />Keranjang {cartCount ? `(${cartCount})` : ""}</button>}<button type="button" className={OUTLINE} disabled={loading} onClick={() => void refresh()}><RefreshCw className={loading ? "h-4 w-4 animate-spin" : "h-4 w-4"} />Muat ulang</button></div></header>
    {error && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800 dark:border-rose-400/20 dark:bg-rose-400/10 dark:text-rose-200">{error}</div>}{notice && <div role="status" className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800 dark:border-emerald-400/20 dark:bg-emerald-400/10 dark:text-emerald-200"><CheckCircle2 className="h-4 w-4" />{notice}</div>}
    <ERPSectionNavigation label="Navigasi Marketplace" items={groupERPSections(visibleTabs, { "Operasional": ["storefront", "orders", "inventory"], "Laporan": ["analytics"] })} value={effectiveTab} onChange={(id) => setTab(id as Tab)}>
    {canManageProducts && <SupabaseModuleReferenceSettings domains={["marketplace_product_category"]} label="Pengaturan kategori produk" editable={canManageProducts} />}
    {loading ? <div role="status" className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white p-10 text-sm text-slate-500 dark:border-white/10 dark:bg-slate-900"><Loader2 className="h-4 w-4 animate-spin" />Memuat data Marketplace…</div> : <>
      {effectiveTab === "storefront" && <section className="space-y-4"><div className="flex flex-col gap-3 sm:flex-row"><label className="relative flex-1"><Search className="absolute left-3 top-3 h-4 w-4 text-slate-400" /><input className={FIELD + " pl-9"} value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Cari produk" /></label><select className={FIELD + " sm:w-56 sm:mt-0"} value={category} onChange={(e) => setCategory(e.target.value)}>{categories.map((value) => <option key={value} value={value}>{value === "All" ? "Semua kategori" : value}</option>)}</select></div>{filteredProducts.length ? <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">{filteredProducts.map((product) => <article key={product.id} className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-white/10 dark:bg-slate-900"><div className="flex h-36 items-center justify-center bg-slate-50 text-5xl dark:bg-white/5">{product.image || "📦"}</div><div className="space-y-2 p-4"><div className="flex justify-between gap-3"><h2 className="font-semibold text-slate-900 dark:text-white">{product.name}</h2><span className="shrink-0 text-xs text-slate-500">{product.sku}</span></div><p className="text-xs text-slate-500">{product.category} · {product.seller || "Koperasi"}</p><div className="flex items-center justify-between"><strong className="text-pink-700 dark:text-pink-300">{canReadPrices ? money(product.price ?? 0) : "Harga tidak ditampilkan"}</strong><span className="text-xs text-slate-500">Stok {canReadStock ? product.stock ?? 0 : "—"}</span></div><button type="button" className={BUTTON + " w-full"} disabled={busy || !canCreateOrder || Number(product.stock || 0) <= (cart[product.id] || 0)} onClick={() => setCart((old) => ({ ...old, [product.id]: (old[product.id] || 0) + 1 }))}><Plus className="h-4 w-4" />Tambah ke keranjang</button></div></article>)}</div> : <Empty message="Belum ada produk aktif yang cocok." />}</section>}
      {effectiveTab === "orders" && <MarketplacePublicRequests requests={snapshot.publicOrderRequests} canAccept={canCreateOrder && canReadOrderIdentities && canReadOrderItems} canDecline={canTransitionOrder && canReadOrderIdentities} busy={busy} onAccept={(request) => void acceptPublicRequest(request)} onDecline={(request) => void declinePublicRequest(request)} />}
      {effectiveTab === "orders" && <section className="space-y-3">{snapshot.orders.length ? snapshot.orders.map((order) => <article key={order.id} className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-slate-900"><div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="font-semibold text-slate-900 dark:text-white">{canReadOrderIdentities ? <>{order.customer} <span className="font-normal text-slate-500">· {order.type}</span></> : "Identitas pembeli disembunyikan"}</h2><p className="mt-1 text-xs text-slate-500">{order.legacy_date_known === false ? "Tanggal lama tidak tersedia" : new Date(order.date).toLocaleString("id-ID")}{canReadOrderItems ? ` · ${order.items ?? 0} barang` : ""} · {order.id.slice(0, 8)}</p></div><div className="text-right">{canReadOrderStatus && <span className={`rounded-lg px-2 py-1 text-xs font-semibold ${order.status === "delivered" ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-400/10 dark:text-emerald-200" : order.status === "cancelled" ? "bg-slate-100 text-slate-600 dark:bg-white/5 dark:text-slate-300" : "bg-amber-50 text-amber-800 dark:bg-amber-400/10 dark:text-amber-200"}`}>{statusLabel(order.status)}</span>}<p className="mt-2 font-semibold text-slate-900 dark:text-white">{canReadOrderValues && order.total != null ? money(order.total) : "Nilai tidak ditampilkan"}</p></div></div><div className="mt-3 flex flex-wrap gap-2">{canReadOrderItems && order.lines.map((line) => <span key={line.id} className="rounded-lg bg-slate-50 px-2 py-1 text-xs text-slate-600 dark:bg-white/5 dark:text-slate-300">{line.product_name_snapshot} × {line.quantity}</span>)}{order.source_system === "legacy_firestore" && !order.lines.length && <span className="text-xs text-slate-500">Rincian barang tidak tersedia pada data lama.</span>}</div>{canTransitionOrder && nextStatuses(order.status).length > 0 && order.source_system !== "legacy_firestore" && <div className="mt-4 flex flex-wrap gap-2">{nextStatuses(order.status).map((status) => <button key={status} type="button" className={status === "cancelled" ? OUTLINE : BUTTON} disabled={busy} onClick={() => void transitionOrder(order, status)}>{status === "delivered" ? <CheckCircle2 className="h-4 w-4" /> : status === "ready_to_ship" ? <Truck className="h-4 w-4" /> : status === "cancelled" ? <X className="h-4 w-4" /> : <Activity className="h-4 w-4" />}{status === "cancelled" ? "Batalkan" : `Tandai ${statusLabel(status).toLowerCase()}`}</button>)}</div>}</article>) : <Empty message="Belum ada pesanan." />}</section>}
      {effectiveTab === "inventory" && <section className="space-y-3">{snapshot.products.length ? snapshot.products.map((product) => { const draft = stockDraft[product.id] || { delta: "", reason: "" }; return <article key={product.id} className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-slate-900"><div className="flex flex-wrap items-center justify-between gap-3"><div className="flex items-center gap-3"><span className="text-3xl">{product.image || "📦"}</span><div><h2 className="font-semibold text-slate-900 dark:text-white">{product.name}</h2><p className="text-xs text-slate-500">{product.sku} · {product.category} · {canReadPrices ? money(product.price ?? 0) : "Harga tidak ditampilkan"}</p></div></div><div className="text-right">{canReadStock ? <><strong className="text-slate-900 dark:text-white">{product.stock ?? 0}</strong><p className="text-xs text-slate-500">tersedia</p></> : <span className="text-xs text-slate-500">Stok tidak ditampilkan</span>}<div className="mt-2 flex justify-end gap-2"><button type="button" className={OUTLINE} disabled={busy || !canManageProducts} onClick={() => openEditProduct(product)}>Ubah</button><button type="button" className={OUTLINE} disabled={busy || !canManageProducts || product.stock !== 0} onClick={() => void archiveProduct(product)} title={product.stock !== 0 ? "Stok harus 0 sebelum diarsipkan" : "Arsipkan produk"}>Arsipkan</button></div></div></div>{canAdjustStock && <div className="mt-4 grid gap-2 sm:grid-cols-[130px_minmax(140px,1fr)_auto]"><input aria-label="Perubahan stok, gunakan angka negatif untuk stok keluar" type="number" step="1" className={FIELD + " mt-0"} placeholder="±Jumlah" value={draft.delta} onChange={(e) => setStockDraft((old) => ({ ...old, [product.id]: { ...draft, delta: e.target.value } }))} /><input aria-label="Alasan mutasi stok" maxLength={500} className={FIELD + " mt-0"} placeholder="Alasan perubahan stok" value={draft.reason} onChange={(e) => setStockDraft((old) => ({ ...old, [product.id]: { ...draft, reason: e.target.value } }))} /><button type="button" className={OUTLINE} disabled={busy || !canAdjustStock || !draft.delta || !draft.reason.trim()} onClick={() => void adjustStock(product)}>Catat mutasi</button></div>}</article>; }) : <Empty message="Belum ada produk aktif." />}{canManageProducts && <button type="button" className={BUTTON} onClick={openCreateProduct}><Plus className="h-4 w-4" />Tambah produk</button>}<section className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-slate-900"><h2 className="mb-3 font-semibold">Mutasi stok terbaru</h2>{canReadMovements && snapshot.movements.length ? <div className="space-y-2">{snapshot.movements.slice(0, 20).map((movement) => <div key={movement.id} className="flex flex-wrap justify-between gap-2 border-b border-slate-100 pb-2 text-sm last:border-0 dark:border-white/10"><span>{movement.productName} · {movement.reason}</span><span className={movement.quantity_delta > 0 ? "text-emerald-700" : "text-rose-700"}>{movement.quantity_delta > 0 ? "+" : ""}{movement.quantity_delta} · {movement.balance_after == null ? "saldo disembunyikan" : `saldo ${movement.balance_after}`} · {new Date(movement.created_at).toLocaleString("id-ID")}</span></div>)}</div> : <Empty message="Belum ada mutasi stok." />}</section></section>}
      {effectiveTab === "analytics" && <section className="space-y-3"><div className="grid gap-4 md:grid-cols-2"><Metric label="Transaksi selesai" value={snapshot.analytics?.completedOrders ?? "Tidak ditampilkan"} icon={<CheckCircle2 className="h-4 w-4" />} /><Metric label="Nilai transaksi selesai" value={snapshot.analytics?.completedOrderValue == null ? "Nilai tidak ditampilkan" : money(deliveredTotal)} icon={<Activity className="h-4 w-4" />} /><Metric label="Rata-rata nilai pesanan selesai" value={snapshot.analytics?.averageCompletedOrderValue == null ? (snapshot.analytics?.completedOrders === 0 ? "Belum ada pesanan selesai" : "Nilai tidak ditampilkan") : money(snapshot.analytics.averageCompletedOrderValue)} icon={<ShoppingBag className="h-4 w-4" />} /><Metric label="Pesanan menunggu tindakan" value={pendingCount ?? "Tidak ditampilkan"} icon={<Clock3 className="h-4 w-4" />} /><Metric label="Nilai stok aktif" value={snapshot.analytics?.activeStockValue == null ? "Nilai tidak ditampilkan" : money(snapshot.analytics.activeStockValue)} icon={<Package className="h-4 w-4" />} /></div><p className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-slate-300">Ringkasan ini memakai pesanan berstatus Selesai. Nilai transaksi bukan pendapatan terposting di Accounting.</p><section className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-slate-900"><div className="mb-4"><h2 className="font-semibold text-slate-900 dark:text-white">Nilai transaksi selesai per kategori</h2><p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Kategori diambil dari pilihan produk saat pesanan dibuat. Pesanan lama tanpa salinan kategori tetap tidak berubah.</p></div>{categorySales == null ? <Empty message="Ringkasan kategori belum tersedia untuk akun ini." /> : categorySales.length === 0 ? <Empty message="Belum ada pesanan selesai dengan kategori yang tercatat." /> : <div className="space-y-4">{categorySales.map((item) => <div key={item.categoryCode || item.categoryName} className="space-y-1.5"><div className="flex flex-wrap items-center justify-between gap-2 text-sm"><div><p className="font-medium text-slate-800 dark:text-slate-100">{item.categoryName}</p><p className="text-xs text-slate-500 dark:text-slate-400">{item.orderCount} pesanan · {item.units} unit</p></div><strong className="text-slate-900 dark:text-white">{money(item.total)}</strong></div><div className="h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800"><div className="h-full rounded-full bg-pink-600" style={{ width: `${categorySalesValue > 0 ? (item.total / categorySalesValue) * 100 : 0}%` }} /></div></div>)}</div>}</section><MarketplaceDailyComparisonPanel comparison={snapshot.analytics?.dailyOrderDateComparison ?? null} /></section>}
      {effectiveTab === "analytics" && snapshot.analytics?.publicStore && <section className="rounded-2xl border border-emerald-200 bg-white p-4 dark:border-emerald-400/20 dark:bg-slate-900"><div className="mb-3"><h2 className="font-semibold text-slate-900 dark:text-white">Etalase publik · 30 hari</h2><p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Sesi anonim yang membuka etalase dan sesi yang mengirim setidaknya satu permintaan produk. Tidak termasuk pembayaran.</p></div><div className="grid gap-3 sm:grid-cols-3"><Metric label="Sesi etalase" value={snapshot.analytics.publicStore.sessions} icon={<Store className="h-4 w-4" />} /><Metric label="Sesi dengan permintaan" value={snapshot.analytics.publicStore.convertedSessions} icon={<ShoppingBag className="h-4 w-4" />} /><Metric label="Konversi permintaan" value={`${snapshot.analytics.publicStore.conversionRate.toLocaleString("id-ID", { maximumFractionDigits: 2 })}%`} icon={<Activity className="h-4 w-4" />} /></div></section>}
    </>}
    {productModal && canManageProducts && <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4" role="dialog" aria-modal="true" aria-labelledby="marketplace-product-title"><form onSubmit={saveProduct} className="w-full max-w-lg space-y-3 rounded-2xl bg-white p-5 shadow-xl dark:bg-slate-900"><div className="flex items-center justify-between"><h2 id="marketplace-product-title" className="font-semibold text-slate-900 dark:text-white">{editingProduct ? "Ubah produk" : "Tambah produk"}</h2><button type="button" className={OUTLINE} aria-label="Tutup" onClick={() => setProductModal(false)}><X className="h-4 w-4" /></button></div>{editingProduct ? <label className={LABEL}>Kode produk<input readOnly className={FIELD + " opacity-75"} value={productDraft.sku} /></label> : <div role="note" className="rounded-lg border border-sky-200 bg-sky-50 p-3 text-sm text-sky-800 dark:border-sky-400/20 dark:bg-sky-400/5 dark:text-sky-200">Kode produk marketplace dibuat otomatis saat disimpan mengikuti Naming Series pesantren.</div>}<label className={LABEL}>Nama produk<input required maxLength={180} className={FIELD} value={productDraft.name} onChange={(e) => setProductDraft({ ...productDraft, name: e.target.value })} /></label><div className="grid gap-3 sm:grid-cols-2"><label className={LABEL}>Kategori<select required className={FIELD} value={productDraft.categoryReferenceId} onChange={(e) => setProductDraft({ ...productDraft, categoryReferenceId: e.target.value })}><option value="">Pilih kategori produk</option>{snapshot.productCategories.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select>{!snapshot.productCategories.length && <span className="mt-1 block text-xs text-amber-700">Buka Pengaturan kategori modul Marketplace untuk menambahkan kategori.</span>}</label><label className={LABEL}>Label gambar / emoji<input maxLength={80} className={FIELD} value={productDraft.imageLabel} onChange={(e) => setProductDraft({ ...productDraft, imageLabel: e.target.value })} /></label></div><div className="grid gap-3 sm:grid-cols-2"><label className={LABEL}>Harga<input required type="number" min="0" step="100" className={FIELD} value={productDraft.price} onChange={(e) => setProductDraft({ ...productDraft, price: e.target.value })} /></label>{editingProduct ? <label className={LABEL}>Stok saat ini<input readOnly className={FIELD + " opacity-75"} value={productDraft.initialStock} /></label> : <label className={LABEL}>Stok awal<input required type="number" min="0" step="1" className={FIELD} value={productDraft.initialStock} onChange={(e) => setProductDraft({ ...productDraft, initialStock: e.target.value })} /></label>}</div><label className={LABEL}>Penjual<input maxLength={120} className={FIELD} value={productDraft.seller} onChange={(e) => setProductDraft({ ...productDraft, seller: e.target.value })} /></label><div className="flex justify-end gap-2"><button type="button" className={OUTLINE} onClick={() => setProductModal(false)}>Batal</button><button className={BUTTON} disabled={busy || !productDraft.categoryReferenceId}>{editingProduct ? "Simpan perubahan" : <><Plus className="h-4 w-4" />Simpan</>}</button></div></form></div>}
    {checkoutOpen && canCreateOrder && <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4" role="dialog" aria-modal="true" aria-labelledby="marketplace-checkout-title"><form onSubmit={checkout} className="w-full max-w-xl space-y-4 rounded-2xl bg-white p-5 shadow-xl dark:bg-slate-900"><div className="flex items-center justify-between"><h2 id="marketplace-checkout-title" className="font-semibold text-slate-900 dark:text-white">Keranjang & checkout</h2><button type="button" className={OUTLINE} aria-label="Tutup" onClick={() => setCheckoutOpen(false)}><X className="h-4 w-4" /></button></div>{cartLines.length ? <div className="max-h-64 space-y-2 overflow-y-auto">{cartLines.map(({ product, quantity }) => <div key={product.id} className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 p-3 text-sm dark:bg-white/5"><div><p className="font-medium">{product.name}</p><p className="text-xs text-slate-500">{canReadPrices ? money(product.price ?? 0) : "Harga tidak ditampilkan"} × {quantity}</p></div><div className="flex items-center gap-2"><button type="button" className={OUTLINE} onClick={() => setCart((old) => ({ ...old, [product.id]: quantity - 1 <= 0 ? 0 : quantity - 1 }))}>−</button><span>{quantity}</span><button type="button" className={OUTLINE} disabled={quantity >= product.stock} onClick={() => setCart((old) => ({ ...old, [product.id]: quantity + 1 }))}>+</button></div></div>)}</div> : <Empty message="Keranjang masih kosong." />}<div className="grid gap-3 sm:grid-cols-2"><label className={LABEL}>Nama pembeli<input required maxLength={160} className={FIELD} value={customer.name} onChange={(e) => setCustomer({ ...customer, name: e.target.value })} /></label><label className={LABEL}>Tipe pembeli<select className={FIELD} value={customer.type} onChange={(e) => setCustomer({ ...customer, type: e.target.value })}>{[["Parent", "Wali santri"], ["Alumni", "Alumni"], ["Public", "Umum"], ["Internal", "Internal pesantren"]].map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label></div><div className="flex items-center justify-between"><span className="text-sm text-slate-500">Total</span><strong className="text-lg text-slate-900 dark:text-white">{money(cartTotal)}</strong></div><button className={BUTTON + " w-full"} disabled={busy || !cartLines.length || !customer.name.trim()}><ShoppingCart className="h-4 w-4" />Buat pesanan dan reservasi stok</button><p className="text-xs text-slate-500">Stok dan pesanan disimpan dalam satu transaksi. Jika stok sudah berubah, transaksi ditolak dan keranjang tetap tersedia.</p></form></div>}
  </ERPSectionNavigation>
</main>;
}

function MarketplacePublicRequests({ requests, canAccept, canDecline, busy, onAccept, onDecline }: {
  requests: PublicOrderRequest[]; canAccept: boolean; canDecline: boolean; busy: boolean;
  onAccept: (request: PublicOrderRequest) => void; onDecline: (request: PublicOrderRequest) => void;
}) {
  if (!requests.length) return null;
  return <section className="space-y-3 rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4 dark:border-emerald-400/20 dark:bg-emerald-400/5">
    <div><h2 className="font-semibold text-slate-900 dark:text-white">Permintaan dari etalase publik</h2><p className="mt-1 text-xs text-slate-600 dark:text-slate-400">Permintaan belum memotong stok. Penerimaan membuat pesanan dan mencadangkan stok setelah harga serta ketersediaan diperiksa.</p></div>
    {requests.map(request => <article key={request.id} className="rounded-xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-slate-900"><div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="font-semibold text-slate-900 dark:text-white">{request.customer}</h3><p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{request.phone}</p><p className="mt-1 text-xs text-slate-500">{new Date(request.date).toLocaleString("id-ID")} · {request.id.slice(0, 8)}</p></div><div className="text-right"><span className={`rounded-lg px-2 py-1 text-xs font-semibold ${request.status === "accepted" ? "bg-emerald-100 text-emerald-800" : request.status === "declined" ? "bg-slate-100 text-slate-600" : "bg-amber-100 text-amber-800"}`}>{request.status === "accepted" ? "Menjadi pesanan" : request.status === "declined" ? "Ditutup" : "Menunggu"}</span><p className="mt-2 font-semibold text-slate-900 dark:text-white">{request.total == null ? "Nilai disembunyikan" : money(request.total)}</p></div></div>
      <p className="mt-2 text-xs text-slate-500">Persetujuan tindak lanjut direkam {request.consentAt ? new Date(request.consentAt).toLocaleString("id-ID") : "tidak tersedia"} · {request.consentVersion || "versi tidak diketahui"}</p>
      <div className="mt-3 flex flex-wrap gap-2">{request.lines.map(line => <span key={line.id} className="rounded-lg bg-slate-50 px-2 py-1 text-xs text-slate-700 dark:bg-white/5 dark:text-slate-300">{line.product_name_snapshot} × {line.quantity}</span>)}</div>
      {request.status === "pending" && (canAccept || canDecline) && <div className="mt-4 flex flex-wrap gap-2">{canAccept && <button type="button" className={BUTTON} disabled={busy} onClick={() => onAccept(request)}><CheckCircle2 className="h-4 w-4" />Terima & cadangkan stok</button>}{canDecline && <button type="button" className={OUTLINE} disabled={busy} onClick={() => onDecline(request)}><X className="h-4 w-4" />Tutup permintaan</button>}</div>}
    </article>)}
  </section>;
}

function marketplaceDateLabel(value: string) {
  const instant = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(instant.getTime())
    ? new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(instant)
    : value;
}

function MarketplaceDailyComparisonPanel({ comparison }: { comparison: DailyOrderDateComparison | null }) {
  if (!comparison) return <Empty message="Perbandingan harian belum tersedia untuk akun ini." />;
  const maxOrders = Math.max(1, ...comparison.currentDaily.map((item) => item.orderCount));
  const summary = (label: string, rangeStart: string, rangeEnd: string, result: DailyOrderDateComparison["current"]) => (
    <article className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-white/10 dark:bg-white/5">
      <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{label}</p>
      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{marketplaceDateLabel(rangeStart)} – {marketplaceDateLabel(rangeEnd)}</p>
      <p className="mt-3 text-xl font-bold text-slate-900 dark:text-white">{result.orderCount} pesanan</p>
      <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{result.orderValue == null ? "Nilai tidak ditampilkan" : money(result.orderValue)}</p>
    </article>
  );
  return <section className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-slate-900">
    <div className="mb-4">
      <h2 className="font-semibold text-slate-900 dark:text-white">Perbandingan pesanan selesai</h2>
      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Dikelompokkan menurut tanggal pesanan dalam zona waktu pesantren. Riwayat dengan tanggal yang tidak diketahui tidak dihitung.</p>
    </div>
    <div className="grid gap-3 sm:grid-cols-2">
      {summary("7 hari terakhir", comparison.currentStart, comparison.currentEnd, comparison.current)}
      {summary("7 hari sebelumnya", comparison.previousStart, comparison.previousEnd, comparison.previous)}
    </div>
    <div className="mt-5" role="img" aria-label={`Jumlah pesanan selesai per hari dari ${marketplaceDateLabel(comparison.currentStart)} sampai ${marketplaceDateLabel(comparison.currentEnd)}`}>
      <div className="grid grid-cols-7 items-end gap-2">
        {comparison.currentDaily.map((item) => <div key={item.date} className="flex min-w-0 flex-col items-center gap-1.5">
          <span className="text-xs font-medium text-slate-700 dark:text-slate-200">{item.orderCount}</span>
          <div className="flex h-24 w-full items-end rounded-md bg-slate-100 p-1 dark:bg-white/5" aria-hidden="true">
            <div className="w-full rounded-sm bg-pink-600" style={{ height: `${item.orderCount ? Math.max(8, (item.orderCount / maxOrders) * 100) : 2}%` }} />
          </div>
          <span className="text-[10px] text-slate-500 dark:text-slate-400">{marketplaceDateLabel(item.date).replace(/\s+\d{4}$/, "")}</span>
        </div>)}
      </div>
      <p className="mt-2 text-right text-xs text-slate-500 dark:text-slate-400">Jumlah pesanan selesai per hari</p>
    </div>
  </section>;
}

function Metric({ label, value, icon }: { label: string; value: string | number; icon: React.ReactNode }) { return <article className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-slate-900"><div className="flex justify-between text-sm text-slate-500">{label}<span className="text-pink-700">{icon}</span></div><p className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">{value}</p></article>; }
function Empty({ message }: { message: string }) { return <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500 dark:border-white/10 dark:bg-slate-900">{message}</div>; }

