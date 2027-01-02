import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildRehearsalManifest, classifyVersions, assertManifestMatches } from './plan-ptsas-cutover-rehearsal.mjs';

const pinned = JSON.parse(readFileSync('scripts/fixtures/ptsas-cutover-rehearsal-2027-01-02-r136.json', 'utf8'));
const actual = buildRehearsalManifest();
const mismatchedKeys = Object.keys(actual).filter(key => JSON.stringify(actual[key]) !== JSON.stringify(pinned[key]));
if (mismatchedKeys.length > 0) {
  console.error('PTSAS rehearsal manifest mismatch keys:', mismatchedKeys.join(', '));
  for (const key of mismatchedKeys) {
    if (key === 'pending_in_source_order') {
      const index = actual[key].findIndex((record, i) => JSON.stringify(record) !== JSON.stringify(pinned[key][i]));
      console.error('First pending mismatch:', index, { actual: actual[key][index], pinned: pinned[key][index] });
    } else if (key === 'rehearsal_inputs') {
      const diffs = actual[key].filter((record, i) => JSON.stringify(record) !== JSON.stringify(pinned[key][i]));
      console.error('Rehearsal input mismatches:', diffs.map(record => ({
        file: record.file,
        actual: record.sha256,
        pinned: pinned[key].find(item => item.file === record.file)?.sha256,
      })));
    } else {
      console.error(key, { actual: actual[key], pinned: pinned[key] });
    }
  }
}
assertManifestMatches(actual, pinned);
const approvedPendingSourceRevisions = new Set([
  '20270815000000', '20270817000000', '20270908000000', '20270914000000', '20270922000000', '20271010000000',
]);
const observedPendingSourceRevisions = new Set();
function assertHistoricalPendingRecords(prefix, historicalRecords, approvedRevisions = approvedPendingSourceRevisions, trackedRevisions = approvedRevisions) {
  assert.equal(prefix.length, historicalRecords.length);
  for (let index = 0; index < prefix.length; index += 1) {
    const now = prefix[index];
    const then = historicalRecords[index];
    if (approvedRevisions.has(now.version)) {
      assert.equal(now.version, then.version);
      assert.equal(now.file, then.file);
      assert.notEqual(now.sha256, then.sha256, `approved migration revision ${now.version} must remain visible`);
      if (trackedRevisions.has(now.version)) observedPendingSourceRevisions.add(now.version);
    } else {
      assert.deepEqual(now, then);
    }
  }
}
function assertHistoricalPendingPrefix(current, historical) {
  assertHistoricalPendingRecords(
    current.pending_in_source_order.slice(0, historical.pending_count),
    historical.pending_in_source_order,
  );
}
const previous = JSON.parse(readFileSync('scripts/fixtures/ptsas-cutover-rehearsal-2026-12-15.json', 'utf8'));
assertHistoricalPendingPrefix(actual, previous);
const priorRehearsal = JSON.parse(readFileSync('scripts/fixtures/ptsas-cutover-rehearsal-2026-12-26-r121.json', 'utf8'));
assertHistoricalPendingRecords(
  actual.pending_in_source_order.slice(0, priorRehearsal.pending_count),
  priorRehearsal.pending_in_source_order,
  new Set(['20270908000000', '20270914000000']),
);
assert.equal(actual.baseline_versions_sha256, previous.baseline_versions_sha256);
assert.deepEqual(actual.historical_statement_exceptions, previous.historical_statement_exceptions);
assert.equal(actual.baseline_count, 100);
const previousCurrent = JSON.parse(readFileSync('scripts/fixtures/ptsas-cutover-rehearsal-2026-12-29-r127.json', 'utf8'));
assert.equal(actual.pending_count, previousCurrent.pending_count + 18);
assertHistoricalPendingRecords(
  actual.pending_in_source_order.slice(0, previousCurrent.pending_count),
  previousCurrent.pending_in_source_order,
  new Set(['20270922000000']),
);
assert.deepEqual(actual.pending_in_source_order.slice(-18).map(item => item.file), [
  '20270923000000_marketplace_public_storefront.sql',
  '20270924000000_users_monthly_access_review.sql',
  '20270925000000_communication_ticket_assignment.sql',
  '20270926000000_healthcare_growth_dental_assessments.sql',
  '20270927000000_counseling_interest_assessments.sql',
  '20270928000000_counseling_assessment_choice_validation.sql',
  '20270929000000_boarding_counseling_program_services.sql',
  '20270930000000_boarding_counseling_service_student_field_permission.sql',
  '20271001000000_boarding_counseling_appointment_requests.sql',
  '20271002000000_boarding_counseling_appointment_list_scope_fix.sql',
  '20271003000000_boarding_counseling_appointment_cancel_scope_fix.sql',
  '20271004000000_boarding_counseling_case_lifecycle.sql',
  '20271005000000_boarding_counseling_workload_report.sql',
  '20271006000000_boarding_counseling_service_kinds.sql',
  '20271007000000_counseling_mediation_bap.sql',
  '20271008000000_xendit_bsi_virtual_account.sql',
  '20271009000000_counseling_assessments_require_active_students.sql',
  '20271010000000_counseling_module_role_ceiling.sql',
]);
const previousPinnedCurrent = JSON.parse(readFileSync('scripts/fixtures/ptsas-cutover-rehearsal-2027-01-02-r135.json', 'utf8'));
assert.equal(pinned.pending_count, previousPinnedCurrent.pending_count);
assertHistoricalPendingRecords(
  pinned.pending_in_source_order,
  previousPinnedCurrent.pending_in_source_order,
  new Set(['20271010000000']),
);
assert.equal(pinned.pending_in_source_order.at(-1).file, '20271010000000_counseling_module_role_ceiling.sql');
const previousPinned = JSON.parse(readFileSync('scripts/fixtures/ptsas-cutover-rehearsal-2026-12-31-r130.json', 'utf8'));
// r130 captured an intermediate guard scanner; r131 restores the exact source guard from the earlier baseline.
assert.equal(pinned.pending_count, previousPinned.pending_count + 17);
assertHistoricalPendingRecords(pinned.pending_in_source_order.slice(0, previousPinned.pending_count), previousPinned.pending_in_source_order, new Set(['20270412000000']), new Set());
assert.deepEqual(pinned.pending_in_source_order.slice(-17).map(item => item.file), [
  '20270924000000_users_monthly_access_review.sql',
  '20270925000000_communication_ticket_assignment.sql',
  '20270926000000_healthcare_growth_dental_assessments.sql',
  '20270927000000_counseling_interest_assessments.sql',
  '20270928000000_counseling_assessment_choice_validation.sql',
  '20270929000000_boarding_counseling_program_services.sql',
  '20270930000000_boarding_counseling_service_student_field_permission.sql',
  '20271001000000_boarding_counseling_appointment_requests.sql',
  '20271002000000_boarding_counseling_appointment_list_scope_fix.sql',
  '20271003000000_boarding_counseling_appointment_cancel_scope_fix.sql',
  '20271004000000_boarding_counseling_case_lifecycle.sql',
  '20271005000000_boarding_counseling_workload_report.sql',
  '20271006000000_boarding_counseling_service_kinds.sql',
  '20271007000000_counseling_mediation_bap.sql',
  '20271008000000_xendit_bsi_virtual_account.sql',
  '20271009000000_counseling_assessments_require_active_students.sql',
  '20271010000000_counseling_module_role_ceiling.sql',
]);
const prior = JSON.parse(readFileSync('scripts/fixtures/ptsas-cutover-rehearsal-2026-12-21-r92.json', 'utf8'));
assertHistoricalPendingPrefix(actual, prior);
const walletRelease = JSON.parse(readFileSync('scripts/fixtures/ptsas-cutover-rehearsal-2026-12-21-r97.json', 'utf8'));
assert.equal(walletRelease.pending_count, prior.pending_count + 6);
assert.deepEqual(actual.pending_in_source_order.slice(prior.pending_count, prior.pending_count + 4).map(item => item.file), [
  '20270815000000_separate_kitchen_consumables.sql', '20270816000000_printable_card_custom_artwork.sql',
  '20270817000000_kitchen_inventory_categories.sql', '20270818000000_document_letter_published_letterhead.sql',
]);
const previousRelease = JSON.parse(readFileSync('scripts/fixtures/ptsas-cutover-rehearsal-2026-12-21-r93.json', 'utf8'));
assertHistoricalPendingPrefix(actual, previousRelease);
const lastRelease = JSON.parse(readFileSync('scripts/fixtures/ptsas-cutover-rehearsal-2026-12-21-r94.json', 'utf8'));
assertHistoricalPendingPrefix(actual, lastRelease);
assert.equal(walletRelease.pending_count, lastRelease.pending_count + 3);
assert.equal(actual.pending_in_source_order[lastRelease.pending_count].file, '20270818000000_document_letter_published_letterhead.sql');
const cardRelease = JSON.parse(readFileSync('scripts/fixtures/ptsas-cutover-rehearsal-2026-12-21-r95.json', 'utf8'));
assertHistoricalPendingPrefix(actual, cardRelease);
assert.equal(walletRelease.pending_count, cardRelease.pending_count + 2);
assert.equal(actual.pending_in_source_order[cardRelease.pending_count].file, '20270819000000_printable_card_design_library.sql');
const designRelease = JSON.parse(readFileSync('scripts/fixtures/ptsas-cutover-rehearsal-2026-12-21-r96.json', 'utf8'));
assertHistoricalPendingPrefix(actual, designRelease);
assert.equal(walletRelease.pending_count, designRelease.pending_count + 1);
assert.equal(actual.pending_in_source_order[designRelease.pending_count].file, '20270820000000_wallet_card_designs.sql');
assertHistoricalPendingPrefix(actual, walletRelease);
const dashboardRelease = JSON.parse(readFileSync('scripts/fixtures/ptsas-cutover-rehearsal-2026-12-21-r98.json', 'utf8'));
assert.equal(dashboardRelease.pending_count, walletRelease.pending_count + 1);
assert.equal(dashboardRelease.pending_in_source_order.at(-1).file, '20270821000000_dashboard_widget_preferences.sql');
assertHistoricalPendingPrefix(actual, dashboardRelease);
const privacyRelease = JSON.parse(readFileSync('scripts/fixtures/ptsas-cutover-rehearsal-2026-12-21-r99.json', 'utf8'));
assert.equal(privacyRelease.pending_count, dashboardRelease.pending_count + 1);
assertHistoricalPendingPrefix(actual, privacyRelease);
assert.equal(privacyRelease.pending_in_source_order.at(-1).file, '20270822000000_communication_privacy_requests.sql');
const fleetRelease = JSON.parse(readFileSync('scripts/fixtures/ptsas-cutover-rehearsal-2026-12-21-r100.json', 'utf8'));
assert.equal(fleetRelease.pending_count, privacyRelease.pending_count + 1);
assertHistoricalPendingPrefix(actual, fleetRelease);
assert.equal(fleetRelease.pending_in_source_order.at(-1).file, '20270823000000_fleet_scoped_asset_actions.sql');
const academicRelease = JSON.parse(readFileSync('scripts/fixtures/ptsas-cutover-rehearsal-2026-12-21-r101.json', 'utf8'));
assert.equal(academicRelease.pending_count, fleetRelease.pending_count + 1);
assertHistoricalPendingPrefix(actual, academicRelease);
assert.equal(academicRelease.pending_in_source_order.at(-1).file, '20270824000000_academic_report_print_layout.sql');
const billingRelease = JSON.parse(readFileSync('scripts/fixtures/ptsas-cutover-rehearsal-2026-12-21-r102.json', 'utf8'));
assert.equal(billingRelease.pending_count, academicRelease.pending_count + 1);
assert.equal(billingRelease.pending_in_source_order.at(-1).file, '20270825000000_bill_email_delivery_status.sql');
assertHistoricalPendingPrefix(actual, billingRelease);
const diagnosticsRelease = JSON.parse(readFileSync('scripts/fixtures/ptsas-cutover-rehearsal-2026-12-21-r103.json', 'utf8'));
assert.equal(diagnosticsRelease.pending_count, billingRelease.pending_count + 1);
assert.equal(diagnosticsRelease.pending_in_source_order.at(-1).file, '20270826000000_accounting_report_mapping_diagnostics.sql');
assertHistoricalPendingPrefix(actual, diagnosticsRelease);
const kitchenRelease = JSON.parse(readFileSync('scripts/fixtures/ptsas-cutover-rehearsal-2026-12-21-r104.json', 'utf8'));
assert.equal(kitchenRelease.pending_count, diagnosticsRelease.pending_count + 1);
assert.equal(kitchenRelease.pending_in_source_order.at(-1).file, '20270827000000_kitchen_actual_production.sql');
assertHistoricalPendingPrefix(actual, kitchenRelease);
const workspaceRelease = JSON.parse(readFileSync('scripts/fixtures/ptsas-cutover-rehearsal-2026-12-23-r105.json', 'utf8'));
assert.equal(workspaceRelease.pending_count, kitchenRelease.pending_count + 1);
assert.equal(workspaceRelease.pending_in_source_order.at(-1).file, '20270828000000_academic_report_workspace_paging.sql');
assertHistoricalPendingPrefix(actual, workspaceRelease);
const journalRelease = JSON.parse(readFileSync('scripts/fixtures/ptsas-cutover-rehearsal-2026-12-23-r106.json', 'utf8'));
assert.equal(journalRelease.pending_count, workspaceRelease.pending_count + 1);
assert.equal(journalRelease.pending_in_source_order.at(-1).file, '20270829000000_accounting_journal_pagination.sql');
assertHistoricalPendingPrefix(actual, journalRelease);
const donationRelease = JSON.parse(readFileSync('scripts/fixtures/ptsas-cutover-rehearsal-2026-12-23-r107.json', 'utf8'));
assert.equal(donationRelease.pending_count, journalRelease.pending_count + 1);
assertHistoricalPendingPrefix(actual, donationRelease);
assert.equal(actual.pending_in_source_order[donationRelease.pending_count].file, '20270831000000_accounting_fixed_asset_report_pages.sql');
const assetRelease = JSON.parse(readFileSync('scripts/fixtures/ptsas-cutover-rehearsal-2026-12-23-r108.json', 'utf8'));
assertHistoricalPendingPrefix(actual, assetRelease);
assert.equal(actual.pending_in_source_order[assetRelease.pending_count].file, '20270901000000_accounting_restricted_fund_report_pages.sql');
const fundRelease = JSON.parse(readFileSync('scripts/fixtures/ptsas-cutover-rehearsal-2026-12-23-r109.json', 'utf8'));
assert.equal(fundRelease.pending_count, donationRelease.pending_count + 2);
assertHistoricalPendingPrefix(actual, fundRelease);
const revisionRelease = JSON.parse(readFileSync('scripts/fixtures/ptsas-cutover-rehearsal-2026-12-23-r110.json', 'utf8'));
assert.equal(revisionRelease.pending_count, fundRelease.pending_count + 1);
assert.equal(revisionRelease.pending_count, assetRelease.pending_count + 2);
assertHistoricalPendingPrefix(actual, revisionRelease);
const releasePages = JSON.parse(readFileSync('scripts/fixtures/ptsas-cutover-rehearsal-2026-12-23-r111.json', 'utf8'));
assert.equal(releasePages.pending_count, revisionRelease.pending_count + 1);
assertHistoricalPendingPrefix(actual, releasePages);
const billingPages = JSON.parse(readFileSync('scripts/fixtures/ptsas-cutover-rehearsal-2026-12-23-r112.json', 'utf8'));
assert.equal(billingPages.pending_count, releasePages.pending_count + 1);
assert.equal(billingPages.pending_in_source_order.at(-1).file, '20270904000000_finance_bill_portal_reminders.sql');
assertHistoricalPendingPrefix(actual, billingPages);
const fleetTrips = JSON.parse(readFileSync('scripts/fixtures/ptsas-cutover-rehearsal-2026-12-23-r113.json', 'utf8'));
assert.equal(fleetTrips.pending_count, billingPages.pending_count + 1);
assert.equal(fleetTrips.pending_in_source_order.at(-1).file, '20270905000000_ga_fleet_trip_register.sql');
assertHistoricalPendingPrefix(actual, fleetTrips);
const procurementAccounting = JSON.parse(readFileSync('scripts/fixtures/ptsas-cutover-rehearsal-2026-12-24-r115.json', 'utf8'));
assert.equal(procurementAccounting.pending_count, fleetTrips.pending_count + 3);
assert.deepEqual(procurementAccounting.pending_in_source_order.slice(0, fleetTrips.pending_count), fleetTrips.pending_in_source_order);
assert.equal(procurementAccounting.pending_in_source_order.at(-1).file, '20270907000000_accounting_payable_procurement_link.sql');
assertHistoricalPendingPrefix(actual, procurementAccounting);
const facilitiesInventory = JSON.parse(readFileSync('scripts/fixtures/ptsas-cutover-rehearsal-2026-12-25-r116.json', 'utf8'));
assert.equal(facilitiesInventory.pending_count, procurementAccounting.pending_count + 1);
assert.deepEqual(facilitiesInventory.pending_in_source_order.slice(0, procurementAccounting.pending_count), procurementAccounting.pending_in_source_order);
assert.equal(facilitiesInventory.pending_in_source_order.at(-1).file, '20270908000000_accounting_facilities_inventory_scope.sql');
assertHistoricalPendingPrefix(actual, facilitiesInventory);
const counseling = JSON.parse(readFileSync('scripts/fixtures/ptsas-cutover-rehearsal-2026-12-25-r118.json', 'utf8'));
assert.equal(counseling.pending_count, facilitiesInventory.pending_count + 2);
assert.deepEqual(counseling.pending_in_source_order.slice(0, facilitiesInventory.pending_count), facilitiesInventory.pending_in_source_order);
assert.deepEqual(counseling.pending_in_source_order.slice(-2).map(item => item.file), [
  '20270909000000_boarding_counseling_confidential_sessions.sql',
  '20270910000000_boarding_counseling_case_access_scope.sql',
]);
assertHistoricalPendingPrefix(actual, counseling);
const explicitCounselors = JSON.parse(readFileSync('scripts/fixtures/ptsas-cutover-rehearsal-2026-12-25-r119.json', 'utf8'));
assert.equal(explicitCounselors.pending_count, counseling.pending_count + 1);
assert.deepEqual(explicitCounselors.pending_in_source_order.slice(0, counseling.pending_count), counseling.pending_in_source_order);
assert.equal(explicitCounselors.pending_in_source_order.at(-1).file, '20270911000000_boarding_counseling_explicit_case_counselors.sql');
assert.equal(pinned.pending_count, explicitCounselors.pending_count + 29);
assertHistoricalPendingRecords(
  pinned.pending_in_source_order.slice(0, explicitCounselors.pending_count),
  explicitCounselors.pending_in_source_order,
);
assert.deepEqual(pinned.pending_in_source_order.slice(-29).map(item => item.file), [
  '20270912000000_boarding_counseling_case_outputs.sql',
  '20270913000000_boarding_counseling_private_attachments.sql',
  '20270914000000_boarding_counseling_pre_session_consent.sql',
  '20270915000000_boarding_counseling_corrections_and_monthly_review.sql',
  '20270916000000_boarding_counseling_selected_summaries.sql',
  '20270917000000_boarding_counseling_private_read_order.sql',
  '20270918000000_communication_ticket_transition_replay.sql',
  '20270919000000_library_fine_assessment_and_finance_link.sql',
  '20270920000000_deterministic_conflicts_http_409.sql',
  '20270921000000_marketplace_order_category_snapshot.sql',
  '20270922000000_boarding_gate_event_import.sql',
  '20270923000000_marketplace_public_storefront.sql',
  '20270924000000_users_monthly_access_review.sql',
  '20270925000000_communication_ticket_assignment.sql',
  '20270926000000_healthcare_growth_dental_assessments.sql',
  '20270927000000_counseling_interest_assessments.sql',
  '20270928000000_counseling_assessment_choice_validation.sql',
  '20270929000000_boarding_counseling_program_services.sql',
  '20270930000000_boarding_counseling_service_student_field_permission.sql',
  '20271001000000_boarding_counseling_appointment_requests.sql',
  '20271002000000_boarding_counseling_appointment_list_scope_fix.sql',
  '20271003000000_boarding_counseling_appointment_cancel_scope_fix.sql',
  '20271004000000_boarding_counseling_case_lifecycle.sql',
  '20271005000000_boarding_counseling_workload_report.sql',
  '20271006000000_boarding_counseling_service_kinds.sql',
  '20271007000000_counseling_mediation_bap.sql',
  '20271008000000_xendit_bsi_virtual_account.sql',
  '20271009000000_counseling_assessments_require_active_students.sql',
  '20271010000000_counseling_module_role_ceiling.sql',
]);
assert.equal(actual.pending_count, fleetTrips.pending_count + 36);
assert.deepEqual(actual.pending_in_source_order.slice(-36).map(item => item.file), [
  '20270906000000_ga_asset_maintenance_register.sql',
  '20270906120000_accounting_expense_duplicate_index_cleanup.sql',
  '20270907000000_accounting_payable_procurement_link.sql',
  '20270908000000_accounting_facilities_inventory_scope.sql',
  '20270909000000_boarding_counseling_confidential_sessions.sql',
  '20270910000000_boarding_counseling_case_access_scope.sql',
  '20270911000000_boarding_counseling_explicit_case_counselors.sql',
  '20270912000000_boarding_counseling_case_outputs.sql',
  '20270913000000_boarding_counseling_private_attachments.sql',
  '20270914000000_boarding_counseling_pre_session_consent.sql',
  '20270915000000_boarding_counseling_corrections_and_monthly_review.sql',
  '20270916000000_boarding_counseling_selected_summaries.sql',
  '20270917000000_boarding_counseling_private_read_order.sql',
  '20270918000000_communication_ticket_transition_replay.sql',
  '20270919000000_library_fine_assessment_and_finance_link.sql',
  '20270920000000_deterministic_conflicts_http_409.sql',
  '20270921000000_marketplace_order_category_snapshot.sql',
  '20270922000000_boarding_gate_event_import.sql',
  '20270923000000_marketplace_public_storefront.sql',
  '20270924000000_users_monthly_access_review.sql',
  '20270925000000_communication_ticket_assignment.sql',
  '20270926000000_healthcare_growth_dental_assessments.sql',
  '20270927000000_counseling_interest_assessments.sql',
  '20270928000000_counseling_assessment_choice_validation.sql',
  '20270929000000_boarding_counseling_program_services.sql',
  '20270930000000_boarding_counseling_service_student_field_permission.sql',
  '20271001000000_boarding_counseling_appointment_requests.sql',
  '20271002000000_boarding_counseling_appointment_list_scope_fix.sql',
  '20271003000000_boarding_counseling_appointment_cancel_scope_fix.sql',
  '20271004000000_boarding_counseling_case_lifecycle.sql',
  '20271005000000_boarding_counseling_workload_report.sql',
  '20271006000000_boarding_counseling_service_kinds.sql',
  '20271007000000_counseling_mediation_bap.sql',
  '20271008000000_xendit_bsi_virtual_account.sql',
  '20271009000000_counseling_assessments_require_active_students.sql',
  '20271010000000_counseling_module_role_ceiling.sql',
]);
const priorManifest = JSON.parse(readFileSync('scripts/fixtures/ptsas-cutover-rehearsal-2026-12-27-r122.json', 'utf8'));
assert.equal(pinned.pending_count, priorManifest.pending_count + 23);
assertHistoricalPendingRecords(
  pinned.pending_in_source_order.slice(0, priorManifest.pending_count),
  priorManifest.pending_in_source_order,
  new Set(),
);
assert.deepEqual(pinned.pending_in_source_order.slice(-23).map(item => item.file), [
  '20270918000000_communication_ticket_transition_replay.sql',
  '20270919000000_library_fine_assessment_and_finance_link.sql',
  '20270920000000_deterministic_conflicts_http_409.sql',
  '20270921000000_marketplace_order_category_snapshot.sql',
  '20270922000000_boarding_gate_event_import.sql',
  '20270923000000_marketplace_public_storefront.sql',
  '20270924000000_users_monthly_access_review.sql',
  '20270925000000_communication_ticket_assignment.sql',
  '20270926000000_healthcare_growth_dental_assessments.sql',
  '20270927000000_counseling_interest_assessments.sql',
  '20270928000000_counseling_assessment_choice_validation.sql',
  '20270929000000_boarding_counseling_program_services.sql',
  '20270930000000_boarding_counseling_service_student_field_permission.sql',
  '20271001000000_boarding_counseling_appointment_requests.sql',
  '20271002000000_boarding_counseling_appointment_list_scope_fix.sql',
  '20271003000000_boarding_counseling_appointment_cancel_scope_fix.sql',
  '20271004000000_boarding_counseling_case_lifecycle.sql',
  '20271005000000_boarding_counseling_workload_report.sql',
  '20271006000000_boarding_counseling_service_kinds.sql',
  '20271007000000_counseling_mediation_bap.sql',
  '20271008000000_xendit_bsi_virtual_account.sql',
  '20271009000000_counseling_assessments_require_active_students.sql',
  '20271010000000_counseling_module_role_ceiling.sql',
]);
const last = JSON.parse(readFileSync('scripts/fixtures/ptsas-cutover-rehearsal-2026-12-19-r75.json', 'utf8'));
assertHistoricalPendingPrefix(actual, last);
assert.deepEqual([...observedPendingSourceRevisions].sort(), [...approvedPendingSourceRevisions].sort());
assert.equal(actual.pending_at_or_before_high_water, 49);
assert.equal(actual.historical_statement_exceptions.length, 4);
assert.deepEqual(actual.pending_in_source_order.map((m) => m.version),
  [...actual.pending_in_source_order.map((m) => m.version)].sort());

for (const mutate of [
  (m) => m.pending_in_source_order.reverse(),
  (m) => m.pending_in_source_order.pop(),
  (m) => { m.pending_in_source_order[0].sha256 = '0'.repeat(64); },
  (m) => { m.historical_statement_exceptions = []; },
  (m) => { m.rehearsal_inputs[0].sha256 = '0'.repeat(64); },
  (m) => { m.project_ref = 'vqemuyzveuirlkvdggjd'; },
]) {
  const changed = structuredClone(pinned);
  mutate(changed);
  assert.throws(() => assertManifestMatches(actual, changed), /manifest differs/);
}

const files = ['20260101000000_base.sql', '20260102000000_next.sql'];
const ledger = { project_ref: 'ptsasgdvgrbdtgyqieie', versions: ['20260101000000'] };
const review = { project_ref: ledger.project_ref, rows: [
  { version: '20260101000000', source_name: 'base', status: 'match' },
] };
assert.equal(classifyVersions(files, ledger, review).pending[0].name, 'next');
assert.throws(() => classifyVersions([...files, files[0]], ledger, review), /duplicate/);
assert.throws(() => classifyVersions(files.slice(1), ledger, review), /Unreconciled/);
assert.throws(() => classifyVersions(files, { ...ledger, versions: [...ledger.versions, ...ledger.versions] }, review), /coverage/);
assert.throws(() => classifyVersions(files, ledger, { ...review, rows: [] }), /coverage/);
assert.throws(() => classifyVersions(files, ledger, { ...review, project_ref: 'other' }), /project reference/);
console.log('PTSAS cutover rehearsal manifest and tamper checks passed.');


