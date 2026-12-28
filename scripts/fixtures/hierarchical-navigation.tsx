import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { ERPSectionNavigation } from "../../src/components/ERPSectionNavigation";
import { ERPTabs } from "../../src/components/ERPDesignSystem";
import { ERPCategoryNavigation } from "../../src/components/ERPCategoryNavigation";
import { accountingGroup } from "../../src/lib/accountingNavigation";
import { buildFinanceNavigationSections } from "../../src/lib/financeNavigation";
import { INTELLIGENCE_TAB_GROUPS, INTELLIGENCE_TABS } from "../../src/lib/intelligenceNavigation";
import "../../src/index.css";

const items = [
  { id: "accounts", label: "Bagan Akun", group: "Pengaturan" },
  { id: "periods", label: "Periode", group: "Pengaturan" },
  { id: "journals", label: "Jurnal", group: "Buku & Rekonsiliasi" },
  { id: "reports", label: "Laporan", group: "Laporan" },
];

const accountingItems = [
  ["masters", "Bagan Akun"], ["entities", "Badan Hukum"], ["periods", "Periode Fiskal"],
  ["funds-master", "Dana"], ["dimensions-master", "Pusat Biaya & Proyek"], ["unit-links", "Relasi Unit"],
  ["journals", "Jurnal"], ["balance", "Neraca Saldo"], ["ledger", "Buku Besar"], ["reports", "Laporan Keuangan"],
  ["bank", "Pencocokan Bank"], ["dimensions", "Laporan Pusat Biaya & Proyek"], ["consolidation", "Konsolidasi"],
  ["presentation", "Penyajian PSAK 118"], ["tax", "Perpajakan"], ["payroll", "Penggajian"],
  ["payables", "Utang Pemasok"], ["funds", "Penggunaan Dana"], ["assets", "Aset Tetap"], ["budget", "RKAT vs Buku Besar"],
  ["expenses", "Jurnal Pengeluaran"], ["inventory", "Persediaan Sarana"], ["cooperative", "Jurnal Koperasi"],
  ["spp", "Pratinjau SPP"], ["savings", "Tabungan Santri"], ["donations", "Jurnal Donasi"],
].map(([id, label]) => ({ id, label, group: accountingGroup(id) }));

function AccountingExample({ width, name }: { width: number; name: string }) {
  const [value, setValue] = useState("masters");
  return <div id={name} style={{ width }}><ERPSectionNavigation label="Bagian Akuntansi" items={accountingItems} value={value} onChange={setValue}>
    <p data-selected={value}>{value}</p>
  </ERPSectionNavigation></div>;
}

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
  const sections = buildFinanceNavigationSections({
    financeTabs: [
      { id: "gateway", label: "Gateway Pembayaran" }, { id: "bills", label: "Tagihan" },
      { id: "expenses", label: "Pengeluaran" }, { id: "ledger", label: "Buku Besar" },
    ],
    billSections: [
      { id: "bills", label: "Daftar Tagihan" }, { id: "cashier", label: "Loket Pembayaran" },
      { id: "waivers", label: "Pembebasan Tagihan" }, { id: "aging", label: "Laporan Umur Tagihan" },
      { id: "discounts", label: "Laporan Potongan dan Beasiswa" },
      { id: "student-statement", label: "Mutasi Tagihan per Santri" },
      { id: "reminders", label: "Pengingat Tagihan" },
    ],
    canShowCollections: true,
    isAdmin: true,
  });
  return <div id={name} style={{ width }}><ERPSectionNavigation label="Bagian keuangan" items={sections} value={value} onChange={setValue}>
    <p data-selected={value}>{value}</p>
  </ERPSectionNavigation></div>;
}

function IntelligenceExample({ width, name }: { width: number; name: string }) {
  const [value, setValue] = useState("executive");
  return <div id={name} style={{ width }}><ERPSectionNavigation label="Bagian pusat data analitik"
    items={INTELLIGENCE_TABS.map((tab) => ({ ...tab, group: Object.entries(INTELLIGENCE_TAB_GROUPS).find(([, ids]) => ids.includes(tab.id))?.[0] }))}
    value={value} onChange={setValue}><p data-selected={value}>{value}</p></ERPSectionNavigation></div>;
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
        const change = (select: HTMLSelectElement, value: string) => {
          Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(select, value);
          select.dispatchEvent(new Event("change", { bubbles: true }));
        };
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
        const accountingMobile = document.querySelector("#accounting-mobile")!;
        const accountingGroupSelect = accountingMobile.querySelector<HTMLSelectElement>("[data-erp-group-select]")!;
        const accountingSectionSelect = accountingMobile.querySelector<HTMLSelectElement>("[data-erp-section-select]")!;
        const optionLabels = (select: HTMLSelectElement) => Array.from(select.options, option => option.textContent || "");
        if (!visible(accountingGroupSelect) || optionLabels(accountingGroupSelect).join("|") !==
          "Pengaturan|Buku & Rekonsiliasi|Laporan|Pengelolaan|Jurnal Lintas Modul")
          throw Error("Accounting mobile group navigation");
        if (optionLabels(accountingSectionSelect).length !== 6 || accountingItems.length !== 26)
          throw Error("Accounting settings category should expose the six configured sections");
        change(accountingGroupSelect, "Laporan");
        await new Promise(resolve => window.setTimeout(resolve, 80));
        if (optionLabels(accountingSectionSelect).join("|") !==
          "Laporan Keuangan|Laporan Pusat Biaya & Proyek|Konsolidasi|Penyajian PSAK 118|Penggunaan Dana")
          throw Error("Accounting mobile reporting sections");
        change(accountingGroupSelect, "Jurnal Lintas Modul");
        await new Promise(resolve => window.setTimeout(resolve, 80));
        if (optionLabels(accountingSectionSelect).length !== 6 || accountingSectionSelect.scrollWidth > accountingMobile.clientWidth + 1)
          throw Error("Accounting mobile cross-module navigation overflow");
        const accountingDesktop = document.querySelector("#accounting-desktop")!;
        const accountingCategories = accountingDesktop.querySelector("nav[aria-label='Bagian Akuntansi — kategori']");
        if (!visible(accountingCategories) || accountingCategories?.querySelectorAll("button").length !== 6
          || visible(accountingDesktop.querySelector("[data-erp-section-select]")))
          throw Error("Accounting desktop grouped categories");
        const insightDesktop = document.querySelector("#insights-desktop")!;
        const insightMobile = document.querySelector("#insights-mobile")!;
        const insightMobileGroup = insightMobile.querySelector<HTMLSelectElement>("[data-erp-group-select]")!;
        const insightText = () => insightDesktop.textContent || "";
        const insightDesktopNav = insightDesktop.querySelector("nav[aria-label='Bagian pusat data analitik — kategori']");
        const insightGroupLabels = optionLabels(insightMobileGroup).join("|");
        const insightLayout = {
          desktopNav: visible(insightDesktopNav),
          desktopSelect: visible(insightDesktop.querySelector("[data-erp-group-select]")),
          mobileGroup: visible(insightMobileGroup),
          groups: insightGroupLabels,
        };
        if (!insightLayout.desktopNav || insightLayout.desktopSelect || !insightLayout.mobileGroup
          || insightGroupLabels !== "Ringkasan|Analisis|Data & Dokumen")
          throw Error(`Intelligence navigation desktop/mobile layout ${JSON.stringify(insightLayout)}`);
        if (/12,430,900|420GB|Rp 1\.2B|Keyakinan 92%|14 bulan|450 rb percakapan/.test(insightText()))
          throw Error("Fabricated analytics were rendered");
        const insightAnalysis = Array.from(insightDesktop.querySelectorAll("[data-erp-section-groups] button"))
          .find(button => button.textContent?.includes("Analisis")) as HTMLButtonElement | undefined;
        if (!insightAnalysis) throw Error("Intelligence analysis group missing");
        insightAnalysis.click();
        await new Promise(resolve => window.setTimeout(resolve, 80));
        if (insightDesktop.querySelector("[data-selected]")?.getAttribute("data-selected") !== "predictive")
          throw Error("Active intelligence navigation did not select a section in the chosen group");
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
        const pause = (milliseconds = 80) => new Promise(resolve => window.setTimeout(resolve, milliseconds));
        for (const root of [document.querySelector("#search-desktop")!, document.querySelector("#search-mobile")!]) {
          if (root.id === "search-mobile") {
            const group = root.querySelector<HTMLSelectElement>("[data-erp-group-select]")!;
            const section = root.querySelector<HTMLSelectElement>("[data-erp-section-select]")!;
            const optionLabels = (select: HTMLSelectElement) => Array.from(select.options, option => option.textContent || "");
            if (optionLabels(group).join("|") !== "Tagihan|Pembayaran|Pengeluaran|Buku & Rekonsiliasi|Laporan|Pengaturan"
              || optionLabels(section).join("|") !== "Daftar Tagihan|Pembebasan Tagihan|Pengingat Tagihan")
              throw Error("Finance mobile group and billing categories");
            change(group, "Laporan");
            await pause();
            if (optionLabels(section).join("|") !== "Laporan Umur Tagihan|Laporan Potongan dan Beasiswa|Mutasi Tagihan per Santri|Laporan Penerimaan")
              throw Error("Finance mobile report categories");
            change(group, "Pembayaran");
            await pause();
            if (optionLabels(section).join("|") !== "Loket Pembayaran")
              throw Error("Finance manual payment categories stay available while the gateway is excluded");
            change(group, "Tagihan");
            await pause();
          }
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
          if (root.querySelectorAll('[role="option"]').length !== 4) throw Error("search across groups");
          reopened.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
          await pause();
          reopened.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
          await pause();
          if (root.querySelector("[data-selected]")?.getAttribute("data-selected") !== "discounts") throw Error("keyboard search selection");
          if (root.querySelector('[role="combobox"]')) throw Error("search did not close");
          const position = root.querySelector('[aria-label="Posisi bagian"]');
          const region = root.querySelector('[role="region"]');
          if (!position?.textContent?.includes("Laporan") || !position.textContent.includes("Laporan Potongan dan Beasiswa")
            || region?.getAttribute("aria-label") !== "Laporan Potongan dan Beasiswa" || document.activeElement !== region)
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
    <AccountingExample width={900} name="accounting-desktop" /><AccountingExample width={350} name="accounting-mobile" />
    <CompactExample width={900} name="compact-desktop" /><CompactExample width={350} name="compact-mobile" />
    <UngroupedExample width={900} name="plain-desktop" /><UngroupedExample width={350} name="plain-mobile" />
    <CategoryExample />
    <OverflowExample />
    <IntelligenceExample width={1040} name="insights-desktop" /><IntelligenceExample width={350} name="insights-mobile" />
    <SearchExample width={900} name="search-desktop" /><SearchExample width={350} name="search-mobile" />
    <output id="test-result">{result}</output></>;
}
createRoot(document.getElementById("root")!).render(<Test />);
