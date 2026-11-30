CREATE OR REPLACE FUNCTION north_star_internal.booking_projection(t uuid,e uuid,r uuid,payload_kind text)
RETURNS jsonb LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT (SELECT doc FROM platform.tenant_release_chunk_links c
    JOIN platform.tenant_release_projection_links p USING (tenant_id,environment_id,release_id,projection_instance_id)
    JOIN platform.release_artifact_blobs b ON b.content_hash=c.chunk_hash
      AND b.artifact_kind='projectionChunk'
    CROSS JOIN LATERAL (SELECT convert_from(b.canonical_bytes,'UTF8')::jsonb AS doc) payload
    WHERE (c.tenant_id,c.environment_id,c.release_id)=(t,e,r) AND doc->>'kind'=payload_kind
      AND p.projection_family_id=CASE payload_kind WHEN 'queryCatalogPayload' THEN 'northstar.compiler:projection-family.query-catalog'
        WHEN 'storageTargetPayload' THEN 'northstar.compiler:projection-family.storage-target'
        WHEN 'operationCatalogPayload' THEN 'northstar.compiler:projection-family.operation-catalog' END)
$$;

-- Work-to-resource comparisons. All identifiers come from a verified release.
CREATE FUNCTION north_star_internal.booking_eligibility_rules(t uuid,e uuid,r uuid) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  WITH operations AS MATERIALIZED (SELECT op FROM jsonb_array_elements(
    north_star_internal.booking_projection(t,e,r,'operationCatalogPayload')->'operations') op WHERE op->>'lifecycle'='active')
  SELECT coalesce(jsonb_agg((op->'booking')||jsonb_build_object('candidateReadPermission',
    CASE WHEN op#>>'{booking,kind}'='class' THEN (SELECT DISTINCT cmd.op#>>'{booking,memberReadPermission}' FROM operations cmd
      WHERE cmd.op#>>'{booking,bindingVersion}'='booking.class/v1' AND cmd.op#>>'{booking,resourceEntity}'=o.op#>>'{booking,resourceEntity}'
        AND cmd.op#>>'{booking,declarationRevision}'=o.op#>>'{booking,declarationRevision}')
      ELSE op#>>'{booking,resourceReadPermission}' END)),'[]'::jsonb) FROM operations o
  WHERE op->>'lifecycle'='active' AND op#>>'{effect,capability,targetId}'='northstar.booking:capability.commitments'
    AND op#>>'{booking,bindingVersion}'='booking.commitment/v1' AND op#>>'{booking,operation}'='hold'
    AND op->'booking' ? 'resourceEligibility'
$$;

CREATE FUNCTION north_star_internal.booking_eligibility_rule(rules jsonb,binding jsonb) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT b FROM jsonb_array_elements(rules) b WHERE
    (b->>'ownerEntity',b->>'slotId',b->>'resourceEntity',b->>'kind') =
    (binding->>'ownerEntity',binding->>'slotId',binding->>'resourceEntity',binding->>'kind') LIMIT 1
$$;

CREATE FUNCTION north_star_internal.booking_eligible(t uuid,e uuid,r uuid,storage jsonb,b jsonb,
  work uuid,work_company uuid,candidate_type text,candidate uuid,candidate_company uuid) RETURNS boolean
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE cond jsonb:=b->'resourceEligibility'; owner_spec jsonb; holder jsonb; rel jsonb; child_read text;
  cols text; val_col text; vals text[]; found_match boolean; scope_check text; BEGIN
  IF candidate_company IS NOT NULL AND candidate_company IS DISTINCT FROM work_company THEN RETURN false; END IF;
  IF cond IS NULL THEN RETURN true; END IF;
  IF north_star_internal.booking_endpoint(t,e,storage,b->>'ownerEntity',work,false) IS DISTINCT FROM work_company OR
    north_star_internal.booking_endpoint(t,e,storage,candidate_type,candidate,false) IS DISTINCT FROM candidate_company THEN RETURN false; END IF;
  SELECT ent INTO STRICT owner_spec FROM jsonb_array_elements(storage->'entities') ent WHERE ent->>'entityId'=b->>'ownerEntity';
  SELECT string_agg(format('%I::text',c->>'physicalName'),',') INTO cols FROM jsonb_array_elements(owner_spec->'columns') c
    WHERE cond->'workFields' ? (c->>'canonicalFieldId');
  IF cols IS NULL THEN RETURN false; END IF;
  EXECUTE format('SELECT array_remove(ARRAY[%s],NULL) FROM north_star_module.%I
    WHERE (tenant_id,environment_id,record_id)=($1,$2,$3) AND archived_at IS NULL',cols,owner_spec->>'physicalTableName')
    INTO vals USING t,e,work;
  IF cond->>'source'='related' THEN
    SELECT x INTO STRICT rel FROM jsonb_array_elements(storage->'relations') x WHERE x->>'relationId'=cond->>'relationId'
      AND x->>'targetEntityId'=candidate_type; END IF;
  SELECT ent,c->>'physicalName' INTO STRICT holder,val_col FROM jsonb_array_elements(storage->'entities') ent
    CROSS JOIN LATERAL jsonb_array_elements(ent->'columns') c
    WHERE ent->>'entityId'=coalesce(rel->>'sourceEntityId',candidate_type) AND c->>'canonicalFieldId'=cond->>'fieldId';
  IF rel IS NULL THEN
    EXECUTE format('SELECT %I::text = ANY($4) FROM north_star_module.%I
      WHERE (tenant_id,environment_id,record_id)=($1,$2,$3) AND archived_at IS NULL',val_col,holder->>'physicalTableName')
      INTO found_match USING t,e,candidate,array_remove(vals,'');
  ELSE
    SELECT q->>'permissionId' INTO STRICT child_read FROM jsonb_array_elements(
      north_star_internal.booking_projection(t,e,r,'queryCatalogPayload')->'queries') q WHERE q->>'queryId'=cond->>'queryId'
      AND q->>'tier'='q0' AND q->>'queryType'='list' AND q->>'sourceEntityId'=holder->>'entityId' AND q->>'lifecycle'='active';
    -- Reference rows with their own company must belong to this work. An owned child
    -- inherits its parent and, if it has a company column, must agree with that parent.
    scope_check:=CASE WHEN NOT (holder ? 'legalEntity') THEN 'true'
      WHEN rel->>'ownership'='parentScopedChild' THEN '(legal_entity_id IS NULL OR legal_entity_id=$6)'
      ELSE 'legal_entity_id IS NOT DISTINCT FROM $5' END;
    PERFORM north_star_internal.booking_require_permission(t,e,nullif(current_setting('north_star.principal_id',true),'')::uuid,
      CASE WHEN rel->>'ownership'='parentScopedChild' THEN candidate_company WHEN holder ? 'legalEntity' THEN work_company END,
      child_read,holder->>'entityId');
    EXECUTE format('SELECT EXISTS (SELECT FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2
      AND %I=$3 AND %I::text=ANY($4) AND archived_at IS NULL AND %s)',holder->>'physicalTableName',
      rel#>>'{relationColumn,physicalName}',val_col,scope_check) INTO found_match
      USING t,e,candidate,array_remove(vals,''),work_company,candidate_company; END IF;
  RETURN coalesce(found_match,false); END $$;

-- Closure discovery already holds the participating class diaries. Add the managed
-- rows whose current attributes feed anonymous promises to the same ordered lock pass.
CREATE FUNCTION north_star_internal.booking_eligibility_endpoints(t uuid,e uuid,plans jsonb) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE r uuid; rules jsonb; classes uuid[]; extra jsonb; BEGIN
  SELECT release_id INTO r FROM platform.active_release_pointers WHERE (tenant_id,environment_id)=(t,e);
  rules:=north_star_internal.booking_eligibility_rules(t,e,r);
  IF NOT EXISTS (SELECT FROM jsonb_array_elements(rules) b WHERE b->>'kind'='class'
    AND b#>>'{resourceEligibility,required}'='true') THEN RETURN plans; END IF;
  SELECT array_agg(d.resource_key) INTO classes FROM platform.booking_resources d WHERE d.kind='class'
    AND d.resource_key=ANY(north_star_internal.booking_diaries(ARRAY(SELECT u.resource_key FROM jsonb_array_elements(plans) p
      JOIN platform.booking_resources u ON (u.tenant_id,u.environment_id,u.entity_id,u.record_id)=
      (t,e,p#>>'{binding,resourceEntity}',(p->>'target')::uuid))))
    AND EXISTS (SELECT FROM jsonb_array_elements(rules) b WHERE b->>'resourceEntity'=d.entity_id AND b->>'kind'='class'
      AND b#>>'{resourceEligibility,required}'='true');
  IF classes IS NULL THEN RETURN plans; END IF;
  SELECT jsonb_agg(jsonb_build_object('binding',jsonb_build_object('ownerEntity',x.entity,'resourceEntity',x.entity),
    'member',jsonb_build_object('recordId',x.id),'target',x.id)) INTO extra FROM (
    SELECT u.entity_id AS entity,u.record_id AS id FROM platform.booking_resources u JOIN platform.booking_class_members m ON m.unit_key=u.resource_key
      WHERE m.class_key=ANY(classes)
    UNION SELECT o.entity_id,o.record_id FROM platform.booking_commitments c JOIN platform.booking_owner_cursors o USING(owner_key)
      WHERE c.resource_key=ANY(classes) AND c.state IN ('hold','confirmed','inUse')
        AND north_star_internal.booking_eligibility_rule(rules,c.binding)#>>'{resourceEligibility,required}'='true') x;
  RETURN plans||coalesce(extra,'[]'::jsonb); END $$;

ALTER FUNCTION north_star_internal.booking_lock_kit_endpoints(uuid,uuid,jsonb,jsonb) RENAME TO booking_lock_endpoint_plans;
CREATE FUNCTION north_star_internal.booking_lock_kit_endpoints(t uuid,e uuid,storage jsonb,plans jsonb) RETURNS void
LANGUAGE sql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
  SELECT north_star_internal.booking_lock_endpoint_plans(t,e,storage,north_star_internal.booking_eligibility_endpoints(t,e,plans))
$$;
CREATE OR REPLACE FUNCTION north_star_internal.booking_lock_endpoints(t uuid,e uuid,storage jsonb,owner_type text,owner_id uuid,target_type text,target_id uuid)
RETURNS void LANGUAGE sql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
  SELECT north_star_internal.booking_lock_kit_endpoints(t,e,storage,jsonb_build_array(jsonb_build_object(
    'binding',jsonb_build_object('ownerEntity',owner_type,'resourceEntity',target_type),'member',jsonb_build_object('recordId',owner_id),'target',target_id)))
$$;
CREATE OR REPLACE FUNCTION north_star_internal.booking_lock_resource_endpoints(t uuid,e uuid,storage jsonb,owner_type text,owner_id uuid,keys uuid[])
RETURNS void LANGUAGE sql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
  SELECT north_star_internal.booking_lock_kit_endpoints(t,e,storage,jsonb_agg(jsonb_build_object(
    'binding',jsonb_build_object('ownerEntity',owner_type,'resourceEntity',d.entity_id),'member',jsonb_build_object('recordId',owner_id),'target',d.record_id)))
  FROM platform.booking_resources d WHERE (d.tenant_id,d.environment_id)=(t,e) AND d.resource_key=ANY(keys)
$$;

-- All writers, including kits, imports, replacement units and class pins, reach
-- this trigger after their endpoint locks and receipt replay.
CREATE FUNCTION north_star_internal.booking_check_eligibility() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE b jsonb; r uuid; o platform.booking_owner_cursors; d platform.booking_resources; decision timestamptz; BEGIN
  IF TG_OP='UPDATE' AND OLD.resource_key=NEW.resource_key AND OLD.occupied_interval @> NEW.occupied_interval
    AND NEW.quantity<=OLD.quantity AND (OLD.state=NEW.state OR (OLD.state,NEW.state) NOT IN (('hold','confirmed'),('confirmed','inUse'),('noShow','inUse')))
    THEN RETURN NEW; END IF;
  SELECT * INTO STRICT d FROM platform.booking_resources WHERE resource_key=NEW.resource_key;
  decision:=greatest(north_star_internal.booking_now(),d.decision_floor);
  IF upper(NEW.occupied_interval)<=decision AND NOT (TG_OP='UPDATE' AND NEW.state='inUse' AND
      (OLD.state<>'inUse' OR OLD.resource_key<>NEW.resource_key)) THEN RETURN NEW; END IF;
  SELECT release_id INTO STRICT r FROM platform.active_release_pointers WHERE (tenant_id,environment_id)=(NEW.tenant_id,NEW.environment_id);
  b:=north_star_internal.booking_eligibility_rule(north_star_internal.booking_eligibility_rules(NEW.tenant_id,NEW.environment_id,r),NEW.binding);
  IF b#>>'{resourceEligibility,required}' IS DISTINCT FROM 'true' THEN RETURN NEW; END IF;
  SELECT * INTO STRICT o FROM platform.booking_owner_cursors WHERE owner_key=NEW.owner_key;
  PERFORM north_star_internal.booking_require_permission(d.tenant_id,d.environment_id,
    nullif(current_setting('north_star.principal_id',true),'')::uuid,o.company_id,b->>'ownerReadPermission',o.entity_id);
  PERFORM north_star_internal.booking_require_permission(d.tenant_id,d.environment_id,
    nullif(current_setting('north_star.principal_id',true),'')::uuid,d.company_id,b->>'candidateReadPermission',d.entity_id);
  IF NOT north_star_internal.booking_eligible(d.tenant_id,d.environment_id,r,
    north_star_internal.booking_projection(d.tenant_id,d.environment_id,r,'storageTargetPayload'),b,o.record_id,o.company_id,d.entity_id,d.record_id,d.company_id)
    THEN RAISE EXCEPTION 'booking.resourceIneligible'; END IF;
  RETURN NEW; END $$;
CREATE TRIGGER booking_check_eligibility BEFORE INSERT OR UPDATE ON platform.booking_commitments FOR EACH ROW
  WHEN (NEW.kind<>'class' AND NEW.state IN ('hold','confirmed','inUse') AND NEW.binding->>'operation' IS DISTINCT FROM 'recordOutage')
  EXECUTE FUNCTION north_star_internal.booking_check_eligibility();

-- NULL denotes an unrestricted class place. An empty array has no witness.
CREATE FUNCTION north_star_internal.booking_eligible_members(t uuid,e uuid,r uuid,storage jsonb,b jsonb,
  work uuid,work_company uuid,cls uuid) RETURNS uuid[]
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE WHEN b IS NOT NULL THEN ARRAY(SELECT u.resource_key
    FROM platform.booking_class_members m JOIN platform.booking_resources u ON u.resource_key=m.unit_key
    WHERE m.class_key=cls AND (u.tenant_id,u.environment_id)=(t,e)
      AND north_star_internal.booking_eligible(t,e,r,storage,b,work,work_company,u.entity_id,u.record_id,u.company_id)
    ORDER BY u.resource_key) END
$$;

CREATE OR REPLACE FUNCTION north_star_internal.booking_solve_eligible(
  class_key uuid, decision timestamptz, focus tstzrange, blocked_units uuid[],
  extra_places integer DEFAULT 0, extra_company uuid DEFAULT NULL, extra_window tstzrange DEFAULT NULL,
  fixed_unit uuid DEFAULT NULL, excluded_unit uuid DEFAULT NULL, prior_short jsonb DEFAULT NULL, omitted_claim uuid DEFAULT NULL,
  offer_units uuid[] DEFAULT NULL, pick_claim uuid DEFAULT NULL,
  OUT deficiency integer, OUT exact boolean, OUT place_claims uuid[], OUT place_units uuid[])
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  cls platform.booking_resources; active_release uuid; rules jsonb; storage jsonb;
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
    WHERE m.class_key=booking_solve_eligible.class_key AND m.unit_key IS DISTINCT FROM excluded_unit
      AND NOT (m.unit_key=ANY(blocked_units));
  units:=coalesce(units,'{}'); unit_company:=coalesce(unit_company,'{}'); n_units:=cardinality(units);
  SELECT * INTO STRICT cls FROM platform.booking_resources WHERE resource_key=class_key;
  SELECT release_id INTO STRICT active_release FROM platform.active_release_pointers WHERE (tenant_id,environment_id)=(cls.tenant_id,cls.environment_id);
  rules:=north_star_internal.booking_eligibility_rules(cls.tenant_id,cls.environment_id,active_release);
  IF rules<>'[]' THEN storage:=north_star_internal.booking_projection(cls.tenant_id,cls.environment_id,active_release,'storageTargetPayload'); END IF;
  FOR rec IN
    WITH demand AS MATERIALIZED (
      SELECT x.claim,x.company,x.win,x.places-coalesce((prior_short->>x.claim::text)::integer,0) AS places,
        CASE WHEN x.claim=pick_claim THEN offer_units
          WHEN b.rule#>>'{resourceEligibility,required}'='true' THEN north_star_internal.booking_eligible_members(
            cls.tenant_id,cls.environment_id,active_release,storage,b.rule,o.record_id,x.company,class_key) END AS allowed
        FROM north_star_internal.booking_class_demand(class_key,decision) x
        JOIN platform.booking_commitments c ON (c.tenant_id,c.environment_id,c.booking_id)=(cls.tenant_id,cls.environment_id,x.claim) JOIN platform.booking_owner_cursors o USING(owner_key)
        CROSS JOIN LATERAL (SELECT north_star_internal.booking_eligibility_rule(rules,c.binding) AS rule) b
        WHERE x.places>0 AND x.win && span AND x.claim IS DISTINCT FROM omitted_claim
      UNION ALL SELECT NULL::uuid,extra_company,extra,extra_places,offer_units WHERE extra_places>0 AND NOT isempty(extra)),
    expanded AS (SELECT d.claim,d.company,d.win,d.allowed,i FROM demand d CROSS JOIN LATERAL generate_series(1,d.places) i),
    occupied AS (
      SELECT o.unit_key,o.win FROM north_star_internal.booking_unit_occupancy(units,decision) o WHERE o.win && span
      UNION ALL SELECT fixed_unit,extra WHERE fixed_unit IS NOT NULL AND NOT isempty(extra))
    SELECT e.claim,lower(e.win) AS lo,coalesce(upper(e.win),'infinity') AS hi,
      coalesce((SELECT array_agg(x.idx::integer ORDER BY x.idx) FROM unnest(units,unit_company) WITH ORDINALITY AS x(key,company,idx)
        WHERE (x.company IS NULL OR x.company=e.company)
          AND (e.allowed IS NULL OR x.key=ANY(e.allowed))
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

CREATE OR REPLACE FUNCTION north_star_internal.booking_class_solve(
  class_key uuid, decision timestamptz, focus tstzrange, blocked_units uuid[],
  extra_places integer DEFAULT 0, extra_company uuid DEFAULT NULL, extra_window tstzrange DEFAULT NULL,
  fixed_unit uuid DEFAULT NULL, excluded_unit uuid DEFAULT NULL, prior_short jsonb DEFAULT NULL, omitted_claim uuid DEFAULT NULL,
  OUT deficiency integer, OUT exact boolean, OUT place_claims uuid[], OUT place_units uuid[])
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT * FROM north_star_internal.booking_solve_eligible(class_key,decision,focus,blocked_units,extra_places,
    extra_company,extra_window,fixed_unit,excluded_unit,prior_short,omitted_claim)
$$;

CREATE OR REPLACE FUNCTION north_star_internal.booking_class_pick(claim platform.booking_commitments, decision timestamptz, blocked_units uuid[]) RETURNS uuid
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE s record; i integer; company uuid; work uuid; cls platform.booking_resources; r uuid; b jsonb; eligible uuid[]; BEGIN
  IF claim.kind IS DISTINCT FROM 'class' THEN RETURN NULL; END IF;
  SELECT * INTO STRICT cls FROM platform.booking_resources WHERE resource_key=claim.resource_key;
  SELECT release_id INTO STRICT r FROM platform.active_release_pointers WHERE (tenant_id,environment_id)=(cls.tenant_id,cls.environment_id);
  b:=north_star_internal.booking_eligibility_rule(north_star_internal.booking_eligibility_rules(cls.tenant_id,cls.environment_id,r),claim.binding);
  SELECT company_id,record_id INTO STRICT company,work FROM platform.booking_owner_cursors WHERE owner_key=claim.owner_key;
  IF b IS NOT NULL THEN
    PERFORM north_star_internal.booking_require_permission(cls.tenant_id,cls.environment_id,
      nullif(current_setting('north_star.principal_id',true),'')::uuid,company,b->>'ownerReadPermission',b->>'ownerEntity');
    PERFORM north_star_internal.booking_require_permission(cls.tenant_id,cls.environment_id,
      nullif(current_setting('north_star.principal_id',true),'')::uuid,scope.company_id,b->>'candidateReadPermission',scope.entity_id)
      FROM (SELECT DISTINCT u.company_id,u.entity_id FROM platform.booking_class_members m JOIN platform.booking_resources u ON u.resource_key=m.unit_key
        WHERE m.class_key=cls.resource_key AND (u.company_id IS NULL OR u.company_id=company)) scope;
    eligible:=north_star_internal.booking_eligible_members(cls.tenant_id,cls.environment_id,r,
      north_star_internal.booking_projection(cls.tenant_id,cls.environment_id,r,'storageTargetPayload'),b,work,company,cls.resource_key); END IF;
  SELECT * INTO s FROM north_star_internal.booking_solve_eligible(claim.resource_key,decision,claim.occupied_interval,blocked_units,
    offer_units=>eligible,pick_claim=>claim.booking_id);
  FOR i IN 1..coalesce(cardinality(s.place_claims),0) LOOP
    IF s.place_claims[i]=claim.booking_id AND s.place_units[i] IS NOT NULL THEN RETURN s.place_units[i]; END IF; END LOOP;
  SELECT * INTO s FROM north_star_internal.booking_solve_eligible(claim.resource_key,decision,claim.occupied_interval,blocked_units,1,company,claim.occupied_interval,offer_units=>eligible,pick_claim=>claim.booking_id);
  FOR i IN 1..coalesce(cardinality(s.place_claims),0) LOOP
    IF s.place_claims[i] IS NULL AND s.place_units[i] IS NOT NULL THEN RETURN s.place_units[i]; END IF; END LOOP;
  RETURN NULL; END $$;

-- The offer restricts only the hypothetical additional places. Existing demand
-- keeps its own candidates, even if the proposed work needs different attributes.
CREATE FUNCTION north_star_internal.booking_work_capacity(cls uuid,as_of timestamptz,win tstzrange,
  blocked uuid[],allowed uuid[],company uuid, OUT available integer, OUT limited boolean)
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE high integer:=cardinality(allowed); mid integer; s record; BEGIN
  available:=0; limited:=false;
  IF upper(win)<=as_of THEN RETURN; END IF;
  WHILE available<high LOOP
    mid:=(available+high+1)/2;
    SELECT * INTO s FROM north_star_internal.booking_solve_eligible(cls,as_of,win,blocked,mid,company,win,offer_units=>allowed);
    IF s.deficiency=0 THEN available:=mid;
    ELSE high:=mid-1; limited:=limited OR s.deficiency IS NULL OR NOT s.exact; END IF; END LOOP; END $$;

-- Retain BOOKING-2's scoped occupancy calculation and both grants for each
-- member. Its raw answer stays private when the release requires work context.
ALTER FUNCTION platform.booking_availability(uuid,bigint,text,uuid[],timestamptz,timestamptz,numeric) SET SCHEMA north_star_internal;
REVOKE ALL ON FUNCTION north_star_internal.booking_availability(uuid,bigint,text,uuid[],timestamptz,timestamptz,numeric) FROM north_star_runtime;

CREATE FUNCTION platform.booking_availability(r uuid,fence_number bigint,qid text,ids uuid[],
  from_time timestamptz,until_time timestamptz,wanted numeric,hold_operation text,work uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET timezone='UTC' AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  principal uuid:=nullif(current_setting('north_star.principal_id',true),'')::uuid;
  base jsonb; rules jsonb; b jsonb; condition_binding jsonb; storage jsonb; entity text; item jsonb; offers jsonb:='[]';
  rid uuid; company uuid; work_company uuid; cls uuid; as_of timestamptz; offer_window tstzrange;
  blocked uuid[]; allowed uuid[]; total record; cuts timestamptz[]; i integer; part record; segments jsonb; least_free integer; BEGIN
  base:=north_star_internal.booking_availability(r,fence_number,qid,ids,from_time,until_time,wanted);
  SELECT q->>'sourceEntityId' INTO STRICT entity FROM jsonb_array_elements(north_star_internal.booking_projection(t,e,r,'queryCatalogPayload')->'queries') q
    WHERE q->>'queryId'=qid;
  rules:=north_star_internal.booking_eligibility_rules(t,e,r);
  IF hold_operation IS NULL AND work IS NULL THEN
    IF EXISTS (SELECT FROM jsonb_array_elements(rules) rule WHERE rule->>'resourceEntity'=entity)
      THEN RAISE EXCEPTION 'booking.eligibilityWorkRequired'; END IF;
    RETURN base; END IF;
  SELECT op->'booking' INTO STRICT b FROM jsonb_array_elements(north_star_internal.booking_projection(t,e,r,'operationCatalogPayload')->'operations') op
    WHERE op->>'operationId'=hold_operation AND op->>'lifecycle'='active' AND op#>>'{booking,operation}'='hold'
      AND op#>>'{effect,capability,targetId}'='northstar.booking:capability.commitments'
      AND op#>>'{booking,bindingVersion}'='booking.commitment/v1' AND op#>>'{booking,resourceEntity}'=entity;
  storage:=north_star_internal.booking_projection(t,e,r,'storageTargetPayload');
  work_company:=north_star_internal.booking_endpoint(t,e,storage,b->>'ownerEntity',work,false);
  PERFORM north_star_internal.booking_require_permission(t,e,principal,work_company,b->>'ownerReadPermission',b->>'ownerEntity');
  condition_binding:=north_star_internal.booking_eligibility_rule(rules,b);
  as_of:=(base->>'asOf')::timestamptz; offer_window:=tstzrange(from_time,until_time,'[)');
  FOR item IN SELECT value FROM jsonb_array_elements(base->'resources') LOOP
    rid:=(item->>'recordId')::uuid;
    IF item->>'kind' IS NOT NULL AND item->>'kind'<>b->>'kind' THEN CONTINUE; END IF;
    company:=north_star_internal.booking_endpoint(t,e,storage,entity,rid,false);
    IF company IS NOT NULL AND company IS DISTINCT FROM work_company THEN CONTINUE; END IF;
    PERFORM north_star_internal.booking_require_permission(t,e,principal,company,b->>'resourceReadPermission',entity);
    IF item->>'kind' IS NULL THEN
      -- No diary exists and the released hold disambiguates the resource kind.
      item:=item||jsonb_build_object('kind',b->>'kind');
      IF b->>'kind'='unit' AND NOT coalesce((item->>'blocked')::boolean,false) THEN
        item:=jsonb_set(item||jsonb_build_object('available','1','fits',coalesce(wanted,1)<=1),'{segments,0,remaining}','"1"'); END IF; END IF;
    IF b->>'kind'<>'class' THEN
      IF NOT north_star_internal.booking_eligible(t,e,r,storage,condition_binding,work,work_company,entity,rid,company) THEN CONTINUE; END IF;
    ELSIF item->>'kind'='class' AND item ? 'freeUnits' THEN
      SELECT resource_key INTO STRICT cls FROM platform.booking_resources WHERE (tenant_id,environment_id,entity_id,record_id)=(t,e,entity,rid);
      blocked:=north_star_internal.booking_blocked_members(t,e,r,ARRAY[cls]);
      allowed:=north_star_internal.booking_eligible_members(t,e,r,storage,b,work,work_company,cls);
      SELECT * INTO total FROM north_star_internal.booking_work_capacity(cls,as_of,offer_window,blocked,allowed,work_company);
      SELECT ARRAY(SELECT DISTINCT at FROM (
        SELECT from_time AS at UNION ALL SELECT until_time UNION ALL
        SELECT unnest(ARRAY[lower(o.win),upper(o.win)]) FROM north_star_internal.booking_unit_occupancy(
          ARRAY(SELECT unit_key FROM platform.booking_class_members WHERE class_key=cls),as_of) o WHERE o.win && offer_window
        UNION ALL SELECT unnest(ARRAY[lower(x.win),upper(x.win)]) FROM north_star_internal.booking_class_demand(cls,as_of) x
          WHERE x.places>0 AND x.win && offer_window) changes WHERE at BETWEEN from_time AND until_time ORDER BY at LIMIT 258) INTO cuts;
      IF cardinality(cuts)>257 THEN RAISE EXCEPTION 'booking.availabilityLimit'; END IF;
      segments:='[]'; least_free:=NULL;
      FOR i IN 1..cardinality(cuts)-1 LOOP
        SELECT * INTO part FROM north_star_internal.booking_work_capacity(cls,as_of,tstzrange(cuts[i],cuts[i+1],'[)'),blocked,allowed,work_company);
        IF (item->>'blocked')::boolean THEN part.available:=0; END IF;
        least_free:=least(least_free,part.available);
        IF segments#>>'{-1,free}'=part.available::text THEN
          segments:=jsonb_set(segments,'{-1,end}',to_jsonb(cuts[i+1]));
        ELSE segments:=segments||jsonb_build_array(jsonb_build_object('start',cuts[i],'end',cuts[i+1],'free',part.available::text)); END IF;
        total.limited:=total.limited OR part.limited; END LOOP;
      total.limited:=total.limited OR (item->>'limit')::boolean;
      IF (item->>'blocked')::boolean OR (item->>'conflict')::boolean OR total.limited THEN total.available:=0; END IF;
      item:=item||jsonb_build_object('available',total.available::text,'fits',total.available>=coalesce(wanted,1),
        'limit',total.limited,'rotating',least_free>total.available,'freeUnits',segments); END IF;
    offers:=offers||jsonb_build_array(item); END LOOP;
  RETURN jsonb_set(base,'{resources}',offers);
EXCEPTION WHEN no_data_found OR too_many_rows THEN RAISE EXCEPTION 'booking.endpointUnavailable'; END $$;
CREATE FUNCTION platform.booking_availability(r uuid,fence_number bigint,qid text,ids uuid[],from_time timestamptz,until_time timestamptz,wanted numeric)
RETURNS jsonb LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT platform.booking_availability(r,fence_number,qid,ids,from_time,until_time,wanted,NULL,NULL)
$$;
REVOKE ALL ON FUNCTION platform.booking_availability(uuid,bigint,text,uuid[],timestamptz,timestamptz,numeric,text,uuid),
  platform.booking_availability(uuid,bigint,text,uuid[],timestamptz,timestamptz,numeric) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.booking_availability(uuid,bigint,text,uuid[],timestamptz,timestamptz,numeric,text,uuid),
  platform.booking_availability(uuid,bigint,text,uuid[],timestamptz,timestamptz,numeric) TO north_star_runtime;

REVOKE ALL ON FUNCTION north_star_internal.booking_eligibility_rules(uuid,uuid,uuid),
  north_star_internal.booking_eligibility_rule(jsonb,jsonb),
  north_star_internal.booking_eligible(uuid,uuid,uuid,jsonb,jsonb,uuid,uuid,text,uuid,uuid),
  north_star_internal.booking_eligible_members(uuid,uuid,uuid,jsonb,jsonb,uuid,uuid,uuid),
  north_star_internal.booking_work_capacity(uuid,timestamptz,tstzrange,uuid[],uuid[],uuid),
  north_star_internal.booking_solve_eligible(uuid,timestamptz,tstzrange,uuid[],integer,uuid,tstzrange,uuid,uuid,jsonb,uuid,uuid[],uuid),
  north_star_internal.booking_lock_kit_endpoints(uuid,uuid,jsonb,jsonb),
  north_star_internal.booking_eligibility_endpoints(uuid,uuid,jsonb),north_star_internal.booking_check_eligibility() FROM PUBLIC;

CREATE OR REPLACE FUNCTION north_star_internal.booking_activation_reader() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE required integer; supported integer; BEGIN
  IF NOT EXISTS (SELECT FROM jsonb_array_elements(
      north_star_internal.booking_projection(NEW.tenant_id,NEW.environment_id,NEW.release_id,'operationCatalogPayload')->'operations') op
    WHERE op#>>'{effect,capability,targetId}'='northstar.booking:capability.commitments'
      AND (op->'booking' ? 'resourceEligibility' OR (op->>'lifecycle'='active' AND op->'booking' ? 'resourceBlocks'))) THEN RETURN NEW; END IF;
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
