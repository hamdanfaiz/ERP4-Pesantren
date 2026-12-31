import { strToU8, strFromU8, unzipSync, zipSync } from "fflate";
import { accountingComparisonVisual, type compareAccountingReports } from "./accountingReportComparison";
import { letterheadDetails, type ReportLetterhead } from "./reportLetterhead";
import { notifyPrintFailure, prepareReportLogo, type ReportLogo } from "./reportLogo";
import { financialReportVisuals, financialVisualNotice, formatVisualRupiah, monthlyAccountingActivity, monthlyActivityChart, formatAccountingMonth, compactAccountingRupiah, type MonthlyActivity, type FinancialVisual, type FinancialVisualSource } from "./accountingReportVisuals";
import { canChartMonthlyActivity, monthlyWorkbookChart, visualWorkbookChart, workbookChartParts } from "./accountingWorkbookChart";

export type ExportCell = { text: string; numeric?: boolean };
export type ExportSection = { title: string; headers: string[]; rows: ExportCell[][]; scoreScale?: { column: number; max: number } };
export type LetterContent = { number: string; date: string; recipient?: string | null; sender?: string | null; body: string; approvedBy?: string; approvedAt?: string; signatoryName?: string };
export type ExportTable = { title: string; subtitle: string; letterhead?: ReportLetterhead; letter?: LetterContent; orientation?: "portrait" | "landscape"; identity?: { label: string; value: string }[]; summary?: string[]; visuals?: FinancialVisual[]; monthlyActivity?: MonthlyActivity[]; visualNotice?: string; notes?: string; signatureBlocks?: string[]; headers: string[]; rows: ExportCell[][]; scoreScale?: ExportSection["scoreScale"]; sections?: ExportSection[]; separateSheets?: boolean };

export function withMonthlyAccountingActivity(table: ExportTable, report: FinancialVisualSource): ExportTable {
  const points = monthlyAccountingActivity(report);
  if (!points) return table;
  const section: ExportSection = { title: "Penghasilan dan beban bulanan", headers: ["Bulan", "Penghasilan", "Beban", "Selisih"],
    rows: points.map(p => [{ text: p.month.slice(0, 7) }, ...[p.income, p.expense, p.net].map(text => ({ text, numeric: true }))]) };
  return { ...table, monthlyActivity: points, sections: [...(table.sections || []), section] };
}

export type StatementRow = { section: string; code: string; label: string; opening: string; movement: string; closing: string };

export function financialReportIdentity(scope: {
  entity: string; startsOn?: string; endsOn?: string; unit: string; fund: string; templateVersion?: number; status: "Pratinjau" | "Tersimpan" | "Disetujui";
}): NonNullable<ExportTable["identity"]> {
  return [
    { label: "Badan hukum", value: scope.entity },
    { label: "Periode", value: [scope.startsOn, scope.endsOn].filter(Boolean).join(" – ") || "Belum tersedia" },
    { label: "Unit", value: scope.unit }, { label: "Dana", value: scope.fund },
    { label: "Versi templat", value: scope.templateVersion == null ? "Belum tersedia" : String(scope.templateVersion) },
    { label: "Status", value: scope.status },
  ];
}

/** Apply the same publication identity to every output from a report snapshot. */
export function withAccountingReportPresentation(table: ExportTable, report: FinancialVisualSource, options: {
  scope: Parameters<typeof financialReportIdentity>[0]; letterhead?: ReportLetterhead; fullReport?: boolean;
}): ExportTable {
  const presented = { ...table, letterhead: options.letterhead, identity: financialReportIdentity(options.scope) };
  if (!options.fullReport) return presented;
  return withMonthlyAccountingActivity({ ...presented, visuals: financialReportVisuals(report),
    visualNotice: financialVisualNotice(report) }, report);
}

/** Keep CSV exports aligned with the report snapshot, scope, summaries and detail sections. */
export function accountingReportCsv(table: ExportTable): string {
  const records: string[][] = [];
  const record = (cells: (string | ExportCell)[]) => records.push(cells.map(value => {
    const cell = typeof value === "string" ? { text: value } : value;
    let text = String(cell.text ?? "");
    if (cell.numeric && /^-?\d+(?:\.\d+)?$/.test(text)) {
      const significantDigits = text.replace(/[-.]/g, "").replace(/^0+/, "").length;
      if (significantDigits > 15) text = "'" + text;
    } else if (/^\s*[=+@-]/.test(text) || /^[\t\r]/.test(text)) {
      text = "'" + text;
    }
    return '"' + text.replace(/"/g, '""') + '"';
  }));
  if (table.letterhead?.name) record([table.letterhead.name]);
  for (const detail of [table.letterhead?.address, table.letterhead?.phone, table.letterhead?.email])
    if (detail) record([detail]);
  record([table.title]);
  if (table.subtitle) record([table.subtitle]);
  for (const item of table.identity || []) record([item.label, item.value]);
  for (const item of table.summary || []) record([item]);
  if (table.visualNotice) record([table.visualNotice]);
  if (table.notes) record(["Catatan", table.notes]);
  if (table.headers.length) {
    record(table.headers);
    for (const row of table.rows) record(row);
  }
  const sections = [...(table.sections || []), ...(table.visuals || []).map(visual => ({
    title: visual.title,
    headers: ["Indikator", "Nilai"],
    rows: visual.series.points.map(point => [{ text: point.label }, { text: point.amount, numeric: true }]),
  }))];
  for (const section of sections) {
    records.push([]);
    record([section.title]);
    record(section.headers);
    for (const row of section.rows) record(row);
  }
  return "\uFEFF" + records.map(row => row.join(",")).join("\r\n");
}

export function withAccountingComparisonPresentation(table: ExportTable, options: {
  entity: string; unit: string; fund: string; current: { startsOn: string; endsOn: string; templateVersion: number };
  previous: { startsOn: string; endsOn: string; templateVersion: number }; letterhead?: ReportLetterhead;
}): ExportTable {
  const period = (snapshot: typeof options.current) => snapshot.startsOn + " – " + snapshot.endsOn;
  return { ...table, letterhead: options.letterhead, identity: [
    { label: "Badan hukum", value: options.entity }, { label: "Unit", value: options.unit },
    { label: "Dana", value: options.fund }, { label: "Periode utama", value: period(options.current) },
    { label: "Periode pembanding", value: period(options.previous) },
    { label: "Versi templat utama", value: String(options.current.templateVersion) },
    { label: "Versi templat pembanding", value: String(options.previous.templateVersion) },
    { label: "Status", value: "Disetujui" },
  ] };
}

export function comparativeReportTable(
  rows: ReturnType<typeof compareAccountingReports>,
  scope: { current: string; previous: string; unit: string; fund: string; fundNames?: Record<string, string> },
): ExportTable {
  const text = (value: string): ExportCell => ({ text: value });
  const amount = (value: string): ExportCell => ({ text: value, numeric: true });
  const visual = accountingComparisonVisual(rows, scope.fundNames);
  return {
    title: "Perbandingan laporan keuangan",
    subtitle: `Periode utama ${scope.current} · Pembanding ${scope.previous} · ${scope.unit} · ${scope.fund}`,
    headers: ["Kode", "Akun", "Dana", "Mutasi utama", "Mutasi pembanding", "Saldo utama", "Saldo pembanding", "Selisih saldo"],
    visuals: visual ? [visual] : [],
    notes: "Grafik menampilkan hingga 8 perubahan saldo absolut terbesar. Selisih dihitung dari saldo utama dikurangi saldo pembanding.",
    rows: rows.map(row => [text(row.code), text(row.label), text(row.fundId ? scope.fundNames?.[row.fundId] || row.fundId : "Tanpa dana"),
      amount(row.currentMovement), amount(row.previousMovement), amount(row.currentClosing),
      amount(row.previousClosing), amount(row.closingDifference)]),
  };
}

// All amounts come from the approved report snapshot and remain integer rupiah.
export function financialStatementSections(rows: StatementRow[]): ExportSection[] {
  const text = (value: string): ExportCell => ({ text: value });
  const amount = (value: bigint): ExportCell => ({ text: value.toString(), numeric: true });
  const groups: Record<string, string> = { asset: "Aset", liability: "Liabilitas",
    net_without: "Aset neto tanpa pembatasan", net_with: "Aset neto dengan pembatasan" };
  const position = rows.filter(r => r.section in groups)
    .map(r => [text(r.code), text(r.label), text(groups[r.section]), amount(BigInt(r.closing))]);
  const totals = { asset: 0n, liability: 0n, without: [0n, 0n, 0n], with: [0n, 0n, 0n] };
  for (const row of rows) {
    if (row.section === "asset" || row.section === "liability") totals[row.section] += BigInt(row.closing);
    const group = row.section.endsWith("_without") ? totals.without : row.section.endsWith("_with") ? totals.with : null;
    if (!group || !/^(net|income|expense)_(without|with)$/.test(row.section)) continue;
    const sign = row.section.startsWith("expense_") ? -1n : 1n;
    [row.opening, row.movement, row.closing].forEach((v, i) => { group[i] += sign * BigInt(v); });
  }
  for (const [label, value] of [["Tanpa pembatasan", totals.without[2]], ["Dengan pembatasan", totals.with[2]]] as const)
    position.push([text(""), text("Aset neto · " + label), text("Aset neto"), amount(value)]);
  position.push([text(""), text("Total aset"), text(""), amount(totals.asset)],
    [text(""), text("Total liabilitas"), text(""), amount(totals.liability)],
    [text(""), text("Total aset neto"), text(""), amount(totals.without[2] + totals.with[2])]);
  const changes = [["Tanpa pembatasan", totals.without], ["Dengan pembatasan", totals.with],
    ["Total", totals.without.map((n, i) => n + totals.with[i])]] as const;
  return [
    { title: "Posisi keuangan", headers: ["Kode", "Akun", "Kelompok", "Akhir"], rows: position },
    { title: "Perubahan aset neto", headers: ["Pembatasan", "Awal", "Perubahan", "Akhir"],
      rows: changes.map(([label, values]) => [text(label), ...values.map(amount)]) },
  ];
}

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

export function accountingWorkbook(table: ExportTable, sheetName = "Laporan"): Uint8Array {
  if (table.separateSheets) {
    const activity = table.monthlyActivity;
    const chartSection = activity?.length ? (table.sections || []).findIndex(section =>
      section.headers[0] === "Bulan" && section.headers[1] === "Penghasilan" && section.headers[2] === "Beban"
      && section.rows.length === activity.length && section.rows.every((row, i) => row[0]?.text === activity[i].month.slice(0, 7)
        && row[1]?.numeric && row[1].text === activity[i].income && row[2]?.numeric && row[2].text === activity[i].expense)) : -1;
    const sheets: ExportTable[] = [
      { ...table, separateSheets: false, sections: [], monthlyActivity: chartSection >= 0 ? undefined : activity },
      ...(table.sections || []).map((section, i) => ({
        title: section.title, subtitle: table.subtitle, headers: section.headers, rows: section.rows,
        letterhead: table.letterhead, identity: table.identity, scoreScale: section.scoreScale, monthlyActivity: i === chartSection ? activity : undefined,
      })),
    ];
    const decode = (name: string) => strFromU8(base[name]);
    const encode = (value: string) => strToU8(value);
    const names = sheets.map((sheet, i) => (String(i + 1) + " " + sheet.title)
      .replace(/[\\/?*\[\]:]/g, " ").slice(0, 31));
    const base = unzipSync(accountingWorkbook(sheets[0], names[0]));
    const decl = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
    base["xl/workbook.xml"] = encode(decl + '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>'
      + names.map((name, i) => '<sheet name="' + xml(name) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>').join("") + '</sheets></workbook>');
    base["xl/_rels/workbook.xml.rels"] = encode(decl + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
      + sheets.map((_, i) => '<Relationship Id="rId' + (i + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>').join("")
      + '<Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>');
    base["[Content_Types].xml"] = encode(decode("[Content_Types].xml").replace("</Types>",
      sheets.slice(1).map((_, i) => '<Override PartName="/xl/worksheets/sheet' + (i + 2) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>').join("") + "</Types>"));
    sheets.slice(1).forEach((sheet, i) => {
      const parts = unzipSync(accountingWorkbook(sheet, names[i + 1]));
      base["xl/worksheets/sheet" + (i + 2) + ".xml"] = parts["xl/worksheets/sheet1.xml"];
      if (parts["xl/drawings/drawing1.xml"]) {
        const chartOffset = Object.keys(base).filter(name => /^xl\/charts\/chart\d+\.xml$/.test(name)).length;
        const drawingIndex = Object.keys(base).filter(name => /^xl\/drawings\/drawing\d+\.xml$/.test(name)).length + 1;
        const chartNames = Object.keys(parts).filter(name => /^xl\/charts\/chart\d+\.xml$/.test(name));
        const overrides: string[] = [];
        for (const name of chartNames) {
          const index = Number(name.match(/chart(\d+)\.xml$/)![1]) + chartOffset;
          base["xl/charts/chart" + index + ".xml"] = parts[name];
          overrides.push('<Override PartName="/xl/charts/chart' + index + '.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>');
        }
        base["xl/drawings/drawing" + drawingIndex + ".xml"] = parts["xl/drawings/drawing1.xml"];
        base["xl/drawings/_rels/drawing" + drawingIndex + ".xml.rels"] = encode(strFromU8(parts["xl/drawings/_rels/drawing1.xml.rels"])
          .replace(/chart(\d+)\.xml/g, (_, n) => "chart" + (Number(n) + chartOffset) + ".xml"));
        base["xl/worksheets/_rels/sheet" + (i + 2) + ".xml.rels"] = encode(strFromU8(parts["xl/worksheets/_rels/sheet1.xml.rels"])
          .replace("drawing1.xml", "drawing" + drawingIndex + ".xml"));
        overrides.push('<Override PartName="/xl/drawings/drawing' + drawingIndex + '.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>');
        base["[Content_Types].xml"] = encode(decode("[Content_Types].xml").replace("</Types>", overrides.join("") + "</Types>"));
      }
    });
    return zipSync(base);
  }
  const text = (value: string): ExportCell => ({ text: value });
  const head = table.letterhead;
  const letter = table.letter;
  const preamble = [
    ...(head ? [[text(head.name)], ...letterheadDetails(head).map(detail => [text(detail)])] : []),
    [text(table.title)], [text(table.subtitle)],
    ...(table.identity || []).map(item => [text(item.label), text(item.value)]),
    ...(letter ? [
      [text("Nomor"), text(letter.number)], [text("Tanggal"), text(letter.date)],
      ...(letter.recipient ? [[text("Kepada"), text(letter.recipient)]] : []),
      ...letter.body.split(/\r?\n/).map(line => [text(line)]),
      ...(letter.sender ? [[text("Pengirim"), text(letter.sender)]] : []),
      ...(letter.approvedBy ? [[text("Disetujui oleh"), text(letter.approvedBy)]] : []),
      ...(letter.approvedAt ? [[text("Waktu persetujuan"), text(letter.approvedAt)]] : []),
      ...(letter.signatoryName ? [[text("Penandatangan"), text(letter.signatoryName)]] : []),
    ] : []),
    ...(table.visualNotice ? [[text(table.visualNotice)]] : []),
    ...(table.summary || []).map(s => [text(s)]), ...(table.notes ? [[text(table.notes)]] : []),
  ];
  const rows = [...preamble, table.headers.map(text), ...table.rows, ...(table.sections || []).flatMap(section => [[], [text(section.title)],
      section.headers.map(text), ...section.rows]),
    ...(table.signatureBlocks?.length ? [[], table.signatureBlocks.map(text), table.signatureBlocks.map(() => text("________________"))] : [])];
  // Keep the bar ranges tied to the same numeric cells that appear in the workbook.
  const scoreRanges: string[] = [];
  const addScoreRange = (data: ExportCell[][], scale: ExportSection["scoreScale"], firstRow: number) => {
    if (!scale || !Number.isInteger(scale.column) || scale.column < 0 || !Number.isFinite(scale.max) || scale.max <= 0 || !data.length) return;
    if (!data.every(row => row[scale.column]?.numeric && excelNumber(row[scale.column].text)
      && Number(row[scale.column].text) >= 0 && Number(row[scale.column].text) <= scale.max)) return;
    const col = column(scale.column), range = col + firstRow + ":" + col + (firstRow + data.length - 1);
    scoreRanges.push(`<conditionalFormatting sqref="${range}"><cfRule type="dataBar" priority="${scoreRanges.length + 1}"><dataBar><cfvo type="num" val="0"/><cfvo type="num" val="${scale.max}"/><color rgb="FF059669"/></dataBar></cfRule></conditionalFormatting>`);
  };
  addScoreRange(table.rows, table.scoreScale, preamble.length + 2);
  let sectionEnd = preamble.length + 1 + table.rows.length;
  for (const section of table.sections || []) {
    addScoreRange(section.rows, section.scoreScale, sectionEnd + 4);
    sectionEnd += 3 + section.rows.length;
  }
  const charts: { xml: string; anchorRow: number; title: string }[] = [];
  for (const visual of table.visuals || []) {
    rows.push([], [text(visual.title), text("Nilai")]);
    const chart = visualWorkbookChart(visual, sheetName, rows.length + 1);
    if (chart) charts.push({ xml: chart, anchorRow: 0, title: visual.title });
    rows.push(...visual.series.points.map(point => [text(point.label), { text: point.amount, numeric: true }]));
    if (!chart && visual.series.points.length) rows.push([text("Grafik tidak dibuat karena data melampaui batas ketelitian Excel atau tidak valid. Nilai sumber tetap tersedia.")]);
  }
  const activity = table.monthlyActivity;
  let chartStart: number | undefined;
  if (activity?.length && canChartMonthlyActivity(activity)) {
    const matches = (index: number) => activity.every((point, offset) => {
      const row = rows[index + offset];
      return row?.[0]?.text === point.month.slice(0, 7) && row[1]?.numeric && row[1].text === point.income
        && row[2]?.numeric && row[2].text === point.expense;
    });
    const existing = rows.findIndex((_, index) => index > 0 && rows[index - 1]?.[1]?.text === "Penghasilan"
      && rows[index - 1]?.[2]?.text === "Beban" && matches(index));
    if (existing >= 0) chartStart = existing + 1;
    else {
      rows.push([], [text("Sumber grafik bulanan")], [text("Bulan"), text("Penghasilan"), text("Beban")]);
      chartStart = rows.length + 1;
      rows.push(...activity.map(point => [text(point.month.slice(0, 7)), { text: point.income, numeric: true }, { text: point.expense, numeric: true }]));
    }
  } else if (activity?.length) {
    rows.push([text("Grafik Excel tidak dibuat karena angka melampaui ketelitian Excel atau data tidak valid. Nilai sumber tetap tersedia pada rincian.")]);
  }
  const titleIndex = (head ? 1 + letterheadDetails(head).length : 0);
  const headerIndex = preamble.length;
  const widths = Array.from({ length: Math.max(table.visuals?.length ? 2 : 1, table.headers.length, ...(table.sections || []).map(s => s.headers.length)) }, (_, j) => {
    const cells = [table.headers[j] || "", ...table.rows.map(row => row[j]?.text || ""),
      ...(table.sections || []).flatMap(section => [section.headers[j] || "", ...section.rows.map(row => row[j]?.text || "")])];
    const longest = cells.reduce((max, value) => value.split(/\r?\n/).reduce((n, line) => Math.max(n, line.length), max), 0);
    return Math.min(table.letter && j === 0 ? 72 : 44, Math.max(12, longest + 3, table.letter ? 48 : 0));
  });
  const sheet = rows.map((row, i) => `<row r="${i + 1}">${row.map((cell, j) => {
    const ref = column(j) + (i + 1);
    const style = i === titleIndex ? ' s="1"' : i === headerIndex ? ' s="2"' : cell.text.includes("\n") || cell.text.length > 60 ? ' s="3"' : "";
    return cell.numeric && excelNumber(cell.text)
      ? `<c r="${ref}"><v>${cell.text}</v></c>`
      : `<c r="${ref}"${style} t="inlineStr"><is><t xml:space="preserve">${xml(cell.text)}</t></is></c>`;
  }).join("")}</row>`).join("");
  const decl = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const files: Record<string, string> = {
    "[Content_Types].xml": decl + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
    "_rels/.rels": decl + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
    "xl/workbook.xml": decl + '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="' + xml(sheetName) + '" sheetId="1" r:id="rId1"/></sheets></workbook>',
    "xl/_rels/workbook.xml.rels": decl + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>',
    "xl/styles.xml": decl + '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="3"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="14"/><name val="Calibri"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF047857"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="0" fontId="2" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment wrapText="1" vertical="top"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>',
    "xl/worksheets/sheet1.xml": decl + `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><cols>${widths.map((width, i) => `<col min="${i + 1}" max="${i + 1}" width="${width}" customWidth="1"/>`).join("")}</cols><sheetData>${sheet}</sheetData>${table.headers.length && table.rows.length ? `<autoFilter ref="A${headerIndex + 1}:${column(table.headers.length - 1)}${headerIndex + 1 + table.rows.length}"/>` : ""}</worksheet>`,
  };
  if (scoreRanges.length) files["xl/worksheets/sheet1.xml"] = files["xl/worksheets/sheet1.xml"]
    .replace("</worksheet>", scoreRanges.join("") + "</worksheet>");
  if (chartStart !== undefined && activity) {
    charts.push({ xml: monthlyWorkbookChart(activity, sheetName, chartStart), anchorRow: 0, title: "Penghasilan dan beban bulanan" });
  }
  if (charts.length) {
    charts.forEach((chart, i) => { chart.anchorRow = rows.length + 1 + i * 20; });
    Object.assign(files, workbookChartParts(charts));
    files["xl/worksheets/sheet1.xml"] = files["xl/worksheets/sheet1.xml"].replace("</worksheet>",
      '<drawing xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:id="rId1"/></worksheet>');
    files["[Content_Types].xml"] = files["[Content_Types].xml"].replace("</Types>",
      charts.map((_, i) => '<Override PartName="/xl/charts/chart' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>').join("")
      + '<Override PartName="/xl/drawings/drawing1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/></Types>');
  }
  return zipSync(Object.fromEntries(Object.entries(files).map(([name, value]) => [name, strToU8(value)])));
}

export function downloadAccountingWorkbook(table: ExportTable, filename = "laporan-keuangan.xlsx") {
  const bytes = accountingWorkbook(table);
  const blob = new Blob([new Uint8Array(bytes)], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url; link.download = filename; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function downloadAccountingPdf(table: ExportTable, filename = "laporan-keuangan.pdf") {
  return downloadAccountingPdfBatch([table], filename);
}

export async function downloadAccountingPdfBatch(tables: ExportTable[], filename = "laporan-keuangan.pdf") {
  if (!tables.length || tables.length > 500) throw new Error("Jumlah dokumen di luar batas cetak.");
  const logos = new Map<string, ReportLogo>();
  try {
    for (const source of new Set(tables.map(item => item.letterhead?.logoUrl).filter((value): value is string => !!value))) {
      logos.set(source, await prepareReportLogo(source));
    }
  } catch (error) { notifyPrintFailure(error); return; }
  const orientation = (table: ExportTable) => table.orientation || (table.letter ? "portrait" : "landscape");
  const table = tables[0];
  const [{ jsPDF }, { default: autoTable }, { default: fontUrl }] = await Promise.all([
    import("jspdf"), import("jspdf-autotable"), import("../assets/fonts/Amiri-Regular.ttf?url"),
  ]);
  const response = await fetch(fontUrl);
  if (!response.ok) throw new Error("Font laporan belum tersedia.");
  const bytes = new Uint8Array(await response.arrayBuffer());
  let binary = "";
  for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  const doc = new jsPDF({ orientation: orientation(table) });
  doc.setProperties({ title: table.title, subject: table.subtitle, author: table.letterhead?.name || "ERP4 Pesantren" });
  doc.addFileToVFS("Amiri-Regular.ttf", btoa(binary));
  doc.addFont("Amiri-Regular.ttf", "Amiri", "normal");
  for (const [index, table] of tables.entries()) {
  if (index > 0) doc.addPage("a4", orientation(table));
  doc.setFont("Amiri", "normal");
  const pageWidth = orientation(table) === "portrait" ? 182 : 265;
  let titleY = 15;
  if (table.letterhead) {
    const logo = table.letterhead.logoUrl ? logos.get(table.letterhead.logoUrl) : undefined;
    let textX = 14, textWidth = pageWidth;
    if (logo) {
      const scale = 18 / Math.max(logo.width, logo.height);
      const width = logo.width * scale, height = logo.height * scale;
      doc.addImage(logo.data, "PNG", 14 + (18 - width) / 2, 10 + (18 - height) / 2, width, height);
      textX += 22; textWidth -= 22;
    }
    doc.setFontSize(13);
    const name = doc.splitTextToSize(table.letterhead.name, textWidth) as string[];
    doc.text(name, textX, 15);
    let y = 15 + name.length * 5;
    doc.setFontSize(9);
    for (const detail of letterheadDetails(table.letterhead)) {
      const lines = doc.splitTextToSize(detail, textWidth) as string[];
      doc.text(lines, textX, y); y += lines.length * 4;
    }
    if (logo) y = Math.max(y, 31);
    doc.setDrawColor(4, 120, 87); doc.line(14, y, 14 + pageWidth, y);
    titleY = y + 7;
  }
  doc.setFontSize(15);
  const titleLines = orientation(table) === "portrait" ? doc.splitTextToSize(table.title, pageWidth) as string[] : [table.title];
  doc.text(titleLines, 14, titleY);
  if (table.letter) {
    doc.setFontSize(11);
    let y = titleY + titleLines.length * 6 + 4;
    const write = (text: string) => {
      const lines = doc.splitTextToSize(text, pageWidth) as string[];
      for (const line of lines) {
        if (y > 275) { doc.addPage(); y = 20; }
        doc.text(line, 14, y); y += 5;
      }
    };
    write("Nomor: " + table.letter.number); write("Tanggal: " + table.letter.date);
    if (table.letter.recipient) write("Kepada: " + table.letter.recipient);
    y += 4;
    for (const paragraph of table.letter.body.split(/\r?\n/)) { if (paragraph) write(paragraph); else y += 5; }
    if (table.letter.sender) { y += 6; write("Pengirim: " + table.letter.sender); }
    if (table.letter.approvedBy) { y += 6; write("Disetujui oleh: " + table.letter.approvedBy); }
    if (table.letter.approvedAt) write("Waktu persetujuan: " + table.letter.approvedAt);
    if (table.letter.signatoryName) {
      if (y + 35 > 275) { doc.addPage(); y = 20; }
      y += 6; write("Penandatangan,"); y += 25; write(table.letter.signatoryName);
    }
    continue;
  }
  doc.setFontSize(10);
  const subtitle = doc.splitTextToSize(table.subtitle, pageWidth) as string[];
  if (!table.identity?.length) doc.text(subtitle, 14, titleY + 7);
  const styles = { font: "Amiri", fontStyle: "normal" as const, overflow: "linebreak" as const };
  let startY = titleY + 11 + (table.identity?.length ? 0 : subtitle.length * 4);
  if (table.identity?.length) {
    autoTable(doc, { startY, body: table.identity.map(item => [item.label, item.value]), theme: "plain",
      styles: { ...styles, fontSize: 10, cellPadding: 1.5 }, columnStyles: { 0: { cellWidth: 32 } } });
    startY = (doc as typeof doc & { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 5;
  }
  for (const visual of table.visuals || []) {
    autoTable(doc, { startY, head: [[visual.title, "Nilai", "Skala relatif"]],
      body: visual.series.points.map(point => [point.label, formatVisualRupiah(point.amount), ""]),
      styles: { ...styles, fontSize: 9, minCellHeight: 8 }, headStyles: { ...styles, fillColor: [4, 120, 87] },
      columnStyles: { 2: { cellWidth: 55 } },
      didDrawCell: data => {
        if (data.section !== "body" || data.column.index !== 2) return;
        const point = visual.series.points[data.row.index];
        if (!point) return;
        const x = data.cell.x + 2, y = data.cell.y + data.cell.height / 2 - 1, width = data.cell.width - 4;
        doc.setDrawColor(180, 195, 187); doc.setLineWidth(0.2); doc.line(x, y + 1, x + width, y + 1);
        doc.setFillColor(point.amount.startsWith("-") ? 175 : 4, point.amount.startsWith("-") ? 55 : 120, point.amount.startsWith("-") ? 65 : 87);
        if (point.width > 0) doc.rect(x + width * point.left / 100, y, width * point.width / 100, 2, "F");
        if (visual.series.zero > 0 && visual.series.zero < 100) {
          const zero = x + width * visual.series.zero / 100;
          doc.setDrawColor(80, 99, 90); doc.line(zero, y - 1, zero, y + 3);
        }
      },
    });
    startY = (doc as typeof doc & { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 5;
  }
  if (table.monthlyActivity?.length) {
    if (startY + 62 > doc.internal.pageSize.getHeight() - 14) { doc.addPage(); startY = 20; }
    const chart = monthlyActivityChart(table.monthlyActivity);
    const left = 43, width = pageWidth - 29, top = startY + 8, height = 34;
    const x = (value: number) => left + value * width / 1000;
    const y = (value: number) => top + value * height / 200;
    doc.setFont("Amiri", "normal"); doc.setFontSize(11); doc.setTextColor(23, 43, 37);
    doc.text("Penghasilan dan beban bulanan", 14, startY + 4);
    doc.setFontSize(8);
    for (const tick of chart.ticks) {
      doc.setDrawColor(195, 207, 200); doc.setLineWidth(tick.amount === "0" ? 0.3 : 0.15);
      doc.line(x(20), y(tick.y), x(980), y(tick.y));
      doc.text(compactAccountingRupiah(tick.amount), left - 2, y(tick.y) + 1, { align: "right" });
    }
    const drawSeries = (key: "income" | "expense", color: [number, number, number]) => {
      doc.setDrawColor(...color); doc.setFillColor(...color); doc.setLineWidth(0.65);
      chart.dots.forEach((point, i) => {
        if (i) doc.line(x(chart.dots[i - 1].x), y(chart.dots[i - 1][key]), x(point.x), y(point[key]));
        doc.circle(x(point.x), y(point[key]), 0.8, "F");
      });
    };
    drawSeries("income", [4, 120, 87]); drawSeries("expense", [37, 99, 235]);
    doc.setTextColor(50, 65, 58);
    chart.labels.forEach((label, i) => doc.text(formatAccountingMonth(label.month, true), x(label.x), top + height + 4,
      { align: chart.labels.length === 1 ? "center" : i === 0 ? "left" : i === chart.labels.length - 1 ? "right" : "center" }));
    doc.setTextColor(4, 120, 87); doc.text("Penghasilan", 14, top + height + 11);
    doc.setTextColor(37, 99, 235); doc.text("Beban", 44, top + height + 11);
    doc.setTextColor(23, 43, 37); startY = top + height + 17;
  }
  if (table.visualNotice) {
    autoTable(doc, { startY, body: [[table.visualNotice]], theme: "plain", styles: { ...styles, fontSize: 9 } });
    startY = (doc as typeof doc & { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 5;
  }
  autoTable(doc, { startY, head: [table.headers], body: table.rows.map(row => row.map(cell => cell.text)),
    theme: "striped", styles: { ...styles, fontSize: 8 }, headStyles: { ...styles, fillColor: [4, 120, 87] } });
  for (const section of table.sections || []) autoTable(doc, { head: [[{ content: section.title, colSpan: section.headers.length }], section.headers],
    body: section.rows.map(row => row.map(cell => cell.text)), styles: { ...styles, fontSize: 9 }, headStyles: styles,
    didDrawCell: data => {
      const scale = section.scoreScale;
      if (!scale || data.section !== "body" || data.column.index !== scale.column) return;
      const value = Number(section.rows[data.row.index]?.[scale.column]?.text);
      if (!Number.isFinite(value) || value < 0 || value > scale.max || scale.max <= 0) return;
      const x = data.cell.x + 2, y = data.cell.y + data.cell.height - 2, width = data.cell.width - 4;
      doc.setDrawColor(185, 200, 192); doc.setLineWidth(0.3); doc.line(x, y, x + width, y);
      doc.setDrawColor(4, 120, 87); doc.line(x, y, x + width * value / scale.max, y);
    } });
  if (table.summary?.length) autoTable(doc, { head: [["Ringkasan"]], body: table.summary.map(s => [s]),
    styles: { ...styles, fontSize: 9 }, headStyles: styles });
  if (table.notes) autoTable(doc, { head: [["Catatan atas laporan"]], body: [[table.notes]],
    styles: { ...styles, fontSize: 9 }, headStyles: styles, rowPageBreak: "auto" });
  if (table.signatureBlocks?.length) {
    let y = (doc as typeof doc & { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 10;
    if (y + 28 > doc.internal.pageSize.getHeight() - 15) { doc.addPage(); y = 20; }
    const width = (doc.internal.pageSize.getWidth() - 28) / table.signatureBlocks.length;
    doc.setFont("Amiri", "normal"); doc.setFontSize(10); doc.setTextColor(23, 43, 37);
    table.signatureBlocks.forEach((label, index) => {
      const center = 14 + width * (index + 0.5);
      doc.text(label, center, y + 4, { align: "center" });
      doc.line(center - width * 0.35, y + 24, center + width * 0.35, y + 24);
    });
  }
  }
  if (tables.some(item => item.identity?.length)) {
    const pages = doc.getNumberOfPages();
    for (let page = 1; page <= pages; page++) {
      doc.setPage(page); doc.setFont("Amiri", "normal"); doc.setFontSize(9); doc.setTextColor(80, 99, 90);
      doc.text("Halaman " + page + " dari " + pages, doc.internal.pageSize.getWidth() - 14,
        doc.internal.pageSize.getHeight() - 9, { align: "right" });
    }
  }
  doc.save(filename);
}
