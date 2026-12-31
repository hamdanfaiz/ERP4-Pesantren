export const PUBLIC_PROGRAMS = ["academic", "tahfidz", "ppdb", "donation", "marketplace"] as const;
export type PublicProgramId = typeof PUBLIC_PROGRAMS[number];
export type PublicPortalContent = {
  published: boolean; heroTitle: string; heroAccent: string; introduction: string; showContact: boolean;
  programs: Record<PublicProgramId, { visible: boolean; title: string; description: string }>;
};
export const DEFAULT_PUBLIC_PORTAL: PublicPortalContent = {
  published: false, heroTitle: "Membangun Generasi", heroAccent: "Rabbani",
  introduction: "Informasi pendidikan dan layanan pesantren dalam satu tempat. Kenali program pesantren dan mulai proses pendaftaran santri.",
  showContact: false,
  programs: {
    academic: { visible: true, title: "Akademik", description: "Informasi pembelajaran, jadwal, dan perkembangan akademik santri." },
    tahfidz: { visible: true, title: "Tahfidz", description: "Pendampingan hafalan dan pemantauan capaian santri." },
    ppdb: { visible: true, title: "Penerimaan Santri", description: "Pendaftaran calon santri melalui formulir daring." },
    donation: { visible: true, title: "Donasi & Wakaf", description: "Mengenal dukungan bagi program pendidikan pesantren." },
    marketplace: { visible: false, title: "Toko Pesantren", description: "Lihat kebutuhan dan produk pesantren yang tersedia." },
  },
};
const object = (v: unknown): Record<string, unknown> => {
  if (!v || typeof v !== "object" || Array.isArray(v)) throw new Error("Konten portal tidak valid.");
  return v as Record<string, unknown>;
};
function text(v: unknown, fallback: string, max: number): string {
  if (v === undefined) return fallback;
  if (typeof v !== "string" || v.length > max || !v.trim()) throw new Error("Teks konten portal tidak valid.");
  return v.trim();
}
function bool(v: unknown, fallback: boolean): boolean {
  if (v === undefined) return fallback;
  if (typeof v !== "boolean") throw new Error("Pilihan konten portal tidak valid.");
  return v;
}
export function parsePublicPortal(value: unknown): PublicPortalContent {
  if (value == null) return structuredClone(DEFAULT_PUBLIC_PORTAL);
  const input = object(value), programs = input.programs === undefined ? {} : object(input.programs);
  const result = structuredClone(DEFAULT_PUBLIC_PORTAL);
  result.published = bool(input.published, false);
  result.showContact = bool(input.showContact, false);
  result.heroTitle = text(input.heroTitle, result.heroTitle, 100);
  result.heroAccent = text(input.heroAccent, result.heroAccent, 60);
  result.introduction = text(input.introduction, result.introduction, 500);
  for (const key of PUBLIC_PROGRAMS) {
    if (programs[key] === undefined) continue;
    const p = object(programs[key]), d = result.programs[key];
    result.programs[key] = { visible: bool(p.visible, d.visible), title: text(p.title, d.title, 80),
      description: text(p.description, d.description, 300) };
  }
  return result;
}
// Only explicitly published fields are returned to an unauthenticated visitor.
export function projectPublicPortal(settings: Record<string, any> | null) {
  if (!settings) return null;
  const content = parsePublicPortal(settings.publicPortal);
  if (!content.published) return null;
  const org = settings.orgInfo || {};
  const logo = typeof org.logoUrl === "string" ? org.logoUrl.trim() : "";
  let safeLogo = "";
  try {
    const url = new URL(logo);
    if (url.protocol === "https:" && !url.username && !url.password) safeLogo = url.toString();
  } catch { /* No public logo configured. */ }
  if (/^\/(?!\/)[^\\\s]*$/.test(logo)) safeLogo = logo;
  const field = (v: unknown, max: number) => typeof v === "string" ? v.trim().slice(0, max) : "";
  return { content, branding: { schoolName: field(org.schoolName, 180) || "Pesantren", logoUrl: safeLogo },
    contact: content.showContact ? { address: field(org.address, 1000), phone: field(org.phone, 80), email: field(org.email, 180) } : null };
}
