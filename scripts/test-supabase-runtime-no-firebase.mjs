import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { GENERIC_PUBLIC_ERROR, sanitizePublicErrorPayload } from '../src/server/publicErrorMessage.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const configPath = path.join(root, 'tsconfig.json');
const configFile = ts.readConfigFile(configPath, ts.sys.readFile);
assert.equal(configFile.error, undefined, 'Could not read tsconfig.json.');
const parsedConfig = ts.parseJsonConfigFileContent(configFile.config, ts.sys, root);
const compilerOptions = parsedConfig.options;
const entryPoint = path.join(root, 'src', 'main.tsx');
const visited = new Set();
const violations = [];
const moduleHost = {
  fileExists: ts.sys.fileExists,
  readFile: ts.sys.readFile,
  directoryExists: ts.sys.directoryExists,
  getCurrentDirectory: () => root,
  getDirectories: ts.sys.getDirectories,
  realpath: ts.sys.realpath,
};

function isFirebasePackage(specifier) {
  return /^(?:firebase|firebase-admin|@firebase)(?:\/|$)/.test(specifier);
}

function listSourceFiles(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const absolutePath = path.join(directory, entry.name);
    if (entry.isDirectory()) return listSourceFiles(absolutePath);
    return /\.(?:[cm]?[jt]sx?|mts|cts)$/.test(entry.name) ? [absolutePath] : [];
  });
}

const sourcePackageViolations = [];
for (const sourcePath of listSourceFiles(path.join(root, 'src'))) {
  const source = ts.sys.readFile(sourcePath);
  if (source === undefined) continue;
  const sourceFile = ts.createSourceFile(sourcePath, source, ts.ScriptTarget.Latest, true);
  function inspectSpecifier(node) {
    if (node && (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) && isFirebasePackage(node.text)) {
      const { line, character } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile));
      sourcePackageViolations.push(`${path.relative(root, sourcePath)}:${line + 1}:${character + 1} imports ${node.text}`);
    }
  }
  function inspectImports(node) {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) inspectSpecifier(node.moduleSpecifier);
    if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) inspectSpecifier(node.arguments[0]);
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'require') inspectSpecifier(node.arguments[0]);
    ts.forEachChild(node, inspectImports);
  }
  inspectImports(sourceFile);
}
assert.deepEqual(sourcePackageViolations, [], `Firebase packages must not be imported anywhere under src/ (including retired screens):\n${sourcePackageViolations.join('\n')}`);

const firebaseEndpointPattern = /\b(?:firestore\.googleapis\.com|firebasestorage\.googleapis\.com|firebasedatabase\.app|firebaseio\.com|identitytoolkit\.googleapis\.com|securetoken\.googleapis\.com|firebaseapp\.com)\b/i;
const firebaseEndpointViolations = [];
for (const sourcePath of listSourceFiles(path.join(root, 'src'))) {
  const source = ts.sys.readFile(sourcePath);
  if (source === undefined) continue;
  const match = firebaseEndpointPattern.exec(source);
  if (!match) continue;
  const sourceFile = ts.createSourceFile(sourcePath, source, ts.ScriptTarget.Latest, true);
  const { line, character } = sourceFile.getLineAndCharacterOfPosition(match.index);
  firebaseEndpointViolations.push(path.relative(root, sourcePath) + ':' + (line + 1) + ':' + (character + 1) + ' references Firebase service endpoint ' + match[0]);
}
assert.deepEqual(firebaseEndpointViolations, [],
  'Firebase service endpoints must not be referenced anywhere under src/:\n' + firebaseEndpointViolations.join('\n'));
console.log('Firebase service endpoint references are absent from src/.');

function visit(fileName) {
  const normalizedFile = path.resolve(fileName);
  if (visited.has(normalizedFile)) return;
  visited.add(normalizedFile);
  if (!ts.sys.fileExists(normalizedFile)) return;

  const source = ts.sys.readFile(normalizedFile);
  if (source === undefined) return;
  const sourceFile = ts.createSourceFile(normalizedFile, source, ts.ScriptTarget.Latest, true);
  const imports = [];
  function addSpecifier(node) {
    if (node && (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node))) {
      imports.push({ specifier: node.text, position: node.getStart(sourceFile) });
    }
  }
  function collect(node) {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) addSpecifier(node.moduleSpecifier);
    if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) addSpecifier(node.arguments[0]);
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'require') addSpecifier(node.arguments[0]);
    ts.forEachChild(node, collect);
  }
  collect(sourceFile);

  for (const item of imports) {
    if (isFirebasePackage(item.specifier)) {
      const { line, character } = sourceFile.getLineAndCharacterOfPosition(item.position);
      violations.push(`${path.relative(root, normalizedFile)}:${line + 1}:${character + 1} imports ${item.specifier}`);
      continue;
    }
    const resolved = ts.resolveModuleName(item.specifier, normalizedFile, compilerOptions, moduleHost).resolvedModule;
    if (!resolved) continue;
    const resolvedPath = path.resolve(resolved.resolvedFileName);
    if (/(?:^|[\\/])src[\\/]firebase(?:FirestoreDisabled)?\.[cm]?[jt]sx?$/.test(resolvedPath)) {
      const { line, character } = sourceFile.getLineAndCharacterOfPosition(item.position);
      violations.push(`${path.relative(root, normalizedFile)}:${line + 1}:${character + 1} reaches retired Firebase adapter ${path.relative(root, resolvedPath)}`);
      continue;
    }
    if (resolvedPath.startsWith(path.join(root, 'src') + path.sep) && /\.(?:[cm]?js|[cm]?jsx|ts|tsx|mts|cts)$/.test(resolvedPath)) visit(resolvedPath);
  }
}

visit(entryPoint);
assert.ok(visited.has(entryPoint), 'Frontend entry point src/main.tsx was not checked.');
const serverEntryPoint = path.join(root, 'server.ts');
visit(serverEntryPoint);
assert.ok(visited.has(serverEntryPoint), 'Server runtime entry point server.ts was not checked.');
assert.deepEqual(violations, [], `Firebase must not appear in the active frontend or server import graph:\n${violations.join('\n')}`);
const retiredRuntimeFiles = [...visited]
  .map((absolutePath) => path.relative(root, absolutePath).replaceAll('\\', '/'))
  .filter((relativePath) => relativePath === 'src/firebase.ts'
    || relativePath === 'src/firebaseUtils.ts'
    || relativePath === 'src/firebaseFirestoreDisabled.ts'
    || relativePath === 'src/tenantDataContracts.ts'
    || /^src\/pages\/[^/]*Legacy\.(?:ts|tsx)$/.test(relativePath));
assert.deepEqual(retiredRuntimeFiles, [],
  `The active runtime must not load Firebase compatibility shims or legacy screens:\n${retiredRuntimeFiles.join('\n')}`);
const packageManifest = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const firebaseDependencies = [...Object.keys(packageManifest.dependencies || {}), ...Object.keys(packageManifest.devDependencies || {})]
  .filter(isFirebasePackage);
assert.deepEqual(firebaseDependencies, [], 'Firebase packages must not be installed in this application.');
assert.equal(compilerOptions.paths?.['firebase/firestore'], undefined,
  'TypeScript must not mask Firebase imports; retired screens stay outside active compile roots.');
const viteConfigText = fs.readFileSync(path.join(root, 'vite.config.ts'), 'utf8');
assert.doesNotMatch(viteConfigText, /['"]firebase\/firestore['"]\s*:/,
  'Vite must not redirect Firebase imports to a compatibility shim.');
const retiredFirebaseProjectFiles = [
  'firebase.json', 'firebase-applet-config.json', 'firebase-blueprint.json',
  'firestore.indexes.json', 'firestore.rules', 'storage.rules',
];
const remainingFirebaseProjectFiles = retiredFirebaseProjectFiles.filter((file) => fs.existsSync(path.join(root, file)));
assert.deepEqual(remainingFirebaseProjectFiles, [],
  `Supabase-only deployments must not retain obsolete root Firebase project manifests or rules: ${remainingFirebaseProjectFiles.join(', ')}`);
console.log('Retired Firebase project manifests and rules are absent from the repository root.');

const legacyStoreSource = fs.readFileSync(path.join(root, 'src', 'firebaseUtils.ts'), 'utf8');
assert.doesNotMatch(legacyStoreSource, /from\s+['"][^'"]*(?:firebase|firestore)/i,
  'Retired store helpers must not import a Firebase adapter.');
assert.doesNotMatch(legacyStoreSource, /\b(?:onSnapshot|writeBatch|collection|doc|setDoc|deleteDoc|runTransaction|updateDoc|getDocs|getDoc)\s*\(/,
  'Retired store helpers must not contain Firestore reads or writes.');
assert.doesNotMatch(legacyStoreSource, /_firestoreId|persistTenantOperationalDiff/,
  'Retired store helpers must not retain Firestore persistence metadata or write paths.');
assert.match(legacyStoreSource, /const LEGACY_DATA_UNAVAILABLE =/,
  'Retired store calls must fail with an explicit unavailable state.');
console.log('Retired Firestore compatibility helpers are fail-closed and contain no persistence path.');


const retiredFirebaseAdapterSource = fs.readFileSync(path.join(root, 'src', 'firebase.ts'), 'utf8');
assert.doesNotMatch(retiredFirebaseAdapterSource, /from\s+['"][^'"]*firebase(?:\/|['"])/i,
  'The retired Firebase adapter must not import a Firebase SDK package.');
assert.match(retiredFirebaseAdapterSource, /throw new Error\(/,
  'Importing the retired Firebase adapter must fail closed.');
const retiredFirestoreAdapterSource = fs.readFileSync(path.join(root, 'src', 'firebaseFirestoreDisabled.ts'), 'utf8');
assert.doesNotMatch(retiredFirestoreAdapterSource, /from\s+['"][^'"]*(?:firebase|firestore)/i,
  'The retired Firestore adapter must not import a database SDK.');
assert.match(retiredFirestoreAdapterSource, /const firebaseClientDatabaseDisabled[\s\S]*?throw new Error\(/,
  'All retired Firestore methods must use a fail-closed adapter.');
const retiredTenantContractSource = fs.readFileSync(path.join(root, 'src', 'tenantDataContracts.ts'), 'utf8');
assert.doesNotMatch(retiredTenantContractSource, /\bfirestore\.(?:query|where)\s*\(/,
  'The retired tenant contract must not build Firestore queries.');
assert.match(retiredTenantContractSource, /throw new Error\(LEGACY_DATA_UNAVAILABLE\)/,
  'The retired tenant query helper must fail closed.');

console.log(`Supabase-only runtime import graphs passed (${visited.size} active modules checked; all ${listSourceFiles(path.join(root, 'src')).length} source files are free of Firebase package imports and Firebase dependencies are absent).`);


const appPath = path.join(root, 'src', 'App.tsx');
const appText = fs.readFileSync(appPath, 'utf8');
const app = ts.createSourceFile(appPath, appText, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const expectedRoutes = new Map([
  ['dashboard', ['SupabaseDashboardOverview']], ['master-data', ['MasterDataManager']],
  ['intelligence', ['SupabaseDashboardOverview']],
  ['users', ['UserManagementView']], ['ppdb', ['SupabasePpdbManager']],
  ['cbt', ['SupabaseCBTStudentDashboard', 'SupabaseCBTManager']], ['tahfidz', ['TahfidzManager']],
  ['boarding', ['SupabaseBoardingManager']], ['academic', ['SupabaseAcademicManager']],
  ['lms', ['SupabaseLMSManager']], ['library', ['SupabaseLibraryManager']],
  ['finance', ['SupabaseFinanceManager']], ['communication', ['SupabaseCommunicationHub']],
  ['healthcare', ['SupabaseHealthcareManager']], ['cooperative', ['SupabaseCooperativeManager']],
  ['hris', ['SupabaseHrisManager']], ['document', ['SupabaseDocumentManager']],
  ['donation', ['SupabaseDonationManager']], ['laundry', ['SupabaseLaundryManager']],
  ['ga', ['SupabaseGeneralAffairManager']], ['alumni', ['SupabaseAlumniManager']],
  ['crm', ['SupabaseCrmManager']], ['marketplace', ['SupabaseMarketplaceManager']],
  ['enterprise', ['SupabaseEnterpriseUnitsManager']],
  ['settings', ['SettingsManager']],
  ['erp', ['SupabaseFinanceBudgetManager']],
]);
const legacyRuntimeScreens = [
  './pages/Dashboard', './pages/CBTManager', './pages/CBTStudentDashboard', './pages/BoardingManager',
  './pages/FinanceManager', './pages/CommunicationHub', './pages/AcademicManager', './pages/HealthcareManager',
  './pages/CooperativeManager', './pages/DocumentManager', './pages/LibraryManager', './pages/DonationManager',
  './pages/GeneralAffairManager', './pages/AlumniManager', './pages/CRMManager', './pages/LMSManager',
  './pages/MarketplaceManager', './pages/EnterpriseManager', './pages/ERPManager', './pages/IntelligenceManager',
  './pages/EcosystemManager',
];
const activeImports = [];
function collectAppImports(node) {
  if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
    const argument = node.arguments[0];
    if (argument && ts.isStringLiteral(argument)) activeImports.push(argument.text);
  }
  ts.forEachChild(node, collectAppImports);
}
collectAppImports(app);
for (const legacyScreen of legacyRuntimeScreens) {
  assert.ok(!activeImports.includes(legacyScreen), `Supabase-only App must not load legacy screen ${legacyScreen}.`);
}

let moduleSwitch;
function findModuleSwitch(node) {
  if (ts.isSwitchStatement(node) && node.expression.getText(app) === 'activeModule') moduleSwitch = node;
  ts.forEachChild(node, findModuleSwitch);
}
findModuleSwitch(app);
assert.ok(moduleSwitch, 'Could not find the activeModule route switch in src/App.tsx.');
const routeClauses = new Map();
for (const clause of moduleSwitch.caseBlock.clauses) {
  if (ts.isCaseClause(clause) && ts.isStringLiteral(clause.expression)) routeClauses.set(clause.expression.text, clause);
}
function jsxComponentNames(node, names = new Set()) {
  if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) names.add(node.tagName.getText(app));
  ts.forEachChild(node, (child) => { jsxComponentNames(child, names); });
  return names;
}
for (const [moduleId, components] of expectedRoutes) {
  const clause = routeClauses.get(moduleId);
  assert.ok(clause, `Missing App route for ${moduleId}.`);
  const names = jsxComponentNames(clause);
  for (const component of components) assert.ok(names.has(component), `Route ${moduleId} must render ${component} in the Supabase-only runtime.`);
}
const sidebarText = fs.readFileSync(path.join(root, 'src', 'components', 'Sidebar.tsx'), 'utf8');
const menuGroups = sidebarText.match(/const MENU_GROUPS = \[([\s\S]*?)\n\] satisfies/);
assert.ok(menuGroups, 'Could not find the main Sidebar menu groups.');
for (const moduleId of expectedRoutes.keys()) {
  assert.match(menuGroups[1], new RegExp(`id:\\s*['"]${moduleId}['"]`), `Sidebar must expose the ${moduleId} destination for roles allowed by RBAC.`);
}
assert.ok(sidebarText.includes('canOpenKitchen(role, user?.modulePermissions)') && sidebarText.includes('canOpenFleet(role, user?.modulePermissions)') && sidebarText.includes('allowed.includes(item.id)'),
  'Sidebar must filter destinations by allowed modules and protect the kitchen entry with GA permissions.');
assert.match(sidebarText, /const allowed = getUserAllowedModules\(user, role\)/,
  'Sidebar must derive allowed destinations from the current user and role.');
assert.ok(!routeClauses.has('ecosystem'), 'PPOB/ecosystem must not have an application route in the initial release.');
assert.ok(!fs.existsSync(path.join(root, 'src', 'pages', 'EcosystemManager.tsx')),
  'The retired mock PPOB/ecosystem screen must not ship in the initial release source.');
assert.ok(!fs.readFileSync(path.join(root, '.env.example'), 'utf8').includes('PAYMENT_GATEWAY_SECRET_KEY'),
  'The initial release must not expose a payment gateway configuration placeholder.');
const tahfidzSource = fs.readFileSync(path.join(root, 'src', 'pages', 'TahfidzManager.tsx'), 'utf8');
assert.match(tahfidzSource, /\{!SUPABASE_TAHFIDZ_RUNTIME && canAssessAudio && <button[\s\S]*?title="Penilaian audio otomatis"/,
  'Demo-only audio assessment actions must be permission-scoped and remain hidden in the Supabase Tahfidz runtime.');
assert.match(tahfidzSource, /\{!SUPABASE_TAHFIDZ_RUNTIME && canAssessAudio && isAssessmentOpen && selectedSantri && \(/,
  'The mock AI assessment modal must be permission-scoped and must not render in the Supabase Tahfidz runtime.');

const masterDataSource = fs.readFileSync(path.join(root, 'src', 'pages', 'MasterDataManager.tsx'), 'utf8');
assert.match(masterDataSource, /const visibleTabs = SUPABASE_MASTER_DATA_RUNTIME\s*\?\s*TABS\.filter\(\(\{ id \}\) => canPermission\(`master-data\.tab\.\$\{id\}`\)[\s\S]*?: TABS;/,
  'Master Data must preserve its tab catalog while filtering Supabase tabs by the user’s granular RBAC permissions.');
assert.match(masterDataSource, /id !== "entities" \|\| canPermission\("master-data\.tab\.students"\)/,
  'The student entity tab must require student-record permission in addition to its parent tab permission.');
assert.match(masterDataSource, /id !== "structure" \|\| Object\.values\(MASTER_DATA_SUBTAB_PERMISSIONS\.structure\)\.some\(canPermission\)/,
  'The structure tab must appear only when the user has access to at least one owned structure category.');
const masterDataTabs = masterDataSource.match(/const TABS = \[([\s\S]*?)\n\];/);
assert.ok(masterDataTabs, 'Could not find the Master Data tab catalog.');
for (const tabId of ['entities', 'structure', 'naming', 'audit']) {
  assert.match(masterDataTabs[1], new RegExp(`id:\\s*["']${tabId}["']`),
    `Master Data must expose the ${tabId} owner tab.`);
}
assert.doesNotMatch(masterDataTabs[1], /id:\s*["']references["']/,
  'Reference catalogs must live with their owning modules instead of a generic Master Data tab.');
assert.match(masterDataSource, /activeTab === ["']naming["'] \? \(SUPABASE_MASTER_DATA_RUNTIME \? <SupabaseNamingSeriesManager/,
  'Naming Series must render its Supabase-backed manager when the Supabase runtime is enabled.');
assert.match(masterDataSource, /Pengaturan nomor belum dapat dimuat/,
  'Naming Series must show a clear unavailable state rather than fall through to mock CRUD when runtime is disabled.');
assert.match(masterDataSource, /const isTenantConfigurationTab = activeTab === ["']naming["'];/,
  'Naming Series configuration must not expose mock record actions when runtime is disabled.');
assert.match(masterDataSource, /const visibleSubTabs = \(SUB_TABS\[activeTab\] \|\| \[\]\)\.filter\(\(subTab\) => !SUPABASE_MASTER_DATA_RUNTIME\s*\|\|\s*canPermission\(MASTER_DATA_SUBTAB_PERMISSIONS\[activeTab\]\?\.\[subTab\]/,
  'Master Data must render only categories owned by the selected tab and allowed by granular RBAC.');
const masterDataCategories = masterDataSource.match(/const SUB_TABS: Record<string, string\[]> = \{([\s\S]*?)\n\};/);
assert.ok(masterDataCategories, 'Could not find the Master Data category map.');
assert.match(masterDataCategories[1], /entities:\s*\["Santri"\]/,
  'The entity tab must own only the student record category.');
assert.match(masterDataCategories[1], /structure:\s*\["Gedung",\s*"Kamar",\s*"Kelas",\s*"Peta Struktur"\]/,
  'The structure tab must own only campus/dorm structure categories.');
assert.doesNotMatch(masterDataCategories[1], /references\s*:/,
  'The Master Data category map must not retain a generic references category.');
assert.doesNotMatch(masterDataCategories[1], /["'](?:Wali Santri|Guru dan Asatidz|Guru|Asatidz|Pegawai|Alumni|Halaqah|Yayasan dan Kampus|Pemesanan Fasilitas)["']/,
  'Records owned by other modules must not be listed as Master Data categories.');
assert.doesNotMatch(masterDataSource, /onNavigate|activeHandoff|MASTER_DATA_DESTINATIONS|Data terkait|Kategori lain dikelola/,
  'Master Data must not render redirects or a related-data shortcut strip.');
assert.doesNotMatch(masterDataSource, /setActiveSubTab\(["']Wali Santri["']\)|Buka Profil Lengkap Wali Santri/,
  'Student details must not navigate into the retired Wali category inside Master Data.');
for (const label of ['Semua Aktivitas', 'Penyaring Multi-Kriteria', 'Relasi Terpadu (berdasarkan ID)', 'Jumlah data:', 'Menampilkan ${paginatedData.length} dari ${filteredData.length} data']) {
  assert.ok(masterDataSource.includes(label), `Master Data interface must use the Indonesian label "${label}".`);
}
for (const retiredLabel of ['Room Booking', 'All Activity', 'Multi-Facet Filter', 'ID-Normalized', 'Showing ${paginatedData.length} of ${filteredData.length} records']) {
  assert.ok(!masterDataSource.includes(retiredLabel), `Master Data interface must not retain the English label "${retiredLabel}".`);
}
assert.match(masterDataSource, /return labels\[value\.toLowerCase\(\)\] \|\| value \|\| "—"/,
  'Master Data status values must be displayed in Indonesian without changing their stored values.');
assert.match(masterDataSource, /const SUPABASE_MASTER_DATA_IMPORT\s*=\s*legacyArchiveImportEnabled/,
  'Master Data archive import must remain disabled independently from the supported tenant CSV import.');
const centralStructureSource = fs.readFileSync(path.join(root, 'src', 'services', 'centralStructureService.ts'), 'utf8');
assert.doesNotMatch(centralStructureSource, /supabaseRuntimeEnabled\(/,
  'Tenant structure API polling must follow explicit runtime gates, not the Supabase-only data-source mode.');
for (const [constant, flag] of [
  ['SUPABASE_MASTER_DATA_RUNTIME', 'VITE_SUPABASE_MASTER_DATA_RUNTIME_ENABLED'],
  ['SUPABASE_BOARDING_RUNTIME', 'VITE_SUPABASE_BOARDING_RUNTIME_ENABLED'],
]) {
  assert.match(centralStructureSource, new RegExp(`${constant}\\s*=\\s*publicRuntimeConfigValue\\(["']${flag}["']\\)\\s*===\\s*["']true["']`),
    `Tenant structure ${constant} must be disabled unless ${flag} is explicitly true.`);
}
assert.match(tahfidzSource, /requestSupabaseTahfidzApi\(["']\/api\/tahfidz\/references\/surahs["']/,
  'Tahfidz must load Surah choices from the Supabase-backed Quran reference endpoint.');
const quickEntryStart = tahfidzSource.indexOf('{/* Quick Entry Form */}');
const recordsTableStart = tahfidzSource.indexOf('<div className="bg-white dark:bg-white\/[0.02]', quickEntryStart);
assert.ok(quickEntryStart >= 0 && recordsTableStart > quickEntryStart,
  'Tahfidz quick-entry form boundaries must remain discoverable for regression checks.');
const quickEntrySource = tahfidzSource.slice(quickEntryStart, recordsTableStart);
assert.match(quickEntrySource, /<select[\s\S]*?aria-label="Surah setoran cepat"[\s\S]*?surahList\.map\(\(surah\)/,
  'Quick-entry Surah must always be selected from the loaded Quran reference list.');
assert.match(quickEntrySource, /aria-label="Ayat mulai setoran cepat"[\s\S]*?Array\.from\(\{ length: Number\(formData\.ayatCount \|\| 0\) \}/,
  'Quick-entry starting Ayah must be chosen from the selected Surah verse count.');
assert.match(quickEntrySource, /aria-label="Ayat akhir setoran cepat"[\s\S]*?Array\.from\(\{ length: Number\(formData\.ayatCount \|\| 0\) \}[\s\S]*?ayah >= Number\(formData\.ayatStart\)/,
  'Quick-entry ending Ayah must be chosen from the selected Surah verse count.');
const surahLabelIndex = quickEntrySource.indexOf('aria-label="Surah setoran cepat"');
const surahControlStart = quickEntrySource.lastIndexOf('<select', surahLabelIndex);
const surahControlEnd = quickEntrySource.indexOf('</select>', surahControlStart);
assert.ok(surahControlStart >= 0 && surahControlEnd > surahControlStart,
  'Quick-entry Surah choices must use a select control in every runtime mode.');
assert.match(quickEntrySource.slice(surahControlStart, surahControlEnd), /surahList\.map\(\(surah\)/,
  'Quick-entry Surah options must come from the loaded Quran catalog.');
assert.doesNotMatch(quickEntrySource, /placeholder="Misal: Al-Baqarah"|placeholder="Misal: 1-10"|<input[^>]+aria-label="Surah setoran cepat"/,
  'Quick-entry Surah and Ayah fields must not accept free text.');
const boardingSource = fs.readFileSync(path.join(root, 'src', 'pages', 'SupabaseBoardingManager.tsx'), 'utf8');
assert.doesNotMatch(boardingSource, /Belum aktif|item\.enabled \? "Aktif"/,
  'Asrama tabs must not expose runtime activation badges.');
assert.doesNotMatch(tahfidzSource, /Daftar dimuat bertahap; grafik menunjukkan jumlah setoran/,
  'Tahfidz summary must not show internal loading details as a permanent banner.');
assert.doesNotMatch(boardingSource, /supabaseRuntimeEnabled\(/,
  'Asrama feature availability must follow explicit browser runtime flags, not the Supabase-only data-source mode.');
for (const [constant, flag] of [
  ['PERMITS_ENABLED', 'VITE_SUPABASE_BOARDING_PERMITS_RUNTIME_ENABLED'],
  ['DISCIPLINE_ENABLED', 'VITE_SUPABASE_BOARDING_DISCIPLINE_RUNTIME_ENABLED'],
  ['ATTENDANCE_ENABLED', 'VITE_SUPABASE_BOARDING_ATTENDANCE_RUNTIME_ENABLED'],
  ['ASSIGNMENTS_ENABLED', 'VITE_SUPABASE_BOARDING_ASSIGNMENTS_RUNTIME_ENABLED'],
  ['FACILITY_OPS_ENABLED', 'VITE_SUPABASE_BOARDING_FACILITY_OPS_RUNTIME_ENABLED'],
]) {
  assert.match(boardingSource, new RegExp(`${constant}\\s*=\\s*publicRuntimeConfigValue\\(["']${flag}["']\\)\\s*===\\s*["']true["']`),
    `Asrama ${constant} must be disabled unless ${flag} is explicitly true.`);
}
for (const section of ['permits', 'discipline', 'attendance', 'assignments', 'facility-ops']) {
  assert.match(boardingSource, new RegExp(`id:\\s*["']${section}["']`), `Asrama must keep the ${section} section visible in the Supabase runtime.`);
}
assert.match(boardingSource, /<ERPSectionNavigation[\s\S]*label=\{standaloneCounseling \? "Bagian Konseling" : "Bagian Asrama"\}[\s\S]*groupERPSections\(tabs/,
  'Asrama sections must use shared permission-filtered hierarchical navigation.');
assert.match(boardingSource, /<UnavailableSection\s+label=\{selected\.label\}\s*\/>/,
  'Disabled Asrama sections must show an explicit readiness state instead of disappearing.');
assert.match(boardingSource, /Fitur ini belum tersedia saat ini\./,
  'Unavailable Asrama sections must use customer-facing copy without operator instructions.');
assert.doesNotMatch(boardingSource, /if\s*\(!available\.length\)\s*return\s+null/,
  'Asrama must not render a blank screen when runtime gates are closed.');
const designSystemCss = fs.readFileSync(path.join(root, 'src', 'index.css'), 'utf8');
assert.match(designSystemCss, /\.erp-boarding-theme\s+\[class~="bg-white"\][\s\S]*?background-color:\s*var\(--erp-surface\)\s*!important/,
  'Asrama card surfaces must follow shared theme tokens in both color modes.');
assert.doesNotMatch(designSystemCss, /\.dark\s+\.erp-boarding-theme\s+\[class~="bg-white"\]/,
  'Asrama surface normalization must not depend on a dark-mode-only selector.');
assert.match(designSystemCss, /\.erp-boarding-theme\s+input,[\s\S]*?background-color:\s*var\(--erp-surface\)/,
  'Asrama form controls must use the shared theme surface.');
const publicModuleCopy = [
  'src/pages/SupabaseAcademicManager.tsx',
  'src/pages/SupabaseCBTManager.tsx',
  'src/pages/SupabaseCBTStudentDashboard.tsx',
  'src/pages/SupabaseCommunicationHub.tsx',
  'src/pages/SupabaseFinanceManager.tsx',
  'src/pages/SupabaseGeneralAffairManager.tsx',
  'src/pages/SupabaseGeneralAffairsAssets.tsx',
  'src/pages/SupabaseHealthcareManager.tsx',
  'src/pages/SupabaseLibraryManager.tsx',
  'src/pages/SupabaseLMSManager.tsx',
  'src/components/MasterDataTransferModal.tsx',
].map((file) => fs.readFileSync(path.join(root, file), 'utf8')).join('\n');
assert.doesNotMatch(publicModuleCopy, /Sumber data:\s*Supabase\s+tenant|Jalur runtime Supabase tenant|roster tenant/i,
  'Customer screens must describe pesantren workflows without provider or backend vocabulary.');
const academicSource = fs.readFileSync(path.join(root, 'src', 'pages', 'SupabaseAcademicManager.tsx'), 'utf8');
for (const feature of ['report-card', 'conflict-resolver']) {
  assert.ok(academicSource.includes(`id: "${feature}"`), `Academic reference submenu ${feature} must remain visible.`);
}
for (const feature of ['teachers', 'subjects', 'curricula']) {
  assert.ok(academicSource.includes(`id: "${feature}"`), `Academic must own the ${feature} reference submenu moved from Master Data.`);
}
assert.match(academicSource, /const visibleAcademicTabs = TABS\.filter\(\(tab\)\s*=>\s*isRolePermissionAllowed\(role, `academic\.tab\.\$\{tab\.id\}`, user\?\.modulePermissions\)/,
  'Academic tabs must be filtered by the shared role, tab, and module-permission policy.');
assert.match(academicSource, /const canReadStudentRoster = isRolePermissionAllowed\(role, "academic\.field\.student-roster", user\?\.modulePermissions\)/,
  'Academic assessment and report tabs must also respect per-user roster access.');
assert.match(academicSource, /!\(\["assessment", "report-card"\]\s+as string\[\]\)\.includes\(tab\.id\)\s*\|\|\s*canReadStudentRoster/,
  'Academic tabs that expose students must remain hidden when roster access is denied.');
assert.match(academicSource, /effectiveActiveTab === "teachers"\s*\?\s*<TeacherDirectory[\s\S]*?effectiveActiveTab === "subjects"\s*\?\s*<SubjectReferenceList[\s\S]*?effectiveActiveTab === "curricula"\s*\?\s*(?:<>\s*)?<CurriculumReferenceList/,
  'Moved academic reference tabs must render their tenant-backed views in the Academic module.');
assert.match(academicSource, /effectiveActiveTab === "report-card"\s*\?\s*<SupabaseAcademicReportPanel\s+isAdmin=\{isAdmin\}\s+canManageTemplate=\{isRolePermissionAllowed\(role, "academic\.action\.manage-report-card", user\?\.modulePermissions\)\}\s+canExportClass=\{isRolePermissionAllowed\(role, "academic\.action\.export-class-report", user\?\.modulePermissions\)\}\s*\/>/,
  'E-Rapor must render its tenant-backed report workspace.');
const academicReportSource = fs.readFileSync(path.join(root, 'src', 'pages', 'SupabaseAcademicReportPanel.tsx'), 'utf8');
assert.match(academicReportSource, /reportRequest\("\/api\/academic\/report-cards"/,
  'E-Rapor must request its tenant workspace from the Supabase API.');
assert.match(academicReportSource, /error && <div role="alert"/,
  'E-Rapor must show backend readiness and request errors to the operator.');
const generalAffairSource = fs.readFileSync(path.join(root, 'src', 'pages', 'SupabaseGeneralAffairManager.tsx'), 'utf8');
assert.match(generalAffairSource, /id:\s*"booking",\s*label:\s*"Pemesanan Fasilitas"/,
  'Facility booking must be owned by Sarana & Prasarana.');
assert.match(generalAffairSource, /selectedTab === "booking"\s*\?\s*<Suspense[\s\S]*?<FacilityBooking\s*\/>/,
  'Facility booking must render in its owner module without redirecting from Master Data.');
for (const [file, label, description] of [
  ['SupabaseCrmManager.tsx', 'Wali santri', 'Wali records must be managed in CRM.'],
  ['SupabaseHrisManager.tsx', 'Direktori Pegawai', 'Employee records must be managed in HRIS.'],
  ['SupabaseAlumniManager.tsx', 'directory', 'Alumni records must be managed in the Alumni module.'],
]) {
  const ownerSource = fs.readFileSync(path.join(root, 'src', 'pages', file), 'utf8');
  assert.ok(ownerSource.includes(label), description);
}
const enterpriseSource = fs.readFileSync(path.join(root, 'src', 'pages', 'SupabaseEnterpriseUnitsManager.tsx'), 'utf8');
assert.match(enterpriseSource, /yayasan|pesantren|sekolah/i,
  'Yayasan and campus units must remain managed in the multi-unit module.');
assert.match(tahfidzSource, /halaqah/i,
  'Halaqah records must remain managed in the Tahfidz module.');
const cbtSource = fs.readFileSync(path.join(root, 'src', 'pages', 'SupabaseCBTManager.tsx'), 'utf8');
for (const feature of ['dashboard', 'calendar', 'packages', 'monitor', 'settings']) {
  assert.ok(cbtSource.includes(`id: "${feature}"`), `CBT reference submenu ${feature} must remain visible.`);
}
for (const feature of ['dashboard', 'calendar', 'packages', 'monitor', 'settings']) {
  assert.ok(cbtSource.includes(`tab === "${feature}" &&`), `CBT ${feature} tab must render its module screen.`);
}
const lmsSource = fs.readFileSync(path.join(root, 'src', 'pages', 'SupabaseLMSManager.tsx'), 'utf8');
for (const feature of ['dashboard', 'categories', 'video-library', 'assessments', 'peer-review', 'instructor']) {
  assert.ok(lmsSource.includes(`id: "${feature}"`), `LMS reference submenu ${feature} must remain visible.`);
}
for (const feature of ['dashboard', 'categories', 'video-library', 'assessments', 'peer-review', 'instructor']) {
  assert.ok(lmsSource.includes(`visibleTab === "${feature}" &&`) || lmsSource.includes(`tab === "${feature}" &&`), `LMS ${feature} tab must render its module screen.`);
}
const hrisSource = fs.readFileSync(path.join(root, 'src', 'pages', 'SupabaseHrisManager.tsx'), 'utf8');
for (const feature of ['tracking', 'shifts', 'payroll', 'performance', 'hiring', 'analytics']) {
  assert.ok(hrisSource.includes(`id: "${feature}"`), `HRIS reference submenu ${feature} must remain visible.`);
  assert.ok(hrisSource.includes(`tab === "${feature}" &&`), `HRIS ${feature} tab must render its module screen.`);
}
const alumniSource = fs.readFileSync(path.join(root, 'src', 'pages', 'SupabaseAlumniManager.tsx'), 'utf8');
for (const feature of ['directory', 'tracer', 'community', 'donations']) {
  assert.ok(alumniSource.includes(`id: "${feature}"`), `Alumni reference submenu ${feature} must remain visible.`);
}
assert.match(alumniSource, /tab === "directory"\s*\?\s*<>[\s\S]*?<section/,
  'Alumni directory must render its tenant-backed screen.');
assert.match(alumniSource, /tab === "tracer"\s*\?\s*ALUMNI_TRACER_RUNTIME_ENABLED\s*\?\s*<AlumniTracerPanel/,
  'Alumni tracer study must render its persisted panel only behind the dedicated runtime flag.');
assert.match(alumniSource, /requestAlumni\("\/api\/alumni\/tracer"\)/,
  'Alumni tracer study must load persisted answers from its authenticated backend route.');
assert.match(alumniSource, /tab === "community"\s*&&\s*ALUMNI_EVENTS_RUNTIME_ENABLED\s*\?\s*<AlumniCommunityPanel/,
  'Alumni community must render its tenant-backed events and member panel only behind its dedicated runtime flag.');
assert.match(alumniSource, /requestAlumni\("\/api\/alumni\/events"\)/,
  'Alumni community events must load from its authenticated backend route.');
assert.match(alumniSource, /requestAlumni\(`\/api\/alumni\/events\/\$\{encodeURIComponent\(item\.id\)\}\/status`/,
  'Alumni event status actions must use the tenant-scoped status route.');
assert.match(alumniSource, /Simpan kegiatan|Batalkan kegiatan/,
  'Alumni community must expose its persisted event management actions.');
assert.match(alumniSource, /requestAlumni\("\/api\/donation\/snapshot"\)/,
  'Alumni donations must read its backend module instead of demo data.');
const librarySource = fs.readFileSync(path.join(root, 'src', 'pages', 'SupabaseLibraryManager.tsx'), 'utf8');
assert.match(librarySource, /id:\s*["']digital["']\s*,\s*label:\s*["']Perpustakaan Digital["']/,
  'The digital library submenu must remain visible when the Storage feature flag is closed.');
assert.match(librarySource, /effectiveActiveTab === "digital" && !digitalAssetsEnabled && <ERPFeatureStatus/,
  'The digital library must explain its closed Storage gate instead of appearing to disappear.');
const archiveImportPolicy = fs.readFileSync(path.join(root, 'src', 'runtimeBackend.ts'), 'utf8');
assert.match(archiveImportPolicy, /export const legacyArchiveImportEnabled = false/,
  'Firestore archive imports must remain disabled after the no-copy decision.');
const serverSource = fs.readFileSync(path.join(root, 'server.ts'), 'utf8');
assert.equal(
  sanitizePublicErrorPayload({ error: 'Runtime Akademik Supabase belum diaktifkan operator.' }).error,
  GENERIC_PUBLIC_ERROR,
  'Internal runtime and provider details must not reach a user-facing API error.',
);
assert.equal(
  sanitizePublicErrorPayload({ error: 'SQLSTATE 23505: duplicate key value violates unique constraint' }, 500).error,
  'Layanan ini sedang mengalami kendala. Silakan coba kembali nanti.',
  'Server failures must not expose database error details.',
);
assert.equal(
  sanitizePublicErrorPayload({ code: '23505', error: 'duplicate key value violates unique constraint "students_tenant_nis_key"', details: 'Key (tenant_id, nis)=(private-tenant, private-value) already exists.' }, 409).details,
  GENERIC_PUBLIC_ERROR,
  'Database conflict details must not expose schema names or row values in client errors.',
);
assert.equal(
  sanitizePublicErrorPayload({ error: 'Data tidak ditemukan pada tenant ini.' }).error,
  'Data tidak ditemukan pada pesantren ini.',
  'Tenant terminology in user-facing errors must use pesantren language.',
);
assert.equal(
  sanitizePublicErrorPayload({ reason: 'Pencarian roster Tahfidz tidak valid.' }).reason,
  'Pencarian daftar santri Tahfidz tidak valid.',
  'Roster terminology in user-facing errors must use Indonesian.',
);
assert.match(serverSource, /res\.statusCode\s*>=\s*400\s*\?\s*sanitizePublicErrorPayload\(payload,\s*res\.statusCode\)/,
  'The API error copy sanitizer must apply to all failed JSON responses.');
for (const retiredServerCapability of [
  'firebase-admin', 'initializeApp', 'getFirestore', 'LEGACY_FIREBASE_ADMIN_ENABLED',
  'readLegacyFirestoreTenantRows', 'isLegacyArchiveImportEnabled',
]) {
  assert.ok(!serverSource.includes(retiredServerCapability),
    `The Supabase server must not retain the retired Firebase/import capability ${retiredServerCapability}.`);
}
assert.doesNotMatch(serverSource, /\b(?:firebase|firestore)\b/i,
  'The Supabase server must not retain Firebase or Firestore references.');
assert.doesNotMatch(serverSource, /SUPABASE_[A-Z0-9_]*IMPORT[A-Z0-9_]*_ENABLED/,
  'Archive import feature flags must not be able to reopen a retired server endpoint.');
assert.match(serverSource, /const financeBudgetRuntimeEnabled\s*=\s*String\(process\.env\.SUPABASE_FINANCE_BUDGET_RUNTIME_ENABLED\s*\|\|\s*["']{2}\)\.trim\(\)\.toLowerCase\(\)\s*===\s*["']true["']/,
  'RKAT runtime must remain disabled unless its explicit server-side flag is true.');
assert.match(serverSource, /app\.get\(["']\/api\/erp\/budget\/snapshot["'],\s*limitExpensiveRead,\s*requireAuth,[\s\S]*?if\s*\(!financeRuntimeEnabled\s*\|\|\s*!financeBudgetRuntimeEnabled\)/,
  'RKAT reads must require authentication and both Finance and budget runtime flags.');
assert.match(serverSource, /app\.post\(["']\/api\/erp\/budget\/mutations["'],\s*requireAuth,[\s\S]*?if\s*\(!financeRuntimeEnabled\s*\|\|\s*!financeBudgetRuntimeEnabled\)/,
  'RKAT writes must require authentication and both Finance and budget runtime flags.');
assert.match(serverSource, /const enterpriseUnitsRuntimeEnabled\s*=\s*String\(process\.env\.SUPABASE_ENTERPRISE_UNITS_RUNTIME_ENABLED\s*\|\|\s*["']{2}\)\.trim\(\)\.toLowerCase\(\)\s*===\s*["']true["']/,
  'Enterprise units runtime must remain disabled unless its explicit server-side flag is true.');
assert.match(serverSource, /app\.get\(["']\/api\/enterprise\/units\/snapshot["'],\s*limitExpensiveRead,\s*requireAuth,[\s\S]*?if\s*\(!enterpriseUnitsRuntimeEnabled\)/,
  'Enterprise unit reads must require authentication and the runtime gate.');
assert.match(serverSource, /app\.post\(["']\/api\/enterprise\/units\/mutations["'],\s*requireAuth,[\s\S]*?if\s*\(!enterpriseUnitsRuntimeEnabled\)/,
  'Enterprise unit writes must require authentication and the runtime gate.');
assert.match(serverSource, /app\.get\(["']\/api\/enterprise\/master-data\/unit-assignment\/unmapped["'],\s*requireAuth,[\s\S]*?if\s*\(!enterpriseUnitsRuntimeEnabled\s*\|\|\s*!masterDataRuntimeEnabled\)/,
  'Unit assignment queue reads must require authentication and both enterprise and Master Data runtime gates.');
assert.match(serverSource, /app\.post\(["']\/api\/enterprise\/master-data\/unit-assignment["'],\s*requireAuth,[\s\S]*?if\s*\(!enterpriseUnitsRuntimeEnabled\s*\|\|\s*!masterDataRuntimeEnabled\)/,
  'Unit assignment writes must require authentication and both enterprise and Master Data runtime gates.');
assert.match(serverSource, /app\.get\(["']\/api\/enterprise\/finance\/unit-assignment\/unmapped["'],\s*requireAuth,[\s\S]*?if\s*\(!enterpriseUnitsRuntimeEnabled\s*\|\|\s*!financeRuntimeEnabled\)/,
  'Finance unit mapping reads must require authentication and both enterprise and Finance runtime gates.');
assert.match(serverSource, /app\.post\(["']\/api\/enterprise\/finance\/unit-assignment["'],\s*requireAuth,[\s\S]*?if\s*\(!enterpriseUnitsRuntimeEnabled\s*\|\|\s*!financeRuntimeEnabled\)/,
  'Finance unit mapping writes must require authentication and both enterprise and Finance runtime gates.');
const retiredServerImportRoutes = new Set([
  '/api/ppdb/legacy/import', '/api/academic/legacy/import', '/api/cbt/legacy/import',
  '/api/cbt/legacy/settings-import', '/api/healthcare/legacy/import', '/api/ga/legacy/import',
  '/api/cooperative/legacy/catalog-import', '/api/cooperative/legacy/financial-import/preview',
  '/api/cooperative/legacy/financial-import/apply', '/api/marketplace/legacy/import',
  '/api/facility-bookings/legacy/import', '/api/lms/legacy/import', '/api/library/legacy/import',
  '/api/library/circulations/legacy/import', '/api/master-data/structures/migrate',
  '/api/master-data/students/migrate', '/api/boarding/permits/migrate',
  '/api/boarding/discipline/migrate', '/api/boarding/attendance/migrate',
  '/api/boarding/facility-ops/migrate', '/api/tahfidz/migration',
  '/api/communication/announcements/migrate', '/api/system/settings/migrate',
  '/api/system/settings/prepare', '/api/hris/legacy/employees/import',
  '/api/data-migrations/local-storage',
]);
const serverSourceFile = ts.createSourceFile('server.ts', serverSource, ts.ScriptTarget.Latest, true);
const retiredRouteHandlers = new Map();
function collectRetiredServerRoutes(node) {
  if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)
    && node.expression.name.text === 'post' && node.arguments.length >= 3
    && ts.isStringLiteral(node.arguments[0]) && retiredServerImportRoutes.has(node.arguments[0].text)) {
    assert.ok(!retiredRouteHandlers.has(node.arguments[0].text),
      `${node.arguments[0].text} must not be registered more than once.`);
    assert.equal(node.arguments[1].getText(serverSourceFile), 'requireAuth',
      `${node.arguments[0].text} must remain authenticated while returning its retired status.`);
    retiredRouteHandlers.set(node.arguments[0].text, node.arguments[2].getText(serverSourceFile));
  }
  ts.forEachChild(node, collectRetiredServerRoutes);
}
collectRetiredServerRoutes(serverSourceFile);
assert.deepEqual([...retiredRouteHandlers.keys()].sort(), [...retiredServerImportRoutes].sort(),
  'Every retired archive/data migration route must be present exactly once and no route may be silently re-enabled.');
for (const [route, handler] of retiredRouteHandlers) {
  assert.match(handler, /status\(410\)/, `${route} must permanently reject legacy imports.`);
  assert.match(handler, /LEGACY_ARCHIVE_IMPORT_REMOVED/,
    `${route} must return a stable machine-readable retirement code.`);
}
const archiveImportScreens = [
  'src/pages/MasterDataManager.tsx', 'src/pages/SettingsManager.tsx', 'src/pages/TahfidzManager.tsx',
  'src/components/SupabaseFacilityBooking.tsx', 'src/pages/CommunicationHubLegacy.tsx',
  'src/pages/SupabaseAcademicManager.tsx',
  'src/pages/SupabaseBoardingDisciplineManager.tsx',
  'src/pages/SupabaseBoardingFacilityOpsManager.tsx', 'src/pages/SupabaseBoardingPermitsManager.tsx',
  'src/pages/SupabaseCommunicationHub.tsx', 'src/pages/SupabaseHealthcareManager.tsx',
  'src/pages/SupabaseLMSManager.tsx', 'src/pages/SupabaseGeneralAffairsAssets.tsx',
  'src/pages/SupabaseCBTManager.tsx',
  'src/pages/SupabaseCooperativeManager.tsx', 'src/pages/SupabaseLibraryManager.tsx',
];
for (const relativePath of archiveImportScreens) {
  const source = fs.readFileSync(path.join(root, relativePath), 'utf8');
  assert.match(source, /legacyArchiveImportEnabled/, `${relativePath} must respect the global no-copy policy.`);
}
const boardingAttendanceSource = fs.readFileSync(path.join(root, 'src/pages/SupabaseBoardingAttendanceManager.tsx'), 'utf8');
assert.doesNotMatch(boardingAttendanceSource, /legacyArchiveImportEnabled/,
  'Boarding attendance must not expose a retired legacy import control.');
const importGateScreens = [
  { path: 'src/pages/SettingsManager.tsx', constant: 'SUPABASE_SYSTEM_SETTINGS_IMPORT' },
  { path: 'src/pages/TahfidzManager.tsx', constant: 'SUPABASE_TAHFIDZ_IMPORT' },
  { path: 'src/components/SupabaseFacilityBooking.tsx', constant: 'SUPABASE_FACILITY_BOOKINGS_IMPORT' },
  { path: 'src/pages/CommunicationHubLegacy.tsx', constant: 'SUPABASE_COMMUNICATION_IMPORT' },
];
for (const { path: relativePath, constant } of importGateScreens) {
  const source = fs.readFileSync(path.join(root, relativePath), 'utf8');
  const gate = new RegExp("const " + constant + "\\s*=\\s*legacyArchiveImportEnabled");
  assert.match(source, gate, relativePath + ' must require the global no-copy policy without an operator-facing archive-import flag.');
}

const settingsImportSource = fs.readFileSync(path.join(root, 'src/pages/SettingsManager.tsx'), 'utf8');
assert.match(settingsImportSource, /const runSettingsMigration = async \(apply: boolean\) => \{\s*if \(!SUPABASE_SYSTEM_SETTINGS \|\| !SUPABASE_SYSTEM_SETTINGS_IMPORT\) return;/,
  'Settings migration action must fail closed when archive import is disabled.');
const tahfidzImportSource = fs.readFileSync(path.join(root, 'src/pages/TahfidzManager.tsx'), 'utf8');
assert.match(tahfidzImportSource, /const handleTahfidzImport = async \(apply = false\) => \{\s*if \(!SUPABASE_TAHFIDZ_RUNTIME \|\| !SUPABASE_TAHFIDZ_IMPORT\) return;/,
  'Tahfidz migration action must fail closed when archive import is disabled.');
const facilityBookingSource = fs.readFileSync(path.join(root, 'src/components/SupabaseFacilityBooking.tsx'), 'utf8');
assert.match(facilityBookingSource, /const previewImport = async \(\) => \{\s*if \(!SUPABASE_FACILITY_BOOKINGS_IMPORT\) return;/,
  'Facility booking preview action must fail closed when archive import is disabled.');
assert.match(facilityBookingSource, /const applyImport = async \(\) => \{\s*if \(!SUPABASE_FACILITY_BOOKINGS_IMPORT\) return;/,
  'Facility booking apply action must fail closed when archive import is disabled.');

const sessionStorageAllowlist = new Set([
  'src/utils/pendingMutationId.ts',
  'src/utils/supabase.ts',
  'src/lib/offlineProfile.ts', // Session-scoped account pointer only, never profile payloads.
  'src/lib/offlineCbtDraft.ts', // Random tab identifier only, never answers.
  'src/components/PublicMarketplaceStorefront.tsx', // Random anonymous visit key only, never customer or order data.
]);
function isBrowserStorageObject(node, storageName) {
  return (ts.isIdentifier(node) && node.text === storageName)
    || (ts.isPropertyAccessExpression(node)
      && node.name.text === storageName
      && ts.isIdentifier(node.expression)
      && ['window', 'globalThis'].includes(node.expression.text));
}
function containsBrowserStorageObject(node, storageName) {
  if (isBrowserStorageObject(node, storageName)) return true;
  if (ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) {
    return containsBrowserStorageObject(node.expression, storageName);
  }
  return false;
}
function findBrowserPersistenceViolations(relativeFile, source) {
  const violations = [];
  if (/\b(?:window\s*\.\s*)?sessionStorage\b/.test(source)) {
    if (!sessionStorageAllowlist.has(relativeFile)) {
      violations.push(`${relativeFile}:unapproved sessionStorage`);
    }
  }

  const sourceFile = ts.createSourceFile(relativeFile, source, ts.ScriptTarget.Latest, true);
  function inspectStorage(node) {
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)
      && ['setItem', 'clear'].includes(node.expression.name.text)
      && containsBrowserStorageObject(node.expression.expression, 'localStorage')) {
      let enclosing = node.parent;
      while (enclosing && !ts.isFunctionDeclaration(enclosing)) enclosing = enclosing.parent;
      const preferenceOnly = relativeFile === 'src/lib/offlineOutbox.ts'
        && enclosing?.name?.text === 'setOfflineDeviceEnabled'
        && node.expression.name.text === 'setItem' && node.arguments.length === 2
        && ts.isIdentifier(node.arguments[0]) && node.arguments[0].text === 'key'
        && ts.isStringLiteral(node.arguments[1]) && node.arguments[1].text === '1';
      const sidebarPreference = relativeFile === 'src/components/Sidebar.tsx'
        && node.expression.name.text === 'setItem' && node.arguments.length === 2
        && node.arguments[0].getText(sourceFile) === 'preference'
        && node.arguments[1].getText(sourceFile) === 'String(collapsed)'
        && /const preference = "erp4\.sidebar\.collapsed";/.test(source);
      if (!preferenceOnly && !sidebarPreference) violations.push(`${relativeFile}:${node.expression.name.text}`);
    }
    if (ts.isBinaryExpression(node)
      && node.operatorToken.kind >= ts.SyntaxKind.FirstAssignment && node.operatorToken.kind <= ts.SyntaxKind.LastAssignment
      && containsBrowserStorageObject(node.left, 'localStorage')) {
      violations.push(`${relativeFile}:localStorage assignment`);
    }
    if (ts.isDeleteExpression(node) && containsBrowserStorageObject(node.expression, 'localStorage')) {
      violations.push(`${relativeFile}:localStorage delete`);
    }
    ts.forEachChild(node, inspectStorage);
  }
  inspectStorage(sourceFile);
  return violations;
}
const browserPersistenceViolations = [];
for (const runtimeFile of visited) {
  if (!runtimeFile.startsWith(path.join(root, 'src') + path.sep)) continue;
  const relativeFile = path.relative(root, runtimeFile).replaceAll('\\', '/');
  const source = fs.readFileSync(runtimeFile, 'utf8');
  browserPersistenceViolations.push(...findBrowserPersistenceViolations(relativeFile, source));
}
assert.deepEqual(browserPersistenceViolations, [],
  `Operational records must persist through the tenant backend, not browser localStorage:\n${browserPersistenceViolations.join('\n')}`);
assert.deepEqual(
  findBrowserPersistenceViolations('src/pages/Unsafe.tsx', "localStorage.setItem('students', JSON.stringify(students));"),
  ['src/pages/Unsafe.tsx:setItem'],
  'The browser persistence policy must reject a localStorage record-write regression.',
);
assert.deepEqual(
  findBrowserPersistenceViolations('src/components/Sidebar.tsx', "localStorage.setItem('students', JSON.stringify(students));"),
  ['src/components/Sidebar.tsx:setItem'],
  'The sidebar preference exception must reject operational records.',
);
const offlinePreferenceSource = fs.readFileSync(path.join(root, 'src/lib/offlineOutbox.ts'), 'utf8');
assert.match(offlinePreferenceSource, /const key = "erp4\.offline-enabled\." \+ offlineScopeKey\(scope\)/,
  'Only a scoped boolean preference may be written to localStorage.');
const offlineProfileSource = fs.readFileSync(path.join(root, 'src/lib/offlineProfile.ts'), 'utf8');
assert.match(offlineProfileSource, /sessionStorage\.setItem\(POINTER, JSON\.stringify\(scope\)\)/,
  'The offline session pointer must contain only the account scope.');
assert.doesNotMatch(offlineProfileSource.replace(/sessionStorage\.(?:setItem\(POINTER, JSON\.stringify\(scope\)\)|getItem\(POINTER\)|removeItem\(POINTER\))/g, ''), /\bsessionStorage\b/,
  'The offline profile must never persist payloads in sessionStorage.');
const cbtDraftSource = fs.readFileSync(path.join(root, 'src/lib/offlineCbtDraft.ts'), 'utf8');
assert.match(cbtDraftSource, /const tabKey = "erp4\.cbt-draft-tab"/);
assert.match(cbtDraftSource, /const candidates = \[\.\.\.\(previous && uuid\.test\(previous\) \? \[previous\] : \[\]\), crypto\.randomUUID\(\)\]/);
assert.doesNotMatch(cbtDraftSource.replace(/sessionStorage\.(?:getItem\(tabKey\)|setItem\(tabKey, id\))/g, ''), /\bsessionStorage\b/,
  'CBT sessionStorage may contain only the random tab pointer, never answers.');
const publicMarketplaceSource = fs.readFileSync(path.join(root, 'src/components/PublicMarketplaceStorefront.tsx'), 'utf8');
assert.match(publicMarketplaceSource, /function uuid\(\)[\s\S]*globalThis\.crypto\.randomUUID\(\)/,
  'The public Marketplace visit key must be generated randomly in the browser.');
assert.match(publicMarketplaceSource, /sessionStorage\.getItem\("erp4\.public-marketplace-session"\)/);
assert.match(publicMarketplaceSource, /sessionStorage\.setItem\("erp4\.public-marketplace-session", created\)/);
assert.doesNotMatch(publicMarketplaceSource.replace(/sessionStorage\.(?:getItem\("erp4\.public-marketplace-session"\)|setItem\("erp4\.public-marketplace-session", created\))/g, ''), /\bsessionStorage\b/,
  'Marketplace session storage may contain only a random anonymous visit key, never customer or order data.');
const structureRegistrationSource = fs.readFileSync(path.join(root, 'src/components/StructureRegistrationForm.tsx'), 'utf8');
assert.doesNotMatch(structureRegistrationSource, /Runtime Supabase Master Data|berhasil disimpan ke Supabase|Diterbitkan backend saat disimpan/,
  'Customer-facing structure forms must not expose provider or implementation details.');
const customerCopyGuards = [
  { path: 'src/components/MasterDataTransferModal.tsx', pattern: /ke tenant aktif\?|pada tenant yang dapat diakses/i },
  { path: 'src/components/SupabaseReferenceCatalogManager.tsx', pattern: /jenjang tenant|unik per tenant/i },
  { path: 'src/pages/SupabaseAcademicManager.tsx', pattern: /Sesi Supabase tidak ditemukan|Data Akademik Supabase belum|tenant Supabase|Memuat data tenant|tenant ini|arsip tenant/i },
  { path: 'src/pages/SupabaseCommunicationHub.tsx', pattern: /Sesi Supabase tidak ditemukan|Layanan Komunikasi Supabase|tenant Supabase|tenant ini|runtime Asrama|Admin tenant|dalam tenant/i },
  { path: 'src/pages/SupabaseDocumentManager.tsx', pattern: /Sesi Supabase tidak ditemukan|per tenant|tenant aktif|Naming Series tenant/i },
  { path: 'src/pages/SupabaseGeneralAffairManager.tsx', pattern: /Sesi Supabase tidak ditemukan|data tenant|inventaris tenant|ledger inventaris|belum punya API|runtime/i },
  { path: 'src/pages/SupabaseLMSManager.tsx', pattern: /Sesi Supabase tidak tersedia|tenant Supabase|LMS Supabase|arsip Firebase|data LMS tenant|profil tenant|kursus tenant|snapshot tenant|katalog tenant|Admin tenant/i },
  { path: 'src/pages/SupabasePpdbManager.tsx', pattern: /Sesi Supabase tidak ditemukan|calon santri Supabase|tenant aktif diperlukan|Backend belum|Admin tenant|calon santri tenant|tenant ini|transaksi Supabase/i },
  { path: 'src/pages/SupabaseCrmManager.tsx', pattern: /WA_GATEWAY_API_KEY|broadcastStatus\.endpoint|OpenWA Easy|Memeriksa konfigurasi OpenWA/i },
  { path: 'src/pages/SupabaseCBTManager.tsx', pattern: /pesantren key yang cocok|Simpan ke|\. sistem memindai/i },
];
for (const { path: relativePath, pattern } of customerCopyGuards) {
  const source = fs.readFileSync(path.join(root, relativePath), 'utf8');
  assert.doesNotMatch(source, pattern, `${relativePath} must keep technical operator copy out of customer screens.`);
}
console.log(`Supabase-only module routing passed (${expectedRoutes.size} Supabase routes; PPOB/ecosystem excluded; ${retiredRouteHandlers.size} retired migration routes closed).`);
console.log('Browser persistence policy passed (only scoped preferences in localStorage; sessionStorage limited to Supabase Auth and temporary idempotency keys).');





