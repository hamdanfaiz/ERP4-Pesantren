import { createHash } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { isCardArtworkAspect, isCardLayout, isWalletCardLayout, sameCardLayout } from "../lib/printableCardLayout";
import { PrintableCardHistoryError } from "./printableCardHistory";

export type CustomCardKind = "student" | "alumni" | "wallet";
const bucket = "erp4-private-card-designs";
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const hashPattern = /^[a-f0-9]{64}$/;
const fields = "id,name,version,artwork_hash,content_type,layout,created_at";
const fail = (status: number, message: string): never => { throw new PrintableCardHistoryError(status, message); };
function client() {
  const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return fail(503, "Desain kartu belum tersedia.");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
function checkScope(tenant: string, kind: CustomCardKind) {
  if (!uuid.test(tenant) || !["student", "alumni", "wallet"].includes(kind)) fail(403, "Akses desain ditolak.");
}
function path(tenant: string, kind: CustomCardKind, hash: string, type: string) {
  return `${tenant}/${kind}/${hash}.${type === "image/png" ? "png" : "jpg"}`;
}

// Inspect dimensions as well as signatures before accepting an uploaded image.
export function cardArtworkDimensions(bytes: Buffer, type: string): [number, number] | undefined {
  if (type === "image/png") {
    if (bytes.length < 24 || !bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]))
      || bytes.toString("ascii", 12, 16) !== "IHDR") return;
    return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
  }
  if (type !== "image/jpeg" || bytes.length < 4 || bytes[0] !== 255 || bytes[1] !== 216) return;
  let offset = 2;
  while (offset + 3 < bytes.length) {
    if (bytes[offset++] !== 255) return;
    while (offset < bytes.length && bytes[offset] === 255) offset++;
    const marker = bytes[offset++];
    if (marker === 0xda || marker === 0xd9 || offset + 2 > bytes.length) return;
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    const length = bytes.readUInt16BE(offset);
    if (length < 2 || offset + length > bytes.length) return;
    if ([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(marker)) {
      if (length < 8) return;
      return [bytes.readUInt16BE(offset + 5), bytes.readUInt16BE(offset + 3)];
    }
    offset += length;
  }
}
export function validCardArtwork(bytes: Buffer, type: string) {
  if (!bytes.length || bytes.length > 5 * 1024 * 1024) return false;
  const dimensions = cardArtworkDimensions(bytes, type);
  return !!dimensions && dimensions.every(n => n > 0 && n <= 8192) && dimensions[0] * dimensions[1] <= 40_000_000
    && isCardArtworkAspect(...dimensions);
}
export async function listCardDesigns(tenant: string, kind: CustomCardKind, offset = 0, hash?: string) {
  checkScope(tenant, kind);
  if (!Number.isSafeInteger(offset) || offset < 0 || (hash !== undefined && !hashPattern.test(hash))) fail(400, "Permintaan desain tidak valid.");
  let query = client().from("printable_card_designs").select(fields).eq("tenant_id", tenant).eq("kind", kind);
  if (hash) query = query.eq("artwork_hash", hash);
  const { data, error } = await query.order("created_at", { ascending: false }).order("id", { ascending: false }).range(offset, offset + 49);
  if (error) fail(503, "Desain kartu belum dapat dimuat.");
  return data || [];
}
export async function saveCardDesign(tenant: string, actor: string, kind: CustomCardKind, input: unknown, bytes: Buffer, type: string) {
  checkScope(tenant, kind);
  const meta = input as { name?: unknown; layout?: unknown } | null;
  const name = typeof meta?.name === "string" ? meta.name.trim() : "";
  const layout = meta?.layout;
  if (!isCardLayout(layout)) return fail(400, "Desain kartu tidak valid.");
  if (!uuid.test(actor) || !name || name.length > 100 || !layout.name.visible || !layout.number.visible
    || (kind === "wallet" && !isWalletCardLayout(layout))) return fail(400, "Desain kartu tidak valid.");
  if (!validCardArtwork(bytes, type)) {
    const dimensions = cardArtworkDimensions(bytes, type);
    const bounded = !!dimensions && dimensions.every(n => n > 0 && n <= 8192) && dimensions[0] * dimensions[1] <= 40_000_000;
    if (bounded && !isCardArtworkAspect(...dimensions)) return fail(400, "Gunakan desain lanskap dengan rasio kartu 85,6 × 54 mm.");
    return fail(400, "Desain kartu tidak valid.");
  }
  const hash = createHash("sha256").update(bytes).digest("hex");
  const db = client();
  const upload = await db.storage.from(bucket).upload(path(tenant, kind, hash, type), bytes, { contentType: type, upsert: false });
  if (upload.error && !["409", "Duplicate"].includes(String((upload.error as { statusCode?: string; error?: string }).statusCode))
    && !/already exists|duplicate/i.test(upload.error.message)) fail(503, "Desain kartu belum dapat disimpan.");
  // The unique index serializes competing versions. Retry with the latest version.
  for (let attempt = 0; attempt < 5; attempt++) {
    const { data: latest, error: readError } = await db.from("printable_card_designs").select(fields)
      .eq("tenant_id", tenant).eq("kind", kind).eq("name_key", name.toLowerCase()).order("version", { ascending: false }).limit(1).maybeSingle();
    if (readError) fail(503, "Versi desain belum dapat diperiksa.");
    if (latest && latest.artwork_hash === hash && sameCardLayout(latest.layout, layout)) return latest;
    const { data, error } = await db.from("printable_card_designs").insert({ tenant_id: tenant, kind, name,
      version: (latest?.version || 0) + 1, artwork_hash: hash, content_type: type, layout, created_by: actor }).select(fields).single();
    if (!error) return data;
    if (error.code !== "23505") fail(503, "Versi desain belum dapat disimpan.");
  }
  return fail(409, "Versi desain berubah. Coba kembali.");
}
export async function readCardDesignArtwork(tenant: string, kind: CustomCardKind, id: string) {
  checkScope(tenant, kind);
  if (!uuid.test(id)) fail(400, "Desain kartu tidak valid.");
  const db = client();
  const { data: design, error } = await db.from("printable_card_designs").select(fields)
    .eq("tenant_id", tenant).eq("kind", kind).eq("id", id).maybeSingle();
  if (error) fail(503, "Desain kartu belum dapat dimuat.");
  if (!design) return fail(404, "Desain kartu tidak ditemukan.");
  const { data: blob, error: storageError } = await db.storage.from(bucket).download(path(tenant, kind, design.artwork_hash, design.content_type));
  if (storageError || !blob) return fail(503, "Berkas desain belum tersedia.");
  const bytes = Buffer.from(await blob.arrayBuffer());
  if (createHash("sha256").update(bytes).digest("hex") !== design.artwork_hash) fail(503, "Berkas desain belum dapat dikonfirmasi.");
  return { bytes, type: design.content_type as string };
}
