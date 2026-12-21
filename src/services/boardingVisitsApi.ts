import { getAccessToken } from "../authSession";

async function request<T>(path: string, body?: object): Promise<T> {
  const token = await getAccessToken();
  if (!token) throw new Error("Sesi Anda telah berakhir. Silakan masuk kembali.");
  const response = await fetch(path, { method: body ? "POST" : "GET", cache: "no-store",
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || "Kunjungan belum dapat diproses.");
  return payload as T;
}
export type GuardianVisit = { id: string; studentId: string; studentName: string; visitors: string[] | null;
  startsAt: string; endsAt: string; status: string; note: string | null; requesterId: string | null;
  spaceId: string | null; spaceName: string | null };
export type VisitSpace = { id: string; name: string; capacity: number; active: boolean };
export type VisitSnapshot = { students: Array<{ id: string; name: string }>; visits: GuardianVisit[];
  spaces: VisitSpace[]; capacityRequired: boolean };
export const listGuardianVisits = () => request<VisitSnapshot>("/api/boarding/visits");
export const createGuardianVisit = (body: object) => request("/api/boarding/visits", body);
export const saveVisitSpace = (body: object) => request("/api/boarding/visit-spaces", body);
export const changeGuardianVisit = (id: string, body: object) =>
  request("/api/boarding/visits/" + encodeURIComponent(id) + "/status", body);
