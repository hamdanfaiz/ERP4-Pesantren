import type { AuthUser } from "../contexts/AuthContext";
import { isRolePermissionAllowed } from "../rbac";
import { scheduleAccessFingerprint } from "./offlineAcademicSchedule";
import { readOfflineReference, removeOfflineReference, writeOfflineReference } from "./offlineOutbox";
import { isCalendarDate } from "../utils/businessDate";

type UserScope = Pick<AuthUser, "uid" | "tenantId" | "role" | "unitId" | "organizationUnitId" | "modulePermissions" | "linkedSantriId">;
export type OfflineBill = { id: string; santriName: string; type: string; period: string; amount: number; paidAmount: number; status: string; dueDate: string | null; unitName: string };
type Reference = { access: string; savedAt: number; partial: boolean; bills: OfflineBill[] };
const TTL = 4 * 60 * 60 * 1000;
const writes = new Map<string, Promise<void>>();
function queueBillCache(user: UserScope, action: () => Promise<void>) {
  const key = user.tenantId + ":" + user.uid;
  const next = (writes.get(key) || Promise.resolve()).catch(() => {}).then(action);
  writes.set(key, next);
  void next.finally(() => { if (writes.get(key) === next) writes.delete(key); }).catch(() => {});
  return next;
}
export function invalidateOfflineBills(user: UserScope) {
  return queueBillCache(user, () => removeOfflineReference({ tenantId: user.tenantId, actorId: user.uid }, "finance-bills"));
}
export function canReadOfflineBills(user: UserScope) {
  return ["Admin", "SuperAdmin", "Walisantri"].includes(user.role)
    && isRolePermissionAllowed(user.role, "finance.tab.bills", user.modulePermissions)
    && isRolePermissionAllowed(user.role, "finance.field.student-billing", user.modulePermissions);
}
export const offlineBillAccess = (user: UserScope) => JSON.stringify([scheduleAccessFingerprint(user), user.linkedSantriId || ""]);
export function projectOfflineBills(rows: unknown[]): OfflineBill[] {
  const text = (v: unknown) => typeof v === "string" ? v.slice(0, 180) : "";
  return rows.slice(0, 500).flatMap(value => {
    if (!value || typeof value !== "object") return [];
    const r = value as Record<string, unknown>;
    if (typeof r.id !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(r.id)
      || !text(r.santriName) || !Number.isSafeInteger(r.amount) || !Number.isSafeInteger(r.paidAmount)
      || Number(r.amount) < 0 || Number(r.paidAmount) < 0 || Number(r.paidAmount) > Number(r.amount)) return [];
    return [{ id: r.id, santriName: text(r.santriName), type: text(r.type), period: text(r.period),
      amount: Number(r.amount), paidAmount: Number(r.paidAmount), status: text(r.status),
      dueDate: typeof r.dueDate === "string" && isCalendarDate(r.dueDate) ? r.dueDate : null, unitName: text(r.unitName) }];
  });
}
export async function saveOfflineBills(user: UserScope, rows: unknown[]) {
  if (!canReadOfflineBills(user)) return;
  const bills = projectOfflineBills(rows);
  const reference = {
    access: offlineBillAccess(user), savedAt: Date.now(), partial: bills.length !== rows.length, bills,
  } satisfies Reference;
  await queueBillCache(user, () => writeOfflineReference({ tenantId: user.tenantId, actorId: user.uid }, "finance-bills", reference));
}
export async function loadOfflineBills(user: UserScope): Promise<Reference | null> {
  if (!canReadOfflineBills(user)) return null;
  const ref = await readOfflineReference<Reference>({ tenantId: user.tenantId, actorId: user.uid }, "finance-bills");
  if (!ref || ref.access !== offlineBillAccess(user) || !Number.isFinite(ref.savedAt) || ref.savedAt > Date.now()
    || Date.now() - ref.savedAt >= TTL || !Array.isArray(ref.bills)) return null;
  return { ...ref, bills: projectOfflineBills(ref.bills) };
}
