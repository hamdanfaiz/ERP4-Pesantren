import { createHmac, timingSafeEqual } from "node:crypto";
import { financeGatewayRest } from "./supabaseFinance";

const states: Record<string, string> = {
  "email.delivered": "delivered", "email.delivery_delayed": "delayed", "email.bounced": "bounced",
  "email.complained": "complained", "email.failed": "failed", "email.suppressed": "suppressed",
};
type Rpc = (path: string, init?: RequestInit) => Promise<any>;

export function verifyBillEmailWebhook(raw: Buffer, headers: Record<string, unknown>, secret: string, now = Date.now()) {
  const id = headers["svix-id"], timestamp = headers["svix-timestamp"], signatures = headers["svix-signature"];
  if (!/^whsec_[A-Za-z0-9+/]+={0,2}$/.test(secret) || typeof id !== "string" || !/^[A-Za-z0-9_-]{1,200}$/.test(id)
    || typeof timestamp !== "string" || !/^\d{1,12}$/.test(timestamp) || Math.abs(now / 1000 - Number(timestamp)) > 300
    || typeof signatures !== "string" || signatures.length > 2000) return false;
  const key = Buffer.from(secret.slice(6), "base64");
  if (!key.length) return false;
  const expected = createHmac("sha256", key).update(id + "." + timestamp + ".").update(raw).digest();
  return signatures.split(/\s+/).some(signature => {
    if (!/^v1,[A-Za-z0-9+/]+={0,2}$/.test(signature)) return false;
    const actual = Buffer.from(signature.slice(3), "base64");
    return actual.length === expected.length && timingSafeEqual(actual, expected);
  });
}

export async function processBillEmailWebhook(raw: Buffer, headers: Record<string, unknown>, secret: string, tenants: string[],
  rpc: Rpc = financeGatewayRest, now = Date.now()): Promise<number> {
  if (!verifyBillEmailWebhook(raw, headers, secret, now)) return 401;
  let event: any;
  try { event = JSON.parse(raw.toString("utf8")); } catch { return 400; }
  if (!event || typeof event.type !== "string") return 400;
  const state = Object.prototype.hasOwnProperty.call(states, event.type) ? states[event.type] : undefined;
  if (!state) return 204;
  const provider = event.data?.email_id, at = event.created_at;
  if (typeof provider !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(provider)
    || typeof at !== "string" || !Number.isFinite(Date.parse(at)) || Date.parse(at) > now + 300000) return 400;
  const result = await rpc("/rest/v1/rpc/record_finance_bill_delivery_event", { method: "POST",
    body: JSON.stringify({ p_tenants: tenants, p_provider: provider, p_event_id: headers["svix-id"], p_state: state, p_at: at }) });
  // A receipt may arrive before the sending worker persists the provider ID.
  if (result !== true && now - Date.parse(at) < 300000) return 503;
  return 204;
}
