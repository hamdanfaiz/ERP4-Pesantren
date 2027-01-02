import { getAccessToken } from "../authSession";
import type { CounselingServiceDetails, CounselingServiceKind } from "../lib/boardingCounselingServiceKind";

export type BoardingCounselingStudent = { id: string; name: string };
export type BoardingCounselingSession = {
  id: string;
  studentId: string;
  studentName: string;
  counselorUserId: string;
  counselorName: string;
  sessionOn: string;
  topicCode: string;
  serviceKind: CounselingServiceKind;
  note: string;
  caseVisibility: "restricted" | "assigned_counselors";
  assignedCounselors: Array<{ userId: string; name: string }>;
  printEnabled: boolean;
  exportEnabled: boolean;
  attachmentsEnabled: boolean;
  studentSummary: string | null;
  guardianSummary: string | null;
  summaryPublishedAt: string | null;
  followUpOn: string | null;
  createdAt: string;
};
export type BoardingCounselingSharedSummary = {
  sessionId: string;
  studentName: string;
  counselorName: string;
  sessionOn: string;
  topicCode: string;
  summary: string;
  publishedAt: string;
};
export type BoardingCounselingCounselor = { userId: string; name: string };
export type BoardingCounselingGuardian = { userId: string; name: string };
export type BoardingCounselingConsentRequest = {
  id: string;
  studentId: string;
  studentName: string;
  requesterUserId: string;
  requesterName: string;
  guardianUserId: string;
  guardianName: string;
  sessionOn: string;
  scheduledAt: string;
  topicCode: string;
  serviceKind: CounselingServiceKind;
  followUpOn: string | null;
  caseVisibility: "restricted" | "assigned_counselors";
  assignedCounselorUserIds: string[];
  assignedCounselorNames: string[];
  clientRequestId: string;
  consentTextVersion: string;
  studentDecision: "pending" | "approved" | "declined" | "withdrawn";
  guardianDecision: "pending" | "approved" | "declined" | "withdrawn";
  status: "pending" | "approved" | "declined" | "consumed";
  createdAt: string;
  consumedSessionId: string | null;
};
export type BoardingCounselingAttachment = {
  id: string;
  contentType: "application/pdf" | "image/png" | "image/jpeg";
  fileSize: number;
  createdAt: string;
};
export type BoardingCounselingCorrection = {
  id: string;
  actorUserId: string;
  actorName: string;
  reason: string;
  correctedNote: string;
  createdAt: string;
};
export type BoardingCounselingAccessReview = {
  reviewMonth: string;
  reviewerUserId: string;
  reviewerName: string;
  eventCounts: Record<string, number>;
  reviewedAt: string;
};
export type BoardingCounselingAccessEvent = {
  id: string;
  eventType: string;
  actorName: string;
  createdAt: string;
};
export type BoardingCounselingMediationBap = {
  id: string;
  recordedByName: string;
  sessionOn: string;
  outcomeCode: "agreement" | "follow_up" | "referred" | "unresolved";
  followUpOn: string | null;
  note: string;
  createdAt: string;
  participants: Array<{ sessionId: string; studentId: string; studentName: string }>;
};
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

export function listSupabaseBoardingCounselingMediationBaps() {
  return request<{ baps: BoardingCounselingMediationBap[] }>("/api/boarding/counseling/mediation-baps");
}

export function createSupabaseBoardingCounselingMediationBap(input: {
  clientRequestId: string;
  sessionIds: string[];
  sessionOn: string;
  outcomeCode: BoardingCounselingMediationBap["outcomeCode"];
  followUpOn: string | null;
  note: string;
}) {
  return request<{ mediationBapId: string; alreadyApplied: boolean }>("/api/boarding/counseling/mediation-baps", {
    method: "POST", body: JSON.stringify(input),
  });
}

export function listSupabaseBoardingCounselingStudents() {
  return request<{ students: BoardingCounselingStudent[] }>("/api/boarding/counseling/students");
}

export function listSupabaseBoardingCounselingGuardians(studentId: string) {
  const query = new URLSearchParams({ studentId });
  return request<{ guardians: BoardingCounselingGuardian[] }>(`/api/boarding/counseling/guardians?${query}`);
}

export function listSupabaseBoardingCounselingConsentRequests() {
  return request<{ requests: BoardingCounselingConsentRequest[] }>("/api/boarding/counseling/consent-requests");
}

export function listSupabaseBoardingCounselingSharedSummaries() {
  return request<{ summaries: BoardingCounselingSharedSummary[] }>("/api/boarding/counseling/shared-summaries");
}

export function createSupabaseBoardingCounselingConsentRequest(input: {
  clientRequestId: string;
  studentId: string;
  guardianUserId: string;
  sessionOn: string;
  scheduledAt: string;
  topicCode: string;
  serviceKind: CounselingServiceKind;
  caseVisibility: "restricted" | "assigned_counselors";
  counselorUserIds: string[];
  followUpOn: string | null;
}) {
  return request<{ requestId: string; alreadyApplied: boolean; status: string }>("/api/boarding/counseling/consent-requests", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function respondSupabaseBoardingCounselingConsentRequest(
  requestId: string,
  decision: "approved" | "declined" | "withdrawn",
  consentTextVersion: string,
  clientRequestId: string,
) {
  return request<{ alreadyApplied: boolean; status: string }>(
    `/api/boarding/counseling/consent-requests/${encodeURIComponent(requestId)}/decision`, {
      method: "POST",
      body: JSON.stringify({ decision, consentTextVersion, clientRequestId }),
    },
  );
}

export function createSupabaseBoardingCounseling(input: {
  clientRequestId: string;
  studentId: string;
  sessionOn: string;
  topicCode: string;
  serviceKind: CounselingServiceKind;
  note: string;
  serviceDetails?: CounselingServiceDetails[keyof CounselingServiceDetails] | null;
  caseVisibility: "restricted" | "assigned_counselors";
  counselorUserIds: string[];
  followUpOn: string | null;
}) {
  return request<{ sessionId: string; alreadyApplied: boolean }>("/api/boarding/counseling", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function setSupabaseBoardingCounselingSharedSummary(
  sessionId: string,
  input: { clientRequestId: string; studentSummary: string; guardianSummary: string; revoke?: boolean },
) {
  return request<{ alreadyApplied: boolean }>(
    `/api/boarding/counseling/${encodeURIComponent(sessionId)}/shared-summary`, {
      method: "PUT", body: JSON.stringify(input),
    },
  );
}

export function listSupabaseBoardingCounselingCorrections(sessionId: string) {
  return request<{ corrections: BoardingCounselingCorrection[] }>(
    `/api/boarding/counseling/${encodeURIComponent(sessionId)}/corrections`,
  );
}

export function appendSupabaseBoardingCounselingCorrection(
  sessionId: string, input: { reason: string; correctedNote: string; clientRequestId: string },
) {
  return request<{ correctionId: string; alreadyApplied: boolean }>(
    `/api/boarding/counseling/${encodeURIComponent(sessionId)}/corrections`, {
      method: "POST", body: JSON.stringify(input),
    },
  );
}

export function listSupabaseBoardingCounselingAccessReviews() {
  return request<{ reviews: BoardingCounselingAccessReview[] }>("/api/boarding/counseling/access-reviews");
}

export function listSupabaseBoardingCounselingAccessEvents(reviewMonth: string, offset = 0, limit = 100) {
  const query = new URLSearchParams({ reviewMonth, offset: String(offset), limit: String(limit) });
  return request<{ totalCount: number; events: BoardingCounselingAccessEvent[] }>(
    `/api/boarding/counseling/access-events?${query}`,
  );
}

export function recordSupabaseBoardingCounselingAccessReview(reviewMonth: string) {
  return request<BoardingCounselingAccessReview & { alreadyApplied: boolean }>(
    "/api/boarding/counseling/access-reviews", {
      method: "POST", body: JSON.stringify({ reviewMonth }),
    },
  );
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

export function setSupabaseBoardingCounselingCaseOutputPolicy(
  sessionId: string,
  policy: { printEnabled: boolean; exportEnabled: boolean },
  clientRequestId: string,
) {
  return request<{ alreadyApplied: boolean }>(`/api/boarding/counseling/${encodeURIComponent(sessionId)}/output-policy`, {
    method: "PUT",
    body: JSON.stringify({ ...policy, clientRequestId }),
  });
}

export function auditSupabaseBoardingCounselingOutputRequest(
  sessionId: string,
  outputType: "print" | "export",
  clientRequestId: string,
) {
  return request<{ alreadyApplied: boolean }>(`/api/boarding/counseling/${encodeURIComponent(sessionId)}/output-requests`, {
    method: "POST",
    body: JSON.stringify({ outputType, clientRequestId }),
  });
}

export function setSupabaseBoardingCounselingAttachmentsEnabled(
  sessionId: string, enabled: boolean, clientRequestId: string,
) {
  return request<{ alreadyApplied: boolean }>(`/api/boarding/counseling/${encodeURIComponent(sessionId)}/attachment-policy`, {
    method: "PUT",
    body: JSON.stringify({ enabled, clientRequestId }),
  });
}

export function listSupabaseBoardingCounselingAttachments(sessionId: string) {
  return request<{ attachments: BoardingCounselingAttachment[] }>(
    `/api/boarding/counseling/${encodeURIComponent(sessionId)}/attachments`,
  );
}

export async function uploadSupabaseBoardingCounselingAttachment(
  sessionId: string, file: File, clientRequestId: string,
) {
  const token = await getAccessToken();
  if (!token) throw new BoardingCounselingHttpError(401, "Sesi Anda telah berakhir. Silakan masuk kembali.");
  const response = await fetch(`/api/boarding/counseling/${encodeURIComponent(sessionId)}/attachments`, {
    method: "POST", cache: "no-store", signal: AbortSignal.timeout(30000), body: file,
    headers: {
      Authorization: "Bearer " + token,
      "Content-Type": file.type,
      "X-Counseling-Request-Id": clientRequestId,
      Accept: "application/json",
    },
  });
  const payload: any = await response.json().catch(() => ({}));
  if (!response.ok) throw new BoardingCounselingHttpError(response.status,
    payload.error || "Lampiran konseling belum dapat disimpan.", payload.code);
  return payload as { attachmentId: string; alreadyApplied: boolean };
}

export async function downloadSupabaseBoardingCounselingAttachment(sessionId: string, attachmentId: string) {
  const token = await getAccessToken();
  if (!token) throw new BoardingCounselingHttpError(401, "Sesi Anda telah berakhir. Silakan masuk kembali.");
  const response = await fetch(
    `/api/boarding/counseling/${encodeURIComponent(sessionId)}/attachments/${encodeURIComponent(attachmentId)}`,
    { cache: "no-store", signal: AbortSignal.timeout(30000), headers: { Authorization: "Bearer " + token } },
  );
  if (!response.ok) {
    const payload: any = await response.json().catch(() => ({}));
    throw new BoardingCounselingHttpError(response.status, payload.error || "Lampiran konseling belum dapat dibuka.", payload.code);
  }
  return response.blob();
}
