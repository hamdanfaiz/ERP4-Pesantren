Warning: truncated output (original token count: 43154)
Total output lines: 1851

import assert from "node:assert/strict";
import { canOpenKitchen, canOpenFleet, fleetAssetCategories, transportAssets } from "../src/lib/gaNavigation";
import { readFileSync } from "node:fs";
import { ALL_SYSTEM_MODULE_IDS, findUnauthorizedModuleGrants, findUnauthorizedRolePermissionGrants, getRolePermissionParentTabs, getRolePermissionRequiredChildren, getUserOverridableRolePermissionIds, isModuleAccessible, isModuleAssignableToRole, isRolePermissionAllowed, isRolePermissionAssignable, isValidModulePermissions, isValidRolePermissionOverrides, normalizeUserRolePermissionOverrides, libraryStudentScope, ROLE_MODULE_ASSIGNMENT_CEILINGS, ROLE_MODULES, ROLE_PERMISSION_POLICIES } from "../src/rbac";
import { ALL_MODULE_LIST } from "../src/services/systemSettingsService";
import type { ModuleId } from "../src/types";
import { parseWalletCardReference, walletCardReference } from "../src/lib/printableCard";
import { canReadAcademicStudentRoster, hasAcademicWorkspaceAccess, projectAcademicSnapshotForPermissions, projectAcademicStudentIdentifiers } from "../src/server/academicPermissions";
import { hasLmsWorkspaceAccess, projectLmsSnapshotForPermissions } from "../src/server/lmsPermissions";
import { getHrisVisibleTabIds, projectHrisSnapshotForPermissions } from "../src/lib/hrisPermissions";
import { canReadRoleField, hideBoardingStudentProfile, hideStudentNis } from "../src/server/roleFieldProjection";
import { DOCUMENT_VIEWS, getDocumentReadAccess, parseDocumentView } from "../src/server/documentPermissions";
import { getPpdbCandidateReadAccess, projectPpdbCandidatePage } from "../src/server/ppdbPermissions";
import { getMasterDataStructureTabPermission, projectMasterDataStudentFields, projectMasterDataStructureRecords } from "../src/server/masterDataPermissions";
import { getLaundryVisibleTabIds, projectLaundrySnapshotForPermissions } from "../src/server/laundryPermissions";
import { getAlumniVisibleTabIds, projectAlumniCommunityEventsForPermissions, projectAlumniSnapshotForPermissions, projectAlumniTracerSnapshotForPermissions } from "../src/server/alumniPermissions";
import { hasUserManagementPermission, projectUserManagementProfile } from "../src/server/userManagementPermissions";
import { getDonationReadAccess, projectDonationSnapshot } from "../src/server/donationPermissions";
import { getCooperativeReadAccess, projectCooperativeSnapshot } from "../src/server/cooperativePermissions";
import { filterCrmContactsQuery, getCrmReadAccess, projectCrmContactsPage } from "../src/server/crmPermissions";
import { getMarketplaceReadAccess, projectMarketplaceSnapshot } from "../src/server/marketplacePermissions";
import { getDashboardReadAccess, projectDashboardSnapshot } from "../src/server/dashboardPermissions";
import { getEnterpriseReadAccess, projectEnterpriseFinanceSnapshot, projectEnterpriseUnmappedFinance, projectEnterpriseUnitsSnapshot } from "../src/server/enterprisePermissions";
import { getFinanceBudgetReadAccess, projectFinanceBudgetFinanceSnapshot, projectFinanceBudgetSnapshot } from "../src/server/financeBudgetPermissions";
import { getGeneralAffairsReadAccess, projectGeneralAffairsSnapshot, projectFleetSnapshot } from "../src/server/generalAffairsPermissions";
import { decryptBoardingCounselingNote, encryptBoardingCounselingNote } from "../src/server/supabaseBoardingCounseling";

const permissionEditorSource = readFileSync(new URL("../src/components/RoleFeaturePermissionEditor.tsx", import.meta.url), "utf8");
const genericPermissionLabelBlock = permissionEditorSource.match(/const PERMISSION_NAME_LABEL:\s*Record<string, string>\s*=\s*\{([\s\S]*?)\r?\n\};/)?.[1];
assert.ok(genericPermissionLabelBlock, "the per-account permission editor keeps its Indonesian label catalog");
const collectPermissionLabelKeys = (source: string) => new Set(
  [...source.matchAll(/^\s*["']?([a-z0-9-]+)["']?\s*:/gm)]
    .map((match) => match[1])
    .filter((key): key is string => Boolean(key)),
);
const genericPermissionLabelKeys = collectPermissionLabelKeys(genericPermissionLabelBlock);
assert.equal(isRolePermissionAllowed("Admin", "finance.action.schedule-bill-portal"), true);
assert.equal(isRolePermissionAllowed("Admin", "finance.action.schedule-bill-portal", { "finance.action.schedule-bill-portal": false }), false);
assert.equal(isRolePermissionAllowed("Admin", "finance.action.schedule-bill-portal", { "finance.field.student-billing": false }), false);
assert.equal(isRolePermissionAllowed("Walisantri", "finance.action.schedule-bill-portal", { "finance.action.schedule-bill-portal": true }), false);
const modulePermissionLabelSection = permissionEditorSource.match(
  /function humanizeModulePermissionName[\s\S]*?\r?\nfunction actorCanManageModule/,
)?.[0];
assert.ok(modulePermissionLabelSection, "module-specific permission labels remain discoverable for regression checks");
const modulePermissionLabelKeys = new Map<string, Set<string>>();
for (const match of modulePermissionLabelSection.matchAll(
  /if \(moduleId === "([^"]+)"\) \{\s*const labels: Record<string, string> = \{([\s\S]*?)\}\;/g,
)) {
  modulePermissionLabelKeys.set(match[1], collectPermissionLabelKeys(match[2]));
}
const missingPermissionLabels = Object.keys(ROLE_PERMISSION_POLICIES).filter((permissionId) => {
  const [moduleId, , ...labelParts] = permissionId.split(".");
  const labelId = labelParts.join(".");
  return !genericPermissionLabelKeys.has(labelId) && !modulePermissionLabelKeys.get(moduleId)?.has(labelId);
});
assert.deepEqual(
  missingPermissionLabels,
  [],
  "permission labels stay localized for every assignable permission",
);

assert.equal(isRolePermissionAllowed("Walisantri", "boarding.action.request-visit"), true);
assert.equal(isRolePermissionAllowed("Santri", "boarding.tab.visits", { boarding: true }), false);
assert.equal(isRolePermissionAllowed("Walisantri", "boarding.action.process-visit"), false);
assert.equal(isRolePermissionAllowed("Admin", "boarding.action.manage-visit-spaces"), true);
assert.equal(isRolePermissionAllowed("Ustadz", "boarding.action.manage-visit-spaces"), false);
assert.equal(isRolePermissionAllowed("Admin", "boarding.action.manage-visit-spaces", { "boarding.field.visit-contacts": false }), false);
assert.equal(isRolePermissionAllowed("Admin", "boarding.action.process-visit", { "boarding.field.visit-contacts": false }), false);
assert.equal(isRolePermissionAllowed("Walisantri", "boarding.action.request-visit", { "boarding.tab.visits": false }), false);

const retiredModule = "ecosystem" as ModuleId;

const generalAffairsPermissionIds = Object.keys(ROLE_PERMISSION_POLICIES).filter((permissionId) => permissionId.startsWith("ga."));
assert.equal(generalAffairsPermissionIds.length, 29, "the General Affairs permission matrix stays explicit and complete");
assert.equal(isModuleAssignableToRole("Pegawai", "ga"), false, "General Affairs remains outside the operational staff module ceiling");
for (const permissionId of generalAffairsPermissionIds) {
  assert.equal(isRolePermissionAssignable("Pegawai", permissionId), false);
  assert.equal(isRolePermissionAllowed("Pegawai", permissionId, { ga: true, [permissionId]: true }), false);
  assert.equal(isRolePermissionAllowed("Admin", permissionId, { [permissionId]: false }), false);
}

const generalAffairsFixture = {
  movementCount: 123,
  assetCategories: [{ id: "vehicle", code: "KENDARAAN", name: "Kendaraan", status: "active" }],
  facilities: [{ id: "asset-1", acquisition_value: 125000, acquired_on: "2026-01-01", estimatedValue: 110000, last_opname_on: "2026-02-01", custodian: "Staf UAT" }],
  inventory: [{ id: "item-1", unit_cost: 5000 }],
  movements: [{ id: "movement-1", item_id: "item-1", quantity_delta: 2, balance_after: 8, reason: "UAT" }],
};
const restrictedGeneralAffairs = projectGeneralAffairsSnapshot(generalAffairsFixture, getGeneralAffairsReadAccess("Admin", {
  "ga.field.asset-values": false,
  "ga.field.asset-custodian": false,
  "ga.field.inventory-costs": false,
  "ga.field.inventory-movements": false,
}));
assert.equal(restrictedGeneralAffairs.facilities[0].acquisition_value, null);
assert.equal(restrictedGeneralAffairs.facilities[0].custodian, null);
assert.equal(restrictedGeneralAffairs.inventory[0].unit_cost, null);
assert.deepEqual(restrictedGeneralAffairs.movements, []);
assert.equal(restrictedGeneralAffairs.movementCount, null);
assert.equal(projectGeneralAffairsSnapshot(generalAffairsFixture, getGeneralAffairsReadAccess("Admin")).movementCount, 123);
assert.deepEqual(fleetAssetCategories(restrictedGeneralAffairs.assetCategories).map(c => c.id), ["vehicle"]);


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
assert.deepEqual(ROLE_MODULES.Pegawai, [], "Pegawai receives no module access by default");
const userManagementSource = readFileSync(new URL("../src/pages/UserManagementView.tsx", import.meta.url), "utf8");
assert.match(userManagementSource, /Admin pesantren dapat membuat akun Ustadz, Pegawai, Santri, dan Wali Santri\./, "the user form accurately names every role a pesantren Admin may create");
assert.match(userManagementSource, /Hanya SuperAdmin yang dapat mengangkat Admin atau SuperAdmin\./, "the user form explains platform-role escalation accurately");
for (const moduleId of ["hris", "cooperative", "laundry", "donation", "finance"] as const) {
  assert.equal(isModuleAssignableToRole("Pegawai", moduleId), true, `${moduleId} is in the operational staff ceiling`);
  assert.equal(isModuleAccessible("Pegawai", moduleId), false, `${moduleId} stays off until explicitly assigned`);
  assert.equal(isModuleAccessible("Pegawai", moduleId, { [moduleId]: true }), true, `${moduleId} can be granted per account`);
}
for (const moduleId of ["settings", "users", "master-data", "tahfidz"] as const) {
  assert.equal(isModuleAssignableToRole("Pegawai", moduleId), false, `${moduleId} is outside the operational staff ceiling`);
  assert.equal(isModuleAccessible("Pegawai", moduleId, { [moduleId]: true }), false, `${moduleId} cannot be elevated with a stale or crafted grant`);
}
assert.equal(isRolePermissionAssignable("Pegawai", "hris.tab.attendance"), true);
assert.equal(isRolePermissionAssignable("Pegawai", "hris.tab.employees"), true, "the read-only employee roster is an explicit dependency for attendance entry");
assert.equal(isRolePermissionAssignable("Pegawai", "hris.field.employee-contact"), false, "employee personal contacts remain outside the staff role ceiling");
assert.equal(isRolePermissionAssignable("Pegawai", "hris.action.manage-employees"), false, "employee administration remains Admin-only");
assert.equal(isRolePermissionAllowed("Admin", "hris.field.employee-account-link", { "hris.field.employee-account-link": false }), false, "an Admin account can be denied employee-account linking independently");
assert.equal(isRolePermissionAssignable("Pegawai", "cooperative.action.top-up-wallet"), false, "wallet top-up remains outside the cashier role ceiling");
assert.equal(isRolePermissionAssignable("Pegawai", "donation.action.void-transactions"), false, "voiding donations remains outside the cashier role ceiling");
assert.equal(isRolePermissionAllowed("Pegawai", "hris.tab.attendance", { hris: true }), false, "module assignment alone does not enable any tab");
assert.equal(isRolePermissionAllowed("Pegawai", "hris.action.record-attendance", {
  hris: true,
  "hris.action.record-attendance": true,
  "hris.field.employee-directory": true,
  "hris.field.attendance-records": true,
}), false, "an action cannot bypass its denied parent tab");
const pegawaiAttendancePermissions = {
  hris: true,
  "hris.tab.employees": true,
  "hris.tab.attendance": true,
  "hris.action.record-attendance": true,
  "hris.field.employee-directory": true,
  "hris.field.attendance-records": true,
};
assert.equal(isRolePermissionAllowed("Pegawai", "hris.action.record-attendance", pegawaiAttendancePermissions), true);
assert.equal(isRolePermissionAllowed("Pegawai", "hris.action.record-attendance", {
  ...pegawaiAttendancePermissions,
  "hris.field.attendance-records": false,
}), false, "attendance writes require the attendance record field permission");
assert.equal(isValidRolePermissionOverrides({ "hris.tab.attendance": true, "hris.action.record-attendance": true }, "Pegawai"), true);
assert.equal(isValidRolePermissionOverrides({ "finance.tab.bills": true }, "Pegawai"), false, "a staff account cannot store overrides outside its role ceiling");
const normalizedPegawaiOverrides = normalizeUserRolePermissionOverrides("Pegawai", pegawaiAttendancePermissions);
assert.deepEqual(normalizedPegawaiOverrides, {
  "hris.tab.employees": true,
  "hris.tab.attendance": true,
  "hris.action.record-attendance": true,
  "hris.field.employee-directory": true,
  "hris.field.attendance-records": true,
});
assert.equal(isRolePermissionAllowed("Pegawai", "hris.action.record-attendance", {
  ...pegawaiAttendancePermissions,
  ...normalizedPegawaiOverrides,
}), true, "API permission normalization preserves an explicit Pegawai grant beside its module assignment");
const normalizedUstadzOverrides = normalizeUserRolePermissionOverrides("Ustadz", {
  tahfidz: true,
  "tahfidz.tab.badges": false,
});
assert.deepEqual(normalizedUstadzOverrides, { "tahfidz.tab.badges": false }, "normalization preserves a valid explicit denial");
assert.equal(isValidModulePermissions({ hris: true, "hris.tab.attendance": true }), true);
assert.equal(isModuleAccessible("SuperAdmin", retiredModule), false);
assert.equal(isModuleAccessible("Admin", retiredModule, { ecosystem: true }), false);
assert.equal(isValidModulePermissions({ finance: true, library: false }), true);
assert.equal(isValidModulePermissions({ finance: "false" }), false);
assert.equal(isValidModulePermissions({ notARealModule: true }), false);
assert.equal(isValidModulePermissions({ ecosystem: true }), false);
assert.equal(isValidModulePermissions([]), false);


assert.ok(getUserOverridableRolePermissionIds("Admin").includes("hris.tab.employees"), "Admin accounts can have HRIS tabs customized individually");
assert.ok(getUserOverridableRolePermissionIds("Admin").includes("hris.field.employee-contact"), "employee contact visibility can be restricted per account");
assert.ok(getUserOverridableRolePermissionIds("Admin").includes("hris.field.employee-account-link"), "employee account linking can be restricted per Admin account");
assert.ok(getUserOverridableRolePermissionIds("Admin").includes("healthcare.tab.records"), "Admin accounts can have UKS tabs customized individually");
assert.ok(getUserOverridableRolePermissionIds("Admin").includes("healthcare.field.medical-records"), "medical record access can be restricted per account");
assert.ok(getUserOverridableRolePermissionIds("Admin").includes("ppdb.action.evaluate-religious"), "PPDB candidate evaluators can be customized per account");
assert.ok(getUserOverridableRolePermissionIds("Admin").includes("ppdb.action.onboard-student"), "PPDB onboarding can be limited per account");
assert.ok(getUserOverridableRolePermissionIds("Admin").includes("ppdb.field.internal-notes"), "private PPDB notes can be hidden per account");
assert.ok(getUserOverridableRolePermissionIds("Admin").includes("ppdb.action.manage-interviews"), "PPDB interview scheduling can be limited per account");
assert.ok(getUserOverridableRolePermissionIds("Admin").includes("ppdb.action.cancel-interviews"), "PPDB interview cancellation can be limited per account");
assert.ok(getUserOverridableRolePermissionIds("Admin").includes("ppdb.field.interviewers"), "interviewer directory access can be limited per account");
assert.ok(getUserOverridableRolePermissionIds("Admin").includes("ppdb.field.interview-notes"), "interview notes can be hidden per account");
assert.ok(getRolePermissionParentTabs("ppdb.action.manage-interviews").includes("ppdb.tab.candidates"), "interview management belongs to the candidate workflow tab");
assert.ok(getRolePermissionRequiredChildren("hris.field.employee-directory").includes("ppdb.action.manage-interviews"), "interview management depends on HRIS employee directory access");
assert.equal(isRolePermissionAllowed("Admin", "ppdb.action.manage-interviews", { ppdb: true, hris: true, "hris.field.employee-directory": false }), false, "interview management cannot bypass an account-level HRIS directory denial");
assert.equal(isRolePermissionAllowed("Admin", "ppdb.action.cancel-interviews", { ppdb: true, "ppdb.field.interview-schedule": false }), false, "cancellation cannot bypass an account-level interview schedule denial");
assert.equal(isRolePermissionAllowed("Admin", "ppdb.field.interview-notes", { ppdb: true, "ppdb.field.interview-schedule": true, "ppdb.field.interview-notes": false }), false, "interview notes honor account-level field restrictions");
assert.equal(isRolePermissionAllowed("Santri", "ppdb.action.manage-interviews", { ppdb: true, "ppdb.action.manage-interviews": true }), false, "learners cannot gain PPDB interview management through a forged grant");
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
    assert.ok(getRolePermissionParentTabs(permissionId).length > 0 || getRolePermissionRequiredChildren(permissionId).length > 0, `${permissionId} is attached to a parent tab or is a required data gate`);
  }
}

const rbacMatrixRoles = ["SuperAdmin", "Admin", "Ustadz", "Santri", "Walisantri", "Pegawai", "Public"] as const;
const rbacMatrixPermissionIds = Object.keys(ROLE_PERMISSION_POLICIES);
for (const role of rbacMatrixRoles) {
  const overridableIds = new Set<string>(getUserOverridableRolePermissionIds(role));
  const allModuleGrants = Object.fromEntries(ALL_SYSTEM_MODULE_IDS.map((moduleId) => [moduleId, true]));
  const allFeatureGrants = Object.fromEntries([...overridableIds].map((permissionId) => [permissionId, true]));
  const allEligibleGrants = { ...allModuleGrants, ...allFeatureGrants };

  for (const permissionId of rbacMatrixPermissionIds) {
    const moduleId = permissionId.split(".")[0] as ModuleId;
    const assignable = isRolePermissionAssignable(role, permissionId);
    const overridable = overridableIds.has(permissionId);
    const expectedWithAllEligibleGrants = assignable && (role !== "Pegawai" || overridable);
    assert.equal(
      isRolePermissionAllowed(role, permissionId, allEligibleGrants),
      expectedWithAllEligibleGrants,
      `${role} ${permissionId} follows the role ceiling and explicit-grant model`,
    );

    if (!assignable) {
      assert.equal(
        isRolePermissionAllowed(role, permissionId, { ...allEligibleGrants, [permissionId]: true }),
        false,
        `${role} cannot gain ${permissionId} through a forged feature grant`,
      );
      assert.equal(
        isValidRolePermissionOverrides({ [permissionId]: true }, role),
        false,
        `${role} cannot persist an override outside its role ceiling`,
      );
      continue;
    }

    if (role !== "SuperAdmin") {
      assert.equal(
        isRolePermissionAllowed(role, permissionId, { ...allEligibleGrants, [moduleId]: false }),
        false,
        `${role} ${permissionId} remains subordinate to its module grant`,
      );
      if (overridable) {
        assert.equal(isValidRolePermissionOverrides({ [permissionId]: false }, role), true);
        assert.equal(
          isRolePermissionAllowed(role, permissionId, { ...allEligibleGrants, [permissionId]: false }),
          false,
          `${role} can explicitly deny ${permissionId} for one account`,
        );
      }
    } else {
      assert.equal(isValidRolePermissionOverrides({ [permissionId]: false }, role), false);
    }
  }
}

for (const permissionId of [
  "master-data.tab.students", "master-data.tab.buildings", "master-data.tab.rooms", "master-data.tab.classes",
  "master-data.tab.structure-map", "master-data.action.manage-students", "master-data.action.import-students",
  "master-data.action.export-students", "master-data.action.manage-structures", "master-data.action.import-structures",
  "master-data.action.export-structures", "master-data.action.manage-naming-series", "master-data.action.manage-references",
  "master-data.action.export-audit", "master-data.field.student-identifiers", "master-data.field.student-contact",
  "master-data.field.student-personal-details", "master-data.field.student-health",
]) {
  assert.ok(getUserOverridableRolePermissionIds("Admin").includes(permissionId as keyof typeof ROLE_PERMISSION_POLICIES), `${permissionId} can be customized per Admin account`);
}
assert.equal(isRolePermissionAllowed("Admin", "master-data.tab.students", { "master-data.tab.entities": false }), false, "the student tab stays under the Data Induk entity permission");
assert.equal(isRolePermissionAllowed("Admin", "master-data.action.manage-students", { "master-data.field.student-contact": false }), false, "editing students requires access to fields that the edit form could otherwise overwrite");
assert.equal(isRolePermissionAllowed("Admin", "master-data.action.manage-students", { "master-data.field.student-health": false }), false, "editing students requires the health field group to avoid erasing hidden fields");
assert.equal(isRolePermissionAllowed("Admin", "master-data.action.import-students", { "master-data.field.student-personal-details": false }), false, "student import requires personal-detail access because its CSV includes gender");
assert.equal(isRolePermissionAllowed("Ustadz", "master-data.tab.students", { "master-data.tab.students": true }), false, "per-account overrides cannot raise Ustadz above the Master Data role ceiling");
assert.equal(getMasterDataStructureTabPermission("Gedung"), "master-data.tab.buildings");
assert.equal(getMasterDataStructureTabPermission("Kamar"), "master-data.tab.rooms");
assert.equal(getMasterDataStructureTabPermission("Kelas"), "master-data.tab.classes");
assert.equal(getMasterDataStructureTabPermission("Tidak dikenal"), null, "unknown structure categories fail closed");
const structureFixture = [{ category: "Gedung" }, { category: "Kamar" }, { category: "Kelas" }];
assert.deepEqual(projectMasterDataStructureRecords({ role: "Admin", modulePermissions: {
  "master-data.tab.entities": false,
  "master-data.tab.students": false,
  "master-data.tab.structure": true,
  "master-data.tab.buildings": true,
  "master-data.tab.rooms": false,
  "master-data.tab.classes": false,
  "master-data.tab.structure-map": false,
} }, structureFixture), [{ category: "Gedung" }], "structure API projection hides categories the account cannot open");
assert.deepEqual(projectMasterDataStructureRecords({ role: "Admin", modulePermissions: {
  "master-data.tab.entities": true,
  "master-data.tab.students": true,
} }, structureFixture), structureFixture, "student management can read structure choices needed for student relationships");
const studentProjection = projectMasterDataStudentFields({ role: "Admin", modulePermissions: {
  "master-data.field.student-identifiers": false,
  "master-data.field.student-contact": false,
  "master-data.field.student-personal-details": false,
  "master-data.field.student-health": false,
} }, {
  id: "student-1", name: "Santri Uji", nis: "NIS-001", identifier: "NIS-ALIAS", nik: "1234", nisn: "5678", hasNik: true, hasNis: true, hasNisn: true,
  phone: "081234567890", contact: "081234567890", email: "santri@example.invalid", parentName: "Wali Uji", parentPhone: "081299999999", waliSantriId: "wali-1",
  address: "Alamat Uji", province: "Jawa Barat", postalCode: "40111", gender: "L", dob: "2012-01-01", date_of_birth: "2012-01-01", religion: "Islam", fatherJob: "Petani", familyIncome: "Rahasia", medical: "Alergi", bloodType: "O", grade: "VII",
});
assert.deepEqual(studentProjection, {
  id: "student-1", name: "Santri Uji", grade: "VII",
}, "Master Data response projection omits denied identity metadata, contact, personal detail, and health groups");
const studentProjectionAllowed = projectMasterDataStudentFields({ role: "Admin" }, { nik: "1234", phone: "081234567890", medical: "Alergi" });
assert.equal(studentProjectionAllowed.nik, "1234");
assert.equal(studentProjectionAllowed.phone, "081234567890");
assert.equal(studentProjectionAllowed.medical, "Alergi");
const prototypeKeyProjection = projectMasterDataStudentFields({ role: "Admin" }, JSON.parse('{"name":"Santri Uji","__proto__":{"polluted":true},"constructor":{"prototype":{"polluted":true}}}'));
assert.equal(prototypeKeyProjection.name, "Santri Uji");
assert.equal(Object.prototype.hasOwnProperty.call(prototypeKeyProjection, "__proto__"), false, "untrusted JSON cannot mutate the projection object's prototype");
assert.equal(Object.prototype.hasOwnProperty.call(prototypeKeyProjection, "constructor"), false, "prototype constructor keys are omitted from projected student fields");
const nestedStudentProjection = projectMasterDataStudentFields({ role: "Admin", modulePermissions: {
  "master-data.field.student-identifiers": false,
  "master-data.field.student-contact": false,
  "master-data.field.student-personal-details": false,
  "master-data.field.student-health": false,
} }, {
  id: "student-2", name: "Santri Bertingkat", grade: "VII",
  identity: { studentCode: "NIS-002", nationalId: "NIK-002" },
  contact: { fatherPhone: "081200000002", emergencyContacts: [{ name: "Wali", phone: "081200000003" }] },
  customNotes: "Kontak wali: 081200000004",
  unknownProfile: { nested: { medicalNotes: "Alergi", dateOfBirth: "2012-02-02" } },
  className: "VII-A", halaqah: "Halaqah 1",
});
assert.deepEqual(nestedStudentProjection, {
  id: "student-2", name: "Santri Bertingkat", grade: "VII",
  className: "VII-A", halaqah: "Halaqah 1",
}, "restricted Master Data p…28154 tokens truncated…ehouse", "intelligence.tab.knowledge", "intelligence.field.operational-metrics",
  "intelligence.field.tahfidz-leaderboard", "intelligence.field.document-search",
  "enterprise.tab.dashboard", "enterprise.tab.registry", "enterprise.tab.transfers", "enterprise.tab.billing", "enterprise.tab.analytics",
  "enterprise.action.manage-units", "enterprise.action.map-master-data", "enterprise.action.map-finance-records",
  "enterprise.field.unit-summary", "enterprise.field.unit-directory", "enterprise.field.unit-location", "enterprise.field.audit-history",
  "enterprise.field.master-data-records", "enterprise.field.finance-mapping-records", "enterprise.field.finance-bills",
  "enterprise.field.finance-expenses", "enterprise.field.finance-ledger", "enterprise.field.finance-amounts",
  "erp.tab.budget", "erp.tab.forecast", "erp.tab.expenses", "erp.tab.approvals", "erp.tab.books", "erp.tab.statements", "erp.tab.cashflow",
  "erp.action.manage-plans", "erp.action.approve-plans", "erp.action.close-plans", "erp.action.map-legacy-unit",
  "erp.field.budget-plans", "erp.field.budget-allocations", "erp.field.budget-actuals", "erp.field.finance-ledger",
  "erp.field.finance-bills", "erp.field.finance-expenses", "erp.field.finance-amounts", "cbt.tab.import",
]) assert.ok(getUserOverridableRolePermissionIds("Admin").includes(permissionId as keyof typeof ROLE_PERMISSION_POLICIES), `${permissionId} can be customized per Admin account`);
assert.equal(isRolePermissionAllowed("Admin", "enterprise.action.manage-units", { "enterprise.tab.registry": false }), false, "unit mutations require the registry tab");
assert.equal(isRolePermissionAllowed("Admin", "erp.action.approve-plans", { "erp.tab.approvals": false }), false, "budget approval requires the approvals tab");
assert.equal(isRolePermissionAllowed("Admin", "erp.action.approve-plans", { "erp.field.budget-allocations": false }), false, "budget approval requires access to allocations");
assert.equal(isRolePermissionAllowed("Admin", "erp.action.export-tax-register", { "erp.field.accounting-amounts": false }), false, "tax export requires accounting amounts");
assert.equal(isRolePermissionAllowed("Admin", "erp.action.export-cashflow", { "erp.field.finance-ledger": false }), false, "cashflow export requires ledger access");
assert.equal(isRolePermissionAllowed("Admin", "erp.action.export-budget-realization", { "erp.field.budget-actuals": false }), false, "budget export requires actuals access");
assert.ok(getUserOverridableRolePermissionIds("Admin").includes("erp.action.export-tax-register"));
assert.ok(getUserOverridableRolePermissionIds("Admin").includes("erp.field.consolidation-data"));
assert.equal(isRolePermissionAllowed("Admin", "erp.action.export-consolidation", { "erp.field.consolidation-data": false }), false);
assert.equal(isRolePermissionAllowed("Admin", "erp.field.consolidation-data", { "erp.field.accounting-amounts": false }), false);
assert.ok(getUserOverridableRolePermissionIds("Admin").includes("erp.action.export-restricted-funds"));
assert.equal(isRolePermissionAllowed("Admin", "erp.action.export-restricted-funds", { "erp.field.accounting-amounts": false }), false);
assert.equal(isRolePermissionAllowed("Admin", "erp.action.export-restricted-funds", { "erp.action.export-restricted-funds": false }), false);
assert.ok(getUserOverridableRolePermissionIds("Admin").includes("erp.action.export-accounting-reports"));
assert.equal(isRolePermissionAllowed("Admin", "erp.action.export-accounting-reports"), true);
assert.equal(isRolePermissionAllowed("Admin", "erp.action.export-accounting-reports", { "erp.action.export-accounting-reports": false }), false);
assert.equal(isRolePermissionAllowed("Admin", "erp.action.export-accounting-reports", { "erp.field.accounting-amounts": false }), false);
assert.equal(isRolePermissionAllowed("Admin", "erp.action.export-accounting-reports", { "erp.tab.accounting": false }), false);
assert.equal(isRolePermissionAllowed("Ustadz", "erp.action.export-accounting-reports", { "erp.action.export-accounting-reports": true }), false);
assert.equal(isRolePermissionAllowed("Ustadz", "enterprise.tab.registry", { "enterprise.tab.registry": true }), false, "enterprise grants cannot elevate Ustadz above the role ceiling");

const dashboardLimited = getDashboardReadAccess("Admin", {
  "dashboard.tab.overview": true,
  "dashboard.field.admissions-summary": true,
  "dashboard.field.student-summary": false,
  "dashboard.field.finance-summary": true,
  "dashboard.field.operational-signals": false,
}, "dashboard");
assert.equal(dashboardLimited.exportSummary, true);
assert.equal(getDashboardReadAccess("Admin", { "dashboard.action.export-summary": false }, "dashboard").exportSummary, false);
assert.equal(getDashboardReadAccess("Admin", { "dashboard.tab.overview": false }, "dashboard").exportSummary, false);
assert.equal(getDashboardReadAccess("Admin", {}, "intelligence").exportSummary, false);
const projectedDashboard: Record<string, any> = projectDashboardSnapshot({
  ppdb: { enabled: true, total: 4, accepted: 2, pending: 2, stages: [{ stage: "Accepted", count: 2, candidateNames: ["private"] }], rawRows: [{ name: "private" }] },
  masterData: { enabled: true, activeStudents: 9, maleStudents: 5, femaleStudents: 4, identities: ["private"] },
  finance: { enabled: true, outstandingAmount: 500, periodIncome: 250, monthlyTrend: [{ month: "2026-11", income: 250, expense: 0, internalNote: "private" }], rawRows: ["private"] },
  periodStart: "2026-11-01T00:00:00.000Z", periodEnd: "2026-11-30T23:59:59.000Z", unexpected: "private",
}, dashboardLimited);
assert.equal(projectedDashboard.ppdb.total, 4);
assert.equal(projectedDashboard.ppdb.stages[0].candidateNames, undefined, "dashboard aggregation does not expose candidate identities");
assert.equal(projectedDashboard.ppdb.rawRows, undefined, "unknown dashboard payload fields are not forwarded");
assert.deepEqual(projectedDashboard.masterData, { enabled: false }, "student aggregates are removed when the field permission is denied");
assert.equal(projectedDashboard.finance.outstandingAmount, 500);
assert.equal(projectedDashboard.finance.monthlyTrend[0].internalNote, undefined, "finance projection forwards only aggregate fields");
assert.equal(projectedDashboard.unexpected, undefined);

const signalsOnly = getDashboardReadAccess("Admin", {
  "dashboard.field.admissions-summary": false,
  "dashboard.field.student-summary": false,
  "dashboard.field.finance-summary": false,
  "dashboard.field.operational-signals": true,
}, "dashboard");
const signalProjection = projectDashboardSnapshot({
  ppdb: { enabled: true, pending: 3, candidateNames: ["private"] },
  finance: { enabled: true, verificationCount: 2, openBillCount: 4, outstandingAmount: 500, periodIncome: 20, periodExpense: 40 },
}, signalsOnly);
assert.deepEqual(signalProjection.operationalSignals, ["pending-admissions", "payment-verification", "open-bills", "negative-cashflow"]);
assert.deepEqual(signalProjection.ppdb, { enabled: false }, "signal permission does not expose admissions aggregates");
assert.deepEqual(signalProjection.finance, { enabled: false }, "signal permission does not expose financial amounts");
assert.deepEqual(projectDashboardSnapshot({ ppdb: { enabled: false, pending: 3 }, finance: { enabled: false, openBillCount: 4 } }, signalsOnly).operationalSignals, [], "disabled source modules do not generate signals");
assert.deepEqual(projectedDashboard.operationalSignals, [], "disabled signal permission hides all indicators");

const enterpriseAccess = getEnterpriseReadAccess("Admin", {
  "enterprise.tab.registry": true, "enterprise.tab.transfers": true, "enterprise.tab.billing": true, "enterprise.tab.analytics": true,
  "enterprise.field.unit-directory": true, "enterprise.field.unit-location": false, "enterprise.field.audit-history": true,
  "enterprise.field.master-data-records": true, "enterprise.field.finance-mapping-records": true,
  "enterprise.field.finance-bills": true, "enterprise.field.finance-expenses": true, "enterprise.field.finance-ledger": true,
  "enterprise.field.finance-amounts": false,
}, "registry");
const projectedUnits: Record<string, any> = projectEnterpriseUnitsSnapshot({
  units: [{ id: "unit-1", code: "PST", name: "Pesantren", unitType: "pesantren", location: "private address", status: "active", createdBy: "private", internal: "private" }],
  events: [{ id: "event-1", actorUserId: "private", before: { name: "private" }, action: "update", after: { name: "Pesantren", location: "private address", secret: "private" }, createdAt: "2026-11-29T00:00:00Z" }],
}, enterpriseAccess);
assert.equal(projectedUnits.units[0].location, "", "unit locations are withheld when the location field is denied");
assert.equal(projectedUnits.units[0].createdBy, undefined, "unit actor identifiers are never forwarded");
assert.equal(projectedUnits.events[0].actorUserId, undefined, "audit actor identifiers are not forwarded");
assert.equal(projectedUnits.events[0].before, undefined, "audit before-images are not forwarded");
assert.equal(projectedUnits.events[0].after.secret, undefined, "audit payloads are allow-listed");
const unitSummaryWithoutAudit = projectEnterpriseUnitsSnapshot({
  units: [{ id: "unit-1", status: "active" }], events: [{ id: "event-1" }],
}, { ...enterpriseAccess, unitSummary: true, auditHistory: false, unitDirectory: false });
assert.equal(unitSummaryWithoutAudit.summary?.auditEvents, null, "unit summary does not disclose audit counts when audit history is denied");
assert.deepEqual(unitSummaryWithoutAudit.events, []);
const projectedEnterpriseFinance = projectEnterpriseFinanceSnapshot({
  bills: [{ id: "bill-1", santriName: "Santri Uji", amount: 1000, paidAmount: 500, internal: "private" }],
  expenses: [{ id: "expense-1", description: "Operasional", amount: 200, status: "approved", unitId: "unit-1", requesterId: "private" }],
  ledger: [{ id: "ledger-1", amount: 500, description: "Penerimaan", unitId: "unit-1", raw: "private" }],
}, enterpriseAccess, "transfers");
assert.deepEqual(projectedEnterpriseFinance.bills, [], "the transfers endpoint omits billing data");
assert.equal(projectedEnterpriseFinance.ledger[0].amount, null, "enterprise ledger amounts are withheld without the amount grant");
assert.equal(projectedEnterpriseFinance.ledger[0].raw, undefined);
const projectedUnmapped = projectEnterpriseUnmappedFinance({ expenses: [{ id: "expense-2", category: "Umum", description: "Operasional", department: "Dapur", amount: 100, requesterName: "Private Person", private: "private" }], expenseCount: 1 }, enterpriseAccess);
assert.equal(projectedUnmapped.expenses[0].amount, null);
assert.equal(projectedUnmapped.expenses[0].requesterName, "", "unmapped finance records do not expose requester identity");
assert.equal(projectedUnmapped.expenses[0].private, undefined);

const budgetAccess = getFinanceBudgetReadAccess("Admin", {
  "erp.tab.books": true, "erp.tab.statements": true, "erp.tab.approvals": true,
  "erp.field.finance-ledger": true, "erp.field.finance-bills": true, "erp.field.finance-expenses": true,
  "erp.field.finance-amounts": false, "erp.field.budget-plans": true, "erp.field.budget-allocations": true,
  "erp.field.budget-actuals": false,
}, "books");
const projectedBudget = projectFinanceBudgetSnapshot({
  plans: [{ id: "plan-1", notes: "Plan", createdBy: "private", lines: [{ id: "line-1", allocatedAmount: 1000, actualAmount: 900, internal: "private" }] }],
  units: [{ id: "unit-1", name: "Pesantren", internal: "private" }],
  financeLocked: true,
}, budgetAccess);
assert.equal(projectedBudget.plans[0].createdBy, undefined, "budget projections omit actor identifiers");
assert.equal(projectedBudget.plans[0].lines[0].actualAmount, null, "actual amounts require the actuals field permission");
assert.equal(projectedBudget.plans[0].lines[0].internal, undefined);
const projectedBudgetBooks = projectFinanceBudgetFinanceSnapshot({ ledger: [{ id: "ledger-1", amount: 100, private: "private" }] }, budgetAccess, "books");
assert.equal(projectedBudgetBooks.ledger[0].amount, null, "ERP ledger amounts are withheld when denied");
assert.equal(projectedBudgetBooks.ledger[0].private, undefined);
assert.equal(projectFinanceBudgetFinanceSnapshot({ ledger: [{ id: "ledger-1" }] }, budgetAccess, "statements").ledger.length, 0, "statement views do not include ledger rows");
const cashflowAccess = getFinanceBudgetReadAccess("Admin", {
  "erp.tab.cashflow": true,
  "erp.field.finance-ledger": true,
  "erp.field.finance-amounts": true,
}, "cashflow");
assert.equal(cashflowAccess.financeLedger, true, "cashflow ledger requires and honors its per-account field permission");
const projectedCashflow = projectFinanceBudgetFinanceSnapshot({
  ledger: [{ id: "cash-1", type: "income", date: "2026-12-01T00:00:00Z", amount: 100, private: "private" }],
  bills: [{ paidAmount: 500 }], expenses: [{ amount: 200 }],
}, cashflowAccess, "cashflow");
assert.equal(projectedCashflow.ledger[0].amount, 100, "authorized ERP cashflow includes posted ledger amounts");
assert.equal(projectedCashflow.ledger[0].private, undefined, "ERP cashflow uses an explicit ledger projection");
assert.deepEqual(projectedCashflow.bills, [], "ERP cashflow does not duplicate bill source rows");
assert.deepEqual(projectedCashflow.expenses, [], "ERP cashflow does not duplicate expense source rows");
const deniedCashflowAccess = getFinanceBudgetReadAccess("Admin", {
  "erp.tab.cashflow": true,
  "erp.field.finance-ledger": false,
  "erp.field.finance-amounts": false,
}, "cashflow");
assert.deepEqual(projectFinanceBudgetFinanceSnapshot({ ledger: [{ id: "cash-1", amount: 100 }] }, deniedCashflowAccess, "cashflow").ledger, [], "cashflow never returns rows when ledger access is denied");

assertRoutePermissions('app.get("/api/dashboard/snapshot"', ["loadDashboardActor", "projectDashboardSnapshot"]);
assertRoutePermissions('app.get("/api/erp/budget/snapshot"', ["loadFinanceBudgetActor", "projectFinanceBudgetSnapshot"]);
assertRoutePermissions('app.post("/api/erp/budget/mutations"', ["loadFinanceBudgetActor", "erp.action.manage-plans", "erp.action.approve-plans", "erp.action.close-plans"]);
assertRoutePermissions('app.get("/api/finance/snapshot"', ["loadFinanceBudgetActor", "projectFinanceBudgetFinanceSnapshot"]);
assertRoutePermissions('app.get("/api/enterprise/units/snapshot"', ["loadEnterpriseUnitsActor", "projectEnterpriseUnitsSnapshot"]);
assertRoutePermissions('app.post("/api/enterprise/units/mutations"', ["enterprise.action.manage-units"]);
assertRoutePermissions('app.get("/api/enterprise/master-data/unit-assignment/unmapped"', ["loadEnterpriseUnitsMasterDataActor", "projectEnterpriseUnmappedMasterData"]);
assertRoutePermissions('app.post("/api/enterprise/master-data/unit-assignment"', ["loadEnterpriseUnitsMasterDataActor", "assignSupabaseMasterDataUnit"]);
assertRoutePermissions('app.get("/api/enterprise/finance/unit-assignment/unmapped"', ["loadEnterpriseUnitsFinanceActor", "projectEnterpriseUnmappedFinance"]);
assertRoutePermissions('app.post("/api/enterprise/finance/unit-assignment"', ["loadEnterpriseUnitsFinanceActor", "assignSupabaseLegacyFinanceExpenseUnit"]);
assertRoutePermissions('app.get("/api/enterprise/finance/snapshot"', ["loadEnterpriseUnitsFinanceActor", "projectEnterpriseFinanceSnapshot"]);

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

// Finance is API-only for employees. Direct database module access stays closed.
const pegawaiRbacMigration = readFileSync("supabase/migrations/20270410000000_pegawai_operational_rbac.sql", "utf8");
const pegawaiRoleBlock = pegawaiRbacMigration.match(
  /WHEN 'pegawai' THEN\s+v_role_modules := ARRAY\[([\s\S]*?)\]::TEXT\[\];/,
);
assert.ok(pegawaiRoleBlock, "Pegawai has an explicit database role ceiling.");
const pegawaiDatabaseModules = [...pegawaiRoleBlock[1].matchAll(/'([^']+)'/g)].map(([, moduleId]) => moduleId).sort();
assert.deepEqual(ROLE_MODULES.Pegawai, [], "Pegawai has no modules enabled by default.");
assert.deepEqual(
  pegawaiDatabaseModules,
  [...(ROLE_MODULE_ASSIGNMENT_CEILINGS.Pegawai || [])].filter((id) => id !== "finance").sort(),
  "SQL Pegawai module ceiling excludes API-only finance access.",
);
const employeeExpenseGrants = {
  finance: true, "finance.tab.expenses": true,
  "finance.field.expense-requests": true, "finance.action.submit-expense": true,
};
assert.equal(isRolePermissionAllowed("Pegawai", "finance.action.submit-expense", employeeExpenseGrants), true);
assert.equal(isRolePermissionAllowed("Pegawai", "finance.action.submit-expense", { ...employeeExpenseGrants, "finance.field.expense-requests": false }), false);
assert.equal(isRolePermissionAllowed("Pegawai", "finance.action.submit-expense", { ...employeeExpenseGrants, finance: false }), false);
assert.equal(isRolePermissionAllowed("Pegawai", "finance.action.approve-expense", { ...employeeExpenseGrants, "finance.action.approve-expense": true }), false);
assert.equal(isRolePermissionAllowed("Pegawai", "finance.tab.ledger", { ...employeeExpenseGrants, "finance.tab.ledger": true }), false);
assert.equal(isRolePermissionAllowed("Pegawai", "finance.tab.bills", { ...employeeExpenseGrants, "finance.tab.bills": true }), false);

const pegawaiRbacDatabaseTests = readFileSync("supabase/tests/pegawai_operational_rbac.test.sql", "utf8");
const pgTapPlan = Number(pegawaiRbacDatabaseTests.match(/SELECT plan\((\d+)\);/)?.[1]);
const pgTapAssertions = [...pegawaiRbacDatabaseTests.matchAll(/^SELECT\s+(?:ok|is|throws_ok|lives_ok)\(/gm)].length;
assert.equal(pgTapPlan, pgTapAssertions, "Pegawai pgTAP plan matches its assertion count.");
for (const guardName of ["assert_cooperative_actor", "assert_donation_admin"]) {
  assert.ok(pegawaiRbacDatabaseTests.includes(`public.${guardName}(`), `${guardName} has database regression coverage.`);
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

for (const permissionId of ["tahfidz.action.assess-audio", "tahfidz.action.comment-student", "tahfidz.action.send-reminders"]) {
  assert.equal(getUserOverridableRolePermissionIds("Admin").includes(permissionId as keyof typeof ROLE_PERMISSION_POLICIES), false, `${permissionId} is not an account override without a persisted workflow`);
  assert.equal(getUserOverridableRolePermissionIds("Ustadz").includes(permissionId as keyof typeof ROLE_PERMISSION_POLICIES), false, `${permissionId} cannot be granted to Ustadz as an account override without a persisted workflow`);
}

const tahfidzManagerSource = readFileSync(new URL("../src/pages/TahfidzManager.tsx", import.meta.url), "utf8");
assert.match(tahfidzManagerSource, /const canUseLegacyTahfidzComments = !SUPABASE_TAHFIDZ_RUNTIME && canCommentOnStudent;/, "the comment dialog stays hidden in the Supabase runtime until a persisted workflow exists");
assert.match(tahfidzManagerSource, /\{canUseLegacyTahfidzComments && <button/, "the unsupported comment action is not exposed in Supabase mode");
assert.match(tahfidzManagerSource, /isCommentModalOpen && canUseLegacyTahfidzComments/, "a stale open state cannot expose the unsupported modal in Supabase mode");
assert.match(tahfidzManagerSource, /\{canSendTahfidzReminders && !SUPABASE_TAHFIDZ_RUNTIME && <button/, "the reminder action is hidden in Supabase mode until a persisted delivery service exists");
assert.doesNotMatch(tahfidzManagerSource, /title="Pengingat belum tersedia\."/, "the Supabase screen must not show a dead disabled reminder control");

for (const view of DOCUMENT_VIEWS) {
  assert.equal(parseDocumentView(view), view, `document view ${view} is accepted`);
}
assert.equal(parseDocumentView("unknown-view"), null, "unknown document views are denied");
assert.equal(parseDocumentView(null), null, "non-string document views are denied");

assert.deepEqual(getDocumentReadAccess("Admin"), {
  correspondents: true,
  summary: true,
  attachmentMetadata: true,
}, "Admin receives the default document read fields");
assert.deepEqual(getDocumentReadAccess("Admin", {
  document: true,
  "document.field.correspondents": false,
}), {
  correspondents: false,
  summary: true,
  attachmentMetadata: true,
}, "a per-account field deny removes only correspondent data");
assert.deepEqual(getDocumentReadAccess("Admin", { document: false }), {
  correspondents: false,
  summary: false,
  attachmentMetadata: false,
}, "a disabled parent module denies every document field");
assert.deepEqual(getDocumentReadAccess("Santri", {
  document: true,
  "document.field.correspondents": true,
  "document.field.summary": true,
  "document.field.attachment-metadata": true,
}), {
  correspondents: false,
  summary: false,
  attachmentMetadata: false,
}, "stored grants cannot expose internal document fields to Santri");

const authContextSource = readFileSync(new URL("../src/contexts/AuthContext.tsx", import.meta.url), "utf8");
assert.match(authContextSource, /class AuthProfileAccessError extends Error/, "profile access denials are separated from transient failures");
assert.match(authContextSource, /response\.status === 401 \|\| response\.status === 403 \|\| response\.status === 404/, "revoked or missing profiles are treated as terminal access denials");
assert.match(authContextSource, /if \(!\(error instanceof AuthProfileAccessError\)\) throw error;/, "transient profile failures do not clear an existing session");
assert.match(authContextSource, /const latestUserId = latest\?\.data\.session\?\.user\.id \?\? null;/, "an absent local Supabase session cannot preserve stale UI identity");
assert.match(authContextSource, /setAuthSession\(null\);\s*setUser\(null\);\s*setRole\('Public'\);/, "terminal profile denials immediately clear stale client identity and permissions");
assert.match(authContextSource, /signOut\(\{ scope: 'local' \}\)/, "invalid profiles revoke only the current browser session");
assert.match(authContextSource, /transient errors preserve the profile/, "the focus refresh preserves the UI profile when the service is temporarily unavailable");

for (const [permission, field] of [
  ["master-data.action.print-student-card", "master-data.field.student-identifiers"],
  ["master-data.action.manage-student-card-designs", "master-data.field.student-identifiers"],
  ["alumni.action.print-card", "alumni.field.student-identifiers"],
  ["alumni.action.manage-card-designs", "alumni.field.student-identifiers"],
  ["cooperative.action.print-wallet-card", "cooperative.field.wallet-identifiers"],
  ["cooperative.action.manage-wallet-card-designs", "cooperative.field.wallet-identifiers"],
]) {
  assert.equal(isRolePermissionAllowed("Admin", permission), true);
  assert.equal(isRolePermissionAllowed("Admin", permission, { [field]: false }), false);
  assert.equal(isRolePermissionAllowed("Admin", permission, { [permission]: false }), false);
  assert.equal(isRolePermissionAllowed("Santri", permission), false);
}
const publishedIdentity = [{ nis: "123", publicationIdentity: { version: 1, nis: "123", studentName: "Santri Uji" } }];
assert.equal(projectAcademicStudentIdentifiers(publishedIdentity, "Admin")[0].publicationIdentity.nis, "123");
const hiddenPublishedIdentity = projectAcademicStudentIdentifiers(publishedIdentity, "Admin", { "academic.field.student-identifiers": false });
assert.equal(hiddenPublishedIdentity[0].nis, "");
assert.equal(hiddenPublishedIdentity[0].publicationIdentity.nis, "");
assert.equal(publishedIdentity[0].publicationIdentity.nis, "123");

const walletRef = walletCardReference("a1700000-0000-4000-8000-000000000031")!;
assert.deepEqual(JSON.parse(walletRef), { type: "erp4-wallet-reference", id: "a1700000-0000-4000-8000-000000000031" });
assert.equal(parseWalletCardReference(walletRef), "a1700000-0000-4000-8000-000000000031");
assert.equal(parseWalletCardReference('{"type":"other","id":"a1700000-0000-4000-8000-000000000031"}'), undefined);
assert.equal(parseWalletCardReference("invalid"), undefined);
assert.equal(walletCardReference("invalid"), undefined);

assert.equal(canOpenKitchen("Admin"), true);
assert.equal(canOpenKitchen("Admin", { ga: false }), false);
assert.equal(canOpenKitchen("Admin", { "ga.tab.inventory": false }), true);
assert.equal(canOpenKitchen("Admin", { "ga.tab.kitchen": false }), false);
assert.equal(canOpenKitchen("Pegawai", { ga: true, "ga.tab.inventory": true, "ga.tab.kitchen": true }), false);
assert.equal(isRolePermissionAllowed("Admin", "ga.action.record-asset-maintenance", { "ga.tab.facilities": false }), false);
assert.equal(isRolePermissionAllowed("Admin", "ga.action.record-fleet-maintenance", { "ga.action.record-fleet-maintenance": false }), false);
assert.equal(isRolePermissionAllowed("Admin", "ga.action.record-fleet-maintenance", { "ga.tab.facilities": false }), true);
assert.equal(isRolePermissionAllowed("Admin", "ga.action.record-fleet-trip"), true);
assert.equal(isRolePermissionAllowed("Admin", "ga.action.record-fleet-trip", { "ga.action.record-fleet-trip": false }), false);
assert.equal(isRolePermissionAllowed("Admin", "ga.action.record-fleet-trip", { "ga.tab.fleet": false }), false);
assert.equal(isRolePermissionAllowed("Pegawai", "ga.action.record-fleet-trip"), false);
assert.equal(canOpenFleet("Admin"), true);
assert.equal(canOpenFleet("Admin", { ga: false }), false);
assert.equal(canOpenFleet("Admin", { "ga.tab.facilities": false }), true);
assert.equal(canOpenFleet("Admin", { "ga.tab.fleet": false }), false);
assert.equal(canOpenFleet("Pegawai", { ga: true, "ga.tab.fleet": true }), false);
const fleetFixture = {
  assetCategories: [
    { id: "vehicle", code: "KENDARAAN", name: "Kendaraan", status: "active" },
    { id: "building", code: "GEDUNG", name: "Gedung", status: "active" },
    { id: "old", code: "LOGISTIK", name: "Arsip", status: "inactive" },
  ],
  facilities: [
    { id: "car", category_reference_id: "vehicle", custodian: "Petugas", acquisition_value: 100 },
    { id: "building", category_reference_id: "building", custodian: "Petugas" },
    { id: "old", category_reference_id: "old" },
  ],
};
const fleet = projectFleetSnapshot(fleetFixture, "Admin", { "ga.tab.facilities": false, "ga.field.fleet-custodian": false });
assert.deepEqual(fleet.assetCategories.map(c => c.id), ["vehicle"]);
assert.deepEqual(fleet.facilities.map(a => a.id), ["car"]);
assert.equal(fleet.facilities[0].custodian, null);
assert.equal(Object.hasOwn(fleet.facilities[0], "acquisition_value"), false);
assert.deepEqual(projectFleetSnapshot(fleetFixture, "Admin", { "ga.tab.fleet": false }).facilities, []);
assert.deepEqual(projectFleetSnapshot(fleetFixture, "Pegawai", { "ga.tab.fleet": true }).facilities, []);
assert.deepEqual(fleetAssetCategories([{ code: "GEDUNG", status: "active" }, { code: "KENDARAAN", status: "active" },
  { code: "LOGISTIK", status: "active" }, { code: "LOGISTIK", status: "inactive" }]).map(c => c.code), ["KENDARAAN", "LOGISTIK"]);
const transportFixture = [{ id: "1", category_reference_id: "vehicle", status: "Active" },
  { id: "2", category_reference_id: "building", status: "Active" }, { id: "3", category_reference_id: "vehicle", status: "Disposed" }];
assert.deepEqual(transportAssets(transportFixture, "").map(a => a.id), []);
assert.deepEqual(transportAssets(transportFixture, "vehicle").map(a => a.id), ["1"]);
console.log("RBAC role ceiling, izin tab/tindakan/kolom, batas pemberian modul, Dokumen Digital, sesi profil ditolak, serta enkripsi dan akses konseling lulus.");
