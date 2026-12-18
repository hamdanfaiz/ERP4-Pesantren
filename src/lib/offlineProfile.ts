import type { AuthUser } from "../contexts/AuthContext";
import { offlineDeviceEnabled, readOfflineReference, writeOfflineReference } from "./offlineOutbox";

const POINTER = "erp4.offline-profile.v1";
type Snapshot = { user: AuthUser; validUntil: number };
export async function saveOfflineProfile(user: AuthUser, expiresAt?: number) {
  const scope = { tenantId: user.tenantId, actorId: user.uid };
  if (!offlineDeviceEnabled(scope) || !expiresAt || expiresAt * 1000 <= Date.now()) return;
  const snapshot: Snapshot = { user, validUntil: Math.min(expiresAt * 1000, Date.now() + 4 * 60 * 60 * 1000) };
  await writeOfflineReference(scope, "profile", snapshot);
  if (!offlineDeviceEnabled(scope)) return;
  try { sessionStorage.setItem(POINTER, JSON.stringify(scope)); } catch { /* Storage may be disabled. */ }
}
export async function readOfflineProfile(uid: string, expiresAt?: number): Promise<AuthUser | null> {
  try {
    if (!expiresAt || expiresAt * 1000 <= Date.now()) return null;
    const raw = sessionStorage.getItem(POINTER);
    if (!raw) return null;
    const scope = JSON.parse(raw) as { tenantId: string; actorId: string };
    if (scope.actorId !== uid) return null;
    const saved = await readOfflineReference<Snapshot>(scope, "profile");
    if (!saved || saved.validUntil <= Date.now() || saved.user.uid !== uid || saved.user.tenantId !== scope.tenantId
      || saved.user.status !== "active" || saved.user.mustChangePassword) return null;
    return saved.user;
  } catch { return null; }
}
export function clearOfflineProfilePointer() {
  try { sessionStorage.removeItem(POINTER); } catch { /* Storage may be disabled. */ }
}
