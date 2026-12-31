import React, { useEffect, useMemo, useRef, useState } from "react";
import { CheckCircle2, Loader2, Plus, Search, ShoppingBag, ShoppingCart } from "lucide-react";
import { toERPUserMessage } from "../utils/userMessages";

type PublicProduct = { id: string; name: string; category: string; price: number; image: string; available: boolean };
const FIELD = "mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100";
const BUTTON = "inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50";
const OUTLINE = "inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50";

function uuid() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
function getSessionId() {
  try {
    const saved = sessionStorage.getItem("erp4.public-marketplace-session");
    if (saved && /^[0-9a-f-]{36}$/i.test(saved)) return saved;
    const created = uuid();
    sessionStorage.setItem("erp4.public-marketplace-session", created);
    return created;
  } catch { return uuid(); }
}
function rupiah(value: number) {
  return new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(value);
}
async function publicRequest(url: string, init?: RequestInit) {
  const response = await fetch(url, { ...init, cache: "no-store", headers: { Accept: "application/json", ...(init?.body ? { "Content-Type": "application/json" } : {}), ...init?.headers } });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || "Etalase belum dapat diproses.");
  return result;
}

export function PublicMarketplaceStorefront() {
  const [products, setProducts] = useState<PublicProduct[]>([]);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("all");
  const [cart, setCart] = useState<Record<string, number>>({});
  const [customer, setCustomer] = useState({ name: "", phone: "" });
  const [consented, setConsented] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const requestKey = useRef<{ fingerprint: string; id: string } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    void publicRequest("/api/public/marketplace/catalog", { signal: controller.signal })
      .then(async result => {
        const safeProducts = Array.isArray(result.products) ? result.products.filter((item: PublicProduct) => item && typeof item.id === "string"
          && typeof item.name === "string" && Number.isFinite(item.price) && item.price >= 0 && item.available === true) : [];
        if (controller.signal.aborted) return;
        setProducts(safeProducts);
        await publicRequest("/api/public/marketplace/visits", { method: "POST", signal: controller.signal,
          body: JSON.stringify({ sessionId: getSessionId() }) });
      })
      .catch(cause => { if (!controller.signal.aborted) setError(toERPUserMessage(cause, "Etalase belum dapat dimuat.")); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, []);

  const categories = useMemo(() => ["all", ...new Set(products.map(item => item.category).filter(Boolean))], [products]);
  const filtered = useMemo(() => {
    const needle = search.trim().toLocaleLowerCase("id-ID");
    return products.filter(item => (category === "all" || item.category === category)
      && (!needle || `${item.name} ${item.category}`.toLocaleLowerCase("id-ID").includes(needle)));
  }, [products, category, search]);
  const lines = products.filter(item => (cart[item.id] || 0) > 0).map(product => ({ product, quantity: cart[product.id] }));
  const total = lines.reduce((sum, item) => sum + item.product.price * item.quantity, 0);
  const itemCount = lines.reduce((sum, item) => sum + item.quantity, 0);

  const submitRequest = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!lines.length || !customer.name.trim() || !customer.phone.trim() || !consented) return;
    const payload = { customerName: customer.name.trim(), customerPhone: customer.phone.trim(),
      items: lines.map(({ product, quantity }) => ({ productId: product.id, quantity })).sort((a, b) => a.productId.localeCompare(b.productId)) };
    const fingerprint = JSON.stringify(payload);
    if (!requestKey.current || requestKey.current.fingerprint !== fingerprint) requestKey.current = { fingerprint, id: uuid() };
    setBusy(true); setError(""); setNotice("");
    try {
      await publicRequest("/api/public/marketplace/order-requests", { method: "POST", body: JSON.stringify({ ...payload,
        privacyConsent: consented, sessionId: getSessionId(), clientRequestId: requestKey.current.id }) });
      requestKey.current = null;
      setCart({}); setCustomer({ name: "", phone: "" }); setConsented(false);
      setNotice("Permintaan Anda sudah diterima. Petugas pesantren akan menghubungi Anda untuk mengonfirmasi stok dan langkah berikutnya.");
    } catch (cause) { setError(toERPUserMessage(cause, "Permintaan belum dapat dikirim. Periksa kembali data Anda.")); }
    finally { setBusy(false); }
  };

  if (loading) return <div role="status" className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white p-10 text-sm text-slate-600"><Loader2 className="h-4 w-4 animate-spin" />Memuat produk…</div>;
  return <section className="mx-auto w-full max-w-6xl space-y-5">
    {error && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{error}</div>}
    {notice && <div role="status" className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />{notice}</div>}
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1.55fr)_minmax(18rem,.75fr)]">
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_14rem]">
          <label className="relative"><span className="sr-only">Cari produk</span><Search className="absolute left-3 top-3 h-4 w-4 text-slate-400" /><input className={FIELD + " pl-9"} value={search} onChange={event => setSearch(event.target.value)} placeholder="Cari produk" /></label>
          <label><span className="sr-only">Kategori</span><select className={FIELD + " mt-0"} value={category} onChange={event => setCategory(event.target.value)}>{categories.map(value => <option key={value} value={value}>{value === "all" ? "Semua kategori" : value}</option>)}</select></label>
        </div>
        {filtered.length ? <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{filtered.map(product => <article key={product.id} className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex h-32 items-center justify-center bg-emerald-50 text-5xl" aria-hidden="true">{product.image || "📦"}</div>
          <div className="space-y-2 p-4"><p className="text-xs font-medium uppercase tracking-wide text-slate-500">{product.category || "Produk pesantren"}</p><h2 className="font-semibold text-slate-900">{product.name}</h2>
            <div className="flex items-center justify-between gap-2"><strong className="text-emerald-800">{rupiah(product.price)}</strong><span className="text-xs text-emerald-700">Tersedia</span></div>
            <button type="button" className={BUTTON + " w-full"} onClick={() => setCart(current => ({ ...current, [product.id]: Math.min(100, (current[product.id] || 0) + 1) }))} disabled={(cart[product.id] || 0) >= 100}><Plus className="h-4 w-4" />Tambah ke permintaan</button>
          </div>
        </article>)}</div> : <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">Belum ada produk publik yang tersedia.</div>}
      </div>
      <form onSubmit={submitRequest} className="h-fit space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm lg:sticky lg:top-24">
        <div className="flex items-center justify-between"><div><h2 className="flex items-center gap-2 font-semibold text-slate-900"><ShoppingCart className="h-4 w-4" />Permintaan produk</h2><p className="mt-1 text-xs text-slate-500">{itemCount} barang</p></div>{lines.length > 0 && <button type="button" className={OUTLINE} onClick={() => setCart({})}>Kosongkan</button>}</div>
        {lines.length ? <div className="max-h-64 space-y-2 overflow-y-auto">{lines.map(({ product, quantity }) => <div key={product.id} className="flex items-start justify-between gap-3 rounded-xl bg-slate-50 p-3 text-sm"><div><p className="font-medium text-slate-900">{product.name}</p><p className="text-xs text-slate-500">{rupiah(product.price)} × {quantity}</p></div><div className="flex items-center gap-1"><button type="button" className={OUTLINE} aria-label={`Kurangi ${product.name}`} onClick={() => setCart(current => ({ ...current, [product.id]: Math.max(0, quantity - 1) }))}>−</button><span className="min-w-5 text-center">{quantity}</span><button type="button" className={OUTLINE} aria-label={`Tambah ${product.name}`} onClick={() => setCart(current => ({ ...current, [product.id]: Math.min(100, quantity + 1) }))}>+</button></div></div>)}</div> : <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500">Pilih produk untuk membuat permintaan.</p>}
        <div className="flex justify-between border-t border-slate-200 pt-3 text-sm"><span className="text-slate-600">Perkiraan total</span><strong className="text-slate-900">{rupiah(total)}</strong></div>
        <label className="block text-sm font-medium text-slate-700">Nama<input className={FIELD} maxLength={160} autoComplete="name" required value={customer.name} onChange={event => setCustomer({ ...customer, name: event.target.value })} /></label>
        <label className="block text-sm font-medium text-slate-700">Nomor telepon untuk konfirmasi<input className={FIELD} type="tel" inputMode="tel" autoComplete="tel" minLength={8} maxLength={30} required value={customer.phone} onChange={event => setCustomer({ ...customer, phone: event.target.value })} placeholder="Contoh: 0812 3456 7890" /></label>
        <label className="flex items-start gap-2 text-xs leading-5 text-slate-600"><input className="mt-1" type="checkbox" checked={consented} onChange={event => setConsented(event.target.checked)} required />Saya setuju nama dan nomor telepon ini digunakan petugas pesantren untuk menindaklanjuti permintaan. Data permintaan tidak dihapus otomatis sampai lembaga menetapkan kebijakan retensi.</label>
        <button type="submit" className={BUTTON + " w-full"} disabled={busy || !lines.length || !customer.name.trim() || !customer.phone.trim() || !consented}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShoppingBag className="h-4 w-4" />}Kirim permintaan</button>
        <p className="text-xs leading-5 text-slate-500">Ini permintaan, bukan pesanan terkonfirmasi. Stok belum dipesan dan pembayaran online tidak diproses. Petugas akan memeriksa ketersediaan serta harga sebelum mengonfirmasi.</p>
      </form>
    </div>
  </section>;
}
