import { isRolePermissionAllowed, type UserRole } from "../rbac";

/** Issuance is retriable through the existing certificate endpoint after a completed exam. */
export async function withTahfidzCertificate(
  result: Record<string, any>, outcome: unknown, role: string, permissions: Record<string, boolean> | null | undefined,
  issue: () => Promise<unknown>,
) {
  if (result?.success !== true || outcome !== "pass"
    || !isRolePermissionAllowed(role as UserRole, "tahfidz.action.issue-certificate", permissions)
    || !isRolePermissionAllowed(role as UserRole, "tahfidz.action.print-certificate", permissions)) return result;
  try {
    const certificate = await issue() as { certificateNumber?: unknown } | null;
    if (typeof certificate?.certificateNumber === "string" && certificate.certificateNumber)
      return { ...result, certificateNumber: certificate.certificateNumber };
  } catch { /* The exam has already been saved. An authorized user can retry issuance. */ }
  return { ...result, certificatePending: true };
}
