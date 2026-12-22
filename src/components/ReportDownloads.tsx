import { useState } from "react";
import { downloadAccountingPdf, downloadAccountingWorkbook, type ExportTable } from "../utils/accountingReportExport";
import { printReport } from "../utils/printReport";

const button = "rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100";

export function ReportDownloads({ table, filename, printable = false }: { table: ExportTable; filename: string; printable?: boolean }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function download(format: "pdf" | "xlsx" | "print") {
    setError(""); setBusy(true);
    try {
      if (format === "pdf") await downloadAccountingPdf(table, filename + ".pdf");
      else if (format === "xlsx") downloadAccountingWorkbook(table, filename + ".xlsx");
      else printReport(table);
    } catch { setError("Laporan belum dapat diunduh atau dicetak."); }
    finally { setBusy(false); }
  }
  return <div className="flex flex-wrap items-center gap-2">
    <button type="button" className={button} disabled={busy} onClick={() => void download("pdf")}>Unduh PDF</button>
    <button type="button" className={button} disabled={busy} onClick={() => void download("xlsx")}>Unduh Excel</button>
    {printable && <button type="button" className={button} disabled={busy} onClick={() => void download("print")}>Cetak</button>}
    {error && <span role="alert">{error}</span>}
  </div>;
}
