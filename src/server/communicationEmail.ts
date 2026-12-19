import { isRolePermissionAllowed, type UserRole } from "../rbac";
import { getUserProfile } from "./identityStore";
import { financeGatewayRest } from "./supabaseFinance";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Rpc = (path: string, init?: RequestInit) => Promise<any>;

export function communicationEmailConfig(env: NodeJS.ProcessEnv = process.env) {
  if (env.COMMUNICATION_EMAIL_ENABLED !== "true") return null;
  const key = (env.RESEND_API_KEY || "").trim();
  const from = (env.COMMUNICATION_EMAIL_FROM || "").trim();
  const tenants = [...new Set((env.COMMUNICATION_EMAIL_TENANTS || "").split(",").map(s => s.trim().toLowerCase()).filter(Boolean))];
  if (!key || !from || /[\r\n]/.test(from) || !tenants.length || tenants.some(t => !uuid.test(t))) return null;
  return { key, from, tenants };
}

export async function deliverCommunicationEmail(config: NonNullable<ReturnType<typeof communicationEmailConfig>>,
  job: { id: string; email: string }, send: typeof fetch = fetch) {
  if (!uuid.test(job.id) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(job.email)) return { outcome: "review" as const, provider: null };
  try {
    const response = await send("https://api.resend.com/emails", {
      method: "POST", headers: { Authorization: "Bearer " + config.key, "Content-Type": "application/json",
        "Idempotency-Key": "erp4-announcement/" + job.id },
      body: JSON.stringify({ from: config.from, to: [job.email], subject: "Pengumuman pesantren",
        text: "Ada pengumuman baru. Silakan masuk ke portal pesantren untuk melihat rinciannya." }),
      signal: AbortSignal.timeout(15000),
    });
    if (response.ok) {
      const result = await response.json() as { id?: unknown };
      return typeof result.id === "string" && result.id.length > 0 && result.id.length <= 180
        ? { outcome: "sent" as const, provider: result.id } : { outcome: "retry" as const, provider: null };
    }
    return { outcome: response.status === 409 ? "review" as const : response.status === 429 || response.status >= 500
      ? "retry" as const : "failed" as const, provider: null };
  } catch { return { outcome: "retry" as const, provider: null }; }
}

export async function dispatchCommunicationEmails(rpc: Rpc = financeGatewayRest, send: typeof fetch = fetch,
  loadActor = getUserProfile) {
  const config = communicationEmailConfig();
  if (!config) return;
  const call = (name: string, body: Record<string, unknown>) =>
    rpc("/rest/v1/rpc/" + name, { method: "POST", body: JSON.stringify(body) });
  for (let i = 0; i < 10; i++) {
    const job = await call("claim_communication_email", { tenants: config.tenants });
    if (!job) return;
    if (!uuid.test(String(job.id)) || !uuid.test(String(job.lease)) || !uuid.test(String(job.publisher))
      || !config.tenants.includes(String(job.tenant)) || typeof job.email !== "string") throw new Error("Antrean email tidak valid.");
    // A temporary identity service failure leaves the lease to expire for retry.
    const actor = await loadActor(job.publisher);
    const authorized = actor && actor.status === "active" && actor.tenantId === job.tenant
      && isRolePermissionAllowed(actor.role as UserRole, "communication.tab.announcements", actor.modulePermissions)
      && isRolePermissionAllowed(actor.role as UserRole, "communication.action.publish-announcement", actor.modulePermissions)
      && isRolePermissionAllowed(actor.role as UserRole, "communication.action.send-announcement-email", actor.modulePermissions);
    const result = authorized ? await deliverCommunicationEmail(config, job, send) : { outcome: "cancelled", provider: null };
    await call("finish_communication_email", { j: job.id, l: job.lease, ...result });
  }
}
