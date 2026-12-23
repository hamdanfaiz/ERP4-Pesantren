import assert from "node:assert/strict";
import { getSupabaseAcademicReportWorkspace, SupabaseAcademicError } from "../src/server/supabaseAcademic";

// Exercise the server aggregation without contacting a database or using credentials.
process.env.SUPABASE_URL = "http://127.0.0.1:1";
process.env.SUPABASE_SECRET_KEY = "sb_secret_synthetic_test";
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const students = Array.from({ length: 251 }, (_, i) => ({ studentId: id(i + 1),
  studentName: `Santri ${i + 1}`, className: i % 2 ? "VII B" : "VII A", status: i === 250 ? "published" : "unstarted" }));
const originalFetch = globalThis.fetch;
const calls: { path: string; body?: Record<string, unknown> }[] = [];
let fault: "none" | "duplicate" | "term" | "cursor" = "none";
globalThis.fetch = async (input, init) => {
  const url = new URL(String(input));
  const body = init?.body ? JSON.parse(String(init.body)) as Record<string, unknown> : undefined;
  calls.push({ path: url.pathname, body });
  if (url.pathname.endsWith("/get_academic_report_workspace_page")) {
    const second = body?.p_after != null;
    const rows = second ? [students[250]] : students.slice(0, 250);
    if (second && fault === "duplicate") rows[0] = students[0];
    return Response.json({ success: true, term: { id: second && fault === "term" ? id(900) : id(901) },
      students: rows, nextCursor: second ? null : fault === "cursor" ? id(249) : id(250) });
  }
  if (url.pathname.endsWith("/academic_report_templates")) return Response.json([]);
  if (url.pathname.endsWith("/academic_report_cards")) {
    assert.equal(url.searchParams.get("student_id"), `in.(${id(251)})`);
    return Response.json([{ student_id: id(251), publication_identity: { version: 1 } }]);
  }
  throw new Error(`Unexpected path ${url.pathname}`);
};

try {
  const workspace = () => getSupabaseAcademicReportWorkspace(id(800), id(801), "Admin");
  const result = await workspace();
  assert.equal(result.students.length, 251);
  assert.equal(new Set(result.students.map((s: { studentId: string }) => s.studentId)).size, 251);
  assert.deepEqual(result.students.find((s: { studentId: string }) => s.studentId === id(251)).publicationIdentity, { version: 1 });
  assert.equal(calls.filter(c => c.path.endsWith("/get_academic_report_workspace_page")).length, 2);
  assert.equal(calls[1].body?.p_after, id(250));
  for (const failure of ["duplicate", "term", "cursor"] as const) {
    fault = failure;
    await assert.rejects(workspace, (error: unknown) => error instanceof SupabaseAcademicError && error.status === 503);
  }
  await assert.rejects(() => getSupabaseAcademicReportWorkspace(id(800), "invalid", "Admin"),
    (error: unknown) => error instanceof SupabaseAcademicError && error.status === 403);
  console.log("Academic report page aggregation and failure safeguards passed.");
} finally {
  globalThis.fetch = originalFetch;
}
