import assert from "node:assert/strict";
import { withTahfidzCertificate } from "../src/server/tahfidzAutomaticCertificate";

async function main() {
  let calls = 0;
  const issue = async () => { calls++; return { certificateNumber: "THF/2026/000001" }; };
  const completed = { success: true, sessionId: "exam", alreadyApplied: false };
  assert.deepEqual(await withTahfidzCertificate(completed, "pass", "Ustadz", {}, issue),
    { ...completed, certificateNumber: "THF/2026/000001" });
  assert.equal(calls, 1);
  assert.deepEqual(await withTahfidzCertificate(completed, "retest", "Admin", {}, issue), completed);
  assert.deepEqual(await withTahfidzCertificate(completed, "pass", "Ustadz", { "tahfidz.action.issue-certificate": false }, issue), completed);
  assert.deepEqual(await withTahfidzCertificate(completed, "pass", "Admin", { "tahfidz.action.print-certificate": false }, issue), completed);
  assert.deepEqual(await withTahfidzCertificate({ success: false }, "pass", "Admin", {}, issue), { success: false });
  assert.equal(calls, 1, "no issuance without a completed passing exam and permissions");
  assert.deepEqual(await withTahfidzCertificate(completed, "pass", "Admin", {}, async () => { throw new Error("unavailable"); }),
    { ...completed, certificatePending: true });
  assert.deepEqual(await withTahfidzCertificate(completed, "pass", "Admin", {}, async () => ({})),
    { ...completed, certificatePending: true });
  console.log("Uji penerbitan sertifikat Tahfidz otomatis lulus.");
}
void main().catch(error => { console.error(error); process.exitCode = 1; });
