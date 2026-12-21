import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { ERPSectionNavigation } from "../../src/components/ERPSectionNavigation";
import { ERPTabs } from "../../src/components/ERPDesignSystem";
import { ERPCategoryNavigation } from "../../src/components/ERPCategoryNavigation";
import "../../src/index.css";

const items = [
  { id: "accounts", label: "Bagan Akun", group: "Pengaturan" },
  { id: "periods", label: "Periode", group: "Pengaturan" },
  { id: "journals", label: "Jurnal", group: "Buku & Rekonsiliasi" },
  { id: "reports", label: "Laporan", group: "Laporan" },
];

function Example({ width, name }: { width: number; name: string }) {
  const [value, setValue] = useState("accounts");
  return <div id={name} style={{ width }}><ERPSectionNavigation label="Bagian uji" items={items} value={value} onChange={setValue}>
    <p data-selected={value}>{value}</p>
  </ERPSectionNavigation></div>;
}

function CompactExample({ width, name }: { width: number; name: string }) {
  const [value, setValue] = useState("accounts");
  return <div id={name} style={{ width }}><ERPTabs compactOnNarrow ariaLabel="Bagian ringkas" tabs={items} value={value} onChange={setValue} />
    <p data-selected={value}>{value}</p></div>;
}

function UngroupedExample({ width, name }: { width: number; name: string }) {
  const [value, setValue] = useState("accounts");
  const sections = items.map(({ id, label }) => ({ id, label }));
  return <div id={name} style={{ width }}><ERPSectionNavigation label="Kategori uji" items={sections} value={value} onChange={setValue}>
    <p data-selected={value}>{value}</p>
  </ERPSectionNavigation></div>;
}

function CategoryExample() {
  const [value, setValue] = useState("Gedung");
  return <div id="categories" className="@container"><ERPCategoryNavigation categories={["Gedung", "Kamar", "Kelas"]} value={value} onChange={setValue} />
    <p data-selected={value}>{value}</p></div>;
}

function Test() {
  const [result, setResult] = useState("pending");
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const desktop = document.querySelector("#desktop")!, mobile = document.querySelector("#mobile")!;
        const medium = document.querySelector("#medium")!;
        const visible = (el: Element | null) => Boolean(el && el.getClientRects().length);
        if (!visible(desktop.querySelector(".erp-section-navigation")) || visible(desktop.querySelector("select"))) throw Error("desktop layout");
        if (!visible(mobile.querySelector("select")) || visible(mobile.querySelector(".erp-section-navigation"))) throw Error("mobile layout");
        if (visible(medium.querySelector(".erp-section-navigation")) || !visible(medium.querySelector("[data-erp-section-select]"))
          || visible(medium.querySelector("[data-erp-group-select]")) || !visible(medium.querySelector("[data-erp-section-groups]")))
          throw Error("medium layout");
        if (visible(document.querySelector("#below-wide .erp-section-navigation"))
          || !visible(document.querySelector("#below-wide [data-erp-section-select]"))
          || !visible(document.querySelector("#wide .erp-section-navigation"))
          || visible(document.querySelector("#wide [data-erp-section-select]"))) throw Error("wide breakpoint");
        const mediumSelect = medium.querySelector("[data-erp-section-select]") as HTMLSelectElement;
        Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(mediumSelect, "periods");
        mediumSelect.dispatchEvent(new Event("change", { bubbles: true }));
        const groupSelect = mobile.querySelector("[data-erp-section-select]") as HTMLSelectElement;
        const mobileGroup = mobile.querySelector("[data-erp-group-select]") as HTMLSelectElement;
        if (!visible(groupSelect) || !visible(mobileGroup) || mobileGroup.options.length !== 3
          || groupSelect.options.length !== 2) throw Error("mobile grouped selector");
        const plainDesktop = document.querySelector("#plain-desktop")!, plainMobile = document.querySelector("#plain-mobile")!;
        if (!visible(plainDesktop.querySelector(".erp-section-navigation")) || visible(plainDesktop.querySelector("[data-erp-section-groups]"))) throw Error("plain desktop layout");
        if (!visible(plainMobile.querySelector("select")) || visible(plainMobile.querySelector(".erp-section-navigation"))) throw Error("plain mobile layout");
        const plainSelect = plainMobile.querySelector("select")!;
        Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(plainSelect, "periods");
        plainSelect.dispatchEvent(new Event("change", { bubbles: true }));
        const compactDesktop = document.querySelector("#compact-desktop")!, compactMobile = document.querySelector("#compact-mobile")!;
        if (visible(compactDesktop.querySelector("select")) || !visible(compactDesktop.querySelector(".erp-tabs"))) throw Error("compact desktop layout");
        if (!visible(compactMobile.querySelector("select")) || visible(compactMobile.querySelector(".erp-tabs"))) throw Error("compact mobile layout");
        const categories = document.querySelector("#categories")!;
        const categorySelect = categories.querySelector("select")!;
        const categoryNav = categories.querySelector("nav")!;
        if (window.innerWidth < 768) {
          if (!visible(categorySelect) || visible(categoryNav)) throw Error("category mobile layout");
          Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(categorySelect, "Kamar");
          categorySelect.dispatchEvent(new Event("change", { bubbles: true }));
        } else {
          if (visible(categorySelect) || !visible(categoryNav)) throw Error("category desktop layout");
          (categoryNav.querySelectorAll("button")[1] as HTMLButtonElement).click();
        }
        const select = compactMobile.querySelector("select")!;
        Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(select, "reports");
        select.dispatchEvent(new Event("change", { bubbles: true }));
        (desktop.querySelectorAll("[data-erp-section-groups] button")[1] as HTMLButtonElement).click();
        Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(mobileGroup, "Laporan");
        mobileGroup.dispatchEvent(new Event("change", { bubbles: true }));
        window.setTimeout(() => {
          const ok = desktop.querySelector("[data-selected]")?.getAttribute("data-selected") === "journals"
            && mobile.querySelector("[data-selected]")?.getAttribute("data-selected") === "reports"
            && medium.querySelector("[data-selected]")?.getAttribute("data-selected") === "periods"
            && compactMobile.querySelector("[data-selected]")?.getAttribute("data-selected") === "reports"
            && plainMobile.querySelector("[data-selected]")?.getAttribute("data-selected") === "periods"
            && categories.querySelector("[data-selected]")?.getAttribute("data-selected") === "Kamar";
          setResult(ok ? "passed" : "selection failed");
        }, 100);
      } catch (error) { setResult(String(error)); }
    }, 300);
    return () => window.clearTimeout(timer);
  }, []);
  return <><Example width={900} name="desktop" /><Example width={896} name="wide" /><Example width={895} name="below-wide" />
    <Example width={760} name="medium" /><Example width={350} name="mobile" />
    <CompactExample width={900} name="compact-desktop" /><CompactExample width={350} name="compact-mobile" />
    <UngroupedExample width={900} name="plain-desktop" /><UngroupedExample width={350} name="plain-mobile" />
    <CategoryExample />
    <output id="test-result">{result}</output></>;
}
createRoot(document.getElementById("root")!).render(<Test />);
