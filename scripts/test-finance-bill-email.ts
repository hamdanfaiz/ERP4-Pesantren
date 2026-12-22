import assert from "node:assert/strict";
import { summarizeBillReminderStatuses } from "../src/lib/billReminderStatus";
import { billEmailConfig, billEmailHistory, deliverBillEmail, dispatchBillEmails, scheduleBillEmailSeries, cancelBillEmailSeries } from "../src/server/financeBillEmail";

const original = { ...process.env };
const tenant = "00000000-0000-4000-8000-000000000001";
const id = "00000000-0000-4000-8000-000000000002";
const lease = "00000000-0000-4000-8000-000000000003";
try {
  assert.deepEqual(summarizeBillReminderStatuses([]), {
    counts: { queued: 0, leased: 0, sent: 0, cancelled: 0, failed: 0, review: 0 }, unknown: 0,
  });
  assert.deepEqual(summarizeBillReminderStatuses([
    { status: "queued" }, { status: "sent" }, { status: "sent" }, { status: "review" }, { status: "unexpected" },
  ]), { counts: { queued: 1, leased: 0, sent: 2, cancelled: 0, failed: 0, review: 1 }, unknown: 1 });
  const at = "2026-12-20T00:00:00.123456+00:00";
  let historyCalls = 0;
  const historyRpc = async (path: string, init?: RequestInit) => {
    historyCalls++;
    assert.equal(path, "/rest/v1/rpc/finance_bill_email_history");
    assert.deepEqual(JSON.parse(String(init?.body)), { t: tenant, a: id, r: "admin", before_at: at, before_id: lease, filter_status: "failed" });
    return { jobs: [], next: null, counts: { failed: 2 } };
  };
  assert.deepEqual(await billEmailHistory(tenant, id, "admin", { at, id: lease, status: "failed" }, historyRpc),
    { jobs: [], next: null, counts: { failed: 2 } });
  for (const query of [{ at }, { id: lease }, { at: "invalid", id: lease }, { at, id: "invalid" }, { status: "unknown" }, { status: ["failed"] }])
    await assert.rejects(billEmailHistory(tenant, id, "admin", query, historyRpc));
  assert.equal(historyCalls, 1);
  delete process.env.BILL_EMAIL_ENABLED;
  assert.equal(billEmailConfig(), null);
  let calls = 0;
  await dispatchBillEmails(async () => { calls++; return null; });
  assert.equal(calls, 0);
  Object.assign(process.env, { BILL_EMAIL_ENABLED: "true", RESEND_API_KEY: "synthetic-key",
    BILL_EMAIL_FROM: "Uji <uji@example.invalid>", BILL_EMAIL_TENANTS: tenant + ",invalid" });
  assert.equal(billEmailConfig(), null);
  process.env.BILL_EMAIL_TENANTS = tenant + "," + tenant;
  const config = billEmailConfig()!;
  assert.deepEqual(config.tenants, [tenant]);
  await assert.rejects(scheduleBillEmailSeries(tenant, id, "admin", [id, id], "2026-12-20T00:00:00Z", 7, 2));
  await assert.rejects(scheduleBillEmailSeries(tenant, id, "admin", [id], "invalid", 7, 2));
  await assert.rejects(scheduleBillEmailSeries(tenant, id, "admin", [id], "2026-12-20T00:00:00Z", 7, 5));
  await assert.rejects(scheduleBillEmailSeries("other", id, "admin", [id], "2026-12-20T00:00:00Z", 7, 2));
  await assert.rejects(cancelBillEmailSeries(tenant, id, "admin", "invalid"));
  const job = { id, email: "wali@example.invalid" };
  let last: RequestInit | undefined;
  const fetchResult = (status: number, body: object) => (async (_url: any, init: any) => {
    last = init; return new Response(JSON.stringify(body), { status });
  }) as typeof fetch;
  assert.deepEqual(await deliverBillEmail(config, job, fetchResult(200, { id: "provider-test" })),
    { outcome: "sent", provider: "provider-test" });
  assert.equal(new Headers(last!.headers).get("Idempotency-Key"), "erp4-bill-reminder/" + id);
  assert.deepEqual(JSON.parse(String(last!.body)).to, [job.email]);
  assert.equal(JSON.parse(String(last!.body)).text.includes(job.email), false);
  for (const [status, outcome] of [[429, "retry"], [500, "retry"], [409, "review"], [400, "failed"]] as const)
    assert.equal((await deliverBillEmail(config, job, fetchResult(status, {}))).outcome, outcome);
  assert.equal((await deliverBillEmail(config, job, (async () => { throw new Error("offline"); }) as typeof fetch)).outcome, "retry");
  assert.equal((await deliverBillEmail(config, { id, email: "invalid" }, fetchResult(200, {}))).outcome, "review");
  const events: string[] = [];
  await dispatchBillEmails(async (path, init) => {
    events.push(path);
    const body = JSON.parse(String(init?.body));
    if (path.endsWith("claim_finance_bill_email")) {
      assert.deepEqual(body.tenants, [tenant]);
      return events.length === 1 ? { ...job, lease } : null;
    }
    assert.deepEqual(body, { j: id, l: lease, outcome: "sent", provider: "provider-test" });
    return true;
  }, fetchResult(200, { id: "provider-test" }));
  assert.equal(events.length, 3);
  console.log("Pengingat email lulus dengan penyedia sintetis.");
} finally {
  for (const key of Object.keys(process.env)) if (!(key in original)) delete process.env[key];
  Object.assign(process.env, original);
}
