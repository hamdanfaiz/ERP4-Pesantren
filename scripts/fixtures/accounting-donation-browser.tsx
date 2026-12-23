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
let fail = true, olderReads = 0;
const at = "2026-06-01T05:00:00.123456+00:00";
const receipt = (id: string, number: string, received_at: string) => ({
  id, receipt_number: number, received_at, campaign_id: "c", payment_method: "cash",
  fund_type: "zakat", status: "confirmed", linked: false, amount: "1000.00",
});
window.fetch = async (input, init) => {
  const url = String(input);
  if (!url.startsWith("/api/erp/accounting/")) return originalFetch(input, init);
  const parsed = new URL(url, location.origin);
  if (parsed.pathname.endsWith("/snapshot")) return Response.json({
    entities: [{ id: "e", name: "Badan Uji" }], periods: [], units: [], accounts: [], funds: [],
    journals: [], trialBalance: [], dimensions: [],
  });
  if (!parsed.pathname.endsWith("/donations")) throw Error("Unexpected request");
  const common = { campaigns: [{ id: "c", name: "Kampanye Uji", fundType: "zakat" }],
    rules: [{ id: "r", campaign_id: "c", payment_method: "cash", effective_on: "2026-01-01", status: "approved", version: 1 }] };
  if (!parsed.searchParams.has("id")) return Response.json({ ...common,
    receipts: [receipt("new", "BARU", at)], nextCursor: { at, id: "new" } });
  if (parsed.searchParams.get("at") !== at || parsed.searchParams.get("id") !== "new") throw Error("Invalid cursor");
  olderReads++;
  if (fail) return Response.json({ error: "Koneksi uji gagal" }, { status: 503 });
  return Response.json({ ...common, receipts: [receipt("old", "LAMA", "2026-05-01T05:00:00Z")], nextCursor: null });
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
  throw Error("Timeout " + stage);
};
const button = (text: string) => Array.from(document.querySelectorAll("button")).find(b => b.textContent?.trim() === text && b.getClientRects().length);
const change = (el: HTMLInputElement | HTMLSelectElement, value: string) => {
  const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, value);
  el.dispatchEvent(new Event("input", { bubbles: true })); el.dispatchEvent(new Event("change", { bubbles: true }));
};
(async () => {
  try {
    await wait(() => !!document.querySelector('select[aria-label="Pilih badan hukum"] option[value="e"]'));
    stage = "navigation"; button("Cari bagian")!.click();
    await wait(() => !!document.querySelector('input[role="combobox"]'));
    change(document.querySelector('input[role="combobox"]')!, "Jurnal Donasi");
    const option = () => Array.from(document.querySelectorAll('[role="option"]')).find(o => o.firstElementChild?.textContent === "Jurnal Donasi");
    await wait(() => !!option()); (option() as HTMLElement).click();
    stage = "first page"; await wait(() => !!button("Muat penerimaan lebih lama"));
    change(document.querySelector('select[aria-label="Aturan disetujui"]')!, "r");
    await wait(() => !!document.querySelector('select[aria-label="Penerimaan donasi"] option[value="new"]'));
    stage = "error"; button("Muat penerimaan lebih lama")!.click();
    await wait(() => !!document.querySelector('[role="alert"]')?.textContent?.includes("Koneksi uji gagal"));
    stage = "retry"; fail = false; button("Muat penerimaan lebih lama")!.click();
    await wait(() => !!document.querySelector('select[aria-label="Penerimaan donasi"] option[value="old"]'));
    if (olderReads !== 2 || button("Muat penerimaan lebih lama")) throw Error("Invalid pagination");
    change(document.querySelector('select[aria-label="Penerimaan donasi"]')!, "old");
    await wait(() => !button("Buat rancangan jurnal")?.disabled);
    stage = "plan"; button("Tinjau usulan jurnal donasi")!.click();
    await wait(() => !!document.body.textContent?.includes("LAMA"));
    result.textContent = "passed";
  } catch (error) { result.textContent = stage + ": " + String(error); }
})();
