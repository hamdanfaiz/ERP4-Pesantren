import React, { useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { CardSheets, cardStyles, PrintableCardFace, printCardGrid } from "../../src/components/PrintableCardsDialog";
import { DEFAULT_CARD_PRINT_SHEET, type CardPrintSheet } from "../../src/lib/cardPrintSheet";
import type { PrintableCard } from "../../src/lib/printableCard";

const cards: PrintableCard[] = Array.from({ length: 9 }, (_, i) => ({
  kind: i % 2 ? "alumni" : "student", name: `Santri Uji ${i + 1}`, number: String(i + 1),
}));
function Fixture() {
  const grid = useRef<HTMLDivElement>(null);
  const [layout, setLayout] = useState<CardPrintSheet>(DEFAULT_CARD_PRINT_SHEET);
  return <>
    <style>{cardStyles}</style>
    <button onClick={() => setLayout({ paper: "Letter", marginMm: 30, gapMm: 15 })}>Letter</button>
    <button onClick={() => {
      if (!grid.current) throw new Error("Missing grid");
      printCardGrid(grid.current, layout);
      const frame = document.querySelector<HTMLIFrameElement>('iframe[title="Cetak kartu"]')!;
      const win = frame.contentWindow!;
      win.print = () => {
        const doc = frame.contentDocument!;
        const card = doc.querySelector<HTMLElement>(".erp-card")!;
        const rect = card.getBoundingClientRect();
        const css = doc.querySelector("style")!.textContent!;
        document.body.dataset.printDocument = doc.documentElement.outerHTML;
        document.body.dataset.result = JSON.stringify({
          sheets: doc.querySelectorAll(".erp-card-sheet").length,
          cards: doc.querySelectorAll(".erp-card").length,
          width: rect.width, height: rect.height,
          page: css.includes("size:letter portrait;margin:30mm"),
          breaks: css.includes("break-before:page"),
          columns: doc.querySelector<HTMLElement>(".erp-card-grid")!.style.gridTemplateColumns,
        });
        win.dispatchEvent(new Event("afterprint"));
      };
    }}>Cetak</button>
    <CardSheets cards={cards} layout={layout} sheetRef={grid} renderCard={card =>
      <PrintableCardFace card={card} institution="Pesantren Uji" design="green" />} />
  </>;
}
createRoot(document.getElementById("root")!).render(<Fixture />);
