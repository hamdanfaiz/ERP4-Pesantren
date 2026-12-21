import { isRolePermissionAllowed, type UserRole } from "../rbac";

type AcademicPage = { hasMore: boolean; nextCursor: string | null };
type AcademicTab = "schedule" | "attendance" | "journal" | "assessment" | "report-card" | "conflict-resolver" | "teachers" | "subjects" | "curricula";
type AcademicSnapshot = {
  schedules: unknown[];
  journals: unknown[];
  assessments: unknown[];
  recordPages: Record<"schedule" | "journal" | "assessment", AcademicPage>;
  students: unknown[];
  studentPage: AcademicPage;
  teachers: unknown[];
  subjects: unknown[];
  curricula: unknown[];
  assessmentTypes: unknown[];
  facilities: unknown[];
  units: unknown[];
  unitsEnabled: boolean;
  unitFilter: unknown;
};

const EMPTY_PAGE: AcademicPage = { hasMore: false, nextCursor: null };
const WORKSPACE_TABS: readonly AcademicTab[] = [
  "schedule", "attendance", "journal", "assessment", "report-card", "conflict-resolver", "teachers", "subjects", "curricula",
];

function can(role: string, permissions: Record<string, boolean> | null | undefined, permission: string): boolean {
  return isRolePermissionAllowed(role as UserRole, permission, permissions);
}

export function hasAcademicWorkspaceAccess(role: string, permissions?: Record<string, boolean> | null): boolean {
  return WORKSPACE_TABS.some((tab) => can(role, permissions, `academic.tab.${tab}`)
    && (tab !== "attendance" || can(role, permissions, "academic.field.attendance-roster"))
    && (!["assessment", "report-card"].includes(tab) || canReadAcademicStudentRoster(role, permissions)));
}

export function canReadAcademicStudentRoster(role: string, permissions?: Record<string, boolean> | null): boolean {
  return can(role, permissions, "academic.field.student-roster");
}

export function projectAcademicStudentIdentifiers<T extends { nis?: string | null }>(
  students: T[],
  role: string,
  permissions?: Record<string, boolean> | null,
): T[] {
  if (can(role, permissions, "academic.field.student-identifiers")) return students;
  return students.map((student) => {
    const identity = (student as T & { publicationIdentity?: Record<string, unknown> | null }).publicationIdentity;
    return { ...student, nis: "", ...(identity ? { publicationIdentity: { ...identity, nis: "" } } : {}) };
  });
}

/**
 * Project the service-role snapshot to the data required by tabs granted to
 * this account. Keep this as an allowlist so a newly added backend field does
 * not silently bypass per-user tab access.
 */
export function projectAcademicSnapshotForPermissions(
  snapshot: AcademicSnapshot,
  role: string,
  permissions?: Record<string, boolean> | null,
): AcademicSnapshot {
  const has = (tab: AcademicTab) => can(role, permissions, `academic.tab.${tab}`);
  const schedule = has("schedule");
  const journal = has("journal");
  const assessment = has("assessment");
  const studentRoster = assessment && canReadAcademicStudentRoster(role, permissions);
  const assessmentRecords = assessment && studentRoster;
  const teachers = has("teachers") || schedule || journal;
  const subjects = has("subjects") || schedule || journal || assessment;
  const curricula = has("curricula") || schedule;
  const unitAwareWorkspace = schedule || journal || assessment || has("conflict-resolver")
    || has("teachers") || has("subjects") || has("curricula");

  return {
    schedules: schedule ? snapshot.schedules : [],
    journals: journal ? snapshot.journals : [],
    assessments: assessmentRecords ? snapshot.assessments : [],
    recordPages: {
      schedule: schedule ? snapshot.recordPages.schedule : EMPTY_PAGE,
      journal: journal ? snapshot.recordPages.journal : EMPTY_PAGE,
      assessment: assessmentRecords ? snapshot.recordPages.assessment : EMPTY_PAGE,
    },
    students: studentRoster ? projectAcademicStudentIdentifiers(snapshot.students as Array<{ nis?: string | null }>, role, permissions) : [],
    studentPage: studentRoster ? snapshot.studentPage : EMPTY_PAGE,
    teachers: teachers ? snapshot.teachers : [],
    subjects: subjects ? snapshot.subjects : [],
    curricula: curricula ? snapshot.curricula : [],
    assessmentTypes: assessmentRecords ? snapshot.assessmentTypes : [],
    facilities: schedule ? snapshot.facilities : [],
    units: unitAwareWorkspace ? snapshot.units : [],
    unitsEnabled: unitAwareWorkspace && snapshot.unitsEnabled === true,
    unitFilter: unitAwareWorkspace ? snapshot.unitFilter : "all",
  };
}
