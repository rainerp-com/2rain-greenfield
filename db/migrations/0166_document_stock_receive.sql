-- An unpriced, freshly received line has its own typed origin. It cannot
-- supply a return basis, restore an issued cost, or enter enrolled books.
-- Preserve all other movement shapes from 0164.
DO $$ DECLARE c text; BEGIN
  SELECT conname INTO STRICT c FROM pg_constraint WHERE conrelid='platform.inventory_movement_facts'::regclass
    AND contype='c' AND pg_get_constraintdef(oid) LIKE '%transferOut%';
  EXECUTE format('ALTER TABLE platform.inventory_movement_facts DROP CONSTRAINT %I',c); END $$;
ALTER TABLE platform.inventory_movement_facts
  ADD CHECK ((effect='issue' AND reversal_of_movement_id IS NULL AND quantity_delta<0)
    OR (effect='receive' AND reversal_of_movement_id IS NULL AND quantity_delta>0
      AND disposition='quantityOnly' AND cost_object_record_id IS NOT NULL)
    OR (effect='return' AND reversal_of_movement_id IS NOT NULL AND quantity_delta>0)
    OR (effect IN ('receipt','shipment') AND disposition IN ('quantityOnly','complete') AND cost_object_record_id IS NULL AND quantity_delta<>0)
    OR (effect IN ('adjustment','count','correction','transferIn','transferOut') AND disposition='quantityOnly'
      AND cost_object_record_id IS NULL AND (quantity_delta<>0 OR effect IN ('count','correction'))));

-- Extend the shared comparison from 0101. The reviewed direction, current
-- storage plan and physical movement must agree at both consumption and replay.
CREATE OR REPLACE FUNCTION north_star_internal.inventory_reviewed_movements(a platform.inventory_document_grants,tx uuid,facts jsonb)
RETURNS boolean LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE plan jsonb; route jsonb; movement jsonb; cols jsonb; matched bigint; stored bigint;
  effect text; role_option text; reversal_column text; basis jsonb; BEGIN
  plan:=north_star_internal.inventory_stock_plan(a.tenant_id,a.environment_id,a.release_id);
  SELECT v INTO route FROM jsonb_array_elements(plan#>'{documentStock,operations}') v WHERE
    v->>'operationId'=a.operation_id AND v#>>'{block,header,entity}'=a.source_entity_id;
  effect:=route#>>'{block,effect}';
  IF effect IS NULL OR (effect='return')<>(a.reviewed ? 'originalTransaction') THEN RETURN false; END IF;
  -- Only a fresh receive may carry this review marker. Previously issued
  -- grants do not have it. Never derive the direction from an input sign.
  IF effect='receive' THEN
    IF route#>>'{block,bindingVersion}' IS DISTINCT FROM 'documentStock/v4'
      OR route#>>'{block,costing}' IS DISTINCT FROM 'quantityOnly'
      OR a.reviewed->>'effect' IS DISTINCT FROM 'receive'
      OR a.reviewed ?| ARRAY['originalRecord','costDigest','figuresDigest','stockJournal']
      OR a.book_plan IS NOT NULL OR plan#>>'{documentStock,members,reversalField}' IS NULL
      OR NOT EXISTS (SELECT FROM jsonb_array_elements(plan->'relations') parent
        WHERE parent->>'relationId'=route#>>'{block,lines,relation}' AND parent->>'ownership'='parentScopedChild'
          AND parent->>'sourceEntityId'=a.reviewed->>'lineEntity' AND parent->>'targetEntityId'=a.source_entity_id)
      OR NOT EXISTS (SELECT FROM jsonb_array_elements(plan->'relations') cost
        WHERE cost->>'relationId'=route#>>'{block,roles,costObject}' AND cost->>'ownership'='reference'
          AND cost->>'sourceEntityId' IN (a.source_entity_id,a.reviewed->>'lineEntity')
          AND cost->>'targetEntityId'=a.reviewed->>'costEntity')
      OR EXISTS (SELECT FROM jsonb_array_elements(facts) x WHERE x->>'reversal_of_movement_id' IS NOT NULL
        OR x->>'cost_plan' IS NOT NULL OR x->>'basis_digest' IS NOT NULL)
      OR EXISTS (SELECT FROM jsonb_array_elements(a.reviewed->'lines') l WHERE l ? 'originalMovementId')
      -- Count equality alone could match one input twice and miss a line.
      OR (SELECT count(DISTINCT l->>'id') FROM jsonb_array_elements(a.reviewed->'lines') l)
        <> jsonb_array_length(a.reviewed->'lines')
      OR (SELECT count(DISTINCT (x->>'source_line_id')::uuid) FROM jsonb_array_elements(facts) x) <> jsonb_array_length(facts)
      OR (SELECT count(DISTINCT (x->>'movement_id')::uuid) FROM jsonb_array_elements(facts) x) <> jsonb_array_length(facts)
      THEN RETURN false; END IF;
  ELSIF effect NOT IN ('issue','return') OR a.reviewed ? 'effect' THEN RETURN false;
  END IF;
  IF (route#>>'{block,costing}'='movingAverage') IS DISTINCT FROM (a.reviewed ? 'costDigest') THEN RETURN false; END IF;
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
    IF basis IS NULL OR jsonb_array_length(basis)<>jsonb_array_length(facts) OR EXISTS (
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
  RETURN matched>0 AND matched=stored AND matched=jsonb_array_length(facts) AND matched=jsonb_array_length(a.reviewed->'lines'); END $$;

-- Keep the single-use grant, active fence and accounting backstop from 0165.
-- stock_book_document rejects a quantity-only grant for an enrolled company.
-- The deferred movement check also serializes with accounting enrolment.
CREATE OR REPLACE FUNCTION platform.inventory_finish_document(g uuid,inv uuid,tx uuid,facts jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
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
  IF a.book_plan IS NOT NULL AND EXISTS (SELECT FROM jsonb_to_recordset(facts) x(item_id uuid,effective_at timestamptz,
      recorded_at timestamptz,source_line_id uuid,movement_id uuid) JOIN platform.inventory_movement_facts m ON
      (m.tenant_id,m.environment_id,m.company_id,m.item_id)=(a.tenant_id,a.environment_id,a.company_id,x.item_id) AND m.basis_digest IS NOT NULL
      WHERE (m.effective_at,m.recorded_at,m.transaction_id,m.source_line_id,m.effect COLLATE "C",m.movement_id)>
        (x.effective_at,x.recorded_at,tx,x.source_line_id,(CASE WHEN a.reviewed ? 'originalTransaction' THEN 'return' ELSE 'issue' END) COLLATE "C",x.movement_id))
    THEN RAISE EXCEPTION 'inventory.documentCostOrder'; END IF;
  INSERT INTO platform.inventory_movement_facts(tenant_id,environment_id,company_id,movement_id,transaction_id,
    operation_id,source_entity_id,source_record_id,source_line_entity_id,source_line_id,source_revision,effect,disposition,
    cost_object_entity_id,cost_object_record_id,item_id,location_id,base_unit_id,quantity_delta,effective_at,recorded_at,business_day,reversal_of_movement_id,basis_digest,coverage_reason,unvalued_quantity_delta)
  SELECT a.tenant_id,a.environment_id,a.company_id,x.movement_id,tx,a.operation_id,a.source_entity_id,a.source_record_id,
    x.source_line_entity_id,x.source_line_id,a.source_revision,
    CASE WHEN a.reviewed->>'effect'='receive' THEN 'receive' WHEN a.reviewed ? 'originalTransaction' THEN 'return' ELSE 'issue' END,
    CASE WHEN a.book_plan IS NULL THEN 'quantityOnly' ELSE cost->>'disposition' END,x.cost_object_entity_id,x.cost_object_record_id,
    x.item_id,x.location_id,x.base_unit_id,x.quantity_delta,x.effective_at,x.recorded_at,x.business_day,x.reversal_of_movement_id,
    a.reviewed->>'costDigest',cost->>'coverageReason',cost->'unvaluedQuantityDelta'
    FROM jsonb_to_recordset(facts) x(movement_id uuid,reversal_of_movement_id uuid,source_line_entity_id text,source_line_id uuid,cost_object_entity_id text,
      cost_object_record_id uuid,item_id uuid,location_id uuid,base_unit_id text,quantity_delta numeric,effective_at timestamptz,
      recorded_at timestamptz,business_day date)
    CROSS JOIN LATERAL (SELECT a.book_plan::jsonb->x.source_line_id::text AS cost) plan
    WHERE x.cost_object_entity_id IS NOT NULL AND x.cost_object_record_id IS NOT NULL;
  INSERT INTO platform.inventory_cost_components(tenant_id,environment_id,company_id,movement_id,currency,minor_scale,
    minor_delta,covered_quantity_delta,unit_cost,value_delta)
    SELECT a.tenant_id,a.environment_id,a.company_id,x.movement_id,c.currency,c."minorScale",c."minorDelta",
      c."coveredQuantityDelta",c."unitCost",c."valueDelta" FROM jsonb_to_recordset(facts) x(movement_id uuid,source_line_id uuid)
      CROSS JOIN LATERAL jsonb_to_recordset(a.book_plan::jsonb->x.source_line_id::text->'components')
        c(currency text,"minorScale" smallint,"minorDelta" numeric,"coveredQuantityDelta" jsonb,"unitCost" jsonb,"valueDelta" jsonb);
  PERFORM north_star_internal.stock_book_document(a); END $$;

-- The read-back checks the stored effect alongside every other fact column.
CREATE OR REPLACE FUNCTION platform.inventory_document_matches(inv uuid, tx uuid, r uuid, f bigint, op text,c uuid,entity text,
  record uuid,revision bigint,digest text,facts jsonb) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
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
        m.source_line_entity_id,m.source_line_id,m.cost_object_entity_id,m.cost_object_record_id,m.item_id,m.location_id,
        m.base_unit_id,m.quantity_delta,m.effective_at,m.recorded_at,m.business_day)=
        (a.tenant_id,a.environment_id,c,tx,op,entity,record,revision,1,
        CASE WHEN a.reviewed->>'effect'='receive' THEN 'receive' WHEN a.reviewed ? 'originalTransaction' THEN 'return' ELSE 'issue' END,
        x.movement_id,x.source_line_entity_id,
        x.source_line_id,x.cost_object_entity_id,x.cost_object_record_id,x.item_id,x.location_id,x.base_unit_id,x.quantity_delta,
        x.effective_at,x.recorded_at,x.business_day) AND m.reversal_of_movement_id IS NOT DISTINCT FROM x.reversal_of_movement_id AND north_star_internal.inventory_cost_matches(a,m) AND m.basis_digest IS NOT DISTINCT FROM x.basis_digest)))
$$;

-- A later valued issue must see this movement as explicitly unpriced, not as
-- an absent legacy receipt. Its frozen cost slot stays null, never zero.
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
    WHEN m.effect IN ('issue','return') THEN
      a.grant_id IS NULL OR north_star_internal.inventory_cost_matches(a,m) IS DISTINCT FROM true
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
