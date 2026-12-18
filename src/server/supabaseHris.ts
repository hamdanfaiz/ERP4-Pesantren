type Row = Record<string, any>;

export class SupabaseHrisError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = "SupabaseHrisError";
    this.status = status;
  }
}

function config() {
  const baseUrl = String(process.env.SUPABASE_URL || "").trim().replace(/\/+$/, "");
  const key = String(process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (!baseUrl || !key) throw new SupabaseHrisError(503, "Layanan ini belum tersedia saat ini. Silakan hubungi administrator pesantren.");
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
    if (["23505", "23503", "23514"].includes(code) || response.status === 409) {
      throw new SupabaseHrisError(409, "Data bertentangan dengan catatan yang sudah ada. Periksa kembali isian.");
    }
    if (code === "22023" || response.status === 400) throw new SupabaseHrisError(400, "Isian belum lengkap atau tidak valid. Periksa kembali.");
    if (code === "P0002" || response.status === 404) throw new SupabaseHrisError(404, "Catatan tidak ditemukan atau sudah berubah. Muat ulang, lalu coba lagi.");
    if (code === "42501" || response.status === 403) throw new SupabaseHrisError(403, "Anda tidak memiliki hak untuk melakukan tindakan ini.");
    throw new SupabaseHrisError(response.status >= 500 ? 503 : response.status, "Layanan SDM sedang mengalami kendala. Coba kembali beberapa saat lagi.");
  }
  return body;
}

function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

async function resolveTenantId(identifier: string) {
  const value = String(identifier || "").trim();
  if (!value) throw new SupabaseHrisError(403, "Pesantren aktif tidak ditemukan.");
  const params = new URLSearchParams({ select: "id,status", limit: "2" });
  if (isUuid(value)) params.set("id", "eq." + value);
  else {
    params.set("legacy_tenant_key", "eq." + value);
    let rows = await request("/rest/v1/tenants?" + params.toString());
    if (Array.isArray(rows) && rows.length === 0) {
      const slugParams = new URLSearchParams({ select: "id,status", slug: "eq." + value.toLowerCase(), limit: "2" });
      rows = await request("/rest/v1/tenants?" + slugParams.toString());
    }
    if (!Array.isArray(rows) || rows.length !== 1 || String(rows[0]?.status) !== "active") {
      throw new SupabaseHrisError(403, "Pesantren aktif tidak ditemukan.");
    }
    return String(rows[0].id);
  }
  const rows = await request("/rest/v1/tenants?" + params.toString());
  if (!Array.isArray(rows) || rows.length !== 1 || String(rows[0]?.status) !== "active") {
    throw new SupabaseHrisError(403, "Pesantren aktif tidak ditemukan.");
  }
  return String(rows[0].id);
}

async function listTenantRows(
  table: string,
  tenantId: string,
  select: string,
  order: string,
  filters: Record<string, string> = {},
) {
  const all: Row[] = [];
  const pageSize = 1000;
  for (let offset = 0; offset < 5000; offset += pageSize) {
    const params = new URLSearchParams({
      select, tenant_id: "eq." + tenantId, order, limit: String(pageSize), offset: String(offset), ...filters,
    });
    const rows = await request("/rest/v1/" + table + "?" + params.toString());
    if (!Array.isArray(rows)) throw new SupabaseHrisError(503, "Data SDM belum dapat dimuat.");
    all.push(...rows);
    if (rows.length < pageSize) return all;
  }
  throw new SupabaseHrisError(503, "Data SDM terlalu banyak untuk dimuat sekaligus. Hubungi administrator pesantren.");
}

export async function listSupabaseHrisSnapshot(
  tenantIdentifier: string,
  options?: { linkedUserId?: string },
) {
  const tenantId = await resolveTenantId(tenantIdentifier);
  const linkedUserId = options?.linkedUserId ? String(options.linkedUserId).trim() : "";
  if (linkedUserId && !isUuid(linkedUserId)) throw new SupabaseHrisError(403, "Akun pegawai tidak dapat dipetakan.");
  const employeeFilter = linkedUserId ? { linked_user_id: "eq." + linkedUserId } : {};
  const employees = await listTenantRows("hris_employees", tenantId,
    "id,employee_number,full_name,job_title,job_title_reference_id,department,organization_unit_id,email,phone,hire_date,employment_status,linked_user_id,created_at,updated_at",
    "full_name.asc,id.asc", employeeFilter);
  const employeeIds = employees.map((row) => String(row.id)).filter(isUuid);
  if (linkedUserId && employeeIds.length === 0) {
    return { employees: [], attendance: [], leaveRequests: [], organizationUnits: [], jobTitleOptions: [] };
  }
  const employeeFilterForRows = linkedUserId ? { employee_id: "in.(" + employeeIds.join(",") + ")" } : {};
  const organizationUnitIds = [...new Set(employees.map((row) => String(row.organization_unit_id || "")).filter(isUuid))];
  const unitFilter = linkedUserId
    ? (organizationUnitIds.length ? { id: "in.(" + organizationUnitIds.join(",") + ")" } : null)
    : {};
  const [attendance, leaveRequests, organizationUnits, referenceRows] = await Promise.all([
    listTenantRows("hris_attendance", tenantId,
      "id,employee_id,work_date,attendance_status,check_in_at,check_out_at,recorded_by_user_id,created_at,updated_at",
      "work_date.desc,created_at.desc", employeeFilterForRows),
    linkedUserId ? Promise.resolve([]) : listTenantRows("hris_leave_requests", tenantId,
      "id,employee_id,leave_type,starts_on,ends_on,reason,status,requested_by_user_id,reviewed_by_user_id,review_note,reviewed_at,created_at,updated_at",
      "created_at.desc,id.desc"),
    unitFilter === null ? Promise.resolve([]) : listTenantRows("organization_units", tenantId,
      "id,code,name,unit_type,status", "name.asc,id.asc", unitFilter),
    linkedUserId ? Promise.resolve([]) : listTenantRows("tenant_reference_items", tenantId,
      "id,code,name,description,status,domain", "name.asc,id.asc"),
  ]);
  const jobTitleOptions = referenceRows.filter((row) => row.domain === "hris_job_title" && row.status === "active")
    .map((row) => ({ id: String(row.id), code: String(row.code), name: String(row.name), description: String(row.description || "") }));
  return {
    employees: employees.map((row) => ({
      id: String(row.id), employeeNumber: String(row.employee_number), fullName: String(row.full_name),
      jobTitle: String(row.job_title), jobTitleReferenceId: row.job_title_reference_id == null ? "" : String(row.job_title_reference_id),
      department: String(row.department), organizationUnitId: row.organization_unit_id == null ? null : String(row.organization_unit_id), email: row.email || "",
      phone: row.phone || "", hireDate: row.hire_date || null, employmentStatus: String(row.employment_status),
      linkedUserId: row.linked_user_id == null ? null : String(row.linked_user_id),
      createdAt: row.created_at, updatedAt: row.updated_at,
    })),
    organizationUnits: organizationUnits.filter((row) => row.status === "active").map((row) => ({
      id: String(row.id), code: String(row.code), name: String(row.name), unitType: String(row.unit_type),
    })),
    jobTitleOptions,
    attendance: attendance.map((row) => ({
      id: String(row.id), employeeId: String(row.employee_id), workDate: String(row.work_date),
      status: String(row.attendance_status), checkInAt: row.check_in_at || null, checkOutAt: row.check_out_at || null,
      recordedByUserId: String(row.recorded_by_user_id),
    })),
    leaveRequests: leaveRequests.map((row) => ({
      id: String(row.id), employeeId: String(row.employee_id), leaveType: String(row.leave_type),
      startsOn: String(row.starts_on), endsOn: String(row.ends_on), reason: String(row.reason || ""),
      status: String(row.status), requestedByUserId: String(row.requested_by_user_id),
      reviewedByUserId: row.reviewed_by_user_id || null, reviewNote: row.review_note || "",
      reviewedAt: row.reviewed_at || null, createdAt: row.created_at,
    })),
  };
}

export async function listSupabaseHrisLinkableAccounts(tenantIdentifier: string, employeeIdValue?: unknown) {
  const tenantId = await resolveTenantId(tenantIdentifier);
  const employeeId = employeeIdValue == null || employeeIdValue === "" ? "" : requiredText(employeeIdValue, "Pegawai", 64);
  if (employeeId && !isUuid(employeeId)) throw new SupabaseHrisError(400, "Identitas pegawai tidak valid.");

  let currentLinkedUserId = "";
  if (employeeId) {
    const employeeRows = await request("/rest/v1/hris_employees?" + new URLSearchParams({
      select: "id,linked_user_id", tenant_id: "eq." + tenantId, id: "eq." + employeeId, limit: "2",
    }).toString());
    if (!Array.isArray(employeeRows) || employeeRows.length !== 1) {
      throw new SupabaseHrisError(404, "Data pegawai tidak ditemukan.");
    }
    currentLinkedUserId = String(employeeRows[0].linked_user_id || "");
  }

  const [eligibleProfiles, links] = await Promise.all([
    listTenantRows("profiles", tenantId, "user_id,display_name,role,status", "display_name.asc,user_id.asc", {
      role: "eq.pegawai", status: "eq.active",
    }),
    listTenantRows("hris_employees", tenantId, "id,linked_user_id", "id.asc", { linked_user_id: "not.is.null" }),
  ]);
  const assignedEmployeeByUser = new Map<string, string>();
  for (const row of links) {
    if (row.linked_user_id != null) assignedEmployeeByUser.set(String(row.linked_user_id), String(row.id));
  }

  const profiles = [...eligibleProfiles];
  if (currentLinkedUserId && !profiles.some((row) => String(row.user_id) === currentLinkedUserId)) {
    const currentRows = await request("/rest/v1/profiles?" + new URLSearchParams({
      select: "user_id,display_name,role,status", tenant_id: "eq." + tenantId,
      user_id: "eq." + currentLinkedUserId, limit: "2",
    }).toString());
    if (Array.isArray(currentRows)) profiles.push(...currentRows);
  }

  return profiles
    .filter((profile) => {
      const userId = String(profile.user_id || "");
      const linkedEmployeeId = assignedEmployeeByUser.get(userId);
      return userId && (!linkedEmployeeId || linkedEmployeeId === employeeId);
    })
    .map((profile) => ({
      userId: String(profile.user_id), displayName: String(profile.display_name || "Pegawai"),
      role: String(profile.role || ""), status: String(profile.status || ""),
      selectable: profile.role === "pegawai" && profile.status === "active",
    }));
}

export async function assertSupabaseHrisAttendanceScope(
  tenantIdentifier: string,
  actorUserIdValue: unknown,
  employeeIdValue: unknown,
) {
  const tenantId = await resolveTenantId(tenantIdentifier);
  const actorId = requiredText(actorUserIdValue, "Akun pegawai", 64);
  const employeeId = requiredText(employeeIdValue, "Pegawai", 64);
  if (!isUuid(actorId) || !isUuid(employeeId)) throw new SupabaseHrisError(403, "Data kehadiran tidak sesuai dengan akun Anda.");
  const rows = await request("/rest/v1/hris_employees?" + new URLSearchParams({
    select: "id", tenant_id: "eq." + tenantId, id: "eq." + employeeId,
    linked_user_id: "eq." + actorId, limit: "2",
  }).toString());
  if (!Array.isArray(rows) || rows.length !== 1) {
    throw new SupabaseHrisError(403, "Anda hanya dapat mencatat kehadiran untuk akun pegawai yang tertaut.");
  }
  return employeeId;
}

export async function linkSupabaseHrisEmployeeAccount(
  tenantIdentifier: string,
  actorUserIdValue: unknown,
  employeeIdValue: unknown,
  linkedUserIdValue: unknown,
  clientRequestIdValue: unknown,
) {
  const tenantId = await resolveTenantId(tenantIdentifier);
  const actorId = requiredText(actorUserIdValue, "ID akun Admin", 64);
  const employeeId = requiredText(employeeIdValue, "Pegawai", 64);
  const linkedUserId = linkedUserIdValue == null || linkedUserIdValue === "" ? null : requiredText(linkedUserIdValue, "Akun pegawai", 64);
  const clientRequestId = requiredText(clientRequestIdValue, "ID permintaan", 64);
  if (!isUuid(actorId) || !isUuid(employeeId) || !isUuid(clientRequestId) || (linkedUserId && !isUuid(linkedUserId))) {
    throw new SupabaseHrisError(400, "Data tautan akun pegawai tidak valid.");
  }
  return request("/rest/v1/rpc/link_hris_employee_account", {
    method: "POST",
    body: JSON.stringify({
      p_tenant_id: tenantId, p_actor_user_id: actorId, p_employee_id: employeeId,
      p_linked_user_id: linkedUserId, p_client_request_id: clientRequestId,
    }),
  });
}

function validClockTime(value: unknown, label: string) {
  const time = requiredText(value, label, 8);
  if (!/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(time)) {
    throw new SupabaseHrisError(400, `${label} tidak valid.`);
  }
  return time.length === 5 ? `${time}:00` : time;
}

function validShiftRange(startsOnValue: unknown, endsOnValue: unknown) {
  const startsOn = requiredText(startsOnValue, "Tanggal mulai", 10);
  const endsOn = requiredText(endsOnValue, "Tanggal akhir", 10);
  if (!dateOnly(startsOn) || !dateOnly(endsOn) || endsOn < startsOn) {
    throw new SupabaseHrisError(400, "Rentang tanggal shift tidak valid.");
  }
  const days = (Date.parse(endsOn + "T00:00:00.000Z") - Date.parse(startsOn + "T00:00:00.000Z")) / 86_400_000 + 1;
  if (days > 366) throw new SupabaseHrisError(400, "Rentang penugasan shift maksimal satu tahun.");
  return { startsOn, endsOn, days };
}

export async function listSupabaseHrisShiftSnapshot(tenantIdentifier: string, startsOnValue: unknown, endsOnValue: unknown) {
  const tenantId = await resolveTenantId(tenantIdentifier);
  const { startsOn, endsOn } = validShiftRange(startsOnValue, endsOnValue);
  const [templateRows, assignmentRows] = await Promise.all([
    request("/rest/v1/hris_shift_templates?" + new URLSearchParams({
      select: "id,name,weekday_mask,starts_at,ends_at,break_minutes,status,created_at,updated_at",
      tenant_id: "eq." + tenantId, order: "name.asc,id.asc", limit: "1000",
    }).toString()),
    request("/rest/v1/hris_shift_assignments?" + new URLSearchParams({
      select: "id,employee_id,shift_template_id,starts_on,ends_on,status,created_at,cancelled_at",
      tenant_id: "eq." + tenantId, starts_on: "lte." + endsOn, ends_on: "gte." + startsOn,
      order: "starts_on.asc,id.asc", limit: "1001",
    }).toString()),
  ]);
  if (!Array.isArray(templateRows) || !Array.isArray(assignmentRows)) {
    throw new SupabaseHrisError(503, "Jadwal shift pesantren belum dapat dimuat.");
  }
  return {
    templates: templateRows.map((row) => ({
      id: String(row.id), name: String(row.name), weekdayMask: Number(row.weekday_mask),
      startsAt: String(row.starts_at).slice(0, 5), endsAt: String(row.ends_at).slice(0, 5),
      breakMinutes: Number(row.break_minutes), status: String(row.status),
      createdAt: String(row.created_at), updatedAt: String(row.updated_at),
    })),
    assignments: assignmentRows.slice(0, 1000).map((row) => ({
      id: String(row.id), employeeId: String(row.employee_id), shiftTemplateId: String(row.shift_template_id),
      startsOn: String(row.starts_on), endsOn: String(row.ends_on), status: String(row.status),
      createdAt: String(row.created_at), cancelledAt: row.cancelled_at == null ? null : String(row.cancelled_at),
    })),
    truncated: assignmentRows.length > 1000,
  };
}

export async function createSupabaseHrisShiftTemplate(tenantIdentifier: string, actorUserIdValue: unknown, inputValue: unknown) {
  const tenantId = await resolveTenantId(tenantIdentifier);
  const actorId = requiredText(actorUserIdValue, "ID akun Admin", 64);
  const input = inputValue && typeof inputValue === "object" && !Array.isArray(inputValue) ? inputValue as Row : null;
  if (!input) throw new SupabaseHrisError(400, "Pola shift tidak valid.");
  const id = requiredText(input.id, "ID pola shift", 64);
  const requestId = requiredText(input.clientRequestId, "ID permintaan", 64);
  const weekdayMask = Number(input.weekdayMask);
  const breakMinutes = input.breakMinutes == null ? 0 : Number(input.breakMinutes);
  const startsAt = validClockTime(input.startsAt, "Jam mulai");
  const endsAt = validClockTime(input.endsAt, "Jam selesai");
  if (!isUuid(actorId) || !isUuid(id) || !isUuid(requestId)
    || !Number.isInteger(weekdayMask) || weekdayMask < 1 || weekdayMask > 127
    || !Number.isInteger(breakMinutes) || breakMinutes < 0 || breakMinutes > 240) {
    throw new SupabaseHrisError(400, "Data pola shift tidak valid.");
  }
  const result = await request("/rest/v1/rpc/create_hris_shift_template", {
    method: "POST",
    body: JSON.stringify({
      p_tenant_id: tenantId, p_actor_user_id: actorId, p_shift_template_id: id,
      p_name: requiredText(input.name, "Nama pola shift", 80), p_weekday_mask: weekdayMask,
      p_starts_at: startsAt, p_ends_at: endsAt, p_break_minutes: breakMinutes,
      p_client_request_id: requestId,
    }),
  });
  if (!result || typeof result !== "object" || !result.id) throw new SupabaseHrisError(503, "Pola shift belum dapat disimpan.");
  return { id: String(result.id), replayed: Boolean(result.replayed) };
}

export async function assignSupabaseHrisShift(tenantIdentifier: string, actorUserIdValue: unknown, inputValue: unknown) {
  const tenantId = await resolveTenantId(tenantIdentifier);
  const actorId = requiredText(actorUserIdValue, "ID akun Admin", 64);
  const input = inputValue && typeof inputValue === "object" && !Array.isArray(inputValue) ? inputValue as Row : null;
  if (!input) throw new SupabaseHrisError(400, "Penugasan shift tidak valid.");
  const employeeId = requiredText(input.employeeId, "Pegawai", 64);
  const shiftTemplateId = requiredText(input.shiftTemplateId, "Pola shift", 64);
  const shiftAssignmentId = requiredText(input.id, "ID penugasan", 64);
  const requestId = requiredText(input.clientRequestId, "ID permintaan", 64);
  const { startsOn, endsOn } = validShiftRange(input.startsOn, input.endsOn);
  if (![actorId, employeeId, shiftTemplateId, shiftAssignmentId, requestId].every(isUuid)) {
    throw new SupabaseHrisError(400, "Identitas penugasan shift tidak valid.");
  }
  const result = await request("/rest/v1/rpc/assign_hris_shift", {
    method: "POST",
    body: JSON.stringify({
      p_tenant_id: tenantId, p_actor_user_id: actorId, p_employee_id: employeeId,
      p_shift_template_id: shiftTemplateId, p_starts_on: startsOn, p_ends_on: endsOn,
      p_shift_assignment_id: shiftAssignmentId, p_client_request_id: requestId,
    }),
  });
  if (!result || typeof result !== "object" || !result.id) throw new SupabaseHrisError(503, "Penugasan shift belum dapat disimpan.");
  return { id: String(result.id), status: String(result.status), replayed: Boolean(result.replayed) };
}

export async function deactivateSupabaseHrisShiftTemplate(tenantIdentifier: string, actorUserIdValue: unknown, inputValue: unknown) {
  const tenantId = await resolveTenantId(tenantIdentifier);
  const actorId = requiredText(actorUserIdValue, "ID akun Admin", 64);
  const input = inputValue && typeof inputValue === "object" && !Array.isArray(inputValue) ? inputValue as Row : null;
  if (!input) throw new SupabaseHrisError(400, "Penonaktifan pola shift tidak valid.");
  const shiftTemplateId = requiredText(input.shiftTemplateId, "Pola shift", 64);
  const requestId = requiredText(input.clientRequestId, "ID permintaan", 64);
  if (!isUuid(actorId) || !isUuid(shiftTemplateId) || !isUuid(requestId)) {
    throw new SupabaseHrisError(400, "Identitas penonaktifan pola shift tidak valid.");
  }
  const result = await request("/rest/v1/rpc/deactivate_hris_shift_template", {
    method: "POST",
    body: JSON.stringify({
      p_tenant_id: tenantId, p_actor_user_id: actorId,
      p_shift_template_id: shiftTemplateId, p_client_request_id: requestId,
    }),
  });
  if (!result || typeof result !== "object" || !result.id) throw new SupabaseHrisError(503, "Perubahan pola shift belum dapat disimpan.");
  return { id: String(result.id), status: String(result.status), replayed: Boolean(result.replayed) };
}

export async function cancelSupabaseHrisShiftAssignment(tenantIdentifier: string, actorUserIdValue: unknown, inputValue: unknown) {
  const tenantId = await resolveTenantId(tenantIdentifier);
  const actorId = requiredText(actorUserIdValue, "ID akun Admin", 64);
  const input = inputValue && typeof inputValue === "object" && !Array.isArray(inputValue) ? inputValue as Row : null;
  if (!input) throw new SupabaseHrisError(400, "Pembatalan penugasan shift tidak valid.");
  const assignmentId = requiredText(input.shiftAssignmentId, "Penugasan shift", 64);
  const requestId = requiredText(input.clientRequestId, "ID permintaan", 64);
  if (!isUuid(actorId) || !isUuid(assignmentId) || !isUuid(requestId)) {
    throw new SupabaseHrisError(400, "Identitas pembatalan penugasan tidak valid.");
  }
  const result = await request("/rest/v1/rpc/cancel_hris_shift_assignment", {
    method: "POST",
    body: JSON.stringify({
      p_tenant_id: tenantId, p_actor_user_id: actorId,
      p_shift_assignment_id: assignmentId, p_client_request_id: requestId,
    }),
  });
  if (!result || typeof result !== "object" || !result.id) throw new SupabaseHrisError(503, "Penugasan shift belum dapat dibatalkan.");
  return { id: String(result.id), status: String(result.status), replayed: Boolean(result.replayed) };
}

export async function getSupabaseHrisLegacyImportContext(tenantIdentifier: string) {
  const tenantId = await resolveTenantId(tenantIdentifier);
  const tenants = await request("/rest/v1/tenants?" + new URLSearchParams({
    select: "id,legacy_tenant_key", id: "eq." + tenantId, limit: "2",
  }).toString());
  const legacyTenantKey = Array.isArray(tenants) ? String(tenants[0]?.legacy_tenant_key || "").trim() : "";
  if (!legacyTenantKey) throw new SupabaseHrisError(409, "Arsip pegawai belum tersedia untuk dipindahkan.");
  const existingRows = await listTenantRows(
    "hris_employees", tenantId,
    "id,employee_number,email,employment_status,source_system,source_record_id,source_fingerprint",
    "employee_number.asc,id.asc",
  );
  return { tenantId, legacyTenantKey, existingRows };
}

export async function applySupabaseLegacyHrisEmployees(
  tenantId: string,
  actorId: string,
  snapshotFingerprint: string,
  sourceCount: number,
  items: Row[],
) {
  if (!isUuid(tenantId) || !isUuid(actorId) || !/^[0-9a-f]{64}$/.test(snapshotFingerprint)
    || !Number.isInteger(sourceCount) || sourceCount < 0 || sourceCount > 1000
    || !Array.isArray(items) || items.length > 1000 || items.length !== sourceCount) {
    throw new SupabaseHrisError(400, "Snapshot impor Pegawai tidak valid.");
  }
  return request("/rest/v1/rpc/import_legacy_hris_employees", {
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

function requiredText(value: unknown, label: string, maxLength: number) {
  const text = typeof value === "string" ? value.trim() : "";
  if (!text || text.length > maxLength) throw new SupabaseHrisError(400, `${label} tidak valid.`);
  return text;
}

async function activeJobTitleName(tenantId: string, referenceIdValue: unknown) {
  const referenceId = typeof referenceIdValue === "string" ? referenceIdValue.trim() : "";
  if (!isUuid(referenceId)) throw new SupabaseHrisError(400, "Pilih jabatan dari daftar jabatan yang tersedia.");
  const rows = await request("/rest/v1/tenant_reference_items?" + new URLSearchParams({
    select: "id,name", tenant_id: "eq." + tenantId, domain: "eq.hris_job_title",
    id: "eq." + referenceId, status: "eq.active", limit: "2",
  }).toString());
  if (!Array.isArray(rows) || rows.length !== 1) throw new SupabaseHrisError(400, "Jabatan yang dipilih sudah tidak tersedia. Muat ulang daftar, lalu coba lagi.");
  return String(rows[0].name);
}

function dateOnly(value: unknown) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value + "T00:00:00.000Z");
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export async function upsertSupabaseHrisEmployee(tenantIdentifier: string, actorUserIdValue: unknown, inputValue: unknown) {
  const tenantId = await resolveTenantId(tenantIdentifier);
  const actorId = requiredText(actorUserIdValue, "ID akun Admin", 64);
  const input = inputValue && typeof inputValue === "object" && !Array.isArray(inputValue) ? inputValue as Row : null;
  if (!input) throw new SupabaseHrisError(400, "Data pegawai tidak valid.");
  const employeeId = requiredText(input.id, "ID pegawai", 64);
  const requestId = requiredText(input.clientRequestId, "ID permintaan", 64);
  if (!isUuid(actorId) || !isUuid(employeeId) || !isUuid(requestId)) throw new SupabaseHrisError(400, "Identitas permintaan tidak valid.");
  const organizationUnitId = requiredText(input.organizationUnitId, "Unit kerja", 64);
  if (!isUuid(organizationUnitId)) throw new SupabaseHrisError(400, "Pilih unit kerja yang valid.");
  const employeeNumber = typeof input.employeeNumber === "string" ? input.employeeNumber.trim() : "";
  if (employeeNumber.length > 40 || (employeeNumber && !/^[A-Za-z0-9][A-Za-z0-9._/-]{0,39}$/.test(employeeNumber))) {
    throw new SupabaseHrisError(400, "Nomor pegawai lama tidak valid.");
  }
  const jobTitle = await activeJobTitleName(tenantId, input.jobTitleReferenceId);
  const email = typeof input.email === "string" ? input.email.trim().toLowerCase() : "";
  const phone = typeof input.phone === "string" ? input.phone.trim() : "";
  let hireDate: string | null = null;
  if (input.hireDate != null && input.hireDate !== "") {
    if (!dateOnly(input.hireDate)) throw new SupabaseHrisError(400, "Tanggal mulai tidak valid.");
    hireDate = String(input.hireDate);
  }
  const result = await request("/rest/v1/rpc/upsert_hris_employee_with_unit", {
    method: "POST",
    body: JSON.stringify({
      p_tenant_id: tenantId, p_actor_user_id: actorId, p_employee_id: employeeId,
      p_employee_number: employeeNumber || null,
      p_full_name: requiredText(input.fullName, "Nama pegawai", 180),
      p_job_title: requiredText(jobTitle, "Jabatan", 120),
      p_organization_unit_id: organizationUnitId,
      p_email: email || null, p_phone: phone || null, p_hire_date: hireDate,
      p_employment_status: requiredText(input.employmentStatus, "Status kerja", 20),
      p_client_request_id: requestId,
    }),
  });
  if (!result || typeof result !== "object" || !result.id) throw new SupabaseHrisError(503, "Data pegawai belum dapat disimpan.");
  return { id: String(result.id), employeeNumber: String(result.employeeNumber || ""), replayed: Boolean(result.replayed) };
}

function timestamp(value: unknown, label: string) {
  if (value == null || value === "") return null;
  if (typeof value !== "string") throw new SupabaseHrisError(400, `${label} tidak valid.`);
  const parsed = new Date(value);
  if (!Number.isFinite(parsed.getTime())) throw new SupabaseHrisError(400, `${label} tidak valid.`);
  return parsed.toISOString();
}

export async function recordSupabaseHrisAttendance(tenantIdentifier: string, actorUserIdValue: unknown, inputValue: unknown, offline = false) {
  const tenantId = await resolveTenantId(tenantIdentifier);
  const input = inputValue && typeof inputValue === "object" && !Array.isArray(inputValue) ? inputValue as Row : null;
  if (!input) throw new SupabaseHrisError(400, "Data kehadiran tidak valid.");
  const actorId = requiredText(actorUserIdValue, "ID akun pencatat", 64);
  const employeeId = requiredText(input.employeeId, "ID pegawai", 64);
  const requestId = requiredText(input.clientRequestId, "ID permintaan", 64);
  const workDate = requiredText(input.workDate, "Tanggal kehadiran", 10);
  if (!isUuid(actorId) || !isUuid(employeeId) || !isUuid(requestId) || !dateOnly(workDate)) {
    throw new SupabaseHrisError(400, "Identitas atau tanggal kehadiran tidak valid.");
  }
  const result = await request("/rest/v1/rpc/" + (offline ? "record_hris_attendance_offline" : "record_hris_attendance"), {
    method: "POST",
    body: JSON.stringify({
      p_tenant_id: tenantId, p_actor_user_id: actorId, p_employee_id: employeeId, p_work_date: workDate,
      p_attendance_status: requiredText(input.status, "Status kehadiran", 20),
      p_check_in_at: timestamp(input.checkInAt, "Waktu masuk"),
      p_check_out_at: timestamp(input.checkOutAt, "Waktu pulang"), p_client_request_id: requestId,
    }),
  });
  if (!result || typeof result !== "object" || !result.id) throw new SupabaseHrisError(503, "Catatan kehadiran belum dapat disimpan.");
  return { id: String(result.id), workDate: String(result.workDate), status: String(result.status), replayed: Boolean(result.replayed) };
}

export async function requestSupabaseHrisLeave(tenantIdentifier: string, actorUserIdValue: unknown, inputValue: unknown) {
  const tenantId = await resolveTenantId(tenantIdentifier);
  const input = inputValue && typeof inputValue === "object" && !Array.isArray(inputValue) ? inputValue as Row : null;
  if (!input) throw new SupabaseHrisError(400, "Pengajuan cuti tidak valid.");
  const actorId = requiredText(actorUserIdValue, "ID akun Admin", 64);
  const employeeId = requiredText(input.employeeId, "ID pegawai", 64);
  const requestId = requiredText(input.clientRequestId, "ID permintaan", 64);
  const startsOn = requiredText(input.startsOn, "Tanggal mulai", 10);
  const endsOn = requiredText(input.endsOn, "Tanggal akhir", 10);
  if (!isUuid(actorId) || !isUuid(employeeId) || !isUuid(requestId) || !dateOnly(startsOn) || !dateOnly(endsOn) || endsOn < startsOn) {
    throw new SupabaseHrisError(400, "Identitas atau rentang tanggal cuti tidak valid.");
  }
  const dayCount = (Date.parse(endsOn + "T00:00:00.000Z") - Date.parse(startsOn + "T00:00:00.000Z")) / 86_400_000 + 1;
  if (dayCount > 120) throw new SupabaseHrisError(400, "Rentang cuti tidak boleh lebih dari 120 hari.");
  const result = await request("/rest/v1/rpc/request_hris_leave", {
    method: "POST",
    body: JSON.stringify({
      p_tenant_id: tenantId, p_actor_user_id: actorId, p_employee_id: employeeId,
      p_leave_type: requiredText(input.leaveType, "Jenis cuti", 20),
      p_starts_on: startsOn, p_ends_on: endsOn,
      p_reason: requiredText(input.reason, "Catatan alasan", 1000), p_client_request_id: requestId,
    }),
  });
  if (!result || typeof result !== "object" || !result.id) throw new SupabaseHrisError(503, "Pengajuan cuti belum dapat disimpan.");
  return { id: String(result.id), status: String(result.status), replayed: Boolean(result.replayed) };
}

export async function reviewSupabaseHrisLeave(tenantIdentifier: string, actorUserIdValue: unknown, inputValue: unknown) {
  const tenantId = await resolveTenantId(tenantIdentifier);
  const input = inputValue && typeof inputValue === "object" && !Array.isArray(inputValue) ? inputValue as Row : null;
  if (!input) throw new SupabaseHrisError(400, "Keputusan cuti tidak valid.");
  const actorId = requiredText(actorUserIdValue, "ID akun Admin", 64);
  const leaveRequestId = requiredText(input.leaveRequestId, "ID permintaan cuti", 64);
  const clientRequestId = requiredText(input.clientRequestId, "ID permintaan", 64);
  const reviewStatus = requiredText(input.status, "Keputusan", 20);
  const reviewNote = typeof input.reviewNote === "string" ? input.reviewNote.trim() : "";
  if (!isUuid(actorId) || !isUuid(leaveRequestId) || !isUuid(clientRequestId)
    || !["approved", "rejected"].includes(reviewStatus) || reviewNote.length > 1000
    || (reviewStatus === "rejected" && reviewNote.length < 3)) {
    throw new SupabaseHrisError(400, "Keputusan atau catatan review tidak valid.");
  }
  const result = await request("/rest/v1/rpc/review_hris_leave", {
    method: "POST",
    body: JSON.stringify({
      p_tenant_id: tenantId, p_actor_user_id: actorId, p_leave_request_id: leaveRequestId,
      p_target_status: reviewStatus, p_review_note: reviewNote || null, p_client_request_id: clientRequestId,
    }),
  });
  if (!result || typeof result !== "object" || !result.id) throw new SupabaseHrisError(503, "Keputusan cuti belum dapat disimpan.");
  return { id: String(result.id), status: String(result.status), replayed: Boolean(result.replayed) };
}
