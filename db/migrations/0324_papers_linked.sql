-- PAPERS-LINKED-1: a paper may print records that link to its record, the
-- rows under those, and figures its record works out from linked records. Such a
-- source names the links it was reached by (`path`, nearest first, one or two);
-- a paper without them is checked word for word as before. No new grant.

-- Whether the records a source names still say what the paper shows or counts
-- of them. The records at the end of `path` below this one are read now, without
-- those in a stage that the design leaves out (`leaveOut`, one for each link),
-- and compared by the stored values of `compare`, never by their revision: a note
-- that is not printed changes nothing. A row's `was` names only what matters of
-- it, `stages` the stages in which it is counted, or left out, as it was, and
-- `@parent` the record it stands under. Anything unknown is "no".
CREATE FUNCTION platform.document_path_unchanged(t uuid, e uuid, storage jsonb, source jsonb,
  scope text, record_key uuid, lock_rows boolean)
RETURNS boolean LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE path jsonb := source->'path'; hop integer; near_link jsonb; far_link jsonb; own jsonb; mid jsonb;
  one jsonb; column_now jsonb; staged text[] := ARRAY['', '']; said text := ''; live jsonb; company text; BEGIN
  IF jsonb_typeof(path) IS DISTINCT FROM 'array' OR jsonb_array_length(path) NOT IN (1, 2) OR scope IS NULL
    OR record_key IS NULL OR (scope <> 'shared' AND NOT pg_input_is_valid(scope, 'uuid'))
    OR jsonb_typeof(source->'compare') IS DISTINCT FROM 'array' OR jsonb_typeof(source->'rows') IS DISTINCT FROM 'array'
  THEN RETURN false; END IF;
  SELECT value INTO near_link FROM jsonb_array_elements(storage->'relations')
    WHERE value->>'relationId' = path->>0 AND value->>'sourceEntityId' = source->>'entityId'
      AND value->>'ownership' IN ('reference', 'parentScopedChild');
  SELECT value INTO own FROM jsonb_array_elements(storage->'entities')
    WHERE value->>'entityId' = source->>'entityId' AND value->>'lifecycle' = 'active' AND value->>'storageClass' = 'dedicatedTable';
  IF near_link IS NULL OR own IS NULL OR (own ? 'legalEntity') IS DISTINCT FROM (scope <> 'shared') THEN RETURN false; END IF;
  IF jsonb_array_length(path) = 2 THEN
    SELECT value INTO far_link FROM jsonb_array_elements(storage->'relations')
      WHERE value->>'relationId' = path->>1 AND value->>'sourceEntityId' = near_link->>'targetEntityId'
        AND value->>'ownership' IN ('reference', 'parentScopedChild');
    SELECT value INTO mid FROM jsonb_array_elements(storage->'entities')
      WHERE value->>'entityId' = near_link->>'targetEntityId' AND value->>'lifecycle' = 'active'
        AND value->>'storageClass' = 'dedicatedTable';
    IF far_link IS NULL OR mid IS NULL OR (mid ? 'legalEntity') IS DISTINCT FROM (scope <> 'shared') THEN RETURN false; END IF; END IF;
  -- The stages left out, of the records themselves and of those between.
  FOR hop IN 0 .. jsonb_array_length(path) - 1 LOOP
    one := source #> ARRAY['leaveOut', hop::text];
    CONTINUE WHEN one IS NULL OR one = 'null'::jsonb;
    SELECT value INTO column_now FROM jsonb_array_elements((CASE hop WHEN 0 THEN own ELSE mid END)->'columns')
      WHERE value->>'canonicalFieldId' = one->>'fieldId';
    IF column_now IS NULL OR jsonb_typeof(one->'stateIds') IS DISTINCT FROM 'array' THEN RETURN false; END IF;
    staged[hop + 1] := format(' AND (%s.%I = ANY(%L::text[])) IS NOT TRUE', CASE hop WHEN 0 THEN 'own' ELSE 'mid' END,
      column_now->>'physicalName', ARRAY(SELECT jsonb_array_elements_text(one->'stateIds'))); END LOOP;
  FOR one IN SELECT value FROM jsonb_array_elements(source->'compare') LOOP
    SELECT value INTO column_now FROM jsonb_array_elements(own->'columns') WHERE value->'canonicalFieldId' = one;
    IF column_now IS NULL THEN RETURN false; END IF;
    said := said || format(' || jsonb_build_object(%L, ' || CASE WHEN column_now->>'postgresqlType' ~ '^(timestamp.*with time zone|timestamptz)'
      THEN 'to_char(own.%I AT TIME ZONE ''UTC'', ''YYYY-MM-DD"T"HH24:MI:SS.US'')' ELSE 'own.%I::text' END || ')',
      one #>> '{}', column_now->>'physicalName'); END LOOP;
  company := CASE WHEN scope = 'shared' THEN '' ELSE ' AND %1$s.%2$I = $4::uuid' END;
  EXECUTE format('SELECT coalesce(jsonb_object_agg(id::text, was), ''{}''::jsonb)
    FROM (SELECT own.%I AS id, jsonb_build_object(''@parent'', own.%I::text)%s AS was
      FROM north_star_module.%I own%s
      WHERE own.tenant_id = $1 AND own.environment_id = $2 AND own.%I IS NULL%s%s%s
      ORDER BY own.%I LIMIT 301%s) live',
    own #>> '{recordIdentity,column}', near_link #>> '{relationColumn,physicalName}', said, own->>'physicalTableName',
    CASE WHEN mid IS NULL THEN '' ELSE format(' JOIN north_star_module.%I mid ON mid.%I = own.%I
        AND mid.tenant_id = $1 AND mid.environment_id = $2 AND mid.%I IS NULL AND mid.%I = $3%s%s',
      mid->>'physicalTableName', mid #>> '{recordIdentity,column}', near_link #>> '{relationColumn,physicalName}',
      mid #>> '{archive,archivedAtColumn}', far_link #>> '{relationColumn,physicalName}',
      format(company, 'mid', mid #>> '{legalEntity,column}'), staged[2]) END,
    own #>> '{archive,archivedAtColumn}', format(company, 'own', own #>> '{legalEntity,column}'),
    CASE WHEN mid IS NULL THEN format(' AND own.%I = $3', near_link #>> '{relationColumn,physicalName}') ELSE '' END, staged[1],
    own #>> '{recordIdentity,column}', CASE WHEN lock_rows THEN ' FOR SHARE' ELSE '' END)
    INTO live USING t, e, record_key, scope;
  RETURN (SELECT count(*) FROM jsonb_object_keys(live)) = jsonb_array_length(source->'rows') AND NOT EXISTS (
    SELECT FROM jsonb_array_elements(source->'rows') made WHERE (
      jsonb_typeof(made->'was') = 'object' AND live->(made->>'recordId') @> (made->'was')
      AND (NOT made ? 'stages' OR (made #> '{stages,stateIds}') ? (live #>> ARRAY[made->>'recordId', made #>> '{stages,fieldId}']))
    ) IS NOT TRUE);
EXCEPTION WHEN undefined_table OR undefined_column THEN RETURN false; END $$;
REVOKE ALL ON FUNCTION platform.document_path_unchanged(uuid,uuid,jsonb,jsonb,text,uuid,boolean) FROM PUBLIC;

-- 0060's check of one source, with the sources that name a path.
CREATE OR REPLACE FUNCTION platform.document_source_allowed(app jsonb, issued_app jsonb, storage jsonb,
  source jsonb, scope text, entity text, record_key uuid, verify_revision boolean)
RETURNS boolean LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE i record; q jsonb; issued_query jsonb; field jsonb; stored bigint;
  source_row jsonb; relation jsonb; target jsonb; current_rows jsonb; parent text := source->>'parentRelationId';
  source_entity text := source->>'entityId'; BEGIN
  SELECT * INTO i FROM platform.document_identity();
  SELECT value INTO q FROM jsonb_array_elements(app->'queries') WHERE value->>'queryId' = source->>'queryId';
  SELECT value INTO issued_query FROM jsonb_array_elements(issued_app->'queries')
    WHERE value->>'queryId' = source->>'queryId';
  IF q IS NULL OR (q - 'selections') IS DISTINCT FROM (issued_query - 'selections')
     OR q #>> '{sourceEntity,targetId}' IS DISTINCT FROM source_entity
     OR q->>'lifecycle' IS DISTINCT FROM 'active' OR q->>'tier' IS DISTINCT FROM 'q0'
     OR q ? 'readModel'
     OR coalesce(source->>'companyId','shared') IS DISTINCT FROM scope
     OR NOT EXISTS (
       SELECT FROM jsonb_array_elements(app->'permissions') perm
       WHERE perm->>'permissionId' = q #>> '{permission,targetId}'
         AND perm->>'lifecycle' = 'active'
         AND platform.document_granted(scope, perm->>'permissionId', perm #>> '{resource,targetId}'))
     OR (scope <> 'shared' AND NOT platform.document_granted(scope,
       'northstar.runtime:permission.legal-entity-read-scope', 'northstar.runtime:scope.legal-entity'))
     OR jsonb_typeof(source->'rows') IS DISTINCT FROM 'array'
     OR jsonb_array_length(source->'rows') > (CASE WHEN source ? 'path' THEN 300 ELSE 100 END)
     OR jsonb_typeof(source->'fields') IS DISTINCT FROM 'array'
  THEN RETURN false; END IF;
  IF source ? 'path' THEN
    -- Reached through one or two links; its first is the one named above.
    IF jsonb_typeof(source->'path') IS DISTINCT FROM 'array' OR parent IS NULL OR source #>> '{path,0}' IS DISTINCT FROM parent
      OR q->>'queryType' IS DISTINCT FROM 'list' THEN RETURN false; END IF;
  ELSIF parent IS NULL THEN
    IF source_entity IS DISTINCT FROM entity OR q->>'queryType' IS DISTINCT FROM 'get'
       OR jsonb_array_length(source->'rows') <> 1
       OR source #>> '{rows,0,recordId}' IS DISTINCT FROM record_key::text
    THEN RETURN false; END IF;
  ELSE
    SELECT value INTO relation FROM jsonb_array_elements(storage->'relations')
    WHERE value->>'relationId' = parent AND value->>'sourceEntityId' = source_entity
      AND value->>'targetEntityId' = entity AND value->>'ownership' = 'parentScopedChild';
    IF relation IS NULL OR q->>'queryType' IS DISTINCT FROM 'list' THEN RETURN false; END IF; END IF;
  FOR field IN SELECT * FROM jsonb_array_elements(source->'fields') LOOP
    IF NOT EXISTS (
      SELECT FROM jsonb_array_elements(app->'fields') f
      WHERE f->>'fieldId' = field->>'fieldId'
        AND f->>'lifecycle' = 'active'
        AND f #>> '{entity,targetId}' = source_entity
        AND f->>'classification' IN ('public','internal')
        AND f->>'classification' = field->>'classification'
        AND f #>> '{fieldType,kind}' = field->>'fieldKind'
        AND (f #>> '{fieldType,currencyCode}') IS NOT DISTINCT FROM (field->>'currencyCode')
        AND EXISTS (SELECT FROM jsonb_array_elements(q->'selections') selection
          WHERE selection #>> '{field,targetId}' = field->>'fieldId'))
    THEN RETURN false; END IF; END LOOP;
  IF source ? 'path' THEN
    -- Read again later, the paper stands on its own bytes: a linked record that
    -- changed or was archived since does not close it. Made, answered or
    -- signed, it must still say what those records say.
    RETURN NOT verify_revision OR platform.document_path_unchanged(i.tenant_id, i.environment_id, storage, source,
      scope, record_key, true); END IF;
  IF verify_revision AND relation IS NOT NULL THEN
    -- The issuer locks the parent before this probe. Child writers take a
    -- parent share lock even for the first insert. Compare the current set
    -- including an empty set, and cap the probe at one past the render limit.
    SELECT value INTO target FROM jsonb_array_elements(storage->'entities')
      WHERE value->>'entityId' = source_entity AND value->>'lifecycle' = 'active';
    IF target->>'storageClass' IS DISTINCT FROM 'dedicatedTable'
       OR (target ? 'legalEntity') IS DISTINCT FROM (scope <> 'shared')
    THEN RETURN false; END IF;
    EXECUTE format('SELECT coalesce(jsonb_agg(jsonb_build_object(
        ''recordId'', id::text, ''revision'', revision) ORDER BY id), ''[]''::jsonb)
      FROM (SELECT %I AS id, %I AS revision FROM north_star_module.%I
        WHERE tenant_id = $1 AND environment_id = $2 AND %I = $3 AND %I IS NULL%s
        ORDER BY %I LIMIT 101 FOR SHARE) live',
      target #>> '{recordIdentity,column}', target #>> '{optimisticRevision,column}',
      target->>'physicalTableName', relation #>> '{relationColumn,physicalName}',
      target #>> '{archive,archivedAtColumn}',
      CASE WHEN scope = 'shared' THEN '' ELSE format(' AND %I = $4::uuid', target #>> '{legalEntity,column}') END,
      target #>> '{recordIdentity,column}')
    INTO current_rows USING i.tenant_id, i.environment_id, record_key, scope;
    RETURN current_rows = (SELECT coalesce(jsonb_agg(value ORDER BY value->>'recordId' COLLATE "C"), '[]'::jsonb)
                            FROM jsonb_array_elements(source->'rows')); END IF;
  FOR source_row IN SELECT * FROM jsonb_array_elements(source->'rows') ORDER BY value->>'recordId' LOOP
    stored := platform.document_record_revision(i.tenant_id, i.environment_id, storage, source_entity,
      scope, (source_row->>'recordId')::uuid, parent, record_key, verify_revision);
    IF stored IS NULL OR (verify_revision AND stored IS DISTINCT FROM (source_row->>'revision')::bigint)
    THEN RETURN false; END IF; END LOOP;
  RETURN true; END $$;

-- 0060's check of a whole paper (named so since 0124), with the two blocks.
CREATE OR REPLACE FUNCTION platform.document_module_generated_allowed(source jsonb, issued_release uuid, scope text,
  entity text, record_key uuid, verify_revision boolean)
RETURNS boolean LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE i record; app jsonb; issued_app jsonb; storage jsonb; binding jsonb; brand jsonb; template jsonb;
  block jsonb; binding_index integer := 1; required_field text;
  part jsonb; part_key text; part_path jsonb; at_block bigint; left_out jsonb := coalesce(source->'leftOut', '[]'::jsonb); BEGIN
  IF source IS NULL THEN RETURN true; END IF;
  SELECT * INTO i FROM platform.document_identity();
  app := platform.document_app(i.tenant_id, i.environment_id);
  issued_app := platform.document_app(i.tenant_id, i.environment_id, issued_release);
  storage := platform.document_storage(i.tenant_id, i.environment_id);
  IF source->>'renderer' IS DISTINCT FROM 'pdfkit-0.17.2/quickjs/v1'
     OR source->>'brandRevision' IS DISTINCT FROM 'platform-default'
     OR source->'logo' IS DISTINCT FROM 'null'::jsonb
     OR source->>'recordId' IS DISTINCT FROM record_key::text
     OR (source->>'inputDigest' ~ '^[0-9a-f]{64}$') IS DISTINCT FROM true
     OR jsonb_typeof(source->'queries') IS DISTINCT FROM 'array'
     OR jsonb_array_length(source->'queries') NOT BETWEEN 1 AND 25
     OR NOT EXISTS (SELECT FROM platform.tenant_releases r WHERE
       (r.tenant_id,r.environment_id,r.release_id,r.content_hash) =
       (i.tenant_id,i.environment_id,issued_release,source->>'releaseRoot'))
  THEN RETURN false; END IF;
  SELECT value INTO template FROM jsonb_array_elements(issued_app->'documentTemplateRevisions')
    WHERE value->>'templateId' = source->>'templateId' AND value->>'revisionId' = source->>'revisionId'
      AND value->>'entityId' = entity;
  IF template IS NULL OR NOT EXISTS (
    SELECT FROM jsonb_array_elements(issued_app->'documentTemplatePointers') pointer
    WHERE pointer->>'templateId' = source->>'templateId'
      AND pointer->>'activeRevisionId' = source->>'revisionId')
    OR source #>> '{queries,0,queryId}' IS DISTINCT FROM template->>'headerQueryId'
    OR source #>> '{queries,0,parentRelationId}' IS NOT NULL
  THEN RETURN false; END IF;
  binding := source #> '{queries,0}';
  FOR required_field IN
    SELECT template->>'identityFieldId'
    UNION SELECT template->>'currencyFieldId'
    UNION SELECT value->>'fieldId' FROM jsonb_array_elements(template->'layout') WHERE value->>'kind' = 'field'
  LOOP
    IF required_field IS NOT NULL
       AND (binding->'fields' @> jsonb_build_array(jsonb_build_object('fieldId',required_field))) IS DISTINCT FROM true
    THEN RETURN false; END IF; END LOOP;
  FOR block, at_block IN SELECT value, n - 1 FROM jsonb_array_elements(template->'layout') WITH ORDINALITY x(value, n)
    WHERE value->>'kind' IN ('table', 'linkedTable', 'worked') ORDER BY n LOOP
    -- What the maker could not see was named to them before the paper was made.
    IF block->>'kind' <> 'table' AND left_out ? at_block::text THEN CONTINUE; END IF;
    IF block->>'kind' = 'worked' THEN
      IF (source #> '{queries,0,worked}' ? (block->>'fieldId')) IS DISTINCT FROM true THEN RETURN false; END IF;
      CONTINUE; END IF;
    FOR part, part_key, part_path IN SELECT x.part, x.key, x.path FROM (
      SELECT 1 AS n, block AS part, at_block::text AS key,
        CASE WHEN block->>'kind' = 'linkedTable' THEN jsonb_build_array(block->'relationId') END AS path
      UNION ALL SELECT 2, block->'lines', at_block || '/lines', jsonb_build_array(block #> '{lines,relationId}', block->'relationId')
        WHERE block ? 'lines' AND NOT left_out ? (at_block || '/lines')) x ORDER BY x.n
    LOOP
      binding := source->'queries'->binding_index;
      IF binding->>'queryId' IS DISTINCT FROM part->>'queryId'
         OR binding->'path' IS DISTINCT FROM part_path
         OR binding->>'parentRelationId' IS DISTINCT FROM coalesce(part_path->>0, part->>'parentRelationId')
      THEN RETURN false; END IF;
      FOR required_field IN
        SELECT part->>'currencyFieldId'
        UNION SELECT value->>'fieldId' FROM jsonb_array_elements(part->'columns')
      LOOP
        IF required_field IS NOT NULL AND NOT (part_path IS NOT NULL AND left_out ? (part_key || '/' || required_field))
          AND (binding->'fields' @> jsonb_build_array(jsonb_build_object('fieldId',required_field))) IS DISTINCT FROM true
        THEN RETURN false; END IF; END LOOP;
      binding_index := binding_index + 1; END LOOP; END LOOP;
  -- After the tables: the records a printed figure was added up from. They
  -- print nothing themselves, so they name no field.
  FOR binding IN SELECT value FROM jsonb_array_elements(source->'queries') WITH ORDINALITY x(value, n) WHERE n > binding_index LOOP
    IF NOT binding ? 'path' OR binding->'fields' IS DISTINCT FROM '[]'::jsonb
      OR NOT source #> '{queries,0}' ? 'worked' THEN RETURN false; END IF; END LOOP;
  FOR binding IN SELECT * FROM jsonb_array_elements(source->'queries') LOOP
    IF NOT platform.document_source_allowed(app, issued_app, storage, binding, scope, entity, record_key, verify_revision)
    THEN RETURN false; END IF; END LOOP;
  brand := source->'companyBrandSource';
  IF scope = 'shared' THEN RETURN brand = 'null'::jsonb; END IF;
  RETURN (brand->>'queryId' = 'northstar.app:query.legal_entity_get'
    AND brand->>'parentRelationId' IS NULL
    AND brand->'fields' @> '[{"fieldId":"northstar.app:field.legal_entity_name"}]'::jsonb
    AND platform.document_source_allowed(app, issued_app, storage, brand, 'shared',
      'northstar.app:entity.legal_entity', scope::uuid, verify_revision)) IS TRUE; END $$;

-- 0127's locks, with the linked records a paper was made from.
CREATE OR REPLACE FUNCTION platform.contact_lock_source_lines(t uuid,e uuid,storage jsonb,source jsonb,co uuid,record_key uuid)
RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE q jsonb; rel jsonb; child jsonb; BEGIN
  -- Linked records first, those furthest from the header before the nearer.
  FOR q IN SELECT value FROM jsonb_array_elements(source->'queries') WHERE value ? 'path'
    ORDER BY jsonb_array_length(value->'path') DESC, value->>'path' LOOP
    -- Whether they still say the same is asked once all are held.
    PERFORM platform.document_path_unchanged(t,e,storage,q,co::text,record_key,true); END LOOP;
  FOR q IN SELECT value FROM jsonb_array_elements(source->'queries') WHERE value ? 'parentRelationId'
    AND NOT value ? 'path' AND value->>'parentRelationId' IS NOT NULL ORDER BY value->>'parentRelationId' LOOP
    SELECT value INTO rel FROM jsonb_array_elements(storage->'relations')
      WHERE value->>'relationId'=q->>'parentRelationId' AND value->>'ownership'='parentScopedChild';
    SELECT value INTO child FROM jsonb_array_elements(storage->'entities')
      WHERE value->>'entityId'=rel->>'sourceEntityId' AND value->>'storageClass'='dedicatedTable';
    IF child IS NULL OR NOT child ? 'legalEntity' THEN RAISE EXCEPTION 'Unavailable decision source' USING ERRCODE='D0404'; END IF;
    EXECUTE format('SELECT count(*) FROM (SELECT 1 FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2
      AND %I=$3 AND %I=$4 ORDER BY %I FOR SHARE) locked',child->>'physicalTableName',
      child #>> '{legalEntity,column}',rel #>> '{relationColumn,physicalName}',child #>> '{recordIdentity,column}')
      USING t,e,co,record_key; END LOOP;
  RETURN; END $$;

-- 0232's guard: a move that waits for a signature reads linked records too.
CREATE OR REPLACE FUNCTION north_star_internal.transition_guard_signature(
  entity text, scope text, record_key uuid, field text
) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  o platform.signature_obligations; source jsonb; storage jsonb; q jsonb; relation jsonb; child jsonb; live jsonb; BEGIN
  IF t IS NULL OR e IS NULL OR scope IS NULL OR NOT pg_input_is_valid(scope, 'uuid') THEN RETURN false; END IF;
  SELECT * INTO o FROM platform.signature_obligations x
    WHERE (x.tenant_id, x.environment_id, x.entity_id, x.record_id, x.field_id) = (t, e, entity, record_key, field)
      AND x.company_id = scope::uuid
    FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  -- Read after the lock: a void made while we waited is seen here.
  IF NOT EXISTS (SELECT FROM platform.signature_outcomes s
      WHERE s.obligation_id = o.obligation_id AND s.pointer_revision = o.pointer_revision AND s.kind = 'signed'
        AND (s.version_id, s.digest) = (o.version_id, o.digest)
        AND o.status = 'complete' AND NOT EXISTS (SELECT FROM platform.signature_outcomes v WHERE v.voids = s.outcome_id))
  THEN RETURN false; END IF;
  SELECT v.generated_source INTO source FROM platform.document_versions v
    WHERE (v.tenant_id, v.environment_id, v.version_id, v.digest, v.owner_scope, v.entity_id, v.record_id) =
      (t, e, o.version_id, o.digest, o.company_id::text, o.entity_id, o.record_id);
  -- A paper that says less than its record can hold nothing to it.
  IF source ? 'leftOut' THEN RETURN false; END IF;
  IF source IS NULL OR source #>> '{queries,0,rows,0,recordId}' IS DISTINCT FROM record_key::text
    OR source #>> '{queries,0,parentRelationId}' IS NOT NULL THEN RETURN false; END IF;
  storage := platform.document_storage(t, e);
  IF platform.document_record_revision(t, e, storage, entity, o.company_id::text, record_key)
    IS DISTINCT FROM (source #>> '{queries,0,rows,0,revision}')::bigint THEN RETURN false; END IF;
  FOR q IN SELECT value FROM jsonb_array_elements(source->'queries') WITH ORDINALITY x(value, n) WHERE n > 1 LOOP
    IF q ? 'path' THEN
      IF NOT platform.document_path_unchanged(t, e, storage, q, o.company_id::text, record_key, false) THEN RETURN false; END IF;
      CONTINUE; END IF;
    SELECT value INTO relation FROM jsonb_array_elements(storage->'relations')
      WHERE value->>'relationId' = q->>'parentRelationId' AND value->>'sourceEntityId' = q->>'entityId'
        AND value->>'targetEntityId' = entity AND value->>'ownership' = 'parentScopedChild';
    SELECT value INTO child FROM jsonb_array_elements(storage->'entities')
      WHERE value->>'entityId' = q->>'entityId' AND value->>'lifecycle' = 'active'
        AND value->>'storageClass' = 'dedicatedTable' AND value ? 'legalEntity';
    IF relation IS NULL OR child IS NULL THEN RETURN false; END IF;
    -- As document_source_allowed (0060) compares them, one past the print limit.
    EXECUTE format('SELECT coalesce(jsonb_agg(jsonb_build_object(''recordId'', id::text, ''revision'', revision) ORDER BY id), ''[]''::jsonb)
      FROM (SELECT %I AS id, %I AS revision FROM north_star_module.%I
        WHERE tenant_id = $1 AND environment_id = $2 AND %I = $3 AND %I IS NULL AND %I = $4 ORDER BY %I LIMIT 101) rows',
      child #>> '{recordIdentity,column}', child #>> '{optimisticRevision,column}', child->>'physicalTableName',
      relation #>> '{relationColumn,physicalName}', child #>> '{archive,archivedAtColumn}',
      child #>> '{legalEntity,column}', child #>> '{recordIdentity,column}')
      INTO live USING t, e, record_key, o.company_id;
    IF live IS DISTINCT FROM (SELECT coalesce(jsonb_agg(value ORDER BY value->>'recordId' COLLATE "C"), '[]'::jsonb)
      FROM jsonb_array_elements(q->'rows')) THEN RETURN false; END IF; END LOOP;
  RETURN true; END $$;

-- The right to show one field to a customer (`customerDisclosePermission`). The
-- stage of a record is no `:field.`; without a name of its own its right was the
-- field's ID, which is already the right to report on it.
CREATE FUNCTION platform.customer_disclose_permission(field text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT replace(replace(field,':derived_state_field.',':permission.customer_disclose_derived_state_field.'),
    ':field.',':permission.customer_disclose_')
$$;
REVOKE ALL ON FUNCTION platform.customer_disclose_permission(text) FROM PUBLIC;

-- 0233's rights of the owner's seat, with that name.
CREATE OR REPLACE FUNCTION north_star_internal.staff_owner_document_grants(definition jsonb)
RETURNS jsonb LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  WITH links AS (
    SELECT link FROM jsonb_array_elements(coalesce(definition->'customerLinks','[]')) link
  ), granted(permission,resource) AS (
    SELECT 'northstar.documents:permission.'||action,'northstar.documents:resource.attachments'
      FROM unnest(ARRAY['view','download','upload','void-signature']) action
    UNION
    SELECT replace(entity->>'entityId',':entity.',':permission.document_attach_'),entity->>'entityId'
      FROM jsonb_array_elements(coalesce(definition->'entities','[]')) entity
     WHERE entity->>'lifecycle'='active'
    UNION
    SELECT 'northstar.contacts:permission.'||action,'northstar.contacts:resource.links'
      FROM unnest(ARRAY['issue','enroll']) action WHERE EXISTS (SELECT FROM links)
    UNION
    SELECT platform.customer_disclose_permission(field),field
      FROM (SELECT 'northstar.app:field.legal_entity_name' WHERE EXISTS (SELECT FROM links)
            UNION
            SELECT disclosed FROM links
             CROSS JOIN LATERAL jsonb_array_elements_text(coalesce(link #> '{purpose,disclosedFieldIds}','[]')) disclosed
           ) AS shown(field)
  )
  SELECT jsonb_agg(jsonb_build_array(permission,resource) ORDER BY permission COLLATE "C",resource COLLATE "C")
    FROM granted
$$;

-- 0116's check of what a customer's link shows, with worked-out figures.
CREATE OR REPLACE FUNCTION platform.contact_version_allowed(g platform.contact_grants,link jsonb) RETURNS boolean
LANGUAGE sql SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS(SELECT FROM platform.document_versions v WHERE
    (v.tenant_id,v.environment_id,v.owner_scope,v.entity_id,v.record_id,v.version_id,v.digest)=
    (g.tenant_id,g.environment_id,g.company_id::text,g.entity_id,g.record_id,g.version_id,g.digest)
    AND (v.scan_policy_version<>'northstar.document-scanner.local-demo/v1' OR
      NOT EXISTS(SELECT FROM north_star_internal.staff_store_mode WHERE mode='pilot'))
    AND v.generated_source IS NOT NULL AND v.generated_source->>'templateId'=link #>> '{purpose,templateId}'
    -- A paper with parts left out is for use inside the company.
    AND NOT v.generated_source ? 'leftOut'
    AND v.generated_source->>'revisionId'=link #>> '{purpose,revisionId}'
    AND link #> '{purpose,includeCompanyName}'='true'::jsonb
    AND platform.document_fields(g.company_id::text,g.entity_id,'download',g.release_id) IS NOT NULL
    AND platform.document_generated_allowed(v.generated_source,v.release_id,g.company_id::text,g.entity_id,g.record_id,false)
    AND NOT EXISTS(SELECT FROM jsonb_array_elements(v.generated_source->'queries') q,
      jsonb_array_elements(q->'fields') f WHERE NOT ((link #> '{purpose,disclosedFieldIds}') ? (f->>'fieldId')))
    AND NOT EXISTS(SELECT FROM jsonb_array_elements((v.generated_source->'queries') ||
      jsonb_build_array(v.generated_source->'companyBrandSource')) q,jsonb_array_elements(q->'fields') f
      WHERE NOT platform.document_granted(g.company_id::text,platform.customer_disclose_permission(f->>'fieldId'),f->>'fieldId'))
    -- A figure the record works out is disclosed as a printed field is.
    AND NOT EXISTS(SELECT FROM jsonb_array_elements_text(coalesce(v.generated_source #> '{queries,0,worked}','[]')) figure
      WHERE NOT ((link #> '{purpose,disclosedFieldIds}') ? figure)
        OR NOT platform.document_granted(g.company_id::text,platform.customer_disclose_permission(figure),figure)))
$$;

-- 0116's list of what can be sent through a link, without those papers.
CREATE OR REPLACE FUNCTION platform.contact_publications(co uuid,entity text,record_key uuid,definition text)
RETURNS TABLE(version_id uuid,file_name text,issued_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT v.version_id,v.file_name,v.created_at FROM platform.document_identity() i
    JOIN platform.document_versions v USING(tenant_id,environment_id),
    jsonb_array_elements(platform.document_app(i.tenant_id,i.environment_id)->'customerLinks') d
    WHERE d->>'definitionId'=definition AND d->>'entityId'=entity
      AND (v.owner_scope,v.record_id,v.entity_id)=(co::text,record_key,entity)
      AND v.generated_source->>'templateId'=d #>> '{purpose,templateId}'
      AND v.generated_source->>'revisionId'=d #>> '{purpose,revisionId}'
      AND NOT v.generated_source ? 'leftOut'
      AND platform.document_fields(co::text,entity,'download') IS NOT NULL
      AND platform.document_granted(co::text,'northstar.contacts:permission.issue','northstar.contacts:resource.links')
      AND platform.document_generated_allowed(v.generated_source,v.release_id,co::text,entity,record_key,false)
    ORDER BY v.created_at DESC,v.version_id LIMIT 20
$$;

-- Whether a newer paper than any that can be sent has parts left out, so that
-- the sender reads why it is not offered. Asked as `contact_publications` is.
CREATE FUNCTION platform.contact_left_out(co uuid,entity text,record_key uuid,definition text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT coalesce((SELECT v.generated_source ? 'leftOut' FROM platform.document_identity() i
    JOIN platform.document_versions v USING(tenant_id,environment_id),
    jsonb_array_elements(platform.document_app(i.tenant_id,i.environment_id)->'customerLinks') d
    WHERE d->>'definitionId'=definition AND d->>'entityId'=entity
      AND (v.owner_scope,v.record_id,v.entity_id)=(co::text,record_key,entity)
      AND v.generated_source->>'templateId'=d #>> '{purpose,templateId}'
      AND v.generated_source->>'revisionId'=d #>> '{purpose,revisionId}'
      AND platform.document_fields(co::text,entity,'view') IS NOT NULL
      AND platform.document_granted(co::text,'northstar.contacts:permission.issue','northstar.contacts:resource.links')
    ORDER BY v.created_at DESC,v.version_id LIMIT 1),false)
$$;
REVOKE ALL ON FUNCTION platform.contact_left_out(uuid,text,uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.contact_left_out(uuid,text,uuid,text) TO north_star_runtime;

-- Of a paper that shows linked records or worked-out figures: which lists,
-- fields and figures, no value and no record. The service asks the page's own
-- rules about them before it opens the paper for a person. NULL for every other
-- file, and for one that the person may not open anyway.
CREATE FUNCTION platform.document_paper_shows(scope text,entity text,record_key uuid,version uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT jsonb_agg(jsonb_strip_nulls(jsonb_build_object('queryId',q->'queryId','path',q->'path','worked',q->'worked',
      'fieldIds',coalesce((SELECT jsonb_agg(f->'fieldId') FROM jsonb_array_elements(q->'fields') f),'[]')
        || coalesce(q->'compare','[]'))) ORDER BY n)
    FROM platform.document_identity() i JOIN platform.document_versions v USING(tenant_id,environment_id),
    jsonb_array_elements(v.generated_source->'queries') WITH ORDINALITY x(q,n)
    WHERE (v.owner_scope,v.entity_id,v.record_id,v.version_id)=(scope,entity,record_key,version)
      AND platform.document_fields(scope,entity,'view') IS NOT NULL
      AND (v.generated_source ? 'leftOut' OR v.generated_source->'queries' @? '$[*] ? (exists(@.path) || exists(@.worked))')
$$;
REVOKE ALL ON FUNCTION platform.document_paper_shows(text,text,uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.document_paper_shows(text,text,uuid,uuid) TO north_star_runtime;

-- 0316's list of what stays closed in the real sign-in, with the two blocks
-- (STAFF_PARTS_CLOSED holds the same). CREATE OR REPLACE keeps the grants.
CREATE OR REPLACE FUNCTION north_star_internal.staff_member_closed_part(member jsonb) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS (SELECT FROM (VALUES
      ('addDocumentTemplateRevision','$.**.retireCustomerLinks'),
      ('retireDocumentTemplate','$.**.retireCustomerLinks'),
      ('addDocumentField','$.**.type ? (@ == "signature")'),
      ('guardMove','$.**.kind ? (@ == "signed")'),
      ('addUploadCategory','$.**.visibility ? (@ == "customer")'),
      ('addLink','$.**.recipientScope'),
      ('addPopupActionRevision','$.**.kind ? (@ == "workflowStart")'),
      ('declareDocumentGeneration','$.**.taxCode'),
      ('declareDocumentGeneration','$.**.perLinked'),
      ('declareDocumentGeneration','$.**.share'),
      ('declareDocumentGeneration','$.**.kind ? (@ == "unusedTime")'),
      ('bindRatePlan','$.**.taxCode'),
      ('addRatePlanVersion','$.**.taxCode'),
      ('requireApproval','$.**.argumentFields'),
      ('requireApproval','$.**.changes'),
      ('requireApproval','$.**.whileIn'),
      -- Q3, until its own review.
      ('addRecordType','$.**.pricedLines'),
      ('declareLifecycle','$.**.receiveStock'),
      ('declareLifecycle','$.**.sendStockBack'),
      ('declareLifecycle','$.**.progress'),
      ('extendLifecycle','$.**.stock'),
      ('extendLifecycle','$.**.cancels'),
      -- WAITING-STOCK-1: lines that get free stock with nobody pressing.
      ('extendLifecycle','$.**.waitsFrom'),
      ('addLinkedStep','$.**.madeBy'),
      ('declareLineStock','$.**.beforeApproval'),
      ('declarePreparedBills','$.**.prepare'),
      ('addRatePlanVersion','$.**.prepared'),
      ('addRatePlanVersion','$.**.pricedBy'),
      ('addRatePlanVersion','$.**.gaps'),
      ('bindRatePlan','$.**.pricedBy'),
      ('bindRatePlan','$.**.gaps'),
      ('guardMove','$.**.kind ? (@ == "creditLimit")'),
      -- PAPERS-LINKED-1: what stands on linked records, printed.
      ('addDocumentTemplateRevision','$.**.kind ? (@ == "linkedTable")'),
      ('addDocumentTemplateRevision','$.**.kind ? (@ == "worked")'),
      ('addReportRevision','$.**.kind ? (@ == "chart")'),
      ('addMeasureRevision','$.**.kind ? (@ == "chart")'),
      ('addBookingSlotTasks','$.**.corrections'),
      ('addBookingSlotTasks','$.**.dates'),
      ('saveListView','$.**.link'),
      ('addDerivedValue','$.**.kind ? (@ == "made")')
    ) closed(kind,part) WHERE closed.kind=member->>'kind' AND jsonb_path_exists(member,closed.part::jsonpath))
$$;
