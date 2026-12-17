export function buildFinanceInstallments(studentIds: string[], feeTypeReferenceId: string, period: string, total: number, dueDates: string[], paymentType?: "tuition") {
  const base = period.trim();
  const datesValid = dueDates.every((date, i) => /^\d{4}-\d{2}-\d{2}$/.test(date)
    && Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date
    && (i === 0 || date > dueDates[i - 1]));
  if (!studentIds.length || new Set(studentIds).size !== studentIds.length || !feeTypeReferenceId || !base || base.length > 55
    || dueDates.length < 2 || dueDates.length > 12 || !datesValid || studentIds.length * dueDates.length > 500
    || !Number.isSafeInteger(total) || total < dueDates.length || total > 999999999999) {
    throw new Error("Periksa santri, jenis tagihan, periode, total, dan urutan tanggal cicilan. Maksimal 500 tagihan per penerbitan.");
  }
  const quotient = Math.floor(total / dueDates.length), remainder = total % dueDates.length;
  return studentIds.flatMap((studentId) => dueDates.map((dueDate, i) => ({ studentId, feeTypeReferenceId,
    period: `${base} · Cicilan ${i + 1}/${dueDates.length}`, amount: quotient + (i < remainder ? 1 : 0), dueDate,
    ...(paymentType ? { paymentType } : {}) })));
}
