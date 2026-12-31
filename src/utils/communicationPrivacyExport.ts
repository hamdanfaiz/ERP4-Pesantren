export type CommunicationPrivacyAuditEvent = {
  status: string;
  actorRole: string;
  created_at: string;
};

export type CommunicationPrivacyAuditRequest = {
  case_reference: string;
  request_type: string;
  status: string;
  created_at: string;
  events: CommunicationPrivacyAuditEvent[];
};

export const COMMUNICATION_PRIVACY_AUDIT_HEADERS = [
  "Referensi kasus",
  "Jenis permintaan",
  "Status saat ini",
  "Dibuat pada (UTC)",
  "Status riwayat",
  "Waktu perubahan (UTC)",
  "Peran petugas",
];

const requestTypeLabels: Record<string, string> = {
  access: "Akses",
  correction: "Koreksi",
  deletion: "Penghapusan",
  withdrawal: "Penarikan persetujuan",
  other: "Lainnya",
};

const statusLabels: Record<string, string> = {
  received: "Diterima",
  verified: "Terverifikasi",
  in_review: "Ditinjau",
  completed: "Selesai",
  rejected: "Ditolak",
};

function label(labels: Record<string, string>, value: string) {
  return labels[value] || value;
}

/** Projects only audit metadata visible in the current page; actor names and request content stay out. */
export function buildCommunicationPrivacyAuditRows(requests: CommunicationPrivacyAuditRequest[]) {
  return requests.flatMap((request) => {
    const events = request.events.length ? request.events : [null];
    return events.map((event) => ({
      "Referensi kasus": request.case_reference,
      "Jenis permintaan": label(requestTypeLabels, request.request_type),
      "Status saat ini": label(statusLabels, request.status),
      "Dibuat pada (UTC)": request.created_at,
      "Status riwayat": event ? label(statusLabels, event.status) : "",
      "Waktu perubahan (UTC)": event?.created_at || "",
      "Peran petugas": event?.actorRole || "",
    }));
  });
}

