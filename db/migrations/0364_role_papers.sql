-- ROLE-PDF-1: one more tick on a role, `makePapers`: it may make and open papers
-- (PDF) of the records it reads whole. The owner's yes of 2026-12-26, off until
-- the company ticks it. It is one right for each record type the same role reads.
-- It gives the name of the company as a paper prints it, and the making, opening
-- and download of a paper whose every source the person may read. Signed papers,
-- links to customers, emails, statements and added files ask what they asked
-- before. No table, and nobody's rights change without the tick.


-- 0301's grants of the ticks, with the one for papers (`roleChoiceGrants`, role-choices.ts, is the twin).
CREATE OR REPLACE FUNCTION north_star_internal.staff_choice_grants(definition jsonb,role jsonb) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
  WITH ticks AS (
    SELECT coalesce(role->'choices','[]'::jsonb) AS t
     WHERE jsonb_typeof(role->'applicationPermissions')='array' AND jsonb_typeof(role->'choices')='array'
  ), active AS (
    SELECT n->>'entityId' AS id FROM jsonb_array_elements(coalesce(definition->'entities','[]')) n
     WHERE n->>'lifecycle' IS DISTINCT FROM 'retired'
  ), read AS (
    SELECT DISTINCT p #>> '{resource,targetId}' AS id FROM jsonb_array_elements(coalesce(definition->'permissions','[]')) p
      JOIN active ON active.id=p #>> '{resource,targetId}'
     WHERE p->>'action'='read' AND p->>'lifecycle' IS DISTINCT FROM 'retired'
       AND role->'applicationPermissions' ? (p->>'permissionId')
  ), opened AS (
    SELECT id,north_star_internal.staff_record_mark(id) AS mark FROM active CROSS JOIN ticks
     WHERE t ? north_star_internal.staff_record_tick(id)
  ), pairs(permission,resource) AS (
    SELECT mark,id FROM opened
    UNION SELECT 'northstar.roles:permission.stock_cost_unseen','northstar.roles:scope.stock-cost' FROM ticks WHERE t ? 'takeStock'
    UNION SELECT 'northstar.documents:permission.'||action,'northstar.documents:resource.attachments'
      FROM ticks CROSS JOIN (VALUES ('openFiles','view'),('openFiles','download'),('addFiles','upload')) d(tick,action) WHERE t ? tick
    UNION SELECT replace(read.id,':entity.',':permission.document_attach_'),read.id FROM read CROSS JOIN ticks WHERE t ? 'addFiles'
    UNION SELECT replace(read.id,':entity.',':permission.document_paper_'),read.id FROM read CROSS JOIN ticks WHERE t ? 'makePapers'
    UNION SELECT g.permission,g.resource FROM ticks CROSS JOIN LATERAL north_star_internal.staff_report_grants(definition,
        ARRAY(SELECT id FROM read UNION SELECT id FROM opened),
        ARRAY(SELECT split_part(id,':entity.',1)||':field.'||field FROM opened CROSS JOIN unnest(ARRAY[
          'party_number','party_name','party_contact_summary','party_default_currency','party_payment_terms',
          'party_default_salesperson_party_id','party_default_ship_to_address_id','party_default_tax_code_id',
          'party_credit_limit','party_credit_hold','party_address_label','party_address_recipient',
          'party_address_street','party_address_city','party_address_region','party_address_postal_code',
          'party_address_country','party_role_kind','party_role_status','item_sku','item_name','item_description',
          'item_base_unit','item_price_cad','item_price_usd','item_price_eur','item_reorder_point','item_reorder_up_to',
          'item_preferred_location_id','item_lead_time_days','item_preferred_supplier_id','item_inventory_policy',
          'item_tracking','item_reorder_rule','item_alias_value','item_alias_kind','location_code','location_name',
          'location_type','location_status','location_status_reason','location_status_changed_at']) field
          WHERE field LIKE split_part(id,':entity.',2)||'\_%'),false) g WHERE t ? 'reportFigures'
      -- Of a type opened by a tick alone, only the fields the tick shows.
      AND (g.resource NOT LIKE '%:field.%' OR EXISTS (SELECT FROM jsonb_array_elements(coalesce(definition->'fields','[]')) f
          JOIN read ON read.id=f #>> '{entity,targetId}' WHERE f->>'fieldId'=g.resource)
        OR split_part(g.resource,':field.',2)=ANY(ARRAY[
          'party_number','party_name','party_contact_summary','party_default_currency','party_payment_terms',
          'party_default_salesperson_party_id','party_default_ship_to_address_id','party_default_tax_code_id',
          'party_credit_limit','party_credit_hold','party_address_label','party_address_recipient',
          'party_address_street','party_address_city','party_address_region','party_address_postal_code',
          'party_address_country','party_role_kind','party_role_status','item_sku','item_name','item_description',
          'item_base_unit','item_price_cad','item_price_usd','item_price_eur','item_reorder_point','item_reorder_up_to',
          'item_preferred_location_id','item_lead_time_days','item_preferred_supplier_id','item_inventory_policy',
          'item_tracking','item_reorder_rule','item_alias_value','item_alias_kind','location_code','location_name',
          'location_type','location_status','location_status_reason','location_status_changed_at']))
  )
  SELECT coalesce(jsonb_agg(jsonb_build_array(permission,resource) ORDER BY permission COLLATE "C",resource COLLATE "C"),'[]'::jsonb) FROM pairs
$$;

-- 0352's list of the parts that wait for a yes of their own where people sign in.
CREATE OR REPLACE FUNCTION north_star_internal.staff_part_waits(t uuid,e uuid,change jsonb) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS (SELECT FROM (SELECT jsonb_path_exists(change,'$.**.gathers')
        OR jsonb_path_exists(change,'$.**.ownLine') AS makes) held
    CROSS JOIN LATERAL (VALUES ('finishedGoods',held.makes),
      ('goodsBack',NOT held.makes AND jsonb_path_exists(change,'$.**.sendStockBack')),
      ('approvalStock',jsonb_path_exists(change,'$.patches[*] ? (@.kind == "extendLifecycle").stock')),
      ('pricedBy',jsonb_path_exists(change,'$.**.pricedBy')),
      ('fillGaps',jsonb_path_exists(change,'$.**.gaps')),
      ('approvalAmount',jsonb_path_exists(change,'$.** ? (@.kind == "requireApproval").steps')),
      ('directDelivery',jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareLineStock").direct')),
      ('roleChoices',jsonb_path_exists(change,'$.role.choices')),
      -- ROLE-PDF-1: waits for its own yes, also where the other ticks are open.
      ('rolePapers',jsonb_path_exists(change,'$.role.choices[*] ? (@ == "makePapers")'))) part(name,stands)
    WHERE part.stands AND part.name<>ALL(north_star_internal.staff_open_change_kinds(t,e)))
    -- Parts of kinds the forms use that no form writes (0277, 0283): one press
    -- for each linked record, shares, a credit for unused time, time that is not
    -- charged; BATCH-268: booked hours that change, a hand-over or return put right, a rule that
    -- prepares its own drafts. No name opens them inside a set. CLOCK-FIX-1: nor a credit for
    -- corrected time, which only "Correct time" writes. SMALL-GAPS-275: nor the list of what is
    -- ready to bill. START-UNDO-1: nor a button that undoes a press.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareDocumentGeneration").**
      ? (exists(@.perLinked) || exists(@.share) || exists(@.mark) || exists(@.moments)
        || @.kind == "unusedTime" || @.kind == "correctedTime"
        || @.kind == "ready" || @.kind == "takeBack" || @.kind == "condition"
        || @.kind == "moveLines" || @.kind == "rules")')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "addBookingSlotTasks").**
      ? (exists(@.downTime) || exists(@.chargeStop) || exists(@.corrections) || exists(@.dates)
        || exists(@.asks) || exists(@.placeChanges) || exists(@.losses) || exists(@.byKind) || exists(@.moments))')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "addRatePlanVersion").**.prepared')
    -- SEVERAL-UNITS-1: a price on a line, billed with its record.
    OR jsonb_path_exists(change,'$.patches[*]
      ? (@.kind == "bindRatePlan" || @.kind == "addRatePlanVersion").**.within')
    -- RHYTHM-CUSTOMER-1: how often is billed as the customer or the record says,
    -- and a month that ends with a day of its own.
    OR jsonb_path_exists(change,'$.patches[*]
      ? (@.kind == "bindRatePlan" || @.kind == "addRatePlanVersion").**.rhythm')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "addRatePlanVersion").**.closingDay')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareOpenItemPosting").spreadCosts')
    -- BATCH-272: nor income booked over months.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareOpenItemPosting").recognizeOverTime')
    -- BATCH-276: nor a credit line by line of a supplier's bill, or of an invoice whose lines choose their account.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareOpenItem").creditsLines.eachAccount')
    -- LINK-DAYS-1: a customer link that stays open for days.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareCustomerLink" && @.maximumLifetimeHours > 24)')
$$;

-- 0060's question what a person may do with the files of a record (named so in 0130).
CREATE OR REPLACE FUNCTION platform.document_module_fields_declared(scope text, entity text, action text, active_release uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  WITH definition AS MATERIALIZED (
    SELECT convert_from(revision.desired_state, 'UTF8')::jsonb AS app,
      (SELECT convert_from(blob.canonical_bytes, 'UTF8')::jsonb
       FROM platform.tenant_release_projection_links projection
       JOIN platform.tenant_release_chunk_links chunk USING (tenant_id, environment_id, release_id, projection_instance_id)
       JOIN platform.release_artifact_blobs blob ON blob.content_hash = chunk.chunk_hash
         AND blob.artifact_kind = 'projectionChunk'
       WHERE (projection.tenant_id, projection.environment_id, projection.release_id) =
         (ptr.tenant_id, ptr.environment_id, ptr.release_id)
         AND projection.projection_family_id = 'northstar.compiler:projection-family.documents') AS documents
    FROM platform.document_identity() i
    JOIN platform.active_release_pointers ptr USING (tenant_id, environment_id)
    JOIN platform.tenant_releases r USING (tenant_id, environment_id, release_id)
    JOIN platform.app_package_revisions revision ON revision.tenant_id = r.tenant_id
      AND revision.revision_id = r.app_package_revision_id
    WHERE active_release IS NULL OR ptr.release_id = active_release
  )
  SELECT jsonb_build_object(
    'fields', coalesce((SELECT jsonb_agg(f) FROM jsonb_array_elements(documents->'fields') f
                        WHERE f->>'entityId' = entity), '[]'::jsonb),
    'categories', coalesce((SELECT jsonb_agg(c) FROM jsonb_array_elements(documents->'categories') c
                            WHERE c->>'entityId' = entity), '[]'::jsonb))
  -- A compiled binding can select a Record read model. Its query governs
  -- permissions, and the stored record still supplies scope and revision.
  FROM definition LEFT JOIN LATERAL (
    SELECT b->>'queryId' AS query_id
    FROM jsonb_array_elements(documents->'bindings') b WHERE b->>'entityId' = entity
  ) binding ON true
  CROSS JOIN LATERAL (
    SELECT q FROM jsonb_array_elements(app->'queries') q
    WHERE q #>> '{sourceEntity,targetId}' = entity AND q->>'queryType' = 'get'
      AND q->>'tier' = 'q0' AND q->>'lifecycle' = 'active'
      AND CASE WHEN binding.query_id IS NULL THEN q->>'readModel' IS NULL
               ELSE q->>'queryId' = binding.query_id END
      AND EXISTS (SELECT FROM jsonb_array_elements(app->'surfaces') s WHERE s->>'surfaceRole' = 'record'
        AND s->>'lifecycle' = 'active' AND s #>> '{dataSource,targetId}' = q->>'queryId')
    ORDER BY q->>'queryId' COLLATE "C" LIMIT 1
  ) governing
  WHERE platform.document_boundary_granted('northstar.runtime:permission.semantic-query-boundary',
    'northstar.runtime:gateway.semantic-query')
    AND q #>> '{filter,kind}' = 'booleanPredicate' AND q #>> '{filter,value}' = 'true'
    AND (q ? 'legalEntityScope') = (scope <> 'shared')
    AND jsonb_array_length(coalesce(q->'parameters','[]'::jsonb)) = CASE WHEN scope = 'shared' THEN 0 ELSE 1 END
    AND platform.document_record_query_granted(app, q, scope)
    AND (scope = 'shared' OR platform.document_granted(scope,
      'northstar.runtime:permission.legal-entity-read-scope', 'northstar.runtime:scope.legal-entity'))
    -- ROLE-PDF-1: `paper` asks for the tick alone, and for a record of one company.
    AND CASE WHEN action = 'paper' THEN scope <> 'shared'
      AND platform.document_granted(scope, replace(entity, ':entity.', ':permission.document_paper_'), entity)
    ELSE platform.document_granted(scope, 'northstar.documents:permission.view', 'northstar.documents:resource.attachments')
      AND platform.document_granted(scope, 'northstar.documents:permission.' || action, 'northstar.documents:resource.attachments')
      AND (action <> 'upload' OR platform.document_granted(scope, replace(entity, ':entity.', ':permission.document_attach_'), entity)) END
    AND (action NOT IN ('upload', 'paper') OR
      platform.document_boundary_granted('northstar.runtime:permission.semantic-operation-boundary',
        'northstar.runtime:gateway.semantic-operation'))
$$;

-- 0349's check of a whole paper. By the tick, the company's name is asked of the
-- tick and not of the read of every company.
CREATE FUNCTION platform.document_module_paper_allowed(source jsonb, issued_release uuid, scope text,
  entity text, record_key uuid, verify_revision boolean, by_tick boolean)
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
  IF by_tick THEN
    -- Of the company nothing but its name, and of no other company.
    RETURN (brand->>'queryId', brand->>'entityId', brand->>'companyId', brand->>'parentRelationId') IS NOT DISTINCT FROM
        ('northstar.app:query.legal_entity_get', 'northstar.app:entity.legal_entity', NULL::text, NULL::text)
      AND jsonb_path_query_array(brand, '$.fields[*].fieldId') = '["northstar.app:field.legal_entity_name"]'::jsonb
      AND jsonb_path_query_array(brand, '$.rows[*].recordId') = jsonb_build_array(scope)
      AND (SELECT now IS NOT NULL AND (NOT verify_revision OR now::text = brand #>> '{rows,0,revision}')
        FROM (SELECT platform.document_record_revision(i.tenant_id, i.environment_id, storage, 'northstar.app:entity.legal_entity',
          'shared', scope::uuid, lock_row => verify_revision) AS now) x); END IF;
  RETURN (brand->>'queryId' = 'northstar.app:query.legal_entity_get'
    AND brand->>'parentRelationId' IS NULL
    AND brand->'fields' @> '[{"fieldId":"northstar.app:field.legal_entity_name"}]'::jsonb
    AND platform.document_source_allowed(app, issued_app, storage, brand, 'shared',
      'northstar.app:entity.legal_entity', scope::uuid, verify_revision)) IS TRUE; END $$;
REVOKE ALL ON FUNCTION platform.document_module_paper_allowed(jsonb,uuid,text,text,uuid,boolean,boolean) FROM PUBLIC;
CREATE OR REPLACE FUNCTION platform.document_module_generated_allowed(source jsonb, issued_release uuid, scope text,
  entity text, record_key uuid, verify_revision boolean)
RETURNS boolean LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  RETURN platform.document_module_paper_allowed(source, issued_release, scope, entity, record_key, verify_revision, false); END $$;

-- The name of the company as a paper prints it, for who may make papers of this
-- type in that company. Nothing else of the company's record.
CREATE FUNCTION platform.document_paper_company(scope text, entity text)
RETURNS TABLE (name text, revision bigint) LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE i record; target jsonb; BEGIN
  IF platform.document_fields(scope, entity, 'paper') IS NULL THEN RETURN; END IF;
  SELECT * INTO i FROM platform.document_identity();
  SELECT value INTO target FROM jsonb_array_elements(platform.document_storage(i.tenant_id, i.environment_id)->'entities')
    WHERE value->>'entityId' = 'northstar.app:entity.legal_entity' AND value->>'lifecycle' = 'active'
      AND value->>'storageClass' = 'dedicatedTable';
  IF target IS NULL THEN RETURN; END IF;
  RETURN QUERY EXECUTE format('SELECT %I::text, %I::bigint FROM north_star_module.%I
      WHERE tenant_id = $1 AND environment_id = $2 AND %I = $3 AND %I IS NULL',
    (SELECT c->>'physicalName' FROM jsonb_array_elements(target->'columns') c
      WHERE c->>'canonicalFieldId' = 'northstar.app:field.legal_entity_name'),
    target #>> '{optimisticRevision,column}', target->>'physicalTableName',
    target #>> '{recordIdentity,column}', target #>> '{archive,archivedAtColumn}')
    USING i.tenant_id, i.environment_id, scope::uuid; END $$;
REVOKE ALL ON FUNCTION platform.document_paper_company(text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.document_paper_company(text,text) TO north_star_runtime;

-- Whether a paper is whole and all of it stands open to this person but for the
-- company, of which the tick gives the name. The check asks each source by the
-- list and the right the paper was made with, and refuses it where today's
-- design reads that list otherwise. It does not ask for the tick itself.
CREATE FUNCTION platform.document_paper_whole(source jsonb, issued_release uuid, scope text,
  entity text, record_key uuid, verify_revision boolean)
RETURNS boolean LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF source IS NULL OR source ? 'leftOut' THEN RETURN false; END IF;
  RETURN coalesce(platform.document_module_paper_allowed(source, issued_release, scope, entity, record_key,
    verify_revision, true), false); END $$;
-- Whether the tick lets this person make or open it.
CREATE FUNCTION platform.document_paper_by_tick(source jsonb, issued_release uuid, scope text,
  entity text, record_key uuid, verify_revision boolean)
RETURNS boolean LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF platform.document_fields(scope, entity, 'paper') IS NULL THEN RETURN false; END IF;
  RETURN platform.document_paper_whole(source, issued_release, scope, entity, record_key, verify_revision); END $$;
REVOKE ALL ON FUNCTION platform.document_paper_whole(jsonb,uuid,text,text,uuid,boolean),
  platform.document_paper_by_tick(jsonb,uuid,text,text,uuid,boolean) FROM PUBLIC;

-- The two questions of the three functions below: who adds a file as before, or,
-- for a paper alone, who holds the tick.
CREATE FUNCTION platform.document_paper_fields(source jsonb, scope text, entity text, active_release uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(platform.document_fields(scope, entity, 'upload', active_release),
    CASE WHEN source IS NOT NULL THEN platform.document_fields(scope, entity, 'paper', active_release) END)
$$;
CREATE FUNCTION platform.document_paper_allowed(source jsonb, issued_release uuid, scope text,
  entity text, record_key uuid, verify_revision boolean)
RETURNS boolean LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF platform.document_fields(scope, entity, 'upload') IS NOT NULL
    AND platform.document_generated_allowed(source, issued_release, scope, entity, record_key, verify_revision) THEN RETURN true; END IF;
  RETURN platform.document_paper_by_tick(source, issued_release, scope, entity, record_key, verify_revision); END $$;
REVOKE ALL ON FUNCTION platform.document_paper_fields(jsonb,text,text,uuid),
  platform.document_paper_allowed(jsonb,uuid,text,text,uuid,boolean) FROM PUBLIC;

-- 0136's staging of a file or a paper, with those two.
CREATE OR REPLACE FUNCTION platform.stage_document_upload(scope text, entity text, record_key uuid, upload uuid, field text,
  category text, filename text, mime text, payload bytea, source jsonb DEFAULT NULL, kind text DEFAULT 'attach')
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ DECLARE
  i record; s platform.document_upload_staging; fields jsonb; receipt jsonb; storage jsonb; file_policy jsonb;
  fence_now bigint; policy_now bigint; release_now uuid; form boolean := kind IN ('formCreate','formEdit');
  hash text := encode(sha256(payload), 'hex');
  tenant_cap CONSTANT bigint := 41943040;    -- 40 MiB: every stage of every kind
  shared_cap CONSTANT bigint := 20971520;    -- 20 MiB: every kind, checked for form stages only
  form_pool CONSTANT bigint := 12582912;     -- 12 MiB: form stages of the whole business
  uploader_cap CONSTANT bigint := 10485760;  -- 10 MiB: one person's form stages
  form_file_max CONSTANT bigint := 10485760; BEGIN -- 10 MiB: one file on an unsaved form
  IF kind IS NULL OR kind NOT IN ('attach','formCreate','formEdit')
     OR (form AND (source IS NOT NULL OR field IS NULL)) THEN
    RAISE EXCEPTION 'You can''t add files to this field.' USING ERRCODE = 'D0404', HINT = 'FILES_FIELD_UNAVAILABLE'; END IF;
  IF current_setting('transaction_isolation') <> 'read committed' THEN
    RAISE EXCEPTION 'Document staging requires READ COMMITTED' USING ERRCODE = '25001'; END IF;
  SELECT * INTO i FROM platform.document_identity();
  SELECT fence,release_id INTO fence_now,release_now FROM platform.active_release_pointers
    WHERE (tenant_id,environment_id) = (i.tenant_id,i.environment_id) FOR SHARE;
  policy_now := platform.lock_current_policy_epoch(i.tenant_id,i.environment_id);
  storage := platform.document_storage(i.tenant_id, i.environment_id);
  IF kind = 'formCreate' THEN
    IF NOT platform.document_create_granted(scope, entity) THEN
      RAISE EXCEPTION 'You can''t add files to this field.' USING ERRCODE = 'D0404', HINT = 'FILES_FIELD_UNAVAILABLE'; END IF;
  ELSIF platform.document_record_revision(i.tenant_id, i.environment_id, storage, entity, scope, record_key,
      lock_row => true, lock_parent => source IS NOT NULL) IS NULL THEN
    IF form THEN
      RAISE EXCEPTION 'You can''t add files to this field.' USING ERRCODE = 'D0404', HINT = 'FILES_FIELD_UNAVAILABLE'; END IF;
    RAISE EXCEPTION 'Unavailable document record' USING ERRCODE = 'D0404'; END IF;
  fields := platform.document_paper_fields(source, scope, entity);
  file_policy := platform.document_file_policy(fields,field,category,mime,octet_length(payload));
  IF fields IS NULL OR file_policy IS NULL THEN
    IF NOT form THEN RAISE EXCEPTION 'Unavailable file field or category' USING ERRCODE = 'D0404'; END IF;
    IF fields IS NOT NULL AND EXISTS (SELECT FROM jsonb_array_elements(fields->'fields') f
        JOIN LATERAL jsonb_array_elements(fields->'categories') c ON c->>'fieldId' = f->>'fieldId'
          AND f->'allowedCategoryIds' ? (c->>'categoryId')
        WHERE f->>'fieldId' = field AND c->>'categoryId' = category AND c->'contentTypes' ? mime) THEN
      RAISE EXCEPTION 'This file is too large for this field.' USING ERRCODE = 'D0413', HINT = 'FILES_TOO_LARGE'; END IF;
    IF fields IS NOT NULL AND EXISTS (SELECT FROM jsonb_array_elements(fields->'fields') f
        JOIN LATERAL jsonb_array_elements(fields->'categories') c ON c->>'fieldId' = f->>'fieldId'
          AND f->'allowedCategoryIds' ? (c->>'categoryId')
        WHERE f->>'fieldId' = field AND c->>'categoryId' = category) THEN
      RAISE EXCEPTION 'This field does not accept this type of file.' USING ERRCODE = 'D0415', HINT = 'FILES_TYPE'; END IF;
    RAISE EXCEPTION 'You can''t add files to this field.' USING ERRCODE = 'D0404', HINT = 'FILES_FIELD_UNAVAILABLE'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('documents:' || i.tenant_id || ':' || i.environment_id, 0));
  SELECT * INTO s FROM platform.document_upload_staging
    WHERE (tenant_id,environment_id,upload_id) = (i.tenant_id,i.environment_id,upload);
  IF FOUND THEN
    IF (s.principal_id,s.owner_scope,s.entity_id,s.record_id,s.field_id,s.category_id,s.file_name,s.digest,s.content_type,s.stage_kind)
       IS DISTINCT FROM (i.principal_id,scope,entity,record_key,field,category,filename,hash,mime,kind)
       OR (s.generated_source->>'inputDigest') IS DISTINCT FROM (source->>'inputDigest') THEN
      RAISE EXCEPTION 'This upload ID already has different input.' USING ERRCODE = 'D0409', HINT = 'FILES_STAGE_GONE'; END IF;
    SELECT platform.document_metadata(v,b.content_type,b.byte_length) INTO receipt FROM platform.document_versions v
      JOIN platform.document_blobs b USING (tenant_id,environment_id,owner_scope,digest)
      WHERE (v.tenant_id,v.environment_id,v.upload_id) = (i.tenant_id,i.environment_id,upload)
        AND platform.document_paper_allowed(v.generated_source,v.release_id,scope,entity,record_key,false)
        AND EXISTS (SELECT FROM platform.document_file_policy(fields,v.field_id,v.category_id,b.content_type,b.byte_length) admitted
          WHERE admitted IS NOT NULL AND (admitted->>'retention') IS NOT DISTINCT FROM v.retention_class);
    IF FOUND THEN RETURN receipt; END IF;
    IF (s.authority_fence,s.authority_policy_version) IS DISTINCT FROM (fence_now,policy_now)
       OR platform.document_paper_allowed(s.generated_source,release_now,scope,entity,record_key,true) IS DISTINCT FROM true THEN
      IF form THEN
        RAISE EXCEPTION 'The app, your access or the safety check changed while you were filling in the form. Add the files again, then save.'
          USING ERRCODE = 'D0404', HINT = 'FILES_STAGE_STALE'; END IF;
      RAISE EXCEPTION 'Unavailable staged upload authority' USING ERRCODE = 'D0404', HINT = 'FILES_STAGE_STALE'; END IF;
    IF s.scan_clean IS FALSE THEN
      IF form THEN
        RAISE EXCEPTION 'This file did not pass the safety check and was not added.'
          USING ERRCODE = 'D0422', HINT = 'FILES_SCAN_REJECTED'; END IF;
      RAISE EXCEPTION 'The file did not pass content screening.' USING ERRCODE = 'D0422', HINT = 'FILES_SCAN_REJECTED'; END IF;
    IF s.retired_at IS NOT NULL OR s.expires_at <= clock_timestamp() THEN
      IF form THEN
        RAISE EXCEPTION 'One of your files is no longer waiting to be saved. Add it again, then save.'
          USING ERRCODE = 'D0409', HINT = 'FILES_STAGE_GONE'; END IF;
      RAISE EXCEPTION 'This staged upload expired.' USING ERRCODE = 'D0409', HINT = 'FILES_STAGE_GONE'; END IF;
    IF kind = 'formCreate' AND platform.document_record_exists(i.tenant_id, i.environment_id, storage, entity, record_key) THEN
      RAISE EXCEPTION 'One of your files is no longer waiting to be saved. Add it again, then save.'
        USING ERRCODE = 'D0409', HINT = 'FILES_STAGE_GONE'; END IF;
    RETURN NULL; END IF;
  IF source IS NOT NULL AND (field IS NOT NULL OR category IS NOT NULL OR mime IS DISTINCT FROM 'application/pdf'
    OR platform.document_paper_allowed(source,release_now,scope,entity,record_key,true) IS DISTINCT FROM true) THEN
    RAISE EXCEPTION 'Unavailable PDF source' USING ERRCODE = 'D0404'; END IF;
  -- A new create form must name a record that exists nowhere in the tenant: in no
  -- company, archived or not. The probe raises for an entity it cannot read.
  IF kind = 'formCreate' AND platform.document_record_exists(i.tenant_id, i.environment_id, storage, entity, record_key) THEN
    RAISE EXCEPTION 'You can''t add files to this field.' USING ERRCODE = 'D0404', HINT = 'FILES_FIELD_UNAVAILABLE'; END IF;
  PERFORM platform.retire_document_upload_staging(NULL);
  IF form THEN
    IF octet_length(payload) > form_file_max THEN
      RAISE EXCEPTION 'Too large to add before saving. Save first, then add it on the record.'
        USING ERRCODE = 'D0413', HINT = 'FILES_STAGE_TOO_BIG'; END IF;
    -- A reload renders a fresh record id and orphans the old one's stages; staging for a
    -- new create-form id frees this person's own unclaimed stages of that record type.
    -- A stage a running scan holds is skipped, never waited for (the documents lock is
    -- held here): it stays counted and expires.
    IF kind = 'formCreate' THEN
      UPDATE platform.document_upload_staging x SET bytes = NULL, retired_at = clock_timestamp()
        WHERE (x.tenant_id,x.environment_id,x.upload_id) IN (SELECT y.tenant_id,y.environment_id,y.upload_id
          FROM platform.document_upload_staging y
          WHERE (y.tenant_id,y.environment_id,y.principal_id,y.entity_id,y.stage_kind) =
                (i.tenant_id,i.environment_id,i.principal_id,entity,'formCreate')
            AND y.record_id <> record_key AND y.retired_at IS NULL
            AND NOT EXISTS (SELECT FROM platform.document_versions v
              WHERE (v.tenant_id,v.environment_id,v.upload_id) = (y.tenant_id,y.environment_id,y.upload_id))
          FOR UPDATE OF y SKIP LOCKED); END IF;
    IF (SELECT count(*) FROM platform.document_upload_staging x
        WHERE (x.tenant_id,x.environment_id,x.principal_id,x.entity_id,x.record_id,x.field_id,x.stage_kind) =
              (i.tenant_id,i.environment_id,i.principal_id,entity,record_key,field,kind)
          AND x.retired_at IS NULL) >= (file_policy->>'fieldLimit')::integer THEN
      RAISE EXCEPTION 'This field holds no more files. Remove one, then add this one.'
        USING ERRCODE = 'D0409', HINT = 'FILES_FIELD_FULL'; END IF;
    IF (SELECT coalesce(sum(x.byte_length),0) FROM platform.document_upload_staging x
        WHERE (x.tenant_id,x.environment_id,x.principal_id) = (i.tenant_id,i.environment_id,i.principal_id)
          AND x.retired_at IS NULL AND x.stage_kind <> 'attach') + octet_length(payload) > uploader_cap THEN
      RAISE EXCEPTION 'You have too many files waiting to be saved. Save or remove some, then try again.'
        USING ERRCODE = 'D0413', HINT = 'FILES_MY_STAGING_FULL'; END IF;
    IF (SELECT coalesce(sum(x.byte_length),0) FROM platform.document_upload_staging x
        WHERE (x.tenant_id,x.environment_id) = (i.tenant_id,i.environment_id)
          AND x.retired_at IS NULL AND x.stage_kind <> 'attach') + octet_length(payload) > form_pool
       OR (SELECT coalesce(sum(x.byte_length),0) FROM platform.document_upload_staging x
        WHERE (x.tenant_id,x.environment_id) = (i.tenant_id,i.environment_id)
          AND x.retired_at IS NULL) + octet_length(payload) > shared_cap THEN
      RAISE EXCEPTION 'Too many files are waiting to be saved across your business. Save or remove yours, or try again later.'
        USING ERRCODE = 'D0413', HINT = 'FILES_STAGING_FULL'; END IF; END IF;
  IF (SELECT coalesce(sum(byte_length),0) FROM platform.document_upload_staging
      WHERE (tenant_id,environment_id) = (i.tenant_id,i.environment_id)) + octet_length(payload) > tenant_cap THEN
    IF form THEN
      RAISE EXCEPTION 'Too many files are waiting to be saved across your business. Save or remove yours, or try again later.'
        USING ERRCODE = 'D0413', HINT = 'FILES_STAGING_FULL'; END IF;
    RAISE EXCEPTION 'The upload staging quota is full.' USING ERRCODE = 'D0413'; END IF;
  INSERT INTO platform.document_upload_staging (tenant_id,environment_id,upload_id,principal_id,owner_scope,
    entity_id,record_id,field_id,category_id,file_name,content_type,digest,bytes,generated_source,
    authority_fence,authority_policy_version,stage_kind,expires_at)
  VALUES (i.tenant_id,i.environment_id,upload,i.principal_id,scope,entity,record_key,field,category,filename,mime,hash,payload,source,
    fence_now,policy_now,kind,clock_timestamp() + CASE WHEN form THEN interval '2 hours' ELSE interval '24 hours' END);
  RETURN NULL; END $$;

-- 0136's publication of a stage, with those two.
CREATE OR REPLACE FUNCTION platform.document_publish_stage(s platform.document_upload_staging, hash text, policy text,
  active_release uuid, stored_revision bigint, expected_revision bigint, fence_now bigint, policy_now bigint,
  category_limit integer, retention text)
RETURNS jsonb LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ DECLARE
  i record; fields jsonb; file_policy jsonb; receipt jsonb; published platform.document_versions; BEGIN
  SELECT * INTO i FROM platform.document_identity();
  fields := platform.document_paper_fields(s.generated_source, s.owner_scope, s.entity_id, active_release);
  IF fields IS NULL THEN RAISE EXCEPTION 'Unavailable file field' USING ERRCODE = 'D0404', HINT = 'FILES_FIELD_UNAVAILABLE'; END IF;
  SELECT platform.document_metadata(v,b.content_type,b.byte_length) INTO receipt FROM platform.document_versions v
    JOIN platform.document_blobs b USING (tenant_id,environment_id,owner_scope,digest)
    WHERE (v.tenant_id,v.environment_id,v.upload_id) = (i.tenant_id,i.environment_id,s.upload_id)
      AND platform.document_paper_allowed(v.generated_source,v.release_id,s.owner_scope,s.entity_id,s.record_id,false)
      AND EXISTS (SELECT FROM platform.document_file_policy(fields,v.field_id,v.category_id,b.content_type,b.byte_length) admitted
        WHERE admitted IS NOT NULL AND (admitted->>'retention') IS NOT DISTINCT FROM v.retention_class);
  IF FOUND THEN RETURN receipt; END IF;
  file_policy := platform.document_file_policy(fields,s.field_id,s.category_id,s.content_type,s.byte_length);
  IF file_policy IS NULL OR
     (s.authority_fence,s.authority_policy_version) IS DISTINCT FROM (fence_now,policy_now) THEN
    RAISE EXCEPTION 'Unavailable staged upload authority' USING ERRCODE = 'D0404', HINT = 'FILES_STAGE_STALE'; END IF;
  -- main's comparison (0060): a NULL expected revision is refused, never skipped. The
  -- claim passes the revision it read under the row lock.
  IF stored_revision IS DISTINCT FROM expected_revision THEN
    RAISE EXCEPTION 'The document record changed.' USING ERRCODE = 'D0409', HINT = 'FILES_STAGE_STALE'; END IF;
  IF platform.document_paper_allowed(s.generated_source,active_release,s.owner_scope,s.entity_id,s.record_id,true)
       IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Unavailable PDF source' USING ERRCODE = 'D0404'; END IF;
  IF s.retired_at IS NOT NULL OR s.expires_at <= clock_timestamp() OR s.scan_clean IS DISTINCT FROM true
    OR (s.scan_digest,s.scan_policy) IS DISTINCT FROM (hash,policy) THEN
    RAISE EXCEPTION 'This staged upload has no current clean verdict.' USING ERRCODE = 'D0409', HINT = 'FILES_STAGE_STALE'; END IF;
  IF (SELECT coalesce(sum(b.byte_length),0) FROM platform.document_versions v
      JOIN platform.document_blobs b USING (tenant_id,environment_id,owner_scope,digest)
      WHERE (v.tenant_id,v.environment_id) = (i.tenant_id,i.environment_id))
    + (SELECT coalesce(sum(b.byte_length),0) FROM platform.document_blobs b
      WHERE (b.tenant_id,b.environment_id) = (i.tenant_id,i.environment_id) AND b.unversioned_reserve)
    + s.byte_length > 104857600 THEN
    RAISE EXCEPTION 'The stored file quota is full.' USING ERRCODE = 'D0413', HINT = 'FILES_STORE_FULL'; END IF;
  IF s.field_id IS NOT NULL THEN
    IF (SELECT count(*) >= (file_policy->>'fieldLimit')::integer
        OR count(*) FILTER (WHERE category_id = s.category_id) >= (file_policy->>'categoryLimit')::integer
        FROM platform.document_versions WHERE (tenant_id,environment_id,owner_scope,entity_id,record_id,field_id)
        = (i.tenant_id,i.environment_id,s.owner_scope,s.entity_id,s.record_id,s.field_id)) THEN
      RAISE EXCEPTION 'This file field or category is full.' USING ERRCODE = 'D0409', HINT = 'FILES_FIELD_FULL'; END IF; END IF;
  -- Both paths write the complete admitted payload. The unique key retains one logical blob.
  INSERT INTO platform.document_blobs (tenant_id,environment_id,owner_scope,digest,content_type,bytes,unversioned_reserve)
    VALUES (i.tenant_id,i.environment_id,s.owner_scope,hash,s.content_type,s.bytes,false)
    ON CONFLICT (tenant_id,environment_id,owner_scope,digest) DO UPDATE SET bytes = excluded.bytes;
  INSERT INTO platform.document_versions (tenant_id,environment_id,link_id,version_id,upload_id,owner_scope,
    digest,entity_id,record_id,record_revision,field_id,category_id,retention_class,file_name,actor_id,release_id,scan_policy_version,generated_source)
    VALUES (i.tenant_id,i.environment_id,gen_random_uuid(),gen_random_uuid(),s.upload_id,s.owner_scope,
      hash,s.entity_id,s.record_id,stored_revision,s.field_id,s.category_id,file_policy->>'retention',s.file_name,i.principal_id,active_release,s.scan_policy,s.generated_source)
    RETURNING * INTO published;
  INSERT INTO platform.document_attachment_audit (tenant_id,environment_id,link_id,operation_id)
    VALUES (i.tenant_id,i.environment_id,published.link_id,replace(s.entity_id, ':entity.',
      CASE WHEN s.generated_source IS NULL THEN ':operation.document_attach_' ELSE ':operation.document_generate_' END));
  PERFORM platform.retire_document_upload_staging(s.upload_id);
  RETURN platform.document_metadata(published,s.content_type,s.byte_length); END $$;

-- 0060's answer to a repeated press, with those two.
CREATE OR REPLACE FUNCTION platform.read_generated_document_receipt(scope text, entity text, record_key uuid,
  upload uuid, template text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE i record; v platform.document_versions; fields jsonb; BEGIN
  SELECT * INTO i FROM platform.document_identity();
  SELECT * INTO v FROM platform.document_versions
    WHERE (tenant_id,environment_id,actor_id,upload_id) = (i.tenant_id,i.environment_id,i.principal_id,upload)
      AND generated_source IS NOT NULL AND template IS NOT NULL;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF (v.owner_scope,v.entity_id,v.record_id,v.generated_source->>'templateId')
      IS DISTINCT FROM (scope,entity,record_key,template) THEN
    RAISE EXCEPTION 'This upload ID already has different input.' USING ERRCODE = 'D0409'; END IF;
  fields := platform.document_paper_fields(v.generated_source,scope,entity);
  IF fields IS NULL
     OR platform.document_paper_allowed(v.generated_source,v.release_id,scope,entity,record_key,false)
         IS DISTINCT FROM true
     OR platform.document_record_revision(i.tenant_id,i.environment_id,
       platform.document_storage(i.tenant_id,i.environment_id),entity,scope,record_key) IS NULL THEN
    RAISE EXCEPTION 'Unavailable PDF receipt' USING ERRCODE = 'D0404'; END IF;
  RETURN (SELECT platform.document_metadata(v,b.content_type,b.byte_length)
    FROM platform.document_blobs b
    -- A generated version has no file field or category (generated_source
    -- above is its authority), so no category policy applies here.
    WHERE (b.tenant_id,b.environment_id,b.owner_scope,b.digest) = (v.tenant_id,v.environment_id,v.owner_scope,v.digest)); END $$;

-- A paper that the tick opens and nothing else does: one that opens for this
-- person already is asked as before. Each caller asks for the tick, once. A signed paper stays with who could open it.
CREATE FUNCTION platform.document_paper_only(v platform.document_versions)
RETURNS boolean LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF v.generated_source IS NULL OR v.field_id IS NOT NULL OR v.category_id IS NOT NULL
    OR EXISTS (SELECT FROM platform.signature_outcomes o
      WHERE (o.tenant_id, o.environment_id, o.version_id, o.kind) = (v.tenant_id, v.environment_id, v.version_id, 'signed'))
    -- Without the read of every company nothing else opens a paper of one, so
    -- the whole check is not made twice for each paper of a list.
    OR (platform.document_granted('shared', 'northstar.app:permission.legal_entity_read', 'northstar.app:entity.legal_entity')
      AND platform.document_fields(v.owner_scope, v.entity_id, 'view') IS NOT NULL
      AND platform.document_generated_allowed(v.generated_source, v.release_id, v.owner_scope, v.entity_id, v.record_id, false))
  THEN RETURN false; END IF;
  RETURN platform.document_paper_whole(v.generated_source, v.release_id, v.owner_scope, v.entity_id, v.record_id, false); END $$;

-- All a paper shows, in the order of its source: the record itself comes first.
-- What of it this person sees, field by field, the gateway says.
CREATE FUNCTION platform.document_paper_parts(source jsonb)
RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT jsonb_agg(jsonb_strip_nulls(jsonb_build_object('queryId',q->'queryId','path',q->'path','worked',q->'worked',
      'from',q->'from','recordIds',q->'recordIds',
      'fieldIds',coalesce((SELECT jsonb_agg(f->'fieldId') FROM jsonb_array_elements(q->'fields') f),'[]')
        || coalesce(q->'compare','[]'))) ORDER BY n)
    FROM jsonb_array_elements((source->'queries') || coalesce(source->'linkedNames','[]')) WITH ORDINALITY x(q,n)
$$;
REVOKE ALL ON FUNCTION platform.document_paper_only(platform.document_versions),
  platform.document_paper_parts(jsonb) FROM PUBLIC;

CREATE FUNCTION platform.list_document_papers(scope text, entity text, record_key uuid, after_link uuid, page_size integer)
RETURNS TABLE (metadata jsonb, shown jsonb) LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  WITH allowed AS MATERIALIZED (SELECT i.* FROM platform.document_identity() i
    WHERE platform.document_fields(scope, entity, 'paper') IS NOT NULL
      AND platform.document_record_revision(i.tenant_id, i.environment_id,
        platform.document_storage(i.tenant_id, i.environment_id), entity, scope, record_key) IS NOT NULL)
  SELECT platform.document_metadata(v,b.content_type,b.byte_length), platform.document_paper_parts(v.generated_source)
    FROM allowed JOIN platform.document_versions v USING (tenant_id, environment_id)
    JOIN platform.document_blobs b USING (tenant_id, environment_id, owner_scope, digest)
    WHERE (v.owner_scope,v.entity_id,v.record_id) = (scope,entity,record_key)
      AND (after_link IS NULL OR v.link_id > after_link) AND platform.document_paper_only(v)
    ORDER BY v.link_id LIMIT greatest(1, least(page_size, 100))
$$;
-- What a kept paper shows, by its lists and fields, and whether the tick alone
-- opens it. Asked before it is opened; it tells no value.
CREATE FUNCTION platform.document_paper_shown(scope text, entity text, record_key uuid, version uuid)
RETURNS TABLE (shown jsonb, by_tick boolean) LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT platform.document_paper_parts(v.generated_source), asked.by_tick FROM platform.document_identity() i
    JOIN platform.document_versions v USING (tenant_id, environment_id)
    CROSS JOIN LATERAL (SELECT platform.document_fields(scope, entity, 'paper') IS NOT NULL
      AND platform.document_paper_only(v) AS by_tick OFFSET 0) asked
    WHERE (v.owner_scope,v.entity_id,v.record_id,v.version_id) = (scope,entity,record_key,version)
      AND v.generated_source IS NOT NULL
      AND (asked.by_tick OR platform.document_fields(scope, entity, 'view') IS NOT NULL)
$$;
CREATE FUNCTION platform.read_document_paper(scope text, entity text, record_key uuid, link uuid, version uuid)
RETURNS TABLE (metadata jsonb, bytes bytea) LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT platform.document_metadata(v,b.content_type,b.byte_length), b.bytes FROM platform.document_identity() i
    JOIN platform.document_versions v USING (tenant_id, environment_id)
    JOIN platform.document_blobs b USING (tenant_id, environment_id, owner_scope, digest)
    WHERE platform.document_fields(scope, entity, 'paper') IS NOT NULL
      AND platform.document_record_revision(i.tenant_id, i.environment_id,
        platform.document_storage(i.tenant_id, i.environment_id), entity, scope, record_key) IS NOT NULL
      AND (v.owner_scope,v.entity_id,v.record_id,v.link_id,v.version_id) = (scope,entity,record_key,link,version)
      AND platform.document_paper_only(v)
$$;
REVOKE ALL ON FUNCTION platform.list_document_papers(text,text,uuid,uuid,integer),
  platform.document_paper_shown(text,text,uuid,uuid), platform.read_document_paper(text,text,uuid,uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.list_document_papers(text,text,uuid,uuid,integer),
  platform.document_paper_shown(text,text,uuid,uuid), platform.read_document_paper(text,text,uuid,uuid,uuid) TO north_star_runtime;
