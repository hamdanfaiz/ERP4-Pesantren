import type { AuthUser } from "../contexts/AuthContext";
import { isRolePermissionAllowed } from "../rbac";
import { scheduleAccessFingerprint } from "./offlineAcademicSchedule";
import { readOfflineReference, writeOfflineReference } from "./offlineOutbox";

type UserScope = Pick<AuthUser, "uid" | "tenantId" | "role" | "unitId" | "organizationUnitId" | "modulePermissions">;
type Choice = { id: string; name: string; organizationUnitId?: string | null };
export type OfflineJournalReference = {
  access: string; savedAt: number; unitsEnabled: boolean; unitId: string; unitName: string;
  classes: Choice[]; subjects: Choice[]; teachers: Choice[]; partial: boolean;
};
const TTL = 4 * 60 * 60 * 1000;
export function canQueueJournal(user: UserScope) {
  return isRolePermissionAllowed(user.role, "academic.tab.journal", user.modulePermissions)
    && isRolePermissionAllowed(user.role, "academic.action.write-journal", user.modulePermissions);
}
function choices(values: unknown[], unitId: string, limit: number): Choice[] {
  return values.slice(0, limit).flatMap((value) => {
    if (!value || typeof value !== "object") return [];
    const row = value as Record<string, unknown>;
    if (typeof row.id !== "string" || !row.id || row.id.length > 160
      || typeof row.name !== "string" || !row.name.trim() || row.name.length > 180) return [];
    const organizationUnitId = typeof row.organizationUnitId === "string" ? row.organizationUnitId : null;
    if (unitId && organizationUnitId && organizationUnitId !== unitId) return [];
    return [{ id: row.id, name: row.name, organizationUnitId }];
  });
}
export async function saveOfflineJournal(user: UserScope, input: {
  unitsEnabled: boolean; unitId: string; unitName: string; classes: unknown[]; subjects: unknown[];
  teachers: unknown[]; moreClasses: boolean;
}) {
  if (!canQueueJournal(user)) return;
  const ref: OfflineJournalReference = {
    access: scheduleAccessFingerprint(user), savedAt: Date.now(), unitsEnabled: input.unitsEnabled,
    unitId: input.unitId, unitName: input.unitName.slice(0, 180),
    classes: choices(input.classes, input.unitId, 100), subjects: choices(input.subjects, input.unitId, 200),
    teachers: choices(input.teachers, input.unitId, 200),
    partial: input.moreClasses || input.subjects.length > 200 || input.teachers.length > 200,
  };
  await writeOfflineReference({ tenantId: user.tenantId, actorId: user.uid }, "academic-journal", ref);
}
export async function loadOfflineJournal(user: UserScope): Promise<OfflineJournalReference | null> {
  if (!canQueueJournal(user)) return null;
  const ref = await readOfflineReference<OfflineJournalReference>({ tenantId: user.tenantId, actorId: user.uid }, "academic-journal");
  if (!ref || ref.access !== scheduleAccessFingerprint(user) || !Number.isFinite(ref.savedAt)
    || ref.savedAt > Date.now() || Date.now() - ref.savedAt >= TTL
    || !Array.isArray(ref.classes) || !Array.isArray(ref.subjects) || !Array.isArray(ref.teachers)) return null;
  return { ...ref, classes: choices(ref.classes, ref.unitId, 100), subjects: choices(ref.subjects, ref.unitId, 200),
    teachers: choices(ref.teachers, ref.unitId, 200) };
}
