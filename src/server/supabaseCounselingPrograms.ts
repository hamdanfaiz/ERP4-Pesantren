import { counselingAssessmentPayloadFingerprint } from "./supabaseBoardingCounseling";

type Actor = { uid: string; tenantId: string; role: string };
type ServiceArea = "personal" | "social" | "learning" | "career";
type ServiceKind = "classical" | "group" | "cross_class";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const ROLE_TO_DB: Record<string, string> = { Admin: "admin", SuperAdmin: "super_admin", Ustadz: "ustadz" };

export class SupabaseCounselingProgramError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = "SupabaseCounselingProgramError";
    this.status = status;
  }
}

function requiredUuid(value: unknown, label: string) {
  const normalized = typeof value === "string" ? value.trim() : "";
  if (!UUID.test(normalized)) throw new SupabaseCounselingProgramError(400, `${label} tidak valid.`);
  return normalized;
}

function config() {
  const url = String(process.env.SUPABASE_URL || "").trim().replace(/\/+$/, "");
  const key = String(process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (!url || !key) throw new SupabaseCounselingProgramError(503, "Layanan program konseling belum dapat digunakan.");
  return { url, key };
}

async function request(path: string, init: RequestInit = {}) {
  const { url, key } = config();
  const headers = new Headers(init.headers || {});
  headers.set("apikey", key);
  if (key.startsWith("sb_secret_")) headers.delete("Authorization");
  else headers.set("Authorization", `Bearer ${key}`);
  headers.set("Accept", "application/json");
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  const response = await fetch(url + path, { ...init, headers, cache: "no-store" });
  const raw = await response.text();
  let body: any = null;
  if (raw) { try { body = JSON.parse(raw); } catch { body = null; } }
  if (!response.ok) {
    const code = String(body?.code || "");
    if (["23505", "23503", "23514"].includes(code) || response.status === 409) {
      throw new SupabaseCounselingProgramError(409, "Program, periode, atau permintaan layanan bertentangan dengan data yang tersimpan.");
    }
    if (code === "P0002" || response.status === 404) throw new SupabaseCounselingProgramError(404, "Program atau layanan tidak ditemukan.");
    if (code === "42501" || response.status === 403) throw new SupabaseCounselingProgramError(403, "Akses program konseling ditolak oleh izin atau batas tenant.");
    if (["22023", "22P02"].includes(code) || response.status === 400) {
      throw new SupabaseCounselingProgramError(400, "Data program atau layanan tidak valid.");
    }
    throw new SupabaseCounselingProgramError(503, "Layanan program konseling belum dapat diproses.");
  }
  return body;
}

async function rpc(name: string, input: Record<string, unknown>) {
  return request(`/rest/v1/rpc/${name}`, { method: "POST", body: JSON.stringify(input) });
}

function rows<T>(value: unknown): T[] {
  return Array.isArray(value) ? value as T[] : value && typeof value === "object" ? [value as T] : [];
}

function dbActor(actor: Actor) {
  const tenantId = requiredUuid(actor.tenantId, "Tenant");
  const actorId = requiredUuid(actor.uid, "Akun");
  const expectedRole = ROLE_TO_DB[actor.role];
  if (!expectedRole) throw new SupabaseCounselingProgramError(403, "Peran akun tidak dapat mengakses program konseling.");
  return { p_tenant_id: tenantId, p_actor_user_id: actorId, p_expected_role: expectedRole };
}

function mapProgram(row: any) {
  return {
    id: String(row.program_id), termId: String(row.term_id), termName: String(row.term_name || ""),
    code: String(row.program_code || ""), title: String(row.program_title || ""),
    serviceArea: row.service_area as ServiceArea, outline: String(row.program_outline || ""),
    startsOn: String(row.starts_on || ""), endsOn: String(row.ends_on || ""),
    status: row.program_status as "draft" | "published" | "closed",
    sessionCount: Number(row.service_session_count) || 0, attendanceCount: Number(row.attendance_count) || 0,
    createdAt: String(row.created_at || ""),
  };
}

function mapSession(row: any) {
  return {
    id: String(row.session_id), programId: String(row.program_id), programTitle: String(row.program_title || ""),
    kind: row.service_kind as ServiceKind, serviceArea: row.service_area as ServiceArea,
    title: String(row.session_title || ""), startsAt: String(row.starts_at || ""), endsAt: String(row.ends_at || ""),
    material: String(row.material || ""), facilitatorUserId: String(row.facilitator_user_id),
    facilitatorName: String(row.facilitator_name || ""), status: row.session_status as "scheduled" | "completed" | "cancelled",
    attendanceCount: Number(row.attendance_count) || 0, createdAt: String(row.created_at || ""),
  };
}

export async function listSupabaseCounselingPrograms(actor: Actor) {
  const base = dbActor(actor);
  const [terms, programs, sessions] = await Promise.all([
    rpc("list_boarding_counseling_program_terms", base),
    rpc("list_boarding_counseling_programs", base),
    rpc("list_boarding_counseling_service_sessions", base),
  ]);
  return {
    terms: rows<any>(terms).map((row) => ({ id: String(row.term_id), name: String(row.term_name || ""), startsOn: String(row.starts_on || ""), endsOn: String(row.ends_on || "") })),
    programs: rows<any>(programs).map(mapProgram),
    sessions: rows<any>(sessions).map(mapSession),
  };
}

export async function listSupabaseCounselingServiceStudents(actor: Actor) {
  const result = await rpc("list_boarding_counseling_service_students", dbActor(actor));
  return rows<any>(result).map((row) => ({ id: String(row.student_id), name: String(row.student_name || ""), grade: String(row.grade || ""), classId: String(row.class_id || "") }));
}

export async function listSupabaseCounselingServiceFacilitators(actor: Actor) {
  const result = await rpc("list_boarding_counseling_service_facilitators", dbActor(actor));
  return rows<any>(result).map((row) => ({ userId: String(row.facilitator_user_id), name: String(row.facilitator_name || "") }));
}

export async function createSupabaseCounselingProgram(actor: Actor, input: any) {
  const base = dbActor(actor);
  const termId = requiredUuid(input?.termId, "Periode akademik");
  const code = typeof input?.code === "string" ? input.code.trim().toUpperCase() : "";
  const title = typeof input?.title === "string" ? input.title.trim() : "";
  const serviceArea = input?.serviceArea as ServiceArea;
  const outline = typeof input?.outline === "string" ? input.outline.trim() : "";
  const startsOn = typeof input?.startsOn === "string" ? input.startsOn : "";
  const endsOn = typeof input?.endsOn === "string" ? input.endsOn : "";
  const clientRequestId = requiredUuid(input?.clientRequestId, "ID permintaan");
  if (!/^[A-Z0-9_-]{2,40}$/.test(code) || title.length < 3 || title.length > 160
    || !["personal", "social", "learning", "career"].includes(serviceArea)
    || outline.length > 5000 || !DATE.test(startsOn) || !DATE.test(endsOn) || endsOn < startsOn) {
    throw new SupabaseCounselingProgramError(400, "Kode, nama, bidang, atau rentang tanggal program tidak valid.");
  }
  const payload = { termId, code, title, serviceArea, outline, startsOn, endsOn };
  const result = await rpc("create_boarding_counseling_program", {
    ...base, p_term_id: termId, p_code: code, p_title: title, p_service_area: serviceArea,
    p_outline: outline, p_starts_on: startsOn, p_ends_on: endsOn,
    p_client_request_id: clientRequestId, p_payload_fingerprint: counselingAssessmentPayloadFingerprint(payload),
  });
  const item = rows<any>(result)[0];
  if (!item?.programId) throw new SupabaseCounselingProgramError(503, "Program konseling belum dapat dikonfirmasi.");
  return { programId: String(item.programId), alreadyApplied: item.alreadyApplied === true };
}

export async function setSupabaseCounselingProgramStatus(actor: Actor, programIdValue: unknown, actionValue: unknown, clientRequestIdValue: unknown) {
  const action = actionValue === "publish" || actionValue === "close" ? actionValue : "";
  if (!action) throw new SupabaseCounselingProgramError(400, "Tindakan status program tidak valid.");
  const result = await rpc("set_boarding_counseling_program_status", {
    ...dbActor(actor), p_program_id: requiredUuid(programIdValue, "Program"), p_action: action,
    p_client_request_id: requiredUuid(clientRequestIdValue, "ID permintaan"),
  });
  return rows<any>(result)[0] || { success: true };
}

export async function createSupabaseCounselingServiceSession(actor: Actor, input: any) {
  const base = dbActor(actor);
  const programId = requiredUuid(input?.programId, "Program");
  const kind = input?.kind as ServiceKind;
  const serviceArea = input?.serviceArea as ServiceArea;
  const title = typeof input?.title === "string" ? input.title.trim() : "";
  const startsAt = typeof input?.startsAt === "string" ? input.startsAt : "";
  const endsAt = typeof input?.endsAt === "string" ? input.endsAt : "";
  const material = typeof input?.material === "string" ? input.material.trim() : "";
  const facilitatorUserId = requiredUuid(input?.facilitatorUserId, "Fasilitator");
  const clientRequestId = requiredUuid(input?.clientRequestId, "ID permintaan");
  if (!["classical", "group", "cross_class"].includes(kind)
    || !["personal", "social", "learning", "career"].includes(serviceArea)
    || title.length < 3 || title.length > 160 || !Number.isFinite(Date.parse(startsAt)) || !Number.isFinite(Date.parse(endsAt))
    || Date.parse(endsAt) <= Date.parse(startsAt) || material.length > 5000) {
    throw new SupabaseCounselingProgramError(400, "Jenis, nama, jadwal, atau materi layanan tidak valid.");
  }
  const payload = { programId, kind, serviceArea, title, startsAt, endsAt, material, facilitatorUserId };
  const result = await rpc("create_boarding_counseling_service_session", {
    ...base, p_program_id: programId, p_service_kind: kind, p_service_area: serviceArea,
    p_title: title, p_starts_at: new Date(startsAt).toISOString(), p_ends_at: new Date(endsAt).toISOString(),
    p_material: material, p_facilitator_user_id: facilitatorUserId, p_client_request_id: clientRequestId,
    p_payload_fingerprint: counselingAssessmentPayloadFingerprint(payload),
  });
  const item = rows<any>(result)[0];
  if (!item?.sessionId) throw new SupabaseCounselingProgramError(503, "Jadwal layanan belum dapat dikonfirmasi.");
  return { sessionId: String(item.sessionId), alreadyApplied: item.alreadyApplied === true };
}

export async function recordSupabaseCounselingServiceAttendance(actor: Actor, input: any) {
  const sessionId = requiredUuid(input?.sessionId, "Sesi layanan");
  const studentId = requiredUuid(input?.studentId, "Santri");
  const status = input?.status;
  if (!["present", "absent", "excused", "late"].includes(status)) {
    throw new SupabaseCounselingProgramError(400, "Status presensi tidak valid.");
  }
  const result = await rpc("record_boarding_counseling_service_attendance", {
    ...dbActor(actor), p_session_id: sessionId, p_student_id: studentId, p_status: status,
    p_client_request_id: requiredUuid(input?.clientRequestId, "ID permintaan"),
  });
  const item = rows<any>(result)[0];
  if (!item?.attendanceId) throw new SupabaseCounselingProgramError(503, "Presensi belum dapat dikonfirmasi.");
  return { attendanceId: String(item.attendanceId), alreadyApplied: item.alreadyApplied === true };
}
