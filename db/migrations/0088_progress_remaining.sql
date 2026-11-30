-- Stage from one release and one snapshot. NULL is the single unavailable
-- result for a missing endpoint, a different company or any missing input.
CREATE FUNCTION platform.progress_remaining(released uuid, fence_number bigint, query_id text, acting_company uuid, source_id uuid, source_revision bigint DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  t uuid := north_star_internal.trusted_tenant_id();
  e uuid := north_star_internal.trusted_environment_id();
  actor uuid := nullif(current_setting('north_star.principal_id',true),'')::uuid;
  catalog jsonb; ops jsonb; storage jsonb; q jsonb; measure jsonb; rel jsonb;
  source jsonb; parent jsonb; dep jsonb; required_type text; current_bindings jsonb;
  declared_release uuid; declared_catalog jsonb; release_ops jsonb; read_permissions text[]; posted record;
  parent_id uuid; cap numeric; unit text; consumed numeric := 0; BEGIN
  IF NOT EXISTS (SELECT FROM platform.active_release_pointers
    WHERE (tenant_id,environment_id,release_id,fence)=(t,e,released,fence_number))
    THEN RAISE EXCEPTION 'PROGRESS_STALE_RELEASE'; END IF;
  IF actor IS NULL OR acting_company IS NULL THEN RETURN NULL; END IF;
  IF NOT (platform.document_boundary_granted('northstar.runtime:permission.semantic-query-boundary','northstar.runtime:gateway.semantic-query')
      AND north_star_internal.ledger_may(acting_company,'northstar.runtime:permission.legal-entity-read-scope','northstar.runtime:scope.legal-entity'))
    THEN RETURN NULL; END IF;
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
  SELECT jsonb_agg(DISTINCT b) INTO current_bindings FROM jsonb_array_elements(ops->'operations') op
    CROSS JOIN LATERAL jsonb_array_elements(op#>'{progress,links}') b
    WHERE op->>'lifecycle'='active' AND op#>>'{progress,action}'='apply' AND b->'measure'=measure;
  -- Decide authority in the acting company before touching either endpoint.
  FOR required_type IN
    SELECT measure->>'sourceLineType' UNION SELECT rel->>'targetEntityId' UNION
    SELECT type_id FROM jsonb_array_elements(current_bindings) b
      CROSS JOIN LATERAL (VALUES (b#>>'{link,targetHeaderType}'),(b#>>'{link,targetLineType}')) types(type_id)
  LOOP
    SELECT value INTO STRICT dep FROM jsonb_array_elements(catalog->'queries')
      WHERE value->>'queryId'=q->'readModel'->'queries'->required_type->>'targetId'
        AND value->>'sourceEntityId'=required_type AND value->>'lifecycle'='active'
        AND value->>'tier'='q0' AND value->>'queryType'='get' AND NOT (value ? 'readModel');
    IF NOT north_star_internal.ledger_may(acting_company,dep->>'permissionId',required_type)
      THEN RETURN NULL; END IF; END LOOP;

  -- A committed activation makes its contributor grants necessary even in a
  -- company that never posted. A later reader can name a different grant for
  -- the same type. Check each release's own declarations in the acting company.
  FOR declared_release IN
    SELECT DISTINCT swap.activated_release_id FROM platform.release_activation_swap_receipts swap
      WHERE (swap.tenant_id,swap.environment_id)=(t,e)
  LOOP
    release_ops := CASE WHEN declared_release=released THEN ops ELSE
      north_star_internal.ledger_release_projection(declared_release,'northstar.compiler:projection-family.operation-catalog') END;
    declared_catalog := CASE WHEN declared_release=released THEN catalog ELSE
      north_star_internal.ledger_release_projection(declared_release,'northstar.compiler:projection-family.query-catalog') END;
    FOR required_type IN
      SELECT DISTINCT type_id FROM jsonb_array_elements(release_ops->'operations') op
      CROSS JOIN LATERAL jsonb_array_elements(op#>'{progress,links}') b
      CROSS JOIN LATERAL (VALUES (b#>>'{link,targetHeaderType}'),(b#>>'{link,targetLineType}')) types(type_id)
      WHERE op->>'lifecycle'='active' AND op#>>'{progress,action}'='apply'
        AND b#>>'{measure,id}'=measure->>'id'
    LOOP
      SELECT array_agg(DISTINCT d->>'permissionId') INTO read_permissions
        FROM jsonb_array_elements(declared_catalog->'queries') reader
        LEFT JOIN jsonb_array_elements(declared_catalog->'queries') d
          ON d->>'queryId'=reader#>'{readModel,queries}'->required_type->>'targetId'
          AND d->>'sourceEntityId'=required_type
        WHERE reader->>'lifecycle'='active' AND reader#>>'{readModel,capability,targetId}'='northstar.progress:capability.remaining'
          AND reader#>>'{readModel,binding}'=measure->>'id';
      IF read_permissions IS NULL THEN
        -- Releases could post before declaring a progress reader.
        SELECT array_agg(p->>'permissionId') INTO read_permissions FROM jsonb_array_elements(
          north_star_internal.ledger_release_projection(declared_release,'northstar.compiler:projection-family.policy-references')->'permissions') p
          WHERE p->>'lifecycle'='active' AND p->>'action'='read' AND p->>'resourceId'=required_type; END IF;
      IF read_permissions IS NULL OR EXISTS (SELECT FROM unnest(read_permissions) permission_id
        WHERE NOT north_star_internal.ledger_may(acting_company,permission_id,required_type)) THEN
        RETURN NULL; END IF; END LOOP; END LOOP;

  EXECUTE format('SELECT p.record_id,s.%I::numeric,s.%I::text FROM north_star_module.%I s'
    ' JOIN north_star_module.%I p ON (p.tenant_id,p.environment_id,p.legal_entity_id,p.record_id)='
    ' (s.tenant_id,s.environment_id,s.legal_entity_id,s.%I) AND p.archived_at IS NULL'
    ' WHERE (s.tenant_id,s.environment_id,s.record_id)=($1,$2,$3) AND s.legal_entity_id=$4'
    ' AND ($5::bigint IS NULL OR s.revision=$5) AND s.archived_at IS NULL',
    north_star_internal.ledger_bound_column(source,measure#>>'{cap,fieldId}'),
    north_star_internal.ledger_bound_column(source,measure->>'unitField'),source->>'physicalTableName',
    parent->>'physicalTableName',rel#>>'{relationColumn,physicalName}')
    INTO parent_id,cap,unit USING t,e,source_id,acting_company,source_revision;
  IF parent_id IS NULL OR cap IS NULL OR nullif(unit,'') IS NULL THEN RETURN NULL; END IF;

  -- Only uncompensated originals contribute. Resolve their link under the
  -- posting release: a later release can drop a link or reuse its ID.
  FOR posted IN
    SELECT a.release_id,a.link_id,sum(a.quantity) AS quantity FROM platform.progress_allocations a
      WHERE (a.tenant_id,a.environment_id,a.company_id,a.measure_id,a.source_line_id)=(t,e,acting_company,measure->>'id',source_id)
        AND a.compensates IS NULL AND NOT EXISTS (SELECT FROM platform.progress_allocations c WHERE c.compensates=a.allocation_id)
      GROUP BY a.release_id,a.link_id
  LOOP
    release_ops := CASE WHEN posted.release_id=released THEN ops ELSE
      north_star_internal.ledger_release_projection(posted.release_id,'northstar.compiler:projection-family.operation-catalog') END;
    IF NOT EXISTS (SELECT FROM jsonb_array_elements(release_ops->'operations') op
      CROSS JOIN LATERAL jsonb_array_elements(op#>'{progress,links}') b
      WHERE op->>'lifecycle'='active' AND op#>>'{progress,action}'='apply'
        AND b#>>'{link,id}'=posted.link_id AND b IN (SELECT value FROM jsonb_array_elements(current_bindings)))
      THEN RETURN NULL; END IF;
    consumed := consumed + posted.quantity; END LOOP;
  RETURN jsonb_build_object('measureId',measure->>'id','sourceLineId',source_id,'sourceParentId',parent_id,
    'unit',unit,'cap',trim_scale(cap)::text,'consumed',trim_scale(consumed)::text,'remaining',trim_scale(cap-consumed)::text);
EXCEPTION WHEN no_data_found OR too_many_rows THEN RETURN NULL; END $$;
REVOKE ALL ON FUNCTION platform.progress_remaining(uuid,bigint,text,uuid,uuid,bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.progress_remaining(uuid,bigint,text,uuid,uuid,bigint) TO north_star_runtime;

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
        CONTINUE; END IF;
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
