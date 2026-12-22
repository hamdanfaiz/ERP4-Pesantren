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
    recipes: [{ id: "a", name: "Menu A", yield_portions: 2 }, { id: "b", name: "Menu B", yield_portions: 4 }],
    ingredients: [{ recipe_id: "a", item_id: "rice", quantity: 3 }, { recipe_id: "b", item_id: "rice", quantity: 5 }],
    plans: [
      { id: "p1", recipe_id: "a", planned_on: today, meal: "lunch", portions: 3, status: "planned" },
      { id: "p2", recipe_id: "b", planned_on: addKitchenDays(today, 1), meal: "dinner", portions: 4, status: "planned" },
      { id: "p3", recipe_id: "a", planned_on: today, meal: "lunch", portions: 2, status: "produced" },
    ], categories: [], units: [],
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
    const select = document.querySelector<HTMLSelectElement>("[data-erp-section-select]")!;
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(select, "requirements");
    select.dispatchEvent(new Event("change", { bubbles: true }));
    await wait(() => text().includes("Kurang 1 kg"));
    if (!text().includes("2 rencana · 1 bahan") || !text().includes("Kebutuhan 11 kg")) throw Error("Incorrect aggregate");
    const details = document.querySelector("details")!; details.open = true;
    if (!details.textContent?.includes("Menu A") || !details.textContent?.includes("Menu B")) throw Error("Missing plan detail");
    const refresh = [...document.querySelectorAll("button")].find(b => b.textContent?.includes("Muat ulang stok"))!;
    refresh.click();
    await wait(() => text().includes("Stok mencukupi"));
    if (reads !== 2) throw Error("Unexpected refresh count");
    result.textContent = "passed";
  } catch (e) { result.textContent = String(e); }
})();
