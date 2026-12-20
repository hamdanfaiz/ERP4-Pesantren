// The queue contains encrypted payloads only. Authorization is checked again by the server on replay.
export type OfflineScope = { tenantId: string; actorId: string };
export type OutboxState = "pending" | "leased" | "blocked";
export type OutboxBlockReason = "conflict" | "access" | "invalid" | "local" | "rejected";
export type OfflineOperation = "tahfidz" | "tahsin" | "boarding-attendance" | "boarding-permit" | "boarding-discipline" | "academic-journal" | "academic-assessment" | "academic-class-attendance" | "hris-attendance" | "library-circulation" | "lms-submission" | "communication-ticket" | "finance-expense";
const offlineOperations: ReadonlySet<string> = new Set(["tahfidz", "tahsin", "boarding-attendance", "boarding-permit", "boarding-discipline", "academic-journal", "academic-assessment", "academic-class-attendance", "hris-attendance", "library-circulation", "lms-submission", "communication-ticket", "finance-expense"]);

// Preserve order within each operational domain. A review in one domain
// should not prevent unrelated records from reaching the server.
export function offlineOperationLane(kind: OfflineOperation): string {
  if (kind === "tahfidz" || kind === "tahsin") return "tahfidz";
  if (kind.startsWith("boarding-")) return "boarding";
  if (kind.startsWith("academic-")) return "academic";
  return kind;
}
type Entry = {
  id: string; scope: string; iv: Uint8Array; ciphertext: ArrayBuffer; createdAt: number; queueOrder?: number;
  state: OutboxState; attempts: number; nextAttempt: number; lease?: string; leaseUntil?: number; kind?: OfflineOperation;
  blockReason?: OutboxBlockReason;
};
export type OutboxSummary = Pick<Entry, "id" | "createdAt" | "state" | "attempts" | "blockReason"> & { kind: OfflineOperation };
export const OUTBOX_CHANGED = "erp4:outbox-changed";
export const OUTBOX_SYNCED = "erp4:outbox-synced";
const DB = "erp4-offline-v1";
export const OFFLINE_PREF_CHANGED = "erp4:offline-pref-changed";
const REFERENCE_TTL = 4 * 60 * 60 * 1000;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export function offlineScopeKey(scope: OfflineScope): string {
  if (!uuid.test(scope.tenantId) || !uuid.test(scope.actorId)) throw new Error("Identitas antrean tidak valid.");
  return scope.tenantId.toLowerCase() + ":" + scope.actorId.toLowerCase();
}
export function retryDelay(attempt: number): number {
  return Math.min(300000, 2000 * 2 ** Math.min(8, Math.max(0, attempt - 1)));
}
// Spread reconnecting devices over the retry window to reduce simultaneous requests.
export function retryDelayWithJitter(attempt: number, random = Math.random()): number {
  const fraction = Number.isFinite(random) ? Math.max(0, Math.min(1, random)) : 1;
  return Math.floor(retryDelay(attempt) * (0.75 + 0.25 * fraction));
}
export function replayDisposition(status: number): "retry" | "auth" | "block" {
  if (status === 401) return "auth";
  if (status === 408 || status === 429 || status >= 500 || status === 0) return "retry";
  return "block";
}
export function replayBlockReason(status: number): OutboxBlockReason {
  if (status === 409 || status === 412) return "conflict";
  if (status === 403) return "access";
  if (status === 400 || status === 422) return "invalid";
  return "rejected";
}
function changed() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(OUTBOX_CHANGED));
}
function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!globalThis.indexedDB || !globalThis.crypto?.subtle) { reject(new Error("Penyimpanan offline tidak tersedia.")); return; }
    const request = indexedDB.open(DB, 2);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains("keys")) db.createObjectStore("keys");
      if (!db.objectStoreNames.contains("entries")) db.createObjectStore("entries", { keyPath: "id" }).createIndex("scope", "scope");
      if (!db.objectStoreNames.contains("references")) db.createObjectStore("references");
    };
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error("Penyimpanan offline sedang digunakan versi lain."));
    request.onsuccess = () => { request.result.onversionchange = () => request.result.close(); resolve(request.result); };
  });
}
// All reads and writes in a transaction are scheduled synchronously from request callbacks.
async function transact<T>(store: "keys" | "entries" | "references", mode: IDBTransactionMode,
  work: (s: IDBObjectStore, done: (value: T) => void) => void): Promise<T> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, mode);
    let value: T;
    tx.oncomplete = () => { db.close(); resolve(value); };
    tx.onerror = tx.onabort = () => { db.close(); reject(tx.error || new Error("Transaksi antrean gagal.")); };
    try { work(tx.objectStore(store), v => { value = v; }); }
    catch (error) { try { tx.abort(); } catch { /* already closed */ } db.close(); reject(error); }
  });
}
async function scopeKey(scope: string, create: boolean): Promise<CryptoKey> {
  const candidate = create ? await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]) : null;
  const key = await transact<CryptoKey | undefined>("keys", create ? "readwrite" : "readonly", (store, done) => {
    const get = store.get(scope);
    get.onsuccess = () => {
      const existing = get.result as CryptoKey | undefined;
      if (existing || !candidate) { done(existing); return; }
      store.put(candidate, scope); done(candidate);
    };
  });
  if (!key) throw new Error("Kunci antrean lokal tidak tersedia.");
  return key;
}
const aad = (scope: string, id: string) => new TextEncoder().encode(scope + ":" + id);
export function offlineDeviceEnabled(scope: OfflineScope): boolean {
  try { return localStorage.getItem("erp4.offline-enabled." + offlineScopeKey(scope)) === "1"; } catch { return false; }
}
export function setOfflineDeviceEnabled(scope: OfflineScope, enabled: boolean) {
  const key = "erp4.offline-enabled." + offlineScopeKey(scope);
  if (enabled) localStorage.setItem(key, "1"); else localStorage.removeItem(key);
  window.dispatchEvent(new Event(OFFLINE_PREF_CHANGED));
}
type ReferenceName = "tahfidz-roster" | "tahfidz-surahs" | "profile" | "academic-schedule" | "academic-journal" | "academic-assessment" | "academic-class-attendance" | "library-catalog" | "library-circulation" | "lms-catalog" | "lms-submissions" | "boarding-permit-students" | "boarding-discipline-students" | "finance-bills" | "finance-expense-options" | `boarding-attendance:${string}` | `hris-attendance:${string}` | `cbt-draft:${string}`;
export async function writeOfflineReference(scope: OfflineScope, name: ReferenceName, data: unknown, validUntil?: number) {
  if (!offlineDeviceEnabled(scope)) return;
  const key = offlineScopeKey(scope), id = key + ":" + name;
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: aad(key, name) },
    await scopeKey(key, true), new TextEncoder().encode(JSON.stringify(data)));
  if (!offlineDeviceEnabled(scope)) return;
  await transact<void>("references", "readwrite", (store, done) => {
    store.put({ iv, ciphertext, expiresAt: Math.min(Date.now() + REFERENCE_TTL, validUntil ?? Infinity) }, id); done();
  });
}
export async function readOfflineReference<T>(scope: OfflineScope, name: ReferenceName): Promise<T | null> {
  if (!offlineDeviceEnabled(scope)) return null;
  const key = offlineScopeKey(scope);
  const value = await transact<{iv: Uint8Array; ciphertext: ArrayBuffer; expiresAt: number} | undefined>(
    "references", "readonly", (store, done) => {
      const q = store.get(key + ":" + name); q.onsuccess = () => done(q.result);
    });
  if (!value || value.expiresAt <= Date.now()) return null;
  const decoded = await crypto.subtle.decrypt({ name: "AES-GCM", iv: new Uint8Array(value.iv),
    additionalData: aad(key, name) }, await scopeKey(key, false), value.ciphertext);
  return JSON.parse(new TextDecoder().decode(decoded)) as T;
}
export async function clearOfflineReferences(scope: OfflineScope) {
  const key = offlineScopeKey(scope);
  await transact<void>("references", "readwrite", (store, done) => {
    store.delete(IDBKeyRange.bound(key + ":", key + ":\uffff")); done();
  });
}
export async function removeOfflineReference(scope: OfflineScope, name: ReferenceName) {
  const key = offlineScopeKey(scope);
  await transact<void>("references", "readwrite", (store, done) => { store.delete(key + ":" + name); done(); });
}
export async function pruneOfflineReferences(scope: OfflineScope) {
  const key = offlineScopeKey(scope);
  await transact<void>("references", "readwrite", (store, done) => {
    const cursor = store.openCursor(IDBKeyRange.bound(key + ":", key + ":\uffff"));
    cursor.onsuccess = () => {
      const row = cursor.result;
      if (!row) { done(); return; }
      if (row.value.expiresAt <= Date.now()) row.delete();
      row.continue();
    };
  });
}
export async function enqueueOffline(scope: OfflineScope, id: string, kind: OfflineOperation, record: Record<string, unknown>): Promise<void> {
  const key = offlineScopeKey(scope);
  if (!offlineDeviceEnabled(scope)) throw new Error("Mode offline belum diaktifkan.");
  if (!offlineOperations.has(kind)) throw new Error("Jenis antrean tidak valid.");
  if (!uuid.test(id) || record.clientRequestId !== id) throw new Error("Kunci setoran tidak valid.");
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: aad(key, id) },
    await scopeKey(key, true), new TextEncoder().encode(JSON.stringify(record)));
  const entry: Entry = { id, kind, scope: key, iv, ciphertext, createdAt: Date.now(), state: "pending", attempts: 0, nextAttempt: 0 };
  await transact<void>("entries", "readwrite", (store, done) => {
    const current = store.index("scope").getAll(key);
    current.onsuccess = () => {
      const previous = (current.result as Entry[]).reduce((max, e) => Math.max(max, e.queueOrder ?? e.createdAt), 0);
      store.add({ ...entry, queueOrder: Math.max(entry.createdAt, previous + 1) }); done();
    };
  });
  changed();
}
export function enqueueTahfidz(scope: OfflineScope, id: string, record: Record<string, unknown>) {
  return enqueueOffline(scope, id, "tahfidz", record);
}
export async function listOfflineEntries(scope: OfflineScope): Promise<OutboxSummary[]> {
  const key = offlineScopeKey(scope);
  return transact("entries", "readonly", (store, done) => {
    const q = store.index("scope").getAll(key);
    q.onsuccess = () => done((q.result as Entry[]).sort((a, b) => (a.queueOrder ?? a.createdAt) - (b.queueOrder ?? b.createdAt))
      .map(({ id, createdAt, state, attempts, kind, blockReason }) => ({ id, createdAt, state, attempts, blockReason, kind: kind || "tahfidz" })));
  });
}
export async function readQueuedOffline(scope: OfflineScope, kind: OfflineOperation) {
  const key = offlineScopeKey(scope);
  const entries = await transact<Entry[]>("entries", "readonly", (store, done) => {
    const q = store.index("scope").getAll(key); q.onsuccess = () => done(q.result as Entry[]);
  });
  const matching = entries.filter(e => (e.kind || "tahfidz") === kind);
  if (!matching.length) return [];
  const secret = await scopeKey(key, false);
  return Promise.all(matching.map(async e => {
    const raw = await crypto.subtle.decrypt({ name: "AES-GCM", iv: new Uint8Array(e.iv), additionalData: aad(key, e.id) }, secret, e.ciphertext);
    return { id: e.id, state: e.state, createdAt: e.createdAt, record: JSON.parse(new TextDecoder().decode(raw)) as Record<string, unknown> };
  }));
}
/** Read one blocked entry only within the signed-in account and tenant. */
export async function readBlockedOffline(scope: OfflineScope, id: string) {
  const key = offlineScopeKey(scope);
  if (!uuid.test(id)) return null;
  const entry = await transact<Entry | undefined>("entries", "readonly", (store, done) => {
    const q = store.get(id); q.onsuccess = () => done(q.result as Entry | undefined);
  });
  if (!entry || entry.scope !== key || entry.state !== "blocked") return null;
  const kind = entry.kind || "tahfidz";
  if (!offlineOperations.has(kind)) return null;
  const raw = await crypto.subtle.decrypt({ name: "AES-GCM", iv: new Uint8Array(entry.iv),
    additionalData: aad(key, id) }, await scopeKey(key, false), entry.ciphertext);
  const record = JSON.parse(new TextDecoder().decode(raw)) as Record<string, unknown>;
  if (!record || record.clientRequestId !== id) throw new Error("Catatan lokal tidak dapat diverifikasi.");
  return { kind, record };
}
async function claim(scope: string, now: number, deferredLanes: ReadonlySet<string>, allowedKind?: OfflineOperation): Promise<Entry | null> {
  return transact("entries", "readwrite", (store, done) => {
    const q = store.index("scope").getAll(scope);
    q.onsuccess = () => {
      const entries = q.result as Entry[];
      if (entries.some(e => e.state === "leased" && (e.leaseUntil || 0) > now)) { done(null); return; }
      entries.sort((a, b) => (a.queueOrder ?? a.createdAt) - (b.queueOrder ?? b.createdAt) || a.id.localeCompare(b.id));
      const seen = new Set<string>();
      const next = entries.find(e => {
        const kind = e.kind || "tahfidz";
        const lane = offlineOperationLane(kind);
        if (seen.has(lane)) return false;
        seen.add(lane);
        return (!allowedKind || kind === allowedKind) && !deferredLanes.has(lane) && e.state !== "blocked" && e.nextAttempt <= now;
      });
      if (!next) { done(null); return; }
      const leased: Entry = { ...next, state: "leased", lease: crypto.randomUUID(), leaseUntil: now + 60000, attempts: next.attempts + 1 };
      store.put(leased); done(leased);
    };
  });
}
async function settle(entry: Entry, outcome: "done" | "retry" | "auth" | "block", blockReason?: OutboxBlockReason): Promise<void> {
  await transact<void>("entries", "readwrite", (store, done) => {
    const q = store.get(entry.id);
    q.onsuccess = () => {
      const current = q.result as Entry | undefined;
      if (!current || current.scope !== entry.scope || current.lease !== entry.lease) { done(); return; }
      if (outcome === "done") store.delete(entry.id);
      else store.put({ ...current, state: outcome === "block" ? "blocked" : "pending", blockReason: outcome === "block" ? blockReason : undefined, lease: undefined,
        leaseUntil: undefined, nextAttempt: Date.now() + (outcome === "auth" ? 60000 : retryDelayWithJitter(current.attempts)) });
      done();
    };
  });
  changed();
}
export async function syncOfflineOperations(scope: OfflineScope,
  send: (kind: OfflineOperation, record: Record<string, unknown>, scope: OfflineScope) => Promise<number>,
  allowedKind?: OfflineOperation): Promise<void> {
  const key = offlineScopeKey(scope);
  // A temporary failure holds its own lane in order while unrelated domains
  // can still synchronize. Do not retry that lane again during this pass.
  const deferredLanes = new Set<string>();
  for (let n = 0; n < 100; n++) {
    const entry = await claim(key, Date.now(), deferredLanes, allowedKind);
    if (!entry) return;
    let outcome: "done" | "retry" | "auth" | "block" = "retry";
    let reason: OutboxBlockReason | undefined;
    try {
      const secret = await scopeKey(key, false);
      let decoded: ArrayBuffer;
      try { decoded = await crypto.subtle.decrypt({ name: "AES-GCM", iv: new Uint8Array(entry.iv),
        additionalData: aad(key, entry.id) }, secret, entry.ciphertext); }
      catch { await settle(entry, "block", "local"); continue; }
      const record = JSON.parse(new TextDecoder().decode(decoded)) as Record<string, unknown>;
      if (record.clientRequestId !== entry.id) { await settle(entry, "block", "local"); continue; }
      const kind = entry.kind || "tahfidz";
      if (!offlineOperations.has(kind)) { await settle(entry, "block", "local"); continue; }
      const status = await send(kind, record, scope);
      outcome = status >= 200 && status < 300 ? "done" : replayDisposition(status);
      if (outcome === "block") reason = replayBlockReason(status);
    } catch { /* Network failure or an unavailable session remains retryable. */ }
    await settle(entry, outcome, reason);
    if (outcome === "done") window.dispatchEvent(new Event(OUTBOX_SYNCED));
    if (outcome === "auth") return;
    if (outcome === "retry") deferredLanes.add(offlineOperationLane(entry.kind || "tahfidz"));
  }
}
export function syncOfflineTahfidz(scope: OfflineScope,
  send: (record: Record<string, unknown>, scope: OfflineScope) => Promise<number>) {
  return syncOfflineOperations(scope, (_kind, record, currentScope) => send(record, currentScope), "tahfidz");
}
// A blocked entry can be retried after the operator has resolved its cause.
export async function retryBlockedOffline(scope: OfflineScope, id: string): Promise<void> {
  const key = offlineScopeKey(scope);
  await transact<void>("entries", "readwrite", (store, done) => {
    const q = store.get(id);
    q.onsuccess = () => {
      const e = q.result as Entry | undefined;
      if (e?.scope === key && e.state === "blocked") store.put({ ...e, state: "pending", blockReason: undefined, nextAttempt: 0 });
      done();
    };
  });
  changed();
}
export async function discardBlockedOffline(scope: OfflineScope, id: string): Promise<void> {
  const key = offlineScopeKey(scope);
  await transact<void>("entries", "readwrite", (store, done) => {
    const q = store.get(id);
    q.onsuccess = () => {
      const e = q.result as Entry | undefined;
      if (e?.scope === key && e.state === "blocked") store.delete(id);
      done();
    };
  });
  changed();
}
