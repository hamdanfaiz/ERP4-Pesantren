import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { createClient } from "@supabase/supabase-js";
import { assertSyntheticUatTarget, getSupabaseTestEnvironment } from "./supabase-test-environment.mjs";
import { isolateSyntheticTenantFixture } from "./synthetic-tenant-fixture.mjs";

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const { url, anonKey, serviceKey, target } = getSupabaseTestEnvironment();
assertSyntheticUatTarget(target, url);
const options = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(url, serviceKey, options);
const tenantIds = [], userIds = [];
let server;
async function checked(promise) {
  const { data, error } = await promise;
  if (error) throw new Error("Synthetic fixture failed: " + String(error.code || error.name || "unknown"));
  return data;
}
async function actor(role) {
  const tenant = randomUUID(), email = "journal-" + randomUUID() + "@example.test", password = "Uat-" + randomUUID() + "-Aa1!";
  await checked(admin.from("tenants").insert({ id: tenant, slug: "journal-" + tenant, name: "UAT Jurnal", status: "active" }));
  tenantIds.push(tenant);
  const user = await checked(admin.auth.admin.createUser({ email, password, email_confirm: true }));
  const uid = user.user.id;
  userIds.push(uid);
  await checked(admin.from("profiles").insert({ tenant_id: tenant, user_id: uid, email, display_name: "UAT " + role,
    role, status: "active", module_permissions: {} }));
  const client = createClient(url, anonKey, options);
  const session = await checked(client.auth.signInWithPassword({ email, password }));
  return { tenant, uid, token: session.session.access_token };
}
async function mutate(owner, payload) {
  return checked(admin.rpc("accounting_mutate", { p_tenant: owner.tenant, p_actor: owner.uid, p_role: "admin",
    p_request: randomUUID(), p_payload: payload }));
}
try {
  const owner = await actor("admin"), foreign = await actor("admin"), teacher = await actor("ustadz");
  const entity = (await mutate(owner, { action: "create_entity", code: "UAT", name: "Badan Uji" })).id;
  const period = (await mutate(owner, { action: "create_period", entityId: entity, name: "Periode Uji",
    startsOn: "2026-01-01", endsOn: "2026-12-31" })).id;
  const cash = (await mutate(owner, { action: "create_account", entityId: entity, code: "110",
    name: "Kas Uji", kind: "asset", normalSide: "debit", postingAllowed: true })).id;
  const income = (await mutate(owner, { action: "create_account", entityId: entity, code: "410",
    name: "Pendapatan Uji", kind: "income", normalSide: "credit", postingAllowed: true })).id;
  // The mutation API serializes journal numbering per tenant.
  for (let start = 0; start < 101; start += 10) {
    await Promise.all(Array.from({ length: Math.min(10, 101 - start) }, (_, i) => mutate(owner, {
      action: "create_journal", entityId: entity, date: "2026-01-01", kind: "general",
      description: "Jurnal sintetis " + (start + i + 1),
      lines: [{ accountId: cash, debit: "1", credit: "0" }, { accountId: income, debit: "0", credit: "1" }],
    })));
  }
  const listener = createServer();
  await new Promise((resolve, reject) => listener.once("error", reject).listen(0, "127.0.0.1", resolve));
  const port = listener.address().port;
  await new Promise((resolve, reject) => listener.close(error => error ? reject(error) : resolve()));
  const origin = "http://127.0.0.1:" + port;
  server = spawn(process.execPath, ["node_modules/tsx/dist/cli.mjs", "server.ts"], {
    env: { ...process.env, HOST: "127.0.0.1", PORT: String(port), NODE_ENV: "development",
      SUPABASE_URL: url, SUPABASE_SECRET_KEY: serviceKey, SUPABASE_SERVICE_ROLE_KEY: "",
      SUPABASE_FINANCE_RUNTIME_ENABLED: "true", SUPABASE_FINANCE_BUDGET_RUNTIME_ENABLED: "true",
      SUPABASE_ACCOUNTING_RUNTIME_ENABLED: "true" }, stdio: "ignore",
  });
  let ready = false;
  for (let i = 0; i < 240 && server.exitCode === null; i++) {
    try { const r = await fetch(origin + "/api/erp/accounting/journals"); ready = r.status === 401; await r.body?.cancel(); }
    catch {}
    if (ready) break;
    await sleep(250);
  }
  assert.ok(ready, "Local accounting server started");
  async function read(who, query, status = 200) {
    const response = await fetch(origin + "/api/erp/accounting/journals?" + new URLSearchParams(query), {
      headers: { Authorization: "Bearer " + who.token }, redirect: "error",
    });
    const body = await response.json();
    assert.equal(response.status, status, "Journal page HTTP status");
    return body;
  }
  const first = await read(owner, { entity, period });
  const second = await read(owner, { entity, period, offset: "100" });
  assert.equal(first.rows.length, 100); assert.equal(first.hasMore, true);
  assert.equal(second.rows.length, 1); assert.equal(second.hasMore, false);
  assert.equal(new Set([...first.rows, ...second.rows].map(row => row.id)).size, 101);
  assert.equal(typeof first.rows[0].number, "string");
  const exact = await read(owner, { entity, search: "1", status: "draft" });
  assert.equal(exact.rows.length, 1); assert.equal(exact.rows[0].number, "1");
  assert.equal((await read(owner, { entity, status: "posted" })).rows.length, 0);
  await read(foreign, { entity, period }, 404);
  await read(teacher, { entity }, 403);
  await read(owner, { entity, offset: "-1" }, 400);
  console.log("Accounting journal HTTP pagination and tenant isolation passed.");
} finally {
  if (server && server.exitCode === null) {
    server.kill();
    await Promise.race([new Promise(resolve => server.once("exit", resolve)), sleep(3000)]);
    if (server.exitCode === null) server.kill("SIGKILL");
  }
  if (tenantIds.length || userIds.length) await isolateSyntheticTenantFixture(admin, { tenantIds, userIds });
}
