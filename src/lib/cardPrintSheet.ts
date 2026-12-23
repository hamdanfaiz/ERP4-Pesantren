export type CardPrintSheet = { paper: "A4" | "Letter"; marginMm: number; gapMm: number };
export const DEFAULT_CARD_PRINT_SHEET: CardPrintSheet = { paper: "A4", marginMm: 12, gapMm: 5 };
export const CARD_WIDTH_MM = 85.6;
export const CARD_HEIGHT_MM = 54;
const papers = { A4: { width: 210, height: 297 }, Letter: { width: 215.9, height: 279.4 } };

export function cardPrintSheetPlan(layout: CardPrintSheet) {
  if (!layout || !Object.hasOwn(papers, layout.paper) || !Number.isFinite(layout.marginMm)
    || !Number.isFinite(layout.gapMm) || layout.marginMm < 0 || layout.marginMm > 30
    || layout.gapMm < 0 || layout.gapMm > 15) return null;
  const paper = papers[layout.paper];
  const count = (available: number, card: number) => Math.floor((available + layout.gapMm + 1e-8) / (card + layout.gapMm));
  const columns = count(paper.width - 2 * layout.marginMm, CARD_WIDTH_MM);
  const rows = count(paper.height - 2 * layout.marginMm, CARD_HEIGHT_MM);
  return columns > 0 && rows > 0 ? { columns, rows, capacity: columns * rows } : null;
}

export function splitCardPrintSheets<T>(cards: readonly T[], capacity: number): T[][] {
  if (!Number.isInteger(capacity) || capacity < 1) throw new Error("Kapasitas lembar tidak valid.");
  const sheets: T[][] = [];
  for (let i = 0; i < cards.length; i += capacity) sheets.push(cards.slice(i, i + capacity));
  return sheets;
}
