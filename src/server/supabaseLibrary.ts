import { tenantBusinessDate } from "../utils/businessDate";

import { readPostgrestRowsInPages } from "./postgrestPagination";
import { listSupabaseReferenceItems } from "./supabaseReferenceCatalog";
import type { StoredUserProfile } from "./identityStore";
import { isRolePermissionAllowed, libraryStudentScope, type UserRole } from "../rbac";

type Row = Record<string, any>;

export class SupabaseLibraryError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = "SupabaseLibraryError";
    this.status = status;
  }
}

function serviceConfig() {
  const baseUrl = String(process.env.SUPABASE_URL || "").trim().replace(/\/+$/, "");
  const key = String(process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (!baseUrl || !key) throw new SupabaseLibraryError(503, "Layanan ini belum tersedia saat ini. Silakan hubungi administrator pesantren.");
  return { baseUrl, key };
}

async function request(path: string, init: RequestInit = {}) {
  const { baseUrl, key } = serviceConfig();
  const headers = new Headers(init.headers || {});
  headers.set("apikey", key);
  if (key.startsWith("sb_secret_")) headers.delete("Authorization");
  else headers.set("Authorization", "Bearer " + key);
  headers.set("Accept", "application/json");
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  const response = await fetch(baseUrl + path, { ...init, headers, cache: "no-store" });
  const raw = await response.text();
  let payload: any = null;
  if (raw) { try { payload = JSON.parse(raw); } catch { payload = null; } }
  if (!response.ok) {
    const code = String(payload?.code || "");
    if (["23505", "23503", "23514", "40001", "PT409"].includes(code) || response.status === 409) {
      throw new SupabaseLibraryError(409, payload?.message || "Perubahan bertentangan dengan transaksi perpustakaan tenant.");
    }
    if (["22023", "22007", "22008", "22P02"].includes(code) || response.status === 400) throw new SupabaseLibraryError(400, payload?.message || "Data perpustakaan tidak valid.");
    if (code === "P0002" || response.status === 404) throw new SupabaseLibraryError(404, payload?.message || "Data tidak ditemukan pada tenant.");
    if (code === "42501" || response.status === 403) throw new SupabaseLibraryError(403, "Operasi perpustakaan ditolak oleh kebijakan tenant.");
    const diagnosticCode = /^[0-9A-Z]{5}$/i.test(code) ? code.toUpperCase() : "UPSTREAM_ERROR";
    console.error("Supabase library request failed:", response.status, diagnosticCode);
    throw new SupabaseLibraryError(503, "Layanan perpustakaan belum dapat diproses.");
  }
  return payload;
}

function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

function validDate(value: unknown, label: string) {
  const date = typeof value === "string" ? value.trim() : "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new SupabaseLibraryError(400, `${label} tidak valid.`);
  const parsed = new Date(date + "T00:00:00.000Z");
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) throw new SupabaseLibraryError(400, `${label} tidak valid.`);
  return date;
}

function canonicalIsbn(value: unknown) {
  if (value == null || value === "") return "";
  if (typeof value !== "string") throw new SupabaseLibraryError(400, "ISBN harus berupa teks.");
  const raw = value.trim().toUpperCase();
  if (!raw) return "";
  if (raw.length > 32 || !/^[0-9X -]+$/.test(raw)) throw new SupabaseLibraryError(400, "Format ISBN tidak valid.");
  const canonical = raw.replace(/[ -]/g, "");
  if (!/^\d{9}[\dX]$/.test(canonical) && !/^\d{13}$/.test(canonical)) {
    throw new SupabaseLibraryError(400, "ISBN harus terdiri dari 10 atau 13 karakter yang valid.");
  }
  return canonical;
}

async function resolveTenant(identifier: string) {
  const normalized = String(identifier || "").trim();
  if (!normalized) throw new SupabaseLibraryError(403, "Tenant aktif tidak ditemukan.");
  const find = async (column: "id" | "legacy_tenant_key" | "slug", value: string) => {
    const params = new URLSearchParams({ select: "id,status,time_zone", [column]: "eq." + value, limit: "2" });
    return request("/rest/v1/tenants?" + params.toString());
  };
  let rows: Row[] = [];
  if (isUuid(normalized)) {
    const result = await find("id", normalized);
    if (Array.isArray(result)) rows = result;
  } else {
    const result = await find("legacy_tenant_key", normalized);
    if (Array.isArray(result)) rows = result;
    if (!rows.length) {
      const slugResult = await find("slug", normalized.toLowerCase());
      if (Array.isArray(slugResult)) rows = slugResult;
    }
  }
  if (rows.length !== 1 || String(rows[0]?.status || "").toLowerCase() !== "active") {
    throw new SupabaseLibraryError(403, "Tenant aktif tidak ditemukan di Supabase.");
  }
  return {
    id: String(rows[0].id),
    timeZone: String(rows[0].time_zone || "Asia/Jakarta"),
  };
}

async function resolveTenantId(identifier: string) {
  return (await resolveTenant(identifier)).id;
}

async function tenantRows(
  table: string,
  tenantId: string,
  select: string,
  order: string,
  extra: Record<string, string> = {},
  uniqueOrderColumn = "id",
) {
  const params = new URLSearchParams({ select, tenant_id: "eq." + tenantId, order, limit: "5001", ...extra });
  return readPostgrestRowsInPages<Row>({
    request,
    path: `/rest/v1/${table}?${params.toString()}`,
    maxRows: 5000,
    uniqueOrderColumn,
    onIncomplete: () => new SupabaseLibraryError(503, "Data perpustakaan melebihi batas aman tampilan atau hasil pemindaian tidak lengkap."),
  });
}

export async function listSupabaseLibrarySnapshot(
  tenantIdentifier: string,
  actor: Pick<StoredUserProfile, "role" | "linkedSantriId" | "modulePermissions">,
) {
  const tenant = await resolveTenant(tenantIdentifier);
  const tenantId = tenant.id;
  const scope = libraryStudentScope(actor.role, actor.linkedSantriId);
  if (scope.kind === "denied") {
    throw new SupabaseLibraryError(403, actor.role === "Santri" ? "Akun Santri belum ditautkan ke data santri yang sah." : "Role ini tidak memiliki akses ke data Perpustakaan.");
  }
  const isSantri = scope.kind === "linked-student";
  const linkedStudentId = isSantri ? scope.studentId : "";
  const canRead = (permissionId: string) => isRolePermissionAllowed(actor.role as UserRole, permissionId, actor.modulePermissions);
  const canReadCatalog = canRead("library.tab.catalog");
  const canReadCirculation = canRead("library.tab.circulation") && canRead("library.field.student-circulation");
  const canReadRoster = canRead("library.field.circulation-roster");
  if (!canRead("library.tab.dashboard") && !canReadCatalog && !canReadCirculation && !canRead("library.tab.digital")) {
    throw new SupabaseLibraryError(403, "Tidak ada bagian Perpustakaan yang diberikan kepada akun ini.");
  }
  const businessDate = tenantBusinessDate(new Date(), tenant.timeZone);
  const [books, circulationCounts, circulations, students, bookCategories] = await Promise.all([
    canReadCatalog || canReadCirculation
      ? tenantRows("library_books", tenantId, "id,title,author,category,category_reference_id,isbn,total_copies,shelf,status", "title.asc,id.asc", { status: "eq.active" })
      : Promise.resolve([]),
    canReadCatalog
      ? tenantRows("library_circulations", tenantId, "book_id,status", "id.asc")
      : Promise.resolve([]),
    canReadCirculation
      ? tenantRows("library_circulations", tenantId, "id,book_id,student_id,borrowed_on,due_on,returned_on,status", "borrowed_on.desc,id.desc", isSantri ? { student_id: "eq." + linkedStudentId } : {})
      : Promise.resolve([]),
    canReadCirculation && (canReadRoster || isSantri)
      ? tenantRows("students", tenantId, canReadRoster ? "id,name,nis,status" : "id,name,status", "name.asc,id.asc", isSantri ? { id: "eq." + linkedStudentId, status: "neq.Archived" } : { status: "neq.Archived" })
      : Promise.resolve([]),
    canReadCatalog ? listSupabaseReferenceItems(tenantId, "library_book_category") : Promise.resolve([]),
  ]);
  const inactiveStatuses = new Set(["archived", "archive", "arsip", "alumni", "graduated", "lulus", "inactive", "nonaktif", "tidak aktif", "dikeluarkan"]);
  const activeStudents = students.filter((student) => !inactiveStatuses.has(String(student.status || "").trim().toLowerCase()));
  const booksById = new Map(books.map((book) => [String(book.id), book]));
  const studentsById = new Map(students.map((student) => [String(student.id), student]));
  const counts = new Map<string, number>();
  for (const circulation of circulationCounts) if (circulation.status === "active") {
    counts.set(String(circulation.book_id), (counts.get(String(circulation.book_id)) || 0) + 1);
  }
  return {
    businessDate,
    books: canReadCatalog ? books.map((book) => ({
      id: String(book.id), title: String(book.title), author: String(book.author), category: String(book.category),
      categoryReferenceId: String(book.category_reference_id || ""),
      isbn: String(book.isbn || ""), totalCopies: Number(book.total_copies), shelf: String(book.shelf || ""),
      availableCopies: Math.max(0, Number(book.total_copies) - (counts.get(String(book.id)) || 0)),
    })) : [],
    bookCategories: canReadCatalog ? bookCategories.filter((item) => item.status === "active").map(({ id, code, name, description }) => ({ id, code, name, description })) : [],
    circulations: canReadCirculation ? circulations.map((item) => {
      const book = booksById.get(String(item.book_id));
      const student = studentsById.get(String(item.student_id));
      return {
        id: String(item.id), bookId: String(item.book_id), bookTitle: String(book?.title || "Buku tidak aktif"),
        studentId: canReadRoster || isSantri ? String(item.student_id) : "",
        student: canReadRoster || isSantri ? String(student?.name || "Santri tidak aktif") : "Santri",
        nis: canReadRoster ? String(student?.nis || "") : "", borrowDate: String(item.borrowed_on), dueDate: String(item.due_on),
        returnedDate: item.returned_on || null, status: item.status === "returned" ? "Returned" : "Active",
        fine: 0,
      };
    }) : [],
    students: canReadRoster ? activeStudents.map((student) => ({ id: String(student.id), name: String(student.name || ""), nis: String(student.nis || "") })) : [],
  };
}

export async function upsertSupabaseLibraryBook(tenantIdentifier: string, actorId: string, role: string, value: unknown) {
  const tenantId = await resolveTenantId(tenantIdentifier);
  if (!["Admin", "SuperAdmin", "Ustadz"].includes(role)) throw new SupabaseLibraryError(403, "Role ini tidak dapat mengelola katalog.");
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new SupabaseLibraryError(400, "Data buku tidak valid.");
  const item = value as Row;
  const id = item.id == null || item.id === "" ? null : String(item.id).trim();
  const requestId = String(item.clientRequestId || "").trim();
  const title = String(item.title || "").trim();
  const author = String(item.author || "").trim();
  const categoryReferenceId = String(item.categoryReferenceId || "").trim();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(categoryReferenceId)) {
    throw new SupabaseLibraryError(400, "Pilih kategori buku yang valid.");
  }
  const categories = await listSupabaseReferenceItems(tenantId, "library_book_category");
  const selectedCategory = categories.find((candidate) => candidate.id === categoryReferenceId && candidate.status === "active");
  if (!selectedCategory) throw new SupabaseLibraryError(400, "Kategori buku tidak aktif atau bukan milik tenant ini.");
  const category = selectedCategory.name;
  const isbn = canonicalIsbn(item.isbn);
  const shelf = String(item.shelf || "").trim();
  const totalCopies = Number(item.totalCopies);
  if ((id && !isUuid(id)) || !isUuid(requestId) || !title || title.length > 240 || !author || author.length > 180
    || !category || category.length > 100 || isbn.length > 32 || shelf.length > 80
    || !Number.isInteger(totalCopies) || totalCopies < 0 || totalCopies > 100000) {
    throw new SupabaseLibraryError(400, "Judul, penulis, kategori, eksemplar, atau kunci permintaan buku tidak valid.");
  }
  return request("/rest/v1/rpc/upsert_tenant_library_book_with_reference", {
    method: "POST",
    body: JSON.stringify({
      p_tenant_id: tenantId, p_book_id: id, p_title: title, p_author: author, p_category: category,
      p_category_reference_id: categoryReferenceId, p_isbn: isbn || null, p_total_copies: totalCopies, p_shelf: shelf || null,
      p_actor_user_id: actorId, p_expected_role: role === "SuperAdmin" ? "super_admin" : role.toLowerCase(),
      p_client_request_id: requestId,
    }),
  });
}

export async function checkoutSupabaseLibraryBook(tenantIdentifier: string, actorId: string, role: string, value: unknown) {
  const tenantId = await resolveTenantId(tenantIdentifier);
  if (!["Admin", "SuperAdmin", "Ustadz"].includes(role)) throw new SupabaseLibraryError(403, "Role ini tidak dapat mencatat peminjaman.");
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new SupabaseLibraryError(400, "Data peminjaman tidak valid.");
  const item = value as Row;
  const bookId = String(item.bookId || "").trim();
  const studentId = String(item.studentId || "").trim();
  const requestId = String(item.clientRequestId || "").trim();
  if (!isUuid(bookId) || !isUuid(studentId) || !isUuid(requestId)) throw new SupabaseLibraryError(400, "Buku, santri, dan kunci permintaan wajib valid.");
  const borrowedOn = validDate(item.borrowedOn, "Tanggal pinjam");
  const dueOn = validDate(item.dueOn, "Tanggal jatuh tempo");
  if (Date.parse(dueOn) < Date.parse(borrowedOn) || Date.parse(dueOn) > Date.parse(borrowedOn) + 90 * 86400000) {
    throw new SupabaseLibraryError(400, "Jatuh tempo harus antara tanggal pinjam dan 90 hari sesudahnya.");
  }
  return request("/rest/v1/rpc/checkout_tenant_library_book", {
    method: "POST",
    body: JSON.stringify({
      p_tenant_id: tenantId, p_book_id: bookId, p_student_id: studentId, p_borrowed_on: borrowedOn,
      p_due_on: dueOn, p_actor_user_id: actorId, p_expected_role: role === "SuperAdmin" ? "super_admin" : role.toLowerCase(),
      p_client_request_id: requestId,
    }),
  });
}

export async function returnSupabaseLibraryBook(tenantIdentifier: string, actorId: string, role: string, value: unknown) {
  const tenantId = await resolveTenantId(tenantIdentifier);
  if (!["Admin", "SuperAdmin", "Ustadz"].includes(role)) throw new SupabaseLibraryError(403, "Role ini tidak dapat mencatat pengembalian.");
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new SupabaseLibraryError(400, "Data pengembalian tidak valid.");
  const item = value as Row;
  const circulationId = String(item.circulationId || "").trim();
  const requestId = String(item.clientRequestId || "").trim();
  if (!isUuid(circulationId) || !isUuid(requestId)) throw new SupabaseLibraryError(400, "Transaksi dan kunci permintaan tidak valid.");
  const returnedOn = validDate(item.returnedOn, "Tanggal kembali");
  return request("/rest/v1/rpc/return_tenant_library_book", {
    method: "POST",
    body: JSON.stringify({
      p_tenant_id: tenantId, p_circulation_id: circulationId, p_returned_on: returnedOn,
      p_actor_user_id: actorId, p_expected_role: role === "SuperAdmin" ? "super_admin" : role.toLowerCase(),
      p_client_request_id: requestId,
    }),
  });
}

export async function listSupabaseLibraryFineManagement(tenantIdentifier: string) {
  const tenantId = await resolveTenantId(tenantIdentifier);
  const [policyRows, assessments, feeTypes] = await Promise.all([
    tenantRows("library_fine_policies", tenantId,
      "enabled,fee_type_reference_id,daily_rate,grace_days,maximum_amount,version,updated_at", "tenant_id.asc", {}, "tenant_id"),
    tenantRows("library_fine_assessments", tenantId,
      "id,circulation_id,student_id,fee_type_reference_id,fee_type_name,finance_period,policy_version,due_on,returned_on,days_late,grace_days,charged_days,daily_rate,maximum_amount,amount,status,finance_bill_id,assessed_at,decided_at,waiver_reason",
      "assessed_at.desc,id.desc"),
    listSupabaseReferenceItems(tenantId, "finance_fee_type", true),
  ]);
  const policyRow = policyRows[0];
  const feeTypeById = new Map(feeTypes.map((fee) => [fee.id, fee]));
  const policyFee = policyRow?.fee_type_reference_id ? feeTypeById.get(String(policyRow.fee_type_reference_id)) : undefined;
  const ids = (rows: Row[], key: string) => [...new Set(rows.map((row) => String(row[key] || "")).filter(Boolean))];
  const studentIds = ids(assessments, "student_id");
  const circulationIds = ids(assessments, "circulation_id");
  const inFilter = (values: string[]) => values.length ? "in.(" + values.join(",") + ")" : "in.(00000000-0000-4000-8000-000000000000)";
  const [students, circulations] = await Promise.all([
    studentIds.length ? tenantRows("students", tenantId, "id,name,nis", "id.asc", { id: inFilter(studentIds) }) : Promise.resolve([]),
    circulationIds.length ? tenantRows("library_circulations", tenantId, "id,book_id", "id.asc", { id: inFilter(circulationIds) }) : Promise.resolve([]),
  ]);
  const bookIds = ids(circulations, "book_id");
  const books = bookIds.length ? await tenantRows("library_books", tenantId, "id,title", "id.asc", { id: inFilter(bookIds) }) : [];
  const studentsById = new Map(students.map((row) => [String(row.id), row]));
  const circulationsById = new Map(circulations.map((row) => [String(row.id), row]));
  const booksById = new Map(books.map((row) => [String(row.id), row]));
  return {
    policy: policyRow ? {
      enabled: policyRow.enabled === true,
      feeTypeReferenceId: policyRow.fee_type_reference_id == null ? "" : String(policyRow.fee_type_reference_id),
      feeTypeName: String(policyFee?.name || ""),
      dailyRate: Number(policyRow.daily_rate || 0),
      graceDays: Number(policyRow.grace_days || 0),
      maximumAmount: policyRow.maximum_amount == null ? null : Number(policyRow.maximum_amount),
      version: Number(policyRow.version || 0),
      updatedAt: String(policyRow.updated_at || ""),
    } : { enabled: false, feeTypeReferenceId: "", feeTypeName: "", dailyRate: 0, graceDays: 0, maximumAmount: null, version: 0, updatedAt: "" },
    feeTypes: feeTypes.map((fee) => ({ id: fee.id, name: fee.name, status: fee.status, organizationUnitId: fee.organizationUnitId }))
      .filter((fee) => fee.organizationUnitId == null),
    assessments: assessments.map((row) => {
      const circulation = circulationsById.get(String(row.circulation_id));
      const student = studentsById.get(String(row.student_id));
      const book = circulation ? booksById.get(String(circulation.book_id)) : undefined;
      return {
        id: String(row.id), circulationId: String(row.circulation_id), studentId: String(row.student_id),
        student: String(student?.name || "Santri tidak aktif"), nis: String(student?.nis || ""),
        bookTitle: String(book?.title || "Buku tidak aktif"), feeTypeName: String(row.fee_type_name),
        financePeriod: String(row.finance_period), policyVersion: Number(row.policy_version),
        dueOn: String(row.due_on), returnedOn: String(row.returned_on), daysLate: Number(row.days_late),
        graceDays: Number(row.grace_days), chargedDays: Number(row.charged_days), dailyRate: Number(row.daily_rate),
        maximumAmount: row.maximum_amount == null ? null : Number(row.maximum_amount), amount: Number(row.amount),
        status: String(row.status) as "assessed" | "issued" | "waived",
        financeBillId: row.finance_bill_id == null ? null : String(row.finance_bill_id),
        assessedAt: String(row.assessed_at), decidedAt: row.decided_at == null ? null : String(row.decided_at),
        waiverReason: row.waiver_reason == null ? null : String(row.waiver_reason),
      };
    }),
  };
}

export async function saveSupabaseLibraryFinePolicy(tenantIdentifier: string, actorId: string, role: string, value: unknown) {
  const tenantId = await resolveTenantId(tenantIdentifier);
  const expectedRole = role === "SuperAdmin" ? "super_admin" : role.toLowerCase();
  const input = value && typeof value === "object" && !Array.isArray(value) ? value as Row : {};
  const enabled = input.enabled;
  const feeTypeReferenceId = String(input.feeTypeReferenceId || "").trim() || null;
  const dailyRate = Number(input.dailyRate);
  const graceDays = Number(input.graceDays);
  const maximumAmount = input.maximumAmount == null || input.maximumAmount === "" ? null : Number(input.maximumAmount);
  const expectedVersion = Number(input.expectedVersion);
  if (!isUuid(actorId) || !["admin", "super_admin"].includes(expectedRole)
    || typeof enabled !== "boolean" || (feeTypeReferenceId && !isUuid(feeTypeReferenceId))
    || !Number.isSafeInteger(dailyRate) || dailyRate < 0 || dailyRate > 1000000000
    || !Number.isSafeInteger(graceDays) || graceDays < 0 || graceDays > 90
    || (maximumAmount !== null && (!Number.isSafeInteger(maximumAmount) || maximumAmount <= 0 || maximumAmount > 999999999999))
    || !Number.isSafeInteger(expectedVersion) || expectedVersion < 0
    || (enabled && (!feeTypeReferenceId || dailyRate <= 0))) {
    throw new SupabaseLibraryError(400, "Pengaturan denda perlu jenis tagihan aktif, tarif bilangan bulat positif, toleransi 0–90 hari, dan versi yang masih berlaku.");
  }
  return request("/rest/v1/rpc/save_tenant_library_fine_policy", {
    method: "POST",
    body: JSON.stringify({
      p_tenant_id: tenantId, p_actor_user_id: actorId, p_expected_role: expectedRole,
      p_enabled: enabled, p_fee_type_reference_id: feeTypeReferenceId, p_daily_rate: dailyRate,
      p_grace_days: graceDays, p_maximum_amount: maximumAmount, p_expected_version: expectedVersion,
    }),
  });
}

export async function issueSupabaseLibraryFine(tenantIdentifier: string, actorId: string, role: string, assessmentIdValue: unknown, requestIdValue: unknown) {
  const tenantId = await resolveTenantId(tenantIdentifier);
  const assessmentId = String(assessmentIdValue || "").trim();
  const requestId = String(requestIdValue || "").trim();
  const expectedRole = role === "SuperAdmin" ? "super_admin" : role.toLowerCase();
  if (!isUuid(actorId) || !["admin", "super_admin"].includes(expectedRole) || !isUuid(assessmentId) || !isUuid(requestId)) {
    throw new SupabaseLibraryError(400, "Penilaian atau kunci penerbitan denda tidak valid.");
  }
  return request("/rest/v1/rpc/issue_tenant_library_fine", {
    method: "POST",
    body: JSON.stringify({ p_tenant_id: tenantId, p_assessment_id: assessmentId,
      p_actor_user_id: actorId, p_expected_role: expectedRole, p_client_request_id: requestId }),
  });
}

export async function waiveSupabaseLibraryFine(tenantIdentifier: string, actorId: string, role: string, assessmentIdValue: unknown, reasonValue: unknown, requestIdValue: unknown) {
  const tenantId = await resolveTenantId(tenantIdentifier);
  const assessmentId = String(assessmentIdValue || "").trim();
  const requestId = String(requestIdValue || "").trim();
  const reason = typeof reasonValue === "string" ? reasonValue.trim() : "";
  const expectedRole = role === "SuperAdmin" ? "super_admin" : role.toLowerCase();
  if (!isUuid(actorId) || !["admin", "super_admin"].includes(expectedRole) || !isUuid(assessmentId) || !isUuid(requestId)
    || reason.length < 10 || reason.length > 500) {
    throw new SupabaseLibraryError(400, "Alasan pembebasan harus 10–500 karakter dan kunci permintaan harus valid.");
  }
  return request("/rest/v1/rpc/waive_tenant_library_fine", {
    method: "POST",
    body: JSON.stringify({ p_tenant_id: tenantId, p_assessment_id: assessmentId,
      p_actor_user_id: actorId, p_expected_role: expectedRole, p_reason: reason, p_client_request_id: requestId }),
  });
}

export async function getSupabaseLibraryLegacyImportContext(tenantIdentifier: string) {
  const tenantId = await resolveTenantId(tenantIdentifier);
  const tenants = await request("/rest/v1/tenants?" + new URLSearchParams({
    select: "id,legacy_tenant_key", id: "eq." + tenantId, limit: "2",
  }).toString());
  const legacyTenantKey = Array.isArray(tenants) ? String(tenants[0]?.legacy_tenant_key || "").trim() : "";
  if (!legacyTenantKey) throw new SupabaseLibraryError(409, "Tenant belum memiliki pemetaan arsip Firestore lama.");
  const existingRows = await tenantRows(
    "library_books", tenantId,
    "id,title,author,isbn,source_system,source_record_id,source_fingerprint",
    "title.asc,id.asc",
  );
  return { tenantId, legacyTenantKey, existingRows };
}

export async function getSupabaseLibraryCirculationImportContext(tenantIdentifier: string) {
  const tenantId = await resolveTenantId(tenantIdentifier);
  const tenants = await request("/rest/v1/tenants?" + new URLSearchParams({
    select: "id,legacy_tenant_key", id: "eq." + tenantId, limit: "2",
  }).toString());
  const legacyTenantKey = Array.isArray(tenants) ? String(tenants[0]?.legacy_tenant_key || "").trim() : "";
  if (!legacyTenantKey) throw new SupabaseLibraryError(409, "Tenant belum memiliki pemetaan arsip Firestore lama.");
  const [books, students, existingCirculations] = await Promise.all([
    tenantRows("library_books", tenantId, "id,title,status,source_system,source_record_id", "title.asc,id.asc"),
    tenantRows("students", tenantId, "id,name,nis,status", "name.asc,id.asc"),
    tenantRows(
      "library_circulations", tenantId,
      "id,book_id,student_id,borrowed_on,due_on,returned_on,status,source_system,source_record_id,source_fingerprint",
      "borrowed_on.desc,id.desc",
    ),
  ]);
  return { tenantId, legacyTenantKey, books, students, existingCirculations };
}

export async function applySupabaseLegacyLibraryBooks(
  tenantId: string,
  actorId: string,
  snapshotFingerprint: string,
  sourceCount: number,
  items: Row[],
) {
  if (!isUuid(tenantId) || !isUuid(actorId) || !/^[0-9a-f]{64}$/.test(snapshotFingerprint)
    || !Number.isInteger(sourceCount) || sourceCount < 0 || sourceCount > 1000
    || !Array.isArray(items) || items.length > 1000 || items.length !== sourceCount) {
    throw new SupabaseLibraryError(400, "Snapshot impor katalog perpustakaan tidak valid.");
  }
  return request("/rest/v1/rpc/import_legacy_library_books", {
    method: "POST",
    body: JSON.stringify({ p_tenant_id: tenantId, p_actor_user_id: actorId, p_snapshot_fingerprint: snapshotFingerprint, p_source_count: sourceCount, p_rows: items }),
  });
}
export async function applySupabaseLegacyLibraryCirculations(
  tenantId: string,
  actorId: string,
  snapshotFingerprint: string,
  sourceCount: number,
  items: Row[],
) {
  if (!isUuid(tenantId) || !isUuid(actorId) || !/^[0-9a-f]{64}$/.test(snapshotFingerprint)
    || !Number.isInteger(sourceCount) || sourceCount < 1 || sourceCount > 1000
    || !Array.isArray(items) || items.length > 1000 || items.length !== sourceCount) {
    throw new SupabaseLibraryError(400, "Snapshot impor sirkulasi perpustakaan tidak valid.");
  }
  return request("/rest/v1/rpc/import_legacy_library_circulations", {
    method: "POST",
    body: JSON.stringify({
      p_tenant_id: tenantId,
      p_actor_user_id: actorId,
      p_snapshot_fingerprint: snapshotFingerprint,
      p_source_count: sourceCount,
      p_rows: items,
    }),
  });
}

