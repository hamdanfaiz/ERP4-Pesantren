import type { AuthUser } from "../contexts/AuthContext";
import { isRolePermissionAllowed } from "../rbac";
import { scheduleAccessFingerprint } from "./offlineAcademicSchedule";
import { readOfflineReference, writeOfflineReference } from "./offlineOutbox";

type User = Pick<AuthUser, "uid" | "tenantId" | "role" | "unitId" | "organizationUnitId" | "modulePermissions">;
type Student = { id: string; name: string };
type Reference = { access: string; savedAt: number; students: Student[]; partial: boolean };
const TTL = 4 * 60 * 60 * 1000;
export function canQueueBoardingDiscipline(user: User) {
  return ["Admin", "SuperAdmin", "Ustadz"].includes(user.role)
    && isRolePermissionAllowed(user.role, "boarding.tab.discipline", user.modulePermissions)
    && isRolePermissionAllowed(user.role, "boarding.action.record-discipline", user.modulePermissions);
}
export function projectDisciplineStudents(rows: unknown[]): Student[] {
  return rows.slice(0, 500).flatMap(value => {
    if (!value || typeof value !== "object") return [];
    const row = value as Record<string, unknown>;
    if (typeof row.id !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(row.id)
      || typeof row.name !== "string" || !row.name.trim()) return [];
    return [{ id: row.id, name: row.name.slice(0, 180) }];
  });
}
export async function saveOfflineDisciplineStudents(user: User, rows: unknown[]) {
  if (!canQueueBoardingDiscipline(user)) return;
  await writeOfflineReference({ tenantId: user.tenantId, actorId: user.uid }, "boarding-discipline-students", {
    access: scheduleAccessFingerprint(user), savedAt: Date.now(),
    students: projectDisciplineStudents(rows), partial: rows.length > 500,
  } satisfies Reference);
}
export async function loadOfflineDisciplineStudents(user: User): Promise<Reference | null> {
  if (!canQueueBoardingDiscipline(user)) return null;
  const ref = await readOfflineReference<Reference>({ tenantId: user.tenantId, actorId: user.uid }, "boarding-discipline-students");
  if (!ref || ref.access !== scheduleAccessFingerprint(user) || !Number.isFinite(ref.savedAt)
    || ref.savedAt > Date.now() || Date.now() - ref.savedAt >= TTL || !Array.isArray(ref.students)) return null;
  return { ...ref, students: projectDisciplineStudents(ref.students) };
}
