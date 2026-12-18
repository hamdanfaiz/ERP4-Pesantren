import { createHash } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';

export const ANNOUNCEMENT_PDF_LIMIT = 3 * 1024 * 1024;
const bucket = 'erp4-private-announcement-attachments';
const hash = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');

export class AnnouncementAttachmentError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export function parseAnnouncementPdf(input: unknown) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new AnnouncementAttachmentError(400, 'Lampiran PDF tidak valid.');
  const { name, base64 } = input as { name?: unknown; base64?: unknown };
  if (typeof name !== 'string' || name.length > 180 || !/^[^/\\\x00-\x1f\x7f]+\.pdf$/i.test(name)
    || typeof base64 !== 'string' || !base64 || base64.length > Math.ceil(ANNOUNCEMENT_PDF_LIMIT / 3) * 4
    || base64.length % 4 || !/^[A-Za-z0-9+/]*={0,2}$/.test(base64)) {
    throw new AnnouncementAttachmentError(400, 'Pilih berkas PDF maksimal 3 MB.');
  }
  const bytes = Buffer.from(base64, 'base64');
  if (bytes.length < 5 || bytes.length > ANNOUNCEMENT_PDF_LIMIT || bytes.toString('base64') !== base64
    || bytes.subarray(0, 5).toString('ascii') !== '%PDF-') {
    throw new AnnouncementAttachmentError(400, 'Isi berkas bukan PDF yang valid.');
  }
  return { name, bytes, sha256: hash(bytes) };
}

export async function storeAnnouncementPdf(client: SupabaseClient, tenant: string, request: string, input: unknown) {
  const pdf = parseAnnouncementPdf(input);
  const path = `${tenant}/${request}/${pdf.sha256}.pdf`;
  const storage = client.storage.from(bucket);
  const uploaded = await storage.upload(path, pdf.bytes, { contentType: 'application/pdf', upsert: false });
  if (uploaded.error) {
    // A retried request may have uploaded successfully before the response was lost.
    const existing = await storage.download(path);
    if (existing.error || !existing.data || hash(new Uint8Array(await existing.data.arrayBuffer())) !== pdf.sha256) {
      throw new AnnouncementAttachmentError(503, 'Lampiran belum dapat disimpan. Silakan coba lagi.');
    }
  }
  return { attachment_path: path, attachment_name: pdf.name, attachment_sha256: pdf.sha256, attachment_size: pdf.bytes.length };
}

export async function readAnnouncementPdf(client: SupabaseClient, tenant: string, path: string, sha256: string) {
  const parts = path.split('/');
  if (parts.length !== 3 || parts[0] !== tenant || !/^[0-9a-f-]{36}$/.test(parts[1])
    || !/^[0-9a-f]{64}$/.test(sha256) || parts[2] !== sha256 + '.pdf') {
    throw new AnnouncementAttachmentError(404, 'Lampiran tidak ditemukan.');
  }
  const { data, error } = await client.storage.from(bucket).download(path);
  if (error || !data) throw new AnnouncementAttachmentError(503, 'Lampiran belum dapat dibuka.');
  const bytes = Buffer.from(await data.arrayBuffer());
  if (bytes.length > ANNOUNCEMENT_PDF_LIMIT || hash(bytes) !== sha256) {
    throw new AnnouncementAttachmentError(503, 'Lampiran tidak dapat diverifikasi.');
  }
  return bytes;
}
