import { isRolePermissionAllowed, type UserRole } from "../rbac";

export type GeneralAffairsReadAccess = {
  facilities: boolean;
  inventory: boolean;
  assetValues: boolean;
  assetCustodian: boolean;
  inventoryCosts: boolean;
  inventoryMovements: boolean;
};

export function getGeneralAffairsReadAccess(
  role: UserRole,
  modulePermissions?: Record<string, boolean> | null,
): GeneralAffairsReadAccess {
  const can = (permissionId: string) => isRolePermissionAllowed(role, permissionId, modulePermissions);
  return {
    facilities: can("ga.tab.facilities"),
    inventory: can("ga.tab.inventory"),
    assetValues: can("ga.field.asset-values"),
    assetCustodian: can("ga.field.asset-custodian"),
    inventoryCosts: can("ga.field.inventory-costs"),
    inventoryMovements: can("ga.field.inventory-movements"),
  };
}

type GeneralAffairsSnapshotInput = {
  facilities?: Array<Record<string, any>>;
  inventory?: Array<Record<string, any>>;
  movements?: Array<Record<string, any>>;
  movementCount?: number;
  assetCategories?: Array<Record<string, any>>;
  inventoryCategories?: Array<Record<string, any>>;
  inventoryUnits?: Array<Record<string, any>>;
};

/** Fleet exposes only transport categories and their assets. */
export function projectFleetSnapshot(snapshot: GeneralAffairsSnapshotInput, role: UserRole,
  permissions?: Record<string, boolean> | null) {
  if (!isRolePermissionAllowed(role, "ga.tab.fleet", permissions)) return { facilities: [], assetCategories: [] };
  const categories = (snapshot.assetCategories || []).filter(item =>
    item.status === "active" && ["KENDARAAN", "LOGISTIK"].includes(String(item.code)));
  const ids = new Set(categories.map(item => item.id));
  const custodian = isRolePermissionAllowed(role, "ga.field.fleet-custodian", permissions);
  return {
    assetCategories: categories.map(({ id, code, name, status }) => ({ id, code, name, status })),
    facilities: (snapshot.facilities || []).filter(item => ids.has(item.category_reference_id)).map(item => ({
      id: item.id, asset_code: item.asset_code, name: item.name, category: item.category,
      category_reference_id: item.category_reference_id, location: item.location,
      custodian: custodian ? item.custodian : null, condition: item.condition, status: item.status,
    })),
  };
}

/** Project each dataset through an allowlist before returning privileged reads. */
export function projectGeneralAffairsSnapshot(snapshot: GeneralAffairsSnapshotInput, access: GeneralAffairsReadAccess) {
  const projectReference = (item: Record<string, any>) => ({
    id: item.id,
    code: item.code,
    name: item.name,
    description: item.description,
    status: item.status,
  });
  return {
    facilities: access.facilities ? (snapshot.facilities || []).map((item) => ({
      id: item.id,
      asset_code: item.asset_code,
      name: item.name,
      category: item.category,
      category_reference_id: item.category_reference_id,
      location: item.location,
      custodian: access.assetCustodian ? item.custodian : null,
      condition: item.condition,
      acquisition_value: access.assetValues ? item.acquisition_value : null,
      acquired_on: access.assetValues ? item.acquired_on : null,
      estimatedValue: access.assetValues ? item.estimatedValue : null,
      status: item.status,
      last_opname_on: access.assetValues ? item.last_opname_on : null,
    })) : [],
    inventory: access.inventory ? (snapshot.inventory || []).map((item) => ({
      id: item.id,
      item_code: item.item_code,
      name: item.name,
      category: item.category,
      category_reference_id: item.category_reference_id,
      quantity: item.quantity,
      minimum_quantity: item.minimum_quantity,
      unit: item.unit,
      unit_reference_id: item.unit_reference_id,
      unit_cost: access.inventoryCosts ? item.unit_cost : null,
      location: item.location,
      status: item.status,
      stockStatus: item.stockStatus,
    })) : [],
    movements: access.inventory && access.inventoryMovements ? (snapshot.movements || []).map((item) => ({
      id: item.id,
      item_id: item.item_id,
      itemName: item.itemName,
      quantity_delta: item.quantity_delta,
      balance_after: item.balance_after,
      reason: item.reason,
      created_at: item.created_at,
    })) : [],
    movementCount: access.inventory && access.inventoryMovements ? snapshot.movementCount ?? null : null,
    assetCategories: access.facilities ? (snapshot.assetCategories || []).map(projectReference) : [],
    inventoryCategories: access.inventory ? (snapshot.inventoryCategories || []).map(projectReference) : [],
    inventoryUnits: access.inventory ? (snapshot.inventoryUnits || []).map(projectReference) : [],
  };
}
