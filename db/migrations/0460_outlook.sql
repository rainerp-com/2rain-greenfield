-- MAIL-1, slice 2: a mailbox at Microsoft (Outlook), signed in to there.
--
-- THE WAY THERE AND BACK. The owner of the company begins it, and only the same
-- person ends it, once, within ten minutes. The pages keep the code that came
-- back SEALED and can turn it into nothing: only the mail process, which holds
-- the secret of the one registered app, makes a key of it and says which account
-- and address Microsoft named. After that the mailbox waits for the passkey of
-- 0459 like any other.
--
-- Another account never takes the place of the one that was connected. An address
-- is only ever the one Microsoft named; that proves that Microsoft said it, not
-- that emails come from it. So no paper goes before the owner said which sender
-- they saw on a test (0459, `mail_sender_seen`).
CREATE OR REPLACE FUNCTION north_star_internal.connection_key_logins() RETURNS TABLE (connector_id text,key_login name)
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  VALUES ('mail-server'::text,'north_star_mail_worker'::name),('mail-outlook','north_star_mail_worker')
  UNION ALL SELECT s.connector_id,'north_star_rows_worker'::name FROM platform.outside_services s $$;

CREATE TABLE platform.mail_sign_ins (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL, sign_in_id uuid NOT NULL,
  -- The mailbox it is for: one that is there and signs in again, or a new one.
  connection_id uuid NOT NULL, again boolean NOT NULL,
  principal_id uuid NOT NULL,
  state_digest bytea NOT NULL UNIQUE CHECK (octet_length(state_digest) = 32),
  nonce text NOT NULL CHECK (nonce ~ '^[A-Za-z0-9_-]{20,100}$'),
  words jsonb NOT NULL CHECK (jsonb_typeof(words) = 'object' AND octet_length(words::text) <= 8192),
  -- Sealed by the host for this sign-in; emptied when it ends.
  verifier jsonb, code jsonb,
  begun_at timestamptz NOT NULL DEFAULT clock_timestamp(), returned_at timestamptz, taken_at timestamptz, ended_at timestamptz,
  outcome text CHECK (outcome IN ('connected','refused','noAddress','otherAccount','taken','notReached','appRefused')),
  CHECK ((ended_at IS NULL) = (outcome IS NULL)),
  CHECK (ended_at IS NULL OR (verifier IS NULL AND code IS NULL)),
  PRIMARY KEY (tenant_id,environment_id,company_id,sign_in_id)
);
CREATE INDEX mail_sign_ins_returned ON platform.mail_sign_ins (returned_at) WHERE returned_at IS NOT NULL AND taken_at IS NULL;
ALTER TABLE platform.mail_sign_ins ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.mail_sign_ins FORCE ROW LEVEL SECURITY;
CREATE POLICY scoped ON platform.mail_sign_ins USING (
  tenant_id = nullif(current_setting('north_star.tenant_id',true),'')::uuid AND
  environment_id = nullif(current_setting('north_star.environment_id',true),'')::uuid);
REVOKE ALL ON platform.mail_sign_ins FROM PUBLIC;
CREATE TRIGGER no_delete BEFORE DELETE OR TRUNCATE ON platform.mail_sign_ins
  FOR EACH STATEMENT EXECUTE FUNCTION platform.refuse_staff_audit_change();
CREATE TRIGGER standing_never_a_person BEFORE INSERT OR UPDATE OF principal_id ON platform.mail_sign_ins
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.standing_never_a_person('principal_id');

CREATE FUNCTION platform.mail_sign_in_begin(company uuid,sign_in uuid,connection uuid,once_again boolean,state_key bytea,said_nonce text,said jsonb,sealed_verifier jsonb) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  p uuid := north_star_internal.mail_owner(company); b platform.mailboxes; BEGIN
  SELECT * INTO b FROM platform.mailboxes x WHERE (x.tenant_id,x.environment_id,x.company_id,x.connection_id)=(t,e,company,connection) AND x.ended_at IS NULL;
  IF once_again IS DISTINCT FROM (b.connection_id IS NOT NULL) OR (once_again AND b.sender <> 'outlook') THEN RAISE EXCEPTION 'mail.mailboxChanged'; END IF;
  IF NOT once_again AND (north_star_internal.mail_box_sends(t,e,company)).connection_id IS NOT NULL THEN RAISE EXCEPTION 'mail.mailboxThere'; END IF;
  <<add>> BEGIN
    INSERT INTO platform.mail_sign_ins (tenant_id,environment_id,company_id,sign_in_id,connection_id,again,principal_id,state_digest,nonce,words,verifier)
      VALUES (t,e,company,sign_in,connection,once_again,p,state_key,said_nonce,said,sealed_verifier);
  EXCEPTION WHEN check_violation OR not_null_violation OR unique_violation THEN RAISE EXCEPTION 'mail.input'; END; END $$;

-- Back from there: the same person, still the owner, once, in time. One answer
-- for everything that is not so.
CREATE FUNCTION platform.mail_sign_in_use(company uuid,sign_in uuid,state_key bytea,sealed_code jsonb) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); p uuid := north_star_internal.connection_principal(); BEGIN
  IF sealed_code IS NULL OR NOT coalesce(north_star_internal.standing_is_owner(t,e,p),false) THEN RETURN false; END IF;
  UPDATE platform.mail_sign_ins s SET returned_at = clock_timestamp(), code = sealed_code
    WHERE (s.tenant_id,s.environment_id,s.company_id,s.sign_in_id,s.state_digest,s.principal_id)=(t,e,company,sign_in,state_key,p)
      AND s.returned_at IS NULL AND s.ended_at IS NULL AND s.begun_at > clock_timestamp() - interval '10 minutes';
  RETURN FOUND; END $$;

-- The mail process takes each that came back once: a code works once, so one that
-- was taken and not ended is begun again by the person, never by a program.
CREATE FUNCTION platform.mail_sign_in_take() RETURNS TABLE (tenant_id uuid,environment_id uuid,company_id uuid,sign_in_id uuid,connection_id uuid,again boolean,
  nonce text,verifier jsonb,code jsonb,key_version integer)
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  WITH due AS (SELECT s.sign_in_id FROM platform.mail_sign_ins s WHERE s.returned_at > clock_timestamp() - interval '10 minutes' AND s.taken_at IS NULL
      ORDER BY s.returned_at LIMIT 20 FOR UPDATE SKIP LOCKED)
  UPDATE platform.mail_sign_ins s SET taken_at = clock_timestamp() FROM due WHERE s.sign_in_id = due.sign_in_id
    RETURNING s.tenant_id,s.environment_id,s.company_id,s.sign_in_id,s.connection_id,s.again,s.nonce,s.verifier,s.code,
      (SELECT coalesce(max(k.version),0)+1 FROM platform.connection_secret_slots k WHERE (k.connection_id,k.slot)=(s.connection_id,'refresh')) $$;

-- What became of it. `account` is tenant and person as Microsoft's signed token
-- says them, `address` what it names; neither was ever typed.
CREATE FUNCTION platform.mail_sign_in_done(company uuid,sign_in uuid,became text,account text,address text,next_version integer,
  sealed_kek text,sealed_nonce bytea,sealed_ciphertext bytea) RETURNS text
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  s platform.mail_sign_ins; b platform.mailboxes; waiting record; BEGIN
  SELECT * INTO s FROM platform.mail_sign_ins x WHERE (x.tenant_id,x.environment_id,x.company_id,x.sign_in_id)=(t,e,company,sign_in) FOR UPDATE;
  IF s.taken_at IS NULL OR s.ended_at IS NOT NULL THEN RAISE EXCEPTION 'mail.signInGone'; END IF;
  -- The seat may have gone while Microsoft was asked.
  IF became = 'connected' AND NOT north_star_internal.standing_is_owner(t,e,s.principal_id) THEN became := 'refused'; END IF;
  IF became = 'connected' AND s.again THEN
    SELECT * INTO b FROM platform.mailboxes x WHERE x.connection_id = s.connection_id AND x.ended_at IS NULL FOR UPDATE;
    IF b.connection_id IS NULL THEN became := 'refused';
    ELSIF (SELECT c.account_ref FROM platform.connections c WHERE c.connection_id = s.connection_id) IS DISTINCT FROM account THEN became := 'otherAccount';
    ELSE
      PERFORM north_star_internal.mail_box_seal(b,'refresh',sealed_kek,sealed_nonce,sealed_ciphertext,next_version);
      UPDATE platform.mailboxes x SET revision = x.revision+1, paused = CASE WHEN x.paused = 'personLeft' THEN x.paused END,
          paused_at = CASE WHEN x.paused = 'personLeft' THEN x.paused_at END WHERE x.connection_id = s.connection_id RETURNING * INTO b;
      PERFORM north_star_internal.mail_box_event(b,'password',NULL,s.principal_id); END IF;
  ELSIF became = 'connected' THEN
    <<add>> BEGIN
      -- One that never got its passkey makes way, as in 0459.
      FOR waiting IN SELECT x.connection_id FROM platform.mailboxes x WHERE (x.tenant_id,x.environment_id,x.company_id)=(t,e,company) AND x.ended_at IS NULL
          AND NOT EXISTS (SELECT FROM platform.mailbox_events v WHERE v.connection_id = x.connection_id AND v.what = 'connected') FOR UPDATE LOOP
        UPDATE platform.connection_secret_slots k SET retired_at = clock_timestamp() WHERE k.connection_id = waiting.connection_id AND k.retired_at IS NULL;
        UPDATE platform.mailboxes x SET revision = x.revision+1, ended_at = clock_timestamp() WHERE x.connection_id = waiting.connection_id RETURNING * INTO b;
        PERFORM north_star_internal.mail_connection_status(b,'revoked',s.principal_id);
        PERFORM north_star_internal.mail_box_event(b,'ended',NULL,s.principal_id); END LOOP;
      INSERT INTO platform.connections(tenant_id,environment_id,company_id,connection_id,connector_id,contract_version,account_ref,created_by)
        VALUES (t,e,company,s.connection_id,'mail-outlook',1,account,s.principal_id);
      INSERT INTO platform.mailboxes(tenant_id,environment_id,company_id,connection_id,sender,address,sender_name,signature,answers_to,day_limit,connected_by)
        VALUES (t,e,company,s.connection_id,'outlook',address,s.words->>'name',s.words->>'signature',s.words->>'answersTo',
          coalesce((s.words->>'dayLimit')::integer,200),s.principal_id) RETURNING * INTO b;
      INSERT INTO platform.connections_history(tenant_id,environment_id,company_id,connection_id,revision,status,principal_id)
        VALUES (t,e,company,s.connection_id,1,'draft',s.principal_id);
      PERFORM north_star_internal.mail_box_seal(b,'refresh',sealed_kek,sealed_nonce,sealed_ciphertext,1);
      PERFORM north_star_internal.mail_box_event(b,'filledIn',NULL,s.principal_id);
    EXCEPTION WHEN unique_violation THEN became := 'taken'; WHEN check_violation OR not_null_violation THEN became := 'noAddress'; END; END IF;
  UPDATE platform.mail_sign_ins x SET ended_at = clock_timestamp(), outcome = became, verifier = NULL, code = NULL WHERE x.sign_in_id = sign_in;
  RETURN became; END $$;

-- Outlook takes an email in one call of 4,000,000 bytes, and the file is written
-- twice in base64 on the way: one of 2,000,000 bytes and more does not fit, and
-- the person is told at the yes, not after it. A test has no file.
CREATE OR REPLACE FUNCTION north_star_internal.document_email_from(b platform.mailboxes,message uuid) RETURNS void
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF NOT north_star_internal.mail_sender_seen(b) AND EXISTS (SELECT FROM platform.document_emails m
      WHERE (m.tenant_id,m.environment_id,m.message_id)=(b.tenant_id,b.environment_id,message) AND m.purpose = 'paper') THEN
    RAISE EXCEPTION 'openItem.emailSenderNotSeen'; END IF;
  IF b.sender = 'outlook' AND EXISTS (SELECT FROM platform.document_emails m JOIN platform.document_blobs f
      ON (f.tenant_id,f.environment_id,f.owner_scope,f.digest)=(m.tenant_id,m.environment_id,m.company_id::text,m.digest)
      WHERE (m.tenant_id,m.environment_id,m.message_id)=(b.tenant_id,b.environment_id,message) AND f.byte_length >= 2000000) THEN
    RAISE EXCEPTION 'openItem.emailFileTooLarge'; END IF;
  INSERT INTO platform.document_email_mailboxes VALUES (b.tenant_id,b.environment_id,message,b.company_id,b.connection_id,b.address,b.sender_name,b.signature,b.answers_to,
    left(encode(sha256(uuid_send(gen_random_uuid()) || uuid_send(gen_random_uuid())),'hex'),32)); END $$;

-- 0150's writer, for each login of the list too: the guard on the table asks
-- whether the kind is its own. A person's way is as it was.
CREATE OR REPLACE FUNCTION platform.connection_secret_put(scope_company uuid, scope_connection uuid, scope_slot text,
  next_version integer, sealed_kek text, sealed_nonce bytea, sealed_ciphertext bytea) RETURNS text
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE c platform.connections; latest integer; BEGIN
  IF NOT EXISTS (SELECT FROM north_star_internal.connection_key_logins() k WHERE k.key_login = session_user) THEN
    PERFORM north_star_internal.connection_guard(scope_company,'work'); END IF;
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

-- What a sign-in came to, for the person who began it and nobody else.
CREATE FUNCTION platform.mail_sign_in_told(company uuid,sign_in uuid) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(CASE WHEN s.outcome = 'connected' AND s.again THEN 'goesOn' ELSE s.outcome END,CASE WHEN s.begun_at <= clock_timestamp() - interval '20 minutes' THEN 'over' WHEN s.returned_at IS NULL THEN 'begun' ELSE 'asking' END)
    FROM platform.mail_sign_ins s WHERE (s.tenant_id,s.environment_id,s.company_id,s.sign_in_id,s.principal_id)
      =(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),company,sign_in,north_star_internal.connection_principal()) $$;

DO $access$ DECLARE routine regprocedure; BEGIN
  FOR routine IN SELECT p.oid::regprocedure FROM pg_proc p JOIN pg_namespace n ON p.pronamespace = n.oid
    WHERE n.nspname = 'platform' AND left(p.proname,13) = 'mail_sign_in_' LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC',routine); END LOOP; END $access$;
GRANT EXECUTE ON FUNCTION platform.mail_sign_in_begin(uuid,uuid,uuid,boolean,bytea,text,jsonb,jsonb), platform.mail_sign_in_use(uuid,uuid,bytea,jsonb),
  platform.mail_sign_in_told(uuid,uuid) TO north_star_runtime;
GRANT EXECUTE ON FUNCTION platform.mail_sign_in_take(), platform.mail_sign_in_done(uuid,uuid,text,text,text,integer,text,bytea,bytea),
  platform.connection_secret_put(uuid,uuid,text,integer,text,bytea,bytea) TO north_star_mail_worker;
