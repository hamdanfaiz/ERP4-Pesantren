import { lazy, Suspense } from "react";

const Fleet = lazy(() => import("./SupabaseGeneralAffairManager").then(module => ({ default: module.GaFleetWorkspace })));

export function GaFleetPage() {
  return <Suspense fallback={<p role="status">Memuat transportasi dan logistik…</p>}><Fleet /></Suspense>;
}
