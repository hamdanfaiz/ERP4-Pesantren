import { calculateDashboardNetCashflow } from "../utils/dashboardCashflow";
import type { DashboardOperationalSignalKind } from "../utils/dashboardOperationalSignalExplanation";
import { isRolePermissionAllowed, type UserRole } from "../rbac";

export type DashboardSurface = "dashboard" | "intelligence";
export type IntelligenceView = "executive" | "predictive" | "tahfidz-ai" | "warehouse" | "knowledge";

export type DashboardReadAccess = {
  canView: boolean;
  admissionsSummary: boolean;
  studentSummary: boolean;
  financeSummary: boolean;
  operationalSignals: boolean;
  exportSummary: boolean;
  tahfidzLeaderboard: boolean;
  documentSearch: boolean;
};

export function getDashboardReadAccess(
  role: UserRole,
  modulePermissions: Record<string, boolean> | null | undefined,
  surface: DashboardSurface,
  view: IntelligenceView = "executive",
): DashboardReadAccess {
  const can = (id: string) => isRolePermissionAllowed(role, id, modulePermissions);
  if (surface === "dashboard") {
    const canView = can("dashboard.tab.overview");
    return {
      canView,
      admissionsSummary: canView && can("dashboard.field.admissions-summary"),
      studentSummary: canView && can("dashboard.field.student-summary"),
      financeSummary: canView && can("dashboard.field.finance-summary"),
      operationalSignals: canView && can("dashboard.field.operational-signals"),
      exportSummary: canView && can("dashboard.action.export-summary"),
      tahfidzLeaderboard: false,
      documentSearch: false,
    };
  }
  const canView = can(`intelligence.tab.${view}`);
  const metrics = canView && can("intelligence.field.operational-metrics");
  return {
    canView,
    admissionsSummary: metrics,
    studentSummary: metrics,
    financeSummary: metrics,
    operationalSignals: metrics,
    exportSummary: false,
    tahfidzLeaderboard: canView && view === "tahfidz-ai" && can("intelligence.field.tahfidz-leaderboard"),
    documentSearch: canView && view === "knowledge" && can("intelligence.field.document-search"),
  };
}

export function projectDashboardSnapshot(snapshot: Record<string, any>, access: DashboardReadAccess) {
  const ppdb = snapshot.ppdb || {};
  const masterData = snapshot.masterData || {};
  const finance = snapshot.finance || {};
  const operationalSignals: DashboardOperationalSignalKind[] = [];
  if (access.operationalSignals) {
    if (ppdb.enabled === true && Number(ppdb.pending || 0) > 0) operationalSignals.push("pending-admissions");
    if (finance.enabled === true) {
      if (Number(finance.verificationCount || 0) > 0) operationalSignals.push("payment-verification");
      if (Number(finance.openBillCount || 0) > 0) operationalSignals.push("open-bills");
      if (calculateDashboardNetCashflow(finance) < 0) operationalSignals.push("negative-cashflow");
    }
  }
  return {
    operationalSignals,
    ppdb: access.admissionsSummary ? {
      enabled: ppdb.enabled === true,
      total: ppdb.total,
      accepted: ppdb.accepted,
      pending: ppdb.pending,
      stages: Array.isArray(ppdb.stages) ? ppdb.stages.map((item: Record<string, unknown>) => ({ stage: item.stage, count: item.count })) : [],
    } : { enabled: false },
    masterData: access.studentSummary ? {
      enabled: masterData.enabled === true,
      activeStudents: masterData.activeStudents,
      maleStudents: masterData.maleStudents,
      femaleStudents: masterData.femaleStudents,
    } : { enabled: false },
    finance: access.financeSummary ? {
      enabled: finance.enabled === true,
      openBillCount: finance.openBillCount,
      outstandingAmount: finance.outstandingAmount,
      unpaidCount: finance.unpaidCount,
      partialCount: finance.partialCount,
      verificationCount: finance.verificationCount,
      periodIncome: finance.periodIncome,
      periodExpense: finance.periodExpense,
      periodWalletDeposits: finance.periodWalletDeposits,
      periodWalletRedemptions: finance.periodWalletRedemptions,
      walletLiability: finance.walletLiability,
      monthlyTrend: Array.isArray(finance.monthlyTrend) ? finance.monthlyTrend.map((item: Record<string, unknown>) => ({
        month: item.month,
        income: item.income,
        expense: item.expense,
        walletDeposits: item.walletDeposits,
        walletRedemptions: item.walletRedemptions,
      })) : [],
    } : { enabled: false },
    periodStart: snapshot.periodStart,
    periodEnd: snapshot.periodEnd,
  };
}
