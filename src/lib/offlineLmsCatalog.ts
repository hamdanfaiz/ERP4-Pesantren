import type { AuthUser } from "../contexts/AuthContext";
import { isRolePermissionAllowed } from "../rbac";
import { scheduleAccessFingerprint } from "./offlineAcademicSchedule";
import { readOfflineReference, writeOfflineReference } from "./offlineOutbox";

type UserScope = Pick<AuthUser, "uid" | "tenantId" | "role" | "unitId" | "organizationUnitId" | "modulePermissions">;
export type OfflineLmsCourse = { id: string; title: string; grade: string; category: string; status: string };
type Catalog = { access: string; savedAt: number; partial: boolean; courses: OfflineLmsCourse[] };
const TTL = 4 * 60 * 60 * 1000;
const allowed = (u: UserScope) => isRolePermissionAllowed(u.role, "lms.tab.courses", u.modulePermissions);

export function projectOfflineLmsCatalog(rows: unknown[]): OfflineLmsCourse[] {
  const text = (v: unknown) => typeof v === "string" ? v.slice(0, 300) : "";
  return rows.slice(0, 500).flatMap(value => {
    if (!value || typeof value !== "object") return [];
    const row = value as Record<string, unknown>;
    if (!text(row.id) || !text(row.title)) return [];
    return [{ id: text(row.id), title: text(row.title), grade: text(row.grade), category: text(row.category), status: text(row.status) }];
  });
}
export async function saveOfflineLmsCatalog(user: UserScope, courses: unknown[]) {
  if (!allowed(user)) return;
  await writeOfflineReference({ tenantId: user.tenantId, actorId: user.uid }, "lms-catalog", {
    access: scheduleAccessFingerprint(user), savedAt: Date.now(), partial: courses.length > 500,
    courses: projectOfflineLmsCatalog(courses)
  } satisfies Catalog);
}
export async function loadOfflineLmsCatalog(user: UserScope): Promise<Catalog | null> {
  if (!allowed(user)) return null;
  const saved = await readOfflineReference<Catalog>({ tenantId: user.tenantId, actorId: user.uid }, "lms-catalog");
  if (!saved || saved.access !== scheduleAccessFingerprint(user) || !Number.isFinite(saved.savedAt)
    || saved.savedAt > Date.now() || Date.now() - saved.savedAt >= TTL || !Array.isArray(saved.courses)) return null;
  return { ...saved, courses: projectOfflineLmsCatalog(saved.courses) };
}
