import React, { useEffect, useState } from "react";
import { Activity, ArrowRight, Bell, BookOpen, CalendarDays, GraduationCap, HeartHandshake, LayoutDashboard, LayoutGrid, LogIn, Search, ShieldCheck, ShoppingBag, Users, Wallet } from "lucide-react";
import { DEFAULT_PUBLIC_PORTAL, parsePublicPortal, PUBLIC_PROGRAMS, type PublicPortalContent } from "../lib/publicPortalContent";

const PublicRegistrationForm = React.lazy(() => import("../components/PublicRegistrationForm").then(module => ({ default: module.PublicRegistrationForm })));
const PublicMarketplaceStorefront = React.lazy(() => import("../components/PublicMarketplaceStorefront").then(module => ({ default: module.PublicMarketplaceStorefront })));
interface FrontendProps {
  onLoginClick: () => void;
  branding: { logoUrl: string; schoolName: string };
}

const programIcons = { academic: GraduationCap, tahfidz: BookOpen, ppdb: Users, donation: HeartHandshake, marketplace: ShoppingBag };

type PreviewKind = "dashboard" | "tahfidz" | "academic";

function PreviewScreen({ kind }: { kind: PreviewKind }) {
  const navigation = [
    { label: "Dashboard", icon: LayoutDashboard }, { label: "Master Data", icon: Users },
    { label: "Tahfidz", icon: BookOpen }, { label: "Academic", icon: GraduationCap }, { label: "Finance", icon: Wallet },
  ];
  const title = { dashboard: "Dashboard", tahfidz: "Tahfidz", academic: "Academic" }[kind];
  const subtitle = { dashboard: "Ringkasan pesantren", tahfidz: "Pemantauan hafalan", academic: "Kegiatan akademik" }[kind];
  return <div className={"erp-preview-screen is-" + kind} aria-hidden="true">
      <div className="erp-preview-sidebar">
        <div className="erp-preview-brand"><span>P</span><strong>Pesantren</strong></div>
        <small>CORE MODUL</small>
        {navigation.map(({ label, icon: Icon }) => <div key={label} className={label === title ? "is-active" : ""}><Icon size={14} /><span>{label}</span></div>)}
      </div>
      <div className="erp-preview-dashboard">
        <div className="erp-preview-toolbar"><span className="erp-preview-search"><Search size={13} /> Cari data...</span>
          <div><Bell size={14} /><span className="erp-preview-avatar">A</span></div></div>
        <div className="erp-preview-content">
          <div className="erp-preview-heading"><div><small>{subtitle}</small><strong>{title}</strong></div><span className="erp-preview-period"><CalendarDays size={12} /> Bulan ini</span></div>
          <div className="erp-preview-metrics">
            {(kind === "tahfidz" ? [{ label: "Santri", value: "328", icon: Users, tone: "mint" }, { label: "Halaqah", value: "18", icon: BookOpen, tone: "violet" }, { label: "Target", value: "86%", icon: Wallet, tone: "blue" }] : kind === "academic" ? [{ label: "Kelas aktif", value: "42", icon: GraduationCap, tone: "mint" }, { label: "Pengajar", value: "64", icon: Users, tone: "violet" }, { label: "Jadwal", value: "126", icon: CalendarDays, tone: "blue" }] : [{ label: "Santri aktif", value: "1.248", icon: Users, tone: "mint" }, { label: "Kelas aktif", value: "42", icon: GraduationCap, tone: "violet" },
              { label: "Tagihan lunas", value: "94%", icon: Wallet, tone: "blue" }]).map(({ label, value, icon: Icon, tone }) =>
              <div className={"erp-preview-metric is-" + tone} key={label}><span><Icon size={15} /></span><small>{label}</small><strong>{value}</strong></div>)}
          </div>
          <div className="erp-preview-chart"><div><Activity size={15} /><strong>{kind === "tahfidz" ? "Capaian hafalan" : kind === "academic" ? "Aktivitas kelas" : "Aktivitas pesantren"}</strong><small>6 bulan</small></div>
            <svg className="erp-preview-trend" viewBox="0 0 300 72" preserveAspectRatio="none" aria-hidden="true">
              <defs><linearGradient id="erp-preview-fill" x1="0" x2="0" y1="0" y2="1"><stop stopColor="#36d399" stopOpacity=".42" /><stop offset="1" stopColor="#36d399" stopOpacity="0" /></linearGradient></defs>
              <path d="M0 61 C18 60 26 43 43 48 S67 59 88 40 S112 44 135 31 S158 37 179 25 S204 30 224 18 S248 24 266 12 S285 15 300 5 L300 72 L0 72 Z" fill="url(#erp-preview-fill)" />
              <path d="M0 61 C18 60 26 43 43 48 S67 59 88 40 S112 44 135 31 S158 37 179 25 S204 30 224 18 S248 24 266 12 S285 15 300 5" fill="none" stroke="#4adea1" strokeWidth="2.5" vectorEffect="non-scaling-stroke" />
            </svg>
            <div className="erp-preview-months">{["Jan", "Feb", "Mar", "Apr", "Mei", "Jun"].map(month => <span key={month}>{month}</span>)}</div>
          </div>
        </div>
      </div>
    </div>;
}

function DashboardPreview() {
  return <figure className="erp-public-preview" aria-label="Pratinjau ilustratif dasbor ERP4 Pesantren">
    <div className="erp-preview-stack" aria-hidden="true">
      <PreviewScreen kind="academic" />
      <PreviewScreen kind="tahfidz" />
      <PreviewScreen kind="dashboard" />
    </div>
    <figcaption>Pratinjau antarmuka ERP4 Pesantren</figcaption>
  </figure>;
}

export function FrontendOverview({ onLoginClick, branding }: FrontendProps) {
  const [activeView, setActiveView] = useState<"home" | "ppdb" | "marketplace">("home");
  const [menuOpen, setMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [portal, setPortal] = useState<{ content: PublicPortalContent; branding: FrontendProps["branding"];
    contact: { address: string; phone: string; email: string } | null } | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    void fetch("/api/public/portal", { signal: controller.signal, cache: "no-store" }).then(async response => {
      if (!response.ok) return;
      const data = await response.json();
      const content = parsePublicPortal(data.content);
      if (!controller.signal.aborted && content.published && typeof data.branding?.schoolName === "string")
        setPortal({ content, branding: { schoolName: data.branding.schoolName, logoUrl: String(data.branding.logoUrl || "") },
          contact: content.showContact ? data.contact : null });
    }).catch(() => {});
    return () => controller.abort();
  }, []);
  const publicBrand = portal?.branding || branding;
  const content = portal?.content || DEFAULT_PUBLIC_PORTAL;
  useEffect(() => {
    const update = () => setScrolled(window.scrollY > 24);
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, []);
  const showHomeSection = (id?: string) => {
    setActiveView("home");
    setMenuOpen(false);
    window.setTimeout(() => {
      if (id) document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
      else window.scrollTo({ top: 0, behavior: "smooth" });
    }, 0);
  };
  const register = () => { setActiveView("ppdb"); setMenuOpen(false); window.scrollTo({ top: 0 }); };
  const openMarketplace = () => { setActiveView("marketplace"); setMenuOpen(false); window.scrollTo({ top: 0 }); };
  return <div className={"erp-public-landing erp-public-v2 " + (activeView === "home" ? "is-home" : "is-registration")}>
    <header className={scrolled ? "erp-public-header is-scrolled" : "erp-public-header"}>
      <div className="erp-public-header-inner">
        <button type="button" className="erp-public-brand" onClick={() => showHomeSection()}>
          {publicBrand.logoUrl ? <img src={publicBrand.logoUrl} alt="" /> : <span className="erp-public-mark">{publicBrand.schoolName.charAt(0) || "P"}</span>}
          <span>{publicBrand.schoolName}</span>
        </button>
        <button type="button" className="erp-public-menu" aria-expanded={menuOpen} aria-label="Navigasi" onClick={() => setMenuOpen(v => !v)}><LayoutGrid size={20} /></button>
        <nav className={menuOpen ? "erp-public-nav is-open" : "erp-public-nav"} aria-label="Navigasi publik">
          <button onClick={() => showHomeSection()} aria-current={activeView === "home" ? "page" : undefined}>Beranda</button>
          <button onClick={() => showHomeSection("program")}>Program</button>
          <button onClick={register} aria-current={activeView === "ppdb" ? "page" : undefined}>PPDB</button>
          {content.programs.donation.visible && <button onClick={() => showHomeSection("donasi")}>Donasi</button>}
          {content.programs.marketplace.visible && <button onClick={openMarketplace} aria-current={activeView === "marketplace" ? "page" : undefined}>Toko</button>}
        </nav>
        <button type="button" className="erp-public-login" onClick={onLoginClick}><LogIn size={17} /> Masuk ke Sistem</button>
      </div>
    </header>
    {activeView === "home" ? <main>
      <div className="erp-public-banner">
      <section className="erp-public-hero">
        <div className="erp-public-hero-copy">
          <span className="erp-public-eyebrow"><ShieldCheck size={16} /> Pendidikan · Tahfidz · Karakter</span>
          <h1>{content.heroTitle} <em>{content.heroAccent}</em></h1>
          <p>{portal ? content.introduction : `Informasi pendidikan dan layanan ${publicBrand.schoolName} dalam satu tempat. Kenali program pesantren dan mulai proses pendaftaran santri.`}</p>
          <div className="erp-public-hero-actions">
            <button type="button" className="erp-public-primary erp-public-register" onClick={register}>Daftar Sekarang <ArrowRight size={18} /></button>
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
          {PUBLIC_PROGRAMS.filter(id => content.programs[id].visible).map(id => {
            const Icon = programIcons[id], program = content.programs[id];
            return <article id={id === "donation" ? "donasi" : undefined} key={id}>
              <span className="erp-public-program-icon"><Icon size={23} /></span><h3>{program.title}</h3><p>{program.description}</p>
              {id === "ppdb" && <button type="button" onClick={register}>Buka pendaftaran <ArrowRight size={15} /></button>}
              {id === "marketplace" && <button type="button" onClick={openMarketplace}>Lihat produk <ArrowRight size={15} /></button>}
            </article>;
          })}
        </div>
      </section>
    </main> : activeView === "ppdb" ? <main className="erp-public-registration">
      <div className="erp-public-section-heading"><h1>Pendaftaran Peserta Didik Baru</h1><p>Lengkapi formulir pendaftaran dengan data yang valid.</p>
        <button type="button" className="erp-public-secondary" onClick={() => showHomeSection()}>Kembali ke Beranda</button></div>
      <React.Suspense fallback={<p role="status">Memuat formulir pendaftaran...</p>}>
        <PublicRegistrationForm onClose={() => showHomeSection()} />
      </React.Suspense>
    </main> : <main className="erp-public-registration">
      <div className="erp-public-section-heading"><h1>{content.programs.marketplace.title}</h1><p>{content.programs.marketplace.description}</p>
        <button type="button" className="erp-public-secondary" onClick={() => showHomeSection()}>Kembali ke Beranda</button></div>
      <React.Suspense fallback={<p role="status">Memuat etalase...</p>}>
        <PublicMarketplaceStorefront />
      </React.Suspense>
    </main>}
    <footer className="erp-public-footer">© {new Date().getFullYear()} {publicBrand.schoolName}
      {portal?.contact && <div className="mt-2 space-y-1">{[portal.contact.address, portal.contact.phone, portal.contact.email]
        .filter(Boolean).map((value, i) => <p key={i}>{value}</p>)}</div>}
    </footer>
  </div>;
}
