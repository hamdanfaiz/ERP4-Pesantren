import React, { useState } from "react";
import { annualReportDeadline, foundationAuditIndicator } from "../lib/foundationReportingAdvisory";

export function FoundationReportingAdvisory() {
  const [confirmed, setConfirmed] = useState(false);
  const [yearEnd, setYearEnd] = useState("");
  const [aid, setAid] = useState("");
  const [assets, setAssets] = useState("");
  const [reviewed, setReviewed] = useState(false);
  const deadline = annualReportDeadline(yearEnd);
  const indicator = foundationAuditIndicator(aid, assets);
  return <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
    <h3 className="font-semibold">Indikator laporan tahunan yayasan</h3>
    <p className="text-sm text-slate-500">Gunakan untuk meninjau kewajiban yayasan pada periode yang dipilih. Isian simulasi tidak disimpan.</p>
    <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={confirmed} onChange={e => {
      setConfirmed(e.target.checked); setYearEnd(""); setAid(""); setAssets(""); setReviewed(false);
    }} />Entitas pada periode ini berbentuk yayasan</label>
    {confirmed && <>
      <label className="grid gap-1 text-sm">Tanggal penutupan tahun buku
        <input className="rounded-lg border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700" type="date" value={yearEnd} onChange={e => { setYearEnd(e.target.value); setReviewed(false); }} />
      </label>
      <p className="text-sm">Perkiraan batas penyusunan laporan tahunan · {deadline || "Isi tanggal penutupan tahun buku"}</p>
      <div className="grid gap-3 md:grid-cols-2">
        <label className="grid gap-1 text-sm">Bantuan negara, luar negeri, dan/atau pihak lain selama tahun buku (Rp)
          <input className="rounded-lg border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700" inputMode="numeric" value={aid} onChange={e => { setAid(e.target.value); setReviewed(false); }} placeholder="Jumlah terkonfirmasi" />
        </label>
        <label className="grid gap-1 text-sm">Kekayaan di luar harta wakaf (Rp)
          <input className="rounded-lg border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700" inputMode="numeric" value={assets} onChange={e => { setAssets(e.target.value); setReviewed(false); }} placeholder="Jumlah terkonfirmasi" />
        </label>
      </div>
      <p role="status" className="text-sm">{indicator === "review" ? "Ambang Pasal 52 terindikasi. Tinjau kewajiban publikasi dan audit bersama penanggung jawab."
        : indicator === "below" ? "Kedua nilai di bawah ambang yang diperiksa. Kewajiban lain tetap perlu ditinjau."
        : indicator === "invalid" ? "Masukkan rupiah dalam bilangan bulat tanpa pemisah."
        : "Lengkapi kedua nilai untuk menilai ambang."}</p>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={reviewed} onChange={e => setReviewed(e.target.checked)} />Sudah ditinjau pada sesi ini</label>
      <p className="text-xs text-slate-500">Rujukan · <a className="underline" href="https://peraturan.bpk.go.id/Download/30439/UU%20Nomor%2028%20Tahun%202004.pdf" target="_blank" rel="noreferrer">UU 28/2004 Pasal 52</a> dan UU 16/2001 Pasal 49. Konfirmasi penerapan dan kewajiban lain bersama penasihat yang berwenang.</p>
    </>}
  </section>;
}
