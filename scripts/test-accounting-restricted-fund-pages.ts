import assert from "node:assert/strict";
import { accountingRestrictedFundReport, AccountingError } from "../src/server/supabaseAccounting";
const id = (n: number) => "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
const actor = { tenantId: id(1), uid: id(2), role: "Admin" };
process.env.SUPABASE_URL = "http://127.0.0.1:1";
process.env.SUPABASE_SECRET_KEY = "sb_secret_synthetic_test";
const originalFetch = globalThis.fetch;
const calls: Record<string, unknown>[] = [];
globalThis.fetch = async (input, init) => {
  assert.equal(new URL(String(input)).pathname, "/rest/v1/rpc/accounting_restricted_fund_report_page");
  calls.push(JSON.parse(String(init?.body)));
  return Response.json({ rows: [], nextOffset: null });
};
try {
  await accountingRestrictedFundReport(actor, id(3), "2027-12-31", undefined);
  await accountingRestrictedFundReport(actor, id(3), "2027-12-31", "200");
  assert.deepEqual(calls[0], { t: id(1), a: id(2), r: "admin", e: id(3), cutoff: "2027-12-31", skip: 0 });
  assert.deepEqual(calls[1], { ...calls[0], skip: 200 });
  for (const offset of ["-1", "1.5", "2147483447", [], "abc"]) {
    await assert.rejects(() => accountingRestrictedFundReport(actor, id(3), "2027-12-31", offset),
      (e: unknown) => e instanceof AccountingError && e.status === 400);
  }
  await assert.rejects(() => accountingRestrictedFundReport({ ...actor, role: "Santri" }, id(3), "2027-12-31", undefined),
    (e: unknown) => e instanceof AccountingError && e.status === 403);
  assert.equal(calls.length, 2);
  console.log("Restricted fund report pagination and access checks passed.");
} finally { globalThis.fetch = originalFetch; }
