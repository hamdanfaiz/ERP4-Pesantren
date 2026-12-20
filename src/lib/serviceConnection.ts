import type { ConnectionStatus } from "../contexts/ConnectionContext";

let serviceStatus: ConnectionStatus = "checking";
export function recordServiceStatus(status: ConnectionStatus) {
  if (serviceStatus === status) return;
  serviceStatus = status;
  if (status !== "checking") window.dispatchEvent(new Event("erp4:service-" + status));
}
// A pending initial probe allows normal requests while the browser is connected.
export function serviceIsOnline() { return navigator.onLine && serviceStatus !== "offline"; }
