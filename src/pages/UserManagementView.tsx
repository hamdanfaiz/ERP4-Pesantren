import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { toERPUserMessage } from '../utils/userMessages';
import { getAccessToken } from '../authSession';
import { 
  UserRole, 
  ROLE_MODULES, 
  PLATFORM_ONLY_MODULES, 
  TENANT_SCOPED_MODULES, 
  isModuleAccessible, 
  isModuleAssignableToRole,
  getAllowedModulesForUser,
  getUserOverridableRolePermissionIds,
  isRolePermissionAllowed,
  type RolePermissionId,
} from '../rbac';
import { ALL_MODULE_LIST } from '../services/systemSettingsService';
import { ModuleId } from '../types';
import { RoleFeaturePermissionEditor } from '../components/RoleFeaturePermissionEditor';
import { UserAccessMonthlyReview } from '../components/UserAccessMonthlyReview';
import { 
  Users, 
  UserPlus, 
  ShieldCheck, 
  Search, 
  RefreshCw, 
  Key, 
  Mail, 
  CheckCircle2, 
  XCircle, 
  AlertCircle, 
  Edit3, 
  Lock, 
  Eye, 
  EyeOff, 
  Copy, 
  ExternalLink,
  ShieldAlert,
  ServerOff,
  UserCheck,
  UserX,
  Sparkles,
  Building2
} from 'lucide-react';

interface UserRecord {
  uid: string;
  id: string;
  name: string;
  email: string;
  username: string;
  role: UserRole;
  status: 'active' | 'disabled' | 'inactive' | 'unknown';
  tenantId: string;
  tenantName: string;
  organizationUnitId?: string | null;
  mustChangePassword?: boolean;
  modulePermissions?: Record<string, boolean>;
  createdAt?: string;
  updatedAt?: string;
  linkedSantriId?: string;
  linkedSantriName?: string;
  linkedSantriNis?: string;
}

interface OrganizationUnitOption {
  id: string;
  code: string;
  name: string;
  unitType: string;
}

const USER_DIRECTORY_PAGE_SIZE = 50;

function userFacingServiceMessage(value: unknown, fallback: string) {
  return toERPUserMessage(value, fallback);
}

function actorCanGrantModule(
  actorRole: UserRole | null | undefined,
  actorPermissions: Record<string, boolean> | null | undefined,
  moduleId: ModuleId,
): boolean {
  if (actorRole === "SuperAdmin") return true;
  return actorRole === "Admin" && isModuleAccessible(actorRole, moduleId, actorPermissions);
}

function getStoredRolePermissionOverrides(
  role: UserRole,
  permissions?: Record<string, boolean> | null,
): Partial<Record<RolePermissionId, boolean>> {
  return Object.fromEntries(getUserOverridableRolePermissionIds(role)
    .filter((permissionId) => typeof permissions?.[permissionId] === "boolean")
    .map((permissionId) => [permissionId, permissions?.[permissionId]])) as Partial<Record<RolePermissionId, boolean>>;
}

export function UserManagementView() {
  const { user: currentActor, role: currentRole } = useAuth();
  const canReadUserDirectory = isRolePermissionAllowed(currentRole, "users.tab.directory", currentActor?.modulePermissions);
  const canCreateUser = isRolePermissionAllowed(currentRole, "users.action.create-account", currentActor?.modulePermissions);
  const canManageUserAccess = isRolePermissionAllowed(currentRole, "users.action.manage-access", currentActor?.modulePermissions);
  const canUpdateUserProfile = isRolePermissionAllowed(currentRole, "users.action.update-profile", currentActor?.modulePermissions);
  const canChangeUserStatus = isRolePermissionAllowed(currentRole, "users.action.change-status", currentActor?.modulePermissions);
  const canResetUserPassword = isRolePermissionAllowed(currentRole, "users.action.reset-password", currentActor?.modulePermissions);
  const canInviteGuardian = isRolePermissionAllowed(currentRole, "users.action.invite-guardian", currentActor?.modulePermissions);
  const canReadUserIdentity = isRolePermissionAllowed(currentRole, "users.field.account-identity", currentActor?.modulePermissions);
  const canReadUserEmail = isRolePermissionAllowed(currentRole, "users.field.account-email", currentActor?.modulePermissions);
  const canReadUserRole = isRolePermissionAllowed(currentRole, "users.field.account-role", currentActor?.modulePermissions);
  const canReadUserStatus = isRolePermissionAllowed(currentRole, "users.field.account-status", currentActor?.modulePermissions);
  const canReadUserAccess = isRolePermissionAllowed(currentRole, "users.field.module-access", currentActor?.modulePermissions);
  const canReadUserUnit = isRolePermissionAllowed(currentRole, "users.field.organization-unit", currentActor?.modulePermissions);
  const canReadLinkedStudentIdentity = isRolePermissionAllowed(currentRole, "users.field.linked-student-identity", currentActor?.modulePermissions);
  const canReadLinkedStudentIdentifiers = isRolePermissionAllowed(currentRole, "users.field.linked-student-identifiers", currentActor?.modulePermissions);
  const canReadGuardianLinks = isRolePermissionAllowed(currentRole, "users.field.guardian-links", currentActor?.modulePermissions);
  const canReadSecurityStatus = isRolePermissionAllowed(currentRole, "users.field.security-status", currentActor?.modulePermissions);
  const [users, setUsers] = useState<UserRecord[]>([]);
  const [organizationUnits, setOrganizationUnits] = useState<OrganizationUnitOption[]>([]);
  const [isLoadingOrganizationUnits, setIsLoadingOrganizationUnits] = useState(true);
  const [unitLoadError, setUnitLoadError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [page, setPage] = useState(0);
  const [totalUsers, setTotalUsers] = useState(0);
  const userListRequestId = useRef(0);
  const notifyUsersReloadRef = useRef(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchQueryForFetch, setSearchQueryForFetch] = useState('');
  const [roleFilter, setRoleFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [isIdentityUnavailable, setIsIdentityUnavailable] = useState(false);
  const [actionSuccessMessage, setActionSuccessMessage] = useState<string | null>(null);

  // Modals state
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<UserRecord | null>(null);

  // Form states for creation
  const [createName, setCreateName] = useState('');
  const [createEmail, setCreateEmail] = useState('');
  const [createUsername, setCreateUsername] = useState('');
  const [createRole, setCreateRole] = useState<UserRole>('Ustadz');
  const [createOrganizationUnitId, setCreateOrganizationUnitId] = useState('');
  const [createTempPassword, setCreateTempPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [createPermissions, setCreatePermissions] = useState<Record<string, boolean>>({});
  const [createRolePermissionOverrides, setCreateRolePermissionOverrides] = useState<Partial<Record<RolePermissionId, boolean>>>({});
  const [createLinkedName, setCreateLinkedName] = useState('');
  const [createLinkedNis, setCreateLinkedNis] = useState('');
  const [guardianCandidates, setGuardianCandidates] = useState<Array<{ id: string; name: string; students: Array<{ id: string; nis: string; name: string; grade: string }> }>>([]);
  const [selectedGuardianId, setSelectedGuardianId] = useState('');
  const [isLoadingGuardians, setIsLoadingGuardians] = useState(false);
  const [guardianInviteLink, setGuardianInviteLink] = useState('');
  const [inviteLinkCopied, setInviteLinkCopied] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // Form states for editing
  const [editRole, setEditRole] = useState<UserRole>('Ustadz');
  const [editOrganizationUnitId, setEditOrganizationUnitId] = useState('');
  const [editStatus, setEditStatus] = useState<'active' | 'disabled'>('active');
  const [editPermissions, setEditPermissions] = useState<Record<string, boolean>>({});
  const [editRolePermissionOverrides, setEditRolePermissionOverrides] = useState<Partial<Record<RolePermissionId, boolean>>>({});
  const [isUpdating, setIsUpdating] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  // Reset password state
  const [resetFeedback, setResetFeedback] = useState<{ uid: string; message: string; link?: string } | null>(null);

  // Initialize permissions default when role changes in create modal
  useEffect(() => {
    const perms: Record<string, boolean> = {};
    ALL_MODULE_LIST.forEach((m) => {
      perms[m.id] = isModuleAccessible(createRole, m.id, null)
        && actorCanGrantModule(currentRole, currentActor?.modulePermissions, m.id);
    });
    setCreatePermissions(perms);
    setCreateRolePermissionOverrides({});
  }, [createRole, currentRole, currentActor?.modulePermissions]);

  const generateRandomPassword = () => {
    const chars = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789!@#$%&*';
    let result = '';
    for (let i = 0; i < 16; i++) {
      result += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    setCreateTempPassword(result);
  };

  useEffect(() => {
    const timeout = window.setTimeout(() => setSearchQueryForFetch(searchQuery), 250);
    return () => window.clearTimeout(timeout);
  }, [searchQuery]);

  const fetchUsers = useCallback(async (pageIndex = page) => {
    if (!currentActor) return;
    if (!canReadUserDirectory) {
      userListRequestId.current += 1;
      setIsLoading(false);
      setUsers([]);
      setTotalUsers(0);
      return;
    }
    const requestId = ++userListRequestId.current;
    const normalizedSearchQuery = searchQueryForFetch.trim();
    setErrorBanner(null);
    setIsIdentityUnavailable(false);

    if (normalizedSearchQuery && normalizedSearchQuery.length < 3) {
      setIsLoading(false);
      setUsers([]);
      setTotalUsers(0);
      return;
    }

    setIsLoading(true);
    try {
      const token = await getAccessToken();
      const params = new URLSearchParams();
      if (normalizedSearchQuery) params.append('q', normalizedSearchQuery);
      if (roleFilter !== 'ALL') params.append('role', roleFilter);
      if (statusFilter !== 'ALL') params.append('status', statusFilter);
      params.append('limit', String(USER_DIRECTORY_PAGE_SIZE));
      params.append('offset', String(pageIndex * USER_DIRECTORY_PAGE_SIZE));

      const res = await fetch('/api/users?' + params.toString(), {
        headers: { 'Authorization': 'Bearer ' + token }
      });
      if (requestId !== userListRequestId.current) return;

      if (res.status === 503) {
        const data = await res.json().catch(() => ({}));
        if (requestId !== userListRequestId.current) return;
        setIsIdentityUnavailable(true);
        setErrorBanner('Layanan pengelolaan akun belum tersedia. Silakan hubungi administrator pesantren.');
        setUsers([]);
        setTotalUsers(0);
        return;
      }

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        if (requestId !== userListRequestId.current) return;
        setIsIdentityUnavailable(false);
        throw new Error(userFacingServiceMessage(data.error, 'Daftar pengguna belum dapat dimuat. Silakan coba lagi.'));
      }

      const data = await res.json();
      if (requestId !== userListRequestId.current) return;
      const nextTotal = Math.max(0, Number(data.total) || 0);
      setTotalUsers(nextTotal);
      if (pageIndex > 0 && pageIndex * USER_DIRECTORY_PAGE_SIZE >= nextTotal) {
        setUsers([]);
        setPage(Math.max(0, Math.ceil(nextTotal / USER_DIRECTORY_PAGE_SIZE) - 1));
        return;
      }
      setUsers(Array.isArray(data.users) ? data.users : []);
      if (notifyUsersReloadRef.current) {
        setActionSuccessMessage('Daftar pengguna berhasil dimuat ulang.');
        setTimeout(() => setActionSuccessMessage(null), 4000);
        notifyUsersReloadRef.current = false;
      }
    } catch (err: any) {
      if (requestId !== userListRequestId.current) return;
      notifyUsersReloadRef.current = false;
      setUsers([]);
      setTotalUsers(0);
      setErrorBanner(userFacingServiceMessage(err?.message, 'Daftar pengguna belum dapat dimuat. Periksa koneksi lalu coba lagi.'));
    } finally {
      if (requestId === userListRequestId.current) setIsLoading(false);
    }
  }, [currentActor, canReadUserDirectory, searchQueryForFetch, roleFilter, statusFilter, page]);

  useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);

  useEffect(() => {
    if (!currentActor || !['Admin', 'SuperAdmin'].includes(currentRole) || !canReadUserUnit) {
      setIsLoadingOrganizationUnits(false);
      return;
    }
    let active = true;
    void (async () => {
      setIsLoadingOrganizationUnits(true);
      setUnitLoadError(null);
      try {
        const token = await getAccessToken();
        const response = await fetch('/api/users/organization-units', {
          headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' },
          cache: 'no-store',
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error('Unit organisasi tidak dapat dimuat.');
        if (active) setOrganizationUnits(Array.isArray(payload.units) ? payload.units : []);
      } catch (loadError) {
        if (active) {
          console.error('Organization units could not be loaded:', loadError);
          setOrganizationUnits([]);
          setUnitLoadError(userFacingServiceMessage(loadError instanceof Error ? loadError.message : '', 'Unit organisasi belum dapat dimuat. Silakan coba lagi.'));
        }
      } finally {
        if (active) setIsLoadingOrganizationUnits(false);
      }
    })();
    return () => { active = false; };
  }, [currentActor, currentRole, canReadUserUnit]);

  useEffect(() => {
    if (!isCreateModalOpen || createRole !== "Walisantri" || !canInviteGuardian || !canReadGuardianLinks) return;
    let cancelled = false;
    setIsLoadingGuardians(true);
    setCreateError(null);
    void (async () => {
      try {
        const token = await getAccessToken();
        const response = await fetch("/api/users/guardian-candidates", {
          headers: { Authorization: "Bearer " + token },
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(payload.error || "Data Wali tidak dapat dimuat.");
        if (!cancelled) {
          setGuardianCandidates(Array.isArray(payload.guardians) ? payload.guardians : []);
          setSelectedGuardianId("");
        }
      } catch (error) {
        if (!cancelled) setCreateError(userFacingServiceMessage(error instanceof Error ? error.message : '', "Data Wali belum dapat dimuat. Silakan coba lagi."));
      } finally {
        if (!cancelled) setIsLoadingGuardians(false);
      }
    })();
    return () => { cancelled = true; };
  }, [isCreateModalOpen, createRole, canInviteGuardian, canReadGuardianLinks]);
  // Open Create Modal
  const handleOpenCreateModal = () => {
    setCreateName('');
    setCreateEmail('');
    setCreateUsername('');
    // If actor is Admin, default role is Ustadz (Admin cannot create Admin/SuperAdmin)
    setCreateRole('Ustadz');
    setCreateOrganizationUnitId('');
    setCreateTempPassword('');
    setCreateLinkedName('');
    setCreateLinkedNis('');
    setSelectedGuardianId('');
    setGuardianCandidates([]);
    setGuardianInviteLink('');
    setInviteLinkCopied(false);
    setCreateError(null);
    setCreateRolePermissionOverrides({});
    generateRandomPassword();
    setIsCreateModalOpen(true);
  };

  // Submit Create User
  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);

    if (createRole === 'Walisantri' && !selectedGuardianId) {
      setCreateError('Pilih data Wali yang telah terhubung ke santri aktif.');
      return;
    }
    if (createRole === 'Walisantri' && (!canInviteGuardian || !canReadGuardianLinks)) {
      setCreateError('Akses undangan Wali tidak diberikan kepada akun ini.');
      return;
    }
    if (!canCreateUser) {
      setCreateError('Akses membuat akun tidak diberikan kepada akun ini.');
      return;
    }
    if (createRole === 'Ustadz' && isLoadingOrganizationUnits) {
      setCreateError('Tunggu sampai daftar unit organisasi selesai dimuat.');
      return;
    }
    if (createRole === 'Ustadz' && (unitLoadError || !createOrganizationUnitId)) {
      setCreateError(unitLoadError || 'Pilih unit organisasi aktif untuk akun Ustadz.');
      return;
    }
    if (createRole !== 'Walisantri' && createTempPassword.length < 12) {
      setCreateError('Kata sandi sementara harus minimal 12 karakter.');
      return;
    }

    // Role privilege check
    if (currentRole === 'Admin' && (createRole === 'SuperAdmin' || createRole === 'Admin')) {
      setCreateError('Admin tidak memiliki wewenang untuk membuat akun Admin atau SuperAdmin.');
      return;
    }

    setIsCreating(true);
    try {
      const token = await getAccessToken();

      const finalPerms = createRole === 'SuperAdmin'
        ? ALL_MODULE_LIST.reduce((acc, m) => ({ ...acc, [m.id]: true }), {})
        : ALL_MODULE_LIST.reduce((acc, m) => ({
          ...acc,
          [m.id]: isModuleAccessible(createRole, m.id, createPermissions),
        }), {} as Record<string, boolean>);
      const finalRolePermissionOverrides = createRole === 'SuperAdmin'
        ? {}
        : getStoredRolePermissionOverrides(createRole, createRolePermissionOverrides);
      if (currentRole === 'Admin' || createRole === 'Walisantri') {
        finalPerms['settings'] = false;
      }

      if (createRole === 'Walisantri') {
        const res = await fetch('/api/users/guardian-invitations', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
          body: JSON.stringify({
            email: createEmail.trim().toLowerCase(),
            guardianId: selectedGuardianId,
            ...(canManageUserAccess ? { modulePermissions: finalPerms, rolePermissionOverrides: finalRolePermissionOverrides } : {}),
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(userFacingServiceMessage(data.error, 'Undangan Wali belum dapat dibuat. Periksa data lalu coba lagi.'));
        if (data.linkedExistingAccount === true) {
          setIsCreateModalOpen(false);
          setActionSuccessMessage('Akun Wali terverifikasi berhasil ditautkan ke data Master Data.');
          setTimeout(() => setActionSuccessMessage(null), 6000);
          setPage(0);
          return;
        }
        setGuardianInviteLink(String(data.inviteUrl || ''));
        setActionSuccessMessage('Undangan Wali telah dibuat. Bagikan tautan aktivasi hanya ke email yang didaftarkan.');
        setTimeout(() => setActionSuccessMessage(null), 6000);
        setPage(0);
        return;
      }

      const payload = {
        name: createName.trim(),
        email: createEmail.trim().toLowerCase(),
        username: createUsername.trim() || undefined,
        role: createRole,
        tempPassword: createTempPassword,
        ...(canManageUserAccess ? { modulePermissions: finalPerms, rolePermissionOverrides: finalRolePermissionOverrides } : {}),
        organizationUnitId: createRole === 'Ustadz' || (createRole === 'Pegawai' && createOrganizationUnitId)
          ? createOrganizationUnitId : undefined,
        linkedSantriName: createLinkedName.trim() || undefined,
        linkedSantriNis: createLinkedNis.trim() || undefined,
      };

      const res = await fetch('/api/users', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(payload)
      });

      const data = await res.json().catch(() => ({}));

      if (res.status === 503) {
        setIsIdentityUnavailable(true);
        throw new Error('Layanan autentikasi belum tersedia. Silakan hubungi administrator pesantren.');
      }

      if (!res.ok) {
        throw new Error(userFacingServiceMessage(data.error, 'Pengguna belum dapat dibuat. Periksa data lalu coba lagi.'));
      }

      setIsCreateModalOpen(false);
      setActionSuccessMessage(`Pengguna "${createName}" berhasil dibuat.`);
      setTimeout(() => setActionSuccessMessage(null), 5000);
      setPage(0);
      void fetchUsers(0);
    } catch (err: any) {
      setCreateError(userFacingServiceMessage(err?.message, 'Pengguna belum dapat dibuat. Periksa data lalu coba lagi.'));
    } finally {
      setIsCreating(false);
    }
  };

  // Open Edit Modal
  const handleOpenEditModal = (targetUser: UserRecord) => {
    setEditingUser(targetUser);
    setEditRole(targetUser.role);
    setEditOrganizationUnitId(targetUser.organizationUnitId || '');
    setEditStatus(targetUser.status === 'active' ? 'active' : 'disabled');
    
    // Set existing permissions or default
    const existingPerms: Record<string, boolean> = {};
    ALL_MODULE_LIST.forEach((m) => {
      existingPerms[m.id] = isModuleAccessible(targetUser.role, m.id, targetUser.modulePermissions);
    });
    setEditPermissions(existingPerms);
    setEditRolePermissionOverrides(getStoredRolePermissionOverrides(targetUser.role, targetUser.modulePermissions));
    setEditError(null);
  };

  // Submit Edit User
  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    setEditError(null);

    const targetRole = canManageUserAccess ? editRole : editingUser.role;
    if (canUpdateUserProfile && canReadUserUnit && targetRole === 'Ustadz' && isLoadingOrganizationUnits) {
      setEditError('Tunggu sampai daftar unit organisasi selesai dimuat.');
      return;
    }
    if (canUpdateUserProfile && canReadUserUnit && targetRole === 'Ustadz' && (unitLoadError || !editOrganizationUnitId)) {
      setEditError(unitLoadError || 'Pilih unit organisasi aktif untuk akun Ustadz.');
      return;
    }

    // Self demote & disable checks
    if (editingUser.uid === currentActor?.uid) {
      if (canChangeUserStatus && editStatus !== 'active') {
        setEditError('Anda tidak dapat menonaktifkan akun Anda sendiri.');
        return;
      }
      if (canManageUserAccess && editRole !== currentRole) {
        setEditError('Anda tidak dapat mengubah peran akun Anda sendiri.');
        return;
      }
    }

    // Admin hierarchy check
    if (currentRole === 'Admin' && canManageUserAccess) {
      if (editingUser.role === 'SuperAdmin' || (editingUser.role === 'Admin' && editingUser.uid !== currentActor?.uid)) {
        setEditError('Admin tidak berwenang mengedit akun SuperAdmin atau Admin lainnya.');
        return;
      }
      if (editRole === 'SuperAdmin' || editRole === 'Admin') {
        setEditError('Hanya SuperAdmin yang dapat mengangkat role Admin atau SuperAdmin.');
        return;
      }
    }

    setIsUpdating(true);
    try {
      const token = await getAccessToken();

      const payload: Record<string, unknown> = {};
      if (canManageUserAccess) {
        const finalPerms = editRole === 'SuperAdmin'
          ? ALL_MODULE_LIST.reduce((acc, m) => ({ ...acc, [m.id]: true }), {})
          : ALL_MODULE_LIST.reduce((acc, m) => ({
            ...acc,
            [m.id]: isModuleAccessible(editRole, m.id, editPermissions),
          }), {} as Record<string, boolean>);
        const finalRolePermissionOverrides = editRole === 'SuperAdmin'
          ? {}
          : getStoredRolePermissionOverrides(editRole, editRolePermissionOverrides);
        if (currentRole === 'Admin') finalPerms['settings'] = false;
        payload.role = editRole;
        payload.modulePermissions = finalPerms;
        payload.rolePermissionOverrides = finalRolePermissionOverrides;
      }
      if (canChangeUserStatus) payload.status = editStatus;
      if (canUpdateUserProfile && canReadUserUnit) {
        payload.organizationUnitId = targetRole === 'Ustadz' || targetRole === 'Pegawai' ? editOrganizationUnitId || null : null;
      }
      if (Object.keys(payload).length === 0) {
        setEditError('Tidak ada perubahan yang diizinkan untuk akun ini.');
        return;
      }

      const res = await fetch(`/api/users/${editingUser.uid}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(payload)
      });

      const data = await res.json().catch(() => ({}));

      if (res.status === 503) {
        throw new Error('Layanan autentikasi belum tersedia. Silakan hubungi administrator pesantren.');
      }

      if (!res.ok) {
        throw new Error(userFacingServiceMessage(data.error, 'Data pengguna belum dapat diperbarui. Periksa isian lalu coba lagi.'));
      }

      setEditingUser(null);
      setActionSuccessMessage(`Pengguna ${editingUser.name ? `"${editingUser.name}"` : ""} berhasil diperbarui.`);
      setTimeout(() => setActionSuccessMessage(null), 5000);
      fetchUsers();
    } catch (err: any) {
      setEditError(userFacingServiceMessage(err?.message, 'Data pengguna belum dapat diperbarui. Periksa isian lalu coba lagi.'));
    } finally {
      setIsUpdating(false);
    }
  };

  // Send Reset Password Email
  const handleResetPassword = async (targetUser: UserRecord) => {
    if (!confirm(`Kirim tautan reset kata sandi ke email ${targetUser.email}?`)) {
      return;
    }

    try {
      const token = await getAccessToken();

      const res = await fetch(`/api/users/${targetUser.uid}/reset-password`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });

      const data = await res.json().catch(() => ({}));

      if (res.status === 503) {
        alert('Layanan autentikasi belum tersedia. Silakan hubungi administrator pesantren.');
        return;
      }

      if (!res.ok) {
        alert(userFacingServiceMessage(data.error, 'Tautan pemulihan kata sandi belum dapat dibuat. Silakan coba lagi.'));
        return;
      }

      setResetFeedback({
        uid: targetUser.uid,
        message: userFacingServiceMessage(data.message, 'Tautan pemulihan kata sandi berhasil disiapkan.'),
        link: data.resetLink,
      });
      setActionSuccessMessage(`Tautan reset kata sandi berhasil dibuat untuk ${targetUser.email}.`);
      setTimeout(() => setActionSuccessMessage(null), 6000);
    } catch (err: any) {
      alert(userFacingServiceMessage(err?.message, 'Tautan pemulihan kata sandi belum dapat dikirim. Silakan coba lagi.'));
    }
  };

  // Toggle active/disable directly
  const handleToggleStatus = async (targetUser: UserRecord) => {
    if (targetUser.uid === currentActor?.uid) {
      alert('Anda tidak dapat menonaktifkan akun Anda sendiri.');
      return;
    }

    if (currentRole === 'Admin' && (targetUser.role === 'SuperAdmin' || targetUser.role === 'Admin')) {
      setErrorBanner('Admin tidak memiliki izin mengubah status SuperAdmin atau sesama Admin.');
      return;
    }

    const nextStatus = targetUser.status === 'active' ? 'disabled' : 'active';
    const confirmText = nextStatus === 'disabled'
      ? `Apakah Anda yakin ingin menonaktifkan akun ${targetUser.name}? Pengguna ini tidak akan dapat masuk ke sistem.`
      : `Aktifkan kembali akun ${targetUser.name}?`;

    if (!confirm(confirmText)) return;

    try {
      const token = await getAccessToken();

      const res = await fetch(`/api/users/${targetUser.uid}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ status: nextStatus })
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorBanner(userFacingServiceMessage(data.error, 'Status pengguna belum dapat diubah. Silakan coba lagi.'));
        return;
      }

      setErrorBanner(null);
      setActionSuccessMessage(
        nextStatus === 'disabled'
          ? `Akun "${targetUser.name}" berhasil dinonaktifkan.`
          : `Akun "${targetUser.name}" berhasil diaktifkan kembali.`,
      );
      setTimeout(() => setActionSuccessMessage(null), 5000);
      fetchUsers();
    } catch (err: any) {
      setErrorBanner(userFacingServiceMessage(err?.message, 'Status pengguna belum dapat diubah. Silakan coba lagi.'));
    }
  };

  const getRoleBadge = (role: UserRole) => {
    switch (role) {
      case 'SuperAdmin':
        return <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-purple-500/10 text-purple-600 dark:text-purple-400 border border-purple-500/20">Super Admin</span>;
      case 'Admin':
        return <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">Admin</span>;
      case 'Ustadz':
        return <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20">Ustadz/Staff</span>;
      case 'Santri':
        return <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">Santri</span>;
      case 'Walisantri':
        return <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-cyan-500/10 text-cyan-600 dark:text-cyan-400 border border-cyan-500/20">Wali Santri</span>;
      default:
        return <span className="px-2 py-0.5 rounded-full text-[11px] bg-slate-500/10 text-slate-400 border border-slate-500/20">{role}</span>;
    }
  };

  if (!canReadUserDirectory) {
    return <section className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-100">
      Akses direktori akun belum diberikan kepada akun ini.
    </section>;
  }

  return (
    <div className="space-y-6">
      {/* Top Banner / Breadcrumb */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-white/10">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="p-1.5 rounded-lg bg-emerald-500/10 text-emerald-500 border border-emerald-500/20">
              <Users className="w-5 h-5" />
            </span>
            <h1 className="text-2xl font-bold text-slate-800 dark:text-white tracking-tight">Users</h1>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-500/10 text-emerald-500 border border-emerald-500/20 flex items-center gap-1.5">
              <Building2 className="w-3 h-3" />
              Pesantren: {currentActor?.tenantName || 'Pesantren aktif'}
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Kelola akun staf, santri, dan wali santri dengan isolasi pesantren dan pembatasan hak akses modul per pengguna.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            onClick={() => {
              notifyUsersReloadRef.current = true;
              void fetchUsers();
            }}
            disabled={isLoading}
            className="px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/5 hover:bg-slate-100 dark:hover:bg-white/10 text-xs font-semibold text-slate-700 dark:text-slate-300 transition-colors flex items-center gap-2"
            title="Muat ulang data"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Segarkan</span>
          </button>

          {canCreateUser && <button
            onClick={handleOpenCreateModal}
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-lg shadow-emerald-900/20 transition-all flex items-center gap-2"
          >
            <UserPlus className="w-4 h-4" />
            <span>Tambah Pengguna</span>
          </button>}
        </div>
      </div>

      {/* Success Notification */}
      <UserAccessMonthlyReview enabled={canManageUserAccess} />
      {actionSuccessMessage && (
        <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-sm flex items-center gap-3 animate-fadeIn">
          <CheckCircle2 className="w-5 h-5 shrink-0 text-emerald-500" />
          <span>{actionSuccessMessage}</span>
        </div>
      )}

      {/* Status layanan pengelolaan akun */}
      {isIdentityUnavailable && (
        <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-800 dark:text-amber-200 text-xs space-y-2">
          <div className="flex items-center gap-2 font-bold text-sm">
            <ServerOff className="w-4 h-4 text-amber-500 shrink-0" />
            <span>
              Layanan pengelolaan akun belum tersedia
            </span>
          </div>
          <p className="leading-relaxed">Layanan pengelolaan akun belum dapat digunakan saat ini. Silakan hubungi administrator pesantren.</p>
        </div>
      )}

      {errorBanner && !isIdentityUnavailable && (
        <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/30 text-red-600 dark:text-red-400 text-sm flex items-center gap-3">
          <AlertCircle className="w-5 h-5 shrink-0" />
          <div className="space-y-0.5">
            <div className="font-semibold">{errorBanner}</div>
          </div>
        </div>
      )}

      {/* Filter & Search Bar */}
      <div className="glass-panel p-4 rounded-2xl border border-slate-200/80 dark:border-white/10 flex flex-col md:flex-row items-center gap-3">
        <div className="relative flex-1 w-full">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => {
              userListRequestId.current += 1;
              setIsLoading(false);
              setUsers([]);
              setTotalUsers(0);
              setSearchQuery(e.target.value);
              setPage(0);
            }}
            placeholder="Cari nama, email, atau username pengguna..."
            aria-describedby="user-directory-search-help"
            className="w-full pl-9 pr-4 py-2 rounded-xl text-xs bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-slate-800 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />
          <p id="user-directory-search-help" aria-live="polite" className="mt-1.5 px-1 text-[11px] text-slate-500 dark:text-slate-400">
            {searchQuery.trim().length > 0 && searchQuery.trim().length < 3
              ? 'Ketik minimal 3 karakter untuk mencari.'
              : 'Pencarian mulai setelah Anda berhenti mengetik.'}
          </p>
        </div>

        <div className="flex items-center gap-2.5 w-full md:w-auto">
          <select
            value={roleFilter}
            onChange={(e) => { setRoleFilter(e.target.value); setPage(0); }}
            className="px-3 py-2 rounded-xl text-xs bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-500"
          >
            <option value="ALL">Semua Peran</option>
            <option value="SuperAdmin">Super Admin</option>
            <option value="Admin">Admin</option>
            <option value="Ustadz">Ustadz/Staff</option>
            <option value="Santri">Santri</option>
            <option value="Walisantri">Wali Santri</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => { setStatusFilter(e.target.value); setPage(0); }}
            className="px-3 py-2 rounded-xl text-xs bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-500"
          >
            <option value="ALL">Semua Status</option>
            <option value="active">Aktif</option>
            <option value="disabled">Dinonaktifkan</option>
          </select>
        </div>
      </div>

      {/* Users Table */}
      <div className="glass-panel rounded-2xl border border-slate-200/80 dark:border-white/10 overflow-hidden shadow-xl">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-white/10 bg-slate-50/50 dark:bg-white/5 text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                <th className="py-3 px-4">Pengguna</th>
                <th className="py-3 px-4">Peran & Hak Akses</th>
                <th className="py-3 px-4">Status & Keamanan</th>
                <th className="py-3 px-4">Modul Aktif</th>
                <th className="py-3 px-4 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-white/5 text-xs text-slate-700 dark:text-slate-300">
              {isLoading ? (
                <tr>
                  <td colSpan={5} className="py-12 text-center text-slate-400">
                    <div className="flex items-center justify-center gap-2">
                      <RefreshCw className="w-4 h-4 animate-spin text-emerald-500" />
                      <span>Memuat data pengguna pesantren...</span>
                    </div>
                  </td>
                </tr>
              ) : users.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-12 text-center text-slate-400">
                    <Users className="w-8 h-8 mx-auto mb-2 opacity-30" />
                    <div>Tidak ada pengguna ditemukan.</div>
                    {isIdentityUnavailable && (
                      <p className="text-[11px] text-amber-500/80 mt-1">
                        Silakan hubungi administrator pesantren untuk mengaktifkan layanan pengelolaan akun.
                      </p>
                    )}
                  </td>
                </tr>
              ) : (
                users.map((item) => {
                  const isCurrentActor = item.uid === currentActor?.uid;
                const canEditUser = canManageUserAccess || canChangeUserStatus || (canUpdateUserProfile && canReadUserUnit);
                  const activeModulesCount = ALL_MODULE_LIST.filter((m) =>
                    isModuleAccessible(item.role, m.id, item.modulePermissions)
                  ).length;

                  return (
                    <tr key={item.uid} className="hover:bg-slate-50/50 dark:hover:bg-white/5 transition-colors">
                      {/* Name & Email */}
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-full bg-gradient-to-tr from-emerald-600 to-slate-700 flex items-center justify-center text-white font-bold text-xs uppercase shadow-sm">
                            {canReadUserIdentity && item.name ? item.name.substring(0, 2) : 'US'}
                          </div>
                          <div>
                            <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                              <span>{canReadUserIdentity ? item.name : 'Pengguna'}</span>
                              {isCurrentActor && (
                                <span className="px-1.5 py-0.2 rounded text-[10px] font-bold bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                                  Akun Anda
                                </span>
                              )}
                            </div>
                            {canReadUserEmail && <div className="text-[11px] text-slate-400 flex items-center gap-1 mt-0.5">
                              <Mail className="w-3 h-3" />
                              <span>{item.email}</span>
                            </div>}
                            {canReadLinkedStudentIdentity && item.linkedSantriName && (
                              <div className="text-[10px] text-cyan-500 mt-0.5">
                                Terhubung Santri: {item.linkedSantriName} {canReadLinkedStudentIdentifiers && item.linkedSantriNis ? `(${item.linkedSantriNis})` : ''}
                              </div>
                            )}
                          </div>
                        </div>
                      </td>

                      {/* Role & Hak Akses */}
                      <td className="py-3.5 px-4">
                        <div>
                          {canReadUserRole ? getRoleBadge(item.role) : <span className="text-slate-400">—</span>}
                          <div className="text-[10px] text-slate-400 mt-1">
                            Pesantren: <span>{item.tenantName || 'Pesantren'}</span>
                          </div>
                          {canReadUserUnit && (item.role === 'Ustadz' || item.role === 'Pegawai') && (
                            <div className="text-[10px] text-slate-400 mt-1">
                              Unit: {organizationUnits.find((unit) => unit.id === item.organizationUnitId)?.name || (item.organizationUnitId ? 'Unit tidak aktif / tidak dimuat' : 'Belum ditugaskan')}
                            </div>
                          )}
                        </div>
                      </td>

                      {/* Status & Password Flag */}
                      <td className="py-3.5 px-4">
                        <div className="space-y-1">
                          {canReadUserStatus && <div className="flex items-center gap-1.5">
                            {item.status === 'active' ? (
                              <>
                                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                                <span className="text-emerald-600 dark:text-emerald-400 font-semibold text-[11px]">Aktif</span>
                              </>
                            ) : item.status === 'unknown' ? <span className="text-slate-400">—</span> : (
                              <>
                                <span className="w-2 h-2 rounded-full bg-slate-400" />
                                <span className="text-slate-400 font-semibold text-[11px]">Dinonaktifkan</span>
                              </>
                            )}
                          </div>}

                          {canReadSecurityStatus && item.mustChangePassword ? (
                            <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 font-medium">
                              <Key className="w-2.5 h-2.5" />
                              <span>Wajib Ganti Password</span>
                            </div>
                          ) : canReadSecurityStatus ? (
                            <div className="text-[10px] text-slate-400">Password telah diatur</div>
                          ) : null}
                        </div>
                      </td>

                      {/* Module Permissions Count */}
                      <td className="py-3.5 px-4">
                        {canReadUserAccess ? <div className="flex items-center gap-1.5">
                          <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
                          <span className="font-semibold text-slate-700 dark:text-slate-200">{activeModulesCount}</span>
                          <span className="text-slate-400 text-[11px]">/ {ALL_MODULE_LIST.length} modul</span>
                        </div> : <span className="text-slate-400">—</span>}
                        {canReadUserRole && item.role === 'SuperAdmin' && (
                          <div className="text-[10px] text-purple-400">Akses Penuh (Tak Terbatas)</div>
                        )}
                      </td>

                      {/* Action Buttons */}
                      <td className="py-3.5 px-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {/* Edit Button */}
                          {canEditUser && <button
                            onClick={() => handleOpenEditModal(item)}
                            disabled={currentRole === 'Admin' && (item.role === 'SuperAdmin' || (item.role === 'Admin' && !isCurrentActor))}
                            className={`p-1.5 rounded-lg border border-slate-200 dark:border-white/10 transition-colors ${
                              currentRole === 'Admin' && (item.role === 'SuperAdmin' || (item.role === 'Admin' && !isCurrentActor))
                                ? 'opacity-30 cursor-not-allowed text-slate-400'
                                : 'hover:bg-slate-100 dark:hover:bg-white/10 text-slate-600 dark:text-slate-300'
                            }`}
                            title={
                              currentRole === 'Admin' && (item.role === 'SuperAdmin' || (item.role === 'Admin' && !isCurrentActor))
                                ? 'Admin tidak berwenang mengedit akun SuperAdmin atau Admin lainnya'
                                : 'Ubah Peran & Hak Akses Modul'
                            }
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>}

                          {/* Reset Password Button */}
                          {canResetUserPassword && <button
                            onClick={() => handleResetPassword(item)}
                            disabled={currentRole === 'Admin' && (item.role === 'SuperAdmin' || (item.role === 'Admin' && !isCurrentActor))}
                            className={`p-1.5 rounded-lg border border-slate-200 dark:border-white/10 transition-colors ${
                              currentRole === 'Admin' && (item.role === 'SuperAdmin' || (item.role === 'Admin' && !isCurrentActor))
                                ? 'opacity-30 cursor-not-allowed text-slate-400'
                                : 'hover:bg-amber-500/10 text-slate-600 dark:text-slate-300 hover:text-amber-500'
                            }`}
                            title={
                              currentRole === 'Admin' && (item.role === 'SuperAdmin' || (item.role === 'Admin' && !isCurrentActor))
                                ? 'Admin tidak berwenang mereset kata sandi akun SuperAdmin atau Admin lainnya'
                                : 'Kirim Tautan Reset Password'
                            }
                          >
                            <Key className="w-3.5 h-3.5" />
                          </button>}

                          {/* Toggle Active/Disabled */}
                          {canChangeUserStatus && <button
                            onClick={() => handleToggleStatus(item)}
                            disabled={isCurrentActor || (currentRole === 'Admin' && (item.role === 'SuperAdmin' || item.role === 'Admin'))}
                            className={`p-1.5 rounded-lg border transition-colors ${
                              isCurrentActor || (currentRole === 'Admin' && (item.role === 'SuperAdmin' || item.role === 'Admin'))
                                ? 'opacity-30 cursor-not-allowed border-slate-200 dark:border-white/5 text-slate-400'
                                : item.status === 'active'
                                  ? 'border-red-500/20 hover:bg-red-500/10 text-red-500'
                                  : 'border-emerald-500/20 hover:bg-emerald-500/10 text-emerald-500'
                            }`}
                            title={
                              isCurrentActor
                                ? 'Tidak dapat menonaktifkan akun sendiri'
                                : currentRole === 'Admin' && (item.role === 'SuperAdmin' || item.role === 'Admin')
                                  ? 'Admin tidak dapat mengubah akun Admin/SuperAdmin'
                                  : item.status === 'active' ? 'Nonaktifkan Akun' : 'Aktifkan Akun'
                            }
                          >
                            {item.status === 'active' ? <UserX className="w-3.5 h-3.5" /> : <UserCheck className="w-3.5 h-3.5 text-emerald-400" />}
                          </button>}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="glass-panel px-4 py-3 rounded-2xl border border-slate-200/80 dark:border-white/10 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-xs">
        <p className="text-slate-500 dark:text-slate-400" aria-live="polite">
          Menampilkan {totalUsers === 0 ? 0 : page * USER_DIRECTORY_PAGE_SIZE + 1}–{Math.min(page * USER_DIRECTORY_PAGE_SIZE + users.length, totalUsers)} dari {totalUsers} pengguna
        </p>
        <div className="flex items-center justify-between sm:justify-end gap-2">
          <button
            type="button"
            onClick={() => setPage((current) => Math.max(0, current - 1))}
            disabled={isLoading || page === 0}
            className="px-3 py-2 rounded-lg border border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            Sebelumnya
          </button>
          <span className="min-w-24 text-center text-slate-500 dark:text-slate-400">
            Halaman {page + 1} dari {Math.max(1, Math.ceil(totalUsers / USER_DIRECTORY_PAGE_SIZE))}
          </span>
          <button
            type="button"
            onClick={() => setPage((current) => current + 1)}
            disabled={isLoading || (page + 1) * USER_DIRECTORY_PAGE_SIZE >= totalUsers}
            className="px-3 py-2 rounded-lg border border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            Berikutnya
          </button>
        </div>
      </div>

      {/* CREATE USER MODAL */}
      {isCreateModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm overflow-y-auto">
          <div className="w-full max-w-2xl bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-white/10 overflow-hidden my-8">
            <div className="p-6 bg-gradient-to-r from-emerald-950 to-slate-900 text-white flex items-center justify-between border-b border-emerald-800/30">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                  <UserPlus className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-base">Tambah Pengguna Baru</h3>
                  <p className="text-xs text-slate-300">
                    Pesantren: <strong>{currentActor?.tenantName || 'Pesantren aktif'}</strong> (diatur otomatis)
                  </p>
                </div>
              </div>
              <button
                onClick={() => setIsCreateModalOpen(false)}
                className="p-1 rounded-lg hover:bg-white/10 text-slate-400 hover:text-white"
              >
                <XCircle className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateSubmit} className="p-6 space-y-4 max-h-[75vh] overflow-y-auto">
              {createError && (
                <div className="p-3 bg-red-500/10 border border-red-500/20 rounded-xl text-xs text-red-600 dark:text-red-400 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{createError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {createRole !== 'Walisantri' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Nama Lengkap <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={createName}
                    onChange={(e) => setCreateName(e.target.value)}
                    required
                    placeholder="Contoh: Ustadz Ahmad Fauzi"
                    className="w-full px-3 py-2 rounded-xl text-xs bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-slate-800 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                )}
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Email Pengguna <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="email"
                    value={createEmail}
                    onChange={(e) => setCreateEmail(e.target.value)}
                    required
                    placeholder="contoh@pesantren.sch.id"
                    className="w-full px-3 py-2 rounded-xl text-xs bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-slate-800 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {canManageUserAccess ? <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Role Akun <span className="text-red-500">*</span>
                  </label>
                  <select
                    value={createRole}
                    onChange={(e) => { setCreateRole(e.target.value as UserRole); setCreateOrganizationUnitId(''); setGuardianInviteLink(''); setCreateError(null); }}
                    className="w-full px-3 py-2 rounded-xl text-xs bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-slate-800 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  >
                    <option value="Ustadz">Ustadz / Tenaga Pengajar</option>
                    <option value="Pegawai">Pegawai / Staf Operasional</option>
                    <option value="Santri">Santri (Siswa)</option>
                    <option value="Walisantri">Wali Santri (Orang Tua)</option>
                    
                    {/* Role Hierarchy: SuperAdmin only can grant SuperAdmin or Admin */}
                    {currentRole === 'SuperAdmin' ? (
                      <>
                        <option value="Admin">Admin Pesantren</option>
                        <option value="SuperAdmin">Super Admin (Akses Global Penuh)</option>
                      </>
                    ) : (
                      <>
                        <option value="Admin" disabled>Admin (Hanya SuperAdmin yang dapat mengangkat)</option>
                        <option value="SuperAdmin" disabled>Super Admin (Hanya SuperAdmin yang dapat mengangkat)</option>
                      </>
                    )}
                  </select>
                  {currentRole === 'Admin' && (
                    <p className="text-[10px] text-amber-500/90 mt-1">
                      Kebijakan keamanan: Admin pesantren dapat membuat akun Ustadz, Pegawai, Santri, dan Wali Santri. Hanya SuperAdmin yang dapat mengangkat Admin atau SuperAdmin.
                    </p>
                  )}
                </div> : <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Role Akun</label>
                  <p className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-slate-300">Ustadz / Tenaga Pengajar — akses bawaan peran</p>
                </div>}

                {createRole !== 'Walisantri' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Username (Opsional)
                  </label>
                  <input
                    type="text"
                    value={createUsername}
                    onChange={(e) => setCreateUsername(e.target.value)}
                    placeholder="Auto dari email jika kosong"
                    className="w-full px-3 py-2 rounded-xl text-xs bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-slate-800 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
                )}
              </div>

              {(createRole === 'Ustadz' || (createRole === 'Pegawai' && canReadUserUnit)) && (
                <div className="p-3.5 bg-emerald-500/5 border border-emerald-500/20 rounded-xl space-y-2">
                  <label htmlFor="create-user-organization-unit" className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                    Unit organisasi penugasan {createRole === 'Ustadz' && <span className="text-red-500">*</span>}
                  </label>
                  <select
                    id="create-user-organization-unit"
                    value={createOrganizationUnitId}
                    onChange={(event) => { setCreateOrganizationUnitId(event.target.value); setCreateError(null); }}
                    required={createRole === 'Ustadz'}
                    disabled={isCreating || isLoadingOrganizationUnits || Boolean(unitLoadError) || organizationUnits.length === 0}
                    className="w-full px-3 py-2 rounded-xl text-xs bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-slate-800 dark:text-white disabled:opacity-60"
                  >
                    <option value="">{isLoadingOrganizationUnits ? 'Memuat unit organisasi…' : 'Pilih unit organisasi aktif'}</option>
                    {organizationUnits.map((unit) => (
                      <option key={unit.id} value={unit.id}>{unit.name} · {unit.code}</option>
                    ))}
                  </select>
                  {unitLoadError ? (
                    <p role="alert" className="text-[10px] text-red-600 dark:text-red-400">{unitLoadError}</p>
                  ) : isLoadingOrganizationUnits ? (
                    <p role="status" className="text-[10px] text-slate-500 dark:text-slate-400">Memuat unit aktif pada pesantren ini…</p>
                  ) : organizationUnits.length === 0 ? (
                    <p className="text-[10px] text-amber-600 dark:text-amber-400">Belum ada unit aktif. Buat unit organisasi pesantren terlebih dahulu sebelum membuat akun Ustadz.</p>
                  ) : (
                    <p className="text-[10px] text-slate-500 dark:text-slate-400">Pengajuan pengeluaran dibatasi pada unit yang ditugaskan.</p>
                  )}
                </div>
              )}

              {createRole !== 'Walisantri' && (
                <>
                  {/* Temporary Password Field */}
              <div className="p-3.5 bg-slate-50 dark:bg-white/5 rounded-xl border border-slate-200 dark:border-white/10 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                    <Key className="w-3.5 h-3.5 text-emerald-500" />
                    <span>Kata Sandi Sementara (One-time Temporary Password, min 12 Karakter)</span>
                  </label>
                  <button
                    type="button"
                    onClick={generateRandomPassword}
                    className="text-[11px] text-emerald-500 hover:text-emerald-400 font-semibold flex items-center gap-1"
                  >
                    <Sparkles className="w-3 h-3" />
                    <span>Buat Acak (16 Karakter)</span>
                  </button>
                </div>

                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={createTempPassword}
                    onChange={(e) => setCreateTempPassword(e.target.value)}
                    required
                    minLength={12}
                    placeholder="Masukkan minimal 12 karakter..."
                    className="w-full px-3 py-2 rounded-lg text-xs bg-white dark:bg-black/30 border border-slate-200 dark:border-white/10 text-slate-800 dark:text-white font-mono pr-10 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                  >
                    {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>

                <p className="text-[10px] text-slate-500 dark:text-slate-400 leading-relaxed">
                  🛡️ <strong>Perlindungan kata sandi:</strong> Pengguna wajib mengganti kata sandi sementara saat pertama kali masuk. Kata sandi tidak disimpan dalam profil pengguna maupun catatan aktivitas.
                </p>
              </div>
                </>
              )}

                            {/* Student accounts link to one verified student; guardian accounts use the canonical guardian relation below. */}
              {createRole === 'Santri' && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-3 bg-cyan-500/5 border border-cyan-500/20 rounded-xl">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      Nama Santri Terhubung
                    </label>
                    <input
                      type="text"
                      value={createLinkedName}
                      onChange={(e) => setCreateLinkedName(e.target.value)}
                      placeholder="Contoh: Muhammad Ali"
                      className="w-full px-3 py-2 rounded-xl text-xs bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-slate-800 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      NIS Santri Terhubung <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={createLinkedNis}
                      onChange={(e) => setCreateLinkedNis(e.target.value.replace(/\D/g, "").slice(0, 10))}
                      required
                      placeholder="Masukkan NIS yang terdaftar"
                      className="w-full px-3 py-2 rounded-xl text-xs bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-slate-800 dark:text-white"
                    />
                    <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">
                      NIS diverifikasi ke data santri aktif pada pesantren ini. Akun Wali hanya dapat ditautkan jika relasi Wali sudah tercatat di Master Data.
                    </p>
                  </div>
                </div>
              )}

              {createRole === 'Walisantri' && (
                <div className="p-3.5 bg-cyan-500/5 border border-cyan-500/20 rounded-xl space-y-2">
                  <label htmlFor="guardian-account-select" className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                    Data Wali pada Master Data <span className="text-red-500">*</span>
                  </label>
                  <select
                    id="guardian-account-select"
                    value={selectedGuardianId}
                    onChange={(event) => setSelectedGuardianId(event.target.value)}
                    required
                    disabled={isLoadingGuardians || guardianCandidates.length === 0}
                    className="w-full px-3 py-2 rounded-xl text-xs bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-slate-800 dark:text-white"
                  >
                    <option value="">{isLoadingGuardians ? 'Memuat data Wali…' : 'Pilih Wali yang terhubung ke santri aktif'}</option>
                    {guardianCandidates.map((guardian) => (
                      <option key={guardian.id} value={guardian.id}>
                        {guardian.name} — {guardian.students.map((student) => student.name + ' (' + student.nis + ')').join(', ')}
                      </option>
                    ))}
                  </select>
                  {guardianCandidates.length === 0 && !isLoadingGuardians ? (
                    <p className="text-[10px] text-amber-600 dark:text-amber-400">
                      Tidak ada Wali aktif tanpa akun. Periksa Master Data dan relasi Wali–santri.
                    </p>
                  ) : (
                    <p className="text-[10px] text-slate-500 dark:text-slate-400">
                      Hak akses santri mengikuti seluruh relasi aktif Wali pada pesantren. Wali membuat kata sandi sendiri melalui tautan aktivasi.
                    </p>
                  )}
                  {guardianInviteLink && (
                    <div className="space-y-2 pt-2 border-t border-cyan-500/20">
                      <label htmlFor="guardian-invite-link" className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                        Tautan aktivasi Wali
                      </label>
                      <div className="flex gap-2">
                        <input
                          id="guardian-invite-link"
                          readOnly
                          value={guardianInviteLink}
                          className="min-w-0 flex-1 px-3 py-2 rounded-lg text-[11px] bg-white dark:bg-black/30 border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-200"
                        />
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await navigator.clipboard.writeText(guardianInviteLink);
                              setInviteLinkCopied(true);
                            } catch {
                              setCreateError('Tautan tidak dapat disalin otomatis. Salin dari kolom tautan.');
                            }
                          }}
                          className="px-3 py-2 rounded-lg bg-cyan-700 hover:bg-cyan-600 text-white text-xs font-semibold"
                        >
                          {inviteLinkCopied ? 'Tersalin' : 'Salin'}
                        </button>
                      </div>
                      <p className="text-[10px] text-amber-600 dark:text-amber-400">
                        Tautan bersifat rahasia dan kedaluwarsa dalam 24 jam. Kirim hanya kepada pemilik email yang didaftarkan.
                      </p>
                    </div>
                  )}
                </div>
              )}
              {/* Module Permissions Checklist */}
              {canManageUserAccess ? <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-emerald-500" />
                    <span>Hak Akses Modul dan Fitur Khusus Pengguna Ini</span>
                  </label>
                  {createRole !== 'SuperAdmin' && (
                    <div className="flex items-center gap-2 text-[11px]">
                      <button
                        type="button"
                        onClick={() => {
                          const all: Record<string, boolean> = {};
                          ALL_MODULE_LIST.forEach((m) => {
                            all[m.id] = isModuleAssignableToRole(createRole, m.id)
                              && !PLATFORM_ONLY_MODULES.includes(m.id)
                              && actorCanGrantModule(currentRole, currentActor?.modulePermissions, m.id);
                          });
                          setCreatePermissions(all);
                        }}
                        className="text-emerald-500 hover:underline"
                      >
                        Pilih Semua {currentRole === 'Admin' ? 'Modul Pesantren' : ''}
                      </button>
                      <span className="text-slate-400">•</span>
                      <button
                        type="button"
                        onClick={() => {
                          const perms: Record<string, boolean> = {};
                          ALL_MODULE_LIST.forEach((m) => {
                            perms[m.id] = isModuleAccessible(createRole, m.id, null)
                              && actorCanGrantModule(currentRole, currentActor?.modulePermissions, m.id);
                          });
                          setCreatePermissions(perms);
                        }}
                        className="text-slate-400 hover:text-slate-200 hover:underline"
                      >
                        Reset ke Default Role
                      </button>
                    </div>
                  )}
                </div>

                <p className="mb-2 text-[11px] leading-4 text-slate-500 dark:text-slate-400">
                  Pilih modul utama, lalu sesuaikan tab, tindakan, dan kelompok data untuk akun ini. Pengguna dengan peran yang sama dapat memiliki akses berbeda. Modul tanpa kontrol rinci mengikuti bawaan peran.
                </p>

                {createRole === 'SuperAdmin' ? (
                  <div className="p-3 bg-purple-500/10 border border-purple-500/20 rounded-xl text-xs text-purple-600 dark:text-purple-300">
                    SuperAdmin otomatis memiliki akses penuh tanpa pembatasan ke seluruh modul sistem.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2 p-3 bg-slate-50 dark:bg-white/5 rounded-xl border border-slate-200 dark:border-white/10 max-h-52 overflow-y-auto">
                    {ALL_MODULE_LIST.map((mod) => {
                      const isPlatformOnly = PLATFORM_ONLY_MODULES.includes(mod.id);
                      const targetRoleCanAccess = isModuleAssignableToRole(createRole, mod.id);
                      const isChecked = isPlatformOnly || !targetRoleCanAccess ? false : !!createPermissions[mod.id];
                      const isLockedForActor = isPlatformOnly
                        || !targetRoleCanAccess
                        || (!actorCanGrantModule(currentRole, currentActor?.modulePermissions, mod.id) && !isChecked);

                      return (
                        <label
                          key={mod.id}
                          className={`flex items-center gap-2 p-2 rounded-lg text-xs border transition-colors ${
                            isLockedForActor
                              ? 'opacity-40 bg-slate-100 dark:bg-white/5 border-slate-200 dark:border-white/5 cursor-not-allowed text-slate-400'
                              : isChecked
                                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-800 dark:text-emerald-300 font-medium cursor-pointer'
                                : 'bg-white dark:bg-black/20 border-slate-200 dark:border-white/5 text-slate-500 hover:border-slate-300 cursor-pointer'
                          }`}
                        >
                          <input
                            type="checkbox"
                            disabled={isLockedForActor}
                            checked={isChecked}
                            onChange={(e) => {
                              if (isLockedForActor) return;
                              setCreatePermissions({ ...createPermissions, [mod.id]: e.target.checked });
                            }}
                            className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 disabled:opacity-50"
                          />
                          <span className="truncate flex-1">{mod.name}</span>
                          {isPlatformOnly && (
                            <span className="text-[9px] px-1.5 py-0.5 rounded bg-purple-500/10 text-purple-500 dark:text-purple-300 border border-purple-500/20 shrink-0 font-medium">
                              Platform
                            </span>
                          )}
                        </label>
                      );
                    })}
                  </div>
                )}
              </div> : <p className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-slate-300">Akses akun baru mengikuti bawaan role Ustadz.</p>}

              {canManageUserAccess && createRole !== 'SuperAdmin' && <RoleFeaturePermissionEditor
                role={createRole}
                modulePermissions={createPermissions}
                overrides={createRolePermissionOverrides}
                actorRole={currentRole || 'Public'}
                actorPermissions={currentActor?.modulePermissions}
                disabled={isCreating}
                onChange={setCreateRolePermissionOverrides}
              />}

              {/* Submit Buttons */}
              <div className="pt-4 flex items-center justify-end gap-3 border-t border-slate-200 dark:border-white/10">
                <button
                  type="button"
                  onClick={() => setIsCreateModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-white/10 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/5 transition-colors"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isCreating}
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors disabled:opacity-50 flex items-center gap-2 shadow-lg shadow-emerald-900/20"
                >
                  {isCreating ? (
                    <>
                      <div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                      <span>Membuat Akun...</span>
                    </>
                  ) : (
                    <>
                      <UserPlus className="w-4 h-4" />
                      <span>{createRole === 'Walisantri' ? (guardianInviteLink ? 'Buat Ulang Undangan' : 'Buat Tautan Aktivasi') : 'Simpan & Buat Pengguna'}</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* EDIT USER MODAL */}
      {editingUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm overflow-y-auto">
          <div className="w-full max-w-2xl bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-white/10 overflow-hidden my-8">
            <div className="p-6 bg-gradient-to-r from-emerald-950 to-slate-900 text-white flex items-center justify-between border-b border-emerald-800/30">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                  <Edit3 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-base">Ubah Pengguna & Hak Akses Modul</h3>
                  <p className="text-xs text-slate-300">
                    {editingUser.name} ({editingUser.email})
                  </p>
                </div>
              </div>
              <button
                onClick={() => setEditingUser(null)}
                className="p-1 rounded-lg hover:bg-white/10 text-slate-400 hover:text-white"
              >
                <XCircle className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleEditSubmit} className="p-6 space-y-4 max-h-[75vh] overflow-y-auto">
              {editError && (
                <div className="p-3 bg-red-500/10 border border-red-500/20 rounded-xl text-xs text-red-600 dark:text-red-400 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{editError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {canManageUserAccess && <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Role Akun
                  </label>
                  <select
                    value={editRole}
                    onChange={(e) => {
                      const nextRole = e.target.value as UserRole;
                      setEditRole(nextRole);
                      setEditOrganizationUnitId(nextRole === editingUser.role ? editingUser.organizationUnitId || '' : '');
                      setEditRolePermissionOverrides(nextRole === editingUser.role
                        ? getStoredRolePermissionOverrides(editingUser.role, editingUser.modulePermissions)
                        : {});
                    }}
                    disabled={editingUser.uid === currentActor?.uid}
                    className="w-full px-3 py-2 rounded-xl text-xs bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-slate-800 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500 disabled:opacity-50"
                  >
                    <option value="Ustadz">Ustadz / Tenaga Pengajar</option>
                    <option value="Pegawai">Pegawai / Staf Operasional</option>
                    <option value="Santri">Santri (Siswa)</option>
                    <option value="Walisantri">Wali Santri (Orang Tua)</option>
                    {currentRole === 'SuperAdmin' ? (
                      <>
                        <option value="Admin">Admin Pesantren</option>
                        <option value="SuperAdmin">Super Admin (Akses Penuh)</option>
                      </>
                    ) : (
                      <>
                        <option value="Admin" disabled>Admin (Hanya SuperAdmin)</option>
                        <option value="SuperAdmin" disabled>Super Admin (Hanya SuperAdmin)</option>
                      </>
                    )}
                  </select>
                  {editingUser.uid === currentActor?.uid && (
                    <p className="text-[10px] text-amber-500 mt-1">Anda tidak dapat mengubah peran akun Anda sendiri.</p>
                  )}
                </div>}

                {canChangeUserStatus && <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Status Akun
                  </label>
                  <select
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value as 'active' | 'disabled')}
                    disabled={editingUser.uid === currentActor?.uid}
                    className="w-full px-3 py-2 rounded-xl text-xs bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-slate-800 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500 disabled:opacity-50"
                  >
                    <option value="active">Aktif</option>
                    <option value="disabled">Dinonaktifkan</option>
                  </select>
                  {editingUser.uid === currentActor?.uid && (
                    <p className="text-[10px] text-amber-500 mt-1">Anda tidak dapat menonaktifkan akun Anda sendiri.</p>
                  )}
                </div>}
              </div>

              {canUpdateUserProfile && canReadUserUnit && (editRole === 'Ustadz' || editRole === 'Pegawai') && (
                <div className="p-3.5 bg-emerald-500/5 border border-emerald-500/20 rounded-xl space-y-2">
                  <label htmlFor="edit-user-organization-unit" className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                    Unit organisasi penugasan {editRole === 'Ustadz' && <span className="text-red-500">*</span>}
                  </label>
                  <select
                    id="edit-user-organization-unit"
                    value={editOrganizationUnitId}
                    onChange={(event) => { setEditOrganizationUnitId(event.target.value); setEditError(null); }}
                    required={editRole === 'Ustadz'}
                    disabled={isUpdating || isLoadingOrganizationUnits || Boolean(unitLoadError) || organizationUnits.length === 0}
                    className="w-full px-3 py-2 rounded-xl text-xs bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-slate-800 dark:text-white disabled:opacity-60"
                  >
                    <option value="">{isLoadingOrganizationUnits ? 'Memuat unit organisasi…' : 'Pilih unit organisasi aktif'}</option>
                    {organizationUnits.map((unit) => (
                      <option key={unit.id} value={unit.id}>{unit.name} · {unit.code}</option>
                    ))}
                  </select>
                  {unitLoadError ? (
                    <p role="alert" className="text-[10px] text-red-600 dark:text-red-400">{unitLoadError}</p>
                  ) : isLoadingOrganizationUnits ? (
                    <p role="status" className="text-[10px] text-slate-500 dark:text-slate-400">Memuat unit aktif pada pesantren ini…</p>
                  ) : organizationUnits.length === 0 ? (
                    <p className="text-[10px] text-amber-600 dark:text-amber-400">Belum ada unit aktif. Buat unit organisasi pesantren terlebih dahulu sebelum menetapkan akun Ustadz.</p>
                  ) : (
                    <p className="text-[10px] text-slate-500 dark:text-slate-400">Keuangan memakai unit ini untuk membatasi pengajuan dan pembacaan pengeluaran.</p>
                  )}
                </div>
              )}

              {/* Module Permissions Grid */}
              {canManageUserAccess ? <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-emerald-500" />
                    <span>Hak Akses Modul dan Fitur Khusus Pengguna Ini</span>
                  </label>
                  {editRole !== 'SuperAdmin' && (
                    <div className="flex items-center gap-2 text-[11px]">
                      <button
                        type="button"
                        onClick={() => {
                          const all: Record<string, boolean> = {};
                          ALL_MODULE_LIST.forEach((m) => {
                            all[m.id] = isModuleAssignableToRole(editRole, m.id)
                              && !PLATFORM_ONLY_MODULES.includes(m.id)
                              && actorCanGrantModule(currentRole, currentActor?.modulePermissions, m.id);
                          });
                          setEditPermissions(all);
                        }}
                        className="text-emerald-500 hover:underline"
                      >
                        Pilih Semua {currentRole === 'Admin' ? 'Modul Pesantren' : ''}
                      </button>
                      <span className="text-slate-400">•</span>
                      <button
                        type="button"
                        onClick={() => {
                          const perms: Record<string, boolean> = {};
                          ALL_MODULE_LIST.forEach((m) => {
                            perms[m.id] = isModuleAccessible(editRole, m.id, null)
                              && actorCanGrantModule(currentRole, currentActor?.modulePermissions, m.id);
                          });
                          setEditPermissions(perms);
                        }}
                        className="text-slate-400 hover:text-slate-200 hover:underline"
                      >
                        Reset ke Default Role
                      </button>
                    </div>
                  )}
                </div>

                <p className="mb-2 text-[11px] leading-4 text-slate-500 dark:text-slate-400">
                  Pilih modul utama, lalu sesuaikan tab, tindakan, dan kelompok data untuk akun ini. Pengguna dengan peran yang sama dapat memiliki akses berbeda. Modul tanpa kontrol rinci mengikuti bawaan peran.
                </p>

                {editRole === 'SuperAdmin' ? (
                  <div className="p-3 bg-purple-500/10 border border-purple-500/20 rounded-xl text-xs text-purple-600 dark:text-purple-300">
                    SuperAdmin memiliki hak akses penuh tanpa batasan. Hak akses modul SuperAdmin tidak dapat dikurangi.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2 p-3 bg-slate-50 dark:bg-white/5 rounded-xl border border-slate-200 dark:border-white/10 max-h-56 overflow-y-auto">
                    {ALL_MODULE_LIST.map((mod) => {
                      const isPlatformOnly = PLATFORM_ONLY_MODULES.includes(mod.id);
                      const targetRoleCanAccess = isModuleAssignableToRole(editRole, mod.id);
                      const isChecked = isPlatformOnly || !targetRoleCanAccess ? false : !!editPermissions[mod.id];
                      const isLockedForActor = isPlatformOnly
                        || !targetRoleCanAccess
                        || (!actorCanGrantModule(currentRole, currentActor?.modulePermissions, mod.id) && !isChecked);

                      return (
                        <label
                          key={mod.id}
                          className={`flex items-center gap-2 p-2 rounded-lg text-xs border transition-colors ${
                            isLockedForActor
                              ? 'opacity-40 bg-slate-100 dark:bg-white/5 border-slate-200 dark:border-white/5 cursor-not-allowed text-slate-400'
                              : isChecked
                                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-800 dark:text-emerald-300 font-medium cursor-pointer'
                                : 'bg-white dark:bg-black/20 border-slate-200 dark:border-white/5 text-slate-500 hover:border-slate-300 cursor-pointer'
                          }`}
                        >
                          <input
                            type="checkbox"
                            disabled={isLockedForActor}
                            checked={isChecked}
                            onChange={(e) => {
                              if (isLockedForActor) return;
                              if (e.target.checked && !actorCanGrantModule(currentRole, currentActor?.modulePermissions, mod.id)) return;
                              setEditPermissions({ ...editPermissions, [mod.id]: e.target.checked });
                            }}
                            className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 disabled:opacity-50"
                          />
                          <span className="truncate flex-1">{mod.name}</span>
                          {isPlatformOnly && (
                            <span className="text-[9px] px-1.5 py-0.5 rounded bg-purple-500/10 text-purple-500 dark:text-purple-300 border border-purple-500/20 shrink-0 font-medium">
                              Platform
                            </span>
                          )}
                        </label>
                      );
                    })}
                  </div>
                )}
              </div> : <p className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-slate-300">Izin role dan modul tidak dapat diubah oleh akun ini.</p>}

              {canManageUserAccess && editRole !== 'SuperAdmin' && <RoleFeaturePermissionEditor
                role={editRole}
                modulePermissions={editPermissions}
                overrides={editRolePermissionOverrides}
                actorRole={currentRole || 'Public'}
                actorPermissions={currentActor?.modulePermissions}
                disabled={isUpdating || editingUser.uid === currentActor?.uid}
                onChange={setEditRolePermissionOverrides}
              />}

              {/* Submit Buttons */}
              <div className="pt-4 flex items-center justify-end gap-3 border-t border-slate-200 dark:border-white/10">
                <button
                  type="button"
                  onClick={() => setEditingUser(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-white/10 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/5 transition-colors"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isUpdating}
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors disabled:opacity-50 flex items-center gap-2 shadow-lg shadow-emerald-900/20"
                >
                  {isUpdating ? (
                    <>
                      <div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                      <span>Menyimpan Perubahan...</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Simpan Perubahan</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* RESET PASSWORD LINK FEEDBACK MODAL */}
      {resetFeedback && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-emerald-500/30 overflow-hidden">
            <div className="p-5 bg-gradient-to-r from-emerald-950 to-slate-900 text-white flex items-center justify-between border-b border-emerald-800/30">
              <div className="flex items-center gap-2.5">
                <Key className="w-5 h-5 text-emerald-400" />
                <h3 className="font-bold text-sm">Tautan Reset Password</h3>
              </div>
              <button
                onClick={() => setResetFeedback(null)}
                className="p-1 rounded-lg hover:bg-white/10 text-slate-400 hover:text-white"
              >
                <XCircle className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                {resetFeedback.message}
              </p>

              {resetFeedback.link && (
                <div className="space-y-1.5">
                  <label className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    Tautan Reset Langsung (Dapat disalin ke pengguna):
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      readOnly
                      value={resetFeedback.link}
                      className="w-full px-3 py-1.5 rounded-lg text-xs bg-slate-50 dark:bg-black/30 border border-slate-200 dark:border-white/10 text-slate-800 dark:text-white font-mono"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(resetFeedback.link!);
                        alert('Tautan disalin ke papan klip!');
                      }}
                      className="p-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white shrink-0"
                      title="Salin Tautan"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}

              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => setResetFeedback(null)}
                  className="w-full py-2 bg-slate-100 dark:bg-white/10 hover:bg-slate-200 dark:hover:bg-white/15 text-slate-800 dark:text-white rounded-xl text-xs font-semibold transition-colors"
                >
                  Tutup
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
