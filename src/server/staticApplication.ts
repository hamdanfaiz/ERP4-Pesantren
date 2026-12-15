import express, { type Express } from "express";
import path from "node:path";

/** Serve the application shell with revalidation and content-hashed assets immutably. */
export function mountStaticApplication(app: Express, distPath: string) {
  app.use(express.static(distPath, {
    cacheControl: false,
    setHeaders(response, filePath) {
      const name = path.basename(filePath);
      const hashedAsset = /-[A-Za-z0-9_-]{8,}\.[A-Za-z0-9]+$/.test(name)
        && path.dirname(filePath) === path.join(distPath, "assets");
      response.setHeader("Cache-Control", hashedAsset
        ? "public, max-age=31536000, immutable"
        : "no-cache");
      response.setHeader("X-Content-Type-Options", "nosniff");
    },
  }));

  // Missing old chunks must not be returned as HTML with a successful status.
  app.use("/assets", (_req, res) => {
    res.status(404).set("Cache-Control", "no-store").type("text/plain").send("Aset aplikasi tidak ditemukan.");
  });
  app.get("*", (_req, res) => {
    res.setHeader("Cache-Control", "no-cache");
    res.sendFile(path.join(distPath, "index.html"));
  });
}