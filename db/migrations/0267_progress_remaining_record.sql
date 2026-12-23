-- FACTS-1 (docs/execution/packets/FACTS-1.md): what is left on EVERY line of one record, asked once.
--
-- An action that waits until its lines are counted in full asks while the record and its lines
-- are locked. Asked line by line, platform.progress_remaining (0149) read the catalogs of every
-- release the company ever activated again for each line. Now:
--
-- 1. What those catalogs say about counts (who counts what, and which reads a count rests on) is
--    kept in the one row a release has had since 0149, written when it is first activated. A
--    release whose row has none (activated before this migration) is read from its catalogs.
-- 2. platform.progress_remaining, asked with revision 0 (no record has it), takes the RECORD and
--    answers for all its live lines, by line. The rules are 0149's: the same fence, the same
--    reads in the acting company, the same company. Without them it answers NULL, as before.
--
-- Same name, arguments and callers: no table, permission, role or grant is added. An answer for
-- one line is still given by 0149's own bodies, unchanged.
ALTER TABLE platform.progress_chain_releases ADD COLUMN counted jsonb;

-- `bindings`: every link that counts, with its measure. `reads`: for each measure with a reader
-- of what remains, the permission that reads each type (null where the reader names none).
-- `policy`: the read permissions of a type, for releases that counted before they had a reader.
CREATE FUNCTION north_star_internal.progress_counted(ops jsonb, catalog jsonb, policies jsonb) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  WITH bindings AS MATERIALIZED (
    SELECT DISTINCT b FROM jsonb_array_elements(ops->'operations') op
      CROSS JOIN LATERAL jsonb_array_elements(op#>'{progress,links}') b
      WHERE op->>'lifecycle'='active' AND op#>>'{progress,action}'='apply'),
  types AS (SELECT DISTINCT type_id FROM bindings
    CROSS JOIN LATERAL (VALUES (b#>>'{link,targetHeaderType}'),(b#>>'{link,targetLineType}')) found(type_id)),
  readers AS (SELECT value AS reader FROM jsonb_array_elements(catalog->'queries')
    WHERE value->>'lifecycle'='active' AND value#>>'{readModel,capability,targetId}'='northstar.progress:capability.remaining'),
  reads AS (SELECT reader#>>'{readModel,binding}' AS measure_id, type_id, jsonb_agg(DISTINCT d->'permissionId') AS permissions
    FROM readers CROSS JOIN types LEFT JOIN jsonb_array_elements(catalog->'queries') d
      ON d->>'queryId'=reader#>'{readModel,queries}'->type_id->>'targetId' AND d->>'sourceEntityId'=type_id
    GROUP BY 1,2)
  SELECT jsonb_build_object(
    'bindings',(SELECT coalesce(jsonb_agg(b),'[]') FROM bindings),
    'reads',(SELECT coalesce(jsonb_object_agg(measure_id,by_type),'{}') FROM
      (SELECT measure_id,jsonb_object_agg(type_id,permissions) AS by_type FROM reads GROUP BY measure_id) m),
    'policy',(SELECT coalesce(jsonb_object_agg(type_id,permissions),'{}') FROM
      (SELECT type_id,jsonb_agg(p->'permissionId') AS permissions FROM types JOIN jsonb_array_elements(policies->'permissions') p
        ON p->>'lifecycle'='active' AND p->>'action'='read' AND p->>'resourceId'=type_id GROUP BY type_id) t))
$$;

-- 0149 whole; it also keeps `counted`.
CREATE OR REPLACE FUNCTION north_star_internal.progress_chain_activation() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE ops jsonb; catalog jsonb; policies jsonb; BEGIN
  IF EXISTS (SELECT FROM platform.progress_chain_releases r
    WHERE (r.tenant_id,r.environment_id,r.release_id)=(NEW.tenant_id,NEW.environment_id,NEW.release_id)) THEN RETURN NULL; END IF;
  SELECT max(convert_from(blob.canonical_bytes,'UTF8')) FILTER (WHERE projection.projection_family_id='northstar.compiler:projection-family.operation-catalog'),
      max(convert_from(blob.canonical_bytes,'UTF8')) FILTER (WHERE projection.projection_family_id='northstar.compiler:projection-family.query-catalog'),
      max(convert_from(blob.canonical_bytes,'UTF8')) FILTER (WHERE projection.projection_family_id='northstar.compiler:projection-family.policy-references')
    INTO ops,catalog,policies
    FROM platform.tenant_release_projection_links projection
    JOIN platform.tenant_release_chunk_links chunk USING (tenant_id, environment_id, release_id, projection_instance_id)
    JOIN platform.release_artifact_blobs blob ON blob.content_hash = chunk.chunk_hash AND blob.artifact_kind = 'projectionChunk'
    WHERE (projection.tenant_id,projection.environment_id,projection.release_id)=(NEW.tenant_id,NEW.environment_id,NEW.release_id);
  IF ops IS NOT NULL THEN
    INSERT INTO platform.progress_chain_releases(tenant_id,environment_id,release_id,chained,counted)
      VALUES (NEW.tenant_id,NEW.environment_id,NEW.release_id,north_star_internal.progress_chain_declared(ops),
        CASE WHEN catalog IS NOT NULL AND policies IS NOT NULL THEN north_star_internal.progress_counted(ops,catalog,policies) END); END IF;
  RETURN NULL; END $$;

CREATE FUNCTION north_star_internal.progress_release_counted(released uuid) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce((SELECT r.counted FROM platform.progress_chain_releases r
      WHERE (r.tenant_id,r.environment_id,r.release_id) =
        (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),released)),
    north_star_internal.progress_counted(
      north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.operation-catalog'),
      north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.query-catalog'),
      north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.policy-references')))
$$;

-- 0149's progress_chain_remaining for every live line of `record`, decided once. A line that is
-- not known (no unit, no quantity, or counted under a link this release no longer has) is null.
CREATE FUNCTION north_star_internal.progress_record_remaining(released uuid, fence_number bigint, query_id text, acting_company uuid, record uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  t uuid := north_star_internal.trusted_tenant_id();
  e uuid := north_star_internal.trusted_environment_id();
  actor uuid := nullif(current_setting('north_star.principal_id',true),'')::uuid;
  catalog jsonb; ops jsonb; storage jsonb; q jsonb; measure jsonb; rel jsonb; named jsonb := '[]';
  fed jsonb := '[]'; given jsonb := '[]'; counted jsonb; linked boolean;
  source jsonb; parent jsonb; dep jsonb; required_type text; current_bindings jsonb;
  declared_release uuid; read_permissions jsonb; posted record; lines jsonb; unknown text[] := '{}'; answer jsonb; BEGIN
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
  linked := measure#>>'{cap,kind}'='link';
  IF linked THEN
    fed := north_star_internal.progress_chain_measures(ops,measure#>'{cap,linkIds}');
    given := north_star_internal.progress_chain_measures(ops,measure#>'{cap,reduceLinkIds}');
    named := fed || given; END IF;
  storage := north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.storage-target');
  source := north_star_internal.progress_entity(storage,measure->>'sourceLineType');
  rel := north_star_internal.progress_relation(storage,measure->>'sourceParentRelation');
  parent := north_star_internal.progress_entity(storage,rel->>'targetEntityId');
  SELECT coalesce(jsonb_agg(DISTINCT b),'[]') INTO current_bindings FROM jsonb_array_elements(ops->'operations') op
    CROSS JOIN LATERAL jsonb_array_elements(op#>'{progress,links}') b
    WHERE op->>'lifecycle'='active' AND op#>>'{progress,action}'='apply'
      AND (b->'measure'=measure OR named ? (b#>>'{measure,id}'));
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
  -- And every read an earlier activated release declared for this count (0115, 0149).
  FOR declared_release IN
    SELECT DISTINCT swap.activated_release_id FROM platform.release_activation_swap_receipts swap
      WHERE (swap.tenant_id,swap.environment_id)=(t,e)
  LOOP
    counted := north_star_internal.progress_release_counted(declared_release);
    FOR required_type IN
      SELECT DISTINCT type_id FROM jsonb_array_elements(counted->'bindings') b
      CROSS JOIN LATERAL (VALUES (b#>>'{link,targetHeaderType}'),(b#>>'{link,targetLineType}')) types(type_id)
      WHERE b#>>'{measure,id}'=measure->>'id' OR named ? (b#>>'{measure,id}')
    LOOP
      -- Releases could post before declaring a progress reader.
      read_permissions := coalesce(counted->'reads'->(measure->>'id')->required_type,counted->'policy'->required_type);
      IF read_permissions IS NULL OR EXISTS (SELECT FROM jsonb_array_elements_text(read_permissions) permission_id
        WHERE NOT north_star_internal.ledger_may(acting_company,permission_id,required_type)) THEN
        RETURN NULL; END IF; END LOOP; END LOOP;

  EXECUTE format('SELECT jsonb_agg(jsonb_build_object(''id'',s.record_id,''cap'',%s,''unit'',s.%I::text)) FROM north_star_module.%I s'
    ' JOIN north_star_module.%I p ON (p.tenant_id,p.environment_id,p.legal_entity_id,p.record_id)='
    ' (s.tenant_id,s.environment_id,s.legal_entity_id,s.%I) AND p.archived_at IS NULL'
    ' WHERE (p.tenant_id,p.environment_id,p.record_id)=($1,$2,$3) AND s.legal_entity_id=$4 AND s.archived_at IS NULL',
    CASE WHEN linked THEN '0::numeric' ELSE format('s.%I::numeric',north_star_internal.ledger_bound_column(source,measure#>>'{cap,fieldId}')) END,
    north_star_internal.ledger_bound_column(source,measure->>'unitField'),source->>'physicalTableName',
    parent->>'physicalTableName',rel#>>'{relationColumn,physicalName}')
    INTO lines USING t,e,record,acting_company;
  IF lines IS NULL THEN RETURN '{}'; END IF;

  -- Each link something was counted under, resolved once under its posting release.
  FOR posted IN
    SELECT DISTINCT a.release_id,a.link_id FROM jsonb_to_recordset(lines) l(id uuid)
      JOIN platform.progress_allocations a ON (a.tenant_id,a.environment_id,a.company_id,a.source_line_id)=(t,e,acting_company,l.id)
      WHERE (a.measure_id=measure->>'id' OR named ? a.measure_id)
        AND a.compensates IS NULL AND NOT EXISTS (SELECT FROM platform.progress_allocations c WHERE c.compensates=a.allocation_id)
  LOOP
    IF NOT EXISTS (SELECT FROM jsonb_array_elements(north_star_internal.progress_release_counted(posted.release_id)->'bindings') b
      WHERE b#>>'{link,id}'=posted.link_id AND b IN (SELECT value FROM jsonb_array_elements(current_bindings)))
      THEN unknown := unknown || (posted.release_id||' '||posted.link_id); END IF; END LOOP;
  SELECT jsonb_object_agg(l.id,CASE WHEN l.cap IS NULL OR nullif(l.unit,'') IS NULL OR u.unresolved THEN 'null'::jsonb ELSE
      jsonb_build_object('unit',l.unit,'cap',trim_scale(l.cap+u.capped)::text,'consumed',trim_scale(u.consumed)::text,
        'remaining',trim_scale(l.cap+u.capped-u.consumed)::text) END) INTO answer
    FROM jsonb_to_recordset(lines) l(id uuid,cap numeric,unit text)
    CROSS JOIN LATERAL (SELECT coalesce(bool_or(a.release_id||' '||a.link_id=ANY(unknown)),false) AS unresolved,
        coalesce(sum(a.quantity) FILTER (WHERE a.measure_id=measure->>'id'),0) AS consumed,
        coalesce(sum(a.quantity) FILTER (WHERE fed ? a.measure_id),0)-coalesce(sum(a.quantity) FILTER (WHERE given ? a.measure_id),0) AS capped
      FROM platform.progress_allocations a
      WHERE (a.tenant_id,a.environment_id,a.company_id,a.source_line_id)=(t,e,acting_company,l.id)
        AND (a.measure_id=measure->>'id' OR named ? a.measure_id)
        AND a.compensates IS NULL AND NOT EXISTS (SELECT FROM platform.progress_allocations c WHERE c.compensates=a.allocation_id)) u;
  RETURN answer;
EXCEPTION WHEN no_data_found OR too_many_rows THEN RETURN NULL; END $$;

-- 0149 whole; revision 0 asks for the lines of a record.
CREATE OR REPLACE FUNCTION platform.progress_remaining(released uuid, fence_number bigint, query_id text, acting_company uuid, source_id uuid, source_revision bigint DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF source_revision = 0 THEN
    RETURN north_star_internal.progress_record_remaining(released,fence_number,query_id,acting_company,source_id); END IF;
  IF north_star_internal.progress_chain_release(released) THEN
    RETURN north_star_internal.progress_chain_remaining(released,fence_number,query_id,acting_company,source_id,source_revision); END IF;
  RETURN north_star_internal.progress_remaining_stored(released,fence_number,query_id,acting_company,source_id,source_revision); END $$;

REVOKE ALL ON FUNCTION north_star_internal.progress_counted(jsonb,jsonb,jsonb), north_star_internal.progress_release_counted(uuid),
  north_star_internal.progress_record_remaining(uuid,bigint,text,uuid,uuid) FROM PUBLIC, north_star_runtime;
