import { getAccessToken } from "../authSession";
import { parsePublicPortal, type PublicPortalContent } from "../lib/publicPortalContent";
import { publicRuntimeConfigValue } from "../runtimeConfig";
import { ModuleId } from "../types";
import { UserRole, ROLE_MODULES, isModuleAccessible, getAllowedModulesForUser } from "../rbac";

export const SYSTEM_SETTINGS_RUNTIME_ENABLED =
  publicRuntimeConfigValue("VITE_SUPABASE_SYSTEM_SETTINGS") === "true";

export interface GeneralSettings {
  academicYear: string;
  semester: "Ganjil" | "Genap";
  language: "id" | "en" | "ar";
  timezone: "Asia/Jakarta" | "Asia/Makassar" | "Asia/Jayapura";
  theme: "dark" | "light" | "system";
  isReportCardLocked?: boolean;
}

export interface OrgInfo {
  schoolName: string;
  address: string;
  phone: string;
  email: string;
  principalName: string;
  website: string;
  logoUrl: string;
  faviconUrl: string;
  pageTitleFormat: string;
}

export interface IntegrationsConfig {
  waGatewayEndpoint?: string;
  smtpHost: string;
  smtpPort: string;
  smtpUser?: string;
}

export interface MobileConfig {
  showDetailedGrades: boolean;
  allowLeaveRequests: boolean;
  pushNotifications: boolean;
  supportWhatsapp: string;
}

export interface SystemSettings {
  tenantId?: string;
  generalSettings: GeneralSettings;
  orgInfo: OrgInfo;
  integrations: IntegrationsConfig;
  mobileConfig: MobileConfig;
  publicPortal?: PublicPortalContent;
  permissions: Record<string, Record<string, boolean>>;
  updatedAt?: string;
}

export const DEFAULT_GENERAL_SETTINGS: GeneralSettings = {
  academicYear: "2026/2027",
  semester: "Ganjil",
  language: "id",
  timezone: "Asia/Jakarta",
  theme: "dark",
  isReportCardLocked: false,
};

export const DEFAULT_ORG_INFO: OrgInfo = {
  schoolName: "Pesantren",
  address: "",
  phone: "",
  email: "",
  principalName: "",
  website: "",
  logoUrl: "",
  faviconUrl: "",
  pageTitleFormat: "ERP4 Pesantren | {schoolName}",
};

export const DEFAULT_INTEGRATIONS: IntegrationsConfig = {
  waGatewayEndpoint: "",
  smtpHost: "",
  smtpPort: "",
  smtpUser: "",
};

export const DEFAULT_MOBILE_CONFIG: MobileConfig = {
  showDetailedGrades: true,
  allowLeaveRequests: true,
  pushNotifications: true,
  supportWhatsapp: "",
};

export const SYSTEM_ROLES: UserRole[] = ["SuperAdmin", "Admin", "Ustadz", "Pegawai", "Santri", "Walisantri"];

export const ALL_MODULE_LIST: { id: ModuleId; name: string; category: string }[] = [
  { id: "dashboard", name: "Ringkasan", category: "Inti" },
  { id: "master-data", name: "Data Induk", category: "Inti" },
  { id: "users", name: "Manajemen Pengguna (RBAC)", category: "Inti" },
  { id: "settings", name: "Pengaturan Sistem", category: "Inti" },
  { id: "ppdb", name: "Penerimaan Santri Baru (PPDB)", category: "Akademik" },
  { id: "cbt", name: "Ujian Berbasis Komputer (CBT)", category: "Akademik" },
  { id: "tahfidz", name: "Tahfidz dan Al-Qur'an", category: "Akademik" },
  { id: "boarding", name: "Asrama", category: "Akademik" },
  { id: "counseling", name: "Pendampingan dan Konseling", category: "Akademik" },
  { id: "academic", name: "Pendidikan Formal", category: "Akademik" },
  { id: "lms", name: "Pembelajaran Digital (LMS)", category: "Akademik" },
  { id: "library", name: "Perpustakaan Digital", category: "Akademik" },
  { id: "finance", name: "Keuangan dan Tagihan SPP", category: "Keuangan" },
  { id: "communication", name: "Komunikasi dan Perizinan", category: "Operasional" },
  { id: "healthcare", name: "Kesehatan dan UKS", category: "Operasional" },
  { id: "cooperative", name: "Koperasi dan Kantin", category: "Operasional" },
  { id: "laundry", name: "Laundry Santri", category: "Operasional" },
  { id: "enterprise", name: "Manajemen Unit Usaha", category: "Kelembagaan" },
  { id: "erp", name: "Keuangan dan Anggaran", category: "Kelembagaan" },
  { id: "hris", name: "Kepegawaian (HRIS)", category: "Kelembagaan" },
  { id: "ga", name: "Sarana dan Prasarana", category: "Kelembagaan" },
  { id: "document", name: "Dokumen dan Arsip", category: "Kelembagaan" },
  { id: "alumni", name: "Alumni", category: "Ekosistem" },
  { id: "crm", name: "Wali Santri dan Donatur (CRM)", category: "Ekosistem" },
  { id: "donation", name: "Wakaf dan Infak", category: "Ekosistem" },
  { id: "marketplace", name: "Pasar Santri", category: "Ekosistem" },
  { id: "intelligence", name: "Analisis Operasional", category: "Inti" },
];

class SettingsRequestError extends Error {
  constructor(public status: number, message: string) {
    super(message);
    this.name = "SettingsRequestError";
  }
}

async function requestSupabaseSettingsApi(path: string, init: RequestInit = {}) {
  const token = await getAccessToken();
  const headers = new Headers(init.headers || {});
  headers.set("Authorization", "Bearer " + token);
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  const response = await fetch(path, { ...init, headers, cache: "no-store" });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new SettingsRequestError(response.status, payload.error || "Pengaturan pesantren belum dapat diproses.");
  return payload;
}

function sanitizeIntegrations(value: unknown): IntegrationsConfig {
  const safe = value && typeof value === "object" ? { ...(value as Record<string, any>) } : {};
  delete safe.waGatewayKey;
  delete safe.paymentGatewayKey;
  delete safe.smtpPassword;
  delete safe.smtpPass;
  return { ...DEFAULT_INTEGRATIONS, ...safe };
}

function clearLegacySettingsCache(): void {
  try {
    for (let index = localStorage.length - 1; index >= 0; index -= 1) {
      const key = localStorage.key(index);
      if (key?.startsWith("pesantren_system_settings_cache")) localStorage.removeItem(key);
    }
  } catch { /* Browser storage is optional. */ }
}

class SystemSettingsService {
  private listeners: Set<(settings: SystemSettings) => void> = new Set();
  private settings: SystemSettings;
  private unsubscribeSnapshot: (() => void) | null = null;
  private activeTenantId: string | null = null;
  private settingsReady = false;
  private settingsLoadError: string | null = null;
  private retrySupabaseRefresh: (() => void) | null = null;

  constructor() {
    this.settings = this.defaultSettings();
    clearLegacySettingsCache();
  }

  private defaultSettings(): SystemSettings {
    return {
      generalSettings: { ...DEFAULT_GENERAL_SETTINGS },
      orgInfo: { ...DEFAULT_ORG_INFO },
      integrations: { ...DEFAULT_INTEGRATIONS },
      mobileConfig: { ...DEFAULT_MOBILE_CONFIG },
      publicPortal: parsePublicPortal(null),
      permissions: this.getDefaultPermissions(),
    };
  }

  private getDefaultPermissions(): Record<string, Record<string, boolean>> {
    const perm: Record<string, Record<string, boolean>> = {};
    SYSTEM_ROLES.forEach((role) => {
      perm[role] = {};
      const allowed = ROLE_MODULES[role] || [];
      ALL_MODULE_LIST.forEach((mod) => {
        perm[role][mod.id] = allowed.includes(mod.id);
      });
    });
    return perm;
  }

  public setTenantId(tenantId: string | null | undefined): void {
    const normalizedTenantId = typeof tenantId === "string" ? tenantId.trim() : "";
    const nextTenantId = normalizedTenantId || null;
    if (nextTenantId === this.activeTenantId) return;

    this.unsubscribeSnapshot?.();
    this.unsubscribeSnapshot = null;
    this.retrySupabaseRefresh = null;
    this.activeTenantId = nextTenantId;
    this.settingsReady = false;
    this.settingsLoadError = null;
    this.settings = nextTenantId
      ? { ...this.defaultSettings(), tenantId: nextTenantId }
      : this.defaultSettings();
    this.notify();
    if (nextTenantId && SYSTEM_SETTINGS_RUNTIME_ENABLED) this.initRealtimeSync(nextTenantId);
  }

  private initRealtimeSync(tenantId: string) {
    this.initSupabaseSync(tenantId);
  }

  private initSupabaseSync(tenantId: string) {
    let active = true;
    let loading = false;
    const refresh = async () => {
      if (!active || loading || this.activeTenantId !== tenantId) return;
      loading = true;
      try {
        const payload = await requestSupabaseSettingsApi("/api/system/settings");
        if (!active || this.activeTenantId !== tenantId) return;
        const remoteVersion = payload?.updatedAt || null;
        if (this.settingsReady && (this.settings.updatedAt || null) === remoteVersion) return;
        const data = payload?.settings && typeof payload.settings === "object" ? payload.settings : {};
        this.settings = {
          tenantId,
          generalSettings: { ...DEFAULT_GENERAL_SETTINGS, ...(data.generalSettings || {}) },
          orgInfo: { ...DEFAULT_ORG_INFO, ...(data.orgInfo || {}) },
          integrations: sanitizeIntegrations(data.integrations),
          mobileConfig: { ...DEFAULT_MOBILE_CONFIG, ...(data.mobileConfig || {}) },
          publicPortal: parsePublicPortal(data.publicPortal),
          permissions: data.permissions || this.getDefaultPermissions(),
          updatedAt: payload.updatedAt || undefined,
        };
        this.settings.permissions["SuperAdmin"] = ALL_MODULE_LIST.reduce(
          (acc, module) => ({ ...acc, [module.id]: true }), {}
        );
        this.settingsReady = true;
        this.settingsLoadError = null;
        this.notify();
      } catch (error) {
        if (active && this.activeTenantId === tenantId && !this.settingsReady) {
          this.settingsLoadError = "Pengaturan belum dapat dimuat. Periksa koneksi lalu coba lagi.";
          this.notify();
        }
        console.warn("Supabase settings sync failed:", error instanceof Error ? error.message : "unknown error");
      } finally {
        loading = false;
      }
    };
    this.retrySupabaseRefresh = () => { void refresh(); };
    void refresh();
    const interval = window.setInterval(() => { void refresh(); }, 60000);
    const onVisibility = () => { if (document.visibilityState === "visible") void refresh(); };
    document.addEventListener("visibilitychange", onVisibility);
    this.unsubscribeSnapshot = () => {
      active = false;
      if (this.activeTenantId === tenantId) this.retrySupabaseRefresh = null;
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }

  public subscribe(listener: (settings: SystemSettings) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify() {
    this.listeners.forEach((l) => l(this.settings));
  }

  public getSettings(): SystemSettings {
    return this.settings;
  }

  public isSettingsReady(): boolean {
    return Boolean(this.activeTenantId) && this.settingsReady;
  }

  public getSettingsLoadError(): string | null {
    return this.settingsLoadError;
  }

  public retrySettingsLoad(): void {
    this.retrySupabaseRefresh?.();
  }

  public getGeneral(): GeneralSettings {
    return this.settings.generalSettings;
  }

  public getOrgInfo(): OrgInfo {
    return this.settings.orgInfo;
  }

  public getIntegrations(): IntegrationsConfig {
    return this.settings.integrations;
  }

  public getMobileConfig(): MobileConfig {
    return this.settings.mobileConfig;
  }

  public getPermissions(): Record<string, Record<string, boolean>> {
    return this.settings.permissions;
  }

  public getAllowedModules(role: UserRole): ModuleId[] {
    return getAllowedModulesForUser(role, null);
  }

  public hasAccess(role: UserRole, moduleId: ModuleId): boolean {
    return isModuleAccessible(role, moduleId, null);
  }

  public async saveSettings(partial: Partial<SystemSettings>): Promise<void> {
    if (!SYSTEM_SETTINGS_RUNTIME_ENABLED) {
      throw new Error("Pengaturan pesantren belum tersedia saat ini.");
    }
    const tenantId = this.activeTenantId;
    if (!tenantId) throw new Error("Pesantren aktif belum tersedia. Pengaturan tidak dapat disimpan.");
    if (!this.settingsReady) {
      throw new Error("Pengaturan belum selesai dimuat. Muat ulang sebelum menyimpan agar data tidak tertimpa.");
    }
    const permissionSource = partial.permissions ?? this.settings.permissions;
    const permissions = Object.fromEntries(
      Object.entries(permissionSource).map(([role, modules]) => [role, { ...modules }])
    );
    const updated: SystemSettings = {
      ...this.settings,
      ...partial,
      permissions,
      integrations: sanitizeIntegrations(partial.integrations ?? this.settings.integrations),
      tenantId,
      updatedAt: new Date().toISOString(),
    };

    // Ensure SuperAdmin is never locked out and platform-only settings remain SuperAdmin-only
    if (updated.permissions) {
      updated.permissions["SuperAdmin"] = ALL_MODULE_LIST.reduce(
        (acc, m) => ({ ...acc, [m.id]: true }),
        {}
      );
      SYSTEM_ROLES.forEach((r) => {
        if (r !== "SuperAdmin" && updated.permissions?.[r]) {
          updated.permissions[r]["settings"] = false;
        }
      });
    }

    const payload = await requestSupabaseSettingsApi("/api/system/settings", {
      method: "PUT",
      body: JSON.stringify({
        settings: updated,
        expectedUpdatedAt: this.settings.updatedAt || null,
      }),
    });
    const saved = payload?.settings && typeof payload.settings === "object" ? payload.settings : updated;
    this.settings = {
      ...updated,
      ...saved,
      tenantId,
      generalSettings: { ...DEFAULT_GENERAL_SETTINGS, ...(saved.generalSettings || {}) },
      orgInfo: { ...DEFAULT_ORG_INFO, ...(saved.orgInfo || {}) },
      integrations: sanitizeIntegrations(saved.integrations),
      mobileConfig: { ...DEFAULT_MOBILE_CONFIG, ...(saved.mobileConfig || {}) },
      publicPortal: parsePublicPortal(saved.publicPortal),
      permissions: saved.permissions || this.getDefaultPermissions(),
      updatedAt: payload.updatedAt || updated.updatedAt,
    };
    this.settingsReady = true;
    this.settingsLoadError = null;
    this.notify();
  }

  public exportSystemBackup() {
    return {
      exportDate: new Date().toISOString(),
      app: "ERP4 Pesantren",
      version: "2.5.0",
      settings: this.settings,
    };
  }
}

export const systemSettingsService = new SystemSettingsService();
