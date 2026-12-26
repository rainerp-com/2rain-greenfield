-- PAPER-NAMES-1: a paper may print fields of the records its record, or a line,
-- links to. Which records and fields those are stands in `linkedNames` of its
-- source. They decide who may open the paper and what a customer link must
-- name. They are never compared with those records again: a paper holds what
-- stood there when it was made. No new role or permission.

-- Whether this reader may read one list of linked records, with these fields.
-- A record every company shares is read by a role of this company too: whether
-- by its names alone or by a tick is asked by the gateway, record by record.
CREATE FUNCTION platform.document_names_allowed(app jsonb, issued_app jsonb, one jsonb, scope text)
RETURNS boolean LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE q jsonb; issued jsonb; field jsonb; BEGIN
  SELECT value INTO q FROM jsonb_array_elements(app->'queries') WHERE value->>'queryId' = one->>'queryId';
  SELECT value INTO issued FROM jsonb_array_elements(issued_app->'queries') WHERE value->>'queryId' = one->>'queryId';
  IF q IS NULL OR (q - 'selections') IS DISTINCT FROM (issued - 'selections')
    OR q #>> '{sourceEntity,targetId}' IS DISTINCT FROM one->>'entityId'
    OR q->>'lifecycle' IS DISTINCT FROM 'active' OR q->>'tier' IS DISTINCT FROM 'q0'
    OR q->>'queryType' IS DISTINCT FROM 'list' OR q ? 'readModel'
    -- One company's record stands only on a paper of that company.
    OR (coalesce(q->'legalEntityScope', 'null'::jsonb) <> 'null'::jsonb) IS DISTINCT FROM (one->>'companyId' IS NOT NULL)
    OR (one->>'companyId' IS NOT NULL AND one->>'companyId' IS DISTINCT FROM scope)
    OR NOT EXISTS (SELECT FROM jsonb_array_elements(app->'permissions') perm
      WHERE perm->>'permissionId' = q #>> '{permission,targetId}' AND perm->>'lifecycle' = 'active'
        AND platform.document_granted(scope, perm->>'permissionId', perm #>> '{resource,targetId}'))
    OR jsonb_typeof(one->'fields') IS DISTINCT FROM 'array' OR jsonb_typeof(one->'recordIds') IS DISTINCT FROM 'array'
    OR jsonb_array_length(one->'recordIds') > 300
  THEN RETURN false; END IF;
  FOR field IN SELECT value FROM jsonb_array_elements(one->'fields') LOOP
    IF NOT EXISTS (SELECT FROM jsonb_array_elements(app->'fields') f WHERE f->>'fieldId' = field->>'fieldId'
      AND f->>'lifecycle' = 'active' AND f #>> '{entity,targetId}' = one->>'entityId'
      AND f->>'classification' IN ('public','internal') AND f->>'classification' = field->>'classification'
      AND f #>> '{fieldType,kind}' = field->>'fieldKind'
      AND EXISTS (SELECT FROM jsonb_array_elements(q->'selections') selection
        WHERE selection #>> '{field,targetId}' = field->>'fieldId'))
    THEN RETURN false; END IF; END LOOP;
  RETURN true; END $$;
REVOKE ALL ON FUNCTION platform.document_names_allowed(jsonb,jsonb,jsonb,text) FROM PUBLIC;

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
-- the Issue that drew its number. Null for a record without one.
CREATE FUNCTION platform.document_issued_order(scope text, entity text, record_key uuid)
RETURNS bigint LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT min(d.stored_order) FROM platform.document_identity() i
    JOIN platform.open_item_issued_numbers n USING (tenant_id, environment_id)
    JOIN platform.trust_business_change_documents d USING (tenant_id, environment_id, invocation_id)
    WHERE n.legal_entity_id::text = scope AND n.record_id = record_key
      AND platform.document_fields(scope, entity, 'view') IS NOT NULL
$$;
REVOKE ALL ON FUNCTION platform.document_issued_order(text,text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.document_issued_order(text,text,uuid) TO north_star_runtime;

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
    WHERE platform.document_names_allowed(app, issued_app, one, scope) IS DISTINCT FROM true)) THEN RETURN false; END IF;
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

-- 0345's list of what stays closed in the real sign-in (STAFF_PARTS_CLOSED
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
      ('saveListView','$.**.link'),
      ('addDerivedValue','$.**.kind ? (@ == "made")'),
      -- BATCH-276: a credit that lowers the account each of its lines was billed to.
      ('declareOpenItem','$.**.eachAccount'),
      -- PARTS-BY-SECTION-1: an action that waits for the record a line stands on.
      ('guardMove','$.**.throughLines')
    ) closed(kind,part) WHERE closed.kind=member->>'kind' AND jsonb_path_exists(member,closed.part::jsonpath))
$$;
