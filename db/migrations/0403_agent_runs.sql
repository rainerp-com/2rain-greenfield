-- AI-BASE-1 (docs/execution/packets/AI-BASE-1.md): the runs of the AI, kept so that a restart loses nothing.
--
-- 1. platform.agent_runs, one head row for each run (a talk, a long job, a helper): whose it is, in which company,
--    how far it is, when a worker should look at it again. platform.agent_run_events: what happened in it, one row
--    after the other, never changed and never removed. platform.agent_run_contents: the words, plans and exact
--    inputs of an event, apart from it, so that they can be erased while the history stays.
--    platform.agent_messages: which message of one run reached which other run.
--    platform.agent_run_saves: for a long run, how it stood at one of its events, so that a worker or a page does not
--    read it from the first event each time. No words are in it. It can always be made again from the events.
-- 2. platform.agent_task_lists, agent_task_events, agent_task_contents: the same for a list of tasks that several
--    runs and their person work from.
-- 3. What may follow what is decided in one place outside the database (run-state.ts, task-list.ts). Here is what
--    no program may get past: the walls between customers, companies and persons; that nobody writes behind an
--    event they have not seen; that history stays; and who says what. The login of the pages writes only what a
--    person does, for the signed-in person, never for an AI or a robot. The login of the worker writes only what
--    the AI does: it cannot speak, say yes, settle a doubt or raise a limit in a person's place.
-- No role, permission or table grant. Thirteen functions may be called: seven by both logins, two by the pages'
-- (north_star_runtime) and four by the worker's (north_star_workflow_worker). Both logins exist.

CREATE TABLE platform.agent_runs (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, run_id uuid NOT NULL,
  company_id uuid NOT NULL, owner_principal_id uuid NOT NULL,
  -- The run this one helps. It is of the same person and company.
  lead_run_id uuid CHECK (lead_run_id<>run_id),
  -- The number of its newest event, and that event's moment in milliseconds.
  seq integer NOT NULL CHECK (seq>=0), last_at bigint NOT NULL,
  -- The worker says it is alive every few seconds; that is no history, so it is kept here alone.
  heard_at bigint, heard_fence integer,
  -- Worked out from the events with each new one: for lists, and for finding what is due.
  status text NOT NULL CHECK (status IN ('open','paused','stopping','done','stopped','failed')),
  next_at bigint, standing jsonb NOT NULL CHECK (jsonb_typeof(standing)='object'),
  PRIMARY KEY (tenant_id,environment_id,run_id),
  UNIQUE (tenant_id,environment_id,run_id,company_id,owner_principal_id),
  CHECK ((heard_at IS NULL)=(heard_fence IS NULL)),
  FOREIGN KEY (tenant_id,environment_id) REFERENCES platform.environments(tenant_id,id),
  FOREIGN KEY (tenant_id,environment_id,lead_run_id,company_id,owner_principal_id)
    REFERENCES platform.agent_runs(tenant_id,environment_id,run_id,company_id,owner_principal_id)
);
CREATE INDEX agent_runs_due ON platform.agent_runs(tenant_id,environment_id,next_at,run_id) WHERE next_at IS NOT NULL;
CREATE INDEX agent_runs_of_person ON platform.agent_runs(tenant_id,environment_id,owner_principal_id,company_id,last_at DESC);
CREATE INDEX agent_runs_of_lead ON platform.agent_runs(tenant_id,environment_id,lead_run_id) WHERE lead_run_id IS NOT NULL;

CREATE TABLE platform.agent_run_events (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, run_id uuid NOT NULL, seq integer NOT NULL CHECK (seq>=1),
  kind text NOT NULL CHECK (kind ~ '^[a-zA-Z]{1,40}$'),
  -- Names, numbers and digests only. Words belong into the contents.
  data jsonb NOT NULL CHECK (jsonb_typeof(data)='object' AND octet_length(data::text)<=1000000),
  at bigint NOT NULL,
  by_person boolean NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id,environment_id,run_id,seq),
  FOREIGN KEY (tenant_id,environment_id,run_id) REFERENCES platform.agent_runs(tenant_id,environment_id,run_id)
);

CREATE TABLE platform.agent_run_contents (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, run_id uuid NOT NULL, seq integer NOT NULL,
  part smallint NOT NULL CHECK (part BETWEEN 1 AND 100),
  what text NOT NULL CHECK (what ~ '^[a-zA-Z]{1,40}$'),
  body jsonb CHECK (octet_length(body::text)<=1000000), erased_at timestamptz,
  PRIMARY KEY (tenant_id,environment_id,run_id,seq,part),
  CHECK ((body IS NULL)=(erased_at IS NOT NULL)),
  FOREIGN KEY (tenant_id,environment_id,run_id,seq) REFERENCES platform.agent_run_events(tenant_id,environment_id,run_id,seq)
);

-- What each chat is called, for the list of them, without a look through all the words of every one.
CREATE INDEX agent_run_titles ON platform.agent_run_contents(tenant_id,environment_id,run_id,seq DESC,part DESC) WHERE what='title' AND body IS NOT NULL;

CREATE TABLE platform.agent_messages (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL,
  from_run_id uuid NOT NULL, from_seq integer NOT NULL, to_run_id uuid NOT NULL, to_seq integer NOT NULL,
  -- A message arrives once.
  PRIMARY KEY (tenant_id,environment_id,from_run_id,from_seq),
  UNIQUE (tenant_id,environment_id,to_run_id,to_seq),
  CHECK (from_run_id<>to_run_id),
  FOREIGN KEY (tenant_id,environment_id,from_run_id,from_seq) REFERENCES platform.agent_run_events(tenant_id,environment_id,run_id,seq),
  FOREIGN KEY (tenant_id,environment_id,to_run_id,to_seq) REFERENCES platform.agent_run_events(tenant_id,environment_id,run_id,seq)
);

CREATE TABLE platform.agent_run_saves (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, run_id uuid NOT NULL,
  -- After which event it stood so, and by which rules that was worked out.
  seq integer NOT NULL, version integer NOT NULL CHECK (version>=1),
  state jsonb NOT NULL CHECK (jsonb_typeof(state)='object'),
  -- The event with the newest summary of the talk, if there is one: older words are not needed to go on.
  talk_from integer CHECK (talk_from BETWEEN 1 AND seq),
  PRIMARY KEY (tenant_id,environment_id,run_id),
  FOREIGN KEY (tenant_id,environment_id,run_id,seq) REFERENCES platform.agent_run_events(tenant_id,environment_id,run_id,seq),
  FOREIGN KEY (tenant_id,environment_id,run_id,talk_from) REFERENCES platform.agent_run_events(tenant_id,environment_id,run_id,seq)
);

CREATE TABLE platform.agent_task_lists (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, list_id uuid NOT NULL,
  company_id uuid NOT NULL, owner_principal_id uuid NOT NULL, seq integer NOT NULL CHECK (seq>=0),
  PRIMARY KEY (tenant_id,environment_id,list_id),
  FOREIGN KEY (tenant_id,environment_id) REFERENCES platform.environments(tenant_id,id)
);
CREATE INDEX agent_task_lists_of_person ON platform.agent_task_lists(tenant_id,environment_id,owner_principal_id,company_id);

CREATE TABLE platform.agent_task_events (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, list_id uuid NOT NULL, seq integer NOT NULL CHECK (seq>=1),
  kind text NOT NULL CHECK (kind ~ '^[a-zA-Z]{1,40}$'),
  data jsonb NOT NULL CHECK (jsonb_typeof(data)='object' AND octet_length(data::text)<=1000000),
  -- The run that wrote it; none is the person.
  by_run_id uuid,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id,environment_id,list_id,seq),
  FOREIGN KEY (tenant_id,environment_id,list_id) REFERENCES platform.agent_task_lists(tenant_id,environment_id,list_id),
  FOREIGN KEY (tenant_id,environment_id,by_run_id) REFERENCES platform.agent_runs(tenant_id,environment_id,run_id)
);
CREATE INDEX agent_task_events_taken ON platform.agent_task_events(tenant_id,environment_id,by_run_id,list_id) WHERE kind='taken';

CREATE TABLE platform.agent_task_contents (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, list_id uuid NOT NULL, seq integer NOT NULL,
  part smallint NOT NULL CHECK (part BETWEEN 1 AND 100),
  task_id text NOT NULL CHECK (length(task_id) BETWEEN 1 AND 100),
  what text NOT NULL CHECK (what ~ '^[a-zA-Z]{1,40}$'),
  body jsonb CHECK (octet_length(body::text)<=1000000), erased_at timestamptz,
  PRIMARY KEY (tenant_id,environment_id,list_id,seq,part),
  CHECK ((body IS NULL)=(erased_at IS NOT NULL)),
  FOREIGN KEY (tenant_id,environment_id,list_id,seq) REFERENCES platform.agent_task_events(tenant_id,environment_id,list_id,seq)
);

-- History is added to. Of a head only its state moves, forward; of a content only the words go, once.
CREATE FUNCTION north_star_internal.agent_history_kept() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  IF TG_OP='UPDATE' AND TG_LEVEL='ROW' THEN
    IF TG_TABLE_NAME IN ('agent_runs','agent_task_lists') THEN
      IF NEW.seq>=OLD.seq AND to_jsonb(NEW)-ARRAY['seq','last_at','heard_at','heard_fence','status','next_at','standing']
        =to_jsonb(OLD)-ARRAY['seq','last_at','heard_at','heard_fence','status','next_at','standing'] THEN RETURN NEW; END IF; END IF;
    IF TG_TABLE_NAME='agent_run_saves' THEN
      IF NEW.seq>=OLD.seq AND (NEW.tenant_id,NEW.environment_id,NEW.run_id)=(OLD.tenant_id,OLD.environment_id,OLD.run_id) THEN RETURN NEW; END IF; END IF;
    IF TG_TABLE_NAME IN ('agent_run_contents','agent_task_contents') THEN
      IF OLD.body IS NOT NULL AND NEW.body IS NULL
        AND to_jsonb(NEW)-ARRAY['body','erased_at']=to_jsonb(OLD)-ARRAY['body','erased_at'] THEN RETURN NEW; END IF; END IF; END IF;
  RAISE EXCEPTION 'agent.kept' USING ERRCODE='55000'; END $$;
REVOKE ALL ON FUNCTION north_star_internal.agent_history_kept() FROM PUBLIC;
DO $$ DECLARE one text; BEGIN
  FOREACH one IN ARRAY ARRAY['agent_runs','agent_run_events','agent_run_contents','agent_messages','agent_run_saves',
      'agent_task_lists','agent_task_events','agent_task_contents'] LOOP
    EXECUTE format('ALTER TABLE platform.%I ENABLE ROW LEVEL SECURITY',one);
    EXECUTE format('ALTER TABLE platform.%I FORCE ROW LEVEL SECURITY',one);
    EXECUTE format('REVOKE ALL ON platform.%I FROM PUBLIC,north_star_runtime,north_star_workflow_worker',one);
    EXECUTE format('CREATE TRIGGER history_kept BEFORE UPDATE ON platform.%I
      FOR EACH ROW EXECUTE FUNCTION north_star_internal.agent_history_kept()',one);
    EXECUTE format('CREATE TRIGGER history_stays BEFORE DELETE OR TRUNCATE ON platform.%I
      FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.agent_history_kept()',one); END LOOP; END $$;
CREATE TRIGGER standing_never_a_person BEFORE INSERT OR UPDATE OF owner_principal_id ON platform.agent_runs
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.standing_never_a_person('owner_principal_id');
CREATE TRIGGER standing_never_a_person BEFORE INSERT OR UPDATE OF owner_principal_id ON platform.agent_task_lists
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.standing_never_a_person('owner_principal_id');

CREATE FUNCTION north_star_internal.agent_clock() RETURNS bigint
LANGUAGE sql VOLATILE SET search_path=pg_catalog,pg_temp AS $$ SELECT floor(extract(epoch FROM clock_timestamp())*1000)::bigint $$;
REVOKE ALL ON FUNCTION north_star_internal.agent_clock() FROM PUBLIC;

-- THE one place that says who is asking. The worker's login: NULL. The pages' login: the signed-in person, who
-- belongs to this company today and is no AI, automation or robot, nor one of them on a person's behalf. Else refused.
CREATE FUNCTION north_star_internal.agent_caller(c uuid) RETURNS uuid
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE who uuid; BEGIN
  IF session_user='north_star_workflow_worker' THEN RETURN NULL; END IF;
  IF session_user='north_star_runtime' AND coalesce(current_setting('north_star.ai_issuance_id',true),'')=''
    AND coalesce(current_setting('north_star.standing_authority_id',true),'')='' THEN
    who:=north_star_internal.stock_part_person(c); END IF;
  IF who IS NULL THEN RAISE EXCEPTION 'agent.unavailable' USING ERRCODE='42501'; END IF;
  RETURN who; END $$;
REVOKE ALL ON FUNCTION north_star_internal.agent_caller(uuid) FROM PUBLIC;

-- What is read after waiting for the row has to be what the one before wrote.
CREATE FUNCTION north_star_internal.agent_may_lock() RETURNS void
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  IF current_setting('transaction_isolation')<>'read committed' THEN RAISE EXCEPTION 'agent.isolation' USING ERRCODE='55000'; END IF; END $$;
REVOKE ALL ON FUNCTION north_star_internal.agent_may_lock() FROM PUBLIC;

-- A run as the caller may see it. Not theirs and not there are the same answer: no row.
CREATE FUNCTION north_star_internal.agent_run_of(run uuid,c uuid,locked boolean) RETURNS platform.agent_runs
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE who uuid:=north_star_internal.agent_caller(c); h platform.agent_runs; BEGIN
  IF locked THEN
    PERFORM north_star_internal.agent_may_lock();
    SELECT * INTO h FROM platform.agent_runs r WHERE (r.tenant_id,r.environment_id,r.run_id)=(north_star_internal.trusted_tenant_id(),
      north_star_internal.trusted_environment_id(),run) AND (who IS NULL OR (r.owner_principal_id,r.company_id)=(who,c)) FOR UPDATE;
  ELSE
    SELECT * INTO h FROM platform.agent_runs r WHERE (r.tenant_id,r.environment_id,r.run_id)=(north_star_internal.trusted_tenant_id(),
      north_star_internal.trusted_environment_id(),run) AND (who IS NULL OR (r.owner_principal_id,r.company_id)=(who,c)); END IF;
  RETURN h; END $$;
REVOKE ALL ON FUNCTION north_star_internal.agent_run_of(uuid,uuid,boolean) FROM PUBLIC;

-- The run and its events after a number. `locked`: nobody else writes in it until this transaction ends. Where a
-- state was saved later than that number, by the caller's own rules, that state and the events after it.
CREATE FUNCTION platform.agent_run_open(run uuid,c uuid,after integer,locked boolean,rules integer) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE h platform.agent_runs:=north_star_internal.agent_run_of(run,c,locked); kept platform.agent_run_saves; talk integer; BEGIN
  IF h.run_id IS NULL THEN RETURN NULL; END IF;
  SELECT s.talk_from INTO talk FROM platform.agent_run_saves s WHERE (s.tenant_id,s.environment_id,s.run_id)=(h.tenant_id,h.environment_id,h.run_id);
  SELECT * INTO kept FROM platform.agent_run_saves s WHERE (s.tenant_id,s.environment_id,s.run_id)=(h.tenant_id,h.environment_id,h.run_id)
    AND s.version=rules AND s.seq>after AND s.seq<=h.seq;
  after:=coalesce(kept.seq,after);
  RETURN jsonb_build_object('runId',h.run_id,'companyId',h.company_id,'ownerId',h.owner_principal_id,'leadId',h.lead_run_id,'seq',h.seq,
    'heardAt',h.heard_at,'heardFence',h.heard_fence,'now',north_star_internal.agent_clock(),'talkFrom',talk,'state',kept.state,'events',coalesce((
      SELECT jsonb_agg(v.data||jsonb_build_object('kind',v.kind,'at',v.at) ORDER BY v.seq) FROM platform.agent_run_events v
        WHERE (v.tenant_id,v.environment_id,v.run_id)=(h.tenant_id,h.environment_id,h.run_id) AND v.seq>after AND v.seq<=h.seq),'[]')); END $$;

-- Adds what happened. `expected` is the number of the newest event the caller has seen: if there is a newer one,
-- nothing is written. `events`: [{kind, at, data, contents: [{what, body}], from: {runId, seq}}].
CREATE FUNCTION platform.agent_run_append(run uuid,c uuid,expected integer,events jsonb,head jsonb) RETURNS integer
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE tn uuid:=north_star_internal.trusted_tenant_id(); en uuid:=north_star_internal.trusted_environment_id();
  who uuid:=north_star_internal.agent_caller(c); person boolean:=who IS NOT NULL; h platform.agent_runs; lead platform.agent_runs;
  one jsonb; k text; moment bigint; prior bigint; n integer:=expected; sent platform.agent_run_events; BEGIN
  IF jsonb_typeof(events) IS DISTINCT FROM 'array' OR jsonb_array_length(events) NOT BETWEEN 1 AND 1000 OR expected IS NULL OR expected<0
    THEN RAISE EXCEPTION 'agent.invalid' USING ERRCODE='22023'; END IF;
  IF expected=0 THEN
    one:=events->0;
    IF one->>'kind' IS DISTINCT FROM 'began' OR one#>>'{data,runId}' IS DISTINCT FROM run::text THEN RAISE EXCEPTION 'agent.invalid' USING ERRCODE='22023'; END IF;
    IF person THEN
      IF one#>>'{data,leadId}' IS NOT NULL THEN RAISE EXCEPTION 'agent.notYours' USING ERRCODE='42501'; END IF;
    ELSE
      -- The AI begins only helpers, each written down in its lead first: of the lead's person and company, with the
      -- money that was set aside there, and never with more rights than the lead has.
      lead:=north_star_internal.agent_run_of((one#>>'{data,leadId}')::uuid,NULL,true);
      IF lead.run_id IS NULL OR NOT EXISTS (SELECT FROM platform.agent_run_events v WHERE (v.tenant_id,v.environment_id,v.run_id)=(tn,en,lead.run_id)
          AND v.kind='helperBegan' AND v.data->>'runId'=run::text AND v.data->'limit'=one#>'{data,limit}')
        OR ((one#>'{data,mayWrite}')='true' AND NOT EXISTS (SELECT FROM platform.agent_run_events v
          WHERE (v.tenant_id,v.environment_id,v.run_id,v.seq)=(tn,en,lead.run_id,1) AND v.data->'mayWrite'='true'))
        THEN RAISE EXCEPTION 'agent.notYours' USING ERRCODE='42501'; END IF;
      who:=lead.owner_principal_id; c:=lead.company_id; END IF;
    INSERT INTO platform.agent_runs(tenant_id,environment_id,run_id,company_id,owner_principal_id,lead_run_id,seq,last_at,status,standing)
      VALUES(tn,en,run,c,who,lead.run_id,0,0,'open','{}') ON CONFLICT DO NOTHING RETURNING * INTO h;
    IF h.run_id IS NULL THEN RAISE EXCEPTION 'agent.sequence' USING ERRCODE='40001'; END IF;
  ELSE
    h:=north_star_internal.agent_run_of(run,c,true);
    IF h.run_id IS NULL THEN RAISE EXCEPTION 'agent.unavailable' USING ERRCODE='42501'; END IF;
    IF h.seq<>expected THEN RAISE EXCEPTION 'agent.sequence' USING ERRCODE='40001'; END IF; END IF;
  prior:=h.last_at;
  FOR one IN SELECT v FROM jsonb_array_elements(events) WITH ORDINALITY x(v,o) ORDER BY o LOOP
    n:=n+1; k:=one->>'kind'; moment:=(one->>'at')::bigint;
    -- Who says what. A kind that is in neither list does not exist.
    IF (k='began')<>(n=1) OR NOT (CASE WHEN k='began' THEN true
        WHEN person THEN k IN ('said','answered','settled','paused','goOn','stopAsked','named')
        WHEN k='stopAsked' THEN h.lead_run_id IS NOT NULL
        ELSE k IN ('taken','timeUp','helperEnded','wasTold','paused','released','read','spent','stepBegan','stepEnded','lookedUp',
          'waits','waitDropped','slept','told','linesAdded','lineEnded','helperBegan','ended') END)
      THEN RAISE EXCEPTION 'agent.notYours' USING ERRCODE='42501'; END IF;
    IF moment IS NULL OR moment<prior OR moment>greatest(prior,north_star_internal.agent_clock()) THEN RAISE EXCEPTION 'agent.clock' USING ERRCODE='22023'; END IF;
    -- Nor may the AI label its own words as the person's: what they said, took back or erased.
    IF NOT person AND EXISTS(SELECT FROM jsonb_array_elements(coalesce(one->'contents','[]')) y(x) WHERE x->>'what' IN ('said','undo','erased'))
      THEN RAISE EXCEPTION 'agent.notYours' USING ERRCODE='42501'; END IF;
    prior:=moment;
    INSERT INTO platform.agent_run_events(tenant_id,environment_id,run_id,seq,kind,data,at,by_person) VALUES(tn,en,run,n,k,one->'data',moment,person);
    INSERT INTO platform.agent_run_contents(tenant_id,environment_id,run_id,seq,part,what,body)
      SELECT tn,en,run,n,o,x->>'what',x->'body' FROM jsonb_array_elements(coalesce(one->'contents','[]')) WITH ORDINALITY y(x,o);
    IF k='wasTold' THEN
      -- A message comes from a run of the same person and company that did send it here.
      SELECT v.* INTO sent FROM platform.agent_run_events v JOIN platform.agent_runs r USING (tenant_id,environment_id,run_id)
        WHERE (v.tenant_id,v.environment_id,v.run_id,v.seq)=(tn,en,(one#>>'{from,runId}')::uuid,(one#>>'{from,seq}')::integer)
          AND v.kind='told' AND v.data->>'toRunId'=run::text AND one#>>'{data,fromRunId}'=v.run_id::text
          AND (r.owner_principal_id,r.company_id)=(h.owner_principal_id,h.company_id);
      IF sent.run_id IS NULL THEN RAISE EXCEPTION 'agent.notYours' USING ERRCODE='42501'; END IF;
      INSERT INTO platform.agent_messages VALUES(tn,en,sent.run_id,sent.seq,run,n); END IF; END LOOP;
  UPDATE platform.agent_runs r SET seq=n,last_at=prior,status=head->>'status',next_at=(head->>'nextAt')::bigint,standing=head->'standing'
    WHERE (r.tenant_id,r.environment_id,r.run_id)=(tn,en,run);
  RETURN n; END $$;

-- The worker of the run is alive. Answers the newest number, so that it sees that something came in.
CREATE FUNCTION platform.agent_run_heard(run uuid,fence integer,moment bigint,again bigint) RETURNS integer
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE h platform.agent_runs:=north_star_internal.agent_run_of(run,NULL,true); BEGIN
  IF session_user<>'north_star_workflow_worker' OR h.run_id IS NULL THEN RAISE EXCEPTION 'agent.unavailable' USING ERRCODE='42501'; END IF;
  IF moment IS NULL OR moment>greatest(h.last_at,north_star_internal.agent_clock()) THEN RAISE EXCEPTION 'agent.clock' USING ERRCODE='22023'; END IF;
  UPDATE platform.agent_runs r SET heard_at=moment,heard_fence=fence,next_at=again
    WHERE (r.tenant_id,r.environment_id,r.run_id)=(h.tenant_id,h.environment_id,h.run_id);
  RETURN h.seq; END $$;

-- Keeps how the run stands after its newest event, over what was kept before. `talk`: the event with a new summary.
CREATE FUNCTION platform.agent_run_save(run uuid,expected integer,rules integer,state jsonb,talk integer) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE h platform.agent_runs:=north_star_internal.agent_run_of(run,NULL,true); BEGIN
  IF session_user<>'north_star_workflow_worker' OR h.run_id IS NULL THEN RAISE EXCEPTION 'agent.unavailable' USING ERRCODE='42501'; END IF;
  IF h.seq IS DISTINCT FROM expected THEN RAISE EXCEPTION 'agent.sequence' USING ERRCODE='40001'; END IF;
  INSERT INTO platform.agent_run_saves AS s VALUES(h.tenant_id,h.environment_id,h.run_id,h.seq,rules,state,talk)
    ON CONFLICT (tenant_id,environment_id,run_id) DO UPDATE SET seq=excluded.seq,version=excluded.version,state=excluded.state,
      talk_from=coalesce(excluded.talk_from,s.talk_from); END $$;

-- The run that has waited longest for a worker, held for this transaction. One that another worker looks at is passed over.
CREATE FUNCTION platform.agent_run_due(moment bigint,leave_out uuid[]) RETURNS uuid
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE oldest uuid; BEGIN
  IF session_user<>'north_star_workflow_worker' THEN RAISE EXCEPTION 'agent.unavailable' USING ERRCODE='42501'; END IF;
  PERFORM north_star_internal.agent_may_lock();
  SELECT r.run_id INTO oldest FROM platform.agent_runs r
    WHERE (r.tenant_id,r.environment_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id())
      AND r.next_at<=least(moment,north_star_internal.agent_clock()) AND r.run_id<>ALL(coalesce(leave_out,'{}'))
    ORDER BY r.next_at,r.run_id LIMIT 1 FOR UPDATE SKIP LOCKED;
  RETURN oldest; END $$;

-- The runs of the signed-in person in this company, or those of the person of a run in its company (`run`, the
-- worker's only: chats may write to each other), newest first, with what the card shows.
CREATE FUNCTION platform.agent_runs_of(c uuid,run uuid,most integer) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE who uuid:=north_star_internal.agent_caller(c); h platform.agent_runs; BEGIN
  IF who IS NULL THEN
    h:=north_star_internal.agent_run_of(run,NULL,false); who:=h.owner_principal_id; c:=h.company_id; END IF;
  IF who IS NULL THEN RAISE EXCEPTION 'agent.unavailable' USING ERRCODE='42501'; END IF;
  RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('runId',r.run_id,'leadId',r.lead_run_id,'lastAt',r.last_at,'standing',r.standing,'title',(
        SELECT x.body FROM platform.agent_run_contents x WHERE (x.tenant_id,x.environment_id,x.run_id)=(r.tenant_id,r.environment_id,r.run_id)
          AND x.what='title' AND x.body IS NOT NULL ORDER BY x.seq DESC,x.part DESC LIMIT 1)) ORDER BY r.last_at DESC,r.run_id)
    FROM (SELECT * FROM platform.agent_runs a WHERE (a.tenant_id,a.environment_id,a.owner_principal_id,a.company_id)
        =(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),who,c)
      ORDER BY a.last_at DESC,a.run_id LIMIT least(greatest(most,1),200)) r),'[]'); END $$;

-- The words of a run after a number, in order; for a message that arrived, those of the run that sent it. A page
-- names the kinds it does not show (`leave_out`): what the AI looked up on the way is most of a long run.
CREATE FUNCTION platform.agent_run_words(run uuid,c uuid,after integer,most integer,leave_out text[]) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE h platform.agent_runs:=north_star_internal.agent_run_of(run,c,false); BEGIN
  IF h.run_id IS NULL THEN RETURN NULL; END IF;
  RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('seq',w.seq,'part',w.part,'what',w.what,'body',w.body,'erased',w.erased_at IS NOT NULL,
      'fromRunId',w.sender) ORDER BY w.seq,w.part)
    FROM (SELECT * FROM (
        SELECT x.seq,x.part,x.what,x.body,x.erased_at,NULL::uuid AS sender FROM platform.agent_run_contents x
          WHERE (x.tenant_id,x.environment_id,x.run_id)=(h.tenant_id,h.environment_id,h.run_id) AND x.seq>after AND x.what<>ALL(leave_out)
        UNION ALL
        SELECT m.to_seq,x.part,x.what,x.body,x.erased_at,m.from_run_id FROM platform.agent_messages m JOIN platform.agent_run_contents x
            ON (x.tenant_id,x.environment_id,x.run_id,x.seq)=(m.tenant_id,m.environment_id,m.from_run_id,m.from_seq)
          WHERE (m.tenant_id,m.environment_id,m.to_run_id)=(h.tenant_id,h.environment_id,h.run_id) AND m.to_seq>after) u
      ORDER BY u.seq,u.part LIMIT least(greatest(most,1),1000)) w),'[]'); END $$;

-- The person erases the words of a run that has ended or rests between two words, and of its helpers, which must have
-- ended. Nothing works on it then and nothing waits. What happened, and when, stays.
CREATE FUNCTION platform.agent_run_erase(run uuid,c uuid) RETURNS integer
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE h platform.agent_runs:=north_star_internal.agent_run_of(run,c,true); erased integer; BEGIN
  IF session_user<>'north_star_runtime' OR h.run_id IS NULL THEN RAISE EXCEPTION 'agent.unavailable' USING ERRCODE='42501'; END IF;
  IF NOT (h.status IN ('done','stopped','failed') OR (h.status='open' AND h.standing->>'now'='resting'))
    OR EXISTS(SELECT FROM platform.agent_runs r WHERE (r.tenant_id,r.environment_id,r.lead_run_id)=(h.tenant_id,h.environment_id,h.run_id)
      AND r.status NOT IN ('done','stopped','failed')) THEN RAISE EXCEPTION 'agent.stopFirst' USING ERRCODE='55000'; END IF;
  UPDATE platform.agent_run_contents x SET body=NULL,erased_at=clock_timestamp() FROM platform.agent_runs r
    WHERE (r.tenant_id,r.environment_id)=(h.tenant_id,h.environment_id) AND (r.run_id=h.run_id OR r.lead_run_id=h.run_id)
      AND (x.tenant_id,x.environment_id,x.run_id)=(r.tenant_id,r.environment_id,r.run_id) AND x.body IS NOT NULL;
  GET DIAGNOSTICS erased=ROW_COUNT;
  RETURN erased; END $$;

-- A list of tasks as the caller may see it: the person their own, a run (`run`, the worker's only) those of its person
-- in its company.
CREATE FUNCTION north_star_internal.agent_tasks_of(list uuid,c uuid,run uuid,locked boolean) RETURNS platform.agent_task_lists
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE who uuid:=north_star_internal.agent_caller(c); r platform.agent_runs; l platform.agent_task_lists; BEGIN
  IF who IS NULL THEN
    r:=north_star_internal.agent_run_of(run,NULL,false); who:=r.owner_principal_id; c:=r.company_id; END IF;
  IF locked THEN
    PERFORM north_star_internal.agent_may_lock();
    SELECT * INTO l FROM platform.agent_task_lists x WHERE (x.tenant_id,x.environment_id,x.list_id,x.owner_principal_id,x.company_id)
      =(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),list,who,c) FOR UPDATE;
  ELSE
    SELECT * INTO l FROM platform.agent_task_lists x WHERE (x.tenant_id,x.environment_id,x.list_id,x.owner_principal_id,x.company_id)
      =(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),list,who,c); END IF;
  RETURN l; END $$;
REVOKE ALL ON FUNCTION north_star_internal.agent_tasks_of(uuid,uuid,uuid,boolean) FROM PUBLIC;

CREATE FUNCTION platform.agent_tasks_open(list uuid,c uuid,run uuid,locked boolean) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE l platform.agent_task_lists:=north_star_internal.agent_tasks_of(list,c,run,locked); BEGIN
  IF l.list_id IS NULL THEN RETURN NULL; END IF;
  RETURN jsonb_build_object('seq',l.seq,'events',(SELECT coalesce(jsonb_agg(v.data||jsonb_build_object('kind',v.kind) ORDER BY v.seq),'[]')
      FROM platform.agent_task_events v WHERE (v.tenant_id,v.environment_id,v.list_id)=(l.tenant_id,l.environment_id,l.list_id) AND v.seq<=l.seq),
    'words',(SELECT coalesce(jsonb_agg(jsonb_build_object('taskId',x.task_id,'what',x.what,'body',x.body,'erased',x.erased_at IS NOT NULL) ORDER BY x.seq,x.part),'[]')
      FROM platform.agent_task_contents x WHERE (x.tenant_id,x.environment_id,x.list_id)=(l.tenant_id,l.environment_id,l.list_id) AND x.seq<=l.seq)); END $$;

-- As for a run. The first events make the list. `events`: [{kind, data, contents: [{what, body}]}].
CREATE FUNCTION platform.agent_tasks_append(list uuid,c uuid,run uuid,expected integer,events jsonb) RETURNS integer
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE tn uuid:=north_star_internal.trusted_tenant_id(); en uuid:=north_star_internal.trusted_environment_id();
  who uuid:=north_star_internal.agent_caller(c); person boolean:=who IS NOT NULL; r platform.agent_runs; l platform.agent_task_lists;
  one jsonb; k text; n integer:=expected; BEGIN
  IF jsonb_typeof(events) IS DISTINCT FROM 'array' OR jsonb_array_length(events) NOT BETWEEN 1 AND 1000 OR expected IS NULL OR expected<0
    THEN RAISE EXCEPTION 'agent.invalid' USING ERRCODE='22023'; END IF;
  IF person THEN run:=NULL; ELSE
    r:=north_star_internal.agent_run_of(run,NULL,false); who:=r.owner_principal_id; c:=r.company_id;
    IF r.run_id IS NULL THEN RAISE EXCEPTION 'agent.unavailable' USING ERRCODE='42501'; END IF; END IF;
  IF expected=0 THEN
    INSERT INTO platform.agent_task_lists VALUES(tn,en,list,c,who,0) ON CONFLICT DO NOTHING RETURNING * INTO l;
  ELSE l:=north_star_internal.agent_tasks_of(list,c,run,true); END IF;
  IF l.list_id IS NULL OR l.seq<>expected THEN RAISE EXCEPTION 'agent.sequence' USING ERRCODE='40001'; END IF;
  FOR one IN SELECT v FROM jsonb_array_elements(events) WITH ORDINALITY x(v,o) ORDER BY o LOOP
    n:=n+1; k:=one->>'kind';
    -- A run speaks only for itself; only the person opens a task again.
    IF NOT (CASE WHEN k IN ('added','orderChanged','moved') THEN true
        WHEN k IN ('done','givenBack','dropped') THEN one#>>'{data,runId}' IS NOT DISTINCT FROM run::text
        WHEN k IN ('taken','runEnded') THEN NOT person AND one#>>'{data,runId}'=run::text
        ELSE k='reopened' AND person END) THEN RAISE EXCEPTION 'agent.notYours' USING ERRCODE='42501'; END IF;
    INSERT INTO platform.agent_task_events(tenant_id,environment_id,list_id,seq,kind,data,by_run_id) VALUES(tn,en,list,n,k,one->'data',run);
    INSERT INTO platform.agent_task_contents(tenant_id,environment_id,list_id,seq,part,task_id,what,body)
      SELECT tn,en,list,n,o,one#>>'{data,taskId}',x->>'what',x->'body' FROM jsonb_array_elements(coalesce(one->'contents','[]')) WITH ORDINALITY y(x,o); END LOOP;
  UPDATE platform.agent_task_lists x SET seq=n WHERE (x.tenant_id,x.environment_id,x.list_id)=(tn,en,list);
  RETURN n; END $$;

-- The lists of the person, or of the person of a run.
CREATE FUNCTION platform.agent_task_lists_of(c uuid,run uuid) RETURNS uuid[]
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE who uuid:=north_star_internal.agent_caller(c); r platform.agent_runs; BEGIN
  IF who IS NULL THEN r:=north_star_internal.agent_run_of(run,NULL,false); who:=r.owner_principal_id; c:=r.company_id; END IF;
  RETURN coalesce((SELECT array_agg(x.list_id ORDER BY x.list_id) FROM platform.agent_task_lists x
    WHERE (x.tenant_id,x.environment_id,x.owner_principal_id,x.company_id)=(north_star_internal.trusted_tenant_id(),
      north_star_internal.trusted_environment_id(),who,c)),'{}'); END $$;

-- The lists from which a run ever took a task: what it still has is freed when it ends.
CREATE FUNCTION platform.agent_task_lists_worked(run uuid) RETURNS uuid[]
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  IF session_user<>'north_star_workflow_worker' THEN RAISE EXCEPTION 'agent.unavailable' USING ERRCODE='42501'; END IF;
  RETURN coalesce((SELECT array_agg(DISTINCT v.list_id ORDER BY v.list_id) FROM platform.agent_task_events v
    WHERE (v.tenant_id,v.environment_id,v.by_run_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),run)
      AND v.kind='taken'),'{}'); END $$;

-- The person erases the words of one task. The caller has seen that it is over.
CREATE FUNCTION platform.agent_task_erase(list uuid,c uuid,task text) RETURNS integer
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE l platform.agent_task_lists:=north_star_internal.agent_tasks_of(list,c,NULL,true); erased integer; BEGIN
  IF session_user<>'north_star_runtime' OR l.list_id IS NULL THEN RAISE EXCEPTION 'agent.unavailable' USING ERRCODE='42501'; END IF;
  UPDATE platform.agent_task_contents x SET body=NULL,erased_at=clock_timestamp()
    WHERE (x.tenant_id,x.environment_id,x.list_id,x.task_id)=(l.tenant_id,l.environment_id,l.list_id,task) AND x.body IS NOT NULL;
  GET DIAGNOSTICS erased=ROW_COUNT;
  RETURN erased; END $$;

REVOKE ALL ON FUNCTION platform.agent_run_open(uuid,uuid,integer,boolean,integer),platform.agent_run_append(uuid,uuid,integer,jsonb,jsonb),
  platform.agent_run_heard(uuid,integer,bigint,bigint),platform.agent_run_save(uuid,integer,integer,jsonb,integer),
  platform.agent_run_due(bigint,uuid[]),platform.agent_runs_of(uuid,uuid,integer),
  platform.agent_run_words(uuid,uuid,integer,integer,text[]),platform.agent_run_erase(uuid,uuid),platform.agent_tasks_open(uuid,uuid,uuid,boolean),
  platform.agent_tasks_append(uuid,uuid,uuid,integer,jsonb),platform.agent_task_lists_of(uuid,uuid),platform.agent_task_lists_worked(uuid),
  platform.agent_task_erase(uuid,uuid,text) FROM PUBLIC;
-- Both: read and add, each as far as agent_caller and the lists of kinds let them.
GRANT EXECUTE ON FUNCTION platform.agent_run_open(uuid,uuid,integer,boolean,integer),platform.agent_run_append(uuid,uuid,integer,jsonb,jsonb),
  platform.agent_run_words(uuid,uuid,integer,integer,text[]),platform.agent_tasks_open(uuid,uuid,uuid,boolean),
  platform.agent_tasks_append(uuid,uuid,uuid,integer,jsonb),platform.agent_task_lists_of(uuid,uuid),
  platform.agent_runs_of(uuid,uuid,integer) TO north_star_runtime,north_star_workflow_worker;
-- The person alone.
GRANT EXECUTE ON FUNCTION platform.agent_run_erase(uuid,uuid),platform.agent_task_erase(uuid,uuid,text) TO north_star_runtime;
-- The worker alone.
GRANT EXECUTE ON FUNCTION platform.agent_run_heard(uuid,integer,bigint,bigint),platform.agent_run_save(uuid,integer,integer,jsonb,integer),
  platform.agent_run_due(bigint,uuid[]),
  platform.agent_task_lists_worked(uuid) TO north_star_workflow_worker;
