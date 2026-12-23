import React, { useState } from "react";
import { createRoot } from "react-dom/client";
import { FixedAssetRollforward } from "../../src/components/AccountingWorkspace";
import { supabase } from "../../src/utils/supabase";
import "../../src/index.css";

const result = document.createElement("output");
result.id = "test-result"; result.textContent = "pending"; document.body.append(result);
supabase.auth.getSession = async () => ({ data: { session: { access_token: "test", user: { id: "u" } } }, error: null }) as any;
const originalFetch = window.fetch.bind(window);
let fail = true, changed = true, requests = 0;
let release: (() => void) | undefined;
const row = (id: string) => ({ id, code: id, name: "Aset " + id, bookValue: "100" });
window.fetch = async (input, init) => {
  const url = String(input);
  if (!url.startsWith("/api/erp/accounting/fixed-asset-rollforward")) return originalFetch(input, init);
  const q = new URL(url, location.origin).searchParams;
  if (q.get("entity") === "other") return Response.json({ rows: [row("OTHER")], nextCursor: null, revision: "v1" });
  if (!q.has("id")) return Response.json({ rows: [row("FIRST")], nextCursor: { code: "FIRST", id: "FIRST" }, revision: "v1" });
  if (q.get("code") !== "FIRST" || q.get("id") !== "FIRST") throw Error("Invalid cursor");
  requests++;
  if (fail) return Response.json({ error: "Koneksi uji gagal" }, { status: 503 });
  if (release === undefined && requests === 4) await new Promise<void>(resolve => { release = resolve; });
  return Response.json({ rows: [row("LAST")], nextCursor: null, revision: changed ? "v2" : "v1" });
};
function Fixture() {
  const [entity, setEntity] = useState("first");
  return <><button onClick={() => setEntity("other")}>Ganti badan</button><FixedAssetRollforward entity={entity} canExport /></>;
}
createRoot(document.getElementById("root")!).render(<Fixture />);
const button = (text: string) => Array.from(document.querySelectorAll("button")).find(b => b.textContent?.trim() === text);
const change = (el: HTMLInputElement, value: string) => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, value);
  el.dispatchEvent(new Event("input", { bubbles: true })); el.dispatchEvent(new Event("change", { bubbles: true }));
};
async function wait(check: () => boolean) {
  for (let n = 0; n < 160; n++) { if (check()) return; await new Promise(r => setTimeout(r, 50)); }
  throw Error("Timeout");
}
(async () => {
  try {
    await wait(() => !!document.querySelector('input[type="date"]'));
    const dates = document.querySelectorAll<HTMLInputElement>('input[type="date"]');
    change(dates[0], "2027-02-01"); change(dates[1], "2027-02-28");
    await wait(() => !!button("Tampilkan laporan") && !button("Tampilkan laporan")!.disabled);
    button("Tampilkan laporan")!.click();
    await wait(() => !!button("Muat aset berikutnya"));
    if (button("Unduh Excel")) throw Error("Partial report export");
    button("Muat aset berikutnya")!.click();
    await wait(() => !!document.querySelector('[role="alert"]')?.textContent?.includes("Koneksi uji gagal"));
    fail = false; button("Muat aset berikutnya")!.click();
    await wait(() => !!document.querySelector('[role="alert"]')?.textContent?.includes("Data laporan berubah"));
    if (button("Unduh Excel")) throw Error("Changed report export");
    changed = false; button("Muat aset berikutnya")!.click();
    await wait(() => !!button("Unduh Excel"));
    if (!document.body.textContent?.includes("Aset LAST") || requests !== 3) throw Error("Missing final page");
    button("Tampilkan laporan")!.click(); await wait(() => !!button("Muat aset berikutnya"));
    button("Muat aset berikutnya")!.click(); await wait(() => !!release);
    button("Ganti badan")!.click(); release!();
    await new Promise(r => setTimeout(r, 150));
    if (button("Unduh Excel") || document.body.textContent?.includes("Aset LAST")) throw Error("Stale page applied");
    button("Tampilkan laporan")!.click();
    await wait(() => !!document.body.textContent?.includes("Aset OTHER"));
    result.textContent = "passed";
  } catch (e) { result.textContent = String(e); }
})();
