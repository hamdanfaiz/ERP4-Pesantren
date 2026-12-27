import React, { useEffect, useState, type RefObject } from "react";
import { toERPUserMessage } from "../utils/userMessages";
import { Download, FileText, Printer } from "lucide-react";
import { downloadAccountingPdf, downloadAccountingWorkbook, type ExportTable } from "../utils/accountingReportExport";
import { printReport } from "../utils/printReport";
import { useReportLetterhead } from "../hooks/useReportLetterhead";

type TableChoice = { element: HTMLTableElement; label: string };
function visible(node: Element) {
  const style = window.getComputedStyle(node);
  return node.getClientRects().length > 0 && style.visibility !== "hidden" && style.display !== "none";
}
function choices(root: HTMLElement): TableChoice[] {
  return Array.from(root.querySelectorAll("table")).filter(table => visible(table) && table.tHead && table.tBodies.length > 0)
    .map((element, index) => {
      const heading = element.caption?.textContent?.trim()
        || element.parentElement?.parentElement?.querySelector("h2, h3, h4")?.textContent?.trim();
      return { element, label: heading || "Tabel " + (index + 1) };
    });
}
function cellText(cell: HTMLTableCellElement, heading = false) {
  const clone = cell.cloneNode(true) as HTMLElement;
  const originals = Array.from(cell.querySelectorAll("*"));
  const copies = Array.from(clone.querySelectorAll("*"));
  originals.forEach((node, index) => {
    if (window.getComputedStyle(node).display === "none" || window.getComputedStyle(node).visibility === "hidden") copies[index]?.remove();
  });
  clone.querySelectorAll(heading ? "input, select, textarea, [aria-hidden=true]" : "button, input, select, textarea, [aria-hidden=true]").forEach(el => el.remove());
  return (clone.textContent || "").replace(/\s+/g, " ").trim();
}
function tableReport(choice: TableChoice, moduleName: string): ExportTable | null {
  const header = choice.element.tHead?.rows[0];
  if (!header) return null;
  if (header.cells.length === 0 || Array.from(header.cells).some(cell => cell.colSpan > 1 || cell.rowSpan > 1)) return null;
  const indices = Array.from(header.cells).map((cell, i) => ({ cell, i, text: cellText(cell, true) }))
    .filter(({ cell, text }) => visible(cell) && text && !/^(aksi|tindakan|action|actions)$/i.test(text));
  if (!indices.length) return null;
  const rows = Array.from(choice.element.tBodies).flatMap(body => Array.from(body.rows)).filter(visible)
    .map(row => indices.map(({ i }) => ({ text: row.cells[i] && visible(row.cells[i]) ? cellText(row.cells[i]) : "" })));
  if (!rows.length) return null;
  return { title: moduleName + " · " + choice.label, subtitle: "Data pada halaman dan filter yang sedang ditampilkan",
    headers: indices.map(i => i.text), rows };
}
export function PageReportActions({ root, moduleName }: { root: RefObject<HTMLDivElement | null>; moduleName: string }) {
  const letterhead = useReportLetterhead();
  const [tables, setTables] = useState<TableChoice[]>([]);
  const [selected, setSelected] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const node = root.current; if (!node) return;
    let timer = 0;
    const refresh = () => { window.clearTimeout(timer); timer = window.setTimeout(() => {
      const next = choices(node);
      setTables(previous => previous.length === next.length && previous.every((p, i) => p.element === next[i].element && p.label === next[i].label) ? previous : next);
    }, 120); };
    const observer = new MutationObserver(refresh); observer.observe(node, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["class", "style", "hidden"] });
    refresh(); window.addEventListener("resize", refresh);
    return () => { observer.disconnect(); window.clearTimeout(timer); window.removeEventListener("resize", refresh); };
  }, [root, moduleName]);
  if (!tables.length) return null;
  const index = Math.min(selected, tables.length - 1);
  async function action(format: "print" | "pdf" | "xlsx") {
    setError(""); setBusy(true);
    try {
      const choice = tables[index]; const report = choice && tableReport(choice, moduleName);
      if (!report) throw new Error("Tabel belum tersedia untuk dicetak.");
      const document = { ...report, letterhead };
      if (format === "print") printReport(document);
      else if (format === "pdf") await downloadAccountingPdf(document, "laporan.pdf");
      else downloadAccountingWorkbook(report, "laporan.xlsx");
    } catch (e) { setError(toERPUserMessage(e, "Laporan belum dapat dibuat.")); }
    finally { setBusy(false); }
  }
  return <section className="erp-page-report print:hidden" aria-label="Cetak dan unduh halaman">
    <details><summary><FileText size={16} /> Cetak &amp; unduh halaman</summary>
      <div className="erp-page-report-options">
        {tables.length > 1 && <label>Pilih tabel <select value={index} onChange={e => setSelected(Number(e.target.value))}>
          {tables.map((t, i) => <option key={i} value={i}>{t.label}</option>)}</select></label>}
        <span>Data mengikuti halaman dan filter yang terlihat.</span>
        <button disabled={busy} onClick={() => void action("print")}><Printer size={15} /> Cetak</button>
        <button disabled={busy} onClick={() => void action("pdf")}><Download size={15} /> PDF</button>
        <button disabled={busy} onClick={() => void action("xlsx")}><Download size={15} /> Excel</button>
        {error && <p role="alert">{error}</p>}
      </div>
    </details>
  </section>;
}
