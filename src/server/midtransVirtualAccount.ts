import { createHash, timingSafeEqual } from "node:crypto";
import { isVaBank, midtransState, type VaBank } from "../lib/paymentGateway";

export type MidtransConfig = { production: boolean; serverKey: string; signatureKey: string; tenantId: string; merchantId: string };

export function midtransConfig(): MidtransConfig | null {
  if (process.env.MIDTRANS_ENABLED !== "true") return null;
  const serverKey = (process.env.MIDTRANS_SERVER_KEY || "").trim();
  const signatureKey = (process.env.MIDTRANS_SIGNATURE_SECRET_KEY || "").trim();
  const tenantId = (process.env.MIDTRANS_TENANT_ID || "").trim();
  const merchantId = (process.env.MIDTRANS_MERCHANT_ID || "").trim();
  if (!serverKey || !signatureKey || !merchantId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(tenantId)) return null;
  const production = process.env.MIDTRANS_IS_PRODUCTION === "true";
  if (production && process.env.MIDTRANS_ALLOW_PRODUCTION !== "true") return null;
  return { production, serverKey, signatureKey, tenantId, merchantId };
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

export async function chargeVirtualAccount(config: MidtransConfig, order: string, amount: number, bank: VaBank) {
  if (!orderValid(order) || !Number.isSafeInteger(amount) || amount < 1 || !isVaBank(bank))
    throw new Error("Permintaan pembayaran tidak valid.");
  const details = { order_id: order, gross_amount: amount };
  const result = await request(config, "/v2/charge", bank === "permata"
    ? { payment_type: "permata", transaction_details: details }
    : { payment_type: "bank_transfer", transaction_details: details, bank_transfer: { bank } });
  return validateVirtualAccountStatus(result, order, amount, bank, config.merchantId);
}

export async function virtualAccountStatus(config: MidtransConfig, order: string, amount: number, bank: VaBank) {
  if (!orderValid(order) || !Number.isSafeInteger(amount) || amount < 1 || !isVaBank(bank))
    throw new Error("Permintaan pembayaran tidak valid.");
  return validateVirtualAccountStatus(await request(config, "/v2/" + encodeURIComponent(order) + "/status"), order, amount, bank, config.merchantId);
}

export async function ensureVirtualAccount(config: MidtransConfig, order: string, amount: number, bank: VaBank) {
  try { return await virtualAccountStatus(config, order, amount, bank); }
  catch (error) { if (!(error instanceof MidtransNotFound)) throw error; }
  try { return await chargeVirtualAccount(config, order, amount, bank); }
  catch (error) {
    // A concurrent request or lost charge response may already have created this order.
    try { return await virtualAccountStatus(config, order, amount, bank); }
    catch { throw error; }
  }
}

export function validateVirtualAccountStatus(value: any, order: string, amount: number, bank: VaBank, merchantId: string) {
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
  if (!merchantId || value?.merchant_id !== merchantId || value?.order_id !== order || !typeAllowed ||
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
