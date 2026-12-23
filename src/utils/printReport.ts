import type { ExportTable } from "./accountingReportExport";
import { letterheadDetails } from "./reportLetterhead";
import { notifyPrintFailure, prepareReportLogo } from "./reportLogo";
import { formatVisualRupiah, monthlyActivityChart, formatAccountingMonth, compactAccountingRupiah } from "./accountingReportVisuals";

export function printReport(report: ExportTable) {
  printReports([report]);
}

export function printReports(reports: ExportTable[]) {
  if (!reports.length || reports.length > 500) throw new Error("Jumlah dokumen di luar batas cetak.");
  const report = reports[0];
  const frame = document.createElement("iframe");
  frame.setAttribute("title", "Pratinjau cetak");
  frame.style.cssText = "position:fixed;width:0;height:0;border:0;right:0;bottom:0";
  document.body.appendChild(frame);
  const doc = frame.contentDocument;
  const win = frame.contentWindow;
  if (!doc || !win) { frame.remove(); throw new Error("Pratinjau cetak belum tersedia."); }
  doc.open();
  doc.write("<!doctype html><html lang='id'><head><meta charset='utf-8'></head><body></body></html>");
  doc.close();
  const style = doc.createElement("style");
  style.textContent = `
    @page { size: A4 ${report.orientation || (!report.letter && report.headers.length > 5 ? "landscape" : "portrait")}; margin: 16mm 14mm; }
    * { box-sizing: border-box; } body { font: 10pt/1.45 Arial, sans-serif; color: #172b25; margin: 0; }
    header { border-bottom: 2px solid #08775c; padding-bottom: 10pt; margin-bottom: 14pt; }
    .letterhead-logo { float:left; width:18mm; height:18mm; object-fit:contain; margin:0 4mm 2mm 0; }
    header::after { content:""; display:block; clear:both; }
    .brand { font-size: 9pt; font-weight: bold; letter-spacing: .12em; color: #08775c; }
    h1 { font-size: 20pt; margin: 6pt 0 2pt; } h2 { font-size: 13pt; margin: 15pt 0 5pt; }
    p { margin: 3pt 0; } .meta { color: #50635a; font-size: 9pt; }
    table { width: 100%; border-collapse: collapse; margin: 7pt 0 12pt; table-layout: auto; }
    thead { display: table-header-group; } th { background: #e3eee8; color: #183e30; text-align: left; }
    th, td { padding: 5pt 6pt; border-bottom: 1px solid #cbd8d0; overflow-wrap: anywhere; vertical-align: top; }
    tr { break-inside: avoid; } tbody tr:nth-child(even) { background: #f4f7f5; }
    .notes { border-top: 1px solid #cbd8d0; padding-top: 8pt; white-space: pre-wrap; }
    .letter-body { margin: 16pt 0; white-space: pre-wrap; overflow-wrap: anywhere; }
    .print-page + .print-page { break-before: page; }
    .identity { display: grid; grid-template-columns: 30mm 1fr; gap: 3pt 8pt; margin: 10pt 0; }
    .identity dt { font-weight: bold; } .identity dd { margin: 0; overflow-wrap: anywhere; }
    .visual { break-inside: avoid; } .visual-track { position:relative; height:4mm; border:1px solid #a9b8af; margin:2pt 0 5pt; }
    .visual-bar { position:absolute; top:1px; bottom:1px; background:#08775c; print-color-adjust:exact; -webkit-print-color-adjust:exact; }
    .visual-negative { background:#a73845; } .visual-zero { position:absolute; top:0; bottom:0; border-left:1px solid #50635a; }
    .monthly-chart { break-inside: avoid; } .monthly-chart svg { width:100%; height:auto; display:block; }
    .score-track { display:block; height:2mm; background:#dbe5df; margin-top:2pt; print-color-adjust:exact; -webkit-print-color-adjust:exact; }
    .score-bar { display:block; height:100%; background:#08775c; print-color-adjust:exact; -webkit-print-color-adjust:exact; }
  `;
  doc.head.appendChild(style);
  const add = (parent: Element, tag: string, value: string, className = "") => {
    const node = doc.createElement(tag); node.textContent = value; if (className) node.className = className;
    parent.appendChild(node); return node;
  };
  const logos: Array<{ image: HTMLImageElement; source: string }> = [];
  for (const report of reports) {
  const parent = reports.length === 1 ? doc.body : doc.createElement("article");
  if (parent !== doc.body) { parent.className = "print-page"; doc.body.appendChild(parent); }
  const header = doc.createElement("header"); parent.appendChild(header);
  if (report.letterhead) {
    if (report.letterhead.logoUrl) {
      const image = doc.createElement("img"); image.className = "letterhead-logo"; image.alt = "";
      header.appendChild(image); logos.push({ image, source: report.letterhead.logoUrl });
    }
    add(header, "div", report.letterhead.name, "brand");
    letterheadDetails(report.letterhead).forEach(detail => add(header, "p", detail, "meta"));
  } else add(header, "div", "ERP4 PESANTREN", "brand");
  add(header, "h1", report.title);
  if (report.letter) {
    add(parent, "p", "Nomor: " + report.letter.number);
    add(parent, "p", "Tanggal: " + report.letter.date);
    if (report.letter.recipient) add(parent, "p", "Kepada: " + report.letter.recipient);
    add(parent, "p", report.letter.body, "letter-body");
    if (report.letter.sender) add(parent, "p", "Pengirim: " + report.letter.sender);
    if (report.letter.approvedBy) add(parent, "p", "Disetujui oleh: " + report.letter.approvedBy);
    if (report.letter.approvedAt) add(parent, "p", "Waktu persetujuan: " + report.letter.approvedAt);
    if (report.letter.signatoryName) {
      const signature = doc.createElement("section");
      signature.style.cssText = "margin-top: 16pt; break-inside: avoid; page-break-inside: avoid";
      add(signature, "p", "Penandatangan,");
      const name = doc.createElement("p"); name.style.marginTop = "32pt";
      name.textContent = report.letter.signatoryName; signature.appendChild(name); parent.appendChild(signature);
    }
  } else {
  if (!report.identity?.length) add(header, "p", report.subtitle, "meta");
  add(header, "p", "Dicetak " + new Intl.DateTimeFormat("id-ID", { dateStyle: "long", timeStyle: "short" }).format(new Date()), "meta");
  if (report.identity?.length) {
    const identity = doc.createElement("dl"); identity.className = "identity";
    report.identity.forEach(item => { add(identity, "dt", item.label); add(identity, "dd", item.value); });
    parent.appendChild(identity);
  }
  const table = (headers: string[], rows: ExportTable["rows"], scoreScale?: { column: number; max: number }) => {
    const node = doc.createElement("table"), head = doc.createElement("thead"), body = doc.createElement("tbody");
    const hr = doc.createElement("tr"); headers.forEach(h => add(hr, "th", h)); head.appendChild(hr); node.append(head, body);
    rows.forEach(row => { const tr = doc.createElement("tr"); row.forEach((cell, index) => {
      const td = add(tr, "td", cell.text);
      const value = Number(cell.text);
      if (scoreScale && index === scoreScale.column && scoreScale.max > 0 && Number.isFinite(value) && value >= 0 && value <= scoreScale.max) {
        const track = doc.createElement("span"), bar = doc.createElement("span");
        track.className = "score-track"; track.setAttribute("aria-hidden", "true"); bar.className = "score-bar";
        bar.style.width = value / scoreScale.max * 100 + "%"; track.appendChild(bar); td.appendChild(track);
      }
    }); body.appendChild(tr); });
    parent.appendChild(node);
  };
  if (report.summary?.length) { add(parent, "h2", "Ringkasan"); report.summary.forEach(s => add(parent, "p", s)); }
  for (const visual of report.visuals || []) {
    const section = doc.createElement("section"); section.className = "visual";
    add(section, "h2", visual.title);
    for (const point of visual.series.points) {
      add(section, "p", point.label + " · " + formatVisualRupiah(point.amount));
      const track = doc.createElement("div"); track.className = "visual-track"; track.setAttribute("aria-hidden", "true");
      const bar = doc.createElement("span"); bar.className = "visual-bar" + (point.amount.startsWith("-") ? " visual-negative" : "");
      bar.style.left = point.left + "%"; bar.style.width = point.width + "%"; track.appendChild(bar);
      if (visual.series.zero > 0 && visual.series.zero < 100) {
        const zero = doc.createElement("span"); zero.className = "visual-zero"; zero.style.left = visual.series.zero + "%"; track.appendChild(zero);
      }
      section.appendChild(track);
    }
    parent.appendChild(section);
  }
  if (report.monthlyActivity?.length) {
    const chart = monthlyActivityChart(report.monthlyActivity);
    const section = doc.createElement("section"); section.className = "monthly-chart";
    add(section, "h2", "Penghasilan dan beban bulanan");
    const ns = "http://www.w3.org/2000/svg";
    const svg = doc.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 700 240"); svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", "Tren penghasilan dan beban bulanan");
    const node = (tag: string, attrs: Record<string, string>, text?: string) => {
      const el = doc.createElementNS(ns, tag);
      Object.entries(attrs).forEach(([key, value]) => el.setAttribute(key, value));
      if (text) el.textContent = text;
      svg.appendChild(el);
    };
    const x = (value: number) => 95 + value * 0.59;
    const y = (value: number) => 10 + value;
    for (const tick of chart.ticks) {
      node("line", { x1: String(x(20)), x2: String(x(980)), y1: String(y(tick.y)), y2: String(y(tick.y)),
        stroke: tick.amount === "0" ? "#718078" : "#ccd6d0", "stroke-width": "1" });
      node("text", { x: "90", y: String(y(tick.y) + 4), "text-anchor": "end", "font-size": "12" }, compactAccountingRupiah(tick.amount));
    }
    for (const key of ["income", "expense"] as const) {
      const color = key === "income" ? "#08775c" : "#2563eb";
      node("polyline", { points: chart.dots.map(p => x(p.x) + "," + y(p[key])).join(" "), fill: "none", stroke: color, "stroke-width": "3" });
      chart.dots.forEach(p => node("circle", { cx: String(x(p.x)), cy: String(y(p[key])), r: "3", fill: color }));
    }
    chart.labels.forEach((label, i) => node("text", { x: String(x(label.x)), y: "215", "font-size": "12",
      "text-anchor": chart.labels.length === 1 ? "middle" : i === 0 ? "start" : i === chart.labels.length - 1 ? "end" : "middle" },
      formatAccountingMonth(label.month, true)));
    section.appendChild(svg); add(section, "p", "Penghasilan (hijau) · Beban (biru)", "meta"); parent.appendChild(section);
  }
  if (report.visualNotice) add(parent, "p", report.visualNotice, "meta");
  table(report.headers, report.rows);
  report.sections?.forEach(section => { add(parent, "h2", section.title); table(section.headers, section.rows, section.scoreScale); });
  if (report.notes) { add(parent, "h2", "Catatan"); add(parent, "p", report.notes, "notes"); }
  if (report.signatureBlocks?.length) {
    const signatures = doc.createElement("section");
    signatures.style.cssText = "display:flex;gap:16pt;margin-top:18pt;break-inside:avoid;page-break-inside:avoid";
    report.signatureBlocks.forEach(label => {
      const block = doc.createElement("div");
      block.style.cssText = "flex:1;text-align:center";
      add(block, "p", label);
      const line = doc.createElement("div");
      line.style.cssText = "border-bottom:1px solid #43564b;margin:30pt auto 0;width:85%";
      block.appendChild(line); signatures.appendChild(block);
    });
    parent.appendChild(signatures);
  }
  }
  }
  const cleanup = () => frame.remove();
  win.addEventListener("afterprint", cleanup, { once: true });
  const startPrint = () => window.setTimeout(() => { if (frame.isConnected) { try { win.focus(); win.print(); } catch (error) { cleanup(); notifyPrintFailure(error); } } }, 100);
  if (logos.length) {
    const prepared = new Map<string, ReturnType<typeof prepareReportLogo>>();
    void Promise.all(logos.map(async ({ image, source }) => {
      if (!prepared.has(source)) prepared.set(source, prepareReportLogo(source));
      image.src = (await prepared.get(source)!).data;
      await image.decode();
    })).then(startPrint).catch(error => { cleanup(); notifyPrintFailure(error); });
  } else startPrint();
  window.setTimeout(cleanup, 120000);
}
