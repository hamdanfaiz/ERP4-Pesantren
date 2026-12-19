import type { AuthUser } from "../contexts/AuthContext";
import { isRolePermissionAllowed } from "../rbac";
import { enqueueOffline, offlineDeviceEnabled } from "./offlineOutbox";

export const TICKET_CATEGORIES = ["Teknis", "Akademik", "Asrama", "Keuangan", "Lainnya"] as const;
type User = Pick<AuthUser, "uid" | "tenantId" | "role" | "modulePermissions">;
export function canQueueCommunicationTicket(user: User) {
  return ["communication.tab.helpdesk", "communication.action.create-ticket"]
    .every(permission => isRolePermissionAllowed(user.role, permission, user.modulePermissions));
}
export async function queueCommunicationTicket(user: User, id: string, draft: { subject: string; category: string; description: string }) {
  const scope = { tenantId: user.tenantId, actorId: user.uid };
  const subject = draft.subject.trim(), description = draft.description.trim();
  if (!canQueueCommunicationTicket(user) || !offlineDeviceEnabled(scope)
    || subject.length < 2 || subject.length > 180 || !description || description.length > 4000
    || !TICKET_CATEGORIES.some(c => c === draft.category)) throw new Error("Tiket belum dapat masuk antrean lokal.");
  await enqueueOffline(scope, id, "communication-ticket", { clientRequestId: id, subject, category: draft.category, description });
}
