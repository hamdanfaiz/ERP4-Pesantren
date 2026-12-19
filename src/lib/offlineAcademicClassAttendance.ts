import type { AuthUser } from "../contexts/AuthContext";
import { isRolePermissionAllowed } from "../rbac";
import { isCalendarDate } from "../utils/businessDate";
import { ACADEMIC_ATTENDANCE_STATUSES, type AcademicAttendanceStatus } from "./academicClassAttendanceReport";
import { scheduleAccessFingerprint } from "./offlineAcademicSchedule";
import { enqueueOffline, listOfflineEntries, offlineDeviceEnabled, offlineScopeKey, readOfflineReference,
  removeOfflineReference, writeOfflineReference } from "./offlineOutbox";

type User = Pick<AuthUser, "uid" | "tenantId" | "role" | "unitId" | "organizationUnitId" | "modulePermissions">;
type Student = { id: string; name: string; status: AcademicAttendanceStatus | null };
export type OfflineClassAttendance = {
  access: string; savedAt: number; date: string; classId: string; className: string; revision: number;
  students: { id: string; name: string }[];
};
const TTL = 4 * 60 * 60 * 1000;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const scopeOf = (user: User) => ({ tenantId: user.tenantId, actorId: user.uid });
export function canQueueClassAttendance(user: User) {
  return ["Admin", "SuperAdmin", "Ustadz"].includes(user.role)
    && ["academic.tab.attendance", "academic.field.attendance-roster", "academic.action.record-attendance"]
      .every(p => isRolePermissionAllowed(user.role, p, user.modulePermissions));
}
export function projectOfflineClassAttendance(user: User, input: {
  date: string; classId: string; className: string; revision: number; locked: boolean; students: Student[];
}): OfflineClassAttendance | null {
  if (!canQueueClassAttendance(user) || !isCalendarDate(input.date) || !input.classId.trim() || input.classId.length > 160
    || !input.className.trim() || input.className.length > 180 || input.locked
    || !Number.isSafeInteger(input.revision) || input.revision < 0 || input.students.length > 500) return null;
  const students = input.students.filter(s => s.status === null && uuid.test(s.id) && typeof s.name === "string" && s.name.trim())
    .map(s => ({ id: s.id, name: s.name.slice(0, 180) }));
  if (!students.length || new Set(students.map(s => s.id)).size !== students.length) return null;
  return { access: scheduleAccessFingerprint(user), savedAt: Date.now(), date: input.date,
    classId: input.classId, className: input.className, revision: input.revision, students };
}
export async function saveOfflineClassAttendance(user: User, input: Parameters<typeof projectOfflineClassAttendance>[1]) {
  const scope = scopeOf(user);
  if (!offlineDeviceEnabled(scope)) return;
  const ref = projectOfflineClassAttendance(user, input);
  if (!ref || (await listOfflineEntries(scope)).some(e => e.kind === "academic-class-attendance")) {
    await removeOfflineReference(scope, "academic-class-attendance"); return;
  }
  await writeOfflineReference(scope, "academic-class-attendance", ref);
}
export async function loadOfflineClassAttendance(user: User): Promise<OfflineClassAttendance | null> {
  if (!canQueueClassAttendance(user)) return null;
  const scope = scopeOf(user);
  const ref = await readOfflineReference<OfflineClassAttendance>(scope, "academic-class-attendance");
  if (!ref || ref.access !== scheduleAccessFingerprint(user) || !Number.isFinite(ref.savedAt)
    || ref.savedAt > Date.now() || Date.now() - ref.savedAt >= TTL || !isCalendarDate(ref.date)
    || typeof ref.classId !== "string" || !ref.classId.trim() || ref.classId.length > 160
    || typeof ref.className !== "string" || ref.className.length > 180
    || !Number.isSafeInteger(ref.revision) || ref.revision < 0 || !Array.isArray(ref.students)
    || !ref.students.length || ref.students.length > 500
    || ref.students.some(s => !s || !uuid.test(s.id) || typeof s.name !== "string" || !s.name.trim() || s.name.length > 180)
    || new Set(ref.students.map(s => s.id)).size !== ref.students.length
    || (await listOfflineEntries(scope)).some(e => e.kind === "academic-class-attendance")) return null;
  return ref;
}
export async function queueOfflineClassAttendance(user: User, changes: Record<string, AcademicAttendanceStatus>) {
  const scope = scopeOf(user);
  if (!navigator.locks) throw new Error("Penguncian antrean luring tidak tersedia.");
  return navigator.locks.request("erp4:academic-attendance:" + offlineScopeKey(scope), async () => {
    const ref = await loadOfflineClassAttendance(user);
    if (!ref) throw new Error("Salinan kehadiran sudah tidak tersedia.");
    const ids = new Set(ref.students.map(s => s.id));
    const rows = Object.entries(changes).sort(([a], [b]) => a.localeCompare(b));
    if (!rows.length || rows.some(([id, status]) => !ids.has(id) || !ACADEMIC_ATTENDANCE_STATUSES.includes(status)))
      throw new Error("Kehadiran tidak valid.");
    const id = crypto.randomUUID();
    await enqueueOffline(scope, id, "academic-class-attendance", { clientRequestId: id, requestId: id,
      date: ref.date, classId: ref.classId, revision: ref.revision, action: "mark", reason: null,
      changes: rows.map(([studentId, status]) => ({ id: studentId, status })) });
    await removeOfflineReference(scope, "academic-class-attendance");
  });
}
