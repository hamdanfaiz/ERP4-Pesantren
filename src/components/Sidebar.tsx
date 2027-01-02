import React, { useEffect, useState } from "react";
import { Building2, LayoutDashboard, Users, FileText, BookOpen, Home, Wallet, MessageSquare,
  Settings, BrainCircuit, GraduationCap, Stethoscope, Store, Briefcase, FileBox, Library,
  HeartHandshake, Shirt, PieChart, ShieldCheck, MonitorPlay, ShoppingBag, Gift, LockKeyhole,
  Wrench, Coffee, PanelLeftClose, PanelLeftOpen, ChevronDown, X } from "lucide-react";
import { cn } from "../lib/utils";
import { ModuleId } from "../types";
import { useAuth } from "../contexts/AuthContext";
import { ROLE_MODULES } from "../rbac";
import { canOpenKitchen, canOpenFleet, canOpenCounseling, type SidebarTarget } from "../lib/gaNavigation";
import { Truck } from "lucide-react";
import { useSystemSettings } from "../hooks/useSystemSettings";

export const MENU_GROUPS = [
  { label: "Core Modul", items: [
    { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
    { id: "master-data", label: "Master Data", icon: Users },
    { id: "users", label: "Users", icon: ShieldCheck },
    { id: "settings", label: "Pengaturan", icon: Settings },
  ] },
  { label: "Academic & Boarding", items: [
    { id: "ppdb", label: "PPDB", icon: FileText },
    { id: "cbt", label: "CBT", icon: MonitorPlay },
    { id: "tahfidz", label: "Tahfidz", icon: BookOpen },
    { id: "boarding", label: "Boarding", icon: Home },
    { id: "counseling", label: "Pendampingan & Konseling", icon: LockKeyhole },
    { id: "academic", label: "Academic", icon: GraduationCap },
    { id: "lms", label: "LMS", icon: MonitorPlay },
    { id: "library", label: "Library", icon: Library },
  ] },
  { label: "Operations", items: [
    { id: "finance", label: "Finance", icon: Wallet },
    { id: "erp", label: "Accounting", icon: PieChart },
    { id: "communication", label: "Communications", icon: MessageSquare },
    { id: "healthcare", label: "Clinic", icon: Stethoscope },
    { id: "cooperative", label: "Canteen", icon: Store },
    { id: "laundry", label: "Laundry", icon: Shirt },
    { id: "ga-kitchen", label: "Kitchen", icon: Coffee },
    { id: "ga-fleet", label: "Fleet & Logistics", icon: Truck },
  ] },
  { label: "Resource Management", items: [
    { id: "enterprise", label: "Multi-unit", icon: Building2 },
    { id: "hris", label: "HCM", icon: Briefcase },
    { id: "ga", label: "Facilities", icon: Wrench },
    { id: "document", label: "E-Document", icon: FileBox },
  ] },
  { label: "Relation & Ecosystem", items: [
    { id: "alumni", label: "Alumni", icon: GraduationCap },
    { id: "crm", label: "Donor", icon: HeartHandshake },
    { id: "donation", label: "ZIZWAF", icon: Gift },
    { id: "marketplace", label: "Marketplace", icon: ShoppingBag },
  ] },
  { label: "Analytics", items: [
    { id: "intelligence", label: "Research Center", icon: BrainCircuit },
  ] },
] satisfies Array<{ label: string; items: Array<{ id: SidebarTarget; label: string; icon: typeof Users }> }>;

const preference = "erp4.sidebar.collapsed";
function initialCollapsed() {
  try { return window.localStorage.getItem(preference) === "true"; } catch { return false; }
}

interface SidebarProps {
  activeModule: SidebarTarget;
  onNavigate: (mod: SidebarTarget) => void;
  branding?: { logoUrl?: string; schoolName?: string };
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export function Sidebar({ activeModule, onNavigate, branding, mobileOpen, onCloseMobile }: SidebarProps) {
  const { user, role } = useAuth();
  const { getUserAllowedModules } = useSystemSettings();
  const allowed = getUserAllowedModules(user, role);
  const [collapsed, setCollapsed] = useState(initialCollapsed);
  const [closedGroups, setClosedGroups] = useState<string[]>([]);
  const denied = role === "Admin" ? ROLE_MODULES.Admin.filter(id => user?.modulePermissions?.[id] === false) : [];
  const labels = new Map(MENU_GROUPS.flatMap(g => g.items.map(i => [i.id, i.label] as const)));
  useEffect(() => { try { window.localStorage.setItem(preference, String(collapsed)); } catch { /* storage may be unavailable */ } }, [collapsed]);
  useEffect(() => {
    if (!mobileOpen) return;
    const handleKey = (event: KeyboardEvent) => { if (event.key === "Escape") onCloseMobile(); };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [mobileOpen, onCloseMobile]);

  return <div className={cn("erp-sidebar-slot print:hidden", collapsed && "is-collapsed", mobileOpen && "is-mobile-open")}>
    {mobileOpen && <button className="erp-sidebar-backdrop" aria-label="Tutup navigasi" onClick={onCloseMobile} />}
    <aside id="erp-sidebar" className="erp-sidebar-panel" aria-label="Navigasi utama">
      <div className="erp-sidebar-brand">
        <div className="erp-sidebar-mark">{branding?.logoUrl ? <img src={branding.logoUrl} alt="" /> : "P"}</div>
        <div className="erp-sidebar-brand-text"><strong>{branding?.schoolName || "ERP4 Pesantren"}</strong><span>Enterprise workspace</span></div>
        <button className="erp-sidebar-toggle" type="button" onClick={() => setCollapsed(v => !v)}
          aria-label={collapsed ? "Perluas sidebar" : "Ciutkan sidebar"} title={collapsed ? "Perluas sidebar" : "Ciutkan sidebar"}>
          {collapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
        </button>
        <button className="erp-mobile-close" type="button" onClick={onCloseMobile} aria-label="Tutup navigasi"><X size={18} /></button>
      </div>
      <nav className="erp-sidebar-nav" aria-label="Modul ERP4">
        {MENU_GROUPS.map(group => {
          const items = group.items.filter(item => item.id === "ga-kitchen"
            ? allowed.includes("ga") && canOpenKitchen(role, user?.modulePermissions)
            : item.id === "ga-fleet" ? allowed.includes("ga") && canOpenFleet(role, user?.modulePermissions)
            : item.id === "counseling" ? allowed.includes("counseling") && canOpenCounseling(role, user?.modulePermissions)
            : allowed.includes(item.id));
          if (!items.length) return null;
          const closed = closedGroups.includes(group.label);
          return <section key={group.label} className="erp-sidebar-group">
            <button type="button" className="erp-sidebar-group-title" aria-expanded={!closed}
              onClick={() => setClosedGroups(old => old.includes(group.label) ? old.filter(g => g !== group.label) : [...old, group.label])}>
              <span>{group.label}</span><ChevronDown size={14} className={closed ? "is-closed" : ""} />
            </button>
            <div className={cn("erp-sidebar-items", closed && "is-group-closed")}>
              {items.map(({ id, label, icon: Icon }) => <button key={id} type="button" title={label} aria-label={label}
                aria-current={activeModule === id ? "page" : undefined}
                className={cn("erp-sidebar-item", activeModule === id && "is-active")}
                onClick={() => { onNavigate(id); onCloseMobile(); }}>
                <Icon size={19} aria-hidden="true" /><span>{label}</span>
              </button>)}
            </div>
          </section>;
        })}
        {denied.length > 0 && <details className="erp-sidebar-denied"><summary>{denied.length} modul dibatasi</summary>
          <ul>{denied.map(id => <li key={id}>{labels.get(id) || id}</li>)}</ul>
        </details>}
      </nav>
    </aside>
  </div>;
}
