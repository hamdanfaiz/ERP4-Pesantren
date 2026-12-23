import React, { useState } from "react";
import { createRoot } from "react-dom/client";
import { RestrictedFundReport } from "../../src/components/AccountingWorkspace";
import { supabase } from "../../src/utils/supabase";
import "../../src/index.css";

const result = document.createElement("output");
result.id = "test-result"; result.textContent = "pending"; document.body.append(result);
supabase.auth.getSession = async () => ({ data: { session: { access_token: "test", user: { id: "u" } } }, error: null }) as any;
const originalFetch = window.fetch.bind(window);
let fail = true, changed = true, requests = 0;
let release: (() => void) | undefined;
const row = (code: string) => ({ rule_id: code, fund_code: "D", fund_name: "Dana " + code, account_code: "A", spent: "10" });
window.fetch = async (input, init) => {
  const url = String(input);
  if (!url.startsWith("/api/erp/accounting/restricted-fund-report")) return originalFetch(input, init);
  const q = new URL(url, location.origin).searchParams;
  if (q.get("entity") === "other") return Response.json({ rows: [row("OTHER")], nextOffset: null, revision: "v1" });
  if (!q.has("offset")) return Response.json({ rows: [row("FIRST")], nextOffset: 200, revision: "v1" });
  if (q.get("offset") !== "200") throw Error("Invalid offset");
  requests++;
  if (fail) return Response.json({ error: "Koneksi uji gagal" }, { status: 503 });
  if (requests === 4) await new Promise<void>(resolve => { release = resolve; });
  return Response.json({ rows: [row("LAST")], nextOffset: null, revision: changed ? "v2" : "v1" });
};
function Fixture() {
  const [entity, setEntity] = useState("first");
  return <><button onClick={() => setEntity("other")}>Ganti badan</button><RestrictedFundReport entity={entity} canExport /></>;
}
createRoot(document.getElementById("root")!).render(<Fixture />);
const button = (text: string) => Array.from(document.querySelectorAll("button")).find(b => b.textContent?.trim() === text);
async function wait(check: () => boolean) {
  for (let n = 0; n < 160; n++) { if (check()) return; await new Promise(r => setTimeout(r, 50)); }
  throw Error("Timeout");
}
(async () => {
  try {
    await wait(() => !!document.querySelector('input[type="date"]'));
    const el = document.querySelector<HTMLInputElement>('input[type="date"]')!;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, "2027-12-31");
    el.dispatchEvent(new Event("input", { bubbles: true })); el.dispatchEvent(new Event("change", { bubbles: true }));
    await wait(() => !!button("Tampilkan laporan") && !button("Tampilkan laporan")!.disabled);
    button("Tampilkan laporan")!.click(); await wait(() => !!button("Muat baris berikutnya"));
    if (button("Unduh Excel")) throw Error("Partial report export");
    button("Muat baris berikutnya")!.click();
    await wait(() => !!document.querySelector('[role="alert"]')?.textContent?.includes("Koneksi uji gagal"));
    fail = false; button("Muat baris berikutnya")!.click();
    await wait(() => !!document.querySelector('[role="alert"]')?.textContent?.includes("Data laporan berubah"));
    if (button("Unduh Excel")) throw Error("Changed report export");
    changed = false; button("Muat baris berikutnya")!.click(); await wait(() => !!button("Unduh Excel"));
    if (!document.body.textContent?.includes("Dana LAST") || requests !== 3) throw Error("Missing final page");
    button("Tampilkan laporan")!.click(); await wait(() => !!button("Muat baris berikutnya"));
    button("Muat baris berikutnya")!.click(); await wait(() => !!release);
    button("Ganti badan")!.click(); release!(); await new Promise(r => setTimeout(r, 150));
    if (button("Unduh Excel") || document.body.textContent?.includes("Dana LAST")) throw Error("Stale page applied");
    button("Tampilkan laporan")!.click(); await wait(() => !!document.body.textContent?.includes("Dana OTHER"));
    result.textContent = "passed";
  } catch (e) { result.textContent = String(e); }
})();
