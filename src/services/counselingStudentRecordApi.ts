import { getAccessToken } from "../authSession";

export type CounselingStudentListItem = { id: string; name: string; grade: string; nis?: string };
export type CounselingRecordSource<T = Record<string, unknown>> = { state: "available" | "restricted" | "module_unavailable"; [key: string]: unknown } & T;
export type CounselingStudentRecord = {
  student: { id: string; name: string; grade: string; nis?: string };
  sources: Record<string, any>;
  privacy: string;
};
export type CounselingRiskReport = {
  items: Array<{ studentId: string; studentName: string; grade: string; priority: "review" | "high"; signals: Array<{ code: string; label: string; evidence: string }> }>;
  total: number; highPriority: number; needsReview: number; generatedAt: string; period: { academicDays: number; attendanceAndDisciplineDays: number }; notice: string;
};

export class CounselingStudentRecordHttpError extends Error {
  constructor(public status: number, message: string) { super(message); this.name = "CounselingStudentRecordHttpError"; }
}

async function request<T>(path: string): Promise<T> {
  const token = await getAccessToken();
  if (!token) throw new CounselingStudentRecordHttpError(401, "Sesi Anda berakhir. Silakan masuk kembali.");
  const response = await fetch(path, { headers: { Authorization: `Bearer ${token}`, Accept: "application/json" }, cache: "no-store", signal: AbortSignal.timeout(30000) });
  const payload: any = await response.json().catch(() => ({}));
  if (!response.ok) throw new CounselingStudentRecordHttpError(response.status, payload.error || "Ringkasan siswa belum dapat dimuat.");
  return payload as T;
}

export async function listCounselingRecordStudents() {
  return request<{ students: CounselingStudentListItem[] }>("/api/boarding/counseling/student-record/students");
}

export async function getCounselingStudentRecord(studentId: string) {
  return request<CounselingStudentRecord>(`/api/boarding/counseling/student-record/students/${encodeURIComponent(studentId)}`);
}

export async function getCounselingEarlyWarningReport() {
  return request<CounselingRiskReport>("/api/boarding/counseling/reports/early-warning");
}
