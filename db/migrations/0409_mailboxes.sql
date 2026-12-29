-- MAIL-1, slice 1: a company's own mailbox sends the papers of 0284.
--
-- WHOSE KEYS. A small list says which login opens the sealed keys of a kind of
-- connection (0150); a kind that is not in it is the connector worker's, as
-- before. So the process that hands mail over opens mailboxes and no bank, and
-- the other one opens no mailbox. Another kind of its own adds a row.
--
-- WHO CONNECTS. For a kind in that list every change, by whatever function, asks
-- for the owner's seat (0245). A mailbox sends nothing before the passkey
-- decision "connectionActivate" (0150), offered only where a store is the demo's.
--
-- ONCE PER YES, WITH "LATER". The outbox stays the one of 0284. A handing over is
-- an ATTEMPT with a number and a ticket of its own. A new attempt begins only
-- when the last word on the message is "later", which is written only while its
-- own attempt is being handed over and means: surely not taken. "Unknown" is
-- never followed by an attempt. A person may say what became of an unknown one;
-- the service's own late answer is still written after that, and then it counts.
-- One trigger holds that order, whoever writes.
CREATE ROLE north_star_mail_worker LOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB;
GRANT USAGE ON SCHEMA platform TO north_star_mail_worker;

-- ---------------------------------------------------------------------------
-- Whose keys, and who may change such a connection.
-- ---------------------------------------------------------------------------
CREATE FUNCTION north_star_internal.connection_key_logins() RETURNS TABLE (connector_id text,key_login name)
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  VALUES ('mail-server'::text,'north_star_mail_worker'::name) $$;
CREATE FUNCTION north_star_internal.connection_key_login(connector text) RETURNS name
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce((SELECT k.key_login FROM north_star_internal.connection_key_logins() k WHERE k.connector_id = connector),
    'north_star_connector_worker'::name) $$;

-- 0150's reader, for each such login: the row must be of a kind that is ITS.
-- Another login's key is not there, in the same words as a key that is not.
CREATE OR REPLACE FUNCTION platform.connection_secret_read(scope_company uuid, scope_connection uuid, scope_slot text)
RETURNS TABLE (version integer, kek_id text, nonce bytea, ciphertext bytea, aad text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  IF NOT EXISTS (SELECT FROM north_star_internal.connection_key_logins() k WHERE k.key_login = session_user) THEN
    PERFORM north_star_internal.connection_guard(scope_company,'worker'); END IF;
  RETURN QUERY SELECT o.version,o.kek_id,o.nonce,o.ciphertext,o.aad FROM platform.connection_secret_slots o
    JOIN platform.connections oc USING (tenant_id,environment_id,company_id,connection_id)
   WHERE (o.tenant_id,o.environment_id,o.company_id,o.connection_id,o.slot) =
         (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),scope_company,scope_connection,scope_slot)
     AND north_star_internal.connection_key_login(oc.connector_id) = session_user
     AND o.retired_at IS NULL AND oc.status IN ('draft','active','paused'); END $$;

-- Every other function of 0150 stays as it is; what it writes to a connection or
-- a key of such a kind passes here. A login of another kind writes no key.
-- Every login that is neither a worker of that list nor the installer needs the
-- owner's seat, whatever its name and whatever right to connect its person holds.
-- Where a passkey switches it on, that person is the one who signed.
CREATE FUNCTION north_star_internal.connection_kind_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE kind text; person uuid := north_star_internal.connection_principal(); BEGIN
  IF TG_TABLE_NAME = 'connections' THEN
    kind := NEW.connector_id;
    IF TG_OP = 'UPDATE' THEN
      IF NEW.enabled_by IS NOT NULL AND NEW.enabled_by IS DISTINCT FROM OLD.enabled_by THEN
        SELECT d.principal_id INTO person FROM platform.staff_decision_proofs d
          WHERE (d.tenant_id,d.environment_id,d.proof_id)=(NEW.tenant_id,NEW.environment_id,NEW.enabled_by); END IF; END IF;
  ELSE SELECT c.connector_id INTO kind FROM platform.connections c WHERE c.connection_id = NEW.connection_id; END IF;
  IF session_user = 'north_star_connector_worker' OR EXISTS (SELECT FROM north_star_internal.connection_key_logins() k WHERE k.key_login = session_user) THEN
    IF north_star_internal.connection_key_login(kind) <> session_user THEN
      RAISE EXCEPTION 'connection.denied' USING ERRCODE='42501'; END IF;
  ELSIF session_user <> (SELECT pg_get_userbyid(r.relowner) FROM pg_class r WHERE r.oid = TG_RELID)
     AND EXISTS (SELECT FROM north_star_internal.connection_key_logins() k WHERE k.connector_id = kind)
     AND NOT coalesce(north_star_internal.standing_is_owner(NEW.tenant_id,NEW.environment_id,person),false) THEN
    RAISE EXCEPTION 'connection.denied' USING ERRCODE='42501'; END IF;
  RETURN NEW; END $$;
CREATE TRIGGER kind_guard BEFORE INSERT OR UPDATE ON platform.connections
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.connection_kind_guard();
CREATE TRIGGER kind_guard BEFORE INSERT OR UPDATE ON platform.connection_secret_slots
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.connection_kind_guard();

-- ---------------------------------------------------------------------------
-- Mailboxes.
-- ---------------------------------------------------------------------------
CREATE TABLE platform.mailboxes (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL, connection_id uuid NOT NULL,
  -- `mailServer`: what the outbox and the person read as the sender.
  sender text NOT NULL CHECK (sender ~ '^[a-zA-Z]{1,40}$'),
  address text NOT NULL CHECK (north_star_internal.is_email_address(address)),
  sender_name text CHECK (sender_name IS NULL OR char_length(sender_name) <= 100 AND north_star_internal.is_plain_text(sender_name)),
  -- Under every message, as the person reads it before the yes.
  signature text CHECK (signature IS NULL OR char_length(signature) <= 500 AND north_star_internal.is_plain_text(replace(signature,E'\n',' '))),
  answers_to text CHECK (answers_to IS NULL OR north_star_internal.is_email_address(answers_to)),
  day_limit integer NOT NULL DEFAULT 200 CHECK (day_limit BETWEEN 1 AND 1500),
  -- A name with a dot, never a number (guarded-connection.ts holds the same rule).
  host text CHECK (char_length(host) BETWEEN 4 AND 253 AND host ~ '^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,61}[a-z0-9]$'),
  port integer CHECK (port IN (465,587)),
  user_name text CHECK (user_name IS NULL OR char_length(user_name) <= 200 AND north_star_internal.is_plain_text(user_name)),
  CHECK (sender <> 'mailServer' OR (host IS NOT NULL AND port IS NOT NULL AND user_name IS NOT NULL)),
  connected_by uuid NOT NULL,
  -- Why it sends nothing just now, though it is connected.
  paused text CHECK (paused IN ('signInRefused','hostRefused','personLeft')),
  paused_at timestamptz, ended_at timestamptz,
  CHECK ((paused IS NULL) = (paused_at IS NULL)),
  revision bigint NOT NULL DEFAULT 1 CHECK (revision > 0),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id,environment_id,company_id,connection_id), UNIQUE (connection_id),
  FOREIGN KEY (tenant_id,environment_id,company_id,connection_id) REFERENCES platform.connections
);
-- One mailbox sends for a company; an address stands once inside one customer.
-- Nothing proves whose a typed address is, so it is never compared with another
-- customer's: that would lock its owner out and tell who uses it.
CREATE UNIQUE INDEX mailboxes_one_sends ON platform.mailboxes (tenant_id,environment_id,company_id) WHERE ended_at IS NULL;
CREATE UNIQUE INDEX mailboxes_address_once ON platform.mailboxes (tenant_id,environment_id,lower(address)) WHERE ended_at IS NULL;
CREATE TRIGGER standing_never_a_person BEFORE INSERT OR UPDATE OF connected_by ON platform.mailboxes
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.standing_never_a_person('connected_by');
-- What happened to it: who, or nobody where the worker saw it.
CREATE TABLE platform.mailbox_events (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL, connection_id uuid NOT NULL,
  revision bigint NOT NULL,
  what text NOT NULL CHECK (what IN ('filledIn','connected','words','password','paused','takenOver','senderSeen','ended')),
  reason text CHECK (reason ~ '^[a-zA-Z]{1,40}$'), principal_id uuid,
  at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (connection_id,revision),
  FOREIGN KEY (tenant_id,environment_id,company_id,connection_id) REFERENCES platform.mailboxes
);
-- First attempts of a mailbox on one day of its company: the day's limit.
CREATE TABLE platform.mailbox_days (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL, connection_id uuid NOT NULL,
  day date NOT NULL, handed integer NOT NULL CHECK (handed > 0),
  PRIMARY KEY (connection_id,day),
  FOREIGN KEY (tenant_id,environment_id,company_id,connection_id) REFERENCES platform.mailboxes
);
-- Addresses that get no more mail from one company.
CREATE TABLE platform.mail_stops (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL,
  stop_id uuid NOT NULL DEFAULT gen_random_uuid(),
  address text NOT NULL CHECK (north_star_internal.is_email_address(address)),
  why text NOT NULL CHECK (why IN ('receiverRefused','person')),
  note text CHECK (note IS NULL OR char_length(note) <= 500 AND north_star_internal.is_plain_text(note)),
  message_id uuid, stopped_by uuid, stopped_by_name text, stopped_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  lifted_by uuid, lifted_by_name text, lifted_at timestamptz,
  lift_note text CHECK (lift_note IS NULL OR char_length(lift_note) <= 500 AND north_star_internal.is_plain_text(lift_note)),
  CHECK ((why = 'person') = (stopped_by IS NOT NULL)),
  CHECK ((lifted_at IS NULL) = (lifted_by IS NULL) AND (lifted_at IS NULL) = (lift_note IS NULL)),
  PRIMARY KEY (tenant_id,environment_id,company_id,stop_id)
);
CREATE UNIQUE INDEX mail_stops_once ON platform.mail_stops (tenant_id,environment_id,company_id,lower(address)) WHERE lifted_at IS NULL;

-- ---------------------------------------------------------------------------
-- The outbox: a test beside a paper, from which mailbox, numbered attempts.
-- ---------------------------------------------------------------------------
-- A test is of no record, paper or customer; everything else is a paper.
ALTER TABLE platform.document_emails ADD COLUMN purpose text NOT NULL DEFAULT 'paper' CHECK (purpose IN ('paper','test')),
  ALTER COLUMN entity_id DROP NOT NULL, ALTER COLUMN record_id DROP NOT NULL, ALTER COLUMN email_no DROP NOT NULL,
  ALTER COLUMN operation_id DROP NOT NULL, ALTER COLUMN record_revision DROP NOT NULL,
  ALTER COLUMN counterparty_entity_id DROP NOT NULL, ALTER COLUMN counterparty_id DROP NOT NULL,
  ALTER COLUMN version_id DROP NOT NULL, ALTER COLUMN digest DROP NOT NULL, ALTER COLUMN file_name DROP NOT NULL,
  ALTER COLUMN invocation_id DROP NOT NULL,
  ADD CONSTRAINT document_emails_purpose CHECK (CASE purpose
    WHEN 'paper' THEN num_nulls(entity_id,record_id,email_no,operation_id,record_revision,counterparty_entity_id,counterparty_id,
      version_id,digest,file_name,invocation_id) = 0
    ELSE num_nonnulls(entity_id,record_id,email_no,operation_id,record_revision,counterparty_entity_id,counterparty_id,
      version_id,digest,file_name,invocation_id,to_field_id,reminder_days,owed) = 0 AND NOT marks_sent END);
-- From which mailbox it goes, as it stood at the yes. Without a row: no mailbox,
-- so only the stand-in of 0284 ever takes it.
CREATE TABLE platform.document_email_mailboxes (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, message_id uuid NOT NULL,
  company_id uuid NOT NULL, connection_id uuid NOT NULL,
  from_address text NOT NULL, sender_name text, signature text, answers_to text,
  -- Our name for it on the line: 128 random bits, the same at every attempt.
  line_id text NOT NULL CHECK (line_id ~ '^[0-9a-f]{32}$'),
  PRIMARY KEY (tenant_id,environment_id,message_id),
  FOREIGN KEY (tenant_id,environment_id,message_id) REFERENCES platform.document_emails,
  FOREIGN KEY (tenant_id,environment_id,company_id,connection_id) REFERENCES platform.mailboxes
);
CREATE INDEX document_email_mailboxes_of ON platform.document_email_mailboxes (connection_id,message_id);
CREATE TRIGGER document_email_mailboxes_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON platform.document_email_mailboxes
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.document_email_immutable();

ALTER TABLE platform.document_email_events DROP CONSTRAINT document_email_events_check;
ALTER TABLE platform.document_email_events
  ADD COLUMN attempt integer NOT NULL DEFAULT 1 CHECK (attempt >= 1),
  ADD COLUMN said_by uuid, ADD COLUMN said_by_name text,
  ADD CONSTRAINT document_email_events_state CHECK (state IN ('handing','later','sent','notSent','unknown','stopped','saidSent','saidNotSent')),
  ADD CONSTRAINT document_email_events_person CHECK (CASE WHEN state IN ('saidSent','saidNotSent') THEN said_by IS NOT NULL
    ELSE said_by IS NULL OR (state = 'stopped' AND reason = 'withdrawn') END),
  ADD CONSTRAINT document_email_events_later CHECK (state <> 'later' OR reason IS NOT NULL);
-- One handing over and one answer for each attempt, whoever writes at once.
CREATE UNIQUE INDEX document_email_events_attempt ON platform.document_email_events (tenant_id,environment_id,message_id,attempt) WHERE state = 'handing';
CREATE UNIQUE INDEX document_email_events_answer ON platform.document_email_events (tenant_id,environment_id,message_id,attempt) WHERE state IN ('later','sent','notSent');
CREATE TRIGGER standing_never_a_person BEFORE INSERT ON platform.document_email_events
  FOR EACH ROW WHEN (NEW.said_by IS NOT NULL) EXECUTE FUNCTION north_star_internal.standing_never_a_person('said_by');
-- THE order of the words on one message. After "unknown" no attempt follows.
CREATE FUNCTION north_star_internal.document_email_event_order() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE before platform.document_email_events; BEGIN
  SELECT * INTO before FROM platform.document_email_events v
    WHERE (v.tenant_id,v.environment_id,v.message_id)=(NEW.tenant_id,NEW.environment_id,NEW.message_id) ORDER BY v.event_no DESC LIMIT 1;
  IF NEW.event_no IS DISTINCT FROM coalesce(before.event_no,0)+1 OR NOT (CASE coalesce(before.state,'')
      WHEN '' THEN NEW.state IN ('handing','stopped','notSent') AND NEW.attempt = 1
      WHEN 'handing' THEN NEW.state IN ('later','sent','notSent','unknown') AND NEW.attempt = before.attempt
      WHEN 'later' THEN NEW.state IN ('handing','stopped','notSent') AND NEW.attempt = before.attempt+1
      WHEN 'unknown' THEN NEW.state IN ('sent','notSent','saidSent','saidNotSent') AND NEW.attempt = before.attempt
      WHEN 'saidSent' THEN NEW.state IN ('sent','notSent') AND NEW.attempt = before.attempt
      WHEN 'saidNotSent' THEN NEW.state IN ('sent','notSent') AND NEW.attempt = before.attempt
      ELSE false END) THEN
    RAISE EXCEPTION 'email.order'; END IF;
  RETURN NEW; END $$;
CREATE TRIGGER document_email_event_order BEFORE INSERT ON platform.document_email_events
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.document_email_event_order();

DO $$ DECLARE tab regclass; BEGIN
  FOREACH tab IN ARRAY ARRAY['platform.mailboxes','platform.mailbox_events','platform.mailbox_days','platform.mail_stops',
      'platform.document_email_mailboxes']::regclass[] LOOP
    EXECUTE format('ALTER TABLE %s ENABLE ROW LEVEL SECURITY',tab);
    EXECUTE format('ALTER TABLE %s FORCE ROW LEVEL SECURITY',tab);
    EXECUTE format('CREATE POLICY scoped ON %s USING (
      tenant_id = nullif(current_setting(''north_star.tenant_id'',true),'''')::uuid AND
      environment_id = nullif(current_setting(''north_star.environment_id'',true),'''')::uuid)',tab);
    EXECUTE format('REVOKE ALL ON %s FROM PUBLIC',tab); END LOOP;
  FOREACH tab IN ARRAY ARRAY['platform.mailboxes','platform.mailbox_days','platform.mail_stops']::regclass[] LOOP
    EXECUTE format('CREATE TRIGGER no_delete BEFORE DELETE OR TRUNCATE ON %s
      FOR EACH STATEMENT EXECUTE FUNCTION platform.refuse_staff_audit_change()',tab); END LOOP; END $$;
CREATE TRIGGER immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON platform.mailbox_events
  FOR EACH STATEMENT EXECUTE FUNCTION platform.refuse_staff_audit_change();

-- ---------------------------------------------------------------------------
-- What several functions ask.
-- ---------------------------------------------------------------------------
-- How a message stands: a person's word reads like the service's own.
CREATE OR REPLACE FUNCTION north_star_internal.document_email_state(t uuid,e uuid,message uuid) RETURNS text
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE x.state WHEN 'saidSent' THEN 'sent' WHEN 'saidNotSent' THEN 'notSent' ELSE x.state END FROM platform.document_email_events x
    WHERE (x.tenant_id,x.environment_id,x.message_id)=(t,e,message) ORDER BY x.event_no DESC LIMIT 1 $$;
-- 0284's, for papers alone: a test waits for no passkey and is no decision.
CREATE OR REPLACE FUNCTION north_star_internal.document_email_signable(m platform.document_emails) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT north_star_internal.email_needs_signature() AND m.purpose = 'paper' AND m.approved_at > clock_timestamp() - interval '1 hour'
    AND NOT EXISTS (SELECT FROM platform.document_email_signatures s
      WHERE (s.tenant_id,s.environment_id,s.message_id)=(m.tenant_id,m.environment_id,m.message_id))
    AND NOT EXISTS (SELECT FROM platform.document_emails n
      WHERE (n.tenant_id,n.environment_id,n.entity_id,n.record_id)=(m.tenant_id,m.environment_id,m.entity_id,m.record_id)
        AND n.email_no > m.email_no) $$;
-- 0284's, with "later": that one can still go, so its day is used up.
CREATE OR REPLACE FUNCTION north_star_internal.document_reminded(t uuid,e uuid,entity text,record uuid) RETURNS integer
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(max(m.reminder_days),0) FROM platform.document_emails m
    CROSS JOIN LATERAL (SELECT north_star_internal.document_email_state(t,e,m.message_id) AS state) v
    WHERE (m.tenant_id,m.environment_id,m.entity_id,m.record_id)=(t,e,entity,record) AND m.reminder_days IS NOT NULL
      AND CASE WHEN v.state IS NOT NULL THEN v.state IN ('handing','sent','unknown','later')
        ELSE north_star_internal.document_email_signable(m) OR EXISTS (SELECT FROM platform.document_email_queue q
          WHERE (q.tenant_id,q.environment_id,q.message_id)=(m.tenant_id,m.environment_id,m.message_id)) END $$;

CREATE FUNCTION north_star_internal.mail_today(t uuid,e uuid,company uuid) RETURNS date
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(north_star_internal.open_item_send_today(t,e,company),(clock_timestamp() AT TIME ZONE 'UTC')::date) $$;
CREATE FUNCTION north_star_internal.mail_stopped(t uuid,e uuid,company uuid,address text) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT FROM platform.mail_stops s WHERE (s.tenant_id,s.environment_id,s.company_id,lower(s.address))=(t,e,company,lower(address))
    AND s.lifted_at IS NULL) $$;
CREATE FUNCTION north_star_internal.mail_handed_today(b platform.mailboxes) RETURNS integer
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce((SELECT d.handed FROM platform.mailbox_days d
    WHERE d.connection_id = b.connection_id AND d.day = north_star_internal.mail_today(b.tenant_id,b.environment_id,b.company_id)),0) $$;
-- Those that wait for their first attempt.
CREATE FUNCTION north_star_internal.mail_waiting(b platform.mailboxes) RETURNS integer
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT count(*)::integer FROM platform.document_email_mailboxes x JOIN platform.document_email_queue q USING (tenant_id,environment_id,message_id)
    WHERE x.connection_id = b.connection_id AND q.due_at < 'infinity'
      AND NOT EXISTS (SELECT FROM platform.document_email_events v WHERE (v.tenant_id,v.environment_id,v.message_id)=(x.tenant_id,x.environment_id,x.message_id)) $$;

CREATE FUNCTION north_star_internal.mail_person_name(t uuid,e uuid,p uuid) RETURNS text
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT a.display_name FROM platform.staff_accounts a WHERE (a.tenant_id,a.environment_id,a.principal_id)=(t,e,p) $$;
-- The owner of the company, in a company that is live: who connects, words, ends.
CREATE FUNCTION north_star_internal.mail_owner(company uuid) RETURNS uuid
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE p uuid := north_star_internal.connection_principal(); BEGIN
  IF company IS NULL OR p IS NULL OR NOT north_star_internal.standing_is_owner(north_star_internal.trusted_tenant_id(),
      north_star_internal.trusted_environment_id(),p) THEN RAISE EXCEPTION 'mail.ownerOnly' USING ERRCODE='42501'; END IF;
  IF NOT north_star_internal.connection_company_live(company) THEN RAISE EXCEPTION 'mail.companyUnknown'; END IF;
  RETURN p; END $$;
-- Who may send this very message now: the right of its own action in the design
-- that is live. A test, and a paper whose record or action is gone: the owner,
-- or nobody could ever say what became of it.
CREATE FUNCTION north_star_internal.mail_may_send(t uuid,e uuid,p uuid,m platform.document_emails) RETURNS boolean
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE live uuid; target jsonb; doc record; BEGIN
  IF north_star_internal.is_not_a_person(t,e,p) THEN RETURN false; END IF;
  IF m.purpose = 'paper' THEN
    SELECT a.release_id INTO live FROM platform.active_release_pointers a WHERE (a.tenant_id,a.environment_id)=(t,e);
    target := north_star_internal.document_email_stored(t,e,live,m.operation_id);
    IF target IS NOT NULL THEN
      SELECT * INTO doc FROM north_star_internal.document_email_document(t,e,target,m.record_id);
      IF doc.company = m.company_id AND NOT doc.archived THEN
        RETURN north_star_internal.time_holds(t,e,p,m.company_id,target->>'permission',target->>'resource',target->'excluded'); END IF; END IF; END IF;
  RETURN north_star_internal.standing_is_owner(t,e,p); END $$;
-- Who may send any paper of this company.
CREATE FUNCTION north_star_internal.mail_may_send_any(t uuid,e uuid,p uuid,company uuid) RETURNS boolean
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE live uuid; one text; target jsonb; BEGIN
  IF north_star_internal.is_not_a_person(t,e,p) THEN RETURN false; END IF;
  SELECT a.release_id INTO live FROM platform.active_release_pointers a WHERE (a.tenant_id,a.environment_id)=(t,e);
  FOR one IN SELECT (x->>'operationId') || y FROM jsonb_array_elements(coalesce(north_star_internal.booking_projection(t,e,live,'operationCatalogPayload')->'documentEmails','[]'::jsonb)) x,
      unnest(ARRAY['.send_email','.send_paper']) y LOOP
    target := north_star_internal.document_email_stored(t,e,live,one);
    IF target IS NOT NULL AND north_star_internal.time_holds(t,e,p,company,target->>'permission',target->>'resource',target->'excluded') THEN RETURN true; END IF; END LOOP;
  RETURN false; END $$;

-- ---------------------------------------------------------------------------
-- A mailbox: filled in, words, a new password, taken over, ended.
-- ---------------------------------------------------------------------------
CREATE FUNCTION north_star_internal.mail_box_locked(company uuid,connection uuid,expected bigint) RETURNS platform.mailboxes
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE b platform.mailboxes; BEGIN
  SELECT * INTO b FROM platform.mailboxes x WHERE (x.tenant_id,x.environment_id,x.company_id,x.connection_id)
    =(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),company,connection) FOR UPDATE;
  IF b.connection_id IS NULL OR b.ended_at IS NOT NULL THEN RAISE EXCEPTION 'mail.mailboxGone'; END IF;
  IF b.revision IS DISTINCT FROM expected THEN RAISE EXCEPTION 'mail.mailboxChanged'; END IF;
  RETURN b; END $$;
CREATE FUNCTION north_star_internal.mail_box_event(b platform.mailboxes,happened text,why text,p uuid) RETURNS void
LANGUAGE sql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
  INSERT INTO platform.mailbox_events (tenant_id,environment_id,company_id,connection_id,revision,what,reason,principal_id)
    VALUES (b.tenant_id,b.environment_id,b.company_id,b.connection_id,b.revision,happened,why,p) $$;
CREATE FUNCTION north_star_internal.mail_connection_status(b platform.mailboxes,next_status text,p uuid) RETURNS void
LANGUAGE sql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
  WITH changed AS (UPDATE platform.connections c SET status = next_status, revision = c.revision + 1,
      enabled_by = CASE WHEN next_status = 'draft' THEN NULL ELSE c.enabled_by END
      WHERE c.connection_id = b.connection_id RETURNING c.*)
  INSERT INTO platform.connections_history(tenant_id,environment_id,company_id,connection_id,revision,status,principal_id)
    SELECT tenant_id,environment_id,company_id,connection_id,revision,status,p FROM changed $$;

-- 0150's rule for a key, inside one transaction with the mailbox: the next version,
-- and the one before it is retired. A person who came meanwhile is refused.
CREATE FUNCTION north_star_internal.mail_box_seal(b platform.mailboxes,at_slot text,sealed_kek text,sealed_nonce bytea,sealed_ciphertext bytea,next_version integer) RETURNS void
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF next_version IS DISTINCT FROM (SELECT coalesce(max(s.version),0)+1 FROM platform.connection_secret_slots s
      WHERE (s.connection_id,s.slot)=(b.connection_id,at_slot)) THEN RAISE EXCEPTION 'mail.mailboxChanged'; END IF;
  UPDATE platform.connection_secret_slots s SET retired_at = clock_timestamp() WHERE (s.connection_id,s.slot)=(b.connection_id,at_slot) AND s.retired_at IS NULL;
  INSERT INTO platform.connection_secret_slots(tenant_id,environment_id,company_id,connection_id,slot,version,kek_id,nonce,ciphertext)
    VALUES (b.tenant_id,b.environment_id,b.company_id,b.connection_id,at_slot,next_version,sealed_kek,sealed_nonce,sealed_ciphertext); END $$;

-- The key goes in as the host sealed it, for exactly this connection, slot and
-- version. A mailbox that never got its passkey makes way; one that did does not.
CREATE FUNCTION platform.mail_box_put(company uuid,connection uuid,said jsonb,sealed_kek text,sealed_nonce bytea,sealed_ciphertext bytea) RETURNS bigint
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  p uuid := north_star_internal.mail_owner(company); b platform.mailboxes; waiting platform.mailboxes; BEGIN
  IF connection IS NULL THEN RAISE EXCEPTION 'mail.input'; END IF;
  SELECT x.* INTO waiting FROM platform.mailboxes x JOIN platform.connections c USING (tenant_id,environment_id,company_id,connection_id)
    WHERE (x.tenant_id,x.environment_id,x.company_id)=(t,e,company) AND x.ended_at IS NULL AND c.status = 'draft'
      AND NOT EXISTS (SELECT FROM platform.mailbox_events v WHERE v.connection_id = x.connection_id AND v.what = 'connected') FOR UPDATE OF x;
  IF waiting.connection_id IS NOT NULL THEN PERFORM platform.mail_box_end(company,waiting.connection_id,waiting.revision); END IF;
  <<add>> BEGIN
    INSERT INTO platform.connections(tenant_id,environment_id,company_id,connection_id,connector_id,contract_version,created_by)
      VALUES (t,e,company,connection,'mail-server',1,p);
    INSERT INTO platform.mailboxes(tenant_id,environment_id,company_id,connection_id,sender,address,sender_name,signature,answers_to,day_limit,host,port,user_name,connected_by)
      VALUES (t,e,company,connection,'mailServer',said->>'address',said->>'name',said->>'signature',said->>'answersTo',
        coalesce((said->>'dayLimit')::integer,200),said->>'host',(said->>'port')::integer,said->>'user',p) RETURNING * INTO b;
  EXCEPTION WHEN unique_violation THEN RAISE EXCEPTION 'mail.mailboxThere';
    WHEN check_violation OR not_null_violation OR invalid_text_representation THEN RAISE EXCEPTION 'mail.input'; END;
  INSERT INTO platform.connections_history(tenant_id,environment_id,company_id,connection_id,revision,status,principal_id)
    VALUES (t,e,company,connection,1,'draft',p);
  PERFORM north_star_internal.mail_box_seal(b,'password',sealed_kek,sealed_nonce,sealed_ciphertext,1);
  PERFORM north_star_internal.mail_box_event(b,'filledIn',NULL,p);
  RETURN b.revision; END $$;

-- Another host, user or address is another mailbox, with a passkey of its own.
-- The same one gets a new password by the owner's press, and goes on.
CREATE FUNCTION platform.mail_box_password(company uuid,connection uuid,expected bigint,next_version integer,sealed_kek text,sealed_nonce bytea,sealed_ciphertext bytea) RETURNS bigint
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE p uuid := north_star_internal.mail_owner(company); b platform.mailboxes; BEGIN
  b := north_star_internal.mail_box_locked(company,connection,expected);
  PERFORM north_star_internal.mail_box_seal(b,'password',sealed_kek,sealed_nonce,sealed_ciphertext,next_version);
  -- Whose person left waits for the next one, not for a password.
  UPDATE platform.mailboxes x SET revision = x.revision+1, paused = CASE WHEN x.paused = 'personLeft' THEN x.paused END,
      paused_at = CASE WHEN x.paused = 'personLeft' THEN x.paused_at END
    WHERE x.connection_id = connection RETURNING * INTO b;
  PERFORM north_star_internal.mail_box_event(b,'password',NULL,p);
  RETURN b.revision; END $$;

-- A mailbox at Outlook names its address by what Microsoft says of the account,
-- which does not prove from where its emails come. So a test goes first, and the
-- owner says which sender stands on it, before any paper does.
CREATE FUNCTION north_star_internal.mail_sender_seen(b platform.mailboxes) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT b.sender <> 'outlook' OR EXISTS (SELECT FROM platform.mailbox_events v WHERE v.connection_id = b.connection_id AND v.what = 'senderSeen') $$;

-- What the owner says of it: its words, or the sender they saw on a test.
CREATE FUNCTION platform.mail_box_words(company uuid,connection uuid,expected bigint,said jsonb) RETURNS bigint
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE p uuid := north_star_internal.mail_owner(company); b platform.mailboxes; BEGIN
  b := north_star_internal.mail_box_locked(company,connection,expected);
  IF said ? 'senderSeen' THEN
    IF north_star_internal.mail_sender_seen(b) THEN RAISE EXCEPTION 'mail.mailboxChanged'; END IF;
    IF NOT EXISTS (SELECT FROM platform.document_email_mailboxes x JOIN platform.document_emails m USING (tenant_id,environment_id,message_id)
        WHERE x.connection_id = connection AND m.purpose = 'test'
          AND north_star_internal.document_email_state(m.tenant_id,m.environment_id,m.message_id) = 'sent') THEN RAISE EXCEPTION 'mail.testFirst'; END IF;
    IF lower(said->>'senderSeen') IS DISTINCT FROM lower(b.address) THEN RAISE EXCEPTION 'mail.senderOther'; END IF;
    UPDATE platform.mailboxes x SET revision = x.revision+1 WHERE x.connection_id = connection RETURNING * INTO b;
    PERFORM north_star_internal.mail_box_event(b,'senderSeen',NULL,p);
    RETURN b.revision; END IF;
  <<words>> BEGIN
    UPDATE platform.mailboxes x SET revision = x.revision+1, sender_name = said->>'name', signature = said->>'signature',
        answers_to = said->>'answersTo', day_limit = (said->>'dayLimit')::integer
      WHERE x.connection_id = connection RETURNING * INTO b;
  EXCEPTION WHEN check_violation OR not_null_violation OR invalid_text_representation THEN RAISE EXCEPTION 'mail.input'; END;
  PERFORM north_star_internal.mail_box_event(b,'words',NULL,p);
  RETURN b.revision; END $$;

-- It ends here: its key is retired and what waits is stopped by name. One that is
-- being handed over just now may still be answered for.
CREATE FUNCTION platform.mail_box_end(company uuid,connection uuid,expected bigint) RETURNS bigint
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE p uuid := north_star_internal.mail_owner(company); b platform.mailboxes; one record; BEGIN
  -- In the order every pass takes them: what waits first, the mailbox after it.
  FOR one IN SELECT q.message_id,(SELECT v FROM platform.document_email_events v WHERE (v.tenant_id,v.environment_id,v.message_id)
        =(q.tenant_id,q.environment_id,q.message_id) ORDER BY v.event_no DESC LIMIT 1) AS last
      FROM platform.document_email_queue q JOIN platform.document_email_mailboxes x USING (tenant_id,environment_id,message_id)
      WHERE (x.tenant_id,x.environment_id,x.company_id,x.connection_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),company,connection)
        AND q.due_at < 'infinity' ORDER BY q.message_id FOR UPDATE OF q LOOP
    CONTINUE WHEN (one.last).state = 'handing';
    PERFORM north_star_internal.document_email_close(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),
      one.message_id,'stopped','mailboxEnded',NULL); END LOOP;
  b := north_star_internal.mail_box_locked(company,connection,expected);
  UPDATE platform.connection_secret_slots s SET retired_at = clock_timestamp() WHERE s.connection_id = connection AND s.retired_at IS NULL;
  PERFORM north_star_internal.mail_connection_status(b,'revoked',p);
  UPDATE platform.mailboxes x SET revision = x.revision+1, ended_at = clock_timestamp() WHERE x.connection_id = connection RETURNING * INTO b;
  PERFORM north_star_internal.mail_box_event(b,'ended',NULL,p);
  RETURN b.revision; END $$;

-- Its person is no longer here: it becomes the owner's who presses, and waits for
-- THEIR passkey. What waits goes on after that, inside its 24 hours.
CREATE FUNCTION platform.mail_box_take_over(company uuid,connection uuid,expected bigint) RETURNS bigint
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE p uuid := north_star_internal.mail_owner(company); b platform.mailboxes; BEGIN
  b := north_star_internal.mail_box_locked(company,connection,expected);
  IF north_star_internal.standing_is_owner(b.tenant_id,b.environment_id,b.connected_by) THEN RAISE EXCEPTION 'mail.personThere'; END IF;
  PERFORM north_star_internal.mail_connection_status(b,'draft',p);
  UPDATE platform.mailboxes x SET revision = x.revision+1, connected_by = p,
      paused = CASE WHEN x.paused <> 'personLeft' THEN x.paused END, paused_at = CASE WHEN x.paused <> 'personLeft' THEN x.paused_at END
    WHERE x.connection_id = connection RETURNING * INTO b;
  PERFORM north_star_internal.mail_box_event(b,'takenOver',NULL,p);
  RETURN b.revision; END $$;

-- To the mailbox's own address with fixed words, so it reaches nobody else and
-- needs no passkey of its own. It goes through the one outbox and counts.
CREATE FUNCTION platform.mail_box_test(company uuid,connection uuid,expected bigint,message uuid) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  p uuid := north_star_internal.mail_owner(company); b platform.mailboxes; BEGIN
  -- The same press again finds it there.
  IF EXISTS (SELECT FROM platform.document_emails m WHERE (m.tenant_id,m.environment_id,m.message_id)=(t,e,message) AND m.approved_by = p AND m.purpose = 'test') THEN RETURN; END IF;
  b := north_star_internal.mail_box_locked(company,connection,expected);
  PERFORM north_star_internal.mail_box_ready(b);
  INSERT INTO platform.document_emails (tenant_id,environment_id,message_id,purpose,company_id,to_address,subject,words,sender,earlier_gone,marks_sent,
      principal_id,approved_by,approved_by_name,approved_on,own_day)
    VALUES (t,e,message,'test',company,b.address,'Test from 2rain','This is a test. Your company sends its papers from this mailbox.',b.sender,0,false,
      p,p,north_star_internal.mail_person_name(t,e,p),north_star_internal.mail_today(t,e,company),north_star_internal.open_item_send_today(t,e,company) IS NOT NULL);
  PERFORM north_star_internal.document_email_from(b,message);
  INSERT INTO platform.document_email_queue VALUES (t,e,message,clock_timestamp()); END $$;

-- ---------------------------------------------------------------------------
-- The passkey that connects it: 0150's decision, for this kind too. The general
-- functions keep their bodies; a mailbox is asked apart.
-- ---------------------------------------------------------------------------
ALTER FUNCTION north_star_internal.connection_staff_authority(uuid,uuid,uuid,uuid,text,text,uuid[]) RENAME TO connection_staff_authority_general;
ALTER FUNCTION north_star_internal.connection_staff_terms(uuid,uuid,uuid,uuid,text,text,uuid) RENAME TO connection_staff_terms_general;
ALTER FUNCTION north_star_internal.connection_consume(platform.staff_decision_proofs,jsonb) RENAME TO connection_consume_general;
CREATE FUNCTION north_star_internal.connection_staff_authority(t uuid,e uuid,p uuid,c uuid,kind text,answer text,ids uuid[]) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT CASE WHEN EXISTS (SELECT FROM platform.connections x JOIN north_star_internal.connection_key_logins() k USING (connector_id)
      WHERE (x.tenant_id,x.environment_id,x.company_id)=(t,e,c) AND x.connection_id = ANY(ids))
    THEN coalesce(north_star_internal.standing_is_owner(t,e,p),false)
    ELSE north_star_internal.connection_staff_authority_general(t,e,p,c,kind,answer,ids) END $$;
CREATE FUNCTION north_star_internal.connection_staff_terms(t uuid,e uuid,p uuid,c uuid,kind text,answer text,target uuid) RETURNS jsonb
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE facts jsonb := north_star_internal.connection_staff_terms_general(t,e,p,c,kind,answer,target); b platform.mailboxes; BEGIN
  IF facts IS NULL OR NOT EXISTS (SELECT FROM north_star_internal.connection_key_logins() k WHERE k.connector_id = facts->>'connector') THEN RETURN facts; END IF;
  SELECT * INTO b FROM platform.mailboxes x WHERE (x.tenant_id,x.environment_id,x.company_id,x.connection_id)=(t,e,c,target) AND x.ended_at IS NULL;
  -- The person who filled it in or took it over signs it, and nobody for them.
  IF b.connection_id IS NULL OR b.connected_by IS DISTINCT FROM p THEN RETURN NULL; END IF;
  RETURN facts || jsonb_strip_nulls(jsonb_build_object('label','Send this company’s papers from '||b.address||coalesce(' through '||b.host||', port '||b.port,''),
    'address',b.address,'host',b.host,'port',b.port,'user',b.user_name,'name',b.sender_name,'answersTo',b.answers_to,'mailbox',b.revision)); END $$;
CREATE FUNCTION north_star_internal.connection_consume(proof platform.staff_decision_proofs, facts jsonb) RETURNS text
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE did text := north_star_internal.connection_consume_general(proof,facts); b platform.mailboxes; BEGIN
  UPDATE platform.mailboxes x SET revision = x.revision+1 WHERE (x.tenant_id,x.environment_id,x.company_id,x.connection_id)
    =(proof.tenant_id,proof.environment_id,proof.company_id,proof.target_ids[1]) RETURNING * INTO b;
  IF b.connection_id IS NOT NULL THEN PERFORM north_star_internal.mail_box_event(b,'connected',NULL,proof.principal_id); END IF;
  RETURN did; END $$;

-- ---------------------------------------------------------------------------
-- The yes: 0284's writer (0379) as it stands, and then from which mailbox.
-- ---------------------------------------------------------------------------
-- The mailbox a company sends from. One that got its passkey once and waits for
-- another is still that mailbox: nothing goes by the stand-in meanwhile.
CREATE FUNCTION north_star_internal.mail_box_sends(t uuid,e uuid,company uuid) RETURNS platform.mailboxes
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT b FROM platform.mailboxes b WHERE (b.tenant_id,b.environment_id,b.company_id)=(t,e,company) AND b.ended_at IS NULL
    AND EXISTS (SELECT FROM platform.mailbox_events v WHERE v.connection_id = b.connection_id AND v.what = 'connected') $$;
-- Whether it can take one more today, in the words of a refusal.
CREATE FUNCTION north_star_internal.mail_box_ready(b platform.mailboxes) RETURNS void
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF b.paused IS NOT NULL OR NOT EXISTS (SELECT FROM platform.connections c WHERE c.connection_id = b.connection_id AND c.status = 'active') THEN
    RAISE EXCEPTION 'openItem.emailMailboxPaused'; END IF;
  IF north_star_internal.mail_handed_today(b) + north_star_internal.mail_waiting(b) >= b.day_limit THEN RAISE EXCEPTION 'openItem.emailDayLimit'; END IF; END $$;
CREATE FUNCTION north_star_internal.document_email_from(b platform.mailboxes,message uuid) RETURNS void
LANGUAGE sql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
  INSERT INTO platform.document_email_mailboxes VALUES (b.tenant_id,b.environment_id,message,b.company_id,b.connection_id,b.address,b.sender_name,b.signature,b.answers_to,
    left(encode(sha256(uuid_send(gen_random_uuid()) || uuid_send(gen_random_uuid())),'hex'),32)) $$;

ALTER FUNCTION platform.document_email_apply(uuid,uuid,jsonb) RENAME TO document_email_write;
ALTER FUNCTION platform.document_email_write(uuid,uuid,jsonb) SET SCHEMA north_star_internal;
REVOKE ALL ON FUNCTION north_star_internal.document_email_write(uuid,uuid,jsonb) FROM PUBLIC, north_star_runtime;
CREATE FUNCTION platform.document_email_apply(grant_key uuid,record uuid,said jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  done jsonb := north_star_internal.document_email_write(grant_key,record,said); m platform.document_emails; b platform.mailboxes; read jsonb; BEGIN
  SELECT * INTO STRICT m FROM platform.document_emails x WHERE (x.tenant_id,x.environment_id,x.message_id)=(t,e,(done->>'messageId')::uuid);
  IF north_star_internal.mail_stopped(t,e,m.company_id,m.to_address) THEN RAISE EXCEPTION 'openItem.emailStopped'; END IF;
  SELECT g.input->'arguments'->'mailbox' INTO read FROM platform.open_item_approval_grants g WHERE (g.tenant_id,g.environment_id,g.grant_id)=(t,e,grant_key);
  b := north_star_internal.mail_box_sends(t,e,m.company_id);
  -- The mailbox, its name, its signature and its limit, as the person read them.
  IF (b.connection_id::text,b.revision::text,coalesce(b.sender,m.sender)) IS DISTINCT FROM (read->>'connectionId',read->>'revision',m.sender) THEN
    RAISE EXCEPTION 'openItem.emailMailboxChanged'; END IF;
  IF b.connection_id IS NOT NULL THEN
    PERFORM north_star_internal.mail_box_ready(b);
    PERFORM north_star_internal.document_email_from(b,m.message_id); END IF;
  RETURN done; END $$;

-- What the passkey signs, with the mailbox and the words as they will go.
ALTER FUNCTION north_star_internal.document_email_terms(uuid,uuid,uuid,uuid,text,text,uuid) RENAME TO document_email_terms_said;
CREATE FUNCTION north_star_internal.document_email_terms(t uuid,e uuid,p uuid,company uuid,kind text,answer text,target uuid) RETURNS jsonb
LANGUAGE sql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
  SELECT facts || coalesce((SELECT jsonb_strip_nulls(jsonb_build_object('from',coalesce(x.sender_name||' <'||x.from_address||'>',x.from_address),
        'answersTo',x.answers_to,'words',(facts->>'words')||coalesce(E'\n\n'||x.signature,'')))
      FROM platform.document_email_mailboxes x WHERE (x.tenant_id,x.environment_id,x.message_id)=(t,e,target)),'{}'::jsonb)
    FROM north_star_internal.document_email_terms_said(t,e,p,company,kind,answer,target) facts $$;

-- ---------------------------------------------------------------------------
-- Handing over.
-- ---------------------------------------------------------------------------
-- Ends a message, or writes that nobody knows; it is not looked at again.
CREATE FUNCTION north_star_internal.document_email_close(t uuid,e uuid,message uuid,next_state text,why text,person uuid) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE last platform.document_email_events; BEGIN
  SELECT * INTO last FROM platform.document_email_events v WHERE (v.tenant_id,v.environment_id,v.message_id)=(t,e,message) ORDER BY v.event_no DESC LIMIT 1;
  INSERT INTO platform.document_email_events (tenant_id,environment_id,message_id,event_no,attempt,state,reason,said_by,said_by_name)
    VALUES (t,e,message,coalesce(last.event_no,0)+1,CASE last.state WHEN 'later' THEN last.attempt+1 ELSE coalesce(last.attempt,1) END,next_state,why,
      person,north_star_internal.mail_person_name(t,e,person));
  UPDATE platform.document_email_queue q SET due_at = 'infinity' WHERE (q.tenant_id,q.environment_id,q.message_id)=(t,e,message);
  RETURN jsonb_build_object('messageId',message,'state',next_state,'reason',why); END $$;

-- 0379's comparison, whole: why this message may not go now; null: it may.
CREATE FUNCTION north_star_internal.document_email_compared(t uuid,e uuid,m platform.document_emails) RETURNS text
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE live uuid; target jsonb; doc record; party record; standing record; blob platform.document_blobs;
  why text; before text := coalesce(current_setting('north_star.principal_id',true),''); BEGIN
  IF m.purpose = 'test' THEN RETURN NULL; END IF;
  -- The release that is live now, held until this commit: a rollback waits.
  SELECT p.release_id INTO live FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id)=(t,e) FOR SHARE;
  target := north_star_internal.document_email_stored(t,e,live,m.operation_id);
  IF north_star_internal.email_needs_signature() AND NOT EXISTS (SELECT FROM platform.document_email_signatures s
      WHERE (s.tenant_id,s.environment_id,s.message_id)=(t,e,m.message_id)) THEN RETURN 'notSigned'; END IF;
  IF target IS NULL THEN RETURN 'notOffered'; END IF;
  SELECT * INTO doc FROM north_star_internal.document_email_document(t,e,target,m.record_id);
  SELECT * INTO party FROM north_star_internal.document_email_customer(t,e,target,doc.customer,m.company_id);
  SELECT * INTO standing FROM north_star_internal.document_standing_send(t,e,m.entity_id,m.record_id);
  SELECT * INTO blob FROM platform.document_blobs b
    WHERE (b.tenant_id,b.environment_id,b.owner_scope,b.digest)=(t,e,m.company_id::text,m.digest);
  why := CASE
    WHEN doc.company IS DISTINCT FROM m.company_id OR doc.archived THEN 'documentArchived'
    WHEN doc.state = 'replaced' THEN 'statementReplaced'
    -- Words that name what is still to pay are untrue once it was paid,
    -- credited or part paid, in a reminder and in any other email.
    WHEN m.owed IS NOT NULL AND doc.owed IS DISTINCT FROM m.owed THEN 'amountChanged'
    WHEN NOT target->'email'->'stateIds' ? coalesce(doc.state,'') THEN 'documentStage'
    -- An earlier one went after this page was read, or may have gone.
    WHEN north_star_internal.document_emails_gone(t,e,m.entity_id,m.record_id) > m.earlier_gone THEN 'earlierWent'
    -- Somebody recorded that it went another way after this yes.
    WHEN standing.recorded_at > m.approved_at THEN 'markedSent'
    WHEN NOT (target->'email'->>'issued')::boolean AND doc.revision <> m.record_revision THEN 'documentChanged'
    WHEN doc.customer IS DISTINCT FROM m.counterparty_id OR NOT party.found THEN 'customerChanged'
    WHEN m.to_field_id IS NOT NULL AND (target->'email'->>'addressFieldId' IS DISTINCT FROM m.to_field_id
      OR party.address IS DISTINCT FROM m.to_address) THEN 'addressChanged'
    WHEN NOT north_star_internal.time_holds(t,e,m.principal_id,m.company_id,target->>'permission',target->>'resource',target->'excluded') THEN 'notPermitted'
    WHEN blob.digest IS NULL THEN 'fileMissing' END;
  -- A type without an Issue can still change, line by line: its file is
  -- compared with every row it was made from, as the person who said yes.
  IF why IS NULL AND NOT (target->'email' ? 'statementSurfaceId') THEN
    PERFORM set_config('north_star.principal_id',m.principal_id::text,true);
    -- ROLE-SEND-1: what the person's roles hide by now, and by the tick the
    -- right to open this very paper.
    IF (SELECT platform.paper_kept_from_roles(v.generated_source,m.company_id::text,m.entity_id,m.record_id)
          OR (target ? 'byRole' AND NOT platform.document_paper_by_tick(v.generated_source,v.release_id,m.company_id::text,m.entity_id,m.record_id,false))
        FROM platform.document_versions v WHERE (v.tenant_id,v.environment_id,v.version_id)=(t,e,m.version_id)) IS DISTINCT FROM false THEN
      why := 'notPermitted'; END IF;
    PERFORM set_config('north_star.principal_id',before,true); END IF;
  IF why IS NULL AND NOT (target->'email'->>'issued')::boolean THEN
    PERFORM set_config('north_star.principal_id',m.principal_id::text,true);
    IF (SELECT CASE WHEN target ? 'byRole' THEN platform.document_paper_by_tick(v.generated_source,v.release_id,m.company_id::text,m.entity_id,m.record_id,true)
          ELSE platform.document_generated_allowed(v.generated_source,v.release_id,m.company_id::text,m.entity_id,m.record_id,true) END
        FROM platform.document_versions v WHERE (v.tenant_id,v.environment_id,v.version_id)=(t,e,m.version_id)) IS DISTINCT FROM true THEN
      why := 'documentChanged'; END IF;
    PERFORM set_config('north_star.principal_id',before,true); END IF;
  RETURN why; END $$;

-- One step on one message of the trusted scope, its queue row locked by the
-- caller. What is overdue is closed FIRST, whatever its mailbox is by now; only a
-- new attempt asks for a mailbox that is live.
DROP FUNCTION north_star_internal.document_email_hand_over(uuid,uuid,uuid,text,integer);
CREATE FUNCTION north_star_internal.document_email_hand_over(t uuid,e uuid,due uuid,answer_seconds integer) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE m platform.document_emails; last platform.document_email_events; x platform.document_email_mailboxes; b platform.mailboxes;
  blob platform.document_blobs; why text; holder uuid := gen_random_uuid(); number integer; handed jsonb := '{}'; BEGIN
  SELECT * INTO STRICT m FROM platform.document_emails o WHERE (o.tenant_id,o.environment_id,o.message_id)=(t,e,due) FOR UPDATE;
  SELECT * INTO last FROM platform.document_email_events v WHERE (v.tenant_id,v.environment_id,v.message_id)=(t,e,due) ORDER BY v.event_no DESC LIMIT 1;
  IF last.state = 'handing' THEN RETURN north_star_internal.document_email_close(t,e,due,'unknown','interrupted',NULL); END IF;
  SELECT * INTO x FROM platform.document_email_mailboxes o WHERE (o.tenant_id,o.environment_id,o.message_id)=(t,e,due);
  IF x.message_id IS NOT NULL THEN
    SELECT * INTO b FROM platform.mailboxes o WHERE o.connection_id = x.connection_id;
    IF b.ended_at IS NOT NULL THEN RETURN north_star_internal.document_email_close(t,e,due,'stopped','mailboxEnded',NULL); END IF;
    IF north_star_internal.mail_until(m) <= clock_timestamp() THEN RETURN north_star_internal.document_email_close(t,e,due,'notSent','triedForADay',NULL); END IF; END IF;
  why := CASE WHEN m.purpose = 'paper' AND north_star_internal.mail_stopped(t,e,m.company_id,m.to_address) THEN 'addressStopped'
    ELSE north_star_internal.document_email_compared(t,e,m) END;
  IF why IS NOT NULL THEN RETURN north_star_internal.document_email_close(t,e,due,'stopped',why,NULL); END IF;
  number := coalesce(last.attempt,0)+1;
  IF x.message_id IS NOT NULL THEN
    -- After the document, as the yes takes them.
    SELECT * INTO b FROM platform.mailboxes o WHERE o.connection_id = x.connection_id FOR UPDATE;
    IF b.ended_at IS NULL AND b.paused IS NULL AND NOT north_star_internal.standing_is_owner(t,e,b.connected_by) THEN
      UPDATE platform.mailboxes o SET revision = o.revision+1, paused = 'personLeft', paused_at = clock_timestamp()
        WHERE o.connection_id = b.connection_id RETURNING * INTO b;
      PERFORM north_star_internal.mail_box_event(b,'paused','personLeft',NULL); END IF;
    IF b.ended_at IS NOT NULL OR b.paused IS NOT NULL OR NOT EXISTS (SELECT FROM platform.connections c WHERE c.connection_id = b.connection_id AND c.status = 'active')
       OR (number = 1 AND north_star_internal.mail_handed_today(b) >= b.day_limit) THEN
      RETURN jsonb_build_object('messageId',due,'state','waits','reason',coalesce(b.paused,'mailboxWaits')); END IF;
    IF number = 1 THEN
      INSERT INTO platform.mailbox_days VALUES (t,e,b.company_id,b.connection_id,north_star_internal.mail_today(t,e,b.company_id),1)
        ON CONFLICT (connection_id,day) DO UPDATE SET handed = mailbox_days.handed + 1; END IF;
    handed := jsonb_build_object('attempt',number,'connectionId',b.connection_id,'mailbox',b.revision,'sender',b.sender,'host',b.host,'port',b.port,'user',b.user_name,
      'from',x.from_address,'name',x.sender_name,'answersTo',x.answers_to,'lineId',x.line_id); END IF;
  SELECT * INTO blob FROM platform.document_blobs o WHERE (o.tenant_id,o.environment_id,o.owner_scope,o.digest)=(t,e,m.company_id::text,m.digest);
  INSERT INTO platform.document_email_events (tenant_id,environment_id,message_id,event_no,attempt,state,answer_by,ticket)
    VALUES (t,e,due,coalesce(last.event_no,0)+1,number,'handing',clock_timestamp() + make_interval(secs => answer_seconds),holder);
  UPDATE platform.document_email_queue q SET due_at = clock_timestamp() + make_interval(secs => answer_seconds)
    WHERE (q.tenant_id,q.environment_id,q.message_id)=(t,e,due);
  RETURN handed || jsonb_build_object('messageId',due,'state','handing','ticket',holder,'companyId',m.company_id,'to',m.to_address,'subject',m.subject,
    'words',m.words||coalesce(E'\n\n'||x.signature,''),'fileName',m.file_name,'contentType',blob.content_type,'digest',m.digest,
    'bytes',translate(encode(blob.bytes,'base64'),E'\n','')); END $$;

-- Until when a message is tried: a day from the yes that let it go.
CREATE FUNCTION north_star_internal.mail_until(m platform.document_emails) RETURNS timestamptz
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce((SELECT s.signed_at FROM platform.document_email_signatures s
    WHERE (s.tenant_id,s.environment_id,s.message_id)=(m.tenant_id,m.environment_id,m.message_id)),m.approved_at) + interval '24 hours' $$;

-- 0284's step for the stand-in, which takes only messages without a mailbox that
-- were read with ITS name. One of another sender is not there: it is never ended
-- because this one asked.
CREATE OR REPLACE FUNCTION platform.document_email_next(with_sender text,answer_seconds integer) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); due uuid; BEGIN
  IF answer_seconds IS NULL OR answer_seconds NOT BETWEEN 1 AND 3600 THEN RAISE EXCEPTION 'email.answerSeconds'; END IF;
  SELECT q.message_id INTO due FROM platform.document_email_queue q JOIN platform.document_emails m USING (tenant_id,environment_id,message_id)
    WHERE (q.tenant_id,q.environment_id)=(t,e) AND q.due_at <= clock_timestamp()
      AND m.sender = with_sender
      AND NOT EXISTS (SELECT FROM platform.document_email_mailboxes x WHERE (x.tenant_id,x.environment_id,x.message_id)=(t,e,q.message_id))
    ORDER BY q.due_at,q.message_id LIMIT 1 FOR UPDATE OF q SKIP LOCKED;
  IF due IS NULL THEN RETURN NULL; END IF;
  RETURN north_star_internal.document_email_step(t,e,due,answer_seconds); END $$;
-- Where a step raises an error nothing of it stands, and it is looked at again in
-- five minutes: the others go on.
CREATE FUNCTION north_star_internal.document_email_step(t uuid,e uuid,due uuid,answer_seconds integer) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  RETURN north_star_internal.document_email_hand_over(t,e,due,answer_seconds);
EXCEPTION WHEN OTHERS THEN
  UPDATE platform.document_email_queue q SET due_at = clock_timestamp() + interval '5 minutes' WHERE (q.tenant_id,q.environment_id,q.message_id)=(t,e,due);
  -- The code alone: a message may quote a value.
  RETURN jsonb_build_object('messageId',due,'state','failed','reason',SQLSTATE); END $$;

-- Whether a pass has something to do with this message now: close it, or begin
-- an attempt where its mailbox can take one.
CREATE FUNCTION north_star_internal.mail_has_work(x platform.document_email_mailboxes) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT b.ended_at IS NOT NULL OR v.state = 'handing' OR north_star_internal.mail_until(m) <= clock_timestamp()
      OR (b.paused IS NULL AND c.status = 'active' AND (v.state IS NOT NULL OR north_star_internal.mail_handed_today(b) < b.day_limit))
    FROM platform.document_emails m
    JOIN platform.mailboxes b ON b.connection_id = x.connection_id
    JOIN platform.connections c ON c.connection_id = x.connection_id
    LEFT JOIN LATERAL (SELECT o.state FROM platform.document_email_events o
      WHERE (o.tenant_id,o.environment_id,o.message_id)=(x.tenant_id,x.environment_id,x.message_id) ORDER BY o.event_no DESC LIMIT 1) v ON true
    WHERE (m.tenant_id,m.environment_id,m.message_id)=(x.tenant_id,x.environment_id,x.message_id) $$;

-- Every mailbox with something due, of any customer, also one that is paused or
-- ended: what is overdue there has to be closed. IDs and nothing else.
CREATE FUNCTION platform.mail_due() RETURNS TABLE (tenant_id uuid,environment_id uuid,company_id uuid,connection_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT DISTINCT x.tenant_id,x.environment_id,x.company_id,x.connection_id
    FROM platform.document_email_queue q JOIN platform.document_email_mailboxes x USING (tenant_id,environment_id,message_id)
    WHERE q.due_at <= clock_timestamp() AND north_star_internal.mail_has_work(x) ORDER BY 4 LIMIT 1000 $$;

-- The mail worker's step on one mailbox; null: nothing is due there.
CREATE FUNCTION platform.mail_next(connection uuid,answer_seconds integer) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); due uuid; BEGIN
  IF answer_seconds IS NULL OR answer_seconds NOT BETWEEN 1 AND 3600 THEN RAISE EXCEPTION 'email.answerSeconds'; END IF;
  SELECT q.message_id INTO due FROM platform.document_email_queue q JOIN platform.document_email_mailboxes x USING (tenant_id,environment_id,message_id)
    WHERE (x.tenant_id,x.environment_id,x.connection_id)=(t,e,connection) AND q.due_at <= clock_timestamp() AND north_star_internal.mail_has_work(x)
    ORDER BY q.due_at,q.message_id LIMIT 1 FOR UPDATE OF q SKIP LOCKED;
  IF due IS NULL THEN RETURN NULL; END IF;
  RETURN north_star_internal.document_email_step(t,e,due,answer_seconds); END $$;

-- ---------------------------------------------------------------------------
-- What became of it.
-- ---------------------------------------------------------------------------
-- An email that went makes the document "sent": MARK-SENT-1's row (0243), under
-- its own key, in the name of who said yes, unless a send already stands. Also
-- when the document was voided meanwhile: the mail has gone.
CREATE FUNCTION north_star_internal.document_email_mark(t uuid,e uuid,m platform.document_emails) RETURNS void
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE live uuid; target jsonb; last_no integer; today date; company_day date; BEGIN
  IF NOT m.marks_sent THEN RETURN; END IF;
  -- Behind the same lock as "Mark as sent", where the live release still has
  -- the type; without it nobody can mark it either.
  SELECT p.release_id INTO live FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id)=(t,e);
  target := north_star_internal.document_email_stored(t,e,live,m.operation_id);
  IF target IS NOT NULL THEN PERFORM FROM north_star_internal.document_email_document(t,e,target,m.record_id); END IF;
  IF (SELECT x.send_no FROM north_star_internal.document_standing_send(t,e,m.entity_id,m.record_id) x) > 0 THEN RETURN; END IF;
  SELECT max(s.send_no) INTO last_no FROM platform.open_item_sends s
    WHERE (s.tenant_id,s.environment_id,s.entity_id,s.record_id)=(t,e,m.entity_id,m.record_id);
  company_day := north_star_internal.open_item_send_today(t,e,m.company_id);
  today := coalesce(company_day,(clock_timestamp() AT TIME ZONE 'UTC')::date);
  INSERT INTO platform.open_item_sends
    (tenant_id,environment_id,entity_id,record_id,send_no,company_id,sent_on,way,sent_to,recorded_by,recorded_by_name,recorded_on,own_day,invocation_id)
    VALUES (t,e,m.entity_id,m.record_id,coalesce(last_no,0)+1,m.company_id,today,
      'email',m.to_address,m.approved_by,m.approved_by_name,today,company_day IS NOT NULL,m.invocation_id); END $$;

-- The answer of the holder of ONE attempt, once. "Later" only while that attempt
-- is being handed over: after "unknown" a person may have settled it, and then
-- nothing goes by itself. "Sent" and "not sent" also late, beside their word.
CREATE FUNCTION north_star_internal.document_email_answered(t uuid,e uuid,message uuid,holder uuid,answered text,why text,service_reference text,wait_seconds integer) RETURNS boolean
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE m platform.document_emails; mine platform.document_email_events; last platform.document_email_events; BEGIN
  PERFORM FROM platform.document_email_queue q WHERE (q.tenant_id,q.environment_id,q.message_id)=(t,e,message) FOR UPDATE;
  SELECT * INTO m FROM platform.document_emails x WHERE (x.tenant_id,x.environment_id,x.message_id)=(t,e,message) FOR UPDATE;
  SELECT * INTO mine FROM platform.document_email_events v WHERE (v.tenant_id,v.environment_id,v.message_id,v.ticket)=(t,e,message,holder);
  IF mine.message_id IS NULL THEN RETURN false; END IF;
  SELECT * INTO last FROM platform.document_email_events v
    WHERE (v.tenant_id,v.environment_id,v.message_id)=(t,e,message) ORDER BY v.event_no DESC LIMIT 1;
  IF last.attempt <> mine.attempt OR NOT (CASE answered WHEN 'later' THEN last.state = 'handing'
      ELSE last.state IN ('handing','unknown','saidSent','saidNotSent') END) THEN RETURN false; END IF;
  INSERT INTO platform.document_email_events (tenant_id,environment_id,message_id,event_no,attempt,state,reason,reference)
    VALUES (t,e,message,last.event_no+1,mine.attempt,answered,why,service_reference);
  UPDATE platform.document_email_queue q SET due_at = CASE WHEN answered <> 'later' THEN 'infinity'
      ELSE least(north_star_internal.mail_until(m),clock_timestamp() + greatest(make_interval(secs => coalesce(wait_seconds,0)),
        CASE mine.attempt WHEN 1 THEN interval '1 minute' WHEN 2 THEN interval '5 minutes' WHEN 3 THEN interval '30 minutes' ELSE interval '2 hours' END)) END
    WHERE (q.tenant_id,q.environment_id,q.message_id)=(t,e,message);
  IF answered = 'sent' THEN PERFORM north_star_internal.document_email_mark(t,e,m); END IF;
  RETURN true; END $$;
-- 0284's, for the stand-in: it hands nothing over a second time.
CREATE OR REPLACE FUNCTION platform.document_email_answer(message uuid,holder uuid,answered text,why text,service_reference text) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); BEGIN
  IF answered IS NULL OR answered NOT IN ('sent','notSent') THEN RAISE EXCEPTION 'email.answer'; END IF;
  IF EXISTS (SELECT FROM platform.document_email_mailboxes x WHERE (x.tenant_id,x.environment_id,x.message_id)=(t,e,message)) THEN RETURN false; END IF;
  RETURN north_star_internal.document_email_answered(t,e,message,holder,answered,why,service_reference,NULL); END $$;

-- The mail worker's: `also` says what else the service told surely. `stop`: this
-- very receiver is not there; only the receiver of OUR message, never an address
-- the service names. `pause`: the mailbox itself needs its person, unless they
-- changed it since the attempt began.
CREATE FUNCTION platform.mail_answer(message uuid,holder uuid,answered text,why text,service_reference text,also jsonb) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  x platform.document_email_mailboxes; b platform.mailboxes; m platform.document_emails; BEGIN
  IF answered IS NULL OR answered NOT IN ('sent','notSent','later') THEN RAISE EXCEPTION 'email.answer'; END IF;
  SELECT * INTO x FROM platform.document_email_mailboxes o WHERE (o.tenant_id,o.environment_id,o.message_id)=(t,e,message);
  IF x.message_id IS NULL OR NOT north_star_internal.document_email_answered(t,e,message,holder,answered,why,service_reference,(also->>'wait')::integer) THEN RETURN false; END IF;
  SELECT * INTO m FROM platform.document_emails o WHERE (o.tenant_id,o.environment_id,o.message_id)=(t,e,message);
  IF answered = 'notSent' AND (also->>'stop')::boolean AND m.purpose = 'paper' THEN
    INSERT INTO platform.mail_stops (tenant_id,environment_id,company_id,address,why,message_id)
      VALUES (t,e,m.company_id,m.to_address,'receiverRefused',message) ON CONFLICT DO NOTHING; END IF;
  IF also ? 'pause' THEN
    UPDATE platform.mailboxes o SET revision = o.revision+1, paused = also->>'pause', paused_at = clock_timestamp()
      WHERE o.connection_id = x.connection_id AND o.paused IS NULL AND o.ended_at IS NULL AND o.revision = (also->>'mailbox')::bigint RETURNING * INTO b;
    IF b.connection_id IS NOT NULL THEN PERFORM north_star_internal.mail_box_event(b,'paused',b.paused,NULL); END IF; END IF;
  RETURN true; END $$;

-- A person says what became of one nobody knows of. "It did not go" waits until
-- its attempt can no longer end: the worker hands over no last dot after 60
-- seconds and waits five minutes for the answer to it.
CREATE FUNCTION platform.mail_settle(message uuid,went boolean) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  p uuid := north_star_internal.connection_principal(); m platform.document_emails; last platform.document_email_events; BEGIN
  PERFORM FROM platform.document_email_queue q WHERE (q.tenant_id,q.environment_id,q.message_id)=(t,e,message) FOR UPDATE;
  SELECT * INTO m FROM platform.document_emails x WHERE (x.tenant_id,x.environment_id,x.message_id)=(t,e,message) FOR UPDATE;
  IF went IS NULL OR m.message_id IS NULL OR NOT north_star_internal.mail_may_send(t,e,p,m) THEN RAISE EXCEPTION 'mail.denied' USING ERRCODE='42501'; END IF;
  SELECT * INTO last FROM platform.document_email_events v WHERE (v.tenant_id,v.environment_id,v.message_id)=(t,e,message) ORDER BY v.event_no DESC LIMIT 1;
  IF last.state IS DISTINCT FROM 'unknown' THEN RAISE EXCEPTION 'mail.notUnknown'; END IF;
  IF NOT went AND NOT EXISTS (SELECT FROM platform.document_email_events v WHERE (v.tenant_id,v.environment_id,v.message_id,v.attempt,v.state)
      =(t,e,message,last.attempt,'handing') AND v.at <= clock_timestamp() - interval '15 minutes') THEN RAISE EXCEPTION 'mail.tooEarly'; END IF;
  PERFORM north_star_internal.document_email_close(t,e,message,CASE WHEN went THEN 'saidSent' ELSE 'saidNotSent' END,'aPersonSaid',p);
  IF went THEN PERFORM north_star_internal.document_email_mark(t,e,m); END IF; END $$;

-- One that waits, for its first attempt or another, is taken back by a person.
CREATE FUNCTION platform.mail_withdraw(message uuid) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  p uuid := north_star_internal.connection_principal(); m platform.document_emails; state text; waits boolean; BEGIN
  SELECT q.due_at < 'infinity' INTO waits FROM platform.document_email_queue q WHERE (q.tenant_id,q.environment_id,q.message_id)=(t,e,message) FOR UPDATE;
  SELECT * INTO m FROM platform.document_emails x WHERE (x.tenant_id,x.environment_id,x.message_id)=(t,e,message) FOR UPDATE;
  IF m.message_id IS NULL OR NOT north_star_internal.mail_may_send(t,e,p,m) THEN RAISE EXCEPTION 'mail.denied' USING ERRCODE='42501'; END IF;
  state := north_star_internal.document_email_state(t,e,message);
  IF waits IS DISTINCT FROM true OR state = 'handing' THEN RAISE EXCEPTION 'mail.notWaiting'; END IF;
  PERFORM north_star_internal.document_email_close(t,e,message,'stopped','withdrawn',p); END $$;

CREATE FUNCTION platform.mail_stop_put(company uuid,stopped text,said text) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); p uuid := north_star_internal.connection_principal(); BEGIN
  IF NOT north_star_internal.mail_may_send_any(t,e,p,company) THEN RAISE EXCEPTION 'mail.denied' USING ERRCODE='42501'; END IF;
  <<add>> BEGIN
    INSERT INTO platform.mail_stops (tenant_id,environment_id,company_id,address,why,note,stopped_by,stopped_by_name)
      VALUES (t,e,company,stopped,'person',said,p,north_star_internal.mail_person_name(t,e,p));
  EXCEPTION WHEN unique_violation THEN RAISE EXCEPTION 'mail.alreadyStopped';
    WHEN check_violation OR not_null_violation THEN RAISE EXCEPTION 'mail.input'; END; END $$;
CREATE FUNCTION platform.mail_stop_lift(company uuid,stop uuid,said text) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); p uuid := north_star_internal.connection_principal(); BEGIN
  IF NOT north_star_internal.mail_may_send_any(t,e,p,company) THEN RAISE EXCEPTION 'mail.denied' USING ERRCODE='42501'; END IF;
  <<lift>> BEGIN
    UPDATE platform.mail_stops s SET lifted_by = p, lifted_by_name = north_star_internal.mail_person_name(t,e,p), lifted_at = clock_timestamp(), lift_note = said
      WHERE (s.tenant_id,s.environment_id,s.company_id,s.stop_id)=(t,e,company,stop) AND s.lifted_at IS NULL;
  EXCEPTION WHEN check_violation THEN RAISE EXCEPTION 'mail.input'; END;
  IF NOT FOUND THEN RAISE EXCEPTION 'mail.notStopped'; END IF; END $$;

-- ---------------------------------------------------------------------------
-- Reading.
-- ---------------------------------------------------------------------------
-- From which mailbox an email of this company would go, for who works there.
CREATE FUNCTION platform.mail_box_of(company uuid)
RETURNS TABLE (connection_id uuid,revision bigint,sender text,address text,sender_name text,signature text,answers_to text,
  paused text,day_limit integer,left_today integer)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE b platform.mailboxes; BEGIN
  PERFORM north_star_internal.connection_guard(company,'read');
  b := north_star_internal.mail_box_sends(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),company);
  IF b.connection_id IS NULL THEN RETURN; END IF;
  RETURN QUERY SELECT b.connection_id,b.revision,b.sender,b.address,b.sender_name,b.signature,b.answers_to,
    coalesce(b.paused,CASE WHEN NOT EXISTS (SELECT FROM platform.connections c WHERE c.connection_id = b.connection_id AND c.status = 'active') THEN 'needsPasskey'
      WHEN NOT north_star_internal.mail_sender_seen(b) THEN 'needsTest' END),
    b.day_limit,greatest(0,b.day_limit - north_star_internal.mail_handed_today(b) - north_star_internal.mail_waiting(b)); END $$;

-- What this person may do with the mail of a company, for a button to show. Each
-- act asks its own right again, under its locks.
CREATE FUNCTION north_star_internal.mail_rights(company uuid) RETURNS TABLE (owner boolean,sends boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(north_star_internal.standing_is_owner(t,e,p),false),north_star_internal.mail_may_send_any(t,e,p,company)
    FROM (SELECT north_star_internal.trusted_tenant_id() AS t,north_star_internal.trusted_environment_id() AS e,north_star_internal.connection_principal() AS p) x $$;

-- The mailboxes of one company, for its owner; nobody else is told there are any.
CREATE FUNCTION north_star_internal.mail_boxes_read(company uuid)
RETURNS TABLE (connection_id uuid,revision bigint,sender text,address text,sender_name text,signature text,answers_to text,host text,port integer,user_name text,
  stands text,since timestamptz,day_limit integer,handed_today integer,waiting integer,connected_by text,person_here boolean,key_version integer)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF NOT coalesce(north_star_internal.standing_is_owner(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),
      north_star_internal.connection_principal()),false) THEN RETURN; END IF;
  RETURN QUERY SELECT b.connection_id,b.revision,b.sender,b.address,b.sender_name,b.signature,b.answers_to,b.host,b.port,b.user_name,
      CASE WHEN b.ended_at IS NOT NULL THEN 'ended' WHEN c.status = 'draft' THEN 'needsPasskey' ELSE coalesce(b.paused,CASE WHEN north_star_internal.mail_sender_seen(b) THEN 'live' ELSE 'needsTest' END) END,
      coalesce(b.ended_at,b.paused_at,b.created_at),b.day_limit,north_star_internal.mail_handed_today(b),north_star_internal.mail_waiting(b),
      north_star_internal.mail_person_name(b.tenant_id,b.environment_id,b.connected_by),
      north_star_internal.standing_is_owner(b.tenant_id,b.environment_id,b.connected_by),
      (SELECT coalesce(max(s.version),0) FROM platform.connection_secret_slots s WHERE s.connection_id = b.connection_id AND s.slot = 'password')
    FROM platform.mailboxes b JOIN platform.connections c USING (tenant_id,environment_id,company_id,connection_id)
    WHERE (b.tenant_id,b.environment_id,b.company_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),company); END $$;

-- The emails of one company, one row each. The reader of the list joins them to
-- the records this person may open; a test, and a statement, which is no record of
-- a list, are `listed` for the owner alone.
CREATE FUNCTION north_star_internal.mail_rows_read(company uuid,since date,messages uuid[],records uuid[],listed boolean DEFAULT true)
RETURNS TABLE (message_id uuid,purpose text,entity_id text,record_id uuid,approved_on date,approved_at timestamptz,approved_by text,from_address text,to_address text,subject text,
  state text,reason text,tried text,attempts integer,last_at timestamptz,said_by text,said text,settles_at timestamptz,owner_only boolean)
LANGUAGE sql STABLE ROWS 5000 SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET jit = off AS $$
  SELECT m.message_id,m.purpose,m.entity_id,m.record_id,m.approved_on,m.approved_at,m.approved_by_name,x.from_address,m.to_address,m.subject,
      coalesce(north_star_internal.document_email_state(m.tenant_id,m.environment_id,m.message_id),CASE
        WHEN EXISTS (SELECT FROM platform.document_email_queue q WHERE (q.tenant_id,q.environment_id,q.message_id)=(m.tenant_id,m.environment_id,m.message_id)) THEN 'waiting'
        WHEN north_star_internal.document_email_signable(m) THEN 'signature' ELSE 'lapsed' END),
      v.reason,v.tried,v.attempts,v.last_at,v.said_by,v.said,v.settles_at,
      m.entity_id IS NULL OR m.entity_id = 'northstar.documents:entity.customer_statement'
    FROM platform.document_emails m
    LEFT JOIN platform.document_email_mailboxes x USING (tenant_id,environment_id,message_id)
    LEFT JOIN LATERAL (SELECT (array_agg(o.reason ORDER BY o.event_no DESC))[1] AS reason,
        (array_agg(o.reason ORDER BY o.event_no DESC) FILTER (WHERE o.state = 'later'))[1] AS tried,
        (count(o.*) FILTER (WHERE o.state = 'handing'))::integer AS attempts,max(o.at) AS last_at,
        max(o.said_by_name) FILTER (WHERE o.state IN ('saidSent','saidNotSent')) AS said_by,
        max(o.state) FILTER (WHERE o.state IN ('saidSent','saidNotSent')) AS said,
        max(o.at) FILTER (WHERE o.state = 'handing') + interval '15 minutes' AS settles_at
      FROM platform.document_email_events o WHERE (o.tenant_id,o.environment_id,o.message_id)=(m.tenant_id,m.environment_id,m.message_id)) v ON true
    WHERE (m.tenant_id,m.environment_id,m.company_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),company)
      AND (since IS NULL OR m.approved_on >= since) AND (messages IS NULL OR m.message_id = ANY(messages)) AND (records IS NULL OR m.record_id = ANY(records))
      AND (NOT listed OR (m.entity_id IS NOT NULL AND m.entity_id <> 'northstar.documents:entity.customer_statement') OR north_star_internal.standing_is_owner(m.tenant_id,m.environment_id,north_star_internal.connection_principal())) $$;
CREATE INDEX document_emails_of_company ON platform.document_emails (tenant_id,environment_id,company_id,approved_on);

-- Addresses that get no mail. Who may not see the customers' address is given
-- the row by the reader of the list, without it.
CREATE FUNCTION north_star_internal.mail_stops_read(company uuid)
RETURNS TABLE (stop_id uuid,address text,why text,note text,stopped_by text,stopped_at timestamptz,lifted_by text,lifted_at timestamptz,lift_note text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF NOT north_star_internal.mail_may_send_any(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),
      north_star_internal.connection_principal(),company) THEN RETURN; END IF;
  RETURN QUERY SELECT s.stop_id,s.address,s.why,s.note,s.stopped_by_name,s.stopped_at,s.lifted_by_name,s.lifted_at,s.lift_note FROM platform.mail_stops s
    WHERE (s.tenant_id,s.environment_id,s.company_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),company); END $$;

-- 0284's reader of a document's emails: how often it was tried and why, and what
-- a person said of it.
DROP FUNCTION platform.document_emails_of(text,uuid[],uuid[]);
CREATE FUNCTION platform.document_emails_of(entity text,companies uuid[],records uuid[])
RETURNS TABLE (record_id uuid,message_id uuid,email_no integer,outcome text,reason text,approved_on text,approved_by text,
  reminder integer,file_name text,to_address text,subject text,words text,from_address text,tried text,said text,said_by text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT m.record_id,m.message_id,m.email_no,r.state,r.reason,
      m.approved_on || CASE WHEN m.own_day THEN '' ELSE ' (UTC)' END,m.approved_by_name,m.reminder_days,m.file_name,m.to_address,m.subject,
      m.words||coalesce(E'\n\n'||x.signature,''),x.from_address,r.tried,r.said,r.said_by
    FROM platform.document_emails m
    CROSS JOIN LATERAL north_star_internal.mail_rows_read(m.company_id,NULL,ARRAY[m.message_id],NULL,false) r
    LEFT JOIN platform.document_email_mailboxes x ON (x.tenant_id,x.environment_id,x.message_id)=(m.tenant_id,m.environment_id,m.message_id)
    WHERE (m.tenant_id,m.environment_id,m.entity_id)
        =(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),entity)
      AND m.company_id = ANY(companies) AND m.record_id = ANY(records)
    ORDER BY m.record_id,m.email_no DESC $$;

-- ---------------------------------------------------------------------------
-- Nothing to PUBLIC; each function to the one login of the owner's list.
-- ---------------------------------------------------------------------------
DO $access$ DECLARE routine regprocedure; BEGIN
  FOR routine IN SELECT p.oid::regprocedure FROM pg_proc p JOIN pg_namespace n ON p.pronamespace = n.oid
    WHERE n.nspname IN ('north_star_internal','platform') AND (left(p.proname,5) = 'mail_' OR left(p.proname,14) = 'document_email' OR left(p.proname,11) = 'connection_') LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC',routine); END LOOP; END $access$;
GRANT EXECUTE ON FUNCTION platform.document_email_apply(uuid,uuid,jsonb), platform.document_emails_of(text,uuid[],uuid[]),
  platform.mail_box_put(uuid,uuid,jsonb,text,bytea,bytea), platform.mail_box_password(uuid,uuid,bigint,integer,text,bytea,bytea),
  platform.mail_box_words(uuid,uuid,bigint,jsonb), platform.mail_box_end(uuid,uuid,bigint), platform.mail_box_take_over(uuid,uuid,bigint),
  platform.mail_box_test(uuid,uuid,bigint,uuid), platform.mail_box_of(uuid), platform.mail_settle(uuid,boolean), platform.mail_withdraw(uuid),
  platform.mail_stop_put(uuid,text,text), platform.mail_stop_lift(uuid,uuid,text) TO north_star_runtime;
GRANT EXECUTE ON FUNCTION north_star_internal.mail_rights(uuid), north_star_internal.mail_boxes_read(uuid), north_star_internal.mail_rows_read(uuid,date,uuid[],uuid[],boolean),
  north_star_internal.mail_stops_read(uuid) TO north_star_module_runtime;
GRANT EXECUTE ON FUNCTION platform.connection_secret_read(uuid,uuid,text), platform.mail_due(), platform.mail_next(uuid,integer),
  platform.mail_answer(uuid,uuid,text,text,text,jsonb) TO north_star_mail_worker;
