import assert from "node:assert/strict";
import { cardArtworkDimensions, listCardDesigns, saveCardDesign, validCardArtwork } from "../src/server/printableCardDesigns";
import { defaultCardLayout, isWalletCardLayout } from "../src/lib/printableCardLayout";

const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", "base64");
assert.deepEqual(cardArtworkDimensions(png, "image/png"), [1, 1]);
assert.equal(validCardArtwork(png, "image/png"), true);
assert.equal(validCardArtwork(png, "image/jpeg"), false);
assert.equal(validCardArtwork(Buffer.from("not an image"), "image/png"), false);
assert.equal(validCardArtwork(Buffer.alloc(5 * 1024 * 1024 + 1), "image/png"), false);
const oversized = Buffer.from(png); oversized.writeUInt32BE(9000, 16);
assert.equal(validCardArtwork(oversized, "image/png"), false);
const jpeg = Buffer.from([0xff,0xd8,0xff,0xe0,0,4,0,0,0xff,0xc0,0,8,8,0,20,0,30,0,0xff,0xd9]);
assert.deepEqual(cardArtworkDimensions(jpeg, "image/jpeg"), [30, 20]);
assert.equal(validCardArtwork(jpeg.subarray(0, 12), "image/jpeg"), false);
const tenant = "a1700000-0000-4000-8000-000000000031";
await assert.rejects(listCardDesigns("invalid", "student"), /Akses desain ditolak/);
await assert.rejects(listCardDesigns(tenant, "student", -1), /Permintaan desain tidak valid/);
await assert.rejects(saveCardDesign(tenant, tenant, "student", { name: "Uji", layout: { ...defaultCardLayout(), name: { visible: false } } }, png, "image/png"), /Desain kartu tidak valid/);
const walletLayout = defaultCardLayout();
assert.equal(isWalletCardLayout(walletLayout), true);
for (const qr of [{ ...walletLayout.qr, visible: false }, { ...walletLayout.qr, width: 15 }, { ...walletLayout.qr, height: 24 }]) {
  const layout = { ...walletLayout, qr };
  assert.equal(isWalletCardLayout(layout), false);
  await assert.rejects(saveCardDesign(tenant, tenant, "wallet", { name: "Uji", layout }, png, "image/png"), /Desain kartu tidak valid/);
}
console.log("Validasi desain kartu dan batas akses lulus.");
