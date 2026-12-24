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

function SearchExample({ width, name }: { width: number; name: string }) {
  const [value, setValue] = useState("bills");
  const sections = [
    { id: "bills", label: "Daftar Tagihan", group: "Tagihan" },
    { id: "waiver", label: "Pembebasan Tagihan", group: "Tagihan" },
    { id: "cashier", label: "Loket Pembayaran", group: "Pembayaran" },
    { id: "aging", label: "Umur Tagihan", group: "Laporan" },
    { id: "discount", label: "Potongan dan Beasiswa", group: "Laporan" },
    { id: "statement", label: "Mutasi Santri", group: "Laporan" },
    { id: "settings", label: "Pengaturan", group: "Pengaturan" },
  ];
  return <div id={name} style={{ width }}><ERPSectionNavigation label="Bagian keuangan" items={sections} value={value} onChange={setValue}>
    <p data-selected={value}>{value}</p>
  </ERPSectionNavigation></div>;
}

function OverflowExample() {
  const [expanded, setExpanded] = useState(false);
  const [value, setValue] = useState("section-1");
  const shortGroups = ["Satu", "Dua", "Tiga", "Empat", "Lima"];
  const longGroups = [
    "Pendidikan akademik formal dan pembelajaran terpadu",
    "Pengelolaan asrama dan layanan harian santri",
    "Keuangan pesantren dan administrasi kelembagaan",
    "Kesehatan dan kesejahteraan warga pesantren",
    "Evaluasi program dan pelaporan manajemen",
  ];
  const items = (expanded ? longGroups : shortGroups).map((group, index) => ({
    id: `section-${index + 1}`,
    label: `Bagian ${index + 1}`,
    group,
  }));
  return <div id="overflow" style={{ width: 680 }}>
    <button type="button" data-expand-groups onClick={() => setExpanded(true)}>Tampilkan nama grup panjang</button>
    <ERPSectionNavigation label="Bagian uji meluap" items={items} value={value} onChange={setValue}>
      <p data-selected={value}>{value}</p>
    </ERPSectionNavigation>
  </div>;
}

function Test() {
  const [result, setResult] = useState("pending");
  useEffect(() => {
    const timer = window.setTimeout(async () => {
      try {
        const desktop = document.querySelector("#desktop")!, mobile = document.querySelector("#mobile")!;
        const medium = document.querySelector("#medium")!;
        const visible = (el: Element | null) => Boolean(el && el.getClientRects().length);
        const visibleSelect = (root: Element) => Array.from(root.querySelectorAll<HTMLSelectElement>("[data-erp-section-select]")).find(visible) || null;
        if (!visible(desktop.querySelector(".erp-section-navigation")) || visible(desktop.querySelector("select"))) throw Error("desktop layout");
        if (!visible(mobile.querySelector("select")) || visible(mobile.querySelector(".erp-section-navigation"))) throw Error("mobile layout");
        if (visible(medium.querySelector(".erp-section-navigation")) || !visible(visibleSelect(medium))
          || !visible(medium.querySelector("[data-erp-section-groups]")))
          throw Error("medium layout");
        if (visible(document.querySelector("#below-wide .erp-section-navigation"))
          || !visible(visibleSelect(document.querySelector("#below-wide")!))
          || !visible(document.querySelector("#wide .erp-section-navigation"))
          || visible(document.querySelector("#wide [data-erp-section-select]"))) throw Error("wide breakpoint");
        const mediumSelect = visibleSelect(medium)!;
        Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(mediumSelect, "periods");
        mediumSelect.dispatchEvent(new Event("change", { bubbles: true }));
        const mobileSelect = visibleSelect(mobile)!;
        const mobileGroup = mobile.querySelector<HTMLSelectElement>("[data-erp-group-select]")!;
        if (!mobileSelect || !visible(mobileGroup) || mobileGroup.options.length !== 3
          || mobileSelect.options.length !== 2 || visible(mobile.querySelector("[data-erp-section-groups]"))) throw Error("mobile grouped selector");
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
        const change = (select: HTMLSelectElement, value: string) => {
          Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(select, value);
          select.dispatchEvent(new Event("change", { bubbles: true }));
        };
        const pause = (milliseconds = 80) => new Promise(resolve => window.setTimeout(resolve, milliseconds));
        for (const root of [document.querySelector("#search-desktop")!, document.querySelector("#search-mobile")!]) {
          (Array.from(root.querySelectorAll("button")).find(button => button.textContent?.includes("Cari bagian")) as HTMLButtonElement).click();
          await pause();
          const input = root.querySelector<HTMLInputElement>('[role="combobox"]')!;
          if (!input || document.activeElement !== input) throw Error("search focus");
          const type = (text: string) => {
            Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, text);
            input.dispatchEvent(new Event("input", { bubbles: true }));
          };
          type("bagian tanpa izin");
          await pause();
          if (root.querySelectorAll('[role="option"]').length || !root.textContent?.includes("Tidak ada bagian yang cocok."))
            throw Error("search empty state");
          input.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
          await pause();
          if (root.querySelector('[role="combobox"]') || !root.contains(document.activeElement)) throw Error("search escape focus");
          (Array.from(root.querySelectorAll("button")).find(button => button.textContent?.includes("Cari bagian")) as HTMLButtonElement).click();
          await pause();
          const reopened = root.querySelector<HTMLInputElement>('[role="combobox"]')!;
          Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(reopened, "laporan");
          reopened.dispatchEvent(new Event("input", { bubbles: true }));
          await pause();
          if (root.querySelectorAll('[role="option"]').length !== 3) throw Error("search across groups");
          reopened.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
          await pause();
          reopened.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
          await pause();
          if (root.querySelector("[data-selected]")?.getAttribute("data-selected") !== "discount") throw Error("keyboard search selection");
          if (root.querySelector('[role="combobox"]')) throw Error("search did not close");
          const position = root.querySelector('[aria-label="Posisi bagian"]');
          const region = root.querySelector('[role="region"]');
          if (!position?.textContent?.includes("Laporan") || !position.textContent.includes("Potongan dan Beasiswa")
            || region?.getAttribute("aria-label") !== "Potongan dan Beasiswa" || document.activeElement !== region)
            throw Error("search destination and current location");
        }
        change(mobileSelect, "periods");
        await pause();
        change(mobileGroup, "Laporan");
        await pause();
        if (visibleSelect(mobile)?.value !== "reports") throw Error("mobile group selection");
        change(mobileGroup, "Buku & Rekonsiliasi");
        await pause();
        if (visibleSelect(mobile)?.value !== "journals") throw Error("mobile cross-group selection");
        change(mobileGroup, "Laporan");
        const overflow = document.querySelector("#overflow")!;
        const groupStrip = overflow.querySelector<HTMLElement>("[data-erp-section-groups]")!;
        if (overflow.querySelector('[aria-label="Gulir tab ke kanan"]')) throw Error("short groups should fit");
        (overflow.querySelector("[data-expand-groups]") as HTMLButtonElement).click();
        await pause();
        const rightArrow = overflow.querySelector<HTMLButtonElement>('[aria-label="Gulir tab ke kanan"]');
        if (!rightArrow) throw Error("overflow group scroll control missing after labels change");
        if (groupStrip.scrollWidth - groupStrip.clientWidth < 100) throw Error("long groups did not create enough overflow to test scrolling");
        rightArrow.click();
        await pause(500);
        if (groupStrip.scrollLeft <= 0)
          throw Error(`overflow group scroll control did not move the strip (${groupStrip.scrollLeft}/${groupStrip.scrollWidth - groupStrip.clientWidth})`);
        if (!overflow.querySelector('[aria-label="Gulir tab ke kiri"]'))
          throw Error(`left scroll control did not appear after moving ${groupStrip.scrollLeft}px`);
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
    <OverflowExample />
    <SearchExample width={900} name="search-desktop" /><SearchExample width={350} name="search-mobile" />
    <output id="test-result">{result}</output></>;
}
createRoot(document.getElementById("root")!).render(<Test />);
