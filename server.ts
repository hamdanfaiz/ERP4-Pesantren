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
import { createGatewayPayment, gatewayAvailability, listGatewayPayments, receiveMidtransNotification, receiveXenditNotification, reconcileDueGatewayPayments, refreshGatewayPayment } from "./src/server/financePaymentGateway";
import { midtransConfigs, midtransNotificationConfig } from "./src/server/midtransVirtualAccount";
import { xenditConfigs, xenditConfig, xenditNotificationConfig } from "./src/server/xenditVirtualAccount";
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
  assignCommunicationTicket,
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
  issueSupabaseLibraryFine,
  listSupabaseLibraryFineManagement,
  listSupabaseLibrarySnapshot,
  returnSupabaseLibraryBook,
  saveSupabaseLibraryFinePolicy,
  SupabaseLibraryError,
  upsertSupabaseLibraryBook,
  waiveSupabaseLibraryFine,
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
  createSupabaseHealthcareDentalAssessment,
  createSupabaseHealthcareGrowthAssessment,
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
import { getUserAccessMonthlyReviewState, recordUserAccessMonthlyReview, UserAccessReviewError } from "./src/server/supabaseUserAccessReview";
import {
  acceptSupabasePublicMarketplaceOrderRequest,
  adjustSupabaseMarketplaceStock,
  createSupabasePublicMarketplaceOrderRequest,
  createSupabaseMarketplaceOrder,
  declineSupabasePublicMarketplaceOrderRequest,
  getSupabasePublicMarketplaceCatalog,
  getSupabaseMarketplaceSnapshot,
  manageSupabaseMarketplaceProduct,
  recordSupabasePublicMarketplaceVisit,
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
  auditSupabaseBoardingCounselingOutputRequest,
  appendSupabaseBoardingCounselingCorrection,
  createSupabaseBoardingCounselingConsentRequest,
  createSupabaseBoardingCounseling,
  createSupabaseBoardingCounselingMediationBap,
  listSupabaseBoardingCounselingAccessReviews,
  listSupabaseBoardingCounselingAccessEvents,
  listSupabaseBoardingCounselingCorrections,
  listSupabaseBoardingCounselingConsentRequests,
  listSupabaseBoardingCounselingSharedSummaries,
  listSupabaseBoardingCounselingGuardians,
  listSupabaseBoardingCounselorCandidates,
  listSupabaseBoardingCounseling,
  listSupabaseBoardingCounselingMediationBaps,
  listSupabaseBoardingCounselingAttachments,
  listSupabaseBoardingCounselingStudents,
  respondSupabaseBoardingCounselingConsentRequest,
  readSupabaseBoardingCounselingAttachment,
  recordSupabaseBoardingCounselingAccessReview,
  setSupabaseBoardingCaseCounselors,
  setSupabaseBoardingCounselingCaseOutputPolicy,
  setSupabaseBoardingCounselingSharedSummary,
  setSupabaseBoardingCounselingAttachmentsEnabled,
  uploadSupabaseBoardingCounselingAttachment,
} from "./src/server/supabaseBoardingCounseling";
import {
  assignSupabaseCounselingAssessment,
  createSupabaseCounselingAssessmentForm,
  getSupabaseCounselingAssessmentReport,
  listSupabaseCounselingAssessmentAssignments,
  listSupabaseCounselingAssessmentCounselors,
  listSupabaseCounselingAssessmentForms,
  listSupabaseCounselingAssessmentStudents,
  publishSupabaseCounselingAssessmentForm,
  submitSupabaseCounselingAssessment,
  SupabaseCounselingAssessmentError,
} from "./src/server/supabaseCounselingAssessments";
import {
  createSupabaseCounselingProgram,
  createSupabaseCounselingServiceSession,
  listSupabaseCounselingPrograms,
  listSupabaseCounselingServiceFacilitators,
  listSupabaseCounselingServiceStudents,
  recordSupabaseCounselingServiceAttendance,
  setSupabaseCounselingProgramStatus,
  SupabaseCounselingProgramError,
} from "./src/server/supabaseCounselingPrograms";
import {
  createSupabaseCounselingAppointmentRequest,
  decideSupabaseCounselingAppointmentRequest,
  listSupabaseCounselingAppointmentCounselors,
  listSupabaseCounselingAppointmentRequests,
  listSupabaseCounselingAppointmentStudents,
  SupabaseCounselingAppointmentError,
} from "./src/server/supabaseCounselingAppointments";
import {
  createSupabaseCounselingReferral,
  listSupabaseCounselingCaseStatuses,
  listSupabaseCounselingReferralCounselors,
  listSupabaseCounselingReferralStudents,
  listSupabaseCounselingReferrals,
  listSupabaseCounselingWorkload,
  setSupabaseCounselingCaseStatus,
  SupabaseCounselingCaseError,
  transitionSupabaseCounselingReferral,
} from "./src/server/supabaseCounselingCases";
import {
  getSupabaseCounselingEarlyWarningReport,
  getSupabaseCounselingStudentRecord,
  listSupabaseCounselingStudentDirectory,
  SupabaseCounselingStudentRecordError,
} from "./src/server/supabaseCounselingStudentRecord";
import {
  getSupabaseBoardingAttendance,
  setSupabaseBoardingAttendance,
} from "./src/server/supabaseBoardingAttendance";
import {
  createSupabaseBoardingGateDevice,
  importSupabaseBoardingGateEvents,
  listSupabaseBoardingGateDevices,
  listSupabaseBoardingGateEvents,
  setSupabaseBoardingGateDeviceStatus,
} from "./src/server/supabaseBoardingGateEvents";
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
const publicMarketplaceRateBuckets = new Map<string, { startedAt: number; count: number }>();
function consumePublicMarketplaceRateLimit(ip: string, action: "visit" | "request"): boolean {
  const now = Date.now();
  const windowMs = 15 * 60 * 1000;
  const limit = action === "visit" ? 60 : 5;
  const key = action + ":" + (ip || "unknown");
  const bucket = publicMarketplaceRateBuckets.get(key);
  if (!bucket || now - bucket.startedAt >= windowMs) {
    if (!bucket && publicMarketplaceRateBuckets.size >= 5000) {
      for (const [existingKey, existingBucket] of publicMarketplaceRateBuckets) {
        if (now - existingBucket.startedAt >= windowMs) publicMarketplaceRateBuckets.delete(existingKey);
      }
      if (publicMarketplaceRateBuckets.size >= 5000) {
        const oldestKey = publicMarketplaceRateBuckets.keys().next().value;
        if (oldestKey) publicMarketplaceRateBuckets.delete(oldestKey);
      }
    }
    publicMarketplaceRateBuckets.set(key, { startedAt: now, count: 1 });
    return true;
  }
  if (bucket.count >= limit) return false;
  bucket.count += 1;
  return true;
}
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
  let dashboardLayoutDiagnosticSequence = 0;
  app.use((req, res, next) => {
    if (process.env.ERP4_DASHBOARD_UAT_DIAGNOSTICS === "true" && req.path === "/api/dashboard/layout") {
      const trace = ++dashboardLayoutDiagnosticSequence;
      (req as any).dashboardLayoutDiagnosticTrace = trace;
      console.error("ERP4 dashboard layout request begin", trace);
      res.once("finish", () => console.error("ERP4 dashboard layout request finished", JSON.stringify({ trace, status: res.statusCode })));
    }
    next();
  });
  app.use((_req, res, next) => {
    const sendJson = res.json.bind(res);
    res.json = ((payload?: unknown) => {
      if (res.statusCode === 503 && payload && typeof payload === "object" &&
        "code" in payload && payload.code === "FEATURE_UNAVAILABLE") {
        logRuntimeFeatureUnavailable(_req.method, _req.route?.path);
      }
      return sendJson(
        res.statusCode >= 400 ? sanitizePublicErrorPayload(payload, res.statusCode) : payload,
      );
    }) as typeof res.json;
    next();
  });
  app.use(limitAllReads);
  app.use(limitAllWrites);
  // Verify the exact bytes before the JSON parser consumes them.
  const requireResendBillSignature: express.RequestHandler = (req, res, next) => {
    const secret = process.env.BILL_EMAIL_RESEND_WEBHOOK_SECRET;
    if (!secret || !billEmailConfig() || !Buffer.isBuffer(req.body)) { res.sendStatus(404); return; }
    if (!verifyBillEmailWebhook(req.body, req.headers, secret)) { res.sendStatus(401); return; }
    next();
  };
  app.post("/api/webhooks/resend/bill-email", express.raw({ type: "application/json", limit: "128kb" }), requireResendBillSignature, async (req, res) => {
    const secret = process.env.BILL_EMAIL_RESEND_WEBHOOK_SECRET;
    const config = billEmailConfig();
    if (!secret || !config || !Buffer.isBuffer(req.body)) { res.sendStatus(404); return; }
    try {
      const status = await processBillEmailWebhook(req.body, req.headers, secret, config.tenants);
      res.sendStatus(status);
    } catch { res.sendStatus(503); }
  });
  app.use(express.json({ limit: "5mb" }));

  app.get("/runtime-config.json", (_req, res) => {
    const config = Object.fromEntries(
      PUBLIC_CLIENT_RUNTIME_CONFIG_KEYS.map((key) => [key, String(process.env[key] || "")]),
    );
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
    res.setHeader("Pragma", "no-cache");
    res.setHeader("Expires", "0");
    res.setHeader("X-Content-Type-Options", "nosniff");
    return res.json(config);
  });

  let lastReadinessCheckedAt = 0;
  let lastReadinessResult = false;
  let readinessFailureLogged = false;
  let readinessInFlight: Promise<boolean> | null = null;

  app.get("/health/live", (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    return res.status(200).json({ status: "live" });
  });

  app.get("/health/ready", async (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (Date.now() - lastReadinessCheckedAt >= 5000) {
      readinessInFlight ??= checkIdentityStoreReady()
        .then(() => {
          readinessFailureLogged = false;
          return true;
        })
        .catch((error: unknown) => {
          if (!readinessFailureLogged) {
            console.error("Supabase identity readiness check failed", {
              errorType: error instanceof Error ? error.name : "unknown",
              supabaseUrlConfigured: Boolean(process.env.SUPABASE_URL),
              serverSecretConfigured: Boolean(process.env.SUPABASE_SECRET_KEY),
            });
            readinessFailureLogged = true;
          }
          return false;
        });
      lastReadinessResult = await readinessInFlight;
      lastReadinessCheckedAt = Date.now();
      readinessInFlight = null;
    }
    if (!lastReadinessResult) return res.status(503).json({ status: "unavailable" });
    return res.status(200).json({ status: "ready" });
  });

  app.get("/api/auth/profile", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("Vary", "Authorization");
    const uid = String((req as any).user?.uid || "").trim();
    if (!uid) return res.status(401).json({ code: "UNAUTHORIZED", error: "Autentikasi diperlukan." });

    try {
      // The caller identity comes only from the verified bearer token; no user ID is accepted from the request.
      const profile = await getUserProfile(uid);
      if (!profile) {
        return res.status(404).json({ code: "PROFILE_NOT_FOUND", error: "Profil akun belum diprovisikan. Hubungi administrator pesantren." });
      }

      return res.status(200).json({
        profile: {
          uid: profile.uid,
          email: profile.email,
          name: profile.name,
          username: profile.username,
          role: profile.role,
          status: profile.status,
          tenantId: profile.tenantId,
          tenantName: profile.tenantName,
          tenantTimeZone: profile.tenantTimeZone,
          tenantType: profile.tenantType,
          unitId: profile.unitId,
          organizationUnitId: profile.organizationUnitId,
          mustChangePassword: profile.mustChangePassword,
          modulePermissions: profile.modulePermissions,
          linkedSantriId: profile.linkedSantriId,
          linkedSantriName: profile.linkedSantriName,
          linkedSantriNis: profile.linkedSantriNis,
          linkedSantriClass: profile.linkedSantriClass,
          linkedSantriRoom: profile.linkedSantriRoom,
        },
      });
    } catch (error) {
      const unavailable = identityFailure(res, error);
      if (unavailable) return unavailable;
      console.error("Supabase auth profile endpoint failed", error instanceof Error ? error.name : "unknown error");
      return res.status(503).json({ code: "PROFILE_UNAVAILABLE", error: "Profil akun belum dapat diverifikasi. Silakan coba kembali." });
    }
  });

  const loadCommunicationActor = async (uid: string) => {
    const profile = await getUserProfile(uid);
    if (!profile) throw new CommunicationStoreError(403, "Profil akun tidak ditemukan.");
    const tenantId = String(profile.tenantId || "").trim();
    if (String(profile.status || "").toLowerCase() !== "active" || !tenantId) {
      throw new CommunicationStoreError(403, "Akun aktif dengan tenant valid diperlukan.");
    }
    if (!resolveUserModulePermissions(profile.role, profile.modulePermissions).communication) {
      throw new CommunicationStoreError(403, "Akses modul Komunikasi tidak diberikan kepada akun ini.");
    }
    return profile;
  };
  const communicationRouteError = (res: express.Response, error: unknown) => {
    if (error instanceof IdentityUnavailableError) {
      return res.status(503).json({ error: FEATURE_UNAVAILABLE_MESSAGE });
    }
    if (error instanceof CommunicationStoreError) {
      return res.status(error.status).json({ error: error.message });
    }
    console.error("Supabase communication endpoint failed:", error instanceof Error ? error.message : "unknown error");
    return res.status(503).json({ error: FEATURE_UNAVAILABLE_MESSAGE });
  };
  const communicationRuntimeEnabled = String(process.env.SUPABASE_COMMUNICATION_RUNTIME_ENABLED || "").trim().toLowerCase() === "true";
  const supabasePublicPpdbRuntimeEnabled = String(process.env.SUPABASE_PUBLIC_PPDB_RUNTIME_ENABLED || "").trim().toLowerCase() === "true";
  const publicPpdbEnabled = String(process.env.PUBLIC_PPDB_ENABLED || "").trim().toLowerCase() === "true";

  const loadTahfidzActor = async (uid: string) => {
    const profile = await getUserProfile(uid);
    const tenantId = String(profile?.tenantId || "").trim();
    if (!profile || String(profile.status || "").toLowerCase() !== "active" || !tenantId) {
      throw new SupabaseTahfidzError(403, "Profil aktif dengan tenant valid diperlukan.");
    }
    if (!["Admin", "SuperAdmin", "Ustadz", "Santri", "Walisantri"].includes(profile.role)) {
      throw new SupabaseTahfidzError(403, "Role ini tidak dapat mengakses data operasional Tahfidz.");
    }
    if (!resolveUserModulePermissions(profile.role, profile.modulePermissions).tahfidz) {
      throw new SupabaseTahfidzError(403, "Akses modul Tahfidz tidak diberikan kepada akun ini.");
    }
    return { ...profile, uid, tenantId };
  };
  const requireTahfidzRolePermission = (
    actor: { role: string; modulePermissions?: Record<string, boolean> | null },
    permissionId: string,
  ) => {
    if (!isRolePermissionAllowed(actor.role as UserRole, permissionId, actor.modulePermissions)) {
      throw new SupabaseTahfidzError(403, "Akun ini tidak memiliki izin untuk bagian atau tindakan Tahfidz tersebut.");
    }
  };
  const tahfidzRuntimeEnabled = String(process.env.SUPABASE_TAHFIDZ_RUNTIME_ENABLED || "").trim().toLowerCase() === "true";
  const tahfidzBulkTargetsEnabled = String(process.env.SUPABASE_TAHFIDZ_BULK_TARGETS_ENABLED || "").trim().toLowerCase() === "true";
  const tahfidzRouteError = (res: express.Response, error: unknown) => {
    if (error instanceof IdentityUnavailableError) return res.status(503).json({ error: FEATURE_UNAVAILABLE_MESSAGE });
    if (error instanceof SupabaseTahfidzError) return res.status(error.status).json({ error: error.message });
    console.error("Supabase Tahfidz endpoint failed:", error instanceof Error ? error.message : "unknown error");
    return res.status(503).json({ error: FEATURE_UNAVAILABLE_MESSAGE });
  };

  const loadMasterDataActor = async (uid: string, moduleId: "master-data" | "boarding") => {
    const profile = await getUserProfile(uid);
    const tenantId = String(profile?.tenantId || "").trim();
    if (!profile || String(profile.status || "").toLowerCase() !== "active" || !tenantId) {
      throw new SupabaseOnboardingError(403, "Profil aktif dengan tenant valid diperlukan.");
    }
    if (!resolveUserModulePermissions(profile.role, profile.modulePermissions)[moduleId]) {
      throw new SupabaseOnboardingError(403, "Akses modul tidak diberikan kepada akun ini.");
    }
    return { ...profile, uid, tenantId };
  };
  const requireMasterDataAdmin = (actor: { role: string }) => {
    if (!(["Admin", "SuperAdmin"] as string[]).includes(actor.role)) {
      throw new SupabaseOnboardingError(403, "Operasi ini hanya tersedia untuk Admin pesantren.");
    }
  };
  const requireActorRolePermission = (actor: { role: string; modulePermissions?: Record<string, boolean> | null }, permissionId: string) => {
    if (!isRolePermissionAllowed(actor.role as UserRole, permissionId, actor.modulePermissions)) {
      throw new SupabaseOnboardingError(403, "Akun ini tidak memiliki izin untuk bagian atau tindakan tersebut.");
    }
  };
  const requireAnyActorRolePermission = (actor: { role: string; modulePermissions?: Record<string, boolean> | null }, permissionIds: string[]) => {
    if (!permissionIds.some((permissionId) => isRolePermissionAllowed(actor.role as UserRole, permissionId, actor.modulePermissions))) {
      throw new SupabaseOnboardingError(403, "Akun ini tidak memiliki izin untuk bagian atau tindakan tersebut.");
    }
  };
  const requireMasterDataStructurePermission = (actor: { role: string; modulePermissions?: Record<string, boolean> | null }, categoryValue: unknown, actionPermission: string) => {
    requireMasterDataAdmin(actor);
    const tabPermission = getMasterDataStructureTabPermission(categoryValue);
    if (!tabPermission) throw new SupabaseOnboardingError(400, "Kategori struktur tidak dikenal.");
    requireActorRolePermission(actor, tabPermission);
    requireActorRolePermission(actor, actionPermission);
  };
  const requireMasterDataStudentTab = (actor: { role: string; modulePermissions?: Record<string, boolean> | null }) => {
    requireMasterDataAdmin(actor);
    requireActorRolePermission(actor, "master-data.tab.students");
  };
  const requireHrisPermission = (actor: { role: string; modulePermissions?: Record<string, boolean> | null }, permissionId: RolePermissionId) => {
    if (!isRolePermissionAllowed(actor.role as UserRole, permissionId, actor.modulePermissions)) {
      throw new SupabaseHrisError(403, "Akun ini tidak memiliki izin untuk bagian atau tindakan SDM tersebut.");
    }
  };
  const loadHrisActor = async (uid: string) => {
    const profile = await getUserProfile(uid);
    const tenantId = String(profile?.tenantId || "").trim();
    if (!profile || String(profile.status || "").toLowerCase() !== "active" || !tenantId) {
      throw new SupabaseHrisError(403, "Profil akun yang terhubung ke pesantren aktif diperlukan.");
    }
    if (!resolveUserModulePermissions(profile.role, profile.modulePermissions).hris) {
      throw new SupabaseHrisError(403, "Akun ini tidak memiliki akses ke layanan SDM.");
    }
    if (!["Admin", "SuperAdmin", "Pegawai"].includes(profile.role)) {
      throw new SupabaseHrisError(403, "Akun ini tidak memiliki akses ke layanan SDM.");
    }
    return { ...profile, uid, tenantId };
  };
  const loadDocumentActor = async (uid: string) => {
    const profile = await getUserProfile(uid);
    const tenantId = String(profile?.tenantId || "").trim();
    if (!profile || String(profile.status || "").toLowerCase() !== "active" || !tenantId) {
      throw new SupabaseDocumentError(403, "Profil aktif dengan tenant valid diperlukan.");
    }
    if (!resolveUserModulePermissions(profile.role, profile.modulePermissions).document) {
      throw new SupabaseDocumentError(403, "Akses Dokumen Digital tidak diberikan kepada akun ini.");
    }
    if (profile.role !== "Admin" && profile.role !== "SuperAdmin") {
      throw new SupabaseDocumentError(403, "Pengelolaan Dokumen Digital saat ini hanya tersedia untuk Admin tenant.");
    }
    return { ...profile, uid, tenantId };
  };
  const requireDocumentPermission = (
    actor: { role: string; modulePermissions?: Record<string, boolean> | null },
    permissionId: string,
  ) => {
    if (!isRolePermissionAllowed(actor.role as UserRole, permissionId, actor.modulePermissions)) {
      throw new SupabaseDocumentError(403, "Akun ini tidak memiliki izin untuk bagian atau tindakan Dokumen Digital tersebut.");
    }
  };
  const requireDocumentCreateFieldAccess = (
    actor: { role: string; modulePermissions?: Record<string, boolean> | null },
    input: Record<string, unknown>,
  ) => {
    const hasValue = (key: string) => typeof input[key] === "string" && String(input[key]).trim().length > 0;
    if (!isRolePermissionAllowed(actor.role as UserRole, "document.field.correspondents", actor.modulePermissions)
      && (hasValue("senderName") || hasValue("recipientName"))) {
      throw new SupabaseDocumentError(403, "Akun ini tidak diizinkan mengisi nama pengirim atau penerima dokumen.");
    }
    if (!isRolePermissionAllowed(actor.role as UserRole, "document.field.summary", actor.modulePermissions)
      && hasValue("summary")) {
      throw new SupabaseDocumentError(403, "Akun ini tidak diizinkan mengisi ringkasan dokumen.");
    }
  };
  const loadCrmActor = async (uid: string) => {
    const profile = await getUserProfile(uid);
    const tenantId = String(profile?.tenantId || "").trim();
    if (!profile || String(profile.status || "").toLowerCase() !== "active" || !tenantId) {
      throw new SupabaseCrmError(403, "Profil aktif dengan tenant valid diperlukan.");
    }
    if (!resolveUserModulePermissions(profile.role, profile.modulePermissions).crm) {
      throw new SupabaseCrmError(403, "Akses modul CRM tidak diberikan kepada akun ini.");
    }
    if (profile.role !== "Admin" && profile.role !== "SuperAdmin") {
      throw new SupabaseCrmError(403, "Pengelolaan CRM saat ini hanya tersedia untuk Admin tenant.");
    }
    return { ...profile, uid, tenantId };
  };
  const crmRuntimeEnabled = String(process.env.SUPABASE_CRM_RUNTIME_ENABLED || "").trim().toLowerCase() === "true";
  const crmRouteError = (res: express.Response, error: unknown) => {
    if (error instanceof IdentityUnavailableError) return res.status(503).json({ error: FEATURE_UNAVAILABLE_MESSAGE });
    if (error instanceof SupabaseCrmError) return res.status(error.status).json({ error: error.message });
    if (error instanceof OpenWaGatewayError) return res.status(error.status).json({ error: error.message });
    console.error("Supabase CRM endpoint failed:", error instanceof Error ? error.message : "unknown error");
    return res.status(503).json({ error: FEATURE_UNAVAILABLE_MESSAGE });
  };
  const requireCrmPermission = (
    actor: { role: string; modulePermissions?: Record<string, boolean> | null },
    permissionId: RolePermissionId,
  ) => {
    if (!isRolePermissionAllowed(actor.role as UserRole, permissionId, actor.modulePermissions)) {
      throw new SupabaseCrmError(403, "Akun ini tidak memiliki izin untuk bagian atau tindakan CRM tersebut.");
    }
  };
  const prepareCrmContactMutation = (
    actor: { role: string; modulePermissions?: Record<string, boolean> | null },
    raw: unknown,
    isUpdate: boolean,
  ): CrmContactDraft => {
    const contact = raw && typeof raw === "object" ? { ...(raw as Record<string, unknown>) } : {};
    requireCrmPermission(actor, "crm.action.manage-contacts");
    const channelAllowed = isRolePermissionAllowed(actor.role as UserRole, "crm.field.contact-channels", actor.modulePermissions);
    const stageAllowed = isRolePermissionAllowed(actor.role as UserRole, "crm.field.lifecycle-stage", actor.modulePermissions);
    const consentAllowed = isRolePermissionAllowed(actor.role as UserRole, "crm.field.marketing-consent", actor.modulePermissions);
    if (isUpdate && (!channelAllowed || !stageAllowed || !consentAllowed)) {
      throw new SupabaseCrmError(403, "Perubahan kontak memerlukan akses ke seluruh bidang yang dapat berubah agar data tersembunyi tidak tertimpa.");
    }
    if (!channelAllowed) { delete contact.email; delete contact.phone; }
    if (!stageAllowed) contact.lifecycleStage = "lead";
    if (!consentAllowed) { contact.marketingConsent = "unknown"; delete contact.consentSource; }
    return contact as unknown as CrmContactDraft;
  };
  const documentRuntimeEnabled = String(process.env.SUPABASE_DOCUMENT_RUNTIME_ENABLED || "").trim().toLowerCase() === "true";
  const documentRouteError = (res: express.Response, error: unknown) => {
    if (error instanceof IdentityUnavailableError) return res.status(503).json({ error: FEATURE_UNAVAILABLE_MESSAGE });
    if (error instanceof SupabaseDocumentError) return res.status(error.status).json({ error: error.message });
    console.error("Supabase Document endpoint failed:", error instanceof Error ? error.message : "unknown error");
    return res.status(503).json({ error: FEATURE_UNAVAILABLE_MESSAGE });
  };
  const hrisRuntimeEnabled = String(process.env.SUPABASE_HRIS_RUNTIME_ENABLED || "").trim().toLowerCase() === "true";
  const hrisShiftSchedulingRuntimeEnabled = String(process.env.SUPABASE_HRIS_SHIFTS_RUNTIME_ENABLED || "").trim().toLowerCase() === "true";
  const cooperativeRuntimeEnabled = String(process.env.SUPABASE_COOPERATIVE_RUNTIME_ENABLED || "").trim().toLowerCase() === "true";
  const loadCooperativeActor = async (uid: string) => {
    const profile = await getUserProfile(uid);
    const tenantId = String(profile?.tenantId || "").trim();
    if (!profile || String(profile.status || "").toLowerCase() !== "active" || !tenantId) {
      throw new SupabaseCooperativeError(403, "Profil aktif dengan tenant valid diperlukan.");
    }
    if (!resolveUserModulePermissions(profile.role, profile.modulePermissions).cooperative) {
      throw new SupabaseCooperativeError(403, "Akses modul Koperasi tidak diberikan kepada akun ini.");
    }
    if (!["Admin", "SuperAdmin", "Pegawai"].includes(profile.role)) {
      throw new SupabaseCooperativeError(403, "Akun ini tidak memiliki akses ke layanan Koperasi.");
    }
    return { ...profile, uid, tenantId };
  };
  const requireCooperativePermission = (
    actor: { role: string; modulePermissions?: Record<string, boolean> | null },
    permissionId: RolePermissionId,
  ) => {
    if (!isRolePermissionAllowed(actor.role as UserRole, permissionId, actor.modulePermissions)) {
      throw new SupabaseCooperativeError(403, "Akun ini tidak memiliki izin untuk bagian atau tindakan tersebut.");
    }
  };
  const cooperativeRouteError = (res: express.Response, error: unknown) => {
    if (error instanceof IdentityUnavailableError) return res.status(503).json({ error: FEATURE_UNAVAILABLE_MESSAGE });
    if (error instanceof SupabaseCooperativeError) return res.status(error.status).json({ error: error.message });
    console.error("Supabase cooperative endpoint failed:", error instanceof Error ? error.message : "unknown error");
    return res.status(503).json({ error: FEATURE_UNAVAILABLE_MESSAGE });
  };
  const hrisRouteError = (res: express.Response, error: unknown) => {
    if (error instanceof IdentityUnavailableError) return res.status(503).json({ error: FEATURE_UNAVAILABLE_MESSAGE });
    if (error instanceof SupabaseHrisError) return res.status(error.status).json({ error: error.message });
    console.error("Supabase HRIS endpoint failed:", error instanceof Error ? error.message : "unknown error");
    return res.status(503).json({ error: FEATURE_UNAVAILABLE_MESSAGE });
  };
  const masterDataRuntimeEnabled = String(process.env.SUPABASE_MASTER_DATA_RUNTIME_ENABLED || "").trim().toLowerCase() === "true";
  const alumniRuntimeEnabled = String(process.env.SUPABASE_ALUMNI_RUNTIME_ENABLED || "").trim().toLowerCase() === "true";
  const alumniEventsRuntimeEnabled = String(process.env.SUPABASE_ALUMNI_EVENTS_RUNTIME_ENABLED || "").trim().toLowerCase() === "true";
  const alumniTracerRuntimeEnabled = String(process.env.SUPABASE_ALUMNI_TRACER_RUNTIME_ENABLED || "").trim().toLowerCase() === "true";
  const libraryRuntimeEnabled = String(process.env.SUPABASE_LIBRARY_RUNTIME_ENABLED || "").trim().toLowerCase() === "true";
  const libraryDigitalAssetsEnabled = String(process.env.SUPABASE_LIBRARY_DIGITAL_ASSETS_ENABLED || "").trim().toLowerCase() === "true";
  const boardingRuntimeEnabled = String(process.env.SUPABASE_BOARDING_RUNTIME_ENABLED || "").trim().toLowerCase() === "true";
  const boardingPermitsRuntimeEnabled = String(process.env.SUPABASE_BOARDING_PERMITS_RUNTIME_ENABLED || "").trim().toLowerCase() === "true";
  const boardingDisciplineRuntimeEnabled = String(process.env.SUPABASE_BOARDING_DISCIPLINE_RUNTIME_ENABLED || "").trim().toLowerCase() === "true";
  const boardingCounselingRuntimeEnabled = String(process.env.SUPABASE_BOARDING_COUNSELING_RUNTIME_ENABLED || "").trim().toLowerCase() === "true";
  const boardingAttendanceRuntimeEnabled = String(process.env.SUPABASE_BOARDING_ATTENDANCE_RUNTIME_ENABLED || "").trim().toLowerCase() === "true";
  const boardingAssignmentsRuntimeEnabled = String(process.env.SUPABASE_BOARDING_ASSIGNMENTS_RUNTIME_ENABLED || "").trim().toLowerCase() === "true";
  const boardingFacilityOpsRuntimeEnabled = String(process.env.SUPABASE_BOARDING_FACILITY_OPS_RUNTIME_ENABLED || "").trim().toLowerCase() === "true";
  const ppdbRuntimeEnabled = String(process.env.SUPABASE_PPDB_RUNTIME_ENABLED || "").trim().toLowerCase() === "true";
  const ppdbDocumentsRuntimeEnabled = String(process.env.SUPABASE_PPDB_DOCUMENTS_RUNTIME_ENABLED || "").trim().toLowerCase() === "true";
  const ppdbFinanceBillsEnabled = String(process.env.SUPABASE_PPDB_FINANCE_BILLS_ENABLED || "").trim().toLowerCase() === "true";
  const ppdbInterviewScheduleEnabled = String(process.env.SUPABASE_PPDB_INTERVIEW_SCHEDULE_ENABLED || "").trim().toLowerCase() === "true";
  const financeRuntimeEnabled = String(process.env.SUPABASE_FINANCE_RUNTIME_ENABLED || "").trim().toLowerCase() === "true";
  const financeBudgetRuntimeEnabled = String(process.env.SUPABASE_FINANCE_BUDGET_RUNTIME_ENABLED || "").trim().toLowerCase() === "true";
  const accountingRuntimeEnabled = String(process.env.SUPABASE_ACCOUNTING_RUNTIME_ENABLED || "").trim().toLowerCase() === "true";
  const enterpriseUnitsRuntimeEnabled = String(process.env.SUPABASE_ENTERPRISE_UNITS_RUNTIME_ENABLED || "").trim().toLowerCase() === "true";
  const ppdbOnboardingRuntimeEnabled = String(process.env.SUPABASE_PPDB_ONBOARDING_RUNTIME_ENABLED || "").trim().toLowerCase() === "true";
  const academicRuntimeEnabled = String(process.env.SUPABASE_ACADEMIC_RUNTIME_ENABLED || "").trim().toLowerCase() === "true";
  const cbtRuntimeEnabled = String(process.env.SUPABASE_CBT_RUNTIME_ENABLED || "").trim().toLowerCase() === "true";
  const lmsRuntimeEnabled = String(process.env.SUPABASE_LMS_RUNTIME_ENABLED || "").trim().toLowerCase() === "true";
  const healthcareRuntimeEnabled = String(process.env.SUPABASE_HEALTHCARE_RUNTIME_ENABLED || "").trim().toLowerCase() === "true";
  const generalAffairsRuntimeEnabled = String(process.env.SUPABASE_GA_ASSETS_RUNTIME_ENABLED || "").trim().toLowerCase() === "true";
  const marketplaceRuntimeEnabled = String(process.env.SUPABASE_MARKETPLACE_RUNTIME_ENABLED || "").trim().toLowerCase() === "true";
  const getPublishedPublicMarketplaceTenant = async () => {
    const tenant = String(process.env.PUBLIC_PORTAL_TENANT_ID || "").trim();
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(tenant)) return "";
    const saved = await getTenantSystemSettings(tenant);
    const portal = projectPublicPortal(saved?.settings || null);
    return portal?.content.programs.marketplace.visible ? tenant : "";
  };
  const donationRuntimeEnabled = String(process.env.SUPABASE_DONATION_RUNTIME_ENABLED || "").trim().toLowerCase() === "true";
  const facilityBookingsRuntimeEnabled = String(process.env.SUPABASE_FACILITY_BOOKINGS_RUNTIME_ENABLED || "").trim().toLowerCase() === "true";
  const masterDataRouteError = (res: express.Response, error: unknown) => {
    if (error instanceof IdentityUnavailableError) return res.status(503).json({ error: FEATURE_UNAVAILABLE_MESSAGE });
    if (error instanceof SupabaseOnboardingError) return res.status(error.status).json({ error: error.message });
    if (error instanceof SupabaseTahfidzError) return res.status(error.status).json({ error: error.message });
    if (error instanceof SupabaseReferenceCatalogError) return res.status(error.status).json({ error: error.message });
    if (error instanceof SupabaseNamingSeriesError) return res.status(error.status).json({ error: error.message });
    console.error("Supabase Master Data endpoint failed:", error instanceof Error ? error.message : "unknown error");
    return res.status(503).json({ error: FEATURE_UNAVAILABLE_MESSAGE });
  };

  const loadPpdbActor = async (uid: string) => {
    const profile = await getUserProfile(uid);
    const tenantId = String(profile?.tenantId || "").trim();
    if (!profile || String(profile.status || "").toLowerCase() !== "active" || !tenantId) {
      throw new SupabasePpdbError(403, "Profil aktif dengan tenant valid diperlukan.");
    }
    if (!resolveUserModulePermissions(profile.role, profile.modulePermissions).ppdb) {
      throw new SupabasePpdbError(403, "Akses modul PPDB tidak diberikan kepada akun ini.");
    }
    if (!["Admin", "SuperAdmin"].includes(profile.role)) {
      throw new SupabasePpdbError(403, "Pengelolaan pendaftar PPDB hanya tersedia untuk Admin tenant.");
    }
    return { ...profile, uid, tenantId };
  };
  const requirePpdbPermission = (
    actor: { role: string; modulePermissions?: Record<string, boolean> | null },
    permissionId: RolePermissionId,
  ) => {
    if (!isRolePermissionAllowed(actor.role as UserRole, permissionId, actor.modulePermissions)) {
      throw new SupabasePpdbError(403, "Akun ini tidak memiliki izin untuk bagian atau tindakan PPDB tersebut.");
    }
  };
  const requirePpdbCandidatePatchPermissions = (
    actor: { role: string; modulePermissions?: Record<string, boolean> | null },
    value: unknown,
  ) => {
    const patch = value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, any> : {};
    const core = patch.core && typeof patch.core === "object" && !Array.isArray(patch.core) ? patch.core : {};
    const workflow = patch.workflow && typeof patch.workflow === "object" && !Array.isArray(patch.workflow) ? patch.workflow : {};
    if (Object.hasOwn(core, "stage")) requirePpdbPermission(actor, "ppdb.action.update-stage");
    if (Object.hasOwn(core, "stage")) requirePpdbPermission(actor, "ppdb.field.selection-status");
    if (Object.hasOwn(core, "notes")) {
      requirePpdbPermission(actor, "ppdb.action.manage-notes");
      requirePpdbPermission(actor, "ppdb.field.internal-notes");
    }
    if (workflow.examScores && typeof workflow.examScores === "object" && Object.keys(workflow.examScores).length > 0) {
      requirePpdbPermission(actor, "ppdb.action.evaluate-entry-exam");
      requirePpdbPermission(actor, "ppdb.field.assessment-scores");
    }
    if (workflow.interviewScores && typeof workflow.interviewScores === "object" && Object.keys(workflow.interviewScores).length > 0) {
      requirePpdbPermission(actor, "ppdb.action.evaluate-interview");
      requirePpdbPermission(actor, "ppdb.field.assessment-scores");
    }
    if (workflow.religiousScores && typeof workflow.religiousScores === "object" && Object.keys(workflow.religiousScores).length > 0) {
      requirePpdbPermission(actor, "ppdb.action.evaluate-religious");
      requirePpdbPermission(actor, "ppdb.field.religious-assessment");
    }
    if (patch.documents && typeof patch.documents === "object" && Object.keys(patch.documents).length > 0) {
      requirePpdbPermission(actor, "ppdb.field.document-status");
    }
  };
  const loadAcademicActor = async (uid: string) => {
    const profile = await getUserProfile(uid);
    const tenantId = String(profile?.tenantId || "").trim();
    if (!profile || String(profile.status || "").toLowerCase() !== "active" || !tenantId) {
      throw new SupabaseAcademicError(403, "Profil aktif dengan tenant valid diperlukan.");
    }
    if (!resolveUserModulePermissions(profile.role, profile.modulePermissions).academic) {
      throw new SupabaseAcademicError(403, "Akses modul Akademik tidak diberikan kepada akun ini.");
    }
    if (!["Admin", "SuperAdmin", "Ustadz"].includes(profile.role)) {
      throw new SupabaseAcademicError(403, "Runtime Akademik Supabase saat ini hanya tersedia untuk Admin dan Ustadz.");
    }
    return { ...profile, uid, tenantId };
  };
  const loadAcademicPortalActor = async (uid: string) => {
    const profile = await getUserProfile(uid);
    const tenantId = String(profile?.tenantId || "").trim();
    if (!profile || String(profile.status || "").toLowerCase() !== "active" || !tenantId) {
      throw new SupabaseAcademicError(403, "Profil aktif dengan tenant valid diperlukan.");
    }
    if (!resolveUserModulePermissions(profile.role, profile.modulePermissions).academic) {
      throw new SupabaseAcademicError(403, "Akses modul Akademik tidak diberikan kepada akun ini.");
    }
    if (!["Santri", "Walisantri"].includes(profile.role)) {
      throw new SupabaseAcademicError(403, "Portal ini hanya tersedia untuk akun Santri dan Wali.");
    }
    return { ...profile, uid, tenantId };
  };
  const academicRouteError = (res: express.Response, error: unknown) => {
    if (error instanceof IdentityUnavailableError) return res.status(503).json({ error: FEATURE_UNAVAILABLE_MESSAGE });
    if (error instanceof IdentityConflictError) return res.status(403).json({ error: error.message });
    if (error instanceof SupabaseAcademicError) return res.status(error.status).json({ error: error.message });
    console.error("Supabase academic endpoint failed:", error instanceof Error ? error.message : "unknown error");
    return res.status(503).json({ error: FEATURE_UNAVAILABLE_MESSAGE });
  };
  const loadCbtAdminActor = async (uid: string) => {
    const profile = await getUserProfile(uid);
    const tenantId = String(profile?.tenantId || "").trim();
    if (!profile || String(profile.status || "").toLowerCase() !== "active" || !tenantId) throw new SupabaseCbtError(403, "Profil aktif dengan tenant valid diperlukan.");
    if (!resolveUserModulePermissions(profile.role, profile.modulePermissions).cbt) throw new SupabaseCbtError(403, "Akses CBT tidak diberikan kepada akun ini.");
    if (!["Admin", "SuperAdmin"].includes(profile.role)) throw new SupabaseCbtError(403, "Pengelolaan CBT hanya tersedia untuk Admin tenant.");
    return { ...profile, uid, tenantId };
  };
  const requireCbtRolePermission = (actor: { role: string; modulePermissions?: Record<string, boolean> | null }, permissionId: string) => {
    if (!isRolePermissionAllowed(actor.role as UserRole, permissionId, actor.modulePermissions)) {
      throw new SupabaseCbtError(403, "Akun ini tidak memiliki izin untuk bagian atau tindakan CBT tersebut.");
    }
  };
  const loadCbtStudentActor = async (uid: string) => {
    const profile = await getUserProfile(uid);
    const tenantId = String(profile?.tenantId || "").trim();
    if (!profile || String(profile.status || "").toLowerCase() !== "active" || !tenantId) throw new SupabaseCbtError(403, "Profil aktif dengan tenant valid diperlukan.");
    if (!resolveUserModulePermissions(profile.role, profile.modulePermissions).cbt) throw new SupabaseCbtError(403, "Akses CBT tidak diberikan kepada akun ini.");
    if (profile.role !== "Santri" || !profile.linkedSantriId) throw new SupabaseCbtError(403, "Pengerjaan CBT hanya tersedia untuk akun Santri yang tertaut ke roster.");
    return { ...profile, uid, tenantId };
  };
  const cbtRouteError = (res: express.Response, error: unknown) => {
    if (error instanceof IdentityUnavailableError) return res.status(503).json({ error: FEATURE_UNAVAILABLE_MESSAGE });
    if (error instanceof SupabaseCbtError) return res.status(error.status).json({ error: error.message });
    console.error("Supabase CBT endpoint failed:", error instanceof Error ? error.message : "unknown error");
    return res.status(503).json({ error: FEATURE_UNAVAILABLE_MESSAGE });
  };
  const loadLmsActor = async (uid: string) => {
    const profile = await getUserProfile(uid);
    const tenantId = String(profile?.tenantId || "").trim();
    if (!profile || String(profile.status || "").toLowerCase() !== "active" || !tenantId) throw new SupabaseLmsError(403, "Profil aktif dengan tenant valid diperlukan.");
    if (!resolveUserModulePermissions(profile.role, profile.modulePermissions).lms) throw new SupabaseLmsError(403, "Akses LMS tidak diberikan kepada akun ini.");
    if (!["Admin", "SuperAdmin", "Ustadz", "Santri"].includes(profile.role)) throw new SupabaseLmsError(403, "LMS Supabase belum tersedia untuk role akun ini.");
    if (profile.role === "Santri" && !profile.linkedSantriId) throw new SupabaseLmsError(403, "Akun Santri belum tertaut ke roster tenant.");
    return { ...profile, uid, tenantId };
  };
  const lmsRouteError = (res: express.Response, error: unknown) => {
    if (error instanceof IdentityUnavailableError) return res.status(503).json({ error: FEATURE_UNAVAILABLE_MESSAGE });
    if (error instanceof SupabaseLmsError) return res.status(error.status).json({ error: error.message });
    console.error("Supabase LMS endpoint failed:", error instanceof Error ? error.message : "unknown error");
    return res.status(503).json({ error: FEATURE_UNAVAILABLE_MESSAGE });
  };
  const loadHealthcareActor = async (uid: string) => {
    const profile = await getUserProfile(uid);
    const tenantId = String(profile?.tenantId || "").trim();
    if (!profile || String(profile.status || "").toLowerCase() !== "active" || !tenantId) throw new SupabaseHealthcareError(403, "Profil aktif dengan tenant valid diperlukan.");
    if (!resolveUserModulePermissions(profile.role, profile.modulePermissions).healthcare) throw new SupabaseHealthcareError(403, "Akses modul kesehatan tidak diberikan kepada akun ini.");
    if (!["Admin", "SuperAdmin"].includes(profile.role)) throw new SupabaseHealthcareError(403, "Rekam medis dan operasi UKS hanya tersedia untuk Admin pesantren.");
    const can = (permissionId: RolePermissionId) => isRolePermissionAllowed(profile.role as UserRole, permissionId, profile.modulePermissions);
    return {
      ...profile,
      uid,
      tenantId,
      healthcareAccess: {
        studentIdentifiers: can("healthcare.field.student-identifiers"),
        medicalRecords: can("healthcare.field.medical-records"),
        visitDetails: can("healthcare.field.visit-details"),
        medicineInventory: can("healthcare.field.medicine-inventory"),
        stockMovements: can("healthcare.field.stock-movements"),
        growthAssessments: can("healthcare.field.growth-assessments"),
        dentalAssessments: can("healthcare.field.dental-assessments"),
      },
    };
  };
  const requireHealthcarePermission = (
    actor: { role: string; modulePermissions?: Record<string, boolean> | null },
    permissionId: RolePermissionId,
  ) => {
    if (!isRolePermissionAllowed(actor.role as UserRole, permissionId, actor.modulePermissions)) {
      throw new SupabaseHealthcareError(403, "Akun ini tidak memiliki izin untuk bagian atau tindakan UKS tersebut.");
    }
  };
  const healthcareRouteError = (res: express.Response, error: unknown) => {
    if (error instanceof IdentityUnavailableError) return res.status(503).json({ error: FEATURE_UNAVAILABLE_MESSAGE });
    if (error instanceof SupabaseHealthcareError) return res.status(error.status).json({ error: error.message });
    console.error("Supabase healthcare endpoint failed:", error instanceof Error ? error.message : "unknown error");
    return res.status(503).json({ error: FEATURE_UNAVAILABLE_MESSAGE });
  };
  const loadGeneralAffairsActor = async (uid: string) => {
    const profile = await getUserProfile(uid);
    const tenantId = String(profile?.tenantId || "").trim();
    if (!profile || String(profile.status || "").toLowerCase() !== "active" || !tenantId) throw new SupabaseGeneralAffairsError(403, "Profil aktif dengan tenant valid diperlukan.");
    if (!resolveUserModulePermissions(profile.role, profile.modulePermissions).ga) throw new SupabaseGeneralAffairsError(403, "Akses modul General Affairs tidak diberikan kepada akun ini.");
    if (!["Admin", "SuperAdmin"].includes(profile.role)) throw new SupabaseGeneralAffairsError(403, "Pengelolaan aset dan inventaris hanya tersedia untuk Admin tenant.");
    return { ...profile, uid, tenantId };
  };
  const generalAffairsRouteError = (res: express.Response, error: unknown) => {
    if (error instanceof IdentityUnavailableError) return res.status(503).json({ error: FEATURE_UNAVAILABLE_MESSAGE });
    if (error instanceof SupabaseGeneralAffairsError) return res.status(error.status).json({ error: error.message });
    console.error("Supabase General Affairs endpoint failed:", error instanceof Error ? error.message : "unknown error");
    return res.status(503).json({ error: FEATURE_UNAVAILABLE_MESSAGE });
  };
  const requireGeneralAffairsPermission = (
    actor: { role: string; modulePermissions?: Record<string, boolean> | null },
    permissionId: RolePermissionId,
  ) => {
    if (!isRolePermissionAllowed(actor.role as UserRole, permissionId, actor.modulePermissions)) {
      throw new SupabaseGeneralAffairsError(403, "Akun ini tidak memiliki izin untuk bagian atau tindakan tersebut.");
    }
  };
  const loadMarketplaceActor = async (uid: string) => {
    const profile = await getUserProfile(uid);
    const tenantId = String(profile?.tenantId || "").trim();
    if (!profile || String(profile.status || "").toLowerCase() !== "active" || !tenantId) throw new SupabaseMarketplaceError(403, "Profil aktif dengan tenant valid diperlukan.");
    if (!resolveUserModulePermissions(profile.role, profile.modulePermissions).marketplace) throw new SupabaseMarketplaceError(403, "Akses modul Marketplace tidak diberikan kepada akun ini.");
    if (!["Admin", "SuperAdmin"].includes(profile.role)) throw new SupabaseMarketplaceError(403, "Runtime Marketplace saat ini hanya tersedia untuk Admin tenant.");
    return { ...profile, uid, tenantId };
  };
  const requireMarketplacePermission = (actor: { role: string; modulePermissions?: Record<string, boolean> | null }, permissionId: RolePermissionId) => {
    if (!isRolePermissionAllowed(actor.role as UserRole, permissionId, actor.modulePermissions)) {
      throw new SupabaseMarketplaceError(403, "Akun ini tidak memiliki izin untuk bagian atau tindakan Marketplace tersebut.");
    }
  };
  const marketplaceRouteError = (res: express.Response, error: unknown) => {
    if (error instanceof IdentityUnavailableError) return res.status(503).json({ error: FEATURE_UNAVAILABLE_MESSAGE });
    if (error instanceof SupabaseMarketplaceError) return res.status(error.status).json({ error: error.message });
    console.error("Supabase Marketplace endpoint failed:", error instanceof Error ? error.message : "unknown error");
    return res.status(503).json({ error: FEATURE_UNAVAILABLE_MESSAGE });
  };
  const loadDonationActor = async (uid: string) => {
    const profile = await getUserProfile(uid);
    const tenantId = String(profile?.tenantId || "").trim();
    if (!profile || String(profile.status || "").toLowerCase() !== "active" || !tenantId) throw new SupabaseDonationError(403, "Profil aktif dengan tenant valid diperlukan.");
    if (!resolveUserModulePermissions(profile.role, profile.modulePermissions).donation) throw new SupabaseDonationError(403, "Akses Donasi & Wakaf tidak diberikan kepada akun ini.");
    if (!["Admin", "SuperAdmin", "Pegawai"].includes(profile.role)) throw new SupabaseDonationError(403, "Akun ini tidak memiliki akses Donasi & Wakaf.");
    return { ...profile, uid, tenantId };
  };
  const donationRouteError = (res: express.Response, error: unknown) => {
    if (error instanceof IdentityUnavailableError) return res.status(503).json({ error: FEATURE_UNAVAILABLE_MESSAGE });
    if (error instanceof SupabaseDonationError) return res.status(error.status).json({ error: error.message });
    console.error("Supabase Donation endpoint failed:", error instanceof Error ? error.message : "unknown error");
    return res.status(503).json({ error: FEATURE_UNAVAILABLE_MESSAGE });
  };
  const requireDonationPermission = (
    actor: { role: string; modulePermissions?: Record<string, boolean> | null },
    permissionId: RolePermissionId,
  ) => {
    if (!isRolePermissionAllowed(actor.role as UserRole, permissionId, actor.modulePermissions)) {
      throw new SupabaseDonationError(403, "Akun ini tidak memiliki izin untuk bagian atau tindakan Donasi & Wakaf tersebut.");
    }
  };
  const loadFacilityBookingActor = async (uid: string) => {
    const profile = await getUserProfile(uid);
    const tenantId = String(profile?.tenantId || "").trim();
    if (!profile || String(profile.status || "").toLowerCase() !== "active" || !tenantId) throw new SupabaseFacilityBookingError(403, "Profil aktif dengan tenant valid diperlukan.");
    const permissions = resolveUserModulePermissions(profile.role, profile.modulePermissions);
    if (!permissions.ga && !permissions.boarding) throw new SupabaseFacilityBookingError(403, "Akses pemesanan fasilitas tidak diberikan kepada akun ini.");
    if (!["Admin", "SuperAdmin"].includes(profile.role)) throw new SupabaseFacilityBookingError(403, "Pengelolaan pemesanan fasilitas hanya tersedia untuk Admin tenant.");
    return { ...profile, uid, tenantId };
  };
  const facilityBookingRouteError = (res: express.Response, error: unknown) => {
    if (error instanceof IdentityUnavailableError) return res.status(503).json({ error: FEATURE_UNAVAILABLE_MESSAGE });
    if (error instanceof SupabaseFacilityBookingError) return res.status(error.status).json({ error: error.message });
    console.error("Supabase facility booking endpoint failed:", error instanceof Error ? error.message : "unknown error");
    return res.status(503).json({ error: FEATURE_UNAVAILABLE_MESSAGE });
  };
  const ppdbRouteError = (res: express.Response, error: unknown) => {
    if (error instanceof IdentityUnavailableError) return res.status(503).json({ error: FEATURE_UNAVAILABLE_MESSAGE });
    if (error instanceof SupabasePpdbError) return res.status(error.status).json({ error: error.message });
    if (error instanceof SupabaseOnboardingError) return res.status(error.status).json({ error: error.message });
    if (error instanceof SupabaseTahfidzError) return res.status(error.status).json({ error: error.message });
    console.error("Supabase PPDB endpoint failed:", error instanceof Error ? error.message : "unknown error");
    return res.status(503).json({ error: FEATURE_UNAVAILABLE_MESSAGE });
  };

  const loadAlumniActor = async (uid: string) => {
    const profile = await getUserProfile(uid);
    const tenantId = String(profile?.tenantId || "").trim();
    if (!profile || String(profile.status || "").toLowerCase() !== "active" || !tenantId) {
      throw new SupabaseAlumniError(403, "Profil aktif dengan tenant valid diperlukan.");
    }
    if (!resolveUserModulePermissions(profile.role, profile.modulePermissions).alumni) {
      throw new SupabaseAlumniError(403, "Akses modul Alumni tidak diberikan kepada akun ini.");
    }
    if (!["Admin", "SuperAdmin"].includes(profile.role)) {
      throw new SupabaseAlumniError(403, "Modul Alumni Supabase saat ini hanya tersedia untuk Admin pesantren.");
    }
    return { ...profile, uid, tenantId };
  };
  const alumniRouteError = (res: express.Response, error: unknown) => {
    if (error instanceof IdentityUnavailableError) return res.status(503).json({ error: FEATURE_UNAVAILABLE_MESSAGE });
    if (error instanceof SupabaseAlumniError) return res.status(error.status).json({ error: error.message });
    console.error("Supabase Alumni endpoint failed:", error instanceof Error ? error.message : "unknown error");
    return res.status(503).json({ error: FEATURE_UNAVAILABLE_MESSAGE });
  };
  const requireAlumniPermission = (actor: { role: string; modulePermissions?: Record<string, boolean> | null }, permissionId: string) => {
    if (!hasAlumniPermission(actor, permissionId)) {
      throw new SupabaseAlumniError(403, "Akun ini tidak memiliki izin untuk bagian, tindakan, atau data Alumni tersebut.");
    }
  };

  const printableCardActor = async (uid: string, kind: "student" | "alumni" | "wallet") => {
    if (!uid) throw new PrintableCardHistoryError(401, "Autentikasi diperlukan.");
    if (kind === "student") {
      if (!masterDataRuntimeEnabled) throw new PrintableCardHistoryError(503, FEATURE_UNAVAILABLE_MESSAGE);
      const actor = await loadMasterDataActor(uid, "master-data");
      requireMasterDataAdmin(actor);
      for (const permission of ["master-data.tab.students", "master-data.action.print-student-card"]) requireActorRolePermission(actor, permission);
      return actor;
    }
    if (kind === "alumni") {
      if (!alumniRuntimeEnabled) throw new PrintableCardHistoryError(503, FEATURE_UNAVAILABLE_MESSAGE);
      const actor = await loadAlumniActor(uid);
      requireAlumniPermission(actor, "alumni.action.print-card");
      return actor;
    }
    if (!cooperativeRuntimeEnabled) throw new PrintableCardHistoryError(503, FEATURE_UNAVAILABLE_MESSAGE);
    const actor = await loadCooperativeActor(uid);
    requireCooperativePermission(actor, "cooperative.action.print-wallet-card");
    return actor;
  };
  const printableCardRouteError = (res: express.Response, error: unknown) => {
    if (error instanceof PrintableCardHistoryError || error instanceof SupabaseOnboardingError
      || error instanceof SupabaseAlumniError || error instanceof SupabaseCooperativeError) {
      return res.status(error.status).json({ error: error.message });
    }
    return res.status(503).json({ error: "Riwayat kartu belum dapat diproses." });
  };
  const customCardKind = (kind: string): "student" | "alumni" | "wallet" => {
    if (!isPrintableCardKind(kind)) throw new PrintableCardHistoryError(400, "Jenis kartu tidak valid.");
    return kind;
  };
  app.get("/api/printable-cards/:kind/designs", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const kind = customCardKind(req.params.kind);
      const actor = await printableCardActor(String((req as any).user?.uid || ""), kind);
      const offset = req.query.offset === undefined ? 0 : Number(req.query.offset);
      const hash = typeof req.query.hash === "string" ? req.query.hash : undefined;
      return res.json({ designs: await listCardDesigns(actor.tenantId, kind, offset, hash) });
    } catch (error) { return printableCardRouteError(res, error); }
  });
  app.get("/api/printable-cards/:kind/designs/:id/artwork", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store"); res.setHeader("X-Content-Type-Options", "nosniff");
    try {
      const kind = customCardKind(req.params.kind);
      const actor = await printableCardActor(String((req as any).user?.uid || ""), kind);
      const artwork = await readCardDesignArtwork(actor.tenantId, kind, req.params.id);
      return res.type(artwork.type).send(artwork.bytes);
    } catch (error) { return printableCardRouteError(res, error); }
  });
  app.post("/api/printable-cards/:kind/designs", requireAuth, express.raw({ type: ["image/png", "image/jpeg"], limit: "5mb" }), async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const kind = customCardKind(req.params.kind);
      const actor = await printableCardActor(String((req as any).user?.uid || ""), kind);
      if (kind === "student") requireActorRolePermission(actor, "master-data.action.manage-student-card-designs");
      else if (kind === "alumni") requireAlumniPermission(actor, "alumni.action.manage-card-designs");
      else requireCooperativePermission(actor, "cooperative.action.manage-wallet-card-designs");
      let metadata: unknown;
      try { metadata = JSON.parse(decodeURIComponent(String(req.get("X-Card-Design-Metadata") || ""))); }
      catch { throw new PrintableCardHistoryError(400, "Desain kartu tidak valid."); }
      if (!Buffer.isBuffer(req.body)) throw new PrintableCardHistoryError(400, "Berkas desain tidak valid.");
      const type = String(req.get("Content-Type") || "").split(";")[0].trim().toLowerCase();
      return res.json(await saveCardDesign(actor.tenantId, actor.uid, kind, metadata, req.body, type));
    } catch (error) { return printableCardRouteError(res, error); }
  });
  app.get("/api/printable-cards/:kind/history", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      if (!isPrintableCardKind(req.params.kind)) throw new PrintableCardHistoryError(400, "Jenis kartu tidak valid.");
      const actor = await printableCardActor(String((req as any).user?.uid || ""), req.params.kind);
      return res.json({ batches: await listPrintableCardHistory(actor.tenantId, req.params.kind) });
    } catch (error) { return printableCardRouteError(res, error); }
  });
  app.post("/api/printable-cards/:kind/requests", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      if (!isPrintableCardKind(req.params.kind)) throw new PrintableCardHistoryError(400, "Jenis kartu tidak valid.");
      const actor = await printableCardActor(String((req as any).user?.uid || ""), req.params.kind);
      return res.json(await recordPrintableCards(actor.tenantId, actor.uid, req.params.kind, req.body));
    } catch (error) { return printableCardRouteError(res, error); }
  });
  app.post("/api/printable-cards/:kind/reprints", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      if (!isPrintableCardKind(req.params.kind)) throw new PrintableCardHistoryError(400, "Jenis kartu tidak valid.");
      const actor = await printableCardActor(String((req as any).user?.uid || ""), req.params.kind);
      return res.json(await reprintPrintableCards(actor.tenantId, actor.uid, req.params.kind, req.body));
    } catch (error) { return printableCardRouteError(res, error); }
  });

  app.get("/api/alumni", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!alumniRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadAlumniActor(uid);
      if (!getAlumniVisibleTabIds(actor).some((tabId) => ["directory", "tracer", "community"].includes(tabId))) {
        throw new SupabaseAlumniError(403, "Tidak ada bagian data Alumni yang diberikan kepada akun ini.");
      }
      return res.json(projectAlumniSnapshotForPermissions(await listSupabaseAlumniSnapshot(actor.tenantId), actor));
    } catch (error) { return alumniRouteError(res, error); }
  });

  app.post("/api/alumni/graduations", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!alumniRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadAlumniActor(uid);
      requireAlumniPermission(actor, "alumni.action.record-graduation");
      const result = await graduateSupabaseStudent(actor.tenantId, actor.uid, actor.role, req.body);
      return res.status(result.alreadyGraduated ? 200 : 201).json(result);
    } catch (error) { return alumniRouteError(res, error); }
  });

  app.get("/api/alumni/tracer", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!alumniRuntimeEnabled || !alumniTracerRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadAlumniActor(uid);
      requireAlumniPermission(actor, "alumni.tab.tracer");
      return res.json(projectAlumniTracerSnapshotForPermissions(await listSupabaseAlumniTracerSnapshot(actor.tenantId), actor));
    } catch (error) { return alumniRouteError(res, error); }
  });

  app.post("/api/alumni/tracer", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!alumniRuntimeEnabled || !alumniTracerRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadAlumniActor(uid);
      requireAlumniPermission(actor, "alumni.action.manage-tracer");
      const result = await upsertSupabaseAlumniTracerResponse(actor.tenantId, actor.uid, actor.role, req.body);
      return res.status(result.alreadyApplied ? 200 : 201).json(result);
    } catch (error) { return alumniRouteError(res, error); }
  });

  app.get("/api/alumni/events", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!alumniRuntimeEnabled || !alumniEventsRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadAlumniActor(uid);
      requireAlumniPermission(actor, "alumni.tab.community");
      return res.json(projectAlumniCommunityEventsForPermissions({ events: await listSupabaseAlumniEvents(actor.tenantId) }, actor));
    } catch (error) { return alumniRouteError(res, error); }
  });

  app.post("/api/alumni/events", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!alumniRuntimeEnabled || !alumniEventsRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadAlumniActor(uid);
      requireAlumniPermission(actor, "alumni.action.create-community-event");
      const result = await createSupabaseAlumniEvent(actor.tenantId, actor.uid, actor.role, req.body);
      return res.status(result.alreadyApplied ? 200 : 201).json(result);
    } catch (error) { return alumniRouteError(res, error); }
  });

  app.post("/api/alumni/events/:eventId/status", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!alumniRuntimeEnabled || !alumniEventsRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadAlumniActor(uid);
      requireAlumniPermission(actor, "alumni.action.transition-community-event");
      const result = await updateSupabaseAlumniEventStatus(actor.tenantId, actor.uid, actor.role, req.params.eventId, req.body?.status);
      return res.json(result);
    } catch (error) { return alumniRouteError(res, error); }
  });

  app.post("/api/ppdb/selection-tracks/read", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!ppdbRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const actor = await loadPpdbActor(String((req as any).user?.uid || ""));
      for (const permission of ["ppdb.tab.candidates", "ppdb.field.candidate-directory", "ppdb.field.selection-status"] as const) requirePpdbPermission(actor, permission);
      if (req.body?.candidateId) return res.json(await getPpdbCandidateTrack(actor.tenantId, req.body.candidateId));
      return res.json({ tracks: await listPpdbSelectionTracks(actor.tenantId) });
    } catch (error) { return ppdbRouteError(res, error); }
  });

  app.post("/api/ppdb/selection-tracks", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!ppdbRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const actor = await loadPpdbActor(String((req as any).user?.uid || ""));
      requirePpdbPermission(actor, "ppdb.action.manage-selection-tracks");
      return res.json(await mutatePpdbSelectionTrack(actor.tenantId, actor.uid, actor.role, req.body));
    } catch (error) { return ppdbRouteError(res, error); }
  });

  app.post("/api/ppdb/selection-preview", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!ppdbRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const actor = await loadPpdbActor(String((req as any).user?.uid || ""));
      for (const permission of ["ppdb.tab.candidates", "ppdb.field.candidate-directory",
        "ppdb.field.selection-status", "ppdb.field.assessment-scores"] as const) requirePpdbPermission(actor, permission);
      if (req.body?.weights?.religious !== 0) requirePpdbPermission(actor, "ppdb.field.religious-assessment");
      return res.json(await previewPpdbSelection(actor.tenantId, req.body));
    } catch (error) { return ppdbRouteError(res, error); }
  });

  app.post("/api/ppdb/selection-decisions/read", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!ppdbRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const actor = await loadPpdbActor(String((req as any).user?.uid || ""));
      for (const permission of ["ppdb.tab.candidates", "ppdb.field.candidate-directory", "ppdb.field.selection-status",
        "ppdb.field.assessment-scores"] as const) requirePpdbPermission(actor, permission);
      if (!["ppdb.action.request-selection-decision", "ppdb.action.review-selection-decision"]
        .some(id => isRolePermissionAllowed(actor.role as UserRole, id, actor.modulePermissions))) {
        return res.status(403).json({ error: "Akses keputusan seleksi ditolak." });
      }
      const page = await listPpdbSelectionDecisions(actor.tenantId, actor.uid, actor.role, {
        state: req.body?.state || "pending", cursor: req.body?.cursor,
      });
      const religious = isRolePermissionAllowed(actor.role as UserRole, "ppdb.field.religious-assessment", actor.modulePermissions);
      return res.json({ ...page, decisions: page.decisions.filter(r => religious || !r.policy?.weights?.religious) });
    } catch (error) { return ppdbRouteError(res, error); }
  });

  app.post("/api/ppdb/selection-decisions", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!ppdbRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const actor = await loadPpdbActor(String((req as any).user?.uid || ""));
      for (const permission of ["ppdb.tab.candidates", "ppdb.field.candidate-directory", "ppdb.field.selection-status",
        "ppdb.field.assessment-scores"] as const) requirePpdbPermission(actor, permission);
      const action = req.body?.action;
      if (action === "request") {
        requirePpdbPermission(actor, "ppdb.action.request-selection-decision");
        if (req.body?.weights?.religious !== 0) requirePpdbPermission(actor, "ppdb.field.religious-assessment");
      } else if (action === "approve" || action === "decline") {
        requirePpdbPermission(actor, "ppdb.action.review-selection-decision");
        const page = await listPpdbSelectionDecisions(actor.tenantId, actor.uid, actor.role, { id: req.body.id });
        const decision = page.decisions[0];
        if (!decision) return res.status(404).json({ error: "Usulan tidak ditemukan." });
        if (decision.policy?.weights?.religious) requirePpdbPermission(actor, "ppdb.field.religious-assessment");
      } else return res.status(400).json({ error: "Tindakan tidak valid." });
      return res.json(await mutatePpdbSelectionDecision(actor.tenantId, actor.uid, actor.role, req.body));
    } catch (error) { return ppdbRouteError(res, error); }
  });

  app.post("/api/ppdb/candidates/search", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!ppdbRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadPpdbActor(uid);
      requirePpdbPermission(actor, "ppdb.tab.candidates");
      const input = req.body && typeof req.body === "object" && !Array.isArray(req.body) ? req.body : {};
      const limit = input.limit === undefined ? 250 : Number(input.limit);
      const search = typeof input.search === "string" ? input.search.trim() : "";
      const stage = typeof input.stage === "string" && input.stage !== "All" ? input.stage.trim() : null;
      const readAccess = getPpdbCandidateReadAccess(actor.role as UserRole, actor.modulePermissions);
      if (search && !readAccess.candidateDirectory) {
        requirePpdbPermission(actor, "ppdb.field.candidate-directory");
      }
      if (stage && !readAccess.selectionStatus) {
        requirePpdbPermission(actor, "ppdb.field.selection-status");
      }
      const rawCursor = input.cursor;
      if (rawCursor != null && (typeof rawCursor !== "object" || Array.isArray(rawCursor)
          || typeof rawCursor.createdAt !== "string" || typeof rawCursor.id !== "string")) {
        throw new SupabasePpdbError(400, "Kursor halaman PPDB tidak valid.");
      }
      const result = await listSupabasePpdbCandidates(actor.tenantId, {
        limit,
        search,
        stage,
        cursor: rawCursor || null,
      }, readAccess);
      return res.json(projectPpdbCandidatePage(result, readAccess));
    } catch (error) { return ppdbRouteError(res, error); }
  });

  app.post("/api/ppdb/candidates/export", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!ppdbRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadPpdbActor(uid);
      requirePpdbPermission(actor, "ppdb.tab.candidates");
      requirePpdbPermission(actor, "ppdb.action.export-candidates");
      requirePpdbPermission(actor, "ppdb.field.candidate-directory");

      const input = req.body && typeof req.body === "object" && !Array.isArray(req.body) ? req.body : {};
      const search = typeof input.search === "string" ? input.search.trim() : "";
      const stage = typeof input.stage === "string" && input.stage !== "All" ? input.stage.trim() : null;
      const readAccess = getPpdbCandidateReadAccess(actor.role as UserRole, actor.modulePermissions);
      if (search && !readAccess.candidateDirectory) requirePpdbPermission(actor, "ppdb.field.candidate-directory");
      if (stage && !readAccess.selectionStatus) requirePpdbPermission(actor, "ppdb.field.selection-status");

      const pageSize = 250;
      const maximumRows = 10_000;
      const candidates: Record<string, unknown>[] = [];
      let cursor: { createdAt: string; id: string } | null = null;
      let hasMore = true;
      while (hasMore && candidates.length < maximumRows) {
        const result = await listSupabasePpdbCandidates(actor.tenantId, {
          limit: pageSize,
          search,
          stage,
          cursor,
        }, { ...readAccess, documentStatus: false, billingStatus: false });
        const projected = projectPpdbCandidatePage(result, readAccess);
        candidates.push(...projected.candidates);
        hasMore = projected.hasMore;
        const nextCursor = projected.nextCursor;
        if (hasMore && (!nextCursor || (cursor?.id === nextCursor.id && cursor?.createdAt === nextCursor.createdAt))) {
          throw new SupabasePpdbError(503, "Daftar pendaftar berubah saat ekspor. Silakan ulangi beberapa saat lagi.");
        }
        cursor = nextCursor;
      }
      if (hasMore) {
        throw new SupabasePpdbError(413, "Ekspor maksimal 10.000 calon per berkas. Gunakan pencarian atau filter tahap untuk membagi hasil.");
      }

      const csv = buildPpdbCandidatesCsv(candidates, readAccess);
      const exportDate = new Date().toISOString().slice(0, 10);
      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader("Content-Disposition", `attachment; filename="ppdb-pendaftar-${exportDate}.csv"`);
      res.setHeader("Content-Length", Buffer.byteLength(csv, "utf8"));
      res.setHeader("X-Export-Count", String(candidates.length));
      res.setHeader("X-Content-Type-Options", "nosniff");
      return res.status(200).send(csv);
    } catch (error) { return ppdbRouteError(res, error); }
  });

  app.post("/api/ppdb/candidates/preview", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!ppdbRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadPpdbActor(uid);
      requirePpdbPermission(actor, "ppdb.action.import-candidates");
      requirePpdbPermission(actor, "ppdb.field.candidate-directory");
      return res.json(await previewSupabasePpdbCandidates(actor.tenantId, actor.uid, actor.role, req.body));
    } catch (error) { return ppdbRouteError(res, error); }
  });

  app.post("/api/ppdb/candidates", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!ppdbRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadPpdbActor(uid);
      requirePpdbPermission(actor, "ppdb.action.create-candidate");
      requirePpdbPermission(actor, "ppdb.field.candidate-directory");
      const input = req.body && typeof req.body === "object" && !Array.isArray(req.body)
        ? req.body as Record<string, unknown>
        : {};
      if (input.operation === "import") requirePpdbPermission(actor, "ppdb.action.import-candidates");
      const candidateRows = req.body && typeof req.body === "object" && Array.isArray((req.body as Record<string, unknown>).candidates)
        ? (req.body as { candidates: unknown[] }).candidates
        : [];
      if (candidateRows.length > 1) requirePpdbPermission(actor, "ppdb.action.import-candidates");
      const result = await createSupabasePpdbCandidates(actor.tenantId, actor.uid, actor.role, req.body);
      return res.status(result.alreadyApplied ? 200 : 201).json(result);
    } catch (error) { return ppdbRouteError(res, error); }
  });

  app.post("/api/ppdb/legacy/import", requireAuth, (_req, res) => {
    return res.status(410).json({
      code: "LEGACY_ARCHIVE_IMPORT_REMOVED",
      error: "Impor arsip lama telah dihentikan. Buat data awal langsung melalui modul ERP.",
    });
  });

  app.patch("/api/ppdb/candidates/:candidateId", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!ppdbRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadPpdbActor(uid);
      requirePpdbPermission(actor, "ppdb.field.candidate-directory");
      requirePpdbCandidatePatchPermissions(actor, req.body);
      return res.json(await updateSupabasePpdbCandidate(actor.tenantId, actor.uid, req.params.candidateId, req.body));
    } catch (error) { return ppdbRouteError(res, error); }
  });

  app.get("/api/ppdb/candidates/:candidateId/interview-appointment", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "private, no-store");
    if (!ppdbRuntimeEnabled || !ppdbInterviewScheduleEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadPpdbActor(uid);
      requirePpdbPermission(actor, "ppdb.field.candidate-directory");
      requirePpdbPermission(actor, "ppdb.field.selection-status");
      requirePpdbPermission(actor, "ppdb.field.interview-schedule");
      requirePpdbPermission(actor, "ppdb.field.interviewers");
      if (!isRolePermissionAllowed(actor.role as UserRole, "hris.field.employee-directory", actor.modulePermissions)) {
        throw new SupabasePpdbError(403, "Izin direktori pegawai diperlukan untuk memilih pewawancara.");
      }
      const includeInterviewNotes = isRolePermissionAllowed(actor.role as UserRole, "ppdb.field.interview-notes", actor.modulePermissions);
      return res.json(await getSupabasePpdbCandidateInterviewAppointment(actor.tenantId, actor.uid, actor.role, req.params.candidateId, includeInterviewNotes));
    } catch (error) { return ppdbRouteError(res, error); }
  });

  app.post("/api/ppdb/candidates/:candidateId/interview-appointment", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!ppdbRuntimeEnabled || !ppdbInterviewScheduleEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadPpdbActor(uid);
      requirePpdbPermission(actor, "ppdb.action.manage-interviews");
      requirePpdbPermission(actor, "ppdb.field.candidate-directory");
      requirePpdbPermission(actor, "ppdb.field.selection-status");
      requirePpdbPermission(actor, "ppdb.field.interview-schedule");
      requirePpdbPermission(actor, "ppdb.field.interviewers");
      if (!isRolePermissionAllowed(actor.role as UserRole, "hris.field.employee-directory", actor.modulePermissions)) {
        throw new SupabasePpdbError(403, "Izin direktori pegawai diperlukan untuk memilih pewawancara.");
      }
      if (!isRolePermissionAllowed(actor.role as UserRole, "ppdb.field.interview-notes", actor.modulePermissions)
        && Object.hasOwn(req.body || {}, "notes")) {
        throw new SupabasePpdbError(403, "Izin catatan wawancara diperlukan untuk menyimpan catatan.");
      }
      const result = await saveSupabasePpdbInterviewAppointment(actor.tenantId, actor.uid, actor.role, req.params.candidateId, req.body);
      return res.status(result.alreadyApplied ? 200 : 201).json(result);
    } catch (error) { return ppdbRouteError(res, error); }
  });

  app.post("/api/ppdb/interview-appointments/:appointmentId/transition", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!ppdbRuntimeEnabled || !ppdbInterviewScheduleEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadPpdbActor(uid);
      requirePpdbPermission(actor, "ppdb.field.interview-schedule");
      const action = req.body?.action;
      if (action === "cancel") requirePpdbPermission(actor, "ppdb.action.cancel-interviews");
      else if (action === "complete") requirePpdbPermission(actor, "ppdb.action.manage-interviews");
      else throw new SupabasePpdbError(400, "Tindakan jadwal wawancara tidak valid.");
      const result = await transitionSupabasePpdbInterviewAppointment(actor.tenantId, actor.uid, actor.role, req.params.appointmentId, action);
      return res.json(result);
    } catch (error) { return ppdbRouteError(res, error); }
  });

  app.get("/api/ppdb/candidates/:candidateId/documents/:documentKey", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadPpdbActor(uid);
      requirePpdbPermission(actor, "ppdb.field.candidate-directory");
      requirePpdbPermission(actor, "ppdb.action.download-documents");
      requirePpdbPermission(actor, "ppdb.field.document-status");
      if (!ppdbRuntimeEnabled || !ppdbDocumentsRuntimeEnabled) {
        return res.status(503).json({ error: FEATURE_UNAVAILABLE_MESSAGE });
      }
      const document = await downloadSupabasePpdbCandidateDocument(
        actor.tenantId,
        req.params.candidateId,
        actor.uid,
        req.params.documentKey,
      );
      res.setHeader("Content-Type", document.contentType);
      res.setHeader("Content-Disposition", `attachment; filename="${document.fileName}"`);
      res.setHeader("Content-Length", String(document.bytes.byteLength));
      return res.status(200).send(document.bytes);
    } catch (error) { return ppdbRouteError(res, error); }
  });

  app.post("/api/ppdb/candidates/:candidateId/documents/:documentKey", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadPpdbActor(uid);
      requirePpdbPermission(actor, "ppdb.field.candidate-directory");
      requirePpdbPermission(actor, "ppdb.action.upload-documents");
      requirePpdbPermission(actor, "ppdb.field.document-status");
      if (!ppdbRuntimeEnabled || !ppdbDocumentsRuntimeEnabled) {
        return res.status(503).json({ error: FEATURE_UNAVAILABLE_MESSAGE });
      }
      const result = await uploadSupabasePpdbCandidateDocument(
        actor.tenantId,
        actor.uid,
        actor.role,
        req.params.candidateId,
        req.params.documentKey,
        req.body,
      );
      return res.status(result.alreadyApplied ? 200 : 201).json(result);
    } catch (error) { return ppdbRouteError(res, error); }
  });

  app.post("/api/ppdb/candidates/:candidateId/bills", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadPpdbActor(uid);
      requirePpdbPermission(actor, "ppdb.field.candidate-directory");
      requirePpdbPermission(actor, "ppdb.action.issue-bills");
      requirePpdbPermission(actor, "ppdb.field.billing-status");
      const moduleAccess = resolveUserModulePermissions(actor.role, actor.modulePermissions);
      if (!moduleAccess.ppdb || !moduleAccess.finance) {
        throw new SupabasePpdbError(403, "Akses modul PPDB dan Keuangan diperlukan untuk menerbitkan tagihan.");
      }
      if (!ppdbRuntimeEnabled || !ppdbFinanceBillsEnabled || !financeRuntimeEnabled) {
        return res.status(503).json({ error: FEATURE_UNAVAILABLE_MESSAGE });
      }
      const result = await createSupabasePpdbCandidateBill(
        actor.tenantId,
        actor.uid,
        actor.role,
        req.params.candidateId,
        req.body?.bill,
      );
      return res.status(Number(result.created) > 0 ? 201 : 200).json(result);
    } catch (error) { return ppdbRouteError(res, error); }
  });

  const requirePpdbOnboardingRuntime = (res: express.Response) => {
    if (!ppdbOnboardingRuntimeEnabled || !ppdbRuntimeEnabled || !masterDataRuntimeEnabled || !boardingRuntimeEnabled) {
      res.status(503).json({ error: FEATURE_UNAVAILABLE_MESSAGE });
      return false;
    }
    return true;
  };
  const loadPpdbOnboardingActor = async (uid: string) => {
    const actor = await loadPpdbActor(uid);
    requirePpdbPermission(actor, "ppdb.field.candidate-directory");
    requirePpdbPermission(actor, "ppdb.action.onboard-student");
    requirePpdbPermission(actor, "ppdb.field.onboarding-status");
    const permissions = resolveUserModulePermissions(actor.role, actor.modulePermissions);
    if (!permissions["master-data"] || !permissions.boarding) {
      throw new SupabasePpdbError(403, "Akses PPDB, Master Data, dan Asrama diperlukan untuk onboarding santri.");
    }
    return actor;
  };

  app.post("/api/ppdb/candidates/:candidateId/onboard", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!requirePpdbOnboardingRuntime(res)) return;
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadPpdbOnboardingActor(uid);
      const result = await onboardSupabaseAcceptedCandidate(
        actor.tenantId,
        actor.uid,
        req.params.candidateId,
        req.body?.clientRequestId,
        req.body?.assignment
      );
      return res.status(result.alreadyOnboarded ? 200 : 201).json(result);
    } catch (error) { return ppdbRouteError(res, error); }
  });

  app.get("/api/academic/portal", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!academicRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadAcademicPortalActor(uid);
      if (req.query.studentId !== undefined && typeof req.query.studentId !== "string") {
        throw new SupabaseAcademicError(400, "Pilihan santri tidak valid.");
      }
      const requestedStudentId = typeof req.query.studentId === "string" ? req.query.studentId : "";
      let students: Array<{ id: string; name: string; nis: string; className: string }>;
      let studentId: string;
      if (actor.role === "Walisantri") {
        students = await listGuardianStudents(actor.tenantId, actor.uid);
        if (!students.length) return res.json({ students: [], selectedStudentId: null, assessments: [], hasMore: false, nextCursor: null });
        try {
          studentId = resolveAcademicPortalStudentId({ role: "Walisantri", guardianStudentIds: students.map((student) => student.id), requestedStudentId });
        } catch (error) {
          throw new SupabaseAcademicError(403, error instanceof Error ? error.message : "Akses santri tidak diizinkan.");
        }
      } else {
        try {
          studentId = resolveAcademicPortalStudentId({ role: "Santri", linkedSantriId: actor.linkedSantriId, requestedStudentId });
        } catch (error) {
          throw new SupabaseAcademicError(403, error instanceof Error ? error.message : "Akses santri tidak diizinkan.");
        }
        students = [await getSupabaseAcademicPortalStudent(actor.tenantId, studentId)];
      }
      const page = req.query.reportCursor !== undefined
        ? { assessments: [], hasMore: false, nextCursor: null }
        : await getSupabaseAcademicPortalPage(actor.tenantId, studentId, req.query.cursor);
      const reports = await getPublishedAcademicReportCards(actor.tenantId, studentId, req.query.reportCursor);
      return res.json({ ...page, students, selectedStudentId: studentId, reportCards: reports.cards,
        reportHasMore: reports.hasMore, reportNextCursor: reports.nextCursor });
    } catch (error) { return academicRouteError(res, error); }
  });

  app.get("/api/academic/offline-assessment-reference", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!academicRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const actor = await loadAcademicActor(String((req as any).user?.uid || ""));
      if (!canReadAcademicStudentRoster(actor.role, actor.modulePermissions)
        || !["academic.tab.assessment", "academic.action.write-assessment"].every(p =>
          isRolePermissionAllowed(actor.role as UserRole, p, actor.modulePermissions))) {
        return res.status(403).json({ error: "Akses penilaian tidak diberikan." });
      }
      return res.json({ threshold: await academicKktpThreshold(actor.tenantId) });
    } catch (error) { return academicRouteError(res, error); }
  });

  app.get("/api/academic/class-attendance-trend", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!academicRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const actor = await loadAcademicActor(String((req as any).user?.uid || ""));
      if (!["academic.tab.attendance", "academic.field.attendance-roster"].every(p =>
        isRolePermissionAllowed(actor.role as UserRole, p, actor.modulePermissions))) {
        return res.status(403).json({ error: "Akses kehadiran kelas tidak diberikan." });
      }
      return res.json(await academicClassAttendanceTrend(actor, req.query.from, req.query.to, req.query.classId));
    } catch (error) { return academicRouteError(res, error); }
  });
  app.all("/api/academic/class-attendance", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!academicRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    if (!["GET", "POST"].includes(req.method)) return res.sendStatus(405);
    try {
      const actor = await loadAcademicActor(String((req as any).user?.uid || ""));
      const allowed = (permission: string) => isRolePermissionAllowed(actor.role as UserRole, permission, actor.modulePermissions);
      if (!allowed("academic.tab.attendance") || !allowed("academic.field.attendance-roster"))
        return res.status(403).json({ error: "Akses kehadiran kelas tidak diberikan." });
      if (req.method === "GET") {
        if (req.query.classId === undefined) return res.json({ classes: await listAcademicAttendanceClasses(actor, req.query.date) });
        return res.json(await getAcademicClassAttendance(actor, req.query.date, req.query.classId));
      }
      if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)) return res.status(400).json({ error: "Permintaan tidak valid." });
      const scope = req.body.offlineScope;
      if (scope !== undefined && (!scope || scope.tenantId !== actor.tenantId || scope.actorId !== actor.uid
        || req.body.action !== "mark" || req.body.reason != null || req.body.clientRequestId !== req.body.requestId))
        return res.status(403).json({ error: "Akun atau pesantren antrean tidak sesuai." });
      const permission = req.body.action === "mark" ? "academic.action.record-attendance" : "academic.action.lock-attendance";
      if (!allowed(permission)) return res.status(403).json({ error: "Tindakan kehadiran tidak diberikan." });
      return res.json(await saveAcademicClassAttendance(actor, req.body));
    } catch (error) { return academicRouteError(res, error); }
  });

  app.get("/api/academic/snapshot", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!academicRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadAcademicActor(uid);
      if (!hasAcademicWorkspaceAccess(actor.role, actor.modulePermissions)) {
        return res.status(403).json({ error: "Tidak ada bagian Akademik yang diberikan kepada akun ini." });
      }
      const snapshot = await getSupabaseAcademicSnapshot(
        actor.tenantId, actor.uid, actor.role, enterpriseUnitsRuntimeEnabled,
        actor.organizationUnitId, req.query.unitId,
      );
      return res.json(projectAcademicSnapshotForPermissions(snapshot, actor.role, actor.modulePermissions));
    } catch (error) { return academicRouteError(res, error); }
  });

  app.get("/api/academic/records", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!academicRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      if ((req.query.cursor !== undefined && typeof req.query.cursor !== "string")
        || (req.query.kind !== undefined && typeof req.query.kind !== "string")
        || (req.query.unitId !== undefined && typeof req.query.unitId !== "string")) {
        return res.status(400).json({ error: "Filter catatan akademik tidak valid." });
      }
      const actor = await loadAcademicActor(uid);
      const academicTabByKind: Record<string, string> = {
        schedule: "academic.tab.schedule",
        journal: "academic.tab.journal",
        assessment: "academic.tab.assessment",
      };
      const kind = String(req.query.kind || "");
      const tabPermission = academicTabByKind[kind];
      if (!tabPermission) return res.status(400).json({ error: "Jenis catatan Akademik tidak valid." });
      if (!isRolePermissionAllowed(actor.role as UserRole, tabPermission, actor.modulePermissions)) {
        return res.status(403).json({ error: "Akses ke bagian catatan Akademik ini tidak diberikan kepada akun Anda." });
      }
      if (kind === "assessment" && !canReadAcademicStudentRoster(actor.role, actor.modulePermissions)) {
        return res.status(403).json({ error: "Akses daftar santri untuk catatan penilaian tidak diberikan kepada akun Anda." });
      }
      return res.json(await getSupabaseAcademicRecordsPage(
        actor.tenantId, actor.uid, actor.role, enterpriseUnitsRuntimeEnabled,
        actor.organizationUnitId, req.query.unitId, kind, req.query.cursor,
      ));
    } catch (error) { return academicRouteError(res, error); }
  });

  app.get("/api/academic/students", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!academicRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      if ((req.query.cursor !== undefined && typeof req.query.cursor !== "string")
        || (req.query.q !== undefined && typeof req.query.q !== "string")
        || (req.query.unitId !== undefined && typeof req.query.unitId !== "string")) {
        return res.status(400).json({ error: "Filter roster santri tidak valid." });
      }
      const actor = await loadAcademicActor(uid);
      if (!isRolePermissionAllowed(actor.role as UserRole, "academic.tab.assessment", actor.modulePermissions)
        || !canReadAcademicStudentRoster(actor.role, actor.modulePermissions)) {
        return res.status(403).json({ error: "Akses daftar santri untuk penilaian tidak diberikan kepada akun Anda." });
      }
      const page = await getSupabaseAcademicRosterPage(
        actor.tenantId, actor.uid, actor.role, enterpriseUnitsRuntimeEnabled,
        actor.organizationUnitId, req.query.unitId, req.query.q, req.query.cursor,
      );
      return res.json({ ...page, students: projectAcademicStudentIdentifiers(page.students, actor.role, actor.modulePermissions) });
    } catch (error) { return academicRouteError(res, error); }
  });
  app.get("/api/academic/classes", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!academicRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      if ((req.query.cursor !== undefined && typeof req.query.cursor !== "string")
        || (req.query.q !== undefined && typeof req.query.q !== "string")
        || (req.query.unitId !== undefined && typeof req.query.unitId !== "string")) {
        return res.status(400).json({ error: "Filter daftar kelas Akademik tidak valid." });
      }
      const actor = await loadAcademicActor(uid);
      const canSchedule = isRolePermissionAllowed(actor.role as UserRole, "academic.tab.schedule", actor.modulePermissions);
      const canJournal = isRolePermissionAllowed(actor.role as UserRole, "academic.tab.journal", actor.modulePermissions);
      if (!canSchedule && !canJournal) {
        return res.status(403).json({ error: "Akses pilihan kelas untuk jadwal atau jurnal tidak diberikan kepada akun Anda." });
      }
      return res.json(await getSupabaseAcademicClassPage(
        actor.tenantId, actor.uid, actor.role, enterpriseUnitsRuntimeEnabled,
        actor.organizationUnitId, req.query.unitId, req.query.q, req.query.cursor,
      ));
    } catch (error) { return academicRouteError(res, error); }
  });
  app.get("/api/academic/schedule-conflicts", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!academicRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      if (req.query.unitId !== undefined && typeof req.query.unitId !== "string") {
        return res.status(400).json({ error: "Filter unit konflik jadwal tidak valid." });
      }
      const actor = await loadAcademicActor(uid);
      if (!isRolePermissionAllowed(actor.role as UserRole, "academic.tab.conflict-resolver", actor.modulePermissions)
        || !isRolePermissionAllowed(actor.role as UserRole, "academic.action.resolve-conflicts", actor.modulePermissions)) {
        return res.status(403).json({ error: "Pemeriksaan konflik jadwal hanya tersedia untuk Admin tenant." });
      }
      return res.json(await getSupabaseAcademicConflictSchedules(
        actor.tenantId, actor.uid, actor.role, enterpriseUnitsRuntimeEnabled,
        actor.organizationUnitId, req.query.unitId,
      ));
    } catch (error) { return academicRouteError(res, error); }
  });

  app.get("/api/academic/classes/unit-assignment/unmapped", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!academicRuntimeEnabled || !enterpriseUnitsRuntimeEnabled) {
      return res.status(503).json({ error: FEATURE_UNAVAILABLE_MESSAGE });
    }
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadAcademicActor(uid);
      if (!isRolePermissionAllowed(actor.role as UserRole, "academic.action.map-class-units", actor.modulePermissions)) {
        return res.status(403).json({ error: "Akun ini tidak memiliki izin memetakan kelas ke unit." });
      }
      if (!["Admin", "SuperAdmin"].includes(actor.role)) return res.status(403).json({ error: "Pemetaan kelas hanya tersedia untuk Admin tenant." });
      return res.json(await getSupabaseUnmappedAcademicClasses(actor.tenantId, actor.uid, actor.role, req.query.offset));
    } catch (error) { return academicRouteError(res, error); }
  });

  app.post("/api/academic/classes/unit-assignment", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!academicRuntimeEnabled || !enterpriseUnitsRuntimeEnabled) {
      return res.status(503).json({ error: FEATURE_UNAVAILABLE_MESSAGE });
    }
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadAcademicActor(uid);
      if (!isRolePermissionAllowed(actor.role as UserRole, "academic.action.map-class-units", actor.modulePermissions)) {
        return res.status(403).json({ error: "Akun ini tidak memiliki izin memetakan kelas ke unit." });
      }
      if (!["Admin", "SuperAdmin"].includes(actor.role)) return res.status(403).json({ error: "Pemetaan kelas hanya tersedia untuk Admin tenant." });
      const result = await assignSupabaseAcademicClassUnit(actor.tenantId, actor.uid, actor.role, req.body);
      return res.status(result.alreadyApplied ? 200 : 201).json(result);
    } catch (error) { return academicRouteError(res, error); }
  });

  app.get("/api/academic/report-cards", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!academicRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadAcademicActor(uid);
      if (!isRolePermissionAllowed(actor.role as UserRole, "academic.tab.report-card", actor.modulePermissions)
        || !isRolePermissionAllowed(actor.role as UserRole, "academic.field.student-roster", actor.modulePermissions)) {
        return res.status(403).json({ error: "Akses ke ruang rapor tidak diberikan kepada akun ini." });
      }
      const workspace = await getSupabaseAcademicReportWorkspace(actor.tenantId, actor.uid, actor.role);
      return res.json({
        ...workspace,
        students: Array.isArray(workspace.students)
          ? projectAcademicStudentIdentifiers(workspace.students, actor.role, actor.modulePermissions)
          : [],
      });
    } catch (error) { return academicRouteError(res, error); }
  });

  app.get("/api/academic/report-card-preview", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!academicRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const actor = await loadAcademicActor(String((req as any).user?.uid || ""));
      if (!["academic.tab.report-card", "academic.field.student-roster"].every(
        permission => isRolePermissionAllowed(actor.role as UserRole, permission as Parameters<typeof isRolePermissionAllowed>[1], actor.modulePermissions),
      )) return res.status(403).json({ error: "Akses ke pratinjau rapor tidak diberikan kepada akun ini." });
      const preview = await getSupabaseAcademicReportPreview(actor.tenantId, actor.uid, actor.role,
        typeof req.query.studentId === "string" ? req.query.studentId : "");
      return res.json({ ...preview, student: projectAcademicStudentIdentifiers([preview.student], actor.role, actor.modulePermissions)[0] });
    } catch (error) { return academicRouteError(res, error); }
  });

  app.get("/api/academic/class-report-export", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!academicRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    const classId = typeof req.query.classId === "string" ? req.query.classId : "";
    if (!classId || classId.length > 160 || /[\x00-\x1f\x7f]/.test(classId) || classId !== classId.trim()) {
      return res.status(400).json({ error: "Kelas tidak valid." });
    }
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadAcademicActor(uid);
      if (!["academic.tab.report-card", "academic.field.student-roster", "academic.action.export-class-report"].every(
        permission => isRolePermissionAllowed(actor.role as UserRole, permission as Parameters<typeof isRolePermissionAllowed>[1], actor.modulePermissions),
      )) return res.status(403).json({ error: "Akun ini tidak memiliki izin mengekspor rapor kelas." });
      const workspace = await getSupabaseAcademicReportWorkspace(actor.tenantId, actor.uid, actor.role);
      const homerooms = Array.isArray(workspace.homerooms) ? workspace.homerooms : [];
      const room = homerooms.find((item: any) => item.classId === classId);
      if (!room) return res.status(403).json({ error: "Kelas tidak tersedia dalam cakupan akses Anda." });
      if (!workspace.term?.id) return res.status(409).json({ error: "Semester terbuka belum tersedia." });
      const publishedIds = await getPublishedAcademicClassStudentIds(actor.tenantId, workspace.term.id, classId);
      const students = (Array.isArray(workspace.students) ? workspace.students : [])
        .filter((item: any) => item.classId === classId && publishedIds.has(item.studentId) && item.status === "published" && Array.isArray(item.lines));
      return res.json({ term: workspace.term, className: room.className,
        students: projectAcademicStudentIdentifiers(students, actor.role, actor.modulePermissions) });
    } catch (error) { return academicRouteError(res, error); }
  });

  app.post("/api/academic/report-cards", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!academicRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadAcademicActor(uid);
      if (!isRolePermissionAllowed(actor.role as UserRole, "academic.tab.report-card", actor.modulePermissions)
        || !isRolePermissionAllowed(actor.role as UserRole, "academic.field.student-roster", actor.modulePermissions)
        || !isRolePermissionAllowed(actor.role as UserRole, "academic.action.manage-report-card", actor.modulePermissions)) {
        return res.status(403).json({ error: "Akun ini tidak memiliki izin mengelola rapor." });
      }
      const result = await applySupabaseAcademicReportAction(actor.tenantId, actor.uid, actor.role, req.body);
      return res.status(result.alreadyApplied ? 200 : 201).json(result);
    } catch (error) { return academicRouteError(res, error); }
  });

  app.get("/api/academic/diniyah-rules", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!academicRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const actor = await loadAcademicActor(String((req as any).user?.uid || ""));
      const can = (permission: string) => isRolePermissionAllowed(actor.role as UserRole, permission, actor.modulePermissions);
      if (!can("academic.tab.curricula") && !(can("academic.tab.assessment") && canReadAcademicStudentRoster(actor.role, actor.modulePermissions))) {
        return res.status(403).json({ error: "Akses aturan penilaian tidak diberikan." });
      }
      return res.json({ rules: await listAcademicDiniyahRules(actor.tenantId, actor.role, enterpriseUnitsRuntimeEnabled, actor.organizationUnitId) });
    } catch (error) { return academicRouteError(res, error); }
  });

  app.post("/api/academic/diniyah-rules", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!academicRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const actor = await loadAcademicActor(String((req as any).user?.uid || ""));
      if (!isRolePermissionAllowed(actor.role as UserRole, "academic.tab.curricula", actor.modulePermissions)
        || !isRolePermissionAllowed(actor.role as UserRole, "academic.action.manage-diniyah", actor.modulePermissions)) {
        return res.status(403).json({ error: "Akses pengaturan Diniyah tidak diberikan." });
      }
      return res.status(201).json(await saveAcademicDiniyahRule(actor.tenantId, actor.uid, actor.role, req.body?.rule, enterpriseUnitsRuntimeEnabled));
    } catch (error) { return academicRouteError(res, error); }
  });

  app.post("/api/academic/:kind", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!academicRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadAcademicActor(uid);
      const permissionByKind: Record<string, string> = {
        schedule: "academic.action.write-schedule",
        journal: "academic.action.write-journal",
        assessment: "academic.action.write-assessment",
      };
      const tabByKind: Record<string, string> = {
        schedule: "academic.tab.schedule",
        journal: "academic.tab.journal",
        assessment: "academic.tab.assessment",
      };
      const permission = permissionByKind[req.params.kind];
      const tabPermission = tabByKind[req.params.kind];
      const scope = req.body?.offlineScope;
      if (scope !== undefined && (!["journal", "assessment"].includes(req.params.kind) || !scope
        || scope.tenantId !== actor.tenantId || scope.actorId !== uid)) {
        return res.status(403).json({ error: "Akun atau pesantren antrean tidak sesuai." });
      }
      if (!permission || !tabPermission
        || !isRolePermissionAllowed(actor.role as UserRole, tabPermission, actor.modulePermissions)
        || !isRolePermissionAllowed(actor.role as UserRole, permission, actor.modulePermissions)
        || (req.params.kind === "assessment" && !canReadAcademicStudentRoster(actor.role, actor.modulePermissions))) {
        return res.status(403).json({ error: "Akun ini tidak memiliki izin mencatat jenis data Akademik tersebut." });
      }
      const result = await saveSupabaseAcademicRecord(
        actor.tenantId, actor.uid, actor.role, req.params.kind, req.body?.record,
        enterpriseUnitsRuntimeEnabled, actor.organizationUnitId, scope !== undefined && req.params.kind === "assessment",
      );
      return res.status(result.alreadyApplied ? 200 : 201).json(result);
    } catch (error) { return academicRouteError(res, error); }
  });

  app.post("/api/academic/legacy/import", requireAuth, (_req, res) => {
    return res.status(410).json({
      code: "LEGACY_ARCHIVE_IMPORT_REMOVED",
      error: "Impor arsip lama telah dihentikan. Buat data awal langsung melalui modul ERP.",
    });
  });

  app.get("/api/cbt/admin", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!cbtRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadCbtAdminActor(uid);
      const canRead = (permissionId: string) => isRolePermissionAllowed(actor.role as UserRole, permissionId, actor.modulePermissions);
      if (!["dashboard", "calendar", "packages", "questions", "exams", "monitor", "results", "settings"]
        .some((tab) => canRead(`cbt.tab.${tab}`))) {
        return res.status(403).json({ error: "Tidak ada bagian CBT yang diberikan kepada akun ini." });
      }
      const snapshot = await listSupabaseCbtAdminSnapshot(actor.tenantId);
      const canReadQuestionReferences = canRead("cbt.tab.questions");
      const canReadExamReferences = canRead("cbt.tab.exams") || canRead("cbt.tab.calendar");
      return res.json({
        ...snapshot,
        packageSummaries: canRead("cbt.tab.packages") ? snapshot.packageSummaries : [],
        settings: canRead("cbt.tab.settings") ? snapshot.settings : null,
        references: {
          subjects: canReadQuestionReferences || canReadExamReferences ? snapshot.references.subjects : [],
          gradeLevels: canReadQuestionReferences || canReadExamReferences ? snapshot.references.gradeLevels : [],
          templates: canReadQuestionReferences || canRead("cbt.tab.packages") ? snapshot.references.templates : [],
        },
      });
    } catch (error) { return cbtRouteError(res, error); }
  });

  app.get("/api/cbt/admin/summary", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!cbtRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadCbtAdminActor(uid);
      requireCbtRolePermission(actor, "cbt.tab.dashboard");
      const summary = await getSupabaseCbtAdminDashboardSummary(actor.tenantId);
      const mayReadResults = isRolePermissionAllowed(actor.role as UserRole, "cbt.tab.results", actor.modulePermissions)
        && isRolePermissionAllowed(actor.role as UserRole, "cbt.field.participant-results", actor.modulePermissions)
        && isRolePermissionAllowed(actor.role as UserRole, "cbt.field.student-roster", actor.modulePermissions);
      return res.json(mayReadResults ? summary : { ...summary, latestResults: [] });
    } catch (error) { return cbtRouteError(res, error); }
  });

  app.get("/api/cbt/admin/questions", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!cbtRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadCbtAdminActor(uid);
      requireCbtRolePermission(actor, "cbt.tab.questions");
      const page = await listSupabaseCbtQuestionPage(actor.tenantId, req.query as Record<string, unknown>);
      const canReadAnswerKey = isRolePermissionAllowed(actor.role as UserRole, "cbt.field.answer-key", actor.modulePermissions);
      const canReadExplanation = isRolePermissionAllowed(actor.role as UserRole, "cbt.field.question-explanation", actor.modulePermissions);
      return res.json({
        ...page,
        items: page.items.map((item: any) => ({
          ...item,
          ...(canReadAnswerKey ? {} : { correctAnswer: null }),
          ...(canReadExplanation ? {} : { explanation: "" }),
        })),
      });
    } catch (error) { return cbtRouteError(res, error); }
  });

  app.get("/api/cbt/admin/exams", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!cbtRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadCbtAdminActor(uid);
      const hasCalendarRange = typeof req.query.startsAtFrom === "string" || typeof req.query.startsAtUntil === "string";
      requireCbtRolePermission(actor, hasCalendarRange ? "cbt.tab.calendar" : "cbt.tab.exams");
      return res.json(await listSupabaseCbtAdminExamPage(actor.tenantId, req.query as Record<string, unknown>));
    } catch (error) { return cbtRouteError(res, error); }
  });

  app.get("/api/cbt/admin/exams/:examId/participant-preview", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!cbtRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadCbtAdminActor(uid);
      requireCbtRolePermission(actor, "cbt.tab.exams");
      return res.json(await getSupabaseCbtAdminParticipantPreview(actor.tenantId, req.params.examId));
    } catch (error) { return cbtRouteError(res, error); }
  });

  app.post("/api/cbt/admin/students/page", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!cbtRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadCbtAdminActor(uid);
      requireCbtRolePermission(actor, "cbt.tab.exams");
      requireCbtRolePermission(actor, "cbt.action.manage-assignments");
      requireCbtRolePermission(actor, "cbt.field.student-roster");
      return res.json(await listSupabaseCbtAdminStudentPage(actor.tenantId, req.body || {}));
    } catch (error) { return cbtRouteError(res, error); }
  });

  app.post("/api/cbt/admin/assignments/page", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!cbtRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadCbtAdminActor(uid);
      const view = req.body?.view === "results" ? "results" : "monitor";
      requireCbtRolePermission(actor, view === "results" ? "cbt.tab.results" : "cbt.tab.monitor");
      requireCbtRolePermission(actor, "cbt.field.student-roster");
      if (view === "results") requireCbtRolePermission(actor, "cbt.field.participant-results");
      return res.json(await listSupabaseCbtAdminAssignmentPage(actor.tenantId, req.body || {}));
    } catch (error) { return cbtRouteError(res, error); }
  });

  app.put("/api/cbt/settings", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!cbtRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadCbtAdminActor(uid);
      requireCbtRolePermission(actor, "cbt.tab.settings");
      requireCbtRolePermission(actor, "cbt.action.manage-settings");
      return res.json(await saveSupabaseCbtTenantSettings(
        actor.tenantId, actor.uid, req.body?.expectedUpdatedAt, req.body?.settings,
      ));
    } catch (error) { return cbtRouteError(res, error); }
  });

  app.post("/api/cbt/legacy/import", requireAuth, (_req, res) => {
    return res.status(410).json({
      code: "LEGACY_ARCHIVE_IMPORT_REMOVED",
      error: "Impor arsip lama telah dihentikan. Buat data awal langsung melalui modul ERP.",
    });
  });

  app.post("/api/cbt/legacy/settings-import", requireAuth, (_req, res) => {
    return res.status(410).json({
      code: "LEGACY_ARCHIVE_IMPORT_REMOVED",
      error: "Impor arsip lama telah dihentikan. Buat data awal langsung melalui modul ERP.",
    });
  });

  app.post("/api/cbt/questions", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!cbtRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadCbtAdminActor(uid);
      requireCbtRolePermission(actor, "cbt.tab.questions");
      requireCbtRolePermission(actor, "cbt.action.manage-questions");
      requireCbtRolePermission(actor, "cbt.field.answer-key");
      requireCbtRolePermission(actor, "cbt.field.question-explanation");
      const result = await upsertSupabaseCbtQuestion(actor.tenantId, actor.uid, req.body?.questionId, req.body?.clientRequestId, req.body?.question);
      return res.status(result.alreadyApplied ? 200 : 201).json(result);
    } catch (error) { return cbtRouteError(res, error); }
  });

  app.post("/api/cbt/exams", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!cbtRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadCbtAdminActor(uid);
      requireCbtRolePermission(actor, "cbt.tab.exams");
      requireCbtRolePermission(actor, "cbt.action.manage-exams");
      requireCbtRolePermission(actor, "cbt.action.manage-assignments");
      requireCbtRolePermission(actor, "cbt.field.student-roster");
      const result = await createSupabaseCbtExam(actor.tenantId, actor.uid, req.body?.exam);
      return res.status(result.alreadyApplied ? 200 : 201).json(result);
    } catch (error) { return cbtRouteError(res, error); }
  });

  app.get("/api/cbt/student", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!cbtRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadCbtStudentActor(uid);
      requireCbtRolePermission(actor, "cbt.tab.student-exam");
      return res.json(await getSupabaseCbtStudentSnapshot(actor.tenantId, actor.linkedSantriId));
    } catch (error) { return cbtRouteError(res, error); }
  });

  app.post("/api/cbt/exams/:examId/start", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!cbtRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadCbtStudentActor(uid);
      requireCbtRolePermission(actor, "cbt.tab.student-exam");
      requireCbtRolePermission(actor, "cbt.action.start-exam");
      // Starting an attempt creates a timed workflow; require the full
      // start-save-submit capability before issuing an attempt.
      requireCbtRolePermission(actor, "cbt.action.save-answer");
      requireCbtRolePermission(actor, "cbt.action.submit-exam");
      return res.json(await startSupabaseCbtAttempt(actor.tenantId, actor.uid, req.params.examId));
    } catch (error) { return cbtRouteError(res, error); }
  });

  app.put("/api/cbt/attempts/:attemptId/answers", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!cbtRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadCbtStudentActor(uid);
      requireCbtRolePermission(actor, "cbt.tab.student-exam");
      requireCbtRolePermission(actor, "cbt.action.save-answer");
      return res.json(await saveSupabaseCbtAttemptAnswers(actor.tenantId, actor.uid, req.params.attemptId, req.body?.answers, req.body?.expectedAnswers));
    } catch (error) { return cbtRouteError(res, error); }
  });

  app.post("/api/cbt/attempts/:attemptId/submit", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!cbtRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadCbtStudentActor(uid);
      requireCbtRolePermission(actor, "cbt.tab.student-exam");
      requireCbtRolePermission(actor, "cbt.action.submit-exam");
      return res.json(await submitSupabaseCbtAttempt(actor.tenantId, actor.uid, req.params.attemptId, req.body?.expectedAnswers));
    } catch (error) { return cbtRouteError(res, error); }
  });

  app.get("/api/healthcare/snapshot", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!healthcareRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadHealthcareActor(uid);
      return res.json(await getSupabaseHealthcareSnapshot(actor.tenantId, actor.healthcareAccess));
    } catch (error) { return healthcareRouteError(res, error); }
  });

  app.post("/api/healthcare/records", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!healthcareRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadHealthcareActor(uid);
      requireHealthcarePermission(actor, "healthcare.action.manage-records");
      requireHealthcarePermission(actor, "healthcare.field.medical-records");
      requireHealthcarePermission(actor, "healthcare.field.student-identifiers");
      return res.status(201).json(await saveSupabaseHealthcareRecord(actor.tenantId, actor.uid, req.body));
    } catch (error) { return healthcareRouteError(res, error); }
  });

  app.post("/api/healthcare/visits", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!healthcareRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadHealthcareActor(uid);
      requireHealthcarePermission(actor, "healthcare.action.create-visit");
      requireHealthcarePermission(actor, "healthcare.field.visit-details");
      requireHealthcarePermission(actor, "healthcare.field.student-identifiers");
      return res.status(201).json(await createSupabaseHealthcareVisit(actor.tenantId, actor.uid, req.body));
    } catch (error) { return healthcareRouteError(res, error); }
  });

  app.post("/api/healthcare/medicines", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!healthcareRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadHealthcareActor(uid);
      requireHealthcarePermission(actor, "healthcare.action.manage-medicines");
      requireHealthcarePermission(actor, "healthcare.field.medicine-inventory");
      return res.status(201).json(await createSupabaseHealthcareMedicine(actor.tenantId, actor.uid, req.body));
    } catch (error) { return healthcareRouteError(res, error); }
  });

  app.post("/api/healthcare/stock-adjustments", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!healthcareRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadHealthcareActor(uid);
      requireHealthcarePermission(actor, "healthcare.action.adjust-stock");
      requireHealthcarePermission(actor, "healthcare.field.medicine-inventory");
      requireHealthcarePermission(actor, "healthcare.field.stock-movements");
      return res.status(201).json(await adjustSupabaseHealthcareStock(actor.tenantId, actor.uid, req.body));
    } catch (error) { return healthcareRouteError(res, error); }
  });

  app.post("/api/healthcare/growth-assessments", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!healthcareRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadHealthcareActor(uid);
      requireHealthcarePermission(actor, "healthcare.tab.growth-assessments");
      requireHealthcarePermission(actor, "healthcare.action.record-growth-assessment");
      requireHealthcarePermission(actor, "healthcare.field.growth-assessments");
      requireHealthcarePermission(actor, "healthcare.field.student-identifiers");
      return res.status(201).json(await createSupabaseHealthcareGrowthAssessment(actor.tenantId, actor.uid, req.body));
    } catch (error) { return healthcareRouteError(res, error); }
  });

  app.post("/api/healthcare/dental-assessments", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!healthcareRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadHealthcareActor(uid);
      requireHealthcarePermission(actor, "healthcare.tab.dental-assessments");
      requireHealthcarePermission(actor, "healthcare.action.record-dental-assessment");
      requireHealthcarePermission(actor, "healthcare.field.dental-assessments");
      requireHealthcarePermission(actor, "healthcare.field.student-identifiers");
      return res.status(201).json(await createSupabaseHealthcareDentalAssessment(actor.tenantId, actor.uid, req.body));
    } catch (error) { return healthcareRouteError(res, error); }
  });

  app.post("/api/healthcare/legacy/import", requireAuth, (_req, res) => {
    return res.status(410).json({
      code: "LEGACY_ARCHIVE_IMPORT_REMOVED",
      error: "Impor arsip lama telah dihentikan. Buat data awal langsung melalui modul ERP.",
    });
  });

  app.get("/api/ga/kitchen", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!generalAffairsRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const actor = await loadGeneralAffairsActor(String((req as any).user?.uid || ""));
      requireGeneralAffairsPermission(actor, "ga.tab.kitchen");
      return res.json(await getGaKitchenSnapshot(actor.tenantId));
    } catch (error) { return generalAffairsRouteError(res, error); }
  });

  app.get("/api/ga/kitchen/transfer-candidates", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!generalAffairsRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const actor = await loadGeneralAffairsActor(String((req as any).user?.uid || ""));
      for (const permission of ["ga.tab.kitchen", "ga.action.manage-kitchen", "ga.tab.inventory", "ga.action.manage-inventory"] as RolePermissionId[])
        requireGeneralAffairsPermission(actor, permission);
      return res.json({ records: await listKitchenTransferCandidates(actor.tenantId) });
    } catch (error) { return generalAffairsRouteError(res, error); }
  });

  app.post("/api/ga/kitchen", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!generalAffairsRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const actor = await loadGeneralAffairsActor(String((req as any).user?.uid || ""));
      const action = String(req.body?.payload?.action || "");
      if (action === "stock-transfer") {
        for (const permission of ["ga.tab.kitchen", "ga.action.manage-kitchen", "ga.tab.inventory", "ga.action.manage-inventory"] as RolePermissionId[])
          requireGeneralAffairsPermission(actor, permission);
        if (req.body?.payload?.classification !== "kitchen-consumable")
          return res.status(400).json({ error: "Konfirmasikan bahwa barang merupakan bahan habis pakai dapur." });
        return res.json(await transferGaInventoryToKitchen(actor.tenantId, actor.uid, req.body.payload.itemId, req.body.requestId, req.body.payload.categoryId));
      }
      if (action === "stock-create" || action === "stock-adjust") {
        requireGeneralAffairsPermission(actor, "ga.tab.kitchen");
        requireGeneralAffairsPermission(actor, "ga.action.manage-kitchen");
        const payload = req.body.payload;
        const item = { ...payload.item, clientRequestId: req.body.requestId };
        if (action === "stock-create") {
          if (item.action !== "create") return res.status(400).json({ error: "Tindakan bahan tidak valid." });
          return res.json(await manageSupabaseGeneralAffairsInventory(actor.tenantId, actor.uid, item, "kitchen"));
        } else {
          await adjustSupabaseGeneralAffairsStock(actor.tenantId, actor.uid, item, "kitchen");
        }
        return res.json({ ok: true });
      }
      const permissions: Record<string, RolePermissionId> = { recipe: "ga.action.manage-kitchen", archive: "ga.action.manage-kitchen", plan: "ga.action.plan-kitchen",
        cancel: "ga.action.plan-kitchen", produce: "ga.action.produce-kitchen", "produce-actual": "ga.action.produce-kitchen" };
      const permission = permissions[String(req.body?.payload?.action || "")];
      if (!permission) return res.status(400).json({ error: "Tindakan dapur tidak valid." });
      requireGeneralAffairsPermission(actor, "ga.tab.kitchen");
      requireGeneralAffairsPermission(actor, permission);
      if (action === "produce" || action === "produce-actual") requireGeneralAffairsPermission(actor, "ga.action.adjust-stock");
      return res.json(await mutateGaKitchen(actor.tenantId, actor.uid, actor.role, req.body.requestId, req.body.payload));
    } catch (error) { return generalAffairsRouteError(res, error); }
  });

  app.get("/api/ga/procurement", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!generalAffairsRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const actor = await loadGeneralAffairsActor(String((req as any).user?.uid || ""));
      requireGeneralAffairsPermission(actor, "ga.tab.procurement");
      const prices = isRolePermissionAllowed(actor.role as UserRole, "ga.field.procurement-prices", actor.modulePermissions);
      return res.json(await getGaProcurementSnapshot(actor.tenantId, actor.uid, actor.role, prices));
    } catch (error) { return generalAffairsRouteError(res, error); }
  });

  app.post("/api/ga/procurement", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!generalAffairsRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const actor = await loadGeneralAffairsActor(String((req as any).user?.uid || ""));
      const permissions: Record<string, string> = { create: "ga.action.request-procurement",
        approve: "ga.action.review-procurement", reject: "ga.action.review-procurement",
        issue: "ga.action.issue-procurement", receive: "ga.action.receive-procurement", cancel: "ga.action.review-procurement" };
      const permission = permissions[String(req.body?.payload?.action || "")];
      if (!permission) return res.status(400).json({ error: "Tindakan pengadaan tidak valid." });
      requireGeneralAffairsPermission(actor, "ga.tab.procurement");
      requireGeneralAffairsPermission(actor, permission as RolePermissionId);
      if (["approve", "reject"].includes(req.body.payload.action)) requireGeneralAffairsPermission(actor, "ga.field.procurement-prices");
      if (req.body.payload.action === "receive") requireGeneralAffairsPermission(actor, "ga.action.adjust-stock");
      return res.json(await mutateGaProcurement(actor.tenantId, actor.uid, actor.role, req.body.requestId, req.body.payload));
    } catch (error) { return generalAffairsRouteError(res, error); }
  });

  app.post("/api/ga/procurement/suppliers", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!generalAffairsRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      const gaActor = await loadGeneralAffairsActor(uid);
      requireGeneralAffairsPermission(gaActor, "ga.action.review-procurement");
      requireGeneralAffairsPermission(gaActor, "ga.field.procurement-prices");
      const actor = await loadAccountingActor(uid);
      accountingPermission(actor, "erp.action.manage-accounting");
      accountingPermission(actor, "erp.field.accounting-amounts");
      const payload = { action: "create_supplier", entityId: req.body?.entityId, code: req.body?.code, name: req.body?.name };
      return res.json(await mutateAccountingPayable(actor, payload, req.body?.requestId));
    } catch (error) {
      if (error instanceof AccountingError) return res.status(error.status).json({ error: error.message });
      return generalAffairsRouteError(res, error);
    }
  });

  app.get("/api/ga/fleet", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!generalAffairsRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadGeneralAffairsActor(uid);
      requireGeneralAffairsPermission(actor, "ga.tab.fleet");
      return res.json(projectFleetSnapshot(await getSupabaseFleetSnapshot(actor.tenantId),
        actor.role as UserRole, actor.modulePermissions));
    } catch (error) { return generalAffairsRouteError(res, error); }
  });

  app.post("/api/ga/fleet", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!generalAffairsRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadGeneralAffairsActor(uid);
      requireGeneralAffairsPermission(actor, "ga.tab.fleet");
      requireGeneralAffairsPermission(actor, req.body?.action === "opname" ? "ga.action.inspect-fleet" : "ga.action.manage-fleet");
      return res.status(201).json(await manageSupabaseFleetAsset(actor.tenantId, actor.uid, req.body));
    } catch (error) { return generalAffairsRouteError(res, error); }
  });

  app.get("/api/ga/fleet/trips", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!generalAffairsRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const actor = await loadGeneralAffairsActor(String((req as any).user?.uid || ""));
      requireGeneralAffairsPermission(actor, "ga.tab.fleet");
      const raw = req.query.offset ?? "0";
      if (typeof raw !== "string" || !/^\d{1,6}$/.test(raw)) return res.status(400).json({ error: "Halaman tidak valid." });
      return res.json(await getFleetTrips(actor.tenantId, Number(raw)));
    } catch (error) { return generalAffairsRouteError(res, error); }
  });

  app.get("/api/ga/fleet/drivers", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!generalAffairsRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const actor = await loadGeneralAffairsActor(String((req as any).user?.uid || ""));
      requireGeneralAffairsPermission(actor, "ga.tab.fleet");
      requireGeneralAffairsPermission(actor, "ga.action.record-fleet-trip");
      return res.json(await findFleetDrivers(actor.tenantId, req.query.q));
    } catch (error) { return generalAffairsRouteError(res, error); }
  });

  app.post("/api/ga/fleet/trips", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!generalAffairsRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const actor = await loadGeneralAffairsActor(String((req as any).user?.uid || ""));
      requireGeneralAffairsPermission(actor, "ga.tab.fleet");
      requireGeneralAffairsPermission(actor, "ga.action.record-fleet-trip");
      return res.status(201).json(await recordFleetTrip(actor.tenantId, actor.uid, req.body?.requestId, req.body?.payload));
    } catch (error) { return generalAffairsRouteError(res, error); }
  });

  app.get("/api/ga/maintenance", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!generalAffairsRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const scope = req.query.scope;
      if (scope !== "facilities" && scope !== "fleet") return res.status(400).json({ error: "Bagian aset tidak valid." });
      const raw = req.query.offset ?? "0";
      if (typeof raw !== "string" || !/^\d{1,6}$/.test(raw)) return res.status(400).json({ error: "Halaman tidak valid." });
      const actor = await loadGeneralAffairsActor(String((req as any).user?.uid || ""));
      requireGeneralAffairsPermission(actor, scope === "fleet" ? "ga.tab.fleet" : "ga.tab.facilities");
      return res.json(await listAssetMaintenance(actor.tenantId, actor.uid, scope, Number(raw)));
    } catch (error) { return generalAffairsRouteError(res, error); }
  });

  app.post("/api/ga/maintenance", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!generalAffairsRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const scope = req.body?.scope;
      if (scope !== "facilities" && scope !== "fleet") return res.status(400).json({ error: "Bagian aset tidak valid." });
      const actor = await loadGeneralAffairsActor(String((req as any).user?.uid || ""));
      requireGeneralAffairsPermission(actor, scope === "fleet" ? "ga.tab.fleet" : "ga.tab.facilities");
      requireGeneralAffairsPermission(actor, scope === "fleet" ? "ga.action.record-fleet-maintenance" : "ga.action.record-asset-maintenance");
      return res.status(201).json(await recordAssetMaintenance(actor.tenantId, actor.uid, scope, req.body?.requestId, req.body?.payload));
    } catch (error) { return generalAffairsRouteError(res, error); }
  });

  app.get("/api/ga/assets-snapshot", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!generalAffairsRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadGeneralAffairsActor(uid);
      const access = getGeneralAffairsReadAccess(actor.role as UserRole, actor.modulePermissions);
      if (!access.facilities && !access.inventory) {
        throw new SupabaseGeneralAffairsError(403, "Akses daftar aset dan stok tidak diberikan kepada akun ini.");
      }
      return res.json(projectGeneralAffairsSnapshot(
        await getSupabaseGeneralAffairsSnapshot(actor.tenantId, access.inventory && access.inventoryMovements),
        access,
      ));
    } catch (error) { return generalAffairsRouteError(res, error); }
  });

  app.post("/api/ga/assets", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!generalAffairsRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadGeneralAffairsActor(uid);
      const action = String(req.body?.action || "");
      if (action === "opname") requireGeneralAffairsPermission(actor, "ga.action.record-opname");
      else if (action === "dispose") requireGeneralAffairsPermission(actor, "ga.action.dispose-assets");
      else requireGeneralAffairsPermission(actor, "ga.action.manage-assets");
      if (Object.hasOwn(req.body || {}, "acquisitionValue") || Object.hasOwn(req.body || {}, "acquiredOn")) {
        requireGeneralAffairsPermission(actor, "ga.field.asset-values");
      }
      if (Object.hasOwn(req.body || {}, "custodian")) requireGeneralAffairsPermission(actor, "ga.field.asset-custodian");
      return res.status(201).json(await manageSupabaseGeneralAffairsFacility(actor.tenantId, actor.uid, req.body));
    } catch (error) { return generalAffairsRouteError(res, error); }
  });

  app.post("/api/ga/inventory", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!generalAffairsRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadGeneralAffairsActor(uid);
      if (req.body?.action === "archive") requireGeneralAffairsPermission(actor, "ga.action.archive-inventory");
      else requireGeneralAffairsPermission(actor, "ga.action.manage-inventory");
      if (Object.hasOwn(req.body || {}, "unitCost")) requireGeneralAffairsPermission(actor, "ga.field.inventory-costs");
      return res.status(201).json(await manageSupabaseGeneralAffairsInventory(actor.tenantId, actor.uid, req.body));
    } catch (error) { return generalAffairsRouteError(res, error); }
  });

  app.post("/api/ga/stock-adjustments", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!generalAffairsRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadGeneralAffairsActor(uid);
      requireGeneralAffairsPermission(actor, "ga.action.adjust-stock");
      return res.status(201).json(await adjustSupabaseGeneralAffairsStock(actor.tenantId, actor.uid, req.body));
    } catch (error) { return generalAffairsRouteError(res, error); }
  });

  app.post("/api/ga/legacy/import", requireAuth, (_req, res) => {
    return res.status(410).json({
      code: "LEGACY_ARCHIVE_IMPORT_REMOVED",
      error: "Impor arsip lama telah dihentikan. Buat data awal langsung melalui modul ERP.",
    });
  });

  app.get("/api/cooperative/snapshot", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!cooperativeRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadCooperativeActor(uid);
      const access = getCooperativeReadAccess(actor.role as UserRole, actor.modulePermissions);
      const snapshot = await getSupabaseCooperativeSnapshot(actor.tenantId);
      return res.json(projectCooperativeSnapshot(snapshot, access));
    } catch (error) { return cooperativeRouteError(res, error); }
  });
  app.post("/api/cooperative/legacy/catalog-import", requireAuth, (_req, res) => {
    return res.status(410).json({
      code: "LEGACY_ARCHIVE_IMPORT_REMOVED",
      error: "Impor arsip lama telah dihentikan. Buat data awal langsung melalui modul ERP.",
    });
  });
  app.post("/api/cooperative/legacy/financial-import/preview", requireAuth, (_req, res) => {
    return res.status(410).json({
      code: "LEGACY_ARCHIVE_IMPORT_REMOVED",
      error: "Impor arsip lama telah dihentikan. Buat data awal langsung melalui modul ERP.",
    });
  });
  app.post("/api/cooperative/legacy/financial-import/apply", requireAuth, (_req, res) => {
    return res.status(410).json({
      code: "LEGACY_ARCHIVE_IMPORT_REMOVED",
      error: "Impor arsip lama telah dihentikan. Buat data awal langsung melalui modul ERP.",
    });
  });
  app.post("/api/cooperative/products", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!cooperativeRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadCooperativeActor(uid);
      const item = req.body || {};
      const action = String(item.action || "");
      if (action === "create") requireCooperativePermission(actor, "cooperative.action.create-product");
      else if (action === "archive") requireCooperativePermission(actor, "cooperative.action.archive-product");
      else requireCooperativePermission(actor, "cooperative.action.update-product");
      if (Object.hasOwn(item, "costPrice")) requireCooperativePermission(actor, "cooperative.field.product-costs");
      if (Object.hasOwn(item, "unitPrice")) requireCooperativePermission(actor, "cooperative.field.product-prices");
      return res.status(201).json(await manageSupabaseCooperativeProduct(actor.tenantId, actor.uid, item));
    } catch (error) { return cooperativeRouteError(res, error); }
  });
  app.post("/api/cooperative/stock-adjustments", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!cooperativeRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadCooperativeActor(uid);
      requireCooperativePermission(actor, "cooperative.action.adjust-stock");
      return res.status(201).json(await adjustSupabaseCooperativeStock(actor.tenantId, actor.uid, req.body || {}));
    } catch (error) { return cooperativeRouteError(res, error); }
  });
  app.post("/api/cooperative/suppliers", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!cooperativeRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadCooperativeActor(uid);
      const item = req.body || {};
      const action = String(item.action || "");
      if (action === "create") requireCooperativePermission(actor, "cooperative.action.create-supplier");
      else if (action === "deactivate") requireCooperativePermission(actor, "cooperative.action.deactivate-supplier");
      else requireCooperativePermission(actor, "cooperative.action.update-supplier");
      if (Object.hasOwn(item, "contact")) requireCooperativePermission(actor, "cooperative.field.supplier-contact");
      if (Object.hasOwn(item, "pic")) requireCooperativePermission(actor, "cooperative.field.supplier-pic");
      return res.status(201).json(await manageSupabaseCooperativeSupplier(actor.tenantId, actor.uid, item));
    } catch (error) { return cooperativeRouteError(res, error); }
  });
  app.patch("/api/cooperative/wallets/:walletId/policy", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!cooperativeRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadCooperativeActor(uid);
      requireCooperativePermission(actor, "cooperative.action.manage-wallet-policy");
      return res.json(await setSupabaseCooperativeWalletPolicy(actor.tenantId, actor.uid, { ...(req.body || {}), walletId: req.params.walletId }));
    } catch (error) { return cooperativeRouteError(res, error); }
  });
  app.post("/api/cooperative/wallets/:walletId/top-ups", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!cooperativeRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadCooperativeActor(uid);
      requireCooperativePermission(actor, "cooperative.action.top-up-wallet");
      if (!resolveUserModulePermissions(actor.role, actor.modulePermissions).finance) {
        throw new SupabaseCooperativeError(403, "Akses modul Keuangan diperlukan untuk mencatat pengisian saldo.");
      }
      return res.status(201).json(await topUpSupabaseCooperativeWallet(actor.tenantId, actor.uid, { ...(req.body || {}), walletId: req.params.walletId }));
    } catch (error) { return cooperativeRouteError(res, error); }
  });
  app.post("/api/cooperative/sales", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!cooperativeRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadCooperativeActor(uid);
      requireCooperativePermission(actor, "cooperative.action.process-sale");
      return res.status(201).json(await checkoutSupabaseCooperativeSale(actor.tenantId, actor.uid, req.body || {}));
    } catch (error) { return cooperativeRouteError(res, error); }
  });

  app.get("/api/public/marketplace/catalog", limitExpensiveRead, async (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!marketplaceRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const tenantId = await getPublishedPublicMarketplaceTenant();
      if (!tenantId) return res.status(404).json({ error: "Etalase publik belum tersedia." });
      return res.json({ products: await getSupabasePublicMarketplaceCatalog(tenantId) });
    } catch (error) { return marketplaceRouteError(res, error); }
  });
  app.post("/api/public/marketplace/visits", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!marketplaceRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    const clientKey = String(req.ip || req.socket.remoteAddress || "unknown");
    if (!consumePublicMarketplaceRateLimit(clientKey, "visit")) {
      res.setHeader("Retry-After", "900");
      return res.status(429).json({ error: "Permintaan etalase terlalu sering. Coba kembali nanti." });
    }
    try {
      const tenantId = await getPublishedPublicMarketplaceTenant();
      if (!tenantId) return res.status(404).json({ error: "Etalase publik belum tersedia." });
      return res.json(await recordSupabasePublicMarketplaceVisit(tenantId, String(req.body?.sessionId || "")));
    } catch (error) { return marketplaceRouteError(res, error); }
  });
  app.post("/api/public/marketplace/order-requests", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!marketplaceRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    const clientKey = String(req.ip || req.socket.remoteAddress || "unknown");
    if (!consumePublicMarketplaceRateLimit(clientKey, "request")) {
      res.setHeader("Retry-After", "900");
      return res.status(429).json({ error: "Batas permintaan sementara tercapai. Coba kembali 15 menit lagi." });
    }
    try {
      const tenantId = await getPublishedPublicMarketplaceTenant();
      if (!tenantId) return res.status(404).json({ error: "Etalase publik belum tersedia." });
      return res.status(201).json(await createSupabasePublicMarketplaceOrderRequest(tenantId, req.body || {}));
    } catch (error) { return marketplaceRouteError(res, error); }
  });

  app.get("/api/marketplace/snapshot", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!marketplaceRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMarketplaceActor(uid);
      const view = String(req.query.view || "storefront");
      if (!["storefront", "orders", "inventory", "analytics"].includes(view)) throw new SupabaseMarketplaceError(400, "Bagian Marketplace tidak valid.");
      requireMarketplacePermission(actor, `marketplace.tab.${view}` as RolePermissionId);
      const access = getMarketplaceReadAccess(actor.role as UserRole, actor.modulePermissions);
      return res.json(projectMarketplaceSnapshot(await getSupabaseMarketplaceSnapshot(actor.tenantId, view), access, view,
        undefined, actor.tenantTimeZone));
    } catch (error) { return marketplaceRouteError(res, error); }
  });
  app.post("/api/marketplace/products", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!marketplaceRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMarketplaceActor(uid);
      requireMarketplacePermission(actor, "marketplace.action.manage-products");
      return res.status(201).json(await manageSupabaseMarketplaceProduct(actor.tenantId, actor.uid, req.body));
    } catch (error) { return marketplaceRouteError(res, error); }
  });
  app.post("/api/marketplace/stock-adjustments", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!marketplaceRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMarketplaceActor(uid);
      requireMarketplacePermission(actor, "marketplace.action.adjust-stock");
      return res.status(201).json(await adjustSupabaseMarketplaceStock(actor.tenantId, actor.uid, req.body));
    } catch (error) { return marketplaceRouteError(res, error); }
  });
  app.post("/api/marketplace/orders", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!marketplaceRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMarketplaceActor(uid);
      requireMarketplacePermission(actor, "marketplace.action.create-order");
      return res.status(201).json(await createSupabaseMarketplaceOrder(actor.tenantId, actor.uid, req.body));
    } catch (error) { return marketplaceRouteError(res, error); }
  });
  app.post("/api/marketplace/public-order-requests/:requestId/accept", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!marketplaceRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMarketplaceActor(uid);
      requireMarketplacePermission(actor, "marketplace.action.create-order");
      requireMarketplacePermission(actor, "marketplace.field.order-identities");
      requireMarketplacePermission(actor, "marketplace.field.order-items");
      return res.json(await acceptSupabasePublicMarketplaceOrderRequest(actor.tenantId, actor.uid, req.params.requestId, String(req.body?.clientRequestId || "")));
    } catch (error) { return marketplaceRouteError(res, error); }
  });
  app.post("/api/marketplace/public-order-requests/:requestId/decline", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!marketplaceRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMarketplaceActor(uid);
      requireMarketplacePermission(actor, "marketplace.action.transition-order");
      requireMarketplacePermission(actor, "marketplace.field.order-identities");
      return res.json(await declineSupabasePublicMarketplaceOrderRequest(actor.tenantId, actor.uid, req.params.requestId));
    } catch (error) { return marketplaceRouteError(res, error); }
  });
  app.patch("/api/marketplace/orders/:orderId/status", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!marketplaceRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMarketplaceActor(uid);
      requireMarketplacePermission(actor, "marketplace.action.transition-order");
      return res.json(await transitionSupabaseMarketplaceOrder(actor.tenantId, actor.uid, req.params.orderId, String(req.body?.status || ""), String(req.body?.clientRequestId || "")));
    } catch (error) { return marketplaceRouteError(res, error); }
  });
  app.post("/api/marketplace/legacy/import", requireAuth, (_req, res) => {
    return res.status(410).json({
      code: "LEGACY_ARCHIVE_IMPORT_REMOVED",
      error: "Impor arsip lama telah dihentikan. Buat data awal langsung melalui modul ERP.",
    });
  });

  app.get("/api/facility-bookings", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!facilityBookingsRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadFacilityBookingActor(uid);
      return res.json(await getSupabaseFacilityBookings(actor.tenantId));
    } catch (error) { return facilityBookingRouteError(res, error); }
  });
  app.post("/api/facility-bookings", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!facilityBookingsRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadFacilityBookingActor(uid);
      return res.status(201).json(await manageSupabaseFacilityBooking(actor.tenantId, actor.uid, req.body));
    } catch (error) { return facilityBookingRouteError(res, error); }
  });
  app.post("/api/facility-bookings/legacy/import", requireAuth, (_req, res) => {
    return res.status(410).json({
      code: "LEGACY_ARCHIVE_IMPORT_REMOVED",
      error: "Impor arsip lama telah dihentikan. Buat data awal langsung melalui modul ERP.",
    });
  });

  app.get("/api/donation/snapshot", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!donationRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadDonationActor(uid);
      const access = getDonationReadAccess(actor.role as UserRole, actor.modulePermissions);
      if (!Object.values(access).some(Boolean)) throw new SupabaseDonationError(403, "Akses ke bagian Donasi & Wakaf tidak diberikan kepada akun ini.");
      return res.json(projectDonationSnapshot(await getSupabaseDonationSnapshot(actor.tenantId), access));
    } catch (error) { return donationRouteError(res, error); }
  });
  app.post("/api/donation/campaigns", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!donationRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadDonationActor(uid);
      requireDonationPermission(actor, "donation.action.manage-campaigns");
      return res.status(201).json(await manageSupabaseDonationCampaign(actor.tenantId, actor.uid, req.body));
    } catch (error) { return donationRouteError(res, error); }
  });
  app.post("/api/donation/donors", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!donationRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadDonationActor(uid);
      requireDonationPermission(actor, "donation.action.manage-donors");
      if (Object.hasOwn(req.body || {}, "email") || Object.hasOwn(req.body || {}, "phone") || Object.hasOwn(req.body || {}, "notes")) {
        requireDonationPermission(actor, "donation.field.donor-contact");
      }
      return res.status(201).json(await manageSupabaseDonationDonor(actor.tenantId, actor.uid, req.body));
    } catch (error) { return donationRouteError(res, error); }
  });
  app.post("/api/donation/waqf-assets", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!donationRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadDonationActor(uid);
      requireDonationPermission(actor, "donation.action.manage-waqf-assets");
      return res.status(201).json(await manageSupabaseWaqfAsset(actor.tenantId, actor.uid, req.body));
    } catch (error) { return donationRouteError(res, error); }
  });
  app.post("/api/donation/transactions", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!donationRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadDonationActor(uid);
      requireDonationPermission(actor, "donation.action.record-transactions");
      const donorIdProvided = Object.hasOwn(req.body || {}, "donorId") && Boolean(String(req.body?.donorId || "").trim());
      const donorName = String(req.body?.donorName || "").trim();
      if (donorIdProvided || (donorName && donorName !== "Donatur anonim")) {
        requireDonationPermission(actor, "donation.field.donor-identities");
      }
      if (Object.hasOwn(req.body || {}, "referenceNote") && String(req.body?.referenceNote || "").trim()) {
        requireDonationPermission(actor, "donation.field.transaction-notes");
      }
      return res.status(201).json(await recordSupabaseDonation(actor.tenantId, actor.uid, req.body));
    } catch (error) { return donationRouteError(res, error); }
  });
  app.patch("/api/donation/transactions/:donationId/void", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!donationRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadDonationActor(uid);
      requireDonationPermission(actor, "donation.action.void-transactions");
      return res.json(await voidSupabaseDonation(actor.tenantId, actor.uid, req.params.donationId, String(req.body?.reason || ""), String(req.body?.clientRequestId || "")));
    } catch (error) { return donationRouteError(res, error); }
  });

  app.get("/api/lms/snapshot", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!lmsRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadLmsActor(uid);
      if (!hasLmsWorkspaceAccess(actor.role, actor.modulePermissions)) {
        return res.status(403).json({ error: "Akses ke seluruh bagian LMS tidak diberikan kepada akun Anda." });
      }
      const snapshot = await getSupabaseLmsSnapshot(actor.tenantId, actor.uid, actor.role, actor.linkedSantriId);
      return res.json(projectLmsSnapshotForPermissions(snapshot, actor.role, actor.modulePermissions));
    } catch (error) { return lmsRouteError(res, error); }
  });

  app.post("/api/lms/legacy/import", requireAuth, (_req, res) => {
    return res.status(410).json({
      code: "LEGACY_ARCHIVE_IMPORT_REMOVED",
      error: "Impor arsip lama telah dihentikan. Buat data awal langsung melalui modul ERP.",
    });
  });

  app.get("/api/lms/enrollment-history", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!lmsRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const actor = await loadLmsActor(String((req as any).user?.uid || ""));
      if (!["Admin", "SuperAdmin"].includes(actor.role)
        || !["lms.tab.courses", "lms.action.manage-enrollments", "lms.field.student-roster"].every(
          id => isRolePermissionAllowed(actor.role as UserRole, id, actor.modulePermissions))) {
        return res.status(403).json({ error: "Akses riwayat pendaftaran ditolak." });
      }
      return res.json(await getLmsEnrollmentHistory(actor.tenantId, req.query.courseId, req.query.offset ?? "0"));
    } catch (error) { return lmsRouteError(res, error); }
  });

  app.post("/api/lms/catalog/:action", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!lmsRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadLmsActor(uid);
      const permissionByAction: Record<string, string> = {
        category: "lms.action.manage-categories",
        course: "lms.action.manage-courses",
        module: "lms.action.manage-content",
        material: "lms.action.manage-content",
        assignment: "lms.action.manage-assignments",
        enroll: "lms.action.manage-enrollments",
        "enroll-class": "lms.action.manage-enrollments",
        "class-rule": "lms.action.manage-enrollments",
        "enrollment-status": "lms.action.manage-enrollments",
        "instructor-link": "lms.action.manage-courses",
      };
      const tabByAction: Record<string, string> = {
        category: "lms.tab.categories",
        course: "lms.tab.courses",
        module: "lms.tab.courses",
        material: "lms.tab.courses",
        assignment: "lms.tab.assessments",
        enroll: "lms.tab.courses",
        "enroll-class": "lms.tab.courses",
        "class-rule": "lms.tab.courses",
        "enrollment-status": "lms.tab.courses",
        "instructor-link": "lms.tab.courses",
      };
      const permission = permissionByAction[req.params.action];
      const tabPermission = tabByAction[req.params.action];
      if (!permission || !tabPermission
        || !isRolePermissionAllowed(actor.role as UserRole, tabPermission, actor.modulePermissions)
        || !isRolePermissionAllowed(actor.role as UserRole, permission, actor.modulePermissions)
        || (["enroll","enroll-class","class-rule","enrollment-status"].includes(req.params.action) && !isRolePermissionAllowed(actor.role as UserRole, "lms.field.student-roster", actor.modulePermissions))
        || (["enroll-class","class-rule","enrollment-status"].includes(req.params.action) && !["Admin","SuperAdmin"].includes(actor.role))) {
        return res.status(403).json({ error: "Akun ini tidak memiliki izin untuk mengelola bagian LMS tersebut." });
      }
      if (req.params.action === "instructor-link" && (!academicRuntimeEnabled || !["Admin","SuperAdmin"].includes(actor.role)
        || !isRolePermissionAllowed(actor.role as UserRole, "academic.tab.schedule", actor.modulePermissions))) {
        return res.status(403).json({ error: "Akses jadwal Akademik dan pengelolaan kursus diperlukan." });
      }
      const result = await manageSupabaseLmsCatalog(actor.tenantId, actor.uid, req.params.action, req.body?.item);
      return res.status(["enroll-class","class-rule","instructor-link"].includes(req.params.action) || result?.alreadyApplied ? 200 : 201).json(result);
    } catch (error) { return lmsRouteError(res, error); }
  });

  app.post("/api/lms/progress", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!lmsRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadLmsActor(uid);
      if (!isRolePermissionAllowed(actor.role as UserRole, "lms.tab.courses", actor.modulePermissions)
        || !isRolePermissionAllowed(actor.role as UserRole, "lms.action.track-progress", actor.modulePermissions)) {
        return res.status(403).json({ error: "Pencatatan progres materi hanya tersedia untuk akun Santri." });
      }
      return res.json(await saveSupabaseLmsProgress(actor.tenantId, actor.uid, req.body));
    } catch (error) { return lmsRouteError(res, error); }
  });

  app.post("/api/lms/learning-records", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!lmsRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadLmsActor(uid);
      const learningRecordPermission = req.body?.kind === "note"
        ? "lms.action.save-private-note"
        : req.body?.kind === "comment" ? "lms.action.comment-material" : "";
      if (!learningRecordPermission
        || !isRolePermissionAllowed(actor.role as UserRole, "lms.tab.courses", actor.modulePermissions)
        || !isRolePermissionAllowed(actor.role as UserRole, learningRecordPermission, actor.modulePermissions)) {
        return res.status(403).json({ error: "Catatan dan komentar materi hanya tersedia untuk akun Santri." });
      }
      const result = await addSupabaseLmsLearningRecord(actor.tenantId, actor.uid, req.body);
      return res.status(result?.alreadyApplied ? 200 : 201).json(result);
    } catch (error) { return lmsRouteError(res, error); }
  });

  app.post("/api/lms/assignments/:assignmentId/submissions", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!lmsRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadLmsActor(uid);
      if (!isRolePermissionAllowed(actor.role as UserRole, "lms.tab.assessments", actor.modulePermissions)
        || !isRolePermissionAllowed(actor.role as UserRole, "lms.action.submit-assignment", actor.modulePermissions)) {
        return res.status(403).json({ error: "Pengumpulan tugas hanya tersedia untuk akun Santri." });
      }
      const scope = req.body?.offlineScope;
      if (scope !== undefined && (!scope || scope.tenantId !== actor.tenantId || scope.actorId !== uid)) {
        return res.status(403).json({ error: "Akun atau pesantren antrean tidak sesuai." });
      }
      return res.status(201).json(await submitSupabaseLmsAssignment(actor.tenantId, actor.uid, req.params.assignmentId, req.body));
    } catch (error) { return lmsRouteError(res, error); }
  });

  app.patch("/api/lms/submissions/:submissionId/grade", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!lmsRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadLmsActor(uid);
      if (!isRolePermissionAllowed(actor.role as UserRole, "lms.tab.submissions", actor.modulePermissions)
        || !isRolePermissionAllowed(actor.role as UserRole, "lms.action.grade-submission", actor.modulePermissions)) {
        return res.status(403).json({ error: "Penilaian tugas hanya tersedia untuk pengajar dan Admin." });
      }
      return res.json(await gradeSupabaseLmsSubmission(actor.tenantId, actor.uid, req.params.submissionId, req.body));
    } catch (error) { return lmsRouteError(res, error); }
  });

  const loadLibraryActor = async (uid: string) => {
    const profile = await getUserProfile(uid);
    const tenantId = String(profile?.tenantId || "").trim();
    if (!profile || String(profile.status || "").toLowerCase() !== "active" || !tenantId) {
      throw new SupabaseLibraryError(403, "Profil aktif dengan tenant valid diperlukan.");
    }
    if (!resolveUserModulePermissions(profile.role, profile.modulePermissions).library) {
      throw new SupabaseLibraryError(403, "Akses modul Perpustakaan tidak diberikan kepada akun ini.");
    }
    if (!["Admin", "SuperAdmin", "Ustadz", "Santri"].includes(profile.role)) {
      throw new SupabaseLibraryError(403, "Role ini tidak memiliki akses ke modul Perpustakaan.");
    }
    return { ...profile, uid, tenantId };
  };
  const libraryRouteError = (res: express.Response, error: unknown) => {
    if (error instanceof IdentityUnavailableError) return res.status(503).json({ code: "SUPABASE_IDENTITY_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    if (error instanceof SupabaseLibraryError) return res.status(error.status).json({ error: error.message });
    if (error instanceof SupabaseLibraryAssetError) return res.status(error.status).json({ error: error.message });
    console.error("Supabase library endpoint failed:", error instanceof Error ? error.message : "unknown error");
    return res.status(503).json({ error: FEATURE_UNAVAILABLE_MESSAGE });
  };
  const requireLibraryRolePermission = (actor: { role: string; modulePermissions?: Record<string, boolean> | null }, permissionId: string) => {
    if (!isRolePermissionAllowed(actor.role as UserRole, permissionId, actor.modulePermissions)) {
      throw new SupabaseLibraryError(403, "Akun ini tidak memiliki izin untuk bagian atau tindakan Perpustakaan tersebut.");
    }
  };
  const loadLaundryActor = async (uid: string) => {
    const profile = await getUserProfile(uid);
    const tenantId = String(profile?.tenantId || "").trim();
    if (!profile || String(profile.status || "").toLowerCase() !== "active" || !tenantId) {
      throw new SupabaseLaundryError(403, "Profil aktif dengan tenant valid diperlukan.");
    }
    if (!resolveUserModulePermissions(profile.role, profile.modulePermissions).laundry) {
      throw new SupabaseLaundryError(403, "Akses modul Laundry tidak diberikan kepada akun ini.");
    }
    if (!["Admin", "SuperAdmin", "Pegawai"].includes(profile.role)) {
      throw new SupabaseLaundryError(403, "Akun ini tidak memiliki akses ke layanan Laundry.");
    }
    return { ...profile, uid, tenantId };
  };
  const laundryRuntimeEnabled = String(process.env.SUPABASE_LAUNDRY_RUNTIME_ENABLED || "").trim().toLowerCase() === "true";
  const laundryRouteError = (res: express.Response, error: unknown) => {
    if (error instanceof IdentityUnavailableError) return res.status(503).json({ error: FEATURE_UNAVAILABLE_MESSAGE });
    if (error instanceof SupabaseLaundryError) return res.status(error.status).json({ error: error.message });
    console.error("Supabase laundry endpoint failed:", error instanceof Error ? error.message : "unknown error");
    return res.status(503).json({ error: FEATURE_UNAVAILABLE_MESSAGE });
  };
  const requireLaundryPermission = (actor: { role: string; modulePermissions?: Record<string, boolean> | null }, permissionId: string) => {
    if (!hasLaundryPermission(actor, permissionId)) {
      throw new SupabaseLaundryError(403, "Akun ini tidak memiliki izin untuk bagian, tindakan, atau data Laundry tersebut.");
    }
  };
  const dashboardRuntimeEnabled = String(process.env.SUPABASE_DASHBOARD_RUNTIME_ENABLED || "").trim().toLowerCase() === "true";
  const dashboardRouteError = (res: express.Response, error: unknown, route: string) => {
    const safeRoute = route.replace(/[^A-Za-z0-9_./-]/g, "").slice(0, 96);
    if (error instanceof IdentityUnavailableError) {
      console.error("ERP4 dashboard identity unavailable", safeRoute);
      return res.status(503).json({ error: FEATURE_UNAVAILABLE_MESSAGE });
    }
    if (error instanceof SupabaseDashboardError) {
      if (error.status >= 500) {
        const code = typeof error.code === "string" && /^[A-Za-z0-9_.-]{1,32}$/.test(error.code) ? error.code : undefined;
        console.error("ERP4 dashboard data unavailable", JSON.stringify({ route: safeRoute, status: error.status, ...(code ? { code } : {}) }));
      }
      return res.status(error.status).json({ error: error.message });
    }
    console.error("ERP4 dashboard unexpected error", safeRoute, error instanceof Error ? error.name : "unknown");
    return res.status(503).json({ error: FEATURE_UNAVAILABLE_MESSAGE });
  };
  const loadDashboardActor = async (uid: string, surface: "dashboard" | "intelligence", view: IntelligenceView = "executive") => {
    const profile = await getUserProfile(uid);
    const tenantId = String(profile?.tenantId || "").trim();
    if (!profile || String(profile.status || "").toLowerCase() !== "active" || !tenantId) {
      throw new SupabaseDashboardError(403, "Profil aktif dengan tenant valid diperlukan.");
    }
    if (!["Admin", "SuperAdmin"].includes(profile.role)) {
      throw new SupabaseDashboardError(403, "Dashboard eksekutif hanya tersedia untuk Admin pesantren.");
    }
    const modulePermissions = resolveUserModulePermissions(profile.role, profile.modulePermissions);
    const requiredModule = surface === "intelligence" ? "intelligence" : "dashboard";
    if (!modulePermissions[requiredModule]) {
      throw new SupabaseDashboardError(403, surface === "intelligence"
        ? "Akses analitik tidak diberikan kepada akun ini."
        : "Akses dashboard tidak diberikan kepada akun ini.");
    }
    const access = getDashboardReadAccess(profile.role as UserRole, profile.modulePermissions, surface, view);
    if (!access.canView) {
      throw new SupabaseDashboardError(403, surface === "intelligence"
        ? "Bagian analitik ini tidak diberikan kepada akun Anda."
        : "Ringkasan utama tidak diberikan kepada akun Anda.");
    }
    return {
      uid,
      tenantId,
      access,
      permissions: {
        ppdb: modulePermissions.ppdb === true && (access.admissionsSummary || access.operationalSignals),
        "master-data": modulePermissions["master-data"] === true && access.studentSummary,
        finance: modulePermissions.finance === true && (access.financeSummary || access.operationalSignals),
      },
    };
  };

  app.get("/api/dashboard/layout", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!dashboardRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const actor = await loadDashboardActor(String((req as any).user?.uid || ""), "dashboard");
      const layout = await getDashboardLayout(actor.tenantId, actor.uid);
      if (process.env.ERP4_DASHBOARD_UAT_DIAGNOSTICS === "true") {
        console.error("ERP4 dashboard layout route ready", JSON.stringify({ trace: (req as any).dashboardLayoutDiagnosticTrace || 0,
          customizable: layout.customizable, status: res.statusCode }));
      }
      return res.json(layout);
    } catch (error) {
      if (process.env.ERP4_DASHBOARD_UAT_DIAGNOSTICS === "true") {
        const code = error && typeof error === "object" && "code" in error ? String((error as { code?: unknown }).code || "") : "";
        console.error("ERP4 dashboard layout route caught", JSON.stringify({ type: error instanceof Error ? error.name : "unknown", code: /^[A-Za-z0-9_.-]{1,32}$/.test(code) ? code : "none" }));
      }
      return dashboardRouteError(res, error, req.path);
    }
  });

  app.put("/api/dashboard/layout", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!dashboardRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (req.body?.userId !== uid) return res.status(403).json({ error: "Akun dashboard telah berubah." });
      const actor = await loadDashboardActor(uid, "dashboard");
      return res.json({ layout: await saveDashboardLayout(actor.tenantId, actor.uid, req.body?.layout) });
    } catch (error) { return dashboardRouteError(res, error, req.path); }
  });

  app.get("/api/dashboard/snapshot", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!dashboardRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const surfaceValue = String(req.query.surface || "dashboard").trim();
      if (surfaceValue !== "dashboard" && surfaceValue !== "intelligence") {
        return res.status(400).json({ error: "Jenis ringkasan tidak valid." });
      }
      const surface = surfaceValue as "dashboard" | "intelligence";
      const viewValue = surface === "intelligence" ? String(req.query.view || "executive").trim() : "executive";
      const intelligenceViews: readonly string[] = ["executive", "predictive", "tahfidz-ai", "warehouse", "knowledge"];
      if (surface === "intelligence" && !intelligenceViews.includes(viewValue)) {
        return res.status(400).json({ error: "Bagian analitik tidak valid." });
      }
      const actor = await loadDashboardActor(uid, surface, viewValue as IntelligenceView);
      if (req.query.export !== undefined && (req.query.export !== "1" || !actor.access.exportSummary)) {
        return res.status(403).json({ error: "Akses ekspor ringkasan tidak diberikan." });
      }
      const snapshot = await getSupabaseDashboardSnapshot(actor.tenantId, actor.uid, actor.permissions, req.query.period);
      return res.json(projectDashboardSnapshot(snapshot, actor.access));
    } catch (error) { return dashboardRouteError(res, error, req.path); }
  });

  const loadFinanceActor = async (uid: string) => {
    const profile = await getUserProfile(uid);
    const tenantId = String(profile?.tenantId || "").trim();
    if (!profile || String(profile.status || "").toLowerCase() !== "active" || !tenantId) {
      throw new SupabaseFinanceError(403, "Profil aktif dengan tenant valid diperlukan.");
    }
    if (!resolveUserModulePermissions(profile.role, profile.modulePermissions).finance) {
      throw new SupabaseFinanceError(403, "Akses modul keuangan tidak diberikan kepada akun ini.");
    }
    if (!["Admin", "SuperAdmin", "Ustadz", "Pegawai", "Walisantri"].includes(profile.role)) {
      throw new SupabaseFinanceError(403, "Role ini belum memiliki alur Finance Supabase.");
    }
    return { ...profile, uid, tenantId };
  };
  const requireFinanceRolePermission = (actor: { role: string; modulePermissions?: Record<string, boolean> | null }, permissionId: string) => {
    if (!isRolePermissionAllowed(actor.role as UserRole, permissionId, actor.modulePermissions)) {
      throw new SupabaseFinanceError(403, "Akun ini tidak memiliki izin untuk bagian atau tindakan Keuangan tersebut.");
    }
  };
  const loadFinanceBudgetActor = async (uid: string, view: ErpBudgetView = "budget") => {
    const actor = await loadFinanceActor(uid);
    if (!["Admin", "SuperAdmin"].includes(actor.role)) {
      throw new SupabaseFinanceBudgetError(403, "Anggaran hanya dapat dikelola Admin tenant.");
    }
    const modulePermissions = resolveUserModulePermissions(actor.role, actor.modulePermissions);
    if (!modulePermissions.erp || !modulePermissions.finance) {
      throw new SupabaseFinanceBudgetError(403, "Akses modul Keuangan dan Anggaran tidak diberikan kepada akun ini.");
    }
    const access = getFinanceBudgetReadAccess(actor.role as UserRole, actor.modulePermissions, view);
    if (!access.canView) throw new SupabaseFinanceBudgetError(403, "Bagian Keuangan dan Anggaran ini tidak diberikan kepada akun Anda.");
    return { ...actor, access };
  };
  const requireFinanceBudgetPermission = (actor: { role: string; modulePermissions?: Record<string, boolean> | null }, permissionId: string) => {
    if (!isRolePermissionAllowed(actor.role as UserRole, permissionId, actor.modulePermissions)) {
      throw new SupabaseFinanceBudgetError(403, "Akun ini tidak memiliki izin untuk tindakan Keuangan dan Anggaran tersebut.");
    }
  };
  const financeBudgetRouteError = (res: express.Response, error: unknown) => {
    if (error instanceof IdentityUnavailableError) return res.status(503).json({ error: FEATURE_UNAVAILABLE_MESSAGE });
    if (error instanceof SupabaseFinanceBudgetError) return res.status(error.status).json({ error: error.message });
    console.error("Supabase Finance budget endpoint failed:", error instanceof Error ? error.message : "unknown error");
    return res.status(503).json({ error: FEATURE_UNAVAILABLE_MESSAGE });
  };
  const loadEnterpriseUnitsActor = async (uid: string, view: EnterpriseView = "registry") => {
    const profile = await getUserProfile(uid);
    const tenantId = String(profile?.tenantId || "").trim();
    if (!profile || String(profile.status || "").toLowerCase() !== "active" || !tenantId) {
      throw new SupabaseEnterpriseUnitsError(403, "Profil aktif dengan tenant valid diperlukan.");
    }
    if (!["Admin", "SuperAdmin"].includes(profile.role)) {
      throw new SupabaseEnterpriseUnitsError(403, "Manajemen unit hanya tersedia untuk Admin tenant.");
    }
    if (!resolveUserModulePermissions(profile.role, profile.modulePermissions).enterprise) {
      throw new SupabaseEnterpriseUnitsError(403, "Akses modul Manajemen Multi-Unit tidak diberikan kepada akun ini.");
    }
    const access = getEnterpriseReadAccess(profile.role as UserRole, profile.modulePermissions, view);
    if (!access.canView) throw new SupabaseEnterpriseUnitsError(403, "Bagian Manajemen Multi-Unit ini tidak diberikan kepada akun Anda.");
    return { ...profile, uid, tenantId, access };
  };
  const requireEnterprisePermission = (actor: { role: string; modulePermissions?: Record<string, boolean> | null }, permissionId: string) => {
    if (!isRolePermissionAllowed(actor.role as UserRole, permissionId, actor.modulePermissions)) {
      throw new SupabaseEnterpriseUnitsError(403, "Akun ini tidak memiliki izin untuk data atau tindakan tersebut.");
    }
  };
  const loadEnterpriseUnitsMasterDataActor = async (uid: string, write = false) => {
    const actor = await loadEnterpriseUnitsActor(uid, "registry");
    if (!resolveUserModulePermissions(actor.role, actor.modulePermissions)["master-data"]) {
      throw new SupabaseEnterpriseUnitsError(403, "Akses modul Master Data tidak diberikan kepada akun ini.");
    }
    if (!("Admin" === actor.role || "SuperAdmin" === actor.role)) {
      throw new SupabaseEnterpriseUnitsError(403, "Pemetaan unit hanya tersedia untuk Admin pesantren.");
    }
    requireEnterprisePermission(actor, write ? "enterprise.action.map-master-data" : "enterprise.field.master-data-records");
    return actor;
  };
  const loadEnterpriseUnitsFinanceActor = async (uid: string, write = false, view: EnterpriseView = "registry") => {
    const actor = await loadEnterpriseUnitsActor(uid, view);
    if (!resolveUserModulePermissions(actor.role, actor.modulePermissions).finance) {
      throw new SupabaseEnterpriseUnitsError(403, "Akses modul Keuangan tidak diberikan kepada akun ini.");
    }
    if (write) requireEnterprisePermission(actor, "enterprise.action.map-finance-records");
    else if (view === "registry") requireEnterprisePermission(actor, "enterprise.field.finance-mapping-records");
    return actor;
  };
  const enterpriseUnitsRouteError = (res: express.Response, error: unknown) => {
    if (error instanceof IdentityUnavailableError) return res.status(503).json({ error: FEATURE_UNAVAILABLE_MESSAGE });
    if (error instanceof SupabaseEnterpriseUnitsError) return res.status(error.status).json({ error: error.message });
    console.error("Supabase Enterprise units endpoint failed:", error instanceof Error ? error.message : "unknown error");
    return res.status(503).json({ error: FEATURE_UNAVAILABLE_MESSAGE });
  };
  const financeRouteError = (res: express.Response, error: unknown) => {
    if (error instanceof IdentityUnavailableError) return res.status(503).json({ error: FEATURE_UNAVAILABLE_MESSAGE });
    if (error instanceof SupabaseFinanceError) return res.status(error.status).json({ error: error.message });
    console.error("Supabase finance endpoint failed:", error instanceof Error ? error.message : "unknown error");
    return res.status(503).json({ error: FEATURE_UNAVAILABLE_MESSAGE });
  };

  app.get("/api/library/snapshot", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!libraryRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadLibraryActor(uid);
      if (!["dashboard", "catalog", "circulation", "digital"].some((tab) => isRolePermissionAllowed(actor.role as UserRole, `library.tab.${tab}`, actor.modulePermissions))) {
        return res.status(403).json({ error: "Tidak ada bagian Perpustakaan yang diberikan kepada akun ini." });
      }
      return res.json(await listSupabaseLibrarySnapshot(actor.tenantId, actor));
    } catch (error) { return libraryRouteError(res, error); }
  });

  app.post("/api/library/books", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!libraryRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadLibraryActor(uid);
      requireLibraryRolePermission(actor, "library.tab.catalog");
      requireLibraryRolePermission(actor, "library.action.manage-catalog");
      const result = await upsertSupabaseLibraryBook(actor.tenantId, actor.uid, actor.role, req.body?.book);
      return res.status(result?.alreadyApplied ? 200 : 201).json(result);
    } catch (error) { return libraryRouteError(res, error); }
  });

  app.post("/api/library/checkout", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!libraryRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadLibraryActor(uid);
      requireLibraryRolePermission(actor, "library.tab.circulation");
      requireLibraryRolePermission(actor, "library.field.circulation-roster");
      requireLibraryRolePermission(actor, "library.action.manage-circulation");
      const scope = req.body?.offlineScope;
      if (scope !== undefined && (!scope || scope.tenantId !== actor.tenantId || scope.actorId !== uid)) {
        return res.status(403).json({ error: "Akun atau pesantren antrean tidak sesuai." });
      }
      const result = await checkoutSupabaseLibraryBook(actor.tenantId, actor.uid, actor.role, req.body?.checkout);
      return res.status(result?.alreadyApplied ? 200 : 201).json(result);
    } catch (error) { return libraryRouteError(res, error); }
  });

  app.post("/api/library/returns", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!libraryRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadLibraryActor(uid);
      requireLibraryRolePermission(actor, "library.tab.circulation");
      requireLibraryRolePermission(actor, "library.field.circulation-roster");
      requireLibraryRolePermission(actor, "library.action.manage-circulation");
      const scope = req.body?.offlineScope;
      if (scope !== undefined && (!scope || scope.tenantId !== actor.tenantId || scope.actorId !== uid)) {
        return res.status(403).json({ error: "Akun atau pesantren antrean tidak sesuai." });
      }
      const result = await returnSupabaseLibraryBook(actor.tenantId, actor.uid, actor.role, req.body?.return);
      if (!isRolePermissionAllowed(actor.role as UserRole, "library.field.fine-assessments", actor.modulePermissions)) {
        const { fineAssessmentId: _fineAssessmentId, fineAmount: _fineAmount, ...circulationResult } = result || {};
        return res.status(result?.alreadyApplied ? 200 : 201).json(circulationResult);
      }
      return res.status(result?.alreadyApplied ? 200 : 201).json(result);
    } catch (error) { return libraryRouteError(res, error); }
  });

  app.get("/api/library/fines", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!libraryRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadLibraryActor(uid);
      requireLibraryRolePermission(actor, "library.tab.circulation");
      requireLibraryRolePermission(actor, "library.field.fine-assessments");
      return res.json(await listSupabaseLibraryFineManagement(actor.tenantId));
    } catch (error) { return libraryRouteError(res, error); }
  });

  app.put("/api/library/fines/policy", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!libraryRuntimeEnabled || !financeRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadLibraryActor(uid);
      requireLibraryRolePermission(actor, "library.tab.circulation");
      requireLibraryRolePermission(actor, "library.action.manage-fines");
      requireFinanceRolePermission(actor, "finance.tab.bills");
      requireFinanceRolePermission(actor, "finance.field.student-billing");
      requireFinanceRolePermission(actor, "finance.action.issue-bill");
      const result = await saveSupabaseLibraryFinePolicy(actor.tenantId, actor.uid, actor.role, req.body?.policy);
      return res.json(result);
    } catch (error) { return libraryRouteError(res, error); }
  });

  app.post("/api/library/fines/:assessmentId/issue", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!libraryRuntimeEnabled || !financeRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadLibraryActor(uid);
      requireLibraryRolePermission(actor, "library.tab.circulation");
      requireLibraryRolePermission(actor, "library.field.fine-assessments");
      requireLibraryRolePermission(actor, "library.action.issue-fine");
      requireFinanceRolePermission(actor, "finance.tab.bills");
      requireFinanceRolePermission(actor, "finance.field.student-billing");
      requireFinanceRolePermission(actor, "finance.action.issue-bill");
      const result = await issueSupabaseLibraryFine(actor.tenantId, actor.uid, actor.role,
        req.params.assessmentId, req.body?.clientRequestId);
      return res.status(result?.alreadyApplied ? 200 : 201).json(result);
    } catch (error) { return libraryRouteError(res, error); }
  });

  app.post("/api/library/fines/:assessmentId/waive", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!libraryRuntimeEnabled || !financeRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadLibraryActor(uid);
      requireLibraryRolePermission(actor, "library.tab.circulation");
      requireLibraryRolePermission(actor, "library.field.fine-assessments");
      requireLibraryRolePermission(actor, "library.action.manage-fines");
      requireFinanceRolePermission(actor, "finance.tab.bills");
      requireFinanceRolePermission(actor, "finance.field.student-billing");
      const result = await waiveSupabaseLibraryFine(actor.tenantId, actor.uid, actor.role,
        req.params.assessmentId, req.body?.reason, req.body?.clientRequestId);
      return res.status(result?.alreadyApplied ? 200 : 201).json(result);
    } catch (error) { return libraryRouteError(res, error); }
  });

  app.get("/api/documents", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!documentRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      if (String(req.query.surface || "") === "intelligence") {
        const intelligenceActor = await loadDashboardActor(uid, "intelligence", "knowledge");
        if (!intelligenceActor.access.documentSearch) {
          throw new SupabaseDocumentError(403, "Izin pencarian dokumen analitik tidak diberikan kepada akun ini.");
        }
      }
      const actor = await loadDocumentActor(uid);
      const requestedView = req.query.view === undefined ? "all" : parseDocumentView(req.query.view);
      if (!requestedView) throw new SupabaseDocumentError(400, "Bagian Dokumen Digital tidak valid.");
      requireDocumentPermission(actor, `document.tab.${requestedView}`);
      const readAccess = getDocumentReadAccess(actor.role as UserRole, actor.modulePermissions);
      return res.json(await listSupabaseDocumentRecords(actor.tenantId, req.query.cursor, { ...req.query, view: requestedView }, readAccess));
    } catch (error) { return documentRouteError(res, error); }
  });

  app.get("/api/crm/contacts", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!crmRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadCrmActor(uid);
      const view = String(req.query.view || "directory");
      if (!["directory", "pipeline", "broadcast", "analytics"].includes(view)) throw new SupabaseCrmError(400, "Bagian CRM tidak valid.");
      requireCrmPermission(actor, `crm.tab.${view}` as RolePermissionId);
      const access = getCrmReadAccess(actor.role as UserRole, actor.modulePermissions);
      if ((view === "directory" || view === "pipeline" || view === "broadcast") && !access.contactIdentities) {
        throw new SupabaseCrmError(403, "Akses identitas kontak CRM tidak diberikan kepada akun ini.");
      }
      if (view === "pipeline") requireCrmPermission(actor, "crm.field.lifecycle-stage");
      if (view === "broadcast") {
        requireCrmPermission(actor, "crm.field.broadcast-audience");
        requireCrmPermission(actor, "crm.field.marketing-consent");
        requireCrmPermission(actor, "crm.field.contact-channels");
      }
      const page = await listSupabaseCrmContactsPage(actor.tenantId, actor.uid, actor.role, filterCrmContactsQuery(req.query, access));
      return res.json(projectCrmContactsPage(page, access, view));
    } catch (error) { return crmRouteError(res, error); }
  });

  app.get("/api/crm/contacts/:contactId/interactions", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!crmRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadCrmActor(uid);
      requireCrmPermission(actor, "crm.tab.directory");
      requireCrmPermission(actor, "crm.field.interaction-history");
      return res.json(projectCrmInteractionsPage(
        await listSupabaseCrmInteractionsPage(actor.tenantId, actor.uid, actor.role, req.params.contactId, req.query.cursor),
        getCrmReadAccess(actor.role as UserRole, actor.modulePermissions),
      ));
    } catch (error) { return crmRouteError(res, error); }
  });

  app.post("/api/crm/contacts", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!crmRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadCrmActor(uid);
      requireCrmPermission(actor, "crm.action.manage-contacts");
      const contact = prepareCrmContactMutation(actor, req.body?.contact, false);
      const result = await saveSupabaseCrmContact(actor.tenantId, actor.uid, actor.role, contact);
      return res.status(result.alreadyApplied ? 200 : 201).json(result);
    } catch (error) { return crmRouteError(res, error); }
  });

  app.put("/api/crm/contacts/:contactId", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!crmRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadCrmActor(uid);
      const contact = prepareCrmContactMutation(actor, req.body?.contact, true);
      const result = await saveSupabaseCrmContact(actor.tenantId, actor.uid, actor.role, {
        ...contact, contactId: req.params.contactId,
      });
      return res.status(result.alreadyApplied ? 200 : 201).json(result);
    } catch (error) { return crmRouteError(res, error); }
  });

  app.post("/api/crm/interactions", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!crmRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadCrmActor(uid);
      requireCrmPermission(actor, "crm.action.record-interactions");
      const result = await recordSupabaseCrmInteraction(actor.tenantId, actor.uid, actor.role, req.body?.interaction || {});
      return res.status(result.alreadyApplied ? 200 : 201).json(result);
    } catch (error) { return crmRouteError(res, error); }
  });

  app.get("/api/crm/broadcast/status", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!crmRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadCrmActor(uid);
      requireCrmPermission(actor, "crm.tab.broadcast");
      const status = await getOpenWaStatus(actor.tenantId);
      return res.json({ configured: Boolean(status.configured) });
    } catch (error) { return crmRouteError(res, error); }
  });

  app.post("/api/crm/broadcasts", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!crmRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadCrmActor(uid);
      if (actor.role !== "Admin" && actor.role !== "SuperAdmin") {
        return res.status(403).json({ error: "Siaran WhatsApp hanya untuk Admin tenant." });
      }
      const broadcast = req.body?.broadcast && typeof req.body.broadcast === "object" ? req.body.broadcast : {};
      requireCrmPermission(actor, broadcast.dryRun === true ? "crm.action.preview-audience" : "crm.action.send-broadcast");
      const result = await sendSupabaseCrmOpenWaBroadcast(actor.tenantId, actor.uid, actor.role, broadcast);
      return res.status(result.dryRun || ("alreadyApplied" in result && result.alreadyApplied) ? 200 : 201).json(result);
    } catch (error) { return crmRouteError(res, error); }
  });

  app.post("/api/documents", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!documentRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadDocumentActor(uid);
      requireDocumentPermission(actor, "document.action.create");
      const input = req.body?.document && typeof req.body.document === "object" ? req.body.document : {};
      requireDocumentCreateFieldAccess(actor, input);
      const result = await createSupabaseDocumentRecord(actor.tenantId, actor.uid, actor.role, input);
      return res.status(result.alreadyApplied ? 200 : 201).json(result);
    } catch (error) { return documentRouteError(res, error); }
  });

  app.get("/api/document-letterhead-units", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!documentRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadDocumentActor(uid);
      for (const permission of ["document.tab.outgoing", "document.field.correspondents", "document.field.summary", "document.action.select-letterhead"]) {
        requireDocumentPermission(actor, permission);
      }
      return res.json(await listSupabaseLetterheadUnits(actor.tenantId, actor.uid, actor.role));
    } catch (error) { return documentRouteError(res, error); }
  });

  app.get("/api/document-letter-signatories", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!documentRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadDocumentActor(uid);
      for (const permission of ["document.tab.outgoing", "document.field.correspondents", "document.field.summary", "document.action.select-signatory"]) {
        requireDocumentPermission(actor, permission);
      }
      return res.json({ signatories: await listSupabaseLetterSignatories(actor.tenantId, actor.uid, actor.role, req.query.unitId) });
    } catch (error) { return documentRouteError(res, error); }
  });

  app.all("/api/document-letter-templates", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (req.method !== "GET" && req.method !== "POST") return res.status(405).end();
    if (!documentRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadDocumentActor(uid);
      for (const permission of ["document.tab.outgoing", "document.field.correspondents", "document.field.summary"]) {
        requireDocumentPermission(actor, permission);
      }
      if (req.method === "POST") {
        requireDocumentPermission(actor, "document.action.manage-templates");
        const result = await saveSupabaseLetterTemplate(actor.tenantId, actor.uid, actor.role, req.body || {});
        return res.status(result.alreadyApplied ? 200 : 201).json(result);
      }
      if (req.query.templateId !== undefined) {
        requireDocumentPermission(actor, "document.action.manage-templates");
        return res.json({ templates: await listSupabaseLetterTemplateHistory(actor.tenantId, req.query.templateId) });
      }
      const templates = await listSupabaseLetterTemplates(actor.tenantId, actor.uid, actor.role);
      return res.json({ templates: isRolePermissionAllowed(actor.role as UserRole, "document.action.manage-templates", actor.modulePermissions)
        ? templates : templates.filter(template => template.active) });
    } catch (error) { return documentRouteError(res, error); }
  });

  app.all("/api/documents/:documentId/letter", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (req.method !== "GET" && req.method !== "POST") return res.status(405).end();
    if (!documentRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadDocumentActor(uid);
      for (const permission of ["document.tab.outgoing", "document.field.correspondents", "document.field.summary"]) {
        requireDocumentPermission(actor, permission);
      }
      if (req.method === "GET") {
        return res.json(await readSupabaseDocumentLetter(actor.tenantId, actor.uid, actor.role, req.params.documentId));
      }
      requireDocumentPermission(actor, "document.action.create");
      if (req.body?.headerUnitId != null) requireDocumentPermission(actor, "document.action.select-letterhead");
      if (req.body?.signerId != null) requireDocumentPermission(actor, "document.action.select-signatory");
      else {
        const current = await readSupabaseDocumentLetter(actor.tenantId, actor.uid, actor.role, req.params.documentId);
        if (current?.signatory) requireDocumentPermission(actor, "document.action.select-signatory");
      }
      const result = await saveSupabaseDocumentLetter(actor.tenantId, actor.uid, actor.role, req.params.documentId, req.body || {});
      return res.status(result.alreadyApplied ? 200 : 201).json(result);
    } catch (error) { return documentRouteError(res, error); }
  });

  app.patch("/api/documents/:documentId/status", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!documentRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadDocumentActor(uid);
      requireDocumentPermission(actor, "document.action.transition-status");
      const result = await transitionSupabaseDocument(
        actor.tenantId, actor.uid, actor.role, req.params.documentId,
        String(req.body?.status || ""), req.body?.note,
      );
      return res.status(result.alreadyApplied ? 200 : 201).json(result);
    } catch (error) { return documentRouteError(res, error); }
  });

  app.post("/api/documents/:documentId/attachments/upload-url", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!documentRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadDocumentActor(uid);
      requireDocumentPermission(actor, "document.action.upload-attachment");
      const attachment = { ...(req.body?.attachment || {}), documentId: req.params.documentId };
      const result = await reserveSupabaseDocumentAttachmentUpload(actor.tenantId, actor.uid, actor.role, attachment);
      return res.status(result.alreadyCompleted ? 200 : 201).json(result);
    } catch (error) { return documentRouteError(res, error); }
  });

  app.post("/api/documents/attachments/finalize", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!documentRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadDocumentActor(uid);
      requireDocumentPermission(actor, "document.action.upload-attachment");
      const result = await finalizeSupabaseDocumentAttachmentUpload(
        actor.tenantId, actor.uid, actor.role, String(req.body?.clientRequestId || "").trim(),
      );
      return res.status(result.alreadyApplied ? 200 : 201).json(result);
    } catch (error) { return documentRouteError(res, error); }
  });

  app.get("/api/documents/attachments/:attachmentId/download-url", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!documentRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadDocumentActor(uid);
      requireDocumentPermission(actor, "document.action.download-attachment");
      requireDocumentPermission(actor, "document.field.attachment-metadata");
      return res.json(await createSupabaseDocumentAttachmentDownloadUrl(actor.tenantId, req.params.attachmentId));
    } catch (error) { return documentRouteError(res, error); }
  });

  app.get("/api/library/assets", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!libraryRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    if (!libraryDigitalAssetsEnabled) return res.json({ enabled: false, assets: [] });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadLibraryActor(uid);
      requireLibraryRolePermission(actor, "library.tab.digital");
      requireLibraryRolePermission(actor, "library.field.digital-assets");
      return res.json({ enabled: true, assets: await listSupabaseLibraryDigitalAssets(actor.tenantId) });
    } catch (error) { return libraryRouteError(res, error); }
  });

  app.post("/api/library/assets/upload-url", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!libraryRuntimeEnabled || !libraryDigitalAssetsEnabled) return res.status(503).json({ error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadLibraryActor(uid);
      requireLibraryRolePermission(actor, "library.tab.digital");
      requireLibraryRolePermission(actor, "library.action.manage-digital-assets");
      const result = await reserveSupabaseLibraryDigitalAssetUpload(actor.tenantId, actor.uid, actor.role, req.body?.asset || {});
      return res.status(result.alreadyCompleted ? 200 : 201).json({
        ...result,
        clientRequestId: String(req.body?.asset?.clientRequestId || ""),
      });
    } catch (error) { return libraryRouteError(res, error); }
  });

  app.post("/api/library/assets/finalize", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!libraryRuntimeEnabled || !libraryDigitalAssetsEnabled) return res.status(503).json({ error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadLibraryActor(uid);
      requireLibraryRolePermission(actor, "library.tab.digital");
      requireLibraryRolePermission(actor, "library.action.manage-digital-assets");
      const clientRequestId = String(req.body?.clientRequestId || "").trim();
      const result = await finalizeSupabaseLibraryDigitalAssetUpload(actor.tenantId, actor.uid, actor.role, clientRequestId);
      return res.status(result.alreadyApplied ? 200 : 201).json(result);
    } catch (error) { return libraryRouteError(res, error); }
  });

  app.get("/api/library/assets/:assetId/download-url", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!libraryRuntimeEnabled || !libraryDigitalAssetsEnabled) return res.status(503).json({ error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadLibraryActor(uid);
      requireLibraryRolePermission(actor, "library.tab.digital");
      requireLibraryRolePermission(actor, "library.field.digital-assets");
      return res.json(await createSupabaseLibraryDigitalAssetDownloadUrl(actor.tenantId, req.params.assetId));
    } catch (error) { return libraryRouteError(res, error); }
  });

  app.post("/api/library/legacy/import", requireAuth, (_req, res) => {
    return res.status(410).json({
      code: "LEGACY_ARCHIVE_IMPORT_REMOVED",
      error: "Impor arsip lama telah dihentikan. Buat data awal langsung melalui modul ERP.",
    });
  });

  app.post("/api/library/circulations/legacy/import", requireAuth, (_req, res) => {
    return res.status(410).json({
      code: "LEGACY_ARCHIVE_IMPORT_REMOVED",
      error: "Impor arsip lama telah dihentikan. Buat data awal langsung melalui modul ERP.",
    });
  });

  app.get("/api/laundry/snapshot", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!laundryRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadLaundryActor(uid);
      if (!getLaundryVisibleTabIds(actor).length) {
        throw new SupabaseLaundryError(403, "Tidak ada bagian Laundry yang diberikan kepada akun ini.");
      }
      const snapshot = await getSupabaseLaundrySnapshot(actor.tenantId);
      return res.json(projectLaundrySnapshotForPermissions(snapshot, actor));
    } catch (error) { return laundryRouteError(res, error); }
  });

  app.post("/api/laundry/orders", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!laundryRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadLaundryActor(uid);
      requireLaundryPermission(actor, "laundry.action.create-order");
      const result = await createSupabaseLaundryOrder(actor.tenantId, actor.uid, req.body || {});
      return res.status(result?.replayed ? 200 : 201).json(result);
    } catch (error) { return laundryRouteError(res, error); }
  });

  app.post("/api/laundry/orders/:orderId/status", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!laundryRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadLaundryActor(uid);
      requireLaundryPermission(actor, req.body?.status === "cancelled" ? "laundry.action.cancel-order" : "laundry.action.transition-order");
      const result = await transitionSupabaseLaundryOrder(actor.tenantId, actor.uid, req.params.orderId, req.body || {});
      return res.json(result);
    } catch (error) { return laundryRouteError(res, error); }
  });

  app.post("/api/laundry/settings", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!laundryRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadLaundryActor(uid);
      requireLaundryPermission(actor, "laundry.action.manage-settings");
      const result = await saveSupabaseLaundrySettings(actor.tenantId, actor.uid, req.body || {});
      return res.status(200).json(result);
    } catch (error) { return laundryRouteError(res, error); }
  });

  app.get("/api/finance/snapshot", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!financeRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      if (String(req.query.surface || "") === "erp-budget") {
        if (!financeBudgetRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
        const viewValue = String(req.query.view || "").trim();
        if (viewValue !== "books" && viewValue !== "statements" && viewValue !== "cashflow") return res.status(400).json({ error: "Bagian laporan Keuangan dan Anggaran tidak valid." });
        const view = viewValue as "books" | "statements" | "cashflow";
        const actor = await loadFinanceBudgetActor(uid, view);
        const snapshot = await listSupabaseFinanceSnapshot(actor.tenantId, actor.uid, actor.role, actor.modulePermissions, { erpBudgetLedger: view === "cashflow" && actor.access.financeLedger });
        return res.json(projectFinanceBudgetFinanceSnapshot(snapshot, actor.access, view));
      }
      const actor = await loadFinanceActor(uid);
      return res.json(await listSupabaseFinanceSnapshot(actor.tenantId, actor.uid, actor.role, actor.modulePermissions));
    } catch (error) { return financeRouteError(res, error); }
  });

  const loadAccountingActor = async (uid: string) => {
    if (!accountingRuntimeEnabled || !financeRuntimeEnabled || !financeBudgetRuntimeEnabled) {
      throw new AccountingError(503, FEATURE_UNAVAILABLE_MESSAGE);
    }
    const actor = await loadFinanceActor(uid);
    const modules = resolveUserModulePermissions(actor.role, actor.modulePermissions);
    if (!["Admin", "SuperAdmin"].includes(actor.role) || !modules.erp ||
      !isRolePermissionAllowed(actor.role as UserRole, "erp.tab.accounting", actor.modulePermissions)) {
      throw new AccountingError(403, "Akses akuntansi tidak diberikan kepada akun ini.");
    }
    return actor;
  };
  const accountingPermission = (actor: { role: string; modulePermissions?: Record<string, boolean> | null }, id: string) => {
    if (!isRolePermissionAllowed(actor.role as UserRole, id, actor.modulePermissions)) {
      throw new AccountingError(403, "Akun ini tidak memiliki izin untuk tindakan akuntansi tersebut.");
    }
  };
  const accountingRouteError = (res: express.Response, error: unknown) => {
    if (process.env.ERP4_ACCOUNTING_UAT_DIAGNOSTICS === "true" && error instanceof Error) {
      const status = "status" in error && typeof error.status === "number" ? error.status : undefined;
      const isKnownRouteError = error instanceof AccountingError || error instanceof SupabaseFinanceError;
      if (!isKnownRouteError || (status || 0) >= 500) {
        console.error("Accounting UAT diagnostic: route failure", JSON.stringify({ type: error.name || "Error", ...(status ? { status } : {}) }));
      }
    }
    if (error instanceof AccountingError || error instanceof SupabaseFinanceError) {
      return res.status(error.status).json({ error: error.message });
    }
    return res.status(503).json({ error: "Layanan akuntansi belum dapat diproses." });
  };
  app.get("/api/erp/accounting/student-savings", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const actor = await loadAccountingActor(String((req as any).user?.uid || ""));
      accountingPermission(actor, "erp.field.accounting-amounts");
      accountingPermission(actor, "finance.tab.bills");
      accountingPermission(actor, "finance.field.student-billing");
      return res.json(await studentSavingsSnapshot(actor, req.query.entity, req.query.offset || 0, ""));
    } catch (error) { return accountingRouteError(res, error); }
  });
  app.post("/api/erp/accounting/student-savings/search", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const actor = await loadAccountingActor(String((req as any).user?.uid || ""));
      accountingPermission(actor, "erp.field.accounting-amounts");
      accountingPermission(actor, "finance.tab.bills");
      accountingPermission(actor, "finance.field.student-billing");
      return res.json(await studentSavingsSnapshot(actor, req.body.entity, 0, req.body.search));
    } catch (error) { return accountingRouteError(res, error); }
  });
  app.post("/api/erp/accounting/student-savings/class-options", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const actor = await loadAccountingActor(String((req as any).user?.uid || ""));
      for (const permission of ["erp.field.accounting-amounts", "finance.tab.bills", "finance.field.student-billing", "erp.action.manage-accounting"]) accountingPermission(actor, permission);
      return res.json(await studentSavingsClassOptions(actor, req.body?.entity, req.body?.classId ?? null));
    } catch (error) { return accountingRouteError(res, error); }
  });
  app.post("/api/erp/accounting/student-savings/bulk-deposits", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const actor = await loadAccountingActor(String((req as any).user?.uid || ""));
      for (const permission of ["erp.field.accounting-amounts", "finance.tab.bills", "finance.field.student-billing", "erp.action.manage-accounting"]) accountingPermission(actor, permission);
      return res.json(await submitStudentSavingsBulk(actor, req.body?.payload, req.body?.requestId));
    } catch (error) { return accountingRouteError(res, error); }
  });
  app.post("/api/erp/accounting/student-savings", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const actor = await loadAccountingActor(String((req as any).user?.uid || ""));
      const action = req.body?.payload?.action;
      if (!["create_program", "approve_program", "request", "approve", "reject"].includes(action)) {
        return res.status(400).json({ error: "Tindakan tidak valid." });
      }
      accountingPermission(actor, "erp.field.accounting-amounts");
      accountingPermission(actor, "finance.tab.bills");
      accountingPermission(actor, "finance.field.student-billing");
      accountingPermission(actor, ["approve_program", "approve", "reject"].includes(action) ? "erp.action.post-journal" : "erp.action.manage-accounting");
      return res.json(await mutateStudentSavings(actor, req.body.payload, req.body.requestId));
    } catch (error) { return accountingRouteError(res, error); }
  });
  app.get("/api/erp/accounting/snapshot", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const actor = await loadAccountingActor(String((req as any).user?.uid || ""));
      const amounts = isRolePermissionAllowed(actor.role as UserRole, "erp.field.accounting-amounts", actor.modulePermissions);
      return res.json(await accountingSnapshot(actor, req.query.entity, req.query.period, amounts));
    } catch (error) { return accountingRouteError(res, error); }
  });
  app.get("/api/erp/accounting/journals", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const actor = await loadAccountingActor(String((req as any).user?.uid || ""));
      return res.json(await accountingJournalPage(actor, req.query));
    } catch (error) { return accountingRouteError(res, error); }
  });
  app.get("/api/erp/accounting/journal", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const actor = await loadAccountingActor(String((req as any).user?.uid || ""));
      accountingPermission(actor, "erp.field.accounting-amounts");
      return res.json(await accountingDetail(actor, req.query.entity, req.query.id));
    } catch (error) { return accountingRouteError(res, error); }
  });
  app.get("/api/erp/accounting/tax", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const actor = await loadAccountingActor(String((req as any).user?.uid || ""));
      accountingPermission(actor, "erp.field.accounting-amounts");
      return res.json(await accountingTax(actor, req.query));
    } catch (error) { return accountingRouteError(res, error); }
  });
  app.get("/api/erp/accounting/tax-reconciliation", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const actor = await loadAccountingActor(String((req as any).user?.uid || ""));
      accountingPermission(actor, "erp.field.accounting-amounts");
      return res.json(await accountingTaxReconciliation(actor, req.query));
    } catch (error) { return accountingRouteError(res, error); }
  });
  app.get("/api/erp/accounting/tax-lines", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const actor = await loadAccountingActor(String((req as any).user?.uid || ""));
      accountingPermission(actor, "erp.field.accounting-amounts");
      return res.json(await accountingTaxLines(actor, req.query.entity, req.query.search));
    } catch (error) { return accountingRouteError(res, error); }
  });
  app.post("/api/erp/accounting/tax-mutations", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const actor = await loadAccountingActor(String((req as any).user?.uid || ""));
      const action = req.body?.payload?.action;
      if (!["create_rule", "approve_rule", "create_entry", "approve_entry", "settle", "request_void", "approve_void", "cancel_void"].includes(action)) {
        return res.status(400).json({ error: "Tindakan tidak valid." });
      }
      accountingPermission(actor, ["approve_rule", "approve_entry", "approve_void"].includes(action) ? "erp.action.post-journal" : "erp.action.manage-accounting");
      accountingPermission(actor, "erp.field.accounting-amounts");
      return res.json(await mutateAccountingTax(actor, req.body.payload, req.body.requestId));
    } catch (error) { return accountingRouteError(res, error); }
  });
  app.get("/api/erp/accounting/indirect-cashflow", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const actor = await loadAccountingActor(String((req as any).user?.uid || ""));
      accountingPermission(actor, "erp.field.accounting-amounts");
      return res.json(req.query.period || req.query.policy || req.query.template
        ? await accountingIndirectPreview(actor, req.query) : await accountingIndirectList(actor, req.query.entity));
    } catch (error) { return accountingRouteError(res, error); }
  });
  app.post("/api/erp/accounting/indirect-cashflow", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const actor = await loadAccountingActor(String((req as any).user?.uid || ""));
      const action = req.body?.payload?.action;
      if (!["create", "approve"].includes(action)) return res.status(400).json({ error: "Tindakan tidak valid." });
      accountingPermission(actor, action === "create" ? "erp.action.manage-accounting" : "erp.action.post-journal");
      accountingPermission(actor, "erp.field.accounting-amounts");
      return res.json(await mutateAccountingIndirect(actor, req.body.payload, req.body.requestId));
    } catch (error) { return accountingRouteError(res, error); }
  });
  app.get("/api/erp/accounting/management-measures", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const actor = await loadAccountingActor(String((req as any).user?.uid || ""));
      accountingPermission(actor, "erp.field.accounting-amounts");
      return res.json(await accountingManagementMeasures(actor, req.query.entity));
    } catch (error) { return accountingRouteError(res, error); }
  });
  app.post("/api/erp/accounting/management-measures", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const actor = await loadAccountingActor(String((req as any).user?.uid || ""));
      const action = req.body?.payload?.action;
      if (!["create", "approve"].includes(action)) return res.status(400).json({ error: "Tindakan tidak valid." });
      accountingPermission(actor, action === "create" ? "erp.action.manage-accounting" : "erp.action.post-journal");
      accountingPermission(actor, "erp.field.accounting-amounts");
      return res.json(await mutateAccountingManagementMeasure(actor, req.body.payload, req.body.requestId));
    } catch (error) { return accountingRouteError(res, error); }
  });
  app.get("/api/erp/accounting/expense-nature", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const actor = await loadAccountingActor(String((req as any).user?.uid || ""));
      accountingPermission(actor, "erp.field.accounting-amounts");
      return res.json(await accountingExpenseNatureList(actor, req.query.entity));
    } catch (error) { return accountingRouteError(res, error); }
  });
  app.post("/api/erp/accounting/expense-nature-preview", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const actor = await loadAccountingActor(String((req as any).user?.uid || ""));
      accountingPermission(actor, "erp.field.accounting-amounts");
      accountingPermission(actor, "erp.action.manage-accounting");
      return res.json(await accountingExpenseNaturePreview(actor, req.body));
    } catch (error) { return accountingRouteError(res, error); }
  });
  app.post("/api/erp/accounting/expense-nature-mutations", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const actor = await loadAccountingActor(String((req as any).user?.uid || ""));
      const action = req.body?.payload?.action;
      if (!["create", "approve"].includes(action)) return res.status(400).json({ error: "Tindakan tidak valid." });
      accountingPermission(actor, action === "create" ? "erp.action.manage-accounting" : "erp.action.post-journal");
      accountingPermission(actor, "erp.field.accounting-amounts");
      return res.json(await mutateAccountingExpenseNature(actor, req.body.payload, req.body.requestId));
    } catch (error) { return accountingRouteError(res, error); }
  });
  app.get("/api/erp/accounting/presentation", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const actor = await loadAccountingActor(String((req as any).user?.uid || ""));
      accountingPermission(actor, "erp.field.accounting-amounts");
      return res.json(await accountingPresentation(actor, req.query));
    } catch (error) { return accountingRouteError(res, error); }
  });
  app.post("/api/erp/accounting/presentation-mutations", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const actor = await loadAccountingActor(String((req as any).user?.uid || ""));
      const action = req.body?.payload?.action;
      if (!["create", "approve"].includes(action)) return res.status(400).json({ error: "Tindakan tidak valid." });
      accountingPermission(actor, action === "create" ? "erp.action.manage-accounting" : "erp.action.post-journal");
      accountingPermission(actor, "erp.field.accounting-amounts");
      return res.json(await mutateAccountingPresentation(actor, req.body.payload, req.body.requestId));
    } catch (error) { return accountingRouteError(res, error); }
  });
  app.get("/api/erp/accounting/cashbook-report", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const actor = await loadAccountingActor(String((req as any).user?.uid || ""));
      accountingPermission(actor, "erp.field.accounting-amounts");
      return res.json(await accountingCashbook(actor, req.query));
    } catch (error) { return accountingRouteError(res, error); }
  });
  app.get("/api/erp/accounting/dimension-report", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const actor = await loadAccountingActor(String((req as any).user?.uid || ""));
      accountingPermission(actor, "erp.field.accounting-amounts");
      return res.json(await accountingDimensions(actor, req.query));
    } catch (error) { return accountingRouteError(res, error); }
  });
  app.get("/api/erp/accounting/report-ledger", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const actor = await loadAccountingActor(String((req as any).user?.uid || ""));
      accountingPermission(actor, "erp.field.accounting-amounts");
      return res.json(await accountingReportLedger(actor, req.query));
    } catch (error) { return accountingRouteError(res, error); }
  });
  app.get("/api/erp/accounting/ledger", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const actor = await loadAccountingActor(String((req as any).user?.uid || ""));
      accountingPermission(actor, "erp.field.accounting-amounts");
      return res.json(await accountingLedger(actor, req.query.entity, req.query.account, req.query.period, req.query.offset));
    } catch (error) { return accountingRouteError(res, error); }
  });
  app.get("/api/erp/accounting/spp-preview", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const actor = await loadAccountingActor(String((req as any).user?.uid || ""));
      for (const permission of ["erp.field.accounting-amounts", "finance.tab.bills", "finance.field.student-billing"]) {
        accountingPermission(actor, permission);
      }
      return res.json(await accountingSppPreview(actor, req.query));
    } catch (error) { return accountingRouteError(res, error); }
  });
  app.get("/api/erp/accounting/spp-reconciliation", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const actor = await loadAccountingActor(String((req as any).user?.uid || ""));
      for (const id of ["erp.field.accounting-amounts", "finance.tab.bills", "finance.field.student-billing"]) accountingPermission(actor, id);
      return res.json(await accountingSppReconciliation(actor, req.query));
    } catch (error) { return accountingRouteError(res, error); }
  });
  app.get("/api/erp/accounting/spp-rules", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const actor = await loadAccountingActor(String((req as any).user?.uid || ""));
      for (const permission of ["erp.field.accounting-amounts", "finance.tab.bills", "finance.field.student-billing"]) {
        accountingPermission(actor, permission);
      }
      return res.json(await accountingSppRules(actor, req.query.entity, {
        date: req.query.date, id: req.query.id, kind: req.query.kind,
      }));
    } catch (error) { return accountingRouteError(res, error); }
  });
  app.get("/api/erp/accounting/spp-advances", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const actor = await loadAccountingActor(String((req as any).user?.uid || ""));
      for (const id of ["erp.field.accounting-amounts", "finance.tab.bills", "finance.field.student-billing"]) accountingPermission(actor, id);
      return res.json(await accountingSppAdvances(actor, req.query.entity));
    } catch (error) { return accountingRouteError(res, error); }
  });
  app.get("/api/erp/accounting/spp-advance-page", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const actor = await loadAccountingActor(String((req as any).user?.uid || ""));
      for (const id of ["erp.field.accounting-amounts", "finance.tab.bills", "finance.field.student-billing"]) accountingPermission(actor, id);
      return res.json(await accountingSppAdvancePage(actor, req.query));
    } catch (error) { return accountingRouteError(res, error); }
  });
  app.get("/api/erp/accounting/spp-automation", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const actor = await loadAccountingActor(String((req as any).user?.uid || ""));
      accountingPermission(actor, "erp.action.manage-accounting");
      accountingPermission(actor, "erp.field.accounting-amounts");
      return res.json(await accountingSppAutomation(actor, req.query.entity));
    } catch (error) { return accountingRouteError(res, error); }
  });
  app.post("/api/erp/accounting/spp-automation", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const actor = await loadAccountingActor(String((req as any).user?.uid || ""));
      accountingPermission(actor, "erp.action.manage-accounting");
      accountingPermission(actor, "erp.action.create-journal");
      accountingPermission(actor, "erp.field.accounting-amounts");
      return res.json(await configureAccountingSppAutomation(actor, req.body?.payload, req.body?.requestId));
    } catch (error) { return accountingRouteError(res, error); }
  });
  app.post("/api/erp/accounting/spp-mutations", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const actor = await loadAccountingActor(String((req as any).user?.uid || ""));
      const permissions: Record<string, string> = { create_rule: "erp.action.manage-accounting",
        approve_rule: "erp.action.post-journal", create_from_source: "erp.action.create-journal",
        recognize_accrual: "erp.action.create-journal", apply_advance: "erp.action.create-journal" };
      const permission = permissions[String(req.body?.payload?.action || "")];
      if (!permission) return res.status(400).json({ error: "Tindakan akuntansi tidak valid." });
      for (const id of [permission, "erp.field.accounting-amounts", "finance.tab.bills", "finance.field.student-billing"]) {
        accountingPermission(actor, id);
      }
      return res.json(await mutateAccountingSpp(actor, req.body.payload, req.body.requestId));
    } catch (error) { return accountingRouteError(res, error); }
  });
  app.get("/api/erp/accounting/payables", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const actor = await loadAccountingActor(String((req as any).user?.uid || ""));
      accountingPermission(actor, "erp.field.accounting-amounts");
      return res.json(await accountingPayables(actor, req.query));
    } catch (error) { return accountingRouteError(res, error); }
  });
  app.post("/api/erp/accounting/payable-mutations", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const actor = await loadAccountingActor(String((req as any).user?.uid || ""));
      const permissions: Record<string, string> = { create_supplier: "erp.action.manage-accounting",
        create_invoice: "erp.action.create-journal", create_payment: "erp.action.create-journal",
        reverse_event: "erp.action.create-journal", discard_draft: "erp.action.create-journal" };
      const permission = permissions[String(req.body?.payload?.action || "")];
      if (!permission) return res.status(400).json({ error: "Tindakan utang tidak valid." });
      for (const id of [permission, "erp.field.accounting-amounts"]) accountingPermission(actor, id);
      if (req.body.payload.action === "create_invoice" && req.body.payload.purchaseOrderId) {
        if (!generalAffairsRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
        const gaActor = await loadGeneralAffairsActor(String((req as any).user?.uid || ""));
        requireGeneralAffairsPermission(gaActor, "ga.tab.procurement");
        requireGeneralAffairsPermission(gaActor, "ga.field.procurement-prices");
        return res.json(await mutateAccountingPayableFromPurchase(actor, req.body.payload, req.body.requestId));
      }
      return res.json(await mutateAccountingPayable(actor, req.body.payload, req.body.requestId));
    } catch (error) { return accountingRouteError(res, error); }
  });
  app.get("/api/erp/accounting/payables/procurement-orders", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const actor = await loadAccountingActor(String((req as any).user?.uid || ""));
      accountingPermission(actor, "erp.field.accounting-amounts");
      if (!generalAffairsRuntimeEnabled) return res.json({ orders: [], available: false });
      const gaActor = await loadGeneralAffairsActor(String((req as any).user?.uid || ""));
      requireGeneralAffairsPermission(gaActor, "ga.tab.procurement");
      requireGeneralAffairsPermission(gaActor, "ga.field.procurement-prices");
      return res.json({ ...await accountingPayableProcurementOrders(actor, req.query.entity), available: true });
    } catch (error) { return accountingRouteError(res, error); }
  });
  const accountingAssetPermissions = ["erp.field.accounting-amounts", "ga.tab.facilities", "ga.field.asset-values"];
  const payrollPermissions = ["erp.field.accounting-amounts", "hris.tab.payroll", "hris.field.employee-directory", "hris.field.payroll-amounts"];
  app.get("/api/erp/accounting/payroll-annual", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const actor = await loadAccountingActor(String((req as any).user?.uid || ""));
      for (const id of [...payrollPermissions, "hris.action.export-payroll"]) accountingPermission(actor, id);
      return res.json(await payrollAnnualRegister(actor, req.query.entity, req.query.unit, req.query.year));
    } catch (error) { return accountingRouteError(res, error); }
  });
  app.get("/api/erp/accounting/payroll", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const actor = await loadAccountingActor(String((req as any).user?.uid || ""));
      for (const id of payrollPermissions) accountingPermission(actor, id);
      return res.json(await payrollSnapshot(actor, req.query.entity, req.query.unit));
    } catch (error) { return accountingRouteError(res, error); }
  });
  app.get("/api/erp/accounting/payroll-detail", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const actor = await loadAccountingActor(String((req as any).user?.uid || ""));
      for (const id of payrollPermissions) accountingPermission(actor, id);
      return res.json(await payrollRunDetail(actor, req.query.entity, req.query.run));
    } catch (error) { return accountingRouteError(res, error); }
  });
  app.get("/api/erp/accounting/payroll-settlements", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const actor = await loadAccountingActor(String((req as any).user?.uid || ""));
      for (const id of payrollPermissions) accountingPermission(actor, id);
      return res.json(await payrollSettlementSnapshot(actor, req.query.entity, req.query.run));
    } catch (error) { return accountingRouteError(res, error); }
  });
  app.post("/api/erp/accounting/payroll-mutations", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const actor = await loadAccountingActor(String((req as any).user?.uid || ""));
      const action = String(req.body?.payload?.action || "");
      const settlement = ["settle", "reverse", "cancel"].includes(action);
      const extra = settlement ? ["hris.action.review-payroll", "erp.action.create-journal"] :
        action === "submit" ? ["hris.action.submit-payroll"] : action === "approve"
        ? ["hris.action.review-payroll", "erp.action.create-journal"] : action === "reject" ? ["hris.action.review-payroll"] : null;
      if (!extra) return res.status(400).json({ error: "Tindakan penggajian tidak valid." });
      for (const id of [...payrollPermissions, ...extra]) accountingPermission(actor, id);
      return res.json(await (settlement ? mutatePayrollSettlement : mutatePayroll)(actor, req.body.payload, req.body.requestId));
    } catch (error) { return accountingRouteError(res, error); }
  });
  const accountingExpensePermissions = ["erp.field.accounting-amounts", "finance.tab.expenses", "finance.field.expense-requests",
    "finance.field.expense-approval"];
  const accountingCooperativePermissions = ["erp.field.accounting-amounts", "cooperative.tab.transactions",
    "cooperative.field.transaction-costs", "cooperative.tab.wallets", "cooperative.field.wallet-ledger"];
  const accountingInventoryPermissions = ["erp.field.accounting-amounts", "ga.tab.inventory", "ga.field.inventory-costs", "ga.field.inventory-movements"];
  app.get("/api/erp/accounting/inventory", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const actor = await loadAccountingActor(String((req as any).user?.uid || ""));
      for (const id of accountingInventoryPermissions) accountingPermission(actor, id);
      return res.json(await accountingInventory(actor, req.query.entity, req.query.at, req.query.id));
    } catch (error) { return accountingRouteError(res, error); }
  });
  app.post("/api/erp/accounting/inventory-mutations", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const actor = await loadAccountingActor(String((req as any).user?.uid || ""));
      if (req.body?.payload?.action !== "create_journal") return res.status(400).json({ error: "Tindakan persediaan tidak valid." });
      for (const id of [...accountingInventoryPermissions, "erp.action.create-journal"]) accountingPermission(actor, id);
      return res.json(await mutateAccountingInventory(actor, req.body.payload, req.body.requestId));
    } catch (error) { return accountingRouteError(res, error); }
  });
  app.get("/api/erp/accounting/cooperative", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const actor = await loadAccountingActor(String((req as any).user?.uid || ""));
      for (const id of accountingCooperativePermissions) accountingPermission(actor, id);
      return res.json(await accountingCooperative(actor, req.query.entity, req.query.date, req.query.id));
    } catch (error) { return accountingRouteError(res, error); }
  });
  app.post("/api/erp/accounting/cooperative-mutations", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const actor = await loadAccountingActor(String((req as any).user?.uid || ""));
      const permissions: Record<string, string> = { create_rule: "erp.action.manage-accounting", approve_rule: "erp.action.post-journal",
        discard_rule: "erp.action.manage-accounting", create_journal: "erp.action.create-journal" };
      const permission = permissions[String(req.body?.payload?.action || "")];
      if (!permission) return res.status(400).json({ error: "Tindakan jurnal koperasi tidak valid." });
      for (const id of [...accountingCooperativePermissions, permission]) accountingPermission(actor, id);
      return res.json(await mutateAccountingCooperative(actor, req.body.payload, req.body.requestId));
    } catch (error) { return accountingRouteError(res, error); }
  });
  app.get("/api/erp/accounting/expenses", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const actor = await loadAccountingActor(String((req as any).user?.uid || ""));
      for (const id of accountingExpensePermissions) accountingPermission(actor, id);
      return res.json(await accountingExpenses(actor, req.query.entity));
    } catch (error) { return accountingRouteError(res, error); }
  });
  app.post("/api/erp/accounting/expense-mutations", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const actor = await loadAccountingActor(String((req as any).user?.uid || ""));
      const permissions: Record<string, string> = { create_rule: "erp.action.manage-accounting", approve_rule: "erp.action.post-journal",
        discard_rule: "erp.action.manage-accounting", create_journal: "erp.action.create-journal" };
      const permission = permissions[String(req.body?.payload?.action || "")];
      if (!permission) return res.status(400).json({ error: "Tindakan pengeluaran tidak valid." });
      for (const id of [...accountingExpensePermissions, permission]) accountingPermission(actor, id);
      return res.json(await mutateAccountingExpense(actor, req.body.payload, req.body.requestId));
    } catch (error) { return accountingRouteError(res, error); }
  });
  app.get("/api/erp/accounting/funds", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const actor = await loadAccountingActor(String((req as any).user?.uid || ""));
      accountingPermission(actor, "erp.field.accounting-amounts");
      return res.json(await accountingFunds(actor, req.query.entity));
    } catch (error) { return accountingRouteError(res, error); }
  });
  app.get("/api/erp/accounting/consolidation", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const actor = await loadAccountingActor(String((req as any).user?.uid || ""));
      for (const id of ["erp.field.accounting-amounts", "erp.field.consolidation-data"]) accountingPermission(actor, id);
      return res.json(await accountingConsolidation(actor, req.query.entity, req.query.id));
    } catch (error) { return accountingRouteError(res, error); }
  });
  app.post("/api/erp/accounting/consolidation-mutations", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const actor = await loadAccountingActor(String((req as any).user?.uid || ""));
      const permissions: Record<string, string> = { create: "erp.action.create-journal", approve: "erp.action.post-journal", discard: "erp.action.create-journal" };
      const permission = permissions[String(req.body?.payload?.action || "")];
      if (!permission) return res.status(400).json({ error: "Tindakan konsolidasi tidak valid." });
      for (const id of ["erp.field.accounting-amounts", "erp.field.consolidation-data", permission]) accountingPermission(actor, id);
      return res.json(await mutateAccountingConsolidation(actor, req.body.payload, req.body.requestId));
    } catch (error) { return accountingRouteError(res, error); }
  });
  app.get("/api/erp/accounting/restricted-releases", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const actor = await loadAccountingActor(String((req as any).user?.uid || ""));
      accountingPermission(actor, "erp.field.accounting-amounts");
      return res.json(await accountingReleaseReport(actor, req.query));
    } catch (error) { return accountingRouteError(res, error); }
  });
  app.post("/api/erp/accounting/restricted-release-mutations", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const actor = await loadAccountingActor(String((req as any).user?.uid || ""));
      const permissions: Record<string, string> = { create: "erp.action.manage-accounting",
        approve: "erp.action.post-journal", discard: "erp.action.post-journal" };
      const permission = permissions[String(req.body?.payload?.action || "")];
      if (!permission) return res.status(400).json({ error: "Tindakan pengungkapan tidak valid." });
      for (const id of ["erp.field.accounting-amounts", permission]) accountingPermission(actor, id);
      return res.json(await mutateAccountingRelease(actor, req.body.payload, req.body.requestId));
    } catch (error) { return accountingRouteError(res, error); }
  });
  app.get("/api/erp/accounting/restricted-fund-activity", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const actor = await loadAccountingActor(String((req as any).user?.uid || ""));
      accountingPermission(actor, "erp.field.accounting-amounts");
      return res.json(await accountingRestrictedFundActivity(actor, req.query));
    } catch (error) { return accountingRouteError(res, error); }
  });
  app.get("/api/erp/accounting/restricted-fund-report", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const actor = await loadAccountingActor(String((req as any).user?.uid || ""));
      accountingPermission(actor, "erp.field.accounting-amounts");
      return res.json(await accountingRestrictedFundReport(actor, req.query.entity, req.query.cutoff, req.query.offset));
    } catch (error) { return accountingRouteError(res, error); }
  });
  app.post("/api/erp/accounting/fund-mutations", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const actor = await loadAccountingActor(String((req as any).user?.uid || ""));
      const permissions: Record<string, string> = { create_rule: "erp.action.manage-accounting",
        approve_rule: "erp.action.post-journal", discard_rule: "erp.action.manage-accounting" };
      const permission = permissions[String(req.body?.payload?.action || "")];
      if (!permission) return res.status(400).json({ error: "Tindakan dana tidak valid." });
      for (const id of ["erp.field.accounting-amounts", permission]) accountingPermission(actor, id);
      return res.json(await mutateAccountingFund(actor, req.body.payload, req.body.requestId));
    } catch (error) { return accountingRouteError(res, error); }
  });
  const accountingBudgetPermissions = ["erp.tab.budget", "erp.field.budget-plans", "erp.field.budget-allocations",
    "erp.field.budget-actuals", "erp.field.accounting-amounts"];
  app.get("/api/erp/accounting/budget", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const actor = await loadAccountingActor(String((req as any).user?.uid || ""));
      for (const id of accountingBudgetPermissions) accountingPermission(actor, id);
      return res.json(await accountingBudget(actor, req.query.entity, req.query.plan));
    } catch (error) { return accountingRouteError(res, error); }
  });
  app.post("/api/erp/accounting/budget-mutations", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const actor = await loadAccountingActor(String((req as any).user?.uid || ""));
      const permissions: Record<string, string> = { create_mapping: "erp.action.manage-accounting",
        approve_mapping: "erp.action.post-journal", discard_mapping: "erp.action.manage-accounting" };
      const permission = permissions[String(req.body?.payload?.action || "")];
      if (!permission) return res.status(400).json({ error: "Tindakan pemetaan tidak valid." });
      for (const id of [...accountingBudgetPermissions, permission]) accountingPermission(actor, id);
      return res.json(await mutateAccountingBudget(actor, req.body.payload, req.body.requestId));
    } catch (error) { return accountingRouteError(res, error); }
  });
  app.get("/api/erp/accounting/fixed-assets", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const actor = await loadAccountingActor(String((req as any).user?.uid || ""));
      for (const id of accountingAssetPermissions) accountingPermission(actor, id);
      return res.json(await accountingFixedAssets(actor, req.query.entity));
    } catch (error) { return accountingRouteError(res, error); }
  });
  app.get("/api/erp/accounting/fixed-asset-rollforward", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const actor = await loadAccountingActor(String((req as any).user?.uid || ""));
      for (const id of accountingAssetPermissions) accountingPermission(actor, id);
      return res.json(await accountingFixedAssetRollforward(actor, req.query));
    } catch (error) { return accountingRouteError(res, error); }
  });
  app.get("/api/erp/accounting/fixed-asset-reconciliation", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const actor = await loadAccountingActor(String((req as any).user?.uid || ""));
      for (const id of accountingAssetPermissions) accountingPermission(actor, id);
      return res.json(await accountingFixedAssetReconciliation(actor, req.query.entity, req.query.cutoff));
    } catch (error) { return accountingRouteError(res, error); }
  });
  app.post("/api/erp/accounting/fixed-asset-mutations", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const actor = await loadAccountingActor(String((req as any).user?.uid || ""));
      const permissions: Record<string, string> = { create_register: "erp.action.manage-accounting",
        approve_register: "erp.action.post-journal", discard_register: "erp.action.manage-accounting",
        depreciate: "erp.action.create-journal", dispose: "erp.action.create-journal",
        reverse_event: "erp.action.create-journal", discard_draft: "erp.action.create-journal" };
      const permission = permissions[String(req.body?.payload?.action || "")];
      if (!permission) return res.status(400).json({ error: "Tindakan aset tidak valid." });
      for (const id of [...accountingAssetPermissions, permission]) accountingPermission(actor, id);
      return res.json(await mutateAccountingFixedAsset(actor, req.body.payload, req.body.requestId));
    } catch (error) { return accountingRouteError(res, error); }
  });
  const accountingDonationPermissions = ["donation.tab.transactions", "donation.field.donation-amounts", "donation.field.receipt-identifiers"];
  app.get("/api/erp/accounting/donation-reconciliation", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const actor = await loadAccountingActor(String((req as any).user?.uid || ""));
      for (const id of ["erp.field.accounting-amounts", ...accountingDonationPermissions]) accountingPermission(actor, id);
      return res.json(await accountingDonationReconciliation(actor, req.query));
    } catch (error) { return accountingRouteError(res, error); }
  });
  app.get("/api/erp/accounting/donations", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const actor = await loadAccountingActor(String((req as any).user?.uid || ""));
      for (const id of ["erp.field.accounting-amounts", ...accountingDonationPermissions]) accountingPermission(actor, id);
      return res.json(await accountingDonations(actor, req.query.entity, req.query.at, req.query.id));
    } catch (error) { return accountingRouteError(res, error); }
  });
  app.post("/api/erp/accounting/donation-mutations", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const actor = await loadAccountingActor(String((req as any).user?.uid || ""));
      const permissions: Record<string, string> = { create_rule: "erp.action.manage-accounting",
        approve_rule: "erp.action.post-journal", create_journal: "erp.action.create-journal" };
      const permission = permissions[String(req.body?.payload?.action || "")];
      if (!permission) return res.status(400).json({ error: "Tindakan donasi tidak valid." });
      for (const id of [permission, "erp.field.accounting-amounts", ...accountingDonationPermissions]) accountingPermission(actor, id);
      return res.json(await mutateAccountingDonation(actor, req.body.payload, req.body.requestId));
    } catch (error) { return accountingRouteError(res, error); }
  });
  app.get("/api/erp/accounting/bank", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const actor = await loadAccountingActor(String((req as any).user?.uid || ""));
      accountingPermission(actor, "erp.field.accounting-amounts");
      return res.json(await accountingBank(actor, req.query.entity, req.query.id));
    } catch (error) { return accountingRouteError(res, error); }
  });
  app.get("/api/erp/accounting/bank-statement", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const actor = await loadAccountingActor(String((req as any).user?.uid || ""));
      accountingPermission(actor, "erp.field.accounting-amounts");
      return res.json(await accountingBankStatement(actor, req.query.entity, req.query.id));
    } catch (error) { return accountingRouteError(res, error); }
  });
  app.post("/api/erp/accounting/bank-mutations", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const actor = await loadAccountingActor(String((req as any).user?.uid || ""));
      const permissions: Record<string, string> = { create: "erp.action.create-journal", match: "erp.action.create-journal", match_group: "erp.action.create-journal",
        unmatch: "erp.action.create-journal", approve: "erp.action.post-journal" };
      const permission = permissions[String(req.body?.payload?.action || "")];
      if (!permission) return res.status(400).json({ error: "Tindakan rekonsiliasi tidak valid." });
      for (const id of [permission, "erp.field.accounting-amounts"]) accountingPermission(actor, id);
      return res.json(await mutateAccountingBank(actor, req.body.payload, req.body.requestId));
    } catch (error) { return accountingRouteError(res, error); }
  });
  app.get("/api/erp/accounting/reports", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const actor = await loadAccountingActor(String((req as any).user?.uid || ""));
      accountingPermission(actor, "erp.field.accounting-amounts");
      return res.json(await accountingReports(actor, req.query.entity));
    } catch (error) { return accountingRouteError(res, error); }
  });
  app.get("/api/erp/accounting/report-run", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const actor = await loadAccountingActor(String((req as any).user?.uid || ""));
      accountingPermission(actor, "erp.field.accounting-amounts");
      return res.json(await accountingReportRun(actor, req.query.entity, req.query.id));
    } catch (error) { return accountingRouteError(res, error); }
  });
  app.get("/api/erp/accounting/report-preview", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const actor = await loadAccountingActor(String((req as any).user?.uid || ""));
      accountingPermission(actor, "erp.field.accounting-amounts");
      return res.json(await accountingReportPreview(actor, req.query));
    } catch (error) { return accountingRouteError(res, error); }
  });
  app.get("/api/erp/accounting/report-mapping-diagnostics", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const actor = await loadAccountingActor(String((req as any).user?.uid || ""));
      accountingPermission(actor, "erp.field.accounting-amounts");
      return res.json(await accountingReportMappingDiagnostics(actor, req.query));
    } catch (error) { return accountingRouteError(res, error); }
  });
  app.post("/api/erp/accounting/report-mutations", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const actor = await loadAccountingActor(String((req as any).user?.uid || ""));
      const permissions: Record<string, string> = {
        create_template: "erp.action.manage-accounting", approve_template: "erp.action.post-journal",
        tag_cashflow: "erp.action.post-journal", save_report: "erp.action.create-journal", approve_report: "erp.action.post-journal",
      };
      const permission = permissions[String(req.body?.payload?.action || "")];
      if (!permission) return res.status(400).json({ error: "Tindakan laporan tidak valid." });
      for (const id of [permission, "erp.field.accounting-amounts"]) accountingPermission(actor, id);
      return res.json(await mutateAccountingReport(actor, req.body.payload, req.body.requestId));
    } catch (error) { return accountingRouteError(res, error); }
  });
  app.post("/api/erp/accounting/mutations", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const actor = await loadAccountingActor(String((req as any).user?.uid || ""));
      const actionPermissions: Record<string, string> = {
        create_entity: "erp.action.manage-accounting", link_unit: "erp.action.manage-accounting",
        create_account: "erp.action.manage-accounting", set_account_active: "erp.action.manage-accounting",
        create_fund: "erp.action.manage-accounting", create_period: "erp.action.manage-accounting",
        create_dimension: "erp.action.manage-accounting",
        close_period: "erp.action.close-period", reopen_period: "erp.action.reopen-period",
        create_journal: "erp.action.create-journal", reverse_journal: "erp.action.create-journal",
        discard_journal: "erp.action.create-journal", post_journal: "erp.action.post-journal",
      };
      const permission = actionPermissions[String(req.body?.payload?.action || "")];
      if (!permission) return res.status(400).json({ error: "Tindakan akuntansi tidak valid." });
      accountingPermission(actor, permission);
      if (["create_journal", "reverse_journal", "post_journal"].includes(req.body.payload.action)) {
        accountingPermission(actor, "erp.field.accounting-amounts");
      }
      return res.json(await mutateAccounting(actor, req.body.payload, req.body.requestId));
    } catch (error) { return accountingRouteError(res, error); }
  });

  app.get("/api/erp/budget/snapshot", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!financeRuntimeEnabled || !financeBudgetRuntimeEnabled) {
      return res.status(503).json({ error: FEATURE_UNAVAILABLE_MESSAGE });
    }
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const viewValue = String(req.query.view || "budget").trim();
      if (!(ERP_BUDGET_VIEWS as readonly string[]).includes(viewValue)) return res.status(400).json({ error: "Bagian Keuangan dan Anggaran tidak valid." });
      const actor = await loadFinanceBudgetActor(uid, viewValue as ErpBudgetView);
      const snapshot = await getSupabaseFinanceBudgetSnapshot(actor.tenantId, actor.uid, actor.role);
      return res.json(projectFinanceBudgetSnapshot(snapshot, actor.access));
    } catch (error) { return financeBudgetRouteError(res, error); }
  });

  app.post("/api/erp/budget/mutations", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!financeRuntimeEnabled || !financeBudgetRuntimeEnabled) {
      return res.status(503).json({ error: FEATURE_UNAVAILABLE_MESSAGE });
    }
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const action = String(req.body?.action || "");
      const view: ErpBudgetView = action === "approve" ? "approvals" : "budget";
      const actor = await loadFinanceBudgetActor(uid, view);
      const actionPermission: Record<string, string> = {
        save_draft: "erp.action.manage-plans",
        approve: "erp.action.approve-plans",
        close: "erp.action.close-plans",
        map_legacy_unit: "erp.action.map-legacy-unit",
      };
      const permissionId = actionPermission[action];
      if (!permissionId) return res.status(400).json({ error: "Tindakan anggaran tidak valid." });
      requireFinanceBudgetPermission(actor, permissionId);
      const result = await mutateSupabaseFinanceBudget(actor.tenantId, actor.uid, actor.role, req.body);
      return res.status(result?.alreadyApplied ? 200 : result?.status === "draft" ? 201 : 200).json(result);
    } catch (error) { return financeBudgetRouteError(res, error); }
  });

  app.get("/api/enterprise/units/snapshot", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!enterpriseUnitsRuntimeEnabled) {
      return res.status(503).json({ error: FEATURE_UNAVAILABLE_MESSAGE });
    }
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const viewValue = String(req.query.view || "dashboard").trim();
      if (!(ENTERPRISE_VIEWS as readonly string[]).includes(viewValue)) return res.status(400).json({ error: "Bagian Manajemen Multi-Unit tidak valid." });
      const actor = await loadEnterpriseUnitsActor(uid, viewValue as EnterpriseView);
      const snapshot = await getSupabaseEnterpriseUnitsSnapshot(actor.tenantId, actor.uid, actor.role);
      return res.json(projectEnterpriseUnitsSnapshot(snapshot, actor.access));
    } catch (error) { return enterpriseUnitsRouteError(res, error); }
  });

  app.post("/api/enterprise/units/mutations", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!enterpriseUnitsRuntimeEnabled) {
      return res.status(503).json({ error: FEATURE_UNAVAILABLE_MESSAGE });
    }
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadEnterpriseUnitsActor(uid, "registry");
      requireEnterprisePermission(actor, "enterprise.action.manage-units");
      const result = await mutateSupabaseEnterpriseUnit(actor.tenantId, actor.uid, actor.role, req.body);
      return res.status(result?.alreadyApplied ? 200 : req.body?.action === "create" ? 201 : 200).json(result);
    } catch (error) { return enterpriseUnitsRouteError(res, error); }
  });

  app.get("/api/enterprise/master-data/unit-assignment/unmapped", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!enterpriseUnitsRuntimeEnabled || !masterDataRuntimeEnabled) {
      return res.status(503).json({ error: FEATURE_UNAVAILABLE_MESSAGE });
    }
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadEnterpriseUnitsMasterDataActor(uid);
      const snapshot = await getSupabaseUnmappedMasterDataUnits(actor.tenantId, actor.uid, actor.role, req.query.offset);
      return res.json(projectEnterpriseUnmappedMasterData(snapshot, actor.access));
    } catch (error) { return enterpriseUnitsRouteError(res, error); }
  });

  app.post("/api/enterprise/master-data/unit-assignment", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!enterpriseUnitsRuntimeEnabled || !masterDataRuntimeEnabled) {
      return res.status(503).json({ error: FEATURE_UNAVAILABLE_MESSAGE });
    }
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadEnterpriseUnitsMasterDataActor(uid, true);
      const result = await assignSupabaseMasterDataUnit(actor.tenantId, actor.uid, actor.role, req.body);
      return res.json(result);
    } catch (error) { return enterpriseUnitsRouteError(res, error); }
  });

  app.get("/api/enterprise/finance/unit-assignment/unmapped", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!enterpriseUnitsRuntimeEnabled || !financeRuntimeEnabled) {
      return res.status(503).json({ error: FEATURE_UNAVAILABLE_MESSAGE });
    }
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadEnterpriseUnitsFinanceActor(uid);
      const snapshot = await getSupabaseUnmappedFinanceExpenses(actor.tenantId, actor.uid, actor.role, req.query.offset);
      return res.json(projectEnterpriseUnmappedFinance(snapshot, actor.access));
    } catch (error) { return enterpriseUnitsRouteError(res, error); }
  });

  app.post("/api/enterprise/finance/unit-assignment", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!enterpriseUnitsRuntimeEnabled || !financeRuntimeEnabled) {
      return res.status(503).json({ error: FEATURE_UNAVAILABLE_MESSAGE });
    }
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadEnterpriseUnitsFinanceActor(uid, true);
      const result = await assignSupabaseLegacyFinanceExpenseUnit(actor.tenantId, actor.uid, actor.role, req.body);
      return res.json(result);
    } catch (error) { return enterpriseUnitsRouteError(res, error); }
  });

  app.get("/api/enterprise/finance/snapshot", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!enterpriseUnitsRuntimeEnabled || !financeRuntimeEnabled) return res.status(503).json({ error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const viewValue = String(req.query.view || "").trim();
      if (!(viewValue === "transfers" || viewValue === "billing" || viewValue === "analytics")) {
        return res.status(400).json({ error: "Bagian laporan antar-unit tidak valid." });
      }
      const view = viewValue as EnterpriseView;
      const actor = await loadEnterpriseUnitsFinanceActor(uid, false, view);
      const snapshot = await listSupabaseFinanceSnapshot(actor.tenantId, actor.uid, actor.role);
      return res.json(projectEnterpriseFinanceSnapshot(snapshot, actor.access, view));
    } catch (error) { return enterpriseUnitsRouteError(res, error); }
  });

  const requireGatewayActor = async (uid: string) => {
    const actor = await loadFinanceActor(uid);
    if (!["Admin", "SuperAdmin"].includes(actor.role)) throw new SupabaseFinanceError(403, "Akses gateway ditolak.");
    for (const permission of ["finance.tab.gateway", "finance.action.create-gateway-payment",
      "finance.tab.bills", "finance.field.student-billing"]) requireFinanceRolePermission(actor, permission);
    return actor;
  };
  app.get("/api/finance/gateway", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!financeRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const actor = await requireGatewayActor(String((req as any).user?.uid || ""));
      return res.json(gatewayAvailability(actor.tenantId));
    } catch (error) { return financeRouteError(res, error); }
  });
  app.post("/api/finance/gateway/payments", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!financeRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const actor = await requireGatewayActor(String((req as any).user?.uid || ""));
      return res.json(await createGatewayPayment(actor.tenantId, actor.uid, actor.role, req.body?.billId, req.body?.bank, req.body?.provider));
    } catch (error) { return financeRouteError(res, error); }
  });
  app.get("/api/finance/gateway/payments", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!financeRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const actor = await requireGatewayActor(String((req as any).user?.uid || ""));
      return res.json(await listGatewayPayments(actor.tenantId));
    } catch (error) { return financeRouteError(res, error); }
  });
  app.post("/api/finance/gateway/status", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!financeRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const actor = await requireGatewayActor(String((req as any).user?.uid || ""));
      return res.json(await refreshGatewayPayment(actor.tenantId, String(req.body?.orderId || "")));
    } catch (error) { return financeRouteError(res, error); }
  });
  const requireMidtransSignature: express.RequestHandler = (req, res, next) => {
    if (!midtransConfigs().length) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    if (!midtransNotificationConfig(req.body || {})) return res.status(401).json({ error: "Notifikasi tidak valid." });
    next();
  };
  app.post("/api/finance/gateway/midtrans/notification", requireMidtransSignature, limitExpensiveRead, async (req, res) => {
    if (!financeRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      await receiveMidtransNotification(req.body || {});
      return res.status(200).json({ received: true });
    } catch (error) { return financeRouteError(res, error); }
  });
  const requireXenditSignature: express.RequestHandler = (req, res, next) => {
    if (!xenditConfigs().length) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    if (!xenditNotificationConfig(req.get("x-callback-token"))) return res.status(401).json({ error: "Notifikasi tidak valid." });
    next();
  };
  app.post("/api/finance/gateway/xendit/notification", requireXenditSignature, limitExpensiveRead, async (req, res) => {
    if (!financeRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      await receiveXenditNotification(req.get("x-callback-token"), req.body || {});
      return res.status(200).json({ received: true });
    } catch (error) { return financeRouteError(res, error); }
  });

  app.post("/api/finance/bills", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!financeRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadFinanceActor(uid);
      requireFinanceRolePermission(actor, "finance.tab.bills");
      requireFinanceRolePermission(actor, "finance.field.student-billing");
      requireFinanceRolePermission(actor, "finance.action.issue-bill");
      const result = await createSupabaseFinanceBills(actor.tenantId, actor.uid, actor.role, req.body?.batch);
      return res.status(201).json(result);
    } catch (error) { return financeRouteError(res, error); }
  });

  app.post("/api/finance/installments", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!financeRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadFinanceActor(uid);
      requireFinanceRolePermission(actor, "finance.tab.bills");
      requireFinanceRolePermission(actor, "finance.field.student-billing");
      requireFinanceRolePermission(actor, "finance.action.issue-bill");
      const result = await createSupabaseFinanceBills(actor.tenantId, actor.uid, actor.role, req.body?.batch, true);
      return res.status(201).json(result);
    } catch (error) { return financeRouteError(res, error); }
  });

  app.post("/api/finance/expenses", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!financeRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadFinanceActor(uid);
      const scope = req.body?.offlineScope;
      if (scope !== undefined && (!scope || scope.tenantId !== actor.tenantId || scope.actorId !== actor.uid)) {
        return res.status(403).json({ error: "Akun atau pesantren antrean tidak sesuai." });
      }
      requireFinanceRolePermission(actor, "finance.tab.expenses");
      requireFinanceRolePermission(actor, "finance.field.expense-requests");
      requireFinanceRolePermission(actor, "finance.action.submit-expense");
      const result = await createSupabaseFinanceExpense(actor.tenantId, actor.uid, actor.role, actor.name, actor.organizationUnitId, req.body?.expense);
      return res.status(201).json(result);
    } catch (error) { return financeRouteError(res, error); }
  });

  app.post("/api/finance/expenses/review", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!financeRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadFinanceActor(uid);
      requireFinanceRolePermission(actor, "finance.tab.expenses");
      requireFinanceRolePermission(actor, "finance.action.approve-expense");
      const result = await reviewSupabaseFinanceExpense(actor.tenantId, actor.uid, actor.role, req.body?.review);
      return res.json(result);
    } catch (error) { return financeRouteError(res, error); }
  });

  const loadBillPortalActor = async (uid: string, manager: boolean) => {
    const actor = await loadFinanceActor(uid);
    if (manager ? !["Admin", "SuperAdmin"].includes(actor.role) : actor.role !== "Walisantri")
      throw new SupabaseFinanceError(403, "Akses pengingat tidak diberikan.");
    for (const id of ["finance.tab.bills", "finance.field.student-billing"])
      requireFinanceRolePermission(actor, id);
    if (manager) requireFinanceRolePermission(actor, "finance.action.schedule-bill-portal");
    return actor;
  };
  app.get("/api/finance/bill-portal", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!financeRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const actor = await loadBillPortalActor(String((req as any).user?.uid || ""), true);
      return res.json({ jobs: await listBillPortal(actor.tenantId, actor.uid, actor.role === "SuperAdmin" ? "super_admin" : "admin") });
    } catch (error) { return financeRouteError(res, error); }
  });
  app.post("/api/finance/bill-portal", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!financeRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const actor = await loadBillPortalActor(String((req as any).user?.uid || ""), true);
      const role = actor.role === "SuperAdmin" ? "super_admin" : "admin";
      if (req.body?.action === "cancel") return res.json({ cancelled: await cancelBillPortal(actor.tenantId, actor.uid, role, req.body.seriesId) });
      if (req.body?.action !== "schedule") return res.status(400).json({ error: "Tindakan pengingat tidak valid." });
      return res.json(await scheduleBillPortal(actor.tenantId, actor.uid, role, req.body.billId,
        req.body.scheduledAt, req.body.stepDays, req.body.repeatCount));
    } catch (error) { return financeRouteError(res, error); }
  });
  app.get("/api/finance/my-bill-reminders", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!financeRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const actor = await loadBillPortalActor(String((req as any).user?.uid || ""), false);
      return res.json({ reminders: await myBillPortal(actor.tenantId, actor.uid) });
    } catch (error) { return financeRouteError(res, error); }
  });
  app.post("/api/finance/my-bill-reminders", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!financeRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const actor = await loadBillPortalActor(String((req as any).user?.uid || ""), false);
      return res.json({ read: await readBillPortal(actor.tenantId, actor.uid, req.body?.id) });
    } catch (error) { return financeRouteError(res, error); }
  });

  app.get("/api/finance/bill-email", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!financeRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const actor = await loadFinanceActor(String((req as any).user?.uid || ""));
      for (const id of ["finance.tab.bills", "finance.field.student-billing", "finance.action.schedule-bill-email"])
        requireFinanceRolePermission(actor, id);
      const config = billEmailConfig();
      const history = await billEmailHistory(actor.tenantId, actor.uid, actor.role === "SuperAdmin" ? "super_admin" : "admin",
        { at: req.query.at, id: req.query.id, status: req.query.status });
      return res.json({ enabled: !!config?.tenants.includes(actor.tenantId.toLowerCase()), ...history });
    } catch (error) { return financeRouteError(res, error); }
  });
  app.post("/api/finance/bill-email", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!financeRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const actor = await loadFinanceActor(String((req as any).user?.uid || ""));
      for (const id of ["finance.tab.bills", "finance.field.student-billing", "finance.action.schedule-bill-email"])
        requireFinanceRolePermission(actor, id);
      const role = actor.role === "SuperAdmin" ? "super_admin" : "admin";
      if (req.body?.action === "cancel") return res.json({ cancelled: await cancelBillEmail(actor.tenantId, actor.uid, role, req.body.id) });
      if (req.body?.action === "cancel-series") return res.json({ cancelled: await cancelBillEmailSeries(actor.tenantId, actor.uid, role, req.body.id) });
      if (req.body?.action === "schedule-series") return res.json(await scheduleBillEmailSeries(actor.tenantId, actor.uid, role,
        req.body.billIds, req.body.scheduledAt, req.body.stepDays, req.body.repeatCount));
      if (req.body?.action !== "schedule") return res.status(400).json({ error: "Tindakan pengingat tidak valid." });
      return res.json(await scheduleBillEmail(actor.tenantId, actor.uid, role, req.body.billId, req.body.scheduledAt));
    } catch (error) { return financeRouteError(res, error); }
  });

  app.get("/api/finance/waivers", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!financeRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const actor = await loadFinanceActor(String((req as any).user?.uid || ""));
      for (const id of ["finance.tab.bills", "finance.field.student-billing"]) requireFinanceRolePermission(actor, id);
      if (!["finance.action.manage-waiver-policy", "finance.action.request-waiver", "finance.action.review-waiver"]
        .some(id => isRolePermissionAllowed(actor.role as UserRole, id, actor.modulePermissions))) {
        return res.status(403).json({ error: "Akses pembebasan ditolak." });
      }
      return res.json(await financeWaiverSnapshot(actor.tenantId, actor.uid, actor.role));
    } catch (error) { return financeRouteError(res, error); }
  });
  app.post("/api/finance/waivers", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!financeRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const actor = await loadFinanceActor(String((req as any).user?.uid || ""));
      const action = String(req.body?.payload?.action || "");
      const permission = action === "create_policy" || action === "disable_policy" ? "finance.action.manage-waiver-policy"
        : action === "request" ? "finance.action.request-waiver"
        : action === "approve" || action === "reject" ? "finance.action.review-waiver" : null;
      if (!permission) return res.status(400).json({ error: "Tindakan pembebasan tidak valid." });
      for (const id of ["finance.tab.bills", "finance.field.student-billing", permission]) requireFinanceRolePermission(actor, id);
      return res.json(await mutateFinanceWaiver(actor.tenantId, actor.uid, actor.role, req.body.requestId, req.body.payload));
    } catch (error) { return financeRouteError(res, error); }
  });
  app.all("/api/finance/bills/installment-payment", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!["GET", "POST"].includes(req.method)) return res.sendStatus(405);
    if (!financeRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadFinanceActor(uid);
      for (const id of ["finance.tab.bills", "finance.field.student-billing", "finance.action.review-payment"])
        requireFinanceRolePermission(actor, id);
      if (req.method === "GET") return res.json(await financeBillPaymentHistory(actor.tenantId, actor.uid, actor.role, String(req.query.billId || "")));
      return res.json(await recordSupabaseFinanceInstallment(actor.tenantId, actor.uid, actor.role, req.body?.payment));
    } catch (error) { return financeRouteError(res, error); }
  });

  app.post("/api/finance/bills/cashier", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!financeRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadFinanceActor(uid);
      requireFinanceRolePermission(actor, "finance.tab.bills");
      requireFinanceRolePermission(actor, "finance.field.student-billing");
      requireFinanceRolePermission(actor, "finance.action.review-payment");
      return res.json(await settleSupabaseFinanceCashier(actor.tenantId, actor.uid, actor.role, req.body?.cashier));
    } catch (error) { return financeRouteError(res, error); }
  });

  app.post("/api/finance/bills/review", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!financeRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadFinanceActor(uid);
      requireFinanceRolePermission(actor, "finance.tab.bills");
      requireFinanceRolePermission(actor, "finance.field.student-billing");
      requireFinanceRolePermission(actor, "finance.action.review-payment");
      const review = req.body?.review || {};
      const priorBill = review.action === "reject" ? await getSupabaseFinanceBill(actor.tenantId, String(review.billId || "")) : null;
      const result = await reviewSupabaseFinanceBill(actor.tenantId, actor.uid, actor.role, review);
      if (priorBill?.proof_storage_provider === "supabase" && typeof priorBill.proof_storage_path === "string") {
        try { await deleteSupabaseFinanceProof(priorBill.proof_storage_path); } catch { /* Private orphan cleanup can be retried by maintenance. */ }
      }
      return res.json(result);
    } catch (error) { return financeRouteError(res, error); }
  });

  app.post("/api/finance/lock", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!financeRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadFinanceActor(uid);
      requireFinanceRolePermission(actor, "finance.action.manage-lock");
      const result = await setSupabaseFinanceLock(actor.tenantId, actor.uid, actor.role, req.body?.lock);
      return res.json(result);
    } catch (error) { return financeRouteError(res, error); }
  });

  app.get("/api/master-data/audit", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!masterDataRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMasterDataActor(uid, "master-data");
      requireMasterDataAdmin(actor);
      requireActorRolePermission(actor, "master-data.tab.audit");
      return res.json(await listSupabaseMasterDataAuditPage(actor.tenantId, {
        cursor: req.query.cursor,
        pageSize: req.query.pageSize,
        action: req.query.action,
        entityType: req.query.entityType,
      }));
    } catch (error) { return masterDataRouteError(res, error); }
  });

  app.get("/api/master-data/structures", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!masterDataRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMasterDataActor(uid, "master-data");
      requireMasterDataAdmin(actor);
      requireAnyActorRolePermission(actor, [
        "master-data.tab.students", "master-data.tab.buildings", "master-data.tab.rooms",
        "master-data.tab.classes", "master-data.tab.structure-map",
      ]);
      const records = await listSupabaseMasterDataStructures(actor.tenantId);
      return res.json({ records: projectMasterDataStructureRecords(actor, records) });
    } catch (error) { return masterDataRouteError(res, error); }
  });

  const referenceDomainModule: Record<string, "master-data" | "academic" | "cbt" | "hris" | "finance" | "ga" | "healthcare" | "marketplace" | "cooperative" | "library"> = {
    academic_subject: "academic", academic_curriculum: "academic", academic_assessment_type: "academic",
    academic_grade_level: "master-data", cbt_question_template: "cbt", hris_job_title: "hris",
    facility_resource: "ga", finance_fee_type: "finance", finance_expense_category: "finance",
    marketplace_product_category: "marketplace", cooperative_product_category: "cooperative",
    cooperative_supplier_category: "cooperative", library_book_category: "library",
    healthcare_medicine_category: "healthcare", healthcare_medicine_unit: "healthcare",
    ga_asset_category: "ga", ga_inventory_category: "ga", ga_inventory_unit: "ga", kitchen_inventory_category: "ga",
  };
  const referenceDomainRuntimeEnabled: Record<string, boolean> = {
    academic_subject: academicRuntimeEnabled, academic_curriculum: academicRuntimeEnabled,
    academic_assessment_type: academicRuntimeEnabled, academic_grade_level: masterDataRuntimeEnabled,
    cbt_question_template: cbtRuntimeEnabled, hris_job_title: hrisRuntimeEnabled,
    facility_resource: generalAffairsRuntimeEnabled, finance_fee_type: financeRuntimeEnabled,
    finance_expense_category: financeRuntimeEnabled, marketplace_product_category: marketplaceRuntimeEnabled,
    cooperative_product_category: cooperativeRuntimeEnabled, cooperative_supplier_category: cooperativeRuntimeEnabled,
    library_book_category: libraryRuntimeEnabled, healthcare_medicine_category: healthcareRuntimeEnabled,
    healthcare_medicine_unit: healthcareRuntimeEnabled, ga_asset_category: generalAffairsRuntimeEnabled,
    ga_inventory_category: generalAffairsRuntimeEnabled, ga_inventory_unit: generalAffairsRuntimeEnabled,
    kitchen_inventory_category: generalAffairsRuntimeEnabled,
  };
  const requireReferenceDomainRuntimeEnabled = (domainValue: unknown) => {
    const domain = String(domainValue || "");
    if (!Object.prototype.hasOwnProperty.call(referenceDomainRuntimeEnabled, domain)) {
      throw new SupabaseReferenceCatalogError(400, "Jenis referensi tidak dikenal.");
    }
    if (!referenceDomainRuntimeEnabled[domain]) {
      throw new SupabaseReferenceCatalogError(503, FEATURE_UNAVAILABLE_MESSAGE);
    }
  };
  const loadReferenceCatalogAdmin = async (uid: string, domainValue: unknown) => {
    const domain = String(domainValue || "");
    const moduleId = referenceDomainModule[domain];
    if (!moduleId) throw new SupabaseReferenceCatalogError(400, "Jenis referensi tidak dikenal.");
    requireReferenceDomainRuntimeEnabled(domain);
    const profile = await getUserProfile(uid);
    const tenantId = String(profile?.tenantId || "").trim();
    if (!profile || String(profile.status || "").toLowerCase() !== "active" || !tenantId) {
      throw new SupabaseReferenceCatalogError(403, "Profil aktif dengan tenant valid diperlukan.");
    }
    if (!resolveUserModulePermissions(profile.role, profile.modulePermissions)[moduleId]) {
      throw new SupabaseReferenceCatalogError(403, "Akses modul pemilik referensi tidak diberikan kepada akun ini.");
    }
    if (!["Admin", "SuperAdmin"].includes(String(profile.role))) {
      throw new SupabaseReferenceCatalogError(403, "Perubahan referensi hanya tersedia untuk Admin tenant.");
    }
    if (moduleId === "master-data") {
      if (!isRolePermissionAllowed(profile.role as UserRole, "master-data.tab.students", profile.modulePermissions)
        || !isRolePermissionAllowed(profile.role as UserRole, "master-data.action.manage-references", profile.modulePermissions)) {
        throw new SupabaseReferenceCatalogError(403, "Pengelolaan referensi Data Induk tidak diberikan kepada akun ini.");
      }
    }
    if (domain === "hris_job_title"
      && (!isRolePermissionAllowed(profile.role as UserRole, "hris.action.manage-job-titles", profile.modulePermissions)
        || !isRolePermissionAllowed(profile.role as UserRole, "hris.tab.employees", profile.modulePermissions)
        || !isRolePermissionAllowed(profile.role as UserRole, "hris.field.job-title-catalog", profile.modulePermissions))) {
      throw new SupabaseReferenceCatalogError(403, "Pengelolaan daftar jabatan tidak diberikan kepada akun ini.");
    }
    if (domain === "facility_resource"
      && (!isRolePermissionAllowed(profile.role as UserRole, "ga.tab.facilities", profile.modulePermissions)
        || !isRolePermissionAllowed(profile.role as UserRole, "ga.action.manage-assets", profile.modulePermissions))) {
      throw new SupabaseReferenceCatalogError(403, "Pengelolaan daftar fasilitas tidak diberikan kepada akun ini.");
    }
    if (domain === "marketplace_product_category"
      && !isRolePermissionAllowed(profile.role as UserRole, "marketplace.action.manage-products", profile.modulePermissions)) {
      throw new SupabaseReferenceCatalogError(403, "Pengelolaan kategori produk Marketplace tidak diberikan kepada akun ini.");
    }
    if (["healthcare_medicine_category", "healthcare_medicine_unit"].includes(domain)
      && !isRolePermissionAllowed(profile.role as UserRole, "healthcare.action.manage-medicine-catalog", profile.modulePermissions)) {
      throw new SupabaseReferenceCatalogError(403, "Pengelolaan kategori obat tidak diberikan kepada akun ini.");
    }
    if (domain === "ga_asset_category"
      && (!isRolePermissionAllowed(profile.role as UserRole, "ga.tab.facilities", profile.modulePermissions)
        || !isRolePermissionAllowed(profile.role as UserRole, "ga.action.manage-assets", profile.modulePermissions))) {
      throw new SupabaseReferenceCatalogError(403, "Pengelolaan kategori aset tidak diberikan kepada akun ini.");
    }
    if (domain === "kitchen_inventory_category"
      && (!isRolePermissionAllowed(profile.role as UserRole, "ga.tab.kitchen", profile.modulePermissions)
        || !isRolePermissionAllowed(profile.role as UserRole, "ga.action.manage-kitchen", profile.modulePermissions))) {
      throw new SupabaseReferenceCatalogError(403, "Pengelolaan kategori bahan Kitchen tidak diberikan kepada akun ini.");
    }
    if (["ga_inventory_category", "ga_inventory_unit"].includes(domain)
      && (!isRolePermissionAllowed(profile.role as UserRole, "ga.tab.inventory", profile.modulePermissions)
        || !isRolePermissionAllowed(profile.role as UserRole, "ga.action.manage-inventory", profile.modulePermissions))) {
      throw new SupabaseReferenceCatalogError(403, "Pengelolaan referensi inventaris tidak diberikan kepada akun ini.");
    }
    if (domain === "cooperative_product_category"
      && (!isRolePermissionAllowed(profile.role as UserRole, "cooperative.tab.inventory", profile.modulePermissions)
        || !isRolePermissionAllowed(profile.role as UserRole, "cooperative.action.manage-product-categories", profile.modulePermissions))) {
      throw new SupabaseReferenceCatalogError(403, "Pengelolaan kategori produk koperasi tidak diberikan kepada akun ini.");
    }
    if (domain === "cooperative_supplier_category"
      && (!isRolePermissionAllowed(profile.role as UserRole, "cooperative.tab.suppliers", profile.modulePermissions)
        || !isRolePermissionAllowed(profile.role as UserRole, "cooperative.action.manage-supplier-categories", profile.modulePermissions))) {
      throw new SupabaseReferenceCatalogError(403, "Pengelolaan kategori pemasok koperasi tidak diberikan kepada akun ini.");
    }
    return { ...profile, uid, tenantId };
  };
  app.get("/api/master-data/references", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const domain = String(req.query.domain || "");
      if (!(REFERENCE_DOMAINS as readonly string[]).includes(domain)) throw new SupabaseReferenceCatalogError(400, "Jenis referensi tidak dikenal.");
      requireReferenceDomainRuntimeEnabled(domain);
      const moduleId = referenceDomainModule[domain];
      const profile = await getUserProfile(uid);
      const tenantId = String(profile?.tenantId || "").trim();
      if (!profile || String(profile.status || "").toLowerCase() !== "active" || !tenantId
        || !resolveUserModulePermissions(profile.role, profile.modulePermissions)[moduleId]) {
        throw new SupabaseOnboardingError(403, "Akses referensi tenant tidak diberikan kepada akun ini.");
      }
      if (["healthcare_medicine_category", "healthcare_medicine_unit"].includes(domain)
        && (!isRolePermissionAllowed(profile.role as UserRole, "healthcare.tab.medicines", profile.modulePermissions)
          || !isRolePermissionAllowed(profile.role as UserRole, "healthcare.field.medicine-inventory", profile.modulePermissions))) {
        throw new SupabaseOnboardingError(403, "Referensi obat tidak diberikan kepada akun ini.");
      }
      if (domain === "academic_grade_level"
        && (!isRolePermissionAllowed(profile.role as UserRole, "master-data.tab.students", profile.modulePermissions)
          || !isRolePermissionAllowed(profile.role as UserRole, "master-data.field.student-records", profile.modulePermissions))) {
        throw new SupabaseOnboardingError(403, "Referensi jenjang tidak diberikan kepada akun ini.");
      }
      if (domain === "ga_asset_category" && !isRolePermissionAllowed(profile.role as UserRole, "ga.tab.facilities", profile.modulePermissions)) {
        throw new SupabaseOnboardingError(403, "Kategori aset tidak diberikan kepada akun ini.");
      }
      if (domain === "facility_resource" && !isRolePermissionAllowed(profile.role as UserRole, "ga.tab.facilities", profile.modulePermissions)) {
        throw new SupabaseOnboardingError(403, "Daftar fasilitas tidak diberikan kepada akun ini.");
      }
      if (["ga_inventory_category", "ga_inventory_unit"].includes(domain)
        && !isRolePermissionAllowed(profile.role as UserRole, "ga.tab.inventory", profile.modulePermissions)) {
        throw new SupabaseOnboardingError(403, "Referensi inventaris tidak diberikan kepada akun ini.");
      }
      if (domain === "kitchen_inventory_category"
        && !isRolePermissionAllowed(profile.role as UserRole, "ga.tab.kitchen", profile.modulePermissions)) {
        throw new SupabaseOnboardingError(403, "Kategori bahan Kitchen tidak diberikan kepada akun ini.");
      }
      if (domain === "cooperative_product_category" && !isRolePermissionAllowed(profile.role as UserRole, "cooperative.tab.inventory", profile.modulePermissions)) {
        throw new SupabaseOnboardingError(403, "Kategori produk koperasi tidak diberikan kepada akun ini.");
      }
      if (domain === "cooperative_supplier_category" && !isRolePermissionAllowed(profile.role as UserRole, "cooperative.tab.suppliers", profile.modulePermissions)) {
        throw new SupabaseOnboardingError(403, "Kategori pemasok koperasi tidak diberikan kepada akun ini.");
      }
      if (domain === "marketplace_product_category"
        && !isRolePermissionAllowed(profile.role as UserRole, "marketplace.field.product-catalog", profile.modulePermissions)) {
        throw new SupabaseOnboardingError(403, "Kategori produk Marketplace tidak diberikan kepada akun ini.");
      }
      if (domain === "hris_job_title"
        && ((!isRolePermissionAllowed(profile.role as UserRole, "hris.tab.employees", profile.modulePermissions)
          && !isRolePermissionAllowed(profile.role as UserRole, "hris.tab.hiring", profile.modulePermissions))
          || !isRolePermissionAllowed(profile.role as UserRole, "hris.field.job-title-catalog", profile.modulePermissions))) {
        throw new SupabaseOnboardingError(403, "Daftar jabatan tidak diberikan kepada akun ini.");
      }
      const isAdmin = ["Admin", "SuperAdmin"].includes(String(profile.role));
      return res.json({ records: await listSupabaseReferenceItems(tenantId, domain, isAdmin && req.query.includeInactive === "true") });
    } catch (error) { return masterDataRouteError(res, error); }
  });
  app.put("/api/master-data/references/:domain/:referenceId", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadReferenceCatalogAdmin(uid, req.params.domain);
      const record = await saveSupabaseReferenceItem(actor.tenantId, uid, req.params.domain, req.params.referenceId, req.body?.record);
      return res.json({ record });
    } catch (error) { return masterDataRouteError(res, error); }
  });
  app.post("/api/master-data/references/:domain", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadReferenceCatalogAdmin(uid, req.params.domain);
      const record = await saveSupabaseReferenceItem(actor.tenantId, uid, req.params.domain, null, req.body?.record);
      return res.status(201).json({ record });
    } catch (error) { return masterDataRouteError(res, error); }
  });
  app.get("/api/master-data/naming-series", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!masterDataRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMasterDataActor(uid, "master-data");
      requireMasterDataAdmin(actor);
      requireActorRolePermission(actor, "master-data.tab.naming");
      return res.json({ records: await listSupabaseTenantNamingSeries(actor.tenantId) });
    } catch (error) { return masterDataRouteError(res, error); }
  });
  app.put("/api/master-data/naming-series/:seriesKey", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!masterDataRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMasterDataActor(uid, "master-data");
      requireMasterDataAdmin(actor);
      requireActorRolePermission(actor, "master-data.action.manage-naming-series");
      const body = req.body && typeof req.body === "object" && !Array.isArray(req.body) ? req.body : {};
      if (String(body.seriesKey || "") !== String(req.params.seriesKey || "")) {
        throw new SupabaseNamingSeriesError(400, "Kunci seri penomoran pada alamat dan data tidak cocok.");
      }
      const record = await saveSupabaseTenantNamingSeries(actor.tenantId, uid, body);
      return res.json({ record });
    } catch (error) { return masterDataRouteError(res, error); }
  });

  app.post("/api/master-data/structures/import/preview", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!masterDataRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMasterDataActor(uid, "master-data");
      requireMasterDataStructurePermission(actor, req.body?.category, "master-data.action.import-structures");
      return res.json(await previewSupabaseMasterDataStructureImport(actor.tenantId, req.body?.category, req.body?.rows));
    } catch (error) { return masterDataRouteError(res, error); }
  });

  app.post("/api/master-data/structures/import/apply", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!masterDataRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMasterDataActor(uid, "master-data");
      requireMasterDataStructurePermission(actor, req.body?.category, "master-data.action.import-structures");
      return res.json(await applySupabaseMasterDataStructureImport(actor.tenantId, uid, req.body?.category, req.body?.rows));
    } catch (error) { return masterDataRouteError(res, error); }
  });

  app.post("/api/master-data/structures/migrate", requireAuth, (_req, res) => {
    return res.status(410).json({
      code: "LEGACY_ARCHIVE_IMPORT_REMOVED",
      error: "Impor arsip lama telah dihentikan. Buat data awal langsung melalui modul ERP.",
    });
  });
  app.put("/api/master-data/structures/:category/:recordId", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!masterDataRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMasterDataActor(uid, "master-data");
      requireMasterDataStructurePermission(actor, req.params.category, "master-data.action.manage-structures");
      const record = await upsertSupabaseMasterDataStructure(actor.tenantId, req.params.category, req.params.recordId, req.body?.record, uid);
      return res.json({ record });
    } catch (error) { return masterDataRouteError(res, error); }
  });
  app.post("/api/master-data/structures/:category", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!masterDataRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMasterDataActor(uid, "master-data");
      requireMasterDataStructurePermission(actor, req.params.category, "master-data.action.manage-structures");
      const record = await upsertSupabaseMasterDataStructure(actor.tenantId, req.params.category, "", req.body?.record, uid);
      return res.status(201).json({ record });
    } catch (error) { return masterDataRouteError(res, error); }
  });

  app.delete("/api/master-data/structures/:category/:recordId", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!masterDataRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMasterDataActor(uid, "master-data");
      requireMasterDataStructurePermission(actor, req.params.category, "master-data.action.manage-structures");
      return res.json(await deleteSupabaseMasterDataStructure(actor.tenantId, req.params.category, req.params.recordId, uid));
    } catch (error) { return masterDataRouteError(res, error); }
  });

  app.get("/api/master-data/students", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!masterDataRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMasterDataActor(uid, "master-data");
      requireMasterDataStudentTab(actor);
      const rawStatuses = Array.isArray(req.query.status)
        ? req.query.status.map(String)
        : req.query.status == null ? [] : [String(req.query.status)];
      const result = await listSupabaseMasterDataStudentsPage(actor.tenantId, {
        page: req.query.page == null ? 1 : Number(req.query.page),
        pageSize: req.query.pageSize == null ? 10 : Number(req.query.pageSize),
        cursor: req.query.cursor,
        search: typeof req.query.search === "string" ? req.query.search : "",
        statuses: rawStatuses,
        gender: typeof req.query.gender === "string" ? req.query.gender : "ALL",
        grade: typeof req.query.grade === "string" ? req.query.grade : "",
        dormitory: typeof req.query.dormitory === "string" ? req.query.dormitory : "",
        completeness: typeof req.query.completeness === "string" ? req.query.completeness : "ALL",
      });
      return res.json({ ...result, records: result.records.map((record) => projectMasterDataStudentFields(actor, record)) });
    } catch (error) { return masterDataRouteError(res, error); }
  });

  app.get("/api/master-data/students/export", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Pragma", "no-cache");
    if (!masterDataRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMasterDataActor(uid, "master-data");
      requireMasterDataStudentTab(actor);
      requireActorRolePermission(actor, "master-data.action.export-students");
      const includeSensitive = req.query.includeSensitive === "true";
      if (includeSensitive) {
        requireActorRolePermission(actor, "master-data.field.student-identifiers");
        requireActorRolePermission(actor, "master-data.field.student-contact");
      }
      const records = await exportSupabaseMasterDataStudents(actor.tenantId, includeSensitive);
      return res.json({ records: records.map((record) => projectMasterDataStudentFields(actor, record)) });
    } catch (error) { return masterDataRouteError(res, error); }
  });

  app.post("/api/master-data/students/import/preview", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!masterDataRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMasterDataActor(uid, "master-data");
      requireMasterDataStudentTab(actor);
      requireActorRolePermission(actor, "master-data.action.import-students");
      return res.json(await previewSupabaseMasterDataStudentImport(actor.tenantId, uid, req.body?.rows));
    } catch (error) { return masterDataRouteError(res, error); }
  });

  app.post("/api/master-data/students/import/apply", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!masterDataRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMasterDataActor(uid, "master-data");
      requireMasterDataStudentTab(actor);
      requireActorRolePermission(actor, "master-data.action.import-students");
      return res.json(await applySupabaseMasterDataStudentImport(actor.tenantId, uid, req.body?.rows));
    } catch (error) { return masterDataRouteError(res, error); }
  });

  app.get("/api/master-data/students/:studentId", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!masterDataRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMasterDataActor(uid, "master-data");
      requireMasterDataStudentTab(actor);
      const record = await getSupabaseMasterDataStudent(actor.tenantId, req.params.studentId);
      return res.json({ record: projectMasterDataStudentFields(actor, record) });
    } catch (error) { return masterDataRouteError(res, error); }
  });

  app.put("/api/master-data/students/:studentId", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!masterDataRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMasterDataActor(uid, "master-data");
      requireMasterDataStudentTab(actor);
      requireActorRolePermission(actor, "master-data.action.manage-students");
      const record = await upsertSupabaseMasterDataStudent(actor.tenantId, req.params.studentId, req.body?.record, uid);
      return res.json({ record });
    } catch (error) { return masterDataRouteError(res, error); }
  });
  app.post("/api/master-data/students", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!masterDataRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMasterDataActor(uid, "master-data");
      requireMasterDataStudentTab(actor);
      requireActorRolePermission(actor, "master-data.action.manage-students");
      const record = await upsertSupabaseMasterDataStudent(actor.tenantId, "", req.body?.record, uid);
      return res.status(201).json({ record });
    } catch (error) { return masterDataRouteError(res, error); }
  });

  app.delete("/api/master-data/students/:studentId", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!masterDataRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMasterDataActor(uid, "master-data");
      requireMasterDataStudentTab(actor);
      requireActorRolePermission(actor, "master-data.action.manage-students");
      return res.json(await archiveSupabaseMasterDataStudent(actor.tenantId, req.params.studentId, uid));
    } catch (error) { return masterDataRouteError(res, error); }
  });

  app.post("/api/master-data/students/migrate", requireAuth, (_req, res) => {
    return res.status(410).json({
      code: "LEGACY_ARCHIVE_IMPORT_REMOVED",
      error: "Impor arsip lama telah dihentikan. Buat data awal langsung melalui modul ERP.",
    });
  });
  app.get("/api/boarding/snapshot", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!boardingRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMasterDataActor(uid, "boarding");
      requireActorRolePermission(actor, "boarding.tab.rooms");
      const snapshot = await listSupabaseBoardingSnapshot(actor.tenantId, actor);
      return res.json(snapshot);
    } catch (error) { return masterDataRouteError(res, error); }
  });

  app.put("/api/boarding/students/:studentId/room", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!boardingRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMasterDataActor(uid, "boarding");
      requireActorRolePermission(actor, "boarding.action.assign-room");
      const result = await assignSupabaseStudentRoom(actor.tenantId, req.params.studentId, req.body?.roomId ?? null, req.body?.buildingId ?? null, uid);
      return res.json(result);
    } catch (error) { return masterDataRouteError(res, error); }
  });

  app.get("/api/master-data/students/:studentId/room-history", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!boardingRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMasterDataActor(uid, "master-data");
      requireMasterDataStudentTab(actor);
      const records = await listSupabaseStudentRoomAssignmentHistory(actor.tenantId, req.params.studentId);
      return res.json({ records });
    } catch (error) { return masterDataRouteError(res, error); }
  });

  app.get("/api/boarding/visits", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!boardingPermitsRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const actor = await loadMasterDataActor(String((req as any).user?.uid || ""), "boarding");
      requireActorRolePermission(actor, "boarding.tab.visits");
      return res.json(await listBoardingVisits(actor));
    } catch (error) { return masterDataRouteError(res, error); }
  });
  app.post("/api/boarding/visits", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!boardingPermitsRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const actor = await loadMasterDataActor(String((req as any).user?.uid || ""), "boarding");
      requireActorRolePermission(actor, "boarding.tab.visits");
      requireActorRolePermission(actor, "boarding.field.visit-contacts");
      requireActorRolePermission(actor, "boarding.action.request-visit");
      return res.status(201).json(await requestBoardingVisit(actor, req.body));
    } catch (error) { return masterDataRouteError(res, error); }
  });
  app.post("/api/boarding/visit-spaces", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!boardingPermitsRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const actor = await loadMasterDataActor(String((req as any).user?.uid || ""), "boarding");
      requireActorRolePermission(actor, "boarding.tab.visits");
      requireActorRolePermission(actor, "boarding.field.visit-contacts");
      requireActorRolePermission(actor, "boarding.action.manage-visit-spaces");
      return res.json(await saveBoardingVisitSpace(actor, req.body));
    } catch (error) { return masterDataRouteError(res, error); }
  });
  app.post("/api/boarding/visits/:visitId/status", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!boardingPermitsRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const actor = await loadMasterDataActor(String((req as any).user?.uid || ""), "boarding");
      requireActorRolePermission(actor, "boarding.tab.visits");
      requireActorRolePermission(actor, "boarding.field.visit-contacts");
      requireActorRolePermission(actor, req.body?.status === "cancelled" ? "boarding.action.request-visit" : "boarding.action.process-visit");
      return res.json(await transitionBoardingVisit(actor, req.params.visitId, req.body));
    } catch (error) { return masterDataRouteError(res, error); }
  });

  app.get("/api/boarding/permits", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!boardingPermitsRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMasterDataActor(uid, "boarding");
      requireActorRolePermission(actor, "boarding.tab.permits");
      return res.json(await listSupabaseBoardingPermits(actor));
    } catch (error) { return masterDataRouteError(res, error); }
  });

  app.post("/api/boarding/permits", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!boardingPermitsRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMasterDataActor(uid, "boarding");
      requireActorRolePermission(actor, "boarding.tab.permits");
      requireActorRolePermission(actor, "boarding.action.request-permit");
      const scope = req.body?.offlineScope;
      if (scope !== undefined && (!scope || scope.tenantId !== actor.tenantId || scope.actorId !== uid)) {
        return res.status(403).json({ error: "Akun atau pesantren antrean tidak sesuai." });
      }
      const result = await requestSupabaseBoardingPermit(actor, req.body);
      return res.status(result.alreadyApplied ? 200 : 201).json(result);
    } catch (error) { return masterDataRouteError(res, error); }
  });

  app.post("/api/boarding/permits/:permitId/status", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!boardingPermitsRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMasterDataActor(uid, "boarding");
      requireActorRolePermission(actor, "boarding.action.process-permit");
      const result = await transitionSupabaseBoardingPermit(actor, req.params.permitId, req.body);
      return res.json(result);
    } catch (error) { return masterDataRouteError(res, error); }
  });

  app.post("/api/boarding/permits/migrate", requireAuth, (_req, res) => {
    return res.status(410).json({
      code: "LEGACY_ARCHIVE_IMPORT_REMOVED",
      error: "Impor arsip lama telah dihentikan. Buat data awal langsung melalui modul ERP.",
    });
  });

  app.get("/api/boarding/discipline", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!boardingDisciplineRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMasterDataActor(uid, "boarding");
      requireActorRolePermission(actor, "boarding.tab.discipline");
      return res.json(await listSupabaseBoardingDiscipline(actor));
    } catch (error) { return masterDataRouteError(res, error); }
  });

  app.post("/api/boarding/discipline", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!boardingDisciplineRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMasterDataActor(uid, "boarding");
      requireActorRolePermission(actor, "boarding.tab.discipline");
      requireActorRolePermission(actor, "boarding.action.record-discipline");
      const scope = req.body?.offlineScope;
      if (scope !== undefined && (!scope || scope.tenantId !== actor.tenantId || scope.actorId !== uid)) {
        return res.status(403).json({ error: "Akun atau pesantren antrean tidak sesuai." });
      }
      const result = await createSupabaseBoardingDiscipline(actor, req.body);
      return res.status(result.alreadyApplied ? 200 : 201).json(result);
    } catch (error) { return masterDataRouteError(res, error); }
  });

  app.post("/api/boarding/discipline/:incidentId/resolve", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!boardingDisciplineRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMasterDataActor(uid, "boarding");
      requireActorRolePermission(actor, "boarding.action.resolve-discipline");
      return res.json(await resolveSupabaseBoardingDiscipline(actor, req.params.incidentId, req.body));
    } catch (error) { return masterDataRouteError(res, error); }
  });

  app.post("/api/boarding/discipline/migrate", requireAuth, (_req, res) => {
    return res.status(410).json({
      code: "LEGACY_ARCHIVE_IMPORT_REMOVED",
      error: "Impor arsip lama telah dihentikan. Buat data awal langsung melalui modul ERP.",
    });
  });

  const counselingAssessmentRouteError = (res: express.Response, error: unknown) => {
    if (error instanceof IdentityUnavailableError) return res.status(503).json({ error: FEATURE_UNAVAILABLE_MESSAGE });
    if (error instanceof SupabaseCounselingAssessmentError) return res.status(error.status).json({ error: error.message });
    console.error("Supabase counseling assessment endpoint failed:", error instanceof Error ? error.message : "unknown error");
    return res.status(503).json({ error: FEATURE_UNAVAILABLE_MESSAGE });
  };

  app.get("/api/boarding/counseling/assessments/forms", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!boardingCounselingRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMasterDataActor(uid, "boarding");
      requireActorRolePermission(actor, "boarding.tab.counseling-interest");
      requireActorRolePermission(actor, "boarding.field.counseling-assessment-forms");
      if (actor.role === "Ustadz") requireActorRolePermission(actor, "boarding.action.read-counseling-assessment-results");
      return res.json({ forms: await listSupabaseCounselingAssessmentForms(actor) });
    } catch (error) { return counselingAssessmentRouteError(res, error); }
  });

  app.get("/api/boarding/counseling/assessments/students", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!boardingCounselingRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMasterDataActor(uid, "boarding");
      requireActorRolePermission(actor, "boarding.tab.counseling-interest");
      requireActorRolePermission(actor, "boarding.action.assign-counseling-assessments");
      requireActorRolePermission(actor, "boarding.field.counseling-assessment-student-identifiers");
      return res.json({ students: await listSupabaseCounselingAssessmentStudents(actor) });
    } catch (error) { return counselingAssessmentRouteError(res, error); }
  });

  app.get("/api/boarding/counseling/assessments/counselors", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!boardingCounselingRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMasterDataActor(uid, "boarding");
      requireActorRolePermission(actor, "boarding.tab.counseling-interest");
      requireActorRolePermission(actor, "boarding.action.manage-counseling-assessments");
      return res.json({ counselors: await listSupabaseCounselingAssessmentCounselors(actor) });
    } catch (error) { return counselingAssessmentRouteError(res, error); }
  });

  app.post("/api/boarding/counseling/assessments/forms", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!boardingCounselingRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMasterDataActor(uid, "boarding");
      requireActorRolePermission(actor, "boarding.tab.counseling-interest");
      requireActorRolePermission(actor, "boarding.action.manage-counseling-assessments");
      requireActorRolePermission(actor, "boarding.field.counseling-assessment-forms");
      const result = await createSupabaseCounselingAssessmentForm(actor, req.body);
      return res.status(result.alreadyApplied ? 200 : 201).json(result);
    } catch (error) { return counselingAssessmentRouteError(res, error); }
  });

  app.post("/api/boarding/counseling/assessments/forms/:formId/publish", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!boardingCounselingRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMasterDataActor(uid, "boarding");
      requireActorRolePermission(actor, "boarding.tab.counseling-interest");
      requireActorRolePermission(actor, "boarding.action.manage-counseling-assessments");
      requireActorRolePermission(actor, "boarding.field.counseling-assessment-forms");
      return res.json(await publishSupabaseCounselingAssessmentForm(actor, req.params.formId, req.body?.action));
    } catch (error) { return counselingAssessmentRouteError(res, error); }
  });

  app.get("/api/boarding/counseling/assessments/assignments", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!boardingCounselingRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMasterDataActor(uid, "boarding");
      requireActorRolePermission(actor, "boarding.tab.counseling-interest");
      requireActorRolePermission(actor, "boarding.field.counseling-assessment-forms");
      if (actor.role === "Santri") requireActorRolePermission(actor, "boarding.action.complete-counseling-assessment");
      else requireActorRolePermission(actor, "boarding.action.read-counseling-assessment-results");
      return res.json({ assignments: await listSupabaseCounselingAssessmentAssignments(actor) });
    } catch (error) { return counselingAssessmentRouteError(res, error); }
  });

  app.post("/api/boarding/counseling/assessments/assignments", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!boardingCounselingRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMasterDataActor(uid, "boarding");
      requireActorRolePermission(actor, "boarding.tab.counseling-interest");
      requireActorRolePermission(actor, "boarding.action.assign-counseling-assessments");
      requireActorRolePermission(actor, "boarding.field.counseling-assessment-student-identifiers");
      const result = await assignSupabaseCounselingAssessment(actor, req.body);
      return res.status(result.alreadyApplied ? 200 : 201).json(result);
    } catch (error) { return counselingAssessmentRouteError(res, error); }
  });

  app.post("/api/boarding/counseling/assessments/assignments/:assignmentId/submit", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!boardingCounselingRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMasterDataActor(uid, "boarding");
      requireActorRolePermission(actor, "boarding.tab.counseling-interest");
      requireActorRolePermission(actor, "boarding.action.complete-counseling-assessment");
      requireActorRolePermission(actor, "boarding.field.counseling-assessment-forms");
      const result = await submitSupabaseCounselingAssessment(actor, req.params.assignmentId, req.body);
      return res.status(result.alreadyApplied ? 200 : 201).json(result);
    } catch (error) { return counselingAssessmentRouteError(res, error); }
  });

  app.get("/api/boarding/counseling/assessments/forms/:formId/report", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!boardingCounselingRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMasterDataActor(uid, "boarding");
      requireActorRolePermission(actor, "boarding.tab.counseling-interest");
      requireActorRolePermission(actor, "boarding.action.read-counseling-assessment-results");
      requireActorRolePermission(actor, "boarding.field.counseling-assessment-responses");
      return res.json(await getSupabaseCounselingAssessmentReport(actor, req.params.formId));
    } catch (error) { return counselingAssessmentRouteError(res, error); }
  });

  const counselingProgramRouteError = (res: express.Response, error: unknown) => {
    if (error instanceof IdentityUnavailableError) return res.status(503).json({ error: FEATURE_UNAVAILABLE_MESSAGE });
    if (error instanceof SupabaseCounselingProgramError) return res.status(error.status).json({ error: error.message });
    console.error("Supabase counseling program endpoint failed:", error instanceof Error ? error.message : "unknown error");
    return res.status(503).json({ error: FEATURE_UNAVAILABLE_MESSAGE });
  };

  app.get("/api/boarding/counseling/programs", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!boardingCounselingRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMasterDataActor(uid, "boarding");
      requireActorRolePermission(actor, "boarding.tab.counseling-programs");
      requireActorRolePermission(actor, "boarding.field.counseling-programs");
      return res.json(await listSupabaseCounselingPrograms(actor));
    } catch (error) { return counselingProgramRouteError(res, error); }
  });

  app.get("/api/boarding/counseling/programs/students", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!boardingCounselingRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMasterDataActor(uid, "boarding");
      requireActorRolePermission(actor, "boarding.tab.counseling-programs");
      requireActorRolePermission(actor, "boarding.action.record-counseling-service-attendance");
      requireActorRolePermission(actor, "boarding.field.counseling-service-student-identifiers");
      return res.json({ students: await listSupabaseCounselingServiceStudents(actor) });
    } catch (error) { return counselingProgramRouteError(res, error); }
  });

  app.get("/api/boarding/counseling/programs/facilitators", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!boardingCounselingRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMasterDataActor(uid, "boarding");
      requireActorRolePermission(actor, "boarding.tab.counseling-programs");
      requireActorRolePermission(actor, "boarding.action.manage-counseling-programs");
      requireActorRolePermission(actor, "boarding.field.counseling-programs");
      return res.json({ facilitators: await listSupabaseCounselingServiceFacilitators(actor) });
    } catch (error) { return counselingProgramRouteError(res, error); }
  });

  app.post("/api/boarding/counseling/programs", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!boardingCounselingRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMasterDataActor(uid, "boarding");
      requireActorRolePermission(actor, "boarding.tab.counseling-programs");
      requireActorRolePermission(actor, "boarding.action.manage-counseling-programs");
      requireActorRolePermission(actor, "boarding.field.counseling-programs");
      const result = await createSupabaseCounselingProgram(actor, req.body);
      return res.status(result.alreadyApplied ? 200 : 201).json(result);
    } catch (error) { return counselingProgramRouteError(res, error); }
  });

  app.post("/api/boarding/counseling/programs/:programId/status", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!boardingCounselingRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMasterDataActor(uid, "boarding");
      requireActorRolePermission(actor, "boarding.tab.counseling-programs");
      requireActorRolePermission(actor, "boarding.action.manage-counseling-programs");
      requireActorRolePermission(actor, "boarding.field.counseling-programs");
      return res.json(await setSupabaseCounselingProgramStatus(actor, req.params.programId, req.body?.action, req.body?.clientRequestId));
    } catch (error) { return counselingProgramRouteError(res, error); }
  });

  app.post("/api/boarding/counseling/programs/service-sessions", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!boardingCounselingRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMasterDataActor(uid, "boarding");
      requireActorRolePermission(actor, "boarding.tab.counseling-programs");
      requireActorRolePermission(actor, "boarding.action.manage-counseling-programs");
      requireActorRolePermission(actor, "boarding.field.counseling-programs");
      const result = await createSupabaseCounselingServiceSession(actor, req.body);
      return res.status(result.alreadyApplied ? 200 : 201).json(result);
    } catch (error) { return counselingProgramRouteError(res, error); }
  });

  app.post("/api/boarding/counseling/programs/service-sessions/:sessionId/attendance", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!boardingCounselingRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMasterDataActor(uid, "boarding");
      requireActorRolePermission(actor, "boarding.tab.counseling-programs");
      requireActorRolePermission(actor, "boarding.action.record-counseling-service-attendance");
      requireActorRolePermission(actor, "boarding.field.counseling-service-student-identifiers");
      const result = await recordSupabaseCounselingServiceAttendance(actor, { ...req.body, sessionId: req.params.sessionId });
      return res.status(result.alreadyApplied ? 200 : 201).json(result);
    } catch (error) { return counselingProgramRouteError(res, error); }
  });

  const counselingAppointmentRouteError = (res: express.Response, error: unknown) => {
    if (error instanceof IdentityUnavailableError) return res.status(503).json({ error: FEATURE_UNAVAILABLE_MESSAGE });
    if (error instanceof SupabaseCounselingAppointmentError) return res.status(error.status).json({ error: error.message });
    console.error("Supabase counseling appointment endpoint failed:", error instanceof Error ? error.message : "unknown error");
    return res.status(503).json({ error: FEATURE_UNAVAILABLE_MESSAGE });
  };

  app.get("/api/boarding/counseling/appointments", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!boardingCounselingRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMasterDataActor(uid, "boarding");
      requireActorRolePermission(actor, "boarding.tab.counseling-appointments");
      return res.json({ appointments: await listSupabaseCounselingAppointmentRequests(actor) });
    } catch (error) { return counselingAppointmentRouteError(res, error); }
  });

  app.get("/api/boarding/counseling/appointments/students", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!boardingCounselingRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMasterDataActor(uid, "boarding");
      requireActorRolePermission(actor, "boarding.tab.counseling-appointments");
      if (["Santri", "Walisantri"].includes(actor.role)) requireActorRolePermission(actor, "boarding.action.request-counseling-appointment");
      else {
        requireActorRolePermission(actor, "boarding.action.manage-counseling-appointments");
        requireActorRolePermission(actor, "boarding.field.counseling-appointment-identifiers");
      }
      return res.json({ students: await listSupabaseCounselingAppointmentStudents(actor) });
    } catch (error) { return counselingAppointmentRouteError(res, error); }
  });

  app.get("/api/boarding/counseling/appointments/counselors", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!boardingCounselingRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMasterDataActor(uid, "boarding");
      requireActorRolePermission(actor, "boarding.tab.counseling-appointments");
      requireActorRolePermission(actor, "boarding.action.manage-counseling-appointments");
      requireActorRolePermission(actor, "boarding.field.counseling-appointment-identifiers");
      return res.json({ counselors: await listSupabaseCounselingAppointmentCounselors(actor) });
    } catch (error) { return counselingAppointmentRouteError(res, error); }
  });

  app.post("/api/boarding/counseling/appointments", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!boardingCounselingRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMasterDataActor(uid, "boarding");
      requireActorRolePermission(actor, "boarding.tab.counseling-appointments");
      if (["Santri", "Walisantri"].includes(actor.role)) requireActorRolePermission(actor, "boarding.action.request-counseling-appointment");
      else {
        requireActorRolePermission(actor, "boarding.action.manage-counseling-appointments");
        requireActorRolePermission(actor, "boarding.field.counseling-appointment-identifiers");
      }
      const result = await createSupabaseCounselingAppointmentRequest(actor, req.body);
      return res.status(result.alreadyApplied ? 200 : 201).json(result);
    } catch (error) { return counselingAppointmentRouteError(res, error); }
  });

  app.post("/api/boarding/counseling/appointments/:requestId/decision", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!boardingCounselingRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMasterDataActor(uid, "boarding");
      requireActorRolePermission(actor, "boarding.tab.counseling-appointments");
      if (["Santri", "Walisantri"].includes(actor.role)) requireActorRolePermission(actor, "boarding.action.request-counseling-appointment");
      else {
        requireActorRolePermission(actor, "boarding.action.manage-counseling-appointments");
        requireActorRolePermission(actor, "boarding.field.counseling-appointment-identifiers");
      }
      const result = await decideSupabaseCounselingAppointmentRequest(actor, req.params.requestId, req.body);
      return res.json(result);
    } catch (error) { return counselingAppointmentRouteError(res, error); }
  });

  const counselingCaseRouteError = (res: express.Response, error: unknown) => {
    if (error instanceof IdentityUnavailableError) return res.status(503).json({ error: FEATURE_UNAVAILABLE_MESSAGE });
    if (error instanceof SupabaseCounselingCaseError) return res.status(error.status).json({ error: error.message });
    console.error("Supabase counseling case endpoint failed:", error instanceof Error ? error.message : "unknown error");
    return res.status(503).json({ error: FEATURE_UNAVAILABLE_MESSAGE });
  };

  const counselingStudentRecordRouteError = (res: express.Response, error: unknown) => {
    if (error instanceof IdentityUnavailableError) return res.status(503).json({ error: FEATURE_UNAVAILABLE_MESSAGE });
    if (error instanceof SupabaseCounselingStudentRecordError) return res.status(error.status).json({ error: error.message });
    console.error("Supabase counseling student record endpoint failed:", error instanceof Error ? error.message : "unknown error");
    return res.status(503).json({ error: FEATURE_UNAVAILABLE_MESSAGE });
  };

  app.get("/api/boarding/counseling/student-record/students", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!boardingCounselingRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMasterDataActor(uid, "boarding");
      requireActorRolePermission(actor, "boarding.tab.counseling-student-record");
      requireActorRolePermission(actor, "boarding.action.read-counseling-student-record");
      requireActorRolePermission(actor, "boarding.field.counseling-profile-identifiers");
      const students = await listSupabaseCounselingStudentDirectory(actor.tenantId,
        isRolePermissionAllowed(actor.role as UserRole, "boarding.field.student-identifiers", actor.modulePermissions));
      return res.json({ students });
    } catch (error) { return counselingStudentRecordRouteError(res, error); }
  });

  app.get("/api/boarding/counseling/student-record/students/:studentId", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!boardingCounselingRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMasterDataActor(uid, "boarding");
      requireActorRolePermission(actor, "boarding.tab.counseling-student-record");
      requireActorRolePermission(actor, "boarding.action.read-counseling-student-record");
      requireActorRolePermission(actor, "boarding.field.counseling-profile-identifiers");
      const can = (id: string) => isRolePermissionAllowed(actor.role as UserRole, id, actor.modulePermissions);
      const access = {
        identifiers: can("boarding.field.student-identifiers"),
        academic: academicRuntimeEnabled && can("boarding.field.counseling-profile-academic"),
        attendance: academicRuntimeEnabled && can("boarding.field.counseling-profile-attendance"),
        healthGrowth: healthcareRuntimeEnabled && can("boarding.field.counseling-profile-health-growth"),
        healthDental: healthcareRuntimeEnabled && can("boarding.field.counseling-profile-health-dental"),
        discipline: boardingDisciplineRuntimeEnabled && can("boarding.field.counseling-profile-discipline"),
        family: can("boarding.field.counseling-profile-family"),
        caseStatus: can("boarding.field.counseling-profile-case-status")
          && can("boarding.action.read-counseling-case-status") && can("boarding.field.counseling-case-status"),
      };
      const counselingStatuses = access.caseStatus ? await listSupabaseCounselingCaseStatuses(actor) : [];
      const record = await getSupabaseCounselingStudentRecord({ tenantId: actor.tenantId, studentId: req.params.studentId, access, counselingStatuses });
      for (const [key, enabled] of Object.entries({ academic: academicRuntimeEnabled, attendance: academicRuntimeEnabled,
        growth: healthcareRuntimeEnabled, dental: healthcareRuntimeEnabled, discipline: boardingDisciplineRuntimeEnabled })) {
        const source = record.sources[key as keyof typeof record.sources] as { state: string };
        if (!enabled && source.state === "restricted") source.state = "module_unavailable";
      }
      return res.json(record);
    } catch (error) { return counselingStudentRecordRouteError(res, error); }
  });

  app.get("/api/boarding/counseling/reports/early-warning", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!boardingCounselingRuntimeEnabled || !academicRuntimeEnabled || !boardingDisciplineRuntimeEnabled) {
      return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: "Laporan deteksi dini menunggu modul Akademik, Kedisiplinan, dan Konseling aktif." });
    }
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMasterDataActor(uid, "boarding");
      requireActorRolePermission(actor, "boarding.tab.counseling-early-warning");
      requireActorRolePermission(actor, "boarding.action.read-counseling-early-warning");
      for (const permission of ["boarding.field.counseling-profile-identifiers", "boarding.field.counseling-profile-academic",
        "boarding.field.counseling-profile-attendance", "boarding.field.counseling-profile-discipline",
        "boarding.field.counseling-profile-case-status", "boarding.action.read-counseling-case-status", "boarding.field.counseling-case-status"]) {
        requireActorRolePermission(actor, permission);
      }
      const cases = await listSupabaseCounselingCaseStatuses(actor);
      return res.json(await getSupabaseCounselingEarlyWarningReport(actor.tenantId, cases));
    } catch (error) { return counselingStudentRecordRouteError(res, error); }
  });

  app.get("/api/boarding/counseling/reports/workload", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!boardingCounselingRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMasterDataActor(uid, "boarding");
      requireActorRolePermission(actor, "boarding.tab.counseling-workload");
      requireActorRolePermission(actor, "boarding.action.read-counseling-workload");
      requireActorRolePermission(actor, "boarding.field.counseling-workload");
      const counselors = await listSupabaseCounselingWorkload(actor, req.query.from, req.query.to);
      return res.json({ counselors });
    } catch (error) { return counselingCaseRouteError(res, error); }
  });

  app.get("/api/boarding/counseling/cases/statuses", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!boardingCounselingRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMasterDataActor(uid, "boarding");
      requireActorRolePermission(actor, "boarding.tab.counseling-cases");
      requireActorRolePermission(actor, "boarding.action.read-counseling-case-status");
      requireActorRolePermission(actor, "boarding.field.counseling-case-status");
      requireActorRolePermission(actor, "boarding.field.counseling-student-identifiers");
      return res.json({ cases: await listSupabaseCounselingCaseStatuses(actor) });
    } catch (error) { return counselingCaseRouteError(res, error); }
  });

  app.post("/api/boarding/counseling/cases/:sessionId/status", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!boardingCounselingRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMasterDataActor(uid, "boarding");
      requireActorRolePermission(actor, "boarding.tab.counseling-cases");
      requireActorRolePermission(actor, "boarding.action.manage-counseling-case-status");
      requireActorRolePermission(actor, "boarding.field.counseling-case-status");
      requireActorRolePermission(actor, "boarding.field.counseling-student-identifiers");
      return res.json(await setSupabaseCounselingCaseStatus(actor, { ...req.body, sessionId: req.params.sessionId }));
    } catch (error) { return counselingCaseRouteError(res, error); }
  });

  app.get("/api/boarding/counseling/referrals", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!boardingCounselingRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMasterDataActor(uid, "boarding");
      requireActorRolePermission(actor, "boarding.tab.counseling-referrals");
      requireActorRolePermission(actor, "boarding.action.read-counseling-referrals");
      requireActorRolePermission(actor, "boarding.field.counseling-referral-identifiers");
      return res.json({ referrals: await listSupabaseCounselingReferrals(actor) });
    } catch (error) { return counselingCaseRouteError(res, error); }
  });

  app.get("/api/boarding/counseling/referrals/students", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!boardingCounselingRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMasterDataActor(uid, "boarding");
      requireActorRolePermission(actor, "boarding.tab.counseling-referrals");
      requireActorRolePermission(actor, "boarding.action.submit-counseling-referral");
      requireActorRolePermission(actor, "boarding.field.counseling-referral-student-identifiers");
      return res.json({ students: await listSupabaseCounselingReferralStudents(actor) });
    } catch (error) { return counselingCaseRouteError(res, error); }
  });

  app.get("/api/boarding/counseling/referrals/counselors", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!boardingCounselingRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMasterDataActor(uid, "boarding");
      requireActorRolePermission(actor, "boarding.tab.counseling-referrals");
      requireActorRolePermission(actor, "boarding.action.assign-counseling-referrals");
      requireActorRolePermission(actor, "boarding.field.counseling-referral-identifiers");
      requireActorRolePermission(actor, "boarding.field.counseling-referral-student-identifiers");
      return res.json({ counselors: await listSupabaseCounselingReferralCounselors(actor, req.query.studentId) });
    } catch (error) { return counselingCaseRouteError(res, error); }
  });

  app.post("/api/boarding/counseling/referrals", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!boardingCounselingRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMasterDataActor(uid, "boarding");
      requireActorRolePermission(actor, "boarding.tab.counseling-referrals");
      requireActorRolePermission(actor, "boarding.action.submit-counseling-referral");
      requireActorRolePermission(actor, "boarding.field.counseling-referral-student-identifiers");
      const result = await createSupabaseCounselingReferral(actor, req.body);
      return res.status(result.alreadyApplied ? 200 : 201).json(result);
    } catch (error) { return counselingCaseRouteError(res, error); }
  });

  app.post("/api/boarding/counseling/referrals/:referralId/transition", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!boardingCounselingRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMasterDataActor(uid, "boarding");
      requireActorRolePermission(actor, "boarding.tab.counseling-referrals");
      requireActorRolePermission(actor, "boarding.action.manage-counseling-referrals");
      requireActorRolePermission(actor, "boarding.field.counseling-referral-identifiers");
      if (req.body?.action === "assign") requireActorRolePermission(actor, "boarding.action.assign-counseling-referrals");
      if (req.body?.action === "refer_external") requireActorRolePermission(actor, "boarding.field.counseling-referral-external-provider");
      return res.json(await transitionSupabaseCounselingReferral(actor, req.params.referralId, req.body));
    } catch (error) { return counselingCaseRouteError(res, error); }
  });

  app.get("/api/boarding/counseling", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!boardingCounselingRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMasterDataActor(uid, "boarding");
      requireActorRolePermission(actor, "boarding.tab.counseling");
      requireActorRolePermission(actor, "boarding.field.counseling-student-identifiers");
      requireActorRolePermission(actor, "boarding.field.counseling-notes");
      return res.json(await listSupabaseBoardingCounseling(actor));
    } catch (error) { return masterDataRouteError(res, error); }
  });

  app.get("/api/boarding/counseling/mediation-baps", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!boardingCounselingRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMasterDataActor(uid, "boarding");
      requireActorRolePermission(actor, "boarding.tab.counseling");
      requireActorRolePermission(actor, "boarding.field.counseling-student-identifiers");
      requireActorRolePermission(actor, "boarding.field.counseling-notes");
      const baps = await listSupabaseBoardingCounselingMediationBaps(actor);
      return res.json({ baps });
    } catch (error) { return masterDataRouteError(res, error); }
  });

  app.post("/api/boarding/counseling/mediation-baps", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!boardingCounselingRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMasterDataActor(uid, "boarding");
      requireActorRolePermission(actor, "boarding.tab.counseling");
      requireActorRolePermission(actor, "boarding.action.record-counseling");
      requireActorRolePermission(actor, "boarding.field.counseling-student-identifiers");
      requireActorRolePermission(actor, "boarding.field.counseling-notes");
      const result = await createSupabaseBoardingCounselingMediationBap(actor, req.body);
      return res.status(result.alreadyApplied ? 200 : 201).json(result);
    } catch (error) { return masterDataRouteError(res, error); }
  });

  app.get("/api/boarding/counseling/counselors", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!boardingCounselingRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMasterDataActor(uid, "boarding");
      requireActorRolePermission(actor, "boarding.tab.counseling");
      requireActorRolePermission(actor, "boarding.action.manage-counseling-assignees");
      requireActorRolePermission(actor, "boarding.field.counseling-student-identifiers");
      requireActorRolePermission(actor, "boarding.field.counseling-notes");
      const counselors = await listSupabaseBoardingCounselorCandidates(actor, req.query.studentId, req.query.sessionId);
      return res.json({ counselors });
    } catch (error) { return masterDataRouteError(res, error); }
  });

  app.get("/api/boarding/counseling/students", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!boardingCounselingRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMasterDataActor(uid, "boarding");
      requireActorRolePermission(actor, "boarding.tab.counseling");
      requireActorRolePermission(actor, "boarding.action.record-counseling");
      requireActorRolePermission(actor, "boarding.field.counseling-student-identifiers");
      requireActorRolePermission(actor, "boarding.field.counseling-notes");
      const students = await listSupabaseBoardingCounselingStudents(actor);
      return res.json({ students });
    } catch (error) { return masterDataRouteError(res, error); }
  });

  app.get("/api/boarding/counseling/guardians", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!boardingCounselingRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMasterDataActor(uid, "boarding");
      requireActorRolePermission(actor, "boarding.tab.counseling");
      requireActorRolePermission(actor, "boarding.action.record-counseling");
      requireActorRolePermission(actor, "boarding.field.counseling-student-identifiers");
      requireActorRolePermission(actor, "boarding.field.counseling-notes");
      const guardians = await listSupabaseBoardingCounselingGuardians(actor, req.query.studentId);
      return res.json({ guardians });
    } catch (error) { return masterDataRouteError(res, error); }
  });

  app.get("/api/boarding/counseling/consent-requests", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!boardingCounselingRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMasterDataActor(uid, "boarding");
      if (actor.role === "Santri" || actor.role === "Walisantri") {
        requireActorRolePermission(actor, "boarding.tab.counseling-consent");
      } else {
        requireActorRolePermission(actor, "boarding.tab.counseling");
        requireActorRolePermission(actor, "boarding.field.counseling-student-identifiers");
      }
      const requests = await listSupabaseBoardingCounselingConsentRequests(actor);
      return res.json({ requests });
    } catch (error) { return masterDataRouteError(res, error); }
  });

  app.get("/api/boarding/counseling/shared-summaries", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!boardingCounselingRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMasterDataActor(uid, "boarding");
      requireActorRolePermission(actor, "boarding.tab.counseling-consent");
      requireActorRolePermission(actor, "boarding.action.read-counseling-summary");
      const summaries = await listSupabaseBoardingCounselingSharedSummaries(actor);
      return res.json({ summaries });
    } catch (error) { return masterDataRouteError(res, error); }
  });

  app.post("/api/boarding/counseling/consent-requests", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!boardingCounselingRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMasterDataActor(uid, "boarding");
      requireActorRolePermission(actor, "boarding.tab.counseling");
      requireActorRolePermission(actor, "boarding.action.record-counseling");
      requireActorRolePermission(actor, "boarding.field.counseling-student-identifiers");
      requireActorRolePermission(actor, "boarding.field.counseling-notes");
      if (req.body?.caseVisibility === "assigned_counselors") {
        requireActorRolePermission(actor, "boarding.action.manage-counseling-assignees");
      }
      const result = await createSupabaseBoardingCounselingConsentRequest(actor, req.body);
      return res.status(result.alreadyApplied ? 200 : 201).json(result);
    } catch (error) { return masterDataRouteError(res, error); }
  });

  app.post("/api/boarding/counseling/consent-requests/:requestId/decision", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!boardingCounselingRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMasterDataActor(uid, "boarding");
      requireActorRolePermission(actor, "boarding.tab.counseling-consent");
      requireActorRolePermission(actor, "boarding.action.respond-counseling-consent");
      const result = await respondSupabaseBoardingCounselingConsentRequest(actor, req.params.requestId, req.body);
      return res.json(result);
    } catch (error) { return masterDataRouteError(res, error); }
  });

  app.post("/api/boarding/counseling", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!boardingCounselingRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMasterDataActor(uid, "boarding");
      requireActorRolePermission(actor, "boarding.tab.counseling");
      requireActorRolePermission(actor, "boarding.action.record-counseling");
      requireActorRolePermission(actor, "boarding.field.counseling-student-identifiers");
      requireActorRolePermission(actor, "boarding.field.counseling-notes");
      if (req.body?.caseVisibility === "assigned_counselors") {
        requireActorRolePermission(actor, "boarding.action.manage-counseling-assignees");
      }
      const result = await createSupabaseBoardingCounseling(actor, req.body);
      return res.status(result.alreadyApplied ? 200 : 201).json(result);
    } catch (error) { return masterDataRouteError(res, error); }
  });

  app.put("/api/boarding/counseling/:sessionId/shared-summary", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!boardingCounselingRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMasterDataActor(uid, "boarding");
      requireActorRolePermission(actor, "boarding.tab.counseling");
      requireActorRolePermission(actor, "boarding.action.publish-counseling-summary");
      requireActorRolePermission(actor, "boarding.field.counseling-student-identifiers");
      requireActorRolePermission(actor, "boarding.field.counseling-notes");
      const result = await setSupabaseBoardingCounselingSharedSummary(actor, req.params.sessionId, req.body);
      return res.status(result.alreadyApplied ? 200 : 201).json(result);
    } catch (error) { return masterDataRouteError(res, error); }
  });

  app.get("/api/boarding/counseling/access-reviews", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!boardingCounselingRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMasterDataActor(uid, "boarding");
      requireActorRolePermission(actor, "boarding.tab.counseling");
      requireActorRolePermission(actor, "boarding.action.review-counseling-access");
      const reviews = await listSupabaseBoardingCounselingAccessReviews(actor);
      return res.json({ reviews });
    } catch (error) { return masterDataRouteError(res, error); }
  });

  app.post("/api/boarding/counseling/access-reviews", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!boardingCounselingRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMasterDataActor(uid, "boarding");
      requireActorRolePermission(actor, "boarding.tab.counseling");
      requireActorRolePermission(actor, "boarding.action.review-counseling-access");
      const review = await recordSupabaseBoardingCounselingAccessReview(actor, req.body?.reviewMonth);
      return res.status(review.alreadyApplied ? 200 : 201).json(review);
    } catch (error) { return masterDataRouteError(res, error); }
  });

  app.get("/api/boarding/counseling/access-events", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!boardingCounselingRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMasterDataActor(uid, "boarding");
      requireActorRolePermission(actor, "boarding.tab.counseling");
      requireActorRolePermission(actor, "boarding.action.review-counseling-access");
      const page = await listSupabaseBoardingCounselingAccessEvents(
        actor, req.query.reviewMonth, req.query.offset, req.query.limit,
      );
      return res.json(page);
    } catch (error) { return masterDataRouteError(res, error); }
  });

  app.get("/api/boarding/counseling/:sessionId/corrections", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!boardingCounselingRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMasterDataActor(uid, "boarding");
      requireActorRolePermission(actor, "boarding.tab.counseling");
      requireActorRolePermission(actor, "boarding.field.counseling-student-identifiers");
      requireActorRolePermission(actor, "boarding.field.counseling-notes");
      const corrections = await listSupabaseBoardingCounselingCorrections(actor, req.params.sessionId);
      return res.json({ corrections });
    } catch (error) { return masterDataRouteError(res, error); }
  });

  app.post("/api/boarding/counseling/:sessionId/corrections", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!boardingCounselingRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMasterDataActor(uid, "boarding");
      requireActorRolePermission(actor, "boarding.tab.counseling");
      requireActorRolePermission(actor, "boarding.action.correct-counseling");
      requireActorRolePermission(actor, "boarding.field.counseling-student-identifiers");
      requireActorRolePermission(actor, "boarding.field.counseling-notes");
      const correction = await appendSupabaseBoardingCounselingCorrection(actor, req.params.sessionId, req.body);
      return res.status(correction.alreadyApplied ? 200 : 201).json(correction);
    } catch (error) { return masterDataRouteError(res, error); }
  });

  app.put("/api/boarding/counseling/:sessionId/counselors", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!boardingCounselingRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMasterDataActor(uid, "boarding");
      requireActorRolePermission(actor, "boarding.tab.counseling");
      requireActorRolePermission(actor, "boarding.action.manage-counseling-assignees");
      requireActorRolePermission(actor, "boarding.field.counseling-student-identifiers");
      requireActorRolePermission(actor, "boarding.field.counseling-notes");
      const result = await setSupabaseBoardingCaseCounselors(
        actor, req.params.sessionId, req.body?.counselorUserIds, req.body?.clientRequestId,
      );
      return res.json(result);
    } catch (error) { return masterDataRouteError(res, error); }
  });

  app.put("/api/boarding/counseling/:sessionId/output-policy", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!boardingCounselingRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMasterDataActor(uid, "boarding");
      requireActorRolePermission(actor, "boarding.tab.counseling");
      requireActorRolePermission(actor, "boarding.action.manage-counseling-output");
      requireActorRolePermission(actor, "boarding.field.counseling-student-identifiers");
      requireActorRolePermission(actor, "boarding.field.counseling-notes");
      const result = await setSupabaseBoardingCounselingCaseOutputPolicy(
        actor, req.params.sessionId, req.body?.printEnabled, req.body?.exportEnabled, req.body?.clientRequestId,
      );
      return res.json(result);
    } catch (error) { return masterDataRouteError(res, error); }
  });

  app.post("/api/boarding/counseling/:sessionId/output-requests", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!boardingCounselingRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMasterDataActor(uid, "boarding");
      requireActorRolePermission(actor, "boarding.tab.counseling");
      requireActorRolePermission(actor, "boarding.field.counseling-student-identifiers");
      requireActorRolePermission(actor, "boarding.field.counseling-notes");
      if (req.body?.outputType === "print") requireActorRolePermission(actor, "boarding.action.print-counseling");
      else if (req.body?.outputType === "export") requireActorRolePermission(actor, "boarding.action.export-counseling");
      else return res.status(400).json({ error: "Jenis keluaran kasus tidak valid." });
      const result = await auditSupabaseBoardingCounselingOutputRequest(
        actor, req.params.sessionId, req.body.outputType, req.body?.clientRequestId,
      );
      return res.json(result);
    } catch (error) { return masterDataRouteError(res, error); }
  });

  app.put("/api/boarding/counseling/:sessionId/attachment-policy", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!boardingCounselingRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMasterDataActor(uid, "boarding");
      requireActorRolePermission(actor, "boarding.tab.counseling");
      requireActorRolePermission(actor, "boarding.action.manage-counseling-attachments");
      requireActorRolePermission(actor, "boarding.field.counseling-student-identifiers");
      requireActorRolePermission(actor, "boarding.field.counseling-notes");
      const result = await setSupabaseBoardingCounselingAttachmentsEnabled(
        actor, req.params.sessionId, req.body?.enabled, req.body?.clientRequestId,
      );
      return res.json(result);
    } catch (error) { return masterDataRouteError(res, error); }
  });

  app.get("/api/boarding/counseling/:sessionId/attachments", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store, private");
    if (!boardingCounselingRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMasterDataActor(uid, "boarding");
      requireActorRolePermission(actor, "boarding.tab.counseling");
      requireAnyActorRolePermission(actor, [
        "boarding.action.read-counseling-attachments", "boarding.action.manage-counseling-attachments",
      ]);
      requireActorRolePermission(actor, "boarding.field.counseling-student-identifiers");
      requireActorRolePermission(actor, "boarding.field.counseling-notes");
      return res.json({ attachments: await listSupabaseBoardingCounselingAttachments(actor, req.params.sessionId) });
    } catch (error) { return masterDataRouteError(res, error); }
  });

  app.post("/api/boarding/counseling/:sessionId/attachments", requireAuth,
    express.raw({ type: ["application/pdf", "image/png", "image/jpeg"], limit: "10mb" }), async (req, res) => {
      res.setHeader("Cache-Control", "no-store, private");
      if (!boardingCounselingRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
      try {
        const uid = String((req as any).user?.uid || "");
        if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
        const actor = await loadMasterDataActor(uid, "boarding");
        requireActorRolePermission(actor, "boarding.tab.counseling");
        requireActorRolePermission(actor, "boarding.action.manage-counseling-attachments");
        requireActorRolePermission(actor, "boarding.field.counseling-student-identifiers");
        requireActorRolePermission(actor, "boarding.field.counseling-notes");
        const result = await uploadSupabaseBoardingCounselingAttachment(
          actor, req.params.sessionId, req.get("X-Counseling-Request-Id"), req.body, req.get("Content-Type"),
        );
        return res.status(result.alreadyApplied ? 200 : 201).json(result);
      } catch (error) { return masterDataRouteError(res, error); }
    });

  app.get("/api/boarding/counseling/:sessionId/attachments/:attachmentId", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store, private");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Content-Security-Policy", "sandbox");
    if (!boardingCounselingRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMasterDataActor(uid, "boarding");
      requireActorRolePermission(actor, "boarding.tab.counseling");
      requireAnyActorRolePermission(actor, [
        "boarding.action.read-counseling-attachments", "boarding.action.manage-counseling-attachments",
      ]);
      requireActorRolePermission(actor, "boarding.field.counseling-student-identifiers");
      requireActorRolePermission(actor, "boarding.field.counseling-notes");
      const result = await readSupabaseBoardingCounselingAttachment(
        actor, req.params.sessionId, req.params.attachmentId,
      );
      const extension = result.contentType === "application/pdf" ? "pdf" : result.contentType === "image/png" ? "png" : "jpg";
      res.setHeader("Content-Type", result.contentType);
      res.setHeader("Content-Length", String(result.fileSize));
      res.setHeader("Content-Disposition", `attachment; filename="lampiran-konseling-${req.params.sessionId.slice(0, 8)}.${extension}"`);
      return res.status(200).send(result.bytes);
    } catch (error) { return masterDataRouteError(res, error); }
  });

  app.get("/api/boarding/attendance", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!boardingAttendanceRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMasterDataActor(uid, "boarding");
      requireActorRolePermission(actor, "boarding.tab.attendance");
      return res.json(await getSupabaseBoardingAttendance(actor, req.query.date));
    } catch (error) { return masterDataRouteError(res, error); }
  });

  app.post("/api/boarding/attendance", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!boardingAttendanceRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMasterDataActor(uid, "boarding");
      requireActorRolePermission(actor, "boarding.action.mark-attendance");
      const scope = req.body?.offlineScope;
      if (scope !== undefined && (!scope || scope.tenantId !== actor.tenantId || scope.actorId !== uid)) {
        return res.status(403).json({ error: "Akun atau pesantren antrean tidak sesuai." });
      }
      return res.json(await setSupabaseBoardingAttendance(actor, req.body, scope !== undefined));
    } catch (error) { return masterDataRouteError(res, error); }
  });

  app.post("/api/boarding/attendance/migrate", requireAuth, (_req, res) => {
    return res.status(410).json({
      code: "LEGACY_ARCHIVE_IMPORT_REMOVED",
      error: "Impor arsip lama telah dihentikan. Buat data awal langsung melalui modul ERP.",
    });
  });

  app.get("/api/boarding/gate-devices", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!boardingAttendanceRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMasterDataActor(uid, "boarding");
      requireActorRolePermission(actor, "boarding.tab.gate-events");
      return res.json({ devices: await listSupabaseBoardingGateDevices(actor) });
    } catch (error) { return masterDataRouteError(res, error); }
  });

  app.post("/api/boarding/gate-devices", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!boardingAttendanceRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMasterDataActor(uid, "boarding");
      requireActorRolePermission(actor, "boarding.tab.gate-events");
      requireActorRolePermission(actor, "boarding.action.manage-gate-devices");
      const result = await createSupabaseBoardingGateDevice(actor, req.body);
      return res.status(result.alreadyApplied ? 200 : 201).json(result);
    } catch (error) { return masterDataRouteError(res, error); }
  });

  app.post("/api/boarding/gate-devices/status", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!boardingAttendanceRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMasterDataActor(uid, "boarding");
      requireActorRolePermission(actor, "boarding.tab.gate-events");
      requireActorRolePermission(actor, "boarding.action.manage-gate-devices");
      return res.json(await setSupabaseBoardingGateDeviceStatus(actor, req.body));
    } catch (error) { return masterDataRouteError(res, error); }
  });

  app.get("/api/boarding/gate-events", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!boardingAttendanceRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMasterDataActor(uid, "boarding");
      requireActorRolePermission(actor, "boarding.tab.gate-events");
      requireActorRolePermission(actor, "boarding.field.student-identifiers");
      const events = await listSupabaseBoardingGateEvents(actor, req.query.from, req.query.to, req.query.deviceId);
      return res.json({ events });
    } catch (error) { return masterDataRouteError(res, error); }
  });

  app.post("/api/boarding/gate-events/import", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!boardingAttendanceRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMasterDataActor(uid, "boarding");
      requireActorRolePermission(actor, "boarding.tab.gate-events");
      requireActorRolePermission(actor, "boarding.action.import-gate-events");
      if (req.body?.apply !== undefined && typeof req.body.apply !== "boolean") {
        return res.status(400).json({ error: "Status penerapan impor tidak valid." });
      }
      const result = await importSupabaseBoardingGateEvents(actor, req.body, req.body?.apply === true);
      return res.json(result);
    } catch (error) { return masterDataRouteError(res, error); }
  });

  app.get("/api/boarding/staff-assignments", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!boardingAssignmentsRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMasterDataActor(uid, "boarding");
      requireActorRolePermission(actor, "boarding.tab.assignments");
      return res.json(await listSupabaseBoardingStaffAssignments(actor));
    } catch (error) { return masterDataRouteError(res, error); }
  });

  app.post("/api/boarding/staff-assignments/unit-mapping", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!boardingAssignmentsRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMasterDataActor(uid, "boarding");
      requireActorRolePermission(actor, "boarding.action.assign-staff");
      const result = await assignSupabaseBoardingLocationUnit(actor, req.body);
      return res.status(result.alreadyApplied ? 200 : 201).json(result);
    } catch (error) { return masterDataRouteError(res, error); }
  });

  app.post("/api/boarding/staff-assignments", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!boardingAssignmentsRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMasterDataActor(uid, "boarding");
      requireActorRolePermission(actor, "boarding.action.assign-staff");
      const result = await setSupabaseBoardingStaffAssignment(actor, req.body);
      return res.json(result);
    } catch (error) { return masterDataRouteError(res, error); }
  });

  app.get("/api/boarding/facility-ops", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!boardingFacilityOpsRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMasterDataActor(uid, "boarding");
      requireActorRolePermission(actor, "boarding.tab.facility-ops");
      return res.json(await listSupabaseBoardingFacilityOps(actor));
    } catch (error) { return masterDataRouteError(res, error); }
  });

  app.post("/api/boarding/facility-ops/audits", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!boardingFacilityOpsRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMasterDataActor(uid, "boarding");
      requireActorRolePermission(actor, "boarding.action.record-audit");
      const result = await createSupabaseBoardingCleanlinessAudit(actor, req.body);
      return res.status(result.alreadyApplied ? 200 : 201).json(result);
    } catch (error) { return masterDataRouteError(res, error); }
  });

  app.post("/api/boarding/facility-ops/tickets", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!boardingFacilityOpsRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMasterDataActor(uid, "boarding");
      requireActorRolePermission(actor, "boarding.action.create-facility-ticket");
      actor.name = String(actor.name || actor.email || "Pengguna");
      const result = await createSupabaseBoardingFacilityTicket(actor, req.body);
      return res.status(result.alreadyApplied ? 200 : 201).json(result);
    } catch (error) { return masterDataRouteError(res, error); }
  });

  app.post("/api/boarding/facility-ops/tickets/:ticketId/resolve", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!boardingFacilityOpsRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadMasterDataActor(uid, "boarding");
      requireActorRolePermission(actor, "boarding.action.resolve-facility-ticket");
      return res.json(await resolveSupabaseBoardingFacilityTicket(actor, req.params.ticketId, req.body?.clientRequestId));
    } catch (error) { return masterDataRouteError(res, error); }
  });

  app.post("/api/boarding/facility-ops/migrate", requireAuth, (_req, res) => {
    return res.status(410).json({
      code: "LEGACY_ARCHIVE_IMPORT_REMOVED",
      error: "Impor arsip lama telah dihentikan. Buat data awal langsung melalui modul ERP.",
    });
  });

  app.get("/api/tahfidz/snapshot", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!tahfidzRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadTahfidzActor(uid);
      return res.json(await listSupabaseTahfidzSnapshot(actor.tenantId, actor.uid, actor.role, true, actor.modulePermissions));
    } catch (error) { return tahfidzRouteError(res, error); }
  });

  app.get("/api/tahfidz/references/surahs", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!tahfidzRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadTahfidzActor(uid);
      requireTahfidzRolePermission(actor, "tahfidz.tab.quran");
      return res.json({ data: await listSupabaseQuranSurahs() });
    } catch (error) {
      if (error instanceof SupabaseQuranCatalogError) return res.status(error.status).json({ error: error.message });
      return tahfidzRouteError(res, error);
    }
  });

  app.get("/api/tahfidz/roster", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!tahfidzRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      if ((req.query.cursor !== undefined && typeof req.query.cursor !== "string")
        || (req.query.search !== undefined && typeof req.query.search !== "string")) {
        return res.status(400).json({ error: "Kursor atau pencarian roster Tahfidz tidak valid." });
      }
      const actor = await loadTahfidzActor(uid);
      if (!isRolePermissionAllowed(actor.role as UserRole, "tahfidz.tab.dashboard", actor.modulePermissions)
        && !isRolePermissionAllowed(actor.role as UserRole, "tahfidz.action.manage-sessions", actor.modulePermissions)) {
        throw new SupabaseTahfidzError(403, "Akun ini tidak memiliki izin untuk membaca roster Tahfidz.");
      }
      return res.json(await listSupabaseTahfidzRosterPage(
        actor.tenantId, actor.uid, actor.role, req.query.cursor, req.query.search, actor.modulePermissions,
      ));
    } catch (error) { return tahfidzRouteError(res, error); }
  });

  app.get("/api/tahfidz/achievements", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!tahfidzRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      if (req.query.cursor !== undefined && typeof req.query.cursor !== "string") {
        return res.status(400).json({ error: "Kursor halaman pencapaian Tahfidz tidak valid." });
      }
      const actor = await loadTahfidzActor(uid);
      requireTahfidzRolePermission(actor, "tahfidz.tab.badges");
      return res.json(await listSupabaseTahfidzAchievementPage(
        actor.tenantId, actor.uid, actor.role, req.query.cursor,
      ));
    } catch (error) { return tahfidzRouteError(res, error); }
  });

  app.get("/api/tahfidz/leaderboard-export", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!tahfidzRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadTahfidzActor(uid);
      requireTahfidzRolePermission(actor, "tahfidz.tab.dashboard");
      requireTahfidzRolePermission(actor, "tahfidz.action.export-report");
      return res.json(await listSupabaseTahfidzLeaderboard(actor.tenantId, actor.uid, actor.role, undefined, true));
    } catch (error) { return tahfidzRouteError(res, error); }
  });

  app.get("/api/intelligence/tahfidz-halaqah", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!dashboardRuntimeEnabled || !tahfidzRuntimeEnabled) {
      return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    }
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const intelligenceActor = await loadDashboardActor(uid, "intelligence", "tahfidz-ai");
      if (!intelligenceActor.access.tahfidzLeaderboard) {
        throw new SupabaseTahfidzError(403, "Izin analisis Tahfidz tidak diberikan kepada akun ini.");
      }
      const actor = await loadTahfidzActor(uid);
      requireTahfidzRolePermission(actor, "tahfidz.tab.dashboard");
      return res.json(await analyzeSupabaseTahfidzHalaqahs(actor.tenantId, actor.uid, actor.role));
    } catch (error) {
      if (error instanceof SupabaseDashboardError) return dashboardRouteError(res, error, req.path);
      return tahfidzRouteError(res, error);
    }
  });

  app.get("/api/tahfidz/leaderboard", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!tahfidzRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      if (req.query.limit !== undefined && typeof req.query.limit !== "string") {
        return res.status(400).json({ error: "Jumlah peringkat Tahfidz tidak valid." });
      }
      const limitValue = typeof req.query.limit === "string" ? Number(req.query.limit) : undefined;
      if (limitValue !== undefined && ![5, 20].includes(limitValue)) {
        return res.status(400).json({ error: "Jumlah peringkat Tahfidz tidak valid." });
      }
      if (req.query.surface !== undefined && req.query.surface !== "intelligence") {
        return res.status(400).json({ error: "Sumber peringkat Tahfidz tidak valid." });
      }
      if (req.query.surface === "intelligence") {
        const intelligenceActor = await loadDashboardActor(uid, "intelligence", "tahfidz-ai");
        if (!intelligenceActor.access.tahfidzLeaderboard) {
          throw new SupabaseTahfidzError(403, "Izin peringkat Tahfidz analitik tidak diberikan kepada akun ini.");
        }
      }
      const actor = await loadTahfidzActor(uid);
      requireTahfidzRolePermission(actor, "tahfidz.tab.dashboard");
      return res.json(await listSupabaseTahfidzLeaderboard(
        actor.tenantId, actor.uid, actor.role, limitValue,
      ));
    } catch (error) {
      if (error instanceof SupabaseDashboardError) return dashboardRouteError(res, error, req.path);
      return tahfidzRouteError(res, error);
    }
  });

  app.get("/api/tahfidz/tahsin", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!tahfidzRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      if (req.query.cursor !== undefined && typeof req.query.cursor !== "string") {
        return res.status(400).json({ error: "Kursor tahsin tidak valid." });
      }
      const actor = await loadTahfidzActor(uid);
      requireTahfidzRolePermission(actor, "tahfidz.tab.records");
      return res.json(await listSupabaseTahsinProgress(actor.tenantId, actor.uid, actor.role, req.query.cursor));
    } catch (error) { return tahfidzRouteError(res, error); }
  });

  app.post("/api/tahfidz/tahsin", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!tahfidzRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadTahfidzActor(uid);
      requireTahfidzRolePermission(actor, "tahfidz.tab.records");
      requireTahfidzRolePermission(actor, "tahfidz.action.record-setoran");
      const scope = req.body?.offlineScope;
      if (scope !== undefined && (!scope || scope.tenantId !== actor.tenantId || scope.actorId !== actor.uid)) {
        return res.status(403).json({ error: "Akun atau pesantren antrean tidak sesuai." });
      }
      const result = await recordSupabaseTahsinProgress(actor.tenantId, actor.uid, actor.role, req.body);
      return res.status(result.alreadyRecorded ? 200 : 201).json(result);
    } catch (error) { return tahfidzRouteError(res, error); }
  });

  app.get("/api/tahfidz/records", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!tahfidzRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      for (const key of ["cursor", "from", "to", "pageSize"] as const) {
        if (req.query[key] !== undefined && typeof req.query[key] !== "string") {
          return res.status(400).json({ error: "Filter riwayat Tahfidz tidak valid." });
        }
      }
      const pageSizeValue = typeof req.query.pageSize === "string" ? Number(req.query.pageSize) : undefined;
      if (pageSizeValue !== undefined && (!Number.isInteger(pageSizeValue) || pageSizeValue < 1 || pageSizeValue > 500)) {
        return res.status(400).json({ error: "Ukuran halaman riwayat Tahfidz tidak valid." });
      }
      const actor = await loadTahfidzActor(uid);
      requireTahfidzRolePermission(actor, "tahfidz.tab.records");
      return res.json(await listSupabaseTahfidzRecordPage(
        actor.tenantId, actor.uid, actor.role, req.query.cursor,
        { pageSize: pageSizeValue, from: req.query.from, to: req.query.to },
        actor.modulePermissions,
      ));
    } catch (error) { return tahfidzRouteError(res, error); }
  });

  app.get("/api/tahfidz/sessions", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!tahfidzRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const kind = String(req.query.kind || "");
      if (kind !== "talaqqi" && kind !== "exam") return res.status(400).json({ error: "Jenis sesi Tahfidz tidak valid." });
      if (req.query.cursor !== undefined && typeof req.query.cursor !== "string") {
        return res.status(400).json({ error: "Kursor halaman sesi Tahfidz tidak valid." });
      }
      const actor = await loadTahfidzActor(uid);
      return res.json(await listSupabaseTahfidzSessions(actor.tenantId, actor.uid, actor.role, kind, req.query.cursor, actor.modulePermissions));
    } catch (error) { return tahfidzRouteError(res, error); }
  });

  app.get("/api/tahfidz/peer-reviews", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!tahfidzRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadTahfidzActor(uid);
      requireTahfidzRolePermission(actor, "tahfidz.tab.peer-review");
      return res.json(await listSupabaseTahfidzPeerReviews(actor.tenantId, actor.uid, actor.role));
    } catch (error) { return tahfidzRouteError(res, error); }
  });

  app.post("/api/tahfidz/peer-reviews", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!tahfidzRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadTahfidzActor(uid);
      requireTahfidzRolePermission(actor, "tahfidz.tab.peer-review");
      requireTahfidzRolePermission(actor, "tahfidz.action.submit-peer-review");
      const result = await submitSupabaseTahfidzPeerReview(actor.tenantId, actor.uid, actor.role, req.body?.review);
      return res.status(result.alreadyApplied ? 200 : 201).json(result);
    } catch (error) { return tahfidzRouteError(res, error); }
  });

  app.post("/api/tahfidz/peer-reviews/:reviewId/moderation", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!tahfidzRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadTahfidzActor(uid);
      requireTahfidzRolePermission(actor, "tahfidz.tab.peer-review");
      requireTahfidzRolePermission(actor, "tahfidz.action.moderate-peer-review");
      const result = await moderateSupabaseTahfidzPeerReview(actor.tenantId, actor.uid, actor.role, req.params.reviewId, req.body);
      return res.json(result);
    } catch (error) { return tahfidzRouteError(res, error); }
  });

  app.get("/api/tahfidz/exam-rubrics", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!tahfidzRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const actor = await loadTahfidzActor(String((req as any).user?.uid || ""));
      requireTahfidzRolePermission(actor, "tahfidz.tab.exams");
      return res.json({ rubrics: await listTahfidzExamRubrics(actor.tenantId) });
    } catch (error) { return tahfidzRouteError(res, error); }
  });

  app.post("/api/tahfidz/exam-rubrics", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!tahfidzRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const actor = await loadTahfidzActor(String((req as any).user?.uid || ""));
      requireTahfidzRolePermission(actor, "tahfidz.tab.exams");
      requireTahfidzRolePermission(actor, "tahfidz.action.manage-exam-rubrics");
      return res.status(201).json(await saveTahfidzExamRubric(actor.tenantId, actor.uid, actor.role, req.body?.rubric || {}));
    } catch (error) { return tahfidzRouteError(res, error); }
  });

  app.post("/api/tahfidz/certificates", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!tahfidzRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadTahfidzActor(uid);
      requireTahfidzRolePermission(actor, "tahfidz.action.issue-certificate");
      requireTahfidzRolePermission(actor, "tahfidz.action.print-certificate");
      return res.json(await issueSupabaseTahfidzCertificate(actor.tenantId, actor.uid, actor.role, req.body?.sessionId, actor.modulePermissions));
    } catch (error) { return tahfidzRouteError(res, error); }
  });

  app.post("/api/tahfidz/sessions", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!tahfidzRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadTahfidzActor(uid);
      const sessionKind = req.body?.session?.kind;
      if (sessionKind === "exam") requireTahfidzRolePermission(actor, "tahfidz.tab.exams");
      else if (sessionKind === "talaqqi") requireTahfidzRolePermission(actor, "tahfidz.tab.talaqqi");
      else return res.status(400).json({ error: "Jenis sesi Tahfidz tidak valid." });
      requireTahfidzRolePermission(actor, "tahfidz.action.manage-sessions");
      const result = await mutateSupabaseTahfidzSession(actor.tenantId, actor.uid, actor.role, req.body?.session, actor.modulePermissions);
      return res.status(req.body?.session?.sessionId || result.alreadyApplied ? 200 : 201).json(result);
    } catch (error) { return tahfidzRouteError(res, error); }
  });

  app.post("/api/tahfidz/records", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!tahfidzRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadTahfidzActor(uid);
      requireTahfidzRolePermission(actor, "tahfidz.action.record-setoran");
      // A replay must never be accepted under a different signed-in account or tenant.
      const scope = req.body?.offlineScope;
      if (scope !== undefined && (!scope || scope.tenantId !== actor.tenantId || scope.actorId !== actor.uid)) {
        return res.status(403).json({ error: "Akun atau pesantren antrean tidak sesuai." });
      }
      const result = await recordSupabaseTahfidzSetoran(actor.tenantId, actor.uid, actor.role, actor.name, req.body?.record);
      return res.status(result.alreadyRecorded ? 200 : 201).json(result);
    } catch (error) { return tahfidzRouteError(res, error); }
  });

  app.post("/api/tahfidz/targets", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!tahfidzRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadTahfidzActor(uid);
      requireTahfidzRolePermission(actor, "tahfidz.tab.targets");
      requireTahfidzRolePermission(actor, "tahfidz.action.manage-targets");
      const result = await recordSupabaseTahfidzTarget(actor.tenantId, actor.uid, actor.role, req.body?.target);
      return res.status(result.alreadyApplied ? 200 : 201).json(result);
    } catch (error) { return tahfidzRouteError(res, error); }
  });

  app.post("/api/tahfidz/targets/bulk", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!tahfidzRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    if (!tahfidzBulkTargetsEnabled) return res.status(503).json({ error: "Pengaturan target massal belum tersedia." });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadTahfidzActor(uid);
      requireTahfidzRolePermission(actor, "tahfidz.tab.targets");
      requireTahfidzRolePermission(actor, "tahfidz.action.manage-targets");
      const result = await recordSupabaseTahfidzTargetsBulk(actor.tenantId, actor.uid, actor.role, req.body?.target);
      return res.status(result.alreadyApplied ? 200 : 201).json(result);
    } catch (error) { return tahfidzRouteError(res, error); }
  });

  app.post("/api/tahfidz/halaqahs", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!tahfidzRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadTahfidzActor(uid);
      requireTahfidzRolePermission(actor, "tahfidz.tab.halaqah");
      requireTahfidzRolePermission(actor, "tahfidz.action.manage-halaqah");
      const result = await saveSupabaseTahfidzHalaqah(actor.tenantId, actor.uid, actor.role, req.body?.halaqah);
      return res.status(result.alreadyApplied || req.body?.halaqah?.id ? 200 : 201).json(result);
    } catch (error) { return tahfidzRouteError(res, error); }
  });

  app.post("/api/tahfidz/memberships", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!tahfidzRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadTahfidzActor(uid);
      requireTahfidzRolePermission(actor, "tahfidz.tab.halaqah");
      requireTahfidzRolePermission(actor, "tahfidz.action.manage-halaqah");
      const result = await assignSupabaseTahfidzMembership(actor.tenantId, actor.uid, actor.role, req.body?.membership);
      return res.status(result.alreadyApplied || result.alreadyAssigned ? 200 : 201).json(result);
    } catch (error) { return tahfidzRouteError(res, error); }
  });

  app.post("/api/tahfidz/migration", requireAuth, (_req, res) => {
    return res.status(410).json({
      code: "LEGACY_ARCHIVE_IMPORT_REMOVED",
      error: "Impor arsip lama telah dihentikan. Buat data awal langsung melalui modul ERP.",
    });
  });

  app.get("/api/communication/announcement-classes", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!communicationRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadCommunicationActor(uid);
      return res.json(await listCommunicationAudienceClasses(actor.tenantId, actor));
    } catch (error) { return communicationRouteError(res, error); }
  });

  app.get("/api/communication/announcement-audience", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!communicationRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadCommunicationActor(uid);
      return res.json(await previewCommunicationAudience(actor.tenantId, actor, req.query.target));
    } catch (error) { return communicationRouteError(res, error); }
  });

  app.get("/api/communication/announcements", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!communicationRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadCommunicationActor(uid);
      if (!isRolePermissionAllowed(actor.role as UserRole, "communication.tab.announcements", actor.modulePermissions)) {
        return res.status(403).json({ error: "Akses ke bagian pengumuman tidak diberikan kepada akun Anda." });
      }
      const announcements = await listCommunicationAnnouncements(actor.tenantId, actor);
      const emailAvailable = Boolean(communicationEmailConfig()?.tenants.includes(actor.tenantId.toLowerCase())
        && isRolePermissionAllowed(actor.role as UserRole, "communication.action.send-announcement-email", actor.modulePermissions));
      return res.json({ announcements, emailAvailable });
    } catch (error) {
      return communicationRouteError(res, error);
    }
  });

  app.post("/api/communication/announcements", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!communicationRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadCommunicationActor(uid);
      if (!isRolePermissionAllowed(actor.role as UserRole, "communication.tab.announcements", actor.modulePermissions)
        || !isRolePermissionAllowed(actor.role as UserRole, "communication.action.publish-announcement", actor.modulePermissions)) {
        return res.status(403).json({ error: "Akun ini tidak memiliki akses untuk menerbitkan pengumuman." });
      }
      const announcement = await createCommunicationAnnouncement(actor.tenantId, actor, req.body || {});
      return res.status(201).json({ announcement });
    } catch (error) {
      return communicationRouteError(res, error);
    }
  });

  app.get("/api/communication/announcements/:announcementId/attachment", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!communicationRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const actor = await loadCommunicationActor(String((req as any).user?.uid || ""));
      const file = await downloadCommunicationAttachment(actor.tenantId, actor, String(req.params.announcementId || ""));
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Content-Disposition", "attachment; filename*=UTF-8''" + encodeURIComponent(file.name).replace(/['()*]/g, c => "%" + c.charCodeAt(0).toString(16).toUpperCase()));
      return res.send(file.bytes);
    } catch (error) { return communicationRouteError(res, error); }
  });

  app.post("/api/communication/announcements/:announcementId/cancel-schedule", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!communicationRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadCommunicationActor(uid);
      await cancelCommunicationAnnouncementSchedule(actor.tenantId, actor, String(req.params.announcementId || ""));
      return res.json({ cancelled: true });
    } catch (error) {
      return communicationRouteError(res, error);
    }
  });

  app.post("/api/communication/announcements/:announcementId/acknowledge", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!communicationRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadCommunicationActor(uid);
      if (!isRolePermissionAllowed(actor.role as UserRole, "communication.tab.announcements", actor.modulePermissions)
        || !isRolePermissionAllowed(actor.role as UserRole, "communication.action.acknowledge-announcement", actor.modulePermissions)) {
        return res.status(403).json({ error: "Akun ini tidak memiliki akses untuk mengonfirmasi pengumuman." });
      }
      const result = await acknowledgeCommunicationAnnouncement(actor.tenantId, actor, String(req.params.announcementId || ""));
      return res.json(result);
    } catch (error) {
      return communicationRouteError(res, error);
    }
  });

  app.post("/api/communication/announcements/migrate", requireAuth, (_req, res) => {
    return res.status(410).json({
      code: "LEGACY_ARCHIVE_IMPORT_REMOVED",
      error: "Impor arsip lama telah dihentikan. Buat data awal langsung melalui modul ERP.",
    });
  });

  app.get("/api/communication/ops", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!communicationRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadCommunicationActor(uid);
      const workspacePermissions = [
        "communication.tab.announcements", "communication.tab.helpdesk",
        "communication.tab.messages", "communication.tab.templates",
      ];
      if (!workspacePermissions.some((permissionId) =>
        isRolePermissionAllowed(actor.role as UserRole, permissionId, actor.modulePermissions))) {
        return res.status(403).json({ error: "Akses ke seluruh bagian Komunikasi tidak diberikan kepada akun Anda." });
      }
      return res.json(await listCommunicationOps(actor.tenantId, actor));
    } catch (error) {
      return communicationRouteError(res, error);
    }
  });

  app.get("/api/communication/privacy-requests", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!communicationRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadCommunicationActor(uid);
      return res.json(await listCommunicationPrivacyRequests(actor.tenantId, actor, Number(req.query.offset || 0)));
    } catch (error) { return communicationRouteError(res, error); }
  });

  app.post("/api/communication/privacy-requests", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!communicationRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadCommunicationActor(uid);
      const result = await recordCommunicationPrivacyRequest(actor.tenantId, actor, req.body || {});
      return res.status(result.alreadyApplied ? 200 : 201).json(result);
    } catch (error) { return communicationRouteError(res, error); }
  });

  app.post("/api/communication/tickets", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!communicationRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadCommunicationActor(uid);
      const scope = req.body?.offlineScope;
      if (scope !== undefined && (!scope || scope.tenantId !== actor.tenantId || scope.actorId !== uid)) {
        return res.status(403).json({ error: "Akun atau pesantren antrean tidak sesuai." });
      }
      if (!isRolePermissionAllowed(actor.role as UserRole, "communication.tab.helpdesk", actor.modulePermissions)
        || !isRolePermissionAllowed(actor.role as UserRole, "communication.action.create-ticket", actor.modulePermissions)) {
        return res.status(403).json({ error: "Akun ini tidak memiliki akses untuk membuat tiket bantuan." });
      }
      const result = await createCommunicationTicket(actor.tenantId, actor, req.body || {});
      return res.status(result.alreadyApplied ? 200 : 201).json(result);
    } catch (error) {
      return communicationRouteError(res, error);
    }
  });

  app.post("/api/communication/tickets/:ticketId/status", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!communicationRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadCommunicationActor(uid);
      if (!isRolePermissionAllowed(actor.role as UserRole, "communication.tab.helpdesk", actor.modulePermissions)
        || !isRolePermissionAllowed(actor.role as UserRole, "communication.action.transition-ticket", actor.modulePermissions)) {
        return res.status(403).json({ error: "Akun ini tidak memiliki akses untuk mengubah status tiket bantuan." });
      }
      const result = await transitionCommunicationTicket(actor.tenantId, actor, String(req.params.ticketId || ""), req.body || {});
      return res.json(result);
    } catch (error) {
      return communicationRouteError(res, error);
    }
  });

  app.post("/api/communication/tickets/:ticketId/assignee", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!communicationRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadCommunicationActor(uid);
      if (!isRolePermissionAllowed(actor.role as UserRole, "communication.tab.helpdesk", actor.modulePermissions)
        || !isRolePermissionAllowed(actor.role as UserRole, "communication.field.ticket-roster", actor.modulePermissions)
        || !isRolePermissionAllowed(actor.role as UserRole, "communication.action.assign-ticket", actor.modulePermissions)) {
        return res.status(403).json({ error: "Akun ini tidak memiliki izin menetapkan penanggung jawab tiket." });
      }
      const result = await assignCommunicationTicket(actor.tenantId, actor, String(req.params.ticketId || ""), req.body || {});
      return res.json(result);
    } catch (error) {
      return communicationRouteError(res, error);
    }
  });

  app.post("/api/communication/messages", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!communicationRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadCommunicationActor(uid);
      if (!isRolePermissionAllowed(actor.role as UserRole, "communication.tab.messages", actor.modulePermissions)
        || !isRolePermissionAllowed(actor.role as UserRole, "communication.action.send-message", actor.modulePermissions)) {
        return res.status(403).json({ error: "Akun ini tidak memiliki akses untuk mengirim pesan." });
      }
      const result = await createCommunicationDirectMessage(actor.tenantId, actor, req.body || {});
      return res.status(result.alreadyApplied ? 200 : 201).json(result);
    } catch (error) {
      return communicationRouteError(res, error);
    }
  });

  app.post("/api/communication/messages/:messageId/status", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!communicationRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadCommunicationActor(uid);
      if (!isRolePermissionAllowed(actor.role as UserRole, "communication.tab.messages", actor.modulePermissions)
        || !isRolePermissionAllowed(actor.role as UserRole, "communication.action.update-message-status", actor.modulePermissions)) {
        return res.status(403).json({ error: "Akun ini tidak memiliki akses untuk mengubah status pesan." });
      }
      const result = await transitionCommunicationDirectMessage(actor.tenantId, actor, String(req.params.messageId || ""), req.body || {});
      return res.json(result);
    } catch (error) {
      return communicationRouteError(res, error);
    }
  });

  app.post("/api/communication/templates", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!communicationRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadCommunicationActor(uid);
      if (!isRolePermissionAllowed(actor.role as UserRole, "communication.tab.templates", actor.modulePermissions)
        || !isRolePermissionAllowed(actor.role as UserRole, "communication.action.manage-templates", actor.modulePermissions)) {
        return res.status(403).json({ error: "Akun ini tidak memiliki akses untuk mengelola templat." });
      }
      const result = await upsertCommunicationTemplate(actor.tenantId, actor, req.body || {});
      return res.status(201).json(result);
    } catch (error) {
      return communicationRouteError(res, error);
    }
  });

  // AI/OCR routes remain closed until auth, tenant scope, and rate limits are enforced.
  const unavailableUntilAuth = (_req: any, res: any) => {
    res.setHeader("Retry-After", "3600");
    return res.status(503).json({
      code: "AI_ENDPOINTS_UNAVAILABLE",
      error: "Endpoint AI/OCR dinonaktifkan sampai autentikasi server dan pembatasan akses aktif."
    });
  };

  app.post("/api/ai-search", unavailableUntilAuth);
  app.post("/api/header-ai-search", unavailableUntilAuth);
  app.post("/api/ocr", unavailableUntilAuth);

  const systemSettingsRuntimeEnabled = String(process.env.SUPABASE_SYSTEM_SETTINGS_RUNTIME_ENABLED || "").trim().toLowerCase() === "true";
  const loadSettingsActor = async (uid: string) => {
    const profile = await getUserProfile(uid);
    if (!profile) return null;
    const tenantId = String(profile.tenantId || "").trim();
    if (String(profile.status || "").toLowerCase() !== "active" || !tenantId) return null;
    return { ...profile, tenantId };
  };
  const systemSettingsRouteError = (res: express.Response, error: unknown) => {
    if (error instanceof IdentityUnavailableError) return res.status(503).json({ error: FEATURE_UNAVAILABLE_MESSAGE });
    if (error instanceof SystemSettingsStoreError) return res.status(error.status).json({ error: error.message });
    console.error("Supabase system settings endpoint failed:", error instanceof Error ? error.message : "unknown error");
    return res.status(503).json({ error: "Pengaturan tenant belum dapat diproses." });
  };

  app.get("/api/system/settings", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!systemSettingsRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadSettingsActor(uid);
      if (!actor) return res.status(403).json({ error: "Profil aktif dengan tenant valid diperlukan." });
      const saved = await getTenantSystemSettings(actor.tenantId);
      const settings = saved?.settings || null;
      if (actor.role !== "SuperAdmin" && settings) {
        delete settings.integrations;
        delete settings.permissions;
        delete settings.publicPortal;
      }
      return res.json({ settings, updatedAt: saved?.updatedAt || null });
    } catch (error) {
      return systemSettingsRouteError(res, error);
    }
  });

  app.get("/api/system/integration-status", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!systemSettingsRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadSettingsActor(uid);
      if (!actor) return res.status(403).json({ error: "Profil aktif dengan tenant valid diperlukan." });
      if (actor.role !== "SuperAdmin" || !resolveUserModulePermissions(actor.role, actor.modulePermissions).settings) {
        return res.status(403).json({ error: "Status integrasi hanya tersedia untuk SuperAdmin pesantren." });
      }
      const [wa] = await Promise.all([getOpenWaStatus(actor.tenantId)]);
      const communicationEmail = communicationEmailConfig();
      const billEmail = billEmailConfig();
      const midtrans = gatewayAvailability(actor.tenantId);
      const xendit = xenditConfig(actor.tenantId);
      return res.json({
        whatsapp: { configured: wa.configured === true, provider: "OpenWA" },
        announcementEmail: { configured: Boolean(communicationEmail?.tenants.includes(actor.tenantId.toLowerCase())), provider: "Resend" },
        billingEmail: { configured: Boolean(billEmail?.tenants.includes(actor.tenantId.toLowerCase())), provider: "Resend" },
        payments: {
          midtrans: { status: midtrans.enabled ? "configured" : "not_configured", environment: midtrans.environment },
          xendit: { status: xendit ? "configured" : "not_configured", environment: xendit ? (xendit.production ? "production" : "sandbox") : null },
          bsiVirtualAccount: { status: xendit ? "configured" : "not_configured", provider: "Xendit", environment: xendit ? (xendit.production ? "production" : "sandbox") : null },
        },
      });
    } catch (error) {
      return systemSettingsRouteError(res, error);
    }
  });

  app.put("/api/system/settings", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!systemSettingsRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadSettingsActor(uid);
      if (!actor) return res.status(403).json({ error: "Profil aktif dengan tenant valid diperlukan." });
      if (actor.role !== "SuperAdmin" || !resolveUserModulePermissions(actor.role, actor.modulePermissions).settings) {
        return res.status(403).json({ error: "Hanya SuperAdmin yang dapat mengubah pengaturan sistem." });
      }
      if (!Object.prototype.hasOwnProperty.call(req.body || {}, "expectedUpdatedAt")) {
        return res.status(400).json({ error: "Versi pengaturan yang dibaca wajib dikirim sebelum menyimpan." });
      }
      const expectedValue = req.body?.expectedUpdatedAt;
      const isTimestamp = typeof expectedValue === "string"
        && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/i.test(expectedValue)
        && Number.isFinite(Date.parse(expectedValue));
      if (expectedValue !== null && !isTimestamp) {
        return res.status(400).json({ error: "Versi pengaturan tidak valid. Muat ulang sebelum menyimpan." });
      }
      // Preserve the exact Postgres timestamp text: converting through Date would truncate microseconds.
      const expectedUpdatedAt = typeof expectedValue === "string" ? expectedValue : null;
      const saved = await saveTenantSystemSettings(actor.tenantId, actor.uid, expectedUpdatedAt, req.body?.settings);
      return res.json(saved);
    } catch (error) {
      return systemSettingsRouteError(res, error);
    }
  });

  app.post("/api/system/settings/migrate", requireAuth, (_req, res) => {
    return res.status(410).json({
      code: "LEGACY_ARCHIVE_IMPORT_REMOVED",
      error: "Impor arsip lama telah dihentikan. Buat data awal langsung melalui modul ERP.",
    });
  });

  // Retired endpoint kept temporarily so older clients receive an explicit response.
  app.post("/api/system/settings/prepare", requireAuth, (_req, res) => {
    return res.status(410).json({
      code: "LEGACY_ARCHIVE_IMPORT_REMOVED",
      error: FEATURE_UNAVAILABLE_MESSAGE,
    });
  });

  const searchFeedbackRuntimeEnabled = String(process.env.SUPABASE_SEARCH_FEEDBACK_RUNTIME_ENABLED || "").trim().toLowerCase() === "true";
  app.post("/api/search/feedback", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!searchFeedbackRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadSettingsActor(uid);
      if (!actor) return res.status(403).json({ error: "Profil aktif dengan tenant valid diperlukan." });
      const ratingValue = req.body?.rating;
      if (ratingValue !== "up" && ratingValue !== "down") return res.status(400).json({ error: "Rating feedback tidak valid." });
      const requestId = typeof req.body?.requestId === "string" ? req.body.requestId.trim() : "";
      const result = await recordTenantSearchFeedback(actor.tenantId, actor.uid, requestId, ratingValue === "up" ? 1 : -1);
      return res.json(result);
    } catch (error) {
      if (error instanceof SearchFeedbackStoreError) return res.status(error.status).json({ error: error.message });
      console.error("Search feedback endpoint failed:", error instanceof Error ? error.message : "unknown error");
      return res.status(503).json({ error: "Feedback belum dapat disimpan." });
    }
  });


  // Local browser-storage migration was retired; initial data is entered in the ERP modules.
  app.post('/api/data-migrations/local-storage', requireAuth, (_req, res) => {
    return res.status(410).json({
      code: "LEGACY_ARCHIVE_IMPORT_REMOVED",
      error: "Migrasi penyimpanan browser lama telah dihentikan. Buat data awal langsung melalui modul ERP.",
    });
  });

  // Public portal tenant identity is fixed in server configuration.
  app.get("/api/public/portal", limitExpensiveRead, async (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const tenant = String(process.env.PUBLIC_PORTAL_TENANT_ID || "").trim();
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(tenant))
      return res.json({ content: null });
    try {
      const saved = await getTenantSystemSettings(tenant);
      const portal = projectPublicPortal(saved?.settings || null);
      if (!portal) return res.json({ content: null });
      return res.json(portal);
    } catch {
      return res.status(503).json({ error: "Konten publik belum dapat dimuat." });
    }
  });

  // Public PPDB is served only by this trusted server.
  app.get("/api/public/guardian-registration/config", async (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!supabasePublicPpdbRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const config = await getSupabasePublicGuardianRegistrationConfig(String(process.env.PUBLIC_PPDB_TENANT_ID || ""));
      return res.json({ tenantName: config.tenantName, registrationRedirectUrl: config.registrationRedirectUrl });
    } catch (err: any) {
      const status = Number(err?.status) || 503;
      return res.status(status).json({ error: "Pendaftaran Portal Wali belum tersedia untuk tenant ini." });
    }
  });

  app.post("/api/guardian-registration/claim", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const configuredTenant = await getSupabasePublicGuardianRegistrationConfig(String(process.env.PUBLIC_PPDB_TENANT_ID || ""));
      const linked = await claimGuardianAccountByVerifiedEmail(configuredTenant.tenantId, String((req as any).user?.uid || ""));
      if (!linked) {
        return res.status(200).json({
          success: false,
          code: "LINK_NOT_AVAILABLE",
          message: "Email telah diverifikasi, tetapi akun belum dapat ditautkan ke data wali santri yang aktif. Akun belum memperoleh akses ERP.",
        });
      }
      return res.json({ success: true });
    } catch (err: any) {
      const unavailable = identityFailure(res, err);
      if (unavailable) return unavailable;
      console.error("Guardian self-registration claim failed:", err?.name || "error");
      return res.status(503).json({ error: "Pendaftaran Portal Wali belum dapat diselesaikan. Akun belum memperoleh akses ERP." });
    }
  });

  app.get("/api/public/ppdb/config", async (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!supabasePublicPpdbRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    if (!publicPpdbEnabled) return res.status(503).json({ error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const config = await getSupabasePublicPpdbConfig(String(process.env.PUBLIC_PPDB_TENANT_ID || ""));
      return res.json({
        academicYear: config.academicYear,
        orgInfo: config.orgInfo,
        gradeLevels: config.gradeLevels,
        documentUploadEnabled: true,
      });
    } catch (err: any) {
      const status = Number(err?.status) || 503;
      return res.status(status).json({ error: FEATURE_UNAVAILABLE_MESSAGE });
    }
  });

  app.post("/api/public/ppdb/registrations", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const clientKey = String(req.ip || req.socket.remoteAddress || "unknown");
    if (!supabasePublicPpdbRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    if (!publicPpdbEnabled) return res.status(503).json({ error: FEATURE_UNAVAILABLE_MESSAGE });
    if (!consumePublicPpdbRateLimit(clientKey)) {
      res.setHeader("Retry-After", "900");
      return res.status(429).json({ error: "Batas pendaftaran sementara tercapai. Silakan coba lagi 15 menit kemudian." });
    }
    try {
      return res.status(201).json(await submitSupabasePublicPpdbRegistration(
        String(process.env.PUBLIC_PPDB_TENANT_ID || ""), clientKey, req.body,
      ));
    } catch (err: any) {
      const status = Number(err?.status) || 500;
      if (status === 429) res.setHeader("Retry-After", "900");
      if (status >= 500) console.error("Supabase public PPDB registration failed:", err?.name || "error");
      return res.status(status).json({ error: status >= 500 ? FEATURE_UNAVAILABLE_MESSAGE : "Pendaftaran belum dapat diproses. Periksa data dan coba kembali." });
    }
  });

  // Payment proof bytes and billing metadata are handled only by this authenticated backend.
  app.post("/api/finance/payment-proofs", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!financeRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    const uid = String((req as any).user?.uid || "");
    if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
    if (String(process.env.SUPABASE_FINANCE_PROOF_STORAGE_RUNTIME_ENABLED || "").trim().toLowerCase() !== "true") {
      return res.status(503).json({ error: FEATURE_UNAVAILABLE_MESSAGE });
    }
    let uploadedPath = "";
    try {
        const actor = await loadFinanceProofActor(uid);
        if (!isRolePermissionAllowed(actor.role as UserRole, "finance.tab.bills", actor.modulePermissions)
          || !isRolePermissionAllowed(actor.role as UserRole, "finance.field.student-billing", actor.modulePermissions)
          || !isRolePermissionAllowed(actor.role as UserRole, "finance.field.payment-proof", actor.modulePermissions)) {
          return res.status(403).json({ error: "Akun ini tidak memiliki akses ke tagihan atau bukti pembayaran." });
        }
        if (!isRolePermissionAllowed(actor.role as UserRole, "finance.action.submit-payment", actor.modulePermissions)) {
          return res.status(403).json({ error: "Akun ini tidak memiliki izin untuk mengunggah bukti pembayaran." });
        }
        if (!(await consumeFinanceProofUploadRateLimit(actor.tenantId, actor.uid))) {
          res.setHeader("Retry-After", "900");
          return res.status(429).json({ error: "Batas unggahan bukti pembayaran sementara tercapai." });
        }
        const billingId = typeof req.body?.billingId === "string" ? req.body.billingId.trim() : "";
        if (!billingId || billingId.length > 150) return res.status(400).json({ error: "ID tagihan tidak valid." });
        const mimeType = typeof req.body?.mimeType === "string" ? req.body.mimeType : "";
        if (!["image/png", "image/jpeg", "application/pdf"].includes(mimeType)) return res.status(400).json({ error: "Format bukti harus PNG, JPG, atau PDF." });
        const base64 = typeof req.body?.base64 === "string" ? req.body.base64 : "";
        const maxBytes = 3 * 1024 * 1024;
        const maxEncodedLength = Math.ceil(maxBytes / 3) * 4;
        if (!base64 || base64.length > maxEncodedLength || base64.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(base64)) return res.status(400).json({ error: "Ukuran atau encoding berkas tidak valid. Maksimal 3 MB." });
        const bytes = Buffer.from(base64, "base64");
        if (!bytes.length || bytes.length > maxBytes || bytes.toString("base64") !== base64 || detectPaymentProofMime(bytes) !== mimeType) return res.status(400).json({ error: "Isi berkas tidak cocok dengan tipe PNG, JPG, atau PDF." });
        const payChannel = typeof req.body?.payChannel === "string" ? req.body.payChannel.trim() : "";
        if (!["BSI", "Muamalat", "MandiriSyariah"].includes(payChannel)) return res.status(400).json({ error: "Metode transfer tidak valid." });
        const billing = await getSupabaseFinanceBill(actor.tenantId, billingId);
        if (actor.role === "Walisantri" && !(await guardianCanAccessFinanceBill(actor.tenantId, actor.uid, billing))) return res.status(404).json({ error: "Tagihan tidak ditemukan pada tenant ini." });
        const requestId = typeof req.body?.clientRequestId === "string" ? req.body.clientRequestId : "";
        if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestId)) return res.status(400).json({ error: "Kunci unggahan pembayaran tidak valid." });
        const safeName = safePaymentProofName(req.body?.fileName);
        const subjectSegment = financeProofSubjectSegments(billing)[0];
        uploadedPath = "financeProofs/" + encodeURIComponent(actor.tenantId) + "/" + encodeURIComponent(subjectSegment) + "/" + encodeURIComponent(billingId) + "/" + uid + "-" + Date.now() + "-" + randomUUID() + "-" + safeName;
        await uploadSupabaseFinanceProof(uploadedPath, bytes, mimeType);
        const fileSha256 = createHash("sha256").update(bytes).digest("hex");
        const result = await registerSupabaseFinanceProof(actor.tenantId, uid, actor.role, billingId, uploadedPath, safeName, payChannel, fileSha256, requestId);
        const alreadyApplied = result.alreadyApplied === true;
        const savedBill = alreadyApplied ? await getSupabaseFinanceBill(actor.tenantId, billingId) : null;
        if (alreadyApplied) { try { await deleteSupabaseFinanceProof(uploadedPath); } catch { /* The referenced original remains private and readable. */ } }
        return res.status(alreadyApplied ? 200 : 201).json({ ok: true, alreadyApplied, proofFile: alreadyApplied ? savedBill?.proof_file : safeName, proofStoragePath: alreadyApplied ? savedBill?.proof_storage_path : uploadedPath, proofStorageProvider: "supabase" });
    } catch (error: any) {
      if (uploadedPath) { try { await deleteSupabaseFinanceProof(uploadedPath); } catch { /* Best-effort cleanup after a failed metadata transaction. */ } }
      if (error instanceof FinanceProofStorageError || error?.status) return res.status(Number(error.status) || 503).json({ error: error.message || "Bukti pembayaran gagal disimpan." });
      console.error("Supabase payment proof upload failed:", error?.code || "internal");
      return res.status(500).json({ error: "Bukti pembayaran gagal disimpan. Silakan coba kembali." });
    }
  });

  app.get("/api/finance/payment-proofs/:billingId", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "private, no-store");
    if (!financeRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
        const uid = String((req as any).user?.uid || "");
        if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
        const actor = await loadFinanceProofActor(uid);
        const proofPermission = actor.role === "Walisantri" ? "finance.action.submit-payment" : "finance.action.review-payment";
        if (!isRolePermissionAllowed(actor.role as UserRole, "finance.tab.bills", actor.modulePermissions)
          || !isRolePermissionAllowed(actor.role as UserRole, "finance.field.student-billing", actor.modulePermissions)
          || !isRolePermissionAllowed(actor.role as UserRole, proofPermission, actor.modulePermissions)
          || !isRolePermissionAllowed(actor.role as UserRole, "finance.field.payment-proof", actor.modulePermissions)) {
          return res.status(403).json({ error: "Akun ini tidak memiliki izin untuk membuka bukti pembayaran." });
        }
        const billingId = typeof req.params.billingId === "string" ? req.params.billingId.trim() : "";
        if (!billingId || billingId.length > 150) return res.status(400).json({ error: "ID tagihan tidak valid." });
        const billing = await getSupabaseFinanceBill(actor.tenantId, billingId);
        if (actor.role === "Walisantri" && !(await guardianCanAccessFinanceBill(actor.tenantId, actor.uid, billing))) return res.status(404).json({ error: "Bukti transfer tidak ditemukan." });
        if (billing.proof_storage_provider !== "supabase" || typeof billing.proof_storage_path !== "string") return res.status(404).json({ error: "Bukti transfer tidak ditemukan." });
        const validPrefixes = financeProofSubjectSegments(billing).map((subject) =>
          "financeProofs/" + encodeURIComponent(actor.tenantId) + "/" + encodeURIComponent(subject) + "/" + encodeURIComponent(billingId) + "/"
        );
        if (!validPrefixes.some((prefix) => billing.proof_storage_path.startsWith(prefix)) || billing.proof_storage_path.includes("..")) return res.status(404).json({ error: "Bukti transfer tidak ditemukan." });
        const proof = await downloadSupabaseFinanceProof(billing.proof_storage_path);
        if (!["image/png", "image/jpeg", "application/pdf"].includes(proof.contentType)) return res.status(415).json({ error: "Tipe berkas bukti tidak didukung." });
        res.setHeader("Content-Disposition", 'inline; filename="' + safePaymentProofName(billing.proof_file) + '"');
        res.setHeader("X-Content-Type-Options", "nosniff");
        res.setHeader("Content-Type", proof.contentType);
        return res.end(proof.bytes);
    } catch (error: any) {
      if (error instanceof FinanceProofStorageError || error?.status) return res.status(Number(error.status) || 503).json({ error: error.message || "Bukti transfer tidak dapat dibuka." });
      console.error("Supabase payment proof download failed:", error?.code || "internal");
      return res.status(500).json({ error: "Bukti pembayaran tidak dapat dibuka." });
    }
  });

  // --------------------------------------------------------------------------
  // USER MANAGEMENT ENDPOINTS
  // --------------------------------------------------------------------------

  // HRIS core runtime: employee directory and attendance are tenant scoped.
  app.get("/api/hris/snapshot", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!hrisRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadHrisActor(uid);
      const role = actor.role as UserRole;
      const snapshot = await listSupabaseHrisSnapshot(actor.tenantId, role === "Pegawai" ? { linkedUserId: actor.uid } : undefined);
      return res.json(projectHrisSnapshotForPermissions(snapshot, role, actor.modulePermissions, hrisShiftSchedulingRuntimeEnabled, actor.uid));
    } catch (error) { return hrisRouteError(res, error); }
  });

  app.get("/api/hris/linkable-accounts", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!hrisRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadHrisActor(uid);
      requireHrisPermission(actor, "hris.action.manage-employees");
      requireHrisPermission(actor, "hris.tab.employees");
      requireHrisPermission(actor, "hris.field.employee-directory");
      requireHrisPermission(actor, "hris.field.employee-account-link");
      const employeeId = typeof req.query.employeeId === "string" ? req.query.employeeId : undefined;
      return res.json({ accounts: await listSupabaseHrisLinkableAccounts(actor.tenantId, employeeId) });
    } catch (error) { return hrisRouteError(res, error); }
  });

  app.get("/api/hris/shifts/snapshot", limitExpensiveRead, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!hrisRuntimeEnabled || !hrisShiftSchedulingRuntimeEnabled) {
      return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    }
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadHrisActor(uid);
      requireHrisPermission(actor, "hris.tab.shifts");
      requireHrisPermission(actor, "hris.field.shift-schedule");
      requireHrisPermission(actor, "hris.field.employee-directory");
      return res.json(await listSupabaseHrisShiftSnapshot(actor.tenantId, req.query.from, req.query.to));
    } catch (error) { return hrisRouteError(res, error); }
  });

  app.post("/api/hris/shifts/templates", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!hrisRuntimeEnabled || !hrisShiftSchedulingRuntimeEnabled) {
      return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    }
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadHrisActor(uid);
      requireHrisPermission(actor, "hris.action.manage-shifts");
      requireHrisPermission(actor, "hris.tab.shifts");
      requireHrisPermission(actor, "hris.field.shift-schedule");
      requireHrisPermission(actor, "hris.field.employee-directory");
      return res.status(201).json(await createSupabaseHrisShiftTemplate(actor.tenantId, actor.uid, req.body?.template));
    } catch (error) { return hrisRouteError(res, error); }
  });

  app.post("/api/hris/shifts/templates/:shiftTemplateId/deactivate", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!hrisRuntimeEnabled || !hrisShiftSchedulingRuntimeEnabled) {
      return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    }
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadHrisActor(uid);
      requireHrisPermission(actor, "hris.action.manage-shifts");
      requireHrisPermission(actor, "hris.tab.shifts");
      requireHrisPermission(actor, "hris.field.shift-schedule");
      requireHrisPermission(actor, "hris.field.employee-directory");
      return res.json(await deactivateSupabaseHrisShiftTemplate(actor.tenantId, actor.uid, {
        ...(req.body || {}), shiftTemplateId: req.params.shiftTemplateId,
      }));
    } catch (error) { return hrisRouteError(res, error); }
  });

  app.post("/api/hris/shifts/assignments", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!hrisRuntimeEnabled || !hrisShiftSchedulingRuntimeEnabled) {
      return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    }
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadHrisActor(uid);
      requireHrisPermission(actor, "hris.action.manage-shifts");
      requireHrisPermission(actor, "hris.tab.shifts");
      requireHrisPermission(actor, "hris.field.shift-schedule");
      requireHrisPermission(actor, "hris.field.employee-directory");
      return res.status(201).json(await assignSupabaseHrisShift(actor.tenantId, actor.uid, req.body?.assignment));
    } catch (error) { return hrisRouteError(res, error); }
  });

  app.post("/api/hris/shifts/assignments/:shiftAssignmentId/cancel", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!hrisRuntimeEnabled || !hrisShiftSchedulingRuntimeEnabled) {
      return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    }
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadHrisActor(uid);
      requireHrisPermission(actor, "hris.action.manage-shifts");
      requireHrisPermission(actor, "hris.tab.shifts");
      requireHrisPermission(actor, "hris.field.shift-schedule");
      requireHrisPermission(actor, "hris.field.employee-directory");
      return res.json(await cancelSupabaseHrisShiftAssignment(actor.tenantId, actor.uid, {
        ...(req.body || {}), shiftAssignmentId: req.params.shiftAssignmentId,
      }));
    } catch (error) { return hrisRouteError(res, error); }
  });

  app.post("/api/hris/employees", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!hrisRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadHrisActor(uid);
      requireHrisPermission(actor, "hris.action.manage-employees");
      requireHrisPermission(actor, "hris.tab.employees");
      requireHrisPermission(actor, "hris.field.employee-directory");
      requireHrisPermission(actor, "hris.field.employee-contact");
      requireHrisPermission(actor, "hris.field.job-title-catalog");
      return res.json(await upsertSupabaseHrisEmployee(actor.tenantId, actor.uid, req.body?.employee));
    } catch (error) { return hrisRouteError(res, error); }
  });

  app.post("/api/hris/employees/:employeeId/link-account", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!hrisRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadHrisActor(uid);
      requireHrisPermission(actor, "hris.action.manage-employees");
      requireHrisPermission(actor, "hris.tab.employees");
      requireHrisPermission(actor, "hris.field.employee-directory");
      requireHrisPermission(actor, "hris.field.employee-account-link");
      return res.json(await linkSupabaseHrisEmployeeAccount(
        actor.tenantId, actor.uid, req.params.employeeId, req.body?.linkedUserId, req.body?.clientRequestId,
      ));
    } catch (error) { return hrisRouteError(res, error); }
  });

  app.post("/api/hris/legacy/employees/import", requireAuth, (_req, res) => {
    return res.status(410).json({
      code: "LEGACY_ARCHIVE_IMPORT_REMOVED",
      error: "Impor arsip lama telah dihentikan. Buat data awal langsung melalui modul ERP.",
    });
  });

  app.post("/api/hris/attendance", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!hrisRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadHrisActor(uid);
      requireHrisPermission(actor, "hris.action.record-attendance");
      requireHrisPermission(actor, "hris.tab.attendance");
      requireHrisPermission(actor, "hris.field.employee-directory");
      requireHrisPermission(actor, "hris.field.attendance-records");
      const scope = req.body?.offlineScope;
      if (scope !== undefined && (!scope || scope.tenantId !== actor.tenantId || scope.actorId !== uid)) {
        return res.status(403).json({ error: "Akun atau pesantren antrean tidak sesuai." });
      }
      if (actor.role === "Pegawai") {
        await assertSupabaseHrisAttendanceScope(actor.tenantId, actor.uid, req.body?.employeeId);
      }
      return res.json(await recordSupabaseHrisAttendance(actor.tenantId, actor.uid, req.body, scope !== undefined));
    } catch (error) { return hrisRouteError(res, error); }
  });

  app.post("/api/hris/leave-requests", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!hrisRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadHrisActor(uid);
      requireHrisPermission(actor, "hris.action.request-leave");
      requireHrisPermission(actor, "hris.tab.leave");
      requireHrisPermission(actor, "hris.field.employee-directory");
      requireHrisPermission(actor, "hris.field.leave-records");
      requireHrisPermission(actor, "hris.field.leave-reasons");
      return res.status(201).json(await requestSupabaseHrisLeave(actor.tenantId, actor.uid, req.body?.leaveRequest));
    } catch (error) { return hrisRouteError(res, error); }
  });

  app.post("/api/hris/leave-requests/:leaveRequestId/review", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!hrisRuntimeEnabled) return res.status(503).json({ code: "FEATURE_UNAVAILABLE", error: FEATURE_UNAVAILABLE_MESSAGE });
    try {
      const uid = String((req as any).user?.uid || "");
      if (!uid) return res.status(401).json({ error: "Autentikasi diperlukan." });
      const actor = await loadHrisActor(uid);
      requireHrisPermission(actor, "hris.action.review-leave");
      requireHrisPermission(actor, "hris.tab.leave");
      requireHrisPermission(actor, "hris.field.employee-directory");
      requireHrisPermission(actor, "hris.field.leave-records");
      requireHrisPermission(actor, "hris.field.leave-reasons");
      return res.json(await reviewSupabaseHrisLeave(actor.tenantId, actor.uid, {
        ...(req.body || {}), leaveRequestId: req.params.leaveRequestId,
      }));
    } catch (error) { return hrisRouteError(res, error); }
  });

  app.get("/api/users/guardian-candidates", requireAuth, requireTenantAdmin, requireUserManagementPermission("users.field.guardian-links"), async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const actor = (req as any).actor;
      const guardians = await listGuardianAccountCandidates(actor.tenantId);
      return res.json({ guardians });
    } catch (err: any) {
      const unavailable = identityFailure(res, err);
      if (unavailable) return unavailable;
      return res.status(500).json({ code: "INTERNAL_ERROR", error: "Gagal memuat daftar Wali tenant." });
    }
  });

  app.post("/api/users/guardian-invitations", requireAuth, requireTenantAdmin, requireUserManagementPermission("users.action.invite-guardian"), async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Referrer-Policy", "no-referrer");
    const actor = (req as any).actor;
    const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
    const guardianId = typeof req.body?.guardianId === "string" ? req.body.guardianId.trim() : "";
    const requestedPermissions = req.body?.modulePermissions;
    const requestedRolePermissionOverrides = req.body?.rolePermissionOverrides;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 320) {
      return res.status(400).json({ code: "INVALID_EMAIL", error: "Alamat email tidak valid." });
    }
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(guardianId)) {
      return res.status(400).json({ code: "INVALID_GUARDIAN", error: "Pilih data Wali yang valid dari tenant ini." });
    }
    if (requestedPermissions != null && !isValidModulePermissions(requestedPermissions)) {
      return res.status(400).json({ code: "INVALID_MODULE_PERMISSIONS", error: "Format izin modul tidak valid." });
    }
    if ((requestedPermissions != null || requestedRolePermissionOverrides != null)
      && !hasUserManagementPermission(actor, "users.action.manage-access")) {
      return res.status(403).json({ code: "USER_ACCESS_ASSIGNMENT_DENIED", error: "Pengaturan akses Wali tidak diberikan kepada akun ini." });
    }
    if (requestedRolePermissionOverrides != null && !isValidRolePermissionOverrides(requestedRolePermissionOverrides, "Walisantri")) {
      return res.status(400).json({ code: "INVALID_ROLE_PERMISSION_OVERRIDES", error: "Pilihan akses rinci tidak sesuai dengan peran Wali Santri." });
    }
    const permissions = resolveUserModulePermissions(
      "Walisantri",
      requestedPermissions || undefined,
      requestedRolePermissionOverrides || undefined,
    );
    permissions.settings = false;
    const unauthorizedGrants = findUnauthorizedModuleGrants(
      actor.role,
      actor.modulePermissions,
      "Walisantri",
      permissions,
    );
    const unauthorizedRolePermissionGrants = findUnauthorizedRolePermissionGrants(
      actor.role as UserRole,
      actor.modulePermissions,
      "Walisantri",
      permissions,
    );
    if (unauthorizedGrants.length || unauthorizedRolePermissionGrants.length) {
      return res.status(403).json({
        code: unauthorizedRolePermissionGrants.length ? "FORBIDDEN_ROLE_PERMISSION" : "FORBIDDEN_MODULE_PERMISSION",
        error: unauthorizedRolePermissionGrants.length
          ? "Izin bagian, tindakan, atau data yang diminta melampaui kewenangan akun Anda."
          : "Izin modul yang diminta melampaui batas role atau kewenangan akun Anda.",
      });
    }
    try {
      const invitation = await createGuardianAccountInvitation({
        tenantId: actor.tenantId,
        guardianId,
        email,
        modulePermissions: permissions,
        createdByUid: actor.uid,
      });
      return res.status(invitation.linkedExistingAccount ? 200 : 201).json({
        success: true,
        linkedExistingAccount: Boolean(invitation.linkedExistingAccount),
        linkedStudentCount: invitation.linkedStudentCount || 0,
        inviteUrl: invitation.inviteUrl || null,
        expiresAt: invitation.expiresAt || null,
        message: invitation.linkedExistingAccount
          ? "Akun Wali terverifikasi berhasil ditautkan ke data Master Data."
          : "Tautan aktivasi dibuat. Bagikan tautan ini hanya kepada pemilik email yang dituju.",
      });
    } catch (err: any) {
      const unavailable = identityFailure(res, err);
      if (unavailable) return unavailable;
      return res.status(400).json({ code: "INVITATION_FAILED", error: "Undangan Wali tidak dapat dibuat. Periksa data dan coba kembali." });
    }
  });

  app.post("/api/guardian-invitations/verify", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Referrer-Policy", "no-referrer");
    const token = typeof req.body?.token === "string" ? req.body.token.trim() : "";
    if (!/^[A-Za-z0-9_-]{43}$/.test(token)) {
      return res.status(400).json({ code: "INVALID_INVITATION", error: "Tautan aktivasi tidak valid atau telah kedaluwarsa." });
    }
    try {
      const sessionUser = (req as any).user;
      const email = await verifyGuardianAccountInvitation(token, sessionUser.uid, sessionUser.email || "");
      return res.json({ success: true, email });
    } catch (err: any) {
      const unavailable = identityFailure(res, err);
      if (unavailable) return unavailable;
      return res.status(400).json({ code: "INVITATION_VERIFY_FAILED", error: "Undangan Wali tidak dapat diverifikasi. Minta undangan baru bila diperlukan." });
    }
  });
  app.post("/api/guardian-invitations/claim", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Referrer-Policy", "no-referrer");
    const token = typeof req.body?.token === "string" ? req.body.token.trim() : "";
    if (!/^[A-Za-z0-9_-]{43}$/.test(token)) {
      return res.status(400).json({ code: "INVALID_INVITATION", error: "Tautan aktivasi tidak valid atau telah kedaluwarsa." });
    }
    try {
      const sessionUser = (req as any).user;
      const linkedStudentCount = await claimGuardianAccountInvitation(token, sessionUser.uid, sessionUser.email || "");
      return res.status(201).json({ success: true, linkedStudentCount });
    } catch (err: any) {
      const unavailable = identityFailure(res, err);
      if (unavailable) return unavailable;
      return res.status(400).json({ code: "INVITATION_CLAIM_FAILED", error: "Undangan Wali tidak dapat digunakan. Minta undangan baru bila diperlukan." });
    }
  });
  // 1. List / Search Users for acting admin's tenant
  app.get("/api/users/organization-units", requireAuth, requireTenantAdmin, requireUserManagementPermission("users.field.organization-unit"), async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const actor = (req as any).actor;
    try {
      const units = await listAssignableOrganizationUnits(actor.tenantId);
      return res.json({ units });
    } catch (err: any) {
      const unavailable = identityFailure(res, err);
      if (unavailable) return unavailable;
      return res.status(500).json({ code: "UNIT_LIST_FAILED", error: "Daftar unit organisasi tidak dapat dimuat." });
    }
  });

  // 1. List / Search Users for acting admin's tenant
  app.get("/api/users", requireAuth, requireTenantAdmin, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const actor = (req as any).actor;

    if (req.query.context === "cooperative"
      && (!isRolePermissionAllowed(actor.role as UserRole, "cooperative.tab.staff", actor.modulePermissions)
        || !isRolePermissionAllowed(actor.role as UserRole, "cooperative.field.staff-directory", actor.modulePermissions))) {
      return res.status(403).json({ code: "COOPERATIVE_STAFF_ACCESS_DENIED", error: "Daftar petugas koperasi tidak diberikan kepada akun ini." });
    }
    if (req.query.context !== "cooperative" && !hasUserManagementPermission(actor, "users.tab.directory")) {
      return res.status(403).json({ code: "USER_PERMISSION_DENIED", error: "Direktori akun tidak diberikan kepada akun ini." });
    }

    try {
      const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
      const roleFilter = typeof req.query.role === "string" ? req.query.role.trim() : "";
      const statusFilter = typeof req.query.status === "string" ? req.query.status.trim().toLowerCase() : "";
      if (req.query.context !== "cooperative" && q
        && (!hasUserManagementPermission(actor, "users.field.account-identity")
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

  app.get("/api/users/access-reviews/monthly", requireAuth, requireTenantAdmin, requireUserManagementPermission("users.action.manage-access"), async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const actor = (req as any).actor;
      return res.json(await getUserAccessMonthlyReviewState({ uid: actor.uid, tenantId: actor.tenantId, role: actor.role }));
    } catch (error) {
      if (error instanceof UserAccessReviewError) return res.status(error.statusCode).json({ code: "USER_ACCESS_REVIEW_FAILED", error: error.message });
      const unavailable = identityFailure(res, error);
      if (unavailable) return unavailable;
      return res.status(503).json({ code: "USER_ACCESS_REVIEW_UNAVAILABLE", error: "Ringkasan tinjauan akses belum dapat dimuat." });
    }
  });

  app.post("/api/users/access-reviews/monthly", requireAuth, requireTenantAdmin, requireUserManagementPermission("users.action.manage-access"), async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const actor = (req as any).actor;
      const result = await recordUserAccessMonthlyReview(
        { uid: actor.uid, tenantId: actor.tenantId, role: actor.role },
        req.body?.snapshotSha256,
      );
      return res.status(result.alreadyApplied ? 200 : 201).json(result);
    } catch (error) {
      if (error instanceof UserAccessReviewError) return res.status(error.statusCode).json({ code: "USER_ACCESS_REVIEW_FAILED", error: error.message });
      const unavailable = identityFailure(res, error);
      if (unavailable) return unavailable;
      return res.status(503).json({ code: "USER_ACCESS_REVIEW_UNAVAILABLE", error: "Tinjauan akses belum dapat dicatat." });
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


