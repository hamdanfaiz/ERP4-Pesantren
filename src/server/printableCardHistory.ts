import { createClient } from "@supabase/supabase-js";
import { isCardLayout, isWalletCardLayout } from "../lib/printableCardLayout";

export class PrintableCardHistoryError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
export type PrintableCardKind = "student" | "alumni" | "wallet";
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export function isPrintableCardKind(value: unknown): value is PrintableCardKind {
  return value === "student" || value === "alumni" || value === "wallet";
}
function client() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new PrintableCardHistoryError(503, "Riwayat kartu belum tersedia.");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
function failure(error: { code?: string }): never {
  if (error.code === "42501") throw new PrintableCardHistoryError(403, "Akses kartu ditolak.");
  if (error.code === "P0002") throw new PrintableCardHistoryError(404, "Sumber kartu tidak ditemukan.");
  if (error.code === "23505") throw new PrintableCardHistoryError(409, "Permintaan cetak bertentangan.");
  if (error.code === "22023" || error.code === "23514") throw new PrintableCardHistoryError(400, "Data kartu tidak valid.");
  throw new PrintableCardHistoryError(503, "Riwayat kartu belum dapat diproses.");
}
export async function recordPrintableCards(tenantId: string, actorId: string, kind: PrintableCardKind, input: any) {
  if (!uuid.test(tenantId) || !uuid.test(actorId) || !uuid.test(String(input?.requestId || ""))
    || !["green", "blue", "custom"].includes(input?.design) || !Array.isArray(input?.sources)
    || input.sources.length < 1 || input.sources.length > 100
    || input.sources.some((s: unknown) => typeof s !== "string" || !uuid.test(s))
    || new Set(input.sources.map((s: string) => s.toLowerCase())).size !== input.sources.length
    || !Array.isArray(input?.photos) || input.photos.length !== input.sources.length
    || input.photos.some((p: unknown) => typeof p !== "boolean")) {
    throw new PrintableCardHistoryError(400, "Data kartu tidak valid.");
  }
  if (input.design === "custom") {
    if (!isCardLayout(input.layout) || !input.layout.name.visible || !input.layout.number.visible || (kind === "wallet" && !isWalletCardLayout(input.layout))
      || typeof input.artworkHash !== "string" || !/^[a-f0-9]{64}$/.test(input.artworkHash))
      throw new PrintableCardHistoryError(400, "Desain kartu tidak valid.");
    if (input.designId !== undefined && (typeof input.designId !== "string" || !uuid.test(input.designId)))
      throw new PrintableCardHistoryError(400, "Desain kartu tidak valid.");
    if (input.designId) {
      const { data, error } = await client().rpc("record_saved_printable_card_batch", {
        t: tenantId, a: actorId, request_id: input.requestId, card_kind: kind, source_ids: input.sources,
        photo_flags: input.photos, layout: input.layout, artwork_hash: input.artworkHash, design_id: input.designId,
      });
      if (error) failure(error);
      return data;
    }
    const { data, error } = await client().rpc("record_custom_printable_card_batch", {
      t: tenantId, a: actorId, request_id: input.requestId, card_kind: kind, source_ids: input.sources,
      photo_flags: input.photos, layout: input.layout, artwork_hash: input.artworkHash,
    });
    if (error) failure(error);
    return data;
  }
  const { data, error } = await client().rpc("record_printable_card_batch", {
    t: tenantId, a: actorId, request_id: input.requestId, card_kind: kind,
    card_design: input.design, source_ids: input.sources, photo_flags: input.photos,
  });
  if (error) failure(error);
  return data;
}
export async function listPrintableCardHistory(tenantId: string, kind: PrintableCardKind) {
  if (!uuid.test(tenantId)) throw new PrintableCardHistoryError(403, "Akses kartu ditolak.");
  const { data, error } = await client().from("printable_card_batches")
    .select("id,design,template_version,institution,cards,created_at,requested_by,request_payload")
    .eq("tenant_id", tenantId).eq("kind", kind).order("created_at", { ascending: false }).limit(20);
  if (error) failure(error);
  return data || [];
}

export async function reprintPrintableCards(tenantId: string, actorId: string, kind: PrintableCardKind, input: any) {
  if (!uuid.test(tenantId) || !uuid.test(actorId) || typeof input?.requestId !== "string" || !uuid.test(input.requestId)
    || typeof input?.originalId !== "string" || !uuid.test(input.originalId)) {
    throw new PrintableCardHistoryError(400, "Data kartu tidak valid.");
  }
  const { data, error } = await client().rpc("reprint_printable_card_batch", {
    t: tenantId, a: actorId, request_id: input.requestId, card_kind: kind, original_id: input.originalId,
  });
  if (error) failure(error);
  if (data?.design === "custom") {
    const { data: batch, error: readError } = await client().from("printable_card_batches")
      .select("request_payload").eq("tenant_id", tenantId).eq("id", data.id).eq("kind", kind).single();
    if (readError || !isCardLayout(batch?.request_payload?.layout) || !/^[a-f0-9]{64}$/.test(batch?.request_payload?.artworkHash || ""))
      throw new PrintableCardHistoryError(503, "Desain cetak ulang belum tersedia.");
    return { ...data, layout: batch.request_payload.layout, artworkHash: batch.request_payload.artworkHash };
  }
  return data;
}
