import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { ERPSectionNavigation } from "../../src/components/ERPSectionNavigation";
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

function Test() {
  const [result, setResult] = useState("pending");
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const desktop = document.querySelector("#desktop")!, mobile = document.querySelector("#mobile")!;
        const visible = (el: Element | null) => Boolean(el && el.getClientRects().length);
        if (!visible(desktop.querySelector(".erp-section-navigation")) || visible(desktop.querySelector("select"))) throw Error("desktop layout");
        if (!visible(mobile.querySelector("select")) || visible(mobile.querySelector(".erp-section-navigation"))) throw Error("mobile layout");
        (desktop.querySelectorAll("[data-erp-section-groups] button")[1] as HTMLButtonElement).click();
        (mobile.querySelectorAll("[data-erp-section-groups] button")[2] as HTMLButtonElement).click();
        window.setTimeout(() => {
          const ok = desktop.querySelector("[data-selected]")?.getAttribute("data-selected") === "journals"
            && mobile.querySelector("[data-selected]")?.getAttribute("data-selected") === "reports";
          setResult(ok ? "passed" : "selection failed");
        }, 100);
      } catch (error) { setResult(String(error)); }
    }, 300);
    return () => window.clearTimeout(timer);
  }, []);
  return <><Example width={900} name="desktop" /><Example width={350} name="mobile" /><output id="test-result">{result}</output></>;
}
createRoot(document.getElementById("root")!).render(<Test />);
