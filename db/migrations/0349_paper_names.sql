-- PAPER-NAMES-1: a paper may print fields of the records its record, or a line,
-- links to. Which records and fields those are stands in `linkedNames` of its
-- source. They decide who may open the paper and what a customer link must
-- name. They are never compared with those records again: a paper holds what
-- stood there when it was made. No new role or permission.

-- Whether this person may see something of the records of a list, as a design
-- names it, asked as the gateway asks it. One company's records: by the right
-- to read them, held in that company. Records every company shares: by that
-- right held in every company, by the tick of a role that shows such a record
-- (`sharedRecordPermissionId`), or, for the types that have a shared name
-- (`SHARED_NAME_FIELDS`), by a role of this company that holds the right and
-- the names mark (0240). How much of a record, the gateway says, field by field.
CREATE FUNCTION platform.document_names_right(app jsonb, list text, scope text)
RETURNS boolean LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT FROM jsonb_array_elements(app->'queries') q JOIN jsonb_array_elements(app->'permissions') p
      ON p->>'permissionId' = q #>> '{permission,targetId}'
    WHERE q->>'queryId' = list AND CASE WHEN coalesce(q->'legalEntityScope', 'null'::jsonb) <> 'null'::jsonb
      THEN platform.document_granted(scope, p->>'permissionId', p #>> '{resource,targetId}')
      ELSE platform.document_granted('shared', p->>'permissionId', p #>> '{resource,targetId}')
        OR platform.document_granted(scope, 'northstar.roles:permission.sees_' || split_part(p #>> '{resource,targetId}', ':entity.', 2),
          p #>> '{resource,targetId}')
        OR (split_part(p #>> '{resource,targetId}', ':entity.', 2) IN ('item','item_alias','location','party','price_list','tax_code')
          AND EXISTS (SELECT FROM platform.document_identity() i
            JOIN platform.current_policy_memberships m USING (tenant_id, environment_id, principal_id)
            JOIN platform.current_policy_roles r USING (tenant_id, environment_id, role_id)
            JOIN platform.current_policy_permission_grants g USING (tenant_id, environment_id, role_id)
            JOIN platform.current_policy_permission_grants mark USING (tenant_id, environment_id, role_id)
            WHERE m.revoked_at IS NULL AND r.revoked_at IS NULL AND g.revoked_at IS NULL AND mark.revoked_at IS NULL
              AND m.legal_entity_id::text = scope
              AND g.permission_id = p->>'permissionId' AND g.resource_id = p #>> '{resource,targetId}'
              AND mark.permission_id = 'northstar.runtime:permission.shared_names_read'
              AND mark.resource_id = 'northstar.runtime:scope.shared-names')) END)
$$;
REVOKE ALL ON FUNCTION platform.document_names_right(jsonb,text,text) FROM PUBLIC;

-- Whether this person may read one list of linked records, with these fields.
-- Made, the design of today must say all of it. Opened later, the design it was
-- made with names the list, so that a list taken away since closes no old
-- paper; a field that is kept closer today still does. Where some role saw only
-- a part of those records, and nothing is left to ask it by, it stays closed.
CREATE FUNCTION platform.document_names_allowed(app jsonb, issued_app jsonb, one jsonb, scope text, making boolean)
RETURNS boolean LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE q jsonb; issued jsonb; field jsonb; now_field jsonb; BEGIN
  SELECT value INTO q FROM jsonb_array_elements(app->'queries')
    WHERE value->>'queryId' = one->>'queryId' AND value->>'lifecycle' = 'active';
  SELECT value INTO issued FROM jsonb_array_elements(issued_app->'queries') WHERE value->>'queryId' = one->>'queryId';
  IF issued IS NULL OR issued #>> '{sourceEntity,targetId}' IS DISTINCT FROM one->>'entityId'
    OR issued->>'lifecycle' IS DISTINCT FROM 'active' OR issued->>'tier' IS DISTINCT FROM 'q0'
    OR issued->>'queryType' IS DISTINCT FROM 'list' OR issued ? 'readModel'
    -- One company's record stands only on a paper of that company.
    OR (coalesce(issued->'legalEntityScope', 'null'::jsonb) <> 'null'::jsonb) IS DISTINCT FROM (one->>'companyId' IS NOT NULL)
    OR (one->>'companyId' IS NOT NULL AND one->>'companyId' IS DISTINCT FROM scope)
    OR (making AND (q - 'selections') IS DISTINCT FROM (issued - 'selections'))
    OR NOT platform.document_names_right(CASE WHEN q IS NULL THEN issued_app ELSE app END, one->>'queryId', scope)
    OR (q IS NULL AND EXISTS (SELECT FROM jsonb_array_elements(coalesce(issued_app->'roleReads', '[]'::jsonb)) role_read
      WHERE role_read->>'entityId' = one->>'entityId'))
    OR jsonb_typeof(one->'fields') IS DISTINCT FROM 'array' OR jsonb_typeof(one->'recordIds') IS DISTINCT FROM 'array'
    OR jsonb_array_length(one->'recordIds') > 300
  THEN RETURN false; END IF;
  FOR field IN SELECT value FROM jsonb_array_elements(one->'fields') LOOP
    SELECT value INTO now_field FROM jsonb_array_elements(app->'fields')
      WHERE value->>'fieldId' = field->>'fieldId' AND value->>'lifecycle' = 'active';
    IF now_field IS NULL AND NOT making THEN CONTINUE; END IF;
    IF (now_field #>> '{entity,targetId}' = one->>'entityId' AND now_field->>'classification' IN ('public','internal')
      AND (NOT making OR (now_field->>'classification' = field->>'classification' AND now_field #>> '{fieldType,kind}' = field->>'fieldKind'
        AND EXISTS (SELECT FROM jsonb_array_elements(q->'selections') selection
          WHERE selection #>> '{field,targetId}' = field->>'fieldId')))) IS DISTINCT FROM true
    THEN RETURN false; END IF; END LOOP;
  RETURN true; END $$;
REVOKE ALL ON FUNCTION platform.document_names_allowed(jsonb,jsonb,jsonb,text,boolean) FROM PUBLIC;

-- Whether the source of a paper accounts for one place that its design prints
-- through `via`: named to its maker as left out, or kept with each of its links.
CREATE FUNCTION platform.document_names_place(source jsonb, at_part text, from_query text, place jsonb, place_key text)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(source->'leftOut', '[]'::jsonb) ? (place_key || '/' ||
      (SELECT string_agg(link->>'relationId', '>' ORDER BY n) FROM jsonb_array_elements(place->'via') WITH ORDINALITY x(link, n))
      || '>' || (place->>'fieldId'))
    OR NOT EXISTS (SELECT FROM jsonb_array_elements(place->'via') WITH ORDINALITY hop(link, n) WHERE NOT EXISTS (
      SELECT FROM jsonb_array_elements(coalesce(source->'linkedNames', '[]'::jsonb)) one
      WHERE one->>'at' = at_part AND one->>'from' = from_query AND one->>'queryId' = link->>'queryId'
        AND one->'path' = (SELECT jsonb_agg(l->'relationId' ORDER BY m) FROM jsonb_array_elements(place->'via') WITH ORDINALITY y(l, m) WHERE m <= n)
        AND (n < jsonb_array_length(place->'via')
          OR one->'fields' @> jsonb_build_array(jsonb_build_object('fieldId', place->'fieldId')))))
$$;
REVOKE ALL ON FUNCTION platform.document_names_place(jsonb,text,text,jsonb,text) FROM PUBLIC;

-- Where in the order of all changes a record was issued: the change document of
-- the Issue that drew its number. Null for a record that drew none, and 0 for
-- one whose Issue left no such document: its day cannot be told then.
CREATE FUNCTION platform.document_issued_order(scope text, entity text, record_key uuid)
RETURNS bigint LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE WHEN count(*) > 0 THEN coalesce(min(d.stored_order), 0) END FROM platform.document_identity() i
    JOIN platform.open_item_issued_numbers n USING (tenant_id, environment_id)
    LEFT JOIN platform.trust_business_change_documents d USING (tenant_id, environment_id, invocation_id)
    WHERE n.legal_entity_id::text = scope AND n.record_id = record_key
      AND platform.document_fields(scope, entity, 'view') IS NOT NULL
$$;
REVOKE ALL ON FUNCTION platform.document_issued_order(text,text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.document_issued_order(text,text,uuid) TO north_star_runtime;

-- 0324's check of one source: a record may have 300 lines of its own, as many as
-- may stand under linked records.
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
     OR jsonb_array_length(source->'rows') > 300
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
        ORDER BY %I LIMIT 301 FOR SHARE) live',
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

-- 0324's guard of a move that waits for a signature, with as many lines.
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
        WHERE tenant_id = $1 AND environment_id = $2 AND %I = $3 AND %I IS NULL AND %I = $4 ORDER BY %I LIMIT 301) rows',
      child #>> '{recordIdentity,column}', child #>> '{optimisticRevision,column}', child->>'physicalTableName',
      relation #>> '{relationColumn,physicalName}', child #>> '{archive,archivedAtColumn}',
      child #>> '{legalEntity,column}', child #>> '{recordIdentity,column}')
      INTO live USING t, e, record_key, o.company_id;
    IF live IS DISTINCT FROM (SELECT coalesce(jsonb_agg(value ORDER BY value->>'recordId' COLLATE "C"), '[]'::jsonb)
      FROM jsonb_array_elements(q->'rows')) THEN RETURN false; END IF; END LOOP;
  RETURN true; END $$;

-- 0301's question whether a person may read all a paper was made from: who may
-- not is told neither the paper's name nor who signed it, or when.
CREATE OR REPLACE FUNCTION north_star_internal.document_sources_held(t uuid,e uuid,source jsonb,issued uuid,co uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT source IS NULL OR (coalesce((
    SELECT count(*)>0 AND bool_and(EXISTS (
        SELECT FROM jsonb_array_elements(app->'queries') q JOIN jsonb_array_elements(app->'permissions') p
          ON p->>'permissionId'=q #>> '{permission,targetId}'
         WHERE q->>'queryId'=one->>'queryId'
           AND platform.document_granted(CASE WHEN one->>'companyId' IS NULL THEN 'shared' ELSE co::text END,
             p->>'permissionId',p #>> '{resource,targetId}')))
      FROM (SELECT platform.document_app(t,e,issued) AS app OFFSET 0) made
      CROSS JOIN jsonb_array_elements(coalesce(source->'queries','[]'::jsonb)
        || CASE WHEN jsonb_typeof(source->'companyBrandSource')='object' THEN jsonb_build_array(source->'companyBrandSource') ELSE '[]'::jsonb END) one),false)
    -- PAPER-NAMES-1: and the type of every record whose field stands on it.
    AND NOT EXISTS (SELECT FROM (SELECT platform.document_app(t,e,issued) AS app OFFSET 0) made
      CROSS JOIN jsonb_array_elements(coalesce(source->'linkedNames','[]'::jsonb)) one
      WHERE NOT platform.document_names_right(made.app,one->>'queryId',co::text)))
$$;

-- The signature places of a record that hold a paper, or an earlier signature,
-- that `signature_record_lines` (0301) does not tell this person of. The place
-- alone: a page then never says that nobody signed.
CREATE FUNCTION platform.signature_places_kept_back(co uuid, entity text, record_key uuid)
RETURNS text[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(array_agg(DISTINCT o.field_id), '{}') FROM platform.document_identity() i
    JOIN platform.signature_obligations o USING (tenant_id, environment_id)
    WHERE (o.company_id, o.entity_id, o.record_id) = (co, entity, record_key)
      AND platform.document_granted(co::text, 'northstar.documents:permission.view', 'northstar.documents:resource.attachments')
      AND platform.document_fields(co::text, entity, 'view') IS NOT NULL
      AND EXISTS (SELECT FROM platform.document_versions v
        WHERE (v.tenant_id, v.environment_id) = (o.tenant_id, o.environment_id)
          AND (v.version_id = o.version_id OR v.version_id IN (SELECT x.version_id FROM platform.signature_outcomes x WHERE x.obligation_id = o.obligation_id))
          AND NOT north_star_internal.document_sources_held(v.tenant_id, v.environment_id, v.generated_source, v.release_id, co))
$$;
REVOKE ALL ON FUNCTION platform.signature_places_kept_back(uuid,text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.signature_places_kept_back(uuid,text,uuid) TO north_star_runtime;

-- 0324's check of a whole paper, with those places.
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
    UNION SELECT value->>'fieldId' FROM jsonb_array_elements(template->'layout') WHERE value->>'kind' = 'field' AND NOT value ? 'via'
  LOOP
    IF required_field IS NOT NULL
       AND (binding->'fields' @> jsonb_build_array(jsonb_build_object('fieldId',required_field))) IS DISTINCT FROM true
    THEN RETURN false; END IF; END LOOP;
  -- PAPER-NAMES-1: a field of a linked record, by the links it was read through.
  FOR block, at_block IN SELECT value, n - 1 FROM jsonb_array_elements(template->'layout') WITH ORDINALITY x(value, n)
    WHERE value->>'kind' = 'field' AND value ? 'via' LOOP
    IF platform.document_names_place(source, 'header', template->>'headerQueryId', block, at_block::text) IS DISTINCT FROM true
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
        UNION SELECT value->>'fieldId' FROM jsonb_array_elements(part->'columns') WHERE NOT value ? 'via'
      LOOP
        IF required_field IS NOT NULL AND NOT (part_path IS NOT NULL AND left_out ? (part_key || '/' || required_field))
          AND (binding->'fields' @> jsonb_build_array(jsonb_build_object('fieldId',required_field))) IS DISTINCT FROM true
        THEN RETURN false; END IF; END LOOP;
      IF EXISTS (SELECT FROM jsonb_array_elements(part->'columns') place WHERE place ? 'via'
        AND platform.document_names_place(source, part_key, part->>'queryId', place, part_key) IS DISTINCT FROM true)
      THEN RETURN false; END IF;
      binding_index := binding_index + 1; END LOOP; END LOOP;
  -- After the tables: the records a printed figure was added up from. They
  -- print nothing themselves, so they name no field.
  FOR binding IN SELECT value FROM jsonb_array_elements(source->'queries') WITH ORDINALITY x(value, n) WHERE n > binding_index LOOP
    IF NOT binding ? 'path' OR binding->'fields' IS DISTINCT FROM '[]'::jsonb
      OR NOT source #> '{queries,0}' ? 'worked' THEN RETURN false; END IF; END LOOP;
  FOR binding IN SELECT * FROM jsonb_array_elements(source->'queries') LOOP
    IF NOT platform.document_source_allowed(app, issued_app, storage, binding, scope, entity, record_key, verify_revision)
    THEN RETURN false; END IF; END LOOP;
  IF source ? 'linkedNames' AND (jsonb_typeof(source->'linkedNames') IS DISTINCT FROM 'array' OR EXISTS (
    SELECT FROM jsonb_array_elements(source->'linkedNames') one
    WHERE platform.document_names_allowed(app, issued_app, one, scope, verify_revision) IS DISTINCT FROM true)) THEN RETURN false; END IF;
  brand := source->'companyBrandSource';
  IF scope = 'shared' THEN RETURN brand = 'null'::jsonb; END IF;
  RETURN (brand->>'queryId' = 'northstar.app:query.legal_entity_get'
    AND brand->>'parentRelationId' IS NULL
    AND brand->'fields' @> '[{"fieldId":"northstar.app:field.legal_entity_name"}]'::jsonb
    AND platform.document_source_allowed(app, issued_app, storage, brand, 'shared',
      'northstar.app:entity.legal_entity', scope::uuid, verify_revision)) IS TRUE; END $$;

-- 0324's check of what a customer's link shows: those fields are named and granted too.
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
    AND NOT EXISTS(SELECT FROM jsonb_array_elements((v.generated_source->'queries') || coalesce(v.generated_source->'linkedNames','[]')) q,
      jsonb_array_elements(q->'fields') f WHERE NOT ((link #> '{purpose,disclosedFieldIds}') ? (f->>'fieldId')))
    AND NOT EXISTS(SELECT FROM jsonb_array_elements((v.generated_source->'queries') ||
      coalesce(v.generated_source->'linkedNames','[]') || jsonb_build_array(v.generated_source->'companyBrandSource')) q,jsonb_array_elements(q->'fields') f
      WHERE NOT platform.document_granted(g.company_id::text,platform.customer_disclose_permission(f->>'fieldId'),f->>'fieldId'))
    -- A figure the record works out is disclosed as a printed field is.
    AND NOT EXISTS(SELECT FROM jsonb_array_elements_text(coalesce(v.generated_source #> '{queries,0,worked}','[]')) figure
      WHERE NOT ((link #> '{purpose,disclosedFieldIds}') ? figure)
        OR NOT platform.document_granted(g.company_id::text,platform.customer_disclose_permission(figure),figure)))
$$;

-- 0324's list of what a kept paper shows, with those records.
CREATE OR REPLACE FUNCTION platform.document_paper_shows(scope text,entity text,record_key uuid,version uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT jsonb_agg(jsonb_strip_nulls(jsonb_build_object('queryId',q->'queryId','path',q->'path','worked',q->'worked',
      'from',q->'from','recordIds',q->'recordIds',
      'fieldIds',coalesce((SELECT jsonb_agg(f->'fieldId') FROM jsonb_array_elements(q->'fields') f),'[]')
        || coalesce(q->'compare','[]'))) ORDER BY n)
    FROM platform.document_identity() i JOIN platform.document_versions v USING(tenant_id,environment_id),
    jsonb_array_elements((v.generated_source->'queries') || coalesce(v.generated_source->'linkedNames','[]')) WITH ORDINALITY x(q,n)
    WHERE (v.owner_scope,v.entity_id,v.record_id,v.version_id)=(scope,entity,record_key,version)
      AND platform.document_fields(scope,entity,'view') IS NOT NULL
      AND (v.generated_source ?| ARRAY['leftOut','linkedNames'] OR v.generated_source->'queries' @? '$[*] ? (exists(@.path) || exists(@.worked))')
$$;

-- 0348's list of what stays closed in the real sign-in (STAFF_PARTS_CLOSED
-- holds the same). CREATE OR REPLACE keeps the grants.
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
      -- RECORD-FOLLOWS-2: two buttons told apart by a choice; dates copied with their time.
      ('declareDocumentGeneration','$.**.mark'),
      ('declareDocumentGeneration','$.**.moments'),
      -- SMALL-GAPS-275: what is still to bill, on one list; a number an action gives.
      ('declareDocumentGeneration','$.**.kind ? (@ == "ready")'),
      ('declareNumbering','$.**.onMoves'),
      -- START-UNDO-1: one yes that calls off all that a press made.
      ('declareDocumentGeneration','$.**.kind ? (@ == "takeBack")'),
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
      ('addRatePlanVersion','$.**.within'),
      ('addRatePlanVersion','$.**.rhythm'),
      ('addRatePlanVersion','$.**.closingDay'),
      ('bindRatePlan','$.**.pricedBy'),
      ('bindRatePlan','$.**.gaps'),
      ('bindRatePlan','$.**.within'),
      ('bindRatePlan','$.**.rhythm'),
      ('guardMove','$.**.kind ? (@ == "creditLimit")'),
      -- SMALL-GAPS-275: whom and what a record is agreed for.
      ('guardMove','$.**.kind ? (@ == "linkedActive")'),
      ('guardMove','$.**.kind ? (@ == "linksAgree")'),
      -- JOB-GAPS-276: what an action needs on the record, and the amounts a fill copies.
      ('guardMove','$.**.kind ? (@ == "hasLine")'),
      ('guardMove','$.**.kind ? (@ == "numberGiven")'),
      ('guardMove','$.**.kind ? (@ == "filesGiven")'),
      ('declareLineFill','$.**.amounts'),
      -- SELL-HOME-1: what may be sold or written off, and how its stock leaves.
      ('guardMove','$.**.nobodyHas'),
      ('guardMove','$.**.stockLeaves'),
      -- PAPERS-LINKED-1: what stands on linked records, printed.
      ('addDocumentTemplateRevision','$.**.kind ? (@ == "linkedTable")'),
      ('addDocumentTemplateRevision','$.**.kind ? (@ == "worked")'),
      -- PAPER-NAMES-1: a field of a linked record, printed.
      ('addDocumentTemplateRevision','$.**.via'),
      ('addReportRevision','$.**.kind ? (@ == "chart")'),
      ('addMeasureRevision','$.**.kind ? (@ == "chart")'),
      ('addBookingSlotTasks','$.**.corrections'),
      ('addBookingSlotTasks','$.**.dates'),
      -- EXCHANGE-ASKS-1: what an exchange asks, and the record it is written down as.
      ('addBookingSlotTasks','$.**.asks'),
      ('addBookingSlotTasks','$.**.placeChanges'),
      ('saveListView','$.**.link'),
      ('addDerivedValue','$.**.kind ? (@ == "made")'),
      -- BILL-PRICE-1: a bill at another price than its goods came in at.
      ('declareStockCosts','$.**.billPrice'),
      -- BATCH-276: a credit that lowers the account each of its lines was billed to.
      ('declareOpenItem','$.**.eachAccount'),
      -- PARTS-BY-SECTION-1: an action that waits for the record a line stands on.
      ('guardMove','$.**.throughLines'),
      -- LOST-UNIT-2: a loss, and what an action does on the day, on another record and back.
      ('addBookingSlotTasks','$.**.losses'),
      ('extendLifecycle','$.**.asks'),
      ('extendLifecycle','$.**.right'),
      ('addLinkedStep','$.**.booked'),
      ('addLinkedStep','$.**.onDay'),
      ('addLinkedStep','$.**.addLine'),
      ('addLinkedStep','$.**.whenNothing'),
      ('addLinkedStep','$.**.undoes'),
      ('addLinkedStep','$.**.above')
    ) closed(kind,part) WHERE closed.kind=member->>'kind' AND jsonb_path_exists(member,closed.part::jsonpath))
$$;
