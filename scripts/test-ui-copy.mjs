import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const roots = ["src/pages", "src/components"];
const uiAttributes = new Set(["alt", "aria-description", "aria-label", "description", "emptyLabel", "emptyTitle", "helperText", "label", "placeholder", "title"]);
const uiDescriptors = new Set(["alt", "description", "emptyLabel", "emptyTitle", "helperText", "hint", "label", "message", "notice", "placeholder", "subtitle", "title"]);
const technicalTerm = /\b(?:api|backend|firebase|firestore|jwt|migrasi|migration|operator|postgres(?:ql)?|roster|rpc|runtime|server|snapshot|supabase|tenant|fingerprint|rekonsiliasi|rls)\b/i;
const messageCall = /^(?:set.*(?:error|notice|message|alert|success)|toERPUserMessage|alert|confirm|prompt|toast)$/i;
const findings = [];

function listTsx(directory) {
  const absolute = path.join(root, directory);
  if (!fs.existsSync(absolute)) return [];
  return fs.readdirSync(absolute, { withFileTypes: true }).flatMap((entry) => {
    const relative = path.join(directory, entry.name);
    if (/legacy/i.test(entry.name)) return [];
    if (entry.isDirectory()) return listTsx(relative);
    return /\.tsx$/i.test(entry.name) ? [path.join(root, relative)] : [];
  });
}

function isMessageCall(call, sourceFile) {
  const expression = call.expression;
  const name = ts.isIdentifier(expression) ? expression.text
    : ts.isPropertyAccessExpression(expression) ? expression.name.text : "";
  return messageCall.test(name) || /^toast\.(?:success|error|warning|info)$/i.test(expression.getText(sourceFile));
}

function isUserFacingLiteral(node, sourceFile) {
  let current = node;
  while (current && current !== sourceFile) {
    if (ts.isBinaryExpression(current.parent) && [ts.SyntaxKind.EqualsEqualsToken, ts.SyntaxKind.EqualsEqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsToken, ts.SyntaxKind.ExclamationEqualsEqualsToken].includes(current.parent.operatorToken.kind)) return false;
    if (ts.isJsxAttribute(current)) return uiAttributes.has(current.name.getText(sourceFile));
    if (ts.isJsxExpression(current)) {
      const host = current.parent;
      if (ts.isJsxElement(host) || ts.isJsxFragment(host)) return true;
      if (ts.isJsxAttribute(host)) return uiAttributes.has(host.name.getText(sourceFile));
      return false;
    }
    if (ts.isPropertyAssignment(current.parent)
      && uiDescriptors.has(current.parent.name.getText(sourceFile))) return true;
    if (ts.isCallExpression(current.parent) && isMessageCall(current.parent, sourceFile)) return true;
    current = current.parent;
  }
  return false;
}

for (const filePath of roots.flatMap(listTsx)) {
  const sourceText = fs.readFileSync(filePath, "utf8");
  const sourceFile = ts.createSourceFile(filePath, sourceText, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const relativePath = path.relative(root, filePath).replaceAll("\\", "/");
  const addFinding = (node, text) => {
    if (!technicalTerm.test(text)) return;
    const line = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1;
    findings.push(relativePath + ":" + line + ": " + text.trim().replace(/\s+/g, " "));
  };

  function visit(node) {
    if (ts.isJsxText(node)) addFinding(node, node.getText(sourceFile));
    else if (ts.isStringLiteralLike(node) && isUserFacingLiteral(node, sourceFile)) addFinding(node, node.text);
    ts.forEachChild(node, visit);
  }
  visit(sourceFile);
}

assert.deepEqual(findings, [], [
  "Technical implementation terms were found in customer-facing UI copy:",
  ...findings.slice(0, 40),
].join("\n"));

const ppdbSource = fs.readFileSync(path.join(root, "src/pages/SupabasePpdbManager.tsx"), "utf8");
assert.doesNotMatch(ppdbSource, /Tagihan pendaftar dapat diterbitkan setelah layanan Keuangan tersedia/);
assert.match(ppdbSource, /PPDB_FINANCE_BILLS_ENABLED[\s\S]*Tagihan pendaftar dapat diterbitkan pada detail calon santri/);
assert.match(ppdbSource, /PPDB_FINANCE_BILLS_ENABLED[\s\S]*Penerbitan tagihan pendaftar belum tersedia/);
assert.match(ppdbSource, /PPDB_INTERVIEW_SCHEDULE_ENABLED[\s\S]*PpdbInterviewAppointmentPanel/,
  "Interview scheduling remains hidden until its dedicated runtime flag is enabled.");
assert.match(ppdbSource, /Pewawancara<select/,
  "Interviewers are selected from the tenant employee directory instead of typed as free text.");
assert.match(ppdbSource, /candidate\.stage === "Interview" && canManage && <form onSubmit/, 
  "Admins can reschedule an active interview from the candidate panel.");
assert.match(ppdbSource, /\.\.\.\(canReadNotes \? \{ notes \} : \{\}\)/,
  "The interview form omits restricted note fields so updates preserve private notes.");
const counselingAssessmentSource = fs.readFileSync(path.join(root, "src/pages/SupabaseCounselingAssessmentManager.tsx"), "utf8");
assert.match(counselingAssessmentSource, /Penelusuran Minat dan Bakat \(PMB\)/,
  "PMB in the Counseling module must be named Penelusuran Minat dan Bakat.");
assert.match(counselingAssessmentSource, /PMB ini berbeda dari PPDB \(penerimaan peserta didik baru\)/,
  "PMB must remain distinct from the PPDB admissions process.");
assert.doesNotMatch(counselingAssessmentSource, /PMB.{0,80}penerimaan murid baru/i,
  "PMB must never be described as Penerimaan Murid Baru.");
const landingSource = fs.readFileSync(path.join(root, "src/pages/FrontendOverview.tsx"), "utf8");
assert.match(landingSource, /onClick=\{\(\) => showHomeSection\("program"\)\}[^>]*>Program<\/button>/);
assert.match(landingSource, /onClick=\{\(\) => showHomeSection\("donasi"\)\}[^>]*>Donasi<\/button>/);
assert.match(landingSource, /id="program"/);
assert.match(landingSource, /id=\{id === "donation" \? "donasi" : undefined\}/,
  "The donation anchor must remain stable when its public title is customized.");
assert.doesNotMatch(landingSource, /Video Profil/);
const lmsSource = fs.readFileSync(path.join(root, "src/pages/SupabaseLMSManager.tsx"), "utf8");
assert.doesNotMatch(lmsSource, /LMS pesantren aktif/,
  "The LMS page must not show an internal activation banner to users.");
const documentManagerSource = fs.readFileSync(path.join(root, "src/pages/SupabaseDocumentManager.tsx"), "utf8");
const moduleIndexSource = fs.readFileSync(path.join(root, "docs/active/10_MODULES/INDEX.md"), "utf8");
const documentGuideSource = fs.readFileSync(path.join(root, "docs/active/10_MODULES/DOCUMENT_MANAGER.md"), "utf8");
assert.match(documentManagerSource, /ocr: "Berkas PDF"/,
  "The document tab must describe the PDF review that exists instead of implying OCR is available.");
assert.match(documentManagerSource, /Bagian ini menampilkan PDF yang dilampirkan pada dokumen/);
assert.doesNotMatch(moduleIndexSource, /AI-powered OCR|local React State|Firestore Blueprint/,
  "The active module index must not describe obsolete mock-data or OCR behavior.");
assert.match(moduleIndexSource, /ekstraksi OCR otomatis belum tersedia/,
  "The active module index must disclose that automatic OCR is not implemented.");
assert.match(documentGuideSource, /Bagian \*\*Berkas PDF\*\*/,
  "The active document guide must use the current user-facing tab name.");
console.log("Customer-facing UI copy check passed.");

const referenceCatalogSource = fs.readFileSync(path.join(root, "src/components/SupabaseReferenceCatalogManager.tsx"), "utf8");
const hrisSource = fs.readFileSync(path.join(root, "src/pages/SupabaseHrisManager.tsx"), "utf8");
const kitchenPageSource = fs.readFileSync(path.join(root, "src/pages/GaKitchenPage.tsx"), "utf8");
const kitchenWorkspaceSource = fs.readFileSync(path.join(root, "src/components/GaKitchenWorkspace.tsx"), "utf8");
const facilitiesPageSource = fs.readFileSync(path.join(root, "src/pages/SupabaseGeneralAffairManager.tsx"), "utf8");
const facilitiesAssetsSource = fs.readFileSync(path.join(root, "src/pages/SupabaseGeneralAffairsAssets.tsx"), "utf8");
const facilityBookingSource = fs.readFileSync(path.join(root, "src/components/SupabaseFacilityBooking.tsx"), "utf8");
const sidebarSource = fs.readFileSync(path.join(root, "src/components/Sidebar.tsx"), "utf8");
const financeSource = fs.readFileSync(path.join(root, "src/pages/SupabaseFinanceManager.tsx"), "utf8");
const financeBudgetSource = fs.readFileSync(path.join(root, "src/pages/SupabaseFinanceBudgetManager.tsx"), "utf8");
const accountingSource = fs.readFileSync(path.join(root, "src/components/AccountingWorkspace.tsx"), "utf8");
assert.match(accountingSource, /toERPUserMessage\(result\.error, "Data akuntansi belum dapat diproses\."\)/,
  "Accounting API errors must be normalized before they can appear in UI alerts.");
assert.match(accountingSource, /function accountingUserMessage\(error: unknown/);
assert.doesNotMatch(accountingSource, /set(?:Error|JournalError|StatementError)\([^\n]*\.message/,
  "Accounting UI handlers must not show raw exception text.");
const intelligenceSource = fs.readFileSync(path.join(root, "src/pages/SupabaseDashboardOverview.tsx"), "utf8");
const intelligenceNavigationSource = fs.readFileSync(path.join(root, "src/lib/intelligenceNavigation.ts"), "utf8");
const hierarchicalNavigationSource = fs.readFileSync(path.join(root, "src/components/ERPHierarchicalNavigation.tsx"), "utf8");
const kitchenGuideSource = fs.readFileSync(path.join(root, "docs/active/10_MODULES/GA_KITCHEN_PLANNING.md"), "utf8");
const competitiveGapSource = fs.readFileSync(path.join(root, "docs/active/02_PRODUCT/PRD_V2_COMPETITIVE_GAP.md"), "utf8");
const capabilityCatalogSource = fs.readFileSync(path.join(root, "docs/active/02_PRODUCT/ERP4_PRODUCT_CAPABILITY_CATALOG_ID.md"), "utf8");
const plannedCapabilitiesSource = fs.readFileSync(path.join(root, "docs/active/02_PRODUCT/ERP4_PRODUCT_PLANNED_CAPABILITIES_ID.md"), "utf8");
const acceptanceRegisterSource = fs.readFileSync(path.join(root, "docs/active/00_PRODUCT/V2_ACCEPTANCE_REGISTER.md"), "utf8");
assert.match(kitchenPageSource, /Akses modul Kitchen dibatasi\./);
assert.doesNotMatch(kitchenPageSource, /Akses Dapur & Katering dibatasi/);
assert.match(kitchenWorkspaceSource, /i\.category \|\| "Kategori belum tersedia"[\s\S]*Minimum \{minimum\} \{i\.unit\}/,
  "Kitchen stock rows must show their own category and minimum quantity.");
assert.match(kitchenWorkspaceSource, /aria-label=\{`Stok \$\{stockState\}: \$\{i\.quantity\} \$\{i\.unit\}`\}/,
  "Kitchen stock levels must expose a text status for assistive technology.");
assert.match(referenceCatalogSource, /"Facilities": \["facility_resource"/);
assert.doesNotMatch(referenceCatalogSource, /"Sarana & Prasarana": \["facility_resource"/);
assert.match(facilitiesPageSource, /<h1[^>]*>Facilities<\/h1>/);
assert.match(facilitiesAssetsSource, /Facilities · Aset & Inventaris/);
assert.match(facilityBookingSource, /referensi Facilities sebelum membuat pemesanan/);
assert.doesNotMatch(facilityBookingSource, /referensi Sarana & Prasarana sebelum membuat pemesanan/);
assert.match(facilitiesAssetsSource, /referensi modul Facilities/);
assert.doesNotMatch(facilitiesAssetsSource, /referensi modul Sarana & Prasarana/);
assert.match(financeSource, /modul Finance untuk menambahkan jenis tagihan/);
assert.match(financeBudgetSource, /modul Finance untuk menambahkan kategori/);
const operationsMenu = sidebarSource.match(/\{ label: "Operations", items: \[([\s\S]*?)\]\s*\}/)?.[1] || "";
assert.ok(operationsMenu, "Sidebar must expose the Operations menu group.");
assert.match(operationsMenu, /\{ id: "finance", label: "Finance"[^}]*\},\s*\{ id: "erp", label: "Accounting"/,
  "Accounting must remain directly below Finance in Operations.");
assert.match(operationsMenu, /id: "healthcare", label: "Clinic"[\s\S]*id: "cooperative", label: "Canteen"[\s\S]*id: "laundry", label: "Laundry"[\s\S]*id: "ga-kitchen", label: "Kitchen"[\s\S]*id: "ga-fleet", label: "Fleet & Logistics"/,
  "Kitchen and Fleet must remain alongside the other operations modules.");
assert.match(sidebarSource, /label: "Resource Management", items: \[[\s\S]*id: "ga", label: "Facilities"/,
  "Facilities must remain in Resource Management.");
assert.match(financeSource, /\{ id: "cashier", label: "Loket Pembayaran"\s*\}/);
assert.match(financeSource, /\{ id: "waivers", label: "Pembebasan Tagihan"\s*\}/);
assert.match(financeSource, /\{ id: "aging", label: "Laporan Umur Tagihan"\s*\}/);
assert.match(financeSource, /\{ id: "discounts", label: "Laporan Potongan dan Beasiswa"\s*\}/);
assert.match(financeSource, /\{ id: "student-statement", label: "Mutasi Tagihan per Santri"\s*\}/);
assert.match(financeSource, /<ERPSectionNavigation label="Finance"/);
assert.match(financeBudgetSource, /groupERPSections\(items, \{[\s\S]*"Perencanaan"[\s\S]*"Pengendalian"[\s\S]*"Buku & Laporan"/);
assert.match(accountingSource, /<ERPSectionNavigation label="Bagian Akuntansi"/);
assert.match(intelligenceSource, /<ERPSectionNavigation label="Bagian pusat data analitik"/);
assert.match(intelligenceSource, /loadDashboard\(period, surface/);
assert.match(intelligenceSource, /\/api\/dashboard\/snapshot/);
assert.match(intelligenceSource, /INTELLIGENCE_TAB_GROUPS/);
assert.match(intelligenceNavigationSource, /"Ringkasan": \["executive"\]/);
assert.match(intelligenceNavigationSource, /"Analisis": \["predictive", "tahfidz-ai"\]/);
assert.match(intelligenceNavigationSource, /"Data & Dokumen": \["warehouse", "knowledge"\]/);
assert.doesNotMatch(intelligenceSource, /12,430,900|420GB|Rp 1\.2B|Keyakinan 92%|14 bulan|450 rb percakapan/,
  "The analytics workspace must not present fabricated operational or model metrics as tenant data.");
assert.doesNotMatch(accountingSource, /Pengaturan → Pemetaan templat laporan/,
  "Report mapping guidance must not point to a separate Settings section.");
assert.match(accountingSource, /panel Pemetaan templat laporan (?:pada|di) bagian Laporan Keuangan/,
  "Empty report and mapping diagnostics must point to the location where mapping is maintained.");
assert.match(hierarchicalNavigationSource, /data-erp-group-select[\s\S]*data-erp-section-select[\s\S]*data-erp-section-groups[\s\S]*overflow-x-auto/,
  "Nested module navigation must retain compact selectors and horizontal tab scrolling.");
assert.match(kitchenGuideSource, /Kitchen memiliki lingkup persediaan sendiri/,
  "Kitchen operations guidance must preserve a separate inventory scope from Facilities.");
assert.doesNotMatch(kitchenGuideSource, /Bagian Dapur memakai inventaris Sarana & Prasarana/,
  "Kitchen guidance must not claim that kitchen consumables use Facilities inventory.");
assert.match(competitiveGapSource, /\| 16\. Dapur \| Parsial[\s\S]*GaKitchenWorkspace[\s\S]*kebutuhan diet\/alergen/,
  "The V2 gap matrix must reflect implemented Kitchen planning and keep dietary policy gaps explicit.");
assert.match(capabilityCatalogSource, /Resep dapat mencatat alergen yang diketahui[\s\S]*tidak mencocokkan resep dengan kebutuhan diet per santri/,
  "Public product copy must distinguish manually reviewed recipe allergens from student-specific diet matching.");
assert.match(plannedCapabilitiesSource, /\| Menu sesuai kebutuhan diet dan alergi \| Kitchen[\s\S]*belum memiliki profil kebutuhan diet santri/,
  "The product plan must identify student-specific dietary matching as a future capability.");
assert.match(acceptanceRegisterSource, /\| 16\. Dapur dan Katering[\s\S]*Pencocokan menu dengan kebutuhan diet santri belum tersedia[\s\S]*belum boleh dipasarkan/,
  "Kitchen acceptance must keep student-specific dietary matching out of current-feature claims.");
console.log("ERP module hierarchy check passed.");
assert.ok(!hrisSource.includes("Direktori pegawai dan kehadiran berhasil diperbarui."));
assert.match(referenceCatalogSource, /onSaved\?: \(\) => void \| Promise<void>/);
assert.match(referenceCatalogSource, /try \{ await onSaved\?\.\(\); \}/);
assert.match(hrisSource, /onSaved=\{async \(\) => \{/);
assert.match(hrisSource, /setRefreshingSnapshot\(true\)[\s\S]*await refresh\(\)[\s\S]*finally \{\s*setRefreshingSnapshot\(false\);/);
assert.match(hrisSource, /disabled=\{refreshingSnapshot(?:\s*\|\|\s*loading)?\}[\s\S]*Tambah pegawai/);
assert.match(hrisSource, /Jabatan<select required disabled=\{refreshingSnapshot\}/);
assert.match(hrisSource, /disabled=\{saving \|\| refreshingSnapshot \|\|/);
console.log("HRIS job-title refresh check passed.");

assert.match(hrisSource, /SupabaseModuleReferenceSettings domains=\{\["hris_job_title"\]\} label="Pengaturan jabatan pegawai" defaultOpen/);

const enterpriseUnitsSource = fs.readFileSync(path.join(root, "src/pages/SupabaseEnterpriseUnitsManager.tsx"), "utf8");
assert.doesNotMatch(enterpriseUnitsSource, /window\.confirm/);
assert.match(enterpriseUnitsSource, /Konfirmasi pemetaan data/);
assert.match(enterpriseUnitsSource, /Konfirmasi pemetaan pengeluaran/);
assert.match(enterpriseUnitsSource, /Pemetaan ini hanya dapat dilakukan sekali dan tidak dapat dibatalkan/);
assert.match(enterpriseUnitsSource, /catatan buku besar[\s\S]*tidak dapat dipindahkan ke unit lain/);
console.log("Enterprise unit assignment confirmation check passed.");
