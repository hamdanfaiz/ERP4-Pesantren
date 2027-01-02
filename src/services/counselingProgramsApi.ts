import { getAccessToken } from "../authSession";

export type CounselingServiceArea = "personal" | "social" | "learning" | "career";
export type CounselingProgramTerm = { id: string; name: string; startsOn: string; endsOn: string };
export type CounselingProgram = {
  id: string; termId: string; termName: string; code: string; title: string; serviceArea: CounselingServiceArea;
  outline: string; startsOn: string; endsOn: string; status: "draft" | "published" | "closed";
  sessionCount: number; attendanceCount: number; createdAt: string;
};
export type CounselingServiceSession = {
  id: string; programId: string; programTitle: string; kind: "classical" | "group" | "cross_class";
  serviceArea: CounselingServiceArea; title: string; startsAt: string; endsAt: string; material: string;
  facilitatorUserId: string; facilitatorName: string; status: "scheduled" | "completed" | "cancelled";
  attendanceCount: number; createdAt: string;
};
export type CounselingServiceStudent = { id: string; name: string; grade: string; classId: string };
export type CounselingServiceFacilitator = { userId: string; name: string };

export class CounselingProgramHttpError extends Error {
  constructor(public status: number, message: string) { super(message); this.name = "CounselingProgramHttpError"; }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = await getAccessToken();
  if (!token) throw new CounselingProgramHttpError(401, "Sesi Anda telah berakhir. Silakan masuk kembali.");
  const headers = new Headers(init.headers || {});
  headers.set("Authorization", `Bearer ${token}`);
  headers.set("Accept", "application/json");
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  const response = await fetch(path, { ...init, headers, cache: "no-store", signal: init.signal || AbortSignal.timeout(12000) });
  const payload: any = await response.json().catch(() => ({}));
  if (!response.ok) throw new CounselingProgramHttpError(response.status, payload.error || "Layanan konseling belum dapat diproses.");
  return payload as T;
}

export function listCounselingPrograms() {
  return request<{ terms: CounselingProgramTerm[]; programs: CounselingProgram[]; sessions: CounselingServiceSession[] }>("/api/boarding/counseling/programs");
}
export function listCounselingServiceStudents() {
  return request<{ students: CounselingServiceStudent[] }>("/api/boarding/counseling/programs/students");
}
export function listCounselingServiceFacilitators() {
  return request<{ facilitators: CounselingServiceFacilitator[] }>("/api/boarding/counseling/programs/facilitators");
}
export function createCounselingProgram(input: {
  termId: string; code: string; title: string; serviceArea: CounselingServiceArea; outline: string;
  startsOn: string; endsOn: string; clientRequestId: string;
}) {
  return request<{ programId: string; alreadyApplied: boolean }>("/api/boarding/counseling/programs", {
    method: "POST", body: JSON.stringify(input),
  });
}
export function setCounselingProgramStatus(programId: string, action: "publish" | "close") {
  return request<{ success: boolean; alreadyApplied?: boolean }>(`/api/boarding/counseling/programs/${encodeURIComponent(programId)}/status`, {
    method: "POST", body: JSON.stringify({ action, clientRequestId: crypto.randomUUID() }),
  });
}
export function createCounselingServiceSession(input: {
  programId: string; kind: CounselingServiceSession["kind"]; serviceArea: CounselingServiceArea;
  title: string; startsAt: string; endsAt: string; material: string; facilitatorUserId: string; clientRequestId: string;
}) {
  return request<{ sessionId: string; alreadyApplied: boolean }>("/api/boarding/counseling/programs/service-sessions", {
    method: "POST", body: JSON.stringify(input),
  });
}
export function recordCounselingServiceAttendance(input: {
  sessionId: string; studentId: string; status: "present" | "absent" | "excused" | "late"; clientRequestId: string;
}) {
  return request<{ attendanceId: string; alreadyApplied: boolean }>(`/api/boarding/counseling/programs/service-sessions/${encodeURIComponent(input.sessionId)}/attendance`, {
    method: "POST", body: JSON.stringify(input),
  });
}
