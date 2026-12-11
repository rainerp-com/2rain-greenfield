-- INT-1a (INTEGRATIONS design §3, §6; design read amendments 1, 5, 6, 7).
-- One generic connection block: a company's installation of one host-registered
-- connector, its secret slots, the external-id links ("nothing twice"), every
-- unit of work as an item with append-only attempts and audited person actions,
-- runs with their reconciliation, the verified inbound inbox and outbound
-- webhook subscriptions. Mappings are 0142 (owner decisions D2/D3), kept apart.
--
-- The wall. No role holds a table grant; every table forces RLS with no policy.
-- Every read and write is a SECURITY DEFINER function below that takes tenant,
-- environment and principal from the trusted request context, never from an
-- argument, and names the company in every row predicate. A person needs a live
-- membership covering the company (read) or the connector-configure permission
-- on the connections resource (manage). The connector worker login has no
-- membership: it acts only inside the trusted tenant and environment, on rows of
-- active connections. No product writer grants the configure permission in this
-- packet, so no business can add a connection yet and nothing changes for one
-- that has none: no trigger, policy or grant touches an existing table.
CREATE ROLE north_star_connector_worker LOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB;
GRANT USAGE ON SCHEMA platform TO north_star_connector_worker;

CREATE TABLE platform.connections (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL,
  connection_id uuid NOT NULL DEFAULT gen_random_uuid(),
  connector_id text NOT NULL CHECK (connector_id ~ '^[a-z][a-z0-9-]{1,47}$'),
  contract_version integer NOT NULL CHECK (contract_version > 0),
  -- The provider account (a realm id, a shop domain); NULL for a connector with
  -- no account (a file, a webhook destination).
  account_ref text CHECK (account_ref ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$'),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','active','paused','revoked')),
  service_principal uuid, created_by uuid NOT NULL,
  -- The staff decision that connected the account (ADR-0080 "Who can connect
  -- a company"): a live connection always names one.
  enabled_by uuid REFERENCES platform.staff_decision_receipts(proof_id),
  CONSTRAINT connections_enabled_by_decision CHECK (status NOT IN ('active','paused') OR enabled_by IS NOT NULL),
  revision bigint NOT NULL DEFAULT 1 CHECK (revision > 0),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id,environment_id,company_id,connection_id), UNIQUE (connection_id),
  FOREIGN KEY (tenant_id,environment_id) REFERENCES platform.environments(tenant_id,id)
);
-- One company per provider account, platform-wide (ADR-0093:260, amendment 5):
-- the same realm or shop, in any letter case, cannot feed two companies once a
-- connection is live, in this tenant or another. A draft reserves the account
-- only inside its own tenant, so no tenant can squat another's realm or shop
-- (the proof of ownership is the OAuth step, INT-5). Revoked frees it.
CREATE UNIQUE INDEX connections_account_once ON platform.connections (connector_id,lower(account_ref))
  WHERE account_ref IS NOT NULL AND status IN ('active','paused');
CREATE UNIQUE INDEX connections_account_tenant_once ON platform.connections
  (tenant_id,environment_id,connector_id,lower(account_ref)) WHERE account_ref IS NOT NULL AND status <> 'revoked';
CREATE TABLE platform.connections_history (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL, connection_id uuid NOT NULL,
  revision bigint NOT NULL, status text NOT NULL, principal_id uuid NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (connection_id,revision),
  FOREIGN KEY (tenant_id,environment_id,company_id,connection_id) REFERENCES platform.connections
);

-- Envelope-encrypted secret slots (owner decision D1). No login holds a grant on
-- the table and only the worker's function opens a row (a schema of its own would
-- sit outside the managed-catalog attribution every install verifies). The ciphertext is sealed
-- by the host (INT-1b) with AES-256-GCM under a key-encryption key the database
-- never sees; the additional data is derived here from the row's own identity
-- so a sealed value cannot be replayed into another company, slot or version.
CREATE TABLE platform.connection_secret_slots (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL, connection_id uuid NOT NULL,
  slot text NOT NULL CHECK (slot ~ '^[a-z][a-z0-9_]{0,47}$'), version integer NOT NULL CHECK (version > 0),
  kek_id text NOT NULL CHECK (kek_id ~ '^[A-Za-z0-9._-]{1,64}$'),
  nonce bytea NOT NULL CHECK (octet_length(nonce) = 12),
  ciphertext bytea NOT NULL CHECK (octet_length(ciphertext) BETWEEN 17 AND 65536),
  aad text GENERATED ALWAYS AS (tenant_id::text || '|' || environment_id::text || '|' || company_id::text || '|'
    || connection_id::text || '|' || slot || '|' || version::text) STORED,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(), retired_at timestamptz,
  PRIMARY KEY (connection_id,slot,version),
  FOREIGN KEY (tenant_id,environment_id,company_id,connection_id) REFERENCES platform.connections
);

-- The "nothing twice" table: an external object maps to one record and a
-- record to one external object, per connection (I1). The invocation is the
-- Semantic Operation whose change document wrote the record in the same
-- transaction (amendment 7); a person's "Link to existing" carries none.
CREATE TABLE platform.connection_links (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL, connection_id uuid NOT NULL,
  object_kind text NOT NULL CHECK (object_kind ~ '^[a-z][a-z0-9_]{0,63}$'),
  external_id text NOT NULL CHECK (length(external_id) BETWEEN 1 AND 200),
  entity_id text NOT NULL CHECK (length(entity_id) BETWEEN 1 AND 300), record_id uuid NOT NULL,
  revision_rank numeric NOT NULL, source_digest text NOT NULL CHECK (source_digest ~ '^[a-f0-9]{64}$'),
  mapping_revision integer, invocation_id uuid, linked_by uuid,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (invocation_id IS NOT NULL OR linked_by IS NOT NULL),
  PRIMARY KEY (connection_id,object_kind,external_id),
  CONSTRAINT connection_links_record_once UNIQUE (connection_id,entity_id,record_id),
  FOREIGN KEY (tenant_id,environment_id,company_id,connection_id) REFERENCES platform.connections
);
CREATE INDEX connection_links_record ON platform.connection_links (tenant_id,environment_id,company_id,entity_id,record_id);

CREATE TABLE platform.connection_runs (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL, connection_id uuid NOT NULL,
  run_id uuid NOT NULL DEFAULT gen_random_uuid(),
  purpose text NOT NULL CHECK (purpose IN ('import','sync','file')),
  cursor jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(cursor) = 'object'), cutover_date date,
  -- A run that carries money completes only with its reconciliation pairs.
  carries_money boolean NOT NULL,
  status text NOT NULL DEFAULT 'running' CHECK (status IN ('running','held','complete')),
  started_at timestamptz NOT NULL DEFAULT clock_timestamp(), finished_at timestamptz,
  PRIMARY KEY (tenant_id,environment_id,company_id,run_id), UNIQUE (run_id),
  FOREIGN KEY (tenant_id,environment_id,company_id,connection_id) REFERENCES platform.connections
);

CREATE TABLE platform.connection_items (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL, connection_id uuid NOT NULL,
  item_id uuid NOT NULL DEFAULT gen_random_uuid(), run_id uuid,
  direction text NOT NULL CHECK (direction IN ('inbound','outbound')),
  object_kind text NOT NULL CHECK (object_kind ~ '^[a-z][a-z0-9_]{0,63}$'),
  external_id text CHECK (length(external_id) BETWEEN 1 AND 200), revision_rank numeric,
  source_digest text CHECK (source_digest ~ '^[a-f0-9]{64}$'),
  idempotency_key text NOT NULL CHECK (idempotency_key ~ '^[a-f0-9]{64}$'),
  state text NOT NULL CHECK (state IN ('pending','running','done','skipped','held','failed')),
  reason_code text CHECK (reason_code ~ '^[a-z][A-Za-z]*\.[a-z][A-Za-z]*$'),
  source_ref jsonb NOT NULL CHECK (jsonb_typeof(source_ref) = 'object' AND octet_length(source_ref::text) <= 2048),
  override jsonb CHECK (jsonb_typeof(override) = 'object' AND octet_length(override::text) <= 16384),
  claim_id uuid, lease_until timestamptz, generation integer NOT NULL DEFAULT 0 CHECK (generation >= 0),
  next_attempt_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id,environment_id,company_id,item_id), UNIQUE (item_id),
  UNIQUE (connection_id,idempotency_key),
  FOREIGN KEY (tenant_id,environment_id,company_id,connection_id) REFERENCES platform.connections,
  FOREIGN KEY (tenant_id,environment_id,company_id,run_id) REFERENCES platform.connection_runs
);
CREATE INDEX connection_items_due ON platform.connection_items (tenant_id,environment_id,next_attempt_at)
  WHERE state IN ('pending','running');
CREATE INDEX connection_items_attention ON platform.connection_items (tenant_id,environment_id,company_id,created_at)
  WHERE state IN ('held','failed');

-- Append-only: no payloads, no secrets (I3).
CREATE TABLE platform.connection_attempts (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL, item_id uuid NOT NULL,
  generation integer NOT NULL, started_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  adapter_digest text NOT NULL CHECK (adapter_digest ~ '^[a-f0-9]{64}$'),
  outcome text NOT NULL CHECK (outcome IN ('done','retry','held','failed')),
  code text CHECK (code ~ '^[a-z][A-Za-z]*\.[a-z][A-Za-z]*$'), receipt_ref uuid,
  PRIMARY KEY (item_id,generation),
  FOREIGN KEY (tenant_id,environment_id,company_id,item_id) REFERENCES platform.connection_items
);
CREATE TABLE platform.connection_item_actions (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL, item_id uuid NOT NULL,
  action_id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  action text NOT NULL CHECK (action IN ('fix_values','link','replay','skip')),
  actor uuid NOT NULL, reason text CHECK (length(reason) BETWEEN 1 AND 500),
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (action <> 'skip' OR reason IS NOT NULL),
  FOREIGN KEY (tenant_id,environment_id,company_id,item_id) REFERENCES platform.connection_items
);

CREATE TABLE platform.connection_inbox (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL, connection_id uuid NOT NULL,
  inbox_id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  endpoint text NOT NULL CHECK (endpoint ~ '^[a-z][a-z0-9_-]{0,47}$'),
  provider_event_id text NOT NULL CHECK (length(provider_event_id) BETWEEN 1 AND 200),
  body_digest text NOT NULL CHECK (body_digest ~ '^[a-f0-9]{64}$'),
  key_version text NOT NULL CHECK (key_version ~ '^[A-Za-z0-9._-]{1,64}$'),
  body jsonb NOT NULL CHECK (octet_length(body::text) <= 262144
    AND NOT platform.trust_json_contains_exposed_classified_value(body)),
  received_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (connection_id,endpoint,provider_event_id),
  FOREIGN KEY (tenant_id,environment_id,company_id,connection_id) REFERENCES platform.connections
);
-- The same event id under a different body is quarantined, never applied.
CREATE TABLE platform.connection_inbox_conflicts (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL, inbox_id uuid NOT NULL,
  body_digest text NOT NULL CHECK (body_digest ~ '^[a-f0-9]{64}$'),
  received_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (inbox_id,body_digest),
  FOREIGN KEY (inbox_id) REFERENCES platform.connection_inbox
);

-- A run with money is complete only when every pair is equal to the minor unit.
CREATE TABLE platform.connection_reconciliations (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL, run_id uuid NOT NULL,
  currency text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  kind text NOT NULL CHECK (kind ~ '^[a-z][a-z0-9_]{0,63}$'),
  source_total_minor bigint NOT NULL, imported_total_minor bigint NOT NULL,
  source_ref text NOT NULL CHECK (length(source_ref) BETWEEN 1 AND 200),
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (run_id,currency,kind),
  FOREIGN KEY (tenant_id,environment_id,company_id,run_id) REFERENCES platform.connection_runs
);

CREATE TABLE platform.webhook_subscriptions (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL,
  subscription_id uuid NOT NULL DEFAULT gen_random_uuid(), connection_id uuid NOT NULL,
  entity_id text CHECK (length(entity_id) BETWEEN 1 AND 300),
  events text[] NOT NULL CHECK (cardinality(events) BETWEEN 1 AND 4
    AND events <@ ARRAY['created','updated','state_changed','archived']),
  url text NOT NULL CHECK (length(url) <= 2048 AND url ~ '^https://[^/?#@\s]{1,253}(/[^\s#]*)?$'),
  secret_slot text NOT NULL CHECK (secret_slot ~ '^[a-z][a-z0-9_]{0,47}$'),
  owner_principal uuid NOT NULL,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','paused','revoked')),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id,environment_id,company_id,subscription_id), UNIQUE (subscription_id),
  FOREIGN KEY (tenant_id,environment_id,company_id,connection_id) REFERENCES platform.connections
);
CREATE TABLE platform.webhook_event_sources (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL,
  subscription_id uuid NOT NULL, outbox_id uuid NOT NULL,
  resolved text NOT NULL CHECK (resolved IN ('queued','skipped')),
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (subscription_id,outbox_id),
  FOREIGN KEY (tenant_id,environment_id,company_id,subscription_id) REFERENCES platform.webhook_subscriptions,
  FOREIGN KEY (tenant_id,environment_id,outbox_id) REFERENCES platform.trust_outbox
);

DO $$ DECLARE tab regclass; BEGIN
  FOREACH tab IN ARRAY ARRAY['platform.connections','platform.connections_history','platform.connection_secret_slots',
    'platform.connection_links','platform.connection_runs','platform.connection_items','platform.connection_attempts',
    'platform.connection_item_actions','platform.connection_inbox','platform.connection_inbox_conflicts',
    'platform.connection_reconciliations','platform.webhook_subscriptions','platform.webhook_event_sources']::regclass[] LOOP
    EXECUTE format('ALTER TABLE %s ENABLE ROW LEVEL SECURITY',tab);
    EXECUTE format('ALTER TABLE %s FORCE ROW LEVEL SECURITY',tab);
    EXECUTE format('REVOKE ALL ON %s FROM PUBLIC,north_star_runtime,north_star_workflow_worker,north_star_connector_worker',tab);
    IF tab IN ('platform.connections_history'::regclass,'platform.connection_attempts'::regclass,
      'platform.connection_item_actions'::regclass,'platform.connection_inbox'::regclass,
      'platform.connection_inbox_conflicts'::regclass,'platform.connection_reconciliations'::regclass,
      'platform.webhook_event_sources'::regclass) THEN
      EXECUTE format('CREATE TRIGGER immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON %s
        FOR EACH STATEMENT EXECUTE FUNCTION platform.refuse_staff_audit_change()',tab); END IF; END LOOP; END $$;
-- Business rows are never deleted: retire, revoke, skip.
DO $$ DECLARE tab regclass; BEGIN
  FOREACH tab IN ARRAY ARRAY['platform.connections','platform.connection_secret_slots','platform.connection_links',
    'platform.connection_runs','platform.connection_items','platform.webhook_subscriptions']::regclass[] LOOP
    EXECUTE format('CREATE TRIGGER no_delete BEFORE DELETE OR TRUNCATE ON %s
      FOR EACH STATEMENT EXECUTE FUNCTION platform.refuse_staff_audit_change()',tab); END LOOP; END $$;

-- At most 20 live subscriptions per company (design §4.4).
CREATE FUNCTION north_star_internal.connection_subscription_limit() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('north_star.webhook_subscriptions:'||NEW.tenant_id||':'||NEW.environment_id||':'||NEW.company_id,0));
  IF NEW.status <> 'revoked' AND (SELECT count(*) FROM platform.webhook_subscriptions s
    WHERE (s.tenant_id,s.environment_id,s.company_id)=(NEW.tenant_id,NEW.environment_id,NEW.company_id)
      AND s.status <> 'revoked' AND s.subscription_id <> NEW.subscription_id) >= 20 THEN
    RAISE EXCEPTION 'webhook.subscriptionLimit' USING ERRCODE='23514'; END IF;
  RETURN NEW; END $$;
CREATE TRIGGER subscription_limit BEFORE INSERT OR UPDATE OF status ON platform.webhook_subscriptions
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.connection_subscription_limit();

-- ---------------------------------------------------------------------------
-- Scope. Tenant, environment and principal come from the trusted context only.
-- ---------------------------------------------------------------------------
CREATE FUNCTION north_star_internal.connection_principal() RETURNS uuid
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp
AS $$ SELECT nullif(current_setting('north_star.principal_id', true), '')::uuid $$;

-- need: 'read' (a live membership covering the company), 'manage' (the
-- configure permission on the connections resource in such a membership),
-- 'work' (the connector worker login, or a person who may manage).
CREATE FUNCTION north_star_internal.connection_guard(scope_company uuid, need text) RETURNS void
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  p uuid := north_star_internal.connection_principal(); BEGIN
  IF t IS NULL OR e IS NULL OR scope_company IS NULL THEN
    RAISE EXCEPTION 'connection.denied' USING ERRCODE='42501'; END IF;
  IF need = 'work' AND session_user = 'north_star_connector_worker' THEN RETURN; END IF;
  IF need = 'worker' THEN
    IF session_user = 'north_star_connector_worker' THEN RETURN; END IF;
    RAISE EXCEPTION 'connection.denied' USING ERRCODE='42501'; END IF;
  IF p IS NULL OR NOT EXISTS (
    SELECT FROM platform.current_policy_memberships m
    JOIN platform.current_policy_roles r USING (tenant_id,environment_id,role_id)
    WHERE (m.tenant_id,m.environment_id,m.principal_id) = (t,e,p)
      AND m.revoked_at IS NULL AND r.revoked_at IS NULL
      AND (m.legal_entity_id IS NULL OR m.legal_entity_id = scope_company)
      AND (need = 'read' OR EXISTS (SELECT FROM platform.current_policy_permission_grants g
        WHERE (g.tenant_id,g.environment_id,g.role_id) = (m.tenant_id,m.environment_id,m.role_id) AND g.revoked_at IS NULL
          AND g.permission_id = 'northstar.runtime:permission.connector_configure'
          AND g.resource_id = 'northstar.runtime:connector.connections'))) THEN
    RAISE EXCEPTION 'connection.denied' USING ERRCODE='42501'; END IF; END $$;

-- The active release's storage projection for a tenant and environment.
CREATE FUNCTION north_star_internal.connection_release_storage(t uuid, e uuid) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT convert_from(blob.canonical_bytes,'UTF8')::jsonb
    FROM platform.active_release_pointers p
    JOIN platform.tenant_release_projection_links projection USING (tenant_id,environment_id,release_id)
    JOIN platform.tenant_release_chunk_links chunk USING (tenant_id,environment_id,release_id,projection_instance_id)
    JOIN platform.release_artifact_blobs blob ON blob.content_hash = chunk.chunk_hash AND blob.artifact_kind = 'projectionChunk'
   WHERE (p.tenant_id,p.environment_id) = (t,e)
     AND projection.projection_family_id = 'northstar.compiler:projection-family.storage-target'
   LIMIT 1
$$;

-- A live company: the release's legal-entity master holds the record, active
-- (the tax and ledger engines read the company the same way).
CREATE FUNCTION north_star_internal.connection_company_live(company uuid) RETURNS boolean
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE masters jsonb; master jsonb; stored uuid; BEGIN
  IF company IS NULL THEN RETURN false; END IF;
  SELECT jsonb_agg(v) INTO masters FROM jsonb_array_elements(north_star_internal.connection_release_storage(
      north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id())->'entities') v
   WHERE v ? 'legalEntityMaster';
  IF jsonb_array_length(coalesce(masters,'[]'::jsonb)) <> 1 THEN RETURN false; END IF;
  master := masters->0;
  EXECUTE format('SELECT record_id FROM north_star_module.%I WHERE tenant_id = $1 AND environment_id = $2 AND record_id = $3
      AND archived_at IS NULL AND %I = $4', master->>'physicalTableName', master#>>'{legalEntityMaster,fieldColumns,status}')
    INTO stored USING north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), company,
      master#>>'{legalEntityMaster,activeStatusValue}';
  RETURN stored IS NOT NULL; END $$;

-- The company's connection, locked; refuses one outside the caller's scope by
-- the same name as one that does not exist.
CREATE FUNCTION north_star_internal.connection_row(scope_company uuid, scope_connection uuid, live_only boolean)
RETURNS platform.connections
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE c platform.connections; BEGIN
  SELECT * INTO c FROM platform.connections k
   WHERE (k.tenant_id,k.environment_id,k.company_id,k.connection_id) =
         (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),scope_company,scope_connection)
   FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'connection.notFound' USING ERRCODE='42704'; END IF;
  IF live_only AND c.status <> 'active' THEN RAISE EXCEPTION 'connection.notActive' USING ERRCODE='55000'; END IF;
  RETURN c; END $$;

-- ---------------------------------------------------------------------------
-- Connections.
-- ---------------------------------------------------------------------------
CREATE FUNCTION platform.connection_add(scope_company uuid, requested_connector text, requested_version integer,
  requested_account text) RETURNS uuid
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE created uuid := gen_random_uuid(); p uuid := north_star_internal.connection_principal(); BEGIN
  PERFORM north_star_internal.connection_guard(scope_company,'manage');
  IF NOT north_star_internal.connection_company_live(scope_company) THEN
    RAISE EXCEPTION 'connection.companyUnknown' USING ERRCODE='42704'; END IF;
  <<add>> BEGIN
    INSERT INTO platform.connections(tenant_id,environment_id,company_id,connection_id,connector_id,contract_version,account_ref,created_by)
    VALUES (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),scope_company,created,
      requested_connector,requested_version,requested_account,p);
  EXCEPTION WHEN unique_violation THEN
    RAISE EXCEPTION 'connection.accountTaken' USING ERRCODE='23505'; END;
  INSERT INTO platform.connections_history(tenant_id,environment_id,company_id,connection_id,revision,status,principal_id)
  VALUES (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),scope_company,created,1,'draft',p);
  RETURN created; END $$;

-- draft -> active -> paused -> active; anything -> revoked (terminal).
CREATE FUNCTION platform.connection_set_status(scope_company uuid, scope_connection uuid, next_status text,
  expected_revision bigint) RETURNS bigint
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE c platform.connections; p uuid := north_star_internal.connection_principal(); BEGIN
  PERFORM north_star_internal.connection_guard(scope_company,'manage');
  c := north_star_internal.connection_row(scope_company,scope_connection,false);
  IF c.revision <> expected_revision THEN RAISE EXCEPTION 'connection.staleRevision' USING ERRCODE='40001'; END IF;
  IF c.status = 'revoked' OR NOT ((c.status,next_status) IN (('draft','active'),('active','paused'),('paused','active'))
     OR next_status = 'revoked') THEN
    RAISE EXCEPTION 'connection.transitionRefused' USING ERRCODE='55000'; END IF;
  -- Connecting an account consumes a staff decision proof (ADR-0080 "Who can
  -- connect a company"): draft -> active happens only in connection_consume.
  IF c.status = 'draft' AND next_status = 'active' THEN
    RAISE EXCEPTION 'connection.activationNeedsProof' USING ERRCODE='42501'; END IF;
  <<live>> BEGIN
    UPDATE platform.connections x SET status = next_status, revision = x.revision + 1
     WHERE (x.tenant_id,x.environment_id,x.company_id,x.connection_id) = (c.tenant_id,c.environment_id,scope_company,c.connection_id);
  EXCEPTION WHEN unique_violation THEN
    RAISE EXCEPTION 'connection.accountTaken' USING ERRCODE='23505'; END;
  INSERT INTO platform.connections_history(tenant_id,environment_id,company_id,connection_id,revision,status,principal_id)
  VALUES (c.tenant_id,c.environment_id,scope_company,c.connection_id,c.revision+1,next_status,p);
  RETURN c.revision + 1; END $$;

-- The staff decision 'connectionActivate': a person who may manage the
-- company's connections reviews the exact account and consumes a proof; the
-- consume writes enabled_by and activates. Until sign-in item 1 closes the
-- decision is offered only in a store claimed for the demo (ADR-0080).
CREATE FUNCTION north_star_internal.connection_staff_authority(t uuid,e uuid,p uuid,c uuid,kind text,answer text,ids uuid[]) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT t IS NOT NULL AND e IS NOT NULL AND p IS NOT NULL AND c IS NOT NULL AND EXISTS (
    SELECT FROM platform.current_policy_memberships dm
    JOIN platform.current_policy_roles dr USING (tenant_id,environment_id,role_id)
    JOIN platform.current_policy_permission_grants dg USING (tenant_id,environment_id,role_id)
    WHERE (dm.tenant_id,dm.environment_id,dm.principal_id) = (t,e,p)
      AND dm.revoked_at IS NULL AND dr.revoked_at IS NULL AND dg.revoked_at IS NULL
      AND (dm.legal_entity_id IS NULL OR dm.legal_entity_id = c)
      AND (dg.permission_id,dg.resource_id) = ('northstar.runtime:permission.connector_configure','northstar.runtime:connector.connections'))
$$;
CREATE FUNCTION north_star_internal.connection_staff_terms(t uuid,e uuid,p uuid,c uuid,kind text,answer text,target uuid) RETURNS jsonb
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE x platform.connections; BEGIN
  IF NOT EXISTS (SELECT FROM north_star_internal.staff_store_mode WHERE mode = 'demo') THEN RETURN NULL; END IF;
  SELECT * INTO x FROM platform.connections WHERE (tenant_id,environment_id,company_id,connection_id) = (t,e,c,target)
    AND status = 'draft' AND enabled_by IS NULL FOR UPDATE;
  IF NOT FOUND THEN RETURN NULL; END IF;
  RETURN jsonb_build_object('label','Connect '||x.connector_id||coalesce(' account '||x.account_ref,''),'connection',target,
    'connector',x.connector_id,'contractVersion',x.contract_version,'account',x.account_ref,'revision',x.revision,'mode','demo'); END $$;
CREATE FUNCTION north_star_internal.connection_consume(proof platform.staff_decision_proofs, facts jsonb) RETURNS text
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE x platform.connections; BEGIN
  <<live>> BEGIN
    UPDATE platform.connections SET status = 'active', enabled_by = proof.proof_id, revision = revision + 1
     WHERE (tenant_id,environment_id,company_id,connection_id) = (proof.tenant_id,proof.environment_id,proof.company_id,proof.target_ids[1])
       AND status = 'draft' AND enabled_by IS NULL
    RETURNING * INTO x;
  EXCEPTION WHEN unique_violation THEN
    RAISE EXCEPTION 'connection.accountTaken' USING ERRCODE='23505'; END;
  IF x.connection_id IS NULL THEN RAISE EXCEPTION 'connection.changed' USING ERRCODE='40001'; END IF;
  INSERT INTO platform.connections_history(tenant_id,environment_id,company_id,connection_id,revision,status,principal_id)
  VALUES (x.tenant_id,x.environment_id,x.company_id,x.connection_id,x.revision,'active',proof.principal_id);
  RETURN 'complete'; END $$;
CREATE FUNCTION north_star_internal.connection_choices(t uuid,e uuid) RETURNS TABLE(id uuid,company uuid,created_at timestamptz)
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT connection_id,company_id,created_at FROM platform.connections
   WHERE (tenant_id,environment_id) = (t,e) AND status = 'draft' AND enabled_by IS NULL ORDER BY created_at DESC LIMIT 64
$$;
INSERT INTO platform.staff_decision_kinds(kind,outcomes,company_mode,max_targets,authority_function,label,terms_reader,consume_function,choices_reader)
  VALUES ('connectionActivate','{activate}','required',1,'connection_staff_authority','Connect a provider account',
    'connection_staff_terms','connection_consume','connection_choices');

-- The principal the connection's writes run as (ADR-0080 "a service principal
-- receives only its mapped queries and operations"). No product writer grants
-- a role to an automation actor yet (X42 G7), so outside the demo it has none.
CREATE FUNCTION platform.connection_set_service_principal(scope_company uuid, scope_connection uuid, acting uuid,
  expected_revision bigint) RETURNS bigint
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE c platform.connections; BEGIN
  PERFORM north_star_internal.connection_guard(scope_company,'manage');
  c := north_star_internal.connection_row(scope_company,scope_connection,false);
  IF c.revision <> expected_revision THEN RAISE EXCEPTION 'connection.staleRevision' USING ERRCODE='40001'; END IF;
  IF c.status = 'revoked' THEN RAISE EXCEPTION 'connection.transitionRefused' USING ERRCODE='55000'; END IF;
  UPDATE platform.connections sp SET service_principal = acting, revision = sp.revision + 1
   WHERE (sp.tenant_id,sp.environment_id,sp.company_id,sp.connection_id) = (c.tenant_id,c.environment_id,scope_company,c.connection_id);
  INSERT INTO platform.connections_history(tenant_id,environment_id,company_id,connection_id,revision,status,principal_id)
  VALUES (c.tenant_id,c.environment_id,scope_company,c.connection_id,c.revision+1,c.status,north_star_internal.connection_principal());
  RETURN c.revision + 1; END $$;

CREATE FUNCTION platform.connection_list(scope_company uuid)
RETURNS TABLE (connection_id uuid, connector_id text, contract_version integer, account_ref text, status text,
  revision bigint, created_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  PERFORM north_star_internal.connection_guard(scope_company,'read');
  RETURN QUERY SELECT l.connection_id,l.connector_id,l.contract_version,l.account_ref,l.status,l.revision,l.created_at
    FROM platform.connections l
   WHERE (l.tenant_id,l.environment_id,l.company_id) =
         (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),scope_company)
   ORDER BY l.created_at, l.connection_id; END $$;

-- The inbound route knows only the connection id in its URL (design §3.8). It
-- learns the scope from the row, never from the body. Worker login only.
CREATE FUNCTION platform.connection_inbound_target(scope_connection uuid)
RETURNS TABLE (tenant_id uuid, environment_id uuid, company_id uuid, connector_id text, contract_version integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT r.tenant_id,r.environment_id,r.company_id,r.connector_id,r.contract_version FROM platform.connections r
   WHERE r.connection_id = scope_connection AND r.status = 'active' AND session_user = 'north_star_connector_worker'
$$;

-- ---------------------------------------------------------------------------
-- Secret slots. A person (or the worker, for a token refresh) seals; only the
-- worker opens. Rotation adds a version and retires the one before.
-- ---------------------------------------------------------------------------
CREATE FUNCTION platform.connection_secret_put(scope_company uuid, scope_connection uuid, scope_slot text,
  next_version integer, sealed_kek text, sealed_nonce bytea, sealed_ciphertext bytea) RETURNS text
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE c platform.connections; latest integer; BEGIN
  PERFORM north_star_internal.connection_guard(scope_company,'work');
  c := north_star_internal.connection_row(scope_company,scope_connection,false);
  IF c.status = 'revoked' THEN RAISE EXCEPTION 'connection.notActive' USING ERRCODE='55000'; END IF;
  SELECT max(s.version) INTO latest FROM platform.connection_secret_slots s
   WHERE (s.tenant_id,s.environment_id,s.company_id,s.connection_id,s.slot) =
         (c.tenant_id,c.environment_id,scope_company,c.connection_id,scope_slot);
  IF next_version <> coalesce(latest,0) + 1 THEN RAISE EXCEPTION 'secret.versionTaken' USING ERRCODE='40001'; END IF;
  UPDATE platform.connection_secret_slots s SET retired_at = clock_timestamp()
   WHERE (s.tenant_id,s.environment_id,s.company_id,s.connection_id,s.slot) =
         (c.tenant_id,c.environment_id,scope_company,c.connection_id,scope_slot) AND s.retired_at IS NULL;
  INSERT INTO platform.connection_secret_slots(tenant_id,environment_id,company_id,connection_id,slot,version,kek_id,nonce,ciphertext)
  VALUES (c.tenant_id,c.environment_id,scope_company,c.connection_id,scope_slot,next_version,sealed_kek,sealed_nonce,sealed_ciphertext);
  RETURN c.tenant_id::text||'|'||c.environment_id::text||'|'||scope_company::text||'|'||c.connection_id::text||'|'||scope_slot||'|'||next_version::text; END $$;

CREATE FUNCTION platform.connection_secret_retire(scope_company uuid, scope_connection uuid, scope_slot text) RETURNS integer
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE retired integer; BEGIN
  PERFORM north_star_internal.connection_guard(scope_company,'manage');
  UPDATE platform.connection_secret_slots r SET retired_at = clock_timestamp()
   WHERE (r.tenant_id,r.environment_id,r.company_id,r.connection_id,r.slot) =
         (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),scope_company,scope_connection,scope_slot)
     AND r.retired_at IS NULL;
  GET DIAGNOSTICS retired = ROW_COUNT; RETURN retired; END $$;

CREATE FUNCTION platform.connection_secret_read(scope_company uuid, scope_connection uuid, scope_slot text)
RETURNS TABLE (version integer, kek_id text, nonce bytea, ciphertext bytea, aad text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  PERFORM north_star_internal.connection_guard(scope_company,'worker');
  RETURN QUERY SELECT o.version,o.kek_id,o.nonce,o.ciphertext,o.aad FROM platform.connection_secret_slots o
    JOIN platform.connections oc USING (tenant_id,environment_id,company_id,connection_id)
   WHERE (o.tenant_id,o.environment_id,o.company_id,o.connection_id,o.slot) =
         (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),scope_company,scope_connection,scope_slot)
     AND o.retired_at IS NULL AND oc.status IN ('draft','active','paused'); END $$;

-- ---------------------------------------------------------------------------
-- Links (amendment 7). The link decides "already imported" before any
-- idempotency key; an older external revision never overwrites a newer one.
-- ---------------------------------------------------------------------------
CREATE FUNCTION north_star_internal.connection_link_verdict(l platform.connection_links, incoming_rank numeric,
  incoming_digest text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT CASE WHEN l.connection_id IS NULL THEN 'new'
    -- No rank: nothing orders it against the link, so a linked object is held as
    -- imported. A rank with no digest is still ordered (newer, stale or conflict).
    WHEN incoming_rank IS NULL THEN 'unchanged'
    WHEN incoming_rank < l.revision_rank THEN 'stale'
    WHEN incoming_rank = l.revision_rank AND incoming_digest = l.source_digest THEN 'unchanged'
    WHEN incoming_rank = l.revision_rank THEN 'conflict'
    ELSE 'newer' END
$$;

CREATE FUNCTION platform.connection_link_decide(scope_company uuid, scope_connection uuid, scope_kind text,
  scope_external text, incoming_rank numeric, incoming_digest text)
RETURNS TABLE (decision text, entity_id text, record_id uuid)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE l platform.connection_links; BEGIN
  PERFORM north_star_internal.connection_guard(scope_company,'work');
  SELECT * INTO l FROM platform.connection_links d
   WHERE (d.tenant_id,d.environment_id,d.company_id,d.connection_id,d.object_kind,d.external_id) =
         (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),scope_company,
          scope_connection,scope_kind,scope_external);
  RETURN QUERY SELECT north_star_internal.connection_link_verdict(l,incoming_rank,incoming_digest),l.entity_id,l.record_id; END $$;

-- Writes or advances a link. The import path (the worker login, or the
-- connection's service principal writing through the gateway) passes the
-- invocation whose change document wrote the record in THIS transaction,
-- checked at commit; a person linking an existing record passes none and is
-- recorded as linked_by.
CREATE FUNCTION platform.connection_link_apply(scope_company uuid, scope_connection uuid, scope_kind text,
  scope_external text, target_entity text, target_record uuid, incoming_rank numeric, incoming_digest text,
  used_mapping integer, write_invocation uuid) RETURNS text
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE c platform.connections; l platform.connection_links; verdict text; person uuid;
  p uuid := north_star_internal.connection_principal(); BEGIN
  -- Every call is authorized before any row is read or locked; none skips.
  IF session_user = 'north_star_connector_worker' THEN
    PERFORM north_star_internal.connection_guard(scope_company,'worker');
  ELSIF p IS NULL THEN
    RAISE EXCEPTION 'connection.denied' USING ERRCODE='42501';
  ELSIF EXISTS (SELECT FROM platform.connections sv
      WHERE (sv.tenant_id,sv.environment_id,sv.company_id,sv.connection_id) =
            (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),scope_company,scope_connection)
        AND sv.service_principal = p) THEN
    PERFORM north_star_internal.connection_guard(scope_company,'read'); -- the service principal, a member of the company
  ELSE
    PERFORM north_star_internal.connection_guard(scope_company,'manage');
    person := p; END IF;
  IF person IS NULL AND write_invocation IS NULL THEN RAISE EXCEPTION 'link.invocationRequired' USING ERRCODE='22023'; END IF;
  c := north_star_internal.connection_row(scope_company,scope_connection,true);
  SELECT * INTO l FROM platform.connection_links a
   WHERE (a.tenant_id,a.environment_id,a.company_id,a.connection_id,a.object_kind,a.external_id) =
         (c.tenant_id,c.environment_id,scope_company,c.connection_id,scope_kind,scope_external) FOR UPDATE;
  -- One external object links to one record, whatever its revision says.
  IF l.connection_id IS NOT NULL AND (l.entity_id,l.record_id) IS DISTINCT FROM (target_entity,target_record) THEN
    RAISE EXCEPTION 'link.duplicateExternal' USING ERRCODE='23505'; END IF;
  verdict := north_star_internal.connection_link_verdict(l,incoming_rank,incoming_digest);
  IF verdict = 'stale' THEN RAISE EXCEPTION 'link.staleRevision' USING ERRCODE='40001'; END IF;
  IF verdict = 'conflict' THEN RAISE EXCEPTION 'link.revisionConflict' USING ERRCODE='40001'; END IF;
  IF verdict = 'unchanged' THEN RETURN verdict; END IF;
  <<put>> BEGIN
    INSERT INTO platform.connection_links AS k(tenant_id,environment_id,company_id,connection_id,object_kind,external_id,entity_id,record_id,
      revision_rank,source_digest,mapping_revision,invocation_id,linked_by)
    VALUES (c.tenant_id,c.environment_id,scope_company,c.connection_id,scope_kind,scope_external,target_entity,target_record,
      incoming_rank,incoming_digest,used_mapping,write_invocation,person)
    ON CONFLICT (connection_id,object_kind,external_id) DO UPDATE SET revision_rank = excluded.revision_rank,
      source_digest = excluded.source_digest, mapping_revision = excluded.mapping_revision,
      invocation_id = excluded.invocation_id, linked_by = excluded.linked_by, updated_at = clock_timestamp()
      WHERE k.revision_rank < excluded.revision_rank;
  EXCEPTION WHEN unique_violation THEN
    RAISE EXCEPTION 'link.duplicateExternal' USING ERRCODE='23505'; END;
  RETURN verdict; END $$;

-- At commit: the linked record exists in the active release's storage and,
-- when its type is company-owned, belongs to the link's company. An import link
-- names a change document of this transaction for exactly its record, written
-- on the IMPORT channel; a record written in one transaction and linked in
-- another (the crash window) is refused.
CREATE FUNCTION north_star_internal.connection_link_same_transaction() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE ent jsonb; found_record uuid; owner uuid; BEGIN
  SELECT v INTO ent FROM jsonb_array_elements(north_star_internal.connection_release_storage(NEW.tenant_id,NEW.environment_id)->'entities') v
   WHERE v->>'entityId' = NEW.entity_id LIMIT 1;
  IF ent IS NULL THEN RAISE EXCEPTION 'link.recordUnknown' USING ERRCODE='23514'; END IF;
  EXECUTE format('SELECT record_id, %s FROM north_star_module.%I WHERE tenant_id = $1 AND environment_id = $2 AND record_id = $3',
      CASE WHEN ent ? 'legalEntity' THEN quote_ident(ent#>>'{legalEntity,column}') ELSE 'NULL::uuid' END, ent->>'physicalTableName')
    INTO found_record, owner USING NEW.tenant_id, NEW.environment_id, NEW.record_id;
  IF found_record IS NULL THEN RAISE EXCEPTION 'link.recordUnknown' USING ERRCODE='23514'; END IF;
  IF ent ? 'legalEntity' AND owner IS DISTINCT FROM NEW.company_id THEN
    RAISE EXCEPTION 'link.recordOtherCompany' USING ERRCODE='23514'; END IF;
  IF NEW.invocation_id IS NULL THEN RETURN NULL; END IF;
  IF NOT EXISTS (SELECT FROM platform.trust_business_change_documents d
      JOIN platform.trust_action_invocations i USING (tenant_id,environment_id,invocation_id)
     WHERE (d.tenant_id,d.environment_id,d.invocation_id,d.record_id) = (NEW.tenant_id,NEW.environment_id,NEW.invocation_id,NEW.record_id::text)
       AND d.record_type = NEW.entity_id AND i.channel = 'IMPORT' AND i.outcome = 'SUCCEEDED'
       AND d.xmin = pg_current_xact_id()::xid) THEN
    RAISE EXCEPTION 'link.recordNotInTransaction' USING ERRCODE='23514'; END IF;
  RETURN NULL; END $$;
CREATE CONSTRAINT TRIGGER link_same_transaction AFTER INSERT OR UPDATE ON platform.connection_links
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION north_star_internal.connection_link_same_transaction();

-- The record page's "From <provider> · <id>".
CREATE FUNCTION platform.connection_links_for_record(scope_company uuid, scope_entity text, scope_record uuid)
RETURNS TABLE (connection_id uuid, connector_id text, object_kind text, external_id text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  PERFORM north_star_internal.connection_guard(scope_company,'read');
  RETURN QUERY SELECT f.connection_id,fc.connector_id,f.object_kind,f.external_id FROM platform.connection_links f
    JOIN platform.connections fc USING (tenant_id,environment_id,company_id,connection_id)
   WHERE (f.tenant_id,f.environment_id,f.company_id,f.entity_id,f.record_id) =
         (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),scope_company,scope_entity,scope_record)
   ORDER BY fc.connector_id, f.object_kind; END $$;

-- ---------------------------------------------------------------------------
-- Runs and reconciliation.
-- ---------------------------------------------------------------------------
CREATE FUNCTION platform.connection_run_open(scope_company uuid, scope_connection uuid, run_purpose text,
  run_cutover date, run_money boolean) RETURNS uuid
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE c platform.connections; opened uuid := gen_random_uuid(); BEGIN
  PERFORM north_star_internal.connection_guard(scope_company,'work');
  c := north_star_internal.connection_row(scope_company,scope_connection,true);
  INSERT INTO platform.connection_runs(tenant_id,environment_id,company_id,connection_id,run_id,purpose,cutover_date,carries_money)
  VALUES (c.tenant_id,c.environment_id,scope_company,c.connection_id,opened,run_purpose,run_cutover,run_money);
  RETURN opened; END $$;

CREATE FUNCTION platform.connection_run_reconcile(scope_company uuid, scope_run uuid, pair_currency text, pair_kind text,
  source_minor bigint, imported_minor bigint, pair_source text) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE r platform.connection_runs; BEGIN
  PERFORM north_star_internal.connection_guard(scope_company,'work');
  SELECT * INTO r FROM platform.connection_runs q
   WHERE (q.tenant_id,q.environment_id,q.company_id,q.run_id) =
         (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),scope_company,scope_run)
   FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'connection.notFound' USING ERRCODE='42704'; END IF;
  IF r.status <> 'running' THEN RAISE EXCEPTION 'run.finished' USING ERRCODE='55000'; END IF;
  INSERT INTO platform.connection_reconciliations(tenant_id,environment_id,company_id,run_id,currency,kind,
    source_total_minor,imported_total_minor,source_ref)
  VALUES (r.tenant_id,r.environment_id,scope_company,scope_run,pair_currency,pair_kind,source_minor,imported_minor,pair_source);
  RETURN source_minor = imported_minor; END $$;

-- Complete only when every reconciliation pair is equal, a run declared to carry
-- money has at least one pair, and no item of the run is pending, running, held
-- or failed; otherwise held. Final either way: no item joins a finished run.
CREATE FUNCTION platform.connection_run_finish(scope_company uuid, scope_run uuid) RETURNS text
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE r platform.connection_runs; verdict text; BEGIN
  PERFORM north_star_internal.connection_guard(scope_company,'work');
  SELECT * INTO r FROM platform.connection_runs z
   WHERE (z.tenant_id,z.environment_id,z.company_id,z.run_id) =
         (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),scope_company,scope_run)
   FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'connection.notFound' USING ERRCODE='42704'; END IF;
  IF r.status <> 'running' THEN RETURN r.status; END IF;
  verdict := CASE WHEN EXISTS (SELECT FROM platform.connection_reconciliations n
      WHERE (n.tenant_id,n.environment_id,n.company_id,n.run_id) = (r.tenant_id,r.environment_id,scope_company,scope_run)
        AND n.source_total_minor <> n.imported_total_minor)
    OR (r.carries_money AND NOT EXISTS (SELECT FROM platform.connection_reconciliations m0
      WHERE (m0.tenant_id,m0.environment_id,m0.company_id,m0.run_id) = (r.tenant_id,r.environment_id,scope_company,scope_run)))
    OR EXISTS (SELECT FROM platform.connection_items w
      WHERE (w.tenant_id,w.environment_id,w.company_id,w.run_id) = (r.tenant_id,r.environment_id,scope_company,scope_run)
        AND w.state IN ('pending','running','held','failed'))
    THEN 'held' ELSE 'complete' END;
  UPDATE platform.connection_runs z SET status = verdict, finished_at = clock_timestamp()
   WHERE (z.tenant_id,z.environment_id,z.company_id,z.run_id) = (r.tenant_id,r.environment_id,scope_company,scope_run);
  RETURN verdict; END $$;

-- ---------------------------------------------------------------------------
-- Items. The link is consulted first: an external object already imported at
-- this revision is skipped whatever idempotency key it arrives under (a new
-- mapping revision changes the key, never the outcome).
-- ---------------------------------------------------------------------------
CREATE FUNCTION platform.connection_item_put(scope_company uuid, scope_connection uuid, scope_run uuid, item_direction text,
  item_kind text, item_external text, item_rank numeric, item_digest text, item_key text, item_source jsonb)
RETURNS TABLE (item_id uuid, state text, reason_code text)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE c platform.connections; l platform.connection_links; verdict text := 'new'; initial text := 'pending';
  why text; made uuid := gen_random_uuid(); BEGIN
  PERFORM north_star_internal.connection_guard(scope_company,'work');
  c := north_star_internal.connection_row(scope_company,scope_connection,true);
  -- An item joins only a running run of its own connection.
  IF scope_run IS NOT NULL AND NOT EXISTS (SELECT FROM platform.connection_runs ru
      WHERE (ru.tenant_id,ru.environment_id,ru.company_id,ru.connection_id,ru.run_id) =
            (c.tenant_id,c.environment_id,scope_company,c.connection_id,scope_run)
        AND ru.status = 'running' FOR SHARE) THEN
    RAISE EXCEPTION 'run.finished' USING ERRCODE='55000'; END IF;
  IF item_external IS NOT NULL AND item_direction = 'inbound' THEN
    SELECT * INTO l FROM platform.connection_links b
     WHERE (b.tenant_id,b.environment_id,b.company_id,b.connection_id,b.object_kind,b.external_id) =
           (c.tenant_id,c.environment_id,scope_company,c.connection_id,item_kind,item_external);
    verdict := north_star_internal.connection_link_verdict(l,item_rank,item_digest);
    IF verdict = 'unchanged' THEN initial := 'skipped'; why := 'link.alreadyImported';
    ELSIF verdict = 'stale' THEN initial := 'skipped'; why := 'link.staleRevision';
    ELSIF verdict = 'conflict' THEN initial := 'held'; why := 'link.revisionConflict'; END IF; END IF;
  INSERT INTO platform.connection_items AS i(tenant_id,environment_id,company_id,connection_id,item_id,run_id,direction,object_kind,
    external_id,revision_rank,source_digest,idempotency_key,state,reason_code,source_ref)
  VALUES (c.tenant_id,c.environment_id,scope_company,c.connection_id,made,scope_run,item_direction,item_kind,item_external,
    item_rank,item_digest,item_key,initial,why,item_source)
  ON CONFLICT (connection_id,idempotency_key) DO NOTHING;
  RETURN QUERY SELECT e.item_id,e.state,e.reason_code FROM platform.connection_items e
   WHERE (e.tenant_id,e.environment_id,e.company_id,e.connection_id,e.idempotency_key) =
         (c.tenant_id,c.environment_id,scope_company,c.connection_id,item_key); END $$;

-- The worker's next due item in the trusted tenant, on an active connection.
CREATE FUNCTION platform.connection_item_claim(scope_claim uuid, lease_seconds integer)
RETURNS TABLE (company_id uuid, connection_id uuid, connector_id text, item_id uuid, run_id uuid, direction text,
  object_kind text, external_id text, idempotency_key text, source_ref jsonb, override jsonb, generation integer)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  IF session_user <> 'north_star_connector_worker' OR north_star_internal.trusted_tenant_id() IS NULL
     OR north_star_internal.trusted_environment_id() IS NULL THEN
    RAISE EXCEPTION 'connection.denied' USING ERRCODE='42501'; END IF;
  RETURN QUERY WITH next AS (
    SELECT n.tenant_id,n.environment_id,n.company_id,n.item_id FROM platform.connection_items n
      JOIN platform.connections nc USING (tenant_id,environment_id,company_id,connection_id)
     WHERE (n.tenant_id,n.environment_id) = (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id())
       AND nc.status = 'active' AND n.next_attempt_at <= clock_timestamp()
       AND (n.state = 'pending' OR (n.state = 'running' AND n.lease_until <= clock_timestamp()))
     ORDER BY n.next_attempt_at, n.item_id FOR UPDATE OF n SKIP LOCKED LIMIT 1)
  UPDATE platform.connection_items u SET state = 'running', claim_id = scope_claim, generation = u.generation + 1,
    lease_until = clock_timestamp() + least(greatest(lease_seconds,5),300) * interval '1 second'
    FROM next WHERE (u.tenant_id,u.environment_id,u.company_id,u.item_id) = (next.tenant_id,next.environment_id,next.company_id,next.item_id)
  RETURNING u.company_id,u.connection_id,(SELECT k.connector_id FROM platform.connections k WHERE k.connection_id = u.connection_id),
    u.item_id,u.run_id,u.direction,u.object_kind,u.external_id,u.idempotency_key,u.source_ref,u.override,u.generation; END $$;

CREATE FUNCTION north_star_internal.connection_claimed(scope_company uuid, scope_item uuid, scope_claim uuid)
RETURNS platform.connection_items
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE i platform.connection_items; BEGIN
  SELECT * INTO i FROM platform.connection_items h
   WHERE (h.tenant_id,h.environment_id,h.company_id,h.item_id,h.claim_id) =
         (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),scope_company,scope_item,scope_claim)
     AND h.state = 'running' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'item.claimLost' USING ERRCODE='40001'; END IF;
  RETURN i; END $$;

CREATE FUNCTION platform.connection_item_attempt(scope_company uuid, scope_item uuid, scope_claim uuid,
  attempt_adapter text, attempt_outcome text, attempt_code text, attempt_receipt uuid) RETURNS integer
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE i platform.connection_items; BEGIN
  PERFORM north_star_internal.connection_guard(scope_company,'worker');
  i := north_star_internal.connection_claimed(scope_company,scope_item,scope_claim);
  INSERT INTO platform.connection_attempts(tenant_id,environment_id,company_id,item_id,generation,adapter_digest,outcome,code,receipt_ref)
  VALUES (i.tenant_id,i.environment_id,scope_company,i.item_id,i.generation,attempt_adapter,attempt_outcome,attempt_code,attempt_receipt);
  RETURN i.generation; END $$;

CREATE FUNCTION platform.connection_item_settle(scope_company uuid, scope_item uuid, scope_claim uuid,
  next_state text, next_reason text, delay_seconds integer) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE i platform.connection_items; BEGIN
  PERFORM north_star_internal.connection_guard(scope_company,'worker');
  IF next_state NOT IN ('pending','done','held','failed') OR (next_state IN ('held','failed') AND next_reason IS NULL) THEN
    RAISE EXCEPTION 'item.settleRefused' USING ERRCODE='22023'; END IF;
  i := north_star_internal.connection_claimed(scope_company,scope_item,scope_claim);
  UPDATE platform.connection_items s SET state = next_state, reason_code = next_reason, claim_id = NULL, lease_until = NULL,
    next_attempt_at = clock_timestamp() + greatest(coalesce(delay_seconds,0),0) * interval '1 second'
   WHERE (s.tenant_id,s.environment_id,s.company_id,s.item_id) = (i.tenant_id,i.environment_id,scope_company,i.item_id);
  RETURN true; END $$;

-- Needs attention: every held or failed item of the company, any connection.
CREATE FUNCTION platform.connection_item_attention(scope_company uuid)
RETURNS TABLE (item_id uuid, connection_id uuid, connector_id text, object_kind text, external_id text, state text,
  reason_code text, generation integer, created_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  PERFORM north_star_internal.connection_guard(scope_company,'read');
  RETURN QUERY SELECT v.item_id,v.connection_id,vc.connector_id,v.object_kind,v.external_id,v.state,v.reason_code,v.generation,v.created_at
    FROM platform.connection_items v JOIN platform.connections vc USING (tenant_id,environment_id,company_id,connection_id)
   WHERE (v.tenant_id,v.environment_id,v.company_id) =
         (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),scope_company)
     AND v.state IN ('held','failed')
   ORDER BY v.created_at, v.item_id LIMIT 500; END $$;

-- A person's action on a held or failed item, audited. Replay keeps the
-- original idempotency key; skip needs a reason.
CREATE FUNCTION platform.connection_item_act(scope_company uuid, scope_item uuid, item_action text, action_reason text,
  action_override jsonb) RETURNS text
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE i platform.connection_items; next_state text; BEGIN
  PERFORM north_star_internal.connection_guard(scope_company,'manage');
  SELECT * INTO i FROM platform.connection_items y
   WHERE (y.tenant_id,y.environment_id,y.company_id,y.item_id) =
         (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),scope_company,scope_item)
   FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'connection.notFound' USING ERRCODE='42704'; END IF;
  IF i.state NOT IN ('held','failed') THEN RAISE EXCEPTION 'item.notAttention' USING ERRCODE='55000'; END IF;
  next_state := CASE item_action WHEN 'skip' THEN 'skipped' WHEN 'link' THEN 'done' ELSE 'pending' END;
  INSERT INTO platform.connection_item_actions(tenant_id,environment_id,company_id,item_id,action,actor,reason)
  VALUES (i.tenant_id,i.environment_id,scope_company,i.item_id,item_action,north_star_internal.connection_principal(),action_reason);
  UPDATE platform.connection_items y SET state = next_state, reason_code = CASE WHEN next_state = 'pending' THEN NULL ELSE y.reason_code END,
    override = CASE WHEN item_action = 'fix_values' THEN action_override ELSE y.override END,
    next_attempt_at = clock_timestamp()
   WHERE (y.tenant_id,y.environment_id,y.company_id,y.item_id) = (i.tenant_id,i.environment_id,scope_company,i.item_id);
  RETURN next_state; END $$;

-- ---------------------------------------------------------------------------
-- Inbound inbox (design §3.8): unique per connection, endpoint and provider
-- event id. The same body again is a duplicate; a different body under the
-- same event id is quarantined.
-- ---------------------------------------------------------------------------
CREATE FUNCTION platform.connection_inbox_put(scope_company uuid, scope_connection uuid, inbox_endpoint text,
  inbox_event text, inbox_digest text, inbox_key_version text, inbox_body jsonb)
RETURNS TABLE (inbox_id uuid, outcome text)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE c platform.connections; earlier platform.connection_inbox; made uuid := gen_random_uuid(); BEGIN
  PERFORM north_star_internal.connection_guard(scope_company,'worker');
  c := north_star_internal.connection_row(scope_company,scope_connection,true);
  INSERT INTO platform.connection_inbox(tenant_id,environment_id,company_id,connection_id,inbox_id,endpoint,provider_event_id,
    body_digest,key_version,body)
  VALUES (c.tenant_id,c.environment_id,scope_company,c.connection_id,made,inbox_endpoint,inbox_event,inbox_digest,inbox_key_version,inbox_body)
  ON CONFLICT (connection_id,endpoint,provider_event_id) DO NOTHING;
  IF FOUND THEN RETURN QUERY SELECT made,'new'::text; RETURN; END IF;
  SELECT * INTO earlier FROM platform.connection_inbox x
   WHERE (x.tenant_id,x.environment_id,x.company_id,x.connection_id,x.endpoint,x.provider_event_id) =
         (c.tenant_id,c.environment_id,scope_company,c.connection_id,inbox_endpoint,inbox_event);
  IF earlier.body_digest = inbox_digest THEN RETURN QUERY SELECT earlier.inbox_id,'duplicate'::text; RETURN; END IF;
  INSERT INTO platform.connection_inbox_conflicts(tenant_id,environment_id,company_id,inbox_id,body_digest)
  VALUES (c.tenant_id,c.environment_id,scope_company,earlier.inbox_id,inbox_digest) ON CONFLICT DO NOTHING;
  RETURN QUERY SELECT earlier.inbox_id,'bodyChanged'::text; END $$;

-- ---------------------------------------------------------------------------
-- Webhook subscriptions out (design §4.4).
-- ---------------------------------------------------------------------------
CREATE FUNCTION platform.webhook_subscription_put(scope_company uuid, scope_connection uuid, scope_entity text,
  scope_events text[], destination text, scope_slot text) RETURNS uuid
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE c platform.connections; made uuid := gen_random_uuid(); BEGIN
  PERFORM north_star_internal.connection_guard(scope_company,'manage');
  c := north_star_internal.connection_row(scope_company,scope_connection,false);
  IF c.status = 'revoked' THEN RAISE EXCEPTION 'connection.notActive' USING ERRCODE='55000'; END IF;
  INSERT INTO platform.webhook_subscriptions(tenant_id,environment_id,company_id,subscription_id,connection_id,entity_id,events,url,
    secret_slot,owner_principal)
  VALUES (c.tenant_id,c.environment_id,scope_company,made,c.connection_id,scope_entity,scope_events,destination,scope_slot,
    north_star_internal.connection_principal());
  RETURN made; END $$;

CREATE FUNCTION platform.webhook_subscription_set_status(scope_company uuid, scope_subscription uuid, next_status text)
RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  PERFORM north_star_internal.connection_guard(scope_company,'work');
  UPDATE platform.webhook_subscriptions m SET status = next_status
   WHERE (m.tenant_id,m.environment_id,m.company_id,m.subscription_id) =
         (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),scope_company,scope_subscription)
     AND m.status <> 'revoked' AND next_status IN ('active','paused','revoked');
  RETURN FOUND; END $$;

CREATE FUNCTION platform.webhook_subscription_list(scope_company uuid)
RETURNS TABLE (subscription_id uuid, connection_id uuid, entity_id text, events text[], url text, secret_slot text,
  owner_principal uuid, status text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  PERFORM north_star_internal.connection_guard(scope_company,'work');
  RETURN QUERY SELECT sb.subscription_id,sb.connection_id,sb.entity_id,sb.events,sb.url,sb.secret_slot,sb.owner_principal,sb.status
    FROM platform.webhook_subscriptions sb
   WHERE (sb.tenant_id,sb.environment_id,sb.company_id) =
         (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),scope_company)
   ORDER BY sb.created_at, sb.subscription_id; END $$;

-- The dispatcher's consumption marker (the 0038 pattern): once per outbox row.
CREATE FUNCTION platform.webhook_event_source_mark(scope_company uuid, scope_subscription uuid, scope_outbox uuid,
  mark text) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  PERFORM north_star_internal.connection_guard(scope_company,'worker');
  INSERT INTO platform.webhook_event_sources(tenant_id,environment_id,company_id,subscription_id,outbox_id,resolved)
  SELECT j.tenant_id,j.environment_id,j.company_id,j.subscription_id,scope_outbox,mark FROM platform.webhook_subscriptions j
   WHERE (j.tenant_id,j.environment_id,j.company_id,j.subscription_id) =
         (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),scope_company,scope_subscription)
  ON CONFLICT DO NOTHING;
  RETURN FOUND; END $$;

-- ---------------------------------------------------------------------------
-- Execute grants: nothing to PUBLIC; people's functions to the runtime login,
-- the worker's to the worker login.
-- ---------------------------------------------------------------------------
DO $access$ DECLARE routine regprocedure; BEGIN
  FOR routine IN SELECT p.oid::regprocedure FROM pg_proc p JOIN pg_namespace n ON p.pronamespace = n.oid
    WHERE n.nspname IN ('north_star_internal','platform') AND (left(p.proname,11) = 'connection_' OR left(p.proname,8) = 'webhook_') LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', routine); END LOOP; END $access$;
GRANT EXECUTE ON FUNCTION platform.connection_add(uuid,text,integer,text),
  platform.connection_set_status(uuid,uuid,text,bigint), platform.connection_list(uuid),
  platform.connection_set_service_principal(uuid,uuid,uuid,bigint),
  platform.connection_secret_retire(uuid,uuid,text), platform.connection_links_for_record(uuid,text,uuid),
  platform.connection_item_attention(uuid), platform.connection_item_act(uuid,uuid,text,text,jsonb),
  platform.webhook_subscription_put(uuid,uuid,text,text[],text,text)
  TO north_star_runtime;
GRANT EXECUTE ON FUNCTION platform.connection_inbound_target(uuid), platform.connection_secret_read(uuid,uuid,text),
  platform.connection_item_claim(uuid,integer), platform.connection_item_attempt(uuid,uuid,uuid,text,text,text,uuid),
  platform.connection_item_settle(uuid,uuid,uuid,text,text,integer),
  platform.connection_inbox_put(uuid,uuid,text,text,text,text,jsonb),
  platform.webhook_event_source_mark(uuid,uuid,uuid,text)
  TO north_star_connector_worker;
GRANT EXECUTE ON FUNCTION platform.connection_secret_put(uuid,uuid,text,integer,text,bytea,bytea),
  platform.connection_link_decide(uuid,uuid,text,text,numeric,text),
  platform.connection_link_apply(uuid,uuid,text,text,text,uuid,numeric,text,integer,uuid),
  platform.connection_run_open(uuid,uuid,text,date,boolean),
  platform.connection_run_reconcile(uuid,uuid,text,text,bigint,bigint,text),
  platform.connection_run_finish(uuid,uuid),
  platform.connection_item_put(uuid,uuid,uuid,text,text,text,numeric,text,text,jsonb),
  platform.webhook_subscription_set_status(uuid,uuid,text), platform.webhook_subscription_list(uuid)
  TO north_star_runtime, north_star_connector_worker;
