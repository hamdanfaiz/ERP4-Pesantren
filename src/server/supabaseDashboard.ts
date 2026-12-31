import { normalizeTenantTimeZone, tenantDate, tenantLocalDateTimeToIso } from "../lib/tenantTimeZone";
import { isDashboardLayout, normalizeDashboardLayout, type DashboardLayoutItem } from "../lib/dashboardLayout";

type Row = Record<string, any>;
type DashboardPeriod = "today" | "week" | "month" | "year";
type DashboardPermissions = { ppdb: boolean; "master-data": boolean; finance: boolean };

export class SupabaseDashboardError extends Error {
  status: number;
  code?: string;
  constructor(status: number, message: string, code?: string) {
    super(message);
    this.name = "SupabaseDashboardError";
    this.status = status;
    this.code = code;
  }
}

function config() {
  const baseUrl = String(process.env.SUPABASE_URL || "").trim().replace(/\/+$/, "");
  const key = String(process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (!baseUrl || !key) throw new SupabaseDashboardError(503, "Layanan ini belum tersedia saat ini. Silakan hubungi administrator pesantren.", "DASHBOARD_CONFIG_MISSING");
  return { baseUrl, key };
}

async function request(path: string, init: RequestInit = {}) {
  const { baseUrl, key } = config();
  const headers = new Headers(init.headers || {});
  headers.set("apikey", key);
  if (key.startsWith("sb_secret_")) headers.delete("Authorization");
  else headers.set("Authorization", "Bearer " + key);
  headers.set("Accept", "application/json");
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  const response = await fetch(baseUrl + path, { ...init, headers, cache: "no-store" });
  const raw = await response.text();
  let payload: any = null;
  if (raw) { try { payload = JSON.parse(raw); } catch { payload = null; } }
  if (!response.ok) {
    const code = String(payload?.code || `HTTP_${response.status}`);
    if (response.status >= 500) {
      const resource = path.split("?", 1)[0].replace(/[^A-Za-z0-9_./-]/g, "").slice(0, 96);
      const safeCode = /^[A-Za-z0-9_.-]{1,32}$/.test(code) ? code : "unknown";
      console.error("ERP4 dashboard upstream unavailable", JSON.stringify({ resource, status: response.status, code: safeCode }));
    }
    if (code === "22023") throw new SupabaseDashboardError(400, payload?.message || "Periode dashboard tidak valid.", code);
    if (code === "42501" || response.status === 403) throw new SupabaseDashboardError(403, "Akses dashboard ditolak oleh kebijakan tenant.", code);
    throw new SupabaseDashboardError(503, "Ringkasan Supabase belum dapat dimuat.", code);
  }
  return payload;
}

function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

export async function getDashboardLayout(tenantIdentifier: string, actorUserId: string) {
  if (!isUuid(actorUserId)) throw new SupabaseDashboardError(403, "Akun dashboard tidak valid.");
  let tenant: { id: string; timeZone: string };
  try {
    tenant = await resolveTenantId(tenantIdentifier);
  } catch (error) {
    if (error instanceof SupabaseDashboardError && error.status >= 500) {
      const code = typeof error.code === "string" && /^[A-Za-z0-9_.-]{1,32}$/.test(error.code) ? error.code : undefined;
      console.error("ERP4 dashboard tenant resolution unavailable", JSON.stringify({ status: error.status, ...(code ? { code } : {}) }));
    }
    throw error;
  }
  const query = new URLSearchParams({ select: "dashboard_layout", tenant_id: `eq.${tenant.id}`,
    user_id: `eq.${actorUserId}`, status: "eq.active", limit: "2" });
  try {
    const rows = await request("/rest/v1/profiles?" + query.toString());
    if (!Array.isArray(rows) || rows.length !== 1) throw new SupabaseDashboardError(403, "Profil dashboard tidak ditemukan.");
    return { layout: rows[0].dashboard_layout == null ? null : normalizeDashboardLayout(rows[0].dashboard_layout), customizable: true };
  } catch (error) {
    // A pending optional preference migration must not prevent the default dashboard from rendering.
    // Keep all other database, permission, profile, and network failures visible to the caller.
    const errorCode = error && typeof error === "object" && "code" in error
      ? String((error as { code?: unknown }).code || "")
      : "";
    if (["42703", "PGRST204"].includes(errorCode)) {
      if (process.env.ERP4_DASHBOARD_UAT_DIAGNOSTICS === "true") {
        console.error("ERP4 dashboard layout optional-column fallback", errorCode);
      }
      return { layout: null, customizable: false };
    }
    throw error;
  }
}

export async function saveDashboardLayout(tenantIdentifier: string, actorUserId: string, layout: unknown): Promise<DashboardLayoutItem[]> {
  if (!isUuid(actorUserId)) throw new SupabaseDashboardError(403, "Akun dashboard tidak valid.");
  if (!isDashboardLayout(layout)) throw new SupabaseDashboardError(400, "Pengaturan widget tidak valid.");
  const tenant = await resolveTenantId(tenantIdentifier);
  const query = new URLSearchParams({ select: "dashboard_layout", tenant_id: `eq.${tenant.id}`,
    user_id: `eq.${actorUserId}`, status: "eq.active" });
  const rows = await request("/rest/v1/profiles?" + query.toString(), { method: "PATCH", headers: { Prefer: "return=representation" },
    body: JSON.stringify({ dashboard_layout: layout }) });
  if (!Array.isArray(rows) || rows.length !== 1) throw new SupabaseDashboardError(403, "Profil dashboard tidak ditemukan.");
  return normalizeDashboardLayout(rows[0].dashboard_layout);
}

async function resolveTenantId(identifier: string) {
  const value = String(identifier || "").trim();
  if (!value) throw new SupabaseDashboardError(403, "Tenant aktif tidak ditemukan.");
  const find = async (column: "id" | "slug" | "legacy_tenant_key", key: string) => {
    const params = new URLSearchParams({ select: "id,status,time_zone", [column]: "eq." + key, limit: "2" });
    return request("/rest/v1/tenants?" + params.toString());
  };
  let rows: Row[] = [];
  if (isUuid(value)) {
    const result = await find("id", value);
    if (Array.isArray(result)) rows = result;
  } else {
    const legacy = await find("legacy_tenant_key", value);
    if (Array.isArray(legacy)) rows = legacy;
    if (!rows.length) {
      const bySlug = await find("slug", value.toLowerCase());
      if (Array.isArray(bySlug)) rows = bySlug;
    }
  }
  if (rows.length !== 1 || String(rows[0]?.status || "").toLowerCase() !== "active") {
    throw new SupabaseDashboardError(403, "Tenant aktif tidak ditemukan di Supabase.");
  }
  return { id: String(rows[0].id), timeZone: normalizeTenantTimeZone(rows[0].time_zone) };
}

export function dashboardPeriodStart(period: DashboardPeriod, now: Date, timeZone: string) {
  if (period === "today") return new Date(tenantLocalDateTimeToIso(tenantDate(now, timeZone) + "T00:00", timeZone));
  const days = period === "week" ? 7 : period === "month" ? 30 : 365;
  return new Date(now.getTime() - days * 86400000);
}

export async function getSupabaseDashboardSnapshot(
  tenantIdentifier: string,
  actorUserId: string,
  permissions: DashboardPermissions,
  periodValue: unknown,
) {
  if (!isUuid(actorUserId)) throw new SupabaseDashboardError(403, "Akun dashboard tidak valid.");
  const period = ["today", "week", "month", "year"].includes(String(periodValue))
    ? String(periodValue) as DashboardPeriod
    : "year";
  const tenant = await resolveTenantId(tenantIdentifier);
  const end = new Date();
  const start = dashboardPeriodStart(period, end, tenant.timeZone);
  const result = await request("/rest/v1/rpc/get_tenant_dashboard_snapshot", {
    method: "POST",
    body: JSON.stringify({
      p_tenant_id: tenant.id,
      p_actor_user_id: actorUserId,
      p_allow_ppdb: permissions.ppdb === true,
      p_allow_master_data: permissions["master-data"] === true,
      p_allow_finance: permissions.finance === true,
      p_period_start: start.toISOString(),
      p_period_end: end.toISOString(),
    }),
  });
  if (!result || typeof result !== "object" || Array.isArray(result)) {
    throw new SupabaseDashboardError(503, "Format ringkasan Supabase tidak valid.");
  }
  return result as Row;
}
