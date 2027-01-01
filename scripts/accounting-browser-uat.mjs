import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

// Only an isolated browser profile is used. Credentials remain in memory.
export async function runAccountingBrowser(origin, { email, password }, { report, previousReport, groupBank, groupEntity, entity, compound }) {
  const chrome = [process.env.CHROME_BIN, '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium',
    ...[process.env.ProgramFiles, process.env['ProgramFiles(x86)']].filter(Boolean)
      .map(dir => path.join(dir, 'Google', 'Chrome', 'Application', 'chrome.exe'))]
    .find(file => file && existsSync(file));
  assert.ok(chrome, 'Chrome tidak ditemukan.');
  const profile = mkdtempSync(path.join(tmpdir(), 'erp4-accounting-browser-'));
  let browser, socket;
  const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
  async function wait(check, message, timeout = 45000) {
    const end = Date.now() + timeout;
    while (Date.now() < end) { try { if (await check()) return; } catch { /* retry */ } await pause(200); }
    throw new Error(message);
  }
  try {
    browser = spawn(chrome, ['--headless=new', ...(process.env.ERP4_CHROME_NO_SANDBOX === 'true' ? ['--no-sandbox', '--disable-gpu'] : []),
      '--disable-background-networking', '--disable-extensions',
      '--disable-sync', '--no-first-run', '--no-default-browser-check', '--remote-debugging-address=127.0.0.1',
      '--remote-debugging-port=0', '--user-data-dir=' + profile, 'about:blank'], { windowsHide: true, stdio: 'ignore' });
    const active = path.join(profile, 'DevToolsActivePort');
    await wait(() => {
      if (browser.exitCode !== null) throw new Error('Chrome berhenti.');
      return existsSync(active);
    }, 'Chrome tidak siap.');
    const port = readFileSync(active, 'utf8').split(/\r?\n/)[0];
    const tab = await fetch('http://127.0.0.1:' + port + '/json/new?about:blank', { method: 'PUT' });
    socket = new WebSocket((await tab.json()).webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true });
    });
    let seq = 0;
    const pending = new Map(), failures = [];
    socket.addEventListener('message', event => {
      const msg = JSON.parse(event.data);
      if (msg.method === 'Runtime.exceptionThrown') {
        const details = msg.params?.exceptionDetails || {};
        const message = String(details.exception?.description || details.text || 'Kesalahan JavaScript').split('\n')[0].slice(0, 180);
        const source = String(details.url || details.stackTrace?.callFrames?.[0]?.url || '');
        const viteHmrSocketShutdown = message === 'Error: WebSocket closed without opened.'
          && source.startsWith(origin + '/@vite/client');
        if (!viteHmrSocketShutdown) failures.push(`JavaScript: ${message}${source ? ` (${source})` : ''}`);
      }
      if (msg.method === 'Network.responseReceived' && msg.params.response.status >= 400) {
        const url = new URL(msg.params.response.url);
        if (url.origin === origin && url.pathname.startsWith('/api/erp/accounting/')) failures.push(url.pathname);
      }
      const p = pending.get(msg.id);
      if (!p) return;
      pending.delete(msg.id); clearTimeout(p.timer);
      if (msg.error) p.reject(new Error('Perintah Chrome gagal.')); else p.resolve(msg.result);
    });
    const command = (method, params = {}) => new Promise((resolve, reject) => {
      const id = ++seq, timer = setTimeout(() => { pending.delete(id); reject(new Error('Chrome timeout.')); }, 10000);
      pending.set(id, { resolve, reject, timer }); socket.send(JSON.stringify({ id, method, params }));
    });
    const evaluate = async expression => {
      const r = await command('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
      if (r.exceptionDetails) throw new Error('Evaluasi Chrome gagal.');
      return r.result.value;
    };
    const find = label => `Array.from(document.querySelectorAll('button')).find(b => b.textContent.trim() === ${JSON.stringify(label)} && b.getClientRects().length)`;
    const click = async label => {
      const element = find(label);
      await wait(() => evaluate(`Boolean(${element} && !(${element}).disabled)`), 'Tombol tidak ditemukan: ' + label);
      await evaluate(`(${element}).click()`);
    };
    await command('Runtime.enable'); await command('Network.enable'); await command('Page.enable');
    await command('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: profile });
    await command('Page.navigate', { url: origin });
    await click('Masuk ke Sistem');
    await wait(() => evaluate('Boolean(document.querySelector("#login-email"))'), 'Form login tidak muncul.');
    for (const [selector, value] of [['#login-email', email], ['#login-password', password]]) {
      await evaluate(`document.querySelector(${JSON.stringify(selector)}).focus()`);
      await command('Input.insertText', { text: value });
    }
    await click('Masuk');
    await wait(() => evaluate('Boolean(document.querySelector(".erp-sidebar-panel"))'), 'Dashboard tidak terbuka.');
    await click('Accounting'); await click('Akuntansi');
    await wait(() => evaluate('Boolean(document.querySelector("main")?.innerText.includes("Bagan Akun"))'), 'Akuntansi tidak terbuka.');
    // Select the fixture explicitly; another legal entity may sort first.
    const entitySelect = `Array.from(document.querySelectorAll('main select')).find(s => Array.from(s.options).some(o => o.value === ${JSON.stringify(entity)}))`;
    try { await wait(() => evaluate(`Boolean(${entitySelect})`), 'Entitas uji tidak tersedia.', 20000); }
    catch (error) {
      const state = await evaluate(`JSON.stringify({url:location.pathname, selects:Array.from(document.querySelectorAll('main select')).map(s=>({label:s.options[0]?.textContent, count:s.options.length})), alerts:Array.from(document.querySelectorAll('main [role=alert]')).map(e=>e.textContent), heading:document.querySelector('main h2')?.textContent})`);
      throw new Error(error.message + ' · ' + state + ' · HTTP ' + failures.join(', '));
    }
    await evaluate(`(() => { const s = ${entitySelect}; Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, ${JSON.stringify(entity)}); s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
for (const label of ['Jurnal', 'Neraca Saldo', 'Buku Besar', 'Laporan Keuangan', 'Pencocokan Bank', 'Konsolidasi', 'Utang Pemasok', 'Aset Tetap', 'RKAT vs Buku Besar', 'Penggunaan Dana', 'Jurnal Pengeluaran', 'Persediaan Sarana', 'Jurnal Koperasi', 'Pratinjau SPP', 'Jurnal Donasi']) {
      const findAndSelect = `(() => {
        const name = ${JSON.stringify(label)};
        const button = Array.from(document.querySelectorAll('main .erp-section-navigation button')).find(b => b.textContent.trim() === name);
        if (button && button.getClientRects().length) { button.click(); return true; }
        const select = Array.from(document.querySelectorAll('main [data-erp-section-select]')).find(s => s.getClientRects().length);
        const option = select && Array.from(select.options).find(o => o.textContent.trim() === name);
        if (!option) return false;
        Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(select, option.value);
        select.dispatchEvent(new Event('change', { bubbles: true })); return true;
      })()`;
      let selected = await evaluate(findAndSelect);
      if (!selected) {
        const groups = await evaluate(`(() => { const s = document.querySelector('main [data-erp-group-select]');
          return s?.getClientRects().length ? Array.from(s.options, o => o.value) :
          Array.from(document.querySelectorAll('main [data-erp-section-groups] button')).filter(b => b.getClientRects().length).map(b => b.textContent.trim()); })()`);
        for (const group of groups) {
          const button = `Array.from(document.querySelectorAll('main [data-erp-section-groups] button')).find(b => b.textContent.trim() === ${JSON.stringify(group)})`;
          await evaluate(`(() => { const s = document.querySelector('main [data-erp-group-select]');
            if (s?.getClientRects().length) { Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, ${JSON.stringify(group)}); s.dispatchEvent(new Event('change', { bubbles: true })); }
            else (${button})?.click(); })()`);
          await wait(() => evaluate(`(() => { const s = document.querySelector('main [data-erp-group-select]');
            return s?.getClientRects().length ? s.value === ${JSON.stringify(group)} : (${button})?.getAttribute('aria-pressed') === 'true'; })()`), 'Kelompok tidak aktif: ' + group);
          if (await evaluate(findAndSelect)) { selected = true; break; }
        }
      }
      if (!selected) throw new Error('Bagian tidak ditemukan: ' + label);
      await wait(() => evaluate(`Boolean(Array.from(document.querySelectorAll('main .erp-section-navigation [aria-current="page"]')).find(b => b.textContent.trim() === ${JSON.stringify(label)}) || Array.from(document.querySelectorAll('main [data-erp-section-select]')).some(s => s.selectedOptions[0]?.textContent.trim() === ${JSON.stringify(label)}))`), 'Bagian tidak aktif: ' + label);
      await pause(800);
      await wait(() => evaluate(`Boolean(document.querySelector("main") && !document.querySelector("main").innerText.includes("Fitur ini belum tersedia"))`),
        'Konten tab belum tersedia: ' + label);
      if (label === 'Penggunaan Dana') {
        const release = `Array.from(document.querySelectorAll('section')).find(s => s.querySelector('h3')?.textContent === 'Pengungkapan pelepasan pembatasan dana')`;
        await wait(() => evaluate(`Boolean(${release})`), 'Pengungkapan pelepasan tidak tersedia.');
        for (const [index, value] of [[0, '2027-06-01'], [1, '2027-06-30']]) {
          await evaluate(`(() => { const el = (${release}).querySelectorAll('input[type=date]')[${index}];
            Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, ${JSON.stringify(value)});
            el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); })()`);
        }
        await evaluate(`Array.from((${release}).querySelectorAll('button')).find(b => b.textContent.trim() === 'Tampilkan pengungkapan').click()`);
        await wait(() => evaluate(`Boolean((${release})?.innerText.includes('Pelepasan bersih'))`), 'Laporan pelepasan tidak tampil.');
        await wait(() => evaluate(`Boolean((${release})?.innerText.includes('Bebas') || (${release})?.innerText.includes('bebas'))`),
          'Jurnal pelepasan tidak tampil.');
        const choice = `(${release}).querySelector('select')`;
        const compoundChoice = `Array.from((${choice}).options).find(o => o.value.startsWith(${JSON.stringify(compound + ':')}))`;
        await wait(() => evaluate(`Boolean(${compoundChoice})`),
          'Pasangan baris majemuk tidak tersedia.');
        await evaluate(`(() => { const s = ${choice}; const o = ${compoundChoice};
          Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, o.value);
          s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
        await evaluate(`(() => { const el = Array.from((${release}).querySelectorAll('input:not([type=date])')).at(-1);
          Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, 'Bukti browser uji');
          el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); })()`);
        await evaluate(`Array.from((${release}).querySelectorAll('button')).find(b => b.textContent.trim() === 'Ajukan pengungkapan').click()`);
        await wait(() => evaluate(`Boolean((${release}).innerText.includes('Bukti browser uji'))`), 'Pengajuan alokasi browser gagal.');
        const section = `Array.from(document.querySelectorAll('section')).find(s => s.querySelector('h3')?.textContent === 'Mutasi aset neto dana terikat')`;
        await wait(() => evaluate(`Boolean(${section})`), 'Laporan mutasi dana tidak tersedia.');
        for (const [index, value] of [[0, '2027-06-01'], [1, '2027-06-30']]) {
          await evaluate(`(() => { const el = (${section}).querySelectorAll('input[type=date]')[${index}];
            Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, ${JSON.stringify(value)});
            el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); })()`);
        }
        await evaluate(`Array.from((${section}).querySelectorAll('button')).find(b => b.textContent.trim() === 'Tampilkan').click()`);
        await wait(() => evaluate(`Boolean((${section})?.querySelector('tbody button'))`), 'Ringkasan dana tidak tampil.');
        await evaluate(`(${section}).querySelector('tbody button').click()`);
        await wait(() => evaluate(`Boolean(Array.from((${section}).querySelectorAll('button')).find(b => b.textContent.trim() === 'Lihat jurnal'))`),
          'Rincian jurnal dana tidak tampil.');
      }
      if (label === 'Konsolidasi') {
        await wait(() => evaluate('document.querySelector("main").innerText.includes("Neraca saldo konsolidasi")'),
          'Formulir konsolidasi tidak tersedia.');
      }
      if (label === 'Pratinjau SPP') {
        const cutoff = `Array.from(document.querySelectorAll('label')).find(e => e.textContent.includes('Tanggal batas'))?.querySelector('input')`;
        await wait(() => evaluate(`Boolean(${cutoff})`), 'Tanggal batas piutang tidak tersedia.');
        await evaluate(`(() => { const e = ${cutoff}; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(e, '2027-05-01'); e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); })()`);
        await click('Tampilkan hasil pencocokan');
        await wait(() => evaluate('document.querySelector("main").innerText.includes("Umur piutang SPP")'), 'Ringkasan umur piutang tidak muncul.');
      }
      if (label === 'Pencocokan Bank') {
        const selectValue = async id => {
          const select = `Array.from(document.querySelectorAll('main select')).find(s => Array.from(s.options).some(o => o.value === ${JSON.stringify(id)}))`;
          await wait(() => evaluate(`Boolean(${select})`), 'Pilihan rekonsiliasi tidak tersedia.');
          await evaluate(`(() => { const s = ${select}; Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, ${JSON.stringify(id)}); s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
        };
        await selectValue(groupEntity); await selectValue(groupBank);
        await wait(() => evaluate('document.querySelector("main").innerText.includes("2 baris buku besar")'), 'Hasil pencocokan kelompok tidak tampil.');
        await selectValue(entity);
        await wait(() => evaluate(`Array.from(document.querySelectorAll('main select')).some(s => s.value === ${JSON.stringify(entity)})`),
          'Badan hukum uji belum dipilih kembali.');
      }
      if (label === 'Laporan Keuangan') {
        const selectRun = async (id, placeholder) => {
          const expression = `Array.from(document.querySelectorAll('select')).find(s => s.options[0]?.textContent === ${JSON.stringify(placeholder)} && Array.from(s.options).some(o => o.value === ${JSON.stringify(id)}))`;
          try { await wait(() => evaluate(`Boolean(${expression})`), 'Laporan tidak tersedia: ' + placeholder, 15000); }
          catch (error) {
            const state = await evaluate(`JSON.stringify({selects:Array.from(document.querySelectorAll('select')).filter(s => /Laporan (utama|pembanding)|Pilih badan hukum/.test(s.options[0]?.textContent || '')).map(s => ({label:s.options[0].textContent, value:s.value, options:Array.from(s.options).map(o=>o.value)})), alerts:Array.from(document.querySelectorAll('main [role=alert]')).map(e=>e.textContent)})`);
            throw new Error(error.message + ' · ' + state);
          }
          await evaluate(`(() => { const s = ${expression}; Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, ${JSON.stringify(id)}); s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
        };
        await selectRun(report, 'Laporan utama'); await selectRun(previousReport, 'Laporan pembanding'); await click('Bandingkan');
        try {
          await wait(() => evaluate('document.querySelector("main").textContent.includes("Selisih saldo")'), 'Perbandingan laporan gagal.', 15000);
        } catch {
          const status = await evaluate(`(() => { const h = Array.from(document.querySelectorAll('h3')).find(e => e.textContent === 'Perbandingan laporan');
            const p = h?.parentElement; return JSON.stringify({ text: p?.innerText, selects: Array.from(p?.querySelectorAll('select') || []).map(s => s.selectedIndex),
              disabled: p?.querySelector('button')?.disabled, alerts: Array.from(document.querySelectorAll('main [role=alert]')).map(e => e.textContent) }); })()`);
          throw new Error('Perbandingan laporan gagal. ' + status);
        }
        for (const [label, filename, magic] of [
          ['Ekspor perbandingan Excel', 'perbandingan-laporan.xlsx', 'PK'],
          ['Ekspor perbandingan PDF', 'perbandingan-laporan.pdf', '%PDF'],
        ]) {
          await click(label);
          await wait(() => existsSync(path.join(profile, filename)) &&
            readFileSync(path.join(profile, filename)).subarray(0, magic.length).toString() === magic,
            'Berkas perbandingan tidak valid: ' + filename);
        }
        await click('Lihat laporan');
        await wait(() => evaluate(`Boolean(${find('Ekspor Excel')})`), 'Ekspor laporan tidak tersedia.');
        for (const title of ['Posisi keuangan', 'Perubahan aset neto', 'Arus kas langsung']) {
          await wait(() => evaluate(`Array.from(document.querySelectorAll('caption')).some(e => e.textContent.trim() === ${JSON.stringify(title)})`),
            'Bagian laporan tidak tersedia: ' + title);
        }
        for (const [label, filename, magic] of [
          ['Ekspor Excel', 'laporan-keuangan.xlsx', 'PK'],
          ['Ekspor PDF', 'laporan-keuangan.pdf', '%PDF'],
        ]) {
          await click(label);
          await wait(() => existsSync(path.join(profile, filename)) &&
            readFileSync(path.join(profile, filename)).subarray(0, magic.length).toString() === magic,
            'Berkas ekspor tidak valid: ' + filename);
        }
      }
    }
    assert.deepEqual(failures, [], 'Kesalahan pada antarmuka akuntansi.');
    console.log('UAT browser akuntansi lulus: ' + origin);
  } finally {
    socket?.close(); browser?.kill(); await pause(800);
    const resolved = path.resolve(profile);
    assert.equal(path.dirname(resolved), path.resolve(tmpdir()));
    assert.ok(path.basename(resolved).startsWith('erp4-accounting-browser-'));
    rmSync(resolved, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
}

