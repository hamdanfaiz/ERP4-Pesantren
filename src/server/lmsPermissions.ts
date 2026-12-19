import { isRolePermissionAllowed, type UserRole } from "../rbac";

type Row = Record<string, any>;
type Snapshot = {
  courses: Row[];
  categories: Row[];
  gradeLevels: Row[];
  classes?: Row[];
  instructors: Row[];
  students: Row[];
  enrollments: Row[];
  assignments: Row[];
  submissions: Row[];
  progress: Row[];
  notes: Row[];
  comments: Row[];
};

const LMS_TABS = ["dashboard", "courses", "categories", "video-library", "assessments", "submissions", "peer-review", "instructor"] as const;
type LmsTab = typeof LMS_TABS[number];

function can(role: string, permissions: Record<string, boolean> | null | undefined, permission: string): boolean {
  return isRolePermissionAllowed(role as UserRole, permission, permissions);
}

export function hasLmsWorkspaceAccess(role: string, permissions?: Record<string, boolean> | null): boolean {
  return LMS_TABS.some((tab) => can(role, permissions, `lms.tab.${tab}`));
}

/**
 * Project service-role LMS data to an explicit account-level response shape.
 * This is a server boundary: UI tab hiding is not used as data authorization.
 */
export function projectLmsSnapshotForPermissions(
  snapshot: Snapshot,
  role: string,
  permissions?: Record<string, boolean> | null,
): Snapshot {
  const has = (tab: LmsTab) => can(role, permissions, `lms.tab.${tab}`);
  const dashboard = has("dashboard");
  const coursesTab = has("courses");
  const videoLibrary = has("video-library");
  const categoriesTab = has("categories");
  const assessmentsTab = has("assessments");
  const submissionsTab = has("submissions");
  const peerReviewTab = has("peer-review");
  const instructorTab = has("instructor");
  const canReadInstructorDirectory = can(role, permissions, "lms.field.instructor-directory");
  const canReadStudentRoster = can(role, permissions, "lms.field.student-roster");
  const canReadSubmissionRoster = can(role, permissions, "lms.field.submission-roster");
  const canReadMaterialComments = can(role, permissions, "lms.field.material-comments");
  const canReadPrivateNotes = can(role, permissions, "lms.field.private-learning-notes");
  const canReadSubmissionFeedback = can(role, permissions, "lms.field.student-submission-feedback");

  const needsCourseContext = coursesTab || videoLibrary || dashboard || assessmentsTab || submissionsTab || peerReviewTab || instructorTab;
  const courses = needsCourseContext ? snapshot.courses.map((course) => ({
    id: String(course.id || ""),
    title: String(course.title || ""),
    description: coursesTab ? String(course.description || "") : "",
    grade: String(course.grade || ""),
    gradeLevelReferenceId: coursesTab ? String(course.gradeLevelReferenceId || "") : "",
    categoryId: coursesTab ? course.categoryId || null : null,
    category: String(course.category || "Umum"),
    instructorUserId: (coursesTab || instructorTab) && canReadInstructorDirectory ? String(course.instructorUserId || "") : "",
    status: String(course.status || ""),
    color: coursesTab ? String(course.color || "indigo") : "indigo",
    enrollmentCount: dashboard || coursesTab ? Number(course.enrollmentCount || 0) : 0,
    modules: coursesTab || videoLibrary || dashboard || peerReviewTab ? (Array.isArray(course.modules) ? course.modules : []).map((module) => ({
      id: String(module.id || ""),
      title: String(module.title || ""),
      description: coursesTab ? String(module.description || "") : "",
      display_order: Number(module.display_order || 0),
      materials: (Array.isArray(module.materials) ? module.materials : [])
        .filter((material) => coursesTab || (videoLibrary && material.material_type === "video") || dashboard || peerReviewTab)
        .map((material) => ({
          id: String(material.id || ""),
          title: String(material.title || ""),
          material_type: String(material.material_type || "text"),
          resource_url: (coursesTab || videoLibrary) ? String(material.resource_url || "") : "",
          body: coursesTab ? String(material.body || "") : "",
          duration_seconds: coursesTab ? material.duration_seconds ?? null : null,
          display_order: Number(material.display_order || 0),
        })),
    })) : [],
  })) : [];

  const assignments = assessmentsTab || submissionsTab || dashboard
    ? snapshot.assignments.map((item) => ({
      id: String(item.id || ""),
      courseId: String(item.courseId || ""),
      moduleId: item.moduleId || null,
      title: String(item.title || ""),
      instructions: assessmentsTab ? String(item.instructions || "") : "",
      dueAt: item.dueAt || null,
      allowLate: assessmentsTab ? Boolean(item.allowLate) : false,
      maxScore: Number(item.maxScore || 0),
      status: String(item.status || ""),
    }))
    : [];

  const canReadOwnAssessmentSubmissions = role === "Santri" && assessmentsTab;
  const submissions = submissionsTab || canReadOwnAssessmentSubmissions || dashboard
    ? snapshot.submissions.map((item) => {
      const detailed = submissionsTab || canReadOwnAssessmentSubmissions;
      return {
        id: String(item.id || ""),
        assignmentId: String(item.assignmentId || ""),
        assignmentTitle: String(item.assignmentTitle || "Tugas"),
        studentId: canReadSubmissionRoster && submissionsTab ? String(item.studentId || "") : "",
        studentName: canReadSubmissionRoster && submissionsTab ? String(item.studentName || "") : (role === "Santri" ? "Saya" : ""),
        responseText: detailed ? String(item.responseText || "") : "",
        resourceUrl: detailed ? String(item.resourceUrl || "") : "",
        submittedAt: String(item.submittedAt || ""),
        score: item.score == null ? null : Number(item.score),
        feedback: detailed && canReadSubmissionFeedback ? String(item.feedback || "") : "",
        gradedAt: item.gradedAt || null,
      };
    })
    : [];

  return {
    courses,
    classes: ["Admin","SuperAdmin"].includes(role) && coursesTab && canReadStudentRoster
      && can(role, permissions, "lms.action.manage-enrollments")
      ? (snapshot.classes || []).map(item => ({ id: String(item.id || ""), name: String(item.name || "") })) : [],
    categories: categoriesTab || coursesTab
      ? snapshot.categories.map((item) => ({
        id: String(item.id || ""),
        name: String(item.name || ""),
        description: categoriesTab ? String(item.description || "") : "",
      }))
      : [],
    gradeLevels: coursesTab ? snapshot.gradeLevels.map((item) => ({
      id: String(item.id || ""), name: String(item.name || ""), description: String(item.description || ""),
    })) : [],
    instructors: canReadInstructorDirectory && (instructorTab || coursesTab)
      ? snapshot.instructors.map((item) => ({ id: String(item.id || ""), name: String(item.name || "") }))
      : [],
    students: canReadStudentRoster && (dashboard || coursesTab || submissionsTab)
      ? snapshot.students.map((item) => ({ id: String(item.id || ""), name: String(item.name || ""), grade: String(item.grade || ""), classId: String(item.classId || ""), className: String(item.className || "") }))
      : [],
    enrollments: coursesTab || dashboard
      ? snapshot.enrollments.map((item) => ({
        ...(item.id ? { id: String(item.id) } : {}),
        course_id: String(item.course_id || ""),
        student_id: canReadStudentRoster ? String(item.student_id || "") : "",
        status: String(item.status || ""),
        ...(item.enrolled_at ? { enrolled_at: item.enrolled_at } : {}),
      }))
      : [],
    assignments,
    submissions,
    progress: coursesTab || dashboard
      ? snapshot.progress.map((item) => ({
        materialId: String(item.materialId || ""),
        studentId: canReadStudentRoster ? String(item.studentId || "") : "",
        positionSeconds: Number(item.positionSeconds || 0),
        completedAt: item.completedAt || null,
      }))
      : [],
    notes: coursesTab && canReadPrivateNotes
      ? snapshot.notes.map((item) => ({ id: String(item.id || ""), materialId: String(item.materialId || ""), timestampSeconds: Number(item.timestampSeconds || 0), note: String(item.note || ""), createdAt: String(item.createdAt || "") }))
      : [],
    comments: canReadMaterialComments && (coursesTab || peerReviewTab)
      ? snapshot.comments.map((item) => ({ id: String(item.id || ""), materialId: String(item.materialId || ""), studentName: peerReviewTab ? String(item.studentName || "") : "", timestampSeconds: Number(item.timestampSeconds || 0), comment: String(item.comment || ""), createdAt: String(item.createdAt || "") }))
      : [],
  };
}
