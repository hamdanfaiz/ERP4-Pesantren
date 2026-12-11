import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  assertSupabaseHrisAttendanceScope,
  linkSupabaseHrisEmployeeAccount,
  listSupabaseHrisLinkableAccounts,
  listSupabaseHrisSnapshot,
} from "../src/server/supabaseHris";

const tenantId = "d5300000-0000-4000-8000-000000000001";
const otherTenantId = "d5300000-0000-4000-8000-000000000002";
const actorId = "d5300000-0000-4000-8000-000000000011";
const otherActorId = "d5300000-0000-4000-8000-000000000012";
const suspendedUserId = "d5300000-0000-4000-8000-000000000013";
const unlinkedUserId = "d5300000-0000-4000-8000-000000000014";
const employeeId = "d5300000-0000-4000-8000-000000000101";
const otherEmployeeId = "d5300000-0000-4000-8000-000000000102";
const organizationUnitId = "d5300000-0000-4000-8000-000000000201";
const otherOrganizationUnitId = "d5300000-0000-4000-8000-000000000202";
const requestId = "d5300000-0000-4000-8000-000000000301";
const originalEnvironment = {
  url: process.env.SUPABASE_URL,
  secret: process.env.SUPABASE_SECRET_KEY,
  serviceRole: process.env.SUPABASE_SERVICE_ROLE_KEY,
};
const originalFetch = globalThis.fetch;
const calls: Array<{ url: URL; init: RequestInit }> = [];
let accountRpcPayload: Record<string, unknown> | null = null;
let employeeCurrentLink = actorId;

const employees = [
  { id: employeeId, employee_number: "PEG-00001", full_name: "Pegawai Satu", job_title: "Guru", job_title_reference_id: null, department: "Pendidikan", organization_unit_id: organizationUnitId, email: "satu@example.invalid", phone: "08123456789", hire_date: null, employment_status: "active", linked_user_id: actorId, created_at: "2026-01-01T00:00:00Z", updated_at: "2026-01-01T00:00:00Z" },
  { id: otherEmployeeId, employee_number: "PEG-00002", full_name: "Pegawai Dua", job_title: "Kasir", job_title_reference_id: null, department: "Koperasi", organization_unit_id: otherOrganizationUnitId, email: "dua@example.invalid", phone: "08123456780", hire_date: null, employment_status: "active", linked_user_id: otherActorId, created_at: "2026-01-01T00:00:00Z", updated_at: "2026-01-01T00:00:00Z" },
];
const attendance = [
  { id: "d5300000-0000-4000-8000-000000000401", employee_id: employeeId, work_date: "2026-12-11", attendance_status: "present", check_in_at: "2026-12-11T07:00:00Z", check_out_at: null, recorded_by_user_id: actorId },
  { id: "d5300000-0000-4000-8000-000000000402", employee_id: otherEmployeeId, work_date: "2026-12-11", attendance_status: "present", check_in_at: "2026-12-11T07:05:00Z", check_out_at: null, recorded_by_user_id: otherActorId },
];
const units = [
  { id: organizationUnitId, code: "PEND", name: "Pendidikan", unit_type: "department", status: "active" },
  { id: otherOrganizationUnitId, code: "KOP", name: "Koperasi", unit_type: "department", status: "active" },
];
const activeProfiles = [
  { user_id: actorId, display_name: "Pegawai Satu", role: "pegawai", status: "active" },
  { user_id: otherActorId, display_name: "Pegawai Dua", role: "pegawai", status: "active" },
  { user_id: unlinkedUserId, display_name: "Pegawai Belum Tertaut", role: "pegawai", status: "active" },
];

process.env.SUPABASE_URL = "https://vqe-hris-account-scope-test.example.invalid";
process.env.SUPABASE_SECRET_KEY = "sb_secret_test_only_not_a_real_key";
delete process.env.SUPABASE_SERVICE_ROLE_KEY;

globalThis.fetch = (async (input: URL | RequestInfo, init: RequestInit = {}) => {
  const url = new URL(String(input));
  calls.push({ url, init });

  if (url.pathname === "/rest/v1/tenants") {
    const requestedTenant = url.searchParams.get("id")?.replace(/^eq\./, "") || tenantId;
    return Response.json([{ id: requestedTenant, status: "active" }]);
  }
  if (url.pathname === "/rest/v1/hris_employees") {
    const requestedTenant = url.searchParams.get("tenant_id");
    if (requestedTenant && requestedTenant !== `eq.${tenantId}`) return Response.json([]);
    const selected = url.searchParams.get("select") || "";
    const employeeFilter = url.searchParams.get("id")?.replace(/^eq\./, "");
    const linkedUserFilter = url.searchParams.get("linked_user_id");
    if (selected === "id,linked_user_id" && employeeFilter) {
      return Response.json(employeeFilter === employeeId
        ? [{ id: employeeId, linked_user_id: employeeCurrentLink }]
        : employeeFilter === otherEmployeeId ? [{ id: otherEmployeeId, linked_user_id: otherActorId }] : []);
    }
    if (selected === "id,linked_user_id" && linkedUserFilter === "not.is.null") {
      return Response.json([
        { id: employeeId, linked_user_id: employeeCurrentLink },
        { id: otherEmployeeId, linked_user_id: otherActorId },
      ]);
    }
    if (selected.includes("full_name")) {
      const rows = linkedUserFilter?.startsWith("eq.")
        ? employees.filter((row) => row.linked_user_id === linkedUserFilter.slice(3))
        : employees;
      return Response.json(rows);
    }
    const attendanceOwner = linkedUserFilter?.startsWith("eq.") ? linkedUserFilter.slice(3) : "";
    const scoped = employees.find((row) => row.id === employeeFilter && row.linked_user_id === attendanceOwner);
    return Response.json(scoped ? [{ id: scoped.id }] : []);
  }
  if (url.pathname === "/rest/v1/hris_attendance") {
    const employeeFilter = url.searchParams.get("employee_id");
    const allowedIds = employeeFilter?.startsWith("in.(")
      ? employeeFilter.slice(4, -1).split(",")
      : null;
    return Response.json(attendance.filter((row) => !allowedIds || allowedIds.includes(row.employee_id)));
  }
  if (url.pathname === "/rest/v1/organization_units") {
    const idFilter = url.searchParams.get("id");
    const allowedIds = idFilter?.startsWith("in.(") ? idFilter.slice(4, -1).split(",") : null;
    return Response.json(units.filter((row) => !allowedIds || allowedIds.includes(row.id)));
  }
  if (url.pathname === "/rest/v1/hris_leave_requests" || url.pathname === "/rest/v1/tenant_reference_items") {
    return Response.json([]);
  }
  if (url.pathname === "/rest/v1/profiles") {
    const userFilter = url.searchParams.get("user_id")?.replace(/^eq\./, "");
    if (userFilter === suspendedUserId) {
      return Response.json([{ user_id: suspendedUserId, display_name: "Akun Pegawai Ditangguhkan", role: "pegawai", status: "suspended" }]);
    }
    return Response.json(activeProfiles);
  }
  if (url.pathname === "/rest/v1/rpc/link_hris_employee_account") {
    accountRpcPayload = JSON.parse(String(init.body));
    return Response.json({ employeeId, linkedUserId: actorId, action: "linked", replayed: false });
  }
  return Response.json({ message: `Unexpected request: ${url.pathname}` }, { status: 500 });
}) as typeof fetch;

try {
  const adminSnapshot = await listSupabaseHrisSnapshot(tenantId);
  assert.deepEqual(adminSnapshot.employees.map((row) => row.id), [employeeId, otherEmployeeId], "an unscoped Admin snapshot keeps the tenant directory");

  const callsBeforeSelfService = calls.length;
  const pegawaiSnapshot = await listSupabaseHrisSnapshot(tenantId, { linkedUserId: actorId });
  const selfServiceCalls = calls.slice(callsBeforeSelfService);
  assert.deepEqual(pegawaiSnapshot.employees.map((row) => row.id), [employeeId], "a Pegawai snapshot loads only the employee linked to that account");
  assert.deepEqual(pegawaiSnapshot.attendance.map((row) => row.employeeId), [employeeId], "attendance queries are filtered to the linked employee");
  assert.deepEqual(pegawaiSnapshot.organizationUnits.map((row) => row.id), [organizationUnitId], "only the linked employee's organization unit is loaded");
  assert.deepEqual(pegawaiSnapshot.leaveRequests, [], "self-service snapshots do not load tenant leave records");
  assert.deepEqual(pegawaiSnapshot.jobTitleOptions, [], "self-service snapshots do not load tenant reference catalogs");
  const employeeRequest = selfServiceCalls.find((call) => call.url.pathname === "/rest/v1/hris_employees" && call.url.searchParams.get("select")?.includes("full_name") && call.url.searchParams.has("linked_user_id"));
  assert.equal(employeeRequest?.url.searchParams.get("linked_user_id"), `eq.${actorId}`);
  const attendanceRequest = selfServiceCalls.find((call) => call.url.pathname === "/rest/v1/hris_attendance" && call.url.searchParams.has("employee_id"));
  assert.equal(attendanceRequest?.url.searchParams.get("employee_id"), `in.(${employeeId})`);
  assert.equal(selfServiceCalls.some((call) => call.url.pathname === "/rest/v1/hris_leave_requests"), false,
    "a self-service snapshot must not issue a tenant-wide leave query");

  const unlinkedSnapshot = await listSupabaseHrisSnapshot(tenantId, { linkedUserId: unlinkedUserId });
  assert.deepEqual(unlinkedSnapshot.employees, [], "an unlinked Pegawai account fails closed to an empty directory");
  assert.deepEqual(unlinkedSnapshot.attendance, [], "an unlinked Pegawai account fails closed to no attendance");

  const ownAttendanceScope = await assertSupabaseHrisAttendanceScope(tenantId, actorId, employeeId);
  assert.equal(ownAttendanceScope, employeeId);
  await assert.rejects(
    assertSupabaseHrisAttendanceScope(tenantId, actorId, otherEmployeeId),
    (error: any) => error.status === 403,
    "a Pegawai cannot record attendance for another employee",
  );
  await assert.rejects(
    assertSupabaseHrisAttendanceScope(otherTenantId, actorId, employeeId),
    (error: any) => error.status === 403,
    "a Pegawai cannot use an employee link from another tenant",
  );

  employeeCurrentLink = suspendedUserId;
  const currentAccountOptions = await listSupabaseHrisLinkableAccounts(tenantId, employeeId);
  assert.ok(currentAccountOptions.some((account) => account.userId === suspendedUserId && !account.selectable),
    "editing a legacy link keeps its suspended account visible without allowing a new assignment");
  assert.ok(currentAccountOptions.some((account) => account.userId === unlinkedUserId && account.selectable),
    "an unassigned active Pegawai account can be selected");
  assert.equal(currentAccountOptions.some((account) => account.userId === otherActorId), false,
    "an account linked to another employee cannot be assigned a second time");
  assert.equal(Object.keys(currentAccountOptions[0]).includes("email"), false, "account choices do not expose email addresses");

  const newEmployeeOptions = await listSupabaseHrisLinkableAccounts(tenantId);
  assert.equal(newEmployeeOptions.some((account) => account.userId === otherActorId), false,
    "new employee forms do not offer an account already linked elsewhere");
  await assert.rejects(
    listSupabaseHrisLinkableAccounts(tenantId, "not-a-uuid"),
    (error: any) => error.status === 400,
    "account lookup rejects malformed employee identifiers",
  );

  await linkSupabaseHrisEmployeeAccount(tenantId, actorId, employeeId, unlinkedUserId, requestId);
  assert.deepEqual(accountRpcPayload, {
    p_tenant_id: tenantId, p_actor_user_id: actorId, p_employee_id: employeeId,
    p_linked_user_id: unlinkedUserId, p_client_request_id: requestId,
  }, "the account link reaches the protected tenant-scoped RPC with validated identifiers");
  await assert.rejects(
    linkSupabaseHrisEmployeeAccount(tenantId, actorId, employeeId, unlinkedUserId, "bad-request-id"),
    (error: any) => error.status === 400,
    "account-link writes reject malformed idempotency identifiers before an RPC call",
  );

  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const server = fs.readFileSync(path.join(root, "server.ts"), "utf8");
  const employeeRouteStart = server.indexOf('app.post("/api/hris/employees"');
  assert.notEqual(employeeRouteStart, -1, "the employee upsert route is registered");
  const nextEmployeeRoute = server.indexOf("\n  app.", employeeRouteStart + 1);
  const employeeRouteBody = server.slice(employeeRouteStart, nextEmployeeRoute < 0 ? undefined : nextEmployeeRoute);
  for (const permission of ["hris.action.manage-employees", "hris.tab.employees", "hris.field.employee-directory"]) {
    assert.ok(employeeRouteBody.includes(permission), `the employee upsert route checks ${permission}`);
  }
  assert.ok(!employeeRouteBody.includes("hris.field.employee-account-link"),
    "employee directory edits do not require the separate account-link field permission");

  const linkRouteStart = server.indexOf('app.post("/api/hris/employees/:employeeId/link-account"');
  assert.notEqual(linkRouteStart, -1, "the account link route is registered");
  const nextRoute = server.indexOf("\n  app.", linkRouteStart + 1);
  const routeBody = server.slice(linkRouteStart, nextRoute < 0 ? undefined : nextRoute);
  for (const permission of ["hris.action.manage-employees", "hris.tab.employees", "hris.field.employee-directory", "hris.field.employee-account-link"]) {
    assert.ok(routeBody.includes(permission), `the account link route checks ${permission}`);
  }
  const ui = fs.readFileSync(path.join(root, "src", "pages", "SupabaseHrisManager.tsx"), "utf8");
  assert.match(ui, /Akun pengguna Pegawai \(opsional\)/, "Admin has an explicit optional linked-account selector");
  assert.match(ui, /canLinkEmployeeAccounts && <label/, "the account link selector is independently field-permission gated");
  assert.match(ui, /Akun ini belum ditautkan ke data pegawai/, "an unlinked Pegawai sees a safe help message, not tenant-wide data");
  assert.match(ui, /employeeSaved: true/, "the form retains completed employee writes if the separate account-link step needs retry");
  assert.match(ui, /accountLinkRequestId/, "the account-link request retains an idempotency key across retries");

  console.log("HRIS employee account-scope checks passed: tenant filters, self-only attendance, unlinked fail-closed, safe account choices, and idempotent account-link API wiring.");
} finally {
  globalThis.fetch = originalFetch;
  if (originalEnvironment.url === undefined) delete process.env.SUPABASE_URL; else process.env.SUPABASE_URL = originalEnvironment.url;
  if (originalEnvironment.secret === undefined) delete process.env.SUPABASE_SECRET_KEY; else process.env.SUPABASE_SECRET_KEY = originalEnvironment.secret;
  if (originalEnvironment.serviceRole === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY; else process.env.SUPABASE_SERVICE_ROLE_KEY = originalEnvironment.serviceRole;
}
