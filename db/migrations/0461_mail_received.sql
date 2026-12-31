-- MAIL-2, slice 1: a mailbox of the company that is READ, and what came to it.
--
-- WHOSE KEYS. A mailbox that is read is a row of 0459 with a connection of its
-- own kind. Its key belongs to a login of its own: the one process that handles
-- bytes a stranger wrote opens no key that sends, and the one that sends opens
-- none of these.
--
-- ONCE. One look at a time for a company, under a ticket. A message and how far
-- the look came are written in ONE transaction, so a process that dies at any
-- moment fetches again what does not stand, and nothing that does. Two keys
-- refuse a second row: the server's own number, and the digest of the bytes.
--
-- WHO READS. Whoever connected the mailbox, and whom they name. One function
-- says so for every list, act and step. To anybody else nothing came.
--
-- HOW LONG. After the days the owner chose, sender, subject, text and files are
-- taken away and the row stays: that something came, when, and its digests.
CREATE ROLE north_star_mail_reader LOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB;
GRANT USAGE ON SCHEMA platform TO north_star_mail_reader;

CREATE OR REPLACE FUNCTION north_star_internal.connection_key_logins() RETURNS TABLE (connector_id text,key_login name)
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  VALUES ('mail-server'::text,'north_star_mail_worker'::name),('mail-outlook','north_star_mail_worker'),('mail-reads','north_star_mail_reader')
  UNION ALL SELECT s.connector_id,'north_star_rows_worker'::name FROM platform.outside_services s $$;

-- ---------------------------------------------------------------------------
-- A mailbox that is read: 0459's row, with how long and how much is kept.
-- ---------------------------------------------------------------------------
ALTER TABLE platform.mailboxes
  -- Given for one that is read, and for no other: this is what tells them apart.
  ADD COLUMN keep_days integer CHECK (keep_days BETWEEN 30 AND 3650),
  ADD COLUMN room_gb integer CHECK (room_gb BETWEEN 1 AND 1000),
  -- The name the company's mail service signs its check of a sender with. Without
  -- it a "passed" is not believed: a sender can write such a line too.
  ADD COLUMN checked_by text CHECK (checked_by ~ '^[a-z0-9._-]{1,253}$'),
  -- How many workflows its mail may start in an hour (0462).
  ADD COLUMN starts_hour integer CHECK (starts_hour BETWEEN 1 AND 500),
  DROP CONSTRAINT mailboxes_port_check,
  ADD CONSTRAINT mailboxes_port_check CHECK (port IN (465,587) OR (port = 993 AND keep_days IS NOT NULL)),
  ADD CONSTRAINT mailboxes_reads CHECK (CASE WHEN keep_days IS NULL THEN room_gb IS NULL AND starts_hour IS NULL AND checked_by IS NULL AND sender <> 'mailRead'
    ELSE room_gb IS NOT NULL AND starts_hour IS NOT NULL AND sender = 'mailRead' AND host IS NOT NULL AND port = 993 AND user_name IS NOT NULL END);
DROP INDEX platform.mailboxes_one_sends;
DROP INDEX platform.mailboxes_address_once;
-- One mailbox SENDS for a company, as before. An address stands once for sending
-- and once for reading inside one customer.
CREATE UNIQUE INDEX mailboxes_one_sends ON platform.mailboxes (tenant_id,environment_id,company_id) WHERE ended_at IS NULL AND keep_days IS NULL;
CREATE UNIQUE INDEX mailboxes_address_once ON platform.mailboxes (tenant_id,environment_id,lower(address),(keep_days IS NULL)) WHERE ended_at IS NULL;

-- Who reads it beside whoever connected it. Nothing in a row changes but its end.
CREATE TABLE platform.mailbox_readers (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL, connection_id uuid NOT NULL,
  reader_id uuid NOT NULL DEFAULT gen_random_uuid(), principal_id uuid NOT NULL,
  named_by uuid NOT NULL, named_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  taken_off_by uuid, taken_off_at timestamptz,
  CHECK ((taken_off_by IS NULL) = (taken_off_at IS NULL)),
  PRIMARY KEY (tenant_id,environment_id,company_id,reader_id),
  FOREIGN KEY (tenant_id,environment_id,company_id,connection_id) REFERENCES platform.mailboxes,
  FOREIGN KEY (tenant_id,environment_id,principal_id) REFERENCES platform.staff_accounts
);
CREATE UNIQUE INDEX mailbox_readers_once ON platform.mailbox_readers (connection_id,principal_id) WHERE taken_off_at IS NULL;
CREATE TRIGGER standing_never_a_person BEFORE INSERT ON platform.mailbox_readers
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.standing_never_a_person('principal_id');

-- How far the looks came, by the server's own numbering, and the look under way.
CREATE TABLE platform.mailbox_looks (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL, connection_id uuid NOT NULL,
  validity bigint CHECK (validity BETWEEN 1 AND 4294967295), place bigint CHECK (place BETWEEN 1 AND 4294967296),
  -- The numbering of the first look: under another one old mail may stand anew.
  first_validity bigint,
  -- The message that is being taken, and how often that was begun.
  trying bigint, tries integer NOT NULL DEFAULT 0,
  ticket uuid, ticket_until timestamptz,
  due_at timestamptz NOT NULL DEFAULT clock_timestamp(), looked_at timestamptz,
  -- Why the last look came to nothing or was not whole.
  reason text CHECK (reason ~ '^[a-zA-Z]{1,40}$'),
  day date, day_count integer NOT NULL DEFAULT 0, day_bytes bigint NOT NULL DEFAULT 0,
  kept_bytes bigint NOT NULL DEFAULT 0 CHECK (kept_bytes >= 0),
  CHECK ((validity IS NULL) = (place IS NULL)), CHECK ((ticket IS NULL) = (ticket_until IS NULL)),
  PRIMARY KEY (connection_id),
  FOREIGN KEY (tenant_id,environment_id,company_id,connection_id) REFERENCES platform.mailboxes
);
-- One look at a time for a company, whoever takes it.
CREATE UNIQUE INDEX mailbox_looks_one ON platform.mailbox_looks (tenant_id,environment_id,company_id) WHERE ticket IS NOT NULL;

-- ---------------------------------------------------------------------------
-- What came.
-- ---------------------------------------------------------------------------
CREATE TABLE platform.mail_received (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL, connection_id uuid NOT NULL,
  message_id uuid NOT NULL DEFAULT gen_random_uuid(),
  validity bigint NOT NULL, uid bigint NOT NULL,
  -- Of its bytes; none for one that could not be read at all.
  digest text CHECK (digest ~ '^[0-9a-f]{64}$'),
  -- Of sender, Message-ID, Date, text and files: the same email, whichever way
  -- and however often it came. Only a start asks it. It outlives the words.
  start_digest text CHECK (start_digest ~ '^[0-9a-f]{64}$'),
  came_at timestamptz NOT NULL, taken_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  written_at timestamptz,
  size bigint NOT NULL CHECK (size >= 0),
  from_address text CHECK (char_length(from_address) BETWEEN 3 AND 320),
  from_name text CHECK (char_length(from_name) BETWEEN 1 AND 200),
  subject text CHECK (char_length(subject) BETWEEN 1 AND 300),
  words text CHECK (char_length(words) <= 100000),
  notes text[] NOT NULL DEFAULT '{}' CHECK (notes <@ ARRAY['textCut','unclear','deep','severalSenders','headOnly','unreadable','noRoom','renumbered']),
  sender_check text NOT NULL CHECK (sender_check IN ('failed','passed','notChecked')),
  check_by text CHECK (check_by ~ '^[a-z0-9._-]{1,253}$'),
  automatic boolean NOT NULL, from_own boolean NOT NULL,
  -- The email of ours it answers, by our own Message-ID and nothing else.
  answers uuid, other_sender boolean NOT NULL DEFAULT false,
  more_files integer NOT NULL DEFAULT 0 CHECK (more_files >= 0),
  blanked_at timestamptz, blanked_by uuid,
  CHECK (blanked_at IS NULL OR num_nonnulls(from_address,from_name,subject,words,check_by) = 0),
  CHECK (blanked_by IS NULL OR blanked_at IS NOT NULL),
  PRIMARY KEY (tenant_id,environment_id,message_id), UNIQUE (message_id),
  FOREIGN KEY (tenant_id,environment_id,company_id,connection_id) REFERENCES platform.mailboxes,
  FOREIGN KEY (tenant_id,environment_id,answers) REFERENCES platform.document_emails (tenant_id,environment_id,message_id)
);
CREATE UNIQUE INDEX mail_received_number ON platform.mail_received (connection_id,validity,uid);
CREATE UNIQUE INDEX mail_received_bytes ON platform.mail_received (connection_id,digest) WHERE digest IS NOT NULL;
CREATE INDEX mail_received_of_company ON platform.mail_received (tenant_id,environment_id,company_id,came_at);
CREATE INDEX mail_received_answers ON platform.mail_received (tenant_id,environment_id,answers) WHERE answers IS NOT NULL;
CREATE INDEX mail_received_same ON platform.mail_received (connection_id,start_digest,taken_at) WHERE start_digest IS NOT NULL;
-- What still has its words, the oldest first: whose time comes next.
CREATE INDEX mail_received_kept ON platform.mail_received (connection_id,taken_at) WHERE blanked_at IS NULL;

CREATE TABLE platform.mail_received_files (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, message_id uuid NOT NULL, file_no integer NOT NULL CHECK (file_no BETWEEN 1 AND 100),
  file_name text CHECK (char_length(file_name) <= 200), content_type text CHECK (char_length(content_type) <= 100),
  size bigint NOT NULL CHECK (size >= 0),
  -- The checked bytes; without them: why it was left out.
  bytes bytea CHECK (octet_length(bytes) <= 10485760),
  why text CHECK (why IN ('tooLarge','tooMany','inText','kind','check','noRoom','blanked')),
  CHECK ((bytes IS NULL) = (why IS NOT NULL)),
  PRIMARY KEY (tenant_id,environment_id,message_id,file_no),
  FOREIGN KEY (tenant_id,environment_id,message_id) REFERENCES platform.mail_received
);

-- A message never changes; its words and files can only be taken away.
CREATE FUNCTION north_star_internal.mail_received_fixed() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF TG_TABLE_NAME = 'mail_received' THEN
    IF OLD.blanked_at IS NOT NULL OR NEW.blanked_at IS NULL
       OR to_jsonb(NEW) - ARRAY['blanked_at','blanked_by','from_address','from_name','subject','words','check_by']
         IS DISTINCT FROM to_jsonb(OLD) - ARRAY['blanked_at','blanked_by','from_address','from_name','subject','words','check_by'] THEN
      RAISE EXCEPTION 'email.receivedFixed'; END IF;
  ELSIF NEW.why IS DISTINCT FROM 'blanked' OR NEW.file_name IS NOT NULL OR (NEW.tenant_id,NEW.environment_id,NEW.message_id,NEW.file_no,NEW.size)
      IS DISTINCT FROM (OLD.tenant_id,OLD.environment_id,OLD.message_id,OLD.file_no,OLD.size) THEN
    RAISE EXCEPTION 'email.receivedFixed'; END IF;
  RETURN NEW; END $$;
CREATE TRIGGER fixed BEFORE UPDATE ON platform.mail_received FOR EACH ROW EXECUTE FUNCTION north_star_internal.mail_received_fixed();
CREATE TRIGGER fixed BEFORE UPDATE ON platform.mail_received_files FOR EACH ROW EXECUTE FUNCTION north_star_internal.mail_received_fixed();
DO $$ DECLARE tab regclass; BEGIN
  FOREACH tab IN ARRAY ARRAY['platform.mailbox_readers','platform.mailbox_looks','platform.mail_received','platform.mail_received_files']::regclass[] LOOP
    EXECUTE format('ALTER TABLE %s ENABLE ROW LEVEL SECURITY',tab);
    EXECUTE format('ALTER TABLE %s FORCE ROW LEVEL SECURITY',tab);
    EXECUTE format('CREATE POLICY scoped ON %s USING (
      tenant_id = nullif(current_setting(''north_star.tenant_id'',true),'''')::uuid AND
      environment_id = nullif(current_setting(''north_star.environment_id'',true),'''')::uuid)',tab);
    EXECUTE format('REVOKE ALL ON %s FROM PUBLIC',tab);
    EXECUTE format('CREATE TRIGGER no_delete BEFORE DELETE OR TRUNCATE ON %s
      FOR EACH STATEMENT EXECUTE FUNCTION platform.refuse_staff_audit_change()',tab); END LOOP; END $$;

-- ---------------------------------------------------------------------------
-- Who may read it, asked everywhere with these words.
-- ---------------------------------------------------------------------------
CREATE FUNCTION north_star_internal.mail_may_read(t uuid,e uuid,p uuid,connection uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT p IS NOT NULL AND NOT north_star_internal.is_not_a_person(t,e,p) AND EXISTS (SELECT FROM platform.mailboxes b
    WHERE (b.tenant_id,b.environment_id,b.connection_id)=(t,e,connection) AND b.keep_days IS NOT NULL
      AND north_star_internal.workflow_person_stands(t,e,p,b.company_id)
      AND (b.connected_by = p OR EXISTS (SELECT FROM platform.mailbox_readers r
        WHERE (r.connection_id,r.principal_id)=(b.connection_id,p) AND r.taken_off_at IS NULL))) $$;
-- From when on a mailbox is read: its first passkey.
CREATE FUNCTION north_star_internal.mail_read_since(connection uuid) RETURNS timestamptz
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT min(v.at) FROM platform.mailbox_events v WHERE v.connection_id = connection AND v.what = 'connected' $$;
-- Its words are over their time, whether or not somebody took them away yet.
CREATE FUNCTION north_star_internal.mail_over(b platform.mailboxes,taken timestamptz) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT taken <= clock_timestamp() - make_interval(days => b.keep_days) $$;
CREATE FUNCTION north_star_internal.mail_box_reads(b platform.mailboxes) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT b.keep_days IS NOT NULL AND b.ended_at IS NULL AND b.paused IS NULL
    AND EXISTS (SELECT FROM platform.connections c WHERE c.connection_id = b.connection_id AND c.status = 'active') $$;

-- Takes the words and files of these messages away, and gives the room back.
CREATE FUNCTION north_star_internal.mail_blank(connection uuid,messages uuid[],p uuid) RETURNS integer
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE done uuid[]; freed bigint; texts bigint; BEGIN
  SELECT coalesce(sum(octet_length(m.words)),0) INTO texts FROM platform.mail_received m WHERE m.connection_id = connection AND m.message_id = ANY(messages) AND m.blanked_at IS NULL;
  WITH gone AS (UPDATE platform.mail_received m SET blanked_at = clock_timestamp(), blanked_by = p,
      from_address = NULL, from_name = NULL, subject = NULL, words = NULL, check_by = NULL
      WHERE m.connection_id = connection AND m.message_id = ANY(messages) AND m.blanked_at IS NULL RETURNING m.message_id)
  SELECT coalesce(array_agg(g.message_id),'{}') INTO done FROM gone g;
  SELECT coalesce(sum(octet_length(f.bytes)),0) INTO freed FROM platform.mail_received_files f WHERE f.message_id = ANY(done);
  UPDATE platform.mail_received_files f SET bytes = NULL, file_name = NULL, content_type = NULL, why = 'blanked' WHERE f.message_id = ANY(done);
  UPDATE platform.mailbox_looks l SET kept_bytes = greatest(0,l.kept_bytes - freed - texts) WHERE l.connection_id = connection;
  RETURN cardinality(done); END $$;

-- ---------------------------------------------------------------------------
-- The acts of 0459, for one that is read as well.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION platform.mail_box_put(company uuid,connection uuid,said jsonb,sealed_kek text,sealed_nonce bytea,sealed_ciphertext bytea) RETURNS bigint
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  p uuid := north_star_internal.mail_owner(company); b platform.mailboxes; waiting platform.mailboxes; reads boolean := said ? 'keepDays'; BEGIN
  IF connection IS NULL THEN RAISE EXCEPTION 'mail.input'; END IF;
  SELECT x.* INTO waiting FROM platform.mailboxes x JOIN platform.connections c USING (tenant_id,environment_id,company_id,connection_id)
    WHERE (x.tenant_id,x.environment_id,x.company_id)=(t,e,company) AND x.ended_at IS NULL AND c.status = 'draft'
      AND (x.keep_days IS NOT NULL) = reads AND (NOT reads OR lower(x.address) = lower(said->>'address'))
      AND NOT EXISTS (SELECT FROM platform.mailbox_events v WHERE v.connection_id = x.connection_id AND v.what = 'connected') FOR UPDATE OF x;
  IF waiting.connection_id IS NOT NULL THEN PERFORM platform.mail_box_end(company,waiting.connection_id,waiting.revision); END IF;
  <<add>> BEGIN
    INSERT INTO platform.connections(tenant_id,environment_id,company_id,connection_id,connector_id,contract_version,created_by)
      VALUES (t,e,company,connection,CASE WHEN reads THEN 'mail-reads' ELSE 'mail-server' END,1,p);
    INSERT INTO platform.mailboxes(tenant_id,environment_id,company_id,connection_id,sender,address,sender_name,signature,answers_to,day_limit,host,port,user_name,connected_by,
        keep_days,room_gb,starts_hour,checked_by)
      VALUES (t,e,company,connection,CASE WHEN reads THEN 'mailRead' ELSE 'mailServer' END,said->>'address',said->>'name',said->>'signature',said->>'answersTo',
        coalesce((said->>'dayLimit')::integer,200),said->>'host',(said->>'port')::integer,said->>'user',p,
        (said->>'keepDays')::integer,(said->>'roomGb')::integer,CASE WHEN reads THEN coalesce((said->>'startsHour')::integer,300) END,said->>'checkedBy') RETURNING * INTO b;
  EXCEPTION WHEN unique_violation THEN RAISE EXCEPTION 'mail.mailboxThere';
    WHEN check_violation OR not_null_violation OR invalid_text_representation THEN RAISE EXCEPTION 'mail.input'; END;
  IF reads THEN INSERT INTO platform.mailbox_looks (tenant_id,environment_id,company_id,connection_id) VALUES (t,e,company,connection); END IF;
  INSERT INTO platform.connections_history(tenant_id,environment_id,company_id,connection_id,revision,status,principal_id)
    VALUES (t,e,company,connection,1,'draft',p);
  PERFORM north_star_internal.mail_box_seal(b,'password',sealed_kek,sealed_nonce,sealed_ciphertext,1);
  PERFORM north_star_internal.mail_box_event(b,'filledIn',NULL,p);
  RETURN b.revision; END $$;

ALTER FUNCTION platform.mail_box_words(uuid,uuid,bigint,jsonb) RENAME TO mail_box_words_sends;
ALTER FUNCTION platform.mail_box_words_sends(uuid,uuid,bigint,jsonb) SET SCHEMA north_star_internal;
REVOKE ALL ON FUNCTION north_star_internal.mail_box_words_sends(uuid,uuid,bigint,jsonb) FROM PUBLIC, north_star_runtime;
CREATE FUNCTION platform.mail_box_words(company uuid,connection uuid,expected bigint,said jsonb) RETURNS bigint
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE p uuid := north_star_internal.mail_owner(company); b platform.mailboxes; BEGIN
  b := north_star_internal.mail_box_locked(company,connection,expected);
  IF (b.keep_days IS NOT NULL) IS DISTINCT FROM (said ? 'keepDays') THEN RAISE EXCEPTION 'mail.otherKind'; END IF;
  IF b.keep_days IS NULL THEN RETURN north_star_internal.mail_box_words_sends(company,connection,expected,said); END IF;
  <<words>> BEGIN
    UPDATE platform.mailboxes x SET revision = x.revision+1, keep_days = (said->>'keepDays')::integer, room_gb = (said->>'roomGb')::integer, starts_hour = coalesce((said->>'startsHour')::integer,300), checked_by = said->>'checkedBy'
      WHERE x.connection_id = connection RETURNING * INTO b;
  EXCEPTION WHEN check_violation OR not_null_violation OR invalid_text_representation THEN RAISE EXCEPTION 'mail.input'; END;
  PERFORM north_star_internal.mail_box_event(b,'words',NULL,p);
  RETURN b.revision; END $$;

-- A test and the papers go from one that sends.
CREATE OR REPLACE FUNCTION north_star_internal.mail_box_sends(t uuid,e uuid,company uuid) RETURNS platform.mailboxes
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT b FROM platform.mailboxes b WHERE (b.tenant_id,b.environment_id,b.company_id)=(t,e,company) AND b.ended_at IS NULL AND b.keep_days IS NULL
    AND EXISTS (SELECT FROM platform.mailbox_events v WHERE v.connection_id = b.connection_id AND v.what = 'connected') $$;
CREATE OR REPLACE FUNCTION north_star_internal.mail_box_ready(b platform.mailboxes) RETURNS void
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF b.keep_days IS NOT NULL THEN RAISE EXCEPTION 'mail.otherKind'; END IF;
  IF b.paused IS NOT NULL OR NOT EXISTS (SELECT FROM platform.connections c WHERE c.connection_id = b.connection_id AND c.status = 'active') THEN
    RAISE EXCEPTION 'openItem.emailMailboxPaused'; END IF;
  IF north_star_internal.mail_handed_today(b) + north_star_internal.mail_waiting(b) >= b.day_limit THEN RAISE EXCEPTION 'openItem.emailDayLimit'; END IF; END $$;
-- Outlook takes the place of one that waits for its passkey only where that one
-- would send: 0460's body, with that one question more.
DO $$ DECLARE body text := pg_get_functiondef('platform.mail_sign_in_done(uuid,uuid,text,text,text,integer,text,bytea,bytea)'::regprocedure);
  before text := 'WHERE (x.tenant_id,x.environment_id,x.company_id)=(t,e,company) AND x.ended_at IS NULL'; BEGIN
  IF (length(body) - length(replace(body,before,''))) <> length(before) THEN RAISE EXCEPTION 'mail_sign_in_done is not the one of 0460'; END IF;
  EXECUTE replace(body,before,before||' AND x.keep_days IS NULL'); END $$;

-- What the passkey signs says which of the two it is.
CREATE OR REPLACE FUNCTION north_star_internal.connection_staff_terms(t uuid,e uuid,p uuid,c uuid,kind text,answer text,target uuid) RETURNS jsonb
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE facts jsonb := north_star_internal.connection_staff_terms_general(t,e,p,c,kind,answer,target); b platform.mailboxes; f platform.outside_feeds; BEGIN
  IF facts IS NULL OR NOT EXISTS (SELECT FROM north_star_internal.connection_key_logins() k WHERE k.connector_id = facts->>'connector') THEN RETURN facts; END IF;
  SELECT * INTO f FROM platform.outside_feeds x WHERE (x.tenant_id,x.environment_id,x.company_id,x.connection_id)=(t,e,c,target) AND x.ended_at IS NULL;
  -- What brings rows, as in 0433.
  IF f.connection_id IS NOT NULL THEN
    IF f.made_by IS DISTINCT FROM p THEN RETURN NULL; END IF;
    RETURN facts || jsonb_strip_nulls(jsonb_build_object('label', 'Read all movements'||CASE WHEN f.currency_code IS NULL THEN '' ELSE ' and the balance' END
        ||' of '||f.account_there||' at '||(SELECT s.label FROM platform.outside_services s WHERE s.connector_id = f.connector_id)||' from '||to_char(f.first_day,'YYYY-MM-DD')||' on. It only reads. '
        ||CASE WHEN f.account_id IS NULL THEN 'Owners of this company see them.' ELSE 'Everybody who may match the lines of this account sees them.' END,
      'account', f.account_there, 'fills', (SELECT a.account_code||' '||a.label FROM platform.ledger_accounts a WHERE (a.tenant_id,a.environment_id,a.company_id,a.account_id)=(t,e,c,f.account_id)),
      'currency', f.currency_code, 'from', to_char(f.first_day,'YYYY-MM-DD'))); END IF;
  SELECT * INTO b FROM platform.mailboxes x WHERE (x.tenant_id,x.environment_id,x.company_id,x.connection_id)=(t,e,c,target) AND x.ended_at IS NULL;
  -- The person who filled it in or took it over signs it, and nobody for them.
  IF b.connection_id IS NULL OR b.connected_by IS DISTINCT FROM p THEN RETURN NULL; END IF;
  RETURN facts || jsonb_strip_nulls(jsonb_build_object('label',CASE WHEN b.keep_days IS NULL THEN 'Send this company’s papers from ' ELSE 'Read the mail that comes to ' END
      ||b.address||coalesce(' through '||b.host||', port '||b.port,''),
    'address',b.address,'host',b.host,'port',b.port,'user',b.user_name,'name',b.sender_name,'answersTo',b.answers_to,'mailbox',b.revision,'keepDays',b.keep_days)); END $$;

-- Whoever connected it says who reads it. A person of that company, never a robot.
CREATE FUNCTION platform.mail_readers_put(company uuid,connection uuid,person uuid,may boolean) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  p uuid := north_star_internal.connection_principal(); b platform.mailboxes; BEGIN
  SELECT * INTO b FROM platform.mailboxes x WHERE (x.tenant_id,x.environment_id,x.company_id,x.connection_id)=(t,e,company,connection) AND x.keep_days IS NOT NULL FOR UPDATE;
  IF b.connection_id IS NULL OR b.connected_by IS DISTINCT FROM p OR NOT north_star_internal.mail_may_read(t,e,p,connection) THEN
    RAISE EXCEPTION 'mail.denied' USING ERRCODE='42501'; END IF;
  IF NOT may THEN
    UPDATE platform.mailbox_readers r SET taken_off_by = p, taken_off_at = clock_timestamp()
      WHERE (r.connection_id,r.principal_id)=(connection,person) AND r.taken_off_at IS NULL;
    RETURN FOUND; END IF;
  IF person = b.connected_by THEN RETURN false; END IF;
  IF north_star_internal.is_not_a_person(t,e,person) OR NOT north_star_internal.workflow_person_stands(t,e,person,company) THEN RAISE EXCEPTION 'mail.readerUnknown'; END IF;
  INSERT INTO platform.mailbox_readers (tenant_id,environment_id,company_id,connection_id,principal_id,named_by)
    VALUES (t,e,company,connection,person,p) ON CONFLICT DO NOTHING;
  RETURN FOUND; END $$;

-- The words of one message, of everything one sender wrote (`all_of` one of their
-- messages), or of a mailbox that ended, a part at a time: how many it was.
CREATE FUNCTION platform.mail_in_blank(company uuid,connection uuid,message uuid,all_of boolean) RETURNS integer
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  p uuid := north_star_internal.connection_principal(); b platform.mailboxes; who text; BEGIN
  SELECT * INTO b FROM platform.mailboxes x WHERE (x.tenant_id,x.environment_id,x.company_id,x.connection_id)=(t,e,company,connection) AND x.keep_days IS NOT NULL FOR UPDATE;
  IF b.connection_id IS NULL OR NOT (north_star_internal.mail_may_read(t,e,p,connection)
      OR (message IS NULL AND b.ended_at IS NOT NULL AND north_star_internal.standing_is_owner(t,e,p))) THEN
    RAISE EXCEPTION 'mail.denied' USING ERRCODE='42501'; END IF;
  IF message IS NULL AND b.ended_at IS NULL THEN RAISE EXCEPTION 'mail.notEnded'; END IF;
  SELECT m.from_address INTO who FROM platform.mail_received m WHERE (m.connection_id,m.message_id)=(connection,message);
  RETURN north_star_internal.mail_blank(connection,ARRAY(SELECT m.message_id FROM platform.mail_received m
    WHERE m.connection_id = connection AND m.blanked_at IS NULL
      AND (message IS NULL OR m.message_id = message OR (all_of AND lower(m.from_address) = lower(who)))
    ORDER BY m.taken_at LIMIT 1000),p); END $$;

-- ---------------------------------------------------------------------------
-- The reading login.
-- ---------------------------------------------------------------------------
CREATE FUNCTION north_star_internal.mail_has_over(b platform.mailboxes) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT FROM platform.mail_received m WHERE m.connection_id = b.connection_id AND m.blanked_at IS NULL
    AND m.taken_at <= clock_timestamp() - make_interval(days => b.keep_days)) $$;
-- What wants a look, of any customer: one for each company, who waited longest
-- first; also one that ended, while something of it is over its time. IDs alone.
CREATE FUNCTION platform.mail_in_due() RETURNS TABLE (tenant_id uuid,environment_id uuid,company_id uuid,connection_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT x.tenant_id,x.environment_id,x.company_id,x.connection_id FROM (
    SELECT DISTINCT ON (l.tenant_id,l.environment_id,l.company_id) l.tenant_id,l.environment_id,l.company_id,l.connection_id,l.due_at
      FROM platform.mailbox_looks l JOIN platform.mailboxes b USING (tenant_id,environment_id,company_id,connection_id)
      WHERE l.due_at <= clock_timestamp() AND (north_star_internal.mail_box_reads(b) OR north_star_internal.mail_has_over(b))
        AND NOT EXISTS (SELECT FROM platform.mailbox_looks o WHERE (o.tenant_id,o.environment_id,o.company_id)=(l.tenant_id,l.environment_id,l.company_id)
          AND o.ticket_until > clock_timestamp())
      ORDER BY l.tenant_id,l.environment_id,l.company_id,l.due_at,l.connection_id) x
    ORDER BY x.due_at,x.connection_id LIMIT 200 $$;

CREATE FUNCTION north_star_internal.mail_room_over(b platform.mailboxes) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT FROM platform.mailbox_looks l WHERE l.connection_id = b.connection_id AND l.kept_bytes >= 2 * b.room_gb * 1073741824::bigint) $$;

-- Begins one look: null where there is nothing to look at. What is over its time
-- goes first, also in a mailbox that is paused or ended.
CREATE FUNCTION platform.mail_in_begin(connection uuid) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  b platform.mailboxes; l platform.mailbox_looks; today date; BEGIN
  SELECT * INTO b FROM platform.mailboxes x WHERE (x.tenant_id,x.environment_id,x.connection_id)=(t,e,connection) AND x.keep_days IS NOT NULL FOR UPDATE;
  IF b.connection_id IS NULL THEN RETURN NULL; END IF;
  -- Two processes, two mailboxes of one company: one of them.
  PERFORM pg_advisory_xact_lock(hashtextextended('northstar.mail-look/v1:'||concat_ws('/',t,e,b.company_id),0));
  PERFORM north_star_internal.mail_blank(connection,ARRAY(SELECT m.message_id FROM platform.mail_received m
    WHERE m.connection_id = connection AND m.blanked_at IS NULL AND north_star_internal.mail_over(b,m.taken_at) ORDER BY m.taken_at LIMIT 1000),NULL);
  UPDATE platform.mailbox_looks x SET due_at = clock_timestamp() + CASE WHEN north_star_internal.mail_has_over(b) THEN interval '0' ELSE interval '1 minute' END
    WHERE x.connection_id = connection;
  IF b.ended_at IS NULL AND b.paused IS NULL AND NOT north_star_internal.standing_is_owner(t,e,b.connected_by) THEN
    UPDATE platform.mailboxes o SET revision = o.revision+1, paused = 'personLeft', paused_at = clock_timestamp() WHERE o.connection_id = connection RETURNING * INTO b;
    PERFORM north_star_internal.mail_box_event(b,'paused','personLeft',NULL); END IF;
  IF NOT north_star_internal.mail_box_reads(b) OR EXISTS (SELECT FROM platform.mailbox_looks x
      WHERE (x.tenant_id,x.environment_id,x.company_id)=(t,e,b.company_id) AND x.ticket_until > clock_timestamp()) THEN RETURN NULL; END IF;
  -- At twice its room nothing more is taken, not even a text.
  IF north_star_internal.mail_room_over(b) THEN
    UPDATE platform.mailbox_looks x SET reason = 'roomOver', looked_at = clock_timestamp(), due_at = clock_timestamp() + interval '1 hour' WHERE x.connection_id = connection;
    RETURN NULL; END IF;
  -- One that was never ended by its process counts no more.
  UPDATE platform.mailbox_looks x SET ticket = NULL, ticket_until = NULL WHERE (x.tenant_id,x.environment_id,x.company_id)=(t,e,b.company_id) AND x.ticket IS NOT NULL;
  today := north_star_internal.mail_today(t,e,b.company_id);
  UPDATE platform.mailbox_looks x SET ticket = gen_random_uuid(), ticket_until = clock_timestamp() + interval '5 minutes',
      day = today, day_count = CASE WHEN x.day = today THEN x.day_count ELSE 0 END, day_bytes = CASE WHEN x.day = today THEN x.day_bytes ELSE 0 END
    WHERE x.connection_id = connection RETURNING * INTO l;
  RETURN jsonb_build_object('ticket',l.ticket,'mailbox',b.revision,'host',b.host,'user',b.user_name,'since',north_star_internal.mail_read_since(connection),
    'validity',l.validity,'place',l.place,'messages',greatest(0,1000 - l.day_count),'bytes',greatest(0,524288000 - l.day_bytes)); END $$;

-- The look under way, by its ticket, with its mailbox live: else nothing is
-- written. The mailbox is locked first, as every act on it does.
CREATE FUNCTION north_star_internal.mail_look_held(connection uuid,holder uuid) RETURNS platform.mailbox_looks
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE b platform.mailboxes; l platform.mailbox_looks; BEGIN
  SELECT * INTO b FROM platform.mailboxes x WHERE (x.tenant_id,x.environment_id,x.connection_id)
    =(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),connection) FOR UPDATE;
  SELECT * INTO l FROM platform.mailbox_looks x WHERE x.connection_id = b.connection_id FOR UPDATE;
  IF l.ticket IS DISTINCT FROM holder OR holder IS NULL OR l.ticket_until <= clock_timestamp() OR NOT north_star_internal.mail_box_reads(b) THEN RETURN NULL; END IF;
  RETURN l; END $$;

-- Before a message is fetched: which time this is. 0: the look is over; -1: the
-- mailbox holds twice its room.
CREATE FUNCTION platform.mail_in_try(connection uuid,holder uuid,numbering bigint,number bigint) RETURNS integer
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE l platform.mailbox_looks := north_star_internal.mail_look_held(connection,holder); BEGIN
  IF l.connection_id IS NULL THEN RETURN 0; END IF;
  IF (SELECT north_star_internal.mail_room_over(b) FROM platform.mailboxes b WHERE b.connection_id = connection) THEN RETURN -1; END IF;
  UPDATE platform.mailbox_looks x SET trying = number, tries = CASE WHEN (x.trying,x.validity) IS NOT DISTINCT FROM (number,numbering) THEN x.tries+1 ELSE 1 END,
      place = CASE WHEN x.validity IS NOT DISTINCT FROM numbering THEN x.place ELSE 1 END, validity = numbering, first_validity = coalesce(x.first_validity,numbering)
    WHERE x.connection_id = connection RETURNING * INTO l;
  RETURN l.tries; END $$;

-- Writes ONE message down and moves on past it, in one step. `there`: it stood
-- already, by its number or by its bytes; `over`: the look or the mailbox ended,
-- and nothing was written.
CREATE FUNCTION platform.mail_in_take(connection uuid,holder uuid,numbering bigint,number bigint,said jsonb,files jsonb) RETURNS text
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE l platform.mailbox_looks := north_star_internal.mail_look_held(connection,holder); b platform.mailboxes;
  ours record; made uuid; file record; kept bigint := 0; body bytea; full_up boolean := false; BEGIN
  IF l.connection_id IS NULL OR l.validity IS DISTINCT FROM numbering THEN RETURN 'over'; END IF;
  SELECT * INTO b FROM platform.mailboxes x WHERE x.connection_id = connection;
  -- An email of ours to this very answer: our 128 bits, in this company.
  SELECT m.message_id,m.to_address INTO ours FROM jsonb_array_elements_text(coalesce(said->'answers','[]'::jsonb)) WITH ORDINALITY a(line,n)
    JOIN platform.document_email_mailboxes x ON (x.tenant_id,x.environment_id,x.company_id,x.line_id)=(b.tenant_id,b.environment_id,b.company_id,a.line)
    JOIN platform.document_emails m ON (m.tenant_id,m.environment_id,m.message_id)=(x.tenant_id,x.environment_id,x.message_id)
    ORDER BY a.n LIMIT 1;
  INSERT INTO platform.mail_received (tenant_id,environment_id,company_id,connection_id,validity,uid,digest,start_digest,came_at,written_at,size,
      from_address,from_name,subject,words,notes,sender_check,check_by,automatic,from_own,answers,other_sender,more_files)
    VALUES (b.tenant_id,b.environment_id,b.company_id,connection,numbering,number,said->>'digest',said->>'startDigest',(said->>'cameAt')::timestamptz,(said->>'writtenAt')::timestamptz,
      (said->>'size')::bigint,said->>'from',said->>'fromName',said->>'subject',said->>'words',
      ARRAY(SELECT jsonb_array_elements_text(coalesce(said->'notes','[]'::jsonb))) || CASE WHEN l.first_validity <> numbering THEN ARRAY['renumbered'] ELSE '{}'::text[] END,
      CASE said->>'check' WHEN 'failed' THEN 'failed' WHEN 'passed' THEN CASE WHEN b.checked_by = said->>'checkBy' THEN 'passed' ELSE 'notChecked' END ELSE 'notChecked' END,
      said->>'checkBy',coalesce((said->>'automatic')::boolean,false),
      EXISTS (SELECT FROM platform.mailboxes o WHERE (o.tenant_id,o.environment_id,o.company_id,lower(o.address))=(b.tenant_id,b.environment_id,b.company_id,lower(said->>'from'))),
      ours.message_id,ours.message_id IS NOT NULL AND lower(ours.to_address) IS DISTINCT FROM lower(said->>'from'),coalesce((said->>'moreFiles')::integer,0))
    ON CONFLICT DO NOTHING RETURNING message_id INTO made;
  IF made IS NOT NULL THEN
    kept := coalesce(octet_length(said->>'words'),0);
    FOR file IN SELECT f.value AS one,f.ordinality::integer AS n FROM jsonb_array_elements(coalesce(files,'[]'::jsonb)) WITH ORDINALITY f LOOP
      body := decode(file.one->>'bytes','base64');
      -- The room of this mailbox: over it the text still comes, a file is named.
      IF body IS NOT NULL AND l.kept_bytes + kept + octet_length(body) > b.room_gb * 1073741824::bigint THEN body := NULL; full_up := true; END IF;
      INSERT INTO platform.mail_received_files VALUES (b.tenant_id,b.environment_id,made,file.n,file.one->>'name',file.one->>'type',(file.one->>'size')::bigint,
        body,CASE WHEN body IS NULL THEN coalesce(file.one->>'why','noRoom') END);
      kept := kept + coalesce(octet_length(body),0); END LOOP; END IF;
  UPDATE platform.mailbox_looks x SET place = greatest(x.place,number+1), trying = NULL, tries = 0, kept_bytes = x.kept_bytes + kept,
      -- What stood already, as after a new numbering, takes nothing of the day's room.
      day_count = x.day_count + CASE WHEN made IS NULL THEN 0 ELSE 1 END,
      day_bytes = x.day_bytes + CASE WHEN made IS NULL OR (said->>'size')::bigint > 26214400 THEN 0 ELSE (said->>'size')::bigint END, reason = CASE WHEN full_up THEN 'noRoom' ELSE x.reason END
    WHERE x.connection_id = connection;
  RETURN CASE WHEN made IS NULL THEN 'there' ELSE 'taken' END; END $$;

-- The look is over. `next_number`: everything before it is done with, also what
-- was not there any more. `why`: null, it went well; `more`: there is more now.
CREATE FUNCTION platform.mail_in_end(connection uuid,holder uuid,box bigint,numbering bigint,next_number bigint,why text,more boolean,pause text) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE b platform.mailboxes; l platform.mailbox_looks; BEGIN
  IF pause NOT IN ('signInRefused','hostRefused') THEN RAISE EXCEPTION 'mail.input'; END IF;
  SELECT * INTO b FROM platform.mailboxes x WHERE (x.tenant_id,x.environment_id,x.connection_id)
    =(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),connection) FOR UPDATE;
  SELECT * INTO l FROM platform.mailbox_looks x WHERE x.connection_id = b.connection_id FOR UPDATE;
  IF l.ticket IS DISTINCT FROM holder OR holder IS NULL THEN RETURN false; END IF;
  UPDATE platform.mailbox_looks x SET ticket = NULL, ticket_until = NULL, looked_at = clock_timestamp(),
      place = CASE WHEN next_number IS NULL THEN x.place WHEN x.validity = numbering THEN greatest(x.place,next_number) ELSE next_number END,
      validity = CASE WHEN next_number IS NULL THEN x.validity ELSE numbering END,
      first_validity = coalesce(x.first_validity,CASE WHEN next_number IS NOT NULL THEN numbering END),
      -- The part that checks files was away: this look's own try is given back, and
      -- none that the message earned before.
      tries = CASE WHEN why = 'scannerAway' THEN greatest(0,x.tries - 1) ELSE x.tries END,
      reason = coalesce(why,CASE WHEN x.kept_bytes >= b.room_gb * 1073741824::bigint - 10485760 THEN x.reason END),
      due_at = clock_timestamp() + CASE WHEN why IN ('dayFull','roomOver') THEN interval '1 hour' WHEN why IS NOT NULL THEN interval '5 minutes'
        WHEN more THEN interval '0' ELSE interval '1 minute' END
    WHERE x.connection_id = connection;
  -- Unless its person changed it since the look began.
  IF pause IS NOT NULL THEN
    UPDATE platform.mailboxes o SET revision = o.revision+1, paused = pause, paused_at = clock_timestamp()
      WHERE o.connection_id = connection AND o.paused IS NULL AND o.ended_at IS NULL AND o.revision = box RETURNING * INTO b;
    IF FOUND THEN PERFORM north_star_internal.mail_box_event(b,'paused',pause,NULL); END IF; END IF;
  RETURN true; END $$;

-- ---------------------------------------------------------------------------
-- What a person sees.
-- ---------------------------------------------------------------------------
-- 0459's list of mailboxes, with what one that is read says. Its owner sees that
-- it is there and how it stands, and nothing of what came; whom it may be read by
-- is told to whoever connected it.
DROP FUNCTION north_star_internal.mail_boxes_read(uuid);
CREATE FUNCTION north_star_internal.mail_boxes_read(company uuid)
RETURNS TABLE (connection_id uuid,revision bigint,sender text,address text,sender_name text,signature text,answers_to text,host text,port integer,user_name text,
  stands text,since timestamptz,day_limit integer,handed_today integer,waiting integer,connected_by text,person_here boolean,key_version integer,
  keep_days integer,room_gb integer,starts_hour integer,checked_by text,mine boolean,people jsonb)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); p uuid := north_star_internal.connection_principal(); BEGIN
  IF NOT coalesce(north_star_internal.standing_is_owner(t,e,p),false) THEN RETURN; END IF;
  RETURN QUERY SELECT b.connection_id,b.revision,b.sender,b.address,b.sender_name,b.signature,b.answers_to,b.host,b.port,b.user_name,
      CASE WHEN b.ended_at IS NOT NULL THEN 'ended' WHEN c.status = 'draft' THEN 'needsPasskey'
        ELSE coalesce(b.paused,CASE WHEN b.keep_days IS NOT NULL THEN
            CASE WHEN l.looked_at IS NULL OR l.looked_at < clock_timestamp() - interval '3 hours' THEN 'notRead' ELSE coalesce(l.reason,'reads') END
          WHEN north_star_internal.mail_sender_seen(b) THEN 'live' ELSE 'needsTest' END) END,
      coalesce(b.ended_at,b.paused_at,b.created_at),b.day_limit,
      CASE WHEN b.keep_days IS NULL THEN north_star_internal.mail_handed_today(b) ELSE 0 END,CASE WHEN b.keep_days IS NULL THEN north_star_internal.mail_waiting(b) ELSE 0 END,
      north_star_internal.mail_person_name(b.tenant_id,b.environment_id,b.connected_by),
      north_star_internal.standing_is_owner(b.tenant_id,b.environment_id,b.connected_by),
      (SELECT coalesce(max(s.version),0) FROM platform.connection_secret_slots s WHERE s.connection_id = b.connection_id AND s.slot = 'password'),
      b.keep_days,b.room_gb,b.starts_hour,b.checked_by,b.connected_by = p,
      CASE WHEN b.keep_days IS NOT NULL AND b.connected_by = p THEN (SELECT jsonb_agg(jsonb_build_object('id',a.principal_id,'name',a.display_name,
          'reads',EXISTS (SELECT FROM platform.mailbox_readers r WHERE (r.connection_id,r.principal_id)=(b.connection_id,a.principal_id) AND r.taken_off_at IS NULL)) ORDER BY a.display_name,a.principal_id)
        FROM platform.staff_accounts a WHERE (a.tenant_id,a.environment_id)=(t,e) AND a.principal_id <> p AND a.status = 'active'
          AND NOT north_star_internal.is_not_a_person(t,e,a.principal_id) AND north_star_internal.workflow_person_stands(t,e,a.principal_id,company)) END
    FROM platform.mailboxes b JOIN platform.connections c USING (tenant_id,environment_id,company_id,connection_id)
    LEFT JOIN platform.mailbox_looks l ON l.connection_id = b.connection_id
    WHERE (b.tenant_id,b.environment_id,b.company_id)=(t,e,company); END $$;

-- What came to the mailboxes this person may read, and nothing, not even that
-- there is one, for anybody else. What is over its time is told without words
-- from that moment on. `letters`: how much of each text.
CREATE FUNCTION north_star_internal.mail_in_read(company uuid,since date,messages uuid[],records uuid[],letters integer DEFAULT 10001)
RETURNS TABLE (message_id uuid,connection_id uuid,mailbox text,came_at timestamptz,from_address text,from_name text,subject text,words text,size bigint,notes text[],
  sender_check text,check_by text,automatic boolean,from_own boolean,other_sender boolean,entity_id text,record_id uuid,files jsonb,more_files integer,blanked boolean,
  copy_of timestamptz,before_passkey boolean)
LANGUAGE sql STABLE ROWS 1000 SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET jit = off AS $$
  WITH me AS MATERIALIZED (SELECT north_star_internal.trusted_tenant_id() AS t,north_star_internal.trusted_environment_id() AS e,north_star_internal.connection_principal() AS p)
  , mine AS MATERIALIZED (SELECT b.connection_id,b.address,b.keep_days,north_star_internal.mail_read_since(b.connection_id) AS began FROM me JOIN platform.mailboxes b
      ON (b.tenant_id,b.environment_id,b.company_id)=(me.t,me.e,company) AND b.keep_days IS NOT NULL
      WHERE north_star_internal.mail_may_read(me.t,me.e,me.p,b.connection_id))
  SELECT m.message_id,m.connection_id,b.address,m.came_at,CASE WHEN k.kept THEN m.from_address END,CASE WHEN k.kept THEN m.from_name END,CASE WHEN k.kept THEN m.subject END,
      CASE WHEN k.kept THEN left(m.words,letters) END,m.size,m.notes,m.sender_check,CASE WHEN k.kept THEN m.check_by END,m.automatic,m.from_own,m.other_sender,
      o.entity_id,o.record_id,
      (SELECT jsonb_agg(jsonb_build_object('no',f.file_no,'name',CASE WHEN k.kept THEN f.file_name END,'type',CASE WHEN k.kept THEN f.content_type END,'size',f.size,
          'why',CASE WHEN k.kept THEN f.why ELSE 'blanked' END) ORDER BY f.file_no)
        FROM platform.mail_received_files f WHERE (f.tenant_id,f.environment_id,f.message_id)=(m.tenant_id,m.environment_id,m.message_id)),
      m.more_files,NOT k.kept,
      (SELECT min(z.came_at) FROM platform.mail_received z WHERE z.connection_id = m.connection_id AND z.start_digest = m.start_digest AND (z.taken_at,z.message_id) < (m.taken_at,m.message_id)),
      'renumbered' = ANY(m.notes) AND (m.written_at IS NULL OR m.written_at < b.began)
    FROM me JOIN platform.mail_received m ON (m.tenant_id,m.environment_id,m.company_id)=(me.t,me.e,company)
    JOIN mine b ON b.connection_id = m.connection_id
    CROSS JOIN LATERAL (SELECT m.blanked_at IS NULL AND m.taken_at > clock_timestamp() - make_interval(days => b.keep_days) AS kept) k
    LEFT JOIN platform.document_emails o ON (o.tenant_id,o.environment_id,o.message_id)=(m.tenant_id,m.environment_id,m.answers)
    WHERE (since IS NULL OR m.came_at >= since) AND (messages IS NULL OR m.message_id = ANY(messages)) AND (records IS NULL OR o.record_id = ANY(records)) $$;

-- ---------------------------------------------------------------------------
-- Nothing to PUBLIC; each function to the one login of the owner's list.
-- ---------------------------------------------------------------------------
DO $access$ DECLARE routine regprocedure; BEGIN
  FOR routine IN SELECT p.oid::regprocedure FROM pg_proc p JOIN pg_namespace n ON p.pronamespace = n.oid
    WHERE n.nspname IN ('north_star_internal','platform') AND left(p.proname,5) = 'mail_' LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC',routine); END LOOP; END $access$;
GRANT EXECUTE ON FUNCTION platform.mail_box_words(uuid,uuid,bigint,jsonb), platform.mail_readers_put(uuid,uuid,uuid,boolean),
  platform.mail_in_blank(uuid,uuid,uuid,boolean) TO north_star_runtime;
GRANT EXECUTE ON FUNCTION north_star_internal.mail_boxes_read(uuid), north_star_internal.mail_in_read(uuid,date,uuid[],uuid[],integer) TO north_star_module_runtime;
GRANT EXECUTE ON FUNCTION platform.connection_secret_read(uuid,uuid,text), platform.mail_in_due(), platform.mail_in_begin(uuid),
  platform.mail_in_try(uuid,uuid,bigint,bigint), platform.mail_in_take(uuid,uuid,bigint,bigint,jsonb,jsonb),
  platform.mail_in_end(uuid,uuid,bigint,bigint,bigint,text,boolean,text) TO north_star_mail_reader;
