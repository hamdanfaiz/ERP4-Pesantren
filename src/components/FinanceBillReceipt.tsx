import React, { useState } from "react";
import { Download, Printer } from "lucide-react";
import { buildBillReceipt, buildInstallmentReceipt } from "../lib/financeBillReceipt";
import { downloadAccountingPdf } from "../utils/accountingReportExport";
import { printReport } from "../utils/printReport";
import { useReportLetterhead } from "../hooks/useReportLetterhead";

export function FinanceBillReceipt({ bill, institution, timeZone }: {
  bill: Parameters<typeof buildBillReceipt>[0]; institution: string; timeZone?: string;
}) {
  const [error, setError] = useState("");
  const letterhead = useReportLetterhead();
  if (bill.status !== "paid" || !bill.receiptNo || !bill.paidAt) return null;
  async function output(format: "pdf" | "print") {
    try {
      setError("");
      const receipt = bill.lastPaymentAmount && bill.receiptNo && bill.paidAt
        ? buildInstallmentReceipt(bill, { receiptNo: bill.receiptNo, amount: bill.lastPaymentAmount,
          method: bill.paymentMethod || null, date: bill.paidAt }, institution, timeZone, letterhead)
        : buildBillReceipt(bill, institution, timeZone);
      const document = { ...receipt, letterhead };
      if (format === "print") printReport(document);
      else await downloadAccountingPdf(document, "kuitansi-pembayaran.pdf");
    } catch { setError("Kuitansi belum dapat disiapkan."); }
  }
  return <span className="inline-flex flex-col items-end gap-1">
    <span className="inline-flex flex-wrap gap-1">
    <button type="button" onClick={() => void output("print")} className="inline-flex items-center gap-1 rounded-md border px-2 py-1.5 text-xs font-semibold">
      <Printer className="h-3.5 w-3.5" /> Cetak
    </button>
    <button type="button" onClick={() => void output("pdf")} className="inline-flex items-center gap-1 rounded-md border px-2 py-1.5 text-xs font-semibold">
      <Download className="h-3.5 w-3.5" /> Kuitansi PDF
    </button>
    </span>
    {error && <span role="alert" className="text-xs text-rose-600">{error}</span>}
  </span>;
}
