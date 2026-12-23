import { financeGatewayRest, SupabaseFinanceError } from "./supabaseFinance";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function id(value: unknown): string {
  if (typeof value !== "string" || !uuid.test(value)) throw new SupabaseFinanceError(400, "Identitas pengingat tidak valid.");
  return value;
}
function rpc(name: string, body: Record<string, unknown>) {
  return financeGatewayRest("/rest/v1/rpc/" + name, { method: "POST", body: JSON.stringify(body) });
}
export function listBillPortal(t: string, a: string, r: string) {
  return rpc("finance_bill_portal_list", { t, a, r });
}
export function scheduleBillPortal(t: string, a: string, r: string, bill: unknown, when: unknown, step: unknown, count: unknown) {
  if (typeof when !== "string" || !Number.isFinite(Date.parse(when)) ||
      !Number.isInteger(step) || ![7, 14, 21].includes(step as number) ||
      !Number.isInteger(count) || (count as number) < 1 || (count as number) > 4)
    throw new SupabaseFinanceError(400, "Jadwal pengingat tidak valid.");
  return rpc("schedule_finance_bill_portal", { t, a, r, b: id(bill), when_at: when, step_days: step, repeat_count: count });
}
export function cancelBillPortal(t: string, a: string, r: string, series: unknown) {
  return rpc("cancel_finance_bill_portal", { t, a, r, s: id(series) });
}
export function myBillPortal(t: string, u: string) { return rpc("my_finance_bill_portal", { t, u }); }
export function readBillPortal(t: string, u: string, reminder: unknown) {
  return rpc("read_finance_bill_portal", { t, u, j: id(reminder) });
}
