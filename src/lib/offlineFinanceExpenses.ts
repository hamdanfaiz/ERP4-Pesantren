import type { AuthUser } from "../contexts/AuthContext";
import { isModuleAccessible, isRolePermissionAllowed } from "../rbac";
import { isCalendarDate } from "../utils/businessDate";
import { scheduleAccessFingerprint } from "./offlineAcademicSchedule";
import { enqueueOffline, offlineDeviceEnabled, readOfflineReference, readQueuedOffline, removeOfflineReference, writeOfflineReference } from "./offlineOutbox";

type User = Pick<AuthUser, "uid" | "tenantId" | "role" | "unitId" | "organizationUnitId" | "modulePermissions">;
type Option = { id: string; name: string };
export type ExpenseDraft = { unitId: string; categoryReferenceId: string; description: string; amount: number; expenseDate: string };
type Reference = { access: string; savedAt: number; units: Option[]; categories: Option[] };
const TTL = 4 * 60 * 60 * 1000;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const scope = (u: User) => ({ tenantId: u.tenantId, actorId: u.uid });
const writes = new Map<string, Promise<void>>();
function sequence(user: User, action: () => Promise<void>) {
  const key = user.tenantId + ":" + user.uid;
  const next = (writes.get(key) || Promise.resolve()).catch(() => {}).then(action);
  writes.set(key, next);
  void next.finally(() => { if (writes.get(key) === next) writes.delete(key); }).catch(() => {});
  return next;
}
export function canQueueFinanceExpense(user: User) {
  return ["Admin", "SuperAdmin", "Ustadz", "Pegawai"].includes(user.role)
    && isModuleAccessible(user.role, "finance", user.modulePermissions)
    && ["finance.tab.expenses", "finance.field.expense-requests", "finance.action.submit-expense"]
      .every(p => isRolePermissionAllowed(user.role, p, user.modulePermissions));
}
export function projectExpenseOptions(rows: unknown[]): Option[] {
  return rows.slice(0, 500).flatMap(value => {
    if (!value || typeof value !== "object") return [];
    const r = value as Record<string, unknown>;
    return typeof r.id === "string" && uuid.test(r.id) && typeof r.name === "string" && r.name.trim()
      ? [{ id: r.id, name: r.name.trim().slice(0, 180) }] : [];
  });
}
export async function saveOfflineExpenseOptions(user: User, units: unknown[], categories: unknown[]) {
  if (!canQueueFinanceExpense(user) || !offlineDeviceEnabled(scope(user))) return;
  const reference = {
    access: scheduleAccessFingerprint(user), savedAt: Date.now(),
    units: projectExpenseOptions(units), categories: projectExpenseOptions(categories),
  } satisfies Reference;
  await sequence(user, () => writeOfflineReference(scope(user), "finance-expense-options", reference));
}
export async function clearOfflineExpenseOptions(user: User) {
  await sequence(user, () => removeOfflineReference(scope(user), "finance-expense-options"));
}
export async function loadOfflineExpenseOptions(user: User): Promise<Reference | null> {
  if (!canQueueFinanceExpense(user) || !offlineDeviceEnabled(scope(user))) return null;
  const ref = await readOfflineReference<Reference>(scope(user), "finance-expense-options");
  if (!ref || ref.access !== scheduleAccessFingerprint(user) || !Number.isFinite(ref.savedAt)
    || ref.savedAt > Date.now() || Date.now() - ref.savedAt >= TTL || !Array.isArray(ref.units) || !Array.isArray(ref.categories)) return null;
  return { ...ref, units: projectExpenseOptions(ref.units), categories: projectExpenseOptions(ref.categories) };
}
export async function queueFinanceExpense(user: User, id: string, draft: ExpenseDraft) {
  const description = draft.description.trim();
  if (!canQueueFinanceExpense(user) || !offlineDeviceEnabled(scope(user)) || !uuid.test(id)
    || !uuid.test(draft.unitId) || !uuid.test(draft.categoryReferenceId) || !description || description.length > 1000
    || !Number.isSafeInteger(draft.amount) || draft.amount <= 0 || !isCalendarDate(draft.expenseDate)) {
    throw new Error("Pengajuan belum dapat masuk antrean luring.");
  }
  await enqueueOffline(scope(user), id, "finance-expense", { ...draft, description, clientRequestId: id });
}

/** Show only the current account's queued requests within its current reference scope. */
export async function listQueuedFinanceExpenses(user: User) {
  const options = await loadOfflineExpenseOptions(user);
  if (!options) return [];
  const units = new Map(options.units.map(x => [x.id, x.name]));
  const categories = new Map(options.categories.map(x => [x.id, x.name]));
  const entries = await readQueuedOffline(scope(user), "finance-expense");
  return entries.sort((a, b) => b.createdAt - a.createdAt).flatMap(({ id, state, record }) => {
    const unit = units.get(String(record.unitId || ""));
    const category = categories.get(String(record.categoryReferenceId || ""));
    const amount = record.amount;
    const date = record.expenseDate;
    if (!unit || !category || record.clientRequestId !== id || typeof amount !== "number"
      || !Number.isSafeInteger(amount) || amount <= 0 || typeof date !== "string" || !isCalendarDate(date)) return [];
    return [{ id, state, unit, category, amount, date }];
  });
}
