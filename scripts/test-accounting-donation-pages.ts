import assert from "node:assert/strict";
import { accountingDonations, AccountingError } from "../src/server/supabaseAccounting";

const id = (n: number) => "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
const actor = { tenantId: id(1), uid: id(2), role: "Admin" };
process.env.SUPABASE_URL = "http://127.0.0.1:1";
process.env.SUPABASE_SECRET_KEY = "sb_secret_synthetic_test";
const originalFetch = globalThis.fetch;
const calls: Record<string, unknown>[] = [];
globalThis.fetch = async (input, init) => {
  assert.equal(new URL(String(input)).pathname, "/rest/v1/rpc/accounting_donation_page");
  assert.equal(init?.method, "POST");
  calls.push(JSON.parse(String(init?.body)));
  return Response.json({ receipts: [], nextCursor: null });
};
try {
  await accountingDonations(actor, id(3));
  const at = "2027-02-01T05:00:00.123456+00:00";
  await accountingDonations(actor, id(3), at, id(4));
  assert.deepEqual(calls[0], { t: id(1), a: id(2), r: "admin", e: id(3), at_time: null, receipt_id: null });
  assert.deepEqual(calls[1], { t: id(1), a: id(2), r: "admin", e: id(3), at_time: at, receipt_id: id(4) });
  for (const [time, key] of [[at, null], [null, id(4)], ["invalid", id(4)], [at, "invalid"]]) {
    await assert.rejects(() => accountingDonations(actor, id(3), time, key),
      (e: unknown) => e instanceof AccountingError && e.status === 400);
  }
  await assert.rejects(() => accountingDonations({ ...actor, role: "Santri" }, id(3)),
    (e: unknown) => e instanceof AccountingError && e.status === 403);
  assert.equal(calls.length, 2);
  console.log("Accounting donation page cursor and access checks passed.");
} finally { globalThis.fetch = originalFetch; }
