import assert from "node:assert/strict";
import { cardArtworkDimensions, listCardDesigns, saveCardDesign, validCardArtwork } from "../src/server/printableCardDesigns";
import { defaultCardLayout, isCardArtworkAspect, isWalletCardLayout } from "../src/lib/printableCardLayout";

const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", "base64");
assert.deepEqual(cardArtworkDimensions(png, "image/png"), [1, 1]);
assert.equal(validCardArtwork(png, "image/png"), false);
assert.equal(validCardArtwork(png, "image/jpeg"), false);
assert.equal(validCardArtwork(Buffer.from("not an image"), "image/png"), false);
assert.equal(validCardArtwork(Buffer.alloc(5 * 1024 * 1024 + 1), "image/png"), false);
assert.equal(isCardArtworkAspect(1600, 1000), true);
assert.equal(isCardArtworkAspect(1500, 1000), false);
assert.equal(isCardArtworkAspect(1000, 1600), false);
const landscapePng = Buffer.from(png); landscapePng.writeUInt32BE(1600, 16); landscapePng.writeUInt32BE(1000, 20);
assert.equal(validCardArtwork(landscapePng, "image/png"), true);
const oversized = Buffer.from(png); oversized.writeUInt32BE(9000, 16);
assert.equal(validCardArtwork(oversized, "image/png"), false);
const jpeg = Buffer.from([0xff,0xd8,0xff,0xe0,0,4,0,0,0xff,0xc0,0,8,8,0,20,0,30,0,0xff,0xd9]);
assert.deepEqual(cardArtworkDimensions(jpeg, "image/jpeg"), [30, 20]);
const landscapeJpeg = Buffer.from(jpeg); landscapeJpeg.writeUInt16BE(1000, 13); landscapeJpeg.writeUInt16BE(1600, 15);
assert.equal(validCardArtwork(landscapeJpeg, "image/jpeg"), true);
assert.equal(validCardArtwork(jpeg, "image/jpeg"), false);
assert.equal(validCardArtwork(jpeg.subarray(0, 12), "image/jpeg"), false);
const tenant = "a1700000-0000-4000-8000-000000000031";
await assert.rejects(listCardDesigns("invalid", "student"), /Akses desain ditolak/);
await assert.rejects(listCardDesigns(tenant, "student", -1), /Permintaan desain tidak valid/);
await assert.rejects(saveCardDesign(tenant, tenant, "student", { name: "Uji", layout: { ...defaultCardLayout(), name: { visible: false } } }, png, "image/png"), /Desain kartu tidak valid/);
await assert.rejects(saveCardDesign(tenant, tenant, "student", { name: "Rasio salah", layout: defaultCardLayout() }, png, "image/png"), /Gunakan desain lanskap dengan rasio kartu/);
const walletLayout = defaultCardLayout();
assert.equal(isWalletCardLayout(walletLayout), true);
for (const qr of [{ ...walletLayout.qr, visible: false }, { ...walletLayout.qr, width: 15 }, { ...walletLayout.qr, height: 24 }]) {
  const layout = { ...walletLayout, qr };
  assert.equal(isWalletCardLayout(layout), false);
  await assert.rejects(saveCardDesign(tenant, tenant, "wallet", { name: "Uji", layout }, landscapePng, "image/png"), /Desain kartu tidak valid/);
}
console.log("Validasi desain kartu dan batas akses lulus.");
