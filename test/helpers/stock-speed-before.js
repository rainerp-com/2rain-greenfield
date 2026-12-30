"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.STOCK_BEFORE = void 0;
/**
 * STOCK-SPEED-1: the functions of a stock press as they stood before 0311 and
 * 0331 made them fast, to the letter (0100, 0288, 0299, 0301, 0311, 0330). Only a test runs
 * them, to ask whether the fast ones still say the same.
 */
exports.STOCK_BEFORE = String.raw `CREATE OR REPLACE FUNCTION north_star_internal.stock_read_held(c uuid,need jsonb,effect text) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS (SELECT FROM platform.current_policy_memberships member
    JOIN platform.current_policy_roles role USING (tenant_id,environment_id,role_id)
    JOIN platform.current_policy_permission_grants g USING (tenant_id,environment_id,role_id)
    WHERE (member.tenant_id,member.environment_id,member.principal_id)=(north_star_internal.trusted_tenant_id(),
        north_star_internal.trusted_environment_id(),nullif(current_setting('north_star.principal_id',true),'')::uuid)
      AND (member.legal_entity_id IS NULL OR member.legal_entity_id=c) AND member.revoked_at IS NULL AND role.revoked_at IS NULL
      AND g.revoked_at IS NULL AND ((g.permission_id,g.resource_id)=(need->>'permissionId',need->>'resourceId')
        OR (need->>'permissionId' IS NOT NULL AND (g.permission_id,g.resource_id)=
          (north_star_internal.staff_record_mark(need->>'resourceId'),need->>'resourceId'))
        OR (effect IN ('issue','return') AND need->>'permissionId' IS NOT NULL
          AND split_part(need->>'resourceId',':entity.',2) IN ('inventory_movement','goods_receipt','goods_receipt_line',
            'vendor_bill','vendor_bill_line','purchase_order','purchase_order_line')
          AND (g.permission_id,g.resource_id)=('northstar.roles:permission.stock_cost_unseen','northstar.roles:scope.stock-cost'))))
$$;
CREATE OR REPLACE FUNCTION north_star_internal.inventory_stock_plan(t uuid,e uuid,r uuid) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT convert_from(blob.canonical_bytes,'UTF8')::jsonb FROM platform.tenant_release_projection_links projection
    JOIN platform.tenant_release_chunk_links chunk USING (tenant_id,environment_id,release_id,projection_instance_id)
    JOIN platform.release_artifact_blobs blob ON blob.content_hash=chunk.chunk_hash AND blob.artifact_kind='projectionChunk'
    WHERE (projection.tenant_id,projection.environment_id,projection.release_id)=(t,e,r)
    AND projection.projection_family_id='northstar.compiler:projection-family.storage-target'
    AND convert_from(blob.canonical_bytes,'UTF8')::jsonb ? 'documentStock'
$$;
CREATE OR REPLACE FUNCTION north_star_internal.inventory_press_route(op text, c uuid, r uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id(); route jsonb; BEGIN
  SELECT v INTO route FROM platform.active_release_pointers p
    CROSS JOIN LATERAL jsonb_array_elements(north_star_internal.inventory_stock_plan(t,e,p.release_id)#>'{documentStock,operations}') v
    WHERE (p.tenant_id,p.environment_id,p.release_id)=(t,e,r) AND v->>'operationId'=op AND (v#>>'{block,costing}'='movingAverage'
     OR (v#>>'{block,bindingVersion}' IN ('documentStock/v5','documentStock/v9') AND v#>>'{block,costing}'='actual' AND v#>>'{block,effect}'='receive')
     OR (v#>>'{block,bindingVersion}'='documentStock/v8' AND v#>>'{block,costing}'='actual' AND v#>>'{block,effect}' IN ('sendBack','takeBack')));
  IF route IS NULL OR EXISTS (SELECT FROM jsonb_array_elements(route->'reads') need
    WHERE NOT north_star_internal.stock_read_held(c,need,route#>>'{block,effect}')) THEN RETURN NULL; END IF;
  RETURN route; END $function$;
CREATE OR REPLACE FUNCTION north_star_internal.inventory_valued_route(op text, c uuid, r uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id(); route jsonb; BEGIN
  SELECT v INTO route FROM platform.active_release_pointers p
    CROSS JOIN LATERAL jsonb_array_elements(north_star_internal.inventory_stock_plan(t,e,p.release_id)#>'{documentStock,operations}') v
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
CREATE OR REPLACE FUNCTION north_star_internal.inventory_return_basis(op text, c uuid, record uuid, return_record uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  plan jsonb; route jsonb; issue jsonb; basis jsonb; BEGIN
  SELECT north_star_internal.inventory_stock_plan(t,e,release_id) INTO plan FROM platform.active_release_pointers
    WHERE (tenant_id,environment_id)=(t,e);
  SELECT v INTO route FROM jsonb_array_elements(plan#>'{documentStock,operations}') v WHERE v->>'operationId'=op
    AND v#>>'{block,effect}' IN ('return','sendBack','takeBack');
  SELECT v INTO issue FROM jsonb_array_elements(plan#>'{documentStock,operations}') v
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
    AND NOT EXISTS (SELECT FROM platform.active_release_pointers p
      CROSS JOIN LATERAL jsonb_array_elements(north_star_internal.ledger_release_projection(p.release_id,
        'northstar.compiler:projection-family.storage-target')->'entities') ent
      WHERE (p.tenant_id,p.environment_id)=(t,e) AND ent ? 'factStorage'
        AND to_regclass(format('north_star_module.%I',ent->>'physicalTableName'))=coalesce(pg_partition_root(TG_RELID),TG_RELID)
        AND (to_jsonb(NEW)->>(ent#>>'{factStorage,fieldColumns,quantityDelta}'))::numeric=0)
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
  RETURN NULL; END $function$;CREATE OR REPLACE FUNCTION north_star_internal.stock_ship_relief(t uuid, e uuid, c uuid, tx uuid) RETURNS text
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
    JOIN platform.inventory_movement_facts m ON (m.tenant_id, m.environment_id, m.company_id, m.transaction_id, m.source_line_id) =
      (t, e, c, tx, (l->>'id')::uuid) AND m.effect = 'issue' AND m.disposition = 'complete'
    JOIN platform.inventory_movement_facts o ON (o.tenant_id, o.environment_id, o.company_id, o.source_line_id) =
      (t, e, c, (l->>'deliveredWith')::uuid) AND o.effect = 'receive' AND o.reversal_of_movement_id IS NULL
      AND o.xmin = pg_current_xact_id()::xid AND o.disposition = 'complete'
      AND (o.item_id, o.location_id, o.base_unit_id, o.quantity_delta, o.effective_at) =
        (m.item_id, m.location_id, m.base_unit_id, -m.quantity_delta, m.effective_at) AND o.recorded_at < m.recorded_at
    JOIN platform.inventory_cost_components k ON (k.tenant_id, k.environment_id, k.company_id, k.movement_id) = (t, e, c, m.movement_id)
    JOIN platform.inventory_cost_components b ON (b.tenant_id, b.environment_id, b.company_id, b.movement_id, b.currency) =
      (t, e, c, o.movement_id, k.currency) AND (b.minor_scale, b.minor_delta, b.unit_cost) = (k.minor_scale, -k.minor_delta, k.unit_cost)
    WHERE (g.tenant_id, g.environment_id, g.company_id, g.transaction_id) = (t, e, c, tx);
  IF named <> lines OR paired <> lines OR cur IS NULL OR (SELECT count(*) FROM platform.inventory_movement_facts m
      WHERE (m.tenant_id, m.environment_id, m.company_id, m.transaction_id) = (t, e, c, tx)) <> lines
    THEN RAISE EXCEPTION 'stockAccounting.deliveredCost'; END IF;
  RETURN cur; END $$;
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
       AND m.effect IN ('receipt','shipment','count','correction','adjustment') AND EXISTS (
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

CREATE OR REPLACE FUNCTION north_star_internal.ledger_mark_copied(company uuid, kind text, provenance jsonb, member jsonb) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE
    WHEN kind = 'recognition' AND provenance->>'sourceTypeId' = 'northstar.ledger:source.recognition_run' THEN
      EXISTS (SELECT FROM platform.ledger_recognition_schedule s
        WHERE (s.tenant_id, s.environment_id, s.company_id) = (north_star_internal.trusted_tenant_id(),
            north_star_internal.trusted_environment_id(), company) AND s.marks @> jsonb_build_array(member))
    WHEN kind = 'posting' AND provenance->>'sourceTypeId' = 'northstar.stock:transaction' THEN
      EXISTS (SELECT FROM platform.inventory_movement_facts back
        JOIN platform.inventory_movement_facts issued ON (issued.tenant_id, issued.environment_id, issued.company_id, issued.movement_id)
          = (back.tenant_id, back.environment_id, back.company_id, back.reversal_of_movement_id)
        JOIN platform.stock_accounting_outcomes o ON (o.tenant_id, o.environment_id, o.company_id, o.transaction_id)
          = (issued.tenant_id, issued.environment_id, issued.company_id, issued.transaction_id)
        LEFT JOIN platform.stock_accounting_releases r ON (r.tenant_id, r.environment_id, r.company_id, r.transaction_id)
          = (o.tenant_id, o.environment_id, o.company_id, o.transaction_id)
        JOIN platform.ledger_lines l ON (l.tenant_id, l.environment_id, l.company_id, l.entry_id)
          = (o.tenant_id, o.environment_id, o.company_id, coalesce(o.entry_id, r.entry_id))
        JOIN platform.ledger_dimension_sets d ON (d.tenant_id, d.environment_id, d.company_id, d.set_id)
          = (l.tenant_id, l.environment_id, l.company_id, l.dimension_set_id)
        WHERE (back.tenant_id, back.environment_id, back.company_id, back.transaction_id, back.effect)
            = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), company,
              (provenance->>'recordId')::uuid, 'return')
          AND d.members @> jsonb_build_array(member))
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
    ELSE false END $$;`;
