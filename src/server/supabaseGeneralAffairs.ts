type Row = Record<string, any>;
import { listSupabaseReferenceItems } from "./supabaseReferenceCatalog";

export class SupabaseGeneralAffairsError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.name = "SupabaseGeneralAffairsError"; this.status = status; }
}

function config() {
  const url = String(process.env.SUPABASE_URL || "").trim().replace(/\/+$/, "");
  const key = String(process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (!url || !key) throw new SupabaseGeneralAffairsError(503, "Layanan ini belum tersedia saat ini. Silakan hubungi administrator pesantren.");
  return { url, key };
}

async function request(path: string, init: RequestInit = {}, inspect?: (response: Response) => void) {
  const { url, key } = config();
  const headers = new Headers(init.headers || {});
  headers.set("apikey", key);
  if (key.startsWith("sb_secret_")) headers.delete("Authorization");
  else headers.set("Authorization", "Bearer " + key);
  headers.set("Accept", "application/json");
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  const response = await fetch(url + path, { ...init, headers, cache: "no-store" });
  const raw = await response.text();
  let body: any = null;
  if (raw) { try { body = JSON.parse(raw); } catch { body = null; } }
  if (!response.ok) {
    const code = String(body?.code || "");
    if (["23505", "23503", "23514"].includes(code) || response.status === 409) throw new SupabaseGeneralAffairsError(409, body?.message || "Data General Affairs bertentangan dengan data tenant yang tersimpan.");
    if (code === "P0002" || response.status === 404) throw new SupabaseGeneralAffairsError(404, body?.message || "Record tidak ditemukan pada tenant ini.");
    if (["22023", "22P02"].includes(code) || response.status === 400) throw new SupabaseGeneralAffairsError(400, body?.message || "Data General Affairs tidak valid.");
    if (code === "42501" || response.status === 403) throw new SupabaseGeneralAffairsError(403, "Akses General Affairs ditolak oleh role atau tenant.");
    throw new SupabaseGeneralAffairsError(503, "Layanan General Affairs Supabase belum dapat diproses.");
  }
  inspect?.(response);
  return body;
}

async function recentGeneralInventoryMovements(tenantId: string) {
  // Join before applying the limit so Kitchen activity cannot displace Facilities history.
  const params = new URLSearchParams({
    select: "id,item_id,quantity_delta,balance_after,reason,created_by,created_at,ga_inventory_items!inner(inventory_scope)",
    tenant_id: "eq." + tenantId, "ga_inventory_items.inventory_scope": "eq.general",
    order: "created_at.desc,id.desc", limit: "20",
  });
  let count: number | null = null;
  const rows = await request("/rest/v1/ga_inventory_movements?" + params.toString(), { headers: { Prefer: "count=exact" } }, response => {
    const total = response.headers.get("content-range")?.match(/\/(\d+)$/)?.[1];
    if (total !== undefined && Number.isSafeInteger(Number(total))) count = Number(total);
  });
  if (!Array.isArray(rows) || count === null) throw new SupabaseGeneralAffairsError(503, "Riwayat stok belum dapat dimuat.");
  return { rows: rows.map(({ ga_inventory_items: _item, ...row }) => row), count };
}

function uuid(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

async function tenantIdFrom(value: string) {
  if (!uuid(value)) throw new SupabaseGeneralAffairsError(403, "Tenant General Affairs tidak valid.");
  const params = new URLSearchParams({ select: "id,status", id: "eq." + value, limit: "2" });
  const tenants = await request("/rest/v1/tenants?" + params.toString());
  if (!Array.isArray(tenants) || tenants.length !== 1 || tenants[0].status !== "active") throw new SupabaseGeneralAffairsError(403, "Tenant General Affairs tidak aktif.");
  return value;
}

async function boundedRows(table: string, tenantId: string, select: string, order: string, limit: number, filters: Record<string, string> = {}) {
  const pageSize = 500;
  const result: Row[] = [];
  for (let offset = 0; offset <= limit; offset += pageSize) {
    const params = new URLSearchParams({ select, tenant_id: "eq." + tenantId, order, limit: String(Math.min(pageSize, limit + 1 - offset)), offset: String(offset), ...filters });
    const page = await request("/rest/v1/" + table + "?" + params.toString());
    if (!Array.isArray(page)) throw new SupabaseGeneralAffairsError(503, "Data General Affairs belum dapat dimuat.");
    result.push(...page);
    if (result.length > limit) throw new SupabaseGeneralAffairsError(503, "Data General Affairs melewati batas tampilan aman.");
    if (page.length < Math.min(pageSize, limit + 1 - offset)) return result;
  }
  return result;
}

export async function getSupabaseGeneralAffairsSnapshot(tenantIdentifier: string, includeMovements = true) {
  const tenantId = await tenantIdFrom(tenantIdentifier);
  const [facilities, inventory, movements, assetCategories, inventoryCategories, inventoryUnits] = await Promise.all([
    boundedRows("ga_facilities", tenantId, "id,asset_code,name,category,category_reference_id,location,custodian,condition,acquisition_value,acquired_on,status,last_opname_on,created_at,updated_at", "status.asc,name.asc,id.asc", 5000),
    boundedRows("ga_inventory_items", tenantId, "id,item_code,name,category,category_reference_id,quantity,minimum_quantity,unit,unit_reference_id,unit_cost,location,status,created_at,updated_at", "status.asc,name.asc,id.asc", 5000, { inventory_scope: "eq.general" }),
    includeMovements ? recentGeneralInventoryMovements(tenantId) : Promise.resolve({ rows: [] as Row[], count: 0 }),
    listSupabaseReferenceItems(tenantId, "ga_asset_category"),
    listSupabaseReferenceItems(tenantId, "ga_inventory_category"),
    listSupabaseReferenceItems(tenantId, "ga_inventory_unit"),
  ]);
  const itemById = new Map<string, Row>(inventory.map((item): [string, Row] => [String(item.id), item]));
  return {
    facilities: facilities.map((item) => ({ ...item, estimatedValue: Number(item.acquisition_value) || 0 })),
    inventory: inventory.map((item) => ({ ...item, quantity: Number(item.quantity) || 0, minimum_quantity: Number(item.minimum_quantity) || 0, unit_cost: Number(item.unit_cost) || 0, stockStatus: Number(item.quantity) <= 0 ? "Out of Stock" : Number(item.quantity) <= Number(item.minimum_quantity) ? "Low Stock" : "In Stock" })),
    movements: movements.rows.filter(movement => itemById.has(String(movement.item_id))).map((movement) => ({ ...movement, itemName: itemById.get(String(movement.item_id))?.name })),
    movementCount: movements.count,
    assetCategories,
    inventoryCategories,
    inventoryUnits,
  };
}

export async function getSupabaseFleetSnapshot(tenantIdentifier: string) {
  const tenantId = await tenantIdFrom(tenantIdentifier);
  const categories = (await listSupabaseReferenceItems(tenantId, "ga_asset_category"))
    .filter(item => item.status === "active" && ["KENDARAAN", "LOGISTIK"].includes(item.code));
  const facilities = categories.length ? await boundedRows("ga_facilities", tenantId,
    "id,asset_code,name,category,category_reference_id,location,custodian,condition,status",
    "status.asc,name.asc,id.asc", 5000, { category_reference_id: "in.(" + categories.map(item => item.id).join(",") + ")" }) : [];
  return { facilities, assetCategories: categories };
}

export async function manageSupabaseFleetAsset(tenantId: string, actorId: string, item: Row) {
  if (!uuid(tenantId) || !uuid(actorId) || !uuid(item?.clientRequestId)
    || !["create", "update", "opname"].includes(item?.action)
    || (item.action !== "create" && !uuid(item.id))
    || (item.action === "create" && !uuid(item.categoryReferenceId))) {
    throw new SupabaseGeneralAffairsError(400, "Data armada tidak valid.");
  }
  const allowed = new Set(["action", "clientRequestId", "id", "categoryReferenceId", "assetCode", "name", "location", "condition", "opnameOn"]);
  if (Object.keys(item).some(key => !allowed.has(key))) throw new SupabaseGeneralAffairsError(400, "Kolom armada tidak diizinkan.");
  return request("/rest/v1/rpc/manage_ga_fleet_asset", { method: "POST",
    body: JSON.stringify({ p_tenant_id: tenantId, p_actor_user_id: actorId, p_item: item }) });
}

export async function getGaProcurementSnapshot(tenantIdentifier: string, actorId: string, role: string, showPrices: boolean) {
  const tenantId = await tenantIdFrom(tenantIdentifier);
  const dbRole = role === "Admin" ? "admin" : role === "SuperAdmin" ? "super_admin" : "";
  if (!uuid(actorId) || !dbRole) throw new SupabaseGeneralAffairsError(403, "Akses pengadaan ditolak.");
  const [catalog, inventory, purchases, lines, orders, events] = await Promise.all([
    request("/rest/v1/rpc/ga_procurement_catalog", { method: "POST", body: JSON.stringify({ t: tenantId, a: actorId, r: dbRole }) }),
    boundedRows("ga_inventory_items", tenantId, "id,item_code,name,unit,status", "name.asc,id.asc", 5000, { inventory_scope: "eq.general" }),
    boundedRows("ga_purchase_requests", tenantId, "id,entity_id,number,title,status,created_by,reviewed_by,review_note,created_at,updated_at", "created_at.desc,id.desc", 5000),
    boundedRows("ga_purchase_lines", tenantId, "id,request_id,inventory_id,description,quantity,received" + (showPrices ? ",unit_price" : ""), "request_id.asc,id.asc", 10000),
    boundedRows("ga_purchase_orders", tenantId, "id,request_id,supplier_id,number,expected_on,created_at", "created_at.desc,id.desc", 5000),
    boundedRows("ga_purchase_events", tenantId, "purchase_id,actor_id,payload,created_at", "created_at.asc,request_id.asc", 20000),
  ]);
  const byRequest = new Map(orders.map(order => [order.request_id, order]));
  const lineMap = new Map<string, Row[]>(), eventMap = new Map<string, Row[]>();
  for (const line of lines) { const list = lineMap.get(line.request_id) || []; list.push(line); lineMap.set(line.request_id, list); }
  for (const event of events) {
    const list = eventMap.get(event.purchase_id) || [];
    list.push({ action: event.payload?.action, actorId: event.actor_id, createdAt: event.created_at });
    eventMap.set(event.purchase_id, list);
  }
  return { entities: catalog.entities, suppliers: catalog.suppliers, inventory: inventory.filter(item => item.status === "active"), purchases: purchases.map(purchase => ({
    ...purchase, order: byRequest.get(purchase.id) || null, lines: lineMap.get(purchase.id) || [], events: eventMap.get(purchase.id) || [],
  })) };
}

export async function mutateGaProcurement(tenantId: string, actorId: string, role: string, requestId: unknown, payload: Row) {
  if (!uuid(tenantId) || !uuid(actorId) || !uuid(requestId) || !payload || typeof payload !== "object" || Array.isArray(payload)
    || !["create", "approve", "reject", "issue", "receive", "cancel"].includes(payload.action)) {
    throw new SupabaseGeneralAffairsError(400, "Permintaan pengadaan tidak valid.");
  }
  const dbRole = role === "Admin" ? "admin" : role === "SuperAdmin" ? "super_admin" : "";
  if (!dbRole) throw new SupabaseGeneralAffairsError(403, "Akses pengadaan ditolak.");
  return request("/rest/v1/rpc/ga_procurement_mutate", { method: "POST",
    body: JSON.stringify({ t: tenantId, a: actorId, r: dbRole, req: requestId, p: payload }) });
}

export async function getGaKitchenSnapshot(tenantIdentifier: string) {
  const tenantId = await tenantIdFrom(tenantIdentifier);
  const [inventory, recipes, ingredients, plans, categories, units, events] = await Promise.all([
    boundedRows("ga_inventory_items", tenantId, "id,item_code,name,unit,quantity,minimum_quantity,category,status", "name.asc,id.asc", 5000, { inventory_scope: "eq.kitchen" }),
    boundedRows("ga_kitchen_recipes", tenantId, "id,name,yield_portions,allergens,allergen_reviewed,active", "name.asc,id.asc", 5000),
    boundedRows("ga_kitchen_ingredients", tenantId, "recipe_id,item_id,quantity", "recipe_id.asc,item_id.asc", 10000),
    boundedRows("ga_kitchen_plans", tenantId, "id,recipe_id,planned_on,meal,portions,status,completed_at", "planned_on.desc,id.desc", 5000),
    listSupabaseReferenceItems(tenantId, "kitchen_inventory_category"),
    listSupabaseReferenceItems(tenantId, "ga_inventory_unit"),
    boundedRows("ga_kitchen_events", tenantId, "payload,actor_id,created_at", "created_at.desc,request_id.desc", 5000,
      { "payload->>action": "eq.produce-actual" }),
  ]);
  const productions = events.map(event => ({ planId: event.payload.planId, actualPortions: event.payload.actualPortions,
    items: event.payload.items, reason: event.payload.reason || "", actorId: event.actor_id, recordedAt: event.created_at }));
  return { inventory: inventory.filter(item => item.status === "active"), archivedInventory: inventory.filter(item => item.status !== "active"),
    recipes, ingredients, plans, categories, units, productions };
}

export async function mutateGaKitchen(tenantId: string, actorId: string, role: string, requestId: unknown, payload: Row) {
  const dbRole = role === "Admin" ? "admin" : role === "SuperAdmin" ? "super_admin" : "";
  if (!dbRole) throw new SupabaseGeneralAffairsError(403, "Akses dapur ditolak.");
  if (!uuid(tenantId) || !uuid(actorId) || !uuid(requestId) || !payload || typeof payload !== "object"
    || Array.isArray(payload) || !["recipe", "archive", "plan", "produce", "produce-actual", "cancel"].includes(payload.action)) {
    throw new SupabaseGeneralAffairsError(400, "Permintaan dapur tidak valid.");
  }
  return request("/rest/v1/rpc/" + (payload.action === "produce-actual" ? "ga_kitchen_produce_actual" : "ga_kitchen_mutate"), { method: "POST",
    body: JSON.stringify({ t: tenantId, a: actorId, r: dbRole, req: requestId, p: payload }) });
}

export async function listKitchenTransferCandidates(tenantIdentifier: string) {
  const tenantId = await tenantIdFrom(tenantIdentifier);
  const rows = await boundedRows("ga_inventory_items", tenantId, "id,item_code,name,category,unit,quantity", "name.asc,id.asc", 5000,
    { inventory_scope: "eq.general", status: "eq.active" });
  return rows;
}

export async function transferGaInventoryToKitchen(tenantId: string, actorId: string, itemId: unknown, requestId: unknown, categoryId: unknown) {
  if (!uuid(tenantId) || !uuid(actorId) || !uuid(itemId) || !uuid(requestId) || !uuid(categoryId))
    throw new SupabaseGeneralAffairsError(400, "Permintaan pemindahan tidak valid.");
  return request("/rest/v1/rpc/transfer_ga_inventory_to_kitchen", { method: "POST",
    body: JSON.stringify({ t: tenantId, a: actorId, i: itemId, req: requestId, category_id: categoryId }) });
}

export async function manageSupabaseGeneralAffairsFacility(tenantId: string, actorId: string, item: Row) {
  if (!uuid(tenantId) || !uuid(actorId) || !uuid(item?.clientRequestId)) throw new SupabaseGeneralAffairsError(400, "Data aset General Affairs tidak valid.");
  let normalizedItem = item;
  if (item.action === "create" || item.action === "update") {
    if (item.action === "update") {
      if (!uuid(item.id)) throw new SupabaseGeneralAffairsError(400, "Aset yang akan diperbarui tidak valid.");
      const params = new URLSearchParams({ select: "custodian,acquisition_value,acquired_on", tenant_id: "eq." + tenantId, id: "eq." + item.id, limit: "2" });
      const rows = await request("/rest/v1/ga_facilities?" + params.toString());
      if (!Array.isArray(rows) || rows.length !== 1) throw new SupabaseGeneralAffairsError(404, "Aset tidak ditemukan pada pesantren ini.");
      const current = rows[0] as Row;
      normalizedItem = {
        ...item,
        ...(!Object.hasOwn(item, "custodian") ? { custodian: current.custodian || "" } : {}),
        ...(!Object.hasOwn(item, "acquisitionValue") ? { acquisitionValue: String(current.acquisition_value ?? 0) } : {}),
        ...(!Object.hasOwn(item, "acquiredOn") ? { acquiredOn: current.acquired_on || null } : {}),
      };
    }
    if (!uuid(item?.categoryReferenceId)) throw new SupabaseGeneralAffairsError(400, "Pilih kategori aset dari katalog tenant.");
    const categories = await listSupabaseReferenceItems(tenantId, "ga_asset_category");
    const category = categories.find((reference) => reference.id === item.categoryReferenceId);
    if (!category) throw new SupabaseGeneralAffairsError(400, "Kategori aset tidak aktif pada tenant ini.");
    normalizedItem = { ...normalizedItem, category: category.name };
  }
  return request("/rest/v1/rpc/manage_ga_facility", { method: "POST", body: JSON.stringify({ p_tenant_id: tenantId, p_actor_user_id: actorId, p_item: normalizedItem }) });
}

export async function manageSupabaseGeneralAffairsInventory(tenantId: string, actorId: string, item: Row, scope: "general" | "kitchen" = "general") {
  if (!uuid(tenantId) || !uuid(actorId) || !uuid(item?.clientRequestId)) throw new SupabaseGeneralAffairsError(400, "Data inventaris General Affairs tidak valid.");
  if (!uuid(item?.categoryReferenceId) || !uuid(item?.unitReferenceId)) throw new SupabaseGeneralAffairsError(400, "Pilih kategori dan satuan inventaris dari katalog tenant.");
  let normalizedItem = item;
  if (item.action === "update") {
    if (!uuid(item.id)) throw new SupabaseGeneralAffairsError(400, "Inventaris yang akan diperbarui tidak valid.");
    const params = new URLSearchParams({ select: "unit_cost", tenant_id: "eq." + tenantId, id: "eq." + item.id, inventory_scope: "eq." + scope, limit: "2" });
    const rows = await request("/rest/v1/ga_inventory_items?" + params.toString());
    if (!Array.isArray(rows) || rows.length !== 1) throw new SupabaseGeneralAffairsError(404, "Inventaris tidak ditemukan pada pesantren ini.");
    if (!Object.hasOwn(item, "unitCost")) normalizedItem = { ...item, unitCost: String(rows[0].unit_cost ?? 0) };
  }
  const [categories, units] = await Promise.all([
    listSupabaseReferenceItems(tenantId, scope === "kitchen" ? "kitchen_inventory_category" : "ga_inventory_category"),
    listSupabaseReferenceItems(tenantId, "ga_inventory_unit"),
  ]);
  const category = categories.find((reference) => reference.id === item.categoryReferenceId);
  const unit = units.find((reference) => reference.id === item.unitReferenceId);
  if (!category || !unit) throw new SupabaseGeneralAffairsError(400, "Kategori atau satuan inventaris tidak aktif pada tenant ini.");
  return request("/rest/v1/rpc/" + (scope === "kitchen" ? "manage_kitchen_inventory_item" : "manage_ga_inventory_item"), { method: "POST", body: JSON.stringify({ p_tenant_id: tenantId, p_actor_user_id: actorId, p_item: { ...normalizedItem, category: category.name, unit: unit.name } }) });
}

export async function adjustSupabaseGeneralAffairsStock(tenantId: string, actorId: string, item: Row, scope: "general" | "kitchen" = "general") {
  if (!uuid(tenantId) || !uuid(actorId) || !uuid(item?.itemId) || !uuid(item?.clientRequestId) || !Number.isInteger(item?.delta) || typeof item?.reason !== "string") throw new SupabaseGeneralAffairsError(400, "Mutasi stok General Affairs tidak valid.");
  return request("/rest/v1/rpc/" + (scope === "kitchen" ? "adjust_kitchen_inventory_stock" : "adjust_ga_inventory_stock"), { method: "POST", body: JSON.stringify({ p_tenant_id: tenantId, p_actor_user_id: actorId, p_item_id: item.itemId, p_delta: item.delta, p_reason: item.reason, p_client_request_id: item.clientRequestId }) });
}

export async function getSupabaseGeneralAffairsImportContext(tenantIdentifier: string) {
  const tenantId = await tenantIdFrom(tenantIdentifier);
  const tenants = await request("/rest/v1/tenants?" + new URLSearchParams({ select: "id,legacy_tenant_key", id: "eq." + tenantId, limit: "2" }).toString());
  const legacyTenantKey = Array.isArray(tenants) ? String(tenants[0]?.legacy_tenant_key || "").trim() : "";
  if (!legacyTenantKey) throw new SupabaseGeneralAffairsError(409, "Tenant belum memiliki pemetaan arsip Firestore lama.");
  const [facilities, inventory, assetCodes, inventoryCodes] = await Promise.all([
    boundedRows("ga_facilities", tenantId, "source_record_id,source_fingerprint", "name.asc,id.asc", 5000),
    boundedRows("ga_inventory_items", tenantId, "source_record_id,source_fingerprint", "name.asc,id.asc", 5000),
    boundedRows("ga_facilities", tenantId, "asset_code,source_record_id", "asset_code.asc,id.asc", 5000),
    boundedRows("ga_inventory_items", tenantId, "item_code,source_record_id", "item_code.asc,id.asc", 5000),
  ]);
  return { tenantId, legacyTenantKey, existingRows: [
    ...facilities.map((row) => ({ ...row, kind: "facility" })),
    ...inventory.map((row) => ({ ...row, kind: "inventory" })),
  ], assetCodes, inventoryCodes };
}

export async function applySupabaseLegacyGeneralAffairsImport(tenantId: string, actorId: string, snapshotFingerprint: string, items: Row[]) {
  if (!uuid(tenantId) || !uuid(actorId) || !/^[0-9a-f]{64}$/.test(snapshotFingerprint) || !Array.isArray(items) || items.length > 6000) throw new SupabaseGeneralAffairsError(400, "Snapshot impor GA tidak valid.");
  return request("/rest/v1/rpc/import_legacy_ga_assets", { method: "POST", body: JSON.stringify({ p_tenant_id: tenantId, p_actor_user_id: actorId, p_snapshot_fingerprint: snapshotFingerprint, p_items: items }) });
}

export async function getFleetTrips(tenantId: string, offset: number) {
  if (!uuid(tenantId) || !Number.isSafeInteger(offset) || offset < 0 || offset > 100000)
    throw new SupabaseGeneralAffairsError(400, "Halaman riwayat tidak valid.");
  const params = new URLSearchParams({ tenant_id: "eq." + tenantId, order: "returned_at.desc.nullsfirst,departed_at.desc,id.desc",
    select: "id,facility_id,driver_employee_id,destination,purpose,departure_odometer,return_odometer,departed_at,returned_at,ga_facilities(asset_code,name),hris_employees(employee_number,full_name)",
    limit: "51", offset: String(offset) });
  const rows = await request("/rest/v1/ga_fleet_trips?" + params);
  if (!Array.isArray(rows)) throw new SupabaseGeneralAffairsError(503, "Riwayat perjalanan belum dapat dimuat.");
  return { rows: rows.slice(0, 50).map(({ ga_facilities, hris_employees, ...trip }) => ({
    ...trip, asset: ga_facilities, driver: hris_employees,
  })), nextOffset: rows.length > 50 ? offset + 50 : null };
}

export async function findFleetDrivers(tenantId: string, query: unknown) {
  if (!uuid(tenantId) || typeof query !== "string" || query.trim().length < 2 || !/^[\p{L}\p{N} .'-]{2,80}$/u.test(query))
    throw new SupabaseGeneralAffairsError(400, "Masukkan minimal dua karakter nama pengemudi.");
  const params = new URLSearchParams({ tenant_id: "eq." + tenantId, employment_status: "eq.active",
    select: "id,employee_number,full_name", full_name: "ilike.*" + query.trim() + "*", order: "full_name.asc,id.asc", limit: "30" });
  const rows = await request("/rest/v1/hris_employees?" + params);
  if (!Array.isArray(rows)) throw new SupabaseGeneralAffairsError(503, "Daftar pengemudi belum dapat dimuat.");
  return rows;
}

export async function recordFleetTrip(tenantId: string, actorId: string, requestId: unknown, payload: Row) {
  if (!uuid(tenantId) || !uuid(actorId) || !uuid(requestId) || !payload || typeof payload !== "object" || Array.isArray(payload)
    || !["depart", "return"].includes(payload.action) || !Number.isSafeInteger(payload.odometer)
    || payload.odometer < 0 || payload.odometer > 10000000)
    throw new SupabaseGeneralAffairsError(400, "Data perjalanan tidak valid.");
  const allowed = payload.action === "depart"
    ? ["action", "facilityId", "driverId", "destination", "purpose", "odometer"]
    : ["action", "tripId", "odometer"];
  if (Object.keys(payload).some(key => !allowed.includes(key))
    || (payload.action === "depart" && (!uuid(payload.facilityId) || !uuid(payload.driverId)
      || typeof payload.destination !== "string" || !payload.destination.trim() || payload.destination.trim().length > 180
      || typeof payload.purpose !== "string" || !payload.purpose.trim() || payload.purpose.trim().length > 500))
    || (payload.action === "return" && !uuid(payload.tripId)))
    throw new SupabaseGeneralAffairsError(400, "Data perjalanan tidak valid.");
  return request("/rest/v1/rpc/record_ga_fleet_trip", { method: "POST",
    body: JSON.stringify({ t: tenantId, a: actorId, req: requestId, p: payload }) });
}
export type MaintenanceScope = "facilities" | "fleet";
export async function listAssetMaintenance(tenantId: string, actorId: string, scope: MaintenanceScope, offset: number) {
  if (!uuid(tenantId) || !uuid(actorId) || !["facilities", "fleet"].includes(scope) || !Number.isSafeInteger(offset) || offset < 0 || offset > 100000)
    throw new SupabaseGeneralAffairsError(400, "Halaman pemeliharaan tidak valid.");
  const rows = await request("/rest/v1/rpc/list_ga_asset_maintenance", { method: "POST",
    body: JSON.stringify({ t: tenantId, a: actorId, scope, off_rows: offset }) });
  if (!Array.isArray(rows)) throw new SupabaseGeneralAffairsError(503, "Riwayat servis belum dapat dimuat.");
  return { rows: rows.slice(0, 50), nextOffset: rows.length > 50 ? offset + 50 : null };
}
export async function recordAssetMaintenance(tenantId: string, actorId: string, scope: MaintenanceScope, req: unknown, p: Row) {
  if (!uuid(tenantId) || !uuid(actorId) || !uuid(req) || !["facilities", "fleet"].includes(scope)
    || !p || typeof p !== "object" || Array.isArray(p) || !uuid(p.facilityId)
    || Object.keys(p).some(k => !["facilityId", "performedOn", "serviceType", "condition", "notes"].includes(k))
    || typeof p.performedOn !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(p.performedOn)
    || !["preventive", "corrective"].includes(p.serviceType) || !["Baik", "Perlu Servis", "Rusak Berat"].includes(p.condition)
    || typeof p.notes !== "string" || p.notes.trim().length < 3 || p.notes.trim().length > 1000)
    throw new SupabaseGeneralAffairsError(400, "Data servis tidak valid.");
  return request("/rest/v1/rpc/record_ga_asset_maintenance", { method: "POST",
    body: JSON.stringify({ t: tenantId, a: actorId, scope, req, p }) });
}
