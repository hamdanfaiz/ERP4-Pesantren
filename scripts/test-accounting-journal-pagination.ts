import assert from "node:assert/strict";
import { accountingJournalPage, AccountingError } from "../src/server/supabaseAccounting";

const id = (n: number) => "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
const actor = { tenantId: id(1), uid: id(2), role: "Admin" };
process.env.SUPABASE_URL = "http://127.0.0.1:1";
process.env.SUPABASE_SECRET_KEY = "sb_secret_synthetic_test";
const originalFetch = globalThis.fetch;
const calls: Record<string, unknown>[] = [];
let failure = false;
globalThis.fetch = async (input, init) => {
  const url = new URL(String(input));
  assert.equal(url.pathname, "/rest/v1/rpc/accounting_journal_page");
  assert.equal(init?.method, "POST");
  const body = JSON.parse(String(init?.body));
  calls.push(body);
  assert.equal(new Headers(init?.headers).get("apikey"), "sb_secret_synthetic_test");
  assert.equal(new Headers(init?.headers).has("Authorization"), false);
  assert.equal(body.t, id(1));
  assert.equal(body.a, id(2));
  assert.equal(body.r, "admin");
  assert.equal(body.e, id(3));
  if (failure) return Response.json({ error: "synthetic failure" }, { status: 500 });
  const offset = Number(body.off);
  return Response.json({ rows: Array.from({ length: offset === 0 ? 101 : 2 }, (_, i) => ({ id: id(i + offset + 10) })) });
};
try {
  const first = await accountingJournalPage(actor, { entity: id(3), period: id(4), offset: "0", status: "posted", search: "120" });
  assert.equal(first.rows.length, 100);
  assert.equal(first.hasMore, true);
  assert.equal(calls[0].p, id(4));
  assert.equal(calls[0].st, "posted");
  assert.equal(calls[0].term, "120");
  const second = await accountingJournalPage(actor, { entity: id(3), offset: "100", search: "Beban_10%" });
  assert.equal(second.rows.length, 2);
  assert.equal(second.hasMore, false);
  assert.equal(calls[1].term, "Beban_10%");
  assert.equal(calls[1].p, null);
  const before = calls.length;
  for (const query of [{ entity: "invalid" }, { entity: id(3), period: "invalid" },
    { entity: id(3), offset: "-1" }, { entity: id(3), status: "invalid" }, { entity: id(3), search: "x".repeat(101) }]) {
    await assert.rejects(() => accountingJournalPage(actor, query), (e: unknown) => e instanceof AccountingError && e.status === 400);
  }
  await assert.rejects(() => accountingJournalPage({ ...actor, role: "Santri" }, { entity: id(3) }),
    (e: unknown) => e instanceof AccountingError && e.status === 403);
  assert.equal(calls.length, before);
  failure = true;
  await assert.rejects(() => accountingJournalPage(actor, { entity: id(3) }),
    (e: unknown) => e instanceof AccountingError && e.status === 503);
  console.log("Accounting journal pagination, filtering and scope checks passed.");
} finally {
  globalThis.fetch = originalFetch;
}
