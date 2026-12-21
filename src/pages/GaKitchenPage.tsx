import { lazy, Suspense } from "react";
import { useAuth } from "../contexts/AuthContext";
import { canOpenKitchen } from "../lib/gaNavigation";

const Kitchen = lazy(() => import("../components/GaKitchenWorkspace").then(module => ({ default: module.GaKitchenWorkspace })));

export function GaKitchenPage() {
  const { role, user } = useAuth();
  if (!canOpenKitchen(role, user?.modulePermissions)) return <p role="alert">Akses Dapur & Katering dibatasi.</p>;
  return <section className="mx-auto max-w-7xl space-y-6">
    <header className="border-b border-slate-200 pb-5 dark:border-slate-800">
      <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">Dapur & Katering</h1>
      <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Rencanakan menu, kelola resep, dan catat pemakaian bahan.</p>
    </header>
    <Suspense fallback={<p role="status">Memuat dapur…</p>}><Kitchen /></Suspense>
  </section>;
}
