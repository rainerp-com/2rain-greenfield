-- Only an accepted operation of the pinned release may record consumption.
CREATE TABLE platform.progress_allocations (
  allocation_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  company_id uuid NOT NULL,
  measure_id text NOT NULL,
  source_line_id uuid NOT NULL,
  source_parent_id uuid NOT NULL,
  link_id text NOT NULL,
  target_header_id uuid NOT NULL,
  target_line_id uuid NOT NULL,
  header_revision bigint NOT NULL CHECK (header_revision > 0),
  quantity numeric(38,18) NOT NULL,
  unit_id text NOT NULL CHECK (length(unit_id) > 0),
  compensates uuid UNIQUE REFERENCES platform.progress_allocations(allocation_id),
  release_id uuid NOT NULL,
  invocation_id uuid NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (CASE WHEN compensates IS NULL THEN quantity > 0 ELSE quantity < 0 END),
  FOREIGN KEY (tenant_id, environment_id, release_id) REFERENCES platform.tenant_releases(tenant_id,environment_id,release_id),
  FOREIGN KEY (tenant_id, environment_id, invocation_id) REFERENCES platform.trust_action_invocations(tenant_id,environment_id,invocation_id)
);
CREATE UNIQUE INDEX progress_original_revision ON platform.progress_allocations
  (tenant_id, environment_id, company_id, link_id, target_line_id, header_revision) WHERE compensates IS NULL;
CREATE INDEX progress_measure_source ON platform.progress_allocations
  (tenant_id, environment_id, company_id, measure_id, source_line_id);
ALTER TABLE platform.progress_allocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.progress_allocations FORCE ROW LEVEL SECURITY;
REVOKE ALL ON platform.progress_allocations FROM PUBLIC, north_star_runtime;
CREATE FUNCTION north_star_internal.progress_immutable() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  RAISE EXCEPTION 'PROGRESS_IMMUTABLE'; END $$;
CREATE TRIGGER progress_immutable BEFORE UPDATE OR DELETE ON platform.progress_allocations
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.progress_immutable();
CREATE TRIGGER progress_no_truncate BEFORE TRUNCATE ON platform.progress_allocations
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.progress_immutable();

CREATE FUNCTION north_star_internal.progress_operation(released uuid, operation text, request_key uuid,
  subject uuid, action text, OUT op jsonb, OUT invocation uuid, OUT revision bigint)
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF current_setting('transaction_isolation') <> 'read committed' THEN RAISE EXCEPTION 'PROGRESS_ISOLATION_REQUIRED'; END IF;
  SELECT def INTO op FROM jsonb_array_elements(north_star_internal.ledger_release_projection(
    released,'northstar.compiler:projection-family.operation-catalog')->'operations') def
    WHERE def->>'operationId'=operation AND def->>'lifecycle'='active' AND def#>>'{progress,action}'=action;
  SELECT r.invocation_id,(r.mutation_result->>'revision')::bigint INTO invocation,revision
    FROM platform.semantic_operation_receipts r
    WHERE (r.tenant_id,r.environment_id,r.release_id,r.action_id,r.principal_id) =
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),released,operation,
       nullif(current_setting('north_star.principal_id',true),'')::uuid)
      AND (r.idempotency_key=request_key OR (action='floor' AND request_key IS NULL))
      AND r.mutation_result->>'recordId'=subject::text AND r.mutation_result->>'entityId'=op#>>'{effect,entity,targetId}'
      AND r.xmin=pg_current_xact_id()::text::xid;
  IF invocation IS NULL OR revision IS NULL THEN RAISE EXCEPTION 'PROGRESS_OPERATION_UNBOUND'; END IF;
END $$;

CREATE FUNCTION north_star_internal.progress_entity(storage jsonb, id text) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT e FROM jsonb_array_elements(storage->'entities') e WHERE e->>'entityId'=id AND e ? 'legalEntity'
$$;
CREATE FUNCTION north_star_internal.progress_relation(storage jsonb, id text) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT r FROM jsonb_array_elements(storage->'relations') r WHERE r->>'relationId'=id
    AND (r#>'{foreignKey,sourceColumns}') ? 'legal_entity_id' AND (r#>'{foreignKey,targetColumns}') ? 'legal_entity_id'
$$;

CREATE FUNCTION north_star_internal.progress_company(actual uuid, required uuid) RETURNS boolean
LANGUAGE sql IMMUTABLE STRICT SET search_path = pg_catalog, pg_temp AS $$
  SELECT actual = required
$$;

CREATE FUNCTION north_star_internal.progress_change(released uuid, operation text, request_key uuid, target uuid, action text)
RETURNS void LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  auth record; storage jsonb; header jsonb; company uuid; binding jsonb; link jsonb; measure jsonb;
  source jsonb; child jsonb; parent jsonb; rows_for_link jsonb; batch jsonb := '[]'; endpoint record;
  present uuid; proposed record; cap numeric; unit text; source_parent uuid; used numeric;
  leg jsonb; original platform.progress_allocations;
BEGIN
  SELECT * INTO auth FROM north_star_internal.progress_operation(released,operation,request_key,target,action);
  storage := north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.storage-target');
  header := north_star_internal.progress_entity(storage,auth.op#>>'{effect,entity,targetId}');
  -- The leaf transition holds this header already. Draft line writers share-lock
  -- it before changing the set. Lines posted now can have an older xmin.
  EXECUTE format('SELECT legal_entity_id FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3'
    ' AND revision=$4 AND %I=$5 AND archived_at IS NULL AND xmin=pg_current_xact_id()::text::xid',
    header->>'physicalTableName',north_star_internal.ledger_bound_column(header,auth.op#>>'{effect,stateFieldId}'))
    INTO company USING t,e,target,auth.revision,auth.op#>>'{effect,toStateId}';
  IF company IS NULL THEN RAISE EXCEPTION 'PROGRESS_HEADER_UNPROVEN'; END IF;

  FOR binding IN SELECT value FROM jsonb_array_elements(auth.op#>'{progress,links}') LOOP
    link := binding->'link'; measure := binding->'measure';
    source := north_star_internal.progress_entity(storage,measure->>'sourceLineType');
    child := north_star_internal.progress_entity(storage,link->>'targetLineType');
    parent := north_star_internal.progress_relation(storage,measure->>'sourceParentRelation');
    -- Collect identities without taking a line lock ahead of a parent lock.
    -- A missing or foreign source has exactly the same image (null parent).
    EXECUTE format('SELECT jsonb_agg(jsonb_build_object(''line'',l.record_id,''quantity'',l.%I::text,''unit'',l.%I,'
      ' ''source'',l.%I,''parent'',s.%I,''parentType'',$5::text,''sourceType'',$6::text,''targetType'',$7::text,'
      ' ''measure'',$8::jsonb,''link'',$9::text)) FROM north_star_module.%I l LEFT JOIN north_star_module.%I s'
      ' ON s.tenant_id=l.tenant_id AND s.environment_id=l.environment_id AND s.record_id=l.%I'
      ' AND north_star_internal.progress_company(s.legal_entity_id,l.legal_entity_id) AND s.archived_at IS NULL'
      ' WHERE l.tenant_id=$1 AND l.environment_id=$2 AND l.%I=$3 AND north_star_internal.progress_company(l.legal_entity_id,$4) AND l.archived_at IS NULL',
      north_star_internal.ledger_bound_column(child,link->>'quantityField'),north_star_internal.ledger_bound_column(child,link->>'unitField'),
      north_star_internal.progress_relation(storage,link->>'sourceRelation')#>>'{relationColumn,physicalName}',parent#>>'{relationColumn,physicalName}',
      child->>'physicalTableName',source->>'physicalTableName',north_star_internal.progress_relation(storage,link->>'sourceRelation')#>>'{relationColumn,physicalName}',
      north_star_internal.progress_relation(storage,link->>'lineParentRelation')#>>'{relationColumn,physicalName}')
      INTO rows_for_link USING t,e,target,company,parent->>'targetEntityId',measure->>'sourceLineType',link->>'targetLineType',measure,link->>'id';
    batch := batch || coalesce(rows_for_link,'[]');
  END LOOP;
  IF jsonb_array_length(batch)=0 THEN RAISE EXCEPTION 'PROGRESS_LINES_REQUIRED'; END IF;

  -- Across ALL links, root parents first, source lines second, leaf lines last.
  -- A parent is locked strongly enough from the outset; never upgrade a share lock.
  FOR endpoint IN SELECT DISTINCT level, type_id COLLATE "C" AS type_id, id FROM jsonb_array_elements(batch) x
    CROSS JOIN LATERAL (VALUES (1,x->>'parentType',(x->>'parent')::uuid),
      (2,x->>'sourceType',(x->>'source')::uuid),(3,x->>'targetType',(x->>'line')::uuid)) p(level,type_id,id)
    ORDER BY level,type_id,id LOOP
    EXECUTE format('SELECT record_id FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2'
      ' AND north_star_internal.progress_company(legal_entity_id,$3) AND record_id=$4 AND archived_at IS NULL FOR NO KEY UPDATE',
      north_star_internal.progress_entity(storage,endpoint.type_id)->>'physicalTableName')
      INTO present USING t,e,company,endpoint.id;
    IF present IS NULL THEN RAISE EXCEPTION 'PROGRESS_ENDPOINT_UNAVAILABLE'; END IF;
  END LOOP;

  FOR proposed IN SELECT x->'measure' AS measure,(x->>'source')::uuid AS id,(x->>'parent')::uuid AS parent,
      sum((x->>'quantity')::numeric) AS quantity, array_agg(x->>'unit') AS units,
      bool_and(coalesce((x->>'quantity')::numeric > 0,false)) AS positive
    FROM jsonb_array_elements(batch) x GROUP BY 1,2,3 LOOP
    measure := proposed.measure;
    source := north_star_internal.progress_entity(storage,measure->>'sourceLineType');
    parent := north_star_internal.progress_relation(storage,measure->>'sourceParentRelation');
    EXECUTE format('SELECT %I::numeric,%I::text,%I FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2'
      ' AND north_star_internal.progress_company(legal_entity_id,$3) AND record_id=$4 AND archived_at IS NULL',
      north_star_internal.ledger_bound_column(source,measure#>>'{cap,fieldId}'),
      north_star_internal.ledger_bound_column(source,measure->>'unitField'),parent#>>'{relationColumn,physicalName}',source->>'physicalTableName')
      INTO cap,unit,source_parent USING t,e,company,proposed.id;
    IF source_parent IS DISTINCT FROM proposed.parent OR cap IS NULL THEN RAISE EXCEPTION 'PROGRESS_ENDPOINT_UNAVAILABLE'; END IF;
    IF unit IS NULL OR unit='' OR EXISTS (SELECT FROM unnest(proposed.units) u WHERE u IS DISTINCT FROM unit)
      THEN RAISE EXCEPTION 'PROGRESS_UNIT_MISMATCH'; END IF;
    IF NOT proposed.positive THEN RAISE EXCEPTION 'PROGRESS_QUANTITY_INVALID'; END IF;
    SELECT coalesce(sum(a.quantity),0) INTO used FROM platform.progress_allocations a
      WHERE (a.tenant_id,a.environment_id,a.company_id,a.measure_id,a.source_line_id)=(t,e,company,measure->>'id',proposed.id);
    IF (used + CASE WHEN action='apply' THEN proposed.quantity ELSE -proposed.quantity END) NOT BETWEEN 0 AND cap
      THEN RAISE EXCEPTION 'PROGRESS_QUANTITY_EXCEEDED'; END IF;
  END LOOP;
  FOR leg IN SELECT value FROM jsonb_array_elements(batch) LOOP
    original := NULL;
    IF action='undo' THEN
      SELECT a.* INTO original FROM platform.progress_allocations a
        WHERE (a.tenant_id,a.environment_id,a.company_id,a.measure_id,a.source_line_id,a.link_id,a.target_header_id,a.target_line_id) =
          (t,e,company,leg#>>'{measure,id}',(leg->>'source')::uuid,leg->>'link',target,(leg->>'line')::uuid)
          AND a.compensates IS NULL AND NOT EXISTS (SELECT FROM platform.progress_allocations c WHERE c.compensates=a.allocation_id);
      IF original.quantity IS DISTINCT FROM (leg->>'quantity')::numeric OR original.unit_id IS DISTINCT FROM leg->>'unit'
        THEN RAISE EXCEPTION 'PROGRESS_ORIGINAL_UNAVAILABLE'; END IF;
    END IF;
    INSERT INTO platform.progress_allocations(tenant_id,environment_id,company_id,measure_id,source_line_id,source_parent_id,
      link_id,target_header_id,target_line_id,header_revision,quantity,unit_id,compensates,release_id,invocation_id)
      VALUES (t,e,company,leg#>>'{measure,id}',(leg->>'source')::uuid,(leg->>'parent')::uuid,leg->>'link',target,
        (leg->>'line')::uuid,auth.revision,CASE WHEN action='apply' THEN (leg->>'quantity')::numeric ELSE -original.quantity END,
        leg->>'unit',original.allocation_id,released,auth.invocation);
  END LOOP;
END $$;

CREATE FUNCTION platform.progress_apply(released uuid, operation text, request_key uuid, target uuid) RETURNS void
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT north_star_internal.progress_change(released,operation,request_key,target,'apply')
$$;
CREATE FUNCTION platform.progress_undo(released uuid, operation text, request_key uuid, target uuid) RETURNS void
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT north_star_internal.progress_change(released,operation,request_key,target,'undo')
$$;
REVOKE ALL ON FUNCTION north_star_internal.progress_immutable(), north_star_internal.progress_operation(uuid,text,uuid,uuid,text),
  north_star_internal.progress_entity(jsonb,text), north_star_internal.progress_relation(jsonb,text), north_star_internal.progress_company(uuid,uuid),
  north_star_internal.progress_change(uuid,text,uuid,uuid,text), platform.progress_apply(uuid,text,uuid,uuid),
  platform.progress_undo(uuid,text,uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.progress_apply(uuid,text,uuid,uuid), platform.progress_undo(uuid,text,uuid,uuid) TO north_star_runtime;

-- An ordinary relation's parent is selected at create. The live allocation
-- pins that identity as well as its unit. The change document supplies the
-- accepted update's proposed values even when its readback omits those fields.
CREATE FUNCTION north_star_internal.progress_changed_value(changes jsonb, field text, stored text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE WHEN c IS NULL THEN stored ELSE c#>>'{newState,value}' END
  FROM (SELECT (SELECT v FROM jsonb_array_elements(changes) v WHERE v->>'fieldId'=
    CASE WHEN length(field)<=120 THEN replace(field,':','.') ELSE 'field.'||encode(sha256(convert_to(field,'UTF8')),'hex') END) AS c) s
$$;
CREATE FUNCTION platform.progress_floor(released uuid, operation text, sources uuid[]) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  source_id uuid; auth record; measure jsonb; storage jsonb; source jsonb; rel jsonb; changes jsonb; stored record;
  cap numeric; unit text; used numeric; coherent boolean;
BEGIN
  IF coalesce(cardinality(sources),0)=0 THEN RAISE EXCEPTION 'PROGRESS_OPERATION_UNBOUND'; END IF;
  storage := north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.storage-target');
  FOR source_id IN SELECT DISTINCT id FROM unnest(sources) id ORDER BY id LOOP
    SELECT * INTO auth FROM north_star_internal.progress_operation(released,operation,NULL,source_id,'floor');
    SELECT d.changes INTO STRICT changes FROM platform.trust_business_change_documents d
      WHERE (d.tenant_id,d.environment_id,d.invocation_id)=(t,e,auth.invocation);
    FOR measure IN SELECT value FROM jsonb_array_elements(auth.op#>'{progress,measures}') LOOP
      source := north_star_internal.progress_entity(storage,measure->>'sourceLineType');
      rel := north_star_internal.progress_relation(storage,measure->>'sourceParentRelation');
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
        THEN RAISE EXCEPTION 'PROGRESS_SOURCE_FLOOR'; END IF;
    END LOOP;
  END LOOP;
END $$;
REVOKE ALL ON FUNCTION north_star_internal.progress_changed_value(jsonb,text,text),platform.progress_floor(uuid,text,uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.progress_floor(uuid,text,uuid[]) TO north_star_runtime;
