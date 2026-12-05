import { isRolePermissionAllowed, type UserRole } from "../rbac";

export const DOCUMENT_VIEWS = ["all", "incoming", "outgoing", "approval", "archive", "ocr"] as const;
export type DocumentView = typeof DOCUMENT_VIEWS[number];

export type DocumentReadAccess = {
  correspondents: boolean;
  summary: boolean;
  attachmentMetadata: boolean;
};

export function parseDocumentView(value: unknown): DocumentView | null {
  return typeof value === "string" && (DOCUMENT_VIEWS as readonly string[]).includes(value)
    ? value as DocumentView
    : null;
}

export function getDocumentReadAccess(
  role: UserRole,
  modulePermissions?: Record<string, boolean> | null,
): DocumentReadAccess {
  const can = (permissionId: string) => isRolePermissionAllowed(role, permissionId, modulePermissions);
  return {
    correspondents: can("document.field.correspondents"),
    summary: can("document.field.summary"),
    attachmentMetadata: can("document.field.attachment-metadata"),
  };
}
