import React, { useState } from "react";
import { Wifi, WifiOff, Loader2 } from "lucide-react";
import { useConnectionStatus } from "../contexts/ConnectionContext";

export function ConnectionIndicator() {
  const status = useConnectionStatus();
  const [open, setOpen] = useState(false);
  const label = status === "online" ? "Terhubung" : status === "offline" ? "Tidak terhubung" : "Memeriksa koneksi";
  const Icon = status === "online" ? Wifi : status === "offline" ? WifiOff : Loader2;
  return <div className="erp-connection-indicator">
    <button type="button" className={`erp-connection-button is-${status}`} aria-expanded={open}
      aria-label={label} title={label} onClick={() => setOpen(v => !v)}>
      <Icon size={19} aria-hidden="true" />
    </button>
    {open && <div className="erp-connection-popover" role="status">
      <strong>{label}</strong>
      <p>{status === "online" ? "Data dapat disinkronkan ke layanan."
        : status === "offline" ? "Layanan tidak terjangkau. Catatan yang didukung disimpan di perangkat dan dikirim saat koneksi pulih."
          : "Sedang memeriksa layanan."}</p>
      <button type="button" onClick={() => setOpen(false)}>Tutup</button>
    </div>}
  </div>;
}
