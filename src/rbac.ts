Warning: truncated output (original token count: 27434)
Total output lines: 2010

import { ModuleId } from './types';

export type ModuleGroup = 'Dashboard' | 'Academics' | 'Finance' | 'Operations' | 'People' | 'System';

export type UserRole = "SuperAdmin" | "Admin" | "Ustadz" | "Pegawai" | "Santri" | "Walisantri" | "Public";

// Explicitly platform-wide and cross-tenant authority modules (SuperAdmin only)
export const PLATFORM_ONLY_MODULES: readonly ModuleId[] = ['settings'] as const;

export const ALL_SYSTEM_MODULE_IDS: readonly ModuleId[] = [
  'dashboard', 'master-data', 'users', 'ppdb', 'tahfidz', 'boarding', 'finance', 'communication',
  'academic', 'healthcare', 'cooperative', 'hris', 'document', 'library', 'donation',
  'laundry', 'settings', 'enterprise', 'erp', 'ga', 'alumni', 'crm',
  'lms', 'intelligence', 'marketplace', 'cbt'
] as const;

// All tenant-scoped ERP modules available to Pesantren Admin by default
export const TENANT_SCOPED_MODULES: readonly ModuleId[] = ALL_SYSTEM_MODULE_IDS.filter(
  (id) => !PLATFORM_ONLY_MODULES.includes(id)
);

export const ROLE_MODULES: Record<UserRole, ModuleId[]> = {
  SuperAdmin: [...ALL_SYSTEM_MODULE_IDS],
  Admin: [...TENANT_SCOPED_MODULES],
  Ustadz: [
    'dashboard', 'academic', 'tahfidz', 'boarding', 'finance', 'lms', 'communication', 'library'
  ],
  // Pegawai starts with no access. Admin must explicitly grant an eligible
  // module and each permitted tab/action/field for the individual account.
  Pegawai: [],
  Santri: [
    'dashboard', 'academic', 'tahfidz', 'boarding', 'lms', 'cbt', 'library'
  ],
  Walisantri: [
    'dashboard', 'academic', 'tahfidz', 'boarding', 'finance', 'communication'
  ],
  Public: []
};

/** Modules that can be explicitly assigned to Pegawai accounts. This is a
 * ceiling only; it does not grant default access. */
export const ROLE_MODULE_ASSIGNMENT_CEILINGS: Partial<Record<UserRole, readonly ModuleId[]>> = {
  Pegawai: ['hris', 'cooperative', 'laundry', 'donation', 'finance'],
};

export function isModuleAssignableToRole(role: UserRole, moduleId: ModuleId): boolean {
  if (!ALL_SYSTEM_MODULE_IDS.includes(moduleId)
    || role === 'Public'
    || (PLATFORM_ONLY_MODULES.includes(moduleId) && role !== 'SuperAdmin')) return false;
  return (ROLE_MODULES[role] || []).includes(moduleId)
    || (ROLE_MODULE_ASSIGNMENT_CEILINGS[role] || []).includes(moduleId);
}

/**
 * Role-scoped permissions below module level. These policies are the source of
 * truth for screen visibility and sensitive actions/fields. A role cannot gain
 * a permission merely because another role has it, and account-level choices
 * cannot expand beyond the role's permission or module ceiling.
 *
 * Add a policy entry before exposing a new protected tab, action, or field.
 * Unknown permission IDs fail closed.
 */
export const ROLE_PERMISSION_POLICIES = {
  "dashboard.tab.overview": ["Admin", "SuperAdmin"],
  "dashboard.field.admissions-summary": ["Admin", "SuperAdmin"],
  "dashboard.field.student-summary": ["Admin", "SuperAdmin"],
  "dashboard.field.finance-summary": ["Admin", "SuperAdmin"],
  "dashboard.field.operational-signals": ["Admin", "SuperAdmin"],
  "dashboard.action.export-summary": ["Admin", "SuperAdmin"],

  "intelligence.tab.executive": ["Admin", "SuperAdmin"],
  "intelligence.tab.predictive": ["Admin", "SuperAdmin"],
  "intelligence.tab.tahfidz-ai": ["Admin", "SuperAdmin"],
  "intelligence.tab.warehouse": ["Admin", "SuperAdmin"],
  "intelligence.tab.knowledge": ["Admin", "SuperAdmin"],
  "intelligence.field.operational-metrics": ["Admin", "SuperAdmin"],
  "intelligence.field.tahfidz-leaderboard": ["Admin", "SuperAdmin"],
  "intelligence.field.document-search": ["Admin", "SuperAdmin"],

  "enterprise.tab.dashboard": ["Admin", "SuperAdmin"],
  "enterprise.tab.registry": ["Admin", "SuperAdmin"],
  "enterprise.tab.transfers": ["Admin", "SuperAdmin"],
  "enterprise.tab.billing": ["Admin", "SuperAdmin"],
  "enterprise.tab.analytics": ["Admin", "SuperAdmin"],
  "enterprise.action.manage-units": ["Admin", "SuperAdmin"],
  "enterprise.action.map-master-data": ["Admin", "SuperAdmin"],
  "enterprise.action.map-finance-records": ["Admin", "SuperAdmin"],
  "enterprise.field.unit-summary": ["Admin", "SuperAdmin"],
  "enterprise.field.unit-directory": ["Admin", "SuperAdmin"],
  "enterprise.field.unit-location": ["Admin", "SuperAdmin"],
  "enterprise.field.audit-history": ["Admin", "SuperAdmin"],
  "enterprise.field.master-data-records": ["Admin", "SuperAdmin"],
  "enterprise.field.finance-mapping-records": ["Admin", "SuperAdmin"],
  "enterprise.field.finance-bills": ["Admin", "SuperAdmin"],
  "enterprise.field.finance-expenses": ["Admin", "SuperAdmin"],
  "enterprise.field.finance-ledger": ["Admin", "SuperAdmin"],
  "enterprise.field.finance-amounts": ["Admin", "SuperAdmin"],

  "erp.tab.budget": ["Admin", "SuperAdmin"],
  "erp.tab.forecast": ["Admin", "SuperAdmin"],
  "erp.tab.expenses": ["Admin", "SuperAdmin"],
  "erp.tab.approvals": ["Admin", "SuperAdmin"],
  "erp.tab.books": ["Admin", "SuperAdmin"],
  "erp.tab.statements": ["Admin", "SuperAdmin"],
  "erp.tab.cashflow": ["Admin", "SuperAdmin"],
  "erp.tab.accounting": ["Admin", "SuperAdmin"],
  "erp.action.manage-accounting": ["Admin", "SuperAdmin"],
  "erp.action.create-journal": ["Admin", "SuperAdmin"],
  "erp.action.post-journal": ["Admin", "SuperAdmin"],
  "erp.action.close-period": ["Admin", "SuperAdmin"],
  "erp.action.reopen-period": ["Admin", "SuperAdmin"],
  "erp.field.accounting-amounts": ["Admin", "SuperAdmin"],
  "erp.field.consolidation-data": ["Admin", "SuperAdmin"],
  "erp.action.manage-plans": ["Admin", "SuperAdmin"],
  "erp.action.approve-plans": ["Admin", "SuperAdmin"],
  "erp.action.close-plans": ["Admin", "SuperAdmin"],
  "erp.action.map-legacy-unit": ["Admin", "SuperAdmin"],
  "erp.action.export-budget-realization": ["Admin", "SuperAdmin"],
  "erp.action.export-cashflow": ["Admin", "SuperAdmin"],
  "erp.action.export-tax-register": ["Admin", "SuperAdmin"],
  "erp.action.export-accounting-reports": ["Admin", "SuperAdmin"],
  "erp.action.export-restricted-funds": ["Admin", "SuperAdmin"],
  "erp.action.export-consolidation": ["Admin", "SuperAdmin"],
  "erp.field.budget-plans": ["Admin", "SuperAdmin"],
  "erp.field.budget-allocations": ["Admin", "SuperAdmin"],
  "erp.field.budget-actuals": ["Admin", "SuperAdmin"],
  "erp.field.finance-ledger": ["Admin", "SuperAdmin"],
  "erp.field.finance-bills": ["Admin", "SuperAdmin"],
  "erp.field.finance-expenses": ["Admin", "SuperAdmin"],
  "erp.field.finance-amounts": ["Admin", "SuperAdmin"],

  "tahfidz.tab.dashboard": ["Admin", "SuperAdmin", "Ustadz", "Santri", "Walisantri"],
  "tahfidz.tab.records": ["Admin", "SuperAdmin", "Ustadz", "Santri", "Walisantri"],
  "tahfidz.tab.targets": ["Admin", "SuperAdmin", "Ustadz", "Santri", "Walisantri"],
  "tahfidz.tab.talaqqi": ["Admin", "SuperAdmin", "Ustadz", "Santri", "Walisantri"],
  "tahfidz.tab.exams": ["Admin", "SuperAdmin", "Ustadz", "Santri", "Walisantri"],
  "tahfidz.tab.parent": ["Walisantri"],
  "tahfidz.tab.peer-review": ["Santri", "Ustadz"],
  "tahfidz.tab.quran": ["Admin", "SuperAdmin", "Ustadz", "Santri", "Walisantri"],
  "tahfidz.tab.badges": ["Admin", "SuperAdmin", "Ustadz", "Santri", "Walisantri"],
  "tahfidz.tab.halaqah": ["Admin", "SuperAdmin", "Ustadz", "Santri", "Walisantri"],

  "tahfidz.action.manage-halaqah": ["Admin", "SuperAdmin"],
  "tahfidz.action.record-setoran": ["Admin", "SuperAdmin", "Ustadz"],
  "tahfidz.action.manage-targets": ["Admin", "SuperAdmin", "Ustadz"],
  "tahfidz.action.export-report": ["Admin", "SuperAdmin", "Ustadz"],
  "tahfidz.action.manage-sessions": ["Admin", "SuperAdmin", "Ustadz"],
  "tahfidz.action.print-certificate": ["Admin", "SuperAdmin", "Ustadz", "Santri", "Walisantri"],
  "tahfidz.action.issue-certificate": ["Admin", "SuperAdmin", "Ustadz"],
  "tahfidz.action.manage-exam-rubrics": ["Admin", "SuperAdmin"],
  "tahfidz.action.assess-audio": ["Admin", "SuperAdmin", "Ustadz"],
  "tahfidz.action.comment-student": ["Admin", "SuperAdmin", "Ustadz"],
  "tahfidz.action.send-reminders": ["Admin", "SuperAdmin", "Ustadz"],
  "tahfidz.action.submit-peer-review": ["Santri"],
  "tahfidz.action.moderate-peer-review": ["Ustadz"],

  // Teacher notes and staff follow-up lists are not learner/guardian fields.
  "tahfidz.field.record-notes": ["Admin", "SuperAdmin", "Ustadz"],
  "tahfidz.field.recorded-by": ["Admin", "SuperAdmin", "Ustadz"],
  "tahfidz.field.follow-ups": ["Admin", "SuperAdmin", "Ustadz"],

  // LMS tabs are scoped to the same actors the snapshot/API supports. Teachers
  // see rosters only for courses assigned to them; learners never receive staff
  // directories or catalog administration screens.
  "lms.tab.dashboard": ["Admin", "SuperAdmin", "Ustadz", "Santri"],
  "lms.tab.courses": ["Admin", "SuperAdmin", "Ustadz", "Santri"],
  "lms.tab.categories": ["Admin", "SuperAdmin"],
  "lms.tab.video-library": ["Admin", "SuperAdmin", "Ustadz", "Santri"],
  "lms.tab.assessments": ["Admin", "SuperAdmin", "Ustadz", "Santri"],
  "lms.tab.submissions": ["Admin", "SuperAdmin", "Ustadz", "Santri"],
  "lms.tab.peer-review": ["Santri"],
  "lms.tab.instructor": ["Admin", "SuperAdmin"],
  "lms.action.manage-categories": ["Admin", "SuperAdmin"],
  "lms.action.manage-courses": ["Admin", "SuperAdmin", "Ustadz"],
  "lms.action.manage-content": ["Admin", "SuperAdmin", "Ustadz"],
  "lms.action.manage-assignments": ["Admin", "SuperAdmin", "Ustadz"],
  "lms.action.manage-enrollments": ["Admin", "SuperAdmin"],
  "lms.action.submit-assignment": ["Santri"],
  "lms.action.track-progress": ["Santri"],
  "lms.action.save-private-note": ["Santri"],
  "lms.action.comment-material": ["Santri"],
  "lms.action.grade-submission": ["Admin", "SuperAdmin", "Ustadz"],
  "lms.field.instructor-directory": ["Admin", "SuperAdmin"],
  "lms.field.student-roster": ["Admin", "SuperAdmin", "Ustadz"],
  "lms.field.submission-roster": ["Admin", "SuperAdmin", "Ustadz"],
  "lms.field.material-comments": ["Santri"],
  "lms.field.private-learning-notes": ["Santri"],
  "lms.field.student-submission-feedback": ["Admin", "SuperAdmin", "Ustadz", "Santri"],

  // Academic staff workspace; learner/guardian roles use their own portal.
  // Ustadz can view only schedules assigned to their own account; schedule mutations stay Admin-only.
  "academic.tab.schedule": ["Admin", "SuperAdmin", "Ustadz"],
  "academic.tab.attendance": ["Admin", "SuperAdmin", "Ustadz"],
  "academic.action.record-attendance": ["Admin", "SuperAdmin", "Ustadz"],
  "academic.action.lock-attendance": ["Admin", "SuperAdmin"],
  "academic.action.export-attendance": ["Admin", "SuperAdmin", "Ustadz"],
  "academic.field.attendance-roster": ["Admin", "SuperAdmin", "Ustadz"],
  "academic.tab.journal": ["Admin", "SuperAdmin", "Ustadz"],
  "academic.tab.assessment": ["Admin", "SuperAdmin", "Ustadz"],
  "academic.tab.report-card": ["Admin", "SuperAdmin", "Ustadz"],
  "academic.tab.conflict-resolver": ["Admin", "SuperAdmin"],
  "academic.tab.teachers": ["Admin", "SuperAdmin"],
  "academic.tab.subjects": ["Admin", "SuperAdmin"],
  "academic.tab.curricula": ["Admin", "SuperAdmin"],
  "academic.action.map-class-units": ["Admin", "SuperAdmin"],
  "academic.action.write-schedule": ["Admin", "SuperAdmin"],
  "academic.action.write-journal": ["Admin", "SuperAdmin", "Ustadz"],
  "academic.action.write-assessment": ["Admin", "SuperAdmin", "Ustadz"],
  "academic.action.manage-report-card": ["Admin", "SuperAdmin", "Ustadz"],
  "academic.action.export-class-report": ["Admin", "SuperAdmin", "Ustadz"],
  "academic.action.manage-diniyah": ["Admin", "SuperAdmin"],
  "academic.action.resolve-conflicts": ["Admin", "SuperAdmin"],
  "academic.field.student-roster": ["Admin", "SuperAdmin", "Ustadz"],
  "academic.field.student-identifiers": ["Admin", "SuperAdmin", "Ustadz"],

  // Financial tabs and high-risk actions are intentionally separated.
  "finance.tab.bills": ["Admin", "SuperAdmin", "Walisantri"],
  "finance.tab.expenses": ["Admin", "SuperAdmin", "Ustadz", "Pegawai"],
  "finance.tab.ledger": ["Admin", "SuperAdmin"],
  "finance.tab.gateway": ["Admin", "SuperAdmin"],
  "finance.action.create-gateway-payment": ["Admin", "SuperAdmin"],
  "finance.action.issue-bill": ["Admin", "SuperAdmin"],
  "finance.action.manage-waiver-policy": ["Admin", "SuperAdmin"],
  "finance.action.schedule-bill-email": ["Admin", "SuperAdmin"],
  "finance.action.schedule-bill-portal": ["Admin", "SuperAdmin"],
  "finance.action.request-waiver": ["Admin", "SuperAdmin"],
  "finance.action.review-waiver": ["Admin", "SuperAdmin"],
  "finance.action.submit-payment": ["Walisantri"],
  "finance.action.submit-expense": ["Admin", "SuperAdmin", "Ustadz", "Pegawai"],
  "finance.action.review-payment": ["Admin", "SuperAdmin"],
  "finance.action.approve-expense": ["Admin", "SuperAdmin"],
  "finance.action.manage-lock": ["Admin", "SuperAdmin"],
  "finance.action.export-ledger": ["Admin", "SuperAdmin"],
  "finance.field.student-billing": ["Admin", "SuperAdmin", "Walisantri"],
  "finance.field.expense-requests": ["Admin", "SuperAdmin", "Ustadz", "Pegawai"],
  "finance.field.expense-approval": ["Admin", "SuperAdmin"],
  "finance.field.ledger": ["Admin", "SuperAdmin"],
  "finance.field.admin-summary": ["Admin", "SuperAdmin"],
  "finance.field.payment-proof": ["Admin", "SuperAdmin", "Walisantri"],

  // Library users can read public catalog material; only linked Santri can
  // read their own circulation, while staff can see the tenant roster.
  "library.tab.dashboard": ["Admin", "SuperAdmin", "Ustadz", "Santri"],
  "library.tab.catalog": ["Admin", "SuperAdmin", "Ustadz", "Santri"],
  "library.tab.circulation": ["Admin", "SuperAdmin", "Ustadz", "Santri"],
  "library.tab.digital": ["Admin", "SuperAdmin", "Ustadz", "Santri"],
  "library.action.manage-catalog": ["Admin", "SuperAdmin", "Ustadz"],
  "library.action.manage-circulation": ["Admin", "SuperAdmin", "Ustadz"],
  "library.action.manage-digital-assets": ["Admin", "SuperAdmin", "Ustadz"],
  "library.field.circulation-roster": ["Admin", "SuperAdmin", "Ustadz"],
  "library.field.student-circulation": ["Admin", "SuperAdmin", "Ustadz", "Santri"],
  "library.field.digital-assets": ["Admin", "SuperAdmin", "Ustadz", "Santri"],

  // Communication screens and audience analytics have different audiences.
  "communication.tab.announcements": ["Admin", "SuperAdmin", "Ustadz", "Walisantri"],
  "communication.tab.helpdesk": ["Admin", "SuperAdmin", "Ustadz", "Walisantri"],
  "communication.tab.privacy-requests": ["Admin", "SuperAdmin"],
  "communication.action.manage-privacy-requests": ["Admin", "SuperAdmin"],
  "communication.tab.messages": ["Admin", "SuperAdmin", "Ustadz", "Walisantri"],
  "communication.tab.templates": ["Admin", "SuperAdmin"],
  "communication.action.publish-announcement": ["Admin", "SuperAdmin"],
  "communication.action.attach-announcement": ["Admin", "SuperAdmin"],
  "communication.action.send-announcement-email": ["Admin", "SuperAdmin"],
  "communication.action.manage-templates": ["Admin", "SuperAdmin"],
  "communication.action.acknowledge-announcement": ["Walisantri"],
  "communication.action.create-ticket": ["Admin", "SuperAdmin", "Ustadz", "Walisantri"],
  "communication.action.transition-ticket": ["Admin", "SuperAdmin"],
  "communication.action.send-message": ["Admin", "SuperAdmin", "Ustadz", "Walisantri"],
  "communication.action.update-message-status": ["Admin", "SuperAdmin", "Ustadz", "Walisantri"],
  "communication.field.audience-metrics": ["Admin", "SuperAdmin"],
  "communication.field.ticket-roster": ["Admin", "SuperAdmin"],
  "communication.field.own-ticket": ["Admin", "SuperAdmin", "Ustadz", "Walisantri"],
  "communication.field.direct-messages": ["Admin", "SuperAdmin", "Ustadz", "Walisantri"],
  "communication.field.tenant-recipient-directory": ["Admin", "SuperAdmin"],
  "communication.field.admin-recipient-directory": ["Ustadz", "Walisantri"],
  // Asrama tabs mirror each endpoint's role and row scope. Rooms are an
  // operational staff roster, while residents and guardians only see
  // location-scoped facility tickets and their own permit workflow.
  "boarding.tab.rooms": ["Admin", "SuperAdmin", "Ustadz"],
  "boarding.tab.permits": ["Admin", "SuperAdmin", "Ustadz", "Santri", "Walisantri"],
  "boarding.tab.visits": ["Admin", "SuperAdmin", "Ustadz", "Walisantri"],
  "boarding.tab.discipline": ["Admin", "SuperAdmin", "Ustadz"],
  // Counseling is confidential for every role. Each account must receive an
  // explicit grant for each counseling tab, action, and sensitive field.
  "boarding.tab.counseling": ["Admin", "SuperAdmin", "Ustadz"],
  "boarding.tab.attendance": ["Admin", "SuperAdmin", "Ustadz"],
  "boarding.tab.assignments": ["Admin", "SuperAdmin"],
  "boarding.tab.facility-ops": ["Admin", "SuperAdmin", "Ustadz", "Santri", "Walisantri"],
  "boarding.tab.facility-audits": ["Admin", "SuperAdmin", "Ustadz"],
  "boarding.tab.facility-tickets": ["Admin", "SuperAdmin", "Ustadz", "Santri", "Walisantri"],
  "boarding.action.assign-room": ["Admin", "SuperAdmin"],
  "boarding.action.request-permit": ["Admin", "SuperAdmin", "Ustadz", "Santri", "Walisantri"],
  "boarding.action.request-visit": ["Walisantri"],
  "boarding.action.process-visit": ["Admin", "SuperAdmin", "Ustadz"],
  "boarding.action.manage-visit-spaces": ["Admin", "SuperAdmin"],
  "boarding.action.process-permit": ["Admin", "SuperAdmin", "Ustadz"],
  "boarding.action.export-permit-report": ["Admin", "SuperAdmin", "Ustadz"],
  "boarding.action.export-room-occupancy": ["Admin", "SuperAdmin", "Ustadz"],
  "boarding.action.record-discipline": ["Admin", "SuperAdmin", "Ustadz"],
  "boarding.action.record-counseling": ["Admin", "SuperAdmin", "Ustadz"],
  "boarding.action.manage-counseling-assignees": ["Ustadz"],
  "boarding.action.resolve-discipline": ["Admin", "SuperAdmin", "Ustadz"],
  "boarding.action.mark-attendance": ["Admin", "SuperAdmin", "Ustadz"],
  "boarding.action.assign-staff": ["Admin", "SuperAdmin"],
  "boarding.action.record-audit": ["Admin", "SuperAdmin", "Ustadz"],
  "boarding.action.create-facility-ticket": ["Admin", "SuperAdmin", "Ustadz", "Santri", "Walisantri"],
  "boarding.action.resolve-facility-ticket": ["Admin", "SuperAdmin", "Ustadz"],
  "boarding.field.student-identifiers": ["Admin", "SuperAdmin", "Ustadz"],
  "boarding.field.counseling-student-identifiers": ["Admin", "SuperAdmin", "Ustadz"],
  "boarding.field.counseling-notes": ["Admin", "SuperAdmin", "Ustadz"],
  "boarding.field.permit-identifiers": ["Admin", "SuperAdmin", "Ustadz", "Santri", "Walisantri"],
  "boarding.field.visit-contacts": ["Admin", "SuperAdmin", "Ustadz", "Walisantri"],
  "boarding.field.facility-audits": ["Admin", "SuperAdmin", "Ustadz"],
  "boarding.field.facility-reporter": ["Admin", "SuperAdmin", "Ustadz"],

  // Healthcare data contains sensitive student records. Fine-grained choices
  // remain Admin-only and must be checked by both the API and snapshot projection.
  "healthcare.tab.visits": ["Admin", "SuperAdmin"],
  "healthcare.tab.records": ["Admin", "SuperAdmin"],
  "healthcare.tab.medicines": ["Admin", "SuperAdmin"],
  "healthcare.tab.overview": ["Admin", "SuperAdmin"],
  "healthcare.tab.daily-stats": ["Admin", "SuperAdmin"],
  "healthcare.action.create-visit": ["Admin", "SuperAdmin"],
  "healthcare.action.manage-records": ["Admin", "SuperAdmin"],
  "healthcare.action.manage-medicines": ["Admin", "SuperAdmin"],
  "healthcare.action.adjust-stock": ["Admin", "SuperAdmin"],
  "healthcare.action.export-report": ["Admin", "SuperAdmin"],
  "healthcare.action.manage-medicine-catalog": ["Admin", "SuperAdmin"],
  "healthcare.field.student-identifiers": ["Admin", "SuperAdmin"],
  "healthcare.field.medical-records": ["Admin", "SuperAdmin"],
  "healthcare.field.visit-details": ["Admin", "SuperAdmin"],
  "healthcare.field.medicine-inventory": ["Admin", "SuperAdmin"],
  "healthcare.field.stock-movements": ["Admin", "SuperAdmin"],

  // PPDB exposes candidate records, evaluations, private attachments, billing,
  // and onboarding. Account overrides stay within the Admin role ceiling.
  "ppdb.tab.candidates": ["Admin", "SuperAdmin"],
  "ppdb.action.create-candidate": ["Admin", "SuperAdmin"],
  "ppdb.action.import-candidates": ["Admin", "SuperAdmin"],
  "ppdb.action.export-candidates": ["Admin", "SuperAdmin"],
  "ppdb.action.update-stage": ["Admin", "SuperAdmin"],
  "ppdb.action.manage-selection-tracks": ["Admin", "SuperAdmin"],
  "ppdb.action.request-selection-decision": ["Admin", "SuperAdmin"],
  "ppdb.action.review-selection-decision": ["Admin", "SuperAdmin"],
  "ppdb.action.evaluate-entry-exam": ["Admin", "SuperAdmin"],
  "ppdb.action.evaluate-interview": ["Admin", "SuperAdmin"],
  "ppdb.action.manage-interviews": ["Admin", "SuperAdmin"],
  "ppdb.action.cancel-interviews": ["Admin", "SuperAdmin"],
  "ppdb.action.evaluate-religious": ["Admin", "SuperAdmin"],
  "ppdb.action.manage-notes": ["Admin", "SuperAdmin"],
  "ppdb.action.upload-documents": ["Admin", "SuperAdmin"],
  "ppdb.action.download-documents": ["Admin", "SuperAdmin"],
  "ppdb.action.issue-bills": ["Admin", "SuperAdmin"],
  "ppdb.action.onboard-student": ["Admin", "SuperAdmin"],
  "ppdb.field.candidate-contact": ["Admin", "SuperAdmin"],
  "ppdb.field.candidate-directory": ["Admin", "SuperAdmin"],
  "ppdb.field.selection-status": ["Admin", "SuperAdmin"],
  "ppdb.field.interview-schedule": ["Admin", "SuperAdmin"],
  "ppdb.field.interviewers": ["Admin", "SuperAdmin"],
  "ppdb.field.interview-notes": ["Admin", "SuperAdmin"],
  "ppdb.field.assessment-scores": ["Admin", "SuperAdmin"],
  "ppdb.field.religious-assessment": ["Admin", "SuperAdmin"],
  "ppdb.field.internal-notes": ["Admin", "SuperAdmin"],
  "ppdb.field.document-status": ["Admin", "SuperAdmin"],
  "ppdb.field.billing-status": ["Admin", "SuperAdmin"],
  "ppdb.field.onboarding-status": ["Admin", "SuperAdmin"],

  "master-data.tab.entities": ["Admin", "SuperAdmin"],
  "master-data.tab.students": ["Admin", "SuperAdmin"],
  "master-data.tab.structure": ["Admin", "SuperAdmin"],
  "master-data.tab.buildings": ["Admin", "SuperAdmin"],
  "master-data.tab.rooms": ["Admin", "SuperAdmin"],
  "master-data.tab.classes": ["Admin", "SuperAdmin"],
  "master-data.tab.structure-map": ["Admin", "SuperAdmin"],
  "master-data.tab.naming": ["Admin", "SuperAdmin"],
  "master-data.tab.audit": ["Admin", "SuperAdmin"],
  "master-data.action.manage-students": ["Admin", "SuperAdmin"],
  "master-data.action.import-students": ["Admin", "SuperAdmin"],
  "master-data.action.export-students": ["Admin", "SuperAdmin"],
  "master-data.action.print-student-card": ["Admin", "SuperAdmin"],
  "master-data.action.manage-student-card-designs": ["Admin", "SuperAdmin"],
  "master-data.action.manage-structures": ["Admin", "SuperAdmin"],
  "master-data.action.import-structures": ["Admin", "SuperAdmin"],
  "master-data.action.export-structures": ["Admin", "SuperAdmin"],
  "master-data.action.manage-naming-series": ["Admin", "SuperAdmin"],
  "master-data.action.manage-references": ["Admin", "SuperAdmin"],
  "master-data.action.export-audit": ["Admin", "SuperAdmin"],
  "master-data.field.student-records": ["Admin", "SuperAdmin"],
  "master-data.field.student-identifiers": ["Admin", "SuperAdmin"],
  "master-data.field.student-contact": ["Admin", "SuperAdmin"],
  "master-data.field.student-personal-details": ["Admin", "SuperAdmin"],
  "master-data.field.student-health": ["Admin", "SuperAdmin"],

  // Document management is tenant-wide and the database workflow currently
  // accepts only tenant administrators. Per-account controls may narrow each
  // view, workflow operation, or optional content group without elevating role.
  "document.tab.all": ["Admin", "SuperAdmin"],
  "document.tab.incoming": ["Admin", "SuperAdmin"],
  "document.tab.outgoing": ["Admin", "SuperAdmin"],
  "document.tab.approval": ["Admin", "SuperAdmin"],
  "document.tab.archive": ["Admin", "SuperAdmin"],
  "document.tab.ocr": ["Admin", "SuperAdmin"],
  "document.action.create": ["Admin", "SuperAdmin"],
  "document.action.manage-templates": ["Admin", "SuperAdmin"],
  "document.action.select-letterhead": ["Admin", "SuperAdmin"],
  "document.action.select-signatory": ["Admin", "SuperAdmin"],
  "document.action.sign-letter": ["Admin"],
  "document.action.transition-status": ["Admin", "SuperAdmin"],
  "document.action.upload-attachment": ["Admin", "SuperAdmin"],
  "document.action.download-attachment": ["Admin", "SuperAdmin"],
  "document.field.correspondents": ["Admin", "SuperAdmin"],
  "document.field.summary": ["Admin", "SuperAdmin"],
  "document.field.attachment-metadata": ["Admin", "SuperAdmin"],

  // HRIS exposes per-account controls only for the employee directory and workflows
  // that currently have tenant-scoped API enforcement. These rights do not add
  // HRIS to Ustadz or learner role ceilings.
  "hris.tab.employees": ["Admin", "SuperAdmin", "Pegawai"],
  "hris.tab.attendance": ["Admin", "SuperAdmin", "Pegawai"],
  "hris.tab.leave": ["Admin", "SuperAdmin"],
  "hris.tab.tracking": ["Admin", "SuperAdmin"],
  "hris.tab.shifts": ["Admin", "SuperAdmin"],
  "hris.tab.payroll": ["Admin", "SuperAdmin"],
  "hris.tab.performance": ["Admin", "SuperAdmin"],
  "hris.tab.hiring": ["Admin", "SuperAdmin"],
  "hris.tab.analytics": ["Admin", "SuperAdmin"],
  "hris.action.manage-employees": ["Admin", "SuperAdmin"],
  "hris.action.record-attendance": ["Admin", "SuperAdmin", "Pegawai"],
  "hris.action.request-leave": ["Admin", "SuperAdmin"],
  "hris.action.review-leave": ["Admin", "SuperAdmin"],
  "hris.action.manage-shifts": ["Admin", "SuperAdmin"],
  "hris.action.manage-job-titles": ["Admin", "SuperAdmin"],
  "hris.action.submit-payroll": ["Admin", "SuperAdmin"],
  "hris.action.review-payroll": ["Admin", "SuperAdmin"],
  "hris.action.export-payroll": ["Admin", "SuperAdmin"],
  "hris.field.employee-directory": ["Admin", "SuperAdmin", "Pegawai"],
  "hris.field.employee-contact": ["Admin", "SuperAdmin"],
  "hris.field.employee-account-link": ["Admin", "SuperAdmin"],
  "hris.field.attendance-records": ["Admin", "SuperAdmin", "Pegawai"],
  "hris.field.leave-records": ["Admin", "SuperAdmin"],
  "hris.field.leave-reasons": ["Admin", "SuperAdmin"],
  "hris.field.shift-schedule": ["Admin", "SuperAdmin"],
  "hris.field.job-title-catalog": ["Admin", "SuperAdmin"],
  "hris.field.payroll-amounts": ["Admin", "SuperAdmin"],
  // General Affairs asset and inventory access is restricted to tenant
  // administrators; individual accounts can still split read and write work.
  "ga.tab.facilities": ["Admin", "SuperAdmin"],
  "ga.tab.fleet": ["Admin", "SuperAdmin"],
  "ga.field.fleet-custodian": ["Admin", "SuperAdmin"],
  "ga.action.manage-fleet": ["Admin", "SuperAdmin"],
  "ga.action.inspect-fleet": ["Admin", "SuperAdmin"],
  "ga.action.record-fleet-trip": ["Admin", "SuperAdmin"],
  "ga.action.record-fleet-maintenance": ["Admin", "SuperAdmin"],
  "ga.action.record-asset-maintenance": ["Admin", "SuperAdmin"],
  "ga.tab.inventory": ["Admin", "SuperAdmin"],
  "ga.tab.procurement": ["Admin", "SuperAdmin"],
  "ga.tab.kitchen": ["Admin", "SuperAdmin"],
  "ga.action.manage-kitchen": ["Admin", "SuperAdmin"],
  "ga.action.plan-kitchen": ["Admin", "SuperAdmin"],
  "ga.action.produce-kitchen": ["Admin", "SuperAdmin"],
  "ga.action.request-procurement": ["Admin", "SuperAdmin"],
  "ga.action.review-procurement": ["Admin", "SuperAdmin"],
  "ga.action.issue-procurement": ["Admin", "SuperAdmin"],
  "ga.action.receive-procurement": ["Admin", "SuperAdmin"],
  "ga.field.procurement-prices": ["Admin", "SuperAdmin"],
  "ga.action.manage-assets": ["Admin", "SuperAdmin"],
  "ga.action.record-opname": ["Admin", "SuperAdmin"],
  "ga.action.dispose-assets": ["Admin", "SuperAdmin"],
  "ga.action.manage-inventory": ["Admin", "SuperAdmin"],
  "ga.action.adjust-stock": ["Admin", "SuperAdmin"],
  "ga.action.archive-inventory": ["Admin", "SuperAdmin"],
  "ga.field.asset-values": ["Admin", "SuperAdmin"],
  "ga.field.asset-custodian": ["Admin", "SuperAdmin"],
  "ga.field.inventory-costs": ["Admin", "SuperAdmin"],
  "ga.field.inventory-movements": ["Admin", "SuperAdmin"],
  // CBT's current management API is Admin-only; learners use a separate
  // attempt page, and Ustadz is not exposed until scoped staff endpoints exist.
  "cbt.tab.student-exam": ["Santri"],
  "cbt.tab.dashboard": ["Admin", "SuperAdmin"],
  "cbt.tab.calendar": ["Admin", "SuperAdmin"],
  "cbt.tab.packages": ["Admin", "SuperAdmin"],
  "cbt.tab.questions": ["Admin", "SuperAdmin"],
  "cbt.tab.exams": ["Admin", "SuperAdmin"],
  "cbt.tab.monitor": ["Admin", "SuperAdmin"],
  "cbt.tab.results": ["Admin", "SuperAdmin"],
  "cbt.tab.settings": ["Admin", "SuperAdmin"],
  "cbt.tab.import": ["Admin", "SuperAdmin"],
  "cbt.field.participant-results": ["Admin", "SuperAdmin"],
  "cbt.field.student-roster": ["Admin", "SuperAdmin"],
  "cbt.field.answer-key": ["Admin", "SuperAdmin"],
  "cbt.field.question-explanation": ["Admin", "SuperAdmin"],
  "cbt.action.manage-questions": ["Admin", "SuperAdmin"],
  "cbt.action.manage-exams": ["Admin", "SuperAdmin"],
  "cbt.action.manage-assignments": ["Admin", "SuperAdmin"],
  "cbt.action.print-participant-cards": ["Admin", "SuperAdmin"],
  "cbt.action.manage-settings": ["Admin", "SuperAdmin"],
  "cbt.action.start-exam": ["Santri"],
  "cbt.action.save-answer": ["Santri"],
  "cbt.action.submit-exam": ["Santri"],

  // Cooperative access is configurable down to individual operational views,
  // actions, and sensitive financial/identity fields for each Admin account.
  "cooperative.tab.pos": ["Admin", "SuperAdmin", "Pegawai"],
  "cooperative…12434 tokens truncated…,
  "tahfidz.tab.records",
  "tahfidz.tab.targets",
  "tahfidz.tab.talaqqi",
  "tahfidz.tab.exams",
  "tahfidz.tab.peer-review",
  "tahfidz.tab.quran",
  "tahfidz.tab.badges",
  "tahfidz.tab.halaqah",
  "tahfidz.tab.parent",
  "tahfidz.action.manage-halaqah",
  "tahfidz.action.record-setoran",
  "tahfidz.action.manage-targets",
  "tahfidz.action.manage-sessions",
  "tahfidz.action.print-certificate",
  "tahfidz.action.issue-certificate",
  "tahfidz.action.manage-exam-rubrics",
  // Export is an account-level UI capability over records the actor can read.
  // The records endpoint remains the data boundary; hiding export alone is not
  // a substitute for the tenant- and role-scoped API checks.
  "tahfidz.action.export-report",
  "tahfidz.action.submit-peer-review",
  "tahfidz.action.moderate-peer-review",
  "tahfidz.field.record-notes",
  "tahfidz.field.recorded-by",
  "tahfidz.field.follow-ups",
  "lms.action.manage-categories",
  "lms.action.manage-courses",
  "lms.action.manage-content",
  "lms.action.manage-assignments",
  "lms.action.manage-enrollments",
  "lms.action.submit-assignment",
  "lms.action.track-progress",
  "lms.action.save-private-note",
  "lms.action.comment-material",
  "lms.action.grade-submission",
  "lms.tab.dashboard",
  "lms.tab.courses",
  "lms.tab.categories",
  "lms.tab.video-library",
  "lms.tab.assessments",
  "lms.tab.submissions",
  "lms.tab.peer-review",
  "lms.tab.instructor",
  "lms.field.instructor-directory",
  "lms.field.student-roster",
  "lms.field.submission-roster",
  "lms.field.material-comments",
  "lms.field.private-learning-notes",
  "lms.field.student-submission-feedback",
  "academic.tab.schedule",
  "academic.tab.attendance",
  "academic.action.record-attendance",
  "academic.action.lock-attendance",
  "academic.action.export-attendance",
  "academic.field.attendance-roster",
  "academic.tab.journal",
  "academic.tab.assessment",
  "academic.tab.report-card",
  "academic.tab.conflict-resolver",
  "academic.tab.teachers",
  "academic.tab.subjects",
  "academic.tab.curricula",
  "academic.action.map-class-units",
  "academic.action.write-schedule",
  "academic.action.write-journal",
  "academic.action.write-assessment",
  "academic.action.manage-report-card",
  "academic.action.export-class-report",
  "academic.action.manage-diniyah",
  "academic.action.resolve-conflicts",
  "academic.field.student-roster",
  "academic.field.student-identifiers",
  "communication.action.publish-announcement",
  "communication.action.attach-announcement",
  "communication.action.send-announcement-email",
  "communication.action.manage-templates",
  "communication.action.acknowledge-announcement",
  "communication.action.create-ticket",
  "communication.action.manage-privacy-requests",
  "communication.action.transition-ticket",
  "communication.action.send-message",
  "communication.action.update-message-status",
  "communication.tab.announcements",
  "communication.tab.helpdesk",
  "communication.tab.privacy-requests",
  "communication.tab.messages",
  "communication.tab.templates",
  "communication.field.audience-metrics",
  "communication.field.ticket-roster",
  "communication.field.own-ticket",
  "communication.field.direct-messages",
  "communication.field.tenant-recipient-directory",
  "communication.field.admin-recipient-directory",
  "boarding.tab.rooms",
  "boarding.tab.permits",
  "boarding.tab.visits",
  "boarding.tab.discipline",
  "boarding.tab.counseling",
  "boarding.tab.attendance",
  "boarding.tab.assignments",
  "boarding.tab.facility-ops",
  "boarding.tab.facility-audits",
  "boarding.tab.facility-tickets",
  "boarding.action.assign-room",
  "boarding.action.request-permit",
  "boarding.action.request-visit",
  "boarding.action.process-visit",
  "boarding.action.process-permit",
  "boarding.action.export-permit-report",
  "boarding.action.export-room-occupancy",
  "boarding.action.record-discipline",
  "boarding.action.record-counseling",
  "boarding.action.manage-counseling-assignees",
  "boarding.action.resolve-discipline",
  "boarding.action.mark-attendance",
  "boarding.action.assign-staff",
  "boarding.action.record-audit",
  "boarding.action.create-facility-ticket",
  "boarding.action.resolve-facility-ticket",
  "boarding.field.student-identifiers",
  "boarding.field.counseling-student-identifiers",
  "boarding.field.counseling-notes",
  "boarding.field.permit-identifiers",
  "boarding.field.visit-contacts",
  "boarding.field.facility-audits",
  "boarding.field.facility-reporter",
  "healthcare.tab.visits",
  "healthcare.tab.records",
  "healthcare.tab.medicines",
  "healthcare.tab.overview",
  "healthcare.tab.daily-stats",
  "healthcare.action.create-visit",
  "healthcare.action.manage-records",
  "healthcare.action.manage-medicines",
  "healthcare.action.adjust-stock",
  "healthcare.action.export-report",
  "healthcare.action.manage-medicine-catalog",
  "healthcare.field.student-identifiers",
  "healthcare.field.medical-records",
  "healthcare.field.visit-details",
  "healthcare.field.medicine-inventory",
  "healthcare.field.stock-movements",
  "ppdb.tab.candidates",
  "ppdb.action.manage-interviews",
  "ppdb.action.cancel-interviews",
  "ppdb.action.create-candidate",
  "ppdb.action.import-candidates",
  "ppdb.action.export-candidates",
  "ppdb.action.update-stage",
  "ppdb.action.manage-selection-tracks",
  "ppdb.action.request-selection-decision",
  "ppdb.action.review-selection-decision",
  "ppdb.action.evaluate-entry-exam",
  "ppdb.action.evaluate-interview",
  "ppdb.action.evaluate-religious",
  "ppdb.action.manage-notes",
  "ppdb.action.upload-documents",
  "ppdb.action.download-documents",
  "ppdb.action.issue-bills",
  "ppdb.action.onboard-student",
  "ppdb.field.candidate-contact",
  "ppdb.field.candidate-directory",
  "ppdb.field.selection-status",
  "ppdb.field.interview-schedule",
  "ppdb.field.interviewers",
  "ppdb.field.interview-notes",
  "ppdb.field.assessment-scores",
  "ppdb.field.religious-assessment",
  "ppdb.field.internal-notes",
  "ppdb.field.document-status",
  "ppdb.field.billing-status",
  "ppdb.field.onboarding-status",
  "master-data.tab.entities",
  "master-data.tab.students",
  "master-data.tab.structure",
  "master-data.tab.buildings",
  "master-data.tab.rooms",
  "master-data.tab.classes",
  "master-data.tab.structure-map",
  "master-data.tab.naming",
  "master-data.tab.audit",
  "master-data.action.manage-students",
  "master-data.action.import-students",
  "master-data.action.export-students",
  "master-data.action.print-student-card",
  "master-data.action.manage-student-card-designs",
  "master-data.action.manage-structures",
  "master-data.action.import-structures",
  "master-data.action.export-structures",
  "master-data.action.manage-naming-series",
  "master-data.action.manage-references",
  "master-data.action.export-audit",
  "master-data.field.student-records",
  "master-data.field.student-identifiers",
  "master-data.field.student-contact",
  "master-data.field.student-personal-details",
  "master-data.field.student-health",
  "document.tab.all",
  "document.tab.incoming",
  "document.tab.outgoing",
  "document.tab.approval",
  "document.tab.archive",
  "document.tab.ocr",
  "document.action.create",
  "document.action.manage-templates",
  "document.action.select-letterhead",
  "document.action.select-signatory",
  "document.action.sign-letter",
  "document.action.transition-status",
  "document.action.upload-attachment",
  "document.action.download-attachment",
  "document.field.correspondents",
  "document.field.summary",
  "document.field.attachment-metadata",
  "hris.tab.employees",
  "hris.tab.attendance",
  "hris.tab.leave",
  "hris.tab.tracking",
  "hris.tab.shifts",
  "hris.tab.payroll",
  "hris.tab.performance",
  "hris.tab.hiring",
  "hris.tab.analytics",
  "hris.action.manage-employees",
  "hris.action.record-attendance",
  "hris.action.request-leave",
  "hris.action.review-leave",
  "hris.action.manage-shifts",
  "hris.action.manage-job-titles",
  "hris.action.submit-payroll",
  "hris.action.review-payroll",
  "hris.action.export-payroll",
  "hris.field.employee-directory",
  "hris.field.employee-contact",
  "hris.field.employee-account-link",
  "hris.field.attendance-records",
  "hris.field.leave-records",
  "hris.field.leave-reasons",
  "hris.field.shift-schedule",
  "hris.field.job-title-catalog",
  "hris.field.payroll-amounts",
  "ga.tab.facilities",
  "ga.tab.fleet",
  "ga.field.fleet-custodian",
  "ga.action.manage-fleet",
  "ga.action.inspect-fleet",
  "ga.action.record-fleet-trip",
  "ga.action.record-fleet-maintenance",
  "ga.action.record-asset-maintenance",
  "ga.tab.inventory",
  "ga.tab.procurement",
  "ga.tab.kitchen",
  "ga.action.manage-kitchen",
  "ga.action.plan-kitchen",
  "ga.action.produce-kitchen",
  "ga.action.request-procurement",
  "ga.action.review-procurement",
  "ga.action.issue-procurement",
  "ga.action.receive-procurement",
  "ga.field.procurement-prices",
  "ga.action.manage-assets",
  "ga.action.record-opname",
  "ga.action.dispose-assets",
  "ga.action.manage-inventory",
  "ga.action.adjust-stock",
  "ga.action.archive-inventory",
  "ga.field.asset-values",
  "ga.field.asset-custodian",
  "ga.field.inventory-costs",
  "ga.field.inventory-movements",
  "finance.tab.bills",
  "finance.tab.expenses",
  "finance.tab.ledger",
  "finance.tab.gateway",
  "finance.action.create-gateway-payment",
  "finance.action.issue-bill",
  "finance.action.manage-waiver-policy",
  "finance.action.schedule-bill-email",
  "finance.action.schedule-bill-portal",
  "finance.action.request-waiver",
  "finance.action.review-waiver",
  "finance.action.submit-payment",
  "finance.action.submit-expense",
  "finance.action.review-payment",
  "finance.action.approve-expense",
  "finance.action.manage-lock",
  "finance.action.export-ledger",
  "finance.field.student-billing",
  "finance.field.expense-requests",
  "finance.field.expense-approval",
  "finance.field.ledger",
  "finance.field.admin-summary",
  "finance.field.payment-proof",
  "library.tab.dashboard",
  "library.tab.catalog",
  "library.tab.circulation",
  "library.tab.digital",
  "library.action.manage-catalog",
  "library.action.manage-circulation",
  "library.action.manage-digital-assets",
  "library.field.circulation-roster",
  "library.field.student-circulation",
  "library.field.digital-assets",
  "cbt.tab.student-exam",
  "cbt.tab.dashboard",
  "cbt.tab.calendar",
  "cbt.tab.packages",
  "cbt.tab.questions",
  "cbt.tab.import",
  "cbt.tab.exams",
  "cbt.tab.monitor",
  "cbt.tab.results",
  "cbt.tab.settings",
  "cbt.field.participant-results",
  "cbt.field.student-roster",
  "cbt.field.answer-key",
  "cbt.field.question-explanation",
  "cbt.action.manage-questions",
  "cbt.action.manage-exams",
  "cbt.action.manage-assignments",
  "cbt.action.print-participant-cards",
  "cbt.action.manage-settings",
  "cbt.action.start-exam",
  "cbt.action.save-answer",
  "cbt.action.submit-exam",
  "cooperative.tab.pos",
  "cooperative.tab.inventory",
  "cooperative.tab.suppliers",
  "cooperative.tab.analytics",
  "cooperative.tab.wallets",
  "cooperative.tab.parent-monitoring",
  "cooperative.tab.staff",
  "cooperative.tab.transactions",
  "cooperative.action.process-sale",
  "cooperative.action.create-product",
  "cooperative.action.update-product",
  "cooperative.action.archive-product",
  "cooperative.action.adjust-stock",
  "cooperative.action.manage-product-categories",
  "cooperative.action.create-supplier",
  "cooperative.action.update-supplier",
  "cooperative.action.deactivate-supplier",
  "cooperative.action.manage-supplier-categories",
  "cooperative.action.manage-wallet-policy",
  "cooperative.action.top-up-wallet",
  "cooperative.action.print-wallet-card",
  "cooperative.action.manage-wallet-card-designs",
  "cooperative.field.product-costs",
  "cooperative.field.product-prices",
  "cooperative.field.wallet-identifiers",
  "cooperative.field.wallet-balances",
  "cooperative.field.supplier-contact",
  "cooperative.field.supplier-pic",
  "cooperative.field.parent-identities",
  "cooperative.field.parent-spending",
  "cooperative.field.transaction-identities",
  "cooperative.field.transaction-items",
  "cooperative.field.transaction-costs",
  "cooperative.field.wallet-ledger",
  "cooperative.field.staff-directory",
  "laundry.tab.scan",
  "laundry.tab.orders",
  "laundry.tab.quotas",
  "laundry.tab.labels",
  "laundry.tab.history",
  "laundry.tab.settings",
  "laundry.action.create-order",
  "laundry.action.transition-order",
  "laundry.action.cancel-order",
  "laundry.action.manage-settings",
  "laundry.field.student-directory",
  "laundry.field.student-identifiers",
  "laundry.field.order-details",
  "laundry.field.quota-financials",
  "alumni.tab.directory",
  "alumni.tab.tracer",
  "alumni.tab.community",
  "alumni.tab.donations",
  "alumni.action.record-graduation",
  "alumni.action.print-card",
  "alumni.action.manage-card-designs",
  "alumni.action.manage-tracer",
  "alumni.action.create-community-event",
  "alumni.action.transition-community-event",
  "alumni.field.directory",
  "alumni.field.eligible-students",
  "alumni.field.student-identifiers",
  "alumni.field.tracer-results",
  "alumni.field.tracer-identities",
  "alumni.field.community-events",
  "alumni.field.community-members",
  "users.tab.directory",
  "users.action.create-account",
  "users.action.update-profile",
  "users.action.manage-access",
  "users.action.change-status",
  "users.action.reset-password",
  "users.action.invite-guardian",
  "users.field.account-identity",
  "users.field.account-email",
  "users.field.account-role",
  "users.field.account-status",
  "users.field.module-access",
  "users.field.organization-unit",
  "users.field.linked-student-identity",
  "users.field.linked-student-identifiers",
  "users.field.guardian-links",
  "users.field.security-status",
  "donation.tab.overview",
  "donation.tab.campaigns",
  "donation.tab.donors",
  "donation.tab.transactions",
  "donation.tab.waqf",
  "donation.action.manage-campaigns",
  "donation.action.manage-donors",
  "donation.action.manage-waqf-assets",
  "donation.action.record-transactions",
  "donation.action.void-transactions",
  "donation.action.export-report",
  "donation.field.donor-identities",
  "donation.field.donor-contact",
  "donation.field.donation-amounts",
  "donation.field.transaction-notes",
  "donation.field.campaign-financials",
  "donation.field.waqf-details",
  "donation.field.receipt-identifiers",
  "crm.tab.directory",
  "crm.tab.pipeline",
  "crm.tab.broadcast",
  "crm.tab.analytics",
  "crm.action.manage-contacts",
  "crm.action.record-interactions",
  "crm.action.preview-audience",
  "crm.action.send-broadcast",
  "crm.field.contact-identities",
  "crm.field.contact-channels",
  "crm.field.lifecycle-stage",
  "crm.field.marketing-consent",
  "crm.field.interaction-history",
  "crm.field.analytics-metrics",
  "crm.field.broadcast-audience",
  "marketplace.tab.storefront",
  "marketplace.tab.orders",
  "marketplace.tab.inventory",
  "marketplace.tab.analytics",
  "marketplace.action.manage-products",
  "marketplace.action.adjust-stock",
  "marketplace.action.create-order",
  "marketplace.action.transition-order",
  "marketplace.field.product-catalog",
  "marketplace.field.product-prices",
  "marketplace.field.stock-balances",
  "marketplace.field.order-identities",
  "marketplace.field.order-values",
  "marketplace.field.order-items",
  "marketplace.field.order-status",
  "marketplace.field.inventory-movements",
  "marketplace.field.analytics-metrics",
] as const satisfies readonly RolePermissionId[];

const USER_OVERRIDABLE_ROLE_PERMISSION_SET = new Set<string>(USER_OVERRIDABLE_ROLE_PERMISSION_IDS);

/** Static role ceiling for a tab/action/field. Unlike runtime access, this
 * reports whether an Admin may assign the permission to an account. */
export function isRolePermissionAssignable(role: UserRole, permissionId: string): permissionId is RolePermissionId {
  const allowedRoles: readonly UserRole[] = ROLE_PERMISSION_POLICIES[permissionId as RolePermissionId];
  if (!allowedRoles?.includes(role)) return false;
  const moduleId = permissionId.split(".")[0] as ModuleId;
  if (!isModuleAssignableToRole(role, moduleId)) return false;
  const parentTabs = getRolePermissionParentTabs(permissionId);
  if (parentTabs.length > 0 && !parentTabs.some((parentTabId) => {
    const parentRoles: readonly UserRole[] = ROLE_PERMISSION_POLICIES[parentTabId];
    return parentRoles?.includes(role) === true
      && isModuleAssignableToRole(role, parentTabId.split(".")[0] as ModuleId);
  })) return false;
  return getRolePermissionRequiredParents(permissionId).every((parentId) => {
    const parentRoles: readonly UserRole[] = ROLE_PERMISSION_POLICIES[parentId];
    return parentRoles?.includes(role) === true
      && isModuleAssignableToRole(role, parentId.split(".")[0] as ModuleId);
  });
}

/** Return detailed permissions supported for per-account configuration. */
export function getUserOverridableRolePermissionIds(role: UserRole): RolePermissionId[] {
  return USER_OVERRIDABLE_ROLE_PERMISSION_IDS.filter((permissionId) =>
    isRolePermissionAssignable(role, permissionId),
  );
}

/** Return only the tab/action/field permissions granted by the immutable role baseline. */
export function getRolePermissionIds(role: UserRole): RolePermissionId[] {
  return (Object.keys(ROLE_PERMISSION_POLICIES) as RolePermissionId[]).filter((permissionId) =>
    isRolePermissionAssignable(role, permissionId),
  );
}

/** Validate per-account tab/action/field choices within the immutable role baseline. */
export function isValidRolePermissionOverrides(value: unknown, role: UserRole): value is Partial<Record<RolePermissionId, boolean>> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const entries = Object.entries(value);
  if (role === "SuperAdmin" && entries.length > 0) return false;
  if (entries.length > USER_OVERRIDABLE_ROLE_PERMISSION_IDS.length) return false;
  return entries.every(([permissionId, allowed]) =>
    typeof allowed === "boolean"
      && USER_OVERRIDABLE_ROLE_PERMISSION_SET.has(permissionId)
      && isRolePermissionAssignable(role, permissionId)
      && (allowed !== true || getRolePermissionParentTabs(permissionId).length === 0
        || getRolePermissionParentTabs(permissionId).some((parentTabId) =>
          isRolePermissionAssignable(role, parentTabId)
            && (value as Record<string, boolean>)[parentTabId] !== false))
      && (allowed !== true || getRolePermissionRequiredParents(permissionId).every((parentId) =>
        isRolePermissionAssignable(role, parentId)
          && (value as Record<string, boolean>)[parentId] !== false)),
  );
}

/**
 * Keep only valid per-account granular overrides inside the immutable role
 * ceiling. This is normalization, not an effective-access check: a Pegawai
 * grant must survive storage even though the role has no module access until
 * an explicit module grant is evaluated alongside it.
 */
export function normalizeUserRolePermissionOverrides(
  role: UserRole,
  value: unknown,
): Partial<Record<RolePermissionId, boolean>> {
  if (role === "SuperAdmin" || !value || typeof value !== "object" || Array.isArray(value)) return {};
  const candidate = Object.fromEntries(
    Object.entries(value as Record<string, unknown>)
      .filter(([permissionId, allowed]) =>
        USER_OVERRIDABLE_ROLE_PERMISSION_SET.has(permissionId) && typeof allowed === "boolean",
      ),
  ) as Partial<Record<RolePermissionId, boolean>>;
  return isValidRolePermissionOverrides(candidate, role) ? candidate : {};
}
/**
 * Detect newly enabled sub-module access that an actor cannot administer.
 * New granular grants must be within the actor's module-administration scope.
 * Explicit `true` selections require scope even while the parent module is
 * disabled, so a dormant choice cannot become active later without approval.
 * Existing explicit grants are preserved when an account is edited without
 * changing its role or that granular choice.
 */
export function findUnauthorizedRolePermissionGrants(
  actorRole: UserRole,
  actorPermissions: Record<string, boolean> | null | undefined,
  targetRole: UserRole,
  targetPermissions: Record<string, boolean> | null | undefined,
  previousTargetRole?: UserRole | null,
  previousTargetPermissions?: Record<string, boolean> | null,
): RolePermissionId[] {
  if (actorRole === "SuperAdmin") return [];
  const actorAllowedModules = new Set(getAllowedModulesForUser(actorRole, actorPermissions));
  return getRolePermissionIds(targetRole).filter((permissionId) => {
    const wasAllowed = previousTargetRole
      ? isRolePermissionAllowed(previousTargetRole, permissionId, previousTargetPermissions)
      : false;
    const isAllowed = isRolePermissionAllowed(targetRole, permissionId, targetPermissions);
    const unchangedExplicitGrant = previousTargetRole === targetRole
      && previousTargetPermissions?.[permissionId] === true
      && targetPermissions?.[permissionId] === true;
    const isNewExplicitGrant = targetPermissions?.[permissionId] === true && !unchangedExplicitGrant;
    const isNewRoleGrant = Boolean(previousTargetRole) && isAllowed && !wasAllowed;
    const moduleId = permissionId.split(".")[0] as ModuleId;
    return (isNewExplicitGrant || isNewRoleGrant) && !actorAllowedModules.has(moduleId);
  });
}

export type LibraryStudentScope =
  | { kind: "tenant" }
  | { kind: "linked-student"; studentId: string }
  | { kind: "denied" };

/** Resolve the row scope used by the library snapshot. Learners must be linked to one record. */
export function libraryStudentScope(role: string, linkedSantriId: unknown): LibraryStudentScope {
  if (role === "Santri") {
    const studentId = typeof linkedSantriId === "string" ? linkedSantriId.trim() : "";
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(studentId)
      ? { kind: "linked-student", studentId }
      : { kind: "denied" };
  }
  return ["Admin", "SuperAdmin", "Ustadz"].includes(role) ? { kind: "tenant" } : { kind: "denied" };
}

/**
 * Evaluate a role-level tab/action/field policy, also honoring the parent
 * module's per-account deny. Missing/unknown policies are denied.
 */
export function isRolePermissionAllowed(
  role: UserRole,
  permissionId: string,
  userPermissions?: Record<string, boolean> | null,
): permissionId is RolePermissionId {
  const allowedRoles: readonly UserRole[] = ROLE_PERMISSION_POLICIES[permissionId as RolePermissionId];
  if (!allowedRoles) return false;
  const moduleId = permissionId.split(".")[0] as ModuleId;
  if (!ALL_SYSTEM_MODULE_IDS.includes(moduleId) || !isModuleAccessible(role, moduleId, userPermissions)) return false;
  if (!allowedRoles.includes(role)) return false;
  const parentTabs = getRolePermissionParentTabs(permissionId);
  if (parentTabs.length > 0 && !parentTabs.some((parentTabId) =>
    isRolePermissionAllowed(role, parentTabId, userPermissions))) return false;
  const requiredParents = getRolePermissionRequiredParents(permissionId);
  if (requiredParents.some((parentId) => !isRolePermissionAllowed(role, parentId, userPermissions))) return false;
  // Paper signatories are explicitly designated per account by an administrator.
  if (permissionId === "document.action.sign-letter") return userPermissions?.[permissionId] === true;
  if (permissionId.startsWith("boarding.") && permissionId.includes("counseling")) {
    return userPermissions?.[permissionId] === true;
  }
  if (role === "SuperAdmin") return true;
  // Role policies are the maximum. An account may choose among supported
  // permissions in that baseline, but a stored true cannot add a role the
  // account does not have or bypass a disabled parent module.
  if (USER_OVERRIDABLE_ROLE_PERMISSION_SET.has(permissionId)
    && userPermissions && Object.prototype.hasOwnProperty.call(userPermissions, permissionId)) {
    return userPermissions[permissionId] === true;
  }
  // Existing customized academic accounts must explicitly opt into the new tab.
  if (["academic.tab.attendance", "academic.action.export-attendance"].includes(permissionId) && userPermissions
    && Object.keys(userPermissions).some(key => key.startsWith("academic."))) return false;
  // Pegawai access is opt-in at both module and feature level.
  if (role === "Pegawai") return false;
  return true;
}

/**
 * Reject malformed or unknown permission keys at API boundaries.
 */
export function isValidModulePermissions(value: unknown): value is Record<string, boolean> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const entries = Object.entries(value);
  if (entries.length > ALL_SYSTEM_MODULE_IDS.length + Object.keys(ROLE_PERMISSION_POLICIES).length) return false;
  return entries.every(([permissionId, enabled]) => {
    if (ALL_SYSTEM_MODULE_IDS.includes(permissionId as ModuleId)) return typeof enabled === "boolean";
    // Profile storage keeps module and granular choices in one JSON object.
    // The role policy remains the ceiling for both true and false selections.
    return USER_OVERRIDABLE_ROLE_PERMISSION_SET.has(permissionId) && typeof enabled === "boolean";
  });
}

/**
 * Evaluates whether a user with a given role and per-user modulePermissions map can access a module.
 *
 * Rules:
 * 1. SuperAdmin has access to all modules, cross-tenant, and permissions cannot be reduced.
 * 2. Platform-only modules ('settings') are strictly restricted to SuperAdmin and cannot be granted to tenant Admin or other roles.
 * 3. Pesantren Admin has access to all tenant-scoped ERP modules by default.
 * 4. The role baseline is a hard ceiling. Per-user modulePermissions may
 *    remove access, but cannot elevate a learner/staff role into another role's
 *    module set. Missing keys fall back to the role baseline.
 */
export function isModuleAccessible(
  role: UserRole,
  moduleId: ModuleId,
  userPermissions?: Record<string, boolean> | null
): boolean {
  // Modules outside the initial release cannot be re-enabled by stale or custom grants.
  if (!ALL_SYSTEM_MODULE_IDS.includes(moduleId)) return false;
  if (role === 'Public') return false;
  if (role === 'SuperAdmin') return true;

  // Platform-only modules can NEVER be accessed by tenant roles
  if (PLATFORM_ONLY_MODULES.includes(moduleId)) {
    return false;
  }

  // The role's default modules are inherited; assignment ceilings are not.
  const roleBaseline = ROLE_MODULES[role] || [];
  if (!isModuleAssignableToRole(role, moduleId)) return false;

  if (!roleBaseline.includes(moduleId)) {
    return Boolean(userPermissions && typeof userPermissions === 'object'
      && Object.prototype.hasOwnProperty.call(userPermissions, moduleId)
      && userPermissions[moduleId] === true);
  }

  // A per-user override may only remove an allowed baseline module.
  if (userPermissions && typeof userPermissions === 'object' && moduleId in userPermissions) {
    return userPermissions[moduleId] === true;
  }

  return true;
}

/**
 * Returns the exhaustive list of modules allowed for a specific user under the tenant policy.
 */
export function getAllowedModulesForUser(
  role: UserRole,
  userPermissions?: Record<string, boolean> | null
): ModuleId[] {
  if (role === 'Public') return [];
  if (role === 'SuperAdmin') return [...ALL_SYSTEM_MODULE_IDS];

  return ALL_SYSTEM_MODULE_IDS.filter((modId) =>
    isModuleAccessible(role, modId, userPermissions)
  );
}


/**
 * Modules that would become newly accessible to a target but are outside the
 * acting administrator's own scope. Existing grants are preserved so a
 * restricted Admin can edit or disable an existing account; new grants must
 * remain within the actor's current authority.
 */
export function findUnauthorizedModuleGrants(
  actorRole: UserRole,
  actorPermissions: Record<string, boolean> | null | undefined,
  targetRole: UserRole,
  targetPermissions: Record<string, boolean> | null | undefined,
  previousTargetRole?: UserRole | null,
  previousTargetPermissions?: Record<string, boolean> | null,
): ModuleId[] {
  const previousTargetExplicitGrants = new Set(
    Object.entries(previousTargetPermissions || {})
      .filter(([, allowed]) => allowed === true)
      .map(([moduleId]) => moduleId as ModuleId),
  );
  const outOfRoleGrants = Object.entries(targetPermissions || {})
    .filter(([moduleId, allowed]) => allowed === true
      && ALL_SYSTEM_MODULE_IDS.includes(moduleId as ModuleId)
      && !isModuleAssignableToRole(targetRole, moduleId as ModuleId)
      && !previousTargetExplicitGrants.has(moduleId as ModuleId))
    .map(([moduleId]) => moduleId as ModuleId);

  if (actorRole === "SuperAdmin") return outOfRoleGrants;

  const actorAllowed = new Set(getAllowedModulesForUser(actorRole, actorPermissions));
  const previousTargetAllowed = previousTargetRole
    ? new Set(getAllowedModulesForUser(previousTargetRole, previousTargetPermissions))
    : new Set<ModuleId>();

  return [...new Set([...outOfRoleGrants, ...getAllowedModulesForUser(targetRole, targetPermissions).filter(
    (moduleId) => !actorAllowed.has(moduleId) && !previousTargetAllowed.has(moduleId),
  )])];
}
