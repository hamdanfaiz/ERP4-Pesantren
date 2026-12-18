import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Pph23Estimator } from "../src/components/Pph23Estimator";
import { estimatePph23, PPH23_TYPES } from "../src/lib/pph23Estimate";

assert.deepEqual(estimatePph23(10000000, "service", true), { rate: 2, tax: 200000 });
assert.deepEqual(estimatePph23(10000000, "movableRent", true), { rate: 2, tax: 200000 });
assert.deepEqual(estimatePph23(10000000, "royalty", true), { rate: 15, tax: 1500000 });
assert.deepEqual(estimatePph23(10000000, "interest", true), { rate: 15, tax: 1500000 });
assert.equal(estimatePph23(101, "service", true).tax, 2);
for (const type of Object.keys(PPH23_TYPES) as (keyof typeof PPH23_TYPES)[]) {
  assert.throws(() => estimatePph23(100, type, false));
  for (const value of [-1, 0.1, Infinity, NaN]) assert.throws(() => estimatePph23(value, type, true));
}
assert.match(renderToStaticMarkup(createElement(Pph23Estimator)), /Simulasi PPh 23/);
console.log("Uji simulasi PPh 23 lulus.");
