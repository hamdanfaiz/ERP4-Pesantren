import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { User as SupabaseAuthUser } from '@supabase/supabase-js';
import { setAuthSession } from '../authSession';
import { supabase, supabaseClientConfigured } from '../utils/supabase';
import { UserRole } from '../rbac';
import { normalizeTenantTimeZone } from '../lib/tenantTimeZone';
import { toERPUserMessage } from '../utils/userMessages';
import { isPasswordRecoveryCallback } from '../utils/passwordRecoveryRoute';
import { clearOfflineReferences, setOfflineDeviceEnabled } from '../lib/offlineOutbox';
import { clearOfflineProfilePointer, readOfflineProfile, saveOfflineProfile } from '../lib/offlineProfile';

export interface AuthUser {
  uid: string;
  name: string;
  email?: string;
  username?: string;
  role: UserRole;
  tenantId: string;
  tenantName: string;
  tenantTimeZone?: string;
  tenantType?: 'Pesantren' | 'Sekolah' | 'Tahfidz Center';
  unitId?: string;
  organizationUnitId?: string;
  status: string;
  mustChangePassword?: boolean;
  modulePermissions?: Record<string, boolean>;
  linkedSantriId?: string;
  linkedSantriName?: string;
  linkedSantriNis?: string;
  linkedSantriClass?: string;
  linkedSantriRoom?: string;
}

interface AuthContextType {
  user: AuthUser | null;
  role: UserRole;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  changeInitialPassword: (password: string) => Promise<void>;
  completeGuardianInvitation: () => void;
  beginGuardianRegistration: () => void;
  completeGuardianRegistration: () => void;
  completePasswordRecovery: () => void;
}

export const AuthContext = createContext<AuthContextType>({
  user: null,
  role: 'Public',
  isAuthenticated: false,
  isLoading: true,
  login: async () => { throw new Error('Layanan autentikasi belum siap.'); },
  logout: async () => {},
  refreshProfile: async () => {},
  changeInitialPassword: async () => {},
  completeGuardianInvitation: () => {},
  beginGuardianRegistration: () => {},
  completeGuardianRegistration: () => {},
  completePasswordRecovery: () => {},
});

const ALLOWED_ROLES: UserRole[] = ['SuperAdmin', 'Admin', 'Ustadz', 'Pegawai', 'Santri', 'Walisantri'];

class AuthProfileAccessError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AuthProfileAccessError';
  }
}
class AuthProfileUnavailableError extends Error {}

function profileToAuthUser(uid: string, email: string | null, profile: Record<string, any>): AuthUser {
  const role = profile.role as UserRole;
  const tenantId = typeof profile.tenantId === 'string' ? profile.tenantId.trim() : '';
  const status = typeof profile.status === 'string' ? profile.status.toLowerCase() : '';

  if (!ALLOWED_ROLES.includes(role)) {
    throw new AuthProfileAccessError('Role akun tidak valid. Hubungi administrator pesantren.');
  }
  if (!tenantId) {
    throw new AuthProfileAccessError('Akun belum terhubung ke pesantren. Hubungi administrator.');
  }
  if (status !== 'active') {
    throw new AuthProfileAccessError('Akun belum aktif. Hubungi administrator pesantren.');
  }

  const modulePermissions = typeof profile.modulePermissions === 'object' && profile.modulePermissions !== null
    ? (profile.modulePermissions as Record<string, boolean>)
    : undefined;

  return {
    uid,
    name: String(profile.name || profile.displayName || email || 'Pengguna'),
    email: email || (typeof profile.email === 'string' ? profile.email : undefined),
    username: typeof profile.username === 'string' ? profile.username : undefined,
    role,
    tenantId,
    tenantName: typeof profile.tenantName === 'string' && profile.tenantName.trim()
      ? profile.tenantName.trim()
      : tenantId,
    tenantTimeZone: normalizeTenantTimeZone(profile.tenantTimeZone),
    tenantType: profile.tenantType === 'Sekolah' || profile.tenantType === 'Tahfidz Center'
      ? profile.tenantType
      : 'Pesantren',
    unitId: typeof profile.unitId === 'string' ? profile.unitId : undefined,
    organizationUnitId: typeof profile.organizationUnitId === 'string' ? profile.organizationUnitId : undefined,
    status: status || 'active',
    mustChangePassword: Boolean(profile.mustChangePassword),
    modulePermissions,
    linkedSantriId: typeof profile.linkedSantriId === 'string' ? profile.linkedSantriId : undefined,
    linkedSantriName: typeof profile.linkedSantriName === 'string' ? profile.linkedSantriName : undefined,
    linkedSantriNis: typeof profile.linkedSantriNis === 'string' ? profile.linkedSantriNis : undefined,
    linkedSantriClass: typeof profile.linkedSantriClass === 'string' ? profile.linkedSantriClass : undefined,
    linkedSantriRoom: typeof profile.linkedSantriRoom === 'string' ? profile.linkedSantriRoom : undefined,
  };
}

async function loadUserProfile(authUser: SupabaseAuthUser, accessToken: string): Promise<{ user: AuthUser; role: UserRole }> {
  const response = await fetch('/api/auth/profile', {
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: 'no-store',
    signal: AbortSignal.timeout(12000),
  });
  if (response.status === 401 || response.status === 403 || response.status === 404) {
    const message = response.status === 404
      ? 'Profil akun belum diprovisikan. Hubungi administrator pesantren.'
      : response.status === 401
        ? 'Sesi tidak valid atau sudah berakhir. Silakan masuk kembali.'
        : 'Akses profil akun telah dicabut. Silakan masuk kembali.';
    throw new AuthProfileAccessError(message);
  }
  if (!response.ok) {
    if (response.status >= 500) throw new AuthProfileUnavailableError('Layanan profil belum tersedia.');
    throw new AuthProfileAccessError('Profil akun tidak dapat diverifikasi. Silakan masuk kembali.');
  }

  const payload = await response.json().catch(() => null);
  const profile = payload?.profile;
  if (!profile || profile.uid !== authUser.id) {
    throw new AuthProfileAccessError('Profil akun tidak dapat diverifikasi. Silakan coba kembali.');
  }

  const user = profileToAuthUser(authUser.id, authUser.email ?? null, profile);
  return { user, role: user.role };
}

export const AuthProvider = ({ children }: { children: React.ReactNode }) => {
  const preserveAuthCallbackSession = useRef(typeof window !== 'undefined' && (
    new URLSearchParams(window.location.search).has('guardianInvite')
    || new URLSearchParams(window.location.search).has('guardianRegistration')
    || isPasswordRecoveryCallback(window.location)
  ));
  const [role, setRole] = useState<UserRole>('Public');
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const profileRefreshRevision = useRef(0);

  useEffect(() => {
    let mounted = true;
    let revision = 0;
    let unsubscribe: (() => void) | undefined;

    const initializeAuth = async () => {
      try {
        if (!supabaseClientConfigured()) throw new Error('Layanan masuk belum siap. Silakan hubungi administrator pesantren.');
        if (!mounted) return;

        const { data } = supabase.auth.onAuthStateChange((_event, authSession) => {
          profileRefreshRevision.current += 1;
          const currentRevision = ++revision;
          const authUser = authSession?.user ?? null;
          if (!authUser || !authSession) {
            setAuthSession(null);
            setUser(null);
            setRole('Public');
            setIsLoading(false);
            return;
          }

          setAuthSession({
            uid: authUser.id,
            email: authUser.email ?? null,
            accessToken: authSession.access_token,
          });
          setIsLoading(true);
          window.setTimeout(async () => {
            try {
              const session = await loadUserProfile(authUser, authSession.access_token);
              if (!mounted || currentRevision !== revision) return;
              setUser(session.user);
              setRole(session.role);
              void saveOfflineProfile(session.user, authSession.expires_at).catch(() => {});
            } catch (error) {
              if (!mounted || currentRevision !== revision) return;
              if (error instanceof TypeError || error instanceof AuthProfileUnavailableError
                || (error instanceof DOMException && error.name === 'TimeoutError')) {
                const cached = await readOfflineProfile(authUser.id, authSession.expires_at);
                if (!mounted || currentRevision !== revision) return;
                if (cached) { setUser(cached); setRole(cached.role); return; }
              }
              clearOfflineProfilePointer();
              setUser(null);
              setRole('Public');
              if (!preserveAuthCallbackSession.current) {
                setAuthSession(null);
                try { await supabase.auth.signOut({ scope: 'local' }); } catch { /* Keep the current browser session fail-closed. */ }
              }
            } finally {
              if (mounted && currentRevision === revision) setIsLoading(false);
            }
          }, 0);
        });
        unsubscribe = () => data.subscription.unsubscribe();
      } catch {
        if (mounted) {
          setAuthSession(null);
          setUser(null);
          setRole('Public');
          setIsLoading(false);
        }
      }
    };

    void initializeAuth();
    return () => {
      mounted = false;
      revision += 1;
      unsubscribe?.();
    };
  }, []);

  const login = async (email: string, password: string) => {
    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail || !password) throw new Error('Email dan kata sandi wajib diisi.');

    let authenticatedUser: SupabaseAuthUser | null = null;
    setIsLoading(true);
    try {
      if (!supabaseClientConfigured()) throw new Error('Layanan masuk belum siap. Silakan hubungi administrator pesantren.');
      const { data, error } = await supabase.auth.signInWithPassword({
        email: normalizedEmail,
        password,
      });
      if (error || !data.user || !data.session) {
        const invalid = !error || /invalid login credentials|invalid email or password|email not confirmed/i.test(error.message || '');
        throw new Error(invalid
          ? 'Email atau kata sandi tidak cocok.'
          : 'Akun belum dapat diverifikasi. Periksa koneksi lalu coba kembali.');
      }
      authenticatedUser = data.user;
      setAuthSession({
        uid: data.user.id,
        email: data.user.email ?? null,
        accessToken: data.session.access_token,
      });
      const session = await loadUserProfile(data.user, data.session.access_token);
      setUser(session.user);
      setRole(session.role);
      void saveOfflineProfile(session.user, data.session.expires_at).catch(() => {});
    } catch (error: any) {
      if (authenticatedUser) {
        try { await supabase.auth.signOut({ scope: 'local' }); } catch { /* Reject only this browser session if profile validation fails. */ }
      }
      setAuthSession(null);
      setUser(null);
      setRole('Public');
      const message = toERPUserMessage(error, 'Login belum berhasil. Periksa koneksi dan data masuk Anda lalu coba kembali.');
      throw new Error(message);
    } finally {
      setIsLoading(false);
    }
  };

  const logout = async () => {
    profileRefreshRevision.current += 1;
    clearOfflineProfilePointer();
    if (user?.tenantId && user.uid) {
      const scope = { tenantId: user.tenantId, actorId: user.uid };
      try { setOfflineDeviceEnabled(scope, false); await clearOfflineReferences(scope); } catch { /* Local storage may be unavailable. */ }
    }
    await supabase.auth.signOut();
    setAuthSession(null);
    setUser(null);
    setRole('Public');
  };

  const refreshProfile = useCallback(async () => {
    const refreshRevision = ++profileRefreshRevision.current;
    const { data } = await supabase.auth.getSession();
    const authSession = data.session;
    if (!authSession?.user) return;

    let session: { user: AuthUser; role: UserRole };
    try {
      session = await loadUserProfile(authSession.user, authSession.access_token);
    } catch (error) {
      if (!(error instanceof AuthProfileAccessError)) throw error;

      const latest = await supabase.auth.getSession().catch(() => null);
      if (refreshRevision !== profileRefreshRevision.current) return;
      const latestUserId = latest?.data.session?.user.id ?? null;
      if (latestUserId && latestUserId !== authSession.user.id) return;

      setAuthSession(null);
      setUser(null);
      setRole('Public');

      if (latestUserId === authSession.user.id) {
        try {
          const current = await supabase.auth.getSession();
          if (refreshRevision === profileRefreshRevision.current
            && current.data.session?.user.id === authSession.user.id) {
            await supabase.auth.signOut({ scope: 'local' });
          }
        } catch {
          // The UI is already cleared; a storage/session error must not restore stale access.
        }
      }
      throw error;
    }

    const latest = await supabase.auth.getSession();
    if (refreshRevision !== profileRefreshRevision.current
      || latest.data.session?.user.id !== authSession.user.id) return;

    setUser(session.user);
    setRole(session.role);
    void saveOfflineProfile(session.user, authSession.expires_at).catch(() => {});
  }, []);

  useEffect(() => {
    if (!user?.uid) return;
    let refreshPending = false;
    const refreshWhenVisible = () => {
      if (document.visibilityState !== 'visible' || refreshPending) return;
      refreshPending = true;
      void refreshProfile()
        .catch(() => {
          // Rejected profiles clear this browser session in refreshProfile; transient errors preserve the profile.
        })
        .finally(() => {
          refreshPending = false;
        });
    };

    window.addEventListener('focus', refreshWhenVisible);
    document.addEventListener('visibilitychange', refreshWhenVisible);
    return () => {
      window.removeEventListener('focus', refreshWhenVisible);
      document.removeEventListener('visibilitychange', refreshWhenVisible);
    };
  }, [refreshProfile, user?.uid]);

  const completeGuardianInvitation = () => { preserveAuthCallbackSession.current = false; };
  const beginGuardianRegistration = () => { preserveAuthCallbackSession.current = true; };
  const completeGuardianRegistration = () => { preserveAuthCallbackSession.current = false; };
  const completePasswordRecovery = () => { preserveAuthCallbackSession.current = false; };

  const changeInitialPassword = async (password: string) => {
    const { data } = await supabase.auth.getSession();
    if (!data.session?.access_token) throw new Error('Pengguna belum terautentikasi.');
    const token = data.session.access_token;
    const res = await fetch('/api/users/change-initial-password', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`
      },
      body: JSON.stringify({ password }),
    });
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.error || 'Gagal memperbarui kata sandi.');
    }
    setUser((prev) => (prev ? { ...prev, mustChangePassword: false } : null));
  };

  return (
    <AuthContext.Provider value={{
      user,
      role,
      isAuthenticated: user !== null && role !== 'Public',
      isLoading,
      login,
      logout,
      refreshProfile,
      changeInitialPassword,
      completeGuardianInvitation,
      beginGuardianRegistration,
      completeGuardianRegistration,
      completePasswordRecovery,
    }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);

