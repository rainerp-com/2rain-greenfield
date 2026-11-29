-- BOOKING-2: which bookable records are free over [start, end), or how much of
-- a pool remains. One read-only routine applies the writer's claim, expiry,
-- overdue and capacity rules. It returns remaining quantities only, never
-- another booking's identity, owner or state.

-- The unit exclusion index is partial on kind='unit'. This one serves pool
-- reads, and unit reads too, over live claims only.
CREATE INDEX booking_live_claims ON platform.booking_commitments
  USING gist (resource_key, occupied_interval) WHERE state IN ('hold','confirmed','inUse');

CREATE FUNCTION platform.booking_availability(r uuid,fence_number bigint,qid text,ids uuid[],
  from_time timestamptz,until_time timestamptz,wanted numeric)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET timezone='UTC' AS $$
DECLARE
  t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  principal uuid:=nullif(current_setting('north_star.principal_id',true),'')::uuid;
  catalog jsonb; ops jsonb; storage jsonb; q jsonb; source_query jsonb; entity text; declared text[];
  id uuid; company uuid; d platform.booking_resources; as_of timestamptz; horizon tstzrange;
  answers jsonb:='[]'; segs jsonb; low numeric; seg_count integer; BEGIN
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
    WHERE (x.tenant_id,x.environment_id,x.entity_id)=(t,e,entity) AND x.record_id=ANY(ids);
  horizon:=tstzrange(from_time,until_time,'[)');
  FOR id IN SELECT x FROM unnest(ids) x ORDER BY x LOOP
    SELECT * INTO d FROM platform.booking_resources x WHERE (x.tenant_id,x.environment_id,x.entity_id,x.record_id)=(t,e,entity,id);
    IF NOT FOUND THEN
      -- Never registered: no claim and no capacity row. Only a unit-only declaration is free.
      low:=CASE WHEN declared=ARRAY['unit'] THEN 1 ELSE 0 END;
      answers:=answers||jsonb_build_array(jsonb_build_object('recordId',id,'kind',CASE WHEN cardinality(declared)=1 THEN declared[1] END,
        'unit',NULL,'available',low::text,'fits',low>=coalesce(wanted,1),'shortfall',false,
        'segments',jsonb_build_array(jsonb_build_object('start',from_time,'end',until_time,'remaining',low::text,'shortfall',false))));
      CONTINUE; END IF;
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
    SELECT jsonb_agg(jsonb_build_object('start',s,'end',u,'remaining',round(greatest(rem,0),d.quantity_scale)::text,'shortfall',rem<0) ORDER BY s),
      min(rem),count(*) INTO segs,low,seg_count FROM merged;
    IF seg_count>256 THEN RAISE EXCEPTION 'booking.availabilityLimit'; END IF;
    answers:=answers||jsonb_build_array(jsonb_build_object('recordId',id,'kind',d.kind,'unit',d.unit,
      'available',round(greatest(low,0),d.quantity_scale)::text,'fits',low>=coalesce(wanted,1),'shortfall',low<0,'segments',segs)); END LOOP;
  RETURN jsonb_build_object('schemaVersion','booking.availability/v1','asOf',as_of,
    'window',jsonb_build_object('start',from_time,'end',until_time),'quantity',coalesce(wanted,1)::text,'resources',answers);
EXCEPTION WHEN no_data_found OR too_many_rows THEN RAISE EXCEPTION 'booking.endpointUnavailable'; END $$;
REVOKE ALL ON FUNCTION platform.booking_availability(uuid,bigint,text,uuid[],timestamptz,timestamptz,numeric) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.booking_availability(uuid,bigint,text,uuid[],timestamptz,timestamptz,numeric) TO north_star_runtime;
