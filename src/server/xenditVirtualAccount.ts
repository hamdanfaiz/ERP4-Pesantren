import { timingSafeEqual } from "node:crypto";
import { type GatewayState } from "../lib/paymentGateway";

export type XenditConfig = {
  production: boolean;
  secretKey: string;
  callbackToken: string;
  tenantId: string;
  displayName: string;
};

export type XenditPaymentStatus = {
  order: string;
  amount: number;
  bank: "bsi";
  state: GatewayState;
  virtualAccount: string | null;
  transactionId: string;
};

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const orderPattern = /^ERP4-[0-9a-f]{32}$/;

function secretString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length >= 8 && value.length <= 1000;
}

export function xenditConfigs(): XenditConfig[] {
  if (process.env.XENDIT_ENABLED !== "true") return [];
  const raw = process.env.XENDIT_TENANT_CONFIGS_JSON?.trim();
  if (!raw) return [];
  let rows: unknown;
  try { rows = JSON.parse(raw); } catch { return []; }
  if (!Array.isArray(rows) || rows.length < 1 || rows.length > 50) return [];
  const configs: XenditConfig[] = [];
  for (const value of rows) {
    if (!value || typeof value !== "object" || Array.isArray(value)) return [];
    const row = value as Record<string, unknown>;
    if (typeof row.production !== "boolean" || !secretString(row.secretKey) || !secretString(row.callbackToken) ||
        typeof row.tenantId !== "string" || !uuidPattern.test(row.tenantId.trim()) ||
        typeof row.displayName !== "string" || row.displayName.trim().length < 2 || row.displayName.trim().length > 100) return [];
    const requiredKeyPrefix = row.production ? "xnd_production_" : "xnd_development_";
    if (!row.secretKey.trim().startsWith(requiredKeyPrefix)) return [];
    const config = {
      production: row.production,
      secretKey: row.secretKey.trim(),
      callbackToken: row.callbackToken.trim(),
      tenantId: row.tenantId.trim().toLowerCase(),
      displayName: row.displayName.trim(),
    };
    if ((config.production && process.env.XENDIT_ALLOW_PRODUCTION !== "true") ||
        configs.some(existing => existing.tenantId === config.tenantId || existing.secretKey === config.secretKey ||
          existing.callbackToken === config.callbackToken)) return [];
    configs.push(config);
  }
  return configs;
}

export function xenditConfig(tenantId?: string): XenditConfig | null {
  const configs = xenditConfigs();
  if (tenantId) return configs.find(config => config.tenantId === tenantId.toLowerCase()) || null;
  return configs.length === 1 ? configs[0] : null;
}

export function xenditNotificationConfig(token: unknown): XenditConfig | null {
  if (typeof token !== "string" || !token) return null;
  const supplied = Buffer.from(token, "utf8");
  const matches = xenditConfigs().filter(config => {
    const expected = Buffer.from(config.callbackToken, "utf8");
    return supplied.length === expected.length && timingSafeEqual(supplied, expected);
  });
  return matches.length === 1 ? matches[0] : null;
}

function endpoint(config: XenditConfig) {
  // Xendit uses the same host for test and live API keys; the keys isolate environments.
  return "https://api.xendit.co/v3/payment_requests";
}

async function request(config: XenditConfig, path: string, method: "GET" | "POST", body?: unknown): Promise<Record<string, unknown>> {
  const response = await fetch(endpoint(config) + path, {
    method,
    redirect: "error",
    signal: AbortSignal.timeout(20000),
    headers: {
      Authorization: "Basic " + Buffer.from(config.secretKey + ":").toString("base64"),
      Accept: "application/json",
      "Content-Type": "application/json",
      "api-version": "2024-11-11",
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const result: unknown = await response.json().catch(() => null);
  if (!response.ok || !result || typeof result !== "object" || Array.isArray(result)) {
    throw new Error("Permintaan ke penyedia pembayaran belum berhasil.");
  }
  return result as Record<string, unknown>;
}

function paymentState(status: unknown): GatewayState {
  switch (status) {
    case "ACCEPTING_PAYMENTS": case "REQUIRES_ACTION": case "PENDING": return "pending";
    case "SUCCEEDED": return "settled";
    case "EXPIRED": return "expired";
    case "CANCELED": case "FAILED": return "failed";
    default: return "review";
  }
}

export function validateXenditPaymentRequest(value: Record<string, unknown>, order: string, amount: number): XenditPaymentStatus {
  const paymentRequestId = value.payment_request_id ?? value.id;
  const requestAmount = Number(value.request_amount ?? value.amount);
  const channel = value.channel_code;
  const actions = Array.isArray(value.actions) ? value.actions : [];
  const vaAction = actions.find(action => Boolean(action && typeof action === "object" &&
    (action as Record<string, unknown>).descriptor === "VIRTUAL_ACCOUNT_NUMBER" &&
    typeof (action as Record<string, unknown>).value === "string"));
  const virtualAccount = vaAction ? String((vaAction as Record<string, unknown>).value) : null;
  const state = paymentState(value.status);
  if (!orderPattern.test(order) || value.reference_id !== order || !Number.isSafeInteger(amount) || amount < 1 || amount > 50_000_000_000 ||
      !Number.isSafeInteger(requestAmount) || requestAmount !== amount || value.currency !== "IDR" ||
      channel !== "BSI_VIRTUAL_ACCOUNT" || typeof paymentRequestId !== "string" ||
      !/^pr-[A-Za-z0-9-]{8,100}$/.test(paymentRequestId) ||
      (virtualAccount !== null && !/^\d{5,32}$/.test(virtualAccount)) ||
      (state === "pending" && virtualAccount === null)) {
    throw new Error("Respons pembayaran tidak sesuai dengan permintaan.");
  }
  return { order, amount, bank: "bsi", state, virtualAccount, transactionId: paymentRequestId };
}

async function findExisting(config: XenditConfig, order: string, amount: number): Promise<XenditPaymentStatus | null> {
  const query = new URLSearchParams({ reference_id: order, limit: "2" });
  const list = await request(config, "?" + query, "GET");
  if (!Array.isArray(list.data)) throw new Error("Respons daftar pembayaran tidak valid.");
  if (list.data.length > 1) throw new Error("Referensi pembayaran ganda perlu ditinjau.");
  if (!list.data.length) return null;
  const row = list.data[0];
  if (!row || typeof row !== "object" || Array.isArray(row)) throw new Error("Respons daftar pembayaran tidak valid.");
  const id = (row as Record<string, unknown>).payment_request_id ?? (row as Record<string, unknown>).id;
  if (typeof id !== "string" || !/^pr-[A-Za-z0-9-]{8,100}$/.test(id)) throw new Error("Identitas pembayaran tidak valid.");
  return validateXenditPaymentRequest(await request(config, "/" + encodeURIComponent(id), "GET"), order, amount);
}

export async function findXenditVirtualAccountByReference(config: XenditConfig, order: string, amount: number) {
  if (!orderPattern.test(order) || !Number.isSafeInteger(amount) || amount < 1 || amount > 50_000_000_000) throw new Error("Permintaan pembayaran tidak valid.");
  return findExisting(config, order, amount);
}

export async function xenditVirtualAccountStatus(config: XenditConfig, paymentRequestId: string, order: string, amount: number) {
  if (!/^pr-[A-Za-z0-9-]{8,100}$/.test(paymentRequestId)) throw new Error("Identitas pembayaran tidak valid.");
  return validateXenditPaymentRequest(await request(config, "/" + encodeURIComponent(paymentRequestId), "GET"), order, amount);
}

export async function ensureXenditVirtualAccount(config: XenditConfig, order: string, amount: number) {
  if (!orderPattern.test(order) || !Number.isSafeInteger(amount) || amount < 1 || amount > 50_000_000_000) throw new Error("Permintaan pembayaran tidak valid.");
  const existing = await findExisting(config, order, amount);
  if (existing) return existing;
  const body = {
    reference_id: order,
    type: "PAY",
    country: "ID",
    currency: "IDR",
    request_amount: amount,
    capture_method: "AUTOMATIC",
    channel_code: "BSI_VIRTUAL_ACCOUNT",
    channel_properties: {
      display_name: config.displayName,
      expires_at: new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString(),
    },
    description: "Pembayaran tagihan ERP4 Pesantren",
  };
  const created = await request(config, "", "POST", body);
  return validateXenditPaymentRequest(created, order, amount);
}
