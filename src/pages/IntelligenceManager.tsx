import { useState } from "react";
import { BrainCircuit } from "lucide-react";
import { ERPFeatureStatus, ERPPageContainer } from "../components/ERPDesignSystem";
import { ERPSectionNavigation } from "../components/ERPSectionNavigation";

type InsightSection = {
  id: string;
  label: string;
  group: string;
  title: string;
  status: string;
  description: string;
};

const INSIGHT_SECTIONS: InsightSection[] = [
  {
    id: "executive",
    label: "Ringkasan eksekutif",
    group: "Ringkasan",
    title: "Analisis lintas modul",
    status: "Sebagian tersedia",
    description: "Ringkasan operasional tersedia pada Dashboard utama. Analisis gabungan akademik, keuangan, dan asrama belum tersedia.",
  },
  {
    id: "predictive",
    label: "Analisis prediktif",
    group: "Analisis",
    title: "Prediksi dan rekomendasi",
    status: "Belum tersedia",
    description: "Prediksi penerimaan santri, risiko tunggakan, dan rekomendasi operasional belum tersedia. Gunakan laporan dari modul terkait untuk melihat kondisi aktual.",
  },
  {
    id: "tahfidz-ai",
    label: "Analitik Tahfidz",
    group: "Analisis",
    title: "Analisis hafalan otomatis",
    status: "Sebagian tersedia",
    description: "Target, setoran, pencapaian, dan peringkat tersedia di modul Tahfidz. Penilaian bacaan otomatis dan prediksi capaian belum tersedia.",
  },
  {
    id: "data-warehouse",
    label: "Laporan lintas modul",
    group: "Data & Dokumen",
    title: "Analisis data gabungan",
    status: "Belum tersedia",
    description: "Gudang data untuk analisis gabungan lintas modul belum tersedia. Laporan operasional dan keuangan tetap dapat dilihat pada modul masing-masing.",
  },
  {
    id: "knowledge",
    label: "Pencarian dokumen",
    group: "Data & Dokumen",
    title: "Pencarian dokumen cerdas",
    status: "Belum tersedia",
    description: "Pencarian dokumen berbasis pertanyaan belum tersedia. Pengelolaan dan pencarian arsip yang sudah didukung tetap tersedia di modul Dokumen Digital.",
  },
];

export function IntelligenceManager() {
  const [activeTab, setActiveTab] = useState(INSIGHT_SECTIONS[0].id);
  const activeSection = INSIGHT_SECTIONS.find((section) => section.id === activeTab) || INSIGHT_SECTIONS[0];

  return (
    <ERPPageContainer className="space-y-5 pb-12">
      <header className="space-y-2">
        <div className="flex items-center gap-3">
          <BrainCircuit className="h-7 w-7 text-emerald-500" aria-hidden="true" />
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">Pusat Analitik Eksekutif</h1>
        </div>
        <p className="max-w-3xl text-sm leading-6 text-slate-600 dark:text-slate-300">
          Lihat ketersediaan analisis dan gunakan laporan dari modul sumber untuk memeriksa data operasional.
        </p>
      </header>

      <ERPSectionNavigation
        label="Bagian Pusat Analitik"
        items={INSIGHT_SECTIONS}
        value={activeSection.id}
        onChange={setActiveTab}
      >
        <ERPFeatureStatus
          title={activeSection.title}
          status={activeSection.status}
          description={activeSection.description}
        />
      </ERPSectionNavigation>
    </ERPPageContainer>
  );
}
