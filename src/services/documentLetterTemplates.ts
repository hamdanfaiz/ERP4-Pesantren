import { getAccessToken } from "../authSession";

export type TenantLetterTemplate = { id: string; version: number; name: string; body: string; active: boolean; createdAt: string };

async function request(body?: object, templateId?: string) {
  const token = await getAccessToken();
  if (!token) throw new Error("Sesi Anda telah berakhir. Silakan masuk kembali.");
  const response = await fetch("/api/document-letter-templates" + (templateId ? "?templateId=" + encodeURIComponent(templateId) : ""), {
    method: body ? "POST" : "GET", cache: "no-store",
    headers: { Authorization: "Bearer " + token, ...(body ? { "Content-Type": "application/json" } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Templat surat belum dapat diproses.");
  return data;
}
export async function listLetterTemplates(): Promise<TenantLetterTemplate[]> {
  return (await request()).templates;
}
export async function listLetterTemplateHistory(id: string): Promise<TenantLetterTemplate[]> {
  return (await request(undefined, id)).templates;
}
export async function saveLetterTemplate(input: { id: string; requestId: string; version: number; name: string; body: string; active: boolean }) {
  return request(input) as Promise<{ version: number; alreadyApplied: boolean }>;
}
