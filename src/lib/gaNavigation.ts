import { isModuleAccessible, isRolePermissionAllowed, type UserRole } from "../rbac";
import type { ModuleId } from "../types";

// Kitchen has its own section permission within the GA module.
export type SidebarTarget = ModuleId | "ga-kitchen" | "ga-fleet" | "counseling";

export function canOpenKitchen(role: UserRole, permissions?: Record<string, boolean> | null) {
  return (role === "Admin" || role === "SuperAdmin") && isModuleAccessible(role, "ga", permissions)
    && isRolePermissionAllowed(role, "ga.tab.kitchen", permissions);
}

export function canOpenFleet(role: UserRole, permissions?: Record<string, boolean> | null) {
  return (role === "Admin" || role === "SuperAdmin") && isModuleAccessible(role, "ga", permissions)
    && isRolePermissionAllowed(role, "ga.tab.fleet", permissions);
}

export function canOpenCounseling(role: UserRole, permissions?: Record<string, boolean> | null) {
  return isModuleAccessible(role, "boarding", permissions)
    && (isRolePermissionAllowed(role, "boarding.tab.counseling", permissions)
      || isRolePermissionAllowed(role, "boarding.tab.counseling-consent", permissions)
      || isRolePermissionAllowed(role, "boarding.tab.counseling-interest", permissions)
      || isRolePermissionAllowed(role, "boarding.tab.counseling-programs", permissions)
      || isRolePermissionAllowed(role, "boarding.tab.counseling-appointments", permissions));
}

export function fleetAssetCategories<T extends { code: string; status: string }>(categories: T[]): T[] {
  return categories.filter(category => category.status === "active" && ["KENDARAAN", "LOGISTIK"].includes(category.code));
}

export function transportAssets<T extends { category_reference_id?: string | null; status: string }>(assets: T[], category: string): T[] {
  return category ? assets.filter(asset => asset.category_reference_id === category && asset.status.toLowerCase() !== "disposed") : [];
}
