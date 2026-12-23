import assert from "node:assert/strict";
import { addKitchenDays, isKitchenDate, kitchenMaterialRequirements, kitchenToday } from "../src/lib/kitchenMaterialRequirements";
import { kitchenRequirementsExport } from "../src/lib/kitchenRequirementsExport";
import { kitchenMenuExport, kitchenMenuReport } from "../src/lib/kitchenMenuReport";
import { kitchenProductionExport, kitchenProductionReport } from "../src/lib/kitchenProductionReport";
import { accountingWorkbook } from "../src/utils/accountingReportExport";
import { unzipSync, strFromU8 } from "fflate";

const data = {
  inventory: [
    { id: "rice", item_code: "B1", name: "Beras", unit: "kg", quantity: 10 },
    { id: "egg", item_code: "B2", name: "Telur", unit: "pcs", quantity: 3 },
  ],
  recipes: [
    { id: "a", name: "Menu A", yield_portions: 2 },
    { id: "b", name: "Menu B", yield_portions: 4 },
  ],
  ingredients: [
    { recipe_id: "a", item_id: "rice", quantity: 3 },
    { recipe_id: "a", item_id: "egg", quantity: 2 },
    { recipe_id: "b", item_id: "rice", quantity: 5 },
  ],
  plans: [
    { id: "p1", recipe_id: "a", planned_on: "2026-12-21", meal: "lunch", portions: 3, status: "planned" },
    { id: "p2", recipe_id: "b", planned_on: "2026-12-22", meal: "dinner", portions: 4, status: "planned" },
    { id: "p3", recipe_id: "a", planned_on: "2026-12-22", meal: "lunch", portions: 2, status: "produced" },
    { id: "p4", recipe_id: "a", planned_on: "2026-12-23", meal: "lunch", portions: 2, status: "cancelled" },
    { id: "p5", recipe_id: "a", planned_on: "2026-12-24", meal: "lunch", portions: 2, status: "planned" },
  ],
};
const report = kitchenMaterialRequirements(data, "2026-12-21", "2026-12-23");
assert.equal(report.validRange, true);
assert.equal(report.planCount, 2);
assert.deepEqual(report.issues, []);
assert.deepEqual(report.rows.map(r => [r.id, r.required, r.available, r.shortage]), [
  ["rice", 11, 10, 1], ["egg", 4, 3, 1],
]);
const exportOptions = { from: "2026-12-21", to: "2026-12-23", scope: "shortages" as const,
  refreshedAt: "2026-12-21T00:00:00Z", timeZone: "Asia/Jakarta", letterhead: { name: "Pesantren Uji" } };
const exported = kitchenRequirementsExport(report, exportOptions)!;
assert.equal(exported.title, "Daftar kekurangan bahan Kitchen");
assert.equal(exported.letterhead?.name, "Pesantren Uji");
assert.deepEqual(exported.rows.map(row => row.map(cell => cell.text)), [
  ["B1", "Beras", "kg", "11", "10", "1"], ["B2", "Telur", "pcs", "4", "3", "1"],
]);
assert.equal(kitchenRequirementsExport(report, { ...exportOptions, refreshedAt: null }), null);
assert.equal(kitchenRequirementsExport({ ...report, issues: ["Stok belum diketahui"] }, exportOptions), null);
assert.equal(kitchenRequirementsExport({ ...report, validRange: false }, exportOptions), null);
const sufficient = { ...report, rows: report.rows.map(row => ({ ...row, shortage: 0 })) };
assert.equal(kitchenRequirementsExport(sufficient, exportOptions), null);
assert.equal(kitchenRequirementsExport(sufficient, { ...exportOptions, scope: "all" })?.rows.length, 2);
const workbook = unzipSync(accountingWorkbook(exported));
assert.ok(strFromU8(workbook["xl/worksheets/sheet1.xml"]).includes("Beras"));
assert.deepEqual(report.rows[0].plans.map(p => [p.id, p.quantity]), [["p1", 6], ["p2", 5]]);
assert.equal(kitchenMaterialRequirements(data, "2026-12-22", "2026-12-22").rows[0].shortage, 0);
assert.equal(kitchenMaterialRequirements(data, "2026-12-25", "2026-12-26").rows.length, 0);
assert.equal(kitchenMaterialRequirements(data, "2026-12-23", "2026-12-21").validRange, false);
assert.equal(isKitchenDate("2026-02-30"), false);
assert.equal(addKitchenDays("2026-12-28", 6), "2027-01-03");
assert.equal(kitchenToday(new Date("2026-12-21T18:00:00Z")), "2026-12-22");
assert.equal(kitchenToday(new Date("2026-12-21T18:00:00Z"), "America/New_York"), "2026-12-21");
const missing = kitchenMaterialRequirements({ ...data, inventory: data.inventory.filter(i => i.id !== "rice") }, "2026-12-21", "2026-12-23");
assert.equal(missing.rows.find(r => r.id === "rice")?.shortage, null);
assert.ok(missing.issues.length);
const missingRecipe = kitchenMaterialRequirements({ ...data, recipes: [] }, "2026-12-21", "2026-12-23");
assert.equal(missingRecipe.issues.length, 2);
const menuData = { ...data, recipes: data.recipes.map(r => ({ ...r, allergens: r.id === "a" ? ["egg", "egg"] : [], allergen_reviewed: r.id === "a" })) };
const productionData = { ...data, productions: [{ planId: "p3", actualPortions: 1, reason: "Porsi berkurang",
  items: [{ itemId: "rice", quantity: 2 }, { itemId: "egg", quantity: 0 }] }] };
const productionReport = kitchenProductionReport(productionData, "2026-12-21", "2026-12-23");
assert.deepEqual(productionReport.issues, []);
assert.deepEqual(productionReport.rows[0].items.map(i => [i.id, i.planned, i.actual, i.variance]), [["rice", 3, 2, -1], ["egg", 2, 0, -2]]);
assert.equal(productionReport.rows[0].actual, 1);
const productionExport = kitchenProductionExport(productionReport, exportOptions)!;
assert.equal(productionExport.letterhead?.name, "Pesantren Uji");
assert.equal(productionExport.rows.length, 2);
assert.ok(strFromU8(unzipSync(accountingWorkbook(productionExport))["xl/worksheets/sheet1.xml"]).includes("Porsi berkurang"));
const legacyProduction = kitchenProductionReport({ ...productionData, productions: [] }, "2026-12-22", "2026-12-22");
assert.equal(legacyProduction.rows[0].actual, null);
assert.ok(legacyProduction.rows[0].items.every(i => i.actual === null && i.variance === null));
assert.equal(kitchenProductionExport(legacyProduction, exportOptions)?.rows[0][8].text, "Belum tercatat");
const duplicateProduction = kitchenProductionReport({ ...productionData, productions: [...productionData.productions, ...productionData.productions] }, "2026-12-21", "2026-12-23");
assert.ok(duplicateProduction.issues.length);
assert.equal(kitchenProductionExport(duplicateProduction, exportOptions), null);
const incompleteProduction = kitchenProductionReport({ ...productionData, productions: [{ ...productionData.productions[0], items: [] }] }, "2026-12-21", "2026-12-23");
assert.ok(incompleteProduction.issues.length);
assert.equal(kitchenProductionExport(incompleteProduction, exportOptions), null);
assert.equal(kitchenProductionExport(productionReport, { ...exportOptions, refreshedAt: null }), null);
assert.equal(kitchenProductionReport(productionData, "2026-12-23", "2026-12-21").validRange, false);
const menu = kitchenMenuReport(menuData, "2026-12-21", "2026-12-23");
assert.deepEqual(menu.rows.map(r => r.id), ["p1", "p3", "p2"]);
assert.equal(menu.rows[0].allergenText, "Telur");
assert.equal(menu.rows[2].allergenText, "Belum ditinjau");
assert.equal(kitchenMenuExport(menu, { ...exportOptions, refreshedAt: null }), null);
assert.equal(kitchenMenuExport(menu, exportOptions)?.rows.length, 3);
assert.equal(kitchenMenuExport(menu, exportOptions)?.letterhead?.name, "Pesantren Uji");
assert.equal(kitchenMenuReport(menuData, "2026-12-23", "2026-12-21").validRange, false);
assert.equal(kitchenMenuExport(kitchenMenuReport({ ...menuData, recipes: [] }, "2026-12-21", "2026-12-23"), exportOptions), null);
const reviewedEmpty = kitchenMenuReport({ ...menuData, recipes: menuData.recipes.map(r => ({ ...r, allergens: [], allergen_reviewed: true })) }, "2026-12-21", "2026-12-23");
assert.equal(reviewedEmpty.rows[0].allergenText, "Tidak ada alergen tercatat setelah ditinjau");
const unknownAllergen = kitchenMenuReport({ ...menuData, recipes: menuData.recipes.map(r => ({ ...r, allergens: ["unknown"], allergen_reviewed: true })) }, "2026-12-21", "2026-12-23");
assert.equal(unknownAllergen.rows[0].reviewed, false);
console.log("Kitchen material requirements tests passed.");
