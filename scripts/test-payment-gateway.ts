import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { applySimulatedGatewayEvent, simulateVirtualAccount, midtransState } from "../src/lib/paymentGateway";
import { ensureVirtualAccount, midtransConfig, validateVirtualAccountStatus, verifyMidtransSignature } from "../src/server/midtransVirtualAccount";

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
  } finally { globalThis.fetch = original; }
  const saved = { ...process.env };
  try {
    process.env.MIDTRANS_ENABLED = "true"; process.env.MIDTRANS_SERVER_KEY = "test";
    process.env.MIDTRANS_SIGNATURE_SECRET_KEY = "test"; process.env.MIDTRANS_IS_PRODUCTION = "true";
    process.env.MIDTRANS_ALLOW_PRODUCTION = "false";
    assert.equal(midtransConfig(), null);
  } finally { process.env = saved; }
  console.log("Simulasi, validasi, tanda tangan, dan adaptor Virtual Account lulus.");
}
void main().catch(error => { console.error(error); process.exitCode = 1; });
