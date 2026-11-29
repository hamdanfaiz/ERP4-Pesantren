import { ModuleId } from './types';

export type ModuleGroup = 'Dashboard' | 'Academics' | 'Finance' | 'Operations' | 'People' | 'System';

export type UserRole = "SuperAdmin" | "Admin" | "Ustadz" | "Santri" | "Walisantri" | "Public";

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
  Santri: [
    'dashboard', 'academic', 'tahfidz', 'boarding', 'lms', 'cbt', 'library'
  ],
  Walisantri: [
    'dashboard', 'academic', 'tahfidz', 'boarding', 'finance', 'communication'
  ],
  Public: []
};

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
  "academic.action.resolve-conflicts": ["Admin", "SuperAdmin"],
  "academic.field.student-roster": ["Admin", "SuperAdmin", "Ustadz"],
  "academic.field.student-identifiers": ["Admin", "SuperAdmin", "Ustadz"],

  // Financial tabs and high-risk actions are intentionally separated.
  "finance.tab.bills": ["Admin", "SuperAdmin", "Walisantri"],
  "finance.tab.expenses": ["Admin", "SuperAdmin", "Ustadz"],
  "finance.tab.ledger": ["Admin", "SuperAdmin"],
  "finance.action.issue-bill": ["Admin", "SuperAdmin"],
  "finance.action.submit-payment": ["Walisantri"],
  "finance.action.submit-expense": ["Admin", "SuperAdmin", "Ustadz"],
  "finance.action.review-payment": ["Admin", "SuperAdmin"],
  "finance.action.approve-expense": ["Admin", "SuperAdmin"],
  "finance.action.manage-lock": ["Admin", "SuperAdmin"],
  "finance.action.export-ledger": ["Admin", "SuperAdmin"],
  "finance.field.student-billing": ["Admin", "SuperAdmin", "Walisantri"],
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
  "communication.tab.messages": ["Admin", "SuperAdmin", "Ustadz", "Walisantri"],
  "communication.tab.templates": ["Admin", "SuperAdmin"],
  "communication.action.publish-announcement": ["Admin", "SuperAdmin"],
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
  "boarding.tab.discipline": ["Admin", "SuperAdmin", "Ustadz"],
  "boarding.tab.attendance": ["Admin", "SuperAdmin", "Ustadz"],
  "boarding.tab.assignments": ["Admin", "SuperAdmin"],
  "boarding.tab.facility-ops": ["Admin", "SuperAdmin", "Ustadz", "Santri", "Walisantri"],
  "boarding.action.assign-room": ["Admin", "SuperAdmin"],
  "boarding.action.request-permit": ["Admin", "SuperAdmin", "Ustadz", "Santri", "Walisantri"],
  "boarding.action.process-permit": ["Admin", "SuperAdmin", "Ustadz"],
  "boarding.action.record-discipline": ["Admin", "SuperAdmin", "Ustadz"],
  "boarding.action.resolve-discipline": ["Admin", "SuperAdmin", "Ustadz"],
  "boarding.action.mark-attendance": ["Admin", "SuperAdmin", "Ustadz"],
  "boarding.action.assign-staff": ["Admin", "SuperAdmin"],
  "boarding.action.record-audit": ["Admin", "SuperAdmin", "Ustadz"],
  "boarding.action.create-facility-ticket": ["Admin", "SuperAdmin", "Ustadz", "Santri", "Walisantri"],
  "boarding.action.resolve-facility-ticket": ["Admin", "SuperAdmin", "Ustadz"],
  "boarding.field.student-identifiers": ["Admin", "SuperAdmin", "Ustadz"],
  "boarding.field.permit-identifiers": ["Admin", "SuperAdmin", "Ustadz", "Santri", "Walisantri"],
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
  "ppdb.action.update-stage": ["Admin", "SuperAdmin"],
  "ppdb.action.evaluate-entry-exam": ["Admin", "SuperAdmin"],
  "ppdb.action.evaluate-interview": ["Admin", "SuperAdmin"],
  "ppdb.action.evaluate-religious": ["Admin", "SuperAdmin"],
  "ppdb.action.manage-notes": ["Admin", "SuperAdmin"],
  "ppdb.action.upload-documents": ["Admin", "SuperAdmin"],
  "ppdb.action.download-documents": ["Admin", "SuperAdmin"],
  "ppdb.action.issue-bills": ["Admin", "SuperAdmin"],
  "ppdb.action.onboard-student": ["Admin", "SuperAdmin"],
  "ppdb.field.candidate-contact": ["Admin", "SuperAdmin"],
  "ppdb.field.candidate-directory": ["Admin", "SuperAdmin"],
  "ppdb.field.selection-status": ["Admin", "SuperAdmin"],
  "ppdb.field.assessment-scores": ["Admin", "SuperAdmin"],
  "ppdb.field.religious-assessment": ["Admin", "SuperAdmin"],
  "ppdb.field.internal-notes": ["Admin", "SuperAdmin"],
  "ppdb.field.document-status": ["Admin", "SuperAdmin"],
  "ppdb.field.billing-status": ["Admin", "SuperAdmin"],
  "ppdb.field.onboarding-status": ["Admin", "SuperAdmin"],

  // HRIS exposes per-account controls only for the employee directory and workflows
  // that currently have tenant-scoped API enforcement. These rights do not add
  // HRIS to Ustadz or learner role ceilings.
  "hris.tab.employees": ["Admin", "SuperAdmin"],
  "hris.tab.attendance": ["Admin", "SuperAdmin"],
  "hris.tab.leave": ["Admin", "SuperAdmin"],
  "hris.tab.tracking": ["Admin", "SuperAdmin"],
  "hris.tab.shifts": ["Admin", "SuperAdmin"],
  "hris.tab.payroll": ["Admin", "SuperAdmin"],
  "hris.tab.performance": ["Admin", "SuperAdmin"],
  "hris.tab.hiring": ["Admin", "SuperAdmin"],
  "hris.tab.analytics": ["Admin", "SuperAdmin"],
  "hris.action.manage-employees": ["Admin", "SuperAdmin"],
  "hris.action.record-attendance": ["Admin", "SuperAdmin"],
  "hris.action.request-leave": ["Admin", "SuperAdmin"],
  "hris.action.review-leave": ["Admin", "SuperAdmin"],
  "hris.action.manage-shifts": ["Admin", "SuperAdmin"],
  "hris.action.manage-job-titles": ["Admin", "SuperAdmin"],
  "hris.field.employee-directory": ["Admin", "SuperAdmin"],
  "hris.field.employee-contact": ["Admin", "SuperAdmin"],
  "hris.field.attendance-records": ["Admin", "SuperAdmin"],
  "hris.field.leave-records": ["Admin", "SuperAdmin"],
  "hris.field.leave-reasons": ["Admin", "SuperAdmin"],
  "hris.field.shift-schedule": ["Admin", "SuperAdmin"],
  "hris.field.job-title-catalog": ["Admin", "SuperAdmin"],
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
  "cbt.action.manage-settings": ["Admin", "SuperAdmin"],
  "cbt.action.start-exam": ["Santri"],
  "cbt.action.save-answer": ["Santri"],
  "cbt.action.submit-exam": ["Santri"],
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
  "tahfidz.action.manage-halaqah": ["tahfidz.tab.halaqah"],
  "tahfidz.action.record-setoran": ["tahfidz.tab.records"],
  "tahfidz.action.manage-targets": ["tahfidz.tab.targets"],
  "tahfidz.action.export-report": ["tahfidz.tab.records"],
  "tahfidz.action.manage-sessions": ["tahfidz.tab.talaqqi", "tahfidz.tab.exams"],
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
  "academic.action.write-schedule": ["academic.tab.schedule"],
  "academic.action.write-journal": ["academic.tab.journal"],
  "academic.action.write-assessment": ["academic.tab.assessment"],
  "academic.action.manage-report-card": ["academic.tab.report-card"],
  "academic.action.resolve-conflicts": ["academic.tab.conflict-resolver"],
  "academic.field.student-roster": ["academic.tab.assessment"],
  "academic.field.student-identifiers": ["academic.tab.assessment"],

  "finance.action.issue-bill": ["finance.tab.bills"],
  "finance.action.submit-payment": ["finance.tab.bills"],
  "finance.action.submit-expense": ["finance.tab.expenses"],
  "finance.action.review-payment": ["finance.tab.bills"],
  "finance.action.approve-expense": ["finance.tab.expenses"],
  "finance.action.manage-lock": ["finance.tab.ledger"],
  "finance.action.export-ledger": ["finance.tab.ledger"],
  "finance.field.student-billing": ["finance.tab.bills"],
  "finance.field.expense-approval": ["finance.tab.expenses"],
  "finance.field.ledger": ["finance.tab.ledger"],
  "finance.field.admin-summary": ["finance.tab.ledger"],
  "finance.field.payment-proof": ["finance.tab.bills"],

  "library.action.manage-catalog": ["library.tab.catalog"],
  "library.action.manage-circulation": ["library.tab.circulation"],
  "library.action.manage-digital-assets": ["library.tab.digital"],
  "library.field.circulation-roster": ["library.tab.circulation"],
  "library.field.student-circulation": ["library.tab.circulation"],
  "library.field.digital-assets": ["library.tab.digital"],

  "communication.action.publish-announcement": ["communication.tab.announcements"],
  "communication.action.manage-templates": ["communication.tab.templates"],
  "communication.action.acknowledge-announcement": ["communication.tab.announcements"],
  "communication.action.create-ticket": ["communication.tab.helpdesk"],
  "communication.action.transition-ticket": ["communication.tab.helpdesk"],
  "communication.action.send-message": ["communication.tab.messages"],
  "communication.action.update-message-status": ["communication.tab.messages"],
  "communication.field.audience-metrics": ["communication.tab.announcements"],
  "communication.field.ticket-roster": ["communication.tab.helpdesk"],
  "communication.field.own-ticket": ["communication.tab.helpdesk"],
  "communication.field.direct-messages": ["communication.tab.messages"],
  "communication.field.tenant-recipient-directory": ["communication.tab.messages"],
  "communication.field.admin-recipient-directory": ["communication.tab.messages", "communication.tab.helpdesk"],

  "boarding.action.assign-room": ["boarding.tab.rooms"],
  "boarding.action.request-permit": ["boarding.tab.permits"],
  "boarding.action.process-permit": ["boarding.tab.permits"],
  "boarding.action.record-discipline": ["boarding.tab.discipline"],
  "boarding.action.resolve-discipline": ["boarding.tab.discipline"],
  "boarding.action.mark-attendance": ["boarding.tab.attendance"],
  "boarding.action.assign-staff": ["boarding.tab.assignments"],
  "boarding.action.record-audit": ["boarding.tab.facility-ops"],
  "boarding.action.create-facility-ticket": ["boarding.tab.facility-ops"],
  "boarding.action.resolve-facility-ticket": ["boarding.tab.facility-ops"],
  "boarding.field.student-identifiers": ["boarding.tab.rooms", "boarding.tab.discipline", "boarding.tab.attendance"],
  "boarding.field.permit-identifiers": ["boarding.tab.permits"],
  "boarding.field.facility-audits": ["boarding.tab.facility-ops"],
  "boarding.field.facility-reporter": ["boarding.tab.facility-ops"],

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
  "ppdb.action.update-stage": ["ppdb.tab.candidates"],
  "ppdb.action.evaluate-entry-exam": ["ppdb.tab.candidates"],
  "ppdb.action.evaluate-interview": ["ppdb.tab.candidates"],
  "ppdb.action.evaluate-religious": ["ppdb.tab.candidates"],
  "ppdb.action.manage-notes": ["ppdb.tab.candidates"],
  "ppdb.action.upload-documents": ["ppdb.tab.candidates"],
  "ppdb.action.download-documents": ["ppdb.tab.candidates"],
  "ppdb.action.issue-bills": ["ppdb.tab.candidates"],
  "ppdb.action.onboard-student": ["ppdb.tab.candidates"],
  "ppdb.field.candidate-contact": ["ppdb.tab.candidates"],
  "ppdb.field.candidate-directory": ["ppdb.tab.candidates"],
  "ppdb.field.selection-status": ["ppdb.tab.candidates"],
  "ppdb.field.assessment-scores": ["ppdb.tab.candidates"],
  "ppdb.field.religious-assessment": ["ppdb.tab.candidates"],
  "ppdb.field.internal-notes": ["ppdb.tab.candidates"],
  "ppdb.field.document-status": ["ppdb.tab.candidates"],
  "ppdb.field.billing-status": ["ppdb.tab.candidates"],
  "ppdb.field.onboarding-status": ["ppdb.tab.candidates"],

  "hris.action.manage-employees": ["hris.tab.employees"],
  "hris.action.record-attendance": ["hris.tab.attendance"],
  "hris.action.request-leave": ["hris.tab.leave"],
  "hris.action.review-leave": ["hris.tab.leave"],
  "hris.action.manage-shifts": ["hris.tab.shifts"],
  "hris.action.manage-job-titles": ["hris.tab.hiring"],
  "hris.field.employee-directory": ["hris.tab.employees"],
  "hris.field.employee-contact": ["hris.tab.employees"],
  "hris.field.attendance-records": ["hris.tab.attendance"],
  "hris.field.leave-records": ["hris.tab.leave"],
  "hris.field.leave-reasons": ["hris.tab.leave"],
  "hris.field.shift-schedule": ["hris.tab.shifts"],
  "hris.field.job-title-catalog": ["hris.tab.hiring"],

  "cbt.action.manage-questions": ["cbt.tab.questions"],
  "cbt.action.manage-exams": ["cbt.tab.exams"],
  "cbt.action.manage-assignments": ["cbt.tab.exams"],
  "cbt.action.manage-settings": ["cbt.tab.settings"],
  "cbt.action.start-exam": ["cbt.tab.student-exam"],
  "cbt.action.save-answer": ["cbt.tab.student-exam"],
  "cbt.action.submit-exam": ["cbt.tab.student-exam"],
  "cbt.field.participant-results": ["cbt.tab.results"],
  "cbt.field.student-roster": ["cbt.tab.exams", "cbt.tab.monitor", "cbt.tab.results"],
  "cbt.field.answer-key": ["cbt.tab.questions"],
  "cbt.field.question-explanation": ["cbt.tab.questions"],
} as const satisfies Partial<Record<RolePermissionId, readonly RoleTabPermissionId[]>>;

export function getRolePermissionParentTabs(permissionId: string): readonly RoleTabPermissionId[] {
  return ROLE_PERMISSION_PARENT_TABS[permissionId as RolePermissionId] || [];
}

/** Additional data permissions required before an action is usable. */
export const ROLE_PERMISSION_REQUIRED_PARENTS = {
  "ppdb.action.create-candidate": ["ppdb.field.candidate-directory"],
  "ppdb.action.import-candidates": ["ppdb.field.candidate-directory"],
  "ppdb.action.update-stage": ["ppdb.field.candidate-directory"],
  "ppdb.action.evaluate-entry-exam": ["ppdb.field.candidate-directory"],
  "ppdb.action.evaluate-interview": ["ppdb.field.candidate-directory"],
  "ppdb.action.evaluate-religious": ["ppdb.field.candidate-directory"],
  "ppdb.action.manage-notes": ["ppdb.field.candidate-directory"],
  "ppdb.action.upload-documents": ["ppdb.field.candidate-directory"],
  "ppdb.action.download-documents": ["ppdb.field.candidate-directory"],
  "ppdb.action.issue-bills": ["ppdb.field.candidate-directory"],
  "ppdb.action.onboard-student": ["ppdb.field.candidate-directory"],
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
  "academic.action.resolve-conflicts",
  "academic.field.student-roster",
  "academic.field.student-identifiers",
  "communication.action.publish-announcement",
  "communication.action.manage-templates",
  "communication.action.acknowledge-announcement",
  "communication.action.create-ticket",
  "communication.action.transition-ticket",
  "communication.action.send-message",
  "communication.action.update-message-status",
  "communication.tab.announcements",
  "communication.tab.helpdesk",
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
  "boarding.tab.discipline",
  "boarding.tab.attendance",
  "boarding.tab.assignments",
  "boarding.tab.facility-ops",
  "boarding.action.assign-room",
  "boarding.action.request-permit",
  "boarding.action.process-permit",
  "boarding.action.record-discipline",
  "boarding.action.resolve-discipline",
  "boarding.action.mark-attendance",
  "boarding.action.assign-staff",
  "boarding.action.record-audit",
  "boarding.action.create-facility-ticket",
  "boarding.action.resolve-facility-ticket",
  "boarding.field.student-identifiers",
  "boarding.field.permit-identifiers",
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
  "ppdb.action.create-candidate",
  "ppdb.action.import-candidates",
  "ppdb.action.update-stage",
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
  "ppdb.field.assessment-scores",
  "ppdb.field.religious-assessment",
  "ppdb.field.internal-notes",
  "ppdb.field.document-status",
  "ppdb.field.billing-status",
  "ppdb.field.onboarding-status",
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
  "hris.field.employee-directory",
  "hris.field.employee-contact",
  "hris.field.attendance-records",
  "hris.field.leave-records",
  "hris.field.leave-reasons",
  "hris.field.shift-schedule",
  "hris.field.job-title-catalog",
  "finance.tab.bills",
  "finance.tab.expenses",
  "finance.tab.ledger",
  "finance.action.issue-bill",
  "finance.action.submit-payment",
  "finance.action.submit-expense",
  "finance.action.review-payment",
  "finance.action.approve-expense",
  "finance.action.manage-lock",
  "finance.action.export-ledger",
  "finance.field.student-billing",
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
  "cbt.action.manage-settings",
  "cbt.action.start-exam",
  "cbt.action.save-answer",
  "cbt.action.submit-exam",
] as const satisfies readonly RolePermissionId[];

const USER_OVERRIDABLE_ROLE_PERMISSION_SET = new Set<string>(USER_OVERRIDABLE_ROLE_PERMISSION_IDS);

/** Return detailed permissions supported for per-account configuration. */
export function getUserOverridableRolePermissionIds(role: UserRole): RolePermissionId[] {
  return USER_OVERRIDABLE_ROLE_PERMISSION_IDS.filter((permissionId) =>
    (ROLE_PERMISSION_POLICIES[permissionId] as readonly UserRole[]).includes(role)
      && isModuleAccessible(role, permissionId.split(".")[0] as ModuleId)
      && isRolePermissionAllowed(role, permissionId),
  );
}

/** Return only the tab/action/field permissions granted by the immutable role baseline. */
export function getRolePermissionIds(role: UserRole): RolePermissionId[] {
  return (Object.keys(ROLE_PERMISSION_POLICIES) as RolePermissionId[]).filter((permissionId) =>
    (ROLE_PERMISSION_POLICIES[permissionId] as readonly UserRole[]).includes(role)
      && isModuleAccessible(role, permissionId.split(".")[0] as ModuleId)
      && isRolePermissionAllowed(role, permissionId),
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
      && (ROLE_PERMISSION_POLICIES as Record<string, readonly UserRole[]>)[permissionId]?.includes(role) === true
      && isModuleAccessible(role, permissionId.split(".")[0] as ModuleId)
      && isRolePermissionAllowed(role, permissionId)
      && (allowed !== true || getRolePermissionRequiredParents(permissionId).every((parentId) =>
        isRolePermissionAllowed(role, parentId, value as Record<string, boolean>))),
  );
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
  if (role === "SuperAdmin") return true;
  // Role policies are the maximum. An account may choose among supported
  // permissions in that baseline, but a stored true cannot add a role the
  // account does not have or bypass a disabled parent module.
  if (USER_OVERRIDABLE_ROLE_PERMISSION_SET.has(permissionId)
    && userPermissions && Object.prototype.hasOwnProperty.call(userPermissions, permissionId)) {
    return userPermissions[permissionId] === true;
  }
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

  // Role baseline is the maximum authority, even when a stale per-user record
  // explicitly says true. This prevents cross-role privilege leakage.
  const roleBaseline = ROLE_MODULES[role] || [];
  if (!roleBaseline.includes(moduleId)) return false;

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
  const targetRoleBaseline = new Set(ROLE_MODULES[targetRole] || []);
  const previousTargetExplicitGrants = new Set(
    Object.entries(previousTargetPermissions || {})
      .filter(([, allowed]) => allowed === true)
      .map(([moduleId]) => moduleId as ModuleId),
  );
  const outOfRoleGrants = Object.entries(targetPermissions || {})
    .filter(([moduleId, allowed]) => allowed === true
      && ALL_SYSTEM_MODULE_IDS.includes(moduleId as ModuleId)
      && !targetRoleBaseline.has(moduleId as ModuleId)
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
