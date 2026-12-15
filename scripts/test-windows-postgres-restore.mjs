import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import net from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { Readable, Writable } from "node:stream";
import { encryptArchive, verifyArchive, decryptArchive } from "./encrypted-archive.mjs";
// Synthetic data only. The temporary server binds to loopback and is never installed as a service.
assert.equal(process.platform, "win32");
const bin = process.env.ERP4_SYNTH_PG_BIN;
assert.ok(bin && path.isAbsolute(bin), "Set ERP4_SYNTH_PG_BIN to a trusted PostgreSQL 17 bin directory.");
const base = mkdtempSync(path.join(tmpdir(), "erp4-pg17-restore-"));
const data = path.join(base, "cluster"), archive = path.join(base, "synthetic.enc");
const key = randomBytes(32);
let started = false;
function run(exe, args, input) {
  const result = spawnSync(path.join(bin, exe + ".exe"), args, { input, windowsHide: true, stdio: exe === "pg_ctl" ? "ignore" : "pipe", timeout: 120000, env: { ...Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^PG[A-Z_]/i.test(key))), PGCONNECT_TIMEOUT: "5" }, maxBuffer: 16 * 1024 * 1024 });
  if (result.error || result.status !== 0) throw new Error(exe + " failed (" + (result.status ?? result.error?.code ?? "unknown") + ").");
  return result.stdout;
}
const port = await new Promise((resolve, reject) => {
  const server = net.createServer();
  server.once("error", reject).listen(0, "127.0.0.1", () => {
    const p = server.address().port; server.close(error => error ? reject(error) : resolve(p));
  });
});
const connection = ["-h","127.0.0.1","-p",String(port),"-U","postgres"];
const sql = (db, statement) => run("psql", [...connection,"-d",db,"-X","-q","-At","-v","ON_ERROR_STOP=1","-c",statement]).toString().trim();
try {
  run("initdb", ["-D",data,"-A","trust","-U","postgres","-E","UTF8","--no-locale"]);
  run("pg_ctl", ["-D",data,"-l",path.join(base,"postgres.log"),"-o","-h 127.0.0.1 -p " + port,"-w","start"]);
  started = true;
  sql("postgres", "CREATE SCHEMA app; CREATE TABLE app.tenants(id integer PRIMARY KEY); CREATE TABLE app.students(id integer PRIMARY KEY, tenant_id integer NOT NULL REFERENCES app.tenants(id)); ALTER TABLE app.students ENABLE ROW LEVEL SECURITY; ALTER TABLE app.students FORCE ROW LEVEL SECURITY; CREATE POLICY tenant_read ON app.students FOR SELECT USING (tenant_id = 1); INSERT INTO app.tenants VALUES (1),(2); INSERT INTO app.students VALUES (1,1),(2,2);");
  const dump = run("pg_dump", [...connection,"-d","postgres","-Fc"]);
  await encryptArchive(Readable.from([dump]), archive, key); dump.fill(0);
  await verifyArchive(archive, key);
  sql("postgres", "CREATE DATABASE restored");
  const chunks = [];
  await decryptArchive(archive, key, new Writable({ write(chunk, _enc, done) { chunks.push(Buffer.from(chunk)); done(); } }));
  const plaintext = Buffer.concat(chunks);
  try { run("pg_restore", [...connection,"-d","restored","--exit-on-error"], plaintext); }
  finally { plaintext.fill(0); for (const chunk of chunks) chunk.fill(0); }
  assert.equal(sql("restored", "SELECT count(*) FROM app.students"), "2");
  assert.equal(sql("restored", "SELECT count(*) FROM app.students s JOIN app.tenants t ON t.id=s.tenant_id"), "2");
  assert.equal(sql("restored", "SELECT relrowsecurity AND relforcerowsecurity FROM pg_class WHERE oid='app.students'::regclass"), "t");
  assert.equal(sql("restored", "SELECT count(*) FROM pg_policies WHERE schemaname='app' AND policyname='tenant_read'"), "1");
  console.log("Windows PostgreSQL 17 synthetic encrypted backup and restore passed.");
} finally {
  key.fill(0);
  if (started || existsSync(path.join(data,"postmaster.pid"))) {
    started = true;
    try { run("pg_ctl", ["-D",data,"-m","fast","-w","stop"]); started=false; }
    catch { console.error("Synthetic PostgreSQL stop failed; temporary cluster retained."); process.exitCode = 1; }
  }
  const resolved=path.resolve(base), parent=path.resolve(tmpdir());
  assert.equal(path.dirname(resolved),parent);
  assert.ok(path.basename(resolved).startsWith("erp4-pg17-restore-"));
  if (!started) rmSync(resolved,{recursive:true,force:true,maxRetries:10,retryDelay:200});
}