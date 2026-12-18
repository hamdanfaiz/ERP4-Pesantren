export type CbtCardSource = { assignmentId: string; studentName: string; className: string; examTitle: string };
export type CbtParticipantCard = CbtCardSource;

export function buildCbtParticipantCards(rows: CbtCardSource[], selected: ReadonlySet<string>): CbtParticipantCard[] {
  const seen = new Set<string>();
  return rows.flatMap((row) => {
    if (!selected.has(row.assignmentId) || seen.has(row.assignmentId) || !row.assignmentId
      || !row.studentName?.trim() || !row.examTitle?.trim()) return [];
    seen.add(row.assignmentId);
    return [{ assignmentId: row.assignmentId, studentName: row.studentName.trim().slice(0, 180),
      className: (row.className || "").trim().slice(0, 100), examTitle: row.examTitle.trim().slice(0, 180) }];
  });
}
