Warning: truncated output (original token count: 121826)
Total output lines: 8027

import express from "express";
import { accountingReportMappingDiagnostics } from "./src/server/supabaseAccounting";
import { mountStaticApplication } from "./src/server/staticApplication";
import path from "path";
import dotenv from "dotenv";
import { PUBLIC_CLIENT_RUNTIME_CONFIG_KEYS } from "./src/publicRuntimeConfigKeys";
import { createHash, randomUUID } from "node:crypto";
import { listAcademicAttendanceClasses, getAcademicClassAttendance, saveAcademicClassAttendance } from "./src/server/supabaseAcademic";
import { academicClassAttendanceTrend } from "./src/server/supabaseAcademic";
import { resolveTrustedProxyHops } from "./src/server/trustedProxyHops";
import { isPrintableCardKind, listPrintableCardHistory, recordPrintableCards, reprintPrintableCards, PrintableCardHistoryError } from "./src/server/printableCardHistory";
import { listCardDesigns, readCardDesignArtwork, saveCardDesign } from "./src/server/printableCardDesigns";
import { createApiReadConcurrencyLimiter, createReadConcurrencyLimiter, resolveReadConcurrencyLimit } from "./src/server/readConcurrency";
import { createApiWriteConcurrencyLimiter, resolveWriteConcurrencyLimit } from "./src/server/writeConcurrency";
import { getMasterDataStructureTabPermission, projectMasterDataStudentFields, projectMasterDataStructureRecords } from "./src/server/masterDataPermissions";
import { logRuntimeFeatureUnavailable } from "./src/server/runtimeDiagnostics";
import { billEmailConfig, billEmailHistory, cancelBillEmail, cancelBillEmailSeries, dispatchBillEmails, scheduleBillEmail, scheduleBillEmailSeries } from "./src/server/financeBillEmail";
import { cancelBillPortal, listBillPortal, myBillPortal, readBillPortal, scheduleBillPortal } from "./src/server/financeBillPortal";
import { processBillEmailWebhook, verifyBillEmailWebhook } from "./src/server/billEmailWebhook";
import { communicationEmailConfig, dispatchCommunicationEmails } from "./src/server/communicationEmail";
import { createGatewayPayment, gatewayAvailability, listGatewayPayments, receiveMidtransNotification, reconcileDueGatewayPayments, refreshGatewayPayment } from "./src/server/financePaymentGateway";
import { midtransConfigs, midtransNotificationConfig } from "./src/server/midtransVirtualAccount";
import { listSupabaseQuranSurahs, SupabaseQuranCatalogError } from "./src/server/supabaseQuranCatalog";
import { Buffer } from "node:buffer";
import { sanitizePublicErrorPayload } from "./src/server/publicErrorMessage.mjs";
import { accountingPayables, accountingPayableProcurementOrders, mutateAccountingPayable, mutateAccountingPayableFromPurchase,
  accountingFixedAssets, mutateAccountingFixedAsset, accountingFixedAssetRollforward, accountingFixedAssetReconciliation,
  accountingReleaseReport, mutateAccountingRelease,
  accountingBudget, mutateAccountingBudget, accountingFunds, accountingRestrictedFundReport, accountingRestrictedFundActivity, mutateAccountingFund, accountingConsolidation, mutateAccountingConsolidation,
  accountingExpenses, mutateAccountingExpense, accountingCooperative, mutateAccountingCooperative,
  accountingInventory, mutateAccountingInventory, payrollSnapshot, payrollRunDetail, payrollAnnualRegister, mutatePayroll,
  payrollSettlementSnapshot, mutatePayrollSettlement } from "./src/server/supabaseAccounting";
import {
  IdentityConflictError,
  IdentityUnavailableError,
  checkIdentityStoreReady,
  changeInitialPassword,
  createAuthUserWithProfile,
  guardianCanAccessCandidate,
  guardianCanAccessStudent,
  listGuardianStudents,
  createGuardianAccountInvitation,
  listGuardianAccountCandidates,
  verifyGuardianAccountInvitation,
  claimGuardianAccountInvitation,
  claimGuardianAccountByVerifiedEmail,
  createRecoveryLink,
  getUserProfile,
  listAssignableOrganizationUnits,
  listTenantProfilesPage,
  setAuthDisabled,
  updateUserProfile,
  verifyAccessToken,
} from "./src/server/identityStore";
import {
  acknowledgeCommunicationAnnouncement,
  cancelCommunicationAnnouncementSchedule,
  CommunicationStoreError,
  createCommunicationAnnouncement,
  downloadCommunicationAttachment,
  listCommunicationAnnouncements,
  listCommunicationAudienceClasses,
  previewCommunicationAudience,
  publishDueCommunicationAnnouncements,
} from "./src/server/communicationAnnouncements";
import {
  createCommunicationDirectMessage,
  createCommunicationTicket,
  listCommunicationOps,
  transitionCommunicationDirectMessage,
  transitionCommunicationTicket,
  upsertCommunicationTemplate,
  listCommunicationPrivacyRequests,
  recordCommunicationPrivacyRequest,
} from "./src/server/communicationOps";
import {
  getTenantSystemSettings,
  saveTenantSystemSettings,
  SystemSettingsStoreError,
} from "./src/server/systemSettingsStore";
import { projectPublicPortal } from "./src/lib/publicPortalContent";
import { recordTenantSearchFeedback, SearchFeedbackStoreError } from "./src/server/searchFeedbackStore";
import {
  ALL_SYSTEM_MODULE_IDS as ALL_SYSTEM_MODULES,
  PLATFORM_ONLY_MODULES,
  isModuleAccessible,
  isRolePermissionAllowed,
  findUnauthorizedModuleGrants,
  findUnauthorizedRolePermissionGrants,
  isValidModulePermissions,
  isValidRolePermissionOverrides,
  normalizeUserRolePermissionOverrides,
  type RolePermissionId,
  type UserRole,
} from "./src/rbac";
import {
  analyzeSupabaseTahfidzHalaqahs,
  assignSupabaseTahfidzMembership,
  listSupabaseTahfidzAchievementPage,
  listSupabaseTahfidzLeaderboard,
  listSupabaseTahfidzSessions,
  issueSupabaseTahfidzCertificate,
  listTahfidzExamRubrics,
  listSupabaseTahfidzRosterPage,
  listSupabaseTahfidzSnapshot,
  listSupabaseTahfidzPeerReviews,
  listSupabaseTahfidzRecordPage,
  listSupabaseTahsinProgress,
  recordSupabaseTahsinProgress,
  moderateSupabaseTahfidzPeerReview,
  mutateSupabaseTahfidzSession,
  recordSupabaseTahfidzSetoran,
  recordSupabaseTahfidzTarget,
  recordSupabaseTahfidzTargetsBulk,
  saveSupabaseTahfidzHalaqah,
  saveTahfidzExamRubric,
  submitSupabaseTahfidzPeerReview,
  SupabaseTahfidzError,
} from "./src/server/supabaseTahfidz";
import {
  deleteSupabaseFinanceProof,
  downloadSupabaseFinanceProof,
  FinanceProofStorageError,
  uploadSupabaseFinanceProof,
} from "./src/server/financeProofStorage";
import { consumeFinanceProofUploadRateLimit } from "./src/server/financeProofRateLimit";
import {
  archiveSupabaseMasterDataStudent,
  applySupabaseMasterDataStudentImport,
  applySupabaseMasterDataStructureImport,
  assignSupabaseStudentRoom,
  deleteSupabaseMasterDataStructure,
  exportSupabaseMasterDataStudents,
  listSupabaseBoardingSnapshot,
  listSupabaseStudentRoomAssignmentHistory,
  getSupabaseMasterDataStudent,
  listSupabaseMasterDataStudentsPage,
  listSupabaseMasterDataAuditPage,
  listSupabaseMasterDataStructures,
  onboardSupabaseAcceptedCandidate,
  previewSupabaseMasterDataStudentImport,
  previewSupabaseMasterDataStructureImport,
  SupabaseOnboardingError,
  upsertSupabaseMasterDataStudent,
  upsertSupabaseMasterDataStructure,
} from "./src/server/supabaseOnboarding";
import {
  listSupabaseReferenceItems,
  saveSupabaseReferenceItem,
  SupabaseReferenceCatalogError,
  REFERENCE_DOMAINS,
} from "./src/server/supabaseReferenceCatalog";
import {
  listSupabaseTenantNamingSeries,
  saveSupabaseTenantNamingSeries,
  SupabaseNamingSeriesError,
} from "./src/server/supabaseNamingSeries";
import {
  createSupabaseAlumniEvent,
  graduateSupabaseStudent,
  listSupabaseAlumniEvents,
  listSupabaseAlumniSnapshot,
  listSupabaseAlumniTracerSnapshot,
  SupabaseAlumniError,
  upsertSupabaseAlumniTracerResponse,
  updateSupabaseAlumniEventStatus,
} from "./src/server/supabaseAlumni";
import {
  checkoutSupabaseLibraryBook,
  listSupabaseLibrarySnapshot,
  returnSupabaseLibraryBook,
  SupabaseLibraryError,
  upsertSupabaseLibraryBook,
} from "./src/server/supabaseLibrary";
import {
  createSupabaseLibraryDigitalAssetDownloadUrl,
  finalizeSupabaseLibraryDigitalAssetUpload,
  listSupabaseLibraryDigitalAssets,
  reserveSupabaseLibraryDigitalAssetUpload,
  SupabaseLibraryAssetError,
} from "./src/server/supabaseLibraryAssets";
import {
  createSupabaseDocumentAttachmentDownloadUrl,
  createSupabaseDocumentRecord,
  finalizeSupabaseDocumentAttachmentUpload,
  listSupabaseDocumentRecords,
  listSupabaseLetterTemplates,
  listSupabaseLetterTemplateHistory,
  listSupabaseLetterheadUnits,
  listSupabaseLetterSignatories,
  readSupabaseDocumentLetter,
  reserveSupabaseDocumentAttachmentUpload,
  saveSupabaseDocumentLetter,
  saveSupabaseLetterTemplate,
  SupabaseDocumentError,
  transitionSupabaseDocument,
} from "./src/server/supabaseDocuments";
import {
  getDocumentReadAccess,
  parseDocumentView,
} from "./src/server/documentPermissions";
import {
  listSupabaseCrmContactsPage,
  listSupabaseCrmInteractionsPage,
  recordSupabaseCrmInteraction,
  saveSupabaseCrmContact,
  sendSupabaseCrmOpenWaBroadcast,
  type CrmContactDraft,
  SupabaseCrmError,
} from "./src/server/supabaseCrm";
import { getOpenWaStatus, OpenWaGatewayError } from "./src/server/openWaGateway";

import {
  createSupabaseLaundryOrder,
  getSupabaseLaundrySnapshot,
  saveSupabaseLaundrySettings,
  SupabaseLaundryError,
  transitionSupabaseLaundryOrder,
} from "./src/server/supabaseLaundry";
import { listBoardingVisits, requestBoardingVisit, saveBoardingVisitSpace, transitionBoardingVisit } from "./src/server/boardingGuardianVisits";
import {
  listSupabaseBoardingPermits,
  requestSupabaseBoardingPermit,
  transitionSupabaseBoardingPermit,
} from "./src/server/supabaseBoardingPermits";
import {
  createSupabaseFinanceBills,
  financeWaiverSnapshot,
  mutateFinanceWaiver,
  createSupabaseFinanceExpense,
  getSupabaseFinanceBill,
  listSupabaseFinanceSnapshot,
  registerSupabaseFinanceProof,
  reviewSupabaseFinanceBill,
  settleSupabaseFinanceCashier,
  recordSupabaseFinanceInstallment,
  financeBillPaymentHistory,
  reviewSupabaseFinanceExpense,
  setSupabaseFinanceLock,
  SupabaseFinanceError,
} from "./src/server/supabaseFinance";
import {
  getSupabaseFinanceBudgetSnapshot,
  mutateSupabaseFinanceBudget,
  SupabaseFinanceBudgetError,
} from "./src/server/supabaseFinanceBudget";
import { AccountingError, accountingSnapshot, accountingDetail, accountingJournalPage, accountingLedger, accountingReportLedger, accountingDimensions, accountingCashbook, accountingPresentation, mutateAccountingPresentation, accountingTax, accountingTaxReconciliation, accountingTaxLines, mutateAccountingTax, accountingSppPreview, accountingSppRules, accountingSppAdvances, accountingSppAdvancePage, accountingSppReconciliation, mutateAccounting, mutateAccountingSpp, accountingReports, accountingReportRun, accountingReportPreview, mutateAccountingReport, accountingBank, accountingBankStatement, mutateAccountingBank, accountingDonations, mutateAccountingDonation, accountingDonationReconciliation } from "./src/server/supabaseAccounting";
import { accountingExpenseNatureList, accountingExpenseNaturePreview, mutateAccountingExpenseNature } from "./src/server/supabaseAccounting";
import { accountingSppAutomation, configureAccountingSppAutomation, processAccountingSppSettlements } from "./src/server/supabaseAccounting";
import { accountingIndirectList, accountingIndirectPreview, mutateAccountingIndirect, accountingManagementMeasures, mutateAccountingManagementMeasure, studentSavingsSnapshot, mutateStudentSavings,
  studentSavingsClassOptions, submitStudentSavingsBulk } from "./src/server/supabaseAccounting";
import {
  assignSupabaseLegacyFinanceExpenseUnit,
  assignSupabaseMasterDataUnit,
  getSupabaseEnterpriseUnitsSnapshot,
  getSupabaseUnmappedFinanceExpenses,
  getSupabaseUnmappedMasterDataUnits,
  mutateSupabaseEnterpriseUnit,
  SupabaseEnterpriseUnitsError,
} from "./src/server/supabaseEnterpriseUnits";
import { getSupabaseDashboardSnapshot, getDashboardLayout, saveDashboardLayout, SupabaseDashboardError } from "./src/server/supabaseDashboard";
import {
  assignSupabaseAcademicClassUnit,
  getSupabaseAcademicClassPage,
  getSupabaseAcademicRecordsPage,
  getSupabaseAcademicRosterPage,
  getSupabaseAcademicConflictSchedules,
  getSupabaseAcademicPortalPage,
  getSupabaseAcademicPortalStudent,
  getSupabaseAcademicSnapshot,
  applySupabaseAcademicReportAction,
  getPublishedAcademicReportCards,
  getPublishedAcademicClassStudentIds,
  getSupabaseAcademicReportWorkspace,
  getSupabaseAcademicReportPreview,
  getSupabaseUnmappedAcademicClasses,
  listAcademicDiniyahRules,
  saveAcademicDiniyahRule,
  academicKktpThreshold,
  saveSupabaseAcademicRecord,
  SupabaseAcademicError,
} from "./src/server/supabaseAcademic";
import { canReadAcademicStudentRoster, hasAcademicWorkspaceAccess, projectAcademicSnapshotForPermissions, projectAcademicStudentIdentifiers } from "./src/server/academicPermissions";
import { hasLmsWorkspaceAccess, projectLmsSnapshotForPermissions } from "./src/server/lmsPermissions";
import { resolveAcademicPortalStudentId } from "./src/lib/academicPortalPagination";
import {
  adjustSupabaseCooperativeStock,
  checkoutSupabaseCooperativeSale,
  getSupabaseCooperativeSnapshot,
  manageSupabaseCooperativeProduct,
  manageSupabaseCooperativeSupplier,
  setSupabaseCooperativeWalletPolicy,
  SupabaseCooperativeError,
  topUpSupabaseCooperativeWallet,
} from "./src/server/supabaseCooperative";
import {
  assignSupabaseHrisShift,
  assertSupabaseHrisAttendanceScope,
  cancelSupabaseHrisShiftAssignment,
  createSupabaseHrisShiftTemplate,
  deactivateSupabaseHrisShiftTemplate,
  listSupabaseHrisSnapshot,
  listSupabaseHrisLinkableAccounts,
  listSupabaseHrisShiftSnapshot,
  linkSupabaseHrisEmployeeAccount,
  recordSupabaseHrisAttendance,
  requestSupabaseHrisLeave,
  reviewSupabaseHrisLeave,
  SupabaseHrisError,
  upsertSupabaseHrisEmployee,
} from "./src/server/supabaseHris";
import { projectHrisSnapshotForPermissions } from "./src/lib/hrisPermissions";
import {
  createSupabaseCbtExam,
  getSupabaseCbtAdminParticipantPreview,
  getSupabaseCbtAdminDashboardSummary,
  getSupabaseCbtStudentSnapshot,
  listSupabaseCbtAdminAssignmentPage,
  listSupabaseCbtAdminExamPage,
  listSupabaseCbtAdminStudentPage,
  listSupabaseCbtAdminSnapshot,
  listSupabaseCbtQuestionPage,
  saveSupabaseCbtTenantSettings,
  saveSupabaseCbtAttemptAnswers,
  startSupabaseCbtAttempt,
  submitSupabaseCbtAttempt,
  SupabaseCbtError,
  upsertSupabaseCbtQuestion,
} from "./src/server/supabaseCbt";


import {
  createSupabasePpdbCandidateBill,
  createSupabasePpdbCandidates,
  downloadSupabasePpdbCandidateDocument,
  getSupabasePpdbCandidateInterviewAppointment,
  listSupabasePpdbCandidates,
  previewSupabasePpdbCandidates,
  previewPpdbSelection,
  listPpdbSelectionTracks, getPpdbCandidateTrack, mutatePpdbSelectionTrack,
  listPpdbSelectionDecisions, mutatePpdbSelectionDecision,
  saveSupabasePpdbInterviewAppointment,
  SupabasePpdbError,
  transitionSupabasePpdbInterviewAppointment,
  updateSupabasePpdbCandidate,
  uploadSupabasePpdbCandidateDocument,
} from "./src/server/supabasePpdb";
import { getPpdbCandidateReadAccess, projectPpdbCandidatePage } from "./src/server/ppdbPermissions";
import { buildPpdbCandidatesCsv } from "./src/utils/ppdbCsvExport";
import {
  addSupabaseLmsLearningRecord,
  getSupabaseLmsSnapshot,
  getLmsEnrollmentHistory,
  gradeSupabaseLmsSubmission,
  manageSupabaseLmsCatalog,
  saveSupabaseLmsProgress,
  submitSupabaseLmsAssignment,
  SupabaseLmsError,
} from "./src/server/supabaseLms";
import {
  adjustSupabaseHealthcareStock,
  createSupabaseHealthcareMedicine,
  createSupabaseHealthcareVisit,
  getSupabaseHealthcareSnapshot,
  saveSupabaseHealthcareRecord,
  SupabaseHealthcareError,
} from "./src/server/supabaseHealthcare";
import {
  adjustSupabaseGeneralAffairsStock,
  getSupabaseGeneralAffairsSnapshot,
  getSupabaseFleetSnapshot,
  manageSupabaseFleetAsset,
  getGaProcurementSnapshot,
  mutateGaProcurement,
  getGaKitchenSnapshot,
  mutateGaKitchen,
  listKitchenTransferCandidates,
  transferGaInventoryToKitchen,
  getFleetTrips, findFleetDrivers, recordFleetTrip, listAssetMaintenance, recordAssetMaintenance,
  manageSupabaseGeneralAffairsFacility,
  manageSupabaseGeneralAffairsInventory,
  SupabaseGeneralAffairsError,
} from "./src/server/supabaseGeneralAffairs";
import { getGeneralAffairsReadAccess, projectGeneralAffairsSnapshot, projectFleetSnapshot } from "./src/server/generalAffairsPermissions";
import { getCooperativeReadAccess, projectCooperativeSnapshot } from "./src/server/cooperativePermissions";
import { getDonationReadAccess, projectDonationSnapshot } from "./src/server/donationPermissions";
import { filterCrmContactsQuery, getCrmReadAccess, projectCrmContactsPage, projectCrmInteractionsPage } from "./src/server/crmPermissions";
import { getMarketplaceReadAccess, projectMarketplaceSnapshot } from "./src/server/marketplacePermissions";
import { getDashboardReadAccess, projectDashboardSnapshot, type IntelligenceView } from "./src/server/dashboardPermissions";
import { ENTERPRISE_VIEWS, getEnterpriseReadAccess, projectEnterpriseFinanceSnapshot, projectEnterpriseUnmappedFinance, projectEnterpriseUnmappedMasterData, projectEnterpriseUnitsSnapshot, type EnterpriseView } from "./src/server/enterprisePermissions";
import { ERP_BUDGET_VIEWS, getFinanceBudgetReadAccess, projectFinanceBudgetFinanceSnapshot, projectFinanceBudgetSnapshot, type ErpBudgetView } from "./src/server/financeBudgetPermissions";
import { getLaundryVisibleTabIds, hasLaundryPermission, projectLaundrySnapshotForPermissions } from "./src/server/laundryPermissions";
import { getAlumniVisibleTabIds, hasAlumniPermission, projectAlumniCommunityEventsForPermissions, projectAlumniSnapshotForPermissions, projectAlumniTracerSnapshotForPermissions } from "./src/server/alumniPermissions";
import { hasUserManagementPermission, projectUserManagementProfile } from "./src/server/userManagementPermissions";
import {
  adjustSupabaseMarketplaceStock,
  createSupabaseMarketplaceOrder,
  getSupabaseMarketplaceSnapshot,
  manageSupabaseMarketplaceProduct,
  SupabaseMarketplaceError,
  transitionSupabaseMarketplaceOrder,
} from "./src/server/supabaseMarketplace";
import {
  getSupabaseFacilityBookings,
  manageSupabaseFacilityBooking,
  SupabaseFacilityBookingError,
} from "./src/server/supabaseFacilityBookings";
import {
  getSupabaseDonationSnapshot,
  manageSupabaseDonationCampaign,
  manageSupabaseDonationDonor,
  manageSupabaseWaqfAsset,
  recordSupabaseDonation,
  SupabaseDonationError,
  voidSupabaseDonation,
} from "./src/server/supabaseDonation";
import {
  getSupabasePublicGuardianRegistrationConfig,
  getSupabasePublicPpdbConfig,
  submitSupabasePublicPpdbRegistration,
} from "./src/server/supabasePublicPpdb";
import {
  createSupabaseBoardingDiscipline,
  listSupabaseBoardingDiscipline,
  resolveSupabaseBoardingDiscipline,
} from "./src/server/supabaseBoardingDiscipline";
import {
  createSupabaseBoardingCounseling,
  listSupabaseBoardingCounselorCandidates,
  listSupabaseBoardingCounseling,
  listSupabaseBoardingCounselingStudents,
  setSupabaseBoardingCaseCounselors,
} from "./src/server/supabaseBoardingCounseling";
import {
  getSupabaseBoardingAttendance,
  setSupabaseBoardingAttendance,
} from "./src/server/supabaseBoardingAttendance";
import {
  assignSupabaseBoardingLocationUnit,
  listSupabaseBoardingStaffAssignments,
  setSupabaseBoardingStaffAssignment,
} from "./src/server/supabaseBoardingAssignments";
import {
  createSupabaseBoardingCleanlinessAudit,
  createSupabaseBoardingFacilityTicket,
  listSupabaseBoardingFacilityOps,
  resolveSupabaseBoardingFacilityTicket,
} from "./src/server/supabaseBoardingFacilityOps";

const FEATURE_UNAVAILABLE_MESSAGE = "Layanan ini belum tersedia saat ini. Silakan coba kembali nanti.";

dotenv.config();

function resolveUserModulePermissions(
  role: string,
  perms?: Record<string, boolean> | null,
  rolePermissionOverrides?: Record<string, boolean> | null,
): Record<string, boolean> {
  const result: Record<string, boolean> = {};
  const supportedRoles = ["SuperAdmin", "Admin", "Ustadz", "Pegawai", "Santri", "Walisantri", "Public"] as const;
  const safeRole: UserRole = supportedRoles.includes(role as UserRole) ? role as UserRole : "Public";
  ALL_SYSTEM_MODULES.forEach((modId) => {
    result[modId] = isModuleAccessible(safeRole, modId, perms);
  });
  // Keep only explicit per-account choices for permissions that exist inside
  // the target role's immutable baseline. The baseline remains the hard ceiling.
  const overrides = safeRole === "SuperAdmin" ? {} : rolePermissionOverrides ?? perms ?? {};
  Object.assign(result, normalizeUserRolePermissionOverrides(safeRole, overrides));
  return result;
}

function identityFailure(res: express.Response, err: unknown) {
  if (err instanceof IdentityUnavailableError) {
    return res.status(503).json({
      code: "SUPABASE_IDENTITY_UNAVAILABLE",
      error: err.message,
    });
  }
  if (err instanceof IdentityConflictError) {
    return res.status(400).json({ code: "CREATION_FAILED", error: err.message });
  }
  return null;
}

// Middleware: Authenticate caller with the Supabase session token.
async function requireAuth(req: express.Request, res: express.Response, next: express.NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).json({ code: "UNAUTHORIZED", error: "Missing or invalid authorization header" });
  }

  const token = authHeader.split("Bearer ")[1].trim();
  try {
    const verified = await verifyAccessToken(token);
    (req as any).user = verified;
    next();
  } catch (err: any) {
    const unavailable = identityFailure(res, err);
    if (unavailable) return unavailable;
    return res.status(401).json({ code: "UNAUTHORIZED", error: "Sesi tidak valid atau sudah berakhir." });
  }
}

// Middleware: Enforce acting admin profile from the Supabase RBAC profile.
async function requireTenantAdmin(req: express.Request, res: express.Response, next: express.NextFunction) {
  const uid = (req as any).user?.uid;
  if (!uid) {
    return res.status(401).json({ code: "UNAUTHORIZED", error: "Autentikasi diperlukan." });
  }

  try {
    const actor = await getUserProfile(uid);
    if (!actor) {
      return res.status(403).json({
        code: "ADMIN_PROFILE_NOT_FOUND",
        error: "Profil akun pengguna tidak ditemukan dalam basis data tenant."
      });
    }

    const status = String(actor.status || "").toLowerCase();
    if (status !== "active") {
      return res.status(403).json({
        code: "ACCOUNT_INACTIVE",
        error: "Akun pengguna dalam status tidak aktif atau dinonaktifkan."
      });
    }

    const role = actor.role;
    if (role !== "SuperAdmin" && role !== "Admin") {
      return res.status(403).json({
        code: "FORBIDDEN_ROLE",
        error: "Akses ditolak: modul manajemen pengguna hanya dapat diakses oleh peran Admin atau SuperAdmin."
      });
    }

    if (!resolveUserModulePermissions(role, actor.modulePermissions).users) {
      return res.status(403).json({
        code: "MODULE_ACCESS_DENIED",
        error: "Akses modul manajemen pengguna tidak diberikan kepada akun ini."
      });
    }

    const tenantId = typeof actor.tenantId === "string" ? actor.tenantId.trim() : "";
    if (!tenantId) {
      return res.status(403).json({
        code: "MISSING_TENANT",
        error: "Profil pengguna tidak memiliki asosiasi tenant yang valid."
      });
    }

    (req as any).actor = {
      ...actor,
      uid,
      role,
      tenantId,
      tenantName: actor.tenantName || tenantId,
    };
    next();
  } catch (err: any) {
    const unavailable = identityFailure(res, err);
    if (unavailable) return unavailable;

    return res.status(500).json({
      code: "INTERNAL_ERROR",
      error: "Terjadi kesalahan internal saat memverifikasi status admin."
    });
  }
}

function requireUserManagementPermission(permissionId: RolePermissionId) {
  return (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const actor = (req as any).actor;
    if (!actor || !hasUserManagementPermission(actor, permissionId)) {
      return res.status(403).json({ code: "USER_PERMISSION_DENIED", error: "Akses manajemen pengguna tidak diberikan kepada akun ini." });
    }
    return next();
  };
}

const publicPpdbRateBuckets = new Map<string, { startedAt: number; count: number }>();
function consumePublicPpdbRateLimit(ip: string): boolean {
  const now = Date.now();
  const windowMs = 15 * 60 * 1000;
  const limit = 5;
  const bucket = publicPpdbRateBuckets.get(ip);
  if (!bucket || now - bucket.startedAt >= windowMs) {
    if (!bucket && publicPpdbRateBuckets.size >= 5000) {
      for (const [key, existingBucket] of publicPpdbRateBuckets) {
        if (now - existingBucket.startedAt >= windowMs) publicPpdbRateBuckets.delete(key);
      }
      if (publicPpdbRateBuckets.size >= 5000) {
        const oldestKey = publicPpdbRateBuckets.keys().next().value;
        if (oldestKey) publicPpdbRateBuckets.delete(oldestKey);
      }
    }
    publicPpdbRateBuckets.set(ip, { startedAt: now, count: 1 });
    return true;
  }
  if (bucket.count >= limit) return false;
  bucket.count += 1;
  return true;
}

type FinanceProofError = Error & { status: number };
function financeProofError(status: number, message: string): FinanceProofError {
  return Object.assign(new Error(message), { status });
}

async function loadFinanceProofActor(uid: string) {
  let profile;
  try {
    profile = await getUserProfile(uid);
  } catch (err) {
    if (err instanceof IdentityUnavailableError) throw financeProofError(503, err.message);
    throw err;
  }
  if (!profile) throw financeProofError(403, "Profil pengguna tidak ditemukan.");
  const tenantId = typeof profile.tenantId === "string" ? profile.tenantId.trim() : "";
  const role = typeof profile.role === "string" ? profile.role : "";
  if (String(profile.status || "").toLowerCase() !== "active" || !tenantId) {
    throw financeProofError(403, "Akun aktif dan tenant valid diperlukan.");
  }
  if (!["SuperAdmin", "Admin", "Walisantri"].includes(role)) {
    throw financeProofError(403, "Role ini tidak dapat mengelola bukti pembayaran.");
  }
  const modulePermissions = resolveUserModulePermissions(role, profile.modulePermissions);
  if (modulePermissions.finance !== true) {
    throw financeProofError(403, "Akses modul keuangan tidak diberikan kepada akun ini.");
  }
  return {
    uid,
    role,
    tenantId,
    modulePermissions: profile.modulePermissions,
  };
}

function safePaymentProofName(input: unknown): string {
  const rawName = typeof input === "string" ? input : "bukti-pembayaran";
  const baseName = path.basename(rawName.replaceAll(String.fromCharCode(92), "/"));
  return baseName.replace(/[^A-Za-z0-9._-]/g, "_").slice(0, 120) || "bukti-pembayaran";
}

async function guardianCanAccessFinanceBill(tenantId: string, userId: string, billing: Record<string, any>): Promise<boolean> {
  if (billing.student_id) return guardianCanAccessStudent(tenantId, userId, String(billing.student_id));
  if (billing.candidate_id) return guardianCanAccessCandidate(tenantId, userId, String(billing.candidate_id));
  return false;
}

function financeProofSubjectSegments(billing: Record<string, any>): string[] {
  const subjects: string[] = [];
  if (billing.student_id) subjects.push(String(billing.student_id));
  if (billing.candidate_id) subjects.push("candidate-" + String(billing.candidate_id));
  if (!subjects.length) subjects.push("unlinked");
  return subjects;
}

function detectPaymentProofMime(bytes: Buffer): string | null {
  if (bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return "image/png";
  if (bytes.subarray(0, 3).equals(Buffer.from([255, 216, 255]))) return "image/jpeg";
  if (bytes.subarray(0, 5).toString("ascii") === "%PDF-") return "application/pdf";
  return null;
}

async function startServer() {
  const app = express();
  const readConcurrencyLimit = resolveReadConcurrencyLimit(process.env.ERP4_READ_CONCURRENCY_LIMIT);
  const limitExpensiveRead = createReadConcurrencyLimiter(readConcurrencyLimit);
  const limitAllReads = createApiReadConcurrencyLimiter(Math.min(256, readConcurrencyLimit * 2));
  const limitAllWrites = createApiWriteConcurrencyLimiter(resolveWriteConcurrencyLimit(process.env.ERP4_WRITE_CONCURRENCY_LIMIT));
  const configuredPort = Number.parseInt(process.env.PORT || "3000", 10);
  const PORT = Number.isInteger(configuredPort) && configuredPort > 0 && configuredPort <= 65535
    ? configuredPort
    : 3000;
  const HOST = process.env.HOST?.trim() || "0.0.0.0";

  // Never trust client-supplied forwarding headers by default. Cloud Run is detected
  // through its platform environment; self-managed operators can set the exact trusted hop count.
  app.set("trust proxy", resolveTrustedProxyHops(process.env));
  app.use((_req, res, next) => {
    res.setHeader("Referrer-Policy", "no-referrer");
    next();
  });
  app.use((_req, res, next) => {
    const sendJson = res.json.bind(res);
    res.json = ((payload?: unknown) => {
      if (res.statusCode === 503 && payload && typeof payload === "object" &&
        "code" in payload && payload.code === "FEATURE_UNAVAILABLE") {
        logRuntimeFeatureUnavailable(_req.method, _req.route?.path);
      }
      retu…106826 tokens truncated…& (!hasUserManagementPermission(actor, "users.field.account-identity")
          || !hasUserManagementPermission(actor, "users.field.account-email"))) {
        return res.status(403).json({ code: "USER_SEARCH_PERMISSION_DENIED", error: "Pencarian memerlukan izin nama dan email akun." });
      }
      if (req.query.context !== "cooperative" && roleFilter && !hasUserManagementPermission(actor, "users.field.account-role")) {
        return res.status(403).json({ code: "USER_ROLE_FILTER_DENIED", error: "Filter role pengguna tidak diberikan kepada akun ini." });
      }
      if (req.query.context !== "cooperative" && statusFilter && !hasUserManagementPermission(actor, "users.field.account-status")) {
        return res.status(403).json({ code: "USER_STATUS_FILTER_DENIED", error: "Filter status akun tidak diberikan kepada akun ini." });
      }
      const parseInteger = (value: unknown, fallback: number) => {
        if (value === undefined) return fallback;
        if (typeof value !== "string" || !/^(0|[1-9]\d*)$/.test(value)) return null;
        const parsed = Number(value);
        return Number.isSafeInteger(parsed) ? parsed : null;
      };
      const limit = parseInteger(req.query.limit, 50);
      const offset = parseInteger(req.query.offset, 0);
      if (q.length > 100) {
        return res.status(400).json({ code: "INVALID_QUERY", error: "Pencarian pengguna maksimal 100 karakter." });
      }
      if (q.length > 0 && q.length < 3) {
        return res.status(400).json({ code: "QUERY_TOO_SHORT", error: "Pencarian pengguna harus minimal 3 karakter." });
      }
      if (limit === null || limit < 1 || limit > 100 || offset === null || offset > 100000) {
        return res.status(400).json({ code: "INVALID_PAGINATION", error: "Ukuran atau posisi halaman pengguna tidak valid." });
      }
       if (roleFilter && !["SuperAdmin", "Admin", "Ustadz", "Pegawai", "Santri", "Walisantri"].includes(roleFilter)) {
        return res.status(400).json({ code: "INVALID_ROLE_FILTER", error: "Filter peran pengguna tidak valid." });
      }
      if (statusFilter && !["active", "disabled", "inactive"].includes(statusFilter)) {
        return res.status(400).json({ code: "INVALID_STATUS_FILTER", error: "Filter status pengguna tidak valid." });
      }

      const result = await listTenantProfilesPage(actor.tenantId, {
        query: q,
        role: roleFilter,
        status: statusFilter,
        limit,
        offset,
      });
      if (req.query.context === "cooperative") {
        const cooperativeUsers = result.profiles
          .filter((profile) => ["Admin", "SuperAdmin", "Ustadz"].includes(profile.role)
            && resolveUserModulePermissions(profile.role, profile.modulePermissions).cooperative)
          .map((profile) => ({
            uid: profile.uid,
            id: profile.uid,
            name: profile.name || "",
            email: profile.email || "",
            role: profile.role || "Santri",
            status: profile.status || "active",
            hasCooperativeAccess: true,
          }));
        return res.json({ users: cooperativeUsers, total: cooperativeUsers.length, limit, offset });
      }
      const users = result.profiles.map((data) => projectUserManagementProfile({
        uid: data.uid,
        id: data.uid,
        name: data.name || "",
        email: data.email || "",
        username: data.username || "",
        role: data.role || "Santri",
        status: data.status || "active",
        tenantId: data.tenantId,
        tenantName: data.tenantName,
        organizationUnitId: data.organizationUnitId || null,
        mustChangePassword: Boolean(data.mustChangePassword),
        modulePermissions: resolveUserModulePermissions(data.role, data.modulePermissions),
        createdAt: data.createdAt || null,
        updatedAt: data.updatedAt || null,
        linkedSantriId: data.linkedSantriId || null,
        linkedSantriName: data.linkedSantriName || null,
        linkedSantriNis: data.linkedSantriNis || null,
      }, actor));
      return res.json({ users, total: result.total, limit, offset });
    } catch (err: any) {
      const unavailable = identityFailure(res, err);
      if (unavailable) return unavailable;
      return res.status(500).json({ code: "INTERNAL_ERROR", error: "Gagal memuat daftar pengguna tenant." });
    }
  });

  // 2. Create User (Staff / Student / Guardian)
  app.post("/api/users", requireAuth, requireTenantAdmin, requireUserManagementPermission("users.action.create-account"), async (req, res) => {
    const actor = (req as any).actor;

    const {
      email,
      name,
      role,
      tempPassword,
      modulePermissions,
      rolePermissionOverrides,
      username,
      organizationUnitId,
      linkedSantriId,
      linkedSantriName,
      linkedSantriNis,
      linkedSantriClass,
      linkedSantriRoom,
    } = req.body || {};

    // Validate email
    const normalizedEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
    if (!normalizedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      return res.status(400).json({ code: "INVALID_EMAIL", error: "Alamat email tidak valid." });
    }

    // Validate role early so Wali accounts cannot enter the legacy password path.
    const allowedRoles = ["SuperAdmin", "Admin", "Ustadz", "Pegawai", "Santri", "Walisantri"];
    if (!allowedRoles.includes(role)) {
      return res.status(400).json({ code: "INVALID_ROLE", error: "Role yang dipilih tidak valid." });
    }
    if (role !== "Ustadz" && !hasUserManagementPermission(actor, "users.action.manage-access")) {
      return res.status(403).json({ code: "USER_ROLE_ASSIGNMENT_DENIED", error: "Penetapan role selain Ustadz memerlukan izin pengelolaan akses." });
    }
    if (role === "Santri" && (!hasUserManagementPermission(actor, "users.field.linked-student-identity")
      || !hasUserManagementPermission(actor, "users.field.linked-student-identifiers"))) {
      return res.status(403).json({ code: "USER_STUDENT_LINK_DENIED", error: "Penautan akun Santri memerlukan akses identitas santri." });
    }
    if ((modulePermissions != null || rolePermissionOverrides != null)
      && !hasUserManagementPermission(actor, "users.action.manage-access")) {
      return res.status(403).json({ code: "USER_ACCESS_ASSIGNMENT_DENIED", error: "Pengaturan akses modul dan fitur tidak diberikan kepada akun ini." });
    }
    if (role === "Ustadz" && (typeof organizationUnitId !== "string" || !organizationUnitId.trim())) {
      return res.status(400).json({ code: "UNIT_REQUIRED", error: "Pilih unit organisasi aktif untuk akun Ustadz." });
    }
    if ((role === "Ustadz" || (role === "Pegawai" && organizationUnitId != null)) && !hasUserManagementPermission(actor, "users.field.organization-unit")) {
      return res.status(403).json({ code: "USER_UNIT_ASSIGNMENT_DENIED", error: "Penugasan unit organisasi tidak diberikan kepada akun ini." });
    }
    if (!["Ustadz", "Pegawai"].includes(role) && organizationUnitId != null) {
      return res.status(400).json({ code: "UNIT_ROLE_MISMATCH", error: "Penugasan unit organisasi hanya dapat diberikan kepada akun Ustadz atau Pegawai." });
    }
    if (role === "Walisantri") {
      return res.status(400).json({ code: "WALI_INVITATION_REQUIRED", error: "Akun Wali harus dibuat melalui undangan yang terhubung ke data Wali tenant." });
    }
    // Validate name
    const normalizedName = typeof name === "string" ? name.trim() : "";
    if (!normalizedName || normalizedName.length < 2) {
      return res.status(400).json({ code: "INVALID_NAME", error: "Nama pengguna minimal 2 karakter." });
    }

    // Validate the temporary password (minimum 12 characters; never log it).
    if (typeof tempPassword !== "string" || tempPassword.length < 12) {
      return res.status(400).json({
        code: "INVALID_PASSWORD",
        error: "Kata sandi sementara harus memiliki panjang minimal 12 karakter."
      });
    }

    // Validate role hierarchy: only SuperAdmin can create Admin accounts.
    if (modulePermissions != null && !isValidModulePermissions(modulePermissions)) {
      return res.status(400).json({ code: "INVALID_MODULE_PERMISSIONS", error: "Format izin modul tidak valid." });
    }
    if (rolePermissionOverrides != null && !isValidRolePermissionOverrides(rolePermissionOverrides, role as UserRole)) {
      return res.status(400).json({ code: "INVALID_ROLE_PERMISSION_OVERRIDES", error: "Pilihan akses rinci tidak sesuai dengan peran yang dipilih." });
    }

    if (actor.role === "Admin") {
      if (role === "SuperAdmin" || role === "Admin") {
        return res.status(403).json({
          code: "FORBIDDEN_ROLE_ASSIGNMENT",
          error: "Admin tidak berwenang memberikan role SuperAdmin atau Admin. Hanya SuperAdmin yang berwenang mengangkat Admin."
        });
      }
    }

    // Module Permissions calculation:
    // SuperAdmin gets all access and its permissions cannot be reduced.
    // Tenant Admin gets all tenant-scoped modules by default, settings is locked out.
    // Ensure actor cannot grant platform-only module 'settings' (Admin boundary).
    const finalPermissions = resolveUserModulePermissions(role, modulePermissions || undefined, rolePermissionOverrides || undefined);
    // Safety: actor cannot grant platform-only modules (Admin can never grant settings).
    if (actor.role === "Admin") {
      finalPermissions["settings"] = false;
    }
    const unauthorizedGrants = findUnauthorizedModuleGrants(
      actor.role,
      actor.modulePermissions,
      role as UserRole,
      finalPermissions,
    );
    const unauthorizedRolePermissionGrants = findUnauthorizedRolePermissionGrants(
      actor.role as UserRole,
      actor.modulePermissions,
      role as UserRole,
      finalPermissions,
    );
    // Check explicit requests before role defaults clamp them. Silently
    // dropping a requested grant can hide a misconfigured account form and
    // makes unauthorized attempts look like unrelated Auth failures.
    const explicitlyUnauthorizedGrants = modulePermissions == null
      ? []
      : findUnauthorizedModuleGrants(
        actor.role,
        actor.modulePermissions,
        role as UserRole,
        modulePermissions,
      );
    if (unauthorizedGrants.length || explicitlyUnauthorizedGrants.length || unauthorizedRolePermissionGrants.length) {
      return res.status(403).json({
        code: unauthorizedRolePermissionGrants.length ? "FORBIDDEN_ROLE_PERMISSION" : "FORBIDDEN_MODULE_PERMISSION",
        error: unauthorizedRolePermissionGrants.length
          ? "Izin bagian, tindakan, atau data yang diminta melampaui kewenangan akun Anda."
          : "Izin modul yang diminta melampaui batas role atau kewenangan akun Anda.",
      });
    }

    try {
      const userProfile = await createAuthUserWithProfile({
        email: normalizedEmail,
        password: tempPassword,
        name: normalizedName,
        username: typeof username === "string" && username.trim() ? username.trim() : normalizedEmail.split("@")[0],
        role,
        tenantId: actor.tenantId,
        tenantName: actor.tenantName || actor.tenantId,
        modulePermissions: finalPermissions,
        createdByUid: actor.uid,
        organizationUnitId: typeof organizationUnitId === "string" ? organizationUnitId.trim() : null,
        linkedSantriId,
        linkedSantriName,
        linkedSantriNis,
        linkedSantriClass,
        linkedSantriRoom,
      });

      return res.status(201).json({
        success: true,
        user: userProfile,
      });
    } catch (err: any) {
      const unavailable = identityFailure(res, err);
      if (unavailable) return unavailable;
      return res.status(400).json({ code: "CREATION_FAILED", error: "Gagal membuat akun pengguna." });
    }
  });

  // 3. Update User (Role, Status, Module Permissions, Name)
  app.patch("/api/users/:uid", requireAuth, requireTenantAdmin, async (req, res) => {
    const actor = (req as any).actor;
    const targetUid = req.params.uid;

    try {
      const targetData = await getUserProfile(targetUid);
      if (!targetData) {
        return res.status(404).json({ code: "NOT_FOUND", error: "Pengguna tidak ditemukan." });
      }

      // Tenant match constraint
      if (targetData.tenantId !== actor.tenantId) {
        return res.status(403).json({ code: "FORBIDDEN", error: "Akses ditolak: pengguna berada di luar tenant Anda." });
      }

      const { name, role, status, modulePermissions, rolePermissionOverrides, organizationUnitId } = req.body || {};
      const hasOrganizationUnit = Object.prototype.hasOwnProperty.call(req.body || {}, "organizationUnitId");
      const hasRole = Object.prototype.hasOwnProperty.call(req.body || {}, "role");
      const hasStatus = Object.prototype.hasOwnProperty.call(req.body || {}, "status");
      const hasModulePermissions = Object.prototype.hasOwnProperty.call(req.body || {}, "modulePermissions");
      const hasRolePermissionOverrides = Object.prototype.hasOwnProperty.call(req.body || {}, "rolePermissionOverrides");
      if ((typeof name === "string" || hasOrganizationUnit)
        && !hasUserManagementPermission(actor, "users.action.update-profile")) {
        return res.status(403).json({ code: "USER_PROFILE_UPDATE_DENIED", error: "Perubahan profil pengguna tidak diberikan kepada akun ini." });
      }
      if (hasStatus && !hasUserManagementPermission(actor, "users.action.change-status")) {
        return res.status(403).json({ code: "USER_STATUS_CHANGE_DENIED", error: "Perubahan status akun tidak diberikan kepada akun ini." });
      }
      if ((hasRole || hasModulePermissions || hasRolePermissionOverrides)
        && !hasUserManagementPermission(actor, "users.action.manage-access")) {
        return res.status(403).json({ code: "USER_ACCESS_CHANGE_DENIED", error: "Perubahan role dan hak akses tidak diberikan kepada akun ini." });
      }
      if (hasOrganizationUnit && !hasUserManagementPermission(actor, "users.field.organization-unit")) {
        return res.status(403).json({ code: "USER_UNIT_ASSIGNMENT_DENIED", error: "Perubahan unit organisasi tidak diberikan kepada akun ini." });
      }
      if (!name && !hasOrganizationUnit && !hasStatus && !hasRole && !hasModulePermissions && !hasRolePermissionOverrides) {
        return res.status(400).json({ code: "NO_USER_UPDATE", error: "Pilih perubahan profil, akses, status, atau unit." });
      }
      if (modulePermissions != null && !isValidModulePermissions(modulePermissions)) {
        return res.status(400).json({ code: "INVALID_MODULE_PERMISSIONS", error: "Format izin modul tidak valid." });
      }

      // Prevent actor from disabling or demoting their own account
      if (targetUid === actor.uid) {
        if (status && String(status).toLowerCase() !== "active") {
          return res.status(400).json({ code: "SELF_DISABLE_FORBIDDEN", error: "Anda tidak dapat menonaktifkan akun Anda sendiri." });
        }
        if (role && role !== actor.role) {
          return res.status(400).json({ code: "SELF_DEMOTE_FORBIDDEN", error: "Anda tidak dapat mengubah role akun Anda sendiri." });
        }
      }

      // Hierarchy constraint: Admin cannot modify SuperAdmin or other Admin accounts
      if (actor.role === "Admin") {
        if (targetData.role === "SuperAdmin" || (targetData.role === "Admin" && targetUid !== actor.uid)) {
          return res.status(403).json({
            code: "FORBIDDEN",
            error: "Admin tidak berwenang mengedit akun SuperAdmin atau Admin lainnya."
          });
        }
        if (role && (role === "SuperAdmin" || role === "Admin")) {
          return res.status(403).json({
            code: "FORBIDDEN",
            error: "Hanya SuperAdmin yang dapat mengangkat role Admin atau SuperAdmin."
          });
        }
      }

      const updates: Record<string, any> = {
        updatedAt: new Date().toISOString(),
        updatedByUid: actor.uid,
      };

      if (typeof name === "string" && name.trim()) {
        updates.name = name.trim();
      }

      let newRole = targetData.role;
      if (role && ["SuperAdmin", "Admin", "Ustadz", "Pegawai", "Santri", "Walisantri"].includes(role)) {
        updates.role = role;
        newRole = role;
      }
      if (hasRolePermissionOverrides && !isValidRolePermissionOverrides(rolePermissionOverrides, newRole as UserRole)) {
        return res.status(400).json({ code: "INVALID_ROLE_PERMISSION_OVERRIDES", error: "Pilihan akses rinci tidak sesuai dengan peran yang dipilih." });
      }

      if (newRole === "Ustadz") {
        const nextOrganizationUnitId = hasOrganizationUnit ? organizationUnitId : targetData.organizationUnitId;
        if (typeof nextOrganizationUnitId !== "string" || !nextOrganizationUnitId.trim()) {
          return res.status(400).json({ code: "UNIT_REQUIRED", error: "Pilih unit organisasi aktif untuk akun Ustadz." });
        }
        updates.organizationUnitId = nextOrganizationUnitId.trim();
      } else if (newRole === "Pegawai") {
        if (hasOrganizationUnit) updates.organizationUnitId = organizationUnitId || null;
      } else if (hasOrganizationUnit && organizationUnitId != null && organizationUnitId !== "") {
        return res.status(400).json({ code: "UNIT_ROLE_MISMATCH", error: "Penugasan unit organisasi hanya dapat diberikan kepada akun Ustadz atau Pegawai." });
      } else if (hasOrganizationUnit || role) {
        updates.organizationUnitId = null;
      }

      if (status && ["active", "disabled", "inactive"].includes(String(status).toLowerCase())) {
        const normalizedStatus = String(status).toLowerCase();
        updates.status = normalizedStatus;
      }

      // Module permissions handling
      if (newRole === "SuperAdmin") {
        // SuperAdmin gets all access and its permissions cannot be reduced
        const fullPerms: Record<string, boolean> = {};
        ALL_SYSTEM_MODULES.forEach((m) => { fullPerms[m] = true; });
        updates.modulePermissions = fullPerms;
      } else if ((modulePermissions && typeof modulePermissions === "object") || hasRolePermissionOverrides || (role && newRole !== targetData.role)) {
        const merged: Record<string, boolean> = resolveUserModulePermissions(
          newRole,
          targetData.modulePermissions,
          hasRolePermissionOverrides ? rolePermissionOverrides : undefined,
        );
        ALL_SYSTEM_MODULES.forEach((m) => {
          if (PLATFORM_ONLY_MODULES.includes(m)) {
            merged[m] = false;
            return;
          }
          if (modulePermissions?.[m] !== undefined) {
            merged[m] = modulePermissions[m] === true;
          }
        });
        if (actor.role === "Admin") {
          merged["settings"] = false;
        }
        updates.modulePermissions = merged;
      }

      const nextPermissions = updates.modulePermissions || targetData.modulePermissions;
      const unauthorizedGrants = findUnauthorizedModuleGrants(
        actor.role,
        actor.modulePermissions,
        newRole as UserRole,
        nextPermissions,
        targetData.role as UserRole,
        targetData.modulePermissions,
      );
      if (unauthorizedGrants.length) {
        return res.status(403).json({
          code: "FORBIDDEN_MODULE_PERMISSION",
          error: "Izin modul yang diminta melampaui batas role atau kewenangan akun Anda.",
        });
      }
      const unauthorizedRolePermissionGrants = findUnauthorizedRolePermissionGrants(
        actor.role as UserRole,
        actor.modulePermissions,
        newRole as UserRole,
        nextPermissions,
        targetData.role as UserRole,
        targetData.modulePermissions,
      );
      if (unauthorizedRolePermissionGrants.length) {
        return res.status(403).json({
          code: "FORBIDDEN_ROLE_PERMISSION",
          error: "Perubahan akses rinci berada di luar kewenangan modul akun Anda.",
        });
      }

      const statusChanged = typeof updates.status === "string";
      const wasDisabled = String(targetData.status || "active").toLowerCase() !== "active";
      if (statusChanged) await setAuthDisabled(targetUid, updates.status !== "active");
      try {
        await updateUserProfile(targetUid, {
          name: updates.name,
          role: updates.role,
          status: updates.status,
          modulePermissions: updates.modulePermissions,
          organizationUnitId: updates.organizationUnitId,
          updatedByUid: actor.uid,
        });
      } catch (profileError) {
        if (statusChanged) {
          try { await setAuthDisabled(targetUid, wasDisabled); }
          catch { console.error("Could not compensate Supabase Auth ban after profile update failure."); }
        }
        throw profileError;
      }

      return res.json({
        success: true,
        user: { ...targetData, ...updates, uid: targetUid },
      });
    } catch (err: any) {
      const unavailable = identityFailure(res, err);
      if (unavailable) return unavailable;
      return res.status(500).json({ code: "UPDATE_FAILED", error: "Gagal memperbarui data pengguna." });
    }
  });

  // 4. Prepare a password recovery link for an account in the acting tenant.
  app.post("/api/users/:uid/reset-password", requireAuth, requireTenantAdmin, requireUserManagementPermission("users.action.reset-password"), async (req, res) => {
    const actor = (req as any).actor;
    const targetUid = req.params.uid;

    try {
      const targetData = await getUserProfile(targetUid);
      if (!targetData) {
        return res.status(404).json({ code: "NOT_FOUND", error: "Pengguna tidak ditemukan." });
      }

      if (targetData.tenantId !== actor.tenantId) {
        return res.status(403).json({ code: "FORBIDDEN", error: "Pengguna berada di luar tenant Anda." });
      }

      if (!targetData.email) {
        return res.status(400).json({ code: "NO_EMAIL", error: "Pengguna tidak memiliki alamat email terdaftar." });
      }

      const link = await createRecoveryLink(targetData.email, req.get("origin"));

      return res.json({
        success: true,
        message: `Tautan reset kata sandi berhasil disiapkan untuk ${targetData.email}.`,
        resetLink: link,
      });
    } catch (err: any) {
      const unavailable = identityFailure(res, err);
      if (unavailable) return unavailable;
      return res.status(500).json({ code: "RESET_FAILED", error: "Gagal membuat tautan reset password." });
    }
  });

  // 5. Change the authenticated user's temporary password and clear the flag together.
  app.post("/api/users/change-initial-password", requireAuth, async (req, res) => {
    const uid = (req as any).user?.uid;
    const password = req.body?.password;
    if (typeof password !== "string" || password.length < 12 || password.length > 128) {
      return res.status(400).json({
        code: "INVALID_PASSWORD",
        error: "Kata sandi baru harus terdiri dari 12–128 karakter.",
      });
    }

    try {
      const profile = await getUserProfile(uid);
      if (!profile) {
        return res.status(404).json({ code: "NOT_FOUND", error: "Profil pengguna tidak ditemukan." });
      }
      if (!profile.mustChangePassword) {
        return res.status(409).json({ code: "PASSWORD_CHANGE_NOT_REQUIRED", error: "Akun ini tidak sedang diwajibkan mengganti kata sandi." });
      }

      await changeInitialPassword(uid, password);

      return res.json({ success: true, message: "Kata sandi diperbarui dan kewajiban penggantian telah diselesaikan." });
    } catch (err: any) {
      const unavailable = identityFailure(res, err);
      if (unavailable) return unavailable;
      return res.status(500).json({ code: "PASSWORD_CHANGE_FAILED", error: "Gagal memperbarui kata sandi pengguna." });
    }
  });

  // --------------------------------------------------------------------------
  // WILAYAH & QURAN API PROXIES
  // --------------------------------------------------------------------------
  app.get("/api/wilayah/provinces", async (_req, res) => {
    try {
      const response = await fetch("https://www.emsifa.com/api-wilayah-indonesia/api/provinces.json");
      const data = await response.json();
      res.json(data);
    } catch (e: any) {
      res.status(500).json({ error: FEATURE_UNAVAILABLE_MESSAGE });
    }
  });

  app.get("/api/wilayah/regencies/:provinceId", async (req, res) => {
    try {
      const response = await fetch(`https://www.emsifa.com/api-wilayah-indonesia/api/regencies/${req.params.provinceId}.json`);
      const data = await response.json();
      res.json(data);
    } catch (e: any) {
      res.status(500).json({ error: FEATURE_UNAVAILABLE_MESSAGE });
    }
  });

  app.get("/api/wilayah/districts/:regencyId", async (req, res) => {
    try {
      const response = await fetch(`https://www.emsifa.com/api-wilayah-indonesia/api/districts/${req.params.regencyId}.json`);
      const data = await response.json();
      res.json(data);
    } catch (e: any) {
      res.status(500).json({ error: FEATURE_UNAVAILABLE_MESSAGE });
    }
  });

  app.get("/api/wilayah/villages/:districtId", async (req, res) => {
    try {
      const response = await fetch(`https://www.emsifa.com/api-wilayah-indonesia/api/villages/${req.params.districtId}.json`);
      const data = await response.json();
      res.json(data);
    } catch (e: any) {
      res.status(500).json({ error: FEATURE_UNAVAILABLE_MESSAGE });
    }
  });

  app.get("/api/quran/surat", async (_req, res) => {
    try {
      const response = await fetch("https://equran.id/api/v2/surat");
      const data = await response.json();
      res.json(data);
    } catch (e: any) {
      res.status(500).json({ error: FEATURE_UNAVAILABLE_MESSAGE });
    }
  });

  app.get("/api/quran/surat/:nomor", async (req, res) => {
    try {
      const response = await fetch(`https://equran.id/api/v2/surat/${req.params.nomor}`);
      const data = await response.json();
      res.json(data);
    } catch (e: any) {
      res.status(500).json({ error: FEATURE_UNAVAILABLE_MESSAGE });
    }
  });

  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    mountStaticApplication(app, distPath);
  }

  app.listen(PORT, HOST, () => {
    console.log(`Server listening on ${HOST}:${PORT}`);
    if (midtransConfigs().length && process.env.SUPABASE_URL && process.env.SUPABASE_SECRET_KEY) {
      let checkingGateway = false;
      const checkGateway = async () => {
        if (checkingGateway) return;
        checkingGateway = true;
        const deadline = Date.now() + 50_000;
        try {
          for (let batch = 0; batch < 10 && Date.now() < deadline; batch++) {
            const result = await reconcileDueGatewayPayments();
            if (result.claimed < 4) break;
          }
        } catch { console.warn("Pemeriksaan gateway pembayaran belum dapat dijalankan."); }
        finally { checkingGateway = false; }
      };
      void checkGateway();
      setInterval(() => void checkGateway(), 60_000).unref();
    }
    if (accountingRuntimeEnabled && financeRuntimeEnabled && financeBudgetRuntimeEnabled
      && process.env.SUPABASE_URL && process.env.SUPABASE_SECRET_KEY) {
      let processing = false;
      const prepareSettlements = async () => {
        if (processing) return;
        processing = true;
        try { await processAccountingSppSettlements(); }
        catch { console.warn("Antrean rancangan pelunasan SPP belum dapat diproses."); }
        finally { processing = false; }
      };
      void prepareSettlements();
      setInterval(() => void prepareSettlements(), 60_000).unref();
    }
    if (financeRuntimeEnabled && billEmailConfig() && process.env.SUPABASE_URL && process.env.SUPABASE_SECRET_KEY) {
      let sending = false;
      const dispatch = async () => {
        if (sending) return;
        sending = true;
        try { await dispatchBillEmails(); }
        catch { console.warn("Antrean email tagihan belum dapat diproses."); }
        finally { sending = false; }
      };
      void dispatch();
      setInterval(() => void dispatch(), 60_000).unref();
    }
    if (communicationRuntimeEnabled && process.env.SUPABASE_URL && process.env.SUPABASE_SECRET_KEY) {
      let dispatching = false;
      const dispatch = async () => {
        if (dispatching) return;
        dispatching = true;
        try { await publishDueCommunicationAnnouncements(); }
        catch { console.warn("Jadwal pengumuman belum dapat diproses."); }
        finally { dispatching = false; }
      };
      void dispatch();
      setInterval(() => void dispatch(), 60_000).unref();
      if (communicationEmailConfig()) {
        let sending = false;
        const send = async () => {
          if (sending) return;
          sending = true;
          try { await dispatchCommunicationEmails(); }
          catch { console.warn("Antrean email pengumuman belum dapat diproses."); }
          finally { sending = false; }
        };
        void send();
        setInterval(() => void send(), 60_000).unref();
      }
    }
  });
}

startServer();


