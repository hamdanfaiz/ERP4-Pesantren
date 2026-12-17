import express, { type Express } from "express";
import path from "node:path";

/** Serve only the application shell, build metadata and browser assets. */
export function mountStaticApplication(app: Express, distPath: string) {
  const assetsPath = path.join(distPath, "assets");
  app.use("/assets", express.static(assetsPath, {
    cacheControl: false,
    setHeaders(response, filePath) {
      const name = path.basename(filePath);
      const hashedAsset = /-[A-Za-z0-9_-]{8,}\.[A-Za-z0-9]+$/.test(name)
        && path.dirname(filePath) === assetsPath;
      response.setHeader("Cache-Control", hashedAsset
        ? "public, max-age=31536000, immutable"
        : "no-cache");
      response.setHeader("X-Content-Type-Options", "nosniff");
    },
  }));

  // Missing chunks must never be returned as HTML with a successful status.
  app.use("/assets", (_req, res) => {
    res.status(404).set("Cache-Control", "no-store").type("text/plain").send("Aset aplikasi tidak ditemukan.");
  });

  app.get("/build-info.json", (_req, res) => {
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.sendFile(path.join(distPath, "build-info.json"));
  });

  // Server bundles and source maps live alongside the browser build.
  // Keep all other file paths outside the public surface.
  app.use((req, res, next) => {
    if (req.path !== "/index.html" && path.extname(req.path)) {
      res.status(404).set("Cache-Control", "no-store").type("text/plain").send("Berkas tidak ditemukan.");
      return;
    }
    next();
  });

  app.get("*", (_req, res) => {
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.sendFile(path.join(distPath, "index.html"));
  });
}
