-- FILL-FROM-FILE slice 1 (docs/design-notes/FILL-FROM-FILE.md §5, §6; design read A1, A2, A8).
-- A 'read' stage is a file that belongs to no record yet: the person drops it on a form's
-- "Fill from file" button, the scanner checks it, the AI reads it, and its bytes are retired
-- when the fill ends. It is never claimed by a record write. One append-only fill log row
-- records each file batch sent to the AI provider (the audit row) and each fill's usage.

-- 1. Shape. record_id becomes nullable for 'read' only; every other kind keeps it through
-- the CHECK. A read stage has no record, no field, no category and no generated source.
ALTER TABLE platform.document_upload_staging
  ALTER COLUMN record_id DROP NOT NULL,
  DROP CONSTRAINT document_stage_kind,
  ADD CONSTRAINT document_stage_kind CHECK (stage_kind IN ('attach','formCreate','formEdit','read')),
  DROP CONSTRAINT document_form_stage_shape,
  ADD CONSTRAINT document_form_stage_shape CHECK (
    CASE stage_kind
      WHEN 'attach' THEN record_id IS NOT NULL
      WHEN 'read' THEN record_id IS NULL AND field_id IS NULL AND category_id IS NULL AND generated_source IS NULL
      ELSE record_id IS NOT NULL AND field_id IS NOT NULL AND generated_source IS NULL END);

-- 2. The form pool and the 20 MiB share no longer count read stages (A2): a fill never
-- blocks another person's Files-field upload. 'read' is refused here as before (the kind
-- list), so a record write can never stage or claim it. Every other line is 0136's.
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
          AND x.retired_at IS NULL AND x.stage_kind IN ('formCreate','formEdit')) + octet_length(payload) > uploader_cap THEN
      RAISE EXCEPTION 'You have too many files waiting to be saved. Save or remove some, then try again.'
        USING ERRCODE = 'D0413', HINT = 'FILES_MY_STAGING_FULL'; END IF;
    IF (SELECT coalesce(sum(x.byte_length),0) FROM platform.document_upload_staging x
        WHERE (x.tenant_id,x.environment_id) = (i.tenant_id,i.environment_id)
          AND x.retired_at IS NULL AND x.stage_kind IN ('formCreate','formEdit')) + octet_length(payload) > form_pool
       OR (SELECT coalesce(sum(x.byte_length),0) FROM platform.document_upload_staging x
        WHERE (x.tenant_id,x.environment_id) = (i.tenant_id,i.environment_id)
          AND x.retired_at IS NULL AND x.stage_kind <> 'read') + octet_length(payload) > shared_cap THEN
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

-- 3. The scanner's record rule by kind: a read stage has no record rule; uploader, digest,
-- fence and policy epoch bind it as they bind every other kind.
CREATE OR REPLACE FUNCTION platform.document_scan_stage(t uuid,e uuid,p uuid,upload uuid,hash text)
RETURNS platform.document_upload_staging LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ DECLARE
  s platform.document_upload_staging; fence_now bigint; policy_now bigint; record_ok boolean; got boolean; BEGIN
  IF current_setting('transaction_isolation') <> 'read committed' THEN
    RAISE EXCEPTION 'Document screening requires READ COMMITTED' USING ERRCODE = '25001'; END IF;
  SELECT fence INTO fence_now FROM platform.active_release_pointers
    WHERE (tenant_id,environment_id) = (t,e) FOR SHARE;
  SELECT policy_version INTO policy_now FROM platform.current_policy_epochs
    WHERE (tenant_id,environment_id) = (t,e) FOR SHARE;
  SELECT * INTO s FROM platform.document_upload_staging WHERE
    (tenant_id,environment_id,principal_id,upload_id,digest) = (t,e,p,upload,hash) FOR UPDATE;
  got := FOUND;
  IF got AND s.stage_kind = 'read' THEN
    record_ok := s.record_id IS NULL;
  ELSIF got AND s.stage_kind = 'formCreate' THEN
    record_ok := NOT platform.document_record_exists(t,e,platform.document_storage(t,e),s.entity_id,s.record_id);
  ELSIF got THEN
    record_ok := platform.document_record_revision(t,e,platform.document_storage(t,e),
      s.entity_id,s.owner_scope,s.record_id) IS NOT NULL; END IF;
  IF NOT got OR fence_now IS NULL
     OR (s.authority_fence,s.authority_policy_version) IS DISTINCT FROM (fence_now,coalesce(policy_now,0))
     OR record_ok IS NOT TRUE THEN
    RAISE EXCEPTION 'Unavailable stage' USING ERRCODE = 'D0409', HINT = 'FILES_STAGE_GONE'; END IF;
  RETURN s; END $$;

-- 4. Someone who can run no operation on this record type in this company cannot stage a
-- file to fill its forms. The serving route checks the exact form's operation first; this
-- is the storage's own floor.
CREATE FUNCTION platform.document_operation_granted(scope text, entity text)
RETURNS boolean LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (
    SELECT FROM platform.document_identity() i
    CROSS JOIN LATERAL jsonb_array_elements(platform.document_app(i.tenant_id, i.environment_id)->'operations') op
    JOIN LATERAL jsonb_array_elements(platform.document_app(i.tenant_id, i.environment_id)->'permissions') perm
      ON perm->>'permissionId' = op #>> '{permission,targetId}'
    WHERE op->>'lifecycle' = 'active' AND op->>'tier' = 'o0'
      AND op #>> '{effect,entity,targetId}' = entity
      AND perm->>'lifecycle' = 'active'
      AND platform.document_granted(scope, perm->>'permissionId', perm #>> '{resource,targetId}'))
$$;
REVOKE ALL ON FUNCTION platform.document_operation_granted(text,text) FROM PUBLIC;

-- 5. The read stage's own writer and its own pool (A2). The limits are the named constants
-- here and nowhere else. Reads still sit under 0136's 40 MiB tenant cap.
CREATE FUNCTION platform.stage_read_upload(scope text, entity text, upload uuid, filename text, mime text, payload bytea)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ DECLARE
  i record; s platform.document_upload_staging; fence_now bigint; policy_now bigint;
  hash text := encode(sha256(payload), 'hex');
  tenant_cap CONSTANT bigint := 41943040;    -- 40 MiB: every stage of every kind (0136)
  read_pool CONSTANT bigint := 16777216;     -- 16 MiB: read stages of the whole business
  reader_cap CONSTANT bigint := 12582912;    -- 12 MiB: one person's read stages
  read_file_max CONSTANT bigint := 10485760; -- 10 MiB: one file to fill a form from
  reader_files CONSTANT integer := 5; BEGIN  -- 5: one person's live read stages (one fill)
  IF current_setting('transaction_isolation') <> 'read committed' THEN
    RAISE EXCEPTION 'Document staging requires READ COMMITTED' USING ERRCODE = '25001'; END IF;
  SELECT * INTO i FROM platform.document_identity();
  SELECT fence INTO fence_now FROM platform.active_release_pointers
    WHERE (tenant_id,environment_id) = (i.tenant_id,i.environment_id) FOR SHARE;
  policy_now := platform.lock_current_policy_epoch(i.tenant_id,i.environment_id);
  IF i.principal_id IS NULL OR scope IS NULL OR entity IS NULL
     OR NOT platform.document_operation_granted(scope, entity) THEN
    RAISE EXCEPTION 'You can''t fill this form from a file.' USING ERRCODE = 'D0404', HINT = 'FILL_UNAVAILABLE'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('documents:' || i.tenant_id || ':' || i.environment_id, 0));
  SELECT * INTO s FROM platform.document_upload_staging
    WHERE (tenant_id,environment_id,upload_id) = (i.tenant_id,i.environment_id,upload);
  IF FOUND THEN
    IF (s.principal_id,s.owner_scope,s.entity_id,s.file_name,s.digest,s.content_type,s.stage_kind)
       IS DISTINCT FROM (i.principal_id,scope,entity,filename,hash,mime,'read') THEN
      RAISE EXCEPTION 'This upload ID already has different input.' USING ERRCODE = 'D0409', HINT = 'FILES_STAGE_GONE'; END IF;
    RETURN; END IF;
  PERFORM platform.retire_document_upload_staging(NULL);
  -- A fill stages its files and reads them within seconds, and every exit of the fill
  -- retires them. A live read stage of this person staged more than 5 minutes ago was
  -- left by a closed page or a crashed browser: staging frees it, so nobody is locked
  -- out of the 5-file allowance by their own earlier attempt. A stage a running scan
  -- holds is skipped, never waited for.
  UPDATE platform.document_upload_staging x SET bytes = NULL, retired_at = clock_timestamp()
    WHERE (x.tenant_id,x.environment_id,x.upload_id) IN (SELECT y.tenant_id,y.environment_id,y.upload_id
      FROM platform.document_upload_staging y
      WHERE (y.tenant_id,y.environment_id,y.principal_id,y.stage_kind) = (i.tenant_id,i.environment_id,i.principal_id,'read')
        AND y.retired_at IS NULL AND y.expires_at < clock_timestamp() + interval '55 minutes'
      FOR UPDATE OF y SKIP LOCKED);
  IF octet_length(payload) > read_file_max THEN
    RAISE EXCEPTION 'This file is too large to fill a form from (10 MB at most).'
      USING ERRCODE = 'D0413', HINT = 'FILL_FILE_TOO_BIG'; END IF;
  IF (SELECT count(*) FROM platform.document_upload_staging x
      WHERE (x.tenant_id,x.environment_id,x.principal_id,x.stage_kind) = (i.tenant_id,i.environment_id,i.principal_id,'read')
        AND x.retired_at IS NULL) >= reader_files
     OR (SELECT coalesce(sum(x.byte_length),0) FROM platform.document_upload_staging x
      WHERE (x.tenant_id,x.environment_id,x.principal_id,x.stage_kind) = (i.tenant_id,i.environment_id,i.principal_id,'read')
        AND x.retired_at IS NULL) + octet_length(payload) > reader_cap THEN
    RAISE EXCEPTION 'You are already filling from as many files as one fill takes. Finish or close that fill, then try again.'
      USING ERRCODE = 'D0413', HINT = 'FILL_MY_FILES_FULL'; END IF;
  IF (SELECT coalesce(sum(x.byte_length),0) FROM platform.document_upload_staging x
      WHERE (x.tenant_id,x.environment_id,x.stage_kind) = (i.tenant_id,i.environment_id,'read')
        AND x.retired_at IS NULL) + octet_length(payload) > read_pool
     OR (SELECT coalesce(sum(byte_length),0) FROM platform.document_upload_staging
      WHERE (tenant_id,environment_id) = (i.tenant_id,i.environment_id)) + octet_length(payload) > tenant_cap THEN
    RAISE EXCEPTION 'Too many files are being read across your business right now. Try again in a minute.'
      USING ERRCODE = 'D0413', HINT = 'FILL_FILES_FULL'; END IF;
  INSERT INTO platform.document_upload_staging (tenant_id,environment_id,upload_id,principal_id,owner_scope,
    entity_id,record_id,field_id,category_id,file_name,content_type,digest,bytes,generated_source,
    authority_fence,authority_policy_version,stage_kind,expires_at)
  VALUES (i.tenant_id,i.environment_id,upload,i.principal_id,scope,entity,NULL,NULL,NULL,filename,mime,hash,payload,NULL,
    fence_now,policy_now,'read',clock_timestamp() + interval '1 hour'); END $$;

-- 6. The only reader of a read stage's bytes: the caller's own, live, read-kind stage with a
-- clean verdict for the scanner policy the caller holds now, under the release and policy
-- epoch it was staged under. Anything else answers the same "no longer available". The
-- bytes are handed out once: reading retires the stage, so one staged set never feeds two
-- fills at once (or escapes the meter of the second).
CREATE FUNCTION platform.read_read_stage(upload uuid, policy text)
RETURNS TABLE(bytes bytea, content_type text, digest text, file_name text, entity_id text, owner_scope text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ DECLARE
  i record; s platform.document_upload_staging; fence_now bigint; policy_now bigint; BEGIN
  IF current_setting('transaction_isolation') <> 'read committed' THEN
    RAISE EXCEPTION 'Document staging requires READ COMMITTED' USING ERRCODE = '25001'; END IF;
  SELECT * INTO i FROM platform.document_identity();
  SELECT fence INTO fence_now FROM platform.active_release_pointers
    WHERE (tenant_id,environment_id) = (i.tenant_id,i.environment_id);
  SELECT policy_version INTO policy_now FROM platform.current_policy_epochs
    WHERE (tenant_id,environment_id) = (i.tenant_id,i.environment_id);
  SELECT * INTO s FROM platform.document_upload_staging x
    WHERE (x.tenant_id,x.environment_id,x.principal_id,x.upload_id) = (i.tenant_id,i.environment_id,i.principal_id,upload)
      AND x.stage_kind = 'read' AND x.retired_at IS NULL AND x.expires_at > clock_timestamp()
      AND x.scan_clean IS TRUE AND x.scan_policy = policy AND policy IS NOT NULL AND policy <> ''
      AND (x.authority_fence,x.authority_policy_version) = (fence_now,coalesce(policy_now,0))
    FOR UPDATE OF x SKIP LOCKED;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'One of your files is no longer available to read. Add it again.'
      USING ERRCODE = 'D0404', HINT = 'FILL_STAGE_GONE'; END IF;
  UPDATE platform.document_upload_staging x SET bytes = NULL, retired_at = clock_timestamp()
    WHERE (x.tenant_id,x.environment_id,x.upload_id) = (s.tenant_id,s.environment_id,s.upload_id);
  RETURN QUERY SELECT s.bytes, s.content_type, s.digest, s.file_name, s.entity_id, s.owner_scope; END $$;

-- Retiring a read stage (TRAIN-10, confirm ruling 7): a discard and every exit of a fill
-- retire only the caller's own READ stages. A form or attach stage named here is refused and
-- left as it is; the retirement itself is unstage_document_upload's (0136).
CREATE FUNCTION platform.retire_read_stage(upload uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ DECLARE
  i record; BEGIN
  SELECT * INTO i FROM platform.document_identity();
  IF NOT EXISTS (SELECT FROM platform.document_upload_staging x
      WHERE (x.tenant_id,x.environment_id,x.upload_id,x.principal_id) = (i.tenant_id,i.environment_id,upload,i.principal_id)
        AND x.stage_kind = 'read') THEN
    RAISE EXCEPTION 'One of your files is no longer available to read. Add it again.'
      USING ERRCODE = 'D0404', HINT = 'FILL_STAGE_GONE'; END IF;
  PERFORM platform.unstage_document_upload(upload); END $$;

REVOKE ALL ON FUNCTION platform.stage_read_upload(text,text,uuid,text,text,bytea),
  platform.read_read_stage(uuid,text), platform.retire_read_stage(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.stage_read_upload(text,text,uuid,text,text,bytea),
  platform.read_read_stage(uuid,text), platform.retire_read_stage(uuid) TO north_star_runtime;
-- Retiring a read stage at the end of its fill, or when the browser discards a batch it
-- could not finish staging, is unstage_document_upload (0136), which already admits every
-- kind but 'attach' for its own uploader. Sweep rule: an expired stage is never read; its
-- bytes are nulled by the next staging of any kind in the business
-- (retire_document_upload_staging(NULL)), and a person's own stale read stages by their
-- next read staging (above). No timer sweeps an idle business (owed with a sweeper).

-- 7. The fill log (A8): append-only. A 'sent' row is written BEFORE the provider is called:
-- who sent which files (digests) to which provider and model, for which form, and when. A
-- 'usage' row closes it with tokens, cost and outcome; the per-person daily cap reads it.
CREATE TABLE platform.form_fill_log (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  fill_id uuid NOT NULL,
  event text NOT NULL CHECK (event IN ('sent','usage')),
  principal_id uuid NOT NULL,
  owner_scope text NOT NULL CHECK (length(owner_scope) BETWEEN 1 AND 200),
  surface_id text NOT NULL CHECK (length(surface_id) BETWEEN 1 AND 200),
  operation_id text NOT NULL CHECK (length(operation_id) BETWEEN 1 AND 200),
  form_kind text NOT NULL CHECK (form_kind IN ('recordCreate','recordEdit','popup')),
  file_digests text[] NOT NULL CHECK (cardinality(file_digests) BETWEEN 1 AND 5
    AND array_position(file_digests, NULL) IS NULL),
  provider text NOT NULL CHECK (length(provider) BETWEEN 1 AND 40),
  model_id text NOT NULL CHECK (length(model_id) BETWEEN 1 AND 80),
  input_tokens integer NOT NULL DEFAULT 0 CHECK (input_tokens >= 0),
  output_tokens integer NOT NULL DEFAULT 0 CHECK (output_tokens >= 0),
  cost_micro_usd bigint NOT NULL DEFAULT 0 CHECK (cost_micro_usd >= 0),
  outcome text CHECK (outcome IN ('filled','empty','failed','stopped')),
  fields_proposed integer NOT NULL DEFAULT 0 CHECK (fields_proposed BETWEEN 0 AND 500),
  logged_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, environment_id, fill_id, event),
  FOREIGN KEY (tenant_id, environment_id) REFERENCES platform.environments (tenant_id, id),
  CHECK ((event = 'sent') = (outcome IS NULL))
);
CREATE INDEX form_fill_log_spend ON platform.form_fill_log (tenant_id, environment_id, principal_id, logged_at)
  WHERE event = 'usage';
ALTER TABLE platform.form_fill_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.form_fill_log FORCE ROW LEVEL SECURITY;
CREATE TRIGGER form_fill_log_append_only BEFORE UPDATE OR DELETE OR TRUNCATE
  ON platform.form_fill_log FOR EACH STATEMENT EXECUTE FUNCTION platform.reject_document_mutation();

-- The one writer. Identity is the request's; a usage row needs its own sent row, by the
-- same person, for the same form.
CREATE FUNCTION platform.record_form_fill(fill uuid, kind text, scope text, surface text, operation text,
  form text, digests text[], provider text, model text, input integer, output integer, cost bigint,
  result text, proposed integer)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ DECLARE
  i record; BEGIN
  SELECT * INTO i FROM platform.document_identity();
  IF i.principal_id IS NULL THEN RAISE EXCEPTION 'Unavailable fill' USING ERRCODE = 'D0404'; END IF;
  IF kind = 'usage' AND NOT EXISTS (SELECT FROM platform.form_fill_log l
      WHERE (l.tenant_id,l.environment_id,l.fill_id,l.event,l.principal_id,l.owner_scope,l.surface_id,l.operation_id)
        = (i.tenant_id,i.environment_id,fill,'sent',i.principal_id,scope,surface,operation)) THEN
    RAISE EXCEPTION 'Unavailable fill' USING ERRCODE = 'D0404'; END IF;
  INSERT INTO platform.form_fill_log (tenant_id,environment_id,fill_id,event,principal_id,owner_scope,surface_id,
    operation_id,form_kind,file_digests,provider,model_id,input_tokens,output_tokens,cost_micro_usd,outcome,fields_proposed)
  VALUES (i.tenant_id,i.environment_id,fill,kind,i.principal_id,scope,surface,operation,form,digests,provider,model,
    coalesce(input,0),coalesce(output,0),coalesce(cost,0),CASE WHEN kind = 'usage' THEN result END,coalesce(proposed,0)); END $$;

-- What the caller has spent on fills since the start of the UTC day, in micro-USD.
CREATE FUNCTION platform.form_fill_spent_today()
RETURNS bigint LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(sum(l.cost_micro_usd),0)::bigint FROM platform.form_fill_log l, platform.document_identity() i
   WHERE (l.tenant_id,l.environment_id,l.principal_id) = (i.tenant_id,i.environment_id,i.principal_id)
     AND l.event = 'usage' AND l.logged_at >= date_trunc('day', clock_timestamp() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'
$$;

REVOKE ALL ON FUNCTION platform.record_form_fill(uuid,text,text,text,text,text,text[],text,text,integer,integer,bigint,text,integer),
  platform.form_fill_spent_today() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.record_form_fill(uuid,text,text,text,text,text,text[],text,text,integer,integer,bigint,text,integer),
  platform.form_fill_spent_today() TO north_star_runtime;
