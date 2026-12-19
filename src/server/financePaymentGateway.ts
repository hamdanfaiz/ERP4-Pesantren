import { isVaBank, type VaBank } from "../lib/paymentGateway";
import { financeGatewayRest, SupabaseFinanceError } from "./supabaseFinance";
import { ensureVirtualAccount, midtransConfig, midtransConfigs, midtransNotificationConfig, virtualAccountStatus } from "./midtransVirtualAccount";

type Intent = { id: string; tenant_id: string; bill_id: string; order_id: string; environment: string;
  bank: VaBank; amount: number | string; state: string; virtual_account: string | null;
  last_checked_at?: string | null; check_failures?: number };
const uuid = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const fail = (status: number, message: string): never => { throw new SupabaseFinanceError(status, message); };
function configuration(tenant: string) {
  if (!midtransConfigs().length) return fail(503, "Gateway pembayaran belum diaktifkan.");
  return midtransConfig(tenant) || fail(403, "Gateway pembayaran tidak tersedia untuk tenant ini.");
}
function environment(production: boolean) { return production ? "production" : "sandbox"; }
function publicIntent(i: Intent) {
  return { id: i.id, billId: i.bill_id, orderId: i.order_id, bank: i.bank, amount: Number(i.amount),
    state: i.state, virtualAccount: i.virtual_account, environment: i.environment,
    lastCheckedAt: i.last_checked_at ?? null, checkFailures: i.check_failures ?? 0 };
}
async function rpc(name: string, args: Record<string, unknown>): Promise<Intent> {
  return financeGatewayRest("/rest/v1/rpc/" + name, { method: "POST", body: JSON.stringify(args) });
}
async function findIntent(order: string, tenant?: string): Promise<Intent> {
  if (!/^ERP4-[0-9a-f]{32}$/.test(order)) return fail(400, "Nomor pembayaran tidak valid.");
  const query = new URLSearchParams({ select: "id,tenant_id,bill_id,order_id,environment,bank,amount,state,virtual_account,last_checked_at,check_failures",
    order_id: "eq." + order, limit: "1" });
  if (tenant) query.set("tenant_id", "eq." + tenant);
  const rows = await financeGatewayRest("/rest/v1/finance_gateway_intents?" + query);
  if (!Array.isArray(rows) || !rows[0]) return fail(404, "Pembayaran tidak ditemukan.");
  return rows[0];
}
async function apply(i: Intent, result: Awaited<ReturnType<typeof virtualAccountStatus>>) {
  return rpc("apply_finance_gateway_status", { p_order: i.order_id, p_amount: result.amount, p_bank: result.bank,
    p_env: i.environment, p_state: result.state, p_va: result.virtualAccount, p_transaction: result.transactionId });
}
export function gatewayAvailability(tenant: string) {
  const config = midtransConfig(tenant);
  return { enabled: !!config, environment: config ? environment(config.production) : null };
}
export async function listGatewayPayments(tenant: string) {
  const config = configuration(tenant);
  const query = new URLSearchParams({ select: "id,tenant_id,bill_id,order_id,environment,bank,amount,state,virtual_account",
    tenant_id: "eq." + tenant, environment: "eq." + environment(config.production), order: "created_at.desc,id.desc", limit: "100" });
  const rows = await financeGatewayRest("/rest/v1/finance_gateway_intents?" + query);
  return Array.isArray(rows) ? (rows as Intent[]).map(publicIntent) : [];
}
export async function createGatewayPayment(tenant: string, actor: string, role: string, bill: unknown, bank: unknown) {
  const config = configuration(tenant);
  if (!uuid(bill) || !isVaBank(bank)) return fail(400, "Tagihan atau bank tidak valid.");
  const expectedRole = role === "Admin" ? "admin" : role === "SuperAdmin" ? "super_admin" : "";
  if (!expectedRole) return fail(403, "Akses gateway ditolak.");
  const intent = await rpc("reserve_finance_gateway_intent", { t: tenant, a: actor, r: expectedRole, b: bill,
    p_bank: bank, env: environment(config.production) });
  const amount = Number(intent.amount);
  try {
    const result = await ensureVirtualAccount(config, intent.order_id, amount, intent.bank);
    return publicIntent(await apply(intent, result));
  } catch (error) {
    if (error instanceof SupabaseFinanceError) throw error;
    return fail(503, "Status pembayaran belum dapat dipastikan. Coba lagi dengan tagihan dan bank yang sama.");
  }
}
export async function refreshGatewayPayment(tenant: string, order: string) {
  const config = configuration(tenant);
  const intent = await findIntent(order, tenant);
  if (intent.environment !== environment(config.production)) return fail(409, "Lingkungan pembayaran berbeda.");
  try { return publicIntent(await apply(intent, await virtualAccountStatus(config, order, Number(intent.amount), intent.bank))); }
  catch (error) {
    if (error instanceof SupabaseFinanceError) throw error;
    return fail(503, "Status pembayaran belum dapat diperiksa.");
  }
}
export async function receiveMidtransNotification(payload: Record<string, unknown>) {
  if (!midtransConfigs().length) return fail(503, "Gateway pembayaran belum diaktifkan.");
  const config = midtransNotificationConfig(payload);
  if (!config) return fail(401, "Notifikasi tidak valid.");
  const intent = await findIntent(String(payload.order_id), config.tenantId);
  if (intent.tenant_id.toLowerCase() !== config.tenantId.toLowerCase() || intent.environment !== environment(config.production)) return fail(409, "Lingkungan pembayaran berbeda.");
  try {
    const verified = await virtualAccountStatus(config, intent.order_id, Number(intent.amount), intent.bank);
    await apply(intent, verified);
  } catch (error) {
    if (error instanceof SupabaseFinanceError) throw error;
    return fail(503, "Notifikasi belum dapat diproses.");
  }
}

type GatewayCheck = { order_id: string; amount: number | string; bank: VaBank; lease: string };

/** Recheck existing orders only. A lost notification never triggers a new charge. */
async function reconcileTenantGatewayPayments(config: NonNullable<ReturnType<typeof midtransConfig>>) {
  const checks = await financeGatewayRest("/rest/v1/rpc/claim_finance_gateway_checks", { method: "POST", signal: AbortSignal.timeout(20000),
    body: JSON.stringify({ t: config.tenantId, env: environment(config.production) }) }) as GatewayCheck[];
  if (!Array.isArray(checks)) throw new Error("Antrean pemeriksaan pembayaran tidak valid.");
  const results = await Promise.all(checks.map(async check => {
    let verified: Awaited<ReturnType<typeof virtualAccountStatus>> | null = null;
    try { verified = await virtualAccountStatus(config, check.order_id, Number(check.amount), check.bank); }
    catch { /* Retry later with database-managed backoff. */ }
    try {
      const result = await financeGatewayRest("/rest/v1/rpc/finish_finance_gateway_check", { method: "POST", signal: AbortSignal.timeout(20000),
        body: JSON.stringify({ p_order: check.order_id, p_lease: check.lease, p_state: verified?.state ?? null,
          p_amount: Number(check.amount), p_bank: check.bank, p_env: environment(config.production),
          p_va: verified?.virtualAccount ?? null, p_transaction: verified?.transactionId ?? null }) });
      return result === true && verified !== null;
    } catch { return false; } // An expired lease can be reclaimed by another worker.
  }));
  return { claimed: checks.length, completed: results.filter(Boolean).length, failed: results.filter(x => !x).length };
}

let nextTenant = 0;
/** Bound work per pass and rotate tenants so an empty or busy tenant cannot starve others. */
export async function reconcileDueGatewayPayments() {
  const configs = midtransConfigs();
  if (!configs.length) return { claimed: 0, completed: 0, failed: 0 };
  const count = Math.min(4, configs.length);
  const batch = Array.from({ length: count }, (_, i) => configs[(nextTenant + i) % configs.length]);
  nextTenant = (nextTenant + count) % configs.length;
  const results = await Promise.allSettled(batch.map(reconcileTenantGatewayPayments));
  return results.reduce((total, result) => {
    if (result.status === "fulfilled") {
      total.claimed += result.value.claimed; total.completed += result.value.completed; total.failed += result.value.failed;
    } else total.failed++;
    return total;
  }, { claimed: 0, completed: 0, failed: 0 });
}
