-- HIRE-RIGHT-1. No table, and no right for any person. Six functions are replaced whole and three are
-- new; each body is its newest earlier text with the lines marked HIRE-RIGHT-1.
-- 1. A hand-over typed after the agreed end. booking_apply settles what is due on the unit
--    first, so the very press that records it made its own booking "no show", one revision on,
--    and then refused the page's revision, each time. A `start` now takes the revision before
--    the clock's own step, and only that one: 0062's hand-over of a booking the clock settled
--    decides the rest (its agreed hours, the role's days, who had the unit then).
-- 2. booking_owner_live names such a booking apart (`lapsed`), only where one exists.
-- 3. `later` beside a unit's blocking statuses: a planned booking that begins after now is
--    not stopped by such a status. A use, and one that has begun, are.
-- 4. booking_record_hours: the hours booked on one record, for its own state writer, which
--    keeps the two dates a role takes its hours from equal to them. It is asked under the
--    record's lock, which every Hold and hand-over takes too, and answers no person.

-- The one question behind points 1, 2 and 4: can this booking still be handed over, although its
-- hours are over? Only what the clock ended (a person's own "no show" writes another name), as late
-- as the role takes a hand-over, and only while nothing was booked in that role of the record after it.
CREATE FUNCTION north_star_internal.booking_may_go_out_late(f platform.booking_commitments,at timestamptz)
RETURNS boolean LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT f.fulfilment_mode='tracked' AND f.parent_id IS NULL AND f.state IN ('confirmed','noShow')
    AND (at AT TIME ZONE (f.calendar->>'zone'))::date
      -((upper(f.agreed_interval)-interval '1 microsecond') AT TIME ZONE (f.calendar->>'zone'))::date<=(f.binding->>'maxBackdateDays')::integer
    AND (f.state='confirmed' OR (EXISTS (SELECT FROM platform.booking_history h
        WHERE (h.tenant_id,h.environment_id,h.booking_id,h.revision,h.operation)=(f.tenant_id,f.environment_id,f.booking_id,f.revision,'markNoShow'))
      AND NOT EXISTS (SELECT FROM platform.booking_commitments c
        JOIN platform.booking_history later ON (later.tenant_id,later.environment_id,later.booking_id,later.revision)=(c.tenant_id,c.environment_id,c.booking_id,1)
        JOIN platform.booking_history own ON (own.tenant_id,own.environment_id,own.booking_id,own.revision)=(f.tenant_id,f.environment_id,f.booking_id,1)
        WHERE (c.tenant_id,c.environment_id,c.owner_key,c.slot_id)=(f.tenant_id,f.environment_id,f.owner_key,f.slot_id)
          AND c.booking_id<>f.booking_id AND c.parent_id IS NULL AND c.binding->>'operation' IS DISTINCT FROM 'recordOutage'
          AND later.cursor_value>own.cursor_value)))
$$;
REVOKE ALL ON FUNCTION north_star_internal.booking_may_go_out_late(platform.booking_commitments,timestamptz) FROM PUBLIC;

-- 0131's body.
CREATE OR REPLACE FUNCTION north_star_internal.booking_block_operand(t uuid,e uuid,r uuid,entity text)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE pred jsonb; operand jsonb; BEGIN
  SELECT p INTO pred FROM (
    SELECT op#>'{booking,resourceBlocks}' AS p,op->>'operationId' AS o
      FROM jsonb_array_elements(north_star_internal.booking_projection(t,e,r,'operationCatalogPayload')->'operations') op
      WHERE op->>'lifecycle'='active' AND op#>>'{effect,capability,targetId}'='northstar.booking:capability.commitments'
        AND op#>>'{booking,resourceEntity}'=entity AND op->'booking' ? 'resourceBlocks'
    UNION ALL
    SELECT op#>'{booking,memberBlocks}',op->>'operationId'
      FROM jsonb_array_elements(north_star_internal.booking_projection(t,e,r,'operationCatalogPayload')->'operations') op
      WHERE op->>'lifecycle'='active' AND op#>>'{effect,capability,targetId}'='northstar.booking:capability.commitments'
        AND op#>>'{booking,bindingVersion}'='booking.class/v1'
        AND op#>>'{booking,memberEntity}'=entity AND op->'booking' ? 'memberBlocks') carriers
    ORDER BY o LIMIT 1;
  IF pred IS NULL THEN RETURN NULL; END IF;
  SELECT jsonb_build_object('relation',ent->>'physicalTableName','column',col->>'physicalName',
    'domain',col#>'{fieldContract,enumOptionIds}','values',pred->'values','companyOwned',ent ? 'legalEntity')
    -- HIRE-RIGHT-1
    ||CASE WHEN pred ? 'later' THEN jsonb_build_object('later',pred->'later') ELSE '{}'::jsonb END INTO operand
    FROM jsonb_array_elements(north_star_internal.booking_projection(t,e,r,'storageTargetPayload')->'entities') ent
    CROSS JOIN LATERAL jsonb_array_elements(ent->'columns') col
    WHERE ent->>'entityId'=entity AND ent->>'lifecycle'='active' AND col->>'canonicalFieldId'=pred->>'fieldId';
  RETURN coalesce(operand,'{}'); END $$;

-- Is what blocks this unit now only a status that lets a later booking be made?
CREATE FUNCTION north_star_internal.booking_block_lifts(t uuid,e uuid,r uuid,entity text,id uuid,company uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT operand ? 'later' AND north_star_internal.booking_eval_block(t,e,id,company,
      operand||jsonb_build_object('values',operand->'later')) IS TRUE
    FROM (SELECT coalesce(north_star_internal.booking_block_operand(t,e,r,entity),'{}'::jsonb) AS operand) o
$$;
REVOKE ALL ON FUNCTION north_star_internal.booking_block_lifts(uuid,uuid,uuid,text,uuid,uuid) FROM PUBLIC;

-- 0131's body.
CREATE OR REPLACE FUNCTION north_star_internal.booking_guard_fixed_unit() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE decision timestamptz; proposed tstzrange; unchanged boolean; d platform.booking_resources; r uuid; BEGIN
  unchanged:=TG_OP='UPDATE' AND OLD.resource_key=NEW.resource_key AND OLD.occupied_interval @> NEW.occupied_interval
    AND OLD.state IN ('hold','confirmed','inUse') AND (NEW.state<>'inUse' OR OLD.state='inUse');
  -- Confirming a hold extends it past its deadline: it must clear any outage recorded
  -- since. The hold already owns its interval, so nothing else is rechecked for it.
  IF unchanged AND NEW.quantity<=OLD.quantity AND NOT (OLD.state='hold' AND NEW.state='confirmed') THEN RETURN NEW; END IF;
  SELECT * INTO STRICT d FROM platform.booking_resources WHERE resource_key=NEW.resource_key;
  decision:=greatest(north_star_internal.booking_now(),d.decision_floor);
  proposed:=NEW.occupied_interval*tstzrange(decision,NULL,'[)');
  -- A swap during overdue possession and a late handover add actual occupancy
  -- even when the entire planned interval has elapsed. An already-out import does not.
  IF (TG_OP='UPDATE' AND NEW.state='inUse' AND
      (OLD.state<>'inUse' OR OLD.resource_key<>NEW.resource_key)) OR
    (NOT isempty(proposed) AND (TG_OP='INSERT' OR OLD.resource_key<>NEW.resource_key
      OR NOT (OLD.occupied_interval @> proposed) OR NEW.quantity>OLD.quantity
      OR (OLD.state='hold' AND NEW.state='confirmed') OR (OLD.state<>'inUse' AND NEW.state='inUse'))) THEN
    SELECT release_id INTO STRICT r FROM platform.active_release_pointers
      WHERE (tenant_id,environment_id)=(NEW.tenant_id,NEW.environment_id);
    -- HIRE-RIGHT-1: a plan that has not begun, against a status that ends by itself.
    IF NOT (NEW.kind='unit' AND NEW.state IN ('hold','confirmed') AND lower(NEW.occupied_interval)>decision
        AND north_star_internal.booking_block_lifts(d.tenant_id,d.environment_id,r,d.entity_id,d.record_id,d.company_id)) THEN
      PERFORM north_star_internal.booking_require_unblocked(d.tenant_id,d.environment_id,r,d.entity_id,d.record_id,d.company_id); END IF; END IF;
  IF NEW.kind<>'unit' THEN RETURN NEW; END IF;
  IF EXISTS (SELECT FROM platform.booking_commitments c WHERE c.resource_key=NEW.resource_key AND c.booking_id<>NEW.booking_id
    AND c.binding->>'operation'='recordOutage' AND c.state IN ('confirmed','inUse') AND (c.occupied_interval && proposed
      OR (c.state='inUse' AND upper(c.occupied_interval)<=decision AND tstzrange(lower(c.occupied_interval),NULL,'[)') && proposed)))
    THEN RAISE EXCEPTION 'booking.unitOutage'; END IF;
  IF unchanged THEN RETURN NEW; END IF;
  IF NEW.parent_id IS NOT NULL AND NOT isempty(proposed) AND EXISTS (SELECT FROM platform.booking_commitments c
    WHERE c.resource_key=NEW.resource_key AND c.booking_id<>NEW.booking_id AND c.state='inUse' AND upper(c.occupied_interval)<=decision)
    THEN RAISE EXCEPTION 'booking.classUnitTaken'; END IF;
  RETURN NEW; END $$;

-- 0131's body.
CREATE OR REPLACE FUNCTION north_star_internal.booking_availability(r uuid,fence_number bigint,qid text,ids uuid[],
  from_time timestamptz,until_time timestamptz,wanted numeric)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET timezone='UTC' AS $$
DECLARE
  t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  principal uuid:=nullif(current_setting('north_star.principal_id',true),'')::uuid;
  catalog jsonb; ops jsonb; storage jsonb; q jsonb; source_query jsonb; entity text; declared text[];
  id uuid; company uuid; d platform.booking_resources; as_of timestamptz; horizon tstzrange;
  answers jsonb:='[]'; segs jsonb; low numeric; seg_count integer;
  member_diary platform.booking_resources; member_reads record; member_class uuid; member_before record; member_after record; member_ok boolean; member_limit boolean; has_class boolean:=false; blocked_units uuid[]; blocked boolean; block_feature boolean; flag jsonb; conflict boolean;
  lifts boolean; BEGIN
  IF principal IS NULL OR NOT EXISTS (SELECT FROM platform.active_release_pointers
    WHERE (tenant_id,environment_id,release_id,fence)=(t,e,r,fence_number)) THEN RAISE EXCEPTION 'booking.staleRelease'; END IF;
  IF from_time IS NULL OR until_time IS NULL OR NOT isfinite(from_time) OR NOT isfinite(until_time) OR until_time<=from_time
    OR until_time-from_time>interval '400 days' OR ids IS NULL OR cardinality(ids) NOT BETWEEN 1 AND 16
    OR array_position(ids,NULL) IS NOT NULL OR (SELECT count(DISTINCT x) FROM unnest(ids) x)<>cardinality(ids)
    OR (wanted IS NOT NULL AND NOT (wanted>0 AND wanted<'Infinity'))
    THEN RAISE EXCEPTION 'booking.invalidAvailabilityWindow'; END IF;
  SELECT convert_from(b.canonical_bytes,'UTF8')::jsonb INTO STRICT catalog
    FROM platform.tenant_release_chunk_links c JOIN platform.tenant_release_projection_links p USING (tenant_id,environment_id,release_id,projection_instance_id)
    JOIN platform.release_artifact_blobs b ON b.content_hash=c.chunk_hash AND b.artifact_kind='projectionChunk'
    WHERE (c.tenant_id,c.environment_id,c.release_id)=(t,e,r) AND p.projection_family_id='northstar.compiler:projection-family.query-catalog'
      AND convert_from(b.canonical_bytes,'UTF8')::jsonb->>'kind'='queryCatalogPayload';
  SELECT value INTO STRICT q FROM jsonb_array_elements(catalog->'queries') WHERE value->>'queryId'=qid AND value->>'lifecycle'='active'
    AND value->>'queryType'='get' AND value->>'tier'='q2' AND value#>>'{readModel,capability,targetId}'='northstar.booking:capability.availability'
    AND value#>>'{readModel,binding}'='northstar.booking:protocol.availability_v1';
  SELECT value INTO STRICT source_query FROM jsonb_array_elements(catalog->'queries') WHERE
    value->>'queryId'=q#>>'{readModel,queries,resource,targetId}' AND value->>'lifecycle'='active' AND value->>'queryType'='get'
    AND value->>'tier'='q0' AND value->>'sourceEntityId'=q->>'sourceEntityId' AND NOT (value ? 'readModel')
    AND value->>'permissionId'<>q->>'permissionId';
  entity:=q->>'sourceEntityId';
  storage:=north_star_internal.booking_projection(t,e,r,'storageTargetPayload');
  ops:=north_star_internal.booking_projection(t,e,r,'operationCatalogPayload');
  block_feature:=EXISTS (SELECT FROM jsonb_array_elements(ops->'operations') op
    WHERE op->>'lifecycle'='active' AND (op->'booking' ? 'resourceBlocks' OR op->'booking' ? 'memberBlocks'));
  SELECT array_agg(DISTINCT value#>>'{booking,kind}' ORDER BY value#>>'{booking,kind}') INTO declared
    FROM jsonb_array_elements(ops->'operations') WHERE value->>'lifecycle'='active'
      AND value#>>'{effect,capability,targetId}'='northstar.booking:capability.commitments' AND value#>>'{booking,resourceEntity}'=entity;
  IF declared IS NULL THEN RAISE EXCEPTION 'booking.invalidAvailabilityBinding'; END IF;
  -- Every candidate is checked in its own company, with both declared reads.
  FOREACH id IN ARRAY ids LOOP
    company:=north_star_internal.booking_endpoint(t,e,storage,entity,id,false);
    PERFORM north_star_internal.booking_require_permission(t,e,principal,company,source_query->>'permissionId',entity);
    PERFORM north_star_internal.booking_require_permission(t,e,principal,company,q->>'permissionId',entity);
    IF EXISTS (SELECT FROM platform.booking_resources x WHERE (x.tenant_id,x.environment_id,x.entity_id,x.record_id)=(t,e,entity,id)
      AND x.company_id IS DISTINCT FROM company) THEN RAISE EXCEPTION 'booking.endpointUnavailable'; END IF; END LOOP;
  -- One decision instant: the clock or the latest writer floor among the candidates.
  SELECT greatest(north_star_internal.booking_now(),coalesce(max(x.decision_floor),'-infinity')) INTO as_of FROM platform.booking_resources x
    WHERE ((x.tenant_id,x.environment_id,x.entity_id)=(t,e,entity) AND x.record_id=ANY(ids))
      OR x.resource_key IN (SELECT m.class_key FROM platform.booking_class_members m JOIN platform.booking_resources u ON u.resource_key=m.unit_key
        WHERE (u.tenant_id,u.environment_id,u.entity_id)=(t,e,entity) AND u.record_id=ANY(ids));
  horizon:=tstzrange(from_time,until_time,'[)');
  FOR id IN SELECT x FROM unnest(ids) x ORDER BY x LOOP
    SELECT * INTO d FROM platform.booking_resources x WHERE (x.tenant_id,x.environment_id,x.entity_id,x.record_id)=(t,e,entity,id);
    IF d.resource_key IS NULL THEN
      blocked:=block_feature AND north_star_internal.booking_resource_blocked(t,e,r,entity,id,
        north_star_internal.booking_endpoint(t,e,storage,entity,id,false)) IS DISTINCT FROM false;
      -- HIRE-RIGHT-1: free for hours to come, and said to be blocked now.
      lifts:=blocked AND from_time>as_of AND declared=ARRAY['unit'] AND north_star_internal.booking_block_lifts(t,e,r,entity,id,
        north_star_internal.booking_endpoint(t,e,storage,entity,id,false));
      blocked:=blocked AND NOT lifts;
      flag:=CASE WHEN block_feature THEN jsonb_build_object('blocked',blocked) ELSE '{}'::jsonb END
        ||CASE WHEN lifts THEN '{"blockedNow":true}'::jsonb ELSE '{}'::jsonb END;
      -- Never registered: no claim and no capacity row. Only a unit-only declaration is free.
      low:=CASE WHEN NOT blocked AND declared=ARRAY['unit'] THEN 1 ELSE 0 END;
      answers:=answers||jsonb_build_array(flag||jsonb_build_object('recordId',id,'kind',CASE WHEN cardinality(declared)=1 THEN declared[1] END,
        'unit',NULL,'available',low::text,'fits',low>=coalesce(wanted,1),'shortfall',false,
        'segments',jsonb_build_array(jsonb_build_object('start',from_time,'end',until_time,'remaining',low::text,'shortfall',false))));
      CONTINUE; END IF;
    SELECT m.class_key INTO member_class FROM platform.booking_class_members m WHERE m.unit_key=d.resource_key;
    FOR member_diary IN SELECT u.* FROM platform.booking_class_members m JOIN platform.booking_resources u ON u.resource_key=m.unit_key
      WHERE m.class_key=CASE WHEN d.kind='class' THEN d.resource_key ELSE member_class END ORDER BY u.resource_key LOOP
      SELECT DISTINCT aq->>'permissionId' AS availability,src->>'permissionId' AS detail INTO STRICT member_reads
        FROM jsonb_array_elements(catalog->'queries') aq JOIN jsonb_array_elements(catalog->'queries') src
          ON src->>'queryId'=aq#>>'{readModel,queries,resource,targetId}'
        WHERE aq->>'lifecycle'='active' AND aq->>'tier'='q2' AND aq->>'queryType'='get'
          AND aq#>>'{readModel,capability,targetId}'='northstar.booking:capability.availability'
          AND aq#>>'{readModel,binding}'='northstar.booking:protocol.availability_v1'
          AND aq->>'sourceEntityId'=member_diary.entity_id AND (member_diary.entity_id<>entity OR aq->>'queryId'=qid)
          AND src->>'lifecycle'='active' AND src->>'tier'='q0' AND src->>'queryType'='get' AND NOT src ? 'readModel'
          AND src->>'sourceEntityId'=member_diary.entity_id AND src->>'permissionId'<>aq->>'permissionId'
          AND EXISTS (SELECT FROM platform.booking_resources cls CROSS JOIN jsonb_array_elements(ops->'operations') cmd
            WHERE cls.resource_key=coalesce(member_class,d.resource_key) AND cls.class_member_entity=member_diary.entity_id
              AND cmd->>'lifecycle'='active' AND cmd#>>'{effect,capability,targetId}'='northstar.booking:capability.commitments'
              AND cmd#>>'{booking,bindingVersion}'='booking.class/v1' AND cmd#>>'{booking,resourceEntity}'=cls.entity_id
              AND cmd#>>'{booking,memberEntity}'=member_diary.entity_id AND cmd#>>'{booking,memberReadPermission}'=src->>'permissionId');
      company:=north_star_internal.booking_endpoint(t,e,storage,member_diary.entity_id,member_diary.record_id,false);
      IF company IS DISTINCT FROM member_diary.company_id THEN RAISE EXCEPTION 'booking.endpointUnavailable'; END IF;
      PERFORM north_star_internal.booking_require_permission(t,e,principal,company,member_reads.detail,member_diary.entity_id);
      PERFORM north_star_internal.booking_require_permission(t,e,principal,company,member_reads.availability,member_diary.entity_id); END LOOP;
    blocked_units:=north_star_internal.booking_blocked_members(t,e,r,ARRAY[coalesce(member_class,d.resource_key)]);
    blocked:=block_feature AND (CASE WHEN member_class IS NOT NULL THEN d.resource_key=ANY(blocked_units)
      ELSE north_star_internal.booking_resource_blocked(t,e,r,entity,id,d.company_id) IS DISTINCT FROM false END);
    -- HIRE-RIGHT-1: the same for a unit that is booked by itself.
    lifts:=blocked AND from_time>as_of AND d.kind='unit' AND member_class IS NULL
      AND north_star_internal.booking_block_lifts(t,e,r,entity,id,d.company_id);
    blocked:=blocked AND NOT lifts;
    flag:=CASE WHEN block_feature THEN jsonb_build_object('blocked',blocked) ELSE '{}'::jsonb END
      ||CASE WHEN lifts THEN '{"blockedNow":true}'::jsonb ELSE '{}'::jsonb END;
    IF d.kind='class' THEN
      answers:=answers||jsonb_build_array(flag||north_star_internal.booking_class_answer(d,as_of,from_time,until_time,wanted,blocked_units,blocked));
      has_class:=true; CONTINUE; END IF;
    conflict:=blocked AND north_star_internal.booking_block_conflict(ARRAY[d.resource_key],as_of,horizon);
    IF block_feature THEN flag:=flag||jsonb_build_object('conflict',conflict); END IF;
    WITH demand AS MATERIALIZED (
      SELECT CASE WHEN c.state='inUse' AND upper(c.occupied_interval)<=as_of THEN tstzrange(lower(c.occupied_interval),NULL,'[)')
        ELSE c.occupied_interval END AS win,coalesce(c.out_quantity,c.quantity) AS qty
      FROM platform.booking_commitments c WHERE c.resource_key=d.resource_key AND c.state IN ('hold','confirmed','inUse')
        AND NOT (c.state='hold' AND c.deadline<=as_of)
        AND (c.occupied_interval && horizon OR (c.state='inUse' AND upper(c.occupied_interval)<=as_of))),
    cap AS MATERIALIZED (SELECT k.valid_from,k.valid_to,k.quantity FROM platform.booking_pool_capacity k
      WHERE k.resource_key=d.resource_key AND tstzrange(k.valid_from,k.valid_to,'[)') && horizon),
    bounds AS (
      SELECT from_time AS at UNION SELECT lower(win) FROM demand WHERE horizon @> lower(win)
      UNION SELECT upper(win) FROM demand WHERE NOT upper_inf(win) AND horizon @> upper(win)
      UNION SELECT valid_from FROM cap WHERE horizon @> valid_from
      UNION SELECT valid_to FROM cap WHERE valid_to IS NOT NULL AND horizon @> valid_to),
    cuts AS (SELECT at,coalesce(lead(at) OVER (ORDER BY at),until_time) AS upto FROM bounds),
    seg AS (SELECT at,upto,
      CASE WHEN d.kind='unit' THEN 1 ELSE coalesce((SELECT k.quantity FROM cap k WHERE tstzrange(k.valid_from,k.valid_to,'[)') @> at),0) END
        -coalesce((SELECT sum(m.qty) FROM demand m WHERE m.win @> at),0) AS remaining FROM cuts),
    marked AS (SELECT seg.*,CASE WHEN remaining IS DISTINCT FROM lag(remaining) OVER (ORDER BY at) THEN 1 ELSE 0 END AS brk FROM seg),
    grouped AS (SELECT marked.*,sum(brk) OVER (ORDER BY at) AS grp FROM marked),
    merged AS (SELECT min(at) AS s,max(upto) AS u,min(remaining) AS rem FROM grouped GROUP BY grp)
    SELECT jsonb_agg(jsonb_build_object('start',s,'end',u,'remaining',round(CASE WHEN blocked THEN 0 ELSE greatest(rem,0) END,d.quantity_scale)::text,'shortfall',rem<0) ORDER BY s),
      min(rem),count(*) INTO segs,low,seg_count FROM merged;
    IF seg_count>256 THEN RAISE EXCEPTION 'booking.availabilityLimit'; END IF;
    -- F6: a class member is free only if its class keeps every promise with it taken.
    member_ok:=true; member_limit:=false;
    SELECT m.class_key INTO member_class FROM platform.booking_class_members m WHERE m.unit_key=d.resource_key;
    IF NOT blocked AND member_class IS NOT NULL AND until_time>as_of AND low>0 THEN
      SELECT * INTO member_before FROM north_star_internal.booking_class_solve(member_class,as_of,horizon,blocked_units);
      SELECT * INTO member_after FROM north_star_internal.booking_class_solve(member_class,as_of,horizon,blocked_units,0,NULL,horizon,d.resource_key,
        prior_short=>CASE WHEN member_before.exact THEN north_star_internal.booking_missing_places(member_before.place_claims,member_before.place_units) END);
      member_ok:=coalesce(member_after.deficiency=0,false);
      member_limit:=NOT member_ok AND NOT (member_after.exact AND member_before.exact); END IF;
    IF blocked OR NOT member_ok THEN low:=least(low,0); END IF;
    answers:=answers||jsonb_build_array(flag||jsonb_build_object('recordId',id,'kind',d.kind,'unit',d.unit,
      'available',round(greatest(low,0),d.quantity_scale)::text,'fits',member_ok AND low>=coalesce(wanted,1),'shortfall',low<0,'segments',segs)
      ||CASE WHEN member_class IS NOT NULL THEN jsonb_build_object('classMember',true,'limit',member_limit) ELSE '{}'::jsonb END); END LOOP;
  RETURN jsonb_build_object('schemaVersion',CASE WHEN has_class THEN 'booking.availability/v2' ELSE 'booking.availability/v1' END,'asOf',as_of,
    'window',jsonb_build_object('start',from_time,'end',until_time),'quantity',coalesce(wanted,1)::text,'resources',answers);
EXCEPTION WHEN no_data_found OR too_many_rows THEN RAISE EXCEPTION 'booking.endpointUnavailable'; END $$;

-- 0282's body.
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
    AND NOT (command='swap' AND released_binding ? 'stock')
    -- PAUSE-RENT-1: taking a pause back changes neither who has the unit nor when.
    AND NOT (command='correctActuals' AND released_binding->>'records' IS NOT DISTINCT FROM 'pauses') THEN RAISE EXCEPTION 'booking.stockLinkedRole'; END IF;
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
        -- PAUSE-RENT-1: a pause that is over, entered after the return.
        AND NOT (prior_fact.state='returned' AND command='pause' AND input->>'until' IS NOT NULL)
        THEN RAISE EXCEPTION 'booking.closed'; END IF;
      -- HIRE-RIGHT-1: the clock's own "no show" (settled above, in this press or since the page
      -- was read) is the one step a late hand-over may be behind.
      IF expected_rev IS DISTINCT FROM prior_fact.revision
        AND NOT (command='start' AND prior_fact.state='noShow' AND expected_rev=prior_fact.revision-1
          AND EXISTS (SELECT FROM platform.booking_history h WHERE (h.tenant_id,h.environment_id,h.booking_id,h.revision,h.operation)=
            (t,e,prior_fact.booking_id,prior_fact.revision,'markNoShow') AND h.before_fact->>'state'='confirmed'))
        THEN RAISE EXCEPTION 'booking.staleRevision'; END IF;
      IF command='confirm' AND prior_fact.state<>'hold' THEN RAISE EXCEPTION 'booking.invalidState'; END IF;
      IF command='confirm' AND prior_fact.kind='class' AND places<prior_fact.quantity THEN
        blocked_units:=north_star_internal.booking_blocked_members(t,e,r,classes);
        PERFORM north_star_internal.booking_check_class_confirm(prior_fact,decision,blocked_units); END IF;
      IF released_binding->>'bindingVersion'='booking.fulfilment/v1' THEN
        -- PAUSE-RENT-1: down time is often heard of later than a hand-over. It may be
        -- entered as late as this role's use may be corrected; later than its hand-overs,
        -- only by who holds the role's right to correct them.
        IF command IN ('pause','resume') AND released_binding ? 'records' THEN
          effective:=CASE WHEN command='pause' AND released_binding->>'records'='chargeStops' THEN north_star_internal.booking_planned_instant(input->>'effectiveAt',decision,prior_fact.calendar->>'zone',
            (released_binding->>'maxCorrectionAgeDays')::integer,input->>'reason')
            ELSE north_star_internal.booking_effective_instant(input->>'effectiveAt',decision,prior_fact.calendar->>'zone',
              (released_binding->>'maxCorrectionAgeDays')::integer,input->>'reason') END;
          IF (decision AT TIME ZONE (prior_fact.calendar->>'zone'))::date-(effective AT TIME ZONE (prior_fact.calendar->>'zone'))::date
              >coalesce((prior_fact.binding->>'maxBackdateDays')::integer,0) THEN BEGIN
              PERFORM north_star_internal.booking_require_permission(t,e,principal,owner_company,released_binding->>'stewardPermission',released_binding->>'ownerEntity');
            EXCEPTION WHEN raise_exception THEN RAISE EXCEPTION 'booking.lateEntryNeedsCorrectionRight'; END; END IF;
        ELSE
          effective:=north_star_internal.booking_effective_instant(input->>'effectiveAt',decision,prior_fact.calendar->>'zone',(prior_fact.binding->>'maxBackdateDays')::integer,input->>'reason'); END IF;
        -- HIRE-RIGHT-1: never one the record has booked something else after.
        IF command='start' AND prior_fact.state='noShow' AND NOT north_star_internal.booking_may_go_out_late(prior_fact,decision)
          THEN RAISE EXCEPTION 'booking.closed'; END IF;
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

-- 0282's body.
CREATE OR REPLACE FUNCTION platform.booking_owner_live(r uuid,fence_number bigint,qid text,id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET timezone='UTC' AS $$
DECLARE own platform.booking_owner_cursors; bookings jsonb; exchanged jsonb; lapsed jsonb; down jsonb; zone text; as_of timestamptz:=statement_timestamp(); BEGIN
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
  -- HIRE-RIGHT-1: the last booking of a role that ended without a hand-over, while the role
  -- still takes a hand-over that late and nothing else is booked in it.
  SELECT jsonb_agg(north_star_internal.booking_usage_terms(to_jsonb(f))||jsonb_build_object(
      'resourceId',north_star_internal.booking_live_resource(to_jsonb(f)),'deadline',f.deadline) ORDER BY f.slot_id) INTO lapsed
    FROM platform.booking_commitments f
    WHERE (f.tenant_id,f.environment_id)=(own.tenant_id,own.environment_id) AND f.owner_key=own.owner_key AND f.state='noShow'
      AND north_star_internal.booking_may_go_out_late(f,north_star_internal.booking_now());
  down:=north_star_internal.booking_owner_pauses(own,r);
  RETURN jsonb_build_object('schemaVersion','booking.ownerLive/v1','asOf',as_of,
    'ownerRef',jsonb_build_object('entityId',own.entity_id,'recordId',own.record_id),
    'ownerScope',CASE WHEN own.company_id IS NULL THEN '{"kind":"shared"}'::jsonb ELSE jsonb_build_object('kind','company','companyId',own.company_id) END,
    'zone',zone,'bookings',bookings)
    ||CASE WHEN exchanged IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('exchanged',exchanged) END
    ||CASE WHEN lapsed IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('lapsed',lapsed) END
    ||CASE WHEN down IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('pauses',down) END; END $$;

-- 0281's body.
CREATE OR REPLACE FUNCTION north_star_internal.booking_linked_state(r uuid,operation_id text,owner_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET timezone='UTC' AS $$
DECLARE
  t uuid := north_star_internal.trusted_tenant_id();
  e uuid := north_star_internal.trusted_environment_id();
  principal uuid := nullif(current_setting('north_star.principal_id',true),'')::uuid;
  op jsonb; role_binding jsonb; storage jsonb; owner_company uuid; owner_table text; owner_revision bigint;
  live_id uuid; live_state text; live_kind text; live_revision integer; live_start timestamptz; live_end timestamptz;
  live_resource uuid; latest text; latest_id uuid; latest_revision integer; latest_resource uuid;
  returned_at timestamptz; returned_by uuid; returned_name text;
  started_at timestamptz; started_by uuid; may boolean := true; answer jsonb;
  started_name text; viewer_name text; lapsed jsonb; BEGIN
  IF principal IS NULL OR owner_id IS NULL THEN RAISE EXCEPTION 'booking.endpointUnavailable'; END IF;
  SELECT value INTO STRICT op FROM jsonb_array_elements(north_star_internal.booking_projection(t,e,r,'operationCatalogPayload')->'operations')
    WHERE value->>'operationId'=operation_id AND value->>'lifecycle'='active' AND
      value->'effect'->'capability'->>'targetId'='northstar.booking:capability.commitments';
  role_binding := op->'booking';
  -- S1 Hand over, S2 Return: on a unit or pool fulfilment role, confirmed by a person.
  IF role_binding->>'bindingVersion' IS DISTINCT FROM 'booking.fulfilment/v1' OR role_binding->>'operation' NOT IN ('start','return')
    OR role_binding->>'operation' IS NULL
    OR role_binding->>'kind' NOT IN ('unit','pool') OR op->>'confirmation' IS DISTINCT FROM 'humanRequired'
    THEN RAISE EXCEPTION 'booking.unsupportedBinding'; END IF;
  storage := north_star_internal.booking_projection(t,e,r,'storageTargetPayload');
  owner_company := north_star_internal.booking_endpoint(t,e,storage,role_binding->>'ownerEntity',owner_id,false);
  -- The read itself needs the owner read permission, as booking_apply does.
  PERFORM north_star_internal.booking_require_permission(t,e,principal,owner_company,role_binding->>'ownerReadPermission',role_binding->>'ownerEntity');
  SELECT value->>'physicalTableName' INTO STRICT owner_table FROM jsonb_array_elements(storage->'entities') WHERE value->>'entityId'=role_binding->>'ownerEntity';
  EXECUTE format('SELECT revision FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3 AND archived_at IS NULL',owner_table)
    INTO STRICT owner_revision USING t,e,owner_id;
  -- mayHandOver: the step operation's permission, by the engine's own predicate
  -- (booking_apply, 0126), caught. For a Return role it is the Return permission.
  may := true; BEGIN
    PERFORM north_star_internal.booking_require_permission(t,e,principal,owner_company,op->>'permissionId',role_binding->>'ownerEntity',coalesce(op->'excludedRoleKeys','[]'));
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM='booking.endpointUnavailable' THEN may := false; ELSE RAISE; END IF; END;
  SELECT f.booking_id,f.state,f.kind,f.revision,lower(f.agreed_interval::tstzrange),upper(f.agreed_interval::tstzrange),d.record_id
    INTO live_id,live_state,live_kind,live_revision,live_start,live_end,live_resource FROM platform.booking_commitments f
    JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key)
    JOIN platform.booking_resources d ON (d.tenant_id,d.environment_id,d.resource_key)=(f.tenant_id,f.environment_id,f.resource_key)
    WHERE (f.tenant_id,f.environment_id)=(t,e) AND o.entity_id=role_binding->>'ownerEntity' AND o.record_id=owner_id
      AND f.slot_id=role_binding->>'slotId' AND f.parent_id IS NULL AND f.state IN ('hold','confirmed','inUse');
  IF live_state='inUse' THEN
    SELECT h.effective_at,b.actor_id INTO started_at,started_by FROM platform.booking_history h
      JOIN platform.booking_receipts b ON (b.tenant_id,b.environment_id,b.receipt_id)=(h.tenant_id,h.environment_id,h.receipt_id)
      WHERE (h.tenant_id,h.environment_id,h.booking_id)=(t,e,live_id) AND north_star_internal.booking_is_handover(h)
      ORDER BY h.revision DESC LIMIT 1;
    -- Names for the page only (a staff account's display name), never authority.
    SELECT a.display_name INTO started_name FROM platform.staff_accounts a
      WHERE (a.tenant_id,a.environment_id,a.principal_id)=(t,e,started_by); END IF;
  SELECT a.display_name INTO viewer_name FROM platform.staff_accounts a
    WHERE (a.tenant_id,a.environment_id,a.principal_id)=(t,e,principal);
  IF live_id IS NULL THEN
    SELECT f.state,f.booking_id,f.revision,d.record_id INTO latest,latest_id,latest_revision,latest_resource
      FROM platform.booking_commitments f
      JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key)
      JOIN platform.booking_resources d ON (d.tenant_id,d.environment_id,d.resource_key)=(f.tenant_id,f.environment_id,f.resource_key)
      WHERE (f.tenant_id,f.environment_id)=(t,e) AND o.entity_id=role_binding->>'ownerEntity' AND o.record_id=owner_id
        AND f.slot_id=role_binding->>'slotId' AND f.parent_id IS NULL
      -- By state before start (fix round 1): a booking that went out and came back
      -- wins over one that never went out, so a cancelled or no-show booking with a
      -- later start never shadows a real return.
      ORDER BY (f.state='returned') DESC,lower(f.agreed_interval::tstzrange) DESC,f.booking_id DESC LIMIT 1;
    -- S2: who returned it and when, from its own return row (a Return role only).
    IF latest='returned' AND role_binding->>'operation'='return' THEN
      SELECT h.effective_at,b.actor_id INTO returned_at,returned_by FROM platform.booking_history h
        JOIN platform.booking_receipts b ON (b.tenant_id,b.environment_id,b.receipt_id)=(h.tenant_id,h.environment_id,h.receipt_id)
        WHERE (h.tenant_id,h.environment_id,h.booking_id)=(t,e,latest_id) AND north_star_internal.booking_is_return(h)
        ORDER BY h.revision DESC LIMIT 1;
      SELECT a.display_name INTO returned_name FROM platform.staff_accounts a
        WHERE (a.tenant_id,a.environment_id,a.principal_id)=(t,e,returned_by); END IF; END IF;
  -- DELIVER-UNIT-1: the hours are over, nobody was handed anything, and the engine
  -- itself marked it (`booking_finalize_due`): its own Hand over still takes the
  -- real time from there (`booking_fulfil`). One a person marked stays closed.
  IF live_id IS NULL AND role_binding->>'operation'='start' THEN
    -- HIRE-RIGHT-1: the one question of all doors, so none offers what the engine then refuses.
    SELECT jsonb_build_object('bookingId',f.booking_id,'kind',f.kind,'revision',f.revision,'resourceId',d.record_id,
          'agreed',jsonb_build_object('start',lower(f.agreed_interval::tstzrange),'end',upper(f.agreed_interval::tstzrange)))
      INTO lapsed FROM platform.booking_commitments f
      JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key)
      JOIN platform.booking_resources d ON (d.tenant_id,d.environment_id,d.resource_key)=(f.tenant_id,f.environment_id,f.resource_key)
      WHERE (f.tenant_id,f.environment_id)=(t,e) AND o.entity_id=role_binding->>'ownerEntity' AND o.record_id=owner_id
        AND f.slot_id=role_binding->>'slotId' AND f.state='noShow'
        AND north_star_internal.booking_may_go_out_late(f,north_star_internal.booking_now())
      ORDER BY lower(f.agreed_interval::tstzrange) DESC,f.booking_id DESC LIMIT 1; END IF;
  answer := jsonb_build_object('ownerCompany',owner_company,'ownerRevision',owner_revision,'mayHandOver',may,'viewerName',viewer_name,
    'operation',role_binding->>'operation','lapsed',lapsed,'now',north_star_internal.booking_now(),'latestState',latest,
    'latest',CASE WHEN latest_id IS NULL OR role_binding->>'operation'<>'return' THEN NULL ELSE jsonb_build_object('bookingId',latest_id,
      'state',latest,'revision',latest_revision,'resourceId',latest_resource,
      'returnedAt',returned_at,'returnedBy',returned_by,'returnedByName',returned_name) END,
    'live',CASE WHEN live_id IS NULL THEN NULL ELSE jsonb_build_object('bookingId',live_id,'state',live_state,
      'kind',live_kind,'revision',live_revision,'resourceId',live_resource,
      'agreed',jsonb_build_object('start',live_start,'end',live_end),
      'handedOverAt',started_at,'handedOverBy',started_by,'handedOverByName',started_name) END);
  RETURN answer;
EXCEPTION WHEN no_data_found OR too_many_rows THEN RAISE EXCEPTION 'booking.endpointUnavailable'; END $$;

CREATE FUNCTION north_star_internal.booking_record_hours(owner_entity text,owner_id uuid,slots text[])
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET timezone='UTC' AS $$
  -- `slots` null: every live booking. Else the roles whose hours the record's dates are; there one
  -- that is over and can still be handed over counts too, and is called noShow.
  WITH mine AS (SELECT f,upper(f.agreed_interval)<=north_star_internal.booking_now() AS over
    FROM platform.booking_commitments f JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key)
    WHERE (f.tenant_id,f.environment_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id())
      AND (o.entity_id,o.record_id)=(owner_entity,owner_id) AND (slots IS NULL OR f.slot_id=ANY(slots)) AND f.parent_id IS NULL
      AND f.binding->>'operation' IS DISTINCT FROM 'recordOutage')
  SELECT coalesce(jsonb_agg(jsonb_build_object('slotId',(f).slot_id,'state',CASE WHEN slots IS NOT NULL AND over AND (f).state='confirmed' THEN 'noShow' ELSE (f).state END,
      'start',lower((f).agreed_interval),'end',upper((f).agreed_interval)) ORDER BY (f).slot_id,(f).booking_id),'[]'::jsonb)
    FROM mine WHERE (f).state='inUse' OR ((f).state='hold' AND (f).deadline>north_star_internal.booking_now())
      OR ((f).state='confirmed' AND (slots IS NULL OR NOT over))
      OR (slots IS NOT NULL AND over AND north_star_internal.booking_may_go_out_late(f,north_star_internal.booking_now())) $$;
REVOKE ALL ON FUNCTION north_star_internal.booking_record_hours(text,uuid,text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION north_star_internal.booking_record_hours(text,uuid,text[]) TO north_star_module_runtime;
