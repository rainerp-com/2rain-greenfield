-- PAYMENT-TARGET-COMPANY-1. A credit applied to a bill must stay within
-- that bill's total in its own company. This check can run immediately
-- after the rows are written, before the invocation receipt exists.
CREATE OR REPLACE FUNCTION north_star_internal.open_item_verify_credits() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE binding jsonb; storage jsonb; names jsonb; line jsonb; doc record; taken numeric;
  paying uuid; ids uuid[]; held uuid; pieces jsonb; BEGIN
  IF NEW.capability_id IS DISTINCT FROM 'northstar.openitem:capability.open_item_apply' THEN RETURN NULL; END IF;
  binding := north_star_internal.open_item_post_binding(NEW.release_id, NEW.operation_id, NEW.capability_id);
  IF NOT binding ? 'creditors' THEN RETURN NULL; END IF;
  storage := north_star_internal.ledger_release_projection(NEW.release_id, 'northstar.compiler:projection-family.storage-target');
  -- As at preparation, the source has one live owner. Check the fresh
  -- application rows in the grant's order against that owner and grant.
  paying := (NEW.input->>'recordId')::uuid;
  SELECT p.company_id INTO held FROM north_star_internal.open_item_paper_at(binding->'source',storage,paying,NULL) p;
  ids := ARRAY(SELECT (l->>'applicationId')::uuid FROM jsonb_array_elements(NEW.input#>'{arguments,lines}')
    WITH ORDINALITY o(l,n) ORDER BY n);
  SELECT b.pieces INTO pieces FROM north_star_internal.currency_uses_bound(storage,binding,ids,paying,true) b
    WHERE b.company = held;
  IF NOT FOUND OR EXISTS (SELECT FROM jsonb_array_elements(NEW.input#>'{arguments,lines}') WITH ORDINALITY o(l,n)
      WHERE (l->>'target')::uuid IS DISTINCT FROM (pieces->(n::int-1)->>'target')::uuid
        OR (l->>'amount')::numeric IS DISTINCT FROM (pieces->(n::int-1)->>'amount')::numeric) THEN
    RAISE EXCEPTION 'openItemPost.applicationMissing'; END IF;
  names := north_star_internal.open_item_credit_names(storage, binding#>>'{target,entityId}');
  FOR line IN SELECT l FROM jsonb_array_elements(NEW.input#>'{arguments,lines}') l LOOP
    EXECUTE format('SELECT legal_entity_id AS company, %I::numeric AS billed, %I::text AS currency FROM north_star_module.%I
      WHERE (tenant_id,environment_id,record_id,legal_entity_id)=($1,$2,$3,$4) AND archived_at IS NULL',
      names#>>ARRAY['at', binding#>>'{target,totalFieldId}'],
      names#>>ARRAY['at', binding#>>'{target,currencyFieldId}'], names->>'table')
      INTO STRICT doc USING NEW.tenant_id, NEW.environment_id, (line->>'target')::uuid, held;
    SELECT coalesce(sum((c->>'amount')::numeric), 0) INTO taken FROM jsonb_array_elements(
      north_star_internal.open_item_invoice_credits(binding->'creditors', binding->'creditUses', storage, doc.company,
        (line->>'target')::uuid, NULL)) c;
    IF taken > doc.billed IS NOT FALSE THEN
      RAISE EXCEPTION 'openItemPost.creditUseOverInvoice: % % %', doc.currency,
        greatest(doc.billed - taken + (line->>'amount')::numeric, 0), line->>'amount'; END IF; END LOOP;
  RETURN NULL; END $$;
