import { isRolePermissionAllowed, type UserRole } from "../rbac";

export type LaundryPermissionActor = {
  role: string;
  modulePermissions?: Record<string, boolean> | null;
};

export const LAUNDRY_TAB_PERMISSION_IDS = {
  scan: "laundry.tab.scan",
  orders: "laundry.tab.orders",
  quotas: "laundry.tab.quotas",
  labels: "laundry.tab.labels",
  history: "laundry.tab.history",
  settings: "laundry.tab.settings",
} as const;

export type LaundryTabId = keyof typeof LAUNDRY_TAB_PERMISSION_IDS;

export function hasLaundryPermission(actor: LaundryPermissionActor, permissionId: string): boolean {
  return isRolePermissionAllowed(actor.role as UserRole, permissionId, actor.modulePermissions);
}

export function getLaundryVisibleTabIds(actor: LaundryPermissionActor): LaundryTabId[] {
  return (Object.keys(LAUNDRY_TAB_PERMISSION_IDS) as LaundryTabId[])
    .filter((tabId) => hasLaundryPermission(actor, LAUNDRY_TAB_PERMISSION_IDS[tabId]));
}

/**
 * Project the tenant snapshot to the tabs and data groups allowed for this
 * account. A hidden tab must not remain readable through the shared snapshot
 * endpoint, and denied fields are removed before the response reaches a client.
 */
export function projectLaundrySnapshotForPermissions<T extends {
  settings?: Record<string, unknown>;
  students?: Array<Record<string, unknown>>;
  orders?: Array<Record<string, unknown>>;
  quotas?: Array<Record<string, unknown>>;
}>(snapshot: T, actor: LaundryPermissionActor): Omit<T, "settings" | "students" | "orders" | "quotas"> & {
  settings?: T["settings"];
  students: Array<Record<string, unknown>>;
  orders: Array<Record<string, unknown>>;
  quotas: Array<Record<string, unknown>>;
} {
  const tabs = new Set(getLaundryVisibleTabIds(actor));
  const canReadStudents = hasLaundryPermission(actor, "laundry.field.student-directory");
  const canReadStudentIdentifiers = hasLaundryPermission(actor, "laundry.field.student-identifiers");
  const canReadOrderDetails = hasLaundryPermission(actor, "laundry.field.order-details");
  const canReadQuotaFinancials = hasLaundryPermission(actor, "laundry.field.quota-financials");
  const canReadActiveOrders = tabs.has("scan") || tabs.has("orders") || tabs.has("labels");
  const canReadHistory = tabs.has("history");

  const students = canReadStudents && (tabs.has("orders") || tabs.has("quotas"))
    ? (snapshot.students || []).map((student) => ({
      ...student,
      ...(canReadStudentIdentifiers ? {} : { nis: "", room: "" }),
    }))
    : [];

  const orders = (snapshot.orders || [])
    .filter((order) => {
      const status = String(order.status || "");
      const isActive = ["received", "washing", "ready"].includes(status);
      const isHistory = ["collected", "cancelled"].includes(status);
      return (isActive && canReadActiveOrders) || (isHistory && canReadHistory);
    })
    .map((order) => ({
      ...order,
      ...(canReadStudents ? {} : { studentId: "", student: "Santri" }),
      ...(canReadStudentIdentifiers ? {} : { nis: "", room: "" }),
      ...(canReadOrderDetails ? {} : { weightKg: null, pieces: null, receivedAt: null, collectedAt: null }),
    }));

  const quotas = tabs.has("quotas")
    ? (snapshot.quotas || []).map((quota, index) => ({
      ...quota,
      ...(canReadStudents ? {} : { id: `quota-row-${index}`, name: "Santri" }),
      ...(canReadStudentIdentifiers ? {} : { nis: "", room: "" }),
      ...(canReadQuotaFinancials ? {} : {
        monthlyQuotaKg: null,
        usedKg: null,
        remainingKg: null,
        excessKg: null,
        estimatedCharge: null,
      }),
    }))
    : [];

  const settings = tabs.has("settings") && canReadQuotaFinancials
    ? snapshot.settings
    : undefined;

  return { ...snapshot, students, orders, quotas, settings } as Omit<T, "settings" | "students" | "orders" | "quotas"> & {
    settings?: T["settings"];
    students: Array<Record<string, unknown>>;
    orders: Array<Record<string, unknown>>;
    quotas: Array<Record<string, unknown>>;
  };
}
