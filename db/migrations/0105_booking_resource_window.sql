CREATE INDEX booking_window_agreed ON platform.booking_commitments USING gist (resource_key,agreed_interval)
  WHERE state IN ('hold','confirmed','inUse','completed','returned');
CREATE INDEX booking_window_decision_floor ON platform.booking_resources (tenant_id,environment_id,decision_floor DESC);
CREATE INDEX booking_window_overdue ON platform.booking_commitments (resource_key,upper(occupied_interval))
  WHERE state='inUse';

-- A company-owned record ID only identifies a status within its company.
CREATE FUNCTION north_star_internal.booking_window_blocked(t uuid,e uuid,id uuid,company uuid,operand jsonb,company_owned boolean)
RETURNS boolean LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE status text; BEGIN
  IF NOT company_owned THEN RETURN north_star_internal.booking_eval_block(t,e,id,operand); END IF;
  IF operand IS NULL THEN RETURN false; END IF;
  IF operand->>'column' IS NULL OR operand->>'relation' IS NULL THEN RETURN NULL; END IF;
  EXECUTE format('SELECT %I::text FROM north_star_module.%I WHERE
    (tenant_id,environment_id,record_id,legal_entity_id)=($1,$2,$3,$4) AND archived_at IS NULL',operand->>'column',operand->>'relation')
    INTO status USING t,e,id,company;
  IF (operand->'domain' ? status) IS DISTINCT FROM true THEN RETURN NULL; END IF;
  RETURN operand->'values' ? status;
EXCEPTION WHEN undefined_table OR undefined_column THEN RETURN NULL; END $$;
REVOKE ALL ON FUNCTION north_star_internal.booking_window_blocked(uuid,uuid,uuid,uuid,jsonb,boolean) FROM PUBLIC;

-- Read the typed unit diaries named by a released resource-window query.
-- No row from the commitments table is exposed to the runtime role.
CREATE FUNCTION platform.booking_resource_window(
  r uuid, fence_number bigint, qid text, working_company uuid, ids uuid[], slots text[],
  from_time timestamptz, until_time timestamptz, after_record uuid, after_start timestamptz,
  after_segment text, page_size integer, resource_after uuid, row_limit integer,
  resource_label text, owner_fields text[], display_filters jsonb, permit_detail boolean, permit_owner boolean)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET timezone='UTC' AS $$
DECLARE
  t uuid := north_star_internal.trusted_tenant_id();
  e uuid := north_star_internal.trusted_environment_id();
  actor uuid := nullif(current_setting('north_star.principal_id',true),'')::uuid;
  catalog jsonb; storage jsonb; q jsonb; resource_list jsonb; resource_get jsonb; owner_get jsonb; detail_get jsonb;
  entity text; job_type text; resource_company uuid; rid uuid; owner_table text;
  detail_allowed boolean; owner_allowed boolean; grants jsonb;
  horizon tstzrange; decision timestamptz; payload jsonb; statuses jsonb; candidate_count integer;
  blocked_operand jsonb; class_id uuid; unit_key uuid; unit_keys uuid[] := ARRAY[]::uuid[]; blocked_units uuid[]; capacity text;
  prior_fit record; next_fit record; resource_spec jsonb; owner_spec jsonb;
  resource_column text; field_id text; owner_column text; owner_values text := 'jsonb_build_object('; filter_sql text := 'true';
  page_rows jsonb; has_more boolean; requested uuid[] := ids; row_scope text; BEGIN
  IF actor IS NULL OR NOT EXISTS (SELECT FROM platform.active_release_pointers
      WHERE (tenant_id,environment_id,release_id,fence)=(t,e,r,fence_number)) THEN
    RAISE EXCEPTION 'booking.staleRelease'; END IF;
  IF working_company IS NULL OR (ids IS NOT NULL AND cardinality(ids) NOT BETWEEN 1 AND 20)
    OR (SELECT count(DISTINCT id) FROM unnest(ids) id) <> cardinality(ids)
    OR row_limit IS NULL OR row_limit NOT BETWEEN 1 AND 20 OR resource_label IS NULL
    OR cardinality(owner_fields) NOT BETWEEN 1 AND 4 OR array_position(owner_fields,NULL) IS NOT NULL
    OR jsonb_typeof(display_filters) IS DISTINCT FROM 'object' OR owner_fields IS NULL
    OR slots IS NULL OR cardinality(slots) NOT BETWEEN 1 AND 20 OR array_position(slots,NULL) IS NOT NULL
    OR from_time IS NULL OR until_time IS NULL OR NOT isfinite(from_time) OR NOT isfinite(until_time)
    OR until_time <= from_time OR until_time-from_time > interval '32 days'
    OR page_size IS NULL OR page_size NOT BETWEEN 1 AND 100
    OR num_nonnulls(after_record,after_start,after_segment) NOT IN (0,3)
    THEN RAISE EXCEPTION 'booking.invalidResourceWindow'; END IF;
  PERFORM FROM platform.business_calendar_read(working_company);
  catalog := north_star_internal.booking_projection(t,e,r,'queryCatalogPayload')->'queries';
  storage := north_star_internal.booking_projection(t,e,r,'storageTargetPayload');
  SELECT j INTO STRICT q FROM jsonb_array_elements(catalog) j WHERE j->>'queryId'=qid
    AND j->>'lifecycle'='active' AND j->>'tier'='q2' AND j->>'queryType'='list'
    AND j#>>'{readModel,binding}'='northstar.booking:protocol.resource_window_v1'
    AND j#>>'{readModel,capability,targetId}'='northstar.booking:capability.resource_window';
  entity := q->>'sourceEntityId';
  SELECT j INTO STRICT resource_list FROM jsonb_array_elements(catalog) j WHERE j->>'queryId'=q#>>'{readModel,queries,resource,targetId}';
  SELECT j INTO STRICT resource_get FROM jsonb_array_elements(catalog) j WHERE j->>'queryId'=q#>>'{readModel,queries,resourceGet,targetId}';
  SELECT j INTO STRICT owner_get FROM jsonb_array_elements(catalog) j WHERE j->>'queryId'=q#>>'{readModel,queries,owner,targetId}';
  SELECT j INTO STRICT detail_get FROM jsonb_array_elements(catalog) j WHERE j->>'queryId'=q#>>'{readModel,queries,detail,targetId}';
  job_type := owner_get->>'sourceEntityId';
  SELECT j INTO STRICT owner_spec FROM jsonb_array_elements(storage->'entities') j
    WHERE j->>'entityId'=job_type AND j->>'lifecycle'='active' AND j ? 'legalEntity';
  owner_table := owner_spec->>'physicalTableName';
  SELECT j INTO STRICT resource_spec FROM jsonb_array_elements(storage->'entities') j WHERE j->>'entityId'=entity AND j->>'lifecycle'='active';
  SELECT c->>'physicalName' INTO STRICT resource_column FROM jsonb_array_elements(resource_spec->'columns') c
    WHERE c->>'canonicalFieldId'=resource_label AND NOT EXISTS (
      SELECT FROM unnest(ARRAY[resource_list,resource_get,q]) dep WHERE NOT EXISTS (
        SELECT FROM jsonb_array_elements(dep->'selections') sel WHERE sel->>'fieldId'=resource_label));
  FOREACH field_id IN ARRAY owner_fields LOOP
    SELECT c->>'physicalName' INTO STRICT owner_column FROM jsonb_array_elements(owner_spec->'columns') c
      WHERE c->>'canonicalFieldId'=field_id AND EXISTS (
        SELECT FROM jsonb_array_elements(owner_get->'selections') sel WHERE sel->>'fieldId'=field_id);
    owner_values := owner_values || format('%L,j.%I::text,',field_id,owner_column); END LOOP;
  owner_values := rtrim(owner_values,',') || ')';
  FOR field_id IN SELECT jsonb_object_keys(display_filters) LOOP
    SELECT c->>'physicalName' INTO STRICT owner_column FROM jsonb_array_elements(owner_spec->'columns') c
      WHERE c->>'canonicalFieldId'=field_id AND EXISTS (
        SELECT FROM jsonb_array_elements(owner_get->'selections') sel WHERE sel->>'fieldId'=field_id);
    filter_sql := filter_sql || format(' AND j.%I::text=($17->>%L)',owner_column,field_id); END LOOP;
  -- All dependent grants at the persisted scope, once for the set.
  SELECT coalesce(jsonb_agg(jsonb_build_array(m.legal_entity_id,g.permission_id,g.resource_id)),'[]'::jsonb)
    INTO grants FROM platform.current_policy_memberships m
    JOIN platform.current_policy_roles role USING (tenant_id,environment_id,role_id)
    JOIN platform.current_policy_permission_grants g USING (tenant_id,environment_id,role_id)
    WHERE (m.tenant_id,m.environment_id,m.principal_id)=(t,e,actor)
      AND m.revoked_at IS NULL AND role.revoked_at IS NULL AND g.revoked_at IS NULL;
  SELECT EXISTS(SELECT FROM jsonb_array_elements(grants) g WHERE (g->>0 IS NULL OR (g->>0)::uuid=working_company)
    AND g->>1=detail_get->>'permissionId' AND g->>2=job_type) INTO detail_allowed;
  SELECT EXISTS(SELECT FROM jsonb_array_elements(grants) g WHERE (g->>0 IS NULL OR (g->>0)::uuid=working_company)
    AND g->>1=owner_get->>'permissionId' AND g->>2=job_type) INTO owner_allowed;
  -- Never page an unauthorized type. The declared collection and get have
  -- direct, true predicates; the company-owned or shared scope is persisted.
  resource_company := CASE WHEN resource_spec ? 'legalEntity' THEN working_company END;
  IF EXISTS (SELECT FROM unnest(ARRAY[q->>'permissionId',resource_list->>'permissionId',resource_get->>'permissionId']) permission
    WHERE NOT EXISTS (SELECT FROM jsonb_array_elements(grants) g WHERE (g->>0 IS NULL OR (g->>0)::uuid=resource_company)
      AND g->>1=permission AND g->>2=entity)) THEN RAISE EXCEPTION 'booking.endpointUnavailable'; END IF;
  row_scope := CASE WHEN resource_company IS NULL THEN '$3::uuid IS NOT NULL' ELSE 'legal_entity_id=$3' END;
  EXECUTE format('SELECT coalesce(jsonb_agg(to_jsonb(row) ORDER BY row.id),''[]''::jsonb)
    FROM (SELECT record_id AS id,%I::text AS label,revision FROM north_star_module.%I
    WHERE tenant_id=$1 AND environment_id=$2 AND %s AND archived_at IS NULL AND ($4::uuid IS NULL OR record_id>$4)
      AND ($5::uuid[] IS NULL OR record_id=ANY($5)) ORDER BY record_id LIMIT $6+1) row',
    resource_column,resource_spec->>'physicalTableName',row_scope)
    INTO page_rows USING t,e,working_company,resource_after,requested,row_limit;
  has_more := jsonb_array_length(page_rows)>row_limit;
  IF has_more THEN page_rows := page_rows - row_limit; END IF;
  ids := ARRAY(SELECT (j->>'id')::uuid FROM jsonb_array_elements(page_rows) j);
  horizon := tstzrange(from_time,until_time,'[)');
  -- All typed queries in this page share one snapshot and one observed Booking time.
  -- The highest persisted floor handles a backward database clock step.
  SELECT greatest(transaction_timestamp(),(SELECT x.decision_floor FROM platform.booking_resources x
    WHERE (x.tenant_id,x.environment_id)=(t,e) ORDER BY x.decision_floor DESC LIMIT 1)) INTO decision;
  blocked_operand := north_star_internal.booking_block_operand(t,e,r,entity);
  statuses := '[]';
  FOREACH rid IN ARRAY ids LOOP
    resource_company := CASE WHEN resource_spec ? 'legalEntity' THEN working_company
      ELSE north_star_internal.booking_endpoint(t,e,storage,entity,rid,false) END;
    IF (resource_company IS NOT NULL AND resource_company <> working_company) OR EXISTS (
      SELECT FROM unnest(ARRAY[q->>'permissionId',resource_list->>'permissionId',resource_get->>'permissionId']) permission
      WHERE NOT EXISTS (SELECT FROM jsonb_array_elements(grants) g
        WHERE (g->>0 IS NULL OR (g->>0)::uuid=resource_company) AND g->>1=permission AND g->>2=entity)
    ) THEN RAISE EXCEPTION 'booking.endpointUnavailable'; END IF;
    SELECT d.resource_key,m.class_key INTO unit_key,class_id FROM platform.booking_resources d
      LEFT JOIN platform.booking_class_members m ON m.unit_key=d.resource_key
      WHERE (d.tenant_id,d.environment_id,d.entity_id,d.record_id)=(t,e,entity,rid) AND d.kind='unit'
        AND d.company_id IS NOT DISTINCT FROM resource_company;
    unit_keys := array_append(unit_keys,unit_key);
    capacity := 'unchecked';
    IF north_star_internal.booking_window_blocked(t,e,rid,resource_company,blocked_operand,resource_spec ? 'legalEntity') IS DISTINCT FROM false THEN capacity := 'blocked';
    ELSIF class_id IS NOT NULL AND until_time>decision THEN
      SELECT ARRAY(SELECT member.resource_key FROM platform.booking_class_members cm
        JOIN platform.booking_resources member ON member.resource_key=cm.unit_key
        WHERE cm.class_key=class_id AND north_star_internal.booking_window_blocked(t,e,member.record_id,member.company_id,
          blocked_operand,resource_spec ? 'legalEntity') IS DISTINCT FROM false) INTO blocked_units;
      SELECT * INTO prior_fit FROM north_star_internal.booking_class_solve(class_id,decision,horizon,blocked_units);
      SELECT * INTO next_fit FROM north_star_internal.booking_class_solve(class_id,decision,horizon,blocked_units,
        0,NULL,horizon,unit_key,prior_short=>CASE WHEN prior_fit.exact THEN
          north_star_internal.booking_missing_places(prior_fit.place_claims,prior_fit.place_units) END);
      IF next_fit.deficiency IS DISTINCT FROM 0 THEN
        capacity := CASE WHEN prior_fit.exact AND next_fit.exact THEN 'unavailable' ELSE 'unchecked' END; END IF; END IF;
    SELECT statuses || jsonb_build_array(jsonb_build_object('recordId',rid,'capacity',capacity,'label',j->>'label','revision',(j->>'revision')::int)) INTO statuses FROM jsonb_array_elements(page_rows) j WHERE j->>'id'=rid::text; END LOOP;
  -- The job join validates the persisted company and archived state. Select all
  -- diary uses before applying the slot/owner visibility predicate. Range union
  -- removes touching anonymous boundaries before either limit or cursor.
  EXECUTE format($window$
    WITH uses AS MATERIALIZED (
      SELECT d.record_id AS resource_id,c.*,o.company_id,o.entity_id AS owner_type,o.record_id AS owner_id,
        CASE WHEN c.state='inUse' AND upper(c.occupied_interval)<=$7 THEN tstzrange(lower(c.occupied_interval),NULL,'[)')
          ELSE c.occupied_interval END AS occupied
      FROM platform.booking_resources d JOIN platform.booking_commitments c USING (tenant_id,environment_id,resource_key)
        JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key)
      WHERE (d.tenant_id,d.environment_id,d.entity_id)=($1,$2,$3) AND d.resource_key=ANY($4)
        AND c.state IN ('hold','confirmed','inUse','completed','returned') AND NOT(c.state='hold' AND c.deadline<=$7)
        AND (c.agreed_interval && $5 OR c.occupied_interval && $5 OR
          (c.state='inUse' AND upper(c.occupied_interval)<=$7 AND lower(c.occupied_interval)<upper($5)))
      LIMIT 1025
    ), classified AS MATERIALIZED (
      SELECT u.*,%2$s AS facts, ($17::jsonb IS NOT NULL AND %3$s AND $8 AND $9 AND u.owner_type=$10 AND u.company_id=$11 AND u.slot_id=ANY($6)
        AND u.binding->>'ownerReadPermission'=$12 AND j.record_id IS NOT NULL) AS visible
      FROM uses u LEFT JOIN north_star_module.%1$I j
        ON (j.tenant_id,j.environment_id,j.legal_entity_id,j.record_id)=($1,$2,u.company_id,u.owner_id) AND j.archived_at IS NULL
    ), hidden AS (
      SELECT resource_id,range_agg(occupied * $5) AS spans FROM classified
      WHERE visible IS NOT TRUE AND occupied && $5 GROUP BY resource_id
    ), segments AS (
      SELECT resource_id,greatest(lower(agreed_interval),lower($5)) AS at,booking_id::text AS key,
        jsonb_build_object('kind','booking','recordId',resource_id,'bookingId',booking_id,'revision',revision,
          'ownerId',owner_id,'facts',facts,'slotId',slot_id,'state',state,'fulfilmentMode',fulfilment_mode,'quantity',quantity::text,
          'start',lower(agreed_interval),'end',upper(agreed_interval),'occupiedStart',lower(occupied),
          'occupiedEnd',upper(occupied),'overdue',upper_inf(occupied),'entered',entered_interval,'calendar',calendar) AS value
      FROM classified WHERE visible AND (agreed_interval && $5 OR occupied && $5)
      UNION ALL
      SELECT resource_id,lower(span),'busy',jsonb_build_object('kind','busy','recordId',resource_id,'start',lower(span),'end',upper(span))
      FROM hidden CROSS JOIN LATERAL unnest(spans) span
    ), page AS (
      SELECT * FROM segments WHERE $13::uuid IS NULL OR (resource_id,at,key)>($13,$14,$15)
      ORDER BY resource_id,at,key LIMIT $16+1
    ), emitted AS (SELECT * FROM page ORDER BY resource_id,at,key LIMIT $16)
    SELECT (SELECT count(*) FROM uses),jsonb_build_object(
      'segments',coalesce((SELECT jsonb_agg(value ORDER BY resource_id,at,key) FROM emitted),'[]'),
      'fingerprint',(SELECT md5(coalesce(jsonb_agg(value ORDER BY resource_id,at,key),'[]')::text) FROM segments),
      'next',CASE WHEN (SELECT count(*) FROM page)>$16 THEN (SELECT jsonb_build_object('recordId',resource_id,'at',at,'key',key)
        FROM emitted ORDER BY resource_id DESC,at DESC,key DESC LIMIT 1) END)
  $window$,owner_table,owner_values,filter_sql) INTO candidate_count,payload
    USING t,e,entity,unit_keys,horizon,slots,decision,(detail_allowed AND permit_detail),(owner_allowed AND permit_owner),job_type,working_company,owner_get->>'permissionId',
      after_record,after_start,after_segment,page_size,display_filters;
  IF candidate_count>1024 THEN payload := jsonb_build_object('segments','[]'::jsonb,'next',NULL,'partial',true); END IF;
  RETURN payload || jsonb_build_object('schemaVersion','booking.resourceWindow/v1','resources',statuses,'moreResources',has_more,'asOf',decision); END $$;
REVOKE ALL ON FUNCTION platform.booking_resource_window(uuid,bigint,text,uuid,uuid[],text[],timestamptz,timestamptz,uuid,timestamptz,text,integer,uuid,integer,text,text[],jsonb,boolean,boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.booking_resource_window(uuid,bigint,text,uuid,uuid[],text[],timestamptz,timestamptz,uuid,timestamptz,text,integer,uuid,integer,text,text[],jsonb,boolean,boolean) TO north_star_runtime;
