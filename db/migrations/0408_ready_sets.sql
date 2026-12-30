-- BOOKS-START-1 (docs/execution/packets/BOOKS-START-1.md): a ready-made set that asks, is kept, acts and is taken back.
--
-- 1. platform.ready_set_runs, one row each time a company begins a set. ready_set_versions: every state it was in, one
--    row for each save, yes, taking back and end. ready_set_stops: a step that was stopped, with what it said.
--    ready_set_passed: who said "Not for me". Rows are only ever added; no login may read or write a table.
-- 2. A yes keeps its plan: each act, its answers, the digest of what was read, and the one key it is pressed with. A
--    step is DONE when the act's own receipt under that key is there (0009), never because somebody says so.
-- 3. ready_set_read answers a person of the company who holds every right the acts need: all of it. Who holds only some
--    learns which are missing and that somebody began, and no answer and no amount. Who holds none learns nothing.
-- 4. ready_set_keep saves answers against the revision that was read. ready_set_go takes a yes, lets one step through in
--    the transaction that does it, keeps a stop, takes back and ends. Both want every right; ready_set_go also wants a
--    person: never an AI employee, never the robot of a workflow.
-- `needs` is [{p: permission, r: resource}], as the caller's own release says them of these acts; each act asks its own
-- right again when it is done, so a caller that leaves one out opens the reading of a form and no act.
-- No role, permission or table grant. Three EXECUTE grants, for the serving login.

CREATE TABLE platform.ready_set_runs (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, run_id uuid NOT NULL,
  company_id uuid NOT NULL, set_id text NOT NULL CHECK (length(set_id) BETWEEN 5 AND 180),
  begun_by uuid NOT NULL, begun_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id,environment_id,run_id),
  FOREIGN KEY (tenant_id,environment_id) REFERENCES platform.environments(tenant_id,id)
);
CREATE INDEX ready_set_runs_of_company ON platform.ready_set_runs(tenant_id,environment_id,company_id,set_id,begun_at DESC);
CREATE TABLE platform.ready_set_versions (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, run_id uuid NOT NULL,
  revision integer NOT NULL CHECK (revision>=1),
  -- open: being filled in. agreed: the plan is being done, or is done. back: it is being taken back. ended: it was.
  state text NOT NULL CHECK (state IN ('open','agreed','back','ended')),
  answers jsonb NOT NULL CHECK (jsonb_typeof(answers)='object'),
  -- [{key, label, act, operation, answers, digest, request}]; of a taking back also `undoes`, or `stays`.
  plan jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(plan)='array'),
  digest text CHECK (digest ~ '^[a-f0-9]{64}$'),
  principal_id uuid NOT NULL, kept_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK ((state IN ('agreed','back'))=(digest IS NOT NULL)),
  PRIMARY KEY (tenant_id,environment_id,run_id,revision),
  FOREIGN KEY (tenant_id,environment_id,run_id) REFERENCES platform.ready_set_runs
);
CREATE TABLE platform.ready_set_stops (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, stop_id uuid NOT NULL DEFAULT gen_random_uuid(),
  run_id uuid NOT NULL, revision integer NOT NULL, step_key text NOT NULL,
  said text NOT NULL CHECK (length(said) BETWEEN 1 AND 2000),
  principal_id uuid NOT NULL, stopped_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id,environment_id,stop_id),
  FOREIGN KEY (tenant_id,environment_id,run_id,revision) REFERENCES platform.ready_set_versions
);
CREATE INDEX ready_set_stops_of_run ON platform.ready_set_stops(tenant_id,environment_id,run_id,revision,stopped_at DESC);
CREATE TABLE platform.ready_set_passed (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL, set_id text NOT NULL,
  principal_id uuid NOT NULL, passed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id,environment_id,company_id,set_id,principal_id),
  FOREIGN KEY (tenant_id,environment_id) REFERENCES platform.environments(tenant_id,id)
);
CREATE FUNCTION north_star_internal.ready_set_row_kept() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  RAISE EXCEPTION 'readySet.kept' USING ERRCODE='55000'; END $$;
REVOKE ALL ON FUNCTION north_star_internal.ready_set_row_kept() FROM PUBLIC;
DO $$ DECLARE one text; BEGIN
  FOREACH one IN ARRAY ARRAY['ready_set_runs','ready_set_versions','ready_set_stops','ready_set_passed'] LOOP
    EXECUTE format('ALTER TABLE platform.%I ENABLE ROW LEVEL SECURITY',one);
    EXECUTE format('ALTER TABLE platform.%I FORCE ROW LEVEL SECURITY',one);
    EXECUTE format('REVOKE ALL ON platform.%I FROM PUBLIC,north_star_runtime',one);
    EXECUTE format('CREATE TRIGGER row_kept BEFORE UPDATE OR DELETE OR TRUNCATE ON platform.%I
      FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.ready_set_row_kept()',one); END LOOP; END $$;

-- The rights of `needs` that the asking person lacks in this company; NULL when they hold none of them.
CREATE FUNCTION north_star_internal.ready_set_missing(company uuid,needs jsonb) RETURNS text[]
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT CASE WHEN company IS NOT NULL AND bool_or(h.held)
      THEN coalesce(array_agg(DISTINCT h.p) FILTER (WHERE NOT h.held),'{}') END
    FROM (SELECT x.p,north_star_internal.file_import_reader(x.p,x.r,company) AS held
      FROM jsonb_to_recordset(needs) x(p text,r text)) h
$$;
REVOKE ALL ON FUNCTION north_star_internal.ready_set_missing(uuid,jsonb) FROM PUBLIC;

-- Whether a step of a plan did its act: the receipt under its key, left by somebody who gave a yes in this very run.
CREATE FUNCTION north_star_internal.ready_set_step_done(run uuid,step jsonb) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT step ? 'request' AND EXISTS (SELECT FROM platform.semantic_operation_receipts r
    WHERE (r.tenant_id,r.environment_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id())
      AND r.idempotency_key=(step->>'request')::uuid AND r.action_id=step->>'operation'
      AND r.principal_id IN (SELECT v.principal_id FROM platform.ready_set_versions v
        WHERE (v.tenant_id,v.environment_id,v.run_id)=(r.tenant_id,r.environment_id,run) AND v.state IN ('agreed','back')))
$$;
REVOKE ALL ON FUNCTION north_star_internal.ready_set_step_done(uuid,jsonb) FROM PUBLIC;

-- What stands of a run: the steps that are done and were not taken back, as the yes that did them kept them.
CREATE FUNCTION north_star_internal.ready_set_standing(run uuid,state text,plan jsonb) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT coalesce(jsonb_agg(CASE WHEN state='back' THEN s.one->'undoes' ELSE s.one END ORDER BY s.at) FILTER (WHERE
      CASE state WHEN 'agreed' THEN north_star_internal.ready_set_step_done(run,s.one)
        WHEN 'back' THEN NOT north_star_internal.ready_set_step_done(run,s.one) ELSE false END),'[]')
    FROM jsonb_array_elements(plan) WITH ORDINALITY s(one,at)
$$;
REVOKE ALL ON FUNCTION north_star_internal.ready_set_standing(uuid,text,jsonb) FROM PUBLIC;

-- The run of a set in a company that has not ended, with its last version; no row when nobody has begun.
CREATE FUNCTION north_star_internal.ready_set_now(company uuid,wanted text) RETURNS platform.ready_set_versions
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT v.* FROM platform.ready_set_runs r JOIN LATERAL (SELECT x.* FROM platform.ready_set_versions x
      WHERE (x.tenant_id,x.environment_id,x.run_id)=(r.tenant_id,r.environment_id,r.run_id) ORDER BY x.revision DESC LIMIT 1) v ON true
    WHERE (r.tenant_id,r.environment_id,r.company_id,r.set_id)=(north_star_internal.trusted_tenant_id(),
        north_star_internal.trusted_environment_id(),company,wanted) AND v.state<>'ended'
    ORDER BY r.begun_at DESC LIMIT 1
$$;
REVOKE ALL ON FUNCTION north_star_internal.ready_set_now(uuid,text) FROM PUBLIC;

CREATE FUNCTION platform.ready_set_read(company uuid,wanted text,needs jsonb) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE tn uuid:=north_star_internal.trusted_tenant_id(); en uuid:=north_star_internal.trusted_environment_id();
  me uuid:=nullif(current_setting('north_star.principal_id',true),'')::uuid;
  missing text[]:=north_star_internal.ready_set_missing(company,needs); v platform.ready_set_versions; r platform.ready_set_runs; BEGIN
  IF missing IS NULL THEN RETURN NULL; END IF;
  v:=north_star_internal.ready_set_now(company,wanted);
  IF missing<>'{}' THEN RETURN jsonb_build_object('missing',to_jsonb(missing),'begun',v.run_id IS NOT NULL); END IF;
  SELECT * INTO r FROM platform.ready_set_runs x WHERE (x.tenant_id,x.environment_id,x.run_id)=(tn,en,v.run_id);
  RETURN jsonb_build_object('missing','[]'::jsonb,'begun',v.run_id IS NOT NULL,
    'passed',EXISTS (SELECT FROM platform.ready_set_passed p
      WHERE (p.tenant_id,p.environment_id,p.company_id,p.set_id,p.principal_id)=(tn,en,company,wanted,me)))
    ||CASE WHEN v.run_id IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('run',jsonb_build_object(
      'runId',v.run_id,'revision',v.revision,'state',v.state,'answers',v.answers,'digest',v.digest,
      'mine',v.principal_id=me,'by',(SELECT a.display_name FROM platform.staff_accounts a
        WHERE (a.tenant_id,a.environment_id,a.principal_id)=(tn,en,v.principal_id)),
      'begunBy',(SELECT a.display_name FROM platform.staff_accounts a
        WHERE (a.tenant_id,a.environment_id,a.principal_id)=(tn,en,r.begun_by)),'begunAt',r.begun_at,'keptAt',v.kept_at,
      'plan',(SELECT coalesce(jsonb_agg(s.one||jsonb_build_object('done',north_star_internal.ready_set_step_done(v.run_id,s.one)) ORDER BY s.at),'[]')
        FROM jsonb_array_elements(v.plan) WITH ORDINALITY s(one,at)),
      'standing',north_star_internal.ready_set_standing(v.run_id,v.state,v.plan),
      'stop',(SELECT jsonb_build_object('key',o.step_key,'said',o.said) FROM platform.ready_set_stops o
        WHERE (o.tenant_id,o.environment_id,o.run_id,o.revision)=(tn,en,v.run_id,v.revision) ORDER BY o.stopped_at DESC LIMIT 1))) END; END $$;

-- One person at a time for each set of a company, and every right again: what both writers begin with.
CREATE FUNCTION north_star_internal.ready_set_enter(company uuid,wanted text,needs jsonb) RETURNS uuid
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE me uuid:=nullif(current_setting('north_star.principal_id',true),'')::uuid; BEGIN
  IF me IS NULL OR north_star_internal.ready_set_missing(company,needs) IS DISTINCT FROM '{}'::text[] THEN
    RAISE EXCEPTION 'readySet.notAllowed'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('ready_set:'||north_star_internal.trusted_tenant_id()::text
    ||north_star_internal.trusted_environment_id()::text||company::text||wanted,0));
  RETURN me; END $$;
REVOKE ALL ON FUNCTION north_star_internal.ready_set_enter(uuid,text,jsonb) FROM PUBLIC;

-- Keeps what was answered so far, or that this person does not want it (`answers` NULL). `seen`: the revision that was
-- read, 0 when nobody had begun.
CREATE FUNCTION platform.ready_set_keep(company uuid,wanted text,needs jsonb,seen integer,answers jsonb) RETURNS integer
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE tn uuid:=north_star_internal.trusted_tenant_id(); en uuid:=north_star_internal.trusted_environment_id();
  me uuid; v platform.ready_set_versions; BEGIN
  me:=north_star_internal.ready_set_enter(company,wanted,needs);
  IF answers IS NULL THEN
    INSERT INTO platform.ready_set_passed(tenant_id,environment_id,company_id,set_id,principal_id)
      VALUES(tn,en,company,wanted,me) ON CONFLICT DO NOTHING;
    RETURN seen; END IF;
  IF jsonb_typeof(answers)<>'object' OR length(answers::text)>200000 THEN RAISE EXCEPTION 'readySet.tooLong'; END IF;
  v:=north_star_internal.ready_set_now(company,wanted);
  IF coalesce(v.revision,0)<>seen THEN RAISE EXCEPTION 'readySet.changed'; END IF;
  IF v.run_id IS NULL THEN
    v.run_id:=gen_random_uuid();
    INSERT INTO platform.ready_set_runs(tenant_id,environment_id,run_id,company_id,set_id,begun_by)
      VALUES(tn,en,v.run_id,company,wanted,me);
  ELSIF v.state<>'open' THEN RAISE EXCEPTION 'readySet.agreed'; END IF;
  INSERT INTO platform.ready_set_versions(tenant_id,environment_id,run_id,revision,state,answers,principal_id)
    VALUES(tn,en,v.run_id,seen+1,'open',answers,me);
  RETURN seen+1; END $$;

-- `verb`: yes (body: answers, plan, digest), back (plan, digest), step (key), stop (key, said), end. A yes and a taking
-- back answer with the new revision.
CREATE FUNCTION platform.ready_set_go(company uuid,wanted text,needs jsonb,seen integer,verb text,body jsonb) RETURNS integer
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE tn uuid:=north_star_internal.trusted_tenant_id(); en uuid:=north_star_internal.trusted_environment_id();
  me uuid; v platform.ready_set_versions; stands jsonb; step jsonb; BEGIN
  me:=north_star_internal.ready_set_enter(company,wanted,needs);
  IF platform.is_ai_employee(tn,en,me) OR EXISTS (SELECT FROM platform.workflow_definitions w
      WHERE (w.tenant_id,w.environment_id,w.automation_principal_id)=(tn,en,me)) THEN RAISE EXCEPTION 'readySet.onlyAPerson'; END IF;
  v:=north_star_internal.ready_set_now(company,wanted);
  IF v.run_id IS NULL OR v.revision<>seen THEN RAISE EXCEPTION 'readySet.changed'; END IF;
  stands:=north_star_internal.ready_set_standing(v.run_id,v.state,v.plan);
  IF verb='step' THEN
    -- Only whose yes it is, only under that yes, once, and in the order that was read.
    IF v.state NOT IN ('agreed','back') OR v.principal_id<>me THEN RAISE EXCEPTION 'readySet.notYourYes'; END IF;
    SELECT s.one INTO step FROM jsonb_array_elements(v.plan) WITH ORDINALITY s(one,at)
      WHERE NOT s.one ? 'stays' AND NOT north_star_internal.ready_set_step_done(v.run_id,s.one) ORDER BY s.at LIMIT 1;
    IF step->>'key' IS DISTINCT FROM body->>'key' THEN RAISE EXCEPTION 'readySet.changed'; END IF;
    RETURN seen; END IF;
  IF verb='stop' THEN
    IF v.state NOT IN ('agreed','back') OR v.principal_id<>me THEN RAISE EXCEPTION 'readySet.notYourYes'; END IF;
    INSERT INTO platform.ready_set_stops(tenant_id,environment_id,run_id,revision,step_key,said,principal_id)
      VALUES(tn,en,v.run_id,seen,body->>'key',left(body->>'said',2000),me);
    RETURN seen; END IF;
  IF verb='yes' THEN
    -- What stands is carried on as it was done, all of it and nothing else; every other step has a key nobody used.
    IF v.state NOT IN ('open','agreed','back') OR (SELECT count(*) FROM jsonb_array_elements(body->'plan') p(one)
          WHERE north_star_internal.ready_set_step_done(v.run_id,p.one))<>jsonb_array_length(stands)
        OR EXISTS (SELECT FROM jsonb_array_elements(stands) s(one)
          WHERE NOT EXISTS (SELECT FROM jsonb_array_elements(body->'plan') p(one) WHERE p.one=s.one)) THEN
      RAISE EXCEPTION 'readySet.changed'; END IF;
    INSERT INTO platform.ready_set_versions(tenant_id,environment_id,run_id,revision,state,answers,plan,digest,principal_id)
      VALUES(tn,en,v.run_id,seen+1,'agreed',body->'answers',body->'plan',body->>'digest',me);
    RETURN seen+1; END IF;
  IF verb='back' THEN
    -- Each thing that stands once, last first, with how it goes or why it stays.
    IF v.state NOT IN ('agreed','back') OR jsonb_array_length(stands)=0
        OR (SELECT coalesce(jsonb_agg(p.one->'undoes' ORDER BY p.at DESC),'[]')
          FROM jsonb_array_elements(body->'plan') WITH ORDINALITY p(one,at)) IS DISTINCT FROM
          (SELECT CASE WHEN v.state='agreed' THEN stands ELSE jsonb_agg(s.one ORDER BY s.at DESC) END
            FROM jsonb_array_elements(stands) WITH ORDINALITY s(one,at)) THEN RAISE EXCEPTION 'readySet.changed'; END IF;
    INSERT INTO platform.ready_set_versions(tenant_id,environment_id,run_id,revision,state,answers,plan,digest,principal_id)
      VALUES(tn,en,v.run_id,seen+1,'back',v.answers,body->'plan',body->>'digest',me);
    RETURN seen+1; END IF;
  IF verb='end' THEN
    -- Nothing stands but what stays: the company may begin again.
    IF v.state='agreed' AND jsonb_array_length(stands)>0 OR v.state='back' AND EXISTS (SELECT FROM jsonb_array_elements(v.plan) s(one)
        WHERE NOT s.one ? 'stays' AND NOT north_star_internal.ready_set_step_done(v.run_id,s.one)) THEN
      RAISE EXCEPTION 'readySet.changed'; END IF;
    INSERT INTO platform.ready_set_versions(tenant_id,environment_id,run_id,revision,state,answers,principal_id)
      VALUES(tn,en,v.run_id,seen+1,'ended',v.answers,me);
    RETURN seen+1; END IF;
  RAISE EXCEPTION 'readySet.changed'; END $$;
REVOKE ALL ON FUNCTION platform.ready_set_read(uuid,text,jsonb),platform.ready_set_keep(uuid,text,jsonb,integer,jsonb),
  platform.ready_set_go(uuid,text,jsonb,integer,text,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.ready_set_read(uuid,text,jsonb),platform.ready_set_keep(uuid,text,jsonb,integer,jsonb),
  platform.ready_set_go(uuid,text,jsonb,integer,text,jsonb) TO north_star_runtime;
