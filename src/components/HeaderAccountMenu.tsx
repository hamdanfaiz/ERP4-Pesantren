import React, { useEffect, useRef, useState } from "react";
import { ChevronDown, LogOut, User } from "lucide-react";
import { useAuth } from "../contexts/AuthContext";

export function HeaderAccountMenu() {
  const { user, role, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const roleLabel = ({ SuperAdmin: "Superadmin Yayasan", Admin: "Administrator", Ustadz: "Ustadz", Pegawai: "Pegawai", Santri: "Santri", Walisantri: "Wali Santri" } as Record<string, string>)[role] || role;
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    const key = (event: KeyboardEvent) => { if (event.key === "Escape") { setOpen(false); trigger.current?.focus(); } };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("pointerdown", outside); document.removeEventListener("keydown", key); };
  }, [open]);
  return <div className="erp-account-menu" ref={root}>
    <button ref={trigger} type="button" className="erp-account-trigger" aria-expanded={open} aria-controls="erp-account-details"
      aria-label="Detail akun pengguna" onClick={() => setOpen(v => !v)}>
      <span className="erp-account-icon"><User size={19} /></span>
      <span className="erp-account-name"><strong>{user?.name || user?.email || "Pengguna"}</strong><small>{roleLabel}</small></span>
      <ChevronDown size={15} aria-hidden="true" />
    </button>
    {open && <div id="erp-account-details" className="erp-account-popover">
      <strong>{user?.name || "Pengguna"}</strong>
      {user?.email && <span>{user.email}</span>}
      <span>{roleLabel}</span>
      {user?.tenantName && <span>{user.tenantName}</span>}
      <button type="button" onClick={() => { setOpen(false); void logout(); }}><LogOut size={16} /> Keluar dari sistem</button>
    </div>}
  </div>;
}
