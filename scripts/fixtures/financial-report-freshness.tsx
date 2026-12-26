import React from "react";
import { createRoot } from "react-dom/client";
import { AccountingWorkspace, FinancialReports } from "../../src/components/AccountingWorkspace";
import { supabase } from "../../src/utils/supabase";
import { AuthContext } from "../../src/contexts/AuthContext";
import { publishAccountingReportUpdate } from "../../src/lib/accountingReportUpdates";
import "../../src/index.css";

const result = document.createElement("output");
result.id = "test-result"; result.textContent = "pending"; document.body.append(result);
// Drive long refresh timers without waiting in the browser test.
const nativeTimeout = window.setTimeout.bind(window), nativeClear = window.clearTimeout.bind(window);
const polls = new Map<number, { delay: number; run: () => void }>();
window.setTimeout = ((handler: TimerHandler, delay?: number, ...args: any[]) => {
  if (typeof handler === "function" && delay !== undefined && delay >= 30_000 && delay <= 300_000) {
    const id = nativeTimeout(() => {}, 600_000);
    polls.set(id, { delay, run: () => { window.clearTimeout(id); handler(...args); } });
    return id;
  }
  return nativeTimeout(handler, delay, ...args);
}) as typeof window.setTimeout;
window.clearTimeout = (id?: number) => { if (id !== undefined) polls.delete(id); nativeClear(id); };
const nextPoll = () => [...polls.values()].at(-1);
supabase.auth.getSession = async () => ({ data: { session: { access_token: "test", user: { id: "test" } } }, error: null }) as any;
const originalFetch = window.fetch.bind(window);
let fail = false, noTemplates = false, missingMapping = false, emptyReport = false, malformedReport = false, mappingReads = 0, reads = 0, ledgerReads = 0, lastUnit = "";
let postedJournal = false, journalPostRequests = 0;
let journalSectionOpenRequests = 0;
const previewRequests: Array<{ entity: string | null; unit: string | null; unmapped: number; failed: boolean }> = [];
const reportUpdateEntities: string[] = [];
window.addEventListener("erp-accounting-report-update", event => {
  const entity = (event as CustomEvent<string>).detail;
  if (typeof entity === "string") reportUpdateEntities.push(entity);
});
let heldRead: Promise<void> | undefined;
let heldRun: Promise<void> | undefined, runReads = 0;
window.fetch = async (input, init) => {
  const url = String(input);
  if (!url.startsWith("/api/erp/accounting/")) return originalFetch(input, init);
  if (url.includes("snapshot?")) return Response.json({ entities: [{ id: "e", name: "Entitas" }],
    accounts: [], units: [], funds: [], periods: [], journals: [], dimensions: [],
    trialBalance: [{ accountId: "a", code: "100", name: "Kas", debit: "10", credit: "0" }] });
  if (url.includes("reports?")) return Response.json({ templates: noTemplates ? [] : [{ id: "t", name: "Templat", version: 1, status: "approved" }], mappings: [], runs: [
    { id: "r", period_id: "p", template_id: "t", created_at: "2026-12-01", approved_at: "2026-12-02" },
    { id: "r-old", period_id: "old", template_id: "t", created_at: "2025-12-01", approved_at: "2025-12-02" }] });
  if (url.includes("journals?")) return Response.json({ rows: [{ id: "journal-post-test", number: "J-UJI-1",
    journal_date: "2026-12-20", description: "Jurnal sintetis untuk refresh", status: postedJournal ? "posted" : "draft",
    created_by: "other-user", kind: "general" }], hasMore: false });
  if (url.endsWith("/mutations")) {
    const body = JSON.parse(String(init?.body || "{}"));
    if (body.payload?.action !== "post_journal" || body.payload?.id !== "journal-post-test" || body.payload?.entityId !== "e") {
      throw Error("Journal post did not carry the selected scope");
    }
    journalPostRequests++; postedJournal = true;
    return Response.json({ success: true });
  }
  const snapshot = { profile: "pesantren_2024", templateId: "t", periodId: "p", unitId: null, fundId: null, startsOn: "2026-01-01", endsOn: "2026-12-31", rows: [{ accountId: "acct", fundId: "fund", code: "510", label: "Beban", name: "Beban", section: "expense_without", opening: "10", movement: "20", closing: "30" }], cashFlows: [], openingCash: "0", closingCash: "0", templateVersion: 1, assets: "0", liabilities: "0", netAssetsIncludingResult: "-30", periodIncome: "0", periodExpense: "20", monthlyActivity: [{ month: "2026-01-01", income: "0", expense: "12", lines: 1 }, { month: "2026-02-01", income: "0", expense: "8", lines: 1 }], unmapped: 0, untaggedCash: 0, invalidInternal: 0, classifiedCashFlow: "0", balanced: false, cashReconciled: true };
  if (url.includes("report-ledger?")) {
    const q = new URL(url, location.origin).searchParams;
    if (q.get("entity") !== "e" || q.get("period") !== "p" || q.get("account") !== "acct" || q.get("fund") !== "fund" || q.get("unit") !== "") throw Error("Incorrect source scope");
    ledgerReads++;
    return Response.json({ opening: "10", movement: "20", closing: "30", count: 1, rows: [{ journal_id: "j", line_no: 1, journal_date: "2026-01-01", number: "J-1", description: "Uji sumber", debit: "20", credit: "0" }] });
  }
  if (url.includes("report-mapping-diagnostics?")) {
    const q = new URL(url, location.origin).searchParams;
    if (q.get("entity") !== "e" || q.get("period") !== "p" || q.get("template") !== "t" || q.get("unit") !== "u" || q.get("offset") !== "0") throw Error("Incorrect mapping scope");
    mappingReads++;
    return Response.json({ total: 1, rows: [{ accountId: "missing", fundId: null, code: "520", name: "Akun Uji" }] });
  }
  if (url.includes("report-preview?")) { reads++; const requestedUnit = new URL(url, location.origin).searchParams.get("unit") || ""; lastUnit = requestedUnit;
    if (heldRead) await heldRead;
    previewRequests.push({ entity: new URL(url, location.origin).searchParams.get("entity"), unit: requestedUnit,
      unmapped: missingMapping ? 1 : 0, failed: fail });
    return fail ? Response.json({ error: "Koneksi gagal" }, { status: 503 }) : Response.json({ ...snapshot, unitId: requestedUnit || null,
      ...(emptyReport ? { assets: "0", liabilities: "0", netAssetsIncludingResult: "0", periodIncome: "0", periodExpense: "0",
        openingCash: "0", closingCash: "0", classifiedCashFlow: "0", cashFlows: [], balanced: true, cashReconciled: true,
        monthlyActivity: snapshot.monthlyActivity.map((month: any) => ({ ...month, income: "0", expense: "0", lines: 0 })) } : {}),
      rows: malformedReport ? [{ accountId: "malformed" }]
        : emptyReport ? [] : [{ ...snapshot.rows[0], label: requestedUnit ? "Beban Unit Uji" : "Beban Semua Unit" }],
      unmapped: emptyReport ? 0 : missingMapping ? 1 : 0 }); }
  if (url.includes("report-run?")) {
    runReads++;
    if (heldRun) await heldRun;
    const old = new URL(url, location.origin).searchParams.get("id") === "r-old";
    return Response.json({ snapshot: old ? { ...snapshot, periodId: "old", startsOn: "2025-01-01", endsOn: "2025-12-31",
      rows: [{ ...snapshot.rows[0], closing: "40" }] } : snapshot, notes: "", approved_at: "2026-12-02" });
  }
  return Response.json({});
};
const root = createRoot(document.getElementById("root")!);
function renderReport(allowed: boolean, key = "active", entity = "e", period = "p") {
  const user = { uid: "test", name: "Penguji", role: "Admin" as const, tenantId: "tenant", tenantName: "Uji", status: "active",
    modulePermissions: { "erp.action.export-accounting-reports": allowed } };
  root.render(<AuthContext.Provider value={{ user, role: "Admin", isAuthenticated: true, isLoading: false,
    login: async () => {}, logout: async () => {}, refreshProfile: async () => {}, changeInitialPassword: async () => {},
    completeGuardianInvitation: () => {}, beginGuardianRegistration: () => {}, completeGuardianRegistration: () => {}, completePasswordRecovery: () => {} }}>
    <FinancialReports key={key} entity={entity} entityName="Entitas" period={period} accounts={[]} funds={[]} periods={[]} units={[{ id: "u", name: "Unit Uji", entityId: "e" }]}
      onOpenJournals={() => { journalSectionOpenRequests++; }} />
  </AuthContext.Provider>);
}
renderReport(true);
let stage = "initial";
const wait = async (condition: () => boolean) => {
  for (let n = 0; n < 100; n++) { if (condition()) return; await new Promise(r => setTimeout(r, 50)); }
  throw Error("Timeout at " + stage + "; reads=" + reads + "; text=" + document.body.textContent?.slice(0,180));
};
const button = (text: string) => [...document.querySelectorAll("button")].find(b => b.textContent?.trim() === text)!;
function renderWorkspace(allowed: boolean) {
  const user = { uid: "test", name: "Penguji", role: "Admin" as const, tenantId: "tenant", tenantName: "Uji", status: "active",
    modulePermissions: { "erp.action.export-accounting-reports": allowed, "erp.field.accounting-amounts": true,
      "erp.action.post-journal": true } };
  root.render(<AuthContext.Provider value={{ user, role: "Admin", isAuthenticated: true, isLoading: false,
    login: async () => {}, logout: async () => {}, refreshProfile: async () => {}, changeInitialPassword: async () => {},
    completeGuardianInvitation: () => {}, beginGuardianRegistration: () => {}, completeGuardianRegistration: () => {}, completePasswordRecovery: () => {} }}>
    <AccountingWorkspace />
  </AuthContext.Provider>);
}
(async () => {
  try {
    stage = "templates"; await wait(() => !!document.querySelector("option[value='t']"));
    const select = document.querySelector("select")!;
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(select, "t");
    select.dispatchEvent(new Event("change", { bubbles: true }));
    stage = "automatic preview"; await wait(() => !!button("Cetak laporan"));
    if (Number(reads) !== 1) throw Error("Selected scope must load exactly once automatically");
    if (button("Cetak laporan").matches(":disabled")) throw Error("Fresh output disabled");
    stage = "polling backoff";
    await wait(() => !!nextPoll());
    if (nextPoll().delay < 30_000 || nextPoll().delay > 36_000) throw Error("Invalid normal polling delay");
    fail = true; nextPoll().run();
    await wait(() => !!document.body.textContent?.includes("Pembaruan gagal.") && !!nextPoll());
    if (nextPoll().delay < 60_000 || nextPoll().delay > 72_000) throw Error("Missing failure backoff");
    fail = false; nextPoll().run();
    await wait(() => !document.body.textContent?.includes("Pembaruan gagal.") && !!nextPoll());
    if (nextPoll().delay > 36_000) throw Error("Recovery did not reset backoff");
    stage = "monthly chart";
    const month = document.querySelector<HTMLSelectElement>('select[aria-label="Bulan laporan"]')!;
    if (!month || month.value !== "2026-02-01") throw Error("Latest month not selected");
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(month, "2026-01-01");
    month.dispatchEvent(new Event("change", { bubbles: true }));
    await wait(() => !!document.querySelector('[role="status"]')?.textContent?.includes("Januari 2026") ||
      [...document.querySelectorAll('[role="status"]')].some(el => el.textContent?.includes("Januari 2026") || false));
    stage = "source"; await wait(() => !!button("Lihat jurnal"));
    button("Lihat jurnal").click();
    await wait(() => !!document.body.textContent?.includes("J-1"));
    if (ledgerReads !== 1) throw Error("Source ledger request count");
    button("Tutup").click();
    await wait(() => !document.body.textContent?.includes("J-1"));
    stage = "scope change with overlapping requests";
    const unitFilter = document.querySelectorAll("select")[1];
    let releaseOld!: () => void;
    heldRead = new Promise<void>(resolve => { releaseOld = resolve; });
    const beforeScope = reads;
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(unitFilter, "u");
    unitFilter.dispatchEvent(new Event("change", { bubbles: true }));
    await wait(() => reads === beforeScope + 1);
    if (button("Cetak laporan") || button("Ekspor PDF")) throw Error("Previous scope remained available");
    heldRead = undefined;
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(unitFilter, "");
    unitFilter.dispatchEvent(new Event("change", { bubbles: true }));
    await wait(() => reads === beforeScope + 2 && !!button("Cetak laporan"));
    releaseOld();
    await new Promise(r => setTimeout(r, 150));
    if (!button("Cetak laporan") || !document.body.textContent?.includes("Beban Semua Unit") || document.body.textContent?.includes("Beban Unit Uji"))
      throw Error("Late response replaced the selected scope");
    stage = "automatic scope change";
    const unit = document.querySelectorAll("select")[1];
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(unit, "u");
    unit.dispatchEvent(new Event("change", { bubbles: true }));
    await wait(() => lastUnit === "u" && !!button("Perbarui laporan"));
    fail = true; button("Perbarui laporan").click();
    stage = "failure"; await wait(() => !!document.body.textContent?.includes("Pembaruan gagal."));
    if (!button("Cetak laporan").matches(":disabled") || !button("Ekspor PDF").matches(":disabled")) throw Error("Stale output enabled");
    fail = false; button("Perbarui laporan").click();
    stage = "recovery"; await wait(() => !document.body.textContent?.includes("Pembaruan gagal.") && !button("Cetak laporan").matches(":disabled"));
    stage = "scoped updates";
    const beforeUpdate = reads;
    publishAccountingReportUpdate("other");
    await new Promise(r => setTimeout(r, 100));
    if (reads !== beforeUpdate) throw Error("Unrelated entity refreshed");
    let releaseRead!: () => void;
    heldRead = new Promise<void>(resolve => { releaseRead = resolve; });
    const otherTab = new BroadcastChannel("erp-accounting-report-update");
    otherTab.postMessage("e");
    await wait(() => reads === beforeUpdate + 1);
    publishAccountingReportUpdate("e");
    heldRead = undefined; releaseRead();
    await wait(() => reads === beforeUpdate + 2 && !button("Cetak laporan").matches(":disabled"));
    otherTab.close();
    stage = "mapping diagnostics";
    missingMapping = true; button("Perbarui laporan").click();
    await wait(() => !!button("Lihat akun") && !button("Lihat akun").matches(":disabled"));
    button("Lihat akun").click();
    await wait(() => !!document.body.textContent?.includes("520 · Akun Uji"));
    if (mappingReads !== 1) throw Error("Unexpected mapping request count");
    missingMapping = false; button("Perbarui laporan").click();
    await wait(() => !button("Lihat akun") && !document.body.textContent?.includes("520 · Akun Uji"));
    stage = "malformed report contract disables output";
    malformedReport = true; button("Perbarui laporan").click();
    await wait(() => !!document.body.textContent?.includes("Status kesiapan laporan belum dapat dipastikan"));
    if (button("Cetak laporan") || button("Ekspor CSV") || button("Ekspor Excel") || button("Ekspor PDF"))
      throw Error("Malformed report contract left output controls visible");
    malformedReport = false; button("Perbarui laporan").click();
    await wait(() => !document.body.textContent?.includes("Status kesiapan laporan belum dapat dipastikan")
      && !button("Cetak laporan").matches(":disabled"));
    const beforeArchive = reads;
    button("Lihat laporan").click();
    stage = "archive"; await wait(() => [...document.querySelectorAll("p")].some(p => p.textContent?.startsWith("Laporan tersimpan ·")));
    await new Promise(r => setTimeout(r, 600));
    publishAccountingReportUpdate("e");
    await new Promise(r => setTimeout(r, 100));
    if (button("Cetak laporan").matches(":disabled")) throw Error("Archived report output is disabled");
    if (reads !== beforeArchive) throw Error("Archived report unexpectedly refreshed current data: " + (reads - beforeArchive));
    if (button("Lihat jurnal")) throw Error("Archived snapshot linked to current ledger");
    stage = "comparison visual";
    const mainRun = document.querySelector<HTMLSelectElement>('select:has(option[value="r"])')!;
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(mainRun, "r");
    mainRun.dispatchEvent(new Event("change", { bubbles: true }));
    await wait(() => [...document.querySelectorAll("select")].some(s => s !== mainRun && s.querySelector('option[value="r-old"]')));
    const priorSelect = [...document.querySelectorAll("select")].find(s => s !== mainRun && s.querySelector('option[value="r-old"]'))!;
    if (!priorSelect) throw Error("Missing comparison period selector");
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(priorSelect, "r-old");
    priorSelect.dispatchEvent(new Event("change", { bubbles: true }));
    await wait(() => !button("Bandingkan").matches(":disabled"));
    button("Bandingkan").click();
    await wait(() => !!document.body.textContent?.includes("Perubahan saldo terbesar per akun"));
    if (!document.body.textContent?.includes("Rp -10")) throw Error("Incorrect signed comparison");
    button("Cetak perbandingan").click();
    const comparisonPrint = document.querySelector<HTMLIFrameElement>('iframe[title="Pratinjau cetak"]');
    if (!comparisonPrint?.contentDocument?.body.textContent?.includes("Perubahan saldo terbesar per akun")) throw Error("Missing comparison print chart");
    comparisonPrint.remove();
    stage = "comparison scope change";
    let releaseRun!: () => void;
    heldRun = new Promise<void>(resolve => { releaseRun = resolve; });
    const beforeRuns = runReads;
    button("Bandingkan").click();
    await wait(() => runReads === beforeRuns + 2);
    renderReport(true, "active", "other", "p");
    await wait(() => !document.body.textContent?.includes("Perubahan saldo terbesar per akun")
      && !document.querySelector<HTMLSelectElement>('select:has(option[value="r"])')?.value);
    heldRun = undefined; releaseRun();
    await new Promise(r => setTimeout(r, 150));
    if (document.body.textContent?.includes("Perubahan saldo terbesar per akun")) throw Error("Old entity comparison reappeared");
    stage = "export permission";
    renderReport(false);
    await wait(() => !button("Cetak laporan") && !button("Ekspor PDF"));
    if (button("Unduh laporan Excel") || button("Unduh laporan PDF")) throw Error("Restricted report export visible");
    renderReport(true);
    await wait(() => !!button("Cetak laporan") && !!button("Ekspor PDF"));
    noTemplates = true;
    renderReport(true, "empty", "other", "");
    stage = "prerequisites";
    await wait(() => !!document.body.textContent?.includes("Belum ada templat disetujui."));
    if (!document.body.textContent?.includes("Pilih periode pada bagian Akuntansi.")) throw Error("Missing period guidance");
    stage = "initial failure retry";
    noTemplates = false; fail = true; renderReport(true, "retry");
    await wait(() => !!document.querySelector("option[value='t']"));
    const retrySelect = document.querySelector("select")!;
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(retrySelect, "t");
    retrySelect.dispatchEvent(new Event("change", { bubbles: true }));
    await wait(() => !!document.body.textContent?.includes("Koneksi gagal") && !!nextPoll());
    fail = false; nextPoll().run();
    await wait(() => !!button("Cetak laporan") && !button("Cetak laporan").matches(":disabled"));
    stage = "trial balance export permission";
    renderWorkspace(false);
    await wait(() => !!button("Buku & Rekonsiliasi"));
    button("Buku & Rekonsiliasi").click();
    await wait(() => !!button("Neraca Saldo"));
    button("Neraca Saldo").click();
    await wait(() => [...document.querySelectorAll("h3")].some(h => h.textContent === "Neraca saldo"));
    if (button("Unduh PDF") || button("Unduh Excel")) throw Error("Restricted trial balance export visible");
    renderWorkspace(true);
    await wait(() => !!button("Unduh PDF") && !!button("Unduh Excel"));
    stage = "posting publishes report refresh";
    const reportRootElement = document.createElement("div"); document.body.append(reportRootElement);
    const reportRoot = createRoot(reportRootElement);
    const reportUser = { uid: "report-user", name: "Penguji laporan", role: "Admin" as const, tenantId: "tenant", tenantName: "Uji", status: "active",
      modulePermissions: { "erp.action.export-accounting-reports": true, "erp.field.accounting-amounts": true } };
    reportRoot.render(<AuthContext.Provider value={{ user: reportUser, role: "Admin", isAuthenticated: true, isLoading: false,
      login: async () => {}, logout: async () => {}, refreshProfile: async () => {}, changeInitialPassword: async () => {},
      completeGuardianInvitation: () => {}, beginGuardianRegistration: () => {}, completeGuardianRegistration: () => {}, completePasswordRecovery: () => {} }}>
      <FinancialReports entity="e" entityName="Entitas" period="p" accounts={[]} funds={[]} periods={[]} units={[]}
        onOpenJournals={() => { journalSectionOpenRequests++; }} />
    </AuthContext.Provider>);
    await wait(() => !!reportRootElement.querySelector('option[value="t"]'));
    const reportTemplate = [...reportRootElement.querySelectorAll<HTMLSelectElement>("select")]
      .find(select => select.querySelector('option[value="t"]'));
    if (!reportTemplate) throw Error("Missing approved report template selector");
    const reportReadsBeforeInitialPreview = reads;
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(reportTemplate, "t");
    reportTemplate.dispatchEvent(new Event("change", { bubbles: true }));
    await wait(() => reads === reportReadsBeforeInitialPreview + 1
      && reportRootElement.textContent?.includes("Pembaruan otomatis sekitar 30–36 detik") === true);
    const readsBeforePost = reads;
    stage = "select journal section";
    const journalTab = [...document.querySelectorAll<HTMLSelectElement>('select[data-erp-section-select]')]
      .find(select => select.querySelector('option[value="journals"]'));
    if (!journalTab) throw Error("Missing compact journal section selector");
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(journalTab, "journals");
    journalTab.dispatchEvent(new Event("change", { bubbles: true }));
    await wait(() => journalTab.value === "journals");
    stage = "load draft journal";
    await wait(() => !!button("Setujui & posting") && !document.body.textContent?.includes("Memuat jurnal…"));
    button("Setujui & posting").click();
    stage = "post journal and refresh report";
    await wait(() => journalPostRequests === 1 && reportUpdateEntities.includes("e")
      && reads === readsBeforePost + 1 && !!document.body.textContent?.includes("Jurnal berhasil diposting."));
    await wait(() => !button("Setujui & posting"));
    reportRoot.unmount(); reportRootElement.remove();
    stage = "empty posted-journal guidance";
    emptyReport = true;
    renderReport(true, "empty-posted");
    await wait(() => !!document.querySelector('option[value="t"]'));
    const emptyTemplate = [...document.querySelectorAll<HTMLSelectElement>("select")]
      .find(select => select.querySelector('option[value="t"]'));
    if (!emptyTemplate) throw Error("Missing approved report template selector for the empty scope");
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(emptyTemplate, "t");
    emptyTemplate.dispatchEvent(new Event("change", { bubbles: true }));
    await wait(() => document.body.textContent?.includes("Belum ada jurnal pada laporan ini") === true);
    if (document.body.textContent?.includes("Akun yang perlu dipetakan")) throw Error("Empty posting scope must not be described as missing account mappings");
    const openJournals = button("Buka bagian Jurnal");
    if (!openJournals) throw Error("Missing direct journal navigation for empty reports");
    openJournals.click();
    if (journalSectionOpenRequests !== 1) throw Error("Empty report did not open the journal section");
    fail = true;
    button("Perbarui laporan").click();
    await wait(() => document.body.textContent?.includes("Pembaruan gagal.") === true);
    if (document.body.textContent?.includes("Belum ada jurnal pada laporan ini")) throw Error("Stale empty data must not be presented as current");
    fail = false;
    button("Perbarui laporan").click();
    await wait(() => document.body.textContent?.includes("Pembaruan gagal.") !== true
      && document.body.textContent?.includes("Belum ada jurnal pada laporan ini") === true);
    result.textContent = "passed";
  } catch (e) { result.textContent = stage + ": " + String(e) + " selects=" + [...document.querySelectorAll("select")].map(s => s.value).join("|")
    + " mapping=" + mappingReads + ":" + document.querySelector('[aria-label="Rincian pemetaan akun"]')?.textContent
    + " previews=" + JSON.stringify(previewRequests)
    + " polls=" + [...polls.values()].map(p => p.delay).join("|") + " alerts=" + [...document.querySelectorAll('[role="alert"]')].map(a => a.textContent).join("|")
    + " buttons=" + [...document.querySelectorAll("button")].map(b=>b.textContent?.trim()).join("|"); }
})();
