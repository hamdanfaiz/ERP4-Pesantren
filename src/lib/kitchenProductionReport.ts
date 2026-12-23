import type { ExportTable } from "../utils/accountingReportExport";
import type { ReportLetterhead } from "../utils/reportLetterhead";
import { isKitchenDate } from "./kitchenMaterialRequirements";
import { kitchenMeals } from "./kitchenMenuReport";
import { formatTenantDateTime, normalizeTenantTimeZone } from "./tenantTimeZone";

type Data = {
  inventory: { id: string; name: string; unit: string; item_code: string }[];
  recipes: { id: string; name: string; yield_portions: number }[];
  ingredients: { recipe_id: string; item_id: string; quantity: number }[];
  plans: { id: string; recipe_id: string; planned_on: string; meal: string; portions: number; status: string }[];
  productions: { planId: string; actualPortions: number; items: { itemId: string; quantity: number }[]; reason: string }[];
};

export function kitchenProductionReport(data: Data, from: string, to: string) {
  const validRange = isKitchenDate(from) && isKitchenDate(to) && from <= to;
  const issues: string[] = [];
  const rows: { id: string; date: string; meal: string; recipe: string; planned: number; actual: number | null;
    reason: string; items: { id: string; code: string; name: string; unit: string; planned: number; actual: number | null; variance: number | null }[] }[] = [];
  if (!validRange) return { validRange, issues, rows };
  const recipes = new Map(data.recipes.map(r => [r.id, r]));
  const inventory = new Map(data.inventory.map(i => [i.id, i]));
  const ingredientsByRecipe = new Map<string, Data["ingredients"]>();
  for (const ingredient of data.ingredients) {
    const group = ingredientsByRecipe.get(ingredient.recipe_id) || [];
    group.push(ingredient); ingredientsByRecipe.set(ingredient.recipe_id, group);
  }
  const productions = new Map<string, Data["productions"][number]>();
  const duplicates = new Set<string>();
  for (const production of data.productions) {
    if (productions.has(production.planId)) duplicates.add(production.planId);
    productions.set(production.planId, production);
  }
  for (const plan of data.plans) {
    if (plan.status !== "produced" || !isKitchenDate(plan.planned_on) || plan.planned_on < from || plan.planned_on > to) continue;
    const recipe = recipes.get(plan.recipe_id), production = productions.get(plan.id);
    const ingredients = ingredientsByRecipe.get(plan.recipe_id) || [];
    const actual = new Map((Array.isArray(production?.items) ? production.items : []).map(i => [i.itemId, i.quantity]));
    const positive = (n: number) => Number.isSafeInteger(n) && n > 0;
    if (!recipe || !positive(recipe.yield_portions) || !positive(plan.portions) || !kitchenMeals[plan.meal]
      || !ingredients.length || new Set(ingredients.map(i => i.item_id)).size !== ingredients.length
      || ingredients.some(i => !positive(i.quantity) || !Number.isSafeInteger(i.quantity * Math.ceil(plan.portions / recipe.yield_portions)) || !inventory.has(i.item_id)) || duplicates.has(plan.id)
      || (production && (!positive(production.actualPortions) || !Array.isArray(production.items)
        || actual.size !== production.items.length || actual.size !== ingredients.length
        || ingredients.some(i => !actual.has(i.item_id) || !Number.isSafeInteger(actual.get(i.item_id)) || actual.get(i.item_id)! < 0)))) {
      issues.push(`Data produksi ${plan.id} belum lengkap.`); continue;
    }
    const batches = Math.ceil(plan.portions / recipe.yield_portions);
    const items = ingredients.map(i => {
      const item = inventory.get(i.item_id)!;
      const planned = i.quantity * batches, used = production ? actual.get(i.item_id)! : null;
      return { id: item.id, code: item.item_code, name: item.name, unit: item.unit, planned, actual: used,
        variance: used === null ? null : used - planned };
    }).sort((a, b) => a.name.localeCompare(b.name, "id") || a.id.localeCompare(b.id));
    rows.push({ id: plan.id, date: plan.planned_on, meal: plan.meal, recipe: recipe.name, planned: plan.portions,
      actual: production?.actualPortions ?? null, reason: production?.reason || "", items });
  }
  rows.sort((a, b) => a.date.localeCompare(b.date) || a.meal.localeCompare(b.meal) || a.id.localeCompare(b.id));
  return { validRange, issues, rows };
}

export function kitchenProductionExport(report: ReturnType<typeof kitchenProductionReport>, options: {
  from: string; to: string; refreshedAt: string | null; timeZone?: string; letterhead?: ReportLetterhead;
}): ExportTable | null {
  if (!report.validRange || report.issues.length || !report.rows.length || !options.refreshedAt) return null;
  return {
    title: "Laporan pemakaian bahan Kitchen", subtitle: options.from + " s.d. " + options.to,
    orientation: "landscape", letterhead: options.letterhead,
    identity: [{ label: "Data diperbarui", value: formatTenantDateTime(options.refreshedAt, normalizeTenantTimeZone(options.timeZone)) }],
    headers: ["Tanggal", "Waktu makan", "Menu", "Porsi rencana", "Porsi aktual", "Bahan", "Satuan", "Rencana", "Aktual", "Selisih", "Alasan"],
    rows: report.rows.flatMap(r => r.items.map(i => [
      { text: r.date }, { text: kitchenMeals[r.meal] }, { text: r.recipe }, { text: String(r.planned), numeric: true },
      { text: r.actual === null ? "Belum tercatat" : String(r.actual), numeric: r.actual !== null },
      { text: i.name }, { text: i.unit }, { text: String(i.planned), numeric: true },
      { text: i.actual === null ? "Belum tercatat" : String(i.actual), numeric: i.actual !== null },
      { text: i.variance === null ? "—" : String(i.variance), numeric: i.variance !== null }, { text: r.reason },
    ])),
    notes: "Selisih adalah pemakaian aktual dikurangi kebutuhan resep untuk porsi rencana. Produksi lama tanpa catatan aktual ditandai belum tercatat.",
  };
}
