import type { MonthlyActivity, FinancialVisual } from "./accountingReportVisuals";

const escapeXml = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;")
  .replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
const declaration = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const relationships = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const packageRelationships = "http://schemas.openxmlformats.org/package/2006/relationships";

// Excel numbers have at most 15 significant digits. Keep larger amounts as
// exact text in the worksheet and omit the chart instead of rounding them.
export function canChartMonthlyActivity(points: MonthlyActivity[]): boolean {
  return points.length > 0 && points.length <= 120 && points.every(point =>
    /^\d{4}-(0[1-9]|1[0-2])-01$/.test(point.month) && [point.income, point.expense].every(value =>
      /^-?\d+$/.test(value) && value.replace(/^-?0*/, "").length <= 15));
}

export function monthlyWorkbookChart(points: MonthlyActivity[], sheetName: string, firstRow: number) {
  const sheet = "'" + sheetName.replace(/'/g, "''") + "'!";
  const lastRow = firstRow + points.length - 1;
  const formula = (column: string) => escapeXml(sheet + "$" + column + "$" + firstRow + ":$" + column + "$" + lastRow);
  const cache = (values: string[], numeric: boolean) => {
    const tag = numeric ? "numCache" : "strCache";
    return `<c:${tag}>${numeric ? "<c:formatCode>General</c:formatCode>" : ""}<c:ptCount val="${values.length}"/>`
      + values.map((value, i) => `<c:pt idx="${i}"><c:v>${escapeXml(value)}</c:v></c:pt>`).join("") + `</c:${tag}>`;
  };
  const series = (key: "income" | "expense", index: number, color: string) => {
    const column = index === 0 ? "B" : "C";
    const label = index === 0 ? "Penghasilan" : "Beban";
    return `<c:ser><c:idx val="${index}"/><c:order val="${index}"/>`
      + `<c:tx><c:strRef><c:f>${escapeXml(sheet + "$" + column + "$" + (firstRow - 1))}</c:f>${cache([label], false)}</c:strRef></c:tx>`
      + `<c:spPr><a:ln w="28575"><a:solidFill><a:srgbClr val="${color}"/></a:solidFill></a:ln></c:spPr>`
      + `<c:cat><c:strRef><c:f>${formula("A")}</c:f>${cache(points.map(p => p.month.slice(0, 7)), false)}</c:strRef></c:cat>`
      + `<c:val><c:numRef><c:f>${formula(column)}</c:f>${cache(points.map(p => p[key]), true)}</c:numRef></c:val></c:ser>`;
  };
  const chart = declaration + `<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="${relationships}">`
    + '<c:chart><c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:r><a:t>Penghasilan dan beban bulanan</a:t></a:r></a:p></c:rich></c:tx></c:title>'
    + '<c:plotArea><c:layout/><c:lineChart><c:grouping val="standard"/>' + series("income", 0, "047857") + series("expense", 1, "2563EB")
    + '<c:marker val="1"/><c:axId val="100"/><c:axId val="200"/></c:lineChart>'
    + '<c:catAx><c:axId val="100"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:axPos val="b"/><c:tickLblPos val="nextTo"/><c:crossAx val="200"/><c:crosses val="autoZero"/><c:auto val="1"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/></c:catAx>'
    + '<c:valAx><c:axId val="200"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:axPos val="l"/><c:majorGridlines/><c:numFmt formatCode="#,##0" sourceLinked="0"/><c:tickLblPos val="nextTo"/><c:crossAx val="100"/><c:crosses val="autoZero"/><c:crossBetween val="between"/></c:valAx>'
    + '</c:plotArea><c:legend><c:legendPos val="b"/><c:layout/></c:legend><c:plotVisOnly val="1"/></c:chart></c:chartSpace>';
  return chart;
}

// Each chart references the exact values printed in the worksheet.
export function visualWorkbookChart(visual: FinancialVisual, sheetName: string, firstRow: number): string | null {
  const points = visual.series.points;
  if (!points.length || points.length > 100 || points.some(p => !/^-?\d+$/.test(p.amount)
    || p.amount.replace(/^-?0*/, "").length > 15)) return null;
  const sheet = "'" + sheetName.replace(/'/g, "''") + "'!";
  const formula = (column: string) => escapeXml(sheet + "$" + column + "$" + firstRow + ":$" + column + "$" + (firstRow + points.length - 1));
  const cache = (numeric: boolean) => {
    const tag = numeric ? "numCache" : "strCache";
    return `<c:${tag}>${numeric ? "<c:formatCode>General</c:formatCode>" : ""}<c:ptCount val="${points.length}"/>`
      + points.map((p, i) => `<c:pt idx="${i}"><c:v>${escapeXml(numeric ? p.amount : p.label)}</c:v></c:pt>`).join("") + `</c:${tag}>`;
  };
  return declaration + `<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">`
    + `<c:chart><c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:r><a:t>${escapeXml(visual.title)}</a:t></a:r></a:p></c:rich></c:tx></c:title>`
    + '<c:plotArea><c:layout/><c:barChart><c:barDir val="bar"/><c:grouping val="clustered"/><c:ser><c:idx val="0"/><c:order val="0"/>'
    + '<c:spPr><a:solidFill><a:srgbClr val="047857"/></a:solidFill></c:spPr>'
    + `<c:cat><c:strRef><c:f>${formula("A")}</c:f>${cache(false)}</c:strRef></c:cat>`
    + `<c:val><c:numRef><c:f>${formula("B")}</c:f>${cache(true)}</c:numRef></c:val></c:ser>`
    + '<c:axId val="100"/><c:axId val="200"/></c:barChart>'
    + '<c:catAx><c:axId val="100"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:axPos val="l"/><c:crossAx val="200"/><c:crosses val="autoZero"/></c:catAx>'
    + '<c:valAx><c:axId val="200"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:axPos val="b"/><c:majorGridlines/><c:numFmt formatCode="#,##0" sourceLinked="0"/><c:crossAx val="100"/><c:crosses val="autoZero"/></c:valAx>'
    + '</c:plotArea><c:plotVisOnly val="1"/></c:chart></c:chartSpace>';
}

export function workbookChartParts(charts: { xml: string; anchorRow: number; title: string }[]) {
  const drawing = declaration + `<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">`
    + charts.map((chart, i) => {
      const anchorRow = chart.anchorRow;
      return `<xdr:twoCellAnchor><xdr:from><xdr:col>0</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${anchorRow}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from>`
    + `<xdr:to><xdr:col>8</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${anchorRow + 18}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:to>`
    + `<xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="${i + 2}" name="${escapeXml(chart.title)}"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr>`
    + '<xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart">'
    + `<c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:r="${relationships}" r:id="rId${i + 1}"/>`
    + '</a:graphicData></a:graphic></xdr:graphicFrame><xdr:clientData/></xdr:twoCellAnchor>';
    }).join("") + '</xdr:wsDr>';
  const rel = (items: { type: string; target: string }[]) => declaration + `<Relationships xmlns="${packageRelationships}">`
    + items.map((item, i) => `<Relationship Id="rId${i + 1}" Type="${relationships}/${item.type}" Target="${item.target}"/>`).join("") + "</Relationships>";
  return {
    ...Object.fromEntries(charts.map((chart, i) => [`xl/charts/chart${i + 1}.xml`, chart.xml])),
    "xl/drawings/drawing1.xml": drawing,
    "xl/drawings/_rels/drawing1.xml.rels": rel(charts.map((_, i) => ({ type: "chart", target: `../charts/chart${i + 1}.xml` }))),
    "xl/worksheets/_rels/sheet1.xml.rels": rel([{ type: "drawing", target: "../drawings/drawing1.xml" }]),
  };
}
