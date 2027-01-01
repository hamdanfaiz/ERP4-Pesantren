import assert from "node:assert/strict";
import { buildCounselingEarlyWarning, findAcademicDecline } from "../src/lib/counselingStudentRisk";
import { getSupabaseCounselingStudentRecord } from "../src/server/supabaseCounselingStudentRecord";

const id = (suffix: string) => `e3050000-0000-4000-8000-${suffix.padStart(12, "0")}`;
const studentId = id("1"), tenantId = id("2"), sessionId = id("3");

const scores = [
  { score: 86, recordedAt: "2026-10-01", subjectKey: "math", subjectLabel: "Matematika", assessmentKey: "exam" },
  { score: 84, recordedAt: "2026-10-02", subjectKey: "math", subjectLabel: "Matematika", assessmentKey: "exam" },
  { score: 82, recordedAt: "2026-10-03", subjectKey: "math", subjectLabel: "Matematika", assessmentKey: "exam" },
  { score: 62, recordedAt: "2026-11-01", subjectKey: "math", subjectLabel: "Matematika", assessmentKey: "exam" },
  { score: 60, recordedAt: "2026-11-02", subjectKey: "math", subjectLabel: "Matematika", assessmentKey: "exam" },
  { score: 58, recordedAt: "2026-11-03", subjectKey: "math", subjectLabel: "Matematika", assessmentKey: "exam" },
];
assert.equal(findAcademicDecline(scores).length, 1, "comparable assessment series identifies a meaningful decline");
assert.equal(findAcademicDecline(scores.map((row) => ({ ...row, assessmentKey: "different" }))).length, 1,
  "a different assessment type still forms its own comparable six-point series");
assert.equal(findAcademicDecline(scores.slice(0, 5)).length, 0, "fewer than six assessments does not infer a decline");
assert.equal(findAcademicDecline(scores.map((row, index) => ({ ...row, assessmentKey: index % 2 ? "odd" : "even" }))).length, 0,
  "unrelated assessment groups are not combined");

const risk = buildCounselingEarlyWarning({
  studentId, studentName: "UAT Siswa", grade: "Kelas Uji", assessments: scores,
  attendance: [{ status: "Alfa", date: "2026-11-10" }, { status: "Alfa", date: "2026-11-11" }, { status: "Alfa", date: "2026-11-12" }],
  discipline: [], hasCounselingFollowUp: true,
});
assert.equal(risk?.priority, "high", "two or more independent indicators require a high-priority human review");
assert.deepEqual(risk?.signals.map((signal) => signal.code), ["attendance_alfa", "academic_drop", "counseling_follow_up"]);
assert.ok(!JSON.stringify(risk).includes("catatan rahasia"), "risk output contains no raw counseling note text");
assert.equal(buildCounselingEarlyWarning({ studentId, studentName: "UAT", grade: "", assessments: [], attendance: [], discipline: [], hasCounselingFollowUp: false }), null,
  "no signal is emitted when no threshold is crossed");

const originalFetch = globalThis.fetch;
const previousUrl = process.env.SUPABASE_URL;
const previousKey = process.env.SUPABASE_SECRET_KEY;
process.env.SUPABASE_URL = "https://counseling-record-test.supabase.co";
process.env.SUPABASE_SECRET_KEY = "sb_secret_synthetic_test_key";
const calls: Array<{ path: string; select: string; tenant: string }> = [];
globalThis.fetch = (async (input: RequestInfo | URL) => {
  const url = new URL(String(input));
  const select = url.searchParams.get("select") || "";
  const tenant = url.searchParams.get("tenant_id") || "";
  calls.push({ path: url.pathname, select, tenant });
  if (url.searchParams.has("offset") && url.searchParams.get("offset") !== "0") {
    return new Response("[]", { status: 200, headers: { "Content-Type": "application/json" } });
  }
  let rows: Record<string, unknown>[] = [];
  if (url.pathname.endsWith("/students")) rows = [{ id: studentId, name: "UAT Siswa", nis: "UAT-001", grade: "Kelas Uji", status: "active" }];
  else if (url.pathname.endsWith("/academic_records")) rows = [{ id: id("4"), record_data: { score: 80, subject: "Matematika", assessmentType: "Ulangan", privateNote: "catatan rahasia" }, created_at: "2026-11-01", updated_at: "2026-11-01" }];
  else if (url.pathname.endsWith("/academic_class_attendance")) rows = [{ id: sessionId, attendance_date: "2026-11-10" }];
  else if (url.pathname.endsWith("/academic_class_attendance_marks")) rows = [{ id: id("5"), session_id: sessionId, status: "Hadir" }];
  else if (url.pathname.endsWith("/healthcare_growth_assessments")) rows = [{ id: id("6"), measured_on: "2026-11-10", height_cm: 150, weight_kg: 45, bmi: 20, observation: "private" }];
  else if (url.pathname.endsWith("/healthcare_dental_assessments")) rows = [{ id: id("7"), examined_on: "2026-11-10", oral_status: "baik", brushing_status: "rutin", findings: "private" }];
  else if (url.pathname.endsWith("/boarding_discipline_incidents")) rows = [{ id: id("8"), points: 0, incident_date: "2026-11-10", details: "private" }];
  else if (url.pathname.endsWith("/guardian_students")) rows = [{ id: id("9"), relationship: "Ibu", guardian_id: id("10"), phone: "private" }];
  return new Response(JSON.stringify(rows), { status: 200, headers: { "Content-Type": "application/json" } });
}) as typeof fetch;

try {
  const record = await getSupabaseCounselingStudentRecord({
    tenantId, studentId, now: new Date("2026-11-20T12:00:00.000Z"), counselingStatuses: [{ studentId, status: "monitoring" }],
    access: { identifiers: true, academic: true, attendance: true, healthGrowth: true, healthDental: true, discipline: true, family: true, caseStatus: true },
  });
  assert.equal(record.student.name, "UAT Siswa");
  assert.equal(record.sources.attendance.counts.Hadir, 1, "attendance is joined from dated, tenant-scoped sessions");
  assert.equal(record.sources.counseling.activeFollowUps, 1, "counseling is reduced to a follow-up count");
  const serialized = JSON.stringify(record);
  for (const secret of ["catatan rahasia", "private", "guardian_id", "phone"]) assert.ok(!serialized.includes(secret), `record omits ${secret}`);
  assert.ok(calls.every((call) => call.tenant === `eq.${tenantId}`), "every table read is tenant-filtered");
  assert.ok(calls.every((call) => !/privateNote|observation|findings|details|phone/.test(call.select)), "source queries select only the approved summary fields");
  assert.ok(calls.some((call) => call.path.endsWith("/academic_class_attendance_marks") && call.select.includes("session_id")), "attendance lookup uses only recent session IDs");
  console.log("Counseling student record privacy, tenant scope, dated attendance, and risk thresholds passed.");
} finally {
  globalThis.fetch = originalFetch;
  if (previousUrl === undefined) delete process.env.SUPABASE_URL; else process.env.SUPABASE_URL = previousUrl;
  if (previousKey === undefined) delete process.env.SUPABASE_SECRET_KEY; else process.env.SUPABASE_SECRET_KEY = previousKey;
}
