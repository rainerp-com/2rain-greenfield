-- STOCK-SPEED-1: every stock step is fast. The same answers, refusals, locks and
-- rights as before; nothing is kept between two statements, so nothing can go
-- stale. What was slow, with its numbers: docs/execution/packets/STOCK-SPEED-1.md.
--
-- 1. The guard of a stock action's reads compared every right in the store with
--    `staff_record_mark(...)`, which was called again for each right: a thousand
--    calls a question, a dozen questions an action. It hangs on the question
--    alone, so it is asked once (a scalar subselect runs once), and the rights are
--    found by their key. The key comes only from the three names the old text
--    compares below it, so no row is left out. Written so that a new company,
--    whose tables PostgreSQL has not counted yet, does not get the slow plan.
CREATE OR REPLACE FUNCTION north_star_internal.stock_read_held(c uuid,need jsonb,effect text) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS (SELECT FROM platform.current_policy_memberships member
    JOIN platform.current_policy_roles role USING (tenant_id,environment_id,role_id)
    WHERE (member.tenant_id,member.environment_id,member.principal_id)=(north_star_internal.trusted_tenant_id(),
        north_star_internal.trusted_environment_id(),nullif(current_setting('north_star.principal_id',true),'')::uuid)
      AND (member.legal_entity_id IS NULL OR member.legal_entity_id=c) AND member.revoked_at IS NULL AND role.revoked_at IS NULL
      AND EXISTS (SELECT FROM platform.current_policy_permission_grants g
        WHERE (g.tenant_id,g.environment_id,g.role_id)=(member.tenant_id,member.environment_id,member.role_id)
          AND g.permission_id=ANY(ARRAY[need->>'permissionId',(SELECT north_star_internal.staff_record_mark(need->>'resourceId')),
            'northstar.roles:permission.stock_cost_unseen'])
          AND g.revoked_at IS NULL AND ((g.permission_id,g.resource_id)=(need->>'permissionId',need->>'resourceId')
            OR (need->>'permissionId' IS NOT NULL AND (g.permission_id,g.resource_id)=
              ((SELECT north_star_internal.staff_record_mark(need->>'resourceId')),need->>'resourceId'))
            OR (effect IN ('issue','return') AND need->>'permissionId' IS NOT NULL
              AND split_part(need->>'resourceId',':entity.',2) IN ('inventory_movement','goods_receipt','goods_receipt_line',
                'vendor_bill','vendor_bill_line','purchase_order','purchase_order_line')
              AND (g.permission_id,g.resource_id)=('northstar.roles:permission.stock_cost_unseen','northstar.roles:scope.stock-cost')))))
$$;

-- 2. The design was unpacked twice for each reading, once to see which piece it is
--    and once to answer. OFFSET 0 keeps the text from being unpacked again.
CREATE OR REPLACE FUNCTION north_star_internal.inventory_stock_plan(t uuid,e uuid,r uuid) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT plan FROM (SELECT convert_from(blob.canonical_bytes,'UTF8')::jsonb AS plan FROM platform.tenant_release_projection_links projection
    JOIN platform.tenant_release_chunk_links chunk USING (tenant_id,environment_id,release_id,projection_instance_id)
    JOIN platform.release_artifact_blobs blob ON blob.content_hash=chunk.chunk_hash AND blob.artifact_kind='projectionChunk'
    WHERE (projection.tenant_id,projection.environment_id,projection.release_id)=(t,e,r)
    AND projection.projection_family_id='northstar.compiler:projection-family.storage-target' OFFSET 0) piece
    WHERE plan ? 'documentStock'
$$;

-- 3. The routes below need only the stock actions, a fiftieth of the design. They
--    are cut out of the text, and only they are unpacked.
CREATE FUNCTION north_star_internal.inventory_stock_operations(t uuid,e uuid,r uuid) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT (stock->'operations')::jsonb FROM (SELECT convert_from(blob.canonical_bytes,'UTF8')::json->'documentStock' AS stock
    FROM platform.tenant_release_projection_links projection
    JOIN platform.tenant_release_chunk_links chunk USING (tenant_id,environment_id,release_id,projection_instance_id)
    JOIN platform.release_artifact_blobs blob ON blob.content_hash=chunk.chunk_hash AND blob.artifact_kind='projectionChunk'
    WHERE (projection.tenant_id,projection.environment_id,projection.release_id)=(t,e,r)
    AND projection.projection_family_id='northstar.compiler:projection-family.storage-target' OFFSET 0) piece
    WHERE stock IS NOT NULL
$$;
REVOKE ALL ON FUNCTION north_star_internal.inventory_stock_operations(uuid,uuid,uuid) FROM PUBLIC;

-- 0301 whole: who may press.
CREATE OR REPLACE FUNCTION north_star_internal.inventory_press_route(op text, c uuid, r uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id(); route jsonb; BEGIN
  SELECT v INTO route FROM platform.active_release_pointers p
    CROSS JOIN LATERAL jsonb_array_elements(north_star_internal.inventory_stock_operations(t,e,p.release_id)) v
    WHERE (p.tenant_id,p.environment_id,p.release_id)=(t,e,r) AND v->>'operationId'=op AND (v#>>'{block,costing}'='movingAverage'
     OR (v#>>'{block,bindingVersion}' IN ('documentStock/v5','documentStock/v9') AND v#>>'{block,costing}'='actual' AND v#>>'{block,effect}'='receive')
     OR (v#>>'{block,bindingVersion}'='documentStock/v8' AND v#>>'{block,costing}'='actual' AND v#>>'{block,effect}' IN ('sendBack','takeBack')));
  IF route IS NULL OR EXISTS (SELECT FROM jsonb_array_elements(route->'reads') need
    WHERE NOT north_star_internal.stock_read_held(c,need,route#>>'{block,effect}')) THEN RETURN NULL; END IF;
  RETURN route; END $function$;

-- 0288 whole: who may read a cost.
CREATE OR REPLACE FUNCTION north_star_internal.inventory_valued_route(op text, c uuid, r uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id(); route jsonb; BEGIN
  SELECT v INTO route FROM platform.active_release_pointers p
    CROSS JOIN LATERAL jsonb_array_elements(north_star_internal.inventory_stock_operations(t,e,p.release_id)) v
    WHERE (p.tenant_id,p.environment_id,p.release_id)=(t,e,r) AND v->>'operationId'=op AND (v#>>'{block,costing}'='movingAverage'
     OR (v#>>'{block,bindingVersion}' IN ('documentStock/v5','documentStock/v9') AND v#>>'{block,costing}'='actual' AND v#>>'{block,effect}'='receive')
     OR (v#>>'{block,bindingVersion}'='documentStock/v8' AND v#>>'{block,costing}'='actual' AND v#>>'{block,effect}' IN ('sendBack','takeBack')));
  IF route IS NULL OR EXISTS (SELECT FROM jsonb_array_elements(route->'reads') need WHERE NOT EXISTS (
    SELECT FROM platform.current_policy_memberships member JOIN platform.current_policy_roles role USING (tenant_id,environment_id,role_id)
    JOIN platform.current_policy_permission_grants g USING (tenant_id,environment_id,role_id)
    WHERE (member.tenant_id,member.environment_id,member.principal_id)=(t,e,nullif(current_setting('north_star.principal_id',true),'')::uuid)
    AND (member.legal_entity_id IS NULL OR member.legal_entity_id=c) AND member.revoked_at IS NULL AND role.revoked_at IS NULL
    AND g.revoked_at IS NULL AND (g.permission_id,g.resource_id)=(need->>'permissionId',need->>'resourceId'))) THEN RETURN NULL; END IF;
  RETURN route; END $function$;

-- 0301 whole: what an issue, an arrival or a send back moved.
CREATE OR REPLACE FUNCTION north_star_internal.inventory_return_basis(op text, c uuid, record uuid, return_record uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  operations jsonb; route jsonb; issue jsonb; basis jsonb; BEGIN
  SELECT north_star_internal.inventory_stock_operations(t,e,release_id) INTO operations FROM platform.active_release_pointers
    WHERE (tenant_id,environment_id)=(t,e);
  SELECT v INTO route FROM jsonb_array_elements(operations) v WHERE v->>'operationId'=op
    AND v#>>'{block,effect}' IN ('return','sendBack','takeBack');
  SELECT v INTO issue FROM jsonb_array_elements(operations) v
    WHERE CASE route#>>'{block,effect}'
      WHEN 'sendBack' THEN v->>'operationId'=route#>>'{block,receiveOperation}' AND v#>>'{block,bindingVersion}' IN ('documentStock/v5','documentStock/v9')
      WHEN 'takeBack' THEN v->>'operationId'=route#>>'{block,sendBackOperation}' AND v#>>'{block,effect}'='sendBack'
      ELSE v->>'operationId'=route#>>'{block,issueOperation}' AND v#>>'{block,effect}'='issue' END;
  IF issue IS NULL OR EXISTS (SELECT FROM jsonb_array_elements(route->'reads') need
    WHERE NOT north_star_internal.stock_read_held(c,need,route#>>'{block,effect}')) THEN RETURN NULL; END IF;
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
  RETURN basis; END $function$;

-- 4. 0299 whole, its three excuses in another order. It is asked for every
--    movement of a document, and each excuse unpacks the design. The document's own
--    evidence is asked first, since that is what nearly every movement has; "it
--    moves nothing" is asked last. None of them writes or refuses by itself, and
--    one that holds is enough, so the order changes no answer.
CREATE OR REPLACE FUNCTION north_star_internal.stock_movement_complete()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE t uuid:=NEW.tenant_id; e uuid:=NEW.environment_id; c uuid:=NEW.legal_entity_id; BEGIN
  PERFORM FROM platform.ledger_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c) FOR SHARE;
  IF NOT FOUND THEN PERFORM north_star_internal.ledger_require_writer(); END IF;
  PERFORM pg_advisory_xact_lock_shared(north_star_internal.stock_cutover_key(t,e,c));
  IF EXISTS (SELECT FROM platform.stock_accounting_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c))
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
          OR (m.effect IN ('receipt','shipment','count','correction','adjustment') AND m.disposition='complete' AND o.disposition IN ('posted','held','zeroValue')
            AND m.movement_id=ANY(o.movement_ids)
            AND (SELECT count(*) FROM platform.inventory_cost_components k WHERE
              (k.tenant_id,k.environment_id,k.company_id,k.movement_id,k.currency)=(t,e,c,m.movement_id,o.currency_code))=1)))
    AND NOT EXISTS (SELECT FROM platform.active_release_pointers p
      CROSS JOIN LATERAL jsonb_array_elements(north_star_internal.ledger_release_projection(p.release_id,
        'northstar.compiler:projection-family.storage-target')->'entities') ent
      WHERE (p.tenant_id,p.environment_id)=(t,e) AND ent ? 'factStorage'
        AND to_regclass(format('north_star_module.%I',ent->>'physicalTableName'))=coalesce(pg_partition_root(TG_RELID),TG_RELID)
        AND (to_jsonb(NEW)->>(ent#>>'{factStorage,fieldColumns,quantityDelta}'))::numeric=0)
    THEN RAISE EXCEPTION 'stockAccounting.incomplete'; END IF;
  PERFORM north_star_internal.booking_stock_keep(to_jsonb(NEW),coalesce(pg_partition_root(TG_RELID),TG_RELID));
  RETURN NULL; END $function$;
