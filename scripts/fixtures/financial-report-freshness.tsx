import React from "react";
import { createRoot } from "react-dom/client";
import { FinancialReports } from "../../src/components/AccountingWorkspace";
import { supabase } from "../../src/utils/supabase";
import "../../src/index.css";

const result = document.createElement("output");
result.id = "test-result"; result.textContent = "pending"; document.body.append(result);
supabase.auth.getSession = async () => ({ data: { session: { access_token: "test", user: { id: "test" } } }, error: null }) as any;
const originalFetch = window.fetch.bind(window);
let fail = false, noTemplates = false, reads = 0, ledgerReads = 0;
window.fetch = async (input, init) => {
  const url = String(input);
  if (!url.startsWith("/api/erp/accounting/")) return originalFetch(input, init);
  if (url.includes("reports?")) return Response.json({ templates: noTemplates ? [] : [{ id: "t", name: "Templat", version: 1, status: "approved" }], mappings: [], runs: [{ id: "r", created_at: "2026-12-01", approved_at: "2026-12-02" }] });
  const snapshot = { startsOn: "2026-01-01", endsOn: "2026-12-31", rows: [{ accountId: "acct", fundId: "fund", code: "510", label: "Beban", name: "Beban", section: "expense_without", opening: "10", movement: "20", closing: "30" }], cashFlows: [], openingCash: "0", closingCash: "0", templateVersion: 1, assets: "10", liabilities: "0", netAssetsIncludingResult: "10", balanced: true, cashReconciled: true };
  if (url.includes("report-ledger?")) {
    const q = new URL(url, location.origin).searchParams;
    if (q.get("entity") !== "e" || q.get("period") !== "p" || q.get("account") !== "acct" || q.get("fund") !== "fund" || q.get("unit") !== "") throw Error("Incorrect source scope");
    ledgerReads++;
    return Response.json({ opening: "10", movement: "20", closing: "30", count: 1, rows: [{ journal_id: "j", line_no: 1, journal_date: "2026-01-01", number: "J-1", description: "Uji sumber", debit: "20", credit: "0" }] });
  }
  if (url.includes("report-preview?")) { reads++; return fail ? Response.json({ error: "Koneksi gagal" }, { status: 503 }) : Response.json(snapshot); }
  if (url.includes("report-run?")) return Response.json({ snapshot, notes: "" });
  return Response.json({});
};
const root = createRoot(document.getElementById("root")!);
root.render(<FinancialReports entity="e" entityName="Entitas" period="p" accounts={[]} funds={[]} periods={[]} units={[]} />);
let stage = "initial";
const wait = async (condition: () => boolean) => {
  for (let n = 0; n < 100; n++) { if (condition()) return; await new Promise(r => setTimeout(r, 50)); }
  throw Error("Timeout at " + stage + "; reads=" + reads + "; text=" + document.body.textContent?.slice(0,180));
};
const button = (text: string) => [...document.querySelectorAll("button")].find(b => b.textContent?.trim() === text)!;
(async () => {
  try {
    stage = "templates"; await wait(() => !!document.querySelector("option[value='t']"));
    const select = document.querySelector("select")!;
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(select, "t");
    select.dispatchEvent(new Event("change", { bubbles: true }));
    stage = "select"; await wait(() => !button("Tampilkan laporan").disabled);
    button("Tampilkan laporan").click();
    stage = "preview"; await wait(() => !!button("Cetak laporan"));
    if (button("Cetak laporan").matches(":disabled")) throw Error("Fresh output disabled");
    stage = "source"; await wait(() => !!button("Lihat jurnal"));
    button("Lihat jurnal").click();
    await wait(() => !!document.body.textContent?.includes("J-1"));
    if (ledgerReads !== 1) throw Error("Source ledger request count");
    button("Tutup").click();
    await wait(() => !document.body.textContent?.includes("J-1"));
    fail = true; button("Perbarui laporan").click();
    stage = "failure"; await wait(() => !!document.body.textContent?.includes("Pembaruan gagal."));
    if (!button("Cetak laporan").matches(":disabled") || !button("Ekspor PDF").matches(":disabled")) throw Error("Stale output enabled");
    fail = false; button("Perbarui laporan").click();
    stage = "recovery"; await wait(() => !document.body.textContent?.includes("Pembaruan gagal.") && !button("Cetak laporan").matches(":disabled"));
    button("Lihat laporan").click();
    stage = "archive"; await wait(() => [...document.querySelectorAll("p")].some(p => p.textContent?.startsWith("Laporan tersimpan ·")));
    if (button("Cetak laporan").matches(":disabled") || reads !== 3) throw Error("Archived output or refresh count");
    if (button("Lihat jurnal")) throw Error("Archived snapshot linked to current ledger");
    noTemplates = true;
    root.render(<FinancialReports key="empty" entity="other" entityName="Entitas" period="" accounts={[]} funds={[]} periods={[]} units={[]} />);
    stage = "prerequisites";
    await wait(() => !!document.body.textContent?.includes("Belum ada templat disetujui."));
    if (!document.body.textContent?.includes("Pilih periode pada bagian Akuntansi.")) throw Error("Missing period guidance");
    result.textContent = "passed";
  } catch (e) { result.textContent = stage + ": " + String(e) + " buttons=" + [...document.querySelectorAll("button")].map(b=>b.textContent?.trim()).join("|"); }
})();
