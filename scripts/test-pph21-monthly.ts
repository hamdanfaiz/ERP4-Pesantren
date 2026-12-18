import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Pph21AnnualEstimator, Pph21MonthlyEstimator } from "../src/components/Pph21MonthlyEstimator";
import { PayrollPph21FinalAssistant } from "../src/components/PayrollPph21FinalAssistant";
import { estimateAnnualPph21, estimateMonthlyPph21, PPH21_MONTHLY_RATES, PTKP_CATEGORIES, type PtkpStatus } from "../src/lib/pph21MonthlyEstimate";

assert.deepEqual(estimateMonthlyPph21(10000000, "K/0", "regular"), { category: "A", basisPoints: 200, upper: 10050000, tax: 200000 });
assert.equal(estimateMonthlyPph21(6200000, "TK/2", "regular").tax, 0);
assert.equal(estimateMonthlyPph21(6200001, "TK/2", "regular").basisPoints, 25);
assert.equal(estimateMonthlyPph21(6600000, "K/3", "regular").basisPoints, 0);
assert.equal(estimateMonthlyPph21(6600001, "K/3", "regular").basisPoints, 25);
assert.throws(() => estimateMonthlyPph21(10000000, "K/0", "last"));
for (const gross of [-1, 0.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) assert.throws(() => estimateMonthlyPph21(gross, "K/0", "regular"));
assert.throws(() => estimateMonthlyPph21(100, "unknown" as PtkpStatus, "regular"));
const markup = renderToStaticMarkup(createElement(Pph21MonthlyEstimator));
assert.match(markup, /Simulasi PPh 21 bulanan/);
assert.match(markup, /Masa terakhir/);
assert.match(markup, /K\/3/);
assert.match(renderToStaticMarkup(createElement(Pph21AnnualEstimator)), /Simulasi PPh 21 setahun/);
assert.deepEqual(estimateAnnualPph21(120000999, "K/0", 4000000, true), {
  allowance: 58500000, taxable: 61500000, annualTax: 3225000, difference: -775000,
});
assert.equal(estimateAnnualPph21(54000000, "TK/0", 0, true).annualTax, 0);
assert.equal(estimateAnnualPph21(5072000000, "K/3", 0, true).annualTax, 1444000000);
assert.throws(() => estimateAnnualPph21(120000000, "K/0", 0, false));
assert.throws(() => estimateAnnualPph21(120000000, "K/0", -1, true));
const finalProps = { employees: [], selectedIds: [], onApply: () => {} };
assert.match(renderToStaticMarkup(createElement(PayrollPph21FinalAssistant, { ...finalProps, month: "2026-12" })), /Bantuan PPh 21 masa terakhir/);
assert.equal(renderToStaticMarkup(createElement(PayrollPph21FinalAssistant, { ...finalProps, month: "2026-11" })), "");

for (const [status, category] of Object.entries(PTKP_CATEGORIES)) {
  const brackets = PPH21_MONTHLY_RATES[category];
  assert.equal(brackets.at(-1)?.[0], null);
  let previous = -1;
  for (let i = 0; i < brackets.length; i++) {
    const [upper, rate] = brackets[i];
    if (upper === null) break;
    assert.ok(upper > previous);
    assert.equal(estimateMonthlyPph21(upper, status as PtkpStatus, "regular").basisPoints, rate);
    assert.equal(estimateMonthlyPph21(upper + 1, status as PtkpStatus, "regular").basisPoints, brackets[i + 1][1]);
    previous = upper;
  }
}
console.log("Uji simulasi PPh 21 bulanan lulus.");
