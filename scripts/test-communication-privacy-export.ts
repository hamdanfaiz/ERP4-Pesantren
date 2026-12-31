import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildCommunicationPrivacyAuditRows, COMMUNICATION_PRIVACY_AUDIT_HEADERS } from "../src/utils/communicationPrivacyExport";
import { encodeTransferCsv } from "../src/utils/dataTransferCsv";

const rows = buildCommunicationPrivacyAuditRows([
  {
    case_reference: "KASUS-001",
    request_type: "access",
    status: "in_review",
    created_at: "2026-12-31T01:00:00.000Z",
    events: [
      { status: "received", actorRole: "Admin", created_at: "2026-12-31T01:00:00.000Z" },
      { status: "in_review", actorRole: "Super Admin", created_at: "2026-12-31T02:00:00.000Z" },
    ],
  },
  {
    case_reference: "=2+2",
    request_type: "unknown-type",
    status: "received",
    created_at: "2026-12-31T03:00:00.000Z",
    events: [],
  },
]);

assert.equal(rows.length, 3, "requests without events still produce one auditable row");
assert.equal(rows[0]["Jenis permintaan"], "Akses");
assert.equal(rows[0]["Status saat ini"], "Ditinjau");
assert.equal(rows[1]["Peran petugas"], "Super Admin");
assert.equal(rows[2]["Status riwayat"], "");
assert.equal(rows[2]["Waktu perubahan (UTC)"], "");
assert.ok(!Object.keys(rows[0]).some((key) => /nama|isi|konten/i.test(key)), "export excludes personal names and request contents");

const csv = encodeTransferCsv(COMMUNICATION_PRIVACY_AUDIT_HEADERS, rows);
assert.ok(csv.startsWith("\uFEFF"), "CSV includes a UTF-8 BOM for spreadsheet compatibility");
assert.match(csv, /"'=2\+2"/, "spreadsheet formula-like references are neutralized");
assert.ok(csv.includes("\r\n"), "CSV uses Windows-compatible line endings");

const component = readFileSync(new URL("../src/components/CommunicationPrivacyWorkspace.tsx", import.meta.url), "utf8");
assert.match(component, /Ekspor halaman CSV/);
assert.match(component, /maksimal 100 permintaan/);

console.log("Communication privacy audit CSV export passed.");

