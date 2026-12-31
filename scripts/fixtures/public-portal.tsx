import React, { useState } from "react";
import { createRoot } from "react-dom/client";
import { FrontendOverview } from "../../src/pages/FrontendOverview";
import { PublicPortalEditor } from "../../src/components/PublicPortalEditor";
import { parsePublicPortal, projectPublicPortal, type PublicPortalContent } from "../../src/lib/publicPortalContent";
import "../../src/index.css";

const output = document.createElement("output"); output.id = "test-result"; output.textContent = "pending"; document.body.append(output);
let browserError = "";
window.addEventListener("error", event => { browserError = event.message; });
// Navigation assertions do not depend on scroll position; keep headless-browser scroll behavior out of this check.
window.scrollTo = (() => {}) as typeof window.scrollTo;
let available = true;
let submittedRequest: Record<string, unknown> | null = null;
const originalFetch = window.fetch.bind(window);
window.fetch = async (input, init) => {
  const url = String(input);
  if (url === "/api/public/marketplace/catalog") return Response.json({ products: [{ id: "public-product-1", name: "Buku Panduan", category: "Buku", price: 25000, image: "📘", available: true }] });
  if (url === "/api/public/marketplace/visits") return Response.json({ counted: true });
  if (url === "/api/public/marketplace/order-requests") {
    submittedRequest = JSON.parse(String(init?.body || "{}"));
    return Response.json({ requestId: "public-request-1", replayed: false }, { status: 201 });
  }
  if (url !== "/api/public/portal") return originalFetch(input, init);
  if (!available) return Response.json({ content: null });
  return Response.json(projectPublicPortal({ orgInfo: { schoolName: "Pesantren Uji", email: "public@example.invalid" },
    publicPortal: { published: true, heroTitle: "Judul Uji", heroAccent: "Portal", showContact: true,
      programs: { academic: { visible: false }, tahfidz: { title: "Tahfidz Uji" }, marketplace: { visible: true } } } }));
};
function Editor() {
  const [value, setValue] = useState<PublicPortalContent>(() => parsePublicPortal(null));
  return <><PublicPortalEditor value={value} onChange={setValue} /><output id="editor-title">{value.heroTitle}</output></>;
}
const root = createRoot(document.getElementById("root")!);
const render = (key: string) => root.render(<FrontendOverview key={key} branding={{ schoolName: "Bawaan", logoUrl: "" }} onLoginClick={() => {}} />);
const wait = async (fn: () => boolean, phase = "condition") => {
  for (let n = 0; n < 100; n++) { if (fn()) return; await new Promise(r => setTimeout(r, 50)); }
  const active = document.querySelector<HTMLButtonElement>('nav button[aria-current="page"]')?.textContent?.trim() || "none";
  throw Error(`Timeout at ${phase} (active navigation: ${active}; browser error: ${browserError || "none"}): ${document.body.textContent?.slice(0, 300)}`);
};
const openPublicNavigation = async () => {
  const menu = document.querySelector<HTMLButtonElement>(".erp-public-menu");
  if (menu && getComputedStyle(menu).display !== "none" && menu.getAttribute("aria-expanded") !== "true") {
    menu.click();
    await wait(() => document.querySelector<HTMLButtonElement>(".erp-public-menu")?.getAttribute("aria-expanded") === "true"
      && document.querySelector("nav.erp-public-nav")?.classList.contains("is-open") === true, "mobile navigation open");
  }
};
(async () => {
  try {
    render("published");
    await wait(() => document.body.textContent?.includes("Judul Uji Portal") === true, "published portal content");
    if (!document.body.textContent?.includes("Tahfidz Uji") || !document.body.textContent?.includes("public@example.invalid")
      || document.querySelector(".erp-public-program-grid")?.textContent?.includes("Informasi pembelajaran")) throw Error("Published content mismatch");
    await openPublicNavigation();
    const ppdb = [...document.querySelectorAll<HTMLButtonElement>("nav button")].find(b => b.textContent?.trim() === "PPDB");
    if (!ppdb) throw Error("PPDB navigation button not found");
    ppdb.click(); await wait(() => document.body.textContent?.includes("Pendaftaran Peserta Didik Baru") === true, "PPDB navigation");
    render("marketplace");
    await wait(() => document.querySelector<HTMLButtonElement>('nav button[aria-current="page"]')?.textContent?.trim() === "Beranda"
      && !document.body.textContent?.includes("Pendaftaran Peserta Didik Baru"), "Marketplace home route mounted");
    await openPublicNavigation();
    [...document.querySelectorAll<HTMLButtonElement>("nav button")].find(button => button.textContent?.trim() === "Toko")!.click();
    await wait(() => document.querySelector<HTMLButtonElement>('nav button[aria-current="page"]')?.textContent?.trim() === "Toko", "Marketplace route switch");
    await wait(() => document.body.textContent?.includes("Buku Panduan") === true, "Marketplace catalog render");
    [...document.querySelectorAll<HTMLButtonElement>("button")].find(button => button.textContent?.includes("Tambah ke permintaan"))!.click();
    const fill = (selector: string, value: string) => {
      const input = document.querySelector<HTMLInputElement>(selector)!;
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    };
    fill('input[autocomplete="name"]', "Wali Uji"); fill('input[autocomplete="tel"]', "081234567890");
    const consent = [...document.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')].at(-1);
    if (!consent) throw Error("Marketplace privacy consent checkbox not found");
    consent.click();
    await wait(() => {
      const submit = [...document.querySelectorAll<HTMLButtonElement>("button")].find(button => button.textContent?.includes("Kirim permintaan"));
      return !!submit && !submit.disabled;
    }, "Marketplace request form enabled");
    const submit = [...document.querySelectorAll<HTMLButtonElement>("button")].find(button => button.textContent?.includes("Kirim permintaan"));
    if (!submit) throw Error("Marketplace submit button not found");
    submit.click();
    await wait(() => document.body.textContent?.includes("Permintaan Anda sudah diterima") === true, "Marketplace request confirmation");
    if (!submittedRequest || (submittedRequest.items as Array<{ productId: string; quantity: number }>)[0]?.productId !== "public-product-1")
      throw Error("Public Marketplace order request payload mismatch");
    if (submittedRequest.privacyConsent !== true) throw Error("Public Marketplace consent was not captured");
    available = false; render("fallback");
    await wait(() => document.body.textContent?.includes("Membangun Generasi Rabbani") === true, "unpublished portal fallback");
    if (document.body.textContent?.includes("public@example.invalid")) throw Error("Unpublished contact leaked");
    root.render(<Editor />);
    await wait(() => !!document.querySelector("#editor-title"), "public portal editor mount");
    const title = [...document.querySelectorAll("label")].find(l => l.textContent?.startsWith("Judul utama"))!.querySelector("input")!;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(title, "Judul Baru");
    title.dispatchEvent(new Event("input", { bubbles: true }));
    await wait(() => document.querySelector("#editor-title")?.textContent === "Judul Baru", "public portal editor update");
    output.textContent = "passed";
  } catch (error) { output.textContent = String(error); }
})();
