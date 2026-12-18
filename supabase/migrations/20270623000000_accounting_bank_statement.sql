-- Diagnostic only. Unmatched items require review before any accounting adjustment.
BEGIN;
CREATE FUNCTION public.accounting_bank_statement(t uuid,a uuid,r text,e uuid,rec uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE h public.accounting_bank_reconciliations%ROWTYPE;
  book_open numeric; book_move numeric; bank_pending numeric; book_pending numeric;
  bank_count bigint; book_count bigint;
BEGIN
  PERFORM public.accounting_check_actor(t,a,r);
  SELECT * INTO h FROM public.accounting_bank_reconciliations
    WHERE tenant_id=t AND entity_id=e AND id=rec;
  IF NOT FOUND THEN RAISE EXCEPTION 'Rekonsiliasi tidak ditemukan' USING ERRCODE='P0002'; END IF;
  SELECT coalesce(sum(l.debit-l.credit) FILTER (WHERE j.journal_date<h.starts_on),0),
    coalesce(sum(l.debit-l.credit) FILTER (WHERE j.journal_date>=h.starts_on),0)
    INTO book_open,book_move
    FROM public.accounting_journal_lines l JOIN public.accounting_journals j
      ON (j.tenant_id,j.entity_id,j.id)=(l.tenant_id,l.entity_id,l.journal_id)
    WHERE l.tenant_id=t AND l.entity_id=e AND l.account_id=h.account_id
      AND j.status='posted' AND j.journal_date<=h.ends_on;
  SELECT coalesce(sum(b.amount),0),count(*) INTO bank_pending,bank_count
    FROM public.accounting_bank_lines b
    WHERE (b.tenant_id,b.entity_id,b.reconciliation_id)=(t,e,rec)
      AND NOT EXISTS (SELECT 1 FROM public.accounting_bank_match_lines m
        WHERE (m.tenant_id,m.entity_id,m.reconciliation_id,m.bank_line_no)=(t,e,rec,b.line_no));
  SELECT coalesce(sum(l.debit-l.credit),0),count(*) INTO book_pending,book_count
    FROM public.accounting_journal_lines l JOIN public.accounting_journals j
      ON (j.tenant_id,j.entity_id,j.id)=(l.tenant_id,l.entity_id,l.journal_id)
    WHERE l.tenant_id=t AND l.entity_id=e AND l.account_id=h.account_id
      AND j.status='posted' AND j.journal_date BETWEEN h.starts_on AND h.ends_on
      AND NOT EXISTS (SELECT 1 FROM public.accounting_bank_match_lines m
        WHERE (m.tenant_id,m.entity_id,m.reconciliation_id,m.journal_id,m.journal_line_no)
          =(t,e,rec,l.journal_id,l.line_no));
  RETURN jsonb_build_object('reference',h.reference,'startsOn',h.starts_on,'endsOn',h.ends_on,'status',h.status,
    'bankOpening',h.opening::text,'bankClosing',h.closing::text,
    'bookOpening',book_open::text,'bookClosing',(book_open+book_move)::text,
    'bankUnmatched',bank_pending::text,'bookUnmatched',book_pending::text,
    'bankUnmatchedCount',bank_count,'bookUnmatchedCount',book_count,
    'adjustedBank',(h.closing+book_pending)::text,'adjustedBook',(book_open+book_move+bank_pending)::text,
    'difference',(h.closing+book_pending-book_open-book_move-bank_pending)::text);
END $$;
REVOKE ALL ON FUNCTION public.accounting_bank_statement(uuid,uuid,text,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.accounting_bank_statement(uuid,uuid,text,uuid,uuid) TO service_role;
COMMIT;
