import type { RequestHandler } from "express";

// Limits in-flight HTTP requests in this process. A closed connection can leave
// upstream work running, so this is not a database transaction limit.
export function createRequestConcurrencyLimiter(limit: number): RequestHandler {
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 256) throw new Error("Batas permintaan tidak valid.");
  let active = 0;
  return (_req, res, next) => {
    if (active >= limit) {
      res.setHeader("Retry-After", "1");
      res.setHeader("Cache-Control", "no-store");
      res.status(503).json({ code: "SERVER_BUSY", error: "Layanan sedang sibuk. Silakan coba kembali." });
      return;
    }
    active++;
    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      active--;
      res.off("finish", release);
      res.off("close", release);
    };
    res.once("finish", release);
    res.once("close", release);
    next();
  };
}
