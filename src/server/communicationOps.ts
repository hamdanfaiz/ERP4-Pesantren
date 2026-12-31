import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { StoredUserProfile } from "./identityStore";
import { CommunicationStoreError } from "./communicationAnnouncements";
import { isRolePermissionAllowed, type RolePermissionId, type UserRole } from "../rbac";

type Row = Record<string, any>;

let serviceClient: SupabaseClient | null = null;

function client(): SupabaseClient {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) throw new CommunicationStoreError(503, "Layanan komunikasi belum tersedia saat ini. Silakan hubungi administrator pesantren.");
  if (!serviceClient) {
    serviceClient = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
  }
  return serviceClient;
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

function can(actor: StoredUserProfile, permission: RolePermissionId): boolean {
  return isRolePermissionAllowed(actor.role as UserRole, permission, actor.modulePermissions);
}

async function resolveTenantUuid(tenantIdentifier: string): Promise<string> {
  const identifier = String(tenantIdentifier || "").trim();
  if (!identifier) throw new CommunicationStoreError(403, "Tenant aktif tidak ditemukan pada profil.");
  const query = client().from("tenants").select("id,status").limit(2);
  const result = isUuid(identifier) ? await query.eq("id", identifier) : await query.eq("legacy_tenant_key", identifier);
  let rows = result.data;
  let error = result.error;
  if (!error && (!rows || rows.length === 0) && !isUuid(identifier)) {
    const bySlug = await client().from("tenants").select("id,status").eq("slug", identifier.toLowerCase()).limit(2);
    rows = bySlug.data;
    error = bySlug.error;
  }
  if (error) throw new CommunicationStoreError(503, "Tenant belum dapat diverifikasi pada Supabase.");
  if (!Array.isArray(rows) || rows.length !== 1 || String(rows[0].status).toLowerCase() !== "active") {
    throw new CommunicationStoreError(403, "Tenant aktif tidak ditemukan pada Supabase.");
  }
  return String(rows[0].id);
}

function mapRpcError(error: any): never {
  const code = String(error?.code || "");
  if (code === "42501") throw new CommunicationStoreError(403, error?.message || "Operasi komunikasi ditolak.");
  if (code === "P0002") throw new CommunicationStoreError(404, error?.message || "Data komunikasi tidak ditemukan.");
  if (["22023", "22P02", "23514"].includes(code)) throw new CommunicationStoreError(400, error?.message || "Data komunikasi tidak valid.");
  if (["23505", "23503"].includes(code)) throw new CommunicationStoreError(409, error?.message || "Permintaan komunikasi bertentangan dengan data tenant.");
  throw new CommunicationStoreError(503, "Layanan komunikasi operasional belum dapat diproses.");
}

function requirePrivacyAccess(actor: StoredUserProfile) {
  if (!["Admin", "SuperAdmin"].includes(actor.role)
    || !can(actor, "communication.tab.privacy-requests")
    || !can(actor, "communication.action.manage-privacy-requests")) {
    throw new CommunicationStoreError(403, "Akses permintaan hak data tidak diberikan.");
  }
}

function communicationActorRoleLabel(value: unknown): string {
  const role = String(value || "").trim().toLowerCase().replace(/[ -]+/g, "_");
  const labels: Record<string, string> = {
    admin: "Admin",
    super_admin: "Super Admin",
    superadmin: "Super Admin",
    ustadz: "Ustadz",
    teacher: "Ustadz",
    santri: "Santri",
    wali: "Wali Santri",
    wali_santri: "Wali Santri",
    walisantri: "Wali Santri",
    pegawai: "Pegawai",
    staff: "Pegawai",
  };
  return labels[role] || "Pengguna berizin";
}

export async function listCommunicationPrivacyRequests(tenantId: string, actor: StoredUserProfile, offset: number) {
  requirePrivacyAccess(actor);
  const tenant = await resolveTenantUuid(tenantId);
  if (!Number.isSafeInteger(offset) || offset < 0 || offset > 1000000) throw new CommunicationStoreError(400, "Halaman tidak valid.");
  const result = await client().from("communication_privacy_requests")
    .select("id,case_reference,request_type,status,created_at,updated_at")
    .eq("tenant_id", tenant).order("created_at", { ascending: false }).order("id")
    .range(offset, offset + 100);
  if (result.error) mapRpcError(result.error);
  const rows = (result.data || []).slice(0, 100);
  const events = rows.length ? await client().from("communication_privacy_request_events")
    .select("request_id,status,actor_user_id,created_at").eq("tenant_id", tenant)
    .in("request_id", rows.map(row => row.id)).order("created_at").order("id") : { data: [], error: null };
  if (events.error) mapRpcError(events.error);
  const actorIds = [...new Set((events.data || []).map(event => event.actor_user_id))];
  const actors = actorIds.length ? await client().from("profiles").select("user_id,display_name,role")
    .eq("tenant_id", tenant).in("user_id", actorIds) : { data: [], error: null };
  if (actors.error) mapRpcError(actors.error);
  const actorById = new Map((actors.data || []).map(profile => [profile.user_id, profile]));
  return { requests: rows.map(row => ({ ...row, events: (events.data || []).filter(event => event.request_id === row.id)
    .map(event => {
      const actorProfile = actorById.get(event.actor_user_id);
      return { status: event.status, created_at: event.created_at,
        actorDisplayName: String(actorProfile?.display_name || "").trim() || "Pengguna berizin",
        actorRole: communicationActorRoleLabel(actorProfile?.role) };
    }) })),
    hasMore: (result.data || []).length > 100 };
}

export async function recordCommunicationPrivacyRequest(tenantId: string, actor: StoredUserProfile, input: Row) {
  requirePrivacyAccess(actor);
  const tenant = await resolveTenantUuid(tenantId);
  if (!isUuid(String(input.requestKey || "")) || (input.id != null && !isUuid(String(input.id)))) {
    throw new CommunicationStoreError(400, "Kode permintaan tidak valid.");
  }
  const { data, error } = await client().rpc("record_communication_privacy_request", {
    p_tenant: tenant, p_actor: actor.uid, p_request_key: input.requestKey,
    p_case_reference: input.id ? null : String(input.caseReference || "").trim().toUpperCase(),
    p_request_type: input.id ? null : String(input.requestType || ""),
    p_id: input.id || null, p_status: input.id ? String(input.status || "") : null,
  });
  if (error) {
    const code = String(error.code || "");
    if (code === "42501") throw new CommunicationStoreError(403, "Akses permintaan hak data tidak diberikan.");
    if (code === "P0002") throw new CommunicationStoreError(404, "Permintaan hak data tidak ditemukan.");
    if (["23505", "23514"].includes(code)) throw new CommunicationStoreError(409, "Referensi sudah digunakan atau perubahan status tidak diizinkan.");
    if (["22023", "22P02"].includes(code)) throw new CommunicationStoreError(400, "Data permintaan hak data tidak valid.");
    throw new CommunicationStoreError(503, "Permintaan hak data belum dapat diproses.");
  }
  return data as { id: string; alreadyApplied: boolean };
}

export async function listCommunicationOps(tenantId: string, actor: StoredUserProfile) {
  const tenantUuid = await resolveTenantUuid(tenantId);
  const canReadHelpdesk = can(actor, "communication.tab.helpdesk");
  const canReadMessagesTab = can(actor, "communication.tab.messages");
  const canReadTemplates = can(actor, "communication.tab.templates");
  const canReadTicketRoster = canReadHelpdesk && can(actor, "communication.field.ticket-roster");
  const canReadOwnTickets = canReadHelpdesk && can(actor, "communication.field.own-ticket");
  const canReadAssignedTickets = canReadHelpdesk && can(actor, "communication.field.assigned-tickets");
  const canAssignTickets = canReadTicketRoster && can(actor, "communication.action.assign-ticket");
  const canReadMessages = canReadMessagesTab && can(actor, "communication.field.direct-messages");
  const canReadTenantDirectory = canReadMessagesTab && can(actor, "communication.field.tenant-recipient-directory");
  const canReadAdminDirectory = canReadMessagesTab && can(actor, "communication.field.admin-recipient-directory");
  let ticketsQuery: any = null;
  if (canReadTicketRoster || canReadOwnTickets) {
    ticketsQuery = client().from("communication_tickets")
      .select("id,subject,category,description,status,requested_by_user_id,requested_by_name,assigned_to_user_id,resolved_at,created_at,updated_at")
      .eq("tenant_id", tenantUuid);
    if (!canReadTicketRoster) {
      if (canReadOwnTickets && canReadAssignedTickets) {
        ticketsQuery = ticketsQuery.or(`requested_by_user_id.eq.${actor.uid},assigned_to_user_id.eq.${actor.uid}`);
      } else if (canReadAssignedTickets) ticketsQuery = ticketsQuery.eq("assigned_to_user_id", actor.uid);
      else if (canReadOwnTickets) ticketsQuery = ticketsQuery.eq("requested_by_user_id", actor.uid);
      else ticketsQuery = null;
    }
    ticketsQuery = ticketsQuery.order("created_at", { ascending: false }).limit(500);
  }
  let profilesQuery: any = null;
  if (canReadTenantDirectory || canReadAdminDirectory) {
    profilesQuery = client().from("profiles")
      .select("user_id,display_name,role")
      .eq("tenant_id", tenantUuid)
      .eq("status", "active")
      .neq("user_id", actor.uid)
      .order("display_name", { ascending: true })
      .limit(500);
    if (!canReadTenantDirectory) profilesQuery = profilesQuery.in("role", ["Admin", "SuperAdmin", "super_admin"]);
  }
  const [templatesResult, ticketsResult, messagesResult, profilesResult, assigneesResult] = await Promise.all([
    canReadTemplates ? client().from("communication_templates")
      .select("id,name,content,status,created_at,updated_at")
      .eq("tenant_id", tenantUuid)
      .order("updated_at", { ascending: false })
      .limit(500) : Promise.resolve({ data: [], error: null }),
    ticketsQuery || Promise.resolve({ data: [], error: null }),
    canReadMessages ? client().from("communication_direct_messages")
      .select("id,from_user_id,from_name,to_user_id,to_name,body,status,created_at,updated_at")
      .eq("tenant_id", tenantUuid)
      .or(`from_user_id.eq.${actor.uid},to_user_id.eq.${actor.uid}`)
      .order("created_at", { ascending: false })
      .limit(500) : Promise.resolve({ data: [], error: null }),
    profilesQuery || Promise.resolve({ data: [], error: null }),
    canAssignTickets ? client().from("profiles")
      .select("user_id,display_name,role")
      .eq("tenant_id", tenantUuid)
      .eq("status", "active")
      .in("role", ["Admin", "admin", "SuperAdmin", "super_admin", "Ustadz", "ustadz", "Pegawai", "pegawai"])
      .order("display_name", { ascending: true })
      .limit(500) : Promise.resolve({ data: [], error: null }),
  ]);
  if (templatesResult.error || ticketsResult.error || messagesResult.error || profilesResult.error || assigneesResult.error) {
    throw new CommunicationStoreError(503, "Data operasional komunikasi belum dapat dimuat.");
  }
  const ticketRows = (ticketsResult.data || []) as Row[];
  const ticketIds = ticketRows.map((item) => String(item.id));
  const ticketEventsResult = ticketIds.length ? await client().from("communication_ticket_events")
    .select("id,ticket_id,event_type,actor_user_id,details,created_at")
    .eq("tenant_id", tenantUuid).in("ticket_id", ticketIds).order("created_at").order("id")
    : { data: [], error: null };
  if (ticketEventsResult.error) throw new CommunicationStoreError(503, "Riwayat tiket belum dapat dimuat.");
  const ticketActorIds = [...new Set([
    ...(ticketEventsResult.data || []).map((event) => String(event.actor_user_id)),
    ...ticketRows.map((ticket) => String(ticket.assigned_to_user_id || "")),
    ...(ticketEventsResult.data || []).flatMap((event) => {
      const details = event.details && typeof event.details === "object" && !Array.isArray(event.details) ? event.details : {};
      return [String(details.fromUserId || ""), String(details.toUserId || "")];
    }),
  ].filter((id) => isUuid(id)))];
  const ticketActorsResult = ticketActorIds.length ? await client().from("profiles")
    .select("user_id,display_name,role").eq("tenant_id", tenantUuid).in("user_id", ticketActorIds)
    : { data: [], error: null };
  if (ticketActorsResult.error) throw new CommunicationStoreError(503, "Nama petugas pada riwayat tiket belum dapat dimuat.");
  const ticketActorById = new Map((ticketActorsResult.data || []).map((profile) => [profile.user_id, profile]));
  const ticketEventsByTicket = new Map<string, Row[]>();
  for (const event of ticketEventsResult.data || []) {
    const ticketId = String(event.ticket_id);
    const details = event.details && typeof event.details === "object" && !Array.isArray(event.details) ? event.details : {};
    const actorProfile = ticketActorById.get(event.actor_user_id);
    const projected = {
      id: String(event.id),
      eventType: event.event_type === "created" ? "created" : event.event_type === "assigned" ? "assigned" : "status_changed",
      fromStatus: typeof details.from === "string" ? details.from : null,
      toStatus: typeof details.to === "string" ? details.to : typeof details.status === "string" ? details.status : "",
      previousAssigneeName: details.fromUserId ? String(ticketActorById.get(String(details.fromUserId))?.display_name || "Pengguna tidak aktif") : null,
      assigneeName: details.toUserId ? String(ticketActorById.get(String(details.toUserId))?.display_name || "Pengguna tidak aktif") : null,
      actorDisplayName: String(actorProfile?.display_name || "").trim() || "Pengguna berizin",
      actorRole: communicationActorRoleLabel(actorProfile?.role),
      createdAt: String(event.created_at),
    };
    const current = ticketEventsByTicket.get(ticketId) || [];
    current.push(projected);
    ticketEventsByTicket.set(ticketId, current);
  }
  const templates = canReadTemplates ? ((templatesResult.data || []) as Row[])
    .map((item) => ({
      id: String(item.id),
      name: String(item.name),
      content: String(item.content),
      status: String(item.status),
      createdAt: String(item.created_at),
      updatedAt: String(item.updated_at),
    })) : [];
  const directory = ((profilesResult.data || []) as Row[])
    .filter((profile) => canReadTenantDirectory || ["admin", "superadmin", "super_admin"].includes(String(profile.role || "").toLowerCase()))
    .map((profile) => ({
      userId: String(profile.user_id),
      name: String(profile.display_name || profile.user_id),
      role: String(profile.role || ""),
    }));
  return {
    templates,
    tickets: ticketRows.map((item) => ({
      id: String(item.id),
      subject: String(item.subject),
      category: String(item.category),
      description: String(item.description),
      status: String(item.status),
      requestedByName: String(item.requested_by_name),
      assignedToUserId: item.assigned_to_user_id ? String(item.assigned_to_user_id) : null,
      assignedToName: item.assigned_to_user_id ? String(ticketActorById.get(String(item.assigned_to_user_id))?.display_name || "Pengguna tidak aktif") : null,
      resolvedAt: item.resolved_at ? String(item.resolved_at) : null,
      createdAt: String(item.created_at),
      events: ticketEventsByTicket.get(String(item.id)) || [],
      updatedAt: String(item.updated_at),
    })),
    messages: ((messagesResult.data || []) as Row[]).map((item) => ({
      id: String(item.id),
      fromUserId: String(item.from_user_id),
      fromName: String(item.from_name),
      toUserId: String(item.to_user_id),
      toName: String(item.to_name),
      body: String(item.body),
      status: String(item.status),
      createdAt: String(item.created_at),
      updatedAt: String(item.updated_at),
    })),
    directory,
    ticketAssignees: canAssignTickets ? ((assigneesResult.data || []) as Row[]).map((profile) => ({
      userId: String(profile.user_id),
      name: String(profile.display_name || profile.user_id),
      role: String(profile.role || ""),
    })) : [],
  };
}

export async function createCommunicationTicket(
  tenantId: string,
  actor: StoredUserProfile,
  input: { subject?: unknown; category?: unknown; description?: unknown; clientRequestId?: unknown },
) {
  if (!can(actor, "communication.tab.helpdesk") || !can(actor, "communication.action.create-ticket")) throw new CommunicationStoreError(403, "Akun ini tidak dapat membuat tiket bantuan.");
  const tenantUuid = await resolveTenantUuid(tenantId);
  const subject = String(input.subject || "").trim();
  const category = String(input.category || "").trim();
  const description = String(input.description || "").trim();
  const clientRequestId = String(input.clientRequestId || "").trim();
  if (!isUuid(clientRequestId) || subject.length < 2 || subject.length > 180
    || !["Teknis", "Akademik", "Asrama", "Keuangan", "Lainnya"].includes(category)
    || description.length < 1 || description.length > 4000) {
    throw new CommunicationStoreError(400, "Subjek, kategori, atau uraian tiket tidak valid.");
  }
  const { data, error } = await client().rpc("create_communication_ticket", {
    p_tenant_id: tenantUuid,
    p_actor_user_id: actor.uid,
    p_subject: subject,
    p_category: category,
    p_description: description,
    p_requested_by_name: String(actor.name || actor.email || "Pengguna").slice(0, 180),
    p_client_request_id: clientRequestId,
  });
  if (error) mapRpcError(error);
  return data as Row;
}

export async function transitionCommunicationTicket(
  tenantId: string,
  actor: StoredUserProfile,
  ticketId: string,
  input: { status?: unknown; clientRequestId?: unknown },
) {
  if (!can(actor, "communication.tab.helpdesk") || !can(actor, "communication.action.transition-ticket")) throw new CommunicationStoreError(403, "Akun ini tidak memiliki izin mengubah status tiket.");
  const tenantUuid = await resolveTenantUuid(tenantId);
  const status = String(input.status || "").trim();
  const clientRequestId = String(input.clientRequestId || "").trim();
  if (!isUuid(ticketId) || !isUuid(clientRequestId) || !["in_progress", "resolved", "closed"].includes(status)) {
    throw new CommunicationStoreError(400, "Transisi tiket tidak valid.");
  }
  const { data, error } = await client().rpc("transition_communication_ticket", {
    p_tenant_id: tenantUuid,
    p_actor_user_id: actor.uid,
    p_ticket_id: ticketId,
    p_next_status: status,
    p_client_request_id: clientRequestId,
  });
  if (error) mapRpcError(error);
  return data as Row;
}

export async function assignCommunicationTicket(
  tenantId: string,
  actor: StoredUserProfile,
  ticketId: string,
  input: { assigneeUserId?: unknown; clientRequestId?: unknown },
) {
  if (!can(actor, "communication.tab.helpdesk") || !can(actor, "communication.field.ticket-roster")
    || !can(actor, "communication.action.assign-ticket")) throw new CommunicationStoreError(403, "Akun ini tidak memiliki izin menetapkan penanggung jawab tiket.");
  const tenantUuid = await resolveTenantUuid(tenantId);
  const assigneeUserId = input.assigneeUserId == null || input.assigneeUserId === "" ? null : String(input.assigneeUserId).trim();
  const clientRequestId = String(input.clientRequestId || "").trim();
  if (!isUuid(ticketId) || (assigneeUserId !== null && !isUuid(assigneeUserId)) || !isUuid(clientRequestId)) {
    throw new CommunicationStoreError(400, "Penanggung jawab atau permintaan penugasan tidak valid.");
  }
  const { data, error } = await client().rpc("assign_communication_ticket", {
    p_tenant_id: tenantUuid,
    p_actor_user_id: actor.uid,
    p_ticket_id: ticketId,
    p_assigned_to_user_id: assigneeUserId,
    p_client_request_id: clientRequestId,
  });
  if (error) mapRpcError(error);
  return data as Row;
}

export async function createCommunicationDirectMessage(
  tenantId: string,
  actor: StoredUserProfile,
  input: { toUserId?: unknown; body?: unknown; clientRequestId?: unknown },
) {
  if (!can(actor, "communication.tab.messages") || !can(actor, "communication.action.send-message")) throw new CommunicationStoreError(403, "Akun ini tidak dapat mengirim pesan.");
  const tenantUuid = await resolveTenantUuid(tenantId);
  const toUserId = String(input.toUserId || "").trim();
  const body = String(input.body || "").trim();
  const clientRequestId = String(input.clientRequestId || "").trim();
  if (!isUuid(toUserId) || !isUuid(clientRequestId) || body.length < 1 || body.length > 4000) {
    throw new CommunicationStoreError(400, "Penerima atau isi pesan tidak valid.");
  }
  const { data: recipient, error: recipientError } = await client().from("profiles")
    .select("user_id,display_name,email,status")
    .eq("tenant_id", tenantUuid)
    .eq("user_id", toUserId)
    .maybeSingle();
  if (recipientError) throw new CommunicationStoreError(503, "Penerima pesan belum dapat diverifikasi.");
  if (!recipient || String(recipient.status).toLowerCase() !== "active") {
    throw new CommunicationStoreError(404, "Penerima pesan tidak ditemukan pada tenant.");
  }
  const { data, error } = await client().rpc("create_communication_direct_message", {
    p_tenant_id: tenantUuid,
    p_actor_user_id: actor.uid,
    p_to_user_id: toUserId,
    p_from_name: String(actor.name || actor.email || "Pengguna").slice(0, 180),
    p_to_name: String(recipient.display_name || recipient.email || toUserId).slice(0, 180),
    p_body: body,
    p_client_request_id: clientRequestId,
  });
  if (error) mapRpcError(error);
  return data as Row;
}

export async function transitionCommunicationDirectMessage(
  tenantId: string,
  actor: StoredUserProfile,
  messageId: string,
  input: { status?: unknown; clientRequestId?: unknown },
) {
  if (!can(actor, "communication.tab.messages") || !can(actor, "communication.action.update-message-status")) throw new CommunicationStoreError(403, "Akun ini tidak dapat mengubah status pesan.");
  const tenantUuid = await resolveTenantUuid(tenantId);
  const status = String(input.status || "").trim();
  const clientRequestId = String(input.clientRequestId || "").trim();
  if (!isUuid(messageId) || !isUuid(clientRequestId) || !["read", "archived"].includes(status)) {
    throw new CommunicationStoreError(400, "Transisi pesan tidak valid.");
  }
  const { data, error } = await client().rpc("transition_communication_direct_message", {
    p_tenant_id: tenantUuid,
    p_actor_user_id: actor.uid,
    p_message_id: messageId,
    p_next_status: status,
    p_client_request_id: clientRequestId,
  });
  if (error) mapRpcError(error);
  return data as Row;
}

export async function upsertCommunicationTemplate(
  tenantId: string,
  actor: StoredUserProfile,
  input: { id?: unknown; name?: unknown; content?: unknown; status?: unknown; clientRequestId?: unknown },
) {
  if (!can(actor, "communication.tab.templates") || !can(actor, "communication.action.manage-templates")) throw new CommunicationStoreError(403, "Hanya Admin yang dapat mengelola templat.");
  const tenantUuid = await resolveTenantUuid(tenantId);
  const idRaw = String(input.id || "").trim();
  const name = String(input.name || "").trim();
  const content = String(input.content || "").trim();
  const status = String(input.status || "active").trim();
  const clientRequestId = String(input.clientRequestId || "").trim();
  if ((idRaw && !isUuid(idRaw)) || !isUuid(clientRequestId)
    || name.length < 2 || name.length > 120
    || content.length < 1 || content.length > 12000
    || !["active", "archived"].includes(status)) {
    throw new CommunicationStoreError(400, "Data templat tidak valid.");
  }
  const { data, error } = await client().rpc("upsert_communication_template", {
    p_tenant_id: tenantUuid,
    p_actor_user_id: actor.uid,
    p_template_id: idRaw || null,
    p_name: name,
    p_content: content,
    p_status: status,
    p_client_request_id: clientRequestId,
  });
  if (error) mapRpcError(error);
  return data as Row;
}
