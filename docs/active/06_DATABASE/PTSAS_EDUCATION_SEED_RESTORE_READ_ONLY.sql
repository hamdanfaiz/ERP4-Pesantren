-- Read-only diagnostic for a restored, isolated PostgreSQL database only.
-- Run with psql -v erp4_isolated_restore=1. Only aggregate counts are returned.
\set ON_ERROR_STOP on
\if :{?erp4_isolated_restore}
\else
  \echo 'An isolated restore must be explicitly selected.'
  SELECT 1 / 0;
\endif
BEGIN READ ONLY;
SELECT current_database() ~ '^erp4_(synthetic_restore|isolated_restore_[a-z0-9_]+)$' AS erp4_restore_target \gset
\if :erp4_restore_target
\else
  \echo 'Refusing a database outside the ERP4 isolated restore namespace.'
  SELECT 1 / 0;
\endif

WITH questions AS (
  SELECT q.* FROM public.cbt_questions q
  WHERE q.client_request_id IN (
    'a1111111-1111-4111-8111-111111111101', 'a1111111-1111-4111-8111-111111111102',
    'a1111111-1111-4111-8111-111111111103', 'a1111111-1111-4111-8111-111111111104',
    'a1111111-1111-4111-8111-111111111105'
  )
),
question_checks AS (
  SELECT q.*,
    EXISTS (SELECT 1 FROM public.tenant_reference_items r WHERE r.tenant_id = q.tenant_id
      AND r.domain = 'academic_subject' AND r.status = 'active'
      AND lower(btrim(r.name)) = lower(btrim(q.subject))) AS subject_ok,
    EXISTS (SELECT 1 FROM public.tenant_reference_items r WHERE r.tenant_id = q.tenant_id
      AND r.domain = 'academic_grade_level' AND r.status = 'active'
      AND lower(btrim(r.name)) = lower(btrim(q.grade))) AS grade_ok,
    EXISTS (SELECT 1 FROM public.tenant_reference_items r WHERE r.tenant_id = q.tenant_id
      AND r.domain = 'cbt_question_template' AND r.status = 'active'
      AND lower(btrim(r.name)) = lower(btrim(q.template))) AS template_ok
  FROM questions q
),
exams AS (
  SELECT e.* FROM public.cbt_exams e
  WHERE e.client_request_id = 'a1111111-1111-4111-8111-111111111201'
),
courses AS (
  SELECT c.* FROM public.lms_courses c
  WHERE c.client_request_id = 'c1111111-1111-4111-8111-111111111301'
)
SELECT
  (SELECT count(*) FROM question_checks) AS seed_questions,
  (SELECT count(*) FROM question_checks WHERE NOT subject_ok OR NOT grade_ok OR NOT template_ok)
    AS questions_requiring_reference_review,
  (SELECT count(*) FROM exams) AS seed_exams,
  (SELECT count(*) FROM exams e WHERE NOT EXISTS (
    SELECT 1 FROM public.tenant_reference_items r WHERE r.id = e.grade_level_reference_id
      AND r.tenant_id = e.tenant_id AND r.domain = 'academic_grade_level' AND r.status = 'active'
      AND lower(btrim(r.name)) = lower(btrim(e.grade))
  )) AS exams_requiring_grade_review,
  (SELECT count(*) FROM public.cbt_exam_questions x JOIN exams e ON e.id = x.exam_id
    LEFT JOIN public.cbt_questions q ON q.id = x.question_id
    WHERE x.tenant_id IS DISTINCT FROM e.tenant_id OR q.id IS NULL
      OR q.tenant_id IS DISTINCT FROM e.tenant_id
      OR lower(btrim(q.subject)) IS DISTINCT FROM lower(btrim(e.subject))
      OR lower(btrim(q.grade)) IS DISTINCT FROM lower(btrim(e.grade))
  ) AS exam_question_relationships_to_review,
  (SELECT count(*) FROM public.cbt_exam_assignments a JOIN exams e ON e.id = a.exam_id
    LEFT JOIN public.students s ON s.id = a.student_id
    WHERE a.tenant_id IS DISTINCT FROM e.tenant_id OR s.id IS NULL
      OR s.tenant_id IS DISTINCT FROM e.tenant_id OR e.grade_level_reference_id IS NULL
      OR s.grade_level_reference_id IS DISTINCT FROM e.grade_level_reference_id
  ) AS exam_assignments_to_review,
  (SELECT count(*) FROM courses) AS seed_courses,
  (SELECT count(*) FROM courses c WHERE NOT EXISTS (
    SELECT 1 FROM public.tenant_reference_items r WHERE r.id = c.grade_level_reference_id
      AND r.tenant_id = c.tenant_id AND r.domain = 'academic_grade_level' AND r.status = 'active'
      AND lower(btrim(r.name)) = lower(btrim(c.grade))
  )) AS courses_requiring_grade_review,
  (SELECT count(*) FROM public.lms_enrollments e JOIN courses c ON c.id = e.course_id
    LEFT JOIN public.students s ON s.id = e.student_id
    WHERE e.tenant_id IS DISTINCT FROM c.tenant_id OR s.id IS NULL
      OR s.tenant_id IS DISTINCT FROM c.tenant_id OR c.grade_level_reference_id IS NULL
      OR s.grade_level_reference_id IS DISTINCT FROM c.grade_level_reference_id
  ) AS course_enrollments_to_review;
ROLLBACK;
