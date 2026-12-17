export function canPrintTahfidzCertificate(session: {
  kind: string; status: string; outcome: string | null; score: number | null;
  juzStart: number | null; juzEnd: number | null;
}) {
  return session.kind === "exam" && session.status === "completed" && session.outcome === "pass"
    && session.score !== null && Number.isFinite(session.score) && session.score >= 0 && session.score <= 100
    && Number.isInteger(session.juzStart) && Number.isInteger(session.juzEnd)
    && session.juzStart! >= 1 && session.juzEnd! >= session.juzStart! && session.juzEnd! <= 30;
}
