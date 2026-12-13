import assert from "node:assert/strict";
import { buildPpdbCandidatesCsv } from "../src/utils/ppdbCsvExport";

const candidate = {
  registrationId: "PPDB-2026-0001",
  name: "=HYPERLINK(\"https://example.invalid\",\"Buka\")",
  previousSchool: "SD, \"Harapan\"",
  grade: "Kelas VII",
  gender: "P",
  phone: "081234567890",
  email: "calon@example.invalid",
  dateApplied: "2026-12-14",
  stage: "Interview",
};

const directoryOnly = buildPpdbCandidatesCsv([candidate], {
  candidateDirectory: true,
  candidateContact: false,
  selectionStatus: false,
});
assert.ok(directoryOnly.startsWith("\uFEFF"), "CSV uses a UTF-8 BOM for common spreadsheet compatibility");
assert.match(directoryOnly, /"Nomor pendaftaran","Nama calon santri","Asal sekolah","Jenjang tujuan","Jenis kelamin"/);
assert.match(directoryOnly, /"'\=HYPERLINK\(""https:\/\/example\.invalid"",""Buka""\)"/, "formula-like text is neutralized and CSV quotes are escaped");
assert.match(directoryOnly, /"SD, ""Harapan"""/, "commas and quotes are encoded as valid CSV cells");
assert.doesNotMatch(directoryOnly, /Telepon|Email|Tahap seleksi|Interview|081234567890|calon@example\.invalid/);

const contactAndStage = buildPpdbCandidatesCsv([candidate], {
  candidateDirectory: true,
  candidateContact: true,
  selectionStatus: true,
});
assert.match(contactAndStage, /"Telepon","Email","Tanggal mendaftar","Tahap seleksi"/);
assert.match(contactAndStage, /"081234567890","calon@example\.invalid","2026-12-14","Wawancara"/);

assert.throws(() => buildPpdbCandidatesCsv([candidate], {
  candidateDirectory: false,
  candidateContact: true,
  selectionStatus: true,
}), /Izin identitas calon santri diperlukan/);

console.log("PPDB CSV export checks passed.");
