export const COUNSELING_SERVICE_KINDS = {
  individual: {
    label: "Konseling individu",
    guidance: "Catat pokok layanan dan tindak lanjut seperlunya.",
    noteTemplate: "Fokus layanan:\n\nRingkasan dan langkah yang disepakati:\n\nTindak lanjut:\n",
  },
  mediation: {
    label: "Mediasi · catatan per Santri",
    guidance: "Persetujuan berlaku untuk Santri dan Wali terpilih pada permintaan ini. Catat hanya perspektif Santri ini; jangan tulis identitas atau isi catatan pihak lain. Untuk tiap peserta, kirim permintaan dan catatan terpisah.",
    noteTemplate: "Rujukan internal non-identifying (opsional):\n\nPerspektif dan kebutuhan Santri ini:\n\nKesepakatan untuk Santri ini:\n\nTindak lanjut:\n",
  },
  home_visit: {
    label: "Kunjungan rumah",
    guidance: "Persetujuan Santri dan Wali terpilih wajib lengkap sebelum kunjungan. Foto/dokumen hanya dapat dilampirkan setelah konselor mengaktifkan lampiran pada kasus ini.",
    noteTemplate: "Tujuan kunjungan:\n\nPihak yang hadir dan menyetujui:\n\nRingkasan kunjungan:\n\nDukungan atau tindak lanjut:\n",
  },
} as const;

export type CounselingServiceKind = keyof typeof COUNSELING_SERVICE_KINDS;

export function isCounselingServiceKind(value: unknown): value is CounselingServiceKind {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(COUNSELING_SERVICE_KINDS, value);
}

export function counselingServiceKindLabel(value: unknown) {
  return isCounselingServiceKind(value) ? COUNSELING_SERVICE_KINDS[value].label : COUNSELING_SERVICE_KINDS.individual.label;
}
