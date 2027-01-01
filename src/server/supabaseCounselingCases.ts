import {
  counselingAssessmentPayloadFingerprint,
  decryptBoardingCounselingPrivateValue,
  encryptBoardingCounselingPrivateValue,
} from "./supabaseBoardingCounseling";

type Actor = { uid: string; tenantId: string; role: string };
export type CounselingCaseStatus = "needs_review" | "open" | "in_progress" | "monitoring" | "closed" | "referred";
type CounselingCaseStatusTarget = Exclude<CounselingCaseStatus, "needs_review">;
export type CounselingReferralArea = "personal" | "social" | "learning" | "career" | "health";
export type CounselingReferralReason = "academic_progress" | "attendance" | "peer_relationship" | "adaptation" | "family_transition" | "health_support" | "career_planning" | "other";
export type CounselingReferralStatus = "submitted" | "assigned" | "accepted" | "declined" | "in_progress" | "monitoring" | "referred_external" | "closed";
export type CounselingReferralAction = "assign" | "accept" | "decline" | "start" | "monitor" | "refer_external" | "close";
export type CounselingWorkloadItem = {
  counselorUserId: string;
  counselorName: string;
  counselorActive: boolean;
  individualSessions: number;
  activeCases: number;
  classicalSessions: number;
  classicalServiceHours: number;
  groupSessions: number;
  studentsHandled: number;
  activeReferrals: number;
  scheduledAppointments: number;
};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ROLE_TO_DB: Record<string, string> = { Admin: "admin", SuperAdmin: "super_admin", Ustadz: "ustadz" };
const AREAS = new Set<CounselingReferralArea>(["personal", "social", "learning", "career", "health"]);
const REASONS = new Set<CounselingReferralReason>(["academic_progress", "attendance", "peer_relationship", "adaptation", "family_transition", "health_support", "career_planning", "other"]);
const CASE_STATUS_TARGETS = new Set<CounselingCaseStatusTarget>(["open", "in_progress", "monitoring", "closed", "referred"]);
const REFERRAL_ACTIONS = new Set<CounselingReferralAction>(["assign", "accept", "decline", "start", "monitor", "refer_external", "close"]);
const PROVIDER_TYPES = new Set(["psychologist", "psychiatrist", "doctor", "child_protection", "education", "other"]);

export class SupabaseCounselingCaseError extends Error {
  constructor(public status: number, message: string) { super(message); this.name = "SupabaseCounselingCaseError"; }
}

function uuid(value: unknown, label: string) {
  const normalized = typeof value === "string" ? value.trim() : "";
  if (!UUID.test(normalized)) throw new SupabaseCounselingCaseError(400, `${label} tidak valid.`);
  return normalized;
}

function actorArgs(actor: Actor) {
  const expectedRole = ROLE_TO_DB[actor.role];
  if (!expectedRole) throw new SupabaseCounselingCaseError(403, "Peran akun tidak dapat mengakses status kasus atau rujukan.");
  return { p_tenant_id: uuid(actor.tenantId, "Tenant"), p_actor_user_id: uuid(actor.uid, "Akun"), p_expected_role: expectedRole };
}

function config() {
  const url = String(process.env.SUPABASE_URL || "").trim().replace(/\/+$/, "");
  const key = String(process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (!url || !key) throw new SupabaseCounselingCaseError(503, "Layanan status kasus dan rujukan belum dapat digunakan.");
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
    if (code === "42501" || response.status === 403) throw new SupabaseCounselingCaseError(403, "Akses status kasus atau rujukan ditolak oleh izin atau batas tenant.");
    if (code === "P0002" || response.status === 404) throw new SupabaseCounselingCaseError(404, "Kasus atau rujukan tidak ditemukan.");
    if (["23505", "23503", "23514"].includes(code) || response.status === 409) throw new SupabaseCounselingCaseError(409, "Perubahan bertentangan dengan status atau data yang tersimpan.");
    if (["22023", "22P02"].includes(code) || response.status === 400) throw new SupabaseCounselingCaseError(400, "Status atau rujukan tidak valid.");
    throw new SupabaseCounselingCaseError(503, "Permintaan status kasus atau rujukan belum dapat diproses.");
  }
  return body;
}

function rows<T>(value: unknown): T[] {
  return Array.isArray(value) ? value as T[] : value && typeof value === "object" ? [value as T] : [];
}

export async function listSupabaseCounselingCaseStatuses(actor: Actor) {
  const result = await rpc("list_boarding_counseling_case_statuses", actorArgs(actor));
  return rows<any>(result).map((row) => ({
    sessionId: String(row.session_id), studentId: String(row.student_id), studentName: String(row.student_name || ""),
    sessionOn: String(row.session_on || ""), topicCode: String(row.topic_code || ""), status: row.case_status as CounselingCaseStatus,
    updatedAt: String(row.updated_at || ""),
  }));
}

export async function listSupabaseCounselingWorkload(actor: Actor, fromDateValue: unknown, toDateValue: unknown) {
  if (actor.role !== "Admin" && actor.role !== "SuperAdmin") {
    throw new SupabaseCounselingCaseError(403, "Rekap beban layanan hanya tersedia untuk Admin dan Super Admin.");
  }
  const dateInput = (value: unknown, label: string) => {
    const normalized = typeof value === "string" ? value.trim() : "";
    const parsed = /^\d{4}-\d{2}-\d{2}$/.test(normalized)
      ? Date.parse(`${normalized}T00:00:00.000Z`)
      : Number.NaN;
    if (!Number.isFinite(parsed) || new Date(parsed).toISOString().slice(0, 10) !== normalized) {
      throw new SupabaseCounselingCaseError(400, `${label} harus berupa tanggal kalender yang valid.`);
    }
    return normalized;
  };
  const fromDate = dateInput(fromDateValue, "Tanggal awal");
  const toDate = dateInput(toDateValue, "Tanggal akhir");
  const from = Date.parse(`${fromDate}T00:00:00.000Z`);
  const to = Date.parse(`${toDate}T00:00:00.000Z`);
  if (to < from || to - from > 365 * 24 * 60 * 60 * 1000) {
    throw new SupabaseCounselingCaseError(400, "Rentang rekap maksimal 366 hari dan tanggal akhir tidak boleh sebelum tanggal awal.");
  }
  const result = await rpc("list_boarding_counseling_workload", {
    ...actorArgs(actor), p_from_date: fromDate, p_to_date: toDate,
  });
  return rows<any>(result).map((row) => ({
    counselorUserId: String(row.counselor_user_id), counselorName: String(row.counselor_name || ""),
    counselorActive: row.counselor_active === true,
    individualSessions: Number(row.individual_sessions || 0), activeCases: Number(row.active_cases || 0),
    classicalSessions: Number(row.classical_sessions || 0), classicalServiceHours: Number(row.classical_service_hours || 0),
    groupSessions: Number(row.group_sessions || 0), activeReferrals: Number(row.active_referrals || 0),
    studentsHandled: Number(row.students_handled || 0),
    scheduledAppointments: Number(row.scheduled_appointments || 0),
  } satisfies CounselingWorkloadItem));
}

export async function setSupabaseCounselingCaseStatus(actor: Actor, input: any) {
  const sessionId = uuid(input?.sessionId, "Kasus");
  const status = String(input?.status || "") as CounselingCaseStatusTarget;
  const reasonCode = String(input?.reasonCode || "");
  const clientRequestId = uuid(input?.clientRequestId, "ID permintaan");
  const allowedReasons = new Set(["case_opened", "follow_up_needed", "progress_review", "goal_met", "external_referral", "administrative_correction"]);
  if (!CASE_STATUS_TARGETS.has(status) || !allowedReasons.has(reasonCode)) throw new SupabaseCounselingCaseError(400, "Status dan alasan perubahan kasus belum valid.");
  const result = await rpc("set_boarding_counseling_case_status", {
    ...actorArgs(actor), p_session_id: sessionId, p_to_status: status, p_reason_code: reasonCode, p_client_request_id: clientRequestId,
  });
  const item = rows<any>(result)[0];
  if (!item?.success) throw new SupabaseCounselingCaseError(503, "Status kasus belum dapat dikonfirmasi.");
  return { success: true, alreadyApplied: item.alreadyApplied === true, status: item.caseStatus as CounselingCaseStatus };
}

export async function listSupabaseCounselingReferralStudents(actor: Actor) {
  const result = await rpc("list_boarding_counseling_referral_students", actorArgs(actor));
  return rows<any>(result).map((row) => ({ id: String(row.student_id), name: String(row.student_name || "") }));
}

export async function listSupabaseCounselingReferralCounselors(actor: Actor, studentIdValue: unknown) {
  const result = await rpc("list_boarding_counseling_referral_counselors", { ...actorArgs(actor), p_student_id: uuid(studentIdValue, "Santri") });
  return rows<any>(result).map((row) => ({ userId: String(row.counselor_user_id), name: String(row.counselor_name || "") }));
}

export async function listSupabaseCounselingReferrals(actor: Actor) {
  const result = await rpc("list_boarding_counseling_referrals", actorArgs(actor));
  return rows<any>(result).map((row) => ({
    id: String(row.referral_id), studentId: String(row.student_id), studentName: String(row.student_name || ""),
    requesterUserId: String(row.requester_user_id), requesterName: String(row.requester_name || ""),
    assignedCounselorUserId: row.assigned_counselor_user_id ? String(row.assigned_counselor_user_id) : "",
    assignedCounselorName: String(row.assigned_counselor_name || ""), serviceArea: row.service_area as CounselingReferralArea,
    reasonCode: row.reason_code as CounselingReferralReason, priority: row.priority as "routine" | "soon",
    status: row.status as CounselingReferralStatus, externalProviderType: row.external_provider_type || "",
    externalProviderName: row.external_provider_name_ciphertext ? decryptBoardingCounselingPrivateValue(row.external_provider_name_ciphertext) : "",
    externalFollowUpOn: row.external_follow_up_on ? String(row.external_follow_up_on) : "",
    createdAt: String(row.created_at || ""), updatedAt: String(row.updated_at || ""),
  }));
}

export async function createSupabaseCounselingReferral(actor: Actor, input: any) {
  const studentId = uuid(input?.studentId, "Santri");
  const serviceArea = String(input?.serviceArea || "") as CounselingReferralArea;
  const reasonCode = String(input?.reasonCode || "") as CounselingReferralReason;
  const priority = String(input?.priority || "routine");
  const clientRequestId = uuid(input?.clientRequestId, "ID permintaan");
  if (!AREAS.has(serviceArea) || !REASONS.has(reasonCode) || !["routine", "soon"].includes(priority)) {
    throw new SupabaseCounselingCaseError(400, "Bidang layanan, alasan, atau prioritas rujukan tidak valid.");
  }
  const payload = { studentId, serviceArea, reasonCode, priority };
  const result = await rpc("create_boarding_counseling_referral", {
    ...actorArgs(actor), p_student_id: studentId, p_service_area: serviceArea, p_reason_code: reasonCode,
    p_priority: priority, p_payload_fingerprint: counselingAssessmentPayloadFingerprint(payload), p_client_request_id: clientRequestId,
  });
  const item = rows<any>(result)[0];
  if (!item?.success || !item?.referralId) throw new SupabaseCounselingCaseError(503, "Rujukan belum dapat dikonfirmasi.");
  return { referralId: String(item.referralId), alreadyApplied: item.alreadyApplied === true };
}

export async function transitionSupabaseCounselingReferral(actor: Actor, referralIdValue: unknown, input: any) {
  const referralId = uuid(referralIdValue, "Rujukan");
  const action = String(input?.action || "") as CounselingReferralAction;
  const clientRequestId = uuid(input?.clientRequestId, "ID permintaan");
  if (!REFERRAL_ACTIONS.has(action)) throw new SupabaseCounselingCaseError(400, "Tindakan rujukan tidak valid.");
  const assignedCounselorUserId = action === "assign" ? uuid(input?.assignedCounselorUserId, "Konselor") : null;
  const providerType = action === "refer_external" ? String(input?.externalProviderType || "") : "";
  const providerName = action === "refer_external" && typeof input?.externalProviderName === "string" ? input.externalProviderName.trim() : "";
  const followUpOn = action === "refer_external" && typeof input?.externalFollowUpOn === "string" && input.externalFollowUpOn ? input.externalFollowUpOn : null;
  if (action === "refer_external" && (!PROVIDER_TYPES.has(providerType) || !providerName || Buffer.byteLength(providerName, "utf8") > 1000
    || (followUpOn && !/^\d{4}-\d{2}-\d{2}$/.test(followUpOn)))) {
    throw new SupabaseCounselingCaseError(400, "Jenis layanan, nama penyedia, atau tanggal tindak lanjut belum valid.");
  }
  const payload = { referralId, action, assignedCounselorUserId, providerType: providerType || null, providerName: providerName || null, followUpOn };
  const result = await rpc("transition_boarding_counseling_referral", {
    ...actorArgs(actor), p_referral_id: referralId, p_action: action, p_assigned_counselor_user_id: assignedCounselorUserId,
    p_external_provider_type: providerType || null,
    p_external_provider_name_ciphertext: providerName ? encryptBoardingCounselingPrivateValue(providerName) : null,
    p_external_follow_up_on: followUpOn, p_payload_fingerprint: counselingAssessmentPayloadFingerprint(payload),
    p_client_request_id: clientRequestId,
  });
  const item = rows<any>(result)[0];
  if (!item?.success) throw new SupabaseCounselingCaseError(503, "Perubahan rujukan belum dapat dikonfirmasi.");
  return { success: true, alreadyApplied: item.alreadyApplied === true, status: item.status as CounselingReferralStatus };
}
