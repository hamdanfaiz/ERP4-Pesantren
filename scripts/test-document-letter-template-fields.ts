import assert from "node:assert/strict";
import { fillLetterTemplate, hasUnresolvedLetterFields, invalidLetterTemplateFields, LETTER_TEMPLATE_FIELDS } from "../src/lib/documentLetterTemplateFields";

const letter = { number: "001/UND/2026", date: "2026-12-21", subject: "Undangan $ rapat",
  sender: "Kepala Pesantren", recipient: "Wali Santri" };
const template = "{{nomor}} · {{tanggal}} · {{perihal}}\nDari {{pengirim}} kepada {{ penerima }}. {{nomor}}";
assert.deepEqual(invalidLetterTemplateFields(template), []);
assert.equal(fillLetterTemplate(template, letter),
  "001/UND/2026 · 21 Desember 2026 · Undangan $ rapat\nDari Kepala Pesantren kepada Wali Santri. 001/UND/2026");
assert.equal(hasUnresolvedLetterFields(fillLetterTemplate(template, letter)), false);
const missing = fillLetterTemplate("Kepada {{penerima}} dan {{rahasia}}", { ...letter, recipient: null });
assert.equal(missing, "Kepada {{penerima}} dan {{rahasia}}");
assert.equal(hasUnresolvedLetterFields(missing), true);
assert.deepEqual(invalidLetterTemplateFields("{{rahasia}} {{rahasia}}"), ["rahasia"]);
assert.deepEqual(invalidLetterTemplateFields("{{nomor"), ["format"]);
assert.deepEqual(invalidLetterTemplateFields("teks}}"), ["format"]);
assert.equal(fillLetterTemplate("{{tanggal}}", { date: null }), "{{tanggal}}");
for (const field of LETTER_TEMPLATE_FIELDS) assert.deepEqual(invalidLetterTemplateFields("{{" + field.key + "}}"), []);
console.log("Kolom templat surat lulus.");
