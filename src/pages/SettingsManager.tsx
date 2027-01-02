import { toERPUserMessage } from "../utils/userMessages";
import { publicRuntimeConfigValue } from "../runtimeConfig";
import React, { useState, useEffect } from 'react';
import { 
  Settings, 
  Shield, 
  Globe, 
  Database, 
  Building, 
  Smartphone, 
  Save, 
  XCircle, 
  Image as ImageIcon, 
  Upload, 
  Download, 
  Lock, 
  Unlock, 
  Check, 
  RefreshCw,
  Send,
  Layers,
  Sparkles
} from 'lucide-react';
import { cn } from '../lib/utils';
import { 
  useSystemSettings 
} from '../hooks/useSystemSettings';
import { 
  GeneralSettings, 
  OrgInfo, 
  IntegrationsConfig, 
  MobileConfig,
  SYSTEM_ROLES,
  ALL_MODULE_LIST,
  SYSTEM_SETTINGS_RUNTIME_ENABLED,
} from '../services/systemSettingsService';
import { ROLE_MODULES } from '../rbac';
import { useAuth } from '../contexts/AuthContext';
import { getAccessToken } from '../authSession';
import { legacyArchiveImportEnabled } from '../runtimeBackend';
import { ERPFeatureStatus, ERPNotice } from '../components/ERPDesignSystem';
import { ERPSectionNavigation } from '../components/ERPSectionNavigation';
import { PublicPortalEditor } from '../components/PublicPortalEditor';
import { parsePublicPortal } from '../lib/publicPortalContent';

const SUPABASE_SYSTEM_SETTINGS = SYSTEM_SETTINGS_RUNTIME_ENABLED;
const SUPABASE_SYSTEM_SETTINGS_IMPORT = legacyArchiveImportEnabled;

const SETTINGS_SECTIONS = [
  { id: 'general', label: 'Umum & Kalender', icon: <Globe className="w-4 h-4" /> },
  { id: 'organization', label: 'Profil Institusi', icon: <Building className="w-4 h-4" /> },
  { id: 'security', label: 'Peran & Matriks RBAC', icon: <Shield className="w-4 h-4" /> },
  { id: 'integrations', label: 'Integrasi Layanan', icon: <Database className="w-4 h-4" /> },
  { id: 'mobile', label: 'Portal Wali & Santri', icon: <Smartphone className="w-4 h-4" /> },
  { id: 'backup', label: 'Cadangan & Utilitas', icon: <Download className="w-4 h-4" /> },
] as const;

export function SettingsManager() {
  const { role, user, refreshProfile } = useAuth();
  const { 
    settings, 
    general, 
    orgInfo: currentOrgInfo, 
    integrations: currentIntegrations, 
    mobileConfig: currentMobileConfig,
    updateSettings,
    settingsReady,
    settingsLoadError,
    retrySettingsLoad,
    exportBackup
  } = useSystemSettings();

  const [activeTab, setActiveTab] = useState<'general' | 'organization' | 'security' | 'integrations' | 'mobile' | 'backup'>('general');
  const [isSaving, setIsSaving] = useState(false);
  const [settingsConflict, setSettingsConflict] = useState(false);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' | 'info' } | null>(null);
  const [settingsMigrationBusy, setSettingsMigrationBusy] = useState(false);
  const [settingsMigrationReport, setSettingsMigrationReport] = useState<any>(null);
  const [settingsMigrationError, setSettingsMigrationError] = useState<string | null>(null);
  const [integrationStatus, setIntegrationStatus] = useState<any>(null);
  const [integrationStatusError, setIntegrationStatusError] = useState("");
  const [integrationStatusLoading, setIntegrationStatusLoading] = useState(false);
  const runSettingsMigration = async (apply: boolean) => {
    if (!SUPABASE_SYSTEM_SETTINGS || !SUPABASE_SYSTEM_SETTINGS_IMPORT) return;
    setSettingsMigrationBusy(true);
    setSettingsMigrationError(null);
    try {
      const token = await getAccessToken();
      const response = await fetch('/api/system/settings/migrate', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({
          apply,
          ...(apply ? {
            confirmation: 'IMPORT_TENANT_SYSTEM_SETTINGS',
            previewFingerprint: settingsMigrationReport?.previewFingerprint,
          } : {}),
        }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error('Data pengaturan sebelumnya belum dapat diproses.');
      setSettingsMigrationReport(payload);
    } catch (error: any) {
      setSettingsMigrationError(toERPUserMessage(error, 'Data pengaturan sebelumnya belum dapat diproses.'));
    } finally {
      setSettingsMigrationBusy(false);
    }
  };

  // Local form states initialized from store
  const [generalSettings, setGeneralSettings] = useState<GeneralSettings>(general);
  const [orgInfo, setOrgInfo] = useState<OrgInfo>(currentOrgInfo);
  const [publicPortal, setPublicPortal] = useState(() => parsePublicPortal(settings.publicPortal));
  const [integrations, setIntegrations] = useState<IntegrationsConfig>(currentIntegrations);
  const [mobileConfig, setMobileConfig] = useState<MobileConfig>(currentMobileConfig);

  useEffect(() => {
    if (activeTab !== 'integrations' || role !== 'SuperAdmin' || !SUPABASE_SYSTEM_SETTINGS) return;
    let cancelled = false;
    setIntegrationStatusLoading(true);
    setIntegrationStatusError("");
    void getAccessToken().then(async (token) => {
      if (!token) throw new Error("Sesi Anda berakhir. Silakan masuk kembali.");
      const response = await fetch('/api/system/integration-status', { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' }, cache: 'no-store' });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || "Status integrasi belum dapat dimuat.");
      if (!cancelled) setIntegrationStatus(payload);
    }).catch((error: unknown) => {
      if (!cancelled) setIntegrationStatusError(toERPUserMessage(error, "Status integrasi belum dapat dimuat."));
    }).finally(() => { if (!cancelled) setIntegrationStatusLoading(false); });
    return () => { cancelled = true; };
  }, [activeTab, role]);

  // Sync local state when store updates
  useEffect(() => {
    setGeneralSettings(general);
    setOrgInfo(currentOrgInfo);
    setPublicPortal(parsePublicPortal(settings.publicPortal));
    setIntegrations(currentIntegrations);
    setMobileConfig(currentMobileConfig);
    setSettingsConflict(false);
  }, [settings]);

  const showToast = (message: string, type: 'success' | 'error' | 'info' = 'success') => {
    setToast({ message, type });
    setTimeout(() => {
      setToast(null);
    }, 4000);
  };

  const handleSaveAll = async () => {
    setIsSaving(true);
    try {
      await updateSettings({
        generalSettings,
        orgInfo,
        publicPortal,
        integrations,
        mobileConfig,
      });
      if (SUPABASE_SYSTEM_SETTINGS && generalSettings.timezone !== user?.tenantTimeZone) {
        try {
          await refreshProfile();
        } catch {
          showToast('Pengaturan tersimpan. Muat ulang halaman agar perubahan diterapkan.', 'info');
          return;
        }
      }
      showToast('Pengaturan berhasil disimpan.', 'success');
    } catch (err: any) {
      console.error(err);
      if (err?.status === 409) setSettingsConflict(true);
      showToast('Pengaturan belum dapat disimpan. Silakan coba lagi.', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  // Safe image compressor without window.alert
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>, field: 'logoUrl' | 'faviconUrl') => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 2 * 1024 * 1024) {
      showToast("Ukuran file maksimal 2MB. Gambar akan otomatis dioptimasi.", "info");
    }

    try {
      const compressedDataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = (event) => {
          const img = new Image();
          img.onload = () => {
            const canvas = document.createElement('canvas');
            const maxDim = field === 'faviconUrl' ? 64 : 240;
            let width = img.width;
            let height = img.height;
            if (width > height) {
              if (width > maxDim) {
                height = Math.round((height * maxDim) / width);
                width = maxDim;
              }
            } else {
              if (height > maxDim) {
                width = Math.round((width * maxDim) / height);
                height = maxDim;
              }
            }
            canvas.width = width;
            canvas.height = height;
            const ctx = canvas.getContext('2d');
            if (!ctx) {
              resolve(event.target?.result as string);
              return;
            }
            ctx.drawImage(img, 0, 0, width, height);
            resolve(canvas.toDataURL('image/png', 0.85));
          };
          img.onerror = reject;
          img.src = event.target?.result as string;
        };
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });

      setOrgInfo(prev => ({
        ...prev,
        [field]: compressedDataUrl
      }));
      showToast(`Gambar ${field === 'logoUrl' ? 'Logo' : 'Favicon'} berhasil diproses dan dioptimasi.`, 'success');
    } catch (err) {
      console.error(err);
      showToast('Gagal memproses file gambar. Pastikan format adalah PNG atau JPG.', 'error');
    }
  };

  const handleDownloadBackup = () => {
    try {
      const data = exportBackup();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `pesantren-settings-backup-${new Date().toISOString().split('T')[0]}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToast('Salinan pengaturan berhasil diunduh.', 'success');
    } catch (e: any) {
      showToast('Gagal membuat file cadangan: ' + toERPUserMessage(e, 'File cadangan belum dapat dibuat.'), 'error');
    }
  };

  if (!SUPABASE_SYSTEM_SETTINGS) {
    return (
      <ERPFeatureStatus
        title="Pengaturan pesantren belum tersedia"
        status="Belum tersedia"
        description="Fitur pengaturan ini belum dapat digunakan saat ini."
      />
    );
  }

  return (
    <div className="space-y-6 max-w-6xl w-full mx-auto pb-12 animate-in fade-in slide-in-from-bottom-4">
      {/* Toast Notification */}
      {toast && <ERPNotice
        tone={toast.type === 'info' ? 'info' : toast.type}
        className="fixed right-5 top-5 z-50 max-w-lg shadow-lg animate-in slide-in-from-top-3"
      >{toast.message}</ERPNotice>}

      {SUPABASE_SYSTEM_SETTINGS && !settingsReady && (
        <div className="fixed inset-0 z-[100] grid place-items-center bg-slate-950/65 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-white/10 dark:bg-slate-900">
            <div className="flex items-start gap-3">
              {settingsLoadError ? <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-500" /> : <RefreshCw className="mt-0.5 h-5 w-5 shrink-0 animate-spin text-indigo-500" />}
              <div>
                <h2 className="font-semibold text-slate-900 dark:text-white">{settingsLoadError ? "Pengaturan belum dapat dimuat" : "Memuat pengaturan pesantren"}</h2>
                <p role={settingsLoadError ? "alert" : "status"} className="mt-2 text-sm text-slate-600 dark:text-slate-300">
                  {settingsLoadError || "Pengaturan sedang dimuat. Formulir akan terbuka setelah pengaturan tersimpan berhasil dimuat."}
                </p>
                {settingsLoadError && <button type="button" onClick={retrySettingsLoad} className="mt-4 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500">Coba lagi</button>}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-xl font-medium text-slate-700 dark:text-slate-300 border-b border-indigo-500 pb-1 inline-block">
              Pengaturan & Konfigurasi Pusat
            </h1>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
              Sinkronisasi Langsung Aktif
            </span>
          </div>
          <p className="text-slate-500 text-sm mt-2">
            Kelola identitas pesantren, kalender akademik, peran dan hak akses, integrasi layanan, serta pengaturan portal.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button 
            onClick={handleSaveAll}
            disabled={isSaving || !settingsReady || settingsConflict}
            className="flex items-center gap-2 bg-indigo-600 text-white px-5 py-2.5 rounded-xl font-medium text-sm hover:bg-indigo-500 transition-colors shadow-sm disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            <span>{isSaving ? 'Menyimpan...' : 'Simpan Perubahan'}</span>
          </button>
        </div>
      </div>

      {settingsConflict && (
        <div role="alert" className="flex flex-col gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-amber-950 dark:border-amber-500/30 dark:bg-amber-950/25 dark:text-amber-100 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm">Pengaturan sudah diubah oleh Admin lain. Perubahan Anda belum disimpan; muat ulang data terbaru sebelum mengedit kembali.</p>
          <button type="button" onClick={retrySettingsLoad} className="shrink-0 rounded-lg border border-amber-400/60 px-3 py-2 text-sm font-medium hover:bg-amber-100 dark:hover:bg-amber-900/30">Muat ulang pengaturan</button>
        </div>
      )}

      <ERPSectionNavigation label="Bagian Pengaturan" items={SETTINGS_SECTIONS} value={activeTab} onChange={id => setActiveTab(id as typeof activeTab)}>
        {activeTab === "general" && <div className="rounded-xl border border-slate-200 p-3 text-sm dark:border-slate-700">
          <p className="font-semibold">Periode aktif</p><p>T.A. {generalSettings.academicYear} · {generalSettings.semester}</p>
          <p className="text-xs text-slate-500">Perubahan periode memengaruhi Akademik, Rapor, CBT, dan Keuangan.</p>
        </div>}
          <div className="bg-slate-50 dark:bg-[#0a0a0a] rounded-2xl border border-slate-200 dark:border-white/5 shadow-sm overflow-hidden">

            {/* General Settings */}
            {activeTab === 'general' && (
              <div className="p-6 space-y-6">
                <div>
                  <h2 className="text-lg font-medium text-slate-800 dark:text-slate-200 mb-1 flex items-center gap-2">
                    <Globe className="w-5 h-5 text-indigo-400" /> Pengaturan Umum & Kalender Akademik
                  </h2>
                  <p className="text-xs text-slate-500">
                    Pengaturan umum yang menjadi acuan bagi seluruh modul.
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div>
                    <label className="block text-sm font-medium text-slate-500 dark:text-slate-400 mb-1">
                      Tema Tampilan
                    </label>
                    <select 
                      value={generalSettings.theme || 'dark'}
                      onChange={e => setGeneralSettings({...generalSettings, theme: e.target.value as any})}
                      className="w-full glass-card rounded-lg px-4 py-2.5 text-slate-700 dark:text-slate-300 focus:outline-none focus:border-indigo-500 transition-colors"
                    >
                      <option value="dark">Dark Mode (Default)</option>
                      <option value="light">Light Mode</option>
                      <option value="system">Ikuti Pengaturan Perangkat (Sinkronisasi Otomatis)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-slate-500 dark:text-slate-400 mb-1">
                      Tahun Ajaran Aktif Terpusat
                    </label>
                    <input 
                      type="text" 
                      value={generalSettings.academicYear}
                      onChange={e => setGeneralSettings({...generalSettings, academicYear: e.target.value})}
                      className="w-full glass-card rounded-lg px-4 py-2.5 text-slate-700 dark:text-slate-300 focus:outline-none focus:border-indigo-500 transition-colors"
                      placeholder="Contoh: 2026/2027"
                    />
                    <p className="text-[11px] text-slate-500 mt-1">Acuan tahun ajaran pada leger rapor, CBT, dan tagihan SPP.</p>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-slate-500 dark:text-slate-400 mb-1">
                      Semester Berjalan
                    </label>
                    <select 
                      value={generalSettings.semester}
                      onChange={e => setGeneralSettings({...generalSettings, semester: e.target.value as any})}
                      className="w-full glass-card rounded-lg px-4 py-2.5 text-slate-700 dark:text-slate-300 focus:outline-none focus:border-indigo-500 transition-colors"
                    >
                      <option value="Ganjil">Semester Ganjil (Gasal)</option>
                      <option value="Genap">Semester Genap</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-slate-500 dark:text-slate-400 mb-1">
                      Bahasa Utama Antarmuka
                    </label>
                    <select 
                      value={generalSettings.language}
                      onChange={e => setGeneralSettings({...generalSettings, language: e.target.value as any})}
                      className="w-full glass-card rounded-lg px-4 py-2.5 text-slate-700 dark:text-slate-300 focus:outline-none focus:border-indigo-500 transition-colors"
                    >
                      <option value="id">Bahasa Indonesia (ID)</option>
                      <option value="en">English (US)</option>
                      <option value="ar">العربية (Arabic)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-slate-500 dark:text-slate-400 mb-1">
                      Zona Waktu Pesantren (Tahfidz & Operasional)
                    </label>
                    <select 
                      value={generalSettings.timezone}
                      onChange={e => setGeneralSettings({...generalSettings, timezone: e.target.value as any})}
                      className="w-full glass-card rounded-lg px-4 py-2.5 text-slate-700 dark:text-slate-300 focus:outline-none focus:border-indigo-500 transition-colors"
                    >
                      <option value="Asia/Jakarta">WIB - Asia/Jakarta (UTC+7)</option>
                      <option value="Asia/Makassar">WITA - Asia/Makassar (UTC+8)</option>
                      <option value="Asia/Jayapura">WIT - Asia/Jayapura (UTC+9)</option>
                    </select>
                  </div>

                  {/* Kunci E-Rapor Semester */}
                  <div>
                    <label className="block text-sm font-medium text-slate-500 dark:text-slate-400 mb-1">
                      Status Penguncian Nilai & E-Rapor
                    </label>
                    <button
                      type="button"
                      onClick={() => setGeneralSettings({
                        ...generalSettings,
                        isReportCardLocked: !generalSettings.isReportCardLocked
                      })}
                      className={cn(
                        "w-full flex items-center justify-between px-4 py-2.5 rounded-lg border text-sm font-medium transition-all",
                        generalSettings.isReportCardLocked 
                          ? "bg-rose-500/10 border-rose-500/30 text-rose-300" 
                          : "bg-emerald-500/10 border-emerald-500/30 text-emerald-300"
                      )}
                    >
                      <span className="flex items-center gap-2">
                        {generalSettings.isReportCardLocked ? <Lock className="w-4 h-4 text-rose-400" /> : <Unlock className="w-4 h-4 text-emerald-400" />}
                        {generalSettings.isReportCardLocked ? "Terkunci (Final Semester)" : "Terbuka (Input Nilai Aktif)"}
                      </span>
                      <span className="text-xs opacity-75">Klik untuk {generalSettings.isReportCardLocked ? 'Buka Kunci' : 'Kunci Rapor'}</span>
                    </button>
                    <p className="text-[11px] text-slate-500 mt-1">
                      Bila terkunci, guru dan pengajar di modul Akademik tidak dapat mengubah nilai rapor semester ini.
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* Organization Info */}
            {activeTab === 'organization' && (
              <div className="p-6 space-y-6">
                <div>
                  <h2 className="text-lg font-medium text-slate-800 dark:text-slate-200 mb-1 flex items-center gap-2">
                    <Building className="w-5 h-5 text-indigo-400" /> Profil & Legalitas Institusi
                  </h2>
                  <p className="text-xs text-slate-500">
                    Data resmi pesantren untuk kop dokumen, invoice pembayaran, sertifikat tahfidz, dan laporan.
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="md:col-span-2">
                    <label className="block text-sm font-medium text-slate-500 dark:text-slate-400 mb-1">Nama Resmi Pondok Pesantren / Yayasan</label>
                    <input 
                      type="text" 
                      value={orgInfo.schoolName}
                      onChange={e => setOrgInfo({...orgInfo, schoolName: e.target.value})}
                      className="w-full glass-card rounded-lg px-4 py-2 text-slate-700 dark:text-slate-300 focus:outline-none focus:border-indigo-500 transition-colors"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-slate-500 dark:text-slate-400 mb-1">Nomor Telepon Kantor</label>
                    <input 
                      type="text" 
                      value={orgInfo.phone}
                      onChange={e => setOrgInfo({...orgInfo, phone: e.target.value})}
                      className="w-full glass-card rounded-lg px-4 py-2 text-slate-700 dark:text-slate-300 focus:outline-none focus:border-indigo-500 transition-colors"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-slate-500 dark:text-slate-400 mb-1">Email Resmi Sekretariat</label>
                    <input 
                      type="email" 
                      value={orgInfo.email}
                      onChange={e => setOrgInfo({...orgInfo, email: e.target.value})}
                      className="w-full glass-card rounded-lg px-4 py-2 text-slate-700 dark:text-slate-300 focus:outline-none focus:border-indigo-500 transition-colors"
                    />
                  </div>

                  <div className="md:col-span-2">
                    <label className="block text-sm font-medium text-slate-500 dark:text-slate-400 mb-1">Alamat Lengkap Pesantren</label>
                    <textarea 
                      rows={2}
                      value={orgInfo.address}
                      onChange={e => setOrgInfo({...orgInfo, address: e.target.value})}
                      className="w-full glass-card rounded-lg px-4 py-2 text-slate-700 dark:text-slate-300 focus:outline-none focus:border-indigo-500 transition-colors resize-none"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-slate-500 dark:text-slate-400 mb-1">Nama Pimpinan / Mudir Pesantren</label>
                    <input 
                      type="text" 
                      value={orgInfo.principalName}
                      onChange={e => setOrgInfo({...orgInfo, principalName: e.target.value})}
                      className="w-full glass-card rounded-lg px-4 py-2 text-slate-700 dark:text-slate-300 focus:outline-none focus:border-indigo-500 transition-colors"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-slate-500 dark:text-slate-400 mb-1">Website Resmi</label>
                    <input 
                      type="url" 
                      value={orgInfo.website}
                      onChange={e => setOrgInfo({...orgInfo, website: e.target.value})}
                      className="w-full glass-card rounded-lg px-4 py-2 text-slate-700 dark:text-slate-300 focus:outline-none focus:border-indigo-500 transition-colors"
                    />
                  </div>

                  {/* Branding & Logo */}
                  <div className="md:col-span-2 mt-2 pt-4 border-t border-slate-200 dark:border-white/10">
                    <h3 className="text-md font-medium text-slate-700 dark:text-slate-300 mb-4 flex items-center gap-2">
                      <ImageIcon className="w-4 h-4 text-emerald-400" /> Branding, Logo & Favicon
                    </h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                      <div>
                        <label className="block text-sm font-medium text-slate-500 dark:text-slate-400 mb-1">Logo Header & Laporan</label>
                        <div className="flex items-center gap-3">
                          {orgInfo.logoUrl ? (
                            <img src={orgInfo.logoUrl} alt="Logo" className="w-12 h-12 object-contain rounded-lg border border-white/10 bg-black/20 p-1" />
                          ) : (
                            <div className="w-12 h-12 rounded-lg border border-dashed border-slate-600 flex items-center justify-center text-slate-500">
                              <ImageIcon className="w-5 h-5" />
                            </div>
                          )}
                          <div className="flex-1 flex gap-2">
                            <input 
                              type="text" 
                              value={orgInfo.logoUrl}
                              onChange={e => setOrgInfo({...orgInfo, logoUrl: e.target.value})}
                              placeholder="URL atau pilih berkas..."
                              className="flex-1 glass-card rounded-lg px-3 py-2 text-xs text-slate-700 dark:text-slate-300 focus:outline-none"
                            />
                            <label className="flex items-center justify-center bg-indigo-500/10 text-indigo-400 border border-indigo-500/20 rounded-lg px-3 py-2 cursor-pointer hover:bg-indigo-500/20 transition-colors text-xs font-medium">
                              <Upload className="w-3.5 h-3.5 mr-1" />
                              <span>Unggah</span>
                              <input type="file" accept="image/*" onChange={(e) => handleFileUpload(e, 'logoUrl')} className="hidden" />
                            </label>
                          </div>
                        </div>
                      </div>

                      <div>
                        <label className="block text-sm font-medium text-slate-500 dark:text-slate-400 mb-1">Favicon Tab Browser</label>
                        <div className="flex items-center gap-3">
                          {orgInfo.faviconUrl ? (
                            <img src={orgInfo.faviconUrl} alt="Favicon" className="w-10 h-10 object-contain rounded-lg border border-white/10 bg-black/20 p-1" />
                          ) : (
                            <div className="w-10 h-10 rounded-lg border border-dashed border-slate-600 flex items-center justify-center text-slate-500">
                              <Sparkles className="w-4 h-4" />
                            </div>
                          )}
                          <div className="flex-1 flex gap-2">
                            <input 
                              type="text" 
                              value={orgInfo.faviconUrl}
                              onChange={e => setOrgInfo({...orgInfo, faviconUrl: e.target.value})}
                              placeholder="URL atau pilih berkas..."
                              className="flex-1 glass-card rounded-lg px-3 py-2 text-xs text-slate-700 dark:text-slate-300 focus:outline-none"
                            />
                            <label className="flex items-center justify-center bg-indigo-500/10 text-indigo-400 border border-indigo-500/20 rounded-lg px-3 py-2 cursor-pointer hover:bg-indigo-500/20 transition-colors text-xs font-medium">
                              <Upload className="w-3.5 h-3.5 mr-1" />
                              <span>Unggah</span>
                              <input type="file" accept="image/x-icon,image/png" onChange={(e) => handleFileUpload(e, 'faviconUrl')} className="hidden" />
                            </label>
                          </div>
                        </div>
                      </div>

                      <div className="md:col-span-2">
                        <label className="block text-sm font-medium text-slate-500 dark:text-slate-400 mb-1">Format Judul Tab Browser</label>
                        <input 
                          type="text" 
                          value={orgInfo.pageTitleFormat}
                          onChange={e => setOrgInfo({...orgInfo, pageTitleFormat: e.target.value})}
                          placeholder="ERP4 Pesantren | {schoolName}"
                          className="w-full glass-card rounded-lg px-4 py-2 text-slate-700 dark:text-slate-300 focus:outline-none focus:border-indigo-500 transition-colors"
                        />
                        <p className="text-xs text-slate-500 mt-1">Gunakan tag {'{schoolName}'} sebagai placeholder nama institusi.</p>
                      </div>
                    </div>
                  </div>
                </div>
                {role === 'SuperAdmin' && <PublicPortalEditor value={publicPortal} onChange={setPublicPortal} />}
              </div>
            )}

            {/* Dynamic RBAC & Matrix */}
            {activeTab === 'security' && (
              <div className="p-6 space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-medium text-slate-800 dark:text-slate-200 flex items-center gap-2">
                      <Shield className="w-5 h-5 text-indigo-400" /> Matriks Akses Bawaan Berdasarkan Peran
                    </h2>
                    <p className="text-xs text-slate-500">
                      Hak akses mengikuti peran yang ditetapkan. Pengaturan izin pengguna hanya dapat membatasi akses lebih lanjut. Bagian, tindakan, dan data sensitif menyesuaikan peran pada tiap modul.
                    </p>
                  </div>
                </div>

                <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-white/5">
                  <table className="w-full text-left border-collapse min-w-[700px]">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-white/5 bg-slate-100 dark:bg-white/[0.03]">
                        <th className="p-3 text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider sticky left-0 bg-slate-100 dark:bg-[#0a0a0a] z-10 w-64 border-r border-slate-200 dark:border-white/5">
                          Modul Aplikasi ({ALL_MODULE_LIST.length})
                        </th>
                        {SYSTEM_ROLES.map(role => (
                          <th key={role} className="p-3 text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider text-center">
                            <div>{role}</div>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-white/5">
                      {ALL_MODULE_LIST.map((mdl) => (
                        <tr key={mdl.id} className="hover:bg-slate-50 dark:hover:bg-white/[0.02] transition-colors">
                          <td className="p-3 text-sm font-medium text-slate-700 dark:text-slate-300 sticky left-0 bg-slate-50 dark:bg-[#0a0a0a] border-r border-slate-200 dark:border-white/5 z-10 w-64">
                            <div className="flex items-center justify-between">
                              <span>{mdl.name}</span>
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-200 dark:bg-white/10 text-slate-500 dark:text-slate-400">
                                {mdl.category}
                              </span>
                            </div>
                          </td>
                          {SYSTEM_ROLES.map((role) => {
                            const hasAccess = (ROLE_MODULES[role] || []).includes(mdl.id);
                            return (
                              <td key={`${role}-${mdl.id}`} className="p-3 text-center">
                                <span
                                  className={cn(
                                    "inline-flex items-center justify-center p-1.5 rounded-lg",
                                    hasAccess ? "bg-emerald-500 text-white" : "bg-slate-200 dark:bg-white/5 text-slate-400",
                                  )}
                                  aria-label={`${role}: ${hasAccess ? 'diizinkan' : 'tidak diizinkan'} untuk ${mdl.name}`}
                                >
                                  {hasAccess ? <Check className="w-3.5 h-3.5" /> : <XCircle className="w-3.5 h-3.5" />}
                                </span>
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* API Integrations */}
            {activeTab === 'integrations' && (
              <div className="p-6 space-y-6">
                <div>
                  <h2 className="text-lg font-medium text-slate-800 dark:text-slate-200 mb-1 flex items-center gap-2">
                    <Database className="w-5 h-5 text-indigo-400" /> Integrasi Komunikasi Otomatis
                  </h2>
                  <p className="text-xs text-slate-500">
                    Atur alamat layanan WhatsApp untuk pesantren ini. API key email dan pembayaran tetap berada di environment server; halaman ini hanya menampilkan status tanpa membuka rahasia.
                  </p>
                </div>

                {/* WhatsApp Gateway Card */}
                <div className="p-5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-100/50 dark:bg-white/[0.02] space-y-4">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <Send className="w-5 h-5 text-emerald-400" />
                      <h3 className="font-semibold text-sm text-slate-800 dark:text-slate-200">Integrasi WhatsApp (Notifikasi Wali & Pengajar)</h3>
                    </div>
                    <span className="text-xs px-2.5 py-0.5 rounded-full font-medium border bg-emerald-500/10 text-emerald-400 border-emerald-500/30">Pengaturan tersedia</span>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">Alamat ini digunakan untuk layanan pesan WhatsApp. Pastikan penerima menyetujui komunikasi.</p>
                  <div>
                    <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">Alamat layanan WhatsApp</label>
                    <input
                      type="url"
                      value={integrations.waGatewayEndpoint || ''}
                      onChange={e => setIntegrations({...integrations, waGatewayEndpoint: e.target.value})}
                      className="w-full glass-card rounded-lg px-4 py-2 text-sm text-slate-700 dark:text-slate-300 focus:outline-none"
                    />
                  </div>
                </div>

                <section className="space-y-3" aria-busy={integrationStatusLoading}>
                  <div><h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100">Kesiapan layanan</h3>
                    <p className="mt-1 text-xs text-slate-500">Informasi keamanan tidak ditampilkan di halaman ini. Status mengikuti pesantren yang sedang dipilih.</p></div>
                  {integrationStatusError && <div role="alert" className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-400/25 dark:bg-rose-400/10 dark:text-rose-100">{integrationStatusError}</div>}
                  {integrationStatusLoading && <p role="status" className="text-sm text-slate-500">Memeriksa konfigurasi…</p>}
                  {integrationStatus && <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                    <IntegrationStatusCard title="WhatsApp" provider="OpenWA" configured={integrationStatus.whatsapp?.configured} />
                    <IntegrationStatusCard title="Email pengumuman" provider="Resend" configured={integrationStatus.announcementEmail?.configured} />
                    <IntegrationStatusCard title="Email tagihan" provider="Resend" configured={integrationStatus.billingEmail?.configured} />
                    <IntegrationStatusCard title="Virtual Account Midtrans" provider={integrationStatus.payments?.midtrans?.environment || "Belum dikonfigurasi"} configured={integrationStatus.payments?.midtrans?.status === "configured"} />
                    <IntegrationStatusCard title="Virtual Account Xendit" provider={integrationStatus.payments?.xendit?.environment || "Belum dikonfigurasi"} configured={integrationStatus.payments?.xendit?.status === "configured"} />
                    <IntegrationStatusCard title="Virtual Account BSI" provider={integrationStatus.payments?.bsiVirtualAccount?.environment || "Belum dikonfigurasi"} configured={integrationStatus.payments?.bsiVirtualAccount?.status === "configured"} />
                  </div>}
                  <p className="text-xs text-slate-500">Layanan yang belum dikonfigurasi belum dapat digunakan untuk pengiriman atau pembayaran. Status terkonfigurasi tidak menjamin setiap transaksi berhasil.</p>
                </section>

              </div>
            )}

            {/* Parent Mobile App Config */}
            {activeTab === 'mobile' && (
              <div className="p-6 space-y-6">
                <div>
                  <h2 className="text-lg font-medium text-slate-800 dark:text-slate-200 mb-1 flex items-center gap-2">
                    <Smartphone className="w-5 h-5 text-indigo-400" /> Konfigurasi Portal Wali Santri & Aplikasi Seluler
                  </h2>
                  <p className="text-xs text-slate-500">
                    Atur transparansi nilai dan fitur mandiri yang dapat diakses oleh Wali Santri.
                  </p>
                </div>

                <div className="space-y-4">
                  <label className="flex items-center gap-3 p-4 bg-slate-100 dark:bg-white/5 rounded-xl cursor-pointer hover:bg-slate-200 dark:hover:bg-white/10 transition-colors">
                    <input 
                      type="checkbox" 
                      checked={mobileConfig.showDetailedGrades}
                      onChange={e => setMobileConfig({...mobileConfig, showDetailedGrades: e.target.checked})}
                      className="w-5 h-5 rounded border-slate-600 bg-black/20 text-indigo-500 focus:ring-indigo-500 focus:ring-offset-0"
                    />
                    <div>
                      <div className="font-medium text-slate-800 dark:text-slate-200">Tampilkan Rincian Nilai Mata Pelajaran ke Wali Santri</div>
                      <div className="text-xs text-slate-500">Izinkan wali santri melihat nilai ulangan harian & rincian tugas vs hanya nilai rapor akhir.</div>
                    </div>
                  </label>

                  <label className="flex items-center gap-3 p-4 bg-slate-100 dark:bg-white/5 rounded-xl cursor-pointer hover:bg-slate-200 dark:hover:bg-white/10 transition-colors">
                    <input 
                      type="checkbox" 
                      checked={mobileConfig.allowLeaveRequests}
                      onChange={e => setMobileConfig({...mobileConfig, allowLeaveRequests: e.target.checked})}
                      className="w-5 h-5 rounded border-slate-600 bg-black/20 text-indigo-500 focus:ring-indigo-500 focus:ring-offset-0"
                    />
                    <div>
                      <div className="font-medium text-slate-800 dark:text-slate-200">Aktifkan Pengajuan Izin Kepulangan Santri Mandiri</div>
                      <div className="text-xs text-slate-500">
                        Jika dinonaktifkan, santri tidak dapat mengajukan izin melalui Pusat Komunikasi.
                      </div>
                    </div>
                  </label>

                  <label className="flex items-center gap-3 p-4 bg-slate-100 dark:bg-white/5 rounded-xl cursor-pointer hover:bg-slate-200 dark:hover:bg-white/10 transition-colors">
                    <input 
                      type="checkbox" 
                      checked={mobileConfig.pushNotifications}
                      onChange={e => setMobileConfig({...mobileConfig, pushNotifications: e.target.checked})}
                      className="w-5 h-5 rounded border-slate-600 bg-black/20 text-indigo-500 focus:ring-indigo-500 focus:ring-offset-0"
                    />
                    <div>
                      <div className="font-medium text-slate-800 dark:text-slate-200">Notifikasi Otomatis ke Ponsel Wali</div>
                      <div className="text-xs text-slate-500">Kirim notifikasi instan saat setoran hafalan baru dicatat atau perizinan disetujui musyrif.</div>
                    </div>
                  </label>

                  <div className="pt-4 border-t border-slate-200 dark:border-white/5 mt-4">
                    <label className="block text-sm font-medium text-slate-500 dark:text-slate-400 mb-1">
                      Nomor Hotline CS / WhatsApp Helpdesk Pesantren
                    </label>
                    <input 
                      type="text" 
                      value={mobileConfig.supportWhatsapp}
                      onChange={e => setMobileConfig({...mobileConfig, supportWhatsapp: e.target.value})}
                      className="w-full max-w-md glass-card rounded-lg px-4 py-2 text-slate-700 dark:text-slate-300 focus:outline-none"
                      placeholder="Contoh: +62 812 3456 7890"
                    />
                    <p className="text-xs text-slate-500 mt-1">Nomor ini menjadi tautan otomatis tombol "Bantuan & CS" di portal wali santri.</p>
                  </div>
                </div>
              </div>
            )}

            {/* Backup & System Utility */}
            {activeTab === 'backup' && (
              <div className="p-6 space-y-6">
                <div>
                  <h2 className="text-lg font-medium text-slate-800 dark:text-slate-200 mb-1 flex items-center gap-2">
                    <Download className="w-5 h-5 text-indigo-400" /> Cadangan & Utilitas
                  </h2>
                  <p className="text-xs text-slate-500">
                    unduh salinan konfigurasi dan periksa kelengkapan dokumen.
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="p-5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-100/50 dark:bg-white/[0.02] space-y-3">
                    <h3 className="font-semibold text-sm text-slate-800 dark:text-slate-200 flex items-center gap-2">
                      <Download className="w-4 h-4 text-emerald-400" /> ekspor salinan konfigurasi (JSON)
                    </h3>
                    <p className="text-xs text-slate-500">
                      Unduh salinan pengaturan pesantren, kalender akademik, hak akses, dan layanan yang terhubung.
                    </p>
                    <button
                      type="button"
                      onClick={handleDownloadBackup}
                      className="flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-xs font-medium transition-colors"
                    >
                      <Download className="w-4 h-4" />
                      <span>Unduh Cadangan JSON</span>
                    </button>
                  </div>

                  <div className="p-5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-100/50 dark:bg-white/[0.02] space-y-3">
                    <h3 className="font-semibold text-sm text-slate-800 dark:text-slate-200 flex items-center gap-2">
                      <Layers className="w-4 h-4 text-indigo-400" /> Ringkasan Status
                    </h3>
                    <div className="space-y-1.5 text-xs text-slate-600 dark:text-slate-400">
                      <div className="flex justify-between py-1 border-b border-white/5">
                        <span>Basis Data Tujuan:</span>
                        <span className="font-mono text-emerald-400">{SUPABASE_SYSTEM_SETTINGS ? 'Pengaturan pesantren' : 'Pengaturan lama'}</span>
                      </div>
                      <div className="flex justify-between py-1 border-b border-white/5">
                        <span>Modul Terdaftar:</span>
                        <span className="font-medium text-slate-300">{ALL_MODULE_LIST.length} Modul</span>
                      </div>
                      <div className="flex justify-between py-1 border-b border-white/5">
                        <span>Peran Pengguna:</span>
                        <span className="font-medium text-slate-300">{SYSTEM_ROLES.length} Peran Pengguna</span>
                      </div>
                      <div className="flex justify-between py-1">
                        <span>Pembaruan Terakhir:</span>
                        <span className="text-slate-400">{settings.updatedAt ? new Date(settings.updatedAt).toLocaleString('id-ID') : 'Default Awal'}</span>
                      </div>
                    </div>
                  </div>
                </div>

                {role === 'SuperAdmin' && SUPABASE_SYSTEM_SETTINGS_IMPORT && (
                  <section className="p-5 rounded-xl border border-amber-500/30 bg-amber-500/5 space-y-3" aria-labelledby="settings-import-title">
                    <div>
                      <h3 id="settings-import-title" className="font-semibold text-sm text-slate-800 dark:text-slate-200">Impor pengaturan pesantren dari arsip lama</h3>
                      <p className="text-xs text-slate-500 mt-1">Pratinjau membaca data sumber pesantren aktif dan mengabaikan kolom kredensial. Terapkan hanya setelah memeriksa nama pesantren dan tahun ajaran.</p>
                    </div>
                    {settingsMigrationError && <p role="alert" className="text-xs text-rose-500">{settingsMigrationError}</p>}
                    {settingsMigrationReport && (
                      <div className="rounded-lg bg-slate-100 dark:bg-black/20 p-3 text-xs space-y-1">
                        <p>Sumber ditemukan: <strong>{settingsMigrationReport.sourceExists ? 'Ya' : 'Tidak; data kosong'}</strong></p>
                        <p>Pesantren: <strong>{settingsMigrationReport.settings?.orgInfo?.schoolName || '—'}</strong></p>
                        <p>Tahun ajaran: <strong>{settingsMigrationReport.settings?.generalSettings?.academicYear || '—'}</strong></p>

                        {settingsMigrationReport.alreadyImported && <p className="text-emerald-600">Data sumber ini sudah pernah diimpor.</p>}
                      </div>
                    )}
                    <div className="flex flex-wrap gap-2">
                      <button type="button" onClick={() => void runSettingsMigration(false)} disabled={settingsMigrationBusy} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-white/10 text-xs font-medium disabled:opacity-50">
                        {settingsMigrationBusy ? 'Memeriksa…' : 'Pratinjau data sumber'}
                      </button>
                      <button type="button" onClick={() => void runSettingsMigration(true)} disabled={settingsMigrationBusy || !settingsMigrationReport?.previewFingerprint || settingsMigrationReport?.alreadyImported} className="px-3 py-2 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-medium disabled:opacity-50">
                        {settingsMigrationBusy ? 'Memproses…' : 'Terapkan data yang ditinjau'}
                      </button>
                    </div>
                  </section>
                )}
              </div>
            )}

          </div>
      </ERPSectionNavigation>
    </div>
  );
}

function IntegrationStatusCard({ title, provider, configured }: { title: string; provider: string; configured: boolean }) {
  const unavailable = provider === "Integrasi belum tersedia";
  return <article className="rounded-xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-slate-900">
    <div className="flex items-start justify-between gap-3"><div><h4 className="text-sm font-semibold text-slate-800 dark:text-slate-100">{title}</h4><p className="mt-1 text-xs text-slate-500">{provider}</p></div>
      <span className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold ${unavailable ? "bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300" : configured ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-400/15 dark:text-emerald-200" : "bg-amber-100 text-amber-800 dark:bg-amber-400/15 dark:text-amber-200"}`}>
        {unavailable ? "Belum tersedia" : configured ? "Terkonfigurasi" : "Belum dikonfigurasi"}
      </span>
    </div>
  </article>;
}
