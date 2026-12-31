import { isRolePermissionAllowed, type UserRole } from "../rbac";
import { normalizeTenantTimeZone, tenantDate } from "../lib/tenantTimeZone";

export type MarketplaceReadAccess = {
  storefront: boolean;
  orders: boolean;
  inventory: boolean;
  analytics: boolean;
  productCatalog: boolean;
  productPrices: boolean;
  stockBalances: boolean;
  orderIdentities: boolean;
  orderValues: boolean;
  orderItems: boolean;
  orderStatus: boolean;
  inventoryMovements: boolean;
  analyticsMetrics: boolean;
};

type MarketplaceDailyOrderDateComparison = {
  businessDate: string;
  currentStart: string;
  currentEnd: string;
  previousStart: string;
  previousEnd: string;
  current: { orderCount: number; orderValue: number | null };
  previous: { orderCount: number; orderValue: number | null };
  currentDaily: Array<{ date: string; orderCount: number; orderValue: number | null }>;
};

function shiftMarketplaceDate(value: string, days: number): string {
  if (!Number.isInteger(days)) return "";
  const instant = new Date(`${value}T00:00:00.000Z`);
  if (!Number.isFinite(instant.getTime()) || instant.toISOString().slice(0, 10) !== value) return "";
  instant.setUTCDate(instant.getUTCDate() + days);
  const shifted = instant.toISOString().slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(shifted) ? shifted : "";
}

export function getMarketplaceReadAccess(role: UserRole, modulePermissions?: Record<string, boolean> | null): MarketplaceReadAccess {
  const can = (id: string) => isRolePermissionAllowed(role, id, modulePermissions);
  return {
    storefront: can("marketplace.tab.storefront"),
    orders: can("marketplace.tab.orders"),
    inventory: can("marketplace.tab.inventory"),
    analytics: can("marketplace.tab.analytics"),
    productCatalog: can("marketplace.field.product-catalog"),
    productPrices: can("marketplace.field.product-prices"),
    stockBalances: can("marketplace.field.stock-balances"),
    orderIdentities: can("marketplace.field.order-identities"),
    orderValues: can("marketplace.field.order-values"),
    orderItems: can("marketplace.field.order-items"),
    orderStatus: can("marketplace.field.order-status"),
    inventoryMovements: can("marketplace.field.inventory-movements"),
    analyticsMetrics: can("marketplace.field.analytics-metrics"),
  };
}

export function projectMarketplaceSnapshot(
  snapshot: Record<string, any>, access: MarketplaceReadAccess, view: string,
  businessDateInput?: string, tenantTimeZoneInput?: string,
) {
  const tenantTimeZone = normalizeTenantTimeZone(tenantTimeZoneInput);
  const canReadProducts = (view === "storefront" && access.storefront) || (view === "inventory" && access.inventory);
  const products = canReadProducts && access.productCatalog ? (snapshot.products || []).map((item: Record<string, any>) => ({
    id: item.id,
    sku: item.sku,
    name: item.name,
    category: item.category,
    seller: item.seller,
    image: item.image,
    status: item.status,
    price: access.productPrices ? item.price : null,
    stock: access.stockBalances ? item.stock : null,
  })) : [];
  const orders = view === "orders" && access.orders ? (snapshot.orders || []).map((item: Record<string, any>) => ({
    id: item.id,
    customer: access.orderIdentities ? item.customer : "",
    type: access.orderIdentities ? item.type : "",
    status: access.orderStatus ? item.status : "",
    total: access.orderValues ? item.total : null,
    items: access.orderItems ? item.items : null,
    date: item.date,
    source_system: item.source_system,
    legacy_date_known: item.legacy_date_known,
    lines: access.orderItems ? (item.lines || []).map((line: Record<string, any>) => ({
      id: line.id,
      product_sku_snapshot: line.product_sku_snapshot,
      product_name_snapshot: line.product_name_snapshot,
      product_category_code_snapshot: line.product_category_code_snapshot,
      product_category_name_snapshot: line.product_category_name_snapshot,
      quantity: line.quantity,
      unit_price: access.orderValues ? line.unit_price : null,
      line_total: access.orderValues ? line.line_total : null,
    })) : [],
  })) : [];
  const publicOrderRequests = view === "orders" && access.orders && access.orderIdentities
    ? (snapshot.publicOrderRequests || []).map((item: Record<string, any>) => ({
      id: item.id,
      customer: item.customer,
      phone: item.phone,
      consentAt: item.consentAt,
      consentVersion: item.consentVersion,
      status: item.status,
      date: item.date,
      acceptedOrderId: item.accepted_order_id || null,
      total: access.orderValues ? item.total : null,
      items: access.orderItems ? item.items : null,
      lines: access.orderItems ? (item.lines || []).map((line: Record<string, any>) => ({
        id: line.id,
        product_sku_snapshot: line.product_sku_snapshot,
        product_name_snapshot: line.product_name_snapshot,
        quantity: line.quantity,
        unit_price: access.orderValues ? line.unit_price : null,
        line_total: access.orderValues ? line.line_total : null,
      })) : [],
    })) : [];
  const movements = view === "inventory" && access.inventory && access.inventoryMovements
    ? (snapshot.movements || []).map((item: Record<string, any>) => ({
      id: item.id,
      product_id: item.product_id,
      productName: item.productName,
      quantity_delta: item.quantity_delta,
      balance_after: access.stockBalances ? item.balance_after : null,
      reason: item.reason,
      created_at: item.created_at,
    })) : [];
  const categories = canReadProducts && access.productCatalog ? (snapshot.productCategories || []).map((item: Record<string, any>) => ({
    id: item.id, code: item.code, name: item.name, description: item.description,
  })) : [];
  const canReadAnalytics = view === "analytics" && access.analytics && access.analyticsMetrics;
  const deliveredOrders = (snapshot.orders || []).filter((item: Record<string, any>) => item.status === "delivered");
  const deliveredOrderValue = deliveredOrders.reduce((sum: number, item: Record<string, any>) => sum + Number(item.total || 0), 0);
  const salesByCategory = access.orderStatus && access.orderValues && access.orderItems ? (() => {
    const totals = new Map<string, { categoryCode: string | null; categoryName: string; units: number; total: number; orderIds: Set<string> }>();
    for (const order of deliveredOrders) {
      const orderId = String(order.id || "");
      for (const line of Array.isArray(order.lines) ? order.lines : []) {
        const categoryCode = String(line.product_category_code_snapshot || "").trim() || null;
        const categoryName = String(line.product_category_name_snapshot || "").trim();
        if (!categoryName) continue;
        const key = categoryCode ? "code:" + categoryCode : "name:" + categoryName.toLocaleLowerCase("id-ID");
        const current = totals.get(key) || { categoryCode, categoryName, units: 0, total: 0, orderIds: new Set<string>() };
        const units = Number(line.quantity);
        const lineTotal = Number(line.line_total);
        if (!Number.isFinite(units) || units <= 0 || !Number.isFinite(lineTotal) || lineTotal < 0) continue;
        current.units += units;
        current.total += lineTotal;
        if (orderId) current.orderIds.add(orderId);
        totals.set(key, current);
      }
    }
    return Array.from(totals.values())
      .map(({ orderIds, ...item }) => ({ ...item, orderCount: orderIds.size }))
      .sort((left, right) => right.total - left.total || left.categoryName.localeCompare(right.categoryName, "id"));
  })() : null;
  const requestedBusinessDate = String(businessDateInput || "");
  const businessDate = /^\d{4}-\d{2}-\d{2}$/.test(requestedBusinessDate)
    && shiftMarketplaceDate(requestedBusinessDate, 0) === requestedBusinessDate
    ? requestedBusinessDate
    : tenantDate(new Date(), tenantTimeZone);
  const dailyOrderDateComparison: MarketplaceDailyOrderDateComparison | null = canReadAnalytics && access.orderStatus
    ? (() => {
      const currentStart = shiftMarketplaceDate(businessDate, -6);
      const previousStart = shiftMarketplaceDate(businessDate, -13);
      const previousEnd = shiftMarketplaceDate(businessDate, -7);
      const dates = Array.from({ length: 7 }, (_, index) => shiftMarketplaceDate(currentStart, index));
      if (!currentStart || !previousStart || !previousEnd || dates.some(date => !date)) return null;
      const datedCompletedOrders = deliveredOrders.flatMap((order: Record<string, any>) => {
        if (order.legacy_date_known === false) return [];
        const date = tenantDate(String(order.date || ""), tenantTimeZone);
        if (!date || date < previousStart || date > businessDate) return [];
        return [{ date, total: Number(order.total || 0) }];
      });
      const currentOrders = datedCompletedOrders.filter(order => order.date >= currentStart && order.date <= businessDate);
      const previousOrders = datedCompletedOrders.filter(order => order.date >= previousStart && order.date <= previousEnd);
      const total = (orders: typeof datedCompletedOrders) => orders.reduce((sum, order) => sum + order.total, 0);
      return {
        businessDate,
        currentStart,
        currentEnd: businessDate,
        previousStart,
        previousEnd,
        current: { orderCount: currentOrders.length, orderValue: access.orderValues ? total(currentOrders) : null },
        previous: { orderCount: previousOrders.length, orderValue: access.orderValues ? total(previousOrders) : null },
        currentDaily: dates.map(date => {
          const orders = currentOrders.filter(order => order.date === date);
          return { date, orderCount: orders.length, orderValue: access.orderValues ? total(orders) : null };
        }),
      };
    })()
    : null;
  const analytics = canReadAnalytics ? {
    completedOrders: access.orderStatus ? deliveredOrders.length : null,
    completedOrderValue: access.orderStatus && access.orderValues ? deliveredOrderValue : null,
    averageCompletedOrderValue: access.orderStatus && access.orderValues && deliveredOrders.length > 0
      ? deliveredOrderValue / deliveredOrders.length
      : null,
    salesByCategory,
    dailyOrderDateComparison,
    pendingOrders: access.orderStatus ? Number(snapshot.orders?.filter((item: Record<string, any>) => ["pending", "processing", "ready_to_ship"].includes(item.status)).length || 0) : null,
    activeStockValue: access.productPrices && access.stockBalances ? Number(snapshot.products?.reduce((sum: number, item: Record<string, any>) => sum + Number(item.stock || 0) * Number(item.price || 0), 0) || 0) : null,
    publicStore: {
      sessions: Number(snapshot.publicStoreMetrics?.sessions || 0),
      convertedSessions: Number(snapshot.publicStoreMetrics?.convertedSessions || 0),
      conversionRate: Number(snapshot.publicStoreMetrics?.conversionRate || 0),
      startDate: String(snapshot.publicStoreMetrics?.startDate || ""),
      endDate: String(snapshot.publicStoreMetrics?.endDate || ""),
    },
  } : null;
  return { products, productCategories: categories, orders, publicOrderRequests, movements, analytics };
}
