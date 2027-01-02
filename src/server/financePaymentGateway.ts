import { isMidtransVaBank, isVaBank, isXenditVaBank, type MidtransVaBank, type VaBank } from "../lib/paymentGateway";
import { financeGatewayRest, SupabaseFinanceError } from "./supabaseFinance";
import { ensureVirtualAccount, midtransConfig, midtransConfigs, midtransNotificationConfig, virtualAccountStatus } from "./midtransVirtualAccount";
import { ensureXenditVirtualAccount, findXenditVirtualAccountByReference, xenditConfig, xenditConfigs,
  xenditNotificationConfig, xenditVirtualAccountStatus } from "./xenditVirtualAccount";

type PaymentProvider = "midtrans" | "xendit";
type Intent = { id: string; tenant_id: string; bill_id: string; order_id: string; provider: PaymentProvider;
  environment: string; bank: VaBank; amount: number | string; state: string; virtual_account: string | null;
  transaction_id?: string | null; last_checked_at?: string | null; check_failures?: number };
type VerifiedPayment = { order: string; amount: number; bank: VaBank; state: "pending" | "settled" | "expired" | "failed" | "review";
  virtualAccount: string | null; transactionId: string | null };
const uuid = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const fail = (status: number, message: string): never => { throw new SupabaseFinanceError(status, message); };
function environment(production: boolean) { return production ? "production" : "sandbox"; }
function paymentConfig(tenant: string, provider: PaymentProvider) {
  if (provider === "midtrans") {
    if (!midtransConfigs().length) return fail(503, "Gateway Midtrans belum dikonfigurasi.");
    const config = midtransConfig(tenant);
    if (!config) return fail(403, "Gateway Midtrans tidak tersedia untuk tenant ini.");
    return config;
  }
  if (!xenditConfigs().length) return fail(503, "Gateway Xendit belum dikonfigurasi.");
  const config = xenditConfig(tenant);
  if (!config) return fail(403, "Gateway Xendit tidak tersedia untuk tenant ini.");
  return config;
}
function publicIntent(i: Intent) {
  return { id: i.id, billId: i.bill_id, orderId: i.order_id, provider: i.provider, bank: i.bank, amount: Number(i.amount),
    state: i.state, virtualAccount: i.virtual_account, environment: i.environment,
    lastCheckedAt: i.last_checked_at ?? null, checkFailures: i.check_failures ?? 0 };
}
async function rpc<T = Intent>(name: string, args: Record<string, unknown>): Promise<T> {
  return financeGatewayRest("/rest/v1/rpc/" + name, { method: "POST", body: JSON.stringify(args) });
}
async function findIntent(order: string, tenant?: string): Promise<Intent> {
  if (!/^ERP4-[0-9a-f]{32}$/.test(order)) return fail(400, "Nomor pembayaran tidak valid.");
  const query = new URLSearchParams({ select: "id,tenant_id,bill_id,order_id,provider,environment,bank,amount,state,virtual_account,transaction_id,last_checked_at,check_failures",
    order_id: "eq." + order, limit: "1" });
  if (tenant) query.set("tenant_id", "eq." + tenant);
  const rows = await financeGatewayRest("/rest/v1/finance_gateway_intents?" + query);
  if (!Array.isArray(rows) || !rows[0]) return fail(404, "Pembayaran tidak ditemukan.");
  return rows[0];
}
async function findXenditIntentById(tenant: string, id: string): Promise<Intent | null> {
  if (!/^pr-[A-Za-z0-9-]{8,100}$/.test(id)) return null;
  const query = new URLSearchParams({ select: "id,tenant_id,bill_id,order_id,provider,environment,bank,amount,state,virtual_account,transaction_id,last_checked_at,check_failures",
    tenant_id: "eq." + tenant, provider: "eq.xendit", transaction_id: "eq." + id, limit: "2" });
  const rows = await financeGatewayRest("/rest/v1/finance_gateway_intents?" + query);
  if (!Array.isArray(rows) || rows.length !== 1) return null;
  return rows[0];
}
async function apply(i: Intent, result: VerifiedPayment) {
  return rpc<Intent>("apply_finance_gateway_status", { p_order: i.order_id, p_amount: result.amount, p_bank: result.bank,
    p_env: i.environment, p_state: result.state, p_va: result.virtualAccount, p_transaction: result.transactionId });
}
export function gatewayAvailability(tenant: string) {
  const midtrans = midtransConfig(tenant);
  const xendit = xenditConfig(tenant);
  return { enabled: Boolean(midtrans || xendit), environment: midtrans ? environment(midtrans.production) : xendit ? environment(xendit.production) : null,
    providers: {
      midtrans: { enabled: Boolean(midtrans), environment: midtrans ? environment(midtrans.production) : null, banks: ["bca", "bni", "bri", "cimb", "permata"] },
      xendit: { enabled: Boolean(xendit), environment: xendit ? environment(xendit.production) : null, banks: ["bsi"] },
    } };
}
export async function listGatewayPayments(tenant: string) {
  const query = new URLSearchParams({ select: "id,tenant_id,bill_id,order_id,provider,environment,bank,amount,state,virtual_account,transaction_id,last_checked_at,check_failures",
    tenant_id: "eq." + tenant, order: "created_at.desc,id.desc", limit: "100" });
  const rows = await financeGatewayRest("/rest/v1/finance_gateway_intents?" + query);
  return Array.isArray(rows) ? (rows as Intent[]).map(publicIntent) : [];
}
export async function createGatewayPayment(tenant: string, actor: string, role: string, bill: unknown, bank: unknown, requestedProvider: unknown = "midtrans") {
  const provider: PaymentProvider | null = requestedProvider === "midtrans" ? "midtrans" : requestedProvider === "xendit" ? "xendit" : null;
  if (!provider) return fail(400, "Penyedia pembayaran tidak valid.");
  const config = paymentConfig(tenant, provider);
  if (!uuid(bill) || !isVaBank(bank) || (provider === "midtrans" && !isMidtransVaBank(bank)) || (provider === "xendit" && !isXenditVaBank(bank)))
    return fail(400, "Tagihan atau bank tidak valid.");
  const expectedRole = role === "Admin" ? "admin" : role === "SuperAdmin" ? "super_admin" : "";
  if (!expectedRole) return fail(403, "Akses gateway ditolak.");
  const intent = provider === "midtrans"
    ? await rpc<Intent>("reserve_finance_gateway_intent", { t: tenant, a: actor, r: expectedRole, b: bill, p_bank: bank, env: environment(config.production) })
    : await rpc<Intent>("reserve_finance_xendit_bsi_intent", { t: tenant, a: actor, r: expectedRole, b: bill, env: environment(config.production) });
  if (intent.provider !== provider || intent.bank !== bank) return fail(409, "Penyedia pembayaran pada tagihan berbeda; perlu ditinjau.");
  const amount = Number(intent.amount);
  try {
    if (provider === "midtrans") {
      if (!isMidtransVaBank(intent.bank)) return fail(409, "Bank tidak sesuai dengan Midtrans.");
      const result = await ensureVirtualAccount(config as NonNullable<ReturnType<typeof midtransConfig>>, intent.order_id, amount, intent.bank);
      return publicIntent(await apply(intent, result));
    }
    const xConfig = config as NonNullable<ReturnType<typeof xenditConfig>>;
    if (intent.transaction_id) {
      const result = await xenditVirtualAccountStatus(xConfig, intent.transaction_id, intent.order_id, amount);
      return publicIntent(await apply(intent, result));
    }
    const lease = await rpc<string | null>("claim_finance_xendit_creation", { p_order: intent.order_id });
    if (!lease) {
      const refreshed = await findIntent(intent.order_id, tenant);
      return publicIntent(refreshed);
    }
    try {
      const result = await ensureXenditVirtualAccount(xConfig, intent.order_id, amount);
      return publicIntent(await apply(intent, result));
    } catch (error) {
      await rpc<boolean>("release_finance_xendit_creation", { p_order: intent.order_id, p_lease: lease }).catch(() => false);
      throw error;
    }
  } catch (error) {
    if (error instanceof SupabaseFinanceError) throw error;
    return fail(503, "Status pembayaran belum dapat dipastikan. Periksa kembali tagihan yang sama sebelum mencoba lagi.");
  }
}
export async function refreshGatewayPayment(tenant: string, order: string) {
  const intent = await findIntent(order, tenant);
  const provider: PaymentProvider = intent.provider === "xendit" ? "xendit" : "midtrans";
  const config = paymentConfig(tenant, provider);
  if (intent.environment !== environment(config.production)) return fail(409, "Lingkungan pembayaran berbeda.");
  try {
    if (provider === "xendit") {
      const xConfig = config as NonNullable<ReturnType<typeof xenditConfig>>;
      const result = intent.transaction_id
        ? await xenditVirtualAccountStatus(xConfig, intent.transaction_id, order, Number(intent.amount))
        : await findXenditVirtualAccountByReference(xConfig, order, Number(intent.amount));
      return result ? publicIntent(await apply(intent, result)) : publicIntent(intent);
    }
    if (!isMidtransVaBank(intent.bank)) return fail(409, "Bank tidak sesuai dengan Midtrans.");
    const result = await virtualAccountStatus(config as NonNullable<ReturnType<typeof midtransConfig>>, order, Number(intent.amount), intent.bank);
    return publicIntent(await apply(intent, result));
  } catch (error) {
    if (error instanceof SupabaseFinanceError) throw error;
    return fail(503, "Status pembayaran belum dapat diperiksa.");
  }
}
export async function receiveMidtransNotification(payload: Record<string, unknown>) {
  if (!midtransConfigs().length) return fail(503, "Gateway Midtrans belum dikonfigurasi.");
  const config = midtransNotificationConfig(payload);
  if (!config) return fail(401, "Notifikasi tidak valid.");
  const intent = await findIntent(String(payload.order_id), config.tenantId);
  if (intent.provider !== "midtrans" || intent.tenant_id.toLowerCase() !== config.tenantId.toLowerCase() || intent.environment !== environment(config.production) || !isMidtransVaBank(intent.bank))
    return fail(409, "Lingkungan pembayaran berbeda.");
  try { await apply(intent, await virtualAccountStatus(config, intent.order_id, Number(intent.amount), intent.bank)); }
  catch (error) { if (error instanceof SupabaseFinanceError) throw error; return fail(503, "Notifikasi belum dapat diproses."); }
}
export async function receiveXenditNotification(token: unknown, payload: Record<string, unknown>) {
  if (!xenditConfigs().length) return fail(503, "Gateway Xendit belum dikonfigurasi.");
  const config = xenditNotificationConfig(token);
  if (!config) return fail(401, "Notifikasi tidak valid.");
  const data = payload.data && typeof payload.data === "object" && !Array.isArray(payload.data) ? payload.data as Record<string, unknown> : payload;
  const reference = typeof data.reference_id === "string" ? data.reference_id : "";
  const requestId = typeof data.payment_request_id === "string" ? data.payment_request_id : typeof data.id === "string" ? data.id : "";
  const intent = reference ? await findIntent(reference, config.tenantId) : requestId ? await findXenditIntentById(config.tenantId, requestId) : null;
  if (!intent) return fail(404, "Pembayaran tidak ditemukan.");
  if (intent.provider !== "xendit" || intent.tenant_id.toLowerCase() !== config.tenantId.toLowerCase() || intent.bank !== "bsi" || intent.environment !== environment(config.production))
    return fail(409, "Identitas pembayaran berbeda.");
  const id = intent.transaction_id || requestId;
  if (!id) return fail(400, "Identitas pembayaran tidak valid.");
  try { await apply(intent, await xenditVirtualAccountStatus(config, id, intent.order_id, Number(intent.amount))); }
  catch (error) { if (error instanceof SupabaseFinanceError) throw error; return fail(503, "Notifikasi belum dapat diproses."); }
}

type GatewayCheck = { order_id: string; amount: number | string; bank: MidtransVaBank; lease: string };
type XenditGatewayCheck = { order_id: string; amount: number | string; transaction_id: string; lease: string };
/** Recheck Midtrans orders only. A lost notification never triggers a new charge. */
async function reconcileTenantGatewayPayments(config: NonNullable<ReturnType<typeof midtransConfig>>) {
  const checks = await financeGatewayRest("/rest/v1/rpc/claim_finance_gateway_checks", { method: "POST", signal: AbortSignal.timeout(20000),
    body: JSON.stringify({ t: config.tenantId, env: environment(config.production) }) }) as GatewayCheck[];
  if (!Array.isArray(checks)) throw new Error("Antrean pemeriksaan pembayaran tidak valid.");
  const results = await Promise.all(checks.map(async check => {
    let verified: Awaited<ReturnType<typeof virtualAccountStatus>> | null = null;
    try { verified = await virtualAccountStatus(config, check.order_id, Number(check.amount), check.bank); } catch { /* Retry with database-managed backoff. */ }
    try {
      const result = await financeGatewayRest("/rest/v1/rpc/finish_finance_gateway_check", { method: "POST", signal: AbortSignal.timeout(20000),
        body: JSON.stringify({ p_order: check.order_id, p_lease: check.lease, p_state: verified?.state ?? null,
          p_amount: Number(check.amount), p_bank: check.bank, p_env: environment(config.production),
          p_va: verified?.virtualAccount ?? null, p_transaction: verified?.transactionId ?? null }) });
      return result === true && verified !== null;
    } catch { return false; }
  }));
  return { claimed: checks.length, completed: results.filter(Boolean).length, failed: results.filter(x => !x).length };
}
async function reconcileTenantXenditPayments(config: NonNullable<ReturnType<typeof xenditConfig>>) {
  const checks = await financeGatewayRest("/rest/v1/rpc/claim_finance_xendit_checks", { method: "POST", signal: AbortSignal.timeout(20000),
    body: JSON.stringify({ t: config.tenantId, env: environment(config.production) }) }) as XenditGatewayCheck[];
  if (!Array.isArray(checks)) throw new Error("Antrean pemeriksaan Xendit tidak valid.");
  const results = await Promise.all(checks.map(async check => {
    let verified: Awaited<ReturnType<typeof xenditVirtualAccountStatus>> | null = null;
    try { verified = await xenditVirtualAccountStatus(config, check.transaction_id, check.order_id, Number(check.amount)); } catch { /* Retry with database-managed backoff. */ }
    try {
      const result = await financeGatewayRest("/rest/v1/rpc/finish_finance_xendit_check", { method: "POST", signal: AbortSignal.timeout(20000),
        body: JSON.stringify({ p_order: check.order_id, p_lease: check.lease, p_state: verified?.state ?? null,
          p_amount: Number(check.amount), p_env: environment(config.production), p_va: verified?.virtualAccount ?? null,
          p_transaction: verified?.transactionId ?? check.transaction_id }) });
      return result === true && verified !== null;
    } catch { return false; }
  }));
  return { claimed: checks.length, completed: results.filter(Boolean).length, failed: results.filter(x => !x).length };
}
let nextTenant = 0;
let nextXenditTenant = 0;
/** Bound work per pass and rotate Midtrans tenants so one tenant cannot starve others. */
export async function reconcileDueGatewayPayments() {
  const configs = midtransConfigs();
  const xendit = xenditConfigs();
  const tasks: Array<() => Promise<{ claimed: number; completed: number; failed: number }>> = [];
  if (configs.length) {
    const count = Math.min(4, configs.length);
    const batch = Array.from({ length: count }, (_, i) => configs[(nextTenant + i) % configs.length]);
    nextTenant = (nextTenant + count) % configs.length;
    tasks.push(...batch.map(config => () => reconcileTenantGatewayPayments(config)));
  }
  if (xendit.length) {
    const count = Math.min(4, xendit.length);
    const batch = Array.from({ length: count }, (_, i) => xendit[(nextXenditTenant + i) % xendit.length]);
    nextXenditTenant = (nextXenditTenant + count) % xendit.length;
    tasks.push(...batch.map(config => () => reconcileTenantXenditPayments(config)));
  }
  if (!tasks.length) return { claimed: 0, completed: 0, failed: 0 };
  const results = await Promise.allSettled(tasks.map(task => task()));
  return results.reduce((total, result) => {
    if (result.status === "fulfilled") { total.claimed += result.value.claimed; total.completed += result.value.completed; total.failed += result.value.failed; }
    else total.failed++;
    return total;
  }, { claimed: 0, completed: 0, failed: 0 });
}
