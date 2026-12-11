-- P2P-2 PROGRESS-CHAIN (docs/design-notes/PROCURE-TO-PAY.md §3.1, §4.3; design
-- read amendment 8; both on packet/PROCURE-TO-PAY-DESIGN until it merges). Two
-- declared shapes on X31 progress:
--   * cap.kind='link': a measure's cap is the net live quantity of OTHER links
--     on the same source line, linkIds minus reduceLinkIds (billable =
--     received - returned). Raising consumption above it is refused; lowering
--     a linkIds net below live consumption is PROGRESS_FLOOR_BELOW_CONSUMED.
--     Lowering through reduceLinkIds is admitted (a return after billing).
--   * a 'reduce' link: its originals are negative (a credit gives billed back),
--     its compensations positive; net consumption never goes below zero.
-- A release that declares neither runs the X31 bodies of 0114/0115 unchanged:
-- the four runtime entry points below dispatch on the release and call the X31
-- functions by name. A chain release runs the progress_chain_* bodies, which
-- generalise X31's (stored and chained measures) and re-state its guards. The
-- controls in test/evidence/P2P-2.expected-red.json, one mutation each, at a
-- use site in this file unless named: source-line lock (p2p2-source-line-lock);
-- header proof (p2p2-header-proof-state, p2p2-header-proof-xmin); unit check (p2p2-unit-check); original
-- lookup (p2p2-original-lookup, p2p2-original-reduces); source and
-- parent-archive floors (p2p2-source-floor, p2p2-parent-archive-floor); reader
-- fence (p2p2-reader-fence), runtime grants (p2p2-reader-runtime-grants,
-- p2p2-reader-runtime-refusal), named-type grants (p2p2-reader-named-type-grant),
-- per-posting-release grants (p2p2-reader-per-release-measures,
-- p2p2-reader-per-release-refusal), company (p2p2-reader-company) and unknown
-- contributor (p2p2-reader-unknown-contributor). The company predicate is the
-- shared 0114 progress_company, controlled there (p2p2-company). Not
-- controlled: the reader's NULL actor or company return, which ledger_may
-- refuses as well (it needs a company and the actor's membership); on the
-- chain path, PROGRESS_LINES_REQUIRED (no line on any declared link),
-- PROGRESS_QUANTITY_INVALID (a line quantity that is not positive), and the
-- source floor's coherence arm (live rows whose unit or source parent no longer
-- match the source line).

ALTER TABLE platform.progress_allocations ADD COLUMN reduces boolean NOT NULL DEFAULT false;
ALTER TABLE platform.progress_allocations DROP CONSTRAINT progress_allocations_check;
-- Originals: consume > 0, reduce < 0. A compensation has the opposite sign.
ALTER TABLE platform.progress_allocations ADD CONSTRAINT progress_allocations_sign
  CHECK (quantity <> 0 AND (quantity > 0) = ((compensates IS NULL) <> reduces));

-- Does a release declare a chained cap or a reduce link? Decided once per
-- release: its operation catalog (immutable, content-addressed) is parsed when
-- a pointer first activates it and the answer is kept here, so the X31 path
-- pays a key lookup per call, not a second catalog parse. A release without a
-- row (activated before this migration) is decided from its catalog per call.
CREATE TABLE platform.progress_chain_releases (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  release_id uuid NOT NULL,
  chained boolean NOT NULL,
  PRIMARY KEY (tenant_id, environment_id, release_id),
  FOREIGN KEY (tenant_id, environment_id, release_id) REFERENCES platform.tenant_releases(tenant_id,environment_id,release_id)
);
ALTER TABLE platform.progress_chain_releases ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.progress_chain_releases FORCE ROW LEVEL SECURITY;
REVOKE ALL ON platform.progress_chain_releases FROM PUBLIC, north_star_runtime;
CREATE TRIGGER progress_chain_releases_immutable BEFORE UPDATE OR DELETE ON platform.progress_chain_releases
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.progress_immutable();
CREATE TRIGGER progress_chain_releases_no_truncate BEFORE TRUNCATE ON platform.progress_chain_releases
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.progress_immutable();

CREATE FUNCTION north_star_internal.progress_chain_declared(ops jsonb) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT FROM jsonb_array_elements(coalesce(ops->'operations','[]')) op
    WHERE op->>'lifecycle'='active' AND (
      EXISTS (SELECT FROM jsonb_array_elements(coalesce(op#>'{progress,links}','[]')) b
        WHERE b#>>'{measure,cap,kind}'='link' OR b#>>'{link,kind}'='reduce')
      OR EXISTS (SELECT FROM jsonb_array_elements(coalesce(op#>'{progress,measures}','[]')) m
        WHERE m#>>'{cap,kind}'='link')))
$$;

CREATE FUNCTION north_star_internal.progress_chain_activation() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE ops jsonb; BEGIN
  IF EXISTS (SELECT FROM platform.progress_chain_releases r
    WHERE (r.tenant_id,r.environment_id,r.release_id)=(NEW.tenant_id,NEW.environment_id,NEW.release_id)) THEN RETURN NULL; END IF;
  SELECT convert_from(blob.canonical_bytes,'UTF8')::jsonb INTO ops
    FROM platform.tenant_release_projection_links projection
    JOIN platform.tenant_release_chunk_links chunk USING (tenant_id, environment_id, release_id, projection_instance_id)
    JOIN platform.release_artifact_blobs blob ON blob.content_hash = chunk.chunk_hash AND blob.artifact_kind = 'projectionChunk'
    WHERE (projection.tenant_id,projection.environment_id,projection.release_id)=(NEW.tenant_id,NEW.environment_id,NEW.release_id)
      AND projection.projection_family_id = 'northstar.compiler:projection-family.operation-catalog';
  IF ops IS NOT NULL THEN
    INSERT INTO platform.progress_chain_releases(tenant_id,environment_id,release_id,chained)
      VALUES (NEW.tenant_id,NEW.environment_id,NEW.release_id,north_star_internal.progress_chain_declared(ops)); END IF;
  RETURN NULL; END $$;
REVOKE ALL ON FUNCTION north_star_internal.progress_chain_activation() FROM PUBLIC;
CREATE TRIGGER progress_chain_activation AFTER INSERT OR UPDATE OF release_id ON platform.active_release_pointers
  FOR EACH ROW WHEN (NEW.release_id IS NOT NULL) EXECUTE FUNCTION north_star_internal.progress_chain_activation();

CREATE FUNCTION north_star_internal.progress_chain_release(released uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce((SELECT r.chained FROM platform.progress_chain_releases r
      WHERE (r.tenant_id,r.environment_id,r.release_id) =
        (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),released)),
    north_star_internal.progress_chain_declared(north_star_internal.ledger_release_projection(
      released,'northstar.compiler:projection-family.operation-catalog')))
$$;

-- The measures a cap's named links consume. The binder makes a cap name every
-- consuming link of such a measure, all on one side, so a cap counts each
-- named measure whole: every live row of it, consuming or reduce, by the
-- measure and reduce flag the row was posted with. A reversal posted as a
-- reduce on the received measure (design note 3.4's return shape) is netted
-- with the receipts it reverses, and stays netted under a later release that
-- drops or retires its link: the rows, not the current release, decide.
CREATE FUNCTION north_star_internal.progress_chain_measures(ops jsonb, link_ids jsonb) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(jsonb_agg(DISTINCT b#>'{measure,id}'),'[]')
  FROM jsonb_array_elements(ops->'operations') op
  CROSS JOIN LATERAL jsonb_array_elements(coalesce(op#>'{progress,links}','[]')) b
  WHERE op->>'lifecycle'='active' AND coalesce(link_ids,'[]') ? (b#>>'{link,id}')
$$;

-- Net live quantity of the named measures on one source line. Every original
-- and every compensation is summed, so an undone allocation nets to zero.
CREATE FUNCTION north_star_internal.progress_chain_net(t uuid, e uuid, company uuid, source_id uuid,
  measure_ids jsonb, excluded uuid) RETURNS numeric
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(sum(a.quantity),0) FROM platform.progress_allocations a
    WHERE (a.tenant_id,a.environment_id,a.company_id,a.source_line_id)=(t,e,company,source_id)
      AND a.measure_id IN (SELECT jsonb_array_elements_text(coalesce(measure_ids,'[]')))
      AND a.invocation_id IS DISTINCT FROM excluded
$$;

CREATE FUNCTION north_star_internal.progress_chain_change(released uuid, operation text, request_key uuid, target uuid, action text)
RETURNS void LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  auth record; storage jsonb; header jsonb; company uuid; binding jsonb; link jsonb; measure jsonb;
  source jsonb; child jsonb; parent jsonb; rows_for_link jsonb; batch jsonb := '[]'; endpoint record;
  present uuid; proposed record; cap numeric; unit text; source_parent uuid; used numeric; delta numeric;
  leg jsonb; original platform.progress_allocations; chained jsonb; touched record; ops jsonb; fed jsonb;
  base_before numeric; base_after numeric; used_before numeric; BEGIN
  SELECT * INTO auth FROM north_star_internal.progress_operation(released,operation,request_key,target,action);
  storage := north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.storage-target');
  header := north_star_internal.progress_entity(storage,auth.op#>>'{effect,entity,targetId}');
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
    EXECUTE format('SELECT jsonb_agg(jsonb_build_object(''line'',l.record_id,''quantity'',l.%I::text,''unit'',l.%I,'
      ' ''source'',l.%I,''parent'',s.%I,''parentType'',$5::text,''sourceType'',$6::text,''targetType'',$7::text,'
      ' ''measure'',$8::jsonb,''link'',$9::text,''reduces'',$10::boolean)) FROM north_star_module.%I l LEFT JOIN north_star_module.%I s'
      ' ON s.tenant_id=l.tenant_id AND s.environment_id=l.environment_id AND s.record_id=l.%I'
      ' AND north_star_internal.progress_company(s.legal_entity_id,l.legal_entity_id) AND north_star_internal.progress_company(l.legal_entity_id,$4) AND s.archived_at IS NULL'
      ' WHERE l.tenant_id=$1 AND l.environment_id=$2 AND l.%I=$3 AND l.archived_at IS NULL',
      north_star_internal.ledger_bound_column(child,link->>'quantityField'),north_star_internal.ledger_bound_column(child,link->>'unitField'),
      north_star_internal.progress_relation(storage,link->>'sourceRelation')#>>'{relationColumn,physicalName}',parent#>>'{relationColumn,physicalName}',
      child->>'physicalTableName',source->>'physicalTableName',north_star_internal.progress_relation(storage,link->>'sourceRelation')#>>'{relationColumn,physicalName}',
      north_star_internal.progress_relation(storage,link->>'lineParentRelation')#>>'{relationColumn,physicalName}')
      INTO rows_for_link USING t,e,target,company,parent->>'targetEntityId',measure->>'sourceLineType',link->>'targetLineType',measure,link->>'id',
        coalesce(link->>'kind','')='reduce';
    batch := batch || coalesce(rows_for_link,'[]'); END LOOP;
  IF jsonb_array_length(batch)=0 THEN RAISE EXCEPTION 'PROGRESS_LINES_REQUIRED'; END IF;

  -- The X31 lock order: root parents, source lines, leaf lines.
  FOR endpoint IN SELECT DISTINCT level, type_id COLLATE "C" AS type_id, id FROM jsonb_array_elements(batch) x
    CROSS JOIN LATERAL (VALUES (1,x->>'parentType',(x->>'parent')::uuid),
      (2,x->>'sourceType',(x->>'source')::uuid),(3,x->>'targetType',(x->>'line')::uuid)) p(level,type_id,id)
    ORDER BY level,type_id,id LOOP
    EXECUTE format('SELECT record_id FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2'
      ' AND north_star_internal.progress_company(legal_entity_id,$3) AND record_id=$4 AND archived_at IS NULL FOR NO KEY UPDATE',
      north_star_internal.progress_entity(storage,endpoint.type_id)->>'physicalTableName')
      INTO present USING t,e,company,endpoint.id;
    IF present IS NULL THEN RAISE EXCEPTION 'PROGRESS_ENDPOINT_UNAVAILABLE'; END IF; END LOOP;

  FOR proposed IN SELECT x->'measure' AS measure,(x->>'source')::uuid AS id,(x->>'parent')::uuid AS parent,
      sum(CASE WHEN (x->>'reduces')::boolean THEN -1 ELSE 1 END * (x->>'quantity')::numeric) AS quantity,
      array_agg(x->>'unit') AS units, bool_and(coalesce((x->>'quantity')::numeric > 0,false)) AS positive
    FROM jsonb_array_elements(batch) x GROUP BY 1,2,3 LOOP
    measure := proposed.measure;
    source := north_star_internal.progress_entity(storage,measure->>'sourceLineType');
    parent := north_star_internal.progress_relation(storage,measure->>'sourceParentRelation');
    EXECUTE format('SELECT %s,%I::text,%I FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2'
      ' AND north_star_internal.progress_company(legal_entity_id,$3) AND record_id=$4 AND archived_at IS NULL',
      CASE WHEN measure#>>'{cap,kind}'='storedField'
        THEN format('%I::numeric',north_star_internal.ledger_bound_column(source,measure#>>'{cap,fieldId}')) ELSE '0::numeric' END,
      north_star_internal.ledger_bound_column(source,measure->>'unitField'),parent#>>'{relationColumn,physicalName}',source->>'physicalTableName')
      INTO cap,unit,source_parent USING t,e,company,proposed.id;
    IF source_parent IS DISTINCT FROM proposed.parent OR cap IS NULL THEN RAISE EXCEPTION 'PROGRESS_ENDPOINT_UNAVAILABLE'; END IF;
    IF unit IS NULL OR unit='' OR EXISTS (SELECT FROM unnest(proposed.units) u WHERE u IS DISTINCT FROM unit)
      THEN RAISE EXCEPTION 'PROGRESS_UNIT_MISMATCH'; END IF;
    IF NOT proposed.positive THEN RAISE EXCEPTION 'PROGRESS_QUANTITY_INVALID'; END IF;
    SELECT coalesce(sum(a.quantity),0) INTO used FROM platform.progress_allocations a
      WHERE (a.tenant_id,a.environment_id,a.company_id,a.measure_id,a.source_line_id)=(t,e,company,measure->>'id',proposed.id);
    delta := CASE WHEN action='apply' THEN proposed.quantity ELSE -proposed.quantity END;
    -- A chained cap is read after every leg is written (below).
    IF used + delta < 0 OR (measure#>>'{cap,kind}'='storedField' AND delta > 0 AND used + delta > cap)
      THEN RAISE EXCEPTION 'PROGRESS_QUANTITY_EXCEEDED'; END IF; END LOOP;

  FOR leg IN SELECT value FROM jsonb_array_elements(batch) LOOP
    original := NULL;
    IF action='undo' THEN
      SELECT a.* INTO original FROM platform.progress_allocations a
        WHERE (a.tenant_id,a.environment_id,a.company_id,a.measure_id,a.source_line_id,a.link_id,a.target_header_id,a.target_line_id) =
          (t,e,company,leg#>>'{measure,id}',(leg->>'source')::uuid,leg->>'link',target,(leg->>'line')::uuid)
          AND a.compensates IS NULL AND NOT EXISTS (SELECT FROM platform.progress_allocations c WHERE c.compensates=a.allocation_id);
      IF abs(original.quantity) IS DISTINCT FROM (leg->>'quantity')::numeric OR original.unit_id IS DISTINCT FROM leg->>'unit'
        OR original.reduces IS DISTINCT FROM (leg->>'reduces')::boolean
        THEN RAISE EXCEPTION 'PROGRESS_ORIGINAL_UNAVAILABLE'; END IF; END IF;
    INSERT INTO platform.progress_allocations(tenant_id,environment_id,company_id,measure_id,source_line_id,source_parent_id,
      link_id,target_header_id,target_line_id,header_revision,quantity,unit_id,compensates,reduces,release_id,invocation_id)
      VALUES (t,e,company,leg#>>'{measure,id}',(leg->>'source')::uuid,(leg->>'parent')::uuid,leg->>'link',target,
        (leg->>'line')::uuid,auth.revision,
        CASE WHEN action='undo' THEN -original.quantity WHEN (leg->>'reduces')::boolean THEN -(leg->>'quantity')::numeric
          ELSE (leg->>'quantity')::numeric END,
        leg->>'unit',original.allocation_id,(leg->>'reduces')::boolean,released,auth.invocation); END LOOP;

  -- Every chained measure of the release on every touched source line, under
  -- the source line locks taken above (every writer of a link on that line
  -- takes the same lock). Before = without this invocation's legs.
  ops := north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.operation-catalog');
  SELECT coalesce(jsonb_agg(DISTINCT m),'[]') INTO chained FROM jsonb_array_elements(ops->'operations') op
    CROSS JOIN LATERAL (SELECT b->'measure' FROM jsonb_array_elements(coalesce(op#>'{progress,links}','[]')) b
      UNION ALL SELECT value FROM jsonb_array_elements(coalesce(op#>'{progress,measures}','[]'))) found(m)
    WHERE op->>'lifecycle'='active' AND m#>>'{cap,kind}'='link';
  FOR touched IN SELECT DISTINCT (x->>'source')::uuid AS id, x->>'sourceType' AS type_id FROM jsonb_array_elements(batch) x LOOP
    FOR measure IN SELECT value FROM jsonb_array_elements(chained) WHERE value->>'sourceLineType'=touched.type_id LOOP
      fed := north_star_internal.progress_chain_measures(ops,measure#>'{cap,linkIds}');
      base_after := north_star_internal.progress_chain_net(t,e,company,touched.id,fed,NULL);
      base_before := north_star_internal.progress_chain_net(t,e,company,touched.id,fed,auth.invocation);
      cap := base_after - north_star_internal.progress_chain_net(t,e,company,touched.id,
        north_star_internal.progress_chain_measures(ops,measure#>'{cap,reduceLinkIds}'),NULL);
      SELECT coalesce(sum(a.quantity),0), coalesce(sum(a.quantity) FILTER (WHERE a.invocation_id IS DISTINCT FROM auth.invocation),0)
        INTO used,used_before FROM platform.progress_allocations a
        WHERE (a.tenant_id,a.environment_id,a.company_id,a.measure_id,a.source_line_id)=(t,e,company,measure->>'id',touched.id);
      IF used > used_before AND used > cap THEN RAISE EXCEPTION 'PROGRESS_QUANTITY_EXCEEDED'; END IF;
      IF base_after < base_before AND used > cap THEN RAISE EXCEPTION 'PROGRESS_FLOOR_BELOW_CONSUMED'; END IF; END LOOP; END LOOP; END $$;

CREATE OR REPLACE FUNCTION platform.progress_apply(released uuid, operation text, request_key uuid, target uuid) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF north_star_internal.progress_chain_release(released) THEN
    PERFORM north_star_internal.progress_chain_change(released,operation,request_key,target,'apply');
  ELSE PERFORM north_star_internal.progress_change(released,operation,request_key,target,'apply'); END IF; END $$;
CREATE OR REPLACE FUNCTION platform.progress_undo(released uuid, operation text, request_key uuid, target uuid) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF north_star_internal.progress_chain_release(released) THEN
    PERFORM north_star_internal.progress_chain_change(released,operation,request_key,target,'undo');
  ELSE PERFORM north_star_internal.progress_change(released,operation,request_key,target,'undo'); END IF; END $$;

-- The X31 source floor (0115) keeps its body under a new name.
ALTER FUNCTION platform.progress_floor(uuid,text,uuid[]) RENAME TO progress_floor_stored;
ALTER FUNCTION platform.progress_floor_stored(uuid,text,uuid[]) SET SCHEMA north_star_internal;
REVOKE ALL ON FUNCTION north_star_internal.progress_floor_stored(uuid,text,uuid[]) FROM PUBLIC, north_star_runtime;

-- The chained floor: a source edit keeps every live allocation's unit and
-- parent, and an archive needs no live allocation. A stored cap stays at or
-- above net consumption; a chained cap does not move with the source line.
CREATE FUNCTION north_star_internal.progress_chain_floor(released uuid, operation text, sources uuid[]) RETURNS void
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  source_id uuid; auth record; measure jsonb; storage jsonb; source jsonb; rel jsonb; changes jsonb; stored record;
  cap numeric; unit text; used numeric; coherent boolean; live boolean; BEGIN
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
        EXECUTE format('SELECT legal_entity_id AS company FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2'
          ' AND record_id=$3 AND revision=$4-1 AND archived_at IS NULL FOR NO KEY UPDATE',
          north_star_internal.progress_entity(storage,rel->>'targetEntityId')->>'physicalTableName')
          INTO stored USING t,e,source_id,auth.revision;
        IF stored.company IS NULL THEN RAISE EXCEPTION 'PROGRESS_ENDPOINT_UNAVAILABLE'; END IF;
        IF EXISTS (SELECT FROM platform.progress_allocations a
          WHERE (a.tenant_id,a.environment_id,a.company_id,a.measure_id,a.source_parent_id)=(t,e,stored.company,measure->>'id',source_id)
          GROUP BY a.source_line_id HAVING sum(a.quantity) FILTER (WHERE NOT a.reduces)>0 OR sum(a.quantity) FILTER (WHERE a.reduces)<0)
          THEN RAISE EXCEPTION 'PROGRESS_SOURCE_FLOOR'; END IF;
        CONTINUE; END IF;
      EXECUTE format('SELECT legal_entity_id AS company,%s AS cap,%I::text AS unit,%I AS parent FROM north_star_module.%I'
        ' WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3 AND revision=$4-1 AND archived_at IS NULL FOR NO KEY UPDATE',
        CASE WHEN measure#>>'{cap,kind}'='storedField'
          THEN format('%I::text',north_star_internal.ledger_bound_column(source,measure#>>'{cap,fieldId}')) ELSE 'NULL::text' END,
        north_star_internal.ledger_bound_column(source,measure->>'unitField'),
        rel#>>'{relationColumn,physicalName}',source->>'physicalTableName') INTO stored USING t,e,source_id,auth.revision;
      IF stored.company IS NULL THEN RAISE EXCEPTION 'PROGRESS_ENDPOINT_UNAVAILABLE'; END IF;
      cap := CASE WHEN measure#>>'{cap,kind}'='storedField'
        THEN north_star_internal.progress_changed_value(changes,measure#>>'{cap,fieldId}',stored.cap)::numeric END;
      unit := north_star_internal.progress_changed_value(changes,measure->>'unitField',stored.unit);
      SELECT coalesce(sum(a.quantity),0), bool_and(a.unit_id IS NOT DISTINCT FROM unit AND a.source_parent_id=stored.parent)
          FILTER (WHERE a.compensates IS NULL AND NOT EXISTS (SELECT FROM platform.progress_allocations c WHERE c.compensates=a.allocation_id)),
          bool_or(a.compensates IS NULL AND NOT EXISTS (SELECT FROM platform.progress_allocations c WHERE c.compensates=a.allocation_id))
        INTO used,coherent,live FROM platform.progress_allocations a
        WHERE (a.tenant_id,a.environment_id,a.company_id,a.measure_id,a.source_line_id)=(t,e,stored.company,measure->>'id',source_id);
      IF coalesce(live,false) AND (NOT coherent OR auth.op#>>'{effect,kind}'='archiveRecordEffect'
          OR (measure#>>'{cap,kind}'='storedField' AND (cap IS NULL OR cap<used)))
        THEN RAISE EXCEPTION 'PROGRESS_SOURCE_FLOOR'; END IF; END LOOP; END LOOP; END $$;

CREATE FUNCTION platform.progress_floor(released uuid, operation text, sources uuid[]) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF north_star_internal.progress_chain_release(released) THEN
    PERFORM north_star_internal.progress_chain_floor(released,operation,sources);
  ELSE PERFORM north_star_internal.progress_floor_stored(released,operation,sources); END IF; END $$;

-- The X31 staging reader (0115) keeps its body under a new name.
ALTER FUNCTION platform.progress_remaining(uuid,bigint,text,uuid,uuid,bigint) RENAME TO progress_remaining_stored;
ALTER FUNCTION platform.progress_remaining_stored(uuid,bigint,text,uuid,uuid,bigint) SET SCHEMA north_star_internal;
REVOKE ALL ON FUNCTION north_star_internal.progress_remaining_stored(uuid,bigint,text,uuid,uuid,bigint) FROM PUBLIC, north_star_runtime;

-- The chained staging reader: the X31 reader's authority and company rules,
-- with the cap's named links read under the same rules as the measure's own.
CREATE FUNCTION north_star_internal.progress_chain_remaining(released uuid, fence_number bigint, query_id text, acting_company uuid, source_id uuid, source_revision bigint)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  t uuid := north_star_internal.trusted_tenant_id();
  e uuid := north_star_internal.trusted_environment_id();
  actor uuid := nullif(current_setting('north_star.principal_id',true),'')::uuid;
  catalog jsonb; ops jsonb; storage jsonb; q jsonb; measure jsonb; rel jsonb; named jsonb := '[]';
  fed jsonb := '[]'; given jsonb := '[]';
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
  SELECT DISTINCT m INTO STRICT measure FROM jsonb_array_elements(ops->'operations') op
    CROSS JOIN LATERAL (SELECT b->'measure' FROM jsonb_array_elements(coalesce(op#>'{progress,links}','[]')) b
      UNION ALL SELECT value FROM jsonb_array_elements(coalesce(op#>'{progress,measures}','[]'))) found(m)
    WHERE op->>'lifecycle'='active' AND m->>'id'=q#>>'{readModel,binding}' AND m->>'sourceLineType'=q->>'sourceEntityId';
  IF measure#>>'{cap,kind}'='link' THEN
    fed := north_star_internal.progress_chain_measures(ops,measure#>'{cap,linkIds}');
    given := north_star_internal.progress_chain_measures(ops,measure#>'{cap,reduceLinkIds}');
    named := fed || given; END IF;
  storage := north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.storage-target');
  source := north_star_internal.progress_entity(storage,measure->>'sourceLineType');
  rel := north_star_internal.progress_relation(storage,measure->>'sourceParentRelation');
  parent := north_star_internal.progress_entity(storage,rel->>'targetEntityId');
  -- The measure's own consuming bindings and every binding of the cap's measures.
  SELECT jsonb_agg(DISTINCT b) INTO current_bindings FROM jsonb_array_elements(ops->'operations') op
    CROSS JOIN LATERAL jsonb_array_elements(op#>'{progress,links}') b
    WHERE op->>'lifecycle'='active' AND op#>>'{progress,action}'='apply'
      AND (b->'measure'=measure OR named ? (b#>>'{measure,id}'));
  FOR required_type IN
    SELECT measure->>'sourceLineType' UNION SELECT rel->>'targetEntityId' UNION
    SELECT type_id FROM jsonb_array_elements(coalesce(current_bindings,'[]')) b
      CROSS JOIN LATERAL (VALUES (b#>>'{link,targetHeaderType}'),(b#>>'{link,targetLineType}')) types(type_id)
  LOOP
    SELECT value INTO STRICT dep FROM jsonb_array_elements(catalog->'queries')
      WHERE value->>'queryId'=q->'readModel'->'queries'->required_type->>'targetId'
        AND value->>'sourceEntityId'=required_type AND value->>'lifecycle'='active'
        AND value->>'tier'='q0' AND value->>'queryType'='get' AND NOT (value ? 'readModel');
    IF NOT north_star_internal.ledger_may(acting_company,dep->>'permissionId',required_type)
      THEN RETURN NULL; END IF; END LOOP;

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
        AND (b#>>'{measure,id}'=measure->>'id' OR named ? (b#>>'{measure,id}'))
    LOOP
      SELECT array_agg(DISTINCT d->>'permissionId') INTO read_permissions
        FROM jsonb_array_elements(declared_catalog->'queries') reader
        LEFT JOIN jsonb_array_elements(declared_catalog->'queries') d
          ON d->>'queryId'=reader#>'{readModel,queries}'->required_type->>'targetId'
          AND d->>'sourceEntityId'=required_type
        WHERE reader->>'lifecycle'='active' AND reader#>>'{readModel,capability,targetId}'='northstar.progress:capability.remaining'
          AND reader#>>'{readModel,binding}'=measure->>'id';
      IF read_permissions IS NULL THEN
        SELECT array_agg(p->>'permissionId') INTO read_permissions FROM jsonb_array_elements(
          north_star_internal.ledger_release_projection(declared_release,'northstar.compiler:projection-family.policy-references')->'permissions') p
          WHERE p->>'lifecycle'='active' AND p->>'action'='read' AND p->>'resourceId'=required_type; END IF;
      IF read_permissions IS NULL OR EXISTS (SELECT FROM unnest(read_permissions) permission_id
        WHERE NOT north_star_internal.ledger_may(acting_company,permission_id,required_type)) THEN
        RETURN NULL; END IF; END LOOP; END LOOP;

  EXECUTE format('SELECT p.record_id,%s,s.%I::text FROM north_star_module.%I s'
    ' JOIN north_star_module.%I p ON (p.tenant_id,p.environment_id,p.legal_entity_id,p.record_id)='
    ' (s.tenant_id,s.environment_id,s.legal_entity_id,s.%I) AND p.archived_at IS NULL'
    ' WHERE (s.tenant_id,s.environment_id,s.record_id)=($1,$2,$3) AND s.legal_entity_id=$4'
    ' AND ($5::bigint IS NULL OR s.revision=$5) AND s.archived_at IS NULL',
    CASE WHEN measure#>>'{cap,kind}'='storedField'
      THEN format('s.%I::numeric',north_star_internal.ledger_bound_column(source,measure#>>'{cap,fieldId}')) ELSE '0::numeric' END,
    north_star_internal.ledger_bound_column(source,measure->>'unitField'),source->>'physicalTableName',
    parent->>'physicalTableName',rel#>>'{relationColumn,physicalName}')
    INTO parent_id,cap,unit USING t,e,source_id,acting_company,source_revision;
  IF parent_id IS NULL OR cap IS NULL OR nullif(unit,'') IS NULL THEN RETURN NULL; END IF;

  -- Live originals of the measure and of the cap's measures, each resolved
  -- under its posting release against the current bindings.
  IF measure#>>'{cap,kind}'='link' THEN cap := 0; END IF;
  FOR posted IN
    SELECT a.release_id,a.link_id,a.measure_id,sum(a.quantity) AS quantity FROM platform.progress_allocations a
      WHERE (a.tenant_id,a.environment_id,a.company_id,a.source_line_id)=(t,e,acting_company,source_id)
        AND (a.measure_id=measure->>'id' OR named ? a.measure_id)
        AND a.compensates IS NULL AND NOT EXISTS (SELECT FROM platform.progress_allocations c WHERE c.compensates=a.allocation_id)
      GROUP BY a.release_id,a.link_id,a.measure_id
  LOOP
    release_ops := CASE WHEN posted.release_id=released THEN ops ELSE
      north_star_internal.ledger_release_projection(posted.release_id,'northstar.compiler:projection-family.operation-catalog') END;
    IF NOT EXISTS (SELECT FROM jsonb_array_elements(release_ops->'operations') op
      CROSS JOIN LATERAL jsonb_array_elements(op#>'{progress,links}') b
      WHERE op->>'lifecycle'='active' AND op#>>'{progress,action}'='apply'
        AND b#>>'{link,id}'=posted.link_id AND b IN (SELECT value FROM jsonb_array_elements(current_bindings)))
      THEN RETURN NULL; END IF;
    IF posted.measure_id=measure->>'id' THEN consumed := consumed + posted.quantity; END IF;
    IF fed ? posted.measure_id THEN cap := cap + posted.quantity; END IF;
    IF given ? posted.measure_id THEN cap := cap - posted.quantity; END IF; END LOOP;
  RETURN jsonb_build_object('measureId',measure->>'id','sourceLineId',source_id,'sourceParentId',parent_id,
    'unit',unit,'cap',trim_scale(cap)::text,'consumed',trim_scale(consumed)::text,'remaining',trim_scale(cap-consumed)::text);
EXCEPTION WHEN no_data_found OR too_many_rows THEN RETURN NULL; END $$;

CREATE FUNCTION platform.progress_remaining(released uuid, fence_number bigint, query_id text, acting_company uuid, source_id uuid, source_revision bigint DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF north_star_internal.progress_chain_release(released) THEN
    RETURN north_star_internal.progress_chain_remaining(released,fence_number,query_id,acting_company,source_id,source_revision); END IF;
  RETURN north_star_internal.progress_remaining_stored(released,fence_number,query_id,acting_company,source_id,source_revision); END $$;

REVOKE ALL ON FUNCTION north_star_internal.progress_chain_release(uuid), north_star_internal.progress_chain_net(uuid,uuid,uuid,uuid,jsonb,uuid),
  north_star_internal.progress_chain_declared(jsonb),
  north_star_internal.progress_chain_measures(jsonb,jsonb),
  north_star_internal.progress_chain_change(uuid,text,uuid,uuid,text), north_star_internal.progress_chain_floor(uuid,text,uuid[]),
  north_star_internal.progress_chain_remaining(uuid,bigint,text,uuid,uuid,bigint),
  platform.progress_floor(uuid,text,uuid[]), platform.progress_remaining(uuid,bigint,text,uuid,uuid,bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.progress_floor(uuid,text,uuid[]),
  platform.progress_remaining(uuid,bigint,text,uuid,uuid,bigint) TO north_star_runtime;
