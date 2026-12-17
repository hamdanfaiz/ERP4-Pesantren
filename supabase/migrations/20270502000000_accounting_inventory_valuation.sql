-- Explicit, reviewed valuation of operational stock movements. No historical backfill.
BEGIN;
CREATE TABLE public.accounting_inventory_links (
  tenant_id uuid NOT NULL, entity_id uuid NOT NULL, movement_id uuid NOT NULL,
  journal_id uuid NOT NULL, unit_id uuid NOT NULL, fund_id uuid,
  inventory_account_id uuid NOT NULL, counterpart_account_id uuid NOT NULL,
  quantity integer NOT NULL CHECK (quantity<>0), unit_cost numeric(16,2) NOT NULL CHECK (unit_cost>0),
  amount numeric(20,0) NOT NULL CHECK (amount>0),
  evidence text NOT NULL CHECK (length(btrim(evidence)) BETWEEN 3 AND 1000),
  PRIMARY KEY (tenant_id,movement_id), UNIQUE (tenant_id,entity_id,journal_id),
  FOREIGN KEY (tenant_id,movement_id) REFERENCES public.ga_inventory_movements(tenant_id,id),
  FOREIGN KEY (tenant_id,entity_id,journal_id) REFERENCES public.accounting_journals(tenant_id,entity_id,id) ON DELETE CASCADE,
  FOREIGN KEY (tenant_id,entity_id,unit_id) REFERENCES public.accounting_entity_units(tenant_id,entity_id,unit_id),
  FOREIGN KEY (tenant_id,entity_id,fund_id) REFERENCES public.accounting_funds(tenant_id,entity_id,id),
  FOREIGN KEY (tenant_id,entity_id,inventory_account_id) REFERENCES public.accounting_accounts(tenant_id,entity_id,id),
  FOREIGN KEY (tenant_id,entity_id,counterpart_account_id) REFERENCES public.accounting_accounts(tenant_id,entity_id,id),
  CHECK (inventory_account_id<>counterpart_account_id), CHECK (amount=abs(quantity::numeric)*unit_cost)
);
ALTER TABLE public.accounting_inventory_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.accounting_inventory_links FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.accounting_inventory_links FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.accounting_validate_inventory_accounts(t uuid,e uuid,i uuid,c uuid,q integer) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
  IF q IS NULL OR q=0 OR i=c OR NOT EXISTS (SELECT 1 FROM public.accounting_accounts
    WHERE tenant_id=t AND entity_id=e AND id=i AND kind='asset' AND active AND posting_allowed)
    OR NOT EXISTS (SELECT 1 FROM public.accounting_accounts WHERE tenant_id=t AND entity_id=e AND id=c
      AND active AND posting_allowed AND ((q>0 AND kind IN ('asset','liability')) OR (q<0 AND kind='expense'))) THEN
    RAISE EXCEPTION 'Akun penilaian persediaan tidak valid' USING ERRCODE='23514'; END IF;
END $$;

CREATE FUNCTION public.accounting_guard_inventory_post() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public AS $$
DECLARE l public.accounting_inventory_links%ROWTYPE; m public.ga_inventory_movements%ROWTYPE; n integer;
BEGIN
  IF OLD.status<>'draft' OR NEW.status<>'posted' THEN RETURN NEW; END IF;
  SELECT * INTO l FROM public.accounting_inventory_links WHERE tenant_id=NEW.tenant_id AND entity_id=NEW.entity_id AND journal_id=NEW.id;
  IF NOT FOUND THEN RETURN NEW; END IF;
  SELECT * INTO m FROM public.ga_inventory_movements WHERE tenant_id=l.tenant_id AND id=l.movement_id FOR SHARE;
  IF NOT FOUND OR m.quantity_delta<>l.quantity THEN RAISE EXCEPTION 'Mutasi persediaan sumber berubah' USING ERRCODE='55000'; END IF;
  PERFORM public.accounting_validate_inventory_accounts(l.tenant_id,l.entity_id,l.inventory_account_id,l.counterpart_account_id,l.quantity);
  SELECT count(*) INTO n FROM public.accounting_journal_lines WHERE tenant_id=l.tenant_id AND entity_id=l.entity_id AND journal_id=l.journal_id;
  IF n<>2 OR NOT EXISTS (SELECT 1 FROM public.accounting_journal_lines WHERE tenant_id=l.tenant_id AND entity_id=l.entity_id
    AND journal_id=l.journal_id AND account_id=l.inventory_account_id AND unit_id=l.unit_id AND fund_id IS NOT DISTINCT FROM l.fund_id
    AND debit=CASE WHEN l.quantity>0 THEN l.amount ELSE 0 END AND credit=CASE WHEN l.quantity<0 THEN l.amount ELSE 0 END)
    OR NOT EXISTS (SELECT 1 FROM public.accounting_journal_lines WHERE tenant_id=l.tenant_id AND entity_id=l.entity_id
    AND journal_id=l.journal_id AND account_id=l.counterpart_account_id AND unit_id=l.unit_id AND fund_id IS NOT DISTINCT FROM l.fund_id
    AND credit=CASE WHEN l.quantity>0 THEN l.amount ELSE 0 END AND debit=CASE WHEN l.quantity<0 THEN l.amount ELSE 0 END) THEN
    RAISE EXCEPTION 'Jurnal persediaan tidak sesuai sumber' USING ERRCODE='55000'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER accounting_guard_inventory_post BEFORE UPDATE OF status ON public.accounting_journals
  FOR EACH ROW EXECUTE FUNCTION public.accounting_guard_inventory_post();

CREATE FUNCTION public.accounting_inventory_snapshot(t uuid,a uuid,r text,e uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
  PERFORM public.accounting_check_actor(t,a,r);
  IF NOT EXISTS (SELECT 1 FROM public.accounting_entities WHERE tenant_id=t AND id=e) THEN
    RAISE EXCEPTION 'Badan hukum tidak ditemukan' USING ERRCODE='P0002'; END IF;
  RETURN jsonb_build_object('sources',coalesce((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.created_at DESC,x.id)
    FROM (SELECT m.id,m.item_id,i.name,i.item_code,m.quantity_delta,m.created_at,
      EXISTS(SELECT 1 FROM public.accounting_inventory_links z WHERE z.tenant_id=t AND z.movement_id=m.id) linked,
      l.journal_id,l.unit_cost::text,l.amount::text,l.evidence,j.status journal_status
      FROM public.ga_inventory_movements m JOIN public.ga_inventory_items i ON (i.tenant_id,i.id)=(m.tenant_id,m.item_id)
      LEFT JOIN public.accounting_inventory_links l ON (l.tenant_id,l.movement_id,l.entity_id)=(m.tenant_id,m.id,e)
      LEFT JOIN public.accounting_journals j ON (j.tenant_id,j.entity_id,j.id)=(l.tenant_id,l.entity_id,l.journal_id)
      WHERE m.tenant_id=t ORDER BY m.created_at DESC,m.id LIMIT 200) x),'[]'::jsonb));
END $$;

CREATE FUNCTION public.accounting_inventory_mutate(t uuid,a uuid,r text,req uuid,p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE e uuid:=(p->>'entityId')::uuid; m public.ga_inventory_movements%ROWTYPE; prev public.accounting_requests%ROWTYPE;
  u uuid:=(p->>'unitId')::uuid; f uuid:=nullif(p->>'fundId','')::uuid; i uuid:=(p->>'inventoryAccountId')::uuid;
  c uuid:=(p->>'counterpartAccountId')::uuid; cost numeric; total numeric; j jsonb; obj uuid; result jsonb;
BEGIN
  PERFORM public.accounting_check_actor(t,a,r);
  IF req IS NULL OR p->>'action' IS DISTINCT FROM 'create_journal' OR coalesce(p->>'unitCost','') !~ '^[0-9]{1,14}(\.[0-9]{1,2})?$'
    OR length(btrim(coalesce(p->>'evidence',''))) NOT BETWEEN 3 AND 800 THEN
    RAISE EXCEPTION 'Penilaian tidak valid' USING ERRCODE='22023'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(t::text,71342));
  SELECT * INTO prev FROM public.accounting_requests WHERE tenant_id=t AND request_id=req;
  IF FOUND THEN
    IF prev.actor_id<>a OR prev.payload<>p THEN RAISE EXCEPTION 'Kode permintaan telah digunakan' USING ERRCODE='23505'; END IF;
    RETURN prev.result||jsonb_build_object('alreadyApplied',true);
  END IF;
  SELECT * INTO m FROM public.ga_inventory_movements WHERE tenant_id=t AND id=(p->>'movementId')::uuid FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Mutasi persediaan tidak ditemukan' USING ERRCODE='P0002'; END IF;
  IF EXISTS (SELECT 1 FROM public.accounting_inventory_links WHERE tenant_id=t AND movement_id=m.id) THEN
    RAISE EXCEPTION 'Mutasi sudah memiliki jurnal' USING ERRCODE='23505'; END IF;
  cost:=(p->>'unitCost')::numeric; total:=abs(m.quantity_delta::numeric)*cost;
  IF cost<=0 OR total<>trunc(total) OR total>99999999999999 THEN
    RAISE EXCEPTION 'Nilai persediaan harus rupiah bulat dalam batas jurnal' USING ERRCODE='23514'; END IF;
  PERFORM public.accounting_validate_inventory_accounts(t,e,i,c,m.quantity_delta);
  j:=public.accounting_mutate(t,a,r,gen_random_uuid(),jsonb_build_object('action','create_journal','entityId',e,
    'date',p->>'date','description','Persediaan '||m.id::text||' · Biaya '||cost::text||' · '||btrim(p->>'evidence'),'lines',jsonb_build_array(
      jsonb_build_object('accountId',i,'unitId',u,'fundId',f,'debit',CASE WHEN m.quantity_delta>0 THEN trunc(total)::text ELSE '0' END,
        'credit',CASE WHEN m.quantity_delta<0 THEN trunc(total)::text ELSE '0' END),
      jsonb_build_object('accountId',c,'unitId',u,'fundId',f,'debit',CASE WHEN m.quantity_delta<0 THEN trunc(total)::text ELSE '0' END,
        'credit',CASE WHEN m.quantity_delta>0 THEN trunc(total)::text ELSE '0' END))));
  obj:=(j->>'id')::uuid;
  INSERT INTO public.accounting_inventory_links VALUES(t,e,m.id,obj,u,f,i,c,m.quantity_delta,cost,total,btrim(p->>'evidence'));
  result:=jsonb_build_object('success',true,'id',obj,'alreadyApplied',false);
  INSERT INTO public.accounting_requests(tenant_id,request_id,actor_id,payload,result) VALUES(t,req,a,p,result);
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.accounting_validate_inventory_accounts(uuid,uuid,uuid,uuid,integer),
  public.accounting_guard_inventory_post(),public.accounting_inventory_snapshot(uuid,uuid,text,uuid),
  public.accounting_inventory_mutate(uuid,uuid,text,uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.accounting_inventory_snapshot(uuid,uuid,text,uuid),
  public.accounting_inventory_mutate(uuid,uuid,text,uuid,jsonb) TO service_role;
COMMIT;
