import { buildReceivableAging } from "./financeReceivableAging";

type Bill = Parameters<typeof buildReceivableAging>[0][number] & { status: string };

// A work list only. Payments awaiting verification must not trigger follow-up.
export function buildCollectionFollowUp(bills: Bill[], businessDate: string) {
  const eligible = bills.filter(bill => bill.status === "unpaid" || bill.status === "partial");
  return buildReceivableAging(eligible, businessDate).rows
    .filter(row => row.days !== null && row.days > 0)
    .sort((a, b) => b.days! - a.days! || a.id.localeCompare(b.id));
}
