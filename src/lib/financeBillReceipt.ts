import type { ExportTable } from "../utils/accountingReportExport";
import { normalizeTenantTimeZone, tenantDate } from "./tenantTimeZone";
import type { ReportLetterhead } from "../utils/reportLetterhead";

type ReceiptBill = {
  santriName: string; type: string; period: string; amount: number; paidAmount: number; status: string;
  receiptNo?: string | null; paidAt?: string | null; paymentMethod?: string | null; lastPaymentAmount?: number | null;
};

export function buildBillReceipt(bill: ReceiptBill, institution: string, timeZone?: string): ExportTable {
  if (bill.status !== "paid" || !bill.receiptNo || !bill.paidAt || !Number.isSafeInteger(bill.paidAmount)
    || !Number.isSafeInteger(bill.amount) || bill.amount <= 0 || bill.paidAmount !== bill.amount
    || !Number.isFinite(Date.parse(bill.paidAt))) throw new Error("Kuitansi pelunasan belum tersedia.");
  const paymentDate = /^\d{4}-\d{2}-\d{2}$/.test(bill.paidAt) ? bill.paidAt
    : tenantDate(new Date(bill.paidAt), normalizeTenantTimeZone(timeZone));
  return {
    title: "Kuitansi pelunasan", subtitle: institution || "Pesantren",
    headers: ["Keterangan", "Nilai"], rows: [...[
      ["Nomor kuitansi", bill.receiptNo], ["Santri / calon santri", bill.santriName], ["Jenis tagihan", bill.type],
      ["Periode", bill.period], ["Tanggal pelunasan", paymentDate], ["Metode pelunasan", bill.paymentMethod || "—"],
    ].map(([label, value]) => [{ text: label }, { text: value }]),
      [{ text: "Total tagihan lunas (Rp)" }, { text: String(bill.paidAmount), numeric: true }],
    ],
  };
}

export function buildInstallmentReceipt(
  bill: Pick<ReceiptBill, "santriName" | "type" | "period">,
  payment: { receiptNo: string | null; amount: number; method: string | null; date: string },
  institution: string, timeZone?: string, letterhead?: ReportLetterhead,
): ExportTable {
  if (!payment.receiptNo || !Number.isSafeInteger(payment.amount) || payment.amount <= 0 || !Number.isFinite(Date.parse(payment.date)))
    throw new Error("Kuitansi pembayaran belum tersedia.");
  return {
    title: "Kuitansi pembayaran", subtitle: institution || "Pesantren", letterhead, headers: ["Keterangan", "Nilai"],
    rows: [...[
      ["Nomor kuitansi", payment.receiptNo], ["Santri / calon santri", bill.santriName],
      ["Jenis tagihan", bill.type], ["Periode", bill.period],
      ["Tanggal pembayaran", /^\d{4}-\d{2}-\d{2}$/.test(payment.date) ? payment.date
        : tenantDate(new Date(payment.date), normalizeTenantTimeZone(timeZone))],
      ["Metode pembayaran", payment.method || "—"],
    ].map(([label, value]) => [{ text: label }, { text: value }]),
    [{ text: "Nominal pembayaran (Rp)" }, { text: String(payment.amount), numeric: true }]],
  };
}
