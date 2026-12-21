import { isModuleAccessible, isRolePermissionAllowed, type UserRole } from "../rbac";
import type { ModuleId } from "../types";

// A direct entry to the existing kitchen workspace shares GA permissions and data.
export type SidebarTarget = ModuleId | "ga-kitchen";

export function canOpenKitchen(role: UserRole, permissions?: Record<string, boolean> | null) {
  return (role === "Admin" || role === "SuperAdmin") && isModuleAccessible(role, "ga", permissions)
    && isRolePermissionAllowed(role, "ga.tab.inventory", permissions)
    && isRolePermissionAllowed(role, "ga.tab.kitchen", permissions);
}

export function transportAssets<T extends { category_reference_id?: string | null; status: string }>(assets: T[], category: string): T[] {
  return category ? assets.filter(asset => asset.category_reference_id === category && asset.status.toLowerCase() !== "disposed") : [];
}
