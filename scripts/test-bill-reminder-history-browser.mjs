import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { createServer } from "vite";

const chrome = [process.env.CHROME_BIN, "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium",
  ...[process.env.ProgramFiles, process.env["ProgramFiles(x86)"]].filter(Boolean)
    .map(dir => path.join(dir, "Google", "Chrome", "Application", "chrome.exe"))].find(file => file && existsSync(file));
assert.ok(chrome, "Chrome is required for reminder history testing.");
const profile = mkdtempSync(path.join(tmpdir(), "erp-reminder-history-"));
const server = await createServer({ server: { host: "127.0.0.1", port: 0, hmr: false } });
try {
  await server.listen();
  const address = server.httpServer.address();
  assert.ok(address && typeof address !== "string");
  const args = ["--headless=new", "--disable-gpu", "--disable-background-networking", "--no-first-run", "--no-default-browser-check",
    `--user-data-dir=${profile}`, "--virtual-time-budget=8000", "--dump-dom",
    `http://127.0.0.1:${address.port}/scripts/fixtures/bill-reminder-history.html`];
  if (process.platform === "linux" && process.env.CI) args.unshift("--no-sandbox");
  const { stdout } = await promisify(execFile)(chrome, args, { timeout: 60000, maxBuffer: 4 * 1024 * 1024, windowsHide: true });
  assert.equal(stdout.match(/<output id="test-result">([^<]*)<\/output>/)?.[1], "passed");
  console.log("Riwayat pengingat dan filter status lulus di Chrome.");
} finally {
  await server.close();
  const resolved = path.resolve(profile);
  if (path.dirname(resolved) === path.resolve(tmpdir()) && path.basename(resolved).startsWith("erp-reminder-history-"))
    rmSync(resolved, { recursive: true, force: true });
}
