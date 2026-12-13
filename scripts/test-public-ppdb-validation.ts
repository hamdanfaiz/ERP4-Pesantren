import assert from "node:assert/strict";
import { assertPublicPpdbTotalDocumentSize } from "../src/server/supabasePublicPpdb";
import {
  getSupabasePpdbCandidateInterviewAppointment,
  saveSupabasePpdbInterviewAppointment,
  SupabasePpdbError,
  transitionSupabasePpdbInterviewAppointment,
} from "../src/server/supabasePpdb";

const threeMiB = [
  { bytes: new Uint8Array(2 * 1024 * 1024) },
  { bytes: new Uint8Array(1024 * 1024) },
];
assert.doesNotThrow(() => assertPublicPpdbTotalDocumentSize(threeMiB));

assert.throws(
  () => assertPublicPpdbTotalDocumentSize([...threeMiB, { bytes: new Uint8Array(1) }]),
  (error: any) => error?.status === 400 && /maksimal 3 MB/.test(error.message),
  "server rejects direct API uploads that bypass the browser's 3 MB total",
);
assert.doesNotThrow(() => assertPublicPpdbTotalDocumentSize([]));

const tenantId = "c7400000-0000-4000-8000-000000000001";
const actorId = "c7400000-0000-4000-8000-000000000011";
const candidateId = "c7400000-0000-4000-8000-000000000101";
const employeeId = "c7400000-0000-4000-8000-000000000301";
const appointmentId = "c7400000-0000-4000-8000-000000000401";
const originalFetch = globalThis.fetch;
const originalUrl = process.env.SUPABASE_URL;
const originalSecret = process.env.SUPABASE_SECRET_KEY;
process.env.SUPABASE_URL = "https://ppdb-interview-test.supabase.co";
process.env.SUPABASE_SECRET_KEY = "sb_secret_synthetic_test_only";
const capturedRequests: Array<{ path: string; method: string; select: string | null; body: Record<string, unknown> | null }> = [];
let interviewStatus = "scheduled";
globalThis.fetch = async (input: string | URL | Request, init: RequestInit = {}) => {
  const url = new URL(String(input));
  const body = typeof init.body === "string" ? JSON.parse(init.body) : null;
  capturedRequests.push({ path: url.pathname, method: init.method || "GET", select: url.searchParams.get("select"), body });
  let payload: unknown = [];
  if (url.pathname === "/rest/v1/tenants") payload = [{ id: tenantId }];
  else if (url.pathname === "/rest/v1/candidates") payload = [{ id: candidateId, stage: "Interview" }];
  else if (url.pathname === "/rest/v1/hris_employees") payload = [{ id: employeeId, full_name: "Pewawancara Uji", job_title: "Ustadz", department: "PPDB", employment_status: "active" }];
  else if (url.pathname === "/rest/v1/ppdb_interview_appointments") payload = [{
    id: appointmentId,
    candidate_id: candidateId,
    interviewer_employee_id: employeeId,
    starts_at: "2030-01-01T10:00:00.000Z",
    ends_at: "2030-01-01T11:00:00.000Z",
    status: interviewStatus,
    notes: "Catatan rahasia UAT",
  }];
  else if (url.pathname === "/rest/v1/rpc/manage_admin_ppdb_interview_appointment") {
    const action = String(body?.p_action || "");
    payload = { appointmentId: body?.p_appointment_id || appointmentId, alreadyApplied: false, status: action === "cancel" ? "cancelled" : "scheduled" };
  }
  return new Response(JSON.stringify(payload), { status: 200, headers: { "Content-Type": "application/json" } });
};

try {
  const withoutNotePermission = await getSupabasePpdbCandidateInterviewAppointment(
    tenantId, actorId, "Admin", candidateId, false,
  );
  assert.equal(withoutNotePermission.appointment?.notes, "", "interview notes are omitted when field access is denied");
  assert.equal(withoutNotePermission.appointment?.interviewerName, "Pewawancara Uji");
  assert.equal(capturedRequests.filter((item) => item.path === "/rest/v1/ppdb_interview_appointments").at(-1)?.select,
    "id,candidate_id,interviewer_employee_id,starts_at,ends_at,status", "unauthorized interview-note fields are not queried from Supabase");

  const withNotePermission = await getSupabasePpdbCandidateInterviewAppointment(
    tenantId, actorId, "Admin", candidateId, true,
  );
  assert.equal(withNotePermission.appointment?.notes, "Catatan rahasia UAT", "authorized viewers receive interview notes");
  assert.equal(capturedRequests.filter((item) => item.path === "/rest/v1/ppdb_interview_appointments").at(-1)?.select,
    "id,candidate_id,interviewer_employee_id,starts_at,ends_at,status,notes", "authorized interview-note fields are selected from Supabase");
  interviewStatus = "completed";
  const completedAppointment = await getSupabasePpdbCandidateInterviewAppointment(
    tenantId, actorId, "Admin", candidateId, true,
  );
  assert.equal(completedAppointment.appointment?.status, "completed", "the read API preserves a completed appointment status");
  interviewStatus = "cancelled";
  const cancelledAppointment = await getSupabasePpdbCandidateInterviewAppointment(
    tenantId, actorId, "Admin", candidateId, true,
  );
  assert.equal(cancelledAppointment.appointment?.status, "cancelled", "the read API preserves a cancelled appointment status");
  interviewStatus = "unexpected";
  await assert.rejects(
    getSupabasePpdbCandidateInterviewAppointment(tenantId, actorId, "Admin", candidateId, true),
    (error: unknown) => error instanceof SupabasePpdbError && error.status === 503,
    "the read API fails closed for an unknown persisted appointment status",
  );
  interviewStatus = "scheduled";

  const futureStart = new Date(Date.now() + 60 * 60_000);
  const futureEnd = new Date(futureStart.getTime() + 60 * 60_000);
  const saveResult = await saveSupabasePpdbInterviewAppointment(tenantId, actorId, "Admin", candidateId, {
    interviewerEmployeeId: employeeId,
    startsAt: futureStart.toISOString(),
    endsAt: futureEnd.toISOString(),
    notes: "  Catatan terpangkas  ",
  });
  assert.equal(saveResult.status, "scheduled");
  const scheduleWrite = capturedRequests.find((item) => item.path === "/rest/v1/rpc/manage_admin_ppdb_interview_appointment" && item.body?.p_action === "schedule");
  assert.equal(scheduleWrite?.body?.p_notes, "Catatan terpangkas", "schedule notes are trimmed before reaching the RPC");

  await saveSupabasePpdbInterviewAppointment(tenantId, actorId, "Admin", candidateId, {
    interviewerEmployeeId: employeeId,
    startsAt: futureStart.toISOString(),
    endsAt: futureEnd.toISOString(),
  });
  const scheduleWithoutNotes = capturedRequests.filter((item) => item.path === "/rest/v1/rpc/manage_admin_ppdb_interview_appointment" && item.body?.p_action === "schedule").at(-1);
  assert.equal(scheduleWithoutNotes?.body?.p_notes, null, "callers without notes field access can preserve existing notes by omitting the field");

  const beforeLongAppointment = capturedRequests.length;
  await assert.rejects(
    saveSupabasePpdbInterviewAppointment(tenantId, actorId, "Admin", candidateId, {
      interviewerEmployeeId: employeeId,
      startsAt: futureStart.toISOString(),
      endsAt: new Date(futureStart.getTime() + 9 * 60 * 60_000).toISOString(),
    }),
    (error: unknown) => error instanceof SupabasePpdbError && error.status === 400,
    "the server helper rejects appointment durations over eight hours before a database write",
  );
  assert.equal(capturedRequests.length, beforeLongAppointment + 1, "duration validation performs only the active-tenant read and skips the write RPC");
  assert.equal(capturedRequests.filter((item) => item.path === "/rest/v1/rpc/manage_admin_ppdb_interview_appointment").length, 2);

  const transition = await transitionSupabasePpdbInterviewAppointment(tenantId, actorId, "Admin", appointmentId, "cancel");
  assert.equal(transition.status, "cancelled", "appointment cancellation returns its final status");

  const beforeRejectedRole = capturedRequests.length;
  await assert.rejects(
    getSupabasePpdbCandidateInterviewAppointment(tenantId, actorId, "Santri", candidateId),
    (error: unknown) => error instanceof SupabasePpdbError && error.status === 403,
    "non-admin roles cannot read Admin interview scheduling data",
  );
  assert.equal(capturedRequests.length, beforeRejectedRole, "role rejection happens before any Supabase request");
} finally {
  globalThis.fetch = originalFetch;
  if (originalUrl === undefined) delete process.env.SUPABASE_URL;
  else process.env.SUPABASE_URL = originalUrl;
  if (originalSecret === undefined) delete process.env.SUPABASE_SECRET_KEY;
  else process.env.SUPABASE_SECRET_KEY = originalSecret;
}

console.log("Public PPDB document limits and interview schedule service access checks passed.");