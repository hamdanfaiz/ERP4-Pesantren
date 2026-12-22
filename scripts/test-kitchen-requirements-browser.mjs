import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createServer } from "vite";

const chrome = [process.env.CHROME_BIN, "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium",
  ...[process.env.ProgramFiles, process.env["ProgramFiles(x86)"]].filter(Boolean)
    .map(dir => path.join(dir, "Google", "Chrome", "Application", "chrome.exe"))].find(file => file && existsSync(file));
assert.ok(chrome, "Chrome is required for kitchen report testing.");
const profile = mkdtempSync(path.join(tmpdir(), "erp-kitchen-report-"));
let receiveResult;
const server = await createServer({
  server: { host: "127.0.0.1", port: 0, hmr: false },
  plugins: [{
    name: "kitchen-report-test-result",
    configureServer(vite) {
      vite.middlewares.use("/__kitchen_report_test_result", (req, res) => {
        if (req.method !== "POST") { res.writeHead(405).end(); return; }
        let body = "";
        req.on("data", chunk => { body += chunk; });
        req.on("end", () => { res.writeHead(204).end(); receiveResult?.(body); });
      });
    },
  }],
});
try {
  await server.listen();
  const address = server.httpServer.address();
  assert.ok(address && typeof address !== "string");
  for (const width of [1100, 600]) {
    const args = ["--headless=new", `--window-size=${width},900`, "--disable-gpu", "--disable-background-networking",
      "--no-first-run", "--no-default-browser-check", `--user-data-dir=${path.join(profile, String(width))}`,
      `http://127.0.0.1:${address.port}/scripts/fixtures/kitchen-requirements.html`];
    if (process.platform === "linux" && process.env.CI) args.unshift("--no-sandbox");
    const browser = spawn(chrome, args, { stdio: "ignore", windowsHide: true });
    let timer;
    try {
      const status = await new Promise((resolve, reject) => {
        receiveResult = resolve;
        timer = setTimeout(() => reject(Error("Kitchen report browser test timed out.")), 60000);
        browser.once("error", reject);
        browser.once("exit", code => reject(Error(`Chrome exited before reporting: ${code}`)));
      });
      assert.equal(status, "passed", `Kitchen report browser test at ${width}px: ${status}`);
    } finally {
      clearTimeout(timer);
      receiveResult = undefined;
      browser.kill();
      if (browser.exitCode === null && browser.signalCode === null) {
        await new Promise(resolve => { browser.once("exit", resolve); setTimeout(resolve, 3000).unref(); });
      }
    }
  }
  console.log("Kitchen report desktop and mobile tests passed.");
} finally {
  await server.close();
  const resolved = path.resolve(profile);
  if (path.dirname(resolved) === path.resolve(tmpdir()) && path.basename(resolved).startsWith("erp-kitchen-report-"))
    rmSync(resolved, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
