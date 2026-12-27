import assert from "node:assert/strict";

process.env.COUNSELING_ENCRYPTION_KEY = "31".repeat(32);
process.env.COUNSELING_FINGERPRINT_KEY = "42".repeat(32);

const {
  counselingAttachmentFingerprint,
  counselingAttachmentType,
  decryptBoardingCounselingNote,
  decryptCounselingAttachment,
  encryptBoardingCounselingNote,
  encryptBoardingCounselingSummary,
  encryptCounselingAttachment,
} = await import("../src/server/supabaseBoardingCounseling");

const tenantId = "d2910000-0000-4000-8000-000000000001";
const sessionId = "d2910000-0000-4000-8000-000000000002";
const attachmentId = "d2910000-0000-4000-8000-000000000003";
const plainText = "Dokumen simulasi konseling; bukan data santri nyata.";
const pdf = Buffer.from("%PDF-1.7\nsynthetic counseling attachment\n%%EOF\n", "utf8");

assert.equal(counselingAttachmentType(pdf, "application/pdf; charset=binary"), "application/pdf");
assert.throws(() => counselingAttachmentType(Buffer.from("bukan PDF"), "application/pdf"));
assert.throws(() => counselingAttachmentType(pdf, "application/octet-stream"));

const fingerprint = counselingAttachmentFingerprint(pdf);
assert.match(fingerprint, /^[0-9a-f]{64}$/);
const encrypted = encryptCounselingAttachment(
  pdf, tenantId, sessionId, attachmentId, "application/pdf", fingerprint,
);
const retry = encryptCounselingAttachment(
  pdf, tenantId, sessionId, attachmentId, "application/pdf", fingerprint,
);

assert.deepEqual(retry, encrypted, "retry with the reserved ID and same payload must be byte-identical");
assert.equal(encrypted.bytes.includes(Buffer.from("synthetic counseling attachment")), false,
  "stored attachment must not contain its plaintext");
assert.deepEqual(
  decryptCounselingAttachment(encrypted.bytes, tenantId, sessionId, attachmentId, "application/pdf"),
  pdf,
);
assert.throws(() => decryptCounselingAttachment(
  encrypted.bytes, "d2910000-0000-4000-8000-000000000011", sessionId, attachmentId, "application/pdf",
), "ciphertext must be bound to its tenant");
assert.throws(() => decryptCounselingAttachment(
  encrypted.bytes, tenantId, "d2910000-0000-4000-8000-000000000012", attachmentId, "application/pdf",
), "ciphertext must be bound to its case");
assert.throws(() => decryptCounselingAttachment(
  encrypted.bytes, tenantId, sessionId, attachmentId, "image/jpeg",
), "ciphertext must be bound to its content type");

const tampered = Buffer.from(encrypted.bytes);
tampered[tampered.length - 1] ^= 0x01;
assert.throws(() => decryptCounselingAttachment(
  tampered, tenantId, sessionId, attachmentId, "application/pdf",
), "authentication tag must reject altered ciphertext");

const encryptedNote = encryptBoardingCounselingNote(plainText);
assert.notEqual(encryptedNote, plainText);
assert.equal(decryptBoardingCounselingNote(encryptedNote), plainText);
assert.throws(() => decryptBoardingCounselingNote(
  encryptedNote.slice(0, -1) + (encryptedNote.endsWith("0") ? "1" : "0"),
),
  "note authentication tag must reject altered data");

const summaryText = "Rencana tindak lanjut yang disampaikan secara terpisah kepada Santri.";
const encryptedSummary = encryptBoardingCounselingSummary(summaryText);
assert.notEqual(encryptedSummary, summaryText, "shared summary must be encrypted before storage");
assert.equal(decryptBoardingCounselingNote(encryptedSummary), summaryText,
  "the encrypted summary can be recovered with the protected server key");
assert.throws(() => encryptBoardingCounselingSummary("x".repeat(2001)),
  "shared summaries must respect the UTF-8 byte limit");

// A recovery drill swaps the active configuration, then restores the protected
// fixture keys. Ciphertext and keyed fingerprints must match after restoration.
const backedUpEncryptionKey = process.env.COUNSELING_ENCRYPTION_KEY;
const backedUpFingerprintKey = process.env.COUNSELING_FINGERPRINT_KEY;
process.env.COUNSELING_ENCRYPTION_KEY = "53".repeat(32);
process.env.COUNSELING_FINGERPRINT_KEY = "64".repeat(32);
assert.throws(() => decryptBoardingCounselingNote(encryptedNote),
  "ciphertext must not decrypt with an unrelated replacement key");
assert.notEqual(counselingAttachmentFingerprint(pdf), fingerprint,
  "fingerprints must be bound to the restored fingerprint key");
process.env.COUNSELING_ENCRYPTION_KEY = backedUpEncryptionKey;
process.env.COUNSELING_FINGERPRINT_KEY = backedUpFingerprintKey;
assert.equal(decryptBoardingCounselingNote(encryptedNote), plainText,
  "restoring the original key must make existing ciphertext readable");
assert.equal(counselingAttachmentFingerprint(pdf), fingerprint,
  "restoring the original fingerprint key must preserve request identity");

console.log("Counseling crypto tests passed: private attachment validation, authenticated encryption, tenant/case binding, tamper rejection, note encryption, selected-summary encryption, and synthetic key recovery.");
