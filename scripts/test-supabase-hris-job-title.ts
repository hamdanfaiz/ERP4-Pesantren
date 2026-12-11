import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { listSupabaseHrisSnapshot, upsertSupabaseHrisEmployee } from "../src/server/supabaseHris";
import { saveSupabaseReferenceItem } from "../src/server/supabaseReferenceCatalog";

const tenantId = "d5200000-0000-4000-8000-000000000001";
const otherTenantId = "d5200000-0000-4000-8000-000000000002";
const actorId = "d5200000-0000-4000-8000-000000000011";
const employeeId = "d5200000-0000-4000-8000-000000000101";
const clientRequestId = "d5200000-0000-4000-8000-000000000201";
const organizationUnitId = "d5200000-0000-4000-8000-000000000301";
const referenceId = "d5200000-0000-4000-8000-000000000401";
const originalEnvironment = {
  url: process.env.SUPABASE_URL,
  secret: process.env.SUPABASE_SECRET_KEY,
  serviceRole: process.env.SUPABASE_SERVICE_ROLE_KEY,
};
const originalFetch = globalThis.fetch;
const calls: Array<{ url: URL; init: RequestInit }> = [];
const references: Array<Record<string, unknown>> = [];
let rpcPayload: Record<string, unknown> | null = null;
let rpcErrorResponse: Response | null = null;

process.env.SUPABASE_URL = "https://vqe-hris-job-title-test.example.invalid";
process.env.SUPABASE_SECRET_KEY = "sb_secret_test_only_not_a_real_key";
delete process.env.SUPABASE_SERVICE_ROLE_KEY;

globalThis.fetch = (async (input: URL | RequestInfo, init: RequestInit = {}) => {
  const url = new URL(String(input));
  calls.push({ url, init });

  if (url.pathname === "/rest/v1/tenants") {
    const requestedTenant = url.searchParams.get("id")?.replace(/^eq\./, "") || tenantId;
    return Response.json([{ id: requestedTenant, status: "active" }]);
  }
  if (url.pathname === "/rest/v1/tenant_reference_items" && init.method === "POST") {
    const payload = JSON.parse(String(init.body));
    references.push({
      id: referenceId, ...payload, created_at: "2026-11-30T00:00:00.000Z", updated_at: "2026-11-30T00:00:00.000Z",
    });
    return Response.json([], { status: 201 });
  }
  if (url.pathname === "/rest/v1/tenant_reference_items") {
    const matches = references.filter((row) => {
      const tenant = url.searchParams.get("tenant_id")?.replace(/^eq\./, "");
      const domain = url.searchParams.get("domain")?.replace(/^eq\./, "");
      const id = url.searchParams.get("id")?.replace(/^eq\./, "");
      const code = url.searchParams.get("code")?.replace(/^eq\./, "");
      const status = url.searchParams.get("status")?.replace(/^eq\./, "");
      return (!tenant || row.tenant_id === tenant)
        && (!domain || row.domain === domain)
        && (!id || row.id === id)
        && (!code || row.code === code)
        && (!status || row.status === status);
    });
    return Response.json(matches);
  }
  if (url.pathname === "/rest/v1/organization_units") {
    return Response.json([{
      id: organizationUnitId, code: "ADMIN", name: "Administrasi", unit_type: "department", status: "active",
    }]);
  }
  if (["/rest/v1/hris_employees", "/rest/v1/hris_attendance", "/rest/v1/hris_leave_requests"].includes(url.pathname)) {
    return Response.json([]);
  }
  if (url.pathname === "/rest/v1/rpc/upsert_hris_employee_with_unit") {
    rpcPayload = JSON.parse(String(init.body));
    if (rpcErrorResponse) return rpcErrorResponse;
    return Response.json({ id: employeeId, employeeNumber: "EMP-00001", replayed: false });
  }
  return Response.json({ message: `Unexpected request: ${url.pathname}` }, { status: 500 });
}) as typeof fetch;

try {
  const created = await saveSupabaseReferenceItem(tenantId, actorId, "hris_job_title", null, {
    code: "STAF_ADMINISTRASI",
    name: "Staf Administrasi",
    description: "Mengelola arsip, surat, dan layanan administrasi pesantren.",
    status: "active",
    organizationUnitId: null,
    nisGradeCode: null,
  });
  assert.equal(created.id, referenceId);

  const snapshot = await listSupabaseHrisSnapshot(tenantId);
  assert.deepEqual(snapshot.jobTitleOptions.map((item) => ({ id: item.id, name: item.name })), [
    { id: referenceId, name: "Staf Administrasi" },
  ], "a newly saved active job title must be visible in the employee form snapshot");
  const referenceRead = calls.find((call) => call.url.pathname === "/rest/v1/tenant_reference_items" && call.url.searchParams.get("select")?.includes("domain"));
  assert.equal(referenceRead?.url.searchParams.get("tenant_id"), `eq.${tenantId}`);

  const savedEmployee = await upsertSupabaseHrisEmployee(tenantId, actorId, {
    id: employeeId,
    clientRequestId,
    employeeNumber: "",
    fullName: "Uji Pegawai",
    jobTitleReferenceId: referenceId,
    organizationUnitId,
    email: "",
    phone: "",
    hireDate: null,
    employmentStatus: "active",
  });
  assert.equal(savedEmployee.id, employeeId);
  assert.equal(rpcPayload?.p_job_title, "Staf Administrasi", "employee write must resolve the selected reference, not accept free text");
  assert.equal(rpcPayload?.p_tenant_id, tenantId);

  await assert.rejects(
    upsertSupabaseHrisEmployee(otherTenantId, actorId, {
      id: "d5200000-0000-4000-8000-000000000102",
      clientRequestId: "d5200000-0000-4000-8000-000000000202",
      fullName: "Pegawai tenant lain",
      jobTitleReferenceId: referenceId,
      organizationUnitId,
      employmentStatus: "active",
    }),
    (error: any) => error.status === 400 && /Jabatan yang dipilih sudah tidak tersedia/.test(error.message)
      && !/tenant|supabase|firestore|snapshot|paginasi/i.test(error.message),
  );
  assert.equal(rpcPayload?.p_tenant_id, tenantId, "cross-tenant reference rejection must occur before the employee write RPC");

  rpcErrorResponse = Response.json({ code: "23505", message: "duplicate key violates tenant-specific hris_employees constraint" }, { status: 409 });
  await assert.rejects(
    upsertSupabaseHrisEmployee(tenantId, actorId, {
      id: employeeId,
      clientRequestId,
      employeeNumber: "PEG-00001",
      fullName: "Uji Pegawai",
      jobTitleReferenceId: referenceId,
      organizationUnitId,
      employmentStatus: "active",
    }),
    (error: any) => error.status === 409 && /Data bertentangan dengan catatan yang sudah ada/.test(error.message)
      && !/tenant|supabase|postgres|constraint/i.test(error.message),
  );

  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const ui = fs.readFileSync(path.join(root, "src", "pages", "SupabaseHrisManager.tsx"), "utf8");
  const referenceUi = fs.readFileSync(path.join(root, "src", "components", "SupabaseReferenceCatalogManager.tsx"), "utf8");
  assert.match(ui, /const startNewEmployee = async \(\) => \{[\s\S]*?await refresh\(\);[\s\S]*?\/api\/hris\/linkable-accounts[\s\S]*?setEmployeeDraft\(createEmployeeDraft\(\)\);/,
    "opening the employee form must refresh the job-title catalog and linkable accounts first");
  assert.match(ui, /onClick=\{\(\) => void startNewEmployee\(\)\}/,
    "the add-employee control must use the fresh-snapshot handler");
  assert.match(referenceUi, /onClick=\{startCreate\}[\s\S]*?>Tambah<\/button>/,
    "the job-title Add control must be wired to the create-form handler");
  assert.match(referenceUi, /const startCreate = \(\) => \{[\s\S]*?setFormOpen\(true\);[\s\S]*?scrollIntoView/,
    "the Add handler must open and bring the reference form into view");
  assert.match(referenceUi, /\{formOpen && canManage && <form ref=\{formRef\} onSubmit=\{save\}/,
    "the opened reference form must submit through the save handler");
  assert.match(ui, /onSaved=\{async \(\) => \{[\s\S]*?await refresh\(\);/,
    "saving a job-title reference must refresh the HRIS snapshot immediately");
  assert.match(ui, /const snapshotRequestId = useRef\(0\)/,
    "HRIS snapshot requests must have a generation guard");
  assert.match(ui, /if \(requestId !== snapshotRequestId\.current\) return false;/,
    "a stale HRIS snapshot must not replace a newer tenant snapshot");
  assert.match(ui, /if \(!mounted \|\| requestId !== snapshotRequestId\.current\) return;/,
    "an initial HRIS request must be ignored after account changes or unmount");
  assert.match(ui, /if \(!refreshed\) return;/,
    "the employee form must stay closed when its snapshot request was superseded");
  assert.match(referenceUi, /const rowsRequestId = useRef\(0\)/,
    "reference catalog requests must have a generation guard");
  assert.match(referenceUi, /if \(requestId !== rowsRequestId\.current\) return;/,
    "a stale reference catalog request must not replace a newer tenant catalog");
  assert.match(referenceUi, /return \(\) => \{ rowsRequestId\.current \+= 1; \};/,
    "reference catalog requests must be invalidated when account or domain changes");
  assert.match(referenceUi, /setEditing\(null\);[\s\S]*?setFormOpen\(false\);[\s\S]*?setForm\(\{ code: "", name: "", description: "", status: "active", nisGradeCode: "" \}\);[\s\S]*?void refresh\(\);/,
    "the previous account's open reference form must be cleared when its tenant or identity changes");

  console.log("HRIS job-title flow passed: tenant-scoped catalog/snapshot, stale-request guards, fresh employee form, linked employee write, and cross-tenant rejection.");
} finally {
  globalThis.fetch = originalFetch;
  if (originalEnvironment.url === undefined) delete process.env.SUPABASE_URL; else process.env.SUPABASE_URL = originalEnvironment.url;
  if (originalEnvironment.secret === undefined) delete process.env.SUPABASE_SECRET_KEY; else process.env.SUPABASE_SECRET_KEY = originalEnvironment.secret;
  if (originalEnvironment.serviceRole === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY; else process.env.SUPABASE_SERVICE_ROLE_KEY = originalEnvironment.serviceRole;
}
