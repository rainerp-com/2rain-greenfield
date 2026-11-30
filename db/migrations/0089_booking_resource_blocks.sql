-- A declared, required own-row enum can block new planned occupancy and handovers.
-- Status edits take the module row lock alone. No booking history changes on edit.
-- The active release supplies every operand, including on replay of an older claim.
CREATE FUNCTION north_star_internal.booking_block_operand(t uuid,e uuid,r uuid,entity text)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE pred jsonb; operand jsonb; BEGIN
  SELECT op#>'{booking,resourceBlocks}' INTO pred
    FROM jsonb_array_elements(north_star_internal.booking_projection(t,e,r,'operationCatalogPayload')->'operations') op
    WHERE op->>'lifecycle'='active' AND op#>>'{effect,capability,targetId}'='northstar.booking:capability.commitments'
      AND op#>>'{booking,resourceEntity}'=entity AND op->'booking' ? 'resourceBlocks' LIMIT 1;
  IF pred IS NULL THEN RETURN NULL; END IF;
  SELECT jsonb_build_object('relation',ent->>'physicalTableName','column',col->>'physicalName',
    'domain',col#>'{fieldContract,enumOptionIds}','values',pred->'values') INTO operand
    FROM jsonb_array_elements(north_star_internal.booking_projection(t,e,r,'storageTargetPayload')->'entities') ent
    CROSS JOIN LATERAL jsonb_array_elements(ent->'columns') col
    WHERE ent->>'entityId'=entity AND ent->>'lifecycle'='active' AND col->>'canonicalFieldId'=pred->>'fieldId';
  RETURN coalesce(operand,'{}'); END $$;

-- SQL NULL denotes an unresolvable declared status. A named write can explain it;
-- both the class solver and the scoped availability read conservatively exclude it.
CREATE FUNCTION north_star_internal.booking_eval_block(t uuid,e uuid,id uuid,operand jsonb)
RETURNS boolean LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE status text; BEGIN
  IF operand IS NULL THEN RETURN false; END IF;
  IF operand->>'column' IS NULL OR operand->>'relation' IS NULL THEN RETURN NULL; END IF;
  EXECUTE format('SELECT %I::text FROM north_star_module.%I WHERE
    (tenant_id,environment_id,record_id)=($1,$2,$3) AND archived_at IS NULL',operand->>'column',operand->>'relation')
    INTO status USING t,e,id;
  IF (operand->'domain' ? status) IS DISTINCT FROM true THEN RETURN NULL; END IF;
  RETURN operand->'values' ? status;
EXCEPTION WHEN undefined_table OR undefined_column THEN RETURN NULL; END $$;

CREATE FUNCTION north_star_internal.booking_resource_blocked(t uuid,e uuid,r uuid,entity text,id uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT north_star_internal.booking_eval_block(t,e,id,north_star_internal.booking_block_operand(t,e,r,entity))
$$;

CREATE FUNCTION north_star_internal.booking_require_unblocked(t uuid,e uuid,r uuid,entity text,id uuid)
RETURNS void LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE blocked boolean:=north_star_internal.booking_resource_blocked(t,e,r,entity,id); BEGIN
  IF blocked IS NULL THEN RAISE EXCEPTION 'booking.invalidResourceBlock'; END IF;
  IF blocked THEN RAISE EXCEPTION 'booking.resourceBlocked'; END IF; END $$;

-- Materialize one release operand per member type and read all values on one snapshot.
CREATE FUNCTION north_star_internal.booking_blocked_members(t uuid,e uuid,r uuid,classes uuid[]) RETURNS uuid[]
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  WITH members AS MATERIALIZED (SELECT d.entity_id,d.record_id,d.resource_key FROM platform.booking_class_members m
    JOIN platform.booking_resources d ON d.resource_key=m.unit_key WHERE m.class_key=ANY(classes)
    AND (d.tenant_id,d.environment_id)=(t,e)),
  operands AS MATERIALIZED (SELECT entity_id,north_star_internal.booking_block_operand(t,e,r,entity_id) AS operand
    FROM (SELECT DISTINCT entity_id FROM members) types)
  SELECT ARRAY(SELECT m.resource_key FROM members m JOIN operands USING (entity_id)
    WHERE operand IS NOT NULL AND north_star_internal.booking_eval_block(t,e,m.record_id,operand) IS DISTINCT FROM false)
$$;

REVOKE ALL ON FUNCTION north_star_internal.booking_block_operand(uuid,uuid,uuid,text),
  north_star_internal.booking_eval_block(uuid,uuid,uuid,jsonb),
  north_star_internal.booking_resource_blocked(uuid,uuid,uuid,text,uuid),
  north_star_internal.booking_require_unblocked(uuid,uuid,uuid,text,uuid),
  north_star_internal.booking_blocked_members(uuid,uuid,uuid,uuid[]) FROM PUBLIC;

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
    PERFORM north_star_internal.booking_require_unblocked(d.tenant_id,d.environment_id,r,d.entity_id,d.record_id); END IF;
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

DROP TRIGGER booking_guard_fixed_unit ON platform.booking_commitments;
CREATE TRIGGER booking_guard_fixed_unit BEFORE INSERT OR UPDATE ON platform.booking_commitments FOR EACH ROW
  WHEN (NEW.state IN ('hold','confirmed','inUse') AND NEW.binding->>'operation' IS DISTINCT FROM 'recordOutage')
  EXECUTE FUNCTION north_star_internal.booking_guard_fixed_unit();

DROP FUNCTION north_star_internal.booking_class_before(uuid[],timestamptz,tstzrange);

DROP FUNCTION north_star_internal.booking_class_check(uuid[],timestamptz,tstzrange,jsonb);

DROP FUNCTION north_star_internal.booking_class_pick(platform.booking_commitments,timestamptz);

DROP FUNCTION north_star_internal.booking_class_answer(platform.booking_resources,timestamptz,timestamptz,timestamptz,numeric);

DROP FUNCTION north_star_internal.booking_class_solve(uuid,timestamptz,tstzrange,integer,uuid,tstzrange,uuid,uuid,jsonb);

CREATE OR REPLACE FUNCTION north_star_internal.booking_class_solve(
  class_key uuid, decision timestamptz, focus tstzrange, blocked_units uuid[],
  extra_places integer DEFAULT 0, extra_company uuid DEFAULT NULL, extra_window tstzrange DEFAULT NULL,
  fixed_unit uuid DEFAULT NULL, excluded_unit uuid DEFAULT NULL, prior_short jsonb DEFAULT NULL, omitted_claim uuid DEFAULT NULL,
  OUT deficiency integer, OUT exact boolean, OUT place_claims uuid[], OUT place_units uuid[])
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  future tstzrange:=tstzrange(decision,NULL,'[)'); span tstzrange; grown tstzrange; pass integer:=0;
  extra tstzrange:=coalesce(extra_window,'empty'::tstzrange)*tstzrange(decision,NULL,'[)');
  units uuid[]; unit_company uuid[]; n_units integer; n integer:=0; rec record;
  lo timestamptz[]:='{}'; hi timestamptz[]:='{}'; claims uuid[]:='{}'; cand_start integer[]:='{}'; cand_len integer[]:='{}'; cand integer[]:='{}';
  last_end timestamptz[]; au integer[]; ci integer[]; saved timestamptz[]; best_assign integer[];
  assigned integer:=0; best integer:=0; p integer; u integer; k integer; q integer; pick integer; bf timestamptz; steps integer:=0;
  bound integer:=0; covering integer; reach boolean[];
  place_limit constant integer:=256; step_limit constant integer:=20000; BEGIN
  span:=coalesce(focus,'empty'::tstzrange)*future;
  IF NOT isempty(extra) THEN span:=CASE WHEN isempty(span) THEN extra ELSE range_merge(span,extra) END; END IF;
  deficiency:=0; exact:=true; place_claims:='{}'; place_units:='{}';
  IF isempty(span) THEN RETURN; END IF;
  LOOP
    SELECT range_merge(range_agg(w)) INTO grown FROM (SELECT span AS w UNION ALL
      SELECT x.win FROM north_star_internal.booking_class_demand(class_key,decision) x WHERE x.places>0 AND x.win && span) hull;
    EXIT WHEN grown=span;
    span:=grown; pass:=pass+1;
    IF pass>64 THEN deficiency:=NULL; exact:=false; RETURN; END IF; END LOOP;
  SELECT array_agg(m.unit_key ORDER BY m.unit_key),array_agg(mu.company_id ORDER BY m.unit_key) INTO units,unit_company
    FROM platform.booking_class_members m JOIN platform.booking_resources mu ON mu.resource_key=m.unit_key
    WHERE m.class_key=booking_class_solve.class_key AND m.unit_key IS DISTINCT FROM excluded_unit
      AND NOT (m.unit_key=ANY(blocked_units));
  units:=coalesce(units,'{}'); unit_company:=coalesce(unit_company,'{}'); n_units:=cardinality(units);
  FOR rec IN
    WITH demand AS (
      SELECT x.claim,x.company,x.win,x.places-coalesce((prior_short->>x.claim::text)::integer,0) AS places FROM north_star_internal.booking_class_demand(class_key,decision) x
        WHERE x.places>0 AND x.win && span AND x.claim IS DISTINCT FROM omitted_claim
      UNION ALL SELECT NULL::uuid,extra_company,extra,extra_places WHERE extra_places>0 AND NOT isempty(extra)),
    expanded AS (SELECT d.claim,d.company,d.win,i FROM demand d CROSS JOIN LATERAL generate_series(1,d.places) i),
    occupied AS (
      SELECT o.unit_key,o.win FROM north_star_internal.booking_unit_occupancy(units,decision) o WHERE o.win && span
      UNION ALL SELECT fixed_unit,extra WHERE fixed_unit IS NOT NULL AND NOT isempty(extra))
    SELECT e.claim,lower(e.win) AS lo,coalesce(upper(e.win),'infinity') AS hi,
      coalesce((SELECT array_agg(x.idx::integer ORDER BY x.idx) FROM unnest(units,unit_company) WITH ORDINALITY AS x(key,company,idx)
        WHERE (x.company IS NULL OR x.company=e.company)
          AND NOT EXISTS (SELECT FROM occupied o WHERE o.unit_key=x.key AND o.win && e.win)),'{}') AS list
    FROM expanded e ORDER BY lower(e.win),upper(e.win) NULLS LAST,e.claim NULLS LAST,e.i LOOP
    n:=n+1;
    IF n>place_limit THEN deficiency:=NULL; exact:=false; RETURN; END IF;
    lo:=lo||rec.lo; hi:=hi||rec.hi; claims:=claims||rec.claim;
    cand_start:=cand_start||(cardinality(cand)+1); cand_len:=cand_len||cardinality(rec.list); cand:=cand||rec.list; END LOOP;
  IF n=0 THEN RETURN; END IF;
  -- Greedy: each place, in start order, takes the eligible free member that became free latest.
  last_end:=array_fill('-infinity'::timestamptz,ARRAY[greatest(n_units,1)]);
  au:=array_fill(0,ARRAY[n]);
  FOR p IN 1..n LOOP
    pick:=0; bf:=NULL;
    FOR k IN 1..cand_len[p] LOOP
      u:=cand[cand_start[p]+k-1];
      IF last_end[u]<=lo[p] AND (bf IS NULL OR last_end[u]>bf) THEN pick:=u; bf:=last_end[u]; END IF; END LOOP;
    IF pick>0 THEN au[p]:=pick; last_end[pick]:=hi[p]; assigned:=assigned+1; END IF; END LOOP;
  best:=assigned; best_assign:=au;
  -- Pigeonhole bound: the places covering one instant need distinct members, each from
  -- its own candidates. When greedy's shortfall meets the bound it is the answer, so a
  -- plain shortfall (N+1 places on N interchangeable members) needs no search.
  IF best<n THEN
    FOR p IN 1..n LOOP
      covering:=0; reach:=array_fill(false,ARRAY[greatest(n_units,1)]);
      FOR q IN 1..n LOOP
        IF lo[q]<=lo[p] AND hi[q]>lo[p] THEN
          covering:=covering+1;
          FOR k IN 1..cand_len[q] LOOP reach[cand[cand_start[q]+k-1]]:=true; END LOOP; END IF; END LOOP;
      bound:=greatest(bound,covering-(SELECT count(*)::integer FROM unnest(reach) r WHERE r)); END LOOP; END IF;
  IF best<n AND n-best>bound THEN
    -- Depth-first: each place takes a candidate or stays unserved; prune when the
    -- places left cannot beat the best found. Places on one unit arrive in start order,
    -- so a unit is free for a place exactly when its last end precedes the place's start.
    last_end:=array_fill('-infinity'::timestamptz,ARRAY[greatest(n_units,1)]);
    au:=array_fill(0,ARRAY[n]); ci:=array_fill(0,ARRAY[n]); saved:=array_fill(NULL::timestamptz,ARRAY[n]);
    assigned:=0; p:=1;
    LOOP
      EXIT WHEN p=0;
      steps:=steps+1;
      IF steps>step_limit THEN exact:=false; EXIT; END IF;
      IF au[p]>0 THEN last_end[au[p]]:=saved[p]; au[p]:=0; assigned:=assigned-1; END IF;
      IF assigned+(n-p+1)<=best THEN ci[p]:=0; p:=p-1; CONTINUE; END IF;
      ci[p]:=ci[p]+1;
      IF ci[p]<=cand_len[p] THEN
        u:=cand[cand_start[p]+ci[p]-1];
        IF last_end[u]<=lo[p] THEN
          saved[p]:=last_end[u]; last_end[u]:=hi[p]; au[p]:=u; assigned:=assigned+1;
          IF p=n THEN
            IF assigned>best THEN best:=assigned; best_assign:=au; END IF;
            EXIT WHEN best=n;
          ELSE p:=p+1; ci[p]:=0; END IF; END IF;
      ELSIF ci[p]=cand_len[p]+1 THEN
        IF p=n THEN
          IF assigned>best THEN best:=assigned; best_assign:=au; END IF;
        ELSE p:=p+1; ci[p]:=0; END IF;
      ELSE ci[p]:=0; p:=p-1; END IF; END LOOP; END IF;
  deficiency:=n-best; place_claims:=claims;
  place_units:=ARRAY(SELECT CASE WHEN best_assign[i]>0 THEN units[best_assign[i]] END FROM generate_series(1,n) i ORDER BY i);
  IF best=n THEN exact:=true; END IF; END $$;

CREATE OR REPLACE FUNCTION north_star_internal.booking_class_before(classes uuid[], decision timestamptz, focus tstzrange, blocked_units uuid[]) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(jsonb_object_agg(c::text,CASE WHEN s.exact THEN
    north_star_internal.booking_missing_places(s.place_claims,s.place_units) END),'{}')
    FROM unnest(classes) c CROSS JOIN LATERAL north_star_internal.booking_class_solve(c,decision,focus,blocked_units) s
$$;

CREATE OR REPLACE FUNCTION north_star_internal.booking_class_check(classes uuid[], decision timestamptz, focus tstzrange, blocked_units uuid[], prior_answers jsonb) RETURNS void
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE c uuid; s record; BEGIN
  FOREACH c IN ARRAY coalesce(classes,'{}') LOOP
    SELECT * INTO s FROM north_star_internal.booking_class_solve(c,decision,focus,blocked_units,prior_short=>prior_answers->c::text);
    IF s.deficiency=0 THEN CONTINUE; END IF;
    IF NOT s.exact OR prior_answers->c::text='null'::jsonb THEN RAISE EXCEPTION 'booking.classSearchLimit'; END IF;
    RAISE EXCEPTION 'booking.classCapacityTaken'; END LOOP; END $$;

CREATE OR REPLACE FUNCTION north_star_internal.booking_class_pick(claim platform.booking_commitments, decision timestamptz, blocked_units uuid[]) RETURNS uuid
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE s record; i integer; company uuid; BEGIN
  IF claim.kind IS DISTINCT FROM 'class' THEN RETURN NULL; END IF;
  SELECT * INTO s FROM north_star_internal.booking_class_solve(claim.resource_key,decision,claim.occupied_interval,blocked_units);
  FOR i IN 1..coalesce(cardinality(s.place_claims),0) LOOP
    IF s.place_claims[i]=claim.booking_id AND s.place_units[i] IS NOT NULL THEN RETURN s.place_units[i]; END IF; END LOOP;
  SELECT company_id INTO company FROM platform.booking_owner_cursors WHERE owner_key=claim.owner_key;
  SELECT * INTO s FROM north_star_internal.booking_class_solve(claim.resource_key,decision,claim.occupied_interval,blocked_units,1,company,claim.occupied_interval);
  FOR i IN 1..coalesce(cardinality(s.place_claims),0) LOOP
    IF s.place_claims[i] IS NULL AND s.place_units[i] IS NOT NULL THEN RETURN s.place_units[i]; END IF; END LOOP;
  RETURN NULL; END $$;

-- Removing the confirming claim from demand keeps the connected component fixed.
-- Compare the optimum counts, independent of which equal-window claim got a witness.
CREATE FUNCTION north_star_internal.booking_check_class_confirm(claim platform.booking_commitments,decision timestamptz,blocked_units uuid[])
RETURNS void LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE served record; others record; BEGIN
  IF claim.short_places>0 THEN RAISE EXCEPTION 'booking.classCapacityTaken'; END IF;
  SELECT * INTO served FROM north_star_internal.booking_class_solve(claim.resource_key,decision,claim.occupied_interval,blocked_units);
  IF served.deficiency=0 THEN RETURN; END IF;
  SELECT * INTO others FROM north_star_internal.booking_class_solve(claim.resource_key,decision,claim.occupied_interval,blocked_units,
    omitted_claim=>claim.booking_id);
  IF NOT served.exact OR NOT others.exact THEN RAISE EXCEPTION 'booking.classSearchLimit'; END IF;
  IF served.deficiency>others.deficiency THEN RAISE EXCEPTION 'booking.classCapacityTaken'; END IF; END $$;

CREATE OR REPLACE FUNCTION north_star_internal.booking_apply(r uuid,expected_fence bigint,action text,key uuid,input jsonb,actor jsonb)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET timezone='UTC' AS $$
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
  IF released_binding->>'bindingVersion'='booking.kit/v1' THEN
    IF command<>'hold' AND op->>'confirmation' IS DISTINCT FROM 'humanRequired' THEN RAISE EXCEPTION 'booking.unsupportedBinding'; END IF;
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
  IF cardinality(named_keys)=1 THEN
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
EXCEPTION WHEN no_data_found OR too_many_rows THEN RAISE EXCEPTION 'booking.endpointUnavailable'; END $$;

CREATE OR REPLACE FUNCTION north_star_internal.booking_apply_kit(t uuid,e uuid,r uuid,fence_number bigint,group_op jsonb,key uuid,input jsonb,actor jsonb)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp SET timezone='UTC' AS $$
DECLARE
  binding jsonb:=group_op->'booking'; command text:=binding->>'operation'; action text:=group_op->>'operationId';
  principal uuid:=nullif(current_setting('north_star.principal_id',true),'')::uuid;
  catalog jsonb:=north_star_internal.booking_projection(t,e,r,'operationCatalogPayload');
  storage jsonb:=north_star_internal.booking_projection(t,e,r,'storageTargetPayload');
  m jsonb; member_op jsonb; slot jsonb; plans jsonb:='[]'; plan jsonb; prepared jsonb:='[]';
  group_id_arg uuid:=CASE WHEN command='hold' THEN gen_random_uuid() ELSE (input->>'groupId')::uuid END;
  d platform.booking_resources; f platform.booking_commitments; o platform.booking_owner_cursors;
  diary_keys uuid[]:='{}'; cursors uuid[]:='{}'; company uuid; group_company uuid; company_set boolean:=false;
  root_found boolean:=false; target_id uuid; owner_id uuid; owner_revision bigint; owner_table text;
  previous_receipt platform.booking_receipts; approval platform.booking_approval_grants;
  policy_version text; decision timestamptz; kit_deadline timestamptz; term record; qty numeric; calendar jsonb;
  member_count integer; n integer; expected jsonb; inserted platform.booking_commitments;
  classes uuid[]; blocked_units uuid[]; class_focus tstzrange; class_before jsonb; BEGIN
  PERFORM north_star_internal.booking_require_isolation();
  IF jsonb_typeof(input->'members') IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'booking.invalidGroup'; END IF;
  member_count:=jsonb_array_length(input->'members');
  IF member_count NOT BETWEEN 2 AND 20 OR group_id_arg IS NULL OR (command='hold' AND input ? 'groupId')
    OR command NOT IN ('hold','confirm','cancel') THEN RAISE EXCEPTION 'booking.invalidGroup'; END IF;
  FOR m IN SELECT item FROM jsonb_array_elements(input->'members') item
    LEFT JOIN jsonb_array_elements(catalog->'operations') op ON op->>'operationId'=item->>'operationId'
    ORDER BY op#>>'{booking,resourceEntity}',(item->>'resourceId')::uuid,item->>'operationId',item->>'recordId' LOOP
    IF NOT coalesce((binding->'memberOperations') ? (m->>'operationId'),false) THEN RAISE EXCEPTION 'booking.invalidGroup'; END IF;
    SELECT value INTO STRICT member_op FROM jsonb_array_elements(catalog->'operations') WHERE value->>'operationId'=m->>'operationId'
      AND value->>'lifecycle'='active' AND value#>>'{effect,capability,targetId}'='northstar.booking:capability.commitments'
      AND value#>>'{booking,bindingVersion}'='booking.commitment/v1' AND value#>>'{booking,operation}'=command;
    slot:=member_op->'booking'; owner_id:=(m->>'recordId')::uuid;
    IF command='hold' THEN
      target_id:=(m->>'resourceId')::uuid;
    ELSE
      SELECT d1.record_id INTO STRICT target_id FROM platform.booking_commitments c JOIN platform.booking_resources d1 USING(resource_key)
        JOIN platform.booking_owner_cursors o1 USING(owner_key) WHERE (c.tenant_id,c.environment_id,c.group_id,c.booking_id)=(t,e,group_id_arg,(m->>'bookingId')::uuid)
        AND (c.slot_id,d1.entity_id,o1.entity_id,o1.record_id)=(slot->>'slotId',slot->>'resourceEntity',slot->>'ownerEntity',owner_id); END IF;
    d:=north_star_internal.booking_register_resource(t,e,storage,slot,target_id); diary_keys:=array_append(diary_keys,d.resource_key);
    IF d.kind='class' THEN RAISE EXCEPTION 'booking.unsupportedForClass'; END IF;
    plans:=plans||jsonb_build_array(jsonb_build_object('member',m,'binding',slot,'target',target_id,'diary',d.resource_key,
      'permission',member_op->'permissionId','excludedRoles',coalesce(member_op->'excludedRoleKeys','[]'))); END LOOP;
  diary_keys:=north_star_internal.booking_lock_diaries(diary_keys);
  PERFORM pg_advisory_xact_lock(hashtextextended(t::text||e::text||key::text,0));
  PERFORM north_star_internal.booking_lock_kit_endpoints(t,e,storage,plans);
  policy_version:=platform.lock_current_policy_epoch(t,e)::text;
  IF actor->>'policyVersion' IS DISTINCT FROM 'northstar.current-policy/'||policy_version THEN RAISE EXCEPTION 'booking.stalePolicy'; END IF;
  FOR plan IN SELECT value FROM jsonb_array_elements(plans) ORDER BY value#>>'{binding,ownerEntity}',(value#>>'{member,recordId}')::uuid LOOP
    m:=plan->'member'; slot:=plan->'binding'; owner_id:=(m->>'recordId')::uuid;
    SELECT * INTO STRICT d FROM platform.booking_resources WHERE resource_key=(plan->>'diary')::uuid;
    company:=north_star_internal.booking_endpoint(t,e,storage,slot->>'ownerEntity',owner_id,false);
    IF (company_set AND company IS DISTINCT FROM group_company) OR (d.company_id IS NOT NULL AND d.company_id IS DISTINCT FROM company)
      OR north_star_internal.booking_endpoint(t,e,storage,d.entity_id,d.record_id,false) IS DISTINCT FROM d.company_id
      OR (d.kind,d.unit,d.quantity_scale) IS DISTINCT FROM (slot->>'kind',slot->>'unit',(slot->>'scale')::integer)
      THEN RAISE EXCEPTION 'booking.endpointUnavailable'; END IF;
    IF (m->>'recordId',slot->>'ownerEntity')=(input->>'recordId',binding->>'ownerEntity') THEN
      IF m->'expectedOwnerRevision' IS DISTINCT FROM input->'expectedOwnerRevision' THEN RAISE EXCEPTION 'booking.staleOwnerRevision'; END IF;
      root_found:=true; END IF;
    group_company:=company; company_set:=true;
    PERFORM north_star_internal.booking_require_permission(t,e,principal,company,plan->>'permission',slot->>'ownerEntity',plan->'excludedRoles');
    PERFORM north_star_internal.booking_require_permission(t,e,principal,company,slot->>'ownerReadPermission',slot->>'ownerEntity');
    PERFORM north_star_internal.booking_require_permission(t,e,principal,d.company_id,slot->>'resourceReadPermission',d.entity_id);
    INSERT INTO platform.booking_owner_cursors(tenant_id,environment_id,company_id,entity_id,record_id)
      VALUES(t,e,company,slot->>'ownerEntity',owner_id) ON CONFLICT DO NOTHING;
    SELECT * INTO STRICT o FROM platform.booking_owner_cursors WHERE (tenant_id,environment_id,entity_id,record_id)=(t,e,slot->>'ownerEntity',owner_id)
      AND company_id IS NOT DISTINCT FROM company;
    cursors:=array_append(cursors,o.owner_key); prepared:=prepared||jsonb_build_array(plan||jsonb_build_object('ownerKey',o.owner_key)); END LOOP;
  IF NOT root_found OR (SELECT count(DISTINCT (p->>'ownerKey',p#>>'{binding,slotId}')) FROM jsonb_array_elements(prepared) p)<>member_count
    THEN RAISE EXCEPTION 'booking.invalidGroup'; END IF;
  PERFORM north_star_internal.booking_require_permission(t,e,principal,group_company,group_op->>'permissionId',binding->>'ownerEntity',coalesce(group_op->'excludedRoleKeys','[]'));
  PERFORM north_star_internal.booking_require_permission(t,e,principal,group_company,binding->>'ownerReadPermission',binding->>'ownerEntity');
  IF group_op->>'confirmation'='humanRequired' OR actor->>'channel'='WORKFLOW' THEN
    SELECT g.* INTO approval FROM platform.booking_approval_grants g WHERE g.grant_id=(actor->>'approvalGrantId')::uuid
      AND (g.tenant_id,g.environment_id,g.principal_id,g.release_id,g.fence,g.operation_id,g.request_key,g.input,g.channel)=
        (t,e,principal,r,fence_number,action,key,booking_apply_kit.input,actor->>'channel') FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'booking.approvalRequired'; END IF;
    actor:=actor||jsonb_build_object('approvingHumanId',approval.human_id); END IF;
  SELECT * INTO previous_receipt FROM platform.booking_receipts WHERE NOT system_expiry AND (tenant_id,environment_id,request_key)=(t,e,key);
  IF FOUND THEN
    IF (previous_receipt.actor_id,previous_receipt.release_id,previous_receipt.operation_id,previous_receipt.input) IS DISTINCT FROM (principal,r,action,input)
      THEN RAISE EXCEPTION 'booking.requestKeyConflict'; END IF;
    RETURN previous_receipt.result; END IF;
  IF approval.consumed THEN RAISE EXCEPTION 'booking.approvalSpent'; END IF;
  IF approval.grant_id IS NOT NULL THEN UPDATE platform.booking_approval_grants SET consumed=true WHERE grant_id=approval.grant_id; END IF;
  PERFORM FROM platform.booking_owner_cursors oc WHERE oc.owner_key=ANY(cursors) OR EXISTS(SELECT FROM platform.booking_commitments b
    WHERE b.resource_key=ANY(diary_keys) AND b.state IN ('hold','confirmed') AND b.owner_key=oc.owner_key) ORDER BY oc.owner_key FOR UPDATE;
  SELECT greatest(north_star_internal.booking_now(),max(decision_floor)) INTO decision FROM platform.booking_resources WHERE resource_key=ANY(diary_keys);
  UPDATE platform.booking_resources SET decision_floor=decision WHERE resource_key=ANY(diary_keys);
  FOR d IN SELECT * FROM platform.booking_resources WHERE resource_key=ANY(diary_keys) ORDER BY resource_key LOOP
    PERFORM north_star_internal.booking_expire(d.resource_key,decision); END LOOP;
  classes:=ARRAY(SELECT resource_key FROM platform.booking_resources WHERE resource_key=ANY(diary_keys) AND kind='class' ORDER BY resource_key);
  /* A failed last member rolls back every proposed change, after committing any independently due history. */ BEGIN
    IF command<>'hold' AND (SELECT count(*) FROM platform.booking_commitments c WHERE
      (c.tenant_id,c.environment_id,c.group_id)=(t,e,group_id_arg))<>member_count THEN RAISE EXCEPTION 'booking.invalidGroup'; END IF;
    SELECT jsonb_build_object('id',tenant_id,'zone',time_zone,'boundary',business_day_boundary) INTO STRICT calendar
      FROM platform.inventory_tenant_calendars WHERE tenant_id=t;
    -- Members of a class: compare the class answer before and after the whole kit (Q1).
    IF command='hold' AND cardinality(classes)>0 THEN
      FOR plan IN SELECT value FROM jsonb_array_elements(prepared) LOOP
        SELECT * INTO term FROM north_star_internal.booking_resolve_window(plan->'member'->'interval',calendar,decision,NULL);
        class_focus:=CASE WHEN class_focus IS NULL THEN term.occupied ELSE range_merge(class_focus,term.occupied) END; END LOOP;
      blocked_units:=north_star_internal.booking_blocked_members(t,e,r,classes);
      class_before:=north_star_internal.booking_class_before(classes,decision,class_focus,blocked_units); END IF;
    FOR plan IN SELECT value FROM jsonb_array_elements(prepared) LOOP
      m:=plan->'member'; slot:=plan->'binding';
      SELECT value->>'physicalTableName' INTO STRICT owner_table FROM jsonb_array_elements(storage->'entities') WHERE value->>'entityId'=slot->>'ownerEntity';
      EXECUTE format('SELECT revision FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3',owner_table)
        INTO STRICT owner_revision USING t,e,(m->>'recordId')::uuid;
      IF owner_revision IS DISTINCT FROM (m->>'expectedOwnerRevision')::bigint THEN RAISE EXCEPTION 'booking.staleOwnerRevision'; END IF;
      IF command='hold' THEN
        SELECT * INTO STRICT d FROM platform.booking_resources WHERE resource_key=(plan->>'diary')::uuid;
        qty:=(m->>'quantity')::numeric;
        IF qty IS NULL OR qty<=0 OR qty>='Infinity' OR trunc(qty,d.quantity_scale)<>qty OR (d.kind='unit' AND qty<>1) THEN RAISE EXCEPTION 'booking.invalidQuantity'; END IF;
        SELECT * INTO term FROM north_star_internal.booking_resolve_window(m->'interval',calendar,decision,NULL);
        kit_deadline:=least(kit_deadline,upper(term.occupied),decision+make_interval(secs=>(slot->>'holdSeconds')::integer));
        INSERT INTO platform.booking_commitments(tenant_id,environment_id,owner_key,slot_id,resource_key,kind,assigned_unit_key,
          group_id,group_kind,fulfilment_mode,binding,calendar,entered_interval,agreed_interval,occupied_interval,quantity,unit,state,deadline,revision)
        VALUES(t,e,(plan->>'ownerKey')::uuid,slot->>'slotId',d.resource_key,d.kind,CASE WHEN d.kind='unit' THEN d.resource_key END,
          group_id_arg,'kit',slot->>'fulfilmentMode',slot,calendar,m->'interval',term.agreed,term.occupied,qty,d.unit,'hold',kit_deadline,1)
          RETURNING * INTO STRICT inserted;
        IF (inserted.tenant_id,inserted.environment_id,inserted.owner_key,inserted.slot_id,inserted.resource_key,inserted.kind,
          inserted.group_id,inserted.group_kind,inserted.fulfilment_mode,inserted.binding,inserted.calendar,inserted.entered_interval,
          inserted.agreed_interval,inserted.occupied_interval,inserted.quantity,inserted.unit,inserted.state,inserted.deadline,inserted.revision)
          IS DISTINCT FROM (t,e,(plan->>'ownerKey')::uuid,slot->>'slotId',d.resource_key,d.kind,group_id_arg,'kit'::text,
          slot->>'fulfilmentMode',slot,calendar,m->'interval',term.agreed,term.occupied,qty,d.unit,'hold'::text,kit_deadline,1)
          OR inserted.assigned_unit_key IS DISTINCT FROM (CASE WHEN d.kind='unit' THEN d.resource_key END)
          THEN RAISE EXCEPTION 'booking.evidenceMismatch'; END IF;
      ELSE
        SELECT h.after_fact||jsonb_build_object('revision',h.revision+1,'state',CASE command WHEN 'confirm' THEN 'confirmed' ELSE 'cancelled' END)
          INTO expected FROM platform.booking_history h WHERE (h.tenant_id,h.environment_id,h.booking_id,h.revision)=
            (t,e,(m->>'bookingId')::uuid,(m->>'bookingRevision')::integer);
        UPDATE platform.booking_commitments c SET state=CASE command WHEN 'confirm' THEN 'confirmed' ELSE 'cancelled' END,revision=c.revision+1
          WHERE (c.tenant_id,c.environment_id,c.group_id,c.booking_id,c.owner_key,c.resource_key,c.revision)=
            (t,e,group_id_arg,(m->>'bookingId')::uuid,(plan->>'ownerKey')::uuid,(plan->>'diary')::uuid,(m->>'bookingRevision')::integer)
            AND (c.state='hold' OR (command='cancel' AND c.state='confirmed')) RETURNING * INTO inserted;
        IF NOT FOUND THEN RAISE EXCEPTION 'booking.staleRevision'; END IF;
        IF to_jsonb(inserted) IS DISTINCT FROM expected THEN RAISE EXCEPTION 'booking.evidenceMismatch'; END IF; END IF; END LOOP;
    IF command='hold' THEN
      UPDATE platform.booking_commitments c SET deadline=kit_deadline WHERE (c.tenant_id,c.environment_id,c.group_id)=(t,e,group_id_arg);
      GET DIAGNOSTICS n=ROW_COUNT;
      IF n<>member_count OR EXISTS(SELECT FROM platform.booking_commitments c WHERE
        (c.tenant_id,c.environment_id,c.group_id)=(t,e,group_id_arg) AND c.deadline IS DISTINCT FROM kit_deadline)
        THEN RAISE EXCEPTION 'booking.evidenceMismatch'; END IF;
      FOR f IN SELECT * FROM platform.booking_commitments c WHERE (c.tenant_id,c.environment_id,c.group_id)=(t,e,group_id_arg) LOOP
        SELECT * INTO STRICT d FROM platform.booking_resources WHERE resource_key=f.resource_key;
        IF d.kind='pool' THEN PERFORM north_star_internal.booking_check_capacity(d.resource_key); END IF;
        PERFORM north_star_internal.booking_check_remaining(d,decision,f.occupied_interval); END LOOP;
      IF class_before IS NOT NULL THEN PERFORM north_star_internal.booking_class_check(classes,decision,class_focus,blocked_units,class_before); END IF; END IF;
    RETURN north_star_internal.booking_record_kit(t,e,group_id_arg,r,actor,action,key,input,decision,decision);
  EXCEPTION WHEN exclusion_violation THEN RETURN jsonb_build_object('refused','booking.noLongerAvailable');
    WHEN unique_violation THEN IF SQLERRM LIKE '%booking_live_owner_slot%' THEN RETURN jsonb_build_object('refused','booking.slotOccupied'); ELSE RAISE; END IF;
    WHEN raise_exception THEN IF SQLERRM LIKE 'booking.%' AND SQLERRM<>'booking.evidenceMismatch' THEN RETURN jsonb_build_object('refused',SQLERRM); ELSE RAISE; END IF; END;
EXCEPTION WHEN no_data_found OR too_many_rows THEN RAISE EXCEPTION 'booking.endpointUnavailable'; END $$;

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
      PERFORM north_star_internal.booking_require_unblocked(t,e,r,class_diary.entity_id,class_diary.record_id);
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

-- An outage alone is unavailable time. Only a live non-outage claim conflicts with a status.
CREATE FUNCTION north_star_internal.booking_block_conflict(keys uuid[],as_of timestamptz,horizon tstzrange)
RETURNS boolean LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT FROM platform.booking_commitments c WHERE c.resource_key=ANY(keys)
    AND c.binding->>'operation' IS DISTINCT FROM 'recordOutage' AND c.state IN ('hold','confirmed','inUse')
    AND NOT (c.state='hold' AND c.deadline<=as_of) AND
    (CASE WHEN c.state='inUse' AND upper(c.occupied_interval)<=as_of THEN tstzrange(lower(c.occupied_interval),NULL,'[)')
      ELSE c.occupied_interval END) && horizon)
$$;

CREATE OR REPLACE FUNCTION north_star_internal.booking_class_answer(d platform.booking_resources,as_of timestamptz,
  from_time timestamptz,until_time timestamptz,wanted numeric, blocked_units uuid[], blocked boolean) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE horizon tstzrange:=tstzrange(from_time,until_time,'[)'); s record; low integer:=0; high integer; mid integer;
  conflict boolean; limited boolean:=false; free_segments jsonb; least_free integer; seg_count integer; eligible uuid[]; BEGIN
  eligible:=ARRAY(SELECT m.unit_key FROM platform.booking_class_members m JOIN platform.booking_resources u ON u.resource_key=m.unit_key
    WHERE m.class_key=d.resource_key AND NOT (m.unit_key=ANY(blocked_units)) AND (u.company_id IS NULL OR u.company_id=d.company_id) ORDER BY m.unit_key);
  conflict:=EXISTS (SELECT FROM north_star_internal.booking_class_demand(d.resource_key,as_of) x WHERE x.short>0 AND x.win && horizon);
  conflict:=conflict OR north_star_internal.booking_block_conflict(blocked_units,as_of,horizon)
    OR (blocked AND north_star_internal.booking_block_conflict(ARRAY[d.resource_key],as_of,horizon));
  conflict:=conflict OR EXISTS (SELECT FROM platform.booking_class_members m
    CROSS JOIN LATERAL north_star_internal.booking_unit_occupancy(ARRAY[m.unit_key],as_of) a
    WHERE m.class_key=d.resource_key AND a.win && horizon
    GROUP BY m.unit_key,a.win HAVING (SELECT count(*) FROM north_star_internal.booking_unit_occupancy(ARRAY[m.unit_key],as_of) b
      WHERE b.win @> lower(a.win*horizon))>1);
  IF until_time>as_of THEN
    SELECT * INTO s FROM north_star_internal.booking_class_solve(d.resource_key,as_of,horizon,blocked_units);
    IF s.deficiency IS NULL OR NOT s.exact THEN limited:=true; ELSIF s.deficiency>0 THEN conflict:=true; END IF;
    IF NOT conflict AND NOT limited THEN
      high:=cardinality(eligible);
      WHILE low<high LOOP
        mid:=(low+high+1)/2;
        SELECT * INTO s FROM north_star_internal.booking_class_solve(d.resource_key,as_of,horizon,blocked_units,mid,d.company_id,horizon);
        IF s.deficiency=0 THEN low:=mid;
        ELSE high:=mid-1; IF s.deficiency IS NULL OR NOT s.exact THEN limited:=true; END IF; END IF; END LOOP; END IF; END IF;
  WITH members AS (SELECT u.resource_key,u.company_id FROM platform.booking_class_members m JOIN platform.booking_resources u
      ON u.resource_key=m.unit_key WHERE m.class_key=d.resource_key AND NOT (m.unit_key=ANY(blocked_units))),
  occupied AS (SELECT o.unit_key,o.win FROM north_star_internal.booking_unit_occupancy(ARRAY(SELECT resource_key FROM members),as_of) o WHERE o.win && horizon),
  unnamed AS (SELECT x.win,x.places,x.company FROM north_star_internal.booking_class_demand(d.resource_key,as_of) x WHERE x.places>0 AND x.win && horizon),
  bounds AS (SELECT from_time AS at UNION SELECT lower(win) FROM occupied WHERE horizon @> lower(win)
    UNION SELECT upper(win) FROM occupied WHERE NOT upper_inf(win) AND horizon @> upper(win)
    UNION SELECT lower(win) FROM unnamed WHERE horizon @> lower(win)
    UNION SELECT upper(win) FROM unnamed WHERE NOT upper_inf(win) AND horizon @> upper(win)),
  cuts AS (SELECT at,coalesce(lead(at) OVER (ORDER BY at),until_time) AS upto FROM bounds),
  -- Each company's claims take its dedicated units first. Only its excess
  -- demand competes with the other companies for shared units.
  balances AS (SELECT cuts.at,cuts.upto,net.company,sum(net.n) AS balance FROM cuts
    CROSS JOIN LATERAL (SELECT m.company_id AS company,1 AS n FROM members m WHERE NOT EXISTS
      (SELECT FROM occupied o WHERE o.unit_key=m.resource_key AND o.win @> cuts.at)
      UNION ALL SELECT x.company,-x.places FROM unnamed x WHERE x.win @> cuts.at
      UNION ALL SELECT NULL::uuid,0) net GROUP BY cuts.at,cuts.upto,net.company),
  seg AS (SELECT at,upto,greatest(0,sum(CASE WHEN company IS NULL THEN balance ELSE least(balance,0) END))
    +coalesce(sum(greatest(balance,0)) FILTER (WHERE company=d.company_id),0) AS free FROM balances GROUP BY at,upto),
  marked AS (SELECT seg.*,CASE WHEN free IS DISTINCT FROM lag(free) OVER (ORDER BY at) THEN 1 ELSE 0 END AS brk FROM seg),
  grouped AS (SELECT marked.*,sum(brk) OVER (ORDER BY at) AS grp FROM marked),
  merged AS (SELECT min(at) AS s,max(upto) AS u,min(free) AS f FROM grouped GROUP BY grp)
  SELECT jsonb_agg(jsonb_build_object('start',merged.s,'end',merged.u,'free',(CASE WHEN blocked THEN 0 ELSE merged.f END)::text) ORDER BY merged.s),min(merged.f),count(*)
    INTO free_segments,least_free,seg_count FROM merged;
  IF seg_count>256 THEN RAISE EXCEPTION 'booking.availabilityLimit'; END IF;
  IF blocked OR limited OR conflict OR until_time<=as_of THEN low:=0; END IF;
  RETURN jsonb_build_object('recordId',d.record_id,'kind','class','unit',d.unit,'available',low::text,
    'fits',low>=coalesce(wanted,1),'shortfall',conflict,'conflict',conflict,'limit',limited,
    'rotating',NOT blocked AND coalesce(least_free,0)>low,'freeUnits',coalesce(free_segments,'[]'::jsonb)); END $$;

CREATE OR REPLACE FUNCTION platform.booking_availability(r uuid,fence_number bigint,qid text,ids uuid[],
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
    WHERE op->>'lifecycle'='active' AND op->'booking' ? 'resourceBlocks');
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
      blocked:=block_feature AND north_star_internal.booking_resource_blocked(t,e,r,entity,id) IS DISTINCT FROM false;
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
      ELSE north_star_internal.booking_resource_blocked(t,e,r,entity,id) IS DISTINCT FROM false END);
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

REVOKE ALL ON FUNCTION north_star_internal.booking_class_solve(uuid,timestamptz,tstzrange,uuid[],integer,uuid,tstzrange,uuid,uuid,jsonb,uuid),
  north_star_internal.booking_class_before(uuid[],timestamptz,tstzrange,uuid[]),
  north_star_internal.booking_class_check(uuid[],timestamptz,tstzrange,uuid[],jsonb),
  north_star_internal.booking_class_pick(platform.booking_commitments,timestamptz,uuid[]),
  north_star_internal.booking_check_class_confirm(platform.booking_commitments,timestamptz,uuid[]),
  north_star_internal.booking_block_conflict(uuid[],timestamptz,tstzrange),
  north_star_internal.booking_class_answer(platform.booking_resources,timestamptz,timestamptz,timestamptz,numeric,uuid[],boolean) FROM PUBLIC;

-- A preparation may be reused by an older activation process. Check that process's
-- operation reader inside the pointer write as well as verifying the release at admission.
CREATE FUNCTION north_star_internal.booking_activation_reader() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE required integer; supported integer; BEGIN
  IF NOT EXISTS (SELECT FROM jsonb_array_elements(
      north_star_internal.booking_projection(NEW.tenant_id,NEW.environment_id,NEW.release_id,'operationCatalogPayload')->'operations') op
    WHERE op->>'lifecycle'='active' AND op#>>'{effect,capability,targetId}'='northstar.booking:capability.commitments'
      AND op->'booking' ? 'resourceBlocks') THEN RETURN NEW; END IF;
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
REVOKE ALL ON FUNCTION north_star_internal.booking_activation_reader() FROM PUBLIC;
CREATE TRIGGER booking_activation_reader BEFORE INSERT OR UPDATE OF release_id ON platform.active_release_pointers
  FOR EACH ROW WHEN (NEW.release_id IS NOT NULL) EXECUTE FUNCTION north_star_internal.booking_activation_reader();
