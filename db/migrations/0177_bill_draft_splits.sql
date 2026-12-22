-- Private input to issue review. A caller holding the generation fence and
-- the draft locks cannot choose the quantity, movement or value to clear.
-- This is an independent check on the order/price comparison, not a grant.
CREATE FUNCTION north_star_internal.bill_draft_splits(
  released uuid, operation text, company uuid, draft_id uuid, expected_revision bigint)
RETURNS TABLE(bill_line_id uuid, movement_id uuid, quantity text, clearing_minor bigint,
  clearing_account_id uuid, original_entry_id uuid, original_line_number integer)
LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path=pg_catalog,pg_temp AS $$
DECLARE
  t uuid:=north_star_internal.trusted_tenant_id();
  e uuid:=north_star_internal.trusted_environment_id();
  binding jsonb:=north_star_internal.open_item_post_binding(
    released,operation,'northstar.openitem:capability.open_item_issue');
  storage jsonb:=north_star_internal.ledger_release_projection(
    released,'northstar.compiler:projection-family.storage-target');
  stock jsonb:=binding#>'{item,posting,counterRole,stockLines}';
  child jsonb; receipt_type text; quantity_column text; parent_column text;
  facts jsonb; quantities jsonb; allocations jsonb; movements uuid[];
  cur text; scale smallint; share record; emitted integer:=0; BEGIN
  IF binding->>'bindingVersion' IS DISTINCT FROM 'openItem.issue/v2'
     OR binding#>>'{item,direction}' IS DISTINCT FROM 'payable'
     OR binding#>>'{item,side}' IS DISTINCT FROM 'debit'
     OR binding ? 'tax' OR stock IS NULL THEN
    RAISE EXCEPTION 'billClaim.bindingUnavailable'; END IF;
  SELECT c INTO STRICT child FROM jsonb_array_elements(storage->'entities') c
    WHERE c->>'entityId'=binding#>>'{item,lines,entityId}' AND c ? 'legalEntity';
  SELECT f->>'physicalName' INTO STRICT quantity_column FROM jsonb_array_elements(child->'columns') f
    WHERE f->>'canonicalFieldId'=stock->>'quantityFieldId';
  SELECT r#>>'{relationColumn,physicalName}' INTO STRICT parent_column FROM jsonb_array_elements(storage->'relations') r
    WHERE r->>'relationId'=binding#>>'{item,lines,relationId}' AND r->>'sourceEntityId'=child->>'entityId'
      AND r->>'targetEntityId'=binding#>>'{item,entityId}' AND r->>'ownership'='parentScopedChild';
  SELECT r->>'targetEntityId' INTO STRICT receipt_type FROM jsonb_array_elements(storage->'relations') r
    WHERE r->>'relationId'=stock->>'receiptLink' AND r->>'sourceEntityId'=child->>'entityId';
  facts:=north_star_internal.open_item_post_facts(binding,storage,draft_id,company);
  IF expected_revision IS NULL OR (facts->>'revision')::bigint IS DISTINCT FROM expected_revision
     OR facts->>'state' IS DISTINCT FROM binding#>>'{item,states,draft}' THEN
    RAISE EXCEPTION 'billClaim.draftChanged'; END IF;
  cur:=facts->>'currency';
  SELECT c.minor_unit INTO STRICT scale FROM platform.ledger_currencies c WHERE c.currency_code=cur;
  EXECUTE format('SELECT jsonb_object_agg(record_id,trim_scale(%I::numeric)::text)
    FROM north_star_module.%I WHERE (tenant_id,environment_id,%I,legal_entity_id)=($1,$2,$3,$4)
      AND archived_at IS NULL',quantity_column,child->>'physicalTableName',parent_column)
    INTO quantities USING t,e,draft_id,company;

  -- Resolve every line exactly once, including when two bill lines draw
  -- from a single receipt. A scalar subquery refuses multiple live credits.
  WITH saved AS MATERIALIZED (
    SELECT l->>'lineId' AS id,quantities->>(l->>'lineId') AS units,
      north_star_internal.ledger_minor_units((l->>'base')::numeric,scale) AS cents,
      (SELECT r.movement_id FROM platform.stock_clearing_entitlements r
       JOIN platform.inventory_movement_facts m
         ON (m.tenant_id,m.environment_id,m.company_id,m.transaction_id,m.movement_id)=
            (r.tenant_id,r.environment_id,r.company_id,r.transaction_id,r.movement_id)
       WHERE (r.tenant_id,r.environment_id,r.company_id,r.currency_code)=(t,e,company,cur)
         AND m.source_line_entity_id=receipt_type
         AND r.source_line_id=(l->>'receipt')::uuid AND r.item_id=(l->>'item')::uuid
         AND NOT EXISTS (SELECT FROM platform.stock_clearing_retirements x
           WHERE (x.tenant_id,x.environment_id,x.company_id,x.movement_id)=(t,e,company,r.movement_id))
      ) AS movement
    FROM jsonb_array_elements(facts->'lines') l
  )
  SELECT jsonb_object_agg(s.id,jsonb_build_object('id',s.id,'quantity',s.units,'cents',s.cents,'movement',s.movement)),
         array_agg(DISTINCT s.movement) INTO allocations,movements FROM saved s;
  IF allocations IS NULL OR array_position(movements,NULL) IS NOT NULL THEN
    RAISE EXCEPTION 'billClaim.entitlementUnavailable'; END IF;

  FOR share IN
    WITH locked AS MATERIALIZED (
      SELECT * FROM north_star_internal.bill_lock_receipts(company,cur,movements)
    ), grouped AS (
      SELECT a.movement,jsonb_agg(a.line) AS lines FROM (
        SELECT (a0.value->>'movement')::uuid AS movement,a0.value AS line FROM jsonb_each(allocations) a0
      ) a GROUP BY a.movement
    )
    SELECT split.bill_line_id,b.movement_id,split.clearing_minor,b.clearing_account_id,
           r.original_entry_id,r.original_line_number,
           (allocations->(split.bill_line_id::text)->>'cents')::bigint AS cents
    FROM locked b JOIN grouped g ON g.movement=b.movement_id
    JOIN platform.stock_clearing_entitlements r
      ON (r.tenant_id,r.environment_id,r.company_id,r.movement_id)=(t,e,company,b.movement_id)
    CROSS JOIN LATERAL north_star_internal.bill_clearing_relief(b.open_quantity,b.open_minor,g.lines) split
    ORDER BY split.bill_line_id LOOP
    IF share.clearing_minor IS DISTINCT FROM share.cents OR share.clearing_minor<=0 THEN
      RAISE EXCEPTION 'billClaim.exactCostRequired'; END IF;
    bill_line_id:=share.bill_line_id;
    movement_id:=share.movement_id;
    quantity:=quantities->>(share.bill_line_id::text);
    clearing_minor:=share.clearing_minor;
    clearing_account_id:=share.clearing_account_id;
    original_entry_id:=share.original_entry_id;
    original_line_number:=share.original_line_number;
    emitted:=emitted+1;
    RETURN NEXT; END LOOP;
  IF emitted<>jsonb_array_length(facts->'lines') THEN
    RAISE EXCEPTION 'billClaim.linesChanged'; END IF; END $$;
REVOKE ALL ON FUNCTION north_star_internal.bill_draft_splits(uuid,text,uuid,uuid,bigint)
  FROM PUBLIC,north_star_runtime,north_star_module_runtime;
