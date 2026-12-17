type Row = Record<string, any>;

export class AccountingError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isAccountingId = (value: unknown): value is string => typeof value === "string" && uuid.test(value);

async function rpc(name: string, body: Row): Promise<Row> {
  const url = String(process.env.SUPABASE_URL || "").trim().replace(/\/+$/, "");
  const key = String(process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (!url || !key) throw new AccountingError(503, "Layanan akuntansi belum tersedia.");
  const headers = new Headers({ apikey: key, "Content-Type": "application/json" });
  if (!key.startsWith("sb_secret_")) headers.set("Authorization", "Bearer " + key);
  const response = await fetch(url + "/rest/v1/rpc/" + name, {
    method: "POST", headers, body: JSON.stringify(body), cache: "no-store",
  });
  const result = await response.json().catch(() => null);
  if (!response.ok) {
    const code = String(result?.code || "");
    if (code === "42501") throw new AccountingError(403, "Akses akuntansi ditolak.");
    if (code === "P0002") throw new AccountingError(404, "Data akuntansi tidak ditemukan.");
    if (code === "55000") throw new AccountingError(409, result?.message || "Status data tidak mengizinkan tindakan ini.");
    if (code === "23505") throw new AccountingError(409, "Kode atau permintaan sudah digunakan.");
    if (["23503", "23514", "22023", "22P02", "22007", "22008", "23502"].includes(code)) {
      throw new AccountingError(400, "Data akuntansi tidak valid atau tidak seimbang.");
    }
    throw new AccountingError(503, "Layanan akuntansi belum dapat diproses.");
  }
  if (!result || typeof result !== "object") throw new AccountingError(503, "Respons akuntansi tidak valid.");
  return result;
}

type Actor = { tenantId: string; uid: string; role: string };
function args(actor: Actor) {
  const roles: Record<string, string> = { Admin: "admin", SuperAdmin: "super_admin" };
  if (!roles[actor.role] || !isAccountingId(actor.tenantId) || !isAccountingId(actor.uid)) {
    throw new AccountingError(403, "Akses akuntansi ditolak.");
  }
  return { p_tenant: actor.tenantId, p_actor: actor.uid, p_role: roles[actor.role] };
}
function optionalId(value: unknown) {
  if (value == null || value === "") return null;
  if (!isAccountingId(value)) throw new AccountingError(400, "Identitas data tidak valid.");
  return value;
}
export async function accountingSnapshot(actor: Actor, entity: unknown, period: unknown, amounts: boolean) {
  const result = await rpc("accounting_snapshot", { ...args(actor), p_entity: optionalId(entity), p_period: optionalId(period) });
  if (!amounts) result.trialBalance = [];
  return result;
}
export async function accountingDetail(actor: Actor, entity: unknown, journal: unknown) {
  if (!isAccountingId(entity) || !isAccountingId(journal)) throw new AccountingError(400, "Identitas jurnal tidak valid.");
  return rpc("accounting_journal_detail", { ...args(actor), p_entity: entity, p_journal: journal });
}
export async function accountingLedger(actor: Actor, entity: unknown, account: unknown, period: unknown, offset: unknown) {
  const n = Number(offset || 0);
  if (!isAccountingId(entity) || !isAccountingId(account) || !Number.isSafeInteger(n) || n < 0 || n > 2147483647) {
    throw new AccountingError(400, "Parameter buku besar tidak valid.");
  }
  return rpc("accounting_account_ledger", { ...args(actor), p_entity: entity, p_account: account, p_period: optionalId(period), p_offset: n });
}
export async function accountingSppPreview(actor: Actor, query: Record<string, unknown>) {
  if (!isAccountingId(query.entity)) throw new AccountingError(400, "Pilih badan hukum terlebih dahulu.");
  const bill = optionalId(query.bill);
  const debit = optionalId(query.debit);
  const credit = optionalId(query.credit);
  if (bill && (typeof query.amount !== "string" || typeof query.event !== "string" || !debit || !credit)) {
    throw new AccountingError(400, "Lengkapi skenario dan akun jurnal.");
  }
  return rpc("accounting_spp_preview", { ...args(actor), p_entity: query.entity, p_bill: bill,
    p_event: bill ? query.event : null, p_amount: bill ? query.amount : null, p_debit: debit, p_credit: credit });
}
export async function accountingSppRules(actor: Actor, entity: unknown) {
  if (!isAccountingId(entity)) throw new AccountingError(400, "Pilih badan hukum terlebih dahulu.");
  return rpc("accounting_spp_rules_snapshot", { t: actor.tenantId, a: actor.uid, r: args(actor).p_role, e: entity });
}
export async function accountingSppAdvances(actor: Actor, entity: unknown) {
  if (!isAccountingId(entity)) throw new AccountingError(400, "Pilih badan hukum terlebih dahulu.");
  const auth = args(actor);
  return rpc("accounting_spp_advance_candidates", { t: auth.p_tenant, a: auth.p_actor, r: auth.p_role, e: entity });
}
export async function accountingSppReconciliation(actor: Actor, query: Record<string, unknown>) {
  const offset = Number(query.offset || 0);
  if (!isAccountingId(query.entity) || typeof query.cutoff !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(query.cutoff) || !Number.isSafeInteger(offset) || offset < 0 || offset > 2147483547) {
    throw new AccountingError(400, "Parameter rekonsiliasi tidak valid.");
  }
  const auth = args(actor);
  return rpc("accounting_spp_reconciliation", { t: auth.p_tenant, a: auth.p_actor, r: auth.p_role,
    e: query.entity, cutoff: query.cutoff, page_offset: offset });
}
export async function mutateAccountingSpp(actor: Actor, payload: Row, requestId: unknown) {
  if (!isAccountingId(requestId) || !payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new AccountingError(400, "Permintaan akuntansi tidak valid.");
  }
  const auth = args(actor);
  if (payload.action === "apply_advance") {
    return rpc("accounting_spp_apply_advance", { t: auth.p_tenant, a: auth.p_actor, r: auth.p_role, req: requestId, p: payload });
  }
  return rpc("accounting_spp_mutate", { t: auth.p_tenant, a: auth.p_actor, r: auth.p_role, req: requestId, payload });
}
export async function mutateAccounting(actor: Actor, payload: Row, requestId: unknown) {
  if (!isAccountingId(requestId) || !payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new AccountingError(400, "Permintaan akuntansi tidak valid.");
  }
  return rpc("accounting_mutate", { ...args(actor), p_request: requestId, p_payload: payload });
}

export async function accountingReports(actor: Actor, entity: unknown) {
  if (!isAccountingId(entity)) throw new AccountingError(400, "Pilih badan hukum terlebih dahulu.");
  const auth = args(actor);
  return rpc("accounting_report_snapshot", { t: auth.p_tenant, a: auth.p_actor, r: auth.p_role, e: entity });
}
export async function accountingReportRun(actor: Actor, entity: unknown, report: unknown) {
  if (!isAccountingId(entity) || !isAccountingId(report)) throw new AccountingError(400, "Identitas laporan tidak valid.");
  const auth = args(actor);
  return rpc("accounting_report_run", { t: auth.p_tenant, a: auth.p_actor, r: auth.p_role, e: entity, report });
}
export async function accountingReportPreview(actor: Actor, query: Record<string, unknown>) {
  if (!isAccountingId(query.entity) || !isAccountingId(query.template) || !isAccountingId(query.period)) {
    throw new AccountingError(400, "Pilih badan hukum, templat, dan periode.");
  }
  const auth = args(actor);
  return rpc("accounting_report_preview", { t: auth.p_tenant, a: auth.p_actor, r: auth.p_role, e: query.entity,
    template: query.template, period: query.period, unit: optionalId(query.unit), fund: optionalId(query.fund) });
}
export async function mutateAccountingReport(actor: Actor, payload: Row, requestId: unknown) {
  if (!isAccountingId(requestId) || !payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new AccountingError(400, "Permintaan laporan tidak valid.");
  }
  const auth = args(actor);
  return rpc("accounting_report_mutate", { t: auth.p_tenant, a: auth.p_actor, r: auth.p_role, req: requestId, payload });
}
export async function accountingBank(actor: Actor, entity: unknown, reconciliation: unknown) {
  if (!isAccountingId(entity)) throw new AccountingError(400, "Pilih badan hukum terlebih dahulu.");
  const auth = args(actor);
  return rpc("accounting_bank_snapshot", { t: auth.p_tenant, a: auth.p_actor, r: auth.p_role, e: entity, rec: optionalId(reconciliation) });
}
export async function mutateAccountingBank(actor: Actor, payload: Row, requestId: unknown) {
  if (!isAccountingId(requestId) || !payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new AccountingError(400, "Permintaan rekonsiliasi tidak valid.");
  }
  const auth = args(actor);
  return rpc("accounting_bank_mutate", { t: auth.p_tenant, a: auth.p_actor, r: auth.p_role, req: requestId, payload });
}
export async function accountingDonations(actor: Actor, entity: unknown) {
  if (!isAccountingId(entity)) throw new AccountingError(400, "Pilih badan hukum terlebih dahulu.");
  const auth = args(actor);
  return rpc("accounting_donation_snapshot", { t: auth.p_tenant, a: auth.p_actor, r: auth.p_role, e: entity });
}
export async function mutateAccountingDonation(actor: Actor, payload: Row, requestId: unknown) {
  if (!isAccountingId(requestId) || !payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new AccountingError(400, "Permintaan donasi tidak valid.");
  }
  const auth = args(actor);
  return rpc("accounting_donation_mutate", { t: auth.p_tenant, a: auth.p_actor, r: auth.p_role, req: requestId, payload });
}

export async function accountingPayables(actor: Actor, query: Record<string, unknown>) {
  const offset = Number(query.offset || 0);
  if (!isAccountingId(query.entity) || typeof query.cutoff !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(query.cutoff)
    || !Number.isSafeInteger(offset) || offset < 0 || offset > 2147483547) {
    throw new AccountingError(400, "Parameter utang tidak valid.");
  }
  const auth = args(actor);
  return rpc("accounting_payable_snapshot", { t: auth.p_tenant, a: auth.p_actor, r: auth.p_role,
    e: query.entity, cutoff: query.cutoff, page_offset: offset });
}
export async function mutateAccountingPayable(actor: Actor, payload: Row, requestId: unknown) {
  if (!isAccountingId(requestId) || !payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new AccountingError(400, "Permintaan utang tidak valid.");
  }
  const auth = args(actor);
  return rpc("accounting_payable_mutate", { t: auth.p_tenant, a: auth.p_actor, r: auth.p_role, req: requestId, payload });
}

export async function accountingFixedAssets(actor: Actor, entity: unknown) {
  if (!isAccountingId(entity)) throw new AccountingError(400, "Pilih badan hukum terlebih dahulu.");
  const auth = args(actor);
  return rpc("accounting_fixed_asset_snapshot", { t: auth.p_tenant, actor: auth.p_actor, r: auth.p_role, e: entity });
}
export async function mutateAccountingFixedAsset(actor: Actor, payload: Row, requestId: unknown) {
  if (!isAccountingId(requestId) || !payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new AccountingError(400, "Permintaan aset tidak valid.");
  }
  const auth = args(actor);
  return rpc("accounting_fixed_asset_mutate", { t: auth.p_tenant, u: auth.p_actor, r: auth.p_role, req: requestId, p: payload });
}
export async function accountingBudget(actor: Actor, entity: unknown, plan: unknown) {
  if (!isAccountingId(entity)) throw new AccountingError(400, "Pilih badan hukum terlebih dahulu.");
  const auth = args(actor);
  return rpc("accounting_budget_snapshot", { t: auth.p_tenant, a: auth.p_actor, r: auth.p_role, e: entity, plan: optionalId(plan) });
}
export async function mutateAccountingBudget(actor: Actor, payload: Row, requestId: unknown) {
  if (!isAccountingId(requestId) || !payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new AccountingError(400, "Permintaan pemetaan RKAT tidak valid.");
  }
  const auth = args(actor);
  return rpc("accounting_budget_mutate", { t: auth.p_tenant, a: auth.p_actor, r: auth.p_role, req: requestId, p: payload });
}
export async function accountingFunds(actor: Actor, entity: unknown) {
  if (!isAccountingId(entity)) throw new AccountingError(400, "Pilih badan hukum terlebih dahulu.");
  const auth = args(actor);
  return rpc("accounting_fund_snapshot", { t: auth.p_tenant, a: auth.p_actor, r: auth.p_role, e: entity });
}
export async function mutateAccountingFund(actor: Actor, payload: Row, requestId: unknown) {
  if (!isAccountingId(requestId) || !payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new AccountingError(400, "Permintaan aturan dana tidak valid.");
  }
  const auth = args(actor);
  return rpc("accounting_fund_mutate", { t: auth.p_tenant, a: auth.p_actor, r: auth.p_role, req: requestId, p: payload });
}
export async function accountingExpenses(actor: Actor, entity: unknown) {
  if (!isAccountingId(entity)) throw new AccountingError(400, "Pilih badan hukum terlebih dahulu.");
  const auth = args(actor);
  return rpc("accounting_expense_snapshot", { t: auth.p_tenant, a: auth.p_actor, r: auth.p_role, e: entity });
}
export async function mutateAccountingExpense(actor: Actor, payload: Row, requestId: unknown) {
  if (!isAccountingId(requestId) || !payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new AccountingError(400, "Permintaan jurnal pengeluaran tidak valid.");
  }
  const auth = args(actor);
  return rpc("accounting_expense_mutate", { t: auth.p_tenant, a: auth.p_actor, r: auth.p_role, req: requestId, p: payload });
}

export async function accountingCooperative(actor: Actor, entity: unknown) {
  if (!isAccountingId(entity)) throw new AccountingError(400, "Pilih badan hukum terlebih dahulu.");
  const auth = args(actor);
  return rpc("accounting_cooperative_snapshot", { t: auth.p_tenant, a: auth.p_actor, r: auth.p_role, e: entity });
}
export async function mutateAccountingCooperative(actor: Actor, payload: Row, requestId: unknown) {
  if (!isAccountingId(requestId) || !payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new AccountingError(400, "Permintaan jurnal koperasi tidak valid.");
  }
  const auth = args(actor);
  return rpc("accounting_cooperative_mutate", { t: auth.p_tenant, a: auth.p_actor, r: auth.p_role, req: requestId, p: payload });
}

export async function accountingInventory(actor: Actor, entity: unknown) {
  if (!isAccountingId(entity)) throw new AccountingError(400, "Pilih badan hukum terlebih dahulu.");
  const auth = args(actor);
  return rpc("accounting_inventory_snapshot", { t: auth.p_tenant, a: auth.p_actor, r: auth.p_role, e: entity });
}

export async function mutateAccountingInventory(actor: Actor, payload: Row, requestId: unknown) {
  if (!isAccountingId(requestId) || !payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new AccountingError(400, "Permintaan persediaan tidak valid.");
  }
  const auth = args(actor);
  return rpc("accounting_inventory_mutate", { t: auth.p_tenant, a: auth.p_actor, r: auth.p_role, req: requestId, p: payload });
}
