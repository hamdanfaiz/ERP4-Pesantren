export type AccountingReportReadiness = "unknown" | "unmapped-accounts" | "no-posted-journals" | "available";

const isRecord = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === "object" && !Array.isArray(value);
const isText = (value: unknown) => typeof value === "string" && value.length > 0;
const isAmount = (value: unknown) => typeof value === "string" && /^-?\d+$/.test(value);
const isDate = (value: unknown) => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = Date.parse(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed) && new Date(parsed).toISOString().slice(0, 10) === value;
};

function hasReportContract(value: unknown): value is Record<string, unknown> & { rows: Record<string, unknown>[]; unmapped: number } {
  if (!isRecord(value) || !Array.isArray(value.rows) || !value.rows.every(isRecord)
    || !Array.isArray(value.cashFlows) || !value.cashFlows.every(isRecord)) return false;
  const profile = value.profile;
  const sections = profile === "pesantren_2024"
    ? ["asset", "liability", "net_without", "net_with", "income_without", "income_with", "expense_without", "expense_with"]
    : profile === "sak_emkm" ? ["asset", "liability", "equity", "income", "expense"]
      : profile === "sak_ep" ? ["asset", "liability", "equity", "income", "expense", "oci"] : [];
  if (!sections.length || !isText(value.templateId) || !isText(value.periodId)
    || !Number.isSafeInteger(value.templateVersion) || (value.templateVersion as number) < 1
    || !isDate(value.startsOn) || !isDate(value.endsOn) || value.endsOn < value.startsOn
    || !(value.unitId === null || isText(value.unitId)) || !(value.fundId === null || isText(value.fundId))) return false;
  if (!["assets", "liabilities", "netAssetsIncludingResult", "periodIncome", "periodExpense", "openingCash", "closingCash", "classifiedCashFlow"]
    .every(key => isAmount(value[key]))) return false;
  if (typeof value.balanced !== "boolean" || typeof value.cashReconciled !== "boolean"
    || !Number.isSafeInteger(value.unmapped) || (value.unmapped as number) < 0
    || !Number.isSafeInteger(value.untaggedCash) || (value.untaggedCash as number) < 0
    || !Number.isSafeInteger(value.invalidInternal) || (value.invalidInternal as number) < 0) return false;
  if (!value.rows.every(row => isText(row.accountId) && (row.fundId === null || isText(row.fundId))
    && isText(row.code) && isText(row.name) && isText(row.label) && typeof row.section === "string" && sections.includes(row.section)
    && isAmount(row.opening) && isAmount(row.movement) && isAmount(row.closing))) return false;
  if (!value.cashFlows.every(flow => isRecord(flow) && isText(flow.journalId) && Number.isSafeInteger(flow.lineNo)
    && (flow.lineNo as number) > 0 && ["operating", "investing", "financing", "internal"].includes(String(flow.category))
    && typeof flow.receipt === "string" && /^\d+$/.test(flow.receipt)
    && typeof flow.payment === "string" && /^\d+$/.test(flow.payment))) return false;
  if (value.monthlyActivity !== undefined && (!Array.isArray(value.monthlyActivity) || !value.monthlyActivity.every(item =>
    isRecord(item) && isDate(item.month) && isAmount(item.income) && isAmount(item.expense)
      && Number.isSafeInteger(item.lines) && (item.lines as number) >= 0))) return false;
  const rows = value.rows;
  let assets = 0n, liabilities = 0n, net = 0n, income = 0n, expense = 0n;
  for (const row of rows) {
    const opening = BigInt(row.opening as string), movement = BigInt(row.movement as string), closing = BigInt(row.closing as string);
    if (opening + movement !== closing) return false;
    const section = row.section as string;
    if (section === "asset") assets += closing;
    if (section === "liability") liabilities += closing;
    if (["net_without", "net_with", "equity", "income_without", "income_with", "income", "oci"].includes(section)) net += closing;
    if (["expense_without", "expense_with", "expense"].includes(section)) net -= closing;
    if (["income_without", "income_with", "income"].includes(section)) income += movement;
    if (["expense_without", "expense_with", "expense"].includes(section)) expense += movement;
  }
  let classifiedCashFlow = 0n;
  for (const flow of value.cashFlows) {
    if (flow.category !== "internal") classifiedCashFlow += BigInt(flow.receipt as string) - BigInt(flow.payment as string);
  }
  const reportAssets = BigInt(value.assets as string), reportLiabilities = BigInt(value.liabilities as string);
  const reportNet = BigInt(value.netAssetsIncludingResult as string);
  const reportIncome = BigInt(value.periodIncome as string), reportExpense = BigInt(value.periodExpense as string);
  const openingCash = BigInt(value.openingCash as string), closingCash = BigInt(value.closingCash as string);
  const reportCashFlow = BigInt(value.classifiedCashFlow as string);
  return assets === reportAssets && liabilities === reportLiabilities && net === reportNet
    && income === reportIncome && expense === reportExpense && classifiedCashFlow === reportCashFlow
    && value.balanced === (reportAssets === reportLiabilities + reportNet)
    && value.cashReconciled === (closingCash - openingCash === reportCashFlow);
}

export function accountingReportReadiness(report: unknown): AccountingReportReadiness {
  if (!hasReportContract(report)) return "unknown";
  if (report.unmapped > 0) return "unmapped-accounts";
  return report.rows.length ? "available" : "no-posted-journals";
}

export function accountingReportPreviewUsable(
  report: unknown,
  state: { archived: boolean; scopeMatches: boolean; stale: boolean; refreshing: boolean },
) {
  if (!report) return false;
  if (accountingReportReadiness(report) === "unknown") return false;
  if (state.archived) return true;
  return state.scopeMatches && !state.stale && !state.refreshing;
}
