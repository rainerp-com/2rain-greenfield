-- MAIL-2, slice 2: an email that comes to a mailbox of the company starts a workflow.
--
-- WHAT may start is approved with the workflow (`workflow_definitions.mail`): the
-- conditions, and what it takes although nobody vouches for it. AT WHICH mailbox
-- is a row of the shared schedule store without a time: whose it is, pausing,
-- ending and who looks after it are START-1's own (0418), and so is every right
-- of its run: those of that person today, cut to what was approved. One question
-- more, asked at the start, before every step and at every write: whether that
-- person may read the mailbox.
--
-- DECIDED ONCE, WHEN IT CAME: in the transaction that writes the message down, one
-- row for each workflow it fits. ONE START for each row: the run and the row's
-- mark stand in one transaction, and a key stands behind them.
--
-- A SHARE OF ITS OWN. Mail starts nothing that would reach a limit of 0067: under
-- 0067's own lock its limits and the share of mail are asked before anything is
-- handed out. What is over it waits in its own row, so a flood of mail stops only
-- what begins with mail, and one workflow that is full stops no other.

-- ---------------------------------------------------------------------------
-- The definition: how an email may start it.
-- ---------------------------------------------------------------------------
ALTER TABLE platform.workflow_definitions
  ADD COLUMN mail jsonb CHECK (mail IS NULL OR (jsonb_typeof(mail) = 'object' AND octet_length(mail::text) <= 32768)),
  ADD CONSTRAINT workflow_definitions_mail CHECK ((event_type = 'northstar.runtime:event.mail-received') = (mail IS NOT NULL)
    AND (mail IS NULL OR num_nonnulls(record_type,to_state,from_state,fact_id,field_id,schedule,condition,clock) = 0));
-- 0418's bodies, each with what an email needs more. Whichever is not the one that
-- is expected here stops this migration.
CREATE FUNCTION north_star_internal.body_with(routine regprocedure,VARIADIC pairs text[]) RETURNS text
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE body text := pg_get_functiondef(routine); BEGIN
  FOR n IN 1..cardinality(pairs) BY 2 LOOP
    IF length(body) - length(replace(body,pairs[n],'')) <> length(pairs[n]) THEN
      RAISE EXCEPTION 'the text of % is not the one expected: %',routine,left(pairs[n],60); END IF;
    body := replace(body,pairs[n],pairs[n+1]); END LOOP;
  RETURN body; END $$;
DO $$ BEGIN
  EXECUTE north_star_internal.body_with('platform.workflow_definition_digest(platform.workflow_definitions)',
    'ELSE jsonb_build_array(definition.clock) END)::text',
    'ELSE jsonb_build_array(definition.clock) END
    || CASE WHEN definition.mail IS NULL THEN ''[]''::jsonb
            ELSE jsonb_build_array(definition.mail) END)::text');
  EXECUTE north_star_internal.body_with('platform.workflow_bind_release_approval()',
    'ELSE jsonb_build_object(''clock'', d.clock) END)',
    'ELSE jsonb_build_object(''clock'', d.clock) END
           || CASE WHEN d.mail IS NULL THEN ''{}''::jsonb
                   ELSE jsonb_build_object(''mail'', d.mail) END)'); END $$;

-- ---------------------------------------------------------------------------
-- The start: a schedule without a time, at one mailbox.
-- ---------------------------------------------------------------------------
ALTER TABLE platform.schedules DROP CONSTRAINT schedules_active_next,
  ADD CONSTRAINT schedules_active_next CHECK (state <> 'active' OR next_key IS NOT NULL OR payload ? 'mailbox'),
  ADD CONSTRAINT schedules_mailbox CHECK (NOT payload ? 'mailbox' OR (kind = 'start.workflow' AND next_key IS NULL AND NOT payload ? 'press'));
CREATE INDEX schedules_of_mailbox ON platform.schedules ((payload->>'mailbox')) WHERE payload ? 'mailbox' AND state <> 'ended';

-- A run by an email names the start and the message, and no day.
ALTER TABLE platform.workflow_instances ADD COLUMN mail_id uuid,
  DROP CONSTRAINT workflow_instances_trigger_source,
  ADD CONSTRAINT workflow_instances_trigger_source CHECK (CASE WHEN mail_id IS NOT NULL THEN
      schedule_id IS NOT NULL AND schedule_day IS NULL AND planned_at IS NOT NULL AND late IS NULL AND once_of IS NULL AND outbox_id IS NULL
      AND event_id IS NULL AND receipt_id IS NULL AND creation_occurrence_id IS NULL AND causation_depth = 0
      AND trigger_record_id IS NULL AND record_type IS NULL
    WHEN schedule_id IS NOT NULL THEN
      schedule_day IS NOT NULL AND planned_at IS NOT NULL AND late IS NOT NULL AND outbox_id IS NULL AND event_id IS NULL
      AND receipt_id IS NULL AND creation_occurrence_id IS NULL AND causation_depth = 0
      AND (trigger_record_id IS NULL) = (record_type IS NULL)
    ELSE schedule_day IS NULL AND planned_at IS NULL AND late IS NULL AND once_of IS NULL AND trigger_record_id IS NOT NULL AND (
      (outbox_id IS NOT NULL AND receipt_id = trigger_record_id AND record_type IS NULL
        AND creation_occurrence_id IS NULL AND causation_depth = 0)
      OR (outbox_id IS NULL AND receipt_id IS NULL AND record_type IS NOT NULL
        AND creation_occurrence_id IS NOT NULL)) END),
  ADD CONSTRAINT workflow_instances_mail FOREIGN KEY (tenant_id,environment_id,mail_id) REFERENCES platform.mail_received (tenant_id,environment_id,message_id);
-- 0418's key holds a day; a run by an email has none, so that key never sees two.
DROP INDEX platform.workflow_instances_clock_start_key;
CREATE UNIQUE INDEX workflow_instances_clock_start_key ON platform.workflow_instances
  (tenant_id,environment_id,schedule_id,schedule_day,trigger_record_id) NULLS NOT DISTINCT WHERE schedule_id IS NOT NULL AND mail_id IS NULL;
CREATE UNIQUE INDEX workflow_instances_mail_once ON platform.workflow_instances
  (tenant_id,environment_id,legal_entity_id,workflow_id,mail_id) WHERE mail_id IS NOT NULL;

-- What became of one email for one workflow that begins at its mailbox.
CREATE TABLE platform.mail_starts (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL, connection_id uuid NOT NULL,
  message_id uuid NOT NULL, workflow_id text NOT NULL, schedule_id uuid NOT NULL,
  became text NOT NULL CHECK (became IN ('waits','started','copy','older','checkFailed','notChecked','automatic','own','paused','ended','holder','noRight','otherVersion','gone','failed')),
  tries integer NOT NULL DEFAULT 0, due_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  came_at timestamptz NOT NULL, decided_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id,environment_id,message_id,workflow_id),
  FOREIGN KEY (tenant_id,environment_id,message_id) REFERENCES platform.mail_received (tenant_id,environment_id,message_id),
  FOREIGN KEY (tenant_id,environment_id,company_id,schedule_id) REFERENCES platform.schedules (tenant_id,environment_id,company_id,schedule_id)
);
CREATE INDEX mail_starts_waiting ON platform.mail_starts (tenant_id,environment_id,workflow_id,connection_id,came_at) WHERE became = 'waits';
CREATE INDEX mail_starts_of ON platform.mail_starts (tenant_id,environment_id,company_id,workflow_id,decided_at);
ALTER TABLE platform.mail_starts ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.mail_starts FORCE ROW LEVEL SECURITY;
CREATE POLICY scoped ON platform.mail_starts USING (
  tenant_id = nullif(current_setting('north_star.tenant_id',true),'')::uuid AND
  environment_id = nullif(current_setting('north_star.environment_id',true),'')::uuid);
REVOKE ALL ON platform.mail_starts FROM PUBLIC;
CREATE TRIGGER no_delete BEFORE DELETE OR TRUNCATE ON platform.mail_starts
  FOR EACH STATEMENT EXECUTE FUNCTION platform.refuse_staff_audit_change();

-- Whether an email fits what a workflow was approved for: null, it does not and
-- nothing is said of it; `waits`, it starts; else why it starts nothing. Every
-- condition has to hold; letter case does not count. It is a copy where the same
-- email came before and waits or started for this very workflow; after a new
-- numbering whatever stood before is enough, or a moved mailbox would start anew.
CREATE FUNCTION north_star_internal.mail_fits(m platform.mail_received,workflow text,asks jsonb) RETURNS text
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE wants jsonb := coalesce(asks->'where','{}'::jsonb); takes jsonb := coalesce(asks->'takes','[]'::jsonb); has_file boolean; BEGIN
  IF asks IS NULL OR m.blanked_at IS NOT NULL OR 'unreadable' = ANY(m.notes) THEN RETURN NULL; END IF;
  IF wants ? 'sender' AND NOT EXISTS (SELECT FROM jsonb_array_elements_text(wants->'sender') s
      WHERE CASE WHEN left(s,1) = '@' THEN right(lower(m.from_address),char_length(s)) = lower(s) ELSE lower(m.from_address) = lower(s) END) THEN RETURN NULL; END IF;
  IF wants ? 'subject' AND NOT EXISTS (SELECT FROM jsonb_array_elements_text(wants->'subject') s
      WHERE strpos(lower(coalesce(m.subject,'')),lower(s)) > 0) THEN RETURN NULL; END IF;
  IF wants ? 'text' AND NOT EXISTS (SELECT FROM jsonb_array_elements_text(wants->'text') s
      WHERE strpos(lower(coalesce(m.words,'')),lower(s)) > 0) THEN RETURN NULL; END IF;
  IF wants ? 'files' THEN
    has_file := EXISTS (SELECT FROM platform.mail_received_files f WHERE (f.tenant_id,f.environment_id,f.message_id)=(m.tenant_id,m.environment_id,m.message_id) AND f.bytes IS NOT NULL);
    IF has_file IS DISTINCT FROM (wants->>'files' = 'with') THEN RETURN NULL; END IF; END IF;
  RETURN CASE
    WHEN EXISTS (SELECT FROM platform.mail_received z WHERE z.connection_id = m.connection_id AND z.start_digest = m.start_digest
      AND (z.taken_at,z.message_id) < (m.taken_at,m.message_id)
      AND ('renumbered' = ANY(m.notes) OR EXISTS (SELECT FROM platform.mail_starts x
        WHERE (x.tenant_id,x.environment_id,x.message_id,x.workflow_id)=(z.tenant_id,z.environment_id,z.message_id,workflow) AND x.became IN ('waits','started')))) THEN 'copy'
    WHEN 'renumbered' = ANY(m.notes) AND (m.written_at IS NULL OR m.written_at < north_star_internal.mail_read_since(m.connection_id)) THEN 'older'
    WHEN m.sender_check = 'failed' AND NOT takes ? 'failedCheck' THEN 'checkFailed'
    WHEN m.sender_check = 'notChecked' AND wants ? 'sender' AND NOT takes ? 'notChecked' THEN 'notChecked'
    WHEN m.automatic AND NOT takes ? 'automatic' THEN 'automatic'
    WHEN m.from_own AND NOT takes ? 'own' THEN 'own'
    ELSE 'waits' END; END $$;
CREATE FUNCTION north_star_internal.mail_asked_by(t uuid,e uuid,workflow text) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT d.mail FROM platform.active_release_pointers p JOIN platform.workflow_definitions d USING (tenant_id,environment_id,release_id)
    WHERE (p.tenant_id,p.environment_id,d.workflow_id)=(t,e,workflow) $$;
-- With the message, in one transaction (`mail_in_take`).
CREATE FUNCTION north_star_internal.mail_starts_decide(message uuid) RETURNS void
LANGUAGE sql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
  INSERT INTO platform.mail_starts (tenant_id,environment_id,company_id,connection_id,message_id,workflow_id,schedule_id,became,came_at)
    SELECT m.tenant_id,m.environment_id,m.company_id,m.connection_id,m.message_id,s.payload #>> '{starts,id}',s.schedule_id,
        CASE WHEN f.fits = 'waits' AND s.state = 'paused' THEN 'paused' WHEN f.fits = 'waits' AND s.state <> 'active' THEN 'holder' ELSE f.fits END,m.came_at
      FROM platform.mail_received m JOIN platform.schedules s ON (s.tenant_id,s.environment_id,s.company_id)=(m.tenant_id,m.environment_id,m.company_id)
        AND s.payload->>'mailbox' = m.connection_id::text AND s.state <> 'ended'
      CROSS JOIN LATERAL (SELECT north_star_internal.mail_fits(m,s.payload #>> '{starts,id}',north_star_internal.mail_asked_by(m.tenant_id,m.environment_id,s.payload #>> '{starts,id}')) AS fits) f
      WHERE m.message_id = message AND f.fits IS NOT NULL
    ON CONFLICT DO NOTHING $$;
DO $$ BEGIN
  EXECUTE north_star_internal.body_with('platform.mail_in_take(uuid,uuid,bigint,bigint,jsonb,jsonb)',
    'kept := kept + coalesce(octet_length(body),0); END LOOP; END IF;',
    'kept := kept + coalesce(octet_length(body),0); END LOOP;
    PERFORM north_star_internal.mail_starts_decide(made); END IF;'); END $$;

-- 0418's question whether a clock may be set, for a start at a mailbox: the same
-- people, on a workflow that an email may start, and they read that mailbox.
CREATE FUNCTION north_star_internal.mail_start_set() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF EXISTS (SELECT FROM north_star_internal.staff_store_mode WHERE mode = 'pilot')
     OR NOT north_star_internal.workflow_clock_may(NEW.tenant_id,NEW.environment_id,NEW.owner_principal_id,NEW.company_id,NEW.payload #>> '{starts,id}')
     OR NOT EXISTS (SELECT FROM platform.mailboxes b WHERE (b.tenant_id,b.environment_id,b.company_id,b.connection_id::text)
       =(NEW.tenant_id,NEW.environment_id,NEW.company_id,NEW.payload->>'mailbox') AND b.ended_at IS NULL
       AND north_star_internal.mail_may_read(b.tenant_id,b.environment_id,NEW.owner_principal_id,b.connection_id)) THEN
    RAISE EXCEPTION 'schedule.unavailable'; END IF;
  IF NEW.payload #>> '{starts,kind}' IS DISTINCT FROM 'workflow'
     OR north_star_internal.mail_asked_by(NEW.tenant_id,NEW.environment_id,NEW.payload #>> '{starts,id}') IS NULL THEN
    RAISE EXCEPTION 'schedule.startRefused'; END IF;
  RETURN NEW; END $$;
DROP TRIGGER workflow_clock_set ON platform.schedules;
CREATE TRIGGER workflow_clock_set BEFORE INSERT OR UPDATE OF revision ON platform.schedules
  FOR EACH ROW WHEN (NEW.kind = 'start.workflow' AND NOT NEW.payload ? 'mailbox') EXECUTE FUNCTION north_star_internal.workflow_clock_set();
CREATE TRIGGER mail_start_set BEFORE INSERT OR UPDATE OF revision ON platform.schedules
  FOR EACH ROW WHEN (NEW.payload ? 'mailbox') EXECUTE FUNCTION north_star_internal.mail_start_set();

-- A person says at which mailbox a workflow begins (`key` names the new start, and
-- `instead` ends the one that was shown), or lets their own go on (`key` alone).
CREATE FUNCTION platform.mail_start_put(company uuid,workflow text,key uuid,mailbox uuid,instead uuid) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  p uuid := north_star_internal.address_principal(); s platform.schedules; said jsonb; BEGIN
  IF p IS NULL OR key IS NULL OR NOT north_star_internal.schedule_member(company) THEN RAISE EXCEPTION 'schedule.unavailable'; END IF;
  IF mailbox IS NULL THEN
    s := north_star_internal.schedule_own(company,key);
    IF NOT s.payload ? 'mailbox' OR s.state <> 'paused' OR s.payload #>> '{starts,id}' IS DISTINCT FROM workflow THEN RAISE EXCEPTION 'schedule.notActive'; END IF;
    UPDATE platform.schedules x SET state = 'active' WHERE (x.tenant_id,x.environment_id,x.company_id,x.schedule_id)=(t,e,company,key);
    INSERT INTO platform.schedule_actions (tenant_id,environment_id,company_id,schedule_id,action,previous_state,actor_principal_id)
      VALUES (t,e,company,key,'resume',s.state,p);
    RETURN; END IF;
  IF instead IS NOT NULL THEN PERFORM platform.schedule_end(company,instead); END IF;
  said := jsonb_build_object('starts',jsonb_build_object('kind','workflow','id',workflow),'overlap','beside','mailbox',mailbox);
  INSERT INTO platform.schedules (tenant_id,environment_id,company_id,schedule_id,kind,owner_principal_id,revision,recurrence,payload,state,armed_at)
    VALUES (t,e,company,key,'start.workflow',p,1,'{}',said,'active',transaction_timestamp());
  INSERT INTO platform.schedule_revisions (tenant_id,environment_id,company_id,schedule_id,revision,recurrence,payload,actor_principal_id)
    VALUES (t,e,company,key,1,'{}',said,p); END $$;

-- ---------------------------------------------------------------------------
-- Starting, one at a time.
-- ---------------------------------------------------------------------------
CREATE FUNCTION north_star_internal.mail_start_became(m platform.mail_starts,what text) RETURNS void
LANGUAGE sql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
  UPDATE platform.mail_starts x SET became = what, decided_at = clock_timestamp()
    WHERE (x.tenant_id,x.environment_id,x.message_id,x.workflow_id)=(m.tenant_id,m.environment_id,m.message_id,m.workflow_id) $$;
-- The next start, already marked: the worker makes its run in this very
-- transaction, and what does not commit was never marked. None: nothing waits, or
-- a limit is reached. Under the lock of 0067 every limit of 0067 is asked before,
-- so its trigger puts no start of an email off.
CREATE FUNCTION platform.mail_start_next() RETURNS TABLE (message_id uuid,workflow_id text,schedule_id uuid,company_id uuid)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
#variable_conflict use_column
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  limits north_star_internal.workflow_start_limits%ROWTYPE; share integer; every record; lane record; m platform.mail_starts; mail platform.mail_received;
  s platform.schedules; b platform.mailboxes; why text; BEGIN
  IF current_setting('transaction_isolation') <> 'read committed' THEN RAISE EXCEPTION 'workflow capacity requires read committed'; END IF;
  IF EXISTS (SELECT FROM north_star_internal.staff_store_mode WHERE mode = 'pilot')
     OR NOT EXISTS (SELECT FROM platform.mail_starts x WHERE (x.tenant_id,x.environment_id)=(t,e) AND x.became = 'waits' AND x.due_at <= clock_timestamp()) THEN RETURN; END IF;
  PERFORM pg_advisory_xact_lock(north_star_internal.workflow_limit_key(t,e));
  SELECT * INTO STRICT limits FROM north_star_internal.workflow_start_limits;
  -- What all mail of this customer may start in an hour: 300, or what the owner
  -- gave a mailbox more, and never more than 500.
  SELECT greatest(300,least(500,coalesce(max(x.starts_hour),0))) INTO share FROM platform.mailboxes x WHERE (x.tenant_id,x.environment_id)=(t,e) AND x.ended_at IS NULL;
  SELECT count(*) FILTER (WHERE r.status NOT IN ('COMPLETED','CANCELLED','QUARANTINED')) AS open,
      count(*) FILTER (WHERE r.status = 'RUNNABLE') AS runs,
      count(*) FILTER (WHERE r.created_at > clock_timestamp() - interval '1 hour') AS started,
      count(*) FILTER (WHERE i.mail_id IS NOT NULL AND r.status NOT IN ('COMPLETED','CANCELLED','QUARANTINED')) AS mail_open,
      count(*) FILTER (WHERE i.mail_id IS NOT NULL AND r.status = 'RUNNABLE') AS mail_runs,
      count(*) FILTER (WHERE i.mail_id IS NOT NULL AND r.created_at > clock_timestamp() - interval '1 hour') AS mail_started
    INTO every FROM platform.workflow_runs r JOIN platform.workflow_instances i USING (tenant_id,environment_id,instance_id,workflow_id)
    WHERE (r.tenant_id,r.environment_id)=(t,e) AND (r.status NOT IN ('COMPLETED','CANCELLED','QUARANTINED') OR r.created_at > clock_timestamp() - interval '1 hour');
  IF every.runs >= limits.runnable OR every.open >= limits.open_runs OR every.started >= limits.starts_per_hour
     OR every.mail_runs >= 100 OR every.mail_open >= 5000 OR every.mail_started >= share THEN RETURN; END IF;
  -- Each workflow at each mailbox by itself: one that is full holds up no other.
  FOR lane IN SELECT x.workflow_id,x.connection_id,min(x.came_at) AS oldest FROM platform.mail_starts x
      WHERE (x.tenant_id,x.environment_id)=(t,e) AND x.became = 'waits' AND x.due_at <= clock_timestamp() GROUP BY 1,2 ORDER BY 3,1,2 LOOP
    SELECT * INTO b FROM platform.mailboxes x WHERE x.connection_id = lane.connection_id;
    CONTINUE WHEN (SELECT count(*) FROM platform.workflow_runs r WHERE (r.tenant_id,r.environment_id,r.workflow_id)=(t,e,lane.workflow_id)
        AND r.created_at > clock_timestamp() - interval '1 hour') >= limits.workflow_per_hour
      OR (SELECT count(*) FROM platform.workflow_runs r JOIN platform.workflow_instances i USING (tenant_id,environment_id,instance_id,workflow_id)
        WHERE (r.tenant_id,r.environment_id,r.workflow_id)=(t,e,lane.workflow_id) AND i.mail_id IS NOT NULL
          AND r.status NOT IN ('COMPLETED','CANCELLED','QUARANTINED')) >= 500
      OR (SELECT count(*) FROM platform.mail_starts x WHERE (x.tenant_id,x.environment_id,x.connection_id,x.became)=(t,e,lane.connection_id,'started')
        AND x.decided_at > clock_timestamp() - interval '1 hour') >= coalesce(b.starts_hour,300);
    FOR n IN 1..200 LOOP
      SELECT x.* INTO m FROM platform.mail_starts x WHERE (x.tenant_id,x.environment_id,x.workflow_id,x.connection_id,x.became)=(t,e,lane.workflow_id,lane.connection_id,'waits')
        AND x.due_at <= clock_timestamp() ORDER BY x.came_at,x.message_id LIMIT 1 FOR UPDATE SKIP LOCKED;
      EXIT WHEN NOT FOUND;
      SELECT * INTO mail FROM platform.mail_received x WHERE (x.tenant_id,x.environment_id,x.message_id)=(t,e,m.message_id);
      SELECT * INTO s FROM platform.schedules x WHERE (x.tenant_id,x.environment_id,x.company_id,x.schedule_id)=(t,e,m.company_id,m.schedule_id) FOR SHARE;
      why := CASE WHEN b.ended_at IS NOT NULL OR s.state = 'ended' THEN 'ended' WHEN s.state = 'paused' THEN 'paused'
        WHEN s.state <> 'active' OR NOT north_star_internal.workflow_clock_may(t,e,s.owner_principal_id,s.company_id,m.workflow_id) THEN 'holder'
        WHEN NOT north_star_internal.mail_may_read(t,e,s.owner_principal_id,m.connection_id) THEN 'noRight'
        WHEN mail.blanked_at IS NOT NULL OR north_star_internal.mail_over(b,mail.taken_at) THEN 'gone'
        -- The version that is live now, which may ask for something else.
        ELSE nullif(coalesce(north_star_internal.mail_fits(mail,m.workflow_id,north_star_internal.mail_asked_by(t,e,m.workflow_id)),'otherVersion'),'waits') END;
      IF why IS NULL THEN
        PERFORM north_star_internal.mail_start_became(m,'started');
        RETURN QUERY SELECT m.message_id,m.workflow_id,m.schedule_id,m.company_id;
        RETURN; END IF;
      PERFORM north_star_internal.mail_start_became(m,why);
      -- As a clock: whose start it is may have none any more, so it stops.
      IF why = 'holder' AND s.state = 'active' THEN
        UPDATE platform.schedules x SET state = 'suspended', suspended_reason = 'holder' WHERE (x.tenant_id,x.environment_id,x.company_id,x.schedule_id)=(t,e,s.company_id,s.schedule_id); END IF; END LOOP; END LOOP; END $$;
-- A start whose run could not be made: again a little later, and after the fifth
-- time it is told as failed. The others go on meanwhile.
CREATE FUNCTION platform.mail_start_failed(message uuid,workflow text) RETURNS void
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  UPDATE platform.mail_starts x SET tries = x.tries + 1, due_at = clock_timestamp() + interval '1 minute' * (x.tries + 1),
      became = CASE WHEN x.tries >= 4 THEN 'failed' ELSE x.became END, decided_at = clock_timestamp()
    WHERE (x.tenant_id,x.environment_id,x.message_id,x.workflow_id,x.became)
      =(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),message,workflow,'waits') $$;

-- The worker names a start and a message; whose it is and that both belong
-- together is read here, once more, whatever the worker did before.
CREATE FUNCTION north_star_internal.workflow_mail_instance() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE s platform.schedules; m platform.mail_received; BEGIN
  SELECT * INTO s FROM platform.schedules x WHERE (x.tenant_id,x.environment_id,x.schedule_id)=(NEW.tenant_id,NEW.environment_id,NEW.schedule_id) FOR SHARE;
  SELECT * INTO m FROM platform.mail_received x WHERE (x.tenant_id,x.environment_id,x.message_id)=(NEW.tenant_id,NEW.environment_id,NEW.mail_id);
  IF (NEW.tenant_id,NEW.environment_id) IS DISTINCT FROM (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id())
     OR EXISTS (SELECT FROM north_star_internal.staff_store_mode WHERE mode = 'pilot')
     OR s.state IS DISTINCT FROM 'active' OR s.payload->>'mailbox' IS DISTINCT FROM m.connection_id::text
     OR s.payload #>> '{starts,id}' IS DISTINCT FROM NEW.workflow_id OR s.company_id IS DISTINCT FROM NEW.legal_entity_id
     OR m.company_id IS DISTINCT FROM NEW.legal_entity_id
     OR NOT EXISTS (SELECT FROM platform.mail_starts x WHERE (x.tenant_id,x.environment_id,x.message_id,x.workflow_id,x.schedule_id,x.became)
       =(NEW.tenant_id,NEW.environment_id,NEW.mail_id,NEW.workflow_id,NEW.schedule_id,'started')) THEN RAISE EXCEPTION 'schedule.startRefused'; END IF;
  IF NOT north_star_internal.workflow_clock_may(s.tenant_id,s.environment_id,s.owner_principal_id,s.company_id,NEW.workflow_id)
     OR NOT north_star_internal.mail_may_read(s.tenant_id,s.environment_id,s.owner_principal_id,m.connection_id) THEN RAISE EXCEPTION 'schedule.holderGone'; END IF;
  NEW.trigger_principal_id := s.owner_principal_id;
  NEW.planned_at := m.came_at;
  RETURN NEW; END $$;
DROP TRIGGER workflow_clock_instance ON platform.workflow_instances;
CREATE TRIGGER workflow_clock_instance BEFORE INSERT ON platform.workflow_instances
  FOR EACH ROW WHEN (NEW.schedule_id IS NOT NULL AND NEW.mail_id IS NULL) EXECUTE FUNCTION north_star_internal.workflow_clock_instance();
CREATE TRIGGER workflow_mail_instance BEFORE INSERT ON platform.workflow_instances
  FOR EACH ROW WHEN (NEW.mail_id IS NOT NULL) EXECUTE FUNCTION north_star_internal.workflow_mail_instance();

-- ---------------------------------------------------------------------------
-- A run by an email.
-- ---------------------------------------------------------------------------
-- Why the message of a run may not be read by whose run it is, now; null: it may.
CREATE FUNCTION north_star_internal.mail_kept_from(i platform.workflow_instances) RETURNS text
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE WHEN b.ended_at IS NOT NULL THEN 'mailbox-ended'
      WHEN NOT north_star_internal.mail_may_read(i.tenant_id,i.environment_id,i.trigger_principal_id,m.connection_id) THEN 'clock-person-no-right'
      WHEN m.blanked_at IS NOT NULL OR north_star_internal.mail_over(b,m.taken_at) THEN 'mail-gone' END
    FROM platform.mail_received m JOIN platform.mailboxes b ON b.connection_id = m.connection_id
    WHERE (m.tenant_id,m.environment_id,m.message_id)=(i.tenant_id,i.environment_id,i.mail_id) $$;
-- The one message a run began with, for the worker that is about to make its next
-- step, asked anew each time; or why it is not to be had.
CREATE FUNCTION platform.mail_of_run(run uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE WHEN k.why IS NOT NULL THEN jsonb_build_object('why',k.why) ELSE jsonb_build_object(
      'mailId',m.message_id,'arrivedAt',to_char(m.came_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
      'from',coalesce(m.from_address,''),'fromName',coalesce(m.from_name,''),'subject',coalesce(m.subject,''),'text',coalesce(m.words,''),
      'files',coalesce((SELECT string_agg(coalesce(nullif(f.file_name,''),'file'),E'\n' ORDER BY f.file_no) FROM platform.mail_received_files f
        WHERE (f.tenant_id,f.environment_id,f.message_id)=(m.tenant_id,m.environment_id,m.message_id) AND f.bytes IS NOT NULL),''),
      'senderCheck',m.sender_check,'recordTypeId',coalesce(o.entity_id,''),'recordId',coalesce(o.record_id::text,'')) END
    FROM platform.workflow_runs r JOIN platform.workflow_instances i USING (tenant_id,environment_id,instance_id,workflow_id)
    JOIN platform.mail_received m ON (m.tenant_id,m.environment_id,m.message_id)=(i.tenant_id,i.environment_id,i.mail_id)
    CROSS JOIN LATERAL (SELECT north_star_internal.mail_kept_from(i) AS why) k
    LEFT JOIN platform.document_emails o ON (o.tenant_id,o.environment_id,o.message_id)=(m.tenant_id,m.environment_id,m.answers) AND o.purpose = 'paper'
    WHERE (r.tenant_id,r.environment_id,r.run_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),run)
      AND r.status = 'RUNNABLE' $$;
DO $$ DECLARE standing text; BEGIN
  -- Where a run comes from: by an email, from the row of the start and the message.
  EXECUTE north_star_internal.body_with('platform.workflow_record_trigger_scope(uuid)',
    'AND i.instance_id = instance AND i.schedule_id IS NOT NULL',
    'AND i.instance_id = instance AND i.schedule_id IS NOT NULL AND i.mail_id IS NULL
  UNION ALL
  SELECT i.legal_entity_id, NULL::uuid, NULL::text, i.mail_id, i.trigger_principal_id, run.release_id, run.release_root,
         ''mail'', NULL::text,
         CASE WHEN NOT north_star_internal.workflow_person_stands(i.tenant_id, i.environment_id, i.trigger_principal_id, i.legal_entity_id)
           THEN ''gone'' END, NULL::text, i.schedule_id,
         NULL::text, NULL::text, i.planned_at, NULL::integer, NULL::bigint
    FROM platform.workflow_instances AS i
    JOIN platform.workflow_runs AS run
      ON (run.tenant_id, run.environment_id, run.instance_id, run.workflow_id) =
         (i.tenant_id, i.environment_id, i.instance_id, i.workflow_id)
    JOIN platform.workflow_definitions AS d
      ON (d.tenant_id, d.environment_id, d.release_id, d.workflow_id) =
         (i.tenant_id, i.environment_id, run.release_id, i.workflow_id)
     AND d.event_type = ''northstar.runtime:event.mail-received''
   WHERE i.tenant_id = nullif(current_setting(''north_star.tenant_id'', true), '''')::uuid
     AND i.environment_id = nullif(current_setting(''north_star.environment_id'', true), '''')::uuid
     AND i.instance_id = instance AND i.mail_id IS NOT NULL');
  -- The last look before a write: the mailbox is held, so that its end, and a
  -- reader who is taken off, come before this write or after it.
  EXECUTE north_star_internal.body_with('platform.workflow_lock_runnable_effect(uuid,uuid,uuid,bigint,uuid)',
    'RAISE EXCEPTION ''the clock''''s person is no part of the company'' USING ERRCODE=''PZ003''; END IF; END IF;',
    'RAISE EXCEPTION ''the clock''''s person is no part of the company'' USING ERRCODE=''PZ003''; END IF;
    IF clock_of.mail_id IS NOT NULL THEN
      PERFORM 1 FROM platform.mailboxes b JOIN platform.mail_received m USING (tenant_id, environment_id, company_id, connection_id)
        WHERE (m.tenant_id, m.environment_id, m.message_id) = (clock_of.tenant_id, clock_of.environment_id, clock_of.mail_id) FOR SHARE OF b SKIP LOCKED;
      IF NOT FOUND OR north_star_internal.mail_kept_from(clock_of) IS NOT NULL THEN
        RAISE EXCEPTION ''the mailbox of this run is being changed'' USING ERRCODE=''PZ003''; END IF; END IF; END IF;');
  -- The list of clocks: also what an email starts. Which mailbox it is, only to who
  -- reads it; and which ones this person could choose.
  standing := north_star_internal.body_with('platform.workflow_standing(uuid)',
    'only_they boolean, may_set boolean, may_own jsonb)',
    'only_they boolean, may_set boolean, may_own jsonb, by_mail boolean, mailbox_id uuid, mailbox text, mailbox_read boolean, mailboxes jsonb, mail_last_at timestamp with time zone, mail_started integer, mail_waiting integer, mail_failed integer)',
    'SELECT d.workflow_id, d.clock IS NOT NULL AS by_clock,','SELECT d.workflow_id, d.clock IS NOT NULL AS by_clock, d.mail IS NOT NULL AS by_mail,',
    'coalesce(l.by_clock,false) AS by_clock,','coalesce(l.by_clock,false) AS by_clock, coalesce(l.by_mail,false) AS by_mail,',
    ', may.set, people.named',
    ', may.set, people.named, f.by_mail, at_box.connection_id, at_box.address, at_box.connection_id IS NOT NULL OR NOT f.payload ? ''mailbox'',
      CASE WHEN f.by_mail THEN (SELECT jsonb_agg(jsonb_build_object(''id'',b.connection_id,''address'',b.address) ORDER BY lower(b.address)) FROM platform.mailboxes b
        WHERE (b.tenant_id,b.environment_id,b.company_id)=(me.t,me.e,company) AND b.ended_at IS NULL AND north_star_internal.mail_may_read(me.t,me.e,me.person,b.connection_id)) END,
      by_mail.last_at, coalesce(by_mail.started,0)::integer, coalesce(by_mail.waiting,0)::integer, coalesce(by_mail.failed,0)::integer',
    'ON true
   WHERE north_star_internal.schedule_member(company)',
    'ON true
    LEFT JOIN LATERAL (SELECT b.connection_id, b.address FROM platform.mailboxes b WHERE (b.tenant_id,b.environment_id,b.company_id,b.connection_id::text)
      =(me.t,me.e,company,f.payload->>''mailbox'') AND north_star_internal.mail_may_read(me.t,me.e,me.person,b.connection_id)) at_box ON true
    LEFT JOIN LATERAL (SELECT max(x.decided_at) FILTER (WHERE x.became=''started'') AS last_at, count(*) FILTER (WHERE x.became=''started'') AS started,
        count(*) FILTER (WHERE x.became=''waits'') AS waiting, count(*) FILTER (WHERE x.became IN (''failed'',''holder'',''noRight'')) AS failed
      FROM platform.mail_starts x WHERE f.payload ? ''mailbox'' AND (x.tenant_id,x.environment_id,x.company_id,x.workflow_id,x.schedule_id)=(me.t,me.e,company,f.workflow_id,f.schedule_id)
        AND (x.decided_at > clock_timestamp() - interval ''7 days'' OR x.became=''waits'')) by_mail ON true
   WHERE north_star_internal.schedule_member(company)');
  DROP FUNCTION platform.workflow_standing(uuid);
  EXECUTE standing; END $$;
REVOKE ALL ON FUNCTION platform.workflow_standing(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.workflow_standing(uuid) TO north_star_runtime;
DROP FUNCTION north_star_internal.body_with(regprocedure,text[]);

-- What an email started, for who reads it: beside the message, by the name of the
-- workflow and nothing more of it.
CREATE FUNCTION north_star_internal.mail_started_read(company uuid,messages uuid[]) RETURNS TABLE (message_id uuid,workflow_id text,became text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT x.message_id,x.workflow_id,x.became FROM platform.mail_starts x
    WHERE (x.tenant_id,x.environment_id,x.company_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),company) AND x.message_id = ANY(messages)
      AND north_star_internal.mail_may_read(x.tenant_id,x.environment_id,north_star_internal.connection_principal(),x.connection_id) $$;

-- Slice 3: one checked file of one message, for a form that is filled from it, by
-- who reads that mailbox. Nobody else is told that there is one.
CREATE FUNCTION platform.mail_in_file(company uuid,message uuid,number integer) RETURNS TABLE (file_name text,content_type text,bytes bytea,sender_check text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT f.file_name,f.content_type,f.bytes,m.sender_check FROM platform.mail_received m
    JOIN platform.mail_received_files f USING (tenant_id,environment_id,message_id)
    JOIN platform.mailboxes b ON b.connection_id = m.connection_id
    WHERE (m.tenant_id,m.environment_id,m.company_id,m.message_id,f.file_no)
        =(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),company,message,number)
      AND f.bytes IS NOT NULL AND m.blanked_at IS NULL AND NOT north_star_internal.mail_over(b,m.taken_at)
      AND north_star_internal.mail_may_read(m.tenant_id,m.environment_id,north_star_internal.connection_principal(),m.connection_id) $$;

DO $access$ DECLARE routine regprocedure; BEGIN
  FOR routine IN SELECT p.oid::regprocedure FROM pg_proc p JOIN pg_namespace n ON p.pronamespace = n.oid
    WHERE n.nspname IN ('north_star_internal','platform') AND (left(p.proname,5) = 'mail_' OR p.proname = 'workflow_mail_instance') LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC',routine); END LOOP; END $access$;
GRANT EXECUTE ON FUNCTION platform.mail_start_put(uuid,text,uuid,uuid,uuid), platform.mail_in_file(uuid,uuid,integer) TO north_star_runtime;
GRANT EXECUTE ON FUNCTION platform.mail_start_next(), platform.mail_start_failed(uuid,text), platform.mail_of_run(uuid) TO north_star_workflow_worker;
GRANT EXECUTE ON FUNCTION north_star_internal.mail_started_read(uuid,uuid[]) TO north_star_module_runtime;
