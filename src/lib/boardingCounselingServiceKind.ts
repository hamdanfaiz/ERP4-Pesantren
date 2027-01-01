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

export const MEDIATION_ISSUES = [
  ["miscommunication", "Kesalahpahaman"],
  ["peer-conflict", "Konflik antarteman"],
  ["boundary-concern", "Batasan dan perilaku"],
  ["other", "Lainnya"],
] as const;

export const MEDIATION_OUTCOMES = [
  ["agreement", "Ada kesepakatan"],
  ["follow-up", "Perlu tindak lanjut"],
  ["no-agreement", "Belum ada kesepakatan"],
] as const;

export const HOME_VISIT_PURPOSES = [
  ["family-support", "Koordinasi dukungan keluarga"],
  ["adaptation", "Pendampingan adaptasi"],
  ["attendance", "Tindak lanjut kehadiran"],
  ["follow-up", "Pemantauan tindak lanjut"],
] as const;

export const HOME_VISIT_ATTENDEES = [
  ["student", "Santri"],
  ["guardian", "Wali"],
  ["counselor", "Konselor"],
  ["family-member", "Anggota keluarga"],
] as const;

export const HOME_VISIT_OUTCOMES = [
  ["support-agreed", "Dukungan disepakati"],
  ["follow-up-needed", "Perlu tindak lanjut"],
  ["external-referral", "Perlu rujukan lanjutan"],
  ["no-contact", "Belum dapat bertemu"],
] as const;

export const HOME_VISIT_DOCUMENTATION_CONSENT = [
  ["not-requested", "Belum diminta"],
  ["obtained", "Persetujuan Wali sudah diperoleh"],
  ["not-granted", "Wali tidak menyetujui dokumentasi"],
] as const;

export type CounselingServiceDetails = {
  mediation: {
    issue: string;
    studentPerspective: string;
    outcome: string;
    studentCommitment: string;
  };
  home_visit: {
    purpose: string;
    address: string;
    attendees: string[];
    outcome: string;
    agreedActions: string;
    documentationConsent: string;
  };
};

const listed = (choices: ReadonlyArray<readonly [string, string]>, value: unknown) =>
  typeof value === "string" && choices.some(([code]) => code === value);

const boundedText = (value: unknown, max: number) =>
  typeof value === "string" ? value.trim().replace(/\r\n?/g, "\n").slice(0, max) : "";

/**
 * Formats the structured service form into the existing encrypted note field.
 * No new plaintext data column is introduced; the server revalidates this form
 * before encrypting and persisting the note.
 */
export function composeCounselingServiceNote(
  serviceKind: CounselingServiceKind,
  value: unknown,
  additionalNote: unknown,
): string | null {
  const extra = boundedText(additionalNote, 2500);
  if (serviceKind === "individual") return extra || null;
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const details = value as Record<string, unknown>;
  let sections: Array<[string, string]>;
  if (serviceKind === "mediation") {
    const issue = details.issue;
    const outcome = details.outcome;
    const studentPerspective = boundedText(details.studentPerspective, 1800);
    const studentCommitment = boundedText(details.studentCommitment, 1200);
    if (!listed(MEDIATION_ISSUES, issue) || !listed(MEDIATION_OUTCOMES, outcome)
      || studentPerspective.length < 10 || studentCommitment.length < 5) return null;
    sections = [
      ["Jenis masalah", MEDIATION_ISSUES.find(([code]) => code === issue)?.[1] || ""],
      ["Perspektif dan kebutuhan Santri ini", studentPerspective],
      ["Hasil mediasi", MEDIATION_OUTCOMES.find(([code]) => code === outcome)?.[1] || ""],
      ["Komitmen Santri ini", studentCommitment],
    ];
  } else {
    const purpose = details.purpose;
    const outcome = details.outcome;
    const documentationConsent = details.documentationConsent;
    const address = boundedText(details.address, 300);
    const agreedActions = boundedText(details.agreedActions, 1200);
    const consentHeader = "Persetujuan dokumentasi Wali:";
    const attendees = Array.isArray(details.attendees)
      ? [...new Set(details.attendees.filter((item): item is string => typeof item === "string"))] : [];
    if (!listed(HOME_VISIT_PURPOSES, purpose) || !listed(HOME_VISIT_OUTCOMES, outcome)
      || !listed(HOME_VISIT_DOCUMENTATION_CONSENT, documentationConsent)
      || !address || attendees.length < 1 || attendees.length > HOME_VISIT_ATTENDEES.length
      || attendees.some((item) => !listed(HOME_VISIT_ATTENDEES, item)) || agreedActions.length < 5
      // Reserve this header for the server-validated structured field so an
      // additional free-text note cannot forge attachment documentation consent.
      || [address, agreedActions, extra].some((item) => item.includes(consentHeader))) return null;
    sections = [
      ["Tujuan kunjungan", HOME_VISIT_PURPOSES.find(([code]) => code === purpose)?.[1] || ""],
      ["Lokasi kunjungan", address],
      ["Pihak yang hadir", attendees.map((item) => HOME_VISIT_ATTENDEES.find(([code]) => code === item)?.[1]).filter(Boolean).join(", ")],
      ["Hasil kunjungan", HOME_VISIT_OUTCOMES.find(([code]) => code === outcome)?.[1] || ""],
      ["Tindak lanjut yang disepakati", agreedActions],
      ["Persetujuan dokumentasi Wali", HOME_VISIT_DOCUMENTATION_CONSENT.find(([code]) => code === documentationConsent)?.[1] || ""],
    ];
  }
  if (extra) sections.push(["Catatan tambahan", extra]);
  const note = sections.map(([label, detail]) => `${label}:\n${detail}`).join("\n\n");
  return new TextEncoder().encode(note).length <= 5000 ? note : null;
}

export function isCounselingServiceKind(value: unknown): value is CounselingServiceKind {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(COUNSELING_SERVICE_KINDS, value);
}

export function counselingServiceKindLabel(value: unknown) {
  return isCounselingServiceKind(value) ? COUNSELING_SERVICE_KINDS[value].label : COUNSELING_SERVICE_KINDS.individual.label;
}
