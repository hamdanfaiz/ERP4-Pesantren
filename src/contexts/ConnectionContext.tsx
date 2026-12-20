import React, { createContext, useContext, useEffect, useState } from "react";
import { recordServiceStatus } from "../lib/serviceConnection";

export type ConnectionStatus = "checking" | "online" | "offline";
const ConnectionContext = createContext<ConnectionStatus>("checking");
export function useConnectionStatus() { return useContext(ConnectionContext); }

export function ConnectionProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<ConnectionStatus>("checking");
  useEffect(() => {
    let disposed = false, current: AbortController | undefined;
    const publish = (next: ConnectionStatus) => { recordServiceStatus(next); setStatus(next); };
    const check = async () => {
      current?.abort();
      if (!navigator.onLine) { publish("offline"); return; }
      const controller = new AbortController();
      current = controller;
      const timeout = window.setTimeout(() => controller.abort(), 5000);
      try {
        const response = await fetch("/health/ready", { cache: "no-store", signal: controller.signal });
        const body = response.ok ? await response.json() : null;
        if (!disposed && current === controller) publish(body?.status === "ready" ? "online" : "offline");
      } catch {
        if (!disposed && current === controller) publish("offline");
      } finally { window.clearTimeout(timeout); }
    };
    const offline = () => { current?.abort(); current = undefined; publish("offline"); };
    const online = () => { publish("checking"); void check(); };
    void check();
    const interval = window.setInterval(() => void check(), 15000);
    window.addEventListener("online", online);
    window.addEventListener("offline", offline);
    return () => { disposed = true; current?.abort(); window.clearInterval(interval);
      window.removeEventListener("online", online); window.removeEventListener("offline", offline); };
  }, []);
  return <ConnectionContext.Provider value={status}>{children}</ConnectionContext.Provider>;
}
