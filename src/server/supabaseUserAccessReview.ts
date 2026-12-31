import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export class UserAccessReviewError extends Error {
  constructor(message: string, readonly statusCode: number) {
    super(message);
    this.name = "UserAccessReviewError";
  }
}

export type UserAccessReviewActor = {
  uid: string;
  tenantId: string;
  role: string;
};

export type UserAccessReviewEntry = {
  id: string;
  reviewMonth: string;
  reviewerRole: "admin" | "super_admin";
  profileCount: number;
  activeProfileCount: number;
  inactiveProfileCount: number;
  snapshotSha256: string;
  reviewedAt: string;
};

export type UserAccessMonthlyReviewState = {
  reviewMonth: string;
  profileCount: number;
  activeProfileCount: number;
  inactiveProfileCount: number;
  snapshotSha256: string;
  history: UserAccessReviewEntry[];
};

let adminClient: SupabaseClient | null = null;

function getAdminClient(): SupabaseClient {
  const url = process.env.SUPABASE_URL?.trim();
  const key = (process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (!url || !key) {
    throw new UserAccessReviewError("Layanan tinjauan akses belum tersedia.", 503);
  }
  if (!adminClient) {
    adminClient = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
  }
  return adminClient;
}

function actorArguments(actor: UserAccessReviewActor) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(actor.uid)
    || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(actor.tenantId)) {
    throw new UserAccessReviewError("Akun atau tenant tinjauan akses tidak valid.", 400);
  }
  const role = actor.role === "Admin" ? "admin" : actor.role === "SuperAdmin" ? "super_admin" : "";
  if (!role) throw new UserAccessReviewError("Hanya Admin atau SuperAdmin yang dapat meninjau akses akun.", 403);
  return { p_tenant_id: actor.tenantId, p_actor_user_id: actor.uid, p_expected_role: role };
}

function rpcError(error: { code?: string; message?: string } | null): never {
  if (error?.code === "42501") throw new UserAccessReviewError("Izin tinjauan akses tidak diberikan untuk akun ini.", 403);
  if (error?.code === "40001") throw new UserAccessReviewError("Daftar akun berubah saat ditinjau. Muat ulang lalu periksa kembali.", 409);
  if (error?.code === "22023") throw new UserAccessReviewError("Snapshot tinjauan akses tidak valid.", 400);
  throw new UserAccessReviewError("Tinjauan akses akun belum dapat diproses. Coba lagi nanti.", 503);
}

function readCount(value: unknown): number {
  const count = Number(value);
  if (!Number.isSafeInteger(count) || count < 0) throw new UserAccessReviewError("Ringkasan tinjauan akses tidak valid.", 503);
  return count;
}

function mapReview(value: unknown): UserAccessReviewEntry {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new UserAccessReviewError("Riwayat tinjauan akses tidak valid.", 503);
  }
  const row = value as Record<string, unknown>;
  const reviewerRole = row.reviewerRole === "super_admin" ? "super_admin" : row.reviewerRole === "admin" ? "admin" : null;
  const snapshotSha256 = String(row.snapshotSha256 || "");
  if (!reviewerRole || !/^[0-9a-f]{64}$/.test(snapshotSha256)
    || typeof row.id !== "string" || typeof row.reviewMonth !== "string" || typeof row.reviewedAt !== "string") {
    throw new UserAccessReviewError("Riwayat tinjauan akses tidak valid.", 503);
  }
  const profileCount = readCount(row.profileCount);
  const activeProfileCount = readCount(row.activeProfileCount);
  const inactiveProfileCount = readCount(row.inactiveProfileCount);
  if (activeProfileCount + inactiveProfileCount !== profileCount) {
    throw new UserAccessReviewError("Jumlah akun dalam riwayat tinjauan tidak konsisten.", 503);
  }
  return { id: row.id, reviewMonth: row.reviewMonth, reviewerRole, profileCount, activeProfileCount, inactiveProfileCount, snapshotSha256, reviewedAt: row.reviewedAt };
}

export async function getUserAccessMonthlyReviewState(actor: UserAccessReviewActor): Promise<UserAccessMonthlyReviewState> {
  const args = actorArguments(actor);
  const { data, error } = await getAdminClient().rpc("get_user_access_monthly_review_state", args);
  if (error) return rpcError(error);
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new UserAccessReviewError("Ringkasan tinjauan akses tidak valid.", 503);
  }
  const row = data as Record<string, unknown>;
  const snapshotSha256 = String(row.snapshotSha256 || "");
  if (!/^[0-9a-f]{64}$/.test(snapshotSha256) || typeof row.reviewMonth !== "string" || !Array.isArray(row.history)) {
    throw new UserAccessReviewError("Ringkasan tinjauan akses tidak valid.", 503);
  }
  const profileCount = readCount(row.profileCount);
  const activeProfileCount = readCount(row.activeProfileCount);
  const inactiveProfileCount = readCount(row.inactiveProfileCount);
  if (activeProfileCount + inactiveProfileCount !== profileCount || row.history.length > 12) {
    throw new UserAccessReviewError("Jumlah akun atau riwayat tinjauan tidak konsisten.", 503);
  }
  return {
    reviewMonth: row.reviewMonth,
    profileCount,
    activeProfileCount,
    inactiveProfileCount,
    snapshotSha256,
    history: row.history.map(mapReview),
  };
}

export async function recordUserAccessMonthlyReview(actor: UserAccessReviewActor, snapshotSha256: unknown) {
  if (typeof snapshotSha256 !== "string" || !/^[0-9a-f]{64}$/.test(snapshotSha256)) {
    throw new UserAccessReviewError("Muat ulang ringkasan sebelum mencatat tinjauan.", 400);
  }
  const args = actorArguments(actor);
  const { data, error } = await getAdminClient().rpc("record_user_access_monthly_review", {
    ...args,
    p_expected_snapshot_sha256: snapshotSha256,
  });
  if (error) return rpcError(error);
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new UserAccessReviewError("Hasil tinjauan akses tidak valid.", 503);
  }
  const row = data as Record<string, unknown>;
  if (row.success !== true) throw new UserAccessReviewError("Tinjauan akses belum tercatat.", 503);
  return { success: true as const, alreadyApplied: Boolean(row.alreadyApplied), review: mapReview(row.review) };
}

