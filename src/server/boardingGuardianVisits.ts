import { isRolePermissionAllowed, type UserRole } from "../rbac";
import { SupabaseOnboardingError } from "./supabaseOnboarding";
import { boardingPermitsRest } from "./supabaseBoardingPermits";

type Actor = { uid: string; tenantId: string; role: string; modulePermissions?: Record<string, boolean> | null };
const roles: Record<string, string> = { Admin: "admin", SuperAdmin: "super_admin", Ustadz: "ustadz", Walisantri: "wali_santri" };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function context(actor: Actor) {
  const role = roles[actor.role];
  if (!role || !uuid.test(actor.uid) || !uuid.test(actor.tenantId))
    throw new SupabaseOnboardingError(403, "Akses kunjungan ditolak.");
  return { t: actor.tenantId, a: actor.uid, r: role };
}
function rpc(name: string, body: object) {
  return boardingPermitsRest("/rest/v1/rpc/" + name, { method: "POST", body: JSON.stringify(body) });
}
export async function listBoardingVisits(actor: Actor) {
  const result = await rpc("boarding_visit_snapshot_with_spaces", context(actor));
  if (!isRolePermissionAllowed(actor.role as UserRole, "boarding.field.visit-contacts", actor.modulePermissions)) {
    return { ...result, visits: Array.isArray(result?.visits)
      ? result.visits.map((v: Record<string, unknown>) => ({ ...v, visitors: null, note: null, requesterId: null })) : [] };
  }
  return result;
}
export function requestBoardingVisit(actor: Actor, input: any) {
  const base = context(actor);
  if (!input || !uuid.test(String(input.studentId || "")) || !uuid.test(String(input.clientRequestId || ""))
    || !Array.isArray(input.visitors) || input.visitors.length < 1 || input.visitors.length > 4
    || input.visitors.some((n: unknown) => typeof n !== "string" || !n.trim() || n.trim().length > 120)
    || (input.spaceId != null && input.spaceId !== "" && (typeof input.spaceId !== "string" || !uuid.test(input.spaceId)))
    || !Number.isFinite(Date.parse(String(input.startsAt || ""))) || !Number.isFinite(Date.parse(String(input.endsAt || ""))))
    throw new SupabaseOnboardingError(400, "Data kunjungan tidak valid.");
  return rpc("request_boarding_guardian_visit_in_space", { ...base, s: input.studentId, names: input.visitors,
    start_at: input.startsAt, end_at: input.endsAt, req: input.clientRequestId, space: input.spaceId || null });
}
export function saveBoardingVisitSpace(actor: Actor, input: any) {
  const base = context(actor);
  if (!isRolePermissionAllowed(actor.role as UserRole, "boarding.action.manage-visit-spaces", actor.modulePermissions))
    throw new SupabaseOnboardingError(403, "Akses pengaturan ruang ditolak.");
  if (!input || (input.id != null && input.id !== "" && (typeof input.id !== "string" || !uuid.test(input.id)))
    || !uuid.test(String(input.clientRequestId || "")) || typeof input.name !== "string"
    || !input.name.trim() || input.name.trim().length > 120 || !Number.isInteger(input.capacity)
    || input.capacity < 2 || input.capacity > 1000 || typeof input.active !== "boolean")
    throw new SupabaseOnboardingError(400, "Data ruang kunjungan tidak valid.");
  return rpc("save_boarding_visit_space", { ...base, space: input.id || null, space_name: input.name.trim(),
    cap: input.capacity, enabled: input.active, req: input.clientRequestId });
}
export function transitionBoardingVisit(actor: Actor, id: string, input: any) {
  const base = context(actor);
  if (!uuid.test(id) || !uuid.test(String(input?.clientRequestId || ""))
    || !["approved", "rejected", "cancelled", "checked_in", "completed"].includes(input?.status)
    || (input.note != null && (typeof input.note !== "string" || input.note.length > 500)))
    throw new SupabaseOnboardingError(400, "Perubahan kunjungan tidak valid.");
  return rpc("transition_boarding_guardian_visit", { ...base, v: id, target: input.status,
    note: input.note || null, req: input.clientRequestId });
}
