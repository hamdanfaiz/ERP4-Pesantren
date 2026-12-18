import assert from "node:assert/strict";
import { annualReportDeadline, foundationAuditIndicator } from "../src/lib/foundationReportingAdvisory";

assert.equal(annualReportDeadline("2026-12-31"), "2027-05-31");
assert.equal(annualReportDeadline("2027-09-30"), "2028-02-29");
assert.equal(annualReportDeadline("2026-09-30"), "2027-02-28");
assert.equal(annualReportDeadline("2026-02-30"), null);
assert.equal(annualReportDeadline(""), null);
assert.equal(foundationAuditIndicator("", ""), "incomplete");
assert.equal(foundationAuditIndicator("499999999", "19999999999"), "below");
assert.equal(foundationAuditIndicator("500000000", ""), "review");
assert.equal(foundationAuditIndicator("", "20000000000"), "review");
assert.equal(foundationAuditIndicator("0", "0"), "below");
assert.equal(foundationAuditIndicator("-1", "0"), "invalid");
assert.equal(foundationAuditIndicator("500.000.000", "0"), "invalid");
console.log("Indikator laporan yayasan dan batas tanggal lulus.");
