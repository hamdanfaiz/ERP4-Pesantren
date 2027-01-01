import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID, randomBytes, randomInt } from 'node:crypto';
import { createServer } from 'node:net';
import { createClient } from '@supabase/supabase-js';
import { tsImport } from 'tsx/esm/api';
import { assertSyntheticUatTarget, getSupabaseTestEnvironment } from './supabase-test-environment.mjs';
import { isolateSyntheticTenantFixture } from './synthetic-tenant-fixture.mjs';

// The integration runner accepts only the isolated local GitHub database or explicitly opted-in VQE.
// Audit records require suspending fixtures after the run.
const requestedTarget = process.env.ERP4_SUPABASE_TEST_TARGET;
if (requestedTarget !== 'local' && requestedTarget !== 'staging') {
  throw new Error('Uji memerlukan target local CI atau staging VQE yang diizinkan.');
}
const { url, anonKey, serviceKey, target } = getSupabaseTestEnvironment({ allowStagingWrites: true });
assertSyntheticUatTarget(target, url);
const options = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(url, serviceKey, options);
const tenantIds = [], userIds = [];
let server;
let browserLogin;
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
async function portNumber() {
  const listener = createServer();
  await new Promise((resolve, reject) => listener.once('error', reject).listen(0, '127.0.0.1', resolve));
  const port = listener.address().port;
  await new Promise((resolve, reject) => listener.close(error => error ? reject(error) : resolve()));
  return port;
}
async function tenant() {
  const id = randomUUID();
  const { error } = await admin.from('tenants').insert({
    id, slug: 'acc-uat-' + id.slice(0, 12), name: 'UAT Akuntansi Sintetis', status: 'active',
  });
  if (error) throw new Error('Pembuatan tenant uji gagal.');
  tenantIds.push(id);
  return id;
}
async function account(tenantId) {
  const id = randomUUID(), email = 'accounting-uat-' + id + '@example.test', password = 'Uat-' + randomUUID() + '-Aa1!';
  const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (created.error || !created.data.user) throw new Error('Pembuatan akun uji gagal.');
  const uid = created.data.user.id;
  userIds.push(uid);
  const profile = await admin.from('profiles').insert({ user_id: uid, tenant_id: tenantId, email,
    display_name: 'UAT Akuntansi', role: 'admin', status: 'active', module_permissions: {} });
  if (profile.error) throw new Error('Pembuatan profil uji gagal.');
  const login = await createClient(url, anonKey, options).auth.signInWithPassword({ email, password });
  if (login.error || !login.data.session) throw new Error('Login uji gagal.');
  if (!browserLogin) browserLogin = { email, password, uid };
  return login.data.session.access_token;
}
try {
  const t = await tenant(), maker = await account(t), checker = await account(t);
  const outsider = await account(await tenant());
  const port = await portNumber(), origin = 'http://127.0.0.1:' + port;
  server = spawn(process.execPath, ['--import', 'tsx', 'server.ts'], {
    cwd: process.cwd(), windowsHide: true, stdio: 'ignore',
    env: { ...process.env, HOST: '127.0.0.1', PORT: String(port), NODE_ENV: 'development', DISABLE_HMR: 'true',
      SUPABASE_URL: url, SUPABASE_SECRET_KEY: serviceKey, SUPABASE_SERVICE_ROLE_KEY: '',
      VITE_SUPABASE_URL: url, VITE_SUPABASE_PUBLISHABLE_KEY: anonKey,
      SUPABASE_FINANCE_RUNTIME_ENABLED: 'true', SUPABASE_FINANCE_BUDGET_RUNTIME_ENABLED: 'true',
      SUPABASE_ACCOUNTING_RUNTIME_ENABLED: 'true', VITE_SUPABASE_ACCOUNTING_RUNTIME_ENABLED: 'true',
      SUPABASE_DONATION_RUNTIME_ENABLED: 'true', ERP4_ACCOUNTING_UAT_DIAGNOSTICS: 'true' },
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  server.stderr?.setEncoding('utf8');
  server.stderr?.on('data', chunk => {
    for (const line of String(chunk).split(/\r?\n/)) {
      if (line.includes('Accounting UAT diagnostic:') || line.includes('ERP4 Supabase identity store unavailable')) console.error(line);
    }
  });
  const deadline = Date.now() + 90000;
  let ready = false;
  while (Date.now() < deadline && server.exitCode === null) {
    try {
      const response = await fetch(origin + '/api/erp/accounting/snapshot');
      ready = response.status === 401;
      await response.body?.cancel();
      if (ready) break;
    } catch { /* Wait for the isolated local server. */ }
    await pause(250);
  }
  assert.ok(ready, 'Server uji lokal belum siap.');
  async function api(path, token, payload, expected = 200) {
    const response = await fetch(origin + '/api/erp/accounting/' + path, {
      method: payload ? 'POST' : 'GET', redirect: 'error',
      headers: { ...(token ? { Authorization: 'Bearer ' + token } : {}),
        ...(payload ? { 'Content-Type': 'application/json' } : {}) },
      ...(payload ? { body: JSON.stringify(payload) } : {}),
    });
    const body = await response.json().catch(() => ({}));
    assert.equal(response.status, expected, path + ' HTTP ' + response.status + (body.error ? ': ' + body.error : ''));
    return body;
  }
  async function donationApi(path, token, payload, expected = 200) {
    const response = await fetch(origin + path, {
      method: payload === undefined ? 'GET' : 'POST', redirect: 'error',
      headers: { ...(token ? { Authorization: 'Bearer ' + token } : {}),
        ...(payload === undefined ? {} : { 'Content-Type': 'application/json' }) },
      ...(payload === undefined ? {} : { body: JSON.stringify(payload) }),
    });
    const body = await response.json().catch(() => ({}));
    assert.equal(response.status, expected, path + ' HTTP ' + response.status + (body.error ? ': ' + body.error : ''));
    return body;
  }
  async function mutate(route, token, payload, expected = 200) {
    return api(route, token, { requestId: randomUUID(), payload }, expected);
  }
  async function race(route, token, payloads, expected) {
    const results = await Promise.all(payloads.map(async payload => {
      const response = await fetch(origin + '/api/erp/accounting/' + route, {
        method: 'POST', redirect: 'error', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ requestId: randomUUID(), payload }),
      });
      const body = await response.json().catch(() => ({}));
      return { status: response.status, body };
    }));
    assert.deepEqual(results.map(r => r.status).sort((a, b) => a - b), expected, 'Permintaan bersaing harus menghasilkan satu keberhasilan.');
    return results;
  }
  async function compete(route, token, payload, expected = [200, 409]) {
    const results = await race(route, token, [payload, payload], expected);
    return results.find(r => r.status === 200).body;
  }
  const base = payload => ({ ...payload, entityId: entity });
  await api('snapshot', null, null, 401);
  const natureEntity = (await mutate('mutations', maker, { action: 'create_entity', code: 'NAT', name: 'Entitas pengungkapan uji' })).id;
  const natureBase = p => ({ ...p, entityId: natureEntity });
  const natureAccount = async (code, name, kind, normalSide) => (await mutate('mutations', maker,
    natureBase({ action: 'create_account', code, name, kind, normalSide, postingAllowed: true }))).id;
  const natureCash = await natureAccount('1', 'Kas', 'asset', 'debit');
  const natureExpense = await natureAccount('5', 'Beban penyusutan', 'expense', 'debit');
  const naturePeriod = (await mutate('mutations', maker, natureBase({ action: 'create_period', name: '2026',
    startsOn: '2026-01-01', endsOn: '2026-12-31' }))).id;
  const natureJournal = (await mutate('mutations', maker, natureBase({ action: 'create_journal', date: '2026-06-01',
    description: 'Pengungkapan uji', lines: [{ accountId: natureExpense, debit: '100', credit: '0' },
      { accountId: natureCash, debit: '0', credit: '100' }] }))).id;
  await mutate('mutations', checker, natureBase({ action: 'post_journal', id: natureJournal }));
  const naturePolicy = (await mutate('presentation-mutations', maker, natureBase({ action: 'create', name: 'Kebijakan uji',
    rationale: 'Dasar uji', mappings: [{ accountId: natureExpense, category: 'operating' }] }))).id;
  await mutate('presentation-mutations', checker, natureBase({ action: 'approve', id: naturePolicy }));
  await mutate('mutations', maker, natureBase({ action: 'close_period', id: naturePeriod, reason: 'Tutup uji' }));
  const naturePayload = natureBase({ policyId: naturePolicy, periodId: naturePeriod, previousId: null,
    configuration: { explanation: 'Beban uji', mappings: [{ accountId: natureExpense, nature: 'depreciation',
      mode: 'function', line: 'Administrasi' }], supplements: [] } });
  const naturePreview = await api('expense-nature-preview', maker, naturePayload);
  assert.equal(naturePreview.current.unmapped, 0);
  assert.equal(naturePreview.current.rows[0].amount, '100');
  const natureNote = (await mutate('expense-nature-mutations', maker, { action: 'create', ...naturePayload })).id;
  await mutate('expense-nature-mutations', maker, natureBase({ action: 'approve', id: natureNote }), 409);
  await mutate('expense-nature-mutations', checker, natureBase({ action: 'approve', id: natureNote }));
  const natureList = 'expense-nature?' + new URLSearchParams({ entity: natureEntity });
  assert.equal((await api(natureList, maker)).notes[0].id, natureNote);
  assert.ok((await api(natureList, maker)).notes[0].approved_at);
  await api(natureList, outsider, null, 404);
  const dimEntity = (await mutate('mutations', maker, { action: 'create_entity', code: 'DIM', name: 'Entitas dimensi uji' })).id;
  const dimBase = payload => ({ ...payload, entityId: dimEntity });
  const cc = (await mutate('mutations', maker, dimBase({ action: 'create_dimension', dimensionKind: 'cost_center', code: 'CC', name: 'Pusat biaya uji' }))).id;
  const project = (await mutate('mutations', maker, dimBase({ action: 'create_dimension', dimensionKind: 'project', code: 'PR', name: 'Proyek uji' }))).id;
  const dimCash = (await mutate('mutations', maker, dimBase({ action: 'create_account', code: '1', name: 'Kas',
    kind: 'asset', normalSide: 'debit', postingAllowed: true }))).id;
  const dimIncome = (await mutate('mutations', maker, dimBase({ action: 'create_account', code: '4', name: 'Pendapatan',
    kind: 'income', normalSide: 'credit', postingAllowed: true }))).id;
  const dimPeriod = (await mutate('mutations', maker, dimBase({ action: 'create_period', name: '2026',
    startsOn: '2026-01-01', endsOn: '2026-12-31' }))).id;
  const dimJournal = (await mutate('mutations', maker, dimBase({ action: 'create_journal', date: '2026-11-01', description: 'Dimensi uji',
    lines: [{ accountId: dimCash, costCenterId: cc, projectId: project, debit: '100', credit: '0' },
      { accountId: dimIncome, costCenterId: cc, projectId: project, debit: '0', credit: '100' }] }))).id;
  await mutate('mutations', checker, dimBase({ action: 'post_journal', id: dimJournal }));
  const ledgerQuery = 'ledger?' + new URLSearchParams({ entity: dimEntity, account: dimCash, period: dimPeriod });
  const ledgerBefore = await api(ledgerQuery, maker);
  assert.equal(ledgerBefore.count, 1);
  assert.equal(ledgerBefore.closing, '100');
  await api(ledgerQuery, outsider, null, 400);
  const dimQuery = 'dimension-report?' + new URLSearchParams({ entity: dimEntity, period: dimPeriod, costCenter: cc, project });
  const dimReport = await api(dimQuery, maker);
  assert.equal(dimReport.count, 2);
  assert.ok(dimReport.revision);
  await api(dimQuery, outsider, null, 400);
  const dimReverse = (await mutate('mutations', maker, dimBase({ action: 'reverse_journal', id: dimJournal,
    date: '2026-11-02', description: 'Pembalik dimensi uji' }))).id;
  const dimDetail = await api('journal?' + new URLSearchParams({ entity: dimEntity, id: dimReverse }), maker);
  assert.ok(dimDetail.lines.every(l => l.costCenterId === cc && l.projectId === project));
  await mutate('mutations', checker, dimBase({ action: 'post_journal', id: dimReverse }));
  const ledgerAfter = await api(ledgerQuery, maker);
  assert.equal(ledgerAfter.count, 2);
  assert.equal(ledgerAfter.closing, '0');
  assert.notEqual(ledgerAfter.revision, ledgerBefore.revision);
  assert.notEqual((await api(dimQuery, maker)).revision, dimReport.revision);
  const taxAccount = (await mutate('mutations', maker, dimBase({ action: 'create_account', code: '2', name: 'Utang pajak',
    kind: 'liability', normalSide: 'credit', postingAllowed: true }))).id;
  async function dimPost(description, lines) {
    const id = (await mutate('mutations', maker, dimBase({ action: 'create_journal', date: '2026-11-05', description, lines }))).id;
    await mutate('mutations', checker, dimBase({ action: 'post_journal', id }));
    return id;
  }
  const taxJournal = await dimPost('Pajak uji', [{ accountId: dimCash, debit: '25', credit: '0' },
    { accountId: taxAccount, debit: '0', credit: '25' }]);
  const taxRule = (await mutate('tax-mutations', maker, dimBase({ action: 'create_rule', taxType: 'pph23', direction: 'payable',
    name: 'Pajak uji', legalBasis: 'Kebijakan sintetis', startsOn: '2026-01-01' }))).id;
  await mutate('tax-mutations', maker, dimBase({ action: 'approve_rule', id: taxRule }), 409);
  await mutate('tax-mutations', checker, dimBase({ action: 'approve_rule', id: taxRule }));
  const taxEntry = (await mutate('tax-mutations', maker, dimBase({ action: 'create_entry', ruleId: taxRule, date: '2026-11-05',
    journalId: taxJournal, lineNo: 2, baseAmount: '1000', taxAmount: '25', evidence: 'Bukti sintetis' }))).id;
  await mutate('tax-mutations', checker, dimBase({ action: 'approve_entry', id: taxEntry }));
  const settlement = await dimPost('Pelunasan pajak uji', [{ accountId: taxAccount, debit: '25', credit: '0' },
    { accountId: dimCash, debit: '0', credit: '25' }]);
  await mutate('tax-mutations', maker, dimBase({ action: 'settle', id: taxEntry, journalId: settlement, lineNo: 1, evidence: 'Bukti pelunasan uji' }));
  const taxQuery = 'tax?' + new URLSearchParams({ entity: dimEntity, starts: '2026-01-01', ends: '2026-12-31' });
  const taxReport = await api(taxQuery, maker);
  assert.equal(taxReport.entries[0].outstanding, '0');
  await api(taxQuery, outsider, null, 400);
  const correctionJournal = await dimPost('Pajak koreksi uji', [{ accountId: dimCash, debit: '10', credit: '0' },
    { accountId: taxAccount, debit: '0', credit: '10' }]);
  const correctionEntry = (await mutate('tax-mutations', maker, dimBase({ action: 'create_entry', ruleId: taxRule,
    date: '2026-11-05', journalId: correctionJournal, lineNo: 2, baseAmount: '400', taxAmount: '10', evidence: 'Bukti koreksi uji' }))).id;
  await mutate('tax-mutations', checker, dimBase({ action: 'approve_entry', id: correctionEntry }));
  const taxReversal = (await mutate('mutations', maker, dimBase({ action: 'reverse_journal', id: correctionJournal,
    date: '2026-11-06', description: 'Pembalik pajak uji' }))).id;
  await mutate('mutations', checker, dimBase({ action: 'post_journal', id: taxReversal }));
  const voidRequest = (await mutate('tax-mutations', maker, dimBase({ action: 'request_void', id: correctionEntry,
    journalId: taxReversal, lineNo: 2, reason: 'Koreksi sintetis' }))).id;
  await mutate('tax-mutations', checker, dimBase({ action: 'approve_void', id: voidRequest }));
  const correctedTax = (await api(taxQuery, maker)).entries.find(e => e.id === correctionEntry);
  assert.equal(correctedTax.voided, true);
  assert.equal(correctedTax.outstanding, '0');
  const policy = (await mutate('presentation-mutations', maker, dimBase({ action: 'create', name: 'Kebijakan uji',
    rationale: 'Klasifikasi sintetis', mappings: [{ accountId: dimIncome, category: 'operating' }] }))).id;
  await mutate('presentation-mutations', maker, dimBase({ action: 'approve', id: policy }), 409);
  await mutate('presentation-mutations', checker, dimBase({ action: 'approve', id: policy }));
  const presentation = await api('presentation?' + new URLSearchParams({ entity: dimEntity, policy, period: dimPeriod }), maker);
  assert.equal(presentation.rows.find(r => r.code === '4').category, 'operating');
  await mutate('mutations', maker, dimBase({ action: 'close_period', id: dimPeriod, reason: 'Tutup periode UKTM uji' }));
  const measurePayload = dimBase({ action: 'create', periodId: dimPeriod, policyId: policy, base: 'operating',
    name: 'Ukuran uji', explanation: 'Penjelasan perhitungan dan manfaat uji',
    items: [{ label: 'Penyesuaian uji', line: 'Pendapatan', reason: 'Alasan uji', amount: '5', tax: '1', nci: '0' }] });
  const measure = (await mutate('management-measures', maker, measurePayload)).id;
  await mutate('management-measures', maker, dimBase({ action: 'approve', id: measure }), 409);
  await mutate('management-measures', checker, dimBase({ action: 'approve', id: measure }));
  const measuresQuery = 'management-measures?' + new URLSearchParams({ entity: dimEntity });
  const measureRow = (await api(measuresQuery, maker)).measures.find(m => m.id === measure);
  assert.equal(measureRow.snapshot.measureAmount, '5');
  assert.ok(measureRow.approved_at);
  await api(measuresQuery, outsider, null, 404);
  const entity = (await mutate('mutations', maker, { action: 'create_entity', code: 'UAT', name: 'Badan hukum uji' })).id;
  await api('snapshot?entity=' + entity, outsider, null, 404);
  const cash = (await mutate('mutations', maker, base({ action: 'create_account', code: '1101', name: 'Kas',
    kind: 'asset', normalSide: 'debit', postingAllowed: true }))).id;
  const income = (await mutate('mutations', maker, base({ action: 'create_account', code: '4101', name: 'Pendapatan',
    kind: 'income', normalSide: 'credit', postingAllowed: true }))).id;
  const period = (await mutate('mutations', maker, base({ action: 'create_period', name: '2026',
    startsOn: '2026-01-01', endsOn: '2026-12-31' }))).id;
  const journalRequest = { requestId: randomUUID(), payload: base({ action: 'create_journal', date: '2026-11-01',
    description: 'Jurnal uji', lines: [{ accountId: cash, debit: '100', credit: '0' },
      { accountId: income, debit: '0', credit: '100' }] }) };
  const journalRetries = await Promise.all([api('mutations', maker, journalRequest), api('mutations', maker, journalRequest)]);
  assert.equal(journalRetries[0].id, journalRetries[1].id, 'Permintaan bersamaan membuat jurnal ganda.');
  const journal = journalRetries[0].id;
  await mutate('mutations', maker, base({ action: 'post_journal', id: journal }), 409);
  const postRequest = { requestId: randomUUID(), payload: base({ action: 'post_journal', id: journal }) };
  const postRetries = await Promise.all([api('mutations', checker, postRequest), api('mutations', checker, postRequest)]);
  assert.equal(postRetries[0].id, postRetries[1].id, 'Posting bersamaan tidak idempoten.');
  const template = (await mutate('report-mutations', maker, base({ action: 'create_template', name: 'Uji',
    mappings: [{ accountId: cash, section: 'asset', label: 'Kas', isCash: true },
      { accountId: income, section: 'income_without', label: 'Pendapatan' }] }))).id;
  await mutate('report-mutations', checker, base({ action: 'approve_template', id: template }));
  const cashbookQuery = 'cashbook-report?' + new URLSearchParams({ entity, template, period, account: cash });
  const cashbook = await api(cashbookQuery, maker);
  assert.equal(cashbook.opening, '0');
  assert.equal(cashbook.closing, '100');
  assert.equal(cashbook.rows[0].balance, '100');
  await api(cashbookQuery, outsider, null, 400);
  await mutate('report-mutations', maker, base({ action: 'tag_cashflow', journalId: journal, lineNo: 1,
    category: 'operating', reason: 'Penerimaan uji' }));
  const bank = (await mutate('bank-mutations', maker, base({ action: 'create', accountId: cash, reference: 'UAT',
    startsOn: '2026-11-01', endsOn: '2026-11-30', opening: '0', closing: '100',
    lines: [{ date: '2026-11-01', description: 'Penerimaan uji', amount: '100' }] }))).id;
  await mutate('bank-mutations', maker, base({ action: 'match', id: bank, lineNo: 1, journalId: journal, journalLine: 1 }));
  const groupEntity = (await mutate('mutations', maker, { action: 'create_entity', code: 'UAT-G', name: 'Badan hukum kelompok uji' })).id;
  const groupBase = payload => ({ ...payload, entityId: groupEntity });
  const groupPeriod = (await compete('mutations', maker, groupBase({ action: 'create_period', name: '2026',
    startsOn: '2026-01-01', endsOn: '2026-12-31' }), [200, 400])).id;
  const groupIncome = (await mutate('mutations', maker, groupBase({ action: 'create_account', code: '4101', name: 'Pendapatan',
    kind: 'income', normalSide: 'credit', postingAllowed: true }))).id;
  const groupCash = (await mutate('mutations', maker, groupBase({ action: 'create_account', code: '1102', name: 'Bank kelompok',
    kind: 'asset', normalSide: 'debit', postingAllowed: true }))).id;
  const raceEntity = (await mutate('mutations', maker, { action: 'create_entity', code: 'UAT-R', name: 'Badan hukum persaingan uji' })).id;
  const raceBase = payload => ({ ...payload, entityId: raceEntity });
  const racePeriod = (await mutate('mutations', maker, raceBase({ action: 'create_period', name: '2026',
    startsOn: '2026-01-01', endsOn: '2026-12-31' }))).id;
  const raceCash = (await mutate('mutations', maker, raceBase({ action: 'create_account', code: '1101', name: 'Kas',
    kind: 'asset', normalSide: 'debit', postingAllowed: true }))).id;
  const raceIncome = (await mutate('mutations', maker, raceBase({ action: 'create_account', code: '4101', name: 'Pendapatan',
    kind: 'income', normalSide: 'credit', postingAllowed: true }))).id;
  await race('mutations', maker, [raceBase({ action: 'close_period', id: racePeriod, reason: 'Uji persaingan' }),
    raceBase({ action: 'create_journal', date: '2026-11-01', description: 'Jurnal persaingan uji',
      lines: [{ accountId: raceCash, debit: '1', credit: '0' }, { accountId: raceIncome, debit: '0', credit: '1' }] })], [200, 409]);
  const groupJournals = [];
  for (const amount of ['40', '60']) {
    const id = (await mutate('mutations', maker, groupBase({ action: 'create_journal', date: '2026-11-02',
      description: 'Penerimaan kelompok uji', lines: [{ accountId: groupCash, debit: amount, credit: '0' },
        { accountId: groupIncome, debit: '0', credit: amount }] }))).id;
    if (amount === '40') await compete('mutations', checker, groupBase({ action: 'post_journal', id }));
    else await mutate('mutations', checker, groupBase({ action: 'post_journal', id }));
    groupJournals.push({ journalId: id, journalLine: 1 });
  }
  const groupBank = (await mutate('bank-mutations', maker, groupBase({ action: 'create', accountId: groupCash, reference: 'UAT-GRUP',
    startsOn: '2026-11-01', endsOn: '2026-11-30', opening: '0', closing: '100',
    lines: [{ date: '2026-11-02', description: 'Penerimaan kelompok', amount: '100' }] }))).id;
  const groupPayload = groupBase({ action: 'match_group', id: groupBank, lineNo: 1, lines: groupJournals });
  await mutate('bank-mutations', maker, { ...groupPayload, lines: [groupJournals[0], groupJournals[0]] }, 400);
  await mutate('bank-mutations', maker, { ...groupPayload, lines: [groupJournals[0], { journalId: journal, journalLine: 1 }] }, 400);
  const groupRequest = { requestId: randomUUID(), payload: groupPayload };
  const grouped = await Promise.all([api('bank-mutations', maker, groupRequest), api('bank-mutations', maker, groupRequest)]);
  assert.equal(grouped[0].id, grouped[1].id);
  const groupQuery = 'bank?' + new URLSearchParams({ entity: groupEntity, id: groupBank });
  const groupDetail = await api(groupQuery, maker);
  assert.equal(groupDetail.matchCounts['1'], 2);
  assert.equal(groupDetail.unmatchedGl.length, 0);
  await api(groupQuery, outsider, null, 404);
  await mutate('bank-mutations', maker, groupBase({ action: 'unmatch', id: groupBank, lineNo: 1 }));
  assert.equal((await api(groupQuery, maker)).unmatchedGl.length, 2);
  await compete('bank-mutations', maker, groupPayload);
  assert.equal((await api(groupQuery, maker)).matchCounts['1'], 2);
  const consolidationPayload = base({ action: 'create', entity_id: entity, title: 'Konsolidasi UAT', config: {
    members: [entity, groupEntity], starts_on: '2026-11-01', ends_on: '2026-11-30',
    mappings: [{ entity_id: groupEntity, account_id: groupCash, target_id: cash },
      { entity_id: groupEntity, account_id: groupIncome, target_id: income }],
    adjustments: [], no_adjustments_confirmed: true,
  } });
  const consolidationRequest = { requestId: randomUUID(), payload: consolidationPayload };
  const consolidationResults = await Promise.all([
    api('consolidation-mutations', maker, consolidationRequest), api('consolidation-mutations', maker, consolidationRequest),
  ]);
  assert.equal(consolidationResults[0].id, consolidationResults[1].id);
  const consolidationId = consolidationResults[0].id;
  const consolidationQuery = 'consolidation?' + new URLSearchParams({ entity, id: consolidationId });
  const consolidation = await api(consolidationQuery, maker);
  assert.equal(consolidation.current_source, true);
  assert.equal(consolidation.snapshot.rows.find(row => row.account_id === cash).closing, '200');
  await api(consolidationQuery, outsider, null, 404);
  await mutate('consolidation-mutations', maker, { action: 'approve', entity_id: entity, id: consolidationId }, 409);
  await mutate('consolidation-mutations', checker, { action: 'approve', entity_id: entity, id: consolidationId });
  assert.equal((await api(consolidationQuery, maker)).status, 'approved');
  await mutate('mutations', maker, groupBase({ action: 'close_period', id: groupPeriod, reason: 'Penutupan kelompok uji' }));
  await mutate('mutations', maker, base({ action: 'close_period', id: period, reason: 'Penutupan uji' }));
  await mutate('bank-mutations', checker, base({ action: 'approve', id: bank }));
  await mutate('bank-mutations', maker, groupBase({ action: 'approve', id: groupBank }), 409);
  await mutate('bank-mutations', checker, groupBase({ action: 'approve', id: groupBank }));
  await mutate('bank-mutations', maker, groupBase({ action: 'unmatch', id: groupBank, lineNo: 1 }), 409);
  const preview = await api('report-preview?' + new URLSearchParams({ entity, template, period }), maker);
  assert.equal(preview.balanced, true); assert.equal(preview.cashReconciled, true);
  const nonprofitPolicy = (await mutate('presentation-mutations', maker, base({ action: 'create', name: 'Kategori nonlaba uji',
    rationale: 'Pemetaan sintetis laporan pesantren', mappings: [{ accountId: income, category: 'operating' }] }))).id;
  await mutate('presentation-mutations', checker, base({ action: 'approve', id: nonprofitPolicy }));
  const nonprofitPresentation = await api('presentation?' + new URLSearchParams({ entity, policy: nonprofitPolicy, period }), maker);
  const { nonprofitCategoryReport } = await tsImport('../src/utils/accountingNonprofitCategories.ts', import.meta.url);
  const categorized = nonprofitCategoryReport(preview, nonprofitPresentation.rows, nonprofitPresentation.policy.version, 'UAT');
  assert.equal(categorized.rows.at(-1).at(-1).text, '100');
  await api('presentation?' + new URLSearchParams({ entity, policy: nonprofitPolicy, period }), outsider, null, 404);
  const report = (await mutate('report-mutations', maker, base({ action: 'save_report', templateId: template,
    periodId: period, notes: 'Catatan uji' }))).id;
  await mutate('report-mutations', checker, base({ action: 'approve_report', id: report }));
  const saved = await api('report-run?' + new URLSearchParams({ entity, id: report }), maker);
  assert.ok(saved.approved_by);
  const previousPeriod = (await mutate('mutations', maker, base({ action: 'create_period', name: '2025',
    startsOn: '2025-01-01', endsOn: '2025-12-31' }))).id;
  await mutate('mutations', maker, base({ action: 'close_period', id: previousPeriod, reason: 'Penutupan uji pembanding' }));
  const previousReport = (await mutate('report-mutations', maker, base({ action: 'save_report', templateId: template,
    periodId: previousPeriod, notes: 'Catatan pembanding uji' }))).id;
  await mutate('report-mutations', checker, base({ action: 'approve_report', id: previousReport }));
  const reportList = await api('reports?' + new URLSearchParams({ entity }), maker);
  assert.ok([report, previousReport].every(id => reportList.runs.some(r => r.id === id && r.approved_at)),
    'Daftar laporan terverifikasi belum tersedia untuk entitas uji.');
  // Exercise the operational donation source in the same synthetic tenant, after reporting.
  const nextPeriod = (await mutate('mutations', maker, base({ action: 'create_period', name: '2027',
    startsOn: '2027-01-01', endsOn: '2027-12-31' }))).id;
  assert.ok(nextPeriod);
  const fund = (await mutate('mutations', maker, base({ action: 'create_fund', code: 'UAT-D', name: 'Dana uji',
    restriction: 'external', terms: 'Tujuan uji' }))).id;
  const campaign = await donationApi('/api/donation/campaigns', maker, { action: 'create',
    title: 'Kampanye UAT Akuntansi', fundType: 'education', description: 'Data sintetis untuk UAT',
    targetAmount: 0, endDate: null, status: 'active', clientRequestId: randomUUID() }, 201);
  assert.ok(campaign.id, 'Kampanye uji gagal dibuat.');
  const donor = await donationApi('/api/donation/donors', maker, { action: 'create',
    fullName: 'Donatur sintetis UAT', donorType: 'community', status: 'active', clientRequestId: randomUUID() }, 201);
  assert.ok(donor.id, 'Profil donatur uji gagal dibuat.');
  const donationPayload = { donorId: donor.id, donorName: 'Donatur sintetis UAT', campaignId: campaign.id,
    amount: 125, fundType: 'education', paymentMethod: 'cash', receivedAt: '2027-01-02T08:00:00+07:00',
    clientRequestId: randomUUID() };
  const donation = await donationApi('/api/donation/transactions', maker, donationPayload, 201);
  assert.ok(donation.id, 'Donasi uji gagal dibuat.');
  const donationReplay = await donationApi('/api/donation/transactions', maker, donationPayload, 201);
  assert.equal(donationReplay.id, donation.id);
  assert.equal(donationReplay.replayed, true);
  const rule = (await mutate('donation-mutations', maker, base({ action: 'create_rule', campaignId: campaign.id,
    paymentMethod: 'cash', effectiveOn: '2027-01-01', debitAccountId: cash, creditAccountId: income,
    fundId: fund, rationale: 'Kebijakan uji sintetis' }))).id;
  await mutate('donation-mutations', maker, base({ action: 'approve_rule', id: rule }), 409);
  await mutate('donation-mutations', checker, base({ action: 'approve_rule', id: rule }));
  const donationJournal = (await mutate('donation-mutations', maker, base({ action: 'create_journal',
    ruleId: rule, sourceId: donation.id }))).id;
  await mutate('donation-mutations', maker, base({ action: 'create_journal', ruleId: rule, sourceId: donation.id }), 409);
  await mutate('mutations', checker, base({ action: 'post_journal', id: donationJournal }));
  const donationPageQuery = 'donations?' + new URLSearchParams({ entity });
  const donationPage = await api(donationPageQuery, maker);
  const postedReceipt = donationPage.receipts.find(receipt => receipt.id === donation.id);
  assert.ok(postedReceipt, 'Penerimaan donasi tidak terbaca kembali dari API akuntansi.');
  assert.equal(Number(postedReceipt.amount), 125);
  assert.equal(postedReceipt.linked, true);
  const donationReconciliationQuery = 'donation-reconciliation?' + new URLSearchParams({
    entity, from: '2027-01-01', to: '2027-01-31', offset: '0',
  });
  const donationReconciliation = await api(donationReconciliationQuery, maker);
  assert.equal(donationReconciliation.count, 1);
  assert.equal(donationReconciliation.reviewCount, 0);
  assert.equal(Number(donationReconciliation.groups[0].gross), 125);
  assert.equal(Number(donationReconciliation.groups[0].net), 125);
  assert.equal(donationReconciliation.rows[0].journalId, donationJournal);
  const donationSnapshot = await donationApi('/api/donation/snapshot', maker);
  const donorSummary = donationSnapshot.donors.find(item => item.id === donor.id);
  const donationRecord = donationSnapshot.donations.find(item => item.id === donation.id);
  assert.ok(donorSummary, 'Profil donatur tidak dibaca kembali melalui API modul.');
  assert.equal(donorSummary.lifetime, 125);
  assert.equal(donorSummary.count, 1);
  assert.ok(donationRecord, 'Penerimaan donasi tidak dibaca kembali melalui API modul.');
  assert.equal(donationRecord.amountExact, '125.00');
  assert.equal(donationRecord.donorName, 'Donatur sintetis UAT');
  const { buildDonationReceiptReport } = await tsImport('../src/lib/donationReceiptReport.ts', import.meta.url);
  const donorReceiptReport = buildDonationReceiptReport(donationSnapshot.donations, '2027-01-01', '2027-01-31', 'Asia/Jakarta');
  assert.equal(donorReceiptReport.count, 1);
  assert.equal(donorReceiptReport.total, '125.00');
  const foreignDonationSnapshot = await donationApi('/api/donation/snapshot', outsider);
  assert.equal(foreignDonationSnapshot.donors.length, 0);
  assert.equal(foreignDonationSnapshot.donations.length, 0);
  assert.equal(foreignDonationSnapshot.summary.totalConfirmed, 0);
  const limitedToken = await account(t);
  const limitedId = userIds.at(-1);
  const limitedProfile = await admin.from('profiles').update({ module_permissions: {
    donation: true, 'donation.tab.overview': true, 'donation.tab.transactions': true,
    'donation.tab.donors': false, 'donation.field.donor-identities': false,
    'donation.field.donation-amounts': false, 'donation.field.receipt-identifiers': false,
    'donation.field.transaction-notes': false, 'donation.field.campaign-financials': false,
  } }).eq('tenant_id', t).eq('user_id', limitedId);
  assert.ok(!limitedProfile.error, 'Pembatasan field uji gagal disimpan.');
  const limitedSnapshot = await donationApi('/api/donation/snapshot', limitedToken);
  assert.equal(limitedSnapshot.donors.length, 0);
  const limitedCampaign = limitedSnapshot.campaigns.find(item => item.id === campaign.id);
  assert.ok(limitedCampaign, 'Kampanye tanpa data finansial harus tetap dapat dibaca.');
  assert.equal(limitedCampaign.target, 0);
  assert.equal(limitedCampaign.current, 0);
  const limitedDonation = limitedSnapshot.donations.find(item => item.id === donation.id);
  assert.ok(limitedDonation, 'Baris penerimaan tanpa identitas masih harus tersedia untuk role terbatas.');
  assert.equal(limitedDonation.donor_id, null);
  assert.equal(limitedDonation.donorName, 'Identitas dibatasi');
  assert.equal(limitedDonation.amount, 0);
  assert.equal(limitedDonation.amountExact, null);
  assert.equal(limitedDonation.receipt_number, '');
  assert.equal(limitedDonation.reference_note, '');
  assert.equal(limitedDonation.void_reason, null);
  assert.equal(limitedSnapshot.summary.totalConfirmed, 0);
  await donationApi('/api/donation/transactions', limitedToken, { donorName: 'Donatur anonim', amount: 125,
    fundType: 'education', paymentMethod: 'cash', receivedAt: '2027-01-02T08:00:00+07:00',
    clientRequestId: randomUUID() }, 403);
  await donationApi('/api/donation/donors', limitedToken, { action: 'create', fullName: 'Tidak diizinkan',
    donorType: 'community', status: 'active', clientRequestId: randomUUID() }, 403);
  const foreignDonationRead = await fetch(origin + '/api/erp/accounting/' + donationReconciliationQuery, {
    headers: { Authorization: 'Bearer ' + outsider }, redirect: 'error',
  });
  assert.ok(foreignDonationRead.status >= 400 && foreignDonationRead.status < 500,
    'Tenant lain tidak boleh membaca rekonsiliasi donasi.');
  await foreignDonationRead.body?.cancel();
  const payableAccount = (await mutate('mutations', maker, base({ action: 'create_account', code: '2101',
    name: 'Utang pemasok', kind: 'liability', normalSide: 'credit', postingAllowed: true }))).id;
  const expense = (await mutate('mutations', maker, base({ action: 'create_account', code: '5101',
    name: 'Beban uji', kind: 'expense', normalSide: 'debit', postingAllowed: true }))).id;
  const supplier = (await mutate('payable-mutations', maker, base({ action: 'create_supplier', code: 'SUP-UAT', name: 'Pemasok uji' }))).id;
  const invoicePayload = base({ action: 'create_invoice', supplierId: supplier, reference: 'INV-UAT',
    date: '2027-01-03', dueDate: '2027-01-20', amount: '100', debitAccountId: expense, liabilityAccountId: payableAccount });
  const payable = (await mutate('payable-mutations', maker, invoicePayload)).id;
  await mutate('payable-mutations', maker, invoicePayload, 409);
  const payableQuery = 'payables?' + new URLSearchParams({ entity, cutoff: '2027-02-01', offset: '0' });
  await api(payableQuery, outsider, null, 400);
  const invoice = (await api(payableQuery, maker)).payables.find(p => p.id === payable).journal_id;
  await mutate('mutations', checker, base({ action: 'post_journal', id: invoice }));
  const payment = (await mutate('payable-mutations', maker, base({ action: 'create_payment', payableId: payable,
    date: '2027-01-10', amount: '60', cashAccountId: cash }))).id;
  await mutate('mutations', checker, base({ action: 'post_journal', id: payment }));
  const aging = await api(payableQuery, maker);
  assert.equal(aging.aging.days1to30, '40');
  const reversal = (await mutate('payable-mutations', maker, base({ action: 'reverse_event',
    journalId: payment, date: '2027-01-11', reason: 'Koreksi uji' }))).id;
  await mutate('mutations', checker, base({ action: 'post_journal', id: reversal }));
  assert.equal((await api(payableQuery, maker)).aging.days1to30, '100');
  const assetAccount = (await mutate('mutations', maker, base({ action: 'create_account', code: '1501',
    name: 'Aset tetap', kind: 'asset', normalSide: 'debit', postingAllowed: true }))).id;
  const accumulated = (await mutate('mutations', maker, base({ action: 'create_account', code: '1590',
    name: 'Akumulasi penyusutan', kind: 'asset', normalSide: 'credit', postingAllowed: true }))).id;
  const basis = (await mutate('mutations', maker, base({ action: 'create_journal', date: '2027-01-01', description: 'Perolehan uji',
    lines: [{ accountId: assetAccount, debit: '1200', credit: '0' }, { accountId: cash, debit: '0', credit: '1200' }] }))).id;
  await mutate('mutations', checker, base({ action: 'post_journal', id: basis }));
  const category = await admin.from('tenant_reference_items').select('name').eq('tenant_id', t)
    .eq('domain', 'ga_asset_category').eq('status', 'active').limit(1).single();
  assert.ok(!category.error && category.data?.name, 'Kategori aset sintetis belum tersedia.');
  const facilityResult = await admin.rpc('manage_ga_facility', { p_tenant_id: t, p_actor_user_id: browserLogin.uid,
    p_item: { action: 'create', assetCode: 'AST-UAT', name: 'Aset sintetis', category: category.data.name,
      acquisitionValue: '1200', clientRequestId: randomUUID() } });
  assert.ok(!facilityResult.error && facilityResult.data?.id, 'Aset operasional uji gagal dibuat: ' +
    (facilityResult.error ? String(facilityResult.error.code) + ' ' + String(facilityResult.error.message).slice(0, 180) : 'respons tidak valid'));
  const register = (await mutate('fixed-asset-mutations', maker, base({ action: 'create_register', facilityId: facilityResult.data.id,
    basisJournalId: basis, basisLine: 1, assetAccountId: assetAccount, accumulatedAccountId: accumulated, expenseAccountId: expense,
    residual: '0', openingAccumulated: '0', startsOn: '2027-02-01', remainingMonths: 12, evidence: 'Kebijakan uji' }))).id;
  await mutate('fixed-asset-mutations', maker, base({ action: 'approve_register', assetId: register }), 409);
  await mutate('fixed-asset-mutations', checker, base({ action: 'approve_register', assetId: register }));
  const dep = (await mutate('fixed-asset-mutations', maker, base({ action: 'depreciate', assetId: register }))).id;
  await mutate('mutations', checker, base({ action: 'post_journal', id: dep }));
  const assets = await api('fixed-assets?' + new URLSearchParams({ entity }), maker);
  assert.equal(assets.assets.find(a => a.id === register).state.depreciation, '100');
  await api('fixed-assets?' + new URLSearchParams({ entity }), outsider, null, 404);
  const assetRollforward = 'fixed-asset-rollforward?' + new URLSearchParams({ entity, from: '2027-02-01', to: '2027-02-28' });
  const assetMovement = (await api(assetRollforward, maker)).rows.find(a => a.id === register);
  assert.equal(assetMovement.openingCost, '1200');
  assert.equal(assetMovement.depreciation, '100');
  assert.equal(assetMovement.bookValue, '1100');
  await api(assetRollforward, outsider, null, 404);
  await api('fixed-asset-rollforward?' + new URLSearchParams({ entity, from: '2027-03-01', to: '2027-02-28' }), maker, null, 400);
  const assetReconciliation = 'fixed-asset-reconciliation?' + new URLSearchParams({ entity, cutoff: '2027-02-28' });
  const assetBalances = (await api(assetReconciliation, maker)).rows;
  assert.equal(assetBalances.length, 2);
  assert.ok(assetBalances.every(row => row.difference === '0'));
  await api(assetReconciliation, outsider, null, 404);
  await api('fixed-asset-reconciliation?' + new URLSearchParams({ entity, cutoff: 'invalid' }), maker, null, 400);
  const unit = randomUUID();
  const unitResult = await admin.from('organization_units').insert({ id: unit, tenant_id: t, code: 'UAT-ACC',
    name: 'Unit UAT Akuntansi', unit_type: 'pesantren', created_by_user_id: browserLogin.uid, updated_by_user_id: browserLogin.uid });
  assert.ok(!unitResult.error, 'Unit uji gagal dibuat: ' + (unitResult.error?.code || '') + ' ' + (unitResult.error?.message || ''));
  await mutate('mutations', maker, base({ action: 'link_unit', unitId: unit }));
  // The 2025 and 2026 periods were closed by the reporting scenarios above.
  await mutate('mutations', maker, base({ action: 'create_period', name: '2024',
    startsOn: '2024-01-01', endsOn: '2024-12-31' }));
  // Synthetic candidate and paid bill exercise advance recognition without changing operational workflows.
  let sppGrade = await admin.from('tenant_reference_items').select('id,name').eq('tenant_id', t)
    .eq('domain', 'academic_grade_level').eq('status', 'active').limit(1).maybeSingle();
  if (!sppGrade.error && !sppGrade.data) sppGrade = await admin.from('tenant_reference_items').insert({ tenant_id: t,
    domain: 'academic_grade_level', code: 'UAT-' + randomUUID().slice(0, 8), name: 'Jenjang Uji Akuntansi',
    description: 'Jenjang sintetis untuk pengujian.', nis_grade_code: '07', status: 'active',
    created_by_user_id: browserLogin.uid, updated_by_user_id: browserLogin.uid }).select('id,name').single();
  assert.ok(!sppGrade.error && sppGrade.data?.id, 'Jenjang uji belum tersedia.');
  const sppCandidateId = randomUUID(), sppBillId = randomUUID(), sppLedgerId = randomUUID();
  const sppCandidate = await admin.from('candidates').insert({ id: sppCandidateId, tenant_id: t, registration_id: 'UAT-SPP',
    name: 'Calon Uji Akuntansi', grade: sppGrade.data.name, grade_level_reference_id: sppGrade.data.id,
    nik_ciphertext: '\\x' + 'ab'.repeat(44), nik_fingerprint: '\\x' + 'cd'.repeat(32), organization_unit_id: unit });
  assert.ok(!sppCandidate.error, 'Kandidat uji gagal dibuat: ' + (sppCandidate.error?.message || ''));
  const sppFee = await admin.from('tenant_reference_items').select('name').eq('tenant_id', t)
    .eq('domain', 'finance_fee_type').eq('code', 'SPP_BULANAN').eq('status', 'active').single();
  assert.ok(!sppFee.error && sppFee.data?.name, 'Jenis SPP uji belum tersedia.');
  const sppBill = await admin.from('finance_bills').insert({ id: sppBillId, tenant_id: t, candidate_id: sppCandidateId,
    student_name: 'Calon Uji Akuntansi', grade: sppGrade.data.name, fee_type: sppFee.data.name, period: 'UAT', amount: 100,
    paid_amount: 100, status: 'paid', payment_type: 'tuition', bill_date: '2024-11-02', due_date: '2024-11-12', paid_at: '2024-11-01',
    receipt_no: 'UAT-ACCOUNTING', created_by_user_id: browserLogin.uid, organization_unit_id: unit });
  assert.ok(!sppBill.error, 'Tagihan uji gagal dibuat: ' + (sppBill.error?.message || ''));
  const sppLedger = await admin.from('finance_ledger').insert({ id: sppLedgerId, tenant_id: t, source_id: sppBillId,
    source_type: 'bill', entry_type: 'income', amount: 100, posted_at: '2024-11-01T08:00:00+07:00',
    unit_id: unit, description: 'Penerimaan uji', actor_user_id: browserLogin.uid });
  assert.ok(!sppLedger.error, 'Penerimaan uji gagal dibuat: ' + (sppLedger.error?.message || ''));
  const receivable = (await mutate('mutations', maker, base({ action: 'create_account', code: '1201', name: 'Piutang SPP',
    kind: 'asset', normalSide: 'debit', postingAllowed: true }))).id;
  const advanceAccount = (await mutate('mutations', maker, base({ action: 'create_account', code: '2201', name: 'SPP diterima di muka',
    kind: 'liability', normalSide: 'credit', postingAllowed: true }))).id;
  async function sppRule(event, debitAccountId, creditAccountId) {
    const id = (await mutate('spp-mutations', maker, base({ action: 'create_rule', event, debitAccountId, creditAccountId,
      effectiveOn: '2024-01-01', rationale: 'Kebijakan sintetis' }))).id;
    await mutate('spp-mutations', checker, base({ action: 'approve_rule', id }));
    return id;
  }
  const advanceRule = await sppRule('advance', cash, advanceAccount), accrualRule = await sppRule('accrual', receivable, income);
  const advanceJournal = (await mutate('spp-mutations', maker, base({ action: 'create_from_source', ruleId: advanceRule,
    sourceId: sppLedgerId, date: '2024-11-01', description: 'Penerimaan di muka uji' }))).id;
  await mutate('mutations', checker, base({ action: 'post_journal', id: advanceJournal }));
  await mutate('spp-mutations', maker, base({ action: 'create_from_source', ruleId: accrualRule,
    sourceId: sppBillId, date: '2024-11-02', description: 'Akrual tanpa dasar uji' }), 409);
  const accrualJournal = (await mutate('spp-mutations', maker, base({ action: 'recognize_accrual', ruleId: accrualRule,
    sourceId: sppBillId, date: '2024-11-02', evidence: 'Dasar pengakuan SPP sintetis' }))).id;
  await mutate('mutations', checker, base({ action: 'post_journal', id: accrualJournal }));
  const advanceQuery = 'spp-advances?' + new URLSearchParams({ entity });
  assert.ok((await api(advanceQuery, maker)).some(x => x.source_id === sppLedgerId));
  await api(advanceQuery, outsider, null, 404);
  const applyRequest = { requestId: randomUUID(), payload: base({ action: 'apply_advance', sourceId: sppLedgerId, date: '2024-11-03' }) };
  const applied = await Promise.all([api('spp-mutations', maker, applyRequest), api('spp-mutations', maker, applyRequest)]);
  assert.equal(applied[0].id, applied[1].id);
  await mutate('spp-mutations', maker, applyRequest.payload, 409);
  await mutate('mutations', checker, base({ action: 'post_journal', id: applied[0].id }));
  assert.ok(!(await api(advanceQuery, maker)).some(x => x.source_id === sppLedgerId));
  const sppReconcile = 'spp-reconciliation?' + new URLSearchParams({ entity, cutoff: '2024-11-03' });
  const reconciled = (await api(sppReconcile, maker)).rows.find(x => x.id === sppBillId);
  assert.equal(reconciled.linked_gl_balance, '0'); assert.equal(reconciled.operational_balance, '0');
  const reverseAdvance = (await mutate('mutations', maker, base({ action: 'reverse_journal', id: advanceJournal,
    date: '2024-11-04', description: 'Koreksi uji' }))).id;
  await mutate('mutations', checker, base({ action: 'post_journal', id: reverseAdvance }), 409);
  const reverseApplication = (await mutate('mutations', maker, base({ action: 'reverse_journal', id: applied[0].id,
    date: '2024-11-04', description: 'Koreksi penerapan uji' }))).id;
  await mutate('mutations', checker, base({ action: 'post_journal', id: reverseApplication }));
  const corrected = (await api('spp-reconciliation?' + new URLSearchParams({ entity, cutoff: '2024-11-04' }), maker)).rows.find(x => x.id === sppBillId);
  assert.equal(corrected.linked_gl_balance, '100'); assert.ok(corrected.reversal_review > 0);
  const agingQuery = 'spp-reconciliation?' + new URLSearchParams({ entity, cutoff: '2027-05-01' });
  const sppAging = (await api(agingQuery, maker)).aging;
  assert.equal(sppAging.basis, 'due_date');
  assert.equal(sppAging.buckets.length, 6);
  assert.equal(sppAging.buckets[4].linkedGl, '100');
  assert.equal(sppAging.buckets[3].operational, '0');
  assert.deepEqual((await api(agingQuery + '&offset=100', maker)).aging, sppAging);
  await api(agingQuery, outsider, null, 400);
  await mutate('mutations', checker, base({ action: 'post_journal', id: reverseAdvance }));
  const budgetCategory = await admin.from('tenant_reference_items').select('name').eq('tenant_id', t)
    .eq('domain', 'finance_expense_category').eq('status', 'active').limit(1).single();
  assert.ok(!budgetCategory.error && budgetCategory.data?.name, 'Kategori anggaran uji belum tersedia.');
  const budgetRpc = (tokenUid, action, planId, payload) => admin.rpc('manage_tenant_finance_budget', {
    p_tenant_id: t, p_actor_user_id: tokenUid, p_expected_role: 'admin', p_action: action,
    p_plan_id: planId, p_payload: payload, p_client_request_id: randomUUID() });
  const budgetDraft = await budgetRpc(browserLogin.uid, 'save_draft', null, { unitId: unit, periodLabel: 'RKAT UAT',
    periodStart: '2027-01-01', periodEnd: '2027-12-31', notes: 'Uji sintetis',
    lines: [{ department: 'Unit UAT Akuntansi', category: budgetCategory.data.name, allocatedAmount: 1000 }] });
  assert.ok(!budgetDraft.error && budgetDraft.data?.planId, 'Rancangan RKAT uji gagal.');
  const approvedBudget = await budgetRpc(browserLogin.uid, 'approve', budgetDraft.data.planId, {});
  assert.ok(!approvedBudget.error, 'Persetujuan RKAT uji gagal.');
  const budgetQuery = 'budget?' + new URLSearchParams({ entity, plan: budgetDraft.data.planId });
  const budgetLines = (await api(budgetQuery, maker)).lines;
  const mapping = (await mutate('budget-mutations', maker, base({ action: 'create_mapping', planId: budgetDraft.data.planId,
    lineId: budgetLines[0].id, accountId: expense, rationale: 'Pemetaan uji' }))).id;
  await mutate('budget-mutations', maker, base({ action: 'approve_mapping', id: mapping }), 409);
  await mutate('budget-mutations', checker, base({ action: 'approve_mapping', id: mapping }));
  const expenseJournal = (await mutate('mutations', maker, base({ action: 'create_journal', date: '2027-05-01',
    description: 'Beban unit uji', lines: [{ accountId: expense, unitId: unit, debit: '200', credit: '0' },
      { accountId: cash, unitId: unit, debit: '0', credit: '200' }] }))).id;
  await mutate('mutations', checker, base({ action: 'post_journal', id: expenseJournal }));
  assert.equal((await api(budgetQuery, maker)).lines[0].actual, '200');
  const restrictedJournal = (await mutate('mutations', maker, base({ action: 'create_journal', date: '2027-06-01',
    description: 'Beban dana uji', lines: [{ accountId: expense, fundId: fund, debit: '200', credit: '0' },
      { accountId: cash, debit: '0', credit: '200' }] }))).id;
  await mutate('mutations', checker, base({ action: 'post_journal', id: restrictedJournal }), 409);
  const fundRule = (await mutate('fund-mutations', maker, base({ action: 'create_rule', fundId: fund, accountId: expense,
    startsOn: '2027-01-01', endsOn: '2027-12-31', ceiling: '300', evidence: 'Kontrak uji' }))).id;
  await mutate('fund-mutations', maker, base({ action: 'approve_rule', id: fundRule }), 409);
  await mutate('fund-mutations', checker, base({ action: 'approve_rule', id: fundRule }));
  await mutate('mutations', checker, base({ action: 'post_journal', id: restrictedJournal }));
  const fundData = await api('funds?' + new URLSearchParams({ entity }), maker);
  assert.equal(fundData.funds.find(f => f.id === fund).expense, '200');
  const activityQuery = 'restricted-fund-activity?' + new URLSearchParams({
    entity, from: '2027-06-01', to: '2027-06-30', fund, offset: '0',
  });
  const activity = await api(activityQuery, maker);
  const activityRow = activity.rows.find(r => r.id === fund);
  assert.deepEqual([activityRow.opening, activityRow.income, activityRow.expense,
    activityRow.netAssetMovement, activityRow.closing], ['125', '0', '200', '0', '-75']);
  assert.equal(activity.detail[0].journal_id, restrictedJournal);
  assert.equal(activity.detail.length, 1);
  await api(activityQuery, outsider, null, 404);
  await api(activityQuery.replace('2027-06-30', '2027-05-30'), maker, null, 400);
  const netAsset = (await mutate('mutations', maker, base({ action: 'create_account', code: '3101',
    name: 'Aset neto uji', kind: 'net_asset', normalSide: 'credit', postingAllowed: true }))).id;
  const freeFund = (await mutate('mutations', maker, base({ action: 'create_fund', code: 'UAT-B',
    name: 'Dana bebas uji', restriction: 'unrestricted' }))).id;
  const releaseJournal = (await mutate('mutations', maker, base({ action: 'create_journal', kind: 'adjustment',
    date: '2027-06-10', description: 'Reklasifikasi uji', lines: [
      { accountId: netAsset, fundId: fund, debit: '50', credit: '0' },
      { accountId: netAsset, fundId: freeFund, debit: '0', credit: '50' }] }))).id;
  await mutate('mutations', checker, base({ action: 'post_journal', id: releaseJournal }));
  const releaseQuery = 'restricted-releases?' + new URLSearchParams({ entity, from: '2027-06-01', to: '2027-06-30' });
  assert.ok((await api(releaseQuery, maker)).candidates.some(c => c.journal_id === releaseJournal));
  await api(releaseQuery, outsider, null, 404);
  const release = (await mutate('restricted-release-mutations', maker, base({ action: 'create',
    journalId: releaseJournal, evidence: 'Bukti pelepasan uji' }))).id;
  await mutate('restricted-release-mutations', maker, base({ action: 'approve', id: release }), 409);
  await mutate('restricted-release-mutations', checker, base({ action: 'approve', id: release }));
  assert.equal((await api(releaseQuery, maker)).entries.find(r => r.id === release).status, 'approved');
  const releaseReversal = (await mutate('mutations', maker, base({ action: 'reverse_journal', id: releaseJournal,
    date: '2027-07-01', description: 'Pembalikan uji' }))).id;
  await mutate('mutations', checker, base({ action: 'post_journal', id: releaseReversal }));
  const nextReleaseQuery = 'restricted-releases?' + new URLSearchParams({ entity, from: '2027-07-01', to: '2027-07-31' });
  assert.equal((await api(nextReleaseQuery, maker)).entries.find(r => r.id === release).reversal_date, '2027-07-01');
  const compound = (await mutate('mutations', maker, base({ action: 'create_journal', kind: 'adjustment',
    date: '2027-06-12', description: 'Reklasifikasi majemuk uji', lines: [
      { accountId: netAsset, fundId: fund, debit: '100', credit: '0' },
      { accountId: netAsset, fundId: freeFund, debit: '0', credit: '40' },
      { accountId: netAsset, fundId: freeFund, debit: '0', credit: '60' }] }))).id;
  await mutate('mutations', checker, base({ action: 'post_journal', id: compound }));
  const allocation = base({ action: 'create', journalId: compound, debitLine: 1, creditLine: 2,
    amount: '30', evidence: 'Bukti alokasi uji' });
  const reserved = await compete('restricted-release-mutations', maker, allocation);
  await mutate('restricted-release-mutations', checker, base({ action: 'approve', id: reserved.id }));
  const remaining = (await api(releaseQuery, maker)).allocation_candidates
    .find(r => r.journal_id === compound && r.debit_line_no === 1 && r.credit_line_no === 2);
  assert.equal(remaining.amount, '10');
  await mutate('restricted-release-mutations', maker, { ...allocation, amount: '11' }, 409);
  const releaseTemplate = (await mutate('report-mutations', maker, base({ action: 'create_template', name: 'Nonlaba pelepasan uji',
    profile: 'pesantren_2024', mappings: [
      { accountId: cash, section: 'asset', label: 'Kas', isCash: true },
      { accountId: netAsset, fundId: fund, section: 'net_with', label: 'Terikat' },
      { accountId: netAsset, fundId: freeFund, section: 'net_without', label: 'Bebas' }] }))).id;
  await mutate('report-mutations', checker, base({ action: 'approve_template', id: releaseTemplate }));
  const releasePreview = await api('report-preview?' + new URLSearchParams({ entity, template: releaseTemplate, period: nextPeriod }), maker);
  assert.deepEqual(releasePreview.releaseDisclosures.map(r => r.amount).sort(), ['-50', '30', '50']);
  const overLimit = (await mutate('mutations', maker, base({ action: 'create_journal', date: '2027-06-02',
    description: 'Beban melebihi batas uji', lines: [{ accountId: expense, fundId: fund, debit: '200', credit: '0' },
      { accountId: cash, debit: '0', credit: '200' }] }))).id;
  await mutate('mutations', checker, base({ action: 'post_journal', id: overLimit }), 409);
  const createdExpense = await admin.rpc('create_tenant_finance_expense_for_unit', {
    p_tenant_id: t, p_actor_user_id: browserLogin.uid, p_expected_role: 'admin', p_unit_id: unit,
    p_category: budgetCategory.data.name, p_description: 'Pengeluaran sintetis', p_department: 'Unit UAT Akuntansi',
    p_amount: 150, p_expense_date: '2027-07-01', p_requester_name: 'UAT Akuntansi', p_client_request_id: randomUUID() });
  assert.ok(!createdExpense.error && createdExpense.data?.expenseId, 'Pengeluaran uji gagal dibuat.');
  const checkerUser = await admin.auth.getUser(checker);
  assert.ok(checkerUser.data.user, 'Pemeriksa uji tidak ditemukan.');
  const approvedExpense = await admin.rpc('review_tenant_finance_expense', { p_tenant_id: t,
    p_actor_user_id: checkerUser.data.user.id, p_expected_role: 'admin', p_expense_id: createdExpense.data.expenseId,
    p_action: 'approve', p_rejection_reason: null, p_client_request_id: randomUUID() });
  assert.ok(!approvedExpense.error, 'Persetujuan pengeluaran uji gagal.');
  const expenseQuery = 'expenses?' + new URLSearchParams({ entity });
  const expenseData = await api(expenseQuery, maker);
  const source = expenseData.sources.find(s => s.expense_id === createdExpense.data.expenseId);
  assert.ok(source, 'Sumber pengeluaran terposting tidak ditemukan.');
  const expenseRule = (await mutate('expense-mutations', maker, base({ action: 'create_rule', unitId: unit,
    categoryId: source.category_id, debitAccountId: expense, creditAccountId: cash,
    startsOn: '2027-01-01', rationale: 'Kebijakan uji pengeluaran' }))).id;
  await mutate('expense-mutations', checker, base({ action: 'approve_rule', id: expenseRule }));
  const sourcedExpenseJournal = (await mutate('expense-mutations', maker, base({ action: 'create_journal',
    ruleId: expenseRule, ledgerId: source.ledger_id }))).id;
  await mutate('expense-mutations', maker, base({ action: 'create_journal', ruleId: expenseRule, ledgerId: source.ledger_id }), 409);
  await mutate('mutations', checker, base({ action: 'post_journal', id: sourcedExpenseJournal }));
  const stockAccount = (await mutate('mutations', maker, base({ action: 'create_account', code: '1301',
    name: 'Persediaan sarana', kind: 'asset', normalSide: 'debit', postingAllowed: true }))).id;
  const stockItem = await admin.rpc('manage_ga_inventory_item', { p_tenant_id: t, p_actor_user_id: browserLogin.uid,
    p_item: { action: 'create', name: 'Persediaan UAT', category: 'Alat Tulis Kantor', unit: 'Pcs', initialQuantity: 0, clientRequestId: randomUUID() } });
  assert.ok(!stockItem.error && stockItem.data?.id, 'Barang sarana uji gagal: ' + (stockItem.error?.code || '') + ' ' + (stockItem.error?.message || ''));
  const movement = await admin.rpc('adjust_ga_inventory_stock', { p_tenant_id: t, p_actor_user_id: browserLogin.uid,
    p_item_id: stockItem.data.id, p_delta: 2, p_reason: 'Penerimaan UAT', p_client_request_id: randomUUID() });
  assert.ok(!movement.error && movement.data?.id, 'Mutasi sarana uji gagal.');
  const stockQuery = 'inventory?' + new URLSearchParams({ entity });
  assert.ok((await api(stockQuery, maker)).sources.some(s => s.id === movement.data.id));
  await api(stockQuery, outsider, null, 404);
  const stockPayload = base({ action: 'create_journal', movementId: movement.data.id, unitId: unit,
    inventoryAccountId: stockAccount, counterpartAccountId: cash, unitCost: '1200.50', date: '2027-07-02', evidence: 'Bukti biaya UAT' });
  const stockJournal = (await mutate('inventory-mutations', maker, stockPayload)).id;
  await mutate('inventory-mutations', maker, stockPayload, 409);
  await mutate('mutations', maker, base({ action: 'post_journal', id: stockJournal }), 409);
  await mutate('mutations', checker, base({ action: 'post_journal', id: stockJournal }));
  const stockDetail = await api('journal?' + new URLSearchParams({ entity, id: stockJournal }), maker);
  assert.equal(stockDetail.lines[0].debit, '2401');
  let grade = await admin.from('tenant_reference_items').select('id').eq('tenant_id', t)
    .eq('domain', 'academic_grade_level').eq('status', 'active').limit(1).maybeSingle();
  if (!grade.error && !grade.data) grade = await admin.from('tenant_reference_items').insert({ tenant_id: t, domain: 'academic_grade_level',
    code: 'UAT-' + randomUUID().slice(0, 8), name: 'Jenjang Uji Akuntansi', description: 'Jenjang sintetis untuk pengujian.',
    nis_grade_code: '07', status: 'active',
    created_by_user_id: browserLogin.uid, updated_by_user_id: browserLogin.uid }).select('id').single();
  assert.ok(!grade.error && grade.data?.id, 'Jenjang santri uji gagal: ' + (grade.error?.code || '') + ' ' + (grade.error?.message || ''));
  const candidateId = randomUUID(), studentId = randomUUID();
  const identity = () => ({ nik_ciphertext: '\\x' + randomBytes(44).toString('hex'),
    nik_fingerprint: '\\x' + randomBytes(32).toString('hex') });
  const candidate = await admin.from('candidates').insert({ id: candidateId, tenant_id: t,
    registration_id: 'UAT-' + randomUUID().slice(0, 8), name: 'Santri UAT Akuntansi', grade: 'VII',
    grade_level_reference_id: grade.data.id, ...identity() });
  assert.ok(!candidate.error, 'Kandidat koperasi uji gagal.');
  const student = await admin.from('students').insert({ id: studentId, tenant_id: t, source_candidate_id: candidateId,
    nis: String(randomInt(1000000000, 2000000000)), name: 'Santri UAT Akuntansi', gender: 'L', grade: 'VII',
    grade_level_reference_id: grade.data.id, status: 'Active', ...identity() });
  assert.ok(!student.error, 'Santri koperasi uji gagal.');
  const wallet = await admin.from('cooperative_wallets').select('id').eq('tenant_id', t).eq('student_id', studentId).single();
  assert.ok(!wallet.error && wallet.data?.id, 'Dompet koperasi uji gagal.');
  const coopCategory = await admin.from('tenant_reference_items').insert({ tenant_id: t, domain: 'cooperative_product_category',
    code: 'UAT-' + randomUUID().slice(0, 8), name: 'Kategori Koperasi Uji', description: 'Kategori sintetis untuk pengujian.', status: 'active',
    created_by_user_id: browserLogin.uid, updated_by_user_id: browserLogin.uid }).select('id').single();
  assert.ok(!coopCategory.error && coopCategory.data?.id, 'Kategori koperasi uji gagal.');
  const productId = randomUUID();
  const product = await admin.from('cooperative_products').insert({ id: productId, tenant_id: t, sku: 'UAT-ACC',
    name: 'Produk UAT Akuntansi', category: 'Kategori Koperasi Uji', category_reference_id: coopCategory.data.id,
    stock_quantity: 10, cost_price: 40, unit_price: 100, client_request_id: randomUUID(),
    created_by: browserLogin.uid, updated_by: browserLogin.uid });
  assert.ok(!product.error, 'Produk koperasi uji gagal.');
  const topup = await admin.rpc('top_up_cooperative_wallet', { p_tenant_id: t, p_actor_user_id: browserLogin.uid,
    p_wallet_id: wallet.data.id, p_amount: 200, p_reference: 'Topup UAT', p_request_id: randomUUID() });
  assert.ok(!topup.error, 'Isi saldo koperasi uji gagal.');
  const sale = await admin.rpc('checkout_cooperative_wallet_sale', { p_tenant_id: t, p_actor_user_id: browserLogin.uid,
    p_wallet_id: wallet.data.id, p_items: [{ product_id: productId, quantity: 1 }], p_request_id: randomUUID() });
  assert.ok(!sale.error, 'Penjualan koperasi uji gagal.');
  const coopEntity = (await mutate('mutations', maker, { action: 'create_entity', code: 'UAT-K', name: 'Badan hukum koperasi uji' })).id;
  const coopBase = payload => ({ ...payload, entityId: coopEntity });
  const coopAccount = async (code, name, kind, normalSide) => (await mutate('mutations', maker,
    coopBase({ action: 'create_account', code, name, kind, normalSide, postingAllowed: true }))).id;
  const coopCash = await coopAccount('1101', 'Kas koperasi', 'asset', 'debit');
  const liability = await coopAccount('2102', 'Titipan santri', 'liability', 'credit');
  const revenue = await coopAccount('4101', 'Penjualan koperasi', 'income', 'credit');
  const cost = await coopAccount('5101', 'Beban pokok', 'expense', 'debit');
  const inventory = await coopAccount('1201', 'Persediaan koperasi', 'asset', 'debit');
  const coopUnit = randomUUID();
  const coopUnitResult = await admin.from('organization_units').insert({ id: coopUnit, tenant_id: t, code: 'UAT-K',
    name: 'Unit koperasi uji', unit_type: 'usaha', created_by_user_id: browserLogin.uid, updated_by_user_id: browserLogin.uid });
  assert.ok(!coopUnitResult.error, 'Unit koperasi uji gagal.');
  await mutate('mutations', maker, coopBase({ action: 'link_unit', unitId: coopUnit }));
  const coopQuery = 'cooperative?' + new URLSearchParams({ entity: coopEntity });
  const coopSources = (await api(coopQuery, maker)).sources;
  assert.ok(coopSources.length >= 2, 'Sumber koperasi uji belum lengkap.');
  const coopYear = coopSources[0].date.slice(0, 4);
  await mutate('mutations', maker, coopBase({ action: 'create_period', name: coopYear,
    startsOn: coopYear + '-01-01', endsOn: coopYear + '-12-31' }));
  for (const event of ['topup', 'sale']) {
    const source = coopSources.find(s => s.event === event);
    assert.ok(source, 'Sumber koperasi tidak ditemukan: ' + event);
    const rule = (await mutate('cooperative-mutations', maker, coopBase({ action: 'create_rule', event, unitId: coopUnit,
      liabilityId: liability, ...(event === 'topup' ? { cashId: coopCash } :
        { revenueId: revenue, expenseId: cost, inventoryId: inventory }),
      startsOn: '2020-01-01', rationale: 'Kebijakan koperasi uji' }))).id;
    await mutate('cooperative-mutations', maker, coopBase({ action: 'approve_rule', id: rule }), 409);
    await mutate('cooperative-mutations', checker, coopBase({ action: 'approve_rule', id: rule }));
    const j = (await mutate('cooperative-mutations', maker, coopBase({ action: 'create_journal', ruleId: rule, ledgerId: source.ledgerId }))).id;
    await mutate('cooperative-mutations', maker, coopBase({ action: 'create_journal', ruleId: rule, ledgerId: source.ledgerId }), 409);
    await mutate('mutations', checker, coopBase({ action: 'post_journal', id: j }));
    const detail = await api('journal?' + new URLSearchParams({ entity: coopEntity, id: j }), maker);
    assert.equal(detail.lines.length, event === 'topup' ? 2 : 4);
    assert.equal(detail.lines[0].debit, event === 'topup' ? '200' : '100');
  }
  await api(coopQuery, outsider, null, 404);
  if (process.env.ERP4_ACCOUNTING_BROWSER_UAT === 'true') {
    const { runAccountingBrowser } = await import('./accounting-browser-uat.mjs');
    await runAccountingBrowser(origin, browserLogin, { report, previousReport, groupBank, groupEntity, entity, compound });
    if (process.env.ERP4_ACCOUNTING_HOSTED_UAT_URL) {
      const hosted = new URL(process.env.ERP4_ACCOUNTING_HOSTED_UAT_URL);
      assert.equal(hosted.protocol, 'https:');
      assert.match(hosted.hostname, /^[a-z0-9-]+\.hostingersite\.com$/);
      assert.equal(hosted.href, hosted.origin + '/');
      const readPublic = async path => {
        const response = await fetch(hosted.origin + path, { redirect: 'error' });
        assert.ok(response.ok, 'Preview hosting belum siap.');
        return response.json();
      };
      const config = await readPublic('/runtime-config.json');
      assert.equal(config.VITE_SUPABASE_URL, url, 'Preview harus menunjuk ke VQE.');
      assert.equal(String(config.VITE_SUPABASE_ACCOUNTING_RUNTIME_ENABLED), 'true', 'Akuntansi preview belum aktif.');
      const build = await readPublic('/build-info.json');
      const { computeSourceFingerprint, computeSourceParts, fingerprintScope } = await import('./build-source-fingerprint.mjs');
      assert.equal(build.scope, fingerprintScope);
      assert.equal(build.sourceSha256, computeSourceFingerprint(process.cwd()), 'Sumber preview berbeda dari checkout.');
      const expectedParts = computeSourceParts(process.cwd());
      for (const part of ['application', 'migrations', 'configuration']) {
        assert.equal(build.parts?.[part], expectedParts[part], `Bagian ${part} preview berbeda dari checkout.`);
      }
      // Hosting can rewrite lockfile metadata during installation. CI verifies the committed lockfile.
      if (build.parts?.locks !== expectedParts.locks) {
        console.warn('Sidik lockfile hosting berbeda. Verifikasi instalasi dari lockfile dilakukan terpisah di CI.');
      }
      await runAccountingBrowser(hosted.origin, browserLogin, { report, previousReport, groupBank, groupEntity, entity, compound });
    }
  }
  console.log('UAT API akuntansi VQE lulus.');
} finally {
  server?.kill();
  await isolateSyntheticTenantFixture(admin, { tenantIds, userIds });
}

