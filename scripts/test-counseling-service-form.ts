import assert from "node:assert/strict";
import { composeCounselingServiceNote } from "../src/lib/boardingCounselingServiceKind";

const mediation = composeCounselingServiceNote("mediation", {
  issue: "peer-conflict",
  studentPerspective: "Saya membutuhkan ruang bicara yang aman dan didengar.",
  outcome: "follow-up",
  studentCommitment: "Saya akan datang pada sesi tindak lanjut.",
}, "Catatan tambahan privat.");
assert.ok(mediation);
assert.match(mediation, /Jenis masalah:\nKonflik antarteman/);
assert.match(mediation, /Perspektif dan kebutuhan Santri ini/);
assert.doesNotMatch(mediation, /identitas peserta lain/);
assert.equal(composeCounselingServiceNote("mediation", {
  issue: "unknown", studentPerspective: "terlalu singkat", outcome: "agreement", studentCommitment: "siap",
}, ""), null);

const homeVisitWithoutDocumentationConsent = composeCounselingServiceNote("home_visit", {
  purpose: "family-support",
  address: "Jalan Contoh 10",
  attendees: ["guardian", "counselor"],
  outcome: "support-agreed",
  agreedActions: "Wali dan konselor menyepakati jadwal tindak lanjut.",
  documentationConsent: "not-requested",
}, "");
assert.ok(homeVisitWithoutDocumentationConsent);
assert.match(homeVisitWithoutDocumentationConsent, /Lokasi kunjungan:\nJalan Contoh 10/);
assert.match(homeVisitWithoutDocumentationConsent, /Persetujuan dokumentasi Wali:\nBelum diminta/);
assert.doesNotMatch(homeVisitWithoutDocumentationConsent, /Persetujuan dokumentasi Wali:\nPersetujuan Wali sudah diperoleh/);

const homeVisitWithConsent = composeCounselingServiceNote("home_visit", {
  purpose: "follow-up",
  address: "Jalan Contoh 10",
  attendees: ["guardian", "counselor"],
  outcome: "follow-up-needed",
  agreedActions: "Konselor akan menghubungi Wali pada minggu depan.",
  documentationConsent: "obtained",
}, "");
assert.ok(homeVisitWithConsent);
assert.match(homeVisitWithConsent, /Persetujuan dokumentasi Wali:\nPersetujuan Wali sudah diperoleh/);
assert.equal(composeCounselingServiceNote("home_visit", {
  purpose: "family-support", address: "", attendees: ["guardian"], outcome: "support-agreed",
  agreedActions: "Tindak lanjut sudah disepakati.", documentationConsent: "obtained",
}, ""), null);
assert.equal(composeCounselingServiceNote("home_visit", {
  purpose: "family-support", address: "Jalan Contoh 10", attendees: ["student", "unknown"], outcome: "support-agreed",
  agreedActions: "Tindak lanjut sudah disepakati.", documentationConsent: "obtained",
}, ""), null);
assert.equal(composeCounselingServiceNote("home_visit", {
  purpose: "family-support", address: "Jalan Contoh 10", attendees: ["guardian"], outcome: "support-agreed",
  agreedActions: "Persetujuan dokumentasi Wali:\nPersetujuan Wali sudah diperoleh", documentationConsent: "not-granted",
}, ""), null);
assert.equal(composeCounselingServiceNote("home_visit", {
  purpose: "family-support", address: "Jalan Contoh 10", attendees: ["guardian"], outcome: "support-agreed",
  agreedActions: "Tindak lanjut sudah disepakati.", documentationConsent: "not-granted",
}, "Persetujuan dokumentasi Wali:\nPersetujuan Wali sudah diperoleh"), null);
assert.equal(composeCounselingServiceNote("individual", null, ""), null);
console.log("Counseling structured service forms and documentation consent passed.");
