import { createHash, createHmac, randomUUID } from "node:crypto";
import { Buffer } from "node:buffer";
import {
  downloadSupabasePpdbDocument,
  PpdbDocumentStorageError,
  removeSupabasePpdbDocument,
  uploadSupabasePpdbDocument,
} from "./ppdbDocumentStorage";
import { protectPpdbIdentityValues, SupabaseOnboardingError } from "./supabaseOnboarding";
import type { PpdbCandidateReadAccess } from "./ppdbPermissions";
import { rankSelection, selectionCandidateQuery, validSelectionPolicy, type SelectionCursor } from "../lib/ppdbSelectionPreview";

type JsonObject = Record<string, any>;

export class SupabasePpdbError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = "SupabasePpdbError";
    this.status = status;
  }
}

function serviceConfig() {
  const baseUrl = String(process.env.SUPABASE_URL || "").trim().replace(/\/+$/, "");
  const serviceKey = String(process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (!baseUrl || !serviceKey) throw new SupabasePpdbError(503, "Layanan ini belum tersedia saat ini. Silakan hubungi administrator pesantren.");
  return { baseUrl, serviceKey };
}

async function request(path: string, init: RequestInit = {}) {
  const config = serviceConfig();
  const headers = new Headers(init.headers || {});
  headers.set("apikey", config.serviceKey);
  if (config.serviceKey.startsWith("sb_secret_")) headers.delete("Authorization");
  else headers.set("Authorization", `Bearer ${config.serviceKey}`);
  headers.set("Accept", "application/json");
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  const response = await fetch(config.baseUrl + path, { ...init, headers, cache: "no-store" });
  const raw = await response.text();
  let body: any = null;
  if (raw) { try { body = JSON.parse(raw); } catch { body = null; } }
  if (!response.ok) {
    const code = String(body?.code || "");
    if (["23505", "23503", "23514"].includes(code) || response.status === 409) {
      throw new SupabasePpdbError(409, "Sebagian data berbenturan dengan data tenant. Buat pratinjau baru; tidak ada baris dari batch yang disimpan.");
    }
    if (["22023", "22P02"].includes(code) || response.status === 400) {
      throw new SupabasePpdbError(400, "Data PPDB tidak valid atau perlu diperiksa kembali.");
    }
    if (code === "P0002" || response.status === 404) throw new SupabasePpdbError(404, "Calon santri tidak ditemukan pada tenant ini.");
    if (code === "42501" || response.status === 403) throw new SupabasePpdbError(403, "Operasi PPDB ditolak oleh kebijakan tenant.");
    throw new SupabasePpdbError(503, "Layanan PPDB Supabase belum dapat diproses.");
  }
  return body;
}

function requireUuid(value: string) {
  const normalized = String(value || "").trim();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(normalized)) {
    throw new SupabasePpdbError(403, "Tenant Supabase yang valid diperlukan.");
  }
  return normalized;
}

function cleanCandidateText(value: unknown, label: string, max: number, required = false) {
  const result = typeof value === "string" ? value.trim() : "";
  if (required && !result) throw new SupabasePpdbError(400, `${label} wajib diisi.`);
  if (result.length > max) throw new SupabasePpdbError(400, `${label} melebihi batas karakter.`);
  return result;
}

function ppdbRequestFingerprintKey() {
  const key = String(process.env.PII_FINGERPRINT_KEY || "").trim();
  if (!/^[0-9a-f]{64}$/i.test(key)) {
    throw new SupabasePpdbError(503, "Kunci fingerprint data pribadi backend belum dikonfigurasi.");
  }
  return Buffer.from(key, "hex");
}

type GradeLevelChoice = { id: string; name: string };

export async function listPpdbSelectionTracks(tenantIdentifier: string) {
  const tenantId = requireUuid(tenantIdentifier);
  await requireActiveTenant(tenantId);
  const query = new URLSearchParams({ select: "id,grade_id,name,quota,active,revision",
    tenant_id: "eq." + tenantId, order: "grade_id.asc,name.asc,id.asc", limit: "501" });
  const rows = await request("/rest/v1/ppdb_selection_tracks?" + query);
  if (!Array.isArray(rows) || rows.length > 500) throw new SupabasePpdbError(503, "Daftar jalur belum dapat dimuat.");
  return rows.map((r: JsonObject) => ({ id: r.id, gradeId: r.grade_id, name: r.name, quota: r.quota, active: r.active, revision: r.revision }));
}

export async function getPpdbCandidateTrack(tenantIdentifier: string, candidateIdentifier: string) {
  const tenantId = requireUuid(tenantIdentifier), candidateId = requireUuid(candidateIdentifier);
  const query = new URLSearchParams({ select: "id,grade_level_reference_id,selection_track_id",
    tenant_id: "eq." + tenantId, id: "eq." + candidateId, limit: "1" });
  const rows = await request("/rest/v1/candidates?" + query);
  if (!Array.isArray(rows) || !rows[0]) throw new SupabasePpdbError(404, "Calon santri tidak ditemukan.");
  return { gradeId: rows[0].grade_level_reference_id, trackId: rows[0].selection_track_id };
}

export async function mutatePpdbSelectionTrack(tenantIdentifier: string, actorId: string, role: string, input: unknown) {
  const tenantId = requireUuid(tenantIdentifier);
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new SupabasePpdbError(400, "Permintaan tidak valid.");
  const p = input as JsonObject;
  if (p.action === "save") {
    requireUuid(String(p.gradeId || ""));
    if (p.id) { requireUuid(String(p.id)); if (!Number.isSafeInteger(p.revision) || p.revision < 1) throw new SupabasePpdbError(400, "Revisi jalur tidak valid."); }
    if (typeof p.name !== "string" || !p.name.trim() || p.name.trim().length > 120 || !Number.isSafeInteger(p.quota)
      || p.quota < 1 || p.quota > 5000 || typeof p.active !== "boolean") throw new SupabasePpdbError(400, "Data jalur tidak valid.");
  } else if (p.action === "assign") {
    requireUuid(String(p.candidateId || ""));
    if (p.trackId != null) requireUuid(String(p.trackId));
    if (!Object.hasOwn(p, "expectedTrackId")) throw new SupabasePpdbError(400, "Revisi jalur calon diperlukan.");
    if (p.expectedTrackId != null) requireUuid(String(p.expectedTrackId));
  } else throw new SupabasePpdbError(400, "Tindakan tidak valid.");
  return request("/rest/v1/rpc/ppdb_selection_track_mutate", { method: "POST", body: JSON.stringify({
    t: tenantId, a: requireUuid(actorId), r: role === "SuperAdmin" ? "super_admin" : role === "Admin" ? "admin" : "", p
  }) });
}

async function listActiveTenantGradeLevels(tenantId: string): Promise<GradeLevelChoice[]> {
  const params = new URLSearchParams({
    select: "id,name",
    tenant_id: `eq.${tenantId}`,
    domain: "eq.academic_grade_level",
    status: "eq.active",
    order: "name.asc,id.asc",
    limit: "501",
  });
  const rows = await request(`/rest/v1/tenant_reference_items?${params.toString()}`);
  if (!Array.isArray(rows) || rows.length > 500) {
    throw new SupabasePpdbError(503, "Katalog jenjang tenant belum dapat diverifikasi.");
  }
  return rows
    .filter((row: JsonObject) => /^[0-9a-f-]{36}$/i.test(String(row.id || "")) && String(row.name || "").trim())
    .map((row: JsonObject) => ({ id: String(row.id), name: String(row.name).trim() }));
}

function prepareAdminPpdbCandidate(raw: unknown, index: number, gradeLevels: GradeLevelChoice[], allowAutoRegistrationId = false) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new SupabasePpdbError(400, `Data calon santri ke-${index + 1} tidak valid.`);
  }
  const candidate = raw as JsonObject;
  const registrationId = cleanCandidateText(candidate.registrationId, "Nomor pendaftaran", 50, !allowAutoRegistrationId).toLocaleUpperCase("id-ID");
  if (registrationId && !/^[A-Z0-9][A-Z0-9./-]{0,49}$/.test(registrationId)) {
    throw new SupabasePpdbError(400, "Nomor pendaftaran hanya boleh berisi huruf, angka, titik, garis miring, dan tanda hubung.");
  }
  const name = cleanCandidateText(candidate.name, "Nama calon santri", 120, true);
  const gender = cleanCandidateText(candidate.gender, "Jenis kelamin", 1, true).toUpperCase();
  const requestedGrade = cleanCandidateText(candidate.grade, "Jenjang", 180, true);
  const requestedGradeId = cleanCandidateText(candidate.gradeLevelReferenceId, "Referensi jenjang", 36);
  const selectedGrade = requestedGradeId
    ? gradeLevels.find((item) => item.id === requestedGradeId)
    : gradeLevels.find((item) => item.name.toLocaleLowerCase("id-ID") === requestedGrade.toLocaleLowerCase("id-ID"));
  if (!selectedGrade || selectedGrade.name.toLocaleLowerCase("id-ID") !== requestedGrade.toLocaleLowerCase("id-ID")) {
    throw new SupabasePpdbError(400, "Jenjang harus dipilih dari referensi tenant yang aktif.");
  }
  const grade = selectedGrade.name;
  const previousSchool = cleanCandidateText(candidate.previousSchool, "Asal sekolah", 160, true);
  const phone = cleanCandidateText(candidate.phone, "Nomor telepon", 24, true);
  const whatsappPhone = cleanCandidateText(candidate.whatsappPhone, "Nomor WhatsApp", 24, true);
  const email = cleanCandidateText(candidate.email, "Email", 254).toLowerCase();
  const nik = cleanCandidateText(candidate.nik, "NIK", 16, true).replace(/\D/g, "");
  const nisn = cleanCandidateText(candidate.nisn, "NISN", 10).replace(/\D/g, "");
  const pob = cleanCandidateText(candidate.pob, "Tempat lahir", 100, true);
  const dob = cleanCandidateText(candidate.dob, "Tanggal lahir", 10, true);
  const address = cleanCandidateText(candidate.address, "Alamat", 500, true);
  const fatherName = cleanCandidateText(candidate.fatherName, "Nama ayah", 120, true);
  const motherName = cleanCandidateText(candidate.motherName, "Nama ibu", 120, true);
  const fatherJob = cleanCandidateText(candidate.fatherJob, "Pekerjaan ayah", 100);
  const motherJob = cleanCandidateText(candidate.motherJob, "Pekerjaan ibu", 100);
  const fatherEducation = cleanCandidateText(candidate.fatherEducation, "Pendidikan ayah", 80);
  const motherEducation = cleanCandidateText(candidate.motherEducation, "Pendidikan ibu", 80);
  const familyIncome = cleanCandidateText(candidate.familyIncome, "Penghasilan keluarga", 80);
  if (gender !== "L" && gender !== "P") throw new SupabasePpdbError(400, "Jenis kelamin harus L atau P.");
  if (!/^\d{16}$/.test(nik)) throw new SupabasePpdbError(400, "NIK harus terdiri dari 16 digit.");
  if (nisn && !/^\d{10}$/.test(nisn)) throw new SupabasePpdbError(400, "NISN harus terdiri dari 10 digit.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dob)) throw new SupabasePpdbError(400, "Tanggal lahir harus menggunakan format YYYY-MM-DD.");
  const [year, month, day] = dob.split("-").map(Number);
  const parsedDate = new Date(Date.UTC(year, month - 1, day));
  if (parsedDate.getUTCFullYear() !== year || parsedDate.getUTCMonth() + 1 !== month || parsedDate.getUTCDate() !== day) {
    throw new SupabasePpdbError(400, "Tanggal lahir tidak valid.");
  }
  if (parsedDate.getTime() > Date.now()) throw new SupabasePpdbError(400, "Tanggal lahir tidak boleh di masa depan.");
  const validPhone = /^\+?[0-9 ().-]{8,24}$/;
  if (!validPhone.test(phone) || !validPhone.test(whatsappPhone)) throw new SupabasePpdbError(400, "Nomor telepon tidak valid.");
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new SupabasePpdbError(400, "Alamat email tidak valid.");
  let protectedIdentity: ReturnType<typeof protectPpdbIdentityValues>;
  try { protectedIdentity = protectPpdbIdentityValues(nik, nisn); }
  catch (error: any) {
    if (error instanceof SupabaseOnboardingError) throw new SupabasePpdbError(error.status, error.message);
    throw error;
  }
  return {
    candidateId: randomUUID(),
    registrationId,
    nikFingerprintHex: protectedIdentity.nikFingerprintHex,
    nisnFingerprintHex: protectedIdentity.nisnFingerprintHex,
    requestFingerprintMaterial: {
      registrationId, name, gender, grade, previousSchool, phone, whatsappPhone, email, nik, nisn,
      pob, dob, address, fatherName, motherName, fatherJob, motherJob,
      fatherEducation, motherEducation, familyIncome,
    },
    candidate: {
      name, gender, grade, previousSchool, phone, whatsappPhone, email,
      nikCiphertext: protectedIdentity.nikCiphertextHex,
      nikFingerprint: protectedIdentity.nikFingerprintHex,
      nisnCiphertext: protectedIdentity.nisnCiphertextHex,
      nisnFingerprint: protectedIdentity.nisnFingerprintHex,
      pob, dob, address, fatherName, motherName, fatherJob, motherJob,
      fatherEducation, motherEducation, familyIncome,
    },
    workflowData: {},
    documents: { kk: false, birthCertificate: false, reportCards: false, ijazah: false, skhun: false, pasPhoto: false },
  };
}

function assertAdminPpdbActor(tenantIdentifier: string, actorUserId: string, actorRole: string) {
  const tenantId = requireUuid(tenantIdentifier);
  const actorId = requireUuid(actorUserId);
  const expectedRole = String(actorRole || "").trim().toLowerCase();
  if (expectedRole !== "admin" && expectedRole !== "super_admin") {
    throw new SupabasePpdbError(403, "Hanya Admin tenant yang dapat mengelola calon santri PPDB.");
  }
  return { tenantId, actorId, expectedRole };
}

function identityFingerprintFromPostgrest(value: unknown) {
  const normalized = String(value || "").trim().replace(/^\\x/i, "").toLowerCase();
  return /^[0-9a-f]{64}$/.test(normalized) ? normalized : "";
}

/** Preview PPDB rows against current tenant identities without writing applicant data. */
export async function previewSupabasePpdbCandidates(
  tenantIdentifier: string,
  actorUserId: string,
  actorRole: string,
  input: unknown,
) {
  const { tenantId } = assertAdminPpdbActor(tenantIdentifier, actorUserId, actorRole);
  const payload = input && typeof input === "object" && !Array.isArray(input) ? input as JsonObject : {};
  if (!Array.isArray(payload.candidates) || payload.candidates.length < 1 || payload.candidates.length > 100) {
    throw new SupabasePpdbError(400, "Pratinjau harus berisi 1 sampai 100 calon santri.");
  }
  await requireActiveTenant(tenantId);
  const gradeLevels = await listActiveTenantGradeLevels(tenantId);
  if (!gradeLevels.length) throw new SupabasePpdbError(409, "Atur jenjang aktif pada modul Akademik → Pengaturan kategori dan referensi sebelum meninjau pendaftar.");

  const rows = payload.candidates.map((raw: unknown, index: number) => {
    try {
      const prepared = prepareAdminPpdbCandidate(raw, index, gradeLevels);
      return {
        row: index + 1,
        registrationId: prepared.registrationId,
        prepared,
        issues: [] as string[],
        duplicateOfRows: [] as number[],
      };
    } catch (error) {
      if (!(error instanceof SupabasePpdbError)) throw error;
      return { row: index + 1, registrationId: "", prepared: null, issues: [error.message], duplicateOfRows: [] as number[] };
    }
  });

  const groups = new Map<string, typeof rows>();
  for (const row of rows) {
    if (!row.prepared) continue;
    const p = row.prepared;
    const keys = [
      `registration:${p.registrationId.trim().toLocaleLowerCase("id-ID")}`,
      `nik:${p.nikFingerprintHex}`,
      ...(p.nisnFingerprintHex ? [`nisn:${p.nisnFingerprintHex}`] : []),
    ];
    for (const key of keys) groups.set(key, [...(groups.get(key) || []), row]);
  }
  for (const grouped of groups.values()) {
    if (grouped.length < 2) continue;
    for (const row of grouped) {
      row.duplicateOfRows = [...new Set([...row.duplicateOfRows, ...grouped.filter((item) => item !== row).map((item) => item.row)])];
    }
  }

  const validRows = rows.filter((row) => row.prepared);
  const registrationIds = [...new Set(validRows.map((row) => row.prepared!.registrationId))];
  const nikFingerprints = [...new Set(validRows.map((row) => row.prepared!.nikFingerprintHex))];
  const nisnFingerprints = [...new Set(validRows.map((row) => row.prepared!.nisnFingerprintHex).filter(Boolean))];
  const existingRegistrationIds = new Set<string>();
  if (registrationIds.length) {
    const clauses = registrationIds.map((value) => `registration_id.ilike.${value}`).join(",");
    const params = new URLSearchParams({
      select: "registration_id",
      tenant_id: `eq.${tenantId}`,
      or: `(${clauses})`,
      limit: "100",
    });
    const existing = await request(`/rest/v1/candidates?${params.toString()}`);
    if (!Array.isArray(existing)) throw new SupabasePpdbError(503, "Pemeriksaan nomor pendaftaran PPDB belum dapat diselesaikan.");
    for (const item of existing) existingRegistrationIds.add(String(item.registration_id || "").trim().toLocaleLowerCase("id-ID"));
  }

  const readIdentityClaims = async (identityType: "nik" | "nisn", values: string[]) => {
    if (!values.length) return new Set<string>();
    const filters = values.map((hex) => `\\x${hex}`).join(",");
    const params = new URLSearchParams({
      select: "fingerprint",
      tenant_id: `eq.${tenantId}`,
      identity_type: `eq.${identityType}`,
      fingerprint: `in.(${filters})`,
      limit: "100",
    });
    const matches = await request(`/rest/v1/identity_claims?${params.toString()}`);
    if (!Array.isArray(matches)) throw new SupabasePpdbError(503, "Pemeriksaan NIK/NISN PPDB belum dapat diselesaikan.");
    return new Set(matches.map((item: JsonObject) => identityFingerprintFromPostgrest(item.fingerprint)).filter(Boolean));
  };
  const [existingNik, existingNisn] = await Promise.all([
    readIdentityClaims("nik", [...new Set(validRows.map((row) => row.prepared!.nikFingerprintHex))]),
    readIdentityClaims("nisn", [...new Set(validRows.map((row) => row.prepared!.nisnFingerprintHex).filter(Boolean))]),
  ]);

  return {
    rows: rows.map(({ row, registrationId, prepared, issues, duplicateOfRows }) => {
      if (prepared) {
        if (existingRegistrationIds.has(registrationId.trim().toLocaleLowerCase("id-ID"))) issues.push("Nomor pendaftaran sudah digunakan tenant ini.");
        if (existingNik.has(prepared.nikFingerprintHex)) issues.push("NIK sudah terdaftar pada tenant ini.");
        if (prepared.nisnFingerprintHex && existingNisn.has(prepared.nisnFingerprintHex)) issues.push("NISN sudah terdaftar pada tenant ini.");
        if (duplicateOfRows.length) issues.push(`Data berulang di berkas dengan baris ${duplicateOfRows.join(", ")}.`);
      }
      return { row, registrationId, status: issues.length ? "conflict" : "ready", issues };
    }),
  };
}

/** Create tenant-bound offline PPDB records atomically and make uncertain retries idempotent. */
export async function createSupabasePpdbCandidates(
  tenantIdentifier: string,
  actorUserId: string,
  actorRole: string,
  input: unknown,
) {
  const { tenantId, actorId, expectedRole } = assertAdminPpdbActor(tenantIdentifier, actorUserId, actorRole);
  const payload = input && typeof input === "object" && !Array.isArray(input) ? input as JsonObject : {};
  const clientRequestId = String(payload.clientRequestId || "").trim();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(clientRequestId)) {
    throw new SupabasePpdbError(400, "ID permintaan PPDB tidak valid. Silakan kirim ulang formulir.");
  }
  if (!Array.isArray(payload.candidates) || payload.candidates.length < 1 || payload.candidates.length > 100) {
    throw new SupabasePpdbError(400, "Permintaan harus berisi 1 sampai 100 calon santri.");
  }

  const fingerprintKey = ppdbRequestFingerprintKey();
  const gradeLevels = await listActiveTenantGradeLevels(tenantId);
  if (!gradeLevels.length) throw new SupabasePpdbError(409, "Atur jenjang aktif pada modul Akademik → Pengaturan kategori dan referensi sebelum menyimpan pendaftar.");
  const candidates = payload.candidates.map((raw: unknown, index: number) => prepareAdminPpdbCandidate(raw, index, gradeLevels, true));
  // Fingerprint stable normalized plaintext before randomized encryption. Only the HMAC is stored.
  const canonical = JSON.stringify(candidates.map((entry) => entry.requestFingerprintMaterial));
  const payloadFingerprint = createHmac("sha256", fingerprintKey).update(canonical, "utf8").digest("hex");
  const result = await request("/rest/v1/rpc/create_admin_ppdb_candidates_batch", {
    method: "POST",
    body: JSON.stringify({
      p_tenant_id: tenantId,
      p_actor_user_id: actorId,
      p_expected_role: expectedRole,
      p_client_request_id: clientRequestId,
      p_payload_fingerprint: payloadFingerprint,
      p_candidates: candidates.map(({ requestFingerprintMaterial: _fingerprintMaterial, ...entry }) => entry),
    }),
  });
  if (!result || typeof result !== "object" || !Array.isArray(result.candidates)
    || result.candidates.length !== candidates.length) {
    throw new SupabasePpdbError(503, "Backend belum mengonfirmasi seluruh calon santri.");
  }
  const createdCandidates = result.candidates.map((item: JsonObject, index: number) => {
    const id = String(item.id || "");
    const registrationId = String(item.registrationId || "");
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)
      || (candidates[index].registrationId && registrationId !== candidates[index].registrationId)
      || !/^[A-Z0-9][A-Z0-9./-]{0,49}$/.test(registrationId)) {
      throw new SupabasePpdbError(503, "Backend belum mengonfirmasi identitas calon santri yang tersimpan.");
    }
    return { id, registrationId };
  });
  return {
    alreadyApplied: result.alreadyApplied === true,
    requestId: String(result.requestId || clientRequestId),
    candidates: createdCandidates,
  };
}

async function requireActiveTenant(tenantId: string) {
  const params = new URLSearchParams({ select: "id", id: `eq.${tenantId}`, status: "eq.active", limit: "2" });
  const rows = await request(`/rest/v1/tenants?${params.toString()}`);
  if (!Array.isArray(rows) || rows.length !== 1) throw new SupabasePpdbError(403, "Tenant PPDB tidak aktif atau tidak tersedia.");
}

function safeScoreMap(value: unknown, allowedFields: readonly string[], min: number, max: number) {
  const input = value && typeof value === "object" && !Array.isArray(value) ? value as JsonObject : {};
  const result: Record<string, number> = {};
  for (const field of allowedFields) {
    const score = input[field];
    if (typeof score !== "number") continue;
    if (Number.isInteger(score) && score >= min && score <= max) result[field] = score;
  }
  return result;
}

function safeReligiousScores(value: unknown) {
  const input = value && typeof value === "object" && !Array.isArray(value) ? value as JsonObject : {};
  const grades = safeScoreMap(input, ["quranFluency", "tajweedMastery", "worshipPractice"], 0, 100);
  return {
    ...grades,
    memorizedJuz: typeof input.memorizedJuz === "string" ? input.memorizedJuz.slice(0, 500) : "",
    notes: typeof input.notes === "string" ? input.notes.slice(0, 4000) : "",
    totalScore: typeof input.totalScore === "number" && Number.isInteger(input.totalScore) && input.totalScore >= 0 && input.totalScore <= 100 ? input.totalScore : undefined,
    evaluatedAt: typeof input.evaluatedAt === "string" ? input.evaluatedAt.slice(0, 40) : undefined,
    evaluator: typeof input.evaluator === "string" ? input.evaluator.slice(0, 180) : undefined,
  };
}

function safeWorkflow(value: unknown) {
  const input = value && typeof value === "object" && !Array.isArray(value) ? value as JsonObject : {};
  return {
    examScores: safeScoreMap(input.examScores, ["math", "science", "english", "tpa", "quran"], 0, 100),
    interviewScores: safeScoreMap(input.interviewScores, ["academicPotential", "personality", "communication"], 1, 5),
    religiousScores: safeReligiousScores(input.religiousScores),
  };
}

function toCandidate(row: JsonObject, documents: JsonObject = {}, bills: JsonObject = {}) {
  const workflow = safeWorkflow(row.workflow_data);
  return {
    id: String(row.id),
    registrationId: String(row.registration_id || ""),
    name: String(row.name || ""),
    previousSchool: String(row.previous_school || ""),
    grade: String(row.grade || ""),
    phone: String(row.phone || ""),
    email: String(row.email || ""),
    gender: String(row.gender || "").toUpperCase() === "P" ? "P" : "L",
    stage: String(row.stage || "Registered"),
    score: row.score == null ? undefined : Number(row.score),
    dateApplied: String(row.date_applied || ""),
    examSlot: String(row.exam_slot || ""),
    interviewer: String(row.interviewer || ""),
    interviewSlot: String(row.interview_slot || ""),
    interviewNotified: Boolean(row.interview_notified),
    notes: String(row.notes || "").slice(0, 4000),
    onboardingStatus: String(row.onboarding_status || "Pending"),
    syncToMasterData: Boolean(row.sync_to_master_data),
    examScores: workflow.examScores,
    interviewScores: workflow.interviewScores,
    religiousScores: workflow.religiousScores,
    bills: {
      registration: bills.registration || null,
      tuition: bills.tuition || null,
    },
    documents: {
      kk: Boolean(documents.kk),
      birthCertificate: Boolean(documents.birth_certificate),
      reportCards: Boolean(documents.report_cards),
      ijazah: Boolean(documents.ijazah),
      skhun: Boolean(documents.skhun),
      pasPhoto: Boolean(documents.pas_photo),
      downloadable: {
        kk: typeof documents.kk_path === "string" && Boolean(documents.kk_path),
        birthCertificate: typeof documents.birth_certificate_path === "string" && Boolean(documents.birth_certificate_path),
        reportCards: typeof documents.report_cards_path === "string" && Boolean(documents.report_cards_path),
        ijazah: typeof documents.ijazah_path === "string" && Boolean(documents.ijazah_path),
        skhun: typeof documents.skhun_path === "string" && Boolean(documents.skhun_path),
        pasPhoto: typeof documents.pas_photo_path === "string" && Boolean(documents.pas_photo_path),
      },
    },
  };
}

export type SupabasePpdbCandidateCursor = { createdAt: string; id: string };

export type SupabasePpdbCandidatePageInput = {
  limit?: number;
  search?: string;
  stage?: string | null;
  cursor?: SupabasePpdbCandidateCursor | null;
};

// A preview only. No candidate status or score is written by this operation.
function selectionEvidence(value: unknown) {
  const w = value && typeof value === "object" && !Array.isArray(value) ? value as JsonObject : {};
  return { examScores: w.examScores ?? null, interviewScores: w.interviewScores ?? null, religiousScores: w.religiousScores ?? null };
}
function evidenceHash(value: unknown) {
  return createHmac("sha256", ppdbRequestFingerprintKey()).update(JSON.stringify(value)).digest("hex");
}

export async function previewPpdbSelection(tenantIdentifier: string, input: unknown, internal = false) {
  const tenantId = requireUuid(tenantIdentifier);
  const p = input && typeof input === "object" && !Array.isArray(input) ? input as JsonObject : {};
  const gradeId = p.gradeId;
  if (!validSelectionPolicy(p)) throw new SupabasePpdbError(400, "Bobot harus berjumlah 100 dan kuota harus 1–5.000.");
  await requireActiveTenant(tenantId);
  const levels = await listActiveTenantGradeLevels(tenantId);
  const level = levels.find(item => item.id === gradeId);
  if (!level) {
    throw new SupabasePpdbError(400, "Jenjang tujuan harus aktif dan unik.");
  }
  let effectivePolicy = p;
  let trackName: string | null = null;
  let trackRevision: number | null = null;
  const requestedTrack = (p as JsonObject).trackId;
  const trackId = requestedTrack == null || requestedTrack === "" ? undefined : requireUuid(String(requestedTrack));
  if (trackId) {
    const track = (await listPpdbSelectionTracks(tenantId)).find((item: JsonObject) => item.id === trackId && item.gradeId === level.id && item.active);
    if (!track) throw new SupabasePpdbError(400, "Jalur harus aktif dan sesuai jenjang.");
    effectivePolicy = { ...p, quota: track.quota }; trackName = track.name; trackRevision = track.revision;
  }
  let cursor: SelectionCursor | null = null;
  const seen = new Set<string>();
  const rows: Array<{ id: string; registrationId: string; name: string; workflow: JsonObject }> = [];
  const evidence = new Map<string, { scores: ReturnType<typeof selectionEvidence>; stage: string }>();
  for (let page = 0; page < 20; page++) {
    const result = await request("/rest/v1/candidates?" + selectionCandidateQuery(tenantId, level.id, cursor, trackId));
    if (!Array.isArray(result) || result.length > 251) throw new SupabasePpdbError(503, "Pratinjau seleksi belum dapat dimuat.");
    const visible = (result as JsonObject[]).slice(0, 250);
    for (const row of visible) {
      const id = String(row.id || "");
      if (!id || seen.has(id) || row.grade_level_reference_id !== level.id || row.stage === "Rejected") {
        throw new SupabasePpdbError(409, "Daftar pendaftar berubah. Muat ulang pratinjau.");
      }
      seen.add(id);
      evidence.set(id, { scores: selectionEvidence(row.workflow_data), stage: String(row.stage) });
      rows.push({ id, registrationId: String(row.registration_id || ""), name: String(row.name || ""),
        workflow: safeWorkflow(row.workflow_data) });
    }
    if (result.length <= 250) {
      return { gradeName: level.name, trackName, trackRevision, quota: effectivePolicy.quota,
        rows: rankSelection(rows, effectivePolicy).map(row => {
          const e = evidence.get(row.id)!;
          return { ...row, stage: e.stage, evidenceHash: evidenceHash(e.scores), ...(internal ? { evidence: e.scores } : {}) };
        }) };
    }
    const last = visible[visible.length - 1];
    if (!last?.created_at || !last?.id || last.id === cursor?.id) {
      throw new SupabasePpdbError(503, "Halaman pratinjau belum dapat diverifikasi.");
    }
    cursor = { createdAt: String(last.created_at), id: String(last.id) };
  }
  throw new SupabasePpdbError(409, "Jumlah pendaftar melebihi batas 5.000 untuk pratinjau ini.");
}

export async function listPpdbSelectionDecisions(tenant: string, actor: string, role: string,
  input: { state?: unknown; cursor?: unknown; id?: unknown } = {}) {
  const { tenantId } = assertAdminPpdbActor(tenant, actor, role === "SuperAdmin" ? "super_admin" : role.toLowerCase());
  await requireActiveTenant(tenantId);
  const query = new URLSearchParams({
    select: "id,candidate_id,track_id,outcome,reserve_order,reason,policy,score,rank,requested_by,requested_at,state,reviewed_by,reviewed_at,review_reason",
    tenant_id: "eq." + tenantId, order: "requested_at.desc,id.desc", limit: "101",
  });
  if (input.id != null) { query.set("id", "eq." + requireUuid(String(input.id))); query.set("limit", "1"); }
  else {
    if (input.state !== "pending" && input.state !== "history") throw new SupabasePpdbError(400, "Filter keputusan tidak valid.");
    query.set("state", input.state === "pending" ? "eq.pending" : "neq.pending");
    if (input.cursor != null) {
      const c = input.cursor as JsonObject;
      if (!c || typeof c.createdAt !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/i.test(c.createdAt))
        throw new SupabasePpdbError(400, "Kursor keputusan tidak valid.");
      const id = requireUuid(String(c.id || ""));
      query.set("or", "(requested_at.lt." + c.createdAt + ",and(requested_at.eq." + c.createdAt + ",id.lt." + id + "))");
    }
  }
  const result = await request("/rest/v1/ppdb_selection_decisions?" + query);
  if (!Array.isArray(result) || result.length > 101) throw new SupabasePpdbError(503, "Daftar keputusan belum dapat dimuat.");
  const rows = (result as JsonObject[]).slice(0, 100);
  if (rows.length) {
    const candidates = new URLSearchParams({ select: "id,name,registration_id", tenant_id: "eq." + tenantId,
      id: "in.(" + [...new Set(rows.map(r => requireUuid(String(r.candidate_id))))].join(",") + ")", limit: "100" });
    const names = await request("/rest/v1/candidates?" + candidates);
    if (!Array.isArray(names)) throw new SupabasePpdbError(503, "Identitas calon belum dapat dimuat.");
    const byId = new Map((names as JsonObject[]).map(c => [c.id, c]));
    for (const row of rows) { const c = byId.get(row.candidate_id); row.name = c?.name || ""; row.registration_id = c?.registration_id || ""; }
  }
  const last = rows[rows.length - 1];
  return { decisions: rows, nextCursor: result.length > 100 && last ? { createdAt: last.requested_at, id: last.id } : null };
}

export async function mutatePpdbSelectionDecision(tenant: string, actor: string, role: string, input: unknown) {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new SupabasePpdbError(400, "Permintaan tidak valid.");
  const p = input as JsonObject;
  const reason = typeof p.reason === "string" ? p.reason.trim() : "";
  if (reason.length < 3 || reason.length > 1000) throw new SupabasePpdbError(400, "Alasan wajib diisi.");
  let payload: JsonObject;
  if (p.action === "request") {
    requireUuid(String(p.requestId || "")); requireUuid(String(p.candidateId || "")); requireUuid(String(p.trackId || ""));
    if (!["accepted", "reserve", "rejected"].includes(p.outcome) ||
      (p.outcome === "reserve" ? !Number.isSafeInteger(p.reserveOrder) || p.reserveOrder < 1 || p.reserveOrder > 5000 : p.reserveOrder != null) ||
      !Number.isSafeInteger(p.trackRevision) || !Number.isSafeInteger(p.rank) || typeof p.evidenceHash !== "string") {
      throw new SupabasePpdbError(400, "Usulan keputusan tidak valid.");
    }
    const roleCode = role === "SuperAdmin" ? "super_admin" : role === "Admin" ? "admin" : "";
    const cohortHash = await request("/rest/v1/rpc/ppdb_selection_cohort_token", { method: "POST",
      body: JSON.stringify({ t: requireUuid(tenant), a: requireUuid(actor), r: roleCode, k: p.trackId }) });
    const preview = await previewPpdbSelection(tenant, { gradeId: p.gradeId, trackId: p.trackId, weights: p.weights, quota: p.quota }, true);
    const row = preview.rows.find(r => r.id === p.candidateId);
    if (!row || row.stage !== "Interview" || row.score === null || row.rank === null || row.rank !== p.rank ||
      row.evidenceHash !== p.evidenceHash || preview.trackRevision !== p.trackRevision || preview.quota !== p.quota || !("evidence" in row)) {
      throw new SupabasePpdbError(409, "Peringkat, jalur, atau nilai berubah. Muat ulang pratinjau.");
    }
    payload = { action: "request", requestId: p.requestId, candidateId: row.id, trackId: p.trackId,
      trackRevision: preview.trackRevision, outcome: p.outcome, reserveOrder: p.outcome === "reserve" ? p.reserveOrder : null,
      reason, cohortHash, policy: { weights: p.weights, quota: preview.quota }, evidence: row.evidence, score: row.score, rank: row.rank };
  } else if (p.action === "approve" || p.action === "decline") {
    payload = { action: p.action, id: requireUuid(String(p.id || "")), reason };
  } else throw new SupabasePpdbError(400, "Tindakan tidak valid.");
  return request("/rest/v1/rpc/ppdb_selection_decision_checked", { method: "POST", body: JSON.stringify({
    t: requireUuid(tenant), a: requireUuid(actor), r: role === "SuperAdmin" ? "super_admin" : role === "Admin" ? "admin" : "", p: payload,
  }) });
}

export async function listSupabasePpdbCandidates(
  tenantIdentifier: string,
  input: SupabasePpdbCandidatePageInput = {},
  readAccess?: PpdbCandidateReadAccess,
) {
  const tenantId = requireUuid(tenantIdentifier);
  await requireActiveTenant(tenantId);
  const limit = input.limit ?? 250;
  const search = typeof input.search === "string" ? input.search.trim() : "";
  const stage = typeof input.stage === "string" ? input.stage.trim() : "";
  const validStages = ["Registered", "Document Review", "Entry Exam", "Interview", "Accepted", "Rejected"];
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 250) {
    throw new SupabasePpdbError(400, "Jumlah pendaftar per halaman harus antara 1 dan 250.");
  }
  if (search.length > 100 || (search.length > 0 && search.length < 3)) {
    throw new SupabasePpdbError(400, "Pencarian PPDB harus kosong atau berisi 3 sampai 100 karakter.");
  }
  if (stage && !validStages.includes(stage)) throw new SupabasePpdbError(400, "Tahap PPDB tidak valid.");
  const cursor = input.cursor || null;
  if (cursor && (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(cursor.id)
      || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/i.test(cursor.createdAt))) {
    throw new SupabasePpdbError(400, "Kursor halaman PPDB tidak valid.");
  }
  const result = await request("/rest/v1/rpc/list_admin_ppdb_candidates_page", {
    method: "POST",
    body: JSON.stringify({
      p_tenant_id: tenantId,
      p_search: search || null,
      p_stage: stage || null,
      p_after_created_at: cursor?.createdAt || null,
      p_after_id: cursor?.id || null,
      p_page_size: limit,
    }),
  });
  if (!result || typeof result !== "object" || !Array.isArray(result.candidates)) {
    throw new SupabasePpdbError(503, "Daftar PPDB belum dapat dimuat.");
  }
  const gradeLevels = await listActiveTenantGradeLevels(tenantId);
  const rows = result.candidates as JsonObject[];
  const ids = rows.map((row: JsonObject) => String(row.id)).filter((id: string) => /^[0-9a-f-]{36}$/i.test(id));
  let documentByCandidate = new Map<string, JsonObject>();
  let billsByCandidate = new Map<string, JsonObject>();
  if (ids.length) {
    const documentParams = new URLSearchParams({
      select: "candidate_id,kk,birth_certificate,report_cards,ijazah,skhun,pas_photo,kk_path,birth_certificate_path,report_cards_path,ijazah_path,skhun_path,pas_photo_path",
      tenant_id: `eq.${tenantId}`,
      candidate_id: `in.(${ids.join(",")})`,
      limit: String(Math.min(ids.length + 1, 501)),
    });
    const billParams = new URLSearchParams({
      select: "id,candidate_id,payment_type,fee_type,period,amount,paid_amount,status",
      tenant_id: `eq.${tenantId}`,
      candidate_id: `in.(${ids.join(",")})`,
      payment_type: "in.(registration,tuition)",
      order: "created_at.asc,id.asc",
      limit: "501",
    });
    const [documentRows, billRows] = await Promise.all([
      readAccess?.documentStatus === false ? Promise.resolve([]) : request(`/rest/v1/candidate_documents?${documentParams.toString()}`),
      readAccess?.billingStatus !== false && String(process.env.SUPABASE_PPDB_FINANCE_BILLS_ENABLED || "").trim().toLowerCase() === "true"
        ? request(`/rest/v1/finance_bills?${billParams.toString()}`)
        : Promise.resolve([]),
    ]);
    if (!Array.isArray(documentRows)) throw new SupabasePpdbError(503, "Dokumen PPDB belum dapat dimuat.");
    documentByCandidate = new Map(documentRows.map((row: JsonObject) => [String(row.candidate_id), row] as [string, JsonObject]));
    if (!Array.isArray(billRows)) throw new SupabasePpdbError(503, "Status tagihan PPDB belum dapat dimuat.");
    billsByCandidate = new Map();
    for (const row of billRows as JsonObject[]) {
      const candidateId = String(row.candidate_id || "");
      const paymentType = String(row.payment_type || "");
      if (!ids.includes(candidateId) || !["registration", "tuition"].includes(paymentType)) continue;
      const entry = billsByCandidate.get(candidateId) || {};
      entry[paymentType] = {
        id: String(row.id),
        feeType: String(row.fee_type || ""),
        period: String(row.period || ""),
        amount: Number(row.amount),
        paidAmount: Number(row.paid_amount),
        status: String(row.status || "unpaid"),
      };
      billsByCandidate.set(candidateId, entry);
    }
  }
  return {
    gradeLevels,
    candidates: rows.map((row: JsonObject) => toCandidate(
      row,
      documentByCandidate.get(String(row.id)),
      billsByCandidate.get(String(row.id)),
    )),
    hasMore: result.hasMore === true,
    nextCursor: result.nextCursor && typeof result.nextCursor === "object"
      && typeof result.nextCursor.createdAt === "string" && typeof result.nextCursor.id === "string"
      ? { createdAt: result.nextCursor.createdAt, id: result.nextCursor.id }
      : null,
  };
}

export async function createSupabasePpdbCandidateBill(
  tenantIdentifier: string,
  actorUserId: string,
  actorRole: string,
  candidateIdentifier: string,
  value: unknown,
) {
  const tenantId = requireUuid(tenantIdentifier);
  await requireActiveTenant(tenantId);
  const actorId = requireUuid(actorUserId);
  const candidateId = requireUuid(candidateIdentifier);
  const input = value && typeof value === "object" && !Array.isArray(value) ? value as JsonObject : {};
  const role = actorRole === "Admin" ? "admin" : actorRole === "SuperAdmin" ? "super_admin" : "";
  const paymentType = String(input.paymentType || "");
  const amount = Number(input.amount);
  const clientRequestId = String(input.clientRequestId || "").trim();
  if (!role) throw new SupabasePpdbError(403, "Hanya Admin tenant yang dapat menerbitkan tagihan PPDB.");
  if (!["registration", "tuition"].includes(paymentType)
      || !Number.isSafeInteger(amount) || amount <= 0
      || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(clientRequestId)) {
    throw new SupabasePpdbError(400, "Jenis, nominal, atau kunci permintaan tagihan PPDB tidak valid.");
  }
  const result = await request("/rest/v1/rpc/create_tenant_ppdb_candidate_bill", {
    method: "POST",
    body: JSON.stringify({
      p_tenant_id: tenantId,
      p_actor_user_id: actorId,
      p_expected_role: role,
      p_candidate_id: candidateId,
      p_payment_type: paymentType,
      p_amount: amount,
      p_client_request_id: clientRequestId,
    }),
  });
  if (!result || typeof result !== "object" || result.success !== true) {
    throw new SupabasePpdbError(503, "Backend Keuangan belum mengonfirmasi tagihan PPDB.");
  }
  return result as JsonObject;
}

const PPDB_DOCUMENT_PATH_COLUMNS = {
  kk: "kk_path",
  birthCertificate: "birth_certificate_path",
  reportCards: "report_cards_path",
  ijazah: "ijazah_path",
  skhun: "skhun_path",
  pasPhoto: "pas_photo_path",
} as const;

export async function downloadSupabasePpdbCandidateDocument(
  tenantIdentifier: string,
  candidateIdentifier: string,
  actorUserIdentifier: string,
  documentKey: string,
) {
  const tenantId = requireUuid(tenantIdentifier);
  await requireActiveTenant(tenantId);
  const candidateId = requireUuid(candidateIdentifier);
  const actorUserId = requireUuid(actorUserIdentifier);
  if (!Object.hasOwn(PPDB_DOCUMENT_PATH_COLUMNS, documentKey)) {
    throw new SupabasePpdbError(404, "Berkas PPDB tidak ditemukan pada tenant ini.");
  }
  const column = PPDB_DOCUMENT_PATH_COLUMNS[documentKey as keyof typeof PPDB_DOCUMENT_PATH_COLUMNS];
  const params = new URLSearchParams({
    select: column,
    tenant_id: `eq.${tenantId}`,
    candidate_id: `eq.${candidateId}`,
    limit: "2",
  });
  const rows = await request(`/rest/v1/candidate_documents?${params.toString()}`);
  if (!Array.isArray(rows) || rows.length !== 1 || typeof rows[0]?.[column] !== "string") {
    throw new SupabasePpdbError(404, "Berkas PPDB tidak ditemukan pada tenant ini.");
  }

  let downloaded: { bytes: Buffer; contentType: string };
  try {
    downloaded = await downloadSupabasePpdbDocument(rows[0][column], tenantId, candidateId, documentKey);
  } catch (error) {
    if (error instanceof Error && "status" in error) {
      const status = Number((error as Error & { status?: number }).status);
      throw new SupabasePpdbError(status || 503, error.message);
    }
    throw error;
  }

  await request("/rest/v1/ppdb_document_access_events", {
    method: "POST",
    headers: { Prefer: "return=minimal" },
    body: JSON.stringify({
      tenant_id: tenantId,
      candidate_id: candidateId,
      actor_user_id: actorUserId,
      document_key: documentKey,
      content_sha256: `\\x${createHash("sha256").update(downloaded.bytes).digest("hex")}`,
    }),
  });
  const extension = downloaded.contentType === "application/pdf" ? "pdf" : downloaded.contentType === "image/png" ? "png" : "jpg";
  return { ...downloaded, fileName: `ppdb-${documentKey}-${candidateId}.${extension}` };
}

const PPDB_UPLOAD_DOCUMENT_KEYS = new Set(["kk", "birthCertificate", "reportCards", "ijazah", "skhun", "pasPhoto"]);

function decodeAdminPpdbDocument(value: unknown) {
  const file = value && typeof value === "object" && !Array.isArray(value) ? value as JsonObject : {};
  const base64 = typeof file.base64 === "string" ? file.base64 : "";
  const contentType = typeof file.mimeType === "string" ? file.mimeType : "";
  const maxBytes = 1024 * 1024;
  if (!base64 || base64.length > Math.ceil(maxBytes / 3) * 4 || base64.length % 4 !== 0
      || !/^[A-Za-z0-9+/]*={0,2}$/.test(base64)) {
    throw new SupabasePpdbError(400, "Ukuran atau encoding berkas tidak valid. Maksimal 1 MB.");
  }
  const bytes = Buffer.from(base64, "base64");
  if (!bytes.length || bytes.length > maxBytes || bytes.toString("base64") !== base64) {
    throw new SupabasePpdbError(400, "Isi berkas kosong atau melebihi batas 1 MB.");
  }
  let detectedType = "";
  if (bytes.subarray(0, 5).toString("ascii") === "%PDF-") detectedType = "application/pdf";
  else if (bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) detectedType = "image/png";
  else if (bytes.subarray(0, 3).equals(Buffer.from([255, 216, 255]))) detectedType = "image/jpeg";
  if (!detectedType || detectedType !== contentType) {
    throw new SupabasePpdbError(400, "Isi berkas tidak sesuai dengan format PDF, JPG, atau PNG.");
  }
  return { bytes, contentType: detectedType };
}

/** Upload a single private attachment to an existing tenant PPDB candidate. */
export async function uploadSupabasePpdbCandidateDocument(
  tenantIdentifier: string,
  actorUserIdentifier: string,
  actorRole: string,
  candidateIdentifier: string,
  documentKey: string,
  input: unknown,
) {
  const { tenantId, actorId, expectedRole } = assertAdminPpdbActor(tenantIdentifier, actorUserIdentifier, actorRole);
  const candidateId = requireUuid(candidateIdentifier);
  if (!PPDB_UPLOAD_DOCUMENT_KEYS.has(documentKey)) throw new SupabasePpdbError(404, "Jenis dokumen PPDB tidak ditemukan.");
  const payload = input && typeof input === "object" && !Array.isArray(input) ? input as JsonObject : {};
  const clientRequestId = String(payload.clientRequestId || "").trim();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(clientRequestId)) {
    throw new SupabasePpdbError(400, "ID permintaan unggah tidak valid.");
  }
  const { bytes, contentType } = decodeAdminPpdbDocument(payload.file);
  await requireActiveTenant(tenantId);

  const candidateParams = new URLSearchParams({ select: "id", tenant_id: `eq.${tenantId}`, id: `eq.${candidateId}`, limit: "2" });
  const candidateRows = await request(`/rest/v1/candidates?${candidateParams.toString()}`);
  if (!Array.isArray(candidateRows) || candidateRows.length !== 1) throw new SupabasePpdbError(404, "Calon santri tidak ditemukan pada tenant ini.");

  const contentSha256 = createHash("sha256").update(bytes).digest("hex");
  const extension = contentType === "application/pdf" ? "pdf" : contentType === "image/png" ? "png" : "jpg";
  const storagePath = `${tenantId}/${candidateId}/${documentKey}-${randomUUID()}.${extension}`;
  try {
    await uploadSupabasePpdbDocument(storagePath, tenantId, candidateId, documentKey, bytes, contentType);
  } catch (error) {
    if (error instanceof PpdbDocumentStorageError) throw new SupabasePpdbError(error.status, error.message);
    throw error;
  }

  try {
    let result: any;
    try {
      result = await request("/rest/v1/rpc/register_admin_ppdb_document_upload", {
        method: "POST",
        body: JSON.stringify({
          p_tenant_id: tenantId,
          p_actor_user_id: actorId,
          p_expected_role: expectedRole,
          p_candidate_id: candidateId,
          p_document_key: documentKey,
          p_client_request_id: clientRequestId,
          p_content_sha256: contentSha256,
          p_content_type: contentType,
          p_storage_path: storagePath,
        }),
      });
    } catch (error) {
      if (error instanceof SupabasePpdbError && error.status === 409) {
        throw new SupabasePpdbError(409, "Lampiran sudah tersedia atau ID permintaan digunakan untuk berkas berbeda.");
      }
      throw error;
    }
    if (!result || typeof result !== "object" || result.documentKey !== documentKey
        || typeof result.storagePath !== "string") {
      throw new SupabasePpdbError(503, "Backend belum mengonfirmasi lampiran PPDB.");
    }
    if (result.storagePath !== storagePath) {
      // A retry after a lost response creates a fresh temporary object. Keep the original committed path.
      try { await removeSupabasePpdbDocument(storagePath, tenantId, candidateId, documentKey); } catch { /* Reconciliation can remove an orphan later. */ }
    }
    return { alreadyApplied: result.alreadyApplied === true, documentKey };
  } catch (error) {
    // Only clean up after a definite database rejection. A network/5xx failure may have committed.
    if (error instanceof SupabasePpdbError && [400, 403, 404, 409].includes(error.status)) {
      try { await removeSupabasePpdbDocument(storagePath, tenantId, candidateId, documentKey); } catch { /* Reconciliation can remove an orphan later. */ }
    }
    throw error;
  }
}

const CORE_FIELDS = new Set(["stage", "notes"]);
// Document completeness is controlled only by the private upload flow, never by a client status patch.
const DOCUMENT_FIELDS = new Set<string>();
const WORKFLOW_FIELDS = new Set(["examScores", "interviewScores", "religiousScores"]);

function pickPatch(value: unknown, allowed: Set<string>, label: string) {
  const input = value && typeof value === "object" && !Array.isArray(value) ? value as JsonObject : {};
  const result: JsonObject = {};
  for (const [key, item] of Object.entries(input)) {
    if (!allowed.has(key)) throw new SupabasePpdbError(400, `Kolom ${label} tidak didukung.`);
    result[key] = item;
  }
  return result;
}

function normalizeWorkflowPatch(value: unknown) {
  const input = pickPatch(value, WORKFLOW_FIELDS, "workflow PPDB");
  const scoreFields: Record<string, { allowed: string[]; min: number; max: number }> = {
    examScores: { allowed: ["math", "science", "english", "tpa", "quran"], min: 0, max: 100 },
    interviewScores: { allowed: ["academicPotential", "personality", "communication"], min: 1, max: 5 },
    religiousScores: { allowed: ["quranFluency", "tajweedMastery", "worshipPractice"], min: 0, max: 100 },
  };
  const result: JsonObject = {};
  for (const [key, rawScores] of Object.entries(input)) {
    if (!rawScores || typeof rawScores !== "object" || Array.isArray(rawScores)) throw new SupabasePpdbError(400, "Nilai PPDB harus berupa objek bidang nilai.");
    const policy = scoreFields[key];
    if (!policy) throw new SupabasePpdbError(400, "Jenis nilai PPDB tidak didukung.");
    const allowed = key === "religiousScores" ? [...policy.allowed, "memorizedJuz", "notes"] : policy.allowed;
    const scores = pickPatch(rawScores, new Set(allowed), "nilai " + key);
    if (key === "religiousScores") {
      for (const field of policy.allowed) {
        if (!(field in scores)) throw new SupabasePpdbError(400, "Penilaian Al-Qur’an dan Tahfidz harus mengisi ketiga nilai.");
      }
      for (const field of ["memorizedJuz", "notes"]) {
        const value = scores[field];
        if (value !== undefined && (typeof value !== "string" || value.length > (field === "notes" ? 4000 : 500))) {
          throw new SupabasePpdbError(400, field === "notes" ? "Catatan penilaian maksimal 4.000 karakter." : "Keterangan hafalan maksimal 500 karakter.");
        }
      }
    }
    for (const [field, score] of Object.entries(scores)) {
      if (!policy.allowed.includes(field)) continue;
      if (typeof score !== "number" || !Number.isInteger(score) || score < policy.min || score > policy.max) {
        throw new SupabasePpdbError(400, "Nilai " + field + " di luar rentang yang diizinkan.");
      }
    }
    result[key] = scores;
  }
  return result;
}

export async function updateSupabasePpdbCandidate(tenantIdentifier: string, actorUserId: string, candidateIdentifier: string, input: unknown) {
  const tenantId = requireUuid(tenantIdentifier);
  await requireActiveTenant(tenantId);
  const actorId = requireUuid(actorUserId);
  const candidateId = requireUuid(candidateIdentifier);
  const patch = input && typeof input === "object" && !Array.isArray(input) ? input as JsonObject : {};
  const core = pickPatch(patch.core, CORE_FIELDS, "PPDB");
  if (core.stage !== undefined && !["Registered", "Document Review", "Entry Exam", "Interview", "Accepted", "Rejected"].includes(String(core.stage))) {
    throw new SupabasePpdbError(400, "Tahap pendaftaran PPDB tidak valid.");
  }
  if (core.notes !== undefined && (typeof core.notes !== "string" || core.notes.length > 4000)) {
    throw new SupabasePpdbError(400, "Catatan PPDB maksimal 4.000 karakter.");
  }
  const workflow = normalizeWorkflowPatch(patch.workflow);
  const documents = pickPatch(patch.documents, DOCUMENT_FIELDS, "dokumen PPDB");
  for (const field of ["kk", "birthCertificate", "reportCards", "ijazah", "skhun", "pasPhoto"]) {
    if (field in documents && typeof documents[field] !== "boolean") throw new SupabasePpdbError(400, "Status kelengkapan dokumen tidak valid.");
  }
  if (!Object.keys(core).length && !Object.keys(workflow).length && !Object.keys(documents).length) {
    throw new SupabasePpdbError(400, "Tidak ada perubahan PPDB untuk disimpan.");
  }
  const result = await request("/rest/v1/rpc/update_ppdb_candidate_guarded", {
    method: "POST",
    body: JSON.stringify({
      p_tenant_id: tenantId,
      p_actor_user_id: actorId,
      p_candidate_id: candidateId,
      p_core_patch: core,
      p_workflow_patch: workflow,
      p_documents_patch: documents,
    }),
  });
  if (result !== true) throw new SupabasePpdbError(404, "Calon santri tidak ditemukan pada tenant ini.");
  return { success: true };
}

export async function getSupabasePpdbCandidateInterviewAppointment(
  tenantIdentifier: string,
  actorUserId: string,
  actorRole: string,
  candidateIdentifier: string,
  includeInterviewNotes = true,
) {
  const { tenantId } = assertAdminPpdbActor(tenantIdentifier, actorUserId, actorRole);
  await requireActiveTenant(tenantId);
  const candidateId = requireUuid(candidateIdentifier);
  const candidateParams = new URLSearchParams({
    select: "id,stage",
    tenant_id: `eq.${tenantId}`,
    id: `eq.${candidateId}`,
    limit: "1",
  });
  const employeeParams = new URLSearchParams({
    select: "id,full_name,job_title,department",
    tenant_id: `eq.${tenantId}`,
    employment_status: "eq.active",
    order: "full_name.asc,id.asc",
    limit: "250",
  });
  const appointmentParams = new URLSearchParams({
    select: includeInterviewNotes
      ? "id,candidate_id,interviewer_employee_id,starts_at,ends_at,status,notes"
      : "id,candidate_id,interviewer_employee_id,starts_at,ends_at,status",
    tenant_id: `eq.${tenantId}`,
    candidate_id: `eq.${candidateId}`,
    order: "updated_at.desc,id.desc",
    limit: "1",
  });
  const [candidateRows, employeeRows, appointmentRows] = await Promise.all([
    request(`/rest/v1/candidates?${candidateParams.toString()}`),
    request(`/rest/v1/hris_employees?${employeeParams.toString()}`),
    request(`/rest/v1/ppdb_interview_appointments?${appointmentParams.toString()}`),
  ]);
  if (!Array.isArray(candidateRows) || candidateRows.length !== 1) {
    throw new SupabasePpdbError(404, "Calon santri tidak ditemukan pada tenant ini.");
  }
  if (!Array.isArray(employeeRows) || !Array.isArray(appointmentRows) || appointmentRows.length > 1) {
    throw new SupabasePpdbError(503, "Pilihan pewawancara atau jadwal belum dapat dimuat.");
  }
  let appointment: JsonObject | null = null;
  if (appointmentRows.length === 1) {
    const row = appointmentRows[0] as JsonObject;
    const status = String(row.status || "");
    if (!["scheduled", "completed", "cancelled"].includes(status)) {
      throw new SupabasePpdbError(503, "Status jadwal wawancara tidak valid.");
    }
    const interviewerId = String(row.interviewer_employee_id || "");
    let interviewer = (employeeRows as JsonObject[]).find((item) => String(item.id) === interviewerId) || null;
    if (!interviewer && /^[0-9a-f-]{36}$/i.test(interviewerId)) {
      const inactiveEmployeeParams = new URLSearchParams({
        select: "id,full_name,job_title,employment_status",
        tenant_id: `eq.${tenantId}`,
        id: `eq.${interviewerId}`,
        limit: "1",
      });
      const inactiveEmployeeRows = await request(`/rest/v1/hris_employees?${inactiveEmployeeParams.toString()}`);
      if (!Array.isArray(inactiveEmployeeRows)) throw new SupabasePpdbError(503, "Identitas pewawancara belum dapat dimuat.");
      interviewer = (inactiveEmployeeRows as JsonObject[])[0] || null;
    }
    appointment = {
      id: String(row.id),
      candidateId,
      interviewerEmployeeId: interviewerId,
      interviewerName: interviewer ? String(interviewer.full_name || "") : "Pegawai tidak aktif",
      interviewerJobTitle: interviewer ? String(interviewer.job_title || "") : "",
      interviewerActive: interviewer ? String(interviewer.employment_status || "active") === "active" : false,
      startsAt: String(row.starts_at || ""),
      endsAt: String(row.ends_at || ""),
      notes: includeInterviewNotes ? String(row.notes || "") : "",
      status,
    };
  }
  return {
    candidateStage: String((candidateRows[0] as JsonObject).stage || ""),
    interviewers: (employeeRows as JsonObject[])
      .filter((row) => /^[0-9a-f-]{36}$/i.test(String(row.id || "")) && String(row.full_name || "").trim())
      .map((row) => ({ id: String(row.id), fullName: String(row.full_name).trim(), jobTitle: String(row.job_title || "").trim(), department: String(row.department || "").trim() })),
    appointment,
  };
}

export async function saveSupabasePpdbInterviewAppointment(
  tenantIdentifier: string,
  actorUserId: string,
  actorRole: string,
  candidateIdentifier: string,
  value: unknown,
) {
  const { tenantId, actorId } = assertAdminPpdbActor(tenantIdentifier, actorUserId, actorRole);
  await requireActiveTenant(tenantId);
  const candidateId = requireUuid(candidateIdentifier);
  const input = value && typeof value === "object" && !Array.isArray(value) ? value as JsonObject : {};
  const interviewerEmployeeId = requireUuid(String(input.interviewerEmployeeId || ""));
  const startsAtDate = new Date(String(input.startsAt || ""));
  const endsAtDate = new Date(String(input.endsAt || ""));
  const hasNotesField = Object.hasOwn(input, "notes");
  if (hasNotesField && typeof input.notes !== "string") throw new SupabasePpdbError(400, "Catatan jadwal tidak valid.");
  const notes = hasNotesField ? input.notes.trim() : null;
  if (!Number.isFinite(startsAtDate.getTime()) || !Number.isFinite(endsAtDate.getTime())
    || startsAtDate.getTime() <= Date.now() || endsAtDate.getTime() <= startsAtDate.getTime()
    || endsAtDate.getTime() - startsAtDate.getTime() > 8 * 60 * 60_000
    || (notes !== null && notes.length > 1000)) {
    throw new SupabasePpdbError(400, "Pilih waktu wawancara yang valid dan catatan maksimal 1.000 karakter.");
  }
  let result: JsonObject;
  try {
    result = await request("/rest/v1/rpc/manage_admin_ppdb_interview_appointment", {
      method: "POST",
      body: JSON.stringify({
        p_tenant_id: tenantId,
        p_actor_user_id: actorId,
        p_action: "schedule",
        p_candidate_id: candidateId,
        p_interviewer_employee_id: interviewerEmployeeId,
        p_starts_at: startsAtDate.toISOString(),
        p_ends_at: endsAtDate.toISOString(),
        p_notes: notes,
      }),
    });
  } catch (error) {
    if (error instanceof SupabasePpdbError && error.status === 409) {
      throw new SupabasePpdbError(409, "Jadwal berbenturan atau calon santri tidak lagi berada pada tahap wawancara.");
    }
    throw error;
  }
  if (!result || typeof result !== "object" || !/^[0-9a-f-]{36}$/i.test(String(result.appointmentId || ""))) {
    throw new SupabasePpdbError(503, "Jadwal wawancara belum dapat disimpan.");
  }
  return { appointmentId: String(result.appointmentId), alreadyApplied: result.alreadyApplied === true, status: String(result.status || "scheduled") };
}

export async function transitionSupabasePpdbInterviewAppointment(
  tenantIdentifier: string,
  actorUserId: string,
  actorRole: string,
  appointmentIdentifier: string,
  action: "cancel" | "complete",
) {
  const { tenantId, actorId } = assertAdminPpdbActor(tenantIdentifier, actorUserId, actorRole);
  await requireActiveTenant(tenantId);
  const appointmentId = requireUuid(appointmentIdentifier);
  const result = await request("/rest/v1/rpc/manage_admin_ppdb_interview_appointment", {
    method: "POST",
    body: JSON.stringify({
      p_tenant_id: tenantId,
      p_actor_user_id: actorId,
      p_action: action,
      p_appointment_id: appointmentId,
    }),
  });
  if (!result || typeof result !== "object" || String(result.appointmentId || "") !== appointmentId) {
    throw new SupabasePpdbError(404, "Jadwal wawancara tidak ditemukan pada tenant ini.");
  }
  return { appointmentId, alreadyApplied: result.alreadyApplied === true, status: String(result.status || "") };
}
