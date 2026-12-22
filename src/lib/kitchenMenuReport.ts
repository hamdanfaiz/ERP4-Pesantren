import type { ExportTable } from "../utils/accountingReportExport";
import type { ReportLetterhead } from "../utils/reportLetterhead";
import { isKitchenDate } from "./kitchenMaterialRequirements";
import { formatTenantDateTime, normalizeTenantTimeZone } from "./tenantTimeZone";

export const kitchenMeals: Record<string, string> = { breakfast: "Sarapan", lunch: "Makan siang", dinner: "Makan malam", snack: "Selingan" };
export const kitchenAllergens: Record<string, string> = { gluten: "Gluten", milk: "Susu", egg: "Telur", fish: "Ikan", shellfish: "Kerang",
  peanut: "Kacang tanah", "tree-nut": "Kacang pohon", soy: "Kedelai", sesame: "Wijen" };
export const kitchenPlanStatuses: Record<string, string> = { planned: "Direncanakan", produced: "Diproduksi", cancelled: "Dibatalkan" };

type Recipe = { id: string; name: string; allergens: string[]; allergen_reviewed: boolean };
type Plan = { id: string; recipe_id: string; planned_on: string; meal: string; portions: number; status: string };

export function kitchenMenuReport(data: { recipes: Recipe[]; plans: Plan[] }, from: string, to: string) {
  const validRange = isKitchenDate(from) && isKitchenDate(to) && from <= to;
  if (!validRange) return { validRange, rows: [] as MenuRow[], issues: [] as string[] };
  const recipes = new Map(data.recipes.map(recipe => [recipe.id, recipe]));
  const mealOrder = Object.keys(kitchenMeals);
  const issues: string[] = [];
  const rows: MenuRow[] = [];
  for (const plan of data.plans) {
    if (!isKitchenDate(plan.planned_on) || plan.planned_on < from || plan.planned_on > to || plan.status === "cancelled") continue;
    const recipe = recipes.get(plan.recipe_id);
    if (!recipe || !Number.isSafeInteger(plan.portions) || plan.portions <= 0 || !kitchenMeals[plan.meal] || !kitchenPlanStatuses[plan.status]) {
      issues.push(`Rencana ${plan.planned_on} (${plan.id}) belum lengkap.`);
      continue;
    }
    const allergens = Array.isArray(recipe.allergens) ? recipe.allergens : [];
    const reviewed = recipe.allergen_reviewed === true && Array.isArray(recipe.allergens) && allergens.every(a => !!kitchenAllergens[a]);
    const labels = [...new Set(allergens.map(a => kitchenAllergens[a] || a))];
    const allergenText = reviewed ? (labels.join(", ") || "Tidak ada alergen tercatat setelah ditinjau")
      : "Belum ditinjau" + (labels.length ? " · tercatat: " + labels.join(", ") : "");
    rows.push({ id: plan.id, date: plan.planned_on, meal: plan.meal, recipe: recipe.name, portions: plan.portions,
      status: kitchenPlanStatuses[plan.status], allergenText, reviewed });
  }
  rows.sort((a, b) => a.date.localeCompare(b.date) || mealOrder.indexOf(a.meal) - mealOrder.indexOf(b.meal)
    || a.recipe.localeCompare(b.recipe, "id") || a.id.localeCompare(b.id));
  return { validRange, rows, issues };
}

type MenuRow = { id: string; date: string; meal: string; recipe: string; portions: number; status: string; allergenText: string; reviewed: boolean };

export function kitchenMenuExport(report: ReturnType<typeof kitchenMenuReport>, options: {
  from: string; to: string; refreshedAt: string | null; timeZone?: string; letterhead?: ReportLetterhead;
}): ExportTable | null {
  if (!report.validRange || report.issues.length || !report.rows.length || !options.refreshedAt) return null;
  return {
    title: "Jadwal menu Kitchen", subtitle: options.from + " s.d. " + options.to, letterhead: options.letterhead,
    orientation: "landscape", identity: [{ label: "Data diperbarui", value: formatTenantDateTime(options.refreshedAt, normalizeTenantTimeZone(options.timeZone)) }],
    headers: ["Tanggal", "Waktu makan", "Menu", "Porsi", "Status", "Alergen"],
    rows: report.rows.map(r => [{ text: r.date }, { text: kitchenMeals[r.meal] }, { text: r.recipe },
      { text: String(r.portions), numeric: true }, { text: r.status }, { text: r.allergenText }]),
    notes: "Alergen mengikuti hasil peninjauan resep yang tercatat. Periksa kembali bahan sebelum penyajian.",
  };
}
