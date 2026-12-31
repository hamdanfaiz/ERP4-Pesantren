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
  Pegawai: ['hris', 'cooperative', 'laundry', 'donation', 'finance', 'communication'],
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
  "library.action.manage-fines": ["Admin", "SuperAdmin"],
  "library.action.issue-fine": ["Admin", "SuperAdmin"],
  "library.field.circulation-roster": ["Admin", "SuperAdmin", "Ustadz"],
  "library.field.student-circulation": ["Admin", "SuperAdmin", "Ustadz", "Santri"],
  "library.field.digital-assets": ["Admin", "SuperAdmin", "Ustadz", "Santri"],
  "library.field.fine-assessments": ["Admin", "SuperAdmin"],

  // Communication screens and audience analytics have different audiences.
  "communication.tab.announcements": ["Admin", "SuperAdmin", "Ustadz", "Walisantri"],
  "communication.tab.helpdesk": ["Admin", "SuperAdmin", "Ustadz", "Pegawai", "Walisantri"],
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
  "communication.action.assign-ticket": ["Admin", "SuperAdmin"],
  "communication.action.transition-ticket": ["Admin", "SuperAdmin", "Ustadz", "Pegawai"],
  "communication.action.send-message": ["Admin", "SuperAdmin", "Ustadz", "Walisantri"],
  "communication.action.update-message-status": ["Admin", "SuperAdmin", "Ustadz", "Walisantri"],
  "communication.field.audience-metrics": ["Admin", "SuperAdmin"],
  "communication.field.ticket-roster": ["Admin", "SuperAdmin"],
  "communication.field.own-ticket": ["Admin", "SuperAdmin", "Ustadz", "Walisantri"],
  "communication.field.assigned-tickets": ["Admin", "SuperAdmin", "Ustadz", "Pegawai"],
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
  "boarding.tab.counseling-consent": ["Santri", "Walisantri"],
  "boarding.tab.attendance": ["Admin", "SuperAdmin", "Ustadz"],
  "boarding.tab.gate-events": ["Admin", "SuperAdmin"],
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
  "boarding.action.correct-counseling": ["Admin", "SuperAdmin", "Ustadz"],
  "boarding.action.review-counseling-access": ["Admin", "SuperAdmin"],
  "boarding.action.respond-counseling-consent": ["Santri", "Walisantri"],
  "boarding.action.read-counseling-summary": ["Santri", "Walisantri"],
  "boarding.action.publish-counseling-summary": ["Ustadz"],
  "boarding.action.manage-counseling-assignees": ["Ustadz"],
  "boarding.action.manage-counseling-output": ["Ustadz"],
  "boarding.action.manage-counseling-attachments": ["Ustadz"],
  "boarding.action.read-counseling-attachments": ["Admin", "SuperAdmin", "Ustadz"],
  "boarding.action.print-counseling": ["Admin", "SuperAdmin", "Ustadz"],
  "boarding.action.export-counseling": ["Admin", "SuperAdmin", "Ustadz"],
  "boarding.action.resolve-discipline": ["Admin", "SuperAdmin", "Ustadz"],
  "boarding.action.mark-attendance": ["Admin", "SuperAdmin", "Ustadz"],
  "boarding.action.manage-gate-devices": ["Admin", "SuperAdmin"],
  "boarding.action.import-gate-events": ["Admin", "SuperAdmin"],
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
  "cooperative.tab.inventory": ["Admin", "SuperAdmin"],
  "cooperative.tab.suppliers": ["Admin", "SuperAdmin"],
  "cooperative.tab.analytics": ["Admin", "SuperAdmin"],
  "cooperative.tab.wallets": ["Admin", "SuperAdmin"],
  "cooperative.tab.parent-monitoring": ["Admin", "SuperAdmin"],
  "cooperative.tab.staff": ["Admin", "SuperAdmin"],
  "cooperative.tab.transactions": ["Admin", "SuperAdmin"],
  "cooperative.action.process-sale": ["Admin", "SuperAdmin", "Pegawai"],
  "cooperative.action.create-product": ["Admin", "SuperAdmin"],
  "cooperative.action.update-product": ["Admin", "SuperAdmin"],
  "cooperative.action.archive-product": ["Admin", "SuperAdmin"],
  "cooperative.action.adjust-stock": ["Admin", "SuperAdmin"],
  "cooperative.action.manage-product-categories": ["Admin", "SuperAdmin"],
  "cooperative.action.create-supplier": ["Admin", "SuperAdmin"],
  "cooperative.action.update-supplier": ["Admin", "SuperAdmin"],
  "cooperative.action.deactivate-supplier": ["Admin", "SuperAdmin"],
  "cooperative.action.manage-supplier-categories": ["Admin", "SuperAdmin"],
  "cooperative.action.manage-wallet-policy": ["Admin", "SuperAdmin"],
  "cooperative.action.top-up-wallet": ["Admin", "SuperAdmin"],
  "cooperative.action.print-wallet-card": ["Admin", "SuperAdmin"],
  "cooperative.action.manage-wallet-card-designs": ["Admin", "SuperAdmin"],
  "cooperative.field.product-costs": ["Admin", "SuperAdmin"],
  "cooperative.field.product-prices": ["Admin", "SuperAdmin", "Pegawai"],
  "cooperative.field.wallet-identifiers": ["Admin", "SuperAdmin", "Pegawai"],
  "cooperative.field.wallet-balances": ["Admin", "SuperAdmin", "Pegawai"],
  "cooperative.field.supplier-contact": ["Admin", "SuperAdmin"],
  "cooperative.field.supplier-pic": ["Admin", "SuperAdmin"],
  "cooperative.field.parent-identities": ["Admin", "SuperAdmin"],
  "cooperative.field.parent-spending": ["Admin", "SuperAdmin"],
  "cooperative.field.transaction-identities": ["Admin", "SuperAdmin"],
  "cooperative.field.transaction-items": ["Admin", "SuperAdmin"],
  "cooperative.field.transaction-costs": ["Admin", "SuperAdmin"],
  "cooperative.field.wallet-ledger": ["Admin", "SuperAdmin"],
  "cooperative.field.staff-directory": ["Admin", "SuperAdmin"],

  // Laundry contains student identifiers and operational cost estimates.
  // Keep its account-level controls within the existing Admin role ceiling.
  "laundry.tab.scan": ["Admin", "SuperAdmin", "Pegawai"],
  "laundry.tab.orders": ["Admin", "SuperAdmin", "Pegawai"],
  "laundry.tab.quotas": ["Admin", "SuperAdmin"],
  "laundry.tab.labels": ["Admin", "SuperAdmin"],
  "laundry.tab.history": ["Admin", "SuperAdmin"],
  "laundry.tab.settings": ["Admin", "SuperAdmin"],
  "laundry.action.create-order": ["Admin", "SuperAdmin", "Pegawai"],
  "laundry.action.transition-order": ["Admin", "SuperAdmin", "Pegawai"],
  "laundry.action.cancel-order": ["Admin", "SuperAdmin"],
  "laundry.action.manage-settings": ["Admin", "SuperAdmin"],
  "laundry.field.student-directory": ["Admin", "SuperAdmin", "Pegawai"],
  "laundry.field.student-identifiers": ["Admin", "SuperAdmin", "Pegawai"],
  "laundry.field.order-details": ["Admin", "SuperAdmin", "Pegawai"],
  "laundry.field.quota-financials": ["Admin", "SuperAdmin"],

  // Alumni data includes graduate identities, tracer outcomes, and community
  // event details; each dataset and its mutations can be limited per account.
  "alumni.tab.directory": ["Admin", "SuperAdmin"],
  "alumni.tab.tracer": ["Admin", "SuperAdmin"],
  "alumni.tab.community": ["Admin", "SuperAdmin"],
  "alumni.tab.donations": ["Admin", "SuperAdmin"],
  "alumni.action.record-graduation": ["Admin", "SuperAdmin"],
  "alumni.action.print-card": ["Admin", "SuperAdmin"],
  "alumni.action.manage-card-designs": ["Admin", "SuperAdmin"],
  "alumni.action.manage-tracer": ["Admin", "SuperAdmin"],
  "alumni.action.create-community-event": ["Admin", "SuperAdmin"],
  "alumni.action.transition-community-event": ["Admin", "SuperAdmin"],
  "alumni.field.directory": ["Admin", "SuperAdmin"],
  "alumni.field.eligible-students": ["Admin", "SuperAdmin"],
  "alumni.field.student-identifiers": ["Admin", "SuperAdmin"],
  "alumni.field.tracer-results": ["Admin", "SuperAdmin"],
  "alumni.field.tracer-identities": ["Admin", "SuperAdmin"],
  "alumni.field.community-events": ["Admin", "SuperAdmin"],
  "alumni.field.community-members": ["Admin", "SuperAdmin"],

  // User administration is tenant-scoped and role-restricted. Account-level
  // overrides may narrow directory visibility and the operations an Admin
  // account can perform, but cannot bypass the Admin/SuperAdmin ceiling.
  "users.tab.directory": ["Admin", "SuperAdmin"],
  "users.action.create-account": ["Admin", "SuperAdmin"],
  "users.action.update-profile": ["Admin", "SuperAdmin"],
  "users.action.manage-access": ["Admin", "SuperAdmin"],
  "users.action.change-status": ["Admin", "SuperAdmin"],
  "users.action.reset-password": ["Admin", "SuperAdmin"],
  "users.action.invite-guardian": ["Admin", "SuperAdmin"],
  "users.field.account-identity": ["Admin", "SuperAdmin"],
  "users.field.account-email": ["Admin", "SuperAdmin"],
  "users.field.account-role": ["Admin", "SuperAdmin"],
  "users.field.account-status": ["Admin", "SuperAdmin"],
  "users.field.module-access": ["Admin", "SuperAdmin"],
  "users.field.organization-unit": ["Admin", "SuperAdmin"],
  "users.field.linked-student-identity": ["Admin", "SuperAdmin"],
  "users.field.linked-student-identifiers": ["Admin", "SuperAdmin"],
  "users.field.guardian-links": ["Admin", "SuperAdmin"],
  "users.field.security-status": ["Admin", "SuperAdmin"],

  // Donation records contain donor PII and financial transactions. Account
  // level choices may narrow Admin access but do not grant a new role.
  "donation.tab.overview": ["Admin", "SuperAdmin"],
  "donation.tab.campaigns": ["Admin", "SuperAdmin"],
  "donation.tab.donors": ["Admin", "SuperAdmin"],
  "donation.tab.transactions": ["Admin", "SuperAdmin", "Pegawai"],
  "donation.tab.waqf": ["Admin", "SuperAdmin"],
  "donation.action.manage-campaigns": ["Admin", "SuperAdmin"],
  "donation.action.manage-donors": ["Admin", "SuperAdmin"],
  "donation.action.manage-waqf-assets": ["Admin", "SuperAdmin"],
  "donation.action.record-transactions": ["Admin", "SuperAdmin", "Pegawai"],
  "donation.action.void-transactions": ["Admin", "SuperAdmin"],
  "donation.action.export-report": ["Admin", "SuperAdmin"],
  "donation.field.donor-identities": ["Admin", "SuperAdmin", "Pegawai"],
  "donation.field.donor-contact": ["Admin", "SuperAdmin"],
  "donation.field.donation-amounts": ["Admin", "SuperAdmin", "Pegawai"],
  "donation.field.transaction-notes": ["Admin", "SuperAdmin", "Pegawai"],
  "donation.field.campaign-financials": ["Admin", "SuperAdmin"],
  "donation.field.waqf-details": ["Admin", "SuperAdmin"],
  "donation.field.receipt-identifiers": ["Admin", "SuperAdmin", "Pegawai"],

  // CRM stores contact identifiers, consent history, and communication logs.
  "crm.tab.directory": ["Admin", "SuperAdmin"],
  "crm.tab.pipeline": ["Admin", "SuperAdmin"],
  "crm.tab.broadcast": ["Admin", "SuperAdmin"],
  "crm.tab.analytics": ["Admin", "SuperAdmin"],
  "crm.action.manage-contacts": ["Admin", "SuperAdmin"],
  "crm.action.record-interactions": ["Admin", "SuperAdmin"],
  "crm.action.preview-audience": ["Admin", "SuperAdmin"],
  "crm.action.send-broadcast": ["Admin", "SuperAdmin"],
  "crm.field.contact-identities": ["Admin", "SuperAdmin"],
  "crm.field.contact-channels": ["Admin", "SuperAdmin"],
  "crm.field.lifecycle-stage": ["Admin", "SuperAdmin"],
  "crm.field.marketing-consent": ["Admin", "SuperAdmin"],
  "crm.field.interaction-history": ["Admin", "SuperAdmin"],
  "crm.field.analytics-metrics": ["Admin", "SuperAdmin"],
  "crm.field.broadcast-audience": ["Admin", "SuperAdmin"],
  "marketplace.tab.storefront": ["Admin", "SuperAdmin"],
  "marketplace.tab.orders": ["Admin", "SuperAdmin"],
  "marketplace.tab.inventory": ["Admin", "SuperAdmin"],
  "marketplace.tab.analytics": ["Admin", "SuperAdmin"],
  "marketplace.action.manage-products": ["Admin", "SuperAdmin"],
  "marketplace.action.adjust-stock": ["Admin", "SuperAdmin"],
  "marketplace.action.create-order": ["Admin", "SuperAdmin"],
  "marketplace.action.transition-order": ["Admin", "SuperAdmin"],
  "marketplace.field.product-catalog": ["Admin", "SuperAdmin"],
  "marketplace.field.product-prices": ["Admin", "SuperAdmin"],
  "marketplace.field.stock-balances": ["Admin", "SuperAdmin"],
  "marketplace.field.order-identities": ["Admin", "SuperAdmin"],
  "marketplace.field.order-values": ["Admin", "SuperAdmin"],
  "marketplace.field.order-items": ["Admin", "SuperAdmin"],
  "marketplace.field.order-status": ["Admin", "SuperAdmin"],
  "marketplace.field.inventory-movements": ["Admin", "SuperAdmin"],
  "marketplace.field.analytics-metrics": ["Admin", "SuperAdmin"],
} as const satisfies Record<string, readonly UserRole[]>;

export type RolePermissionId = keyof typeof ROLE_PERMISSION_POLICIES;
export type RoleTabPermissionId = Extract<RolePermissionId, `${string}.tab.${string}`>;

/**
 * The tab(s) that contain a subordinate action or data field. When a
 * permission is attached to more than one tab, at least one of those tabs
 * must remain available for the account. This relationship is also enforced
 * by `isRolePermissionAllowed`, so hiding a parent tab cannot be bypassed by
 * calling a protected API directly.
 */
export const ROLE_PERMISSION_PARENT_TABS = {
  "dashboard.field.admissions-summary": ["dashboard.tab.overview"],
  "dashboard.field.student-summary": ["dashboard.tab.overview"],
  "dashboard.field.finance-summary": ["dashboard.tab.overview"],
  "dashboard.field.operational-signals": ["dashboard.tab.overview"],
  "dashboard.action.export-summary": ["dashboard.tab.overview"],

  "intelligence.field.operational-metrics": [
    "intelligence.tab.executive", "intelligence.tab.predictive", "intelligence.tab.tahfidz-ai",
    "intelligence.tab.warehouse", "intelligence.tab.knowledge",
  ],
  "intelligence.field.tahfidz-leaderboard": ["intelligence.tab.tahfidz-ai"],
  "intelligence.field.document-search": ["intelligence.tab.knowledge"],

  "enterprise.action.manage-units": ["enterprise.tab.registry"],
  "enterprise.action.map-master-data": ["enterprise.tab.registry"],
  "enterprise.action.map-finance-records": ["enterprise.tab.registry"],
  "enterprise.field.unit-summary": ["enterprise.tab.dashboard", "enterprise.tab.registry"],
  "enterprise.field.unit-directory": ["enterprise.tab.dashboard", "enterprise.tab.registry", "enterprise.tab.transfers", "enterprise.tab.billing", "enterprise.tab.analytics"],
  "enterprise.field.unit-location": ["enterprise.tab.registry"],
  "enterprise.field.audit-history": ["enterprise.tab.registry"],
  "enterprise.field.master-data-records": ["enterprise.tab.registry"],
  "enterprise.field.finance-mapping-records": ["enterprise.tab.registry"],
  "enterprise.field.finance-bills": ["enterprise.tab.billing", "enterprise.tab.analytics"],
  "enterprise.field.finance-expenses": ["enterprise.tab.transfers", "enterprise.tab.analytics"],
  "enterprise.field.finance-ledger": ["enterprise.tab.transfers"],
  "enterprise.field.finance-amounts": ["enterprise.tab.transfers", "enterprise.tab.billing", "enterprise.tab.analytics"],

  "erp.action.manage-plans": ["erp.tab.budget"],
  "erp.action.manage-accounting": ["erp.tab.accounting"],
  "erp.action.create-journal": ["erp.tab.accounting"],
  "erp.action.post-journal": ["erp.tab.accounting"],
  "erp.action.close-period": ["erp.tab.accounting"],
  "erp.action.reopen-period": ["erp.tab.accounting"],
  "erp.field.accounting-amounts": ["erp.tab.accounting"],
  "erp.field.consolidation-data": ["erp.tab.accounting"],
  "erp.action.approve-plans": ["erp.tab.approvals"],
  "erp.action.close-plans": ["erp.tab.budget"],
  "erp.action.map-legacy-unit": ["erp.tab.budget"],
  "erp.action.export-budget-realization": ["erp.tab.expenses"],
  "erp.action.export-cashflow": ["erp.tab.cashflow"],
  "erp.action.export-tax-register": ["erp.tab.accounting"],
  "erp.action.export-accounting-reports": ["erp.tab.accounting"],
  "erp.action.export-restricted-funds": ["erp.tab.accounting"],
  "erp.action.export-consolidation": ["erp.tab.accounting"],
  "erp.field.budget-plans": ["erp.tab.budget", "erp.tab.forecast", "erp.tab.expenses", "erp.tab.approvals", "erp.tab.cashflow"],
  "erp.field.budget-allocations": ["erp.tab.budget", "erp.tab.forecast", "erp.tab.expenses", "erp.tab.cashflow"],
  "erp.field.budget-actuals": ["erp.tab.forecast", "erp.tab.expenses", "erp.tab.cashflow"],
  "erp.field.finance-ledger": ["erp.tab.books", "erp.tab.cashflow"],
  "erp.field.finance-bills": ["erp.tab.statements"],
  "erp.field.finance-expenses": ["erp.tab.statements"],
  "erp.field.finance-amounts": ["erp.tab.books", "erp.tab.statements", "erp.tab.cashflow"],

  "tahfidz.action.manage-halaqah": ["tahfidz.tab.halaqah"],
  "tahfidz.action.record-setoran": ["tahfidz.tab.records"],
  "tahfidz.action.manage-targets": ["tahfidz.tab.targets"],
  "tahfidz.action.export-report": ["tahfidz.tab.records"],
  "tahfidz.action.manage-sessions": ["tahfidz.tab.talaqqi", "tahfidz.tab.exams"],
  "tahfidz.action.print-certificate": ["tahfidz.tab.exams"],
  "tahfidz.action.issue-certificate": ["tahfidz.tab.exams"],
  "tahfidz.action.manage-exam-rubrics": ["tahfidz.tab.exams"],
  "tahfidz.action.assess-audio": ["tahfidz.tab.records"],
  "tahfidz.action.comment-student": ["tahfidz.tab.dashboard"],
  "tahfidz.action.send-reminders": ["tahfidz.tab.dashboard"],
  "tahfidz.action.submit-peer-review": ["tahfidz.tab.peer-review"],
  "tahfidz.action.moderate-peer-review": ["tahfidz.tab.peer-review"],
  "tahfidz.field.record-notes": ["tahfidz.tab.records"],
  "tahfidz.field.recorded-by": ["tahfidz.tab.records"],
  "tahfidz.field.follow-ups": ["tahfidz.tab.dashboard"],

  "lms.action.manage-categories": ["lms.tab.categories"],
  "lms.action.manage-courses": ["lms.tab.courses"],
  "lms.action.manage-content": ["lms.tab.courses"],
  "lms.action.manage-assignments": ["lms.tab.assessments"],
  "lms.action.manage-enrollments": ["lms.tab.courses"],
  "lms.action.submit-assignment": ["lms.tab.submissions"],
  "lms.action.track-progress": ["lms.tab.dashboard"],
  "lms.action.save-private-note": ["lms.tab.courses"],
  "lms.action.comment-material": ["lms.tab.courses"],
  "lms.action.grade-submission": ["lms.tab.submissions"],
  "lms.field.instructor-directory": ["lms.tab.instructor"],
  "lms.field.student-roster": ["lms.tab.courses"],
  "lms.field.submission-roster": ["lms.tab.submissions"],
  "lms.field.material-comments": ["lms.tab.courses"],
  "lms.field.private-learning-notes": ["lms.tab.courses"],
  "lms.field.student-submission-feedback": ["lms.tab.submissions"],

  "academic.action.map-class-units": ["academic.tab.subjects"],
  "academic.action.record-attendance": ["academic.tab.attendance"],
  "academic.action.lock-attendance": ["academic.tab.attendance"],
  "academic.action.export-attendance": ["academic.tab.attendance"],
  "academic.field.attendance-roster": ["academic.tab.attendance"],
  "academic.action.write-schedule": ["academic.tab.schedule"],
  "academic.action.write-journal": ["academic.tab.journal"],
  "academic.action.write-assessment": ["academic.tab.assessment"],
  "academic.action.manage-report-card": ["academic.tab.report-card"],
  "academic.action.export-class-report": ["academic.tab.report-card"],
  "academic.action.manage-diniyah": ["academic.tab.curricula"],
  "academic.action.resolve-conflicts": ["academic.tab.conflict-resolver"],
  "academic.field.student-roster": ["academic.tab.assessment"],
  "academic.field.student-identifiers": ["academic.tab.assessment"],

  "finance.action.issue-bill": ["finance.tab.bills"],
  "finance.action.manage-waiver-policy": ["finance.tab.bills"],
  "finance.action.schedule-bill-email": ["finance.tab.bills"],
  "finance.action.schedule-bill-portal": ["finance.tab.bills"],
  "finance.action.request-waiver": ["finance.tab.bills"],
  "finance.action.review-waiver": ["finance.tab.bills"],
  "finance.action.create-gateway-payment": ["finance.tab.gateway"],
  "finance.action.submit-payment": ["finance.tab.bills"],
  "finance.action.submit-expense": ["finance.tab.expenses"],
  "finance.action.review-payment": ["finance.tab.bills"],
  "finance.action.approve-expense": ["finance.tab.expenses"],
  "finance.action.manage-lock": ["finance.tab.ledger"],
  "finance.action.export-ledger": ["finance.tab.ledger"],
  "finance.field.student-billing": ["finance.tab.bills"],
  "finance.field.expense-requests": ["finance.tab.expenses"],
  "finance.field.expense-approval": ["finance.tab.expenses"],
  "finance.field.ledger": ["finance.tab.ledger"],
  "finance.field.admin-summary": ["finance.tab.ledger"],
  "finance.field.payment-proof": ["finance.tab.bills"],

  "library.action.manage-catalog": ["library.tab.catalog"],
  "library.action.manage-circulation": ["library.tab.circulation"],
  "library.action.manage-digital-assets": ["library.tab.digital"],
  "library.action.manage-fines": ["library.tab.circulation"],
  "library.action.issue-fine": ["library.tab.circulation"],
  "library.field.circulation-roster": ["library.tab.circulation"],
  "library.field.student-circulation": ["library.tab.circulation"],
  "library.field.digital-assets": ["library.tab.digital"],
  "library.field.fine-assessments": ["library.tab.circulation"],

  "communication.action.publish-announcement": ["communication.tab.announcements"],
  "communication.action.attach-announcement": ["communication.tab.announcements"],
  "communication.action.send-announcement-email": ["communication.tab.announcements"],
  "communication.action.manage-templates": ["communication.tab.templates"],
  "communication.action.acknowledge-announcement": ["communication.tab.announcements"],
  "communication.action.create-ticket": ["communication.tab.helpdesk"],
  "communication.action.assign-ticket": ["communication.tab.helpdesk"],
  "communication.action.manage-privacy-requests": ["communication.tab.privacy-requests"],
  "communication.action.transition-ticket": ["communication.tab.helpdesk"],
  "communication.action.send-message": ["communication.tab.messages"],
  "communication.action.update-message-status": ["communication.tab.messages"],
  "communication.field.audience-metrics": ["communication.tab.announcements"],
  "communication.field.ticket-roster": ["communication.tab.helpdesk"],
  "communication.field.own-ticket": ["communication.tab.helpdesk"],
  "communication.field.assigned-tickets": ["communication.tab.helpdesk"],
  "communication.field.direct-messages": ["communication.tab.messages"],
  "communication.field.tenant-recipient-directory": ["communication.tab.messages"],
  "communication.field.admin-recipient-directory": ["communication.tab.messages", "communication.tab.helpdesk"],

  "boarding.action.assign-room": ["boarding.tab.rooms"],
  "boarding.action.request-permit": ["boarding.tab.permits"],
  "boarding.action.request-visit": ["boarding.tab.visits"],
  "boarding.action.process-visit": ["boarding.tab.visits"],
  "boarding.action.manage-visit-spaces": ["boarding.tab.visits"],
  "boarding.action.process-permit": ["boarding.tab.permits"],
  "boarding.action.export-permit-report": ["boarding.tab.permits"],
  "boarding.action.export-room-occupancy": ["boarding.tab.rooms"],
  "boarding.action.record-discipline": ["boarding.tab.discipline"],
  "boarding.action.record-counseling": ["boarding.tab.counseling"],
  "boarding.action.correct-counseling": ["boarding.tab.counseling"],
  "boarding.action.review-counseling-access": ["boarding.tab.counseling"],
  "boarding.action.respond-counseling-consent": ["boarding.tab.counseling-consent"],
  "boarding.action.read-counseling-summary": ["boarding.tab.counseling-consent"],
  "boarding.action.publish-counseling-summary": ["boarding.tab.counseling"],
  "boarding.action.manage-counseling-assignees": ["boarding.tab.counseling"],
  "boarding.action.manage-counseling-output": ["boarding.tab.counseling"],
  "boarding.action.manage-counseling-attachments": ["boarding.tab.counseling"],
  "boarding.action.read-counseling-attachments": ["boarding.tab.counseling"],
  "boarding.action.print-counseling": ["boarding.tab.counseling"],
  "boarding.action.export-counseling": ["boarding.tab.counseling"],
  "boarding.action.resolve-discipline": ["boarding.tab.discipline"],
  "boarding.action.mark-attendance": ["boarding.tab.attendance"],
  "boarding.action.manage-gate-devices": ["boarding.tab.gate-events"],
  "boarding.action.import-gate-events": ["boarding.tab.gate-events"],
  "boarding.action.assign-staff": ["boarding.tab.assignments"],
  "boarding.tab.facility-audits": ["boarding.tab.facility-ops"],
  "boarding.tab.facility-tickets": ["boarding.tab.facility-ops"],
  "boarding.action.record-audit": ["boarding.tab.facility-audits"],
  "boarding.action.create-facility-ticket": ["boarding.tab.facility-tickets"],
  "boarding.action.resolve-facility-ticket": ["boarding.tab.facility-tickets"],
  "boarding.field.student-identifiers": ["boarding.tab.rooms", "boarding.tab.discipline", "boarding.tab.attendance", "boarding.tab.gate-events"],
  "boarding.field.counseling-student-identifiers": ["boarding.tab.counseling"],
  "boarding.field.counseling-notes": ["boarding.tab.counseling"],
  "boarding.field.permit-identifiers": ["boarding.tab.permits"],
  "boarding.field.visit-contacts": ["boarding.tab.visits"],
  "boarding.field.facility-audits": ["boarding.tab.facility-audits"],
  "boarding.field.facility-reporter": ["boarding.tab.facility-tickets"],

  "healthcare.action.create-visit": ["healthcare.tab.visits"],
  "healthcare.action.manage-records": ["healthcare.tab.records"],
  "healthcare.action.manage-medicines": ["healthcare.tab.medicines"],
  "healthcare.action.adjust-stock": ["healthcare.tab.medicines"],
  "healthcare.action.export-report": ["healthcare.tab.visits"],
  "healthcare.action.manage-medicine-catalog": ["healthcare.tab.medicines"],
  "healthcare.field.student-identifiers": ["healthcare.tab.visits", "healthcare.tab.records"],
  "healthcare.field.medical-records": ["healthcare.tab.records"],
  "healthcare.field.visit-details": ["healthcare.tab.visits"],
  "healthcare.field.medicine-inventory": ["healthcare.tab.medicines"],
  "healthcare.field.stock-movements": ["healthcare.tab.medicines"],

  "ppdb.action.create-candidate": ["ppdb.tab.candidates"],
  "ppdb.action.import-candidates": ["ppdb.tab.candidates"],
  "ppdb.action.export-candidates": ["ppdb.tab.candidates"],
  "ppdb.action.update-stage": ["ppdb.tab.candidates"],
  "ppdb.action.manage-selection-tracks": ["ppdb.tab.candidates"],
  "ppdb.action.request-selection-decision": ["ppdb.tab.candidates"],
  "ppdb.action.review-selection-decision": ["ppdb.tab.candidates"],
  "ppdb.action.evaluate-entry-exam": ["ppdb.tab.candidates"],
  "ppdb.action.evaluate-interview": ["ppdb.tab.candidates"],
  "ppdb.action.manage-interviews": ["ppdb.tab.candidates"],
  "ppdb.action.cancel-interviews": ["ppdb.tab.candidates"],
  "ppdb.action.evaluate-religious": ["ppdb.tab.candidates"],
  "ppdb.action.manage-notes": ["ppdb.tab.candidates"],
  "ppdb.action.upload-documents": ["ppdb.tab.candidates"],
  "ppdb.action.download-documents": ["ppdb.tab.candidates"],
  "ppdb.action.issue-bills": ["ppdb.tab.candidates"],
  "ppdb.action.onboard-student": ["ppdb.tab.candidates"],
  "ppdb.field.candidate-contact": ["ppdb.tab.candidates"],
  "ppdb.field.candidate-directory": ["ppdb.tab.candidates"],
  "ppdb.field.selection-status": ["ppdb.tab.candidates"],
  "ppdb.field.interview-schedule": ["ppdb.tab.candidates"],
  "ppdb.field.interviewers": ["ppdb.tab.candidates"],
  "ppdb.field.interview-notes": ["ppdb.tab.candidates"],
  "ppdb.field.assessment-scores": ["ppdb.tab.candidates"],
  "ppdb.field.religious-assessment": ["ppdb.tab.candidates"],
  "ppdb.field.internal-notes": ["ppdb.tab.candidates"],
  "ppdb.field.document-status": ["ppdb.tab.candidates"],
  "ppdb.field.billing-status": ["ppdb.tab.candidates"],
  "ppdb.field.onboarding-status": ["ppdb.tab.candidates"],

  "document.action.create": ["document.tab.all"],
  "document.action.manage-templates": ["document.tab.outgoing"],
  "document.action.select-letterhead": ["document.tab.outgoing"],
  "document.action.select-signatory": ["document.tab.outgoing"],
  "document.action.sign-letter": ["document.tab.outgoing"],
  "document.action.transition-status": ["document.tab.all", "document.tab.approval", "document.tab.archive"],
  "document.action.upload-attachment": ["document.tab.all", "document.tab.incoming", "document.tab.outgoing", "document.tab.approval", "document.tab.ocr"],
  "document.action.download-attachment": ["document.tab.all", "document.tab.incoming", "document.tab.outgoing", "document.tab.approval", "document.tab.archive", "document.tab.ocr"],
  "document.field.correspondents": ["document.tab.all", "document.tab.incoming", "document.tab.outgoing", "document.tab.approval", "document.tab.archive"],
  "document.field.summary": ["document.tab.all", "document.tab.incoming", "document.tab.outgoing", "document.tab.approval", "document.tab.archive"],

  "master-data.action.manage-students": ["master-data.tab.students"],
  "master-data.action.import-students": ["master-data.tab.students"],
  "master-data.action.export-students": ["master-data.tab.students"],
  "master-data.action.print-student-card": ["master-data.tab.students"],
  "master-data.action.manage-student-card-designs": ["master-data.tab.students"],
  "master-data.action.manage-structures": ["master-data.tab.structure"],
  "master-data.action.import-structures": ["master-data.tab.structure"],
  "master-data.action.export-structures": ["master-data.tab.structure"],
  "master-data.action.manage-naming-series": ["master-data.tab.naming"],
  "master-data.action.manage-references": ["master-data.tab.students"],
  "master-data.action.export-audit": ["master-data.tab.audit"],
  "master-data.tab.students": ["master-data.tab.entities"],
  "master-data.tab.buildings": ["master-data.tab.structure"],
  "master-data.tab.rooms": ["master-data.tab.structure"],
  "master-data.tab.classes": ["master-data.tab.structure"],
  "master-data.tab.structure-map": ["master-data.tab.structure"],
  "master-data.field.student-identifiers": ["master-data.tab.students"],
  "master-data.field.student-contact": ["master-data.tab.students"],
  "master-data.field.student-personal-details": ["master-data.tab.students"],
  "master-data.field.student-health": ["master-data.tab.students"],

  "hris.action.manage-employees": ["hris.tab.employees"],
  "hris.action.record-attendance": ["hris.tab.attendance"],
  "hris.action.request-leave": ["hris.tab.leave"],
  "hris.action.review-leave": ["hris.tab.leave"],
  "hris.action.manage-shifts": ["hris.tab.shifts"],
  "hris.action.manage-job-titles": ["hris.tab.hiring"],
  "hris.action.submit-payroll": ["hris.tab.payroll"],
  "hris.action.review-payroll": ["hris.tab.payroll"],
  "hris.action.export-payroll": ["hris.tab.payroll"],
  "hris.field.employee-directory": ["hris.tab.employees"],
  "hris.field.employee-contact": ["hris.tab.employees"],
  "hris.field.employee-account-link": ["hris.tab.employees"],
  "hris.field.attendance-records": ["hris.tab.attendance"],
  "hris.field.leave-records": ["hris.tab.leave"],
  "hris.field.leave-reasons": ["hris.tab.leave"],
  "hris.field.shift-schedule": ["hris.tab.shifts"],
  "hris.field.job-title-catalog": ["hris.tab.hiring"],
  "hris.field.payroll-amounts": ["hris.tab.payroll"],

  "ga.action.manage-assets": ["ga.tab.facilities"],
  "ga.action.record-opname": ["ga.tab.facilities"],
  "ga.action.dispose-assets": ["ga.tab.facilities"],
  "ga.field.asset-values": ["ga.tab.facilities"],
  "ga.field.asset-custodian": ["ga.tab.facilities"],
  "ga.field.fleet-custodian": ["ga.tab.fleet"],
  "ga.action.manage-fleet": ["ga.tab.fleet"],
  "ga.action.inspect-fleet": ["ga.tab.fleet"],
  "ga.action.record-fleet-trip": ["ga.tab.fleet"],
  "ga.action.record-fleet-maintenance": ["ga.tab.fleet"],
  "ga.action.record-asset-maintenance": ["ga.tab.facilities"],
  "ga.action.manage-inventory": ["ga.tab.inventory"],
  "ga.action.adjust-stock": ["ga.tab.inventory"],
  "ga.action.archive-inventory": ["ga.tab.inventory"],
  "ga.action.request-procurement": ["ga.tab.procurement"],
  "ga.action.manage-kitchen": ["ga.tab.kitchen"],
  "ga.action.plan-kitchen": ["ga.tab.kitchen"],
  "ga.action.produce-kitchen": ["ga.tab.kitchen"],
  "ga.action.review-procurement": ["ga.tab.procurement"],
  "ga.action.issue-procurement": ["ga.tab.procurement"],
  "ga.action.receive-procurement": ["ga.tab.procurement"],
  "ga.field.procurement-prices": ["ga.tab.procurement"],
  "ga.field.inventory-costs": ["ga.tab.inventory"],
  "ga.field.inventory-movements": ["ga.tab.inventory"],

  "cbt.action.manage-questions": ["cbt.tab.questions"],
  "cbt.action.manage-exams": ["cbt.tab.exams"],
  "cbt.action.manage-assignments": ["cbt.tab.exams"],
  "cbt.action.print-participant-cards": ["cbt.tab.results"],
  "cbt.action.manage-settings": ["cbt.tab.settings"],
  "cbt.action.start-exam": ["cbt.tab.student-exam"],
  "cbt.action.save-answer": ["cbt.tab.student-exam"],
  "cbt.action.submit-exam": ["cbt.tab.student-exam"],
  "cbt.field.participant-results": ["cbt.tab.results"],
  "cbt.field.student-roster": ["cbt.tab.exams", "cbt.tab.monitor", "cbt.tab.results"],
  "cbt.field.answer-key": ["cbt.tab.questions"],
  "cbt.field.question-explanation": ["cbt.tab.questions"],

  "cooperative.action.process-sale": ["cooperative.tab.pos"],
  "cooperative.action.create-product": ["cooperative.tab.inventory"],
  "cooperative.action.update-product": ["cooperative.tab.inventory"],
  "cooperative.action.archive-product": ["cooperative.tab.inventory"],
  "cooperative.action.adjust-stock": ["cooperative.tab.inventory"],
  "cooperative.action.manage-product-categories": ["cooperative.tab.inventory"],
  "cooperative.action.create-supplier": ["cooperative.tab.suppliers"],
  "cooperative.action.update-supplier": ["cooperative.tab.suppliers"],
  "cooperative.action.deactivate-supplier": ["cooperative.tab.suppliers"],
  "cooperative.action.manage-supplier-categories": ["cooperative.tab.suppliers"],
  "cooperative.action.manage-wallet-policy": ["cooperative.tab.wallets"],
  "cooperative.action.top-up-wallet": ["cooperative.tab.wallets"],
  "cooperative.action.print-wallet-card": ["cooperative.tab.wallets"],
  "cooperative.action.manage-wallet-card-designs": ["cooperative.tab.wallets"],
  "cooperative.field.product-costs": ["cooperative.tab.inventory", "cooperative.tab.transactions"],
  "cooperative.field.product-prices": ["cooperative.tab.pos", "cooperative.tab.inventory", "cooperative.tab.transactions"],
  "cooperative.field.wallet-identifiers": ["cooperative.tab.pos", "cooperative.tab.wallets", "cooperative.tab.parent-monitoring", "cooperative.tab.transactions"],
  "cooperative.field.wallet-balances": ["cooperative.tab.pos", "cooperative.tab.wallets", "cooperative.tab.parent-monitoring"],
  "cooperative.field.supplier-contact": ["cooperative.tab.suppliers"],
  "cooperative.field.supplier-pic": ["cooperative.tab.suppliers"],
  "cooperative.field.parent-identities": ["cooperative.tab.parent-monitoring"],
  "cooperative.field.parent-spending": ["cooperative.tab.parent-monitoring"],
  "cooperative.field.transaction-identities": ["cooperative.tab.transactions"],
  "cooperative.field.transaction-items": ["cooperative.tab.transactions"],
  "cooperative.field.transaction-costs": ["cooperative.tab.transactions"],
  "cooperative.field.wallet-ledger": ["cooperative.tab.transactions"],
  "cooperative.field.staff-directory": ["cooperative.tab.staff"],

  "laundry.action.create-order": ["laundry.tab.orders"],
  "laundry.action.transition-order": ["laundry.tab.orders", "laundry.tab.scan"],
  "laundry.action.cancel-order": ["laundry.tab.orders", "laundry.tab.scan"],
  "laundry.action.manage-settings": ["laundry.tab.settings"],
  "laundry.field.student-directory": ["laundry.tab.orders", "laundry.tab.quotas"],
  "laundry.field.student-identifiers": ["laundry.tab.orders", "laundry.tab.quotas", "laundry.tab.labels", "laundry.tab.history", "laundry.tab.scan"],
  "laundry.field.order-details": ["laundry.tab.orders", "laundry.tab.labels", "laundry.tab.history", "laundry.tab.scan"],
  "laundry.field.quota-financials": ["laundry.tab.quotas", "laundry.tab.settings"],

  "alumni.action.record-graduation": ["alumni.tab.directory"],
  "alumni.action.print-card": ["alumni.tab.directory"],
  "alumni.action.manage-card-designs": ["alumni.tab.directory"],
  "alumni.action.manage-tracer": ["alumni.tab.tracer"],
  "alumni.action.create-community-event": ["alumni.tab.community"],
  "alumni.action.transition-community-event": ["alumni.tab.community"],
  "alumni.field.directory": ["alumni.tab.directory", "alumni.tab.tracer", "alumni.tab.community"],
  "alumni.field.eligible-students": ["alumni.tab.directory"],
  "alumni.field.student-identifiers": ["alumni.tab.directory", "alumni.tab.tracer", "alumni.tab.community"],
  "alumni.field.tracer-results": ["alumni.tab.tracer"],
  "alumni.field.tracer-identities": ["alumni.tab.tracer"],
  "alumni.field.community-events": ["alumni.tab.community"],
  "alumni.field.community-members": ["alumni.tab.community"],

  "users.action.create-account": ["users.tab.directory"],
  "users.action.update-profile": ["users.tab.directory"],
  "users.action.manage-access": ["users.tab.directory"],
  "users.action.change-status": ["users.tab.directory"],
  "users.action.reset-password": ["users.tab.directory"],
  "users.action.invite-guardian": ["users.tab.directory"],
  "users.field.account-identity": ["users.tab.directory"],
  "users.field.account-email": ["users.tab.directory"],
  "users.field.account-role": ["users.tab.directory"],
  "users.field.account-status": ["users.tab.directory"],
  "users.field.module-access": ["users.tab.directory"],
  "users.field.organization-unit": ["users.tab.directory"],
  "users.field.linked-student-identity": ["users.tab.directory"],
  "users.field.linked-student-identifiers": ["users.tab.directory"],
  "users.field.guardian-links": ["users.tab.directory"],
  "users.field.security-status": ["users.tab.directory"],

  "donation.action.manage-campaigns": ["donation.tab.campaigns"],
  "donation.action.manage-donors": ["donation.tab.donors"],
  "donation.action.manage-waqf-assets": ["donation.tab.waqf"],
  "donation.action.record-transactions": ["donation.tab.transactions"],
  "donation.action.void-transactions": ["donation.tab.transactions"],
  "donation.action.export-report": ["donation.tab.transactions"],
  "donation.field.donor-identities": ["donation.tab.donors", "donation.tab.transactions"],
  "donation.field.donor-contact": ["donation.tab.donors"],
  "donation.field.donation-amounts": ["donation.tab.overview", "donation.tab.campaigns", "donation.tab.transactions"],
  "donation.field.transaction-notes": ["donation.tab.transactions"],
  "donation.field.campaign-financials": ["donation.tab.overview", "donation.tab.campaigns"],
  "donation.field.waqf-details": ["donation.tab.waqf"],
  "donation.field.receipt-identifiers": ["donation.tab.transactions"],

  "crm.action.manage-contacts": ["crm.tab.directory"],
  "crm.action.record-interactions": ["crm.tab.directory"],
  "crm.action.preview-audience": ["crm.tab.broadcast"],
  "crm.action.send-broadcast": ["crm.tab.broadcast"],
  "crm.field.contact-identities": ["crm.tab.directory", "crm.tab.pipeline", "crm.tab.broadcast"],
  "crm.field.contact-channels": ["crm.tab.directory", "crm.tab.broadcast"],
  "crm.field.lifecycle-stage": ["crm.tab.directory", "crm.tab.pipeline"],
  "crm.field.marketing-consent": ["crm.tab.directory", "crm.tab.pipeline", "crm.tab.broadcast"],
  "crm.field.interaction-history": ["crm.tab.directory"],
  "crm.field.analytics-metrics": ["crm.tab.analytics"],
  "crm.field.broadcast-audience": ["crm.tab.broadcast"],
  "marketplace.action.manage-products": ["marketplace.tab.inventory"],
  "marketplace.action.adjust-stock": ["marketplace.tab.inventory"],
  "marketplace.action.create-order": ["marketplace.tab.storefront"],
  "marketplace.action.transition-order": ["marketplace.tab.orders"],
  "marketplace.field.product-catalog": ["marketplace.tab.storefront", "marketplace.tab.inventory"],
  "marketplace.field.product-prices": ["marketplace.tab.storefront", "marketplace.tab.inventory", "marketplace.tab.orders", "marketplace.tab.analytics"],
  "marketplace.field.stock-balances": ["marketplace.tab.storefront", "marketplace.tab.inventory"],
  "marketplace.field.order-identities": ["marketplace.tab.orders"],
  "marketplace.field.order-values": ["marketplace.tab.orders", "marketplace.tab.analytics"],
  "marketplace.field.order-items": ["marketplace.tab.orders"],
  "marketplace.field.order-status": ["marketplace.tab.orders"],
  "marketplace.field.inventory-movements": ["marketplace.tab.inventory"],
  "marketplace.field.analytics-metrics": ["marketplace.tab.analytics"],
} as const satisfies Partial<Record<RolePermissionId, readonly RoleTabPermissionId[]>>;

export function getRolePermissionParentTabs(permissionId: string): readonly RoleTabPermissionId[] {
  return ROLE_PERMISSION_PARENT_TABS[permissionId as RolePermissionId] || [];
}

/** Additional data permissions required before an action is usable. */
export const ROLE_PERMISSION_REQUIRED_PARENTS = {
  "academic.action.record-attendance": ["academic.field.attendance-roster"],
  "academic.action.lock-attendance": ["academic.field.attendance-roster"],
  "academic.action.export-attendance": ["academic.field.attendance-roster"],
  "boarding.action.request-visit": ["boarding.field.visit-contacts"],
  "boarding.action.import-gate-events": ["boarding.field.student-identifiers"],
  "boarding.action.process-visit": ["boarding.field.visit-contacts"],
  "boarding.action.manage-visit-spaces": ["boarding.field.visit-contacts"],
  "cbt.action.print-participant-cards": ["cbt.field.participant-results", "cbt.field.student-roster"],
  "boarding.action.record-audit": ["boarding.field.facility-audits"],
  "boarding.action.record-counseling": ["boarding.field.counseling-student-identifiers", "boarding.field.counseling-notes"],
  "boarding.action.correct-counseling": ["boarding.field.counseling-student-identifiers", "boarding.field.counseling-notes"],
  "boarding.action.manage-counseling-assignees": ["boarding.field.counseling-student-identifiers", "boarding.field.counseling-notes"],
  "boarding.action.manage-counseling-output": ["boarding.field.counseling-student-identifiers", "boarding.field.counseling-notes"],
  "boarding.action.manage-counseling-attachments": ["boarding.field.counseling-student-identifiers", "boarding.field.counseling-notes"],
  "boarding.action.read-counseling-attachments": ["boarding.field.counseling-student-identifiers", "boarding.field.counseling-notes"],
  "boarding.action.print-counseling": ["boarding.field.counseling-student-identifiers", "boarding.field.counseling-notes"],
  "boarding.action.export-counseling": ["boarding.field.counseling-student-identifiers", "boarding.field.counseling-notes"],
  "boarding.action.publish-counseling-summary": ["boarding.field.counseling-student-identifiers", "boarding.field.counseling-notes"],
  "enterprise.action.manage-units": ["enterprise.field.unit-directory", "enterprise.field.unit-location"],
  "enterprise.action.map-master-data": ["enterprise.field.master-data-records", "enterprise.field.unit-directory"],
  "enterprise.action.map-finance-records": ["enterprise.field.finance-mapping-records", "enterprise.field.unit-directory"],
  "erp.action.manage-plans": ["erp.field.budget-plans", "erp.field.budget-allocations"],
  "erp.action.approve-plans": ["erp.field.budget-plans", "erp.field.budget-allocations"],
  "erp.action.close-plans": ["erp.field.budget-plans"],
  "erp.action.map-legacy-unit": ["erp.field.budget-plans"],
  "erp.action.export-budget-realization": ["erp.field.budget-actuals"],
  "erp.action.export-cashflow": ["erp.field.finance-ledger", "erp.field.finance-amounts"],
  "erp.action.export-tax-register": ["erp.field.accounting-amounts"],
  "erp.action.export-accounting-reports": ["erp.field.accounting-amounts"],
  "erp.action.export-restricted-funds": ["erp.field.accounting-amounts"],
  "erp.action.export-consolidation": ["erp.field.accounting-amounts", "erp.field.consolidation-data"],
  "erp.field.consolidation-data": ["erp.field.accounting-amounts"],
  "erp.field.budget-allocations": ["erp.field.budget-plans"],
  "erp.field.budget-actuals": ["erp.field.budget-allocations"],
  "hris.action.submit-payroll": ["hris.field.payroll-amounts", "hris.field.employee-directory"],
  "hris.action.review-payroll": ["hris.field.payroll-amounts", "hris.field.employee-directory"],
  "hris.action.export-payroll": ["hris.field.payroll-amounts", "hris.field.employee-directory"],
  "finance.action.issue-bill": ["finance.field.student-billing"],
  "library.action.manage-fines": ["finance.action.issue-bill", "finance.field.student-billing"],
  "library.action.issue-fine": ["library.action.manage-fines", "finance.action.issue-bill", "finance.field.student-billing"],
  "library.field.fine-assessments": ["library.action.manage-fines"],
  "finance.action.manage-waiver-policy": ["finance.field.student-billing"],
  "finance.action.schedule-bill-email": ["finance.field.student-billing"],
  "finance.action.schedule-bill-portal": ["finance.field.student-billing"],
  "finance.action.request-waiver": ["finance.field.student-billing"],
  "finance.action.review-waiver": ["finance.field.student-billing"],
  "finance.action.create-gateway-payment": ["finance.field.student-billing"],
  "finance.action.submit-payment": ["finance.field.student-billing", "finance.field.payment-proof"],
  "finance.action.submit-expense": ["finance.field.expense-requests"],
  "finance.action.review-payment": ["finance.field.student-billing", "finance.field.payment-proof"],
  "finance.action.approve-expense": ["finance.field.expense-requests", "finance.field.expense-approval"],
  "finance.action.manage-lock": ["finance.field.ledger"],
  "finance.action.export-ledger": ["finance.field.ledger"],
  "finance.field.expense-approval": ["finance.field.expense-requests"],
  "ppdb.action.create-candidate": ["ppdb.field.candidate-directory"],
  "ppdb.action.import-candidates": ["ppdb.field.candidate-directory"],
  "ppdb.action.export-candidates": ["ppdb.field.candidate-directory"],
  "ppdb.action.update-stage": ["ppdb.field.candidate-directory"],
  "ppdb.action.manage-selection-tracks": ["ppdb.field.candidate-directory", "ppdb.field.selection-status"],
  "ppdb.action.request-selection-decision": ["ppdb.field.candidate-directory", "ppdb.field.selection-status", "ppdb.field.assessment-scores"],
  "ppdb.action.review-selection-decision": ["ppdb.field.candidate-directory", "ppdb.field.selection-status", "ppdb.field.assessment-scores"],
  "ppdb.action.evaluate-entry-exam": ["ppdb.field.candidate-directory"],
  "ppdb.action.evaluate-interview": ["ppdb.field.candidate-directory"],
  "ppdb.action.manage-interviews": ["ppdb.field.candidate-directory", "ppdb.field.selection-status", "ppdb.field.interview-schedule", "ppdb.field.interviewers", "hris.field.employee-directory"],
  "ppdb.action.cancel-interviews": ["ppdb.field.interview-schedule"],
  "ppdb.field.interviewers": ["hris.field.employee-directory"],
  "ppdb.field.interview-notes": ["ppdb.field.interview-schedule"],
  "ppdb.action.evaluate-religious": ["ppdb.field.candidate-directory"],
  "ppdb.action.manage-notes": ["ppdb.field.candidate-directory"],
  "ppdb.action.upload-documents": ["ppdb.field.candidate-directory"],
  "ppdb.action.download-documents": ["ppdb.field.candidate-directory"],
  "ppdb.action.issue-bills": ["ppdb.field.candidate-directory"],
  "ppdb.action.onboard-student": ["ppdb.field.candidate-directory"],
  "hris.action.record-attendance": ["hris.field.employee-directory", "hris.field.attendance-records"],
  "cooperative.action.process-sale": ["cooperative.field.wallet-identifiers", "cooperative.field.wallet-balances", "cooperative.field.product-prices"],
  "cooperative.action.create-product": ["cooperative.field.product-costs", "cooperative.field.product-prices"],
  "cooperative.action.manage-wallet-policy": ["cooperative.field.wallet-identifiers", "cooperative.field.wallet-balances"],
  "cooperative.action.top-up-wallet": ["cooperative.field.wallet-identifiers", "cooperative.field.wallet-balances"],
  "cooperative.action.print-wallet-card": ["cooperative.field.wallet-identifiers"],
  "cooperative.action.manage-wallet-card-designs": ["cooperative.field.wallet-identifiers"],
  "master-data.tab.entities": ["master-data.field.student-records"],
  "master-data.tab.students": ["master-data.field.student-records"],
  "master-data.action.manage-students": ["master-data.field.student-records", "master-data.field.student-identifiers", "master-data.field.student-contact", "master-data.field.student-personal-details", "master-data.field.student-health"],
  "master-data.action.import-students": ["master-data.field.student-records", "master-data.field.student-identifiers", "master-data.field.student-contact", "master-data.field.student-personal-details"],
  "master-data.action.export-students": ["master-data.field.student-records"],
  "master-data.action.print-student-card": ["master-data.field.student-records", "master-data.field.student-identifiers"],
  "master-data.action.manage-student-card-designs": ["master-data.field.student-records", "master-data.field.student-identifiers"],
  "document.tab.ocr": ["document.field.attachment-metadata"],
  "document.action.download-attachment": ["document.field.attachment-metadata"],
  "laundry.action.create-order": ["laundry.field.student-directory"],
  "laundry.action.manage-settings": ["laundry.field.quota-financials"],
  "alumni.action.record-graduation": ["alumni.field.directory", "alumni.field.eligible-students"],
  "alumni.action.print-card": ["alumni.field.directory", "alumni.field.student-identifiers"],
  "alumni.action.manage-card-designs": ["alumni.field.directory", "alumni.field.student-identifiers"],
  "alumni.action.manage-tracer": ["alumni.field.directory", "alumni.field.tracer-results", "alumni.field.tracer-identities"],
  "alumni.action.create-community-event": ["alumni.field.community-events"],
  "alumni.action.transition-community-event": ["alumni.field.community-events"],
  "users.action.manage-access": ["users.field.account-role", "users.field.module-access"],
  "users.action.change-status": ["users.field.account-status"],
  "users.action.invite-guardian": ["users.field.guardian-links"],
  "users.action.create-account": ["users.field.account-identity", "users.field.account-email", "users.field.account-role"],
  "users.action.update-profile": ["users.field.account-identity"],
  "users.action.reset-password": ["users.field.account-email"],
  "users.field.organization-unit": ["users.field.account-role"],
  "users.field.guardian-links": ["users.field.linked-student-identity", "users.field.linked-student-identifiers"],

  "donation.action.manage-campaigns": ["donation.field.campaign-financials"],
  "donation.action.manage-donors": ["donation.field.donor-identities"],
  "donation.action.record-transactions": ["donation.field.donation-amounts", "donation.field.receipt-identifiers"],
  "donation.action.void-transactions": ["donation.field.receipt-identifiers", "donation.field.transaction-notes"],
  "donation.action.export-report": ["donation.field.donation-amounts"],
  "donation.action.manage-waqf-assets": ["donation.field.waqf-details"],

  "crm.action.manage-contacts": ["crm.field.contact-identities"],
  "crm.action.record-interactions": ["crm.field.interaction-history"],
  "crm.action.preview-audience": ["crm.field.broadcast-audience", "crm.field.marketing-consent", "crm.field.contact-channels"],
  "crm.action.send-broadcast": ["crm.field.broadcast-audience", "crm.field.marketing-consent", "crm.field.contact-channels"],
  "marketplace.action.manage-products": ["marketplace.field.product-catalog", "marketplace.field.product-prices", "marketplace.field.stock-balances"],
  "marketplace.action.adjust-stock": ["marketplace.field.stock-balances", "marketplace.field.inventory-movements"],
  "marketplace.action.create-order": ["marketplace.field.product-prices", "marketplace.field.stock-balances"],
  "marketplace.action.transition-order": ["marketplace.field.order-status"],
} as const satisfies Partial<Record<RolePermissionId, readonly RolePermissionId[]>>;

export function getRolePermissionRequiredParents(permissionId: string): readonly RolePermissionId[] {
  return ROLE_PERMISSION_REQUIRED_PARENTS[permissionId as RolePermissionId] || [];
}

export function getRolePermissionRequiredChildren(permissionId: string): RolePermissionId[] {
  return (Object.keys(ROLE_PERMISSION_REQUIRED_PARENTS) as RolePermissionId[]).filter((childId) =>
    ROLE_PERMISSION_REQUIRED_PARENTS[childId]?.includes(permissionId as RolePermissionId));
}

/**
 * Permissions that can safely be selected for one account through User
 * Management. Data access and mutating permissions must be enforced by
 * matching server routes or response projections. Display-only controls may
 * hide actions over data the account can already read; they are not an
 * independent data security boundary.
 */
export const USER_OVERRIDABLE_ROLE_PERMISSION_IDS = [
  "dashboard.tab.overview",
  "dashboard.field.admissions-summary",
  "dashboard.field.student-summary",
  "dashboard.field.finance-summary",
  "dashboard.field.operational-signals",
  "dashboard.action.export-summary",
  "intelligence.tab.executive",
  "intelligence.tab.predictive",
  "intelligence.tab.tahfidz-ai",
  "intelligence.tab.warehouse",
  "intelligence.tab.knowledge",
  "intelligence.field.operational-metrics",
  "intelligence.field.tahfidz-leaderboard",
  "intelligence.field.document-search",
  "enterprise.tab.dashboard",
  "enterprise.tab.registry",
  "enterprise.tab.transfers",
  "enterprise.tab.billing",
  "enterprise.tab.analytics",
  "enterprise.action.manage-units",
  "enterprise.action.map-master-data",
  "enterprise.action.map-finance-records",
  "enterprise.field.unit-summary",
  "enterprise.field.unit-directory",
  "enterprise.field.unit-location",
  "enterprise.field.audit-history",
  "enterprise.field.master-data-records",
  "enterprise.field.finance-mapping-records",
  "enterprise.field.finance-bills",
  "enterprise.field.finance-expenses",
  "enterprise.field.finance-ledger",
  "enterprise.field.finance-amounts",
  "erp.tab.budget",
  "erp.tab.forecast",
  "erp.tab.expenses",
  "erp.tab.approvals",
  "erp.tab.books",
  "erp.tab.statements",
  "erp.tab.cashflow",
  "erp.tab.accounting",
  "erp.action.manage-accounting",
  "erp.action.create-journal",
  "erp.action.post-journal",
  "erp.action.close-period",
  "erp.action.reopen-period",
  "erp.field.accounting-amounts",
  "erp.field.consolidation-data",
  "erp.action.manage-plans",
  "erp.action.approve-plans",
  "erp.action.close-plans",
  "erp.action.map-legacy-unit",
  "erp.action.export-budget-realization",
  "erp.action.export-cashflow",
  "erp.action.export-tax-register",
  "erp.action.export-accounting-reports",
  "erp.action.export-restricted-funds",
  "erp.action.export-consolidation",
  "erp.field.budget-plans",
  "erp.field.budget-allocations",
  "erp.field.budget-actuals",
  "erp.field.finance-ledger",
  "erp.field.finance-bills",
  "erp.field.finance-expenses",
  "erp.field.finance-amounts",
  "tahfidz.tab.dashboard",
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
  "communication.action.assign-ticket",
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
  "communication.field.assigned-tickets",
  "communication.field.direct-messages",
  "communication.field.tenant-recipient-directory",
  "communication.field.admin-recipient-directory",
  "boarding.tab.rooms",
  "boarding.tab.permits",
  "boarding.tab.visits",
  "boarding.tab.discipline",
  "boarding.tab.counseling",
  "boarding.tab.counseling-consent",
  "boarding.tab.attendance",
  "boarding.tab.gate-events",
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
  "boarding.action.correct-counseling",
  "boarding.action.review-counseling-access",
  "boarding.action.respond-counseling-consent",
  "boarding.action.read-counseling-summary",
  "boarding.action.publish-counseling-summary",
  "boarding.action.manage-counseling-assignees",
  "boarding.action.manage-counseling-output",
  "boarding.action.manage-counseling-attachments",
  "boarding.action.read-counseling-attachments",
  "boarding.action.print-counseling",
  "boarding.action.export-counseling",
  "boarding.action.resolve-discipline",
  "boarding.action.mark-attendance",
  "boarding.action.manage-gate-devices",
  "boarding.action.import-gate-events",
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
  "library.action.manage-fines",
  "library.action.issue-fine",
  "library.field.circulation-roster",
  "library.field.student-circulation",
  "library.field.digital-assets",
  "library.field.fine-assessments",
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
