-- FILE-OFF-1: a file is taken off a record with a reason, and put back.
--
-- 1. document_link_events: one row for each press, never changed. The last one says how the file
--    stands. The version, its bytes and its audit row are not touched (0048).
-- 2. turn_document_link: the one door. It asks what adding a file asks (document_fields, 'upload'),
--    and that the person added this file or holds every right on the files of the record.
-- 3. document_link_held: what rests on a file, in words. Asked of every table that names a version.
-- 4. document_link_changes: who took off and put back what, when and why.
-- 5. Five functions, each its last text, no longer count a file that is off: list_document_versions
--    (0060), document_publish_stage (0136), contact_upload_publish (0128), transition_guard_evidence
--    (0087) and move_approval_attachments (0119). read_document_version (0060) stays: who may read
--    a file opens it from what was taken off.
-- Nothing works until `staff open-kinds` opens `takeOffFiles`. It stands in no design, so
-- staff_member_closed_part has nothing to ask. No permission, role, role grant or table grant.
CREATE TABLE platform.document_link_events (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  link_id uuid NOT NULL,
  event_no integer NOT NULL CHECK (event_no > 0),
  taken_off boolean NOT NULL,
  reason text CHECK (reason IS NULL OR (reason = btrim(reason) AND char_length(reason) BETWEEN 1 AND 500)),
  actor_id uuid NOT NULL,
  record_revision bigint NOT NULL CHECK (record_revision > 0),
  release_id uuid NOT NULL,
  occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, environment_id, link_id, event_no),
  FOREIGN KEY (tenant_id, environment_id, link_id)
    REFERENCES platform.document_versions (tenant_id, environment_id, link_id),
  FOREIGN KEY (tenant_id, environment_id, release_id)
    REFERENCES platform.tenant_releases (tenant_id, environment_id, release_id),
  -- Off, on, off: the first press takes off, and only that one needs a reason.
  CHECK (taken_off = (event_no % 2 = 1)),
  CHECK (taken_off = (reason IS NOT NULL))
);
CREATE TRIGGER document_link_events_immutable BEFORE UPDATE OR DELETE OR TRUNCATE
  ON platform.document_link_events FOR EACH STATEMENT EXECUTE FUNCTION platform.reject_document_mutation();
ALTER TABLE platform.document_link_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.document_link_events FORCE ROW LEVEL SECURITY;
REVOKE ALL ON platform.document_link_events FROM PUBLIC;
CREATE POLICY document_trusted_scope ON platform.document_link_events TO north_star_runtime
  USING (
    tenant_id = nullif(current_setting('north_star.tenant_id', true), '')::uuid
    AND environment_id = nullif(current_setting('north_star.environment_id', true), '')::uuid
    AND nullif(current_setting('north_star.principal_id', true), '')::uuid IS NOT NULL
  );

CREATE FUNCTION platform.document_link_off(t uuid, e uuid, link uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce((SELECT x.taken_off FROM platform.document_link_events x
    WHERE (x.tenant_id,x.environment_id,x.link_id) = (t,e,link) ORDER BY x.event_no DESC LIMIT 1), false)
$$;

CREATE FUNCTION platform.document_take_off_open() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT north_star_internal.stock_part_open('takeOffFiles')
$$;

-- Every right there is on the files of a record: to see, open and add them, on this type too, and to
-- void a signature. No tick of a role brings the last one (0301), so ticks never make an owner.
CREATE FUNCTION platform.document_files_owner(scope text, entity text) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT platform.document_fields(scope,entity,'upload') IS NOT NULL
    AND platform.document_fields(scope,entity,'download') IS NOT NULL
    AND platform.document_granted(scope,'northstar.documents:permission.void-signature','northstar.documents:resource.attachments')
$$;

-- What rests on this file, as the end of a sentence; NULL: nothing does.
CREATE FUNCTION platform.document_link_held(v platform.document_versions) RETURNS text
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(
    (SELECT 'a signature was asked for or given on it' WHERE EXISTS (SELECT FROM platform.signature_obligations o
        WHERE (o.tenant_id,o.environment_id,o.version_id) = (v.tenant_id,v.environment_id,v.version_id))
      OR EXISTS (SELECT FROM platform.signature_outcomes o
        WHERE (o.tenant_id,o.environment_id,o.version_id) = (v.tenant_id,v.environment_id,v.version_id))),
    (SELECT 'a customer answered on it' WHERE EXISTS (SELECT FROM platform.contact_decisions d
        WHERE (d.tenant_id,d.environment_id,d.version_id) = (v.tenant_id,v.environment_id,v.version_id))),
    (SELECT 'a link for a customer was made with it' || coalesce(' (“' || (SELECT l->>'label'
          FROM jsonb_array_elements(platform.document_app(v.tenant_id,v.environment_id)->'customerLinks') l
          WHERE l->>'definitionId' = g.definition_id LIMIT 1) || '”)', '')
       FROM platform.contact_grants g
      WHERE (g.tenant_id,g.environment_id,g.version_id) = (v.tenant_id,v.environment_id,v.version_id)
      ORDER BY g.issued_at, g.grant_id LIMIT 1),
    (SELECT 'email no. ' || m.email_no || ' of this record was sent to a customer with it' FROM platform.document_emails m
      WHERE (m.tenant_id,m.environment_id,m.version_id) = (v.tenant_id,v.environment_id,v.version_id)
      ORDER BY m.email_no LIMIT 1),
    -- On the record when it was issued: added at an earlier revision, and not off at the time. An issue
    -- whose revision is not known holds every file.
    (SELECT 'invoice ' || n.number || ' was issued with it' FROM platform.open_item_issued_numbers n
      LEFT JOIN LATERAL (SELECT min(d.revision) AS revision FROM platform.trust_business_change_documents d
        WHERE (d.tenant_id,d.environment_id,d.invocation_id,d.record_type,d.record_id) =
          (n.tenant_id,n.environment_id,n.invocation_id,v.entity_id,v.record_id::text)) issue ON true
      WHERE (n.tenant_id,n.environment_id,n.legal_entity_id::text,n.record_id) = (v.tenant_id,v.environment_id,v.owner_scope,v.record_id)
        AND (v.record_revision < issue.revision) IS NOT FALSE
        AND NOT coalesce((SELECT x.taken_off FROM platform.document_link_events x
          WHERE (x.tenant_id,x.environment_id,x.link_id) = (v.tenant_id,v.environment_id,v.link_id)
            AND x.record_revision < issue.revision ORDER BY x.event_no DESC LIMIT 1), false)
      ORDER BY n.issued_at, n.number LIMIT 1),
    CASE WHEN v.generated_source IS NOT NULL THEN 'it is a paper made here' END)
$$;

CREATE FUNCTION platform.turn_document_link(scope text, entity text, record_key uuid, link uuid, off boolean,
  why text, seen integer, active_release uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ DECLARE
  i record; v platform.document_versions; fields jsonb; file_policy jsonb; stored_revision bigint; held text;
  last platform.document_link_events; said text := nullif(btrim(why),''); size integer; mime text; BEGIN
  IF current_setting('transaction_isolation') <> 'read committed' THEN
    RAISE EXCEPTION 'A file is taken off under READ COMMITTED' USING ERRCODE = '25001'; END IF;
  IF NOT platform.document_take_off_open() OR off IS NULL OR seen IS NULL THEN
    RAISE EXCEPTION 'This attachment or record is unavailable.' USING ERRCODE = 'D0404'; END IF;
  SELECT * INTO i FROM platform.document_identity();
  -- The locks of a publication, in its order (0136): live release, rights, record, documents.
  PERFORM FROM platform.active_release_pointers
    WHERE (tenant_id,environment_id,release_id) = (i.tenant_id,i.environment_id,active_release) FOR SHARE;
  IF NOT FOUND OR platform.document_fields(scope,entity,'view',active_release) IS NULL THEN
    RAISE EXCEPTION 'This attachment or record is unavailable.' USING ERRCODE = 'D0404'; END IF;
  PERFORM platform.lock_current_policy_epoch(i.tenant_id,i.environment_id);
  stored_revision := platform.document_record_revision(i.tenant_id,i.environment_id,
    platform.document_storage(i.tenant_id,i.environment_id),entity,scope,record_key,lock_row => true);
  IF stored_revision IS NULL THEN
    RAISE EXCEPTION 'This attachment or record is unavailable.' USING ERRCODE = 'D0404'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('documents:' || i.tenant_id || ':' || i.environment_id, 0));
  SELECT * INTO v FROM platform.document_versions x WHERE
    (x.tenant_id,x.environment_id,x.owner_scope,x.entity_id,x.record_id,x.link_id) =
    (i.tenant_id,i.environment_id,scope,entity,record_key,link);
  IF NOT FOUND THEN RAISE EXCEPTION 'This file is not on this record.' USING ERRCODE = 'D0404'; END IF;
  fields := platform.document_fields(scope,entity,'upload',active_release);
  IF fields IS NULL OR NOT (v.actor_id = i.principal_id OR platform.document_files_owner(scope,entity)) THEN
    RAISE EXCEPTION 'Only the person who added this file, or somebody with all rights on the files of this record, can do that.'
      USING ERRCODE = 'D0403'; END IF;
  SELECT b.byte_length,b.content_type INTO STRICT size,mime FROM platform.document_blobs b
    WHERE (b.tenant_id,b.environment_id,b.owner_scope,b.digest) = (v.tenant_id,v.environment_id,v.owner_scope,v.digest);
  file_policy := platform.document_file_policy(fields,v.field_id,v.category_id,mime,size);
  IF file_policy IS NULL OR (file_policy->>'retention') IS DISTINCT FROM v.retention_class THEN
    RAISE EXCEPTION 'The place this file stood in is no longer there.' USING ERRCODE = 'D0409'; END IF;
  IF off AND (said IS NULL OR char_length(said) > 500) THEN
    RAISE EXCEPTION 'Say why the file is taken off, in 1 to 500 characters.' USING ERRCODE = 'D0422'; END IF;
  SELECT * INTO last FROM platform.document_link_events x
    WHERE (x.tenant_id,x.environment_id,x.link_id) = (i.tenant_id,i.environment_id,link) ORDER BY x.event_no DESC LIMIT 1;
  IF coalesce(last.event_no,0) <> seen OR coalesce(last.taken_off,false) = off THEN
    -- The same press sent twice is one press.
    IF last.event_no = seen + 1 AND last.taken_off = off AND last.actor_id = i.principal_id
      AND last.reason IS NOT DISTINCT FROM (CASE WHEN off THEN said END) THEN RETURN; END IF;
    RAISE EXCEPTION 'Somebody changed this file a moment ago. Look at the list again.' USING ERRCODE = 'D0409'; END IF;
  IF off THEN
    held := platform.document_link_held(v);
    IF held IS NOT NULL THEN
      RAISE EXCEPTION '“%” stays: %.', v.file_name, held USING ERRCODE = 'D0409'; END IF;
  ELSIF v.field_id IS NOT NULL AND (SELECT count(*) >= (file_policy->>'fieldLimit')::integer
      OR count(*) FILTER (WHERE x.category_id = v.category_id) >= (file_policy->>'categoryLimit')::integer
      FROM platform.document_versions x WHERE (x.tenant_id,x.environment_id,x.owner_scope,x.entity_id,x.record_id,x.field_id)
        = (i.tenant_id,i.environment_id,scope,entity,record_key,v.field_id)
        AND NOT platform.document_link_off(x.tenant_id,x.environment_id,x.link_id)) THEN
    RAISE EXCEPTION 'There is no room for this file: its place holds as many as it may. Take one off first.' USING ERRCODE = 'D0409'; END IF;
  INSERT INTO platform.document_link_events (tenant_id,environment_id,link_id,event_no,taken_off,reason,actor_id,record_revision,release_id)
    VALUES (i.tenant_id,i.environment_id,link,seen + 1,off,CASE WHEN off THEN said END,i.principal_id,stored_revision,active_release); END $$;

-- NULL: closed, or the files of this record are not for this person.
CREATE FUNCTION platform.document_link_changes(scope text, entity text, record_key uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ DECLARE
  i record; fields jsonb; adds jsonb; owner boolean; everywhere boolean; BEGIN
  SELECT * INTO i FROM platform.document_identity();
  fields := platform.document_fields(scope,entity,'view');
  IF NOT platform.document_take_off_open() OR fields IS NULL OR platform.document_record_revision(i.tenant_id,i.environment_id,
    platform.document_storage(i.tenant_id,i.environment_id),entity,scope,record_key) IS NULL THEN RETURN NULL; END IF;
  adds := platform.document_fields(scope,entity,'upload');
  owner := platform.document_files_owner(scope,entity);
  -- Who is named to whom, as in the list of changes (record_change_people).
  SELECT coalesce(bool_or(m.legal_entity_id IS NULL AND ro.role_key='staff-owner')
      OR NOT bool_or(m.legal_entity_id IS NOT NULL),false) INTO everywhere
    FROM platform.current_policy_memberships m JOIN platform.current_policy_roles ro USING (tenant_id,environment_id,role_id)
    WHERE (m.tenant_id,m.environment_id,m.principal_id) = (i.tenant_id,i.environment_id,i.principal_id)
      AND m.revoked_at IS NULL AND ro.revoked_at IS NULL;
  RETURN (WITH shown AS MATERIALIZED (
    SELECT v.link_id,v.version_id,v.file_name,b.content_type,
        (SELECT max(x.event_no) FROM platform.document_link_events x
          WHERE (x.tenant_id,x.environment_id,x.link_id) = (v.tenant_id,v.environment_id,v.link_id)) AS turns,
        platform.document_link_off(v.tenant_id,v.environment_id,v.link_id) AS off,
        coalesce(adds IS NOT NULL AND v.generated_source IS NULL AND (owner OR v.actor_id = i.principal_id)
          AND platform.document_file_policy(adds,v.field_id,v.category_id,b.content_type,b.byte_length) IS NOT NULL,false) AS may
      FROM platform.document_versions v JOIN platform.document_blobs b USING (tenant_id,environment_id,owner_scope,digest)
      WHERE (v.tenant_id,v.environment_id,v.owner_scope,v.entity_id,v.record_id) = (i.tenant_id,i.environment_id,scope,entity,record_key)
        AND platform.document_generated_allowed(v.generated_source,v.release_id,scope,entity,record_key,false)
        AND EXISTS (SELECT FROM platform.document_file_policy(fields,v.field_id,v.category_id,b.content_type,b.byte_length) policy
          WHERE policy IS NOT NULL AND (policy->>'retention') IS NOT DISTINCT FROM v.retention_class)
  ), told AS (
    SELECT s.*,t.turns AS list,t.latest FROM shown s CROSS JOIN LATERAL (
      SELECT max(x.occurred_at) AS latest, jsonb_agg(jsonb_build_object('off',x.taken_off,'at',x.occurred_at,'reason',x.reason,
          'by',CASE WHEN together.shared THEN a.display_name END,'elsewhere',a.principal_id IS NOT NULL AND NOT together.shared) ORDER BY x.event_no) AS turns
        FROM platform.document_link_events x
        LEFT JOIN platform.staff_accounts a ON (a.tenant_id,a.environment_id,a.principal_id) = (x.tenant_id,x.environment_id,x.actor_id)
        CROSS JOIN LATERAL (SELECT everywhere OR x.actor_id = i.principal_id
          OR coalesce(bool_or(theirs.legal_entity_id IS NULL AND ro.role_key='staff-owner')
            OR NOT bool_or(theirs.legal_entity_id IS NOT NULL)
            OR bool_or(EXISTS (SELECT FROM platform.current_policy_memberships mine
              WHERE (mine.tenant_id,mine.environment_id,mine.principal_id,mine.legal_entity_id) =
                (i.tenant_id,i.environment_id,i.principal_id,theirs.legal_entity_id) AND mine.revoked_at IS NULL)),false) AS shared
          FROM platform.current_policy_memberships theirs JOIN platform.current_policy_roles ro USING (tenant_id,environment_id,role_id)
          WHERE (theirs.tenant_id,theirs.environment_id,theirs.principal_id) = (i.tenant_id,i.environment_id,x.actor_id)) together
        WHERE (x.tenant_id,x.environment_id,x.link_id) = (i.tenant_id,i.environment_id,s.link_id)) t
      WHERE s.turns IS NOT NULL ORDER BY t.latest DESC,s.link_id LIMIT 201)
  SELECT jsonb_build_object(
    'mayTakeOff',coalesce((SELECT jsonb_agg(s.link_id ORDER BY s.link_id) FROM shown s WHERE s.may AND NOT s.off),'[]'),
    'older',(SELECT count(*) > 200 FROM told),
    'files',coalesce((SELECT jsonb_agg(jsonb_build_object('linkId',f.link_id,'versionId',f.version_id,'fileName',f.file_name,
        'contentType',f.content_type,'off',f.off,'may',f.may,'seen',f.turns,'turns',f.list) ORDER BY f.latest DESC,f.link_id)
      FROM (SELECT * FROM told ORDER BY latest DESC,link_id LIMIT 200) f),'[]'))); END $$;

REVOKE ALL ON FUNCTION platform.document_link_off(uuid,uuid,uuid), platform.document_take_off_open(),
  platform.document_files_owner(text,text), platform.document_link_held(platform.document_versions),
  platform.turn_document_link(text,text,uuid,uuid,boolean,text,integer,uuid),
  platform.document_link_changes(text,text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.document_take_off_open(),
  platform.turn_document_link(text,text,uuid,uuid,boolean,text,integer,uuid),
  platform.document_link_changes(text,text,uuid) TO north_star_runtime;

-- 0060 whole, without files that are off.
CREATE OR REPLACE FUNCTION platform.list_document_versions(scope text, entity text, record_key uuid, after_link uuid, page_size integer)
RETURNS TABLE(metadata jsonb) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  WITH allowed AS MATERIALIZED (
    SELECT i.*, platform.document_fields(scope, entity, 'view') AS fields
    FROM platform.document_identity() i
    WHERE platform.document_record_revision(i.tenant_id, i.environment_id,
      platform.document_storage(i.tenant_id, i.environment_id), entity, scope, record_key) IS NOT NULL
  )
  SELECT platform.document_metadata(v,b.content_type,b.byte_length) FROM allowed JOIN platform.document_versions v USING (tenant_id, environment_id)
  JOIN platform.document_blobs b USING (tenant_id, environment_id, owner_scope, digest)
  WHERE fields IS NOT NULL
    AND platform.document_generated_allowed(v.generated_source,v.release_id,scope,entity,record_key,false) AND (v.owner_scope,v.entity_id,v.record_id) = (scope,entity,record_key)
    AND EXISTS (SELECT FROM platform.document_file_policy(fields,v.field_id,v.category_id,
        b.content_type,b.byte_length) policy
      WHERE policy IS NOT NULL AND (policy->>'retention') IS NOT DISTINCT FROM v.retention_class)
    AND NOT platform.document_link_off(v.tenant_id,v.environment_id,v.link_id)
    AND (after_link IS NULL OR v.link_id > after_link)
  ORDER BY v.link_id LIMIT greatest(1, least(page_size, 100))
$$;

-- 0136 whole, without files that are off.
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
        = (i.tenant_id,i.environment_id,s.owner_scope,s.entity_id,s.record_id,s.field_id)
          AND NOT platform.document_link_off(tenant_id,environment_id,link_id)) THEN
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

-- 0128 whole, without files that are off.
CREATE OR REPLACE FUNCTION platform.contact_upload_publish(t uuid,e uuid,handle bytea,epoch uuid,expected_grant uuid,
  retry_key uuid,policy text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE c record; g platform.contact_grants; st platform.contact_upload_stages; s platform.document_upload_staging;
  done platform.contact_submissions; fields jsonb; file_policy jsonb; revision bigint; fence_now bigint; policy_now bigint;
  published platform.document_versions; event uuid; BEGIN
  SELECT * INTO c FROM platform.contact_upload_session(t,e,handle,expected_grant);
  IF (c.g).grant_id IS NULL OR retry_key IS NULL OR policy IS NULL OR policy='northstar.document-scanner.local-demo/v1' THEN RETURN NULL; END IF;
  g:=c.g;
  g:=platform.contact_live_grant(g.grant_id,epoch); -- the publication-time live grant
  IF g.grant_id IS NULL THEN PERFORM platform.contact_grant_event(c.g,'refuse',(c.g).account_id,(c.s).authentication_id); RETURN NULL; END IF;
  -- A stage is bound to the grant that staged it.
  SELECT * INTO st FROM platform.contact_upload_stages x WHERE (x.grant_id,x.request_key)=(g.grant_id,retry_key)
    AND (x.tenant_id,x.environment_id,x.company_id)=(t,e,g.company_id);
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT * INTO done FROM platform.contact_submissions x WHERE (x.tenant_id,x.environment_id,x.upload_id)=(t,e,st.upload_id);
  IF FOUND THEN RETURN platform.contact_upload_receipt(done); END IF;
  SELECT p.fence INTO fence_now FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id)=(t,e) FOR SHARE;
  SELECT x.policy_version INTO policy_now FROM platform.current_policy_epochs x WHERE (x.tenant_id,x.environment_id)=(t,e) FOR SHARE;
  PERFORM pg_advisory_xact_lock(hashtextextended('documents:'||t||':'||e,0));
  SELECT * INTO s FROM platform.document_upload_staging x WHERE (x.tenant_id,x.environment_id,x.upload_id)=(t,e,st.upload_id) FOR UPDATE;
  revision:=platform.document_record_revision(t,e,platform.document_storage(t,e),s.entity_id,s.owner_scope,s.record_id,lock_row=>true);
  IF revision IS NULL OR s.retired_at IS NOT NULL OR s.expires_at<=clock_timestamp() OR s.scan_clean IS DISTINCT FROM true
    OR (s.scan_digest,s.scan_policy) IS DISTINCT FROM (s.digest,policy)
    OR (s.authority_fence,s.authority_policy_version) IS DISTINCT FROM (fence_now,coalesce(policy_now,0)) THEN RETURN NULL; END IF;
  -- One slot per requested category. The grant row lock taken by the live
  -- check serializes two uploads racing for the same slot.
  IF EXISTS(SELECT FROM platform.contact_submissions x WHERE (x.tenant_id,x.environment_id,x.company_id,x.grant_id,x.category_id)=
    (t,e,g.company_id,g.grant_id,st.category_id)) THEN
    UPDATE platform.document_upload_staging x SET bytes=NULL,retired_at=clock_timestamp() WHERE (x.tenant_id,x.environment_id,x.upload_id)=(t,e,s.upload_id);
    RETURN NULL; END IF;
  fields:=platform.document_fields(s.owner_scope,s.entity_id,'upload',g.release_id);
  file_policy:=platform.document_file_policy(fields,s.field_id,s.category_id,s.content_type,s.byte_length);
  IF file_policy IS NULL THEN RETURN NULL; END IF;
  IF (SELECT coalesce(sum(b.byte_length),0) FROM platform.document_versions v
      JOIN platform.document_blobs b USING(tenant_id,environment_id,owner_scope,digest) WHERE (v.tenant_id,v.environment_id)=(t,e))
    +(SELECT coalesce(sum(b.byte_length),0) FROM platform.document_blobs b WHERE (b.tenant_id,b.environment_id)=(t,e) AND b.unversioned_reserve)
    +s.byte_length>104857600 THEN RETURN NULL; END IF;
  IF (SELECT count(*)>=(file_policy->>'fieldLimit')::integer
      OR count(*) FILTER (WHERE v.category_id=s.category_id)>=(file_policy->>'categoryLimit')::integer
      FROM platform.document_versions v WHERE (v.tenant_id,v.environment_id,v.owner_scope,v.entity_id,v.record_id,v.field_id)
      =(t,e,s.owner_scope,s.entity_id,s.record_id,s.field_id)
        AND NOT platform.document_link_off(v.tenant_id,v.environment_id,v.link_id)) THEN RETURN NULL; END IF;
  INSERT INTO platform.document_blobs(tenant_id,environment_id,owner_scope,digest,content_type,bytes,unversioned_reserve)
    VALUES(t,e,s.owner_scope,s.digest,s.content_type,s.bytes,false)
    ON CONFLICT(tenant_id,environment_id,owner_scope,digest) DO UPDATE SET bytes=excluded.bytes;
  INSERT INTO platform.document_versions(tenant_id,environment_id,link_id,version_id,upload_id,owner_scope,digest,entity_id,
    record_id,record_revision,field_id,category_id,retention_class,file_name,actor_id,release_id,scan_policy_version)
    VALUES(t,e,gen_random_uuid(),gen_random_uuid(),s.upload_id,s.owner_scope,s.digest,s.entity_id,s.record_id,revision,
      s.field_id,s.category_id,file_policy->>'retention',s.file_name,g.account_id,g.release_id,s.scan_policy)
    RETURNING * INTO published;
  INSERT INTO platform.document_attachment_audit(tenant_id,environment_id,link_id,operation_id)
    VALUES(t,e,published.link_id,replace(s.entity_id,':entity.',':operation.document_attach_'));
  INSERT INTO platform.contact_access_events(tenant_id,environment_id,company_id,event_type,actor_id,account_id,issuer_id,
    entity_id,record_id,definition_id,release_id,grant_id,version_id,authentication_id)
    VALUES(t,e,g.company_id,'submit',g.account_id,g.account_id,g.issuer_id,g.entity_id,g.record_id,
      g.definition_id,g.release_id,g.grant_id,published.version_id,(c.s).authentication_id) RETURNING event_id INTO event;
  INSERT INTO platform.contact_submissions VALUES(t,e,g.company_id,g.grant_id,g.account_id,st.category_id,
    s.upload_id,published.version_id,(c.s).authentication_id,event,clock_timestamp()) RETURNING * INTO done;
  UPDATE platform.document_upload_staging x SET bytes=NULL,retired_at=clock_timestamp() WHERE (x.tenant_id,x.environment_id,x.upload_id)=(t,e,s.upload_id);
  -- The filled slot's other stages can never publish; free their bytes.
  UPDATE platform.document_upload_staging x SET bytes=NULL,retired_at=clock_timestamp()
    WHERE (x.tenant_id,x.environment_id)=(t,e) AND x.upload_id IN (SELECT y.upload_id FROM platform.contact_upload_stages y
      JOIN platform.document_upload_staging z USING(tenant_id,environment_id,upload_id)
      WHERE (y.tenant_id,y.environment_id,y.company_id,y.grant_id,y.category_id)=(t,e,g.company_id,g.grant_id,st.category_id)
        AND z.retired_at IS NULL FOR UPDATE OF z SKIP LOCKED);
  RETURN platform.contact_upload_receipt(done); END $$;

-- 0087 whole, without files that are off.
CREATE OR REPLACE FUNCTION north_star_internal.transition_guard_evidence(
  entity text, scope text, record_key uuid, field text, definition jsonb
) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (
    SELECT FROM platform.document_versions v
    JOIN platform.document_blobs b USING (tenant_id, environment_id, owner_scope, digest)
    WHERE v.tenant_id = north_star_internal.trusted_tenant_id()
      AND v.environment_id = north_star_internal.trusted_environment_id()
      AND (v.owner_scope, v.entity_id, v.record_id, v.field_id) = (scope, entity, record_key, field)
      AND v.generated_source IS NULL
      AND NOT platform.document_link_off(v.tenant_id, v.environment_id, v.link_id)
      AND EXISTS (
        SELECT FROM platform.document_file_policy(definition, v.field_id, v.category_id,
          b.content_type, b.byte_length) policy
        WHERE policy IS NOT NULL
          AND (policy->>'retention') IS NOT DISTINCT FROM v.retention_class))
$$;

-- 0119 whole, without files that are off.
CREATE OR REPLACE FUNCTION north_star_internal.move_approval_attachments(p_entity text, p_record uuid, p_company uuid)
RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_array(v.link_id, v.version_id, v.digest, v.field_id,
                                              v.category_id) ORDER BY v.link_id)::text, '[]')
    FROM platform.document_versions AS v
   WHERE (v.tenant_id, v.environment_id, v.entity_id, v.record_id) =
         (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(),
          p_entity, p_record)
     AND v.owner_scope = coalesce(p_company::text, 'shared')
     AND NOT platform.document_link_off(v.tenant_id, v.environment_id, v.link_id)
$$;
