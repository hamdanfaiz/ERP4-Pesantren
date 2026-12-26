import React, { useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { CardSheets, cardStyles, PrintableCardFace, printCardGrid } from "../../src/components/PrintableCardsDialog";
import { DEFAULT_CARD_PRINT_SHEET, type CardPrintSheet } from "../../src/lib/cardPrintSheet";
import type { PrintableCard } from "../../src/lib/printableCard";
import { prepareCardArtwork } from "../../src/lib/printableCardLayout";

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

async function artworkFile(width: number, height: number) {
  const canvas = document.createElement("canvas"); canvas.width = width; canvas.height = height;
  const context = canvas.getContext("2d"); if (!context) throw new Error("Canvas unavailable.");
  context.fillStyle = "#e3f2ed"; context.fillRect(0, 0, width, height);
  const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(value => value ? resolve(value) : reject(new Error("PNG encoding failed.")), "image/png"));
  return new File([blob], "design.png", { type: "image/png" });
}

void (async () => {
  try {
    const square = await artworkFile(1000, 1000);
    let squareRejected = false;
    try { await prepareCardArtwork(square, { requireCardAspect: true }); }
    catch (error) { squareRejected = error instanceof Error && error.message === "Gunakan desain lanskap dengan rasio kartu 85,6 × 54 mm."; }
    if (!squareRejected) throw new Error("Square uploads should explain the card ratio requirement.");
    await prepareCardArtwork(await artworkFile(1600, 1000), { requireCardAspect: true });
    await prepareCardArtwork(square);
    document.body.dataset.artworkAspect = "passed";
  } catch (error) { document.body.dataset.artworkAspect = "failed: " + (error instanceof Error ? error.message : "unknown"); }
})();

createRoot(document.getElementById("root")!).render(<Fixture />);
