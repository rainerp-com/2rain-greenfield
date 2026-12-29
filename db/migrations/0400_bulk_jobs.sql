-- BULK-1 (docs/execution/packets/BULK-1.md): one change to many records, done in pieces.
--
-- platform.bulk_jobs: one row for each job: what is to be done, in the words of `bulk-change.ts`, whose it is, in
-- which company, how far it is. platform.bulk_job_records: one row for each record of it: the revision that was seen,
-- the old values and the new ones, and what became of it. So a job knows after a restart what is left, no record is
-- done twice, and what was done can be put back.
-- A job gives nobody a right. It holds a plan and a tally; each record is changed by the ordinary operation, as the
-- person whose job it is, with every check that has.
-- No role, permission or table grant. Fourteen functions may be called: eleven by the pages' login
-- (north_star_runtime), each only for the signed-in person's own jobs in one company they work in; two by the same login
-- for an owner of the business alone, who sees which jobs run in the company, without a value, and may stop one; and
-- `bulk_jobs_due` by the worker's (north_star_workflow_worker), which says which jobs wait and nothing else.
-- Values are kept as long as a job can be put back, at most 90 days after it ended. Then they go, and the counts stay.
-- A job that was paused for 90 days is stopped, so that its time begins to run. One of a person who has left the company is
-- paused.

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
  -- The stopped job whose rest this one does.
  rest_of uuid,
  state text NOT NULL DEFAULT 'gathering' CHECK (state IN ('gathering','shown','running','paused','stopped','done')),
  why text CHECK (why ~ '^[a-zA-Z]{1,40}$'),
  -- The key under which it was begun: the same key again begins nothing.
  start_key uuid,
  -- An AI began it: what it said of itself then (kinds, record types, amount, whether a person said yes), so that a
  -- limit set later still finds it. Empty: a person pressed. The history of each record says which of the two.
  deed jsonb CHECK (deed IS NULL OR (jsonb_typeof(deed)='object' AND octet_length(deed::text)<=20000)),
  total integer NOT NULL DEFAULT 0, done integer NOT NULL DEFAULT 0, skipped integer NOT NULL DEFAULT 0, failed integer NOT NULL DEFAULT 0,
  made_at timestamptz NOT NULL DEFAULT clock_timestamp(), began_at timestamptz, ended_at timestamptz,
  -- Until when its values are kept (`bulk_job_kept` sets it when a job ends), and when they went. Of a paused job: until
  -- when it waits.
  keep_until timestamptz NOT NULL DEFAULT clock_timestamp()+interval '7 days', emptied_at timestamptz,
  PRIMARY KEY (tenant_id,environment_id,job_id),
  UNIQUE (tenant_id,environment_id,start_key),
  CHECK (total>=0 AND done>=0 AND skipped>=0 AND failed>=0 AND done+skipped+failed<=total),
  CHECK ((state IN ('gathering','shown'))=(began_at IS NULL)),
  CHECK (deed IS NULL OR began_at IS NOT NULL),
  CHECK ((state IN ('stopped','done'))=(ended_at IS NOT NULL)),
  FOREIGN KEY (tenant_id,environment_id) REFERENCES platform.environments(tenant_id,id),
  CHECK (undo_of IS NULL OR rest_of IS NULL),
  CHECK (emptied_at IS NULL OR state NOT IN ('running','paused')),
  FOREIGN KEY (tenant_id,environment_id,undo_of) REFERENCES platform.bulk_jobs(tenant_id,environment_id,job_id),
  FOREIGN KEY (tenant_id,environment_id,rest_of) REFERENCES platform.bulk_jobs(tenant_id,environment_id,job_id)
);
CREATE INDEX bulk_jobs_of_person ON platform.bulk_jobs(tenant_id,environment_id,owner_principal_id,company_id,made_at DESC);
CREATE INDEX bulk_jobs_running ON platform.bulk_jobs(tenant_id,environment_id,began_at) WHERE state='running';
CREATE INDEX bulk_jobs_kept_until ON platform.bulk_jobs(tenant_id,environment_id,keep_until) WHERE emptied_at IS NULL AND state<>'running';
-- One undo of a job at a time. A later one takes what the earlier did not (`bulk_job_undo`).
CREATE UNIQUE INDEX bulk_jobs_one_undo ON platform.bulk_jobs(tenant_id,environment_id,undo_of) WHERE state IN ('running','paused');
-- The rest of a job is taken up once: a second time would do the same records again. What is left of it then is the
-- rest of the job that took it up.
CREATE UNIQUE INDEX bulk_jobs_one_rest ON platform.bulk_jobs(tenant_id,environment_id,rest_of) WHERE began_at IS NOT NULL;

CREATE TABLE platform.bulk_job_records (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, job_id uuid NOT NULL,
  -- By record id, so that two jobs over the same records lock them in the same order.
  ordinal integer NOT NULL CHECK (ordinal>=1),
  -- What goes by itself goes by this number first. It is the place of the moment that the operation posts the record by,
  -- the same for records of one moment; a record is given out only when none with a lower number is under way with somebody
  -- else (`bulk_job_take`). No function tells it to a page: not everybody who may post may see the date. Empty: the
  -- operation declares no moment, and no record waits for another.
  wave integer CHECK (wave>=1),
  record_id uuid NOT NULL, revision bigint NOT NULL CHECK (revision>=1), label text CHECK (length(label)<=300),
  before jsonb NOT NULL CHECK (jsonb_typeof(before)='object'), after jsonb NOT NULL CHECK (jsonb_typeof(after)='object'),
  -- A digest of all that the yes was given to and that the revision does not tell: lines, amount, review.
  seen text CHECK (seen ~ '^[0-9a-f]{64}$'),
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
CREATE INDEX bulk_job_records_left ON platform.bulk_job_records(tenant_id,environment_id,job_id,wave,ordinal) WHERE state IN ('open','alone','begun');
-- Asked at each piece: whether one of an earlier moment is still under way.
CREATE INDEX bulk_job_records_begun ON platform.bulk_job_records(tenant_id,environment_id,job_id,wave) WHERE state='begun';
CREATE INDEX bulk_job_records_not_done ON platform.bulk_job_records(tenant_id,environment_id,job_id,ordinal) WHERE state IN ('skipped','failed');

-- What was meant never changes, and what has become of a record stays. Only when their time is over do the values go,
-- all at once, and never of a job that is not over.
CREATE FUNCTION north_star_internal.bulk_job_kept() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$ DECLARE was jsonb; becomes jsonb; BEGIN
  IF TG_OP='UPDATE' AND TG_LEVEL='ROW' THEN was:=to_jsonb(OLD); becomes:=to_jsonb(NEW);
    IF TG_TABLE_NAME='bulk_jobs' THEN
      IF (OLD.state NOT IN ('stopped','done') AND OLD.emptied_at IS NULL
          AND becomes-ARRAY['state','why','start_key','deed','total','done','skipped','failed','began_at','ended_at']
            =was-ARRAY['state','why','start_key','deed','total','done','skipped','failed','began_at','ended_at']
          AND (OLD.state='shown' OR becomes->'deed' IS NOT DISTINCT FROM was->'deed'))
        -- A job that was stopped still takes in what was already sent.
        OR (OLD.state='stopped' AND OLD.emptied_at IS NULL AND becomes-ARRAY['done','skipped','failed']=was-ARRAY['done','skipped','failed']) THEN
        IF NEW.state='paused' AND OLD.state<>'paused' THEN NEW.keep_until:=clock_timestamp()+interval '90 days'; END IF;
        -- What changed a field can be put back; nothing else can, and an undo is not itself undone.
        IF NEW.ended_at IS NOT NULL THEN NEW.keep_until:=NEW.ended_at+CASE WHEN NEW.undo_of IS NULL AND NEW.done>0 AND NEW.description->'change'<>'{}'
          THEN interval '90 days' ELSE interval '1 day' END; END IF;
        RETURN NEW; END IF;
      IF OLD.ended_at IS NOT NULL AND NEW.keep_until<OLD.keep_until AND becomes-'keep_until'=was-'keep_until' THEN RETURN NEW; END IF;
      IF OLD.emptied_at IS NULL AND NEW.emptied_at IS NOT NULL AND OLD.keep_until<=clock_timestamp()
        AND becomes-ARRAY['description','deed','emptied_at']=was-ARRAY['description','deed','emptied_at'] THEN RETURN NEW; END IF;
    ELSE
      IF OLD.state IN ('open','alone','begun')
        AND becomes-ARRAY['state','why','left_revision','held_until']=was-ARRAY['state','why','left_revision','held_until'] THEN RETURN NEW; END IF;
      IF becomes=was||'{"before":{},"after":{},"label":null,"why":null,"seen":null}' AND EXISTS(SELECT FROM platform.bulk_jobs b
        WHERE (b.tenant_id,b.environment_id,b.job_id)=(OLD.tenant_id,OLD.environment_id,OLD.job_id) AND b.emptied_at IS NOT NULL) THEN RETURN NEW; END IF; END IF; END IF;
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
    'undoOf',j.undo_of,'restOf',j.rest_of,'startKey',j.start_key,'emptied',j.emptied_at IS NOT NULL,'deed',j.deed,
    -- Records whose turn never came, or that were refused, and that no other job has taken up.
    'rest',CASE WHEN j.state='stopped' AND j.emptied_at IS NULL AND NOT EXISTS(SELECT FROM platform.bulk_jobs b
      WHERE (b.tenant_id,b.environment_id,b.rest_of)=(j.tenant_id,j.environment_id,j.job_id) AND b.began_at IS NOT NULL) THEN j.total-j.done-j.skipped ELSE 0 END,
    'state',j.state,'why',j.why,'total',j.total,'done',j.done,'skipped',j.skipped,'failed',j.failed,
    'madeAt',j.made_at,'beganAt',j.began_at,'endedAt',j.ended_at) $$;
REVOKE ALL ON FUNCTION north_star_internal.bulk_job_said(platform.bulk_jobs) FROM PUBLIC;

-- Whether its person no longer works in its company, as it is now. `stock_part_person` asks the same of whoever is signed in.
CREATE FUNCTION north_star_internal.bulk_job_left(j platform.bulk_jobs) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT NOT EXISTS(SELECT FROM platform.current_policy_memberships m JOIN platform.current_policy_roles ro USING (tenant_id,environment_id,role_id)
    WHERE (m.tenant_id,m.environment_id,m.principal_id)=(j.tenant_id,j.environment_id,j.owner_principal_id) AND m.revoked_at IS NULL AND ro.revoked_at IS NULL
      AND (m.legal_entity_id IS NULL OR m.legal_entity_id=j.company_id)) $$;
REVOKE ALL ON FUNCTION north_star_internal.bulk_job_left(platform.bulk_jobs) FROM PUBLIC;

-- A new job, still without records. It does nothing until it is begun. `rest`: the stopped job whose rest it does.
CREATE FUNCTION platform.bulk_job_make(c uuid,job uuid,what jsonb,asked text,at_once boolean,rest uuid) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE who uuid:=north_star_internal.agent_caller(c); d platform.bulk_jobs; BEGIN
  IF who IS NULL THEN RAISE EXCEPTION 'bulk.unavailable' USING ERRCODE='42501'; END IF;
  IF rest IS NOT NULL THEN
    d:=north_star_internal.bulk_job_of(c,rest,true);
    IF d.state<>'stopped' OR d.undo_of IS NOT NULL THEN RAISE EXCEPTION 'bulk.state' USING ERRCODE='55000'; END IF;
    IF EXISTS(SELECT FROM platform.bulk_jobs b WHERE (b.tenant_id,b.environment_id,b.rest_of)=(d.tenant_id,d.environment_id,rest) AND b.began_at IS NOT NULL)
      THEN RAISE EXCEPTION 'bulk.restTaken' USING ERRCODE='55000'; END IF;
    -- Nothing of it may still be under way: a piece holds its records until its transaction ends, and one by itself was
    -- written down as sent. It does not wait for them: they need the job's row, which is held here.
    IF d.emptied_at IS NOT NULL THEN RAISE EXCEPTION 'bulk.gone' USING ERRCODE='55000'; END IF;
    IF EXISTS(SELECT FROM platform.bulk_job_records r WHERE (r.tenant_id,r.environment_id,r.job_id,r.state)=(d.tenant_id,d.environment_id,rest,'begun'))
      THEN RAISE EXCEPTION 'bulk.ending' USING ERRCODE='55000'; END IF;
    <<still_held>> BEGIN PERFORM FROM platform.bulk_job_records r WHERE (r.tenant_id,r.environment_id,r.job_id)=(d.tenant_id,d.environment_id,rest)
        AND r.state IN ('open','alone') ORDER BY r.ordinal FOR UPDATE NOWAIT;
      EXCEPTION WHEN lock_not_available THEN RAISE EXCEPTION 'bulk.ending' USING ERRCODE='55000'; END still_held; END IF;
  INSERT INTO platform.bulk_jobs(tenant_id,environment_id,job_id,company_id,owner_principal_id,description,contract,together,rest_of)
    VALUES(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),job,c,who,what,asked,at_once,rest); END $$;

-- Records of a job that is still being put together. `records`: [{id, wave, revision, label, before, after, seen, state, why}].
CREATE FUNCTION platform.bulk_job_gather(c uuid,job uuid,first integer,records jsonb) RETURNS integer
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE j platform.bulk_jobs:=north_star_internal.bulk_job_of(c,job,true); n integer; BEGIN
  IF j.state<>'gathering' OR EXISTS(SELECT FROM jsonb_array_elements(records) r WHERE r->>'state' NOT IN ('open','skipped'))
    THEN RAISE EXCEPTION 'bulk.state' USING ERRCODE='55000'; END IF;
  INSERT INTO platform.bulk_job_records(tenant_id,environment_id,job_id,ordinal,wave,record_id,revision,label,before,after,seen,state,why)
    SELECT j.tenant_id,j.environment_id,job,first+o::integer-1,(r->>'wave')::integer,(r->>'id')::uuid,(r->>'revision')::bigint,r->>'label',r->'before',r->'after',r->>'seen',r->>'state',r->>'why'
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
-- whose old value was not to be read cannot be put back; it is named, with `unread` as the reason. A record that an earlier
-- undo put back, or left because it had changed, is not taken again; one that an earlier undo did not get to is. What
-- was done in the order of its moments is put back the other way round: the last one first.
CREATE FUNCTION platform.bulk_job_undo(c uuid,of_job uuid,job uuid,asked text,at_once boolean,unread text) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE d platform.bulk_jobs:=north_star_internal.bulk_job_of(c,of_job,true); BEGIN
  IF d.state NOT IN ('done','stopped') THEN RAISE EXCEPTION 'bulk.state' USING ERRCODE='55000'; END IF;
  -- Nothing of it may still be under way: a piece holds its records until its transaction ends, and one by itself was
  -- written down as sent. It does not wait for them: they need the job's row, which is held here.
  IF d.emptied_at IS NOT NULL THEN RAISE EXCEPTION 'bulk.gone' USING ERRCODE='55000'; END IF;
  IF EXISTS(SELECT FROM platform.bulk_job_records r WHERE (r.tenant_id,r.environment_id,r.job_id,r.state)=(d.tenant_id,d.environment_id,of_job,'begun'))
    THEN RAISE EXCEPTION 'bulk.ending' USING ERRCODE='55000'; END IF;
  <<still_held>> BEGIN PERFORM FROM platform.bulk_job_records r WHERE (r.tenant_id,r.environment_id,r.job_id)=(d.tenant_id,d.environment_id,of_job)
      AND r.state IN ('open','alone') ORDER BY r.ordinal FOR UPDATE NOWAIT;
    EXCEPTION WHEN lock_not_available THEN RAISE EXCEPTION 'bulk.ending' USING ERRCODE='55000'; END still_held;
  INSERT INTO platform.bulk_jobs(tenant_id,environment_id,job_id,company_id,owner_principal_id,description,contract,together,undo_of)
    VALUES(d.tenant_id,d.environment_id,job,c,d.owner_principal_id,d.description,asked,at_once,of_job);
  INSERT INTO platform.bulk_job_records(tenant_id,environment_id,job_id,ordinal,wave,record_id,revision,label,before,after,state,why)
    SELECT d.tenant_id,d.environment_id,job,r.ordinal,CASE WHEN NOT at_once THEN d.total+1-r.wave END,r.record_id,coalesce(r.left_revision,r.revision),r.label,
        CASE WHEN x.known THEN r.after ELSE '{}' END,CASE WHEN x.known THEN r.before ELSE '{}' END,
        CASE WHEN x.known THEN 'open' ELSE 'skipped' END,CASE WHEN NOT x.known THEN unread END
      FROM platform.bulk_job_records r CROSS JOIN LATERAL (SELECT r.left_revision IS NOT NULL AND r.after<>'{}'
        AND NOT EXISTS(SELECT FROM jsonb_object_keys(r.after) k WHERE NOT r.before ? k) AS known) x
      WHERE (r.tenant_id,r.environment_id,r.job_id,r.state)=(d.tenant_id,d.environment_id,of_job,'done')
        AND NOT EXISTS(SELECT FROM platform.bulk_jobs b JOIN platform.bulk_job_records u USING (tenant_id,environment_id,job_id)
          WHERE (b.tenant_id,b.environment_id,b.undo_of,u.record_id)=(d.tenant_id,d.environment_id,of_job,r.record_id)
            AND b.began_at IS NOT NULL AND u.state IN ('done','skipped'));
  RETURN platform.bulk_job_show(c,job); END $$;

-- Begins it, or goes on. `turn`: begin (once, under `key`, with what an AI says of its deed), pause, goOn, stop.
CREATE FUNCTION platform.bulk_job_turn(c uuid,job uuid,turn text,key uuid,reason text,said jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE j platform.bulk_jobs:=north_star_internal.bulk_job_of(c,job,true); BEGIN
  IF turn='begin' THEN
    IF key IS NULL THEN RAISE EXCEPTION 'bulk.state' USING ERRCODE='55000'; END IF;
    IF j.start_key=key THEN RETURN north_star_internal.bulk_job_said(j); END IF;
    IF j.emptied_at IS NOT NULL THEN RAISE EXCEPTION 'bulk.gone' USING ERRCODE='55000'; END IF;
    IF j.state<>'shown' THEN RAISE EXCEPTION 'bulk.state' USING ERRCODE='55000'; END IF;
    -- Nothing was left to put back, or another undo was begun since this one was looked at.
    IF j.undo_of IS NOT NULL AND (j.total=0 OR EXISTS(SELECT FROM platform.bulk_jobs b WHERE (b.tenant_id,b.environment_id,b.undo_of)=(j.tenant_id,j.environment_id,j.undo_of)
      AND b.began_at>j.made_at)) THEN RAISE EXCEPTION 'bulk.undone' USING ERRCODE='55000'; END IF;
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
-- By itself: it is written down first that they are sent, for `hold` seconds; `again` says that this was so before. The
-- job's row is held for that, so that of two who ask at once the second sees what the first was given; and none is given
-- out while one of an earlier moment is still under way with somebody else. Who gets several keeps their order.
CREATE FUNCTION platform.bulk_job_take(c uuid,job uuid,alone boolean,most integer,hold integer) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE j platform.bulk_jobs:=north_star_internal.bulk_job_of(c,job,alone); held integer[]; found jsonb; first_away integer; BEGIN
  PERFORM north_star_internal.agent_may_lock();
  IF j.state<>'running' OR (NOT alone AND NOT j.together) THEN RETURN '[]'; END IF;
  IF alone THEN SELECT min(e.wave) INTO first_away FROM platform.bulk_job_records e
    WHERE (e.tenant_id,e.environment_id,e.job_id,e.state)=(j.tenant_id,j.environment_id,job,'begun') AND e.held_until>=clock_timestamp(); END IF;
  SELECT array_agg(x.ordinal ORDER BY x.ordinal) INTO held FROM (SELECT r.ordinal FROM platform.bulk_job_records r
    WHERE (r.tenant_id,r.environment_id,r.job_id)=(j.tenant_id,j.environment_id,job) AND r.state IN ('open','alone','begun')
      AND CASE WHEN alone THEN (r.state='alone' OR (r.state='open' AND NOT j.together) OR (r.state='begun' AND r.held_until<clock_timestamp()))
        ELSE r.state='open' END
      AND (r.wave IS NULL OR first_away IS NULL OR r.wave<=first_away)
      ORDER BY r.wave,r.ordinal LIMIT most FOR UPDATE SKIP LOCKED) x;
  -- Asked once more now that they are held: whoever stops the job after this finds them held (`bulk_job_undo`,
  -- `bulk_job_make`), and whoever stopped it before is seen here.
  j:=north_star_internal.bulk_job_of(c,job,false);
  IF j.state<>'running' THEN RETURN '[]'; END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object('ordinal',r.ordinal,'wave',r.wave,'recordId',r.record_id,'revision',r.revision,'before',r.before,'after',r.after,'seen',r.seen,
      'again',r.state='begun') ORDER BY r.wave,r.ordinal),'[]') INTO found FROM platform.bulk_job_records r
    WHERE (r.tenant_id,r.environment_id,r.job_id)=(j.tenant_id,j.environment_id,job) AND r.ordinal=ANY(held);
  IF alone THEN UPDATE platform.bulk_job_records r SET state='begun',held_until=clock_timestamp()+make_interval(secs=>hold)
    WHERE (r.tenant_id,r.environment_id,r.job_id)=(j.tenant_id,j.environment_id,job) AND r.ordinal=ANY(held); END IF;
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
  -- All of another job is back as it was: its values are of no more use.
  IF j.state='done' AND j.undo_of IS NOT NULL THEN
    UPDATE platform.bulk_jobs b SET keep_until=j.ended_at+interval '1 day'
      WHERE (b.tenant_id,b.environment_id,b.job_id)=(j.tenant_id,j.environment_id,j.undo_of) AND b.emptied_at IS NULL AND b.keep_until>j.ended_at+interval '1 day'
        AND NOT EXISTS(SELECT FROM platform.bulk_job_records r WHERE (r.tenant_id,r.environment_id,r.job_id,r.state)=(b.tenant_id,b.environment_id,b.job_id,'done')
          AND NOT EXISTS(SELECT FROM platform.bulk_jobs x JOIN platform.bulk_job_records u USING (tenant_id,environment_id,job_id)
            WHERE (x.tenant_id,x.environment_id,x.undo_of,u.record_id,u.state)=(b.tenant_id,b.environment_id,b.job_id,r.record_id,'done'))); END IF;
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
      'state',x.state,'why',x.why,'underWay',coalesce(x.held_until>clock_timestamp(),false)) ORDER BY x.ordinal),'[]') FROM (SELECT r.* FROM platform.bulk_job_records r
    WHERE (r.tenant_id,r.environment_id,r.job_id)=(j.tenant_id,j.environment_id,job) AND r.state=ANY(states) AND r.ordinal>after_ordinal
      ORDER BY r.ordinal LIMIT least(most,1000)) x); END $$;

-- How many for each reason, the most frequent first.
CREATE FUNCTION platform.bulk_job_reasons(c uuid,job uuid) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE j platform.bulk_jobs:=north_star_internal.bulk_job_of(c,job,false); BEGIN
  RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object('state',x.state,'why',x.why,'count',x.n) ORDER BY x.n DESC,x.why),'[]') FROM (
    SELECT r.state,r.why,count(*) AS n FROM platform.bulk_job_records r WHERE (r.tenant_id,r.environment_id,r.job_id)=(j.tenant_id,j.environment_id,job)
      AND r.state IN ('skipped','failed') GROUP BY r.state,r.why ORDER BY n DESC,r.why LIMIT 50) x); END $$;

-- For an owner of the business: which jobs run or wait in this company, whose, with what operation and how far. No value,
-- no search, no record. That its person left is told only while it is so. `agent_limit_owner` is the one place that asks who is an owner; an AI, an automation and a robot never are.
CREATE FUNCTION platform.bulk_jobs_company(c uuid) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  PERFORM north_star_internal.agent_limit_owner(c);
  RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object('jobId',x.job_id,'ownerId',x.owner_principal_id,'name',(SELECT a.display_name FROM platform.staff_accounts a
      WHERE (a.tenant_id,a.environment_id,a.principal_id)=(x.tenant_id,x.environment_id,x.owner_principal_id)),'operationId',x.description->>'operationId',
      'byAi',x.deed IS NOT NULL,'state',x.state,'why',CASE WHEN x.why='left' AND NOT north_star_internal.bulk_job_left(x) THEN NULL ELSE x.why END,'total',x.total,'done',x.done,'skipped',x.skipped,'failed',x.failed,'beganAt',x.began_at)
      ORDER BY x.began_at DESC,x.job_id),'[]') FROM (SELECT b.* FROM platform.bulk_jobs b
        WHERE (b.tenant_id,b.environment_id,b.company_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c)
          AND b.state IN ('running','paused') ORDER BY b.began_at DESC,b.job_id LIMIT 1000) x); END $$;

-- An owner stops one of them. What was done stays done, and its person can put it back. False: it was over before.
CREATE FUNCTION platform.bulk_job_company_stop(c uuid,job uuid) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  PERFORM north_star_internal.agent_limit_owner(c);
  UPDATE platform.bulk_jobs b SET state='stopped',why='owner',ended_at=clock_timestamp()
    WHERE (b.tenant_id,b.environment_id,b.company_id,b.job_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,job)
      AND b.state IN ('running','paused');
  RETURN FOUND; END $$;

-- For the worker of this installation: jobs that run, and whose they are. No word of what they do. Each time it is asked,
-- the jobs of whoever no longer works in the company are paused, so that nobody tries them again and their time runs;
-- one job that was paused for 90 days is stopped, and the values of one job whose time is over go; what was counted stays,
-- and which records they were.
CREATE FUNCTION platform.bulk_jobs_due() RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id(); old uuid; BEGIN
  IF session_user<>'north_star_workflow_worker' THEN RAISE EXCEPTION 'bulk.unavailable' USING ERRCODE='42501'; END IF;
  UPDATE platform.bulk_jobs b SET state='paused',why='left' WHERE (b.tenant_id,b.environment_id)=(t,e) AND b.job_id IN
    (SELECT x.job_id FROM platform.bulk_jobs x WHERE (x.tenant_id,x.environment_id,x.state)=(t,e,'running') AND north_star_internal.bulk_job_left(x)
      FOR UPDATE SKIP LOCKED);
  UPDATE platform.bulk_jobs b SET state='stopped',why='waited',ended_at=clock_timestamp() WHERE (b.tenant_id,b.environment_id,b.job_id)=(t,e,
    (SELECT x.job_id FROM platform.bulk_jobs x WHERE (x.tenant_id,x.environment_id,x.state)=(t,e,'paused') AND x.emptied_at IS NULL
      AND x.keep_until<=clock_timestamp() ORDER BY x.keep_until LIMIT 1 FOR UPDATE SKIP LOCKED));
  SELECT b.job_id INTO old FROM platform.bulk_jobs b WHERE (b.tenant_id,b.environment_id)=(t,e) AND b.emptied_at IS NULL
    AND b.state NOT IN ('running','paused') AND b.keep_until<=clock_timestamp() ORDER BY b.keep_until LIMIT 1 FOR UPDATE SKIP LOCKED;
  IF old IS NOT NULL THEN
    UPDATE platform.bulk_jobs b SET emptied_at=clock_timestamp(),description=jsonb_build_object('operationId',b.description->'operationId','queryId',b.description->'queryId',
        'list','{}'::jsonb,'change','{}'::jsonb),deed=b.deed||'{"amount":null}' WHERE (b.tenant_id,b.environment_id,b.job_id)=(t,e,old);
    UPDATE platform.bulk_job_records r SET before='{}',after='{}',label=NULL,why=NULL,seen=NULL WHERE (r.tenant_id,r.environment_id,r.job_id)=(t,e,old); END IF;
  RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object('jobId',x.job_id,'companyId',x.company_id,'ownerId',x.owner_principal_id) ORDER BY x.began_at,x.job_id),'[]')
    FROM (SELECT b.* FROM platform.bulk_jobs b WHERE (b.tenant_id,b.environment_id,b.state)=(t,e,'running') ORDER BY b.began_at,b.job_id LIMIT 100) x); END $$;

REVOKE ALL ON FUNCTION platform.bulk_job_make(uuid,uuid,jsonb,text,boolean,uuid),platform.bulk_job_gather(uuid,uuid,integer,jsonb),platform.bulk_job_show(uuid,uuid),
  platform.bulk_job_undo(uuid,uuid,uuid,text,boolean,text),platform.bulk_job_turn(uuid,uuid,text,uuid,text,jsonb),platform.bulk_job_take(uuid,uuid,boolean,integer,integer),
  platform.bulk_job_mark(uuid,uuid,jsonb),platform.bulk_job_look(uuid,uuid),platform.bulk_jobs_mine(uuid,integer),platform.bulk_job_rows(uuid,uuid,text[],integer,integer),
  platform.bulk_job_reasons(uuid,uuid),platform.bulk_jobs_company(uuid),platform.bulk_job_company_stop(uuid,uuid),platform.bulk_jobs_due() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.bulk_job_make(uuid,uuid,jsonb,text,boolean,uuid),platform.bulk_job_gather(uuid,uuid,integer,jsonb),platform.bulk_job_show(uuid,uuid),
  platform.bulk_job_undo(uuid,uuid,uuid,text,boolean,text),platform.bulk_job_turn(uuid,uuid,text,uuid,text,jsonb),platform.bulk_job_take(uuid,uuid,boolean,integer,integer),
  platform.bulk_job_mark(uuid,uuid,jsonb),platform.bulk_job_look(uuid,uuid),platform.bulk_jobs_mine(uuid,integer),platform.bulk_job_rows(uuid,uuid,text[],integer,integer),
  platform.bulk_job_reasons(uuid,uuid),platform.bulk_jobs_company(uuid),platform.bulk_job_company_stop(uuid,uuid) TO north_star_runtime;
GRANT EXECUTE ON FUNCTION platform.bulk_jobs_due() TO north_star_workflow_worker;
