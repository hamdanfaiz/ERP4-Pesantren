-- Align selected RPC module guards with the canonical SuperAdmin role baseline.
-- Preserve tenant, account-status, role, payload, and workflow checks. Only the
-- per-module override is bypassed for SuperAdmin. Every patch is exact-match
-- guarded so schema drift aborts the migration instead of partially applying.

BEGIN;

DO $erp4_superadmin_guard_patch$
DECLARE
  patch RECORD;
  function_oid OID;
  function_definition TEXT;
  match_count INTEGER;
  new_match_count INTEGER;
  old_pattern TEXT;
  new_pattern TEXT;
  module_position INTEGER;
  and_reverse_position INTEGER;
  guard_start INTEGER;
  guard_open INTEGER;
  guard_end INTEGER;
  scan_position INTEGER;
  guard_depth INTEGER;
  guard_fragment TEXT;
  guard_char TEXT;
  in_single_quote BOOLEAN;
BEGIN
  FOR patch IN
    SELECT function_signature, old_fragment, new_fragment
    FROM (VALUES
      ('public.manage_healthcare_record(uuid,uuid,jsonb)',
        $old$NOT(module_permissions ? 'healthcare')$old$,
        $new$role = 'super_admin' OR NOT(module_permissions ? 'healthcare')$new$),
      ('public.create_healthcare_visit(uuid,uuid,jsonb)',
        $old$NOT(module_permissions ? 'healthcare')$old$,
        $new$role = 'super_admin' OR NOT(module_permissions ? 'healthcare')$new$),
      ('public.create_healthcare_medicine(uuid,uuid,jsonb)',
        $old$NOT(module_permissions ? 'healthcare')$old$,
        $new$role = 'super_admin' OR NOT(module_permissions ? 'healthcare')$new$),
      ('public.adjust_healthcare_stock(uuid,uuid,uuid,integer,text,uuid)',
        $old$NOT(module_permissions ? 'healthcare')$old$,
        $new$role = 'super_admin' OR NOT(module_permissions ? 'healthcare')$new$),
      ('public.import_legacy_healthcare(uuid,uuid,text,jsonb)',
        $old$NOT(module_permissions ? 'healthcare')$old$,
        $new$role = 'super_admin' OR NOT(module_permissions ? 'healthcare')$new$),

      ('public.manage_ga_facility(uuid,uuid,jsonb)',
        $old$NOT COALESCE(module_permissions ? 'ga',false)$old$,
        $new$role = 'super_admin' OR NOT COALESCE(module_permissions ? 'ga',false)$new$),
      ('public.manage_ga_inventory_item_with_legacy_code(uuid,uuid,jsonb)',
        $old$NOT COALESCE(module_permissions ? 'ga',false)$old$,
        $new$role = 'super_admin' OR NOT COALESCE(module_permissions ? 'ga',false)$new$),
      ('public.adjust_ga_inventory_stock(uuid,uuid,uuid,integer,text,uuid)',
        $old$NOT COALESCE(module_permissions ? 'ga',false)$old$,
        $new$role = 'super_admin' OR NOT COALESCE(module_permissions ? 'ga',false)$new$),
      ('public.import_legacy_ga_assets(uuid,uuid,text,jsonb)',
        $old$NOT COALESCE(module_permissions ? 'ga',false)$old$,
        $new$role = 'super_admin' OR NOT COALESCE(module_permissions ? 'ga',false)$new$),
      ('public.manage_ga_inventory_item(uuid,uuid,jsonb)',
        $old$AND (NOT COALESCE(module_permissions ? 'ga',false) OR COALESCE(module_permissions->>'ga','false')='true')$old$,
        $new$AND (role = 'super_admin' OR NOT COALESCE(module_permissions ? 'ga',false) OR COALESCE(module_permissions->>'ga','false')='true')$new$),

      ('public.assert_marketplace_writer(uuid,uuid)',
        $old$NOT COALESCE(module_permissions ? 'marketplace',false)$old$,
        $new$role = 'super_admin' OR NOT COALESCE(module_permissions ? 'marketplace',false)$new$),
      ('public.manage_marketplace_product_pre_payload_guard(uuid,uuid,jsonb)',
        $old$NOT COALESCE(module_permissions ? 'marketplace',false)$old$,
        $new$role = 'super_admin' OR NOT COALESCE(module_permissions ? 'marketplace',false)$new$),
      ('public.adjust_marketplace_stock_pre_payload_guard(uuid,uuid,uuid,integer,text,uuid)',
        $old$NOT COALESCE(module_permissions ? 'marketplace',false)$old$,
        $new$role = 'super_admin' OR NOT COALESCE(module_permissions ? 'marketplace',false)$new$),
      ('public.create_marketplace_order_pre_payload_guard(uuid,uuid,jsonb)',
        $old$NOT COALESCE(module_permissions ? 'marketplace',false)$old$,
        $new$role = 'super_admin' OR NOT COALESCE(module_permissions ? 'marketplace',false)$new$),
      ('public.transition_marketplace_order_pre_payload_guard(uuid,uuid,uuid,text,uuid)',
        $old$NOT COALESCE(module_permissions ? 'marketplace',false)$old$,
        $new$role = 'super_admin' OR NOT COALESCE(module_permissions ? 'marketplace',false)$new$),

      ('public.create_cbt_exam(uuid,uuid,uuid,jsonb,uuid[],uuid[])',
        $old$NOT (module_permissions ? 'cbt')$old$,
        $new$role = 'super_admin' OR NOT (module_permissions ? 'cbt')$new$),
      ('public.upsert_cbt_question(uuid,uuid,uuid,uuid,jsonb)',
        $old$NOT (module_permissions ? 'cbt')$old$,
        $new$role = 'super_admin' OR NOT (module_permissions ? 'cbt')$new$),
      ('public.save_cbt_tenant_settings(uuid,uuid,timestamptz,jsonb)',
        $old$NOT (module_permissions ? 'cbt')$old$,
        $new$role = 'super_admin' OR NOT (module_permissions ? 'cbt')$new$),
      ('public.import_legacy_cbt_questions(uuid,uuid,text,jsonb)',
        $old$NOT (module_permissions ? 'cbt')$old$,
        $new$role = 'super_admin' OR NOT (module_permissions ? 'cbt')$new$),
      ('public.import_legacy_cbt_settings(uuid,uuid,text,text,jsonb)',
        $old$NOT (module_permissions ? 'cbt')$old$,
        $new$role = 'super_admin' OR NOT (module_permissions ? 'cbt')$new$),

      ('public.grade_lms_submission(uuid,uuid,uuid,uuid,numeric,text)',
        $old$NOT (module_permissions ? 'lms')$old$,
        $new$role = 'super_admin' OR NOT (module_permissions ? 'lms')$new$),
      ('public.manage_lms_catalog(uuid,uuid,text,jsonb)',
        $old$NOT (module_permissions ? 'lms')$old$,
        $new$role = 'super_admin' OR NOT (module_permissions ? 'lms')$new$),
      ('public.import_legacy_lms_catalog(uuid,uuid,text,jsonb)',
        $old$NOT(module_permissions ? 'lms')$old$,
        $new$role = 'super_admin' OR NOT(module_permissions ? 'lms')$new$),

      ('public.save_academic_record(uuid,uuid,text,uuid,uuid,jsonb)',
        $old$NOT (module_permissions ? 'academic') OR (module_permissions->>'academic')::BOOLEAN$old$,
        $new$role = 'super_admin' OR NOT (module_permissions ? 'academic') OR (jsonb_typeof(module_permissions->'academic') = 'boolean' AND module_permissions->>'academic' = 'true')$new$),
      ('public.import_legacy_academic_records(uuid,uuid,text,jsonb)',
        $old$NOT (module_permissions ? 'academic') OR (module_permissions->>'academic')::BOOLEAN$old$,
        $new$role = 'super_admin' OR NOT (module_permissions ? 'academic') OR (jsonb_typeof(module_permissions->'academic') = 'boolean' AND module_permissions->>'academic' = 'true')$new$),

      ('public.update_ppdb_candidate_guarded(uuid,uuid,uuid,jsonb,jsonb,jsonb)',
        $old$NOT (module_permissions ? 'ppdb') OR (module_permissions->>'ppdb')::BOOLEAN$old$,
        $new$role = 'super_admin' OR NOT (module_permissions ? 'ppdb') OR (jsonb_typeof(module_permissions->'ppdb') = 'boolean' AND module_permissions->>'ppdb' = 'true')$new$),
      ('public.update_ppdb_candidate_guarded_base(uuid,uuid,uuid,jsonb,jsonb,jsonb)',
        $old$NOT (module_permissions ? 'ppdb') OR (module_permissions->>'ppdb')::BOOLEAN$old$,
        $new$role = 'super_admin' OR NOT (module_permissions ? 'ppdb') OR (jsonb_typeof(module_permissions->'ppdb') = 'boolean' AND module_permissions->>'ppdb' = 'true')$new$),
      ('public.upsert_alumni_tracer_response(uuid,uuid,text,uuid,uuid,smallint,text,text,text,boolean)',
        $old$OR v_permissions @> '{"alumni": false}'::jsonb$old$,
        $new$OR (v_role <> 'super_admin' AND v_permissions @> '{"alumni": false}'::jsonb)$new$)
    ) AS patches(function_signature, old_fragment, new_fragment)
  LOOP
    function_oid := to_regprocedure(patch.function_signature)::OID;
    IF function_oid IS NULL THEN
      RAISE EXCEPTION 'Expected RBAC function is missing: %', patch.function_signature
        USING ERRCODE = '55000';
    END IF;

    function_definition := pg_get_functiondef(function_oid);
    IF patch.function_signature = 'public.manage_ga_inventory_item(uuid,uuid,jsonb)' THEN
      -- PostgreSQL's deparser adds casts and grouping parentheses around JSONB
      -- operators. Locate only the last AND before this guard's first column
      -- reference, then replace that balanced boolean expression.
      module_position := strpos(function_definition, 'module_permissions');
      IF module_position = 0 THEN
        RAISE EXCEPTION 'Expected General Affairs module guard is missing in %',
          patch.function_signature USING ERRCODE = '55000';
      END IF;
      and_reverse_position := strpos(
        reverse(lower(substring(function_definition FROM 1 FOR module_position - 1))),
        reverse('and ')
      );
      IF and_reverse_position = 0 THEN
        RAISE EXCEPTION 'Expected General Affairs guard conjunction is missing in %',
          patch.function_signature USING ERRCODE = '55000';
      END IF;
      guard_start := module_position - and_reverse_position - 3;
      guard_open := strpos(substring(function_definition FROM guard_start), '(') + guard_start - 1;
      IF guard_open < guard_start THEN
        RAISE EXCEPTION 'Expected General Affairs guard expression is missing in %',
          patch.function_signature USING ERRCODE = '55000';
      END IF;

      guard_depth := 0;
      guard_end := 0;
      scan_position := guard_open;
      in_single_quote := FALSE;
      WHILE scan_position <= length(function_definition) LOOP
        guard_char := substring(function_definition FROM scan_position FOR 1);
        IF in_single_quote THEN
          IF guard_char = '''' THEN
            IF substring(function_definition FROM scan_position + 1 FOR 1) = '''' THEN
              scan_position := scan_position + 2;
              CONTINUE;
            END IF;
            in_single_quote := FALSE;
          END IF;
        ELSIF guard_char = '''' THEN
          in_single_quote := TRUE;
        ELSIF guard_char = '(' THEN
          guard_depth := guard_depth + 1;
        ELSIF guard_char = ')' THEN
          guard_depth := guard_depth - 1;
          IF guard_depth = 0 THEN
            guard_end := scan_position;
            EXIT;
          END IF;
        ELSIF guard_char = ';' THEN
          EXIT;
        END IF;
        scan_position := scan_position + 1;
      END LOOP;
      IF guard_end = 0 THEN
        RAISE EXCEPTION 'General Affairs module guard is unbalanced in %',
          patch.function_signature USING ERRCODE = '55000';
      END IF;

      guard_fragment := substring(function_definition FROM guard_start FOR guard_end - guard_start + 1);
      match_count := (length(guard_fragment) - length(replace(guard_fragment, 'module_permissions', ''))) / length('module_permissions');
      IF match_count <> 2
        OR position('ga' IN lower(guard_fragment)) = 0
        OR position('coalesce' IN lower(guard_fragment)) = 0
        OR position('not' IN lower(guard_fragment)) = 0
        OR position('true' IN lower(guard_fragment)) = 0 THEN
        RAISE EXCEPTION 'Unexpected General Affairs module guard in %: count %, fragment %',
          patch.function_signature, match_count, guard_fragment USING ERRCODE = '55000';
      END IF;
      new_match_count := (length(guard_fragment) - length(replace(guard_fragment, 'role = ''super_admin''', ''))) / length('role = ''super_admin''');
      IF new_match_count = 1 THEN
        CONTINUE;
      ELSIF new_match_count <> 0 THEN
        RAISE EXCEPTION 'Multiple SuperAdmin clauses found in %',
          patch.function_signature USING ERRCODE = '55000';
      END IF;
      IF position('NOT' IN upper(guard_fragment)) = 0 OR position('''true''' IN guard_fragment) = 0 THEN
        RAISE EXCEPTION 'Expected original General Affairs module guard is missing in %',
          patch.function_signature USING ERRCODE = '55000';
      END IF;

      function_definition :=
        substring(function_definition FROM 1 FOR guard_start - 1)
        || patch.new_fragment
        || substring(function_definition FROM guard_end + 1);
      EXECUTE function_definition;
      function_definition := pg_get_functiondef(function_oid);
      guard_fragment := substring(function_definition FROM guard_start FOR length(patch.new_fragment) + 80);
      new_match_count := (length(guard_fragment) - length(replace(guard_fragment, 'role = ''super_admin''', ''))) / length('role = ''super_admin''');
      IF new_match_count <> 1 THEN
        RAISE EXCEPTION 'Expected exactly one updated SuperAdmin guard in %',
          patch.function_signature USING ERRCODE = '55000';
      END IF;
      CONTINUE;
    END IF;

    match_count := (
      length(function_definition)
      - length(replace(function_definition, patch.old_fragment, ''))
    ) / length(patch.old_fragment);

    IF match_count <> 1 THEN
      RAISE EXCEPTION 'Expected exactly one RBAC guard fragment in %, found %',
        patch.function_signature, match_count
        USING ERRCODE = '55000';
    END IF;

    EXECUTE replace(function_definition, patch.old_fragment, patch.new_fragment);

    function_definition := pg_get_functiondef(function_oid);
    new_match_count := (
      length(function_definition)
      - length(replace(function_definition, patch.new_fragment, ''))
    ) / length(patch.new_fragment);
    IF new_match_count <> 1 THEN
      RAISE EXCEPTION 'Expected exactly one updated RBAC guard fragment in %, found %',
        patch.function_signature, new_match_count
        USING ERRCODE = '55000';
    END IF;
  END LOOP;
END
$erp4_superadmin_guard_patch$;

COMMIT;
