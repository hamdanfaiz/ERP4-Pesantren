import { serviceIsOnline } from "../lib/serviceConnection";
import { publicRuntimeConfigValue } from "../runtimeConfig";
import { toERPUserMessage } from "../utils/userMessages";
import { legacyArchiveImportEnabled } from "../runtimeBackend";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { formatTenantDateTime, normalizeTenantTimeZone, tenantLocalDateTimeToIso } from "../lib/tenantTimeZone";
import { AlertCircle, CalendarDays, CheckCircle2, LifeBuoy, Loader2, Megaphone, MessageSquare, Paperclip, Plus, RefreshCw, Send, X } from "lucide-react";
import { getAccessToken } from "../authSession";
import { pendingMutationIds } from "../utils/pendingMutationId";
import { useAuth } from "../contexts/AuthContext";
import { ERPFeatureStatus, ERPLoadingSkeleton } from "../components/ERPDesignSystem";
import { ERPSectionNavigation, groupERPSections } from "../components/ERPSectionNavigation";
import { isRolePermissionAllowed } from "../rbac";
import { canQueueCommunicationTicket, queueCommunicationTicket, TICKET_CATEGORIES } from "../lib/offlineCommunicationTickets";
import { offlineDeviceEnabled } from "../lib/offlineOutbox";
import { CommunicationPrivacyWorkspace } from "../components/CommunicationPrivacyWorkspace";
import { downloadTransferCsv } from "../utils/dataTransferCsv";
import { buildCommunicationAuditEvidencePackage, buildCommunicationPrivacyAuditRows, buildCommunicationTicketAuditRows, COMMUNICATION_TICKET_AUDIT_HEADERS, type CommunicationAuditAccessReview, type CommunicationPrivacyAuditRequest, type CommunicationTicketAuditRecord } from "../utils/communicationPrivacyExport";

type CommunicationTab = "announcements" | "helpdesk" | "messages" | "permits" | "templates" | "privacy-requests";
const COMMUNICATION_TABS: Array<{ id: CommunicationTab; label: string }> = [
  { id: "announcements", label: "Pengumuman" },
  { id: "helpdesk", label: "Bantuan & Helpdesk" },
  { id: "privacy-requests", label: "Permintaan hak data" },
  { id: "messages", label: "Pesan Langsung" },
  { id: "permits", label: "Perizinan" },
  { id: "templates", label: "Templat" },
];

type Announcement = {
  id: string;
  title: string;
  content: string;
  target: string;
  targetLabel?: string;
  date: string;
  status: string;
  readCount?: number;
  totalTarget?: number;
  readByCurrentUser: boolean;
  acknowledgedBy: string[];
  isUrgent?: boolean;
  scheduledAt?: string | null;
  deliveryManaged?: boolean;
  recurrenceInterval?: string | null;
  recurrenceRemaining?: number;
  attachment?: { name: string; size: number } | null;
};

async function announcementPdfPayload(file: File) {
  if (!/\.pdf$/i.test(file.name) || file.size < 5 || file.size > 3 * 1024 * 1024) throw new Error("Pilih berkas PDF maksimal 3 MB.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 8192) binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
  return { name: file.name, base64: btoa(binary) };
}

async function downloadAnnouncementPdf(id: string, name: string) {
  const token = await getAccessToken();
  if (!token) throw new Error("Sesi Anda telah berakhir. Silakan masuk kembali.");
  const response = await fetch(`/api/communication/announcements/${encodeURIComponent(id)}/attachment`, {
    headers: { Authorization: "Bearer " + token }, cache: "no-store",
  });
  if (!response.ok) throw new Error("Lampiran belum dapat dibuka.");
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement("a");
  link.href = url; link.download = name; link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

type Ticket = {
  id: string;
  subject: string;
  category: string;
  description: string;
  status: string;
  requestedByName: string;
  assignedToUserId: string | null;
  assignedToName: string | null;
  resolvedAt: string | null;
  createdAt: string;
  events: TicketEvent[];
};

type TicketEvent = {
  id: string;
  eventType: "created" | "status_changed" | "assigned";
  fromStatus: string | null;
  toStatus: string;
  previousAssigneeName?: string | null;
  assigneeName?: string | null;
  actorDisplayName: string;
  actorRole: string;
  createdAt: string;
};

type DirectMessage = {
  id: string;
  fromUserId: string;
  fromName: string;
  toUserId: string;
  toName: string;
  body: string;
  status: string;
  createdAt: string;
};

type Template = { id: string; name: string; content: string; status: string };
type DirectoryUser = { userId: string; name: string; role: string };
type PermitRow = { id: string; santriName: string; nis?: string; room?: string; type: string; reason: string; status: string; startDate?: string; endDate?: string };

const SUPABASE_COMMUNICATION_IMPORT = legacyArchiveImportEnabled;
const TICKET_STATUS_LABEL: Record<string, string> = {
  open: "Terbuka",
  in_progress: "Diproses",
  resolved: "Selesai",
  closed: "Ditutup",
};
const COMMUNICATION_STATUS_LABEL: Record<string, string> = {
  draft: "Draf",
  scheduled: "Terjadwal",
  published: "Diterbitkan",
  active: "Aktif",
  sent: "Terkirim",
  delivered: "Terkirim",
  read: "Dibaca",
  archived: "Diarsipkan",
  open: "Terbuka",
  in_progress: "Diproses",
  resolved: "Selesai",
  closed: "Ditutup",
  pending: "Menunggu",
  approved: "Disetujui",
  rejected: "Ditolak",
  returned: "Dikembalikan",
  cancelled: "Dibatalkan",
  canceled: "Dibatalkan",
};

function communicationStatusLabel(status: string) {
  const normalized = status.trim().toLowerCase().replace(/[\s-]+/g, "_");
  return COMMUNICATION_STATUS_LABEL[normalized] || status;
}

async function requestCommunication(path: string, init: RequestInit = {}) {
  const token = await getAccessToken();
  if (!token) throw new Error("Sesi Anda telah berakhir. Silakan masuk kembali.");
  const headers = new Headers(init.headers || {});
  headers.set("Authorization", "Bearer " + token);
  headers.set("Accept", "application/json");
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  const response = await fetch(path, { ...init, headers, cache: "no-store" });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(payload.error || "Data komunikasi belum dapat dimuat. Silakan coba lagi."),
    { status: response.status, code: payload.code });
  return payload;
}

export function SupabaseCommunicationHub() {
  const { role, user } = useAuth();
  const [tab, setTab] = useState<CommunicationTab>("announcements");
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [ticketAssignees, setTicketAssignees] = useState<DirectoryUser[]>([]);
  const [ticketAssigneeDrafts, setTicketAssigneeDrafts] = useState<Record<string, string>>({});
  const [messages, setMessages] = useState<DirectMessage[]>([]);
  const [templates, setTemplates] = useState<Template[]>([]);
  const [directory, setDirectory] = useState<DirectoryUser[]>([]);
  const [permits, setPermits] = useState<PermitRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [opsLoading, setOpsLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [auditPackageBusy, setAuditPackageBusy] = useState(false);
  const [auditPackageError, setAuditPackageError] = useState("");
  const [expandedId, setExpandedId] = useState("");
  const [composeOpen, setComposeOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [attachment, setAttachment] = useState<File | null>(null);
  const [target, setTarget] = useState("Semua Wali Santri");
  const [urgent, setUrgent] = useState(false);
  const [notifyEmail, setNotifyEmail] = useState(false);
  const [emailAvailable, setEmailAvailable] = useState(false);
  const [scheduled, setScheduled] = useState(false);
  const [scheduleTime, setScheduleTime] = useState("");
  const [recurrenceInterval, setRecurrenceInterval] = useState("");
  const [recurrenceRemaining, setRecurrenceRemaining] = useState(1);
  const announcementRequest = useRef<{ signature: string; id: string } | null>(null);
  const [audienceClasses, setAudienceClasses] = useState<Array<{ id: string; name: string; waliTarget: string; studentTarget: string }>>([]);
  const [classListError, setClassListError] = useState(false);
  const [audiencePreview, setAudiencePreview] = useState<{ target: string; total: number } | null>(null);
  const [audiencePreviewError, setAudiencePreviewError] = useState(false);
  const [migrationPreview, setMigrationPreview] = useState<any>(null);
  const [migrationBusy, setMigrationBusy] = useState(false);
  const [ticketDraft, setTicketDraft] = useState({ subject: "", category: "Lainnya", description: "" });
  const ticketRequest = useRef<{ signature: string; id: string } | null>(null);
  const [online, setOnline] = useState(() => serviceIsOnline());
  const [messageDraft, setMessageDraft] = useState({ toUserId: "", body: "" });
  const [templateDraft, setTemplateDraft] = useState({ id: "", name: "", content: "" });
  const canManage = isRolePermissionAllowed(role, "communication.action.publish-announcement", user?.modulePermissions);
  const canAttach = isRolePermissionAllowed(role, "communication.action.attach-announcement", user?.modulePermissions);
  const canManageTemplates = isRolePermissionAllowed(role, "communication.action.manage-templates", user?.modulePermissions);
  const canViewAudienceMetrics = isRolePermissionAllowed(role, "communication.field.audience-metrics", user?.modulePermissions);
  const canCreateTicket = isRolePermissionAllowed(role, "communication.action.create-ticket", user?.modulePermissions);
  const canTransitionTicket = isRolePermissionAllowed(role, "communication.action.transition-ticket", user?.modulePermissions);
  const canAssignTicket = isRolePermissionAllowed(role, "communication.field.ticket-roster", user?.modulePermissions)
    && isRolePermissionAllowed(role, "communication.action.assign-ticket", user?.modulePermissions);
  const canExportTicketAudit = ["Admin", "SuperAdmin"].includes(role)
    && isRolePermissionAllowed(role, "communication.field.ticket-roster", user?.modulePermissions)
    && canTransitionTicket;
  const canExportPrivacyAudit = ["Admin", "SuperAdmin"].includes(role)
    && isRolePermissionAllowed(role, "communication.tab.privacy-requests", user?.modulePermissions)
    && isRolePermissionAllowed(role, "communication.action.manage-privacy-requests", user?.modulePermissions);
  const canExportAccessReview = ["Admin", "SuperAdmin"].includes(role)
    && isRolePermissionAllowed(role, "users.action.manage-access", user?.modulePermissions);
  const canExportAuditEvidence = canExportTicketAudit && canExportPrivacyAudit && canExportAccessReview;
  const canSendMessage = isRolePermissionAllowed(role, "communication.action.send-message", user?.modulePermissions);
  const canUpdateMessage = isRolePermissionAllowed(role, "communication.action.update-message-status", user?.modulePermissions);
  const canAcknowledgeAnnouncement = isRolePermissionAllowed(role, "communication.action.acknowledge-announcement", user?.modulePermissions);
  const canReadAnnouncements = isRolePermissionAllowed(role, "communication.tab.announcements", user?.modulePermissions);
  const visibleCommunicationTabs = COMMUNICATION_TABS.filter((item) => (item.id !== "privacy-requests" || role === "Admin" || role === "SuperAdmin") && isRolePermissionAllowed(
    role,
    item.id === "permits" ? "boarding.tab.permits" : `communication.tab.${item.id}`,
    user?.modulePermissions,
  ));
  const effectiveTab = visibleCommunicationTabs.some((item) => item.id === tab) ? tab : (visibleCommunicationTabs[0]?.id || null);
  const activeTabLabel = COMMUNICATION_TABS.find((item) => item.id === effectiveTab)?.label || "Pengumuman";

  function exportTicketAudit() {
    const date = new Date().toISOString().slice(0, 10);
    downloadTransferCsv(
      `audit-tiket-helpdesk-${date}.csv`,
      COMMUNICATION_TICKET_AUDIT_HEADERS,
      buildCommunicationTicketAuditRows(tickets),
    );
  }

  async function exportAuditEvidencePackage() {
    if (!canExportAuditEvidence || auditPackageBusy) return;
    setAuditPackageBusy(true);
    setAuditPackageError("");
    const startedAt = new Date().toISOString();
    try {
      const ticketReadStartedAt = new Date().toISOString();
      const ticketPayload = await requestCommunication("/api/communication/ops");
      const ticketReadCompletedAt = new Date().toISOString();
      const auditTickets = Array.isArray(ticketPayload.tickets) ? ticketPayload.tickets as CommunicationTicketAuditRecord[] : [];
      if (auditTickets.length > 500) throw new Error("Jumlah tiket melebihi batas ekspor 500. Persempit cakupan lalu coba lagi.");

      const privacyReadStartedAt = new Date().toISOString();
      const privacyRequests: CommunicationPrivacyAuditRequest[] = [];
      let offset = 0;
      for (let page = 0; page < 100; page += 1) {
        const payload = await requestCommunication(`/api/communication/privacy-requests?offset=${offset}`);
        const pageRequests = Array.isArray(payload.requests) ? payload.requests as CommunicationPrivacyAuditRequest[] : [];
        if (pageRequests.length > 100) throw new Error("Ukuran halaman permintaan hak data tidak sesuai batas.");
        privacyRequests.push(...pageRequests);
        if (!payload.hasMore) break;
        if (pageRequests.length === 0 || page === 99) {
          throw new Error("Jumlah permintaan melebihi batas ekspor 10.000. Persempit cakupan lalu coba lagi.");
        }
        offset += pageRequests.length;
      }
      const privacyReadCompletedAt = new Date().toISOString();

      const accessReviewReadStartedAt = new Date().toISOString();
      const accessReview = await requestCommunication("/api/users/access-reviews/monthly") as CommunicationAuditAccessReview;
      const accessReviewReadCompletedAt = new Date().toISOString();
      const completedAt = new Date().toISOString();
      const evidence = buildCommunicationAuditEvidencePackage({
        startedAt,
        completedAt,
        sourceReadWindows: {
          tickets: { startedAt: ticketReadStartedAt, completedAt: ticketReadCompletedAt },
          privacyRequests: { startedAt: privacyReadStartedAt, completedAt: privacyReadCompletedAt },
          accessReviewHistory: { startedAt: accessReviewReadStartedAt, completedAt: accessReviewReadCompletedAt },
        },
        ticketCount: auditTickets.length,
        privacyRequestCount: privacyRequests.length,
        ticketRows: buildCommunicationTicketAuditRows(auditTickets),
        privacyRows: buildCommunicationPrivacyAuditRows(privacyRequests),
        accessReview,
      });
      const blob = new Blob([JSON.stringify(evidence, null, 2)], { type: "application/json;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `paket-bukti-audit-komunikasi-${completedAt.slice(0, 10)}.json`;
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 0);
      setNotice("Paket bukti metadata berhasil diunduh. Sumbernya dibaca pada waktu berbeda; paket ini bukan sertifikasi.");
    } catch (cause) {
      setAuditPackageError(toERPUserMessage(cause, "Paket bukti audit belum dapat dibuat."));
    } finally {
      setAuditPackageBusy(false);
    }
  }

  useEffect(() => {
    const update = () => setOnline(serviceIsOnline());
    window.addEventListener("online", update); window.addEventListener("erp4:service-online", update); window.addEventListener("offline", update); window.addEventListener("erp4:service-offline", update);
    return () => { window.removeEventListener("online", update); window.removeEventListener("erp4:service-online", update); window.removeEventListener("offline", update); window.removeEventListener("erp4:service-offline", update); };
  }, []);

  useEffect(() => {
    if (!composeOpen || !canManage || !canReadAnnouncements) return;
    let active = true;
    setClassListError(false);
    setAudienceClasses([]);
    requestCommunication("/api/communication/announcement-classes")
      .then((payload) => { if (active) setAudienceClasses(Array.isArray(payload.classes) ? payload.classes : []); })
      .catch(() => { if (active) setClassListError(true); });
    return () => { active = false; };
  }, [composeOpen, canManage, canReadAnnouncements, user?.tenantId, user?.uid]);

  useEffect(() => {
    setAudiencePreview(null);
    setAudiencePreviewError(false);
    if (!composeOpen || !canManage || !canViewAudienceMetrics || !canReadAnnouncements) return;
    let active = true;
    requestCommunication("/api/communication/announcement-audience?" + new URLSearchParams({ target }).toString())
      .then((payload) => {
        if (!active) return;
        if (payload.target !== target || !Number.isSafeInteger(payload.total) || payload.total < 0) {
          setAudiencePreviewError(true);
          return;
        }
        setAudiencePreview({ target, total: payload.total });
      })
      .catch(() => { if (active) setAudiencePreviewError(true); });
    return () => { active = false; };
  }, [composeOpen, canManage, canViewAudienceMetrics, canReadAnnouncements, target, user?.tenantId, user?.uid]);

  const refreshAnnouncements = useCallback(async () => {
    const payload = await requestCommunication("/api/communication/announcements");
    setAnnouncements(Array.isArray(payload.announcements) ? payload.announcements : []);
  }, []);

  const refreshOps = useCallback(async () => {
    const payload = await requestCommunication("/api/communication/ops");
    const nextTickets = Array.isArray(payload.tickets) ? payload.tickets : [];
    setTickets(nextTickets);
    setTicketAssignees(Array.isArray(payload.ticketAssignees) ? payload.ticketAssignees : []);
    setTicketAssigneeDrafts(Object.fromEntries(nextTickets.map((ticket: Ticket) => [ticket.id, ticket.assignedToUserId || ""])));
    setMessages(Array.isArray(payload.messages) ? payload.messages : []);
    setTemplates(Array.isArray(payload.templates) ? payload.templates : []);
    setDirectory(Array.isArray(payload.directory) ? payload.directory : []);
  }, []);

  const refreshPermits = useCallback(async () => {
    try {
      const payload = await requestCommunication("/api/boarding/permits");
      setPermits(Array.isArray(payload.permits) ? payload.permits : []);
    } catch {
      setPermits([]);
    }
  }, []);

  useEffect(() => {
    if (!online) { setAnnouncements([]); setEmailAvailable(false); setLoading(false); return; }
    if (!canReadAnnouncements) {
      setAnnouncements([]);
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    setError("");
    setAnnouncements([]);
    requestCommunication("/api/communication/announcements")
      .then((payload) => { if (active) { setAnnouncements(Array.isArray(payload.announcements) ? payload.announcements : []); setEmailAvailable(payload.emailAvailable === true); } })
      .catch((loadError: any) => { if (active) setError(toERPUserMessage(loadError, "Pengumuman belum dapat dimuat.")); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [canReadAnnouncements, role, user?.tenantId, user?.uid, online]);

  useEffect(() => {
    if (!effectiveTab || !["helpdesk", "messages", "templates"].includes(effectiveTab)) return;
    if (!online) { setTickets([]); setMessages([]); setTemplates([]); setDirectory([]); setOpsLoading(false); return; }
    let active = true;
    setOpsLoading(true);
    setError("");
    setTickets([]); setMessages([]); setTemplates([]); setDirectory([]);
    refreshOps()
      .catch((loadError: any) => { if (active) setError(toERPUserMessage(loadError, "Data operasional komunikasi belum dapat dimuat.")); })
      .finally(() => { if (active) setOpsLoading(false); });
    return () => { active = false; };
  }, [effectiveTab, refreshOps, role, online, user?.tenantId, user?.uid]);

  useEffect(() => {
    if (effectiveTab !== "permits") return;
    let active = true;
    setOpsLoading(true);
    setError("");
    setPermits([]);
    refreshPermits()
      .catch((loadError: any) => { if (active) setError(toERPUserMessage(loadError, "Data perizinan belum dapat dimuat.")); })
      .finally(() => { if (active) setOpsLoading(false); });
    return () => { active = false; };
  }, [effectiveTab, refreshPermits, role]);

  const submitAnnouncement = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canManage) { setError("Hanya Admin pesantren yang dapat menerbitkan pengumuman."); return; }
    setBusy(true);
    setError("");
    try {
      const scheduledAt = scheduled ? tenantLocalDateTimeToIso(scheduleTime, normalizeTenantTimeZone(user?.tenantTimeZone)) : null;
      const repeat = scheduled && recurrenceInterval ? { recurrenceInterval, recurrenceRemaining } : {};
      if (attachment && !canAttach) throw new Error("Akses melampirkan berkas tidak diberikan.");
      const pdf = attachment && canAttach ? await announcementPdfPayload(attachment) : null;
      const signature = JSON.stringify({ title, content, target, urgent, notifyEmail, scheduledAt, ...repeat, pdf, userId: user?.uid, tenantId: user?.tenantId });
      if (announcementRequest.current?.signature !== signature) announcementRequest.current = { signature, id: crypto.randomUUID() };
      const payload = await requestCommunication("/api/communication/announcements", {
        method: "POST",
        body: JSON.stringify({ title, content, target, isUrgent: urgent, notifyEmail, scheduledAt, ...repeat, attachment: pdf, clientRequestId: announcementRequest.current.id }),
      });
      if (payload.announcement) setAnnouncements((current) => [payload.announcement, ...current]);
      setComposeOpen(false);
      setTitle(""); setContent(""); setAttachment(null); setUrgent(false); setNotifyEmail(false); setScheduled(false); setScheduleTime(""); setRecurrenceInterval(""); setRecurrenceRemaining(1); announcementRequest.current = null;
    } catch (submitError: any) {
      setError(toERPUserMessage(submitError, "Pengumuman belum dapat disimpan."));
    } finally { setBusy(false); }
  };

  const cancelSchedule = async (announcement: Announcement) => {
    if (!canManage || !window.confirm("Batalkan jadwal pengumuman ini?")) return;
    setBusy(true); setError("");
    try {
      await requestCommunication(`/api/communication/announcements/${encodeURIComponent(announcement.id)}/cancel-schedule`, { method: "POST" });
      await refreshAnnouncements();
      setNotice("Jadwal dibatalkan.");
    } catch (cause) { setError(toERPUserMessage(cause, "Jadwal belum dapat dibatalkan.")); }
    finally { setBusy(false); }
  };

  const acknowledge = async (announcement: Announcement) => {
    if (!canAcknowledgeAnnouncement) return;
    setBusy(true);
    setError("");
    try {
      const result = await requestCommunication(`/api/communication/announcements/${encodeURIComponent(announcement.id)}/acknowledge`, { method: "POST" });
      if (result.alreadyRead) {
        setAnnouncements((current) => current.map((item) => item.id === announcement.id
          ? { ...item, readByCurrentUser: true }
          : item));
        await refreshAnnouncements();
      } else {
        setAnnouncements((current) => current.map((item) => item.id === announcement.id
          ? { ...item, readByCurrentUser: true, ...(item.readCount != null ? { readCount: item.readCount + 1 } : {}), acknowledgedBy: user?.name ? [...item.acknowledgedBy, user.name] : item.acknowledgedBy }
          : item));
      }
    } catch (ackError: any) {
      setError(toERPUserMessage(ackError, "Konfirmasi baca belum dapat disimpan."));
    } finally { setBusy(false); }
  };

  const migrateLegacyAnnouncements = async (apply: boolean) => {
    if (apply && !window.confirm("Terapkan impor pengumuman yang sudah dipratinjau ke pesantren ini?")) return;
    setMigrationBusy(true);
    setError("");
    try {
      const payload = await requestCommunication("/api/communication/announcements/migrate", {
        method: "POST",
        body: JSON.stringify(apply ? {
          apply: true,
          confirmation: "IMPORT_COMMUNICATION_ANNOUNCEMENTS",
          previewFingerprint: migrationPreview?.previewFingerprint,
        } : { apply: false }),
      });
      setMigrationPreview(payload);
      if (apply) await refreshAnnouncements();
    } catch (migrationError: any) {
      setError(toERPUserMessage(migrationError, "Impor pengumuman lama belum dapat diproses."));
    } finally { setMigrationBusy(false); }
  };

  const submitTicket = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canCreateTicket) { setError("Akun ini tidak memiliki izin membuat tiket."); return; }
    setBusy(true); setError(""); setNotice("");
    const signature = JSON.stringify(ticketDraft);
    if (ticketRequest.current?.signature !== signature) ticketRequest.current = { signature, id: crypto.randomUUID() };
    const id = ticketRequest.current.id;
    const canQueue = Boolean(user && canQueueCommunicationTicket(user)
      && offlineDeviceEnabled({ tenantId: user.tenantId, actorId: user.uid }));
    try {
      let queued = false;
      if (!serviceIsOnline() && canQueue && user) {
        await queueCommunicationTicket(user, id, ticketDraft); queued = true;
      } else {
        try {
          const result = await requestCommunication("/api/communication/tickets", {
            method: "POST", body: JSON.stringify({ ...ticketDraft, clientRequestId: id }),
          });
          if (typeof result.id !== "string") throw Object.assign(new Error("Respons tiket belum terkonfirmasi."), { status: 502 });
        } catch (cause) {
          const failure = cause as { status?: number; code?: string };
          if (!canQueue || !user || !(cause instanceof TypeError || ([502, 503, 504].includes(failure.status || 0) && failure.code !== "FEATURE_UNAVAILABLE"))) throw cause;
          await queueCommunicationTicket(user, id, ticketDraft); queued = true;
        }
      }
      ticketRequest.current = null;
      setTicketDraft({ subject: "", category: "Lainnya", description: "" });
      setNotice(queued ? "Tiket masuk antrean lokal dan akan dikirim saat koneksi tersedia." : "Tiket bantuan tercatat.");
      if (!queued) await refreshOps().catch(() => {});
    } catch (cause: any) {
      setError(toERPUserMessage(cause, "Tiket belum dapat disimpan."));
    } finally { setBusy(false); }
  };

  const transitionTicket = async (ticket: Ticket, status: string) => {
    if (!canTransitionTicket) { setError("Akun ini tidak memiliki izin mengubah status tiket."); return; }
    setBusy(true); setError(""); setNotice("");
    try {
      const lease = await pendingMutationIds.acquire("communication:ticket-status", {
        tenantId: user?.tenantId || "",
        actorId: user?.uid || "",
        ticketId: ticket.id,
        status,
      });
      await requestCommunication(`/api/communication/tickets/${encodeURIComponent(ticket.id)}/status`, {
        method: "POST",
        body: JSON.stringify({ status, clientRequestId: lease.requestId }),
      });
      await refreshOps();
      lease.clear();
      setNotice(`Status tiket diperbarui: ${TICKET_STATUS_LABEL[status] || status}.`);
    } catch (cause: any) {
      setError(toERPUserMessage(cause, "Status tiket belum dapat diubah."));
    } finally { setBusy(false); }
  };

  const assignTicket = async (ticket: Ticket) => {
    if (!canAssignTicket) { setError("Akun ini tidak memiliki izin menetapkan penanggung jawab tiket."); return; }
    const assigneeUserId = ticketAssigneeDrafts[ticket.id] || null;
    setBusy(true); setError(""); setNotice("");
    try {
      const lease = await pendingMutationIds.acquire("communication:ticket-assignee", {
        tenantId: user?.tenantId || "",
        actorId: user?.uid || "",
        ticketId: ticket.id,
        assigneeUserId,
      });
      await requestCommunication(`/api/communication/tickets/${encodeURIComponent(ticket.id)}/assignee`, {
        method: "POST",
        body: JSON.stringify({ assigneeUserId, clientRequestId: lease.requestId }),
      });
      await refreshOps();
      lease.clear();
      setNotice(assigneeUserId ? "Penanggung jawab tiket diperbarui." : "Penanggung jawab tiket dihapus.");
    } catch (cause: any) {
      setError(toERPUserMessage(cause, "Penanggung jawab tiket belum dapat diperbarui."));
    } finally { setBusy(false); }
  };

  const submitMessage = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canSendMessage) { setError("Akun ini tidak memiliki izin mengirim pesan."); return; }
    setBusy(true); setError(""); setNotice("");
    try {
      await requestCommunication("/api/communication/messages", {
        method: "POST",
        body: JSON.stringify({ ...messageDraft, clientRequestId: crypto.randomUUID() }),
      });
      setMessageDraft({ toUserId: "", body: "" });
      setNotice("Pesan terkirim.");
      await refreshOps();
    } catch (cause: any) {
      setError(toERPUserMessage(cause, "Pesan belum dapat dikirim."));
    } finally { setBusy(false); }
  };

  const transitionMessage = async (message: DirectMessage, status: string) => {
    if (!canUpdateMessage) { setError("Akun ini tidak memiliki izin mengubah status pesan."); return; }
    setBusy(true); setError(""); setNotice("");
    try {
      await requestCommunication(`/api/communication/messages/${encodeURIComponent(message.id)}/status`, {
        method: "POST",
        body: JSON.stringify({ status, clientRequestId: crypto.randomUUID() }),
      });
      setNotice(status === "read" ? "Pesan ditandai sudah dibaca." : "Pesan diarsipkan.");
      await refreshOps();
    } catch (cause: any) {
      setError(toERPUserMessage(cause, "Status pesan belum dapat diubah."));
    } finally { setBusy(false); }
  };

  const submitTemplate = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canManageTemplates) { setError("Hanya Admin pesantren yang dapat mengelola templat."); return; }
    setBusy(true); setError(""); setNotice("");
    try {
      await requestCommunication("/api/communication/templates", {
        method: "POST",
        body: JSON.stringify({
          id: templateDraft.id || null,
          name: templateDraft.name,
          content: templateDraft.content,
          status: "active",
          clientRequestId: crypto.randomUUID(),
        }),
      });
      setTemplateDraft({ id: "", name: "", content: "" });
      setNotice("Templat tersimpan.");
      await refreshOps();
    } catch (cause: any) {
      setError(toERPUserMessage(cause, "Templat belum dapat disimpan."));
    } finally { setBusy(false); }
  };

  const archiveTemplate = async (template: Template) => {
    if (!canManageTemplates) { setError("Hanya Admin pesantren yang dapat mengelola templat."); return; }
    setBusy(true); setError(""); setNotice("");
    try {
      await requestCommunication("/api/communication/templates", {
        method: "POST",
        body: JSON.stringify({
          id: template.id,
          name: template.name,
          content: template.content,
          status: "archived",
          clientRequestId: crypto.randomUUID(),
        }),
      });
      setNotice("Templat diarsipkan.");
      await refreshOps();
    } catch (cause: any) {
      setError(toERPUserMessage(cause, "Templat belum dapat diarsipkan."));
    } finally { setBusy(false); }
  };

  const useTemplate = (template: Template) => {
    setTab("announcements");
    setComposeOpen(true);
    setContent(template.content);
    setTitle(template.name);
    setNotice(`Templat “${template.name}” dimuat ke formulir pengumuman.`);
  };

  return (
    <main className="mx-auto max-w-7xl space-y-6">
      <header className="flex flex-col gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-end sm:justify-between dark:border-slate-800">
        <div>
          <div className="mb-2 inline-flex rounded-lg bg-slate-100 p-2.5 dark:bg-slate-800"><Megaphone className="h-5 w-5 text-slate-700 dark:text-slate-200" /></div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">Communications</h1>
          <p className="mt-1 text-sm text-slate-500">Sampaikan pengumuman, kelola pesan, dan tindak lanjuti permintaan bantuan dalam satu tempat.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {effectiveTab === "announcements" && SUPABASE_COMMUNICATION_IMPORT && canManage && <button onClick={() => void migrateLegacyAnnouncements(false)} disabled={migrationBusy} className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800">{migrationBusy ? "Memproses…" : "Pratinjau impor pengumuman"}</button>}
          {effectiveTab === "announcements" && canManage && <button onClick={() => setComposeOpen(true)} className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"><Plus className="h-4 w-4" /> Buat pengumuman</button>}
          {effectiveTab && <button onClick={() => {
            setError(""); setNotice("");
            if (effectiveTab === "announcements") {
              setLoading(true);
              void refreshAnnouncements().catch((refreshError: any) => setError(toERPUserMessage(refreshError, "Data belum dapat dimuat."))).finally(() => setLoading(false));
            } else if (effectiveTab === "permits") {
              setOpsLoading(true);
              void refreshPermits().catch((refreshError: any) => setError(toERPUserMessage(refreshError, "Data belum dapat dimuat."))).finally(() => setOpsLoading(false));
            } else {
              setOpsLoading(true);
              void refreshOps().catch((refreshError: any) => setError(toERPUserMessage(refreshError, "Data belum dapat dimuat."))).finally(() => setOpsLoading(false));
            }
          }} aria-label="Muat ulang" className="rounded-lg border border-slate-200 p-2 text-slate-500 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"><RefreshCw className="h-4 w-4" /></button>}
        </div>
      </header>

      {!visibleCommunicationTabs.length && <ERPFeatureStatus title="Akses belum tersedia" description="Akun ini belum memiliki izin untuk bagian Pusat Komunikasi." />}
      <ERPSectionNavigation label="Bagian Pusat Komunikasi" value={effectiveTab || ""}
        items={groupERPSections(visibleCommunicationTabs, { "Komunikasi": ["announcements", "messages", "templates"],
          "Layanan": ["helpdesk", "permits", "privacy-requests"] })}
        onChange={(id) => { setTab(id as CommunicationTab); setComposeOpen(false); setMigrationPreview(null); setError(""); setNotice(""); }}>
      {effectiveTab === "announcements" && <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">Pantau pengumuman dan konfirmasi baca penerima.</div>}
      {error && <div role="alert" className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-200"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />{error}</div>}
      {notice && <div role="status" className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200"><CheckCircle2 className="h-4 w-4" />{notice}</div>}

      {migrationPreview && <section className="rounded-xl border border-indigo-200 bg-indigo-50 p-4 dark:border-indigo-900/50 dark:bg-indigo-950/20"><div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"><div><h2 className="font-semibold text-slate-900 dark:text-white">Pratinjau pengumuman yang akan diimpor</h2><p className="mt-1 text-sm text-slate-600 dark:text-slate-300">Dipindai {migrationPreview.scanned ?? 0}; siap {migrationPreview.ready ?? 0}; perlu ditinjau {migrationPreview.blockingIssues?.length ?? 0}.</p></div>{SUPABASE_COMMUNICATION_IMPORT && migrationPreview.canApply && migrationPreview.previewFingerprint && <button onClick={() => void migrateLegacyAnnouncements(true)} disabled={migrationBusy} className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">{migrationBusy ? "Mengimpor…" : "Terapkan impor"}</button>}</div>{migrationPreview.blockingIssues?.length > 0 && <ul className="mt-3 list-disc space-y-1 pl-5 text-xs text-rose-700 dark:text-rose-300">{migrationPreview.blockingIssues.slice(0, 20).map((issue: any, index: number) => <li key={`${issue.sourceId}-${index}`}>{issue.sourceId}: {toERPUserMessage(issue.reason, "Periksa data pengumuman pada baris ini sebelum melanjutkan.")}</li>)}</ul>}</section>}

      {effectiveTab === "announcements" && <section className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        {loading ? <div className="p-4"><ERPLoadingSkeleton variant="list" label="Memuat pengumuman…" rows={4} /></div>
          : announcements.length ? <div className="divide-y divide-slate-200 dark:divide-slate-800">{announcements.map((announcement) => {
              const isRead = announcement.readByCurrentUser;
              const expanded = expandedId === announcement.id;
              return <article key={announcement.id} className={`p-4 sm:p-5 ${announcement.isUrgent ? "border-l-4 border-l-rose-500" : ""}`}><button onClick={() => setExpandedId(expanded ? "" : announcement.id)} className="flex w-full items-start justify-between gap-4 text-left"><span className="flex min-w-0 items-start gap-3"><span className={`mt-0.5 rounded-lg p-2 ${announcement.isUrgent ? "bg-rose-100 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300" : "bg-indigo-50 text-indigo-600 dark:bg-indigo-950/40 dark:text-indigo-300"}`}><Megaphone className="h-4 w-4" /></span><span className="min-w-0"><span className="block truncate font-medium text-slate-900 dark:text-white">{announcement.title}</span><span className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500"><CalendarDays className="h-3.5 w-3.5" />{announcement.date}<span>·</span>{announcement.targetLabel || announcement.target}{canViewAudienceMetrics && announcement.readCount != null && announcement.totalTarget != null && <><span>·</span>{announcement.readCount}/{announcement.totalTarget} dibaca</>}</span></span></span><span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-1 text-xs text-slate-600 dark:bg-slate-800 dark:text-slate-300">{isRead ? "Sudah dibaca" : communicationStatusLabel(announcement.status)}</span></button>{expanded && <div className="ml-11 mt-4 border-t border-slate-100 pt-4 dark:border-slate-800"><p className="whitespace-pre-wrap text-sm leading-6 text-slate-700 dark:text-slate-300">{announcement.content}</p>{announcement.attachment && <button type="button" onClick={() => void downloadAnnouncementPdf(announcement.id, announcement.attachment!.name).catch(e => setError(toERPUserMessage(e, "Lampiran belum dapat dibuka.")))} className="mt-3 inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold"><Paperclip className="h-4 w-4" /> {announcement.attachment.name}</button>}{announcement.status === "Scheduled" && announcement.scheduledAt && <p className="mt-2 text-xs text-slate-500">Terbit {formatTenantDateTime(announcement.scheduledAt, normalizeTenantTimeZone(user?.tenantTimeZone))}</p>}{announcement.status === "Scheduled" && Boolean(announcement.recurrenceRemaining) && <p className="text-xs text-slate-500">Pengulangan {announcement.recurrenceInterval === "daily" ? "harian" : announcement.recurrenceInterval === "weekly" ? "mingguan" : "bulanan"} · {announcement.recurrenceRemaining} penerbitan tambahan</p>}{canManage && announcement.status === "Scheduled" && announcement.deliveryManaged && <button type="button" disabled={busy} onClick={() => void cancelSchedule(announcement)} className="mt-3 rounded-lg border px-3 py-2 text-xs font-semibold">Batalkan jadwal</button>}{role === "Walisantri" && !isRead && <button onClick={() => void acknowledge(announcement)} disabled={busy} className="mt-4 inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-50"><CheckCircle2 className="h-4 w-4" /> Tandai sudah dibaca</button>}</div>}</article>;
            })}</div>
          : <div className="p-12 text-center"><Megaphone className="mx-auto h-8 w-8 text-slate-300" /><h2 className="mt-3 font-medium text-slate-800 dark:text-slate-200">Belum ada pengumuman</h2><p className="mt-1 text-sm text-slate-500">Pengumuman yang ditujukan kepada pesantren ini akan tampil di sini.</p></div>}
      </section>}

      {effectiveTab === "privacy-requests" && <CommunicationPrivacyWorkspace />}
      {effectiveTab === "helpdesk" && <section className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(320px,0.8fr)]">
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 p-4 dark:border-slate-800">
            <div>
              <h2 className="font-semibold text-slate-900 dark:text-white">Tiket bantuan</h2>
              <p className="mt-1 text-xs text-slate-500">Ekspor mencakup metadata dari tiket yang dimuat, maksimal 500 tiket. Nama dan isi tiket tidak disertakan.</p>
            </div>
            {canExportTicketAudit && <button type="button" disabled={opsLoading || tickets.length === 0} onClick={exportTicketAudit}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200">
              Ekspor audit tiket
            </button>}
            {canExportAuditEvidence && <button type="button" disabled={opsLoading || auditPackageBusy} onClick={() => void exportAuditEvidencePackage()}
              className="rounded-lg border border-emerald-300 px-3 py-2 text-sm font-medium text-emerald-800 disabled:opacity-50 dark:border-emerald-800 dark:text-emerald-200">
              {auditPackageBusy ? "Menyiapkan paket…" : "Unduh paket bukti audit"}
            </button>}
          </div>
          {auditPackageError && <p role="alert" className="border-b border-rose-200 px-4 py-3 text-sm text-rose-700 dark:border-rose-900/50 dark:text-rose-300">{auditPackageError}</p>}
          {opsLoading ? <div className="p-4"><ERPLoadingSkeleton variant="list" label="Memuat tiket…" rows={4} /></div>
            : tickets.length ? <div className="divide-y divide-slate-200 dark:divide-slate-800">{tickets.map((ticket) => <article key={ticket.id} className="p-4 sm:p-5">
              <div className="flex flex-wrap items-start justify-between gap-3"><div><div className="flex items-center gap-2 font-medium text-slate-900 dark:text-white"><LifeBuoy className="h-4 w-4 text-indigo-600" />{ticket.subject}</div><p className="mt-1 text-xs text-slate-500">{ticket.requestedByName} · {ticket.category} · {new Date(ticket.createdAt).toLocaleString("id-ID")}</p><p className="mt-1 text-xs text-slate-500">Penanggung jawab: <span className="font-medium text-slate-700 dark:text-slate-300">{ticket.assignedToName || "Belum ditugaskan"}</span></p></div><span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">{TICKET_STATUS_LABEL[ticket.status] || ticket.status}</span></div>
              <p className="mt-3 whitespace-pre-wrap text-sm text-slate-600 dark:text-slate-300">{ticket.description}</p>
              {canAssignTicket && ticket.status !== "closed" && <div className="mt-3 flex flex-wrap items-end gap-2"><label className="min-w-52 text-xs font-medium text-slate-600 dark:text-slate-300">Penanggung jawab<select aria-label={`Penanggung jawab ${ticket.subject}`} value={ticketAssigneeDrafts[ticket.id] ?? ticket.assignedToUserId ?? ""} onChange={(event) => setTicketAssigneeDrafts((current) => ({ ...current, [ticket.id]: event.target.value }))} className="mt-1 block w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"><option value="">Belum ditugaskan</option>{ticketAssignees.map((assignee) => <option key={assignee.userId} value={assignee.userId}>{assignee.name} · {assignee.role}</option>)}</select></label><button type="button" disabled={busy || (ticketAssigneeDrafts[ticket.id] ?? ticket.assignedToUserId ?? "") === (ticket.assignedToUserId || "")} onClick={() => void assignTicket(ticket)} className="rounded-lg border border-indigo-300 px-3 py-2 text-xs font-semibold text-indigo-700 disabled:opacity-50 dark:border-indigo-800 dark:text-indigo-300">Simpan penanggung jawab</button></div>}
              {canTransitionTicket && ticket.status !== "closed" && (["Admin", "SuperAdmin"].includes(role) || ticket.assignedToUserId === user?.uid) && <div className="mt-3 flex flex-wrap gap-2">{ticket.status === "open" && <button type="button" disabled={busy} onClick={() => void transitionTicket(ticket, "in_progress")} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold dark:border-slate-700">Proses</button>}{["open", "in_progress"].includes(ticket.status) && <button type="button" disabled={busy} onClick={() => void transitionTicket(ticket, "resolved")} className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white">Selesaikan</button>}{ticket.status === "resolved" && <button type="button" disabled={busy} onClick={() => void transitionTicket(ticket, "closed")} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold dark:border-slate-700">Tutup</button>}</div>}
              {ticket.events.length > 0 && <details className="mt-3 rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700"><summary className="cursor-pointer font-medium text-slate-700 dark:text-slate-200">Riwayat tiket ({ticket.events.length})</summary><ol className="mt-2 space-y-2 border-l border-slate-200 pl-3 text-xs text-slate-600 dark:border-slate-700 dark:text-slate-300">{ticket.events.map((event) => {
                const toLabel = TICKET_STATUS_LABEL[event.toStatus] || "Status tercatat";
                const fromLabel = event.fromStatus ? TICKET_STATUS_LABEL[event.fromStatus] || "Status sebelumnya" : "";
                const change = event.eventType === "created" ? `Tiket dibuat · ${toLabel}`
                  : event.eventType === "assigned" ? `Penanggung jawab: ${event.previousAssigneeName || "Belum ditugaskan"} → ${event.assigneeName || "Belum ditugaskan"}`
                    : `${fromLabel} → ${toLabel}`;
                return <li key={event.id}><span className="font-medium text-slate-800 dark:text-slate-100">{change}</span><span className="mt-0.5 block">{new Date(event.createdAt).toLocaleString("id-ID")} · {event.actorDisplayName} ({event.actorRole})</span></li>;
              })}</ol></details>}
            </article>)}</div>
            : <div className="p-10 text-center text-sm text-slate-500">Belum ada tiket bantuan.</div>}
        </div>
        {canCreateTicket && <form onSubmit={(event) => void submitTicket(event)} className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="font-semibold text-slate-900 dark:text-white">Buat tiket</h2>
          <label className="block text-sm font-medium">Subjek<input required maxLength={180} value={ticketDraft.subject} onChange={(e) => setTicketDraft({ ...ticketDraft, subject: e.target.value })} className="mt-1.5 w-full rounded-lg border border-slate-200 bg-transparent p-2.5 text-sm dark:border-slate-700" /></label>
          <label className="block text-sm font-medium">Kategori<select value={ticketDraft.category} onChange={(e) => setTicketDraft({ ...ticketDraft, category: e.target.value })} className="mt-1.5 w-full rounded-lg border border-slate-200 bg-transparent p-2.5 text-sm dark:border-slate-700">{TICKET_CATEGORIES.map(category => <option key={category}>{category}</option>)}</select></label>
          <label className="block text-sm font-medium">Uraian<textarea required maxLength={4000} rows={5} value={ticketDraft.description} onChange={(e) => setTicketDraft({ ...ticketDraft, description: e.target.value })} className="mt-1.5 w-full rounded-lg border border-slate-200 bg-transparent p-2.5 text-sm dark:border-slate-700" /></label>
          <button type="submit" disabled={busy} className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}Kirim tiket</button>
        </form>}
      </section>}

      {effectiveTab === "messages" && <section className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(320px,0.8fr)]">
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          {opsLoading ? <div className="p-4"><ERPLoadingSkeleton variant="list" label="Memuat pesan…" rows={4} /></div>
            : messages.length ? <div className="divide-y divide-slate-200 dark:divide-slate-800">{messages.map((message) => {
              const incoming = message.toUserId === user?.uid;
              return <article key={message.id} className="p-4 sm:p-5"><div className="flex flex-wrap items-start justify-between gap-3"><div><div className="flex items-center gap-2 font-medium text-slate-900 dark:text-white"><MessageSquare className="h-4 w-4 text-indigo-600" />{incoming ? message.fromName : `Kepada ${message.toName}`}</div><p className="mt-1 text-xs text-slate-500">{new Date(message.createdAt).toLocaleString("id-ID")} · {communicationStatusLabel(message.status)}</p></div></div><p className="mt-3 whitespace-pre-wrap text-sm text-slate-700 dark:text-slate-300">{message.body}</p><div className="mt-3 flex flex-wrap gap-2">{canUpdateMessage && incoming && message.status === "sent" && <button type="button" disabled={busy} onClick={() => void transitionMessage(message, "read")} className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white">Tandai dibaca</button>}{canUpdateMessage && message.status !== "archived" && <button type="button" disabled={busy} onClick={() => void transitionMessage(message, "archived")} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold dark:border-slate-700 dark:text-slate-200">Arsipkan</button>}</div></article>;
            })}</div>
            : <div className="p-10 text-center text-sm text-slate-500">Belum ada pesan langsung.</div>}
        </div>
        {canSendMessage && <form onSubmit={(event) => void submitMessage(event)} className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="font-semibold text-slate-900 dark:text-white">Kirim pesan</h2>
          <label className="block text-sm font-medium">Penerima<select required value={messageDraft.toUserId} onChange={(e) => setMessageDraft({ ...messageDraft, toUserId: e.target.value })} className="mt-1.5 w-full rounded-lg border border-slate-200 bg-transparent p-2.5 text-sm dark:border-slate-700"><option value="">{canManage ? "Pilih akun pesantren" : "Pilih Admin pesantren"}</option>{directory.map((item) => <option key={item.userId} value={item.userId}>{item.name} · {item.role}</option>)}</select></label>
          <label className="block text-sm font-medium">Isi pesan<textarea required maxLength={4000} rows={5} value={messageDraft.body} onChange={(e) => setMessageDraft({ ...messageDraft, body: e.target.value })} className="mt-1.5 w-full rounded-lg border border-slate-200 bg-transparent p-2.5 text-sm dark:border-slate-700" /></label>
          <button type="submit" disabled={busy || !messageDraft.toUserId || !directory.length} className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}Kirim</button>
        </form>}
      </section>}

      {effectiveTab === "permits" && <section className="space-y-4">
        <ERPFeatureStatus title="Perizinan" status="Dikelola pada modul Asrama" tone="available" description="Ringkasan mengikuti akses Asrama pada akun; pengelolaan izin tetap melalui modul Asrama." />
        {opsLoading ? <ERPLoadingSkeleton variant="list" label="Memuat ringkasan izin…" rows={4} />
          : permits.length ? <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"><div className="divide-y divide-slate-200 dark:divide-slate-800">{permits.slice(0, 20).map((permit) => <article key={permit.id} className="p-4"><div className="flex flex-wrap items-start justify-between gap-3"><div><div className="font-medium text-slate-900 dark:text-white">{permit.santriName}</div><p className="mt-1 text-xs text-slate-500">{permit.type} · NIS {permit.nis || "—"} · {permit.room || "—"}</p></div><span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">{communicationStatusLabel(permit.status)}</span></div><p className="mt-2 text-sm text-slate-600 dark:text-slate-300">{permit.reason}</p></article>)}</div></div>
            : <div className="rounded-xl border border-dashed border-slate-300 p-10 text-center text-sm text-slate-500 dark:border-slate-700">Belum ada permohonan izin untuk ditampilkan.</div>}
      </section>}

      {effectiveTab === "templates" && <section className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(320px,0.8fr)]">
        <div className="grid gap-3 sm:grid-cols-2">
          {opsLoading ? <ERPLoadingSkeleton variant="list" label="Memuat templat…" rows={3} />
              : templates.filter((item) => item.status === "active").length ? templates.filter((item) => item.status === "active").map((template) => <article key={template.id} className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"><h3 className="font-semibold text-slate-900 dark:text-white">{template.name}</h3><p className="mt-2 line-clamp-4 text-sm text-slate-600 dark:text-slate-300">{template.content}</p><div className="mt-4 flex flex-wrap gap-2"><button type="button" onClick={() => useTemplate(template)} className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white">Pakai di pengumuman</button>{canManageTemplates && <button type="button" disabled={busy} onClick={() => setTemplateDraft({ id: template.id, name: template.name, content: template.content })} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold dark:border-slate-700">Ubah</button>}{canManageTemplates && <button type="button" disabled={busy} onClick={() => void archiveTemplate(template)} className="rounded-lg px-3 py-1.5 text-xs font-semibold text-rose-700">Arsipkan</button>}</div></article>)
              : <div className="col-span-full rounded-xl border border-dashed border-slate-300 p-10 text-center text-sm text-slate-500 dark:border-slate-700">Belum ada templat aktif.</div>}
        </div>
        {canManageTemplates ? <form onSubmit={(event) => void submitTemplate(event)} className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="font-semibold text-slate-900 dark:text-white">{templateDraft.id ? "Ubah templat" : "Templat baru"}</h2>
          <label className="block text-sm font-medium">Nama<input required maxLength={120} value={templateDraft.name} onChange={(e) => setTemplateDraft({ ...templateDraft, name: e.target.value })} className="mt-1.5 w-full rounded-lg border border-slate-200 bg-transparent p-2.5 text-sm dark:border-slate-700" /></label>
          <label className="block text-sm font-medium">Isi<textarea required maxLength={12000} rows={8} value={templateDraft.content} onChange={(e) => setTemplateDraft({ ...templateDraft, content: e.target.value })} className="mt-1.5 w-full rounded-lg border border-slate-200 bg-transparent p-2.5 text-sm dark:border-slate-700" /></label>
          <div className="flex gap-2"><button type="submit" disabled={busy} className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">Simpan</button>{templateDraft.id && <button type="button" onClick={() => setTemplateDraft({ id: "", name: "", content: "" })} className="rounded-lg border border-slate-200 px-4 py-2 text-sm dark:border-slate-700">Batal ubah</button>}</div>
        </form> : <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-900/40 dark:bg-amber-950/20 dark:text-amber-100">Pengelolaan templat hanya untuk Admin pesantren. Anda tetap dapat memakai templat aktif ke pengumuman bila tersedia.</div>}
      </section>}

      {composeOpen && canManage && <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"><form onSubmit={submitAnnouncement} className="w-full max-w-xl rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900"><div className="flex items-center justify-between border-b border-slate-200 p-5 dark:border-slate-800"><div><h2 className="font-semibold text-slate-900 dark:text-white">Buat pengumuman</h2><p className="mt-1 text-xs text-slate-500">Penerbitan memerlukan akun aktif dalam pesantren.</p></div><button type="button" onClick={() => setComposeOpen(false)} aria-label="Tutup" className="rounded-md p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"><X className="h-5 w-5" /></button></div><div className="space-y-4 p-5"><label className="block text-sm font-medium text-slate-700 dark:text-slate-200">Judul<input required maxLength={180} value={title} onChange={(event) => setTitle(event.target.value)} className="mt-1.5 w-full rounded-lg border border-slate-200 bg-transparent p-2.5 text-sm dark:border-slate-700" /></label><label className="block text-sm font-medium text-slate-700 dark:text-slate-200">Target audiens<select value={target} onChange={(event) => setTarget(event.target.value)} className="mt-1.5 w-full rounded-lg border border-slate-200 bg-transparent p-2.5 text-sm dark:border-slate-700"><option>Semua Wali Santri</option><option>Guru & Musyrif</option><option>Semua Santri</option>{audienceClasses.map((item) => <optgroup key={item.id} label={item.name}><option value={item.waliTarget}>Wali Santri · {item.name}</option><option value={item.studentTarget}>Santri · {item.name}</option></optgroup>)}</select></label>{classListError && <p role="alert" className="text-sm text-amber-600">Daftar kelas belum dapat dimuat.</p>}{canViewAudienceMetrics && <p role="status" className="text-sm text-slate-600 dark:text-slate-300">{audiencePreviewError ? "Jumlah penerima belum dapat diperiksa." : audiencePreview?.target === target ? audiencePreview.total.toLocaleString("id-ID") + " akun penerima aktif" : "Memeriksa penerima…"}</p>}<label className="block text-sm font-medium text-slate-700 dark:text-slate-200">Isi pengumuman<textarea required maxLength={12000} rows={6} value={content} onChange={(event) => setContent(event.target.value)} className="mt-1.5 w-full resize-y rounded-lg border border-slate-200 bg-transparent p-2.5 text-sm dark:border-slate-700" /></label>{canAttach && <label className="block text-sm font-medium">Lampiran PDF (maksimal 3 MB)<input type="file" accept=".pdf,application/pdf" onChange={e => { const f = e.target.files?.[0] || null; if (f && (f.size > 3 * 1024 * 1024 || !/\.pdf$/i.test(f.name))) { e.target.value = ""; setAttachment(null); setError("Pilih berkas PDF maksimal 3 MB."); } else { setAttachment(f); setError(""); } }} className="mt-1 block w-full text-sm" /></label>}{emailAvailable && isRolePermissionAllowed(role, "communication.action.send-announcement-email", user?.modulePermissions) && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={notifyEmail} onChange={e => setNotifyEmail(e.target.checked)} /> Kirim pemberitahuan melalui email</label>}<label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={scheduled} onChange={(event) => setScheduled(event.target.checked)} /> Jadwalkan penerbitan</label>{scheduled && <label className="block text-sm">Waktu terbit ({normalizeTenantTimeZone(user?.tenantTimeZone)})<input required type="datetime-local" value={scheduleTime} onChange={(event) => setScheduleTime(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-transparent p-2.5 dark:border-slate-700" /></label>}{scheduled && <div className="grid gap-2 sm:grid-cols-2"><label className="text-sm">Pengulangan<select value={recurrenceInterval} onChange={e => setRecurrenceInterval(e.target.value)} className="mt-1 w-full rounded-lg border bg-transparent p-2"><option value="">Sekali</option><option value="daily">Harian</option><option value="weekly">Mingguan</option><option value="monthly">Bulanan</option></select></label>{recurrenceInterval && <label className="text-sm">Penerbitan tambahan<input type="number" min={1} max={11} step={1} required value={recurrenceRemaining} onChange={e => setRecurrenceRemaining(Number(e.target.value))} className="mt-1 w-full rounded-lg border bg-transparent p-2" /></label>}</div>}<label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300"><input type="checkbox" checked={urgent} onChange={(event) => setUrgent(event.target.checked)} /> Tandai sebagai pengumuman mendesak</label></div><div className="flex justify-end gap-2 border-t border-slate-200 p-4 dark:border-slate-800"><button type="button" onClick={() => setComposeOpen(false)} disabled={busy} className="rounded-lg px-4 py-2 text-sm text-slate-600 hover:bg-slate-100 disabled:opacity-50 dark:text-slate-300 dark:hover:bg-slate-800">Batal</button><button type="submit" disabled={busy} className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}{scheduled ? "Jadwalkan" : "Terbitkan"}</button></div></form></div>}
      </ERPSectionNavigation>
    </main>
  );
}
