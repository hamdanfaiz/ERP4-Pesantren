import type { AuthUser } from "../contexts/AuthContext";
import { isRolePermissionAllowed } from "../rbac";
import { scheduleAccessFingerprint } from "./offlineAcademicSchedule";
import { enqueueOffline, offlineScopeKey, readOfflineReference, readQueuedOffline, writeOfflineReference } from "./offlineOutbox";

type UserScope = Pick<AuthUser, "uid" | "tenantId" | "role" | "unitId" | "organizationUnitId" | "modulePermissions">;
export type OfflineLmsAssignment = { id: string; title: string; instructions: string; dueAt: string | null; allowLate: boolean };
type Reference = { access: string; savedAt: number; assignments: OfflineLmsAssignment[]; partial: boolean; queuedIds?: string[] };
const TTL = 4 * 60 * 60 * 1000;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export function canQueueLmsSubmission(user: UserScope) {
  return user.role === "Santri" && isRolePermissionAllowed(user.role, "lms.tab.assessments", user.modulePermissions)
    && isRolePermissionAllowed(user.role, "lms.action.submit-assignment", user.modulePermissions);
}
export function projectOfflineLmsAssignments(assignments: unknown[], submissions: unknown[]) {
  const submitted = new Set(submissions.flatMap(value => value && typeof value === "object"
    ? [String((value as Record<string, unknown>).assignmentId || "")] : []));
  return assignments.slice(0, 500).flatMap(value => {
    if (!value || typeof value !== "object") return [];
    const row = value as Record<string, unknown>;
    if (typeof row.id !== "string" || !uuid.test(row.id) || submitted.has(row.id) || row.status !== "published"
      || typeof row.title !== "string" || !row.title.trim()) return [];
    const dueAt = typeof row.dueAt === "string" && Number.isFinite(Date.parse(row.dueAt)) ? row.dueAt : null;
    if (row.dueAt && !dueAt) return [];
    return [{ id: row.id, title: row.title.slice(0, 180), instructions: typeof row.instructions === "string" ? row.instructions.slice(0, 12000) : "",
      dueAt, allowLate: row.allowLate === true }];
  });
}
export async function saveOfflineLmsSubmissions(user: UserScope, assignments: unknown[], submissions: unknown[]) {
  if (!canQueueLmsSubmission(user)) return;
  await writeOfflineReference({ tenantId: user.tenantId, actorId: user.uid }, "lms-submissions", {
    access: scheduleAccessFingerprint(user), savedAt: Date.now(), partial: assignments.length > 500,
    assignments: projectOfflineLmsAssignments(assignments, submissions)
  } satisfies Reference);
}
export async function loadOfflineLmsSubmissions(user: UserScope): Promise<Reference | null> {
  if (!canQueueLmsSubmission(user)) return null;
  const ref = await readOfflineReference<Reference>({ tenantId: user.tenantId, actorId: user.uid }, "lms-submissions");
  if (!ref || ref.access !== scheduleAccessFingerprint(user) || !Number.isFinite(ref.savedAt)
    || ref.savedAt > Date.now() || Date.now() - ref.savedAt >= TTL || !Array.isArray(ref.assignments)) return null;
  return { ...ref, assignments: projectOfflineLmsAssignments(ref.assignments.map(a => ({ ...a, status: "published" })), []) };
}

export async function queuedLmsSubmissions(user: UserScope): Promise<Record<string, "pending" | "leased" | "blocked" | "queued">> {
  if (!canQueueLmsSubmission(user)) return {};
  const [entries, ref] = await Promise.all([
    readQueuedOffline({ tenantId: user.tenantId, actorId: user.uid }, "lms-submission"),
    loadOfflineLmsSubmissions(user)
  ]);
  return Object.fromEntries([
    ...(Array.isArray(ref?.queuedIds) ? ref.queuedIds : []).filter(id => ref?.assignments.some(a => a.id === id)).map(id => [id, "queued"]),
    ...entries.filter(e => typeof e.record.assignmentId === "string").map(e => [String(e.record.assignmentId), e.state])
  ]) as Record<string, "pending" | "leased" | "blocked" | "queued">;
}

// Serialize the check and write across tabs. The server separately guards other devices.
export async function queueOfflineLmsSubmission(user: UserScope, assignmentId: string, answer: string) {
  const scope = { tenantId: user.tenantId, actorId: user.uid };
  if (!navigator.locks) throw new Error("Penguncian antrean luring tidak tersedia.");
  return navigator.locks.request("erp4:lms-submission:" + offlineScopeKey(scope), async () => {
    const ref = await loadOfflineLmsSubmissions(user);
    const assignment = ref?.assignments.find(a => a.id === assignmentId);
    const responseText = answer.trim();
    if (!assignment || !responseText || responseText.length > 12000
      || (!assignment.allowLate && assignment.dueAt && Date.now() >= Date.parse(assignment.dueAt))) {
      throw new Error("Tugas atau jawaban tidak dapat dimasukkan ke antrean.");
    }
    if ((await queuedLmsSubmissions(user))[assignmentId]) throw new Error("Jawaban tugas sudah berada dalam antrean.");
    const clientRequestId = crypto.randomUUID();
    await enqueueOffline(scope, clientRequestId, "lms-submission",
      { clientRequestId, assignmentId, responseText, resourceUrl: "" });
    // Keep a local marker after acknowledgement until the online snapshot is refreshed.
    // The queue itself remains authoritative if storing this marker fails.
    await writeOfflineReference(scope, "lms-submissions", { ...ref, queuedIds: [...(ref?.queuedIds || []), assignmentId] },
      ref!.savedAt + TTL).catch(() => {});
  });
}
