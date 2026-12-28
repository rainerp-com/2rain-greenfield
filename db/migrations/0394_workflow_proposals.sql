-- CODE-FLOW-1: a workflow may PROPOSE an act to a person and wait with branches. A proposal is a prepared
-- press and never an approval: the robot gets no right, writes no yes and runs no such act. Whoever says yes
-- does it by their own press, in their own transaction, and that transaction marks the proposal done.
--
-- LOCK ORDER, for everybody: active pointer, policy epoch, the run, the proposal, then whatever the act locks.
-- `north_star.workflow_proposal` is the proposal a transaction answers. It costs any other write nothing: the
-- trigger on receipts fires only where it is set (as `north_star.standing_work`, 0255).

CREATE TABLE platform.workflow_proposals (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, run_id uuid NOT NULL,
  cursor integer NOT NULL CHECK (cursor BETWEEN 0 AND 63),
  -- One for the life of the proposal: also the request key of whoever says yes.
  proposal_id uuid NOT NULL,
  workflow_id text NOT NULL, company_id uuid NOT NULL,
  act text NOT NULL, record_type text NOT NULL, record_id uuid NOT NULL,
  plan bytea NOT NULL CHECK (octet_length(plan) BETWEEN 2 AND 65536),
  plan_digest text NOT NULL CHECK (plan_digest = encode(sha256(plan),'hex')),
  fence bigint NOT NULL CHECK (fence > 0),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','done','declined','withdrawn','lapsed')),
  -- Why it lapsed; only a run that was suspended opens it again.
  reason text CHECK (reason IN ('run-ended','run-stopped','run-failed','run-suspended')),
  proposed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  answered_by uuid, answered_at timestamptz,
  note text CHECK (length(note) BETWEEN 1 AND 500),
  -- What the act changed or made, from the change document of its own receipt.
  made_type text, made_id uuid, change_document_id uuid,
  -- The transaction that answers it, and how the records stood when it began.
  taken_xid xid8, taken_seen jsonb,
  PRIMARY KEY (tenant_id, environment_id, run_id, cursor),
  UNIQUE (tenant_id, environment_id, proposal_id),
  FOREIGN KEY (tenant_id, environment_id, run_id) REFERENCES platform.workflow_runs (tenant_id, environment_id, run_id),
  CHECK ((status = 'lapsed') = (reason IS NOT NULL)),
  CHECK ((status = 'done') = (change_document_id IS NOT NULL)),
  CHECK (status NOT IN ('done','declined') OR (answered_by IS NOT NULL AND answered_at IS NOT NULL))
);
CREATE INDEX workflow_proposals_open_idx ON platform.workflow_proposals (tenant_id, environment_id, company_id, proposed_at)
  WHERE status = 'open';
CREATE INDEX workflow_proposals_record_idx ON platform.workflow_proposals (tenant_id, environment_id, record_id);
-- What a record's own page asks: the runs it started.
CREATE INDEX workflow_instances_record_idx ON platform.workflow_instances (tenant_id, environment_id, trigger_record_id);

-- What a run waits for, beside its proposals. Kept as evidence; only the wait of a run's last call is looked at.
CREATE TABLE platform.workflow_waits (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, run_id uuid NOT NULL,
  cursor integer NOT NULL CHECK (cursor BETWEEN 0 AND 63),
  company_id uuid NOT NULL,
  -- Milliseconds are counted from here, whatever happens to the run meanwhile.
  began_at timestamptz NOT NULL,
  due_at timestamptz, due_day date,
  ended boolean NOT NULL DEFAULT false,
  looked_at timestamptz NOT NULL DEFAULT '-infinity',
  PRIMARY KEY (tenant_id, environment_id, run_id, cursor),
  FOREIGN KEY (tenant_id, environment_id, run_id) REFERENCES platform.workflow_runs (tenant_id, environment_id, run_id)
);
CREATE INDEX workflow_waits_look_idx ON platform.workflow_waits (tenant_id, environment_id, looked_at, run_id, cursor)
  WHERE NOT ended;
CREATE TABLE platform.workflow_record_waits (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, run_id uuid NOT NULL,
  cursor integer NOT NULL, record_type text NOT NULL, record_id uuid NOT NULL,
  -- The revision after which a change is looked at: the body's own, then the last one looked at.
  after bigint NOT NULL CHECK (after > 0),
  PRIMARY KEY (tenant_id, environment_id, run_id, cursor, record_type, record_id),
  FOREIGN KEY (tenant_id, environment_id, run_id, cursor)
    REFERENCES platform.workflow_waits (tenant_id, environment_id, run_id, cursor)
);

DO $policies$
DECLARE name text; scoped text := $s$tenant_id = nullif(current_setting('north_star.tenant_id', true), '')::uuid
    AND environment_id = nullif(current_setting('north_star.environment_id', true), '')::uuid$s$; BEGIN
  FOREACH name IN ARRAY ARRAY['workflow_proposals','workflow_waits','workflow_record_waits'] LOOP
    EXECUTE format('ALTER TABLE platform.%I ENABLE ROW LEVEL SECURITY', name);
    EXECUTE format('ALTER TABLE platform.%I FORCE ROW LEVEL SECURITY', name);
    EXECUTE format('REVOKE ALL ON platform.%I FROM PUBLIC', name);
    -- The worker reads how a proposal stands. It writes none of the three but through the functions below.
    EXECUTE format('CREATE POLICY workflow_scoped_worker ON platform.%I FOR SELECT TO north_star_workflow_worker USING (%s)', name, scoped); END LOOP; END
$policies$;
-- How a proposal stands and what it made; who answered it, and the reason they gave, is nothing to the worker.
GRANT SELECT (tenant_id,environment_id,run_id,cursor,status,made_id) ON platform.workflow_proposals TO north_star_workflow_worker;
GRANT SELECT ON platform.workflow_waits,platform.workflow_record_waits TO north_star_workflow_worker;

-- A record as it stands: its one company, its revision, whether it is archived. No row: there is none, or its ID
-- stands in two companies.
CREATE FUNCTION north_star_internal.workflow_record_now(t uuid, e uuid, release uuid, type text, record uuid)
RETURNS TABLE (company uuid, revision bigint, archived boolean) LANGUAGE plpgsql STABLE
SET search_path = pg_catalog, pg_temp AS $$
DECLARE target jsonb; BEGIN
  SELECT x INTO target FROM jsonb_array_elements(
      north_star_internal.workflow_release_projection(t,e,release,'storage-target')->'entities') x WHERE x->>'entityId' = type;
  IF target->>'storageClass' IS DISTINCT FROM 'dedicatedTable' OR target->>'physicalTableName' IS NULL
     OR target #>> '{recordIdentity,column}' IS NULL OR target #>> '{optimisticRevision,column}' IS NULL
     OR target #>> '{archive,archivedAtColumn}' IS NULL THEN RETURN; END IF;
  RETURN QUERY EXECUTE format(
    'SELECT (array_agg(c))[1], (array_agg(v))[1], bool_or(a) FROM (
       SELECT %s AS c, %I::bigint AS v, %I IS NOT NULL AS a FROM north_star_module.%I
        WHERE tenant_id = $1 AND environment_id = $2 AND %I = $3 LIMIT 2) one HAVING count(*) = 1',
    CASE WHEN target ? 'legalEntity' THEN format('%I', target #>> '{legalEntity,column}') ELSE 'NULL::uuid' END,
    target #>> '{optimisticRevision,column}', target #>> '{archive,archivedAtColumn}', target->>'physicalTableName',
    target #>> '{recordIdentity,column}') USING t, e, record; END $$;

-- The records a proposal rests on, each as it stands now.
CREATE FUNCTION north_star_internal.workflow_seen_now(t uuid, e uuid, release uuid, seen jsonb) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object('recordTypeId',s->>'recordTypeId','recordId',s->>'recordId',
      'revision',one.revision,'archived',coalesce(one.archived,true)) ORDER BY s->>'recordTypeId',s->>'recordId'),'[]'::jsonb)
    FROM jsonb_array_elements(seen) s
    LEFT JOIN LATERAL north_star_internal.workflow_record_now(t,e,release,s->>'recordTypeId',(s->>'recordId')::uuid) one ON true
$$;

-- Whether this run may act or be answered: started by a definition that was verified and approved, and pinned to
-- the release that is live at its fence (0276's `workflow_lock_runnable_effect` asks the same).
CREATE FUNCTION north_star_internal.workflow_run_stands(r platform.workflow_runs) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT FROM platform.active_release_pointers p
    JOIN platform.workflow_definitions d ON (d.tenant_id,d.environment_id,d.release_id,d.workflow_id)=(r.tenant_id,r.environment_id,r.release_id,r.workflow_id)
    JOIN platform.workflow_activation_watermarks w ON (w.tenant_id,w.environment_id,w.pointer_id,w.fence)
      =(r.tenant_id,r.environment_id,r.pointer_id,r.initial_fence)
    JOIN platform.workflow_activation_watermarks a ON (a.tenant_id,a.environment_id,a.pointer_id,a.fence,a.release_id,a.release_root)
      =(r.tenant_id,r.environment_id,r.pointer_id,r.execution_fence,r.release_id,r.release_root)
   WHERE (p.tenant_id,p.environment_id,p.pointer_id,p.release_id,p.fence)
      =(r.tenant_id,r.environment_id,r.pointer_id,r.release_id,r.execution_fence)
     AND w.verified_approval_binding AND a.verified_approval_binding
     AND w.definition_bindings->d.workflow_id->>'digest' = platform.workflow_definition_digest(d)
     AND a.definition_bindings->d.workflow_id->>'digest' = w.definition_bindings->d.workflow_id->>'digest')
$$;

-- The worker opens what the body asked for, under the run's lock and in the transaction of its journal. The plan
-- is made here, from the journal and the definition that was approved, never from what the worker says: it hands
-- in only which records the body has read (their revisions are looked up here too, for the act's own record).
CREATE FUNCTION platform.workflow_open_proposal(run uuid, at_cursor integer, proposal uuid, type text, seen jsonb)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  r platform.workflow_runs%ROWTYPE; d platform.workflow_definitions%ROWTYPE; i platform.workflow_instances%ROWTYPE;
  request jsonb; own record; body bytea; rests jsonb; BEGIN
  SELECT * INTO r FROM platform.workflow_runs x WHERE (x.tenant_id,x.environment_id,x.run_id)=(t,e,run) FOR UPDATE;
  IF NOT FOUND OR r.status <> 'RUNNABLE' OR NOT north_star_internal.workflow_run_stands(r) THEN RETURN false; END IF;
  SELECT * INTO STRICT d FROM platform.workflow_definitions x
    WHERE (x.tenant_id,x.environment_id,x.release_id,x.workflow_id)=(t,e,r.release_id,r.workflow_id);
  SELECT * INTO STRICT i FROM platform.workflow_instances x WHERE (x.tenant_id,x.environment_id,x.instance_id)=(t,e,r.instance_id);
  SELECT convert_from(j.canonical_bytes,'UTF8')::jsonb INTO request FROM platform.workflow_journal j
    WHERE (j.tenant_id,j.environment_id,j.run_id,j.cursor,j.kind)=(t,e,run,at_cursor,'REQUEST');
  IF request->>'kind' IS DISTINCT FROM 'propose' OR NOT coalesce(d.grants->'proposes' ? (request->>'act'),false)
     OR NOT pg_input_is_valid(coalesce(request #>> '{input,recordId}','-'),'uuid') THEN RETURN false; END IF;
  SELECT * INTO own FROM north_star_internal.workflow_record_now(t,e,r.release_id,type,(request #>> '{input,recordId}')::uuid);
  IF NOT FOUND OR own.archived OR own.company IS DISTINCT FROM i.legal_entity_id THEN RETURN false; END IF;
  -- The act's own record with the others, each once, as the body last read it.
  SELECT jsonb_agg(jsonb_build_object('recordTypeId',one.type,'recordId',one.id,'revision',one.revision) ORDER BY one.type,one.id)
    INTO rests FROM (SELECT DISTINCT ON (type,id) x.* FROM (
      SELECT s->>'recordTypeId' AS type, s->>'recordId' AS id, (s->>'revision')::bigint AS revision, 0 AS late FROM jsonb_array_elements(seen) s
      UNION ALL SELECT workflow_open_proposal.type, request #>> '{input,recordId}', own.revision, 1) x
      ORDER BY type,id,late) one;
  body := convert_to(jsonb_build_object('act',request->>'act','input',request->'input','says',request->>'says',
    'run',run,'cursor',at_cursor,'workflow',r.workflow_id,'company',i.legal_entity_id,'type',type,
    'release',r.release_id,'root',r.release_root,'seen',rests)::text,'UTF8');
  INSERT INTO platform.workflow_proposals (tenant_id,environment_id,run_id,cursor,proposal_id,workflow_id,company_id,
      act,record_type,record_id,plan,plan_digest,fence)
    VALUES (t,e,run,at_cursor,proposal,r.workflow_id,i.legal_entity_id,request->>'act',type,
      (request #>> '{input,recordId}')::uuid,body,encode(sha256(body),'hex'),r.execution_fence);
  RETURN true; END $$;

-- The body takes one back, or learns which answer came first. The worker holds the run.
CREATE FUNCTION platform.workflow_withdraw_proposal(run uuid, at_cursor integer) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); said text; BEGIN
  PERFORM 1 FROM platform.workflow_runs x WHERE (x.tenant_id,x.environment_id,x.run_id,x.status)=(t,e,run,'RUNNABLE') FOR UPDATE;
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT p.status INTO said FROM platform.workflow_proposals p
    WHERE (p.tenant_id,p.environment_id,p.run_id,p.cursor)=(t,e,run,at_cursor) FOR UPDATE;
  IF said <> 'open' THEN RETURN said; END IF;
  UPDATE platform.workflow_proposals p SET status='withdrawn' WHERE (p.tenant_id,p.environment_id,p.run_id,p.cursor)=(t,e,run,at_cursor);
  RETURN 'withdrawn'; END $$;

-- However a run ends, what it asked ends with it, in the same transaction. A suspended run that a person lets go
-- on (0054, same release, new fence) asks again: the same proposal, never one that was answered or taken back.
CREATE FUNCTION north_star_internal.workflow_run_proposals() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF NEW.status IN ('COMPLETED','CANCELLED','QUARANTINED','SUSPENDED') THEN
    UPDATE platform.workflow_proposals p SET status='lapsed', reason=CASE NEW.status WHEN 'COMPLETED' THEN 'run-ended'
        WHEN 'CANCELLED' THEN 'run-stopped' WHEN 'QUARANTINED' THEN 'run-failed' ELSE 'run-suspended' END
      WHERE (p.tenant_id,p.environment_id,p.run_id)=(NEW.tenant_id,NEW.environment_id,NEW.run_id)
        AND (p.status='open' OR (p.status='lapsed' AND p.reason='run-suspended' AND NEW.status<>'SUSPENDED'));
  ELSIF OLD.status='SUSPENDED' THEN
    UPDATE platform.workflow_proposals p SET status='open', reason=NULL, fence=NEW.execution_fence
      WHERE (p.tenant_id,p.environment_id,p.run_id)=(NEW.tenant_id,NEW.environment_id,NEW.run_id)
        AND p.status='lapsed' AND p.reason='run-suspended'; END IF;
  RETURN NULL; END $$;
CREATE TRIGGER workflow_run_proposals AFTER UPDATE OF status ON platform.workflow_runs FOR EACH ROW
  WHEN (OLD.status IS DISTINCT FROM NEW.status) EXECUTE FUNCTION north_star_internal.workflow_run_proposals();

-- A person begins to answer: the locks in the one order, the proposal still open, its run still standing, the plan
-- the one that was read. Answers 'taken', or how it stands. Closed in a signed-in store (saveWorkflow is too).
CREATE FUNCTION north_star_internal.workflow_answerable(proposal uuid, digest text) RETURNS text
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  person uuid := nullif(current_setting('north_star.principal_id',true),'')::uuid;
  r platform.workflow_runs%ROWTYPE; p platform.workflow_proposals%ROWTYPE; BEGIN
  IF EXISTS (SELECT FROM north_star_internal.staff_store_mode WHERE mode='pilot') THEN RETURN 'closed'; END IF;
  IF person IS NULL OR north_star_internal.is_not_a_person(t,e,person) THEN RETURN 'refused'; END IF;
  PERFORM 1 FROM platform.active_release_pointers x WHERE (x.tenant_id,x.environment_id)=(t,e) FOR SHARE;
  PERFORM 1 FROM platform.current_policy_epochs x WHERE (x.tenant_id,x.environment_id)=(t,e) FOR SHARE;
  SELECT x.* INTO r FROM platform.workflow_runs x WHERE (x.tenant_id,x.environment_id,x.run_id)=(t,e,
    (SELECT o.run_id FROM platform.workflow_proposals o WHERE (o.tenant_id,o.environment_id,o.proposal_id)=(t,e,proposal))) FOR UPDATE;
  IF NOT FOUND THEN RETURN 'refused'; END IF;
  SELECT x.* INTO STRICT p FROM platform.workflow_proposals x WHERE (x.tenant_id,x.environment_id,x.proposal_id)=(t,e,proposal) FOR UPDATE;
  IF p.status <> 'open' THEN RETURN p.status; END IF;
  IF r.status NOT IN ('RUNNABLE','WAITING','CAPACITY_WAIT') OR p.fence <> r.execution_fence
     OR NOT north_star_internal.workflow_run_stands(r) THEN RETURN 'lapsed'; END IF;
  IF p.plan_digest IS DISTINCT FROM digest OR p.taken_xid = pg_current_xact_id() THEN RETURN 'changed'; END IF;
  RETURN 'taken'; END $$;

-- The yes, first thing in the transaction of the act. It says nothing is done: only the act's own receipt does.
CREATE FUNCTION platform.workflow_take_proposal(proposal uuid, digest text) RETURNS TABLE (answer text, seen jsonb)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); plan jsonb; BEGIN
  IF coalesce(current_setting('north_star.workflow_proposal',true),'') <> '' THEN RAISE EXCEPTION 'workflow.oneYesOnePress'; END IF;
  answer := north_star_internal.workflow_answerable(proposal,digest);
  IF answer <> 'taken' THEN RETURN NEXT; RETURN; END IF;
  SELECT convert_from(p.plan,'UTF8')::jsonb INTO plan FROM platform.workflow_proposals p
    WHERE (p.tenant_id,p.environment_id,p.proposal_id)=(t,e,proposal);
  seen := north_star_internal.workflow_seen_now(t,e,(plan->>'release')::uuid,plan->'seen');
  UPDATE platform.workflow_proposals p SET taken_xid=pg_current_xact_id(), taken_seen=seen,
      answered_by=nullif(current_setting('north_star.principal_id',true),'')::uuid
    WHERE (p.tenant_id,p.environment_id,p.proposal_id)=(t,e,proposal);
  PERFORM set_config('north_star.workflow_proposal',proposal::text,true);
  RETURN NEXT; END $$;

-- The no: nothing is done, and the run goes on with it.
CREATE FUNCTION platform.workflow_decline_proposal(proposal uuid, digest text, why text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  said text := north_star_internal.workflow_answerable(proposal,digest); of_run uuid; BEGIN
  IF said <> 'taken' THEN RETURN said; END IF;
  UPDATE platform.workflow_proposals p SET status='declined', answered_at=clock_timestamp(),
      answered_by=nullif(current_setting('north_star.principal_id',true),'')::uuid, note=nullif(btrim(why),'')
    WHERE (p.tenant_id,p.environment_id,p.proposal_id)=(t,e,proposal) RETURNING p.run_id INTO of_run;
  UPDATE platform.workflow_runs r SET status='RUNNABLE' WHERE (r.tenant_id,r.environment_id,r.run_id,r.status)=(t,e,of_run,'WAITING');
  RETURN 'declined'; END $$;

-- The one place that says "done": the act's own receipt, in its own transaction, by the person who said yes.
CREATE FUNCTION north_star_internal.workflow_proposal_done() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE p platform.workflow_proposals%ROWTYPE; change record; BEGIN
  SELECT x.* INTO p FROM platform.workflow_proposals x WHERE (x.tenant_id,x.environment_id,x.proposal_id)
    =(NEW.tenant_id,NEW.environment_id,current_setting('north_star.workflow_proposal')::uuid);
  IF NOT FOUND OR p.taken_xid IS DISTINCT FROM pg_current_xact_id() OR p.answered_by IS DISTINCT FROM NEW.principal_id
    THEN RAISE EXCEPTION 'workflow.otherPress'; END IF;
  -- The act's own receipt: under its name, or, of a button that makes a record, under the key of this press and
  -- the name of what it made. What the act also does has receipts of its own.
  IF p.status = 'done' OR (NEW.action_id <> p.act AND NEW.idempotency_key <> p.proposal_id) THEN RETURN NULL; END IF;
  SELECT c.record_type, c.record_id INTO STRICT change FROM platform.trust_business_change_documents c
    WHERE (c.tenant_id,c.environment_id,c.change_document_id)=(NEW.tenant_id,NEW.environment_id,NEW.change_document_id);
  UPDATE platform.workflow_proposals x SET status='done', answered_at=clock_timestamp(), change_document_id=NEW.change_document_id,
      made_type=change.record_type, made_id=CASE WHEN pg_input_is_valid(change.record_id,'uuid') THEN change.record_id::uuid END
    WHERE (x.tenant_id,x.environment_id,x.proposal_id)=(p.tenant_id,p.environment_id,p.proposal_id);
  UPDATE platform.workflow_runs r SET status='RUNNABLE' WHERE (r.tenant_id,r.environment_id,r.run_id,r.status)
    =(p.tenant_id,p.environment_id,p.run_id,'WAITING');
  RETURN NULL; END $$;
CREATE TRIGGER workflow_proposal_done AFTER INSERT ON platform.semantic_operation_receipts FOR EACH ROW
  WHEN (coalesce(current_setting('north_star.workflow_proposal',true),'') <> '')
  EXECUTE FUNCTION north_star_internal.workflow_proposal_done();

-- At the commit: a yes that did nothing is no yes, and what the proposal rests on is as the person read it, but
-- for what this very press changed.
CREATE FUNCTION north_star_internal.workflow_proposal_kept() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE p platform.workflow_proposals%ROWTYPE; BEGIN
  SELECT x.* INTO STRICT p FROM platform.workflow_proposals x WHERE (x.tenant_id,x.environment_id,x.proposal_id)
    =(NEW.tenant_id,NEW.environment_id,NEW.proposal_id);
  IF p.taken_xid IS DISTINCT FROM pg_current_xact_id() THEN RETURN NULL; END IF;
  IF p.status <> 'done' THEN RAISE EXCEPTION 'workflow.nothingDone'; END IF;
  IF EXISTS (SELECT FROM jsonb_array_elements(p.taken_seen) s JOIN platform.trust_business_change_documents c
      ON (c.tenant_id,c.environment_id,c.record_type,c.record_id)=(p.tenant_id,p.environment_id,s->>'recordTypeId',s->>'recordId')
     AND c.revision > (s->>'revision')::bigint WHERE c.writer_xid IS DISTINCT FROM pg_current_xact_id())
    THEN RAISE EXCEPTION 'workflow.changedMeanwhile'; END IF;
  RETURN NULL; END $$;
CREATE CONSTRAINT TRIGGER workflow_proposal_kept AFTER UPDATE ON platform.workflow_proposals DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW WHEN (NEW.taken_xid IS NOT NULL) EXECUTE FUNCTION north_star_internal.workflow_proposal_kept();

-- A wait begins. Milliseconds count from `at_time`, the worker's own clock as for `sleep`; a day begins when the
-- company's own calendar says so.
CREATE FUNCTION platform.workflow_begin_wait(run uuid, at_cursor integer, at_time timestamptz, due timestamptz, on_day date, records jsonb)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); of_company uuid; BEGIN
  SELECT i.legal_entity_id INTO of_company FROM platform.workflow_runs r
    JOIN platform.workflow_instances i USING (tenant_id,environment_id,instance_id,workflow_id)
    WHERE (r.tenant_id,r.environment_id,r.run_id,r.status)=(t,e,run,'RUNNABLE') FOR UPDATE OF r;
  IF of_company IS NULL THEN RETURN false; END IF;
  INSERT INTO platform.workflow_waits (tenant_id,environment_id,run_id,cursor,company_id,began_at,due_at,due_day)
    VALUES (t,e,run,at_cursor,of_company,at_time,due,on_day);
  INSERT INTO platform.workflow_record_waits (tenant_id,environment_id,run_id,cursor,record_type,record_id,after)
    SELECT t,e,run,at_cursor,x->>'recordTypeId',(x->>'recordId')::uuid,min((x->>'after')::bigint)
      FROM jsonb_array_elements(records) x GROUP BY 1,2,3,4,5,6;
  RETURN true; END $$;
-- How a wait stands for time: which day the company has at this moment, or none where it has no calendar.
CREATE FUNCTION platform.workflow_wait_day(run uuid, at_time timestamptz) RETURNS date
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); today date; BEGIN
  SELECT north_star_internal.business_day_of(cal.time_zone,cal.business_day_boundary,at_time) INTO today
    FROM platform.workflow_runs r JOIN platform.workflow_instances i USING (tenant_id,environment_id,instance_id,workflow_id)
    CROSS JOIN LATERAL north_star_internal.business_calendar_at(t,e,i.legal_entity_id,at_time) cal
    WHERE (r.tenant_id,r.environment_id,r.run_id)=(t,e,run);
  RETURN today; END $$;
CREATE FUNCTION platform.workflow_end_wait(run uuid, at_cursor integer) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  UPDATE platform.workflow_waits w SET ended=true WHERE (w.tenant_id,w.environment_id,w.run_id,w.cursor)
    =(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),run,at_cursor)
$$;

-- One bounded look, in turns: the `most` waits looked at longest ago, by index, and the change documents of the
-- records they name (0097's index). Nothing of a record is read here. It only makes the run look for itself, once
-- for each change; whether the branch is met is answered by the run's own granted read.
CREATE FUNCTION platform.workflow_wake_waits(at_time timestamptz, most integer) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  one record; changed integer; woken integer := 0; days jsonb := '{}'::jsonb; BEGIN
  FOR one IN SELECT w.* FROM platform.workflow_waits w JOIN platform.workflow_runs r USING (tenant_id,environment_id,run_id)
      WHERE (w.tenant_id,w.environment_id)=(t,e) AND NOT w.ended AND r.status='WAITING'
      ORDER BY w.looked_at,w.run_id,w.cursor LIMIT least(most,500) FOR UPDATE OF r SKIP LOCKED LOOP
    UPDATE platform.workflow_waits w SET looked_at=clock_timestamp() WHERE (w.tenant_id,w.environment_id,w.run_id,w.cursor)
      =(t,e,one.run_id,one.cursor);
    IF one.due_day IS NOT NULL AND NOT days ? one.company_id::text THEN
      days := days || jsonb_build_object(one.company_id::text,platform.workflow_wait_day(one.run_id,at_time)); END IF;
    UPDATE platform.workflow_record_waits x SET after=latest.revision
      FROM platform.workflow_record_waits own CROSS JOIN LATERAL (SELECT max(c.revision) AS revision
          FROM platform.trust_business_change_documents c WHERE (c.tenant_id,c.environment_id,c.record_type,c.record_id)
            =(t,e,own.record_type,own.record_id::text) AND c.revision>own.after) latest
     WHERE (own.tenant_id,own.environment_id,own.run_id,own.cursor)=(t,e,one.run_id,one.cursor) AND latest.revision IS NOT NULL
       AND (x.tenant_id,x.environment_id,x.run_id,x.cursor,x.record_type,x.record_id)
          =(own.tenant_id,own.environment_id,own.run_id,own.cursor,own.record_type,own.record_id);
    GET DIAGNOSTICS changed = ROW_COUNT;
    IF changed > 0 OR one.due_at <= at_time OR one.due_day <= (days->>one.company_id::text)::date THEN
      UPDATE platform.workflow_runs r SET status='RUNNABLE' WHERE (r.tenant_id,r.environment_id,r.run_id)=(t,e,one.run_id);
      woken := woken+1; END IF; END LOOP;
  RETURN woken; END $$;

-- Waits of weeks have a limit of their own, far below the one all workflows share (0067), so that one that nobody
-- answers never keeps another from starting. What does not fit waits its turn and is told by its name.
ALTER TABLE north_star_internal.workflow_start_limits ADD COLUMN flow_open integer NOT NULL DEFAULT 500 CHECK (flow_open > 0);
CREATE INDEX workflow_runs_open_of_workflow_idx ON platform.workflow_runs (tenant_id,environment_id,workflow_id)
  WHERE status NOT IN ('COMPLETED','CANCELLED','QUARANTINED');
CREATE FUNCTION north_star_internal.workflow_limit_flow() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE of_company uuid; BEGIN
  IF NOT EXISTS (SELECT FROM platform.workflow_definitions d WHERE (d.tenant_id,d.environment_id,d.release_id,d.workflow_id)
      =(NEW.tenant_id,NEW.environment_id,NEW.release_id,NEW.workflow_id) AND d.grants ? 'proposes') THEN RETURN NEW; END IF;
  PERFORM pg_advisory_xact_lock(north_star_internal.workflow_limit_key(NEW.tenant_id,NEW.environment_id));
  -- A duplicate start is the unique constraint's to refuse, also at the limit.
  IF EXISTS (SELECT FROM platform.workflow_runs r WHERE (r.tenant_id,r.environment_id,r.instance_id)
      =(NEW.tenant_id,NEW.environment_id,NEW.instance_id)) THEN RETURN NEW; END IF;
  SELECT i.legal_entity_id INTO of_company FROM platform.workflow_instances i
    WHERE (i.tenant_id,i.environment_id,i.instance_id)=(NEW.tenant_id,NEW.environment_id,NEW.instance_id);
  IF (SELECT count(*) FROM platform.workflow_runs r JOIN platform.workflow_instances i USING (tenant_id,environment_id,instance_id,workflow_id)
      WHERE (r.tenant_id,r.environment_id,r.workflow_id)=(NEW.tenant_id,NEW.environment_id,NEW.workflow_id)
        AND r.status NOT IN ('COMPLETED','CANCELLED','QUARANTINED') AND i.legal_entity_id=of_company)
     < (SELECT l.flow_open FROM north_star_internal.workflow_start_limits l) THEN RETURN NEW; END IF;
  INSERT INTO platform.workflow_deferred_starts (tenant_id,environment_id,instance_id,workflow_id,pointer_id,fence,disposition,not_before)
    VALUES (NEW.tenant_id,NEW.environment_id,NEW.instance_id,NEW.workflow_id,NEW.pointer_id,NEW.initial_fence,'deferred',
      clock_timestamp()+interval '15 minutes')
    ON CONFLICT (tenant_id,environment_id,instance_id) DO UPDATE SET not_before=EXCLUDED.not_before
      WHERE platform.workflow_deferred_starts.disposition='deferred';
  RETURN NULL; END $$;
-- Before `workflow_limit_start`: triggers of one kind run in the order of their names.
CREATE TRIGGER workflow_limit_flow BEFORE INSERT ON platform.workflow_runs
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.workflow_limit_flow();

-- Stop: no further step. The same people who may retry or cancel a suspended run (0054), and nobody else.
CREATE FUNCTION platform.workflow_stop_run(run uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  person uuid := nullif(current_setting('north_star.principal_id',true),'')::uuid; at_fence bigint; BEGIN
  IF person IS NULL OR north_star_internal.is_not_a_person(t,e,person)
     OR EXISTS (SELECT FROM north_star_internal.staff_store_mode WHERE mode='pilot') THEN RETURN false; END IF;
  PERFORM 1 FROM platform.release_activation_authority_epochs x WHERE x.tenant_id=t FOR SHARE;
  IF NOT coalesce((SELECT v.eligible FROM platform.release_approver_eligibility_events v
      WHERE v.tenant_id=t AND v.principal_id=person ORDER BY v.policy_version DESC LIMIT 1),false) THEN RETURN false; END IF;
  -- Whoever approves designs alone neither retries nor cancels a run (0192), and so stops none.
  IF north_star_internal.staff_design_review_only(t,person) THEN RETURN false; END IF;
  PERFORM 1 FROM platform.active_release_pointers x WHERE (x.tenant_id,x.environment_id)=(t,e) FOR SHARE;
  SELECT r.execution_fence INTO at_fence FROM platform.workflow_runs r WHERE (r.tenant_id,r.environment_id,r.run_id)=(t,e,run)
    AND r.status IN ('RUNNABLE','WAITING','CAPACITY_WAIT','SUSPENDED') FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  UPDATE platform.workflow_runs r SET status='CANCELLED', reason='stopped-by-person' WHERE (r.tenant_id,r.environment_id,r.run_id)=(t,e,run);
  INSERT INTO platform.workflow_journal (tenant_id,environment_id,run_id,cursor,kind,canonical_bytes) VALUES (t,e,run,0,'CONTROL',
    convert_to(format('{"fence":"%s","operator":"%s","reason":"stopped-by-person"}',at_fence,person),'UTF8'));
  RETURN true; END $$;

-- What the application reads to tell a person of proposals and runs. It decides who is told what: the act's right,
-- the record's own read, and everything the run had read before (`rests`). A robot asks for nothing here.
CREATE FUNCTION platform.workflow_proposal_rows(only_proposal uuid, only_company uuid, only_record uuid, most integer)
RETURNS TABLE (proposal_id uuid, run_id uuid, cursor integer, workflow_id text, company_id uuid, act text, record_type text,
  record_id uuid, plan jsonb, digest text, status text, reason text, proposed_at timestamptz, answered_by uuid,
  answered_at timestamptz, note text, made_type text, made_id uuid, seen_now jsonb, reads jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT p.proposal_id,p.run_id,p.cursor,p.workflow_id,p.company_id,p.act,p.record_type,p.record_id,
      convert_from(p.plan,'UTF8')::jsonb,p.plan_digest,p.status,p.reason,p.proposed_at,p.answered_by,p.answered_at,p.note,
      p.made_type,p.made_id,
      CASE WHEN only_proposal IS NOT NULL THEN north_star_internal.workflow_seen_now(p.tenant_id,p.environment_id,
        (convert_from(p.plan,'UTF8')::jsonb->>'release')::uuid,convert_from(p.plan,'UTF8')::jsonb->'seen') END,
      (SELECT coalesce(jsonb_agg(jsonb_build_object('call',convert_from(q.canonical_bytes,'UTF8')::jsonb,
          'result',CASE WHEN only_proposal IS NOT NULL THEN convert_from(a.canonical_bytes,'UTF8')::jsonb END) ORDER BY q.cursor),'[]'::jsonb)
        FROM platform.workflow_journal q JOIN platform.workflow_journal a
          ON (a.tenant_id,a.environment_id,a.run_id,a.cursor,a.kind)=(q.tenant_id,q.environment_id,q.run_id,q.cursor,'RESULT')
       WHERE (q.tenant_id,q.environment_id,q.run_id,q.kind)=(p.tenant_id,p.environment_id,p.run_id,'REQUEST') AND q.cursor<p.cursor
         AND convert_from(q.canonical_bytes,'UTF8')::jsonb->>'kind'='query')
    FROM platform.workflow_proposals p
   WHERE (p.tenant_id,p.environment_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id())
     AND NOT north_star_internal.is_not_a_person(p.tenant_id,p.environment_id,nullif(current_setting('north_star.principal_id',true),'')::uuid)
     -- Who may do the act and read what it rests on is asked by the application alone: closed in a signed-in store.
     AND NOT EXISTS (SELECT FROM north_star_internal.staff_store_mode WHERE mode='pilot')
     AND CASE WHEN only_proposal IS NOT NULL THEN p.proposal_id=only_proposal ELSE p.status='open' END
     AND (only_company IS NULL OR p.company_id=only_company) AND (only_record IS NULL OR p.record_id=only_record)
   ORDER BY p.proposed_at,p.run_id,p.cursor LIMIT least(most,501)
$$;

-- Try again: the same people, a run that a changed release suspended, and that release live again. The same pins,
-- journal and keys, so a finished step is replayed and an effect that was under way is found by its receipt
-- before anything else is asked (`workflow_apply_remedy` holds every condition; this only names the run).
CREATE FUNCTION platform.workflow_try_again(run uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  old_fence bigint; new_fence bigint; entries integer; BEGIN
  IF EXISTS (SELECT FROM north_star_internal.staff_store_mode WHERE mode='pilot') THEN RETURN false; END IF;
  SELECT r.execution_fence INTO old_fence FROM platform.workflow_runs r
    WHERE (r.tenant_id,r.environment_id,r.run_id,r.status)=(t,e,run,'SUSPENDED');
  SELECT p.fence INTO new_fence FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id)=(t,e);
  IF old_fence IS NULL OR new_fence IS NULL THEN RETURN false; END IF;
  SELECT count(*)::int INTO entries FROM platform.workflow_journal j
    WHERE (j.tenant_id,j.environment_id,j.run_id)=(t,e,run) AND j.kind IN ('REQUEST','RESULT');
  RETURN platform.workflow_apply_remedy(run,old_fence,new_fence,'retry',entries); END $$;

-- Whether this person may stop a run and let one go on: who approves releases (0054).
CREATE FUNCTION platform.workflow_may_stop() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT NOT north_star_internal.is_not_a_person(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),
      nullif(current_setting('north_star.principal_id',true),'')::uuid)
    AND NOT EXISTS (SELECT FROM north_star_internal.staff_store_mode WHERE mode='pilot')
    AND coalesce((SELECT v.eligible FROM platform.release_approver_eligibility_events v
      WHERE v.tenant_id=north_star_internal.trusted_tenant_id() AND v.principal_id=nullif(current_setting('north_star.principal_id',true),'')::uuid
      ORDER BY v.policy_version DESC LIMIT 1),false)
    AND NOT north_star_internal.staff_design_review_only(north_star_internal.trusted_tenant_id(),
      nullif(current_setting('north_star.principal_id',true),'')::uuid)
$$;

-- The type of the record that started a run: kept with the run; the one start that keeps none is a posted receipt (0070).
CREATE FUNCTION north_star_internal.workflow_started_type(i platform.workflow_instances) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(i.record_type,'northstar.app:entity.goods_receipt')
$$;

-- The runs of a company's workflows, newest first, each with its steps. A read is named by its
-- query alone: no value and no count of what it gave ever leaves here. The application decides who is told what.
CREATE FUNCTION platform.workflow_run_rows(only_company uuid, only_record uuid, only_run uuid, most integer)
RETURNS TABLE (run_id uuid, release_id uuid, workflow_id text, company_id uuid, status text, reason text, began_at timestamptz,
  record_type text, record_id uuid, waits_until timestamptz, waits_day date, steps jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT r.run_id,r.release_id,r.workflow_id,i.legal_entity_id,r.status,r.reason,r.created_at,north_star_internal.workflow_started_type(i),i.trigger_record_id,w.due_at,w.due_day,
      (SELECT coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('cursor',q.cursor,'at',q.recorded_at,'kind',call.body->>'kind',
          'id',coalesce(call.body->>'id',call.body->>'act',call.body->>'operationId'),
          'says',coalesce(call.body->>'says',call.body->>'summary'),'milliseconds',call.body->'milliseconds',
          'ticket',call.body->'ticket','branches',call.body->'branches','finished',a.cursor IS NOT NULL,
          'twin',CASE WHEN call.body->>'kind'='propose' AND convert_from(a.canonical_bytes,'UTF8')::jsonb<>to_jsonb(q.cursor)
            THEN convert_from(a.canonical_bytes,'UTF8')::jsonb END,
          'met',CASE WHEN call.body->>'kind'='waitFor' THEN convert_from(a.canonical_bytes,'UTF8')::jsonb->'branch' END,
          'proposal',p.proposal_id,'about',CASE WHEN p.proposal_id IS NOT NULL THEN jsonb_build_object('recordTypeId',p.record_type,'recordId',p.record_id) END,
          'answer',coalesce(p.status,asked.stands),'why',p.reason,'by',coalesce(p.answered_by,asked.decided_by),
          'byName',(SELECT s.display_name FROM platform.staff_accounts s WHERE (s.tenant_id,s.environment_id,s.principal_id)
            =(q.tenant_id,q.environment_id,coalesce(p.answered_by,asked.decided_by))),'answeredAt',coalesce(p.answered_at,asked.decided_at),'note',p.note,
          'made',CASE WHEN p.made_id IS NOT NULL THEN jsonb_build_object('recordTypeId',p.made_type,'recordId',p.made_id) END))
          -- Whole, its empty values too: the application asks who may see each field it names, and hands none of it on.
          ||jsonb_build_object('input',call.body->'input') ORDER BY q.cursor),'[]'::jsonb)
        FROM platform.workflow_journal q CROSS JOIN LATERAL (SELECT convert_from(q.canonical_bytes,'UTF8')::jsonb AS body) call
        LEFT JOIN platform.workflow_journal a ON (a.tenant_id,a.environment_id,a.run_id,a.cursor,a.kind)
          =(q.tenant_id,q.environment_id,q.run_id,q.cursor,'RESULT')
        LEFT JOIN platform.workflow_proposals p ON (p.tenant_id,p.environment_id,p.run_id,p.cursor)=(q.tenant_id,q.environment_id,q.run_id,q.cursor)
        LEFT JOIN LATERAL (SELECT CASE x.status WHEN 'APPROVED' THEN 'agreed' WHEN 'DECLINED' THEN 'declined' WHEN 'PENDING' THEN 'open'
              ELSE 'lapsed' END AS stands,x.decided_by,x.decided_at FROM platform.workflow_pending_approvals x
            WHERE (x.tenant_id,x.environment_id,x.run_id,x.cursor)=(q.tenant_id,q.environment_id,q.run_id,q.cursor)
            ORDER BY x.fence DESC LIMIT 1) asked ON true
       WHERE (q.tenant_id,q.environment_id,q.run_id,q.kind)=(r.tenant_id,r.environment_id,r.run_id,'REQUEST'))
    -- Which runs, by index: those a record started or that ask something about it, else all.
    FROM (SELECT x.run_id FROM platform.workflow_runs x
           WHERE only_record IS NULL AND (x.tenant_id,x.environment_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id())
             AND (only_run IS NULL OR x.run_id=only_run)
          UNION SELECT x.run_id FROM platform.workflow_instances s JOIN platform.workflow_runs x USING (tenant_id,environment_id,instance_id)
           WHERE only_record IS NOT NULL AND (s.tenant_id,s.environment_id,s.trigger_record_id)
             =(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),only_record)
          UNION SELECT p.run_id FROM platform.workflow_proposals p
           WHERE only_record IS NOT NULL AND (p.tenant_id,p.environment_id,p.record_id)
             =(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),only_record)) picked
    JOIN platform.workflow_runs r ON (r.tenant_id,r.environment_id,r.run_id)
      =(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),picked.run_id)
    JOIN platform.workflow_instances i USING (tenant_id,environment_id,instance_id,workflow_id)
    LEFT JOIN LATERAL (SELECT x.due_at,x.due_day FROM platform.workflow_waits x WHERE (x.tenant_id,x.environment_id,x.run_id)
      =(r.tenant_id,r.environment_id,r.run_id) AND NOT x.ended ORDER BY x.cursor DESC LIMIT 1) w ON r.status IN ('WAITING','SUSPENDED')
   WHERE (r.tenant_id,r.environment_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id())
     AND NOT north_star_internal.is_not_a_person(r.tenant_id,r.environment_id,nullif(current_setting('north_star.principal_id',true),'')::uuid)
     -- As for the proposals: who may read the record is asked by the application alone.
     AND NOT EXISTS (SELECT FROM north_star_internal.staff_store_mode WHERE mode='pilot')
     AND (only_company IS NULL OR i.legal_entity_id=only_company) AND (only_run IS NULL OR r.run_id=only_run)
   ORDER BY r.created_at DESC,r.run_id LIMIT least(most,501)
$$;

-- What a workflow asked a yes for that it then does itself (`requestApproval`, 0041): the same list tells of it. Who may
-- decide is the very function that decides; one that this person decided is told to them again, for a lost answer.
CREATE FUNCTION platform.workflow_asked_rows(only_run uuid, only_company uuid, only_record uuid)
RETURNS TABLE (run_id uuid, release_id uuid, cursor integer, fence bigint, digest text, workflow_id text, company_id uuid, act text, record_type text,
  record_id uuid, input jsonb, says text, status text, asked_at timestamptz, reads jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  WITH found AS (
    SELECT a.run_id,a.cursor,a.fence,a.plan,a.plan_digest,'open'::text AS stands FROM platform.workflow_approval_worklist(only_run) a
    UNION ALL
    SELECT x.run_id,x.cursor,x.fence,x.plan,x.plan_digest,CASE x.status WHEN 'APPROVED' THEN 'agreed' ELSE 'declined' END
      FROM platform.workflow_pending_approvals x
     WHERE only_run IS NOT NULL AND (x.tenant_id,x.environment_id,x.run_id)
         =(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),only_run)
       AND x.status IN ('APPROVED','DECLINED') AND x.decided_by=nullif(current_setting('north_star.principal_id',true),'')::uuid)
  SELECT f.run_id,r.release_id,f.cursor,f.fence,f.plan_digest,r.workflow_id,i.legal_entity_id,plan.body#>>'{request,operationId}',
      north_star_internal.workflow_started_type(i),i.trigger_record_id,
      plan.body#>'{request,input}',plan.body#>>'{request,summary}',f.stands,q.recorded_at,
      (SELECT coalesce(jsonb_agg(jsonb_build_object('call',call.body) ORDER BY j.cursor),'[]'::jsonb) FROM platform.workflow_journal j
        CROSS JOIN LATERAL (SELECT convert_from(j.canonical_bytes,'UTF8')::jsonb AS body) call
        WHERE (j.tenant_id,j.environment_id,j.run_id,j.kind)=(r.tenant_id,r.environment_id,r.run_id,'REQUEST') AND j.cursor<f.cursor
          AND call.body->>'kind'='query')
    FROM found f CROSS JOIN LATERAL (SELECT convert_from(f.plan,'UTF8')::jsonb AS body) plan
    JOIN platform.workflow_runs r ON (r.tenant_id,r.environment_id,r.run_id)
      =(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),f.run_id)
    JOIN platform.workflow_instances i USING (tenant_id,environment_id,instance_id,workflow_id)
    JOIN platform.workflow_journal q ON (q.tenant_id,q.environment_id,q.run_id,q.cursor,q.kind)=(r.tenant_id,r.environment_id,r.run_id,f.cursor,'REQUEST')
   WHERE (only_company IS NULL OR i.legal_entity_id=only_company) AND (only_record IS NULL OR i.trigger_record_id=only_record)
     AND NOT EXISTS (SELECT FROM north_star_internal.staff_store_mode WHERE mode='pilot')
   ORDER BY q.recorded_at,f.run_id,f.cursor,f.fence DESC
$$;

-- Starts that wait their turn, or that no longer fit: told by the workflow's name to who may stop a run.
CREATE FUNCTION platform.workflow_waiting_rows(only_company uuid, only_record uuid)
RETURNS TABLE (instance_id uuid, workflow_id text, company_id uuid, record_type text, record_id uuid, dropped boolean, not_before timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT s.instance_id,s.workflow_id,i.legal_entity_id,north_star_internal.workflow_started_type(i),i.trigger_record_id,s.disposition='rate-limit-overflow',s.not_before
    FROM platform.workflow_deferred_starts s JOIN platform.workflow_instances i USING (tenant_id,environment_id,instance_id,workflow_id)
   WHERE platform.workflow_may_stop() AND (s.tenant_id,s.environment_id)
       =(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id())
     AND s.disposition IN ('deferred','rate-limit-overflow')
     AND (only_company IS NULL OR i.legal_entity_id=only_company) AND (only_record IS NULL OR i.trigger_record_id=only_record)
   ORDER BY s.disposition DESC,s.not_before,s.instance_id LIMIT 100
$$;

-- Whether any person holds a right today, in one company or, without one, in any.
CREATE FUNCTION north_star_internal.workflow_somebody_may(t uuid, e uuid, needed text, company uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT FROM platform.current_policy_memberships m
      JOIN platform.current_policy_roles r USING (tenant_id,environment_id,role_id)
      JOIN platform.current_policy_permission_grants g USING (tenant_id,environment_id,role_id)
     WHERE (m.tenant_id,m.environment_id)=(t,e) AND m.revoked_at IS NULL AND r.revoked_at IS NULL AND g.revoked_at IS NULL
       AND (company IS NULL OR m.legal_entity_id IS NULL OR m.legal_entity_id=company) AND g.permission_id=needed
       AND NOT north_star_internal.is_not_a_person(t,e,m.principal_id))
$$;
-- Of these rights, the ones no person holds: said to whoever approves a workflow that would ask for them.
CREATE FUNCTION platform.workflow_held_by_nobody(needed text[]) RETURNS SETOF text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT DISTINCT one FROM unnest(needed) one WHERE platform.workflow_may_stop() AND NOT north_star_internal.workflow_somebody_may(
    north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),one,NULL)
$$;

-- Open proposals that no active person of this company could answer: told, without figures, to who may stop a run,
-- so that a run never waits for weeks without anybody learning of it.
CREATE FUNCTION platform.workflow_unanswerable(only_company uuid) RETURNS TABLE (proposal_id uuid)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); one record; needed text; BEGIN
  IF NOT platform.workflow_may_stop() THEN RETURN; END IF;
  FOR one IN SELECT DISTINCT p.act,p.company_id,(convert_from(p.plan,'UTF8')::jsonb->>'release')::uuid AS release
      FROM platform.workflow_proposals p WHERE (p.tenant_id,p.environment_id,p.status)=(t,e,'open')
        AND (only_company IS NULL OR p.company_id=only_company) LOOP
    SELECT o->>'permissionId' INTO needed FROM jsonb_array_elements(
      north_star_internal.workflow_release_projection(t,e,one.release,'operation-catalog')->'operations') o WHERE o->>'operationId'=one.act;
    IF NOT north_star_internal.workflow_somebody_may(t,e,needed,one.company_id) THEN
      RETURN QUERY SELECT p.proposal_id FROM platform.workflow_proposals p
        WHERE (p.tenant_id,p.environment_id,p.status,p.act,p.company_id)=(t,e,'open',one.act,one.company_id); END IF; END LOOP; END $$;

REVOKE ALL ON FUNCTION north_star_internal.workflow_record_now(uuid,uuid,uuid,text,uuid),north_star_internal.workflow_seen_now(uuid,uuid,uuid,jsonb),
  north_star_internal.workflow_run_stands(platform.workflow_runs),north_star_internal.workflow_run_proposals(),
  north_star_internal.workflow_answerable(uuid,text),north_star_internal.workflow_proposal_done(),north_star_internal.workflow_proposal_kept(),
  north_star_internal.workflow_limit_flow(),north_star_internal.workflow_started_type(platform.workflow_instances),platform.workflow_open_proposal(uuid,integer,uuid,text,jsonb),
  platform.workflow_withdraw_proposal(uuid,integer),platform.workflow_take_proposal(uuid,text),platform.workflow_decline_proposal(uuid,text,text),
  platform.workflow_begin_wait(uuid,integer,timestamptz,timestamptz,date,jsonb),platform.workflow_wait_day(uuid,timestamptz),
  platform.workflow_end_wait(uuid,integer),platform.workflow_wake_waits(timestamptz,integer),platform.workflow_stop_run(uuid),
  platform.workflow_proposal_rows(uuid,uuid,uuid,integer),platform.workflow_try_again(uuid),platform.workflow_may_stop(),
  platform.workflow_run_rows(uuid,uuid,uuid,integer),platform.workflow_unanswerable(uuid),
  platform.workflow_asked_rows(uuid,uuid,uuid),platform.workflow_waiting_rows(uuid,uuid),
  north_star_internal.workflow_somebody_may(uuid,uuid,text,uuid),platform.workflow_held_by_nobody(text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.workflow_open_proposal(uuid,integer,uuid,text,jsonb),platform.workflow_withdraw_proposal(uuid,integer),
  platform.workflow_begin_wait(uuid,integer,timestamptz,timestamptz,date,jsonb),platform.workflow_wait_day(uuid,timestamptz),
  platform.workflow_end_wait(uuid,integer),platform.workflow_wake_waits(timestamptz,integer) TO north_star_workflow_worker;
GRANT EXECUTE ON FUNCTION platform.workflow_take_proposal(uuid,text),platform.workflow_decline_proposal(uuid,text,text),
  platform.workflow_stop_run(uuid),platform.workflow_proposal_rows(uuid,uuid,uuid,integer),platform.workflow_try_again(uuid),
  platform.workflow_may_stop(),platform.workflow_run_rows(uuid,uuid,uuid,integer),platform.workflow_unanswerable(uuid),
  platform.workflow_asked_rows(uuid,uuid,uuid),platform.workflow_waiting_rows(uuid,uuid),
  platform.workflow_held_by_nobody(text[]) TO north_star_runtime;
