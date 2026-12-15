// Synthetic CI archive format. Production key custody and recovery require separate review.
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { closeSync, createReadStream, createWriteStream, fstatSync, fsyncSync, openSync, readFileSync, readSync, unlinkSync, writeSync } from 'node:fs';
import { Readable, Writable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const magic = Buffer.from('ERP4ENC1');
const nonceLength = 12, tagLength = 16, headerLength = magic.length + nonceLength;

function loadKey() {
  if (!process.env.ERP4_ARCHIVE_KEY_FILE) throw new Error('Kunci arsip belum ditentukan.');
  const key = readFileSync(process.env.ERP4_ARCHIVE_KEY_FILE);
  if (key.length !== 32) { key.fill(0); throw new Error('Ukuran kunci arsip tidak valid.'); }
  return key;
}

export async function encryptArchive(input, destination, key) {
  if (key.length !== 32) throw new Error('Ukuran kunci arsip tidak valid.');
  const nonce = randomBytes(nonceLength), header = Buffer.concat([magic, nonce]);
  const cipher = createCipheriv('aes-256-gcm', key, nonce);
  cipher.setAAD(header);
  let fd;
  try {
    fd = openSync(destination, 'wx', 0o600);
    writeSync(fd, header);
    await pipeline(input, cipher, createWriteStream('', { fd, autoClose: false, start: headerLength }));
    writeSync(fd, cipher.getAuthTag(), 0, tagLength, fstatSync(fd).size);
    fsyncSync(fd);
    closeSync(fd); fd = undefined;
  } catch (error) {
    if (fd !== undefined) {
      try { closeSync(fd); } catch {}
      try { unlinkSync(destination); } catch {}
    }
    throw error;
  }
}

async function readArchive(fd, key, output) {
  const size = fstatSync(fd).size;
  if (key.length !== 32 || size < headerLength + tagLength) throw new Error('Arsip tidak valid.');
  const header = Buffer.alloc(headerLength), tag = Buffer.alloc(tagLength);
  if (readSync(fd, header, 0, headerLength, 0) !== headerLength || !header.subarray(0, magic.length).equals(magic)
    || readSync(fd, tag, 0, tagLength, size - tagLength) !== tagLength) throw new Error('Arsip tidak valid.');
  const decipher = createDecipheriv('aes-256-gcm', key, header.subarray(magic.length));
  decipher.setAAD(header);
  decipher.setAuthTag(tag);
  const input = size === headerLength + tagLength ? Readable.from([])
    : createReadStream('', { fd, autoClose: false, start: headerLength, end: size - tagLength - 1 });
  await pipeline(input, decipher, output);
}

export async function verifyArchive(file, key) {
  const fd = openSync(file, 'r');
  try { await readArchive(fd, key, new Writable({ write(_chunk, _encoding, callback) { callback(); } })); }
  finally { closeSync(fd); }
}

export async function decryptArchive(file, key, output) {
  const fd = openSync(file, 'r');
  try {
    // Authenticate the complete archive before exposing any plaintext.
    await readArchive(fd, key, new Writable({ write(_chunk, _encoding, callback) { callback(); } }));
    await readArchive(fd, key, output);
  } finally { closeSync(fd); }
}

async function main() {
  const [operation, file] = process.argv.slice(2);
  if (!['encrypt', 'verify', 'decrypt'].includes(operation) || !file || process.argv.length !== 4)
    throw new Error('Gunakan encrypt|verify|decrypt dengan path arsip.');
  const key = loadKey();
  try {
    if (operation === 'encrypt') await encryptArchive(process.stdin, file, key);
    if (operation === 'verify') await verifyArchive(file, key);
    if (operation === 'decrypt') await decryptArchive(file, key, process.stdout);
  } finally { key.fill(0); }
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(() => { console.error('Operasi arsip terenkripsi gagal. Periksa arsip, kunci, dan izin berkas.'); process.exitCode = 1; });
}
