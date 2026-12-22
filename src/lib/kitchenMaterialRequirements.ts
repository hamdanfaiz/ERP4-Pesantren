import { tenantDate } from "./tenantTimeZone";

type KitchenInventory = { id: string; item_code: string; name: string; unit: string; quantity: number };
type KitchenRecipe = { id: string; name: string; yield_portions: number };
type KitchenIngredient = { recipe_id: string; item_id: string; quantity: number };
type KitchenPlan = { id: string; recipe_id: string; planned_on: string; meal: string; portions: number; status: string };

export type KitchenRequirement = {
  id: string;
  code: string;
  name: string;
  unit: string;
  required: number;
  available: number | null;
  shortage: number | null;
  plans: { id: string; date: string; meal: string; recipe: string; quantity: number }[];
};

export function isKitchenDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T00:00:00Z");
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function addKitchenDays(value: string, days: number) {
  if (!isKitchenDate(value) || !Number.isInteger(days)) return "";
  const date = new Date(value + "T00:00:00Z");
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function kitchenToday(now = new Date(), timeZone?: string) {
  return tenantDate(now, timeZone || "Asia/Jakarta");
}

export function kitchenMaterialRequirements(data: {
  inventory: KitchenInventory[]; recipes: KitchenRecipe[]; ingredients: KitchenIngredient[]; plans: KitchenPlan[];
}, from: string, to: string) {
  const validRange = isKitchenDate(from) && isKitchenDate(to) && from <= to;
  if (!validRange) return { validRange, planCount: 0, rows: [] as KitchenRequirement[], issues: [] as string[] };
  const inventory = new Map(data.inventory.map(item => [item.id, item]));
  const recipes = new Map(data.recipes.map(recipe => [recipe.id, recipe]));
  const ingredients = new Map<string, KitchenIngredient[]>();
  for (const line of data.ingredients) {
    const list = ingredients.get(line.recipe_id) || [];
    list.push(line);
    ingredients.set(line.recipe_id, list);
  }
  const plans = data.plans.filter(plan => plan.status === "planned" && plan.planned_on >= from && plan.planned_on <= to);
  const rows = new Map<string, KitchenRequirement>();
  const issues: string[] = [];
  for (const plan of plans) {
    const recipe = recipes.get(plan.recipe_id);
    const lines = ingredients.get(plan.recipe_id);
    if (!recipe || !Number.isSafeInteger(recipe.yield_portions) || recipe.yield_portions <= 0
      || !Number.isSafeInteger(plan.portions) || plan.portions <= 0 || !lines?.length) {
      issues.push(`Rencana ${plan.planned_on} (${plan.id}) belum memiliki rincian bahan yang lengkap.`);
      continue;
    }
    // Production consumes whole recipe batches.
    const batches = Math.ceil(plan.portions / recipe.yield_portions);
    for (const line of lines) {
      const quantity = line.quantity * batches;
      if (!Number.isSafeInteger(quantity) || quantity <= 0) {
        issues.push(`Jumlah bahan pada rencana ${plan.planned_on} tidak valid.`);
        continue;
      }
      const item = inventory.get(line.item_id);
      const available = item && Number.isSafeInteger(item.quantity) && item.quantity >= 0 ? item.quantity : null;
      if (available === null) issues.push(`Stok bahan ${item?.name || line.item_id} belum dapat dipastikan.`);
      const row = rows.get(line.item_id) || {
        id: line.item_id, code: item?.item_code || "", name: item?.name || "Bahan tidak aktif",
        unit: item?.unit || "", required: 0, available, shortage: null, plans: [],
      };
      if (!Number.isSafeInteger(row.required + quantity)) {
        issues.push(`Total kebutuhan ${row.name} melebihi batas perhitungan.`);
        row.available = null;
        continue;
      }
      row.required += quantity;
      row.plans.push({ id: plan.id, date: plan.planned_on, meal: plan.meal, recipe: recipe.name, quantity });
      rows.set(line.item_id, row);
    }
  }
  const result = [...rows.values()].map(row => ({
    ...row, shortage: row.available === null ? null : Math.max(0, row.required - row.available),
  })).sort((a, b) => a.name.localeCompare(b.name, "id"));
  return { validRange, planCount: plans.length, rows: result, issues: [...new Set(issues)] };
}

