-- BILL-IN-1, slice D: a file that a person hands in starts a workflow.
--
-- WHAT may start it is approved with the workflow: a file is put on THIS field of
-- a record of THIS type (`workflow_definitions.record_type`, `.field_id`). THAT it
-- starts is a row of the shared schedule store without a time, as for an email
-- (0462): whose it is, pausing, ending and who looks after it are START-1's own
-- (0418), and so is every right of its run: those of that person today, cut to
-- what was approved. Who handed the file in gives the run no right.
--
-- ONLY A PERSON'S FILE counts, by what the row of the file says: no paper made here,
-- put there by an account of staff that is no robot. So a draft that is given its
-- own file starts nothing, and neither does what a customer's page takes in.
--
-- DECIDED ONCE, in the transaction that puts the file on the record: one row for
-- each workflow it starts. ONE START for each row: the run and the row's mark stand
-- in one transaction, and a key stands behind them.
--
-- MAY IT HAVE THE FILE: file_kept_from, asked at its turn, before each step, when
-- the bytes are opened, when a paper is settled and at the last look before a write.
-- It puts the person in for the question and asks the file store's own functions.
--
-- ONE SHARE WITH MAIL, under 0067's lock and within its limits, and of that share
-- files alone have at most 100 starts an hour and 50 runs at once.
--
-- NO WORKFLOW KEEPS ANOTHER WAITING, nor one company another: what waits is served
-- by workflow AND company, in turns (the fewest starts of the last hour first), and
-- one that has ten runs under way, or a paper that waits for its day or for the
-- limit of the month, is passed over (start_lane_full). So for mail (0462). A paper
-- that waits for the reader is one of the ten and no more: the next may be read.
--
-- New for a login: north_star_runtime may call platform.file_start_put;
-- north_star_workflow_worker may call platform.file_start_next,
-- platform.file_start_failed and platform.file_of_run. No role, right or login is
-- new. Type and field of the start stand in the columns that 0040 and 0097 made,
-- which the digest of a definition and the approval of a release hold already.

-- ---------------------------------------------------------------------------
-- The definition.
-- ---------------------------------------------------------------------------
ALTER TABLE platform.workflow_definitions
  DROP CONSTRAINT workflow_definitions_record_trigger_shape,
  ADD CONSTRAINT workflow_definitions_record_trigger_shape CHECK (
    CASE event_type
      WHEN 'northstar.runtime:event.record-created'
        THEN record_type IS NOT NULL AND to_state IS NULL AND from_state IS NULL AND fact_id IS NULL
          AND field_id IS NULL AND schedule IS NULL AND condition IS NULL
      WHEN 'northstar.runtime:event.record-transitioned'
        THEN record_type IS NOT NULL AND to_state IS NOT NULL AND from_state IS DISTINCT FROM to_state
          AND fact_id IS NULL AND field_id IS NULL AND schedule IS NULL AND condition IS NULL
      WHEN 'northstar.runtime:event.engine-fact-changed'
        THEN record_type IS NOT NULL AND fact_id IS NOT NULL AND to_state IS NOT NULL
          AND from_state IS DISTINCT FROM to_state AND field_id IS NULL AND schedule IS NULL AND condition IS NULL
      WHEN 'northstar.runtime:event.field-date-reached'
        THEN record_type IS NOT NULL AND field_id IS NOT NULL AND schedule IS NOT NULL
          AND to_state IS NULL AND from_state IS NULL AND fact_id IS NULL AND condition IS NULL
      WHEN 'northstar.runtime:event.record-condition-true'
        THEN record_type IS NOT NULL AND condition IS NOT NULL AND field_id IS NULL AND schedule IS NULL
          AND to_state IS NULL AND from_state IS NULL AND fact_id IS NULL
      WHEN 'northstar.runtime:event.file-handed-in'
        THEN record_type IS NOT NULL AND field_id IS NOT NULL AND schedule IS NULL
          AND to_state IS NULL AND from_state IS NULL AND fact_id IS NULL AND condition IS NULL
      ELSE record_type IS NULL AND to_state IS NULL AND from_state IS NULL AND fact_id IS NULL
        AND field_id IS NULL AND schedule IS NULL AND condition IS NULL END
    AND (event_type = 'northstar.runtime:event.clock-due') = (clock IS NOT NULL));

-- As in 0462: whichever body is not the one that is expected stops this migration.
CREATE FUNCTION north_star_internal.body_with(routine regprocedure,VARIADIC pairs text[]) RETURNS text
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE body text := pg_get_functiondef(routine); BEGIN
  FOR n IN 1..cardinality(pairs) BY 2 LOOP
    IF length(body) - length(replace(body,pairs[n],'')) <> length(pairs[n]) THEN
      RAISE EXCEPTION 'the text of % is not the one expected: %',routine,left(pairs[n],60); END IF;
    body := replace(body,pairs[n],pairs[n+1]); END LOOP;
  RETURN body; END $$;

-- ---------------------------------------------------------------------------
-- The start, and its run.
-- ---------------------------------------------------------------------------
ALTER TABLE platform.schedules DROP CONSTRAINT schedules_active_next,
  ADD CONSTRAINT schedules_active_next CHECK (state <> 'active' OR next_key IS NOT NULL OR payload ?| ARRAY['mailbox','files']),
  ADD CONSTRAINT schedules_files CHECK (NOT payload ? 'files' OR (kind = 'start.workflow' AND next_key IS NULL AND NOT payload ?| ARRAY['press','mailbox']));
CREATE INDEX schedules_of_files ON platform.schedules (tenant_id,environment_id,company_id) WHERE payload ? 'files' AND state <> 'ended';

-- A run by a file names the start and the file (its link to the record), and no day.
ALTER TABLE platform.workflow_instances ADD COLUMN file_id uuid,
  DROP CONSTRAINT workflow_instances_trigger_source,
  ADD CONSTRAINT workflow_instances_trigger_source CHECK (CASE WHEN file_id IS NOT NULL THEN
      schedule_id IS NOT NULL AND schedule_day IS NULL AND planned_at IS NOT NULL AND late IS NULL AND once_of IS NULL AND outbox_id IS NULL
      AND event_id IS NULL AND receipt_id IS NULL AND creation_occurrence_id IS NULL AND causation_depth = 0
      AND trigger_record_id IS NOT NULL AND record_type IS NOT NULL AND mail_id IS NULL
    WHEN mail_id IS NOT NULL THEN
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
  ADD CONSTRAINT workflow_instances_file FOREIGN KEY (tenant_id,environment_id,file_id) REFERENCES platform.document_versions (tenant_id,environment_id,link_id);
-- 0462's key without the runs by a file: two files of one record are two starts.
DROP INDEX platform.workflow_instances_clock_start_key;
CREATE UNIQUE INDEX workflow_instances_clock_start_key ON platform.workflow_instances
  (tenant_id,environment_id,schedule_id,schedule_day,trigger_record_id) NULLS NOT DISTINCT WHERE schedule_id IS NOT NULL AND mail_id IS NULL AND file_id IS NULL;
CREATE UNIQUE INDEX workflow_instances_file_once ON platform.workflow_instances
  (tenant_id,environment_id,legal_entity_id,workflow_id,file_id) WHERE file_id IS NOT NULL;

-- What became of one file for one workflow that it starts.
CREATE TABLE platform.file_starts (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL,
  file_id uuid NOT NULL, workflow_id text NOT NULL, schedule_id uuid NOT NULL,
  became text NOT NULL CHECK (became IN ('waits','started','paused','ended','holder','noRight','otherVersion','gone','failed')),
  tries integer NOT NULL DEFAULT 0, due_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  came_at timestamptz NOT NULL, decided_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id,environment_id,file_id,workflow_id),
  FOREIGN KEY (tenant_id,environment_id,file_id) REFERENCES platform.document_versions (tenant_id,environment_id,link_id),
  FOREIGN KEY (tenant_id,environment_id,company_id,schedule_id) REFERENCES platform.schedules (tenant_id,environment_id,company_id,schedule_id)
);
CREATE INDEX file_starts_waiting ON platform.file_starts (tenant_id,environment_id,workflow_id,company_id,came_at) WHERE became = 'waits';
CREATE INDEX file_starts_of ON platform.file_starts (tenant_id,environment_id,company_id,workflow_id,decided_at);
ALTER TABLE platform.file_starts ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.file_starts FORCE ROW LEVEL SECURITY;
CREATE POLICY scoped ON platform.file_starts USING (
  tenant_id = nullif(current_setting('north_star.tenant_id',true),'')::uuid AND
  environment_id = nullif(current_setting('north_star.environment_id',true),'')::uuid);
REVOKE ALL ON platform.file_starts FROM PUBLIC;
CREATE TRIGGER no_delete BEFORE DELETE OR TRUNCATE ON platform.file_starts
  FOR EACH STATEMENT EXECUTE FUNCTION platform.refuse_staff_audit_change();

-- Whether the version that is live starts this workflow by a file on that field.
CREATE FUNCTION north_star_internal.file_starts_it(t uuid,e uuid,workflow text,typ text,field text) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT FROM platform.active_release_pointers p JOIN platform.workflow_definitions d USING (tenant_id,environment_id,release_id)
    WHERE (p.tenant_id,p.environment_id,d.workflow_id)=(t,e,workflow) AND d.event_type = 'northstar.runtime:event.file-handed-in'
      AND (typ IS NULL OR (d.record_type,d.field_id)=(typ,field))) $$;
-- Handed in by a person of this customer. All three are needed: the account of a
-- customer's page is no robot, and has none of staff.
CREATE FUNCTION north_star_internal.file_by_person(v platform.document_versions) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT v.generated_source IS NULL AND NOT north_star_internal.is_not_a_person(v.tenant_id,v.environment_id,v.actor_id)
    AND EXISTS (SELECT FROM platform.staff_accounts a WHERE (a.tenant_id,a.environment_id,a.principal_id)=(v.tenant_id,v.environment_id,v.actor_id)) $$;
-- What a person may open of the files of a type, by the file store's own rule, which
-- asks whoever the connection says it is: they are put in for this one question.
CREATE FUNCTION north_star_internal.file_opened_by(person uuid,company uuid,typ text) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE prior text := current_setting('north_star.principal_id',true); fields jsonb; BEGIN
  PERFORM set_config('north_star.principal_id',person::text,true);
  fields := platform.document_fields(company::text,typ,'download');
  PERFORM set_config('north_star.principal_id',coalesce(prior,''),true);
  RETURN fields; END $$;
-- Why a file may not be had by whose start it is, now; null: it may.
CREATE FUNCTION north_star_internal.file_kept_from(t uuid,e uuid,company uuid,person uuid,file uuid) RETURNS text
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE v platform.document_versions; fields jsonb; BEGIN
  SELECT * INTO v FROM platform.document_versions x WHERE (x.tenant_id,x.environment_id,x.link_id,x.owner_scope)=(t,e,file,company::text);
  IF NOT FOUND OR platform.document_link_off(t,e,v.link_id)
     OR platform.document_record_revision(t,e,platform.document_storage(t,e),v.entity_id,v.owner_scope,v.record_id) IS NULL THEN RETURN 'file-gone'; END IF;
  fields := north_star_internal.file_opened_by(person,company,v.entity_id);
  IF fields IS NULL OR (SELECT platform.document_file_policy(fields,v.field_id,v.category_id,b.content_type,b.byte_length) FROM platform.document_blobs b
      WHERE (b.tenant_id,b.environment_id,b.owner_scope,b.digest)=(t,e,v.owner_scope,v.digest)) IS NULL THEN RETURN 'clock-person-no-right'; END IF;
  RETURN NULL; END $$;
-- With the file, in one transaction, whichever way a person put it there.
CREATE FUNCTION north_star_internal.file_starts_decide() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF NOT north_star_internal.file_by_person(NEW) THEN RETURN NULL; END IF;
  INSERT INTO platform.file_starts (tenant_id,environment_id,company_id,file_id,workflow_id,schedule_id,became,came_at)
    SELECT NEW.tenant_id,NEW.environment_id,s.company_id,NEW.link_id,s.payload #>> '{starts,id}',s.schedule_id,
        CASE s.state WHEN 'active' THEN 'waits' WHEN 'paused' THEN 'paused' ELSE 'holder' END,NEW.created_at
      FROM platform.schedules s WHERE (s.tenant_id,s.environment_id,s.company_id)=(NEW.tenant_id,NEW.environment_id,NEW.owner_scope::uuid)
        AND s.payload ? 'files' AND s.state <> 'ended'
        AND north_star_internal.file_starts_it(NEW.tenant_id,NEW.environment_id,s.payload #>> '{starts,id}',NEW.entity_id,NEW.field_id)
    ON CONFLICT DO NOTHING;
  RETURN NULL; END $$;
CREATE TRIGGER file_starts_decide AFTER INSERT ON platform.document_versions
  FOR EACH ROW WHEN (NEW.field_id IS NOT NULL AND NEW.owner_scope <> 'shared') EXECUTE FUNCTION north_star_internal.file_starts_decide();

-- 0418's question whether a clock may be set, for a start by a file: the same people,
-- on a workflow that a file may start, and they may open the files of its type.
CREATE FUNCTION north_star_internal.file_start_set() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF EXISTS (SELECT FROM north_star_internal.staff_store_mode WHERE mode = 'pilot')
     OR NOT north_star_internal.workflow_clock_may(NEW.tenant_id,NEW.environment_id,NEW.owner_principal_id,NEW.company_id,NEW.payload #>> '{starts,id}') THEN
    RAISE EXCEPTION 'schedule.unavailable'; END IF;
  IF NEW.payload #>> '{starts,kind}' IS DISTINCT FROM 'workflow'
     OR NOT north_star_internal.file_starts_it(NEW.tenant_id,NEW.environment_id,NEW.payload #>> '{starts,id}',NULL,NULL) THEN
    RAISE EXCEPTION 'schedule.startRefused'; END IF;
  IF north_star_internal.file_opened_by(NEW.owner_principal_id,NEW.company_id,(SELECT d.record_type FROM platform.active_release_pointers p
      JOIN platform.workflow_definitions d USING (tenant_id,environment_id,release_id)
      WHERE (p.tenant_id,p.environment_id,d.workflow_id)=(NEW.tenant_id,NEW.environment_id,NEW.payload #>> '{starts,id}'))) IS NULL THEN
    RAISE EXCEPTION 'schedule.unavailable'; END IF;
  RETURN NEW; END $$;
DROP TRIGGER workflow_clock_set ON platform.schedules;
CREATE TRIGGER workflow_clock_set BEFORE INSERT OR UPDATE OF revision ON platform.schedules
  FOR EACH ROW WHEN (NEW.kind = 'start.workflow' AND NOT NEW.payload ?| ARRAY['mailbox','files']) EXECUTE FUNCTION north_star_internal.workflow_clock_set();
CREATE TRIGGER file_start_set BEFORE INSERT OR UPDATE OF revision ON platform.schedules
  FOR EACH ROW WHEN (NEW.payload ? 'files') EXECUTE FUNCTION north_star_internal.file_start_set();

-- A person says that files start a workflow from now on (`key` names the new start,
-- `instead` ends the one that was shown), or lets their own go on.
CREATE FUNCTION platform.file_start_put(company uuid,workflow text,key uuid,instead uuid,goes_on boolean) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  p uuid := north_star_internal.address_principal(); s platform.schedules; said jsonb; BEGIN
  IF p IS NULL OR key IS NULL OR goes_on IS NULL OR NOT north_star_internal.schedule_member(company) THEN RAISE EXCEPTION 'schedule.unavailable'; END IF;
  IF goes_on THEN
    s := north_star_internal.schedule_own(company,key);
    IF NOT s.payload ? 'files' OR s.state <> 'paused' OR s.payload #>> '{starts,id}' IS DISTINCT FROM workflow THEN RAISE EXCEPTION 'schedule.notActive'; END IF;
    UPDATE platform.schedules x SET state = 'active' WHERE (x.tenant_id,x.environment_id,x.company_id,x.schedule_id)=(t,e,company,key);
    INSERT INTO platform.schedule_actions (tenant_id,environment_id,company_id,schedule_id,action,previous_state,actor_principal_id)
      VALUES (t,e,company,key,'resume',s.state,p);
    RETURN; END IF;
  IF instead IS NOT NULL THEN PERFORM platform.schedule_end(company,instead); END IF;
  said := jsonb_build_object('starts',jsonb_build_object('kind','workflow','id',workflow),'overlap','beside','files',true);
  INSERT INTO platform.schedules (tenant_id,environment_id,company_id,schedule_id,kind,owner_principal_id,revision,recurrence,payload,state,armed_at)
    VALUES (t,e,company,key,'start.workflow',p,1,'{}',said,'active',transaction_timestamp());
  INSERT INTO platform.schedule_revisions (tenant_id,environment_id,company_id,schedule_id,revision,recurrence,payload,actor_principal_id)
    VALUES (t,e,company,key,1,'{}',said,p); END $$;

-- Whether a workflow in one company has enough under way: ten runs that go on, a
-- paper of one that waits for a limit (the next would wait for the same, so one is
-- enough to find out when it goes on), or 500 that are open. For emails and for
-- files. A paper that waits for the reader counts among the ten only: the reader may
-- have failed on this one file, and the next can be read at once.
CREATE FUNCTION north_star_internal.start_lane_full(t uuid,e uuid,workflow text,company uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT count(*) >= 500 OR count(*) FILTER (WHERE r.status = 'RUNNABLE') >= 10
      OR coalesce(bool_or(r.status = 'RUNNABLE' AND EXISTS (SELECT FROM platform.file_readings f
        WHERE (f.tenant_id,f.environment_id,f.run_id)=(r.tenant_id,r.environment_id,r.run_id) AND f.waits IN ('dayFull','limitReached','noLimit') AND f.outcome IS NULL)),false)
    FROM platform.workflow_runs r JOIN platform.workflow_instances i USING (tenant_id,environment_id,instance_id,workflow_id)
    WHERE (r.tenant_id,r.environment_id,r.workflow_id,i.legal_entity_id)=(t,e,workflow,company)
      AND num_nonnulls(i.mail_id,i.file_id) = 1 AND r.status NOT IN ('COMPLETED','CANCELLED','QUARANTINED') $$;

-- The next start, already marked, as 0462's for an email: the worker makes its run
-- in this very transaction. None: nothing waits, or a limit is reached.
CREATE FUNCTION platform.file_start_next() RETURNS TABLE (file_id uuid,workflow_id text,schedule_id uuid,company_id uuid)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
#variable_conflict use_column
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  limits north_star_internal.workflow_start_limits%ROWTYPE; share integer; every record; lane record; f platform.file_starts; v platform.document_versions;
  s platform.schedules; why text; BEGIN
  IF current_setting('transaction_isolation') <> 'read committed' THEN RAISE EXCEPTION 'workflow capacity requires read committed'; END IF;
  IF EXISTS (SELECT FROM north_star_internal.staff_store_mode WHERE mode = 'pilot')
     OR NOT EXISTS (SELECT FROM platform.file_starts x WHERE (x.tenant_id,x.environment_id)=(t,e) AND x.became = 'waits' AND x.due_at <= clock_timestamp()) THEN RETURN; END IF;
  PERFORM pg_advisory_xact_lock(north_star_internal.workflow_limit_key(t,e));
  SELECT * INTO STRICT limits FROM north_star_internal.workflow_start_limits;
  -- The share of mail (0462), which files are a part of.
  SELECT greatest(300,least(500,coalesce(max(x.starts_hour),0))) INTO share FROM platform.mailboxes x WHERE (x.tenant_id,x.environment_id)=(t,e) AND x.ended_at IS NULL;
  SELECT count(*) FILTER (WHERE r.status NOT IN ('COMPLETED','CANCELLED','QUARANTINED')) AS open,
      count(*) FILTER (WHERE r.status = 'RUNNABLE') AS runs,
      count(*) FILTER (WHERE r.created_at > clock_timestamp() - interval '1 hour') AS started,
      count(*) FILTER (WHERE num_nonnulls(i.mail_id,i.file_id) = 1 AND r.status NOT IN ('COMPLETED','CANCELLED','QUARANTINED')) AS both_open,
      count(*) FILTER (WHERE num_nonnulls(i.mail_id,i.file_id) = 1 AND r.status = 'RUNNABLE') AS both_runs,
      count(*) FILTER (WHERE num_nonnulls(i.mail_id,i.file_id) = 1 AND r.created_at > clock_timestamp() - interval '1 hour') AS both_started,
      count(*) FILTER (WHERE i.file_id IS NOT NULL AND r.status = 'RUNNABLE') AS file_runs,
      count(*) FILTER (WHERE i.file_id IS NOT NULL AND r.created_at > clock_timestamp() - interval '1 hour') AS file_started
    INTO every FROM platform.workflow_runs r JOIN platform.workflow_instances i USING (tenant_id,environment_id,instance_id,workflow_id)
    WHERE (r.tenant_id,r.environment_id)=(t,e) AND (r.status NOT IN ('COMPLETED','CANCELLED','QUARANTINED') OR r.created_at > clock_timestamp() - interval '1 hour');
  IF every.runs >= limits.runnable OR every.open >= limits.open_runs OR every.started >= limits.starts_per_hour
     OR every.both_runs >= 100 OR every.both_open >= 5000 OR every.both_started >= share
     OR every.file_runs >= 50 OR every.file_started >= 100 THEN RETURN; END IF;
  -- Each workflow in each company by itself, in turns: one that is full is passed over.
  FOR lane IN SELECT x.workflow_id,x.company_id,min(x.came_at) AS oldest,(SELECT count(*) FROM platform.file_starts y
        WHERE (y.tenant_id,y.environment_id,y.company_id,y.workflow_id,y.became)=(t,e,x.company_id,x.workflow_id,'started')
          AND y.decided_at > clock_timestamp() - interval '1 hour') AS had FROM platform.file_starts x
      WHERE (x.tenant_id,x.environment_id)=(t,e) AND x.became = 'waits' AND x.due_at <= clock_timestamp() GROUP BY 1,2 ORDER BY 4,3,1,2 LOOP
    CONTINUE WHEN (SELECT count(*) FROM platform.workflow_runs r WHERE (r.tenant_id,r.environment_id,r.workflow_id)=(t,e,lane.workflow_id)
        AND r.created_at > clock_timestamp() - interval '1 hour') >= limits.workflow_per_hour
      OR north_star_internal.start_lane_full(t,e,lane.workflow_id,lane.company_id);
    FOR n IN 1..200 LOOP
      SELECT x.* INTO f FROM platform.file_starts x WHERE (x.tenant_id,x.environment_id,x.workflow_id,x.company_id,x.became)=(t,e,lane.workflow_id,lane.company_id,'waits')
        AND x.due_at <= clock_timestamp() ORDER BY x.came_at,x.file_id LIMIT 1 FOR UPDATE SKIP LOCKED;
      EXIT WHEN NOT FOUND;
      SELECT * INTO STRICT v FROM platform.document_versions x WHERE (x.tenant_id,x.environment_id,x.link_id)=(t,e,f.file_id);
      SELECT * INTO s FROM platform.schedules x WHERE (x.tenant_id,x.environment_id,x.company_id,x.schedule_id)=(t,e,f.company_id,f.schedule_id) FOR SHARE;
      why := CASE WHEN s.state = 'ended' THEN 'ended' WHEN s.state = 'paused' THEN 'paused'
        WHEN s.state <> 'active' OR NOT north_star_internal.workflow_clock_may(t,e,s.owner_principal_id,s.company_id,f.workflow_id) THEN 'holder'
        -- The version that is live now may ask for another field, or for no file.
        WHEN NOT north_star_internal.file_starts_it(t,e,f.workflow_id,v.entity_id,v.field_id) THEN 'otherVersion'
        ELSE CASE north_star_internal.file_kept_from(t,e,s.company_id,s.owner_principal_id,v.link_id)
          WHEN 'file-gone' THEN 'gone' WHEN 'clock-person-no-right' THEN 'noRight' END END;
      UPDATE platform.file_starts x SET became = coalesce(why,'started'), decided_at = clock_timestamp()
        WHERE (x.tenant_id,x.environment_id,x.file_id,x.workflow_id)=(t,e,f.file_id,f.workflow_id);
      IF why IS NULL THEN
        RETURN QUERY SELECT f.file_id,f.workflow_id,f.schedule_id,f.company_id;
        RETURN; END IF;
      -- As a clock: whose start it is may have none any more, so it stops.
      IF why = 'holder' AND s.state = 'active' THEN
        UPDATE platform.schedules x SET state = 'suspended', suspended_reason = 'holder' WHERE (x.tenant_id,x.environment_id,x.company_id,x.schedule_id)=(t,e,s.company_id,s.schedule_id); END IF; END LOOP; END LOOP; END $$;
-- A start whose run could not be made: again a little later, and after the fifth
-- time it is told as failed. The others go on meanwhile.
CREATE FUNCTION platform.file_start_failed(file uuid,workflow text) RETURNS void
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  UPDATE platform.file_starts x SET tries = x.tries + 1, due_at = clock_timestamp() + interval '1 minute' * (x.tries + 1),
      became = CASE WHEN x.tries >= 4 THEN 'failed' ELSE x.became END, decided_at = clock_timestamp()
    WHERE (x.tenant_id,x.environment_id,x.file_id,x.workflow_id,x.became)
      =(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),file,workflow,'waits') $$;

-- The one file a run began with, for the worker that is about to make its next step,
-- asked anew each time: an empty answer, or why it is not to be had.
CREATE FUNCTION platform.file_of_run(run uuid) RETURNS jsonb
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE WHEN k.why IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('why',k.why) END
    FROM platform.workflow_runs r JOIN platform.workflow_instances i USING (tenant_id,environment_id,instance_id,workflow_id)
    CROSS JOIN LATERAL (SELECT north_star_internal.file_kept_from(i.tenant_id,i.environment_id,i.legal_entity_id,i.trigger_principal_id,i.file_id) AS why) k
    WHERE (r.tenant_id,r.environment_id,r.run_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),run)
      AND r.status = 'RUNNABLE' AND i.file_id IS NOT NULL $$;

-- The worker names a start and a file; whose it is, which record the file stands on
-- and that all belong together is read here, once more.
CREATE FUNCTION north_star_internal.workflow_file_instance() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE s platform.schedules; v platform.document_versions; BEGIN
  SELECT * INTO s FROM platform.schedules x WHERE (x.tenant_id,x.environment_id,x.schedule_id)=(NEW.tenant_id,NEW.environment_id,NEW.schedule_id) FOR SHARE;
  SELECT * INTO v FROM platform.document_versions x WHERE (x.tenant_id,x.environment_id,x.link_id)=(NEW.tenant_id,NEW.environment_id,NEW.file_id);
  IF (NEW.tenant_id,NEW.environment_id) IS DISTINCT FROM (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id())
     OR EXISTS (SELECT FROM north_star_internal.staff_store_mode WHERE mode = 'pilot')
     OR s.state IS DISTINCT FROM 'active' OR NOT s.payload ? 'files'
     OR s.payload #>> '{starts,id}' IS DISTINCT FROM NEW.workflow_id OR s.company_id IS DISTINCT FROM NEW.legal_entity_id
     OR v.owner_scope IS DISTINCT FROM NEW.legal_entity_id::text
     OR NOT EXISTS (SELECT FROM platform.file_starts x WHERE (x.tenant_id,x.environment_id,x.file_id,x.workflow_id,x.schedule_id,x.became)
       =(NEW.tenant_id,NEW.environment_id,NEW.file_id,NEW.workflow_id,NEW.schedule_id,'started')) THEN RAISE EXCEPTION 'schedule.startRefused'; END IF;
  IF NOT north_star_internal.workflow_clock_may(s.tenant_id,s.environment_id,s.owner_principal_id,s.company_id,NEW.workflow_id) THEN
    RAISE EXCEPTION 'schedule.holderGone'; END IF;
  NEW.trigger_principal_id := s.owner_principal_id;
  NEW.planned_at := v.created_at;
  NEW.record_type := v.entity_id;
  NEW.trigger_record_id := v.record_id;
  RETURN NEW; END $$;
DROP TRIGGER workflow_clock_instance ON platform.workflow_instances;
CREATE TRIGGER workflow_clock_instance BEFORE INSERT ON platform.workflow_instances
  FOR EACH ROW WHEN (NEW.schedule_id IS NOT NULL AND NEW.mail_id IS NULL AND NEW.file_id IS NULL) EXECUTE FUNCTION north_star_internal.workflow_clock_instance();
CREATE TRIGGER workflow_file_instance BEFORE INSERT ON platform.workflow_instances
  FOR EACH ROW WHEN (NEW.file_id IS NOT NULL) EXECUTE FUNCTION north_star_internal.workflow_file_instance();

-- ---------------------------------------------------------------------------
-- The papers of 0463 may be such a file.
-- ---------------------------------------------------------------------------
ALTER TABLE platform.file_readings ALTER COLUMN message_id DROP NOT NULL, ADD COLUMN file_id uuid,
  ADD CONSTRAINT file_readings_came_from CHECK (num_nonnulls(message_id,file_id) = 1),
  ADD CONSTRAINT file_readings_file FOREIGN KEY (tenant_id,environment_id,file_id) REFERENCES platform.document_versions (tenant_id,environment_id,link_id);

DO $$ DECLARE standing text; BEGIN
  -- Where a run comes from: by a file, from the row of the start and of the file.
  EXECUTE north_star_internal.body_with('platform.workflow_record_trigger_scope(uuid)',
    'AND i.instance_id = instance AND i.schedule_id IS NOT NULL AND i.mail_id IS NULL',
    'AND i.instance_id = instance AND i.schedule_id IS NOT NULL AND i.mail_id IS NULL AND i.file_id IS NULL
  UNION ALL
  SELECT i.legal_entity_id, i.trigger_record_id, i.record_type, i.file_id, i.trigger_principal_id, run.release_id, run.release_root,
         ''file'', NULL::text,
         CASE WHEN NOT north_star_internal.workflow_person_stands(i.tenant_id, i.environment_id, i.trigger_principal_id, i.legal_entity_id)
           THEN ''gone'' END, NULL::text, i.schedule_id,
         d.field_id, NULL::text, i.planned_at, NULL::integer, NULL::bigint
    FROM platform.workflow_instances AS i
    JOIN platform.workflow_runs AS run
      ON (run.tenant_id, run.environment_id, run.instance_id, run.workflow_id) =
         (i.tenant_id, i.environment_id, i.instance_id, i.workflow_id)
    JOIN platform.workflow_definitions AS d
      ON (d.tenant_id, d.environment_id, d.release_id, d.workflow_id, d.record_type) =
         (i.tenant_id, i.environment_id, run.release_id, i.workflow_id, i.record_type)
     AND d.event_type = ''northstar.runtime:event.file-handed-in''
   WHERE i.tenant_id = nullif(current_setting(''north_star.tenant_id'', true), '''')::uuid
     AND i.environment_id = nullif(current_setting(''north_star.environment_id'', true), '''')::uuid
     AND i.instance_id = instance AND i.file_id IS NOT NULL');
  EXECUTE north_star_internal.body_with('north_star_internal.paper_call(uuid,uuid,text)',
    '''message'', i.mail_id,','''message'', i.mail_id, ''file'', i.file_id,',
    'AND i.mail_id IS NOT NULL AND','AND num_nonnulls(i.mail_id, i.file_id) = 1
     AND (i.file_id IS NULL OR north_star_internal.file_kept_from(i.tenant_id, i.environment_id, i.legal_entity_id, i.trigger_principal_id, i.file_id) IS NULL) AND',
    E'LANGUAGE sql\n STABLE',E'LANGUAGE sql\n VOLATILE');
  -- The last look before a write, as for the email of a run.
  EXECUTE north_star_internal.body_with('platform.workflow_lock_runnable_effect(uuid,uuid,uuid,bigint,uuid)',
    'RAISE EXCEPTION ''the mailbox of this run is being changed'' USING ERRCODE=''PZ003''; END IF; END IF; END IF;',
    'RAISE EXCEPTION ''the mailbox of this run is being changed'' USING ERRCODE=''PZ003''; END IF; END IF;
    IF clock_of.file_id IS NOT NULL AND north_star_internal.file_kept_from(clock_of.tenant_id, clock_of.environment_id, clock_of.legal_entity_id,
        clock_of.trigger_principal_id, clock_of.file_id) IS NOT NULL THEN
      RAISE EXCEPTION ''the file of this run is not to be had any more'' USING ERRCODE=''PZ003''; END IF; END IF;');
  -- Mail and files are one share, and no lane of mail keeps another waiting either.
  -- A lane there is a workflow at a mailbox, and a mailbox has one company.
  EXECUTE north_star_internal.body_with('platform.mail_start_next()',
    '(WHERE i.mail_id IS NOT NULL AND r.status NOT IN (''COMPLETED'',''CANCELLED'',''QUARANTINED'')) AS mail_open','(WHERE num_nonnulls(i.mail_id,i.file_id) = 1 AND r.status NOT IN (''COMPLETED'',''CANCELLED'',''QUARANTINED'')) AS mail_open',
    '(WHERE i.mail_id IS NOT NULL AND r.status = ''RUNNABLE'') AS mail_runs','(WHERE num_nonnulls(i.mail_id,i.file_id) = 1 AND r.status = ''RUNNABLE'') AS mail_runs',
    '(WHERE i.mail_id IS NOT NULL AND r.created_at > clock_timestamp() - interval ''1 hour'') AS mail_started','(WHERE num_nonnulls(i.mail_id,i.file_id) = 1 AND r.created_at > clock_timestamp() - interval ''1 hour'') AS mail_started',
    'SELECT x.workflow_id,x.connection_id,min(x.came_at) AS oldest FROM platform.mail_starts x','SELECT x.workflow_id,x.connection_id,x.company_id,min(x.came_at) AS oldest,(SELECT count(*) FROM platform.mail_starts y
        WHERE (y.tenant_id,y.environment_id,y.company_id,y.workflow_id,y.connection_id,y.became)=(t,e,x.company_id,x.workflow_id,x.connection_id,''started'')
          AND y.decided_at > clock_timestamp() - interval ''1 hour'') AS had FROM platform.mail_starts x',
    'GROUP BY 1,2 ORDER BY 3,1,2 LOOP','GROUP BY 1,2,3 ORDER BY 5,4,1,2 LOOP',
    'OR (SELECT count(*) FROM platform.workflow_runs r JOIN platform.workflow_instances i USING (tenant_id,environment_id,instance_id,workflow_id)
        WHERE (r.tenant_id,r.environment_id,r.workflow_id)=(t,e,lane.workflow_id) AND i.mail_id IS NOT NULL
          AND r.status NOT IN (''COMPLETED'',''CANCELLED'',''QUARANTINED'')) >= 500','OR north_star_internal.start_lane_full(t,e,lane.workflow_id,lane.company_id)');
  EXECUTE north_star_internal.body_with('platform.file_reading_begin(uuid,uuid,text,text,text,text,text,text,bigint)',
    'run_id, effect_id, message_id, record_type, digest, question,','run_id, effect_id, message_id, file_id, record_type, digest, question,',
    '(c->>''message'')::uuid,','(c->>''message'')::uuid, (c->>''file'')::uuid,');
  EXECUTE north_star_internal.body_with('north_star_internal.file_readings_kept()',
    'NEW.message_id,','coalesce(NEW.message_id, NEW.file_id),','OLD.message_id,','coalesce(OLD.message_id, OLD.file_id),');
  -- All of a row of a handed-in paper: who may open that very file and may see the
  -- files of the type it was read into, for what is said of it compares it with
  -- records there. Handing in alone shows nothing. Others as before.
  EXECUTE north_star_internal.body_with('north_star_internal.file_readings_read(uuid,date,uuid[],uuid[])',
    'AND b.keep_days IS NOT NULL)','AND b.keep_days IS NOT NULL),
  handed AS MATERIALIZED (SELECT z.entity_id, z.record_type, platform.document_fields(company::text, z.entity_id, ''download'') AS opens
    FROM (SELECT DISTINCT v.entity_id, q.record_type FROM me
      JOIN platform.file_readings q ON (q.tenant_id, q.environment_id, q.company_id) = (me.t, me.e, company) AND q.file_id IS NOT NULL
      JOIN platform.document_versions v ON (v.tenant_id, v.environment_id, v.link_id) = (q.tenant_id, q.environment_id, q.file_id)) z
    WHERE platform.document_fields(company::text, z.record_type, ''view'') IS NOT NULL)',
    'LEFT JOIN boxes b ON b.connection_id = m.connection_id',
    'LEFT JOIN LATERAL (SELECT x.mine FROM boxes x WHERE x.connection_id = m.connection_id
      UNION ALL SELECT true FROM platform.document_versions v JOIN handed h ON (h.entity_id, h.record_type) = (v.entity_id, f.record_type)
        JOIN platform.document_blobs o USING (tenant_id, environment_id, owner_scope, digest)
        WHERE (v.tenant_id, v.environment_id, v.link_id) = (f.tenant_id, f.environment_id, f.file_id)
          AND NOT platform.document_link_off(v.tenant_id, v.environment_id, v.link_id)
          AND platform.document_file_policy(h.opens, v.field_id, v.category_id, o.content_type, o.byte_length) IS NOT NULL) b ON true');
  -- The list of clocks: also what a file starts.
  standing := north_star_internal.body_with('platform.workflow_standing(uuid)',
    'mail_waiting integer, mail_failed integer)','mail_waiting integer, mail_failed integer, by_file boolean, at_files boolean, files_lost jsonb)',
    'd.mail IS NOT NULL AS by_mail,','d.mail IS NOT NULL AS by_mail, d.event_type = ''northstar.runtime:event.file-handed-in'' AS by_file,',
    'coalesce(l.by_mail,false) AS by_mail,','coalesce(l.by_mail,false) AS by_mail, coalesce(l.by_file,false) AS by_file,',
    'coalesce(by_mail.failed,0)::integer','coalesce(by_mail.failed,0)::integer, f.by_file, coalesce(f.payload ? ''files'',false), lost.why',
    'FROM platform.mail_starts x WHERE f.payload ? ''mailbox'' AND',
    'FROM (SELECT y.tenant_id,y.environment_id,y.company_id,y.workflow_id,y.schedule_id,y.became,y.decided_at FROM platform.mail_starts y
          UNION ALL SELECT y.tenant_id,y.environment_id,y.company_id,y.workflow_id,y.schedule_id,y.became,y.decided_at FROM platform.file_starts y) x
        WHERE f.payload ?| ARRAY[''mailbox'',''files''] AND',
    'OR x.became=''waits'')) by_mail ON true','OR x.became=''waits'')) by_mail ON true
    -- Files that started nothing, by the reason: also those of a start that ended or was replaced.
    LEFT JOIN LATERAL (SELECT coalesce(jsonb_object_agg(z.became,z.many),''{}''::jsonb) AS why FROM (SELECT x.became,count(*) AS many FROM platform.file_starts x
      WHERE (x.tenant_id,x.environment_id,x.company_id,x.workflow_id)=(me.t,me.e,company,f.workflow_id) AND x.became IN (''paused'',''ended'',''gone'',''otherVersion'')
        AND x.decided_at > clock_timestamp() - interval ''7 days'' GROUP BY 1) z) lost ON true');
  DROP FUNCTION platform.workflow_standing(uuid);
  EXECUTE standing; END $$;
REVOKE ALL ON FUNCTION platform.workflow_standing(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.workflow_standing(uuid) TO north_star_runtime;
DROP FUNCTION north_star_internal.body_with(regprocedure,text[]);

REVOKE ALL ON FUNCTION north_star_internal.start_lane_full(uuid,uuid,text,uuid), north_star_internal.file_starts_it(uuid,uuid,text,text,text), north_star_internal.file_by_person(platform.document_versions),
  north_star_internal.file_opened_by(uuid,uuid,text), north_star_internal.file_kept_from(uuid,uuid,uuid,uuid,uuid), platform.file_of_run(uuid),
  north_star_internal.file_starts_decide(), north_star_internal.file_start_set(), north_star_internal.workflow_file_instance(),
  platform.file_start_put(uuid,text,uuid,uuid,boolean), platform.file_start_next(), platform.file_start_failed(uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.file_start_put(uuid,text,uuid,uuid,boolean) TO north_star_runtime;
GRANT EXECUTE ON FUNCTION platform.file_start_next(), platform.file_start_failed(uuid,text), platform.file_of_run(uuid) TO north_star_workflow_worker;
