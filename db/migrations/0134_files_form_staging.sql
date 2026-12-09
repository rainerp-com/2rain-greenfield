-- FILES-STAGING slice 1 (docs/design-notes/FILES-STAGING.md §5 items 1-6). A file added
-- on an unsaved create or edit form is staged privately for its uploader and claimed by
-- the record write at Save, inside that write's transaction. Form-stage refusals carry a
-- stable FILES_* reason key in the HINT; the message is the sentence shown to the person.

-- 1. Stage kinds. Every existing writer (detail-page uploads, generated PDFs, customer
-- statements and contact uploads) inserts without a kind and stays an 'attach' stage.
ALTER TABLE platform.document_upload_staging
  ADD COLUMN stage_kind text NOT NULL DEFAULT 'attach',
  ADD CONSTRAINT document_stage_kind CHECK (stage_kind IN ('attach','formCreate','formEdit')),
  ADD CONSTRAINT document_form_stage_shape CHECK (
    stage_kind = 'attach' OR (field_id IS NOT NULL AND generated_source IS NULL));
CREATE INDEX document_upload_staging_form_live ON platform.document_upload_staging
  (tenant_id, environment_id, principal_id) WHERE retired_at IS NULL AND stage_kind <> 'attach';

-- 2. Presence by identity alone. document_record_revision answers NULL for absent,
-- archived, other-company and unknown alike, so it cannot prove absence. This probe
-- ignores company and archive and raises for anything but an active dedicated table.
CREATE FUNCTION platform.document_record_exists(t uuid, e uuid, storage jsonb, entity text, record_key uuid)
RETURNS boolean LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE target jsonb; found boolean; BEGIN
  SELECT value INTO target FROM jsonb_array_elements(storage->'entities')
    WHERE value->>'entityId' = entity AND value->>'lifecycle' = 'active';
  IF target->>'storageClass' IS DISTINCT FROM 'dedicatedTable' OR record_key IS NULL THEN
    RAISE EXCEPTION 'Unavailable document record' USING ERRCODE = 'D0404', HINT = 'FILES_FIELD_UNAVAILABLE'; END IF;
  EXECUTE format('SELECT EXISTS (SELECT FROM north_star_module.%I
    WHERE tenant_id = $1 AND environment_id = $2 AND %I = $3)',
    target->>'physicalTableName', target #>> '{recordIdentity,column}')
    INTO STRICT found USING t, e, record_key;
  RETURN found; END $$;

-- The stored company of a live record, read by identity only and never from a request:
-- 'shared' for a record type without a company, NULL when absent or archived.
CREATE FUNCTION platform.document_record_scope(t uuid, e uuid, storage jsonb, entity text, record_key uuid)
RETURNS text LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE target jsonb; stored text; BEGIN
  SELECT value INTO target FROM jsonb_array_elements(storage->'entities')
    WHERE value->>'entityId' = entity AND value->>'lifecycle' = 'active';
  IF target->>'storageClass' IS DISTINCT FROM 'dedicatedTable' THEN RETURN NULL; END IF;
  EXECUTE format('SELECT %s FROM north_star_module.%I
    WHERE tenant_id = $1 AND environment_id = $2 AND %I = $3 AND %I IS NULL',
    CASE WHEN target ? 'legalEntity' THEN format('%I::text', target #>> '{legalEntity,column}') ELSE '''shared''' END,
    target->>'physicalTableName', target #>> '{recordIdentity,column}', target #>> '{archive,archivedAtColumn}')
    INTO STRICT stored USING t, e, record_key;
  RETURN stored;
EXCEPTION WHEN no_data_found OR too_many_rows OR undefined_table OR undefined_column THEN RETURN NULL; END $$;

-- Someone who cannot create the record type in this company cannot fill staging for it.
CREATE FUNCTION platform.document_create_granted(scope text, entity text)
RETURNS boolean LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (
    SELECT FROM platform.document_identity() i
    CROSS JOIN LATERAL jsonb_array_elements(platform.document_app(i.tenant_id, i.environment_id)->'operations') op
    JOIN LATERAL jsonb_array_elements(platform.document_app(i.tenant_id, i.environment_id)->'permissions') perm
      ON perm->>'permissionId' = op #>> '{permission,targetId}'
    WHERE op->>'lifecycle' = 'active' AND op->>'tier' = 'o0'
      AND op #>> '{effect,kind}' = 'createRecordEffect' AND op #>> '{effect,entity,targetId}' = entity
      AND perm->>'lifecycle' = 'active'
      AND platform.document_granted(scope, perm->>'permissionId', perm #>> '{resource,targetId}'))
$$;

REVOKE ALL ON FUNCTION platform.document_record_exists(uuid,uuid,jsonb,text,uuid),
  platform.document_record_scope(uuid,uuid,jsonb,text,uuid),
  platform.document_create_granted(text,text) FROM PUBLIC;

-- 3. Staging by kind. 'attach' keeps its record rule, messages and 24-hour expiry. Form
-- kinds expire after 2 hours. The staging limits are the named constants at the top of
-- stage_document_upload and nowhere else (ADR-0078 D5, orchestrator ruling 2026-12-06):
-- of the 40 MiB tenant cap, a form stage is admitted only while form stages plus the file
-- stay within 12 MiB AND stages of every kind plus the file stay within 20 MiB. The 20 MiB
-- share also counts staff attach stages, including dead ones (a rejected scan or a refused
-- publish) until their 24 h expiry; no minimum is promised to customer (contact) uploads.
-- One uploader's form stages: 10 MiB; one form file: 10 MiB.
DROP FUNCTION platform.stage_document_upload(text,text,uuid,uuid,text,text,text,text,bytea,jsonb);

CREATE FUNCTION platform.stage_document_upload(scope text, entity text, record_key uuid, upload uuid, field text,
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
  fields := platform.document_fields(scope, entity, 'upload');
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
        AND platform.document_generated_allowed(v.generated_source,v.release_id,scope,entity,record_key,false)
        AND EXISTS (SELECT FROM platform.document_file_policy(fields,v.field_id,v.category_id,b.content_type,b.byte_length) admitted
          WHERE admitted IS NOT NULL AND (admitted->>'retention') IS NOT DISTINCT FROM v.retention_class);
    IF FOUND THEN RETURN receipt; END IF;
    IF (s.authority_fence,s.authority_policy_version) IS DISTINCT FROM (fence_now,policy_now)
       OR platform.document_generated_allowed(s.generated_source,release_now,scope,entity,record_key,true) IS DISTINCT FROM true THEN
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
    OR platform.document_generated_allowed(source,release_now,scope,entity,record_key,true) IS DISTINCT FROM true) THEN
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

REVOKE ALL ON FUNCTION platform.stage_document_upload(text,text,uuid,uuid,text,text,text,text,bytea,jsonb,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.stage_document_upload(text,text,uuid,uuid,text,text,text,text,bytea,jsonb,text) TO north_star_runtime;

-- 4. The scanner's record rule by kind: a create-form stage names a record that does not
-- exist yet; every other stage names a live record in its own company.
CREATE OR REPLACE FUNCTION platform.document_scan_stage(t uuid,e uuid,p uuid,upload uuid,hash text)
RETURNS platform.document_upload_staging LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ DECLARE
  s platform.document_upload_staging; fence_now bigint; policy_now bigint; record_ok boolean; got boolean; BEGIN
  IF current_setting('transaction_isolation') <> 'read committed' THEN
    RAISE EXCEPTION 'Document screening requires READ COMMITTED' USING ERRCODE = '25001'; END IF;
  -- Match publication's lock order. The scanner role has no request identity;
  -- the exact staged uploader and the locked policy epoch bind its authority.
  SELECT fence INTO fence_now FROM platform.active_release_pointers
    WHERE (tenant_id,environment_id) = (t,e) FOR SHARE;
  SELECT policy_version INTO policy_now FROM platform.current_policy_epochs
    WHERE (tenant_id,environment_id) = (t,e) FOR SHARE;
  SELECT * INTO s FROM platform.document_upload_staging WHERE
    (tenant_id,environment_id,principal_id,upload_id,digest) = (t,e,p,upload,hash) FOR UPDATE;
  got := FOUND;
  IF got AND s.stage_kind = 'formCreate' THEN
    record_ok := NOT platform.document_record_exists(t,e,platform.document_storage(t,e),s.entity_id,s.record_id);
  ELSIF got THEN
    record_ok := platform.document_record_revision(t,e,platform.document_storage(t,e),
      s.entity_id,s.owner_scope,s.record_id) IS NOT NULL; END IF;
  IF NOT got OR fence_now IS NULL
     OR (s.authority_fence,s.authority_policy_version) IS DISTINCT FROM (fence_now,coalesce(policy_now,0))
     OR record_ok IS NOT TRUE THEN
    RAISE EXCEPTION 'Unavailable stage' USING ERRCODE = 'D0409', HINT = 'FILES_STAGE_GONE'; END IF;
  RETURN s; END $$;

-- 5. One publication core, two callers. The core is today's publish body: field and
-- category policy, fence and policy epoch, the clean verdict for the supplied scanner
-- policy, the stored-byte quota, field and category counts, then blob, version, audit
-- and stage retirement. Callers take the locks first (pointer, epoch, record row,
-- documents advisory lock, stage row). Refusals keep their messages and gain a key.
-- The serving signature's category_limit and retention arrive here and are never used:
-- the count and the retention class come from the verified Documents projection.
CREATE FUNCTION platform.document_publish_stage(s platform.document_upload_staging, hash text, policy text,
  active_release uuid, stored_revision bigint, expected_revision bigint, fence_now bigint, policy_now bigint,
  category_limit integer, retention text)
RETURNS jsonb LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ DECLARE
  i record; fields jsonb; file_policy jsonb; receipt jsonb; published platform.document_versions; BEGIN
  SELECT * INTO i FROM platform.document_identity();
  fields := platform.document_fields(s.owner_scope, s.entity_id, 'upload', active_release);
  IF fields IS NULL THEN RAISE EXCEPTION 'Unavailable file field' USING ERRCODE = 'D0404', HINT = 'FILES_FIELD_UNAVAILABLE'; END IF;
  SELECT platform.document_metadata(v,b.content_type,b.byte_length) INTO receipt FROM platform.document_versions v
    JOIN platform.document_blobs b USING (tenant_id,environment_id,owner_scope,digest)
    WHERE (v.tenant_id,v.environment_id,v.upload_id) = (i.tenant_id,i.environment_id,s.upload_id)
      AND platform.document_generated_allowed(v.generated_source,v.release_id,s.owner_scope,s.entity_id,s.record_id,false)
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
  IF platform.document_generated_allowed(s.generated_source,active_release,s.owner_scope,s.entity_id,s.record_id,true)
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

REVOKE ALL ON FUNCTION platform.document_publish_stage(platform.document_upload_staging,text,text,uuid,bigint,bigint,bigint,bigint,integer,text) FROM PUBLIC;

-- Keep the serving function's existing arguments for file-only readers. It publishes
-- 'attach' stages only: a form stage is published by its record's own write.
CREATE OR REPLACE FUNCTION platform.publish_document_upload(upload uuid, hash text, policy text, active_release uuid,
  revision bigint, category_limit integer, retention text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ DECLARE
  i record; s platform.document_upload_staging; stored_revision bigint; fence_now bigint; policy_now bigint; BEGIN
  IF current_setting('transaction_isolation') <> 'read committed' THEN
    RAISE EXCEPTION 'Document publication requires READ COMMITTED' USING ERRCODE = '25001'; END IF;
  SELECT * INTO i FROM platform.document_identity();
  SELECT fence INTO fence_now FROM platform.active_release_pointers
    WHERE (tenant_id,environment_id) = (i.tenant_id,i.environment_id) FOR SHARE;
  policy_now := platform.lock_current_policy_epoch(i.tenant_id,i.environment_id);
  SELECT * INTO STRICT s FROM platform.document_upload_staging
    WHERE (tenant_id,environment_id,principal_id,upload_id,digest) = (i.tenant_id,i.environment_id,i.principal_id,upload,hash);
  IF s.stage_kind <> 'attach' THEN
    RAISE EXCEPTION 'Unavailable staged upload authority' USING ERRCODE = 'D0404', HINT = 'FILES_STAGE_GONE'; END IF;
  stored_revision := platform.document_record_revision(i.tenant_id, i.environment_id,
    platform.document_storage(i.tenant_id, i.environment_id), s.entity_id,s.owner_scope,s.record_id,
    lock_row => true, lock_parent => s.generated_source IS NOT NULL);
  IF stored_revision IS NULL THEN
    RAISE EXCEPTION 'Unavailable document record' USING ERRCODE = 'D0404'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('documents:' || i.tenant_id || ':' || i.environment_id, 0));
  SELECT * INTO STRICT s FROM platform.document_upload_staging
    WHERE (tenant_id,environment_id,principal_id,upload_id,digest) = (i.tenant_id,i.environment_id,i.principal_id,upload,hash) FOR UPDATE;
  RETURN platform.document_publish_stage(s, hash, policy, active_release, stored_revision, revision, fence_now, policy_now,
    category_limit, retention); END $$;

-- The claim, run by the record write after RESET ROLE in its own transaction, so the
-- written row's lock is held and any refusal rolls the whole write back. The company is
-- the stored row's, read under its lock; the request never names it. Each stage is looked
-- up by the caller's own principal. Removals arrive with FILES-STAGING slice 4; until
-- then a non-empty removals list is refused, never ignored.
CREATE FUNCTION platform.apply_form_documents(entity text, record_key uuid, operation_kind text,
  removals jsonb, claims jsonb, active_release uuid, scan_policy_version text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ DECLARE
  i record; s platform.document_upload_staging; claim record; storage jsonb; stored_scope text;
  stored_revision bigint; fence_now bigint; policy_now bigint; release_now uuid; receipt jsonb;
  receipts jsonb := '[]'::jsonb; verdict_policy text;
  wanted text := CASE operation_kind WHEN 'create' THEN 'formCreate' WHEN 'update' THEN 'formEdit' END; BEGIN
  IF current_setting('transaction_isolation') <> 'read committed' THEN
    RAISE EXCEPTION 'Document publication requires READ COMMITTED' USING ERRCODE = '25001'; END IF;
  IF wanted IS NULL OR (removals IS NOT NULL AND jsonb_typeof(removals) <> 'array')
     OR (claims IS NOT NULL AND jsonb_typeof(claims) <> 'array') THEN
    RAISE EXCEPTION 'You can''t add files to this field.' USING ERRCODE = 'D0404', HINT = 'FILES_FIELD_UNAVAILABLE'; END IF;
  IF jsonb_array_length(coalesce(removals,'[]'::jsonb)) > 0 THEN
    RAISE EXCEPTION 'Removing files isn''t available yet. Save without removing, then try again.'
      USING ERRCODE = 'D0409', HINT = 'FILES_REMOVE_NOT_YET'; END IF;
  IF jsonb_array_length(coalesce(claims,'[]'::jsonb)) = 0 THEN RETURN receipts; END IF;
  IF jsonb_array_length(claims) > 100 OR EXISTS (SELECT FROM jsonb_array_elements(claims) c
      WHERE jsonb_typeof(c) <> 'object' OR coalesce(jsonb_typeof(c->'fieldId'),'') <> 'string'
        OR NOT coalesce(pg_input_is_valid(c->>'stageId','uuid'),false)) THEN
    RAISE EXCEPTION 'One of your files is no longer waiting to be saved. Add it again, then save.'
      USING ERRCODE = 'D0409', HINT = 'FILES_STAGE_GONE'; END IF;
  IF scan_policy_version IS NULL OR scan_policy_version = '' THEN
    RAISE EXCEPTION 'File uploads are off until a malware scanner is set up. You can save without files.'
      USING ERRCODE = 'D0503', HINT = 'FILES_SCANNER_OFF'; END IF;
  SELECT * INTO i FROM platform.document_identity();
  SELECT fence,release_id INTO fence_now,release_now FROM platform.active_release_pointers
    WHERE (tenant_id,environment_id) = (i.tenant_id,i.environment_id) FOR SHARE;
  policy_now := platform.lock_current_policy_epoch(i.tenant_id,i.environment_id);
  storage := platform.document_storage(i.tenant_id, i.environment_id);
  stored_scope := platform.document_record_scope(i.tenant_id, i.environment_id, storage, entity, record_key);
  stored_revision := platform.document_record_revision(i.tenant_id, i.environment_id, storage, entity,
    stored_scope, record_key, lock_row => true);
  IF stored_revision IS NULL THEN
    RAISE EXCEPTION 'You can''t add files to this field.' USING ERRCODE = 'D0404', HINT = 'FILES_FIELD_UNAVAILABLE'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('documents:' || i.tenant_id || ':' || i.environment_id, 0));
  FOR claim IN SELECT c->>'fieldId' AS field_id, (c->>'stageId')::uuid AS stage_id
      FROM jsonb_array_elements(claims) c ORDER BY (c->>'stageId')::uuid LOOP
    SELECT * INTO s FROM platform.document_upload_staging x
      WHERE (x.tenant_id,x.environment_id,x.principal_id,x.upload_id) = (i.tenant_id,i.environment_id,i.principal_id,claim.stage_id)
      FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'One of your files is no longer waiting to be saved. Add it again, then save.'
        USING ERRCODE = 'D0409', HINT = 'FILES_STAGE_GONE'; END IF;
    -- Receipt first: the same stage named again, or a replayed Save, returns its link.
    SELECT platform.document_metadata(v,b.content_type,b.byte_length) INTO receipt FROM platform.document_versions v
      JOIN platform.document_blobs b USING (tenant_id,environment_id,owner_scope,digest)
      WHERE (v.tenant_id,v.environment_id,v.upload_id) = (i.tenant_id,i.environment_id,s.upload_id)
        AND (v.entity_id,v.record_id,v.owner_scope,v.field_id) = (entity,record_key,stored_scope,claim.field_id)
        AND s.stage_kind = wanted;
    IF FOUND THEN receipts := receipts || jsonb_build_array(receipt); CONTINUE; END IF;
    IF s.retired_at IS NOT NULL OR s.expires_at <= clock_timestamp()
       OR s.stage_kind IS DISTINCT FROM wanted
       OR (s.entity_id,s.field_id,s.record_id) IS DISTINCT FROM (entity,claim.field_id,record_key) THEN
      RAISE EXCEPTION 'One of your files is no longer waiting to be saved. Add it again, then save.'
        USING ERRCODE = 'D0409', HINT = 'FILES_STAGE_GONE'; END IF;
    IF s.owner_scope IS DISTINCT FROM stored_scope THEN
      RAISE EXCEPTION 'These files were added for a different company. Remove them and add them again.'
        USING ERRCODE = 'D0409', HINT = 'FILES_WRONG_COMPANY'; END IF;
    -- The verdict must be for the scanner policy the writer holds now, never the row's own.
    verdict_policy := scan_policy_version;
    IF s.scan_clean IS FALSE THEN
      RAISE EXCEPTION 'This file did not pass the safety check and was not added.'
        USING ERRCODE = 'D0422', HINT = 'FILES_SCAN_REJECTED'; END IF;
    IF active_release IS DISTINCT FROM release_now OR s.scan_clean IS NULL
       OR s.scan_policy IS DISTINCT FROM verdict_policy THEN
      RAISE EXCEPTION 'The app, your access or the safety check changed while you were filling in the form. Add the files again, then save.'
        USING ERRCODE = 'D0409', HINT = 'FILES_STAGE_STALE'; END IF;
    receipts := receipts || jsonb_build_array(platform.document_publish_stage(s, s.digest, verdict_policy,
      active_release, stored_revision, stored_revision, fence_now, policy_now, NULL, NULL)); END LOOP;
  RETURN receipts; END $$;

-- 6. The tile's "x": retire the caller's own unclaimed form stage at once. Unknown,
-- foreign, detail-page and already-claimed ids answer the same not found. A stage a running
-- scan holds is not waited for (the documents lock is held here): a retryable refusal.
CREATE FUNCTION platform.unstage_document_upload(upload uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ DECLARE
  i record; s platform.document_upload_staging; BEGIN
  SELECT * INTO i FROM platform.document_identity();
  PERFORM pg_advisory_xact_lock(hashtextextended('documents:' || i.tenant_id || ':' || i.environment_id, 0));
  SELECT * INTO s FROM platform.document_upload_staging x
    WHERE (x.tenant_id,x.environment_id,x.principal_id,x.upload_id) = (i.tenant_id,i.environment_id,i.principal_id,upload)
      AND x.stage_kind <> 'attach'
      AND NOT EXISTS (SELECT FROM platform.document_versions v
        WHERE (v.tenant_id,v.environment_id,v.upload_id) = (x.tenant_id,x.environment_id,x.upload_id))
    FOR UPDATE SKIP LOCKED;
  IF NOT FOUND AND EXISTS (SELECT FROM platform.document_upload_staging x
      WHERE (x.tenant_id,x.environment_id,x.upload_id,x.principal_id) = (i.tenant_id,i.environment_id,upload,i.principal_id)
        AND x.stage_kind <> 'attach' AND x.retired_at IS NULL) THEN
    RAISE EXCEPTION 'This file is still being checked. Try again in a moment.'
      USING ERRCODE = 'D0409', HINT = 'FILES_BUSY'; END IF;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'One of your files is no longer waiting to be saved. Add it again, then save.'
      USING ERRCODE = 'D0404', HINT = 'FILES_STAGE_GONE'; END IF;
  UPDATE platform.document_upload_staging x SET bytes = NULL, retired_at = clock_timestamp()
    WHERE (x.tenant_id,x.environment_id,x.upload_id) = (s.tenant_id,s.environment_id,s.upload_id)
      AND x.retired_at IS NULL; END $$;

-- 8. Grants (items 1-6 only): the serving entry points to north_star_runtime alone; no
-- grant to north_star_module_runtime changes. The internals stay definer-only.
REVOKE ALL ON FUNCTION platform.apply_form_documents(text,uuid,text,jsonb,jsonb,uuid,text),
  platform.unstage_document_upload(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.apply_form_documents(text,uuid,text,jsonb,jsonb,uuid,text),
  platform.unstage_document_upload(uuid) TO north_star_runtime;
