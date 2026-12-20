import React, { useState } from "react";
import { Download, FileSpreadsheet, Upload, X } from "lucide-react";
import { downloadMasterDataTemplate, type TransferDataset } from "../utils/masterDataTemplates";
import type { SupabaseStructureCategory } from "../services/masterDataApi";

type Props = {
  canImportStudents: boolean; canExportStudents: boolean;
  importStructures: SupabaseStructureCategory[]; exportStructures: SupabaseStructureCategory[];
  onTransfer: (mode: "import" | "export", dataset: TransferDataset) => void;
  onClose: () => void;
};

export function MasterDataExchange(props: Props) {
  const [mode, setMode] = useState<"import" | "export">(
    props.canImportStudents || props.importStructures.length ? "import" : "export"
  );
  const [selected, setSelected] = useState<TransferDataset>("Santri");
  const datasets: TransferDataset[] = ["Santri", "Gedung", "Kamar", "Kelas"];
  const structures = mode === "import" ? props.importStructures : props.exportStructures;
  const available = datasets.filter(d => d === "Santri"
    ? (mode === "import" ? props.canImportStudents : props.canExportStudents)
    : structures.includes(d));
  const dataset = available.includes(selected) ? selected : available[0];
  return <div className="fixed inset-0 z-[75] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="exchange-title">
    <section className="w-full max-w-xl rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-white/10 dark:bg-slate-900">
      <header className="mb-5 flex items-start justify-between gap-3">
        <div><h2 id="exchange-title" className="text-xl font-semibold text-slate-900 dark:text-white">Pertukaran data</h2>
          <p className="mt-1 text-sm text-slate-500">Kelola templat, impor, dan ekspor Data Induk.</p></div>
        <button type="button" onClick={props.onClose} aria-label="Tutup" className="rounded-lg p-2 hover:bg-slate-100 dark:hover:bg-white/10"><X size={18} /></button>
      </header>
      <div className="mb-5 flex gap-2" aria-label="Jenis proses">
        {(["import", "export"] as const).map(item => <button key={item} type="button"
          disabled={item === "import" ? !props.canImportStudents && !props.importStructures.length : !props.canExportStudents && !props.exportStructures.length}
          aria-pressed={mode === item} onClick={() => setMode(item)}
          className={`rounded-lg border px-4 py-2 text-sm font-medium disabled:opacity-40 ${mode === item ? "border-emerald-600 bg-emerald-600 text-white" : "border-slate-300 dark:border-white/15"}`}>
          {item === "import" ? "Impor data" : "Ekspor data"}
        </button>)}
      </div>
      <label className="block text-sm font-medium">Jenis data
        <select value={dataset || ""} onChange={e => setSelected(e.target.value as TransferDataset)}
          className="mt-2 block w-full rounded-lg border border-slate-300 bg-white p-3 dark:border-white/15 dark:bg-slate-800">
          {available.map(d => <option key={d} value={d}>{d}</option>)}
        </select>
      </label>
      <div className="mt-5 space-y-3 rounded-xl bg-slate-100 p-4 text-sm dark:bg-slate-800">
        <p className="font-semibold">{mode === "import" ? "Langkah impor" : "Unduh data"}</p>
        <p className="text-slate-600 dark:text-slate-300">{mode === "import"
          ? "Unduh templat, isi sesuai kolom, lalu unggah untuk memeriksa data sebelum menyimpan. Maksimal 250 baris per berkas."
          : "Unduh data yang dapat diakses akun ini dalam format CSV."}</p>
        {mode === "import" && dataset && <button type="button" onClick={() => downloadMasterDataTemplate(dataset)}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 font-medium dark:border-white/15"><FileSpreadsheet size={16} /> Unduh templat standar</button>}
      </div>
      <footer className="mt-5 flex justify-end">
        <button type="button" disabled={!dataset} onClick={() => dataset && props.onTransfer(mode, dataset)}
          className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2.5 font-semibold text-white disabled:opacity-50">
          {mode === "import" ? <Upload size={16} /> : <Download size={16} />}
          {mode === "import" ? "Pilih berkas impor" : "Lanjutkan ekspor"}
        </button>
      </footer>
    </section>
  </div>;
}
