import { isRolePermissionAllowed, type UserRole } from "../rbac";

export type PpdbCandidateReadAccess = {
  candidateDirectory: boolean;
  candidateContact: boolean;
  selectionStatus: boolean;
  assessmentScores: boolean;
  religiousAssessment: boolean;
  internalNotes: boolean;
  documentStatus: boolean;
  billingStatus: boolean;
  onboardingStatus: boolean;
};

export function getPpdbCandidateReadAccess(
  role: UserRole,
  modulePermissions?: Record<string, boolean> | null,
): PpdbCandidateReadAccess {
  const can = (permissionId: string) => isRolePermissionAllowed(role, permissionId, modulePermissions);
  return {
    candidateDirectory: can("ppdb.field.candidate-directory"),
    candidateContact: can("ppdb.field.candidate-contact"),
    selectionStatus: can("ppdb.field.selection-status"),
    assessmentScores: can("ppdb.field.assessment-scores"),
    religiousAssessment: can("ppdb.field.religious-assessment"),
    internalNotes: can("ppdb.field.internal-notes"),
    documentStatus: can("ppdb.field.document-status"),
    billingStatus: can("ppdb.field.billing-status"),
    onboardingStatus: can("ppdb.field.onboarding-status"),
  };
}

function emptyDocuments() {
  return {
    kk: false,
    birthCertificate: false,
    reportCards: false,
    ijazah: false,
    skhun: false,
    pasPhoto: false,
    downloadable: { kk: false, birthCertificate: false, reportCards: false, ijazah: false, skhun: false, pasPhoto: false },
  };
}

/** Remove disallowed candidate detail groups before the response reaches the browser. */
export function projectPpdbCandidatePage<T extends {
  candidates?: Array<Record<string, any>>;
}>(page: T, access: PpdbCandidateReadAccess): T {
  return {
    ...page,
    candidates: (page.candidates || []).map((candidate) => ({
      ...candidate,
      ...(access.candidateDirectory ? {} : {
        name: "",
        registrationId: "",
        previousSchool: "",
        grade: "",
        gender: "",
      }),
      phone: access.candidateContact ? candidate.phone : "",
      email: access.candidateContact ? candidate.email : "",
      ...(access.selectionStatus ? {} : {
        stage: "",
        dateApplied: "",
        examSlot: "",
        interviewer: "",
        interviewSlot: "",
        interviewNotified: false,
      }),
      ...(access.assessmentScores ? {} : { score: undefined, examScores: {}, interviewScores: {} }),
      ...(access.religiousAssessment ? {} : { religiousScores: {} }),
      notes: access.internalNotes ? candidate.notes : "",
      documents: access.documentStatus ? candidate.documents : emptyDocuments(),
      bills: access.billingStatus ? candidate.bills : { registration: null, tuition: null },
      ...(access.onboardingStatus ? {} : { onboardingStatus: "Restricted", syncToMasterData: false, nis: undefined }),
    })),
  };
}
