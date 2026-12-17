import { isRolePermissionAllowed, type UserRole } from "../rbac";

export const ERP_BUDGET_VIEWS = ["budget", "forecast", "expenses", "approvals", "books", "statements", "cashflow"] as const;
export type ErpBudgetView = typeof ERP_BUDGET_VIEWS[number];

export type FinanceBudgetReadAccess = {
  canView: boolean;
  budgetPlans: boolean;
  budgetAllocations: boolean;
  budgetActuals: boolean;
  financeLedger: boolean;
  financeBills: boolean;
  financeExpenses: boolean;
  financeAmounts: boolean;
  managePlans: boolean;
  approvePlans: boolean;
  closePlans: boolean;
  mapLegacyUnit: boolean;
};

export function getFinanceBudgetReadAccess(
  role: UserRole,
  modulePermissions: Record<string, boolean> | null | undefined,
  view: ErpBudgetView,
): FinanceBudgetReadAccess {
  const can = (id: string) => isRolePermissionAllowed(role, id, modulePermissions);
  return {
    canView: can(`erp.tab.${view}`),
    budgetPlans: can("erp.field.budget-plans"),
    budgetAllocations: can("erp.field.budget-allocations"),
    budgetActuals: can("erp.field.budget-actuals"),
    financeLedger: can("erp.field.finance-ledger"),
    financeBills: can("erp.field.finance-bills"),
    financeExpenses: can("erp.field.finance-expenses"),
    financeAmounts: can("erp.field.finance-amounts"),
    managePlans: can("erp.action.manage-plans"),
    approvePlans: can("erp.action.approve-plans"),
    closePlans: can("erp.action.close-plans"),
    mapLegacyUnit: can("erp.action.map-legacy-unit"),
  };
}

export function projectFinanceBudgetSnapshot(snapshot: Record<string, any>, access: FinanceBudgetReadAccess) {
  const plans = access.budgetPlans ? (snapshot.plans || []).map((plan: Record<string, any>) => ({
    id: plan.id,
    unitId: plan.unitId ?? null,
    unitCode: plan.unitCode ?? null,
    unitName: plan.unitName ?? null,
    unitStatus: plan.unitStatus ?? null,
    needsUnitMapping: plan.needsUnitMapping === true,
    periodLabel: plan.periodLabel,
    periodStart: plan.periodStart,
    periodEnd: plan.periodEnd,
    notes: plan.notes || "",
    status: plan.status,
    approvedAt: plan.approvedAt ?? null,
    closedAt: plan.closedAt ?? null,
    createdAt: plan.createdAt,
    updatedAt: plan.updatedAt,
    lines: access.budgetAllocations ? (plan.lines || []).map((line: Record<string, any>) => ({
      id: line.id,
      department: line.department,
      category: line.category,
      allocatedAmount: line.allocatedAmount,
      actualAmount: access.budgetActuals ? line.actualAmount : null,
    })) : [],
  })) : [];
  return {
    plans,
    units: access.budgetPlans ? (snapshot.units || []).map((unit: Record<string, any>) => ({
      id: unit.id, code: unit.code, name: unit.name, status: unit.status,
    })) : [],
    budgetCategories: access.budgetPlans && access.budgetAllocations ? (snapshot.budgetCategories || []).map((category: Record<string, any>) => ({
      id: category.id, code: category.code, name: category.name, description: category.description,
    })) : [],
    financeLocked: access.financeLedger ? snapshot.financeLocked === true : null,
  };
}

export function projectFinanceBudgetFinanceSnapshot(snapshot: Record<string, any>, access: FinanceBudgetReadAccess, view: "books" | "statements" | "cashflow") {
  const ledger = (view === "books" || view === "cashflow") && access.financeLedger ? (snapshot.ledger || []).map((item: Record<string, any>) => ({
    id: item.id,
    type: item.type,
    description: item.description,
    date: item.date,
    unitId: item.unitId ?? null,
    unitName: item.unitName ?? null,
    amount: access.financeAmounts ? item.amount : null,
  })) : [];
  const bills = view === "statements" && access.financeBills ? (snapshot.bills || []).map((item: Record<string, any>) => ({
    unitId: item.unitId ?? null,
    paidAmount: access.financeAmounts ? item.paidAmount : null,
  })) : [];
  const expenses = view === "statements" && access.financeExpenses ? (snapshot.expenses || []).map((item: Record<string, any>) => ({
    unitId: item.unitId ?? null,
    status: item.status,
    amount: access.financeAmounts ? item.amount : null,
  })) : [];
  return { ledger, bills, expenses };
}
