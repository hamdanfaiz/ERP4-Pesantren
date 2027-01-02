type Row = Record<string, any>;

export class AccountingError extends Error {
  constructor(public status: number, message: string) {
    super(message);
    if (process.env.ERP4_ACCOUNTING_UAT_DIAGNOSTICS === "true" && status >= 500) {
      console.error("Accounting UAT diagnostic: accounting error", JSON.stringify({ status }));
    }
  }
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
    if (process.env.ERP4_ACCOUNTING_UAT_DIAGNOSTICS === "true") {
      console.error("Accounting UAT diagnostic: RPC failure", JSON.stringify({ name, status: response.status, code: code || "unknown" }));
    }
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
export async function accountingSppAutomation(actor: Actor, entity: unknown) {
  if (!isAccountingId(entity)) throw new AccountingError(400, "Badan hukum tidak valid.");
  const auth = args(actor);
  return rpc("accounting_spp_automation_snapshot", { t: auth.p_tenant, a: auth.p_actor, r: auth.p_role, e: entity });
}
export async function configureAccountingSppAutomation(actor: Actor, payload: Row, requestId: unknown) {
  if (!isAccountingId(requestId) || !payload || !isAccountingId(payload.entityId) || !isAccountingId(payload.ruleId)
    || payload.action !== "configure_settlement_automation" || typeof payload.enabled !== "boolean") {
    throw new AccountingError(400, "Pengaturan otomatisasi tidak valid.");
  }
  const auth = args(actor);
  return rpc("accounting_spp_automation_set", { t: auth.p_tenant, a: auth.p_actor, r: auth.p_role, req: requestId, p: payload });
}
export async function processAccountingSppSettlements() {
  return rpc("accounting_process_spp_settlements", {});
}
export async function payrollAnnualRegister(actor: Actor, entity: unknown, unit: unknown, year: unknown) {
  if (!isAccountingId(entity) || !isAccountingId(unit) || typeof year !== "string" ||
      !/^\d{4}$/.test(year) || Number(year) < 2000 || Number(year) > 9998) {
    throw new AccountingError(400, "Badan hukum, unit atau tahun tidak valid.");
  }
  const auth = args(actor);
  return rpc("payroll_annual_register", { t: auth.p_tenant, a: auth.p_actor, r: auth.p_role, e: entity, u: unit, y: Number(year) });
}
export async function payrollSnapshot(actor: Actor, entity: unknown, unit: unknown) {
  if (!isAccountingId(entity) || (unit !== undefined && unit !== "" && !isAccountingId(unit))) throw new AccountingError(400, "Badan hukum atau unit tidak valid.");
  const auth = args(actor);
  return rpc("payroll_snapshot", { t: auth.p_tenant, a: auth.p_actor, r: auth.p_role, e: entity, u: unit || null });
}
export async function payrollRunDetail(actor: Actor, entity: unknown, run: unknown) {
  if (!isAccountingId(entity) || !isAccountingId(run)) throw new AccountingError(400, "Referensi penggajian tidak valid.");
  const auth = args(actor);
  return rpc("payroll_run_detail", { t: auth.p_tenant, a: auth.p_actor, r: auth.p_role, e: entity, run });
}
export async function mutatePayroll(actor: Actor, payload: Row, requestId: unknown) {
  if (!isAccountingId(requestId) || !payload || typeof payload !== "object" || Array.isArray(payload)) throw new AccountingError(400, "Permintaan penggajian tidak valid.");
  const auth = args(actor);
  return rpc("payroll_mutate", { t: auth.p_tenant, a: auth.p_actor, r: auth.p_role, req: requestId, p: payload });
}
export async function payrollSettlementSnapshot(actor: Actor, entity: unknown, run: unknown) {
  if (!isAccountingId(entity) || !isAccountingId(run)) throw new AccountingError(400, "Referensi penggajian tidak valid.");
  const auth = args(actor);
  return rpc("payroll_settlement_snapshot", { t: auth.p_tenant, a: auth.p_actor, r: auth.p_role, e: entity, run });
}
export async function mutatePayrollSettlement(actor: Actor, payload: Row, requestId: unknown) {
  if (!isAccountingId(requestId) || !payload || typeof payload !== "object" || Array.isArray(payload))
    throw new AccountingError(400, "Permintaan pelunasan tidak valid.");
  const auth = args(actor);
  return rpc("payroll_settlement_mutate", { t: auth.p_tenant, a: auth.p_actor, r: auth.p_role, req: requestId, p: payload });
}
export async function studentSavingsSnapshot(actor: Actor, entity: unknown, offset: unknown, search: unknown) {
  const off = Number(offset || 0);
  if (!isAccountingId(entity) || !Number.isSafeInteger(off) || off < 0 || off > 2147483547 ||
    typeof search !== "string" || search.length > 100) throw new AccountingError(400, "Parameter tabungan tidak valid.");
  const auth = args(actor);
  return rpc("student_savings_snapshot", { t: auth.p_tenant, a: auth.p_actor, r: auth.p_role, e: entity, off, search });
}
export async function mutateStudentSavings(actor: Actor, payload: Row, requestId: unknown) {
  if (!isAccountingId(requestId) || !payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new AccountingError(400, "Permintaan tabungan tidak valid.");
  }
  const auth = args(actor);
  return rpc("student_savings_mutate", { t: auth.p_tenant, a: auth.p_actor, r: auth.p_role, req: requestId, p: payload });
}
export async function studentSavingsClassOptions(actor: Actor, entity: unknown, classId: unknown) {
  if (!isAccountingId(entity) || (classId != null && (typeof classId !== "string" || !classId.length || classId.length > 160))) {
    throw new AccountingError(400, "Kelas atau badan hukum tidak valid.");
  }
  const auth = args(actor);
  return rpc("student_savings_class_options", { t: auth.p_tenant, a: auth.p_actor, r: auth.p_role, e: entity, c: classId || null });
}
export async function submitStudentSavingsBulk(actor: Actor, payload: Row, requestId: unknown) {
  if (!isAccountingId(requestId) || !payload || typeof payload !== "object" || Array.isArray(payload)
    || payload.action !== "bulk_deposit" || !isAccountingId(payload.entityId) || !isAccountingId(payload.programId)
    || typeof payload.classId !== "string" || !payload.classId.length || payload.classId.length > 160
    || typeof payload.reference !== "string" || payload.reference.trim().length < 3 || payload.reference.length > 500
    || !Array.isArray(payload.items) || !payload.items.length || payload.items.length > 100
    || payload.items.some((item: Row) => !item || !isAccountingId(item.studentId) || !/^[0-9]{1,14}$/.test(String(item.amount)) || BigInt(item.amount) <= 0n)) {
    throw new AccountingError(400, "Setoran sekaligus tidak valid.");
  }
  const auth = args(actor);
  return rpc("student_savings_bulk_deposits", { t: auth.p_tenant, a: auth.p_actor, r: auth.p_role, req: requestId, p: payload });
}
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

// The snapshot retains its bounded recent-journal list for existing consumers.
// This separate read allows authorized users to browse the entire journal history.
export async function accountingJournalPage(actor: Actor, query: Record<string, unknown>) {
  const auth = args(actor);
  const entity = query.entity;
  const period = optionalId(query.period);
  const offset = query.offset === undefined ? 0 : Number(query.offset);
  const search = query.search === undefined ? "" : query.search;
  const status = query.status === undefined ? "" : query.status;
  if (!isAccountingId(entity) || !Number.isSafeInteger(offset) || offset < 0 || offset > 2147483547
    || typeof search !== "string" || search.length > 100
    || typeof status !== "string" || !["", "draft", "posted"].includes(status)) {
    throw new AccountingError(400, "Parameter daftar jurnal tidak valid.");
  }
  const result = await rpc("accounting_journal_page", {
    t: auth.p_tenant, a: auth.p_actor, r: auth.p_role, e: entity, p: period,
    off: offset, term: search.trim(), st: status,
  });
  const rows: unknown = result.rows;
  if (!Array.isArray(rows)) throw new AccountingError(503, "Daftar jurnal belum dapat dimuat.");
  return { rows: rows.slice(0, 100), hasMore: rows.length > 100, offset };
}
export async function accountingLedger(actor: Actor, entity: unknown, account: unknown, period: unknown, offset: unknown) {
  const n = Number(offset || 0);
  if (!isAccountingId(entity) || !isAccountingId(account) || !Number.isSafeInteger(n) || n < 0 || n > 2147483647) {
    throw new AccountingError(400, "Parameter buku besar tidak valid.");
  }
  if (n > 2147483547) throw new AccountingError(400, "Halaman buku besar tidak valid.");
  const auth = args(actor);
  return rpc("accounting_ledger_report", { t: auth.p_tenant, a: auth.p_actor, r: auth.p_role,
    e: entity, acct: account, per: optionalId(period), off: n });
}
export async function accountingReportLedger(actor: Actor, query: Record<string, unknown>) {
  const off = Number(query.offset || 0);
  if (!isAccountingId(query.entity) || !isAccountingId(query.account) || !isAccountingId(query.period)
    || !Number.isSafeInteger(off) || off < 0 || off > 2147483547) throw new AccountingError(400, "Parameter sumber laporan tidak valid.");
  const auth = args(actor);
  return rpc("accounting_report_ledger", { t: auth.p_tenant, a: auth.p_actor, r: auth.p_role, e: query.entity,
    acct: query.account, per: query.period, unit: optionalId(query.unit), row_fund: optionalId(query.fund), off });
}
export async function accountingDimensions(actor: Actor, query: Record<string, unknown>) {
  const offset = Number(query.offset || 0);
  if (!isAccountingId(query.entity) || !Number.isSafeInteger(offset) || offset < 0 || offset > 2147483547) {
    throw new AccountingError(400, "Parameter laporan dimensi tidak valid.");
  }
  return rpc("accounting_dimension_report", { t: actor.tenantId, a: actor.uid, r: args(actor).p_role,
    e: query.entity, p: optionalId(query.period), cc: optionalId(query.costCenter),
    pr: optionalId(query.project), off: offset });
}
export async function accountingCashbook(actor: Actor, query: Record<string, unknown>) {
  const offset = Number(query.offset || 0);
  if (![query.entity, query.template, query.period, query.account].every(isAccountingId) ||
    !Number.isSafeInteger(offset) || offset < 0 || offset > 2147483547) {
    throw new AccountingError(400, "Parameter buku kas tidak valid.");
  }
  const auth = args(actor);
  return rpc("accounting_cashbook_report", { t: auth.p_tenant, a: auth.p_actor, r: auth.p_role,
    e: query.entity, tmpl: query.template, per: query.period, acct: query.account,
    unit: optionalId(query.unit), fund: optionalId(query.fund), off: offset });
}
export async function accountingPresentation(actor: Actor, query: Record<string, unknown>) {
  if (!isAccountingId(query.entity)) throw new AccountingError(400, "Pilih badan hukum terlebih dahulu.");
  const auth = args(actor);
  return rpc("accounting_presentation_report", { t: auth.p_tenant, a: auth.p_actor, r: auth.p_role,
    e: query.entity, pol: optionalId(query.policy), per: optionalId(query.period), prev: optionalId(query.previous) });
}
export async function mutateAccountingPresentation(actor: Actor, payload: Row, requestId: unknown) {
  if (!isAccountingId(requestId) || !payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new AccountingError(400, "Permintaan penyajian tidak valid.");
  }
  const auth = args(actor);
  return rpc("accounting_presentation_mutate", { t: auth.p_tenant, a: auth.p_actor, r: auth.p_role, req: requestId, p: payload });
}
export async function accountingExpenseNatureList(actor: Actor, entity: unknown) {
  if (!isAccountingId(entity)) throw new AccountingError(400, "Pilih badan hukum terlebih dahulu.");
  const auth = args(actor);
  return rpc("accounting_expense_nature_list", { t: auth.p_tenant, a: auth.p_actor, r: auth.p_role, e: entity });
}
export async function accountingExpenseNaturePreview(actor: Actor, payload: Row) {
  if (!payload || ![payload.entityId, payload.policyId, payload.periodId].every(isAccountingId) ||
    !payload.configuration || typeof payload.configuration !== "object" || Array.isArray(payload.configuration)) {
    throw new AccountingError(400, "Parameter pengungkapan beban tidak valid.");
  }
  const auth = args(actor);
  return rpc("accounting_expense_nature_source", { t: auth.p_tenant, a: auth.p_actor, r: auth.p_role,
    e: payload.entityId, pol: payload.policyId, per: payload.periodId, prev: optionalId(payload.previousId), cfg: payload.configuration });
}
export async function mutateAccountingExpenseNature(actor: Actor, payload: Row, requestId: unknown) {
  if (!isAccountingId(requestId) || !payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new AccountingError(400, "Permintaan pengungkapan beban tidak valid.");
  }
  const auth = args(actor);
  return rpc("accounting_expense_nature_mutate", { t: auth.p_tenant, a: auth.p_actor, r: auth.p_role, req: requestId, p: payload });
}
export async function accountingManagementMeasures(actor: Actor, entity: unknown) {
  if (!isAccountingId(entity)) throw new AccountingError(400, "Pilih badan hukum terlebih dahulu.");
  const auth = args(actor);
  return rpc("accounting_management_measures", { t: auth.p_tenant, a: auth.p_actor, r: auth.p_role, e: entity });
}

export async function accountingIndirectList(actor: Actor, entity: unknown) {
  if (!isAccountingId(entity)) throw new AccountingError(400, "Pilih badan hukum terlebih dahulu.");
  const auth = args(actor);
  return rpc("accounting_indirect_list", { t: auth.p_tenant, a: auth.p_actor, r: auth.p_role, e: entity });
}

export async function accountingIndirectPreview(actor: Actor, query: Record<string, unknown>) {
  if (![query.entity, query.policy, query.template, query.period].every(isAccountingId)) {
    throw new AccountingError(400, "Pilih badan hukum, kebijakan, templat dan periode.");
  }
  const auth = args(actor);
  return rpc("accounting_indirect_source", { t: auth.p_tenant, a: auth.p_actor, r: auth.p_role,
    e: query.entity, pol: query.policy, tmpl: query.template, per: query.period });
}

export async function mutateAccountingIndirect(actor: Actor, payload: Row, requestId: unknown) {
  if (!isAccountingId(requestId) || !payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new AccountingError(400, "Permintaan laporan tidak valid.");
  }
  const auth = args(actor);
  return rpc("accounting_indirect_mutate", { t: auth.p_tenant, a: auth.p_actor, r: auth.p_role, req: requestId, p: payload });
}
export async function mutateAccountingManagementMeasure(actor: Actor, payload: Row, requestId: unknown) {
  if (!isAccountingId(requestId) || !payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new AccountingError(400, "Permintaan pengungkapan tidak valid.");
  }
  const auth = args(actor);
  return rpc("accounting_management_measure_mutate", { t: auth.p_tenant, a: auth.p_actor, r: auth.p_role, req: requestId, p: payload });
}
export async function accountingTax(actor: Actor, query: Record<string, unknown>) {
  const off = Number(query.offset || 0);
  if (!isAccountingId(query.entity) || typeof query.starts !== "string" || typeof query.ends !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(query.starts) || !/^\d{4}-\d{2}-\d{2}$/.test(query.ends) ||
    !Number.isSafeInteger(off) || off < 0 || off > 2147483547) throw new AccountingError(400, "Periode pajak tidak valid.");
  const auth = args(actor);
  return rpc("accounting_tax_report", { t: auth.p_tenant, a: auth.p_actor, r: auth.p_role,
    e: query.entity, starts: query.starts, ends: query.ends, off });
}
export async function accountingTaxLines(actor: Actor, entity: unknown, search: unknown) {
  if (!isAccountingId(entity) || typeof search !== "string" || !search.trim() || search.length > 80) {
    throw new AccountingError(400, "Pencarian jurnal tidak valid.");
  }
  const auth = args(actor);
  return rpc("accounting_tax_journal_lines", { t: auth.p_tenant, a: auth.p_actor, r: auth.p_role, e: entity, search });
}
export async function accountingTaxReconciliation(actor: Actor, query: Record<string, unknown>) {
  const date = /^\d{4}-\d{2}-\d{2}$/;
  if (!isAccountingId(query.entity) || typeof query.starts !== "string" || typeof query.ends !== "string" ||
      !date.test(query.starts) || !date.test(query.ends) || query.starts > query.ends) {
    throw new AccountingError(400, "Periode pajak tidak valid.");
  }
  const auth = args(actor);
  return rpc("accounting_tax_reconciliation", { t: auth.p_tenant, a: auth.p_actor, r: auth.p_role,
    e: query.entity, starts: query.starts, ends: query.ends });
}
export async function mutateAccountingTax(actor: Actor, payload: Row, requestId: unknown) {
  if (!isAccountingId(requestId) || !payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new AccountingError(400, "Permintaan pajak tidak valid.");
  }
  const auth = args(actor);
  return rpc("accounting_tax_mutate", { t: auth.p_tenant, a: auth.p_actor, r: auth.p_role, req: requestId, p: payload });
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
export async function accountingSppRules(actor: Actor, entity: unknown, cursor: Record<string, unknown> = {}) {
  if (!isAccountingId(entity)) throw new AccountingError(400, "Pilih badan hukum terlebih dahulu.");
  const { date, id, kind } = cursor;
  const empty = date == null && id == null && kind == null;
  const validDate = typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date)
    && Number.isFinite(Date.parse(date)) && new Date(date + "T00:00:00Z").toISOString().slice(0, 10) === date;
  if (!empty && (!validDate || !isAccountingId(id) || (kind !== "bill" && kind !== "ledger"))) {
    throw new AccountingError(400, "Posisi daftar sumber tidak valid.");
  }
  return rpc("accounting_spp_catalog_page", { t: actor.tenantId, a: actor.uid, r: args(actor).p_role,
    e: entity, cursor_date: empty ? null : date, cursor_id: empty ? null : id, cursor_kind: empty ? null : kind });
}
export async function accountingSppAdvances(actor: Actor, entity: unknown) {
  if (!isAccountingId(entity)) throw new AccountingError(400, "Pilih badan hukum terlebih dahulu.");
  const auth = args(actor);
  return rpc("accounting_spp_advance_candidates", { t: auth.p_tenant, a: auth.p_actor, r: auth.p_role, e: entity });
}
export async function accountingSppAdvancePage(actor: Actor, query: Record<string, unknown>) {
  const { entity, date, id } = query;
  const empty = date == null && id == null;
  const validDate = typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date)
    && Number.isFinite(Date.parse(date)) && new Date(date + "T00:00:00Z").toISOString().slice(0, 10) === date;
  if (!isAccountingId(entity) || (!empty && (!validDate || !isAccountingId(id)))) {
    throw new AccountingError(400, "Posisi daftar penerimaan tidak valid.");
  }
  const auth = args(actor);
  return rpc("accounting_spp_advance_page", { t: auth.p_tenant, a: auth.p_actor, r: auth.p_role,
    e: entity, cursor_date: empty ? null : date, cursor_id: empty ? null : id, page_size: 100 });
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
  if (payload.action === "recognize_accrual") {
    return rpc("accounting_spp_recognize_accrual", { t: auth.p_tenant, a: auth.p_actor, r: auth.p_role, req: requestId, p: payload });
  }
  if (payload.action === "apply_advance") {
    return rpc("accounting_spp_apply_advance", { t: auth.p_tenant, a: auth.p_actor, r: auth.p_role, req: requestId, p: payload });
  }
  return rpc("accounting_spp_mutate_guarded", { t: auth.p_tenant, a: auth.p_actor, r: auth.p_role, req: requestId, payload });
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

export async function accountingReportMappingDiagnostics(actor: Actor, query: Record<string, unknown>) {
  const offset = query.offset === undefined ? "0" : query.offset;
  if (!isAccountingId(query.entity) || !isAccountingId(query.template) || !isAccountingId(query.period)
    || typeof offset !== "string" || !/^\d{1,7}$/.test(offset) || Number(offset) > 1000000) {
    throw new AccountingError(400, "Cakupan atau halaman laporan tidak valid.");
  }
  const auth = args(actor);
  return rpc("accounting_report_mapping_diagnostics", { t: auth.p_tenant, a: auth.p_actor, r: auth.p_role,
    e: query.entity, template: query.template, period: query.period, unit: optionalId(query.unit),
    fund: optionalId(query.fund), page_offset: Number(offset) });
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
export async function accountingBankStatement(actor: Actor, entity: unknown, reconciliation: unknown) {
  if (!isAccountingId(entity) || !isAccountingId(reconciliation)) throw new AccountingError(400, "Pilih rekonsiliasi bank.");
  const auth = args(actor);
  return rpc("accounting_bank_statement", { t: auth.p_tenant, a: auth.p_actor, r: auth.p_role, e: entity, rec: reconciliation });
}
export async function mutateAccountingBank(actor: Actor, payload: Row, requestId: unknown) {
  if (!isAccountingId(requestId) || !payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new AccountingError(400, "Permintaan rekonsiliasi tidak valid.");
  }
  const auth = args(actor);
  return rpc("accounting_bank_mutate", { t: auth.p_tenant, a: auth.p_actor, r: auth.p_role, req: requestId, payload });
}
export async function accountingDonations(actor: Actor, entity: unknown, at?: unknown, id?: unknown) {
  if (!isAccountingId(entity)) throw new AccountingError(400, "Pilih badan hukum terlebih dahulu.");
  const empty = at == null && id == null;
  const validTime = typeof at === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/.test(at)
    && Number.isFinite(Date.parse(at));
  if (!empty && (!validTime || !isAccountingId(id))) throw new AccountingError(400, "Posisi daftar penerimaan tidak valid.");
  const auth = args(actor);
  return rpc("accounting_donation_page", { t: auth.p_tenant, a: auth.p_actor, r: auth.p_role, e: entity,
    at_time: empty ? null : at, receipt_id: empty ? null : id });
}

export async function accountingDonationReconciliation(actor: Actor, query: Record<string, unknown>) {
  const day = (value: unknown): value is string => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
  const offset = query.offset === undefined ? 0 : Number(query.offset);
  if (!isAccountingId(query.entity) || !day(query.from) || !day(query.to)
    || !Number.isSafeInteger(offset) || offset < 0 || offset > 1000000) {
    throw new AccountingError(400, "Badan hukum, tanggal atau halaman tidak valid.");
  }
  const auth = args(actor);
  return rpc("accounting_donation_reconciliation", { t: auth.p_tenant, a: auth.p_actor, r: auth.p_role,
    e: query.entity, starts: query.from, ends: query.to, page_offset: offset });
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
export async function accountingPayableProcurementOrders(actor: Actor, entity: unknown) {
  if (!isAccountingId(entity)) throw new AccountingError(400, "Badan hukum tidak valid.");
  const auth = args(actor);
  return rpc("accounting_payable_procurement_orders", { t: auth.p_tenant, a: auth.p_actor, r: auth.p_role, e: entity });
}
export async function mutateAccountingPayable(actor: Actor, payload: Row, requestId: unknown) {
  if (!isAccountingId(requestId) || !payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new AccountingError(400, "Permintaan utang tidak valid.");
  }
  const auth = args(actor);
  return rpc("accounting_payable_mutate", { t: auth.p_tenant, a: auth.p_actor, r: auth.p_role, req: requestId, payload });
}
export async function mutateAccountingPayableFromPurchase(actor: Actor, payload: Row, requestId: unknown) {
  if (!isAccountingId(requestId) || !payload || typeof payload !== "object" || Array.isArray(payload)
    || payload.action !== "create_invoice" || !isAccountingId(payload.entityId)
    || !isAccountingId(payload.purchaseOrderId) || !isAccountingId(payload.supplierId)) {
    throw new AccountingError(400, "Sumber pesanan pengadaan tidak valid.");
  }
  const auth = args(actor);
  return rpc("accounting_payable_create_from_purchase", { t: auth.p_tenant, a: auth.p_actor, r: auth.p_role,
    req: requestId, payload });
}

export async function accountingFixedAssets(actor: Actor, entity: unknown) {
  if (!isAccountingId(entity)) throw new AccountingError(400, "Pilih badan hukum terlebih dahulu.");
  const auth = args(actor);
  return rpc("accounting_fixed_asset_snapshot", { t: auth.p_tenant, actor: auth.p_actor, r: auth.p_role, e: entity });
}
export async function accountingFixedAssetRollforward(actor: Actor, query: Record<string, unknown>) {
  const date = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);
  const { code, id } = query;
  const first = code == null && id == null;
  if (!isAccountingId(query.entity) || !date(query.from) || !date(query.to)
    || (!first && (typeof code !== "string" || code.length < 1 || code.length > 200 || !isAccountingId(id)))) {
    throw new AccountingError(400, "Pilih badan hukum dan periode laporan aset.");
  }
  const auth = args(actor);
  return rpc("accounting_fixed_asset_rollforward_page", { t: auth.p_tenant, a: auth.p_actor, r: auth.p_role,
    e: query.entity, from_on: query.from, to_on: query.to, cursor_code: first ? null : code, cursor_id: first ? null : id });
}
export async function accountingFixedAssetReconciliation(actor: Actor, entity: unknown, cutoff: unknown) {
  if (!isAccountingId(entity) || typeof cutoff !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(cutoff)) {
    throw new AccountingError(400, "Pilih badan hukum dan tanggal batas laporan aset.");
  }
  const auth = args(actor);
  return rpc("accounting_fixed_asset_reconciliation", { t: auth.p_tenant, a: auth.p_actor, r: auth.p_role, e: entity, cutoff });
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
export async function accountingRestrictedFundReport(actor: Actor, entity: unknown, cutoff: unknown, page: unknown) {
  const offset = page == null ? 0 : typeof page === "string" && /^\d{1,10}$/.test(page) ? Number(page) : NaN;
  if (!isAccountingId(entity) || typeof cutoff !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(cutoff)
    || !Number.isSafeInteger(offset) || offset < 0 || offset > 2147483446) {
    throw new AccountingError(400, "Pilih badan hukum dan tanggal laporan.");
  }
  const auth = args(actor);
  return rpc("accounting_restricted_fund_report_page", { t: auth.p_tenant, a: auth.p_actor, r: auth.p_role, e: entity, cutoff, skip: offset });
}
export async function accountingRestrictedFundActivity(actor: Actor, query: Record<string, unknown>) {
  const offset = Number(query.offset || 0);
  const date = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);
  if (!isAccountingId(query.entity) || !date(query.from) || !date(query.to)
    || (query.fund !== undefined && !isAccountingId(query.fund))
    || !Number.isSafeInteger(offset) || offset < 0 || offset > 1000000) {
    throw new AccountingError(400, "Parameter laporan dana tidak valid.");
  }
  const auth = args(actor);
  return rpc("accounting_restricted_fund_activity", { t: auth.p_tenant, a: auth.p_actor, r: auth.p_role,
    e: query.entity, from_on: query.from, to_on: query.to, fund: query.fund || null, skip: offset });
}
export async function accountingReleaseReport(actor: Actor, query: Record<string, unknown>) {
  const date = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);
  if (!isAccountingId(query.entity) || !date(query.from) || !date(query.to)) {
    throw new AccountingError(400, "Pilih badan hukum dan periode laporan.");
  }
  const auth = args(actor);
  if (query.offset !== undefined) {
    const offset = Number(query.offset);
    if (!Number.isSafeInteger(offset) || offset < 0 || offset > 1000000 || offset % 200 !== 0) {
      throw new AccountingError(400, "Posisi pengungkapan tidak valid.");
    }
    return rpc("accounting_release_report_page", { t: auth.p_tenant, a: auth.p_actor, r: auth.p_role,
      e: query.entity, from_on: query.from, to_on: query.to, skip: offset });
  }
  return rpc("accounting_release_report", { t: auth.p_tenant, a: auth.p_actor, r: auth.p_role,
    e: query.entity, from_on: query.from, to_on: query.to });
}
export async function mutateAccountingRelease(actor: Actor, payload: Row, requestId: unknown) {
  if (!isAccountingId(requestId) || !payload || typeof payload !== "object" || Array.isArray(payload)
    || !isAccountingId(payload.entityId)) throw new AccountingError(400, "Permintaan pengungkapan dana tidak valid.");
  const auth = args(actor);
  return rpc("accounting_release_mutate", { t: auth.p_tenant, a: auth.p_actor, r: auth.p_role, req: requestId, p: payload });
}
export async function accountingConsolidation(actor: Actor, entity: unknown, run: unknown) {
  if (!isAccountingId(entity)) throw new AccountingError(400, "Pilih badan hukum induk.");
  const auth = args(actor);
  return rpc("accounting_consolidation_read", { t: auth.p_tenant, a: auth.p_actor, r: auth.p_role, e: entity, run: optionalId(run) });
}
export async function mutateAccountingConsolidation(actor: Actor, payload: Row, requestId: unknown) {
  if (!isAccountingId(requestId) || !payload || typeof payload !== "object" || Array.isArray(payload) || !isAccountingId(payload.entity_id)) {
    throw new AccountingError(400, "Permintaan konsolidasi tidak valid.");
  }
  const auth = args(actor);
  return rpc("accounting_consolidation_mutate", { t: auth.p_tenant, a: auth.p_actor, r: auth.p_role, req: requestId, p: payload });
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

export async function accountingCooperative(actor: Actor, entity: unknown, date?: unknown, id?: unknown) {
  if (!isAccountingId(entity)) throw new AccountingError(400, "Pilih badan hukum terlebih dahulu.");
  const empty = date == null && id == null;
  const validDate = typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date)
    && Number.isFinite(Date.parse(date)) && new Date(date + "T00:00:00Z").toISOString().slice(0, 10) === date;
  if (!empty && (!validDate || !isAccountingId(id))) throw new AccountingError(400, "Posisi daftar transaksi tidak valid.");
  const auth = args(actor);
  return rpc("accounting_cooperative_page", { t: auth.p_tenant, a: auth.p_actor, r: auth.p_role, e: entity,
    cursor_date: empty ? null : date, cursor_id: empty ? null : id });
}
export async function mutateAccountingCooperative(actor: Actor, payload: Row, requestId: unknown) {
  if (!isAccountingId(requestId) || !payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new AccountingError(400, "Permintaan jurnal koperasi tidak valid.");
  }
  const auth = args(actor);
  return rpc("accounting_cooperative_mutate", { t: auth.p_tenant, a: auth.p_actor, r: auth.p_role, req: requestId, p: payload });
}

export async function accountingInventory(actor: Actor, entity: unknown, at?: unknown, id?: unknown) {
  if (!isAccountingId(entity)) throw new AccountingError(400, "Pilih badan hukum terlebih dahulu.");
  const empty = at == null && id == null;
  const validTime = typeof at === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/.test(at)
    && Number.isFinite(Date.parse(at));
  if (!empty && (!validTime || !isAccountingId(id))) throw new AccountingError(400, "Posisi daftar mutasi tidak valid.");
  const auth = args(actor);
  return rpc("accounting_inventory_page", { t: auth.p_tenant, a: auth.p_actor, r: auth.p_role, e: entity,
    cursor_at: empty ? null : at, cursor_id: empty ? null : id });
}

export async function mutateAccountingInventory(actor: Actor, payload: Row, requestId: unknown) {
  if (!isAccountingId(requestId) || !payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new AccountingError(400, "Permintaan persediaan tidak valid.");
  }
  const auth = args(actor);
  return rpc("accounting_inventory_mutate", { t: auth.p_tenant, a: auth.p_actor, r: auth.p_role, req: requestId, p: payload });
}
