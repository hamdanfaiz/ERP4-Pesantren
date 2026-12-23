import assert from "node:assert/strict";
import { cardPrintSheetPlan, DEFAULT_CARD_PRINT_SHEET, splitCardPrintSheets, type CardPrintSheet } from "../src/lib/cardPrintSheet";

assert.deepEqual(cardPrintSheetPlan(DEFAULT_CARD_PRINT_SHEET), { columns: 2, rows: 4, capacity: 8 });
assert.deepEqual(cardPrintSheetPlan({ paper: "Letter", marginMm: 12, gapMm: 5 }), { columns: 2, rows: 4, capacity: 8 });
assert.deepEqual(cardPrintSheetPlan({ paper: "A4", marginMm: 0, gapMm: 0 }), { columns: 2, rows: 5, capacity: 10 });
assert.deepEqual(cardPrintSheetPlan({ paper: "A4", marginMm: 30, gapMm: 15 }), { columns: 1, rows: 3, capacity: 3 });
for (const layout of [
  { paper: "A4", marginMm: -1, gapMm: 5 }, { paper: "A4", marginMm: 31, gapMm: 5 },
  { paper: "A4", marginMm: 12, gapMm: 16 }, { paper: "A4", marginMm: NaN, gapMm: 5 },
  { paper: "Letter", marginMm: 12, gapMm: Infinity }, { paper: "unknown", marginMm: 12, gapMm: 5 },
]) assert.equal(cardPrintSheetPlan(layout as CardPrintSheet), null);
assert.deepEqual(splitCardPrintSheets([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
assert.deepEqual(splitCardPrintSheets([], 8), []);
assert.throws(() => splitCardPrintSheets([1], 0));
assert.throws(() => splitCardPrintSheets([1], 1.5));
console.log("Card print sheet layout checks passed.");
