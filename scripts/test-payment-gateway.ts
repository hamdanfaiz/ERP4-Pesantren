import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { applySimulatedGatewayEvent, simulateVirtualAccount, midtransState } from "../src/lib/paymentGateway";
import { ensureVirtualAccount, midtransConfig, midtransConfigs, midtransNotificationConfig, validateVirtualAccountStatus, verifyMidtransSignature } from "../src/server/midtransVirtualAccount";
import { ensureXenditVirtualAccount, validateXenditPaymentRequest, xenditConfig, xenditConfigs, xenditNotificationConfig } from "../src/server/xenditVirtualAccount";
import { createGatewayPayment, gatewayAvailability, receiveMidtransNotification, receiveXenditNotification, reconcileDueGatewayPayments } from "../src/server/financePaymentGateway";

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
        return Response.json([{ id: "intent", tenant_id: configs[1].tenantId, bill_id: "bill", order_id: order, provider: "midtrans",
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
  const xenditEnv = { ...process.env }, xenditFetch = globalThis.fetch;
  const xenditTenant = "22222222-2222-4222-8222-222222222222";
  const xenditOrder = "ERP4-0123456789abcdef0123456789abcdef";
  const xenditConfigValue = { tenantId: xenditTenant, secretKey: "xnd_development_test_server_secret", callbackToken: "callback-secret-test",
    displayName: "Pesantren Uji", production: false };
  const bsiResponse = { payment_request_id: "pr-test-12345678", reference_id: xenditOrder, currency: "IDR", request_amount: 100000,
    channel_code: "BSI_VIRTUAL_ACCOUNT", status: "REQUIRES_ACTION",
    actions: [{ type: "PRESENT_TO_CUSTOMER", descriptor: "VIRTUAL_ACCOUNT_NUMBER", value: "934712345678" }] };
  try {
    process.env.XENDIT_ENABLED = "true";
    process.env.XENDIT_ALLOW_PRODUCTION = "false";
    process.env.XENDIT_TENANT_CONFIGS_JSON = JSON.stringify([xenditConfigValue]);
    process.env.MIDTRANS_ENABLED = "false";
    assert.equal(xenditConfigs().length, 1);
    assert.equal(xenditConfig(xenditTenant)?.production, false);
    assert.equal(xenditConfig("unknown"), null);
    assert.equal(xenditNotificationConfig("wrong-token"), null);
    assert.equal(xenditNotificationConfig("callback-secret-test")?.tenantId, xenditTenant);
    assert.equal(validateXenditPaymentRequest(bsiResponse, xenditOrder, 100000).virtualAccount, "934712345678");
    assert.equal(validateXenditPaymentRequest({ ...bsiResponse, status: "SUCCEEDED" }, xenditOrder, 100000).state, "settled");
    assert.throws(() => validateXenditPaymentRequest({ ...bsiResponse, request_amount: 1 }, xenditOrder, 100000));
    assert.throws(() => validateXenditPaymentRequest({ ...bsiResponse, reference_id: "other" }, xenditOrder, 100000));
    assert.throws(() => validateXenditPaymentRequest({ ...bsiResponse, channel_code: "BCA_VIRTUAL_ACCOUNT" }, xenditOrder, 100000));
    assert.throws(() => validateXenditPaymentRequest({ ...bsiResponse, actions: [] }, xenditOrder, 100000));
    assert.throws(() => validateXenditPaymentRequest(bsiResponse, xenditOrder, 50_000_000_001));
    const directCalls: Array<{ url: string; init?: RequestInit }> = [];
    globalThis.fetch = async (url, init) => {
      const path = String(url); directCalls.push({ url: path, init });
      if (path.includes("?reference_id=")) return Response.json({ data: [] });
      if (path.endsWith("/v3/payment_requests")) {
        assert.equal(new Headers(init?.headers).get("Authorization"), "Basic " + Buffer.from(xenditConfigValue.secretKey + ":").toString("base64"));
        assert.equal(new Headers(init?.headers).get("api-version"), "2024-11-11");
        const body = JSON.parse(String(init?.body));
        assert.deepEqual({ type: body.type, country: body.country, currency: body.currency, channel_code: body.channel_code },
          { type: "PAY", country: "ID", currency: "IDR", channel_code: "BSI_VIRTUAL_ACCOUNT" });
        assert.equal(body.channel_properties.display_name, "Pesantren Uji");
        return Response.json(bsiResponse, { status: 201 });
      }
      throw new Error("Unexpected Xendit request");
    };
    assert.equal((await ensureXenditVirtualAccount(xenditConfigValue, xenditOrder, 100000)).state, "pending");
    assert.equal(directCalls.length, 2, "new BSI VA checks the provider reference before creating");
    const recoveryCalls: string[] = [];
    globalThis.fetch = async url => {
      recoveryCalls.push(String(url));
      if (String(url).includes("?reference_id=")) return Response.json({ data: [{ payment_request_id: "pr-test-12345678" }] });
      return Response.json(bsiResponse);
    };
    assert.equal((await ensureXenditVirtualAccount(xenditConfigValue, xenditOrder, 100000)).virtualAccount, "934712345678");
    assert.equal(recoveryCalls.length, 2, "retry recovers the existing Xendit request without a duplicate create");
    process.env.XENDIT_TENANT_CONFIGS_JSON = JSON.stringify([{ ...xenditConfigValue, production: true }]);
    assert.equal(xenditConfigs().length, 0, "Xendit production requires a separate enable gate");
    process.env.XENDIT_ALLOW_PRODUCTION = "true";
    assert.equal(xenditConfigs().length, 0, "a development key cannot be used as a production merchant");
    process.env.XENDIT_TENANT_CONFIGS_JSON = JSON.stringify([{ ...xenditConfigValue, secretKey: "xnd_production_synthetic_key", production: true }]);
    assert.equal(xenditConfigs().length, 1, "a production Xendit key still requires the explicit server gate");
    process.env.XENDIT_ALLOW_PRODUCTION = "false";
    process.env.XENDIT_TENANT_CONFIGS_JSON = JSON.stringify([xenditConfigValue]);
    process.env.SUPABASE_URL = "https://database.example.invalid";
    process.env.SUPABASE_SECRET_KEY = "test";
    const createdIntent = { id: "intent-xendit", tenant_id: xenditTenant, bill_id: "bill-xendit", order_id: xenditOrder,
      provider: "xendit", environment: "sandbox", bank: "bsi", amount: 100000, state: "creating", virtual_account: null, transaction_id: null };
    const serviceCalls: Array<{ url: string; init?: RequestInit }> = [];
    globalThis.fetch = async (url, init) => {
      const path = String(url); serviceCalls.push({ url: path, init });
      if (path.endsWith("/reserve_finance_xendit_bsi_intent")) return Response.json(createdIntent);
      if (path.endsWith("/claim_finance_xendit_creation")) return Response.json("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa");
      if (path.endsWith("/apply_finance_gateway_status")) return Response.json({ ...createdIntent, state: "pending", virtual_account: "934712345678", transaction_id: "pr-test-12345678" });
      if (path.includes("api.xendit.co/v3/payment_requests?reference_id=")) return Response.json({ data: [] });
      if (path.endsWith("api.xendit.co/v3/payment_requests")) return Response.json(bsiResponse, { status: 201 });
      throw new Error("Unexpected integrated Xendit request");
    };
    const created = await createGatewayPayment(xenditTenant, "33333333-3333-4333-8333-333333333333", "Admin", "44444444-4444-4444-8444-444444444444", "bsi", "xendit");
    assert.equal(created.provider, "xendit");
    assert.equal(created.bank, "bsi");
    assert.equal(created.virtualAccount, "934712345678");
    assert.equal(gatewayAvailability(xenditTenant).providers.xendit.enabled, true);
    const reconcileCalls: Array<{ url: string; init?: RequestInit }> = [];
    globalThis.fetch = async (url, init) => {
      const path = String(url); reconcileCalls.push({ url: path, init });
      if (path.endsWith("/claim_finance_xendit_checks")) return Response.json([{ order_id: xenditOrder, amount: 100000,
        transaction_id: "pr-test-12345678", lease: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb" }]);
      if (path.endsWith("/pr-test-12345678")) return Response.json(bsiResponse);
      if (path.endsWith("/finish_finance_xendit_check")) {
        const body = JSON.parse(String(init?.body));
        assert.equal(body.p_state, "pending"); assert.equal(body.p_env, "sandbox");
        return Response.json(true);
      }
      throw new Error("Unexpected Xendit reconciliation request");
    };
    assert.deepEqual(await reconcileDueGatewayPayments(), { claimed: 1, completed: 1, failed: 0 });
    assert.equal(reconcileCalls.filter(call => call.url.endsWith("/claim_finance_xendit_checks")).length, 1,
      "Xendit pending payments are reconciled independently from Midtrans");
    const fetchCountBeforeBadCallback = serviceCalls.length;
    await assert.rejects(receiveXenditNotification("wrong-token", { data: { reference_id: xenditOrder } }), (error: any) => error.status === 401);
    assert.equal(serviceCalls.length, fetchCountBeforeBadCallback, "invalid Xendit callback token has no database or provider side effect");
    let applyArgs: any = null;
    globalThis.fetch = async (url, init) => {
      const path = String(url); serviceCalls.push({ url: path, init });
      if (path.includes("/rest/v1/finance_gateway_intents?")) return Response.json([{ ...createdIntent, state: "pending", transaction_id: "pr-test-12345678" }]);
      if (path.endsWith("/apply_finance_gateway_status")) { applyArgs = JSON.parse(String(init?.body)); return Response.json({ ...createdIntent, state: "settled" }); }
      if (path.endsWith("/pr-test-12345678")) return Response.json({ ...bsiResponse, status: "SUCCEEDED" });
      throw new Error("Unexpected Xendit notification request");
    };
    await receiveXenditNotification("callback-secret-test", { data: { reference_id: xenditOrder, payment_request_id: "pr-test-12345678", status: "FAILED" } });
    assert.equal(applyArgs?.p_state, "settled", "webhook content is not trusted; authoritative Xendit status is read");
    assert.equal(applyArgs?.p_bank, "bsi");
  } finally { globalThis.fetch = xenditFetch; process.env = xenditEnv; }
  console.log("Simulasi, validasi, isolasi merchant, webhook Midtrans, dan adaptor Midtrans/Xendit BSI Virtual Account lulus.");
}
void main().catch(error => { console.error(error); process.exitCode = 1; });
