import { getAccessToken } from "../authSession";

export type CounselingAppointmentArea = "personal" | "social" | "learning" | "career";
export type CounselingAppointmentStatus = "pending" | "accepted" | "declined" | "cancelled";
export type CounselingAppointmentStudent = { id: string; name: string; grade: string; classId: string };
export type CounselingAppointmentCounselor = { userId: string; name: string };
export type CounselingAppointment = {
  id: string; studentId: string; studentName: string; studentGrade: string; requesterUserId: string; requesterName: string;
  serviceArea: CounselingAppointmentArea; preferredStartAt: string; preferredEndAt: string; status: CounselingAppointmentStatus;
  assignedCounselorUserId: string; assignedCounselorName: string; scheduledStartAt: string; scheduledEndAt: string; createdAt: string;
};

export class CounselingAppointmentHttpError extends Error {
  constructor(public status: number, message: string) { super(message); this.name = "CounselingAppointmentHttpError"; }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = await getAccessToken();
  if (!token) throw new CounselingAppointmentHttpError(401, "Sesi Anda telah berakhir. Silakan masuk kembali.");
  const headers = new Headers(init.headers || {});
  headers.set("Authorization", `Bearer ${token}`);
  headers.set("Accept", "application/json");
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  const response = await fetch(path, { ...init, headers, cache: "no-store", signal: init.signal || AbortSignal.timeout(12000) });
  const payload: any = await response.json().catch(() => ({}));
  if (!response.ok) throw new CounselingAppointmentHttpError(response.status, payload.error || "Janji konseling belum dapat diproses.");
  return payload as T;
}

export function listCounselingAppointmentRequests() {
  return request<{ appointments: CounselingAppointment[] }>("/api/boarding/counseling/appointments");
}
export function listCounselingAppointmentStudents() {
  return request<{ students: CounselingAppointmentStudent[] }>("/api/boarding/counseling/appointments/students");
}
export function listCounselingAppointmentCounselors() {
  return request<{ counselors: CounselingAppointmentCounselor[] }>("/api/boarding/counseling/appointments/counselors");
}
export function createCounselingAppointmentRequest(input: {
  studentId: string; serviceArea: CounselingAppointmentArea; preferredStartAt: string; preferredEndAt: string; clientRequestId: string;
}) {
  return request<{ requestId: string; alreadyApplied: boolean }>("/api/boarding/counseling/appointments", {
    method: "POST", body: JSON.stringify(input),
  });
}
export function decideCounselingAppointmentRequest(requestId: string, input: {
  action: "accept" | "decline" | "cancel" | "reschedule"; scheduledStartAt?: string;
  scheduledEndAt?: string; assignedCounselorUserId?: string; clientRequestId: string;
}) {
  return request<{ success: boolean; alreadyApplied?: boolean }>(`/api/boarding/counseling/appointments/${encodeURIComponent(requestId)}/decision`, {
    method: "POST", body: JSON.stringify(input),
  });
}
