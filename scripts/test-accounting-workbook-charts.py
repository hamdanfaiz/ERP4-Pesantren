"""Read generated workbooks with an independent Office Open XML reader."""
import sys
from pathlib import Path

from openpyxl import load_workbook
from openpyxl.utils.cell import range_boundaries

directory = Path(sys.argv[1])
for filename in ("single.xlsx", "multiple.xlsx"):
    book = load_workbook(directory / filename)
    charts = [(sheet, chart) for sheet in book for chart in sheet._charts]
    assert len(charts) == 3, (filename, len(charts))
    for (sheet, chart), expected in zip(charts[:2], ((200000, 50000), (205000, 77000))):
        assert len(chart.series) == 1
        series = chart.series[0]
        name, address = series.val.numRef.f.rsplit("!", 1)
        assert name.strip("'") == sheet.title
        left, top, right, bottom = range_boundaries(address.replace("$", ""))
        assert left == right and bottom == top + 1
        assert tuple(sheet.cell(row, left).value for row in range(top, bottom + 1)) == expected
        assert series.cat.strRef is not None
    sheet, chart = charts[2]
    assert len(chart.series) == 2
    for series, expected in zip(chart.series, ((125000, 80000), (45000, 32000))):
        formula = series.val.numRef.f
        name, address = formula.rsplit("!", 1)
        assert name.strip("'") == sheet.title
        left, top, right, bottom = range_boundaries(address.replace("$", ""))
        assert left == right and bottom == top + 1
        assert tuple(sheet.cell(row, left).value for row in range(top, bottom + 1)) == expected
    assert chart.series[0].cat.strRef is not None

book = load_workbook(directory / "precision.xlsx")
assert not any(sheet._charts for sheet in book)
assert any("Grafik Excel tidak dibuat" in str(cell.value) for sheet in book for row in sheet for cell in row)

for filename in ("scores-single.xlsx", "scores-multiple.xlsx"):
    book = load_workbook(directory / filename)
    bars = [(sheet, rule_range, rule) for sheet in book for rule_range in sheet.conditional_formatting
            for rule in sheet.conditional_formatting[rule_range]]
    assert len(bars) == 1, (filename, bars)
    sheet, rule_range, rule = bars[0]
    assert rule.type == "dataBar"
    assert [(value.type, value.val) for value in rule.dataBar.cfvo] == [("num", 0), ("num", 100)]
    left, top, right, bottom = range_boundaries(str(rule_range.sqref))
    assert left == right == 2 and bottom == top + 1
    assert [sheet.cell(row, left).value for row in range(top, bottom + 1)] == [80, 100]
print("Grafik Excel dan referensi sel tervalidasi.")
