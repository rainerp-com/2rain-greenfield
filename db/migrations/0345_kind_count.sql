-- KIND-COUNT-1: things booked by their name and things asked for by kind share one
-- count, also when the things are stock.
--
-- The count is the one of 0088: a kind is a class resource, its things are members, and
-- booking_solve_eligible says whether every promise can be kept. New here:
-- 1. chooseUnit in booking_apply_class (0131's text): whoever hands over picks one member.
--    The claim goes down by one, or ends with the last one, and a booking BY NAME of the
--    picked one stands in the role, with the same hours and state. From there on its hand-over,
--    stock, exchange and price are those of any named booking.
-- 2. The company chooses whether a booking that no longer fits is refused or only said.
--    booking_class_check and booking_check_class_confirm (0090) ask booking_class_warns, and
--    only when something does not fit, so every door follows the one answer.
-- 3. A member that arrives on a later day is taken until then (booking_unit_occupancy, 0088).
-- 4. booking_eligible_members (0091) asks its rule of the members alone.
-- 5. platform.booking_kind_short: which bookings by kind can no longer be served, in the order
--    in which they were asked for. It changes nothing and cancels nothing.
-- 6. staff_member_closed_part and staff_part_waits, each its last text (0343) with one line: the
--    new part stays closed for a signed-in owner until its own review.
-- No table, no grant beyond the one of the new read. CREATE OR REPLACE keeps the others.

-- Asked only when a promise is short. Every pick of one kind says the same (the compiler).
CREATE FUNCTION north_star_internal.booking_class_warns(class_key uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT FROM platform.booking_resources d
    JOIN platform.active_release_pointers a USING (tenant_id,environment_id)
    CROSS JOIN LATERAL jsonb_array_elements(north_star_internal.booking_projection(d.tenant_id,d.environment_id,a.release_id,
      'operationCatalogPayload')->'operations') op
    WHERE d.resource_key=booking_class_warns.class_key AND op->>'lifecycle'='active'
      AND op#>>'{booking,bindingVersion}'='booking.class/v1' AND op#>>'{booking,operation}'='chooseUnit'
      AND op#>>'{booking,resourceEntity}'=d.entity_id AND op#>>'{booking,short}'='warn')
$$;
REVOKE ALL ON FUNCTION north_star_internal.booking_class_warns(uuid) FROM PUBLIC;

-- The day from which a member is here, where its kind counts by a date of the thing. One
-- without a day is here. The day is the business's own, from its first minute.
CREATE FUNCTION north_star_internal.booking_member_arrivals(unit_keys uuid[]) RETURNS TABLE(unit_key uuid,arrives timestamptz)
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE kind record; spec jsonb; col text; zone text; BEGIN
  FOR kind IN SELECT DISTINCT c.tenant_id,c.environment_id,c.entity_id AS class_entity,u.entity_id AS member_entity,a.release_id
      FROM platform.booking_class_members m JOIN platform.booking_resources u ON u.resource_key=m.unit_key
      JOIN platform.booking_resources c ON c.resource_key=m.class_key
      JOIN platform.active_release_pointers a ON (a.tenant_id,a.environment_id)=(c.tenant_id,c.environment_id)
      WHERE m.unit_key=ANY(unit_keys) LOOP
    SELECT op#>>'{booking,countsFrom}' INTO col FROM jsonb_array_elements(north_star_internal.booking_projection(
        kind.tenant_id,kind.environment_id,kind.release_id,'operationCatalogPayload')->'operations') op
      WHERE op->>'lifecycle'='active' AND op#>>'{booking,operation}'='chooseUnit' AND op#>>'{booking,resourceEntity}'=kind.class_entity
        AND op#>>'{booking,memberEntity}'=kind.member_entity AND op->'booking' ? 'countsFrom' LIMIT 1;
    CONTINUE WHEN col IS NULL;
    SELECT value INTO spec FROM jsonb_array_elements(north_star_internal.booking_projection(
        kind.tenant_id,kind.environment_id,kind.release_id,'storageTargetPayload')->'entities')
      WHERE value->>'entityId'=kind.member_entity AND value->>'lifecycle'='active';
    SELECT value->>'physicalName' INTO col FROM jsonb_array_elements(spec->'columns') WHERE value->>'canonicalFieldId'=col;
    SELECT time_zone INTO zone FROM platform.inventory_tenant_calendars WHERE tenant_id=kind.tenant_id;
    -- A date nobody can read never makes a thing count that may not be here.
    IF col IS NULL OR zone IS NULL THEN RAISE EXCEPTION 'booking.unsupportedBinding'; END IF;
    RETURN QUERY EXECUTE format('SELECT u.resource_key,(m.%I::date)::timestamp AT TIME ZONE $4
        FROM platform.booking_resources u JOIN north_star_module.%I m ON (m.tenant_id,m.environment_id,m.record_id)=
          (u.tenant_id,u.environment_id,u.record_id)
        WHERE (u.tenant_id,u.environment_id)=($1,$2) AND u.resource_key=ANY($3) AND u.entity_id=$5 AND m.%I IS NOT NULL',
      col,spec->>'physicalTableName',col) USING kind.tenant_id,kind.environment_id,unit_keys,zone,kind.member_entity; END LOOP; END $$;
REVOKE ALL ON FUNCTION north_star_internal.booking_member_arrivals(uuid[]) FROM PUBLIC;

-- Fixed occupancy on unit diaries: direct claims, kit members, pins, maintenance, and the
-- days before a thing arrives.
CREATE OR REPLACE FUNCTION north_star_internal.booking_unit_occupancy(unit_keys uuid[], decision timestamptz)
RETURNS TABLE(unit_key uuid, win tstzrange) LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT c.resource_key, tstzrange(greatest(lower(c.occupied_interval),decision),
      CASE WHEN c.state='inUse' AND upper(c.occupied_interval)<=decision THEN NULL ELSE upper(c.occupied_interval) END,'[)')
  FROM platform.booking_commitments c WHERE c.resource_key=ANY(unit_keys) AND c.state IN ('hold','confirmed','inUse')
    AND NOT (c.state='hold' AND c.deadline<=decision) AND (upper(c.occupied_interval)>decision OR c.state='inUse')
  -- KIND-COUNT-1: not here yet.
  UNION ALL SELECT a.unit_key,tstzrange(decision,a.arrives,'[)')
  FROM north_star_internal.booking_member_arrivals(unit_keys) a WHERE a.arrives>decision
$$;

CREATE OR REPLACE FUNCTION north_star_internal.booking_class_check(classes uuid[], decision timestamptz, focus tstzrange, blocked_units uuid[], prior_answers jsonb) RETURNS void
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE c uuid; s record; BEGIN
  FOREACH c IN ARRAY coalesce(classes,'{}') LOOP
    SELECT * INTO s FROM north_star_internal.booking_class_solve(c,decision,focus,blocked_units,prior_short=>prior_answers->c::text);
    IF s.deficiency=0 THEN CONTINUE; END IF;
    -- KIND-COUNT-1: the company wants to be told, not stopped.
    IF north_star_internal.booking_class_warns(c) THEN CONTINUE; END IF;
    IF NOT s.exact OR prior_answers->c::text='null'::jsonb THEN RAISE EXCEPTION 'booking.classSearchLimit'; END IF;
    RAISE EXCEPTION 'booking.classCapacityTaken'; END LOOP; END $$;

CREATE OR REPLACE FUNCTION north_star_internal.booking_check_class_confirm(claim platform.booking_commitments,decision timestamptz,blocked_units uuid[])
RETURNS void LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE served record; others record; BEGIN
  IF claim.short_places>0 THEN RAISE EXCEPTION 'booking.classCapacityTaken'; END IF;
  SELECT * INTO served FROM north_star_internal.booking_class_solve(claim.resource_key,decision,claim.occupied_interval,blocked_units);
  IF served.deficiency=0 THEN RETURN; END IF;
  IF north_star_internal.booking_class_warns(claim.resource_key) THEN RETURN; END IF;
  SELECT * INTO others FROM north_star_internal.booking_class_solve(claim.resource_key,decision,claim.occupied_interval,blocked_units,
    omitted_claim=>claim.booking_id);
  IF NOT served.exact OR NOT others.exact THEN RAISE EXCEPTION 'booking.classSearchLimit'; END IF;
  IF served.deficiency>others.deficiency THEN RAISE EXCEPTION 'booking.classCapacityTaken'; END IF; END $$;

-- KIND-COUNT-1: the row of the kind itself stands among the resources and has not the field of
-- a thing; asked of it the rule found nothing and refused every booking by kind that must match.
CREATE OR REPLACE FUNCTION north_star_internal.booking_eligible_members(t uuid,e uuid,r uuid,storage jsonb,b jsonb,
  work uuid,work_company uuid,cls uuid) RETURNS uuid[]
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  -- The members first: the rule is only ever asked of them, whatever plan PostgreSQL takes.
  WITH members AS MATERIALIZED (SELECT u.* FROM platform.booking_class_members m JOIN platform.booking_resources u ON u.resource_key=m.unit_key
    WHERE m.class_key=cls AND (u.tenant_id,u.environment_id)=(t,e))
  SELECT CASE WHEN b IS NOT NULL THEN ARRAY(SELECT u.resource_key FROM members u
    WHERE north_star_internal.booking_eligible(t,e,r,storage,b,work,work_company,u.entity_id,u.record_id,u.company_id)
    ORDER BY u.resource_key) END
$$;

-- Whether two records of one type are lines of the same record.
CREATE FUNCTION north_star_internal.booking_same_parent(t uuid,e uuid,storage jsonb,entity text,one uuid,other uuid) RETURNS boolean
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE tab text; col text; same boolean; BEGIN
  SELECT value->>'physicalTableName' INTO tab FROM jsonb_array_elements(storage->'entities') WHERE value->>'entityId'=entity;
  SELECT value#>>'{relationColumn,physicalName}' INTO col FROM jsonb_array_elements(storage->'relations')
    WHERE value->>'sourceEntityId'=entity AND value->>'ownership'='parentScopedChild' LIMIT 1;
  IF tab IS NULL OR col IS NULL THEN RETURN false; END IF;
  EXECUTE format('SELECT count(DISTINCT %1$I)=1 AND count(%1$I)=2 FROM north_star_module.%2$I WHERE tenant_id=$1 AND environment_id=$2
    AND record_id IN ($3,$4)',col,tab) INTO same USING t,e,one,other;
  RETURN coalesce(same,false); END $$;
REVOKE ALL ON FUNCTION north_star_internal.booking_same_parent(uuid,uuid,jsonb,text,uuid,uuid) FROM PUBLIC;

CREATE OR REPLACE FUNCTION north_star_internal.booking_apply_class(t uuid,e uuid,r uuid,fence_number bigint,op jsonb,key uuid,input jsonb,actor jsonb)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp SET timezone='UTC' AS $$
DECLARE
  class_binding jsonb:=op->'booking'; command text:=class_binding->>'operation'; action text:=op->>'operationId';
  principal uuid:=nullif(current_setting('north_star.principal_id',true),'')::uuid;
  storage jsonb:=north_star_internal.booking_projection(t,e,r,'storageTargetPayload');
  member_binding jsonb; owner_id uuid:=(input->>'recordId')::uuid; class_record uuid;
  unit_record uuid:=(input->>'resourceId')::uuid; from_record uuid:=(input->>'fromResourceId')::uuid;
  expected_rev integer:=(input->>'expectedRevision')::integer;
  class_diary platform.booking_resources; unit_diary platform.booking_resources; from_diary platform.booking_resources;
  d platform.booking_resources; keys uuid[]; endpoint_keys uuid[]; owner_company uuid; company uuid; class_key uuid;
  owner_row platform.booking_owner_cursors; approval platform.booking_approval_grants; prior_receipt platform.booking_receipts;
  policy_version text; owner_table text; owner_revision bigint; decision timestamptz; calendar jsonb; term record;
  prior_fact platform.booking_commitments; fact platform.booking_commitments; place platform.booking_commitments;
  released platform.booking_commitments; prior_answers jsonb; now_answer record; auto boolean:=false; readmit boolean:=false;
  endpoint record; plans jsonb; pins uuid[]; missing jsonb; affected record; change_op jsonb; blocked_units uuid[];
  -- KIND-COUNT-1: the record that takes the picked one by name, and that role's own Hold.
  into_id uuid:=coalesce((nullif(input->>'intoRecordId',''))::uuid,owner_id); into_row platform.booking_owner_cursors; named jsonb;
  places integer; parents uuid[]; denied uuid[]:='{}'; denied_short integer:=0; latest integer; change text; result jsonb; receipt uuid:=gen_random_uuid(); BEGIN
  PERFORM north_star_internal.booking_require_isolation();
  IF command IS NULL OR command NOT IN ('assignUnit','releaseUnit','addMember','removeMember','recordOutage','chooseUnit')
    OR class_binding->>'kind' IS DISTINCT FROM 'class' OR class_binding->>'memberEntity' IS NULL OR class_binding->>'memberReadPermission' IS NULL
    OR (command IN ('addMember','removeMember') AND class_binding->>'ownerEntity' IS DISTINCT FROM class_binding->>'resourceEntity')
    THEN RAISE EXCEPTION 'booking.unsupportedBinding'; END IF;
  IF command='chooseUnit' THEN
    SELECT value INTO named FROM jsonb_array_elements(north_star_internal.booking_projection(t,e,r,'operationCatalogPayload')->'operations')
      WHERE value->>'operationId'=class_binding#>>'{names,holdOperationId}' AND value->>'lifecycle'='active';
    IF named#>>'{booking,operation}' IS DISTINCT FROM 'hold' OR named#>>'{booking,kind}' IS DISTINCT FROM 'unit'
      OR (named#>>'{booking,slotId}',named#>>'{booking,ownerEntity}',named#>>'{booking,resourceEntity}') IS DISTINCT FROM
        (class_binding#>>'{names,slotId}',class_binding->>'ownerEntity',class_binding->>'memberEntity')
      THEN RAISE EXCEPTION 'booking.unsupportedBinding'; END IF;
    IF unit_record IS NULL THEN RAISE EXCEPTION 'booking.kindPickRequired'; END IF; END IF;
  member_binding:=jsonb_build_object('resourceEntity',class_binding->>'memberEntity','kind','unit','unit',class_binding->>'unit','scale',0);
  -- Discovery reads identities only; everything is rechecked under the locks below.
  IF command IN ('assignUnit','releaseUnit','chooseUnit') THEN
    SELECT dc.record_id INTO STRICT class_record FROM platform.booking_commitments f
      JOIN platform.booking_resources dc USING (tenant_id,environment_id,resource_key)
      JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key)
      WHERE (f.tenant_id,f.environment_id,f.booking_id)=(t,e,(input->>'bookingId')::uuid) AND f.kind='class'
        AND (o.entity_id,o.record_id,f.slot_id,dc.entity_id)=(class_binding->>'ownerEntity',owner_id,class_binding->>'slotId',class_binding->>'resourceEntity');
  ELSIF command IN ('addMember','removeMember') THEN class_record:=owner_id; END IF;

  -- F3: a unit chosen for the caller is picked before any lock, then locked with its class
  -- in one ascending statement and rechecked. The class row is never held while waiting on it.
  IF command='assignUnit' AND unit_record IS NULL THEN
    auto:=true;
    SELECT (b.result->>'unitId')::uuid INTO unit_record FROM platform.booking_receipts b
      WHERE (b.tenant_id,b.environment_id,b.request_key,b.actor_id,b.operation_id)=(t,e,key,principal,action) AND NOT b.system_expiry;
    IF unit_record IS NULL THEN
    SELECT u.record_id INTO unit_record FROM platform.booking_commitments f JOIN platform.booking_resources cls ON cls.resource_key=f.resource_key JOIN platform.booking_resources u
      ON u.resource_key=north_star_internal.booking_class_pick(f,greatest(north_star_internal.booking_now(),cls.decision_floor),
        north_star_internal.booking_blocked_members(t,e,r,ARRAY[cls.resource_key]))
      WHERE (f.tenant_id,f.environment_id,f.booking_id)=(t,e,(input->>'bookingId')::uuid); END IF; END IF;
  IF from_record IS NOT NULL AND (command<>'assignUnit' OR from_record=unit_record) THEN RAISE EXCEPTION 'booking.unsupportedBinding'; END IF;
  FOR endpoint IN SELECT v.* FROM (VALUES (class_binding,class_record,'class'),(member_binding,unit_record,'unit'),
    (member_binding,from_record,'from')) v(binding,id,role) WHERE v.id IS NOT NULL
    ORDER BY v.binding->>'resourceEntity',v.id,v.role LOOP
    d:=north_star_internal.booking_register_resource(t,e,storage,endpoint.binding,endpoint.id);
    CASE endpoint.role WHEN 'class' THEN class_diary:=d; WHEN 'unit' THEN unit_diary:=d; ELSE from_diary:=d; END CASE; END LOOP;
  keys:=array_remove(ARRAY[class_diary.resource_key,unit_diary.resource_key,from_diary.resource_key],NULL);
  IF cardinality(keys)=0 THEN RAISE EXCEPTION 'booking.endpointUnavailable'; END IF;
  endpoint_keys:=keys; keys:=north_star_internal.booking_lock_diaries(keys);
  PERFORM pg_advisory_xact_lock(hashtextextended(t::text||e::text||key::text,0));
  IF command='recordOutage' THEN
    -- The class lock stabilizes the possible parents, including anonymous demand.
    -- Lock their module records and ancestor scopes in the ordinary endpoint order.
    SELECT jsonb_agg(jsonb_build_object('binding',jsonb_build_object('ownerEntity',x.entity,'resourceEntity',unit_diary.entity_id),
      'member',jsonb_build_object('recordId',x.id),'target',unit_record)) INTO plans FROM (
      SELECT class_binding->>'ownerEntity' AS entity,owner_id AS id
      UNION SELECT o.entity_id,o.record_id FROM platform.booking_commitments c JOIN platform.booking_owner_cursors o USING(owner_key)
        WHERE c.resource_key=ANY(keys) AND c.kind='class' AND c.state IN ('hold','confirmed')) x;
    PERFORM north_star_internal.booking_lock_kit_endpoints(t,e,storage,plans);
  ELSIF command='chooseUnit' THEN
    -- The record that asked and the one that takes it, in the same one order.
    SELECT jsonb_agg(jsonb_build_object('binding',jsonb_build_object('ownerEntity',class_binding->>'ownerEntity','resourceEntity',x.entity),
      'member',jsonb_build_object('recordId',x.owner),'target',x.id)) INTO plans FROM (
      SELECT DISTINCT o.id AS owner,v.entity,v.id FROM unnest(ARRAY[owner_id,into_id]) o(id)
        CROSS JOIN (VALUES (class_binding->>'resourceEntity',class_record),(class_binding->>'memberEntity',unit_record)) v(entity,id)) x;
    PERFORM north_star_internal.booking_lock_kit_endpoints(t,e,storage,plans);
  ELSE PERFORM north_star_internal.booking_lock_resource_endpoints(t,e,storage,class_binding->>'ownerEntity',owner_id,endpoint_keys); END IF;
  owner_company:=north_star_internal.booking_endpoint(t,e,storage,class_binding->>'ownerEntity',owner_id,false);
  IF into_id<>owner_id THEN
    -- Onto another line of the same record only: same company, same parent.
    IF north_star_internal.booking_endpoint(t,e,storage,class_binding->>'ownerEntity',into_id,false) IS DISTINCT FROM owner_company
      OR NOT north_star_internal.booking_same_parent(t,e,storage,class_binding->>'ownerEntity',owner_id,into_id)
      THEN RAISE EXCEPTION 'booking.kindOtherRecord'; END IF; END IF;
  policy_version:=platform.lock_current_policy_epoch(t,e)::text;
  IF actor->>'policyVersion' IS DISTINCT FROM 'northstar.current-policy/'||policy_version THEN RAISE EXCEPTION 'booking.stalePolicy'; END IF;
  PERFORM north_star_internal.booking_require_permission(t,e,principal,owner_company,op->>'permissionId',class_binding->>'ownerEntity',coalesce(op->'excludedRoleKeys','[]'));
  PERFORM north_star_internal.booking_require_permission(t,e,principal,owner_company,class_binding->>'ownerReadPermission',class_binding->>'ownerEntity');
  -- Each endpoint in its own stored company. A claim or an outage may use a unit that is
  -- shared or the owner's (F5); a class may hold shared units and its own company's units.
  FOR d IN SELECT * FROM platform.booking_resources WHERE resource_key=ANY(endpoint_keys) ORDER BY resource_key LOOP
    company:=north_star_internal.booking_endpoint(t,e,storage,d.entity_id,d.record_id,false);
    IF company IS DISTINCT FROM d.company_id OR (d.kind,d.unit,d.quantity_scale) IS DISTINCT FROM
      (CASE WHEN d.resource_key=class_diary.resource_key THEN 'class' ELSE 'unit' END,class_binding->>'unit',0)
      OR (company IS NOT NULL AND company IS DISTINCT FROM owner_company
        AND NOT (command IN ('addMember','removeMember') AND owner_company IS NULL))
      THEN RAISE EXCEPTION 'booking.endpointUnavailable'; END IF;
    PERFORM north_star_internal.booking_require_permission(t,e,principal,company,
      CASE WHEN d.resource_key=class_diary.resource_key THEN class_binding->>'resourceReadPermission' ELSE class_binding->>'memberReadPermission' END,d.entity_id); END LOOP;
  SELECT g.* INTO approval FROM platform.booking_approval_grants g WHERE g.grant_id=(actor->>'approvalGrantId')::uuid
    AND (g.tenant_id,g.environment_id,g.principal_id,g.release_id,g.fence,g.operation_id,g.request_key,g.input,g.channel)=
      (t,e,principal,r,fence_number,action,key,booking_apply_class.input,actor->>'channel') FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'booking.approvalRequired'; END IF;
  actor:=actor||jsonb_build_object('approvingHumanId',approval.human_id);
  SELECT * INTO prior_receipt FROM platform.booking_receipts WHERE NOT system_expiry AND (tenant_id,environment_id,request_key)=(t,e,key);
  IF FOUND THEN
    IF (prior_receipt.actor_id,prior_receipt.operation_id,prior_receipt.input,prior_receipt.release_id)
      IS DISTINCT FROM (principal,action,input,r) THEN RAISE EXCEPTION 'booking.requestKeyConflict'; END IF;
    IF auto AND prior_receipt.result->>'unitId' IS DISTINCT FROM unit_record::text THEN
      RAISE EXCEPTION 'booking.endpointChanged' USING ERRCODE='40001'; END IF;
    RETURN prior_receipt.result; END IF;
  IF approval.consumed THEN RAISE EXCEPTION 'booking.approvalSpent'; END IF;
  UPDATE platform.booking_approval_grants SET consumed=true WHERE grant_id=approval.grant_id;
  SELECT value->>'physicalTableName' INTO STRICT owner_table FROM jsonb_array_elements(storage->'entities') WHERE value->>'entityId'=class_binding->>'ownerEntity';
  EXECUTE format('SELECT revision FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3',owner_table)
    INTO STRICT owner_revision USING t,e,owner_id;
  IF owner_revision IS DISTINCT FROM (input->>'expectedOwnerRevision')::bigint THEN RAISE EXCEPTION 'booking.staleOwnerRevision'; END IF;
  IF command='chooseUnit' THEN
    -- The stages in which the role books are asked of the record that takes it.
    IF NOT north_star_internal.booking_owner_state_allowed(t,e,storage,class_binding->>'ownerEntity','hold',named->'precondition',into_id)
      THEN RAISE EXCEPTION 'booking.ownerStateNotAllowed'; END IF;
    INSERT INTO platform.booking_owner_cursors (tenant_id,environment_id,entity_id,company_id,record_id)
      VALUES (t,e,class_binding->>'ownerEntity',owner_company,into_id) ON CONFLICT DO NOTHING;
    SELECT * INTO STRICT into_row FROM platform.booking_owner_cursors WHERE (tenant_id,environment_id,entity_id,record_id)=(t,e,class_binding->>'ownerEntity',into_id); END IF;
  IF command NOT IN ('addMember','removeMember') THEN
    INSERT INTO platform.booking_owner_cursors (tenant_id,environment_id,entity_id,company_id,record_id)
      VALUES (t,e,class_binding->>'ownerEntity',owner_company,owner_id) ON CONFLICT DO NOTHING;
    SELECT * INTO STRICT owner_row FROM platform.booking_owner_cursors WHERE (tenant_id,environment_id,entity_id,record_id)=(t,e,class_binding->>'ownerEntity',owner_id); END IF;
  PERFORM 1 FROM platform.booking_owner_cursors o WHERE o.owner_key IN (owner_row.owner_key,into_row.owner_key) OR EXISTS
    (SELECT FROM platform.booking_commitments f WHERE f.resource_key=ANY(keys) AND f.state IN ('hold','confirmed') AND f.owner_key=o.owner_key)
    ORDER BY o.owner_key FOR UPDATE;
  SELECT greatest(north_star_internal.booking_now(),max(decision_floor)) INTO decision FROM platform.booking_resources WHERE resource_key=ANY(keys);
  UPDATE platform.booking_resources SET decision_floor=decision WHERE resource_key=ANY(keys);
  FOR d IN SELECT * FROM platform.booking_resources WHERE resource_key=ANY(keys) ORDER BY resource_key LOOP
    PERFORM north_star_internal.booking_expire(d.resource_key,decision); END LOOP;
  /* Refusals return a typed result, so due history commits even when the command loses. */ BEGIN
    IF class_diary.resource_key IS NOT NULL THEN
      PERFORM north_star_internal.booking_bind_class(t,e,r,class_diary.resource_key,class_binding); END IF;
    IF command IN ('assignUnit','releaseUnit','chooseUnit') THEN
      SELECT * INTO STRICT prior_fact FROM platform.booking_commitments WHERE (tenant_id,environment_id,booking_id,owner_key,resource_key)=
        (t,e,(input->>'bookingId')::uuid,owner_row.owner_key,class_diary.resource_key);
      IF prior_fact.state NOT IN ('hold','confirmed','inUse') THEN RAISE EXCEPTION 'booking.closed'; END IF;
      IF expected_rev IS DISTINCT FROM prior_fact.revision THEN RAISE EXCEPTION 'booking.staleRevision'; END IF;
      IF prior_fact.state='inUse' OR upper(prior_fact.occupied_interval)<=decision THEN RAISE EXCEPTION 'booking.invalidState'; END IF;
      SELECT count(*) INTO places FROM platform.booking_commitments p
        WHERE (p.tenant_id,p.environment_id,p.parent_id)=(t,e,prior_fact.booking_id) AND p.state<>'cancelled'; END IF;
    CASE command
    WHEN 'assignUnit' THEN
      IF unit_diary.resource_key IS NULL THEN RAISE EXCEPTION 'booking.classUnitTaken'; END IF;
      IF NOT EXISTS (SELECT FROM platform.booking_class_members m WHERE (m.unit_key,m.class_key)=(unit_diary.resource_key,class_diary.resource_key))
        THEN RAISE EXCEPTION 'booking.classMemberRequired'; END IF;
      PERFORM north_star_internal.booking_require_unblocked(t,e,r,class_diary.entity_id,class_diary.record_id,class_diary.company_id);
      blocked_units:=north_star_internal.booking_blocked_members(t,e,r,ARRAY[class_diary.resource_key]);
      IF auto AND unit_diary.resource_key=ANY(blocked_units) THEN RAISE EXCEPTION 'booking.tryAgain'; END IF;
      prior_answers:=north_star_internal.booking_class_before(ARRAY[class_diary.resource_key],decision,prior_fact.occupied_interval,blocked_units);
      IF from_diary.resource_key IS NOT NULL THEN
        UPDATE platform.booking_commitments SET state='cancelled' WHERE (tenant_id,environment_id,parent_id,resource_key)=
          (t,e,prior_fact.booking_id,from_diary.resource_key) AND state<>'cancelled' RETURNING * INTO released;
        IF NOT FOUND THEN RAISE EXCEPTION 'booking.classUnitNotAssigned'; END IF;
        places:=places-1; END IF;
      IF prior_fact.quantity-prior_fact.short_places-places<=0 THEN
        IF prior_fact.short_places=0 THEN RAISE EXCEPTION 'booking.classFullyAssigned'; END IF;
        readmit:=true; END IF;
      UPDATE platform.booking_commitments SET revision=revision+1,short_places=short_places-CASE WHEN readmit THEN 1 ELSE 0 END
        WHERE (tenant_id,environment_id,booking_id)=(t,e,prior_fact.booking_id) RETURNING * INTO STRICT fact;
      INSERT INTO platform.booking_commitments (tenant_id,environment_id,owner_key,slot_id,resource_key,kind,assigned_unit_key,parent_id,
        fulfilment_mode,binding,calendar,entered_interval,agreed_interval,occupied_interval,quantity,unit,state,deadline,revision)
        VALUES (t,e,fact.owner_key,fact.slot_id,unit_diary.resource_key,'unit',unit_diary.resource_key,fact.booking_id,
          fact.fulfilment_mode,fact.binding,fact.calendar,fact.entered_interval,fact.agreed_interval,fact.occupied_interval,1,
          unit_diary.unit,fact.state,fact.deadline,fact.revision) RETURNING * INTO STRICT place;
      /* The witness may be stale by the time the locks are held: an auto-pick retries. */ BEGIN
        PERFORM north_star_internal.booking_class_check(ARRAY[class_diary.resource_key],decision,prior_fact.occupied_interval,blocked_units,prior_answers);
      EXCEPTION WHEN raise_exception THEN IF auto AND SQLERRM='booking.classCapacityTaken' THEN RAISE EXCEPTION 'booking.tryAgain'; END IF; RAISE; END;
      result:=north_star_internal.booking_record_set(t,e,ARRAY[fact.booking_id],fact.booking_id,r,actor,action,key,input,decision,decision,
        jsonb_build_object('placeId',place.booking_id,'unitId',unit_record,'placesNamed',places+1,'shortPlaces',fact.short_places));
      IF released.booking_id IS NOT NULL THEN
        INSERT INTO platform.booking_class_assignments VALUES (t,e,fact.booking_id,fact.revision,released.booking_id,released.resource_key,'released',input->>'reason',decision); END IF;
      INSERT INTO platform.booking_class_assignments VALUES (t,e,fact.booking_id,fact.revision,place.booking_id,place.resource_key,
        CASE WHEN readmit THEN 'readmitted' ELSE 'assigned' END,input->>'reason',decision);
      RETURN result;
    WHEN 'chooseUnit' THEN
      IF NOT EXISTS (SELECT FROM platform.booking_class_members m WHERE (m.unit_key,m.class_key)=(unit_diary.resource_key,class_diary.resource_key))
        THEN RAISE EXCEPTION 'booking.classMemberRequired'; END IF;
      IF prior_fact.quantity-prior_fact.short_places-places<=0 THEN RAISE EXCEPTION 'booking.classFullyAssigned'; END IF;
      PERFORM north_star_internal.booking_require_unblocked(t,e,r,unit_diary.entity_id,unit_diary.record_id,unit_diary.company_id);
      IF EXISTS (SELECT FROM north_star_internal.booking_member_arrivals(ARRAY[unit_diary.resource_key]) x
        WHERE x.arrives>greatest(lower(prior_fact.occupied_interval),decision)) THEN RAISE EXCEPTION 'booking.kindNotArrived'; END IF;
      blocked_units:=north_star_internal.booking_blocked_members(t,e,r,ARRAY[class_diary.resource_key]);
      prior_answers:=north_star_internal.booking_class_before(ARRAY[class_diary.resource_key],decision,prior_fact.occupied_interval,blocked_units);
      -- One less is asked for before one more is booked by name: the count never sees both.
      UPDATE platform.booking_commitments SET revision=revision+1,quantity=CASE WHEN quantity>1 THEN quantity-1 ELSE quantity END,
          state=CASE WHEN quantity>1 THEN state ELSE 'cancelled' END
        WHERE (tenant_id,environment_id,booking_id)=(t,e,prior_fact.booking_id) RETURNING * INTO STRICT fact;
      INSERT INTO platform.booking_commitments (tenant_id,environment_id,owner_key,slot_id,resource_key,kind,assigned_unit_key,
        fulfilment_mode,binding,calendar,entered_interval,agreed_interval,occupied_interval,quantity,unit,state,deadline,revision)
        VALUES (t,e,into_row.owner_key,named#>>'{booking,slotId}',unit_diary.resource_key,'unit',unit_diary.resource_key,
          named#>>'{booking,fulfilmentMode}',named->'booking',prior_fact.calendar,prior_fact.entered_interval,prior_fact.agreed_interval,
          prior_fact.occupied_interval,1,unit_diary.unit,prior_fact.state,prior_fact.deadline,1) RETURNING * INTO STRICT place;
      PERFORM north_star_internal.booking_check_remaining(unit_diary,decision,
        tstzrange(greatest(decision,lower(place.occupied_interval)),upper(place.occupied_interval),'[)'));
      PERFORM north_star_internal.booking_class_check(ARRAY[class_diary.resource_key],decision,prior_fact.occupied_interval,blocked_units,prior_answers);
      RETURN north_star_internal.booking_record_set(t,e,ARRAY[fact.booking_id,place.booking_id],place.booking_id,r,actor,action,key,input,decision,decision,
        jsonb_build_object('unitId',unit_record,'stillAsked',CASE WHEN fact.state='cancelled' THEN 0 ELSE fact.quantity::integer END));
    WHEN 'releaseUnit' THEN
      UPDATE platform.booking_commitments SET state='cancelled' WHERE (tenant_id,environment_id,parent_id,resource_key)=
        (t,e,prior_fact.booking_id,unit_diary.resource_key) AND state<>'cancelled' RETURNING * INTO released;
      IF NOT FOUND THEN RAISE EXCEPTION 'booking.classUnitNotAssigned'; END IF;
      UPDATE platform.booking_commitments SET revision=revision+1
        WHERE (tenant_id,environment_id,booking_id)=(t,e,prior_fact.booking_id) RETURNING * INTO STRICT fact;
      result:=north_star_internal.booking_record_set(t,e,ARRAY[fact.booking_id],fact.booking_id,r,actor,action,key,input,decision,decision,
        jsonb_build_object('placeId',released.booking_id,'unitId',unit_record,'placesNamed',places-1,'shortPlaces',fact.short_places));
      INSERT INTO platform.booking_class_assignments VALUES (t,e,fact.booking_id,fact.revision,released.booking_id,released.resource_key,'released',input->>'reason',decision);
      RETURN result;
    WHEN 'addMember','removeMember' THEN
      IF unit_diary.resource_key IS NULL THEN RAISE EXCEPTION 'booking.endpointUnavailable'; END IF;
      IF nullif(trim(input->>'reason'),'') IS NULL THEN RAISE EXCEPTION 'booking.reasonRequired'; END IF;
      SELECT coalesce(max(mc.revision),0) INTO latest FROM platform.booking_class_membership_changes mc
        WHERE (mc.tenant_id,mc.environment_id,mc.class_key)=(t,e,class_diary.resource_key);
      -- KIND-COUNT-1: `asNow`, whatever else joined or left the kind since the page was read.
      IF input->'asNow' IS DISTINCT FROM 'true'::jsonb AND expected_rev IS DISTINCT FROM latest THEN RAISE EXCEPTION 'booking.staleRevision'; END IF;
      IF command='addMember' THEN
        -- One class per unit: the unit key is the membership's primary key.
        IF EXISTS (SELECT FROM platform.booking_class_members WHERE unit_key=unit_diary.resource_key) THEN RAISE EXCEPTION 'booking.classMemberExists'; END IF;
        INSERT INTO platform.booking_class_member_rows (tenant_id,environment_id,unit_key,class_key,added_revision)
          VALUES (t,e,unit_diary.resource_key,class_diary.resource_key,latest+1);
        change:='added';
      ELSE
        IF NOT EXISTS (SELECT FROM platform.booking_class_members m WHERE (m.unit_key,m.class_key)=(unit_diary.resource_key,class_diary.resource_key))
          THEN RAISE EXCEPTION 'booking.classMemberRequired'; END IF;
        IF EXISTS (SELECT FROM platform.booking_commitments p WHERE p.resource_key=unit_diary.resource_key AND p.parent_id IS NOT NULL
          AND p.state IN ('hold','confirmed','inUse')) THEN RAISE EXCEPTION 'booking.classMemberAssigned'; END IF;
        -- F2: the class must still keep every promise without this member.
        blocked_units:=north_star_internal.booking_blocked_members(t,e,r,ARRAY[class_diary.resource_key]);
        prior_answers:=north_star_internal.booking_class_before(ARRAY[class_diary.resource_key],decision,tstzrange(decision,NULL,'[)'),blocked_units);
        UPDATE platform.booking_class_member_rows SET removed_revision=latest+1 WHERE unit_key=unit_diary.resource_key AND removed_revision IS NULL;
        PERFORM north_star_internal.booking_class_check(ARRAY[class_diary.resource_key],decision,tstzrange(decision,NULL,'[)'),blocked_units,prior_answers);
        change:='removed'; END IF;
      INSERT INTO platform.booking_class_membership_changes VALUES (t,e,class_diary.resource_key,latest+1,unit_diary.resource_key,change,input->>'reason',decision,receipt);
      RETURN north_star_internal.booking_evidence(t,e,r,actor,action,key,input,receipt,class_diary.resource_key,latest+1,
        CASE WHEN latest>0 THEN jsonb_build_object('membershipRevision',latest) END,
        jsonb_build_object('membershipRevision',latest+1,'unitKey',unit_diary.resource_key,'change',change),decision,'booking.membershipChanged',
        jsonb_build_object('classKey',class_diary.resource_key,'membershipRevision',latest+1,'unitKey',unit_diary.resource_key,'change',change),
        jsonb_build_object('resourceKey',class_diary.resource_key,'revision',latest+1,'unitKey',unit_diary.resource_key,'change',change));
    WHEN 'recordOutage' THEN
      SELECT m.class_key INTO class_key FROM platform.booking_class_members m WHERE m.unit_key=unit_diary.resource_key;
      IF class_key IS NULL OR NOT (class_key=ANY(keys)) THEN RAISE EXCEPTION 'booking.classMemberRequired'; END IF;
      IF nullif(trim(input->>'reason'),'') IS NULL THEN RAISE EXCEPTION 'booking.reasonRequired'; END IF;
      IF expected_rev IS DISTINCT FROM 0 THEN RAISE EXCEPTION 'booking.staleRevision'; END IF;
      SELECT jsonb_build_object('id',tenant_id,'zone',time_zone,'boundary',business_day_boundary) INTO STRICT calendar
        FROM platform.inventory_tenant_calendars WHERE tenant_id=t;
      SELECT * INTO term FROM north_star_internal.booking_resolve_window(input->'interval',calendar,decision,NULL);
      PERFORM north_star_internal.booking_bind_class(t,e,r,class_key,class_binding);
      blocked_units:=north_star_internal.booking_blocked_members(t,e,r,ARRAY[class_key]);
      prior_answers:=north_star_internal.booking_class_before(ARRAY[class_key],decision,term.occupied,blocked_units);
      -- Physical possession survives the outage. Its overlap is a visible conflict.
      -- F4: the outage always records. A place whose owner the caller may not change in
      -- that owner's own company stays on the unit and reads as a conflict with the
      -- outage (never healthy); only authorized owners lose or re-home places.
      FOR affected IN SELECT DISTINCT c.booking_id,c.slot_id,c.binding,o.entity_id,o.record_id,o.company_id
        FROM platform.booking_commitments p JOIN platform.booking_commitments c ON c.booking_id=p.parent_id
        JOIN platform.booking_owner_cursors o ON o.owner_key=c.owner_key
        WHERE p.resource_key=unit_diary.resource_key AND p.parent_id IS NOT NULL AND p.state IN ('hold','confirmed')
          AND p.occupied_interval && term.occupied ORDER BY c.booking_id LOOP
        IF NOT north_star_internal.booking_outage_owner_allowed(t,e,r,storage,principal,class_binding,unit_diary.entity_id,
          affected.entity_id,affected.record_id,affected.company_id,affected.slot_id,affected.binding)
          THEN denied:=denied||affected.booking_id; END IF; END LOOP;
      WITH released_pins AS (UPDATE platform.booking_commitments p SET state='cancelled'
        WHERE p.resource_key=unit_diary.resource_key AND p.parent_id IS NOT NULL AND p.state IN ('hold','confirmed')
          AND p.occupied_interval && term.occupied AND NOT (p.parent_id=ANY(denied)) RETURNING p.booking_id)
        SELECT ARRAY(SELECT booking_id FROM released_pins ORDER BY booking_id) INTO pins;
      IF cardinality(pins)>64 THEN RAISE EXCEPTION 'booking.lockSetLimit'; END IF;
      INSERT INTO platform.booking_commitments (tenant_id,environment_id,owner_key,slot_id,resource_key,kind,assigned_unit_key,
        fulfilment_mode,binding,calendar,entered_interval,agreed_interval,occupied_interval,quantity,unit,state,deadline,revision)
        VALUES (t,e,owner_row.owner_key,class_binding->>'slotId',unit_diary.resource_key,'unit',unit_diary.resource_key,
          class_binding->>'fulfilmentMode',class_binding,calendar,input->'interval',term.agreed,term.occupied,1,unit_diary.unit,'confirmed',
          upper(term.occupied),1) RETURNING * INTO STRICT fact;
      SELECT * INTO now_answer FROM north_star_internal.booking_class_solve(class_key,decision,term.occupied,blocked_units,
        prior_short=>prior_answers->class_key::text);
      -- An incomplete search is reported explicitly. Only an exact witness decides
      -- which customers lose places; persisted shorts never migrate between claims.
      missing:=CASE WHEN now_answer.exact THEN north_star_internal.booking_missing_places(now_answer.place_claims,now_answer.place_units)
        ELSE '{}'::jsonb END;
      parents:=ARRAY(SELECT p.parent_id FROM platform.booking_commitments p WHERE p.booking_id=ANY(pins)
        UNION SELECT jsonb_object_keys(missing)::uuid ORDER BY 1);
      FOR affected IN SELECT c.booking_id,c.revision,c.slot_id,c.binding,o.entity_id,o.record_id,o.company_id
        FROM platform.booking_commitments c JOIN platform.booking_owner_cursors o USING(owner_key)
        WHERE c.booking_id=ANY(parents) ORDER BY c.booking_id LOOP
        IF affected.booking_id=ANY(denied) OR NOT north_star_internal.booking_outage_owner_allowed(t,e,r,storage,principal,class_binding,
          unit_diary.entity_id,affected.entity_id,affected.record_id,affected.company_id,affected.slot_id,affected.binding) THEN
          -- An unauthorized owner with no released pin keeps its claim unchanged; the
          -- class read reports its unhomed place as a conflict.
          denied:=denied||affected.booking_id; CONTINUE; END IF;
        UPDATE platform.booking_commitments SET revision=revision+1,
          short_places=short_places+coalesce((missing->>affected.booking_id::text)::integer,0)
          WHERE booking_id=affected.booking_id AND revision=affected.revision;
        IF NOT FOUND THEN RAISE EXCEPTION 'booking.staleRevision'; END IF; END LOOP;
      parents:=ARRAY(SELECT x FROM unnest(parents) x WHERE NOT (x=ANY(denied)) ORDER BY x);
      SELECT coalesce(sum(m.value::integer),0) INTO denied_short FROM jsonb_each_text(missing) m WHERE m.key::uuid=ANY(denied);
      missing:=missing-ARRAY(SELECT x::text FROM unnest(denied) x);
      INSERT INTO platform.booking_class_assignments SELECT t,e,p.parent_id,c.revision,p.booking_id,p.resource_key,'released',input->>'reason',decision
        FROM platform.booking_commitments p JOIN platform.booking_commitments c ON c.booking_id=p.parent_id WHERE p.booking_id=ANY(pins);
      -- Name the released pin in assignment history when that claim lost a place.
      -- Anonymous losses are recorded by count in the same claim revision.
      INSERT INTO platform.booking_class_assignments SELECT t,e,p.parent_id,c.revision,p.booking_id,p.resource_key,'short',input->>'reason',decision
        FROM platform.booking_commitments p JOIN platform.booking_commitments c ON c.booking_id=p.parent_id
        WHERE p.booking_id=ANY(pins) AND missing ? p.parent_id::text;
      result:=north_star_internal.booking_record_set(t,e,ARRAY[fact.booking_id]||parents,fact.booking_id,r,actor,action,key,input,decision,decision,
        jsonb_build_object('releasedPlaces',cardinality(pins),'shortPlaces',(SELECT coalesce(sum(value::integer),0) FROM jsonb_each_text(missing)),
          'conflictPlaces',denied_short+(SELECT count(*) FROM platform.booking_commitments p WHERE p.resource_key=unit_diary.resource_key
            AND p.parent_id IS NOT NULL AND p.state IN ('hold','confirmed','inUse') AND (p.occupied_interval && term.occupied
              OR (p.state='inUse' AND upper(p.occupied_interval)<=decision AND tstzrange(lower(p.occupied_interval),NULL,'[)') && term.occupied))),
          'limit',NOT now_answer.exact));
      RETURN result; END CASE;
  EXCEPTION WHEN exclusion_violation THEN
      RETURN jsonb_build_object('refused',CASE WHEN command IN ('assignUnit','chooseUnit') THEN 'booking.classUnitTaken' ELSE 'booking.noLongerAvailable' END);
    WHEN unique_violation THEN IF SQLERRM LIKE '%booking_live_owner_slot%' THEN RETURN jsonb_build_object('refused','booking.slotOccupied'); END IF;
      IF SQLERRM LIKE '%booking_class_member_current%' THEN RETURN jsonb_build_object('refused','booking.classMemberExists'); END IF; RAISE;
    WHEN raise_exception THEN IF SQLERRM LIKE 'booking.%' AND SQLERRM <> 'booking.evidenceMismatch' THEN RETURN jsonb_build_object('refused',SQLERRM); END IF; RAISE; END;
EXCEPTION WHEN no_data_found OR too_many_rows THEN RAISE EXCEPTION 'booking.endpointUnavailable'; END $$;

-- The same question as booking_require_permission, answered instead of refused.
CREATE FUNCTION north_star_internal.booking_may(t uuid,e uuid,actor uuid,company uuid,permission text,resource text) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT permission IS NOT NULL AND EXISTS (SELECT FROM platform.current_policy_memberships m
    JOIN platform.current_policy_roles ro USING (tenant_id,environment_id,role_id)
    JOIN platform.current_policy_permission_grants g USING (tenant_id,environment_id,role_id)
    WHERE (m.tenant_id,m.environment_id,m.principal_id)=(t,e,actor)
      AND m.revoked_at IS NULL AND ro.revoked_at IS NULL AND g.revoked_at IS NULL
      AND (m.legal_entity_id IS NULL OR m.legal_entity_id=company) AND (g.permission_id,g.resource_id)=(permission,resource))
$$;
REVOKE ALL ON FUNCTION north_star_internal.booking_may(uuid,uuid,uuid,uuid,text,text) FROM PUBLIC;

-- KIND-COUNT-1: the bookings by kind that can no longer be served, for whoever may see how many
-- are free. A booking is named only to a person who may read the record and its bookings; of the
-- others only the number is said. `owner` or `kind` narrows it to one record. The first who asked
-- is served first, so the same loss always names the same bookings.
CREATE FUNCTION platform.booking_kind_short(r uuid,fence_number bigint,company uuid,owner uuid,kind uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET timezone='UTC' AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  principal uuid:=nullif(current_setting('north_star.principal_id',true),'')::uuid;
  ops jsonb; queries jsonb; d record; asked record; answer record; blocked uuid[]; as_of timestamptz;
  waiting jsonb; missing integer; named boolean; rows jsonb:='[]'; hidden integer:=0; unsure integer:=0; BEGIN
  IF principal IS NULL OR company IS NULL OR NOT EXISTS (SELECT FROM platform.active_release_pointers
    WHERE (tenant_id,environment_id,release_id,fence)=(t,e,r,fence_number)) THEN RAISE EXCEPTION 'booking.staleRelease'; END IF;
  SELECT coalesce(jsonb_agg(op),'[]') INTO ops FROM jsonb_array_elements(
      north_star_internal.booking_projection(t,e,r,'operationCatalogPayload')->'operations') op
    WHERE op->>'lifecycle'='active' AND op#>>'{booking,operation}'='chooseUnit';
  IF ops='[]' THEN RETURN jsonb_build_object('short',rows,'hidden',0,'unsure',0); END IF;
  queries:=north_star_internal.booking_projection(t,e,r,'queryCatalogPayload')->'queries';
  FOR d IN SELECT c.*,(SELECT op#>>'{booking,resourceReadPermission}' FROM jsonb_array_elements(ops) op
        WHERE op#>>'{booking,resourceEntity}'=c.entity_id LIMIT 1) AS reads,
      (SELECT q->>'permissionId' FROM jsonb_array_elements(queries) q WHERE q->>'lifecycle'='active' AND q->>'sourceEntityId'=c.entity_id
        AND q#>>'{readModel,capability,targetId}'='northstar.booking:capability.availability' LIMIT 1) AS counts
      FROM platform.booking_resources c WHERE (c.tenant_id,c.environment_id,c.kind)=(t,e,'class')
        AND (c.company_id IS NULL OR c.company_id=booking_kind_short.company) AND (booking_kind_short.kind IS NULL OR c.record_id=booking_kind_short.kind)
        AND EXISTS (SELECT FROM jsonb_array_elements(ops) op WHERE op#>>'{booking,resourceEntity}'=c.entity_id)
        AND EXISTS (SELECT FROM platform.booking_commitments f JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key)
          WHERE f.resource_key=c.resource_key AND f.kind='class' AND f.state IN ('hold','confirmed','inUse')
            AND (booking_kind_short.owner IS NULL OR o.record_id=booking_kind_short.owner))
      ORDER BY c.entity_id,c.record_id LIMIT 200 LOOP
    CONTINUE WHEN NOT north_star_internal.booking_may(t,e,principal,d.company_id,d.reads,d.entity_id)
      OR NOT north_star_internal.booking_may(t,e,principal,d.company_id,d.counts,d.entity_id);
    as_of:=greatest(north_star_internal.booking_now(),d.decision_floor);
    blocked:=north_star_internal.booking_blocked_members(t,e,r,ARRAY[d.resource_key]);
    SELECT * INTO answer FROM north_star_internal.booking_class_solve(d.resource_key,as_of,tstzrange(as_of,NULL,'[)'),blocked);
    CONTINUE WHEN answer.deficiency=0;
    IF answer.deficiency IS NULL OR NOT answer.exact THEN unsure:=unsure+1; CONTINUE; END IF;
    -- Everybody waits; then one after the other is asked for, the first who asked first. What the
    -- count cannot place for the next one is short, and stays out for those behind it.
    SELECT coalesce(jsonb_object_agg(x.claim::text,x.places),'{}') INTO waiting FROM north_star_internal.booking_class_demand(d.resource_key,as_of) x;
    FOR asked IN SELECT x.*,f.agreed_interval,f.slot_id,f.binding,o.entity_id AS owner_type,o.record_id AS owner_id,o.company_id
        FROM north_star_internal.booking_class_demand(d.resource_key,as_of) x JOIN platform.booking_commitments f ON f.booking_id=x.claim
        JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key)
        JOIN platform.booking_history h ON (h.tenant_id,h.environment_id,h.booking_id,h.revision)=(t,e,x.claim,1)
        ORDER BY h.recorded_at,x.claim LOOP
      waiting:=waiting-asked.claim::text;
      SELECT * INTO answer FROM north_star_internal.booking_class_solve(d.resource_key,as_of,tstzrange(as_of,NULL,'[)'),blocked,prior_short=>waiting);
      IF answer.deficiency IS NULL OR NOT answer.exact THEN unsure:=unsure+1; EXIT; END IF;
      missing:=answer.deficiency;
      CONTINUE WHEN missing=0;
      waiting:=waiting||jsonb_build_object(asked.claim::text,missing);
      -- Another company's booking of a shared kind is not this company's to know.
      CONTINUE WHEN asked.company_id IS DISTINCT FROM booking_kind_short.company
        OR (booking_kind_short.owner IS NOT NULL AND asked.owner_id<>booking_kind_short.owner);
      named:=north_star_internal.booking_may(t,e,principal,asked.company_id,asked.binding->>'ownerReadPermission',asked.owner_type)
        AND north_star_internal.booking_may(t,e,principal,asked.company_id,(SELECT q->>'permissionId' FROM jsonb_array_elements(queries) q
          WHERE q->>'lifecycle'='active' AND q->>'sourceEntityId'=asked.owner_type
            AND q#>>'{readModel,capability,targetId}'='northstar.booking:capability.owner_usage' LIMIT 1),asked.owner_type);
      IF NOT named THEN hidden:=hidden+missing; CONTINUE; END IF;
      rows:=rows||jsonb_build_array(jsonb_build_object('kindEntity',d.entity_id,'kindId',d.record_id,'ownerEntity',asked.owner_type,
        'ownerId',asked.owner_id,'slotId',asked.slot_id,'bookingId',asked.claim,'start',lower(asked.agreed_interval),'end',upper(asked.agreed_interval),
        'asked',asked.places,'missing',missing)); END LOOP; END LOOP;
  RETURN jsonb_build_object('short',rows,'hidden',hidden,'unsure',unsure); END $$;
REVOKE ALL ON FUNCTION platform.booking_kind_short(uuid,bigint,uuid,uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.booking_kind_short(uuid,bigint,uuid,uuid,uuid) TO north_star_runtime;

CREATE OR REPLACE FUNCTION north_star_internal.staff_member_closed_part(member jsonb) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS (SELECT FROM (VALUES
      ('addDocumentTemplateRevision','$.**.retireCustomerLinks'),
      ('retireDocumentTemplate','$.**.retireCustomerLinks'),
      ('addDocumentField','$.**.type ? (@ == "signature")'),
      ('guardMove','$.**.kind ? (@ == "signed")'),
      ('addUploadCategory','$.**.visibility ? (@ == "customer")'),
      ('addLink','$.**.recipientScope'),
      ('addPopupActionRevision','$.**.kind ? (@ == "workflowStart")'),
      ('declareDocumentGeneration','$.**.taxCode'),
      ('declareDocumentGeneration','$.**.perLinked'),
      ('declareDocumentGeneration','$.**.share'),
      ('declareDocumentGeneration','$.**.kind ? (@ == "unusedTime")'),
      -- RECORD-FOLLOWS-2: two buttons told apart by a choice; dates copied with their time.
      ('declareDocumentGeneration','$.**.mark'),
      ('declareDocumentGeneration','$.**.moments'),
      -- SMALL-GAPS-275: what is still to bill, on one list; a number an action gives.
      ('declareDocumentGeneration','$.**.kind ? (@ == "ready")'),
      ('declareNumbering','$.**.onMoves'),
      -- START-UNDO-1: one yes that calls off all that a press made.
      ('declareDocumentGeneration','$.**.kind ? (@ == "takeBack")'),
      ('bindRatePlan','$.**.taxCode'),
      ('addRatePlanVersion','$.**.taxCode'),
      ('requireApproval','$.**.argumentFields'),
      ('requireApproval','$.**.changes'),
      ('requireApproval','$.**.whileIn'),
      -- Q3, until its own review.
      ('addRecordType','$.**.pricedLines'),
      ('declareLifecycle','$.**.receiveStock'),
      ('declareLifecycle','$.**.sendStockBack'),
      ('declareLifecycle','$.**.progress'),
      ('extendLifecycle','$.**.stock'),
      ('extendLifecycle','$.**.cancels'),
      -- WAITING-STOCK-1: lines that get free stock with nobody pressing.
      ('extendLifecycle','$.**.waitsFrom'),
      ('addLinkedStep','$.**.madeBy'),
      ('declareLineStock','$.**.beforeApproval'),
      ('declarePreparedBills','$.**.prepare'),
      ('addRatePlanVersion','$.**.prepared'),
      ('addRatePlanVersion','$.**.pricedBy'),
      ('addRatePlanVersion','$.**.gaps'),
      ('addRatePlanVersion','$.**.within'),
      ('addRatePlanVersion','$.**.rhythm'),
      ('addRatePlanVersion','$.**.closingDay'),
      ('bindRatePlan','$.**.pricedBy'),
      ('bindRatePlan','$.**.gaps'),
      ('bindRatePlan','$.**.within'),
      ('bindRatePlan','$.**.rhythm'),
      ('guardMove','$.**.kind ? (@ == "creditLimit")'),
      -- SMALL-GAPS-275: whom and what a record is agreed for.
      ('guardMove','$.**.kind ? (@ == "linkedActive")'),
      ('guardMove','$.**.kind ? (@ == "linksAgree")'),
      -- JOB-GAPS-276: what an action needs on the record, and the amounts a fill copies.
      ('guardMove','$.**.kind ? (@ == "hasLine")'),
      ('guardMove','$.**.kind ? (@ == "numberGiven")'),
      ('guardMove','$.**.kind ? (@ == "filesGiven")'),
      ('declareLineFill','$.**.amounts'),
      -- SELL-HOME-1: what may be sold or written off, and how its stock leaves.
      ('guardMove','$.**.nobodyHas'),
      ('guardMove','$.**.stockLeaves'),
      -- PAPERS-LINKED-1: what stands on linked records, printed.
      ('addDocumentTemplateRevision','$.**.kind ? (@ == "linkedTable")'),
      ('addDocumentTemplateRevision','$.**.kind ? (@ == "worked")'),
      ('addReportRevision','$.**.kind ? (@ == "chart")'),
      ('addMeasureRevision','$.**.kind ? (@ == "chart")'),
      ('addBookingSlotTasks','$.**.corrections'),
      ('addBookingSlotTasks','$.**.dates'),
      -- EXCHANGE-ASKS-1: what an exchange asks, and the record it is written down as.
      ('addBookingSlotTasks','$.**.asks'),
      -- KIND-COUNT-1: what is booked by its name is asked for by kind too.
      ('addBookingSlotTasks','$.**.byKind'),
      ('saveListView','$.**.link'),
      ('addDerivedValue','$.**.kind ? (@ == "made")'),
      -- PARTS-BY-SECTION-1: an action that waits for the record a line stands on.
      ('guardMove','$.**.throughLines')
    ) closed(kind,part) WHERE closed.kind=member->>'kind' AND jsonb_path_exists(member,closed.part::jsonpath))
$$;

CREATE OR REPLACE FUNCTION north_star_internal.staff_part_waits(t uuid,e uuid,change jsonb) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS (SELECT FROM (SELECT jsonb_path_exists(change,'$.**.gathers')
        OR jsonb_path_exists(change,'$.**.ownLine') AS makes) held
    CROSS JOIN LATERAL (VALUES ('finishedGoods',held.makes),
      ('goodsBack',NOT held.makes AND jsonb_path_exists(change,'$.**.sendStockBack')),
      ('approvalStock',jsonb_path_exists(change,'$.patches[*] ? (@.kind == "extendLifecycle").stock')),
      ('pricedBy',jsonb_path_exists(change,'$.**.pricedBy')),
      ('fillGaps',jsonb_path_exists(change,'$.**.gaps')),
      ('approvalAmount',jsonb_path_exists(change,'$.** ? (@.kind == "requireApproval").steps')),
      ('directDelivery',jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareLineStock").direct')),
      ('roleChoices',jsonb_path_exists(change,'$.role.choices'))) part(name,stands)
    WHERE part.stands AND part.name<>ALL(north_star_internal.staff_open_change_kinds(t,e)))
    -- Parts of kinds the forms use that no form writes (0277, 0283): one press
    -- for each linked record, shares, a credit for unused time, time that is not
    -- charged; BATCH-268: booked hours that change, a hand-over or return put right, a rule that
    -- prepares its own drafts. No name opens them inside a set. CLOCK-FIX-1: nor a credit for
    -- corrected time, which only "Correct time" writes. SMALL-GAPS-275: nor the list of what is
    -- ready to bill. START-UNDO-1: nor a button that undoes a press.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareDocumentGeneration").**
      ? (exists(@.perLinked) || exists(@.share) || exists(@.mark) || exists(@.moments)
        || @.kind == "unusedTime" || @.kind == "correctedTime"
        || @.kind == "ready" || @.kind == "takeBack")')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "addBookingSlotTasks").**
      ? (exists(@.downTime) || exists(@.chargeStop) || exists(@.corrections) || exists(@.dates)
        || exists(@.asks) || exists(@.byKind))')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "addRatePlanVersion").**.prepared')
    -- SEVERAL-UNITS-1: a price on a line, billed with its record.
    OR jsonb_path_exists(change,'$.patches[*]
      ? (@.kind == "bindRatePlan" || @.kind == "addRatePlanVersion").**.within')
    -- RHYTHM-CUSTOMER-1: how often is billed as the customer or the record says,
    -- and a month that ends with a day of its own.
    OR jsonb_path_exists(change,'$.patches[*]
      ? (@.kind == "bindRatePlan" || @.kind == "addRatePlanVersion").**.rhythm')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "addRatePlanVersion").**.closingDay')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareOpenItemPosting").spreadCosts')
    -- BATCH-272: nor income booked over months.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareOpenItemPosting").recognizeOverTime')
    -- LINK-DAYS-1: a customer link that stays open for days.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareCustomerLink" && @.maximumLifetimeHours > 24)')
$$;
