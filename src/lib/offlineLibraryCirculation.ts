import type { AuthUser } from "../contexts/AuthContext";
import { isRolePermissionAllowed } from "../rbac";
import { scheduleAccessFingerprint } from "./offlineAcademicSchedule";
import { projectOfflineLibraryBooks } from "./offlineLibraryCatalog";
import { offlineScopeKey, readOfflineReference, writeOfflineReference, type OfflineScope } from "./offlineOutbox";
import { isCalendarDate } from "../utils/businessDate";

type UserScope = Pick<AuthUser, "uid" | "tenantId" | "role" | "unitId" | "organizationUnitId" | "modulePermissions">;
type Row = Record<string, unknown>;
const TTL = 4 * 60 * 60 * 1000;
export function canQueueLibraryCirculation(user: UserScope) {
  return ["Admin", "SuperAdmin", "Ustadz"].includes(user.role)
    && ["library.tab.circulation", "library.field.circulation-roster", "library.action.manage-circulation"]
      .every(permission => isRolePermissionAllowed(user.role, permission, user.modulePermissions));
}
export async function withLibraryQueueLock<T>(scope: OfflineScope, operation: () => Promise<T>): Promise<T> {
  if (!navigator.locks) throw new Error("Peramban ini belum mendukung penguncian antrean luring.");
  return navigator.locks.request("erp4:library-queue:" + offlineScopeKey(scope), operation);
}
export function projectLibraryCirculation(input: { businessDate: string; books: unknown[]; students: unknown[]; circulations: unknown[] }) {
  const text = (v: unknown) => typeof v === "string" ? v.slice(0, 300) : "";
  const object = (v: unknown): Row => v && typeof v === "object" ? v as Row : {};
  const students = input.students.slice(0, 500).flatMap(value => {
    const s = object(value);
    return text(s.id) && text(s.name) ? [{ id: text(s.id), name: text(s.name), nis: text(s.nis) }] : [];
  });
  const circulations = input.circulations.filter(value => object(value).status !== "Returned").slice(0, 500).flatMap(value => {
    const c = object(value);
    if (!text(c.id) || !text(c.bookId) || !text(c.studentId) || c.status !== "Active" && c.status !== "Overdue") return [];
    return [{ id: text(c.id), bookId: text(c.bookId), bookTitle: text(c.bookTitle), studentId: text(c.studentId),
      student: text(c.student), nis: text(c.nis), borrowDate: text(c.borrowDate), dueDate: text(c.dueDate),
      returnedDate: null, status: "Active", fine: 0 }];
  });
  return { businessDate: text(input.businessDate), books: projectOfflineLibraryBooks(input.books), students, circulations,
    partial: input.books.length > 500 || input.students.length > 500 || input.circulations.filter(v => object(v).status !== "Returned").length > 500 };
}
type Projection = ReturnType<typeof projectLibraryCirculation>;
type Reference = Projection & { access: string; savedAt: number };
export function validateQueuedLibraryCirculation(ref: Projection, action: "checkout" | "return", payload: Record<string, string>,
  operations: Array<{ action?: string; payload?: Record<string, string> }>) {
  if (action === "checkout") {
    const book = ref.books.find(b => b.id === payload.bookId);
    const reserved = operations.filter(o => o.action === "checkout" && o.payload?.bookId === payload.bookId).length;
    if (!book || !ref.students.some(s => s.id === payload.studentId) || book.availableCopies <= reserved
      || operations.some(o => o.action === "checkout" && o.payload?.bookId === payload.bookId && o.payload?.studentId === payload.studentId)) {
      throw new Error("Buku atau santri belum tersedia pada data tersimpan, atau peminjaman sudah mengantre.");
    }
    if (!isCalendarDate(payload.borrowedOn) || !isCalendarDate(payload.dueOn)
      || Date.parse(payload.dueOn) < Date.parse(payload.borrowedOn)
      || Date.parse(payload.dueOn) - Date.parse(payload.borrowedOn) > 90 * 86400000) {
      throw new Error("Tanggal peminjaman atau jatuh tempo tidak valid.");
    }
  } else {
    const loan = ref.circulations.find(c => c.id === payload.circulationId);
    if (!loan || operations.some(o => o.action === "return" && o.payload?.circulationId === payload.circulationId)) {
      throw new Error("Pengembalian tidak ditemukan pada data tersimpan atau sudah mengantre.");
    }
    if (!isCalendarDate(payload.returnedOn) || payload.returnedOn < loan.borrowDate) {
      throw new Error("Tanggal pengembalian tidak valid.");
    }
  }
}
export async function saveOfflineLibraryCirculation(user: UserScope, input: { businessDate: string; books: unknown[]; students: unknown[]; circulations: unknown[] }) {
  if (!canQueueLibraryCirculation(user)) return;
  await writeOfflineReference({ tenantId: user.tenantId, actorId: user.uid }, "library-circulation",
    { ...projectLibraryCirculation(input), access: scheduleAccessFingerprint(user), savedAt: Date.now() } satisfies Reference);
}
export async function loadOfflineLibraryCirculation(user: UserScope): Promise<Reference | null> {
  if (!canQueueLibraryCirculation(user)) return null;
  const saved = await readOfflineReference<Reference>({ tenantId: user.tenantId, actorId: user.uid }, "library-circulation");
  if (!saved || saved.access !== scheduleAccessFingerprint(user) || !Number.isFinite(saved.savedAt)
    || saved.savedAt > Date.now() || Date.now() - saved.savedAt >= TTL || !Array.isArray(saved.books)
    || !Array.isArray(saved.students) || !Array.isArray(saved.circulations)) return null;
  const projected = projectLibraryCirculation(saved);
  return { ...projected, partial: saved.partial || projected.partial, access: saved.access, savedAt: saved.savedAt };
}
