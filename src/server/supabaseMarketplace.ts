type Row = Record<string, any>;

import { listSupabaseReferenceItems } from "./supabaseReferenceCatalog";

export class SupabaseMarketplaceError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.name = "SupabaseMarketplaceError"; this.status = status; }
}

function config() {
  const url = String(process.env.SUPABASE_URL || "").trim().replace(/\/+$/, "");
  const key = String(process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (!url || !key) throw new SupabaseMarketplaceError(503, "Layanan ini belum tersedia saat ini. Silakan hubungi administrator pesantren.");
  return { url, key };
}
async function request(path: string, init: RequestInit = {}) {
  const { url, key } = config();
  const headers = new Headers(init.headers || {});
  headers.set("apikey", key);
  if (key.startsWith("sb_secret_")) headers.delete("Authorization"); else headers.set("Authorization", "Bearer " + key);
  headers.set("Accept", "application/json");
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  const response = await fetch(url + path, { ...init, headers, cache: "no-store" });
  const raw = await response.text(); let body: any = null;
  if (raw) { try { body = JSON.parse(raw); } catch { body = null; } }
  if (!response.ok) {
    const code = String(body?.code || "");
    if (["23505", "23503", "23514", "P0001"].includes(code) || response.status === 409) throw new SupabaseMarketplaceError(409, body?.message || "Pesanan atau stok marketplace berubah. Segarkan data sebelum mencoba lagi.");
    if (["22023", "22P02"].includes(code) || response.status === 400) throw new SupabaseMarketplaceError(400, body?.message || "Data marketplace tidak valid.");
    if (code === "P0002" || response.status === 404) throw new SupabaseMarketplaceError(404, body?.message || "Record marketplace tidak ditemukan di tenant ini.");
    if (code === "42501" || response.status === 403) throw new SupabaseMarketplaceError(403, "Akses marketplace ditolak oleh role atau tenant.");
    throw new SupabaseMarketplaceError(503, "Layanan marketplace Supabase belum dapat diproses.");
  }
  return body;
}
function uuid(value: unknown): value is string { return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value); }
async function tenantIdFrom(value: string) {
  if (!uuid(value)) throw new SupabaseMarketplaceError(403, "Tenant marketplace tidak valid.");
  const tenants = await request("/rest/v1/tenants?" + new URLSearchParams({ select: "id,status", id: "eq." + value, limit: "2" }).toString());
  if (!Array.isArray(tenants) || tenants.length !== 1 || tenants[0].status !== "active") throw new SupabaseMarketplaceError(403, "Tenant marketplace tidak aktif.");
  return value;
}
async function rows(table: string, tenantId: string, select: string, order: string, max: number) {
  const result: Row[] = [];
  for (let offset = 0; offset <= max; offset += 500) {
    const params = new URLSearchParams({ select, tenant_id: "eq." + tenantId, order, limit: String(Math.min(500, max + 1 - offset)), offset: String(offset) });
    const page = await request("/rest/v1/" + table + "?" + params.toString());
    if (!Array.isArray(page)) throw new SupabaseMarketplaceError(503, "Data marketplace belum dapat dimuat.");
    result.push(...page);
    if (result.length > max) throw new SupabaseMarketplaceError(503, "Data marketplace melewati batas tampilan aman.");
    if (page.length < Math.min(500, max + 1 - offset)) return result;
  }
  return result;
}
export async function getSupabaseMarketplaceSnapshot(tenantIdentifier: string, view = "storefront") {
  const tenantId = await tenantIdFrom(tenantIdentifier);
  const [products, orders, items, movements, productCategories, publicRequests, publicMetrics] = await Promise.all([
    rows("marketplace_products", tenantId, "id,sku,name,category,unit_price,stock_quantity,seller,image_label,status,created_at,updated_at", "status.asc,name.asc,id.asc", 3000),
    rows("marketplace_orders", tenantId, "id,customer_name,customer_type,status,item_count,total_amount,created_at,updated_at,source_system,legacy_date_known", "created_at.desc,id.desc", 5000),
    rows("marketplace_order_items", tenantId, "id,order_id,product_id,product_sku_snapshot,product_name_snapshot,product_category_code_snapshot,product_category_name_snapshot,quantity,unit_price,line_total,created_at", "created_at.asc,id.asc", 20000),
    rows("marketplace_stock_movements", tenantId, "id,product_id,order_id,quantity_delta,balance_after,reason,created_at", "created_at.desc,id.desc", 1000),
    listSupabaseReferenceItems(tenantId, "marketplace_product_category"),
    view === "orders" ? rows("marketplace_public_order_requests", tenantId, "id,customer_name,customer_phone,consent_at,consent_version,status,accepted_order_id,created_at", "created_at.desc,id.desc", 1000) : Promise.resolve([]),
    view === "analytics" ? request("/rest/v1/rpc/marketplace_public_store_metrics", { method: "POST", body: JSON.stringify({ p_tenant_id: tenantId }) }) : Promise.resolve(null),
  ]);
  const publicRequestItems = view === "orders" && publicRequests.length
    ? await rows("marketplace_public_order_request_items", tenantId, "id,request_id,product_id,product_sku_snapshot,product_name_snapshot,quantity,unit_price_snapshot,line_total_snapshot,created_at", "created_at.asc,id.asc", 20000)
    : [];
  const publicItemsByRequest = new Map<string, Row[]>();
  for (const item of publicRequestItems) publicItemsByRequest.set(String(item.request_id), [...(publicItemsByRequest.get(String(item.request_id)) || []), item]);
  const productsById = new Map<string, Row>(products.map((row): [string, Row] => [String(row.id), row]));
  const itemsByOrder = new Map<string, Row[]>();
  for (const item of items) itemsByOrder.set(String(item.order_id), [...(itemsByOrder.get(String(item.order_id)) || []), item]);
  return {
    products: products.filter((row) => row.status === "active").map((row) => ({ ...row, price: Number(row.unit_price), stock: Number(row.stock_quantity), image: String(row.image_label || "📦") })),
    productCategories: productCategories.filter((item) => item.status === "active").map(({ id, code, name, description }) => ({ id, code, name, description })),
    orders: orders.map((row) => ({ ...row, customer: row.customer_name, type: row.customer_type, total: Number(row.total_amount), items: Number(row.item_count), date: String(row.created_at || ""), lines: itemsByOrder.get(String(row.id)) || [] })),
    movements: movements.map((row) => ({ ...row, productName: productsById.get(String(row.product_id))?.name || "Produk diarsipkan" })),
    publicOrderRequests: publicRequests.map((row) => {
      const lines = publicItemsByRequest.get(String(row.id)) || [];
      return { ...row, customer: row.customer_name, phone: row.customer_phone, consentAt: row.consent_at, consentVersion: row.consent_version, date: String(row.created_at || ""),
        total: lines.reduce((sum, line) => sum + Number(line.line_total_snapshot || 0), 0), items: lines.length,
        lines: lines.map((line) => ({ ...line, unit_price: Number(line.unit_price_snapshot), line_total: Number(line.line_total_snapshot) })) };
    }),
    publicStoreMetrics: publicMetrics && typeof publicMetrics === "object" ? publicMetrics : null,
  };
}

export async function getSupabasePublicMarketplaceCatalog(tenantIdentifier: string) {
  const tenantId = await tenantIdFrom(tenantIdentifier);
  const products = await request("/rest/v1/marketplace_products?" + new URLSearchParams({
    select: "id,name,category,unit_price,stock_quantity,image_label,status",
    tenant_id: "eq." + tenantId, status: "eq.active", stock_quantity: "gt.0",
    order: "category.asc,name.asc,id.asc", limit: "3000",
  }).toString());
  if (!Array.isArray(products)) throw new SupabaseMarketplaceError(503, "Etalase belum dapat dimuat.");
  return products.map((row: Row) => ({
    id: String(row.id), name: String(row.name || ""), category: String(row.category || ""),
    price: Number(row.unit_price), image: String(row.image_label || "📦"), available: Number(row.stock_quantity) > 0,
  })).filter((row: Row) => row.id && row.name && Number.isFinite(row.price) && row.price >= 0 && row.available);
}

export async function recordSupabasePublicMarketplaceVisit(tenantIdentifier: string, sessionId: string) {
  const tenantId = await tenantIdFrom(tenantIdentifier);
  if (!uuid(sessionId)) throw new SupabaseMarketplaceError(400, "Sesi etalase tidak valid.");
  return request("/rest/v1/rpc/record_marketplace_public_store_visit", {
    method: "POST", body: JSON.stringify({ p_tenant_id: tenantId, p_session_id: sessionId }),
  });
}

export async function createSupabasePublicMarketplaceOrderRequest(tenantIdentifier: string, order: Row) {
  const tenantId = await tenantIdFrom(tenantIdentifier);
  if (!uuid(order?.sessionId) || !uuid(order?.clientRequestId) || typeof order?.customerName !== "string"
      || order.customerName.trim().length < 1 || order.customerName.trim().length > 160
      || typeof order?.customerPhone !== "string" || !/^\+?[0-9 ()-]{8,30}$/.test(order.customerPhone.trim())
      || order?.privacyConsent !== true || !Array.isArray(order?.items) || order.items.length < 1 || order.items.length > 20
      || order.items.some((item: Row) => !uuid(item?.productId) || !Number.isInteger(item?.quantity) || item.quantity < 1 || item.quantity > 100)) {
    throw new SupabaseMarketplaceError(400, "Periksa nama, nomor kontak, dan barang yang dipilih.");
  }
  return request("/rest/v1/rpc/create_marketplace_public_order_request", {
    method: "POST",
    body: JSON.stringify({
      p_tenant_id: tenantId,
      p_session_id: order.sessionId,
      p_order: {
        customerName: order.customerName.trim(),
        customerPhone: order.customerPhone.trim(),
        privacyConsent: true,
        clientRequestId: order.clientRequestId,
        items: order.items.map((item: Row) => ({ product_id: item.productId, quantity: item.quantity })),
      },
    }),
  });
}

export async function acceptSupabasePublicMarketplaceOrderRequest(tenantId: string, actorId: string, requestId: string, clientRequestId: string) {
  if (!uuid(tenantId) || !uuid(actorId) || !uuid(requestId) || !uuid(clientRequestId)) throw new SupabaseMarketplaceError(400, "Identitas permintaan marketplace tidak valid.");
  return request("/rest/v1/rpc/accept_marketplace_public_order_request", { method: "POST", body: JSON.stringify({ p_tenant_id: tenantId, p_actor_user_id: actorId, p_request_id: requestId, p_client_request_id: clientRequestId }) });
}

export async function declineSupabasePublicMarketplaceOrderRequest(tenantId: string, actorId: string, requestId: string) {
  if (!uuid(tenantId) || !uuid(actorId) || !uuid(requestId)) throw new SupabaseMarketplaceError(400, "Identitas permintaan marketplace tidak valid.");
  return request("/rest/v1/rpc/decline_marketplace_public_order_request", { method: "POST", body: JSON.stringify({ p_tenant_id: tenantId, p_actor_user_id: actorId, p_request_id: requestId }) });
}
export async function manageSupabaseMarketplaceProduct(tenantId: string, actorId: string, item: Row) {
  if (!uuid(tenantId) || !uuid(actorId) || !uuid(item?.clientRequestId)) throw new SupabaseMarketplaceError(400, "Data produk marketplace tidak valid.");
  const payload = { ...item };
  if (payload.action === "create" || payload.action === "update") {
    if (!uuid(payload.categoryReferenceId)) throw new SupabaseMarketplaceError(400, "Pilih kategori produk marketplace yang valid.");
    const references = await listSupabaseReferenceItems(tenantId, "marketplace_product_category");
    const selected = references.find((reference) => reference.id === payload.categoryReferenceId && reference.status === "active");
    if (!selected) throw new SupabaseMarketplaceError(400, "Kategori marketplace tidak aktif atau bukan milik tenant ini.");
    payload.category = selected.name;
  }
  return request("/rest/v1/rpc/manage_marketplace_product", { method: "POST", body: JSON.stringify({ p_tenant_id: tenantId, p_actor_user_id: actorId, p_item: payload }) });
}
export async function adjustSupabaseMarketplaceStock(tenantId: string, actorId: string, item: Row) {
  if (!uuid(tenantId) || !uuid(actorId) || !uuid(item?.productId) || !uuid(item?.clientRequestId) || !Number.isInteger(item?.delta) || typeof item?.reason !== "string") throw new SupabaseMarketplaceError(400, "Mutasi stok marketplace tidak valid.");
  return request("/rest/v1/rpc/adjust_marketplace_stock", { method: "POST", body: JSON.stringify({ p_tenant_id: tenantId, p_actor_user_id: actorId, p_product_id: item.productId, p_delta: item.delta, p_reason: item.reason, p_client_request_id: item.clientRequestId }) });
}
export async function createSupabaseMarketplaceOrder(tenantId: string, actorId: string, order: Row) {
  if (!uuid(tenantId) || !uuid(actorId) || !uuid(order?.clientRequestId) || !Array.isArray(order?.items)) throw new SupabaseMarketplaceError(400, "Data pesanan marketplace tidak valid.");
  const normalizedOrder = { ...order, items: order.items.map((item: Row) => ({ product_id: item.productId, quantity: item.quantity })) };
  return request("/rest/v1/rpc/create_marketplace_order", { method: "POST", body: JSON.stringify({ p_tenant_id: tenantId, p_actor_user_id: actorId, p_order: normalizedOrder }) });
}
export async function transitionSupabaseMarketplaceOrder(tenantId: string, actorId: string, orderId: string, status: string, requestId: string) {
  if (!uuid(tenantId) || !uuid(actorId) || !uuid(orderId) || !uuid(requestId)) throw new SupabaseMarketplaceError(400, "Identitas perubahan pesanan tidak valid.");
  return request("/rest/v1/rpc/transition_marketplace_order", { method: "POST", body: JSON.stringify({ p_tenant_id: tenantId, p_actor_user_id: actorId, p_order_id: orderId, p_status: status, p_client_request_id: requestId }) });
}

export async function getSupabaseMarketplaceImportContext(tenantIdentifier: string) {
  const tenantId = await tenantIdFrom(tenantIdentifier);
  const tenants = await request("/rest/v1/tenants?" + new URLSearchParams({ select: "id,legacy_tenant_key", id: "eq." + tenantId, limit: "2" }).toString());
  const legacyTenantKey = Array.isArray(tenants) ? String(tenants[0]?.legacy_tenant_key || "").trim() : "";
  const [products, orders, skus] = await Promise.all([
    rows("marketplace_products", tenantId, "source_record_id,source_fingerprint", "name.asc,id.asc", 6000),
    rows("marketplace_orders", tenantId, "source_record_id,source_fingerprint", "created_at.asc,id.asc", 6000),
    rows("marketplace_products", tenantId, "sku,source_record_id", "sku.asc,id.asc", 6000),
  ]);
  return { tenantId, legacyTenantKey, existingRows: [
    ...products.map((row) => ({ ...row, kind: "product" })),
    ...orders.map((row) => ({ ...row, kind: "order" })),
  ], skus };
}

export async function applySupabaseLegacyMarketplaceImport(tenantId: string, actorId: string, snapshotFingerprint: string, sourceCount: number, items: Row[]) {
  if (!uuid(tenantId) || !uuid(actorId) || !/^[0-9a-f]{64}$/.test(snapshotFingerprint) || !Number.isInteger(sourceCount) || sourceCount<0 || sourceCount>6000 || !Array.isArray(items) || items.length>6000) throw new SupabaseMarketplaceError(400, "Snapshot impor Marketplace tidak valid.");
  return request("/rest/v1/rpc/import_legacy_marketplace", { method: "POST", body: JSON.stringify({ p_tenant_id: tenantId, p_actor_user_id: actorId, p_snapshot_fingerprint: snapshotFingerprint, p_source_count: sourceCount, p_items: items }) });
}
