-- X14 slice 2 · Submit files. A named contact holding a live Submit files grant
-- stages a requested file, the separate scanner process inspects those exact
-- bytes, and publication rechecks the live grant before one clean version is
-- published to the record's files field and counted against one slot.
-- Number 0129 (orchestrator-assigned after S3's 0127; 0128 is reserved for X17-DISPATCH-S2).

-- A file request has no published target.
ALTER TABLE platform.contact_grants ALTER COLUMN version_id DROP NOT NULL, ALTER COLUMN digest DROP NOT NULL,
  ADD CONSTRAINT contact_grant_target CHECK((version_id IS NULL)=(digest IS NULL));
-- 'decide' is slice 3's event (it lands first); 'submit' is one published upload.
ALTER TABLE platform.contact_access_events DROP CONSTRAINT contact_access_events_event_type_check;
ALTER TABLE platform.contact_access_events ADD CONSTRAINT contact_access_events_event_type_check CHECK(event_type IN
  ('enroll-start','enroll','recover','issue','reissue','revoke','redeem','disclose','refuse','decide','submit'));

-- A staged file belongs to one grant and one client retry key. Another grant,
-- even of the same contact on the same record, can never publish it.
CREATE TABLE platform.contact_upload_stages (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL,
  grant_id uuid NOT NULL, account_id uuid NOT NULL, request_key uuid NOT NULL,
  upload_id uuid NOT NULL, category_id text NOT NULL, authentication_id uuid NOT NULL,
  staged_at timestamptz NOT NULL,
  PRIMARY KEY(tenant_id,environment_id,upload_id),
  UNIQUE(tenant_id,environment_id,company_id,grant_id,request_key),
  FOREIGN KEY(tenant_id,environment_id,company_id,grant_id) REFERENCES platform.contact_grants,
  FOREIGN KEY(tenant_id,environment_id,company_id,account_id) REFERENCES platform.contact_accounts,
  FOREIGN KEY(tenant_id,environment_id,upload_id) REFERENCES platform.document_upload_staging(tenant_id,environment_id,upload_id)
);
-- One submission fills one slot (a requested category) of one grant.
CREATE TABLE platform.contact_submissions (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL,
  grant_id uuid NOT NULL, account_id uuid NOT NULL, category_id text NOT NULL,
  upload_id uuid NOT NULL, version_id uuid NOT NULL, authentication_id uuid NOT NULL,
  event_id uuid NOT NULL UNIQUE REFERENCES platform.contact_access_events(event_id),
  submitted_at timestamptz NOT NULL,
  PRIMARY KEY(tenant_id,environment_id,company_id,grant_id,category_id),
  UNIQUE(tenant_id,environment_id,upload_id),
  UNIQUE(tenant_id,environment_id,version_id),
  FOREIGN KEY(tenant_id,environment_id,company_id,grant_id) REFERENCES platform.contact_grants,
  FOREIGN KEY(tenant_id,environment_id,company_id,account_id) REFERENCES platform.contact_accounts,
  FOREIGN KEY(tenant_id,environment_id,upload_id) REFERENCES platform.contact_upload_stages,
  FOREIGN KEY(tenant_id,environment_id,version_id) REFERENCES platform.document_versions(tenant_id,environment_id,version_id)
);
CREATE TRIGGER contact_stages_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON platform.contact_upload_stages
  FOR EACH STATEMENT EXECUTE FUNCTION platform.refuse_staff_audit_change();
CREATE TRIGGER contact_submissions_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON platform.contact_submissions
  FOR EACH STATEMENT EXECUTE FUNCTION platform.refuse_staff_audit_change();
ALTER TABLE platform.contact_upload_stages ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.contact_upload_stages FORCE ROW LEVEL SECURITY;
ALTER TABLE platform.contact_submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.contact_submissions FORCE ROW LEVEL SECURITY;
REVOKE ALL ON platform.contact_upload_stages,platform.contact_submissions FROM PUBLIC;

-- The recipient resolution of 0116, admitting Submit files beside View (and
-- slice 3's Decide, which lands first).
CREATE OR REPLACE FUNCTION platform.contact_recipient(t uuid,e uuid,co uuid,definition text,record_key uuid,actor uuid)
RETURNS TABLE(entity text,contact_type text,contact_id uuid,link jsonb,release_id uuid,fence bigint)
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE storage jsonb; target jsonb; recipient jsonb; rel jsonb; BEGIN
  SELECT p.release_id,p.fence INTO release_id,fence FROM platform.active_release_pointers p
    WHERE (p.tenant_id,p.environment_id)=(t,e) FOR SHARE;
  IF NOT FOUND THEN RETURN; END IF;
  PERFORM 1 FROM platform.current_policy_epochs x WHERE (x.tenant_id,x.environment_id)=(t,e) FOR SHARE;
  IF NOT FOUND THEN RETURN; END IF;
  SELECT value INTO link FROM jsonb_array_elements(platform.document_app(t,e,release_id)->'customerLinks')
    WHERE value->>'definitionId'=definition AND value #>> '{purpose,kind}' IN ('view','decide','submitFiles');
  entity:=link->>'entityId';
  PERFORM set_config('north_star.tenant_id',t::text,true),set_config('north_star.environment_id',e::text,true),
    set_config('north_star.principal_id',actor::text,true);
  IF link IS NULL OR NOT EXISTS(SELECT FROM platform.staff_accounts a WHERE
    (a.tenant_id,a.environment_id,a.principal_id)=(t,e,actor) AND a.status='active' FOR SHARE)
    OR NOT platform.document_granted(co::text,'northstar.contacts:permission.issue','northstar.contacts:resource.links')
    OR platform.document_fields(co::text,entity,'view',release_id) IS NULL THEN RETURN; END IF;
  storage:=platform.document_storage(t,e);
  SELECT value INTO target FROM jsonb_array_elements(storage->'entities') WHERE value->>'entityId'=entity
    AND value->>'lifecycle'='active' AND value ? 'legalEntity' AND value->>'storageClass'='dedicatedTable';
  SELECT value INTO rel FROM jsonb_array_elements(storage->'relations') WHERE value->>'relationId'=link->>'contactRelationId'
    AND value->>'sourceEntityId'=entity AND value->>'ownership'='reference';
  contact_type:=rel->>'targetEntityId';
  SELECT value INTO recipient FROM jsonb_array_elements(storage->'entities') WHERE value->>'entityId'=contact_type
    AND value->>'lifecycle'='active' AND value->>'storageClass'='dedicatedTable';
  IF target IS NULL OR recipient IS NULL THEN RETURN; END IF;
  EXECUTE format('SELECT %I FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2
    AND %I=$3 AND %I=$4 AND %I IS NULL FOR SHARE',rel #>> '{relationColumn,physicalName}',target->>'physicalTableName',
    target #>> '{legalEntity,column}',target #>> '{recordIdentity,column}',target #>> '{archive,archivedAtColumn}')
    INTO contact_id USING t,e,co,record_key;
  IF contact_id IS NULL OR platform.document_record_revision(t,e,storage,contact_type,
    CASE WHEN recipient ? 'legalEntity' THEN co::text ELSE 'shared' END,contact_id,NULL,NULL,true) IS NULL THEN RETURN; END IF;
  RETURN NEXT; END $$;

-- The issuer's live authority over the requested slots: the released link is a
-- file request on this record's files field, the issuer may still upload there,
-- and every requested category is still a customer category of that field.
CREATE FUNCTION platform.contact_upload_allowed(g platform.contact_grants,link jsonb) RETURNS boolean
LANGUAGE sql SET search_path=pg_catalog,pg_temp AS $$
  SELECT g.version_id IS NULL AND g.digest IS NULL AND link #>> '{purpose,kind}'='submitFiles'
    AND jsonb_array_length(link #> '{purpose,categoryIds}')>0
    AND EXISTS(SELECT FROM platform.document_fields(g.company_id::text,g.entity_id,'upload',g.release_id) live
      WHERE live->'fields' @> jsonb_build_array(jsonb_build_object('fieldId',link #>> '{purpose,fieldId}'))
        AND NOT EXISTS(SELECT FROM jsonb_array_elements_text(link #> '{purpose,categoryIds}') wanted(category)
          WHERE NOT (live->'categories') @> jsonb_build_array(jsonb_build_object('categoryId',wanted.category,
            'fieldId',link #>> '{purpose,fieldId}','entityId',g.entity_id,'visibility','customer'))))
$$;

-- 0116's live grant, with a Submit files grant checked against its slots
-- rather than a published version.
CREATE OR REPLACE FUNCTION platform.contact_live_grant(locator uuid,epoch uuid,subject uuid DEFAULT NULL)
RETURNS platform.contact_grants LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE g platform.contact_grants; a platform.contact_accounts; binding record; observed timestamptz; BEGIN
  SELECT * INTO g FROM platform.contact_grants WHERE grant_id=locator;
  IF NOT FOUND THEN RETURN NULL; END IF;
  -- Staff passkey confirmation already holds its staff account before the contact.
  PERFORM FROM platform.staff_accounts WHERE (tenant_id,environment_id,principal_id)=
    (g.tenant_id,g.environment_id,g.issuer_id) FOR SHARE;
  SELECT * INTO STRICT a FROM platform.contact_accounts WHERE (tenant_id,environment_id,company_id,account_id)=
    (g.tenant_id,g.environment_id,g.company_id,g.account_id) FOR UPDATE;
  SELECT * INTO STRICT g FROM platform.contact_grants WHERE grant_id=locator FOR NO KEY UPDATE;
  IF (subject IS NOT NULL AND subject<>g.account_id) OR a.generation<>g.generation OR g.revoked_at IS NOT NULL OR
    NOT EXISTS(SELECT FROM platform.contact_realms r WHERE (r.tenant_id,r.environment_id,r.restore_generation,r.origin)=
      (g.tenant_id,g.environment_id,epoch,g.audience) AND r.restore_generation=g.restore_generation FOR SHARE)
    THEN RETURN NULL; END IF;
  SELECT * INTO binding FROM platform.contact_recipient(g.tenant_id,g.environment_id,g.company_id,g.definition_id,g.record_id,g.issuer_id);
  IF NOT FOUND OR (binding.entity,binding.contact_type,binding.contact_id,binding.release_id,binding.fence)
    IS DISTINCT FROM (g.entity_id,a.contact_type,a.contact_id,g.release_id,g.fence)
    OR (CASE WHEN binding.link #>> '{purpose,kind}'='submitFiles' THEN platform.contact_upload_allowed(g,binding.link)
      ELSE platform.contact_version_allowed(g,binding.link) END) IS DISTINCT FROM true THEN RETURN NULL; END IF;
  observed:=platform.staff_observed_time();
  IF observed IS NULL OR observed<g.issued_at OR observed>=g.expires_at THEN RETURN NULL; END IF;
  RETURN g; END $$;

-- The presented session and the grant it was redeemed for, in this deployment
-- scope. The caller still runs contact_live_grant, which resolves the grant,
-- its account, the stored recipient relation and the record's company together.
CREATE FUNCTION platform.contact_upload_session(t uuid,e uuid,handle bytea,expected_grant uuid,
  OUT g platform.contact_grants,OUT s platform.contact_sessions,OUT link jsonb)
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE observed timestamptz; BEGIN
  IF current_setting('transaction_isolation')<>'read committed' THEN RETURN; END IF;
  SELECT * INTO s FROM platform.contact_sessions x WHERE (x.tenant_id,x.environment_id,x.handle_digest)=(t,e,handle);
  IF NOT FOUND OR s.grant_id IS DISTINCT FROM expected_grant THEN s:=NULL; RETURN; END IF;
  SELECT * INTO STRICT g FROM platform.contact_grants x WHERE (x.tenant_id,x.environment_id,x.company_id,x.grant_id)=
    (s.tenant_id,s.environment_id,s.company_id,s.grant_id);
  PERFORM set_config('north_star.tenant_id',t::text,true),set_config('north_star.environment_id',e::text,true),
    set_config('north_star.principal_id',g.issuer_id::text,true);
  observed:=platform.staff_observed_time();
  SELECT value INTO link FROM jsonb_array_elements(platform.document_app(t,e,g.release_id)->'customerLinks')
    WHERE value->>'definitionId'=g.definition_id AND value #>> '{purpose,kind}'='submitFiles';
  IF observed IS NULL OR observed<s.authenticated_at OR observed>=s.expires_at OR link IS NULL THEN g:=NULL; END IF; END $$;

-- The receipt a contact may read back: only its own submission on this grant.
CREATE FUNCTION platform.contact_upload_receipt(x platform.contact_submissions)
RETURNS jsonb LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT jsonb_build_object('receipt',x.event_id,'category',x.category_id,'version',x.version_id,
    'fileName',v.file_name,'submittedAt',x.submitted_at)
    FROM platform.document_versions v WHERE (v.tenant_id,v.environment_id,v.version_id)=(x.tenant_id,x.environment_id,x.version_id)
$$;

-- Stage the bytes of one requested slot. A retry with the same key and bytes
-- returns the same upload (or its committed receipt); a different file under
-- that key, an unrequested or filled slot, or a policy refusal stages nothing.
CREATE FUNCTION platform.contact_upload_stage(t uuid,e uuid,handle bytea,epoch uuid,expected_grant uuid,
  retry_key uuid,category text,filename text,mime text,payload bytea)
RETURNS TABLE(upload uuid,principal uuid,receipt jsonb)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE c record; g platform.contact_grants; st platform.contact_upload_stages; s platform.document_upload_staging;
  done platform.contact_submissions; fields jsonb; fence_now bigint; policy_now bigint; hash text:=encode(sha256(payload),'hex'); BEGIN
  SELECT * INTO c FROM platform.contact_upload_session(t,e,handle,expected_grant);
  IF (c.g).grant_id IS NULL OR retry_key IS NULL THEN RETURN; END IF;
  g:=platform.contact_live_grant((c.g).grant_id,epoch);
  IF g.grant_id IS NULL THEN PERFORM platform.contact_grant_event(c.g,'refuse',(c.g).account_id,(c.s).authentication_id); RETURN; END IF;
  SELECT * INTO st FROM platform.contact_upload_stages x WHERE (x.tenant_id,x.environment_id,x.company_id,x.grant_id,x.request_key)=
    (t,e,g.company_id,g.grant_id,retry_key);
  IF FOUND THEN
    SELECT * INTO s FROM platform.document_upload_staging x WHERE (x.tenant_id,x.environment_id,x.upload_id)=(t,e,st.upload_id);
    IF (st.category_id,s.file_name,s.content_type,s.digest) IS DISTINCT FROM (category,filename,mime,hash) THEN RETURN; END IF;
    SELECT * INTO done FROM platform.contact_submissions x WHERE (x.tenant_id,x.environment_id,x.upload_id)=(t,e,st.upload_id);
    IF FOUND THEN upload:=st.upload_id; principal:=st.account_id; receipt:=platform.contact_upload_receipt(done); RETURN NEXT; RETURN; END IF;
    IF s.retired_at IS NOT NULL OR s.expires_at<=clock_timestamp() OR s.scan_clean IS FALSE THEN RETURN; END IF;
    upload:=st.upload_id; principal:=st.account_id; RETURN NEXT; RETURN; END IF;
  -- The requested slots of this grant are the only categories it can stage.
  IF ((c.link #> '{purpose,categoryIds}') ? category) IS NOT TRUE THEN RETURN; END IF;
  IF EXISTS(SELECT FROM platform.contact_submissions x
    WHERE (x.tenant_id,x.environment_id,x.company_id,x.grant_id,x.category_id)=(t,e,g.company_id,g.grant_id,category)) THEN RETURN; END IF;
  SELECT p.fence INTO fence_now FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id)=(t,e) FOR SHARE;
  SELECT x.policy_version INTO policy_now FROM platform.current_policy_epochs x WHERE (x.tenant_id,x.environment_id)=(t,e) FOR SHARE;
  fields:=platform.document_fields(g.company_id::text,g.entity_id,'upload',g.release_id);
  IF platform.document_record_revision(t,e,platform.document_storage(t,e),g.entity_id,g.company_id::text,g.record_id,
      lock_row=>true) IS NULL
    OR platform.document_file_policy(fields,c.link #>> '{purpose,fieldId}',category,mime,octet_length(payload)) IS NULL THEN RETURN; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('documents:'||t||':'||e,0));
  UPDATE platform.document_upload_staging x SET bytes=NULL,retired_at=clock_timestamp()
    WHERE (x.tenant_id,x.environment_id)=(t,e) AND x.retired_at IS NULL AND x.expires_at<=clock_timestamp();
  -- One staged file per open slot: this slot's earlier unpublished stage is
  -- retired (one held by a running scan is skipped, and still counted).
  UPDATE platform.document_upload_staging x SET bytes=NULL,retired_at=clock_timestamp()
    WHERE (x.tenant_id,x.environment_id)=(t,e) AND x.upload_id IN (SELECT y.upload_id FROM platform.contact_upload_stages y
      JOIN platform.document_upload_staging z USING(tenant_id,environment_id,upload_id)
      WHERE (y.tenant_id,y.environment_id,y.company_id,y.grant_id,y.category_id)=(t,e,g.company_id,g.grant_id,category)
        AND z.retired_at IS NULL FOR UPDATE OF z SKIP LOCKED);
  IF (SELECT coalesce(sum(z.byte_length),0) FROM platform.contact_upload_stages y
      JOIN platform.document_upload_staging z USING(tenant_id,environment_id,upload_id)
      WHERE (y.tenant_id,y.environment_id,y.company_id,y.grant_id)=(t,e,g.company_id,g.grant_id) AND z.retired_at IS NULL)
    +octet_length(payload)>(SELECT coalesce(sum((d->>'maxBytes')::bigint),0) FROM jsonb_array_elements(fields->'categories') d
      WHERE d->>'fieldId'=c.link #>> '{purpose,fieldId}' AND (c.link #> '{purpose,categoryIds}') ? (d->>'categoryId')
        AND NOT EXISTS(SELECT FROM platform.contact_submissions x WHERE (x.tenant_id,x.environment_id,x.company_id,x.grant_id,x.category_id)=
          (t,e,g.company_id,g.grant_id,d->>'categoryId'))) THEN RETURN; END IF;
  -- The tenant's 40 MB staging pool is shared with staff uploads and document
  -- issue: outside contacts never take its last 20 MB (one largest staff file).
  IF (SELECT coalesce(sum(x.byte_length),0) FROM platform.document_upload_staging x WHERE (x.tenant_id,x.environment_id)=(t,e))
    +octet_length(payload)>41943040-20971520 THEN RETURN; END IF;
  upload:=gen_random_uuid(); principal:=g.account_id;
  INSERT INTO platform.document_upload_staging(tenant_id,environment_id,upload_id,principal_id,owner_scope,entity_id,record_id,
    field_id,category_id,file_name,content_type,digest,bytes,expires_at,authority_fence,authority_policy_version)
    VALUES(t,e,upload,principal,g.company_id::text,g.entity_id,g.record_id,c.link #>> '{purpose,fieldId}',category,
      filename,mime,hash,payload,least(clock_timestamp()+interval '24 hours',g.expires_at),fence_now,coalesce(policy_now,0));
  INSERT INTO platform.contact_upload_stages VALUES(t,e,g.company_id,g.grant_id,principal,retry_key,upload,category,
    (c.s).authentication_id,clock_timestamp());
  RETURN NEXT; END $$;

-- Publish the scanned stage of this grant. The live grant, recipient, company,
-- issuer authority, release fence and policy epoch are rechecked here, after
-- the scan, so revocation during a scan publishes nothing.
CREATE FUNCTION platform.contact_upload_publish(t uuid,e uuid,handle bytea,epoch uuid,expected_grant uuid,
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
      =(t,e,s.owner_scope,s.entity_id,s.record_id,s.field_id)) THEN RETURN NULL; END IF;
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

-- The requested slots and this grant's own receipts. Complete when every slot
-- holds a submission.
CREATE FUNCTION platform.contact_upload_status(t uuid,e uuid,handle bytea,epoch uuid,expected_grant uuid)
RETURNS TABLE(category text,label text,content_types jsonb,max_bytes integer,receipt jsonb)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE c record; g platform.contact_grants; BEGIN
  SELECT * INTO c FROM platform.contact_upload_session(t,e,handle,expected_grant);
  IF (c.g).grant_id IS NULL THEN RETURN; END IF;
  g:=platform.contact_live_grant((c.g).grant_id,epoch);
  IF g.grant_id IS NULL THEN PERFORM platform.contact_grant_event(c.g,'refuse',(c.g).account_id,(c.s).authentication_id); RETURN; END IF;
  RETURN QUERY SELECT wanted.category,d->>'label',d->'contentTypes',(d->>'maxBytes')::integer,platform.contact_upload_receipt(x)
    FROM jsonb_array_elements_text(c.link #> '{purpose,categoryIds}') WITH ORDINALITY wanted(category,position)
    JOIN jsonb_array_elements(platform.document_fields(g.company_id::text,g.entity_id,'upload',g.release_id)->'categories') d
      ON d->>'categoryId'=wanted.category
    LEFT JOIN platform.contact_submissions x ON (x.tenant_id,x.environment_id,x.company_id,x.grant_id,x.category_id)=
      (t,e,g.company_id,g.grant_id,wanted.category)
    ORDER BY wanted.position; END $$;

-- A revoked grant's unpublished stages can never publish; free their bytes
-- (one held by a running scan is skipped and expires with the grant).
CREATE FUNCTION platform.contact_grant_retire_stages() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  UPDATE platform.document_upload_staging x SET bytes=NULL,retired_at=clock_timestamp()
    WHERE (x.tenant_id,x.environment_id)=(NEW.tenant_id,NEW.environment_id) AND x.upload_id IN (SELECT y.upload_id
      FROM platform.contact_upload_stages y JOIN platform.document_upload_staging z USING(tenant_id,environment_id,upload_id)
      WHERE (y.tenant_id,y.environment_id,y.company_id,y.grant_id)=(NEW.tenant_id,NEW.environment_id,NEW.company_id,NEW.grant_id)
        AND z.retired_at IS NULL FOR UPDATE OF z SKIP LOCKED);
  RETURN NULL; END $$;
CREATE TRIGGER contact_grant_revoked_stages AFTER UPDATE OF revoked_at ON platform.contact_grants
  FOR EACH ROW WHEN (OLD.revoked_at IS NULL AND NEW.revoked_at IS NOT NULL)
  EXECUTE FUNCTION platform.contact_grant_retire_stages();

REVOKE ALL ON FUNCTION platform.contact_upload_allowed(platform.contact_grants,jsonb),
  platform.contact_upload_session(uuid,uuid,bytea,uuid),platform.contact_upload_receipt(platform.contact_submissions),
  platform.contact_upload_stage(uuid,uuid,bytea,uuid,uuid,uuid,text,text,text,bytea),
  platform.contact_upload_publish(uuid,uuid,bytea,uuid,uuid,uuid,text),
  platform.contact_upload_status(uuid,uuid,bytea,uuid,uuid),platform.contact_grant_retire_stages() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.contact_upload_stage(uuid,uuid,bytea,uuid,uuid,uuid,text,text,text,bytea),
  platform.contact_upload_publish(uuid,uuid,bytea,uuid,uuid,uuid,text),
  platform.contact_upload_status(uuid,uuid,bytea,uuid,uuid) TO north_star_contact;

-- 0116's staff terms. A Submit files issue names no publication: the terms carry
-- the requested slots, and the issuer's live upload authority is checked.
CREATE OR REPLACE FUNCTION platform.contact_staff_terms(t uuid,e uuid,staff bytea,co uuid,definition text,
  record_key uuid,version_key uuid,action text,prior uuid,epoch uuid,request_key uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE actor uuid; binding record; a platform.contact_accounts; g platform.contact_grants; previous platform.contact_grants; replay platform.contact_grants;
  observed timestamptz; caption_release uuid; publication platform.document_versions; request jsonb; BEGIN
  observed:=platform.staff_observed_time();
  SELECT s.principal_id INTO actor FROM platform.staff_sessions s JOIN platform.staff_accounts acc
    USING(tenant_id,environment_id,principal_id) WHERE (s.tenant_id,s.environment_id,s.identity_digest)=(t,e,staff)
    AND acc.status='active' AND s.revoked_at IS NULL AND observed>=s.last_activity
    AND observed<least(s.absolute_deadline,s.last_activity+interval '30 minutes')
    AND (acc.decisions_after IS NULL OR observed>=acc.decisions_after) FOR SHARE OF s,acc;
  IF actor IS NULL OR NOT EXISTS(SELECT FROM platform.contact_realms r
    WHERE (r.tenant_id,r.environment_id,r.restore_generation)=(t,e,epoch) FOR SHARE) THEN RETURN NULL; END IF;
  IF action NOT IN ('enroll-start','recover','issue','reissue','revoke') THEN RETURN NULL; END IF;
  -- A confirmed issue uses its review ID as the immutable grant ID.
  PERFORM pg_advisory_xact_lock(hashtextextended(request_key::text,0));
  SELECT * INTO replay FROM platform.contact_grants x WHERE x.grant_id=request_key;
  IF FOUND AND (action NOT IN ('issue','reissue') OR
    (replay.tenant_id,replay.environment_id,replay.company_id,replay.issuer_id,replay.record_id,replay.definition_id,
     replay.version_id,replay.predecessor,replay.restore_generation) IS DISTINCT FROM
    (t,e,co,actor,record_key,definition,version_key,prior,epoch)) THEN RETURN NULL; END IF;
  IF prior IS NOT NULL THEN
    SELECT * INTO previous FROM platform.contact_grants x WHERE (x.tenant_id,x.environment_id,x.company_id,x.grant_id,
      x.record_id,x.definition_id)=(t,e,co,prior,record_key,definition);
    IF NOT FOUND OR action NOT IN ('revoke','reissue') THEN RETURN NULL; END IF;
    IF action='reissue' THEN
      PERFORM FROM platform.staff_accounts WHERE (tenant_id,environment_id,principal_id)=(t,e,previous.issuer_id) FOR SHARE; END IF;
    SELECT * INTO STRICT a FROM platform.contact_accounts x WHERE (x.tenant_id,x.environment_id,x.company_id,x.account_id)=
      (t,e,co,previous.account_id) FOR UPDATE;
    SELECT * INTO previous FROM platform.contact_grants WHERE grant_id=prior FOR NO KEY UPDATE;
    IF previous.revoked_at IS NOT NULL AND replay.grant_id IS NULL THEN RETURN NULL; END IF;
    IF action='revoke' THEN
      PERFORM set_config('north_star.tenant_id',t::text,true),set_config('north_star.environment_id',e::text,true),
        set_config('north_star.principal_id',actor::text,true);
      SELECT release_id INTO caption_release FROM platform.active_release_pointers WHERE (tenant_id,environment_id)=(t,e) FOR SHARE;
      PERFORM FROM platform.current_policy_epochs WHERE (tenant_id,environment_id)=(t,e) FOR SHARE;
      IF NOT platform.document_granted(co::text,'northstar.contacts:permission.issue','northstar.contacts:resource.links')
        OR platform.document_fields(co::text,previous.entity_id,'view') IS NULL
        OR platform.document_record_revision(t,e,platform.document_storage(t,e),previous.entity_id,co::text,record_key,NULL,NULL,true) IS NULL
        THEN RETURN NULL; END IF;
      IF previous.version_id IS NOT NULL THEN
        SELECT * INTO STRICT publication FROM platform.document_versions v WHERE
          (v.tenant_id,v.environment_id,v.owner_scope,v.entity_id,v.record_id,v.version_id)=
          (t,e,co::text,previous.entity_id,record_key,previous.version_id); END IF;
      RETURN jsonb_build_object('action',action,'issuer',actor,'company',co,'entity',previous.entity_id,'definition',definition,
        'record',record_key,'recordLabel',platform.contact_record_caption(t,e,co,previous.entity_id,record_key,caption_release),
        'recipient',a.contact_id,'recipientLabel',platform.contact_record_caption(t,e,co,a.contact_type,a.contact_id,caption_release),
        'account',a.account_id,'version',previous.version_id,'file',
        CASE WHEN previous.version_id IS NULL THEN NULL
          WHEN platform.document_generated_allowed(publication.generated_source,publication.release_id,co::text,previous.entity_id,record_key,false)
          THEN publication.file_name ELSE previous.version_id::text END,'predecessor',prior,'restore',epoch,
        'expires',extract(epoch FROM previous.expires_at)); END IF;
  ELSIF action IN ('revoke','reissue') THEN RETURN NULL; END IF;
  SELECT * INTO binding FROM platform.contact_recipient(t,e,co,definition,record_key,actor);
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT * INTO a FROM platform.contact_accounts x WHERE
    (x.tenant_id,x.environment_id,x.company_id,x.contact_type,x.contact_id)=(t,e,co,binding.contact_type,binding.contact_id) FOR UPDATE;
  IF action='enroll-start' AND a.account_id IS NOT NULL OR action<>'enroll-start' AND a.account_id IS NULL THEN RETURN NULL; END IF;
  IF action IN ('enroll-start','recover') AND NOT platform.document_granted(co::text,
    'northstar.contacts:permission.enroll','northstar.contacts:resource.links') THEN RETURN NULL; END IF;
  IF action IN ('issue','reissue') THEN
    IF NOT EXISTS(SELECT FROM platform.contact_credentials k WHERE k.restore_generation=epoch AND (k.tenant_id,k.environment_id,k.company_id,k.account_id,k.generation)=
      (t,e,co,a.account_id,a.generation)) THEN RETURN NULL; END IF;
    IF replay.grant_id IS NOT NULL THEN
      IF (platform.contact_live_grant(request_key,epoch,a.account_id)).grant_id IS NULL THEN RETURN NULL; END IF;
    ELSIF action='reissue' AND (platform.contact_live_grant(prior,epoch,a.account_id)).grant_id IS NULL THEN RETURN NULL; END IF;
    -- Checking the original issuer may have installed its authority in the transaction.
    PERFORM set_config('north_star.principal_id',actor::text,true);
    g.tenant_id:=t; g.environment_id:=e; g.company_id:=co; g.entity_id:=binding.entity; g.record_id:=record_key;
    g.release_id:=binding.release_id;
    IF binding.link #>> '{purpose,kind}'='submitFiles' THEN
      IF version_key IS NOT NULL OR NOT platform.contact_upload_allowed(g,binding.link) THEN RETURN NULL; END IF;
      request:=binding.link #> '{purpose,categoryIds}';
    ELSE
      SELECT * INTO publication FROM platform.document_versions v WHERE (v.tenant_id,v.environment_id,v.owner_scope,v.entity_id,v.record_id,v.version_id)=
        (t,e,co::text,binding.entity,record_key,version_key);
      IF NOT FOUND THEN RETURN NULL; END IF;
      g.version_id:=version_key; g.digest:=publication.digest;
      IF NOT platform.contact_version_allowed(g,binding.link) THEN RETURN NULL; END IF; END IF; END IF;
  RETURN jsonb_build_object('action',action,'issuer',actor,'company',co,'contactType',binding.contact_type,
    'recipient',binding.contact_id,'recipientLabel',platform.contact_record_caption(t,e,co,binding.contact_type,binding.contact_id,binding.release_id),
    'recordLabel',platform.contact_record_caption(t,e,co,binding.entity,record_key,binding.release_id),'account',a.account_id,'generation',a.generation,'label',binding.link->>'label',
    'definition',definition,'entity',binding.entity,'record',record_key,'version',publication.version_id,'file',publication.file_name,
    'digest',publication.digest,'release',binding.release_id,'fence',binding.fence,'predecessor',prior,
    'hours',(binding.link->>'maximumLifetimeHours')::integer,'restore',epoch)
    || CASE WHEN request IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('request',request) END; END $$;

-- 0116's outstanding invitations, including file requests (no publication).
CREATE OR REPLACE FUNCTION platform.contact_outstanding_grants(co uuid,entity text,record_key uuid,definition text)
RETURNS TABLE(id uuid,recipient text,publication text,version uuid)
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT g.grant_id,coalesce(platform.contact_record_caption(g.tenant_id,g.environment_id,co,a.contact_type,a.contact_id,p.release_id),a.contact_id::text),
    CASE WHEN g.version_id IS NULL THEN 'File request'
      WHEN platform.document_generated_allowed(v.generated_source,v.release_id,co::text,entity,record_key,false)
      THEN v.file_name ELSE g.version_id::text END,g.version_id FROM platform.document_identity() i
    JOIN platform.active_release_pointers p USING(tenant_id,environment_id)
    JOIN platform.contact_grants g USING(tenant_id,environment_id,release_id,fence)
    JOIN platform.contact_realms r USING(tenant_id,environment_id,restore_generation)
    JOIN platform.contact_accounts a USING(tenant_id,environment_id,company_id,account_id,generation)
    LEFT JOIN platform.document_versions v ON (v.tenant_id,v.environment_id,v.owner_scope,v.version_id)=(g.tenant_id,g.environment_id,co::text,g.version_id)
    WHERE (g.company_id,g.entity_id,g.record_id,g.definition_id)=(co,entity,record_key,definition)
      AND (g.version_id IS NULL OR v.version_id IS NOT NULL)
      AND g.revoked_at IS NULL AND g.expires_at>platform.staff_observed_time()
      AND (SELECT can_issue FROM platform.contact_command_authority(co,entity,record_key))
    ORDER BY g.issued_at,g.grant_id
$$;

-- 0116's contact read. A file request (slice 2) discloses no publication, so
-- its session is refused here instead of failing the STRICT read.
CREATE OR REPLACE FUNCTION platform.contact_read(t uuid,e uuid,handle bytea,epoch uuid,expected_grant uuid)
RETURNS TABLE(bytes bytea,label text,version uuid,receipt uuid)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE s platform.contact_sessions; g platform.contact_grants; observed timestamptz; BEGIN
  SELECT * INTO s FROM platform.contact_sessions WHERE (tenant_id,environment_id,handle_digest)=(t,e,handle);
  IF NOT FOUND OR s.grant_id IS DISTINCT FROM expected_grant THEN RETURN; END IF;
  g:=platform.contact_live_grant(s.grant_id,epoch);
  IF g.grant_id IS NULL THEN
    SELECT * INTO g FROM platform.contact_grants WHERE grant_id=s.grant_id;
    PERFORM platform.contact_grant_event(g,'refuse',g.account_id,s.authentication_id);
    RETURN; END IF;
  observed:=platform.staff_observed_time();
  IF observed IS NULL OR observed<s.authenticated_at OR observed>=s.expires_at OR g.version_id IS NULL THEN RETURN; END IF;
  SELECT b.bytes,v.file_name,v.version_id INTO STRICT bytes,label,version FROM platform.document_versions v
    JOIN platform.document_blobs b USING(tenant_id,environment_id,owner_scope,digest)
    WHERE (v.tenant_id,v.environment_id,v.owner_scope,v.record_id,v.entity_id,v.version_id,v.digest)=
      (g.tenant_id,g.environment_id,g.company_id::text,g.record_id,g.entity_id,g.version_id,g.digest)
      AND b.content_type='application/pdf';
  receipt:=platform.contact_grant_event(g,'disclose',g.account_id,s.authentication_id);
  RETURN NEXT; END $$;
