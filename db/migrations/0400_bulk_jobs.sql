-- BULK-1 (docs/execution/packets/BULK-1.md): one change to many records, done in pieces.
--
-- platform.bulk_jobs: one row for each job: what is to be done, in the words of `bulk-change.ts`, whose it is, in
-- which company, how far it is. platform.bulk_job_records: one row for each record of it: the revision that was seen,
-- the old values and the new ones, and what became of it. So a job knows after a restart what is left, no record is
-- done twice, and what was done can be put back.
-- A job gives nobody a right. It holds a plan and a tally; each record is changed by the ordinary operation, as the
-- person whose job it is, with every check that has.
-- No role, permission or table grant. Twelve functions may be called: eleven by the pages' login
-- (north_star_runtime), each only for the signed-in person's own jobs in one company they work in, and
-- `bulk_jobs_due` by the worker's (north_star_workflow_worker), which says which jobs wait and nothing else.

CREATE TABLE platform.bulk_jobs (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, job_id uuid NOT NULL,
  company_id uuid NOT NULL, owner_principal_id uuid NOT NULL,
  description jsonb NOT NULL CHECK (jsonb_typeof(description)='object' AND octet_length(description::text)<=4000000),
  -- What the operation asked for when the job was made: another contract asks for a new job.
  contract text NOT NULL CHECK (contract ~ '^[0-9a-f]{64}$'),
  -- Many in one transaction, or each record by itself.
  together boolean NOT NULL,
  -- The job that this one puts back.
  undo_of uuid,
  state text NOT NULL DEFAULT 'gathering' CHECK (state IN ('gathering','shown','running','paused','stopped','done')),
  why text CHECK (why ~ '^[a-zA-Z]{1,40}$'),
  -- The key under which it was begun: the same key again begins nothing.
  start_key uuid,
  -- An AI began it: what it said of itself then (kinds, record types, amount, whether a person said yes), so that a
  -- limit set later still finds it. Empty: a person pressed. The history of each record says which of the two.
  deed jsonb CHECK (deed IS NULL OR (jsonb_typeof(deed)='object' AND octet_length(deed::text)<=20000)),
  total integer NOT NULL DEFAULT 0, done integer NOT NULL DEFAULT 0, skipped integer NOT NULL DEFAULT 0, failed integer NOT NULL DEFAULT 0,
  made_at timestamptz NOT NULL DEFAULT clock_timestamp(), began_at timestamptz, ended_at timestamptz,
  PRIMARY KEY (tenant_id,environment_id,job_id),
  UNIQUE (tenant_id,environment_id,start_key),
  CHECK (total>=0 AND done>=0 AND skipped>=0 AND failed>=0 AND done+skipped+failed<=total),
  CHECK ((state IN ('gathering','shown'))=(began_at IS NULL)),
  CHECK (deed IS NULL OR began_at IS NOT NULL),
  CHECK ((state IN ('stopped','done'))=(ended_at IS NOT NULL)),
  FOREIGN KEY (tenant_id,environment_id) REFERENCES platform.environments(tenant_id,id),
  FOREIGN KEY (tenant_id,environment_id,undo_of) REFERENCES platform.bulk_jobs(tenant_id,environment_id,job_id)
);
CREATE INDEX bulk_jobs_of_person ON platform.bulk_jobs(tenant_id,environment_id,owner_principal_id,company_id,made_at DESC);
CREATE INDEX bulk_jobs_running ON platform.bulk_jobs(tenant_id,environment_id,began_at) WHERE state='running';
-- One undo of a job at a time; one that was only looked at, or stopped, is no hindrance.
CREATE UNIQUE INDEX bulk_jobs_one_undo ON platform.bulk_jobs(tenant_id,environment_id,undo_of) WHERE state IN ('running','paused','done');

CREATE TABLE platform.bulk_job_records (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, job_id uuid NOT NULL,
  -- By record id, so that two jobs over the same records lock them in the same order.
  ordinal integer NOT NULL CHECK (ordinal>=1),
  record_id uuid NOT NULL, revision bigint NOT NULL CHECK (revision>=1), label text CHECK (length(label)<=300),
  before jsonb NOT NULL CHECK (jsonb_typeof(before)='object'), after jsonb NOT NULL CHECK (jsonb_typeof(after)='object'),
  -- open: waits. alone: the many together did not take it, so it goes by itself. begun: its operation was sent.
  state text NOT NULL CHECK (state IN ('open','alone','begun','done','skipped','failed')),
  why text CHECK (length(why) BETWEEN 1 AND 2000),
  -- What its change left; Undo puts back only what is still so.
  left_revision bigint, held_until timestamptz,
  PRIMARY KEY (tenant_id,environment_id,job_id,ordinal),
  UNIQUE (tenant_id,environment_id,job_id,record_id),
  CHECK ((state='begun')=(held_until IS NOT NULL)),
  CHECK (left_revision IS NULL OR state='done'),
  FOREIGN KEY (tenant_id,environment_id,job_id) REFERENCES platform.bulk_jobs(tenant_id,environment_id,job_id)
);
CREATE INDEX bulk_job_records_left ON platform.bulk_job_records(tenant_id,environment_id,job_id,ordinal) WHERE state IN ('open','alone','begun');
CREATE INDEX bulk_job_records_not_done ON platform.bulk_job_records(tenant_id,environment_id,job_id,ordinal) WHERE state IN ('skipped','failed');

-- What was meant never changes, and what has become of a record stays.
CREATE FUNCTION north_star_internal.bulk_job_kept() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  IF TG_OP='UPDATE' AND TG_LEVEL='ROW' THEN
    IF TG_TABLE_NAME='bulk_jobs' AND OLD.state NOT IN ('stopped','done')
      AND to_jsonb(NEW)-ARRAY['state','why','start_key','deed','total','done','skipped','failed','began_at','ended_at']
        =to_jsonb(OLD)-ARRAY['state','why','start_key','deed','total','done','skipped','failed','began_at','ended_at']
      AND (OLD.state='shown' OR to_jsonb(NEW)->'deed' IS NOT DISTINCT FROM to_jsonb(OLD)->'deed') THEN RETURN NEW; END IF;
    -- A job that was stopped still takes in what was already sent.
    IF TG_TABLE_NAME='bulk_jobs' AND OLD.state='stopped'
      AND to_jsonb(NEW)-ARRAY['done','skipped','failed']=to_jsonb(OLD)-ARRAY['done','skipped','failed'] THEN RETURN NEW; END IF;
    IF TG_TABLE_NAME='bulk_job_records' AND OLD.state IN ('open','alone','begun')
      AND to_jsonb(NEW)-ARRAY['state','why','left_revision','held_until']=to_jsonb(OLD)-ARRAY['state','why','left_revision','held_until'] THEN RETURN NEW; END IF; END IF;
  RAISE EXCEPTION 'bulk.kept' USING ERRCODE='55000'; END $$;
REVOKE ALL ON FUNCTION north_star_internal.bulk_job_kept() FROM PUBLIC;
DO $$ DECLARE one text; BEGIN
  FOREACH one IN ARRAY ARRAY['bulk_jobs','bulk_job_records'] LOOP
    EXECUTE format('ALTER TABLE platform.%I ENABLE ROW LEVEL SECURITY',one);
    EXECUTE format('ALTER TABLE platform.%I FORCE ROW LEVEL SECURITY',one);
    EXECUTE format('REVOKE ALL ON platform.%I FROM PUBLIC,north_star_runtime,north_star_workflow_worker',one);
    EXECUTE format('CREATE TRIGGER job_kept BEFORE UPDATE ON platform.%I FOR EACH ROW EXECUTE FUNCTION north_star_internal.bulk_job_kept()',one);
    EXECUTE format('CREATE TRIGGER job_stays BEFORE DELETE OR TRUNCATE ON platform.%I
      FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.bulk_job_kept()',one); END LOOP; END $$;
CREATE TRIGGER standing_never_a_person BEFORE INSERT OR UPDATE OF owner_principal_id ON platform.bulk_jobs
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.standing_never_a_person('owner_principal_id');

-- THE one place that says whose job it is: the signed-in person's own, in this company, or it is not there.
-- `agent_caller` refuses an AI, an automation, a robot and whoever acts on a person's behalf.
CREATE FUNCTION north_star_internal.bulk_job_of(c uuid,job uuid,locked boolean) RETURNS platform.bulk_jobs
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE who uuid:=north_star_internal.agent_caller(c); j platform.bulk_jobs; BEGIN
  IF who IS NULL THEN RAISE EXCEPTION 'bulk.unavailable' USING ERRCODE='42501'; END IF;
  IF locked THEN
    PERFORM north_star_internal.agent_may_lock();
    SELECT * INTO j FROM platform.bulk_jobs b WHERE (b.tenant_id,b.environment_id,b.job_id,b.company_id,b.owner_principal_id)
      =(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),job,c,who) FOR UPDATE;
  ELSE
    SELECT * INTO j FROM platform.bulk_jobs b WHERE (b.tenant_id,b.environment_id,b.job_id,b.company_id,b.owner_principal_id)
      =(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),job,c,who); END IF;
  IF j.job_id IS NULL THEN RAISE EXCEPTION 'bulk.unavailable' USING ERRCODE='42501'; END IF;
  RETURN j; END $$;
REVOKE ALL ON FUNCTION north_star_internal.bulk_job_of(uuid,uuid,boolean) FROM PUBLIC;

CREATE FUNCTION north_star_internal.bulk_job_said(j platform.bulk_jobs) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT jsonb_build_object('jobId',j.job_id,'companyId',j.company_id,'description',j.description,'contract',j.contract,'together',j.together,
    'undoOf',j.undo_of,'deed',j.deed,'state',j.state,'why',j.why,'total',j.total,'done',j.done,'skipped',j.skipped,'failed',j.failed,
    'madeAt',j.made_at,'beganAt',j.began_at,'endedAt',j.ended_at) $$;
REVOKE ALL ON FUNCTION north_star_internal.bulk_job_said(platform.bulk_jobs) FROM PUBLIC;

-- A new job, still without records. It does nothing until it is begun.
CREATE FUNCTION platform.bulk_job_make(c uuid,job uuid,what jsonb,asked text,at_once boolean) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE who uuid:=north_star_internal.agent_caller(c); BEGIN
  IF who IS NULL THEN RAISE EXCEPTION 'bulk.unavailable' USING ERRCODE='42501'; END IF;
  INSERT INTO platform.bulk_jobs(tenant_id,environment_id,job_id,company_id,owner_principal_id,description,contract,together)
    VALUES(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),job,c,who,what,asked,at_once); END $$;

-- Records of a job that is still being put together. `records`: [{id, revision, label, before, after, state, why}].
CREATE FUNCTION platform.bulk_job_gather(c uuid,job uuid,first integer,records jsonb) RETURNS integer
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE j platform.bulk_jobs:=north_star_internal.bulk_job_of(c,job,true); n integer; BEGIN
  IF j.state<>'gathering' OR EXISTS(SELECT FROM jsonb_array_elements(records) r WHERE r->>'state' NOT IN ('open','skipped'))
    THEN RAISE EXCEPTION 'bulk.state' USING ERRCODE='55000'; END IF;
  INSERT INTO platform.bulk_job_records(tenant_id,environment_id,job_id,ordinal,record_id,revision,label,before,after,state,why)
    SELECT j.tenant_id,j.environment_id,job,first+o::integer-1,(r->>'id')::uuid,(r->>'revision')::bigint,r->>'label',r->'before',r->'after',r->>'state',r->>'why'
      FROM jsonb_array_elements(records) WITH ORDINALITY x(r,o);
  GET DIAGNOSTICS n=ROW_COUNT; RETURN n; END $$;

-- All its records are there: it can be shown, and begun.
CREATE FUNCTION platform.bulk_job_show(c uuid,job uuid) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE j platform.bulk_jobs:=north_star_internal.bulk_job_of(c,job,true); BEGIN
  IF j.state<>'gathering' THEN RAISE EXCEPTION 'bulk.state' USING ERRCODE='55000'; END IF;
  UPDATE platform.bulk_jobs b SET state='shown',total=n.total,skipped=n.skipped
    FROM (SELECT count(*)::integer AS total,(count(*) FILTER (WHERE r.state='skipped'))::integer AS skipped FROM platform.bulk_job_records r
      WHERE (r.tenant_id,r.environment_id,r.job_id)=(j.tenant_id,j.environment_id,job)) n
    WHERE (b.tenant_id,b.environment_id,b.job_id)=(j.tenant_id,j.environment_id,job) RETURNING b.* INTO j;
  RETURN north_star_internal.bulk_job_said(j); END $$;

-- The job that puts another one back: the old values of what that one did, each at the revision it left. A record
-- whose old value was not to be read cannot be put back; it is named, with `unread` as the reason.
CREATE FUNCTION platform.bulk_job_undo(c uuid,of_job uuid,job uuid,asked text,at_once boolean,unread text) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE d platform.bulk_jobs:=north_star_internal.bulk_job_of(c,of_job,true); BEGIN
  IF d.state NOT IN ('done','stopped') OR EXISTS(SELECT FROM platform.bulk_job_records r
      WHERE (r.tenant_id,r.environment_id,r.job_id,r.state)=(d.tenant_id,d.environment_id,of_job,'begun')) THEN RAISE EXCEPTION 'bulk.state' USING ERRCODE='55000'; END IF;
  INSERT INTO platform.bulk_jobs(tenant_id,environment_id,job_id,company_id,owner_principal_id,description,contract,together,undo_of)
    VALUES(d.tenant_id,d.environment_id,job,c,d.owner_principal_id,d.description,asked,at_once,of_job);
  INSERT INTO platform.bulk_job_records(tenant_id,environment_id,job_id,ordinal,record_id,revision,label,before,after,state,why)
    SELECT d.tenant_id,d.environment_id,job,r.ordinal,r.record_id,coalesce(r.left_revision,r.revision),r.label,
        CASE WHEN x.known THEN r.after ELSE '{}' END,CASE WHEN x.known THEN r.before ELSE '{}' END,
        CASE WHEN x.known THEN 'open' ELSE 'skipped' END,CASE WHEN NOT x.known THEN unread END
      FROM platform.bulk_job_records r CROSS JOIN LATERAL (SELECT r.left_revision IS NOT NULL AND r.after<>'{}'
        AND NOT EXISTS(SELECT FROM jsonb_object_keys(r.after) k WHERE NOT r.before ? k) AS known) x
      WHERE (r.tenant_id,r.environment_id,r.job_id,r.state)=(d.tenant_id,d.environment_id,of_job,'done');
  RETURN platform.bulk_job_show(c,job); END $$;

-- Begins it, or goes on. `turn`: begin (once, under `key`, with what an AI says of its deed), pause, goOn, stop.
CREATE FUNCTION platform.bulk_job_turn(c uuid,job uuid,turn text,key uuid,reason text,said jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE j platform.bulk_jobs:=north_star_internal.bulk_job_of(c,job,true); BEGIN
  IF turn='begin' THEN
    IF key IS NULL THEN RAISE EXCEPTION 'bulk.state' USING ERRCODE='55000'; END IF;
    IF j.start_key=key THEN RETURN north_star_internal.bulk_job_said(j); END IF;
    IF j.state<>'shown' THEN RAISE EXCEPTION 'bulk.state' USING ERRCODE='55000'; END IF;
    UPDATE platform.bulk_jobs b SET state=CASE WHEN b.skipped=b.total THEN 'done' ELSE 'running' END,start_key=key,deed=said,began_at=clock_timestamp(),
        ended_at=CASE WHEN b.skipped=b.total THEN clock_timestamp() END
      WHERE (b.tenant_id,b.environment_id,b.job_id)=(j.tenant_id,j.environment_id,job) RETURNING b.* INTO j;
  ELSIF (turn='pause' AND j.state='running') OR (turn='goOn' AND j.state='paused') OR (turn='stop' AND j.state IN ('running','paused')) THEN
    UPDATE platform.bulk_jobs b SET state=CASE turn WHEN 'pause' THEN 'paused' WHEN 'goOn' THEN 'running' ELSE 'stopped' END,
        why=CASE WHEN turn='goOn' THEN NULL ELSE reason END,ended_at=CASE WHEN turn='stop' THEN clock_timestamp() END
      WHERE (b.tenant_id,b.environment_id,b.job_id)=(j.tenant_id,j.environment_id,job) RETURNING b.* INTO j;
  ELSIF turn NOT IN ('pause','goOn','stop') THEN RAISE EXCEPTION 'bulk.state' USING ERRCODE='55000'; END IF;
  RETURN north_star_internal.bulk_job_said(j); END $$;

-- The next records to do. Many together: they are held for this transaction, in which they are changed and marked.
-- By itself: it is written down first that they are sent, for `hold` seconds; `again` says that this was so before.
CREATE FUNCTION platform.bulk_job_take(c uuid,job uuid,alone boolean,most integer,hold integer) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE j platform.bulk_jobs:=north_star_internal.bulk_job_of(c,job,false); found jsonb; BEGIN
  PERFORM north_star_internal.agent_may_lock();
  IF j.state<>'running' OR (NOT alone AND NOT j.together) THEN RETURN '[]'; END IF;
  IF NOT alone THEN
    SELECT coalesce(jsonb_agg(jsonb_build_object('ordinal',x.ordinal,'recordId',x.record_id,'revision',x.revision,'before',x.before,'after',x.after,'again',false) ORDER BY x.ordinal),'[]') INTO found
      FROM (SELECT r.* FROM platform.bulk_job_records r WHERE (r.tenant_id,r.environment_id,r.job_id)=(j.tenant_id,j.environment_id,job)
        AND r.state='open' ORDER BY r.ordinal LIMIT most FOR UPDATE SKIP LOCKED) x;
    RETURN found; END IF;
  WITH x AS (SELECT r.ordinal,r.state='begun' AS again FROM platform.bulk_job_records r WHERE (r.tenant_id,r.environment_id,r.job_id)=(j.tenant_id,j.environment_id,job)
      AND (r.state='alone' OR (r.state='open' AND NOT j.together) OR (r.state='begun' AND r.held_until<clock_timestamp()))
      AND r.state IN ('open','alone','begun') ORDER BY r.ordinal LIMIT most FOR UPDATE SKIP LOCKED),
    y AS (UPDATE platform.bulk_job_records r SET state='begun',held_until=clock_timestamp()+make_interval(secs=>hold) FROM x
      WHERE (r.tenant_id,r.environment_id,r.job_id,r.ordinal)=(j.tenant_id,j.environment_id,job,x.ordinal) RETURNING r.*,x.again)
    SELECT coalesce(jsonb_agg(jsonb_build_object('ordinal',y.ordinal,'recordId',y.record_id,'revision',y.revision,'before',y.before,'after',y.after,'again',y.again) ORDER BY y.ordinal),'[]') INTO found FROM y;
  RETURN found; END $$;

-- What became of records that were taken. `marks`: [{ordinal, state, why, revision}]. One that has an answer keeps
-- it. When none is left the job is done.
CREATE FUNCTION platform.bulk_job_mark(c uuid,job uuid,marks jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE j platform.bulk_jobs; n record; BEGIN
  PERFORM north_star_internal.bulk_job_of(c,job,false);
  WITH m AS (SELECT (x->>'ordinal')::integer AS ordinal,x->>'state' AS state,x->>'why' AS why,(x->>'revision')::bigint AS revision FROM jsonb_array_elements(marks) x),
    y AS (UPDATE platform.bulk_job_records r SET state=m.state,why=left(m.why,2000),left_revision=CASE WHEN m.state='done' THEN m.revision END,held_until=NULL FROM m
      WHERE (r.tenant_id,r.environment_id,r.job_id,r.ordinal)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),job,m.ordinal)
        AND r.state IN ('open','alone','begun') AND m.state IN ('open','alone','done','skipped','failed') RETURNING r.state)
    SELECT (count(*) FILTER (WHERE y.state='done'))::integer AS done,(count(*) FILTER (WHERE y.state='skipped'))::integer AS skipped,
      (count(*) FILTER (WHERE y.state='failed'))::integer AS failed INTO n FROM y;
  -- The row of the job last and only for a moment: pieces that run beside each other wait for each other here alone.
  j:=north_star_internal.bulk_job_of(c,job,true);
  IF n.done+n.skipped+n.failed=0 THEN RETURN north_star_internal.bulk_job_said(j); END IF;
  UPDATE platform.bulk_jobs b SET done=b.done+n.done,skipped=b.skipped+n.skipped,failed=b.failed+n.failed,
      state=CASE WHEN b.state IN ('running','paused') AND b.done+n.done+b.skipped+n.skipped+b.failed+n.failed=b.total THEN 'done' ELSE b.state END,
      why=CASE WHEN b.state IN ('running','paused') AND b.done+n.done+b.skipped+n.skipped+b.failed+n.failed=b.total THEN NULL ELSE b.why END,
      ended_at=CASE WHEN b.state IN ('running','paused') AND b.done+n.done+b.skipped+n.skipped+b.failed+n.failed=b.total THEN clock_timestamp() ELSE b.ended_at END
    WHERE (b.tenant_id,b.environment_id,b.job_id)=(j.tenant_id,j.environment_id,job) RETURNING b.* INTO j;
  RETURN north_star_internal.bulk_job_said(j); END $$;

CREATE FUNCTION platform.bulk_job_look(c uuid,job uuid) RETURNS jsonb
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT north_star_internal.bulk_job_said(north_star_internal.bulk_job_of(c,job,false)) $$;

-- The person's own jobs in this company that wait or run, or ended in the last day: a page shows how far they are. The
-- ticked rows of a job do not go along.
CREATE FUNCTION platform.bulk_jobs_mine(c uuid,most integer) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE who uuid:=north_star_internal.agent_caller(c); BEGIN
  IF who IS NULL THEN RAISE EXCEPTION 'bulk.unavailable' USING ERRCODE='42501'; END IF;
  RETURN (SELECT coalesce(jsonb_agg(north_star_internal.bulk_job_said(x)#-'{description,recordIds}' ORDER BY x.began_at DESC,x.job_id),'[]') FROM (
    SELECT b.* FROM platform.bulk_jobs b WHERE (b.tenant_id,b.environment_id,b.owner_principal_id,b.company_id)
      =(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),who,c)
      AND b.began_at IS NOT NULL AND (b.ended_at IS NULL OR b.ended_at>clock_timestamp()-interval '1 day')
      ORDER BY b.began_at DESC,b.job_id LIMIT least(most,100)) x); END $$;

-- Its records in these states, after a number: examples, and the list of what was not done.
CREATE FUNCTION platform.bulk_job_rows(c uuid,job uuid,states text[],after_ordinal integer,most integer) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE j platform.bulk_jobs:=north_star_internal.bulk_job_of(c,job,false); BEGIN
  RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object('ordinal',x.ordinal,'recordId',x.record_id,'label',x.label,'before',x.before,'after',x.after,
      'state',x.state,'why',x.why) ORDER BY x.ordinal),'[]') FROM (SELECT r.* FROM platform.bulk_job_records r
    WHERE (r.tenant_id,r.environment_id,r.job_id)=(j.tenant_id,j.environment_id,job) AND r.state=ANY(states) AND r.ordinal>after_ordinal
      ORDER BY r.ordinal LIMIT least(most,1000)) x); END $$;

-- How many for each reason, the most frequent first.
CREATE FUNCTION platform.bulk_job_reasons(c uuid,job uuid) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE j platform.bulk_jobs:=north_star_internal.bulk_job_of(c,job,false); BEGIN
  RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object('state',x.state,'why',x.why,'count',x.n) ORDER BY x.n DESC,x.why),'[]') FROM (
    SELECT r.state,r.why,count(*) AS n FROM platform.bulk_job_records r WHERE (r.tenant_id,r.environment_id,r.job_id)=(j.tenant_id,j.environment_id,job)
      AND r.state IN ('skipped','failed') GROUP BY r.state,r.why ORDER BY n DESC,r.why LIMIT 50) x); END $$;

-- For the worker of this installation: jobs that run, and whose they are. No word of what they do.
CREATE FUNCTION platform.bulk_jobs_due() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  IF session_user<>'north_star_workflow_worker' THEN RAISE EXCEPTION 'bulk.unavailable' USING ERRCODE='42501'; END IF;
  RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object('jobId',x.job_id,'companyId',x.company_id,'ownerId',x.owner_principal_id) ORDER BY x.began_at,x.job_id),'[]')
    FROM (SELECT b.* FROM platform.bulk_jobs b WHERE (b.tenant_id,b.environment_id,b.state)
      =(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),'running') ORDER BY b.began_at,b.job_id LIMIT 100) x); END $$;

REVOKE ALL ON FUNCTION platform.bulk_job_make(uuid,uuid,jsonb,text,boolean),platform.bulk_job_gather(uuid,uuid,integer,jsonb),platform.bulk_job_show(uuid,uuid),
  platform.bulk_job_undo(uuid,uuid,uuid,text,boolean,text),platform.bulk_job_turn(uuid,uuid,text,uuid,text,jsonb),platform.bulk_job_take(uuid,uuid,boolean,integer,integer),
  platform.bulk_job_mark(uuid,uuid,jsonb),platform.bulk_job_look(uuid,uuid),platform.bulk_jobs_mine(uuid,integer),platform.bulk_job_rows(uuid,uuid,text[],integer,integer),
  platform.bulk_job_reasons(uuid,uuid),platform.bulk_jobs_due() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.bulk_job_make(uuid,uuid,jsonb,text,boolean),platform.bulk_job_gather(uuid,uuid,integer,jsonb),platform.bulk_job_show(uuid,uuid),
  platform.bulk_job_undo(uuid,uuid,uuid,text,boolean,text),platform.bulk_job_turn(uuid,uuid,text,uuid,text,jsonb),platform.bulk_job_take(uuid,uuid,boolean,integer,integer),
  platform.bulk_job_mark(uuid,uuid,jsonb),platform.bulk_job_look(uuid,uuid),platform.bulk_jobs_mine(uuid,integer),platform.bulk_job_rows(uuid,uuid,text[],integer,integer),
  platform.bulk_job_reasons(uuid,uuid) TO north_star_runtime;
GRANT EXECUTE ON FUNCTION platform.bulk_jobs_due() TO north_star_workflow_worker;
