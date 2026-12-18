import type { AuthUser } from "../contexts/AuthContext";
import { isRolePermissionAllowed } from "../rbac";
import { scheduleAccessFingerprint } from "./offlineAcademicSchedule";
import { readOfflineReference, removeOfflineReference, writeOfflineReference } from "./offlineOutbox";

type UserScope = Pick<AuthUser, "uid" | "tenantId" | "role" | "unitId" | "organizationUnitId" | "modulePermissions">;
type Student = { id: string; name: string; nis: string; halaqahId: string };
type Snapshot = { access: string; savedAt: number; students: Student[] };
const MAX_AGE = 4 * 60 * 60 * 1000;

function canRead(user: UserScope) {
  return isRolePermissionAllowed(user.role, "tahfidz.action.record-setoran", user.modulePermissions);
}
function projectStudents(rows: unknown[]): Student[] {
  const text = (value: unknown, max: number) => typeof value === "string" ? value.slice(0, max) : "";
  return rows.slice(0, 500).flatMap(value => {
    if (!value || typeof value !== "object") return [];
    const row = value as Record<string, unknown>;
    const id = text(row.id, 100), halaqahId = text(row.halaqahId, 100), name = text(row.name, 180);
    return id && halaqahId && name ? [{ id, name, nis: text(row.nis, 80), halaqahId }] : [];
  });
}
export async function saveOfflineTahfidzRoster(user: UserScope, rows: unknown[]) {
  if (!canRead(user)) return;
  await writeOfflineReference({ tenantId: user.tenantId, actorId: user.uid }, "tahfidz-roster", {
    access: scheduleAccessFingerprint(user), savedAt: Date.now(), students: projectStudents(rows),
  } satisfies Snapshot);
}
export async function loadOfflineTahfidzRoster(user: UserScope): Promise<Student[] | null> {
  if (!canRead(user)) return null;
  const saved = await readOfflineReference<Snapshot>({ tenantId: user.tenantId, actorId: user.uid }, "tahfidz-roster");
  if (!saved || saved.access !== scheduleAccessFingerprint(user) || !Number.isFinite(saved.savedAt)
    || saved.savedAt > Date.now() || Date.now() - saved.savedAt >= MAX_AGE || !Array.isArray(saved.students)) return null;
  return projectStudents(saved.students);
}
export async function clearOfflineTahfidzRoster(user: UserScope) {
  await removeOfflineReference({ tenantId: user.tenantId, actorId: user.uid }, "tahfidz-roster");
}
