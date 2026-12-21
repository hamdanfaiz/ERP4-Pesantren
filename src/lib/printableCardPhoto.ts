/** Prepare a local photo for this print session. The result contains no file metadata. */
export async function prepareCardPhoto(file: File): Promise<string> {
  if (!["image/jpeg", "image/png"].includes(file.type) || file.size > 5 * 1024 * 1024 || !file.size) {
    throw new Error("Pilih foto JPEG atau PNG berukuran maksimal 5 MB.");
  }
  const signature = new Uint8Array(await file.slice(0, 8).arrayBuffer());
  const jpeg = signature[0] === 0xff && signature[1] === 0xd8 && signature[2] === 0xff;
  const png = [137, 80, 78, 71, 13, 10, 26, 10].every((byte, index) => signature[index] === byte);
  if (!(file.type === "image/jpeg" ? jpeg : png)) throw new Error("Jenis berkas foto tidak sesuai.");
  let image: ImageBitmap;
  try { image = await createImageBitmap(file); }
  catch { throw new Error("Foto tidak dapat dibaca. Pilih berkas gambar yang valid."); }
  try {
    if (!image.width || !image.height || image.width > 8192 || image.height > 8192 || image.width * image.height > 40_000_000)
      throw new Error("Dimensi foto terlalu besar.");
    const canvas = document.createElement("canvas");
    canvas.width = 480; canvas.height = 600;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Pratinjau foto belum tersedia.");
    const width = Math.min(image.width, image.height * 0.8), height = width / 0.8;
    context.fillStyle = "#fff"; context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, (image.width - width) / 2, (image.height - height) / 2,
      width, height, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.9);
  } finally { image.close(); }
}
