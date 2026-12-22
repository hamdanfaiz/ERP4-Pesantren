import { getAccessToken } from "../authSession";
import { isCompleteTenantNamingSeriesCatalog } from "../lib/namingSeriesCatalog.js";

export { isCompleteTenantNamingSeriesCatalog, TENANT_NAMING_SERIES_KEYS } from "../lib/namingSeriesCatalog.js";

export type SupabaseStructureCategory = "Gedung" | "Kamar" | "Kelas";

export type SupabaseReferenceDomain =
  | "academic_subject"
  | "academic_curriculum"
  | "academic_assessment_type"
  | "academic_grade_level"
  | "cbt_question_template"
  | "hris_job_title"
  | "facility_resource"
  | "finance_fee_type"
  | "finance_expense_category"
  | "marketplace_product_category"
  | "cooperative_product_category"
  | "cooperative_supplier_category"
  | "library_book_category"
  | "healthcare_medicine_category"
  | "healthcare_medicine_unit"
  | "ga_asset_category"
  | "ga_inventory_category"
  | "ga_inventory_unit"
  | "kitchen_inventory_category";

export type SupabaseReferenceItem = {
  id: string;
  domain: SupabaseReferenceDomain;
  code: string;
  name: string;
  nisGradeCode: string | null;
  description: string;
  status: "active" | "inactive";
  organizationUnitId: string | null;
  createdAt: string;
  updatedAt: string;
};

export type TenantNamingSeriesKey = "nis" | "ppdb_registration" | "employee_number" | "building_code" | "room_code" | "class_code" | "document_number" | "finance_receipt" | "asset_code" | "inventory_item_code" | "donation_receipt" | "waqf_asset_code" | "laundry_order_number" | "cooperative_product_sku" | "marketplace_product_sku" | "tahfidz_certificate";
export type TenantNamingSeries = {
  seriesKey: TenantNamingSeriesKey;
  moduleId: "master-data" | "ppdb" | "hris" | "document" | "finance" | "ga" | "donation" | "laundry" | "cooperative" | "marketplace" | "tahfidz";
  displayName: string;
  description: string;
  formatTemplate: string;
  sequenceWidth: number;
  resetPeriod: "never" | "yearly" | "monthly";
  startNumber: number;
  isActive: boolean;
  updatedAt: string;
};

export interface SupabaseStructureRecord {
  id: string;
  name: string;
  category: SupabaseStructureCategory;
  type?: SupabaseStructureCategory;
  status?: string;
  parentId?: string;
  parentCode?: string;
  grade?: string;
  gradeLevelReferenceId?: string;
  capacity?: number | string;
  occupied?: number;
  gender?: string;
  genderRestriction?: string;
  location?: string;
  building?: string;
  [key: string]: unknown;
}

export type SupabaseMasterDataAuditEntry = {
  id: string;
  actorUserId: string | null;
  entityType: "student" | "structure";
  entityCategory: "Gedung" | "Kamar" | "Kelas" | null;
  entityId: string;
  action: "created" | "updated" | "archived" | "deleted";
  changedFields: string[];
  changeSource: "master_data" | "master_data_import" | "ppdb_onboarding" | "boarding_runtime" | "legacy_import" | "system";
  occurredAt: string;
};

export type SupabaseMasterDataAuditPage = {
  records: SupabaseMasterDataAuditEntry[];
  pageSize: number;
  hasMore: boolean;
  nextCursor: string | null;
};

async function requestMasterData<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = await getAccessToken();
  if (!token) throw new Error("Sesi Anda telah berakhir. Silakan masuk kembali.");
  const headers = new Headers(init.headers || {});
  headers.set("Authorization", "Bearer " + token);
  headers.set("Accept", "application/json");
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  const response = await fetch(path, { ...init, headers, cache: "no-store" });
  const payload: any = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || "Data induk belum dapat diproses.");
  return payload as T;
}

export async function listSupabaseTenantNamingSeries(): Promise<TenantNamingSeries[]> {
  const result = await requestMasterData<{ records: TenantNamingSeries[] }>("/api/master-data/naming-series");
  if (!isCompleteTenantNamingSeriesCatalog(result.records)) {
    throw new Error("Pengaturan seri penomoran pesantren belum lengkap.");
  }
  return result.records;
}

export async function saveSupabaseTenantNamingSeries(
  input: Pick<TenantNamingSeries, "seriesKey" | "formatTemplate" | "sequenceWidth" | "resetPeriod" | "startNumber" | "isActive">,
): Promise<TenantNamingSeries> {
  const result = await requestMasterData<{ record: TenantNamingSeries }>(
    "/api/master-data/naming-series/" + encodeURIComponent(input.seriesKey),
    {
      method: "PUT",
      body: JSON.stringify({ ...input, clientRequestId: crypto.randomUUID() }),
    },
  );
  if (!result.record || result.record.seriesKey !== input.seriesKey) {
    throw new Error("Perubahan seri penomoran belum dapat diverifikasi.");
  }
  return result.record;
}

export async function listSupabaseReferenceItems(domain: SupabaseReferenceDomain, includeInactive = false) {
  const params = new URLSearchParams({ domain });
  if (includeInactive) params.set("includeInactive", "true");
  const result = await requestMasterData<{ records: SupabaseReferenceItem[] }>("/api/master-data/references?" + params.toString());
  return Array.isArray(result.records) ? result.records : [];
}

export async function saveSupabaseReferenceItem(
  domain: SupabaseReferenceDomain,
  record: Pick<SupabaseReferenceItem, "code" | "name" | "description" | "status" | "organizationUnitId" | "nisGradeCode">,
  id?: string,
) {
  const path = id
    ? "/api/master-data/references/" + encodeURIComponent(domain) + "/" + encodeURIComponent(id)
    : "/api/master-data/references/" + encodeURIComponent(domain);
  const result = await requestMasterData<{ record: SupabaseReferenceItem }>(path, {
    method: id ? "PUT" : "POST",
    body: JSON.stringify({ record }),
  });
  return result.record;
}

export async function listSupabaseMasterDataStructures() {
  const result = await requestMasterData<{ records: SupabaseStructureRecord[] }>("/api/master-data/structures");
  return Array.isArray(result.records) ? result.records : [];
}

export async function listSupabaseMasterDataAuditPage(options: {
  cursor?: string | null;
  pageSize?: number;
  action?: string;
  entityType?: string;
} = {}) {
  const params = new URLSearchParams({ pageSize: String(options.pageSize ?? 50) });
  if (options.cursor) params.set("cursor", options.cursor);
  if (options.action && options.action !== "all") params.set("action", options.action);
  if (options.entityType && options.entityType !== "all") params.set("entityType", options.entityType);
  return requestMasterData<SupabaseMasterDataAuditPage>("/api/master-data/audit?" + params.toString());
}

export async function upsertSupabaseMasterDataStructure(
  category: SupabaseStructureCategory,
  record: Record<string, unknown>
) {
  const id = typeof record.id === "string" ? record.id.trim() : "";
  const path = id
    ? "/api/master-data/structures/" + encodeURIComponent(category) + "/" + encodeURIComponent(id)
    : "/api/master-data/structures/" + encodeURIComponent(category);
  const result = await requestMasterData<{ record: SupabaseStructureRecord }>(
    path,
    { method: id ? "PUT" : "POST", body: JSON.stringify({ record }) }
  );
  return result.record;
}

export async function deleteSupabaseMasterDataStructure(
  category: SupabaseStructureCategory,
  recordId: string
) {
  return requestMasterData<{ deleted: boolean }>(
    "/api/master-data/structures/" + encodeURIComponent(category) + "/" + encodeURIComponent(recordId),
    { method: "DELETE" }
  );
}

export async function migrateLegacySupabaseMasterDataStructures(apply: false): Promise<{
  dryRun: true;
  sourceCount: number;
  planned: number;
  imported: number;
  skipped: number;
  errors: Array<{ id: string; category: string; message: string }>;
  warnings: Array<{ id: string; category: string; message: string }>;
}>;
export async function migrateLegacySupabaseMasterDataStructures(apply: true): Promise<{
  dryRun: false;
  sourceCount: number;
  planned: number;
  imported: number;
  skipped: number;
  errors: Array<{ id: string; category: string; message: string }>;
  warnings: Array<{ id: string; category: string; message: string }>;
}>;
export async function migrateLegacySupabaseMasterDataStructures(apply: boolean) {
  return requestMasterData<any>("/api/master-data/structures/migrate", {
    method: "POST",
    body: JSON.stringify(apply
      ? { apply: true, confirm: "IMPORT_MASTER_DATA_STRUCTURES" }
      : { apply: false }),
  });
}


export type LegacyStudentMigrationResult = {
  dryRun: boolean;
  sourceCount: number;
  planned: number;
  imported: number;
  skipped: number;
  errors: Array<{ id: string; category: string; message: string }>;
  warnings: Array<{ id: string; category: string; message: string }>;
};

export async function migrateLegacySupabaseStudents(apply: false): Promise<LegacyStudentMigrationResult>;
export async function migrateLegacySupabaseStudents(apply: true): Promise<LegacyStudentMigrationResult>;
export async function migrateLegacySupabaseStudents(apply: boolean) {
  return requestMasterData<LegacyStudentMigrationResult>("/api/master-data/students/migrate", {
    method: "POST",
    body: JSON.stringify(apply
      ? { apply: true, confirm: "IMPORT_LEGACY_MASTER_DATA_STUDENTS" }
      : { apply: false }),
  });
}

export type SupabaseRoomAssignmentResult = {
  success: true;
  alreadyAssigned?: boolean;
  alreadyUnassigned?: boolean;
  studentId: string;
  previousRoomId?: string | null;
  roomId: string | null;
  buildingId?: string | null;
  occupied?: number;
  capacity?: number;
};

export async function assignSupabaseStudentRoom(
  studentId: string,
  roomId: string | null,
  buildingId?: string | null
): Promise<SupabaseRoomAssignmentResult> {
  return requestMasterData<SupabaseRoomAssignmentResult>(
    "/api/boarding/students/" + encodeURIComponent(studentId) + "/room",
    { method: "PUT", body: JSON.stringify({ roomId, buildingId: buildingId ?? null }) }
  );
}

export type SupabaseBoardingStudent = {
  id: string;
  supabaseId: string;
  sourceRecordId: string | null;
  name: string;
  gender: "L" | "P" | null;
  grade: string | null;
  nis: string | null;
  classId: string | null;
  className: string | null;
  roomId: string | null;
  room: string | null;
  dormitoryId: string | null;
  dormitory: string | null;
  status: string;
};

export type SupabaseStudentRoomAssignmentHistoryEntry = {
  id: number;
  eventType: "baseline_snapshot" | "initial_assignment" | "assigned" | "moved" | "unassigned" | "building_changed";
  previousRoomName: string | null;
  roomName: string | null;
  previousBuildingName: string | null;
  buildingName: string | null;
  changedByName: string;
  changeSource: "boarding_runtime" | "master_data" | "legacy_import" | "ppdb_onboarding" | "migration_baseline" | "system";
  changedAt: string;
};

export async function listSupabaseStudentRoomAssignmentHistory(
  studentId: string
): Promise<SupabaseStudentRoomAssignmentHistoryEntry[]> {
  const result = await requestMasterData<{ records: SupabaseStudentRoomAssignmentHistoryEntry[] }>(
    "/api/master-data/students/" + encodeURIComponent(studentId) + "/room-history"
  );
  return Array.isArray(result.records) ? result.records : [];
}

export async function listSupabaseBoardingSnapshot(): Promise<{
  structures: SupabaseStructureRecord[];
  students: SupabaseBoardingStudent[];
}> {
  const result = await requestMasterData<{ structures: SupabaseStructureRecord[]; students: SupabaseBoardingStudent[] }>(
    "/api/boarding/snapshot"
  );
  return {
    structures: Array.isArray(result.structures) ? result.structures : [],
    students: Array.isArray(result.students) ? result.students : [],
  };
}

export interface SupabaseMasterDataStudentRecord {
  id: string;
  supabaseId: string;
  sourceRecordId: string | null;
  name: string;
  nis: string;
  nik: string;
  nisn: string;
  hasNik?: boolean;
  hasNisn?: boolean;
  gender: string;
  grade: string;
  classId: string | null;
  className: string;
  roomId: string | null;
  room: string;
  dormitoryId: string | null;
  dormitory: string;
  status: string;
  [key: string]: unknown;
}

export type SupabaseMasterDataStudentPageOptions = {
  page: number;
  pageSize?: number;
  cursor?: string | null;
  search?: string;
  statuses?: string[];
  gender?: "ALL" | "L" | "P";
  grade?: string;
  dormitory?: string;
  completeness?: "ALL" | "WITH_NIK" | "WITH_WALI" | "WITHOUT_WALI";
};

export type MasterDataTransferKind = "students" | "structures";
export type MasterDataTransferPreviewItem = {
  row: number;
  id: string;
  name: string;
  status: "ready" | "skip" | "error";
  messages: string[];
};
export type MasterDataTransferPreview = {
  rowCount: number;
  readyCount: number;
  skippedCount: number;
  errorCount: number;
  items: MasterDataTransferPreviewItem[];
};
export type MasterDataTransferResult = {
  rowCount: number;
  imported: number;
  skipped: number;
  errorCount: number;
  errors: Array<{ row: number; id: string; message: string }>;
};

export async function listSupabaseMasterDataStudentsPage(
  options: SupabaseMasterDataStudentPageOptions,
): Promise<{ records: SupabaseMasterDataStudentRecord[]; page: number; pageSize: number; hasMore: boolean; nextCursor: string | null }> {
  const params = new URLSearchParams({
    page: String(options.page),
    pageSize: String(options.pageSize ?? 10),
  });
  if (options.cursor) params.set("cursor", options.cursor);
  const search = String(options.search || "").trim();
  if (search) params.set("search", search);
  for (const status of options.statuses || []) params.append("status", status);
  if (options.gender && options.gender !== "ALL") params.set("gender", options.gender);
  if (options.grade) params.set("grade", options.grade);
  if (options.dormitory) params.set("dormitory", options.dormitory);
  if (options.completeness && options.completeness !== "ALL") params.set("completeness", options.completeness);
  const result = await requestMasterData<{
    records: SupabaseMasterDataStudentRecord[];
    page: number;
    pageSize: number;
    hasMore: boolean;
    nextCursor: string | null;
  }>("/api/master-data/students?" + params.toString());
  if (!Array.isArray(result.records) || typeof result.hasMore !== "boolean"
    || (result.nextCursor !== null && typeof result.nextCursor !== "string")) {
    throw new Error("Respons halaman data santri dari server tidak valid.");
  }
  return { ...result, records: result.records };
}

export async function getSupabaseMasterDataStudentDetails(identifier: string): Promise<SupabaseMasterDataStudentRecord> {
  const result = await requestMasterData<{ record: SupabaseMasterDataStudentRecord }>(
    "/api/master-data/students/" + encodeURIComponent(identifier),
  );
  if (!result.record || typeof result.record.id !== "string") {
    throw new Error("Rincian santri tidak dapat diverifikasi.");
  }
  return result.record;
}

export async function upsertSupabaseMasterDataStudent(
  record: Record<string, unknown>
): Promise<SupabaseMasterDataStudentRecord> {
  const sourceId = typeof record.id === "string" ? record.id.trim() : "";
  const supabaseId = typeof record.supabaseId === "string" ? record.supabaseId.trim() : "";
  const identifier = supabaseId || sourceId;
  const result = await requestMasterData<{ record: SupabaseMasterDataStudentRecord }>(
    identifier ? "/api/master-data/students/" + encodeURIComponent(identifier) : "/api/master-data/students",
    { method: identifier ? "PUT" : "POST", body: JSON.stringify({ record }) }
  );
  return result.record;
}

export async function archiveSupabaseMasterDataStudent(record: Pick<SupabaseMasterDataStudentRecord, "id" | "supabaseId">) {
  const identifier = record.supabaseId || record.id;
  if (!identifier) throw new Error("ID santri wajib diisi.");
  return requestMasterData<{ success: boolean; alreadyArchived?: boolean; studentId: string }>(
    "/api/master-data/students/" + encodeURIComponent(identifier),
    { method: "DELETE" }
  );
}

export async function exportSupabaseMasterDataStudents(includeSensitive: boolean) {
  const params = new URLSearchParams({ includeSensitive: includeSensitive ? "true" : "false" });
  const result = await requestMasterData<{ records: SupabaseMasterDataStudentRecord[] }>(
    "/api/master-data/students/export?" + params.toString(),
  );
  if (!Array.isArray(result.records)) throw new Error("Data ekspor santri dari server tidak valid.");
  return result.records;
}

export async function previewSupabaseMasterDataImport(
  kind: MasterDataTransferKind,
  rows: Array<Record<string, string>>,
  category?: SupabaseStructureCategory,
) {
  const isStructure = kind === "structures";
  const result = await requestMasterData<MasterDataTransferPreview>(
    isStructure ? "/api/master-data/structures/import/preview" : "/api/master-data/students/import/preview",
    {
      method: "POST",
      body: JSON.stringify(isStructure ? { category, rows } : { rows }),
    },
  );
  if (!Array.isArray(result.items) || !Number.isFinite(result.errorCount)) {
    throw new Error("Hasil pratinjau impor dari server tidak valid.");
  }
  return result;
}

export async function applySupabaseMasterDataImport(
  kind: MasterDataTransferKind,
  rows: Array<Record<string, string>>,
  category?: SupabaseStructureCategory,
) {
  const isStructure = kind === "structures";
  const result = await requestMasterData<MasterDataTransferResult>(
    isStructure ? "/api/master-data/structures/import/apply" : "/api/master-data/students/import/apply",
    {
      method: "POST",
      body: JSON.stringify(isStructure ? { category, rows } : { rows }),
    },
  );
  if (!Array.isArray(result.errors) || !Number.isFinite(result.imported)) {
    throw new Error("Hasil impor dari server tidak valid.");
  }
  return result;
}
