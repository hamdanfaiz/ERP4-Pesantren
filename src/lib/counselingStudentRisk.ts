export type CounselingAssessmentPoint = {
  subjectKey: string;
  subjectLabel: string;
  assessmentKey: string;
  score: number;
  recordedAt: string;
};

export type CounselingRiskInput = {
  studentId: string;
  studentName: string;
  grade: string;
  assessments: CounselingAssessmentPoint[];
  attendance: Array<{ status: string; date: string }>;
  discipline: Array<{ points: number; date: string }>;
  hasCounselingFollowUp: boolean;
};

export type CounselingRiskSignal = {
  code: "academic_drop" | "attendance_alfa" | "discipline_follow_up" | "counseling_follow_up";
  label: string;
  evidence: string;
};

export type CounselingRiskItem = CounselingRiskInput & {
  priority: "review" | "high";
  signals: CounselingRiskSignal[];
};

const dateValue = (value: string) => {
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

/**
 * Uses only comparable subject + assessment groups. A decline is flagged when
 * each period contains three scores and the recent three-score mean is at
 * least 20 points below the previous three-score mean.
 */
export function findAcademicDecline(points: CounselingAssessmentPoint[]) {
  const groups = new Map<string, CounselingAssessmentPoint[]>();
  for (const point of points) {
    if (!Number.isFinite(point.score) || point.score < 0 || point.score > 100 || !point.subjectKey || !point.assessmentKey) continue;
    const key = `${point.subjectKey}\u0000${point.assessmentKey}`;
    groups.set(key, [...(groups.get(key) || []), point]);
  }
  const declines: Array<{ subject: string; priorAverage: number; recentAverage: number; drop: number }> = [];
  for (const group of groups.values()) {
    const ordered = [...group].sort((a, b) => dateValue(b.recordedAt) - dateValue(a.recordedAt));
    if (ordered.length < 6) continue;
    const mean = (items: CounselingAssessmentPoint[]) => items.reduce((sum, item) => sum + item.score, 0) / items.length;
    const recentAverage = mean(ordered.slice(0, 3));
    const priorAverage = mean(ordered.slice(3, 6));
    const drop = priorAverage - recentAverage;
    if (drop >= 20) declines.push({ subject: ordered[0].subjectLabel || "Mata pelajaran", priorAverage, recentAverage, drop });
  }
  return declines.sort((a, b) => b.drop - a.drop);
}

export function buildCounselingEarlyWarning(input: CounselingRiskInput): CounselingRiskItem | null {
  const signals: CounselingRiskSignal[] = [];
  const alfaCount = input.attendance.filter((row) => row.status === "Alfa").length;
  if (alfaCount >= 3) signals.push({ code: "attendance_alfa", label: "Kehadiran perlu ditinjau", evidence: `${alfaCount} catatan Alfa dalam 30 hari` });
  const declines = findAcademicDecline(input.assessments);
  if (declines.length) {
    const decline = declines[0];
    signals.push({ code: "academic_drop", label: "Perubahan hasil belajar perlu ditinjau", evidence: `Rerata ${decline.subject} turun ${Math.round(decline.drop)} poin pada 3 penilaian terakhir dibanding 3 sebelumnya` });
  }
  const disciplinePoints = input.discipline.reduce((sum, row) => sum + Math.max(0, Number(row.points) || 0), 0);
  if (input.discipline.length >= 3 || disciplinePoints >= 20) {
    signals.push({ code: "discipline_follow_up", label: "Kedisiplinan perlu ditinjau", evidence: `${input.discipline.length} catatan dan ${disciplinePoints} poin dalam 30 hari` });
  }
  if (input.hasCounselingFollowUp) {
    signals.push({ code: "counseling_follow_up", label: "Tindak lanjut pendampingan masih berjalan", evidence: "Status tindak lanjut aktif; isi catatan konseling tidak ditampilkan" });
  }
  if (!signals.length) return null;
  return { ...input, priority: signals.length >= 2 ? "high" : "review", signals };
}

export function buildCounselingEarlyWarningReport(input: {
  students: Array<{ id: string; name: string; grade: string }>;
  assessments: Map<string, CounselingAssessmentPoint[]>;
  attendance: Map<string, Array<{ status: string; date: string }>>;
  discipline: Map<string, Array<{ points: number; date: string }>>;
  activeCounselingFollowUps: Set<string>;
}) {
  const items = input.students.flatMap((student) => {
    const item = buildCounselingEarlyWarning({
      studentId: student.id,
      studentName: student.name,
      grade: student.grade,
      assessments: input.assessments.get(student.id) || [],
      attendance: input.attendance.get(student.id) || [],
      discipline: input.discipline.get(student.id) || [],
      hasCounselingFollowUp: input.activeCounselingFollowUps.has(student.id),
    });
    return item ? [item] : [];
  }).sort((a, b) => Number(b.priority === "high") - Number(a.priority === "high") || a.studentName.localeCompare(b.studentName, "id"));
  return {
    items,
    total: items.length,
    highPriority: items.filter((item) => item.priority === "high").length,
    needsReview: items.filter((item) => item.priority === "review").length,
  };
}
