import { isRolePermissionAllowed, type UserRole } from "../rbac";

export type CooperativeReadAccess = {
  pos: boolean;
  inventory: boolean;
  suppliers: boolean;
  analytics: boolean;
  wallets: boolean;
  parentMonitoring: boolean;
  staff: boolean;
  transactions: boolean;
  productCosts: boolean;
  productPrices: boolean;
  walletIdentifiers: boolean;
  walletBalances: boolean;
  supplierContact: boolean;
  supplierPic: boolean;
  parentIdentities: boolean;
  parentSpending: boolean;
  transactionIdentities: boolean;
  transactionItems: boolean;
  transactionCosts: boolean;
  walletLedger: boolean;
  staffDirectory: boolean;
};

export function getCooperativeReadAccess(
  role: UserRole,
  modulePermissions?: Record<string, boolean> | null,
): CooperativeReadAccess {
  const can = (id: string) => isRolePermissionAllowed(role, id, modulePermissions);
  return {
    pos: can("cooperative.tab.pos"),
    inventory: can("cooperative.tab.inventory"),
    suppliers: can("cooperative.tab.suppliers"),
    analytics: can("cooperative.tab.analytics"),
    wallets: can("cooperative.tab.wallets"),
    parentMonitoring: can("cooperative.tab.parent-monitoring"),
    staff: can("cooperative.tab.staff"),
    transactions: can("cooperative.tab.transactions"),
    productCosts: can("cooperative.field.product-costs"),
    productPrices: can("cooperative.field.product-prices"),
    walletIdentifiers: can("cooperative.field.wallet-identifiers"),
    walletBalances: can("cooperative.field.wallet-balances"),
    supplierContact: can("cooperative.field.supplier-contact"),
    supplierPic: can("cooperative.field.supplier-pic"),
    parentIdentities: can("cooperative.field.parent-identities"),
    parentSpending: can("cooperative.field.parent-spending"),
    transactionIdentities: can("cooperative.field.transaction-identities"),
    transactionItems: can("cooperative.field.transaction-items"),
    transactionCosts: can("cooperative.field.transaction-costs"),
    walletLedger: can("cooperative.field.wallet-ledger"),
    staffDirectory: can("cooperative.field.staff-directory"),
  };
}

type CooperativeSnapshotInput = {
  timeZone?: string;
  businessDate?: string;
  products?: Array<Record<string, any>>;
  suppliers?: Array<Record<string, any>>;
  productCategories?: Array<Record<string, any>>;
  supplierCategories?: Array<Record<string, any>>;
  wallets?: Array<Record<string, any>>;
  sales?: Array<Record<string, any>>;
  walletLedger?: Array<Record<string, any>>;
  parentMonitoring?: Array<Record<string, any>>;
};

/**
 * The snapshot is loaded with the server credential. Build a new response from
 * an explicit field allowlist so future database/service columns cannot leak
 * through this API when a UI does not render them.
 */
export function projectCooperativeSnapshot(snapshot: CooperativeSnapshotInput, access: CooperativeReadAccess) {
  const sourceSales = snapshot.sales || [];
  return {
    timeZone: snapshot.timeZone || "Asia/Jakarta",
    businessDate: snapshot.businessDate || "",
    analytics: access.analytics ? {
      transactionCount: sourceSales.length,
      transactionValue: access.productPrices
        ? sourceSales.reduce((sum, sale) => sum + Number(sale.total || 0), 0)
        : null,
      salesToday: sourceSales.filter((sale) => sale.businessDate === snapshot.businessDate).length,
    } : null,
    products: access.pos || access.inventory ? (snapshot.products || []).map((item) => ({
      id: item.id,
      sku: item.sku,
      name: item.name,
      category: item.category,
      stock: item.stock,
      costPrice: access.productCosts && access.inventory ? item.costPrice : null,
      price: access.productPrices ? item.price : null,
      reorderPoint: access.inventory ? item.reorderPoint : null,
      expiryDate: access.inventory ? item.expiryDate : null,
      status: item.status,
    })) : [],
    suppliers: access.suppliers ? (snapshot.suppliers || []).map((item) => ({
      id: item.id,
      name: item.name,
      category: item.category,
      contact: access.supplierContact ? item.contact : "",
      pic: access.supplierPic ? item.pic : "",
      status: item.status,
    })) : [],
    productCategories: access.inventory ? (snapshot.productCategories || []).map((item) => ({
      id: item.id,
      code: item.code,
      name: item.name,
      description: item.description,
    })) : [],
    supplierCategories: access.suppliers ? (snapshot.supplierCategories || []).map((item) => ({
      id: item.id,
      code: item.code,
      name: item.name,
      description: item.description,
    })) : [],
    wallets: (access.pos || access.wallets) && access.walletIdentifiers
      ? (snapshot.wallets || []).map((item) => ({
        id: item.id,
        studentId: item.studentId,
        student: item.student,
        nis: item.nis,
        grade: item.grade,
        balance: access.walletBalances ? item.balance : null,
        limit: access.walletBalances ? item.limit : null,
        status: access.walletBalances ? item.status : "Restricted",
      }))
      : [],
    sales: access.transactions ? sourceSales.map((sale) => ({
      id: sale.id,
      walletId: access.transactionIdentities ? sale.walletId : "",
      studentId: access.transactionIdentities ? sale.studentId : "",
      studentName: access.transactionIdentities ? sale.studentName : "Identitas dibatasi",
      grade: access.transactionIdentities ? sale.grade : "",
      date: sale.date,
      businessDate: sale.businessDate,
      total: access.productPrices ? sale.total : null,
      status: sale.status,
      items: access.transactionItems ? (sale.items || []).map((item: Record<string, any>) => ({
        id: item.id,
        name: item.name,
        quantity: item.quantity,
        price: access.productPrices ? item.price : null,
        costPrice: access.transactionCosts ? item.costPrice : null,
        lineTotal: access.productPrices ? item.lineTotal : null,
      })) : [],
    })) : [],
    walletLedger: access.transactions && access.walletLedger ? (snapshot.walletLedger || []).map((entry) => ({
      id: entry.id,
      walletId: access.walletIdentifiers ? entry.walletId : "",
      studentId: access.walletIdentifiers ? entry.studentId : "",
      type: entry.type,
      amount: access.walletBalances ? entry.amount : null,
      balanceAfter: access.walletBalances ? entry.balanceAfter : null,
      reference: entry.reference,
      createdAt: entry.createdAt,
    })) : [],
    parentMonitoring: access.parentMonitoring ? (snapshot.parentMonitoring || []).map((item) => ({
      guardianId: access.parentIdentities ? item.guardianId : "",
      guardianName: access.parentIdentities ? item.guardianName : "Identitas dibatasi",
      guardianStatus: access.parentIdentities ? item.guardianStatus : "",
      relationship: access.parentIdentities ? item.relationship : "",
      hasLinkedAccount: access.parentIdentities ? item.hasLinkedAccount : false,
      studentId: access.parentIdentities ? item.studentId : "",
      studentName: access.parentIdentities ? item.studentName : "Identitas dibatasi",
      nis: access.parentIdentities ? item.nis : "",
      grade: access.parentIdentities ? item.grade : "",
      studentStatus: access.parentIdentities ? item.studentStatus : "",
      walletId: access.walletIdentifiers && access.walletBalances ? item.walletId : null,
      balance: access.walletBalances ? item.balance : null,
      dailyLimit: access.walletBalances ? item.dailyLimit : null,
      walletStatus: access.walletBalances ? item.walletStatus : "Restricted",
      recentSaleCount: access.parentSpending ? item.recentSaleCount : null,
      recentSaleTotal: access.parentSpending ? item.recentSaleTotal : null,
      lastSaleAt: access.parentSpending ? item.lastSaleAt : null,
    })) : [],
  };
}
