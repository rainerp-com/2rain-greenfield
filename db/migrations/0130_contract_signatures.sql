-- X14 slice 4a-1 (docs/design-notes/X14-CONTRACT-SIGNING.md). A named contact
-- signs one exact generated version under one consent revision with a fresh
-- passkey assertion over the canonical intent; an isolated platform key seals
-- the receipt bytes. SQL never serializes JSON for hashing: the API builds
-- canonical bytes, SQL compares their jsonb with its own and hashes bytes.
-- Number 0130 (after 0128_customer_link_uploads): contact_recipient,
-- contact_live_grant, contact_staff_terms and the event CHECK carry uploads'
-- submitFiles terms as well as this file's sign terms.

CREATE ROLE north_star_receipt_signer LOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB NOREPLICATION;
GRANT USAGE ON SCHEMA platform TO north_star_receipt_signer;
ALTER ROLE north_star_receipt_signer SET log_parameter_max_length_on_error = 0;
ALTER ROLE north_star_receipt_signer SET log_parameter_max_length = 0;

ALTER TABLE platform.contact_access_events DROP CONSTRAINT contact_access_events_event_type_check;
ALTER TABLE platform.contact_access_events ADD CONSTRAINT contact_access_events_event_type_check CHECK(event_type IN
  ('enroll-start','enroll','recover','issue','reissue','revoke','redeem','disclose','refuse','decide','submit','sign','sign-void','receipt-read'));

-- A sign ceremony is begun for this session's account and credential, stores
-- the reply before verification and is marked verified only by the identity
-- service after verifyAuthenticationResponse succeeds.
ALTER TABLE platform.contact_ceremonies
  ADD COLUMN purpose text NOT NULL DEFAULT 'redeem' CHECK(purpose IN ('redeem','sign')),
  ADD COLUMN account_id uuid, ADD COLUMN credential_id text REFERENCES platform.contact_credentials(credential_id),
  ADD COLUMN answered_at timestamptz, ADD COLUMN authenticator_data bytea, ADD COLUMN client_data_json bytea,
  ADD COLUMN assertion_signature bytea, ADD COLUMN verified_at timestamptz,
  ADD CONSTRAINT contact_ceremony_sign_terms CHECK(purpose='redeem' OR (grant_id IS NOT NULL AND account_id IS NOT NULL AND credential_id IS NOT NULL)),
  ADD CONSTRAINT contact_ceremony_reply CHECK(num_nonnulls(answered_at,authenticator_data,client_data_json,assertion_signature) IN (0,4)),
  ADD CONSTRAINT contact_ceremony_verified_after_reply CHECK(verified_at IS NULL OR (answered_at IS NOT NULL AND verified_at>=answered_at));

ALTER TABLE platform.contact_grants ADD COLUMN obligation_id uuid, ADD COLUMN pointer_revision bigint,
  ADD CONSTRAINT contact_grant_obligation CHECK(num_nonnulls(obligation_id,pointer_revision) IN (0,2));

-- Set-once and free-column guards for the few mutable signature columns.
CREATE FUNCTION platform.signature_column_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE o jsonb:=to_jsonb(OLD); n jsonb:=to_jsonb(NEW); k text; BEGIN
  FOR k IN SELECT jsonb_object_keys(o) LOOP
    CONTINUE WHEN o->k IS NOT DISTINCT FROM n->k;
    CONTINUE WHEN TG_ARGV[0]='free' AND k=ANY(TG_ARGV[1:]);
    CONTINUE WHEN TG_ARGV[0]='once' AND k=ANY(TG_ARGV[1:]) AND o->k='null'::jsonb;
    RAISE EXCEPTION 'Signature evidence cannot be changed' USING ERRCODE='55000'; END LOOP;
  RETURN NEW; END $$;

CREATE TABLE platform.consent_text_revisions (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL,
  consent_digest text NOT NULL CHECK(consent_digest ~ '^[0-9a-f]{64}$'),
  consent_id text NOT NULL, revision integer NOT NULL CHECK(revision>0), locale text NOT NULL,
  title text NOT NULL, body text NOT NULL CHECK(length(body) BETWEEN 20 AND 4000 AND normalize(body,NFC)=body),
  canonical_bytes bytea NOT NULL CHECK(encode(sha256(canonical_bytes),'hex')=consent_digest),
  first_presented_at timestamptz NOT NULL,
  PRIMARY KEY(tenant_id,environment_id,consent_digest),
  UNIQUE(tenant_id,environment_id,consent_id,revision,locale),
  FOREIGN KEY(tenant_id,environment_id) REFERENCES platform.environments(tenant_id,id)
);
CREATE TRIGGER consent_text_revisions_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON platform.consent_text_revisions
  FOR EACH STATEMENT EXECUTE FUNCTION platform.refuse_staff_audit_change();

-- One mutable pointer per record slot; every point increments pointer_revision.
CREATE TABLE platform.signature_obligations (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL,
  obligation_id uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  definition_id text NOT NULL, entity_id text NOT NULL, record_id uuid NOT NULL, field_id text NOT NULL,
  version_id uuid NOT NULL, digest text NOT NULL, consent_digest text NOT NULL,
  pointer_revision bigint NOT NULL CHECK(pointer_revision>0),
  status text NOT NULL CHECK(status IN ('open','complete','declined','voided')),
  release_id uuid NOT NULL, fence bigint NOT NULL,
  PRIMARY KEY(tenant_id,environment_id,company_id,obligation_id),
  UNIQUE(tenant_id,environment_id,company_id,entity_id,record_id,field_id),
  FOREIGN KEY(tenant_id,environment_id,version_id) REFERENCES platform.document_versions(tenant_id,environment_id,version_id),
  FOREIGN KEY(tenant_id,environment_id,consent_digest) REFERENCES platform.consent_text_revisions
);
CREATE TRIGGER signature_obligations_columns BEFORE UPDATE ON platform.signature_obligations FOR EACH ROW
  EXECUTE FUNCTION platform.signature_column_guard('free','definition_id','version_id','digest','consent_digest','pointer_revision','status','release_id','fence');
CREATE TRIGGER signature_obligations_retained BEFORE DELETE OR TRUNCATE ON platform.signature_obligations
  FOR EACH STATEMENT EXECUTE FUNCTION platform.refuse_staff_audit_change();
ALTER TABLE platform.contact_grants ADD FOREIGN KEY(obligation_id) REFERENCES platform.signature_obligations(obligation_id);

CREATE TABLE platform.signature_challenges (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL,
  challenge_digest bytea PRIMARY KEY CHECK(octet_length(challenge_digest)=32),
  intent bytea NOT NULL, handle_digest bytea NOT NULL CHECK(octet_length(handle_digest)=32),
  grant_id uuid NOT NULL, obligation_id uuid NOT NULL REFERENCES platform.signature_obligations(obligation_id),
  pointer_revision bigint NOT NULL, version_id uuid NOT NULL, digest text NOT NULL, consent_digest text NOT NULL,
  position integer NOT NULL CHECK(position>0), outcome text NOT NULL CHECK(outcome IN ('sign')),
  capture_digest text NOT NULL CHECK(capture_digest ~ '^[0-9a-f]{64}$'),
  disclose_event_id uuid REFERENCES platform.contact_access_events(event_id),
  issued_at timestamptz NOT NULL, expires_at timestamptz NOT NULL, consumed_at timestamptz,
  FOREIGN KEY(tenant_id,environment_id,company_id,grant_id) REFERENCES platform.contact_grants,
  CHECK(expires_at>issued_at AND expires_at<=issued_at+interval '10 minutes'),
  CHECK(consumed_at IS NULL OR consumed_at>=issued_at)
);

-- The deployment-global key history. A row is trusted only after the API
-- verifies its forward statement chain from a root kid pinned outside the database.
CREATE TABLE platform.receipt_signing_keys (
  kid text PRIMARY KEY CHECK(kid ~ '^[0-9a-f]{64}$'),
  alg text NOT NULL CHECK(alg='Ed25519'), spki bytea NOT NULL CHECK(encode(sha256(spki),'hex')=kid),
  activated_at timestamptz NOT NULL, retired_at timestamptz, revoked_at timestamptz, revocation_reason text,
  predecessor_kid text UNIQUE REFERENCES platform.receipt_signing_keys(kid),
  rotation_statement bytea CHECK(octet_length(rotation_statement)=64),
  CHECK((predecessor_kid IS NULL)=(rotation_statement IS NULL)),
  CHECK(retired_at IS NULL OR retired_at>=activated_at),
  CHECK((revoked_at IS NULL)=(revocation_reason IS NULL))
);
CREATE UNIQUE INDEX receipt_signing_key_active ON platform.receipt_signing_keys((true)) WHERE retired_at IS NULL AND revoked_at IS NULL;
CREATE TRIGGER receipt_signing_keys_columns BEFORE UPDATE ON platform.receipt_signing_keys FOR EACH ROW
  EXECUTE FUNCTION platform.signature_column_guard('once','retired_at','revoked_at','revocation_reason');
CREATE TRIGGER receipt_signing_keys_retained BEFORE DELETE OR TRUNCATE ON platform.receipt_signing_keys
  FOR EACH STATEMENT EXECUTE FUNCTION platform.refuse_staff_audit_change();
CREATE TABLE platform.receipt_key_events (
  event_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_kind text NOT NULL CHECK(event_kind IN ('root','rotate','retire','revoke','break-glass-root','reseal')),
  kid text NOT NULL REFERENCES platform.receipt_signing_keys(kid), operator text NOT NULL CHECK(length(operator) BETWEEN 1 AND 200),
  reason text CHECK(length(reason)<=500), occurred_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TRIGGER receipt_key_events_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON platform.receipt_key_events
  FOR EACH STATEMENT EXECUTE FUNCTION platform.refuse_staff_audit_change();

-- The fact. A void is a separate row referencing the original; both stay.
CREATE TABLE platform.signature_outcomes (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL,
  owner_scope text GENERATED ALWAYS AS (company_id::text) STORED,
  outcome_id uuid NOT NULL UNIQUE, obligation_id uuid NOT NULL REFERENCES platform.signature_obligations(obligation_id),
  pointer_revision bigint NOT NULL, position integer NOT NULL CHECK(position>0),
  kind text NOT NULL CHECK(kind IN ('signed','declined','voided')),
  voids uuid UNIQUE REFERENCES platform.signature_outcomes(outcome_id), CHECK((kind='voided')=(voids IS NOT NULL)),
  signer_account_id uuid, signer_principal_id uuid, contact_type text, contact_id uuid,
  display_name text NOT NULL, role_id text, role_label text, capacity_label text, on_behalf_of text,
  CHECK(num_nonnulls(signer_account_id,signer_principal_id)=1),
  version_id uuid NOT NULL, digest text NOT NULL, consent_digest text NOT NULL,
  capture jsonb, capture_digest text, authentication_id uuid UNIQUE REFERENCES platform.contact_ceremonies(authentication_id),
  intent bytea, authenticator_data bytea, client_data_json bytea, assertion_signature bytea,
  credential_id text, credential_public_key bytea, served_at timestamptz, disclose_event_id uuid REFERENCES platform.contact_access_events(event_id),
  CHECK(kind='voided' OR num_nonnulls(capture,capture_digest,authentication_id,intent,authenticator_data,client_data_json,
    assertion_signature,credential_id,credential_public_key,served_at,disclose_event_id)=11),
  grant_id uuid, request_key uuid NOT NULL, request_digest bytea NOT NULL CHECK(octet_length(request_digest)=32),
  release_id uuid NOT NULL, fence bigint NOT NULL, occurred_at timestamptz NOT NULL, reason text CHECK(length(reason)<=500),
  receipt bytea NOT NULL, receipt_sha256 text NOT NULL, CHECK(receipt_sha256=encode(sha256(receipt),'hex')),
  event_id uuid NOT NULL UNIQUE REFERENCES platform.contact_access_events(event_id), invocation_id uuid NOT NULL UNIQUE,
  PRIMARY KEY(tenant_id,environment_id,company_id,outcome_id),
  UNIQUE(tenant_id,environment_id,request_key),
  FOREIGN KEY(tenant_id,environment_id,company_id,grant_id) REFERENCES platform.contact_grants,
  FOREIGN KEY(tenant_id,environment_id,version_id) REFERENCES platform.document_versions(tenant_id,environment_id,version_id),
  FOREIGN KEY(tenant_id,environment_id,owner_scope,digest) REFERENCES platform.document_blobs(tenant_id,environment_id,owner_scope,digest),
  FOREIGN KEY(tenant_id,environment_id,consent_digest) REFERENCES platform.consent_text_revisions,
  FOREIGN KEY(tenant_id,environment_id,invocation_id) REFERENCES platform.trust_action_invocations(tenant_id,environment_id,invocation_id)
);
CREATE UNIQUE INDEX signature_one_outcome ON platform.signature_outcomes(obligation_id,pointer_revision,position) WHERE kind IN ('signed','declined');
CREATE TRIGGER signature_outcomes_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON platform.signature_outcomes
  FOR EACH STATEMENT EXECUTE FUNCTION platform.refuse_staff_audit_change();

CREATE TABLE platform.signature_receipt_seals (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL,
  seal_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  outcome_id uuid NOT NULL REFERENCES platform.signature_outcomes(outcome_id),
  kid text NOT NULL REFERENCES platform.receipt_signing_keys(kid),
  sealed_at timestamptz NOT NULL, signature bytea NOT NULL CHECK(octet_length(signature)=64),
  flagged_at timestamptz, superseded_at timestamptz
);
CREATE UNIQUE INDEX signature_live_seal ON platform.signature_receipt_seals(outcome_id,kid) WHERE superseded_at IS NULL;
CREATE TRIGGER signature_receipt_seals_columns BEFORE UPDATE ON platform.signature_receipt_seals FOR EACH ROW
  EXECUTE FUNCTION platform.signature_column_guard('once','flagged_at','superseded_at');
CREATE TRIGGER signature_receipt_seals_retained BEFORE DELETE OR TRUNCATE ON platform.signature_receipt_seals
  FOR EACH STATEMENT EXECUTE FUNCTION platform.refuse_staff_audit_change();

DO $$ DECLARE tab text; BEGIN
  FOREACH tab IN ARRAY ARRAY['consent_text_revisions','signature_obligations','signature_challenges','receipt_signing_keys',
    'receipt_key_events','signature_outcomes','signature_receipt_seals'] LOOP
    EXECUTE format('ALTER TABLE platform.%I ENABLE ROW LEVEL SECURITY',tab);
    EXECUTE format('ALTER TABLE platform.%I FORCE ROW LEVEL SECURITY',tab);
    EXECUTE format('REVOKE ALL ON platform.%I FROM PUBLIC',tab); END LOOP; END $$;

-- A signature slot is not a file field: the upload, list and limit paths see
-- files fields only (a slot has no maxCount, so a count check would pass).
ALTER FUNCTION platform.document_module_fields(text,text,text,uuid) RENAME TO document_module_fields_declared;
CREATE FUNCTION platform.document_module_fields(scope text,entity text,action text,active_release uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT CASE WHEN d IS NULL THEN NULL ELSE jsonb_set(d,'{fields}',coalesce((SELECT jsonb_agg(f) FROM jsonb_array_elements(d->'fields') f
    WHERE coalesce(f->>'type','files')='files'),'[]'::jsonb)) END
    FROM platform.document_module_fields_declared(scope,entity,action,active_release) d
$$;
REVOKE ALL ON FUNCTION platform.document_module_fields(text,text,text,uuid),
  platform.document_module_fields_declared(text,text,text,uuid) FROM PUBLIC;

-- Receipt times: UTC, microseconds, one spelling.
CREATE FUNCTION platform.signature_time_text(x timestamptz) RETURNS text
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT to_char(x AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')
$$;
CREATE FUNCTION platform.signature_time_parse(x text) RETURNS timestamptz
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE parsed timestamptz; BEGIN
  IF x IS NULL OR x !~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$' THEN RETURN NULL; END IF;
  parsed:=x::timestamptz;
  IF platform.signature_time_text(parsed)<>x THEN RETURN NULL; END IF;
  RETURN parsed;
EXCEPTION WHEN OTHERS THEN RETURN NULL; END $$;
-- Exact bytes from the API parsed for a semantic comparison; NULL if not JSON.
CREATE FUNCTION platform.signature_json(x bytea) RETURNS jsonb
LANGUAGE plpgsql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  RETURN convert_from(x,'UTF8')::jsonb;
EXCEPTION WHEN OTHERS THEN RETURN NULL; END $$;
CREATE FUNCTION platform.signature_b64u(x bytea) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT translate(encode(x,'base64'),'+/='||chr(10),'-_')
$$;

-- The receipt time is proposed from the database clock, never the API host's.
CREATE FUNCTION platform.signature_proposed_time() RETURNS text
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT platform.signature_time_text(platform.staff_observed_time())
$$;

CREATE FUNCTION platform.signature_slot(app jsonb,field text) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT value FROM jsonb_array_elements(coalesce(app->'documentFields','[]')) WHERE value->>'type'='signature' AND value->>'fieldId'=field
$$;

-- The pointer rule: the only liveness term a sign grant adds.
CREATE FUNCTION platform.signature_grant_current(g platform.contact_grants) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS(SELECT FROM platform.signature_obligations o WHERE o.obligation_id=g.obligation_id
    AND (o.tenant_id,o.environment_id,o.company_id)=(g.tenant_id,g.environment_id,g.company_id)
    AND o.pointer_revision=g.pointer_revision)
$$;

-- Uploads' (0128) recipient resolution, admitting a Sign definition beside View, Decide and Submit files.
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
    WHERE value->>'definitionId'=definition AND value #>> '{purpose,kind}' IN ('view','decide','submitFiles','sign');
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

-- Uploads' (0128) live grant plus the pointer rule for sign grants. Obligation status
-- is not a liveness term: a signed grant stays live for its receipt page.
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
  IF (binding.link #>> '{purpose,kind}'='sign')<>(g.obligation_id IS NOT NULL)
    OR (g.obligation_id IS NOT NULL AND NOT platform.signature_grant_current(g)) THEN RETURN NULL; END IF;
  observed:=platform.staff_observed_time();
  IF observed IS NULL OR observed<g.issued_at OR observed>=g.expires_at THEN RETURN NULL; END IF;
  RETURN g; END $$;

-- 0116's redemption, refusing a sign ceremony (it proves an intent, not a sign-in).
CREATE OR REPLACE FUNCTION platform.contact_redeem(t uuid,e uuid,co uuid,subject uuid,locator uuid,epoch uuid,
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
      AND challenge.purpose='redeem'
      AND k.restore_generation=epoch AND challenge.consumed_at IS NOT NULL AND observed>=challenge.consumed_at AND observed<challenge.expires_at;
  IF NOT FOUND THEN RETURN false; END IF;
  INSERT INTO platform.contact_sessions VALUES(t,e,co,locator,handle,observed,g.expires_at,auth,credential)
    ON CONFLICT DO NOTHING;
  IF NOT FOUND THEN PERFORM platform.contact_grant_event(g,'refuse',subject,auth); RETURN false; END IF;
  PERFORM platform.contact_grant_event(g,'redeem',subject,auth);
  RETURN true; END $$;

-- Lock a record for a signature writer: source lines, company master, then the
-- header FOR UPDATE, as 0127 does. Returns the header's storage entry.
CREATE FUNCTION platform.signature_lock_record(t uuid,e uuid,co uuid,entity text,record_key uuid,source jsonb)
RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE storage jsonb:=platform.document_storage(t,e); target jsonb; master jsonb; BEGIN
  SELECT value INTO target FROM jsonb_array_elements(storage->'entities') WHERE value->>'entityId'=entity
    AND value->>'lifecycle'='active' AND value ? 'legalEntity' AND value->>'storageClass'='dedicatedTable';
  SELECT value INTO master FROM jsonb_array_elements(storage->'entities') WHERE value ? 'legalEntityMaster';
  IF target IS NULL OR master IS NULL OR source IS NULL THEN RETURN NULL; END IF;
  PERFORM platform.contact_lock_source_lines(t,e,storage,source,co,record_key);
  EXECUTE format('SELECT 1 FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2 AND %I=$3 FOR SHARE',
    master->>'physicalTableName',master #>> '{recordIdentity,column}') USING t,e,co;
  EXECUTE format('SELECT 1 FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2 AND %I=$3 AND %I=$4 FOR UPDATE',
    target->>'physicalTableName',target #>> '{legalEntity,column}',target #>> '{recordIdentity,column}') USING t,e,co,record_key;
  RETURN target; END $$;

-- [C5] Point learns the contact account without locks, then locks in the one order.
CREATE FUNCTION platform.signature_recipient_peek(t uuid,e uuid,co uuid,definition text,record_key uuid)
RETURNS TABLE(contact_type text,contact_id uuid) LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE storage jsonb:=platform.document_storage(t,e); link jsonb; target jsonb; rel jsonb; BEGIN
  SELECT value INTO link FROM jsonb_array_elements(platform.document_app(t,e)->'customerLinks')
    WHERE value->>'definitionId'=definition AND value #>> '{purpose,kind}'='sign';
  SELECT value INTO target FROM jsonb_array_elements(storage->'entities') WHERE value->>'entityId'=link->>'entityId'
    AND value->>'storageClass'='dedicatedTable' AND value ? 'legalEntity';
  SELECT value INTO rel FROM jsonb_array_elements(storage->'relations') WHERE value->>'relationId'=link->>'contactRelationId'
    AND value->>'ownership'='reference';
  IF target IS NULL OR rel IS NULL THEN RETURN; END IF;
  contact_type:=rel->>'targetEntityId';
  EXECUTE format('SELECT %I FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2 AND %I=$3 AND %I=$4',
    rel #>> '{relationColumn,physicalName}',target->>'physicalTableName',target #>> '{legalEntity,column}',
    target #>> '{recordIdentity,column}') INTO contact_id USING t,e,co,record_key;
  IF contact_id IS NOT NULL THEN RETURN NEXT; END IF; END $$;

-- One trust receipt for a slot change on the governing record at its current revision.
CREATE FUNCTION platform.signature_trust_receipt(t uuid,e uuid,co uuid,release uuid,principal uuid,request_key uuid,
  action text,entity text,record_key uuid,slot_field text,old_state text,new_state text,outcome uuid,observed timestamptz)
RETURNS uuid LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE invocation uuid:=gen_random_uuid(); change uuid:=gen_random_uuid(); domain_event uuid:=gen_random_uuid();
  outbox uuid:=gen_random_uuid(); correlation uuid:=gen_random_uuid(); root text; revision bigint; field text; metadata jsonb;
  policy text; event_name text:=replace(action,':operation.',':event.'); BEGIN
  SELECT r.content_hash INTO STRICT root FROM platform.tenant_releases r WHERE (r.tenant_id,r.environment_id,r.release_id)=(t,e,release);
  SELECT x.policy_version::text INTO policy FROM platform.current_policy_epochs x WHERE (x.tenant_id,x.environment_id)=(t,e);
  revision:=platform.document_record_revision(t,e,platform.document_storage(t,e),entity,co::text,record_key);
  IF revision IS NULL OR revision<1 THEN RAISE EXCEPTION 'Unavailable signature record' USING ERRCODE='D0404'; END IF;
  field:=regexp_replace(slot_field,'[^A-Za-z0-9_.-]','.','g');
  IF length(field)>120 THEN field:='field.'||encode(sha256(convert_to(slot_field,'UTF8')),'hex'); END IF;
  metadata:=jsonb_build_object('operationId',jsonb_build_object('classification','INTERNAL','representation','VALUE','value',action),
    'requestKind',jsonb_build_object('classification','INTERNAL','representation','VALUE','value','signature'),
    'outcomeId',jsonb_build_object('classification','INTERNAL','representation','VALUE','value',outcome::text));
  INSERT INTO platform.trust_action_invocations(tenant_id,environment_id,invocation_id,invocation_version,request_id,action_id,channel,outcome,
    correlation_id,release_id,release_content_hash,execution_principal_kind,execution_principal_id,
    policy_evidence_version,policy_decision,policy_version,policy_evaluator_version,policy_inputs,metadata,change_document_id,domain_event_id,outbox_id,recorded_at)
    VALUES(t,e,invocation,'northstar.action-invocation/v1',request_key,action,'UI','SUCCEEDED',correlation,release,root,
      'HUMAN',principal,'northstar.policy-decision-evidence/v1','ALLOW',coalesce(policy,'0'),'northstar.contract-signature/v1',
      metadata,metadata,change,domain_event,outbox,observed);
  INSERT INTO platform.trust_business_change_documents(tenant_id,environment_id,change_document_id,document_version,invocation_id,request_id,action_id,
    correlation_id,release_id,release_content_hash,record_type,record_id,revision,changes,execution_principal_kind,execution_principal_id,
    domain_event_id,outbox_id,recorded_at)
    VALUES(t,e,change,'northstar.business-change-document/v1',invocation,request_key,action,correlation,release,root,
      entity,record_key::text,revision,jsonb_build_array(jsonb_build_object('fieldId',field,'classification','INTERNAL',
        'oldState',jsonb_build_object('state','VALUE','representation','VALUE','value',old_state),
        'newState',jsonb_build_object('state','VALUE','representation','VALUE','value',new_state))),
      'HUMAN',principal,domain_event,outbox,observed);
  INSERT INTO platform.trust_domain_events(tenant_id,environment_id,domain_event_id,domain_event_version,invocation_id,change_document_id,request_id,
    action_id,correlation_id,release_id,release_content_hash,event_type,event_schema_version,payload,outbox_id,occurred_at)
    VALUES(t,e,domain_event,'northstar.trust-domain-event/v1',invocation,change,request_key,action,correlation,release,root,
      event_name,'northstar.generic-module-event/v1',metadata,outbox,observed);
  INSERT INTO platform.trust_outbox(tenant_id,environment_id,outbox_id,outbox_version,invocation_id,change_document_id,domain_event_id,request_id,
    action_id,correlation_id,release_id,release_content_hash,event_type,event_schema_version,deduplication_key,recorded_at)
    VALUES(t,e,outbox,'northstar.trust-outbox/v1',invocation,change,domain_event,request_key,action,correlation,release,root,
      event_name,'northstar.generic-module-event/v1',concat_ws(':',principal,root,release,action,request_key),observed);
  RETURN invocation; END $$;

-- The company legal name and record caption a receipt names.
CREATE FUNCTION platform.signature_parties(t uuid,e uuid,co uuid,entity text,record_key uuid,release uuid)
RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE master text; app jsonb:=platform.document_app(t,e,release); caption text; BEGIN
  SELECT value->>'entityId' INTO master FROM jsonb_array_elements(platform.document_storage(t,e)->'entities') WHERE value ? 'legalEntityMaster';
  caption:=platform.contact_record_caption(t,e,co,entity,record_key,release);
  RETURN jsonb_build_object(
    'company',jsonb_build_object('id',co::text,'legalName',coalesce(platform.contact_record_caption(t,e,co,master,co,release),co::text)),
    'record',jsonb_build_object('entityId',entity,'recordId',record_key::text,'displayId',coalesce(caption,record_key::text),
      'label',coalesce((SELECT value->>'label' FROM jsonb_array_elements(app->'entities') WHERE value->>'entityId'=entity),entity))); END $$;

-- The receipt a signature stores, built from the obligation (never the
-- challenge), the ceremony and the disclosure. contact_sign compares the
-- API's canonical bytes with this value; the API fetches it as a draft.
CREATE FUNCTION platform.signature_sign_body(g platform.contact_grants,o platform.signature_obligations,c platform.signature_challenges,
  cer platform.contact_ceremonies,capture text,occurred text,outcome uuid)
RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE app jsonb:=platform.document_app(g.tenant_id,g.environment_id,g.release_id); link jsonb; slot jsonb; signer jsonb;
  v platform.document_versions; blob_length integer; served timestamptz; root text; a platform.contact_accounts; caption text; key bytea; BEGIN
  SELECT value INTO link FROM jsonb_array_elements(app->'customerLinks') WHERE value->>'definitionId'=g.definition_id;
  slot:=platform.signature_slot(app,o.field_id);
  SELECT value INTO signer FROM jsonb_array_elements(slot->'signers') WHERE (value->>'position')::int=c.position;
  SELECT * INTO v FROM platform.document_versions x WHERE (x.tenant_id,x.environment_id,x.version_id)=(g.tenant_id,g.environment_id,o.version_id);
  SELECT b.byte_length INTO blob_length FROM platform.document_blobs b WHERE (b.tenant_id,b.environment_id,b.owner_scope,b.digest)=
    (g.tenant_id,g.environment_id,g.company_id::text,o.digest);
  SELECT x.occurred_at INTO served FROM platform.contact_access_events x WHERE x.event_id=c.disclose_event_id;
  SELECT r.content_hash INTO root FROM platform.tenant_releases r WHERE (r.tenant_id,r.environment_id,r.release_id)=(g.tenant_id,g.environment_id,g.release_id);
  SELECT * INTO a FROM platform.contact_accounts x WHERE (x.tenant_id,x.environment_id,x.company_id,x.account_id)=(g.tenant_id,g.environment_id,g.company_id,g.account_id);
  SELECT k.public_key INTO key FROM platform.contact_credentials k WHERE k.credential_id=cer.credential_id;
  caption:=coalesce(platform.contact_record_caption(g.tenant_id,g.environment_id,g.company_id,a.contact_type,a.contact_id,g.release_id),a.contact_id::text);
  IF slot IS NULL OR signer IS NULL OR v.version_id IS NULL OR blob_length IS NULL OR served IS NULL OR key IS NULL THEN RETURN NULL; END IF;
  RETURN platform.signature_parties(g.tenant_id,g.environment_id,g.company_id,g.entity_id,g.record_id,g.release_id) || jsonb_build_object(
    'schema','northstar.signature-receipt/v1','receiptId',outcome::text,'kind','signed','occurredAt',occurred,
    'slot',jsonb_build_object('fieldId',o.field_id,'label',slot->>'label','position',c.position,'pointerRevision',o.pointer_revision),
    'document',jsonb_build_object('versionId',o.version_id::text,'sha256',o.digest,'byteLength',blob_length,'fileName',v.file_name,
      'templateId',v.generated_source->>'templateId','templateRevisionId',v.generated_source->>'revisionId','releaseRoot',root,
      'servedAt',platform.signature_time_text(served)),
    'consent',(slot->'consent')||jsonb_build_object('sha256',o.consent_digest),
    'signer',jsonb_build_object('kind','contact','principalId',a.account_id::text,'displayName',caption,'roleId',signer->>'roleId',
      'roleLabel',signer->>'label','capacityLabel',signer->>'capacityLabel','onBehalfOf',caption),
    'capture',jsonb_build_object('kind','typedName','value',capture,'sha256',encode(sha256(convert_to(capture,'UTF8')),'hex')),
    'authentication',jsonb_build_object('method','webauthn-passkey','userVerified',true,'credentialId',cer.credential_id,
      'credentialPublicKey',platform.signature_b64u(key),'intent',convert_from(c.intent,'UTF8'),
      'authenticatorData',platform.signature_b64u(cer.authenticator_data),'clientDataJSON',platform.signature_b64u(cer.client_data_json),
      'signature',platform.signature_b64u(cer.assertion_signature)),
    'issuedVia',jsonb_build_object('grantId',g.grant_id::text,'definitionId',g.definition_id),
    'reason',NULL,'voids',NULL); END $$;

-- Staff request and void, prepared and committed on the identity connection
-- inside the staff passkey confirmation (as contact_staff_terms/commit).
CREATE FUNCTION platform.signature_staff_terms(t uuid,e uuid,staff bytea,co uuid,definition text,record_key uuid,
  version_key uuid,action text,prior uuid,epoch uuid,request_key uuid,reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE actor uuid; actor_name text; observed timestamptz; peek record; binding record; a platform.contact_accounts;
  replay platform.contact_grants; publication platform.document_versions; o platform.signature_obligations; g platform.contact_grants;
  original platform.signature_outcomes; app jsonb; slot jsonb; link jsonb; release uuid; body jsonb; BEGIN
  observed:=platform.staff_observed_time();
  SELECT s.principal_id,acc.display_name INTO actor,actor_name FROM platform.staff_sessions s JOIN platform.staff_accounts acc
    USING(tenant_id,environment_id,principal_id) WHERE (s.tenant_id,s.environment_id,s.identity_digest)=(t,e,staff)
    AND acc.status='active' AND s.revoked_at IS NULL AND observed>=s.last_activity
    AND observed<least(s.absolute_deadline,s.last_activity+interval '30 minutes')
    AND (acc.decisions_after IS NULL OR observed>=acc.decisions_after) FOR SHARE OF s,acc;
  IF actor IS NULL OR action NOT IN ('request-signature','void-signature') OR NOT EXISTS(SELECT FROM platform.contact_realms r
    WHERE (r.tenant_id,r.environment_id,r.restore_generation)=(t,e,epoch) FOR SHARE) THEN RETURN NULL; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(request_key::text,0));
  IF action='void-signature' THEN
    IF prior IS NULL OR reason IS NULL OR length(btrim(reason)) NOT BETWEEN 1 AND 500 THEN RETURN NULL; END IF;
    SELECT * INTO original FROM platform.signature_outcomes x WHERE (x.tenant_id,x.environment_id,x.company_id,x.outcome_id)=(t,e,co,prior);
    SELECT * INTO o FROM platform.signature_obligations x WHERE x.obligation_id=original.obligation_id;
    IF original.outcome_id IS NULL OR o.record_id<>record_key OR o.definition_id<>definition THEN RETURN NULL; END IF;
    SELECT p.release_id INTO release FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id)=(t,e) FOR SHARE;
    PERFORM FROM platform.current_policy_epochs x WHERE (x.tenant_id,x.environment_id)=(t,e) FOR SHARE;
    SELECT * INTO publication FROM platform.document_versions x WHERE (x.tenant_id,x.environment_id,x.version_id)=(t,e,original.version_id);
    IF platform.signature_lock_record(t,e,co,o.entity_id,o.record_id,publication.generated_source) IS NULL THEN RETURN NULL; END IF;
    SELECT * INTO o FROM platform.signature_obligations x WHERE x.obligation_id=original.obligation_id FOR UPDATE;
    PERFORM set_config('north_star.tenant_id',t::text,true),set_config('north_star.environment_id',e::text,true),
      set_config('north_star.principal_id',actor::text,true);
    -- Only the current, unvoided signature of a complete obligation can be voided.
    IF original.kind<>'signed' OR o.status<>'complete' OR original.pointer_revision<>o.pointer_revision
      OR EXISTS(SELECT FROM platform.signature_outcomes x WHERE x.voids=original.outcome_id)
      OR NOT platform.document_granted(co::text,'northstar.documents:permission.void-signature','northstar.documents:resource.attachments')
      OR NOT platform.document_granted(co::text,'northstar.documents:permission.view','northstar.documents:resource.attachments')
      THEN RETURN NULL; END IF;
    body:=(convert_from(original.receipt,'UTF8')::jsonb - ARRAY['receiptId','occurredAt']) || jsonb_build_object('kind','voided',
      'signer',jsonb_build_object('kind','staff','principalId',actor::text,'displayName',actor_name,'roleId',NULL,'roleLabel',NULL,
        'capacityLabel',NULL,'onBehalfOf',NULL),'capture',NULL,'authentication',NULL,'issuedVia',NULL,'reason',btrim(reason),
      'voids',jsonb_build_object('receiptId',original.outcome_id::text,'receiptSha256',original.receipt_sha256));
    RETURN jsonb_build_object('action',action,'issuer',actor,'company',co,'definition',definition,'record',record_key,
      'outcome',original.outcome_id,'pointer',o.pointer_revision,'release',release,'restore',epoch,'receipt',body); END IF;
  -- Request signature: the recipient is learned without locks, then the
  -- account, release, policy, lines, company, header and obligation are locked
  -- in that order and the recipient is checked again under them.
  SELECT * INTO replay FROM platform.contact_grants x WHERE x.grant_id=request_key;
  IF prior IS NOT NULL THEN RETURN NULL; END IF;
  SELECT * INTO peek FROM platform.signature_recipient_peek(t,e,co,definition,record_key);
  IF peek.contact_id IS NULL THEN RETURN NULL; END IF;
  SELECT * INTO a FROM platform.contact_accounts x WHERE
    (x.tenant_id,x.environment_id,x.company_id,x.contact_type,x.contact_id)=(t,e,co,peek.contact_type,peek.contact_id) FOR UPDATE;
  IF a.account_id IS NULL OR NOT EXISTS(SELECT FROM platform.contact_credentials k WHERE k.restore_generation=epoch
    AND (k.tenant_id,k.environment_id,k.company_id,k.account_id,k.generation)=(t,e,co,a.account_id,a.generation)) THEN RETURN NULL; END IF;
  SELECT p.release_id INTO release FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id)=(t,e) FOR SHARE;
  PERFORM FROM platform.current_policy_epochs x WHERE (x.tenant_id,x.environment_id)=(t,e) FOR SHARE;
  app:=platform.document_app(t,e,release);
  SELECT value INTO link FROM jsonb_array_elements(app->'customerLinks') WHERE value->>'definitionId'=definition AND value #>> '{purpose,kind}'='sign';
  slot:=platform.signature_slot(app,link #>> '{purpose,fieldId}');
  SELECT * INTO publication FROM platform.document_versions v WHERE (v.tenant_id,v.environment_id,v.owner_scope,v.entity_id,v.record_id,v.version_id)=
    (t,e,co::text,link->>'entityId',record_key,version_key);
  IF slot IS NULL OR publication.version_id IS NULL OR slot #>> '{source,templateId}' IS DISTINCT FROM link #>> '{purpose,templateId}'
    OR platform.signature_lock_record(t,e,co,link->>'entityId',record_key,publication.generated_source) IS NULL THEN RETURN NULL; END IF;
  SELECT * INTO o FROM platform.signature_obligations x WHERE (x.tenant_id,x.environment_id,x.company_id,x.entity_id,x.record_id,x.field_id)=
    (t,e,co,link->>'entityId',record_key,link #>> '{purpose,fieldId}') FOR UPDATE;
  SELECT * INTO binding FROM platform.contact_recipient(t,e,co,definition,record_key,actor);
  IF NOT FOUND OR (binding.contact_type,binding.contact_id,binding.release_id) IS DISTINCT FROM (peek.contact_type,peek.contact_id,release)
    -- A complete obligation needs a void first.
    OR (o.obligation_id IS NOT NULL AND o.status NOT IN ('open','voided'))
    OR NOT platform.document_granted(co::text,'northstar.documents:permission.view','northstar.documents:resource.attachments') THEN RETURN NULL; END IF;
  IF replay.grant_id IS NOT NULL AND (replay.tenant_id,replay.environment_id,replay.company_id,replay.issuer_id,replay.record_id,
    replay.definition_id,replay.version_id,replay.restore_generation,replay.obligation_id) IS DISTINCT FROM (t,e,co,actor,record_key,definition,version_key,epoch,o.obligation_id)
    THEN RETURN NULL; END IF;
  PERFORM set_config('north_star.principal_id',actor::text,true);
  g.tenant_id:=t; g.environment_id:=e; g.company_id:=co; g.entity_id:=binding.entity; g.record_id:=record_key;
  g.version_id:=version_key; g.digest:=publication.digest; g.release_id:=binding.release_id;
  IF NOT platform.contact_version_allowed(g,binding.link) THEN RETURN NULL; END IF;
  RETURN jsonb_build_object('action',action,'issuer',actor,'company',co,'contactType',binding.contact_type,'recipient',binding.contact_id,
    'recipientLabel',platform.contact_record_caption(t,e,co,binding.contact_type,binding.contact_id,binding.release_id),
    'recordLabel',platform.contact_record_caption(t,e,co,binding.entity,record_key,binding.release_id),'account',a.account_id,
    'generation',a.generation,'label',binding.link->>'label','definition',definition,'entity',binding.entity,'record',record_key,
    'version',publication.version_id,'file',publication.file_name,'digest',publication.digest,'release',binding.release_id,
    'fence',binding.fence,'hours',(binding.link->>'maximumLifetimeHours')::integer,'restore',epoch,
    'field',link #>> '{purpose,fieldId}','consent',slot->'consent','pointer',coalesce(o.pointer_revision,0)); END $$;

CREATE FUNCTION platform.signature_staff_commit(t uuid,e uuid,staff bytea,terms jsonb,consent bytea,receipt bytea,
  kid text,deadline timestamptz,request_key uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE co uuid:=(terms->>'company')::uuid; action text:=terms->>'action'; actor uuid:=(terms->>'issuer')::uuid;
  epoch uuid:=(terms->>'restore')::uuid; current_terms jsonb; observed timestamptz; digest_hex text; o platform.signature_obligations;
  g platform.contact_grants; original platform.signature_outcomes; proposed jsonb; occurred timestamptz; outcome uuid;
  void_row platform.signature_outcomes; event uuid; BEGIN
  current_terms:=platform.signature_staff_terms(t,e,staff,co,terms->>'definition',(terms->>'record')::uuid,(terms->>'version')::uuid,
    action,(terms->>'outcome')::uuid,epoch,request_key,terms #>> '{receipt,reason}');
  observed:=platform.staff_observed_time();
  IF current_terms IS NULL OR current_terms<>terms OR observed IS NULL THEN RETURN NULL; END IF;
  IF action='void-signature' THEN
    SELECT * INTO original FROM platform.signature_outcomes x WHERE x.outcome_id=(terms->>'outcome')::uuid;
    SELECT * INTO o FROM platform.signature_obligations x WHERE x.obligation_id=original.obligation_id;
    proposed:=platform.signature_json(receipt);
    occurred:=platform.signature_time_parse(proposed->>'occurredAt');
    outcome:=CASE WHEN proposed->>'receiptId' ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' THEN (proposed->>'receiptId')::uuid END;
    -- The staff login's proposed time, from the database clock, at most 5 s old.
    IF occurred IS NULL OR outcome IS NULL OR occurred>observed OR occurred<observed-interval '5 seconds'
      OR occurred<original.occurred_at -- note 7: a void is never dated before the signature it voids
      OR proposed<>(terms->'receipt')||jsonb_build_object('receiptId',outcome::text,'occurredAt',proposed->>'occurredAt') THEN RETURN NULL; END IF;
    SELECT * INTO g FROM platform.contact_grants x WHERE x.grant_id=original.grant_id;
    event:=platform.contact_grant_event(g,'sign-void',actor);
    void_row:=original;
    void_row.outcome_id:=outcome; void_row.kind:='voided'; void_row.voids:=original.outcome_id; void_row.signer_account_id:=NULL;
    void_row.signer_principal_id:=actor; void_row.contact_type:=NULL; void_row.contact_id:=NULL;
    void_row.display_name:=proposed #>> '{signer,displayName}'; void_row.role_id:=NULL; void_row.role_label:=NULL;
    void_row.capacity_label:=NULL; void_row.on_behalf_of:=NULL; void_row.capture:=NULL; void_row.capture_digest:=NULL;
    void_row.authentication_id:=NULL; void_row.intent:=NULL; void_row.authenticator_data:=NULL; void_row.client_data_json:=NULL;
    void_row.assertion_signature:=NULL; void_row.credential_id:=NULL; void_row.credential_public_key:=NULL; void_row.served_at:=NULL;
    void_row.disclose_event_id:=NULL; void_row.request_key:=request_key;
    void_row.request_digest:=sha256(convert_to(jsonb_build_array(actor,original.outcome_id,proposed->>'reason')::text,'UTF8'));
    void_row.release_id:=(terms->>'release')::uuid; void_row.fence:=(SELECT p.fence FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id)=(t,e));
    void_row.occurred_at:=occurred; void_row.reason:=proposed->>'reason'; void_row.receipt:=receipt;
    void_row.receipt_sha256:=encode(sha256(receipt),'hex'); void_row.event_id:=event;
    void_row.invocation_id:=platform.signature_trust_receipt(t,e,co,void_row.release_id,actor,request_key,
      'northstar.documents:operation.void-signature',o.entity_id,o.record_id,o.field_id,'complete','voided',outcome,observed);
    INSERT INTO platform.signature_outcomes(tenant_id,environment_id,company_id,outcome_id,obligation_id,pointer_revision,position,kind,voids,signer_account_id,signer_principal_id,contact_type,contact_id,display_name,role_id,role_label,capacity_label,on_behalf_of,version_id,digest,consent_digest,capture,capture_digest,authentication_id,intent,authenticator_data,client_data_json,assertion_signature,credential_id,credential_public_key,served_at,disclose_event_id,grant_id,request_key,request_digest,release_id,fence,occurred_at,reason,receipt,receipt_sha256,event_id,invocation_id) SELECT (void_row).tenant_id,(void_row).environment_id,(void_row).company_id,(void_row).outcome_id,(void_row).obligation_id,(void_row).pointer_revision,(void_row).position,(void_row).kind,(void_row).voids,(void_row).signer_account_id,(void_row).signer_principal_id,(void_row).contact_type,(void_row).contact_id,(void_row).display_name,(void_row).role_id,(void_row).role_label,(void_row).capacity_label,(void_row).on_behalf_of,(void_row).version_id,(void_row).digest,(void_row).consent_digest,(void_row).capture,(void_row).capture_digest,(void_row).authentication_id,(void_row).intent,(void_row).authenticator_data,(void_row).client_data_json,(void_row).assertion_signature,(void_row).credential_id,(void_row).credential_public_key,(void_row).served_at,(void_row).disclose_event_id,(void_row).grant_id,(void_row).request_key,(void_row).request_digest,(void_row).release_id,(void_row).fence,(void_row).occurred_at,(void_row).reason,(void_row).receipt,(void_row).receipt_sha256,(void_row).event_id,(void_row).invocation_id;
    UPDATE platform.signature_obligations SET status='voided' WHERE obligation_id=o.obligation_id;
    RETURN jsonb_build_object('voided',true,'outcome',outcome); END IF;
  -- Request signature: replay returns the same grant.
  SELECT * INTO g FROM platform.contact_grants x WHERE x.grant_id=request_key;
  IF FOUND THEN
    IF (g.expires_at,g.key_id) IS DISTINCT FROM (deadline,kid) THEN RETURN NULL; END IF;
    RETURN jsonb_build_object('grant',g.grant_id,'issuer',g.issuer_id,'aud',g.audience,'exp',extract(epoch FROM g.expires_at),'kid',g.key_id); END IF;
  -- The API's canonical consent bytes: semantically the released slot's consent.
  IF platform.signature_json(consent) IS DISTINCT FROM terms->'consent' THEN RETURN NULL; END IF;
  digest_hex:=encode(sha256(consent),'hex');
  INSERT INTO platform.consent_text_revisions VALUES(t,e,digest_hex,terms #>> '{consent,consentId}',(terms #>> '{consent,revision}')::int,
    terms #>> '{consent,locale}',terms #>> '{consent,title}',terms #>> '{consent,text}',consent,observed) ON CONFLICT DO NOTHING;
  IF NOT EXISTS(SELECT FROM platform.consent_text_revisions x WHERE (x.tenant_id,x.environment_id,x.consent_digest)=(t,e,digest_hex)
    AND x.canonical_bytes=consent) THEN RETURN NULL; END IF;
  IF deadline IS NULL OR deadline<=observed OR deadline>observed+make_interval(hours=>(terms->>'hours')::int) THEN
    RAISE EXCEPTION 'Expired customer link confirmation'; END IF;
  INSERT INTO platform.signature_obligations AS x(tenant_id,environment_id,company_id,definition_id,entity_id,record_id,field_id,version_id,
    digest,consent_digest,pointer_revision,status,release_id,fence)
    VALUES(t,e,co,terms->>'definition',terms->>'entity',(terms->>'record')::uuid,terms->>'field',(terms->>'version')::uuid,terms->>'digest',
      digest_hex,1,'open',(terms->>'release')::uuid,(terms->>'fence')::bigint)
    ON CONFLICT(tenant_id,environment_id,company_id,entity_id,record_id,field_id) DO UPDATE SET definition_id=excluded.definition_id,
      version_id=excluded.version_id,digest=excluded.digest,consent_digest=excluded.consent_digest,pointer_revision=x.pointer_revision+1,
      status='open',release_id=excluded.release_id,fence=excluded.fence
    WHERE x.pointer_revision=(terms->>'pointer')::bigint AND x.status IN ('open','voided')
    RETURNING * INTO o;
  IF o.obligation_id IS NULL OR o.pointer_revision<>(terms->>'pointer')::bigint+1 THEN RETURN NULL; END IF;
  INSERT INTO platform.contact_grants(tenant_id,environment_id,company_id,account_id,generation,restore_generation,definition_id,entity_id,grant_id,
    record_id,version_id,digest,issuer_id,release_id,fence,key_id,audience,issued_at,expires_at,predecessor,obligation_id,pointer_revision)
    SELECT t,e,co,(terms->>'account')::uuid,(terms->>'generation')::bigint,epoch,terms->>'definition',terms->>'entity',request_key,
      (terms->>'record')::uuid,(terms->>'version')::uuid,terms->>'digest',actor,(terms->>'release')::uuid,(terms->>'fence')::bigint,kid,r.origin,
      observed,deadline,NULL,o.obligation_id,o.pointer_revision FROM platform.contact_realms r
      WHERE (r.tenant_id,r.environment_id,r.restore_generation)=(t,e,epoch) RETURNING * INTO STRICT g;
  PERFORM platform.contact_grant_event(g,'issue',actor);
  RETURN jsonb_build_object('grant',g.grant_id,'issuer',actor,'aud',g.audience,'exp',floor(extract(epoch FROM deadline)),'kid',kid); END $$;

-- Replacing a sign invitation keeps its obligation pointer, and only while
-- open, and only for the obligation's own version: a new version goes through
-- Request signature, which moves the pointer.
CREATE FUNCTION platform.signature_reissue_allowed(prior uuid,version_key uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT g.obligation_id IS NULL OR EXISTS(SELECT FROM platform.signature_obligations o WHERE o.obligation_id=g.obligation_id
    AND o.pointer_revision=g.pointer_revision AND o.status='open'
    AND o.version_id=version_key) -- D4: the obligation's version only
    FROM platform.contact_grants g WHERE g.grant_id=prior
$$;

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
  -- A sign invitation is issued only by Request signature, which points the obligation.
  IF action='issue' AND EXISTS(SELECT FROM jsonb_array_elements(platform.document_app(t,e)->'customerLinks') l
    WHERE l->>'definitionId'=definition AND l #>> '{purpose,kind}'='sign') THEN RETURN NULL; END IF;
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
    IF action='reissue' AND replay.grant_id IS NULL AND NOT platform.signature_reissue_allowed(prior,version_key) THEN RETURN NULL; END IF;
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

CREATE OR REPLACE FUNCTION platform.contact_staff_commit(t uuid,e uuid,staff bytea,terms jsonb,enrollment bytea,kid text,deadline timestamptz,request_key uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE co uuid:=(terms->>'company')::uuid; definition text:=terms->>'definition'; record_key uuid:=(terms->>'record')::uuid;
  target uuid:=(terms->>'version')::uuid; action text:=terms->>'action'; prior uuid:=(terms->>'predecessor')::uuid;
  epoch uuid:=(terms->>'restore')::uuid; actor uuid:=(terms->>'issuer')::uuid; account uuid:=(terms->>'account')::uuid;
  gen bigint:=(terms->>'generation')::bigint; active_release uuid:=(terms->>'release')::uuid; observed timestamptz;
  current_terms jsonb; g platform.contact_grants; previous platform.contact_grants; BEGIN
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
    previous:=g;
    PERFORM platform.contact_grant_event(g,'revoke',actor);
    IF action='revoke' THEN RETURN jsonb_build_object('revoked',true); END IF; END IF;
  IF deadline IS NULL OR deadline<=observed OR deadline>observed+make_interval(hours=>(terms->>'hours')::int) THEN
    RAISE EXCEPTION 'Expired customer link confirmation'; END IF;
  -- A replacement sign invitation keeps the predecessor's obligation pointer.
  INSERT INTO platform.contact_grants(tenant_id,environment_id,company_id,account_id,generation,restore_generation,definition_id,entity_id,grant_id,
    record_id,version_id,digest,issuer_id,release_id,fence,key_id,audience,issued_at,expires_at,predecessor,obligation_id,pointer_revision)
    SELECT t,e,co,account,gen,epoch,definition,terms->>'entity',request_key,record_key,target,terms->>'digest',actor,active_release,
      (terms->>'fence')::bigint,kid,r.origin,observed,deadline,prior,previous.obligation_id,previous.pointer_revision FROM platform.contact_realms r
      WHERE (r.tenant_id,r.environment_id,r.restore_generation)=(t,e,epoch) RETURNING * INTO STRICT g;
  PERFORM platform.contact_grant_event(g,action,actor);
  RETURN jsonb_build_object('grant',g.grant_id,'issuer',actor,'aud',g.audience,'exp',floor(extract(epoch FROM deadline)),
    'kid',kid); END $$;

-- What the contact page needs to show the consent and build the intent.
CREATE FUNCTION platform.contact_signature_context(t uuid,e uuid,handle bytea,epoch uuid,expected_grant uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE s platform.contact_sessions; g platform.contact_grants; o platform.signature_obligations; observed timestamptz;
  link jsonb; slot jsonb; signer jsonb; BEGIN
  SELECT * INTO s FROM platform.contact_sessions x WHERE (x.tenant_id,x.environment_id,x.handle_digest)=(t,e,handle);
  IF NOT FOUND OR s.grant_id IS DISTINCT FROM expected_grant THEN RETURN NULL; END IF;
  g:=platform.contact_live_grant(s.grant_id,epoch);
  observed:=platform.staff_observed_time();
  IF g.grant_id IS NULL OR g.obligation_id IS NULL OR observed IS NULL OR observed<s.authenticated_at OR observed>=s.expires_at THEN RETURN NULL; END IF;
  SELECT * INTO o FROM platform.signature_obligations x WHERE x.obligation_id=g.obligation_id;
  SELECT value INTO link FROM jsonb_array_elements(platform.document_app(t,e,g.release_id)->'customerLinks') WHERE value->>'definitionId'=g.definition_id;
  slot:=platform.signature_slot(platform.document_app(t,e,g.release_id),o.field_id);
  SELECT value INTO signer FROM jsonb_array_elements(slot->'signers') WHERE value->>'position'=link #>> '{purpose,position}';
  RETURN jsonb_build_object('grantId',g.grant_id::text,'obligationId',o.obligation_id::text,'pointerRevision',o.pointer_revision,
    'position',(link #>> '{purpose,position}')::int,'versionId',o.version_id::text,'pdfSha256',o.digest,'consentDigest',o.consent_digest,
    'status',o.status,'consent',slot->'consent','slotLabel',slot->>'label','signerLabel',signer->>'label',
    'capacityLabel',signer->>'capacityLabel'); END $$;

-- Open: the exact-version challenge. Requires a disclosure of this version on this grant in this session.
CREATE FUNCTION platform.contact_signature_open(t uuid,e uuid,handle bytea,epoch uuid,expected_grant uuid,
  outcome text,capture text,intent bytea)
RETURNS bytea LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE s platform.contact_sessions; g platform.contact_grants; o platform.signature_obligations; observed timestamptz;
  link jsonb; served uuid; proposed jsonb; challenge bytea; BEGIN
  IF outcome IS DISTINCT FROM 'sign' OR capture IS NULL OR length(btrim(capture)) NOT BETWEEN 1 AND 200
    OR normalize(capture,NFC)<>capture OR intent IS NULL OR octet_length(intent)>4096 THEN RETURN NULL; END IF;
  SELECT * INTO s FROM platform.contact_sessions x WHERE (x.tenant_id,x.environment_id,x.handle_digest)=(t,e,handle);
  IF NOT FOUND OR s.grant_id IS DISTINCT FROM expected_grant THEN RETURN NULL; END IF;
  g:=platform.contact_live_grant(s.grant_id,epoch);
  observed:=platform.staff_observed_time();
  IF g.grant_id IS NULL OR g.obligation_id IS NULL OR observed IS NULL OR observed<s.authenticated_at OR observed>=s.expires_at THEN RETURN NULL; END IF;
  SELECT * INTO o FROM platform.signature_obligations x WHERE x.obligation_id=g.obligation_id;
  SELECT value INTO link FROM jsonb_array_elements(platform.document_app(t,e,g.release_id)->'customerLinks') WHERE value->>'definitionId'=g.definition_id;
  IF o.status<>'open' OR (o.version_id,o.digest) IS DISTINCT FROM (g.version_id,g.digest) THEN RETURN NULL; END IF;
  SELECT x.event_id INTO served FROM platform.contact_access_events x WHERE x.grant_id=g.grant_id AND x.event_type='disclose'
    AND x.version_id=o.version_id AND x.authentication_id=s.authentication_id ORDER BY x.occurred_at DESC,x.event_id LIMIT 1;
  IF served IS NULL THEN RETURN NULL; END IF; -- R14: no challenge before this session read this version
  proposed:=platform.signature_json(intent);
  IF proposed IS DISTINCT FROM jsonb_build_object('grantId',g.grant_id::text,'obligationId',o.obligation_id::text,
    'pointerRevision',o.pointer_revision,'position',(link #>> '{purpose,position}')::int,'versionId',o.version_id::text,
    'pdfSha256',o.digest,'consentDigest',o.consent_digest,'outcome',outcome,
    'captureDigest',encode(sha256(convert_to(capture,'UTF8')),'hex'),'nonce',proposed->>'nonce')
    OR proposed->>'nonce' !~ '^[A-Za-z0-9_-]{43}$' THEN RETURN NULL; END IF;
  challenge:=sha256(convert_to('northstar.sign-intent/v1'||chr(10),'UTF8')||intent);
  INSERT INTO platform.signature_challenges VALUES(t,e,g.company_id,challenge,intent,handle,g.grant_id,o.obligation_id,o.pointer_revision,
    o.version_id,o.digest,o.consent_digest,(link #>> '{purpose,position}')::int,outcome,encode(sha256(convert_to(capture,'UTF8')),'hex'),
    served,observed,least(s.expires_at,observed+interval '10 minutes'),NULL);
  RETURN challenge; END $$;

-- Identity: begin a sign ceremony for this session's account and credential.
CREATE FUNCTION platform.contact_sign_ceremony_begin(t uuid,e uuid,handle bytea,browser bytea,challenge bytea)
RETURNS TABLE(authentication_id uuid,credential_id text) LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE s platform.contact_sessions; g platform.contact_grants; observed timestamptz:=platform.staff_observed_time(); BEGIN
  SELECT * INTO s FROM platform.contact_sessions x WHERE (x.tenant_id,x.environment_id,x.handle_digest)=(t,e,handle);
  SELECT * INTO g FROM platform.contact_grants x WHERE x.grant_id=s.grant_id;
  IF s.grant_id IS NULL OR observed>=s.expires_at OR NOT EXISTS(SELECT FROM platform.signature_challenges c WHERE c.challenge_digest=challenge
    AND (c.handle_digest,c.grant_id)=(handle,s.grant_id) AND c.consumed_at IS NULL AND observed<c.expires_at) THEN RETURN; END IF;
  UPDATE platform.contact_ceremonies x SET consumed_at=observed WHERE x.browser_digest=browser AND x.consumed_at IS NULL;
  RETURN QUERY INSERT INTO platform.contact_ceremonies AS x(tenant_id,environment_id,browser_digest,challenge,grant_id,restore_generation,
    issued_at,expires_at,purpose,account_id,credential_id)
    SELECT t,e,browser,platform.signature_b64u(challenge),g.grant_id,g.restore_generation,observed,observed+interval '5 minutes',
      'sign',g.account_id,s.credential_id RETURNING x.authentication_id,x.credential_id; END $$;

-- Identity: store the reply before verification; returns what verification needs.
CREATE FUNCTION platform.contact_sign_ceremony_answer(t uuid,e uuid,auth uuid,browser bytea,authenticator bytea,client_data bytea,assertion bytea)
RETURNS TABLE(challenge text,credential_id text,public_key bytea,sign_count bigint,user_handle bytea,backup_eligible boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE observed timestamptz:=platform.staff_observed_time(); BEGIN
  UPDATE platform.contact_ceremonies x SET answered_at=observed,authenticator_data=authenticator,client_data_json=client_data,
    assertion_signature=assertion WHERE (x.tenant_id,x.environment_id,x.authentication_id,x.browser_digest)=(t,e,auth,browser)
    AND x.purpose='sign' AND x.answered_at IS NULL AND x.consumed_at IS NULL AND observed>=x.issued_at AND observed<x.expires_at;
  IF NOT FOUND THEN RETURN; END IF;
  RETURN QUERY SELECT c.challenge,k.credential_id,k.public_key,k.sign_count,a.user_handle,k.backup_eligible
    FROM platform.contact_ceremonies c JOIN platform.contact_credentials k ON k.credential_id=c.credential_id
    JOIN platform.contact_accounts a ON (a.tenant_id,a.environment_id,a.company_id,a.account_id,a.generation)=
      (k.tenant_id,k.environment_id,k.company_id,k.account_id,k.generation)
    WHERE c.authentication_id=auth AND k.account_id=c.account_id; END $$;

-- Identity: only after verifyAuthenticationResponse succeeded.
CREATE FUNCTION platform.contact_ceremony_verified(t uuid,e uuid,auth uuid,counter bigint) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE cred text; BEGIN
  UPDATE platform.contact_ceremonies x SET verified_at=greatest(platform.staff_observed_time(),x.answered_at)
    WHERE (x.tenant_id,x.environment_id,x.authentication_id)=(t,e,auth) AND x.purpose='sign' AND x.answered_at IS NOT NULL
      AND x.verified_at IS NULL AND x.consumed_at IS NULL RETURNING x.credential_id INTO cred;
  IF cred IS NULL THEN RETURN false; END IF;
  UPDATE platform.contact_credentials SET sign_count=greatest(sign_count,counter) WHERE credential_id=cred;
  RETURN true; END $$;

-- The receipt the API canonicalizes, for an open challenge and an answered ceremony.
CREATE FUNCTION platform.contact_signature_draft(t uuid,e uuid,handle bytea,epoch uuid,expected_grant uuid,challenge bytea,auth uuid,capture text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE s platform.contact_sessions; g platform.contact_grants; o platform.signature_obligations; c platform.signature_challenges;
  cer platform.contact_ceremonies; BEGIN
  SELECT * INTO s FROM platform.contact_sessions x WHERE (x.tenant_id,x.environment_id,x.handle_digest)=(t,e,handle);
  IF NOT FOUND OR s.grant_id IS DISTINCT FROM expected_grant THEN RETURN NULL; END IF;
  g:=platform.contact_live_grant(s.grant_id,epoch);
  SELECT * INTO o FROM platform.signature_obligations x WHERE x.obligation_id=g.obligation_id;
  SELECT * INTO c FROM platform.signature_challenges x WHERE x.challenge_digest=challenge AND (x.handle_digest,x.grant_id)=(handle,g.grant_id);
  SELECT * INTO cer FROM platform.contact_ceremonies x WHERE x.authentication_id=auth AND x.purpose='sign' AND x.grant_id=g.grant_id;
  IF g.grant_id IS NULL OR o.obligation_id IS NULL OR c.challenge_digest IS NULL OR cer.answered_at IS NULL THEN RETURN NULL; END IF;
  RETURN platform.signature_sign_body(g,o,c,cer,capture,NULL,NULL) - ARRAY['receiptId','occurredAt']; END $$;

-- Commit: the sign writer (design §3 step 5), in the one lock order.
CREATE FUNCTION platform.contact_sign(t uuid,e uuid,handle bytea,epoch uuid,expected_grant uuid,
  retry_key uuid,challenge bytea,receipt bytea,auth uuid)
RETURNS TABLE(outcome uuid,receipt_sha256 text,occurred_at text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE s platform.contact_sessions; g platform.contact_grants; o platform.signature_obligations; c platform.signature_challenges;
  cer platform.contact_ceremonies; v platform.document_versions; done platform.signature_outcomes; request bytea; observed timestamptz;
  proposed jsonb; occurred timestamptz; outcome_key uuid; slot jsonb; stored_consent jsonb; event uuid; invocation uuid; a platform.contact_accounts;
  credential platform.contact_credentials; BEGIN
  IF retry_key IS NULL OR challenge IS NULL OR octet_length(challenge)<>32 OR receipt IS NULL OR auth IS NULL THEN RETURN; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('contact-sign:'||t::text||':'||e::text||':'||retry_key::text,0));
  SELECT * INTO s FROM platform.contact_sessions x WHERE (x.tenant_id,x.environment_id,x.handle_digest)=(t,e,handle);
  IF NOT FOUND OR s.grant_id IS DISTINCT FROM expected_grant THEN RETURN; END IF;
  request:=sha256(convert_to(jsonb_build_array(s.grant_id,s.authentication_id,encode(challenge,'hex'),auth)::text,'UTF8'));
  SELECT * INTO done FROM platform.signature_outcomes x WHERE (x.tenant_id,x.environment_id,x.request_key)=(t,e,retry_key);
  IF FOUND THEN
    -- An exact retry returns the stored receipt after live scope and the fence.
    g:=platform.contact_live_grant(s.grant_id,epoch);
    observed:=platform.staff_observed_time();
    IF g.grant_id IS NULL OR observed IS NULL OR observed<s.authenticated_at OR observed>=s.expires_at
      OR done.grant_id<>s.grant_id OR done.request_digest<>request THEN RETURN; END IF;
    RETURN QUERY SELECT done.outcome_id,done.receipt_sha256,platform.signature_time_text(done.occurred_at); RETURN; END IF;
  -- Lock order: issuer, account, grant, release, policy, lines, company, header, obligation, challenge, ceremony.
  SELECT * INTO g FROM platform.contact_grants x WHERE x.grant_id=s.grant_id;
  PERFORM FROM platform.staff_accounts x WHERE (x.tenant_id,x.environment_id,x.principal_id)=(g.tenant_id,g.environment_id,g.issuer_id) FOR SHARE;
  PERFORM FROM platform.contact_accounts x WHERE (x.tenant_id,x.environment_id,x.company_id,x.account_id)=
    (g.tenant_id,g.environment_id,g.company_id,g.account_id) FOR UPDATE;
  PERFORM FROM platform.contact_grants x WHERE x.grant_id=g.grant_id FOR NO KEY UPDATE;
  PERFORM FROM platform.active_release_pointers x WHERE (x.tenant_id,x.environment_id)=(t,e) FOR SHARE;
  PERFORM FROM platform.current_policy_epochs x WHERE (x.tenant_id,x.environment_id)=(t,e) FOR SHARE;
  SELECT * INTO v FROM platform.document_versions x WHERE (x.tenant_id,x.environment_id,x.owner_scope,x.entity_id,x.record_id,x.version_id,x.digest)=
    (t,e,g.company_id::text,g.entity_id,g.record_id,g.version_id,g.digest);
  IF v.version_id IS NULL OR g.obligation_id IS NULL
    OR platform.signature_lock_record(t,e,g.company_id,g.entity_id,g.record_id,v.generated_source) IS NULL THEN RETURN; END IF;
  SELECT * INTO o FROM platform.signature_obligations x WHERE x.obligation_id=g.obligation_id FOR UPDATE;
  SELECT * INTO c FROM platform.signature_challenges x WHERE x.challenge_digest=challenge FOR UPDATE;
  SELECT * INTO cer FROM platform.contact_ceremonies x WHERE x.authentication_id=auth FOR UPDATE;
  g:=platform.contact_live_grant(s.grant_id,epoch); -- every grant term again, under the held locks
  observed:=platform.staff_observed_time();
  IF g.grant_id IS NULL OR observed IS NULL OR observed<s.authenticated_at OR observed>=s.expires_at THEN
    SELECT * INTO g FROM platform.contact_grants x WHERE x.grant_id=s.grant_id;
    PERFORM platform.contact_grant_event(g,'refuse',g.account_id,s.authentication_id);
    RETURN; END IF;
  slot:=platform.signature_slot(platform.document_app(t,e,g.release_id),o.field_id);
  SELECT convert_from(x.canonical_bytes,'UTF8')::jsonb INTO stored_consent FROM platform.consent_text_revisions x
    WHERE (x.tenant_id,x.environment_id,x.consent_digest)=(t,e,o.consent_digest);
  SELECT * INTO a FROM platform.contact_accounts x WHERE (x.tenant_id,x.environment_id,x.company_id,x.account_id)=(t,e,g.company_id,g.account_id);
  SELECT * INTO credential FROM platform.contact_credentials x WHERE x.credential_id=cer.credential_id;
  proposed:=platform.signature_json(receipt);
  occurred:=platform.signature_time_parse(proposed->>'occurredAt');
  outcome_key:=CASE WHEN proposed->>'receiptId' ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' THEN (proposed->>'receiptId')::uuid END;
  IF platform.document_generated_allowed(v.generated_source,v.release_id,g.company_id::text,g.entity_id,g.record_id,true) IS DISTINCT FROM true -- R6: the record's terms still match
    OR NOT platform.signature_grant_current(g) -- R2: the pointer, again under the obligation lock
    OR (c.version_id,c.digest,c.consent_digest) IS DISTINCT FROM (o.version_id,o.digest,o.consent_digest) -- R3: the exact version
    OR stored_consent IS DISTINCT FROM slot->'consent' OR slot IS NULL
    OR NOT EXISTS(SELECT FROM platform.document_blobs b WHERE (b.tenant_id,b.environment_id,b.owner_scope,b.digest)=(t,e,g.company_id::text,o.digest))
    OR c.consumed_at IS NOT NULL OR observed<c.issued_at OR observed>=c.expires_at OR c.outcome<>'sign'
    OR (c.handle_digest,c.grant_id,c.obligation_id) IS DISTINCT FROM (handle,g.grant_id,o.obligation_id)
    OR cer.purpose IS DISTINCT FROM 'sign' OR cer.challenge IS DISTINCT FROM platform.signature_b64u(challenge)
    OR cer.verified_at IS NULL -- R5: only a verified assertion signs
    OR cer.answered_at IS NULL OR cer.answered_at<observed-interval '5 minutes' OR cer.consumed_at IS NOT NULL
    OR cer.credential_id IS DISTINCT FROM s.credential_id OR cer.account_id IS DISTINCT FROM g.account_id OR cer.grant_id IS DISTINCT FROM g.grant_id
    OR credential.generation IS DISTINCT FROM a.generation OR credential.restore_generation IS DISTINCT FROM epoch
    OR o.status<>'open'
    -- The contact login proposes the time from the database clock; stored only within the bound.
    OR occurred IS NULL OR occurred<cer.answered_at OR occurred>observed OR occurred<observed-interval '5 seconds'
    OR outcome_key IS NULL OR proposed->'capture'->>'value' IS NULL
    OR encode(sha256(convert_to(proposed->'capture'->>'value','UTF8')),'hex')<>c.capture_digest
    OR proposed IS DISTINCT FROM platform.signature_sign_body(g,o,c,cer,proposed->'capture'->>'value',proposed->>'occurredAt',outcome_key) THEN
    PERFORM platform.contact_grant_event(g,'refuse',g.account_id,s.authentication_id);
    RETURN; END IF;
  UPDATE platform.signature_challenges x SET consumed_at=observed WHERE x.challenge_digest=c.challenge_digest;
  UPDATE platform.contact_ceremonies x SET consumed_at=observed WHERE x.authentication_id=cer.authentication_id;
  event:=platform.contact_grant_event(g,'sign',g.account_id,s.authentication_id);
  invocation:=platform.signature_trust_receipt(t,e,g.company_id,g.release_id,g.account_id,retry_key,
    'northstar.documents:operation.sign',g.entity_id,g.record_id,o.field_id,'open','complete',outcome_key,observed);
  INSERT INTO platform.signature_outcomes(tenant_id,environment_id,company_id,outcome_id,obligation_id,pointer_revision,position,kind,
    signer_account_id,contact_type,contact_id,display_name,role_id,role_label,capacity_label,on_behalf_of,version_id,digest,consent_digest,
    capture,capture_digest,authentication_id,intent,authenticator_data,client_data_json,assertion_signature,credential_id,credential_public_key,
    served_at,disclose_event_id,grant_id,request_key,request_digest,release_id,fence,occurred_at,receipt,receipt_sha256,event_id,invocation_id)
    SELECT t,e,g.company_id,outcome_key,o.obligation_id,o.pointer_revision,c.position,'signed',g.account_id,a.contact_type,a.contact_id,
      proposed #>> '{signer,displayName}',proposed #>> '{signer,roleId}',proposed #>> '{signer,roleLabel}',proposed #>> '{signer,capacityLabel}',
      proposed #>> '{signer,onBehalfOf}',o.version_id,o.digest,o.consent_digest,proposed->'capture',c.capture_digest,cer.authentication_id,c.intent,
      cer.authenticator_data,cer.client_data_json,cer.assertion_signature,cer.credential_id,credential.public_key,ev.occurred_at,c.disclose_event_id,
      g.grant_id,retry_key,request,g.release_id,g.fence,occurred,receipt,encode(sha256(receipt),'hex'),event,invocation
      FROM platform.contact_access_events ev WHERE ev.event_id=c.disclose_event_id;
  -- One signer in 4a-1: the obligation is complete once its position signed.
  UPDATE platform.signature_obligations SET status='complete' WHERE obligation_id=o.obligation_id;
  RETURN QUERY SELECT outcome_key,encode(sha256(receipt),'hex'),proposed->>'occurredAt'; END $$;

-- Seals and key rows as the API needs them to verify; nothing here is trusted
-- until the API has walked the chain from a pinned root.
CREATE FUNCTION platform.signature_outcome_seals(outcome uuid) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object('sealId',s.seal_id,'kid',s.kid,'sealedAt',platform.signature_time_text(s.sealed_at),
    'sig',platform.signature_b64u(s.signature),'flagged',s.flagged_at IS NOT NULL) ORDER BY s.sealed_at,s.seal_id),'[]')
    FROM platform.signature_receipt_seals s WHERE s.outcome_id=outcome AND s.superseded_at IS NULL
$$;
CREATE FUNCTION platform.receipt_key_history() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object('kid',k.kid,'spki',platform.signature_b64u(k.spki),
    'activatedAt',platform.signature_time_text(k.activated_at),'retiredAt',platform.signature_time_text(k.retired_at),
    'revokedAt',platform.signature_time_text(k.revoked_at),'revocationReason',k.revocation_reason,'predecessorKid',k.predecessor_kid,
    'rotationStatement',platform.signature_b64u(k.rotation_statement)) ORDER BY k.activated_at,k.kid),'[]')
    FROM platform.receipt_signing_keys k
$$;

-- The contact's receipts for this grant's obligation: the signature and any void of it.
CREATE FUNCTION platform.contact_signature_receipts(t uuid,e uuid,handle bytea,epoch uuid,expected_grant uuid,with_document boolean)
RETURNS TABLE(outcome uuid,kind text,receipt bytea,receipt_sha256 text,seals jsonb,document bytea)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE s platform.contact_sessions; g platform.contact_grants; observed timestamptz; signed uuid; BEGIN
  SELECT * INTO s FROM platform.contact_sessions x WHERE (x.tenant_id,x.environment_id,x.handle_digest)=(t,e,handle);
  IF NOT FOUND OR s.grant_id IS DISTINCT FROM expected_grant THEN RETURN; END IF;
  g:=platform.contact_live_grant(s.grant_id,epoch);
  observed:=platform.staff_observed_time();
  IF g.grant_id IS NULL OR observed IS NULL OR observed<s.authenticated_at OR observed>=s.expires_at THEN RETURN; END IF;
  SELECT x.outcome_id INTO signed FROM platform.signature_outcomes x WHERE x.grant_id=g.grant_id AND x.kind='signed';
  IF signed IS NULL THEN RETURN; END IF;
  IF with_document THEN PERFORM platform.contact_grant_event(g,'receipt-read',g.account_id,s.authentication_id); END IF;
  RETURN QUERY SELECT x.outcome_id,x.kind,x.receipt,x.receipt_sha256,platform.signature_outcome_seals(x.outcome_id),
    CASE WHEN with_document THEN b.bytes END FROM platform.signature_outcomes x
    JOIN platform.document_blobs b ON (b.tenant_id,b.environment_id,b.owner_scope,b.digest)=(x.tenant_id,x.environment_id,x.owner_scope,x.digest)
    WHERE x.outcome_id=signed OR x.voids=signed ORDER BY x.occurred_at,x.outcome_id; END $$;

-- The office Record's Signatures section (staff runtime connection).
CREATE FUNCTION platform.signature_record_lines(co uuid,entity text,record_key uuid)
RETURNS TABLE(field_id text,definition_id text,status text,pointer_revision bigint,version_id uuid,file_name text,changed_since boolean,
  outcomes jsonb,can_download boolean,can_void boolean)
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT o.field_id,o.definition_id,o.status,o.pointer_revision,o.version_id,v.file_name,
    NOT coalesce(platform.document_generated_allowed(v.generated_source,v.release_id,co::text,entity,record_key,true),false),
    (SELECT coalesce(jsonb_agg(jsonb_build_object('outcomeId',x.outcome_id,'kind',x.kind,'displayName',x.display_name,
      'occurredAt',platform.signature_time_text(x.occurred_at),'pointerRevision',x.pointer_revision,'versionId',x.version_id,
      'receiptSha256',x.receipt_sha256,'receipt',platform.signature_b64u(x.receipt),'voids',x.voids,'reason',x.reason,
      'seals',platform.signature_outcome_seals(x.outcome_id)) ORDER BY x.occurred_at,x.outcome_id),'[]')
      FROM platform.signature_outcomes x WHERE x.obligation_id=o.obligation_id),
    platform.document_granted(co::text,'northstar.documents:permission.download','northstar.documents:resource.attachments'),
    platform.document_granted(co::text,'northstar.documents:permission.void-signature','northstar.documents:resource.attachments')
    FROM platform.document_identity() i
    JOIN platform.signature_obligations o USING(tenant_id,environment_id)
    JOIN platform.document_versions v ON (v.tenant_id,v.environment_id,v.version_id)=(o.tenant_id,o.environment_id,o.version_id)
    WHERE (o.company_id,o.entity_id,o.record_id)=(co,entity,record_key)
      AND platform.document_granted(co::text,'northstar.documents:permission.view','northstar.documents:resource.attachments')
      AND platform.document_fields(co::text,entity,'view') IS NOT NULL
      AND platform.document_record_revision(i.tenant_id,i.environment_id,platform.document_storage(i.tenant_id,i.environment_id),entity,co::text,record_key) IS NOT NULL
    ORDER BY o.field_id
$$;

-- Staff hand-over: the bundle holds the PDF, so view and download are both required [C8].
CREATE FUNCTION platform.signature_staff_bundle(co uuid,outcome uuid)
RETURNS TABLE(receipt bytea,receipt_sha256 text,seals jsonb,document bytea,file_name text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT x.receipt,x.receipt_sha256,platform.signature_outcome_seals(x.outcome_id),b.bytes,v.file_name
    FROM platform.document_identity() i
    JOIN platform.signature_outcomes x USING(tenant_id,environment_id)
    JOIN platform.document_blobs b ON (b.tenant_id,b.environment_id,b.owner_scope,b.digest)=(x.tenant_id,x.environment_id,x.owner_scope,x.digest)
    JOIN platform.document_versions v ON (v.tenant_id,v.environment_id,v.version_id)=(x.tenant_id,x.environment_id,x.version_id)
    JOIN platform.signature_obligations o ON o.obligation_id=x.obligation_id
    WHERE x.company_id=co AND x.outcome_id=outcome
      AND platform.document_granted(co::text,'northstar.documents:permission.view','northstar.documents:resource.attachments')
      AND platform.document_granted(co::text,'northstar.documents:permission.download','northstar.documents:resource.attachments')
      AND platform.document_fields(co::text,o.entity_id,'view') IS NOT NULL
$$;

-- The office flags a seal by a trusted key whose seal is malformed or whose
-- Ed25519 check failed. It never counts as sealed again. Only inside a staff
-- request for this tenant, for a company whose attachments the staff member
-- may view; the contact login holds no grant.
CREATE FUNCTION platform.signature_seal_flag(co uuid,seal uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE observed timestamptz:=platform.staff_observed_time(); BEGIN
  IF observed IS NULL OR NOT platform.document_granted(co::text,'northstar.documents:permission.view','northstar.documents:resource.attachments')
    THEN RETURN false; END IF;
  UPDATE platform.signature_receipt_seals s SET flagged_at=observed FROM platform.document_identity() i, platform.signature_outcomes x
    WHERE s.seal_id=seal AND s.flagged_at IS NULL AND s.superseded_at IS NULL
      AND (s.tenant_id,s.environment_id)=(i.tenant_id,i.environment_id) -- D3: this request's tenant only
      AND x.outcome_id=s.outcome_id AND x.company_id=co;
  RETURN FOUND; END $$;

-- The sealer's work: across tenants, outcomes with no live seal or with a
-- flagged live seal; with revoked_kid, outcomes holding a live seal by it.
-- The PDF digest is recomputed here; the sealer never receives the PDF.
CREATE FUNCTION platform.signature_seal_work(max_rows integer,revoked_kid text DEFAULT NULL)
RETURNS TABLE(outcome_id uuid,receipt bytea,receipt_sha256 text,occurred_at text,document_sha256 text,
  document_sha256_recomputed text,seals jsonb,db_now text,active_kid text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE now_text text:=platform.signature_time_text(platform.staff_observed_time()); active text; BEGIN
  SELECT k.kid INTO active FROM platform.receipt_signing_keys k WHERE k.retired_at IS NULL AND k.revoked_at IS NULL;
  IF max_rows IS NULL OR max_rows<1 THEN
    RETURN QUERY SELECT NULL::uuid,NULL::bytea,NULL::text,NULL::text,NULL::text,NULL::text,NULL::jsonb,now_text,active; RETURN; END IF;
  RETURN QUERY SELECT x.outcome_id,x.receipt,x.receipt_sha256,platform.signature_time_text(x.occurred_at),x.digest,
    encode(sha256(b.bytes),'hex'),
    (SELECT coalesce(jsonb_agg(jsonb_build_object('sealId',s.seal_id,'kid',s.kid,'sealedAt',platform.signature_time_text(s.sealed_at),
      'flagged',s.flagged_at IS NOT NULL) ORDER BY s.sealed_at),'[]') FROM platform.signature_receipt_seals s
      WHERE s.outcome_id=x.outcome_id AND s.superseded_at IS NULL),now_text,active
    FROM platform.signature_outcomes x
    JOIN platform.document_blobs b ON (b.tenant_id,b.environment_id,b.owner_scope,b.digest)=(x.tenant_id,x.environment_id,x.owner_scope,x.digest)
    WHERE CASE WHEN revoked_kid IS NULL THEN
        NOT EXISTS(SELECT FROM platform.signature_receipt_seals s WHERE s.outcome_id=x.outcome_id AND s.superseded_at IS NULL)
        OR EXISTS(SELECT FROM platform.signature_receipt_seals s WHERE s.outcome_id=x.outcome_id AND s.superseded_at IS NULL AND s.flagged_at IS NOT NULL)
      ELSE EXISTS(SELECT FROM platform.signature_receipt_seals s JOIN platform.receipt_signing_keys k USING(kid)
        WHERE s.outcome_id=x.outcome_id AND s.superseded_at IS NULL AND s.kid=revoked_kid AND k.revoked_at IS NOT NULL) END
    ORDER BY x.occurred_at,x.outcome_id LIMIT max_rows; END $$;

-- The one seal writer. No current_user check: the EXECUTE grant is the one mechanism (R8).
CREATE FUNCTION platform.signature_seal(outcome uuid,kid text,sealed_at text,signature bytea,supersedes uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE x platform.signature_outcomes; sealed timestamptz:=platform.signature_time_parse(sealed_at); observed timestamptz;
  replaced platform.signature_receipt_seals; revoked boolean; created uuid; BEGIN
  -- The active key row is held FOR SHARE: a rotation commits before or after this seal.
  PERFORM FROM platform.receipt_signing_keys k WHERE k.kid=signature_seal.kid AND k.retired_at IS NULL AND k.revoked_at IS NULL FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'The sealing key is not the active key' USING ERRCODE='D0409'; END IF;
  SELECT * INTO x FROM platform.signature_outcomes o WHERE o.outcome_id=outcome;
  observed:=platform.staff_observed_time();
  IF x.outcome_id IS NULL OR observed IS NULL -- note 11d: the clock went backwards
    OR sealed IS NULL OR sealed<x.occurred_at OR abs(extract(epoch FROM sealed-observed))>5
    OR signature IS NULL OR octet_length(signature)<>64 THEN
    RAISE EXCEPTION 'The seal time or receipt is refused' USING ERRCODE='D0409'; END IF;
  IF supersedes IS NOT NULL THEN
    SELECT s.* INTO replaced FROM platform.signature_receipt_seals s WHERE s.seal_id=supersedes AND s.outcome_id=outcome
      AND s.superseded_at IS NULL FOR UPDATE;
    SELECT k.revoked_at IS NOT NULL INTO revoked FROM platform.receipt_signing_keys k WHERE k.kid=replaced.kid;
    IF replaced.seal_id IS NULL OR NOT (replaced.flagged_at IS NOT NULL OR revoked) THEN
      RAISE EXCEPTION 'Only a flagged seal or a seal by a revoked key is replaced' USING ERRCODE='D0409'; END IF;
    UPDATE platform.signature_receipt_seals SET superseded_at=observed WHERE seal_id=supersedes;
    IF revoked THEN INSERT INTO platform.receipt_key_events(event_kind,kid,operator,reason)
      VALUES('reseal',replaced.kid,'sealer','re-sealed outcome '||outcome::text); END IF; END IF;
  INSERT INTO platform.signature_receipt_seals(tenant_id,environment_id,outcome_id,kid,sealed_at,signature)
    VALUES(x.tenant_id,x.environment_id,outcome,signature_seal.kid,sealed,signature) RETURNING seal_id INTO created;
  RETURN created; END $$;

-- Key functions: each change also lands in the sealer's own history file.
CREATE FUNCTION platform.receipt_key_register(kid text,spki bytea,activated_at text,predecessor_kid text,rotation_statement bytea,
  retire_predecessor_at text,event_kind text,operator text,reason text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE existing platform.receipt_signing_keys; activated timestamptz:=platform.signature_time_parse(activated_at); observed timestamptz; BEGIN
  IF activated IS NULL OR event_kind NOT IN ('root','rotate','break-glass-root')
    OR (event_kind='rotate')<>(predecessor_kid IS NOT NULL) THEN RAISE EXCEPTION 'Refused key registration' USING ERRCODE='D0409'; END IF;
  SELECT * INTO existing FROM platform.receipt_signing_keys k WHERE k.kid=receipt_key_register.kid FOR UPDATE;
  IF FOUND THEN
    IF (existing.spki,existing.activated_at,existing.predecessor_kid,existing.rotation_statement) IS DISTINCT FROM
      (spki,activated,predecessor_kid,rotation_statement) THEN RAISE EXCEPTION 'A different key row exists' USING ERRCODE='D0409'; END IF;
    RETURN true; END IF;
  -- Note 11a: the predecessor is retired at a time taken here, after its row
  -- lock (a seal holds it FOR SHARE), so no seal it made is dated at or after
  -- its retirement. A replay finds the row above and never retires again.
  IF predecessor_kid IS NOT NULL THEN
    PERFORM FROM platform.receipt_signing_keys k WHERE k.kid=receipt_key_register.predecessor_kid FOR UPDATE;
    observed:=platform.staff_observed_time();
    IF observed IS NULL THEN RAISE EXCEPTION 'Refused key registration' USING ERRCODE='D0409'; END IF;
    PERFORM platform.receipt_key_retire(predecessor_kid,
      platform.signature_time_text(greatest(platform.signature_time_parse(retire_predecessor_at),observed)),operator); END IF;
  INSERT INTO platform.receipt_signing_keys(kid,alg,spki,activated_at,predecessor_kid,rotation_statement)
    VALUES(kid,'Ed25519',spki,activated,predecessor_kid,rotation_statement);
  INSERT INTO platform.receipt_key_events(event_kind,kid,operator,reason) VALUES(event_kind,kid,operator,reason);
  RETURN true; END $$;
CREATE FUNCTION platform.receipt_key_retire(kid text,retired_at text,operator text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE existing platform.receipt_signing_keys; retired timestamptz:=platform.signature_time_parse(retired_at); BEGIN
  SELECT * INTO existing FROM platform.receipt_signing_keys k WHERE k.kid=receipt_key_retire.kid FOR UPDATE;
  IF NOT FOUND OR retired IS NULL THEN RAISE EXCEPTION 'Refused key retirement' USING ERRCODE='D0409'; END IF;
  IF existing.retired_at IS NOT NULL THEN
    IF existing.retired_at<>retired THEN RAISE EXCEPTION 'A different retirement exists' USING ERRCODE='D0409'; END IF;
    RETURN true; END IF;
  UPDATE platform.receipt_signing_keys k SET retired_at=retired WHERE k.kid=receipt_key_retire.kid;
  INSERT INTO platform.receipt_key_events(event_kind,kid,operator) VALUES('retire',kid,operator);
  RETURN true; END $$;
CREATE FUNCTION platform.receipt_key_revoke(kid text,revoked_at text,reason text,operator text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE existing platform.receipt_signing_keys; revoked timestamptz:=platform.signature_time_parse(revoked_at); BEGIN
  SELECT * INTO existing FROM platform.receipt_signing_keys k WHERE k.kid=receipt_key_revoke.kid FOR UPDATE;
  IF NOT FOUND OR revoked IS NULL OR reason IS NULL OR length(reason) NOT BETWEEN 1 AND 500 THEN
    RAISE EXCEPTION 'Refused key revocation' USING ERRCODE='D0409'; END IF;
  IF existing.revoked_at IS NOT NULL THEN
    IF (existing.revoked_at,existing.revocation_reason)<>(revoked,reason) THEN
      RAISE EXCEPTION 'A different revocation exists' USING ERRCODE='D0409'; END IF;
    RETURN true; END IF;
  UPDATE platform.receipt_signing_keys k SET revoked_at=revoked,revocation_reason=reason WHERE k.kid=receipt_key_revoke.kid;
  INSERT INTO platform.receipt_key_events(event_kind,kid,operator,reason) VALUES('revoke',kid,operator,reason);
  RETURN true; END $$;

REVOKE ALL ON FUNCTION platform.signature_column_guard(),platform.signature_time_text(timestamptz),platform.signature_time_parse(text),
  platform.signature_b64u(bytea),platform.signature_json(bytea),platform.signature_proposed_time(),platform.signature_slot(jsonb,text),
  platform.signature_grant_current(platform.contact_grants),platform.signature_lock_record(uuid,uuid,uuid,text,uuid,jsonb),
  platform.signature_recipient_peek(uuid,uuid,uuid,text,uuid),
  platform.signature_trust_receipt(uuid,uuid,uuid,uuid,uuid,uuid,text,text,uuid,text,text,text,uuid,timestamptz),
  platform.signature_parties(uuid,uuid,uuid,text,uuid,uuid),
  platform.signature_sign_body(platform.contact_grants,platform.signature_obligations,platform.signature_challenges,platform.contact_ceremonies,text,text,uuid),
  platform.signature_staff_terms(uuid,uuid,bytea,uuid,text,uuid,uuid,text,uuid,uuid,uuid,text),
  platform.signature_staff_commit(uuid,uuid,bytea,jsonb,bytea,bytea,text,timestamptz,uuid),
  platform.signature_reissue_allowed(uuid,uuid),
  platform.contact_signature_context(uuid,uuid,bytea,uuid,uuid),
  platform.contact_signature_open(uuid,uuid,bytea,uuid,uuid,text,text,bytea),
  platform.contact_sign_ceremony_begin(uuid,uuid,bytea,bytea,bytea),
  platform.contact_sign_ceremony_answer(uuid,uuid,uuid,bytea,bytea,bytea,bytea),
  platform.contact_ceremony_verified(uuid,uuid,uuid,bigint),
  platform.contact_signature_draft(uuid,uuid,bytea,uuid,uuid,bytea,uuid,text),
  platform.contact_sign(uuid,uuid,bytea,uuid,uuid,uuid,bytea,bytea,uuid),
  platform.signature_outcome_seals(uuid),platform.receipt_key_history(),
  platform.contact_signature_receipts(uuid,uuid,bytea,uuid,uuid,boolean),
  platform.signature_record_lines(uuid,text,uuid),platform.signature_staff_bundle(uuid,uuid),
  platform.signature_seal_flag(uuid,uuid),platform.signature_seal_work(integer,text),
  platform.signature_seal(uuid,text,text,bytea,uuid),
  platform.receipt_key_register(text,bytea,text,text,bytea,text,text,text,text),
  platform.receipt_key_retire(text,text,text),platform.receipt_key_revoke(text,text,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.signature_staff_terms(uuid,uuid,bytea,uuid,text,uuid,uuid,text,uuid,uuid,uuid,text),
  platform.signature_staff_commit(uuid,uuid,bytea,jsonb,bytea,bytea,text,timestamptz,uuid),
  platform.contact_sign_ceremony_begin(uuid,uuid,bytea,bytea,bytea),
  platform.contact_sign_ceremony_answer(uuid,uuid,uuid,bytea,bytea,bytea,bytea),
  platform.contact_ceremony_verified(uuid,uuid,uuid,bigint) TO north_star_identity;
GRANT EXECUTE ON FUNCTION platform.contact_signature_context(uuid,uuid,bytea,uuid,uuid),
  platform.contact_signature_open(uuid,uuid,bytea,uuid,uuid,text,text,bytea),
  platform.contact_signature_draft(uuid,uuid,bytea,uuid,uuid,bytea,uuid,text),
  platform.contact_sign(uuid,uuid,bytea,uuid,uuid,uuid,bytea,bytea,uuid),
  platform.contact_signature_receipts(uuid,uuid,bytea,uuid,uuid,boolean) TO north_star_contact;
GRANT EXECUTE ON FUNCTION platform.signature_record_lines(uuid,text,uuid),platform.signature_staff_bundle(uuid,uuid) TO north_star_runtime;
-- The staff void runs inside the staff passkey confirmation on the identity connection.
GRANT EXECUTE ON FUNCTION platform.signature_proposed_time(),platform.receipt_key_history()
  TO north_star_contact,north_star_runtime,north_star_identity;
GRANT EXECUTE ON FUNCTION platform.signature_seal_flag(uuid,uuid) TO north_star_runtime;
GRANT EXECUTE ON FUNCTION platform.signature_seal_work(integer,text),
  platform.receipt_key_register(text,bytea,text,text,bytea,text,text,text,text),
  platform.receipt_key_retire(text,text,text),platform.receipt_key_revoke(text,text,text,text) TO north_star_receipt_signer;
GRANT EXECUTE ON FUNCTION platform.signature_seal(uuid,text,text,bytea,uuid) TO north_star_receipt_signer;
