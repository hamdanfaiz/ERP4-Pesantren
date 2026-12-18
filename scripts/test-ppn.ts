import assert from "node:assert/strict";
import { prepareAccountingTaxDraft } from "../src/lib/accountingTaxDraft";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { PpnEstimator } from "../src/components/PpnEstimator";
import { estimatePpn } from "../src/lib/ppnEstimate";

const other = estimatePpn(12000000, "other11of12", true);
assert.equal(other.tax, 1320000);
assert.equal(other.basisNumerator / other.basisDenominator, 11000000n);
assert.deepEqual(prepareAccountingTaxDraft(Number(other.basisNumerator / other.basisDenominator), other.tax),
  { baseAmount: "11000000", taxAmount: "1320000" });
const full = estimatePpn(12000000, "full", true);
assert.equal(full.tax, 1440000);
assert.equal(full.basisNumerator / full.basisDenominator, 12000000n);
assert.equal(estimatePpn(101, "other11of12", true).tax, 11);
assert.throws(() => estimatePpn(100, "full", false));
for (const value of [-1, 0.5, NaN, Infinity]) assert.throws(() => estimatePpn(value, "full", true));
assert.match(renderToStaticMarkup(createElement(PpnEstimator)), /Simulasi PPN/);
console.log("Uji simulasi PPN lulus.");
