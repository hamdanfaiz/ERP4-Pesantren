import { getAccessToken } from "../authSession";
import type { BoardingGateCsvRow } from "../utils/boardingGateCsv";

export type BoardingGateDevice = {
  id: string; name: string; location: string; timeZone: string; status: "active" | "inactive";
  createdAt: string; updatedAt: string;
};
export type BoardingGateEvent = {
  id: string; eventId: string; direction: "entry" | "exit"; occurredAt: string; importedAt: string;
  timeZone: string; device: string; location: string; studentName: string; nis?: string;
};
export type BoardingGateImportReport = {
  deviceId: string; sourceCount: number; ready: number; alreadyImported: number; fingerprint: string;
  canApply: boolean; issues: Array<{ line: number; reason: string }>; dryRun: boolean;
  imported: number; duplicates: number; alreadyApplied?: boolean;
};

export class BoardingGateEventsHttpError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = await getAccessToken();
  if (!token) throw new Error("Sesi Anda telah berakhir. Silakan masuk kembali.");
  const headers = new Headers(init.headers || {});
  headers.set("Authorization", "Bearer " + token);
  headers.set("Accept", "application/json");
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  const response = await fetch(path, { ...init, headers, cache: "no-store", signal: init.signal || AbortSignal.timeout(15000) });
  const payload: any = await response.json().catch(() => ({}));
  if (!response.ok) throw new BoardingGateEventsHttpError(payload.error || "Operasi log gerbang belum dapat diproses.", response.status);
  return payload as T;
}

export async function listBoardingGateDevices() {
  return (await request<{ devices: BoardingGateDevice[] }>("/api/boarding/gate-devices")).devices;
}
export function createBoardingGateDevice(input: { clientRequestId: string; name: string; location: string; timeZone: string }) {
  return request<{ deviceId: string; alreadyApplied: boolean }>("/api/boarding/gate-devices", { method: "POST", body: JSON.stringify(input) });
}
export function setBoardingGateDeviceStatus(input: { clientRequestId: string; deviceId: string; status: "active" | "inactive" }) {
  return request<{ status: "active" | "inactive"; alreadyApplied: boolean }>("/api/boarding/gate-devices/status", { method: "POST", body: JSON.stringify(input) });
}
export async function listBoardingGateEvents(input: { from: string; to: string; deviceId?: string }) {
  const params = new URLSearchParams({ from: input.from, to: input.to });
  if (input.deviceId) params.set("deviceId", input.deviceId);
  return (await request<{ events: BoardingGateEvent[] }>("/api/boarding/gate-events?" + params.toString())).events;
}
export function previewBoardingGateImport(deviceId: string, rows: BoardingGateCsvRow[]) {
  return request<BoardingGateImportReport>("/api/boarding/gate-events/import", {
    method: "POST", body: JSON.stringify({ deviceId, rows, apply: false }),
  });
}
export function applyBoardingGateImport(deviceId: string, rows: BoardingGateCsvRow[], expectedFingerprint: string) {
  return request<BoardingGateImportReport>("/api/boarding/gate-events/import", {
    method: "POST", body: JSON.stringify({ deviceId, rows, expectedFingerprint, apply: true }),
  });
}
