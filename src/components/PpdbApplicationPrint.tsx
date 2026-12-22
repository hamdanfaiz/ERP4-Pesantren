import React, { useState } from "react";
import { Download, Printer } from "lucide-react";
import { buildPpdbApplicationPrint } from "../lib/ppdbApplicationPrint";
import { useReportLetterhead } from "../hooks/useReportLetterhead";
import { downloadAccountingPdf } from "../utils/accountingReportExport";
import { printReport } from "../utils/printReport";

export function PpdbApplicationPrint({ candidate, contact, selectionStatus, stageLabel }: {
  candidate: Parameters<typeof buildPpdbApplicationPrint>[0]; contact: boolean; selectionStatus: boolean; stageLabel?: string;
}) {
  const letterhead = useReportLetterhead();
  const [error, setError] = useState("");
  async function output(format: "print" | "pdf") {
    try {
      setError("");
      const document = buildPpdbApplicationPrint(candidate, { contact, selectionStatus, stageLabel }, letterhead);
      if (format === "print") printReport(document);
      else await downloadAccountingPdf(document, "formulir-pendaftaran-ppdb.pdf");
    } catch { setError("Formulir belum dapat disiapkan. Silakan coba kembali."); }
  }
  return <div className="space-y-2">
    <div className="flex flex-wrap gap-2">
      <button type="button" onClick={() => void output("print")} className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium dark:border-slate-600"><Printer size={16} /> Cetak formulir</button>
      <button type="button" onClick={() => void output("pdf")} className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium dark:border-slate-600"><Download size={16} /> Formulir PDF</button>
    </div>
    {error && <p role="alert" className="text-sm text-rose-600 dark:text-rose-300">{error}</p>}
  </div>;
}
