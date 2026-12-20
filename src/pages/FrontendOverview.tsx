import React, { useState } from "react";
import { Activity, ArrowRight, Bell, BookOpen, CalendarDays, GraduationCap, HeartHandshake, LayoutDashboard, LayoutGrid, LogIn, Search, ShieldCheck, Users, Wallet } from "lucide-react";

const PublicRegistrationForm = React.lazy(() => import("../components/PublicRegistrationForm").then(module => ({ default: module.PublicRegistrationForm })));
interface FrontendProps {
  onLoginClick: () => void;
  branding: { logoUrl: string; schoolName: string };
}

const programs = [
  { icon: GraduationCap, title: "Akademik", desc: "Informasi pembelajaran, jadwal, dan perkembangan akademik santri." },
  { icon: BookOpen, title: "Tahfidz", desc: "Pendampingan hafalan dan pemantauan capaian santri." },
  { icon: Users, title: "Penerimaan Santri", desc: "Pendaftaran calon santri melalui formulir daring." },
  { icon: HeartHandshake, title: "Donasi & Wakaf", desc: "Mengenal dukungan bagi program pendidikan pesantren." },
];

function DashboardPreview() {
  const navigation = [
    { label: "Dashboard", icon: LayoutDashboard }, { label: "Master Data", icon: Users },
    { label: "Tahfidz", icon: BookOpen }, { label: "Academic", icon: GraduationCap }, { label: "Finance", icon: Wallet },
  ];
  return <figure className="erp-public-preview" aria-label="Pratinjau ilustratif dasbor ERP4 Pesantren">
    <div className="erp-preview-browser" aria-hidden="true"><i /><i /><i /><span>ERP4 Pesantren</span></div>
    <div className="erp-preview-screen" aria-hidden="true">
      <div className="erp-preview-sidebar">
        <div className="erp-preview-brand"><span>P</span><strong>Pesantren</strong></div>
        <small>CORE MODUL</small>
        {navigation.map(({ label, icon: Icon }, index) => <div key={label} className={index === 0 ? "is-active" : ""}><Icon size={14} /><span>{label}</span></div>)}
      </div>
      <div className="erp-preview-dashboard">
        <div className="erp-preview-toolbar"><span className="erp-preview-search"><Search size={13} /> Cari data...</span>
          <div><Bell size={14} /><span className="erp-preview-avatar">A</span></div></div>
        <div className="erp-preview-content">
          <div className="erp-preview-heading"><div><small>Ringkasan pesantren</small><strong>Dashboard</strong></div><span className="erp-preview-period"><CalendarDays size={12} /> Bulan ini</span></div>
          <div className="erp-preview-metrics">
            {[{ label: "Santri aktif", value: "1.248", icon: Users, tone: "mint" }, { label: "Kelas aktif", value: "42", icon: GraduationCap, tone: "violet" },
              { label: "Tagihan lunas", value: "94%", icon: Wallet, tone: "blue" }].map(({ label, value, icon: Icon, tone }) =>
              <div className={"erp-preview-metric is-" + tone} key={label}><span><Icon size={15} /></span><small>{label}</small><strong>{value}</strong></div>)}
          </div>
          <div className="erp-preview-chart"><div><Activity size={15} /><strong>Aktivitas pesantren</strong><small>6 bulan</small></div>
            <svg className="erp-preview-trend" viewBox="0 0 300 72" preserveAspectRatio="none" aria-hidden="true">
              <defs><linearGradient id="erp-preview-fill" x1="0" x2="0" y1="0" y2="1"><stop stopColor="#36d399" stopOpacity=".42" /><stop offset="1" stopColor="#36d399" stopOpacity="0" /></linearGradient></defs>
              <path d="M0 61 C18 60 26 43 43 48 S67 59 88 40 S112 44 135 31 S158 37 179 25 S204 30 224 18 S248 24 266 12 S285 15 300 5 L300 72 L0 72 Z" fill="url(#erp-preview-fill)" />
              <path d="M0 61 C18 60 26 43 43 48 S67 59 88 40 S112 44 135 31 S158 37 179 25 S204 30 224 18 S248 24 266 12 S285 15 300 5" fill="none" stroke="#4adea1" strokeWidth="2.5" vectorEffect="non-scaling-stroke" />
            </svg>
            <div className="erp-preview-months">{["Jan", "Feb", "Mar", "Apr", "Mei", "Jun"].map(month => <span key={month}>{month}</span>)}</div>
          </div>
        </div>
      </div>
    </div>
    <figcaption>Pratinjau antarmuka ERP4 Pesantren</figcaption>
  </figure>;
}

export function FrontendOverview({ onLoginClick, branding }: FrontendProps) {
  const [activeView, setActiveView] = useState<"home" | "ppdb">("home");
  const [menuOpen, setMenuOpen] = useState(false);
  const showHomeSection = (id?: string) => {
    setActiveView("home");
    setMenuOpen(false);
    window.setTimeout(() => {
      if (id) document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
      else window.scrollTo({ top: 0, behavior: "smooth" });
    }, 0);
  };
  const register = () => { setActiveView("ppdb"); setMenuOpen(false); window.scrollTo({ top: 0 }); };
  return <div className="erp-public-landing erp-public-v2">
    <header className="erp-public-header">
      <div className="erp-public-header-inner">
        <button type="button" className="erp-public-brand" onClick={() => showHomeSection()}>
          {branding.logoUrl ? <img src={branding.logoUrl} alt="" /> : <span className="erp-public-mark">{branding.schoolName.charAt(0) || "P"}</span>}
          <span>{branding.schoolName}</span>
        </button>
        <button type="button" className="erp-public-menu" aria-expanded={menuOpen} aria-label="Navigasi" onClick={() => setMenuOpen(v => !v)}><LayoutGrid size={20} /></button>
        <nav className={menuOpen ? "erp-public-nav is-open" : "erp-public-nav"} aria-label="Navigasi publik">
          <button onClick={() => showHomeSection()} aria-current={activeView === "home" ? "page" : undefined}>Beranda</button>
          <button onClick={() => showHomeSection("program")}>Program</button>
          <button onClick={register} aria-current={activeView === "ppdb" ? "page" : undefined}>PPDB</button>
          <button onClick={() => showHomeSection("donasi")}>Donasi</button>
        </nav>
        <button type="button" className="erp-public-login" onClick={onLoginClick}><LogIn size={17} /> Masuk ke Sistem</button>
      </div>
    </header>
    {activeView === "home" ? <main>
      <div className="erp-public-banner">
      <section className="erp-public-hero">
        <div className="erp-public-hero-copy">
          <span className="erp-public-eyebrow"><ShieldCheck size={16} /> Pendidikan · Tahfidz · Karakter</span>
          <h1>Membangun Generasi <em>Rabbani</em></h1>
          <p>Informasi pendidikan dan layanan {branding.schoolName} dalam satu tempat. Kenali program pesantren dan mulai proses pendaftaran santri.</p>
          <div className="erp-public-hero-actions">
            <button type="button" className="erp-public-primary" onClick={register}>Daftar Sekarang <ArrowRight size={18} /></button>
            <button type="button" className="erp-public-secondary" onClick={() => showHomeSection("program")}>Lihat Program</button>
          </div>
        </div>
        <DashboardPreview />
      </section>
      </div>
      <section id="program" className="erp-public-programs">
        <div className="erp-public-section-heading"><span className="erp-public-eyebrow"><CalendarDays size={16} /> Program pesantren</span>
          <h2>Kenali layanan pesantren</h2><p>Temukan informasi utama untuk calon santri dan keluarga.</p></div>
        <div className="erp-public-program-grid">
          {programs.map(({ icon: Icon, title, desc }) => <article id={title === "Donasi & Wakaf" ? "donasi" : undefined} key={title}>
            <span className="erp-public-program-icon"><Icon size={23} /></span><h3>{title}</h3><p>{desc}</p>
            {title === "Penerimaan Santri" && <button type="button" onClick={register}>Buka pendaftaran <ArrowRight size={15} /></button>}
          </article>)}
        </div>
      </section>
    </main> : <main className="erp-public-registration">
      <div className="erp-public-section-heading"><h1>Pendaftaran Peserta Didik Baru</h1><p>Lengkapi formulir pendaftaran dengan data yang valid.</p>
        <button type="button" className="erp-public-secondary" onClick={() => showHomeSection()}>Kembali ke Beranda</button></div>
      <React.Suspense fallback={<p role="status">Memuat formulir pendaftaran...</p>}>
        <PublicRegistrationForm onClose={() => showHomeSection()} />
      </React.Suspense>
    </main>}
    <footer className="erp-public-footer">© {new Date().getFullYear()} {branding.schoolName}</footer>
  </div>;
}
