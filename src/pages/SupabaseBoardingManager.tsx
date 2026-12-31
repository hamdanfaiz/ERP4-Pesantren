import { publicRuntimeConfigValue } from "../runtimeConfig";
import React, { useEffect, useState } from "react";
import { BedDouble, CalendarCheck, ClipboardList, DoorOpen, LockKeyhole, ShieldAlert, UserRoundCog, Wrench } from "lucide-react";
import { SupabaseBoardingDisciplineManager } from "./SupabaseBoardingDisciplineManager";
import { SupabaseBoardingVisitsManager } from "./SupabaseBoardingVisitsManager";
import { SupabaseBoardingPermitsManager } from "./SupabaseBoardingPermitsManager";
import { SupabaseBoardingAttendanceManager } from "./SupabaseBoardingAttendanceManager";
import { SupabaseBoardingGateEventsManager } from "./SupabaseBoardingGateEventsManager";
import { SupabaseBoardingAssignmentsManager } from "./SupabaseBoardingAssignmentsManager";
import { SupabaseBoardingFacilityOpsManager } from "./SupabaseBoardingFacilityOpsManager";
import { SupabaseBoardingCounselingManager } from "./SupabaseBoardingCounselingManager";
import { SupabaseBoardingCounselingConsentInbox } from "./SupabaseBoardingCounselingConsentInbox";
import { SupabaseBoardingRoomsManager } from "./SupabaseBoardingRoomsManager";
import { ERPSectionNavigation, groupERPSections } from "../components/ERPSectionNavigation";
import { useAuth } from "../contexts/AuthContext";
import { isRolePermissionAllowed } from "../rbac";

const BOARDING_ENABLED = publicRuntimeConfigValue("VITE_SUPABASE_BOARDING_RUNTIME_ENABLED") === "true";
const PERMITS_ENABLED = publicRuntimeConfigValue("VITE_SUPABASE_BOARDING_PERMITS_RUNTIME_ENABLED") === "true";
const DISCIPLINE_ENABLED = publicRuntimeConfigValue("VITE_SUPABASE_BOARDING_DISCIPLINE_RUNTIME_ENABLED") === "true";
const COUNSELING_ENABLED = publicRuntimeConfigValue("VITE_SUPABASE_BOARDING_COUNSELING_RUNTIME_ENABLED") === "true";
const ATTENDANCE_ENABLED = publicRuntimeConfigValue("VITE_SUPABASE_BOARDING_ATTENDANCE_RUNTIME_ENABLED") === "true";
const ASSIGNMENTS_ENABLED = publicRuntimeConfigValue("VITE_SUPABASE_BOARDING_ASSIGNMENTS_RUNTIME_ENABLED") === "true";
const FACILITY_OPS_ENABLED = publicRuntimeConfigValue("VITE_SUPABASE_BOARDING_FACILITY_OPS_RUNTIME_ENABLED") === "true";
type Section = "rooms" | "permits" | "visits" | "discipline" | "counseling" | "counseling-consent" | "attendance" | "gate-events" | "assignments" | "facility-ops";

export function SupabaseBoardingManager({ counselingConsentNavigationKey = 0 }: { counselingConsentNavigationKey?: number }) {
  const { role, user } = useAuth();
  const sections = [
    { id: "rooms" as const, label: "Penempatan Kamar", icon: <BedDouble className="h-4 w-4" />, enabled: BOARDING_ENABLED },
    { id: "permits" as const, label: "Perizinan", icon: <ClipboardList className="h-4 w-4" />, enabled: PERMITS_ENABLED },
    { id: "visits" as const, label: "Kunjungan Wali", icon: <ClipboardList className="h-4 w-4" />, enabled: PERMITS_ENABLED },
    { id: "discipline" as const, label: "Kedisiplinan", icon: <ShieldAlert className="h-4 w-4" />, enabled: DISCIPLINE_ENABLED },
    ...(COUNSELING_ENABLED ? [{ id: "counseling" as const, label: "Konseling", icon: <LockKeyhole className="h-4 w-4" />, enabled: true }] : []),
    ...(COUNSELING_ENABLED ? [{ id: "counseling-consent" as const, label: "Persetujuan Konseling", icon: <LockKeyhole className="h-4 w-4" />, enabled: true }] : []),
    { id: "attendance" as const, label: "Kehadiran", icon: <CalendarCheck className="h-4 w-4" />, enabled: ATTENDANCE_ENABLED },
    { id: "gate-events" as const, label: "Log Gerbang", icon: <DoorOpen className="h-4 w-4" />, enabled: ATTENDANCE_ENABLED },
    { id: "assignments" as const, label: "Penugasan", icon: <UserRoundCog className="h-4 w-4" />, enabled: ASSIGNMENTS_ENABLED },
    { id: "facility-ops" as const, label: "Fasilitas", icon: <Wrench className="h-4 w-4" />, enabled: FACILITY_OPS_ENABLED },
  ];
  const visibleSections = sections.filter((item) => isRolePermissionAllowed(
    role, `boarding.tab.${item.id}`, user?.modulePermissions,
  ));
  const [section, setSection] = useState<Section | null>(null);
  const selected = visibleSections.find((item) => item.id === section)
    || visibleSections.find((item) => item.enabled)
    || visibleSections[0];
  useEffect(() => {
    if (selected && selected.id !== section) setSection(selected.id);
  }, [selected?.id, section]);
  useEffect(() => {
    if (counselingConsentNavigationKey > 0) setSection("counseling-consent");
  }, [counselingConsentNavigationKey]);
  const tabs = visibleSections;
  if (!selected) return <section role="status" className="erp-boarding-theme rounded-xl border border-slate-200 p-6 text-sm text-slate-600 dark:border-white/10 dark:text-slate-300">Tidak ada bagian Asrama yang tersedia untuk akun ini.</section>;
  return <div className="erp-boarding-theme space-y-5">
    <header><h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">Boarding</h1>
      <p className="mt-1 text-sm text-slate-500">Kelola penempatan dan kegiatan asrama.</p></header>
    <ERPSectionNavigation label="Bagian Asrama" value={selected.id} onChange={(id) => setSection(id as Section)}
      items={groupERPSections(tabs, { "Pengelolaan Santri": ["rooms", "permits", "visits", "discipline", "counseling", "counseling-consent"],
        "Operasional": ["attendance", "gate-events", "assignments", "facility-ops"] })}>
    {!selected.enabled ? <UnavailableSection label={selected.label} />
      : selected.id === "rooms" ? <SupabaseBoardingRoomsManager key={`${role}:${user?.uid || ""}`} />
      : selected.id === "visits" ? <SupabaseBoardingVisitsManager key={role + ":" + (user?.uid || "")} />
      : selected.id === "permits" ? <SupabaseBoardingPermitsManager key={`${role}:${user?.uid || ""}`} />
      : selected.id === "discipline" ? <SupabaseBoardingDisciplineManager key={`${role}:${user?.uid || ""}`} />
      : selected.id === "counseling" ? <SupabaseBoardingCounselingManager key={`${role}:${user?.uid || ""}`} />
      : selected.id === "counseling-consent" ? <SupabaseBoardingCounselingConsentInbox key={`${role}:${user?.uid || ""}`} />
        : selected.id === "attendance" ? <SupabaseBoardingAttendanceManager key={`${role}:${user?.uid || ""}`} />
          : selected.id === "gate-events" ? <SupabaseBoardingGateEventsManager key={`${role}:${user?.uid || ""}`} />
          : selected.id === "assignments" ? <SupabaseBoardingAssignmentsManager key={`${role}:${user?.uid || ""}`} />
            : <SupabaseBoardingFacilityOpsManager key={`${role}:${user?.uid || ""}`} />}
    </ERPSectionNavigation>
  </div>;
}

function UnavailableSection({ label }: { label: string }) {
  return <section role="status" className="mx-auto max-w-3xl rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-950 dark:border-amber-400/20 dark:bg-amber-400/10 dark:text-amber-100">
    <h2 className="font-semibold">{label} belum tersedia</h2>
    <p className="mt-2 leading-6">Fitur ini belum tersedia saat ini.</p>
  </section>;
}
