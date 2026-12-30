import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const chrome = [process.env.CHROME_BIN, "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium",
  ...[process.env.ProgramFiles, process.env["ProgramFiles(x86)"]].filter(Boolean).map(dir => path.join(dir, "Google", "Chrome", "Application", "chrome.exe"))]
  .find(file => file && existsSync(file));
assert.ok(chrome, "Chrome diperlukan untuk uji persetujuan konseling.");

const bundle = await build({
  stdin: { resolveDir: root, loader: "tsx", contents: `
    import React from "react";
    import { createRoot } from "react-dom/client";
    import { AuthContext } from "./src/contexts/AuthContext";
    import { supabase } from "./src/utils/supabase";
    import { SupabaseBoardingCounselingConsentInbox } from "./src/pages/SupabaseBoardingCounselingConsentInbox";

    const rawNoteSentinel = "CATATAN_MENTAH_RAHASIA_TIDAK_BOLEH_TAMPIL";
    const root = createRoot(document.getElementById("app"));
    supabase.auth.getSession = async () => ({
      data: { session: { access_token: "synthetic-counseling-token", user: { id: window.fixtureActorId, email: "uji@example.invalid" } } },
      error: null,
    });
    window.fixtureCounselingPosts = [];
    window.fixtureCounselingRequests = [];
    window.fixtureCounselingRole = "Santri";

    window.renderCounselingFixture = (role, request) => {
      window.fixtureCounselingRole = role;
      window.fixtureActorId = role === "Walisantri" ? "guardian-uji" : "student-uji";
      window.fixtureCounselingRequests = request ? [{ ...request, note: rawNoteSentinel }] : [];
      window.fixtureCounselingPosts = [];
      const modulePermissions = {
        boarding: true,
        "boarding.tab.counseling-consent": true,
        "boarding.action.respond-counseling-consent": true,
        "boarding.action.read-counseling-summary": true,
      };
      const user = {
        uid: window.fixtureActorId,
        name: role === "Walisantri" ? "Wali Uji" : "Santri Uji",
        tenantId: "tenant-uji",
        tenantName: "Pesantren Uji",
        tenantTimeZone: "Asia/Jakarta",
        status: "active",
        modulePermissions,
        linkedSantriId: "student-uji",
        linkedSantriName: "Santri Uji",
      };
      root.render(<AuthContext.Provider value={{ user, role, isAuthenticated: true, isLoading: false }}>
        <SupabaseBoardingCounselingConsentInbox key={role + "-" + crypto.randomUUID()} />
      </AuthContext.Provider>);
    };

    window.fetch = async (input, init = {}) => {
      const url = new URL(typeof input === "string" ? input : input.url, location.origin);
      const method = init.method || (input instanceof Request ? input.method : "GET");
      if (url.pathname === "/api/boarding/counseling/consent-requests" && method === "GET") {
        return Response.json({ requests: structuredClone(window.fixtureCounselingRequests) });
      }
      if (url.pathname === "/api/boarding/counseling/shared-summaries" && method === "GET") {
        return Response.json({ summaries: [] });
      }
      const decisionMatch = url.pathname.match(/^\\/api\\/boarding\\/counseling\\/consent-requests\\/([^/]+)\\/decision$/);
      if (decisionMatch && method === "POST") {
        const body = JSON.parse(init.body);
        window.fixtureCounselingPosts.push({ requestId: decodeURIComponent(decisionMatch[1]), body, actorRole: window.fixtureCounselingRole });
        const request = window.fixtureCounselingRequests.find(item => item.id === decodeURIComponent(decisionMatch[1]));
        if (!request) return Response.json({ error: "Permintaan tidak ditemukan." }, { status: 404 });
        const decisionField = window.fixtureCounselingRole === "Walisantri" ? "guardianDecision" : "studentDecision";
        request[decisionField] = body.decision;
        request.status = [request.studentDecision, request.guardianDecision].includes("declined") ? "declined"
          : request.studentDecision === "approved" && request.guardianDecision === "approved" ? "approved" : "pending";
        return Response.json({ alreadyApplied: false, status: request.status });
      }
      return Response.json({ error: "Rute fixture tidak dikenal." }, { status: 404 });
    };
  ` }, bundle: true, write: false, platform: "browser", format: "iife" });

const server = createServer((req, res) => req.url === "/app.js"
  ? res.writeHead(200, { "Content-Type": "application/javascript" }).end(bundle.outputFiles[0].contents)
  : res.writeHead(200, { "Content-Type": "text/html" }).end('<!doctype html><meta charset="utf-8"><body><div id="app"></div><script src="/app.js"></script></body>'));
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const profile = mkdtempSync(path.join(tmpdir(), "erp4-counseling-browser-"));
const args = ["--headless=new", "--disable-background-networking", "--no-first-run", "--remote-debugging-address=127.0.0.1", "--remote-debugging-port=0", "--user-data-dir=" + profile, "about:blank"];
if (process.platform === "linux" && process.env.CI) args.unshift("--no-sandbox");
const browser = spawn(chrome, args, { windowsHide: true, stdio: "ignore" });
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
let socket;
let testError;
try {
  const active = path.join(profile, "DevToolsActivePort");
  for (let i = 0; i < 150 && !existsSync(active); i++) await delay(200);
  assert.ok(existsSync(active), "Chrome tidak terbuka.");
  const port = readFileSync(active, "utf8").split(/\r?\n/)[0];
  const tab = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: "PUT" })).json();
  socket = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.addEventListener("open", resolve, { once: true }); socket.addEventListener("error", reject, { once: true }); });
  let sequence = 0;
  const pending = new Map();
  socket.addEventListener("message", event => {
    const message = JSON.parse(event.data), item = pending.get(message.id);
    if (!item) return;
    pending.delete(message.id); clearTimeout(item.timer);
    message.error ? item.reject(new Error(message.error.message)) : item.resolve(message.result);
  });
  const command = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++sequence;
    const timer = setTimeout(() => { pending.delete(id); reject(new Error(method + " timeout")); }, 10000);
    pending.set(id, { resolve, reject, timer });
    socket.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async expression => {
    const result = await command("Runtime.evaluate", { expression, returnByValue: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.text);
    return result.result?.value;
  };
  const waitFor = async (expression, message) => {
    for (let i = 0; i < 120; i++) {
      if (await evaluate(expression)) return;
      await delay(100);
    }
    assert.fail(message);
  };
  await command("Page.navigate", { url: `http://127.0.0.1:${server.address().port}/` });
  await waitFor("typeof window.renderCounselingFixture === 'function'", "Bundle komponen persetujuan konseling tidak siap.");
  const request = (overrides = {}) => ({
    id: "consent-uji",
    studentId: "student-uji",
    studentName: "Santri Uji",
    requesterUserId: "counselor-uji",
    requesterName: "Konselor Uji",
    guardianUserId: "guardian-uji",
    guardianName: "Wali Uji",
    sessionOn: "2026-12-31",
    scheduledAt: "2027-01-02T09:00:00+07:00",
    topicCode: "family",
    followUpOn: null,
    caseVisibility: "restricted",
    assignedCounselorUserIds: [],
    assignedCounselorNames: [],
    clientRequestId: "client-request-uji",
    consentTextVersion: "v2",
    studentDecision: "pending",
    guardianDecision: "approved",
    status: "pending",
    createdAt: "2026-12-30T08:00:00+07:00",
    consumedSessionId: null,
    ...overrides,
  });
  const render = (role, item) => evaluate(`window.renderCounselingFixture(${JSON.stringify(role)}, ${JSON.stringify(item)}); true`);

  await render("Santri", request());
  await waitFor("document.querySelector('button') && document.body.innerText.includes('Sesi konseling')", "Daftar persetujuan Santri tidak tampil.");
  assert.match(await evaluate("document.body.innerText"), /Catatan mentah sesi ini dapat dibaca/);
  assert.doesNotMatch(await evaluate("document.body.innerText"), /CATATAN_MENTAH_RAHASIA_TIDAK_BOLEH_TAMPIL/);
  assert.equal(await evaluate("[...document.querySelectorAll('button')].some(button => button.textContent.includes('Setuju'))"), true,
    "Santri harus dapat memutuskan permintaan valid yang masih pending.");
  await evaluate("[...document.querySelectorAll('button')].find(button => button.textContent.includes('Setuju')).click()");
  await waitFor("window.fixtureCounselingPosts.length === 1 && document.body.innerText.includes('Persetujuan Anda telah dicatat.')",
    "Keputusan Santri belum tersimpan dan terbaca kembali.");
  const studentPost = await evaluate("window.fixtureCounselingPosts[0]");
  assert.equal(studentPost.actorRole, "Santri");
  assert.equal(studentPost.requestId, "consent-uji");
  assert.equal(studentPost.body.decision, "approved");
  assert.equal(studentPost.body.consentTextVersion, "v2");
  assert.match(studentPost.body.clientRequestId, /^[0-9a-f-]{36}$/i);
  assert.equal(await evaluate("document.body.innerText.includes('Disetujui · menunggu konselor')"), true,
    "Status konseling harus berubah setelah keputusan dibaca ulang.");

  await render("Walisantri", request({ studentDecision: "approved", guardianDecision: "pending", status: "pending" }));
  await waitFor("document.body.innerText.includes('Santri Uji') && document.body.innerText.includes('Wali')", "Daftar persetujuan Wali tidak tampil.");
  assert.doesNotMatch(await evaluate("document.body.innerText"), /CATATAN_MENTAH_RAHASIA_TIDAK_BOLEH_TAMPIL/);
  await evaluate("[...document.querySelectorAll('button')].find(button => button.textContent.includes('Setuju')).click()");
  await waitFor("window.fixtureCounselingPosts.length === 1 && document.body.innerText.includes('Persetujuan Anda telah dicatat.')",
    "Keputusan Wali belum tersimpan.");
  const guardianPost = await evaluate("window.fixtureCounselingPosts[0]");
  assert.equal(guardianPost.actorRole, "Walisantri");
  assert.equal(guardianPost.body.decision, "approved");
  assert.equal(await evaluate("document.body.innerText.includes('Disetujui · menunggu konselor')"), true,
    "Persetujuan dua pihak harus menunggu tindakan konselor, bukan membuka catatan mentah.");

  await render("Santri", request({ consentTextVersion: "v1" }));
  await waitFor("document.body.innerText.includes('Versi informasi persetujuan ini belum')", "Versi persetujuan lama tidak ditandai.");
  assert.equal(await evaluate("[...document.querySelectorAll('button')].some(button => button.textContent.includes('Setuju'))"), false,
    "Versi persetujuan lama harus fail closed.");

  await render("Santri", request({ caseVisibility: "assigned_counselors", assignedCounselorUserIds: ["counselor-selected"], assignedCounselorNames: [] }));
  await waitFor("document.body.innerText.includes('Identitas pembaca catatan belum dapat diverifikasi')", "Daftar pembaca yang tidak lengkap tidak memunculkan penjelasan.");
  assert.equal(await evaluate("[...document.querySelectorAll('button')].some(button => button.textContent.includes('Setuju'))"), false,
    "Persetujuan harus nonaktif saat identitas pembaca catatan belum lengkap.");
  console.log("Uji browser persetujuan konseling Santri/Wali, privasi catatan, penyimpanan keputusan, dan fail-closed lulus.");
} catch (error) {
  testError = error;
} finally {
  socket?.close();
  const browserExit = new Promise(resolve => {
    if (browser.exitCode !== null || browser.signalCode !== null) resolve();
    else browser.once("exit", resolve);
  });
  if (process.platform === "win32" && browser.pid) {
    const stopped = spawnSync("taskkill.exe", ["/PID", String(browser.pid), "/T", "/F"], { windowsHide: true, encoding: "utf8" });
    if (stopped.error) console.warn(`Could not stop browser process tree: ${stopped.error.message}`);
    await Promise.race([browserExit, delay(5000)]);
  } else {
    browser.kill();
    await Promise.race([browserExit, delay(5000)]);
  }
  await new Promise(resolve => server.close(resolve));
  await delay(700);
  assert.equal(path.dirname(path.resolve(profile)), path.resolve(tmpdir()));
  assert.ok(path.basename(profile).startsWith("erp4-counseling-browser-"));
  try {
    rmSync(profile, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
  } catch (error) {
    if (testError) console.warn(`Temporary browser profile cleanup also failed: ${error.message}`);
    else throw error;
  }
  if (testError) throw testError;
}
