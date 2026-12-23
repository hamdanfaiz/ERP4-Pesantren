export const ACADEMIC_SIGNATURE_ROLES = [
  { key: "homeroom", label: "Wali kelas" },
  { key: "guardian", label: "Orang tua / Wali" },
  { key: "principal", label: "Kepala pesantren" },
] as const;

export type AcademicSignatureRole = typeof ACADEMIC_SIGNATURE_ROLES[number]["key"];

export function isAcademicSignatureRoles(value: unknown): value is AcademicSignatureRole[] {
  return Array.isArray(value) && new Set(value).size === value.length &&
    value.every(role => ACADEMIC_SIGNATURE_ROLES.some(item => item.key === role));
}
