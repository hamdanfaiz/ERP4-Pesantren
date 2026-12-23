import assert from "node:assert/strict";
import { accountingFixedAssetRollforward, AccountingError } from "../src/server/supabaseAccounting";

const id = (n: number) => "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
const actor = { tenantId: id(1), uid: id(2), role: "Admin" };
const query = { entity: id(3), from: "2027-02-01", to: "2027-02-28" };
process.env.SUPABASE_URL = "http://127.0.0.1:1";
process.env.SUPABASE_SECRET_KEY = "sb_secret_synthetic_test";
const originalFetch = globalThis.fetch;
const calls: Record<string, unknown>[] = [];
globalThis.fetch = async (input, init) => {
  assert.equal(new URL(String(input)).pathname, "/rest/v1/rpc/accounting_fixed_asset_rollforward_page");
  assert.equal(init?.method, "POST");
  calls.push(JSON.parse(String(init?.body)));
  return Response.json({ rows: [], nextCursor: null });
};
try {
  await accountingFixedAssetRollforward(actor, query);
  await accountingFixedAssetRollforward(actor, { ...query, code: "AST-200", id: id(4) });
  assert.deepEqual(calls[0], { t: id(1), a: id(2), r: "admin", e: id(3),
    from_on: query.from, to_on: query.to, cursor_code: null, cursor_id: null });
  assert.deepEqual(calls[1], { ...calls[0], cursor_code: "AST-200", cursor_id: id(4) });
  for (const cursor of [{ code: "AST" }, { id: id(4) }, { code: "", id: id(4) },
    { code: "x".repeat(201), id: id(4) }, { code: "AST", id: "invalid" }]) {
    await assert.rejects(() => accountingFixedAssetRollforward(actor, { ...query, ...cursor }),
      (e: unknown) => e instanceof AccountingError && e.status === 400);
  }
  await assert.rejects(() => accountingFixedAssetRollforward({ ...actor, role: "Santri" }, query),
    (e: unknown) => e instanceof AccountingError && e.status === 403);
  assert.equal(calls.length, 2);
  console.log("Fixed asset report page cursor and access checks passed.");
} finally { globalThis.fetch = originalFetch; }
