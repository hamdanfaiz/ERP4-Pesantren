import { isRolePermissionAllowed, type RolePermissionId, type UserRole } from "../rbac";

export type UserManagementActor = {
  role: string;
  modulePermissions?: Record<string, boolean> | null;
};

export function hasUserManagementPermission(actor: UserManagementActor, permissionId: RolePermissionId): boolean {
  return isRolePermissionAllowed(actor.role as UserRole, permissionId, actor.modulePermissions);
}

export function projectUserManagementProfile<T extends Record<string, any>>(
  profile: T,
  actor: UserManagementActor,
): T {
  const canRead = (permissionId: RolePermissionId) => hasUserManagementPermission(actor, permissionId);
  const projected = {
    ...profile,
    name: canRead("users.field.account-identity") ? profile.name : "",
    username: canRead("users.field.account-identity") ? profile.username : "",
    email: canRead("users.field.account-email") ? profile.email : "",
    role: canRead("users.field.account-role") ? profile.role : "",
    status: canRead("users.field.account-status") ? profile.status : "unknown",
    modulePermissions: canRead("users.field.module-access") ? profile.modulePermissions : {},
    organizationUnitId: canRead("users.field.organization-unit") ? profile.organizationUnitId : null,
    linkedSantriName: canRead("users.field.linked-student-identity") ? profile.linkedSantriName : null,
    linkedSantriId: canRead("users.field.linked-student-identifiers") ? profile.linkedSantriId : null,
    linkedSantriNis: canRead("users.field.linked-student-identifiers") ? profile.linkedSantriNis : null,
    mustChangePassword: canRead("users.field.security-status") ? profile.mustChangePassword : undefined,
  };
  return projected as T;
}
