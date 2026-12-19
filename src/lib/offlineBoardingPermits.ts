import type { AuthUser } from "../contexts/AuthContext";
import { isRolePermissionAllowed } from "../rbac";
import { scheduleAccessFingerprint } from "./offlineAcademicSchedule";
import { readOfflineReference, writeOfflineReference } from "./offlineOutbox";

type UserScope = Pick<AuthUser, "uid" | "tenantId" | "role" | "unitId" | "organizationUnitId" | "modulePermissions" | "linkedSantriId" | "tenantTimeZone">;
type Student = { id: string; name: string; nis: string; roomId: string | null };
type Reference = { access: string; savedAt: number; students: Student[]; partial: boolean };
const TTL = 4 * 60 * 60 * 1000;
export function canQueueBoardingPermit(user: UserScope) {
  return isRolePermissionAllowed(user.role, "boarding.tab.permits", user.modulePermissions)
    && isRolePermissionAllowed(user.role, "boarding.action.request-permit", user.modulePermissions);
}
function access(user: UserScope) {
  return JSON.stringify([scheduleAccessFingerprint(user), user.linkedSantriId || "", user.tenantTimeZone || ""]);
}
export function projectPermitStudents(rows: unknown[]): Student[] {
  const text = (v: unknown, limit: number) => typeof v === "string" ? v.slice(0, limit) : "";
  return rows.slice(0, 500).flatMap(value => {
    if (!value || typeof value !== "object") return [];
    const row = value as Record<string, unknown>;
    const id = typeof row.id === "string" ? row.id : "", name = text(row.name, 180);
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id) || !name) return [];
    return [{ id, name, nis: text(row.nis, 80), roomId: text(row.roomId, 36) || null }];
  });
}
export async function saveOfflinePermitStudents(user: UserScope, rows: unknown[]) {
  if (!canQueueBoardingPermit(user)) return;
  await writeOfflineReference({ tenantId: user.tenantId, actorId: user.uid }, "boarding-permit-students", {
    access: access(user), savedAt: Date.now(), students: projectPermitStudents(rows), partial: rows.length > 500,
  } satisfies Reference);
}
export async function loadOfflinePermitStudents(user: UserScope): Promise<Reference | null> {
  if (!canQueueBoardingPermit(user)) return null;
  const ref = await readOfflineReference<Reference>({ tenantId: user.tenantId, actorId: user.uid }, "boarding-permit-students");
  if (!ref || ref.access !== access(user) || !Number.isFinite(ref.savedAt) || ref.savedAt > Date.now()
    || Date.now() - ref.savedAt >= TTL || !Array.isArray(ref.students)) return null;
  return { ...ref, students: projectPermitStudents(ref.students) };
}
