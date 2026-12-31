import assert from "node:assert/strict";
import { DEFAULT_PUBLIC_PORTAL, parsePublicPortal, projectPublicPortal } from "../src/lib/publicPortalContent";

const initial = parsePublicPortal(null);
assert.equal(initial.published, false);
assert.equal(initial.programs.marketplace.visible, false, "new public storefront must be explicitly enabled by the tenant");
initial.programs.academic.title = "Berubah";
assert.equal(DEFAULT_PUBLIC_PORTAL.programs.academic.title, "Akademik");
for (const bad of [[], "text", { published: "true" }, { heroTitle: "" }, { heroAccent: "x".repeat(61) },
  { programs: { academic: { visible: 1 } } }]) assert.throws(() => parsePublicPortal(bad));
const settings = { publicPortal: { published: true, heroTitle: "Judul Uji", showContact: false,
  programs: { academic: { visible: false, title: "Kelas", description: "Pembelajaran" } }, secret: "not-public" },
  orgInfo: { schoolName: "Pesantren Uji", logoUrl: "javascript:alert(1)", email: "private@example.invalid",
    phone: "123", address: "Alamat", principalName: "Private name" }, integrations: { smtpUser: "secret-user" } };
const publicData = projectPublicPortal(settings)!;
assert.equal(publicData.branding.logoUrl, "");
assert.equal(publicData.content.programs.academic.visible, false);
assert.equal(publicData.content.programs.marketplace.visible, false, "older portal settings keep the Marketplace hidden");
assert.equal(publicData.contact, null);
assert.ok(!JSON.stringify(publicData).includes("private@example.invalid"));
assert.ok(!JSON.stringify(publicData).includes("secret-user"));
assert.ok(!JSON.stringify(publicData).includes("not-public"));
assert.equal(projectPublicPortal({ ...settings, publicPortal: { published: false } }), null);
assert.equal(projectPublicPortal({ ...settings, publicPortal: { published: true, showContact: true } })?.contact?.phone, "123");
for (const logoUrl of ["//evil.example", "/\\evil.example", "http://example.com/logo", "https://user:pass@example.com/logo"])
  assert.equal(projectPublicPortal({ ...settings, orgInfo: { logoUrl } })?.branding.logoUrl, "");
assert.equal(projectPublicPortal({ ...settings, orgInfo: { logoUrl: "/assets/logo.png" } })?.branding.logoUrl, "/assets/logo.png");
assert.equal(projectPublicPortal({ ...settings, orgInfo: { logoUrl: "https://example.com/logo.png" } })?.branding.logoUrl, "https://example.com/logo.png");
console.log("Public portal validation and projection passed.");
