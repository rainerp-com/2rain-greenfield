-- UNIT-DOWN-1 (docs/design-notes/UNIT-DOWN.md §5.1 G4, §5.3 M1 first half; confirm read N4).
-- 1. A class binding may carry `memberBlocks`: a member of the class is blocked while
--    its own stored field has one of the values. The operand for an entity is the
--    unit predicate (`resourceBlocks`, resourceEntity) or the member predicate
--    (`memberBlocks`, memberEntity); the compiler makes every carrier agree.
-- 2. A company-owned record ID only identifies a status within its company (N4): the
--    status is read by (tenant, environment, record ID, company) for a company-owned
--    type, with the company taken from the diary or the resolved endpoint. The
--    record-ID-only evaluator and its two wrappers are dropped and every caller
--    passes the company, so no caller can keep the old read.
-- 3. Activation checks the operation reader for `memberBlocks` too.
-- No table changes. Pre-tenant (ADR-0066).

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
    'domain',col#>'{fieldContract,enumOptionIds}','values',pred->'values','companyOwned',ent ? 'legalEntity') INTO operand
    FROM jsonb_array_elements(north_star_internal.booking_projection(t,e,r,'storageTargetPayload')->'entities') ent
    CROSS JOIN LATERAL jsonb_array_elements(ent->'columns') col
    WHERE ent->>'entityId'=entity AND ent->>'lifecycle'='active' AND col->>'canonicalFieldId'=pred->>'fieldId';
  RETURN coalesce(operand,'{}'); END $$;

-- SQL NULL denotes an unresolvable declared status (no column, no row, or a value
-- outside the domain). Never "free". A company-owned type is read in the diary's
-- company: the company the record was registered under.
DROP FUNCTION north_star_internal.booking_require_unblocked(uuid,uuid,uuid,text,uuid);
DROP FUNCTION north_star_internal.booking_resource_blocked(uuid,uuid,uuid,text,uuid);
DROP FUNCTION north_star_internal.booking_eval_block(uuid,uuid,uuid,jsonb);
CREATE FUNCTION north_star_internal.booking_eval_block(t uuid,e uuid,id uuid,company uuid,operand jsonb)
RETURNS boolean LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE status text; BEGIN
  IF operand IS NULL THEN RETURN false; END IF;
  IF operand->>'column' IS NULL OR operand->>'relation' IS NULL THEN RETURN NULL; END IF;
  IF coalesce((operand->>'companyOwned')::boolean,false) THEN
    EXECUTE format('SELECT %I::text FROM north_star_module.%I WHERE (tenant_id,environment_id,record_id)=($1,$2,$3)
      AND legal_entity_id IS NOT DISTINCT FROM $4 AND archived_at IS NULL',operand->>'column',operand->>'relation')
      INTO status USING t,e,id,company;
  ELSE
    EXECUTE format('SELECT %I::text FROM north_star_module.%I WHERE
      (tenant_id,environment_id,record_id)=($1,$2,$3) AND archived_at IS NULL',operand->>'column',operand->>'relation')
      INTO status USING t,e,id;
  END IF;
  IF (operand->'domain' ? status) IS DISTINCT FROM true THEN RETURN NULL; END IF;
  RETURN operand->'values' ? status;
EXCEPTION WHEN undefined_table OR undefined_column THEN RETURN NULL; END $$;

CREATE FUNCTION north_star_internal.booking_resource_blocked(t uuid,e uuid,r uuid,entity text,id uuid,company uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT north_star_internal.booking_eval_block(t,e,id,company,north_star_internal.booking_block_operand(t,e,r,entity))
$$;

CREATE FUNCTION north_star_internal.booking_require_unblocked(t uuid,e uuid,r uuid,entity text,id uuid,company uuid)
RETURNS void LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE blocked boolean:=north_star_internal.booking_resource_blocked(t,e,r,entity,id,company); BEGIN
  IF blocked IS NULL THEN RAISE EXCEPTION 'booking.invalidResourceBlock'; END IF;
  IF blocked THEN RAISE EXCEPTION 'booking.resourceBlocked'; END IF; END $$;

-- Each member's status is read in the member diary's own company.
CREATE OR REPLACE FUNCTION north_star_internal.booking_blocked_members(t uuid,e uuid,r uuid,classes uuid[]) RETURNS uuid[]
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  WITH members AS MATERIALIZED (SELECT d.entity_id,d.record_id,d.company_id,d.resource_key FROM platform.booking_class_members m
    JOIN platform.booking_resources d ON d.resource_key=m.unit_key WHERE m.class_key=ANY(classes)
    AND (d.tenant_id,d.environment_id)=(t,e)),
  operands AS MATERIALIZED (SELECT entity_id,north_star_internal.booking_block_operand(t,e,r,entity_id) AS operand
    FROM (SELECT DISTINCT entity_id FROM members) types)
  SELECT ARRAY(SELECT m.resource_key FROM members m JOIN operands USING (entity_id)
    WHERE operand IS NOT NULL AND north_star_internal.booking_eval_block(t,e,m.record_id,m.company_id,operand) IS DISTINCT FROM false)
$$;

-- The window read keeps its signature; the evaluator now applies the company rule
-- it used to apply alone (0110).
CREATE OR REPLACE FUNCTION north_star_internal.booking_window_blocked(t uuid,e uuid,id uuid,company uuid,operand jsonb,company_owned boolean)
RETURNS boolean LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT north_star_internal.booking_eval_block(t,e,id,CASE WHEN company_owned THEN company END,
    CASE WHEN operand IS NULL OR operand ? 'companyOwned' OR NOT company_owned THEN operand
      ELSE operand||jsonb_build_object('companyOwned',true) END)
$$;

REVOKE ALL ON FUNCTION north_star_internal.booking_block_operand(uuid,uuid,uuid,text),
  north_star_internal.booking_eval_block(uuid,uuid,uuid,uuid,jsonb),
  north_star_internal.booking_resource_blocked(uuid,uuid,uuid,text,uuid,uuid),
  north_star_internal.booking_require_unblocked(uuid,uuid,uuid,text,uuid,uuid),
  north_star_internal.booking_blocked_members(uuid,uuid,uuid,uuid[]),
  north_star_internal.booking_window_blocked(uuid,uuid,uuid,uuid,jsonb,boolean) FROM PUBLIC;

-- The bodies below are 0090's, unchanged except that each status read passes the
-- company (and availability's gate also sees `memberBlocks`).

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
    PERFORM north_star_internal.booking_require_unblocked(d.tenant_id,d.environment_id,r,d.entity_id,d.record_id,d.company_id); END IF;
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
  places integer; parents uuid[]; denied uuid[]:='{}'; denied_short integer:=0; latest integer; change text; result jsonb; receipt uuid:=gen_random_uuid(); BEGIN
  PERFORM north_star_internal.booking_require_isolation();
  IF command IS NULL OR command NOT IN ('assignUnit','releaseUnit','addMember','removeMember','recordOutage')
    OR class_binding->>'kind' IS DISTINCT FROM 'class' OR class_binding->>'memberEntity' IS NULL OR class_binding->>'memberReadPermission' IS NULL
    OR (command IN ('addMember','removeMember') AND class_binding->>'ownerEntity' IS DISTINCT FROM class_binding->>'resourceEntity')
    THEN RAISE EXCEPTION 'booking.unsupportedBinding'; END IF;
  member_binding:=jsonb_build_object('resourceEntity',class_binding->>'memberEntity','kind','unit','unit',class_binding->>'unit','scale',0);
  -- Discovery reads identities only; everything is rechecked under the locks below.
  IF command IN ('assignUnit','releaseUnit') THEN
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
  ELSE PERFORM north_star_internal.booking_lock_resource_endpoints(t,e,storage,class_binding->>'ownerEntity',owner_id,endpoint_keys); END IF;
  owner_company:=north_star_internal.booking_endpoint(t,e,storage,class_binding->>'ownerEntity',owner_id,false);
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
  IF command NOT IN ('addMember','removeMember') THEN
    INSERT INTO platform.booking_owner_cursors (tenant_id,environment_id,entity_id,company_id,record_id)
      VALUES (t,e,class_binding->>'ownerEntity',owner_company,owner_id) ON CONFLICT DO NOTHING;
    SELECT * INTO STRICT owner_row FROM platform.booking_owner_cursors WHERE (tenant_id,environment_id,entity_id,record_id)=(t,e,class_binding->>'ownerEntity',owner_id); END IF;
  PERFORM 1 FROM platform.booking_owner_cursors o WHERE o.owner_key=owner_row.owner_key OR EXISTS
    (SELECT FROM platform.booking_commitments f WHERE f.resource_key=ANY(keys) AND f.state IN ('hold','confirmed') AND f.owner_key=o.owner_key)
    ORDER BY o.owner_key FOR UPDATE;
  SELECT greatest(north_star_internal.booking_now(),max(decision_floor)) INTO decision FROM platform.booking_resources WHERE resource_key=ANY(keys);
  UPDATE platform.booking_resources SET decision_floor=decision WHERE resource_key=ANY(keys);
  FOR d IN SELECT * FROM platform.booking_resources WHERE resource_key=ANY(keys) ORDER BY resource_key LOOP
    PERFORM north_star_internal.booking_expire(d.resource_key,decision); END LOOP;
  /* Refusals return a typed result, so due history commits even when the command loses. */ BEGIN
    IF class_diary.resource_key IS NOT NULL THEN
      PERFORM north_star_internal.booking_bind_class(t,e,r,class_diary.resource_key,class_binding); END IF;
    IF command IN ('assignUnit','releaseUnit') THEN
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
      IF expected_rev IS DISTINCT FROM latest THEN RAISE EXCEPTION 'booking.staleRevision'; END IF;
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
      RETURN jsonb_build_object('refused',CASE WHEN command='assignUnit' THEN 'booking.classUnitTaken' ELSE 'booking.noLongerAvailable' END);
    WHEN unique_violation THEN IF SQLERRM LIKE '%booking_live_owner_slot%' THEN RETURN jsonb_build_object('refused','booking.slotOccupied'); END IF;
      IF SQLERRM LIKE '%booking_class_member_current%' THEN RETURN jsonb_build_object('refused','booking.classMemberExists'); END IF; RAISE;
    WHEN raise_exception THEN IF SQLERRM LIKE 'booking.%' AND SQLERRM <> 'booking.evidenceMismatch' THEN RETURN jsonb_build_object('refused',SQLERRM); END IF; RAISE; END;
EXCEPTION WHEN no_data_found OR too_many_rows THEN RAISE EXCEPTION 'booking.endpointUnavailable'; END $$;

CREATE OR REPLACE FUNCTION north_star_internal.booking_availability(r uuid,fence_number bigint,qid text,ids uuid[],
  from_time timestamptz,until_time timestamptz,wanted numeric)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET timezone='UTC' AS $$
DECLARE
  t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  principal uuid:=nullif(current_setting('north_star.principal_id',true),'')::uuid;
  catalog jsonb; ops jsonb; storage jsonb; q jsonb; source_query jsonb; entity text; declared text[];
  id uuid; company uuid; d platform.booking_resources; as_of timestamptz; horizon tstzrange;
  answers jsonb:='[]'; segs jsonb; low numeric; seg_count integer;
  member_diary platform.booking_resources; member_reads record; member_class uuid; member_before record; member_after record; member_ok boolean; member_limit boolean; has_class boolean:=false; blocked_units uuid[]; blocked boolean; block_feature boolean; flag jsonb; conflict boolean; BEGIN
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
      flag:=CASE WHEN block_feature THEN jsonb_build_object('blocked',blocked) ELSE '{}'::jsonb END;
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
    flag:=CASE WHEN block_feature THEN jsonb_build_object('blocked',blocked) ELSE '{}'::jsonb END;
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

CREATE OR REPLACE FUNCTION north_star_internal.booking_activation_reader() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE required integer; supported integer; BEGIN
  IF NOT EXISTS (SELECT FROM jsonb_array_elements(
      north_star_internal.booking_projection(NEW.tenant_id,NEW.environment_id,NEW.release_id,'operationCatalogPayload')->'operations') op
    WHERE op#>>'{effect,capability,targetId}'='northstar.booking:capability.commitments'
      AND (op->'booking' ? 'resourceEligibility' OR (op->>'lifecycle'='active'
        AND (op->'booking' ? 'resourceBlocks' OR op->'booking' ? 'memberBlocks')))) THEN RETURN NEW; END IF;
  SELECT (ref#>>'{requiredRuntimeCapability,minimumVersion}')::integer INTO required
    FROM platform.tenant_releases release JOIN platform.release_artifact_blobs blob
      ON blob.artifact_kind='releaseManifest' AND blob.content_hash=release.content_hash
    CROSS JOIN LATERAL jsonb_array_elements(convert_from(blob.canonical_bytes,'UTF8')::jsonb->'projections') ref
    WHERE (release.tenant_id,release.environment_id,release.release_id)=(NEW.tenant_id,NEW.environment_id,NEW.release_id)
      AND ref->>'familyId'='northstar.compiler:projection-family.operation-catalog'
      AND ref#>>'{requiredRuntimeCapability,capabilityId}'='northstar.runtime:capability.operation-catalog';
  supported:=nullif(current_setting('north_star.operation_reader',true),'')::integer;
  IF (supported>=required) IS DISTINCT FROM true THEN RAISE EXCEPTION 'booking.operationReaderRequired'; END IF;
  RETURN NEW; END $$;
