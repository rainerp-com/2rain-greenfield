-- Stage from one release and one snapshot. NULL is the single unavailable
-- result for a missing endpoint, a different company or any missing input.
CREATE FUNCTION platform.progress_remaining(released uuid, fence_number bigint, query_id text, acting_company uuid, source_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  t uuid := north_star_internal.trusted_tenant_id();
  e uuid := north_star_internal.trusted_environment_id();
  actor uuid := nullif(current_setting('north_star.principal_id',true),'')::uuid;
  catalog jsonb; ops jsonb; storage jsonb; q jsonb; measure jsonb; rel jsonb;
  source jsonb; parent jsonb; dep jsonb; required_type text; actual_company uuid;
  parent_id uuid; cap numeric; unit text; consumed numeric;
BEGIN
  IF NOT EXISTS (SELECT FROM platform.active_release_pointers
    WHERE (tenant_id,environment_id,release_id,fence)=(t,e,released,fence_number))
    THEN RAISE EXCEPTION 'PROGRESS_STALE_RELEASE'; END IF;
  IF actor IS NULL OR acting_company IS NULL THEN RETURN NULL; END IF;
  catalog := north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.query-catalog');
  SELECT value INTO STRICT q FROM jsonb_array_elements(catalog->'queries') WHERE value->>'queryId'=query_id
    AND value->>'queryType'='get' AND value->>'tier'='q2' AND value->>'lifecycle'='active'
    AND value#>>'{readModel,capability,targetId}'='northstar.progress:capability.remaining';
  ops := north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.operation-catalog');
  SELECT DISTINCT b->'measure' INTO STRICT measure FROM jsonb_array_elements(ops->'operations') op
    CROSS JOIN LATERAL jsonb_array_elements(op#>'{progress,links}') b
    WHERE op->>'lifecycle'='active' AND op#>>'{progress,action}'='apply'
      AND b#>>'{measure,id}'=q#>>'{readModel,binding}' AND b#>>'{measure,sourceLineType}'=q->>'sourceEntityId'
      AND b#>>'{measure,cap,kind}'='storedField';
  storage := north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.storage-target');
  source := north_star_internal.progress_entity(storage,measure->>'sourceLineType');
  rel := north_star_internal.progress_relation(storage,measure->>'sourceParentRelation');
  parent := north_star_internal.progress_entity(storage,rel->>'targetEntityId');
  EXECUTE format('SELECT s.legal_entity_id,p.record_id,s.%I::numeric,s.%I::text FROM north_star_module.%I s'
    ' JOIN north_star_module.%I p ON (p.tenant_id,p.environment_id,p.legal_entity_id,p.record_id)='
    ' (s.tenant_id,s.environment_id,s.legal_entity_id,s.%I) AND p.archived_at IS NULL'
    ' WHERE (s.tenant_id,s.environment_id,s.record_id)=($1,$2,$3) AND s.archived_at IS NULL',
    north_star_internal.ledger_bound_column(source,measure#>>'{cap,fieldId}'),
    north_star_internal.ledger_bound_column(source,measure->>'unitField'),source->>'physicalTableName',
    parent->>'physicalTableName',rel#>>'{relationColumn,physicalName}')
    INTO actual_company,parent_id,cap,unit USING t,e,source_id;
  IF actual_company IS NULL OR cap IS NULL OR nullif(unit,'') IS NULL THEN RETURN NULL; END IF;
  IF actual_company <> acting_company THEN RETURN NULL; END IF;
  -- Enumerate from the writer's measure, never from the rows already posted
  -- or a caller-supplied list. All permission decisions use the stored company.
  FOR required_type IN
    SELECT measure->>'sourceLineType' UNION SELECT rel->>'targetEntityId' UNION
    SELECT type_id FROM jsonb_array_elements(ops->'operations') op
      CROSS JOIN LATERAL jsonb_array_elements(op#>'{progress,links}') b
      CROSS JOIN LATERAL (VALUES (b#>>'{link,targetHeaderType}'),(b#>>'{link,targetLineType}')) types(type_id)
      WHERE op->>'lifecycle'='active' AND op#>>'{progress,action}'='apply' AND b#>>'{measure,id}'=measure->>'id'
  LOOP
    SELECT value INTO STRICT dep FROM jsonb_array_elements(catalog->'queries')
      WHERE value->>'queryId'=q->'readModel'->'queries'->required_type->>'targetId'
        AND value->>'sourceEntityId'=required_type AND value->>'lifecycle'='active'
        AND value->>'tier'='q0' AND value->>'queryType'='get' AND NOT (value ? 'readModel');
    BEGIN
      PERFORM north_star_internal.booking_require_permission(t,e,actor,actual_company,dep->>'permissionId',required_type);
    EXCEPTION WHEN raise_exception THEN
      IF SQLERRM <> 'booking.endpointUnavailable' THEN RAISE; END IF;
      RETURN NULL; -- Withhold the whole proposal on a missing grant.
    END;
  END LOOP;
  SELECT coalesce(sum(a.quantity),0) INTO consumed FROM platform.progress_allocations a
    WHERE (a.tenant_id,a.environment_id,a.company_id,a.measure_id,a.source_line_id)=(t,e,actual_company,measure->>'id',source_id);
  RETURN jsonb_build_object('measureId',measure->>'id','sourceLineId',source_id,'sourceParentId',parent_id,
    'unit',unit,'cap',trim_scale(cap)::text,'consumed',trim_scale(consumed)::text,'remaining',trim_scale(cap-consumed)::text);
EXCEPTION WHEN no_data_found OR too_many_rows THEN RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION platform.progress_remaining(uuid,bigint,text,uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.progress_remaining(uuid,bigint,text,uuid,uuid) TO north_star_runtime;

CREATE OR REPLACE FUNCTION platform.progress_floor(released uuid, operation text, sources uuid[]) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  source_id uuid; auth record; measure jsonb; storage jsonb; source jsonb; rel jsonb; changes jsonb; stored record;
  cap numeric; unit text; used numeric; coherent boolean; BEGIN
  IF coalesce(cardinality(sources),0)=0 THEN RAISE EXCEPTION 'PROGRESS_OPERATION_UNBOUND'; END IF;
  storage := north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.storage-target');
  FOR source_id IN SELECT DISTINCT id FROM unnest(sources) id ORDER BY id LOOP
    SELECT * INTO auth FROM north_star_internal.progress_operation(released,operation,NULL,source_id,'floor');
    SELECT d.changes INTO STRICT changes FROM platform.trust_business_change_documents d
      WHERE (d.tenant_id,d.environment_id,d.invocation_id)=(t,e,auth.invocation);
    FOR measure IN SELECT value FROM jsonb_array_elements(auth.op#>'{progress,measures}') LOOP
      source := north_star_internal.progress_entity(storage,measure->>'sourceLineType');
      rel := north_star_internal.progress_relation(storage,measure->>'sourceParentRelation');
      IF auth.op#>>'{effect,entity,targetId}'=rel->>'targetEntityId' AND auth.op#>>'{effect,kind}'='archiveRecordEffect' THEN
        -- The archive and every issuer hold the same parent lock. Re-read
        -- consumption after the lock, by line, so fully undone lines can close.
        EXECUTE format('SELECT legal_entity_id AS company FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2'
          ' AND record_id=$3 AND revision=$4-1 AND archived_at IS NULL FOR NO KEY UPDATE',
          north_star_internal.progress_entity(storage,rel->>'targetEntityId')->>'physicalTableName')
          INTO stored USING t,e,source_id,auth.revision;
        IF stored.company IS NULL THEN RAISE EXCEPTION 'PROGRESS_ENDPOINT_UNAVAILABLE'; END IF;
        IF EXISTS (SELECT FROM platform.progress_allocations a
          WHERE (a.tenant_id,a.environment_id,a.company_id,a.measure_id,a.source_parent_id)=(t,e,stored.company,measure->>'id',source_id)
          GROUP BY a.source_line_id HAVING sum(a.quantity)>0)
          THEN RAISE EXCEPTION 'PROGRESS_SOURCE_FLOOR'; END IF;
        CONTINUE;
      END IF;
      EXECUTE format('SELECT legal_entity_id AS company,%I::text AS cap,%I::text AS unit,%I AS parent FROM north_star_module.%I'
        ' WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3 AND revision=$4-1 AND archived_at IS NULL FOR NO KEY UPDATE',
        north_star_internal.ledger_bound_column(source,measure#>>'{cap,fieldId}'),north_star_internal.ledger_bound_column(source,measure->>'unitField'),
        rel#>>'{relationColumn,physicalName}',source->>'physicalTableName') INTO stored USING t,e,source_id,auth.revision;
      IF stored.company IS NULL THEN RAISE EXCEPTION 'PROGRESS_ENDPOINT_UNAVAILABLE'; END IF;
      cap := north_star_internal.progress_changed_value(changes,measure#>>'{cap,fieldId}',stored.cap)::numeric;
      unit := north_star_internal.progress_changed_value(changes,measure->>'unitField',stored.unit);
      SELECT coalesce(sum(a.quantity),0), bool_and(a.unit_id IS NOT DISTINCT FROM unit AND a.source_parent_id=stored.parent)
          FILTER (WHERE a.compensates IS NULL AND NOT EXISTS (SELECT FROM platform.progress_allocations c WHERE c.compensates=a.allocation_id))
        INTO used,coherent FROM platform.progress_allocations a
        WHERE (a.tenant_id,a.environment_id,a.company_id,a.measure_id,a.source_line_id)=(t,e,stored.company,measure->>'id',source_id);
      IF used>0 AND (cap IS NULL OR cap<used OR NOT coherent OR auth.op#>>'{effect,kind}'='archiveRecordEffect')
        THEN RAISE EXCEPTION 'PROGRESS_SOURCE_FLOOR'; END IF; END LOOP; END LOOP; END $$;
