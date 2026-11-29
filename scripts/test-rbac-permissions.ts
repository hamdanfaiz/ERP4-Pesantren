import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { findUnauthorizedModuleGrants, findUnauthorizedRolePermissionGrants, getRolePermissionParentTabs, getUserOverridableRolePermissionIds, isModuleAccessible, isRolePermissionAllowed, isValidModulePermissions, isValidRolePermissionOverrides, libraryStudentScope, ROLE_MODULES, ROLE_PERMISSION_POLICIES } from "../src/rbac";
import { ALL_MODULE_LIST } from "../src/services/systemSettingsService";
import type { ModuleId } from "../src/types";
import { canReadAcademicStudentRoster, hasAcademicWorkspaceAccess, projectAcademicSnapshotForPermissions, projectAcademicStudentIdentifiers } from "../src/server/academicPermissions";
import { hasLmsWorkspaceAccess, projectLmsSnapshotForPermissions } from "../src/server/lmsPermissions";
import { getHrisVisibleTabIds, projectHrisSnapshotForPermissions } from "../src/lib/hrisPermissions";
import { canReadRoleField, hideBoardingStudentProfile, hideStudentNis } from "../src/server/roleFieldProjection";
import { getPpdbCandidateReadAccess, projectPpdbCandidatePage } from "../src/server/ppdbPermissions";

const retiredModule = "ecosystem" as ModuleId;

assert.equal(isModuleAccessible("SuperAdmin", "settings", { settings: false }), true);
assert.equal(isModuleAccessible("Admin", "settings"), false);
assert.equal(isModuleAccessible("Admin", "finance"), true);
assert.equal(isModuleAccessible("Admin", "finance", { finance: false }), false);
assert.equal(isModuleAccessible("Ustadz", "finance"), true, "Ustadz receive only the expense workflow within the Finance module.");
assert.equal(isModuleAccessible("Ustadz", "finance", { finance: false }), false, "An explicit per-account deny still removes Finance access.");
assert.equal(isModuleAccessible("Ustadz", "cbt"), false, "Ustadz cannot access CBT management until teacher-scoped endpoints are available.");
assert.equal(isModuleAccessible("Ustadz", "cbt", { cbt: true }), false, "A per-account grant cannot expose CBT management to Ustadz.");
assert.equal(isModuleAccessible("Santri", "finance"), false, "Finance is unavailable to Santri until a learner-facing finance workflow exists.");
assert.equal(isModuleAccessible("Santri", "finance", { finance: true }), false, "A per-account grant cannot expose the staff Finance module to Santri.");
assert.equal(isModuleAccessible("Walisantri", "donation"), false, "Wali Santri do not receive the internal donor and donation management screens.");
assert.equal(isModuleAccessible("Walisantri", "donation", { donation: true }), false, "A per-account grant cannot expose internal donor records to Wali Santri.");
assert.equal(isModuleAccessible("Santri", "healthcare", { healthcare: true }), false, "A per-account grant cannot elevate Santri above the role's module ceiling.");
assert.equal(isModuleAccessible("Ustadz", "tahfidz", { tahfidz: true }), true);
assert.equal(isModuleAccessible("Ustadz", "tahfidz", { tahfidz: false }), false);
assert.equal(isModuleAccessible("Admin", "finance", { finance: "false" } as unknown as Record<string, boolean>), false);
assert.equal(isModuleAccessible("SuperAdmin", retiredModule), false);
assert.equal(isModuleAccessible("Admin", retiredModule, { ecosystem: true }), false);
assert.equal(isValidModulePermissions({ finance: true, library: false }), true);
assert.equal(isValidModulePermissions({ finance: "false" }), false);
assert.equal(isValidModulePermissions({ notARealModule: true }), false);
assert.equal(isValidModulePermissions({ ecosystem: true }), false);
assert.equal(isValidModulePermissions([]), false);


assert.ok(getUserOverridableRolePermissionIds("Admin").includes("hris.tab.employees"), "Admin accounts can have HRIS tabs customized individually");
assert.ok(getUserOverridableRolePermissionIds("Admin").includes("hris.field.employee-contact"), "employee contact visibility can be restricted per account");
assert.ok(getUserOverridableRolePermissionIds("Admin").includes("healthcare.tab.records"), "Admin accounts can have UKS tabs customized individually");
assert.ok(getUserOverridableRolePermissionIds("Admin").includes("healthcare.field.medical-records"), "medical record access can be restricted per account");
assert.ok(getUserOverridableRolePermissionIds("Admin").includes("ppdb.action.evaluate-religious"), "PPDB candidate evaluators can be customized per account");
assert.ok(getUserOverridableRolePermissionIds("Admin").includes("ppdb.action.onboard-student"), "PPDB onboarding can be limited per account");
assert.ok(getUserOverridableRolePermissionIds("Admin").includes("ppdb.field.internal-notes"), "private PPDB notes can be hidden per account");
assert.equal(isRolePermissionAllowed("Admin", "ppdb.action.evaluate-religious", { "ppdb.action.evaluate-religious": false }), false);
assert.equal(isRolePermissionAllowed("Ustadz", "ppdb.action.evaluate-religious", { "ppdb.action.evaluate-religious": true }), false, "PPDB permissions cannot raise a Ustadz above the role and module ceiling");
const ppdbProjection = projectPpdbCandidatePage({ candidates: [{
  id: "candidate-1", phone: "0812345678", email: "calon@example.invalid", score: 90,
  examScores: { math: 90 }, interviewScores: { personality: 5 }, religiousScores: { quranFluency: 88 },
  notes: "Catatan internal", documents: { kk: true, downloadable: { kk: true } },
  bills: { registration: { amount: 300000 } }, onboardingStatus: "Completed", nis: "2027110001",
}] }, getPpdbCandidateReadAccess("Admin", {
  "ppdb.field.candidate-contact": false,
  "ppdb.field.assessment-scores": false,
  "ppdb.field.religious-assessment": false,
  "ppdb.field.internal-notes": false,
  "ppdb.field.document-status": false,
  "ppdb.field.billing-status": false,
  "ppdb.field.onboarding-status": false,
}));
assert.equal(ppdbProjection.candidates[0].phone, "", "Denied PPDB contact fields are stripped before leaving the API");
assert.deepEqual(ppdbProjection.candidates[0].examScores, {}, "Denied PPDB assessment data is stripped before leaving the API");
assert.deepEqual(ppdbProjection.candidates[0].religiousScores, {}, "Denied religious assessment data is stripped before leaving the API");
assert.equal(ppdbProjection.candidates[0].notes, "", "Denied internal notes are stripped before leaving the API");
assert.equal(ppdbProjection.candidates[0].documents.kk, false, "Denied document status is stripped before leaving the API");
assert.equal(ppdbProjection.candidates[0].bills.registration, null, "Denied billing status is stripped before leaving the API");
assert.equal(ppdbProjection.candidates[0].nis, undefined, "Denied onboarding status does not reveal the assigned NIS");
assert.ok(getUserOverridableRolePermissionIds("Ustadz").includes("tahfidz.action.export-report"), "Ustadz accounts can have Tahfidz report export customized individually");
for (const permissionId of Object.keys(ROLE_PERMISSION_POLICIES)) {
  if (!permissionId.includes(".tab.")) {
    assert.ok(getRolePermissionParentTabs(permissionId).length > 0, `${permissionId} is attached to a parent tab`);
  }
}
assert.equal(isRolePermissionAllowed("Ustadz", "hris.tab.employees"), false, "HRIS employee administration is not added to the Ustadz role ceiling");
assert.equal(isValidRolePermissionOverrides({ "hris.tab.employees": false }, "Admin"), true);
assert.equal(isValidRolePermissionOverrides({ "hris.tab.employees": true }, "Ustadz"), false);
assert.equal(getHrisVisibleTabIds("Admin", { "hris.tab.attendance": false }).includes("attendance"), false, "an account-level tab denial removes the HRIS tab");
assert.equal(getHrisVisibleTabIds("Admin", { "hris.field.attendance-records": false }).includes("tracking"), false, "a tab requiring denied data is hidden");
assert.equal(getHrisVisibleTabIds("Admin", {}, false).includes("shifts"), false, "disabled shift scheduling does not expose its tab");
const hrisProjection = projectHrisSnapshotForPermissions({
  employees: [{ id: "e1", email: "pegawai@example.invalid", phone: "081234567890" }],
  attendance: [{ id: "a1" }],
  leaveRequests: [{ id: "l1", reason: "Alasan privat", reviewNote: "Catatan privat" }],
  organizationUnits: [{ id: "u1" }],
  jobTitleOptions: [{ id: "j1" }],
}, "Admin", {
  "hris.field.employee-contact": false,
  "hris.field.attendance-records": false,
  "hris.field.leave-reasons": false,
});
assert.deepEqual(hrisProjection.employees[0], { id: "e1", email: "", phone: "" }, "server projection strips contact values");
assert.deepEqual(hrisProjection.attendance, [], "denied attendance data is removed before the response");
assert.deepEqual(hrisProjection.leaveRequests[0], { id: "l1", reason: "", reviewNote: "" }, "leave reasons and review notes follow their own field permission");
assert.equal(projectHrisSnapshotForPermissions({
  employees: [{ id: "e1" }], attendance: [{ id: "a1" }], leaveRequests: [{ id: "l1" }],
  organizationUnits: [], jobTitleOptions: [],
}, "Admin", { "hris.field.employee-directory": false }).employees.length, 0, "denied employee directory is not returned by the API projection");


const hrisServerSource = readFileSync(new URL("../server.ts", import.meta.url), "utf8");
const hrisRoutePermissionChecks: Array<[string, string, string[]]> = [
  ["get", "/api/hris/snapshot", ["projectHrisSnapshotForPermissions"]],
  ["get", "/api/master-data/references", ["hris.tab.employees", "hris.field.job-title-catalog"]],
  ["get", "/api/hris/shifts/snapshot", ["hris.tab.shifts", "hris.field.shift-schedule"]],
  ["post", "/api/hris/shifts/templates", ["hris.action.manage-shifts", "hris.tab.shifts"]],
  ["post", "/api/hris/shifts/templates/:shiftTemplateId/deactivate", ["hris.action.manage-shifts", "hris.tab.shifts"]],
  ["post", "/api/hris/shifts/assignments", ["hris.action.manage-shifts", "hris.tab.shifts"]],
  ["post", "/api/hris/shifts/assignments/:shiftAssignmentId/cancel", ["hris.action.manage-shifts", "hris.tab.shifts"]],
  ["post", "/api/hris/employees", ["hris.action.manage-employees", "hris.tab.employees"]],
  ["post", "/api/hris/attendance", ["hris.action.record-attendance", "hris.tab.attendance"]],
  ["post", "/api/hris/leave-requests", ["hris.action.request-leave", "hris.tab.leave"]],
  ["post", "/api/hris/leave-requests/:leaveRequestId/review", ["hris.action.review-leave", "hris.tab.leave"]],
];
for (const [method, path, required] of hrisRoutePermissionChecks) {
  const routeStart = hrisServerSource.indexOf(`app.${method}("${path}"`);
  assert.notEqual(routeStart, -1, `HRIS route exists: ${method.toUpperCase()} ${path}`);
  const nextRoute = hrisServerSource.indexOf("\n  app.", routeStart + 1);
  const routeBody = hrisServerSource.slice(routeStart, nextRoute < 0 ? undefined : nextRoute);
  for (const permissionId of required) {
    assert.ok(routeBody.includes(permissionId), `${method.toUpperCase()} ${path} enforces ${permissionId}`);
  }
}

assert.equal(isRolePermissionAllowed("Admin", "healthcare.tab.records", { "healthcare.tab.records": false }), false, "a UKS tab denial overrides the Admin baseline");
assert.equal(isRolePermissionAllowed("Admin", "healthcare.field.medical-records", { "healthcare.tab.records": false }), false, "medical data inherits its parent tab denial");
assert.equal(isRolePermissionAllowed("Admin", "healthcare.action.manage-records", { "healthcare.tab.records": false }), false, "record mutations inherit their parent tab denial");
assert.equal(isRolePermissionAllowed("Ustadz", "healthcare.tab.records"), false, "UKS remains outside the Ustadz role ceiling");
const healthcareServerSource = readFileSync(new URL("../server.ts", import.meta.url), "utf8");
const healthcareRoutePermissionChecks: Array<[string, string, string[]]> = [
  ["get", "/api/healthcare/snapshot", ["actor.healthcareAccess"]],
  ["post", "/api/healthcare/records", ["healthcare.action.manage-records", "healthcare.field.medical-records", "healthcare.field.student-identifiers"]],
  ["post", "/api/healthcare/visits", ["healthcare.action.create-visit", "healthcare.field.visit-details", "healthcare.field.student-identifiers"]],
  ["post", "/api/healthcare/medicines", ["healthcare.action.manage-medicines", "healthcare.field.medicine-inventory"]],
  ["post", "/api/healthcare/stock-adjustments", ["healthcare.action.adjust-stock", "healthcare.field.stock-movements"]],
  ["get", "/api/master-data/references", ["healthcare.tab.medicines", "healthcare.field.medicine-inventory"]],
  ["post", "/api/master-data/references/:domain", ["loadReferenceCatalogAdmin"]],
];
for (const [method, path, required] of healthcareRoutePermissionChecks) {
  const routeStart = healthcareServerSource.indexOf(`app.${method}("${path}"`);
  assert.notEqual(routeStart, -1, `Healthcare route exists: ${method.toUpperCase()} ${path}`);
  const nextRoute = healthcareServerSource.indexOf("\n  app.", routeStart + 1);
  const routeBody = healthcareServerSource.slice(routeStart, nextRoute < 0 ? undefined : nextRoute);
  for (const permissionId of required) {
    assert.ok(routeBody.includes(permissionId), `${method.toUpperCase()} ${path} enforces ${permissionId}`);
  }
}
const healthcareReferenceGuardStart = healthcareServerSource.indexOf("const loadReferenceCatalogAdmin");
const healthcareReferenceGuardEnd = healthcareServerSource.indexOf("app.get(\"/api/master-data/references\"", healthcareReferenceGuardStart);
assert.notEqual(healthcareReferenceGuardStart, -1, "Tenant reference catalog write guard exists");
assert.notEqual(healthcareReferenceGuardEnd, -1, "Tenant reference catalog routes follow their write guard");
assert.ok(healthcareServerSource.slice(healthcareReferenceGuardStart, healthcareReferenceGuardEnd).includes("healthcare.action.manage-medicine-catalog"), "UKS medicine catalog writes enforce the account-level permission");

assert.equal(isRolePermissionAllowed("Santri", "tahfidz.tab.peer-review"), true);
assert.equal(isRolePermissionAllowed("Ustadz", "tahfidz.tab.peer-review"), true);
assert.equal(isRolePermissionAllowed("Santri", "tahfidz.action.submit-peer-review"), true);
assert.equal(isRolePermissionAllowed("Ustadz", "tahfidz.action.submit-peer-review"), false);
assert.equal(isRolePermissionAllowed("Ustadz", "tahfidz.action.moderate-peer-review"), true);
assert.equal(isRolePermissionAllowed("Santri", "tahfidz.action.moderate-peer-review"), false);
assert.equal(isRolePermissionAllowed("Ustadz", "tahfidz.tab.parent"), false);
assert.equal(isRolePermissionAllowed("Santri", "tahfidz.tab.parent"), false);
assert.equal(isRolePermissionAllowed("Walisantri", "tahfidz.tab.peer-review"), false);
assert.equal(isRolePermissionAllowed("Walisantri", "tahfidz.tab.parent"), true);
assert.equal(isRolePermissionAllowed("Santri", "tahfidz.action.manage-halaqah"), false, "student role cannot manage teacher-owned halaqahs");
assert.equal(isRolePermissionAllowed("Santri", "tahfidz.action.record-setoran"), false, "students cannot record staff setoran for other students");
assert.equal(isRolePermissionAllowed("Ustadz", "tahfidz.action.record-setoran"), true, "Ustadz can record setoran within backend halaqah scope");
assert.equal(isRolePermissionAllowed("Santri", "tahfidz.action.manage-sessions"), false, "students cannot schedule or grade teacher sessions");
assert.equal(isRolePermissionAllowed("Ustadz", "tahfidz.action.manage-sessions"), true, "Ustadz can manage their assigned Tahfidz sessions");
assert.equal(isRolePermissionAllowed("Santri", "tahfidz.action.comment-student"), false);
assert.equal(isRolePermissionAllowed("Ustadz", "tahfidz.action.comment-student"), true);
assert.equal(isRolePermissionAllowed("Santri", "tahfidz.action.send-reminders"), false);
assert.equal(isRolePermissionAllowed("Ustadz", "tahfidz.action.send-reminders"), true);
assert.equal(isRolePermissionAllowed("Walisantri", "tahfidz.field.record-notes"), false);
assert.equal(isRolePermissionAllowed("Ustadz", "tahfidz.field.record-notes"), true);
assert.equal(isRolePermissionAllowed("Santri", "tahfidz.field.follow-ups"), false);
assert.equal(isRolePermissionAllowed("Santri", "tahfidz.tab.peer-review", { tahfidz: false }), false);
assert.equal(isRolePermissionAllowed("Admin", "tahfidz.tab.not-registered"), false);
assert.equal(isRolePermissionAllowed("Ustadz", "academic.action.write-journal", { "academic.action.write-journal": false }), false, "a per-account action denial is enforced by the matching API");
assert.equal(isRolePermissionAllowed("Ustadz", "academic.action.write-journal", { "academic.tab.journal": false, "academic.action.write-journal": true }), false, "an enabled child action cannot bypass its disabled parent tab");
assert.equal(isRolePermissionAllowed("Ustadz", "academic.action.write-journal", { "academic.tab.journal": true, "academic.action.write-journal": false }), false, "a child action can be restricted while its parent tab remains available");
assert.equal(isRolePermissionAllowed("Ustadz", "tahfidz.action.manage-sessions", { "tahfidz.tab.talaqqi": false, "tahfidz.tab.exams": true }), true, "an action linked to two tabs remains usable while either parent tab is available");
assert.equal(isRolePermissionAllowed("Ustadz", "tahfidz.action.manage-sessions", { "tahfidz.tab.talaqqi": false, "tahfidz.tab.exams": false }), false, "an action linked to two tabs is denied when both parent tabs are unavailable");
assert.equal(isRolePermissionAllowed("Ustadz", "tahfidz.field.record-notes", { "tahfidz.field.record-notes": false }), false, "a per-account field denial removes Tahfidz staff notes from API projections");
assert.equal(isRolePermissionAllowed("Ustadz", "boarding.field.facility-reporter", { "boarding.field.facility-reporter": false }), false, "a per-account field denial removes facility reporter identity from API projections");
assert.equal(isValidRolePermissionOverrides({ "academic.field.student-roster": false, "academic.field.student-identifiers": false }, "Ustadz"), true, "academic roster and identifiers may be restricted per account");
assert.equal(isValidRolePermissionOverrides({ "boarding.field.student-identifiers": false }, "Ustadz"), true, "boarding student identifiers may be restricted per account");
assert.equal(isValidRolePermissionOverrides({ "boarding.field.permit-identifiers": false }, "Walisantri"), true, "permit identifiers may be restricted per guardian account");
assert.ok(getUserOverridableRolePermissionIds("Ustadz").includes("academic.field.student-roster"), "the user editor exposes roster scope for Ustadz accounts");
assert.ok(getUserOverridableRolePermissionIds("Ustadz").includes("boarding.field.student-identifiers"), "the user editor exposes boarding identity scope for Ustadz accounts");
assert.ok(getUserOverridableRolePermissionIds("Walisantri").includes("boarding.field.permit-identifiers"), "the user editor exposes permit identity scope for Wali accounts");
assert.equal(isRolePermissionAllowed("Ustadz", "boarding.field.student-identifiers", { "boarding.field.student-identifiers": false }), false);
assert.equal(isRolePermissionAllowed("Walisantri", "boarding.field.permit-identifiers", { "boarding.field.permit-identifiers": false }), false);
assert.equal(canReadRoleField("Ustadz", "boarding.field.student-identifiers", { "boarding.field.student-identifiers": false }), false);
assert.equal(hideStudentNis({ id: "s1", nis: "2026001" }, false).nis, "", "denied identifiers are stripped from API projection");
assert.deepEqual(hideBoardingStudentProfile({ id: "s1", nis: "2026001", gender: "L", grade: "VII" }, false), {
  id: "s1", nis: "", gender: null, grade: null,
}, "boarding snapshot removes all fields controlled by the student-identity permission");
assert.equal(isRolePermissionAllowed("Santri", "academic.tab.journal", { "academic.tab.journal": true }), false, "a stale screen permission cannot elevate Santri into a Ustadz screen");
assert.equal(isRolePermissionAllowed("Ustadz", "academic.action.write-journal", { "academic.action.write-journal": "false" as unknown as boolean }), false, "malformed sub-module permission fails closed");
assert.equal(isValidRolePermissionOverrides({ "academic.action.write-journal": false }, "Ustadz"), true);
assert.equal(isValidRolePermissionOverrides({ "academic.tab.journal": false }, "Ustadz"), true, "an Ustadz account may be restricted to its assigned Academic tabs");
assert.equal(isValidRolePermissionOverrides({ "academic.tab.journal": false }, "Santri"), false, "an override cannot be assigned to a role outside the baseline");
assert.equal(isValidRolePermissionOverrides({ "academic.action.write-journal": true }, "Ustadz"), true, "an account may select an action inside its role baseline");
assert.equal(isValidRolePermissionOverrides({ "academic.tab.schedule": false }, "Ustadz"), true, "an Ustadz account may hide the assigned-schedule tab");
assert.equal(isValidRolePermissionOverrides({ "academic.action.map-class-units": false }, "Admin"), true, "Admin may restrict class-unit mapping per account");
assert.equal(isValidRolePermissionOverrides({ "academic.action.map-class-units": true }, "Ustadz"), false, "class-unit mapping remains Admin-only");
assert.equal(isValidRolePermissionOverrides({ "tahfidz.tab.records": true }, "Santri"), true, "an account may explicitly allow a supported learner tab");
assert.equal(isValidRolePermissionOverrides({ "tahfidz.tab.parent": true }, "Santri"), false, "an account cannot gain a tab outside the role baseline");
assert.equal(isValidRolePermissionOverrides({ "academic.tab.journal": false }, "SuperAdmin"), false, "SuperAdmin rights cannot be reduced");
assert.equal(isRolePermissionAllowed("SuperAdmin", "academic.tab.journal", { "academic.tab.journal": false }), true, "stale detailed denials cannot reduce SuperAdmin access");
assert.equal(isValidRolePermissionOverrides({ "academic.tab.unknown": false }, "Ustadz"), false, "unknown screen permissions are rejected");
assert.equal(isValidModulePermissions({ tahfidz: true, "tahfidz.field.record-notes": false }), true, "stored profile permissions accept known feature choices alongside module settings");
assert.equal(isValidModulePermissions({ tahfidz: true, "tahfidz.field.record-notes": true }), true, "stored profile permissions can persist an in-role feature choice");
assert.equal(isValidModulePermissions({ tahfidz: true, "tahfidz.tab.unknown": true }), false, "stored profile permissions reject unknown feature keys");
assert.equal(isRolePermissionAllowed("Ustadz", "tahfidz.action.record-setoran", { "tahfidz.action.record-setoran": true }), true);
assert.equal(isRolePermissionAllowed("Ustadz", "tahfidz.action.record-setoran", { "tahfidz.action.record-setoran": false }), false);
assert.equal(isRolePermissionAllowed("Santri", "tahfidz.action.moderate-peer-review", { "tahfidz.action.moderate-peer-review": true }), false, "an explicit account selection cannot elevate above the role baseline");
assert.deepEqual(
  findUnauthorizedRolePermissionGrants("Admin", { tahfidz: false }, "Ustadz", { "tahfidz.action.record-setoran": true }),
  ["tahfidz.action.record-setoran"],
  "an administrator without module scope cannot grant a detailed permission",
);
assert.deepEqual(
  findUnauthorizedRolePermissionGrants("Admin", { tahfidz: false }, "Ustadz", { tahfidz: false, "tahfidz.action.record-setoran": true }),
  ["tahfidz.action.record-setoran"],
  "a dormant granular grant still requires module scope before its parent module can be enabled later",
);
assert.deepEqual(
  findUnauthorizedRolePermissionGrants("Admin", {}, "Ustadz", { "tahfidz.action.record-setoran": true }),
  [],
  "an administrator may assign any in-role permission within a module they administer",
);
assert.deepEqual(
  findUnauthorizedRolePermissionGrants(
    "Admin", { tahfidz: false }, "Ustadz",
    { tahfidz: false, "tahfidz.action.record-setoran": true },
    "Ustadz", { tahfidz: false },
  ),
  ["tahfidz.action.record-setoran"],
  "an update cannot add a dormant granular grant without module scope",
);
assert.deepEqual(
  findUnauthorizedRolePermissionGrants(
    "Santri", {}, "Walisantri", {}, "Walisantri", { "communication.action.acknowledge-announcement": false },
  ),
  ["communication.action.acknowledge-announcement"],
  "a Santri-level actor cannot restore a restricted communication action while editing a Wali account",
);
assert.deepEqual(
  findUnauthorizedRolePermissionGrants(
    "Admin", {}, "Walisantri", {}, "Walisantri", { "communication.action.acknowledge-announcement": false },
  ),
  [],
  "an Admin with tenant Communication scope can restore a role-default Wali action",
);

assert.equal(isRolePermissionAllowed("Santri", "lms.tab.instructor"), false);
assert.equal(isRolePermissionAllowed("Santri", "lms.tab.categories"), false);
assert.equal(isRolePermissionAllowed("Santri", "lms.tab.peer-review"), true);
assert.equal(isRolePermissionAllowed("Ustadz", "lms.tab.instructor"), false);
assert.equal(isRolePermissionAllowed("Ustadz", "lms.tab.peer-review"), false);
assert.equal(isRolePermissionAllowed("Admin", "lms.tab.categories"), true);
assert.equal(isRolePermissionAllowed("Ustadz", "lms.action.manage-categories"), false);
assert.equal(isRolePermissionAllowed("Ustadz", "lms.action.manage-content"), true);
assert.equal(isRolePermissionAllowed("Ustadz", "lms.action.manage-enrollments"), false);
assert.equal(isRolePermissionAllowed("Santri", "lms.action.submit-assignment"), true);
assert.equal(isRolePermissionAllowed("Ustadz", "lms.action.submit-assignment"), false);
assert.equal(isRolePermissionAllowed("Santri", "lms.field.submission-roster"), false);
assert.equal(isRolePermissionAllowed("Ustadz", "lms.field.submission-roster"), true);
assert.equal(isRolePermissionAllowed("Ustadz", "lms.tab.dashboard", { lms: false }), false);
assert.equal(isValidRolePermissionOverrides({ "lms.tab.courses": false, "lms.action.manage-content": false }, "Ustadz"), true);
assert.equal(isValidRolePermissionOverrides({ "lms.field.submission-roster": false }, "Santri"), false);
assert.equal(isValidRolePermissionOverrides({ "lms.field.material-comments": false }, "Santri"), true);
assert.equal(isValidRolePermissionOverrides({ "communication.tab.messages": false }, "Ustadz"), true);
assert.equal(isRolePermissionAllowed("Admin", "communication.tab.messages", { "communication.tab.messages": false }), false);

const academicSnapshot = {
  schedules: [{ id: "schedule-1" }], journals: [{ id: "journal-1" }], assessments: [{ id: "assessment-1" }],
  recordPages: { schedule: { hasMore: true, nextCursor: "s" }, journal: { hasMore: true, nextCursor: "j" }, assessment: { hasMore: true, nextCursor: "a" } },
  students: [{ id: "student-1" }], studentPage: { hasMore: true, nextCursor: "student" },
  teachers: [{ id: "teacher-1" }], subjects: [{ id: "subject-1" }], curricula: [{ id: "curriculum-1" }],
  assessmentTypes: [{ id: "assessment-type-1" }], facilities: [{ id: "facility-1" }], units: [{ id: "unit-1" }],
  unitsEnabled: true, unitFilter: "unit-1",
};
const journalOnlyAcademic = projectAcademicSnapshotForPermissions(academicSnapshot, "Ustadz", {
  "academic.tab.schedule": false, "academic.tab.journal": true, "academic.tab.assessment": false,
  "academic.tab.report-card": false, "academic.tab.conflict-resolver": false,
});
assert.deepEqual(journalOnlyAcademic.schedules, [], "a hidden Academic schedule tab removes its records from the API response");
assert.deepEqual(journalOnlyAcademic.journals, [{ id: "journal-1" }], "a granted Academic journal tab retains its data");
assert.deepEqual(journalOnlyAcademic.assessments, [], "a hidden Academic assessment tab removes assessment records");
assert.deepEqual(journalOnlyAcademic.students, [], "a hidden Academic assessment tab removes its student roster");
assert.deepEqual(journalOnlyAcademic.recordPages.assessment, { hasMore: false, nextCursor: null }, "a hidden Academic tab does not leak pagination state");
assert.deepEqual(journalOnlyAcademic.facilities, [], "schedule-only reference data is not returned to a journal-only account");
assert.equal(canReadAcademicStudentRoster("Ustadz", { "academic.field.student-roster": false }), false);
assert.equal(hasAcademicWorkspaceAccess("Ustadz", {
  "academic.tab.schedule": false, "academic.tab.journal": false, "academic.tab.assessment": true,
  "academic.tab.report-card": false, "academic.tab.conflict-resolver": false, "academic.tab.teachers": false,
  "academic.tab.subjects": false, "academic.tab.curricula": false, "academic.field.student-roster": false,
}), false, "an assessment-only account needs roster permission to use the tab");
assert.equal(hasAcademicWorkspaceAccess("Ustadz", {
  "academic.tab.schedule": false, "academic.tab.journal": false, "academic.tab.assessment": false,
  "academic.tab.report-card": true, "academic.tab.conflict-resolver": false, "academic.tab.teachers": false,
  "academic.tab.subjects": false, "academic.tab.curricula": false, "academic.field.student-roster": false,
}), false, "a report-card-only account needs roster permission to use the tab");
const academicWithRoster = {
  ...academicSnapshot,
  students: [{ id: "student-1", nis: "2026001" }],
};
const academicWithoutIdentifiers = projectAcademicSnapshotForPermissions(academicWithRoster, "Ustadz", {
  "academic.tab.assessment": true,
  "academic.field.student-roster": true,
  "academic.field.student-identifiers": false,
});
assert.equal(academicWithoutIdentifiers.students[0] && (academicWithoutIdentifiers.students[0] as { nis: string }).nis, "", "Academic roster omits NIS when identifiers are denied");
const academicWithoutRoster = projectAcademicSnapshotForPermissions(academicWithRoster, "Ustadz", {
  "academic.tab.assessment": true,
  "academic.field.student-roster": false,
});
assert.deepEqual(academicWithoutRoster.students, []);
assert.deepEqual(academicWithoutRoster.assessments, [], "assessment records that contain student identities are withheld with the roster permission");

const lmsSnapshot = {
  courses: [{ id: "course-1", title: "Fiqih", description: "Deskripsi rahasia kursus", grade: "VII", gradeLevelReferenceId: "grade-1", categoryId: "category-1", category: "Fiqih", instructorUserId: "teacher-1", status: "published", color: "emerald", enrollmentCount: 1, modules: [{ id: "module-1", title: "Thaharah", description: "Modul", display_order: 0, materials: [{ id: "material-1", title: "Video", material_type: "video", resource_url: "https://example.invalid/private", body: "Isi lengkap", duration_seconds: 60, display_order: 0 }] }] }],
  categories: [{ id: "category-1", name: "Fiqih", description: "Deskripsi kategori" }],
  gradeLevels: [{ id: "grade-1", name: "VII", description: "Jenjang" }],
  instructors: [{ id: "teacher-1", name: "Ustadz Uji" }],
  students: [{ id: "student-1", name: "Santri Uji", grade: "VII", className: "VII-A" }],
  enrollments: [{ id: "enrollment-1", course_id: "course-1", student_id: "student-1", status: "active", enrolled_at: "2026-11-29" }],
  assignments: [{ id: "assignment-1", courseId: "course-1", moduleId: "module-1", title: "Latihan", instructions: "Petunjuk privat", dueAt: "2026-11-30", allowLate: true, maxScore: 100, status: "published" }],
  submissions: [{ id: "submission-1", assignmentId: "assignment-1", assignmentTitle: "Latihan", studentId: "student-1", studentName: "Santri Uji", responseText: "Jawaban santri", resourceUrl: "https://example.invalid/submission", submittedAt: "2026-11-29", score: null, feedback: "Feedback privat", gradedAt: null }],
  progress: [{ materialId: "material-1", studentId: "student-1", positionSeconds: 30, completedAt: null }],
  notes: [{ id: "note-1", materialId: "material-1", timestampSeconds: 10, note: "Catatan pribadi", createdAt: "2026-11-29" }],
  comments: [{ id: "comment-1", materialId: "material-1", studentName: "Santri Uji", timestampSeconds: 10, comment: "Komentar santri", createdAt: "2026-11-29" }],
};
assert.equal(isRolePermissionAllowed("Ustadz", "lms.field.student-roster"), true, "Ustadz may read the roster scoped to courses assigned to them");
assert.equal(isRolePermissionAllowed("Santri", "lms.field.student-roster"), false, "a Santri account cannot read another learner's roster");
const teacherLmsRoster = projectLmsSnapshotForPermissions(lmsSnapshot, "Ustadz");
assert.deepEqual(teacherLmsRoster.students, lmsSnapshot.students, "the teacher snapshot keeps enrolled learners for assigned-course workflows");
assert.equal(teacherLmsRoster.enrollments[0].student_id, "student-1", "the teacher snapshot keeps enrolled student IDs for assigned-course workflows");
const teacherLmsWithoutRoster = projectLmsSnapshotForPermissions(lmsSnapshot, "Ustadz", { "lms.field.student-roster": false });
assert.deepEqual(teacherLmsWithoutRoster.students, [], "an account-level roster denial removes student identities from the teacher snapshot");
assert.equal(teacherLmsWithoutRoster.enrollments[0].student_id, "", "an account-level roster denial removes enrollment student IDs");
assert.equal(hasLmsWorkspaceAccess("Admin", { lms: true, ...Object.fromEntries(["dashboard", "courses", "categories", "video-library", "assessments", "submissions", "peer-review", "instructor"].map((tab) => [`lms.tab.${tab}`, false])) }), false);
const dashboardOnlyPermissions = Object.fromEntries(["courses", "categories", "video-library", "assessments", "submissions", "peer-review", "instructor"].map((tab) => [`lms.tab.${tab}`, false]));
const dashboardOnlyLms = projectLmsSnapshotForPermissions(lmsSnapshot, "Admin", dashboardOnlyPermissions);
assert.equal(dashboardOnlyLms.courses[0].modules[0].materials[0].body, "", "dashboard responses exclude course material bodies");
assert.equal(dashboardOnlyLms.courses[0].modules[0].materials[0].resource_url, "", "dashboard responses exclude material links");
assert.equal(dashboardOnlyLms.assignments[0].instructions, "", "dashboard responses exclude assessment instructions");
assert.equal(dashboardOnlyLms.submissions[0].responseText, "", "dashboard responses exclude student answers");
assert.equal(dashboardOnlyLms.submissions[0].studentId, "", "dashboard responses exclude roster identifiers");
const privateDiscussionLms = projectLmsSnapshotForPermissions(lmsSnapshot, "Santri", { "lms.field.material-comments": false });
assert.deepEqual(privateDiscussionLms.comments, [], "denying discussion data excludes comments from the service response");
assert.deepEqual(projectLmsSnapshotForPermissions(lmsSnapshot, "Admin", { "lms.tab.courses": false, "lms.tab.dashboard": false, "lms.tab.categories": false, "lms.tab.video-library": false, "lms.tab.assessments": false, "lms.tab.submissions": false, "lms.tab.peer-review": false, "lms.tab.instructor": false }), {
  courses: [], categories: [], gradeLevels: [], instructors: [], students: [], enrollments: [], assignments: [], submissions: [], progress: [], notes: [], comments: [],
}, "denied LMS tabs return no module data");

assert.equal(isRolePermissionAllowed("Ustadz", "academic.tab.journal"), true);
assert.equal(isRolePermissionAllowed("Ustadz", "academic.tab.schedule"), true, "Ustadz can access the schedule tab while API results remain scoped to assigned schedules");
for (const adminOnlyAcademicTab of ["conflict-resolver", "teachers", "subjects", "curricula"] as const) {
  assert.equal(isRolePermissionAllowed("Admin", `academic.tab.${adminOnlyAcademicTab}`), true);
  assert.equal(isRolePermissionAllowed("SuperAdmin", `academic.tab.${adminOnlyAcademicTab}`), true);
  assert.equal(isRolePermissionAllowed("Ustadz", `academic.tab.${adminOnlyAcademicTab}`), false);
  assert.equal(isRolePermissionAllowed("Santri", `academic.tab.${adminOnlyAcademicTab}`), false);
  assert.equal(isRolePermissionAllowed("Walisantri", `academic.tab.${adminOnlyAcademicTab}`), false);
}
assert.equal(isRolePermissionAllowed("Santri", "academic.tab.assessment"), false);
assert.equal(isRolePermissionAllowed("Ustadz", "academic.action.write-assessment"), true);
assert.equal(isRolePermissionAllowed("Santri", "academic.field.student-identifiers"), false);
assert.equal(isRolePermissionAllowed("Ustadz", "academic.tab.journal", { "academic.tab.journal": false }), false);
assert.equal(isRolePermissionAllowed("Ustadz", "academic.tab.assessment", { "academic.tab.assessment": false }), false);
assert.equal(isRolePermissionAllowed("Admin", "academic.tab.teachers", { "academic.tab.teachers": false }), false);
assert.equal(isRolePermissionAllowed("Walisantri", "finance.tab.bills"), true);
assert.equal(isRolePermissionAllowed("Walisantri", "finance.tab.ledger"), false);
assert.equal(isRolePermissionAllowed("Walisantri", "finance.action.submit-payment"), true);
assert.equal(isRolePermissionAllowed("Ustadz", "finance.tab.expenses"), true);
assert.equal(isRolePermissionAllowed("Ustadz", "finance.tab.bills"), false);
assert.equal(isRolePermissionAllowed("Ustadz", "finance.action.approve-expense"), false);
assert.equal(isRolePermissionAllowed("Admin", "finance.field.admin-summary"), true);
assert.equal(isRolePermissionAllowed("Santri", "finance.field.admin-summary"), false);
assert.equal(isRolePermissionAllowed("Ustadz", "cbt.tab.dashboard"), false);
assert.equal(isRolePermissionAllowed("Santri", "cbt.tab.dashboard"), false);
assert.equal(isRolePermissionAllowed("Santri", "cbt.tab.student-exam"), true);
assert.equal(isRolePermissionAllowed("Admin", "cbt.tab.student-exam"), false);
assert.equal(isRolePermissionAllowed("Santri", "library.tab.circulation"), true);
assert.equal(isRolePermissionAllowed("Santri", "library.field.student-circulation"), true);
assert.equal(isRolePermissionAllowed("Santri", "library.field.circulation-roster"), false);
assert.equal(isRolePermissionAllowed("Santri", "library.action.manage-circulation"), false);
assert.equal(isRolePermissionAllowed("Ustadz", "library.action.manage-catalog"), true);
assert.equal(isRolePermissionAllowed("Walisantri", "library.tab.catalog"), false);
assert.equal(isRolePermissionAllowed("Ustadz", "library.tab.digital", { library: false }), false);
assert.deepEqual(libraryStudentScope("Santri", "a1000000-0000-4000-8000-000000000101"), { kind: "linked-student", studentId: "a1000000-0000-4000-8000-000000000101" });
assert.deepEqual(libraryStudentScope("Santri", null), { kind: "denied" });
assert.deepEqual(libraryStudentScope("Santri", "not-a-uuid"), { kind: "denied" });
assert.deepEqual(libraryStudentScope("Walisantri", null), { kind: "denied" });
assert.deepEqual(libraryStudentScope("Ustadz", null), { kind: "tenant" });
assert.equal(isRolePermissionAllowed("Walisantri", "communication.tab.announcements"), true);
assert.equal(isRolePermissionAllowed("Ustadz", "communication.tab.templates"), false);
assert.equal(isRolePermissionAllowed("Walisantri", "communication.action.publish-announcement"), false);
assert.equal(isRolePermissionAllowed("Admin", "communication.action.publish-announcement"), true);
assert.equal(isRolePermissionAllowed("Walisantri", "communication.action.acknowledge-announcement"), true);
assert.equal(isRolePermissionAllowed("Ustadz", "communication.action.acknowledge-announcement"), false);
assert.equal(isRolePermissionAllowed("Walisantri", "communication.action.create-ticket"), true);
assert.equal(isRolePermissionAllowed("Walisantri", "communication.action.transition-ticket"), false);
assert.equal(isRolePermissionAllowed("Ustadz", "communication.action.send-message"), true);
assert.equal(isRolePermissionAllowed("Walisantri", "communication.field.audience-metrics"), false);
assert.equal(isRolePermissionAllowed("Admin", "communication.field.audience-metrics"), true);
assert.equal(isRolePermissionAllowed("Walisantri", "boarding.tab.permits"), true);
assert.equal(isRolePermissionAllowed("Walisantri", "boarding.tab.permits", { boarding: false }), false);
assert.equal(isRolePermissionAllowed("Santri", "communication.tab.messages"), false);

const limitedAdminPermissions = { finance: false };
assert.deepEqual(
  findUnauthorizedModuleGrants("Admin", limitedAdminPermissions, "Santri", {}),
  [],
  "A Santri role does not inherit modules outside its role baseline.",
);
assert.deepEqual(
  findUnauthorizedModuleGrants("Admin", limitedAdminPermissions, "Santri", { finance: true }),
  ["finance"],
  "An explicit module grant cannot exceed the actor's own scope.",
);
assert.deepEqual(
  findUnauthorizedModuleGrants("Admin", limitedAdminPermissions, "Admin", { finance: true }, "Admin", limitedAdminPermissions),
  ["finance"],
  "A restricted Admin cannot grant a denied module to their own account.",
);
assert.deepEqual(
  findUnauthorizedModuleGrants("Admin", limitedAdminPermissions, "Admin", { finance: true }, "Admin", { finance: true }),
  [],
  "Existing grants are preserved and can be edited without being misreported as new escalation.",
);
assert.deepEqual(
  findUnauthorizedModuleGrants("SuperAdmin", {}, "SuperAdmin", { settings: true }),
  [],
  "SuperAdmin grants are not limited by a tenant permission scope.",
);
assert.deepEqual(
  findUnauthorizedModuleGrants("SuperAdmin", {}, "Ustadz", { tahfidz: true, donation: true }),
  ["donation"],
  "Even SuperAdmin cannot configure an account module above the target role ceiling.",
);

// Account-level choices for Finance, Library, and CBT remain within the role
// ceiling and are checked by the corresponding server endpoints.
assert.equal(isRolePermissionAllowed("Admin", "finance.tab.bills", { "finance.tab.bills": false }), false);
assert.equal(isRolePermissionAllowed("Admin", "finance.action.issue-bill", { "finance.action.issue-bill": false }), false);
assert.equal(isRolePermissionAllowed("Ustadz", "finance.action.issue-bill", { "finance.action.issue-bill": true }), false);
assert.equal(isRolePermissionAllowed("Walisantri", "finance.field.payment-proof", { "finance.field.payment-proof": false }), false);
assert.equal(isRolePermissionAllowed("Ustadz", "library.tab.digital", { "library.tab.digital": false }), false);
assert.equal(isRolePermissionAllowed("Ustadz", "library.action.manage-catalog", { "library.action.manage-catalog": false }), false);
assert.equal(isRolePermissionAllowed("Santri", "library.action.manage-catalog", { "library.action.manage-catalog": true }), false);
assert.equal(isRolePermissionAllowed("Admin", "cbt.field.answer-key", { "cbt.field.answer-key": false }), false);
assert.equal(isRolePermissionAllowed("Admin", "cbt.field.question-explanation", { "cbt.field.question-explanation": false }), false);
assert.equal(isRolePermissionAllowed("Santri", "cbt.action.start-exam", { "cbt.action.start-exam": false }), false);
assert.equal(isValidRolePermissionOverrides({ "finance.tab.bills": false }, "Admin"), true);
assert.equal(isValidRolePermissionOverrides({ "cbt.action.submit-exam": true }, "Santri"), true);

const apiSource = readFileSync("server.ts", "utf8");
const assertRoutePermissions = (routeDeclaration: string, permissions: string[]) => {
  const start = apiSource.indexOf(routeDeclaration);
  assert.ok(start >= 0, `Expected route ${routeDeclaration} to exist.`);
  const nextRoute = apiSource.indexOf("\n  app.", start + routeDeclaration.length);
  const block = apiSource.slice(start, nextRoute < 0 ? undefined : nextRoute);
  for (const permission of permissions) {
    const token = [
      "hasAcademicWorkspaceAccess", "projectAcademicSnapshotForPermissions", "canReadAcademicStudentRoster",
      "hasLmsWorkspaceAccess", "projectLmsSnapshotForPermissions", "listSupabaseBoardingSnapshot",
      "getSupabaseBoardingAttendance", "listSupabaseBoardingDiscipline", "listSupabaseBoardingPermits",
      "requirePpdbCandidatePatchPermissions", "projectPpdbCandidatePage",
    ].includes(permission)
      ? permission
      : `"${permission}"`;
    assert.ok(block.includes(token), `${routeDeclaration} must enforce ${permission}.`);
  }
};
assertRoutePermissions('app.post("/api/finance/bills"', ["finance.tab.bills", "finance.field.student-billing", "finance.action.issue-bill"]);
assertRoutePermissions('app.post("/api/finance/expenses"', ["finance.tab.expenses", "finance.action.submit-expense"]);
assertRoutePermissions('app.post("/api/finance/expenses/review"', ["finance.tab.expenses", "finance.action.approve-expense"]);
assertRoutePermissions('app.post("/api/finance/bills/review"', ["finance.tab.bills", "finance.field.student-billing", "finance.action.review-payment"]);
assertRoutePermissions('app.post("/api/finance/payment-proofs"', ["finance.tab.bills", "finance.field.student-billing", "finance.field.payment-proof", "finance.action.submit-payment"]);
assertRoutePermissions('app.get("/api/finance/payment-proofs/:billingId"', ["finance.tab.bills", "finance.field.student-billing", "finance.field.payment-proof"]);
assertRoutePermissions('app.post("/api/library/books"', ["library.tab.catalog", "library.action.manage-catalog"]);
assertRoutePermissions('app.post("/api/library/checkout"', ["library.tab.circulation", "library.field.circulation-roster", "library.action.manage-circulation"]);
assertRoutePermissions('app.post("/api/library/returns"', ["library.tab.circulation", "library.field.circulation-roster", "library.action.manage-circulation"]);
assertRoutePermissions('app.get("/api/cbt/admin/questions"', ["cbt.tab.questions", "cbt.field.answer-key", "cbt.field.question-explanation"]);
assertRoutePermissions('app.post("/api/cbt/questions"', ["cbt.tab.questions", "cbt.action.manage-questions", "cbt.field.answer-key", "cbt.field.question-explanation"]);
assertRoutePermissions('app.get("/api/academic/snapshot"', ["hasAcademicWorkspaceAccess", "projectAcademicSnapshotForPermissions"]);
assertRoutePermissions('app.get("/api/academic/records"', ["academic.tab.schedule", "academic.tab.journal", "academic.tab.assessment", "canReadAcademicStudentRoster"]);
assertRoutePermissions('app.get("/api/academic/students"', ["academic.tab.assessment", "canReadAcademicStudentRoster"]);
assertRoutePermissions('app.get("/api/academic/classes"', ["academic.tab.schedule", "academic.tab.journal"]);
assertRoutePermissions('app.get("/api/academic/schedule-conflicts"', ["academic.tab.conflict-resolver", "academic.action.resolve-conflicts"]);
assertRoutePermissions('app.get("/api/academic/report-cards"', ["academic.tab.report-card", "academic.field.student-roster"]);
assertRoutePermissions('app.post("/api/academic/report-cards"', ["academic.tab.report-card", "academic.field.student-roster", "academic.action.manage-report-card"]);
assertRoutePermissions('app.post("/api/academic/classes/unit-assignment"', ["academic.action.map-class-units"]);
assertRoutePermissions('app.post("/api/academic/:kind"', ["academic.tab.schedule", "academic.tab.journal", "academic.tab.assessment", "canReadAcademicStudentRoster"]);
assertRoutePermissions('app.get("/api/boarding/snapshot"', ["boarding.tab.rooms", "listSupabaseBoardingSnapshot"]);
assertRoutePermissions('app.get("/api/boarding/attendance"', ["boarding.tab.attendance", "getSupabaseBoardingAttendance"]);
assertRoutePermissions('app.get("/api/boarding/discipline"', ["boarding.tab.discipline", "listSupabaseBoardingDiscipline"]);
assertRoutePermissions('app.get("/api/boarding/permits"', ["boarding.tab.permits", "listSupabaseBoardingPermits"]);
const fieldProjectionSource = [
  "src/server/supabaseOnboarding.ts",
  "src/server/supabaseBoardingAttendance.ts",
  "src/server/supabaseBoardingDiscipline.ts",
  "src/server/supabaseBoardingPermits.ts",
].map((path) => readFileSync(path, "utf8")).join("\n");
for (const permission of ["boarding.field.student-identifiers", "boarding.field.permit-identifiers"]) {
  assert.ok(fieldProjectionSource.includes(`"${permission}"`), `Boarding API projections must enforce ${permission}.`);
}
assertRoutePermissions('app.get("/api/lms/snapshot"', ["hasLmsWorkspaceAccess", "projectLmsSnapshotForPermissions"]);
assertRoutePermissions('app.post("/api/lms/catalog/:action"', ["lms.tab.categories", "lms.tab.courses", "lms.tab.assessments", "lms.field.student-roster"]);
assertRoutePermissions('app.post("/api/lms/progress"', ["lms.tab.courses", "lms.action.track-progress"]);
assertRoutePermissions('app.post("/api/lms/learning-records"', ["lms.tab.courses", "lms.action.save-private-note", "lms.action.comment-material"]);
assertRoutePermissions('app.post("/api/lms/assignments/:assignmentId/submissions"', ["lms.tab.assessments", "lms.action.submit-assignment"]);
assertRoutePermissions('app.patch("/api/lms/submissions/:submissionId/grade"', ["lms.tab.submissions", "lms.action.grade-submission"]);
assertRoutePermissions('app.get("/api/communication/announcements"', ["communication.tab.announcements"]);
assertRoutePermissions('app.post("/api/communication/announcements"', ["communication.tab.announcements", "communication.action.publish-announcement"]);
assertRoutePermissions('app.post("/api/communication/announcements/:announcementId/acknowledge"', ["communication.tab.announcements", "communication.action.acknowledge-announcement"]);
assertRoutePermissions('app.get("/api/communication/ops"', ["communication.tab.announcements", "communication.tab.helpdesk", "communication.tab.messages", "communication.tab.templates"]);
assertRoutePermissions('app.post("/api/communication/tickets"', ["communication.tab.helpdesk", "communication.action.create-ticket"]);
assertRoutePermissions('app.post("/api/communication/tickets/:ticketId/status"', ["communication.tab.helpdesk", "communication.action.transition-ticket"]);
assertRoutePermissions('app.post("/api/communication/messages"', ["communication.tab.messages", "communication.action.send-message"]);
assertRoutePermissions('app.post("/api/communication/messages/:messageId/status"', ["communication.tab.messages", "communication.action.update-message-status"]);
assertRoutePermissions('app.post("/api/communication/templates"', ["communication.tab.templates", "communication.action.manage-templates"]);
assertRoutePermissions('app.post("/api/cbt/exams"', ["cbt.tab.exams", "cbt.field.student-roster", "cbt.action.manage-exams", "cbt.action.manage-assignments"]);
assertRoutePermissions('app.post("/api/cbt/exams/:examId/start"', ["cbt.tab.student-exam", "cbt.action.start-exam", "cbt.action.save-answer", "cbt.action.submit-exam"]);
assertRoutePermissions('app.post("/api/ppdb/candidates/search"', ["ppdb.tab.candidates", "projectPpdbCandidatePage"]);
assertRoutePermissions('app.post("/api/ppdb/candidates/preview"', ["ppdb.action.import-candidates"]);
assertRoutePermissions('app.post("/api/ppdb/candidates"', ["ppdb.action.create-candidate", "ppdb.action.import-candidates"]);
assertRoutePermissions('app.patch("/api/ppdb/candidates/:candidateId"', ["requirePpdbCandidatePatchPermissions"]);
assertRoutePermissions('app.get("/api/ppdb/candidates/:candidateId/documents/:documentKey"', ["ppdb.action.download-documents", "ppdb.field.document-status"]);
assertRoutePermissions('app.post("/api/ppdb/candidates/:candidateId/documents/:documentKey"', ["ppdb.action.upload-documents", "ppdb.field.document-status"]);
assertRoutePermissions('app.post("/api/ppdb/candidates/:candidateId/bills"', ["ppdb.action.issue-bills", "ppdb.field.billing-status"]);
assertRoutePermissions('app.post("/api/ppdb/candidates/:candidateId/onboard"', ["ppdb.action.onboard-student", "ppdb.field.onboarding-status"]);
for (const permissionId of [
  "ppdb.action.update-stage", "ppdb.action.evaluate-entry-exam", "ppdb.action.evaluate-interview",
  "ppdb.action.evaluate-religious", "ppdb.action.manage-notes", "ppdb.field.assessment-scores",
  "ppdb.field.religious-assessment", "ppdb.field.internal-notes",
]) assert.ok(apiSource.includes(`"${permissionId}"`), `PPDB update guard enforces ${permissionId}.`);

// Keep the SQL RLS role ceiling aligned with the application baseline. A drift
// here can make direct database access disagree with the visible module map.
const roleCeilingMigration = readFileSync("supabase/migrations/20270409000000_rbac_role_module_ceiling.sql", "utf8");
for (const [appRole, databaseRole] of [
  ["SuperAdmin", "super_admin"],
  ["Admin", "admin"],
  ["Ustadz", "ustadz"],
  ["Santri", "santri"],
  ["Walisantri", "wali_santri"],
] as const) {
  const roleBlock = roleCeilingMigration.match(
    new RegExp(`WHEN '${databaseRole}' THEN\\s+v_role_modules := ARRAY\\[([\\s\\S]*?)\\]::TEXT\\[\\];`),
  );
  assert.ok(roleBlock, `Migration contains a role ceiling for ${databaseRole}.`);
  const databaseModules = [...roleBlock[1].matchAll(/'([^']+)'/g)].map(([, moduleId]) => moduleId).sort();
  assert.deepEqual(databaseModules, [...ROLE_MODULES[appRole]].sort(), `SQL role ceiling matches the ${appRole} application baseline.`);
}

assert.deepEqual(
  ALL_MODULE_LIST.map(({ id, name, category }) => [id, name, category]),
  [
    ["dashboard", "Ringkasan", "Inti"],
    ["master-data", "Data Induk", "Inti"],
    ["users", "Manajemen Pengguna (RBAC)", "Inti"],
    ["settings", "Pengaturan Sistem", "Inti"],
    ["ppdb", "Penerimaan Santri Baru (PPDB)", "Akademik"],
    ["cbt", "Ujian Berbasis Komputer (CBT)", "Akademik"],
    ["tahfidz", "Tahfidz dan Al-Qur'an", "Akademik"],
    ["boarding", "Asrama", "Akademik"],
    ["academic", "Pendidikan Formal", "Akademik"],
    ["lms", "Pembelajaran Digital (LMS)", "Akademik"],
    ["library", "Perpustakaan Digital", "Akademik"],
    ["finance", "Keuangan dan Tagihan SPP", "Keuangan"],
    ["communication", "Komunikasi dan Perizinan", "Operasional"],
    ["healthcare", "Kesehatan dan UKS", "Operasional"],
    ["cooperative", "Koperasi dan Kantin", "Operasional"],
    ["laundry", "Laundry Santri", "Operasional"],
    ["enterprise", "Manajemen Unit Usaha", "Kelembagaan"],
    ["erp", "Keuangan dan Anggaran", "Kelembagaan"],
    ["hris", "Kepegawaian (HRIS)", "Kelembagaan"],
    ["ga", "Sarana dan Prasarana", "Kelembagaan"],
    ["document", "Dokumen dan Arsip", "Kelembagaan"],
    ["alumni", "Alumni", "Ekosistem"],
    ["crm", "Wali Santri dan Donatur (CRM)", "Ekosistem"],
    ["donation", "Wakaf dan Infak", "Ekosistem"],
    ["marketplace", "Pasar Santri", "Ekosistem"],
    ["intelligence", "Analisis Operasional", "Inti"],
  ],
);

console.log("RBAC role ceiling, izin tab/tindakan/kolom, batas pemberian modul, dan katalog Indonesia lulus.");

