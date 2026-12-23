"""Read generated workbooks with an independent Office Open XML reader."""
import sys
from pathlib import Path

from openpyxl import load_workbook
from openpyxl.utils.cell import range_boundaries

directory = Path(sys.argv[1])
for filename in ("single.xlsx", "multiple.xlsx"):
    book = load_workbook(directory / filename)
    charts = [(sheet, chart) for sheet in book for chart in sheet._charts]
    assert len(charts) == 1, (filename, len(charts))
    sheet, chart = charts[0]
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
print("Grafik Excel dan referensi sel tervalidasi.")
