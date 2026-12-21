const MAX_LOGO_BYTES = 2 * 1024 * 1024;
const LOGO_ERROR = "Logo lembaga belum dapat dimuat. Periksa gambar pada pengaturan lembaga.";

export type ReportLogo = { data: string; width: number; height: number };

/** Prepare a bounded raster image for both browser printing and PDF export. */
export async function prepareReportLogo(source: string): Promise<ReportLogo> {
  try {
    let blob: Blob;
    if (/^data:image\/(png|jpeg);base64,/i.test(source)) {
      if (source.length > Math.ceil(MAX_LOGO_BYTES * 4 / 3) + 100) throw new Error();
      blob = await (await fetch(source)).blob();
    } else {
      const url = new URL(source, window.location.href);
      if (url.username || url.password || (url.protocol !== "https:" && url.origin !== window.location.origin)) throw new Error();
      const response = await fetch(url.href, { credentials: "omit", redirect: "error", signal: AbortSignal.timeout(10000) });
      if (!response.ok || Number(response.headers.get("content-length") || 0) > MAX_LOGO_BYTES) throw new Error();
      const reader = response.body?.getReader();
      if (!reader) throw new Error();
      const chunks: Uint8Array<ArrayBuffer>[] = [];
      let size = 0;
      for (;;) {
        const part = await reader.read();
        if (part.done) break;
        size += part.value.byteLength;
        if (size > MAX_LOGO_BYTES) { await reader.cancel(); throw new Error(); }
        chunks.push(new Uint8Array(part.value));
      }
      blob = new Blob(chunks, { type: response.headers.get("content-type")?.split(";")[0] || "" });
    }
    if (!["image/png", "image/jpeg"].includes(blob.type.toLowerCase()) || blob.size > MAX_LOGO_BYTES) throw new Error();
    const url = URL.createObjectURL(blob);
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      if (!image.naturalWidth || !image.naturalHeight) throw new Error();
      const scale = Math.min(1, 480 / Math.max(image.naturalWidth, image.naturalHeight));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      const context = canvas.getContext("2d");
      if (!context) throw new Error();
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      return { data: canvas.toDataURL("image/png"), width: canvas.width, height: canvas.height };
    } finally { URL.revokeObjectURL(url); }
  } catch { throw new Error(LOGO_ERROR); }
}

export function notifyPrintFailure(error: unknown) {
  window.dispatchEvent(new CustomEvent("erp-print-failure", {
    detail: error instanceof Error ? error.message : "Pratinjau cetak belum tersedia.",
  }));
}
