import { createCipheriv, createDecipheriv, createHmac, randomBytes } from "node:crypto";
import { SupabaseOnboardingError } from "./supabaseOnboarding";

type JsonObject = Record<string, unknown>;
type BoardingCounselingActor = {
  uid: string;
  tenantId: string;
  role: string;
};

export type BoardingCounselingSession = {
  id: string;
  studentId: string;
  studentName: string;
  counselorUserId: string;
  counselorName: string;
  sessionOn: string;
  topicCode: string;
  note: string;
  caseVisibility: "restricted" | "assigned_counselors";
  assignedCounselors: Array<{ userId: string; name: string }>;
  followUpOn: string | null;
  createdAt: string;
};
export type BoardingCounselingStudent = { id: string; name: string };
export type BoardingCounselingCounselor = { userId: string; name: string };
export type BoardingCounselingSnapshot = {
  sessions: BoardingCounselingSession[];
  students: BoardingCounselingStudent[];
};

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const TOPIC_CODES = new Set(["academic", "adaptation", "social", "behavior", "family", "wellbeing", "other"]);
const ROLE_TO_DATABASE: Record<string, string> = { Admin: "admin", SuperAdmin: "super_admin", Ustadz: "ustadz" };

function keyFromEnvironment(name: "COUNSELING_ENCRYPTION_KEY" | "COUNSELING_FINGERPRINT_KEY") {
  const encryptionKey = String(process.env.COUNSELING_ENCRYPTION_KEY || "").trim();
  const fingerprintKey = String(process.env.COUNSELING_FINGERPRINT_KEY || "").trim();
  if (!/^[0-9a-f]{64}$/i.test(encryptionKey) || !/^[0-9a-f]{64}$/i.test(fingerprintKey)
    || encryptionKey.toLowerCase() === fingerprintKey.toLowerCase()) {
    throw new SupabaseOnboardingError(503, "Konfigurasi perlindungan catatan konseling belum lengkap.");
  }
  return Buffer.from(name === "COUNSELING_ENCRYPTION_KEY" ? encryptionKey : fingerprintKey, "hex");
}

export function encryptBoardingCounselingNote(note: string) {
  if (typeof note !== "string" || !note.trim() || Buffer.byteLength(note, "utf8") > 5000) {
    throw new SupabaseOnboardingError(400, "Catatan sesi wajib diisi dan tidak boleh melebihi 5.000 byte.");
  }
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", keyFromEnvironment("COUNSELING_ENCRYPTION_KEY"), iv);
  const ciphertext = Buffer.concat([cipher.update(note.trim(), "utf8"), cipher.final()]);
  return `v1:${Buffer.concat([iv, cipher.getAuthTag(), ciphertext]).toString("hex")}`;
}

export function decryptBoardingCounselingNote(value: unknown) {
  const encoded = typeof value === "string" ? value : "";
  const match = /^v1:([0-9a-f]{58,10056})$/i.exec(encoded);
  if (!match) throw new SupabaseOnboardingError(503, "Catatan sesi tersimpan dalam format yang tidak valid.");
  const packed = Buffer.from(match[1], "hex");
  try {
    const decipher = createDecipheriv("aes-256-gcm", keyFromEnvironment("COUNSELING_ENCRYPTION_KEY"), packed.subarray(0, 12));
    decipher.setAuthTag(packed.subarray(12, 28));
    return Buffer.concat([decipher.update(packed.subarray(28)), decipher.final()]).toString("utf8");
  } catch {
    throw new SupabaseOnboardingError(503, "Kunci perlindungan catatan tidak cocok dengan data tersimpan.");
  }
}

function payloadFingerprint(value: JsonObject) {
  return createHmac("sha256", keyFromEnvironment("COUNSELING_FINGERPRINT_KEY"))
    .update(JSON.stringify(value), "utf8").digest("hex");
}

function requiredUuid(value: unknown, label: string) {
  const normalized = typeof value === "string" ? value.trim() : "";
  if (!UUID_PATTERN.test(normalized)) throw new SupabaseOnboardingError(400, `${label} tidak valid.`);
  return normalized;
}

function requiredDate(value: unknown, label: string) {
  const normalized = typeof value === "string" ? value.trim() : "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(normalized)) throw new SupabaseOnboardingError(400, `${label} tidak valid.`);
  const [year, month, day] = normalized.split("-").map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (parsed.getUTCFullYear() !== year || parsed.getUTCMonth() + 1 !== month || parsed.getUTCDate() !== day) {
    throw new SupabaseOnboardingError(400, `${label} tidak valid.`);
  }
  return normalized;
}

function actorRole(actor: BoardingCounselingActor) {
  const role = ROLE_TO_DATABASE[String(actor.role || "").trim()];
  if (!role) throw new SupabaseOnboardingError(403, "Role ini tidak dapat mengakses catatan sesi konseling.");
  return role;
}

function serviceConfig() {
  const baseUrl = String(process.env.SUPABASE_URL || "").trim().replace(/\/+$/, "");
  const serviceKey = String(process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (!baseUrl || !serviceKey) throw new SupabaseOnboardingError(503, "Layanan konseling belum tersedia saat ini.");
  return { baseUrl, serviceKey };
}

async function supabaseRequest(path: string, body?: JsonObject) {
  const { baseUrl, serviceKey } = serviceConfig();
  const headers = new Headers({ apikey: serviceKey, Accept: "application/json" });
  if (serviceKey.startsWith("sb_secret_")) headers.delete("Authorization");
  else headers.set("Authorization", "Bearer " + serviceKey);
  if (body) headers.set("Content-Type", "application/json");
  const response = await fetch(baseUrl + path, {
    method: body ? "POST" : "GET",
    headers,
    ...(body ? { body: JSON.stringify(body) } : {}),
    cache: "no-store",
    signal: AbortSignal.timeout(10000),
  });
  const raw = await response.text();
  let payload: any = null;
  if (raw) { try { payload = JSON.parse(raw); } catch { payload = null; } }
  if (!response.ok) {
    const code = String(payload?.code || "");
    if (["23505", "23503", "23514"].includes(code) || response.status === 409) {
      throw new SupabaseOnboardingError(409, payload?.message || "Sesi konseling bertentangan dengan data tersimpan.");
    }
    if (code === "22023" || response.status === 400) throw new SupabaseOnboardingError(400, payload?.message || "Data sesi konseling tidak valid.");
    if (code === "P0002" || response.status === 404) throw new SupabaseOnboardingError(404, payload?.message || "Santri tidak ditemukan pada tenant ini.");
    if (code === "42501" || response.status === 403) throw new SupabaseOnboardingError(403, payload?.message || "Akses ke catatan konseling ditolak.");
    throw new SupabaseOnboardingError(503, "Catatan sesi konseling belum dapat diproses.");
  }
  return payload;
}

export async function listSupabaseBoardingCounseling(actor: BoardingCounselingActor) {
  const role = actorRole(actor);
  const tenantId = requiredUuid(actor.tenantId, "Tenant");
  const actorId = requiredUuid(actor.uid, "Akun");
  const rpcActor = {
    p_tenant_id: tenantId,
    p_actor_user_id: actorId,
    p_expected_role: role,
  };
  const [rows, counselorRows] = await Promise.all([
    supabaseRequest("/rest/v1/rpc/list_boarding_counseling_sessions_with_scope", rpcActor),
    supabaseRequest("/rest/v1/rpc/list_boarding_counseling_case_counselors", rpcActor),
  ]);
  if (!Array.isArray(rows)) throw new SupabaseOnboardingError(503, "Daftar catatan sesi belum dapat dimuat.");
  if (!Array.isArray(counselorRows)) throw new SupabaseOnboardingError(503, "Daftar konselor kasus belum dapat dimuat.");
  const counselorsBySession = new Map<string, Array<{ userId: string; name: string }>>();
  for (const row of counselorRows as JsonObject[]) {
    const sessionId = String(row.session_id || "");
    const userId = String(row.counselor_user_id || "");
    const name = String(row.counselor_name || "").trim();
    if (!UUID_PATTERN.test(sessionId) || !UUID_PATTERN.test(userId) || !name) continue;
    const current = counselorsBySession.get(sessionId) || [];
    current.push({ userId, name });
    counselorsBySession.set(sessionId, current);
  }
  const sessions = (rows as JsonObject[]).map((row: JsonObject): BoardingCounselingSession => ({
    id: String(row.session_id || ""),
    studentId: String(row.student_id || ""),
    studentName: String(row.student_name || "Santri diarsipkan"),
    counselorUserId: String(row.counselor_user_id || ""),
    counselorName: String(row.counselor_name || "Petugas"),
    sessionOn: String(row.session_on || ""),
    topicCode: String(row.topic_code || "other"),
    note: decryptBoardingCounselingNote(row.note_ciphertext),
    caseVisibility: row.case_visibility === "assigned_counselors" ? "assigned_counselors" : "restricted",
    assignedCounselors: counselorsBySession.get(String(row.session_id || "")) || [],
    followUpOn: row.follow_up_on ? String(row.follow_up_on) : null,
    createdAt: String(row.created_at || ""),
  }));
  return { sessions, students: [] } satisfies BoardingCounselingSnapshot;
}

export async function listSupabaseBoardingCounselingStudents(actor: BoardingCounselingActor) {
  const role = actorRole(actor);
  const tenantId = requiredUuid(actor.tenantId, "Tenant");
  const actorId = requiredUuid(actor.uid, "Akun");
  const studentRows = await supabaseRequest("/rest/v1/rpc/list_boarding_counseling_students", {
    p_tenant_id: tenantId,
    p_actor_user_id: actorId,
    p_expected_role: role,
  });
  if (!Array.isArray(studentRows)) throw new SupabaseOnboardingError(503, "Daftar santri konseling belum dapat dimuat.");
  const students = (studentRows as JsonObject[]).map((row: JsonObject): BoardingCounselingStudent => ({
    id: String(row.student_id || ""),
    name: String(row.student_name || ""),
  })).filter((student) => UUID_PATTERN.test(student.id) && student.name.trim());
  return students;
}

export async function createSupabaseBoardingCounseling(actor: BoardingCounselingActor, value: unknown) {
  const role = actorRole(actor);
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new SupabaseOnboardingError(400, "Data sesi tidak valid.");
  const input = value as JsonObject;
  const tenantId = requiredUuid(actor.tenantId, "Tenant");
  const actorId = requiredUuid(actor.uid, "Akun");
  const studentId = requiredUuid(input.studentId, "Santri");
  const clientRequestId = requiredUuid(input.clientRequestId, "ID permintaan");
  const sessionOn = requiredDate(input.sessionOn, "Tanggal sesi");
  const followUpOn = input.followUpOn == null || input.followUpOn === ""
    ? null
    : requiredDate(input.followUpOn, "Tanggal tindak lanjut");
  const topicCode = String(input.topicCode || "").trim();
  const caseVisibility = String(input.caseVisibility || "").trim();
  const rawCounselorIds = input.counselorUserIds === undefined ? [] : input.counselorUserIds;
  if (!Array.isArray(rawCounselorIds) || rawCounselorIds.length > 20) {
    throw new SupabaseOnboardingError(400, "Daftar konselor kasus tidak valid.");
  }
  const counselorUserIds = rawCounselorIds.map((item) => requiredUuid(item, "Akun konselor")).sort();
  if (new Set(counselorUserIds).size !== counselorUserIds.length) {
    throw new SupabaseOnboardingError(400, "Konselor yang sama tidak boleh dipilih dua kali.");
  }
  const note = typeof input.note === "string" ? input.note.trim() : "";
  if (!TOPIC_CODES.has(topicCode) || !["restricted", "assigned_counselors"].includes(caseVisibility)
    || (role !== "ustadz" && caseVisibility !== "restricted")
    || (caseVisibility === "restricted" && counselorUserIds.length > 0)
    || (caseVisibility === "assigned_counselors" && (role !== "ustadz" || counselorUserIds.length === 0))
    || !note || Buffer.byteLength(note, "utf8") > 5000
    || (followUpOn && followUpOn < sessionOn)) {
    throw new SupabaseOnboardingError(400, "Topik, catatan, atau tanggal tindak lanjut belum valid.");
  }
  const fingerprint = payloadFingerprint({
    tenantId, actorId, studentId, sessionOn, topicCode, note, followUpOn,
    caseVisibility, counselorUserIds,
  });
  const noteCiphertext = encryptBoardingCounselingNote(note);
  const result = await supabaseRequest("/rest/v1/rpc/create_boarding_counseling_session_with_selected_counselors", {
    p_tenant_id: tenantId,
    p_student_id: studentId,
    p_session_on: sessionOn,
    p_topic_code: topicCode,
    p_note_ciphertext: noteCiphertext,
    p_follow_up_on: followUpOn,
    p_payload_fingerprint: fingerprint,
    p_actor_user_id: actorId,
    p_expected_role: role,
    p_client_request_id: clientRequestId,
    p_case_visibility: caseVisibility,
    p_assigned_counselor_ids: counselorUserIds,
  });
  if (!result || result.success !== true) throw new SupabaseOnboardingError(503, "Catatan sesi konseling belum tersimpan.");
  return { sessionId: String(result.sessionId || ""), alreadyApplied: Boolean(result.alreadyApplied) };
}

export async function listSupabaseBoardingCounselorCandidates(
  actor: BoardingCounselingActor,
  studentIdValue: unknown,
  sessionIdValue?: unknown,
) {
  const role = actorRole(actor);
  const tenantId = requiredUuid(actor.tenantId, "Tenant");
  const actorId = requiredUuid(actor.uid, "Akun");
  const studentId = requiredUuid(studentIdValue, "Santri");
  const sessionId = sessionIdValue == null || sessionIdValue === "" ? null : requiredUuid(sessionIdValue, "Kasus");
  const rows = await supabaseRequest("/rest/v1/rpc/list_boarding_counseling_counselor_candidates", {
    p_tenant_id: tenantId,
    p_student_id: studentId,
    p_actor_user_id: actorId,
    p_expected_role: role,
    p_session_id: sessionId,
  });
  if (!Array.isArray(rows)) throw new SupabaseOnboardingError(503, "Pilihan konselor belum dapat dimuat.");
  return (rows as JsonObject[]).map((row) => ({
    userId: String(row.counselor_user_id || ""),
    name: String(row.counselor_name || "").trim(),
  })).filter((counselor) => UUID_PATTERN.test(counselor.userId) && counselor.name);
}

export async function setSupabaseBoardingCaseCounselors(
  actor: BoardingCounselingActor,
  sessionIdValue: unknown,
  counselorIdsValue: unknown,
  clientRequestIdValue: unknown,
) {
  const role = actorRole(actor);
  const tenantId = requiredUuid(actor.tenantId, "Tenant");
  const actorId = requiredUuid(actor.uid, "Akun");
  const sessionId = requiredUuid(sessionIdValue, "Kasus");
  const clientRequestId = requiredUuid(clientRequestIdValue, "ID permintaan");
  if (!Array.isArray(counselorIdsValue) || counselorIdsValue.length > 20) {
    throw new SupabaseOnboardingError(400, "Daftar konselor kasus tidak valid.");
  }
  const counselorUserIds = counselorIdsValue.map((item) => requiredUuid(item, "Akun konselor")).sort();
  if (new Set(counselorUserIds).size !== counselorUserIds.length) {
    throw new SupabaseOnboardingError(400, "Konselor yang sama tidak boleh dipilih dua kali.");
  }
  const result = await supabaseRequest("/rest/v1/rpc/set_boarding_counseling_case_counselors", {
    p_tenant_id: tenantId,
    p_session_id: sessionId,
    p_actor_user_id: actorId,
    p_expected_role: role,
    p_counselor_user_ids: counselorUserIds,
    p_client_request_id: clientRequestId,
  });
  if (!result || result.success !== true) throw new SupabaseOnboardingError(503, "Penugasan konselor belum tersimpan.");
  return { alreadyApplied: Boolean(result.alreadyApplied) };
}
