import { createHash } from "node:crypto";
import { readPostgrestRowsInPages } from "./postgrestPagination";
import { SupabaseOnboardingError } from "./supabaseOnboarding";
import { canReadRoleField, hideStudentNis } from "./roleFieldProjection";

type Row = Record<string, any>;
type Actor = { uid: string; tenantId: string; role: string; modulePermissions?: Record<string, boolean> | null };
type GateCsvRow = { eventId: string; studentCode: string; direction: "entry" | "exit"; occurredAt: string };
type PreparedGateEvent = { eventId: string; studentId: string; direction: "entry" | "exit"; occurredAt: string };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ROLES: Record<string, string> = { Admin: "admin", SuperAdmin: "super_admin" };

function config() {
  const baseUrl = String(process.env.SUPABASE_URL || "").trim().replace(/\/+$/, "");
  const key = String(process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (!baseUrl || !key) throw new SupabaseOnboardingError(503, "Layanan ini belum tersedia saat ini. Silakan hubungi administrator pesantren.");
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
    const code = String(body?.code || ""), status = response.status;
    if (["23505", "23503", "23514"].includes(code) || status === 409) throw new SupabaseOnboardingError(409, body?.message || "Log gerbang bertentangan dengan data yang tersimpan.");
    if (["22023", "22007", "22008", "22P02"].includes(code) || status === 400) throw new SupabaseOnboardingError(400, body?.message || "Data log gerbang tidak valid.");
    if (code === "P0002" || status === 404) throw new SupabaseOnboardingError(404, body?.message || "Perangkat tidak ditemukan pada tenant ini.");
    if (code === "42501" || status === 403) throw new SupabaseOnboardingError(403, body?.message || "Operasi gerbang ditolak oleh kebijakan tenant.");
    throw new SupabaseOnboardingError(503, "Layanan log gerbang belum dapat diproses.");
  }
  return body;
}

function requireAdmin(actor: Actor) {
  const expectedRole = ROLES[String(actor.role || "").trim()];
  if (!expectedRole) throw new SupabaseOnboardingError(403, "Hanya Admin tenant yang dapat mengelola log gerbang.");
  if (!UUID.test(String(actor.uid || "")) || !UUID.test(String(actor.tenantId || ""))) {
    throw new SupabaseOnboardingError(400, "Identitas akun atau tenant tidak valid.");
  }
  return expectedRole;
}

function uuid(value: unknown, label: string) {
  const normalized = typeof value === "string" ? value.trim() : "";
  if (!UUID.test(normalized)) throw new SupabaseOnboardingError(400, label + " tidak valid.");
  return normalized;
}

async function tenantRows(table: string, tenantId: string, select: string, order: string, maxRows = 5000) {
  return readPostgrestRowsInPages<Row>({
    request,
    path: "/rest/v1/" + table + "?" + new URLSearchParams({ select, tenant_id: "eq." + tenantId, order }).toString(),
    maxRows,
    onIncomplete: () => new SupabaseOnboardingError(503, "Daftar log gerbang melewati batas halaman aman atau hasilnya tidak lengkap."),
  });
}

async function readRowsForValues<T extends Record<string, unknown>>(
  values: string[],
  chunkSize: number,
  concurrency: number,
  buildPath: (chunk: string[]) => string,
  maxRowsFor: (chunk: string[]) => number,
  incompleteMessage: string,
) {
  const chunks: string[][] = [];
  for (let index = 0; index < values.length; index += chunkSize) chunks.push(values.slice(index, index + chunkSize));
  const rows: T[] = [];
  for (let index = 0; index < chunks.length; index += concurrency) {
    const batch = chunks.slice(index, index + concurrency);
    const results = await Promise.all(batch.map((chunk) => readPostgrestRowsInPages<T>({
      request,
      path: buildPath(chunk),
      maxRows: maxRowsFor(chunk),
      onIncomplete: () => new SupabaseOnboardingError(503, incompleteMessage),
    })));
    rows.push(...results.flat());
  }
  return rows;
}

function requiredText(value: unknown, max: number, label: string) {
  const text = typeof value === "string" ? value.trim() : "";
  if (!text || text.length > max || /[\u0000-\u001f\u007f]/.test(text)) throw new SupabaseOnboardingError(400, label + " wajib diisi dan terlalu panjang.");
  return text;
}

function normalizedTime(value: unknown) {
  const text = typeof value === "string" ? value.trim() : "";
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/.exec(text);
  if (!match) {
    throw new SupabaseOnboardingError(400, "Waktu scan harus ISO 8601 dengan zona waktu, misalnya 2027-01-10T08:15:00+07:00.");
  }
  const [, yearText, monthText, dayText, hourText, minuteText, secondText] = match;
  const year = Number(yearText), month = Number(monthText), day = Number(dayText);
  const dayCheck = new Date(Date.UTC(year, month - 1, day));
  if (dayCheck.getUTCFullYear() !== year || dayCheck.getUTCMonth() !== month - 1 || dayCheck.getUTCDate() !== day
    || Number(hourText) > 23 || Number(minuteText) > 59 || Number(secondText) > 59) {
    throw new SupabaseOnboardingError(400, "Waktu scan tidak valid.");
  }
  const offset = /([+-])(\d{2}):(\d{2})$/.exec(text);
  if (offset && (Number(offset[2]) > 14 || Number(offset[3]) > 59
    || (Number(offset[2]) === 14 && Number(offset[3]) !== 0))) {
    throw new SupabaseOnboardingError(400, "Zona waktu pada waktu scan tidak valid.");
  }
  const milliseconds = Date.parse(text);
  if (!Number.isFinite(milliseconds) || new Date(milliseconds).toISOString() === "Invalid Date") throw new SupabaseOnboardingError(400, "Waktu scan tidak valid.");
  return new Date(milliseconds).toISOString();
}

function isCalendarDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value + "T00:00:00.000Z");
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function localDateTimeToUtc(date: string, timeZone: string) {
  const [year, month, day] = date.split("-").map(Number);
  const target = Date.UTC(year, month - 1, day);
  let guess = target;
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
  });
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const parts = Object.fromEntries(formatter.formatToParts(new Date(guess))
      .filter((part) => part.type !== "literal").map((part) => [part.type, part.value]));
    const represented = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day),
      Number(parts.hour), Number(parts.minute), Number(parts.second));
    guess += target - represented;
  }
  return new Date(guess).toISOString();
}

function quotePostgrestIn(value: string) {
  return '"' + value.replace(/\\/g, "\\\\").replace(/"/g, '\\"') + '"';
}

export async function listSupabaseBoardingGateDevices(actor: Actor) {
  requireAdmin(actor);
  const rows = await tenantRows("boarding_gate_devices", actor.tenantId,
    "id,name,location_label,time_zone,status,created_at,updated_at", "name.asc,id.asc");
  return rows.map(row => ({ id: String(row.id), name: String(row.name), location: String(row.location_label),
    timeZone: String(row.time_zone), status: String(row.status), createdAt: String(row.created_at), updatedAt: String(row.updated_at) }));
}

export async function createSupabaseBoardingGateDevice(actor: Actor, input: Row) {
  const expectedRole = requireAdmin(actor);
  const requestId = uuid(input?.clientRequestId, "ID permintaan");
  const name = requiredText(input?.name, 120, "Nama perangkat");
  const location = requiredText(input?.location, 180, "Lokasi perangkat");
  const timeZone = requiredText(input?.timeZone || "Asia/Jakarta", 80, "Zona waktu perangkat");
  const result = await request("/rest/v1/rpc/create_tenant_boarding_gate_device", {
    method: "POST", body: JSON.stringify({ p_tenant_id: actor.tenantId, p_actor_user_id: actor.uid,
      p_expected_role: expectedRole, p_client_request_id: requestId, p_name: name,
      p_location_label: location, p_time_zone: timeZone }),
  });
  if (!result || result.success !== true || !UUID.test(String(result.deviceId || ""))) {
    throw new SupabaseOnboardingError(503, "Perangkat gerbang belum dapat disimpan.");
  }
  return { deviceId: String(result.deviceId), alreadyApplied: Boolean(result.alreadyApplied) };
}

export async function setSupabaseBoardingGateDeviceStatus(actor: Actor, input: Row) {
  const expectedRole = requireAdmin(actor);
  const deviceId = uuid(input?.deviceId, "ID perangkat"), requestId = uuid(input?.clientRequestId, "ID permintaan");
  if (input?.status !== "active" && input?.status !== "inactive") throw new SupabaseOnboardingError(400, "Status perangkat tidak valid.");
  const result = await request("/rest/v1/rpc/set_tenant_boarding_gate_device_status", {
    method: "POST", body: JSON.stringify({ p_tenant_id: actor.tenantId, p_actor_user_id: actor.uid,
      p_expected_role: expectedRole, p_device_id: deviceId, p_client_request_id: requestId, p_status: input.status }),
  });
  if (!result || result.success !== true) throw new SupabaseOnboardingError(503, "Status perangkat gerbang belum dapat disimpan.");
  return { status: String(result.status), alreadyApplied: Boolean(result.alreadyApplied) };
}

function normalizeCsvRows(value: unknown): GateCsvRow[] {
  if (!Array.isArray(value) || value.length < 1 || value.length > 1000) {
    throw new SupabaseOnboardingError(413, "Impor log gerbang harus berisi 1–1.000 baris.");
  }
  const ids = new Set<string>();
  return value.map((raw, index) => {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new SupabaseOnboardingError(400, `Baris ${index + 2} tidak valid.`);
    const row = raw as Row;
    const eventId = requiredText(row.eventId, 180, `ID peristiwa pada baris ${index + 2}`);
    if (ids.has(eventId)) throw new SupabaseOnboardingError(409, `ID peristiwa ganda pada baris ${index + 2}.`);
    ids.add(eventId);
    const studentCode = requiredText(row.studentCode, 80, `NIS pada baris ${index + 2}`);
    if (row.direction !== "entry" && row.direction !== "exit") throw new SupabaseOnboardingError(400, `Arah scan pada baris ${index + 2} harus entry atau exit.`);
    return { eventId, studentCode, direction: row.direction, occurredAt: normalizedTime(row.occurredAt) };
  });
}

async function prepareGateImport(actor: Actor, deviceIdValue: unknown, sourceRows: unknown) {
  requireAdmin(actor);
  const deviceId = uuid(deviceIdValue, "ID perangkat");
  const rows = normalizeCsvRows(sourceRows);
  const devices = await tenantRows("boarding_gate_devices", actor.tenantId, "id,status", "id.asc");
  const device = devices.find(row => String(row.id) === deviceId);
  if (!device || device.status !== "active") throw new SupabaseOnboardingError(404, "Pilih perangkat gerbang aktif pada tenant ini.");
  const codes = [...new Set(rows.map(row => row.studentCode))];
  const students = await readRowsForValues<Row>(codes, 50, 5, (codeChunk) => {
    const query = new URLSearchParams({ select: "id,nis,status", tenant_id: "eq." + actor.tenantId,
      nis: "in.(" + codeChunk.map(quotePostgrestIn).join(",") + ")", order: "id.asc" });
    return "/rest/v1/students?" + query.toString();
  }, () => 2000, "Pencocokan NIS belum lengkap; tidak ada data yang diimpor.");
  const byCode = new Map<string, Row[]>();
  for (const student of students) {
    const key = String(student.nis || "").trim();
    const list = byCode.get(key) || []; list.push(student); byCode.set(key, list);
  }
  const issues: Array<{ line: number; reason: string }> = [];
  const prepared: PreparedGateEvent[] = [];
  rows.forEach((row, index) => {
    const matches = (byCode.get(row.studentCode) || []).filter(student =>
      !["archived", "archive", "arsip", "inactive", "nonaktif", "tidak aktif", "alumni", "graduated", "lulus", "dikeluarkan"]
        .includes(String(student.status || "").trim().toLocaleLowerCase("id-ID")));
    if (matches.length !== 1) {
      issues.push({ line: index + 2, reason: matches.length ? "NIS cocok dengan lebih dari satu santri aktif." : "NIS tidak cocok dengan santri aktif pada tenant ini." });
      return;
    }
    const { eventId, direction, occurredAt } = row;
    prepared.push({ eventId, studentId: String(matches[0].id), direction, occurredAt });
  });
  if (issues.length) return { deviceId, rows, prepared, issues, existing: new Map<string, Row>() };

  const eventIds = prepared.map(row => row.eventId);
  const existingRows = await readRowsForValues<Row>(eventIds, 25, 5, (eventChunk) => {
    const query = new URLSearchParams({ select: "external_event_id,student_id,direction,occurred_at",
      tenant_id: "eq." + actor.tenantId, device_id: "eq." + deviceId,
      external_event_id: "in.(" + eventChunk.map(quotePostgrestIn).join(",") + ")", order: "external_event_id.asc" });
    return "/rest/v1/boarding_gate_events?" + query.toString();
  }, (eventChunk) => eventChunk.length, "Pemeriksaan peristiwa yang sudah ada belum lengkap.");
  const existing = new Map(existingRows.map(row => [String(row.external_event_id), row] as const));
  prepared.forEach((row, index) => {
    const old = existing.get(row.eventId);
    if (old && (String(old.student_id) !== row.studentId || String(old.direction) !== row.direction
      || new Date(String(old.occurred_at)).toISOString() !== row.occurredAt)) {
      issues.push({ line: index + 2, reason: "ID peristiwa sudah tersimpan dengan santri, arah, atau waktu yang berbeda." });
    }
  });
  return { deviceId, rows, prepared, issues, existing };
}

export async function importSupabaseBoardingGateEvents(actor: Actor, input: Row, apply: boolean) {
  const prepared = await prepareGateImport(actor, input?.deviceId, input?.rows);
  const sorted = [...prepared.prepared].sort((a, b) => a.eventId.localeCompare(b.eventId, "en"));
  const fingerprint = createHash("sha256").update(JSON.stringify({ tenantId: actor.tenantId, deviceId: prepared.deviceId, rows: sorted })).digest("hex");
  const alreadyImported = prepared.prepared.filter(row => prepared.existing.has(row.eventId)).length;
  const report = { deviceId: prepared.deviceId, sourceCount: prepared.rows.length,
    ready: prepared.prepared.length, alreadyImported, fingerprint, canApply: prepared.issues.length === 0,
    issues: prepared.issues };
  if (!apply) return { ...report, dryRun: true, imported: 0, duplicates: 0 };
  if (!report.canApply) throw new SupabaseOnboardingError(409, "Pratinjau impor masih memiliki baris yang perlu diperbaiki.");
  if (String(input?.expectedFingerprint || "") !== fingerprint) throw new SupabaseOnboardingError(409, "Berkas berubah sejak pratinjau. Buat pratinjau baru sebelum menerapkan.");
  const result = await request("/rest/v1/rpc/import_tenant_boarding_gate_events", {
    method: "POST", body: JSON.stringify({ p_tenant_id: actor.tenantId, p_actor_user_id: actor.uid,
      p_expected_role: requireAdmin(actor), p_device_id: prepared.deviceId,
      p_source_fingerprint: fingerprint, p_rows: sorted }),
  });
  if (!result || result.success !== true) throw new SupabaseOnboardingError(503, "Backend belum mengonfirmasi impor log gerbang.");
  return { ...report, dryRun: false, imported: Number(result.imported || 0), duplicates: Number(result.duplicates || 0), alreadyApplied: Boolean(result.alreadyApplied) };
}

export async function listSupabaseBoardingGateEvents(actor: Actor, fromValue: unknown, toValue: unknown, deviceValue?: unknown) {
  requireAdmin(actor);
  const from = typeof fromValue === "string" ? fromValue.trim() : "";
  const to = typeof toValue === "string" ? toValue.trim() : "";
  if (!isCalendarDate(from) || !isCalendarDate(to)
    || from > to || Date.parse(to + "T00:00:00Z") - Date.parse(from + "T00:00:00Z") > 30 * 86400000) {
    throw new SupabaseOnboardingError(400, "Rentang tanggal log gerbang harus maksimal 31 hari.");
  }
  const deviceId = deviceValue ? uuid(deviceValue, "ID perangkat") : "";
  const devices = await tenantRows("boarding_gate_devices", actor.tenantId,
    "id,name,location_label,time_zone,status", "name.asc,id.asc");
  const selectedDevice = deviceId ? devices.find((row) => String(row.id) === deviceId) : null;
  if (deviceId && !selectedDevice) throw new SupabaseOnboardingError(404, "Perangkat gerbang tidak ditemukan pada tenant ini.");
  const timeZone = selectedDevice ? String(selectedDevice.time_zone) : "Asia/Jakarta";
  let startAt: string, endAt: string;
  try {
    startAt = localDateTimeToUtc(from, timeZone);
    const dayAfterTo = new Date(Date.parse(to + "T00:00:00.000Z") + 86400000).toISOString().slice(0, 10);
    endAt = localDateTimeToUtc(dayAfterTo, timeZone);
  } catch {
    throw new SupabaseOnboardingError(400, "Zona waktu perangkat tidak valid.");
  }
  const params = new URLSearchParams({ select: "id,device_id,external_event_id,student_id,direction,occurred_at,imported_at",
    tenant_id: "eq." + actor.tenantId, order: "occurred_at.desc,id.desc" });
  params.set("and", `(occurred_at.gte.${startAt},occurred_at.lt.${endAt})`);
  if (deviceId) params.set("device_id", "eq." + deviceId);
  const rows = await readPostgrestRowsInPages<Row>({
    request, path: "/rest/v1/boarding_gate_events?" + params.toString(), maxRows: 5000,
    onIncomplete: () => new SupabaseOnboardingError(503, "Rentang log terlalu besar atau daftar belum lengkap; persempit rentang tanggal."),
  });
  const studentIds = [...new Set(rows.map((row) => String(row.student_id)))];
  const students = await readRowsForValues<Row>(studentIds, 100, 5, (studentChunk) => {
    const query = new URLSearchParams({ select: "id,name,nis", tenant_id: "eq." + actor.tenantId,
      id: "in.(" + studentChunk.map(quotePostgrestIn).join(",") + ")", order: "id.asc" });
    return "/rest/v1/students?" + query.toString();
  }, (studentChunk) => studentChunk.length, "Identitas pada log gerbang belum dapat diverifikasi.");
  const deviceById = new Map(devices.map(row => [String(row.id), row] as const));
  const studentById = new Map(students.map(row => [String(row.id), row] as const));
  const canReadIdentifiers = canReadRoleField(actor.role, "boarding.field.student-identifiers", actor.modulePermissions);
  return rows.map((row: Row) => {
    const device = deviceById.get(String(row.device_id)), student = studentById.get(String(row.student_id));
    return { id: String(row.id), eventId: String(row.external_event_id), direction: String(row.direction),
      occurredAt: String(row.occurred_at), importedAt: String(row.imported_at),
      timeZone: device ? String(device.time_zone) : "Asia/Jakarta",
      device: device ? String(device.name) : "Perangkat tidak tersedia", location: device ? String(device.location_label) : "",
      ...hideStudentNis({ studentName: String(student?.name || "Identitas tidak tersedia"), nis: String(student?.nis || "") }, canReadIdentifiers) };
  });
}
