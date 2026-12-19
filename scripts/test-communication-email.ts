import assert from "node:assert/strict";
import { communicationEmailConfig, deliverCommunicationEmail, dispatchCommunicationEmails } from "../src/server/communicationEmail";

const original = { ...process.env };
const tenant = "00000000-0000-4000-8000-000000000001";
const id = "00000000-0000-4000-8000-000000000002";
const lease = "00000000-0000-4000-8000-000000000003";
const publisher = "00000000-0000-4000-8000-000000000004";
try {
  delete process.env.COMMUNICATION_EMAIL_ENABLED;
  assert.equal(communicationEmailConfig(), null);
  let calls = 0;
  await dispatchCommunicationEmails(async () => { calls++; return null; });
  assert.equal(calls, 0);
  Object.assign(process.env, { COMMUNICATION_EMAIL_ENABLED: "true", RESEND_API_KEY: "synthetic-key",
    COMMUNICATION_EMAIL_FROM: "Uji <uji@example.invalid>", COMMUNICATION_EMAIL_TENANTS: tenant + ",invalid" });
  assert.equal(communicationEmailConfig(), null);
  process.env.COMMUNICATION_EMAIL_TENANTS = tenant;
  const config = communicationEmailConfig()!;
  const job = { id, email: "teacher@example.invalid" };
  let request: RequestInit | undefined;
  const mock = (status: number, body: object) => (async (_url: any, init: any) => {
    request = init; return new Response(JSON.stringify(body), { status });
  }) as typeof fetch;
  assert.deepEqual(await deliverCommunicationEmail(config, job, mock(200, { id: "test-provider" })),
    { outcome: "sent", provider: "test-provider" });
  assert.equal(new Headers(request!.headers).get("Idempotency-Key"), "erp4-announcement/" + id);
  assert.deepEqual(JSON.parse(String(request!.body)).to, [job.email]);
  for (const [status, outcome] of [[429, "retry"], [500, "retry"], [409, "review"], [400, "failed"]] as const)
    assert.equal((await deliverCommunicationEmail(config, job, mock(status, {}))).outcome, outcome);
  assert.equal((await deliverCommunicationEmail(config, { id, email: "invalid" }, mock(200, {}))).outcome, "review");
  for (const allowed of [true, false]) {
    const events: any[] = [];
    let sends = 0;
    await dispatchCommunicationEmails(async (path, init) => {
      const body = JSON.parse(String(init?.body)); events.push({ path, body });
      if (path.endsWith("claim_communication_email")) return events.length === 1 ? { ...job, lease, tenant, publisher } : null;
      return true;
    }, (async (...args: any[]) => { sends++; return (mock(200, { id: "test-provider" }) as any)(...args); }) as typeof fetch,
    (async () => ({ uid: publisher, tenantId: tenant, status: allowed ? "active" : "disabled", role: "Admin", modulePermissions: {} })) as any);
    assert.equal(sends, allowed ? 1 : 0);
    assert.equal(events[1].body.outcome, allowed ? "sent" : "cancelled");
    assert.deepEqual(events[0].body.tenants, [tenant]);
  }
  console.log("Pemberitahuan pengumuman lulus dengan penyedia sintetis.");
} finally {
  for (const key of Object.keys(process.env)) if (!(key in original)) delete process.env[key];
  Object.assign(process.env, original);
}
