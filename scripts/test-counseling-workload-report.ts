import assert from "node:assert/strict";
import { listSupabaseCounselingWorkload, SupabaseCounselingCaseError } from "../src/server/supabaseCounselingCases";

const originalFetch = globalThis.fetch;
const previousUrl = process.env.SUPABASE_URL;
const previousKey = process.env.SUPABASE_SECRET_KEY;
process.env.SUPABASE_URL = "https://workload-test.supabase.co";
process.env.SUPABASE_SECRET_KEY = "sb_secret_synthetic_test_key";

let calls = 0;
let sentBody: Record<string, unknown> | null = null;
globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
  calls += 1;
  sentBody = JSON.parse(String(init?.body || "{}")) as Record<string, unknown>;
  return new Response(JSON.stringify([{
    counselor_user_id: "e3050000-0000-4000-8000-000000000001",
    counselor_name: "Konselor Sintetis",
    counselor_active: true,
    individual_sessions: "8",
    active_cases: "2",
    classical_sessions: "2",
    classical_service_hours: "1.50",
    group_sessions: "3",
    students_handled: "7",
    active_referrals: "1",
    scheduled_appointments: "4",
  }]), { status: 200, headers: { "Content-Type": "application/json" } });
}) as typeof fetch;

try {
  const report = await listSupabaseCounselingWorkload({
    uid: "e3050000-0000-4000-8000-000000000002",
    tenantId: "e3050000-0000-4000-8000-000000000003",
    role: "Admin",
  }, "2027-01-01", "2027-01-31");
  assert.equal(calls, 1, "authorized report makes one trusted RPC request");
  assert.deepEqual(sentBody, {
    p_tenant_id: "e3050000-0000-4000-8000-000000000003",
    p_actor_user_id: "e3050000-0000-4000-8000-000000000002",
    p_expected_role: "admin",
    p_from_date: "2027-01-01",
    p_to_date: "2027-01-31",
  }, "RPC receives only actor, tenant, role, and bounded date range");
  assert.deepEqual(report, [{
    counselorUserId: "e3050000-0000-4000-8000-000000000001",
    counselorName: "Konselor Sintetis",
    counselorActive: true,
    individualSessions: 8,
    activeCases: 2,
    classicalSessions: 2,
    classicalServiceHours: 1.5,
    groupSessions: 3,
    studentsHandled: 7,
    activeReferrals: 1,
    scheduledAppointments: 4,
  }], "aggregate RPC values are normalized without student or note fields");

  await assert.rejects(
    () => listSupabaseCounselingWorkload({ uid: "e3050000-0000-4000-8000-000000000004", tenantId: "e3050000-0000-4000-8000-000000000003", role: "Ustadz" }, "2027-01-01", "2027-01-31"),
    (error: unknown) => error instanceof SupabaseCounselingCaseError && error.status === 403,
    "counselor role is denied before database access",
  );
  for (const [from, to] of [["2027-02-31", "2027-03-01"], ["2027-02-01", "2027-01-31"], ["2027-01-01", "2028-01-02"]]) {
    await assert.rejects(
      () => listSupabaseCounselingWorkload({ uid: "e3050000-0000-4000-8000-000000000002", tenantId: "e3050000-0000-4000-8000-000000000003", role: "Admin" }, from, to),
      (error: unknown) => error instanceof SupabaseCounselingCaseError && error.status === 400,
      `invalid workload date window ${from} to ${to} is rejected`,
    );
  }
  assert.equal(calls, 1, "invalid and unauthorized requests never call Supabase");
  console.log("Counseling workload report input and response privacy checks passed.");
} finally {
  globalThis.fetch = originalFetch;
  if (previousUrl === undefined) delete process.env.SUPABASE_URL;
  else process.env.SUPABASE_URL = previousUrl;
  if (previousKey === undefined) delete process.env.SUPABASE_SECRET_KEY;
  else process.env.SUPABASE_SECRET_KEY = previousKey;
}
