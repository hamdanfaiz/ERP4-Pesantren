import { listGuardianCandidateIds, listGuardianStudentIds } from "./identityStore";
import { readPostgrestRowsInPages } from "./postgrestPagination";
import { isRolePermissionAllowed, type UserRole } from "../rbac";

type Row = Record<string, any>;

export class SupabaseFinanceError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = "SupabaseFinanceError";
    this.status = status;
  }
}

function config() {
  const baseUrl = String(process.env.SUPABASE_URL || "").trim().replace(/\/+$/, "");
  const key = String(process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (!baseUrl || !key) throw new SupabaseFinanceError(503, "Layanan ini belum tersedia saat ini. Silakan hubungi administrator pesantren.");
  return { baseUrl, key };
}

async function request(path: string, init: RequestInit = {}) {
  const { baseUrl, key } = config();
  const headers = new Headers(init.headers || {});
  headers.set("apikey", key);
  if (key.startsWith("sb_secret_")) headers.delete("Authorization");
  else headers.set("Authorization", "Bearer " + key);
  headers.set("Accept", "application/json");
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  const response = await fetch(baseUrl + path, { ...init, headers, cache: "no-store" });
  const raw = await response.text();
  let body: any = null;
  if (raw) { try { body = JSON.parse(raw); } catch { body = null; } }
  if (!response.ok) {
    const code = String(body?.code || "");
    if (["23505", "23503", "23514"].includes(code) || response.status === 409) throw new SupabaseFinanceError(409, body?.message || "Data keuangan bertentangan dengan transaksi tenant.");
    if (code === "P0002" || response.status === 404) throw new SupabaseFinanceError(404, body?.message || "Data keuangan tidak ditemukan pada tenant.");
    if (code === "42501" || response.status === 403) throw new SupabaseFinanceError(403, "Operasi keuangan ditolak oleh kebijakan tenant.");
    if (code === "55000") throw new SupabaseFinanceError(423, body?.message || "Buku keuangan sedang ditutup.");
    if (code === "22023" || response.status === 400) throw new SupabaseFinanceError(400, body?.message || "Data keuangan tidak valid.");
    throw new SupabaseFinanceError(503, "Layanan keuangan Supabase belum dapat diproses.");
  }
  return body;
}

// Server-only transport for finance RPCs using the same privileged configuration.
export { request as financeGatewayRest };

export async function financeWaiverSnapshot(tenant: string, actor: string, role: string) {
  const t = await resolveTenantId(tenant);
  return request("/rest/v1/rpc/finance_waiver_snapshot", { method: "POST",
    body: JSON.stringify({ t, a: actor, r: expectedRole(role) }) });
}
export async function mutateFinanceWaiver(tenant: string, actor: string, role: string, requestId: unknown, payload: Row) {
  if (typeof requestId !== "string" || !isUuid(requestId) || !payload || typeof payload !== "object" || Array.isArray(payload))
    throw new SupabaseFinanceError(400, "Permintaan pembebasan tidak valid.");
  const t = await resolveTenantId(tenant);
  return request("/rest/v1/rpc/finance_waiver_mutate", { method: "POST",
    body: JSON.stringify({ t, a: actor, r: expectedRole(role), req: requestId, p: payload }) });
}

function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

function expectedRole(role: string) {
  const roles: Record<string, string> = { Admin: "admin", SuperAdmin: "super_admin", Ustadz: "ustadz", Pegawai: "pegawai", Walisantri: "wali_santri" };
  return roles[role] || "";
}

async function resolveTenantId(identifier: string) {
  const value = String(identifier || "").trim();
  if (!value) throw new SupabaseFinanceError(403, "Tenant aktif tidak ditemukan.");
  const lookup = async (column: "id" | "slug" | "legacy_tenant_key", key: string) => {
    const params = new URLSearchParams({ select: "id,status", [column]: "eq." + key, limit: "2" });
    return request("/rest/v1/tenants?" + params.toString());
  };
  let rows: Row[] = [];
  if (isUuid(value)) {
    const result = await lookup("id", value);
    if (Array.isArray(result)) rows = result;
  } else {
    const legacy = await lookup("legacy_tenant_key", value);
    if (Array.isArray(legacy)) rows = legacy;
    if (!rows.length) {
      const slug = await lookup("slug", value.toLowerCase());
      if (Array.isArray(slug)) rows = slug;
    }
  }
  if (rows.length !== 1 || String(rows[0]?.status || "").toLowerCase() !== "active") throw new SupabaseFinanceError(403, "Tenant aktif tidak ditemukan di Supabase.");
  return String(rows[0].id);
}

async function tenantRows(table: string, tenantId: string, select: string, order: string, extra: Record<string, string> = {}) {
  const params = new URLSearchParams({ select, tenant_id: "eq." + tenantId, order, limit: "5001", ...extra });
  return readPostgrestRowsInPages<Row>({
    request,
    path: `/rest/v1/${table}?${params.toString()}`,
    maxRows: 5000,
    onIncomplete: () => new SupabaseFinanceError(503, "Snapshot keuangan melebihi batas aman tampilan atau hasil pemindaian tidak lengkap."),
  });
}

async function activeReferenceItems(tenantId: string, domain: "finance_fee_type" | "finance_expense_category", ids?: string[]) {
  const params = new URLSearchParams({
    select: "id,code,name,description,organization_unit_id",
    tenant_id: "eq." + tenantId,
    domain: "eq." + domain,
    status: "eq.active",
    order: "name.asc,id.asc",
    limit: "1001",
  });
  if (ids) params.set("id", "in.(" + ids.join(",") + ")");
  const rows = await request("/rest/v1/tenant_reference_items?" + params.toString());
  if (!Array.isArray(rows) || rows.length > 1000) throw new SupabaseFinanceError(503, "Kategori keuangan tenant belum dapat dimuat dengan aman.");
  return rows as Row[];
}

export async function listSupabaseFinanceSnapshot(
  tenantIdentifier: string,
  actorUserId: string,
  role: string,
  modulePermissions?: Record<string, boolean> | null,
  options: { erpBudgetLedger?: boolean } = {},
) {
  const tenantId = await resolveTenantId(tenantIdentifier);
  const expected = expectedRole(role);
  if (!expected || !isUuid(actorUserId)) throw new SupabaseFinanceError(403, "Akun ini tidak dapat membaca keuangan tenant.");
  if (!["Admin", "SuperAdmin", "Ustadz", "Pegawai", "Walisantri"].includes(role)) throw new SupabaseFinanceError(403, "Role ini belum memiliki akses Finance Supabase.");
  const canRead = (permissionId: string) => isRolePermissionAllowed(role as UserRole, permissionId, modulePermissions);
  const canReadBills = canRead("finance.tab.bills") && canRead("finance.field.student-billing");
  const canReadExpenses = canRead("finance.tab.expenses") && canRead("finance.field.expense-requests");
  // Keuangan & Anggaran has its own field-level permission gate. This option
  // is only set by that authenticated route after checking its ERP permission.
  const canReadLedger = (canRead("finance.tab.ledger") && canRead("finance.field.ledger")) || options.erpBudgetLedger === true;
  if (!canReadBills && !canReadExpenses && !canReadLedger) {
    throw new SupabaseFinanceError(403, "Tidak ada bagian keuangan yang diberikan kepada akun ini.");
  }
  const profileParams = new URLSearchParams({ select: "user_id,role,status,organization_unit_id", tenant_id: "eq." + tenantId, user_id: "eq." + actorUserId, status: "eq.active", limit: "2" });
  const profiles = await request("/rest/v1/profiles?" + profileParams.toString());
  if (!Array.isArray(profiles) || profiles.length !== 1 || String(profiles[0]?.role || "").toLowerCase() !== expected) throw new SupabaseFinanceError(403, "Profil Finance Supabase tidak cocok dengan tenant aktif.");
  const isAdmin = role === "Admin" || role === "SuperAdmin";
  const isScopedRequester = role === "Ustadz" || role === "Pegawai";
  const unitRows = (canReadExpenses || canReadLedger || canReadBills) && (isAdmin || isScopedRequester)
    ? await tenantRows("organization_units", tenantId, "id,code,name,unit_type,status", "name.asc,code.asc,id.asc")
    : [];
  const activeUnits = unitRows.filter((unit) => String(unit.status || "").toLowerCase() === "active");
  const actorUnitKey = String(profiles[0]?.organization_unit_id || "").trim();
  const financeUnits = isAdmin
    ? activeUnits
    : isScopedRequester && actorUnitKey
      ? activeUnits.filter((unit) => String(unit.id) === actorUnitKey)
      : [];
  const unitNames = new Map(unitRows.map((unit) => [String(unit.id), String(unit.name || unit.code)]));
  let guardianStudentIds: string[] = [];
  let guardianCandidateIds: string[] = [];
  if (role === "Walisantri") {
    try {
      [guardianStudentIds, guardianCandidateIds] = await Promise.all([
        listGuardianStudentIds(tenantId, actorUserId, true),
        listGuardianCandidateIds(tenantId, actorUserId),
      ]);
    }
    catch { throw new SupabaseFinanceError(403, "Relasi akun Wali pada tenant ini belum dapat diverifikasi."); }
    if (!guardianStudentIds.length && !guardianCandidateIds.length) {
      throw new SupabaseFinanceError(403, "Akun Wali belum terhubung ke santri atau calon santri pada tenant ini.");
    }
  }
  const [studentBillRows, candidateBillRows, expenseRows, ledgerRows, students, controls, feeTypes, expenseCategories, classes] = await Promise.all([
    canReadBills && role === "Walisantri" && guardianStudentIds.length > 0
      ? tenantRows("finance_bills", tenantId, "id,student_id,candidate_id,student_name,grade,fee_type,period,amount,paid_amount,last_payment_amount,status,waived_at,bill_date,due_date,payment_method,proof_file,proof_storage_path,proof_storage_provider,uploaded_at,rejection_reason,receipt_no,paid_at,payment_type,organization_unit_id,finance_bill_discounts(gross_amount,discount_amount,reason)", "bill_date.desc,id.desc", { student_id: "in.(" + guardianStudentIds.join(",") + ")" })
      : canReadBills && isAdmin ? tenantRows("finance_bills", tenantId, "id,student_id,candidate_id,student_name,grade,fee_type,period,amount,paid_amount,last_payment_amount,status,waived_at,bill_date,due_date,payment_method,proof_file,proof_storage_path,proof_storage_provider,uploaded_at,rejection_reason,receipt_no,paid_at,payment_type,organization_unit_id,finance_bill_discounts(gross_amount,discount_amount,reason)", "bill_date.desc,id.desc") : Promise.resolve([]),
    canReadBills && role === "Walisantri" && guardianCandidateIds.length > 0
      ? tenantRows("finance_bills", tenantId, "id,student_id,candidate_id,student_name,grade,fee_type,period,amount,paid_amount,last_payment_amount,status,waived_at,bill_date,due_date,payment_method,proof_file,proof_storage_path,proof_storage_provider,uploaded_at,rejection_reason,receipt_no,paid_at,payment_type,organization_unit_id,finance_bill_discounts(gross_amount,discount_amount,reason)", "bill_date.desc,id.desc", { student_id: "is.null", candidate_id: "in.(" + guardianCandidateIds.join(",") + ")" })
      : Promise.resolve([]),
    canReadExpenses && isAdmin
      ? tenantRows("finance_expenses", tenantId, "id,unit_id,category,description,amount,expense_date,status,department,requester_user_id,requester_name,reviewed_by_user_id,reviewed_at,rejection_reason,created_at", "expense_date.desc,id.desc")
      : canReadExpenses && isScopedRequester && financeUnits.length === 1
        ? tenantRows("finance_expenses", tenantId, "id,unit_id,category,description,amount,expense_date,status,department,requester_user_id,requester_name,reviewed_by_user_id,reviewed_at,rejection_reason,created_at", "expense_date.desc,id.desc", { requester_user_id: "eq." + actorUserId, unit_id: "eq." + String(financeUnits[0].id) })
        : Promise.resolve([]),
    canReadLedger && isAdmin ? tenantRows("finance_ledger", tenantId, "id,unit_id,entry_type,source_type,source_id,description,amount,payment_method,receipt_no,actor_user_id,posted_at", "posted_at.desc,id.desc") : Promise.resolve([]),
    canReadBills && isAdmin && canRead("finance.action.issue-bill") ? tenantRows("students", tenantId, "id,name,grade,status,class_id", "grade.asc,name.asc,id.asc") : Promise.resolve([]),
    canRead("finance.action.manage-lock") ? request("/rest/v1/finance_controls?" + new URLSearchParams({ select: "finance_locked", tenant_id: "eq." + tenantId, limit: "2" }).toString()) : Promise.resolve([]),
    canReadBills && isAdmin && (canRead("finance.action.issue-bill") || canRead("finance.action.manage-waiver-policy") ||
      canRead("finance.action.request-waiver")) ? activeReferenceItems(tenantId, "finance_fee_type") : Promise.resolve([]),
    canReadExpenses && (isAdmin || isScopedRequester) && canRead("finance.action.submit-expense") ? activeReferenceItems(tenantId, "finance_expense_category") : Promise.resolve([]),
    canReadBills && isAdmin && canRead("finance.action.issue-bill")
      ? tenantRows("master_data_records", tenantId, "id,name,status", "name.asc,id.asc", { category: "eq.Kelas" }) : Promise.resolve([]),
  ]);
  const billRows = [...studentBillRows, ...candidateBillRows];
  const discountFor = (row: Row): Row | undefined => Array.isArray(row.finance_bill_discounts)
    ? row.finance_bill_discounts[0] : row.finance_bill_discounts || undefined;
  const classNames = new Map(classes.map((row: Row) => [String(row.id), String(row.name || "")]));
  const normalizedExpenses = expenseRows.map((row) => ({
    id: String(row.id), category: String(row.category), description: String(row.description), amount: Number(row.amount),
    date: String(row.expense_date), status: String(row.status), department: String(row.department),
    unitId: row.unit_id ? String(row.unit_id) : null,
    unitName: row.unit_id ? unitNames.get(String(row.unit_id)) || "Unit tidak aktif / belum dipetakan" : "Unit lama / belum dipetakan",
    requester: String(row.requester_name),
    isOwnRequest: String(row.requester_user_id || "") === actorUserId,
    rejectionReason: canRead("finance.field.expense-approval") ? row.rejection_reason || "" : "",
  }));
  const normalizedBills = billRows.map((row) => ({
    id: String(row.id), santriId: row.student_id ? String(row.student_id) : "", santriName: String(row.student_name), grade: String(row.grade || ""), isCandidate: !row.student_id && !!row.candidate_id,
    subjectKey: row.student_id ? "student:" + String(row.student_id) : row.candidate_id ? "candidate:" + String(row.candidate_id) : "",
    type: String(row.fee_type), period: String(row.period), amount: Number(row.amount), paidAmount: Number(row.paid_amount),
    ...(discountFor(row) ? { discount: { grossAmount: Number(discountFor(row)!.gross_amount),
      amount: Number(discountFor(row)!.discount_amount), reason: String(discountFor(row)!.reason) } } : {}),
    status: String(row.status), waivedAt: row.waived_at || null, date: String(row.bill_date), dueDate: row.due_date || null, paymentMethod: row.payment_method || null,
    proofFile: canRead("finance.field.payment-proof") ? row.proof_file || null : null,
    proofAvailable: canRead("finance.field.payment-proof") && row.proof_storage_provider === "supabase" && typeof row.proof_storage_path === "string",
    uploadedAt: canRead("finance.field.payment-proof") ? row.uploaded_at || null : null,
    rejectionReason: canRead("finance.field.payment-proof") ? row.rejection_reason || "" : "",
    receiptNo: canRead("finance.field.payment-proof") ? row.receipt_no || null : null,
    paidAt: canRead("finance.field.payment-proof") ? row.paid_at || null : null,
    lastPaymentAmount: canRead("finance.field.payment-proof") && row.last_payment_amount != null ? Number(row.last_payment_amount) : null,
    paymentType: row.payment_type || null, unitId: row.organization_unit_id ? String(row.organization_unit_id) : null,
    unitName: row.organization_unit_id ? unitNames.get(String(row.organization_unit_id)) || "Unit tidak aktif" : "Belum dipetakan",
  }));
  return {
    bills: normalizedBills,
    units: financeUnits.map((unit) => ({ id: String(unit.id), code: String(unit.code), name: String(unit.name), unitType: String(unit.unit_type) })),
    expenses: normalizedExpenses,
    ledger: ledgerRows.map((row) => ({ id: String(row.id), type: String(row.entry_type), sourceType: String(row.source_type), sourceId: String(row.source_id), description: String(row.description), amount: Number(row.amount), paymentMethod: row.payment_method || null, receiptNo: row.receipt_no || null, unitId: row.unit_id ? String(row.unit_id) : null, unitName: row.unit_id ? unitNames.get(String(row.unit_id)) || "Unit tidak aktif / belum dipetakan" : "Unit lama / belum dipetakan", date: String(row.posted_at) })),
    students: students
      .filter((row) => !["archived", "archive", "arsip", "inactive", "nonaktif", "tidak aktif", "alumni", "graduated", "lulus", "dikeluarkan"].includes(String(row.status || "").trim().toLowerCase()))
      .map((row) => {
        return { id: String(row.id), name: String(row.name || ""), grade: String(row.grade || ""),
          classId: String(row.class_id || ""), className: classNames.get(String(row.class_id || "")) || "" };
      }),
    financeLocked: Array.isArray(controls) && controls.length === 1 ? controls[0].finance_locked === true : false,
    feeTypes: (feeTypes as Row[]).map((row) => ({ id: String(row.id), code: String(row.code), name: String(row.name), description: String(row.description || "") })),
    expenseCategories: (expenseCategories as Row[]).map((row) => ({ id: String(row.id), code: String(row.code), name: String(row.name), description: String(row.description || "") })),
  };
}

export async function getSupabaseFinanceBill(tenantIdentifier: string, billId: string) {
  const tenantId = await resolveTenantId(tenantIdentifier);
  if (!isUuid(billId)) throw new SupabaseFinanceError(400, "ID tagihan tidak valid.");
  const params = new URLSearchParams({ select: "id,student_id,candidate_id,status,proof_file,proof_storage_path,proof_storage_provider,amount,paid_amount", tenant_id: "eq." + tenantId, id: "eq." + billId, limit: "2" });
  const rows = await request("/rest/v1/finance_bills?" + params.toString());
  if (!Array.isArray(rows) || rows.length !== 1) throw new SupabaseFinanceError(404, "Tagihan tidak ditemukan pada tenant.");
  return rows[0] as Row;
}

async function rpc(name: string, body: Row) {
  const result = await request("/rest/v1/rpc/" + name, { method: "POST", body: JSON.stringify(body) });
  if (!result || typeof result !== "object" || result.success !== true) throw new SupabaseFinanceError(503, "Backend Finance belum mengonfirmasi transaksi.");
  return result as Row;
}

function validRequestId(value: unknown) {
  const id = String(value || "").trim();
  if (!isUuid(id)) throw new SupabaseFinanceError(400, "Kunci permintaan tidak valid.");
  return id;
}

export async function createSupabaseFinanceBills(tenantIdentifier: string, actorId: string, role: string, value: unknown, installments = false) {
  const tenantId = await resolveTenantId(tenantIdentifier);
  const expected = expectedRole(role);
  if (!expected || !["admin", "super_admin"].includes(expected) || !value || typeof value !== "object" || Array.isArray(value)) throw new SupabaseFinanceError(403, "Hanya Admin tenant yang dapat menerbitkan tagihan.");
  const input = value as Row;
  const requestId = validRequestId(input.clientRequestId);
  let discount: { amount: number; reason: "scholarship" | "discount" } | undefined;
  if (input.discount !== undefined) {
    const d = input.discount;
    if (installments || !d || typeof d !== "object" || Array.isArray(d)
      || !Number.isSafeInteger(d.amount) || d.amount <= 0
      || !["scholarship", "discount"].includes(d.reason)) {
      throw new SupabaseFinanceError(400, "Potongan atau beasiswa tidak valid.");
    }
    discount = { amount: d.amount, reason: d.reason };
  }
  if (!Array.isArray(input.items) || input.items.length < 1 || input.items.length > 500) throw new SupabaseFinanceError(400, "Jumlah tagihan harus 1 sampai 500.");
  const items = input.items.map((entry: any) => {
    const studentId = String(entry?.studentId || "").trim();
    const feeTypeReferenceId = String(entry?.feeTypeReferenceId || "").trim();
    const period = String(entry?.period || "").trim();
    const amount = Number(entry?.amount);
    const dueDate = String(entry?.dueDate || "").trim();
    const paymentType = String(entry?.paymentType || "").trim();
    if (paymentType && paymentType !== "tuition") throw new SupabaseFinanceError(400, "Jenis pencatatan tidak valid.");
    if (dueDate && (!/^\d{4}-\d{2}-\d{2}$/.test(dueDate) || !Number.isFinite(Date.parse(dueDate)) || new Date(dueDate).toISOString().slice(0, 10) !== dueDate)) throw new SupabaseFinanceError(400, "Tanggal jatuh tempo tidak valid.");
    if (!isUuid(studentId) || !isUuid(feeTypeReferenceId) || !period || period.length > 80 || !Number.isSafeInteger(amount) || amount <= 0) throw new SupabaseFinanceError(400, "Santri, kategori jenis tagihan, periode, atau nominal tidak valid.");
    return { studentId, feeTypeReferenceId, period, amount, ...(dueDate ? { dueDate } : {}), ...(paymentType ? { paymentType } : {}) };
  });
  const feeTypeIds = [...new Set(items.map((item) => item.feeTypeReferenceId))];
  const references = await activeReferenceItems(tenantId, "finance_fee_type", feeTypeIds);
  const namesById = new Map(references.map((row) => [String(row.id), String(row.name)]));
  if (namesById.size !== feeTypeIds.length) throw new SupabaseFinanceError(400, "Pilih jenis tagihan aktif yang tersedia pada tenant ini.");
  const normalizedItems = items.map((item) => ({ studentId: item.studentId, feeType: namesById.get(item.feeTypeReferenceId)!, period: item.period, amount: item.amount, ...(item.dueDate ? { dueDate: item.dueDate } : {}), ...(item.paymentType ? { paymentType: item.paymentType } : {}) }));
  if (discount) {
    if (normalizedItems.some((item) => discount!.amount >= item.amount)) throw new SupabaseFinanceError(400, "Potongan harus lebih kecil dari nominal tagihan.");
    const discountedItems = normalizedItems.map(({ amount, ...item }) => ({
      ...item, grossAmount: amount, discountAmount: discount!.amount, discountReason: discount!.reason,
    }));
    return rpc("create_tenant_discounted_bills", { t: tenantId, a: actorId, r: expected, items: discountedItems, req: requestId });
  }
  if (installments) {
    if (normalizedItems.length < 2 || normalizedItems.some((item) => !item.dueDate)) throw new SupabaseFinanceError(400, "Cicilan memerlukan sedikitnya dua tagihan dengan jatuh tempo.");
    return rpc("create_tenant_finance_installment_bills", { t: tenantId, a: actorId, r: expected, items: normalizedItems, req: requestId });
  }
  return rpc("create_tenant_finance_bills", { p_tenant_id: tenantId, p_actor_user_id: actorId, p_expected_role: expected, p_items: normalizedItems, p_client_request_id: requestId });
}

export async function createSupabaseFinanceExpense(tenantIdentifier: string, actorId: string, role: string, requesterName: string, actorUnitKey: string | undefined, value: unknown) {
  const tenantId = await resolveTenantId(tenantIdentifier);
  const expected = expectedRole(role);
  if (!expected || !["admin", "super_admin", "ustadz", "pegawai"].includes(expected) || !value || typeof value !== "object" || Array.isArray(value)) throw new SupabaseFinanceError(403, "Role ini tidak dapat mengajukan pengeluaran.");
  const item = value as Row;
  const categoryReferenceId = String(item.categoryReferenceId || "").trim();
  const description = String(item.description || "").trim();
  const requestedUnitId = String(item.unitId || "").trim();
  const amount = Number(item.amount);
  const expenseDate = String(item.expenseDate || "").trim();
  if (!isUuid(categoryReferenceId) || !description || description.length > 1000 || !Number.isSafeInteger(amount) || amount <= 0 || !/^\d{4}-\d{2}-\d{2}$/.test(expenseDate)) throw new SupabaseFinanceError(400, "Kategori, uraian, unit, nominal, atau tanggal tidak valid.");
  const unitKey = role === "Ustadz" || role === "Pegawai" ? String(actorUnitKey || "").trim() : requestedUnitId;
  if (!unitKey) throw new SupabaseFinanceError(403, "Unit kerja belum ditetapkan pada profil akun ini.");
  const unitFilter = isUuid(unitKey)
    ? { id: "eq." + unitKey }
    : { code: "eq." + unitKey.toUpperCase() };
  const unitParams = new URLSearchParams({ select: "id,name", tenant_id: "eq." + tenantId, status: "eq.active", limit: "2", ...unitFilter });
  const units = await request("/rest/v1/organization_units?" + unitParams.toString());
  if (!Array.isArray(units) || units.length !== 1 || !isUuid(String(units[0]?.id || ""))) {
    throw new SupabaseFinanceError(403, "Pilih satu unit organisasi yang aktif pada tenant ini.");
  }
  const unitId = String(units[0].id);
  const department = String(units[0].name || "").trim();
  if (!department) throw new SupabaseFinanceError(409, "Nama unit organisasi belum tersedia untuk pencatatan pengeluaran.");
  const categoryRows = await activeReferenceItems(tenantId, "finance_expense_category", [categoryReferenceId]);
  if (categoryRows.length !== 1) throw new SupabaseFinanceError(400, "Pilih kategori pengeluaran aktif pada tenant ini.");
  const category = String(categoryRows[0].name);
  return rpc("create_tenant_finance_expense_for_unit", {
    p_tenant_id: tenantId, p_actor_user_id: actorId, p_expected_role: expected, p_unit_id: unitId, p_category: category,
    p_description: description, p_department: department, p_amount: amount, p_expense_date: expenseDate,
    p_requester_name: String(requesterName || "Pengguna").trim().slice(0, 180), p_client_request_id: validRequestId(item.clientRequestId),
  });
}

export async function reviewSupabaseFinanceExpense(tenantIdentifier: string, actorId: string, role: string, value: unknown) {
  const tenantId = await resolveTenantId(tenantIdentifier);
  const item = value && typeof value === "object" && !Array.isArray(value) ? value as Row : {};
  const action = String(item.action || "");
  const expenseId = String(item.expenseId || "");
  const reason = String(item.rejectionReason || "").trim();
  if (!isUuid(expenseId) || !["approve", "reject"].includes(action) || (action === "reject" && (!reason || reason.length > 1000))) throw new SupabaseFinanceError(400, "Keputusan pengeluaran tidak valid.");
  return rpc("review_tenant_finance_expense", {
    p_tenant_id: tenantId, p_actor_user_id: actorId, p_expected_role: expectedRole(role), p_expense_id: expenseId,
    p_action: action, p_rejection_reason: reason || null, p_client_request_id: validRequestId(item.clientRequestId),
  });
}

export async function reviewSupabaseFinanceBill(tenantIdentifier: string, actorId: string, role: string, value: unknown) {
  const tenantId = await resolveTenantId(tenantIdentifier);
  const item = value && typeof value === "object" && !Array.isArray(value) ? value as Row : {};
  const action = String(item.action || "");
  const billId = String(item.billId || "");
  const methodOrReason = String(item.methodOrReason || "").trim();
  if (!isUuid(billId) || !["settle", "reject"].includes(action) || !methodOrReason || methodOrReason.length > (action === "settle" ? 100 : 1000)) throw new SupabaseFinanceError(400, "Keputusan tagihan tidak valid.");
  return rpc("review_tenant_finance_bill", {
    p_tenant_id: tenantId, p_actor_user_id: actorId, p_expected_role: expectedRole(role), p_bill_id: billId,
    p_action: action, p_method_or_reason: methodOrReason, p_client_request_id: validRequestId(item.clientRequestId),
  });
}

export async function settleSupabaseFinanceCashier(tenantIdentifier: string, actorId: string, role: string, value: unknown) {
  const tenantId = await resolveTenantId(tenantIdentifier);
  const item = value && typeof value === "object" && !Array.isArray(value) ? value as Row : {};
  const bills: unknown = item.billIds;
  const tendered = Number(item.tendered), total = Number(item.total);
  if (!Array.isArray(bills) || bills.length < 1 || bills.length > 25 || bills.some(id => typeof id !== "string" || !isUuid(id))
    || new Set(bills).size !== bills.length || !Number.isSafeInteger(total) || total <= 0
    || !Number.isSafeInteger(tendered) || tendered < total || tendered > 999999999999) {
    throw new SupabaseFinanceError(400, "Pilihan tagihan atau nominal pembayaran tidak valid.");
  }
  return rpc("settle_tenant_finance_cashier", { p_tenant: tenantId, p_actor: actorId, p_role: expectedRole(role),
    p_bills: bills, p_tendered: tendered, p_expected_total: total, p_request: validRequestId(item.clientRequestId) });
}

export async function recordSupabaseFinanceInstallment(tenant: string, actor: string, role: string, value: unknown) {
  const item = value && typeof value === "object" && !Array.isArray(value) ? value as Row : {};
  const billId = String(item.billId || ""), amount = Number(item.amount);
  if (!isUuid(billId) || !Number.isSafeInteger(amount) || amount <= 0 || amount > 999999999999)
    throw new SupabaseFinanceError(400, "Tagihan atau nominal pembayaran tidak valid.");
  const t = await resolveTenantId(tenant);
  return request("/rest/v1/rpc/record_finance_bill_installment", { method: "POST",
    body: JSON.stringify({ t, a: actor, r: expectedRole(role), b: billId, amount_paid: amount, req: validRequestId(item.clientRequestId) }) });
}

export async function financeBillPaymentHistory(tenant: string, actor: string, role: string, billId: string) {
  if (!isUuid(billId)) throw new SupabaseFinanceError(400, "Tagihan tidak valid.");
  const t = await resolveTenantId(tenant);
  return request("/rest/v1/rpc/finance_bill_payment_history", { method: "POST",
    body: JSON.stringify({ t, a: actor, r: expectedRole(role), b: billId }) });
}

export async function setSupabaseFinanceLock(tenantIdentifier: string, actorId: string, role: string, value: unknown) {
  const tenantId = await resolveTenantId(tenantIdentifier);
  const item = value && typeof value === "object" && !Array.isArray(value) ? value as Row : {};
  if (typeof item.locked !== "boolean") throw new SupabaseFinanceError(400, "Status buku tidak valid.");
  return rpc("set_tenant_finance_lock", {
    p_tenant_id: tenantId, p_actor_user_id: actorId, p_expected_role: expectedRole(role), p_locked: item.locked,
    p_client_request_id: validRequestId(item.clientRequestId),
  });
}

export async function registerSupabaseFinanceProof(tenantIdentifier: string, actorId: string, role: string, billId: string, storagePath: string, fileName: string, paymentMethod: string, fileSha256: string, requestId: string) {
  if (!/^[0-9a-f]{64}$/i.test(fileSha256)) throw new SupabaseFinanceError(400, "Fingerprint berkas bukti tidak valid.");
  const tenantId = await resolveTenantId(tenantIdentifier);
  return rpc("register_tenant_finance_payment_proof", {
    p_tenant_id: tenantId, p_actor_user_id: actorId, p_expected_role: expectedRole(role), p_bill_id: billId,
    p_storage_path: storagePath, p_file_name: fileName, p_payment_method: paymentMethod, p_file_sha256: fileSha256.toLowerCase(), p_client_request_id: validRequestId(requestId),
  });
}
