import { isRolePermissionAllowed, type RolePermissionId, type UserRole } from "../rbac";

export type HrisTabId =
  | "employees" | "attendance" | "leave" | "tracking" | "shifts"
  | "payroll" | "performance" | "hiring" | "analytics";

const HRIS_TAB_REQUIREMENTS: Record<HrisTabId, RolePermissionId[]> = {
  employees: ["hris.field.employee-directory"],
  attendance: ["hris.field.employee-directory", "hris.field.attendance-records"],
  leave: ["hris.field.employee-directory", "hris.field.leave-records"],
  tracking: ["hris.field.employee-directory", "hris.field.attendance-records"],
  shifts: ["hris.field.employee-directory", "hris.field.shift-schedule"],
  payroll: ["hris.field.employee-directory"],
  performance: ["hris.field.employee-directory", "hris.field.attendance-records", "hris.field.leave-records"],
  hiring: ["hris.field.employee-directory", "hris.field.job-title-catalog"],
  analytics: ["hris.field.employee-directory", "hris.field.attendance-records", "hris.field.leave-records"],
};

export function hasHrisPermission(
  role: UserRole,
  permissionId: RolePermissionId,
  permissions?: Record<string, boolean> | null,
): boolean {
  return isRolePermissionAllowed(role, permissionId, permissions);
}

export function getHrisVisibleTabIds(
  role: UserRole,
  permissions?: Record<string, boolean> | null,
  shiftSchedulingEnabled = true,
): HrisTabId[] {
  return (Object.keys(HRIS_TAB_REQUIREMENTS) as HrisTabId[]).filter((tabId) => {
    if (tabId === "shifts" && !shiftSchedulingEnabled) return false;
    if (!hasHrisPermission(role, `hris.tab.${tabId}` as RolePermissionId, permissions)) return false;
    return HRIS_TAB_REQUIREMENTS[tabId].every((permissionId) => hasHrisPermission(role, permissionId, permissions));
  });
}

type HrisSnapshot = {
  employees: Array<{ [key: string]: unknown; email?: string | null; phone?: string | null }>;
  attendance: unknown[];
  leaveRequests: Array<{ [key: string]: unknown; reason?: string | null; reviewNote?: string | null }>;
  organizationUnits: unknown[];
  jobTitleOptions: unknown[];
};

/**
 * Remove HRIS records and sensitive fields before they leave the server. UI
 * hiding alone is not an authorization boundary.
 */
export function projectHrisSnapshotForPermissions<T extends HrisSnapshot>(
  snapshot: T,
  role: UserRole,
  permissions?: Record<string, boolean> | null,
  shiftSchedulingEnabled = true,
): T {
  const can = (permissionId: RolePermissionId) => hasHrisPermission(role, permissionId, permissions);
  const visibleTabs = getHrisVisibleTabIds(role, permissions, shiftSchedulingEnabled);
  const hasTab = (...tabIds: HrisTabId[]) => tabIds.some((tabId) => visibleTabs.includes(tabId));
  const canReadDirectory = visibleTabs.length > 0 && can("hris.field.employee-directory");
  const canReadContacts = can("hris.field.employee-contact");
  const canReadAttendance = hasTab("attendance", "tracking", "performance", "analytics") && can("hris.field.attendance-records");
  const canReadLeave = hasTab("leave", "performance", "analytics") && can("hris.field.leave-records");
  const canReadLeaveReasons = can("hris.field.leave-reasons");
  const canReadJobTitles = hasTab("employees", "hiring") && can("hris.field.job-title-catalog");

  return {
    ...snapshot,
    employees: canReadDirectory
      ? snapshot.employees.map((employee) => canReadContacts ? employee : { ...employee, email: "", phone: "" })
      : [],
    attendance: canReadDirectory && canReadAttendance ? snapshot.attendance : [],
    leaveRequests: canReadDirectory && canReadLeave
      ? snapshot.leaveRequests.map((request) => canReadLeaveReasons ? request : { ...request, reason: "", reviewNote: "" })
      : [],
    organizationUnits: canReadDirectory ? snapshot.organizationUnits : [],
    jobTitleOptions: canReadDirectory && canReadJobTitles ? snapshot.jobTitleOptions : [],
  } as T;
}
