-- Allow an opt-in, fully covered incoming document alongside a quantity-only receipt.
-- Existing accounting enrollment still refuses a receipt without an enrolled route.
DO $$ DECLARE c text; BEGIN
  SELECT conname INTO STRICT c FROM pg_constraint WHERE conrelid='platform.inventory_movement_facts'::regclass
    AND contype='c' AND pg_get_constraintdef(oid) LIKE '%transferOut%';
  EXECUTE format('ALTER TABLE platform.inventory_movement_facts DROP CONSTRAINT %I',c); END $$;
ALTER TABLE platform.inventory_movement_facts
  ADD CHECK ((effect='issue' AND reversal_of_movement_id IS NULL AND quantity_delta<0)
    OR (effect='receive' AND reversal_of_movement_id IS NULL AND quantity_delta>0
      AND disposition IN ('quantityOnly','complete') AND cost_object_record_id IS NOT NULL)
    OR (effect='return' AND reversal_of_movement_id IS NOT NULL AND quantity_delta>0)
    OR (effect IN ('receipt','shipment') AND disposition IN ('quantityOnly','complete') AND cost_object_record_id IS NULL AND quantity_delta<>0)
    OR (effect IN ('adjustment','count','correction','transferIn','transferOut') AND disposition='quantityOnly'
      AND cost_object_record_id IS NULL AND (quantity_delta<>0 OR effect IN ('count','correction'))));

-- Bind the actual unit cost to the posted document, not just the digest
-- presented by the caller. Check the one component against its source and
-- allocate the rounded document cents independently with exact numerics.
CREATE FUNCTION north_star_internal.inventory_actual_receipt_matches(a platform.inventory_document_grants,plan jsonb,route jsonb)
RETURNS boolean LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE hdr jsonb; child jsonb; parent_col text; price_col text; currency_col text; ok boolean; BEGIN
  IF a.book_plan IS NULL OR NOT (a.reviewed ?& ARRAY['costDigest','figuresDigest'])
    OR encode(sha256(convert_to(a.book_plan,'UTF8')),'hex') IS DISTINCT FROM a.reviewed->>'figuresDigest'
    OR jsonb_typeof(a.book_plan::jsonb) IS DISTINCT FROM 'object'
    OR (SELECT count(*) FROM jsonb_object_keys(a.book_plan::jsonb)) <> jsonb_array_length(a.reviewed->'lines')
    THEN RETURN false; END IF;
  SELECT e INTO STRICT hdr FROM jsonb_array_elements(plan->'entities') e WHERE e->>'entityId'=a.source_entity_id;
  SELECT e INTO STRICT child FROM jsonb_array_elements(plan->'entities') e WHERE e->>'entityId'=a.reviewed->>'lineEntity';
  SELECT r#>>'{relationColumn,physicalName}' INTO STRICT parent_col FROM jsonb_array_elements(plan->'relations') r
    WHERE r->>'relationId'=route#>>'{block,lines,relation}';
  SELECT col->>'physicalName' INTO STRICT price_col FROM jsonb_array_elements(child->'columns') col
    WHERE col->>'canonicalFieldId'=route#>>'{block,roles,unitCost}';
  SELECT col->>'physicalName' INTO STRICT currency_col FROM jsonb_array_elements(hdr->'columns') col
    WHERE col->>'canonicalFieldId'=route#>>'{block,roles,currency}';
  EXECUTE format($check$
    WITH priced AS (
      SELECT l.record_id,line,basis,comp,l.%I AS price,h.%I AS currency,u.minor_unit AS scale,
        (line->>'quantity')::numeric AS qty,l.revision
      FROM north_star_module.%I h JOIN north_star_module.%I l
        ON (l.tenant_id,l.environment_id,l.legal_entity_id,l.%I)=(h.tenant_id,h.environment_id,h.legal_entity_id,h.record_id)
      JOIN platform.ledger_currencies u ON u.currency_code=h.%I
      JOIN jsonb_array_elements($5) line ON l.record_id::text=line->>'id'
      CROSS JOIN LATERAL (SELECT $6->l.record_id::text AS basis) b
      CROSS JOIN LATERAL (SELECT basis#>'{components,0}' AS comp) k
      WHERE (h.tenant_id,h.environment_id,h.legal_entity_id,h.record_id)=($1,$2,$3,$4)
        AND l.archived_at IS NULL AND h.archived_at IS NULL
    ), amounts AS (
      SELECT *,price*qty*power(10::numeric,scale) AS minor FROM priced
    ), ranked AS (
      SELECT *,round(sum(minor) OVER ())-sum(trunc(minor)) OVER () AS extra,
        row_number() OVER (ORDER BY minor-trunc(minor) DESC,record_id) AS priority
      FROM amounts
    )
    SELECT count(*)=jsonb_array_length($5) AND bool_and((
      price>=0 AND price=(line->>'unitCost')::numeric AND currency=line->>'currency'
      AND revision::text=line->>'revision'
      AND basis->>'disposition'='complete' AND basis->'coverageReason'='null'::jsonb
      AND basis->'unvaluedQuantityDelta'='{"n":"0","d":"1"}'::jsonb
      AND jsonb_array_length(basis->'components')=1
      AND comp->>'currency'=currency AND (comp->>'minorScale')::integer=scale
      AND (comp#>>'{coveredQuantityDelta,n}')::numeric=qty*(comp#>>'{coveredQuantityDelta,d}')::numeric
      AND (comp#>>'{unitCost,n}')::numeric=price*(comp#>>'{unitCost,d}')::numeric
      AND (comp#>>'{valueDelta,n}')::numeric=price*qty*(comp#>>'{valueDelta,d}')::numeric
      AND (comp->>'minorDelta')::numeric=trunc(minor)+CASE WHEN priority<=extra THEN 1 ELSE 0 END
    ) IS TRUE) FROM ranked
  $check$,price_col,currency_col,hdr->>'physicalTableName',child->>'physicalTableName',parent_col,currency_col)
    INTO ok USING a.tenant_id,a.environment_id,a.company_id,a.source_record_id,a.reviewed->'lines',a.book_plan::jsonb;
  RETURN ok IS TRUE; END $$;
REVOKE ALL ON FUNCTION north_star_internal.inventory_actual_receipt_matches(platform.inventory_document_grants,jsonb,jsonb)
  FROM PUBLIC,north_star_runtime,north_star_module_runtime;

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
    IF a.reviewed ?| ARRAY['originalRecord','stockJournal']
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

CREATE OR REPLACE FUNCTION north_star_internal.inventory_valued_route(op text,c uuid,r uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id(); route jsonb; BEGIN
  SELECT v INTO route FROM platform.active_release_pointers p
    CROSS JOIN LATERAL jsonb_array_elements(north_star_internal.inventory_stock_plan(t,e,p.release_id)#>'{documentStock,operations}') v
    WHERE (p.tenant_id,p.environment_id,p.release_id)=(t,e,r) AND v->>'operationId'=op AND (v#>>'{block,costing}'='movingAverage'
     OR (v#>>'{block,bindingVersion}'='documentStock/v5' AND v#>>'{block,costing}'='actual' AND v#>>'{block,effect}'='receive'));
  IF route IS NULL OR EXISTS (SELECT FROM jsonb_array_elements(route->'reads') need WHERE NOT EXISTS (
    SELECT FROM platform.current_policy_memberships member JOIN platform.current_policy_roles role USING (tenant_id,environment_id,role_id)
    JOIN platform.current_policy_permission_grants g USING (tenant_id,environment_id,role_id)
    WHERE (member.tenant_id,member.environment_id,member.principal_id)=(t,e,nullif(current_setting('north_star.principal_id',true),'')::uuid)
    AND (member.legal_entity_id IS NULL OR member.legal_entity_id=c) AND member.revoked_at IS NULL AND role.revoked_at IS NULL
    AND g.revoked_at IS NULL AND (g.permission_id,g.resource_id)=(need->>'permissionId',need->>'resourceId'))) THEN RETURN NULL; END IF;
  RETURN route; END $$;
