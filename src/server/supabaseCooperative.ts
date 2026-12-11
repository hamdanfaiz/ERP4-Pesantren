import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { businessDateForInstant, DEFAULT_TENANT_TIME_ZONE, tenantBusinessDate } from "../utils/businessDate";
import { readTenantRowsInPages } from "./paginatedTenantRows";
import { listSupabaseReferenceItems } from "./supabaseReferenceCatalog";

type Row = Record<string, any>;

export class SupabaseCooperativeError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = "SupabaseCooperativeError";
    this.status = status;
  }
}

let adminClient: SupabaseClient | null = null;

function client(): SupabaseClient {
  const url = String(process.env.SUPABASE_URL || "").trim();
  const key = String(process.env.SUPABASE_SECRET_KEY || "").trim();
  if (!url || !key) throw new SupabaseCooperativeError(503, "Layanan ini belum tersedia saat ini. Silakan hubungi administrator pesantren.");
  if (!adminClient) adminClient = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
  return adminClient;
}

function assertUuid(value: unknown, label: string): asserts value is string {
  if (typeof value !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) {
    throw new SupabaseCooperativeError(400, `${label} tidak valid.`);
  }
}

function mapStoreError(error: any): never {
  const code = String(error?.code || "");
  if (["23505", "23503", "23514"].includes(code)) throw new SupabaseCooperativeError(409, error?.message || "Transaksi koperasi bertentangan dengan data tenant.");
  if (["22023", "22P02"].includes(code)) throw new SupabaseCooperativeError(400, error?.message || "Data koperasi tidak valid.");
  if (code === "55000") throw new SupabaseCooperativeError(409, "Buku keuangan tenant sedang ditutup.");
  if (code === "P0002") throw new SupabaseCooperativeError(404, error?.message || "Data koperasi tidak ditemukan.");
  if (code === "42501") throw new SupabaseCooperativeError(403, "Operasi koperasi ditolak oleh role atau tenant.");
  throw new SupabaseCooperativeError(503, "Layanan koperasi Supabase belum dapat diproses.");
}

async function rows(table: string, tenantId: string, select: string, order: string, limit = 5000): Promise<Row[]> {
  const result: Row[] = [];
  const seenIds = new Set<string>();
  const pageSize = 500;
  const orderFields = order.split(",").map((item) => {
    const [column, direction] = item.trim().split(".");
    return { column, ascending: direction !== "desc" };
  });
  if (!orderFields.some((item) => item.column === "id")) orderFields.push({ column: "id", ascending: true });

  for (let page = 0; page < Math.ceil((limit + 1) / pageSize) + 1; page += 1) {
    const requested = Math.min(pageSize, limit + 1 - result.length);
    if (requested < 1) break;
    let query: any = client().from(table).select(select).eq("tenant_id", tenantId);
    for (const field of orderFields) query = query.order(field.column, { ascending: field.ascending });
    const { data, error } = await query.range(result.length, result.length + requested - 1);
    if (error) mapStoreError(error);
    const rows = (data || []) as Row[];
    if (rows.length > requested) throw new SupabaseCooperativeError(503, "Pemindaian data koperasi tidak konsisten.");
    if (!rows.length) return result;
    for (const row of rows) {
      const id = String(row.id || "");
      if (!id || seenIds.has(id)) throw new SupabaseCooperativeError(503, "Pemindaian data koperasi tidak konsisten.");
      seenIds.add(id);
      result.push(row);
    }
    if (result.length > limit) throw new SupabaseCooperativeError(503, "Data koperasi melebihi batas aman tampilan.");
  }
  throw new SupabaseCooperativeError(503, "Pemindaian data koperasi tidak lengkap.");
}

async function paginatedTenantRows(table: string, tenantId: string, select: string) {
  const getExactCount = async () => {
    const { count, error } = await client().from(table).select("id", { count: "exact", head: true }).eq("tenant_id", tenantId);
    if (error) mapStoreError(error);
    return count;
  };
  const readPage = async (afterId: string | null, limit: number) => {
    let query = client().from(table).select(select).eq("tenant_id", tenantId);
    if (afterId) query = query.gt("id", afterId);
    const { data, error } = await query.order("id", { ascending: true }).limit(limit);
    if (error) mapStoreError(error);
    return (data || []) as Row[];
  };
  return readTenantRowsInPages<Row>({ getExactCount, readPage, pageSize: 1000, maxRows: 5000 });
}

async function callRpc<T = any>(name: string, args: Row): Promise<T> {
  const { data, error } = await client().rpc(name, args);
  if (error) mapStoreError(error);
  return data as T;
}

export async function getSupabaseCooperativeSnapshot(tenantId: string) {
  assertUuid(tenantId, "Tenant");
  const [tenantResult, products, suppliers, wallets, sales, saleItems, ledger, productCategories, supplierCategories, guardiansResult, guardianLinksResult, guardianAccountsResult] = await Promise.all([
    client().from("tenants").select("time_zone").eq("id", tenantId).eq("status", "active").maybeSingle(),
    rows("cooperative_products", tenantId, "id,sku,name,category,stock_quantity,cost_price,unit_price,reorder_point,expiry_date,status,updated_at", "name.asc"),
    rows("cooperative_suppliers", tenantId, "id,name,category,contact,pic,status,updated_at", "name.asc"),
    rows("cooperative_wallets", tenantId, "id,student_id,balance,daily_limit,status,updated_at", "student_id.asc"),
    rows("cooperative_sales", tenantId, "id,wallet_id,student_id,total_amount,status,client_request_id,created_at", "created_at.desc", 1000),
    rows("cooperative_sale_items", tenantId, "id,sale_id,product_id,sku_snapshot,name_snapshot,quantity,cost_price,unit_price,line_total,created_at", "created_at.asc", 20000),
    rows("cooperative_wallet_ledger", tenantId, "id,wallet_id,student_id,sale_id,entry_type,amount_delta,balance_after,reference,created_at", "created_at.desc", 5000),
    listSupabaseReferenceItems(tenantId, "cooperative_product_category"),
    listSupabaseReferenceItems(tenantId, "cooperative_supplier_category"),
    client().from("guardians").select("id,name,status").eq("tenant_id", tenantId).order("name", { ascending: true }).limit(5000),
    client().from("guardian_students").select("guardian_id,student_id,relationship").eq("tenant_id", tenantId).limit(5000),
    client().from("guardian_user_accounts").select("guardian_id,user_id,status").eq("tenant_id", tenantId).limit(5000),
  ]);
  if (tenantResult.error) mapStoreError(tenantResult.error);
  if (!tenantResult.data) throw new SupabaseCooperativeError(403, "Tenant aktif tidak ditemukan.");
  if (guardiansResult.error) mapStoreError(guardiansResult.error);
  if (guardianLinksResult.error) mapStoreError(guardianLinksResult.error);
  if (guardianAccountsResult.error) mapStoreError(guardianAccountsResult.error);
  const timeZone = String(tenantResult.data.time_zone || DEFAULT_TENANT_TIME_ZONE);
  let businessDate: string;
  try {
    businessDate = tenantBusinessDate(new Date(), timeZone);
  } catch {
    throw new SupabaseCooperativeError(503, "Zona waktu tenant tidak valid untuk ringkasan koperasi.");
  }

  const guardianRows = (guardiansResult.data || []) as Row[];
  const guardianLinks = (guardianLinksResult.data || []) as Row[];
  const guardianAccounts = (guardianAccountsResult.data || []) as Row[];
  const studentIds = [...new Set([
    ...wallets.map((wallet) => String(wallet.student_id || "")),
    ...sales.map((sale) => String(sale.student_id || "")),
    ...guardianLinks.map((link) => String(link.student_id || "")),
  ].filter(Boolean))];
  const studentById = new Map<string, Row>();
  if (studentIds.length) {
    const studentBatches = await Promise.all(Array.from({ length: Math.ceil(studentIds.length / 200) }, (_, index) => {
      const ids = studentIds.slice(index * 200, (index + 1) * 200);
      return client().from("students")
        .select("id,name,nis,grade,class_id,status")
        .eq("tenant_id", tenantId)
        .in("id", ids)
        .order("id", { ascending: true })
        .limit(ids.length);
    }));
    for (const batch of studentBatches) {
      if (batch.error) mapStoreError(batch.error);
      for (const student of batch.data || []) studentById.set(String(student.id), student as Row);
    }
  }

  const itemsBySale = new Map<string, Row[]>();
  for (const item of saleItems) {
    const saleId = String(item.sale_id);
    itemsBySale.set(saleId, [...(itemsBySale.get(saleId) || []), {
      id: item.id,
      productId: item.product_id,
      sku: item.sku_snapshot,
      name: item.name_snapshot,
      quantity: Number(item.quantity),
      costPrice: Number(item.cost_price),
      price: Number(item.unit_price),
      lineTotal: Number(item.line_total),
    }]);
  }
  const walletById = new Map(wallets.map((wallet) => [String(wallet.id), wallet]));
  const walletByStudentId = new Map(wallets.map((wallet) => [String(wallet.student_id), wallet]));
  const salesByStudentId = new Map<string, Row[]>();
  for (const sale of sales) {
    const studentId = String(sale.student_id || "");
    if (!studentId) continue;
    salesByStudentId.set(studentId, [...(salesByStudentId.get(studentId) || []), sale]);
  }
  const accountUserByGuardian = new Map<string, string>();
  for (const account of guardianAccounts) {
    if (String(account.status || "").toLowerCase() !== "active") continue;
    accountUserByGuardian.set(String(account.guardian_id), String(account.user_id));
  }
  const guardianById = new Map(guardianRows.map((guardian) => [String(guardian.id), guardian]));
  const parentMonitoring = guardianLinks.map((link) => {
    const guardianId = String(link.guardian_id || "");
    const studentId = String(link.student_id || "");
    const guardian = guardianById.get(guardianId);
    const student = studentById.get(studentId);
    const wallet = walletByStudentId.get(studentId);
    const studentSales = salesByStudentId.get(studentId) || [];
    const spentLoaded = studentSales.reduce((sum, sale) => sum + Number(sale.total_amount || 0), 0);
    return {
      guardianId,
      guardianName: String(guardian?.name || "Wali"),
      guardianStatus: String(guardian?.status || ""),
      relationship: String(link.relationship || "Wali"),
      hasLinkedAccount: accountUserByGuardian.has(guardianId),
      studentId,
      studentName: String(student?.name || "Santri"),
      nis: String(student?.nis || ""),
      grade: String(student?.grade || student?.class_id || ""),
      studentStatus: String(student?.status || ""),
      walletId: wallet ? String(wallet.id) : null,
      balance: wallet ? Number(wallet.balance) : null,
      dailyLimit: wallet ? Number(wallet.daily_limit) : null,
      walletStatus: wallet
        ? (wallet.status === "active" && String(student?.status || "").toLowerCase() === "active" ? "Active" : "Blocked")
        : "None",
      recentSaleCount: studentSales.length,
      recentSaleTotal: spentLoaded,
      lastSaleAt: studentSales[0] ? String(studentSales[0].created_at) : null,
    };
  }).sort((left, right) => left.guardianName.localeCompare(right.guardianName, "id-ID")
    || left.studentName.localeCompare(right.studentName, "id-ID"));

  return {
    timeZone,
    businessDate,
    products: products.map((item) => ({ ...item, stock: Number(item.stock_quantity), costPrice: Number(item.cost_price), price: Number(item.unit_price), reorderPoint: Number(item.reorder_point), expiryDate: item.expiry_date || "" })),
    suppliers,
    productCategories: productCategories.filter((item) => item.status === "active").map(({ id, code, name, description }) => ({ id, code, name, description })),
    supplierCategories: supplierCategories.filter((item) => item.status === "active").map(({ id, code, name, description }) => ({ id, code, name, description })),
    wallets: wallets.map((wallet) => {
      const student = studentById.get(String(wallet.student_id));
      return {
        id: wallet.id,
        studentId: wallet.student_id,
        student: student?.name || "Santri tidak aktif",
        nis: student?.nis || "",
        grade: student?.grade || student?.class_id || "",
        balance: Number(wallet.balance),
        limit: Number(wallet.daily_limit),
        status: wallet.status === "active" && String(student?.status || "").toLowerCase() === "active" ? "Active" : "Blocked",
      };
    }),
    sales: sales.map((sale) => {
      const wallet = walletById.get(String(sale.wallet_id));
      const student = studentById.get(String(sale.student_id));
      return {
        id: sale.id,
        walletId: sale.wallet_id,
        studentId: sale.student_id,
        studentName: student?.name || "Santri tidak aktif",
        grade: student?.grade || student?.class_id || "",
        date: sale.created_at,
        businessDate: businessDateForInstant(String(sale.created_at), timeZone),
        total: Number(sale.total_amount),
        status: "Success",
        items: itemsBySale.get(String(sale.id)) || [],
        balance: wallet ? Number(wallet.balance) : null,
      };
    }),
    walletLedger: ledger.map((item) => ({
      id: item.id,
      walletId: item.wallet_id,
      studentId: item.student_id,
      saleId: item.sale_id,
      type: item.entry_type,
      amount: Number(item.amount_delta),
      balanceAfter: Number(item.balance_after),
      reference: item.reference,
      createdAt: item.created_at,
    })),
    parentMonitoring,
  };
}

export async function getSupabaseCooperativeLegacyImportContext(tenantId: string) {
  assertUuid(tenantId, "Tenant");
  const [tenantResult, products, suppliers] = await Promise.all([
    client().from("tenants").select("legacy_tenant_key").eq("id", tenantId).eq("status", "active").maybeSingle(),
    rows("cooperative_products", tenantId, "id,sku,name,category,stock_quantity,cost_price,unit_price,reorder_point,expiry_date,status,client_request_id", "sku.asc"),
    rows("cooperative_suppliers", tenantId, "id,name,category,contact,pic,status,client_request_id", "name.asc"),
  ]);
  if (tenantResult.error) mapStoreError(tenantResult.error);
  const legacyTenantKey = String(tenantResult.data?.legacy_tenant_key || "").trim();
  if (!legacyTenantKey) throw new SupabaseCooperativeError(409, "Tenant belum memiliki pemetaan sumber Firestore.");
  return { legacyTenantKey, existingProducts: products, existingSuppliers: suppliers };
}

export async function getSupabaseCooperativeFinancialImportContext(tenantId: string) {
  assertUuid(tenantId, "Tenant");
  const [tenantResult, productScan, walletScan, studentScan, walletLedgerScan, salesScan] = await Promise.all([
    client().from("tenants").select("legacy_tenant_key,time_zone").eq("id", tenantId).eq("status", "active").maybeSingle(),
    paginatedTenantRows("cooperative_products", tenantId, "id,sku,name,status"),
    paginatedTenantRows("cooperative_wallets", tenantId, "id,student_id,balance,status"),
    paginatedTenantRows("students", tenantId, "id,name,nis,grade,class_id,status"),
    paginatedTenantRows("cooperative_wallet_ledger", tenantId, "id,wallet_id"),
    paginatedTenantRows("cooperative_sales", tenantId, "id,wallet_id"),
  ]);
  if (tenantResult.error) mapStoreError(tenantResult.error);
  const legacyTenantKey = String(tenantResult.data?.legacy_tenant_key || "").trim();
  if (!legacyTenantKey) throw new SupabaseCooperativeError(409, "Tenant belum memiliki pemetaan sumber Firestore.");
  const targetProducts = productScan.rows;
  const targetWallets = walletScan.rows;
  const targetStudents = studentScan.rows;
  const walletLedger = walletLedgerScan.rows;
  const sales = salesScan.rows;
  const usedWalletIds = [...new Set([
    ...walletLedger.map((row) => String(row.wallet_id || "")),
    ...sales.map((row) => String(row.wallet_id || "")),
  ].filter(Boolean))];
  return {
    legacyTenantKey,
    timeZone: String(tenantResult.data?.time_zone || DEFAULT_TENANT_TIME_ZONE),
    targetProducts,
    targetWallets,
    targetStudents,
    usedWalletIds,
    historyScanIncomplete: [productScan, walletScan, studentScan, walletLedgerScan, salesScan].some((scan) => !scan.complete),
  };
}

export async function getSupabaseCooperativeFinancialImportBatch(tenantId: string, snapshotFingerprint: string) {
  assertUuid(tenantId, "Tenant");
  if (!/^[0-9a-f]{64}$/.test(snapshotFingerprint)) throw new SupabaseCooperativeError(400, "Fingerprint arsip tidak valid.");
  const { data, error } = await client().from("cooperative_financial_import_batches")
    .select("payload_fingerprint,wallet_count,sale_count,item_count")
    .eq("tenant_id", tenantId)
    .eq("snapshot_fingerprint", snapshotFingerprint)
    .maybeSingle();
  if (error) mapStoreError(error);
  return data as Row | null;
}

export async function applySupabaseCooperativeFinancialHistoryRpc(
  tenantId: string,
  actorId: string,
  snapshotFingerprint: string,
  payloadFingerprint: string,
  wallets: Row[],
  transactions: Row[],
) {
  assertUuid(tenantId, "Tenant");
  assertUuid(actorId, "Aktor");
  if (!/^[0-9a-f]{64}$/.test(snapshotFingerprint) || !/^[0-9a-f]{64}$/.test(payloadFingerprint)
    || !Array.isArray(wallets) || wallets.length < 1 || wallets.length > 1000
    || !Array.isArray(transactions) || transactions.length > 1000
    || wallets.length + transactions.length === 0
    || transactions.reduce((count, transaction) => count + (Array.isArray(transaction?.items) ? transaction.items.length : 0), 0) > 5000) {
    throw new SupabaseCooperativeError(400, "Payload impor finansial Koperasi tidak valid.");
  }
  return callRpc("apply_cooperative_legacy_financial_history", {
    p_tenant_id: tenantId,
    p_actor_user_id: actorId,
    p_snapshot_fingerprint: snapshotFingerprint,
    p_payload_fingerprint: payloadFingerprint,
    p_confirm_complete_history: true,
    p_wallets: wallets,
    p_transactions: transactions,
  });
}

export async function manageSupabaseCooperativeProduct(tenantId: string, actorId: string, item: Row) {
  assertUuid(tenantId, "Tenant"); assertUuid(actorId, "Aktor"); assertUuid(item?.clientRequestId, "Request ID");
  if (item?.id != null) assertUuid(item.id, "Produk");
  const payload = { ...item };
  // The RPC's legacy contract defaults omitted prices to zero. When an
  // account is intentionally denied access to one price field, preserve the
  // existing tenant row value before calling that RPC instead of blanking it.
  if (payload.action === "update" && payload.id
    && (!Object.hasOwn(payload, "costPrice") || !Object.hasOwn(payload, "unitPrice"))) {
    const { data, error } = await client().from("cooperative_products")
      .select("cost_price,unit_price")
      .eq("tenant_id", tenantId)
      .eq("id", payload.id)
      .eq("status", "active")
      .maybeSingle();
    if (error) mapStoreError(error);
    if (!data) throw new SupabaseCooperativeError(404, "Produk tidak ditemukan pada pesantren ini.");
    if (!Object.hasOwn(payload, "costPrice")) payload.costPrice = data.cost_price;
    if (!Object.hasOwn(payload, "unitPrice")) payload.unitPrice = data.unit_price;
  }
  if (payload.action !== "archive") {
    assertUuid(payload.categoryReferenceId, "Kategori produk");
    const references = await listSupabaseReferenceItems(tenantId, "cooperative_product_category");
    const selected = references.find((reference) => reference.id === payload.categoryReferenceId && reference.status === "active");
    if (!selected) throw new SupabaseCooperativeError(400, "Pilih kategori produk aktif milik tenant ini.");
    payload.category = selected.name;
  }
  return callRpc("manage_cooperative_product", { p_tenant_id: tenantId, p_actor_user_id: actorId, p_item: payload });
}

export async function adjustSupabaseCooperativeStock(tenantId: string, actorId: string, input: Row) {
  assertUuid(tenantId, "Tenant"); assertUuid(actorId, "Aktor"); assertUuid(input?.productId, "Produk"); assertUuid(input?.clientRequestId, "Request ID");
  if (!Number.isInteger(input?.delta) || typeof input?.reason !== "string") throw new SupabaseCooperativeError(400, "Data penyesuaian stok tidak valid.");
  return callRpc("adjust_cooperative_stock", { p_tenant_id: tenantId, p_actor_user_id: actorId, p_product_id: input.productId, p_delta: input.delta, p_reason: input.reason, p_request_id: input.clientRequestId });
}

export async function manageSupabaseCooperativeSupplier(tenantId: string, actorId: string, item: Row) {
  assertUuid(tenantId, "Tenant"); assertUuid(actorId, "Aktor"); assertUuid(item?.clientRequestId, "Request ID");
  if (item?.id != null) assertUuid(item.id, "Pemasok");
  const payload = { ...item };
  if (payload.action === "update" && payload.id
    && (!Object.hasOwn(payload, "contact") || !Object.hasOwn(payload, "pic"))) {
    const { data, error } = await client().from("cooperative_suppliers")
      .select("contact,pic")
      .eq("tenant_id", tenantId)
      .eq("id", payload.id)
      .eq("status", "active")
      .maybeSingle();
    if (error) mapStoreError(error);
    if (!data) throw new SupabaseCooperativeError(404, "Pemasok tidak ditemukan pada pesantren ini.");
    if (!Object.hasOwn(payload, "contact")) payload.contact = data.contact;
    if (!Object.hasOwn(payload, "pic")) payload.pic = data.pic;
  }
  if (!["deactivate"].includes(String(payload.action || ""))) {
    assertUuid(payload.categoryReferenceId, "Kategori pemasok");
    const references = await listSupabaseReferenceItems(tenantId, "cooperative_supplier_category");
    const selected = references.find((reference) => reference.id === payload.categoryReferenceId && reference.status === "active");
    if (!selected) throw new SupabaseCooperativeError(400, "Pilih kategori pemasok aktif milik tenant ini.");
    payload.category = selected.name;
  }
  return callRpc("manage_cooperative_supplier", { p_tenant_id: tenantId, p_actor_user_id: actorId, p_item: payload });
}

export async function setSupabaseCooperativeWalletPolicy(tenantId: string, actorId: string, input: Row) {
  assertUuid(tenantId, "Tenant"); assertUuid(actorId, "Aktor"); assertUuid(input?.walletId, "Dompet"); assertUuid(input?.clientRequestId, "Request ID");
  if (!Number.isFinite(input?.dailyLimit) || !["active", "blocked"].includes(input?.status)) throw new SupabaseCooperativeError(400, "Kebijakan dompet tidak valid.");
  return callRpc("set_cooperative_wallet_policy", { p_tenant_id: tenantId, p_actor_user_id: actorId, p_wallet_id: input.walletId, p_daily_limit: input.dailyLimit, p_status: input.status, p_request_id: input.clientRequestId });
}

export async function topUpSupabaseCooperativeWallet(tenantId: string, actorId: string, input: Row) {
  assertUuid(tenantId, "Tenant"); assertUuid(actorId, "Aktor"); assertUuid(input?.walletId, "Dompet"); assertUuid(input?.clientRequestId, "Request ID");
  if (!Number.isFinite(input?.amount) || typeof input?.reference !== "string") throw new SupabaseCooperativeError(400, "Data top-up tidak valid.");
  return callRpc("top_up_cooperative_wallet", { p_tenant_id: tenantId, p_actor_user_id: actorId, p_wallet_id: input.walletId, p_amount: input.amount, p_reference: input.reference, p_request_id: input.clientRequestId });
}

export async function checkoutSupabaseCooperativeSale(tenantId: string, actorId: string, input: Row) {
  assertUuid(tenantId, "Tenant"); assertUuid(actorId, "Aktor"); assertUuid(input?.walletId, "Dompet"); assertUuid(input?.clientRequestId, "Request ID");
  if (!Array.isArray(input?.items)) throw new SupabaseCooperativeError(400, "Daftar barang tidak valid.");
  for (const line of input.items) {
    assertUuid(line?.productId, "Produk");
    if (!Number.isInteger(line?.quantity)) throw new SupabaseCooperativeError(400, "Jumlah barang tidak valid.");
  }
  return callRpc("checkout_cooperative_wallet_sale", { p_tenant_id: tenantId, p_actor_user_id: actorId, p_wallet_id: input.walletId, p_items: input.items.map((line: Row) => ({ product_id: line.productId, quantity: line.quantity })), p_request_id: input.clientRequestId });
}

