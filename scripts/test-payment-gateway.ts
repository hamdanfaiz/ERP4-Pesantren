import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { applySimulatedGatewayEvent, simulateVirtualAccount, midtransState } from "../src/lib/paymentGateway";
import { ensureVirtualAccount, midtransConfig, midtransConfigs, midtransNotificationConfig, validateVirtualAccountStatus, verifyMidtransSignature } from "../src/server/midtransVirtualAccount";
import { gatewayAvailability, receiveMidtransNotification, reconcileDueGatewayPayments } from "../src/server/financePaymentGateway";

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
    assert.deepEqual(calls, [`https://api.sandbox.midtrans.com/v2/${order}/status`, "https://api.sandbox.midtrans.com/v2/charge",
      `https://api.sandbox.midtrans.com/v2/${order}/status`]);
    const { merchant_id: _merchant, ...withoutMerchant } = response;
    assert.throws(() => validateVirtualAccountStatus(withoutMerchant, order, 100000, "bca", "merchant-test"));
    assert.throws(() => validateVirtualAccountStatus({ ...response, merchant_id: "other" }, order, 100000, "bca", "merchant-test", { authenticatedStatus: true }));
    const authenticatedCalls: string[] = [];
    globalThis.fetch = async (url, init) => {
      authenticatedCalls.push(String(url));
      assert.equal(new Headers(init?.headers).get("Authorization"), "Basic " + Buffer.from("test:").toString("base64"));
      if (String(url).endsWith("/charge")) {
        assert.deepEqual(JSON.parse(String(init?.body)), { payment_type: "permata", transaction_details: { order_id: order, gross_amount: 100000 } });
      }
      const { merchant_id: _id, ...result } = permata;
      return Response.json(result);
    };
    const { chargeVirtualAccount } = await import("../src/server/midtransVirtualAccount");
    assert.equal((await chargeVirtualAccount({ production: false, serverKey: "test", signatureKey: "test", tenantId: "test", merchantId: "merchant-test" },
      order, 100000, "permata")).virtualAccount, "850003072869607");
    assert.deepEqual(authenticatedCalls, ["https://api.sandbox.midtrans.com/v2/charge", `https://api.sandbox.midtrans.com/v2/${order}/status`]);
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
  const previousEnv = { ...process.env }, previousFetch = globalThis.fetch;
  try {
    const configs = Array.from({ length: 5 }, (_, i) => ({
      tenantId: `00000000-0000-4000-8000-${String(i + 1).padStart(12, "0")}`,
      merchantId: "merchant-" + i, serverKey: "server-" + i, signatureKey: "signature-" + i, production: false,
    }));
    process.env.MIDTRANS_ENABLED = "true";
    process.env.MIDTRANS_TENANT_CONFIGS_JSON = JSON.stringify(configs);
    process.env.SUPABASE_URL = "https://database.example.invalid"; process.env.SUPABASE_SECRET_KEY = "test";
    assert.equal(midtransConfigs().length, 5);
    assert.equal(midtransConfig(), null, "ambiguous configuration cannot be selected");
    assert.equal(gatewayAvailability(configs[1].tenantId).enabled, true);
    assert.equal(gatewayAvailability("unknown").enabled, false);
    assert.equal(midtransNotificationConfig(notification), null);
    const signed = { ...notification, signature_key: createHash("sha512").update(order + "200" + "100000.00" + configs[1].signatureKey).digest("hex") };
    assert.equal(midtransNotificationConfig(signed)?.tenantId, configs[1].tenantId);
    const calls: string[] = [];
    globalThis.fetch = async (url, init) => {
      const path = String(url); calls.push(path);
      if (path.includes("/finance_gateway_intents?")) {
        assert.equal(new URL(path).searchParams.get("tenant_id"), "eq." + configs[1].tenantId);
        return Response.json([{ id: "intent", tenant_id: configs[1].tenantId, bill_id: "bill", order_id: order,
          environment: "sandbox", bank: "bca", amount: 100000, state: "pending" }]);
      }
      if (path.includes("api.sandbox.midtrans.com")) {
        assert.equal(new Headers(init?.headers).get("Authorization"), "Basic " + Buffer.from("server-1:").toString("base64"));
        return Response.json({ ...response, merchant_id: "merchant-1", status_code: "200", transaction_status: "settlement" });
      }
      if (path.endsWith("/apply_finance_gateway_status")) return Response.json({ id: "intent" });
      if (path.endsWith("/claim_finance_gateway_checks")) return Response.json([]);
      throw new Error("Unexpected request");
    };
    await assert.rejects(receiveMidtransNotification(notification));
    assert.equal(calls.length, 0, "invalid signature makes no external request");
    await receiveMidtransNotification(signed);
    assert.equal(calls.length, 3, "notification uses only the matching tenant and merchant");
    calls.length = 0;
    await reconcileDueGatewayPayments(); await reconcileDueGatewayPayments();
    assert.equal(calls.filter(p => p.endsWith("/claim_finance_gateway_checks")).length, 8, "bounded rotating batches");
    process.env.MIDTRANS_TENANT_CONFIGS_JSON = JSON.stringify([configs[0], { ...configs[1], signatureKey: configs[0].signatureKey }]);
    assert.equal(midtransConfigs().length, 0, "ambiguous signature fails closed");
    process.env.MIDTRANS_TENANT_CONFIGS_JSON = "{invalid";
    assert.equal(midtransConfigs().length, 0, "invalid configuration does not fall back");
    process.env.MIDTRANS_TENANT_CONFIGS_JSON = JSON.stringify([{ ...configs[0], production: true }]);
    process.env.MIDTRANS_ALLOW_PRODUCTION = "false";
    assert.equal(midtransConfigs().length, 0, "production requires explicit enablement");
  } finally { globalThis.fetch = previousFetch; process.env = previousEnv; }
  console.log("Simulasi, validasi, isolasi merchant, tanda tangan, dan adaptor Virtual Account lulus.");
}
void main().catch(error => { console.error(error); process.exitCode = 1; });
