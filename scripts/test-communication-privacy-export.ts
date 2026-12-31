import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildCommunicationPrivacyAuditRows, COMMUNICATION_PRIVACY_AUDIT_HEADERS, buildCommunicationTicketAuditRows, COMMUNICATION_TICKET_AUDIT_HEADERS } from "../src/utils/communicationPrivacyExport";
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


const ticketAuditInput = [
  {
    id: "=2+2",
    category: "Teknis",
    status: "in_progress",
    createdAt: "2026-12-31T01:00:00.000Z",
    resolvedAt: null,
    subject: "Nama calon yang bersifat pribadi",
    description: "Isi tiket yang tidak boleh diekspor",
    requestedByName: "Nama pemohon",
    events: [
      {
        eventType: "created",
        fromStatus: null,
        toStatus: "open",
        actorRole: "Admin",
        actorDisplayName: "Nama petugas",
        createdAt: "2026-12-31T01:00:00.000Z",
      },
      {
        eventType: "status_changed",
        fromStatus: "open",
        toStatus: "in_progress",
        actorRole: "Super Admin",
        actorDisplayName: "Nama petugas lain",
        createdAt: "2026-12-31T02:00:00.000Z",
      },
    ],
  },
];
const ticketRows = buildCommunicationTicketAuditRows(ticketAuditInput);
assert.equal(ticketRows.length, 2, "ticket history produces one metadata row per event");
assert.equal(ticketRows[0]["Kategori"], "Teknis");
assert.equal(ticketRows[1]["Status sebelumnya"], "Terbuka");
assert.equal(ticketRows[1]["Status tercatat"], "Diproses");
assert.equal(ticketRows[1]["Peran petugas"], "Super Admin");
assert.ok(!Object.keys(ticketRows[0]).some((key) => /nama|subjek|uraian|isi/i.test(key)), "ticket export has no personal or free-text columns");
const ticketCsv = encodeTransferCsv(COMMUNICATION_TICKET_AUDIT_HEADERS, ticketRows);
assert.match(ticketCsv, /"'=2\+2"/, "ticket identifiers are safe against spreadsheet formulas");
assert.ok(!ticketCsv.includes("Nama calon") && !ticketCsv.includes("Isi tiket") && !ticketCsv.includes("Nama petugas"), "ticket CSV excludes names and contents");

const hub = readFileSync(new URL("../src/pages/SupabaseCommunicationHub.tsx", import.meta.url), "utf8");
assert.match(hub, /Ekspor audit tiket/);
assert.match(hub, /const canExportTicketAudit = \["Admin", "SuperAdmin"\]\.includes\(role\)/);
assert.match(hub, /canExportTicketAudit =[\s\S]{0,400}communication\.field\.ticket-roster/);
assert.match(hub, /canExportTicketAudit =[\s\S]{0,400}&& canTransitionTicket;/, "export requires the existing ticket-management permission");
assert.match(hub, /Nama dan isi tiket tidak disertakan/);

console.log("Communication privacy and helpdesk audit CSV exports passed.");

