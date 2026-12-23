export const LETTER_TEMPLATE_FIELDS = [
  { key: "nomor", label: "Nomor surat" },
  { key: "tanggal", label: "Tanggal surat" },
  { key: "perihal", label: "Perihal" },
  { key: "pengirim", label: "Pengirim" },
  { key: "penerima", label: "Penerima" },
] as const;

type LetterField = typeof LETTER_TEMPLATE_FIELDS[number]["key"];
const fieldKeys = new Set<string>(LETTER_TEMPLATE_FIELDS.map(field => field.key));
const tokenPattern = /\{\{([^{}\r\n]*)\}\}/g;

export function invalidLetterTemplateFields(body: string): string[] {
  const keys = [...body.matchAll(tokenPattern)].map(match => match[1].trim());
  const remainder = body.replace(tokenPattern, "");
  const invalid = keys.filter(key => !fieldKeys.has(key));
  if (remainder.includes("{{") || remainder.includes("}}")) invalid.push("format");
  return [...new Set(invalid)];
}

export function hasUnresolvedLetterFields(body: string): boolean {
  return body.includes("{{") || body.includes("}}");
}

// Missing values remain visible for the author to complete before saving.
export function fillLetterTemplate(body: string, letter: {
  number?: string | null; date?: string | null; subject?: string | null;
  sender?: string | null; recipient?: string | null;
}): string {
  const date = letter.date && /^\d{4}-\d{2}-\d{2}$/.test(letter.date)
    ? new Date(letter.date + "T00:00:00Z") : null;
  const values: Record<LetterField, string | null | undefined> = {
    nomor: letter.number, tanggal: date && !Number.isNaN(date.getTime())
      ? new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(date)
      : letter.date,
    perihal: letter.subject, pengirim: letter.sender, penerima: letter.recipient,
  };
  return body.replace(tokenPattern, (token, key: string) => {
    const value = fieldKeys.has(key.trim()) ? values[key.trim() as LetterField] : undefined;
    return value?.trim() ? value : token;
  });
}
