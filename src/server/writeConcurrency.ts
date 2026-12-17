import type { RequestHandler } from "express";
import { createRequestConcurrencyLimiter } from "./requestConcurrency";

export function resolveWriteConcurrencyLimit(value: string | undefined): number {
  if (value === undefined || value.trim() === "") return 32;
  const limit = Number(value.trim());
  if (!/^\d+$/.test(value.trim()) || !Number.isSafeInteger(limit) || limit < 1 || limit > 128) {
    throw new Error("ERP4_WRITE_CONCURRENCY_LIMIT harus berupa bilangan bulat 1–128.");
  }
  return limit;
}

export function createApiWriteConcurrencyLimiter(limit: number): RequestHandler {
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 128) throw new Error("Batas penulisan tidak valid.");
  const gate = createRequestConcurrencyLimiter(limit);
  const methods = new Set(["POST", "PUT", "PATCH", "DELETE"]);
  return (req, res, next) => {
    const pathname = req.path.toLowerCase();
    if ((pathname === "/api" || pathname.startsWith("/api/")) && methods.has(req.method)) {
      return gate(req, res, next);
    }
    next();
  };
}
