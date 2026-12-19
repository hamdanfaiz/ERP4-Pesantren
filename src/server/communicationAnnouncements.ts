import { createHash } from 'node:crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { getUserProfile, listTenantProfiles, type StoredUserProfile } from './identityStore';
import { isRolePermissionAllowed, type UserRole } from '../rbac';
import { AnnouncementAttachmentError, readAnnouncementPdf, storeAnnouncementPdf } from './communicationAttachment';
import { communicationEmailConfig } from './communicationEmail';

export class CommunicationStoreError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = 'CommunicationStoreError';
    this.status = status;
  }
}

type AnnouncementRow = {
  id: string;
  tenant_id: string;
  title: string;
  body: string;
  target_audience: string;
  status: 'draft' | 'scheduled' | 'sent';
  is_urgent: boolean;
  read_count: number;
  legacy_read_count: number;
  created_by_user_id: string;
  created_at: string;
  scheduled_at: string | null;
  delivery_managed?: boolean;
  client_request_id?: string | null;
  recurrence_interval?: string | null;
  recurrence_remaining?: number;
  attachment_path?: string | null;
  attachment_name?: string | null;
  attachment_sha256?: string | null;
  attachment_size?: number | null;
  email_notify?: boolean;
};

let serviceClient: SupabaseClient | null = null;

function getServiceClient(): SupabaseClient {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) throw new CommunicationStoreError(503, 'Layanan ini belum tersedia saat ini. Silakan hubungi administrator pesantren.');
  if (!serviceClient) {
    serviceClient = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
  }
  return serviceClient;
}

function normalizedRole(profile: StoredUserProfile): string {
  return String(profile.role || '').trim().toLowerCase();
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

async function resolveTenantUuid(tenantIdentifier: string): Promise<string> {
  const identifier = String(tenantIdentifier || '').trim();
  if (!identifier) throw new CommunicationStoreError(403, 'Tenant aktif tidak ditemukan pada profil.');
  const client = getServiceClient();
  const query = client.from('tenants').select('id,status').limit(2);
  const result = isUuid(identifier)
    ? await query.eq('id', identifier)
    : await query.eq('legacy_tenant_key', identifier);
  let rows = result.data;
  let error = result.error;
  if (!error && (!rows || rows.length === 0) && !isUuid(identifier)) {
    const bySlug = await client.from('tenants').select('id,status').eq('slug', identifier.toLowerCase()).limit(2);
    rows = bySlug.data;
    error = bySlug.error;
  }
  if (error) throw new CommunicationStoreError(503, 'Tenant belum dapat diverifikasi pada Supabase.');
  if (!Array.isArray(rows) || rows.length !== 1 || String(rows[0].status).toLowerCase() !== 'active') {
    throw new CommunicationStoreError(403, 'Tenant aktif tidak ditemukan pada Supabase.');
  }
  return String(rows[0].id);
}

const ALLOWED_ANNOUNCEMENT_TARGETS = [
  'Semua Wali Santri', 'Guru & Musyrif', 'Semua Santri', 'Wali Santri Kelas VII - A',
];

function classAudience(target: string): { kind: string; id: string } | null {
  const match = /^(wali_class|student_class):((?:[0-9a-f]{2})+)$/.exec(target);
  if (!match || target.length > 1300) return null;
  const id = Buffer.from(match[2], 'hex').toString('utf8');
  if (!id || id.length > 160 || Buffer.from(id, 'utf8').toString('hex') !== match[2]) return null;
  return { kind: match[1], id };
}

async function validateAnnouncementTarget(tenantId: string, target: string) {
  if (ALLOWED_ANNOUNCEMENT_TARGETS.includes(target)) return;
  const selected = classAudience(target);
  if (!selected) throw new CommunicationStoreError(400, 'Target pengumuman tidak valid.');
  const { data, error } = await getServiceClient().from('master_data_records').select('id,status')
    .eq('tenant_id', tenantId).eq('category', 'Kelas').eq('id', selected.id).maybeSingle();
  if (error) throw new CommunicationStoreError(503, 'Kelas penerima belum dapat diperiksa.');
  if (!data || !['active', 'aktif'].includes(String(data.status).toLowerCase())) {
    throw new CommunicationStoreError(400, 'Kelas penerima tidak aktif atau tidak ditemukan pada pesantren ini.');
  }
}

export async function listCommunicationAudienceClasses(tenantId: string, actor: StoredUserProfile) {
  if (!isRolePermissionAllowed(actor.role as UserRole, 'communication.tab.announcements', actor.modulePermissions)
    || !isRolePermissionAllowed(actor.role as UserRole, 'communication.action.publish-announcement', actor.modulePermissions)) {
    throw new CommunicationStoreError(403, 'Akses kelas penerima tidak diberikan.');
  }
  const tenantUuid = await resolveTenantUuid(tenantId);
  const classes: Array<{ id: string; name: string; waliTarget: string; studentTarget: string }> = [];
  for (let offset = 0; offset < 5000; offset += 500) {
    const { data, error } = await getServiceClient().from('master_data_records').select('id,name,status')
      .eq('tenant_id', tenantUuid).eq('category', 'Kelas').order('name').order('id').range(offset, offset + 499);
    if (error || !Array.isArray(data)) throw new CommunicationStoreError(503, 'Daftar kelas belum dapat dimuat.');
    for (const row of data) {
      if (!['active', 'aktif'].includes(String(row.status).toLowerCase())) continue;
      const hex = Buffer.from(String(row.id), 'utf8').toString('hex');
      if (!hex || hex.length > 1280) continue;
      classes.push({ id: String(row.id), name: String(row.name), waliTarget: 'wali_class:' + hex, studentTarget: 'student_class:' + hex });
    }
    if (data.length < 500) return { classes };
  }
  throw new CommunicationStoreError(503, 'Daftar kelas melewati batas aman pemuatan.');
}

async function announcementRecipientUserIds(tenantUuid: string, target: string): Promise<Set<string>> {
  if (!ALLOWED_ANNOUNCEMENT_TARGETS.includes(target) && !classAudience(target)) return new Set();
  const client = getServiceClient();
  const recipients = new Set<string>();
  const pageSize = 500;
  const maxRecipients = 50000;
  for (let offset = 0; offset < maxRecipients; offset += pageSize) {
    const { data, error } = await client.rpc('communication_announcement_recipient_user_ids', {
      p_tenant_id: tenantUuid,
      p_target_audience: target,
    }).range(offset, offset + pageSize - 1);
    if (error || !Array.isArray(data)) {
      throw new CommunicationStoreError(503, 'Daftar penerima pengumuman belum dapat diverifikasi.');
    }
    for (const row of data as Array<{ user_id?: string }>) {
      const userId = String(row.user_id || '').trim();
      if (userId) recipients.add(userId);
    }
    if (data.length < pageSize) return recipients;
  }
  throw new CommunicationStoreError(503, 'Jumlah penerima pengumuman melebihi batas pemrosesan aman.');
}
async function announcementRecipientsByTarget(tenantUuid: string, targets: string[]) {
  const uniqueTargets = [...new Set(targets)].filter((target) => ALLOWED_ANNOUNCEMENT_TARGETS.includes(target) || classAudience(target));
  const entries = await Promise.all(uniqueTargets.map(async (target) => [
    target,
    await announcementRecipientUserIds(tenantUuid, target),
  ] as const));
  return new Map<string, Set<string>>(entries);
}

async function announcementTargetLabels(tenantUuid: string, targets: string[]) {
  const parsed = targets.map((target) => [target, classAudience(target)] as const).filter((entry) => entry[1] !== null);
  const labels = new Map<string, string>();
  const ids = [...new Set(parsed.map((entry) => entry[1]!.id))];
  for (let offset = 0; offset < ids.length; offset += 100) {
    const { data, error } = await getServiceClient().from('master_data_records').select('id,name')
      .eq('tenant_id', tenantUuid).eq('category', 'Kelas').in('id', ids.slice(offset, offset + 100));
    if (error || !Array.isArray(data)) throw new CommunicationStoreError(503, 'Nama kelas penerima belum dapat dimuat.');
    const names = new Map(data.map((row) => [String(row.id), String(row.name)]));
    for (const [target, item] of parsed) {
      if (item && names.has(item.id)) labels.set(target, (item.kind === 'wali_class' ? 'Wali Santri · ' : 'Santri · ') + names.get(item.id));
    }
  }
  return labels;
}

/** Preview the current audience without exposing account identities. */
export async function previewCommunicationAudience(tenantId: string, actor: StoredUserProfile, targetValue: unknown) {
  if (!isRolePermissionAllowed(actor.role as UserRole, 'communication.tab.announcements', actor.modulePermissions)
    || !isRolePermissionAllowed(actor.role as UserRole, 'communication.action.publish-announcement', actor.modulePermissions)
    || !isRolePermissionAllowed(actor.role as UserRole, 'communication.field.audience-metrics', actor.modulePermissions)) {
    throw new CommunicationStoreError(403, 'Akses pratinjau penerima tidak diberikan.');
  }
  const target = String(targetValue || '').trim();
  const tenantUuid = await resolveTenantUuid(tenantId);
  await validateAnnouncementTarget(tenantUuid, target);
  return { target, total: (await announcementRecipientUserIds(tenantUuid, target)).size };
}

function mapAnnouncement(row: AnnouncementRow, readCount: number, totalTarget: number, readByActor: boolean, actorName: string, includeAudienceMetrics = false) {
  const createdAt = new Date(row.scheduled_at || row.created_at);
  const date = Number.isNaN(createdAt.getTime()) ? '' : createdAt.toISOString().slice(0, 10);
  return {
    id: row.id,
    title: row.title,
    content: row.body,
    target: row.target_audience,
    date,
    scheduledAt: row.scheduled_at,
    deliveryManaged: Boolean(row.delivery_managed),
    recurrenceInterval: row.recurrence_interval || null,
    recurrenceRemaining: Number(row.recurrence_remaining || 0),
    attachment: row.attachment_name ? { name: row.attachment_name, size: row.attachment_size } : null,
    status: row.status === 'sent' ? 'Sent' : row.status === 'scheduled' ? 'Scheduled' : 'Draft',
    readCount: includeAudienceMetrics ? readCount : undefined,
    legacyReadCount: includeAudienceMetrics ? Number(row.legacy_read_count || 0) : undefined,
    totalTarget: includeAudienceMetrics ? totalTarget : undefined,
    readByCurrentUser: readByActor,
    acknowledgedBy: readByActor && actorName ? [actorName] : [],
    isUrgent: row.is_urgent,
  };
}

export async function listCommunicationAnnouncements(tenantId: string, actor: StoredUserProfile) {
  if (!isRolePermissionAllowed(actor.role as UserRole, 'communication.tab.announcements', actor.modulePermissions)) {
    throw new CommunicationStoreError(403, 'Akses ke bagian pengumuman tidak diberikan kepada akun Anda.');
  }
  const client = getServiceClient();
  const tenantUuid = await resolveTenantUuid(tenantId);
  const canManageAnnouncements = isRolePermissionAllowed(actor.role as UserRole, 'communication.action.publish-announcement', actor.modulePermissions);
  const canSeeAudienceMetrics = isRolePermissionAllowed(actor.role as UserRole, 'communication.field.audience-metrics', actor.modulePermissions);
  let rowsQuery: any = client.from('communication_announcements')
    .select('id,tenant_id,title,body,target_audience,status,is_urgent,read_count,legacy_read_count,created_by_user_id,created_at,scheduled_at,delivery_managed,recurrence_interval,recurrence_remaining,attachment_name,attachment_size')
    .eq('tenant_id', tenantUuid)
  if (!canManageAnnouncements) rowsQuery = rowsQuery.eq('status', 'sent');
  const rowsResult = await rowsQuery
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(500);
  if (rowsResult.error) throw new CommunicationStoreError(503, 'Pengumuman belum dapat dimuat dari Supabase.');
  const rows = (rowsResult.data || []) as AnnouncementRow[];
  const recipientsByTarget = await announcementRecipientsByTarget(tenantUuid, rows.map((row) => row.target_audience));
  const visibleRows = rows.filter((row) => canManageAnnouncements
    ? true
    : row.status === 'sent' && recipientsByTarget.get(row.target_audience)?.has(actor.uid));
  if (!visibleRows.length) return [];
  const targetLabels = await announcementTargetLabels(tenantUuid, visibleRows.map((row) => row.target_audience));

  const announcementIds = visibleRows.map((row) => row.id);
  const readsResult = await client.from('communication_announcement_reads')
    .select('announcement_id')
    .eq('tenant_id', tenantUuid)
    .eq('user_id', actor.uid)
    .in('announcement_id', announcementIds)
    .limit(500);
  if (readsResult.error) throw new CommunicationStoreError(503, 'Status baca pengumuman belum dapat dimuat.');
  const actorReadIds = new Set((readsResult.data || []).map((read) => String(read.announcement_id)));

  return visibleRows.map((row) => {
    const totalTarget = recipientsByTarget.get(row.target_audience)?.size || 0;
    return { ...mapAnnouncement(row, Number(row.read_count || 0) + Number(row.legacy_read_count || 0), totalTarget, actorReadIds.has(row.id), actor.name, canSeeAudienceMetrics), targetLabel: targetLabels.get(row.target_audience) || row.target_audience };
  });
}

export async function createCommunicationAnnouncement(
  tenantId: string,
  actor: StoredUserProfile,
  input: { title: unknown; content: unknown; target: unknown; isUrgent: unknown; scheduledAt?: unknown; clientRequestId?: unknown;
    recurrenceInterval?: unknown; recurrenceRemaining?: unknown; attachment?: unknown; notifyEmail?: unknown },
) {
  if (!isRolePermissionAllowed(actor.role as UserRole, 'communication.tab.announcements', actor.modulePermissions)
    || !isRolePermissionAllowed(actor.role as UserRole, 'communication.action.publish-announcement', actor.modulePermissions)) {
    throw new CommunicationStoreError(403, 'Hanya Admin tenant yang dapat menerbitkan pengumuman.');
  }
  const rawTitle = String(input.title || '').trim();
  const content = String(input.content || '').trim();
  const target = String(input.target || '').trim();
  const title = input.isUrgent === true && !rawTitle.toLowerCase().startsWith('darurat:') ? 'DARURAT: ' + rawTitle : rawTitle;
  if (!title || title.length > 180 || !content || content.length > 12000) {
    throw new CommunicationStoreError(400, 'Judul, isi, atau target pengumuman tidak valid.');
  }
  const tenantUuid = await resolveTenantUuid(tenantId);
  if (input.notifyEmail === true) {
    if (!isRolePermissionAllowed(actor.role as UserRole, 'communication.action.send-announcement-email', actor.modulePermissions))
      throw new CommunicationStoreError(403, 'Akses pemberitahuan email tidak diberikan.');
    if (!communicationEmailConfig()?.tenants.includes(tenantUuid.toLowerCase()))
      throw new CommunicationStoreError(503, 'Pemberitahuan email belum diaktifkan untuk pesantren ini.');
  }
  const scheduledAt = input.scheduledAt == null || input.scheduledAt === '' ? null : String(input.scheduledAt);
  const requestId = input.clientRequestId == null ? null : String(input.clientRequestId);
  const recurrenceRemaining = input.recurrenceRemaining == null ? 0 : Number(input.recurrenceRemaining);
  const recurrenceInterval = input.recurrenceInterval == null || input.recurrenceInterval === '' ? null : String(input.recurrenceInterval);
  if (!Number.isInteger(recurrenceRemaining) || recurrenceRemaining < 0 || recurrenceRemaining > 11
    || (recurrenceRemaining > 0 && (!scheduledAt || !requestId || !['daily','weekly','monthly'].includes(recurrenceInterval || '')))
    || (recurrenceRemaining === 0 && recurrenceInterval !== null)) {
    throw new CommunicationStoreError(400, 'Pengulangan memerlukan jadwal dan 1–11 penerbitan tambahan.');
  }
  if ((requestId && !isUuid(requestId)) || (scheduledAt && (!requestId || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(scheduledAt)
    || !Number.isFinite(Date.parse(scheduledAt)) || Date.parse(scheduledAt) <= Date.now()
    || Date.parse(scheduledAt) > Date.now() + 366 * 86400000))) {
    throw new CommunicationStoreError(400, 'Waktu terbit harus di masa mendatang, maksimal 366 hari.');
  }
  await validateAnnouncementTarget(tenantUuid, target);
  const totalTarget = (await announcementRecipientUserIds(tenantUuid, target)).size;
  if (totalTarget === 0) {
    throw new CommunicationStoreError(409, 'Belum ada akun aktif dan tertaut pada audiens ini; pengumuman belum diterbitkan.');
  }
  const labels = await announcementTargetLabels(tenantUuid, [target]);
  const client = getServiceClient();
  let attachment = {};
  if (input.attachment != null) {
    if (!requestId || !isRolePermissionAllowed(actor.role as UserRole, 'communication.action.attach-announcement', actor.modulePermissions)) {
      throw new CommunicationStoreError(403, 'Akses melampirkan berkas pengumuman tidak diberikan.');
    }
    try { attachment = await storeAnnouncementPdf(client, tenantUuid, requestId.toLowerCase(), input.attachment); }
    catch (error) {
      if (error instanceof AnnouncementAttachmentError) throw new CommunicationStoreError(error.status, error.message);
      throw new CommunicationStoreError(503, 'Lampiran belum dapat disimpan.');
    }
  }
  const { data, error } = await client.from('communication_announcements').insert({
    tenant_id: tenantUuid,
    title,
    body: content,
    target_audience: target,
    status: scheduledAt ? 'scheduled' : 'sent',
    scheduled_at: scheduledAt,
    delivery_managed: Boolean(scheduledAt),
    client_request_id: requestId,
    recurrence_interval: recurrenceInterval,
    recurrence_remaining: recurrenceRemaining,
    is_urgent: input.isUrgent === true,
    email_notify: input.notifyEmail === true,
    created_by_user_id: actor.uid,
    ...attachment,
  }).select('id,tenant_id,title,body,target_audience,status,is_urgent,read_count,legacy_read_count,created_by_user_id,created_at,scheduled_at,delivery_managed,recurrence_interval,recurrence_remaining,attachment_name,attachment_size').single();
  if (error?.code === '23505' && requestId) {
    const existing = await client.from('communication_announcements')
      .select('id,tenant_id,title,body,target_audience,status,is_urgent,read_count,legacy_read_count,created_by_user_id,created_at,scheduled_at,client_request_id,delivery_managed,recurrence_interval,recurrence_remaining,attachment_path,attachment_name,attachment_sha256,attachment_size,email_notify')
      .eq('tenant_id', tenantUuid).eq('client_request_id', requestId).maybeSingle();
    const row = existing.data as AnnouncementRow | null;
    if (existing.error || !row || row.created_by_user_id !== actor.uid || row.title !== title || row.body !== content
      || row.target_audience !== target || row.is_urgent !== (input.isUrgent === true) || Boolean(row.email_notify) !== (input.notifyEmail === true)
      || (row.recurrence_interval || null) !== recurrenceInterval || Number(row.recurrence_remaining || 0) !== recurrenceRemaining
      || (row.attachment_path || null) !== ((attachment as { attachment_path?: string }).attachment_path || null)
      || (row.attachment_name || null) !== ((attachment as { attachment_name?: string }).attachment_name || null)
      || (row.scheduled_at ? new Date(row.scheduled_at).getTime() : null) !== (scheduledAt ? Date.parse(scheduledAt) : null)) {
      throw new CommunicationStoreError(409, 'Kunci permintaan sudah digunakan untuk pengumuman lain.');
    }
    return { ...mapAnnouncement(row, Number(row.read_count || 0) + Number(row.legacy_read_count || 0), totalTarget, false, actor.name, true), targetLabel: labels.get(target) || target };
  }
  if (error || !data) {
    throw new CommunicationStoreError(503, 'Pengumuman belum dapat disimpan ke Supabase.');
  }
  return { ...mapAnnouncement(data as AnnouncementRow, Number(data.read_count || 0) + Number(data.legacy_read_count || 0), totalTarget, false, actor.name, true), targetLabel: labels.get(target) || target };
}

export async function downloadCommunicationAttachment(tenantId: string, actor: StoredUserProfile, id: string) {
  if (!isUuid(id) || !isRolePermissionAllowed(actor.role as UserRole, 'communication.tab.announcements', actor.modulePermissions)) {
    throw new CommunicationStoreError(403, 'Akses pengumuman tidak diberikan.');
  }
  const tenant = await resolveTenantUuid(tenantId);
  const client = getServiceClient();
  const { data: row, error } = await client.from('communication_announcements')
    .select('target_audience,status,attachment_path,attachment_name,attachment_sha256')
    .eq('tenant_id', tenant).eq('id', id).maybeSingle();
  if (error) throw new CommunicationStoreError(503, 'Lampiran belum dapat diperiksa.');
  if (!row?.attachment_path || !row.attachment_name || !row.attachment_sha256) throw new CommunicationStoreError(404, 'Lampiran tidak ditemukan.');
  const manager = isRolePermissionAllowed(actor.role as UserRole, 'communication.action.publish-announcement', actor.modulePermissions);
  if (!manager && (row.status !== 'sent' || !(await announcementRecipientUserIds(tenant, row.target_audience)).has(actor.uid))) {
    throw new CommunicationStoreError(403, 'Lampiran tidak ditujukan kepada akun Anda.');
  }
  try { return { name: String(row.attachment_name), bytes: await readAnnouncementPdf(client, tenant, row.attachment_path, row.attachment_sha256) }; }
  catch (cause) {
    if (cause instanceof AnnouncementAttachmentError) throw new CommunicationStoreError(cause.status, cause.message);
    throw new CommunicationStoreError(503, 'Lampiran belum dapat dibuka.');
  }
}

export async function cancelCommunicationAnnouncementSchedule(tenantId: string, actor: StoredUserProfile, id: string) {
  if (!isUuid(id) || !isRolePermissionAllowed(actor.role as UserRole, 'communication.tab.announcements', actor.modulePermissions)
    || !isRolePermissionAllowed(actor.role as UserRole, 'communication.action.publish-announcement', actor.modulePermissions)) {
    throw new CommunicationStoreError(403, 'Akses pembatalan jadwal tidak diberikan.');
  }
  const tenantUuid = await resolveTenantUuid(tenantId);
  const { data, error } = await getServiceClient().from('communication_announcements')
    .update({ status: 'draft', delivery_managed: false, updated_at: new Date().toISOString() })
    .eq('tenant_id', tenantUuid).eq('id', id).eq('status', 'scheduled').eq('delivery_managed', true)
    .select('id').maybeSingle();
  if (error) throw new CommunicationStoreError(503, 'Jadwal belum dapat dibatalkan.');
  if (!data) throw new CommunicationStoreError(409, 'Jadwal sudah berubah atau tidak dapat dibatalkan.');
}

/** Dispatch only explicitly managed schedules. Recheck the publisher and audience at delivery time. */
export async function publishDueCommunicationAnnouncements(tenantFilter?: string) {
  const client = getServiceClient();
  if (tenantFilter && !isUuid(tenantFilter)) throw new CommunicationStoreError(400, 'Tenant tidak valid.');
  let query = client.from('communication_announcements')
    .select('id,tenant_id,target_audience,created_by_user_id,attachment_name,email_notify')
    .eq('status', 'scheduled').eq('delivery_managed', true).lte('scheduled_at', new Date().toISOString());
  if (tenantFilter) query = query.eq('tenant_id', tenantFilter);
  const { data, error } = await query.order('scheduled_at').order('id').limit(100);
  if (error || !Array.isArray(data)) throw new CommunicationStoreError(503, 'Jadwal pengumuman belum dapat diperiksa.');
  for (const row of data) {
    let authorized = false;
    try {
      const actor = await getUserProfile(String(row.created_by_user_id));
      authorized = Boolean(actor && actor.status === 'active' && actor.tenantId === row.tenant_id
        && isRolePermissionAllowed(actor.role as UserRole, 'communication.tab.announcements', actor.modulePermissions)
        && isRolePermissionAllowed(actor.role as UserRole, 'communication.action.publish-announcement', actor.modulePermissions)
        && (!row.attachment_name || isRolePermissionAllowed(actor.role as UserRole, 'communication.action.attach-announcement', actor.modulePermissions))
        && (!row.email_notify || isRolePermissionAllowed(actor.role as UserRole, 'communication.action.send-announcement-email', actor.modulePermissions)));
      if (authorized) {
        await validateAnnouncementTarget(String(row.tenant_id), String(row.target_audience));
        authorized = (await announcementRecipientUserIds(String(row.tenant_id), String(row.target_audience))).size > 0;
      }
    } catch (problem) {
      if (problem instanceof CommunicationStoreError && problem.status === 400) authorized = false;
      else continue; // Transient failures are retried on the next cycle.
    }
    const update = await client.from('communication_announcements')
      .update({ status: authorized ? 'sent' : 'draft', delivery_managed: false, updated_at: new Date().toISOString() })
      .eq('tenant_id', row.tenant_id).eq('id', row.id).eq('status', 'scheduled').eq('delivery_managed', true);
    if (update.error) throw new CommunicationStoreError(503, 'Status jadwal belum dapat disimpan.');
  }
}

export async function acknowledgeCommunicationAnnouncement(tenantId: string, actor: StoredUserProfile, announcementId: string) {
  if (!isRolePermissionAllowed(actor.role as UserRole, 'communication.tab.announcements', actor.modulePermissions)
    || !isRolePermissionAllowed(actor.role as UserRole, 'communication.action.acknowledge-announcement', actor.modulePermissions)) {
    throw new CommunicationStoreError(403, 'Hanya akun Wali Santri yang dapat mengonfirmasi pengumuman.');
  }
  const client = getServiceClient();
  const tenantUuid = await resolveTenantUuid(tenantId);
  const { data: announcement, error: announcementError } = await client.from('communication_announcements')
    .select('id,target_audience,status')
    .eq('tenant_id', tenantUuid)
    .eq('id', announcementId)
    .maybeSingle();
  if (announcementError) throw new CommunicationStoreError(503, 'Pengumuman belum dapat diverifikasi.');
  if (!announcement || announcement.status !== 'sent') throw new CommunicationStoreError(404, 'Pengumuman tidak ditemukan.');
  const recipients = await announcementRecipientUserIds(tenantUuid, String(announcement.target_audience));
  if (!recipients.has(actor.uid)) {
    throw new CommunicationStoreError(403, 'Pengumuman ini bukan untuk akun Anda.');
  }

  const { error } = await client.from('communication_announcement_reads').insert({
    tenant_id: tenantUuid,
    announcement_id: announcementId,
    user_id: actor.uid,
  });
  if (!error) return { alreadyRead: false };
  if (error.code === '23505') return { alreadyRead: true };
  throw new CommunicationStoreError(503, 'Konfirmasi baca belum dapat disimpan.');
}
type PreparedLegacyAnnouncement = {
  legacy_source_id: string;
  title: string;
  body: string;
  target_audience: string;
  status: 'draft' | 'scheduled' | 'sent';
  is_urgent: boolean;
  legacy_read_count: number;
  created_at: string;
  scheduled_at: string | null;
  acknowledged_user_ids: string[];
};

type LegacyAnnouncementPreview = {
  tenantUuid: string;
  rows: PreparedLegacyAnnouncement[];
  issues: Array<{ sourceId: string; reason: string }>;
  warnings: Array<{ sourceId: string; reason: string }>;
  fingerprint: string;
};

function toLegacyCreatedAt(value: unknown): string | null {
  let dateValue = value;
  if (dateValue && typeof dateValue === 'object' && 'toDate' in dateValue && typeof (dateValue as any).toDate === 'function') {
    dateValue = (dateValue as any).toDate();
  }
  if (typeof dateValue === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateValue)) {
    const parsed = new Date(`${dateValue}T00:00:00.000Z`);
    return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
  }
  const parsed = dateValue instanceof Date ? dateValue : new Date(String(dateValue || ''));
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

export async function previewLegacyCommunicationAnnouncements(
  tenantIdentifier: string,
  actor: StoredUserProfile,
  sourceRows: Array<{ sourceId: string; value: Record<string, any> }>,
): Promise<LegacyAnnouncementPreview> {
  if (!['admin', 'superadmin', 'super_admin'].includes(normalizedRole(actor))) {
    throw new CommunicationStoreError(403, 'Hanya Admin tenant yang dapat mengimpor pengumuman.');
  }
  if (!Array.isArray(sourceRows) || sourceRows.length > 500) {
    throw new CommunicationStoreError(413, 'Impor pengumuman dibatasi maksimal 500 record per preview.');
  }
  const [tenantUuid, profiles] = await Promise.all([
    resolveTenantUuid(tenantIdentifier),
    listTenantProfiles(tenantIdentifier),
  ]);
  const issues: LegacyAnnouncementPreview['issues'] = [];
  const warnings: LegacyAnnouncementPreview['warnings'] = [];
  const rows: PreparedLegacyAnnouncement[] = [];
  const sourceIds = new Set<string>();
  const allowedTargets = ALLOWED_ANNOUNCEMENT_TARGETS;
  const orderedSourceRows = [...sourceRows].sort((left, right) => String(left?.sourceId || '').localeCompare(String(right?.sourceId || '')));
  const recipientIdsByTarget = await announcementRecipientsByTarget(tenantUuid, orderedSourceRows.map((item) => String(item?.value?.target || '').trim()));

  for (const item of orderedSourceRows) {
    const sourceId = String(item?.sourceId || '').trim();
    const value = item?.value || {};
    const issue = (reason: string) => issues.push({ sourceId: sourceId || '(tanpa id)', reason });
    if (!sourceId || sourceId.length > 1800 || sourceIds.has(sourceId)) {
      issue('ID dokumen kosong, terlalu panjang, atau duplikat.');
      continue;
    }
    sourceIds.add(sourceId);
    const rawTitle = String(value.title || '').trim();
    const title = value.isUrgent === true && !rawTitle.toLowerCase().startsWith('darurat:') ? `DARURAT: ${rawTitle}` : rawTitle;
    const body = String(value.content ?? value.body ?? '').trim();
    const target = String(value.target || '').trim();
    const rawStatus = String(value.status || 'draft').trim().toLowerCase();
    const status = rawStatus === 'sent' ? 'sent' : rawStatus === 'scheduled' ? 'scheduled' : rawStatus === 'draft' ? 'draft' : null;
    const createdAt = toLegacyCreatedAt(value.createdAt ?? value.date);
    const scheduledAt = status === 'scheduled' ? toLegacyCreatedAt(value.scheduledAt ?? value.scheduledDate ?? value.date) : null;
    if (!title || title.length > 180 || !body || body.length > 12000 || !allowedTargets.includes(target) || !status || !createdAt || (status === 'scheduled' && !scheduledAt)) {
      issue('Judul, isi, audiens, status, atau tanggal tidak valid; sesuaikan record sumber lalu preview ulang.');
      continue;
    }

    const rawAcknowledgedBy = Array.isArray(value.acknowledgedBy) ? value.acknowledgedBy : [];
    if (!Array.isArray(value.acknowledgedBy) && value.acknowledgedBy != null) {
      issue('Daftar konfirmasi baca lama tidak berbentuk array.');
      continue;
    }
    const mappedUserIds = new Set<string>();
    let hasUnmatchedAcknowledgement = false;
    for (const rawName of rawAcknowledgedBy) {
      const name = String(rawName || '').trim().toLocaleLowerCase();
      if (!name) continue;
      const matches = profiles.filter((profile) =>
        String(profile.name || '').trim().toLocaleLowerCase() === name
        && ['walisantri', 'wali_santri'].includes(normalizedRole(profile))
        && recipientIdsByTarget.get(target)?.has(profile.uid) === true);
      if (matches.length !== 1) {
        hasUnmatchedAcknowledgement = true;
        issue('Satu atau lebih konfirmasi baca tidak cocok secara unik dengan akun Wali aktif pada audiens ini.');
        break;
      }
      mappedUserIds.add(matches[0].uid);
    }
    if (hasUnmatchedAcknowledgement) continue;

    const rawReadCount = value.readCount == null ? mappedUserIds.size : Number(value.readCount);
    if (!Number.isSafeInteger(rawReadCount) || rawReadCount < mappedUserIds.size) {
      issue('Jumlah baca lama tidak valid atau lebih kecil daripada daftar konfirmasi yang dapat dipetakan.');
      continue;
    }
    const legacyReadCount = rawReadCount - mappedUserIds.size;
    if (legacyReadCount > 0) {
      warnings.push({ sourceId, reason: `${legacyReadCount} hitungan baca lama tidak memiliki identitas akun; nilai agregat akan tetap disimpan terpisah.` });
    }
    rows.push({
      legacy_source_id: sourceId,
      title,
      body,
      target_audience: target,
      status,
      is_urgent: value.isUrgent === true,
      legacy_read_count: legacyReadCount,
      created_at: createdAt,
      scheduled_at: scheduledAt,
      acknowledged_user_ids: Array.from(mappedUserIds).sort(),
    });
  }

  const fingerprint = createHash('sha256')
    .update(JSON.stringify({ tenantUuid, rows, issues, warnings }))
    .digest('hex');
  return { tenantUuid, rows, issues, warnings, fingerprint };
}

export async function applyLegacyCommunicationAnnouncements(preview: LegacyAnnouncementPreview, actor: StoredUserProfile) {
  if (!['admin', 'superadmin', 'super_admin'].includes(normalizedRole(actor))) {
    throw new CommunicationStoreError(403, 'Hanya Admin tenant yang dapat mengimpor pengumuman.');
  }
  if (preview.issues.length) {
    throw new CommunicationStoreError(409, 'Preview memiliki record yang perlu direkonsiliasi sebelum impor.');
  }
  const client = getServiceClient();
  const { data, error } = await client.rpc('import_communication_announcements', {
    p_tenant_id: preview.tenantUuid,
    p_actor_user_id: actor.uid,
    p_rows: preview.rows,
    p_source_fingerprint: preview.fingerprint,
  });
  if (error) {
    const status = error.code === '42501' ? 403 : error.code === '22023' ? 400 : error.code === '23514' ? 409 : 503;
    throw new CommunicationStoreError(status, status >= 500 ? 'Impor pengumuman belum dapat diselesaikan.' : error.message);
  }
  return data as { imported: number; alreadyImported: number; rowsScanned: number };
}

