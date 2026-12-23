import React from "react";
import { createRoot } from "react-dom/client";
import { RestrictedReleaseDisclosure } from "../../src/components/AccountingWorkspace";
import { supabase } from "../../src/utils/supabase";
import "../../src/index.css";

const result = document.createElement("output");
result.id = "test-result"; result.textContent = "pending"; document.body.append(result);
supabase.auth.getSession = async () => ({ data: { session: { access_token: "test", user: { id: "u" } } }, error: null }) as any;
const originalFetch = window.fetch.bind(window);
let changed = true, fail = true;
window.fetch = async (input, init) => {
  const url = String(input);
  if (!url.startsWith("/api/erp/accounting/restricted-releases")) return originalFetch(input, init);
  const q = new URL(url, location.origin).searchParams, offset = Number(q.get("offset"));
  if (offset !== 0 && offset !== 200) throw Error("Invalid offset");
  if (offset && fail) return Response.json({ error: "Koneksi uji gagal" }, { status: 503 });
  const indexes = offset ? [200] : Array.from({ length: 200 }, (_, i) => i);
  return Response.json({ revision: offset && changed ? "v2" : "v1", entriesCount: 201, allocationsCount: 201,
    nextOffset: offset ? null : 200,
    entries: indexes.map(i => ({ id: String(i), status: "approved", date: "2027-02-02", number: "J" + i,
      debit_line_no: 1, credit_line_no: 2, from_fund: "Terikat", to_fund: "Bebas", amount: "10" })),
    allocation_candidates: indexes.map(i => ({ journal_id: String(i), debit_line_no: 1, credit_line_no: 2, amount: "10" })) });
};
createRoot(document.getElementById("root")!).render(<RestrictedReleaseDisclosure entity="test" can={() => true} />);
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
    await wait(() => !!button("Tampilkan pengungkapan") && !button("Tampilkan pengungkapan")!.disabled);
    button("Tampilkan pengungkapan")!.click();
    await wait(() => !!button("Muat pengungkapan berikutnya"));
    if (button("Unduh Excel")) throw Error("Partial report export");
    button("Muat pengungkapan berikutnya")!.click();
    await wait(() => !!document.querySelector('[role="alert"]')?.textContent?.includes("Koneksi uji gagal"));
    fail = false; button("Muat pengungkapan berikutnya")!.click();
    await wait(() => !!document.querySelector('[role="alert"]')?.textContent?.includes("Data pengungkapan berubah"));
    if (button("Unduh Excel") || button("Muat pengungkapan berikutnya")) throw Error("Changed report retained");
    changed = false; button("Tampilkan pengungkapan")!.click();
    await wait(() => !!button("Muat pengungkapan berikutnya")); button("Muat pengungkapan berikutnya")!.click();
    await wait(() => !!button("Unduh Excel"));
    if (!document.body.textContent?.includes("J200") || !document.body.textContent.includes("2.010")) throw Error("Incomplete report");
    result.textContent = "passed";
  } catch (e) { result.textContent = String(e); }
})();
