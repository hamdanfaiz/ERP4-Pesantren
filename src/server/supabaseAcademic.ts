import { readPostgrestRowsInPages } from "./postgrestPagination";
import { isAcademicSignatureRoles } from "../lib/academicReportLayout";
import { calculateDiniyahScore, DINIYAH_FAMILIES, type DiniyahComponents } from "../lib/diniyahScoring";
import {
  ACADEMIC_PORTAL_PAGE_SIZE,
  ACADEMIC_PORTAL_REPORT_PAGE_SIZE,
  buildAcademicPortalAssessmentParams,
  buildAcademicPortalReportParams,
  decodeAcademicPortalCursor,
  encodeAcademicPortalCursor,
} from "../lib/academicPortalPagination";
import {
  ACADEMIC_RECORD_PAGE_SIZE,
  AcademicRecordKind,
  buildAcademicRecordPageParams,
  decodeAcademicRecordCursor,
  encodeAcademicRecordCursor,
} from "../lib/academicRecordsPagination";
import {
  ACADEMIC_ROSTER_PAGE_SIZE,
  decodeAcademicRosterCursor,
  encodeAcademicRosterCursor,
  normalizeAcademicRosterSearch,
} from "../lib/academicRosterPagination";
import {
  ACADEMIC_CLASS_PAGE_SIZE,
  decodeAcademicClassCursor,
  encodeAcademicClassCursor,
  normalizeAcademicClassSearch,
} from "../lib/academicClassPagination";

type Row = Record<string, any>;

export class SupabaseAcademicError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = "SupabaseAcademicError";
    this.status = status;
  }
}

function config() {
  const baseUrl = String(process.env.SUPABASE_URL || "").trim().replace(/\/+$/, "");
  const key = String(process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (!baseUrl || !key) throw new SupabaseAcademicError(503, "Layanan ini belum tersedia saat ini. Silakan hubungi administrator pesantren.");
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
    if (["23505", "23503", "23514", "23P01", "40001", "55000"].includes(code) || response.status === 409) throw new SupabaseAcademicError(409, body?.message || "Data akademik bertentangan dengan catatan pesantren.");
    if (code === "P0002" || response.status === 404) throw new SupabaseAcademicError(404, body?.message || "Data akademik tidak ditemukan pada tenant.");
    if (code === "42501" || response.status === 403) throw new SupabaseAcademicError(403, "Operasi akademik ditolak oleh kebijakan tenant.");
    if (code === "22023" || response.status === 400) throw new SupabaseAcademicError(400, body?.message || "Data akademik tidak valid.");
    throw new SupabaseAcademicError(503, "Layanan Akademik Supabase belum dapat diproses.");
  }
  return body;
}

function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

async function resolveTenantId(identifier: string) {
  const value = String(identifier || "").trim();
  if (!value) throw new SupabaseAcademicError(403, "Tenant aktif tidak ditemukan.");
  const find = async (column: "id" | "slug" | "legacy_tenant_key", key: string) => {
    const params = new URLSearchParams({ select: "id,status", [column]: "eq." + key, limit: "2" });
    return request("/rest/v1/tenants?" + params.toString());
  };
  let rows: Row[] = [];
  if (isUuid(value)) {
    const result = await find("id", value);
    if (Array.isArray(result)) rows = result;
  } else {
    const legacy = await find("legacy_tenant_key", value);
    if (Array.isArray(legacy)) rows = legacy;
    if (!rows.length) {
      const slug = await find("slug", value.toLowerCase());
      if (Array.isArray(slug)) rows = slug;
    }
  }
  if (rows.length !== 1 || String(rows[0]?.status || "").toLowerCase() !== "active") throw new SupabaseAcademicError(403, "Tenant aktif tidak ditemukan di Supabase.");
  return String(rows[0].id);
}

function mapRecord(row: Row, unitsById: Map<string, Row>) {
  const unitId = String(row.organization_unit_id || "");
  return { ...(row.record_data && typeof row.record_data === "object" && !Array.isArray(row.record_data) ? row.record_data : {}),
    id: String(row.id), kind: String(row.kind), createdAt: row.created_at, updatedAt: row.updated_at,
    organizationUnitId: unitId || null, organizationUnitName: unitId ? String(unitsById.get(unitId)?.name || "Unit tidak tersedia") : null };
}

type AcademicUnitFilter = { mode: "all" | "unit" | "unassigned"; unitId?: string };

async function resolveAcademicUnitFilter(tenantId: string, role: string, actorUnitId: string | undefined, unitsEnabled: boolean, requestedFilter: unknown): Promise<AcademicUnitFilter> {
  if (!unitsEnabled) {
    if (requestedFilter != null && String(requestedFilter).trim()) throw new SupabaseAcademicError(400, "Filter unit belum diaktifkan.");
    return { mode: "all" };
  }
  if (role === "Ustadz") {
    if (!isUuid(String(actorUnitId || ""))) throw new SupabaseAcademicError(403, "Akun Ustadz belum ditetapkan ke unit organisasi aktif.");
    return { mode: "unit", unitId: String(actorUnitId) };
  }
  if (!requestedFilter || String(requestedFilter).trim() === "all") return { mode: "all" };
  const value = String(requestedFilter).trim();
  if (value === "unassigned") return { mode: "unassigned" };
  if (!isUuid(value)) throw new SupabaseAcademicError(400, "Filter unit akademik tidak valid.");
  const params = new URLSearchParams({ select: "id", tenant_id: "eq." + tenantId, id: "eq." + value, status: "eq.active", limit: "2" });
  const rows = await request("/rest/v1/organization_units?" + params.toString());
  if (!Array.isArray(rows) || rows.length !== 1) throw new SupabaseAcademicError(403, "Unit aktif tidak ditemukan pada tenant ini.");
  return { mode: "unit", unitId: value };
}

async function tenantRows(tenantId: string, role: string, actorId: string, unitsEnabled: boolean, filter: AcademicUnitFilter) {
  const params = new URLSearchParams({
    select: "id,kind,teacher_user_id,student_id,record_data,created_at,updated_at" + (unitsEnabled ? ",organization_unit_id" : ""),
    tenant_id: "eq." + tenantId,
    kind: "eq.schedule",
    deleted_at: "is.null",
    order: "updated_at.desc,id.asc",
    limit: "5001",
  });
  if (role === "Ustadz") params.set("teacher_user_id", "eq." + actorId);
  if (unitsEnabled && filter.mode === "unit") params.set("organization_unit_id", "eq." + filter.unitId);
  if (unitsEnabled && filter.mode === "unassigned") params.set("organization_unit_id", "is.null");
  return readPostgrestRowsInPages<Row>({
    request,
    path: "/rest/v1/academic_records?" + params.toString(),
    maxRows: 5000,
    onIncomplete: () => new SupabaseAcademicError(503, "Data akademik melebihi batas aman tampilan atau hasil pemindaian tidak lengkap."),
  });
}

async function academicRecordPageForScope(
  tenantId: string,
  actorId: string,
  role: string,
  unitsEnabled: boolean,
  filter: AcademicUnitFilter,
  kind: AcademicRecordKind,
  cursorValue?: unknown,
  knownUnits?: Map<string, Row>,
) {
  let cursor;
  try { cursor = decodeAcademicRecordCursor(cursorValue); }
  catch { throw new SupabaseAcademicError(400, "Kursor catatan akademik tidak valid. Muat ulang daftar."); }
  const params = buildAcademicRecordPageParams({
    tenantId,
    kind,
    includeOrganizationUnit: unitsEnabled,
    organizationUnitId: unitsEnabled && filter.mode === "unit" ? filter.unitId : null,
    includeUnassignedUnit: unitsEnabled && filter.mode === "unassigned",
    teacherUserId: role === "Ustadz" ? actorId : null,
    cursor,
  });
  const response = await request("/rest/v1/academic_records?" + params.toString());
  if (!Array.isArray(response) || response.length > ACADEMIC_RECORD_PAGE_SIZE + 1) {
    throw new SupabaseAcademicError(503, "Halaman catatan akademik belum dapat diverifikasi.");
  }
  const hasMore = response.length > ACADEMIC_RECORD_PAGE_SIZE;
  const rows = (response as Row[]).slice(0, ACADEMIC_RECORD_PAGE_SIZE);
  let unitsById = knownUnits || new Map<string, Row>();
  if (unitsEnabled && !knownUnits) {
    const unitIds = [...new Set(rows.map((row) => String(row.organization_unit_id || "")).filter(Boolean))];
    if (unitIds.length) {
      const unitParams = new URLSearchParams({
        select: "id,name",
        tenant_id: "eq." + tenantId,
        id: "in.(${ids})".replace("${ids}", unitIds.join(",")),
        limit: String(unitIds.length + 1),
      });
      const unitRows = await request("/rest/v1/organization_units?" + unitParams.toString());
      if (!Array.isArray(unitRows) || unitRows.length !== unitIds.length) {
        throw new SupabaseAcademicError(503, "Nama unit pada catatan akademik belum dapat diverifikasi.");
      }
      unitsById = new Map<string, Row>((unitRows as Row[]).map((row) => [String(row.id), row]));
    }
  }
  const records = rows.map((row) => ({
    ...mapRecord(row, unitsById),
    ...(kind === "assessment" ? { studentId: String(row.student_id || "") } : {}),
  }));
  const last = rows[rows.length - 1];
  const nextCursor = hasMore && last
    ? encodeAcademicRecordCursor({ createdAt: String(last.created_at || ""), id: String(last.id || "") })
    : null;
  return { records, hasMore, nextCursor };
}

async function academicRosterPageForScope(
  tenantId: string,
  actorId: string,
  role: string,
  unitsEnabled: boolean,
  filter: AcademicUnitFilter,
  searchValue: unknown,
  cursorValue?: unknown,
) {
  const expectedRole = role === "Admin" ? "admin" : role === "SuperAdmin" ? "super_admin" : role === "Ustadz" ? "ustadz" : "";
  if (!expectedRole || !isUuid(actorId)) throw new SupabaseAcademicError(403, "Akses roster Akademik tidak diizinkan.");
  let search: string;
  try { search = normalizeAcademicRosterSearch(searchValue); }
  catch (error) { throw new SupabaseAcademicError(400, error instanceof Error ? error.message : "Pencarian roster Akademik tidak valid."); }
  const scope = `${tenantId}:${actorId}:${expectedRole}:${unitsEnabled ? `${filter.mode}:${filter.unitId || ""}` : "all"}`;
  let cursor;
  try { cursor = decodeAcademicRosterCursor(cursorValue, { search, scope }); }
  catch (error) { throw new SupabaseAcademicError(400, error instanceof Error ? error.message : "Kursor roster Akademik tidak valid."); }
  const result = await request("/rest/v1/rpc/get_tenant_academic_roster_page", {
    method: "POST",
    body: JSON.stringify({
      p_tenant_id: tenantId,
      p_actor_user_id: actorId,
      p_expected_role: expectedRole,
      p_units_enabled: unitsEnabled,
      p_unit_mode: filter.mode,
      p_unit_id: filter.unitId || null,
      p_search: search,
      p_after_name: cursor?.name || null,
      p_after_id: cursor?.id || null,
      p_limit: ACADEMIC_ROSTER_PAGE_SIZE,
    }),
  });
  if (!result || typeof result !== "object" || result.success !== true
    || !Array.isArray(result.students) || result.students.length > ACADEMIC_ROSTER_PAGE_SIZE
    || typeof result.hasMore !== "boolean"
    || (result.hasMore && result.students.length !== ACADEMIC_ROSTER_PAGE_SIZE)) {
    throw new SupabaseAcademicError(503, "Halaman roster Akademik belum lengkap atau tidak dapat diverifikasi.");
  }
  const students = (result.students as Row[]).map((row) => {
    const unitId = String(row.organizationUnitId || "");
    if (!isUuid(String(row.id || "")) || typeof row.name !== "string" || !row.name.trim()
      || typeof row.nis !== "string" || typeof row.className !== "string"
      || (unitId && !isUuid(unitId))) throw new SupabaseAcademicError(503, "Ada santri dengan identitas roster tidak valid.");
    return { id: String(row.id), name: String(row.name), nis: String(row.nis), className: String(row.className), organizationUnitId: unitId || null };
  });
  let nextCursor: string | null = null;
  if (result.hasMore) {
    const rawCursor = result.nextCursor as Row | null;
    const lastStudent = students[students.length - 1];
    if (!rawCursor || typeof rawCursor.name !== "string" || rawCursor.name.length > 180
      || /[\u0000-\u001f\u007f]/u.test(rawCursor.name)
      || typeof rawCursor.id !== "string" || !lastStudent || rawCursor.id !== lastStudent.id) {
      throw new SupabaseAcademicError(503, "Kursor halaman roster Akademik belum konsisten.");
    }
    nextCursor = encodeAcademicRosterCursor({ name: rawCursor.name, id: rawCursor.id, search, scope });
  } else if (result.nextCursor != null) {
    throw new SupabaseAcademicError(503, "Halaman roster Akademik mengirim kursor yang tidak diharapkan.");
  }
  // Class references have their own searchable keyset endpoint. Never treat
  // the roster RPC's bounded legacy sample as a complete selector list.
  return { students, hasMore: result.hasMore, nextCursor };
}

export async function getSupabaseAcademicClassPage(
  tenantIdentifier: string,
  actorId: string,
  role: string,
  unitsEnabled: boolean,
  actorUnitId: string | undefined,
  requestedUnitFilter: unknown,
  searchValue: unknown,
  cursorValue?: unknown,
) {
  if (!isUuid(actorId) || !["Admin", "SuperAdmin", "Ustadz"].includes(role)) {
    throw new SupabaseAcademicError(403, "Akses daftar kelas Akademik tidak diizinkan.");
  }
  const tenantId = await resolveTenantId(tenantIdentifier);
  const filter = await resolveAcademicUnitFilter(tenantId, role, actorUnitId, unitsEnabled, requestedUnitFilter);
  let search: string;
  try { search = normalizeAcademicClassSearch(searchValue); }
  catch (error) { throw new SupabaseAcademicError(400, error instanceof Error ? error.message : "Pencarian kelas Akademik tidak valid."); }
  const expectedRole = role === "Admin" ? "admin" : role === "SuperAdmin" ? "super_admin" : "ustadz";
  const scope = `${tenantId}:${actorId}:${expectedRole}:${unitsEnabled ? `${filter.mode}:${filter.unitId || ""}` : "all"}`;
  let cursor;
  try { cursor = decodeAcademicClassCursor(cursorValue, { search, scope }); }
  catch (error) { throw new SupabaseAcademicError(400, error instanceof Error ? error.message : "Kursor kelas Akademik tidak valid."); }
  const result = await request("/rest/v1/rpc/get_tenant_academic_class_page", {
    method: "POST",
    body: JSON.stringify({
      p_tenant_id: tenantId,
      p_actor_user_id: actorId,
      p_expected_role: expectedRole,
      p_units_enabled: unitsEnabled,
      p_unit_mode: filter.mode,
      p_unit_id: filter.unitId || null,
      p_search: search,
      p_after_name: cursor?.name || null,
      p_after_id: cursor?.id || null,
      p_limit: ACADEMIC_CLASS_PAGE_SIZE,
    }),
  });
  if (!result || typeof result !== "object" || result.success !== true
    || !Array.isArray(result.classes) || result.classes.length > ACADEMIC_CLASS_PAGE_SIZE
    || typeof result.hasMore !== "boolean"
    || (result.hasMore && result.classes.length !== ACADEMIC_CLASS_PAGE_SIZE)) {
    throw new SupabaseAcademicError(503, "Halaman daftar kelas Akademik belum lengkap atau tidak dapat diverifikasi.");
  }
  const classes = (result.classes as Row[]).map((row) => {
    const id = String(row.id || "");
    const name = String(row.name || "").trim();
    const unitId = String(row.organizationUnitId || "");
    if (!id || id.length > 160 || /[\u0000-\u001f\u007f]/u.test(id) || !name || name.length > 180
      || (unitId && !isUuid(unitId))) throw new SupabaseAcademicError(503, "Ada referensi kelas yang tidak valid.");
    return { id, name, organizationUnitId: unitId || null };
  });
  let nextCursor: string | null = null;
  if (result.hasMore) {
    const rawCursor = result.nextCursor as Row | null;
    const last = classes[classes.length - 1];
    if (!rawCursor || typeof rawCursor.name !== "string" || rawCursor.name.length > 180
      || /[\u0000-\u001f\u007f]/u.test(rawCursor.name)
      || typeof rawCursor.id !== "string" || !last || rawCursor.id !== last.id) {
      throw new SupabaseAcademicError(503, "Kursor daftar kelas Akademik belum konsisten.");
    }
    nextCursor = encodeAcademicClassCursor({ name: rawCursor.name, id: rawCursor.id, search, scope });
  } else if (result.nextCursor != null) {
    throw new SupabaseAcademicError(503, "Daftar kelas mengirim kursor yang tidak diharapkan.");
  }
  return { classes, hasMore: result.hasMore, nextCursor };
}

export async function getSupabaseAcademicRosterPage(
  tenantIdentifier: string,
  actorId: string,
  role: string,
  unitsEnabled: boolean,
  actorUnitId: string | undefined,
  requestedUnitFilter: unknown,
  searchValue: unknown,
  cursorValue?: unknown,
) {
  if (!isUuid(actorId) || !["Admin", "SuperAdmin", "Ustadz"].includes(role)) {
    throw new SupabaseAcademicError(403, "Akses roster Akademik tidak diizinkan.");
  }
  const tenantId = await resolveTenantId(tenantIdentifier);
  const filter = await resolveAcademicUnitFilter(tenantId, role, actorUnitId, unitsEnabled, requestedUnitFilter);
  return academicRosterPageForScope(tenantId, actorId, role, unitsEnabled, filter, searchValue, cursorValue);
}

export async function getSupabaseAcademicRecordsPage(
  tenantIdentifier: string,
  actorId: string,
  role: string,
  unitsEnabled: boolean,
  actorUnitId: string | undefined,
  requestedUnitFilter: unknown,
  kindValue: unknown,
  cursorValue?: unknown,
) {
  if (!isUuid(actorId) || !["Admin", "SuperAdmin", "Ustadz"].includes(role)) {
    throw new SupabaseAcademicError(403, "Akses catatan Akademik tidak diizinkan.");
  }
  if (kindValue !== "schedule" && kindValue !== "journal" && kindValue !== "assessment") {
    throw new SupabaseAcademicError(400, "Jenis catatan akademik tidak valid.");
  }
  const tenantId = await resolveTenantId(tenantIdentifier);
  const filter = await resolveAcademicUnitFilter(tenantId, role, actorUnitId, unitsEnabled, requestedUnitFilter);
  return academicRecordPageForScope(tenantId, actorId, role, unitsEnabled, filter, kindValue, cursorValue);
}

export async function getSupabaseAcademicConflictSchedules(
  tenantIdentifier: string,
  actorId: string,
  role: string,
  unitsEnabled: boolean,
  actorUnitId: string | undefined,
  requestedUnitFilter: unknown,
) {
  if (!isUuid(actorId) || !["Admin", "SuperAdmin"].includes(role)) {
    throw new SupabaseAcademicError(403, "Pemeriksaan konflik jadwal hanya tersedia untuk Admin tenant.");
  }
  const tenantId = await resolveTenantId(tenantIdentifier);
  const filter = await resolveAcademicUnitFilter(tenantId, role, actorUnitId, unitsEnabled, requestedUnitFilter);
  const rows = await tenantRows(tenantId, role, actorId, unitsEnabled, filter);
  let unitsById = new Map<string, Row>();
  if (unitsEnabled) {
    const unitParams = new URLSearchParams({ select: "id,name", tenant_id: "eq." + tenantId, order: "id.asc", limit: "501" });
    const unitRows = await request("/rest/v1/organization_units?" + unitParams.toString());
    if (!Array.isArray(unitRows) || unitRows.length > 500) {
      throw new SupabaseAcademicError(503, "Jumlah unit melewati batas aman pemeriksaan konflik jadwal.");
    }
    unitsById = new Map<string, Row>((unitRows as Row[]).map((row) => [String(row.id), row]));
  }
  return {
    records: rows.map((row) => mapRecord(row, unitsById)),
    scannedCount: rows.length,
    complete: true,
  };
}

export async function getSupabaseAcademicSnapshot(
  tenantIdentifier: string,
  actorId: string,
  role: string,
  unitsEnabled = false,
  actorUnitId?: string,
  requestedUnitFilter?: unknown,
) {
  const tenantId = await resolveTenantId(tenantIdentifier);
  const filter = await resolveAcademicUnitFilter(tenantId, role, actorUnitId, unitsEnabled, requestedUnitFilter);
  const staffParams = new URLSearchParams({
    select: "user_id,display_name" + (unitsEnabled ? ",organization_unit_id" : ""),
    tenant_id: "eq." + tenantId,
    role: "eq.ustadz",
    status: "eq.active",
    order: "display_name.asc,user_id.asc",
    limit: "501",
  });
  if (unitsEnabled && filter.mode === "unit") {
    staffParams.set("organization_unit_id", "eq." + filter.unitId);
  } else if (unitsEnabled && filter.mode === "unassigned") {
    staffParams.set("user_id", "eq.00000000-0000-4000-8000-000000000000");
  }
  const referenceParams = new URLSearchParams({
    select: "id,domain,code,name,description,organization_unit_id",
    tenant_id: "eq." + tenantId,
    domain: "in.(academic_subject,academic_curriculum,academic_assessment_type,facility_resource)",
    status: "eq.active",
    order: "domain.asc,name.asc,id.asc",
    limit: "2001",
  });
  if (unitsEnabled && role === "Ustadz" && isUuid(String(actorUnitId || ""))) {
    referenceParams.set("or", "(organization_unit_id.is.null,organization_unit_id.eq." + actorUnitId + ")");
  }
  const [rosterPage, staffRows, unitRows, referenceRows, schedulePage, journalPage, assessmentPage] = await Promise.all([
    academicRosterPageForScope(tenantId, actorId, role, unitsEnabled, filter, "", undefined),
    request("/rest/v1/profiles?" + staffParams.toString()),
    unitsEnabled
      ? (() => {
        const unitParams = new URLSearchParams({ select: "id,name,code,status,unit_type", tenant_id: "eq." + tenantId, order: "name.asc,id.asc", limit: "501" });
        if (role === "Ustadz") unitParams.set("id", "eq." + actorUnitId);
        return request("/rest/v1/organization_units?" + unitParams.toString());
      })()
      : Promise.resolve([]),
    request("/rest/v1/tenant_reference_items?" + referenceParams.toString()),
    academicRecordPageForScope(tenantId, actorId, role, unitsEnabled, filter, "schedule", undefined),
    academicRecordPageForScope(tenantId, actorId, role, unitsEnabled, filter, "journal", undefined),
    academicRecordPageForScope(tenantId, actorId, role, unitsEnabled, filter, "assessment", undefined),
  ]);
  if (!Array.isArray(staffRows) || staffRows.length > 500 || !Array.isArray(unitRows) || unitRows.length > 500 || !Array.isArray(referenceRows) || referenceRows.length > 2000) {
    throw new SupabaseAcademicError(503, "Daftar pengajar, referensi, atau unit melewati batas aman tampilan.");
  }
  const unitsById = new Map<string, Row>((unitRows as Row[]).map((row) => [String(row.id), row]));
  const activeReference = (domain: string) => (referenceRows as Row[])
    .filter((row) => row.domain === domain)
    .map((row) => ({ id: String(row.id), code: String(row.code || ""), name: String(row.name || ""), description: String(row.description || ""), organizationUnitId: String(row.organization_unit_id || "") || null }));
  const students = rosterPage.students.map((row) => ({ ...row,
    organizationUnitName: row.organizationUnitId ? String(unitsById.get(row.organizationUnitId)?.name || "Unit tidak tersedia") : null }));
  const schedules = schedulePage.records;
  const journals = journalPage.records;
  const assessments = assessmentPage.records;
  const teachers = (staffRows as Row[])
    .filter((row) => role !== "Ustadz" || String(row.user_id) === actorId)
    .map((row) => {
      const unitId = String(row.organization_unit_id || "");
      return { id: String(row.user_id), name: String(row.display_name || ""), organizationUnitId: unitId || null,
        organizationUnitName: unitId ? String(unitsById.get(unitId)?.name || "Unit tidak tersedia") : null };
    });
  return { schedules, journals, assessments, recordPages: {
      schedule: { hasMore: schedulePage.hasMore, nextCursor: schedulePage.nextCursor },
      journal: { hasMore: journalPage.hasMore, nextCursor: journalPage.nextCursor },
      assessment: { hasMore: assessmentPage.hasMore, nextCursor: assessmentPage.nextCursor },
    }, students, studentPage: { hasMore: rosterPage.hasMore, nextCursor: rosterPage.nextCursor }, teachers,
    subjects: activeReference("academic_subject"), curricula: activeReference("academic_curriculum"),
    assessmentTypes: activeReference("academic_assessment_type"), facilities: activeReference("facility_resource"),
    units: (unitRows as Row[]).map((row) => ({ id: String(row.id), name: String(row.name || ""), code: String(row.code || ""), status: String(row.status || ""), unitType: String(row.unit_type || "") })),
    unitsEnabled, unitFilter: filter.mode === "unit" ? filter.unitId : filter.mode };
}

export async function getSupabaseUnmappedAcademicClasses(
  tenantIdentifier: string,
  actorId: string,
  role: string,
  offsetValue: unknown,
) {
  const tenantId = await resolveTenantId(tenantIdentifier);
  const expectedRole = role === "Admin" ? "admin" : role === "SuperAdmin" ? "super_admin" : "";
  const offsetText = offsetValue == null ? "0" : typeof offsetValue === "string" ? offsetValue.trim() : "";
  if (!expectedRole || !isUuid(actorId) || !/^(0|[1-9]\d{0,6})$/.test(offsetText) || Number(offsetText) > 1000000) {
    throw new SupabaseAcademicError(400, "Posisi daftar kelas tanpa unit tidak valid.");
  }
  const result = await request("/rest/v1/rpc/get_tenant_unmapped_academic_classes", {
    method: "POST",
    body: JSON.stringify({
      p_tenant_id: tenantId,
      p_actor_user_id: actorId,
      p_expected_role: expectedRole,
      p_limit: 100,
      p_offset: Number(offsetText),
    }),
  });
  if (!result || typeof result !== "object" || result.success !== true) {
    throw new SupabaseAcademicError(503, "Daftar kelas yang belum memiliki unit belum dapat dimuat.");
  }
  return result as Row;
}

export async function assignSupabaseAcademicClassUnit(
  tenantIdentifier: string,
  actorId: string,
  role: string,
  value: unknown,
) {
  const tenantId = await resolveTenantId(tenantIdentifier);
  const expectedRole = role === "Admin" ? "admin" : role === "SuperAdmin" ? "super_admin" : "";
  if (!expectedRole || !isUuid(actorId) || !value || typeof value !== "object" || Array.isArray(value)) {
    throw new SupabaseAcademicError(403, "Pemetaan kelas hanya tersedia untuk Admin tenant.");
  }
  const input = value as Row;
  const allowedKeys = new Set(["classId", "unitId", "clientRequestId"]);
  const classId = typeof input.classId === "string" ? input.classId.trim() : "";
  if (Object.keys(input).length !== allowedKeys.size
    || Object.keys(input).some((key) => !allowedKeys.has(key))
    || !classId || classId.length > 160 || /[\u0000-\u001f\u007f]/.test(classId)
    || !isUuid(String(input.unitId || ""))
    || !isUuid(String(input.clientRequestId || ""))) {
    throw new SupabaseAcademicError(400, "ID kelas, unit, atau kunci permintaan tidak valid.");
  }
  const result = await request("/rest/v1/rpc/assign_tenant_academic_class_unit", {
    method: "POST",
    body: JSON.stringify({
      p_tenant_id: tenantId,
      p_actor_user_id: actorId,
      p_expected_role: expectedRole,
      p_class_id: classId,
      p_unit_id: input.unitId,
      p_client_request_id: input.clientRequestId,
    }),
  });
  if (!result || typeof result !== "object" || result.success !== true) {
    throw new SupabaseAcademicError(503, "Backend belum mengonfirmasi pemetaan kelas.");
  }
  return result as Row;
}

export async function getSupabaseAcademicPortalStudent(tenantIdentifier: string, studentId: string) {
  const tenantId = await resolveTenantId(tenantIdentifier);
  if (!isUuid(studentId)) throw new SupabaseAcademicError(400, "Tautan data santri tidak valid.");
  const params = new URLSearchParams({
    select: "id,name,nis,grade,status",
    tenant_id: "eq." + tenantId,
    id: "eq." + studentId,
    limit: "2",
  });
  const rows = await request("/rest/v1/students?" + params.toString());
  const student = Array.isArray(rows) && rows.length === 1 ? rows[0] as Row : null;
  if (!student || !["active", "aktif"].includes(String(student.status || "").trim().toLowerCase())) {
    throw new SupabaseAcademicError(403, "Data santri aktif tidak ditemukan pada tenant ini.");
  }
  return {
    id: String(student.id),
    name: String(student.name || "Santri"),
    nis: String(student.nis || ""),
    className: String(student.grade || ""),
  };
}

export function mapSupabaseAcademicPortalAssessment(row: Row) {
  const record = row.record_data && typeof row.record_data === "object" && !Array.isArray(row.record_data) ? row.record_data : {};
  const score = Number(record.score);
  if (!isUuid(String(row.id || "")) || !Number.isFinite(score) || score < 0 || score > 100 || !Number.isFinite(Date.parse(String(row.updated_at || "")))) {
    throw new SupabaseAcademicError(503, "Ada nilai dengan format tidak valid; minta Admin memeriksa data akademik.");
  }
  const text = (value: unknown, fallback: string, max: number) => typeof value === "string" && value.trim()
    ? value.trim().slice(0, max)
    : fallback;
  return {
    id: String(row.id),
    subject: text(record.subject, "Mata pelajaran", 150),
    assessmentType: text(record.assessmentType, "Penilaian", 100),
    category: record.category === "Summative" ? "Sumatif" : record.category === "Formative" ? "Formatif" : "Kategori belum ditetapkan",
    score,
    remedialStatus: record.remedialStatus === "Needed" ? "Perlu tindak lanjut" : record.remedialStatus === "None" ? "Tuntas" : "Status tindak lanjut belum tersedia",
    className: text(record.className, "", 100),
    updatedAt: String(row.updated_at),
  };
}

export async function getSupabaseAcademicPortalPage(
  tenantIdentifier: string,
  studentId: string,
  cursorValue?: unknown,
) {
  const tenantId = await resolveTenantId(tenantIdentifier);
  const cursor = decodeAcademicPortalCursor(cursorValue);
  const params = buildAcademicPortalAssessmentParams({ tenantId, studentId, cursor });
  const response = await request("/rest/v1/academic_records?" + params.toString());
  if (!Array.isArray(response)) throw new SupabaseAcademicError(503, "Riwayat nilai belum dapat dibaca.");
  if (response.length > ACADEMIC_PORTAL_PAGE_SIZE + 1) throw new SupabaseAcademicError(503, "Riwayat nilai melebihi batas halaman yang aman.");

  const hasMore = response.length > ACADEMIC_PORTAL_PAGE_SIZE;
  const page = (response as Row[]).slice(0, ACADEMIC_PORTAL_PAGE_SIZE);
  const assessments = page.map(mapSupabaseAcademicPortalAssessment);
  const last = page[page.length - 1];
  return {
    assessments,
    hasMore,
    nextCursor: hasMore && last ? encodeAcademicPortalCursor({ updatedAt: String(last.updated_at), id: String(last.id) }) : null,
  };
}

function text(value: unknown, label: string, max: number, required = false) {
  const result = typeof value === "string" ? value.trim() : "";
  if (required && !result) throw new SupabaseAcademicError(400, `${label} wajib diisi.`);
  if (result.length > max) throw new SupabaseAcademicError(400, `${label} melebihi batas karakter.`);
  return result;
}

function validDate(value: unknown) {
  const date = String(value || "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new SupabaseAcademicError(400, "Tanggal jurnal tidak valid.");
  const parsed = new Date(date + "T00:00:00.000Z");
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) throw new SupabaseAcademicError(400, "Tanggal jurnal tidak valid.");
  return date;
}

async function activeAcademicReference(tenantId: string, idValue: unknown, domain: string, label: string) {
  const id = String(idValue || "").trim();
  if (!isUuid(id)) throw new SupabaseAcademicError(400, "Pilih " + label + " dari daftar tenant.");
  const params = new URLSearchParams({
    select: "id,domain,name,status,organization_unit_id",
    tenant_id: "eq." + tenantId,
    domain: "eq." + domain,
    id: "eq." + id,
    status: "eq.active",
    limit: "2",
  });
  const rows = await request("/rest/v1/tenant_reference_items?" + params.toString());
  if (!Array.isArray(rows) || rows.length !== 1) throw new SupabaseAcademicError(400, label + " tidak aktif atau tidak tersedia pada tenant ini.");
  return rows[0] as Row;
}

async function activeAcademicClass(tenantId: string, idValue: unknown) {
  const id = String(idValue || "").trim();
  if (!id || id.length > 100) throw new SupabaseAcademicError(400, "Pilih kelas dari Data Induk tenant.");
  const params = new URLSearchParams({
    select: "id,name,status,organization_unit_id",
    tenant_id: "eq." + tenantId,
    category: "eq.Kelas",
    id: "eq." + id,
    limit: "2",
  });
  const rows = await request("/rest/v1/master_data_records?" + params.toString());
  if (!Array.isArray(rows) || rows.length !== 1 || ["inactive", "nonaktif", "disabled", "arsip"].includes(String(rows[0].status || "").toLowerCase())) {
    throw new SupabaseAcademicError(400, "Kelas tidak aktif atau tidak tersedia pada Data Induk tenant.");
  }
  return rows[0] as Row;
}

async function activeAcademicTeacher(tenantId: string, userId: string) {
  if (!isUuid(userId)) throw new SupabaseAcademicError(400, "Pengajar tidak valid.");
  const params = new URLSearchParams({
    select: "user_id,display_name,role,status,organization_unit_id",
    tenant_id: "eq." + tenantId,
    user_id: "eq." + userId,
    role: "eq.ustadz",
    status: "eq.active",
    limit: "2",
  });
  const rows = await request("/rest/v1/profiles?" + params.toString());
  if (!Array.isArray(rows) || rows.length !== 1 || !String(rows[0].display_name || "").trim()) {
    throw new SupabaseAcademicError(400, "Pengajar aktif tidak ditemukan pada tenant ini.");
  }
  return rows[0] as Row;
}

function diniyahRuleRow(row: Row) {
  return {
    id: String(row.id), subjectId: String(row.subject_id), curriculumId: String(row.curriculum_id),
    family: String(row.family), version: Number(row.version), threshold: Number(row.threshold),
    weights: { knowledge: Number(row.knowledge_weight), practice: Number(row.practice_weight), attitude: Number(row.attitude_weight) },
  };
}

export async function listAcademicDiniyahRules(tenantId: string, role: string, unitsEnabled: boolean, actorUnitId?: string) {
  if (!isUuid(tenantId) || !["Admin", "SuperAdmin", "Ustadz"].includes(role)) throw new SupabaseAcademicError(403, "Akses aturan penilaian ditolak.");
  const all: Row[] = [];
  for (let offset = 0; offset < 5000; offset += 500) {
    const params = new URLSearchParams({ select: "id,subject_id,curriculum_id,version,family,threshold,knowledge_weight,practice_weight,attitude_weight",
      tenant_id: "eq." + tenantId, order: "version.desc,id.desc", limit: "500", offset: String(offset) });
    const rows = await request("/rest/v1/academic_diniyah_rules?" + params.toString());
    if (!Array.isArray(rows)) throw new SupabaseAcademicError(503, "Aturan penilaian belum dapat dimuat.");
    all.push(...rows);
    if (rows.length < 500) break;
    if (offset === 4500) throw new SupabaseAcademicError(503, "Daftar aturan penilaian melewati batas aman.");
  }
  let references: Row[] = [];
  for (let offset = 0; offset < 5000; offset += 500) {
    const params = new URLSearchParams({ select: "id,name,organization_unit_id", tenant_id: "eq." + tenantId,
      domain: "in.(academic_subject,academic_curriculum)", status: "eq.active", order: "id.asc", limit: "500", offset: String(offset) });
    const rows = await request("/rest/v1/tenant_reference_items?" + params.toString());
    if (!Array.isArray(rows)) throw new SupabaseAcademicError(503, "Referensi penilaian belum dapat dimuat.");
    references.push(...rows);
    if (rows.length < 500) break;
    if (offset === 4500) throw new SupabaseAcademicError(503, "Daftar referensi melewati batas aman.");
  }
  const allowed = new Set(references.filter((ref) => !ref.organization_unit_id
    || (unitsEnabled && (role !== "Ustadz" || ref.organization_unit_id === actorUnitId))).map((ref) => String(ref.id)));
  if (unitsEnabled && role === "Ustadz" && !isUuid(String(actorUnitId || ""))) throw new SupabaseAcademicError(403, "Unit Ustadz belum ditetapkan.");
  const seen = new Set<string>();
  const byId = new Map(references.map((ref) => [String(ref.id), ref]));
  return all.filter((row) => {
    const key = String(row.subject_id) + ":" + String(row.curriculum_id);
    if (!allowed.has(String(row.subject_id)) || !allowed.has(String(row.curriculum_id)) || seen.has(key)) return false;
    seen.add(key); return true;
  }).map((row) => ({ ...diniyahRuleRow(row), subjectName: String(byId.get(String(row.subject_id))?.name || ""),
    curriculumName: String(byId.get(String(row.curriculum_id))?.name || ""),
    organizationUnitId: String(byId.get(String(row.subject_id))?.organization_unit_id || byId.get(String(row.curriculum_id))?.organization_unit_id || "") }));
}

export async function saveAcademicDiniyahRule(tenantId: string, actorId: string, role: string, value: unknown, unitsEnabled: boolean) {
  if (!isUuid(tenantId) || !isUuid(actorId) || !["Admin", "SuperAdmin"].includes(role) || !value || typeof value !== "object" || Array.isArray(value)) {
    throw new SupabaseAcademicError(403, "Akses pengaturan Diniyah ditolak.");
  }
  const input = value as Row;
  if (![input.subjectId, input.curriculumId, input.clientRequestId].every((id) => isUuid(String(id || "")))
    || !Object.hasOwn(DINIYAH_FAMILIES, String(input.family))) throw new SupabaseAcademicError(400, "Referensi atau kelompok Diniyah tidak valid.");
  const weights = input.weights as DiniyahComponents;
  try { calculateDiniyahScore(weights, { knowledge: 0, practice: 0, attitude: 0 }); }
  catch (error) { throw new SupabaseAcademicError(400, error instanceof Error ? error.message : "Bobot tidak valid."); }
  const threshold = Number(input.threshold);
  if ((typeof input.threshold !== "number" && typeof input.threshold !== "string") || String(input.threshold).trim() === "" || !Number.isFinite(threshold) || threshold < 0 || threshold > 100 || Math.abs(threshold * 100 - Math.round(threshold * 100)) > 0.000001) {
    throw new SupabaseAcademicError(400, "Ambang penilaian tidak valid.");
  }
  const [subject, curriculum] = await Promise.all([
    activeAcademicReference(tenantId, input.subjectId, "academic_subject", "Mata pelajaran"),
    activeAcademicReference(tenantId, input.curriculumId, "academic_curriculum", "Kurikulum"),
  ]);
  const units = [subject.organization_unit_id, curriculum.organization_unit_id].filter(Boolean);
  if ((!unitsEnabled && units.length) || new Set(units).size > 1) throw new SupabaseAcademicError(400, "Unit referensi tidak sesuai.");
  return request("/rest/v1/rpc/save_academic_diniyah_rule", { method: "POST", body: JSON.stringify({
    p_tenant_id: tenantId, p_actor_id: actorId, p_request_id: input.clientRequestId,
    p_subject_id: input.subjectId, p_curriculum_id: input.curriculumId, p_family: input.family,
    p_threshold: threshold, p_knowledge: weights.knowledge, p_practice: weights.practice, p_attitude: weights.attitude,
  }) });
}

export async function saveSupabaseAcademicRecord(
  tenantIdentifier: string,
  actorId: string,
  role: string,
  kindValue: unknown,
  value: unknown,
  unitsEnabled = false,
  actorUnitId?: string,
  offlineFirst = false,
) {
  const tenantId = await resolveTenantId(tenantIdentifier);
  if (!isUuid(actorId)) throw new SupabaseAcademicError(403, "Akun Supabase tidak valid.");
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new SupabaseAcademicError(400, "Data akademik tidak valid.");
  const item = value as Row;
  const kind = String(kindValue || "");
  if (!(["schedule", "journal", "assessment"] as string[]).includes(kind)) throw new SupabaseAcademicError(400, "Jenis record akademik tidak didukung.");
  const id = item.id == null || item.id === "" ? null : String(item.id).trim();
  const requestId = String(item.clientRequestId || "").trim();
  if ((id && !isUuid(id)) || !isUuid(requestId)) throw new SupabaseAcademicError(400, "ID record atau kunci idempotensi tidak valid.");
  if (offlineFirst && (kind !== "assessment" || id)) throw new SupabaseAcademicError(400, "Antrean hanya dapat menambahkan penilaian baru.");
  if (!["Admin", "SuperAdmin", "Ustadz"].includes(role)) throw new SupabaseAcademicError(403, "Role ini tidak dapat mengelola data akademik.");

  let record: Row;
  const scopedReferences: Row[] = [];
  let relationshipUnitId = "";
  if (kind === "schedule") {
    if (role === "Ustadz") throw new SupabaseAcademicError(403, "Hanya Admin yang dapat mengatur jadwal.");
    const day = text(item.day, "Hari", 20, true);
    if (!["Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu", "Minggu"].includes(day)) throw new SupabaseAcademicError(400, "Hari jadwal tidak valid.");
    const time = text(item.time, "Waktu", 40, true);
    if (!/^([01]\d|2[0-3]):[0-5]\d\s-\s([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new SupabaseAcademicError(400, "Waktu harus memakai format HH:MM - HH:MM.");
    const teacherUserId = text(item.teacherUserId, "Pengajar", 36);
    if (!teacherUserId) throw new SupabaseAcademicError(400, "Pengajar aktif wajib dipilih agar bentrok jadwal dapat dicegah.");
    if (!isUuid(teacherUserId)) throw new SupabaseAcademicError(400, "ID pengajar tidak valid.");
    const teacher = await activeAcademicTeacher(tenantId, teacherUserId);
    const classReference = await activeAcademicClass(tenantId, item.classReferenceId);
    const subjectReference = await activeAcademicReference(tenantId, item.subjectReferenceId, "academic_subject", "mata pelajaran");
    const curriculumReference = await activeAcademicReference(tenantId, item.curriculumReferenceId, "academic_curriculum", "kurikulum");
    const facilityReferenceId = String(item.facilityReferenceId || "").trim();
    const facilityReference = facilityReferenceId ? await activeAcademicReference(tenantId, facilityReferenceId, "facility_resource", "ruang") : null;
    scopedReferences.push(classReference, subjectReference, curriculumReference, ...(facilityReference ? [facilityReference] : []));
    record = {
      day, time, subject: String(subjectReference.name),
      subjectReferenceId: String(subjectReference.id),
      teacherName: String(teacher.display_name),
      teacherUserId,
      className: String(classReference.name), classReferenceId: String(classReference.id),
      room: facilityReference ? String(facilityReference.name) : "",
      facilityReferenceId: facilityReference ? String(facilityReference.id) : "",
      curriculum: String(curriculumReference.name), curriculumReferenceId: String(curriculumReference.id),
    };
  } else if (kind === "journal") {
    const teacherUserId = role === "Ustadz" ? actorId : text(item.teacherUserId, "Pengajar", 36, true);
    if (!isUuid(teacherUserId)) throw new SupabaseAcademicError(400, "ID pengajar tidak valid.");
    const teacher = await activeAcademicTeacher(tenantId, teacherUserId);
    const classReference = await activeAcademicClass(tenantId, item.classReferenceId);
    const subjectReference = await activeAcademicReference(tenantId, item.subjectReferenceId, "academic_subject", "mata pelajaran");
    scopedReferences.push(classReference, subjectReference);
    const present = Number(item.attendancePresent ?? 0), absent = Number(item.attendanceAbsent ?? 0), excused = Number(item.attendanceExcused ?? 0);
    if (![present, absent, excused].every((count) => Number.isInteger(count) && count >= 0 && count <= 500)) throw new SupabaseAcademicError(400, "Jumlah kehadiran tidak valid.");
    record = {
      date: validDate(item.date), className: String(classReference.name), classReferenceId: String(classReference.id),
      subject: String(subjectReference.name), subjectReferenceId: String(subjectReference.id), topic: text(item.topic, "Materi", 2000, true),
      competency: text(item.competency, "Kompetensi", 4000), teacherUserId,
      teacherName: String(teacher.display_name),
      attendance: { present, absent, excused }, status: "Completed",
    };
  } else {
    const studentId = text(item.studentId, "Santri", 36, true);
    const teacherUserId = role === "Ustadz" ? actorId : text(item.teacherUserId, "Pengajar", 36, true);
    if (!isUuid(studentId) || !isUuid(teacherUserId)) throw new SupabaseAcademicError(400, "Santri atau pengajar tidak valid.");
    const [studentRows, teacher, subjectReference, assessmentReference] = await Promise.all([
      request("/rest/v1/students?" + new URLSearchParams({ select: "id,name,grade,class_id,organization_unit_id,status", tenant_id: "eq." + tenantId, id: "eq." + studentId, limit: "2" }).toString()),
      activeAcademicTeacher(tenantId, teacherUserId),
      activeAcademicReference(tenantId, item.subjectReferenceId, "academic_subject", "mata pelajaran"),
      activeAcademicReference(tenantId, item.assessmentTypeReferenceId, "academic_assessment_type", "jenis penilaian"),
    ]);
    const student = Array.isArray(studentRows) ? studentRows[0] as Row | undefined : undefined;
    if (!student || ["archived", "archive", "arsip", "inactive", "nonaktif", "tidak aktif", "alumni", "graduated", "lulus", "dikeluarkan"].includes(String(student.status || "").trim().toLowerCase())) {
      throw new SupabaseAcademicError(400, "Santri aktif tidak ditemukan pada tenant ini.");
    }
    scopedReferences.push(subjectReference, assessmentReference);
    relationshipUnitId = String(student.organization_unit_id || "");
    let studentClassName = String(student.grade || "");
    if (student.class_id) {
      const studentClass = await activeAcademicClass(tenantId, student.class_id);
      studentClassName = String(studentClass.name || studentClassName);
      scopedReferences.push(studentClass);
    }
    if (offlineFirst && (typeof item.expectedClassName !== "string" || item.expectedClassName !== studentClassName
      || String(item.expectedUnitId || "") !== relationshipUnitId)) {
      throw new SupabaseAcademicError(409, "Kelas atau unit santri telah berubah. Tinjau penilaian sebelum mencatat ulang.");
    }
    let score = Number(item.score);
    let kktpThreshold = await academicKktpThreshold(tenantId);
    if (offlineFirst && !item.diniyahRuleId && (typeof item.expectedThreshold !== "number" || item.expectedThreshold !== kktpThreshold))
      throw new SupabaseAcademicError(409, "Ambang penilaian telah berubah. Tinjau penilaian sebelum mencatat ulang.");
    if (offlineFirst && !item.diniyahRuleId && (item.score == null || String(item.score).trim() === ""))
      throw new SupabaseAcademicError(400, "Nilai wajib diisi.");
    let diniyah: Row = {};
    if (item.diniyahRuleId) {
      const ruleId = String(item.diniyahRuleId);
      if (!isUuid(ruleId)) throw new SupabaseAcademicError(400, "Aturan Diniyah tidak valid.");
      const params = new URLSearchParams({ select: "id,subject_id,curriculum_id,version,family,threshold,knowledge_weight,practice_weight,attitude_weight",
        tenant_id: "eq." + tenantId, id: "eq." + ruleId, limit: "2" });
      const rows = await request("/rest/v1/academic_diniyah_rules?" + params.toString());
      if (!Array.isArray(rows) || rows.length !== 1 || String(rows[0].subject_id) !== String(subjectReference.id)) {
        throw new SupabaseAcademicError(400, "Aturan Diniyah tidak sesuai dengan mata pelajaran.");
      }
      const rule = diniyahRuleRow(rows[0]);
      if (offlineFirst) {
        const latest = await request("/rest/v1/academic_diniyah_rules?" + new URLSearchParams({
          select: "id", tenant_id: "eq." + tenantId, subject_id: "eq." + subjectReference.id,
          curriculum_id: "eq." + rule.curriculumId, order: "version.desc", limit: "1",
        }).toString());
        if (!Array.isArray(latest) || latest[0]?.id !== rule.id)
          throw new SupabaseAcademicError(409, "Aturan Diniyah telah berubah. Tinjau penilaian sebelum mencatat ulang.");
      }
      const curriculum = await activeAcademicReference(tenantId, rule.curriculumId, "academic_curriculum", "kurikulum");
      scopedReferences.push(curriculum);
      const scores = item.diniyahScores as DiniyahComponents;
      try { score = calculateDiniyahScore(rule.weights, scores); }
      catch (error) { throw new SupabaseAcademicError(400, error instanceof Error ? error.message : "Nilai Diniyah tidak valid."); }
      kktpThreshold = rule.threshold;
      diniyah = { diniyahRuleId: rule.id, diniyahRuleVersion: rule.version, diniyahThreshold: rule.threshold,
        diniyahWeights: rule.weights, diniyahScores: { knowledge: Number(scores.knowledge), practice: Number(scores.practice), attitude: Number(scores.attitude) },
        curriculumReferenceId: rule.curriculumId };
    }
    if (!Number.isFinite(score) || score < 0 || score > 100) throw new SupabaseAcademicError(400, "Nilai harus berupa angka 0–100.");
    const category = text(item.category, "Kategori", 20, true);
    if (!["Formative", "Summative"].includes(category)) throw new SupabaseAcademicError(400, "Kategori penilaian tidak valid.");
    record = {
      studentId, studentName: String(student.name || ""), className: studentClassName, teacherUserId,
      subject: String(subjectReference.name), subjectReferenceId: String(subjectReference.id),
      assessmentType: String(assessmentReference.name), assessmentTypeReferenceId: String(assessmentReference.id),
      ...(student.class_id ? { classReferenceId: String(student.class_id) } : {}),
      teacherName: String(teacher.display_name),
      category, score, remedialStatus: score < kktpThreshold ? "Needed" : "None", ...diniyah,
      ...(offlineFirst ? { _offlineFirst: true } : {}),
    };
  }
  if (unitsEnabled) {
    if (role === "Ustadz") {
      if (!isUuid(String(actorUnitId || ""))) throw new SupabaseAcademicError(403, "Akun Ustadz belum ditetapkan ke unit organisasi aktif.");
      if (kind !== "assessment") record.organizationUnitId = actorUnitId;
    } else if (kind === "schedule" || kind === "journal") {
      const unitId = text(item.organizationUnitId, "Unit organisasi", 36, true);
      if (!isUuid(unitId)) throw new SupabaseAcademicError(400, "Unit organisasi akademik tidak valid.");
      record.organizationUnitId = unitId;
    }
    if (kind !== "assessment" || role === "Ustadz") {
      const unitId = role === "Ustadz" ? String(actorUnitId) : String(record.organizationUnitId || "");
      const params = new URLSearchParams({ select: "id", tenant_id: "eq." + tenantId, id: "eq." + unitId, status: "eq.active", limit: "2" });
      const units = await request("/rest/v1/organization_units?" + params.toString());
      if (!Array.isArray(units) || units.length !== 1) throw new SupabaseAcademicError(403, "Unit aktif tidak ditemukan pada tenant ini.");
    }
  }
  if (kind !== "assessment") relationshipUnitId = String(record.organizationUnitId || "");
  for (const reference of scopedReferences) {
    const referenceUnitId = String(reference.organization_unit_id || "");
    if (referenceUnitId && (!unitsEnabled || !relationshipUnitId || referenceUnitId !== relationshipUnitId)) {
      throw new SupabaseAcademicError(400, "Referensi yang dipilih tidak berlaku pada unit organisasi record ini.");
    }
  }
  const result = await request("/rest/v1/rpc/save_academic_record", {
    method: "POST",
    body: JSON.stringify({
      p_tenant_id: tenantId, p_actor_user_id: actorId, p_kind: kind,
      p_record_id: id, p_client_request_id: requestId,
      p_record: { ...record, _unitScopeEnabled: unitsEnabled },
    }),
  });
  if (!result?.id) throw new SupabaseAcademicError(503, "Penyimpanan data akademik belum dapat dikonfirmasi.");
  return { id: String(result.id), alreadyApplied: Boolean(result.alreadyApplied) };
}

const REPORT_ACTIONS = ["save_term", "close_term", "save_threshold", "assign_homeroom", "save_comment", "reopen_card", "validate_card", "publish_card"] as const;

function academicExpectedRole(role: string) {
  if (role === "Admin") return "admin";
  if (role === "SuperAdmin") return "super_admin";
  if (role === "Ustadz") return "ustadz";
  return "";
}

export async function academicKktpThreshold(tenantId: string) {
  const result = await request("/rest/v1/rpc/academic_kktp_threshold", {
    method: "POST",
    body: JSON.stringify({ p_tenant_id: tenantId }),
  });
  const value = typeof result === "number" ? result : Number(result);
  if (!Number.isFinite(value) || value < 0 || value > 100) throw new SupabaseAcademicError(503, "Ambang KKTP belum dapat dibaca.");
  return value;
}

export async function getSupabaseAcademicReportWorkspace(tenantId: string, actorId: string, role: string) {
  const expectedRole = academicExpectedRole(role);
  if (!expectedRole || !isUuid(actorId)) throw new SupabaseAcademicError(403, "Akses rapor Akademik tidak diizinkan.");
  let result: Row | undefined;
  let cursor: string | null = null;
  const students: Row[] = [];
  const seen = new Set<string>();
  do {
    const page = await request("/rest/v1/rpc/get_academic_report_workspace_page", {
      method: "POST",
      body: JSON.stringify({ p_tenant_id: tenantId, p_actor_user_id: actorId, p_expected_role: expectedRole, p_after: cursor }),
    });
    if (!page || page.success !== true || !Array.isArray(page.students) || page.students.length > 250
      || (result && result.term?.id !== page.term?.id)) {
      throw new SupabaseAcademicError(503, "Ruang rapor akademik belum dapat dibaca. Muat ulang daftar.");
    }
    if (!result) result = page;
    for (const student of page.students) {
      if (!isUuid(student.studentId) || seen.has(student.studentId)) throw new SupabaseAcademicError(503, "Daftar rapor berubah saat dimuat. Muat ulang daftar.");
      seen.add(student.studentId); students.push(student);
    }
    const next = page.nextCursor;
    if (next !== null && (!isUuid(next) || page.students.length !== 250
      || page.students[page.students.length - 1]?.studentId !== next || (cursor && next <= cursor))) {
      throw new SupabaseAcademicError(503, "Halaman daftar rapor belum dapat dikonfirmasi.");
    }
    cursor = next;
  } while (cursor);
  if (!result) throw new SupabaseAcademicError(503, "Ruang rapor akademik belum dapat dibaca.");
  result.students = students.sort((a, b) => String(a.className).localeCompare(String(b.className), "id")
    || String(a.studentName).localeCompare(String(b.studentName), "id") || String(a.studentId).localeCompare(String(b.studentId)));
  delete result.nextCursor;
  const templateParams = new URLSearchParams({ select: "version,title,footer,show_follow_up,show_score_summary,signature_roles",
    tenant_id: "eq." + tenantId, order: "version.desc", limit: "1" });
  const templates = await request("/rest/v1/academic_report_templates?" + templateParams.toString());
  if (!Array.isArray(templates)) throw new SupabaseAcademicError(503, "Templat rapor belum dapat dibaca.");
  const template = templates[0];
  result.template = template
    ? { version: template.version, title: template.title, footer: template.footer, showFollowUp: template.show_follow_up,
      showScoreSummary: template.show_score_summary, signatureRoles: template.signature_roles }
    : { version: 1, title: "Rapor Akademik", footer: "", showFollowUp: true, showScoreSummary: true, signatureRoles: [] };
  // Only fetch snapshots for published students already authorized by the workspace RPC.
  const published = Array.isArray(result.students)
    ? result.students.filter((student: Row) => student.status === "published" && isUuid(student.studentId)) : [];
  const identities = new Map<string, unknown>();
  for (let offset = 0; offset < published.length; offset += 100) {
    const ids = published.slice(offset, offset + 100).map((student: Row) => student.studentId);
    const params = new URLSearchParams({ select: "student_id,publication_identity", tenant_id: "eq." + tenantId,
      term_id: "eq." + result.term.id, student_id: "in.(" + ids.join(",") + ")", status: "eq.published" });
    const rows = await request("/rest/v1/academic_report_cards?" + params.toString());
    if (!Array.isArray(rows)) throw new SupabaseAcademicError(503, "Identitas rapor terbit belum dapat dibaca.");
    for (const row of rows) identities.set(String(row.student_id), row.publication_identity);
  }
  if (published.length) result.students = result.students.map((student: Row) => student.status === "published"
    ? { ...student, publicationIdentity: identities.get(student.studentId) ?? null } : student);
  return result as Row;
}

// Resolve the student through the same homeroom-scoped workspace used by the UI.
// Published reports retain their frozen lines. Other previews read current scores.
export async function getSupabaseAcademicReportPreview(tenantId: string, actorId: string, role: string, studentId: string) {
  if (!isUuid(studentId)) throw new SupabaseAcademicError(400, "Pilihan santri tidak valid.");
  const workspace = await getSupabaseAcademicReportWorkspace(tenantId, actorId, role);
  if (!workspace.term) throw new SupabaseAcademicError(409, "Semester terbuka belum tersedia.");
  const student = Array.isArray(workspace.students)
    ? workspace.students.find((row: Row) => row.studentId === studentId) : undefined;
  if (!student) throw new SupabaseAcademicError(403, "Santri berada di luar cakupan akses Anda.");
  if (student.status === "published") {
    if (!Array.isArray(student.lines)) throw new SupabaseAcademicError(503, "Rapor terbit belum dapat dibaca.");
    return { term: workspace.term, student, template: workspace.template, isPublished: true };
  }
  const threshold = Number(workspace.threshold);
  const { startsOn, endsOn } = workspace.term;
  if (!Number.isFinite(threshold) || threshold < 0 || threshold > 100
    || !/^\d{4}-\d{2}-\d{2}$/.test(String(startsOn)) || !/^\d{4}-\d{2}-\d{2}$/.test(String(endsOn))) {
    throw new SupabaseAcademicError(503, "Pengaturan semester belum dapat dibaca.");
  }
  const snapshot = await request("/rest/v1/rpc/academic_report_score_snapshot", {
    method: "POST",
    body: JSON.stringify({ p_tenant_id: tenantId, p_student_id: studentId, p_starts_on: startsOn,
      p_ends_on: endsOn, p_threshold: threshold }),
  });
  if (!snapshot || !Array.isArray(snapshot.lines)) throw new SupabaseAcademicError(503, "Nilai rapor belum dapat dibaca.");
  return { term: workspace.term, student: { ...student, lines: snapshot.lines }, template: workspace.template, isPublished: false };
}

export async function getPublishedAcademicClassStudentIds(tenantId: string, termId: string, classId: string) {
  if (!isUuid(tenantId) || !isUuid(termId) || !classId || classId.length > 160) {
    throw new SupabaseAcademicError(400, "Kelas atau semester tidak valid.");
  }
  const params = new URLSearchParams({ select: "student_id", tenant_id: "eq." + tenantId,
    term_id: "eq." + termId, class_id: "eq." + classId, status: "eq.published", limit: "501" });
  const rows = await request("/rest/v1/academic_report_cards?" + params.toString());
  if (!Array.isArray(rows) || rows.length > 500) throw new SupabaseAcademicError(503, "Rekap rapor kelas melebihi batas layanan.");
  return new Set<string>(rows.map(row => String(row.student_id)));
}

export async function applySupabaseAcademicReportAction(tenantId: string, actorId: string, role: string, input: unknown) {
  const expectedRole = academicExpectedRole(role);
  if (!expectedRole || !isUuid(actorId) || !input || typeof input !== "object" || Array.isArray(input)) {
    throw new SupabaseAcademicError(403, "Akses rapor Akademik tidak diizinkan.");
  }
  const body = input as Row;
  const action = String(body.action || "");
  const clientRequestId = String(body.clientRequestId || "");
  const payload = body.payload;
  if (action === "save_report_template") {
    if (!["admin", "super_admin"].includes(expectedRole) || !isUuid(clientRequestId)
      || !payload || typeof payload !== "object" || Array.isArray(payload)
      || !Number.isSafeInteger(payload.version) || payload.version < 1
      || typeof payload.title !== "string" || typeof payload.footer !== "string" || typeof payload.showFollowUp !== "boolean"
      || typeof payload.showScoreSummary !== "boolean" || !isAcademicSignatureRoles(payload.signatureRoles)) {
      throw new SupabaseAcademicError(400, "Pengaturan templat rapor tidak valid.");
    }
    const result = await request("/rest/v1/rpc/save_academic_report_template_layout", {
      method: "POST", body: JSON.stringify({ t: tenantId, a: actorId, expected_role: expectedRole,
        expected_version: payload.version, request_id: clientRequestId, template_title: payload.title,
        template_footer: payload.footer, show_follow_up: payload.showFollowUp,
        show_score_summary: payload.showScoreSummary, signature_roles: payload.signatureRoles }),
    });
    if (!result || result.success !== true) throw new SupabaseAcademicError(503, "Templat rapor belum dapat disimpan.");
    return result as Row;
  }
  if (!REPORT_ACTIONS.includes(action as typeof REPORT_ACTIONS[number]) || !isUuid(clientRequestId) || !payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new SupabaseAcademicError(400, "Permintaan rapor akademik tidak valid.");
  }
  const result = await request("/rest/v1/rpc/apply_academic_report_action", {
    method: "POST",
    body: JSON.stringify({
      p_tenant_id: tenantId,
      p_actor_user_id: actorId,
      p_expected_role: expectedRole,
      p_action: action,
      p_payload: payload,
      p_client_request_id: clientRequestId,
    }),
  });
  if (!result || result.success !== true) throw new SupabaseAcademicError(503, "Perubahan rapor belum dapat dikonfirmasi.");
  return result as Row;
}

export async function getPublishedAcademicReportCards(tenantId: string, studentId: string, cursorValue?: unknown) {
  let params: URLSearchParams;
  try {
    params = buildAcademicPortalReportParams({ tenantId, studentId, cursor: decodeAcademicPortalCursor(cursorValue) });
  } catch { throw new SupabaseAcademicError(400, "Kursor atau pilihan rapor tidak valid."); }
  const result = await request("/rest/v1/academic_report_cards?" + params.toString());
  if (!Array.isArray(result) || result.some(card => !isUuid(card.id) || !card.academic_terms)) {
    throw new SupabaseAcademicError(503, "Rapor terbit belum dapat dibaca.");
  }
  const hasMore = result.length > ACADEMIC_PORTAL_REPORT_PAGE_SIZE;
  const page = result.slice(0, ACADEMIC_PORTAL_REPORT_PAGE_SIZE);
  const last = page[page.length - 1];
  return {
    cards: page.map(card => ({ id: card.id, termName: card.academic_terms.name,
      startsOn: card.academic_terms.starts_on, endsOn: card.academic_terms.ends_on,
      comment: card.homeroom_comment, threshold: card.kktp_threshold, lines: card.lines,
      publishedAt: card.published_at, publicationIdentity: card.publication_identity ?? null })),
    hasMore,
    nextCursor: hasMore && last ? encodeAcademicPortalCursor({ updatedAt: last.published_at, id: last.id }) : null,
  };
}

export { request as academicSupabaseRequest, resolveTenantId as resolveAcademicTenantId };

type AttendanceActor = { tenantId: string; uid: string; role: string };
function attendanceArguments(actor: AttendanceActor, date: unknown) {
  const role = ({ Admin: "admin", SuperAdmin: "super_admin", Ustadz: "ustadz" } as Record<string, string>)[actor.role];
  if (!role || !isUuid(actor.tenantId) || !isUuid(actor.uid)) throw new SupabaseAcademicError(403, "Akses kehadiran ditolak.");
  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)
    || !Number.isFinite(Date.parse(date + "T00:00:00Z")) || new Date(date + "T00:00:00Z").toISOString().slice(0, 10) !== date)
    throw new SupabaseAcademicError(400, "Tanggal kehadiran tidak valid.");
  return { t: actor.tenantId, a: actor.uid, r: role, d: date };
}
function attendanceClass(value: unknown) {
  if (typeof value !== "string" || !value.trim() || value.length > 160 || /[\x00-\x1f]/.test(value))
    throw new SupabaseAcademicError(400, "Kelas tidak valid.");
  return value;
}
export async function listAcademicAttendanceClasses(actor: AttendanceActor, date: unknown) {
  const result = await request("/rest/v1/rpc/list_academic_attendance_classes", {
    method: "POST", body: JSON.stringify(attendanceArguments(actor, date)),
  });
  if (!Array.isArray(result)) throw new SupabaseAcademicError(503, "Daftar kelas belum dapat dimuat.");
  return result;
}
export async function getAcademicClassAttendance(actor: AttendanceActor, date: unknown, classId: unknown) {
  const result = await request("/rest/v1/rpc/get_academic_class_attendance", {
    method: "POST", body: JSON.stringify({ ...attendanceArguments(actor, date), c: attendanceClass(classId) }),
  });
  if (!result || !Array.isArray(result.students) || !Number.isInteger(result.revision))
    throw new SupabaseAcademicError(503, "Kehadiran belum dapat dimuat.");
  return result;
}
export async function academicClassAttendanceTrend(actor: AttendanceActor, from: unknown, to: unknown, classId: unknown) {
  const start = attendanceArguments(actor, from), end = attendanceArguments(actor, to);
  const days = (Date.parse(String(end.d)) - Date.parse(String(start.d))) / 86400000;
  if (days < 0 || days > 30) throw new SupabaseAcademicError(400, "Rentang maksimal 31 hari.");
  const result = await request("/rest/v1/rpc/academic_class_attendance_trend", {
    method: "POST", body: JSON.stringify({ t: start.t, a: start.a, r: start.r, c: attendanceClass(classId), starts: start.d, ends: end.d }),
  });
  if (!result || !Array.isArray(result.rows)) throw new SupabaseAcademicError(503, "Tren kehadiran belum dapat dimuat.");
  return result;
}
export async function saveAcademicClassAttendance(actor: AttendanceActor, input: Record<string, unknown>) {
  const args = attendanceArguments(actor, input.date);
  if (!Number.isInteger(input.revision) || Number(input.revision) < 0 || typeof input.requestId !== "string" || !isUuid(input.requestId)
    || !["mark", "lock", "unlock"].includes(String(input.action)) || !Array.isArray(input.changes) || input.changes.length > 500
    || (input.reason != null && (typeof input.reason !== "string" || input.reason.length > 500)))
    throw new SupabaseAcademicError(400, "Perubahan kehadiran tidak valid.");
  const result = await request("/rest/v1/rpc/save_academic_class_attendance", {
    method: "POST", body: JSON.stringify({ ...args, c: attendanceClass(input.classId), expected: input.revision,
      req: input.requestId, changes: input.changes, action: input.action, reason: input.reason ?? null }),
  });
  if (!result || !Number.isInteger(result.revision)) throw new SupabaseAcademicError(503, "Perubahan belum dapat dikonfirmasi.");
  return result;
}

