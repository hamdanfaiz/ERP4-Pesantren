import assert from "node:assert/strict";
import { passwordRecoveryErrorMessage } from "../src/utils/passwordRecoveryErrorMessage";
import { isPasswordRecoveryCallback } from "../src/utils/passwordRecoveryRoute";

assert.match(passwordRecoveryErrorMessage({ status: 429, code: "over_email_send_rate_limit" }), /Batas email pemulihan proyek.*Jangan kirim permintaan berulang\./);
assert.match(
  passwordRecoveryErrorMessage(new Error("429: email rate limit exceeded")),
  /Batas email pemulihan proyek.*Jangan kirim permintaan berulang\./,
);
assert.match(passwordRecoveryErrorMessage({ status: 400, message: "Invalid redirect URL" }), /Alamat aplikasi belum diizinkan/);
assert.match(passwordRecoveryErrorMessage({ status: 500, message: "SMTP unavailable" }), /Permintaan pemulihan belum dapat diproses/);

assert.equal(isPasswordRecoveryCallback({ search: "?passwordRecovery=1", hash: "" }), true);
assert.equal(isPasswordRecoveryCallback({ search: "", hash: "#access_token=synthetic&refresh_token=synthetic&type=recovery" }), true);
assert.equal(isPasswordRecoveryCallback({ search: "?code=synthetic&type=recovery", hash: "" }), true);
assert.equal(isPasswordRecoveryCallback({ search: "?type=recovery", hash: "" }), false);
assert.equal(isPasswordRecoveryCallback({ search: "", hash: "#access_token=synthetic&type=invite" }), false);


const originalValues = {
  supabaseUrl: process.env.SUPABASE_URL,
  supabaseSecretKey: process.env.SUPABASE_SECRET_KEY,
  appUrl: process.env.APP_URL,
  publicAppUrl: process.env.PUBLIC_APP_URL,
  authRedirectAllowedOrigins: process.env.AUTH_REDIRECT_ALLOWED_ORIGINS,
  nodeEnv: process.env.NODE_ENV,
};

process.env.SUPABASE_URL = "https://supabase.test";
process.env.SUPABASE_SECRET_KEY = "sb_secret_test_only";
delete process.env.APP_URL;
process.env.PUBLIC_APP_URL = "https://erp.example.test";

const originalFetch = globalThis.fetch;
let capturedUrl = "";
let capturedBody: Record<string, unknown> | null = null;
let fetchCallCount = 0;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  fetchCallCount += 1;
  capturedUrl = new URL(input instanceof Request ? input.url : String(input)).href;
  capturedBody = JSON.parse(String(init?.body || "{}")) as Record<string, unknown>;
  return new Response(JSON.stringify({
    action_link: "https://supabase.test/auth/v1/verify?token=test&type=recovery",
    user: { id: "e0000000-0000-4000-8000-000000000001", email: "admin@example.test" },
  }), { status: 200, headers: { "Content-Type": "application/json" } });
}) as typeof fetch;

try {
  const { createRecoveryLink } = await import("../src/server/identityStore");
  const link = await createRecoveryLink("admin@example.test");

  assert.equal(link, "https://supabase.test/auth/v1/verify?token=test&type=recovery");
  const requestUrl = new URL(capturedUrl);
  assert.equal(requestUrl.pathname, "/auth/v1/admin/generate_link");
  assert.equal(requestUrl.searchParams.get("redirect_to"), "https://erp.example.test/?passwordRecovery=1");
  assert.equal(capturedBody?.type, "recovery");
  assert.equal(capturedBody?.email, "admin@example.test");

  process.env.NODE_ENV = "development";
  process.env.PUBLIC_APP_URL = "http://localhost:3000";
  await createRecoveryLink("admin@example.test");
  assert.equal(new URL(capturedUrl).searchParams.get("redirect_to"), "http://localhost:3000/?passwordRecovery=1",
    "localhost tetap dapat digunakan oleh lingkungan pengembangan");

  const developmentRequestUrl = capturedUrl;
  process.env.NODE_ENV = "production";
  for (const localUrl of [
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    "https://127.0.0.2:3000",
    "https://127.1:3000",
    "https://2130706433:3000",
    "https://[::1]:3000",
    "https://[::ffff:127.0.0.1]:3000",
    "https://erp.localhost",
    "https://localhost.",
  ]) {
    process.env.PUBLIC_APP_URL = localUrl;
    const callsBeforeInvalidRedirect = fetchCallCount;
    await assert.rejects(
      () => createRecoveryLink("admin@example.test"),
      /tidak boleh mengarah ke localhost pada layanan production/,
      `tautan pemulihan production harus gagal tertutup untuk ${localUrl}`,
    );
    assert.equal(fetchCallCount, callsBeforeInvalidRedirect, "konfigurasi loopback ditolak sebelum permintaan tautan dikirim");
  }

  process.env.PUBLIC_APP_URL = "https://erp.example.test";
  process.env.AUTH_REDIRECT_ALLOWED_ORIGINS = "https://preview.example.test, https://another-preview.example.test";
  const previewLink = await createRecoveryLink("admin@example.test", "https://preview.example.test");
  assert.equal(previewLink, "https://supabase.test/auth/v1/verify?token=test&type=recovery");
  assert.equal(new URL(capturedUrl).searchParams.get("redirect_to"), "https://preview.example.test/?passwordRecovery=1");

  const callsBeforeUntrustedOrigin = fetchCallCount;
  await assert.rejects(
    () => createRecoveryLink("admin@example.test", "https://attacker.example.test"),
    /Asal aplikasi tidak ada dalam daftar redirect Auth yang diizinkan/,
  );
  assert.equal(fetchCallCount, callsBeforeUntrustedOrigin, "origin tak dikenal ditolak sebelum tautan dibuat");
  await assert.rejects(
    () => createRecoveryLink("admin@example.test", "https://preview.example.test.evil.invalid"),
    /Asal aplikasi tidak ada dalam daftar redirect Auth yang diizinkan/,
  );
  await assert.rejects(
    () => createRecoveryLink("admin@example.test", "https://preview.example.test/path"),
    /Asal permintaan harus berupa origin HTTPS yang diizinkan/,
  );

  console.log("Auth recovery redirect passed: recovery links use only configured or exact allowlisted origins.");
} finally {
  globalThis.fetch = originalFetch;
  if (originalValues.supabaseUrl === undefined) delete process.env.SUPABASE_URL;
  else process.env.SUPABASE_URL = originalValues.supabaseUrl;
  if (originalValues.supabaseSecretKey === undefined) delete process.env.SUPABASE_SECRET_KEY;
  else process.env.SUPABASE_SECRET_KEY = originalValues.supabaseSecretKey;
  if (originalValues.appUrl === undefined) delete process.env.APP_URL;
  else process.env.APP_URL = originalValues.appUrl;
  if (originalValues.publicAppUrl === undefined) delete process.env.PUBLIC_APP_URL;
  else process.env.PUBLIC_APP_URL = originalValues.publicAppUrl;
  if (originalValues.authRedirectAllowedOrigins === undefined) delete process.env.AUTH_REDIRECT_ALLOWED_ORIGINS;
  else process.env.AUTH_REDIRECT_ALLOWED_ORIGINS = originalValues.authRedirectAllowedOrigins;
  if (originalValues.nodeEnv === undefined) delete process.env.NODE_ENV;
  else process.env.NODE_ENV = originalValues.nodeEnv;
}


