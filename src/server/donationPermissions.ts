import { isRolePermissionAllowed, type UserRole } from "../rbac";

export type DonationReadAccess = {
  overview: boolean;
  campaigns: boolean;
  donors: boolean;
  transactions: boolean;
  waqf: boolean;
  donorIdentities: boolean;
  donorContact: boolean;
  donationAmounts: boolean;
  transactionNotes: boolean;
  campaignFinancials: boolean;
  waqfDetails: boolean;
  receiptIdentifiers: boolean;
};

export function getDonationReadAccess(role: UserRole, modulePermissions?: Record<string, boolean> | null): DonationReadAccess {
  const can = (id: string) => isRolePermissionAllowed(role, id, modulePermissions);
  return {
    overview: can("donation.tab.overview"),
    campaigns: can("donation.tab.campaigns"),
    donors: can("donation.tab.donors"),
    transactions: can("donation.tab.transactions"),
    waqf: can("donation.tab.waqf"),
    donorIdentities: can("donation.field.donor-identities"),
    donorContact: can("donation.field.donor-contact"),
    donationAmounts: can("donation.field.donation-amounts"),
    transactionNotes: can("donation.field.transaction-notes"),
    campaignFinancials: can("donation.field.campaign-financials"),
    waqfDetails: can("donation.field.waqf-details"),
    receiptIdentifiers: can("donation.field.receipt-identifiers"),
  };
}

/** Build an explicit allowlisted response before server-credential data reaches the browser. */
export function projectDonationSnapshot(snapshot: Record<string, any>, access: DonationReadAccess) {
  const campaigns = access.campaigns || access.overview ? (snapshot.campaigns || []).map((item: Record<string, any>) => ({
    id: item.id,
    title: item.title,
    type: item.type,
    description: item.description,
    target: access.campaignFinancials ? item.target : 0,
    current: access.campaignFinancials && access.donationAmounts ? item.current : 0,
    end_date: item.end_date,
    status: item.status,
  })) : [];
  const donors = access.donors && access.donorIdentities ? (snapshot.donors || []).map((item: Record<string, any>) => ({
    id: item.id,
    name: item.name,
    type: item.type,
    email: access.donorContact ? item.email : null,
    phone: access.donorContact ? item.phone : null,
    notes: access.donorContact ? item.notes : "",
    status: item.status,
    lifetime: access.donationAmounts ? item.lifetime : 0,
    lastDonation: item.lastDonation,
    count: access.donationAmounts ? item.count : 0,
  })) : [];
  const donations = access.transactions ? (snapshot.donations || []).map((item: Record<string, any>) => ({
    id: item.id,
    donor_id: access.donorIdentities ? item.donor_id : null,
    campaign_id: item.campaign_id,
    donorName: access.donorIdentities ? item.donorName : "Identitas dibatasi",
    campaignTitle: item.campaignTitle,
    amount: access.donationAmounts ? item.amount : 0,
    amountExact: access.donationAmounts ? item.amountExact : null,
    fund_type: item.fund_type,
    method: item.method,
    received_at: item.received_at,
    receipt_number: access.receiptIdentifiers ? item.receipt_number : "",
    status: item.status,
    void_reason: access.transactionNotes ? item.void_reason : null,
    reference_note: access.transactionNotes ? item.reference_note : "",
  })) : [];
  const waqfAssets = access.waqf && access.waqfDetails ? (snapshot.waqfAssets || []).map((item: Record<string, any>) => ({
    id: item.id,
    asset_code: item.asset_code,
    name: item.name,
    type: item.type,
    location: item.location,
    value: item.value,
    condition: item.condition,
    wakif: item.wakif,
    date: item.date,
    status: item.status,
    notes: item.notes,
  })) : [];
  const summary = snapshot.summary || {};
  return {
    campaigns,
    donors,
    donations,
    waqfAssets,
    summary: {
      activeCampaigns: access.overview || access.campaigns ? summary.activeCampaigns : 0,
      totalConfirmed: access.overview && access.donationAmounts ? summary.totalConfirmed : 0,
      donationCount: access.overview && access.donationAmounts ? summary.donationCount : 0,
      donorCount: access.overview && access.donorIdentities ? summary.donorCount : 0,
      recurringDonorCount: access.overview && access.donorIdentities && access.donationAmounts ? summary.recurringDonorCount : 0,
      waqfAssetCount: access.overview && access.waqfDetails ? summary.waqfAssetCount : 0,
      waqfAssetValue: access.overview && access.waqfDetails ? summary.waqfAssetValue : 0,
      monthly: access.overview && access.donationAmounts ? summary.monthly : [],
    },
  };
}
