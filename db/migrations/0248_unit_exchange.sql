-- UNIT-EXCHANGE-1: a booked unit is changed for another inside one booking, also
-- when units are stock.
--
-- The booking engine's own `swap` (0059) ends one unit's use and begins the other's
-- at one instant. Before the hand-over it moves no stock. After it, the first unit
-- goes back to where it left from and the second from its place to its out place: two
-- reviewed transfers, with the booking event, in ONE transaction.
--
-- One booking then has several ways out and back, so a transfer is keyed by the LEG of
-- its booking too: `custody.leg` is the revision the booking had once an exchange took
-- the unit out. The unit of the hand-over has none, so every grant written before reads
-- as it did. No table, permission, role, table grant or EXECUTE grant.
DROP INDEX platform.inventory_custody_terminal_source;
CREATE UNIQUE INDEX inventory_custody_terminal_source ON platform.inventory_document_grants
  (tenant_id,environment_id,(reviewed#>>'{custody,bookingId}'),(reviewed#>>'{custody,phase}'),(coalesce(reviewed#>>'{custody,leg}','')))
  WHERE consumed_at IS NOT NULL AND reviewed ? 'custody';

-- A unit of this booking that left as stock and is not back, but for what the request
-- `key` itself moved. The pairing check below lets at most one stand.
CREATE FUNCTION north_star_internal.booking_stock_open(a platform.inventory_document_grants,key text) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT a.consumed_at IS NOT NULL AND a.reviewed#>>'{custody,phase}'='out' AND a.reviewed#>>'{custody,requestKey}' IS DISTINCT FROM key
    AND NOT EXISTS (SELECT FROM platform.inventory_document_grants b WHERE b.consumed_at IS NOT NULL AND b.reviewed ? 'custody'
      AND (b.tenant_id,b.environment_id,b.reviewed#>>'{custody,bookingId}',b.reviewed#>>'{custody,phase}',coalesce(b.reviewed#>>'{custody,leg}',''))=
        (a.tenant_id,a.environment_id,a.reviewed#>>'{custody,bookingId}','back',coalesce(a.reviewed#>>'{custody,leg}',''))
      AND b.reviewed#>>'{custody,requestKey}' IS DISTINCT FROM key)
$$;

-- 0224 whole: what comes back is the unit the booking had before the event, and what
-- goes out carries the leg of that event.
CREATE OR REPLACE FUNCTION north_star_internal.booking_stock_matches(a platform.inventory_document_grants,h platform.booking_history,phase text)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT a.consumed_at IS NOT NULL AND (a.tenant_id,a.environment_id)=(h.tenant_id,h.environment_id)
    AND a.reviewed#>>'{custody,bookingId}'=h.booking_id::text AND a.reviewed#>>'{custody,phase}'=phase
    AND (phase='back' OR (a.reviewed#>>'{custody,leg}') IS NOT DISTINCT FROM CASE WHEN h.before_fact->>'state'='inUse' THEN h.revision::text END)
    AND EXISTS (SELECT FROM platform.booking_receipts b WHERE
      (b.tenant_id,b.environment_id,b.receipt_id)=(h.tenant_id,h.environment_id,h.receipt_id) AND NOT b.system_expiry
      AND (b.request_key::text,b.actor_id,b.release_id)=(a.reviewed#>>'{custody,requestKey}',a.principal_id,a.release_id))
    AND EXISTS (SELECT FROM platform.booking_resources d JOIN platform.booking_owner_cursors o ON o.owner_key=h.owner_key
      WHERE d.resource_key=(CASE WHEN phase='back' THEN h.before_fact ELSE h.after_fact END->>'resource_key')::uuid
      AND (d.entity_id,d.record_id,d.company_id,o.company_id)=(a.source_entity_id,a.source_record_id,a.company_id,a.company_id))
    AND CASE WHEN a.reviewed->>'effectiveAt' IS NOT NULL THEN (a.reviewed->>'effectiveAt')::timestamptz=h.effective_at
      ELSE (SELECT count(*)=2 AND bool_and(m.effective_at=date_trunc('milliseconds',h.effective_at)) FROM platform.inventory_movement_facts m
        WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(a.tenant_id,a.environment_id,a.company_id,a.transaction_id)) END
    AND north_star_internal.booking_stock_link(a.tenant_id,a.environment_id,a.release_id,h.after_fact->>'slot_id')=a.operation_id
$$;

-- A booking of a stock-linked role may not take a unit into use without that unit's
-- `out` transfer, nor let one go that is out without its `back`. An exchange does both.
CREATE OR REPLACE FUNCTION north_star_internal.booking_stock_paired() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE same boolean:=(NEW.after_fact->>'resource_key') IS NOT DISTINCT FROM (NEW.before_fact->>'resource_key');
  was boolean:=(NEW.before_fact->>'state') IS NOT DISTINCT FROM 'inUse'; now_out boolean:=(NEW.after_fact->>'state') IS NOT DISTINCT FROM 'inUse';
  link text; key text; BEGIN
  IF was AND now_out AND same THEN RETURN NULL; END IF;
  SELECT north_star_internal.booking_stock_link(NEW.tenant_id,NEW.environment_id,b.release_id,NEW.after_fact->>'slot_id'),b.request_key::text
    INTO link,key FROM platform.booking_receipts b
    WHERE (b.tenant_id,b.environment_id,b.receipt_id)=(NEW.tenant_id,NEW.environment_id,NEW.receipt_id);
  -- A unit that left before its role was linked to stock has none to bring back.
  IF was AND EXISTS (SELECT FROM platform.inventory_document_grants a WHERE a.consumed_at IS NOT NULL AND a.reviewed ? 'custody'
      AND (a.tenant_id,a.environment_id,a.reviewed#>>'{custody,bookingId}')=(NEW.tenant_id,NEW.environment_id,NEW.booking_id::text)
      AND north_star_internal.booking_stock_open(a,key)) THEN
    -- The unit left as stock and this release no longer links its role: say that,
    -- not "use Return", which is what the person did.
    IF link IS NULL THEN RAISE EXCEPTION 'booking.stockLinkRemoved'; END IF;
    IF NOT EXISTS (SELECT FROM platform.inventory_document_grants a WHERE a.consumed_at IS NOT NULL AND a.reviewed ? 'custody'
      AND (a.tenant_id,a.environment_id,a.reviewed#>>'{custody,bookingId}',a.reviewed#>>'{custody,phase}')=
        (NEW.tenant_id,NEW.environment_id,NEW.booking_id::text,'back')
      AND north_star_internal.booking_stock_matches(a,NEW,'back')) THEN RAISE EXCEPTION 'booking.stockTransferRequired'; END IF; END IF;
  IF now_out AND link IS NOT NULL AND NOT EXISTS (SELECT FROM platform.inventory_document_grants a WHERE a.consumed_at IS NOT NULL AND a.reviewed ? 'custody'
    AND (a.tenant_id,a.environment_id,a.reviewed#>>'{custody,bookingId}',a.reviewed#>>'{custody,phase}')=
      (NEW.tenant_id,NEW.environment_id,NEW.booking_id::text,'out')
    AND north_star_internal.booking_stock_matches(a,NEW,'out')) THEN RAISE EXCEPTION 'booking.stockTransferRequired'; END IF;
  RETURN NULL; END $$;

-- 0221 whole, with the leg: a unit comes back on the leg it went out on.
CREATE OR REPLACE FUNCTION north_star_internal.inventory_custody_movements(a platform.inventory_document_grants,plan jsonb,route jsonb,tx uuid,facts jsonb)
RETURNS boolean LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE movement jsonb; cols jsonb; line jsonb:=a.reviewed#>'{lines,0}'; q numeric; matched bigint; stored bigint; BEGIN
  q:=(line->>'quantity')::numeric;
  IF route#>>'{block,bindingVersion}' IS DISTINCT FROM 'documentStock/v6' OR route#>>'{block,costing}' IS DISTINCT FROM 'quantityOnly'
    OR a.reviewed ?| ARRAY['costDigest','figuresDigest','stockJournal','originalTransaction','originalRecord','effect'] OR a.book_plan IS NOT NULL
    OR jsonb_array_length(a.reviewed->'lines')<>1 OR jsonb_array_length(facts)<>2 OR q IS DISTINCT FROM 1
    OR (line->>'id')::uuid IS DISTINCT FROM a.source_record_id OR a.reviewed->>'lineEntity' IS DISTINCT FROM a.source_entity_id
    OR (a.reviewed#>>'{custody,phase}') IS NULL OR a.reviewed#>>'{custody,phase}' NOT IN ('out','back')
    OR (a.reviewed#>>'{custody,bookingId}') IS NULL OR line->>'fromLocationId' IS NULL OR line->>'toLocationId' IS NULL
    OR line->>'fromLocationId'=line->>'toLocationId'
    OR (a.reviewed->'custody' ? 'leg' AND jsonb_typeof(a.reviewed#>'{custody,leg}') IS DISTINCT FROM 'number')
    OR EXISTS (SELECT FROM jsonb_array_elements(facts) x WHERE coalesce(x->>'cost_plan',x->>'basis_digest') IS NOT NULL
      OR x->>'reversal_of_movement_id' IS NOT NULL OR x->>'cost_object_record_id' IS NOT NULL)
    THEN RETURN false; END IF;
  IF a.reviewed#>>'{custody,phase}'='back' AND (SELECT count(*) FROM platform.inventory_document_grants sent
      JOIN platform.inventory_movement_facts m USING (tenant_id,environment_id,company_id,transaction_id)
      WHERE sent.consumed_at IS NOT NULL AND sent.reviewed ? 'custody'
        AND (sent.tenant_id,sent.environment_id,sent.reviewed#>>'{custody,bookingId}',sent.reviewed#>>'{custody,phase}')=
          (a.tenant_id,a.environment_id,a.reviewed#>>'{custody,bookingId}','out')
        AND (sent.reviewed#>>'{custody,leg}') IS NOT DISTINCT FROM (a.reviewed#>>'{custody,leg}')
        AND (sent.company_id,sent.source_entity_id,sent.source_record_id)=(a.company_id,a.source_entity_id,a.source_record_id)
        AND (m.item_id::text,m.base_unit_id,abs(m.quantity_delta))=(line->>'itemId',line->>'unitId',q)
        AND m.location_id::text=CASE m.effect WHEN 'transferIn' THEN line->>'fromLocationId' WHEN 'transferOut' THEN line->>'toLocationId' END)<>2
    THEN RETURN false; END IF;
  SELECT ent INTO STRICT movement FROM jsonb_array_elements(plan->'entities') ent WHERE ent->>'entityId'=plan#>>'{documentStock,members,movementEntity}';
  cols:=movement#>'{factStorage,fieldColumns}';
  EXECUTE format('SELECT count(DISTINCT m.record_id) FROM north_star_module.%I m
    JOIN jsonb_to_recordset($1) x(movement_id uuid,source_line_id uuid,source_line_entity_id text,item_id uuid,location_id uuid,
      base_unit_id text,quantity_delta numeric,effective_at timestamptz,recorded_at timestamptz,business_day date)
      ON m.record_id=x.movement_id AND m.business_period=x.business_day
    JOIN (VALUES (''1:out'',$2->>''fromLocationId'',-$3),(''1:in'',$2->>''toLocationId'',$3)) side(line,location,delta)
      ON m.%I::text=side.line
    WHERE (m.tenant_id,m.environment_id,m.legal_entity_id)=($4,$5,$6) AND m.archived_at IS NULL
      AND m.%I=''documentStock'' AND m.%I::text=$7 AND m.%I=$8 AND m.%I=$9
      AND (m.%I::text,m.%I::text,m.%I,m.%I)=($2->>''itemId'',side.location,$2->>''unitId'',side.delta)
      AND (x.item_id::text,x.location_id::text,x.base_unit_id,x.quantity_delta)=($2->>''itemId'',side.location,$2->>''unitId'',side.delta)
      AND x.source_line_id=$10 AND x.source_line_entity_id=$11
      AND m.%I=x.recorded_at AND m.%I=x.effective_at AND x.effective_at=coalesce($12,x.recorded_at)',
    movement->>'physicalTableName',cols->>'sourceLine',cols->>'sourceType',cols->>'sourceId',cols->>'sourceRevision',cols->>'postingRole',
    cols->>'itemId',cols->>'locationId',cols->>'unitId',cols->>'quantityDelta',cols->>'recordedAt',
    movement#>>'{factStorage,businessPeriod,effectiveAtColumn}')
    INTO matched USING facts,line,q,a.tenant_id,a.environment_id,a.company_id,tx::text,a.source_revision,
      plan#>>'{documentStock,members,movement,transfer}',a.source_record_id,a.source_entity_id,(a.reviewed->>'effectiveAt')::timestamptz;
  EXECUTE format('SELECT count(*) FROM north_star_module.%I WHERE (tenant_id,environment_id,legal_entity_id)=($1,$2,$3)
      AND %I=''documentStock'' AND %I::text=$4 AND archived_at IS NULL',movement->>'physicalTableName',cols->>'sourceType',cols->>'sourceId')
    INTO stored USING a.tenant_id,a.environment_id,a.company_id,tx::text;
  RETURN matched=2 AND stored=2; END $$;

-- 0221 whole: the booking event of a transfer may be an exchange.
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
    AND d.record_type=NEW.source_entity_id AND d.record_id=NEW.source_record_id::text AND d.revision=NEW.source_revision+CASE WHEN NEW.reviewed ? 'custody' THEN 0 ELSE 1 END
    AND CASE WHEN NEW.reviewed ? 'custody' THEN EXISTS (SELECT FROM platform.booking_history h WHERE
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

-- 0221 whole: a role that moves stock may exchange its unit when its exchange moves
-- stock too, and both items are locked with the endpoints, in their order.
CREATE OR REPLACE FUNCTION north_star_internal.booking_apply(r uuid, expected_fence bigint, action text, key uuid, input jsonb, actor jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
 SET "TimeZone" TO 'UTC'
AS $function$
DECLARE
  t uuid := north_star_internal.trusted_tenant_id();
  e uuid := north_star_internal.trusted_environment_id();
  principal uuid := nullif(current_setting('north_star.principal_id',true),'')::uuid;
  op jsonb; released_binding jsonb; storage jsonb; command text; calendar jsonb;
  target uuid := (input->>'resourceId')::uuid; owner_id uuid := (input->>'recordId')::uuid;
  target_company uuid; owner_company uuid; diary platform.booking_resources; owner_row platform.booking_owner_cursors;
  prior_receipt platform.booking_receipts; prior_fact platform.booking_commitments; fact platform.booking_commitments;
  decision timestamptz; amount numeric; term record; capacity platform.booking_pool_capacity;
  receipt uuid := gen_random_uuid(); result jsonb; expected_rev integer := (input->>'expectedRevision')::integer;
  latest integer; policy_version text; owner_table text; owner_revision bigint; approval platform.booking_approval_grants;
  dest platform.booking_resources; keys uuid[]; endpoint_keys uuid[]; imported_target uuid; locked_diary platform.booking_resources; effective timestamptz;
  classes uuid[]; blocked_units uuid[]; named_keys uuid[]; class_focus tstzrange; class_before jsonb; places integer; BEGIN
  IF current_setting('transaction_isolation') <> 'read committed' THEN RAISE EXCEPTION 'booking.requiresReadCommitted'; END IF;
  IF principal IS NULL OR (actor->'executionPrincipal'->>'principalId')::uuid IS DISTINCT FROM principal
    OR (actor->>'requestId')::uuid IS DISTINCT FROM nullif(current_setting('north_star.request_id',true),'')::uuid
    OR key IS NULL THEN RAISE EXCEPTION 'booking.endpointUnavailable'; END IF;
  PERFORM 1 FROM platform.active_release_pointers WHERE (tenant_id,environment_id,release_id,fence)=(t,e,r,expected_fence) FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'booking.staleRelease'; END IF;
  SELECT value INTO STRICT op FROM jsonb_array_elements(north_star_internal.booking_projection(t,e,r,'operationCatalogPayload')->'operations')
    WHERE value->>'operationId'=action AND value->>'lifecycle'='active' AND
      value->'effect'->'capability'->>'targetId'='northstar.booking:capability.commitments';
  released_binding := op->'booking'; command := released_binding->>'operation';
  IF released_binding->>'bindingVersion' IN ('booking.kit/v1','booking.exactSet/v1') THEN
    IF (command<>'hold' OR released_binding->>'bindingVersion'='booking.exactSet/v1') AND op->>'confirmation' IS DISTINCT FROM 'humanRequired' THEN RAISE EXCEPTION 'booking.unsupportedBinding'; END IF;
    RETURN north_star_internal.booking_apply_kit(t,e,r,expected_fence,op,key,input,actor); END IF;
  -- G19: assignment, release, membership and outage commands on a class.
  IF released_binding->>'bindingVersion'='booking.class/v1' THEN
    IF op->>'confirmation' IS DISTINCT FROM 'humanRequired' THEN RAISE EXCEPTION 'booking.unsupportedBinding'; END IF;
    RETURN north_star_internal.booking_apply_class(t,e,r,expected_fence,op,key,input,actor); END IF;
  IF released_binding->>'kind' IS NULL OR released_binding->>'kind' NOT IN ('pool','unit','class') OR command IS NULL OR
    (CASE released_binding->>'bindingVersion'
      WHEN 'booking.commitment/v1' THEN command NOT IN ('hold','confirm','cancel','changeInterval','setCapacity')
      WHEN 'booking.fulfilment/v1' THEN command NOT IN ('start','return','pause','resume','changeQuantity','noShow','swap','correctActuals','recordExisting')
      ELSE true END) OR (command<>'hold' AND op->>'confirmation' IS DISTINCT FROM 'humanRequired')
    THEN RAISE EXCEPTION 'booking.unsupportedBinding'; END IF;
  IF command IN ('swap','changeQuantity','correctActuals','recordExisting')
    AND north_star_internal.booking_stock_link(t,e,r,released_binding->>'slotId') IS NOT NULL
    AND NOT (command='swap' AND released_binding ? 'stock') THEN RAISE EXCEPTION 'booking.stockLinkedRole'; END IF;
  storage := north_star_internal.booking_projection(t,e,r,'storageTargetPayload');
  -- Discovery reads identities only. Recheck the endpoints, including parents, under locks below.
  IF command NOT IN ('hold','setCapacity','recordExisting') THEN
    SELECT d.record_id INTO STRICT target FROM platform.booking_commitments f
      JOIN platform.booking_resources d USING (tenant_id,environment_id,resource_key)
      JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key)
      WHERE (f.tenant_id,f.environment_id,f.booking_id)=(t,e,(input->>'bookingId')::uuid)
        AND o.record_id=owner_id AND o.entity_id=released_binding->>'ownerEntity' AND f.slot_id=released_binding->>'slotId'
        AND d.entity_id=released_binding->>'resourceEntity'; END IF;
  IF command='recordExisting' THEN
    IF jsonb_typeof(input->'actuals') IS DISTINCT FROM 'array' OR jsonb_array_length(input->'actuals')>128 THEN RAISE EXCEPTION 'booking.invalidImport'; END IF;
    FOR imported_target IN SELECT target UNION SELECT (value->>'resourceId')::uuid FROM jsonb_array_elements(input->'actuals')
      WHERE value ? 'resourceId' ORDER BY 1 LOOP
      locked_diary:=north_star_internal.booking_register_resource(t,e,storage,released_binding,imported_target);
      keys:=array_append(keys,locked_diary.resource_key); END LOOP; END IF;
  diary:=north_star_internal.booking_register_resource(t,e,storage,released_binding,target);
  IF command='swap' THEN
    dest:=north_star_internal.booking_register_resource(t,e,storage,released_binding,(input->>'replacementResourceId')::uuid);
  ELSIF command='correctActuals' THEN
    SELECT d.* INTO dest FROM platform.booking_use_revisions u JOIN platform.booking_resources d ON d.resource_key=u.resource_key
      WHERE (u.tenant_id,u.environment_id,u.booking_id,u.evidence_id,u.revision)=
        (t,e,(input->>'bookingId')::uuid,(input->>'evidenceId')::uuid,(input->>'evidenceRevision')::integer); END IF;
  keys:=array_remove(keys||ARRAY[diary.resource_key,dest.resource_key],NULL);
  endpoint_keys:=keys; keys:=north_star_internal.booking_lock_diaries(keys);
  PERFORM pg_advisory_xact_lock(hashtextextended(t::text||e::text||key::text,0));
  -- The locked class diary stabilizes its named pins. Lock their module rows
  -- together with the existing endpoints in one canonical order.
  named_keys:=endpoint_keys;
  IF diary.kind='class' AND command IN ('confirm','changeInterval','start') THEN
    named_keys:=named_keys||ARRAY(SELECT p.resource_key FROM platform.booking_commitments p
      JOIN platform.booking_commitments c ON c.booking_id=p.parent_id
      WHERE c.resource_key=diary.resource_key AND c.booking_id=(input->>'bookingId')::uuid AND p.state<>'cancelled'); END IF;
  IF command IN ('start','return','swap') AND released_binding ? 'stock' THEN
    PERFORM north_star_internal.booking_lock_kit_endpoints(t,e,storage,(SELECT jsonb_agg(jsonb_build_object('binding',released_binding,
      'member',jsonb_build_object('recordId',owner_id),'target',unit.id)||coalesce((SELECT jsonb_build_object('stockItem',jsonb_build_object(
        'entity',(SELECT rel->>'targetEntityId' FROM jsonb_array_elements(north_star_internal.inventory_stock_plan(t,e,r)#>'{documentStock,operations}') v
          JOIN jsonb_array_elements(storage->'relations') rel ON rel->>'relationId'=v#>>'{block,roles,item}'
          WHERE v->>'operationId'=released_binding#>>'{stock,operationId}'),'id',g.reviewed#>>'{lines,0,itemId}'))
      FROM platform.inventory_document_grants g WHERE g.reviewed ? 'custody' AND (g.tenant_id,g.environment_id,g.principal_id,g.operation_id,
        g.reviewed#>>'{custody,requestKey}')=(t,e,principal,released_binding#>>'{stock,operationId}',key::text) AND g.source_record_id=unit.id ORDER BY g.attested_at DESC LIMIT 1),'{}'))
      FROM unnest(array_remove(ARRAY[target,CASE WHEN command='swap' THEN (input->>'replacementResourceId')::uuid END],NULL)) unit(id)));
  ELSIF cardinality(named_keys)=1 THEN
    PERFORM north_star_internal.booking_lock_endpoints(t,e,storage,released_binding->>'ownerEntity',owner_id,released_binding->>'resourceEntity',target);
  ELSE PERFORM north_star_internal.booking_lock_resource_endpoints(t,e,storage,released_binding->>'ownerEntity',owner_id,named_keys); END IF;
  owner_company := north_star_internal.booking_endpoint(t,e,storage,released_binding->>'ownerEntity',owner_id,false);
  target_company := north_star_internal.booking_endpoint(t,e,storage,released_binding->>'resourceEntity',target,false);
  IF (diary.kind,diary.unit,diary.quantity_scale) IS DISTINCT FROM (released_binding->>'kind',released_binding->>'unit',(released_binding->>'scale')::integer)
    OR target_company IS DISTINCT FROM diary.company_id OR (target_company IS NOT NULL AND target_company IS DISTINCT FROM owner_company)
    THEN RAISE EXCEPTION 'booking.endpointUnavailable'; END IF;
  policy_version := platform.lock_current_policy_epoch(t,e)::text;
  IF actor->>'policyVersion' IS DISTINCT FROM 'northstar.current-policy/'||policy_version THEN RAISE EXCEPTION 'booking.stalePolicy'; END IF;
  PERFORM north_star_internal.booking_require_permission(t,e,principal,owner_company,op->>'permissionId',released_binding->>'ownerEntity',coalesce(op->'excludedRoleKeys','[]'));
  PERFORM north_star_internal.booking_require_permission(t,e,principal,owner_company,released_binding->>'ownerReadPermission',released_binding->>'ownerEntity');
  PERFORM north_star_internal.booking_require_permission(t,e,principal,target_company,released_binding->>'resourceReadPermission',diary.entity_id);
  IF command IN ('correctActuals','recordExisting') THEN
    PERFORM north_star_internal.booking_require_permission(t,e,principal,owner_company,released_binding->>'stewardPermission',released_binding->>'ownerEntity'); END IF;
  FOR locked_diary IN SELECT * FROM platform.booking_resources WHERE resource_key=ANY(endpoint_keys) AND resource_key<>diary.resource_key LOOP
    target_company:=north_star_internal.booking_endpoint(t,e,storage,locked_diary.entity_id,locked_diary.record_id,false);
    IF (locked_diary.kind,locked_diary.unit,locked_diary.quantity_scale) IS DISTINCT FROM (diary.kind,diary.unit,diary.quantity_scale)
      OR target_company IS DISTINCT FROM locked_diary.company_id OR (target_company IS NOT NULL AND target_company IS DISTINCT FROM owner_company)
      THEN RAISE EXCEPTION 'booking.endpointUnavailable'; END IF;
    PERFORM north_star_internal.booking_require_permission(t,e,principal,target_company,released_binding->>'resourceReadPermission',locked_diary.entity_id); END LOOP;
  IF command='setCapacity' AND (owner_id<>target OR released_binding->>'ownerEntity'<>diary.entity_id OR diary.kind<>'pool') THEN RAISE EXCEPTION 'booking.invalidCapacity'; END IF;
  IF op->>'confirmation'='humanRequired' OR actor->>'channel'='WORKFLOW' THEN
    SELECT g.* INTO approval FROM platform.booking_approval_grants g
      WHERE g.grant_id=(actor->>'approvalGrantId')::uuid
        AND (g.tenant_id,g.environment_id,g.principal_id,g.release_id,g.fence,g.operation_id,g.request_key,g.input,g.channel)
          =(t,e,principal,r,expected_fence,action,key,booking_apply.input,actor->>'channel') FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'booking.approvalRequired'; END IF;
    actor := actor || jsonb_build_object('approvingHumanId',approval.human_id); END IF;
  SELECT * INTO prior_receipt FROM platform.booking_receipts WHERE NOT system_expiry AND (tenant_id,environment_id,request_key)=(t,e,key);
  IF FOUND THEN
    IF (prior_receipt.actor_id,prior_receipt.operation_id,prior_receipt.input,prior_receipt.release_id)
      IS DISTINCT FROM (principal,action,input,r) THEN RAISE EXCEPTION 'booking.requestKeyConflict'; END IF;
    RETURN prior_receipt.result; END IF;
  IF approval.consumed THEN RAISE EXCEPTION 'booking.approvalSpent'; END IF;
  IF approval.grant_id IS NOT NULL THEN
    UPDATE platform.booking_approval_grants SET consumed=true WHERE grant_id=approval.grant_id; END IF;
  SELECT value->>'physicalTableName' INTO STRICT owner_table FROM jsonb_array_elements(storage->'entities') WHERE value->>'entityId'=released_binding->>'ownerEntity';
  EXECUTE format('SELECT revision FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3',owner_table)
    INTO STRICT owner_revision USING t,e,owner_id;
  IF owner_revision IS DISTINCT FROM (input->>'expectedOwnerRevision')::bigint THEN RAISE EXCEPTION 'booking.staleOwnerRevision'; END IF;
  -- BOOKING-SLOT-UI slice 3: after the receipt replay and the owner revision, the operation's own state limit.
  IF NOT north_star_internal.booking_owner_state_allowed(t,e,storage,released_binding->>'ownerEntity',command,op->'precondition',owner_id)
    THEN RAISE EXCEPTION 'booking.ownerStateNotAllowed'; END IF;
  -- Acquire all affected owner cursor locks in one order, including other companies' due holds.
  IF command<>'setCapacity' THEN
    INSERT INTO platform.booking_owner_cursors (tenant_id,environment_id,entity_id,company_id,record_id)
      VALUES (t,e,released_binding->>'ownerEntity',owner_company,owner_id) ON CONFLICT DO NOTHING;
    SELECT * INTO STRICT owner_row FROM platform.booking_owner_cursors WHERE (tenant_id,environment_id,entity_id,record_id)=(t,e,released_binding->>'ownerEntity',owner_id); END IF;
  PERFORM 1 FROM platform.booking_owner_cursors o WHERE o.owner_key=owner_row.owner_key OR EXISTS
    (SELECT FROM platform.booking_commitments f WHERE f.resource_key=ANY(keys) AND f.state IN ('hold','confirmed') AND f.owner_key=o.owner_key)
    ORDER BY o.owner_key FOR UPDATE;
  SELECT greatest(north_star_internal.booking_now(),max(decision_floor)) INTO decision FROM platform.booking_resources WHERE resource_key=ANY(keys);
  UPDATE platform.booking_resources SET decision_floor=decision WHERE resource_key=ANY(keys);
  FOR locked_diary IN SELECT * FROM platform.booking_resources WHERE resource_key=ANY(keys) ORDER BY resource_key LOOP
    PERFORM north_star_internal.booking_expire(locked_diary.resource_key,decision); END LOOP;
  -- The locked closure names every class whose promises this command can touch.
  classes:=ARRAY(SELECT resource_key FROM platform.booking_resources WHERE resource_key=ANY(keys) AND kind='class' ORDER BY resource_key);
  effective:=decision; BEGIN
  -- Refused decisions after expiry return a typed result, so due history commits even when a confirmation loses.
    IF diary.kind='class' AND command IN ('hold','changeInterval','changeQuantity','start') THEN
      PERFORM north_star_internal.booking_bind_class(t,e,r,diary.resource_key,released_binding); END IF;
    IF diary.kind='class' AND command IN ('swap','recordExisting','correctActuals') THEN RAISE EXCEPTION 'booking.unsupportedForClass'; END IF;
    IF command='recordExisting' THEN
      IF expected_rev IS DISTINCT FROM 0 THEN RAISE EXCEPTION 'booking.staleRevision'; END IF;
      SELECT b.* INTO prior_receipt FROM platform.booking_commitments f JOIN platform.booking_history h USING (tenant_id,environment_id,booking_id)
        JOIN platform.booking_receipts b USING (tenant_id,environment_id,receipt_id)
        WHERE f.owner_key=owner_row.owner_key AND f.slot_id=released_binding->>'slotId' AND f.import_source_key=booking_apply.input->>'sourceKey' AND h.revision=1;
      IF FOUND THEN
        IF (prior_receipt.actor_id,prior_receipt.release_id,prior_receipt.operation_id,prior_receipt.input) IS DISTINCT FROM (principal,r,action,input)
          THEN RAISE EXCEPTION 'booking.sourceConflict'; END IF;
        RETURN prior_receipt.result; END IF; END IF;
    -- A command that adds planned demand to a class or a member compares the class
    -- answer before and after (Q1). Cancel, return, expiry, decrease and shorten do not.
    IF cardinality(classes)>0 AND command IN ('hold','changeInterval','changeQuantity','start','swap','recordExisting') THEN
      IF command IN ('hold','recordExisting') THEN
        SELECT jsonb_build_object('id',tenant_id,'zone',time_zone,'boundary',business_day_boundary) INTO STRICT calendar
          FROM platform.inventory_tenant_calendars WHERE tenant_id=t;
        SELECT occupied INTO class_focus FROM north_star_internal.booking_resolve_window(input->'interval',calendar,
          CASE WHEN command='hold' THEN decision ELSE '-infinity' END,NULL);
        IF command='recordExisting' AND input->>'state'='inUse' THEN class_focus:=tstzrange(lower(class_focus),NULL,'[)'); END IF;
      ELSE
        SELECT * INTO STRICT prior_fact FROM platform.booking_commitments WHERE (tenant_id,environment_id,booking_id,owner_key,resource_key)=
          (t,e,(input->>'bookingId')::uuid,owner_row.owner_key,diary.resource_key);
        class_focus:=prior_fact.occupied_interval;
        IF command='changeInterval' THEN
          SELECT range_merge(class_focus,occupied) INTO class_focus FROM north_star_internal.booking_resolve_window(input->'interval',
            prior_fact.calendar,decision,prior_fact.agreed_interval); END IF;
        IF prior_fact.state='inUse' THEN class_focus:=tstzrange(lower(class_focus),NULL,'[)'); END IF; END IF;
      blocked_units:=north_star_internal.booking_blocked_members(t,e,r,classes);
      class_before:=north_star_internal.booking_class_before(classes,decision,class_focus,blocked_units); END IF;
    IF command='setCapacity' THEN
      amount := (input->>'quantity')::numeric;
      IF amount IS NULL OR amount<0 OR amount>='Infinity' OR trunc(amount,diary.quantity_scale)<>amount OR
        nullif(trim(input->>'reason'),'') IS NULL THEN RAISE EXCEPTION 'booking.invalidCapacity'; END IF;
      SELECT * INTO capacity FROM platform.booking_pool_capacity WHERE resource_key=diary.resource_key AND valid_to IS NULL;
      latest := coalesce(capacity.revision,0);
      IF expected_rev IS DISTINCT FROM latest THEN RAISE EXCEPTION 'booking.staleRevision'; END IF;
      UPDATE platform.booking_pool_capacity SET valid_to=decision WHERE resource_key=diary.resource_key AND valid_to IS NULL;
      INSERT INTO platform.booking_pool_capacity (tenant_id,environment_id,resource_key,revision,valid_from,quantity,receipt_id)
        VALUES (t,e,diary.resource_key,latest+1,decision,amount,receipt);
      PERFORM north_star_internal.booking_check_capacity(diary.resource_key);
      IF capacity.revision IS NOT NULL AND amount<capacity.quantity THEN
        PERFORM north_star_internal.booking_check_remaining(diary,decision,tstzrange(decision,NULL,'[)'));
        IF amount<(SELECT coalesce(sum(out_quantity),0) FROM platform.booking_commitments WHERE resource_key=diary.resource_key AND state='inUse')
          THEN RAISE EXCEPTION 'booking.capacityTaken'; END IF; END IF;
      RETURN north_star_internal.booking_evidence(t,e,r,actor,action,key,input,receipt,diary.resource_key,latest+1,
        to_jsonb(capacity),to_jsonb(amount),decision,'booking.capacityChanged',
        jsonb_build_object('resourceKey',diary.resource_key,'capacityRevision',latest+1,'validFrom',decision,'validTo',null),
        jsonb_build_object('resourceKey',diary.resource_key,'revision',latest+1)); END IF;
    IF command='recordExisting' THEN
      SELECT jsonb_build_object('id',tenant_id,'zone',time_zone,'boundary',business_day_boundary) INTO STRICT calendar
        FROM platform.inventory_tenant_calendars WHERE tenant_id=t;
      fact:=north_star_internal.booking_import(owner_row,diary,released_binding,input,calendar,decision);
    ELSIF command='hold' THEN
      amount := (input->>'quantity')::numeric;
      IF expected_rev IS DISTINCT FROM 0 OR amount IS NULL OR amount<=0 OR amount>='Infinity' OR trunc(amount,diary.quantity_scale)<>amount
        OR (diary.kind='unit' AND amount<>1) THEN RAISE EXCEPTION 'booking.invalidQuantity'; END IF;
      SELECT jsonb_build_object('id',tenant_id,'zone',time_zone,'boundary',business_day_boundary) INTO STRICT calendar
        FROM platform.inventory_tenant_calendars WHERE tenant_id=t;
      SELECT * INTO term FROM north_star_internal.booking_resolve_window(input->'interval',calendar,decision,NULL);
      INSERT INTO platform.booking_commitments (tenant_id,environment_id,owner_key,slot_id,resource_key,kind,assigned_unit_key,
        fulfilment_mode,binding,calendar,entered_interval,agreed_interval,occupied_interval,quantity,unit,state,deadline,revision,short_places)
        VALUES (t,e,owner_row.owner_key,released_binding->>'slotId',diary.resource_key,diary.kind,
          CASE WHEN diary.kind='unit' THEN diary.resource_key END,released_binding->>'fulfilmentMode',released_binding,calendar,input->'interval',
          term.agreed,term.occupied,amount,diary.unit,'hold',least(upper(term.occupied),decision+make_interval(secs=>coalesce((released_binding->>'holdSeconds')::integer,900))),1,
          CASE WHEN diary.kind='class' THEN 0 END)
        RETURNING * INTO STRICT fact;
    ELSE
      SELECT * INTO STRICT prior_fact FROM platform.booking_commitments WHERE (tenant_id,environment_id,booking_id,owner_key,resource_key)=
        (t,e,(input->>'bookingId')::uuid,owner_row.owner_key,diary.resource_key);
      IF prior_fact.group_id IS NOT NULL AND command IN ('confirm','cancel','changeInterval') THEN RAISE EXCEPTION 'booking.groupOperationRequired'; END IF;
      -- A named place belongs to its class claim: only the class commands move it.
      IF prior_fact.parent_id IS NOT NULL THEN RAISE EXCEPTION 'booking.classPlaceOperationRequired'; END IF;
      IF prior_fact.kind='class' THEN
        SELECT count(*) INTO places FROM platform.booking_commitments p
          WHERE (p.tenant_id,p.environment_id,p.parent_id)=(t,e,prior_fact.booking_id) AND p.state<>'cancelled';
        -- Slice 1 hands over named units only, at the decision instant, and takes them back together.
        IF command='start' AND (input->>'effectiveAt' IS NOT NULL OR prior_fact.short_places<>0 OR places<>prior_fact.quantity)
          THEN RAISE EXCEPTION 'booking.classUnassigned'; END IF;
        IF command='return' AND input ? 'returnedQuantity' AND (input->>'returnedQuantity')::numeric IS DISTINCT FROM prior_fact.out_quantity
          THEN RAISE EXCEPTION 'booking.classPartialReturn'; END IF;
        IF command='changeQuantity' THEN
          amount:=(input->>'quantity')::numeric;
          IF amount IS NULL OR amount<=0 OR amount>='Infinity' OR amount<>trunc(amount) THEN RAISE EXCEPTION 'booking.invalidQuantity'; END IF;
          IF amount<places THEN RAISE EXCEPTION 'booking.classPlacesAssigned'; END IF; END IF; END IF;
      IF prior_fact.state IN ('cancelled','completed','noShow','returned') AND command<>'correctActuals'
        AND NOT (prior_fact.state='noShow' AND prior_fact.fulfilment_mode='tracked' AND command='start')
        THEN RAISE EXCEPTION 'booking.closed'; END IF;
      IF expected_rev IS DISTINCT FROM prior_fact.revision THEN RAISE EXCEPTION 'booking.staleRevision'; END IF;
      IF command='confirm' AND prior_fact.state<>'hold' THEN RAISE EXCEPTION 'booking.invalidState'; END IF;
      IF command='confirm' AND prior_fact.kind='class' AND places<prior_fact.quantity THEN
        blocked_units:=north_star_internal.booking_blocked_members(t,e,r,classes);
        PERFORM north_star_internal.booking_check_class_confirm(prior_fact,decision,blocked_units); END IF;
      IF released_binding->>'bindingVersion'='booking.fulfilment/v1' THEN
        effective:=north_star_internal.booking_effective_instant(input->>'effectiveAt',decision,prior_fact.calendar->>'zone',(prior_fact.binding->>'maxBackdateDays')::integer,input->>'reason');
        fact:=north_star_internal.booking_fulfil(prior_fact,diary,dest,command,input,released_binding,decision,effective);
      ELSIF command='changeInterval' THEN
        SELECT * INTO term FROM north_star_internal.booking_resolve_window(input->'interval',prior_fact.calendar,decision,prior_fact.agreed_interval);
        UPDATE platform.booking_commitments SET agreed_interval=term.agreed,occupied_interval=term.occupied,entered_interval=input->'interval',
          deadline=least(deadline,upper(term.occupied)),revision=revision+1 WHERE (tenant_id,environment_id,booking_id)=(t,e,prior_fact.booking_id) RETURNING * INTO STRICT fact;
      ELSE
        IF command='cancel' AND prior_fact.state NOT IN ('hold','confirmed') THEN RAISE EXCEPTION 'booking.invalidState'; END IF;
        UPDATE platform.booking_commitments SET state=CASE WHEN command='confirm' THEN 'confirmed' ELSE 'cancelled' END,
          revision=revision+1 WHERE (tenant_id,environment_id,booking_id)=(t,e,prior_fact.booking_id) RETURNING * INTO STRICT fact; END IF; END IF;
    IF command IN ('hold','changeQuantity','changeInterval','swap','recordExisting') AND upper(fact.occupied_interval)>decision
      AND (CASE WHEN command='swap' THEN dest ELSE diary END).kind<>'class' THEN
      PERFORM north_star_internal.booking_check_remaining(CASE WHEN command='swap' THEN dest ELSE diary END,
        decision,tstzrange(greatest(decision,lower(fact.occupied_interval)),upper(fact.occupied_interval),'[)')); END IF;
    IF diary.kind='pool' THEN PERFORM north_star_internal.booking_check_capacity(diary.resource_key); END IF;
    IF class_before IS NOT NULL THEN PERFORM north_star_internal.booking_class_check(classes,decision,class_focus,blocked_units,class_before); END IF;
    result := north_star_internal.booking_record_change(prior_fact,fact,r,actor,action,key,input,input->>'reason',effective,decision);
    RETURN result;
  EXCEPTION WHEN exclusion_violation THEN IF command='start' THEN RETURN jsonb_build_object('refused','booking.capacityTaken'); END IF; RETURN jsonb_build_object('refused','booking.noLongerAvailable');
    WHEN unique_violation THEN IF SQLERRM LIKE '%booking_open_unit%' THEN RETURN jsonb_build_object('refused','booking.capacityTaken'); END IF; IF SQLERRM LIKE '%booking_live_owner_slot%' THEN RETURN jsonb_build_object('refused','booking.slotOccupied'); ELSE RAISE; END IF;
    WHEN raise_exception THEN IF SQLERRM LIKE 'booking.%' AND SQLERRM <> 'booking.evidenceMismatch' THEN RETURN jsonb_build_object('refused',SQLERRM); ELSE RAISE; END IF; END;
EXCEPTION WHEN no_data_found OR too_many_rows THEN RAISE EXCEPTION 'booking.endpointUnavailable'; END $function$;

-- 0242 whole: out is where the unit that is out NOW was taken, not one given back.
CREATE OR REPLACE FUNCTION north_star_internal.booking_stock_booked(t uuid,e uuid,r uuid,c uuid,at_item uuid,at_place uuid)
RETURNS TABLE(entity_id text,record_id uuid,item_id uuid,location_id uuid,is_out boolean)
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE link jsonb; decision timestamptz:=north_star_internal.booking_now(); BEGIN
  RETURN QUERY SELECT o.entity_id,o.record_id,o.item,o.place,true FROM (SELECT DISTINCT ON (d.resource_key) d.entity_id,d.record_id,
      (a.reviewed#>>'{lines,0,itemId}')::uuid AS item,(a.reviewed#>>'{lines,0,toLocationId}')::uuid AS place
    FROM platform.booking_commitments f JOIN platform.booking_resources d USING (tenant_id,environment_id,resource_key)
    JOIN platform.inventory_document_grants a ON a.consumed_at IS NOT NULL AND a.reviewed ? 'custody'
      AND (a.tenant_id,a.environment_id,a.reviewed#>>'{custody,bookingId}',a.reviewed#>>'{custody,phase}')=
        (f.tenant_id,f.environment_id,f.booking_id::text,'out')
      -- Not one an exchange brought back. Written out, not a call for each unit: a
      -- slip of many lines asks this for every unit that is out.
      AND NOT EXISTS (SELECT FROM platform.inventory_document_grants b WHERE b.consumed_at IS NOT NULL AND b.reviewed ? 'custody'
        AND (b.tenant_id,b.environment_id,b.reviewed#>>'{custody,bookingId}',b.reviewed#>>'{custody,phase}',coalesce(b.reviewed#>>'{custody,leg}',''))=
          (a.tenant_id,a.environment_id,f.booking_id::text,'back',coalesce(a.reviewed#>>'{custody,leg}','')))
    WHERE (f.tenant_id,f.environment_id,f.state,d.company_id)=(t,e,'inUse',c)) o
    WHERE at_item IS NULL OR (o.item,o.place)=(at_item,at_place);
  FOR link IN SELECT value FROM jsonb_array_elements(north_star_internal.booked_stock_plan(t,e,r)->'links') LOOP
    RETURN QUERY EXECUTE format('SELECT $5,u.record_id,u.%1$I,u.%2$I,false FROM north_star_module.%3$I u
        JOIN platform.booking_resources d ON (d.tenant_id,d.environment_id,d.entity_id,d.record_id)=($1,$2,$5,u.record_id)
        WHERE (u.tenant_id,u.environment_id,u.legal_entity_id)=($1,$2,$3) AND u.archived_at IS NULL
          AND ($6 IS NULL OR (u.%1$I,u.%2$I)=($6,$7))
          AND EXISTS (SELECT FROM platform.booking_commitments f WHERE f.resource_key=d.resource_key AND (f.state=''inUse''
            OR (f.state=''confirmed'' AND upper(f.occupied_interval)>$4) OR (f.state=''hold'' AND f.deadline>$4)))
          AND NOT EXISTS (SELECT FROM platform.booking_commitments f JOIN platform.inventory_document_grants a
            ON a.consumed_at IS NOT NULL AND a.reviewed ? ''custody''
              AND (a.tenant_id,a.environment_id,a.reviewed#>>''{custody,bookingId}'',a.reviewed#>>''{custody,phase}'')=
                (f.tenant_id,f.environment_id,f.booking_id::text,''out'')
            WHERE f.resource_key=d.resource_key AND f.state=''inUse'')',link->>'item',link->>'place',link->>'tab')
      USING t,e,c,decision,link->>'entity',at_item,at_place; END LOOP; END $$;

-- What an exchange looks like afterwards, for the page of the record that booked and
-- for the page of each unit. Only an exchanged booking is said (`requested_resource_key`
-- is empty on any other), so every other answer keeps its bytes. A record is
-- named only to a reader who may open it, by the binding's own read permission.
CREATE FUNCTION north_star_internal.booking_exchange_owner(body jsonb,o platform.booking_owner_cursors) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT jsonb_build_object('entityId',o.entity_id,'recordId',(SELECT o.record_id FROM platform.current_policy_memberships m
    JOIN platform.current_policy_roles r ON (r.tenant_id,r.environment_id,r.role_id)=(m.tenant_id,m.environment_id,m.role_id)
    JOIN platform.current_policy_permission_grants g ON (g.tenant_id,g.environment_id,g.role_id)=(r.tenant_id,r.environment_id,r.role_id)
    WHERE (m.tenant_id,m.environment_id)=(o.tenant_id,o.environment_id)
      AND m.principal_id=nullif(current_setting('north_star.principal_id',true),'')::uuid
      AND (m.legal_entity_id IS NULL OR m.legal_entity_id=o.company_id)
      AND m.revoked_at IS NULL AND r.revoked_at IS NULL AND g.revoked_at IS NULL
      AND (g.permission_id,g.resource_id)=(body#>>'{binding,ownerReadPermission}',o.entity_id) LIMIT 1))
$$;
-- The last five exchanged bookings of a record: each unit it had, and from when until when.
CREATE FUNCTION north_star_internal.booking_owner_exchanges(own platform.booking_owner_cursors) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp SET timezone='UTC' AS $$
  SELECT jsonb_agg(jsonb_build_object('bookingId',b.booking_id,'slotId',b.slot_id,'uses',b.uses) ORDER BY b.since,b.booking_id) FROM (
    SELECT f.booking_id,f.slot_id,min(u.effective_start) AS since,jsonb_agg(jsonb_build_object('resourceId',
        north_star_internal.booking_live_resource(to_jsonb(f)||jsonb_build_object('resource_key',u.resource_key)),
        'from',u.effective_start,'until',u.effective_end) ORDER BY u.effective_start,u.effective_end) AS uses
      FROM platform.booking_commitments f CROSS JOIN LATERAL north_star_internal.booking_current_evidence(f) u
      WHERE (f.tenant_id,f.environment_id,f.owner_key)=(own.tenant_id,own.environment_id,own.owner_key) AND f.parent_id IS NULL
        AND f.kind='unit' AND f.requested_resource_key IS NOT NULL AND u.evidence_kind='use' AND NOT u.voided
      GROUP BY f.tenant_id,f.environment_id,f.booking_id,f.slot_id HAVING count(DISTINCT u.resource_key)>1 ORDER BY 3 DESC LIMIT 5) b
$$;
-- The last ten stretches one unit was out on a booking that was exchanged.
CREATE FUNCTION north_star_internal.booking_unit_exchanges(t uuid,e uuid,entity text,unit_record uuid) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp SET timezone='UTC' AS $$
  SELECT jsonb_agg(x.use ORDER BY x.since) FROM (
    SELECT u.effective_start AS since,north_star_internal.booking_exchange_owner(to_jsonb(f),o)||jsonb_build_object(
        'from',u.effective_start,'until',u.effective_end) AS use
      FROM platform.booking_resources d JOIN platform.booking_commitments f ON (f.tenant_id,f.environment_id)=(d.tenant_id,d.environment_id)
        AND f.kind='unit' AND f.requested_resource_key IS NOT NULL AND f.parent_id IS NULL
        AND EXISTS (SELECT FROM platform.booking_use_revisions v WHERE v.resource_key=d.resource_key AND v.evidence_kind='use'
          AND (v.tenant_id,v.environment_id,v.booking_id)=(f.tenant_id,f.environment_id,f.booking_id))
      JOIN platform.booking_owner_cursors o ON o.owner_key=f.owner_key
      CROSS JOIN LATERAL north_star_internal.booking_current_evidence(f) u
      WHERE (d.tenant_id,d.environment_id,d.entity_id,d.record_id)=(t,e,entity,unit_record)
        AND u.resource_key=d.resource_key AND u.evidence_kind='use' AND NOT u.voided
      ORDER BY u.effective_start DESC LIMIT 10) x
$$;

-- 0129 whole, plus the exchanged bookings when there are any.
CREATE OR REPLACE FUNCTION platform.booking_owner_live(r uuid,fence_number bigint,qid text,id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET timezone='UTC' AS $$
DECLARE own platform.booking_owner_cursors; bookings jsonb; exchanged jsonb; zone text; as_of timestamptz:=statement_timestamp(); BEGIN
  own:=north_star_internal.booking_usage_owner(r,fence_number,qid,id);
  SELECT coalesce(jsonb_agg(north_star_internal.booking_usage_terms(to_jsonb(f))||jsonb_build_object(
      'resourceId',north_star_internal.booking_live_resource(to_jsonb(f)),'deadline',f.deadline) ORDER BY f.slot_id,f.booking_id),'[]'::jsonb)
    INTO bookings FROM platform.booking_commitments f
    WHERE (f.tenant_id,f.environment_id)=(own.tenant_id,own.environment_id) AND f.owner_key=own.owner_key
      AND f.state IN ('hold','confirmed','inUse') AND f.parent_id IS NULL AND f.binding->>'operation' IS DISTINCT FROM 'recordOutage';
  -- Bounded by the roles on the owner (one live booking per role); kept as a guard.
  IF jsonb_array_length(bookings)>512 THEN RAISE EXCEPTION 'booking.usageLimit'; END IF;
  SELECT c.time_zone INTO zone FROM platform.inventory_tenant_calendars c WHERE c.tenant_id=own.tenant_id;
  exchanged:=north_star_internal.booking_owner_exchanges(own);
  RETURN jsonb_build_object('schemaVersion','booking.ownerLive/v1','asOf',as_of,
    'ownerRef',jsonb_build_object('entityId',own.entity_id,'recordId',own.record_id),
    'ownerScope',CASE WHEN own.company_id IS NULL THEN '{"kind":"shared"}'::jsonb ELSE jsonb_build_object('kind','company','companyId',own.company_id) END,
    'zone',zone,'bookings',bookings)
    ||CASE WHEN exchanged IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('exchanged',exchanged) END; END $$;

-- 0242 whole, plus that, for a type whose units are stock and for any other.
CREATE OR REPLACE FUNCTION north_star_internal.booking_stock_shown(t uuid,e uuid,r uuid,entity text,base jsonb) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE unit_table text; companies uuid[]; exchanged jsonb; BEGIN
  -- Asked about one unit, its own page: where it was on bookings that were exchanged.
  IF jsonb_array_length(base->'resources')=1 THEN
    exchanged:=north_star_internal.booking_unit_exchanges(t,e,entity,(base#>>'{resources,0,recordId}')::uuid);
    IF exchanged IS NOT NULL THEN base:=base||jsonb_build_object('exchanged',exchanged,
      'zone',(SELECT c.time_zone FROM platform.inventory_tenant_calendars c WHERE c.tenant_id=t)); END IF; END IF;
  SELECT link->>'tab' INTO unit_table FROM jsonb_array_elements(north_star_internal.booked_stock_plan(t,e,r)->'links') link WHERE link->>'entity'=entity LIMIT 1;
  IF unit_table IS NULL THEN RETURN base; END IF;
  -- From the unit itself: one nobody ever booked is not known to the booking engine.
  EXECUTE format('SELECT array_agg(DISTINCT u.legal_entity_id) FROM north_star_module.%I u WHERE (u.tenant_id,u.environment_id)=($1,$2)
    AND u.record_id::text IN (SELECT item->>''recordId'' FROM jsonb_array_elements($3) item)',unit_table) INTO companies USING t,e,base->'resources';
  RETURN base||(WITH company AS (SELECT unnest(companies) AS company_id),
        held AS (SELECT h.item_id,h.location_id,count(*) AS n,(jsonb_agg(jsonb_build_object('recordId',h.record_id,'out',h.is_out) ORDER BY h.record_id)) AS units
          FROM company CROSS JOIN LATERAL north_star_internal.booking_stock_held(t,e,r,company.company_id,NULL,NULL) h WHERE h.entity_id=entity GROUP BY 1,2),
        loose AS (SELECT b.item_id,count(*) AS n,(jsonb_agg(b.record_id ORDER BY b.record_id)) AS units
          FROM company CROSS JOIN LATERAL north_star_internal.booking_stock_booked(t,e,r,company.company_id,NULL,NULL) b
          WHERE b.entity_id=entity AND (b.item_id IS NULL OR b.location_id IS NULL) GROUP BY 1)
      SELECT jsonb_build_object('stock',jsonb_build_object(
        'places',(SELECT coalesce(jsonb_agg(jsonb_build_object('itemId',item_id,'locationId',location_id,'count',n,'units',
          jsonb_path_query_array(units,'$[0 to 9]')) ORDER BY item_id,location_id),'[]') FROM held),
        'uncounted',(SELECT coalesce(jsonb_agg(jsonb_build_object('itemId',item_id,'count',n,'units',
          jsonb_path_query_array(units,'$[0 to 9]')) ORDER BY item_id),'[]') FROM loose)))); END $$;

REVOKE ALL ON FUNCTION north_star_internal.booking_stock_open(platform.inventory_document_grants,text),
  north_star_internal.booking_exchange_owner(jsonb,platform.booking_owner_cursors),
  north_star_internal.booking_owner_exchanges(platform.booking_owner_cursors),
  north_star_internal.booking_unit_exchanges(uuid,uuid,text,uuid) FROM PUBLIC;
