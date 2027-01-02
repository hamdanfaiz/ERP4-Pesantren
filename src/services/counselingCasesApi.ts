import { getAccessToken } from "../authSession";

export type CounselingCaseStatus = "needs_review" | "open" | "in_progress" | "monitoring" | "closed" | "referred";
export type CounselingCaseStatusTarget = Exclude<CounselingCaseStatus, "needs_review">;
export type CounselingCaseStatusReason = "case_opened" | "follow_up_needed" | "progress_review" | "goal_met" | "external_referral" | "administrative_correction";
export type CounselingCaseStatusItem = {
  sessionId: string; studentId: string; studentName: string; sessionOn: string; topicCode: string;
  status: CounselingCaseStatus; updatedAt: string;
};
export type CounselingReferralArea = "personal" | "social" | "learning" | "career" | "health";
export type CounselingReferralReason = "academic_progress" | "attendance" | "peer_relationship" | "adaptation" | "family_transition" | "health_support" | "career_planning" | "other";
export type CounselingReferralStatus = "submitted" | "assigned" | "accepted" | "declined" | "in_progress" | "monitoring" | "referred_external" | "closed";
export type CounselingReferral = {
  id: string; studentId: string; studentName: string; requesterUserId: string; requesterName: string;
  assignedCounselorUserId: string; assignedCounselorName: string; serviceArea: CounselingReferralArea;
  reasonCode: CounselingReferralReason; priority: "routine" | "soon"; status: CounselingReferralStatus;
  externalProviderType: string; externalProviderName: string; externalFollowUpOn: string; createdAt: string; updatedAt: string;
};
export type CounselingReferralCounselor = { userId: string; name: string };
export type CounselingReferralStudent = { id: string; name: string };
export type CounselingReferralAction = "assign" | "accept" | "decline" | "start" | "monitor" | "refer_external" | "close";
export type CounselingWorkloadItem = {
  counselorUserId: string;
  counselorName: string;
  counselorActive: boolean;
  individualSessions: number;
  activeCases: number;
  classicalSessions: number;
  classicalServiceHours: number;
  groupSessions: number;
  studentsHandled: number;
  activeReferrals: number;
  scheduledAppointments: number;
};

export class CounselingCaseHttpError extends Error {
  constructor(public status: number, message: string) { super(message); this.name = "CounselingCaseHttpError"; }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = await getAccessToken();
  if (!token) throw new CounselingCaseHttpError(401, "Sesi Anda telah berakhir. Silakan masuk kembali.");
  const headers = new Headers(init.headers || {});
  headers.set("Authorization", `Bearer ${token}`);
  headers.set("Accept", "application/json");
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  const response = await fetch(path, { ...init, headers, cache: "no-store", signal: init.signal || AbortSignal.timeout(12000) });
  const payload: any = await response.json().catch(() => ({}));
  if (!response.ok) throw new CounselingCaseHttpError(response.status, payload.error || "Status kasus atau rujukan belum dapat diproses.");
  return payload as T;
}

export function listCounselingCaseStatuses() {
  return request<{ cases: CounselingCaseStatusItem[] }>("/api/boarding/counseling/cases/statuses");
}
export function listCounselingWorkload(fromDate: string, toDate: string) {
  const query = new URLSearchParams({ from: fromDate, to: toDate });
  return request<{ counselors: CounselingWorkloadItem[] }>(`/api/boarding/counseling/reports/workload?${query.toString()}`);
}
export function setCounselingCaseStatus(sessionId: string, input: { status: CounselingCaseStatusTarget; reasonCode: CounselingCaseStatusReason; clientRequestId: string }) {
  return request<{ success: boolean; alreadyApplied: boolean; status: CounselingCaseStatus }>(`/api/boarding/counseling/cases/${encodeURIComponent(sessionId)}/status`, {
    method: "POST", body: JSON.stringify(input),
  });
}
export function listCounselingReferralStudents() {
  return request<{ students: CounselingReferralStudent[] }>("/api/boarding/counseling/referrals/students");
}
export function listCounselingReferralCounselors(studentId: string) {
  return request<{ counselors: CounselingReferralCounselor[] }>(`/api/boarding/counseling/referrals/counselors?studentId=${encodeURIComponent(studentId)}`);
}
export function listCounselingReferrals() {
  return request<{ referrals: CounselingReferral[] }>("/api/boarding/counseling/referrals");
}
export function createCounselingReferral(input: {
  studentId: string; serviceArea: CounselingReferralArea; reasonCode: CounselingReferralReason; priority: "routine" | "soon"; clientRequestId: string;
}) {
  return request<{ referralId: string; alreadyApplied: boolean }>("/api/boarding/counseling/referrals", {
    method: "POST", body: JSON.stringify(input),
  });
}
export function transitionCounselingReferral(referralId: string, input: {
  action: CounselingReferralAction; clientRequestId: string; assignedCounselorUserId?: string;
  externalProviderType?: string; externalProviderName?: string; externalFollowUpOn?: string;
}) {
  return request<{ success: boolean; alreadyApplied: boolean; status: CounselingReferralStatus }>(`/api/boarding/counseling/referrals/${encodeURIComponent(referralId)}/transition`, {
    method: "POST", body: JSON.stringify(input),
  });
}
