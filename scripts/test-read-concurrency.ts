import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { createApiReadConcurrencyLimiter, createReadConcurrencyLimiter, resolveReadConcurrencyLimit } from "../src/server/readConcurrency";

assert.equal(resolveReadConcurrencyLimit(undefined), 48);
assert.equal(resolveReadConcurrencyLimit(" 12 "), 12);
for (const value of ["0", "-1", "257", "1.5", "abc"]) {
  assert.throws(() => resolveReadConcurrencyLimit(value));
}
assert.throws(() => createReadConcurrencyLimiter(0));
const gate = createReadConcurrencyLimiter(2);
function request() {
  const response = new EventEmitter() as any;
  response.headers = {};
  response.setHeader = (key: string, value: string) => { response.headers[key] = value; };
  response.status = (status: number) => { response.statusCode = status; return response; };
  response.json = (body: unknown) => { response.body = body; return response; };
  let passed = false;
  gate({} as any, response, () => { passed = true; });
  return { response, passed };
}
const first = request(), second = request(), rejected = request();
assert.equal(first.passed, true);
assert.equal(second.passed, true);
assert.equal(rejected.passed, false);
assert.equal(rejected.response.statusCode, 503);
assert.equal(rejected.response.headers["Retry-After"], "1");
assert.equal(rejected.response.headers["Cache-Control"], "no-store");
first.response.emit("finish");
first.response.emit("close");
const third = request();
assert.equal(third.passed, true);
assert.equal(request().passed, false, "finish and close must release only once");
second.response.emit("close");
assert.equal(request().passed, true, "closed connections release their slot");
third.response.emit("finish");
const globalGate = createApiReadConcurrencyLimiter(1);
const globalResponse = new EventEmitter() as any;
let admitted = false;
globalGate({ method: "GET", path: "/API/auth/profile" } as any, globalResponse, () => { admitted = true; });
assert.equal(admitted, true);
for (const [method, path] of [["POST", "/api/finance"], ["GET", "/health/live"], ["GET", "/apiculture"]]) {
  admitted = false;
  globalGate({ method, path } as any, new EventEmitter() as any, () => { admitted = true; });
  assert.equal(admitted, true, method + " " + path);
}
globalResponse.emit("close");
console.log("Read concurrency limiter passed.");