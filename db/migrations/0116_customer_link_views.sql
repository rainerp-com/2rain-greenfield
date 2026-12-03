-- X14 View. The identity origin alone verifies credentials and issues grants.
-- The contact reader can present an opaque session only.
CREATE ROLE north_star_contact LOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB NOREPLICATION;
GRANT USAGE ON SCHEMA platform TO north_star_contact;
ALTER ROLE north_star_contact SET log_parameter_max_length_on_error = 0;
ALTER ROLE north_star_contact SET log_parameter_max_length = 0;
ALTER ROLE north_star_contact SET log_error_verbosity = 'terse';

CREATE TABLE platform.contact_realms (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL,
  origin text NOT NULL, rp_id text NOT NULL, restore_generation uuid NOT NULL,
  PRIMARY KEY (tenant_id,environment_id),
  FOREIGN KEY (tenant_id,environment_id) REFERENCES platform.environments(tenant_id,id)
);
CREATE TABLE platform.contact_accounts (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL,
  account_id uuid NOT NULL DEFAULT gen_random_uuid(), contact_type text NOT NULL, contact_id uuid NOT NULL,
  user_handle bytea NOT NULL UNIQUE CHECK(octet_length(user_handle)=32),
  generation bigint NOT NULL DEFAULT 1 CHECK(generation>0),
  PRIMARY KEY(tenant_id,environment_id,company_id,account_id),
  UNIQUE(tenant_id,environment_id,company_id,contact_type,contact_id),
  FOREIGN KEY(tenant_id,environment_id) REFERENCES platform.contact_realms
);
CREATE TABLE platform.contact_credentials (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL, account_id uuid NOT NULL,
  generation bigint NOT NULL, restore_generation uuid NOT NULL, credential_id text NOT NULL UNIQUE, public_key bytea NOT NULL,
  sign_count bigint NOT NULL CHECK(sign_count>=0), backup_eligible boolean NOT NULL,
  PRIMARY KEY(tenant_id,environment_id,company_id,account_id,generation),
  FOREIGN KEY(tenant_id,environment_id,company_id,account_id) REFERENCES platform.contact_accounts
);
CREATE TABLE platform.contact_enrollments (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL, account_id uuid NOT NULL,
  token_digest bytea PRIMARY KEY CHECK(octet_length(token_digest)=32),
  generation bigint NOT NULL, issuer_id uuid NOT NULL, issued_at timestamptz NOT NULL, expires_at timestamptz NOT NULL,
  definition_id text NOT NULL, record_id uuid NOT NULL, release_id uuid NOT NULL, fence bigint NOT NULL,
  restore_generation uuid NOT NULL, consumed_at timestamptz,
  FOREIGN KEY(tenant_id,environment_id,company_id,account_id) REFERENCES platform.contact_accounts,
  FOREIGN KEY(tenant_id,environment_id,issuer_id) REFERENCES platform.staff_accounts,
  CHECK(expires_at>issued_at AND expires_at<=issued_at+interval '15 minutes')
);
CREATE TABLE platform.contact_grants (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL, account_id uuid NOT NULL,
  grant_id uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(), generation bigint NOT NULL, restore_generation uuid NOT NULL,
  definition_id text NOT NULL, entity_id text NOT NULL, record_id uuid NOT NULL,
  version_id uuid NOT NULL, digest text NOT NULL, issuer_id uuid NOT NULL,
  release_id uuid NOT NULL, fence bigint NOT NULL, key_id text NOT NULL, audience text NOT NULL,
  issued_at timestamptz NOT NULL, expires_at timestamptz NOT NULL, revoked_at timestamptz,
  predecessor uuid UNIQUE,
  PRIMARY KEY(tenant_id,environment_id,company_id,grant_id),
  FOREIGN KEY(tenant_id,environment_id,company_id,predecessor) REFERENCES platform.contact_grants,
  FOREIGN KEY(tenant_id,environment_id,company_id,account_id) REFERENCES platform.contact_accounts,
  FOREIGN KEY(tenant_id,environment_id,version_id) REFERENCES platform.document_versions(tenant_id,environment_id,version_id),
  FOREIGN KEY(tenant_id,environment_id,issuer_id) REFERENCES platform.staff_accounts,
  FOREIGN KEY(tenant_id,environment_id,release_id) REFERENCES platform.tenant_releases(tenant_id,environment_id,release_id),
  CHECK(expires_at>issued_at AND expires_at<=issued_at+interval '24 hours')
);
CREATE TABLE platform.contact_ceremonies (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL,
  authentication_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  browser_digest bytea NOT NULL CHECK(octet_length(browser_digest)=32),
  challenge text NOT NULL UNIQUE, enrollment_digest bytea REFERENCES platform.contact_enrollments(token_digest),
  grant_id uuid REFERENCES platform.contact_grants(grant_id), restore_generation uuid NOT NULL,
  issued_at timestamptz NOT NULL, expires_at timestamptz NOT NULL, consumed_at timestamptz,
  CHECK(num_nonnulls(enrollment_digest,grant_id)=1),
  FOREIGN KEY(tenant_id,environment_id) REFERENCES platform.contact_realms
);
CREATE UNIQUE INDEX contact_pending_ceremony ON platform.contact_ceremonies(browser_digest) WHERE consumed_at IS NULL;
CREATE TABLE platform.contact_sessions (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL,
  grant_id uuid NOT NULL, handle_digest bytea PRIMARY KEY CHECK(octet_length(handle_digest)=32),
  authenticated_at timestamptz NOT NULL, expires_at timestamptz NOT NULL, authentication_id uuid NOT NULL UNIQUE REFERENCES platform.contact_ceremonies(authentication_id),
  credential_id text NOT NULL REFERENCES platform.contact_credentials(credential_id),
  FOREIGN KEY(tenant_id,environment_id,company_id,grant_id) REFERENCES platform.contact_grants,
  CHECK(expires_at>authenticated_at)
);
CREATE UNIQUE INDEX contact_single_redemption ON platform.contact_sessions(grant_id);
CREATE TABLE platform.contact_access_events (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL,
  event_id uuid PRIMARY KEY DEFAULT gen_random_uuid(), event_type text NOT NULL CHECK(event_type IN
    ('enroll-start','enroll','recover','issue','reissue','revoke','redeem','disclose','refuse')),
  actor_id uuid NOT NULL, account_id uuid NOT NULL, issuer_id uuid NOT NULL,
  entity_id text NOT NULL, record_id uuid NOT NULL, definition_id text NOT NULL, release_id uuid NOT NULL,
  grant_id uuid, version_id uuid, authentication_id uuid, occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY(tenant_id,environment_id,company_id,account_id) REFERENCES platform.contact_accounts,
  FOREIGN KEY(tenant_id,environment_id,company_id,grant_id) REFERENCES platform.contact_grants
);
CREATE INDEX contact_events_record ON platform.contact_access_events(tenant_id,environment_id,company_id,entity_id,record_id,occurred_at);
CREATE TRIGGER contact_audit_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON platform.contact_access_events
  FOR EACH STATEMENT EXECUTE FUNCTION platform.refuse_staff_audit_change();
DO $$ DECLARE tab text; BEGIN
  FOREACH tab IN ARRAY ARRAY['contact_realms','contact_accounts','contact_credentials','contact_enrollments',
    'contact_grants','contact_ceremonies','contact_sessions','contact_access_events'] LOOP
    EXECUTE format('ALTER TABLE platform.%I ENABLE ROW LEVEL SECURITY',tab);
    EXECUTE format('ALTER TABLE platform.%I FORCE ROW LEVEL SECURITY',tab);
    EXECUTE format('REVOKE ALL ON platform.%I FROM PUBLIC',tab);
    EXECUTE format('CREATE POLICY identity_scope ON platform.%I TO north_star_identity
      USING (tenant_id=nullif(current_setting(''north_star.tenant_id'',true),'''')::uuid
        AND environment_id=nullif(current_setting(''north_star.environment_id'',true),'''')::uuid)',tab); END LOOP; END $$;
GRANT SELECT ON platform.contact_realms,platform.contact_accounts,platform.contact_credentials,
  platform.contact_enrollments,platform.contact_grants,platform.contact_ceremonies TO north_star_identity;
GRANT INSERT ON platform.contact_ceremonies TO north_star_identity;
GRANT UPDATE(sign_count) ON platform.contact_credentials TO north_star_identity;
GRANT UPDATE(consumed_at) ON platform.contact_ceremonies TO north_star_identity;

-- Lock the released pointer, policy epoch and actual stored recipient. The
-- physical identifiers come only from the released storage plan.
CREATE FUNCTION platform.contact_recipient(t uuid,e uuid,co uuid,definition text,record_key uuid,actor uuid)
RETURNS TABLE(entity text,contact_type text,contact_id uuid,link jsonb,release_id uuid,fence bigint)
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE storage jsonb; target jsonb; recipient jsonb; rel jsonb; BEGIN
  SELECT p.release_id,p.fence INTO release_id,fence FROM platform.active_release_pointers p
    WHERE (p.tenant_id,p.environment_id)=(t,e) FOR SHARE;
  IF NOT FOUND THEN RETURN; END IF;
  PERFORM 1 FROM platform.current_policy_epochs x WHERE (x.tenant_id,x.environment_id)=(t,e) FOR SHARE;
  IF NOT FOUND THEN RETURN; END IF;
  SELECT value INTO link FROM jsonb_array_elements(platform.document_app(t,e,release_id)->'customerLinks')
    WHERE value->>'definitionId'=definition AND value #>> '{purpose,kind}'='view';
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

CREATE FUNCTION platform.contact_version_allowed(g platform.contact_grants,link jsonb) RETURNS boolean
LANGUAGE sql SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS(SELECT FROM platform.document_versions v WHERE
    (v.tenant_id,v.environment_id,v.owner_scope,v.entity_id,v.record_id,v.version_id,v.digest)=
    (g.tenant_id,g.environment_id,g.company_id::text,g.entity_id,g.record_id,g.version_id,g.digest)
    AND (v.scan_policy_version<>'northstar.document-scanner.local-demo/v1' OR
      NOT EXISTS(SELECT FROM north_star_internal.staff_store_mode WHERE mode='pilot'))
    AND v.generated_source IS NOT NULL AND v.generated_source->>'templateId'=link #>> '{purpose,templateId}'
    AND v.generated_source->>'revisionId'=link #>> '{purpose,revisionId}'
    AND link #> '{purpose,includeCompanyName}'='true'::jsonb
    AND platform.document_fields(g.company_id::text,g.entity_id,'download',g.release_id) IS NOT NULL
    AND platform.document_generated_allowed(v.generated_source,v.release_id,g.company_id::text,g.entity_id,g.record_id,false)
    AND NOT EXISTS(SELECT FROM jsonb_array_elements(v.generated_source->'queries') q,
      jsonb_array_elements(q->'fields') f WHERE NOT ((link #> '{purpose,disclosedFieldIds}') ? (f->>'fieldId')))
    AND NOT EXISTS(SELECT FROM jsonb_array_elements((v.generated_source->'queries') ||
      jsonb_build_array(v.generated_source->'companyBrandSource')) q,jsonb_array_elements(q->'fields') f
      WHERE NOT platform.document_granted(g.company_id::text,replace(f->>'fieldId',':field.',':permission.customer_disclose_'),f->>'fieldId')))
$$;

CREATE FUNCTION platform.contact_grant_event(g platform.contact_grants,action text,actor uuid,auth uuid DEFAULT NULL)
RETURNS uuid LANGUAGE sql SET search_path=pg_catalog,pg_temp AS $$
  INSERT INTO platform.contact_access_events(tenant_id,environment_id,company_id,event_type,actor_id,account_id,
    issuer_id,entity_id,record_id,definition_id,release_id,grant_id,version_id,authentication_id)
    VALUES(g.tenant_id,g.environment_id,g.company_id,action,actor,g.account_id,g.issuer_id,g.entity_id,g.record_id,
      g.definition_id,g.release_id,g.grant_id,g.version_id,auth) RETURNING event_id
$$;

-- Lock the account before the grant. Grant keys never change; the grant lock
-- must coexist with a ceremony foreign-key check that already references it. Check time
-- only after the pointer, policy and record locks have been acquired.
CREATE FUNCTION platform.contact_live_grant(locator uuid,epoch uuid,subject uuid DEFAULT NULL)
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
    OR platform.contact_version_allowed(g,binding.link) IS DISTINCT FROM true THEN RETURN NULL; END IF;
  observed:=platform.staff_observed_time();
  IF observed IS NULL OR observed<g.issued_at OR observed>=g.expires_at THEN RETURN NULL; END IF;
  RETURN g; END $$;

CREATE FUNCTION platform.contact_redeem(t uuid,e uuid,co uuid,subject uuid,locator uuid,epoch uuid,
  issuer uuid,audience text,kid text,deadline timestamptz,handle bytea,auth uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE g platform.contact_grants; observed timestamptz; credential text; BEGIN
  IF subject IS NULL OR (t,e) IS DISTINCT FROM (nullif(current_setting('north_star.tenant_id',true),'')::uuid,
    nullif(current_setting('north_star.environment_id',true),'')::uuid) THEN RETURN false; END IF;
  g:=platform.contact_live_grant(locator,epoch,subject);
  IF g.grant_id IS NULL OR (g.tenant_id,g.environment_id,g.company_id,g.issuer_id,g.audience,g.key_id,g.expires_at)
    IS DISTINCT FROM (t,e,co,issuer,audience,kid,deadline) THEN
    SELECT * INTO g FROM platform.contact_grants x WHERE (x.tenant_id,x.environment_id,x.company_id,x.grant_id)=(t,e,co,locator);
    IF FOUND THEN PERFORM platform.contact_grant_event(g,'refuse',subject,auth); END IF;
    RETURN false; END IF;
  observed:=platform.staff_observed_time();
  IF observed IS NULL OR observed<g.issued_at OR observed>=g.expires_at THEN RETURN false; END IF;
  SELECT k.credential_id INTO credential FROM platform.contact_ceremonies challenge
    JOIN platform.contact_credentials k ON (k.tenant_id,k.environment_id,k.company_id,k.account_id)=(t,e,co,subject)
    JOIN platform.contact_accounts a ON (a.tenant_id,a.environment_id,a.company_id,a.account_id,a.generation)=
      (k.tenant_id,k.environment_id,k.company_id,k.account_id,k.generation)
    WHERE (challenge.tenant_id,challenge.environment_id,challenge.grant_id,challenge.restore_generation,challenge.authentication_id)=(t,e,locator,epoch,auth)
      AND k.restore_generation=epoch AND challenge.consumed_at IS NOT NULL AND observed>=challenge.consumed_at AND observed<challenge.expires_at;
  IF NOT FOUND THEN RETURN false; END IF;
  INSERT INTO platform.contact_sessions VALUES(t,e,co,locator,handle,observed,g.expires_at,auth,credential)
    ON CONFLICT DO NOTHING;
  IF NOT FOUND THEN PERFORM platform.contact_grant_event(g,'refuse',subject,auth); RETURN false; END IF;
  PERFORM platform.contact_grant_event(g,'redeem',subject,auth);
  RETURN true; END $$;

CREATE FUNCTION platform.contact_read(t uuid,e uuid,handle bytea,epoch uuid,expected_grant uuid)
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
  IF observed IS NULL OR observed<s.authenticated_at OR observed>=s.expires_at THEN RETURN; END IF;
  SELECT b.bytes,v.file_name,v.version_id INTO STRICT bytes,label,version FROM platform.document_versions v
    JOIN platform.document_blobs b USING(tenant_id,environment_id,owner_scope,digest)
    WHERE (v.tenant_id,v.environment_id,v.owner_scope,v.record_id,v.entity_id,v.version_id,v.digest)=
      (g.tenant_id,g.environment_id,g.company_id::text,g.record_id,g.entity_id,g.version_id,g.digest)
      AND b.content_type='application/pdf';
  receipt:=platform.contact_grant_event(g,'disclose',g.account_id,s.authentication_id);
  RETURN NEXT; END $$;

REVOKE ALL ON FUNCTION platform.contact_recipient(uuid,uuid,uuid,text,uuid,uuid),
  platform.contact_version_allowed(platform.contact_grants,jsonb),platform.contact_grant_event(platform.contact_grants,text,uuid,uuid),
  platform.contact_live_grant(uuid,uuid,uuid),platform.contact_redeem(uuid,uuid,uuid,uuid,uuid,uuid,uuid,text,text,timestamptz,bytea,uuid),
  platform.contact_read(uuid,uuid,bytea,uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.contact_redeem(uuid,uuid,uuid,uuid,uuid,uuid,uuid,text,text,timestamptz,bytea,uuid) TO north_star_identity;
GRANT EXECUTE ON FUNCTION platform.contact_read(uuid,uuid,bytea,uuid,uuid) TO north_star_contact;

-- Use the released Record title and its governed query to label an attended handoff.
CREATE FUNCTION platform.contact_record_caption(t uuid,e uuid,co uuid,entity text,record_key uuid,release_key uuid)
RETURNS text LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE app jsonb:=platform.document_app(t,e,release_key); target jsonb; column_name text; caption text; scope text; BEGIN
  SELECT value INTO target FROM jsonb_array_elements(platform.document_storage(t,e)->'entities') WHERE value->>'entityId'=entity;
  scope:=CASE WHEN target ? 'legalEntity' THEN co::text ELSE 'shared' END;
  IF NOT platform.document_boundary_granted('northstar.runtime:permission.semantic-query-boundary','northstar.runtime:gateway.semantic-query')
    OR (scope<>'shared' AND NOT platform.document_granted(scope,'northstar.runtime:permission.legal-entity-read-scope','northstar.runtime:scope.legal-entity'))
    THEN RETURN NULL; END IF;
  -- A Record may present a composed read model. Its header declares the label.
  -- A separately authorized direct get must expose that exact stored field.
  SELECT col->>'physicalName' INTO column_name FROM jsonb_array_elements(app->'surfaces') surface,
    jsonb_array_elements(app->'queries') governing,jsonb_array_elements(surface #> '{composition,fields}') display,
    jsonb_array_elements(target->'columns') col,jsonb_array_elements(app->'fields') f
    WHERE surface->>'surfaceRole'='record' AND surface->>'lifecycle'='active'
      AND governing->>'queryId'=surface #>> '{dataSource,targetId}' AND governing->>'lifecycle'='active'
      AND governing #>> '{sourceEntity,targetId}'=entity
      AND display->>'columnId'=surface #>> '{composition,presentation,header,title}'
      AND col->>'canonicalFieldId'=display->>'field' AND f->>'fieldId'=display->>'field'
      AND f->>'lifecycle'='active' AND f->>'classification' IN ('public','internal') AND f #>> '{fieldType,kind}'='textFieldType'
      AND EXISTS(SELECT FROM jsonb_array_elements(app->'queries') q
        WHERE q->>'tier'='q0' AND q->>'queryType'='get' AND q->>'lifecycle'='active' AND NOT q ? 'readModel'
          AND q #>> '{sourceEntity,targetId}'=entity AND q #>> '{filter,kind}'='booleanPredicate' AND q #> '{filter,value}'='true'::jsonb
          AND (q ? 'legalEntityScope')=(scope<>'shared')
          AND jsonb_array_length(coalesce(q->'parameters','[]'::jsonb))=CASE WHEN scope='shared' THEN 0 ELSE 1 END
          AND platform.document_record_query_granted(app,q,scope)
          AND EXISTS(SELECT FROM jsonb_array_elements(q->'selections') sel WHERE sel #>> '{field,targetId}'=display->>'field'))
    ORDER BY surface->>'surfaceId' LIMIT 1;
  IF column_name IS NULL THEN RETURN NULL; END IF;
  EXECUTE format('SELECT left(%I,160) FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2 AND %I=$3 AND %I IS NULL%s',
    column_name,target->>'physicalTableName',target #>> '{recordIdentity,column}',target #>> '{archive,archivedAtColumn}',
    CASE WHEN scope='shared' THEN '' ELSE format(' AND %I=$4',target #>> '{legalEntity,column}') END)
    INTO caption USING t,e,record_key,co;
  RETURN caption; END $$;
REVOKE ALL ON FUNCTION platform.contact_record_caption(uuid,uuid,uuid,text,uuid,uuid) FROM PUBLIC;

-- Identity-only staff preparation and commit use the same server-resolved terms.
CREATE FUNCTION platform.contact_staff_terms(t uuid,e uuid,staff bytea,co uuid,definition text,
  record_key uuid,version_key uuid,action text,prior uuid,epoch uuid,request_key uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE actor uuid; binding record; a platform.contact_accounts; g platform.contact_grants; previous platform.contact_grants; replay platform.contact_grants;
  observed timestamptz; caption_release uuid; publication platform.document_versions; BEGIN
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
      SELECT * INTO STRICT publication FROM platform.document_versions v WHERE
        (v.tenant_id,v.environment_id,v.owner_scope,v.entity_id,v.record_id,v.version_id)=
        (t,e,co::text,previous.entity_id,record_key,previous.version_id);
      RETURN jsonb_build_object('action',action,'issuer',actor,'company',co,'entity',previous.entity_id,'definition',definition,
        'record',record_key,'recordLabel',platform.contact_record_caption(t,e,co,previous.entity_id,record_key,caption_release),
        'recipient',a.contact_id,'recipientLabel',platform.contact_record_caption(t,e,co,a.contact_type,a.contact_id,caption_release),
        'account',a.account_id,'version',previous.version_id,'file',
        CASE WHEN platform.document_generated_allowed(publication.generated_source,publication.release_id,co::text,previous.entity_id,record_key,false)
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
    SELECT * INTO publication FROM platform.document_versions v WHERE (v.tenant_id,v.environment_id,v.owner_scope,v.entity_id,v.record_id,v.version_id)=
      (t,e,co::text,binding.entity,record_key,version_key);
    IF NOT FOUND THEN RETURN NULL; END IF;
    g.tenant_id:=t; g.environment_id:=e; g.company_id:=co; g.entity_id:=binding.entity; g.record_id:=record_key;
    g.version_id:=version_key; g.digest:=publication.digest; g.release_id:=binding.release_id;
    IF NOT platform.contact_version_allowed(g,binding.link) THEN RETURN NULL; END IF; END IF;
  RETURN jsonb_build_object('action',action,'issuer',actor,'company',co,'contactType',binding.contact_type,
    'recipient',binding.contact_id,'recipientLabel',platform.contact_record_caption(t,e,co,binding.contact_type,binding.contact_id,binding.release_id),
    'recordLabel',platform.contact_record_caption(t,e,co,binding.entity,record_key,binding.release_id),'account',a.account_id,'generation',a.generation,'label',binding.link->>'label',
    'definition',definition,'entity',binding.entity,'record',record_key,'version',publication.version_id,'file',publication.file_name,
    'digest',publication.digest,'release',binding.release_id,'fence',binding.fence,'predecessor',prior,
    'hours',(binding.link->>'maximumLifetimeHours')::integer,'restore',epoch); END $$;

CREATE FUNCTION platform.contact_staff_commit(t uuid,e uuid,staff bytea,terms jsonb,enrollment bytea,kid text,deadline timestamptz,request_key uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE co uuid:=(terms->>'company')::uuid; definition text:=terms->>'definition'; record_key uuid:=(terms->>'record')::uuid;
  target uuid:=(terms->>'version')::uuid; action text:=terms->>'action'; prior uuid:=(terms->>'predecessor')::uuid;
  epoch uuid:=(terms->>'restore')::uuid; actor uuid:=(terms->>'issuer')::uuid; account uuid:=(terms->>'account')::uuid;
  gen bigint:=(terms->>'generation')::bigint; active_release uuid:=(terms->>'release')::uuid; observed timestamptz;
  current_terms jsonb; g platform.contact_grants; BEGIN
  current_terms:=platform.contact_staff_terms(t,e,staff,co,definition,record_key,target,action,prior,epoch,request_key);
  observed:=platform.staff_observed_time();
  IF current_terms IS NULL OR current_terms<>terms OR observed IS NULL THEN RETURN NULL; END IF;
  IF action IN ('enroll-start','recover') THEN
    IF deadline IS NULL OR deadline<=observed OR deadline>observed+interval '15 minutes' THEN RETURN NULL; END IF;
    IF action='recover' THEN
      UPDATE platform.contact_accounts SET generation=generation+1 WHERE (tenant_id,environment_id,company_id,account_id)=(t,e,co,account)
        RETURNING generation INTO gen;
    ELSE
      INSERT INTO platform.contact_accounts(tenant_id,environment_id,company_id,contact_type,contact_id,user_handle)
        VALUES(t,e,co,terms->>'contactType',(terms->>'recipient')::uuid,sha256(gen_random_uuid()::text::bytea))
        RETURNING account_id,generation INTO account,gen; END IF;
    INSERT INTO platform.contact_enrollments(tenant_id,environment_id,company_id,account_id,token_digest,generation,issuer_id,
      issued_at,expires_at,definition_id,record_id,release_id,fence,restore_generation)
      VALUES(t,e,co,account,enrollment,gen,actor,observed,deadline,definition,record_key,
        active_release,(terms->>'fence')::bigint,epoch);
    INSERT INTO platform.contact_access_events(tenant_id,environment_id,company_id,event_type,actor_id,account_id,issuer_id,
      entity_id,record_id,definition_id,release_id) VALUES(t,e,co,action,actor,account,actor,terms->>'entity',record_key,definition,active_release);
    RETURN jsonb_build_object('enrollment',true); END IF;
  IF action IN ('issue','reissue') THEN
    SELECT * INTO g FROM platform.contact_grants x WHERE x.grant_id=request_key;
    IF FOUND THEN
      IF (g.expires_at,g.key_id) IS DISTINCT FROM (deadline,kid) THEN RETURN NULL; END IF;
      RETURN jsonb_build_object('grant',g.grant_id,'issuer',g.issuer_id,'aud',g.audience,'exp',extract(epoch FROM g.expires_at),'kid',g.key_id); END IF; END IF;
  IF prior IS NOT NULL THEN
    UPDATE platform.contact_grants SET revoked_at=observed WHERE grant_id=prior AND revoked_at IS NULL
      AND (action<>'reissue' OR expires_at>observed)
      RETURNING * INTO STRICT g;
    PERFORM platform.contact_grant_event(g,'revoke',actor);
    IF action='revoke' THEN RETURN jsonb_build_object('revoked',true); END IF; END IF;
  IF deadline IS NULL OR deadline<=observed OR deadline>observed+make_interval(hours=>(terms->>'hours')::int) THEN
    RAISE EXCEPTION 'Expired customer link confirmation'; END IF;
  INSERT INTO platform.contact_grants(tenant_id,environment_id,company_id,account_id,generation,restore_generation,definition_id,entity_id,grant_id,
    record_id,version_id,digest,issuer_id,release_id,fence,key_id,audience,issued_at,expires_at,predecessor)
    SELECT t,e,co,account,gen,epoch,definition,terms->>'entity',request_key,record_key,target,terms->>'digest',actor,active_release,
      (terms->>'fence')::bigint,kid,r.origin,observed,deadline,prior FROM platform.contact_realms r
      WHERE (r.tenant_id,r.environment_id,r.restore_generation)=(t,e,epoch) RETURNING * INTO STRICT g;
  PERFORM platform.contact_grant_event(g,action,actor);
  RETURN jsonb_build_object('grant',g.grant_id,'issuer',actor,'aud',g.audience,'exp',floor(extract(epoch FROM deadline)),
    'kid',kid); END $$;

CREATE FUNCTION platform.contact_complete_enrollment(t uuid,e uuid,token bytea,epoch uuid,cred text,pub bytea,counter bigint,backup boolean)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE i platform.contact_enrollments; a platform.contact_accounts; binding record; observed timestamptz; BEGIN
  SELECT * INTO i FROM platform.contact_enrollments WHERE (tenant_id,environment_id,token_digest)=(t,e,token);
  IF NOT FOUND THEN RETURN false; END IF;
  PERFORM FROM platform.staff_accounts WHERE (tenant_id,environment_id,principal_id)=(t,e,i.issuer_id) FOR SHARE;
  SELECT * INTO STRICT a FROM platform.contact_accounts WHERE (tenant_id,environment_id,company_id,account_id)=
    (t,e,i.company_id,i.account_id) FOR UPDATE;
  SELECT * INTO STRICT i FROM platform.contact_enrollments WHERE token_digest=token FOR UPDATE;
  SELECT * INTO binding FROM platform.contact_recipient(t,e,i.company_id,i.definition_id,i.record_id,i.issuer_id);
  observed:=platform.staff_observed_time();
  IF binding.contact_id IS DISTINCT FROM a.contact_id OR binding.contact_type IS DISTINCT FROM a.contact_type
    OR binding.fence IS DISTINCT FROM i.fence OR binding.release_id IS DISTINCT FROM i.release_id
    OR i.generation<>a.generation OR i.consumed_at IS NOT NULL OR observed IS NULL OR observed<i.issued_at OR observed>=i.expires_at
    OR NOT platform.document_granted(i.company_id::text,'northstar.contacts:permission.enroll','northstar.contacts:resource.links')
    OR i.restore_generation<>epoch OR NOT EXISTS(SELECT FROM platform.contact_realms r
      WHERE (r.tenant_id,r.environment_id,r.restore_generation)=(t,e,epoch) FOR SHARE)
    THEN RETURN false; END IF;
  INSERT INTO platform.contact_credentials VALUES(t,e,i.company_id,a.account_id,a.generation,epoch,cred,pub,counter,backup);
  UPDATE platform.contact_enrollments SET consumed_at=observed WHERE token_digest=token;
  INSERT INTO platform.contact_access_events(tenant_id,environment_id,company_id,event_type,actor_id,account_id,issuer_id,
    entity_id,record_id,definition_id,release_id) VALUES(t,e,i.company_id,'enroll',a.account_id,a.account_id,i.issuer_id,
    binding.entity,i.record_id,i.definition_id,i.release_id);
  RETURN true; END $$;
REVOKE ALL ON FUNCTION platform.contact_staff_terms(uuid,uuid,bytea,uuid,text,uuid,uuid,text,uuid,uuid,uuid),
  platform.contact_staff_commit(uuid,uuid,bytea,jsonb,bytea,text,timestamptz,uuid),
  platform.contact_complete_enrollment(uuid,uuid,bytea,uuid,text,bytea,bigint,boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.contact_staff_terms(uuid,uuid,bytea,uuid,text,uuid,uuid,text,uuid,uuid,uuid),
  platform.contact_staff_commit(uuid,uuid,bytea,jsonb,bytea,text,timestamptz,uuid),
  platform.contact_complete_enrollment(uuid,uuid,bytea,uuid,text,bytea,bigint,boolean) TO north_star_identity;

CREATE FUNCTION platform.contact_record_activity(co uuid,entity text,record_key uuid)
RETURNS TABLE(event_id uuid,event_type text,actor_id uuid,grant_id uuid,version_id uuid,occurred_at timestamptz,definition_id text,actor_label text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT ev.event_id,ev.event_type,ev.actor_id,ev.grant_id,ev.version_id,ev.occurred_at,ev.definition_id,
    coalesce(staff.display_name,platform.contact_record_caption(ev.tenant_id,ev.environment_id,co,ca.contact_type,ca.contact_id,p.release_id))
    FROM platform.document_identity() i
    JOIN platform.contact_access_events ev USING(tenant_id,environment_id)
    JOIN platform.active_release_pointers p USING(tenant_id,environment_id)
    LEFT JOIN platform.staff_accounts staff ON (staff.tenant_id,staff.environment_id,staff.principal_id)=(ev.tenant_id,ev.environment_id,ev.actor_id)
    LEFT JOIN platform.contact_accounts ca ON (ca.tenant_id,ca.environment_id,ca.company_id,ca.account_id)=(ev.tenant_id,ev.environment_id,ev.company_id,ev.actor_id)
    WHERE (ev.company_id,ev.entity_id,ev.record_id)=(co,entity,record_key)
      AND platform.document_fields(co::text,entity,'view') IS NOT NULL AND platform.document_record_revision(i.tenant_id,
        i.environment_id,platform.document_storage(i.tenant_id,i.environment_id),entity,co::text,record_key) IS NOT NULL
    ORDER BY ev.occurred_at DESC,ev.event_id LIMIT 50
$$;
REVOKE ALL ON FUNCTION platform.contact_record_activity(uuid,text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.contact_record_activity(uuid,text,uuid) TO north_star_runtime;

CREATE FUNCTION platform.contact_task(t uuid,e uuid,handle bytea,epoch uuid,expected_grant uuid) RETURNS TABLE(task jsonb)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE s platform.contact_sessions; g platform.contact_grants; observed timestamptz; BEGIN
  SELECT * INTO s FROM platform.contact_sessions WHERE (tenant_id,environment_id,handle_digest)=(t,e,handle);
  IF NOT FOUND OR s.grant_id IS DISTINCT FROM expected_grant THEN RETURN; END IF;
  g:=platform.contact_live_grant(s.grant_id,epoch);
  observed:=platform.staff_observed_time();
  IF g.grant_id IS NULL OR observed IS NULL OR observed<s.authenticated_at OR observed>=s.expires_at THEN RETURN; END IF;
  RETURN QUERY SELECT value FROM platform.tenant_release_projection_links p
    JOIN platform.tenant_release_chunk_links c USING(tenant_id,environment_id,release_id,projection_instance_id)
    JOIN platform.release_artifact_blobs b ON b.content_hash=c.chunk_hash AND b.artifact_kind='projectionChunk',
    jsonb_array_elements((convert_from(b.canonical_bytes,'UTF8')::jsonb)->'contactTasks') value
    WHERE (p.tenant_id,p.environment_id,p.release_id)=(g.tenant_id,g.environment_id,g.release_id)
      AND p.projection_family_id='northstar.compiler:projection-family.documents' AND value->>'definitionId'=g.definition_id; END $$;
REVOKE ALL ON FUNCTION platform.contact_task(uuid,uuid,bytea,uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.contact_task(uuid,uuid,bytea,uuid,uuid) TO north_star_contact;

-- A restore rotates this value outside the backup before the restored
-- deployment starts. Both services require their external generation to match.
CREATE FUNCTION platform.contact_realm_matches(t uuid,e uuid,contact_origin text,rp text,epoch uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS(SELECT FROM platform.contact_realms r WHERE (r.tenant_id,r.environment_id,r.origin,r.rp_id,r.restore_generation)=
    (t,e,contact_origin,rp,epoch))
$$;
REVOKE ALL ON FUNCTION platform.contact_realm_matches(uuid,uuid,text,text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.contact_realm_matches(uuid,uuid,text,text,uuid) TO north_star_identity,north_star_contact;

CREATE FUNCTION platform.contact_command_authority(co uuid,entity text,record_key uuid)
RETURNS TABLE(can_issue boolean,can_enroll boolean) LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT platform.document_granted(co::text,'northstar.contacts:permission.issue','northstar.contacts:resource.links'),
    platform.document_granted(co::text,'northstar.contacts:permission.enroll','northstar.contacts:resource.links')
    FROM platform.document_identity() i WHERE platform.document_fields(co::text,entity,'view') IS NOT NULL
      AND platform.document_record_revision(i.tenant_id,i.environment_id,platform.document_storage(i.tenant_id,i.environment_id),entity,co::text,record_key) IS NOT NULL
$$;
REVOKE ALL ON FUNCTION platform.contact_command_authority(uuid,text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.contact_command_authority(uuid,text,uuid) TO north_star_runtime;

CREATE FUNCTION platform.contact_outstanding_grants(co uuid,entity text,record_key uuid,definition text)
RETURNS TABLE(id uuid,recipient text,publication text,version uuid)
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT g.grant_id,coalesce(platform.contact_record_caption(g.tenant_id,g.environment_id,co,a.contact_type,a.contact_id,p.release_id),a.contact_id::text),
    CASE WHEN platform.document_generated_allowed(v.generated_source,v.release_id,co::text,entity,record_key,false)
      THEN v.file_name ELSE g.version_id::text END,g.version_id FROM platform.document_identity() i
    JOIN platform.active_release_pointers p USING(tenant_id,environment_id)
    JOIN platform.contact_grants g USING(tenant_id,environment_id,release_id,fence)
    JOIN platform.contact_realms r USING(tenant_id,environment_id,restore_generation)
    JOIN platform.contact_accounts a USING(tenant_id,environment_id,company_id,account_id,generation)
    JOIN platform.document_versions v ON (v.tenant_id,v.environment_id,v.owner_scope,v.version_id)=(g.tenant_id,g.environment_id,co::text,g.version_id)
    WHERE (g.company_id,g.entity_id,g.record_id,g.definition_id)=(co,entity,record_key,definition)
      AND g.revoked_at IS NULL AND g.expires_at>platform.staff_observed_time()
      AND (SELECT can_issue FROM platform.contact_command_authority(co,entity,record_key))
    ORDER BY g.issued_at,g.grant_id
$$;
REVOKE ALL ON FUNCTION platform.contact_outstanding_grants(uuid,text,uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.contact_outstanding_grants(uuid,text,uuid,text) TO north_star_runtime;

CREATE FUNCTION platform.contact_publications(co uuid,entity text,record_key uuid,definition text)
RETURNS TABLE(version_id uuid,file_name text,issued_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT v.version_id,v.file_name,v.created_at FROM platform.document_identity() i
    JOIN platform.document_versions v USING(tenant_id,environment_id),
    jsonb_array_elements(platform.document_app(i.tenant_id,i.environment_id)->'customerLinks') d
    WHERE d->>'definitionId'=definition AND d->>'entityId'=entity
      AND (v.owner_scope,v.record_id,v.entity_id)=(co::text,record_key,entity)
      AND v.generated_source->>'templateId'=d #>> '{purpose,templateId}'
      AND v.generated_source->>'revisionId'=d #>> '{purpose,revisionId}'
      AND platform.document_fields(co::text,entity,'download') IS NOT NULL
      AND platform.document_granted(co::text,'northstar.contacts:permission.issue','northstar.contacts:resource.links')
      AND platform.document_generated_allowed(v.generated_source,v.release_id,co::text,entity,record_key,false)
    ORDER BY v.created_at DESC,v.version_id LIMIT 20
$$;
REVOKE ALL ON FUNCTION platform.contact_publications(uuid,text,uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.contact_publications(uuid,text,uuid,text) TO north_star_runtime;

-- The scanner reads the bytes behind the same locked stage it will attest.
CREATE FUNCTION platform.document_scan_content(t uuid,e uuid,p uuid,upload uuid,hash text)
RETURNS TABLE(bytes bytea,content_type text) LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT s.bytes,s.content_type FROM platform.document_scan_stage(t,e,p,upload,hash) s
$$;
REVOKE ALL ON FUNCTION platform.document_scan_content(uuid,uuid,uuid,uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.document_scan_content(uuid,uuid,uuid,uuid,text) TO north_star_document_scanner;
