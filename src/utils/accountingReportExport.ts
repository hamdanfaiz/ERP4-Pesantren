import { strToU8, zipSync } from "fflate";

export type ExportCell = { text: string; numeric?: boolean };
export type ExportSection = { title: string; headers: string[]; rows: ExportCell[][] };
export type ExportTable = { title: string; subtitle: string; summary?: string[]; notes?: string; headers: string[]; rows: ExportCell[][]; sections?: ExportSection[] };

export function cashFlowSection(flows: { category: string; receipt: string; payment: string }[]): ExportSection {
  const categories = [ ["operating", "Operasi"], ["investing", "Investasi"], ["financing", "Pendanaan"] ];
  const rows = categories.map(([key, label]) => {
    let receipts = 0n, payments = 0n;
    for (const flow of flows) if (flow.category === key) {
      receipts += BigInt(flow.receipt); payments += BigInt(flow.payment);
    }
    return [{ text: label }, ...[receipts, payments, receipts - payments].map(n => ({ text: n.toString(), numeric: true }))];
  });
  return { title: "Arus kas langsung", headers: ["Aktivitas", "Penerimaan", "Pembayaran", "Neto"], rows };
}

const xml = (value: string) => value
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, "")
  .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;").replace(/'/g, "&apos;");

// Excel stores at most 15 significant decimal digits. Preserve larger values as text.
function excelNumber(value: string) {
  return /^-?\d+(?:\.\d+)?$/.test(value) && value.replace(/[-.]/g, "").replace(/^0+/, "").length <= 15;
}

function column(index: number): string {
  let result = "";
  for (let n = index + 1; n; n = Math.floor((n - 1) / 26)) result = String.fromCharCode(65 + (n - 1) % 26) + result;
  return result;
}

export function accountingWorkbook(table: ExportTable): Uint8Array {
  const text = (value: string): ExportCell => ({ text: value });
  const rows = [[text(table.title)], [text(table.subtitle)], ...(table.summary || []).map(s => [text(s)]), ...(table.notes ? [[text(table.notes)]] : []),
    table.headers.map(text), ...table.rows, ...(table.sections || []).flatMap(section => [[], [text(section.title)],
      section.headers.map(text), ...section.rows])];
  const sheet = rows.map((row, i) => `<row r="${i + 1}">${row.map((cell, j) => {
    const ref = column(j) + (i + 1);
    return cell.numeric && excelNumber(cell.text)
      ? `<c r="${ref}"><v>${cell.text}</v></c>`
      : `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${xml(cell.text)}</t></is></c>`;
  }).join("")}</row>`).join("");
  const decl = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const files: Record<string, string> = {
    "[Content_Types].xml": decl + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
    "_rels/.rels": decl + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
    "xl/workbook.xml": decl + '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Laporan" sheetId="1" r:id="rId1"/></sheets></workbook>',
    "xl/_rels/workbook.xml.rels": decl + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
    "xl/worksheets/sheet1.xml": decl + `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${sheet}</sheetData></worksheet>`,
  };
  return zipSync(Object.fromEntries(Object.entries(files).map(([name, value]) => [name, strToU8(value)])));
}

export function downloadAccountingWorkbook(table: ExportTable) {
  const bytes = accountingWorkbook(table);
  const blob = new Blob([new Uint8Array(bytes)], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url; link.download = "laporan-keuangan.xlsx"; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function downloadAccountingPdf(table: ExportTable) {
  const [{ jsPDF }, { default: autoTable }, { default: fontUrl }] = await Promise.all([
    import("jspdf"), import("jspdf-autotable"), import("../assets/fonts/Amiri-Regular.ttf?url"),
  ]);
  const response = await fetch(fontUrl);
  if (!response.ok) throw new Error("Font laporan belum tersedia.");
  const bytes = new Uint8Array(await response.arrayBuffer());
  let binary = "";
  for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  const doc = new jsPDF({ orientation: "landscape" });
  doc.addFileToVFS("Amiri-Regular.ttf", btoa(binary));
  doc.addFont("Amiri-Regular.ttf", "Amiri", "normal");
  doc.setFont("Amiri", "normal");
  doc.setFontSize(15); doc.text(table.title, 14, 15);
  doc.setFontSize(10);
  const subtitle = doc.splitTextToSize(table.subtitle, 265) as string[];
  doc.text(subtitle, 14, 22);
  const styles = { font: "Amiri", fontStyle: "normal" as const, overflow: "linebreak" as const };
  autoTable(doc, { startY: 26 + subtitle.length * 4, head: [table.headers], body: table.rows.map(row => row.map(cell => cell.text)),
    theme: "striped", styles: { ...styles, fontSize: 8 }, headStyles: { ...styles, fillColor: [4, 120, 87] } });
  for (const section of table.sections || []) autoTable(doc, { head: [[{ content: section.title, colSpan: section.headers.length }], section.headers],
    body: section.rows.map(row => row.map(cell => cell.text)), styles: { ...styles, fontSize: 9 }, headStyles: styles });
  if (table.summary?.length) autoTable(doc, { head: [["Ringkasan"]], body: table.summary.map(s => [s]),
    styles: { ...styles, fontSize: 9 }, headStyles: styles });
  if (table.notes) autoTable(doc, { head: [["Catatan atas laporan"]], body: [[table.notes]],
    styles: { ...styles, fontSize: 9 }, headStyles: styles, rowPageBreak: "auto" });
  doc.save("laporan-keuangan.pdf");
}
