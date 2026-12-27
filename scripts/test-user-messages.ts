import assert from "node:assert/strict";
import { toERPUserMessage } from "../src/utils/userMessages";

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const guardedModuleFiles = [
  "src/pages/SupabaseAcademicReportPanel.tsx",
  "src/pages/SupabaseGeneralAffairManager.tsx",
  "src/components/SupabaseMasterDataAuditPanel.tsx",
  "src/pages/SupabaseEnterpriseUnitsManager.tsx",
  "src/pages/SupabaseHrisManager.tsx",
  "src/pages/SupabaseTahfidzSessions.tsx",
  "src/pages/SupabaseAlumniManager.tsx",
  "src/pages/SupabaseDocumentManager.tsx",
  "src/pages/SupabaseFinanceManager.tsx",
  "src/pages/SupabasePpdbManager.tsx",
  "src/pages/SupabaseFinanceBudgetManager.tsx",
  "src/pages/SupabaseAcademicManager.tsx",
  "src/pages/SupabaseLaundryManager.tsx",
  "src/pages/SupabaseHealthcareManager.tsx",
  "src/pages/SupabaseDonationManager.tsx",
  "src/pages/SupabaseCooperativeManager.tsx",
  "src/pages/SupabaseLibraryManager.tsx",
  "src/pages/SupabaseMarketplaceManager.tsx",
  "src/pages/SupabaseLMSManager.tsx",
  "src/pages/SupabaseCBTManager.tsx",
  "src/pages/SupabaseDashboardOverview.tsx",
  "src/components/SupabaseNamingSeriesManager.tsx",
  "src/components/SupabaseFacilityBooking.tsx",
  "src/pages/SupabaseCommunicationHub.tsx",
  "src/pages/SupabaseGeneralAffairsAssets.tsx",
  "src/pages/SettingsManager.tsx",
  "src/pages/TahfidzManager.tsx",
  "src/pages/FinanceManagerLegacy.tsx",
  "src/pages/CommunicationHubLegacy.tsx",
  "src/pages/DashboardLegacy.tsx",
  "src/pages/PPDBManagerLegacy.tsx",
  "src/pages/UserManagementView.tsx",
  "src/contexts/AuthContext.tsx",
  "src/components/ImportPreviewModal.tsx",
  "src/components/PrintableCardsDialog.tsx",
  "src/components/LetterPrintPreview.tsx",
  "src/components/LetterTemplateManager.tsx",
  "src/components/DocumentLetterDialog.tsx",
  "src/components/FinancePaymentGateway.tsx",
  "src/components/FinanceInstallmentForm.tsx",
  "src/components/FinanceCashier.tsx",
  "src/components/AcademicReportCardPreview.tsx",
  "src/components/CommunicationPrivacyWorkspace.tsx",
  "src/components/FinanceBillPortalSchedule.tsx",
  "src/components/LmsClassEnrollment.tsx",
  "src/components/LmsEnrollmentLifecycle.tsx",
  "src/components/LmsScheduleInstructor.tsx",
  "src/components/PageReportActions.tsx",
  "src/components/PayrollPph21Assistant.tsx",
  "src/components/PayrollPph21FinalAssistant.tsx",
  "src/components/PayrollRegister.tsx",
  "src/components/PpdbSelectionDecisions.tsx",
  "src/components/PpdbSelectionPreview.tsx",
  "src/components/PpdbSelectionTracks.tsx",
  "src/components/Pph21MonthlyEstimator.tsx",
  "src/components/Pph23Estimator.tsx",
  "src/components/PphFinalRentEstimator.tsx",
  "src/components/PpnEstimator.tsx",
  "src/components/StudentSavingsBulkDeposits.tsx",
  "src/components/StudentSavingsWorkspace.tsx",
  "src/components/TahfidzExamRubrics.tsx",
  "src/components/TahfidzRankingExport.tsx",
  "src/components/ZakatFitrahEstimator.tsx",
  "src/components/ZakatMalEstimator.tsx",
  "src/pages/SupabaseBoardingVisitsManager.tsx",
  "src/components/DiniyahRuleSettings.tsx",
  "src/components/FinanceWaiverManager.tsx",
  "src/components/PayrollSettlements.tsx",
  "src/pages/PasswordRecoveryView.tsx",
];
const rawServiceErrorSetter = /set[A-Za-z0-9_]+\(\s*[A-Za-z_$][\w$]*\s*(?:\?\.message|\.message|instanceof\s+Error)/;
const rawServiceErrorToast = /show[A-Za-z0-9_]*Toast\([^)]*\b(?:e|err|error|cause|problem|exception|[A-Za-z_$]*Error)\??\.message/i;
const rawServiceErrorTemplate = /\$\{\s*(?:error|err|caught|exception)\??\.message\s*(?:\|\|[^}]*)?\}/i;
for (const relativePath of guardedModuleFiles) {
  const source = fs.readFileSync(path.join(root, relativePath), "utf8");
  assert.match(source, /import\s+\{\s*toERPUserMessage\s*\}\s+from\s+["\'][^"\']*userMessages["\']/, `${relativePath} imports the shared customer-safe error mapper`);
  assert.match(source, /toERPUserMessage\(/, `${relativePath} maps service errors to customer-safe copy`);
  assert.doesNotMatch(source, rawServiceErrorSetter, `${relativePath} does not expose raw service error text`);
  assert.doesNotMatch(source, rawServiceErrorToast, `${relativePath} does not expose raw service error text in a toast`);
  assert.doesNotMatch(source, rawServiceErrorTemplate, `${relativePath} does not interpolate raw service errors into UI copy`);
}


function collectUiFiles(directory: string): string[] {
  return fs.readdirSync(path.join(root, directory), { withFileTypes: true }).flatMap((entry) => {
    const relativePath = path.posix.join(directory, entry.name);
    if (entry.isDirectory()) return collectUiFiles(relativePath);
    return /\\.(?:ts|tsx)$/.test(entry.name) ? [relativePath] : [];
  });
}
for (const relativePath of [...collectUiFiles("src/components"), ...collectUiFiles("src/pages")]) {
  const source = fs.readFileSync(path.join(root, relativePath), "utf8");
  assert.doesNotMatch(source, rawServiceErrorSetter, `${relativePath} does not pass raw service error text to UI state`);
  assert.doesNotMatch(source, rawServiceErrorToast, `${relativePath} does not pass raw service error text to a toast`);
  assert.doesNotMatch(source, rawServiceErrorTemplate, `${relativePath} does not interpolate raw service error text into UI copy`);
}

const fallback = "Tindakan belum dapat diproses. Silakan coba kembali.";
assert.equal(toERPUserMessage(new TypeError("Failed to fetch"), fallback), "Koneksi sedang bermasalah. Periksa jaringan lalu coba kembali.");
assert.equal(toERPUserMessage("Invalid login credentials", fallback), "Email atau kata sandi tidak sesuai. Periksa kembali lalu coba lagi.");
assert.equal(toERPUserMessage(new Error("Session expired"), fallback), "Sesi Anda telah berakhir. Silakan masuk kembali.");
assert.equal(toERPUserMessage(new Error("403 permission denied"), fallback), "Anda tidak memiliki akses untuk melakukan tindakan ini.");
assert.equal(toERPUserMessage(new Error("Missing or insufficient permissions."), fallback), "Anda tidak memiliki akses untuk melakukan tindakan ini.");
assert.equal(toERPUserMessage(new Error("Data changed since preview. 409"), fallback), "Data berubah sejak terakhir diperiksa. Muat ulang pratinjau sebelum melanjutkan.");
assert.equal(toERPUserMessage(new Error("Supabase RPC cbt_admin failed with PGRST202"), fallback), fallback, "provider diagnostics stay out of customer-facing messages");
assert.equal(toERPUserMessage(new Error('new row violates row-level security policy for table "students"'), fallback), fallback, "database policy details stay out of customer-facing messages");
assert.equal(toERPUserMessage(new Error("Hasil roster belum dapat dimuat."), fallback), fallback, "roster terminology stays out of customer-facing messages");
assert.equal(toERPUserMessage(new Error("Record kesehatan tidak ditemukan."), fallback), fallback, "English record terminology stays out of customer-facing messages");
assert.equal(toERPUserMessage(new Error("Data HRIS belum dapat dimuat."), fallback), fallback, "internal module acronyms stay out of customer-facing messages");
assert.equal(toERPUserMessage(new Error("Akses layanan ditolak oleh role atau permission."), fallback), "Anda tidak memiliki akses untuk melakukan tindakan ini.", "authorization errors use customer-safe copy");
assert.equal(toERPUserMessage(new Error("https://service.example.invalid/api/private"), fallback), fallback, "service URLs stay out of customer-facing messages");
assert.equal(toERPUserMessage(new Error("duplicate key value violates unique constraint finance_billings_pkey"), fallback), fallback, "database constraint details stay out of customer-facing messages");
assert.equal(toERPUserMessage(new Error("https://vqemuyzveuirlkvdggjd.supabase.co/rest/v1/finance"), fallback), fallback, "project endpoints stay out of customer-facing messages");
assert.equal(toERPUserMessage(new Error("Cannot read properties of undefined (reading 'map')"), fallback), fallback, "client runtime diagnostics stay out of customer-facing messages");
assert.equal(toERPUserMessage(new Error("calculateBalance is not a function"), fallback), fallback, "client runtime diagnostics stay out of customer-facing messages");
assert.equal(toERPUserMessage(new Error("Silakan pilih tanggal ujian."), fallback), "Silakan pilih tanggal ujian.", "safe Indonesian validation copy remains actionable");
assert.equal(toERPUserMessage({ message: "Stack trace: server failed" }, fallback), fallback, "unknown provider objects use a safe fallback");
assert.equal(toERPUserMessage(null, fallback), fallback, "empty errors use a safe fallback");

console.log("Customer-facing error copy checks passed.");
