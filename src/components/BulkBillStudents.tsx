import React, { useMemo, useState } from "react";

type Student = { id: string; name: string; grade: string; classId?: string; className?: string };
const field = "mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 text-sm dark:border-white/10 dark:bg-slate-900";

export function BulkBillStudents({ students, selected, onChange }: {
  students: Student[]; selected: string[]; onChange: (ids: string[]) => void;
}) {
  const [classId, setClassId] = useState("");
  const [search, setSearch] = useState("");
  const [displayLimit, setDisplayLimit] = useState(100);
  const classes = useMemo(() => [...new Map(students.filter((student) => student.classId).map((student) =>
    [student.classId!, student.className || student.classId!])).entries()].sort((a, b) => a[1].localeCompare(b[1], "id-ID")), [students]);
  const visible = students.filter((student) => (!classId || student.classId === classId)
    && (!search.trim() || (student.name + " " + student.grade).toLocaleLowerCase("id-ID").includes(search.trim().toLocaleLowerCase("id-ID"))));
  const selectedSet = new Set(selected);
  const toggle = (id: string) => {
    if (selectedSet.has(id)) onChange(selected.filter((item) => item !== id));
    else if (selected.length < 500) onChange([...selected, id]);
  };
  const selectVisible = () => onChange([...new Set([...selected, ...visible.map((student) => student.id)])].slice(0, 500));
  return <div className="space-y-3">
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="text-sm">Kelas<select value={classId} onChange={(event) => setClassId(event.target.value)} className={field}>
        <option value="">Semua kelas</option>{classes.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
      </select></label>
      <label className="text-sm">Cari santri<input value={search} onChange={(event) => setSearch(event.target.value)} className={field} placeholder="Nama atau jenjang" /></label>
    </div>
    <div className="flex flex-wrap items-center gap-3 text-sm">
      <span>{selected.length} dari maksimal 500 dipilih</span>
      <button type="button" onClick={selectVisible} disabled={!visible.length || selected.length >= 500} className="font-semibold text-emerald-700 disabled:opacity-50 dark:text-emerald-400">Pilih semua hasil (maks. 500)</button>
      <button type="button" onClick={() => onChange([])} disabled={!selected.length} className="font-semibold text-slate-500 disabled:opacity-50">Kosongkan</button>
    </div>
    <div className="max-h-48 overflow-y-auto rounded-lg border border-slate-200 dark:border-white/10">
      {!visible.length && <p className="p-3 text-sm text-slate-500">Tidak ada santri yang cocok.</p>}
      {visible.slice(0, displayLimit).map((student) => <label key={student.id} className="flex items-center gap-3 border-b border-slate-100 px-3 py-2 text-sm dark:border-white/5">
        <input type="checkbox" checked={selectedSet.has(student.id)} disabled={!selectedSet.has(student.id) && selected.length >= 500} onChange={() => toggle(student.id)} />
        <span>{student.name} · {student.className || student.grade || "Tanpa kelas"}</span>
      </label>)}
      {visible.length > displayLimit && <button type="button" onClick={() => setDisplayLimit((limit) => limit + 100)} className="p-3 text-sm font-semibold text-emerald-700 dark:text-emerald-400">Tampilkan berikutnya</button>}
    </div>
  </div>;
}
