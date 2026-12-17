import React, { useState } from "react";
import { groupPpdbCandidatesByStage, PPDB_STAGES, type PpdbStage } from "../utils/ppdbBulkStage";

type BoardCandidate = { id: string; registrationId: string; name: string; stage: PpdbStage };
const DRAG_TYPE = "application/x-erp4-ppdb-candidate";

export function PpdbStageBoard({ candidates, labels, canMove, onMove }: {
  candidates: readonly BoardCandidate[];
  labels: Record<PpdbStage, string>;
  canMove: boolean;
  onMove: (id: string, stage: PpdbStage) => void;
}) {
  const groups = groupPpdbCandidatesByStage(candidates);
  const [visible, setVisible] = useState<Partial<Record<PpdbStage, number>>>({});
  const requestMove = (id: string, stage: PpdbStage) => {
    const candidate = candidates.find((item) => item.id === id);
    if (canMove && candidate && candidate.stage !== stage) onMove(id, stage);
  };

  return <div className="overflow-x-auto pb-3" aria-label="Papan tahap calon santri">
    <div className="flex min-w-max gap-3">
      {PPDB_STAGES.map((stage) => <section key={stage}
        onDragOver={(event) => { if (canMove && event.dataTransfer.types.includes(DRAG_TYPE)) { event.preventDefault(); event.dataTransfer.dropEffect = "move"; } }}
        onDrop={(event) => {
          if (!canMove) return;
          const id = event.dataTransfer.getData(DRAG_TYPE);
          if (id) { event.preventDefault(); requestMove(id, stage); }
        }}
        className="w-64 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-white/10 dark:bg-slate-950/50">
        <h3 className="mb-3 flex items-center justify-between gap-2 text-sm font-semibold text-slate-800 dark:text-slate-100">
          {labels[stage]} <span className="rounded-full bg-slate-200 px-2 py-0.5 text-xs dark:bg-white/10">{groups[stage].length}</span>
        </h3>
        <div className="max-h-[30rem] space-y-2 overflow-y-auto">
          {groups[stage].length === 0 && <p className="py-4 text-center text-xs text-slate-500">Belum ada calon</p>}
          {groups[stage].slice(0, visible[stage] ?? 25).map((candidate) => <article key={candidate.id} draggable={canMove}
            onDragStart={(event) => {
              if (!canMove) { event.preventDefault(); return; }
              event.dataTransfer.setData(DRAG_TYPE, candidate.id);
              event.dataTransfer.effectAllowed = "move";
            }}
            className="space-y-2 rounded-lg border border-slate-200 bg-white p-3 dark:border-white/10 dark:bg-slate-900">
            <div className="text-sm font-semibold text-slate-900 dark:text-white">{candidate.name || "Nama tidak tersedia"}</div>
            <div className="text-xs text-slate-500">{candidate.registrationId}</div>
            {canMove && <select aria-label={`Pindahkan ${candidate.registrationId}`} value={stage}
              onChange={(event) => requestMove(candidate.id, event.target.value as PpdbStage)}
              className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs dark:border-white/10 dark:bg-slate-950 dark:text-white">
              {PPDB_STAGES.map((option) => <option key={option} value={option}>{labels[option]}</option>)}
            </select>}
          </article>)}
          {groups[stage].length > (visible[stage] ?? 25) && <button type="button"
            onClick={() => setVisible((current) => ({ ...current, [stage]: (current[stage] ?? 25) + 25 }))}
            className="w-full rounded-lg border border-slate-300 px-2 py-2 text-xs font-medium dark:border-white/15">
            Tampilkan 25 berikutnya
          </button>}
        </div>
      </section>)}
    </div>
  </div>;
}
