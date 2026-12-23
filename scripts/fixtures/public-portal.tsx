import React, { useState } from "react";
import { createRoot } from "react-dom/client";
import { FrontendOverview } from "../../src/pages/FrontendOverview";
import { PublicPortalEditor } from "../../src/components/PublicPortalEditor";
import { parsePublicPortal, projectPublicPortal, type PublicPortalContent } from "../../src/lib/publicPortalContent";
import "../../src/index.css";

const output = document.createElement("output"); output.id = "test-result"; output.textContent = "pending"; document.body.append(output);
let available = true;
const originalFetch = window.fetch.bind(window);
window.fetch = async (input, init) => {
  if (String(input) !== "/api/public/portal") return originalFetch(input, init);
  if (!available) return Response.json({}, { status: 404 });
  return Response.json(projectPublicPortal({ orgInfo: { schoolName: "Pesantren Uji", email: "public@example.invalid" },
    publicPortal: { published: true, heroTitle: "Judul Uji", heroAccent: "Portal", showContact: true,
      programs: { academic: { visible: false }, tahfidz: { title: "Tahfidz Uji" } } } }));
};
function Editor() {
  const [value, setValue] = useState<PublicPortalContent>(() => parsePublicPortal(null));
  return <><PublicPortalEditor value={value} onChange={setValue} /><output id="editor-title">{value.heroTitle}</output></>;
}
const root = createRoot(document.getElementById("root")!);
const render = (key: string) => root.render(<FrontendOverview key={key} branding={{ schoolName: "Bawaan", logoUrl: "" }} onLoginClick={() => {}} />);
const wait = async (fn: () => boolean) => {
  for (let n = 0; n < 100; n++) { if (fn()) return; await new Promise(r => setTimeout(r, 50)); }
  throw Error("Timeout: " + document.body.textContent?.slice(0, 300));
};
(async () => {
  try {
    render("published");
    await wait(() => document.body.textContent?.includes("Judul Uji Portal") === true);
    if (!document.body.textContent?.includes("Tahfidz Uji") || !document.body.textContent?.includes("public@example.invalid")
      || document.querySelector(".erp-public-program-grid")?.textContent?.includes("Informasi pembelajaran")) throw Error("Published content mismatch");
    const ppdb = [...document.querySelectorAll<HTMLButtonElement>("nav button")].find(b => b.textContent === "PPDB")!;
    ppdb.click(); await wait(() => document.body.textContent?.includes("Pendaftaran Peserta Didik Baru") === true);
    available = false; render("fallback");
    await wait(() => document.body.textContent?.includes("Membangun Generasi Rabbani") === true);
    if (document.body.textContent?.includes("public@example.invalid")) throw Error("Unpublished contact leaked");
    root.render(<Editor />);
    await wait(() => !!document.querySelector("#editor-title"));
    const title = [...document.querySelectorAll("label")].find(l => l.textContent?.startsWith("Judul utama"))!.querySelector("input")!;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(title, "Judul Baru");
    title.dispatchEvent(new Event("input", { bubbles: true }));
    await wait(() => document.querySelector("#editor-title")?.textContent === "Judul Baru");
    output.textContent = "passed";
  } catch (error) { output.textContent = String(error); }
})();
