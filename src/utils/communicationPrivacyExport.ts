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

export type CommunicationTicketAuditEvent = {
  eventType: string;
  fromStatus: string | null;
  toStatus: string;
  actorRole: string;
  createdAt: string;
};

export type CommunicationTicketAuditRecord = {
  id: string;
  category: string;
  status: string;
  createdAt: string;
  resolvedAt: string | null;
  events: CommunicationTicketAuditEvent[];
};

export const COMMUNICATION_TICKET_AUDIT_HEADERS = [
  "ID tiket internal",
  "Kategori",
  "Status tiket",
  "Dibuat pada (UTC)",
  "Selesai pada (UTC)",
  "Jenis perubahan",
  "Status sebelumnya",
  "Status tercatat",
  "Waktu perubahan (UTC)",
  "Peran petugas",
];

const ticketCategories: Record<string, string> = {
  Teknis: "Teknis",
  Akademik: "Akademik",
  Asrama: "Asrama",
  Keuangan: "Keuangan",
  Lainnya: "Lainnya",
};

const ticketStatuses: Record<string, string> = {
  open: "Terbuka",
  in_progress: "Diproses",
  resolved: "Selesai",
  closed: "Ditutup",
};

const ticketEventTypes: Record<string, string> = {
  created: "Tiket dibuat",
  status_changed: "Status diubah",
};

const ticketAuditRoles = new Set([
  "Admin",
  "Super Admin",
  "Ustadz",
  "Santri",
  "Wali Santri",
  "Pegawai",
  "Pengguna berizin",
]);

/** Exports only metadata for tickets the authorized user already loaded; never exports names or free-text content. */
export function buildCommunicationTicketAuditRows(tickets: CommunicationTicketAuditRecord[]) {
  return tickets.flatMap((ticket) => {
    const events: Array<CommunicationTicketAuditEvent | null> = ticket.events.length ? ticket.events : [null];
    return events.map((event) => ({
      "ID tiket internal": ticket.id,
      "Kategori": ticketCategories[ticket.category] || "Lainnya",
      "Status tiket": ticketStatuses[ticket.status] || "Status tercatat",
      "Dibuat pada (UTC)": ticket.createdAt,
      "Selesai pada (UTC)": ticket.resolvedAt || "",
      "Jenis perubahan": event ? ticketEventTypes[event.eventType] || "Perubahan tercatat" : "",
      "Status sebelumnya": event?.fromStatus ? ticketStatuses[event.fromStatus] || "Status sebelumnya" : "",
      "Status tercatat": event ? ticketStatuses[event.toStatus] || "Status tercatat" : "",
      "Waktu perubahan (UTC)": event?.createdAt || "",
      "Peran petugas": event ? (ticketAuditRoles.has(event.actorRole) ? event.actorRole : "Pengguna berizin") : "",
    }));
  });
}
