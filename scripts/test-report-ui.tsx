import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { FinanceReceivableAging } from "../src/components/FinanceReceivableAging";
import { FinanceCollectionReport } from "../src/components/FinanceCollectionReport";
import { TahfidzRankingExport } from "../src/components/TahfidzRankingExport";

const bill = { id: "b", santriName: "Santri Uji", type: "SPP", period: "Desember", amount: 100, paidAmount: 20, dueDate: "2026-12-01" };
const aging = renderToStaticMarkup(<FinanceReceivableAging bills={[bill]} date="2026-12-18" unit="Semua unit" />);
assert.match(aging, /Laporan umur piutang/);
assert.match(aging, /1–30 hari/);
assert.match(aging, /Unduh Excel/);
const invalid = renderToStaticMarkup(<FinanceReceivableAging bills={[{ ...bill, paidAmount: 101 }]} date="2026-12-18" unit="Semua unit" />);
assert.match(invalid, /Data piutang belum dapat dihitung/);
assert.doesNotMatch(invalid, /Unduh Excel/);
const collections = renderToStaticMarkup(<FinanceCollectionReport ledger={[
  { id: "l", type: "income", sourceType: "bill", sourceId: "b", amount: 20, date: "2026-12-18T01:00:00Z" },
]} bills={[bill]} date="2026-12-18" timeZone="Asia/Jakarta" unit="Semua unit" />);
assert.match(collections, /Laporan penerimaan tagihan/);
assert.match(collections, /SPP/);
const ranking = renderToStaticMarkup(<TahfidzRankingExport ranking={{
  rankingMode: "lifetime_hafalan", periodStart: null, businessDate: "2026-12-18", hasMore: true,
  students: [{ rank: 1, name: "Santri Uji", grade: "VII", halaqah: "A", hafalanAyahs: 100, ziyadahAyahs: null, ziyadahRecords: 2, ziyadahActiveDays: 2 }],
}} />);
assert.match(ranking, /PDF/);
assert.match(ranking, /Excel/);
