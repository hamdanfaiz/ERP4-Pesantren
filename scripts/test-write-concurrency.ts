import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import express from "express";
import { createApiWriteConcurrencyLimiter, resolveWriteConcurrencyLimit } from "../src/server/writeConcurrency";

assert.equal(resolveWriteConcurrencyLimit(undefined), 32);
assert.equal(resolveWriteConcurrencyLimit(" 4 "), 4);
for (const value of ["0", "-1", "129", "1.5", "abc"]) assert.throws(() => resolveWriteConcurrencyLimit(value));
assert.throws(() => createApiWriteConcurrencyLimiter(0));
assert.throws(() => createApiWriteConcurrencyLimiter(129));

const gate = createApiWriteConcurrencyLimiter(1);
function simulate(method: string, path: string) {
  const res = new EventEmitter() as any;
  res.headers = {};
  res.setHeader = (key: string, value: string) => { res.headers[key] = value; };
  res.status = (status: number) => { res.statusCode = status; return res; };
  res.json = (body: unknown) => { res.body = body; return res; };
  let passed = false;
  gate({ method, path } as any, res, () => { passed = true; });
  return { res, passed };
}
const first = simulate("POST", "/API/finance");
const rejected = simulate("PATCH", "/api/finance");
assert.equal(first.passed, true);
assert.equal(rejected.passed, false);
assert.equal(rejected.res.statusCode, 503);
assert.equal(rejected.res.headers["Retry-After"], "1");
assert.equal(rejected.res.body.code, "SERVER_BUSY");
for (const [method, path] of [["GET", "/api/finance"], ["HEAD", "/api/finance"], ["POST", "/health/live"], ["POST", "/apiculture"]]) {
  assert.equal(simulate(method, path).passed, true, method + " " + path);
}
first.res.emit("close");
first.res.emit("finish");
const second = simulate("DELETE", "/api/finance");
assert.equal(second.passed, true);
assert.equal(simulate("PUT", "/api/finance").passed, false);
second.res.emit("finish");

// Exercise the gate through HTTP before parsing request bodies.
const app = express();
app.use(createApiWriteConcurrencyLimiter(1));
app.use(express.json({ limit: "5mb" }));
let release!: () => void, entered!: () => void;
const held = new Promise<void>(resolve => { release = resolve; });
const ready = new Promise<void>(resolve => { entered = resolve; });
app.post("/api/hold", async (_req, res) => { entered(); await held; res.status(201).json({ ok: true }); });
app.get("/api/read", (_req, res) => res.json({ ok: true }));
const server = app.listen(0, "127.0.0.1");
await new Promise<void>(resolve => server.once("listening", resolve));
const address = server.address();
assert.ok(address && typeof address !== "string");
const origin = "http://127.0.0.1:" + address.port;
try {
  const firstRequest = fetch(origin + "/api/hold", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
  await Promise.race([ready, new Promise<never>((_, reject) => setTimeout(() => reject(Error("Gate timeout")), 5000).unref())]);
  const rejectedRequest = await fetch(origin + "/api/hold", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: "{invalid",
  });
  assert.equal(rejectedRequest.status, 503);
  assert.equal(rejectedRequest.headers.get("retry-after"), "1");
  assert.equal((await fetch(origin + "/api/read")).status, 200);
  release();
  assert.equal((await firstRequest).status, 201);
  assert.equal((await fetch(origin + "/api/hold", { method: "POST" })).status, 201);
} finally {
  release();
  server.closeAllConnections();
  await new Promise<void>(resolve => server.close(() => resolve()));
}
console.log("Write concurrency limiter passed.");
