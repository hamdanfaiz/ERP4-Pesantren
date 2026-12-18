import type { AuthUser } from "../contexts/AuthContext";
import { isRolePermissionAllowed } from "../rbac";
import { scheduleAccessFingerprint } from "./offlineAcademicSchedule";
import { readOfflineReference, writeOfflineReference } from "./offlineOutbox";

type UserScope = Pick<AuthUser, "uid" | "tenantId" | "role" | "unitId" | "organizationUnitId" | "modulePermissions">;
export type OfflineLibraryBook = { id: string; title: string; author: string; category: string; categoryReferenceId: string;
  isbn: string; totalCopies: number; shelf: string; availableCopies: number };
type Catalog = { access: string; savedAt: number; partial: boolean; books: OfflineLibraryBook[] };
const TTL = 4 * 60 * 60 * 1000;
export function projectOfflineLibraryBooks(rows: unknown[]): OfflineLibraryBook[] {
  const text = (v: unknown) => typeof v === "string" ? v.slice(0, 300) : "";
  const count = (v: unknown) => typeof v === "number" && Number.isSafeInteger(v) && v >= 0 ? v : 0;
  return rows.slice(0, 500).flatMap(value => {
    if (!value || typeof value !== "object") return [];
    const row = value as Record<string, unknown>;
    if (!text(row.id) || !text(row.title)) return [];
    return [{ id: text(row.id), title: text(row.title), author: text(row.author), category: text(row.category),
      categoryReferenceId: text(row.categoryReferenceId), isbn: text(row.isbn), shelf: text(row.shelf),
      totalCopies: count(row.totalCopies), availableCopies: Math.min(count(row.availableCopies), count(row.totalCopies)) }];
  });
}
const allowed = (u: UserScope) => isRolePermissionAllowed(u.role, "library.tab.catalog", u.modulePermissions);
export async function saveOfflineLibraryCatalog(u: UserScope, books: unknown[]) {
  if (!allowed(u)) return;
  await writeOfflineReference({ tenantId: u.tenantId, actorId: u.uid }, "library-catalog", {
    access: scheduleAccessFingerprint(u), savedAt: Date.now(), partial: books.length > 500,
    books: projectOfflineLibraryBooks(books),
  } satisfies Catalog);
}
export async function loadOfflineLibraryCatalog(u: UserScope): Promise<Catalog | null> {
  if (!allowed(u)) return null;
  const saved = await readOfflineReference<Catalog>({ tenantId: u.tenantId, actorId: u.uid }, "library-catalog");
  if (!saved || saved.access !== scheduleAccessFingerprint(u) || !Number.isFinite(saved.savedAt)
    || saved.savedAt > Date.now() || Date.now() - saved.savedAt >= TTL || !Array.isArray(saved.books)) return null;
  return { ...saved, books: projectOfflineLibraryBooks(saved.books) };
}
