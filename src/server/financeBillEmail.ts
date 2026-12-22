import { financeGatewayRest, SupabaseFinanceError } from "./supabaseFinance";
import { billReminderStatusLabels } from "../lib/billReminderStatus";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Rpc = (path: string, init?: RequestInit) => Promise<any>;

export function billEmailConfig(env: NodeJS.ProcessEnv = process.env) {
  if (env.BILL_EMAIL_ENABLED !== "true") return null;
  const key = String(env.RESEND_API_KEY || "").trim(), from = String(env.BILL_EMAIL_FROM || "").trim();
  const tenants = [...new Set(String(env.BILL_EMAIL_TENANTS || "").split(",").map(s => s.trim().toLowerCase()).filter(Boolean))];
  if (!key || !from || /[\r\n]/.test(from) || !tenants.length || tenants.some(t => !uuid.test(t))) return null;
  return { key, from, tenants };
}

function rpcWith(rpc: Rpc, name: string, body: Record<string, unknown>) {
  return rpc("/rest/v1/rpc/" + name, { method: "POST", body: JSON.stringify(body) });
}

export async function billEmailList(tenant: string, actor: string, role: string) {
  return rpcWith(financeGatewayRest, "finance_bill_email_list", { t: tenant, a: actor, r: role });
}
export async function billEmailHistory(tenant: string, actor: string, role: string, query: {
  at?: unknown; id?: unknown; status?: unknown;
}, rpc: Rpc = financeGatewayRest) {
  const { at, id, status } = query;
  const hasAt = at != null, hasId = id != null;
  if (hasAt !== hasId || (hasAt && (typeof at !== "string" ||
      !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,6})?(?:Z|[+-]\d\d:\d\d)$/.test(at) ||
      !Number.isFinite(Date.parse(at)) || typeof id !== "string" || !uuid.test(id))) ||
      (status != null && (typeof status !== "string" || !Object.prototype.hasOwnProperty.call(billReminderStatusLabels, status))))
    throw new SupabaseFinanceError(400, "Filter riwayat pengingat tidak valid.");
  return rpcWith(rpc, "finance_bill_email_history", { t: tenant, a: actor, r: role,
    before_at: at ?? null, before_id: id ?? null, filter_status: status ?? null });
}
export async function scheduleBillEmail(tenant: string, actor: string, role: string, bill: unknown, when: unknown) {
  if (!billEmailConfig()?.tenants.includes(tenant.toLowerCase())) throw new SupabaseFinanceError(503, "Pengiriman email belum diaktifkan untuk pesantren ini.");
  if (typeof bill !== "string" || !uuid.test(bill) || typeof when !== "string" || !Number.isFinite(Date.parse(when)))
    throw new SupabaseFinanceError(400, "Jadwal pengingat tidak valid.");
  return rpcWith(financeGatewayRest, "schedule_finance_bill_email", { t: tenant, a: actor, r: role, b: bill, when_at: when });
}
export async function cancelBillEmail(tenant: string, actor: string, role: string, id: unknown) {
  if (typeof id !== "string" || !uuid.test(id)) throw new SupabaseFinanceError(400, "Pengingat tidak valid.");
  return rpcWith(financeGatewayRest, "cancel_finance_bill_email", { t: tenant, a: actor, r: role, j: id });
}
export async function scheduleBillEmailSeries(tenant: string, actor: string, role: string,
  bills: unknown, when: unknown, step: unknown, count: unknown) {
  if (!billEmailConfig()?.tenants.includes(tenant.toLowerCase())) throw new SupabaseFinanceError(503, "Pengiriman email belum diaktifkan untuk pesantren ini.");
  if (!Array.isArray(bills) || bills.length < 1 || bills.length > 50 ||
    bills.some(b => typeof b !== "string" || !uuid.test(b)) || new Set(bills.map(b => b.toLowerCase())).size !== bills.length ||
    typeof when !== "string" || !Number.isFinite(Date.parse(when)) ||
    !Number.isInteger(step) || ![7, 14, 21].includes(step as number) ||
    !Number.isInteger(count) || (count as number) < 1 || (count as number) > 4)
    throw new SupabaseFinanceError(400, "Jadwal pengingat berulang tidak valid.");
  return rpcWith(financeGatewayRest, "schedule_finance_bill_email_series",
    { t: tenant, a: actor, r: role, bills, when_at: when, step_days: step, repeat_count: count });
}
export async function cancelBillEmailSeries(tenant: string, actor: string, role: string, id: unknown) {
  if (typeof id !== "string" || !uuid.test(id)) throw new SupabaseFinanceError(400, "Rangkaian pengingat tidak valid.");
  return rpcWith(financeGatewayRest, "cancel_finance_bill_email_series", { t: tenant, a: actor, r: role, s: id });
}

// Provider acceptance is recorded only after a successful response. An ambiguous
// response is retried with the same key while the database's 23-hour window holds.
export async function deliverBillEmail(
  config: NonNullable<ReturnType<typeof billEmailConfig>>, job: { id: string; email: string },
  send: typeof fetch = fetch,
): Promise<{ outcome: "sent" | "retry" | "failed" | "review"; provider: string | null }> {
  if (!uuid.test(job.id) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(job.email)) return { outcome: "review", provider: null };
  try {
    const response = await send("https://api.resend.com/emails", {
      method: "POST", headers: { Authorization: "Bearer " + config.key, "Content-Type": "application/json",
        "Idempotency-Key": "erp4-bill-reminder/" + job.id },
      body: JSON.stringify({ from: config.from, to: [job.email], subject: "Pengingat tagihan pesantren",
        text: "Ada tagihan yang perlu diperiksa. Silakan masuk ke portal Wali Santri untuk melihat rincian terbaru." }),
      signal: AbortSignal.timeout(15000),
    });
    if (response.ok) {
      const result = await response.json() as { id?: unknown };
      return typeof result.id === "string" && result.id.length <= 180
        ? { outcome: "sent", provider: result.id } : { outcome: "retry", provider: null };
    }
    return { outcome: response.status === 409 ? "review" : response.status === 429 || response.status >= 500
      ? "retry" : "failed", provider: null };
  } catch { return { outcome: "retry", provider: null }; }
}

export async function dispatchBillEmails(rpc: Rpc = financeGatewayRest, send: typeof fetch = fetch) {
  const config = billEmailConfig();
  if (!config) return;
  for (let i = 0; i < 10; i++) {
    const job = await rpcWith(rpc, "claim_finance_bill_email", { tenants: config.tenants });
    if (!job) return;
    if (!uuid.test(String(job.id)) || !uuid.test(String(job.lease)) || typeof job.email !== "string")
      throw new Error("Antrean pengingat tidak valid.");
    const result = await deliverBillEmail(config, job, send);
    await rpcWith(rpc, "finish_finance_bill_email", { j: job.id, l: job.lease, ...result });
  }
}
