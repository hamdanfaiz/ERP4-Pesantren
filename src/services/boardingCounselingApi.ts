import { getAccessToken } from "../authSession";

export type BoardingCounselingStudent = { id: string; name: string };
export type BoardingCounselingSession = {
  id: string;
  studentId: string;
  studentName: string;
  counselorUserId: string;
  counselorName: string;
  sessionOn: string;
  topicCode: string;
  note: string;
  caseVisibility: "restricted" | "assigned_counselors";
  assignedCounselors: Array<{ userId: string; name: string }>;
  followUpOn: string | null;
  createdAt: string;
};
export type BoardingCounselingCounselor = { userId: string; name: string };
export type BoardingCounselingSnapshot = {
  sessions: BoardingCounselingSession[];
  students: BoardingCounselingStudent[];
};

export class BoardingCounselingHttpError extends Error {
  constructor(public status: number, message: string, public code?: string) {
    super(message);
    this.name = "BoardingCounselingHttpError";
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = await getAccessToken();
  if (!token) throw new BoardingCounselingHttpError(401, "Sesi Anda telah berakhir. Silakan masuk kembali.");
  const headers = new Headers(init.headers || {});
  headers.set("Authorization", "Bearer " + token);
  headers.set("Accept", "application/json");
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  const response = await fetch(path, { ...init, headers, cache: "no-store", signal: init.signal || AbortSignal.timeout(12000) });
  const payload: any = await response.json().catch(() => ({}));
  if (!response.ok) throw new BoardingCounselingHttpError(response.status,
    payload.error || "Catatan konseling belum dapat diproses.", payload.code);
  return payload as T;
}

export function listSupabaseBoardingCounseling() {
  return request<BoardingCounselingSnapshot>("/api/boarding/counseling");
}

export function listSupabaseBoardingCounselingStudents() {
  return request<{ students: BoardingCounselingStudent[] }>("/api/boarding/counseling/students");
}

export function createSupabaseBoardingCounseling(input: {
  clientRequestId: string;
  studentId: string;
  sessionOn: string;
  topicCode: string;
  note: string;
  caseVisibility: "restricted" | "assigned_counselors";
  counselorUserIds: string[];
  followUpOn: string | null;
}) {
  return request<{ sessionId: string; alreadyApplied: boolean }>("/api/boarding/counseling", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function listSupabaseBoardingCounselorCandidates(studentId: string, sessionId?: string) {
  const query = new URLSearchParams({ studentId });
  if (sessionId) query.set("sessionId", sessionId);
  return request<{ counselors: BoardingCounselingCounselor[] }>(`/api/boarding/counseling/counselors?${query}`);
}

export function setSupabaseBoardingCaseCounselors(sessionId: string, counselorUserIds: string[], clientRequestId: string) {
  return request<{ alreadyApplied: boolean }>(`/api/boarding/counseling/${encodeURIComponent(sessionId)}/counselors`, {
    method: "PUT",
    body: JSON.stringify({ counselorUserIds, clientRequestId }),
  });
}
