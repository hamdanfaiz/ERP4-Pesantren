import assert from "node:assert/strict";
import { accountingJournalPage, AccountingError } from "../src/server/supabaseAccounting";

const id = (n: number) => "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
const actor = { tenantId: id(1), uid: id(2), role: "Admin" };
process.env.SUPABASE_URL = "http://127.0.0.1:1";
process.env.SUPABASE_SECRET_KEY = "sb_secret_synthetic_test";
const originalFetch = globalThis.fetch;
const calls: URL[] = [];
let failure = false;
globalThis.fetch = async (input, init) => {
  const url = new URL(String(input));
  calls.push(url);
  assert.equal(url.pathname, "/rest/v1/accounting_journals");
  assert.equal(new Headers(init?.headers).get("apikey"), "sb_secret_synthetic_test");
  assert.equal(new Headers(init?.headers).has("Authorization"), false);
  assert.equal(url.searchParams.get("tenant_id"), "eq." + id(1));
  assert.equal(url.searchParams.get("entity_id"), "eq." + id(3));
  if (failure) return Response.json({ error: "synthetic failure" }, { status: 500 });
  const offset = Number(url.searchParams.get("offset"));
  return Response.json(Array.from({ length: offset === 0 ? 101 : 2 }, (_, i) => ({ id: id(i + offset + 10) })));
};
try {
  const first = await accountingJournalPage(actor, { entity: id(3), period: id(4), offset: "0", status: "posted", search: "120" });
  assert.equal(first.rows.length, 100);
  assert.equal(first.hasMore, true);
  assert.equal(calls[0].searchParams.get("period_id"), "eq." + id(4));
  assert.equal(calls[0].searchParams.get("status"), "eq.posted");
  assert.equal(calls[0].searchParams.get("number"), "eq.120");
  assert.equal(calls[0].searchParams.get("order"), "journal_date.desc,number.desc,id.desc");
  const second = await accountingJournalPage(actor, { entity: id(3), offset: "100", search: "Beban_10%" });
  assert.equal(second.rows.length, 2);
  assert.equal(second.hasMore, false);
  assert.equal(calls[1].searchParams.get("description"), "ilike.*Beban\\_10\\%*");
  const before = calls.length;
  for (const query of [{ entity: "invalid" }, { entity: id(3), period: "invalid" },
    { entity: id(3), offset: "-1" }, { entity: id(3), status: "invalid" }, { entity: id(3), search: "*" }]) {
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
