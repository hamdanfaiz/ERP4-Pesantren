import { buildReceivableAging } from "./financeReceivableAging";

type Bill = Parameters<typeof buildReceivableAging>[0][number] & { status: string };

// A work list only. Payments awaiting verification must not trigger follow-up.
export function buildCollectionFollowUp(bills: Bill[], businessDate: string) {
  const eligible = bills.filter(bill => bill.status === "unpaid" || bill.status === "partial");
  return buildReceivableAging(eligible, businessDate).rows
    .filter(row => row.days !== null && row.days > 0)
    .sort((a, b) => b.days! - a.days! || a.id.localeCompare(b.id));
}

// In-app reminders use the tenant's date and only outstanding, actionable bills.
export function buildGuardianBillReminders(bills: Bill[], businessDate: string) {
  const eligible = bills.filter(bill => bill.status === "unpaid" || bill.status === "partial");
  const today = Date.parse(businessDate);
  return buildReceivableAging(eligible, businessDate).rows.flatMap(row => {
    if (!row.dueDate) return [];
    const daysUntilDue = Math.round((Date.parse(row.dueDate) - today) / 86400000);
    if (daysUntilDue > 3) return [];
    return [{ ...row, daysUntilDue, phase: daysUntilDue < 0 ? "overdue" as const
      : daysUntilDue === 0 ? "due_today" as const : "due_soon" as const }];
  }).sort((a, b) => a.daysUntilDue - b.daysUntilDue || a.id.localeCompare(b.id));
}
