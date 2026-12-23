import type { MonthlyActivity } from "./accountingReportVisuals";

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

export function monthlyWorkbookChart(points: MonthlyActivity[], sheetName: string, firstRow: number, anchorRow: number) {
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
  const drawing = declaration + `<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">`
    + `<xdr:twoCellAnchor><xdr:from><xdr:col>0</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${anchorRow}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from>`
    + `<xdr:to><xdr:col>8</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${anchorRow + 18}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:to>`
    + '<xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="2" name="Grafik bulanan"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr>'
    + '<xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart">'
    + `<c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:r="${relationships}" r:id="rId1"/>`
    + '</a:graphicData></a:graphic></xdr:graphicFrame><xdr:clientData/></xdr:twoCellAnchor></xdr:wsDr>';
  const rel = (type: string, target: string) => declaration + `<Relationships xmlns="${packageRelationships}">`
    + `<Relationship Id="rId1" Type="${relationships}/${type}" Target="${target}"/></Relationships>`;
  return {
    "xl/charts/chart1.xml": chart,
    "xl/drawings/drawing1.xml": drawing,
    "xl/drawings/_rels/drawing1.xml.rels": rel("chart", "../charts/chart1.xml"),
    "xl/worksheets/_rels/sheet1.xml.rels": rel("drawing", "../drawings/drawing1.xml"),
  };
}
