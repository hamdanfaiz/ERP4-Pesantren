export type DashboardOperationalSignalKind =
  | "pending-admissions"
  | "payment-verification"
  | "open-bills"
  | "negative-cashflow";

export type DashboardOperationalSignalExplanation = {
  source: string;
  trigger: string;
};

const explanations: Record<DashboardOperationalSignalKind, DashboardOperationalSignalExplanation> = {
  "pending-admissions": {
    source: "Penerimaan Santri",
    trigger: "Ada calon santri yang masih berada dalam proses seleksi.",
  },
  "payment-verification": {
    source: "Finance",
    trigger: "Ada pembayaran yang menunggu pemeriksaan petugas.",
  },
  "open-bills": {
    source: "Finance",
    trigger: "Ada tagihan yang belum berstatus lunas; jumlah mengikuti sisa tagihan tercatat.",
  },
  "negative-cashflow": {
    source: "Accounting",
    trigger: "Pendapatan dan titipan masuk dikurangi pengeluaran tercatat bernilai negatif pada rentang yang dipilih. Nilai ini bukan saldo bank.",
  },
};

export function dashboardOperationalSignalExplanation(
  kind: DashboardOperationalSignalKind,
): DashboardOperationalSignalExplanation {
  return explanations[kind];
}
