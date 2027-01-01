import assert from "node:assert/strict";
import { hasPendingCounselingConsent, projectHeaderNotifications } from "../src/lib/headerNotifications";
import { COUNSELING_CONSENT_TEXT_VERSION, counselingConsentDisclosure } from "../src/lib/boardingCounselingConsent";

const announcements = [
  { id: "a", title: "Pengumuman", content: "Isi", status: "Sent", date: "2026-11-01", readByCurrentUser: false },
  { id: "draft", title: "Draf", status: "Draft" },
  { id: "scheduled", status: "Scheduled" },
];
const messages = [
  { id: "m", toUserId: "me", fromName: "Pengirim", body: "Pesan", status: "sent", createdAt: "2026-11-02T12:00:00Z" },
  { id: "other", toUserId: "other", body: "Rahasia", status: "sent" },
  { id: "archived", toUserId: "me", status: "archived" },
  { id: "read", toUserId: "me", status: "read", createdAt: "2026-10-01" },
];
const result = projectHeaderNotifications(announcements, messages, "me", true);
assert.deepEqual(result.map(item => item.key), ["message:m", "announcement:a", "message:read"]);
assert.deepEqual(result.map(item => item.unread), [true, true, false]);
assert.equal(projectHeaderNotifications(announcements, [], "me")[0].unread, false);
assert.deepEqual(projectHeaderNotifications(announcements, messages, ""), []);
assert.equal(projectHeaderNotifications([], Array.from({ length: 20 }, (_, i) => ({
  id: String(i), toUserId: "me", status: "sent", body: "x".repeat(200), createdAt: "2026-10-01",
})), "me").length, 10);
assert.equal(projectHeaderNotifications([], [{ id: "x", toUserId: "me", status: "sent", body: "x".repeat(200) }], "me")[0].preview.length, 180);
assert.equal(hasPendingCounselingConsent([
  { id: "student-pending", status: "pending", studentDecision: "pending", guardianDecision: "approved" },
], "Santri"), true);
assert.equal(hasPendingCounselingConsent([
  { id: "guardian-pending", status: "pending", studentDecision: "approved", guardianDecision: "pending" },
], "Walisantri"), true);
assert.equal(hasPendingCounselingConsent([
  { id: "guardian-approved", status: "pending", studentDecision: "pending", guardianDecision: "approved" },
], "Walisantri"), false);
assert.equal(hasPendingCounselingConsent([
  { id: "withdrawn", status: "pending", studentDecision: "withdrawn", guardianDecision: "pending" },
], "Santri"), true);
assert.equal(hasPendingCounselingConsent([
  { id: "consumed", status: "consumed", studentDecision: "pending", guardianDecision: "pending" },
], "Santri"), false);
assert.equal(hasPendingCounselingConsent([
  { id: "pending", status: "pending", studentDecision: "pending", guardianDecision: "pending" },
], "Admin"), false);

const restrictedDisclosure = counselingConsentDisclosure({
  consentTextVersion: COUNSELING_CONSENT_TEXT_VERSION,
  requesterName: "Ustadz A",
  serviceKind: "individual",
  caseVisibility: "restricted",
  assignedCounselorUserIds: [],
  assignedCounselorNames: [],
});
assert.equal(restrictedDisclosure?.canDecide, true);
assert.match(restrictedDisclosure?.paragraphs.join(" ") || "", /Ustadz A/);
assert.match(restrictedDisclosure?.paragraphs.join(" ") || "", /Admin\/SuperAdmin/);
assert.match(restrictedDisclosure?.paragraphs.join(" ") || "", /tidak tersedia di portal Santri atau Wali/);

const assignedDisclosure = counselingConsentDisclosure({
  consentTextVersion: COUNSELING_CONSENT_TEXT_VERSION,
  requesterName: "Ustadz A",
  serviceKind: "individual",
  caseVisibility: "assigned_counselors",
  assignedCounselorUserIds: ["counselor-1"],
  assignedCounselorNames: ["Ustadz B"],
});
assert.equal(assignedDisclosure?.canDecide, true);
assert.match(assignedDisclosure?.paragraphs.join(" ") || "", /Ustadz B/);

const unresolvedAssignedDisclosure = counselingConsentDisclosure({
  consentTextVersion: COUNSELING_CONSENT_TEXT_VERSION,
  requesterName: "Ustadz A",
  serviceKind: "individual",
  caseVisibility: "assigned_counselors",
  assignedCounselorUserIds: ["counselor-1"],
  assignedCounselorNames: [],
});
assert.equal(unresolvedAssignedDisclosure?.canDecide, false);
assert.equal(counselingConsentDisclosure({
  consentTextVersion: "v1",
  requesterName: "Ustadz Lama",
  serviceKind: "individual",
  caseVisibility: "restricted",
  assignedCounselorUserIds: [],
  assignedCounselorNames: [],
}), null, "legacy consent text cannot be accepted without verified recipients");
console.log("Header notification and counseling consent disclosure checks passed.");
