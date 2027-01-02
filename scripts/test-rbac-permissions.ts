import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { canOpenKitchen, canOpenFleet, canOpenCounseling, fleetAssetCategories, transportAssets } from "../src/lib/gaNavigation";
import { MENU_GROUPS } from "../src/components/Sidebar";
import { readFileSync } from "node:fs";
import { ALL_SYSTEM_MODULE_IDS, findUnauthorizedModuleGrants, findUnauthorizedRolePermissionGrants, getRolePermissionParentTabs, getRolePermissionRequiredChildren, getUserOverridableRolePermissionIds, isModuleAccessible, isModuleAssignableToRole, isRolePermissionAllowed, isRolePermissionAssignable, isValidModulePermissions, isValidRolePermissionOverrides, normalizeUserRolePermissionOverrides, libraryStudentScope, ROLE_MODULE_ASSIGNMENT_CEILINGS, ROLE_MODULES, ROLE_PERMISSION_POLICIES } from "../src/rbac";
import { ALL_MODULE_LIST } from "../src/services/systemSettingsService";
import { sanitizeTenantSettings } from "../src/server/systemSettingsStore";
import type { ModuleId } from "../src/types";
import { filterRoleFeaturePermissionGroups, RoleFeaturePermissionEditor } from "../src/components/RoleFeaturePermissionEditor";
import { parseWalletCardReference, walletCardReference } from "../src/lib/printableCard";
import { buildFinanceNavigationSections } from "../src/lib/financeNavigation";
import { tenantDateTimeInputValue, tenantLocalDateTimeToIso } from "../src/lib/tenantTimeZone";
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
import { counselingAttachmentFingerprint, counselingAttachmentType, decryptCounselingAttachment,
  readSupabaseBoardingCounselingAttachment,
  decryptBoardingCounselingNote, encryptCounselingAttachment, encryptBoardingCounselingNote } from "../src/server/supabaseBoardingCounseling";
import { COUNSELING_CONSENT_TEXT_VERSION, counselingConsentDisclosure } from "../src/lib/boardingCounselingConsent";

const academicBoardingMenu = MENU_GROUPS.find((group) => group.label === "Academic & Boarding");
assert.ok(academicBoardingMenu?.items.some((item) => item.id === "counseling"), "Counseling is a first-class navigation item under Academic & Boarding");
assert.equal(academicBoardingMenu?.items.findIndex((item) => item.id === "counseling"), academicBoardingMenu?.items.findIndex((item) => item.id === "boarding") + 1, "Counseling is a sibling immediately after Boarding in Academic & Boarding");
assert.ok(ALL_SYSTEM_MODULE_IDS.includes("counseling"), "Counseling has a first-class module identity");
assert.ok(ALL_MODULE_LIST.some((item) => item.id === "counseling"), "Counseling appears in module access settings");
const sanitizedCounselingSettings = sanitizeTenantSettings({ permissions: { Admin: { counseling: true, boarding: false, unknown_module: true } } });
assert.deepEqual(sanitizedCounselingSettings.permissions, { Admin: { counseling: true, boarding: false } }, "tenant settings preserve Counseling access without accepting unknown modules");
assert.equal(isModuleAccessible("Admin", "counseling", { boarding: false }), true, "a Boarding restriction does not remove Counseling access");
assert.equal(isModuleAccessible("Admin", "boarding", { counseling: false }), true, "a Counseling restriction does not remove Boarding access");
assert.equal(canOpenCounseling("Admin", { boarding: false }), true, "Admin can open the independent Counseling module without Boarding access");
assert.equal(canOpenCounseling("Admin", { counseling: false }), false, "an explicit Counseling module restriction closes Counseling");
assert.equal(canOpenCounseling("Ustadz", { counseling: true }), true, "the Ustadz module baseline can open Counseling");
assert.equal(canOpenCounseling("Santri", { counseling: true }), true, "the student module baseline can open Counseling");
assert.equal(canOpenCounseling("Walisantri", { counseling: true }), true, "the guardian module baseline can open Counseling");
assert.equal(isRolePermissionAllowed("Admin", "boarding.tab.counseling", { counseling: true, boarding: false, "boarding.tab.counseling": true }), true, "legacy granular Counseling permissions resolve against the Counseling module, not Boarding");
assert.equal(isRolePermissionAllowed("Santri", "boarding.tab.counseling", { counseling: true, "boarding.tab.counseling": true }), false, "student access to raw counseling remains separate from assessment surfaces");
const counselingLifecyclePermissions = ["boarding.tab.counseling-cases", "boarding.action.read-counseling-case-status", "boarding.action.manage-counseling-case-status",
  "boarding.tab.counseling-referrals", "boarding.action.submit-counseling-referral", "boarding.action.read-counseling-referrals",
  "boarding.action.manage-counseling-referrals", "boarding.action.assign-counseling-referrals", "boarding.field.counseling-case-status",
  "boarding.field.counseling-referral-identifiers", "boarding.field.counseling-referral-student-identifiers",
  "boarding.field.counseling-referral-external-provider"] as const;
const counselingLifecycleGrant = { boarding: true, ...Object.fromEntries(counselingLifecyclePermissions.map((permissionId) => [permissionId, true])) };
for (const permissionId of counselingLifecyclePermissions) {
  assert.equal(isRolePermissionAllowed("Admin", permissionId), false, `${permissionId} is explicit opt-in for Admin`);
  assert.equal(isRolePermissionAllowed("Admin", permissionId, counselingLifecycleGrant), true, `${permissionId} can be enabled for Admin`);
}
assert.equal(isRolePermissionAllowed("Santri", "boarding.tab.counseling-referrals", { "boarding.tab.counseling-referrals": true }), false, "student accounts cannot access staff referral management");
assert.equal(isRolePermissionAllowed("Ustadz", "boarding.action.assign-counseling-referrals", { "boarding.action.assign-counseling-referrals": true }), false, "only tenant administrators can assign referrals");
const counselingWorkloadPermissions = ["boarding.tab.counseling-workload", "boarding.action.read-counseling-workload", "boarding.field.counseling-workload"] as const;
const counselingWorkloadGrant = { boarding: true, ...Object.fromEntries(counselingWorkloadPermissions.map((permissionId) => [permissionId, true])) };
for (const permissionId of counselingWorkloadPermissions) {
  assert.equal(isRolePermissionAllowed("Admin", permissionId), false, `${permissionId} remains a per-account opt-in`);
  assert.equal(isRolePermissionAllowed("Admin", permissionId, counselingWorkloadGrant), true, `${permissionId} can be granted to an authorized Admin`);
  assert.equal(isRolePermissionAllowed("Ustadz", permissionId, { [permissionId]: true }), false, `${permissionId} cannot be granted to a counselor role`);
  assert.ok(getUserOverridableRolePermissionIds("Admin").includes(permissionId), `${permissionId} can be configured per Admin account`);
}
assert.ok(getRolePermissionRequiredChildren("boarding.tab.counseling-workload").includes("boarding.action.read-counseling-workload"), "the workload action remains nested under its report tab");
const counselingRecordPermissions = [
  "boarding.tab.counseling-student-record", "boarding.action.read-counseling-student-record",
  "boarding.field.counseling-profile-identifiers", "boarding.field.counseling-profile-academic",
  "boarding.field.counseling-profile-attendance", "boarding.field.counseling-profile-health-growth",
  "boarding.field.counseling-profile-health-dental", "boarding.field.counseling-profile-discipline",
  "boarding.field.counseling-profile-family", "boarding.field.counseling-profile-case-status",
  "boarding.tab.counseling-early-warning", "boarding.action.read-counseling-early-warning",
] as const;
const counselingRecordGrant = { boarding: true, ...Object.fromEntries(counselingRecordPermissions.map((permissionId) => [permissionId, true])) };
for (const permissionId of counselingRecordPermissions) {
  assert.equal(isRolePermissionAllowed("Admin", permissionId), false, `${permissionId} remains an explicit opt-in`);
  assert.equal(isRolePermissionAllowed("Admin", permissionId, counselingRecordGrant), true, `${permissionId} can be granted to an authorized Admin account`);
  assert.equal(isRolePermissionAllowed("Ustadz", permissionId, { [permissionId]: true }), false, `${permissionId} cannot be granted to a counselor role by a client override`);
  assert.ok(getUserOverridableRolePermissionIds("Admin").includes(permissionId), `${permissionId} is configurable per Admin account`);
}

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
assert.equal(isRolePermissionAllowed("Admin", "library.action.manage-fines"), true, "Admin can configure tenant library fines by default");
assert.equal(isRolePermissionAllowed("Ustadz", "library.action.manage-fines", { "library.action.manage-fines": true }), false, "library fine policy cannot be granted to Ustadz");
assert.equal(isRolePermissionAllowed("Admin", "library.field.fine-assessments", { "library.action.manage-fines": false }), false, "fine amounts remain hidden when fine administration is denied");
assert.equal(isRolePermissionAllowed("Admin", "library.action.issue-fine", { "finance.action.issue-bill": false }), false, "fine issuance requires the existing Finance bill permission");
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

const adminPermissionGroupMap = new Map<string, ReturnType<typeof getUserOverridableRolePermissionIds>>();
for (const permissionId of getUserOverridableRolePermissionIds("Admin")) {
  const [moduleId] = permissionId.split(".");
  const group = adminPermissionGroupMap.get(moduleId) || [];
  group.push(permissionId);
  adminPermissionGroupMap.set(moduleId, group);
}
const adminPermissionGroups = [...adminPermissionGroupMap.entries()];
const tahfidzSearch = filterRoleFeaturePermissionGroups(adminPermissionGroups, "Pencapaian Tahfidz");
assert.equal(tahfidzSearch.length, 1, "permission search narrows a feature to its module");
assert.ok(tahfidzSearch[0][1].some((permissionId) => permissionId === "tahfidz.tab.badges"), "search returns the matching Tahfidz tab");
const facilityActionSearch = filterRoleFeaturePermissionGroups(adminPermissionGroups, "Pelaporan fasilitas");
assert.ok(facilityActionSearch.some(([moduleId, permissions]) => moduleId === "boarding"
  && permissions.some((permissionId) => permissionId === "boarding.action.create-facility-ticket")
  && getRolePermissionParentTabs("boarding.action.create-facility-ticket").every((parentId) => permissions.includes(parentId))),
"search keeps the matching action with its parent tab for context");
assert.deepEqual(filterRoleFeaturePermissionGroups(adminPermissionGroups, "izin-yang-tidak-ada"), [], "permission search reports no unrelated results");
assert.equal(filterRoleFeaturePermissionGroups(adminPermissionGroups, "").reduce((total, [, permissions]) => total + permissions.length, 0),
  getUserOverridableRolePermissionIds("Admin").length, "empty search preserves every overridable permission");
const permissionEditorMarkup = renderToStaticMarkup(createElement(RoleFeaturePermissionEditor, {
  role: "Admin", modulePermissions: { finance: true }, overrides: {}, actorRole: "SuperAdmin", onChange: () => undefined,
}));
assert.match(permissionEditorMarkup, /Cari modul, tab, tindakan, atau data/, "the permission editor exposes its search field with an accessible label");

const lmsPermissionEditorMarkup = renderToStaticMarkup(createElement(RoleFeaturePermissionEditor, {
  role: "Ustadz", modulePermissions: { lms: true }, overrides: {}, actorRole: "Admin",
  actorPermissions: { lms: true }, onChange: () => undefined,
}));
assert.match(lmsPermissionEditorMarkup, /aria-label="Tab Pengumpulan tugas"/,
  "the LMS submission permission renders inside its named tab section");
assert.match(lmsPermissionEditorMarkup, /aria-label="Batasi tab Pengumpulan tugas"/,
  "an Admin can customize the LMS submission tab for an Ustadz account");
assert.match(lmsPermissionEditorMarkup, /aria-label="Batasi tindakan: Penilaian tugas"/,
  "an LMS tab exposes its nested grading action control");
assert.match(lmsPermissionEditorMarkup, /aria-label="Batasi data: Daftar pengumpulan tugas"/,
  "an LMS tab exposes its nested submission roster field control");

const inactiveLmsPermissionEditorMarkup = renderToStaticMarkup(createElement(RoleFeaturePermissionEditor, {
  role: "Ustadz", modulePermissions: { lms: false }, overrides: {}, actorRole: "Admin",
  actorPermissions: { lms: true }, onChange: () => undefined,
}));
assert.match(inactiveLmsPermissionEditorMarkup, /Modul utama nonaktif/,
  "a disabled LMS parent module explains why child permissions cannot be used");
const inactiveSubmissionTabControl = inactiveLmsPermissionEditorMarkup.match(
  /<input[^>]*aria-label="Izinkan tab Pengumpulan tugas"[^>]*>/,
)?.[0];
assert.ok(inactiveSubmissionTabControl, "the disabled LMS tab remains visible for review");
assert.match(inactiveSubmissionTabControl, /disabled=""/,
  "the LMS tab cannot be customized while the parent module is disabled");

assert.equal(isRolePermissionAllowed("Walisantri", "boarding.action.request-visit"), true);
assert.equal(isRolePermissionAllowed("Santri", "boarding.action.request-counseling-appointment", { boarding: true, "boarding.tab.counseling-appointments": true, "boarding.action.request-counseling-appointment": true }), true, "a Santri can request a counseling appointment within their linked record scope");
assert.equal(isRolePermissionAllowed("Walisantri", "boarding.action.request-counseling-appointment", { boarding: true, "boarding.tab.counseling-appointments": true, "boarding.action.request-counseling-appointment": true }), true, "a Wali can request an appointment within linked student scope");
assert.equal(isRolePermissionAllowed("Ustadz", "boarding.action.manage-counseling-appointments", { boarding: true, "boarding.tab.counseling-appointments": true, "boarding.action.manage-counseling-appointments": true, "boarding.field.counseling-appointment-identifiers": false }), false, "appointment management requires student identifier scope");
assert.equal(isRolePermissionAllowed("Santri", "boarding.action.manage-counseling-appointments", { "boarding.action.manage-counseling-appointments": true }), false, "student role cannot be elevated to manage counseling appointments");
assert.equal(isRolePermissionAllowed("Santri", "boarding.tab.visits", { boarding: true }), false);
assert.equal(isRolePermissionAllowed("Walisantri", "boarding.action.process-visit"), false);
assert.equal(isRolePermissionAllowed("Admin", "boarding.action.manage-visit-spaces"), true);
assert.equal(isRolePermissionAllowed("Ustadz", "boarding.action.manage-visit-spaces"), false);
assert.equal(isRolePermissionAllowed("Admin", "boarding.action.manage-visit-spaces", { "boarding.field.visit-contacts": false }), false);
assert.equal(isRolePermissionAllowed("Admin", "boarding.action.process-visit", { "boarding.field.visit-contacts": false }), false);
assert.equal(isRolePermissionAllowed("Walisantri", "boarding.action.request-visit", { "boarding.tab.visits": false }), false);
assert.equal(isRolePermissionAllowed("Admin", "boarding.tab.gate-events"), true, "Admin can review tenant gate scan logs");
assert.equal(isRolePermissionAllowed("Ustadz", "boarding.tab.gate-events", { "boarding.tab.gate-events": true }), false, "gate scan logs are not assignable to Ustadz");
assert.equal(isRolePermissionAllowed("Admin", "boarding.action.import-gate-events"), true, "Admin can import gate logs by default");
assert.equal(isRolePermissionAllowed("Admin", "boarding.action.import-gate-events", { "boarding.field.student-identifiers": false }), false,
  "gate log import requires student identifier access");
assert.equal(isRolePermissionAllowed("Admin", "boarding.action.manage-gate-devices", { "boarding.tab.gate-events": false }), false,
  "device management requires the gate log tab");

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
for (const moduleId of ["hris", "cooperative", "laundry", "donation", "finance", "communication"] as const) {
  assert.equal(isModuleAssignableToRole("Pegawai", moduleId), true, `${moduleId} is in the operational staff ceiling`);
  assert.equal(isModuleAccessible("Pegawai", moduleId), false, `${moduleId} stays off until explicitly assigned`);
  assert.equal(isModuleAccessible("Pegawai", moduleId, { [moduleId]: true }), true, `${moduleId} can be granted per account`);
}
for (const moduleId of ["settings", "users", "master-data", "tahfidz"] as const) {
  assert.equal(isModuleAssignableToRole("Pegawai", moduleId), false, `${moduleId} is outside the operational staff ceiling`);
  assert.equal(isModuleAccessible("Pegawai", moduleId, { [moduleId]: true }), false, `${moduleId} cannot be elevated with a stale or crafted grant`);
}
assert.equal(isRolePermissionAssignable("Pegawai", "hris.tab.attendance"), true);
assert.equal(isRolePermissionAssignable("Pegawai", "communication.tab.helpdesk"), true, "Admin can grant Helpdesk to an explicitly selected operational staff account");
assert.equal(isRolePermissionAssignable("Pegawai", "communication.field.assigned-tickets"), true, "assigned-ticket scope can be granted per staff account");
assert.equal(isRolePermissionAssignable("Pegawai", "communication.action.transition-ticket"), true, "a permitted responder can transition only assigned tickets");
assert.equal(isRolePermissionAssignable("Pegawai", "communication.action.assign-ticket"), false, "operational staff cannot assign tickets to other accounts");
assert.equal(isRolePermissionAllowed("Pegawai", "communication.field.assigned-tickets", { communication: true, "communication.tab.helpdesk": true, "communication.field.assigned-tickets": true }), true);
assert.equal(isRolePermissionAllowed("Pegawai", "communication.field.assigned-tickets", { communication: true, "communication.tab.helpdesk": true }), false, "assigned ticket details remain denied until explicitly enabled");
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
    const moduleId = permissionId.startsWith("boarding.") && permissionId.includes("counseling")
      ? "counseling"
      : permissionId.split(".")[0] as ModuleId;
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
}, "restricted Master Data projections fail closed for unknown/free-text details while preserving known student fields");
const partialNestedProjection = projectMasterDataStudentFields({ role: "Admin", modulePermissions: {
  "master-data.field.student-identifiers": true,
  "master-data.field.student-contact": true,
  "master-data.field.student-personal-details": false,
  "master-data.field.student-health": true,
} }, {
  id: "student-3", name: "Santri Parsial", grade: "VIII", gradeLevelReferenceId: "grade-viii",
  identity: { nis: "2026110001", email: "santri@example.invalid", personalDetails: { dateOfBirth: "2012-03-03" } },
  contact: { phone: "081200000005", emergencyContacts: [{ name: "Wali", phone: "081200000006", customNotes: "081200000008" }], unclassifiedNote: "081200000009", medicalProfile: { diagnosis: "Alergi" } },
  health: { diagnosis: "Asma", unclassifiedNotes: "Catatan medis" },
  familyIncome: "Rahasia", medicalNotes: "Alergi", customNotes: "nomor kontak 081200000007",
});
assert.deepEqual(partialNestedProjection, {
  id: "student-3", name: "Santri Parsial", grade: "VIII", gradeLevelReferenceId: "grade-viii",
  identity: { nis: "2026110001", email: "santri@example.invalid" },
  contact: {
    phone: "081200000005", emergencyContacts: [{ name: "Wali", phone: "081200000006" }],
    medicalProfile: { diagnosis: "Alergi" },
  },
  health: { diagnosis: "Asma" },
  medicalNotes: "Alergi",
}, "explicitly grouped fields remain available while unclassified nested text is omitted when any field group is denied");
const nestedStudentProjectionAllowed = projectMasterDataStudentFields({ role: "Admin" }, {
  details: { contact: { guardianPhone: "081200000004" }, health: { diagnosis: "Alergi" }, customNotes: "Alamat khusus" },
});
assert.equal((nestedStudentProjectionAllowed.details as any).contact.guardianPhone, "081200000004");
assert.equal((nestedStudentProjectionAllowed.details as any).health.diagnosis, "Alergi");
assert.equal((nestedStudentProjectionAllowed.details as any).customNotes, "Alamat khusus", "full access preserves unclassified data for users with every student field group");
const masterDataServerSource = readFileSync(new URL("../server.ts", import.meta.url), "utf8");
const masterDataRoutePermissionChecks: Array<[string, string, string[]]> = [
  ["get", "/api/master-data/audit", ["master-data.tab.audit"]],
  ["get", "/api/master-data/structures", ["requireAnyActorRolePermission", "projectMasterDataStructureRecords"]],
  ["get", "/api/master-data/students", ["requireMasterDataStudentTab", "projectMasterDataStudentFields"]],
  ["get", "/api/master-data/students/export", ["master-data.action.export-students", "master-data.field.student-identifiers", "master-data.field.student-contact", "projectMasterDataStudentFields"]],
  ["post", "/api/master-data/students/import/preview", ["master-data.action.import-students"]],
  ["post", "/api/master-data/students/import/apply", ["master-data.action.import-students"]],
  ["get", "/api/master-data/students/:studentId", ["requireMasterDataStudentTab", "projectMasterDataStudentFields"]],
  ["put", "/api/master-data/students/:studentId", ["master-data.action.manage-students"]],
  ["post", "/api/master-data/students", ["master-data.action.manage-students"]],
  ["delete", "/api/master-data/students/:studentId", ["master-data.action.manage-students"]],
  ["get", "/api/master-data/students/:studentId/room-history", ["requireMasterDataStudentTab"]],
  ["get", "/api/master-data/naming-series", ["master-data.tab.naming"]],
  ["put", "/api/master-data/naming-series/:seriesKey", ["master-data.action.manage-naming-series"]],
  ["post", "/api/master-data/structures/import/preview", ["master-data.action.import-structures", "requireMasterDataStructurePermission"]],
  ["post", "/api/master-data/structures/import/apply", ["master-data.action.import-structures", "requireMasterDataStructurePermission"]],
  ["put", "/api/master-data/structures/:category/:recordId", ["master-data.action.manage-structures", "requireMasterDataStructurePermission"]],
  ["post", "/api/master-data/structures/:category", ["master-data.action.manage-structures", "requireMasterDataStructurePermission"]],
  ["delete", "/api/master-data/structures/:category/:recordId", ["master-data.action.manage-structures", "requireMasterDataStructurePermission"]],
];
for (const [method, path, required] of masterDataRoutePermissionChecks) {
  const routeStart = masterDataServerSource.indexOf(`app.${method}("${path}"`);
  assert.notEqual(routeStart, -1, `Master Data route exists: ${method.toUpperCase()} ${path}`);
  const nextRoute = masterDataServerSource.indexOf("\n  app.", routeStart + 1);
  const routeBody = masterDataServerSource.slice(routeStart, nextRoute < 0 ? undefined : nextRoute);
  for (const permissionId of required) {
    assert.ok(routeBody.includes(permissionId), `${method.toUpperCase()} ${path} enforces ${permissionId}`);
  }
}
const masterDataPermissionHelpers = masterDataServerSource.slice(
  masterDataServerSource.indexOf("const requireMasterDataStructurePermission"),
  masterDataServerSource.indexOf("const requireHrisPermission"),
);
assert.ok(masterDataPermissionHelpers.includes("requireActorRolePermission(actor, actionPermission)"), "structure writes require the category-aware action permission");
assert.ok(masterDataPermissionHelpers.includes("getMasterDataStructureTabPermission(categoryValue)"), "structure writes check the selected category tab");
assert.ok(masterDataPermissionHelpers.includes("master-data.tab.students"), "student API calls require the student tab permission");
assert.equal(isRolePermissionAllowed("Ustadz", "hris.tab.employees"), false, "HRIS employee administration is not added to the Ustadz role ceiling");
assert.equal(isValidRolePermissionOverrides({ "hris.tab.employees": false }, "Admin"), true);
assert.equal(isValidRolePermissionOverrides({ "hris.tab.employees": true }, "Ustadz"), false);
assert.equal(getHrisVisibleTabIds("Admin", { "hris.tab.attendance": false }).includes("attendance"), false, "an account-level tab denial removes the HRIS tab");
assert.equal(getHrisVisibleTabIds("Admin", { "hris.field.attendance-records": false }).includes("tracking"), false, "a tab requiring denied data is hidden");
assert.equal(getHrisVisibleTabIds("Admin", {}, false).includes("shifts"), false, "disabled shift scheduling does not expose its tab");
const hrisProjection = projectHrisSnapshotForPermissions({
  employees: [{ id: "e1", email: "pegawai@example.invalid", phone: "081234567890", salary: 25000000, privateNotes: "Rahasia" }],
  attendance: [{ id: "a1", deviceLocation: "Lokasi privat" }],
  leaveRequests: [{ id: "l1", reason: "Alasan privat", reviewNote: "Catatan privat", attachmentToken: "rahasia" }],
  organizationUnits: [{ id: "u1", financeCode: "rahasia" }],
  jobTitleOptions: [{ id: "j1", payBand: "rahasia" }],
  privatePayrollSnapshot: { total: 9000000 },
}, "Admin", {
  "hris.field.employee-contact": false,
  "hris.field.attendance-records": false,
  "hris.field.leave-reasons": false,
});
assert.deepEqual(hrisProjection.employees[0], { id: "e1", email: "", phone: "" }, "server projection strips contact and unknown employee fields");
assert.deepEqual(hrisProjection.attendance, [], "denied attendance data is removed before the response");
assert.deepEqual(hrisProjection.leaveRequests[0], { id: "l1", reason: "", reviewNote: "" }, "leave reasons and review notes follow their own field permission");
assert.deepEqual(hrisProjection.organizationUnits[0], { id: "u1" }, "unknown organization-unit fields are not copied to the response");
assert.deepEqual(hrisProjection.jobTitleOptions[0], { id: "j1" }, "unknown job-title fields are not copied to the response");
assert.equal(Object.prototype.hasOwnProperty.call(hrisProjection, "privatePayrollSnapshot"), false, "unknown top-level snapshot fields are not copied to the response");
const pegawaiSelfServicePermissions = {
  hris: true,
  "hris.tab.employees": true,
  "hris.tab.attendance": true,
  "hris.action.record-attendance": true,
  "hris.field.employee-directory": true,
  "hris.field.attendance-records": true,
};
const pegawaiSelfServiceProjection = projectHrisSnapshotForPermissions({
  employees: [
    { id: "employee-own", fullName: "Pegawai sendiri", linkedUserId: "account-own", organizationUnitId: "unit-own", email: "private@example.invalid" },
    { id: "employee-other", fullName: "Pegawai lain", linkedUserId: "account-other", organizationUnitId: "unit-other" },
    { id: "employee-unlinked", fullName: "Belum tertaut", linkedUserId: null, organizationUnitId: "unit-other" },
  ],
  attendance: [
    { id: "attendance-own", employeeId: "employee-own", workDate: "2026-12-11" },
    { id: "attendance-other", employeeId: "employee-other", workDate: "2026-12-11" },
  ],
  leaveRequests: [{ id: "leave-other", employeeId: "employee-other", reason: "rahasia" }],
  organizationUnits: [{ id: "unit-own", name: "Unit sendiri" }, { id: "unit-other", name: "Unit lain" }],
  jobTitleOptions: [{ id: "job-title", name: "Katalog tenant" }],
}, "Pegawai", pegawaiSelfServicePermissions, true, "account-own");
assert.deepEqual(pegawaiSelfServiceProjection.employees.map((employee) => employee.id), ["employee-own"], "Pegawai receives only the employee record linked to their account");
assert.equal(Object.hasOwn(pegawaiSelfServiceProjection.employees[0], "linkedUserId"), false, "Pegawai cannot inspect account-link identifiers");
assert.deepEqual(pegawaiSelfServiceProjection.attendance.map((record) => record.id), ["attendance-own"], "Pegawai sees only attendance for their linked employee record");
assert.deepEqual(pegawaiSelfServiceProjection.leaveRequests, [], "Pegawai cannot receive other employees' leave records");
assert.deepEqual(pegawaiSelfServiceProjection.organizationUnits.map((unit) => unit.id), ["unit-own"], "Pegawai sees only their linked organization unit");
assert.deepEqual(projectHrisSnapshotForPermissions({
  employees: [{ id: "employee-own", linkedUserId: "account-own" }], attendance: [], leaveRequests: [],
  organizationUnits: [], jobTitleOptions: [],
}, "Pegawai", pegawaiSelfServicePermissions).employees, [], "a missing actor link fails closed to no employee data");
assert.equal(projectHrisSnapshotForPermissions({
  employees: [{ id: "e1" }], attendance: [{ id: "a1" }], leaveRequests: [{ id: "l1" }],
  organizationUnits: [], jobTitleOptions: [],
}, "Admin", { "hris.field.employee-directory": false }).employees.length, 0, "denied employee directory is not returned by the API projection");
const restrictedAccountLinkSnapshot = projectHrisSnapshotForPermissions({
  employees: [{ id: "e1", linkedUserId: "linked-account" }], attendance: [], leaveRequests: [],
  organizationUnits: [], jobTitleOptions: [],
}, "Admin", { "hris.field.employee-account-link": false });
assert.equal(Object.hasOwn(restrictedAccountLinkSnapshot.employees[0], "linkedUserId"), false,
  "a denied account-link field is removed from the HRIS snapshot response");
const hrisAllowedProjection = projectHrisSnapshotForPermissions({
  employees: [{
    id: "e2", employeeNumber: "EMP-02", fullName: "Pegawai Uji", jobTitle: "Guru",
    jobTitleReferenceId: "title-1", department: "Pendidikan", organizationUnitId: "unit-1",
    email: "uji@example.invalid", phone: "081234567890", hireDate: "2026-01-01",
    employmentStatus: "active", createdAt: "2026-01-01T00:00:00Z", updatedAt: "2026-01-01T00:00:00Z",
    nationalId: "jangan-kirim",
  }],
  attendance: [{
    id: "a2", employeeId: "e2", workDate: "2026-12-09", status: "present",
    checkInAt: "2026-12-09T07:00:00Z", checkOutAt: null, recordedByUserId: "actor-1",
    gpsCoordinates: "jangan-kirim",
  }],
  leaveRequests: [{
    id: "l2", employeeId: "e2", leaveType: "annual", startsOn: "2026-12-10", endsOn: "2026-12-11",
    reason: "Cuti UAT", status: "pending", requestedByUserId: "actor-1", reviewedByUserId: null,
    reviewNote: "", reviewedAt: null, createdAt: "2026-12-09T00:00:00Z", privateAttachmentKey: "jangan-kirim",
  }],
  organizationUnits: [{ id: "u2", code: "PEND", name: "Pendidikan", unitType: "department", privateBudget: 1000000 }],
  jobTitleOptions: [{ id: "j2", code: "GURU", name: "Guru", description: "Pengajar", salaryBand: "rahasia" }],
  privatePayrollSnapshot: { total: 9000000 },
}, "Admin");
assert.deepEqual(hrisAllowedProjection.employees[0], {
  id: "e2", employeeNumber: "EMP-02", fullName: "Pegawai Uji", jobTitle: "Guru",
  jobTitleReferenceId: "title-1", department: "Pendidikan", organizationUnitId: "unit-1",
  email: "uji@example.invalid", phone: "081234567890", hireDate: "2026-01-01",
  employmentStatus: "active", createdAt: "2026-01-01T00:00:00Z", updatedAt: "2026-01-01T00:00:00Z",
}, "allowed employee response keeps documented fields and omits unclassified identifiers");
assert.deepEqual(hrisAllowedProjection.attendance[0], {
  id: "a2", employeeId: "e2", workDate: "2026-12-09", status: "present",
  checkInAt: "2026-12-09T07:00:00Z", checkOutAt: null, recordedByUserId: "actor-1",
}, "allowed attendance response still excludes fields outside the contract");
assert.deepEqual(hrisAllowedProjection.leaveRequests[0], {
  id: "l2", employeeId: "e2", leaveType: "annual", startsOn: "2026-12-10", endsOn: "2026-12-11",
  reason: "Cuti UAT", status: "pending", requestedByUserId: "actor-1", reviewedByUserId: null,
  reviewNote: "", reviewedAt: null, createdAt: "2026-12-09T00:00:00Z",
}, "allowed leave response excludes attachment metadata outside the contract");
assert.deepEqual(hrisAllowedProjection.organizationUnits[0], { id: "u2", code: "PEND", name: "Pendidikan", unitType: "department" });
assert.deepEqual(hrisAllowedProjection.jobTitleOptions[0], { id: "j2", code: "GURU", name: "Guru", description: "Pengajar" });
assert.equal(Object.prototype.hasOwnProperty.call(hrisAllowedProjection, "privatePayrollSnapshot"), false, "payroll remains excluded until its own schema, permissions, and workflow exist");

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
assert.equal(isRolePermissionAllowed("Ustadz", "tahfidz.tab.badges", { tahfidz: true }), true, "Pencapaian Tahfidz stays visible to an Ustadz with the module enabled and no tab override");
assert.equal(isRolePermissionAllowed("Ustadz", "tahfidz.tab.badges", { tahfidz: true, "tahfidz.tab.badges": false }), false, "an explicit per-account denial hides Pencapaian Tahfidz for the Ustadz account");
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
assert.equal(isValidRolePermissionOverrides({ "academic.tab.journal": false, "academic.action.write-journal": true }, "Ustadz"), false, "stored account overrides cannot enable an action while its only parent tab is denied");
assert.equal(isValidRolePermissionOverrides({ "academic.tab.journal": true, "academic.action.write-journal": true }, "Ustadz"), true, "stored account overrides allow an action when its parent tab is enabled");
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
assert.equal(isRolePermissionAllowed("Ustadz", "academic.tab.attendance"), true);
assert.equal(isRolePermissionAllowed("Ustadz", "academic.tab.attendance", { "academic.tab.journal": true }), false,
  "existing customized accounts must opt in to the attendance tab");
assert.equal(isRolePermissionAllowed("Ustadz", "academic.action.record-attendance", {
  "academic.tab.attendance": true, "academic.field.attendance-roster": false,
}), false, "recording requires roster access");
assert.equal(isRolePermissionAllowed("Ustadz", "academic.action.lock-attendance", { "academic.tab.attendance": true }), false);
assert.equal(isRolePermissionAllowed("Admin", "academic.action.lock-attendance", { "academic.tab.attendance": true }), true);
assert.equal(isRolePermissionAllowed("Ustadz", "academic.action.export-attendance", { "academic.tab.attendance": true }), false);
assert.equal(isRolePermissionAllowed("Ustadz", "academic.action.export-attendance", {
  "academic.tab.attendance": true, "academic.action.export-attendance": true,
}), true);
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
  classes: [{ id: "class-1", name: "VII-A" }],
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
assert.deepEqual(teacherLmsRoster.classes, [], "teachers cannot configure class enrollment rules");
assert.deepEqual(projectLmsSnapshotForPermissions(lmsSnapshot, "Admin").classes, lmsSnapshot.classes);
assert.deepEqual(projectLmsSnapshotForPermissions(lmsSnapshot, "Admin", { "lms.field.student-roster": false }).classes, []);
assert.deepEqual(projectLmsSnapshotForPermissions(lmsSnapshot, "Admin", { "lms.action.manage-enrollments": false }).classes, []);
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
  courses: [], categories: [], gradeLevels: [], classes: [], instructors: [], students: [], enrollments: [], assignments: [], submissions: [], progress: [], notes: [], comments: [],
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
assert.equal(isRolePermissionAllowed("Admin", "boarding.tab.facility-audits"), true);
assert.equal(isRolePermissionAllowed("Admin", "boarding.tab.facility-tickets"), true);
assert.equal(isRolePermissionAllowed("Ustadz", "boarding.tab.facility-audits"), true);
assert.equal(isRolePermissionAllowed("Santri", "boarding.tab.facility-audits"), false);
assert.equal(isRolePermissionAllowed("Santri", "boarding.tab.facility-tickets"), true);
assert.equal(isRolePermissionAllowed("Walisantri", "boarding.tab.facility-tickets"), true);
assert.equal(isRolePermissionAllowed("Admin", "boarding.field.facility-audits", { "boarding.tab.facility-audits": false }), false, "audit data follows its independent tab permission");
assert.equal(isRolePermissionAllowed("Admin", "boarding.action.record-audit", { "boarding.field.facility-audits": false }), false, "audit writes require audit data access");
assert.equal(isRolePermissionAllowed("Admin", "boarding.action.record-audit", { "boarding.tab.facility-audits": false }), false, "audit writes require the audit tab");
assert.equal(isRolePermissionAllowed("Admin", "boarding.action.create-facility-ticket", { "boarding.tab.facility-tickets": false }), false, "ticket writes require the ticket tab");
assert.equal(getUserOverridableRolePermissionIds("Admin").includes("boarding.tab.facility-audits"), true);
assert.equal(getUserOverridableRolePermissionIds("Santri").includes("boarding.tab.facility-tickets"), true);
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
assert.equal(isRolePermissionAllowed("Admin", "finance.action.issue-bill", { "finance.field.student-billing": false }), false, "bill issuance is unavailable when student billing data is hidden");
assert.equal(isRolePermissionAllowed("Walisantri", "finance.action.submit-payment", { "finance.field.payment-proof": false }), false, "proof upload is unavailable when proof metadata is hidden");
assert.equal(isRolePermissionAllowed("Admin", "finance.action.review-payment", { "finance.field.payment-proof": false }), false, "payment review cannot be used when proof access is denied");
assert.equal(isRolePermissionAllowed("Admin", "finance.action.review-payment", { "finance.field.student-billing": false }), false, "payment review cannot be used when billing data is denied");
assert.equal(isRolePermissionAllowed("Admin", "finance.action.submit-expense", { "finance.field.expense-requests": false }), false, "expense submission is unavailable when expense data is hidden");
assert.equal(isRolePermissionAllowed("Ustadz", "finance.action.submit-expense", { "finance.field.expense-requests": false }), false, "teacher expense submission is unavailable when own request data is hidden");
assert.equal(isRolePermissionAllowed("Admin", "finance.action.approve-expense", { "finance.field.expense-requests": false }), false, "expense approval is unavailable when expense records are hidden");
assert.equal(isRolePermissionAllowed("Admin", "finance.action.approve-expense", { "finance.field.expense-approval": false }), false, "expense approval is unavailable when approval details are hidden");
assert.equal(isRolePermissionAllowed("Admin", "finance.action.manage-lock", { "finance.field.ledger": false }), false, "finance lock is unavailable when ledger access is denied");
assert.equal(isRolePermissionAllowed("Admin", "finance.action.export-ledger", { "finance.field.ledger": false }), false, "ledger export is unavailable when ledger data is hidden");
assert.equal(isRolePermissionAllowed("Ustadz", "finance.action.issue-bill", { "finance.action.issue-bill": true }), false);
assert.equal(isRolePermissionAllowed("Walisantri", "finance.field.payment-proof", { "finance.field.payment-proof": false }), false);
assert.equal(isValidRolePermissionOverrides({ "finance.action.review-payment": true, "finance.field.payment-proof": false }, "Admin"), false, "an account cannot retain review-payment while denying proof access");
assert.equal(isValidRolePermissionOverrides({ "finance.action.approve-expense": true, "finance.field.expense-requests": false }, "Admin"), false, "an account cannot approve expenses while denying expense records");
assert.equal(isRolePermissionAllowed("Ustadz", "library.tab.digital", { "library.tab.digital": false }), false);
assert.equal(isRolePermissionAllowed("Ustadz", "library.action.manage-catalog", { "library.action.manage-catalog": false }), false);
assert.equal(isRolePermissionAllowed("Santri", "library.action.manage-catalog", { "library.action.manage-catalog": true }), false);
assert.equal(isRolePermissionAllowed("Admin", "cbt.field.answer-key", { "cbt.field.answer-key": false }), false);
assert.equal(isRolePermissionAllowed("Admin", "cbt.field.question-explanation", { "cbt.field.question-explanation": false }), false);
assert.equal(isRolePermissionAllowed("Santri", "cbt.action.start-exam", { "cbt.action.start-exam": false }), false);
assert.equal(isValidRolePermissionOverrides({ "finance.tab.bills": false }, "Admin"), true);
assert.equal(isValidRolePermissionOverrides({ "cbt.action.submit-exam": true }, "Santri"), true);
assert.equal(isRolePermissionAllowed("Admin", "ppdb.action.export-candidates"), true, "PPDB exports are enabled for Admin by the role baseline");
assert.equal(isRolePermissionAllowed("Admin", "ppdb.action.export-candidates", { "ppdb.action.export-candidates": false }), false, "PPDB export can be denied per account");
assert.equal(isRolePermissionAllowed("Admin", "ppdb.action.export-candidates", { "ppdb.field.candidate-directory": false }), false, "PPDB export requires candidate identity access");
assert.equal(isRolePermissionAllowed("Santri", "ppdb.action.export-candidates", { ppdb: true, "ppdb.tab.candidates": true, "ppdb.field.candidate-directory": true, "ppdb.action.export-candidates": true }), false, "PPDB export cannot be granted beyond the role ceiling");

const apiSource = readFileSync("server.ts", "utf8");
const assertRoutePermissions = (routeDeclaration: string, permissions: string[]) => {
  const start = apiSource.indexOf(routeDeclaration);
  assert.ok(start >= 0, `Expected route ${routeDeclaration} to exist.`);
  const nextRoute = apiSource.indexOf("\n  app.", start + routeDeclaration.length);
  const block = apiSource.slice(start, nextRoute < 0 ? undefined : nextRoute);
  for (const permission of permissions) {
    const token = [
      "loadGeneralAffairsActor", "loadAccountingActor", "getGeneralAffairsReadAccess", "projectGeneralAffairsSnapshot",
      "hasAcademicWorkspaceAccess", "projectAcademicSnapshotForPermissions", "canReadAcademicStudentRoster",
      "hasLmsWorkspaceAccess", "projectLmsSnapshotForPermissions", "listSupabaseBoardingSnapshot",
      "listSupabaseBoardingGateDevices", "createSupabaseBoardingGateDevice", "setSupabaseBoardingGateDeviceStatus",
      "listSupabaseBoardingGateEvents", "importSupabaseBoardingGateEvents",
      "getSupabaseBoardingAttendance", "listSupabaseBoardingDiscipline", "listSupabaseBoardingPermits",
      "requirePpdbCandidatePatchPermissions", "projectPpdbCandidatePage", "loadPpdbOnboardingActor",
      "getAlumniVisibleTabIds", "projectAlumniSnapshotForPermissions",
      "projectAlumniTracerSnapshotForPermissions", "projectAlumniCommunityEventsForPermissions",
      "projectUserManagementProfile",
      "getDonationReadAccess", "projectDonationSnapshot",
      "requireCrmPermission(actor, `crm.tab.${view}`",
      "filterCrmContactsQuery", "projectCrmContactsPage", "projectCrmInteractionsPage",
      "requireMarketplacePermission(actor, `marketplace.tab.${view}`",
      "getMarketplaceReadAccess", "projectMarketplaceSnapshot",
      "marketplace.tab.${view}",
      "requireReferenceDomainRuntimeEnabled(domain)", "loadReferenceCatalogAdmin",
      "loadDashboardActor", "getDashboardReadAccess", "projectDashboardSnapshot",
      "listSupabaseBoardingCounseling", "createSupabaseBoardingCounseling",
      "listSupabaseBoardingCounselingAccessReviews", "recordSupabaseBoardingCounselingAccessReview",
      "listSupabaseBoardingCounselingAccessEvents",
      "listSupabaseBoardingCounselingCorrections", "appendSupabaseBoardingCounselingCorrection",
      "listSupabaseBoardingCounselingStudents", "listSupabaseBoardingCounselorCandidates",
      "listSupabaseBoardingCounselingGuardians", "createSupabaseBoardingCounselingConsentRequest",
      "listSupabaseBoardingCounselingConsentRequests", "respondSupabaseBoardingCounselingConsentRequest",
      "listSupabaseBoardingCounselingGuardianCandidates", "createSupabaseBoardingCounselingConsentRequest",
      "listSupabaseBoardingCounselingConsentRequests", "respondSupabaseBoardingCounselingConsentRequest",
      "setSupabaseBoardingCaseCounselors",
      "setSupabaseBoardingCounselingCaseOutputPolicy", "auditSupabaseBoardingCounselingOutputRequest",
      "setSupabaseBoardingCounselingAttachmentsEnabled", "listSupabaseBoardingCounselingAttachments",
      "uploadSupabaseBoardingCounselingAttachment", "readSupabaseBoardingCounselingAttachment",
      "loadFinanceBudgetActor", "getFinanceBudgetReadAccess", "projectFinanceBudgetSnapshot",
      "projectFinanceBudgetFinanceSnapshot",
      "loadEnterpriseUnitsActor", "getEnterpriseReadAccess", "projectEnterpriseUnitsSnapshot",
      "loadEnterpriseUnitsMasterDataActor", "projectEnterpriseUnmappedMasterData",
      "loadEnterpriseUnitsFinanceActor", "projectEnterpriseUnmappedFinance", "projectEnterpriseFinanceSnapshot",
      "assignSupabaseMasterDataUnit", "assignSupabaseLegacyFinanceExpenseUnit",
      "listSupabaseLibraryFineManagement", "saveSupabaseLibraryFinePolicy",
      "issueSupabaseLibraryFine", "waiveSupabaseLibraryFine",
      "listSupabaseCounselingPrograms", "listSupabaseCounselingServiceStudents",
      "listSupabaseCounselingServiceFacilitators", "createSupabaseCounselingProgram",
      "setSupabaseCounselingProgramStatus", "createSupabaseCounselingServiceSession",
      "recordSupabaseCounselingServiceAttendance",
      "listSupabaseCounselingCaseStatuses", "setSupabaseCounselingCaseStatus",
      "listSupabaseCounselingReferralStudents", "listSupabaseCounselingReferralCounselors",
      "listSupabaseCounselingReferrals", "createSupabaseCounselingReferral", "transitionSupabaseCounselingReferral",
      "listSupabaseCounselingStudentDirectory", "getSupabaseCounselingStudentRecord", "getSupabaseCounselingEarlyWarningReport",
      "getOpenWaStatus", "communicationEmailConfig", "billEmailConfig", "gatewayAvailability", "loadSettingsActor",
      "generalAffairsRuntimeEnabled",
    ].includes(permission)
      ? permission
      : `"${permission}"`;
    assert.ok(block.includes(token), `${routeDeclaration} must enforce ${permission}.`);
  }
};
assertRoutePermissions('app.get("/api/system/integration-status"', ["loadSettingsActor", "getOpenWaStatus", "communicationEmailConfig", "billEmailConfig", "gatewayAvailability"]);
assertRoutePermissions('app.get("/api/ga/assets-snapshot"', ["loadGeneralAffairsActor", "getGeneralAffairsReadAccess", "projectGeneralAffairsSnapshot"]);
assertRoutePermissions('app.get("/api/ga/maintenance"', ["loadGeneralAffairsActor", "ga.tab.fleet", "ga.tab.facilities"]);
assertRoutePermissions('app.post("/api/ga/maintenance"', ["loadGeneralAffairsActor", "ga.action.record-fleet-maintenance", "ga.action.record-asset-maintenance"]);
assertRoutePermissions('app.get("/api/ga/fleet/trips"', ["loadGeneralAffairsActor", "ga.tab.fleet"]);
assertRoutePermissions('app.get("/api/ga/fleet/drivers"', ["loadGeneralAffairsActor", "ga.tab.fleet", "ga.action.record-fleet-trip"]);
assertRoutePermissions('app.post("/api/ga/fleet/trips"', ["loadGeneralAffairsActor", "ga.tab.fleet", "ga.action.record-fleet-trip"]);
assertRoutePermissions('app.post("/api/ga/fleet"', ["loadGeneralAffairsActor", "ga.tab.fleet", "ga.action.manage-fleet", "ga.action.inspect-fleet"]);
assertRoutePermissions('app.post("/api/ga/assets"', [
  "loadGeneralAffairsActor", "ga.action.record-opname", "ga.action.dispose-assets", "ga.action.manage-assets",
  "ga.field.asset-values", "ga.field.asset-custodian",
]);
assertRoutePermissions('app.post("/api/ga/inventory"', [
  "loadGeneralAffairsActor", "ga.action.archive-inventory", "ga.action.manage-inventory", "ga.field.inventory-costs",
]);
assertRoutePermissions('app.post("/api/ga/stock-adjustments"', ["loadGeneralAffairsActor", "ga.action.adjust-stock"]);
assertRoutePermissions('app.get("/api/ga/procurement"', ["loadGeneralAffairsActor", "ga.tab.procurement", "ga.field.procurement-prices"]);
assertRoutePermissions('app.post("/api/ga/procurement"', ["loadGeneralAffairsActor", "ga.tab.procurement",
  "ga.action.request-procurement", "ga.action.review-procurement", "ga.action.issue-procurement",
  "ga.action.receive-procurement", "ga.action.adjust-stock", "ga.field.procurement-prices"]);
assertRoutePermissions('app.post("/api/ga/procurement/suppliers"', ["loadGeneralAffairsActor", "loadAccountingActor",
  "ga.action.review-procurement", "erp.action.manage-accounting", "erp.field.accounting-amounts"]);
assertRoutePermissions('app.get("/api/erp/accounting/payables/procurement-orders"', ["erp.field.accounting-amounts", "generalAffairsRuntimeEnabled", "ga.tab.procurement", "ga.field.procurement-prices"]);
assertRoutePermissions('app.post("/api/erp/accounting/payable-mutations"', ["erp.action.create-journal", "erp.field.accounting-amounts", "generalAffairsRuntimeEnabled", "ga.tab.procurement", "ga.field.procurement-prices"]);
assert.equal(isRolePermissionAllowed("Admin", "ga.action.review-procurement", { "ga.tab.procurement": false }), false);
assertRoutePermissions('app.get("/api/ga/kitchen"', ["loadGeneralAffairsActor", "ga.tab.kitchen"]);
assertRoutePermissions('app.post("/api/ga/kitchen"', ["loadGeneralAffairsActor", "ga.tab.kitchen",
  "ga.action.manage-kitchen", "ga.action.plan-kitchen", "ga.action.produce-kitchen"]);
assert.equal(isRolePermissionAllowed("Admin", "ga.action.produce-kitchen", { "ga.tab.kitchen": false }), false);
assert.equal(isRolePermissionAllowed("Santri", "ga.action.receive-procurement", { "ga.action.receive-procurement": true }), false);
const generalAffairsGuardStart = apiSource.indexOf("const requireGeneralAffairsPermission");
const generalAffairsGuardEnd = apiSource.indexOf("\n  app.", generalAffairsGuardStart);
assert.ok(generalAffairsGuardStart >= 0 && apiSource.slice(generalAffairsGuardStart, generalAffairsGuardEnd).includes(
  "isRolePermissionAllowed(actor.role as UserRole, permissionId, actor.modulePermissions)",
), "General Affairs server permission checks honor per-account overrides.");
assertRoutePermissions('app.post("/api/finance/bills"', ["finance.tab.bills", "finance.field.student-billing", "finance.action.issue-bill"]);
assertRoutePermissions('app.post("/api/finance/expenses"', ["finance.tab.expenses", "finance.action.submit-expense"]);
assertRoutePermissions('app.post("/api/finance/expenses/review"', ["finance.tab.expenses", "finance.action.approve-expense"]);
assertRoutePermissions('app.post("/api/finance/bills/review"', ["finance.tab.bills", "finance.field.student-billing", "finance.action.review-payment"]);
assertRoutePermissions('app.post("/api/finance/payment-proofs"', ["finance.tab.bills", "finance.field.student-billing", "finance.field.payment-proof", "finance.action.submit-payment"]);
assertRoutePermissions('app.get("/api/finance/payment-proofs/:billingId"', ["finance.tab.bills", "finance.field.student-billing", "finance.field.payment-proof"]);
assertRoutePermissions('app.post("/api/library/books"', ["library.tab.catalog", "library.action.manage-catalog"]);
assertRoutePermissions('app.post("/api/library/checkout"', ["library.tab.circulation", "library.field.circulation-roster", "library.action.manage-circulation"]);
assertRoutePermissions('app.post("/api/library/returns"', ["library.tab.circulation", "library.field.circulation-roster", "library.action.manage-circulation"]);
assertRoutePermissions('app.get("/api/library/fines"', ["library.tab.circulation", "library.field.fine-assessments", "listSupabaseLibraryFineManagement"]);
assertRoutePermissions('app.put("/api/library/fines/policy"', ["library.action.manage-fines", "finance.action.issue-bill", "saveSupabaseLibraryFinePolicy"]);
assertRoutePermissions('app.post("/api/library/fines/:assessmentId/issue"', ["library.action.issue-fine", "finance.action.issue-bill", "issueSupabaseLibraryFine"]);
assertRoutePermissions('app.post("/api/library/fines/:assessmentId/waive"', ["library.action.manage-fines", "finance.field.student-billing", "waiveSupabaseLibraryFine"]);
assertRoutePermissions('app.get("/api/tahfidz/achievements"', ["tahfidz.tab.badges"]);
assertRoutePermissions('app.get("/api/cbt/admin/questions"', ["cbt.tab.questions", "cbt.field.answer-key", "cbt.field.question-explanation"]);
assertRoutePermissions('app.post("/api/cbt/questions"', ["cbt.tab.questions", "cbt.action.manage-questions", "cbt.field.answer-key", "cbt.field.question-explanation"]);
assertRoutePermissions('app.get("/api/academic/snapshot"', ["hasAcademicWorkspaceAccess", "projectAcademicSnapshotForPermissions"]);
assertRoutePermissions('app.get("/api/academic/records"', ["academic.tab.schedule", "academic.tab.journal", "academic.tab.assessment", "canReadAcademicStudentRoster"]);
assertRoutePermissions('app.get("/api/academic/students"', ["academic.tab.assessment", "canReadAcademicStudentRoster"]);
assertRoutePermissions('app.get("/api/academic/classes"', ["academic.tab.schedule", "academic.tab.journal"]);
assertRoutePermissions('app.get("/api/academic/schedule-conflicts"', ["academic.tab.conflict-resolver", "academic.action.resolve-conflicts"]);
assertRoutePermissions('app.get("/api/academic/report-cards"', ["academic.tab.report-card", "academic.field.student-roster"]);
assertRoutePermissions('app.get("/api/academic/class-report-export"', ["academic.tab.report-card", "academic.field.student-roster", "academic.action.export-class-report"]);
assertRoutePermissions('app.post("/api/academic/report-cards"', ["academic.tab.report-card", "academic.field.student-roster", "academic.action.manage-report-card"]);
assertRoutePermissions('app.post("/api/academic/classes/unit-assignment"', ["academic.action.map-class-units"]);
assertRoutePermissions('app.post("/api/academic/:kind"', ["academic.tab.schedule", "academic.tab.journal", "academic.tab.assessment", "canReadAcademicStudentRoster"]);
assertRoutePermissions('app.get("/api/boarding/snapshot"', ["boarding.tab.rooms", "listSupabaseBoardingSnapshot"]);
assertRoutePermissions('app.get("/api/boarding/attendance"', ["boarding.tab.attendance", "getSupabaseBoardingAttendance"]);
assertRoutePermissions('app.get("/api/boarding/gate-devices"', ["boarding.tab.gate-events", "listSupabaseBoardingGateDevices"]);
assertRoutePermissions('app.post("/api/boarding/gate-devices"', ["boarding.tab.gate-events", "boarding.action.manage-gate-devices", "createSupabaseBoardingGateDevice"]);
assertRoutePermissions('app.post("/api/boarding/gate-devices/status"', ["boarding.tab.gate-events", "boarding.action.manage-gate-devices", "setSupabaseBoardingGateDeviceStatus"]);
assertRoutePermissions('app.get("/api/boarding/gate-events"', ["boarding.tab.gate-events", "boarding.field.student-identifiers", "listSupabaseBoardingGateEvents"]);
assertRoutePermissions('app.post("/api/boarding/gate-events/import"', ["boarding.tab.gate-events", "boarding.action.import-gate-events", "importSupabaseBoardingGateEvents"]);
assertRoutePermissions('app.get("/api/boarding/discipline"', ["boarding.tab.discipline", "listSupabaseBoardingDiscipline"]);
assertRoutePermissions('app.get("/api/boarding/counseling"', ["boarding.tab.counseling", "boarding.field.counseling-student-identifiers", "boarding.field.counseling-notes", "listSupabaseBoardingCounseling"]);
assertRoutePermissions('app.get("/api/boarding/counseling/guardians"', ["boarding.tab.counseling", "boarding.action.record-counseling", "boarding.field.counseling-student-identifiers", "boarding.field.counseling-notes", "listSupabaseBoardingCounselingGuardians"]);
assertRoutePermissions('app.get("/api/boarding/counseling/consent-requests"', ["boarding.tab.counseling-consent", "listSupabaseBoardingCounselingConsentRequests"]);
assertRoutePermissions('app.post("/api/boarding/counseling/consent-requests"', ["boarding.tab.counseling", "boarding.action.record-counseling", "boarding.field.counseling-student-identifiers", "boarding.field.counseling-notes", "createSupabaseBoardingCounselingConsentRequest"]);
assertRoutePermissions('app.post("/api/boarding/counseling/consent-requests/:requestId/decision"', ["boarding.tab.counseling-consent", "boarding.action.respond-counseling-consent", "respondSupabaseBoardingCounselingConsentRequest"]);
assertRoutePermissions('app.get("/api/boarding/counseling/students"', ["boarding.tab.counseling", "boarding.action.record-counseling", "boarding.field.counseling-student-identifiers", "boarding.field.counseling-notes", "listSupabaseBoardingCounselingStudents"]);
assertRoutePermissions('app.post("/api/boarding/counseling"', ["boarding.tab.counseling", "boarding.action.record-counseling", "boarding.field.counseling-student-identifiers", "boarding.field.counseling-notes", "createSupabaseBoardingCounseling"]);
assertRoutePermissions('app.get("/api/boarding/counseling/access-reviews"', ["boarding.tab.counseling", "boarding.action.review-counseling-access", "listSupabaseBoardingCounselingAccessReviews"]);
assertRoutePermissions('app.post("/api/boarding/counseling/access-reviews"', ["boarding.tab.counseling", "boarding.action.review-counseling-access", "recordSupabaseBoardingCounselingAccessReview"]);
assertRoutePermissions('app.get("/api/boarding/counseling/access-events"', ["boarding.tab.counseling", "boarding.action.review-counseling-access", "listSupabaseBoardingCounselingAccessEvents"]);
assertRoutePermissions('app.get("/api/boarding/counseling/programs"', ["boarding.tab.counseling-programs", "boarding.field.counseling-programs", "listSupabaseCounselingPrograms"]);
assertRoutePermissions('app.get("/api/boarding/counseling/programs/students"', ["boarding.tab.counseling-programs", "boarding.action.record-counseling-service-attendance", "boarding.field.counseling-service-student-identifiers", "listSupabaseCounselingServiceStudents"]);
assertRoutePermissions('app.get("/api/boarding/counseling/programs/facilitators"', ["boarding.tab.counseling-programs", "boarding.action.manage-counseling-programs", "listSupabaseCounselingServiceFacilitators"]);
assertRoutePermissions('app.post("/api/boarding/counseling/programs"', ["boarding.tab.counseling-programs", "boarding.action.manage-counseling-programs", "boarding.field.counseling-programs", "createSupabaseCounselingProgram"]);
assertRoutePermissions('app.post("/api/boarding/counseling/programs/:programId/status"', ["boarding.tab.counseling-programs", "boarding.action.manage-counseling-programs", "setSupabaseCounselingProgramStatus"]);
assertRoutePermissions('app.post("/api/boarding/counseling/programs/service-sessions"', ["boarding.tab.counseling-programs", "boarding.action.manage-counseling-programs", "createSupabaseCounselingServiceSession"]);
assertRoutePermissions('app.post("/api/boarding/counseling/programs/service-sessions/:sessionId/attendance"', ["boarding.tab.counseling-programs", "boarding.action.record-counseling-service-attendance", "boarding.field.counseling-service-student-identifiers", "recordSupabaseCounselingServiceAttendance"]);
assertRoutePermissions('app.get("/api/boarding/counseling/cases/statuses"', ["boarding.tab.counseling-cases", "boarding.action.read-counseling-case-status", "boarding.field.counseling-case-status", "listSupabaseCounselingCaseStatuses"]);
assertRoutePermissions('app.get("/api/boarding/counseling/student-record/students"', ["boarding.tab.counseling-student-record", "boarding.action.read-counseling-student-record", "boarding.field.counseling-profile-identifiers", "listSupabaseCounselingStudentDirectory"]);
assertRoutePermissions('app.get("/api/boarding/counseling/student-record/students/:studentId"', ["boarding.tab.counseling-student-record", "boarding.action.read-counseling-student-record", "boarding.field.counseling-profile-identifiers", "boarding.field.counseling-profile-academic", "boarding.field.counseling-profile-health-growth", "getSupabaseCounselingStudentRecord"]);
assertRoutePermissions('app.get("/api/boarding/counseling/reports/early-warning"', ["boarding.tab.counseling-early-warning", "boarding.action.read-counseling-early-warning", "boarding.field.counseling-profile-academic", "boarding.field.counseling-profile-attendance", "boarding.field.counseling-profile-discipline", "getSupabaseCounselingEarlyWarningReport"]);
assertRoutePermissions('app.post("/api/boarding/counseling/cases/:sessionId/status"', ["boarding.tab.counseling-cases", "boarding.action.manage-counseling-case-status", "boarding.field.counseling-case-status", "setSupabaseCounselingCaseStatus"]);
assertRoutePermissions('app.get("/api/boarding/counseling/referrals"', ["boarding.tab.counseling-referrals", "boarding.action.read-counseling-referrals", "boarding.field.counseling-referral-identifiers", "listSupabaseCounselingReferrals"]);
assertRoutePermissions('app.get("/api/boarding/counseling/referrals/students"', ["boarding.tab.counseling-referrals", "boarding.action.submit-counseling-referral", "boarding.field.counseling-referral-student-identifiers", "listSupabaseCounselingReferralStudents"]);
assertRoutePermissions('app.get("/api/boarding/counseling/referrals/counselors"', ["boarding.tab.counseling-referrals", "boarding.action.assign-counseling-referrals", "boarding.field.counseling-referral-identifiers", "listSupabaseCounselingReferralCounselors"]);
assertRoutePermissions('app.post("/api/boarding/counseling/referrals"', ["boarding.tab.counseling-referrals", "boarding.action.submit-counseling-referral", "boarding.field.counseling-referral-student-identifiers", "createSupabaseCounselingReferral"]);
assertRoutePermissions('app.post("/api/boarding/counseling/referrals/:referralId/transition"', ["boarding.tab.counseling-referrals", "boarding.action.manage-counseling-referrals", "boarding.field.counseling-referral-identifiers", "transitionSupabaseCounselingReferral"]);
assertRoutePermissions('app.get("/api/boarding/counseling/:sessionId/corrections"', ["boarding.tab.counseling", "boarding.field.counseling-student-identifiers", "boarding.field.counseling-notes", "listSupabaseBoardingCounselingCorrections"]);
assertRoutePermissions('app.post("/api/boarding/counseling/:sessionId/corrections"', ["boarding.tab.counseling", "boarding.action.correct-counseling", "boarding.field.counseling-student-identifiers", "boarding.field.counseling-notes", "appendSupabaseBoardingCounselingCorrection"]);
assertRoutePermissions('app.get("/api/boarding/counseling/counselors"', ["boarding.tab.counseling", "boarding.action.manage-counseling-assignees", "boarding.field.counseling-student-identifiers", "boarding.field.counseling-notes", "listSupabaseBoardingCounselorCandidates"]);
assertRoutePermissions('app.put("/api/boarding/counseling/:sessionId/counselors"', ["boarding.tab.counseling", "boarding.action.manage-counseling-assignees", "boarding.field.counseling-student-identifiers", "boarding.field.counseling-notes", "setSupabaseBoardingCaseCounselors"]);
assertRoutePermissions('app.put("/api/boarding/counseling/:sessionId/output-policy"', ["boarding.tab.counseling", "boarding.action.manage-counseling-output", "boarding.field.counseling-student-identifiers", "boarding.field.counseling-notes", "setSupabaseBoardingCounselingCaseOutputPolicy"]);
assertRoutePermissions('app.post("/api/boarding/counseling/:sessionId/output-requests"', ["boarding.tab.counseling", "boarding.field.counseling-student-identifiers", "boarding.field.counseling-notes", "boarding.action.print-counseling", "boarding.action.export-counseling", "auditSupabaseBoardingCounselingOutputRequest"]);
assertRoutePermissions('app.put("/api/boarding/counseling/:sessionId/attachment-policy"', ["boarding.tab.counseling", "boarding.action.manage-counseling-attachments", "boarding.field.counseling-student-identifiers", "boarding.field.counseling-notes", "setSupabaseBoardingCounselingAttachmentsEnabled"]);
assertRoutePermissions('app.get("/api/boarding/counseling/:sessionId/attachments"', ["boarding.tab.counseling", "boarding.action.read-counseling-attachments", "boarding.action.manage-counseling-attachments", "boarding.field.counseling-student-identifiers", "boarding.field.counseling-notes", "listSupabaseBoardingCounselingAttachments"]);
assertRoutePermissions('app.post("/api/boarding/counseling/:sessionId/attachments"', ["boarding.tab.counseling", "boarding.action.manage-counseling-attachments", "boarding.field.counseling-student-identifiers", "boarding.field.counseling-notes", "uploadSupabaseBoardingCounselingAttachment"]);
assertRoutePermissions('app.get("/api/boarding/counseling/:sessionId/attachments/:attachmentId"', ["boarding.tab.counseling", "boarding.action.read-counseling-attachments", "boarding.action.manage-counseling-attachments", "boarding.field.counseling-student-identifiers", "boarding.field.counseling-notes", "readSupabaseBoardingCounselingAttachment"]);
const counselingPermissions = ["boarding.tab.counseling", "boarding.action.record-counseling",
  "boarding.action.correct-counseling",
  "boarding.action.print-counseling", "boarding.action.export-counseling",
  "boarding.action.read-counseling-attachments",
  "boarding.field.counseling-student-identifiers", "boarding.field.counseling-notes"] as const;
const counselingGrants = {
  "boarding.tab.counseling": true,
  "boarding.action.record-counseling": true,
  "boarding.action.correct-counseling": true,
  "boarding.action.print-counseling": true,
  "boarding.action.export-counseling": true,
  "boarding.action.read-counseling-attachments": true,
  "boarding.field.counseling-student-identifiers": true,
  "boarding.field.counseling-notes": true,
};
for (const role of ["Admin", "SuperAdmin", "Ustadz"] as const) {
  for (const permissionId of counselingPermissions) {
    assert.equal(isRolePermissionAllowed(role, permissionId), false, `${permissionId} is opt-in for each ${role} account`);
    assert.equal(isRolePermissionAllowed(role, permissionId, { ...counselingGrants }), true,
      `${permissionId} can be explicitly granted to an authorized ${role} account`);
    assert.equal(isRolePermissionAllowed(role, permissionId, { ...counselingGrants, [permissionId]: false }), false,
      `${permissionId} can be explicitly denied for an individual ${role} account`);
  }
  assert.equal(isRolePermissionAllowed(role, "boarding.tab.counseling", { ...counselingGrants,
    "boarding.tab.counseling": false,
  }), false, `${role} permission overrides cannot bypass a denied counseling tab`);
}
assert.equal(isRolePermissionAllowed("Ustadz", "boarding.action.record-counseling", { ...counselingGrants,
  "boarding.field.counseling-notes": false,
}), false, "a session cannot be recorded if the individual lacks note access");
assert.equal(isRolePermissionAllowed("Ustadz", "boarding.action.manage-counseling-assignees", { ...counselingGrants,
  "boarding.action.manage-counseling-assignees": true,
}), true, "a counselor can manage explicit case assignees only with the separate action grant");
assert.equal(isRolePermissionAllowed("Ustadz", "boarding.action.manage-counseling-assignees", { ...counselingGrants,
  "boarding.action.manage-counseling-assignees": true,
  "boarding.field.counseling-notes": false,
}), false, "case assignment management requires current note access");
assert.equal(isRolePermissionAllowed("Ustadz", "boarding.action.correct-counseling", { ...counselingGrants,
  "boarding.action.correct-counseling": true,
}), true, "an explicitly authorized counselor can append a correction while note access remains active");
assert.equal(isRolePermissionAllowed("Ustadz", "boarding.action.correct-counseling", { ...counselingGrants,
  "boarding.action.correct-counseling": true,
  "boarding.field.counseling-notes": false,
}), false, "corrections require current access to counseling notes");
const counselingProgramGrants = {
  boarding: true,
  "boarding.tab.counseling-programs": true,
  "boarding.action.manage-counseling-programs": true,
  "boarding.action.record-counseling-service-attendance": true,
  "boarding.field.counseling-programs": true,
  "boarding.field.counseling-service-student-identifiers": true,
};
for (const role of ["Admin", "SuperAdmin", "Ustadz"] as const) {
  assert.equal(isRolePermissionAllowed(role, "boarding.action.manage-counseling-programs", counselingProgramGrants), true,
    `${role} may manage RPL with explicit tab, action, and program field grants`);
  assert.equal(isRolePermissionAllowed(role, "boarding.action.record-counseling-service-attendance", counselingProgramGrants), true,
    `${role} may record service attendance with explicit tab, action, and participant identity grants`);
  assert.equal(isRolePermissionAllowed(role, "boarding.action.record-counseling-service-attendance", {
    ...counselingProgramGrants, "boarding.field.counseling-service-student-identifiers": false,
  }), false, `${role} cannot record attendance without participant identity access`);
}
assert.equal(isRolePermissionAllowed("Admin", "boarding.action.review-counseling-access", {
  "boarding.tab.counseling": true, "boarding.action.review-counseling-access": true,
}), true,
  "a tenant Admin may review the monthly access summary with explicit permission");
assert.equal(isRolePermissionAllowed("Ustadz", "boarding.action.review-counseling-access", { "boarding.action.review-counseling-access": true }), false,
  "a counselor cannot receive the Admin-only monthly access review action");
assert.equal(isRolePermissionAllowed("Admin", "boarding.action.manage-counseling-assignees", { ...counselingGrants,
  "boarding.action.manage-counseling-assignees": true,
}), false, "only a Ustadz can choose other counselors for their case");
assert.equal(isRolePermissionAllowed("Ustadz", "boarding.action.manage-counseling-output", { ...counselingGrants,
  "boarding.action.manage-counseling-output": true,
}), true, "a case counselor can manage outputs with a separate per-account grant");
assert.equal(isRolePermissionAllowed("Ustadz", "boarding.action.manage-counseling-output"), false,
  "case output management is never enabled by the role baseline alone");
assert.equal(isRolePermissionAllowed("Ustadz", "boarding.action.manage-counseling-attachments", { ...counselingGrants,
  "boarding.action.manage-counseling-attachments": true,
}), true, "case counselor can manage attachments with a separate account grant");
assert.equal(isRolePermissionAllowed("Ustadz", "boarding.action.manage-counseling-attachments"), false,
  "case attachment management is opt-in, not enabled by the role baseline");
assert.equal(isRolePermissionAllowed("Admin", "boarding.action.read-counseling-attachments", { ...counselingGrants,
  "boarding.action.read-counseling-attachments": true,
}), true, "tenant Admin can read attachments when explicitly authorized");
assert.equal(isRolePermissionAllowed("Santri", "boarding.action.read-counseling-attachments", { "boarding.action.read-counseling-attachments": true }), false,
  "student role cannot gain raw counseling attachment access by a crafted override");
assert.equal(isRolePermissionAllowed("Ustadz", "boarding.action.print-counseling"), false,
  "case printing is never enabled by the role baseline alone");
assert.equal(isRolePermissionAllowed("Ustadz", "boarding.action.export-counseling"), false,
  "case export is never enabled by the role baseline alone");
for (const role of ["Admin", "SuperAdmin", "Ustadz"] as const) {
  const counselingOverrideIds = getUserOverridableRolePermissionIds(role);
  for (const permissionId of [
    "boarding.tab.counseling",
    "boarding.action.record-counseling",
    "boarding.action.correct-counseling",
    "boarding.action.print-counseling",
    "boarding.action.export-counseling",
    "boarding.field.counseling-student-identifiers",
    "boarding.field.counseling-notes",
    "boarding.action.read-counseling-attachments",
  ] as const) {
    assert.ok(counselingOverrideIds.includes(permissionId), `${permissionId} is available to assign per ${role} counseling account`);
  }
  if (role === "Ustadz") {
    for (const permissionId of ["boarding.action.manage-counseling-assignees", "boarding.action.manage-counseling-output", "boarding.action.manage-counseling-attachments"] as const) {
      assert.ok(counselingOverrideIds.includes(permissionId), `${permissionId} is available to assign per ${role} counseling account`);
    }
  } else {
    for (const permissionId of ["boarding.action.manage-counseling-assignees", "boarding.action.manage-counseling-output", "boarding.action.manage-counseling-attachments"] as const) {
      assert.equal(counselingOverrideIds.includes(permissionId), false, `${permissionId} remains limited to the responsible counselor, not ${role}`);
    }
  }
}
assert.equal(isValidRolePermissionOverrides({
  "boarding.tab.counseling": true,
  "boarding.action.record-counseling": true,
  "boarding.action.correct-counseling": true,
  "boarding.action.manage-counseling-assignees": true,
  "boarding.action.manage-counseling-output": true,
  "boarding.action.manage-counseling-attachments": true,
  "boarding.action.read-counseling-attachments": true,
  "boarding.action.print-counseling": true,
  "boarding.action.export-counseling": true,
  "boarding.field.counseling-student-identifiers": true,
  "boarding.field.counseling-notes": true,
}, "Ustadz"), true, "counseling permissions can be persisted as explicit per-user overrides");
assert.equal(isRolePermissionAllowed("Admin", "boarding.action.manage-counseling-output", { ...counselingGrants,
  "boarding.action.manage-counseling-output": true,
}), false, "Admins review output settings but do not choose them for the case counselor");
assert.equal(isRolePermissionAllowed("Ustadz", "boarding.action.export-counseling", { ...counselingGrants,
  "boarding.action.export-counseling": true,
  "boarding.field.counseling-notes": false,
}), false, "case export requires current permission to read counseling notes");
assert.equal(isRolePermissionAllowed("Santri", "boarding.tab.counseling", { "boarding.tab.counseling": true }), false, "a learner cannot gain confidential counseling access by a crafted override");
const consentPermissions = ["boarding.tab.counseling-consent", "boarding.action.respond-counseling-consent"] as const;
for (const role of ["Santri", "Walisantri"] as const) {
  const consentGrants = {
    "boarding.tab.counseling-consent": true,
    "boarding.action.respond-counseling-consent": true,
  };
  for (const permissionId of consentPermissions) {
    assert.equal(isRolePermissionAllowed(role, permissionId), false, `${permissionId} is opt-in for ${role}`);
    assert.equal(isRolePermissionAllowed(role, permissionId, consentGrants), true, `${permissionId} can be explicitly granted to ${role}`);
    assert.equal(isRolePermissionAllowed(role, permissionId, { ...consentGrants, [permissionId]: false }), false,
      `${permissionId} can be explicitly denied for ${role}`);
    assert.ok(getUserOverridableRolePermissionIds(role).includes(permissionId), `${permissionId} can be individually assigned to ${role}`);
  }
  assert.equal(isRolePermissionAllowed(role, "boarding.action.respond-counseling-consent", {
    ...consentGrants, "boarding.tab.counseling-consent": false,
  }), false, `${role} cannot respond when the consent tab is denied`);
}
assert.equal(isRolePermissionAllowed("Admin", "boarding.action.respond-counseling-consent", {
  "boarding.tab.counseling-consent": true, "boarding.action.respond-counseling-consent": true,
}), false, "staff cannot impersonate a Santri or Wali consent decision");
const counselingConsentInboxSource = readFileSync(new URL("../src/pages/SupabaseBoardingCounselingConsentInbox.tsx", import.meta.url), "utf8");
assert.match(counselingConsentInboxSource, /formatTenantDateTime\(request\.scheduledAt, timeZone\)/,
  "Santri and Wali see the exact scheduled start in tenant-local time");
assert.match(counselingConsentInboxSource, /counselingConsentDisclosure\(request\)[\s\S]*disclosure\.paragraphs\.map/,
  "the consent inbox renders the shared disclosure copy");
const scheduledConsentDisclosure = counselingConsentDisclosure({
  consentTextVersion: COUNSELING_CONSENT_TEXT_VERSION,
  requesterName: "Ustadz UAT",
  serviceKind: "individual",
  caseVisibility: "restricted",
  assignedCounselorUserIds: [],
  assignedCounselorNames: [],
});
assert.match(scheduledConsentDisclosure?.paragraphs.join(" ") || "", /Persetujuan harus diberikan sebelum waktu mulai yang dijadwalkan/,
  "the consent UI states that approval must precede the scheduled start");
assert.match(counselingConsentInboxSource, /ownDecision === "approved" && request\.status !== "declined" && request\.status !== "consumed"/,
  "a party can withdraw its approval while the session is still unrecorded, including while the other party is pending");
assert.doesNotMatch(counselingConsentInboxSource, /request\.note|request\.noteCiphertext|request\.rawNote/,
  "the Santri/Wali consent inbox never reads or renders raw counseling notes");
const counselingServerSource = readFileSync(new URL("../src/server/supabaseBoardingCounseling.ts", import.meta.url), "utf8");
assert.match(counselingServerSource, /createCipheriv\("aes-256-gcm"/, "counseling notes are encrypted before persistence");
assert.match(counselingServerSource, /createHmac\("sha256"/, "counseling idempotency fingerprints do not expose note text");
assert.doesNotMatch(counselingServerSource, /console\.(?:log|info|warn|error)\s*\(/, "counseling note service does not log sensitive records");
const counselingMigration = readFileSync(new URL("../supabase/migrations/20270909000000_boarding_counseling_confidential_sessions.sql", import.meta.url), "utf8");
assert.match(counselingMigration, /ENABLE ROW LEVEL SECURITY[\s\S]*FORCE ROW LEVEL SECURITY/, "counseling tables force RLS");
assert.match(counselingMigration, /REVOKE ALL ON TABLE public\.boarding_counseling_sessions, public\.boarding_counseling_events FROM PUBLIC, anon, authenticated/, "counseling tables deny direct client access");
assert.match(counselingMigration, /public\.boarding_user_can_access_student/, "the original counseling migration records the room-scoped behavior that the later explicit-case migration replaces");
const counselingScopeMigration = readFileSync(new URL("../supabase/migrations/20270910000000_boarding_counseling_case_access_scope.sql", import.meta.url), "utf8");
assert.match(counselingScopeMigration, /case_visibility TEXT NOT NULL DEFAULT 'restricted'/, "counseling visibility defaults to the most restrictive scope");
assert.match(counselingScopeMigration, /boarding_user_can_access_student[\s\S]*case_visibility = 'assigned_counselors' OR c\.counselor_user_id = p_actor_user_id/, "the intermediate scope migration is room-scoped and is superseded by explicit per-case assignments");
assert.match(counselingScopeMigration, /v_role <> 'ustadz' AND p_case_visibility <> 'restricted'/, "only the assigned counselor role can widen a session scope");
const explicitCounselorMigration = readFileSync(new URL("../supabase/migrations/20270911000000_boarding_counseling_explicit_case_counselors.sql", import.meta.url), "utf8");
assert.match(explicitCounselorMigration, /boarding_counseling_case_counselors/, "shared counseling scope is stored as explicit per-case counselor assignments");
assert.match(explicitCounselorMigration, /assigned\.counselor_user_id = p_actor_user_id AND assigned\.status = 'active'/, "shared counseling reads require an active explicit case assignment");
assert.match(explicitCounselorMigration, /counselor_revoked/, "revoked case counselor access is recorded in the audit ledger");
assert.match(explicitCounselorMigration, /CREATE OR REPLACE FUNCTION public\.create_boarding_counseling_session_with_scope[\s\S]*Cakupan bersama harus memakai daftar konselor per kasus/, "legacy create RPC cannot widen case scope without explicit assignees");
assert.match(explicitCounselorMigration, /CREATE OR REPLACE FUNCTION public\.list_boarding_counseling_sessions\([\s\S]*FROM public\.list_boarding_counseling_sessions_with_scope/, "existing session-list RPC stays compatible while enforcing new case scope");
assert.match(explicitCounselorMigration, /CREATE OR REPLACE FUNCTION public\.create_boarding_counseling_session\([\s\S]*'restricted'/, "existing create RPC stays compatible and cannot grant shared access");
assert.match(explicitCounselorMigration, /candidate\.module_permissions ->> 'boarding\.field\.counseling-student-identifiers'[\s\S]*candidate\.module_permissions ->> 'boarding\.field\.counseling-notes'/, "selected counselors require current granular note and identifier access");
assert.doesNotMatch(explicitCounselorMigration, /boarding_user_can_access_student/, "explicit counseling access is not limited or granted by room assignment");
assert.match(explicitCounselorMigration, /boarding\.action\.record-counseling[\s\S]*student\.tenant_id = p_tenant_id/, "only actors allowed to record counseling can load same-tenant student choices");
assert.match(counselingServerSource, /list_boarding_counseling_sessions_with_scope/, "server reads sessions through the scoped RPC");
assert.match(counselingServerSource, /p_case_visibility: caseVisibility/, "server persists the counselor-selected scope");
const counselingOutputMigration = readFileSync(new URL("../supabase/migrations/20270912000000_boarding_counseling_case_outputs.sql", import.meta.url), "utf8");
assert.match(counselingOutputMigration, /print_enabled BOOLEAN NOT NULL DEFAULT FALSE[\s\S]*export_enabled BOOLEAN NOT NULL DEFAULT FALSE/, "case print/export choices default to disabled");
assert.match(counselingOutputMigration, /event_metadata JSONB NOT NULL DEFAULT '\{\}'::JSONB/, "output audit metadata is structured and contains no note column");
assert.match(counselingOutputMigration, /boarding\.action\.manage-counseling-output/, "only explicitly permissioned counselors can change output policy");
assert.match(counselingOutputMigration, /session_print_requested[\s\S]*session_export_requested/, "print/export requests receive separate audit event types");
assert.doesNotMatch(counselingOutputMigration, /CREATE POLICY|GRANT .* TO authenticated|PUBLIC.*EXECUTE/, "output policy RPCs do not add browser table access or public execution");
assert.match(counselingServerSource, /audit_boarding_counseling_output_request/, "server requires a database authorization and audit RPC before output");
const counselingAttachmentMigration = readFileSync(new URL("../supabase/migrations/20270913000000_boarding_counseling_private_attachments.sql", import.meta.url), "utf8");
assert.match(counselingAttachmentMigration, /attachments_enabled BOOLEAN NOT NULL DEFAULT FALSE/, "case attachments remain disabled until a counselor opts in");
assert.match(counselingAttachmentMigration, /boarding_counseling_attachments ENABLE ROW LEVEL SECURITY[\s\S]*boarding_counseling_attachments FORCE ROW LEVEL SECURITY/, "attachment metadata forces RLS");
assert.match(counselingAttachmentMigration, /VALUES \('erp4-private-counseling-attachments',[\s\S]*FALSE/, "attachment bucket is private");
assert.match(counselingAttachmentMigration, /lower\(COALESCE\(p_expected_role, ''\)\) <> 'ustadz'/, "only an Ustadz counselor can set the per-case attachment policy and upload");
assert.doesNotMatch(counselingAttachmentMigration, /GRANT .* TO authenticated|CREATE POLICY/, "browser roles cannot directly read counseling attachment records or storage");
assert.match(counselingAttachmentMigration, /session_attachment_download_requested/, "authorized attachment download requests are audited");
const counselingAttachmentReadRpc = counselingAttachmentMigration.slice(
  counselingAttachmentMigration.indexOf("CREATE FUNCTION public.read_boarding_counseling_attachment("),
  counselingAttachmentMigration.indexOf("\nREVOKE ALL ON FUNCTION public.list_boarding_counseling_case_attachment_policy("),
);
assert.match(counselingAttachmentReadRpc, /boarding-counseling-download-audit:[\s\S]*v_existing\.event_type <> 'session_attachment_download_requested'/,
  "download audit IDs are serialized and existing keys must match the same download event");
assert.match(counselingAttachmentReadRpc, /v_existing\.event_metadata ->> 'attachmentId' IS DISTINCT FROM p_attachment_id::TEXT/,
  "download audit replay cannot be reused for a different attachment");
assert.doesNotMatch(counselingAttachmentReadRpc, /ON CONFLICT DO NOTHING/,
  "a collision with an unrelated event must not silently suppress a download audit");
const attachmentReadService = counselingServerSource.slice(
  counselingServerSource.indexOf("export async function readSupabaseBoardingCounselingAttachment("),
);
assert.match(attachmentReadService, /const clientRequestId = randomUUID\(\)/,
  "the trusted server generates a fresh audit id for every attachment download request");
assert.doesNotMatch(attachmentReadService, /clientRequestIdValue/,
  "download audit IDs cannot be selected by the browser caller");
const counselingConsentMigration = readFileSync(new URL("../supabase/migrations/20270914000000_boarding_counseling_pre_session_consent.sql", import.meta.url), "utf8");
const counselingManagerSource = readFileSync(new URL("../src/pages/SupabaseBoardingCounselingManager.tsx", import.meta.url), "utf8");
const scheduledCounselingStart = tenantLocalDateTimeToIso("2026-12-27T13:00", "Asia/Jakarta");
assert.equal(scheduledCounselingStart, "2026-12-27T06:00:00.000Z",
  "tenant-local scheduled counseling time converts to the expected UTC instant");
assert.equal(tenantDateTimeInputValue(scheduledCounselingStart, "Asia/Jakarta"), "2026-12-27T13:00",
  "saved scheduled counseling time displays back in the tenant timezone");
assert.throws(() => tenantLocalDateTimeToIso("2026-03-08T02:30", "America/New_York"),
  "a nonexistent daylight-saving local time is rejected rather than silently shifted");
assert.match(counselingManagerSource, /type="datetime-local"[\s\S]*tenantCurrentDateTimeInput\(timeZone\)/,
  "counselors select a real tenant-local session start, not only a date");
assert.match(counselingManagerSource, /Persetujuan sebelum sesi[\s\S]*sebelum waktu mulai yang dijadwalkan/,
  "the counseling workflow explains the actual pre-session approval rule");
assert.match(counselingManagerSource, /followUpOn: current\.followUpOn && current\.followUpOn < sessionOn \? "" : current\.followUpOn/,
  "changing a session date clears a follow-up date that would become invalid");
assert.match(counselingConsentMigration, /scheduled_at TIMESTAMPTZ NOT NULL/,
  "consent request records the scheduled start as an instant");
assert.match(counselingConsentMigration, /event\.created_at < v_request\.scheduled_at/,
  "the database requires each approval event to precede the scheduled start");
assert.match(counselingConsentMigration, /clock_timestamp\(\) >= v_request\.scheduled_at[\s\S]*Permintaan persetujuan tidak dapat diubah setelah waktu mulai yang dijadwalkan/,
  "new consent decisions, declines, and withdrawals cannot change an expired request");
assert.match(counselingConsentMigration, /GRANT UPDATE \(student_decision, guardian_decision, status, consumed_session_id, updated_at\)/,
  "trusted service can update consent state but cannot change the requested schedule");
assert.match(counselingConsentMigration, /boarding_counseling_consent_requests ENABLE ROW LEVEL SECURITY[\s\S]*boarding_counseling_consent_requests FORCE ROW LEVEL SECURITY[\s\S]*boarding_counseling_consent_events ENABLE ROW LEVEL SECURITY[\s\S]*boarding_counseling_consent_events FORCE ROW LEVEL SECURITY/,
  "consent metadata and decisions force RLS");
assert.match(counselingConsentMigration, /BEFORE UPDATE OR DELETE ON public\.boarding_counseling_consent_events/,
  "consent decision history is append-only");
assert.match(counselingConsentMigration, /CREATE CONSTRAINT TRIGGER boarding_counseling_sessions_require_pre_session_consent[\s\S]*DEFERRABLE INITIALLY DEFERRED/,
  "session creation requires consent at transaction completion after counselor rows exist");
assert.match(counselingConsentMigration, /student_decision <> 'approved' OR v_request\.guardian_decision <> 'approved'/,
  "Santri and selected Wali must approve before a session can persist");
assert.match(counselingConsentMigration, /v_request\.requester_user_id IS DISTINCT FROM NEW\.counselor_user_id[\s\S]*v_request\.assigned_counselor_user_ids/,
  "the session writer and explicit counselor list must match the approved request");
assert.doesNotMatch(counselingConsentMigration, /GRANT .* TO authenticated|CREATE POLICY/,
  "consent does not expose browser table access");
assert.match(counselingServerSource, /createCipheriv\("aes-256-gcm"/, "attachment bytes are encrypted before storage");
const previousCounselingEncryptionKey = process.env.COUNSELING_ENCRYPTION_KEY;
const previousCounselingFingerprintKey = process.env.COUNSELING_FINGERPRINT_KEY;
try {
  process.env.COUNSELING_ENCRYPTION_KEY = Buffer.alloc(32, 0x2a).toString("hex");
  process.env.COUNSELING_FINGERPRINT_KEY = Buffer.alloc(32, 0x6b).toString("hex");
  const confidentialText = "Percakapan simulasi rahasia tanpa identitas nyata.";
  const encryptedNote = encryptBoardingCounselingNote(confidentialText);
  assert.notEqual(encryptedNote.includes(confidentialText), true, "encrypted note payload does not include plaintext");
  assert.equal(decryptBoardingCounselingNote(encryptedNote), confidentialText, "encrypted counseling note round-trips");
  assert.throws(() => decryptBoardingCounselingNote(encryptedNote.slice(0, -1) + (encryptedNote.endsWith("0") ? "1" : "0")), "tampered counseling ciphertext is rejected");
  assert.throws(() => encryptBoardingCounselingNote(" "), "empty counseling note is rejected");
  assert.throws(() => encryptBoardingCounselingNote("x".repeat(5001)), "oversized counseling note is rejected");
  assert.equal(decryptBoardingCounselingNote(encryptBoardingCounselingNote("é".repeat(2500))), "é".repeat(2500), "byte limit supports valid multibyte note text");
  assert.throws(() => encryptBoardingCounselingNote("é".repeat(2501)), "oversized UTF-8 note is rejected at the byte boundary");
  const attachmentPdf = Buffer.from("%PDF-1.7\nsynthetic fixture\n%%EOF\n", "utf8");
  assert.equal(counselingAttachmentType(attachmentPdf, "application/pdf"), "application/pdf", "PDF attachment signature and terminator are checked");
  assert.throws(() => counselingAttachmentType(Buffer.from("not a PDF", "utf8"), "application/pdf"), "PDF MIME cannot disguise unrelated bytes");
  assert.throws(() => counselingAttachmentType(attachmentPdf, "image/png"), "the selected content type must match the attachment bytes");
  const attachmentTenantId = "e9100000-0000-4000-8000-000000000001";
  const attachmentSessionId = "e9100000-0000-4000-8000-000000000301";
  const attachmentId = "e9100000-0000-4000-8000-000000000431";
  const attachmentFingerprint = counselingAttachmentFingerprint(attachmentPdf);
  const encryptedAttachment = encryptCounselingAttachment(attachmentPdf, attachmentTenantId, attachmentSessionId,
    attachmentId, "application/pdf", attachmentFingerprint);
  assert.equal(encryptedAttachment.bytes.includes(attachmentPdf), false, "stored attachment bytes do not expose plaintext PDF bytes");
  assert.deepEqual(decryptCounselingAttachment(encryptedAttachment.bytes, attachmentTenantId, attachmentSessionId,
    attachmentId, "application/pdf"), attachmentPdf, "encrypted counseling attachment round-trips");
  assert.deepEqual(encryptCounselingAttachment(attachmentPdf, attachmentTenantId, attachmentSessionId,
    attachmentId, "application/pdf", attachmentFingerprint).bytes, encryptedAttachment.bytes,
  "same idempotent upload request produces byte-identical ciphertext");
  assert.throws(() => decryptCounselingAttachment(encryptedAttachment.bytes, attachmentTenantId,
    "e9100000-0000-4000-8000-000000000302", attachmentId, "application/pdf"), "attachment ciphertext is bound to its tenant and case");
  const tamperedAttachment = Buffer.from(encryptedAttachment.bytes); tamperedAttachment[tamperedAttachment.length - 1] ^= 1;
  assert.throws(() => decryptCounselingAttachment(tamperedAttachment, attachmentTenantId, attachmentSessionId,
    attachmentId, "application/pdf"), "tampered attachment ciphertext is rejected");
  process.env.COUNSELING_FINGERPRINT_KEY = process.env.COUNSELING_ENCRYPTION_KEY;
  assert.throws(() => encryptBoardingCounselingNote(confidentialText), "encryption and fingerprint keys must be distinct");
} finally {
  if (previousCounselingEncryptionKey === undefined) delete process.env.COUNSELING_ENCRYPTION_KEY;
  else process.env.COUNSELING_ENCRYPTION_KEY = previousCounselingEncryptionKey;
  if (previousCounselingFingerprintKey === undefined) delete process.env.COUNSELING_FINGERPRINT_KEY;
  else process.env.COUNSELING_FINGERPRINT_KEY = previousCounselingFingerprintKey;
}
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
const financeSnapshotSource = readFileSync(new URL("../src/server/supabaseFinance.ts", import.meta.url), "utf8");
assert.match(financeSnapshotSource, /const canReadExpenses = canRead\("finance\.tab\.expenses"\)\s*&&\s*canRead\("finance\.field\.expense-requests"\)/, "Finance snapshots must honor the expense data permission.");
const financePageSource = readFileSync(new URL("../src/pages/SupabaseFinanceManager.tsx", import.meta.url), "utf8");
assert.match(financePageSource, /canReadExpenseRequests\s*=\s*isRolePermissionAllowed\(role,\s*"finance\.field\.expense-requests"/, "Finance UI must use the expense data permission.");
assert.match(financePageSource, /canReadExpenseRequests\s*\?\s*\[\{\s*id:\s*"expenses"/, "The expense tab must remain available to authorized reviewers even when submitting is denied.");
const boardingFacilityPageSource = readFileSync(new URL("../src/pages/SupabaseBoardingFacilityOpsManager.tsx", import.meta.url), "utf8");
const boardingFacilityServiceSource = readFileSync(new URL("../src/server/supabaseBoardingFacilityOps.ts", import.meta.url), "utf8");
assert.match(boardingFacilityPageSource, /\.\.\.\(canReadFacilityAudits\s*\?\s*\[\{\s*id:\s*"audits"/, "The read-only audit view remains visible without audit write permission.");
assert.match(boardingFacilityPageSource, /\.\.\.\(canReadFacilityTickets\s*\?\s*\[\{\s*id:\s*"tickets"/, "The facility ticket view follows its own tab permission.");
assert.match(boardingFacilityServiceSource, /!canReadFacilityTickets\s*\?\s*Promise\.resolve\(\[\]\)\s*:\s*rows\("boarding_facility_tickets"/, "The service must not query facility tickets when that tab is denied.");
assert.match(boardingFacilityServiceSource, /if\s*\(!canReadAnyFacilityOps\)\s*return\s*\{\s*rooms:\s*\[\],\s*audits:\s*\[\],\s*tickets:\s*\[\]/, "The service must return an empty snapshot before querying room or facility records when both views are denied.");
assert.match(readFileSync(new URL("../src/components/RoleFeaturePermissionEditor.tsx", import.meta.url), "utf8"), /"facility-audits": "Audit kebersihan"/, "Audit permission labels use product Indonesian.");
assert.match(readFileSync(new URL("../src/components/RoleFeaturePermissionEditor.tsx", import.meta.url), "utf8"), /"facility-tickets": "Tiket fasilitas"/, "Facility-ticket permission labels use product Indonesian.");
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
assertRoutePermissions('app.post("/api/communication/tickets/:ticketId/assignee"', ["communication.tab.helpdesk", "communication.action.assign-ticket"]);
const communicationOpsSource = readFileSync(new URL("../src/server/communicationOps.ts", import.meta.url), "utf8");
assert.match(communicationOpsSource, /canReadAssignedTickets[\s\S]*assigned_to_user_id/, "the server scopes responder tickets to the current assignee");
assert.match(communicationOpsSource, /can\(actor, "communication\.action\.assign-ticket"\)/, "assignment writes require the dedicated server permission");
assert.match(communicationOpsSource, /can\(actor, "communication\.field\.ticket-roster"\)/, "assignment writes require the authorized ticket roster field");
const communicationHubSource = readFileSync(new URL("../src/pages/SupabaseCommunicationHub.tsx", import.meta.url), "utf8");
assert.match(communicationHubSource, /Simpan penanggung jawab/, "Helpdesk provides a visible ticket assignment control");
assert.match(communicationHubSource, /ticket\.assignedToUserId === user\?\.uid/, "non-admin responders only see status actions for tickets assigned to them");
assertRoutePermissions('app.post("/api/communication/messages"', ["communication.tab.messages", "communication.action.send-message"]);
assertRoutePermissions('app.post("/api/communication/messages/:messageId/status"', ["communication.tab.messages", "communication.action.update-message-status"]);
assertRoutePermissions('app.post("/api/communication/templates"', ["communication.tab.templates", "communication.action.manage-templates"]);
assertRoutePermissions('app.get("/api/document-letterhead-units"', ["document.tab.outgoing", "document.action.select-letterhead"]);
assert.equal(isRolePermissionAllowed("Admin", "document.action.select-letterhead", { document: true, "document.action.select-letterhead": false }), false);
assertRoutePermissions('app.get("/api/document-letter-signatories"', ["document.tab.outgoing", "document.action.select-signatory"]);
assert.equal(isRolePermissionAllowed("Admin", "document.action.sign-letter"), false);
assert.equal(isRolePermissionAllowed("Admin", "document.action.sign-letter", { "document.action.sign-letter": true }), true);
assert.equal(isRolePermissionAllowed("Admin", "document.action.sign-letter", { "document.action.sign-letter": true, "document.tab.outgoing": false }), false);
assert.equal(isRolePermissionAllowed("Ustadz", "document.action.sign-letter", { "document.action.sign-letter": true }), false);
assert.equal(isRolePermissionAllowed("SuperAdmin", "document.action.sign-letter", { "document.action.sign-letter": true }), false);
assert.equal(isRolePermissionAllowed("Pegawai", "document.action.select-letterhead", { document: true, "document.action.select-letterhead": true }), false);
assertRoutePermissions('app.post("/api/cbt/exams"', ["cbt.tab.exams", "cbt.field.student-roster", "cbt.action.manage-exams", "cbt.action.manage-assignments"]);
assertRoutePermissions('app.post("/api/cbt/exams/:examId/start"', ["cbt.tab.student-exam", "cbt.action.start-exam", "cbt.action.save-answer", "cbt.action.submit-exam"]);
assertRoutePermissions('app.post("/api/ppdb/candidates/search"', ["ppdb.tab.candidates", "projectPpdbCandidatePage"]);
assertRoutePermissions('app.post("/api/ppdb/candidates/export"', ["ppdb.action.export-candidates", "ppdb.field.candidate-directory", "projectPpdbCandidatePage"]);
assertRoutePermissions('app.post("/api/ppdb/candidates/preview"', ["ppdb.action.import-candidates"]);
assertRoutePermissions('app.post("/api/ppdb/candidates"', ["ppdb.action.create-candidate", "ppdb.action.import-candidates"]);
assertRoutePermissions('app.patch("/api/ppdb/candidates/:candidateId"', ["requirePpdbCandidatePatchPermissions"]);
assertRoutePermissions('app.get("/api/ppdb/candidates/:candidateId/documents/:documentKey"', ["ppdb.action.download-documents", "ppdb.field.document-status"]);
assertRoutePermissions('app.post("/api/ppdb/candidates/:candidateId/documents/:documentKey"', ["ppdb.action.upload-documents", "ppdb.field.document-status"]);
assertRoutePermissions('app.post("/api/ppdb/candidates/:candidateId/bills"', ["ppdb.action.issue-bills", "ppdb.field.billing-status"]);
assertRoutePermissions('app.post("/api/ppdb/candidates/:candidateId/onboard"', ["loadPpdbOnboardingActor"]);
const ppdbOnboardingActorStart = apiSource.indexOf("const loadPpdbOnboardingActor");
const ppdbOnboardingActorEnd = apiSource.indexOf('app.post("/api/ppdb/candidates/:candidateId/onboard"', ppdbOnboardingActorStart);
const ppdbOnboardingActorSource = apiSource.slice(ppdbOnboardingActorStart, ppdbOnboardingActorEnd);
assert.ok(ppdbOnboardingActorSource.includes('"ppdb.action.onboard-student"'), "PPDB onboarding actor guard enforces the account-level action permission");
assert.ok(ppdbOnboardingActorSource.includes('"ppdb.field.onboarding-status"'), "PPDB onboarding actor guard enforces the onboarding-status data permission");
for (const permissionId of [
  "ppdb.action.update-stage", "ppdb.action.evaluate-entry-exam", "ppdb.action.evaluate-interview",
  "ppdb.action.evaluate-religious", "ppdb.action.manage-notes", "ppdb.field.assessment-scores",
  "ppdb.field.religious-assessment", "ppdb.field.internal-notes",
]) assert.ok(apiSource.includes(`"${permissionId}"`), `PPDB update guard enforces ${permissionId}.`);

const pegawaiCooperativePermissions = {
  cooperative: true,
  "cooperative.tab.pos": true,
  "cooperative.action.process-sale": true,
  "cooperative.field.product-prices": true,
  "cooperative.field.wallet-identifiers": true,
  "cooperative.field.wallet-balances": true,
};
assert.equal(isRolePermissionAllowed("Pegawai", "cooperative.action.process-sale", pegawaiCooperativePermissions), true, "a Pegawai cashier can process a sale only with the POS tab and required sale data");
assert.equal(isRolePermissionAllowed("Pegawai", "cooperative.action.create-product", { ...pegawaiCooperativePermissions, "cooperative.action.create-product": true }), false, "a cashier cannot create products even if a crafted override is supplied");
const pegawaiCooperativeAccess = getCooperativeReadAccess("Pegawai", pegawaiCooperativePermissions);
assert.equal(pegawaiCooperativeAccess.pos, true);
assert.equal(pegawaiCooperativeAccess.inventory, false);
assert.equal(pegawaiCooperativeAccess.transactions, false);
const projectedPegawaiCooperative = projectCooperativeSnapshot({
  products: [{ id: "product-1", sku: "KOP-001", name: "Buku", category: "ATK", stock: 8, costPrice: 1200, price: 2000, reorderPoint: 2, expiryDate: null, status: "active" }],
  suppliers: [{ id: "supplier-1", name: "Pemasok Uji", contact: "08123456789", pic: "PIC Uji" }],
  wallets: [{ id: "wallet-1", studentId: "student-1", student: "Santri Uji", nis: "NIS-001", grade: "VII", balance: 50000, limit: 10000, status: "active" }],
  sales: [{ id: "sale-1", walletId: "wallet-1", studentId: "student-1", studentName: "Santri Uji", grade: "VII", date: "2026-12-11", businessDate: "2026-12-11", total: 2000, status: "confirmed", items: [{ id: "line-1", name: "Buku", quantity: 1, price: 2000, costPrice: 1200, lineTotal: 2000 }] }],
  walletLedger: [{ id: "ledger-1", walletId: "wallet-1", studentId: "student-1", type: "purchase", amount: 2000, balanceAfter: 48000, reference: "sale-1", createdAt: "2026-12-11T00:00:00Z" }],
}, pegawaiCooperativeAccess);
assert.equal(projectedPegawaiCooperative.products[0].costPrice, null, "cashier responses exclude product cost");
assert.equal(projectedPegawaiCooperative.products[0].price, 2000, "cashier responses retain the sale price needed at POS");
assert.deepEqual(projectedPegawaiCooperative.suppliers, [], "cashier responses exclude supplier records");
assert.equal(projectedPegawaiCooperative.sales.length, 0, "cashier responses exclude transaction history when its tab is denied");
assert.equal(projectedPegawaiCooperative.wallets[0].balance, 50000, "the explicitly granted POS wallet balance is available for checkout");
assert.deepEqual(projectedPegawaiCooperative.walletLedger, [], "cashier responses exclude the wallet ledger without its permission");

const laundryAdminPermissions = getUserOverridableRolePermissionIds("Admin");
for (const permissionId of [
  "laundry.tab.scan", "laundry.tab.orders", "laundry.tab.quotas", "laundry.tab.labels", "laundry.tab.history", "laundry.tab.settings",
  "laundry.action.create-order", "laundry.action.transition-order", "laundry.action.cancel-order", "laundry.action.manage-settings",
  "laundry.field.student-directory", "laundry.field.student-identifiers", "laundry.field.order-details", "laundry.field.quota-financials",
]) assert.ok(laundryAdminPermissions.includes(permissionId as keyof typeof ROLE_PERMISSION_POLICIES), `${permissionId} can be customized per Admin account`);
const laundryLimitedActor = { role: "Admin", modulePermissions: {
  laundry: true,
  "laundry.tab.scan": false, "laundry.tab.orders": false, "laundry.tab.quotas": true,
  "laundry.tab.labels": false, "laundry.tab.history": false, "laundry.tab.settings": false,
  "laundry.field.student-directory": false, "laundry.field.student-identifiers": false,
  "laundry.field.order-details": false, "laundry.field.quota-financials": false,
} };
assert.deepEqual(getLaundryVisibleTabIds(laundryLimitedActor), ["quotas"], "Laundry account overrides expose only the selected tab");
assert.equal(isRolePermissionAllowed("Admin", "laundry.action.create-order", laundryLimitedActor.modulePermissions), false, "creating an order requires the student directory data permission");
assert.equal(isRolePermissionAllowed("Admin", "laundry.action.manage-settings", laundryLimitedActor.modulePermissions), false, "changing laundry settings requires quota financial data access");
assert.equal(isRolePermissionAllowed("Ustadz", "laundry.tab.orders", { "laundry.tab.orders": true }), false, "Laundry per-account controls cannot elevate Ustadz beyond the role ceiling");
const projectedLaundry = projectLaundrySnapshotForPermissions({
  timeZone: "Asia/Jakarta", period: "2026-11", settings: { monthlyQuotaKg: 20, excessRatePerKg: 15000, updatedAt: "2026-11-01T00:00:00Z" },
  students: [{ id: "student-1", name: "Santri Uji", nis: "NIS-001", room: "Kamar A" }],
  orders: [
    { id: "order-active", orderNumber: "LDY-001", studentId: "student-1", student: "Santri Uji", nis: "NIS-001", room: "Kamar A", weightKg: 3, pieces: 4, status: "received", receivedAt: "2026-11-01T00:00:00Z", collectedAt: null },
    { id: "order-old", orderNumber: "LDY-000", studentId: "student-1", student: "Santri Uji", nis: "NIS-001", room: "Kamar A", weightKg: 2, pieces: 2, status: "collected", receivedAt: "2026-10-01T00:00:00Z", collectedAt: "2026-10-02T00:00:00Z" },
  ],
  quotas: [{ id: "student-1", name: "Santri Uji", nis: "NIS-001", room: "Kamar A", monthlyQuotaKg: 20, usedKg: 23, remainingKg: 0, excessKg: 3, estimatedCharge: 45000 }],
}, laundryLimitedActor);
assert.equal(projectedLaundry.students.length, 0, "student roster is omitted when its data permission is denied");
assert.equal(projectedLaundry.orders.length, 0, "order rows from tabs the account cannot open are omitted");
assert.equal(projectedLaundry.settings, undefined, "settings are omitted when the settings tab is denied");
assert.equal(projectedLaundry.quotas[0].name, "Santri", "quota identity is generalized when directory access is denied");
assert.equal(projectedLaundry.quotas[0].estimatedCharge, null, "quota and financial values are removed when their data permission is denied");
const pegawaiLaundryActor = { role: "Pegawai", modulePermissions: {
  laundry: true,
  "laundry.tab.orders": true,
  "laundry.action.create-order": true,
  "laundry.field.student-directory": true,
  "laundry.field.student-identifiers": true,
  "laundry.field.order-details": true,
} };
assert.deepEqual(getLaundryVisibleTabIds(pegawaiLaundryActor), ["orders"], "Pegawai Laundry sees only the explicitly assigned orders tab");
assert.equal(isRolePermissionAllowed("Pegawai", "laundry.action.create-order", pegawaiLaundryActor.modulePermissions), true, "Pegawai can create an order when the tab and student directory are assigned");
assert.equal(isRolePermissionAllowed("Pegawai", "laundry.action.cancel-order", { ...pegawaiLaundryActor.modulePermissions, "laundry.action.cancel-order": true }), false, "Pegawai cannot cancel orders even with a crafted override");
const projectedPegawaiLaundry = projectLaundrySnapshotForPermissions({
  settings: { monthlyQuotaKg: 20, excessRatePerKg: 15000 },
  students: [{ id: "student-1", name: "Santri Uji", nis: "NIS-001", room: "Kamar A" }],
  orders: [{ id: "order-1", studentId: "student-1", student: "Santri Uji", nis: "NIS-001", room: "Kamar A", weightKg: 3, pieces: 4, status: "received", receivedAt: "2026-12-11T00:00:00Z" }],
  quotas: [{ id: "student-1", name: "Santri Uji", nis: "NIS-001", monthlyQuotaKg: 20, usedKg: 3, estimatedCharge: 0 }],
}, pegawaiLaundryActor);
assert.equal(projectedPegawaiLaundry.orders[0].nis, "NIS-001", "assigned laundry orders retain identifiers needed by the worker workflow");
assert.equal(projectedPegawaiLaundry.settings, undefined, "Laundry settings remain hidden from Pegawai");
assert.deepEqual(projectedPegawaiLaundry.quotas, [], "quota and financial views remain hidden from Pegawai");
assert.ok(apiSource.includes("projectLaundrySnapshotForPermissions"), "Laundry snapshot route projects data according to account permissions");
assert.ok(apiSource.includes('requireLaundryPermission(actor, "laundry.action.create-order")'), "Laundry create endpoint checks the account-level action permission");
assert.ok(apiSource.includes('requireLaundryPermission(actor, req.body?.status === "cancelled" ? "laundry.action.cancel-order"'), "Laundry status endpoint distinguishes cancellation from normal transitions");
assert.ok(apiSource.includes('requireLaundryPermission(actor, "laundry.action.manage-settings")'), "Laundry settings endpoint checks the account-level action permission");

for (const permissionId of [
  "alumni.tab.directory", "alumni.tab.tracer", "alumni.tab.community", "alumni.tab.donations",
  "alumni.action.record-graduation", "alumni.action.manage-tracer", "alumni.action.create-community-event", "alumni.action.transition-community-event",
  "alumni.field.directory", "alumni.field.eligible-students", "alumni.field.student-identifiers", "alumni.field.tracer-results",
  "alumni.field.tracer-identities", "alumni.field.community-events", "alumni.field.community-members",
]) assert.ok(getUserOverridableRolePermissionIds("Admin").includes(permissionId as keyof typeof ROLE_PERMISSION_POLICIES), `${permissionId} can be customized per Admin account`);
const alumniLimitedActor = { role: "Admin", modulePermissions: {
  alumni: true,
  "alumni.tab.directory": false, "alumni.tab.tracer": true, "alumni.tab.community": false, "alumni.tab.donations": true,
  "alumni.field.directory": false, "alumni.field.eligible-students": false, "alumni.field.student-identifiers": false,
  "alumni.field.tracer-results": true, "alumni.field.tracer-identities": false,
  "alumni.field.community-events": false, "alumni.field.community-members": false,
} };
assert.deepEqual(getAlumniVisibleTabIds(alumniLimitedActor), ["tracer", "donations"], "Alumni tabs follow account-level overrides");
assert.equal(isRolePermissionAllowed("Admin", "alumni.action.manage-tracer", alumniLimitedActor.modulePermissions), false, "Tracer edits require identity data and may not bypass a denied parent");
assert.equal(isRolePermissionAllowed("Ustadz", "alumni.tab.directory", { "alumni.tab.directory": true }), false, "Alumni overrides cannot elevate Ustadz beyond the role ceiling");
const projectedAlumni = projectAlumniSnapshotForPermissions({
  alumni: [{ id: "alumni-1", studentId: "student-1", name: "Alumni Uji", nis: "NIS-001", grade: "IX", graduationYear: 2026, graduatedAt: "2026-06-01" }],
  eligibleStudents: [{ id: "student-2", name: "Santri Uji", nis: "NIS-002", grade: "IX", status: "Active" }],
}, alumniLimitedActor);
assert.equal(projectedAlumni.alumni.length, 0, "alumni identities are omitted when directory access is denied");
assert.equal(projectedAlumni.eligibleStudents.length, 0, "eligible student identities are omitted when their field permission is denied");
const tracerRows = projectAlumniTracerSnapshotForPermissions({ responses: [{ id: "response-1", alumniProfileId: "alumni-1", surveyYear: 2026, activityStatus: "employed" }] }, alumniLimitedActor);
assert.equal(tracerRows.responses[0].alumniProfileId, "", "Tracer outcomes can be viewed without disclosing the associated alumni identity");
const hiddenEvents = projectAlumniCommunityEventsForPermissions({ events: [{ id: "event-1", title: "Reuni" }] }, alumniLimitedActor);
assert.deepEqual(hiddenEvents.events, [], "community details are omitted when their tab is denied");
assertRoutePermissions('app.get("/api/alumni"', ["getAlumniVisibleTabIds", "projectAlumniSnapshotForPermissions"]);
assertRoutePermissions('app.post("/api/alumni/graduations"', ["alumni.action.record-graduation"]);
assertRoutePermissions('app.get("/api/alumni/tracer"', ["alumni.tab.tracer", "projectAlumniTracerSnapshotForPermissions"]);
assertRoutePermissions('app.post("/api/alumni/tracer"', ["alumni.action.manage-tracer"]);
assertRoutePermissions('app.get("/api/alumni/events"', ["alumni.tab.community", "projectAlumniCommunityEventsForPermissions"]);
assertRoutePermissions('app.post("/api/alumni/events"', ["alumni.action.create-community-event"]);
assertRoutePermissions('app.post("/api/alumni/events/:eventId/status"', ["alumni.action.transition-community-event"]);

for (const permissionId of [
  "users.tab.directory", "users.action.create-account", "users.action.update-profile", "users.action.manage-access",
  "users.action.change-status", "users.action.reset-password", "users.action.invite-guardian", "users.field.account-identity",
  "users.field.account-email", "users.field.account-role", "users.field.account-status", "users.field.module-access",
  "users.field.organization-unit", "users.field.linked-student-identity", "users.field.linked-student-identifiers",
  "users.field.guardian-links", "users.field.security-status",
]) assert.ok(getUserOverridableRolePermissionIds("Admin").includes(permissionId as keyof typeof ROLE_PERMISSION_POLICIES), `${permissionId} can be customized per Admin account`);
const usersLimitedActor = { role: "Admin", modulePermissions: {
  users: true,
  "users.tab.directory": true,
  "users.field.account-identity": true,
  "users.field.account-email": false,
  "users.field.account-role": false,
  "users.field.account-status": true,
  "users.field.module-access": false,
  "users.field.organization-unit": false,
  "users.field.linked-student-identity": false,
  "users.field.linked-student-identifiers": false,
  "users.field.guardian-links": false,
  "users.field.security-status": false,
} };
assert.equal(hasUserManagementPermission(usersLimitedActor, "users.action.manage-access"), false, "User access management requires both role and module access fields");
assert.equal(hasUserManagementPermission({ role: "Ustadz", modulePermissions: { users: true, "users.action.create-account": true } }, "users.action.create-account"), false, "User-management permissions cannot elevate a staff role");
const projectedUser = projectUserManagementProfile({ uid: "user-1", name: "Admin Uji", email: "admin@example.invalid", role: "Admin", status: "active", modulePermissions: { finance: true }, linkedSantriId: "student-001", linkedSantriName: "Santri Uji", linkedSantriNis: "NIS-001", mustChangePassword: true }, usersLimitedActor);
assert.equal(projectedUser.name, "Admin Uji");
assert.equal(projectedUser.email, "", "email is omitted when its field permission is denied");
assert.equal(projectedUser.role, "", "role is omitted when its field permission is denied");
assert.deepEqual(projectedUser.modulePermissions, {}, "per-user module permissions are omitted when access-summary permission is denied");
assert.equal(projectedUser.linkedSantriName, null, "linked student names are omitted when their field permission is denied");
assert.equal(projectedUser.linkedSantriId, null, "linked student IDs are omitted when linked-student identifier permission is denied");
assert.equal(projectedUser.mustChangePassword, undefined, "security flags are omitted when their field permission is denied");
assert.ok(getUserOverridableRolePermissionIds("Admin").includes("donation.action.void-transactions"), "Admin accounts can separately limit financial reversal rights");
assert.equal(isRolePermissionAllowed("Admin", "donation.action.record-transactions", { "donation.field.donation-amounts": false }), false, "recording donations requires visible amount fields");
const donationAccess = getDonationReadAccess("Admin", {
  "donation.tab.overview": true,
  "donation.tab.campaigns": true,
  "donation.tab.transactions": false,
  "donation.tab.donors": false,
  "donation.tab.waqf": false,
  "donation.field.campaign-financials": false,
  "donation.field.donation-amounts": false,
});
const projectedDonation = projectDonationSnapshot({
  campaigns: [{ id: "campaign-1", title: "Beasiswa", target: 1000000, current: 250000, status: "active" }],
  donors: [{ id: "donor-1", name: "Donatur Uji", email: "donor@example.invalid", phone: "08123456789", lifetime: 250000 }],
  donations: [{ id: "donation-1", donorName: "Donatur Uji", amount: 250000, receipt_number: "KW-001", reference_note: "transfer", status: "confirmed" }],
  waqfAssets: [{ id: "asset-1", name: "Tanah", value: 10000000 }],
  summary: { totalConfirmed: 250000, waqfAssetValue: 10000000, monthly: [{ month: "2026-11", total: 250000 }] },
}, donationAccess);
assert.equal(projectedDonation.campaigns[0].target, 0, "campaign targets are not returned without campaign financial permission");
assert.equal(projectedDonation.campaigns[0].current, 0, "campaign realization is not returned without amount permission");
assert.equal(projectedDonation.donations.length, 0, "transactions are omitted when their tab is denied");
const hiddenDonationAmount = projectDonationSnapshot({
  donations: [{ amount: 123, amountExact: "123.45", status: "confirmed" }],
}, { ...donationAccess, transactions: true, donationAmounts: false });
assert.equal(hiddenDonationAmount.donations[0].amountExact, null, "exact amounts remain hidden without field permission");
const visibleDonationAmount = projectDonationSnapshot({
  donations: [{ amount: 123, amountExact: "123.45", status: "confirmed" }],
}, { ...donationAccess, transactions: true, donationAmounts: true });
assert.equal(visibleDonationAmount.donations[0].amountExact, "123.45");
assert.equal(projectedDonation.donors.length, 0, "donor contact records are omitted when the donor tab is denied");
assert.equal(projectedDonation.waqfAssets.length, 0, "waqf assets are omitted when their tab is denied");
const pegawaiDonationPermissions = {
  donation: true,
  "donation.tab.transactions": true,
  "donation.action.record-transactions": true,
  "donation.field.donor-identities": true,
  "donation.field.donation-amounts": true,
  "donation.field.transaction-notes": true,
  "donation.field.receipt-identifiers": true,
};
assert.equal(isRolePermissionAllowed("Pegawai", "donation.action.export-report", { ...pegawaiDonationPermissions, "donation.action.export-report": true }), false);
assert.equal(isRolePermissionAllowed("Admin", "donation.action.export-report", { "donation.field.donation-amounts": false }), false);
assert.equal(isRolePermissionAllowed("Pegawai", "donation.action.record-transactions", pegawaiDonationPermissions), true, "Pegawai ZIZWAF can record an assigned transaction with its required fields");
assert.equal(isRolePermissionAllowed("Pegawai", "donation.action.void-transactions", { ...pegawaiDonationPermissions, "donation.action.void-transactions": true }), false, "Pegawai cannot void a transaction even with a crafted override");
const pegawaiDonationAccess = getDonationReadAccess("Pegawai", pegawaiDonationPermissions);
const projectedPegawaiDonation = projectDonationSnapshot({
  donors: [{ id: "donor-1", name: "Donatur Uji", email: "donor@example.invalid", phone: "08123456789" }],
  donations: [{ id: "donation-1", donor_id: "donor-1", donorName: "Donatur Uji", campaignTitle: "Operasional", amount: 50000, receipt_number: "ZWF-001", reference_note: "UAT", status: "confirmed" }],
  waqfAssets: [{ id: "asset-1", name: "Tanah Wakaf", value: 10000000 }],
  summary: { totalConfirmed: 50000, donorCount: 1, waqfAssetValue: 10000000 },
}, pegawaiDonationAccess);
assert.deepEqual(projectedPegawaiDonation.donors, [], "transaction staff do not receive the donor-directory response");
assert.equal(projectedPegawaiDonation.donations[0].amount, 50000, "assigned donation transaction values remain available for receipt workflow");
assert.equal(projectedPegawaiDonation.donations[0].receipt_number, "ZWF-001");
assert.equal(projectedPegawaiDonation.donations[0].reference_note, "UAT");
assert.equal(projectedPegawaiDonation.waqfAssets.length, 0, "transaction staff do not receive waqf asset records");
assert.equal(projectedPegawaiDonation.summary.totalConfirmed, 0, "overview totals remain hidden when the overview permission is denied");
for (const permissionId of [
  "crm.tab.directory", "crm.tab.pipeline", "crm.tab.broadcast", "crm.tab.analytics",
  "crm.action.manage-contacts", "crm.action.record-interactions", "crm.action.preview-audience", "crm.action.send-broadcast",
  "crm.field.contact-identities", "crm.field.contact-channels", "crm.field.lifecycle-stage", "crm.field.marketing-consent",
  "crm.field.interaction-history", "crm.field.analytics-metrics", "crm.field.broadcast-audience",
]) assert.ok(getUserOverridableRolePermissionIds("Admin").includes(permissionId as keyof typeof ROLE_PERMISSION_POLICIES), `${permissionId} can be customized per Admin account`);
assert.equal(isRolePermissionAllowed("Admin", "crm.action.send-broadcast", { "crm.field.contact-channels": false }), false, "sending cannot be granted without access to the recipient channel");
assert.equal(isRolePermissionAllowed("Ustadz", "crm.tab.directory", { "crm.tab.directory": true }), false, "CRM permissions cannot raise Ustadz above the role ceiling");
const crmLimitedAccess = getCrmReadAccess("Admin", {
  "crm.tab.directory": true,
  "crm.field.contact-identities": true,
  "crm.field.contact-channels": false,
  "crm.field.lifecycle-stage": false,
  "crm.field.marketing-consent": false,
  "crm.field.interaction-history": false,
  "crm.tab.analytics": false,
  "crm.field.analytics-metrics": false,
});
assert.deepEqual(filterCrmContactsQuery({ search: "alamat@example.invalid", lifecycleStage: "active", contactType: "parent", cursor: "c1" }, crmLimitedAccess), {
  contactType: "parent", cursor: "c1",
}, "hidden channel and stage filters are removed before database lookup");
const projectedCrm = projectCrmContactsPage({
  contacts: [{ id: "contact-1", contactType: "parent", name: "Wali Uji", organizationName: "Pesantren Uji", email: "wali@example.invalid", phone: "08123456789", lifecycleStage: "active", marketingConsent: "granted", consentSource: "formulir", interactionCount: 4, lastInteractionAt: "2026-11-29T00:00:00Z" }],
  summary: { totalContacts: 1, openLeads: 2, interactionsLast30Days: 3, marketingConsentedContacts: 1 },
  nextCursor: "cursor",
}, crmLimitedAccess, "directory");
assert.equal(projectedCrm.contacts[0].name, "Wali Uji");
assert.equal(projectedCrm.contacts[0].email, "", "contact channels are stripped before the response is returned");
assert.equal(projectedCrm.contacts[0].phone, "", "phone numbers are stripped before the response is returned");
assert.equal(projectedCrm.contacts[0].lifecycleStage, "", "stage is stripped before the response is returned");
assert.equal(projectedCrm.contacts[0].marketingConsent, "unknown", "consent data is stripped before the response is returned");
assert.equal(projectedCrm.contacts[0].interactionCount, 0, "interaction counts are stripped before the response is returned");
assert.equal(projectedCrm.summary.totalContacts, 0, "analytics are omitted when the analytics permission is denied");
assertRoutePermissions('app.get("/api/crm/contacts"', ["requireCrmPermission(actor, `crm.tab.${view}`", "filterCrmContactsQuery", "projectCrmContactsPage"]);
assertRoutePermissions('app.get("/api/crm/contacts/:contactId/interactions"', ["crm.tab.directory", "crm.field.interaction-history", "projectCrmInteractionsPage"]);
assertRoutePermissions('app.post("/api/crm/broadcasts"', ["crm.action.preview-audience", "crm.action.send-broadcast"]);
for (const permissionId of [
  "marketplace.tab.storefront", "marketplace.tab.orders", "marketplace.tab.inventory", "marketplace.tab.analytics",
  "marketplace.action.manage-products", "marketplace.action.adjust-stock", "marketplace.action.create-order", "marketplace.action.transition-order",
  "marketplace.field.product-catalog", "marketplace.field.product-prices", "marketplace.field.stock-balances",
  "marketplace.field.order-identities", "marketplace.field.order-values", "marketplace.field.order-items",
  "marketplace.field.order-status", "marketplace.field.inventory-movements", "marketplace.field.analytics-metrics",
]) assert.ok(getUserOverridableRolePermissionIds("Admin").includes(permissionId as keyof typeof ROLE_PERMISSION_POLICIES), `${permissionId} can be customized per Admin account`);
assert.equal(isRolePermissionAllowed("Admin", "marketplace.action.create-order", { "marketplace.field.product-prices": false }), false, "order creation requires price visibility");
assert.equal(isRolePermissionAllowed("Ustadz", "marketplace.tab.orders", { "marketplace.tab.orders": true }), false, "marketplace permissions cannot elevate Ustadz above the role ceiling");
const marketplaceLimitedAccess = getMarketplaceReadAccess("Admin", {
  "marketplace.tab.orders": true,
  "marketplace.field.order-identities": false,
  "marketplace.field.order-values": false,
  "marketplace.field.order-items": true,
  "marketplace.field.order-status": true,
});
const projectedMarketplace = projectMarketplaceSnapshot({
  products: [{ id: "product-1", sku: "SKU-1", name: "Buku", category: "Kitab", price: 50000, stock: 12 }],
  orders: [{ id: "order-1", customer: "Wali Uji", type: "Parent", status: "pending", total: 50000, items: 1, lines: [{ id: "line-1", product_name_snapshot: "Buku", quantity: 1, unit_price: 50000, line_total: 50000 }] }],
  movements: [{ id: "movement-1", reason: "stok awal" }], productCategories: [],
}, marketplaceLimitedAccess, "orders");
assert.equal(projectedMarketplace.orders[0].customer, "", "buyer names are removed before the API response");
assert.equal(projectedMarketplace.orders[0].total, null, "order values are removed before the API response");
assert.equal(projectedMarketplace.orders[0].lines[0].unit_price, null, "item values are removed before the API response");
assert.equal(projectedMarketplace.orders[0].status, "pending", "order status remains available when its field permission is granted");
assert.deepEqual(projectedMarketplace.products, [], "non-view product data is omitted from order snapshots");
const marketplaceAnalyticsWithoutOrderStatus = projectMarketplaceSnapshot({
  products: [], productCategories: [], movements: [],
  orders: [{ status: "delivered", total: 100 }, { status: "delivered", total: 300 }, { status: "pending", total: 25 }],
}, getMarketplaceReadAccess("Admin", {
  "marketplace.tab.analytics": true,
  "marketplace.field.analytics-metrics": true,
  "marketplace.field.order-status": false,
  "marketplace.field.order-values": false,
}), "analytics");
assert.equal(marketplaceAnalyticsWithoutOrderStatus.analytics.completedOrders, null, "analytics does not disclose status-derived completed counts when status access is denied");
assert.equal(marketplaceAnalyticsWithoutOrderStatus.analytics.pendingOrders, null, "analytics does not disclose status-derived pending counts when status access is denied");
assert.equal(marketplaceAnalyticsWithoutOrderStatus.analytics.averageCompletedOrderValue, null, "average order value requires access to both order status and order values");
assert.equal(marketplaceAnalyticsWithoutOrderStatus.analytics.dailyOrderDateComparison, null, "daily order comparison is hidden without order-status permission");
const marketplaceAnalyticsWithoutStatusButWithValues = projectMarketplaceSnapshot({
  products: [], productCategories: [], movements: [],
  orders: [{ status: "delivered", total: 100 }, { status: "pending", total: 25 }],
}, getMarketplaceReadAccess("Admin", {
  "marketplace.tab.analytics": true,
  "marketplace.field.analytics-metrics": true,
  "marketplace.field.order-status": false,
  "marketplace.field.order-values": true,
}), "analytics");
assert.equal(marketplaceAnalyticsWithoutStatusButWithValues.analytics.completedOrderValue, null, "completed order totals require permission to read order status as well as values");
assert.equal(marketplaceAnalyticsWithoutStatusButWithValues.analytics.averageCompletedOrderValue, null, "average completed order value cannot infer completion status without permission");
assert.equal(marketplaceAnalyticsWithoutStatusButWithValues.analytics.salesByCategory, null, "category sales cannot disclose status-derived metrics without status permission");
const marketplaceAnalytics = projectMarketplaceSnapshot({
  products: [], productCategories: [], movements: [],
  orders: [
    { id: "delivered-a", status: "delivered", total: 100, lines: [{ product_category_code_snapshot: "SERAGAM", product_category_name_snapshot: "Seragam", quantity: 2, line_total: 100 }] },
    { id: "delivered-b", status: "delivered", total: 300, lines: [{ product_category_code_snapshot: "SERAGAM", product_category_name_snapshot: "Seragam", quantity: 3, line_total: 300 }] },
    { id: "pending-c", status: "pending", total: 25, lines: [{ product_category_code_snapshot: "BUKU", product_category_name_snapshot: "Buku", quantity: 1, line_total: 25 }] },
  ],
}, getMarketplaceReadAccess("Admin", {
  "marketplace.tab.analytics": true,
  "marketplace.field.analytics-metrics": true,
  "marketplace.field.order-status": true,
  "marketplace.field.order-values": true,
}), "analytics");
assert.equal(marketplaceAnalytics.analytics.completedOrders, 2, "analytics counts completed marketplace orders");
assert.equal(marketplaceAnalytics.analytics.completedOrderValue, 400, "analytics sums only completed marketplace order values");
assert.equal(marketplaceAnalytics.analytics.averageCompletedOrderValue, 200, "analytics calculates average value only from completed orders");
assert.deepEqual(marketplaceAnalytics.analytics.salesByCategory, [{ categoryCode: "SERAGAM", categoryName: "Seragam", units: 5, total: 400, orderCount: 2 }], "category sales use delivered order item snapshots only");
const marketplaceDailyAnalytics = projectMarketplaceSnapshot({
  products: [], productCategories: [], movements: [],
  orders: [
    { id: "current-start", status: "delivered", total: 100, date: "2026-12-21T17:00:00.000Z" },
    { id: "current-end", status: "delivered", total: 300, date: "2026-12-27T18:00:00.000Z" },
    { id: "previous-end", status: "delivered", total: 200, date: "2026-12-21T16:59:00.000Z" },
    { id: "unknown-import-date", status: "delivered", total: 999999, date: "2026-12-25T12:00:00.000Z", legacy_date_known: false },
    { id: "not-complete", status: "pending", total: 500, date: "2026-12-26T12:00:00.000Z" },
  ],
}, getMarketplaceReadAccess("Admin", {
  "marketplace.tab.analytics": true,
  "marketplace.field.analytics-metrics": true,
  "marketplace.field.order-status": true,
  "marketplace.field.order-values": true,
}), "analytics", "2026-12-28", "Asia/Jakarta");
const marketplaceDailyComparison = marketplaceDailyAnalytics.analytics?.dailyOrderDateComparison;
assert.ok(marketplaceDailyComparison, "daily comparison is available when status and analytics permissions are granted");
assert.equal(marketplaceDailyComparison.currentStart, "2026-12-22", "current seven-day window starts in the tenant calendar");
assert.equal(marketplaceDailyComparison.previousStart, "2026-12-15", "previous seven-day window starts at the matching prior period");
assert.deepEqual(marketplaceDailyComparison.current,
  { orderCount: 2, orderValue: 400 }, "tenant-local current window includes only delivered orders with known dates");
assert.deepEqual(marketplaceDailyComparison.previous,
  { orderCount: 1, orderValue: 200 }, "previous window includes the delivered order just before the current window");
assert.equal(marketplaceDailyComparison.currentDaily.length, 7, "daily comparison always returns seven calendar dates");
assert.deepEqual(marketplaceDailyComparison.currentDaily.map((item) => item.orderCount), [1, 0, 0, 0, 0, 0, 1], "daily chart follows tenant-local calendar days");
const marketplaceDailyAnalyticsWithoutValues = projectMarketplaceSnapshot({
  products: [], productCategories: [], movements: [],
  orders: [{ status: "delivered", total: 700, date: "2026-12-27T18:00:00.000Z" }],
}, getMarketplaceReadAccess("Admin", {
  "marketplace.tab.analytics": true,
  "marketplace.field.analytics-metrics": true,
  "marketplace.field.order-status": true,
  "marketplace.field.order-values": false,
}), "analytics", "2026-12-28", "Asia/Jakarta");
const marketplaceDailyComparisonWithoutValues = marketplaceDailyAnalyticsWithoutValues.analytics?.dailyOrderDateComparison;
assert.ok(marketplaceDailyComparisonWithoutValues, "order counts are available without value permission");
assert.deepEqual(marketplaceDailyComparisonWithoutValues.current,
  { orderCount: 1, orderValue: null }, "order counts stay available while amounts remain hidden without value permission");
const marketplaceAnalyticsWithoutOrderItems = projectMarketplaceSnapshot({
  products: [], productCategories: [], movements: [],
  orders: [{ id: "delivered-a", status: "delivered", total: 100, lines: [{ product_category_code_snapshot: "SERAGAM", product_category_name_snapshot: "Seragam", quantity: 2, line_total: 100 }] }],
}, getMarketplaceReadAccess("Admin", {
  "marketplace.tab.analytics": true,
  "marketplace.field.analytics-metrics": true,
  "marketplace.field.order-status": true,
  "marketplace.field.order-values": true,
  "marketplace.field.order-items": false,
}), "analytics");
assert.equal(marketplaceAnalyticsWithoutOrderItems.analytics.salesByCategory, null, "category sales require item permission");
const marketplaceAnalyticsEmpty = projectMarketplaceSnapshot({ products: [], productCategories: [], movements: [], orders: [] }, getMarketplaceReadAccess("Admin", {
  "marketplace.tab.analytics": true,
  "marketplace.field.analytics-metrics": true,
  "marketplace.field.order-status": true,
  "marketplace.field.order-values": true,
}), "analytics");
assert.equal(marketplaceAnalyticsEmpty.analytics.averageCompletedOrderValue, null, "analytics does not invent an average before completed orders exist");
assert.deepEqual(marketplaceAnalyticsEmpty.analytics.salesByCategory, [], "analytics returns an empty category report when there are no completed orders");
const marketplaceWithoutCatalog = projectMarketplaceSnapshot({ products: [], productCategories: [{ id: "secret-category" }] }, {
  ...marketplaceLimitedAccess,
  orders: false,
  storefront: true,
  inventory: false,
  productCatalog: false,
}, "storefront");
assert.deepEqual(marketplaceWithoutCatalog.productCategories, [], "category references are hidden with the product catalog permission");
assertRoutePermissions('app.get("/api/marketplace/snapshot"', ["marketplace.tab.${view}", "getMarketplaceReadAccess", "projectMarketplaceSnapshot"]);
assertRoutePermissions('app.post("/api/marketplace/products"', ["marketplace.action.manage-products"]);
assertRoutePermissions('app.post("/api/marketplace/stock-adjustments"', ["marketplace.action.adjust-stock"]);
assertRoutePermissions('app.post("/api/marketplace/orders"', ["marketplace.action.create-order"]);
assertRoutePermissions('app.patch("/api/marketplace/orders/:orderId/status"', ["marketplace.action.transition-order"]);
assertRoutePermissions('app.get("/api/master-data/references"', ["requireReferenceDomainRuntimeEnabled(domain)", "marketplace.field.product-catalog"]);
assertRoutePermissions('app.put("/api/master-data/references/:domain/:referenceId"', ["loadReferenceCatalogAdmin"]);
assertRoutePermissions('app.post("/api/master-data/references/:domain"', ["loadReferenceCatalogAdmin"]);
assert.ok(apiSource.includes("marketplace_product_category: marketplaceRuntimeEnabled"), "Marketplace category references follow Marketplace runtime availability, not the Data Induk flag");
assertRoutePermissions('app.get("/api/users/guardian-candidates"', ["users.field.guardian-links"]);
assertRoutePermissions('app.post("/api/users/guardian-invitations"', ["users.action.invite-guardian"]);
assertRoutePermissions('app.get("/api/users/organization-units"', ["users.field.organization-unit"]);
assertRoutePermissions('app.get("/api/users"', ["users.tab.directory", "projectUserManagementProfile"]);
assertRoutePermissions('app.post("/api/users"', ["users.action.create-account", "users.action.manage-access"]);
assertRoutePermissions('app.patch("/api/users/:uid"', ["users.action.update-profile", "users.action.change-status", "users.action.manage-access"]);
assertRoutePermissions('app.post("/api/users/:uid/reset-password"', ["users.action.reset-password"]);
assertRoutePermissions('app.get("/api/donation/snapshot"', ["getDonationReadAccess", "projectDonationSnapshot"]);
assertRoutePermissions('app.post("/api/donation/campaigns"', ["donation.action.manage-campaigns"]);
assertRoutePermissions('app.post("/api/donation/donors"', ["donation.action.manage-donors", "donation.field.donor-contact"]);
assertRoutePermissions('app.post("/api/donation/waqf-assets"', ["donation.action.manage-waqf-assets"]);
assertRoutePermissions('app.post("/api/donation/transactions"', ["donation.action.record-transactions"]);
assertRoutePermissions('app.patch("/api/donation/transactions/:donationId/void"', ["donation.action.void-transactions"]);

// Dashboard, Multi-Unit, and Finance Budget permissions are enforced on the
// server and the JSON projections remove fields outside the selected grants.
for (const permissionId of [
  "dashboard.tab.overview", "dashboard.field.admissions-summary", "dashboard.field.student-summary",
  "dashboard.field.finance-summary", "dashboard.field.operational-signals",
  "dashboard.action.export-summary",
  "intelligence.tab.executive", "intelligence.tab.predictive", "intelligence.tab.tahfidz-ai",
  "intelligence.tab.warehouse", "intelligence.tab.knowledge", "intelligence.field.operational-metrics",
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
const roleCeilingMigration = readFileSync("supabase/migrations/20271010000000_counseling_module_role_ceiling.sql", "utf8");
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
const pegawaiRbacMigration = readFileSync("supabase/migrations/20270925000000_communication_ticket_assignment.sql", "utf8");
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
    ["counseling", "Pendampingan dan Konseling", "Akademik"],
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

const sidebarItemIds = MENU_GROUPS.flatMap(group => group.items.map(item => item.id));
assert.equal(new Set(sidebarItemIds).size, sidebarItemIds.length, "sidebar modules have one navigation entry each");
const operationsItems = MENU_GROUPS.find(group => group.label === "Operations")?.items || [];
assert.deepEqual(operationsItems.map(item => [item.id, item.label]), [
  ["finance", "Finance"], ["erp", "Accounting"], ["communication", "Communications"],
  ["healthcare", "Clinic"], ["cooperative", "Canteen"], ["laundry", "Laundry"],
  ["ga-kitchen", "Kitchen"], ["ga-fleet", "Fleet & Logistics"],
], "Finance precedes Accounting, and Kitchen/Fleet are Operations modules alongside Clinic, Canteen, and Laundry");
assert.ok(MENU_GROUPS.find(group => group.label === "Resource Management")?.items.some(item =>
  item.id === "ga" && item.label === "Facilities"), "Facilities stays under Resource Management");

const financeNavigation = buildFinanceNavigationSections({
  financeTabs: [
    { id: "gateway", label: "Gateway Pembayaran" }, { id: "bills", label: "Tagihan" },
    { id: "expenses", label: "Pengeluaran" }, { id: "ledger", label: "Buku Besar" },
  ],
  billSections: [
    { id: "bills", label: "Daftar Tagihan" }, { id: "cashier", label: "Loket Pembayaran" },
    { id: "waivers", label: "Pembebasan Tagihan" }, { id: "aging", label: "Laporan Umur Tagihan" },
    { id: "discounts", label: "Laporan Potongan dan Beasiswa" },
    { id: "student-statement", label: "Mutasi Tagihan per Santri" }, { id: "reminders", label: "Pengingat Tagihan" },
  ],
  canShowCollections: true,
  isAdmin: true,
});
assert.deepEqual(financeNavigation.map(({ id, group }) => [id, group]), [
  ["bills", "Tagihan"], ["waivers", "Tagihan"], ["reminders", "Tagihan"],
  ["cashier", "Pembayaran"], ["expenses", "Pengeluaran"],
  ["ledger", "Buku & Rekonsiliasi"], ["aging", "Laporan"], ["discounts", "Laporan"],
  ["student-statement", "Laporan"], ["collections", "Laporan"], ["references", "Pengaturan"],
], "Finance hides the excluded payment gateway while grouping the real billing sections in product order");
const limitedFinanceNavigation = buildFinanceNavigationSections({
  financeTabs: [{ id: "bills", label: "Tagihan" }], billSections: [{ id: "bills", label: "Daftar Tagihan" }],
  canShowCollections: false, isAdmin: false,
});
assert.deepEqual(limitedFinanceNavigation.map(({ id, group }) => [id, group]), [["bills", "Tagihan"]],
  "hidden Finance reports and settings are not added to navigation without their gates");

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

async function verifyCounselingDownloadAuditIds() {
  const previousFetch = globalThis.fetch;
  const previousSupabaseUrl = process.env.SUPABASE_URL;
  const previousSupabaseSecretKey = process.env.SUPABASE_SECRET_KEY;
  const tenantId = "e9100000-0000-4000-8000-000000000001";
  const sessionId = "e9100000-0000-4000-8000-000000000301";
  const attachmentId = "e9100000-0000-4000-8000-000000000431";
  const requestBodies: Array<Record<string, unknown>> = [];
  try {
    process.env.SUPABASE_URL = "https://supabase.test.invalid";
    process.env.SUPABASE_SECRET_KEY = "sb_secret_synthetic_test_key";
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      assert.match(String(input), /^https:\/\/supabase\.test\.invalid\/rest\/v1\/rpc\/read_boarding_counseling_attachment$/);
      requestBodies.push(JSON.parse(String(init?.body || "{}")) as Record<string, unknown>);
      return Response.json([{
        content_type: "application/pdf",
        file_size: 1,
        ciphertext_size: 0,
        ciphertext_sha256: "f".repeat(64),
        storage_path: `${tenantId}/${sessionId}/${attachmentId}.enc`,
      }]);
    }) as typeof fetch;
    const actor = { uid: "e9100000-0000-4000-8000-000000000011", tenantId, role: "Admin" };
    for (let attempt = 0; attempt < 2; attempt++) {
      await assert.rejects(
        readSupabaseBoardingCounselingAttachment(actor, sessionId, attachmentId),
        /Metadata lampiran tersimpan tidak valid/,
        "synthetic invalid metadata stops before the storage download",
      );
    }
    assert.equal(requestBodies.length, 2, "both synthetic calls reached only the mocked RPC");
    const firstId = requestBodies[0].p_client_request_id;
    const secondId = requestBodies[1].p_client_request_id;
    assert.match(String(firstId), /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
      "the first download audit ID is a server-generated UUID");
    assert.match(String(secondId), /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
      "the second download audit ID is a server-generated UUID");
    assert.notEqual(firstId, secondId, "separate download attempts cannot reuse the audit id");
  } finally {
    globalThis.fetch = previousFetch;
    if (previousSupabaseUrl === undefined) delete process.env.SUPABASE_URL;
    else process.env.SUPABASE_URL = previousSupabaseUrl;
    if (previousSupabaseSecretKey === undefined) delete process.env.SUPABASE_SECRET_KEY;
    else process.env.SUPABASE_SECRET_KEY = previousSupabaseSecretKey;
  }
}

void verifyCounselingDownloadAuditIds().then(() => {
  console.log("RBAC role ceiling, izin tab/tindakan/kolom, batas pemberian modul, Dokumen Digital, sesi profil ditolak, serta enkripsi dan akses konseling lulus.");
}).catch(error => {
  console.error(error);
  process.exitCode = 1;
});
