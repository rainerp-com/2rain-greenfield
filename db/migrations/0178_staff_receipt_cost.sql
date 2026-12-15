-- The caller holds the policy epoch and supplies only live release projections.
-- The command permission can be narrowed by the release. A disabled read
-- cannot establish access, even if a different get on that type is executable.
CREATE FUNCTION north_star_internal.bill_cost_authorized(
  company uuid, op jsonb, catalog jsonb, source_type text, operations jsonb, plan jsonb)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path=pg_catalog,pg_temp AS $$
DECLARE
  item jsonb:=op#>'{openItem,item}';
  required_type text; receipt jsonb; routes jsonb; BEGIN
  IF jsonb_typeof(operations) IS DISTINCT FROM 'array' OR jsonb_array_length(operations)=0
    THEN RETURN false; END IF;
  IF north_star_internal.time_holds(
    north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),
    nullif(current_setting('north_star.principal_id',true),'')::uuid,company,
    op->>'permissionId',item->>'entityId',op->'excludedRoleKeys') IS NOT TRUE
    THEN RETURN false; END IF;
  -- Require one released actual-cost route for the referenced line type.
  -- The cost may expose a unit price even when only one unit was received.
  SELECT jsonb_agg(v->'block') INTO routes
    FROM jsonb_array_elements(plan#>'{documentStock,operations}') v
    JOIN jsonb_array_elements(plan->'relations') r
      ON r->>'relationId'=v#>>'{block,lines,relation}'
     AND r->>'ownership'='parentScopedChild' AND r->>'sourceEntityId'=source_type
     AND r->>'targetEntityId'=v#>>'{block,header,entity}'
    WHERE v#>>'{block,bindingVersion}'='documentStock/v5'
      AND v#>>'{block,effect}'='receive' AND v#>>'{block,costing}'='actual';
  IF jsonb_array_length(routes) IS DISTINCT FROM 1 THEN RETURN false; END IF;
  receipt:=routes->0;
  FOR required_type IN SELECT unnest(ARRAY[item->>'entityId',item#>>'{lines,entityId}',source_type,
      receipt#>>'{header,entity}']) LOOP
    IF NOT EXISTS (SELECT FROM jsonb_array_elements(catalog->'queries') q
      WHERE q->>'sourceEntityId'=required_type AND q->>'lifecycle'='active'
        AND q->>'queryType'='get' AND q->>'tier'='q0' AND NOT (q ? 'readModel')
        AND q#>>'{filter,kind}'='booleanPredicate' AND q#>'{filter,value}'='true'::jsonb
        AND (required_type<>item->>'entityId' OR q->>'queryId'=op->>'readBackQueryId')
        -- Each get must itself select all the contributing values on its
        -- type. Never join partial permissions across different queries.
        AND (required_type<>item->>'entityId' OR q->'selections' @>
          jsonb_build_array(jsonb_build_object('fieldId',item->>'currencyFieldId')))
        AND (required_type<>item#>>'{lines,entityId}' OR q->'selections' @>
          jsonb_build_array(jsonb_build_object('fieldId',item#>>'{lines,amountFieldId}'),
            jsonb_build_object('fieldId',item#>>'{posting,counterRole,stockLines,quantityFieldId}')))
        AND (required_type<>source_type OR q->'selections' @>
          jsonb_build_array(jsonb_build_object('fieldId',receipt#>>'{roles,unitCost}'),
            jsonb_build_object('fieldId',receipt#>>'{roles,quantity}')))
        AND (required_type<>receipt#>>'{header,entity}' OR q->'selections' @>
          jsonb_build_array(jsonb_build_object('fieldId',receipt#>>'{roles,currency}')))
        -- A get has no operation identity. Current policy denies it when
        -- any operation narrows its permission, even for an allowed role.
        AND NOT EXISTS (SELECT FROM jsonb_array_elements(operations) restricted
          WHERE restricted->>'permissionId'=q->>'permissionId' AND restricted ? 'excludedRoleKeys')
        AND north_star_internal.ledger_may(company,q->>'permissionId',required_type))
      THEN RETURN false; END IF; END LOOP;
  RETURN true; END $$;
REVOKE ALL ON FUNCTION north_star_internal.bill_cost_authorized(uuid,jsonb,jsonb,text,jsonb,jsonb)
  FROM PUBLIC,north_star_runtime,north_star_module_runtime;

-- Every movement must have used the cost fields visible today. A later
-- release can keep the same operation ID and change the unit price field.
-- Compare the actual route, not just the operation ID or the release ID.
CREATE FUNCTION north_star_internal.bill_cost_origin_matches(
  company uuid, movement uuid, source_type text, plan jsonb)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog,pg_temp AS $$
  SELECT count(*)=1
  FROM platform.inventory_movement_facts m
  JOIN platform.stock_accounting_obligations b USING(tenant_id,environment_id,company_id,transaction_id)
  JOIN platform.inventory_document_grants a USING(tenant_id,environment_id,company_id,transaction_id)
  CROSS JOIN LATERAL jsonb_array_elements(north_star_internal.inventory_stock_plan(
    a.tenant_id,a.environment_id,a.release_id)#>'{documentStock,operations}') prior
  JOIN jsonb_array_elements(plan#>'{documentStock,operations}') current_route
    ON current_route->'block'=prior->'block'
  JOIN jsonb_array_elements(plan->'relations') parent
    ON parent->>'relationId'=current_route#>>'{block,lines,relation}'
   AND parent->>'ownership'='parentScopedChild'
   AND parent->>'targetEntityId'=current_route#>>'{block,header,entity}'
  WHERE (m.tenant_id,m.environment_id,m.company_id,m.movement_id)=
    (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),company,movement)
    AND b.document_grant=a.grant_id AND a.consumed_at IS NOT NULL
    AND m.operation_id=a.operation_id AND prior->>'operationId'=a.operation_id
    AND m.effect='receive' AND m.source_line_entity_id=source_type
    AND parent->>'sourceEntityId'=source_type AND a.source_entity_id=prior#>>'{block,header,entity}'
    AND prior#>>'{block,bindingVersion}'='documentStock/v5'
    AND prior#>>'{block,effect}'='receive' AND prior#>>'{block,costing}'='actual'
$$;
REVOKE ALL ON FUNCTION north_star_internal.bill_cost_origin_matches(uuid,uuid,text,jsonb)
  FROM PUBLIC,north_star_runtime,north_star_module_runtime;

-- An issue refusal may explain the cost covered by the saved receipt links.
-- No account, source identifier, unused balance or approval leaves this read.
CREATE FUNCTION platform.open_item_receipt_cost(
  pointer_key uuid, released uuid, generation bigint, operation text,
  company uuid, draft_id uuid, expected_revision bigint)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path=pg_catalog,pg_temp AS $$
DECLARE
  t uuid:=north_star_internal.trusted_tenant_id();
  e uuid:=north_star_internal.trusted_environment_id();
  actor uuid:=nullif(current_setting('north_star.principal_id',true),'')::uuid;
  operations jsonb; op jsonb; item jsonb; storage jsonb; catalog jsonb; header text;
  source_type text; facts jsonb; minor smallint;
  revision_seen bigint; total numeric; lines integer; visible boolean; BEGIN
  IF actor IS NULL OR company IS NULL OR expected_revision IS NULL THEN RETURN NULL; END IF;
  IF platform.hold_business_write_fence(pointer_key,released,generation) IS NOT TRUE THEN RETURN NULL; END IF;
  -- Keep all authorization reads valid through any draft and credit waits.
  PERFORM platform.lock_current_policy_epoch(t,e);
  IF platform.is_ai_employee(t,e,actor) IS NOT FALSE
     OR platform.document_boundary_granted('northstar.runtime:permission.semantic-query-boundary',
       'northstar.runtime:gateway.semantic-query') IS NOT TRUE
     OR platform.document_boundary_granted('northstar.runtime:permission.semantic-operation-boundary',
       'northstar.runtime:gateway.semantic-operation') IS NOT TRUE
     OR north_star_internal.ledger_may(company,'northstar.runtime:permission.legal-entity-read-scope',
       'northstar.runtime:scope.legal-entity') IS NOT TRUE THEN RETURN NULL; END IF;

  operations:=north_star_internal.ledger_release_projection(
    released,'northstar.compiler:projection-family.operation-catalog')->'operations';
  SELECT o INTO op FROM jsonb_array_elements(operations) o
    WHERE o->>'operationId'=operation AND o->>'lifecycle'='active'
      AND o#>>'{effect,capability,targetId}'='northstar.openitem:capability.open_item_issue'
      AND o->>'confirmation'='humanRequired' AND o#>>'{openItem,bindingVersion}'='openItem.issue/v2'
      AND o#>>'{openItem,item,direction}'='payable' AND o#>>'{openItem,item,side}'='debit'
      AND o#>'{openItem,item,posting,counterRole,stockLines}' IS NOT NULL
      AND NOT ((o->'openItem') ? 'tax');
  item:=op#>'{openItem,item}';
  IF item IS NULL THEN RETURN NULL; END IF;
  storage:=north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.storage-target');
  catalog:=north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.query-catalog');
  SELECT r->>'targetEntityId' INTO STRICT source_type FROM jsonb_array_elements(storage->'relations') r
    WHERE r->>'relationId'=item#>>'{posting,counterRole,stockLines,receiptLink}'
      AND r->>'sourceEntityId'=item#>>'{lines,entityId}';
  IF north_star_internal.bill_cost_authorized(company,op,catalog,source_type,operations,
      north_star_internal.inventory_stock_plan(t,e,released)) IS NOT TRUE
    THEN RETURN NULL; END IF;

  -- The parent lock excludes line writers. The next statement sees a writer
  -- that finished while this transaction was waiting for the parent.
  SELECT h->>'physicalTableName' INTO STRICT header FROM jsonb_array_elements(storage->'entities') h
    WHERE h->>'entityId'=item->>'entityId' AND h ? 'legalEntity';
  EXECUTE format('SELECT revision FROM north_star_module.%I
    WHERE (tenant_id,environment_id,record_id,legal_entity_id)=($1,$2,$3,$4)
      AND archived_at IS NULL FOR NO KEY UPDATE',header)
    INTO revision_seen USING t,e,draft_id,company;
  IF revision_seen IS DISTINCT FROM expected_revision THEN RETURN NULL; END IF;
  facts:=north_star_internal.open_item_post_facts(op->'openItem',storage,draft_id,company);
  SELECT c.minor_unit INTO minor FROM platform.ledger_currencies c WHERE c.currency_code=facts->>'currency';
  IF minor IS NULL OR (item->>'scale')::int>minor THEN RETURN NULL; END IF;

  SELECT count(*),sum(s.clearing_minor),
      bool_and(north_star_internal.bill_cost_origin_matches(company,s.movement_id,source_type,
        north_star_internal.inventory_stock_plan(t,e,released)))
    INTO lines,total,visible
    FROM north_star_internal.bill_draft_splits(released,operation,company,draft_id,expected_revision) s;
  IF visible IS NOT TRUE OR lines=0 OR total IS NULL OR total<=0 OR total>9223372036854775807 THEN RETURN NULL; END IF;
  RETURN jsonb_build_object('currency',facts->>'currency','minorUnit',minor,'amount',total::text,'lines',lines);
EXCEPTION WHEN raise_exception THEN
  -- A missing, exhausted, retired or non-exact source yields no cost detail.
  IF SQLERRM LIKE 'billClaim.%' THEN RETURN NULL; END IF;
  RAISE; END $$;
REVOKE ALL ON FUNCTION platform.open_item_receipt_cost(uuid,uuid,bigint,text,uuid,uuid,bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.open_item_receipt_cost(uuid,uuid,bigint,text,uuid,uuid,bigint) TO north_star_runtime;
