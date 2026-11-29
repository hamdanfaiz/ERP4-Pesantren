import { isRolePermissionAllowed, type UserRole } from "../rbac";

type AcademicPage = { hasMore: boolean; nextCursor: string | null };
type AcademicTab = "schedule" | "journal" | "assessment" | "report-card" | "conflict-resolver" | "teachers" | "subjects" | "curricula";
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
  "schedule", "journal", "assessment", "report-card", "conflict-resolver", "teachers", "subjects", "curricula",
];

function can(role: string, permissions: Record<string, boolean> | null | undefined, permission: string): boolean {
  return isRolePermissionAllowed(role as UserRole, permission, permissions);
}

export function hasAcademicWorkspaceAccess(role: string, permissions?: Record<string, boolean> | null): boolean {
  return WORKSPACE_TABS.some((tab) => can(role, permissions, `academic.tab.${tab}`));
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
  const teachers = has("teachers") || schedule || journal;
  const subjects = has("subjects") || schedule || journal || assessment;
  const curricula = has("curricula") || schedule;
  const unitAwareWorkspace = schedule || journal || assessment || has("conflict-resolver")
    || has("teachers") || has("subjects") || has("curricula");

  return {
    schedules: schedule ? snapshot.schedules : [],
    journals: journal ? snapshot.journals : [],
    assessments: assessment ? snapshot.assessments : [],
    recordPages: {
      schedule: schedule ? snapshot.recordPages.schedule : EMPTY_PAGE,
      journal: journal ? snapshot.recordPages.journal : EMPTY_PAGE,
      assessment: assessment ? snapshot.recordPages.assessment : EMPTY_PAGE,
    },
    students: assessment ? snapshot.students : [],
    studentPage: assessment ? snapshot.studentPage : EMPTY_PAGE,
    teachers: teachers ? snapshot.teachers : [],
    subjects: subjects ? snapshot.subjects : [],
    curricula: curricula ? snapshot.curricula : [],
    assessmentTypes: assessment ? snapshot.assessmentTypes : [],
    facilities: schedule ? snapshot.facilities : [],
    units: unitAwareWorkspace ? snapshot.units : [],
    unitsEnabled: unitAwareWorkspace && snapshot.unitsEnabled === true,
    unitFilter: unitAwareWorkspace ? snapshot.unitFilter : "all",
  };
}
