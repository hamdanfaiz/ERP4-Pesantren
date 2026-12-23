export const billReminderStatusLabels = {
  queued: "Terjadwal", leased: "Diproses", sent: "Diterima penyedia", cancelled: "Dibatalkan",
  failed: "Gagal", review: "Perlu ditinjau",
} as const;

export type BillReminderStatus = keyof typeof billReminderStatusLabels;
export const billDeliveryLabels: Record<string, string> = {
  delivered: "Terkirim ke server penerima", delayed: "Pengiriman tertunda", bounced: "Ditolak server penerima",
  complained: "Dilaporkan sebagai spam", failed: "Pengiriman gagal", suppressed: "Pengiriman diblokir penyedia",
};

/** Summarize only the records returned by the bounded history endpoint. */
export function summarizeBillReminderStatuses(jobs: ReadonlyArray<{ status: string }>) {
  const counts: Record<BillReminderStatus, number> = {
    queued: 0, leased: 0, sent: 0, cancelled: 0, failed: 0, review: 0,
  };
  let unknown = 0;
  for (const job of jobs) {
    if (Object.prototype.hasOwnProperty.call(counts, job.status)) counts[job.status as BillReminderStatus]++;
    else unknown++;
  }
  return { counts, unknown };
}
