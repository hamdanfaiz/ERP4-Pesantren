import { counselingServiceKindLabel, type CounselingServiceKind } from "./boardingCounselingServiceKind";

export type CounselingConsentPresentation = {
  consentTextVersion: string;
  requesterName: string;
  serviceKind: CounselingServiceKind;
  caseVisibility: "restricted" | "assigned_counselors";
  assignedCounselorUserIds: string[];
  assignedCounselorNames: string[];
};

// Bump this version whenever the meaning of the consent disclosure changes.
export const COUNSELING_CONSENT_TEXT_VERSION = "v2";

export type CounselingConsentDisclosure = {
  version: string;
  paragraphs: string[];
  canDecide: boolean;
};

function displayName(value: unknown) {
  return typeof value === "string" ? value.trim().replace(/\s+/g, " ").slice(0, 120) : "";
}

export function counselingConsentDisclosure(
  request: CounselingConsentPresentation,
): CounselingConsentDisclosure | null {
  if (request.consentTextVersion !== COUNSELING_CONSENT_TEXT_VERSION) return null;

  const verifiedRequesterName = displayName(request.requesterName);
  const requesterName = verifiedRequesterName || "Pencatat sesi";
  const assignedNames = (request.assignedCounselorNames || []).map(displayName).filter(Boolean);
  const recipientListVerified = request.caseVisibility !== "assigned_counselors"
    || (request.assignedCounselorUserIds.length > 0 && assignedNames.length === request.assignedCounselorUserIds.length);
  const additionalReaders = request.caseVisibility === "assigned_counselors"
    ? assignedNames.length
      ? `Selain pencatat sesi, konselor yang dipilih secara khusus untuk kasus ini adalah ${assignedNames.join(", ")}.`
      : "Selain pencatat sesi, terdapat konselor lain yang dipilih untuk kasus ini; identitasnya belum dapat diverifikasi. Hubungi Admin sebelum menyetujui."
    : "Tidak ada konselor tambahan yang dipilih untuk kasus ini.";
  const servicePurpose = request.serviceKind === "mediation"
    ? "Catatan mediasi dibuat terpisah untuk Santri ini. Catatan tidak memuat identitas atau isi konseling pihak lain; setiap peserta memiliki permintaan persetujuan dan catatan tersendiri."
    : request.serviceKind === "home_visit"
      ? "Kunjungan rumah hanya dilakukan setelah persetujuan Santri dan Wali terpilih. Lampiran foto atau dokumen, bila diperlukan, dikelola terpisah dan privat pada kasus ini."
      : "Layanan ini dicatat sebagai sesi konseling individual.";

  return {
    version: COUNSELING_CONSENT_TEXT_VERSION,
    canDecide: Boolean(verifiedRequesterName) && recipientListVerified,
    paragraphs: [
      `Permintaan diajukan oleh ${requesterName}. ${additionalReaders}`,
      `Jenis layanan: ${counselingServiceKindLabel(request.serviceKind)}. ${servicePurpose}`,
      `Catatan mentah sesi ini dapat dibaca oleh pencatat sesi (${requesterName})${request.caseVisibility === "assigned_counselors" && assignedNames.length
        ? `, konselor terpilih (${assignedNames.join(", ")})`
        : ""}, serta Admin/SuperAdmin pada tenant yang memiliki izin khusus. Catatan mentah tidak tersedia di portal Santri atau Wali.`,
      "Setuju atau tidak setuju secara sukarela. Persetujuan harus diberikan sebelum waktu mulai yang dijadwalkan dan hanya berlaku untuk sesi serta Wali yang dipilih pada permintaan ini. Menarik persetujuan sebelum waktu mulai akan membatalkan izin mencatat sesi. Jika jadwal berubah, konselor harus mengirim permintaan baru.",
    ],
  };
}
