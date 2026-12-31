import React from "react";
import { PUBLIC_PROGRAMS, type PublicPortalContent } from "../lib/publicPortalContent";

export function PublicPortalEditor({ value, onChange }: { value: PublicPortalContent; onChange: (value: PublicPortalContent) => void }) {
  const field = "w-full rounded-lg border border-slate-500/40 bg-transparent px-3 py-2 text-sm";
  const labels = { academic: "Akademik", tahfidz: "Tahfidz", ppdb: "Penerimaan", donation: "Donasi", marketplace: "Toko Pesantren" };
  return <section className="space-y-4 rounded-xl border border-slate-500/40 p-4">
    <h3 className="font-semibold">Konten halaman publik</h3>
    <p className="text-sm text-slate-500">Atur teks dan program yang ditampilkan pada beranda publik. Perubahan berlaku setelah pengaturan disimpan dan publikasi diaktifkan.</p>
    <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={value.published}
      onChange={e => onChange({ ...value, published: e.target.checked })} /> Publikasikan konten ini</label>
    <div className="grid gap-3 md:grid-cols-2">
      <label className="grid gap-1 text-sm">Judul utama<input className={field} maxLength={100} value={value.heroTitle}
        onChange={e => onChange({ ...value, heroTitle: e.target.value })} /></label>
      <label className="grid gap-1 text-sm">Bagian judul yang disorot<input className={field} maxLength={60} value={value.heroAccent}
        onChange={e => onChange({ ...value, heroAccent: e.target.value })} /></label>
      <label className="grid gap-1 text-sm md:col-span-2">Pengantar<textarea className={field} maxLength={500} rows={3} value={value.introduction}
        onChange={e => onChange({ ...value, introduction: e.target.value })} /></label>
    </div>
    {PUBLIC_PROGRAMS.map(id => <fieldset key={id} className="space-y-2 rounded-lg border border-slate-500/30 p-3">
      <legend className="px-1 text-sm font-semibold">{labels[id]}</legend>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={value.programs[id].visible}
        onChange={e => onChange({ ...value, programs: { ...value.programs, [id]: { ...value.programs[id], visible: e.target.checked } } })} /> Tampilkan program</label>
      <label className="grid gap-1 text-sm">Nama program<input className={field} maxLength={80} value={value.programs[id].title}
        onChange={e => onChange({ ...value, programs: { ...value.programs, [id]: { ...value.programs[id], title: e.target.value } } })} /></label>
      <label className="grid gap-1 text-sm">Deskripsi<textarea className={field} maxLength={300} rows={2} value={value.programs[id].description}
        onChange={e => onChange({ ...value, programs: { ...value.programs, [id]: { ...value.programs[id], description: e.target.value } } })} /></label>
    </fieldset>)}
    <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={value.showContact}
      onChange={e => onChange({ ...value, showContact: e.target.checked })} /> Tampilkan alamat, telepon, dan email dari Profil Institusi</label>
    <div className="rounded-lg border border-slate-500/30 p-3">
      <p className="text-xs text-slate-500">Pratinjau teks</p>
      <p className="text-lg font-semibold">{value.heroTitle} {value.heroAccent}</p><p className="text-sm">{value.introduction}</p>
      <ul className="mt-2 list-inside list-disc text-sm">{PUBLIC_PROGRAMS.filter(id => value.programs[id].visible)
        .map(id => <li key={id}>{value.programs[id].title}</li>)}</ul>
    </div>
  </section>;
}
