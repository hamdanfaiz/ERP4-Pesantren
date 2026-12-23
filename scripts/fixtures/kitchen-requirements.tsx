import React from "react";
import { createRoot } from "react-dom/client";
import { GaKitchenWorkspace } from "../../src/components/GaKitchenWorkspace";
import { AuthContext } from "../../src/contexts/AuthContext";
import { supabase } from "../../src/utils/supabase";
import { addKitchenDays, kitchenToday } from "../../src/lib/kitchenMaterialRequirements";
import "../../src/index.css";

const result = document.createElement("output");
result.id = "test-result"; result.textContent = "pending"; document.body.append(result);
supabase.auth.getSession = async () => ({ data: { session: { access_token: "test", user: { id: "test" } } }, error: null }) as any;
const today = kitchenToday();
let reads = 0;
const originalFetch = window.fetch.bind(window);
window.fetch = async (input, init) => {
  if (String(input) !== "/api/ga/kitchen") return originalFetch(input, init);
  reads++;
  return Response.json({
    inventory: [{ id: "rice", item_code: "B1", name: "Beras", unit: "kg", quantity: reads === 1 ? 10 : 20 }],
    recipes: [{ id: "a", name: "Menu A", yield_portions: 2, allergens: ["egg"], allergen_reviewed: true },
      { id: "b", name: "Menu B", yield_portions: 4, allergens: [], allergen_reviewed: false }],
    ingredients: [{ recipe_id: "a", item_id: "rice", quantity: 3 }, { recipe_id: "b", item_id: "rice", quantity: 5 }],
    plans: [
      { id: "p1", recipe_id: "a", planned_on: today, meal: "lunch", portions: 3, status: "planned" },
      { id: "p2", recipe_id: "b", planned_on: addKitchenDays(today, 1), meal: "dinner", portions: 4, status: "planned" },
      { id: "p3", recipe_id: "a", planned_on: today, meal: "lunch", portions: 2, status: "produced" },
    ], categories: [], units: [], archivedInventory: [],
    productions: [{ planId: "p3", actualPortions: 1, items: [{ itemId: "rice", quantity: 2 }], reason: "Porsi berkurang" }],
  });
};
const user = { uid: "test", name: "Penguji", role: "Admin" as const, tenantId: "tenant", tenantName: "Uji", status: "active" };
createRoot(document.getElementById("root")!).render(<AuthContext.Provider value={{ user, role: "Admin", isAuthenticated: true, isLoading: false,
  login: async () => {}, logout: async () => {}, refreshProfile: async () => {}, changeInitialPassword: async () => {},
  completeGuardianInvitation: () => {}, beginGuardianRegistration: () => {}, completeGuardianRegistration: () => {}, completePasswordRecovery: () => {} }}>
  <GaKitchenWorkspace />
</AuthContext.Provider>);
const wait = async (test: () => boolean) => {
  for (let i = 0; i < 100; i++) { if (test()) return; await new Promise(resolve => setTimeout(resolve, 50)); }
  throw Error("Timeout: " + document.body.textContent?.slice(-500));
};
const text = () => document.body.textContent || "";
(async () => {
  try {
    await wait(() => !!document.querySelector("[data-erp-section-select]"));
    const group = document.querySelector<HTMLSelectElement>("[data-erp-group-select]")!;
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(group, "Laporan");
    group.dispatchEvent(new Event("change", { bubbles: true }));
    await wait(() => text().includes("Alergen · Telur"));
    if (!text().includes("Alergen · Belum ditinjau")) throw Error("Missing unreviewed allergen warning");
    [...document.querySelectorAll("button")].find(b => b.textContent === "Cetak")!.click();
    const menuFrame = document.querySelector<HTMLIFrameElement>('iframe[title="Pratinjau cetak"]');
    if (!menuFrame?.contentDocument?.body.textContent?.includes("Jadwal menu Kitchen")
      || !menuFrame.contentDocument.body.textContent.includes("Belum ditinjau")) throw Error("Invalid menu print preview");
    menuFrame.remove();
    const select = document.querySelector<HTMLSelectElement>("[data-erp-section-select]")!;
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(group, "Operasional");
    group.dispatchEvent(new Event("change", { bubbles: true }));
    await wait(() => !!select.querySelector('option[value="requirements"]'));
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(select, "requirements");
    select.dispatchEvent(new Event("change", { bubbles: true }));
    await wait(() => text().includes("Kurang 1 kg"));
    if (!text().includes("2 rencana · 1 bahan") || !text().includes("Kebutuhan 11 kg")) throw Error("Incorrect aggregate");
    const details = document.querySelector("details")!; details.open = true;
    if (!details.textContent?.includes("Menu A") || !details.textContent?.includes("Menu B")) throw Error("Missing plan detail");
    const excel = [...document.querySelectorAll("button")].find(b => b.textContent?.includes("Unduh Excel"));
    if (!excel || ![...document.querySelectorAll("button")].some(b => b.textContent === "Cetak")) throw Error("Missing export controls");
    let exported: Blob | null = null;
    const createUrl = URL.createObjectURL;
    const click = HTMLAnchorElement.prototype.click;
    URL.createObjectURL = (blob) => { exported = blob as Blob; return "blob:test"; };
    HTMLAnchorElement.prototype.click = () => {};
    try {
      excel.click();
      await wait(() => !!exported);
      const bytes = new Uint8Array(await (exported as unknown as Blob).arrayBuffer());
      if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) throw Error("Invalid Excel export");
      exported = null;
      const pdf = [...document.querySelectorAll("button")].find(b => b.textContent?.includes("Unduh PDF"))!;
      pdf.click();
      await wait(() => !!exported);
      const pdfBytes = new Uint8Array(await (exported as unknown as Blob).arrayBuffer());
      if (String.fromCharCode(...pdfBytes.slice(0, 4)) !== "%PDF") throw Error("Invalid PDF export");
    } finally { URL.createObjectURL = createUrl; HTMLAnchorElement.prototype.click = click; }
    [...document.querySelectorAll("button")].find(b => b.textContent === "Cetak")!.click();
    const printFrame = document.querySelector<HTMLIFrameElement>('iframe[title="Pratinjau cetak"]');
    if (!printFrame?.contentDocument?.body.textContent?.includes("Daftar kekurangan bahan Kitchen")
      || !printFrame.contentDocument.body.textContent.includes("Beras")) throw Error("Invalid print preview");
    printFrame.remove();
    const refresh = [...document.querySelectorAll("button")].find(b => b.textContent?.includes("Muat ulang stok"))!;
    refresh.click();
    await wait(() => text().includes("Stok mencukupi"));
    if (reads !== 2) throw Error("Unexpected refresh count");
    await wait(() => text().includes("Tidak ada kekurangan bahan untuk dicetak."));
    const scope = [...document.querySelectorAll("select")].find(s => !!s.querySelector('option[value="all"]'))!;
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(scope, "all");
    scope.dispatchEvent(new Event("change", { bubbles: true }));
    await wait(() => [...document.querySelectorAll("button")].some(b => b.textContent?.includes("Unduh PDF")));
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(group, "Laporan");
    group.dispatchEvent(new Event("change", { bubbles: true }));
    await wait(() => !!select.querySelector('option[value="production-report"]'));
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(select, "production-report");
    select.dispatchEvent(new Event("change", { bubbles: true }));
    await wait(() => text().includes("Porsi berkurang"));
    if (!text().includes("Porsi rencana 2 · aktual 1") || !text().includes("-1")) throw Error("Missing actual production variance");
    [...document.querySelectorAll("button")].find(b => b.textContent === "Cetak")!.click();
    const productionFrame = document.querySelector<HTMLIFrameElement>('iframe[title="Pratinjau cetak"]');
    if (!productionFrame?.contentDocument?.body.textContent?.includes("Laporan pemakaian bahan Kitchen")
      || !productionFrame.contentDocument.body.textContent.includes("Porsi berkurang")) throw Error("Invalid production print preview");
    productionFrame.remove();
    result.textContent = "passed";
  } catch (e) { result.textContent = String(e); }
  finally {
    await fetch("/__kitchen_report_test_result", { method: "POST", body: result.textContent || "missing" });
  }
})();
