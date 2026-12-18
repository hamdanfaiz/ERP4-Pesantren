import type { AuthUser } from "../contexts/AuthContext";
import { isRolePermissionAllowed } from "../rbac";
import { readOfflineReference, writeOfflineReference } from "./offlineOutbox";

const MAX_AGE = 4 * 60 * 60 * 1000;
export type OfflineScheduleRow = {
  id: string; subject: string; day: string; time: string; className: string;
  teacherName: string; room: string; organizationUnitName: string;
};
export type OfflineSchedule = {
  access: string; savedAt: number; partial: boolean; rows: OfflineScheduleRow[];
};

type ScheduleUser = Pick<AuthUser, "uid" | "tenantId" | "role" | "unitId" | "organizationUnitId" | "modulePermissions">;

export function scheduleAccessFingerprint(user: ScheduleUser): string {
  return JSON.stringify([user.tenantId, user.uid, user.role, user.unitId || "", user.organizationUnitId || "", Object.entries(user.modulePermissions || {})
    .sort(([a], [b]) => a.localeCompare(b))]);
}

export function projectOfflineSchedule(rows: unknown[]): OfflineScheduleRow[] {
  const text = (value: unknown) => typeof value === "string" ? value.slice(0, 300) : "";
  return rows.slice(0, 50).flatMap((value) => {
    if (!value || typeof value !== "object") return [];
    const row = value as Record<string, unknown>;
    const id = text(row.id);
    if (!id) return [];
    return [{ id, subject: text(row.subject), day: text(row.day), time: text(row.time),
      className: text(row.className), teacherName: text(row.teacherName), room: text(row.room),
      organizationUnitName: text(row.organizationUnitName) }];
  });
}

export async function saveOfflineSchedule(user: ScheduleUser, rows: unknown[], partial: boolean) {
  if (!isRolePermissionAllowed(user.role, "academic.tab.schedule", user.modulePermissions)) return;
  await writeOfflineReference({ tenantId: user.tenantId, actorId: user.uid }, "academic-schedule", {
    access: scheduleAccessFingerprint(user), savedAt: Date.now(),
    partial: partial || rows.length > 50, rows: projectOfflineSchedule(rows),
  } satisfies OfflineSchedule);
}

export async function loadOfflineSchedule(user: ScheduleUser): Promise<OfflineSchedule | null> {
  if (!isRolePermissionAllowed(user.role, "academic.tab.schedule", user.modulePermissions)) return null;
  const saved = await readOfflineReference<OfflineSchedule>({ tenantId: user.tenantId, actorId: user.uid }, "academic-schedule");
  if (!saved || saved.access !== scheduleAccessFingerprint(user) || !Number.isFinite(saved.savedAt)
    || saved.savedAt > Date.now() || Date.now() - saved.savedAt >= MAX_AGE || !Array.isArray(saved.rows)) return null;
  return { ...saved, rows: projectOfflineSchedule(saved.rows) };
}
