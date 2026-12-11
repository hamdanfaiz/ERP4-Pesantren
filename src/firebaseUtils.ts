import type { Dispatch, SetStateAction } from "react";

/** Compatibility surface for retired screens; active modules use Supabase APIs. */
export enum OperationType {
  CREATE = "create",
  UPDATE = "update",
  DELETE = "delete",
  LIST = "list",
  GET = "get",
  WRITE = "write",
}

const LEGACY_DATA_UNAVAILABLE = "Layanan data ini tidak tersedia. Silakan gunakan menu yang tersedia.";

function legacyDataUnavailableError() {
  return new Error(LEGACY_DATA_UNAVAILABLE);
}

/** Retired callers must fail without logging identity or record details. */
export function handleFirestoreError(_error: unknown, _operationType: OperationType, _path: string | null): never {
  throw legacyDataUnavailableError();
}

/** Firestore query construction is disabled; use a tenant-scoped Supabase API. */
export function tenantScopedQuery(_source: unknown, _tenantId: string | null | undefined, ..._constraints: unknown[]): never {
  throw legacyDataUnavailableError();
}

/** Preserve the pure tenant validation helper for legacy code that still compiles. */
export function tenantRecord<T extends Record<string, unknown>>(
  tenantId: string | null | undefined,
  data: T,
): T & { tenantId: string } {
  const activeTenantId = typeof tenantId === "string" ? tenantId.trim() : "";
  if (!activeTenantId) throw new Error("Tenant aktif wajib tersedia untuk menyimpan data.");
  if (typeof data.tenantId === "string" && data.tenantId !== activeTenantId) {
    throw new Error("Record berasal dari tenant lain dan tidak dapat disimpan.");
  }
  return { ...data, tenantId: activeTenantId };
}

type LegacyOperationalRecord = { id: string; tenantId?: string; [key: string]: unknown };

/** Compatibility hook for retired pages: it exposes no data source or persistence. */
export function useTenantOperationalCollection<T extends LegacyOperationalRecord>(
  _collectionName: string,
  _tenantId?: string | null,
  _ownerUid?: string | null,
): {
  records: T[];
  setRecords: Dispatch<SetStateAction<T[]>>;
  loading: boolean;
  error: string;
} {
  const setRecords: Dispatch<SetStateAction<T[]>> = () => {
    throw legacyDataUnavailableError();
  };
  return { records: [], setRecords, loading: false, error: LEGACY_DATA_UNAVAILABLE };
}
