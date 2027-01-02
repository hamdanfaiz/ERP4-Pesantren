import { createCipheriv, createDecipheriv, createHash, createHmac, hkdfSync, randomBytes, randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { COUNSELING_CONSENT_TEXT_VERSION } from "../lib/boardingCounselingConsent";
import { composeCounselingServiceNote, isCounselingServiceKind, type CounselingServiceKind } from "../lib/boardingCounselingServiceKind";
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
  serviceKind: CounselingServiceKind;
  note: string;
  caseVisibility: "restricted" | "assigned_counselors";
  assignedCounselors: Array<{ userId: string; name: string }>;
  printEnabled: boolean;
  exportEnabled: boolean;
  attachmentsEnabled: boolean;
  studentSummary: string | null;
  guardianSummary: string | null;
  summaryPublishedAt: string | null;
  followUpOn: string | null;
  createdAt: string;
};
export type BoardingCounselingSharedSummary = {
  sessionId: string;
  studentName: string;
  counselorName: string;
  sessionOn: string;
  topicCode: string;
  summary: string;
  publishedAt: string;
};
export type BoardingCounselingCorrection = {
  id: string;
  actorUserId: string;
  actorName: string;
  reason: string;
  correctedNote: string;
  createdAt: string;
};
export type BoardingCounselingAccessReview = {
  reviewMonth: string;
  reviewerUserId: string;
  reviewerName: string;
  eventCounts: Record<string, number>;
  reviewedAt: string;
};
export type BoardingCounselingAccessEvent = {
  id: string;
  eventType: string;
  actorName: string;
  createdAt: string;
};
export type BoardingCounselingMediationBap = {
  id: string;
  recordedByName: string;
  sessionOn: string;
  outcomeCode: "agreement" | "follow_up" | "referred" | "unresolved";
  followUpOn: string | null;
  note: string;
  createdAt: string;
  participants: Array<{ sessionId: string; studentId: string; studentName: string }>;
};
export type BoardingCounselingStudent = { id: string; name: string };
export type BoardingCounselingCounselor = { userId: string; name: string };
export type BoardingCounselingSnapshot = {
  sessions: BoardingCounselingSession[];
  students: BoardingCounselingStudent[];
};

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const TOPIC_CODES = new Set(["academic", "adaptation", "social", "behavior", "family", "wellbeing", "other"]);
const ROLE_TO_DATABASE: Record<string, string> = {
  Admin: "admin", SuperAdmin: "super_admin", Ustadz: "ustadz", Santri: "santri", Walisantri: "wali_santri",
};
export type BoardingCounselingConsentRequest = {
  id: string;
  studentId: string;
  studentName: string;
  requesterUserId: string;
  requesterName: string;
  guardianUserId: string;
  guardianName: string;
  sessionOn: string;
  scheduledAt: string;
  topicCode: string;
  serviceKind: CounselingServiceKind;
  followUpOn: string | null;
  caseVisibility: "restricted" | "assigned_counselors";
  assignedCounselorUserIds: string[];
  assignedCounselorNames: string[];
  clientRequestId: string;
  consentTextVersion: string;
  studentDecision: "pending" | "approved" | "declined" | "withdrawn";
  guardianDecision: "pending" | "approved" | "declined" | "withdrawn";
  status: "pending" | "approved" | "declined" | "consumed";
  createdAt: string;
  consumedSessionId: string | null;
};
export type BoardingCounselingGuardian = { userId: string; name: string };
const COUNSELING_ATTACHMENT_BUCKET = "erp4-private-counseling-attachments";
const COUNSELING_ATTACHMENT_MAX_BYTES = 10 * 1024 * 1024;
const COUNSELING_ATTACHMENT_TYPES = new Set(["application/pdf", "image/png", "image/jpeg"]);
const COUNSELING_ATTACHMENT_MAGIC = Buffer.from([0x45, 0x52, 0x50, 0x34, 0x01]);
let counselingStorageClient: SupabaseClient | undefined;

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
  return encryptCounselingPayload(note.trim());
}

export function encryptBoardingCounselingSummary(summary: string) {
  const normalized = typeof summary === "string" ? summary.trim() : "";
  if (!normalized || Buffer.byteLength(normalized, "utf8") > 2000) {
    throw new SupabaseOnboardingError(400, "Ringkasan wajib diisi dan tidak boleh melebihi 2.000 byte.");
  }
  return encryptCounselingPayload(normalized);
}

export function encryptBoardingCounselingPrivateValue(value: string) {
  const normalized = typeof value === "string" ? value.trim() : "";
  if (!normalized || Buffer.byteLength(normalized, "utf8") > 1000) {
    throw new SupabaseOnboardingError(400, "Nama rujukan eksternal wajib diisi dan tidak boleh melebihi 1.000 byte.");
  }
  return encryptCounselingPayload(normalized);
}

export function decryptBoardingCounselingPrivateValue(value: unknown) {
  return decryptBoardingCounselingNote(value);
}

function encryptCounselingPayload(payload: string) {
  if (typeof payload !== "string" || !payload.trim() || Buffer.byteLength(payload, "utf8") > 6000) {
    throw new SupabaseOnboardingError(400, "Isi koreksi wajib diisi dan tidak boleh melebihi batas yang diizinkan.");
  }
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", keyFromEnvironment("COUNSELING_ENCRYPTION_KEY"), iv);
  const ciphertext = Buffer.concat([cipher.update(payload, "utf8"), cipher.final()]);
  return `v1:${Buffer.concat([iv, cipher.getAuthTag(), ciphertext]).toString("hex")}`;
}

export function decryptBoardingCounselingNote(value: unknown) {
  const encoded = typeof value === "string" ? value : "";
  const match = /^v1:([0-9a-f]{58,12056})$/i.exec(encoded);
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

export function counselingAssessmentPayloadFingerprint(value: Record<string, unknown>) {
  return payloadFingerprint(value);
}

export function encryptBoardingCounselingAssessmentAnswers(value: Record<string, string>) {
  const payload = JSON.stringify(value);
  if (Buffer.byteLength(payload, "utf8") > 5000) {
    throw new SupabaseOnboardingError(400, "Jawaban asesmen melebihi batas yang diizinkan.");
  }
  return encryptCounselingPayload(payload);
}

export function decryptBoardingCounselingAssessmentAnswers(value: unknown) {
  let parsed: unknown;
  try { parsed = JSON.parse(decryptBoardingCounselingNote(value)); }
  catch (error) {
    if (error instanceof SupabaseOnboardingError) throw error;
    throw new SupabaseOnboardingError(503, "Jawaban asesmen tersimpan dalam format yang tidak valid.");
  }
  if (!parsed || Array.isArray(parsed) || typeof parsed !== "object"
    || Object.values(parsed).some((answer) => typeof answer !== "string")) {
    throw new SupabaseOnboardingError(503, "Jawaban asesmen tersimpan dalam format yang tidak valid.");
  }
  return parsed as Record<string, string>;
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

function requiredIsoInstant(value: unknown, label: string) {
  const normalized = typeof value === "string" ? value.trim() : "";
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(normalized)) {
    throw new SupabaseOnboardingError(400, `${label} tidak valid.`);
  }
  const instant = new Date(normalized);
  if (!Number.isFinite(instant.getTime()) || instant.toISOString() !== normalized) {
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

function storageClient() {
  if (!counselingStorageClient) {
    const { baseUrl, serviceKey } = serviceConfig();
    counselingStorageClient = createClient(baseUrl, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
  }
  return counselingStorageClient;
}

function attachmentKey() {
  const masterKey = keyFromEnvironment("COUNSELING_ENCRYPTION_KEY");
  return Buffer.from(hkdfSync("sha256", masterKey, Buffer.alloc(0), Buffer.from("erp4:counseling-attachment:v1", "utf8"), 32));
}

function attachmentAad(tenantId: string, sessionId: string, attachmentId: string, contentType: string) {
  return Buffer.from([tenantId, sessionId, attachmentId, contentType].join(":"), "utf8");
}

export function counselingAttachmentType(bytes: Buffer, contentTypeValue: unknown) {
  const contentType = typeof contentTypeValue === "string" ? contentTypeValue.split(";")[0].trim().toLowerCase() : "";
  if (!COUNSELING_ATTACHMENT_TYPES.has(contentType)) {
    throw new SupabaseOnboardingError(400, "Jenis lampiran konseling tidak didukung.");
  }
  const validPdf = contentType === "application/pdf"
    && bytes.subarray(0, 5).toString("ascii") === "%PDF-"
    && bytes.subarray(Math.max(0, bytes.length - 1024)).toString("latin1").includes("%%EOF");
  const validPng = contentType === "image/png" && bytes.length >= 24
    && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
    && bytes.toString("ascii", 12, 16) === "IHDR";
  const validJpeg = contentType === "image/jpeg" && bytes.length >= 4
    && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[bytes.length - 2] === 0xff && bytes[bytes.length - 1] === 0xd9;
  if (!(validPdf || validPng || validJpeg)) {
    throw new SupabaseOnboardingError(400, "Isi lampiran tidak sesuai dengan jenis berkas yang dipilih.");
  }
  return contentType;
}

export function encryptCounselingAttachment(
  bytes: Buffer, tenantId: string, sessionId: string, attachmentId: string, contentType: string, fingerprint: string,
) {
  // The reservation UUID is unique and immutable for the upload request. A
  // keyed deterministic nonce makes a retry byte-identical without exposing
  // plaintext or reusing a nonce for different content.
  const aad = attachmentAad(tenantId, sessionId, attachmentId, contentType);
  const iv = createHmac("sha256", attachmentKey()).update(Buffer.concat([
    Buffer.from("erp4:counseling-attachment:nonce:v1:", "utf8"), aad, Buffer.from(":" + fingerprint, "utf8"),
  ])).digest().subarray(0, 12);
  const cipher = createCipheriv("aes-256-gcm", attachmentKey(), iv);
  cipher.setAAD(aad);
  const ciphertext = Buffer.concat([cipher.update(bytes), cipher.final()]);
  const packed = Buffer.concat([COUNSELING_ATTACHMENT_MAGIC, iv, cipher.getAuthTag(), ciphertext]);
  return { bytes: packed, sha256: createHash("sha256").update(packed).digest("hex") };
}

export function counselingAttachmentFingerprint(bytes: Buffer) {
  return createHmac("sha256", keyFromEnvironment("COUNSELING_FINGERPRINT_KEY"))
    .update(bytes).digest("hex");
}

export function decryptCounselingAttachment(
  bytes: Buffer, tenantId: string, sessionId: string, attachmentId: string, contentType: string,
) {
  if (bytes.length < 34 || !bytes.subarray(0, COUNSELING_ATTACHMENT_MAGIC.length).equals(COUNSELING_ATTACHMENT_MAGIC)) {
    throw new SupabaseOnboardingError(503, "Lampiran tersimpan dalam format yang tidak valid.");
  }
  try {
    const ivStart = COUNSELING_ATTACHMENT_MAGIC.length;
    const tagStart = ivStart + 12;
    const dataStart = tagStart + 16;
    const decipher = createDecipheriv("aes-256-gcm", attachmentKey(), bytes.subarray(ivStart, tagStart));
    decipher.setAAD(attachmentAad(tenantId, sessionId, attachmentId, contentType));
    decipher.setAuthTag(bytes.subarray(tagStart, dataStart));
    return Buffer.concat([decipher.update(bytes.subarray(dataStart)), decipher.final()]);
  } catch {
    throw new SupabaseOnboardingError(503, "Kunci perlindungan lampiran tidak cocok dengan berkas tersimpan.");
  }
}

function attachmentCipherHash(bytes: Buffer) {
  return createHash("sha256").update(bytes).digest("hex");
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
  const [rows, counselorRows, outputPolicyRows, attachmentPolicyRows, summaryRows, serviceKindRows] = await Promise.all([
    supabaseRequest("/rest/v1/rpc/list_boarding_counseling_sessions_with_scope", rpcActor),
    supabaseRequest("/rest/v1/rpc/list_boarding_counseling_case_counselors", rpcActor),
    supabaseRequest("/rest/v1/rpc/list_boarding_counseling_case_output_policy", rpcActor),
    supabaseRequest("/rest/v1/rpc/list_boarding_counseling_case_attachment_policy", rpcActor),
    supabaseRequest("/rest/v1/rpc/list_boarding_counseling_case_summaries", rpcActor),
    supabaseRequest("/rest/v1/rpc/list_boarding_counseling_session_service_kinds", rpcActor),
  ]);
  if (!Array.isArray(rows)) throw new SupabaseOnboardingError(503, "Daftar catatan sesi belum dapat dimuat.");
  if (!Array.isArray(counselorRows)) throw new SupabaseOnboardingError(503, "Daftar konselor kasus belum dapat dimuat.");
  if (!Array.isArray(outputPolicyRows)) throw new SupabaseOnboardingError(503, "Pilihan keluaran kasus belum dapat dimuat.");
  if (!Array.isArray(attachmentPolicyRows)) throw new SupabaseOnboardingError(503, "Pilihan lampiran kasus belum dapat dimuat.");
  if (!Array.isArray(summaryRows)) throw new SupabaseOnboardingError(503, "Ringkasan terpilih belum dapat dimuat.");
  if (!Array.isArray(serviceKindRows)) throw new SupabaseOnboardingError(503, "Jenis layanan konseling belum dapat dimuat.");
  const serviceKindBySession = new Map<string, CounselingServiceKind>();
  for (const row of serviceKindRows as JsonObject[]) {
    const sessionId = String(row.session_id || "");
    if (UUID_PATTERN.test(sessionId) && isCounselingServiceKind(row.service_kind)) {
      serviceKindBySession.set(sessionId, row.service_kind);
    }
  }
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
  const outputPolicyBySession = new Map<string, { printEnabled: boolean; exportEnabled: boolean }>();
  for (const row of outputPolicyRows as JsonObject[]) {
    const sessionId = String(row.session_id || "");
    if (!UUID_PATTERN.test(sessionId)) continue;
    outputPolicyBySession.set(sessionId, {
      printEnabled: row.print_enabled === true,
      exportEnabled: row.export_enabled === true,
    });
  }
  const attachmentPolicyBySession = new Map<string, boolean>();
  for (const row of attachmentPolicyRows as JsonObject[]) {
    const sessionId = String(row.session_id || "");
    if (UUID_PATTERN.test(sessionId)) attachmentPolicyBySession.set(sessionId, row.attachments_enabled === true);
  }
  const summaryBySession = new Map<string, { studentSummary: string | null; guardianSummary: string | null; publishedAt: string | null }>();
  for (const row of summaryRows as JsonObject[]) {
    const sessionId = String(row.session_id || "");
    if (!UUID_PATTERN.test(sessionId)) continue;
    summaryBySession.set(sessionId, {
      studentSummary: row.student_summary_ciphertext ? decryptBoardingCounselingNote(row.student_summary_ciphertext) : null,
      guardianSummary: row.guardian_summary_ciphertext ? decryptBoardingCounselingNote(row.guardian_summary_ciphertext) : null,
      publishedAt: row.published_at ? String(row.published_at) : null,
    });
  }
  const sessions = (rows as JsonObject[]).map((row: JsonObject): BoardingCounselingSession => ({
    id: String(row.session_id || ""),
    studentId: String(row.student_id || ""),
    studentName: String(row.student_name || "Santri diarsipkan"),
    counselorUserId: String(row.counselor_user_id || ""),
    counselorName: String(row.counselor_name || "Petugas"),
    sessionOn: String(row.session_on || ""),
    topicCode: String(row.topic_code || "other"),
    serviceKind: serviceKindBySession.get(String(row.session_id || "")) || "individual",
    note: decryptBoardingCounselingNote(row.note_ciphertext),
    caseVisibility: row.case_visibility === "assigned_counselors" ? "assigned_counselors" : "restricted",
    assignedCounselors: counselorsBySession.get(String(row.session_id || "")) || [],
    printEnabled: outputPolicyBySession.get(String(row.session_id || ""))?.printEnabled === true,
    exportEnabled: outputPolicyBySession.get(String(row.session_id || ""))?.exportEnabled === true,
    attachmentsEnabled: attachmentPolicyBySession.get(String(row.session_id || "")) === true,
    studentSummary: summaryBySession.get(String(row.session_id || ""))?.studentSummary || null,
    guardianSummary: summaryBySession.get(String(row.session_id || ""))?.guardianSummary || null,
    summaryPublishedAt: summaryBySession.get(String(row.session_id || ""))?.publishedAt || null,
    followUpOn: row.follow_up_on ? String(row.follow_up_on) : null,
    createdAt: String(row.created_at || ""),
  }));
  return { sessions, students: [] } satisfies BoardingCounselingSnapshot;
}

export async function listSupabaseBoardingCounselingSharedSummaries(actor: BoardingCounselingActor) {
  const role = actorRole(actor);
  const tenantId = requiredUuid(actor.tenantId, "Tenant");
  const actorId = requiredUuid(actor.uid, "Akun");
  if (role !== "santri" && role !== "wali_santri") {
    throw new SupabaseOnboardingError(403, "Ringkasan konseling hanya tersedia di portal Santri atau Wali.");
  }
  const rows = await supabaseRequest("/rest/v1/rpc/list_boarding_counseling_shared_summaries", {
    p_tenant_id: tenantId, p_actor_user_id: actorId, p_expected_role: role,
  });
  if (!Array.isArray(rows)) throw new SupabaseOnboardingError(503, "Ringkasan konseling belum dapat dimuat.");
  return (rows as JsonObject[]).map((row): BoardingCounselingSharedSummary => ({
    sessionId: String(row.session_id || ""),
    studentName: String(row.student_name || "Santri"),
    counselorName: String(row.counselor_name || "Konselor"),
    sessionOn: String(row.session_on || ""),
    topicCode: String(row.topic_code || "other"),
    summary: decryptBoardingCounselingNote(row.summary_ciphertext),
    publishedAt: String(row.published_at || ""),
  }));
}

export async function setSupabaseBoardingCounselingSharedSummary(
  actor: BoardingCounselingActor,
  sessionIdValue: unknown,
  value: unknown,
) {
  const role = actorRole(actor);
  const tenantId = requiredUuid(actor.tenantId, "Tenant");
  const actorId = requiredUuid(actor.uid, "Akun");
  const sessionId = requiredUuid(sessionIdValue, "Kasus");
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new SupabaseOnboardingError(400, "Isi ringkasan tidak valid.");
  }
  const input = value as JsonObject;
  const clientRequestId = requiredUuid(input.clientRequestId, "ID permintaan");
  const revoke = input.revoke === true;
  const studentSummary = typeof input.studentSummary === "string" ? input.studentSummary.trim() : "";
  const guardianSummary = typeof input.guardianSummary === "string" ? input.guardianSummary.trim() : "";
  if (role !== "ustadz" || (input.revoke !== undefined && typeof input.revoke !== "boolean")
    || (!revoke && (!studentSummary && !guardianSummary))
    || (revoke && (studentSummary || guardianSummary))
    || Buffer.byteLength(studentSummary, "utf8") > 2000 || Buffer.byteLength(guardianSummary, "utf8") > 2000) {
    throw new SupabaseOnboardingError(400, "Pilih ringkasan untuk penerima dan isi maksimal 2.000 byte, atau cabut publikasi.");
  }
  const studentSummaryCiphertext = studentSummary ? encryptBoardingCounselingSummary(studentSummary) : null;
  const guardianSummaryCiphertext = guardianSummary ? encryptBoardingCounselingSummary(guardianSummary) : null;
  const fingerprint = payloadFingerprint({
    tenantId, actorId, sessionId, revoke, studentSummary, guardianSummary,
  });
  const result = await supabaseRequest("/rest/v1/rpc/set_boarding_counseling_case_summary", {
    p_tenant_id: tenantId,
    p_session_id: sessionId,
    p_actor_user_id: actorId,
    p_expected_role: role,
    p_student_summary_ciphertext: studentSummaryCiphertext,
    p_guardian_summary_ciphertext: guardianSummaryCiphertext,
    p_payload_fingerprint: fingerprint,
    p_revoke: revoke,
    p_client_request_id: clientRequestId,
  });
  if (!result || result.success !== true) throw new SupabaseOnboardingError(503, "Ringkasan konseling belum tersimpan.");
  return { alreadyApplied: Boolean(result.alreadyApplied) };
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

export async function listSupabaseBoardingCounselingGuardians(actor: BoardingCounselingActor, studentIdValue: unknown) {
  const role = actorRole(actor);
  const tenantId = requiredUuid(actor.tenantId, "Tenant");
  const actorId = requiredUuid(actor.uid, "Akun");
  const studentId = requiredUuid(studentIdValue, "Santri");
  const rows = await supabaseRequest("/rest/v1/rpc/list_boarding_counseling_guardian_candidates", {
    p_tenant_id: tenantId, p_student_id: studentId, p_actor_user_id: actorId, p_expected_role: role,
  });
  if (!Array.isArray(rows)) throw new SupabaseOnboardingError(503, "Daftar Wali untuk persetujuan belum dapat dimuat.");
  return (rows as JsonObject[]).map((row) => ({
    userId: String(row.guardian_user_id || ""),
    name: String(row.guardian_name || "").trim(),
  })).filter((guardian): guardian is BoardingCounselingGuardian => UUID_PATTERN.test(guardian.userId) && Boolean(guardian.name));
}

export async function createSupabaseBoardingCounselingConsentRequest(actor: BoardingCounselingActor, value: unknown) {
  const role = actorRole(actor);
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new SupabaseOnboardingError(400, "Permintaan persetujuan tidak valid.");
  const input = value as JsonObject;
  const tenantId = requiredUuid(actor.tenantId, "Tenant");
  const actorId = requiredUuid(actor.uid, "Akun");
  const studentId = requiredUuid(input.studentId, "Santri");
  const guardianUserId = requiredUuid(input.guardianUserId, "Wali");
  const clientRequestId = requiredUuid(input.clientRequestId, "ID permintaan");
  const sessionOn = requiredDate(input.sessionOn, "Tanggal sesi");
  const scheduledAt = requiredIsoInstant(input.scheduledAt, "Waktu mulai sesi");
  const followUpOn = input.followUpOn == null || input.followUpOn === "" ? null : requiredDate(input.followUpOn, "Tanggal tindak lanjut");
  const topicCode = String(input.topicCode || "").trim();
  const serviceKind = input.serviceKind;
  const caseVisibility = String(input.caseVisibility || "").trim();
  const rawCounselorIds = input.counselorUserIds === undefined ? [] : input.counselorUserIds;
  if (!Array.isArray(rawCounselorIds) || rawCounselorIds.length > 20) throw new SupabaseOnboardingError(400, "Daftar konselor tidak valid.");
  const counselorUserIds = rawCounselorIds.map((item) => requiredUuid(item, "Akun konselor")).sort();
  if (!TOPIC_CODES.has(topicCode) || !isCounselingServiceKind(serviceKind) || !["restricted", "assigned_counselors"].includes(caseVisibility)
    || (role !== "ustadz" && caseVisibility !== "restricted")
    || (caseVisibility === "restricted" && counselorUserIds.length > 0)
    || (caseVisibility === "assigned_counselors" && (role !== "ustadz" || counselorUserIds.length === 0))
    || new Set(counselorUserIds).size !== counselorUserIds.length
    || (followUpOn && followUpOn < sessionOn)) {
    throw new SupabaseOnboardingError(400, "Jadwal, topik, Wali, atau cakupan akses belum valid.");
  }
  const result = await supabaseRequest("/rest/v1/rpc/create_boarding_counseling_typed_consent_request", {
    p_tenant_id: tenantId,
    p_student_id: studentId,
    p_guardian_user_id: guardianUserId,
    p_session_on: sessionOn,
    p_scheduled_at: scheduledAt,
    p_topic_code: topicCode,
    p_follow_up_on: followUpOn,
    p_actor_user_id: actorId,
    p_expected_role: role,
    p_session_client_request_id: clientRequestId,
    p_case_visibility: caseVisibility,
    p_assigned_counselor_user_ids: counselorUserIds,
    p_consent_text_version: COUNSELING_CONSENT_TEXT_VERSION,
    p_service_kind: serviceKind,
  });
  if (!result || result.success !== true) throw new SupabaseOnboardingError(503, "Permintaan persetujuan belum tersimpan.");
  return {
    requestId: String(result.requestId || ""),
    alreadyApplied: result.alreadyApplied === true,
    status: String(result.status || "pending"),
  };
}

export async function listSupabaseBoardingCounselingConsentRequests(actor: BoardingCounselingActor) {
  const role = actorRole(actor);
  const tenantId = requiredUuid(actor.tenantId, "Tenant");
  const actorId = requiredUuid(actor.uid, "Akun");
  const rpcActor = {
    p_tenant_id: tenantId, p_actor_user_id: actorId, p_expected_role: role,
  };
  const [rows, serviceKindRows] = await Promise.all([
    supabaseRequest("/rest/v1/rpc/list_boarding_counseling_consent_requests", rpcActor),
    supabaseRequest("/rest/v1/rpc/list_boarding_counseling_request_service_kinds", rpcActor),
  ]);
  if (!Array.isArray(rows)) throw new SupabaseOnboardingError(503, "Permintaan persetujuan belum dapat dimuat.");
  if (!Array.isArray(serviceKindRows)) throw new SupabaseOnboardingError(503, "Jenis layanan pada permintaan belum dapat dimuat.");
  const serviceKindByRequest = new Map<string, CounselingServiceKind>();
  for (const row of serviceKindRows as JsonObject[]) {
    const requestId = String(row.request_id || "");
    if (UUID_PATTERN.test(requestId) && isCounselingServiceKind(row.service_kind)) {
      serviceKindByRequest.set(requestId, row.service_kind);
    }
  }
  const requests = (rows as JsonObject[]).map((row): BoardingCounselingConsentRequest => ({
    id: String(row.request_id || ""),
    studentId: String(row.student_id || ""),
    studentName: String(row.student_name || ""),
    requesterUserId: String(row.requester_user_id || ""),
    requesterName: String(row.requester_name || ""),
    guardianUserId: String(row.selected_guardian_user_id || ""),
    guardianName: String(row.selected_guardian_name || ""),
    sessionOn: String(row.session_on || ""),
    scheduledAt: String(row.scheduled_at || ""),
    topicCode: String(row.topic_code || ""),
    serviceKind: serviceKindByRequest.get(String(row.request_id || "")) || "individual",
    followUpOn: row.follow_up_on ? String(row.follow_up_on) : null,
    caseVisibility: row.case_visibility === "assigned_counselors" ? "assigned_counselors" : "restricted",
    assignedCounselorUserIds: Array.isArray(row.assigned_counselor_user_ids)
      ? row.assigned_counselor_user_ids.map(String).filter((id) => UUID_PATTERN.test(id)) : [],
    assignedCounselorNames: Array.isArray(row.assigned_counselor_names)
      ? row.assigned_counselor_names.map((name) => String(name || "").trim()).filter(Boolean) : [],
    clientRequestId: String(row.session_client_request_id || ""),
    consentTextVersion: String(row.consent_text_version || ""),
    studentDecision: ["pending", "approved", "declined", "withdrawn"].includes(String(row.student_decision))
      ? row.student_decision as BoardingCounselingConsentRequest["studentDecision"] : "pending",
    guardianDecision: ["pending", "approved", "declined", "withdrawn"].includes(String(row.guardian_decision))
      ? row.guardian_decision as BoardingCounselingConsentRequest["guardianDecision"] : "pending",
    status: ["pending", "approved", "declined", "consumed"].includes(String(row.request_status))
      ? row.request_status as BoardingCounselingConsentRequest["status"] : "pending",
    createdAt: String(row.created_at || ""),
    consumedSessionId: row.consumed_session_id ? String(row.consumed_session_id) : null,
  })).filter((request) => UUID_PATTERN.test(request.id) && UUID_PATTERN.test(request.studentId));
  return requests;
}

export async function respondSupabaseBoardingCounselingConsentRequest(
  actor: BoardingCounselingActor, requestIdValue: unknown, value: unknown,
) {
  const role = actorRole(actor);
  if (role !== "santri" && role !== "wali_santri") throw new SupabaseOnboardingError(403, "Hanya Santri atau Wali yang dipilih dapat memberi keputusan.");
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new SupabaseOnboardingError(400, "Keputusan persetujuan tidak valid.");
  const input = value as JsonObject;
  const tenantId = requiredUuid(actor.tenantId, "Tenant");
  const actorId = requiredUuid(actor.uid, "Akun");
  const requestId = requiredUuid(requestIdValue, "Permintaan");
  const clientRequestId = requiredUuid(input.clientRequestId, "ID keputusan");
  const decision = String(input.decision || "").trim();
  const consentTextVersion = String(input.consentTextVersion || "").trim();
  if (!["approved", "declined", "withdrawn"].includes(decision) || !/^[a-zA-Z0-9._-]{1,40}$/.test(consentTextVersion)) {
    throw new SupabaseOnboardingError(400, "Keputusan persetujuan belum valid.");
  }
  const result = await supabaseRequest("/rest/v1/rpc/respond_boarding_counseling_consent_request", {
    p_tenant_id: tenantId, p_request_id: requestId, p_actor_user_id: actorId,
    p_expected_role: role, p_decision: decision, p_consent_text_version: consentTextVersion,
    p_client_request_id: clientRequestId,
  });
  if (!result || result.success !== true) throw new SupabaseOnboardingError(503, "Keputusan persetujuan belum tersimpan.");
  return { alreadyApplied: result.alreadyApplied === true, status: String(result.status || "pending") };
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
  const serviceKind = input.serviceKind;
  const caseVisibility = String(input.caseVisibility || "").trim();
  const rawCounselorIds = input.counselorUserIds === undefined ? [] : input.counselorUserIds;
  if (!Array.isArray(rawCounselorIds) || rawCounselorIds.length > 20) {
    throw new SupabaseOnboardingError(400, "Daftar konselor kasus tidak valid.");
  }
  const counselorUserIds = rawCounselorIds.map((item) => requiredUuid(item, "Akun konselor")).sort();
  if (new Set(counselorUserIds).size !== counselorUserIds.length) {
    throw new SupabaseOnboardingError(400, "Konselor yang sama tidak boleh dipilih dua kali.");
  }
  const note = isCounselingServiceKind(serviceKind)
    ? composeCounselingServiceNote(serviceKind, input.serviceDetails, input.note) : null;
  if (!TOPIC_CODES.has(topicCode) || !isCounselingServiceKind(serviceKind) || !["restricted", "assigned_counselors"].includes(caseVisibility)
    || (role !== "ustadz" && caseVisibility !== "restricted")
    || (caseVisibility === "restricted" && counselorUserIds.length > 0)
    || (caseVisibility === "assigned_counselors" && (role !== "ustadz" || counselorUserIds.length === 0))
    || !note || Buffer.byteLength(note, "utf8") > 5000
    || (followUpOn && followUpOn < sessionOn)) {
    throw new SupabaseOnboardingError(400, "Topik, catatan, atau tanggal tindak lanjut belum valid.");
  }
  const fingerprint = payloadFingerprint({
    tenantId, actorId, studentId, sessionOn, topicCode, serviceKind, note, followUpOn,
    caseVisibility, counselorUserIds,
  });
  const noteCiphertext = encryptBoardingCounselingNote(note);
  const result = await supabaseRequest("/rest/v1/rpc/create_boarding_counseling_typed_session", {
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
    p_service_kind: serviceKind,
  });
  if (!result || result.success !== true) throw new SupabaseOnboardingError(503, "Catatan sesi konseling belum tersimpan.");
  return { sessionId: String(result.sessionId || ""), alreadyApplied: Boolean(result.alreadyApplied) };
}

export async function listSupabaseBoardingCounselingMediationBaps(actor: BoardingCounselingActor) {
  const role = actorRole(actor);
  const tenantId = requiredUuid(actor.tenantId, "Tenant");
  const actorId = requiredUuid(actor.uid, "Akun");
  if (!["admin", "super_admin", "ustadz"].includes(role)) {
    throw new SupabaseOnboardingError(403, "Role ini tidak dapat membaca berita acara mediasi.");
  }
  const rows = await supabaseRequest("/rest/v1/rpc/list_boarding_counseling_mediation_baps", {
    p_tenant_id: tenantId, p_actor_user_id: actorId, p_expected_role: role,
  });
  if (!Array.isArray(rows)) throw new SupabaseOnboardingError(503, "Berita acara mediasi belum dapat dimuat.");
  return (rows as JsonObject[]).map((row): BoardingCounselingMediationBap => {
    const participants = Array.isArray(row.participants) ? row.participants.map((item) => {
      const participant = item && typeof item === "object" && !Array.isArray(item) ? item as JsonObject : {};
      return {
        sessionId: String(participant.sessionId || ""),
        studentId: String(participant.studentId || ""),
        studentName: String(participant.studentName || "").trim(),
      };
    }) : [];
    const outcomeCode = String(row.outcome_code || "");
    if (!UUID_PATTERN.test(String(row.mediation_bap_id || ""))
      || !["agreement", "follow_up", "referred", "unresolved"].includes(outcomeCode)
      || participants.length < 2 || participants.length > 12
      || participants.some((participant) => !UUID_PATTERN.test(participant.sessionId)
        || !UUID_PATTERN.test(participant.studentId) || !participant.studentName)) {
      throw new SupabaseOnboardingError(503, "Berita acara mediasi tersimpan dalam format yang tidak valid.");
    }
    return {
      id: String(row.mediation_bap_id),
      recordedByName: String(row.recorded_by_name || "Konselor").trim(),
      sessionOn: String(row.session_on || ""),
      outcomeCode: outcomeCode as BoardingCounselingMediationBap["outcomeCode"],
      followUpOn: row.follow_up_on ? String(row.follow_up_on) : null,
      note: decryptBoardingCounselingNote(row.note_ciphertext),
      createdAt: String(row.created_at || ""),
      participants,
    };
  });
}

export async function createSupabaseBoardingCounselingMediationBap(actor: BoardingCounselingActor, value: unknown) {
  const role = actorRole(actor);
  const tenantId = requiredUuid(actor.tenantId, "Tenant");
  const actorId = requiredUuid(actor.uid, "Akun");
  if (!["admin", "super_admin", "ustadz"].includes(role) || !value || typeof value !== "object" || Array.isArray(value)) {
    throw new SupabaseOnboardingError(400, "Data berita acara mediasi tidak valid.");
  }
  const input = value as JsonObject;
  const clientRequestId = requiredUuid(input.clientRequestId, "ID permintaan");
  if (!Array.isArray(input.sessionIds) || input.sessionIds.length < 2 || input.sessionIds.length > 12) {
    throw new SupabaseOnboardingError(400, "Pilih dua sampai dua belas sesi mediasi.");
  }
  const sessionIds = input.sessionIds.map((item) => requiredUuid(item, "Sesi mediasi")).sort();
  if (new Set(sessionIds).size !== sessionIds.length) {
    throw new SupabaseOnboardingError(400, "Sesi mediasi yang sama tidak boleh dipilih dua kali.");
  }
  const sessionOn = requiredDate(input.sessionOn, "Tanggal berita acara");
  const followUpOn = input.followUpOn == null || input.followUpOn === "" ? null : requiredDate(input.followUpOn, "Tanggal tindak lanjut");
  const outcomeCode = String(input.outcomeCode || "").trim();
  const note = typeof input.note === "string" ? input.note.trim() : "";
  if (!["agreement", "follow_up", "referred", "unresolved"].includes(outcomeCode)
    || !note || Buffer.byteLength(note, "utf8") > 5000 || (followUpOn && followUpOn < sessionOn)) {
    throw new SupabaseOnboardingError(400, "Hasil, catatan, atau tanggal tindak lanjut berita acara belum valid.");
  }
  const fingerprint = payloadFingerprint({ tenantId, actorId, sessionIds, sessionOn, outcomeCode, followUpOn, note });
  const result = await supabaseRequest("/rest/v1/rpc/create_boarding_counseling_mediation_bap", {
    p_tenant_id: tenantId,
    p_actor_user_id: actorId,
    p_expected_role: role,
    p_session_ids: sessionIds,
    p_session_on: sessionOn,
    p_outcome_code: outcomeCode,
    p_follow_up_on: followUpOn,
    p_note_ciphertext: encryptBoardingCounselingNote(note),
    p_payload_fingerprint: fingerprint,
    p_client_request_id: clientRequestId,
  });
  if (!result || result.success !== true || !UUID_PATTERN.test(String(result.mediationBapId || ""))) {
    throw new SupabaseOnboardingError(503, "Berita acara mediasi belum dapat disimpan.");
  }
  return { mediationBapId: String(result.mediationBapId), alreadyApplied: result.alreadyApplied === true };
}

function decryptCounselingCorrection(value: unknown) {
  let decoded: unknown;
  try { decoded = JSON.parse(decryptBoardingCounselingNote(value)); }
  catch (cause) {
    if (cause instanceof SupabaseOnboardingError) throw cause;
    throw new SupabaseOnboardingError(503, "Isi koreksi konseling tersimpan dalam format yang tidak valid.");
  }
  if (!decoded || typeof decoded !== "object" || Array.isArray(decoded)) {
    throw new SupabaseOnboardingError(503, "Isi koreksi konseling tersimpan dalam format yang tidak valid.");
  }
  const row = decoded as JsonObject;
  const reason = typeof row.reason === "string" ? row.reason : "";
  const correctedNote = typeof row.correctedNote === "string" ? row.correctedNote : "";
  if (!reason || !correctedNote) throw new SupabaseOnboardingError(503, "Isi koreksi konseling tidak lengkap.");
  return { reason, correctedNote };
}

export async function listSupabaseBoardingCounselingCorrections(
  actor: BoardingCounselingActor, sessionIdValue: unknown,
) {
  const role = actorRole(actor);
  const tenantId = requiredUuid(actor.tenantId, "Tenant");
  const actorId = requiredUuid(actor.uid, "Akun");
  const sessionId = requiredUuid(sessionIdValue, "Kasus");
  const rows = await supabaseRequest("/rest/v1/rpc/list_boarding_counseling_session_corrections", {
    p_tenant_id: tenantId, p_session_id: sessionId, p_actor_user_id: actorId, p_expected_role: role,
  });
  if (!Array.isArray(rows)) throw new SupabaseOnboardingError(503, "Riwayat koreksi belum dapat dimuat.");
  return (rows as JsonObject[]).map((row) => ({
    id: String(row.correction_id || ""),
    actorUserId: String(row.actor_user_id || ""),
    actorName: String(row.actor_name || "Petugas"),
    ...decryptCounselingCorrection(row.correction_ciphertext),
    createdAt: String(row.created_at || ""),
  } satisfies BoardingCounselingCorrection));
}

export async function appendSupabaseBoardingCounselingCorrection(
  actor: BoardingCounselingActor, sessionIdValue: unknown, value: unknown,
) {
  const role = actorRole(actor);
  const tenantId = requiredUuid(actor.tenantId, "Tenant");
  const actorId = requiredUuid(actor.uid, "Akun");
  const sessionId = requiredUuid(sessionIdValue, "Kasus");
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new SupabaseOnboardingError(400, "Data koreksi tidak valid.");
  }
  const input = value as JsonObject;
  const clientRequestId = requiredUuid(input.clientRequestId, "ID permintaan");
  const reason = typeof input.reason === "string" ? input.reason.trim() : "";
  const correctedNote = typeof input.correctedNote === "string" ? input.correctedNote.trim() : "";
  if (Buffer.byteLength(reason, "utf8") < 8 || Buffer.byteLength(reason, "utf8") > 500
    || !correctedNote || Buffer.byteLength(correctedNote, "utf8") > 5000) {
    throw new SupabaseOnboardingError(400, "Alasan koreksi harus 8–500 byte dan catatan koreksi maksimal 5.000 byte.");
  }
  const correction = { reason, correctedNote };
  const fingerprint = payloadFingerprint({ tenantId, sessionId, actorId, ...correction });
  const result = await supabaseRequest("/rest/v1/rpc/record_boarding_counseling_session_correction", {
    p_tenant_id: tenantId,
    p_session_id: sessionId,
    p_actor_user_id: actorId,
    p_expected_role: role,
    p_correction_ciphertext: encryptCounselingPayload(JSON.stringify(correction)),
    p_payload_fingerprint: fingerprint,
    p_client_request_id: clientRequestId,
  });
  if (!result || result.success !== true) throw new SupabaseOnboardingError(503, "Koreksi konseling belum tersimpan.");
  return { correctionId: String(result.correctionId || ""), alreadyApplied: Boolean(result.alreadyApplied) };
}

function mapAccessReview(row: JsonObject): BoardingCounselingAccessReview {
  const rawCounts = row.event_counts && typeof row.event_counts === "object" && !Array.isArray(row.event_counts)
    ? row.event_counts as JsonObject : {};
  const eventCounts: Record<string, number> = {};
  for (const [eventType, count] of Object.entries(rawCounts)) {
    const numeric = Number(count);
    if (/^[a-z][a-z0-9_]{1,80}$/.test(eventType) && Number.isSafeInteger(numeric) && numeric >= 0) {
      eventCounts[eventType] = numeric;
    }
  }
  return {
    reviewMonth: String(row.review_month || ""),
    reviewerUserId: String(row.reviewer_user_id || ""),
    reviewerName: String(row.reviewer_name || "Admin"),
    eventCounts,
    reviewedAt: String(row.reviewed_at || ""),
  };
}

export async function listSupabaseBoardingCounselingAccessReviews(actor: BoardingCounselingActor) {
  const role = actorRole(actor);
  const tenantId = requiredUuid(actor.tenantId, "Tenant");
  const actorId = requiredUuid(actor.uid, "Akun");
  const rows = await supabaseRequest("/rest/v1/rpc/list_boarding_counseling_monthly_access_reviews", {
    p_tenant_id: tenantId, p_actor_user_id: actorId, p_expected_role: role,
  });
  if (!Array.isArray(rows)) throw new SupabaseOnboardingError(503, "Riwayat tinjauan akses belum dapat dimuat.");
  return (rows as JsonObject[]).map(mapAccessReview);
}

export async function listSupabaseBoardingCounselingAccessEvents(
  actor: BoardingCounselingActor, monthValue: unknown, offsetValue: unknown = 0, limitValue: unknown = 100,
) {
  const role = actorRole(actor);
  const tenantId = requiredUuid(actor.tenantId, "Tenant");
  const actorId = requiredUuid(actor.uid, "Akun");
  const reviewMonth = requiredDate(monthValue, "Bulan tinjauan");
  const offset = Number(offsetValue);
  const limit = Number(limitValue);
  if (reviewMonth.slice(-2) !== "01" || !Number.isSafeInteger(offset) || offset < 0
    || !Number.isSafeInteger(limit) || limit < 1 || limit > 200) {
    throw new SupabaseOnboardingError(400, "Rentang halaman aktivitas tinjauan tidak valid.");
  }
  const result = await supabaseRequest("/rest/v1/rpc/list_boarding_counseling_access_events", {
    p_tenant_id: tenantId, p_review_month: reviewMonth, p_actor_user_id: actorId,
    p_expected_role: role, p_offset: offset, p_limit: limit,
  });
  if (!result || typeof result !== "object" || Array.isArray(result)) {
    throw new SupabaseOnboardingError(503, "Aktivitas tinjauan akses belum dapat dimuat.");
  }
  const payload = result as JsonObject;
  const totalCount = Number(payload.totalCount);
  if (!Number.isSafeInteger(totalCount) || totalCount < 0 || !Array.isArray(payload.events)) {
    throw new SupabaseOnboardingError(503, "Ringkasan aktivitas tinjauan tidak valid.");
  }
  const events = (payload.events as JsonObject[]).map((row) => ({
    id: String(row.id || ""),
    eventType: String(row.eventType || ""),
    actorName: String(row.actorName || "Petugas nonaktif"),
    createdAt: String(row.createdAt || ""),
  } satisfies BoardingCounselingAccessEvent));
  return { totalCount, events };
}

export async function recordSupabaseBoardingCounselingAccessReview(actor: BoardingCounselingActor, monthValue: unknown) {
  const role = actorRole(actor);
  const tenantId = requiredUuid(actor.tenantId, "Tenant");
  const actorId = requiredUuid(actor.uid, "Akun");
  const reviewMonth = requiredDate(monthValue, "Bulan tinjauan");
  if (reviewMonth.slice(-2) !== "01") throw new SupabaseOnboardingError(400, "Bulan tinjauan harus dimulai pada tanggal 1.");
  const result = await supabaseRequest("/rest/v1/rpc/record_boarding_counseling_monthly_access_review", {
    p_tenant_id: tenantId, p_review_month: reviewMonth, p_actor_user_id: actorId, p_expected_role: role,
  });
  if (!result || result.success !== true) throw new SupabaseOnboardingError(503, "Tinjauan akses belum tercatat.");
  return { ...mapAccessReview({
    review_month: result.reviewMonth, reviewer_user_id: actorId, reviewer_name: actor.role,
    event_counts: result.eventCounts, reviewed_at: result.reviewedAt,
  }), alreadyApplied: Boolean(result.alreadyApplied) };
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

export async function setSupabaseBoardingCounselingCaseOutputPolicy(
  actor: BoardingCounselingActor,
  sessionIdValue: unknown,
  printEnabledValue: unknown,
  exportEnabledValue: unknown,
  clientRequestIdValue: unknown,
) {
  const role = actorRole(actor);
  const tenantId = requiredUuid(actor.tenantId, "Tenant");
  const actorId = requiredUuid(actor.uid, "Akun");
  const sessionId = requiredUuid(sessionIdValue, "Kasus");
  const clientRequestId = requiredUuid(clientRequestIdValue, "ID permintaan");
  if (role !== "ustadz" || typeof printEnabledValue !== "boolean" || typeof exportEnabledValue !== "boolean") {
    throw new SupabaseOnboardingError(400, "Pilihan keluaran kasus tidak valid.");
  }
  const result = await supabaseRequest("/rest/v1/rpc/set_boarding_counseling_case_output_policy", {
    p_tenant_id: tenantId,
    p_session_id: sessionId,
    p_actor_user_id: actorId,
    p_expected_role: role,
    p_print_enabled: printEnabledValue,
    p_export_enabled: exportEnabledValue,
    p_client_request_id: clientRequestId,
  });
  if (!result || result.success !== true) throw new SupabaseOnboardingError(503, "Pilihan keluaran kasus belum tersimpan.");
  return { alreadyApplied: Boolean(result.alreadyApplied) };
}

export async function auditSupabaseBoardingCounselingOutputRequest(
  actor: BoardingCounselingActor,
  sessionIdValue: unknown,
  outputTypeValue: unknown,
  clientRequestIdValue: unknown,
) {
  const role = actorRole(actor);
  const tenantId = requiredUuid(actor.tenantId, "Tenant");
  const actorId = requiredUuid(actor.uid, "Akun");
  const sessionId = requiredUuid(sessionIdValue, "Kasus");
  const clientRequestId = requiredUuid(clientRequestIdValue, "ID permintaan");
  const outputType = String(outputTypeValue || "").trim();
  if (!["print", "export"].includes(outputType)) {
    throw new SupabaseOnboardingError(400, "Jenis keluaran kasus tidak valid.");
  }
  const result = await supabaseRequest("/rest/v1/rpc/audit_boarding_counseling_output_request", {
    p_tenant_id: tenantId,
    p_session_id: sessionId,
    p_actor_user_id: actorId,
    p_expected_role: role,
    p_output_type: outputType,
    p_client_request_id: clientRequestId,
  });
  if (!result || result.success !== true) throw new SupabaseOnboardingError(503, "Permintaan keluaran kasus belum tercatat.");
  return { alreadyApplied: Boolean(result.alreadyApplied) };
}

export type BoardingCounselingAttachment = {
  id: string;
  contentType: "application/pdf" | "image/png" | "image/jpeg";
  fileSize: number;
  createdAt: string;
};

export async function setSupabaseBoardingCounselingAttachmentsEnabled(
  actor: BoardingCounselingActor, sessionIdValue: unknown, enabledValue: unknown, clientRequestIdValue: unknown,
) {
  const role = actorRole(actor);
  const tenantId = requiredUuid(actor.tenantId, "Tenant");
  const actorId = requiredUuid(actor.uid, "Akun");
  const sessionId = requiredUuid(sessionIdValue, "Kasus");
  const clientRequestId = requiredUuid(clientRequestIdValue, "ID permintaan");
  if (role !== "ustadz" || typeof enabledValue !== "boolean") {
    throw new SupabaseOnboardingError(400, "Pilihan lampiran kasus tidak valid.");
  }
  if (enabledValue) {
    const snapshot = await listSupabaseBoardingCounseling(actor);
    const session = snapshot.sessions.find((item) => item.id === sessionId);
    if (!session) throw new SupabaseOnboardingError(403, "Kasus tidak tersedia untuk konselor yang ditugaskan.");
    const hasHomeVisitDocumentationConsent = session.note.includes(
      "Persetujuan dokumentasi Wali:\nPersetujuan Wali sudah diperoleh",
    );
    if (session.serviceKind === "home_visit" && !hasHomeVisitDocumentationConsent) {
      throw new SupabaseOnboardingError(403, "Lampiran kunjungan rumah memerlukan persetujuan dokumentasi dari Wali yang dicatat pada sesi.");
    }
  }
  const result = await supabaseRequest("/rest/v1/rpc/set_boarding_counseling_case_attachments_enabled", {
    p_tenant_id: tenantId,
    p_session_id: sessionId,
    p_actor_user_id: actorId,
    p_expected_role: role,
    p_enabled: enabledValue,
    p_client_request_id: clientRequestId,
  });
  if (!result || result.success !== true) throw new SupabaseOnboardingError(503, "Pilihan lampiran kasus belum tersimpan.");
  return { alreadyApplied: Boolean(result.alreadyApplied) };
}

export async function listSupabaseBoardingCounselingAttachments(
  actor: BoardingCounselingActor, sessionIdValue: unknown,
) {
  const role = actorRole(actor);
  const tenantId = requiredUuid(actor.tenantId, "Tenant");
  const actorId = requiredUuid(actor.uid, "Akun");
  const sessionId = requiredUuid(sessionIdValue, "Kasus");
  const rows = await supabaseRequest("/rest/v1/rpc/list_boarding_counseling_attachments", {
    p_tenant_id: tenantId, p_session_id: sessionId, p_actor_user_id: actorId, p_expected_role: role,
  });
  if (!Array.isArray(rows)) throw new SupabaseOnboardingError(503, "Daftar lampiran belum dapat dimuat.");
  return (rows as JsonObject[]).map((row): BoardingCounselingAttachment => ({
    id: String(row.attachment_id || ""),
    contentType: String(row.content_type || "") as BoardingCounselingAttachment["contentType"],
    fileSize: Number(row.file_size || 0),
    createdAt: String(row.created_at || ""),
  })).filter((attachment) => UUID_PATTERN.test(attachment.id)
    && COUNSELING_ATTACHMENT_TYPES.has(attachment.contentType) && Number.isSafeInteger(attachment.fileSize)
    && attachment.fileSize > 0 && Boolean(attachment.createdAt));
}

export async function uploadSupabaseBoardingCounselingAttachment(
  actor: BoardingCounselingActor,
  sessionIdValue: unknown,
  clientRequestIdValue: unknown,
  bytesValue: unknown,
  contentTypeValue: unknown,
) {
  const role = actorRole(actor);
  const tenantId = requiredUuid(actor.tenantId, "Tenant");
  const actorId = requiredUuid(actor.uid, "Akun");
  const sessionId = requiredUuid(sessionIdValue, "Kasus");
  const clientRequestId = requiredUuid(clientRequestIdValue, "ID permintaan");
  if (!Buffer.isBuffer(bytesValue) || bytesValue.length < 1 || bytesValue.length > COUNSELING_ATTACHMENT_MAX_BYTES) {
    throw new SupabaseOnboardingError(413, "Lampiran konseling harus berukuran 1 byte sampai 10 MB.");
  }
  const contentType = counselingAttachmentType(bytesValue, contentTypeValue);
  const attachmentId = clientRequestId;
  const fingerprint = counselingAttachmentFingerprint(bytesValue);
  const encrypted = encryptCounselingAttachment(bytesValue, tenantId, sessionId, attachmentId, contentType, fingerprint);
  const client = storageClient();
  const { data: reservationValue, error: reserveError } = await client.rpc("reserve_boarding_counseling_attachment_upload", {
    p_tenant_id: tenantId, p_session_id: sessionId, p_actor_user_id: actorId, p_expected_role: role,
    p_client_request_id: clientRequestId, p_attachment_id: attachmentId, p_content_type: contentType,
    p_file_size: bytesValue.length, p_ciphertext_size: encrypted.bytes.length, p_ciphertext_sha256: encrypted.sha256,
  });
  if (reserveError) {
    const status = reserveError.code === "42501" ? 403 : reserveError.code === "23505" ? 409
      : reserveError.code === "22023" || reserveError.code === "23514" ? 400 : 503;
    throw new SupabaseOnboardingError(status, status === 503
      ? "Reservasi lampiran belum dapat diproses."
      : "Akses lampiran konseling ditolak atau data permintaan tidak sesuai.");
  }
  const reservation = reservationValue as { attachmentId?: string; storagePath?: string; alreadyCompleted?: boolean };
  if (!UUID_PATTERN.test(String(reservation?.attachmentId || "")) || reservation?.attachmentId !== attachmentId
    || reservation?.storagePath !== `${tenantId}/${sessionId}/${attachmentId}.enc`) {
    throw new SupabaseOnboardingError(503, "Reservasi lampiran tidak valid.");
  }
  if (reservation.alreadyCompleted) return { alreadyApplied: true, attachmentId: reservation.attachmentId };

  // A retry with the same request ID can safely complete an object upload that
  // succeeded before a client or network interruption.
  const bucket = client.storage.from(COUNSELING_ATTACHMENT_BUCKET);
  let storedBytes: Buffer;
  const { error: uploadError } = await bucket.upload(reservation.storagePath, encrypted.bytes, {
    contentType: "application/octet-stream", upsert: false,
  });
  if (!uploadError) storedBytes = encrypted.bytes;
  else {
    const status = String((uploadError as { statusCode?: string }).statusCode || "");
    const duplicate = status === "409" || /already exists|duplicate/i.test(uploadError.message);
    if (!duplicate) throw new SupabaseOnboardingError(503, "Lampiran privat belum dapat disimpan.");
    const { data: existing, error: readError } = await bucket.download(reservation.storagePath);
    if (readError || !existing) throw new SupabaseOnboardingError(503, "Lampiran privat yang tersimpan belum dapat diverifikasi.");
    storedBytes = Buffer.from(await existing.arrayBuffer());
  }
  if (storedBytes.length !== encrypted.bytes.length || attachmentCipherHash(storedBytes) !== encrypted.sha256) {
    throw new SupabaseOnboardingError(503, "Lampiran privat tidak cocok dengan isi permintaan.");
  }
  const { data: finalizedValue, error: finalizeError } = await client.rpc("finalize_boarding_counseling_attachment_upload", {
    p_tenant_id: tenantId, p_session_id: sessionId, p_actor_user_id: actorId, p_expected_role: role,
    p_client_request_id: clientRequestId, p_verified_ciphertext_size: storedBytes.length,
    p_verified_ciphertext_sha256: encrypted.sha256,
  });
  if (finalizeError) {
    const status = finalizeError.code === "42501" ? 403 : finalizeError.code === "23514" ? 400 : 503;
    throw new SupabaseOnboardingError(status, status === 503
      ? "Konfirmasi lampiran belum dapat diproses."
      : "Lampiran tidak dapat diaktifkan karena akses kasus atau verifikasi berkas berubah.");
  }
  const finalized = finalizedValue as { success?: boolean; alreadyApplied?: boolean; attachmentId?: string };
  if (finalized?.success !== true || finalized.attachmentId !== reservation.attachmentId) {
    throw new SupabaseOnboardingError(503, "Lampiran belum dapat dikonfirmasi.");
  }
  return { alreadyApplied: finalized.alreadyApplied === true, attachmentId: finalized.attachmentId };
}

export async function readSupabaseBoardingCounselingAttachment(
  actor: BoardingCounselingActor, sessionIdValue: unknown, attachmentIdValue: unknown,
) {
  const role = actorRole(actor);
  const tenantId = requiredUuid(actor.tenantId, "Tenant");
  const actorId = requiredUuid(actor.uid, "Akun");
  const sessionId = requiredUuid(sessionIdValue, "Kasus");
  const attachmentId = requiredUuid(attachmentIdValue, "Lampiran");
  // Download audit IDs are server-generated so a caller cannot reuse an older
  // request ID to suppress a distinct authorized read from the audit ledger.
  const clientRequestId = randomUUID();
  const value = await supabaseRequest("/rest/v1/rpc/read_boarding_counseling_attachment", {
    p_tenant_id: tenantId, p_session_id: sessionId, p_attachment_id: attachmentId,
    p_actor_user_id: actorId, p_expected_role: role, p_client_request_id: clientRequestId,
  });
  const row = Array.isArray(value) ? value[0] : value;
  if (!row || typeof row !== "object") throw new SupabaseOnboardingError(404, "Lampiran tidak ditemukan.");
  const record = row as JsonObject;
  const contentType = String(record.content_type || "");
  const fileSize = Number(record.file_size || 0);
  const ciphertextSize = Number(record.ciphertext_size || 0);
  const ciphertextSha256 = String(record.ciphertext_sha256 || "").replace(/^\\x/i, "").toLowerCase();
  const storagePath = String(record.storage_path || "");
  if (!COUNSELING_ATTACHMENT_TYPES.has(contentType) || !Number.isSafeInteger(fileSize) || fileSize < 1
    || fileSize > COUNSELING_ATTACHMENT_MAX_BYTES || ciphertextSize !== fileSize + COUNSELING_ATTACHMENT_MAGIC.length + 28
    || !/^[a-f0-9]{64}$/.test(ciphertextSha256)
    || storagePath !== `${tenantId}/${sessionId}/${attachmentId}.enc`) {
    throw new SupabaseOnboardingError(503, "Metadata lampiran tersimpan tidak valid.");
  }
  const { data, error } = await storageClient().storage.from(COUNSELING_ATTACHMENT_BUCKET).download(storagePath);
  if (error || !data) throw new SupabaseOnboardingError(503, "Berkas lampiran privat belum tersedia.");
  const packed = Buffer.from(await data.arrayBuffer());
  if (packed.length !== ciphertextSize || attachmentCipherHash(packed) !== ciphertextSha256) {
    throw new SupabaseOnboardingError(503, "Berkas lampiran privat gagal diverifikasi.");
  }
  const bytes = decryptCounselingAttachment(packed, tenantId, sessionId, attachmentId, contentType);
  if (bytes.length !== fileSize) throw new SupabaseOnboardingError(503, "Ukuran lampiran privat tidak sesuai.");
  counselingAttachmentType(bytes, contentType);
  return { bytes, contentType, fileSize };
}
