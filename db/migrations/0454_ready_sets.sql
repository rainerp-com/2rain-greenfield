-- BOOKS-START-1 (docs/execution/packets/BOOKS-START-1.md): a ready-made set that asks, is kept, acts and is taken back.
--
-- 1. platform.ready_set_runs, one row each time a company begins a set. ready_set_versions: every state it was in, one
--    row for each save, yes, taking back and putting away. ready_set_stops: a step that was stopped, with what it said.
--    ready_set_passed: who said "Not for me". Rows are only ever added; no login may read or write a table.
-- 2. A yes keeps its plan: each act, its answers, the digest of what was read, and the one key it is pressed with. A
--    step is DONE when the act's own receipt under that key is there (0009), never because somebody says so.
-- 3. ready_set_read answers a person of the company who holds every right the acts need: all of it. Who holds only some
--    learns which are missing and that somebody began, and no answer and no amount. Who holds none learns nothing.
-- 4. ready_set_keep saves answers against the revision that was read. ready_set_go takes a yes, lets one step through in
--    the transaction that does it, keeps a stop, takes back, and puts away a run of which nothing is done. Both want every right; ready_set_go also wants a
--    person: never an AI employee, never the robot of a workflow.
-- 5. platform.ledger_account_used tells whoever sets up the accounts of a company whether the books use one by now.
-- `needs` is [{p: permission, r: resource}], as the caller's own release says them of the acts of the set today. Every
-- version keeps the rights that were asked for it and those of each act it did or agreed to, and these are asked
-- beside them; each act asks its own right again when it is done.
-- 6. The first day of the books may move or be taken off while nothing but openings that were taken back stands there.
-- No role, permission or table grant. Four EXECUTE grants for the serving login, and two for the role that reads lists.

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
  -- open: being filled in. agreed: the plan is being done, or is done. back: it is being taken back, or was. away: put
  -- away with nothing done.
  state text NOT NULL CHECK (state IN ('open','agreed','back','away')),
  answers jsonb NOT NULL CHECK (jsonb_typeof(answers)='object'),
  -- What reading this version takes: [{p, r}].
  needs jsonb NOT NULL CHECK (jsonb_typeof(needs)='array'),
  -- [{key, label, act, operation, p, r, answers, digest, request}]; of a taking back also `undoes`, or `stays`.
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
-- Only a person starts, keeps, stops or passes a set.
CREATE TRIGGER standing_never_a_person BEFORE INSERT OR UPDATE OF begun_by ON platform.ready_set_runs
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.standing_never_a_person('begun_by');
CREATE TRIGGER standing_never_a_person BEFORE INSERT OR UPDATE OF principal_id ON platform.ready_set_versions
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.standing_never_a_person('principal_id');
CREATE TRIGGER standing_never_a_person BEFORE INSERT OR UPDATE OF principal_id ON platform.ready_set_stops
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.standing_never_a_person('principal_id');
CREATE TRIGGER standing_never_a_person BEFORE INSERT OR UPDATE OF principal_id ON platform.ready_set_passed
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.standing_never_a_person('principal_id');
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

-- What stands of a run: the steps that are done and were not taken back, as the yes that did them kept them, always in
-- the order they were done in. A plan of taking back is last first, so it is told from its end.
CREATE FUNCTION north_star_internal.ready_set_standing(run uuid,state text,plan jsonb) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT coalesce(jsonb_agg(CASE WHEN state='back' THEN s.one->'undoes' ELSE s.one END
      ORDER BY CASE WHEN state='back' THEN -s.at ELSE s.at END) FILTER (WHERE
      CASE state WHEN 'agreed' THEN north_star_internal.ready_set_step_done(run,s.one)
        WHEN 'back' THEN NOT north_star_internal.ready_set_step_done(run,s.one) ELSE false END),'[]')
    FROM jsonb_array_elements(plan) WITH ORDINALITY s(one,at)
$$;
REVOKE ALL ON FUNCTION north_star_internal.ready_set_standing(uuid,text,jsonb) FROM PUBLIC;

-- The run of a set in a company, with its last version; no row when nobody has begun. A run with nothing left to take
-- back is over by that alone: no second write has to succeed before the company may begin again. A run that was put
-- away is passed over, so the one before it, if all of that is done, is the last one again.
CREATE FUNCTION north_star_internal.ready_set_now(company uuid,wanted text) RETURNS platform.ready_set_versions
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT v.* FROM platform.ready_set_runs r JOIN LATERAL (SELECT x.* FROM platform.ready_set_versions x
      WHERE (x.tenant_id,x.environment_id,x.run_id)=(r.tenant_id,r.environment_id,r.run_id) ORDER BY x.revision DESC LIMIT 1) v ON true
    WHERE (r.tenant_id,r.environment_id,r.company_id,r.set_id)=(north_star_internal.trusted_tenant_id(),
        north_star_internal.trusted_environment_id(),company,wanted)
      AND v.state<>'away' AND (v.state<>'back' OR EXISTS (SELECT FROM jsonb_array_elements(v.plan) s(one)
        WHERE NOT s.one ? 'stays' AND NOT north_star_internal.ready_set_step_done(v.run_id,s.one)))
    ORDER BY r.begun_at DESC LIMIT 1
$$;
REVOKE ALL ON FUNCTION north_star_internal.ready_set_now(uuid,text) FROM PUBLIC;

-- The rights a plan names, of every act in it and of every act it takes back.
CREATE FUNCTION north_star_internal.ready_set_plan_needs(plan jsonb) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT coalesce(jsonb_agg(DISTINCT jsonb_build_object('p',x.one->'p','r',x.one->'r')),'[]')
    FROM jsonb_array_elements(plan) s(one) CROSS JOIN LATERAL (VALUES (s.one),(s.one->'undoes')) x(one) WHERE x.one ? 'p'
$$;
REVOKE ALL ON FUNCTION north_star_internal.ready_set_plan_needs(jsonb) FROM PUBLIC;

CREATE FUNCTION platform.ready_set_read(company uuid,wanted text,needs jsonb) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE tn uuid:=north_star_internal.trusted_tenant_id(); en uuid:=north_star_internal.trusted_environment_id();
  me uuid:=nullif(current_setting('north_star.principal_id',true),'')::uuid;
  missing text[]; passed boolean; v platform.ready_set_versions; r platform.ready_set_runs; BEGIN
  v:=north_star_internal.ready_set_now(company,wanted);
  missing:=north_star_internal.ready_set_missing(company,needs||coalesce(v.needs,'[]'));
  IF missing IS NULL THEN RETURN NULL; END IF;
  passed:=EXISTS (SELECT FROM platform.ready_set_passed p
    WHERE (p.tenant_id,p.environment_id,p.company_id,p.set_id,p.principal_id)=(tn,en,company,wanted,me));
  IF missing<>'{}' THEN RETURN jsonb_build_object('missing',to_jsonb(missing),'begun',v.run_id IS NOT NULL,'passed',passed); END IF;
  SELECT * INTO r FROM platform.ready_set_runs x WHERE (x.tenant_id,x.environment_id,x.run_id)=(tn,en,v.run_id);
  RETURN jsonb_build_object('missing','[]'::jsonb,'begun',v.run_id IS NOT NULL,'passed',passed)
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

-- One person at a time for each set of a company, and every right again, also of what was done before: what both
-- writers begin with. It answers with the run as it is under that lock.
CREATE FUNCTION north_star_internal.ready_set_enter(company uuid,wanted text,needs jsonb) RETURNS platform.ready_set_versions
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE v platform.ready_set_versions; BEGIN
  IF north_star_internal.ready_set_missing(company,needs) IS DISTINCT FROM '{}'::text[] THEN
    RAISE EXCEPTION 'readySet.notAllowed'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('ready_set:'||north_star_internal.trusted_tenant_id()::text
    ||north_star_internal.trusted_environment_id()::text||company::text||wanted,0));
  v:=north_star_internal.ready_set_now(company,wanted);
  IF north_star_internal.ready_set_missing(company,needs||coalesce(v.needs,'[]')) IS DISTINCT FROM '{}'::text[] THEN
    RAISE EXCEPTION 'readySet.notAllowed'; END IF;
  RETURN v; END $$;
REVOKE ALL ON FUNCTION north_star_internal.ready_set_enter(uuid,text,jsonb) FROM PUBLIC;

-- Keeps what was answered so far. `seen`: the revision that was read, 0 when nobody had begun. With `answers` NULL it
-- keeps that this person does not want it, for which one of the rights is enough: it tells nothing. Over a yes of
-- which everything is done it begins anew, beside what was done. Revisions go on counting from run to run, so a page
-- that shows an older run never fits a newer one.
CREATE FUNCTION platform.ready_set_keep(company uuid,wanted text,needs jsonb,seen integer,answers jsonb) RETURNS integer
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE tn uuid:=north_star_internal.trusted_tenant_id(); en uuid:=north_star_internal.trusted_environment_id();
  me uuid:=nullif(current_setting('north_star.principal_id',true),'')::uuid; v platform.ready_set_versions; BEGIN
  IF answers IS NULL THEN
    IF north_star_internal.ready_set_missing(company,needs) IS NULL THEN RAISE EXCEPTION 'readySet.notAllowed'; END IF;
    INSERT INTO platform.ready_set_passed(tenant_id,environment_id,company_id,set_id,principal_id)
      VALUES(tn,en,company,wanted,me) ON CONFLICT DO NOTHING;
    RETURN seen; END IF;
  IF jsonb_typeof(answers)<>'object' OR length(answers::text)>200000 THEN RAISE EXCEPTION 'readySet.tooLong'; END IF;
  v:=north_star_internal.ready_set_enter(company,wanted,needs);
  IF coalesce(v.revision,0)<>seen THEN RAISE EXCEPTION 'readySet.changed'; END IF;
  IF v.state='agreed' AND NOT EXISTS (SELECT FROM jsonb_array_elements(v.plan) s(one)
      WHERE NOT north_star_internal.ready_set_step_done(v.run_id,s.one)) THEN v.run_id:=NULL; END IF;
  IF v.run_id IS NULL THEN
    SELECT coalesce(max(x.revision),0) INTO seen FROM platform.ready_set_runs r
      JOIN platform.ready_set_versions x USING(tenant_id,environment_id,run_id)
      WHERE (r.tenant_id,r.environment_id,r.company_id,r.set_id)=(tn,en,company,wanted);
    v.run_id:=gen_random_uuid();
    INSERT INTO platform.ready_set_runs(tenant_id,environment_id,run_id,company_id,set_id,begun_by)
      VALUES(tn,en,v.run_id,company,wanted,me);
  ELSIF v.state<>'open' THEN RAISE EXCEPTION 'readySet.agreed'; END IF;
  INSERT INTO platform.ready_set_versions(tenant_id,environment_id,run_id,revision,state,answers,needs,principal_id)
    VALUES(tn,en,v.run_id,seen+1,'open',answers,needs,me);
  RETURN seen+1; END $$;

-- `verb`: yes (body: answers, plan, digest), back (plan, digest), step (key), stop (key, said), away (nothing). A yes, a
-- taking back and a putting away answer with the new revision. Every act of a plan names the right it asks.
CREATE FUNCTION platform.ready_set_go(company uuid,wanted text,needs jsonb,seen integer,verb text,body jsonb) RETURNS integer
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE tn uuid:=north_star_internal.trusted_tenant_id(); en uuid:=north_star_internal.trusted_environment_id();
  me uuid:=nullif(current_setting('north_star.principal_id',true),'')::uuid;
  v platform.ready_set_versions; stands jsonb; step jsonb; BEGIN
  IF length(body::text)>4000000 THEN RAISE EXCEPTION 'readySet.tooLong'; END IF;
  v:=north_star_internal.ready_set_enter(company,wanted,needs);
  IF north_star_internal.is_not_a_person(tn,en,me) THEN RAISE EXCEPTION 'readySet.onlyAPerson'; END IF;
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
  IF verb IN ('yes','back') AND EXISTS (SELECT FROM jsonb_array_elements(body->'plan') s(one)
      WHERE s.one ? 'request' AND (coalesce(s.one->>'p','')='' OR coalesce(s.one->>'r','')='')) THEN
    RAISE EXCEPTION 'readySet.changed'; END IF;
  IF verb='yes' THEN
    -- What stands is carried on as it was done, all of it and nothing else; every other step has a key nobody used.
    IF v.state NOT IN ('open','agreed','back') OR (SELECT count(*) FROM jsonb_array_elements(body->'plan') p(one)
          WHERE north_star_internal.ready_set_step_done(v.run_id,p.one))<>jsonb_array_length(stands)
        OR EXISTS (SELECT FROM jsonb_array_elements(stands) s(one)
          WHERE NOT EXISTS (SELECT FROM jsonb_array_elements(body->'plan') p(one) WHERE p.one=s.one)) THEN
      RAISE EXCEPTION 'readySet.changed'; END IF;
    INSERT INTO platform.ready_set_versions(tenant_id,environment_id,run_id,revision,state,answers,needs,plan,digest,principal_id)
      VALUES(tn,en,v.run_id,seen+1,'agreed',body->'answers',needs||north_star_internal.ready_set_plan_needs(body->'plan'),body->'plan',body->>'digest',me);
    RETURN seen+1; END IF;
  IF verb='back' THEN
    -- Each thing that stands once, with how it goes or why it stays; the program says in which order.
    IF v.state NOT IN ('agreed','back') OR jsonb_array_length(stands)=0
        OR jsonb_array_length(body->'plan')<>jsonb_array_length(stands)
        OR EXISTS (SELECT FROM jsonb_array_elements(stands) s(one)
          WHERE NOT EXISTS (SELECT FROM jsonb_array_elements(body->'plan') p(one) WHERE p.one->'undoes'=s.one)) THEN RAISE EXCEPTION 'readySet.changed'; END IF;
    INSERT INTO platform.ready_set_versions(tenant_id,environment_id,run_id,revision,state,answers,needs,plan,digest,principal_id)
      VALUES(tn,en,v.run_id,seen+1,'back',v.answers,needs||v.needs||north_star_internal.ready_set_plan_needs(body->'plan'),body->'plan',body->>'digest',me);
    RETURN seen+1; END IF;
  IF verb='away' THEN
    -- Only where nothing stands. A step that is under way holds the lock of this set, so it is seen here as done.
    IF v.state NOT IN ('open','agreed') OR jsonb_array_length(stands)<>0 THEN RAISE EXCEPTION 'readySet.changed'; END IF;
    INSERT INTO platform.ready_set_versions(tenant_id,environment_id,run_id,revision,state,answers,needs,principal_id)
      VALUES(tn,en,v.run_id,seen+1,'away',v.answers,needs||v.needs,me);
    RETURN seen+1; END IF;
  RAISE EXCEPTION 'readySet.changed'; END $$;
REVOKE ALL ON FUNCTION platform.ready_set_read(uuid,text,jsonb),platform.ready_set_keep(uuid,text,jsonb,integer,jsonb),
  platform.ready_set_go(uuid,text,jsonb,integer,text,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.ready_set_read(uuid,text,jsonb),platform.ready_set_keep(uuid,text,jsonb,integer,jsonb),
  platform.ready_set_go(uuid,text,jsonb,integer,text,jsonb) TO north_star_runtime;

-- Whether the books of a company use an account by now: 'entry' when a line of an entry stands on it, 'setting' when
-- anything else of the books names it (the account map, stock accounts, a bank statement, an asset), NULL when nothing
-- does. Uses are found by the foreign keys to the account, with the columns each key itself has, so a new table that
-- names one by a key counts from its first day. Three settings name it inside JSON, without a key, and are asked here by
-- name: a journal that repeats, by the account's number, a chosen cost way, by its ID, and what the live design says of
-- matching with the bank (0427), by its number. A fourth needs a line here;
-- `ready-set-back.test.ts` lists every column that could be one.
-- It is asked with the row of the account locked. A posting, the account map and the stock accounts lock that row too
-- and wait. The accounts of assets, the cost ways and the repeating journal only read that it is active: saved in the
-- same moment, one of them can still name an account that is off a moment later, and is refused by name when it books.
-- It answers whoever may set up these accounts, and no amount.
CREATE FUNCTION platform.ledger_account_used(company uuid,code text) RETURNS text
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE tn uuid:=north_star_internal.trusted_tenant_id(); en uuid:=north_star_internal.trusted_environment_id();
  one platform.ledger_accounts; books platform.ledger_companies; place record; used boolean; BEGIN
  IF NOT coalesce(north_star_internal.ledger_may(company,'northstar.ledger:permission.books_configure',
      'northstar.ledger:capability.books'),false) THEN RAISE EXCEPTION 'ledger.unavailable'; END IF;
  SELECT a.* INTO one FROM platform.ledger_accounts a
    WHERE (a.tenant_id,a.environment_id,a.company_id,a.account_code)=(tn,en,company,code) FOR UPDATE;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF EXISTS (SELECT FROM platform.ledger_lines l
      WHERE (l.tenant_id,l.environment_id,l.company_id,l.account_id)=(tn,en,company,one.account_id)) THEN RETURN 'entry'; END IF;
  FOR place IN SELECT c.conrelid::regclass AS relation,(SELECT string_agg(format('x.%I=($1).%I',own.attname,its.attname),' AND ' ORDER BY k.n)
        FROM unnest(c.conkey,c.confkey) WITH ORDINALITY k(own,its,n)
          JOIN pg_attribute own ON own.attrelid=c.conrelid AND own.attnum=k.own
          JOIN pg_attribute its ON its.attrelid=c.confrelid AND its.attnum=k.its) AS same
      FROM pg_constraint c WHERE c.contype='f' AND c.confrelid='platform.ledger_accounts'::regclass ORDER BY c.conname LOOP
    EXECUTE format('SELECT EXISTS (SELECT FROM %s x WHERE %s)',place.relation,place.same) INTO used USING one;
    IF used THEN RETURN 'setting'; END IF; END LOOP;
  SELECT * INTO books FROM platform.ledger_companies c WHERE (c.tenant_id,c.environment_id,c.company_id)=(tn,en,company);
  -- A journal that repeats: while a month it speaks for has no draft yet and is not closed. A later version takes over
  -- from its first month on, and a stop is one without a journal.
  IF EXISTS (SELECT FROM platform.ledger_journal_repeats r
      CROSS JOIN LATERAL generate_series(r.from_month::timestamp,least(r.until_month,(SELECT min(n.from_month)-1 FROM platform.ledger_journal_repeats n
        WHERE (n.tenant_id,n.environment_id,n.repeat_id)=(r.tenant_id,r.environment_id,r.repeat_id) AND n.version>r.version))::timestamp,'1 month') m
      WHERE (r.tenant_id,r.environment_id,r.company_id)=(tn,en,company)
        AND EXISTS (SELECT FROM jsonb_array_elements(r.journal->'lines') l WHERE l->>'account'=code)
        AND north_star_internal.ledger_repeat_day(m::date,r.day_of_month)>coalesce(books.closed_through,'-infinity')
        AND NOT EXISTS (SELECT FROM platform.ledger_journal_repeat_drafts d
          WHERE (d.tenant_id,d.environment_id,d.repeat_id,d.month)=(r.tenant_id,r.environment_id,r.repeat_id,m::date))) THEN RETURN 'setting'; END IF;
  -- A chosen cost way: while a day it speaks for is not closed. The next choice takes over from its own day on.
  IF EXISTS (SELECT FROM platform.cost_ways w WHERE (w.tenant_id,w.environment_id,w.company_id)=(tn,en,company)
      AND EXISTS (SELECT FROM jsonb_array_elements(w.lines) l WHERE one.account_id::text IN (l->>'account',l->>'waits'))
      AND NOT EXISTS (SELECT FROM platform.cost_ways n WHERE (n.tenant_id,n.environment_id,n.company_id,n.entity_id)=(tn,en,company,w.entity_id)
        AND n.version>w.version AND n.from_day<=greatest(w.from_day,coalesce(books.closed_through+1,'-infinity')))) THEN RETURN 'setting'; END IF;
  -- What the live design says of matching with the bank: the account it is about, and the one a difference is booked on.
  -- It is said for every company that has an account of that number.
  IF EXISTS (SELECT FROM platform.active_release_pointers p CROSS JOIN LATERAL jsonb_array_elements(coalesce(
        north_star_internal.ledger_release_projection(p.release_id,'northstar.compiler:projection-family.query-catalog')->'amountMatching','[]')) m
      WHERE (p.tenant_id,p.environment_id)=(tn,en) AND code IN (m->>'account',m#>>'{difference,account}')) THEN RETURN 'setting'; END IF;
  RETURN NULL; END $$;
REVOKE ALL ON FUNCTION platform.ledger_account_used(uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.ledger_account_used(uuid,text) TO north_star_runtime;

-- The first day of the books may move, or be taken off, while nothing stands but opening entries and their exact
-- opposites, with every day at nothing for each account and currency, no paper that was carried in standing, nothing
-- closed and no statement of a bank begun. The papers are asked by themselves, because two of them can come to nothing
-- together: one that is voided without a first day would leave its opening in the books. Before, any entry at all kept
-- the day. Once stock is kept in the books it is never taken off, and once stock has moved it does not move either.
-- All of it is asked under the row of the company, which every writer of an entry and every carry-in holds. A bank
-- statement does not (0199): one begun in the same moment is not seen here. Nothing is booked by it, and it can be
-- discarded.
CREATE OR REPLACE FUNCTION north_star_internal.ledger_set_books_start(company uuid, day date) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  books platform.ledger_companies; stocked boolean; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  SELECT * INTO books FROM platform.ledger_companies WHERE (tenant_id, environment_id, company_id) = (t, e, company) FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ledger.companyUnavailable'; END IF;
  IF EXISTS (SELECT FROM platform.ledger_entries x LEFT JOIN platform.ledger_entries o
        ON (o.tenant_id, o.environment_id, o.entry_id) = (x.tenant_id, x.environment_id, x.reverses_entry_id)
      WHERE (x.tenant_id, x.environment_id, x.company_id) = (t, e, company) AND coalesce(o.entry_kind, x.entry_kind) <> 'opening')
    OR EXISTS (SELECT FROM platform.ledger_lines l JOIN platform.ledger_entries x USING (tenant_id, environment_id, entry_id)
      WHERE (l.tenant_id, l.environment_id, l.company_id) = (t, e, company)
      GROUP BY x.accounting_date, l.account_id, l.currency_code
      HAVING sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END) <> 0)
    OR EXISTS (SELECT FROM platform.open_item_carry_ins i
      WHERE (i.tenant_id, i.environment_id, i.company_id) = (t, e, company) AND i.released_at IS NULL)
    THEN RAISE EXCEPTION 'ledger.booksStartLocked'; END IF;
  IF books.books_start IS NOT NULL AND day IS DISTINCT FROM books.books_start THEN
    IF books.closed_through IS NOT NULL OR EXISTS (SELECT FROM platform.bank_reconciliations b
        WHERE (b.tenant_id, b.environment_id, b.company_id) = (t, e, company) AND b.state <> 'discarded') THEN
      RAISE EXCEPTION 'ledger.booksStartUsed'; END IF;
    stocked := EXISTS (SELECT FROM platform.stock_accounting_companies c WHERE (c.tenant_id, c.environment_id, c.company_id) = (t, e, company));
    IF stocked AND (day IS NULL OR EXISTS (SELECT FROM platform.inventory_movement_facts m
        WHERE (m.tenant_id, m.environment_id, m.company_id) = (t, e, company))) THEN
      RAISE EXCEPTION 'ledger.booksStartStock'; END IF; END IF;
  UPDATE platform.ledger_companies SET books_start = day
    WHERE (tenant_id, environment_id, company_id) = (t, e, company); END $$;

-- 0074's text whole; one line differs: a day that is said as nothing takes the first day off.
CREATE OR REPLACE FUNCTION platform.ledger_apply_books_start(grant_key uuid, released uuid, expected_fence bigint,
  operation text, request_key uuid, channel text, policy_version text, input jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE tenant uuid := north_star_internal.trusted_tenant_id(); environment uuid := north_star_internal.trusted_environment_id();
  args jsonb := input->'arguments'; company uuid; day date; prior date; invocation uuid; locked text; stored bigint; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  IF jsonb_typeof(input) IS DISTINCT FROM 'object' OR input - 'recordId' - 'expectedRevision' - 'arguments' <> '{}'
     OR coalesce(input->>'recordId', '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     OR jsonb_typeof(input->'expectedRevision') IS DISTINCT FROM 'number'
     OR (input->>'expectedRevision') !~ '^[1-9][0-9]{0,17}$'
     OR jsonb_typeof(args) IS DISTINCT FROM 'object' OR args - 'date' - 'expectedPrior' <> '{}'
     OR coalesce(jsonb_typeof(args->'expectedPrior'), 'null') NOT IN ('null', 'string') THEN
    RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  company := (input->>'recordId')::uuid;
  day := north_star_internal.ledger_civil_date(args->>'date');
  -- Said as nothing, and not merely left out or misspelt: the first day is taken off.
  IF day IS NULL AND (args->'date') IS DISTINCT FROM 'null'::jsonb THEN RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  invocation := north_star_internal.ledger_consume_grant(grant_key, 'northstar.ledger:capability.ledger_books_start',
    released, expected_fence, operation, request_key, input, channel);
  SELECT a.policy_epoch, a.revision INTO locked, stored
    FROM north_star_internal.ledger_operation_access(company, released, expected_fence, true) a;
  IF policy_version IS DISTINCT FROM 'northstar.current-policy/' || locked THEN
    RAISE EXCEPTION 'ledger.stalePolicy'; END IF;
  IF stored IS DISTINCT FROM (input->>'expectedRevision')::bigint THEN
    RAISE EXCEPTION 'ledger.staleRevision'; END IF;
  PERFORM north_star_internal.ledger_provision_company(company);
  -- Lock 3, FOR UPDATE: the books-start setter takes the same row again.
  SELECT c.books_start INTO prior FROM platform.ledger_companies c
    WHERE (c.tenant_id, c.environment_id, c.company_id) = (tenant, environment, company) FOR UPDATE;
  IF to_char(prior, 'YYYY-MM-DD') IS DISTINCT FROM nullif(args->>'expectedPrior', '') THEN
    RAISE EXCEPTION 'ledger.priorChanged'; END IF;
  PERFORM north_star_internal.ledger_set_books_start(company, day);
  RETURN jsonb_build_object('invocationId', invocation, 'policyVersion', 'northstar.current-policy/' || locked,
    'revision', stored, 'changes', jsonb_build_array(jsonb_build_object('fact', 'booksStart',
      'old', to_char(prior, 'YYYY-MM-DD'), 'new', to_char(day, 'YYYY-MM-DD')))); END $$;

-- 0296's text whole; one condition differs: an account can be switched off after the first day was taken off, so that the
-- day goes first and the company can issue without books from that moment on. Nothing else is open without a first day.
CREATE OR REPLACE FUNCTION platform.ledger_apply_account_put(grant_key uuid, released uuid, expected_fence bigint,
  operation text, request_key uuid, channel text, policy_version text, input jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE tenant uuid := north_star_internal.trusted_tenant_id(); environment uuid := north_star_internal.trusted_environment_id();
  args jsonb := input->'arguments'; company uuid; invocation uuid; put_epoch text; put_revision bigint; kind_id text;
  was platform.ledger_accounts; put_row platform.ledger_accounts; account uuid;
  component text := nullif(args->>'taxId', ''); tax_role text; prior_tax platform.ledger_accounts; map_version bigint;
  tax_facts jsonb := '[]'; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  IF jsonb_typeof(input) IS DISTINCT FROM 'object' OR input - 'recordId' - 'expectedRevision' - 'arguments' <> '{}'
     OR coalesce(input->>'recordId', '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     OR jsonb_typeof(input->'expectedRevision') IS DISTINCT FROM 'number'
     OR (input->>'expectedRevision') !~ '^[1-9][0-9]{0,17}$'
     OR jsonb_typeof(args) IS DISTINCT FROM 'object'
     OR args - 'code' - 'kind' - 'label' - 'active' - 'expectedLabel' - 'expectedActive'
          - 'taxId' - 'taxUse' - 'expectedTaxAccount' <> '{}'
     OR jsonb_typeof(args->'code') IS DISTINCT FROM 'string' OR btrim(args->>'code') <> args->>'code'
     OR args->>'code' = '' OR length(args->>'code') > 32
     OR jsonb_typeof(args->'kind') IS DISTINCT FROM 'string' OR args->>'kind' !~ '^[a-z][a-z_]*$'
     OR jsonb_typeof(args->'label') IS DISTINCT FROM 'string' OR btrim(args->>'label') = ''
     OR length(args->>'label') > 200
     OR coalesce(args->>'active', '') NOT IN ('yes', 'no')
     OR coalesce(jsonb_typeof(args->'expectedLabel'), 'null') NOT IN ('null', 'string')
     OR coalesce(jsonb_typeof(args->'expectedActive'), 'null') NOT IN ('null', 'string')
     OR coalesce(jsonb_typeof(args->'taxId'), 'null') NOT IN ('null', 'string')
     OR coalesce(jsonb_typeof(args->'expectedTaxAccount'), 'null') NOT IN ('null', 'string')
     OR (component IS NOT NULL AND coalesce(args->>'taxUse', '') NOT IN ('collected', 'paid'))
     OR (component IS NULL AND coalesce(args->>'taxUse', '') || coalesce(args->>'expectedTaxAccount', '') <> '') THEN
    RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  company := (input->>'recordId')::uuid;
  kind_id := 'northstar.ledger:role.' || (args->>'kind');
  invocation := north_star_internal.ledger_consume_grant(grant_key, 'northstar.ledger:capability.ledger_account_put',
    released, expected_fence, operation, request_key, input, channel);
  SELECT put_access.policy_epoch, put_access.revision INTO put_epoch, put_revision
    FROM north_star_internal.ledger_operation_access(company, released, expected_fence, true) put_access;
  IF policy_version IS DISTINCT FROM 'northstar.current-policy/' || put_epoch THEN
    RAISE EXCEPTION 'ledger.stalePolicy'; END IF;
  IF put_revision IS DISTINCT FROM (input->>'expectedRevision')::bigint THEN
    RAISE EXCEPTION 'ledger.staleRevision'; END IF;
  -- Lock 3, FOR SHARE: the books must have started, except to switch an account off.
  PERFORM FROM platform.ledger_companies c
    WHERE (c.tenant_id, c.environment_id, c.company_id) = (tenant, environment, company)
      AND (c.books_start IS NOT NULL OR args->>'active' = 'no' AND args->>'expectedActive' = 'yes')
    FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ledger.booksNotStarted'; END IF;
  -- The account of one tax (SALES-TAX-T1): the map before the account, the
  -- order ledger_apply_map_put and every Issue take them in.
  IF component IS NOT NULL THEN
    tax_role := CASE args->>'taxUse' WHEN 'collected' THEN 'northstar.ledger:role.tax_payable'
      ELSE 'northstar.ledger:role.tax_recoverable' END;
    IF kind_id <> tax_role THEN RAISE EXCEPTION 'ledger.taxAccountKind'; END IF;
    IF args->>'active' <> 'yes' THEN RAISE EXCEPTION 'ledger.taxAccountInactive'; END IF;
    IF NOT EXISTS (SELECT FROM platform.tax_components c
        WHERE (c.tenant_id, c.environment_id, c.component_id) = (tenant, environment, component)) THEN
      RAISE EXCEPTION 'ledger.taxUnknown'; END IF;
    SELECT m.version INTO map_version FROM platform.ledger_account_maps m
      WHERE (m.tenant_id, m.environment_id, m.company_id) = (tenant, environment, company) FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'ledger.companyUnavailable'; END IF;
    SELECT a.* INTO prior_tax FROM platform.ledger_account_bindings b
      JOIN platform.ledger_accounts a USING (tenant_id, environment_id, company_id, account_id)
      WHERE (b.tenant_id, b.environment_id, b.company_id, b.role_id, b.qualifier)
          = (tenant, environment, company, tax_role, component) AND b.currency_code IS NULL;
    IF prior_tax.account_code IS DISTINCT FROM nullif(args->>'expectedTaxAccount', '') THEN
      RAISE EXCEPTION 'ledger.taxAccountChanged'; END IF; END IF;
  SELECT * INTO was FROM platform.ledger_accounts a
    WHERE (a.tenant_id, a.environment_id, a.company_id, a.account_code) = (tenant, environment, company, args->>'code')
    FOR UPDATE;
  IF (was.label, CASE WHEN was.active THEN 'yes' WHEN NOT was.active THEN 'no' END)
       IS DISTINCT FROM (nullif(args->>'expectedLabel', ''), nullif(args->>'expectedActive', '')) THEN
    RAISE EXCEPTION 'ledger.priorChanged'; END IF;
  IF NOT EXISTS (SELECT FROM platform.ledger_core_roles r WHERE r.role_id = kind_id) THEN
    RAISE EXCEPTION 'ledger.unknownAccountKind'; END IF;
  account := coalesce(was.account_id, gen_random_uuid()); BEGIN
    PERFORM north_star_internal.ledger_put_account(company, account, args->>'code', kind_id, args->>'label',
      args->>'active' = 'yes');
  EXCEPTION WHEN unique_violation THEN RAISE EXCEPTION 'ledger.priorChanged'; END;
  -- The facts as stored, read under the row lock this transaction now holds.
  SELECT * INTO put_row FROM platform.ledger_accounts a
    WHERE (a.tenant_id, a.environment_id, a.company_id, a.account_id) = (tenant, environment, company, account);
  IF component IS NOT NULL THEN
    INSERT INTO platform.ledger_account_bindings(tenant_id, environment_id, company_id, role_id, qualifier, currency_code, account_id)
      VALUES (tenant, environment, company, tax_role, component, NULL, account)
      ON CONFLICT (tenant_id, environment_id, company_id, role_id, qualifier, currency_code)
      DO UPDATE SET account_id = EXCLUDED.account_id;
    UPDATE platform.ledger_account_maps m SET version = map_version + 1
      WHERE (m.tenant_id, m.environment_id, m.company_id) = (tenant, environment, company);
    INSERT INTO platform.ledger_account_map_receipts
      VALUES (tenant, environment, company, map_version + 1, grant_key, tax_role, component, NULL, prior_tax.account_id, account);
    tax_facts := jsonb_build_array(jsonb_build_object('fact', 'taxAccount',
      'old', prior_tax.account_code, 'new', put_row.account_code)); END IF;
  RETURN jsonb_build_object('invocationId', invocation, 'policyVersion', 'northstar.current-policy/' || put_epoch,
    'revision', put_revision, 'changes', jsonb_build_array(
      jsonb_build_object('fact', 'accountId', 'old', was.account_id::text, 'new', put_row.account_id::text),
      jsonb_build_object('fact', 'accountCode', 'old', was.account_code, 'new', put_row.account_code),
      jsonb_build_object('fact', 'accountKind', 'old', was.kind_role_id, 'new', put_row.kind_role_id),
      jsonb_build_object('fact', 'accountLabel', 'old', was.label, 'new', put_row.label),
      jsonb_build_object('fact', 'accountActive',
        'old', CASE WHEN was.active THEN 'yes' WHEN NOT was.active THEN 'no' END,
        'new', CASE WHEN put_row.active THEN 'yes' ELSE 'no' END)) || tax_facts); END $$;

-- What a company that begins its books can begin with, for the lists of the engines (`books-start-source.ts`).
-- The accounts this program publishes, of the newest version, for each place that has rows of its own and for its country
-- alone. They are the same for everybody and say nothing of any company; a signed-in person reads them.
CREATE FUNCTION north_star_internal.published_start_rows() RETURNS TABLE (code text, kind text, label text, place text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  WITH newest AS (SELECT s.* FROM platform.ledger_chart_starter_accounts s WHERE s.starter_version=
      (SELECT max(o.starter_version) FROM platform.ledger_chart_starter_accounts o WHERE o.starter_id=s.starter_id))
  SELECT n.account_code,substr(n.kind_role_id,length('northstar.ledger:role.')+1),n.default_label,p.place
    FROM (SELECT DISTINCT o.jurisdiction AS place FROM newest o) p
      JOIN newest n ON n.jurisdiction IN (p.place,split_part(p.place,'-',1))
    WHERE north_star_internal.trusted_tenant_id() IS NOT NULL AND nullif(current_setting('north_star.principal_id',true),'') IS NOT NULL
$$;
-- How the books of a company stand before they begin: the first day, and each paper it issued while it had none, by its
-- type and record, unless it was brought into the books since. No amount and no name. It answers whoever may set up these books, and nobody else.
CREATE FUNCTION north_star_internal.ledger_start_stands(company uuid) RETURNS TABLE (what text, first_day date, entity text, record uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT x.* FROM (
      SELECT 'begun',c.books_start,NULL::text,NULL::uuid FROM platform.ledger_companies c
        WHERE (c.tenant_id,c.environment_id,c.company_id)=(north_star_internal.trusted_tenant_id(),
          north_star_internal.trusted_environment_id(),company) AND c.books_start IS NOT NULL
      UNION ALL SELECT 'issued',NULL,d.entity_id,d.record_id FROM platform.open_item_post_dispositions d
        WHERE (d.tenant_id,d.environment_id,d.company_id)=(north_star_internal.trusted_tenant_id(),
          north_star_internal.trusted_environment_id(),company) AND d.reason_code='openItem.issue' AND d.not_posted='booksNotStarted'
          AND NOT EXISTS (SELECT FROM platform.open_item_post_dispositions v WHERE (v.tenant_id,v.environment_id,v.company_id,v.entity_id,v.record_id)=
            (d.tenant_id,d.environment_id,d.company_id,d.entity_id,d.record_id) AND v.reason_code='openItem.void')
          AND NOT EXISTS (SELECT FROM platform.open_item_carry_ins i WHERE (i.tenant_id,i.environment_id,i.company_id,i.entity_id,i.record_id)=
            (d.tenant_id,d.environment_id,d.company_id,d.entity_id,d.record_id) AND i.released_at IS NULL)) x
    WHERE coalesce(north_star_internal.ledger_may(company,'northstar.ledger:permission.books_configure','northstar.ledger:capability.books'),false)
$$;
REVOKE ALL ON FUNCTION north_star_internal.published_start_rows(),north_star_internal.ledger_start_stands(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION north_star_internal.published_start_rows(),north_star_internal.ledger_start_stands(uuid) TO north_star_module_runtime;
