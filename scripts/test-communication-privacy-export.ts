import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildCommunicationAuditEvidencePackage, buildCommunicationPrivacyAuditRows, COMMUNICATION_PRIVACY_AUDIT_HEADERS, buildCommunicationTicketAuditRows, COMMUNICATION_TICKET_AUDIT_HEADERS } from "../src/utils/communicationPrivacyExport";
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
      {
        eventType: "assigned",
        fromStatus: null,
        toStatus: "",
        actorRole: "Admin",
        actorDisplayName: "Nama petugas",
        previousAssigneeName: "Petugas lama",
        assigneeName: "Petugas baru",
        createdAt: "2026-12-31T02:30:00.000Z",
      },
    ],
  },
];
const ticketRows = buildCommunicationTicketAuditRows(ticketAuditInput);
assert.equal(ticketRows.length, 3, "ticket history produces one metadata row per event");
assert.equal(ticketRows[0]["Kategori"], "Teknis");
assert.equal(ticketRows[1]["Status sebelumnya"], "Terbuka");
assert.equal(ticketRows[1]["Status tercatat"], "Diproses");
assert.equal(ticketRows[1]["Peran petugas"], "Super Admin");
assert.equal(ticketRows[2]["Jenis perubahan"], "Penanggung jawab diubah");
assert.equal(ticketRows[2]["Status tercatat"], "", "assignment history does not appear as a status change");
assert.ok(!Object.keys(ticketRows[0]).some((key) => /nama|subjek|uraian|isi/i.test(key)), "ticket export has no personal or free-text columns");
const ticketCsv = encodeTransferCsv(COMMUNICATION_TICKET_AUDIT_HEADERS, ticketRows);
assert.match(ticketCsv, /"'=2\+2"/, "ticket identifiers are safe against spreadsheet formulas");
assert.ok(!ticketCsv.includes("Nama calon") && !ticketCsv.includes("Isi tiket") && !ticketCsv.includes("Nama petugas"), "ticket CSV excludes names and contents");

const evidencePackage = buildCommunicationAuditEvidencePackage({
  startedAt: "2026-12-31T04:00:00.000Z",
  completedAt: "2026-12-31T04:00:05.000Z",
  sourceReadWindows: {
    tickets: { startedAt: "2026-12-31T04:00:00.100Z", completedAt: "2026-12-31T04:00:00.500Z" },
    privacyRequests: { startedAt: "2026-12-31T04:00:00.600Z", completedAt: "2026-12-31T04:00:04.000Z" },
    accessReviewHistory: { startedAt: "2026-12-31T04:00:04.100Z", completedAt: "2026-12-31T04:00:04.500Z" },
  },
  ticketCount: 1,
  privacyRequestCount: 2,
  ticketRows,
  privacyRows: rows,
  accessReview: {
    reviewMonth: "2026-12-01",
    profileCount: 4,
    activeProfileCount: 3,
    inactiveProfileCount: 1,
    snapshotSha256: "a".repeat(64),
    history: [{
      reviewMonth: "2026-12-01",
      reviewerRole: "admin",
      profileCount: 4,
      activeProfileCount: 3,
      inactiveProfileCount: 1,
      snapshotSha256: "a".repeat(64),
      reviewedAt: "2026-12-31T03:59:00.000Z",
    }],
  },
});
assert.equal(evidencePackage.schema, "erp4.communication-audit-evidence");
assert.equal(evidencePackage.readWindow.consistentDatabaseSnapshot, false);
assert.deepEqual(evidencePackage.sourceReadWindows.privacyRequests, {
  startedAt: "2026-12-31T04:00:00.600Z",
  completedAt: "2026-12-31T04:00:04.000Z",
}, "each audit source records its own read interval");
assert.deepEqual(evidencePackage.sourceReadWindows.tickets, {
  startedAt: "2026-12-31T04:00:00.100Z",
  completedAt: "2026-12-31T04:00:00.500Z",
}, "helpdesk metadata is freshly read for the exported package");
assert.equal(evidencePackage.coverage.privacyRequests.maximumSourceRecords, 10000);
assert.equal(evidencePackage.coverage.accessReviewHistory.maximumSourceRecords, 12);
const evidenceJson = JSON.stringify(evidencePackage);
assert.ok(!evidenceJson.includes("Nama calon") && !evidenceJson.includes("Isi tiket") && !evidenceJson.includes("Nama petugas"), "combined package excludes personal names and free-text contents");
assert.ok(evidencePackage.limitations.some((item) => item.includes("bukan sertifikasi")));

const hub = readFileSync(new URL("../src/pages/SupabaseCommunicationHub.tsx", import.meta.url), "utf8");
assert.match(hub, /Ekspor audit tiket/);
assert.match(hub, /const canExportTicketAudit = \["Admin", "SuperAdmin"\]\.includes\(role\)/);
assert.match(hub, /canExportTicketAudit =[\s\S]{0,400}communication\.field\.ticket-roster/);
assert.match(hub, /canExportTicketAudit =[\s\S]{0,400}&& canTransitionTicket;/, "export requires the existing ticket-management permission");
assert.match(hub, /Nama dan isi tiket tidak disertakan/);
assert.match(hub, /communication\.tab\.privacy-requests/);
assert.match(hub, /communication\.action\.manage-privacy-requests/);
assert.match(hub, /users\.action\.manage-access/);
assert.match(hub, /\/api\/users\/access-reviews\/monthly/);
assert.match(hub, /page < 100/);
assert.match(hub, /Unduh paket bukti audit/);
assert.match(hub, /const ticketPayload = await requestCommunication\("\/api\/communication\/ops"\)/, "audit package refreshes ticket metadata rather than using a stale screen snapshot");
assert.match(hub, /sourceReadWindows:/, "audit package records per-source read windows");

console.log("Communication privacy and helpdesk audit CSV exports passed.");

