import { createHash, timingSafeEqual } from "node:crypto";
import { isMidtransVaBank, midtransState, type MidtransVaBank } from "../lib/paymentGateway";

export type MidtransConfig = { production: boolean; serverKey: string; signatureKey: string; tenantId: string; merchantId: string };

export function midtransConfigs(): MidtransConfig[] {
  if (process.env.MIDTRANS_ENABLED !== "true") return [];
  const json = process.env.MIDTRANS_TENANT_CONFIGS_JSON?.trim();
  let rows: unknown;
  if (json) {
    try { rows = JSON.parse(json); } catch { return []; }
  } else {
    rows = [{ serverKey: process.env.MIDTRANS_SERVER_KEY, signatureKey: process.env.MIDTRANS_SIGNATURE_SECRET_KEY,
      tenantId: process.env.MIDTRANS_TENANT_ID, merchantId: process.env.MIDTRANS_MERCHANT_ID,
      production: process.env.MIDTRANS_IS_PRODUCTION === "true" }];
  }
  if (!Array.isArray(rows) || !rows.length || rows.length > 50) return [];
  const configs: MidtransConfig[] = [];
  for (const row of rows) {
    if (!row || typeof row !== "object" || typeof row.production !== "boolean"
      || ![row.serverKey, row.signatureKey, row.tenantId, row.merchantId].every(v => typeof v === "string" && v.trim())) return [];
    const { production } = row;
    const serverKey = row.serverKey.trim(), signatureKey = row.signatureKey.trim();
    const tenantId = row.tenantId.trim().toLowerCase(), merchantId = row.merchantId.trim();
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(tenantId)
      || (production && process.env.MIDTRANS_ALLOW_PRODUCTION !== "true")
      || configs.some(c => c.tenantId === tenantId || c.merchantId === merchantId || c.signatureKey === signatureKey)) return [];
    configs.push({ production, serverKey, signatureKey, tenantId, merchantId });
  }
  return configs;
}

export function midtransConfig(tenantId?: string): MidtransConfig | null {
  const configs = midtransConfigs();
  if (tenantId) return configs.find(c => c.tenantId === tenantId.toLowerCase()) || null;
  return configs.length === 1 ? configs[0] : null;
}

export function midtransNotificationConfig(payload: Record<string, unknown>): MidtransConfig | null {
  const matches = midtransConfigs().filter(c => verifyMidtransSignature(payload, c.signatureKey));
  return matches.length === 1 ? matches[0] : null;
}

function orderValid(order: string) { return /^[A-Za-z0-9_-]{1,50}$/.test(order); }
function endpoint(config: MidtransConfig) {
  return config.production ? "https://api.midtrans.com" : "https://api.sandbox.midtrans.com";
}

class MidtransNotFound extends Error {}
async function request(config: MidtransConfig, path: string, body?: unknown): Promise<any> {
  const response = await fetch(endpoint(config) + path, {
    method: body ? "POST" : "GET", redirect: "error", signal: AbortSignal.timeout(20000),
    headers: { Authorization: "Basic " + Buffer.from(config.serverKey + ":").toString("base64"),
      Accept: "application/json", "Content-Type": "application/json" },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const result = await response.json().catch(() => null);
  if (response.status === 404 || String(result?.status_code) === "404") throw new MidtransNotFound();
  if (!response.ok || !result) throw new Error("Permintaan ke penyedia pembayaran belum berhasil.");
  return result;
}

export async function chargeVirtualAccount(config: MidtransConfig, order: string, amount: number, bank: MidtransVaBank) {
  if (!orderValid(order) || !Number.isSafeInteger(amount) || amount < 1 || !isMidtransVaBank(bank))
    throw new Error("Permintaan pembayaran tidak valid.");
  const details = { order_id: order, gross_amount: amount };
  await request(config, "/v2/charge", bank === "permata"
    ? { payment_type: "permata", transaction_details: details }
    : { payment_type: "bank_transfer", transaction_details: details, bank_transfer: { bank } });
  // Charge responses can omit merchant_id. Read status using this merchant's
  // server key before exposing the VA or treating the payment as settled.
  return virtualAccountStatus(config, order, amount, bank);
}

export async function virtualAccountStatus(config: MidtransConfig, order: string, amount: number, bank: MidtransVaBank) {
  if (!orderValid(order) || !Number.isSafeInteger(amount) || amount < 1 || !isMidtransVaBank(bank))
    throw new Error("Permintaan pembayaran tidak valid.");
  const result = await request(config, "/v2/" + encodeURIComponent(order) + "/status");
  return validateVirtualAccountStatus(result, order, amount, bank, config.merchantId, { authenticatedStatus: true });
}

export async function ensureVirtualAccount(config: MidtransConfig, order: string, amount: number, bank: MidtransVaBank) {
  try { return await virtualAccountStatus(config, order, amount, bank); }
  catch (error) { if (!(error instanceof MidtransNotFound)) throw error; }
  try { return await chargeVirtualAccount(config, order, amount, bank); }
  catch (error) {
    // A concurrent request or lost charge response may already have created this order.
    try { return await virtualAccountStatus(config, order, amount, bank); }
    catch { throw error; }
  }
}

export function validateVirtualAccountStatus(value: any, order: string, amount: number, bank: MidtransVaBank, merchantId: string,
  options: { authenticatedStatus?: boolean } = {}) {
  const gross = String(value?.gross_amount ?? "");
  const va = Array.isArray(value?.va_numbers) ? value.va_numbers.find((item: any) => item?.bank === bank) : undefined;
  const bankTransfer = value?.bank_transfer;
  const declaredBank = bankTransfer?.bank || value?.bank;
  const permataNumber = value?.permata_va_number;
  const typeAllowed = value?.payment_type === "bank_transfer" || (bank === "permata" && value?.payment_type === "permata");
  if (permataNumber != null && bank !== "permata") throw new Error("Bank pembayaran tidak sesuai dengan permintaan.");
  if ((Array.isArray(value?.va_numbers) && !va) || (declaredBank && declaredBank !== bank))
    throw new Error("Bank pembayaran tidak sesuai dengan permintaan.");
  const number = String(va?.va_number || (bank === "permata" ? permataNumber || "" : "") ||
    (declaredBank === bank ? bankTransfer?.va_number || value?.va_number || value?.payment_code || "" : ""));
  const merchantMatches = value?.merchant_id === merchantId ||
    (options.authenticatedStatus === true && value?.merchant_id == null);
  if (!merchantId || !merchantMatches || value?.order_id !== order || !typeAllowed ||
      (value?.currency && value.currency !== "IDR") || !/^\d+(?:\.0+)?$/.test(gross) ||
      BigInt(gross.split(".")[0]) !== BigInt(amount) || (number && !/^\d{5,32}$/.test(number)))
    throw new Error("Respons pembayaran tidak sesuai dengan permintaan.");
  const state = midtransState(value.transaction_status, value.fraud_status);
  if ((state === "pending" || state === "settled") && !number)
    throw new Error("Identitas Virtual Account belum terverifikasi.");
  if (state === "settled" && (String(value.status_code) !== "200" || value.currency !== "IDR"))
    throw new Error("Status pelunasan belum terverifikasi.");
  return { order, amount, bank, state,
    virtualAccount: number || null, transactionId: typeof value.transaction_id === "string" ? value.transaction_id : null };
}

/** Verify the raw notification fields before requesting authoritative status from Midtrans. */
export function verifyMidtransSignature(payload: Record<string, unknown>, signatureKey: string) {
  const { order_id, status_code, gross_amount, signature_key } = payload;
  if (typeof order_id !== "string" || !orderValid(order_id) || typeof status_code !== "string" ||
      !/^\d{3}$/.test(status_code) || typeof gross_amount !== "string" || !/^\d+(?:\.\d+)?$/.test(gross_amount) ||
      typeof signature_key !== "string" || !/^[a-f0-9]{128}$/i.test(signature_key) || !signatureKey) return false;
  const expected = createHash("sha512").update(order_id + status_code + gross_amount + signatureKey).digest();
  return timingSafeEqual(expected, Buffer.from(signature_key, "hex"));
}
