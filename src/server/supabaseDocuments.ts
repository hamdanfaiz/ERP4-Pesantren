import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { createHash, randomUUID } from "node:crypto";
import { Buffer } from "node:buffer";
import {
  buildDocumentListLogicFilter,
  documentListFilterFingerprint,
  parseDocumentListFilters,
  type DocumentListFilters,
} from "./supabaseDocumentFilters";
import type { DocumentReadAccess } from "./documentPermissions";
import { hasUnresolvedLetterFields, invalidLetterTemplateFields } from "../lib/documentLetterTemplateFields";

const BUCKET = "erp4-private-document-attachments";
const MAX_FILE_SIZE = 25 * 1024 * 1024;

export class SupabaseDocumentError extends Error {
  status: number;
  constructor(status = 503, message = "Layanan Dokumen Digital belum dapat diproses.") {
    super(message);
    this.name = "SupabaseDocumentError";
    this.status = status;
  }
}

let serviceClient: SupabaseClient | null = null;
function getClient(): SupabaseClient {
  const url = String(process.env.SUPABASE_URL || "").trim();
  const key = String(process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (!url || !key) throw new SupabaseDocumentError(503, "Layanan ini belum tersedia saat ini. Silakan hubungi administrator pesantren.");
  if (!serviceClient) serviceClient = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
  return serviceClient;
}

function documentDbRole(role: string) {
  return role === "SuperAdmin" ? "super_admin" : String(role || "").toLowerCase();
}

function isUuid(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function throwServiceError(error: any, fallback: string): never {
  const code = String(error?.code || "");
  const status = Number(error?.status || error?.statusCode || 0);
  if (["23505", "23503", "23514"].includes(code) || status === 409) {
    throw new SupabaseDocumentError(409, "Dokumen bertentangan dengan nomor, status, atau data tenant yang sudah ada.");
  }
  if (["22023", "22007", "22008", "22P02"].includes(code) || status === 400) {
    throw new SupabaseDocumentError(400, "Data Dokumen Digital tidak valid.");
  }
  if (code === "42501" || status === 403) throw new SupabaseDocumentError(403, "Akses Dokumen Digital ditolak oleh kebijakan tenant.");
  if (code === "P0002" || status === 404) throw new SupabaseDocumentError(404, "Dokumen tidak ditemukan pada tenant ini.");
  throw new SupabaseDocumentError(503, fallback);
}

function requiredText(value: unknown, max: number, label: string) {
  const text = typeof value === "string" ? value.trim() : "";
  if (!text || text.length > max || /[\u0000-\u001f\u007f]/.test(text)) {
    throw new SupabaseDocumentError(400, `${label} wajib diisi dan tidak boleh melebihi ${max} karakter.`);
  }
  return text;
}

function optionalText(value: unknown, max: number, label: string) {
  if (value == null || value === "") return null;
  const text = typeof value === "string" ? value.trim() : "";
  if (text.length > max || /[\u0000-\u001f\u007f]/.test(text)) {
    throw new SupabaseDocumentError(400, `${label} tidak valid.`);
  }
  return text || null;
}

function isCalendarDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export type DocumentDraft = {
  clientRequestId: string;
  direction: "incoming" | "outgoing" | "internal";
  subject: string;
  senderName?: string | null;
  recipientName?: string | null;
  documentDate: string;
  summary?: string | null;
};

export async function readSupabaseDocumentLetter(tenantId: string, actorId: string, role: string, documentId: string) {
  if (![tenantId, actorId, documentId].every(isUuid)) throw new SupabaseDocumentError(400, "ID surat tidak valid.");
  const { data, error } = await getClient().rpc("read_tenant_document_letter", {
    p_tenant_id: tenantId, p_actor_user_id: actorId, p_expected_role: documentDbRole(role), p_document_id: documentId,
  });
  if (error) throwServiceError(error, "Surat belum dapat dimuat.");
  if (!data || !Number(data.version)) return data;
  const { data: link, error: linkError } = await getClient().from("document_letter_template_links")
    .select("template_id,template_version").eq("tenant_id", tenantId).eq("document_id", documentId)
    .eq("letter_version", Number(data.version)).maybeSingle();
  if (linkError) throwServiceError(linkError, "Referensi templat belum dapat dimuat.");
  const { data: imprint, error: imprintError } = await getClient().from("document_letter_approval_imprints")
    .select("approver_name,approved_at,letterhead").eq("tenant_id", tenantId).eq("document_id", documentId)
    .eq("letter_version", Number(data.version)).maybeSingle();
  if (imprintError) throwServiceError(imprintError, "Identitas persetujuan belum dapat dimuat.");
  const { data: header, error: headerError } = await getClient().from("document_letter_unit_letterheads")
    .select("unit_id,unit_name,unit_location").eq("tenant_id", tenantId).eq("document_id", documentId)
    .eq("letter_version", Number(data.version)).maybeSingle();
  if (headerError) throwServiceError(headerError, "Kop surat belum dapat dimuat.");
  const { data: signer, error: signerError } = await getClient().from("document_letter_signatories")
    .select("signer_id,signer_name").eq("tenant_id", tenantId).eq("document_id", documentId)
    .eq("letter_version", Number(data.version)).maybeSingle();
  if (signerError) throwServiceError(signerError, "Penandatangan belum dapat dimuat.");
  return { ...data, templateId: link?.template_id || null, templateVersion: link?.template_version || null,
    approval: imprint ? { name: imprint.approver_name, at: imprint.approved_at } : null,
    publicationLetterhead: imprint?.letterhead || null,
    signatory: signer ? { id: signer.signer_id, name: signer.signer_name } : null,
    unitLetterhead: header ? { id: header.unit_id, name: header.unit_name, location: header.unit_location } : null };
}

export async function saveSupabaseDocumentLetter(tenantId: string, actorId: string, role: string, documentId: string,
  input: { requestId?: unknown; version?: unknown; template?: unknown; body?: unknown; templateId?: unknown; templateVersion?: unknown; headerUnitId?: unknown; signerId?: unknown }) {
  if (![tenantId, actorId, documentId, input?.requestId].every(isUuid) ||
    !Number.isSafeInteger(input?.version) || Number(input.version) < 0 ||
    !["custom", "notification", "invitation", "assignment"].includes(String(input.template)) ||
    typeof input.body !== "string" || !input.body.trim() || input.body.trim().length > 12000 ||
    /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(input.body)) {
    throw new SupabaseDocumentError(400, "Isi atau templat surat tidak valid.");
  }
  if (input.templateId != null && (!isUuid(input.templateId) || !Number.isSafeInteger(input.templateVersion) || Number(input.templateVersion) < 1)) {
    throw new SupabaseDocumentError(400, "Referensi templat tidak valid.");
  }
  if (hasUnresolvedLetterFields(input.body)) throw new SupabaseDocumentError(400, "Lengkapi kolom templat sebelum menyimpan surat.");
  if (input.headerUnitId != null && !isUuid(input.headerUnitId)) throw new SupabaseDocumentError(400, "Kop unit tidak valid.");
  if (input.signerId != null && !isUuid(input.signerId)) throw new SupabaseDocumentError(400, "Penandatangan tidak valid.");
  const { data, error } = await getClient().rpc("save_tenant_letter_with_signatory", {
    p_tenant_id: tenantId, p_actor_id: actorId, p_role: documentDbRole(role), p_document_id: documentId,
    p_request_id: input.requestId, p_expected_version: input.version, p_template: input.template, p_body: input.body,
    p_template_id: input.templateId || null, p_template_version: input.templateId ? input.templateVersion : null,
    p_unit_id: input.headerUnitId || null,
    p_signer_id: input.signerId || null,
  });
  if (error) throwServiceError(error, "Surat belum dapat disimpan.");
  return data as { version: number; alreadyApplied: boolean };
}

export async function listSupabaseLetterSignatories(tenantId: string, actorId: string, role: string, unitId: unknown) {
  if (![tenantId, actorId].every(isUuid) || (unitId != null && !isUuid(unitId)))
    throw new SupabaseDocumentError(400, "Unit surat tidak valid.");
  const { data, error } = await getClient().rpc("list_tenant_letter_signatories", {
    p_tenant_id: tenantId, p_actor_id: actorId, p_role: documentDbRole(role), p_unit_id: unitId || null,
  });
  if (error) throwServiceError(error, "Daftar penandatangan belum dapat dimuat.");
  return data as Array<{ id: string; name: string }>;
}

export async function listSupabaseLetterheadUnits(tenantId: string, actorId: string, role: string) {
  if (![tenantId, actorId].every(isUuid)) throw new SupabaseDocumentError(400, "Tenant tidak valid.");
  const { data, error } = await getClient().rpc("list_tenant_letterhead_units", {
    p_tenant_id: tenantId, p_actor_id: actorId, p_role: documentDbRole(role),
  });
  if (error) throwServiceError(error, "Daftar kop unit belum dapat dimuat.");
  const units = data as Array<{ id: string; name: string; location: string }>;
  const { data: profile, error: profileError } = await getClient().from("profiles")
    .select("organization_unit_id").eq("tenant_id", tenantId).eq("user_id", actorId).single();
  if (profileError) throwServiceError(profileError, "Kop unit pengguna belum dapat dimuat.");
  const defaultUnitId = units.find(unit => unit.id === profile.organization_unit_id)?.id || null;
  return { units, defaultUnitId };
}

export async function listSupabaseLetterTemplates(tenantId: string, actorId: string, role: string) {
  if (![tenantId, actorId].every(isUuid)) throw new SupabaseDocumentError(400, "Tenant tidak valid.");
  const { data, error } = await getClient().rpc("list_tenant_letter_templates", {
    p_tenant_id: tenantId, p_actor_id: actorId, p_role: documentDbRole(role),
  });
  if (error) throwServiceError(error, "Templat surat belum dapat dimuat.");
  return data as Array<{ id: string; version: number; name: string; body: string; active: boolean; createdAt: string }>;
}

export async function listSupabaseLetterTemplateHistory(tenantId: string, templateId: unknown) {
  if (!isUuid(tenantId) || !isUuid(templateId)) throw new SupabaseDocumentError(400, "ID templat tidak valid.");
  const { data, error } = await getClient().from("document_letter_template_versions")
    .select("template_id,version,name,body,active,created_at").eq("tenant_id", tenantId).eq("template_id", templateId)
    .order("version", { ascending: false }).limit(100);
  if (error) throwServiceError(error, "Riwayat templat belum dapat dimuat.");
  return (data || []).map(row => ({ id: row.template_id, version: row.version, name: row.name,
    body: row.body, active: row.active, createdAt: row.created_at }));
}

export async function saveSupabaseLetterTemplate(tenantId: string, actorId: string, role: string,
  input: { id?: unknown; requestId?: unknown; version?: unknown; name?: unknown; body?: unknown; active?: unknown }) {
  if (![tenantId, actorId, input.id, input.requestId].every(isUuid) || !Number.isSafeInteger(input.version)
    || Number(input.version) < 0 || typeof input.active !== "boolean" || typeof input.body !== "string"
    || !input.body.trim() || input.body.trim().length > 12000 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(input.body)) {
    throw new SupabaseDocumentError(400, "Data templat surat tidak valid.");
  }
  const name = requiredText(input.name, 120, "Nama templat");
  if (invalidLetterTemplateFields(input.body).length) throw new SupabaseDocumentError(400, "Kolom templat surat tidak valid.");
  if (name.length < 2) throw new SupabaseDocumentError(400, "Nama templat minimal dua karakter.");
  const { data, error } = await getClient().rpc("save_tenant_letter_template", {
    p_tenant_id: tenantId, p_actor_id: actorId, p_role: documentDbRole(role), p_template_id: input.id,
    p_request_id: input.requestId, p_expected_version: input.version, p_name: name, p_body: input.body, p_active: input.active,
  });
  if (error) throwServiceError(error, "Templat surat belum dapat disimpan.");
  return data as { version: number; alreadyApplied: boolean };
}

function validateDocumentDraft(input: DocumentDraft) {
  if (!isUuid(input?.clientRequestId)) throw new SupabaseDocumentError(400, "ID permintaan dokumen tidak valid.");
  const direction = input.direction;
  if (!(["incoming", "outgoing", "internal"] as unknown[]).includes(direction)) {
    throw new SupabaseDocumentError(400, "Jenis dokumen tidak valid.");
  }
  if (!isCalendarDate(input.documentDate)) throw new SupabaseDocumentError(400, "Tanggal dokumen tidak valid.");
  return {
    clientRequestId: input.clientRequestId,
    direction,
    subject: requiredText(input.subject, 240, "Perihal"),
    senderName: optionalText(input.senderName, 200, "Pengirim"),
    recipientName: optionalText(input.recipientName, 200, "Penerima"),
    documentDate: input.documentDate,
    summary: optionalText(input.summary, 2000, "Ringkasan"),
  };
}

export async function createSupabaseDocumentRecord(
  tenantId: string, actorId: string, role: string, rawInput: DocumentDraft,
) {
  if (!isUuid(tenantId) || !isUuid(actorId)) throw new SupabaseDocumentError(403, "Profil tenant Dokumen Digital tidak valid.");
  const input = validateDocumentDraft(rawInput);
  const documentId = randomUUID();
  const { data, error } = await getClient().rpc("register_tenant_document", {
    p_tenant_id: tenantId,
    p_actor_user_id: actorId,
    p_expected_role: documentDbRole(role),
    p_client_request_id: input.clientRequestId,
    p_document_id: documentId,
    p_document_number: null,
    p_direction: input.direction,
    p_subject: input.subject,
    p_sender_name: input.senderName,
    p_recipient_name: input.recipientName,
    p_document_date: input.documentDate,
    p_summary: input.summary,
  });
  if (error) throwServiceError(error, "Dokumen belum dapat didaftarkan.");
  const result = data as { documentId?: string; alreadyApplied?: boolean };
  if (!isUuid(result?.documentId)) throw new SupabaseDocumentError(503, "Respons pendaftaran dokumen tidak valid.");
  return { documentId: result.documentId, alreadyApplied: result.alreadyApplied === true };
}

export async function transitionSupabaseDocument(
  tenantId: string, actorId: string, role: string, documentId: string, nextStatus: string, note?: unknown,
) {
  if (!isUuid(tenantId) || !isUuid(actorId) || !isUuid(documentId)) throw new SupabaseDocumentError(400, "ID dokumen tidak valid.");
  const cleanNote = optionalText(note, 1000, "Catatan");
  const { data, error } = await getClient().rpc("transition_tenant_document", {
    p_tenant_id: tenantId,
    p_actor_user_id: actorId,
    p_expected_role: documentDbRole(role),
    p_document_id: documentId,
    p_next_status: nextStatus,
    p_note: cleanNote,
  });
  if (error) throwServiceError(error, "Perubahan status dokumen belum dapat disimpan.");
  const result = data as { documentId?: string; status?: string; alreadyApplied?: boolean };
  if (!isUuid(result?.documentId) || typeof result.status !== "string") {
    throw new SupabaseDocumentError(503, "Respons perubahan status dokumen tidak valid.");
  }
  return { documentId: result.documentId, status: result.status, alreadyApplied: result.alreadyApplied === true };
}

type DocumentCursor = { createdAt: string; id: string; filterFingerprint: string };
function decodeCursor(raw: unknown, expectedFingerprint: string): DocumentCursor | null {
  if (typeof raw !== "string" || !raw || raw.length > 500) return null;
  try {
    const decoded = JSON.parse(Buffer.from(raw, "base64url").toString("utf8")) as DocumentCursor;
    if (!decoded || typeof decoded.createdAt !== "string" || !isUuid(decoded.id)
      || decoded.filterFingerprint !== expectedFingerprint
      || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|\+00:00)$/.test(decoded.createdAt)) return null;
    return decoded;
  } catch { return null; }
}
function encodeCursor(cursor: DocumentCursor) {
  return Buffer.from(JSON.stringify(cursor), "utf8").toString("base64url");
}

export async function listSupabaseDocumentRecords(
  tenantId: string,
  rawCursor?: unknown,
  rawFilters: { search?: unknown; direction?: unknown; statusGroup?: unknown; view?: unknown } = {},
  access: DocumentReadAccess = { correspondents: true, summary: true, attachmentMetadata: true },
) {
  if (!isUuid(tenantId)) throw new SupabaseDocumentError(403, "Tenant Dokumen Digital tidak valid.");
  let filters: DocumentListFilters;
  try { filters = parseDocumentListFilters(rawFilters); }
  catch (error: any) { throw new SupabaseDocumentError(400, error?.message || "Filter daftar dokumen tidak valid."); }
  const filterFingerprint = documentListFilterFingerprint(filters, tenantId, access);
  const cursor = rawCursor ? decodeCursor(rawCursor, filterFingerprint) : null;
  if (rawCursor && !cursor) throw new SupabaseDocumentError(400, "Penanda halaman dokumen tidak valid.");
  const client = getClient();
  const columns = [
    "id", "document_number", "direction", "subject", "document_date", "status", "created_at", "updated_at",
    ...(access.correspondents ? ["sender_name", "recipient_name"] : []),
    ...(access.summary ? ["summary"] : []),
  ].join(",");
  const select = filters.view === "ocr" ? `${columns},document_attachments!inner(id)` : columns;
  let query = client.from("document_records")
    .select(select)
    .eq("tenant_id", tenantId)
    .order("created_at", { ascending: false }).order("id", { ascending: false }).limit(101);
  if (filters.view === "ocr") query = query.eq("document_attachments.tenant_id", tenantId);
  const forcedDirection = filters.view === "incoming" ? "incoming"
    : filters.view === "outgoing" ? "outgoing"
      : filters.view === "all" ? filters.direction : null;
  if (forcedDirection) query = query.eq("direction", forcedDirection);
  if (filters.view === "approval" || (filters.view === "all" && filters.statusGroup === "approval")) {
    query = query.in("status", ["registered", "in_review", "approved", "rejected"]);
  }
  if (filters.view === "archive" || (filters.view === "all" && filters.statusGroup === "archive")) query = query.eq("status", "archived");
  const cursorCondition = cursor
    ? `created_at.lt.${cursor.createdAt},and(created_at.eq.${cursor.createdAt},id.lt.${cursor.id})`
    : undefined;
  const searchColumns = ["document_number", "subject"];
  if (access.correspondents) searchColumns.push("sender_name", "recipient_name");
  if (access.summary) searchColumns.push("summary");
  const logicFilter = buildDocumentListLogicFilter(filters.search, cursorCondition, searchColumns);
  if (logicFilter) query = query.or(logicFilter);
  const { data: rows, error } = await query;
  if (error) throwServiceError(error, "Daftar dokumen belum dapat dimuat.");
  // Dynamic selects depend on optional field permissions, so the generated
  // Supabase type cannot infer one fixed row shape here.
  const fetched = (rows || []) as unknown as Array<Record<string, any>>;
  const page = fetched.slice(0, 100);
  const ids = page.map((row: any) => String(row.id));
  let attachments: any[] = [];
  if (ids.length && access.attachmentMetadata) {
    const { data, error: attachmentError } = await client.from("document_attachments")
      .select("id,document_id,original_file_name,content_type,file_size,uploaded_at")
      .eq("tenant_id", tenantId).in("document_id", ids)
      .order("uploaded_at", { ascending: false }).order("id", { ascending: false }).limit(1000);
    if (attachmentError) throwServiceError(attachmentError, "Lampiran dokumen belum dapat dimuat.");
    attachments = data || [];
  }
  const byDocument = new Map<string, any[]>();
  for (const row of attachments) {
    const key = String(row.document_id);
    const list = byDocument.get(key) || [];
    list.push({
      id: String(row.id), fileName: String(row.original_file_name), contentType: String(row.content_type),
      fileSize: Number(row.file_size), uploadedAt: String(row.uploaded_at),
    });
    byDocument.set(key, list);
  }
  return {
    documents: page.map((row: any) => ({
      id: String(row.id), documentNumber: String(row.document_number), direction: String(row.direction),
      subject: String(row.subject), senderName: access.correspondents && row.sender_name ? String(row.sender_name) : null,
      recipientName: access.correspondents && row.recipient_name ? String(row.recipient_name) : null,
      documentDate: String(row.document_date), summary: access.summary && row.summary ? String(row.summary) : null,
      status: String(row.status), createdAt: String(row.created_at), updatedAt: String(row.updated_at),
      attachments: byDocument.get(String(row.id)) || [],
    })),
    nextCursor: fetched.length > 100 ? encodeCursor({
      createdAt: String(page[page.length - 1].created_at), id: String(page[page.length - 1].id), filterFingerprint,
    }) : null,
  };
}

type UploadInput = {
  clientRequestId: string; documentId: string; fileName: string; contentType: string;
  fileSize: number; contentSha256: string;
};
function validateUpload(input: UploadInput) {
  const fileName = typeof input?.fileName === "string" ? input.fileName.trim() : "";
  const contentType = String(input?.contentType || "").trim().toLowerCase();
  const fileSize = Number(input?.fileSize);
  const contentSha256 = String(input?.contentSha256 || "").trim().toLowerCase();
  if (!isUuid(input?.clientRequestId) || !isUuid(input?.documentId)) throw new SupabaseDocumentError(400, "ID dokumen atau permintaan upload tidak valid.");
  if (!fileName || fileName.length > 180 || /[\\/\u0000-\u001f\u007f]/.test(fileName) || fileName === "." || fileName === ".." || !fileName.toLowerCase().endsWith(".pdf")) {
    throw new SupabaseDocumentError(400, "Nama lampiran harus berupa nama berkas PDF yang valid.");
  }
  if (contentType !== "application/pdf") throw new SupabaseDocumentError(415, "Lampiran Dokumen Digital saat ini hanya menerima PDF.");
  if (!Number.isSafeInteger(fileSize) || fileSize < 1 || fileSize > MAX_FILE_SIZE) throw new SupabaseDocumentError(413, "Ukuran berkas harus antara 1 byte dan 25 MB.");
  if (!/^[0-9a-f]{64}$/.test(contentSha256)) throw new SupabaseDocumentError(400, "Sidik berkas SHA-256 tidak valid.");
  return { clientRequestId: input.clientRequestId, documentId: input.documentId, fileName, contentType, fileSize, contentSha256 };
}

function pdfSignatureMatches(prefix: Uint8Array) {
  return prefix.length >= 5 && String.fromCharCode(...prefix.subarray(0, 5)) === "%PDF-";
}

async function findStorageObject(path: string) {
  const directory = path.slice(0, path.lastIndexOf("/"));
  const name = path.slice(path.lastIndexOf("/") + 1);
  const { data, error } = await getClient().storage.from(BUCKET).list(directory, { limit: 20, search: name });
  if (error) throwServiceError(error, "Status lampiran pada penyimpanan belum dapat diperiksa.");
  return (data || []).find((row) => row.name === name) || null;
}

async function verifyStorageObject(path: string, expectedSize: number, expectedHash: string) {
  const client = getClient();
  const object = await findStorageObject(path);
  const metadata = object?.metadata as Record<string, unknown> | undefined;
  const size = Number(metadata?.size);
  const contentType = String(metadata?.mimetype || "").toLowerCase();
  if (!object || size !== expectedSize || contentType !== "application/pdf") {
    if (object) await client.storage.from(BUCKET).remove([path]).catch(() => undefined);
    throw new SupabaseDocumentError(422, "Ukuran atau jenis lampiran di penyimpanan tidak sesuai reservasi.");
  }
  const { data: signed, error: signError } = await client.storage.from(BUCKET).createSignedUrl(path, 120);
  if (signError || !signed?.signedUrl) throw new SupabaseDocumentError(503, "Lampiran belum dapat diverifikasi secara privat.");
  const response = await fetch(signed.signedUrl, { cache: "no-store" });
  if (!response.ok || !response.body) throw new SupabaseDocumentError(422, "Isi lampiran belum dapat dibaca dari penyimpanan.");
  const reader = response.body.getReader();
  const hasher = createHash("sha256");
  const prefix: number[] = [];
  let actualSize = 0;
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      actualSize += chunk.value.byteLength;
      if (actualSize > MAX_FILE_SIZE || actualSize > expectedSize) {
        await reader.cancel().catch(() => undefined);
        await client.storage.from(BUCKET).remove([path]).catch(() => undefined);
        throw new SupabaseDocumentError(413, "Ukuran lampiran di penyimpanan melebihi batas.");
      }
      hasher.update(chunk.value);
      if (prefix.length < 16) prefix.push(...chunk.value.subarray(0, 16 - prefix.length));
    }
  } finally { await reader.cancel().catch(() => undefined); }
  if (actualSize !== expectedSize || !pdfSignatureMatches(Uint8Array.from(prefix)) || hasher.digest("hex") !== expectedHash) {
    await client.storage.from(BUCKET).remove([path]).catch(() => undefined);
    throw new SupabaseDocumentError(422, "Isi lampiran tidak cocok dengan data PDF yang didaftarkan.");
  }
  return { fileSize: actualSize, contentType };
}

export async function reserveSupabaseDocumentAttachmentUpload(
  tenantId: string, actorId: string, role: string, rawInput: UploadInput,
) {
  if (!isUuid(tenantId) || !isUuid(actorId)) throw new SupabaseDocumentError(403, "Profil tenant Dokumen Digital tidak valid.");
  const input = validateUpload(rawInput);
  const attachmentId = randomUUID();
  const { data, error } = await getClient().rpc("reserve_tenant_document_attachment_upload", {
    p_tenant_id: tenantId, p_actor_user_id: actorId, p_expected_role: documentDbRole(role),
    p_client_request_id: input.clientRequestId, p_attachment_id: attachmentId,
    p_document_id: input.documentId, p_original_file_name: input.fileName,
    p_declared_file_size: input.fileSize, p_content_sha256: input.contentSha256,
  });
  if (error) throwServiceError(error, "Permintaan upload lampiran belum dapat disimpan.");
  const reservation = data as { attachmentId?: string; storagePath?: string; alreadyCompleted?: boolean };
  if (!isUuid(reservation?.attachmentId) || typeof reservation.storagePath !== "string") throw new SupabaseDocumentError(503, "Respons reservasi lampiran tidak valid.");
  if (reservation.alreadyCompleted) return { alreadyCompleted: true, attachmentId: reservation.attachmentId };
  if (await findStorageObject(reservation.storagePath)) {
    return { alreadyCompleted: false, objectAlreadyUploaded: true, attachmentId: reservation.attachmentId, storagePath: reservation.storagePath };
  }
  const { data: signed, error: signError } = await getClient().storage.from(BUCKET)
    .createSignedUploadUrl(reservation.storagePath, { upsert: false });
  if (signError || !signed?.token || !signed?.signedUrl) throw new SupabaseDocumentError(503, "Tautan upload privat belum dapat dibuat.");
  return {
    alreadyCompleted: false, objectAlreadyUploaded: false, attachmentId: reservation.attachmentId,
    storagePath: reservation.storagePath, uploadToken: signed.token, signedUrl: signed.signedUrl,
  };
}

export async function finalizeSupabaseDocumentAttachmentUpload(
  tenantId: string, actorId: string, role: string, clientRequestId: string,
) {
  if (!isUuid(tenantId) || !isUuid(actorId) || !isUuid(clientRequestId)) throw new SupabaseDocumentError(400, "ID permintaan upload tidak valid.");
  const client = getClient();
  const { data: request, error: requestError } = await client.from("document_attachment_upload_requests")
    .select("attachment_id,document_id,actor_user_id,expected_role,status,declared_file_size,content_sha256,storage_path")
    .eq("tenant_id", tenantId).eq("client_request_id", clientRequestId).maybeSingle();
  if (requestError) throwServiceError(requestError, "Status lampiran belum dapat dimuat.");
  if (!request || request.actor_user_id !== actorId || request.expected_role !== documentDbRole(role)) {
    throw new SupabaseDocumentError(404, "Permintaan lampiran tidak ditemukan pada tenant ini.");
  }
  if (request.status === "completed") return { alreadyApplied: true, attachmentId: String(request.attachment_id) };
  const expectedHash = String(request.content_sha256 || "").replace(/^\\x/i, "").toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(expectedHash)) throw new SupabaseDocumentError(503, "Sidik lampiran belum dapat dimuat.");
  const verified = await verifyStorageObject(String(request.storage_path), Number(request.declared_file_size), expectedHash);
  const { data, error } = await client.rpc("finalize_tenant_document_attachment_upload", {
    p_tenant_id: tenantId, p_actor_user_id: actorId, p_expected_role: documentDbRole(role),
    p_client_request_id: clientRequestId, p_verified_file_size: verified.fileSize,
    p_verified_content_type: verified.contentType, p_verified_content_sha256: expectedHash,
  });
  if (error) {
    if (["P0002", "23514"].includes(String(error?.code || ""))) {
      await client.storage.from(BUCKET).remove([String(request.storage_path)]).catch(() => undefined);
    }
    throwServiceError(error, "Metadata lampiran belum dapat diselesaikan.");
  }
  const result = data as { attachmentId?: string; alreadyApplied?: boolean };
  if (!isUuid(result?.attachmentId)) throw new SupabaseDocumentError(503, "Respons finalisasi lampiran tidak valid.");
  return { alreadyApplied: result.alreadyApplied === true, attachmentId: result.attachmentId, documentId: String(request.document_id) };
}

export async function createSupabaseDocumentAttachmentDownloadUrl(tenantId: string, attachmentId: string) {
  if (!isUuid(tenantId) || !isUuid(attachmentId)) throw new SupabaseDocumentError(404, "Lampiran tidak ditemukan.");
  const client = getClient();
  const { data: attachment, error } = await client.from("document_attachments")
    .select("id,document_id,original_file_name,content_type,file_size,storage_path,uploaded_at")
    .eq("tenant_id", tenantId).eq("id", attachmentId).maybeSingle();
  if (error) throwServiceError(error, "Lampiran dokumen belum dapat dimuat.");
  if (!attachment) throw new SupabaseDocumentError(404, "Lampiran tidak ditemukan pada tenant ini.");
  const { data: signed, error: signError } = await client.storage.from(BUCKET)
    .createSignedUrl(String(attachment.storage_path), 60, { download: String(attachment.original_file_name) });
  if (signError || !signed?.signedUrl) throw new SupabaseDocumentError(503, "Tautan unduh privat belum dapat dibuat.");
  return {
    attachment: {
      id: String(attachment.id), documentId: String(attachment.document_id),
      fileName: String(attachment.original_file_name), contentType: String(attachment.content_type),
      fileSize: Number(attachment.file_size), uploadedAt: String(attachment.uploaded_at),
    },
    signedUrl: signed.signedUrl,
    expiresInSeconds: 60,
  };
}
