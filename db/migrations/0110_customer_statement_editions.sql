-- A customer edition outlives the release that offered issuance. The scoped
-- DOCS version is the publication claim. Captures and lines are append-only.
CREATE TABLE platform.customer_statement_captures (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  company_id uuid NOT NULL,
  capture_id uuid NOT NULL,
  occurrence_id uuid NOT NULL,
  party_type text NOT NULL,
  party_id uuid NOT NULL,
  currency text NOT NULL CHECK (currency IN ('CAD','USD','EUR','GBP')),
  business_date date NOT NULL,
  edition integer NOT NULL CHECK (edition > 0),
  predecessor uuid,
  release_id uuid NOT NULL,
  release_fence bigint NOT NULL,
  issuer_id uuid NOT NULL,
  captured_at timestamptz NOT NULL DEFAULT transaction_timestamp(),
  digest text NOT NULL CHECK (digest ~ '^[0-9a-f]{64}$'),
  template jsonb NOT NULL,
  brand jsonb NOT NULL,
  header jsonb NOT NULL,
  PRIMARY KEY (tenant_id, environment_id, company_id, capture_id),
  UNIQUE (tenant_id, environment_id, company_id, occurrence_id),
  UNIQUE (tenant_id, environment_id, company_id, party_type, party_id, currency, business_date, edition),
  UNIQUE (tenant_id, environment_id, company_id, predecessor),
  FOREIGN KEY (tenant_id, environment_id, company_id, predecessor)
    REFERENCES platform.customer_statement_captures (tenant_id, environment_id, company_id, capture_id),
  FOREIGN KEY (tenant_id, environment_id, release_id)
    REFERENCES platform.tenant_releases (tenant_id, environment_id, release_id),
  CHECK ((predecessor IS NULL) = (edition = 1))
);

CREATE TABLE platform.customer_statement_lines (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  company_id uuid NOT NULL,
  capture_id uuid NOT NULL,
  ordinal integer NOT NULL CHECK (ordinal BETWEEN 1 AND 100),
  line jsonb NOT NULL,
  PRIMARY KEY (tenant_id, environment_id, company_id, capture_id, ordinal),
  FOREIGN KEY (tenant_id, environment_id, company_id, capture_id)
    REFERENCES platform.customer_statement_captures (tenant_id, environment_id, company_id, capture_id)
);

ALTER TABLE platform.customer_statement_captures ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.customer_statement_captures FORCE ROW LEVEL SECURITY;
ALTER TABLE platform.customer_statement_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.customer_statement_lines FORCE ROW LEVEL SECURITY;
REVOKE ALL ON platform.customer_statement_captures, platform.customer_statement_lines FROM PUBLIC;
CREATE TRIGGER statement_capture_immutable BEFORE UPDATE OR DELETE OR TRUNCATE
  ON platform.customer_statement_captures FOR EACH STATEMENT EXECUTE FUNCTION platform.reject_document_mutation();
CREATE TRIGGER statement_line_immutable BEFORE UPDATE OR DELETE OR TRUNCATE
  ON platform.customer_statement_lines FOR EACH STATEMENT EXECUTE FUNCTION platform.reject_document_mutation();

CREATE UNIQUE INDEX document_versions_statement_edition
  ON platform.document_versions (tenant_id,environment_id,owner_scope,entity_id,record_id)
  WHERE entity_id = 'northstar.documents:entity.customer_statement';
ALTER TABLE platform.document_upload_staging ADD CONSTRAINT statement_stage_is_generated CHECK (
  entity_id <> 'northstar.documents:entity.customer_statement' OR (generated_source ? 'statementDigest') IS TRUE);

CREATE FUNCTION platform.statement_lock_view(pointer uuid, released uuid, expected_fence bigint, epoch text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE i record; BEGIN
  SELECT * INTO i FROM platform.document_identity();
  RETURN i.principal_id IS NOT NULL
    AND EXISTS (SELECT FROM platform.active_release_pointers p
      WHERE (p.tenant_id,p.environment_id,p.pointer_id,p.release_id,p.fence) =
        (i.tenant_id,i.environment_id,pointer,released,expected_fence) FOR SHARE)
    AND platform.lock_current_policy_epoch(i.tenant_id,i.environment_id) = epoch; END $$;

CREATE FUNCTION platform.statement_binding(t uuid,e uuid,r uuid,surface text)
RETURNS jsonb LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT detail FROM platform.tenant_release_projection_links projection
  JOIN platform.tenant_release_chunk_links chunk USING (tenant_id,environment_id,release_id,projection_instance_id)
  JOIN platform.release_artifact_blobs blob ON blob.content_hash = chunk.chunk_hash AND blob.artifact_kind = 'projectionChunk'
  CROSS JOIN LATERAL jsonb_array_elements(convert_from(blob.canonical_bytes,'UTF8')::jsonb->'openItemDetails') detail
  WHERE (projection.tenant_id,projection.environment_id,projection.release_id) = (t,e,r)
    AND projection.projection_family_id = 'northstar.compiler:projection-family.query-catalog'
    AND detail->>'surfaceId' = surface
$$;

CREATE FUNCTION platform.statement_sources_allowed(company uuid, released uuid, surface text, brand jsonb, party uuid)
RETURNS boolean LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE i record; active_app jsonb; issued_app jsonb; binding jsonb; population jsonb;
  dep jsonb; old_q jsonb; q jsonb; operand text; scope text := company::text;
  field jsonb; old_field jsonb; entity text; deps jsonb; perm jsonb; BEGIN
  SELECT * INTO i FROM platform.document_identity();
  active_app := platform.document_app(i.tenant_id,i.environment_id);
  issued_app := platform.document_app(i.tenant_id,i.environment_id,released);
  binding := platform.statement_binding(i.tenant_id,i.environment_id,released,surface);
  population := binding->'population';
  IF binding IS NULL OR jsonb_typeof(binding->'sources') IS DISTINCT FROM 'array'
    OR population->>'direction' IS DISTINCT FROM 'receivable'
    OR NOT platform.document_boundary_granted('northstar.runtime:permission.semantic-query-boundary',
      'northstar.runtime:gateway.semantic-query')
    OR NOT platform.document_granted(scope,'northstar.runtime:permission.legal-entity-read-scope',
      'northstar.runtime:scope.legal-entity')
    OR NOT platform.document_granted(scope,binding->>'queryId',surface)
    OR NOT platform.document_source_allowed(active_app,issued_app,
      platform.document_storage(i.tenant_id,i.environment_id),brand,'shared',
      'northstar.app:entity.legal_entity',company,false)
  THEN RETURN false; END IF;
  -- A company directory customer additionally requires membership covering
  -- the company record itself. Other shared customers use their declared List.
  IF population->>'counterpartyEntityId' = 'northstar.app:entity.legal_entity'
    AND NOT platform.document_granted(party::text,'northstar.runtime:permission.legal-entity-read-scope',
      'northstar.runtime:scope.legal-entity')
  THEN RETURN false; END IF;
  deps := jsonb_build_array(jsonb_build_object('queryId',population->>'partyQueryId',
    'fieldIds',jsonb_build_array(population->>'titleFieldId'))) || (binding->'sources');
  FOR dep IN SELECT value FROM jsonb_array_elements(deps) LOOP
    SELECT value INTO old_q FROM jsonb_array_elements(issued_app->'queries')
      WHERE value->>'queryId' = dep->>'queryId';
    SELECT value INTO q FROM jsonb_array_elements(active_app->'queries')
      WHERE value->>'queryId' = dep->>'queryId';
    entity := q #>> '{sourceEntity,targetId}';
    SELECT value INTO perm FROM jsonb_array_elements(active_app->'permissions')
      WHERE value->>'permissionId' = q #>> '{permission,targetId}' AND value->>'lifecycle' = 'active';
    IF q IS NULL OR (q - 'selections') IS DISTINCT FROM (old_q - 'selections')
      OR perm IS NULL OR NOT platform.document_granted(scope,perm->>'permissionId',perm #>> '{resource,targetId}')
    THEN RETURN false; END IF;
    FOR operand IN SELECT value FROM jsonb_array_elements_text(dep->'fieldIds') LOOP
      IF NOT platform.document_granted(scope,replace(operand,':field.',':permission.custom_report_field_'),operand)
      THEN RETURN false; END IF;
      IF operand = dep #>> '{item,counterpartyRelationId}' THEN
        IF NOT EXISTS (
          SELECT FROM jsonb_array_elements(active_app->'relations') r
          JOIN jsonb_array_elements(issued_app->'relations') old_r ON old_r->>'relationId' = r->>'relationId'
          WHERE r->>'relationId' = operand AND r->>'lifecycle' = 'active'
            AND (r - 'label') = (old_r - 'label')
        ) THEN RETURN false; END IF;
        CONTINUE; END IF;
      SELECT value INTO field FROM jsonb_array_elements(active_app->'fields')
        WHERE value->>'fieldId' = operand AND value->>'lifecycle' = 'active' AND value #>> '{entity,targetId}' = entity;
      SELECT value INTO old_field FROM jsonb_array_elements(issued_app->'fields') WHERE value->>'fieldId' = operand;
      IF field IS NULL OR field->'classification' IS DISTINCT FROM old_field->'classification'
        OR field->'fieldType' IS DISTINCT FROM old_field->'fieldType'
        OR field->'reportable' IS DISTINCT FROM old_field->'reportable'
        OR NOT EXISTS (SELECT FROM jsonb_array_elements(q->'selections') selection
          WHERE selection #>> '{field,targetId}' = operand)
      THEN RETURN false; END IF; END LOOP; END LOOP;
  RETURN true; END $$;

CREATE FUNCTION platform.statement_preview_allowed(company uuid,released uuid,surface text,brand jsonb,party uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT platform.document_granted(company::text,'northstar.documents:permission.view','northstar.documents:resource.attachments')
    AND platform.document_granted(company::text,'northstar.documents:permission.download','northstar.documents:resource.attachments')
    AND platform.statement_sources_allowed(company,released,surface,brand,party)
    AND platform.document_record_revision(i.tenant_id,i.environment_id,
      platform.document_storage(i.tenant_id,i.environment_id),'northstar.app:entity.legal_entity','shared',company)
      = (brand #>> '{rows,0,revision}')::bigint
  FROM platform.document_identity() i
$$;

CREATE FUNCTION platform.statement_issue_allowed(company uuid,surface text)
RETURNS boolean LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT platform.document_boundary_granted('northstar.runtime:permission.semantic-operation-boundary',
    'northstar.runtime:gateway.semantic-operation')
    AND platform.document_granted(company::text,replace(surface,':surface.',':permission.issue_statement_'),surface)
$$;

CREATE FUNCTION platform.statement_capture_allowed(c platform.customer_statement_captures, action text)
RETURNS boolean LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT platform.document_granted(c.company_id::text,'northstar.documents:permission.view','northstar.documents:resource.attachments')
    AND platform.document_granted(c.company_id::text,'northstar.documents:permission.' || action,'northstar.documents:resource.attachments')
    AND (action <> 'upload' OR platform.statement_issue_allowed(c.company_id,c.template #>> '{statementSource,accountSurfaceId}'))
    AND platform.statement_sources_allowed(c.company_id,c.release_id,c.template #>> '{statementSource,accountSurfaceId}',
      c.brand->'companySource',c.party_id)
$$;

CREATE FUNCTION platform.statement_header_json(c platform.customer_statement_captures)
RETURNS jsonb LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT jsonb_build_object('id',c.capture_id,'edition',c.edition,'predecessor',c.predecessor,
    'digest',c.digest,'template',c.template,'brand',c.brand,'header',c.header,
    'releaseRoot',r.content_hash)
  FROM platform.tenant_releases r WHERE (r.tenant_id,r.environment_id,r.release_id) =
    (c.tenant_id,c.environment_id,c.release_id)
$$;

CREATE FUNCTION platform.capture_customer_statement(
  company uuid, released uuid, expected_fence bigint, occurrence uuid, predecessor_id uuid,
  party uuid, template jsonb, brand jsonb, header jsonb, lines jsonb, digest text
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE i record; app jsonb; binding jsonb; prior platform.customer_statement_captures;
  kind text; curr text := header->>'currency'; day date := (header #>> '{horizon,businessDate}')::date;
  next_id uuid := gen_random_uuid(); next_edition integer := 1; BEGIN
  SELECT * INTO i FROM platform.document_identity();
  app := platform.document_app(i.tenant_id,i.environment_id,released);
  binding := platform.statement_binding(i.tenant_id,i.environment_id,released,template #>> '{statementSource,accountSurfaceId}');
  kind := binding #>> '{population,counterpartyEntityId}';
  IF current_setting('transaction_isolation') <> 'repeatable read'
    OR i.principal_id IS NULL OR kind IS NULL
    OR NOT EXISTS (SELECT FROM platform.active_release_pointers p WHERE
      (p.tenant_id,p.environment_id,p.release_id,p.fence) = (i.tenant_id,i.environment_id,released,expected_fence) FOR SHARE)
    OR NOT platform.document_granted(company::text,'northstar.documents:permission.view','northstar.documents:resource.attachments')
    OR NOT platform.document_granted(company::text,'northstar.documents:permission.upload','northstar.documents:resource.attachments')
    OR NOT platform.statement_issue_allowed(company,template #>> '{statementSource,accountSurfaceId}')
    OR NOT EXISTS (SELECT FROM jsonb_array_elements(app->'documentTemplateRevisions') rev WHERE rev = template
      AND rev->>'documentKind' = 'customerStatement' AND rev #>> '{format,currency}' = curr
      AND rev #> '{statementSource,companies}' ? company::text)
    OR NOT EXISTS (SELECT FROM jsonb_array_elements(app->'documentTemplatePointers') p
      WHERE p->>'templateId' = template->>'templateId' AND p->>'activeRevisionId' = template->>'revisionId')
    OR NOT platform.statement_sources_allowed(company,released,template #>> '{statementSource,accountSurfaceId}',
      brand->'companySource',party)
    OR platform.document_record_revision(i.tenant_id,i.environment_id,
      platform.document_storage(i.tenant_id,i.environment_id),'northstar.app:entity.legal_entity','shared',company)
        IS DISTINCT FROM (brand #>> '{companySource,rows,0,revision}')::bigint
    OR jsonb_array_length(lines) NOT BETWEEN 1 AND 100
  THEN RAISE EXCEPTION 'This customer statement is unavailable.' USING ERRCODE = 'D0404'; END IF;
  PERFORM platform.lock_current_policy_epoch(i.tenant_id,i.environment_id);
  SELECT * INTO prior FROM platform.customer_statement_captures c
    WHERE (c.tenant_id,c.environment_id,c.company_id,c.occurrence_id) =
      (i.tenant_id,i.environment_id,company,occurrence);
  IF FOUND THEN
    IF (prior.party_type,prior.party_id,prior.currency,prior.predecessor,prior.digest)
      IS DISTINCT FROM (kind,party,curr,predecessor_id,digest)
    THEN RAISE EXCEPTION 'This statement review has different input.' USING ERRCODE = 'D0409'; END IF;
    RETURN prior.capture_id; END IF;
  IF predecessor_id IS NOT NULL THEN
    SELECT * INTO prior FROM platform.customer_statement_captures c
      WHERE (c.tenant_id,c.environment_id,c.company_id,c.capture_id,c.party_type,c.party_id,c.currency,c.business_date) =
        (i.tenant_id,i.environment_id,company,predecessor_id,kind,party,curr,day)
        AND EXISTS (SELECT FROM platform.document_versions v WHERE
          (v.tenant_id,v.environment_id,v.owner_scope,v.entity_id,v.record_id) =
          (c.tenant_id,c.environment_id,company::text,'northstar.documents:entity.customer_statement',c.capture_id));
    IF NOT FOUND THEN RAISE EXCEPTION 'Choose the issued edition to correct.' USING ERRCODE = 'D0409'; END IF;
    next_edition := prior.edition + 1; END IF;
  INSERT INTO platform.customer_statement_captures
    (tenant_id,environment_id,company_id,capture_id,occurrence_id,party_type,party_id,currency,business_date,
     edition,predecessor,release_id,release_fence,issuer_id,digest,template,brand,header)
    VALUES (i.tenant_id,i.environment_id,company,next_id,occurrence,kind,party,curr,day,next_edition,
      predecessor_id,released,expected_fence,i.principal_id,digest,template,brand,header);
  INSERT INTO platform.customer_statement_lines (tenant_id,environment_id,company_id,capture_id,ordinal,line)
    SELECT i.tenant_id,i.environment_id,company,next_id,ordinality,value
      FROM jsonb_array_elements(lines) WITH ORDINALITY;
  RETURN next_id; END $$;

CREATE FUNCTION platform.statement_capture_for_occurrence(company uuid, occurrence uuid, digest text, party uuid, predecessor_id uuid, curr text, template_id text, surface text)
RETURNS uuid LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE i record; c platform.customer_statement_captures; BEGIN
  SELECT * INTO i FROM platform.document_identity();
  SELECT * INTO c FROM platform.customer_statement_captures c_row WHERE
    (c_row.tenant_id,c_row.environment_id,c_row.company_id,c_row.occurrence_id) = (i.tenant_id,i.environment_id,company,occurrence);
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF NOT platform.statement_capture_allowed(c,'upload') THEN
    RAISE EXCEPTION 'This customer statement is unavailable.' USING ERRCODE = 'D0404'; END IF;
  IF (c.digest,c.party_id,c.predecessor,c.currency,c.template->>'templateId',c.template #>> '{statementSource,accountSurfaceId}')
    IS DISTINCT FROM (digest,party,predecessor_id,curr,template_id,surface) THEN
    RAISE EXCEPTION 'This statement review has different input.' USING ERRCODE = 'D0409'; END IF;
  RETURN c.capture_id; END $$;

CREATE FUNCTION platform.read_statement_header(company uuid,capture uuid,action text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT platform.statement_header_json(c) FROM platform.document_identity() i
  JOIN platform.customer_statement_captures c USING (tenant_id,environment_id)
  WHERE (c.company_id,c.capture_id) = (company,capture) AND action IN ('view','upload')
    AND platform.statement_capture_allowed(c,action)
$$;

CREATE FUNCTION platform.read_statement_children(company uuid,capture uuid,action text)
RETURNS TABLE(ordinal integer, line jsonb) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT l.ordinal,l.line FROM platform.document_identity() i
  JOIN platform.customer_statement_captures c USING (tenant_id,environment_id)
  JOIN platform.customer_statement_lines l USING (tenant_id,environment_id,company_id,capture_id)
  WHERE (c.company_id,c.capture_id) = (company,capture) AND action IN ('view','upload')
    AND platform.statement_capture_allowed(c,action)
  ORDER BY l.ordinal
$$;

CREATE FUNCTION platform.list_statement_editions(company uuid,party_kind text,party uuid,curr text)
RETURNS TABLE(id uuid, edition integer, predecessor uuid, date date, currency text, issued boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT c.capture_id,c.edition,c.predecessor,c.business_date,c.currency,v.version_id IS NOT NULL
  FROM platform.document_identity() i JOIN platform.customer_statement_captures c USING (tenant_id,environment_id)
  LEFT JOIN platform.document_versions v ON (v.tenant_id,v.environment_id,v.owner_scope,v.entity_id,v.record_id) =
    (c.tenant_id,c.environment_id,c.company_id::text,'northstar.documents:entity.customer_statement',c.capture_id)
  WHERE (c.company_id,c.party_type,c.party_id) = (company,party_kind,party) AND (curr IS NULL OR c.currency = curr)
    AND platform.statement_capture_allowed(c,'view')
  ORDER BY c.business_date DESC,c.edition DESC LIMIT 100
$$;

-- Register the retained DOCS source alongside the Q0 record source. The
-- standard uploader, scanner, blob, version, audit and receipt still own bytes.
ALTER FUNCTION platform.document_record_revision(uuid,uuid,jsonb,text,text,uuid,text,uuid,boolean,boolean)
  RENAME TO document_module_record_revision;
CREATE FUNCTION platform.document_record_revision(t uuid,e uuid,storage jsonb,entity text,
  scope text,record_key uuid,parent_relation text DEFAULT NULL,parent_key uuid DEFAULT NULL,
  lock_row boolean DEFAULT false,lock_parent boolean DEFAULT false)
RETURNS bigint LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF entity <> 'northstar.documents:entity.customer_statement' THEN
    RETURN platform.document_module_record_revision(t,e,storage,entity,scope,record_key,parent_relation,parent_key,lock_row,lock_parent); END IF;
  IF parent_relation IS NOT NULL OR parent_key IS NOT NULL OR NOT pg_input_is_valid(scope,'uuid')
  THEN RETURN NULL; END IF;
  IF lock_row OR lock_parent THEN
    PERFORM FROM platform.customer_statement_captures c
      WHERE (c.tenant_id,c.environment_id,c.company_id,c.capture_id) = (t,e,scope::uuid,record_key) FOR UPDATE;
  ELSE
    PERFORM FROM platform.customer_statement_captures c
      WHERE (c.tenant_id,c.environment_id,c.company_id,c.capture_id) = (t,e,scope::uuid,record_key); END IF;
  RETURN CASE WHEN FOUND THEN 1::bigint END; END $$;

ALTER FUNCTION platform.document_fields(text,text,text,uuid) RENAME TO document_module_fields;
CREATE FUNCTION platform.document_fields(scope text,entity text,action text,active_release uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF entity <> 'northstar.documents:entity.customer_statement' THEN
    RETURN platform.document_module_fields(scope,entity,action,active_release); END IF;
  IF platform.document_granted(scope,'northstar.documents:permission.view','northstar.documents:resource.attachments')
    AND platform.document_granted(scope,'northstar.documents:permission.' || action,'northstar.documents:resource.attachments')
    AND action IN ('view','download','upload')
    AND (active_release IS NULL OR EXISTS (SELECT FROM platform.document_identity() i
      JOIN platform.active_release_pointers p USING (tenant_id,environment_id)
      WHERE p.release_id = active_release))
    AND (action <> 'upload' OR platform.document_boundary_granted('northstar.runtime:permission.semantic-operation-boundary',
      'northstar.runtime:gateway.semantic-operation'))
  THEN RETURN '{"fields":[],"categories":[]}'::jsonb; END IF;
  RETURN NULL; END $$;

ALTER FUNCTION platform.document_generated_allowed(jsonb,uuid,text,text,uuid,boolean)
  RENAME TO document_module_generated_allowed;
CREATE FUNCTION platform.document_generated_allowed(source jsonb,issued_release uuid,scope text,
  entity text,record_key uuid,verify_revision boolean)
RETURNS boolean LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE i record; c platform.customer_statement_captures; BEGIN
  IF entity <> 'northstar.documents:entity.customer_statement' THEN
    RETURN platform.document_module_generated_allowed(source,issued_release,scope,entity,record_key,verify_revision); END IF;
  IF NOT pg_input_is_valid(scope,'uuid') THEN RETURN false; END IF;
  SELECT * INTO i FROM platform.document_identity();
  SELECT * INTO c FROM platform.customer_statement_captures c_row WHERE
    (c_row.tenant_id,c_row.environment_id,c_row.company_id,c_row.capture_id) = (i.tenant_id,i.environment_id,scope::uuid,record_key);
  RETURN FOUND
    AND (source->>'recordId',source->>'statementDigest',source->>'templateId',source->>'revisionId',
      source->>'renderer',source->>'brandRevision',source->'companyBrandSource',source->'logo')
      IS NOT DISTINCT FROM (record_key::text,c.digest,c.template->>'templateId',c.template->>'revisionId',
        'pdfkit-0.17.2/quickjs/v1',c.brand->>'revision',c.brand->'companySource','null'::jsonb)
    AND source->>'releaseRoot' = platform.statement_header_json(c)->>'releaseRoot'
    AND platform.statement_capture_allowed(c,CASE WHEN verify_revision THEN 'upload' ELSE 'view' END); END $$;

CREATE FUNCTION platform.statement_publication_receipt(company uuid,capture uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT platform.document_metadata(v,b.content_type,b.byte_length)
  FROM platform.document_identity() i JOIN platform.customer_statement_captures c USING (tenant_id,environment_id)
  JOIN platform.document_versions v ON (v.tenant_id,v.environment_id,v.owner_scope,v.entity_id,v.record_id) =
    (c.tenant_id,c.environment_id,c.company_id::text,'northstar.documents:entity.customer_statement',c.capture_id)
  JOIN platform.document_blobs b ON (b.tenant_id,b.environment_id,b.owner_scope,b.digest) =
    (v.tenant_id,v.environment_id,v.owner_scope,v.digest)
  WHERE (c.company_id,c.capture_id) = (company,capture) AND platform.statement_capture_allowed(c,'upload')
$$;

CREATE FUNCTION platform.publish_customer_statement(company uuid,capture uuid,upload uuid,hash text,
  policy text,released uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE i record; c platform.customer_statement_captures; receipt jsonb; BEGIN
  SELECT * INTO i FROM platform.document_identity();
  SELECT * INTO c FROM platform.customer_statement_captures c_row WHERE
    (c_row.tenant_id,c_row.environment_id,c_row.company_id,c_row.capture_id) = (i.tenant_id,i.environment_id,company,capture) FOR UPDATE;
  IF NOT FOUND OR NOT platform.statement_capture_allowed(c,'upload') THEN
    RAISE EXCEPTION 'This customer statement is unavailable.' USING ERRCODE = 'D0404'; END IF;
  receipt := platform.statement_publication_receipt(company,capture);
  IF receipt IS NOT NULL THEN RETURN receipt; END IF;
  IF NOT EXISTS (SELECT FROM platform.document_upload_staging s WHERE
    (s.tenant_id,s.environment_id,s.principal_id,s.upload_id,s.owner_scope,s.entity_id,s.record_id,s.digest) =
    (i.tenant_id,i.environment_id,i.principal_id,upload,company::text,
      'northstar.documents:entity.customer_statement',capture,hash))
  THEN RAISE EXCEPTION 'This statement publication is unavailable.' USING ERRCODE = 'D0404'; END IF;
  RETURN platform.publish_document_upload(upload,hash,policy,released,1,NULL,NULL); END $$;

CREATE FUNCTION platform.download_customer_statement(company uuid,capture uuid)
RETURNS TABLE(metadata jsonb,bytes bytea) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT d.metadata,d.bytes FROM platform.document_identity() i
  JOIN platform.document_versions v USING (tenant_id,environment_id)
  CROSS JOIN LATERAL platform.read_document_version(v.owner_scope,v.entity_id,v.record_id,v.link_id,v.version_id) d
  WHERE (v.owner_scope,v.entity_id,v.record_id) = (company::text,'northstar.documents:entity.customer_statement',capture)
$$;

REVOKE ALL ON FUNCTION platform.statement_lock_view(uuid,uuid,bigint,text),
  platform.statement_preview_allowed(uuid,uuid,text,jsonb,uuid),
  platform.statement_binding(uuid,uuid,uuid,text), platform.statement_sources_allowed(uuid,uuid,text,jsonb,uuid),
  platform.statement_issue_allowed(uuid,text),
  platform.statement_capture_allowed(platform.customer_statement_captures,text),
  platform.statement_header_json(platform.customer_statement_captures),
  platform.capture_customer_statement(uuid,uuid,bigint,uuid,uuid,uuid,jsonb,jsonb,jsonb,jsonb,text),
  platform.statement_capture_for_occurrence(uuid,uuid,text,uuid,uuid,text,text,text),
  platform.read_statement_header(uuid,uuid,text), platform.read_statement_children(uuid,uuid,text),
  platform.list_statement_editions(uuid,text,uuid,text),
  platform.document_record_revision(uuid,uuid,jsonb,text,text,uuid,text,uuid,boolean,boolean),
  platform.document_fields(text,text,text,uuid), platform.document_generated_allowed(jsonb,uuid,text,text,uuid,boolean),
  platform.statement_publication_receipt(uuid,uuid),
  platform.publish_customer_statement(uuid,uuid,uuid,text,text,uuid), platform.download_customer_statement(uuid,uuid)
FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.statement_lock_view(uuid,uuid,bigint,text),
  platform.statement_preview_allowed(uuid,uuid,text,jsonb,uuid),
  platform.capture_customer_statement(uuid,uuid,bigint,uuid,uuid,uuid,jsonb,jsonb,jsonb,jsonb,text),
  platform.statement_capture_for_occurrence(uuid,uuid,text,uuid,uuid,text,text,text),
  platform.read_statement_header(uuid,uuid,text), platform.read_statement_children(uuid,uuid,text),
  platform.list_statement_editions(uuid,text,uuid,text), platform.statement_publication_receipt(uuid,uuid),
  platform.publish_customer_statement(uuid,uuid,uuid,text,text,uuid), platform.download_customer_statement(uuid,uuid)
TO north_star_runtime;
