export const CARD_LAYOUT_FIELDS = ["institution", "kind", "name", "number", "detail", "photo", "qr"] as const;
export type CardLayoutField = typeof CARD_LAYOUT_FIELDS[number];
export type CardBox = { x: number; y: number; width: number; height: number; size: number; color: string; visible: boolean };
export type CardLayout = Record<CardLayoutField, CardBox>;
const CARD_ARTWORK_ASPECT_RATIO = 85.6 / 54;
const CARD_ARTWORK_ASPECT_TOLERANCE = 0.03;
export const CARD_FIELD_LABELS: Record<CardLayoutField, string> = {
  institution: "Nama lembaga", kind: "Jenis kartu", name: "Nama", number: "Nomor", detail: "Kelas / angkatan", photo: "Foto", qr: "QR",
};
export function defaultCardLayout(): CardLayout {
  const box = (x: number, y: number, width: number, height: number, size: number, visible = true): CardBox =>
    ({ x, y, width, height, size, color: "#15352b", visible });
  return { institution: box(6, 5, 88, 12, 10), kind: box(6, 22, 70, 9, 8), name: box(6, 33, 70, 18, 13),
    number: box(6, 53, 65, 10, 9), detail: box(6, 66, 65, 12, 9), photo: box(78, 25, 17, 31, 9), qr: box(78, 61, 17, 27, 9) };
}
export function isCardLayout(value: unknown): value is CardLayout {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const layout = value as Record<string, unknown>;
  if (Object.keys(layout).length !== CARD_LAYOUT_FIELDS.length) return false;
  return CARD_LAYOUT_FIELDS.every(key => {
    const b = layout[key] as CardBox | undefined;
    return !!b && typeof b === "object" && [b.x, b.y, b.width, b.height, b.size].every(Number.isFinite)
      && b.x >= 0 && b.y >= 0 && b.width > 0 && b.height > 0 && b.x + b.width <= 100 && b.y + b.height <= 100
      && b.size >= 5 && b.size <= 24 && /^#[0-9a-f]{6}$/i.test(b.color) && typeof b.visible === "boolean";
  });
}
export function sameCardLayout(a: unknown, b: CardLayout) {
  return isCardLayout(a) && CARD_LAYOUT_FIELDS.every(key =>
    (["x", "y", "width", "height", "size", "color", "visible"] as const).every(field => a[key][field] === b[key][field]));
}

// A wallet card must retain a printable QR reference at a usable size.
export function isWalletCardLayout(value: unknown): value is CardLayout {
  return isCardLayout(value) && value.name.visible && value.number.visible && value.qr.visible
    && value.qr.width >= 16 && value.qr.height >= 25;
}

export function isCardArtworkAspect(width: number, height: number) {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0 || width <= height) return false;
  return Math.abs(width / height - CARD_ARTWORK_ASPECT_RATIO) <= CARD_ARTWORK_ASPECT_RATIO * CARD_ARTWORK_ASPECT_TOLERANCE;
}

export async function prepareCardArtwork(file: File, options: { requireCardAspect?: boolean } = {}): Promise<{ data: string; hash: string }> {
  if (!["image/png", "image/jpeg"].includes(file.type) || !file.size || file.size > 5 * 1024 * 1024)
    throw new Error("Pilih desain PNG atau JPEG maksimal 5 MB.");
  const bytes = await file.arrayBuffer();
  const sig = new Uint8Array(bytes, 0, Math.min(8, bytes.byteLength));
  const png = [137, 80, 78, 71, 13, 10, 26, 10].every((v, i) => sig[i] === v);
  const jpeg = sig[0] === 255 && sig[1] === 216 && sig[2] === 255;
  if (!(file.type === "image/png" ? png : jpeg)) throw new Error("Jenis berkas desain tidak sesuai.");
  let image: ImageBitmap;
  try { image = await createImageBitmap(file); } catch { throw new Error("Desain tidak dapat dibaca."); }
  try {
    if (!image.width || !image.height || image.width > 8192 || image.height > 8192 || image.width * image.height > 40_000_000)
      throw new Error("Dimensi desain terlalu besar.");
    if (options.requireCardAspect && !isCardArtworkAspect(image.width, image.height))
      throw new Error("Gunakan desain lanskap dengan rasio kartu 85,6 × 54 mm.");
    const canvas = document.createElement("canvas"); canvas.width = 1600; canvas.height = 1009;
    const ctx = canvas.getContext("2d"); if (!ctx) throw new Error("Pratinjau desain belum tersedia.");
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, canvas.width, canvas.height);
    const scale = Math.min(canvas.width / image.width, canvas.height / image.height);
    const w = image.width * scale, h = image.height * scale;
    ctx.drawImage(image, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
    const hash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)), n => n.toString(16).padStart(2, "0")).join("");
    return { data: canvas.toDataURL("image/png"), hash };
  } finally { image.close(); }
}
