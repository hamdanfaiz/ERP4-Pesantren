import { offlineDeviceEnabled, readOfflineReference, removeOfflineReference, writeOfflineReference, type OfflineScope } from "./offlineOutbox";
import { areCbtAnswerSnapshotsEqual, type CbtAnswerSnapshot } from "./cbtAnswerSync";

type Draft = { base: Record<string, number>; answers: Record<string, number> };
export type CbtDraftTab = { id: string; close: () => void };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const tabKey = "erp4.cbt-draft-tab";

// A duplicated tab can inherit sessionStorage. Hold an exclusive lock for the
// lifetime of the tab so that two tabs never write the same local draft.
export async function openCbtDraftTab(): Promise<CbtDraftTab | null> {
  if (!navigator.locks || !globalThis.crypto?.randomUUID) return null;
  try {
    const previous = sessionStorage.getItem(tabKey);
    const candidates = [...(previous && uuid.test(previous) ? [previous] : []), crypto.randomUUID()];
    for (const id of candidates) {
      const tab = await new Promise<CbtDraftTab | null>((resolve, reject) => {
        void navigator.locks.request("erp4-cbt-draft:" + id, { ifAvailable: true }, async (lock) => {
          if (!lock) { resolve(null); return; }
          let release!: () => void;
          const held = new Promise<void>((done) => { release = done; });
          resolve({ id, close: release });
          await held;
        }).catch(reject);
      });
      if (tab) {
        try { sessionStorage.setItem(tabKey, id); } catch { tab.close(); return null; }
        return tab;
      }
    }
  } catch { /* Storage or locking may be disabled by browser policy. */ }
  return null;
}

function name(attemptId: string, tabId: string): `cbt-draft:${string}` {
  if (!uuid.test(attemptId) || !uuid.test(tabId)) throw new Error("Identitas draf ujian tidak valid.");
  return `cbt-draft:${attemptId.toLowerCase()}:${tabId.toLowerCase()}`;
}
function validAnswers(value: unknown): value is Record<string, number> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const entries = Object.entries(value);
  return entries.length <= 500 && entries.every(([key, option]) => uuid.test(key)
    && Number.isInteger(option) && Number(option) >= 0 && Number(option) < 1000);
}
export function resolveCbtDraft(server: CbtAnswerSnapshot, draft: unknown):
  { state: "none" | "synced" } | { state: "restore" | "conflict"; answers: Record<string, number> } {
  const value = draft as Partial<Draft> | null;
  if (!value || !validAnswers(value.base) || !validAnswers(value.answers)) return { state: "none" };
  if (areCbtAnswerSnapshotsEqual(server, value.answers)) return { state: "synced" };
  return { state: areCbtAnswerSnapshotsEqual(server, value.base) ? "restore" : "conflict", answers: { ...value.answers } };
}
export async function loadCbtDraft(scope: OfflineScope, attemptId: string, tabId: string) {
  if (!offlineDeviceEnabled(scope)) return null;
  return readOfflineReference<Draft>(scope, name(attemptId, tabId));
}
export async function saveCbtDraft(scope: OfflineScope, attemptId: string, tabId: string,
  base: CbtAnswerSnapshot, answers: CbtAnswerSnapshot, validUntil: number) {
  if (!Number.isFinite(validUntil) || validUntil <= Date.now() || !validAnswers(base) || !validAnswers(answers)) return;
  await writeOfflineReference(scope, name(attemptId, tabId), { base: { ...base }, answers: { ...answers } }, validUntil);
}
export async function clearCbtDraft(scope: OfflineScope, attemptId: string, tabId: string) {
  await removeOfflineReference(scope, name(attemptId, tabId));
}
