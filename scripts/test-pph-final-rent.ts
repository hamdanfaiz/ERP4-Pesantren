import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { estimateFinalRentTax } from "../src/lib/pphFinalRentEstimate";
import { PphFinalRentEstimator } from "../src/components/PphFinalRentEstimator";

assert.deepEqual(estimateFinalRentTax(215000000, true), { rate: 10, tax: 21500000 });
assert.equal(estimateFinalRentTax(101, true).tax, 10);
assert.equal(estimateFinalRentTax(0, true).tax, 0);
assert.throws(() => estimateFinalRentTax(100, false));
for (const value of [-1, 0.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) assert.throws(() => estimateFinalRentTax(value, true));
assert.match(renderToStaticMarkup(createElement(PphFinalRentEstimator)), /Simulasi PPh final sewa tanah dan bangunan/);
console.log("Uji simulasi PPh final sewa lulus.");
