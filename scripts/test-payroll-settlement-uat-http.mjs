import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createServer } from "node:net";
import { createClient } from "@supabase/supabase-js";
import { assertSyntheticUatTarget, getSupabaseTestEnvironment } from "./supabase-test-environment.mjs";
import { isolateSyntheticTenantFixture } from "./synthetic-tenant-fixture.mjs";

const { url, anonKey, serviceKey, target } = getSupabaseTestEnvironment({ allowStagingWrites: true });
assertSyntheticUatTarget(target, url);
const options = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(url, serviceKey, options);
const tenantIds = [], userIds = [];
let server;
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
async function checked(promise) {
  const { data, error } = await promise;
  if (error) throw new Error("Fixture gagal: " + String(error.code || error.name || "unknown"));
  return data;
}
async function tenant() {
  const id = randomUUID();
  await checked(admin.from("tenants").insert({ id, slug: "pay-uat-" + id.slice(0, 12), name: "UAT Penggajian Sintetis", status: "active" }));
  tenantIds.push(id); return id;
}
async function account(t) {
  const email = "pay-" + randomUUID() + "@example.test", password = "Uat-" + randomUUID() + "-Aa1!";
  const created = await checked(admin.auth.admin.createUser({ email, password, email_confirm: true }));
  const uid = created.user.id; userIds.push(uid);
  await checked(admin.from("profiles").insert({ user_id: uid, tenant_id: t, email, display_name: "Admin UAT", role: "admin", status: "active", module_permissions: {} }));
  const session = await checked(createClient(url, anonKey, options).auth.signInWithPassword({ email, password }));
  return { uid, token: session.session.access_token };
}
async function port() {
  const s = createServer();
  await new Promise((resolve, reject) => s.once("error", reject).listen(0, "127.0.0.1", resolve));
  const value = s.address().port;
  await new Promise(resolve => s.close(resolve)); return value;
}
try {
  const t = await tenant(), maker = await account(t), reviewer = await account(t), other = await account(await tenant());
  const u = (await checked(admin.from("organization_units").insert({ tenant_id: t, code: "PAY", name: "Unit UAT", unit_type: "pesantren",
    status: "active", created_by_user_id: maker.uid, updated_by_user_id: maker.uid }).select("id").single())).id;
  await checked(admin.from("tenant_reference_items").insert({ tenant_id: t, domain: "hris_job_title", code: "PAY", name: "Petugas Uji",
    description: "Jabatan pengujian payroll", status: "active", created_by_user_id: maker.uid, updated_by_user_id: maker.uid }));
  const emp = (await checked(admin.from("hris_employees").insert({ tenant_id: t, employee_number: "PAY-01", full_name: "Pegawai Uji",
    job_title: "Petugas Uji", department: "Unit UAT", organization_unit_id: u, created_by_user_id: maker.uid,
    updated_by_user_id: maker.uid }).select("id").single())).id;
  const accounting = (a, p) => checked(admin.rpc("accounting_mutate", { p_tenant: t, p_actor: a, p_role: "admin", p_request: randomUUID(), p_payload: p }));
  const payroll = (a, p) => checked(admin.rpc("payroll_mutate", { t, a, r: "admin", req: randomUUID(), p }));
  const entity = (await accounting(maker.uid, { action: "create_entity", code: "PAY", name: "Badan UAT" })).id;
  await accounting(maker.uid, { action: "link_unit", entityId: entity, unitId: u });
  await accounting(maker.uid, { action: "create_period", entityId: entity, name: "2027", startsOn: "2027-01-01", endsOn: "2027-12-31" });
  async function makeAccount(code, kind) {
    return (await accounting(maker.uid, { action: "create_account", entityId: entity, code, name: "Akun " + code,
      kind, normalSide: kind === "liability" ? "credit" : "debit", postingAllowed: true })).id;
  }
  const expense = await makeAccount("501", "expense"), net = await makeAccount("201", "liability"),
    tax = await makeAccount("202", "liability"), deduction = await makeAccount("203", "liability"), cash = await makeAccount("101", "asset");
  const run = (await payroll(maker.uid, { action: "submit", entityId: entity, unitId: u, month: "2027-01-01",
    expenseAccountId: expense, payableAccountId: net, taxAccountId: tax, deductionAccountId: deduction,
    items: [{ employeeId: emp, basic: "1000", allowance: "100", bonus: "50", tax: "100", deduction: "50" }] })).id;
  await payroll(reviewer.uid, { action: "approve", entityId: entity, id: run });
  const source = (await checked(admin.rpc("payroll_snapshot", { t, a: maker.uid, r: "admin", e: entity, u }))).runs.find(x => x.id === run).journal_id;
  const p = await port(), origin = "http://127.0.0.1:" + p;
  server = spawn(process.execPath, ["--import", "tsx", "server.ts"], { windowsHide: true, stdio: "ignore",
    env: { ...process.env, HOST: "127.0.0.1", PORT: String(p), NODE_ENV: "development", SUPABASE_URL: url,
      SUPABASE_SECRET_KEY: serviceKey, SUPABASE_SERVICE_ROLE_KEY: "", SUPABASE_ACCOUNTING_RUNTIME_ENABLED: "true",
      SUPABASE_FINANCE_RUNTIME_ENABLED: "true", SUPABASE_FINANCE_BUDGET_RUNTIME_ENABLED: "true" } });
  let ready = false;
  for (let i = 0; i < 240 && server.exitCode === null; i++) {
    try { const r = await fetch(origin + "/api/erp/accounting/payroll-settlements"); ready = r.status === 401; await r.body?.cancel(); }
    catch { /* Wait for startup. */ }
    if (ready) break; await delay(250);
  }
  assert.ok(ready, "Server uji belum siap.");
  async function call(path, actor, body, expected = 200) {
    const response = await fetch(origin + "/api/erp/accounting/" + path, { method: body ? "POST" : "GET",
      headers: { Authorization: "Bearer " + actor.token, ...(body ? { "Content-Type": "application/json" } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}) });
    const data = await response.json();
    assert.equal(response.status, expected, path + " " + String(data.error || "").slice(0, 100));
    return data;
  }
  const mutate = (path, actor, payload, requestId = randomUUID(), status = 200) =>
    call(path, actor, { requestId, payload: { ...payload, entityId: entity } }, status);
  const snap = actor => call("payroll-settlements?" + new URLSearchParams({ entity, run }), actor, undefined, actor === other ? 404 : 200);
  assert.equal((await snap(maker)).sourcePosted, false);
  const payload = { action: "settle", runId: run, component: "net", cashAccountId: cash, amount: "600", date: "2027-02-01" };
  await mutate("payroll-mutations", maker, payload, randomUUID(), 409);
  await mutate("mutations", maker, { action: "post_journal", id: source });
  await snap(other);
  const req = randomUUID(), first = await mutate("payroll-mutations", maker, payload, req);
  assert.equal((await mutate("payroll-mutations", maker, payload, req)).alreadyApplied, true);
  const second = await mutate("payroll-mutations", maker, payload);
  await mutate("mutations", reviewer, { action: "post_journal", id: first.id });
  await mutate("mutations", reviewer, { action: "post_journal", id: second.id }, randomUUID(), 409);
  await mutate("payroll-mutations", maker, { action: "cancel", runId: run, journalId: second.id });
  const reverse = await mutate("payroll-mutations", maker, { action: "reverse", runId: run, journalId: first.id, date: "2027-02-02" });
  await mutate("mutations", reviewer, { action: "post_journal", id: reverse.id });
  assert.equal((await snap(maker)).components.find(c => c.component === "net").settled, "0");
  console.log("UAT sintetis pelunasan penggajian, akses tenant, idempotensi, batas dan pembalikan lulus.");
} finally {
  server?.kill();
  await isolateSyntheticTenantFixture(admin, { tenantIds, userIds });
}
