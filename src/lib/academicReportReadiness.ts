export const ACADEMIC_REPORT_STATUSES = ["unstarted", "draft", "validated", "published"] as const;
export type AcademicReportStatus = typeof ACADEMIC_REPORT_STATUSES[number];

type ReportRosterEntry = { classId: string; className: string; status: string };

export function academicReportReadiness<T extends ReportRosterEntry>(students: T[], classId = "", status = "") {
  const classes = [...new Map(students.map(student => [student.classId, student.className])).entries()]
    .sort((a, b) => a[1].localeCompare(b[1], "id"));
  const selectedClass = classes.some(([id]) => id === classId) ? classId : "";
  const classStudents = selectedClass ? students.filter(student => student.classId === selectedClass) : students;
  const counts = { unstarted: 0, draft: 0, validated: 0, published: 0, unknown: 0 };
  for (const student of classStudents) {
    if (ACADEMIC_REPORT_STATUSES.includes(student.status as AcademicReportStatus)) counts[student.status as AcademicReportStatus]++;
    else counts.unknown++;
  }
  const visible = status === "unknown" ? classStudents.filter(student => !ACADEMIC_REPORT_STATUSES.includes(student.status as AcademicReportStatus))
    : status ? classStudents.filter(student => student.status === status) : classStudents;
  return { classes, selectedClass, counts, total: classStudents.length, visible };
}
