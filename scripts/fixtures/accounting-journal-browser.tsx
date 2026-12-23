import React from "react";
import { createRoot } from "react-dom/client";
import { AccountingWorkspace } from "../../src/components/AccountingWorkspace";
import { AuthContext } from "../../src/contexts/AuthContext";
import { supabase } from "../../src/utils/supabase";
import "../../src/index.css";

const result = document.createElement("output");
result.id = "test-result"; result.textContent = "pending"; document.body.append(result);
supabase.auth.getSession = async () => ({ data: { session: { access_token: "test", user: { id: "u" } } }, error: null }) as any;
const originalFetch = window.fetch.bind(window);
let fail = false, release: (() => void) | undefined, held: Promise<void> | undefined;
const requests: URLSearchParams[] = [];
window.fetch = async (input, init) => {
  const url = String(input);
  if (!url.startsWith("/api/erp/accounting/")) return originalFetch(input, init);
  const parsed = new URL(url, location.origin), query = parsed.searchParams;
  if (parsed.pathname.endsWith("/snapshot")) return Response.json({
    entities: [{ id: "e1", name: "Badan Satu" }, { id: "e2", name: "Badan Dua" }],
    periods: [], units: [], accounts: [], funds: [], journals: [], trialBalance: [], dimensions: [],
  });
  if (!parsed.pathname.endsWith("/journals")) throw Error("Unexpected request");
  requests.push(new URLSearchParams(query));
  const entity = query.get("entity"), offset = Number(query.get("offset")), term = query.get("search");
  if (held && entity === "e1") await held;
  if (fail) return Response.json({ error: "Koneksi uji gagal" }, { status: 503 });
  const rows = term ? [{ id: "found-" + entity, number: "7", journal_date: "2026-01-01", description: entity + " " + term, status: "posted" }]
    : [{ id: entity + "-" + offset, number: String(offset + 1), journal_date: "2026-01-01",
      description: entity + " halaman " + offset, status: "draft" }];
  return Response.json({ rows, hasMore: offset === 0 && !term && entity === "e1" });
};
const user = { uid: "u", name: "Penguji", role: "Admin" as const, tenantId: "tenant", tenantName: "Uji", status: "active" };
createRoot(document.getElementById("root")!).render(
  <AuthContext.Provider value={{ user, role: "Admin", isAuthenticated: true, isLoading: false,
    login: async () => {}, logout: async () => {}, refreshProfile: async () => {}, changeInitialPassword: async () => {},
    completeGuardianInvitation: () => {}, beginGuardianRegistration: () => {}, completeGuardianRegistration: () => {},
    completePasswordRecovery: () => {} }}><AccountingWorkspace /></AuthContext.Provider>
);
let stage = "startup";
const wait = async (check: () => boolean) => {
  for (let n = 0; n < 160; n++) { if (check()) return; await new Promise(r => setTimeout(r, 50)); }
  throw Error("Timeout " + stage + "; " + document.body.textContent?.slice(-350));
};
const button = (text: string) => Array.from(document.querySelectorAll("button")).find(b => b.textContent?.trim() === text && b.getClientRects().length);
const change = (el: HTMLInputElement | HTMLSelectElement, value: string) => {
  const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, value);
  el.dispatchEvent(new Event("input", { bubbles: true })); el.dispatchEvent(new Event("change", { bubbles: true }));
};
(async () => {
  try {
    await wait(() => !!document.querySelector('select[aria-label="Pilih badan hukum"] option[value="e1"]'));
    stage = "navigation"; button("Cari bagian")!.click();
    await wait(() => !!document.querySelector('input[role="combobox"]'));
    stage = "search navigation";
    change(document.querySelector('input[role="combobox"]')!, "Jurnal");
    const journalOption = () => Array.from(document.querySelectorAll('[role="option"]')).find(o => o.firstElementChild?.textContent === "Jurnal");
    await wait(() => !!journalOption());
    (journalOption() as HTMLElement).click();
    stage = "first page"; await wait(() => !!document.body.textContent?.includes("e1 halaman 0"));
    if (!button("Sebelumnya")?.disabled || button("Berikutnya")?.disabled) throw Error("Initial pagination");
    stage = "next page"; button("Berikutnya")!.click();
    await wait(() => !!document.body.textContent?.includes("e1 halaman 100"));
    if (!button("Berikutnya")?.disabled || !document.body.textContent?.includes("Halaman 2")) throw Error("Second pagination");
    stage = "filter"; change(document.querySelector('input[aria-label="Cari nomor atau uraian jurnal"]')!, "Beban");
    change(document.querySelector('select[aria-label="Status jurnal"]')!, "posted");
    await wait(() => requests.some(q => q.get("search") === "Beban" && q.get("status") === "posted" && q.get("offset") === "0")
      && !!document.body.textContent?.includes("e1 Beban · Terposting"));
    stage = "failure"; fail = true; change(document.querySelector('input[aria-label="Cari nomor atau uraian jurnal"]')!, "Gagal");
    await wait(() => !!document.querySelector('[role="alert"]')?.textContent?.includes("Koneksi uji gagal"));
    stage = "scope change"; fail = false;
    held = new Promise<void>(resolve => { release = resolve; });
    change(document.querySelector('input[aria-label="Cari nomor atau uraian jurnal"]')!, "Lambat");
    await wait(() => requests.some(q => q.get("search") === "Lambat" && q.get("entity") === "e1"));
    change(document.querySelector('select[aria-label="Pilih badan hukum"]')!, "e2");
    await wait(() => requests.some(q => q.get("entity") === "e2" && q.get("search") === "Lambat")
      && !!document.body.textContent?.includes("e2 Lambat · Terposting"));
    release!(); held = undefined;
    await new Promise(r => setTimeout(r, 300));
    if (document.body.textContent?.includes("e1 Lambat")) throw Error("Stale entity results");
    result.textContent = "passed";
  } catch (error) { result.textContent = stage + ": " + String(error); }
})();
