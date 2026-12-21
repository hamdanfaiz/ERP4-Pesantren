export type ReportLetterhead = { name: string; address?: string; phone?: string; email?: string; logoUrl?: string };

type OrganizationInfo = { schoolName?: string; address?: string; phone?: string; email?: string; logoUrl?: string };

const line = (value: string | undefined, limit: number) =>
  (value || "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, limit);

export function reportLetterhead(info: OrganizationInfo | null | undefined): ReportLetterhead | undefined {
  if (!info) return undefined;
  const name = line(info.schoolName, 180);
  if (!name) return undefined;
  return { name, address: line(info.address, 500) || undefined, phone: line(info.phone, 80) || undefined,
    email: line(info.email, 180) || undefined, logoUrl: info.logoUrl?.trim() || undefined };
}

// A selected legal entity may differ from the tenant's school profile.
// Do not attach another entity's contact details to its report.
export function entityReportLetterhead(name: string, info?: OrganizationInfo): ReportLetterhead | undefined {
  const entity = line(name, 180);
  if (!entity) return undefined;
  const school = line(info?.schoolName, 180);
  return school && school.toLocaleLowerCase("id-ID") === entity.toLocaleLowerCase("id-ID")
    ? reportLetterhead(info) : { name: entity };
}

export function letterheadDetails(head: ReportLetterhead): string[] {
  return [head.address, [head.phone && "Telp. " + head.phone, head.email && "Email " + head.email].filter(Boolean).join(" · ")]
    .filter((value): value is string => Boolean(value));
}
