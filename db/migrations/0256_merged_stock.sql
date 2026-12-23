-- MERGE-RECORDS-1 (docs/design-notes/MERGE-RECORDS.md): the stock of a merged part.
--
-- The duplicate's whole stock leaves it and enters the part that stays, location by
-- location, in one posting that commits only with the duplicate's archive. The value
-- goes with it to the cent: each incoming cost is the exact opposite of its outgoing
-- one. A company with stock accounting gets one decision of zero value and no journal.
-- The grant is the reviewed document grant under its own marker, `merge`; the right is
-- the existing one to post stock by hand, asked by the posting in its transaction.
-- Goods that come back later under the old part land there exactly as before, at their own
-- frozen cost, and in the same transaction a second such posting, marked `merge.carry`, takes
-- them on to the part that stays. No rule of a return is touched.
-- No table, role, permission, table grant or EXECUTE grant.

DO $$ DECLARE c text; BEGIN
  SELECT conname INTO STRICT c FROM pg_constraint WHERE conrelid='platform.inventory_movement_facts'::regclass
    AND contype='c' AND pg_get_constraintdef(oid) LIKE '%transferOut%';
  EXECUTE format('ALTER TABLE platform.inventory_movement_facts DROP CONSTRAINT %I',c); END $$;
-- 0250 whole, plus the two sides of a merge, which always carry a frozen cost.
ALTER TABLE platform.inventory_movement_facts
  ADD CHECK ((effect='issue' AND reversal_of_movement_id IS NULL AND quantity_delta<0)
    OR (effect='receive' AND quantity_delta<>0 AND (reversal_of_movement_id IS NOT NULL OR quantity_delta>0)
      AND (reversal_of_movement_id IS NULL OR disposition='complete')
      AND disposition IN ('quantityOnly','complete') AND cost_object_record_id IS NOT NULL)
    OR (effect='return' AND reversal_of_movement_id IS NOT NULL AND quantity_delta>0)
    OR (effect IN ('receipt','shipment') AND disposition IN ('quantityOnly','complete') AND cost_object_record_id IS NULL AND quantity_delta<>0)
    OR (effect IN ('mergeOut','mergeIn') AND disposition<>'quantityOnly' AND cost_object_record_id IS NULL
      AND reversal_of_movement_id IS NULL AND (quantity_delta<0)=(effect='mergeOut') AND quantity_delta<>0)
    OR (effect IN ('adjustment','count','correction','transferIn','transferOut') AND disposition='quantityOnly'
      AND cost_object_record_id IS NULL AND (quantity_delta<>0 OR effect IN ('count','correction'))));

-- 0221 whole, but for what is carried on: a part merged away can have goods come back more than
-- once. Each return carries them on once, for each part it names.
DROP INDEX platform.inventory_document_terminal_source;
CREATE UNIQUE INDEX inventory_document_terminal_source ON platform.inventory_document_grants
  (tenant_id,environment_id,company_id,source_entity_id,source_record_id)
  WHERE consumed_at IS NOT NULL AND NOT reviewed ? 'custody' AND (reviewed#>>'{merge,carry}') IS NULL;
CREATE UNIQUE INDEX inventory_carry_terminal_source ON platform.inventory_document_grants
  (tenant_id,environment_id,company_id,source_entity_id,source_record_id,(reviewed#>>'{merge,carry}'))
  WHERE consumed_at IS NOT NULL AND (reviewed#>>'{merge,carry}') IS NOT NULL;

-- Is `incoming` the exact opposite of `outgoing`: the same coverage, currencies and unit
-- costs, every quantity, value and minor unit with its sign turned?
CREATE FUNCTION north_star_internal.inventory_cost_opposite(outgoing jsonb,incoming jsonb) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT outgoing->'disposition'=incoming->'disposition' AND outgoing->'coverageReason'=incoming->'coverageReason'
    AND outgoing#>>'{unvaluedQuantityDelta,d}'=incoming#>>'{unvaluedQuantityDelta,d}'
    AND (outgoing#>>'{unvaluedQuantityDelta,n}')::numeric=-(incoming#>>'{unvaluedQuantityDelta,n}')::numeric
    AND jsonb_array_length(outgoing->'components')=jsonb_array_length(incoming->'components')
    AND NOT EXISTS (SELECT FROM jsonb_array_elements(outgoing->'components') o WHERE NOT EXISTS (
      SELECT FROM jsonb_array_elements(incoming->'components') i WHERE o->'currency'=i->'currency' AND o->'minorScale'=i->'minorScale'
        AND o->'unitCost'=i->'unitCost' AND (o->>'minorDelta')::numeric=-(i->>'minorDelta')::numeric
        AND o#>>'{coveredQuantityDelta,d}'=i#>>'{coveredQuantityDelta,d}' AND o#>>'{valueDelta,d}'=i#>>'{valueDelta,d}'
        AND (o#>>'{coveredQuantityDelta,n}')::numeric=-(i#>>'{coveredQuantityDelta,n}')::numeric
        AND (o#>>'{valueDelta,n}')::numeric=-(i#>>'{valueDelta,n}')::numeric))
$$;

-- Where a merged record leads: the live end of the chain its archives name, each record still
-- archived at the very revision that wrote "merged into"; null when it is not merged away.
CREATE FUNCTION north_star_internal.inventory_merged_into(t uuid,e uuid,plan jsonb,entity text,record uuid) RETURNS uuid
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE tab text; here uuid:=record; leads uuid; archived timestamptz; rev bigint; seen uuid[]:=ARRAY[record]; BEGIN
  SELECT ent->>'physicalTableName' INTO STRICT tab FROM jsonb_array_elements(plan->'entities') ent WHERE ent->>'entityId'=entity;
  LOOP
    EXECUTE format('SELECT archived_at,revision FROM north_star_module.%I WHERE (tenant_id,environment_id,record_id)=($1,$2,$3)',tab)
      INTO archived,rev USING t,e,here;
    IF rev IS NULL THEN RETURN NULL; END IF;
    IF archived IS NULL THEN RETURN nullif(here,record); END IF;
    SELECT (c#>>'{newState,value}')::uuid INTO leads FROM platform.trust_business_change_documents d
      CROSS JOIN LATERAL jsonb_array_elements(d.changes) c
      WHERE (d.tenant_id,d.environment_id,d.record_type,d.record_id,d.revision)=(t,e,entity,here::text,rev)
        AND d.changes @> '[{"fieldId":"mergedInto"}]'::jsonb AND c->>'fieldId'='mergedInto';
    IF leads IS NULL OR leads=ANY(seen) THEN RETURN NULL; END IF;
    here:=leads; seen:=seen||leads; END LOOP; END $$;

-- The reviewed lines against the facts AND the stored stock rows: at every location one
-- line out of the duplicate and one into the live part that stays, the same unit and
-- quantity and opposite cost.
CREATE FUNCTION north_star_internal.inventory_merge_movements(a platform.inventory_document_grants,plan jsonb,tx uuid,facts jsonb)
RETURNS boolean LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE keep uuid:=(a.reviewed#>>'{merge,into}')::uuid; lines jsonb:=a.reviewed->'lines'; book jsonb:=a.book_plan::jsonb;
  movement jsonb; cols jsonb; item jsonb; matched bigint; stored bigint; BEGIN
  SELECT ent INTO movement FROM jsonb_array_elements(plan->'entities') ent WHERE ent->>'entityId'=plan#>>'{documentStock,members,movementEntity}';
  cols:=movement#>'{factStorage,fieldColumns}';
  SELECT ent INTO item FROM jsonb_array_elements(plan->'entities') ent
    JOIN jsonb_array_elements(plan->'relations') rel ON rel->>'targetEntityId'=ent->>'entityId'
    WHERE ent->>'entityId'=a.source_entity_id AND rel->>'sourceEntityId'=movement->>'entityId'
      AND rel#>>'{relationColumn,physicalName}'=cols->>'itemId';
  IF cols IS NULL OR item IS NULL OR keep IS NULL OR keep=a.source_record_id OR book IS NULL OR NOT a.reviewed ? 'costDigest'
    OR a.reviewed ?| ARRAY['custody','originalTransaction','originalRecord','effect'] OR a.reviewed->>'lineEntity' IS DISTINCT FROM a.source_entity_id
    OR jsonb_array_length(lines)=0 OR jsonb_array_length(lines)<>jsonb_array_length(facts)
    OR (SELECT count(DISTINCT l->>'id') FROM jsonb_array_elements(lines) l)<>jsonb_array_length(lines)
    OR (SELECT count(DISTINCT x->>'movement_id') FROM jsonb_array_elements(facts) x)<>jsonb_array_length(facts)
    OR EXISTS (SELECT FROM jsonb_to_recordset(lines) l("itemId" uuid,"locationId" uuid,"unitId" text,quantity numeric)
      GROUP BY l."locationId" HAVING count(*)<>2 OR count(DISTINCT l."unitId")<>1 OR sum(l.quantity)<>0
        OR count(*) FILTER (WHERE l."itemId"=a.source_record_id AND l.quantity<0)<>1
        OR count(*) FILTER (WHERE l."itemId"=keep AND l.quantity>0)<>1)
    OR EXISTS (SELECT FROM jsonb_to_recordset(lines) o(id text,"locationId" uuid,quantity numeric)
      JOIN jsonb_to_recordset(lines) i(id text,"locationId" uuid,quantity numeric) ON i."locationId"=o."locationId" AND i.quantity>0
      WHERE o.quantity<0 AND north_star_internal.inventory_cost_opposite(book->o.id,book->i.id) IS NOT TRUE)
    OR EXISTS (SELECT FROM jsonb_array_elements(facts) x WHERE x->>'reversal_of_movement_id' IS NOT NULL
      OR x->>'cost_object_record_id' IS NOT NULL OR x->>'cost_object_entity_id' IS NOT NULL
      OR x->>'basis_digest' IS DISTINCT FROM a.reviewed->>'costDigest' OR (x ? 'cost_plan' AND x->>'cost_plan' IS DISTINCT FROM a.book_plan))
    THEN RETURN false; END IF;
  EXECUTE format('SELECT count(DISTINCT m.record_id) FROM north_star_module.%I m
    JOIN jsonb_to_recordset($1) x(movement_id uuid,source_line_id uuid,source_line_entity_id text,item_id uuid,location_id uuid,
      base_unit_id text,quantity_delta numeric,effective_at timestamptz,recorded_at timestamptz,business_day date)
      ON m.record_id=x.movement_id AND m.business_period=x.business_day
    JOIN jsonb_array_elements($2) l ON l->>''id''=x.source_line_id::text
    WHERE (m.tenant_id,m.environment_id,m.legal_entity_id)=($3,$4,$5) AND m.archived_at IS NULL
      AND m.%I=''documentStock'' AND m.%I::text=$6 AND m.%I::text=l->>''id'' AND m.%I=$7
      AND (m.%I::text,m.%I::text,m.%I,m.%I)=(l->>''itemId'',l->>''locationId'',l->>''unitId'',(l->>''quantity'')::numeric)
      AND (x.item_id::text,x.location_id::text,x.base_unit_id,x.quantity_delta)=(l->>''itemId'',l->>''locationId'',l->>''unitId'',(l->>''quantity'')::numeric)
      AND x.source_line_entity_id=$8 AND m.%I=x.recorded_at AND m.%I=x.effective_at
      -- Now; what is carried on never before the return it follows, which may state a later hour.
      AND (x.effective_at=x.recorded_at OR ($9 AND x.effective_at>x.recorded_at))',
    movement->>'physicalTableName',cols->>'sourceType',cols->>'sourceId',cols->>'sourceLine',cols->>'sourceRevision',
    cols->>'itemId',cols->>'locationId',cols->>'unitId',cols->>'quantityDelta',cols->>'recordedAt',
    movement#>>'{factStorage,businessPeriod,effectiveAtColumn}')
    INTO matched USING facts,lines,a.tenant_id,a.environment_id,a.company_id,tx::text,a.source_revision,a.source_entity_id,
      coalesce(a.reviewed->'merge' ? 'carry',false);
  EXECUTE format('SELECT count(*) FROM north_star_module.%I WHERE (tenant_id,environment_id,legal_entity_id)=($1,$2,$3)
      AND %I=''documentStock'' AND %I::text=$4 AND archived_at IS NULL',movement->>'physicalTableName',cols->>'sourceType',cols->>'sourceId')
    INTO stored USING a.tenant_id,a.environment_id,a.company_id,tx::text;
  RETURN matched=stored AND matched=jsonb_array_length(facts); END $$;

-- Asked once, when the grant is consumed: nothing is left on the duplicate at any place of this
-- company, and the part that stays is live. What is carried on after a return leaves a duplicate that
-- is merged away already, at the revision its archive wrote, into the live end of its chain.
CREATE FUNCTION north_star_internal.inventory_merge_whole(a platform.inventory_document_grants) RETURNS boolean
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE plan jsonb:=north_star_internal.inventory_stock_plan(a.tenant_id,a.environment_id,a.release_id); movement jsonb; cols jsonb;
  remaining boolean; live boolean; BEGIN
  SELECT ent INTO STRICT movement FROM jsonb_array_elements(plan->'entities') ent WHERE ent->>'entityId'=plan#>>'{documentStock,members,movementEntity}';
  cols:=movement#>'{factStorage,fieldColumns}';
  EXECUTE format('SELECT EXISTS (SELECT FROM north_star_module.%I WHERE (tenant_id,environment_id,legal_entity_id)=($1,$2,$3) AND %I::uuid=$4
      GROUP BY %I HAVING sum(%I)<>0)',movement->>'physicalTableName',cols->>'itemId',cols->>'locationId',cols->>'quantityDelta')
    INTO remaining USING a.tenant_id,a.environment_id,a.company_id,a.source_record_id;
  EXECUTE format('SELECT EXISTS (SELECT FROM north_star_module.%I WHERE (tenant_id,environment_id,record_id)=($1,$2,$3) AND archived_at IS NULL)',
    (SELECT ent->>'physicalTableName' FROM jsonb_array_elements(plan->'entities') ent WHERE ent->>'entityId'=a.source_entity_id))
    INTO live USING a.tenant_id,a.environment_id,(a.reviewed#>>'{merge,into}')::uuid;
  IF a.reviewed->'merge' ? 'carry' AND (NOT EXISTS (SELECT FROM platform.trust_business_change_documents d
      WHERE (d.tenant_id,d.environment_id,d.record_type,d.record_id,d.revision)=
        (a.tenant_id,a.environment_id,a.source_entity_id,a.source_record_id::text,a.source_revision)
        AND d.changes @> '[{"fieldId":"mergedInto"}]'::jsonb)
    OR north_star_internal.inventory_merged_into(a.tenant_id,a.environment_id,plan,a.source_entity_id,a.source_record_id)
      IS DISTINCT FROM (a.reviewed#>>'{merge,into}')::uuid) THEN RETURN false; END IF;
  RETURN NOT remaining AND live; END $$;

-- A company with stock accounting: both sides fully valued in one currency, funded by booked
-- stock, on an open day, and the duplicate's own book at exactly zero afterwards.
CREATE FUNCTION north_star_internal.stock_book_merge(a platform.inventory_document_grants) RETURNS void
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=a.tenant_id; e uuid:=a.environment_id; c uuid:=a.company_id; tx uuid:=a.transaction_id;
  keep uuid:=(a.reviewed#>>'{merge,into}')::uuid; cur text; ids uuid[]; books platform.ledger_companies; day date; BEGIN
  IF a.book_plan IS NULL OR NOT a.reviewed @> '{"stockJournal":true}' THEN RAISE EXCEPTION 'stockAccounting.valuedRefused'; END IF;
  SELECT min(k.currency),array_agg(m.movement_id ORDER BY m.source_line_id) INTO cur,ids FROM platform.inventory_movement_facts m
    LEFT JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
    WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx);
  IF cur IS NULL OR EXISTS (SELECT FROM platform.inventory_movement_facts m WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx)
      AND (m.disposition<>'complete' OR m.effect NOT IN ('mergeOut','mergeIn') OR m.item_id NOT IN (a.source_record_id,keep)
        OR north_star_internal.inventory_cost_matches(a,m) IS NOT TRUE))
    -- Every valued movement of either part is in this one currency, and none waits for its journal.
    OR EXISTS (SELECT FROM platform.inventory_movement_facts m JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
      LEFT JOIN platform.stock_accounting_outcomes o USING (tenant_id,environment_id,company_id,transaction_id)
      WHERE (m.tenant_id,m.environment_id,m.company_id)=(t,e,c) AND m.item_id IN (a.source_record_id,keep)
        AND (k.currency<>cur OR (o.disposition='held' AND NOT EXISTS (SELECT FROM platform.stock_accounting_releases r
          WHERE (r.tenant_id,r.environment_id,r.company_id,r.transaction_id)=(t,e,c,m.transaction_id)))))
    OR (SELECT (coalesce(sum(k.minor_delta),0),coalesce(sum(m.quantity_delta) FILTER (WHERE m.disposition='complete'),0))=(0,0)
      FROM platform.inventory_movement_facts m LEFT JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.item_id)=(t,e,c,a.source_record_id)) IS NOT TRUE
    THEN RAISE EXCEPTION 'stockAccounting.costHoldRefused'; END IF;
  SELECT * INTO STRICT books FROM platform.ledger_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c) FOR SHARE;
  SELECT north_star_internal.ledger_business_day(c,m.effective_at) INTO day FROM platform.inventory_movement_facts m
    WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx) LIMIT 1;
  IF day<books.books_start OR day<=books.closed_through THEN RAISE EXCEPTION 'stockAccounting.beforeBooks'; END IF;
  PERFORM north_star_internal.stock_require_append(t,e,c,tx);
  INSERT INTO platform.stock_accounting_obligations(tenant_id,environment_id,company_id,transaction_id,document_grant,document_xact)
    VALUES(t,e,c,tx,a.grant_id,pg_current_xact_id());
  INSERT INTO platform.stock_accounting_outcomes(tenant_id,environment_id,company_id,transaction_id,disposition,currency_code,known_minor,movement_ids)
    VALUES(t,e,c,tx,'zeroValue',cur,0,ids); END $$;

REVOKE ALL ON FUNCTION north_star_internal.inventory_cost_opposite(jsonb,jsonb),
  north_star_internal.inventory_merged_into(uuid,uuid,jsonb,text,uuid),
  north_star_internal.inventory_merge_movements(platform.inventory_document_grants,jsonb,uuid,jsonb),
  north_star_internal.inventory_merge_whole(platform.inventory_document_grants),
  north_star_internal.stock_book_merge(platform.inventory_document_grants) FROM PUBLIC;

-- 0231 whole, under the name 0250 gave it (its wrapper decides goods sent back first), plus the merge.
CREATE OR REPLACE FUNCTION north_star_internal.inventory_reviewed_movements_v7(a platform.inventory_document_grants, tx uuid, facts jsonb)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE plan jsonb; route jsonb; movement jsonb; cols jsonb; matched bigint; stored bigint;
  effect text; role_option text; reversal_column text; basis jsonb; part boolean; BEGIN
  plan:=north_star_internal.inventory_stock_plan(a.tenant_id,a.environment_id,a.release_id);
  IF a.reviewed ? 'merge' THEN RETURN north_star_internal.inventory_merge_movements(a,plan,tx,facts); END IF;
  SELECT v INTO route FROM jsonb_array_elements(plan#>'{documentStock,operations}') v WHERE
    v->>'operationId'=a.operation_id AND v#>>'{block,header,entity}'=a.source_entity_id;
  effect:=route#>>'{block,effect}';
  -- UNIT-STOCK-1: a transfer, and only a transfer, carries its booking.
  IF (effect='transfer') IS DISTINCT FROM (a.reviewed ? 'custody') THEN RETURN false; END IF;
  IF effect='transfer' THEN RETURN north_star_internal.inventory_custody_movements(a,plan,route,tx,facts); END IF;
  IF effect IS NULL OR (effect='return')<>(a.reviewed ? 'originalTransaction') THEN RETURN false; END IF;
  -- RETURN-PART-1: only a return with its own lines carries the part marker.
  part:=route#>>'{block,bindingVersion}'='documentStock/v7';
  IF (a.reviewed ? 'partReturn') IS DISTINCT FROM part OR (part AND a.reviewed->'partReturn' IS DISTINCT FROM 'true'::jsonb)
    THEN RETURN false; END IF;
  -- Only a fresh receive may carry this review marker. Previously issued
  -- grants do not have it. Never derive the direction from an input sign.
  IF effect='receive' THEN
    IF route#>>'{block,bindingVersion}'='documentStock/v5' THEN
      IF route#>>'{block,costing}' IS DISTINCT FROM 'actual'
        OR north_star_internal.inventory_actual_receipt_matches(a,plan,route) IS DISTINCT FROM true
        OR EXISTS (SELECT FROM jsonb_array_elements(facts) x WHERE
          x->>'basis_digest' IS DISTINCT FROM a.reviewed->>'costDigest'
          OR (x ? 'cost_plan' AND x->>'cost_plan' IS DISTINCT FROM a.book_plan))
        THEN RETURN false; END IF;
    ELSIF route#>>'{block,bindingVersion}' IS DISTINCT FROM 'documentStock/v4'
      OR route#>>'{block,costing}' IS DISTINCT FROM 'quantityOnly'
      OR a.reviewed ?| ARRAY['costDigest','figuresDigest'] OR a.book_plan IS NOT NULL
      OR EXISTS (SELECT FROM jsonb_array_elements(facts) x WHERE x->>'cost_plan' IS NOT NULL OR x->>'basis_digest' IS NOT NULL)
      THEN RETURN false; END IF;
    IF a.reviewed ? 'originalRecord'
      OR (a.reviewed ? 'stockJournal' AND
        (route#>>'{block,bindingVersion}' IS DISTINCT FROM 'documentStock/v5'
          OR a.reviewed->'stockJournal' IS DISTINCT FROM 'true'::jsonb))
      OR a.reviewed->>'effect' IS DISTINCT FROM 'receive'
      OR plan#>>'{documentStock,members,reversalField}' IS NULL
      OR NOT EXISTS (SELECT FROM jsonb_array_elements(plan->'relations') parent
        WHERE parent->>'relationId'=route#>>'{block,lines,relation}' AND parent->>'ownership'='parentScopedChild'
          AND parent->>'sourceEntityId'=a.reviewed->>'lineEntity' AND parent->>'targetEntityId'=a.source_entity_id)
      OR NOT EXISTS (SELECT FROM jsonb_array_elements(plan->'relations') cost
        WHERE cost->>'relationId'=route#>>'{block,roles,costObject}' AND cost->>'ownership'='reference'
          AND cost->>'sourceEntityId' IN (a.source_entity_id,a.reviewed->>'lineEntity')
          AND cost->>'targetEntityId'=a.reviewed->>'costEntity')
      OR EXISTS (SELECT FROM jsonb_array_elements(facts) x WHERE x->>'reversal_of_movement_id' IS NOT NULL)
      OR EXISTS (SELECT FROM jsonb_array_elements(a.reviewed->'lines') l WHERE l ? 'originalMovementId')
      -- Count equality alone could match one input twice and miss a line.
      OR (SELECT count(DISTINCT l->>'id') FROM jsonb_array_elements(a.reviewed->'lines') l)
        <> jsonb_array_length(a.reviewed->'lines')
      OR (SELECT count(DISTINCT (x->>'source_line_id')::uuid) FROM jsonb_array_elements(facts) x) <> jsonb_array_length(facts)
      OR (SELECT count(DISTINCT (x->>'movement_id')::uuid) FROM jsonb_array_elements(facts) x) <> jsonb_array_length(facts)
      THEN RETURN false; END IF;
  ELSIF effect NOT IN ('issue','return') OR a.reviewed ? 'effect' THEN RETURN false; END IF;
  IF (route#>>'{block,costing}' IN ('movingAverage','actual')) IS DISTINCT FROM (a.reviewed ? 'costDigest') THEN RETURN false; END IF;
  IF effect='return' AND EXISTS (SELECT FROM platform.inventory_movement_facts src WHERE
    (src.tenant_id,src.environment_id,src.company_id,src.transaction_id)=(a.tenant_id,a.environment_id,a.company_id,(a.reviewed->>'originalTransaction')::uuid)
    AND (src.disposition='quantityOnly') IS DISTINCT FROM (a.book_plan IS NULL)) THEN RETURN false; END IF;
  IF plan#>>'{documentStock,members,reversalField}' IS NULL THEN
    RETURN north_star_internal.inventory_legacy_reviewed_movements(a,tx,facts); END IF;
  SELECT ent INTO STRICT movement FROM jsonb_array_elements(plan->'entities') ent WHERE ent->>'entityId'=plan#>>'{documentStock,members,movementEntity}';
  cols:=movement#>'{factStorage,fieldColumns}';
  role_option:=plan#>>ARRAY['documentStock','members','movement',effect];
  SELECT col->>'physicalName' INTO STRICT reversal_column FROM jsonb_array_elements(movement->'columns') col
    WHERE col->>'canonicalFieldId'=plan#>>'{documentStock,members,reversalField}';
  IF effect='return' THEN
    basis:=north_star_internal.inventory_issue_basis(a.tenant_id,a.environment_id,a.company_id,route#>>'{block,issueOperation}',
      (SELECT v#>>'{block,header,entity}' FROM jsonb_array_elements(plan#>'{documentStock,operations}') v WHERE
        v->>'operationId'=route#>>'{block,issueOperation}'),(a.reviewed->>'originalRecord')::uuid);
    IF part THEN
      IF basis IS NULL OR north_star_internal.inventory_part_return_matches(a,tx,basis,facts) IS NOT TRUE THEN RETURN false; END IF;
    ELSIF basis IS NULL OR jsonb_array_length(basis)<>jsonb_array_length(facts) OR EXISTS (
      SELECT FROM jsonb_to_recordset(basis) src(movement_id uuid,transaction_id uuid,source_line_id uuid,item_id uuid,location_id uuid,
        cost_object_entity_id text,cost_object_record_id uuid,base_unit_id text,quantity_delta numeric,effective_at timestamptz,recorded_at timestamptz)
      WHERE src.transaction_id IS DISTINCT FROM (a.reviewed->>'originalTransaction')::uuid OR NOT EXISTS (
        SELECT FROM jsonb_to_recordset(facts) x(movement_id uuid,reversal_of_movement_id uuid,source_line_id uuid,item_id uuid,
          location_id uuid,cost_object_entity_id text,cost_object_record_id uuid,base_unit_id text,quantity_delta numeric,
          effective_at timestamptz,recorded_at timestamptz)
        WHERE (x.reversal_of_movement_id,x.source_line_id,x.item_id,x.location_id,x.cost_object_entity_id,x.cost_object_record_id,
          x.base_unit_id,x.quantity_delta)=(src.movement_id,src.source_line_id,src.item_id,src.location_id,src.cost_object_entity_id,
          src.cost_object_record_id,src.base_unit_id,-src.quantity_delta)
        AND (x.effective_at,x.recorded_at,tx,x.source_line_id,'return'::text COLLATE "C",x.movement_id)>
          (src.effective_at,src.recorded_at,src.transaction_id,src.source_line_id,'issue'::text COLLATE "C",src.movement_id)))
      THEN RETURN false; END IF; END IF;
  EXECUTE format('SELECT count(*) FROM north_star_module.%I m
    JOIN jsonb_to_recordset($1) x(movement_id uuid,reversal_of_movement_id uuid,source_line_id uuid,source_line_entity_id text,cost_object_entity_id text,
      cost_object_record_id uuid,item_id uuid,location_id uuid,base_unit_id text,quantity_delta numeric,effective_at timestamptz,
      recorded_at timestamptz,business_day date) ON m.record_id=x.movement_id AND m.business_period=x.business_day
    JOIN jsonb_array_elements($2->''lines'') l ON l->>''id''=x.source_line_id::text
    WHERE (m.tenant_id,m.environment_id,m.legal_entity_id) = ($3,$4,$5) AND m.archived_at IS NULL
      AND m.%I=''documentStock'' AND m.%I::text=$6 AND m.%I::text=l->>''id'' AND m.%I=$7
      AND m.%I::text=x.item_id::text AND m.%I::text=x.location_id::text AND m.%I=x.base_unit_id AND m.%I=x.quantity_delta
      AND m.%I=x.recorded_at AND m.%I=x.effective_at AND m.%I=$8 AND m.%I::uuid IS NOT DISTINCT FROM x.reversal_of_movement_id
      AND (x.item_id::text,x.location_id::text,x.base_unit_id,x.cost_object_record_id::text) =
          (l->>''itemId'',l->>''locationId'',l->>''unitId'',l->>''costId'')
      AND (l->>''quantity'')::numeric>0 AND x.quantity_delta=(l->>''quantity'')::numeric * $9
      AND x.reversal_of_movement_id::text IS NOT DISTINCT FROM (l->>''originalMovementId'')
      AND x.source_line_entity_id=$2->>''lineEntity'' AND x.cost_object_entity_id=$2->>''costEntity''
      AND x.effective_at=($2->>''effectiveAt'')::timestamptz',
    movement->>'physicalTableName',cols->>'sourceType',cols->>'sourceId',cols->>'sourceLine',cols->>'sourceRevision',
    cols->>'itemId',cols->>'locationId',cols->>'unitId',cols->>'quantityDelta',cols->>'recordedAt',
    movement#>>'{factStorage,businessPeriod,effectiveAtColumn}',cols->>'postingRole',reversal_column)
    INTO matched USING facts,a.reviewed,a.tenant_id,a.environment_id,a.company_id,tx::text,a.source_revision,role_option,(CASE WHEN effect IN ('return','receive') THEN 1 ELSE -1 END);
  EXECUTE format('SELECT count(*) FROM north_star_module.%I WHERE (tenant_id,environment_id,legal_entity_id)=($1,$2,$3)
      AND %I=''documentStock'' AND %I::text=$4 AND archived_at IS NULL',movement->>'physicalTableName',cols->>'sourceType',cols->>'sourceId')
    INTO stored USING a.tenant_id,a.environment_id,a.company_id,tx::text;
  RETURN matched>0 AND matched=stored AND matched=jsonb_array_length(facts) AND matched=jsonb_array_length(a.reviewed->'lines'); END $function$;

-- 0221 whole: a merge writes mergeOut/mergeIn facts and names no cost object.
CREATE OR REPLACE FUNCTION platform.inventory_finish_document(g uuid, inv uuid, tx uuid, facts jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE a platform.inventory_document_grants; BEGIN
  UPDATE platform.inventory_document_grants SET book_plan=facts#>>'{0,cost_plan}', consumed_at=clock_timestamp(),invocation_id=inv,transaction_id=tx
    WHERE grant_id=g AND consumed_at IS NULL AND attested_at>=clock_timestamp()-interval '15 minutes'
      AND tenant_id=north_star_internal.trusted_tenant_id() AND environment_id=north_star_internal.trusted_environment_id()
      AND principal_id=nullif(current_setting('north_star.principal_id',true),'')::uuid
      AND EXISTS (SELECT FROM platform.active_release_pointers p WHERE
      (p.tenant_id,p.environment_id,p.release_id,p.fence)=(inventory_document_grants.tenant_id,inventory_document_grants.environment_id,inventory_document_grants.release_id,inventory_document_grants.fence))
    AND operation_id=current_setting('north_star.creation_action',true) RETURNING * INTO a;
  IF NOT FOUND THEN RAISE EXCEPTION 'inventory.documentApprovalRequired'; END IF;
  IF coalesce(jsonb_array_length(facts),0)=0
    THEN RAISE EXCEPTION 'inventory.documentIncomplete'; END IF;
  IF EXISTS (SELECT FROM jsonb_array_elements(facts) x WHERE (x->>'basis_digest') IS DISTINCT FROM (a.reviewed->>'costDigest'))
    OR north_star_internal.inventory_reviewed_movements(a,tx,facts) IS NOT TRUE THEN
    RAISE EXCEPTION 'inventory.documentIncomplete'; END IF;
  IF a.reviewed ? 'merge' THEN IF NOT north_star_internal.inventory_merge_whole(a) THEN
    RAISE EXCEPTION 'inventory.documentIncomplete'; END IF; END IF;
  -- Its own IF: only a hand-over has a phase, and NULL AND x still asks x.
  IF a.reviewed#>>'{custody,phase}'='out' THEN IF NOT north_star_internal.inventory_custody_declared(a) THEN
    RAISE EXCEPTION 'inventory.documentIncomplete'; END IF; END IF;
  IF a.book_plan IS NOT NULL AND EXISTS (SELECT FROM jsonb_to_recordset(facts) x(item_id uuid,effective_at timestamptz,
      recorded_at timestamptz,source_line_id uuid,movement_id uuid) JOIN platform.inventory_movement_facts m ON
      (m.tenant_id,m.environment_id,m.company_id,m.item_id)=(a.tenant_id,a.environment_id,a.company_id,x.item_id) AND m.basis_digest IS NOT NULL
      WHERE (m.effective_at,m.recorded_at,m.transaction_id,m.source_line_id,m.effect COLLATE "C",m.movement_id)>
        (x.effective_at,x.recorded_at,tx,x.source_line_id,(CASE WHEN a.reviewed ? 'merge' THEN 'mergeIn' WHEN a.reviewed ? 'originalTransaction' THEN 'return' ELSE 'issue' END) COLLATE "C",x.movement_id))
    THEN RAISE EXCEPTION 'inventory.documentCostOrder'; END IF;
  INSERT INTO platform.inventory_movement_facts(tenant_id,environment_id,company_id,movement_id,transaction_id,
    operation_id,source_entity_id,source_record_id,source_line_entity_id,source_line_id,source_revision,effect,disposition,
    cost_object_entity_id,cost_object_record_id,item_id,location_id,base_unit_id,quantity_delta,effective_at,recorded_at,business_day,reversal_of_movement_id,basis_digest,coverage_reason,unvalued_quantity_delta)
  SELECT a.tenant_id,a.environment_id,a.company_id,x.movement_id,tx,a.operation_id,a.source_entity_id,a.source_record_id,
    x.source_line_entity_id,x.source_line_id,a.source_revision,
    CASE WHEN a.reviewed ? 'merge' THEN CASE WHEN x.quantity_delta<0 THEN 'mergeOut' ELSE 'mergeIn' END
      WHEN a.reviewed ? 'custody' THEN CASE WHEN x.quantity_delta<0 THEN 'transferOut' ELSE 'transferIn' END
      WHEN a.reviewed->>'effect'='receive' THEN 'receive' WHEN a.reviewed ? 'originalTransaction' THEN 'return' ELSE 'issue' END,
    CASE WHEN a.book_plan IS NULL THEN 'quantityOnly' ELSE cost->>'disposition' END,x.cost_object_entity_id,x.cost_object_record_id,
    x.item_id,x.location_id,x.base_unit_id,x.quantity_delta,x.effective_at,x.recorded_at,x.business_day,x.reversal_of_movement_id,
    a.reviewed->>'costDigest',cost->>'coverageReason',cost->'unvaluedQuantityDelta'
    FROM jsonb_to_recordset(facts) x(movement_id uuid,reversal_of_movement_id uuid,source_line_entity_id text,source_line_id uuid,cost_object_entity_id text,
      cost_object_record_id uuid,item_id uuid,location_id uuid,base_unit_id text,quantity_delta numeric,effective_at timestamptz,
      recorded_at timestamptz,business_day date)
    CROSS JOIN LATERAL (SELECT a.book_plan::jsonb->x.source_line_id::text AS cost) plan
    WHERE a.reviewed ?| ARRAY['custody','merge'] OR (x.cost_object_entity_id IS NOT NULL AND x.cost_object_record_id IS NOT NULL);
  INSERT INTO platform.inventory_cost_components(tenant_id,environment_id,company_id,movement_id,currency,minor_scale,
    minor_delta,covered_quantity_delta,unit_cost,value_delta)
    SELECT a.tenant_id,a.environment_id,a.company_id,x.movement_id,c.currency,c."minorScale",c."minorDelta",
      c."coveredQuantityDelta",c."unitCost",c."valueDelta" FROM jsonb_to_recordset(facts) x(movement_id uuid,source_line_id uuid)
      CROSS JOIN LATERAL jsonb_to_recordset(a.book_plan::jsonb->x.source_line_id::text->'components')
        c(currency text,"minorScale" smallint,"minorDelta" numeric,"coveredQuantityDelta" jsonb,"unitCost" jsonb,"valueDelta" jsonb);
  PERFORM north_star_internal.stock_book_document(a); END $function$;

-- 0221 whole, plus the merge.
CREATE OR REPLACE FUNCTION platform.inventory_document_matches(inv uuid, tx uuid, r uuid, f bigint, op text, c uuid, entity text, record uuid, revision bigint, digest text, facts jsonb)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
  SELECT EXISTS (SELECT FROM platform.inventory_document_grants a WHERE
    (a.tenant_id,a.environment_id,a.principal_id,a.invocation_id,a.transaction_id,a.release_id,a.fence,a.operation_id,a.company_id,
     a.source_entity_id,a.source_record_id,a.source_revision,a.line_digest)=
    (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),
     nullif(current_setting('north_star.principal_id',true),'')::uuid,inv,tx,r,f,op,c,entity,record,revision,digest)
    AND EXISTS (SELECT FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id,p.release_id,p.fence)=(a.tenant_id,a.environment_id,a.release_id,a.fence))
    AND north_star_internal.inventory_reviewed_movements(a,tx,facts)
    AND jsonb_array_length(facts)>0
    AND (SELECT count(*) FROM platform.inventory_movement_facts m WHERE
      (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(a.tenant_id,a.environment_id,c,tx))=jsonb_array_length(facts)
    AND NOT EXISTS (SELECT FROM jsonb_to_recordset(facts) x(basis_digest text,movement_id uuid,reversal_of_movement_id uuid,source_line_entity_id text,source_line_id uuid,
      cost_object_entity_id text,cost_object_record_id uuid,item_id uuid,location_id uuid,base_unit_id text,quantity_delta numeric,
      effective_at timestamptz,recorded_at timestamptz,business_day date) WHERE NOT EXISTS (
      SELECT FROM platform.inventory_movement_facts m WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id,
        m.operation_id,m.source_entity_id,m.source_record_id,m.source_revision,m.version,m.effect,m.movement_id,
        m.source_line_entity_id,m.source_line_id,m.item_id,m.location_id,
        m.base_unit_id,m.quantity_delta,m.effective_at,m.recorded_at,m.business_day)=
        (a.tenant_id,a.environment_id,c,tx,op,entity,record,revision,1,
        CASE WHEN a.reviewed ? 'merge' THEN CASE WHEN x.quantity_delta<0 THEN 'mergeOut' ELSE 'mergeIn' END
      WHEN a.reviewed ? 'custody' THEN CASE WHEN x.quantity_delta<0 THEN 'transferOut' ELSE 'transferIn' END
          WHEN a.reviewed->>'effect'='receive' THEN 'receive' WHEN a.reviewed ? 'originalTransaction' THEN 'return' ELSE 'issue' END,
        x.movement_id,x.source_line_entity_id,
        x.source_line_id,x.item_id,x.location_id,x.base_unit_id,x.quantity_delta,
        x.effective_at,x.recorded_at,x.business_day) AND (m.cost_object_entity_id,m.cost_object_record_id) IS NOT DISTINCT FROM (x.cost_object_entity_id,x.cost_object_record_id)
        AND (a.reviewed ?| ARRAY['custody','merge'] OR x.cost_object_record_id IS NOT NULL)
        AND m.reversal_of_movement_id IS NOT DISTINCT FROM x.reversal_of_movement_id AND north_star_internal.inventory_cost_matches(a,m) AND m.basis_digest IS NOT DISTINCT FROM x.basis_digest)))
$function$;

-- 0254 whole: a merge's posting leaves the duplicate's row alone; its transition is the
-- archive of the same transaction, which must name the same target and this posting. What is
-- carried on after a return has its archive behind it (inventory_merge_whole asked for it).
CREATE OR REPLACE FUNCTION north_star_internal.inventory_document_receipt()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$ BEGIN
  IF NOT EXISTS (SELECT FROM platform.semantic_operation_receipts s
    JOIN platform.trust_action_invocations i USING (tenant_id,environment_id,invocation_id)
    JOIN platform.trust_business_change_documents d USING (tenant_id,environment_id,invocation_id)
    WHERE (s.tenant_id,s.environment_id,s.invocation_id,s.action_id,s.principal_id,s.release_id)=
      (NEW.tenant_id,NEW.environment_id,NEW.invocation_id,NEW.operation_id,NEW.principal_id,NEW.release_id)
    AND s.input_digest_version=7 AND s.mutation_result->>'transactionId'=NEW.transaction_id::text
    AND i.action_id=NEW.operation_id AND i.outcome='SUCCEEDED' AND i.execution_principal_id=NEW.principal_id
    AND i.channel=NEW.channel AND NEW.human_id=coalesce(i.approving_human_id,
      CASE WHEN i.execution_principal_kind='HUMAN' THEN i.execution_principal_id END)
    AND d.record_type=NEW.source_entity_id AND d.record_id=NEW.source_record_id::text AND d.revision=NEW.source_revision+CASE WHEN NEW.reviewed ?| ARRAY['custody','merge'] THEN 0 ELSE 1 END
    AND CASE WHEN NEW.reviewed->'merge' ? 'carry' THEN true
      WHEN NEW.reviewed ? 'merge' THEN EXISTS (SELECT FROM platform.trust_business_change_documents z WHERE
        (z.tenant_id,z.environment_id,z.record_type,z.record_id,z.revision,z.writer_xid)=
          (NEW.tenant_id,NEW.environment_id,NEW.source_entity_id,NEW.source_record_id::text,NEW.source_revision+1,pg_current_xact_id())
        AND z.changes @> jsonb_build_array(
          jsonb_build_object('fieldId','mergedInto','newState',jsonb_build_object('value',NEW.reviewed#>>'{merge,into}')),
          jsonb_build_object('fieldId','mergedStock','newState',jsonb_build_object('value',NEW.transaction_id::text))))
      WHEN NEW.reviewed ? 'custody' THEN EXISTS (SELECT FROM platform.booking_history h WHERE
        (h.tenant_id,h.environment_id,h.booking_id)=(NEW.tenant_id,NEW.environment_id,(NEW.reviewed#>>'{custody,bookingId}')::uuid)
        AND CASE WHEN NEW.reviewed#>>'{custody,phase}'='out' THEN h.after_fact ELSE h.before_fact END->>'state'='inUse'
        AND (h.after_fact->>'state',h.after_fact->>'resource_key') IS DISTINCT FROM (h.before_fact->>'state',h.before_fact->>'resource_key')
        AND north_star_internal.booking_stock_matches(NEW,h,NEW.reviewed#>>'{custody,phase}'))
      ELSE EXISTS (SELECT FROM platform.record_creation_occurrences o JOIN platform.record_creation_batches b
      USING (tenant_id,environment_id,writer_xid,request_id,action_id) WHERE
      (o.tenant_id,o.environment_id,o.company_id,o.action_id,o.record_type,o.record_id,o.kind,b.outbox_id)=
      (NEW.tenant_id,NEW.environment_id,NEW.company_id,NEW.operation_id,NEW.source_entity_id,NEW.source_record_id,'transitioned',s.outbox_id)) END
    AND jsonb_array_length(s.mutation_result->'movements')>0
    AND NOT EXISTS (SELECT FROM jsonb_array_elements(s.mutation_result->'movements') v WHERE NOT EXISTS
      (SELECT FROM platform.inventory_movement_facts m WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id,m.movement_id)=
        (NEW.tenant_id,NEW.environment_id,NEW.company_id,NEW.transaction_id,(v->>'movementId')::uuid))))
    THEN RAISE EXCEPTION 'inventory.documentIncomplete'; END IF;
  RETURN NULL; END $function$;

-- 0221 whole, plus the merge: its two frozen costs are checked against its own grant.
CREATE OR REPLACE FUNCTION north_star_internal.inventory_book_history(op text,c uuid,r uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id(); answer jsonb; enrolled boolean; BEGIN
  enrolled:=EXISTS (SELECT FROM platform.stock_accounting_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c));
  IF enrolled AND NOT EXISTS (SELECT FROM platform.stock_document_routes
    WHERE (tenant_id,environment_id,company_id,release_id,operation_id)=(t,e,c,r,op)) THEN RETURN NULL; END IF;
  IF north_star_internal.inventory_valued_route(op,c,r) IS NULL THEN RETURN NULL; END IF;
  SELECT CASE WHEN bool_or(CASE WHEN m.effect='receive' THEN
      a.grant_id IS NULL OR a.reviewed->>'effect' IS DISTINCT FROM 'receive' OR a.operation_id<>m.operation_id
      OR a.source_entity_id<>m.source_entity_id OR a.source_record_id<>m.source_record_id
      OR a.source_revision<>m.source_revision OR north_star_internal.inventory_cost_matches(a,m) IS DISTINCT FROM true
    WHEN m.effect IN ('mergeOut','mergeIn') THEN
      a.grant_id IS NULL OR NOT a.reviewed ? 'merge' OR a.operation_id<>m.operation_id OR a.source_entity_id<>m.source_entity_id
      OR a.source_record_id<>m.source_record_id OR a.source_revision<>m.source_revision
      OR north_star_internal.inventory_cost_matches(a,m) IS DISTINCT FROM true
    WHEN m.effect IN ('issue','return') THEN
      a.grant_id IS NULL OR north_star_internal.inventory_cost_matches(a,m) IS DISTINCT FROM true
    WHEN m.effect IN ('transferOut','transferIn') AND a.reviewed ? 'custody' THEN
      a.operation_id<>m.operation_id OR a.source_entity_id<>m.source_entity_id OR a.source_record_id<>m.source_record_id
      OR a.source_revision<>m.source_revision OR m.disposition<>'quantityOnly'
      OR north_star_internal.inventory_cost_matches(a,m) IS DISTINCT FROM true
    ELSE legacy.grant_id IS NULL OR legacy.operation_id<>m.operation_id OR
      (m.disposition<>'quantityOnly' AND NOT (enrolled AND m.disposition='complete'
       AND m.effect IN ('receipt','shipment') AND EXISTS (
         SELECT FROM platform.stock_accounting_outcomes o JOIN platform.inventory_cost_components k
           ON (k.tenant_id,k.environment_id,k.company_id,k.movement_id,k.currency)=(t,e,c,m.movement_id,o.currency_code)
         WHERE (o.tenant_id,o.environment_id,o.company_id,o.transaction_id)=(t,e,c,m.transaction_id)
           AND m.movement_id=ANY(o.movement_ids)))) END) THEN NULL ELSE
    coalesce(jsonb_object_agg(m.movement_id,CASE WHEN m.disposition='quantityOnly' THEN 'null'::jsonb ELSE north_star_internal.inventory_frozen_cost(m) END),'{}') END
    INTO answer FROM platform.inventory_movement_facts m LEFT JOIN platform.inventory_document_grants a
    USING (tenant_id,environment_id,company_id,transaction_id) LEFT JOIN platform.inventory_legacy_posts p
    USING (tenant_id,environment_id,company_id,transaction_id) LEFT JOIN platform.inventory_legacy_grants legacy
    ON (legacy.tenant_id,legacy.environment_id,legacy.company_id,legacy.grant_id)=(p.tenant_id,p.environment_id,p.company_id,p.grant_id)
    WHERE (m.tenant_id,m.environment_id,m.company_id)=(t,e,c);
  RETURN CASE WHEN answer IS NOT NULL THEN jsonb_build_object('stockJournal',enrolled,'facts',answer,'minorUnits',
    (SELECT jsonb_object_agg(currency_code,minor_unit) FROM platform.ledger_currencies)) END; END $$;

-- 0225 whole, plus the merge: what it moved may come from any valued action, so its cost is shown
-- only to a person who may read every one of them.
CREATE OR REPLACE FUNCTION north_star_internal.inventory_value_costs(c uuid,r uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  enrolled boolean; every_action boolean; readable text[]; damaged boolean; facts jsonb; withheld jsonb; BEGIN
  SELECT coalesce(array_agg(v->>'operationId'),'{}') INTO readable
    FROM jsonb_array_elements(north_star_internal.inventory_stock_plan(t,e,r)#>'{documentStock,operations}') v
    WHERE north_star_internal.inventory_valued_route(v->>'operationId',c,r) IS NOT NULL;
  -- Nothing readable: say nothing, not even which movements have a cost.
  IF cardinality(readable)=0 THEN RETURN NULL; END IF;
  every_action:=NOT EXISTS (SELECT FROM jsonb_array_elements(north_star_internal.inventory_stock_plan(t,e,r)#>'{documentStock,operations}') v
    WHERE v#>>'{block,costing}'<>'quantityOnly' AND v->>'operationId'<>ALL(readable)
      AND EXISTS (SELECT FROM platform.inventory_movement_facts m WHERE (m.tenant_id,m.environment_id,m.company_id,m.operation_id)=(t,e,c,v->>'operationId')));
  enrolled:=EXISTS (SELECT FROM platform.stock_accounting_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c));
  WITH judged AS (
    SELECT m.movement_id,m.disposition<>'quantityOnly' AS costed,
      CASE WHEN m.effect IN ('mergeOut','mergeIn') THEN every_action
        ELSE m.effect NOT IN ('receive','issue','return') OR m.operation_id=ANY(readable) END AS allowed,
      CASE WHEN m.disposition='quantityOnly' THEN 'null'::jsonb ELSE north_star_internal.inventory_frozen_cost(m) END AS cost,
      CASE WHEN m.effect='receive' THEN
        a.grant_id IS NULL OR a.reviewed->>'effect' IS DISTINCT FROM 'receive' OR a.operation_id<>m.operation_id
        OR a.source_entity_id<>m.source_entity_id OR a.source_record_id<>m.source_record_id
        OR a.source_revision<>m.source_revision OR north_star_internal.inventory_cost_matches(a,m) IS DISTINCT FROM true
      WHEN m.effect IN ('mergeOut','mergeIn') THEN
      a.grant_id IS NULL OR NOT a.reviewed ? 'merge' OR a.operation_id<>m.operation_id OR a.source_entity_id<>m.source_entity_id
      OR a.source_record_id<>m.source_record_id OR a.source_revision<>m.source_revision
      OR north_star_internal.inventory_cost_matches(a,m) IS DISTINCT FROM true
      WHEN m.effect IN ('issue','return') THEN
        a.grant_id IS NULL OR a.operation_id<>m.operation_id OR north_star_internal.inventory_cost_matches(a,m) IS DISTINCT FROM true
      WHEN m.effect IN ('transferOut','transferIn') AND a.reviewed ? 'custody' THEN
        a.operation_id<>m.operation_id OR a.source_entity_id<>m.source_entity_id OR a.source_record_id<>m.source_record_id
        OR a.source_revision<>m.source_revision OR m.disposition<>'quantityOnly'
        OR north_star_internal.inventory_cost_matches(a,m) IS DISTINCT FROM true
      ELSE legacy.grant_id IS NULL OR legacy.operation_id<>m.operation_id OR
        (m.disposition<>'quantityOnly' AND NOT (enrolled AND m.disposition='complete'
         AND m.effect IN ('receipt','shipment') AND EXISTS (
           SELECT FROM platform.stock_accounting_outcomes o JOIN platform.inventory_cost_components k
             ON (k.tenant_id,k.environment_id,k.company_id,k.movement_id,k.currency)=(t,e,c,m.movement_id,o.currency_code)
           WHERE (o.tenant_id,o.environment_id,o.company_id,o.transaction_id)=(t,e,c,m.transaction_id)
             AND m.movement_id=ANY(o.movement_ids)))) END AS broken
    FROM platform.inventory_movement_facts m LEFT JOIN platform.inventory_document_grants a
    USING (tenant_id,environment_id,company_id,transaction_id) LEFT JOIN platform.inventory_legacy_posts p
    USING (tenant_id,environment_id,company_id,transaction_id) LEFT JOIN platform.inventory_legacy_grants legacy
    ON (legacy.tenant_id,legacy.environment_id,legacy.company_id,legacy.grant_id)=(p.tenant_id,p.environment_id,p.company_id,p.grant_id)
    WHERE (m.tenant_id,m.environment_id,m.company_id)=(t,e,c)
  )
  SELECT coalesce(bool_or(j.broken),false),
      coalesce(jsonb_object_agg(j.movement_id,j.cost) FILTER (WHERE j.allowed OR NOT j.costed),'{}'),
      coalesce(jsonb_agg(j.movement_id ORDER BY j.movement_id) FILTER (WHERE j.costed AND NOT j.allowed),'[]')
    INTO damaged,facts,withheld FROM judged j;
  IF damaged THEN RETURN NULL; END IF;
  RETURN jsonb_build_object('facts',facts,'withheld',withheld,'minorUnits',
    (SELECT jsonb_object_agg(currency_code,minor_unit) FROM platform.ledger_currencies)); END $$;

-- 0224 whole, plus the merge: its own reviewed grant with a frozen cost.
CREATE OR REPLACE FUNCTION north_star_internal.stock_check_document(c uuid,g uuid) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id(); BEGIN
  IF EXISTS (SELECT FROM platform.stock_accounting_companies
      WHERE (tenant_id,environment_id,company_id)=(t,e,c)) AND NOT EXISTS (
    SELECT FROM platform.inventory_document_grants a JOIN platform.stock_document_routes r
      USING (tenant_id,environment_id,company_id,release_id,operation_id)
    WHERE (a.tenant_id,a.environment_id,a.company_id,a.grant_id)=(t,e,c,g)
      AND a.principal_id=nullif(current_setting('north_star.principal_id',true),'')::uuid
      AND a.consumed_at IS NULL AND a.reviewed @> '{"stockJournal":true}'
      AND a.reviewed ? 'costDigest'
      AND north_star_internal.inventory_valued_route(a.operation_id,c,a.release_id) IS NOT NULL)
    AND NOT EXISTS (SELECT FROM platform.inventory_document_grants a
      CROSS JOIN LATERAL jsonb_array_elements(north_star_internal.inventory_stock_plan(t,e,a.release_id)#>'{documentStock,operations}') v
      WHERE (a.tenant_id,a.environment_id,a.company_id,a.grant_id)=(t,e,c,g)
        AND a.principal_id=nullif(current_setting('north_star.principal_id',true),'')::uuid
        AND a.consumed_at IS NULL AND a.reviewed ? 'custody' AND NOT a.reviewed ? 'stockJournal'
        AND v->>'operationId'=a.operation_id AND v#>>'{block,effect}'='transfer')
    AND NOT EXISTS (SELECT FROM platform.inventory_document_grants a
      WHERE (a.tenant_id,a.environment_id,a.company_id,a.grant_id)=(t,e,c,g)
        AND a.principal_id=nullif(current_setting('north_star.principal_id',true),'')::uuid
        AND a.consumed_at IS NULL AND a.reviewed ? 'merge' AND a.reviewed ? 'costDigest' AND a.reviewed @> '{"stockJournal":true}')
    THEN RAISE EXCEPTION 'stockAccounting.valuedRefused'; END IF; END $$;

-- 0231 whole, under the name 0250 gave it, plus the merge: one decision of zero value and no journal, because both items
-- are in the company's one inventory account.
CREATE OR REPLACE FUNCTION north_star_internal.stock_book_document_v7(a platform.inventory_document_grants) RETURNS void
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=a.tenant_id; e uuid:=a.environment_id; c uuid:=a.company_id; tx uuid:=a.transaction_id;
  instant timestamptz:=(a.reviewed->>'effectiveAt')::timestamptz; revision bigint:=a.source_revision+1;
  b platform.stock_accounting_companies; books platform.ledger_companies; cur text; total bigint;
  original uuid; source platform.stock_accounting_outcomes; held text; entry uuid; ids uuid[];
  asset_account uuid; counter_account uuid; part boolean:=a.reviewed ? 'partReturn'; incoming boolean:=coalesce(a.reviewed->>'effect'='receive',false); BEGIN
  SELECT * INTO b FROM platform.stock_accounting_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c);
  IF NOT FOUND THEN
    IF a.reviewed ? 'stockJournal' THEN RAISE EXCEPTION 'stockAccounting.unavailable'; END IF;
    RETURN; END IF;
  -- A unit's transfer moves no value: one neutral decision and no journal. Its pair
  -- was compared with the review and the stored rows by inventory_reviewed_movements.
  IF a.reviewed ? 'custody' THEN
    IF a.book_plan IS NOT NULL OR a.reviewed ? 'stockJournal'
      OR (SELECT count(*)=2 AND count(DISTINCT m.effect)=2 AND count(DISTINCT m.item_id)=1 AND sum(m.quantity_delta)=0
          AND bool_and(m.effect IN ('transferIn','transferOut') AND m.disposition='quantityOnly' AND m.basis_digest IS NULL
            AND m.operation_id=a.operation_id AND m.source_record_id=a.source_record_id)
        FROM platform.inventory_movement_facts m WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx)) IS NOT TRUE
      OR EXISTS (SELECT FROM platform.inventory_movement_facts m JOIN platform.inventory_cost_components k
        USING(tenant_id,environment_id,company_id,movement_id)
        WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx))
      THEN RAISE EXCEPTION 'stockAccounting.costHoldRefused'; END IF;
    -- As a legacy location transfer (0164): not before the company's books start.
    IF (SELECT bool_and(north_star_internal.ledger_business_day(c,m.effective_at)>=l.books_start)
        FROM platform.inventory_movement_facts m JOIN platform.ledger_companies l USING(tenant_id,environment_id,company_id)
        WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx)) IS NOT TRUE
      THEN RAISE EXCEPTION 'stockAccounting.beforeBooks'; END IF;
    INSERT INTO platform.stock_accounting_obligations(tenant_id,environment_id,company_id,transaction_id,document_grant,document_xact)
      VALUES(t,e,c,tx,a.grant_id,pg_current_xact_id());
    INSERT INTO platform.stock_accounting_outcomes(tenant_id,environment_id,company_id,transaction_id,disposition)
      VALUES(t,e,c,tx,'neutralTransfer');
    RETURN; END IF;
  IF a.reviewed ? 'merge' THEN
    PERFORM north_star_internal.stock_book_merge(a);
    RETURN; END IF;
  IF a.book_plan IS NULL OR NOT a.reviewed @> '{"stockJournal":true}'
      OR north_star_internal.inventory_valued_route(a.operation_id,c,a.release_id) IS NULL
      OR NOT EXISTS (SELECT FROM platform.stock_document_routes WHERE
        (tenant_id,environment_id,company_id,release_id,operation_id)=(t,e,c,a.release_id,a.operation_id))
    THEN RAISE EXCEPTION 'stockAccounting.valuedRefused'; END IF;
  IF incoming THEN
    counter_account:=b.clearing_account;
  ELSE
    SELECT cost_account INTO STRICT counter_account FROM platform.stock_cost_of_sales_accounts
      WHERE (tenant_id,environment_id,company_id)=(t,e,c); END IF;
  IF EXISTS (SELECT FROM platform.inventory_movement_facts m
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx)
        AND (m.disposition<>'complete' OR m.operation_id<>a.operation_id OR m.source_record_id<>a.source_record_id
          OR m.effect<>CASE WHEN incoming THEN 'receive' WHEN a.reviewed ? 'originalTransaction' THEN 'return' ELSE 'issue' END
          OR north_star_internal.inventory_cost_matches(a,m) IS NOT TRUE
          OR (SELECT count(*) FROM platform.inventory_cost_components k
            WHERE (k.tenant_id,k.environment_id,k.company_id,k.movement_id)=(t,e,c,m.movement_id))<>1))
    THEN RAISE EXCEPTION 'stockAccounting.costHoldRefused'; END IF;
  IF a.reviewed ? 'originalTransaction' THEN
    SELECT * INTO source FROM platform.stock_accounting_outcomes WHERE
      (tenant_id,environment_id,company_id,transaction_id)=(t,e,c,(a.reviewed->>'originalTransaction')::uuid);
    IF NOT FOUND OR source.disposition='neutralTransfer' THEN RAISE EXCEPTION 'stockAccounting.partialReversal'; END IF;
    cur:=source.currency_code;
    original:=coalesce(source.entry_id,(SELECT r.entry_id FROM platform.stock_accounting_releases r
      WHERE (r.tenant_id,r.environment_id,r.company_id,r.transaction_id)=(t,e,c,source.transaction_id)));
    IF source.disposition='held' AND original IS NULL THEN RAISE EXCEPTION 'stockAccounting.heldReversal'; END IF;
    IF part THEN
      -- Chosen lines at the cost they went out at: each part's exact share, and
      -- its cents by the one formula, were compared with the original by
      -- inventory_reviewed_movements. Here: one posted issue, in one currency.
      IF source.mirror_of IS NOT NULL OR source.returns_of IS NOT NULL OR EXISTS (SELECT FROM platform.inventory_movement_facts m
          JOIN platform.inventory_cost_components k USING(tenant_id,environment_id,company_id,movement_id)
          WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx)
            AND NOT EXISTS (SELECT FROM platform.inventory_movement_facts issued
              WHERE (issued.tenant_id,issued.environment_id,issued.company_id,issued.movement_id)=(t,e,c,m.reversal_of_movement_id)
                AND issued.transaction_id=source.transaction_id AND issued.effect='issue' AND k.currency=cur
                AND k.covered_quantity_delta=north_star_internal.stock_rational_of(m.quantity_delta)))
        THEN RAISE EXCEPTION 'stockAccounting.partialReversal'; END IF; END IF;
    -- The full movement bijection, original issue and opposite quantities
    -- were checked by inventory_reviewed_movements. Mirror each frozen cent.
    IF NOT part AND EXISTS (SELECT FROM platform.inventory_movement_facts m
        JOIN platform.inventory_cost_components k USING(tenant_id,environment_id,company_id,movement_id)
        WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx)
          AND NOT EXISTS (SELECT FROM platform.inventory_cost_components v JOIN platform.inventory_movement_facts issued
              USING(tenant_id,environment_id,company_id,movement_id)
            WHERE (v.tenant_id,v.environment_id,v.company_id,v.movement_id,v.currency)=(t,e,c,m.reversal_of_movement_id,cur)
              AND issued.transaction_id=source.transaction_id AND issued.effect='issue'
              AND k.currency=v.currency AND k.minor_scale=v.minor_scale AND k.minor_delta=-v.minor_delta
              AND k.unit_cost=v.unit_cost AND k.covered_quantity_delta=north_star_internal.stock_rational_of(m.quantity_delta)
              AND k.value_delta=jsonb_build_object('n',(-(v.value_delta->>'n')::numeric)::text,'d',v.value_delta->>'d')))
      THEN RAISE EXCEPTION 'stockAccounting.partialReversal'; END IF;
  ELSIF incoming THEN
    -- inventory_actual_receipt_matches has already reconciled the grant to
    -- the posted fields. Require the stored components in that one currency.
    cur:=a.reviewed#>>'{lines,0,currency}';
    IF cur IS NULL OR EXISTS (
      SELECT FROM platform.inventory_movement_facts m
        JOIN platform.inventory_cost_components k USING(tenant_id,environment_id,company_id,movement_id)
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx)
        AND (k.currency<>cur OR k.minor_delta<0 OR m.quantity_delta<=0))
      THEN RAISE EXCEPTION 'stockAccounting.costHoldRefused'; END IF;
  ELSE
    cur:=north_star_internal.stock_ship_relief(t,e,c,tx); END IF;
  -- Check after all reads which can accept a hold release. At READ COMMITTED
  -- a release can become visible during relief; once read, it is immutable.
  -- Validate its day before any decision, including a zero-value decision.
  PERFORM north_star_internal.stock_require_append(t,e,c,tx);
  SELECT coalesce(sum(k.minor_delta),0),array_agg(m.movement_id ORDER BY m.source_line_id) INTO total,ids
    FROM platform.inventory_movement_facts m LEFT JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
    WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx);
  INSERT INTO platform.stock_accounting_obligations(tenant_id,environment_id,company_id,transaction_id,document_grant,document_xact)
    VALUES(t,e,c,tx,a.grant_id,pg_current_xact_id());
  IF total=0 THEN
    INSERT INTO platform.stock_accounting_outcomes(tenant_id,environment_id,company_id,transaction_id,disposition,currency_code,known_minor,mirror_of,returns_of,movement_ids)
      VALUES(t,e,c,tx,'zeroValue',cur,0,CASE WHEN NOT part THEN source.transaction_id END,CASE WHEN part THEN source.transaction_id END,ids);
    RETURN; END IF;
  -- A part goes back to the accounts its issue used, not to today's settings.
  asset_account:=b.asset_account;
  IF part THEN
    SELECT min(l.account_id::text) FILTER (WHERE l.role_id='northstar.ledger:role.inventory_asset')::uuid,
        min(l.account_id::text) FILTER (WHERE l.role_id='northstar.ledger:role.cost_of_sales')::uuid INTO asset_account,counter_account
      FROM platform.ledger_lines l WHERE (l.tenant_id,l.environment_id,l.company_id,l.entry_id,l.currency_code)=(t,e,c,original,cur);
    IF asset_account IS NULL OR counter_account IS NULL THEN RAISE EXCEPTION 'stockAccounting.partialReversal'; END IF; END IF;
  -- The writer's closed-through row, FOR SHARE, decides open or held under the lock the writer itself takes.
  SELECT * INTO STRICT books FROM platform.ledger_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c) FOR SHARE;
  -- A mirror can legally use a retired account in the general writer.
  -- Freeze both mappings in writer order before deciding whether to hold.
  PERFORM FROM platform.ledger_accounts WHERE (tenant_id,environment_id,company_id)=(t,e,c)
    AND account_id IN (asset_account,counter_account) ORDER BY account_id FOR SHARE;
  IF books.closed_through IS NOT NULL AND north_star_internal.ledger_business_day(c,instant)<=books.closed_through THEN held:='ledgerClosed';
  ELSIF (SELECT count(*) FROM platform.ledger_accounts WHERE (tenant_id,environment_id,company_id)=(t,e,c) AND active
      AND account_id IN (asset_account,counter_account))<>2 THEN held:='missingMap'; END IF;
  IF held IS NULL AND part THEN
    entry:=north_star_internal.stock_books_return_part(a.release_id,c,tx,cur,instant,original,'stock.shipmentPartReturn',revision);
  ELSIF held IS NULL THEN
    entry:=north_star_internal.stock_books_write(a.release_id,c,tx,cur,instant,original,
      CASE WHEN incoming THEN 'stock.receipt' WHEN original IS NULL THEN 'stock.shipment' ELSE 'stock.shipmentMirror' END,revision); END IF;
  INSERT INTO platform.stock_accounting_outcomes(tenant_id,environment_id,company_id,transaction_id,disposition,currency_code,
      known_minor,entry_id,hold_reason,mirror_of,returns_of,movement_ids)
    VALUES(t,e,c,tx,CASE WHEN held IS NULL THEN 'posted' ELSE 'held' END,cur,total,entry,held,
      CASE WHEN NOT part THEN source.transaction_id END,CASE WHEN part THEN source.transaction_id END,ids); END $$;

-- 0242 whole, with its check of booked stock, plus the merge of a document grant in this transaction.
CREATE OR REPLACE FUNCTION north_star_internal.stock_movement_complete() RETURNS trigger
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=NEW.tenant_id; e uuid:=NEW.environment_id; c uuid:=NEW.legal_entity_id; BEGIN
  PERFORM FROM platform.ledger_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c) FOR SHARE;
  IF NOT FOUND THEN PERFORM north_star_internal.ledger_require_writer(); END IF;
  PERFORM pg_advisory_xact_lock_shared(north_star_internal.stock_cutover_key(t,e,c));
  IF EXISTS (SELECT FROM platform.stock_accounting_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c))
    AND NOT EXISTS (SELECT FROM platform.inventory_movement_facts m
      JOIN platform.stock_accounting_obligations b USING (tenant_id,environment_id,company_id,transaction_id)
      JOIN platform.stock_accounting_outcomes o USING (tenant_id,environment_id,company_id,transaction_id)
      JOIN platform.inventory_legacy_posts p USING (tenant_id,environment_id,company_id,transaction_id)
      JOIN platform.inventory_legacy_grants a USING (tenant_id,environment_id,company_id,grant_id)
      CROSS JOIN LATERAL jsonb_array_elements(north_star_internal.ledger_release_projection(a.release_id,
        'northstar.compiler:projection-family.storage-target')->'entities') ent
      WHERE ent->>'physicalTableName'=p.movement_table AND ent ? 'factStorage'
        AND (m.quantity_delta,m.item_id,m.base_unit_id,m.location_id)=(
          (to_jsonb(NEW)->>(ent#>>'{factStorage,fieldColumns,quantityDelta}'))::numeric,
          (to_jsonb(NEW)->>(ent#>>'{factStorage,fieldColumns,itemId}'))::uuid,
          to_jsonb(NEW)->>(ent#>>'{factStorage,fieldColumns,unitId}'),
          (to_jsonb(NEW)->>(ent#>>'{factStorage,fieldColumns,locationId}'))::uuid)
        AND (m.tenant_id,m.environment_id,m.company_id,m.movement_id,m.business_day)=(t,e,c,NEW.record_id,NEW.business_period)
        AND to_regclass(format('north_star_module.%I',p.movement_table))=coalesce(pg_partition_root(TG_RELID),TG_RELID)
        AND p.written_xact=pg_current_xact_id()
        AND ((m.effect IN ('transferIn','transferOut') AND m.disposition='quantityOnly' AND o.disposition='neutralTransfer')
          OR (m.effect IN ('receipt','shipment') AND m.disposition='complete' AND o.disposition IN ('posted','held','zeroValue')
            AND m.movement_id=ANY(o.movement_ids)
            AND (SELECT count(*) FROM platform.inventory_cost_components k WHERE
              (k.tenant_id,k.environment_id,k.company_id,k.movement_id,k.currency)=(t,e,c,m.movement_id,o.currency_code))=1)))
    AND NOT EXISTS (
      SELECT FROM platform.inventory_movement_facts m
      JOIN platform.stock_accounting_obligations b USING(tenant_id,environment_id,company_id,transaction_id)
      JOIN platform.stock_accounting_outcomes o USING(tenant_id,environment_id,company_id,transaction_id)
      JOIN platform.inventory_document_grants a USING(tenant_id,environment_id,company_id,transaction_id)
      CROSS JOIN LATERAL jsonb_array_elements(north_star_internal.ledger_release_projection(a.release_id,
        'northstar.compiler:projection-family.storage-target')->'entities') ent
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.movement_id,m.business_day)=(t,e,c,NEW.record_id,NEW.business_period)
        AND b.document_grant=a.grant_id AND b.document_xact=pg_current_xact_id()
        AND a.consumed_at IS NOT NULL AND a.operation_id=m.operation_id
        AND ent ? 'factStorage' AND to_regclass(format('north_star_module.%I',ent->>'physicalTableName'))=
          coalesce(pg_partition_root(TG_RELID),TG_RELID)
        AND (m.quantity_delta,m.item_id,m.base_unit_id,m.location_id) = (
          (to_jsonb(NEW)->>(ent#>>'{factStorage,fieldColumns,quantityDelta}'))::numeric,
          (to_jsonb(NEW)->>(ent#>>'{factStorage,fieldColumns,itemId}'))::uuid,
          to_jsonb(NEW)->>(ent#>>'{factStorage,fieldColumns,unitId}'),
          (to_jsonb(NEW)->>(ent#>>'{factStorage,fieldColumns,locationId}'))::uuid)
        AND north_star_internal.inventory_cost_matches(a,m)
        AND ((m.effect IN ('mergeOut','mergeIn') AND a.reviewed ? 'merge' AND m.disposition='complete'
            AND o.disposition='zeroValue' AND m.movement_id=ANY(o.movement_ids)
            AND (SELECT count(*) FROM platform.inventory_cost_components k WHERE
              (k.tenant_id,k.environment_id,k.company_id,k.movement_id,k.currency)=(t,e,c,m.movement_id,o.currency_code))=1)
          OR (m.effect IN ('issue','return','receive') AND m.disposition='complete'
            AND o.disposition IN ('posted','held','zeroValue') AND m.movement_id=ANY(o.movement_ids)
            AND (SELECT count(*) FROM platform.inventory_cost_components k WHERE
              (k.tenant_id,k.environment_id,k.company_id,k.movement_id,k.currency)=(t,e,c,m.movement_id,o.currency_code))=1)
          OR (m.effect IN ('transferIn','transferOut') AND m.disposition='quantityOnly' AND a.reviewed ? 'custody'
            AND o.disposition='neutralTransfer')))
    THEN RAISE EXCEPTION 'stockAccounting.incomplete'; END IF;
  PERFORM north_star_internal.booking_stock_keep(to_jsonb(NEW),coalesce(pg_partition_root(TG_RELID),TG_RELID));
  RETURN NULL; END $$;

-- 0169 whole: what a merge brought in funds a later relief at exactly the value it carried.
CREATE OR REPLACE FUNCTION north_star_internal.stock_ship_relief(t uuid,e uuid,c uuid,tx uuid) RETURNS text
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE quantum constant numeric:=1000000000000000000; pools jsonb; cur text; minor_digits smallint;
  document boolean; valid boolean; expected bigint; written bigint; denom numeric; shared_d numeric:=1; BEGIN
  IF t IS DISTINCT FROM north_star_internal.trusted_tenant_id() OR e IS DISTINCT FROM north_star_internal.trusted_environment_id()
    THEN RAISE EXCEPTION 'stockAccounting.costHoldRefused'; END IF;

  document:=EXISTS (SELECT FROM platform.inventory_movement_facts
    WHERE (tenant_id,environment_id,company_id,transaction_id,effect)=(t,e,c,tx,'issue'));
  -- Include every affected item's history across locations. A neutral transfer cannot fund
  -- relief. Any missing evidence, unbooked dependency or mixed currency refuses the document.
  WITH demand AS (
    SELECT item_id,min(base_unit_id) AS unit,-sum(quantity_delta) AS needed,count(*) AS lines,
      count(DISTINCT base_unit_id)=1 AND bool_and(effect=CASE WHEN document THEN 'issue' ELSE 'shipment' END AND disposition='complete'
        AND quantity_delta<0 AND reversal_of_movement_id IS NULL) AS fresh
    FROM platform.inventory_movement_facts WHERE (tenant_id,environment_id,company_id,transaction_id)=(t,e,c,tx)
    GROUP BY item_id
  ), history AS (
    SELECT m.item_id,m.movement_id,m.quantity_delta,k.currency,k.minor_scale,k.minor_delta,
      m.effect IN ('transferIn','transferOut') AS transfer,
      m.base_unit_id=d.unit AND CASE WHEN m.effect IN ('transferIn','transferOut')
        THEN m.disposition='quantityOnly' AND o.disposition='neutralTransfer' AND k.movement_id IS NULL
        ELSE m.effect IN ('receipt','shipment','issue','return','receive','mergeOut','mergeIn') AND m.disposition='complete'
          AND k.covered_quantity_delta=north_star_internal.stock_rational_of(m.quantity_delta)
          AND k.minor_delta*m.quantity_delta>=0 AND k.currency=o.currency_code AND k.minor_scale=lc.minor_unit
          AND m.movement_id=ANY(o.movement_ids)
          AND (o.disposition='posted' OR (o.disposition='zeroValue' AND (k.minor_delta=0 OR m.effect IN ('mergeOut','mergeIn')))
            OR (o.disposition='held' AND r.entry_id IS NOT NULL AND r.currency_code=k.currency)) END AS funded,
      sum(m.quantity_delta) FILTER (WHERE m.disposition<>'quantityOnly') OVER book_order AS running_q,
      sum(k.minor_delta) OVER book_order AS running_minor
    FROM platform.inventory_movement_facts m JOIN demand d ON d.item_id=m.item_id
    LEFT JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
    LEFT JOIN platform.stock_accounting_outcomes o USING (tenant_id,environment_id,company_id,transaction_id)
    LEFT JOIN platform.stock_accounting_releases r USING (tenant_id,environment_id,company_id,transaction_id)
    LEFT JOIN platform.ledger_currencies lc ON lc.currency_code=k.currency
    WHERE (m.tenant_id,m.environment_id,m.company_id)=(t,e,c) AND m.transaction_id<>tx
    WINDOW book_order AS (PARTITION BY m.item_id ORDER BY m.effective_at,m.recorded_at,
          (CASE WHEN m.effect='receipt' THEN 'goodsReceipt' WHEN m.effect IN ('issue','return','receive','mergeOut','mergeIn') THEN 'documentStock' ELSE m.effect END) COLLATE "C",
          (CASE WHEN m.effect IN ('issue','return','receive','mergeOut','mergeIn') THEN m.transaction_id ELSE m.source_record_id END),m.source_line_id,m.effect COLLATE "C",m.movement_id)
  ), balances AS (
    SELECT item_id,min(currency) AS currency,min(minor_scale) AS digits,
      sum(quantity_delta) AS available,sum(minor_delta) AS capacity,
      count(*)=count(DISTINCT movement_id) AND count(DISTINCT currency)=1
        AND coalesce(sum(quantity_delta) FILTER (WHERE transfer),0)=0
        AND bool_and(funded IS TRUE AND (transfer OR (running_q>=0 AND running_minor>=0
          AND (running_q<>0 OR running_minor=0))) IS TRUE) AS complete
    FROM history GROUP BY item_id
  )
  SELECT jsonb_agg(jsonb_build_object('item',d.item_id,'qty',trunc(b.available*quantum),
      'capacity',b.capacity,'exhausted',d.needed=b.available)),min(b.currency),min(b.digits),sum(d.lines),
    count(DISTINCT b.currency)=1 AND bool_and((d.fresh AND b.complete AND b.capacity>=0 AND d.needed<=b.available) IS TRUE)
    INTO pools,cur,minor_digits,expected,valid
    FROM demand d LEFT JOIN balances b USING(item_id);
  IF valid IS NOT TRUE OR cur IS NULL OR minor_digits IS NULL THEN RAISE EXCEPTION 'stockAccounting.costHoldRefused'; END IF;

  -- The common denominator makes both the half-up target and every remainder
  -- comparison exact. Bound its size before products approach numeric's limit.
  FOR denom IN SELECT DISTINCT p.qty FROM jsonb_to_recordset(pools) p(qty numeric,exhausted boolean)
      WHERE NOT p.exhausted LOOP
    shared_d:=lcm(shared_d,denom);
    IF length(shared_d::text)>32768 THEN RAISE EXCEPTION 'stockAccounting.costHoldRefused'; END IF; END LOOP;

  -- As in allocateRelief, exhausted items each return exactly their remaining cents.
  -- The open items share one round. Skip a row when its item's capacity is spent.
  WITH exact AS (
    SELECT m.movement_id,m.source_line_id,m.quantity_delta,p.item,p.capacity,
      CASE WHEN p.exhausted THEN p.item END AS bucket,
      CASE WHEN p.exhausted THEN p.qty ELSE shared_d END AS divisor,
      p.capacity*quantum AS unit_n,p.qty*('1'||repeat('0',minor_digits))::numeric AS value_d,
      trunc(m.quantity_delta*quantum)*p.capacity AS value_n,p.qty
    FROM platform.inventory_movement_facts m
    JOIN jsonb_to_recordset(pools) p(item uuid,qty numeric,capacity numeric,exhausted boolean) ON p.item=m.item_id
    WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx)
  ), shares AS (
    SELECT *,div(-value_n,qty) AS base_minor,mod(-value_n,qty)*div(divisor,qty) AS remainder_n,
      gcd(unit_n,value_d) AS unit_g,gcd(value_n,value_d) AS value_g
    FROM exact
  ), candidates AS (
    SELECT *,remainder_n>0 AND row_number() OVER (PARTITION BY item ORDER BY remainder_n DESC,source_line_id)
      <=capacity-sum(base_minor) OVER (PARTITION BY item) AS eligible,
      div(2*sum(remainder_n) OVER (PARTITION BY bucket)+divisor,2*divisor) AS residual
    FROM shares
  ), ranked AS (
    SELECT *,row_number() OVER (PARTITION BY bucket ORDER BY eligible DESC,remainder_n DESC,source_line_id) AS rank
    FROM candidates
  ), calculated(movement_id,minor_delta,covered_quantity_delta,unit_cost,value_delta) AS (
    SELECT movement_id,-base_minor-CASE WHEN rank<=residual THEN 1 ELSE 0 END,
      north_star_internal.stock_rational_of(quantity_delta),
      jsonb_build_object('n',div(unit_n,unit_g)::text,'d',div(value_d,unit_g)::text),
      jsonb_build_object('n',div(value_n,value_g)::text,'d',div(value_d,value_g)::text)
    FROM ranked WHERE eligible OR rank>residual
  ), inserted AS (
    INSERT INTO platform.inventory_cost_components(tenant_id,environment_id,company_id,movement_id,currency,minor_scale,
      minor_delta,covered_quantity_delta,unit_cost,value_delta)
    SELECT t,e,c,movement_id,cur,minor_digits,minor_delta,covered_quantity_delta,unit_cost,value_delta
      FROM calculated WHERE NOT document RETURNING movement_id
  )
  -- Documents already froze the reviewed components. Compare every line to
  -- the same funded allocation used by shipments, without overwriting it.
  SELECT CASE WHEN document THEN (SELECT count(*) FROM calculated v JOIN platform.inventory_cost_components k
      ON (k.tenant_id,k.environment_id,k.company_id,k.movement_id,k.currency)=(t,e,c,v.movement_id,cur)
      AND (k.minor_scale,k.minor_delta,k.covered_quantity_delta,k.unit_cost,k.value_delta)=
          (minor_digits,v.minor_delta,v.covered_quantity_delta,v.unit_cost,v.value_delta))
    ELSE (SELECT count(*) FROM inserted) END INTO written;
  IF written<>expected THEN RAISE EXCEPTION 'stockAccounting.costHoldRefused'; END IF;
  RETURN cur; END $$;

-- 0169 whole, plus the merge in the frozen movement order.
CREATE OR REPLACE FUNCTION north_star_internal.stock_require_append(t uuid,e uuid,c uuid,tx uuid) RETURNS void
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  -- Valued facts append in the frozen seven-key order (X9 rule, INVENTORY_DOCUMENT_COST_ORDER).
  IF EXISTS (SELECT FROM platform.inventory_movement_facts x JOIN platform.inventory_movement_facts m
      ON (m.tenant_id,m.environment_id,m.company_id,m.item_id)=(x.tenant_id,x.environment_id,x.company_id,x.item_id)
      AND m.basis_digest IS NOT NULL AND m.transaction_id<>tx
    WHERE (x.tenant_id,x.environment_id,x.company_id,x.transaction_id)=(t,e,c,tx)
      AND (m.effective_at,m.recorded_at,
          (CASE WHEN m.effect='receipt' THEN 'goodsReceipt' WHEN m.effect IN ('issue','return','receive','mergeOut','mergeIn') THEN 'documentStock' ELSE m.effect END) COLLATE "C",
          (CASE WHEN m.effect IN ('issue','return','receive','mergeOut','mergeIn') THEN m.transaction_id ELSE m.source_record_id END),m.source_line_id,m.effect COLLATE "C",m.movement_id)>
        (x.effective_at,x.recorded_at,
          (CASE WHEN x.effect='receipt' THEN 'goodsReceipt' WHEN x.effect IN ('issue','return','receive','mergeOut','mergeIn') THEN 'documentStock' ELSE x.effect END) COLLATE "C",
          (CASE WHEN x.effect IN ('issue','return','receive','mergeOut','mergeIn') THEN x.transaction_id ELSE x.source_record_id END),x.source_line_id,x.effect COLLATE "C",x.movement_id))
    THEN RAISE EXCEPTION 'stockAccounting.costOrder'; END IF;
  -- A held inflow or reversal may have acquired a journal on a later
  -- business day. Neither relief nor a mirror can book ahead of that entry.
  IF EXISTS (
    SELECT FROM platform.inventory_movement_facts x JOIN platform.inventory_movement_facts prior
      USING(tenant_id,environment_id,company_id,item_id)
    JOIN platform.stock_accounting_releases rel
      ON (rel.tenant_id,rel.environment_id,rel.company_id,rel.transaction_id)=(t,e,c,prior.transaction_id)
    WHERE (x.tenant_id,x.environment_id,x.company_id,x.transaction_id)=(t,e,c,tx)
      AND (x.effect IN ('shipment','issue','mergeOut') OR x.reversal_of_movement_id IS NOT NULL)
      AND north_star_internal.ledger_business_day(c,rel.accounting_instant)>north_star_internal.ledger_business_day(c,x.effective_at))
    THEN RAISE EXCEPTION 'stockAccounting.beforeFunding'; END IF; END $$;

-- 0231 (part returns) whole, plus the merge: a receipt whose units were merged away is in use.
CREATE OR REPLACE FUNCTION north_star_internal.stock_require_receipt_returnable(t uuid,e uuid,c uuid,src uuid) RETURNS void
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  IF EXISTS (
    SELECT FROM platform.inventory_movement_facts x
    JOIN platform.inventory_cost_components k USING(tenant_id,environment_id,company_id,movement_id)
    JOIN platform.inventory_movement_facts m USING(tenant_id,environment_id,company_id,item_id)
    JOIN platform.inventory_cost_components v
      ON (v.tenant_id,v.environment_id,v.company_id,v.movement_id,v.currency)=(t,e,c,m.movement_id,k.currency)
    JOIN platform.stock_accounting_outcomes o
      ON (o.tenant_id,o.environment_id,o.company_id,o.transaction_id)=(t,e,c,m.transaction_id)
    WHERE (x.tenant_id,x.environment_id,x.company_id,x.transaction_id)=(t,e,c,src)
      AND ((o.disposition='held' AND NOT EXISTS (SELECT FROM platform.stock_accounting_releases r
             WHERE (r.tenant_id,r.environment_id,r.company_id,r.transaction_id)=(t,e,c,m.transaction_id)))
        OR (m.effect IN ('shipment','issue','mergeOut') AND m.reversal_of_movement_id IS NULL
          AND (m.effective_at,m.recorded_at,
          (CASE WHEN m.effect='receipt' THEN 'goodsReceipt' WHEN m.effect IN ('issue','return','mergeOut','mergeIn') THEN 'documentStock' ELSE m.effect END) COLLATE "C",
          (CASE WHEN m.effect IN ('issue','return','mergeOut','mergeIn') THEN m.transaction_id ELSE m.source_record_id END),m.source_line_id,m.effect COLLATE "C",m.movement_id)>
          (x.effective_at,x.recorded_at,
          (CASE WHEN x.effect='receipt' THEN 'goodsReceipt' WHEN x.effect IN ('issue','return','mergeOut','mergeIn') THEN 'documentStock' ELSE x.effect END) COLLATE "C",
          (CASE WHEN x.effect IN ('issue','return','mergeOut','mergeIn') THEN x.transaction_id ELSE x.source_record_id END),x.source_line_id,x.effect COLLATE "C",x.movement_id)
          -- RETURN-PART-1: still out until everything taken is back.
          AND coalesce((SELECT sum(back.quantity_delta) FROM platform.inventory_movement_facts back
            WHERE (back.tenant_id,back.environment_id,back.company_id,back.reversal_of_movement_id)=(t,e,c,m.movement_id)),0)<-m.quantity_delta)))
    THEN RAISE EXCEPTION 'stockAccounting.receiptInUse'; END IF; END $$;

-- 0248 whole: a merge's stored components must still sum to its decision, which is zero.
CREATE OR REPLACE FUNCTION north_star_internal.stock_books_reconcile(c uuid) RETURNS TABLE(currency_code text,fact_minor bigint,
  asset_minor bigint,held_minor bigint,entitlement_minor bigint,clearing_minor bigint,first_movement uuid,difference bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id(); BEGIN
  RETURN QUERY WITH
  facts AS (SELECT coalesce(k.currency,o.currency_code) AS code,o.known_minor,cardinality(o.movement_ids) AS expected_count,o.returns_of,m.movement_id,
      m.effect='receive' AND m.reversal_of_movement_id IS NULL AS actual_receipt,m.quantity_delta,m.item_id,m.base_unit_id,m.source_record_id,m.source_entity_id,
      CASE WHEN m.effect='receive' AND m.reversal_of_movement_id IS NULL THEN
        o.mirror_of IS NOT NULL OR m.movement_id<>ALL(o.movement_ids) OR k.currency IS DISTINCT FROM o.currency_code OR NOT EXISTS (
          SELECT FROM platform.inventory_document_grants a
          WHERE (a.tenant_id,a.environment_id,a.company_id,a.transaction_id)=(t,e,c,m.transaction_id)
            AND north_star_internal.stock_receipt_line_matches(a,m)
            AND north_star_internal.inventory_cost_matches(a,m))
        ELSE false END AS changed_cost,
      CASE WHEN m.effect IN ('issue','return') THEN 'shipment' WHEN m.effect='receive' THEN 'receipt' ELSE m.effect END AS effect,m.transaction_id,m.source_line_id,m.reversal_of_movement_id AS reverses,m.effective_at,m.recorded_at,
      k.minor_delta::bigint AS minor,coalesce(o.entry_id,x.entry_id) AS entry,(o.disposition='held' AND x.entry_id IS NULL) AS unbooked
    FROM platform.inventory_movement_facts m LEFT JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
    JOIN (SELECT y.* FROM platform.stock_accounting_outcomes y WHERE y.currency_code IS NOT NULL) o USING (tenant_id,environment_id,company_id,transaction_id)
    LEFT JOIN platform.stock_accounting_releases x USING (tenant_id,environment_id,company_id,transaction_id)
    WHERE (m.tenant_id,m.environment_id,m.company_id)=(t,e,c)),
  -- Mirrors copy the original ledger ordering, even when their own line
  -- identifiers sort differently. Zero-value lines never have journal pairs.
  issued AS (SELECT f.movement_id,f.entry,f.minor,
      2*row_number() OVER (PARTITION BY f.transaction_id ORDER BY f.source_line_id) AS asset_line
    FROM facts f WHERE f.effect='shipment' AND f.reverses IS NULL AND f.minor<>0),
  -- RETURN-PART-1: a part return has its own lines, in its own order.
  parts AS (SELECT f.movement_id,2*row_number() OVER (PARTITION BY f.transaction_id ORDER BY f.source_line_id) AS asset_line
    FROM facts f WHERE f.returns_of IS NOT NULL AND f.minor<>0),
  -- What came back of one issued movement is worth its share of the issue's cents.
  unshared AS (SELECT i.movement_id FROM facts i JOIN facts back ON back.reverses=i.movement_id AND back.code=i.code
    WHERE i.effect='shipment' AND i.reverses IS NULL GROUP BY i.movement_id,i.minor,i.quantity_delta
    HAVING bool_or(back.returns_of IS NOT NULL) AND sum(back.minor) IS DISTINCT FROM
      north_star_internal.stock_part_minor(-i.minor,-i.quantity_delta,0,sum(back.quantity_delta))),
  -- Also compare the reverse direction. A component that shrinks to
  -- zero (or disappears) must not make its journal disappear from the check.
  -- Matched nonzero pairs below plus the exact line count exclude extra legs.
  -- A held component contributes to both the fact and the held amount.
  -- Compare against the independent decision even before a journal exists.
  document_totals AS (
    SELECT f.transaction_id,f.entry,f.code,
      count(*) FILTER (WHERE f.minor<>0) AS pairs,
      count(f.minor)<>max(f.expected_count) OR sum(f.minor) IS DISTINCT FROM max(f.known_minor) AS damaged
    FROM facts f WHERE f.effect IN ('shipment','mergeOut','mergeIn') OR EXISTS (SELECT FROM north_star_internal.stock_sent_back(c) s WHERE s.movement_id=f.movement_id)
      OR f.actual_receipt GROUP BY f.transaction_id,f.entry,f.code),
  books AS (SELECT l.currency_code AS code,
      sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END) FILTER (WHERE a.kind_role_id='northstar.ledger:role.inventory_asset') AS asset,
      sum(CASE l.side WHEN 'C' THEN l.amount ELSE -l.amount END) FILTER (WHERE a.account_id IN
        (SELECT b.clearing_account FROM platform.stock_accounting_companies b WHERE (b.tenant_id,b.environment_id,b.company_id)=(t,e,c)
         UNION SELECT r.clearing_account_id FROM platform.stock_clearing_entitlements r WHERE (r.tenant_id,r.environment_id,r.company_id)=(t,e,c))) AS clearing
    FROM platform.ledger_lines l JOIN platform.ledger_accounts a USING (tenant_id,environment_id,company_id,account_id)
    WHERE (l.tenant_id,l.environment_id,l.company_id)=(t,e,c) GROUP BY l.currency_code),
  -- Live entitlements: every entitlement less those a mirror has retired (a held mirror retires at once).
  rights AS (SELECT r.currency_code AS code,sum(r.amount_minor) FILTER (WHERE x.movement_id IS NULL) AS minor
    FROM platform.stock_clearing_entitlements r LEFT JOIN platform.stock_clearing_retirements x USING (tenant_id,environment_id,company_id,movement_id)
    WHERE (r.tenant_id,r.environment_id,r.company_id)=(t,e,c) GROUP BY r.currency_code),
  -- SUPPLIER-CREDIT-1: goods sent back out of a receipt have their own journal,
  -- in their own order. Their settlement names them.
  sent AS (SELECT f.movement_id,2*row_number() OVER (PARTITION BY f.transaction_id ORDER BY f.source_line_id) AS clearing_line
    FROM facts f JOIN north_star_internal.stock_sent_back(c) s ON s.movement_id=f.movement_id WHERE f.minor<>0),
  -- What is gone of one receipt line never passes its cents, and is all of them
  -- once every unit is gone.
  unshared_receipts AS (SELECT coalesce(o.reverses,o.movement_id) AS receipt_movement FROM north_star_internal.stock_sent_back(c) s
    JOIN facts f ON f.movement_id=s.movement_id JOIN facts o ON o.movement_id=f.reverses JOIN facts r ON r.movement_id=coalesce(o.reverses,o.movement_id)
    GROUP BY 1,r.minor,r.quantity_delta HAVING -sum(f.minor) NOT BETWEEN 0 AND r.minor OR -sum(f.quantity_delta) NOT BETWEEN 0 AND r.quantity_delta
      OR (sum(f.quantity_delta)=-r.quantity_delta AND sum(f.minor)<>-r.minor)),
  -- A booked movement whose entitlement, asset line or clearing line is not its stored component: the
  -- entitlement amount, the asset line (role, amount, side) and the clearing line (account, amount, side),
  -- in the movement's own entry; a mirror movement also needs the retirement of the entitlement it reverses.
  wrong AS (SELECT f.code,f.movement_id,f.effective_at,f.recorded_at FROM facts f WHERE f.effect='receipt' AND f.minor<>0 AND NOT f.unbooked
    AND NOT EXISTS (SELECT FROM north_star_internal.stock_sent_back(c) s WHERE s.movement_id=f.movement_id)
    AND NOT EXISTS (SELECT FROM platform.stock_clearing_entitlements r JOIN platform.ledger_lines l
      ON (l.tenant_id,l.environment_id,l.company_id,l.entry_id,l.line_number)=(r.tenant_id,r.environment_id,r.company_id,f.entry,r.original_line_number-1)
      JOIN platform.ledger_lines g
      ON (g.tenant_id,g.environment_id,g.company_id,g.entry_id,g.line_number)=(r.tenant_id,r.environment_id,r.company_id,f.entry,r.original_line_number)
      WHERE (r.tenant_id,r.environment_id,r.company_id,r.movement_id)=(t,e,c,coalesce(f.reverses,f.movement_id))
        AND r.amount_minor=abs(f.minor) AND r.currency_code=f.code
        AND (NOT f.actual_receipt OR (r.quantity=f.quantity_delta
          AND (r.transaction_id,r.source_entity_id,r.source_record_id,r.source_line_id,r.item_id,r.base_unit_id)=
            (f.transaction_id,f.source_entity_id,f.source_record_id,f.source_line_id,f.item_id,f.base_unit_id)))
        AND (f.reverses IS NOT NULL OR r.original_entry_id=f.entry)
        AND (f.reverses IS NULL OR EXISTS (SELECT FROM platform.stock_clearing_retirements x
          WHERE (x.tenant_id,x.environment_id,x.company_id,x.movement_id,x.reversal_movement_id)=(t,e,c,r.movement_id,f.movement_id)))
        AND l.role_id='northstar.ledger:role.inventory_asset' AND l.amount=abs(f.minor) AND l.side=CASE WHEN f.minor>0 THEN 'D' ELSE 'C' END
        AND g.account_id=r.clearing_account_id AND g.amount=abs(f.minor) AND g.side=CASE WHEN f.minor>0 THEN 'C' ELSE 'D' END)
    UNION ALL
    SELECT f.code,f.movement_id,f.effective_at,f.recorded_at FROM facts f
    WHERE f.changed_cost OR (f.effect='shipment' AND f.minor IS NULL)
    UNION ALL
    SELECT f.code,f.movement_id,f.effective_at,f.recorded_at FROM facts f
    WHERE f.effect='shipment' AND f.returns_of IS NULL AND f.minor<>0 AND NOT f.unbooked AND NOT EXISTS (
      SELECT FROM issued i CROSS JOIN platform.stock_accounting_companies b
      JOIN platform.stock_cost_of_sales_accounts s USING(tenant_id,environment_id,company_id)
      JOIN platform.stock_books_claims claim USING(tenant_id,environment_id,company_id)
      JOIN platform.ledger_lines a USING(tenant_id,environment_id,company_id)
      JOIN platform.ledger_lines x USING(tenant_id,environment_id,company_id,entry_id,currency_code)
      WHERE (b.tenant_id,b.environment_id,b.company_id,claim.transaction_id)=(t,e,c,f.transaction_id)
        AND i.movement_id=coalesce(f.reverses,f.movement_id)
        AND claim.original_entry_id IS NOT DISTINCT FROM CASE WHEN f.reverses IS NOT NULL THEN i.entry END
        AND i.minor=CASE WHEN f.reverses IS NULL THEN f.minor ELSE -f.minor END
        AND (a.entry_id,a.currency_code,a.line_number,a.account_id,a.amount)=(f.entry,f.code,i.asset_line,b.asset_account,abs(f.minor))
        AND a.role_id='northstar.ledger:role.inventory_asset' AND a.side=CASE WHEN f.minor>0 THEN 'D' ELSE 'C' END
        AND (x.line_number,x.account_id,x.amount)=(i.asset_line-1,s.cost_account,abs(f.minor))
        AND x.role_id='northstar.ledger:role.cost_of_sales' AND x.side=CASE WHEN f.minor>0 THEN 'C' ELSE 'D' END)
    UNION ALL
    -- A booked part: debit stock, credit cost of sales, on the accounts and the
    -- record of the line it puts back, for its own frozen cents.
    SELECT f.code,f.movement_id,f.effective_at,f.recorded_at FROM facts f
    WHERE f.returns_of IS NOT NULL AND f.minor<>0 AND NOT f.unbooked AND NOT EXISTS (
      SELECT FROM parts p JOIN issued i ON i.movement_id=f.reverses
      JOIN platform.stock_books_claims claim ON (claim.tenant_id,claim.environment_id,claim.company_id,claim.transaction_id)=(t,e,c,f.transaction_id)
        AND claim.original_entry_id IS NULL
      JOIN platform.ledger_lines a ON (a.tenant_id,a.environment_id,a.company_id,a.entry_id,a.currency_code,a.line_number)=
        (t,e,c,f.entry,f.code,p.asset_line)
      JOIN platform.ledger_lines x ON (x.tenant_id,x.environment_id,x.company_id,x.entry_id,x.currency_code,x.line_number)=
        (t,e,c,f.entry,f.code,p.asset_line-1)
      JOIN platform.ledger_lines oa ON (oa.tenant_id,oa.environment_id,oa.company_id,oa.entry_id,oa.currency_code,oa.line_number)=
        (t,e,c,i.entry,f.code,i.asset_line)
      JOIN platform.ledger_lines ox ON (ox.tenant_id,ox.environment_id,ox.company_id,ox.entry_id,ox.currency_code,ox.line_number)=
        (t,e,c,i.entry,f.code,i.asset_line-1)
      WHERE p.movement_id=f.movement_id AND (a.side,a.amount,x.side,x.amount)=('D',f.minor,'C',f.minor)
        AND (a.account_id,a.role_id,x.account_id,x.role_id)=(oa.account_id,oa.role_id,ox.account_id,ox.role_id)
        AND x.dimension_set_id IS NOT DISTINCT FROM ox.dimension_set_id)
    UNION ALL
    SELECT f.code,f.movement_id,f.effective_at,f.recorded_at FROM facts f JOIN unshared u ON u.movement_id=f.movement_id
    UNION ALL
    -- Goods sent back, or in again: the stock account against the clearing
    -- account their receipt was booked on, for their own frozen cents.
    SELECT f.code,f.movement_id,f.effective_at,f.recorded_at FROM facts f
    JOIN north_star_internal.stock_sent_back(c) s ON s.movement_id=f.movement_id JOIN facts o ON o.movement_id=f.reverses
    WHERE f.minor IS NOT NULL AND (EXISTS (SELECT FROM unshared_receipts u WHERE u.receipt_movement=coalesce(o.reverses,o.movement_id))
      OR s.clearing_minor IS DISTINCT FROM -f.minor OR s.quantity IS DISTINCT FROM -f.quantity_delta
      OR (f.minor<>0 AND NOT EXISTS (
        SELECT FROM sent p JOIN platform.stock_clearing_entitlements r
          ON (r.tenant_id,r.environment_id,r.company_id,r.movement_id)=(t,e,c,coalesce(o.reverses,o.movement_id))
        JOIN platform.stock_accounting_companies b ON (b.tenant_id,b.environment_id,b.company_id)=(t,e,c)
        JOIN platform.ledger_lines a ON (a.tenant_id,a.environment_id,a.company_id,a.entry_id,a.currency_code,a.line_number)=
          (t,e,c,f.entry,f.code,p.clearing_line-1)
        JOIN platform.ledger_lines g ON (g.tenant_id,g.environment_id,g.company_id,g.entry_id,g.currency_code,g.line_number)=
          (t,e,c,f.entry,f.code,p.clearing_line)
        WHERE p.movement_id=f.movement_id AND s.receipt_movement=f.reverses AND s.account_id=r.clearing_account_id
          AND (a.account_id,a.role_id,a.side,a.amount)=(b.asset_account,'northstar.ledger:role.inventory_asset',CASE WHEN f.minor<0 THEN 'C' ELSE 'D' END,abs(f.minor))
          AND (g.account_id,g.side,g.amount)=(r.clearing_account_id,CASE WHEN f.minor<0 THEN 'D' ELSE 'C' END,abs(f.minor)))))),
  -- Prefer the exact discrepant movement to a document-level discrepancy.
  -- Only fall back to the affected document if no broken pair can be named.
  problems AS (
    SELECT * FROM wrong
    UNION ALL
    SELECT f.code,f.movement_id,f.effective_at,f.recorded_at FROM facts f
    JOIN document_totals z ON z.transaction_id=f.transaction_id
    WHERE (z.damaged OR (z.entry IS NOT NULL AND z.pairs*2<>(SELECT count(*) FROM platform.ledger_lines l
      WHERE (l.tenant_id,l.environment_id,l.company_id,l.entry_id,l.currency_code)=(t,e,c,z.entry,z.code))))
      AND NOT EXISTS (SELECT FROM wrong w JOIN facts related ON related.movement_id=w.movement_id
        WHERE related.transaction_id=f.transaction_id)),
  codes AS (SELECT f.code FROM facts f UNION SELECT b.code FROM books b UNION SELECT r.code FROM rights r)
  SELECT cur.code,
    coalesce((SELECT sum(f.minor) FROM facts f WHERE f.code=cur.code),0)::bigint,
    coalesce((SELECT b.asset FROM books b WHERE b.code=cur.code),0)::bigint,
    coalesce((SELECT sum(f.minor) FROM facts f WHERE f.code=cur.code AND f.unbooked),0)::bigint,
    coalesce((SELECT r.minor FROM rights r WHERE r.code=cur.code),0)::bigint,
    coalesce((SELECT b.clearing FROM books b WHERE b.code=cur.code),0)::bigint,
    (SELECT w.movement_id FROM problems w WHERE w.code=cur.code ORDER BY w.effective_at,w.recorded_at,w.movement_id LIMIT 1),
    (coalesce((SELECT sum(f.minor) FROM facts f WHERE f.code=cur.code),0)
      -coalesce((SELECT b.asset FROM books b WHERE b.code=cur.code),0)
      -coalesce((SELECT sum(f.minor) FROM facts f WHERE f.code=cur.code AND f.unbooked),0))::bigint
    FROM codes cur ORDER BY cur.code; END $$;
