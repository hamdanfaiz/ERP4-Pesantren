import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { applySimulatedGatewayEvent, simulateVirtualAccount, midtransState } from "../src/lib/paymentGateway";
import { ensureVirtualAccount, midtransConfig, validateVirtualAccountStatus, verifyMidtransSignature } from "../src/server/midtransVirtualAccount";
import { reconcileDueGatewayPayments } from "../src/server/financePaymentGateway";

async function main() {
  assert.equal(simulateVirtualAccount("bca", 100, "settled").synthetic, true);
  assert.throws(() => simulateVirtualAccount("bca", 1.5, "pending"));
  assert.equal(midtransState("settlement", "challenge"), "review");
  assert.equal(midtransState("unknown"), "review");
  assert.equal(applySimulatedGatewayEvent("settled", "settled"), "settled");
  assert.equal(applySimulatedGatewayEvent("settled", "pending"), "settled");
  assert.equal(applySimulatedGatewayEvent("expired", "settled"), "review");
  const order = "ERP4-0123456789abcdef0123456789abcdef";
  const notification = { order_id: order, status_code: "200", gross_amount: "100000.00",
    signature_key: createHash("sha512").update(order + "200" + "100000.00" + "test-key").digest("hex") };
  assert.equal(verifyMidtransSignature(notification, "test-key"), true);
  assert.equal(verifyMidtransSignature({ ...notification, gross_amount: "1.00" }, "test-key"), false);
  assert.equal(verifyMidtransSignature(notification, "wrong"), false);
  const response = { merchant_id: "merchant-test", order_id: order, status_code: "201", gross_amount: "100000.00", currency: "IDR",
    payment_type: "bank_transfer", transaction_status: "pending", fraud_status: "accept",
    va_numbers: [{ bank: "bca", va_number: "12345678" }] };
  assert.equal(validateVirtualAccountStatus(response, order, 100000, "bca", "merchant-test").virtualAccount, "12345678");
  assert.throws(() => validateVirtualAccountStatus(response, order, 1, "bca", "merchant-test"));
  assert.throws(() => validateVirtualAccountStatus(response, order, 100000, "bca", "other"));
  assert.throws(() => validateVirtualAccountStatus({ ...response, va_numbers: [{ bank: "bni", va_number: "12345678" }] }, order, 100000, "bca", "merchant-test"));
  assert.throws(() => validateVirtualAccountStatus({ ...response, transaction_status: "settlement" }, order, 100000, "bca", "merchant-test"));
  assert.equal(validateVirtualAccountStatus({ ...response, status_code: "200", transaction_status: "settlement" }, order, 100000, "bca", "merchant-test").state, "settled");
  const permata = { ...response, payment_type: "permata", permata_va_number: "850003072869607", va_numbers: undefined };
  assert.equal(validateVirtualAccountStatus(permata, order, 100000, "permata", "merchant-test").virtualAccount, "850003072869607");
  assert.equal(validateVirtualAccountStatus({ ...permata, payment_type: "bank_transfer", status_code: "200", transaction_status: "settlement" },
    order, 100000, "permata", "merchant-test").state, "settled");
  assert.throws(() => validateVirtualAccountStatus(permata, order, 100000, "bca", "merchant-test"));
  assert.throws(() => validateVirtualAccountStatus({ ...response, va_numbers: undefined }, order, 100000, "bca", "merchant-test"));
  assert.throws(() => validateVirtualAccountStatus({ ...response, currency: undefined, status_code: "200", transaction_status: "settlement" }, order, 100000, "bca", "merchant-test"));
  const original = globalThis.fetch;
  const calls: string[] = [];
  try {
    globalThis.fetch = async (url, init) => {
      calls.push(String(url));
      assert.equal(init?.redirect, "error");
      return calls.length === 1 ? Response.json({ status_code: "404" }, { status: 404 }) : Response.json(response);
    };
    const result = await ensureVirtualAccount({ production: false, serverKey: "test", signatureKey: "test", tenantId: "test", merchantId: "merchant-test" }, order, 100000, "bca");
    assert.equal(result.state, "pending");
    assert.deepEqual(calls, [`https://api.sandbox.midtrans.com/v2/${order}/status`, "https://api.sandbox.midtrans.com/v2/charge"]);
    globalThis.fetch = async (url, init) => {
      assert.equal(String(url), "https://api.sandbox.midtrans.com/v2/charge");
      assert.deepEqual(JSON.parse(String(init?.body)), { payment_type: "permata", transaction_details: { order_id: order, gross_amount: 100000 } });
      return Response.json(permata);
    };
    const { chargeVirtualAccount } = await import("../src/server/midtransVirtualAccount");
    assert.equal((await chargeVirtualAccount({ production: false, serverKey: "test", signatureKey: "test", tenantId: "test", merchantId: "merchant-test" },
      order, 100000, "permata")).virtualAccount, "850003072869607");
  } finally { globalThis.fetch = original; }
  const saved = { ...process.env };
  try {
    process.env.MIDTRANS_ENABLED = "true"; process.env.MIDTRANS_SERVER_KEY = "test";
    process.env.MIDTRANS_SIGNATURE_SECRET_KEY = "test"; process.env.MIDTRANS_IS_PRODUCTION = "true";
    process.env.MIDTRANS_ALLOW_PRODUCTION = "false";
    assert.equal(midtransConfig(), null);
  } finally { process.env = saved; }
  const originalFetch = globalThis.fetch;
  try {
    process.env.MIDTRANS_ENABLED = "true"; process.env.MIDTRANS_SERVER_KEY = "test";
    process.env.MIDTRANS_SIGNATURE_SECRET_KEY = "test"; process.env.MIDTRANS_IS_PRODUCTION = "false";
    process.env.MIDTRANS_TENANT_ID = "11111111-1111-4111-8111-111111111111";
    process.env.MIDTRANS_MERCHANT_ID = "merchant-test";
    process.env.SUPABASE_URL = "https://database.example.invalid"; process.env.SUPABASE_SECRET_KEY = "test";
    const finishes: any[] = [], urls: string[] = [];
    globalThis.fetch = async (url, init) => {
      const path = String(url); urls.push(path);
      if (path.endsWith("/claim_finance_gateway_checks")) {
        assert.deepEqual(JSON.parse(String(init?.body)), { t: process.env.MIDTRANS_TENANT_ID, env: "sandbox" });
        return Response.json([{ order_id: order, amount: 100000, bank: "bca", lease: "lease-1" },
          { order_id: "ERP4-11111111111111111111111111111111", amount: 100000, bank: "bca", lease: "lease-2" }]);
      }
      if (path.endsWith("/finish_finance_gateway_check")) { finishes.push(JSON.parse(String(init?.body))); return Response.json(true); }
      if (path.includes(order + "/status")) return Response.json({ ...response, transaction_status: "settlement", status_code: "200" });
      if (path.endsWith("/status")) return Response.json({ status_code: "503" }, { status: 503 });
      throw new Error("Unexpected request");
    };
    assert.deepEqual(await reconcileDueGatewayPayments(), { claimed: 2, completed: 1, failed: 1 });
    assert.equal(finishes.find(f => f.p_lease === "lease-1").p_state, "settled");
    assert.equal(finishes.find(f => f.p_lease === "lease-2").p_state, null);
    assert.ok(urls.every(url => !url.includes("/charge")), "reconciliation never creates a charge");
    process.env.MIDTRANS_ENABLED = "false";
    assert.deepEqual(await reconcileDueGatewayPayments(), { claimed: 0, completed: 0, failed: 0 });
  } finally { globalThis.fetch = originalFetch; process.env = saved; }
  console.log("Simulasi, validasi, tanda tangan, dan adaptor Virtual Account lulus.");
}
void main().catch(error => { console.error(error); process.exitCode = 1; });
