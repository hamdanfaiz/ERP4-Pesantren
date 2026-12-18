import { clearOfflineReferences, discardBlockedOffline, enqueueTahfidz, listOfflineEntries, offlineScopeKey,
  enqueueOffline, readQueuedOffline, syncOfflineOperations,
  readOfflineReference, retryBlockedOffline, setOfflineDeviceEnabled, syncOfflineTahfidz, writeOfflineReference,
  replayDisposition, retryDelay } from "../src/lib/offlineOutbox";
import { loadOfflineSchedule, projectOfflineSchedule, saveOfflineSchedule, scheduleAccessFingerprint } from "../src/lib/offlineAcademicSchedule";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}
async function run() {
  const scope = { tenantId: "11111111-1111-4111-8111-111111111111", actorId: "22222222-2222-4222-8222-222222222222" };
  const other = { ...scope, actorId: "33333333-3333-4333-8333-333333333333" };
  const id = crypto.randomUUID(), record = { clientRequestId: id, notes: "rahasia sintetis" };
  assert(offlineScopeKey(scope) !== offlineScopeKey(other), "scope");
  assert(replayDisposition(401) === "auth" && replayDisposition(403) === "block" && replayDisposition(503) === "retry", "status");
  assert(retryDelay(100) === 300000, "backoff bound");
  setOfflineDeviceEnabled(scope, true);
  await writeOfflineReference(scope, "tahfidz-roster", [{ name: "Santri sintetis" }]);
  assert((await readOfflineReference<any[]>(scope, "tahfidz-roster"))?.[0].name === "Santri sintetis", "reference");
  assert(await readOfflineReference(other, "tahfidz-roster") === null, "reference isolation");
  const teacher = { tenantId: scope.tenantId, uid: scope.actorId, role: "Ustadz" as const,
    unitId: "unit-a", modulePermissions: { "academic.tab.schedule": true } };
  const schedule = [{ id: "schedule-1", subject: "Matematika", day: "Senin", time: "07:00 - 08:00",
    className: "A", teacherName: "Pengajar", room: "R1", organizationUnitName: "Unit A", secret: "jangan simpan" }];
  assert(!("secret" in projectOfflineSchedule(schedule)[0]), "schedule projection");
  await saveOfflineSchedule(teacher, schedule, true);
  const saved = await loadOfflineSchedule(teacher);
  assert(saved?.partial && saved.rows[0].subject === "Matematika", "schedule cache");
  assert(await loadOfflineSchedule({ ...teacher, uid: other.actorId }) === null, "schedule isolation");
  assert(await loadOfflineSchedule({ ...teacher, unitId: "unit-b" }) === null, "schedule unit change");
  assert(await loadOfflineSchedule({ ...teacher, modulePermissions: { "academic.tab.schedule": false } }) === null, "schedule permission revoked");
  assert(scheduleAccessFingerprint({ ...teacher, modulePermissions: { b: true, a: false } })
    === scheduleAccessFingerprint({ ...teacher, modulePermissions: { a: false, b: true } }), "stable permissions");
  await enqueueTahfidz(scope, id, record);
  assert((await listOfflineEntries(other)).length === 0, "queue isolation");
  const stored = await new Promise<any>((resolve, reject) => {
    const db = indexedDB.open("erp4-offline-v1", 2);
    db.onerror = () => reject(db.error);
    db.onsuccess = () => {
      const transaction = db.result.transaction("entries", "readonly");
      const get = transaction.objectStore("entries").get(id);
      get.onsuccess = () => resolve(get.result);
      transaction.oncomplete = () => db.result.close();
    };
  });
  assert(stored.ciphertext instanceof ArrayBuffer && !JSON.stringify(stored).includes("rahasia sintetis"), "encrypted");
  const applied = new Set<string>(); let calls = 0;
  const send = async (r: Record<string, unknown>) => {
    calls++; applied.add(String(r.clientRequestId));
    if (calls === 1) throw new Error("ack lost");
    return 201;
  };
  await Promise.all([syncOfflineTahfidz(scope, send), syncOfflineTahfidz(scope, send)]);
  assert(calls === 1 && applied.size === 1, "concurrent claim");
  await new Promise(resolve => setTimeout(resolve, 2200));
  await syncOfflineTahfidz(scope, send);
  assert(Number(calls) === 2 && applied.size === 1 && (await listOfflineEntries(scope)).length === 0, "idempotent retry");
  const blocked = crypto.randomUUID();
  await enqueueTahfidz(scope, blocked, { clientRequestId: blocked });
  await syncOfflineTahfidz(scope, async () => 403);
  assert((await listOfflineEntries(scope))[0].state === "blocked", "conflict blocked");
  await retryBlockedOffline(other, blocked);
  assert((await listOfflineEntries(scope))[0].state === "blocked", "retry isolation");
  await retryBlockedOffline(scope, blocked);
  await syncOfflineTahfidz(scope, async () => 409);
  await discardBlockedOffline(scope, blocked);
  assert((await listOfflineEntries(scope)).length === 0, "discard");
  const attendance = crypto.randomUUID();
  await enqueueOffline(scope, attendance, "boarding-attendance", { clientRequestId: attendance, status: "Hadir" });
  assert((await readQueuedOffline(scope, "boarding-attendance"))[0].record.status === "Hadir", "boarding payload");
  assert((await readQueuedOffline(other, "boarding-attendance")).length === 0, "boarding isolation");
  await syncOfflineOperations(scope, async (kind, payload) => {
    assert(kind === "boarding-attendance" && payload.clientRequestId === attendance, "operation routing");
    return 200;
  });
  assert((await listOfflineEntries(scope)).length === 0, "boarding acknowledged");
  setOfflineDeviceEnabled(scope, false); await clearOfflineReferences(scope);
  assert(await readOfflineReference(scope, "tahfidz-roster") === null, "reference cleared");
}
void run().then(() => { document.body.dataset.result = "ok"; })
  .catch(error => { document.body.dataset.result = "error"; document.body.dataset.error = String(error?.stack || error); });
