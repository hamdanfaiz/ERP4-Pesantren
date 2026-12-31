export type IntelligenceTab = "executive" | "predictive" | "tahfidz-ai" | "warehouse" | "knowledge";

export const INTELLIGENCE_TABS: Array<{ id: IntelligenceTab; label: string }> = [
  { id: "executive", label: "Ringkasan Eksekutif" },
  { id: "predictive", label: "Tren Keuangan" },
  { id: "tahfidz-ai", label: "Capaian Tahfidz" },
  { id: "warehouse", label: "Kualitas Data" },
  { id: "knowledge", label: "Pencarian Dokumen" },
];

export const INTELLIGENCE_TAB_GROUPS: Record<string, readonly string[]> = {
  "Ringkasan": ["executive"],
  "Analisis": ["predictive", "tahfidz-ai"],
  "Data & Dokumen": ["warehouse", "knowledge"],
};
