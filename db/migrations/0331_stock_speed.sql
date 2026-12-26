-- STOCK-SPEED-1: every stock step is fast. The same answers, refusals, locks and
-- rights as before; nothing is kept between two statements, so nothing can go
-- stale. What was slow, with its numbers: docs/execution/packets/STOCK-SPEED-1.md.
-- The largest cause, a guard that asked a function again for each right in the
-- store, is repaired in 0311 (stock_read_held).
--
-- 1. The design was unpacked twice for each reading, once to see which piece it is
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

-- 2. The routes below need only the stock actions, a fiftieth of the design. They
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

-- 3. 0299 whole, its three excuses in another order. It is asked for every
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

-- 4. 0311 whole: goods that went straight to a customer take the cents of their
--    own arrival. The five tables were joined in the order PostgreSQL thought
--    best, and in a new company, whose tables it has not counted yet, that was
--    every cost beside every other: 1,151 ms for ten lines after 160 movements,
--    1 ms when counted. Now a line finds its movement, that finds its arrival, and
--    each finds its cost, by their keys; OFFSET 0 holds that order.
CREATE OR REPLACE FUNCTION north_star_internal.stock_ship_relief(t uuid, e uuid, c uuid, tx uuid) RETURNS text
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE named bigint; lines bigint; cur text; paired bigint; BEGIN
  IF t IS DISTINCT FROM north_star_internal.trusted_tenant_id() OR e IS DISTINCT FROM north_star_internal.trusted_environment_id()
    THEN RAISE EXCEPTION 'stockAccounting.costHoldRefused'; END IF;
  -- The lines the person confirmed; the kernel compared them with the stored slip (0099).
  SELECT count(*) FILTER (WHERE l ? 'deliveredWith'), count(*) INTO named, lines
    FROM platform.inventory_document_grants g CROSS JOIN LATERAL jsonb_array_elements(g.reviewed->'lines') l
    WHERE (g.tenant_id, g.environment_id, g.company_id, g.transaction_id) = (t, e, c, tx) AND NOT g.reviewed ? 'originalTransaction';
  IF coalesce(named, 0) = 0 THEN RETURN north_star_internal.stock_ship_relief_average(t, e, c, tx); END IF;
  SELECT count(DISTINCT o.movement_id), min(k.currency) INTO paired, cur
    FROM platform.inventory_document_grants g CROSS JOIN LATERAL jsonb_array_elements(g.reviewed->'lines') l
    CROSS JOIN LATERAL (SELECT m.* FROM platform.inventory_movement_facts m
      WHERE (m.tenant_id, m.environment_id, m.company_id, m.transaction_id, m.source_line_id) = (t, e, c, tx, (l->>'id')::uuid)
        AND m.effect = 'issue' AND m.disposition = 'complete' OFFSET 0) m
    CROSS JOIN LATERAL (SELECT o.movement_id FROM platform.inventory_movement_facts o
      WHERE (o.tenant_id, o.environment_id, o.company_id, o.source_line_id) = (t, e, c, (l->>'deliveredWith')::uuid)
        AND o.effect = 'receive' AND o.reversal_of_movement_id IS NULL
        AND o.xmin = pg_current_xact_id()::xid AND o.disposition = 'complete'
        AND (o.item_id, o.location_id, o.base_unit_id, o.quantity_delta, o.effective_at) =
          (m.item_id, m.location_id, m.base_unit_id, -m.quantity_delta, m.effective_at) AND o.recorded_at < m.recorded_at OFFSET 0) o
    CROSS JOIN LATERAL (SELECT k.* FROM platform.inventory_cost_components k
      WHERE (k.tenant_id, k.environment_id, k.company_id, k.movement_id) = (t, e, c, m.movement_id) OFFSET 0) k
    CROSS JOIN LATERAL (SELECT FROM platform.inventory_cost_components b
      WHERE (b.tenant_id, b.environment_id, b.company_id, b.movement_id, b.currency) = (t, e, c, o.movement_id, k.currency)
        AND (b.minor_scale, b.minor_delta, b.unit_cost) = (k.minor_scale, -k.minor_delta, k.unit_cost) OFFSET 0) b
    WHERE (g.tenant_id, g.environment_id, g.company_id, g.transaction_id) = (t, e, c, tx);
  IF named <> lines OR paired <> lines OR cur IS NULL OR (SELECT count(*) FROM platform.inventory_movement_facts m
      WHERE (m.tenant_id, m.environment_id, m.company_id, m.transaction_id) = (t, e, c, tx)) <> lines
    THEN RAISE EXCEPTION 'stockAccounting.deliveredCost'; END IF;
  RETURN cur; END $$;

-- 5. 0301 whole: the stock book. The frozen cost of each movement the company ever made
--    was put together twice, in functions called for each row. Now once, in the
--    same words as `inventory_frozen_cost` and `inventory_cost_matches`.
CREATE OR REPLACE FUNCTION north_star_internal.inventory_book_history_movements(op text,c uuid,r uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id(); answer jsonb; enrolled boolean; BEGIN
  enrolled:=EXISTS (SELECT FROM platform.stock_accounting_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c));
  IF enrolled AND NOT EXISTS (SELECT FROM platform.stock_document_routes
    WHERE (tenant_id,environment_id,company_id,release_id,operation_id)=(t,e,c,r,op)) THEN RETURN NULL; END IF;
  IF north_star_internal.inventory_press_route(op,c,r) IS NULL THEN RETURN NULL; END IF;
  SELECT CASE WHEN bool_or(CASE WHEN m.effect='receive' THEN
      a.grant_id IS NULL OR a.reviewed->>'effect' IS DISTINCT FROM 'receive' OR a.operation_id<>m.operation_id
      OR a.source_entity_id<>m.source_entity_id OR a.source_record_id<>m.source_record_id
      OR a.source_revision<>m.source_revision OR proof.agrees IS DISTINCT FROM true
    WHEN m.effect IN ('mergeOut','mergeIn') THEN
      a.grant_id IS NULL OR NOT a.reviewed ? 'merge' OR a.operation_id<>m.operation_id OR a.source_entity_id<>m.source_entity_id
      OR a.source_record_id<>m.source_record_id OR a.source_revision<>m.source_revision
      OR proof.agrees IS DISTINCT FROM true
    WHEN m.effect IN ('issue','return') THEN
      a.grant_id IS NULL OR proof.agrees IS DISTINCT FROM true
    WHEN m.effect IN ('transferOut','transferIn') AND a.reviewed ? 'custody' THEN
      a.operation_id<>m.operation_id OR a.source_entity_id<>m.source_entity_id OR a.source_record_id<>m.source_record_id
      OR a.source_revision<>m.source_revision OR m.disposition<>'quantityOnly'
      OR proof.agrees IS DISTINCT FROM true
    ELSE legacy.grant_id IS NULL OR legacy.operation_id<>m.operation_id OR
      (m.disposition<>'quantityOnly' AND NOT (enrolled AND m.disposition='complete'
       AND m.effect IN ('receipt','shipment','count','correction','adjustment') AND EXISTS (
         SELECT FROM platform.stock_accounting_outcomes o JOIN platform.inventory_cost_components k
           ON (k.tenant_id,k.environment_id,k.company_id,k.movement_id,k.currency)=(t,e,c,m.movement_id,o.currency_code)
         WHERE (o.tenant_id,o.environment_id,o.company_id,o.transaction_id)=(t,e,c,m.transaction_id)
           AND m.movement_id=ANY(o.movement_ids)))) END) THEN NULL ELSE
    coalesce(jsonb_object_agg(m.movement_id,CASE WHEN m.disposition='quantityOnly' THEN 'null'::jsonb ELSE proof.frozen END),'{}') END
    INTO answer FROM platform.inventory_movement_facts m LEFT JOIN platform.inventory_document_grants a
    USING (tenant_id,environment_id,company_id,transaction_id) LEFT JOIN platform.inventory_legacy_posts p
    USING (tenant_id,environment_id,company_id,transaction_id) LEFT JOIN platform.inventory_legacy_grants legacy
    ON (legacy.tenant_id,legacy.environment_id,legacy.company_id,legacy.grant_id)=(p.tenant_id,p.environment_id,p.company_id,p.grant_id)
    LEFT JOIN LATERAL (SELECT jsonb_agg(jsonb_build_object('currency',k.currency,'minorScale',k.minor_scale,'minorDelta',k.minor_delta::text,
        'coveredQuantityDelta',k.covered_quantity_delta,'unitCost',k.unit_cost,'valueDelta',k.value_delta) ORDER BY k.currency COLLATE "C") AS components
      FROM platform.inventory_cost_components k WHERE (k.tenant_id,k.environment_id,k.company_id,k.movement_id)=(t,e,c,m.movement_id) OFFSET 0) cost ON true
    CROSS JOIN LATERAL (SELECT jsonb_build_object('disposition',m.disposition,'coverageReason',m.coverage_reason,
        'unvaluedQuantityDelta',m.unvalued_quantity_delta,'components',coalesce(cost.components,'[]')) AS frozen OFFSET 0) once
    CROSS JOIN LATERAL (SELECT once.frozen,m.basis_digest IS NOT DISTINCT FROM (a.reviewed->>'costDigest') AND
        CASE WHEN m.disposition='quantityOnly' THEN a.book_plan IS NULL AND cost.components IS NULL
          ELSE a.book_plan::jsonb->m.source_line_id::text IS NOT DISTINCT FROM once.frozen END AS agrees OFFSET 0) proof
    WHERE (m.tenant_id,m.environment_id,m.company_id)=(t,e,c);
  RETURN CASE WHEN answer IS NOT NULL THEN jsonb_build_object('stockJournal',enrolled,'facts',answer,'minorUnits',
    (SELECT jsonb_object_agg(currency_code,minor_unit) FROM platform.ledger_currencies)) END; END $$;

-- 6. A document's yes is looked up by its stock transaction at every step above;
--    without a key every yes the company ever gave was read.
CREATE INDEX inventory_document_grants_transaction ON platform.inventory_document_grants(tenant_id,environment_id,company_id,transaction_id)
  WHERE transaction_id IS NOT NULL;

-- 7. 0330 whole, with every proof SHOP-RESULT-2 added: the marks a stock entry copies from the issue it puts back. It
--    is asked for each line of the entry. A document that puts nothing back has no
--    row to begin with, but in a company not counted yet PostgreSQL began at the
--    other end: 117 ms for ten lines. As in 4, the order is held.
CREATE OR REPLACE FUNCTION north_star_internal.ledger_mark_copied(company uuid, kind text, provenance jsonb, member jsonb) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE
    WHEN kind = 'recognition' AND provenance->>'sourceTypeId' = 'northstar.ledger:source.recognition_run' THEN
      EXISTS (SELECT FROM platform.ledger_recognition_schedule s
        WHERE (s.tenant_id, s.environment_id, s.company_id) = (north_star_internal.trusted_tenant_id(),
            north_star_internal.trusted_environment_id(), company) AND s.marks @> jsonb_build_array(member))
    WHEN kind = 'posting' AND provenance->>'sourceTypeId' = 'northstar.stock:transaction' THEN
      EXISTS (SELECT FROM platform.inventory_movement_facts back
        CROSS JOIN LATERAL (SELECT issued.transaction_id FROM platform.inventory_movement_facts issued
          WHERE (issued.tenant_id, issued.environment_id, issued.company_id, issued.movement_id)
            = (back.tenant_id, back.environment_id, back.company_id, back.reversal_of_movement_id) OFFSET 0) issued
        CROSS JOIN LATERAL (SELECT o.entry_id FROM platform.stock_accounting_outcomes o
          WHERE (o.tenant_id, o.environment_id, o.company_id, o.transaction_id)
            = (back.tenant_id, back.environment_id, back.company_id, issued.transaction_id) OFFSET 0) o
        LEFT JOIN LATERAL (SELECT r.entry_id FROM platform.stock_accounting_releases r
          WHERE (r.tenant_id, r.environment_id, r.company_id, r.transaction_id)
            = (back.tenant_id, back.environment_id, back.company_id, issued.transaction_id) OFFSET 0) r ON true
        CROSS JOIN LATERAL (SELECT l.dimension_set_id FROM platform.ledger_lines l
          WHERE (l.tenant_id, l.environment_id, l.company_id, l.entry_id)
            = (back.tenant_id, back.environment_id, back.company_id, coalesce(o.entry_id, r.entry_id)) OFFSET 0) l
        CROSS JOIN LATERAL (SELECT FROM platform.ledger_dimension_sets d
          WHERE (d.tenant_id, d.environment_id, d.company_id, d.set_id)
            = (back.tenant_id, back.environment_id, back.company_id, l.dimension_set_id)
            AND d.members @> jsonb_build_array(member) OFFSET 0) d
        WHERE (back.tenant_id, back.environment_id, back.company_id, back.transaction_id, back.effect)
            = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), company,
              (provenance->>'recordId')::uuid, 'return'))
      -- A mark that was fixed when the goods went, for the entry that books them now or later.
      OR EXISTS (SELECT FROM platform.stock_accounting_obligations b CROSS JOIN LATERAL jsonb_each(b.marks) x(movement,own)
        WHERE (b.tenant_id, b.environment_id, b.company_id, b.transaction_id) = (north_star_internal.trusted_tenant_id(),
            north_star_internal.trusted_environment_id(), company, (provenance->>'recordId')::uuid)
          AND x.own @> jsonb_build_array(member))
    -- A cost that moves on: the mark stands on the line it is taken from, on goods it follows, or on the
    -- lines that name the record it was gathered on.
    WHEN kind = 'posting' AND provenance->>'sourceTypeId' = 'northstar.stock:costAddition' THEN
      EXISTS (SELECT FROM platform.stock_cost_claims q
        WHERE (q.tenant_id, q.environment_id, q.company_id, q.claimed_xact) = (north_star_internal.trusted_tenant_id(),
            north_star_internal.trusted_environment_id(), company, pg_current_xact_id()) AND q.taken_from IS NOT NULL AND (
          EXISTS (SELECT FROM platform.ledger_lines l JOIN platform.ledger_dimension_sets d
              ON (d.tenant_id, d.environment_id, d.company_id, d.set_id) = (l.tenant_id, l.environment_id, l.company_id, l.dimension_set_id)
            WHERE (l.tenant_id, l.environment_id, l.company_id, l.entry_id, l.line_number) = (q.tenant_id, q.environment_id, q.company_id,
                (q.taken_from->>'entry')::uuid, (q.taken_from->>'line')::integer) AND d.members @> jsonb_build_array(member))
          OR EXISTS (SELECT FROM jsonb_array_elements_text(q.taken_from->'items') i
            CROSS JOIN LATERAL north_star_internal.stock_cost_items(company, i::uuid) kept(item)
            JOIN platform.inventory_movement_facts m ON (m.tenant_id, m.environment_id, m.company_id, m.item_id) =
              (q.tenant_id, q.environment_id, q.company_id, kept.item)
            WHERE CASE member->>'dimensionId' WHEN 'costObject' THEN m.effect = 'issue' AND (m.cost_object_entity_id, m.cost_object_record_id::text) =
                (member->>'entityId', member->>'recordId')
              ELSE north_star_internal.stock_mark(company, m.movement_id) @> jsonb_build_array(member) END)
          OR EXISTS (SELECT FROM platform.ledger_dimension_sets d JOIN platform.ledger_lines l
              ON (l.tenant_id, l.environment_id, l.company_id, l.dimension_set_id) = (d.tenant_id, d.environment_id, d.company_id, d.set_id)
            WHERE (d.tenant_id, d.environment_id, d.company_id) = (q.tenant_id, q.environment_id, q.company_id)
              AND d.members @> jsonb_build_array(q.taken_from->'gathered') AND d.members @> jsonb_build_array(member))))
    -- The price difference of a supplier's credit: the mark stands on goods that went back after their bill. The claim made
    -- for this very entry binds each line with its mark; the live release may no longer know the kind.
    WHEN kind = 'posting' AND provenance->>'reasonCode' = 'openItem.issue' THEN
      EXISTS (SELECT FROM platform.supplier_credit_claims q WHERE (q.tenant_id, q.environment_id, q.company_id, q.entity_id, q.record_id,
            q.reason_code, q.claimed_xact) = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), company,
            provenance->>'sourceTypeId', (provenance->>'recordId')::uuid, 'credit.issue', pg_current_xact_id()))
        AND EXISTS (SELECT FROM platform.stock_return_credits_due d JOIN platform.stock_accounting_obligations b
            ON (b.tenant_id, b.environment_id, b.company_id, b.transaction_id) = (d.tenant_id, d.environment_id, d.company_id, d.transaction_id)
          WHERE (d.tenant_id, d.environment_id, d.company_id) = (north_star_internal.trusted_tenant_id(),
              north_star_internal.trusted_environment_id(), company) AND b.marks->d.movement_id::text @> jsonb_build_array(member))
    ELSE false END $$;
