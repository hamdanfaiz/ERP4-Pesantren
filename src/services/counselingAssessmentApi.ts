import { getAccessToken } from "../authSession";
import type {
  CounselingAssessmentAssignment,
  CounselingAssessmentForm,
  CounselingAssessmentOption,
  CounselingAssessmentQuestion,
} from "../server/supabaseCounselingAssessments";

export type CounselingAssessmentStudent = { id: string; name: string; grade: string; classId: string; roomId: string };
export type CounselingAssessmentCounselor = { userId: string; name: string };
export type CounselingAssessmentReport = {
  formId: string; suppressed: boolean; responseCount: number; minimumCohort: number;
  domains: Array<{ domain: string; averageScore: number; answerCount: number; mappingSuppressed: boolean; mappedOutcomes: Array<{ code: string; label: string; count: number; percent: number }> }>;
  questions: Array<{ id: string; prompt: string; domain: string; suppressed: boolean; options: Array<{ id: string; label: string; count: number | null; percent: number | null; outcomeCode?: string }> }>;
  groups: Array<{ dimension: string; groupCount: number; responseCount: number }>;
  groupMappings: Array<{
    dimension: "class" | "cohort" | "grade" | "room";
    label: string;
    responseCount: number;
    domains: Array<{
      domain: string;
      averageScore: number;
      answerCount: number;
      mappingSuppressed: boolean;
      mappedOutcomes: Array<{ code: string; label: string; count: number; percent: number }>;
    }>;
  }>;
};

export class CounselingAssessmentHttpError extends Error {
  constructor(public status: number, message: string, public code?: string) {
    super(message); this.name = "CounselingAssessmentHttpError";
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = await getAccessToken();
  if (!token) throw new CounselingAssessmentHttpError(401, "Sesi Anda telah berakhir. Silakan masuk kembali.");
  const headers = new Headers(init.headers || {});
  headers.set("Authorization", `Bearer ${token}`);
  headers.set("Accept", "application/json");
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  const response = await fetch(path, { ...init, headers, cache: "no-store", signal: init.signal || AbortSignal.timeout(12000) });
  const payload: any = await response.json().catch(() => ({}));
  if (!response.ok) throw new CounselingAssessmentHttpError(response.status,
    payload.error || "Asesmen belum dapat diproses.", payload.code);
  return payload as T;
}

export function listCounselingAssessmentForms() {
  return request<{ forms: CounselingAssessmentForm[] }>("/api/boarding/counseling/assessments/forms");
}
export function listCounselingAssessmentStudents() {
  return request<{ students: CounselingAssessmentStudent[] }>("/api/boarding/counseling/assessments/students");
}
export function listCounselingAssessmentCounselors() {
  return request<{ counselors: CounselingAssessmentCounselor[] }>("/api/boarding/counseling/assessments/counselors");
}
export function listCounselingAssessmentAssignments() {
  return request<{ assignments: CounselingAssessmentAssignment[] }>("/api/boarding/counseling/assessments/assignments");
}
export function createCounselingAssessmentForm(input: {
  code: string; title: string; assessmentType: string; description: string;
  questions: CounselingAssessmentQuestion[]; counselorUserIds: string[]; clientRequestId: string;
}) {
  return request<{ formId: string; alreadyApplied: boolean }>("/api/boarding/counseling/assessments/forms", {
    method: "POST", body: JSON.stringify(input),
  });
}
export function publishCounselingAssessmentForm(formId: string, action: "publish" | "close") {
  return request<{ success: boolean }>(`/api/boarding/counseling/assessments/forms/${encodeURIComponent(formId)}/publish`, {
    method: "POST", body: JSON.stringify({ action }),
  });
}
export function assignCounselingAssessment(input: { formId: string; studentId: string; dueOn: string | null; clientRequestId: string }) {
  return request<{ assignmentId: string; alreadyApplied: boolean }>("/api/boarding/counseling/assessments/assignments", {
    method: "POST", body: JSON.stringify(input),
  });
}
export function submitCounselingAssessment(assignmentId: string, input: {
  answers: Record<string, string>; studentConsent: true; clientRequestId: string;
}) {
  return request<{ responseId: string; alreadyApplied: boolean }>(
    `/api/boarding/counseling/assessments/assignments/${encodeURIComponent(assignmentId)}/submit`, {
      method: "POST", body: JSON.stringify(input),
    },
  );
}
export function getCounselingAssessmentReport(formId: string) {
  return request<CounselingAssessmentReport>(
    `/api/boarding/counseling/assessments/forms/${encodeURIComponent(formId)}/report`,
  );
}

export type { CounselingAssessmentAssignment, CounselingAssessmentForm, CounselingAssessmentOption, CounselingAssessmentQuestion };
