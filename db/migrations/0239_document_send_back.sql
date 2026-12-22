-- SUPPLIER-CREDIT-1: an owner-built document sends received goods back
-- (documentStock/v8). It names lines of one priced arrival (v5) and a quantity
-- each; item, place, unit, company, cost record and cost come from the arrival's
-- own movement. Its movement is a receive with a minus that names what it goes
-- back out of, so every reader of received goods counts it. The value, the
-- journal and what the supplier owes are decided by stock_books_send_back (0237).
-- Goods of a billed return can come in again (effect takeBack): the same shape,
-- naming the return and its lines.
-- No role, permission, table grant or EXECUTE grant: the functions replaced whole
-- keep the privileges they have, the new ones are revoked from both runtime roles.

DO $$ DECLARE c text; def text; BEGIN
  SELECT conname,pg_get_constraintdef(oid) INTO STRICT c,def FROM pg_constraint
    WHERE conrelid='platform.inventory_movement_facts'::regclass AND contype='c' AND pg_get_constraintdef(oid) LIKE '%transferOut%';
  EXECUTE format('ALTER TABLE platform.inventory_movement_facts DROP CONSTRAINT %I',c); END $$;

ALTER TABLE platform.inventory_movement_facts
  ADD CHECK ((effect='issue' AND reversal_of_movement_id IS NULL AND quantity_delta<0)
    OR (effect='receive' AND quantity_delta<>0 AND (reversal_of_movement_id IS NOT NULL OR quantity_delta>0)
      AND (reversal_of_movement_id IS NULL OR disposition='complete')
      AND disposition IN ('quantityOnly','complete') AND cost_object_record_id IS NOT NULL)
    OR (effect='return' AND reversal_of_movement_id IS NOT NULL AND quantity_delta>0)
    OR (effect IN ('receipt','shipment') AND disposition IN ('quantityOnly','complete') AND cost_object_record_id IS NULL AND quantity_delta<>0)
    OR (effect IN ('adjustment','count','correction','transferIn','transferOut') AND disposition='quantityOnly'
      AND cost_object_record_id IS NULL AND (quantity_delta<>0 OR effect IN ('count','correction'))));

-- 0169 whole: goods can be sent back in the books once a person enables it.
CREATE OR REPLACE FUNCTION north_star_internal.stock_enable_document_books(c uuid,op text) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  r uuid; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  SELECT release_id INTO STRICT r FROM platform.active_release_pointers
    WHERE (tenant_id,environment_id)=(t,e) FOR SHARE;
  IF NOT EXISTS (SELECT FROM platform.stock_accounting_companies
    WHERE (tenant_id,environment_id,company_id)=(t,e,c))
    OR NOT EXISTS (SELECT FROM jsonb_array_elements(north_star_internal.inventory_stock_plan(t,e,r)#>'{documentStock,operations}') v
      WHERE v->>'operationId'=op AND (
        (v#>>'{block,bindingVersion}'='documentStock/v5' AND v#>>'{block,costing}'='actual'
          AND v#>>'{block,effect}'='receive')
        OR (v#>>'{block,bindingVersion}'='documentStock/v8' AND v#>>'{block,costing}'='actual'
          AND v#>>'{block,effect}' IN ('sendBack','takeBack'))
        OR (v#>>'{block,costing}'='movingAverage' AND v#>>'{block,effect}' IN ('issue','return')
          AND EXISTS (SELECT FROM platform.stock_cost_of_sales_accounts
            WHERE (tenant_id,environment_id,company_id)=(t,e,c)))))
    THEN RAISE EXCEPTION 'stockAccounting.unavailable'; END IF;
  INSERT INTO platform.stock_document_routes VALUES(t,e,c,r,op) ON CONFLICT DO NOTHING; END $$;

-- 0168 whole, plus the action that sends goods back.
CREATE OR REPLACE FUNCTION north_star_internal.inventory_valued_route(op text,c uuid,r uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id(); route jsonb; BEGIN
  SELECT v INTO route FROM platform.active_release_pointers p
    CROSS JOIN LATERAL jsonb_array_elements(north_star_internal.inventory_stock_plan(t,e,p.release_id)#>'{documentStock,operations}') v
    WHERE (p.tenant_id,p.environment_id,p.release_id)=(t,e,r) AND v->>'operationId'=op AND (v#>>'{block,costing}'='movingAverage'
     OR (v#>>'{block,bindingVersion}'='documentStock/v5' AND v#>>'{block,costing}'='actual' AND v#>>'{block,effect}'='receive')
     OR (v#>>'{block,bindingVersion}'='documentStock/v8' AND v#>>'{block,costing}'='actual' AND v#>>'{block,effect}' IN ('sendBack','takeBack')));
  IF route IS NULL OR EXISTS (SELECT FROM jsonb_array_elements(route->'reads') need WHERE NOT EXISTS (
    SELECT FROM platform.current_policy_memberships member JOIN platform.current_policy_roles role USING (tenant_id,environment_id,role_id)
    JOIN platform.current_policy_permission_grants g USING (tenant_id,environment_id,role_id)
    WHERE (member.tenant_id,member.environment_id,member.principal_id)=(t,e,nullif(current_setting('north_star.principal_id',true),'')::uuid)
    AND (member.legal_entity_id IS NULL OR member.legal_entity_id=c) AND member.revoked_at IS NULL AND role.revoked_at IS NULL
    AND g.revoked_at IS NULL AND (g.permission_id,g.resource_id)=(need->>'permissionId',need->>'resourceId'))) THEN RETURN NULL; END IF;
  RETURN route; END $$;

-- The document a return names (an arrival), or that goods come in again from (a
-- return): its own posted movements, still what was approved.
CREATE FUNCTION north_star_internal.inventory_back_basis(t uuid,e uuid,c uuid,op text,entity text,record uuid) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT CASE WHEN bool_and(m.disposition='complete' AND m.cost_object_record_id IS NOT NULL
      AND north_star_internal.inventory_cost_matches(a,m)) AND count(*)=max(jsonb_array_length(a.reviewed->'lines'))
    THEN jsonb_agg(to_jsonb(m) ORDER BY m.movement_id) END
  FROM platform.inventory_document_grants a JOIN platform.inventory_movement_facts m
    ON (m.tenant_id,m.environment_id,m.company_id,m.transaction_id,m.operation_id,m.source_entity_id,m.source_record_id,m.source_revision)=
       (a.tenant_id,a.environment_id,a.company_id,a.transaction_id,a.operation_id,a.source_entity_id,a.source_record_id,a.source_revision)
  WHERE (a.tenant_id,a.environment_id,a.company_id,a.operation_id,a.source_entity_id,a.source_record_id)=(t,e,c,op,entity,record)
    AND a.consumed_at IS NOT NULL AND a.reviewed->>'effect'='receive' AND m.effect='receive'
    AND (m.reversal_of_movement_id IS NOT NULL)=(a.reviewed ? 'sendBack') AND NOT a.reviewed ? 'takeBack'
$$;

-- What each line of it still allows, and what the cents follow from. Of a posted
-- document, what it posted: a retry reads the same after a later one.
CREATE FUNCTION north_star_internal.inventory_back_position(t uuid,e uuid,c uuid,fact jsonb,entity text,record uuid) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  WITH own AS (SELECT m.movement_id,m.transaction_id,m.quantity_delta FROM platform.inventory_movement_facts m
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.reversal_of_movement_id,m.source_entity_id,m.source_record_id)=
        (t,e,c,(fact->>'movement_id')::uuid,entity,record)),
    due AS (SELECT d.*,coalesce(u.units,0) AS used_units,coalesce(u.minor,0) AS used_minor FROM platform.stock_return_credits_due d
      LEFT JOIN LATERAL (SELECT sum(x.quantity) AS units,sum(x.clearing_minor) AS minor FROM platform.stock_return_credit_uses x
        WHERE (x.tenant_id,x.environment_id,x.company_id,x.movement_id)=(t,e,c,d.movement_id)) u ON true
      WHERE (d.tenant_id,d.environment_id,d.company_id,d.movement_id)=(t,e,c,(fact->>'movement_id')::uuid))
  SELECT CASE WHEN fact->>'reversal_of_movement_id' IS NULL THEN
    (SELECT jsonb_build_object('quantity_delta',-(fact->>'quantity_delta')::numeric,
        'returned_quantity',(fact->>'quantity_delta')::numeric-(p.units-p.gone_units),
        'own_quantity',(SELECT -own.quantity_delta FROM own),'position',jsonb_build_object(
          'billed',CASE WHEN EXISTS (SELECT FROM own) THEN EXISTS (SELECT FROM platform.stock_return_credits_due d JOIN own
              ON (d.tenant_id,d.environment_id,d.company_id,d.movement_id)=(t,e,c,own.movement_id)) ELSE p.booked AND p.billed END,
          'units',trim_scale(p.units)::text,'minor',p.minor::text,'goneUnits',trim_scale(p.gone_units)::text,'goneMinor',p.gone_minor::text,
          'unitMinorN',trim_scale(p.unit_minor_n)::text,'unitMinorD',trim_scale(p.unit_minor_d)::text))
      FROM north_star_internal.stock_receipt_position(t,e,c,(fact->>'movement_id')::uuid,(SELECT own.transaction_id FROM own)) p)
  ELSE (SELECT jsonb_build_object('returned_quantity',coalesce((SELECT due.used_units FROM due),-(fact->>'quantity_delta')::numeric),
      'own_quantity',(SELECT own.quantity_delta FROM own),'position',(SELECT jsonb_build_object('billed',true,
        'units',trim_scale(due.quantity)::text,'minor',due.amount_minor::text,'goneUnits',trim_scale(due.used_units)::text,
        'goneMinor',due.used_minor::text) FROM due))) END
$$;

-- 0231 whole, plus the arrival that goods are sent back out of.
CREATE OR REPLACE FUNCTION north_star_internal.inventory_return_basis(op text,c uuid,record uuid,return_record uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  plan jsonb; route jsonb; issue jsonb; basis jsonb; BEGIN
  SELECT north_star_internal.inventory_stock_plan(t,e,release_id) INTO plan FROM platform.active_release_pointers
    WHERE (tenant_id,environment_id)=(t,e);
  SELECT v INTO route FROM jsonb_array_elements(plan#>'{documentStock,operations}') v WHERE v->>'operationId'=op
    AND v#>>'{block,effect}' IN ('return','sendBack','takeBack');
  SELECT v INTO issue FROM jsonb_array_elements(plan#>'{documentStock,operations}') v
    WHERE CASE route#>>'{block,effect}'
      WHEN 'sendBack' THEN v->>'operationId'=route#>>'{block,receiveOperation}' AND v#>>'{block,bindingVersion}'='documentStock/v5'
      WHEN 'takeBack' THEN v->>'operationId'=route#>>'{block,sendBackOperation}' AND v#>>'{block,effect}'='sendBack'
      ELSE v->>'operationId'=route#>>'{block,issueOperation}' AND v#>>'{block,effect}'='issue' END;
  IF issue IS NULL OR EXISTS (SELECT FROM jsonb_array_elements(route->'reads') need WHERE NOT EXISTS (
    SELECT FROM platform.current_policy_memberships member JOIN platform.current_policy_roles role USING (tenant_id,environment_id,role_id)
    JOIN platform.current_policy_permission_grants g USING (tenant_id,environment_id,role_id)
    WHERE (member.tenant_id,member.environment_id,member.principal_id)=(t,e,nullif(current_setting('north_star.principal_id',true),'')::uuid)
    AND (member.legal_entity_id IS NULL OR member.legal_entity_id=c) AND member.revoked_at IS NULL AND role.revoked_at IS NULL
    AND g.revoked_at IS NULL AND (g.permission_id,g.resource_id)=(need->>'permissionId',need->>'resourceId'))) THEN RETURN NULL; END IF;
  -- SUPPLIER-CREDIT-1: read as an issue's lines are: what the original moved, and
  -- how much of it is gone, both as positive amounts once negated by the reader.
  IF route#>>'{block,effect}' IN ('sendBack','takeBack') THEN
    RETURN (SELECT jsonb_agg(f||north_star_internal.inventory_back_position(t,e,c,f,route#>>'{block,header,entity}',return_record) ORDER BY n)
      FROM jsonb_array_elements(north_star_internal.inventory_back_basis(t,e,c,issue->>'operationId',issue#>>'{block,header,entity}',record))
        WITH ORDINALITY x(f,n)); END IF;
  basis:=north_star_internal.inventory_issue_basis(t,e,c,issue->>'operationId',issue#>>'{block,header,entity}',record);
  -- RETURN-PART-1: a return with its own lines reads what is back so far beside
  -- each movement. Its own posted quantity is stated apart, so a retry after a
  -- later return reads exactly what this return posted.
  IF route#>>'{block,bindingVersion}'='documentStock/v7' THEN
    RETURN (SELECT jsonb_agg(f||jsonb_build_object('returned_quantity',back.quantity,'own_quantity',(
        SELECT m.quantity_delta FROM platform.inventory_movement_facts m JOIN platform.inventory_document_grants own
          USING (tenant_id,environment_id,company_id,transaction_id)
        WHERE (m.tenant_id,m.environment_id,m.company_id,m.reversal_of_movement_id,m.effect)=(t,e,c,(f->>'movement_id')::uuid,'return')
          AND own.consumed_at IS NOT NULL AND (own.source_entity_id,own.source_record_id)=(route#>>'{block,header,entity}',return_record))) ORDER BY n)
      FROM jsonb_array_elements(basis) WITH ORDINALITY x(f,n)
      CROSS JOIN LATERAL north_star_internal.stock_returned(t,e,c,(f->>'movement_id')::uuid,ARRAY['return']) back); END IF;
  -- The locked re-read authorizes replay of this return, and withholds a second
  -- return document. The unique source index also protects direct writes.
  IF EXISTS (SELECT FROM platform.inventory_document_grants prior WHERE
    (prior.tenant_id,prior.environment_id,prior.company_id)=(t,e,c) AND prior.consumed_at IS NOT NULL
    AND prior.reviewed ? 'originalTransaction' AND (prior.reviewed->>'originalTransaction')::uuid=(basis#>>'{0,transaction_id}')::uuid
    AND (prior.source_entity_id,prior.source_record_id) IS DISTINCT FROM (route#>>'{block,header,entity}',return_record))
    THEN RETURN NULL; END IF;
  RETURN basis; END $$;

-- The approved lines, the stored rows and the arrival agree: chosen lines of one
-- arrival once each, everything but the quantity the arrival's own, going out.
-- The exact cents and what may still go back are checked under the receipt's lock
-- by stock_books_send_back.
CREATE FUNCTION north_star_internal.inventory_sent_back_movements(a platform.inventory_document_grants,tx uuid,facts jsonb) RETURNS boolean
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE plan jsonb; route jsonb; arrival jsonb; taking boolean:=a.reviewed ? 'takeBack'; movement jsonb; cols jsonb; reversal_column text; matched bigint; stored bigint; BEGIN
  plan:=north_star_internal.inventory_stock_plan(a.tenant_id,a.environment_id,a.release_id);
  SELECT v INTO route FROM jsonb_array_elements(plan#>'{documentStock,operations}') v WHERE
    v->>'operationId'=a.operation_id AND v#>>'{block,header,entity}'=a.source_entity_id;
  SELECT v INTO arrival FROM jsonb_array_elements(plan#>'{documentStock,operations}') v
    WHERE CASE WHEN taking THEN v->>'operationId'=route#>>'{block,sendBackOperation}' AND v#>>'{block,effect}'='sendBack'
      ELSE v->>'operationId'=route#>>'{block,receiveOperation}' AND v#>>'{block,bindingVersion}'='documentStock/v5' END;
  IF route#>>'{block,bindingVersion}' IS DISTINCT FROM 'documentStock/v8' OR route#>>'{block,effect}' IS DISTINCT FROM (CASE WHEN taking THEN 'takeBack' ELSE 'sendBack' END)
    OR arrival IS NULL OR NOT a.reviewed @> jsonb_build_object('effect','receive','partReturn',true,CASE WHEN taking THEN 'takeBack' ELSE 'sendBack' END,true)
    OR a.reviewed ?& ARRAY['sendBack','takeBack']
    OR NOT a.reviewed ?& ARRAY['originalTransaction','originalRecord','costDigest','figuresDigest'] OR a.reviewed ? 'custody'
    OR a.book_plan IS NULL OR encode(sha256(convert_to(a.book_plan,'UTF8')),'hex') IS DISTINCT FROM a.reviewed->>'figuresDigest'
    THEN RETURN false; END IF;
  IF (SELECT count(*)>0 AND count(*)=count(DISTINCT x.reversal_of_movement_id) AND count(*)=count(src.movement_id) IS TRUE
      FROM jsonb_to_recordset(facts) x(reversal_of_movement_id uuid,source_line_id uuid,item_id uuid,location_id uuid,
          cost_object_entity_id text,cost_object_record_id uuid,base_unit_id text,quantity_delta numeric,effective_at timestamptz,recorded_at timestamptz)
        LEFT JOIN jsonb_to_recordset(north_star_internal.inventory_back_basis(a.tenant_id,a.environment_id,a.company_id,
            arrival->>'operationId',arrival#>>'{block,header,entity}',(a.reviewed->>'originalRecord')::uuid))
          src(movement_id uuid,transaction_id uuid,source_line_id uuid,item_id uuid,location_id uuid,cost_object_entity_id text,
            cost_object_record_id uuid,base_unit_id text,quantity_delta numeric,effective_at timestamptz,recorded_at timestamptz)
          ON src.transaction_id=(a.reviewed->>'originalTransaction')::uuid
            AND (x.reversal_of_movement_id,x.source_line_id,x.item_id,x.location_id,x.cost_object_entity_id,x.cost_object_record_id,x.base_unit_id)=
              (src.movement_id,src.source_line_id,src.item_id,src.location_id,src.cost_object_entity_id,src.cost_object_record_id,src.base_unit_id)
            AND (x.quantity_delta<0) IS DISTINCT FROM taking AND (src.quantity_delta<0) IS NOT DISTINCT FROM taking
            AND abs(x.quantity_delta)<=abs(src.quantity_delta)
            AND (x.effective_at,x.recorded_at)>(src.effective_at,src.recorded_at)) IS NOT TRUE
    THEN RETURN false; END IF;
  SELECT ent INTO STRICT movement FROM jsonb_array_elements(plan->'entities') ent WHERE ent->>'entityId'=plan#>>'{documentStock,members,movementEntity}';
  cols:=movement#>'{factStorage,fieldColumns}';
  SELECT col->>'physicalName' INTO STRICT reversal_column FROM jsonb_array_elements(movement->'columns') col
    WHERE col->>'canonicalFieldId'=plan#>>'{documentStock,members,reversalField}';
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
      AND (l->>''quantity'')::numeric>0 AND x.quantity_delta=(l->>''quantity'')::numeric*$9
      AND x.reversal_of_movement_id::text=l->>''originalMovementId''
      AND x.source_line_entity_id=$2->>''lineEntity'' AND x.cost_object_entity_id=$2->>''costEntity''
      AND x.effective_at=($2->>''effectiveAt'')::timestamptz',
    movement->>'physicalTableName',cols->>'sourceType',cols->>'sourceId',cols->>'sourceLine',cols->>'sourceRevision',
    cols->>'itemId',cols->>'locationId',cols->>'unitId',cols->>'quantityDelta',cols->>'recordedAt',
    movement#>>'{factStorage,businessPeriod,effectiveAtColumn}',cols->>'postingRole',reversal_column)
    INTO matched USING facts,a.reviewed,a.tenant_id,a.environment_id,a.company_id,tx::text,a.source_revision,
      plan#>>ARRAY['documentStock','members','movement',CASE WHEN taking THEN 'takeBack' ELSE 'sendBack' END],CASE WHEN taking THEN 1 ELSE -1 END;
  EXECUTE format('SELECT count(*) FROM north_star_module.%I WHERE (tenant_id,environment_id,legal_entity_id)=($1,$2,$3)
      AND %I=''documentStock'' AND %I::text=$4 AND archived_at IS NULL',movement->>'physicalTableName',cols->>'sourceType',cols->>'sourceId')
    INTO stored USING a.tenant_id,a.environment_id,a.company_id,tx::text;
  RETURN matched>0 AND matched=stored AND matched=jsonb_array_length(facts) AND matched=jsonb_array_length(a.reviewed->'lines'); END $$;

-- The confirmed document's own mark chooses the comparison and the booking; each
-- refuses a document of the other kind.
ALTER FUNCTION north_star_internal.inventory_reviewed_movements(platform.inventory_document_grants,uuid,jsonb) RENAME TO inventory_reviewed_movements_v7;
CREATE FUNCTION north_star_internal.inventory_reviewed_movements(a platform.inventory_document_grants,tx uuid,facts jsonb) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT CASE WHEN a.reviewed ?| ARRAY['sendBack','takeBack'] THEN north_star_internal.inventory_sent_back_movements(a,tx,facts)
    ELSE north_star_internal.inventory_reviewed_movements_v7(a,tx,facts) END
$$;

ALTER FUNCTION north_star_internal.stock_book_document(platform.inventory_document_grants) RENAME TO stock_book_document_v7;
CREATE FUNCTION north_star_internal.stock_book_document(a platform.inventory_document_grants) RETURNS void
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  IF NOT a.reviewed ?| ARRAY['sendBack','takeBack'] THEN PERFORM north_star_internal.stock_book_document_v7(a); RETURN; END IF;
  IF EXISTS (SELECT FROM platform.stock_accounting_companies WHERE (tenant_id,environment_id,company_id)=(a.tenant_id,a.environment_id,a.company_id)) THEN
    IF NOT a.reviewed @> '{"stockJournal":true}' OR north_star_internal.inventory_valued_route(a.operation_id,a.company_id,a.release_id) IS NULL
      OR NOT EXISTS (SELECT FROM platform.stock_document_routes WHERE
        (tenant_id,environment_id,company_id,release_id,operation_id)=(a.tenant_id,a.environment_id,a.company_id,a.release_id,a.operation_id))
      THEN RAISE EXCEPTION 'stockAccounting.valuedRefused'; END IF;
  ELSIF a.reviewed ? 'stockJournal' THEN RAISE EXCEPTION 'stockAccounting.unavailable'; END IF;
  -- The order lines this document opened again are those the goods arrived for.
  IF EXISTS (WITH live AS (SELECT x.* FROM platform.progress_allocations x WHERE (x.tenant_id,x.environment_id,x.company_id)=(a.tenant_id,a.environment_id,a.company_id)
        AND x.compensates IS NULL AND NOT EXISTS (SELECT FROM platform.progress_allocations u WHERE u.compensates=x.allocation_id)),
      own AS (SELECT source_line_id AS line,sum(abs(quantity)) AS q FROM live WHERE target_header_id=a.source_record_id GROUP BY 1),
      due AS (SELECT o.source_line_id AS line,sum(abs(m.quantity_delta)) AS q FROM platform.inventory_movement_facts m
        JOIN live o ON o.target_line_id=m.source_line_id AND NOT o.reduces
        WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(a.tenant_id,a.environment_id,a.company_id,a.transaction_id) GROUP BY 1)
    SELECT FROM own FULL JOIN due USING(line) WHERE own.q IS DISTINCT FROM due.q AND EXISTS (SELECT FROM own)) THEN
    RAISE EXCEPTION 'stockAccounting.returnOrderLine'; END IF;
  PERFORM north_star_internal.stock_books_send_back(a.release_id,a.company_id,a.transaction_id,a.grant_id,
    (a.reviewed->>'effectiveAt')::timestamptz,a.source_revision+1,
    ARRAY(SELECT (l->>'originalMovementId')::uuid FROM jsonb_array_elements(a.reviewed->'lines') l WHERE l->'billed'='true'::jsonb)); END $$;

-- 0229 whole: sending goods back, or taking them in, also means what its original means.
CREATE OR REPLACE FUNCTION north_star_internal.stock_action_meaning(plan jsonb,op text) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
  WITH acts AS (SELECT v->>'operationId' AS id,v->'block' AS block
      FROM jsonb_array_elements(plan#>'{documentStock,operations}') v),
    act AS (SELECT a.block,(SELECT i.block FROM acts i WHERE i.id=coalesce(a.block->>'issueOperation',a.block->>'receiveOperation',a.block->>'sendBackOperation')) AS issue
      FROM acts a WHERE a.id=op),
    named AS (SELECT DISTINCT x#>>'{}' AS id FROM act
      CROSS JOIN LATERAL jsonb_path_query(jsonb_build_array(act.block,act.issue),'strict $.**') x
      WHERE jsonb_typeof(x)='string')
  SELECT jsonb_build_object('block',act.block,'issue',act.issue,
    'fields',(SELECT jsonb_object_agg(k->>'canonicalFieldId',jsonb_build_object('entity',ent->'entityId',
        'column',k->'physicalName','type',k->'postgresqlType','kind',k#>'{fieldContract,fieldKind}',
        'bounds',k#>'{fieldContract,bounds}','temporal',k#>'{fieldContract,temporal}'))
      FROM jsonb_array_elements(plan->'entities') ent CROSS JOIN LATERAL jsonb_array_elements(ent->'columns') k
      WHERE k->>'canonicalFieldId' IN (SELECT id FROM named)),
    'links',(SELECT jsonb_object_agg(l->>'relationId',jsonb_build_object('source',l->'sourceEntityId',
        'target',l->'targetEntityId','column',l#>'{relationColumn,physicalName}'))
      FROM jsonb_array_elements(plan->'relations') l WHERE l->>'relationId' IN (SELECT id FROM named)))
  FROM act WHERE NOT act.block ?| ARRAY['issueOperation','receiveOperation','sendBackOperation'] OR act.issue IS NOT NULL
$$;

REVOKE ALL ON FUNCTION north_star_internal.inventory_back_basis(uuid,uuid,uuid,text,text,uuid),
  north_star_internal.inventory_back_position(uuid,uuid,uuid,jsonb,text,uuid),
  north_star_internal.inventory_sent_back_movements(platform.inventory_document_grants,uuid,jsonb),
  north_star_internal.inventory_reviewed_movements(platform.inventory_document_grants,uuid,jsonb),
  north_star_internal.stock_book_document(platform.inventory_document_grants)
  FROM PUBLIC,north_star_runtime,north_star_module_runtime;
