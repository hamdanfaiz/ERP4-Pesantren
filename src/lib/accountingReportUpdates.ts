// Notifications carry only an entity identifier. Report data is always read
// through the authenticated preview endpoint.
const eventName = "erp-accounting-report-update";
let channel: BroadcastChannel | undefined;

function validEntity(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= 100 && /^[a-zA-Z0-9_-]+$/.test(value);
}

function notify(entity: string) {
  window.dispatchEvent(new CustomEvent(eventName, { detail: entity }));
}

function reportChannel() {
  if (!channel && typeof BroadcastChannel !== "undefined") {
    try {
      channel = new BroadcastChannel(eventName);
      channel.onmessage = event => { if (validEntity(event.data)) notify(event.data); };
    } catch { /* Periodic refresh remains available when channels are blocked. */ }
  }
  return channel;
}

export function publishAccountingReportUpdate(entity: unknown) {
  if (typeof window === "undefined" || !validEntity(entity)) return;
  notify(entity);
  try { reportChannel()?.postMessage(entity); } catch { /* Periodic refresh remains available. */ }
}

export function subscribeAccountingReportUpdates(entity: string, onUpdate: () => void) {
  if (typeof window === "undefined" || !validEntity(entity)) return () => {};
  reportChannel();
  const listener = (event: Event) => { if ((event as CustomEvent<string>).detail === entity) onUpdate(); };
  window.addEventListener(eventName, listener);
  return () => window.removeEventListener(eventName, listener);
}
