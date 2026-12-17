import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import express from "express";
import { isModuleChunkLoadError } from "../src/components/moduleLoadError";
import { mountStaticApplication } from "../src/server/staticApplication";

for (const error of [
  new TypeError("Failed to fetch dynamically imported module: https://example.test/assets/old.js"),
  new Error("Importing a module script failed."),
  new Error("error loading dynamically imported module"),
  { name: "ChunkLoadError" },
  new Error("Unable to preload CSS for /assets/old.css"),
]) assert.equal(isModuleChunkLoadError(error), true);
for (const error of [null, "failed", new Error("Invalid student record"), new TypeError("Cannot read properties of undefined")]) {
  assert.equal(isModuleChunkLoadError(error), false);
}

const temporaryRoot = mkdtempSync(path.join(tmpdir(), "erp4-static-recovery-"));
const appRoot = path.join(temporaryRoot, "dist");
let server: ReturnType<ReturnType<typeof express>["listen"]> | undefined;
try {
  mkdirSync(path.join(appRoot, "assets"), { recursive: true });
  writeFileSync(path.join(appRoot, "index.html"), "<html>Current application</html>");
  writeFileSync(path.join(appRoot, "assets", "index-B4FhRIgM.js"), "export const version = 1;");
  writeFileSync(path.join(appRoot, "assets", "plain.js"), "export const plain = true;");
  writeFileSync(path.join(appRoot, "server.cjs"), "private server bundle");
  writeFileSync(path.join(appRoot, "server.cjs.map"), "private source map");
  writeFileSync(path.join(appRoot, "build-info.json"), '{"scope":"test"}');
  const app = express();
  mountStaticApplication(app, appRoot);
  server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve, reject) => { server!.once("listening", resolve); server!.once("error", reject); });
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const origin = "http://127.0.0.1:" + address.port;
  for (const route of ["/", "/index.html", "/dashboard"]) {
    const response = await fetch(origin + route);
    assert.equal(response.status, 200, route);
    assert.equal(response.headers.get("cache-control"), "no-cache", route);
    assert.match(await response.text(), /Current application/);
  }
  for (const route of ["/server.cjs", "/server.cjs.map", "/assets/../server.cjs"]) {
    const response = await fetch(origin + route);
    assert.equal(response.status, 404, route);
    assert.doesNotMatch(await response.text(), /private server bundle|private source map/);
  }
  const build = await fetch(origin + "/build-info.json");
  assert.equal(build.status, 200);
  assert.deepEqual(await build.json(), { scope: "test" });
  const current = await fetch(origin + "/assets/index-B4FhRIgM.js");
  assert.equal(current.status, 200);
  assert.equal(current.headers.get("cache-control"), "public, max-age=31536000, immutable");
  const plain = await fetch(origin + "/assets/plain.js");
  assert.equal(plain.headers.get("cache-control"), "no-cache");
  const missing = await fetch(origin + "/assets/old-abcdefgh.js");
  assert.equal(missing.status, 404);
  assert.equal(missing.headers.get("cache-control"), "no-store");
  assert.match(missing.headers.get("content-type") || "", /text\/plain/);
  assert.doesNotMatch(await missing.text(), /Current application/);
} finally {
  if (server) await new Promise<void>((resolve, reject) => server!.close((error) => error ? reject(error) : resolve()));
  // Only remove the directory created above, directly beneath the OS temp directory.
  assert.equal(path.dirname(temporaryRoot), tmpdir());
  assert.ok(path.basename(temporaryRoot).startsWith("erp4-static-recovery-"));
  rmSync(temporaryRoot, { recursive: true, force: true });
}
console.log("Static application and module recovery tests passed.");