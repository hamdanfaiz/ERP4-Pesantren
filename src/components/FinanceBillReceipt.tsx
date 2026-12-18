import React, { useState } from "react";
import { Download } from "lucide-react";
import { buildBillReceipt } from "../lib/financeBillReceipt";
import { downloadAccountingPdf } from "../utils/accountingReportExport";

export function FinanceBillReceipt({ bill, institution, timeZone }: {
  bill: Parameters<typeof buildBillReceipt>[0]; institution: string; timeZone?: string;
}) {
  const [error, setError] = useState("");
  if (bill.status !== "paid" || !bill.receiptNo || !bill.paidAt) return null;
  async function download() {
    try {
      setError("");
      await downloadAccountingPdf(buildBillReceipt(bill, institution, timeZone), "kuitansi-pembayaran.pdf");
    } catch { setError("Kuitansi belum dapat diunduh."); }
  }
  return <span className="inline-flex flex-col items-end gap-1">
    <button type="button" onClick={() => void download()} className="inline-flex items-center gap-1 rounded-md border px-2 py-1.5 text-xs font-semibold">
      <Download className="h-3.5 w-3.5" /> Kuitansi PDF
    </button>
    {error && <span role="alert" className="text-xs text-rose-600">{error}</span>}
  </span>;
}
