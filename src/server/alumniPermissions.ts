import { isRolePermissionAllowed, type UserRole } from "../rbac";

export type AlumniPermissionActor = {
  role: string;
  modulePermissions?: Record<string, boolean> | null;
};

export const ALUMNI_TAB_PERMISSION_IDS = {
  directory: "alumni.tab.directory",
  tracer: "alumni.tab.tracer",
  community: "alumni.tab.community",
  donations: "alumni.tab.donations",
} as const;

export type AlumniTabId = keyof typeof ALUMNI_TAB_PERMISSION_IDS;

export function hasAlumniPermission(actor: AlumniPermissionActor, permissionId: string): boolean {
  return isRolePermissionAllowed(actor.role as UserRole, permissionId, actor.modulePermissions);
}

export function getAlumniVisibleTabIds(actor: AlumniPermissionActor): AlumniTabId[] {
  return (Object.keys(ALUMNI_TAB_PERMISSION_IDS) as AlumniTabId[])
    .filter((tabId) => hasAlumniPermission(actor, ALUMNI_TAB_PERMISSION_IDS[tabId]));
}

export function projectAlumniSnapshotForPermissions<T extends {
  alumni?: Array<Record<string, unknown>>;
  eligibleStudents?: Array<Record<string, unknown>>;
}>(snapshot: T, actor: AlumniPermissionActor): Omit<T, "alumni" | "eligibleStudents"> & {
  alumni: Array<Record<string, unknown>>;
  eligibleStudents: Array<Record<string, unknown>>;
} {
  const canReadDirectory = hasAlumniPermission(actor, "alumni.field.directory");
  const canReadStudents = hasAlumniPermission(actor, "alumni.field.eligible-students");
  const canReadIdentifiers = hasAlumniPermission(actor, "alumni.field.student-identifiers");
  const canReadDirectoryTab = hasAlumniPermission(actor, "alumni.tab.directory");
  const canReadTracerIdentities = hasAlumniPermission(actor, "alumni.field.tracer-identities");
  const canReadCommunityMembers = hasAlumniPermission(actor, "alumni.field.community-members");
  const mayReadIdentities = canReadDirectory
    && (canReadDirectoryTab || (hasAlumniPermission(actor, "alumni.tab.tracer") && canReadTracerIdentities)
      || (hasAlumniPermission(actor, "alumni.tab.community") && canReadCommunityMembers));

  const alumni = mayReadIdentities
    ? (snapshot.alumni || []).map((item) => ({
      ...item,
      ...(!canReadIdentifiers ? { nis: "" } : {}),
      ...(!canReadDirectoryTab ? { studentId: undefined, grade: undefined } : {}),
    }))
    : [];
  const eligibleStudents = canReadDirectoryTab && canReadStudents
    ? (snapshot.eligibleStudents || []).map((item) => ({ ...item, ...(!canReadIdentifiers ? { nis: "" } : {}) }))
    : [];

  return { ...snapshot, alumni, eligibleStudents } as Omit<T, "alumni" | "eligibleStudents"> & {
    alumni: Array<Record<string, unknown>>;
    eligibleStudents: Array<Record<string, unknown>>;
  };
}

export function projectAlumniTracerSnapshotForPermissions<T extends { responses?: Array<Record<string, unknown>> }>(
  snapshot: T,
  actor: AlumniPermissionActor,
): Omit<T, "responses"> & { responses: Array<Record<string, unknown>> } {
  const mayReadResults = hasAlumniPermission(actor, "alumni.tab.tracer")
    && hasAlumniPermission(actor, "alumni.field.tracer-results");
  const mayReadIdentities = hasAlumniPermission(actor, "alumni.field.tracer-identities");
  const responses = mayReadResults
    ? (snapshot.responses || []).map((item) => ({ ...item, ...(!mayReadIdentities ? { alumniProfileId: "" } : {}) }))
    : [];
  return { ...snapshot, responses } as Omit<T, "responses"> & { responses: Array<Record<string, unknown>> };
}

export function projectAlumniCommunityEventsForPermissions<T extends { events?: Array<Record<string, unknown>> }>(
  snapshot: T,
  actor: AlumniPermissionActor,
): Omit<T, "events"> & { events: Array<Record<string, unknown>> } {
  const mayReadEvents = hasAlumniPermission(actor, "alumni.tab.community")
    && hasAlumniPermission(actor, "alumni.field.community-events");
  return { ...snapshot, events: mayReadEvents ? snapshot.events || [] : [] } as Omit<T, "events"> & { events: Array<Record<string, unknown>> };
}
