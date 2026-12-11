import { isRolePermissionAllowed, type UserRole } from "../rbac";

export type CrmReadAccess = {
  directory: boolean;
  pipeline: boolean;
  broadcast: boolean;
  analytics: boolean;
  contactIdentities: boolean;
  contactChannels: boolean;
  lifecycleStage: boolean;
  marketingConsent: boolean;
  interactionHistory: boolean;
  analyticsMetrics: boolean;
  broadcastAudience: boolean;
};

export function getCrmReadAccess(role: UserRole, modulePermissions?: Record<string, boolean> | null): CrmReadAccess {
  const can = (id: string) => isRolePermissionAllowed(role, id, modulePermissions);
  return {
    directory: can("crm.tab.directory"),
    pipeline: can("crm.tab.pipeline"),
    broadcast: can("crm.tab.broadcast"),
    analytics: can("crm.tab.analytics"),
    contactIdentities: can("crm.field.contact-identities"),
    contactChannels: can("crm.field.contact-channels"),
    lifecycleStage: can("crm.field.lifecycle-stage"),
    marketingConsent: can("crm.field.marketing-consent"),
    interactionHistory: can("crm.field.interaction-history"),
    analyticsMetrics: can("crm.field.analytics-metrics"),
    broadcastAudience: can("crm.field.broadcast-audience"),
  };
}

export function filterCrmContactsQuery<T extends Record<string, unknown>>(query: T, access: CrmReadAccess): T {
  const filtered = { ...query };
  // The database search function matches contact channels as well as names. Do
  // not let a caller infer hidden email/phone values through search results.
  if (!access.contactChannels) delete filtered.search;
  if (!access.lifecycleStage) delete filtered.lifecycleStage;
  return filtered;
}

export function projectCrmContactsPage(page: Record<string, any>, access: CrmReadAccess, view: string) {
  const canList = view === "directory" ? access.directory : view === "pipeline" ? access.pipeline : view === "broadcast" ? access.broadcast : false;
  const contacts = canList && access.contactIdentities ? (page.contacts || []).map((contact: Record<string, any>) => ({
    id: contact.id,
    contactType: contact.contactType,
    name: contact.name,
    organizationName: contact.organizationName,
    email: access.contactChannels ? contact.email : "",
    phone: access.contactChannels ? contact.phone : "",
    lifecycleStage: access.lifecycleStage ? contact.lifecycleStage : "",
    marketingConsent: access.marketingConsent ? contact.marketingConsent : "unknown",
    consentSource: access.marketingConsent ? contact.consentSource : "",
    consentRecordedAt: access.marketingConsent ? contact.consentRecordedAt : null,
    interactionCount: access.interactionHistory ? contact.interactionCount : 0,
    lastInteractionAt: access.interactionHistory ? contact.lastInteractionAt : null,
    createdAt: contact.createdAt,
    updatedAt: contact.updatedAt,
  })) : [];
  const summary = page.summary || {};
  return {
    contacts,
    nextCursor: canList && access.contactIdentities ? page.nextCursor ?? null : null,
    summary: access.analytics && access.analyticsMetrics ? {
      totalContacts: Number(summary.totalContacts || 0),
      openLeads: Number(summary.openLeads || 0),
      interactionsLast30Days: Number(summary.interactionsLast30Days || 0),
      marketingConsentedContacts: Number(summary.marketingConsentedContacts || 0),
    } : { totalContacts: 0, openLeads: 0, interactionsLast30Days: 0, marketingConsentedContacts: 0 },
  };
}

export function projectCrmInteractionsPage(page: Record<string, any>, access: CrmReadAccess) {
  if (!access.directory || !access.contactIdentities || !access.interactionHistory) return { interactions: [], nextCursor: null };
  return {
    interactions: (page.interactions || []).map((item: Record<string, any>) => ({
      id: item.id, contactId: item.contactId, interactionType: item.interactionType,
      direction: item.direction, subject: item.subject, summary: item.summary,
      occurredAt: item.occurredAt, createdAt: item.createdAt,
    })),
    nextCursor: page.nextCursor ?? null,
  };
}
