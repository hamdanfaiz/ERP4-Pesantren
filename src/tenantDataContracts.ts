export { tenantRecord } from "./tenantRecord";

const LEGACY_DATA_UNAVAILABLE = "Layanan data ini tidak tersedia. Silakan gunakan menu yang tersedia.";

/** Retired Firestore contract: runtime data must use tenant-scoped Supabase APIs. */
export function tenantScopedQuery(
  _firestore: unknown,
  _source: unknown,
  _tenantId: string | null | undefined,
  ..._constraints: unknown[]
): never {
  throw new Error(LEGACY_DATA_UNAVAILABLE);
}
