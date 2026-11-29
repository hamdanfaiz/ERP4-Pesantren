import { isRolePermissionAllowed, type RolePermissionId, type UserRole } from "../rbac";

export function canReadRoleField(
  role: string,
  permissionId: RolePermissionId,
  modulePermissions?: Record<string, boolean> | null,
): boolean {
  return isRolePermissionAllowed(role as UserRole, permissionId, modulePermissions);
}

export function hideStudentNis<T extends { nis?: string | null }>(record: T, canReadIdentifiers: boolean): T {
  return canReadIdentifiers ? record : { ...record, nis: "" };
}

export function hideBoardingStudentProfile<T extends { nis?: string | null; gender?: string | null; grade?: string | null }>(
  record: T,
  canReadIdentifiers: boolean,
): T {
  if (canReadIdentifiers) return record;
  return { ...record, nis: "", gender: null, grade: null };
}
