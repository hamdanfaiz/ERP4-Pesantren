import { isRolePermissionAllowed, type UserRole } from "../rbac";

export const ENTERPRISE_VIEWS = ["dashboard", "registry", "transfers", "billing", "analytics"] as const;
export type EnterpriseView = typeof ENTERPRISE_VIEWS[number];

export type EnterpriseReadAccess = {
  canView: boolean;
  unitSummary: boolean;
  unitDirectory: boolean;
  unitLocation: boolean;
  auditHistory: boolean;
  masterDataRecords: boolean;
  financeMappingRecords: boolean;
  financeBills: boolean;
  financeExpenses: boolean;
  financeLedger: boolean;
  financeAmounts: boolean;
  manageUnits: boolean;
  mapMasterData: boolean;
  mapFinanceRecords: boolean;
};

export function getEnterpriseReadAccess(
  role: UserRole,
  modulePermissions: Record<string, boolean> | null | undefined,
  view: EnterpriseView,
): EnterpriseReadAccess {
  const can = (id: string) => isRolePermissionAllowed(role, id, modulePermissions);
  return {
    canView: can(`enterprise.tab.${view}`),
    unitSummary: can("enterprise.field.unit-summary"),
    unitDirectory: can("enterprise.field.unit-directory"),
    unitLocation: can("enterprise.field.unit-location"),
    auditHistory: can("enterprise.field.audit-history"),
    masterDataRecords: can("enterprise.field.master-data-records"),
    financeMappingRecords: can("enterprise.field.finance-mapping-records"),
    financeBills: can("enterprise.field.finance-bills"),
    financeExpenses: can("enterprise.field.finance-expenses"),
    financeLedger: can("enterprise.field.finance-ledger"),
    financeAmounts: can("enterprise.field.finance-amounts"),
    manageUnits: can("enterprise.action.manage-units"),
    mapMasterData: can("enterprise.action.map-master-data"),
    mapFinanceRecords: can("enterprise.action.map-finance-records"),
  };
}

export function projectEnterpriseUnitsSnapshot(snapshot: Record<string, any>, access: EnterpriseReadAccess) {
  const sourceUnits = Array.isArray(snapshot.units) ? snapshot.units : [];
  const sourceEvents = Array.isArray(snapshot.events) ? snapshot.events : [];
  const units = access.unitDirectory ? sourceUnits.map((unit: Record<string, any>) => ({
    id: unit.id,
    code: unit.code,
    name: unit.name,
    unitType: unit.unitType,
    location: access.unitLocation ? unit.location : "",
    status: unit.status,
    createdAt: unit.createdAt,
    updatedAt: unit.updatedAt,
  })) : [];
  const events = access.auditHistory ? sourceEvents.map((event: Record<string, any>) => ({
    id: event.id,
    action: event.action,
    after: {
      ...(event.after?.name != null ? { name: event.after.name } : {}),
      ...(event.after?.code != null ? { code: event.after.code } : {}),
      ...(event.after?.unitType != null ? { unitType: event.after.unitType } : {}),
      ...(event.after?.status != null ? { status: event.after.status } : {}),
      ...(access.unitLocation && event.after?.location != null ? { location: event.after.location } : {}),
    },
    createdAt: event.createdAt,
  })) : [];
  return {
    units,
    events,
    summary: access.unitSummary ? {
      totalUnits: sourceUnits.length,
      activeUnits: sourceUnits.filter((unit: Record<string, any>) => String(unit.status || "").toLowerCase() === "active").length,
      auditEvents: access.auditHistory ? sourceEvents.length : null,
    } : null,
  };
}

export function projectEnterpriseUnmappedMasterData(snapshot: Record<string, any>, access: EnterpriseReadAccess) {
  if (!access.masterDataRecords) return { candidates: [], candidateCount: 0, students: [], studentCount: 0, limit: 100, offset: 0 };
  return {
    candidates: (snapshot.candidates || []).map((candidate: Record<string, any>) => ({
      id: candidate.id,
      name: candidate.name,
      registrationId: candidate.registrationId,
      stage: candidate.stage ?? null,
      createdAt: candidate.createdAt ?? null,
      hasLinkedStudent: candidate.hasLinkedStudent === true,
    })),
    candidateCount: Number(snapshot.candidateCount || 0),
    students: (snapshot.students || []).map((student: Record<string, any>) => ({
      id: student.id,
      name: student.name,
      nis: student.nis,
      grade: student.grade ?? null,
    })),
    studentCount: Number(snapshot.studentCount || 0),
    limit: Number(snapshot.limit || 100),
    offset: Number(snapshot.offset || 0),
  };
}

export function projectEnterpriseFinanceSnapshot(snapshot: Record<string, any>, access: EnterpriseReadAccess, view: EnterpriseView) {
  const amountsAllowed = access.financeAmounts;
  const bills = view === "billing" || view === "analytics" ? (access.financeBills ? (snapshot.bills || []).map((bill: Record<string, any>) => ({
    id: bill.id,
    santriName: bill.santriName,
    type: bill.type,
    period: bill.period,
    amount: amountsAllowed ? bill.amount : null,
    paidAmount: amountsAllowed ? bill.paidAmount : null,
    status: bill.status,
    date: bill.date,
    unitId: bill.unitId ?? null,
    unitName: bill.unitName ?? null,
  })) : []) : [];
  const expenses = view === "transfers" || view === "analytics" ? (access.financeExpenses ? (snapshot.expenses || []).map((expense: Record<string, any>) => ({
    id: expense.id,
    description: expense.description,
    category: expense.category,
    amount: amountsAllowed ? expense.amount : null,
    date: expense.date,
    status: expense.status,
    unitId: expense.unitId ?? null,
    unitName: expense.unitName ?? null,
    department: expense.department,
  })) : []) : [];
  const ledger = view === "transfers" ? (access.financeLedger ? (snapshot.ledger || []).map((entry: Record<string, any>) => ({
    id: entry.id,
    type: entry.type,
    description: entry.description,
    amount: amountsAllowed ? entry.amount : null,
    date: entry.date,
    unitId: entry.unitId ?? null,
    unitName: entry.unitName ?? null,
  })) : []) : [];
  return { bills, expenses, ledger };
}

export function projectEnterpriseUnmappedFinance(snapshot: Record<string, any>, access: EnterpriseReadAccess) {
  if (!access.financeMappingRecords) return { expenses: [], expenseCount: 0, limit: 100, offset: 0 };
  const expenses = (snapshot.expenses || []).map((expense: Record<string, any>) => ({
    id: expense.id,
    category: expense.category,
    description: expense.description,
    department: expense.department,
    amount: access.financeAmounts ? expense.amount : null,
    date: expense.date,
    status: expense.status,
    requesterName: "",
    hasLedgerEntry: expense.hasLedgerEntry === true,
  }));
  return {
    expenses,
    expenseCount: Number(snapshot.expenseCount || 0),
    limit: Number(snapshot.limit || 100),
    offset: Number(snapshot.offset || 0),
  };
}
