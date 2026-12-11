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

type HrisRecord = Record<string, unknown>;

type HrisSnapshot = Record<string, unknown> & {
  employees: HrisRecord[];
  attendance: HrisRecord[];
  leaveRequests: HrisRecord[];
  organizationUnits: HrisRecord[];
  jobTitleOptions: HrisRecord[];
};

const HRIS_EMPLOYEE_FIELDS = [
  "id", "employeeNumber", "fullName", "jobTitle", "jobTitleReferenceId",
  "department", "organizationUnitId", "email", "phone", "hireDate",
  "employmentStatus", "linkedUserId", "createdAt", "updatedAt",
] as const;
const HRIS_ATTENDANCE_FIELDS = [
  "id", "employeeId", "workDate", "status", "checkInAt", "checkOutAt", "recordedByUserId",
] as const;
const HRIS_LEAVE_FIELDS = [
  "id", "employeeId", "leaveType", "startsOn", "endsOn", "reason", "status",
  "requestedByUserId", "reviewedByUserId", "reviewNote", "reviewedAt", "createdAt",
] as const;
const HRIS_ORGANIZATION_UNIT_FIELDS = ["id", "code", "name", "unitType"] as const;
const HRIS_JOB_TITLE_FIELDS = ["id", "code", "name", "description"] as const;

function pickHrisFields(record: HrisRecord, fields: readonly string[]): HrisRecord {
  const result: HrisRecord = {};
  for (const field of fields) {
    if (Object.prototype.hasOwnProperty.call(record, field)) result[field] = record[field];
  }
  return result;
}

/**
 * Remove HRIS records and sensitive fields before they leave the server. UI
 * hiding alone is not an authorization boundary. Explicit field allowlists also
 * prevent future service properties from bypassing per-account permissions.
 */
export function projectHrisSnapshotForPermissions(
  snapshot: HrisSnapshot,
  role: UserRole,
  permissions?: Record<string, boolean> | null,
  shiftSchedulingEnabled = true,
  actorUserId?: string | null,
): HrisSnapshot {
  const can = (permissionId: RolePermissionId) => hasHrisPermission(role, permissionId, permissions);
  const visibleTabs = getHrisVisibleTabIds(role, permissions, shiftSchedulingEnabled);
  const hasTab = (...tabIds: HrisTabId[]) => tabIds.some((tabId) => visibleTabs.includes(tabId));
  const canReadDirectory = visibleTabs.length > 0 && can("hris.field.employee-directory");
  const canReadContacts = can("hris.field.employee-contact");
  const canReadAttendance = hasTab("attendance", "tracking", "performance", "analytics") && can("hris.field.attendance-records");
  const canReadLeave = hasTab("leave", "performance", "analytics") && can("hris.field.leave-records");
  const canReadLeaveReasons = can("hris.field.leave-reasons");
  const canReadJobTitles = hasTab("employees", "hiring") && can("hris.field.job-title-catalog");
  // Pegawai are self-service HRIS users. A linked employee record is required;
  // an absent or ambiguous link must never fall back to the tenant directory.
  const scopedEmployees = role === "Pegawai"
    ? snapshot.employees.filter((employee) => Boolean(actorUserId)
      && employee.linkedUserId === actorUserId)
    : snapshot.employees;
  const scopedEmployeeIds = new Set(scopedEmployees.map((employee) => String(employee.id || "")));
  const scopedOrganizationUnitIds = new Set(scopedEmployees
    .map((employee) => String(employee.organizationUnitId || ""))
    .filter(Boolean));

  return {
    employees: canReadDirectory
      ? scopedEmployees.map((employee) => {
        const projected = pickHrisFields(employee, HRIS_EMPLOYEE_FIELDS);
        if (!can("hris.action.manage-employees") || !can("hris.field.employee-account-link")) delete projected.linkedUserId;
        if (!canReadContacts) {
          if (Object.prototype.hasOwnProperty.call(employee, "email")) projected.email = "";
          if (Object.prototype.hasOwnProperty.call(employee, "phone")) projected.phone = "";
        }
        return projected;
      })
      : [],
    attendance: canReadDirectory && canReadAttendance
      ? snapshot.attendance
        .filter((record) => role !== "Pegawai" || scopedEmployeeIds.has(String(record.employeeId || "")))
        .map((record) => pickHrisFields(record, HRIS_ATTENDANCE_FIELDS))
      : [],
    leaveRequests: canReadDirectory && canReadLeave
      ? snapshot.leaveRequests
        .filter((request) => role !== "Pegawai" || scopedEmployeeIds.has(String(request.employeeId || "")))
        .map((request) => {
        const projected = pickHrisFields(request, HRIS_LEAVE_FIELDS);
        if (!canReadLeaveReasons) {
          if (Object.prototype.hasOwnProperty.call(request, "reason")) projected.reason = "";
          if (Object.prototype.hasOwnProperty.call(request, "reviewNote")) projected.reviewNote = "";
        }
        return projected;
      })
      : [],
    organizationUnits: canReadDirectory
      ? snapshot.organizationUnits
        .filter((unit) => role !== "Pegawai" || scopedOrganizationUnitIds.has(String(unit.id || "")))
        .map((unit) => pickHrisFields(unit, HRIS_ORGANIZATION_UNIT_FIELDS))
      : [],
    jobTitleOptions: canReadDirectory && canReadJobTitles
      ? snapshot.jobTitleOptions.map((option) => pickHrisFields(option, HRIS_JOB_TITLE_FIELDS))
      : [],
  };
}
