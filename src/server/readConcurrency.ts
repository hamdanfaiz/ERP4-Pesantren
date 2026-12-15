import type { RequestHandler } from "express";
import { createRequestConcurrencyLimiter } from "./requestConcurrency";

// Shared by the selected expensive read routes in one Node.js process.
export function resolveReadConcurrencyLimit(value: string | undefined): number {
  if (value === undefined || value.trim() === "") return 48;
  if (!/^\d+$/.test(value.trim())) throw new Error("ERP4_READ_CONCURRENCY_LIMIT harus berupa bilangan bulat 1–256.");
  const limit = Number(value.trim());
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 256) {
    throw new Error("ERP4_READ_CONCURRENCY_LIMIT harus berupa bilangan bulat 1–256.");
  }
  return limit;
}

export const createReadConcurrencyLimiter = createRequestConcurrencyLimiter;

export function createApiReadConcurrencyLimiter(limit: number): RequestHandler {
  const gate = createReadConcurrencyLimiter(limit);
  return (req, res, next) => {
    const pathname = req.path.toLowerCase();
    const api = pathname === "/api" || pathname.startsWith("/api/");
    if (api && (req.method === "GET" || req.method === "HEAD")) return gate(req, res, next);
    next();
  };
}
