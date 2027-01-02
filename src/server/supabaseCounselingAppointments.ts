import { counselingAssessmentPayloadFingerprint } from "./supabaseBoardingCounseling";

type Actor = { uid: string; tenantId: string; role: string };
type ServiceArea = "personal" | "social" | "learning" | "career";
type AppointmentAction = "accept" | "decline" | "cancel" | "reschedule";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ROLE_TO_DB: Record<string, string> = { Admin: "admin", SuperAdmin: "super_admin", Ustadz: "ustadz", Santri: "santri", Walisantri: "wali_santri" };
const AREAS = new Set<ServiceArea>(["personal", "social", "learning", "career"]);

export class SupabaseCounselingAppointmentError extends Error {
  constructor(public status: number, message: string) { super(message); this.name = "SupabaseCounselingAppointmentError"; }
}

function uuid(value: unknown, label: string) {
  const normalized = typeof value === "string" ? value.trim() : "";
  if (!UUID.test(normalized)) throw new SupabaseCounselingAppointmentError(400, `${label} tidak valid.`);
  return normalized;
}

function actorArgs(actor: Actor) {
  const expectedRole = ROLE_TO_DB[actor.role];
  if (!expectedRole) throw new SupabaseCounselingAppointmentError(403, "Peran akun tidak dapat mengakses janji konseling.");
  return { p_tenant_id: uuid(actor.tenantId, "Tenant"), p_actor_user_id: uuid(actor.uid, "Akun"), p_expected_role: expectedRole };
}

function config() {
  const url = String(process.env.SUPABASE_URL || "").trim().replace(/\/+$/, "");
  const key = String(process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (!url || !key) throw new SupabaseCounselingAppointmentError(503, "Layanan janji konseling belum dapat digunakan.");
  return { url, key };
}

async function rpc(name: string, input: Record<string, unknown>) {
  const { url, key } = config();
  const headers = new Headers({ Accept: "application/json", "Content-Type": "application/json", apikey: key });
  if (!key.startsWith("sb_secret_")) headers.set("Authorization", `Bearer ${key}`);
  const response = await fetch(`${url}/rest/v1/rpc/${name}`, { method: "POST", headers, body: JSON.stringify(input), cache: "no-store" });
  const raw = await response.text();
  let body: any = null;
  if (raw) { try { body = JSON.parse(raw); } catch { body = null; } }
  if (!response.ok) {
    const code = String(body?.code || "");
    if (code === "42501" || response.status === 403) throw new SupabaseCounselingAppointmentError(403, "Akses janji konseling ditolak oleh izin atau batas tenant.");
    if (code === "P0002" || response.status === 404) throw new SupabaseCounselingAppointmentError(404, "Permintaan janji tidak ditemukan.");
    if (["23505", "23503", "23514"].includes(code) || response.status === 409) throw new SupabaseCounselingAppointmentError(409, "Permintaan janji bertentangan dengan jadwal atau data yang tersimpan.");
    if (["22023", "22P02"].includes(code) || response.status === 400) throw new SupabaseCounselingAppointmentError(400, "Jadwal atau tindakan janji konseling tidak valid.");
    throw new SupabaseCounselingAppointmentError(503, "Permintaan janji konseling belum dapat diproses.");
  }
  return body;
}

function rows<T>(value: unknown): T[] {
  return Array.isArray(value) ? value as T[] : value && typeof value === "object" ? [value as T] : [];
}

function mapAppointment(row: any) {
  return {
    id: String(row.request_id), studentId: String(row.student_id), studentName: String(row.student_name || ""),
    studentGrade: String(row.student_grade || ""), requesterUserId: String(row.requester_user_id),
    requesterName: String(row.requester_name || ""), serviceArea: row.service_area as ServiceArea,
    preferredStartAt: String(row.preferred_start_at || ""), preferredEndAt: String(row.preferred_end_at || ""),
    status: row.status as "pending" | "accepted" | "declined" | "cancelled",
    assignedCounselorUserId: row.assigned_counselor_user_id ? String(row.assigned_counselor_user_id) : "",
    assignedCounselorName: String(row.assigned_counselor_name || ""),
    scheduledStartAt: row.scheduled_start_at ? String(row.scheduled_start_at) : "",
    scheduledEndAt: row.scheduled_end_at ? String(row.scheduled_end_at) : "", createdAt: String(row.created_at || ""),
  };
}

export async function listSupabaseCounselingAppointmentStudents(actor: Actor) {
  const data = await rpc("list_boarding_counseling_appointment_students", actorArgs(actor));
  return rows<any>(data).map((row) => ({ id: String(row.student_id), name: String(row.student_name || ""), grade: String(row.grade || ""), classId: String(row.class_id || "") }));
}

export async function listSupabaseCounselingAppointmentCounselors(actor: Actor) {
  const data = await rpc("list_boarding_counseling_appointment_counselors", actorArgs(actor));
  return rows<any>(data).map((row) => ({ userId: String(row.counselor_user_id), name: String(row.counselor_name || "") }));
}

export async function listSupabaseCounselingAppointmentRequests(actor: Actor) {
  const data = await rpc("list_boarding_counseling_appointment_requests", actorArgs(actor));
  return rows<any>(data).map(mapAppointment);
}

export async function createSupabaseCounselingAppointmentRequest(actor: Actor, input: any) {
  const serviceArea = String(input?.serviceArea || "") as ServiceArea;
  const preferredStart = typeof input?.preferredStartAt === "string" ? Date.parse(input.preferredStartAt) : NaN;
  const preferredEnd = typeof input?.preferredEndAt === "string" ? Date.parse(input.preferredEndAt) : NaN;
  if (!AREAS.has(serviceArea) || !Number.isFinite(preferredStart) || !Number.isFinite(preferredEnd)
    || preferredEnd <= preferredStart || preferredEnd - preferredStart > 12 * 60 * 60 * 1000) {
    throw new SupabaseCounselingAppointmentError(400, "Bidang dan rentang waktu permintaan janji belum valid.");
  }
  const studentId = uuid(input?.studentId, "Santri");
  const clientRequestId = uuid(input?.clientRequestId, "ID permintaan");
  const payload = { studentId, serviceArea, preferredStartAt: new Date(preferredStart).toISOString(), preferredEndAt: new Date(preferredEnd).toISOString() };
  const result = await rpc("create_boarding_counseling_appointment_request", {
    ...actorArgs(actor), p_student_id: studentId, p_service_area: serviceArea,
    p_preferred_start_at: payload.preferredStartAt, p_preferred_end_at: payload.preferredEndAt,
    p_client_request_id: clientRequestId, p_payload_fingerprint: counselingAssessmentPayloadFingerprint(payload),
  });
  const item = rows<any>(result)[0];
  if (!item?.requestId) throw new SupabaseCounselingAppointmentError(503, "Permintaan janji belum dapat dikonfirmasi.");
  return { requestId: String(item.requestId), alreadyApplied: item.alreadyApplied === true };
}

export async function decideSupabaseCounselingAppointmentRequest(actor: Actor, requestIdValue: unknown, input: any) {
  const action = String(input?.action || "") as AppointmentAction;
  if (!["accept", "decline", "cancel", "reschedule"].includes(action)) throw new SupabaseCounselingAppointmentError(400, "Tindakan janji tidak valid.");
  const clientRequestId = uuid(input?.clientRequestId, "ID permintaan");
  const requestId = uuid(requestIdValue, "Permintaan janji");
  const parseTime = (value: unknown) => typeof value === "string" && value.trim() ? Date.parse(value) : NaN;
  const start = parseTime(input?.scheduledStartAt);
  const end = parseTime(input?.scheduledEndAt);
  if (["accept", "reschedule"].includes(action) && (!Number.isFinite(start) || !Number.isFinite(end) || end <= start || end - start > 12 * 60 * 60 * 1000)) {
    throw new SupabaseCounselingAppointmentError(400, "Jadwal yang dipilih belum valid.");
  }
  const assignedCounselorUserId = action === "accept" && typeof input?.assignedCounselorUserId === "string" && input.assignedCounselorUserId
    ? uuid(input.assignedCounselorUserId, "Konselor") : null;
  if (action === "accept" && !assignedCounselorUserId) throw new SupabaseCounselingAppointmentError(400, "Pilih konselor yang ditugaskan.");
  const payload = { requestId, action, scheduledStartAt: Number.isFinite(start) ? new Date(start).toISOString() : null,
    scheduledEndAt: Number.isFinite(end) ? new Date(end).toISOString() : null, assignedCounselorUserId };
  const result = await rpc("decide_boarding_counseling_appointment_request", {
    ...actorArgs(actor), p_request_id: requestId, p_action: action,
    p_scheduled_start_at: payload.scheduledStartAt, p_scheduled_end_at: payload.scheduledEndAt,
    p_assigned_counselor_user_id: assignedCounselorUserId, p_client_request_id: clientRequestId,
    p_payload_fingerprint: counselingAssessmentPayloadFingerprint(payload),
  });
  const item = rows<any>(result)[0];
  if (!item?.success) throw new SupabaseCounselingAppointmentError(503, "Perubahan janji belum dapat dikonfirmasi.");
  return { success: true, alreadyApplied: item.alreadyApplied === true };
}
