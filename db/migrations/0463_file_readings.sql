-- BILL-IN-1, slice B: a workflow reads a paper of its email.
--
-- 1. platform.file_readings: one row for each call of a run that reads a paper:
--    which bytes, into which record type, what the reader answered, and once what
--    became of it. Nobody may touch it directly.
-- 2. platform.file_reading_begin: may the reader be asked now? The same bytes for
--    the same question are asked ONCE in a company: a later run is given the
--    answer that is there. Else one question is reserved against the assistant's
--    monthly limit (0279), under 0279's own lock, and within what was APPROVED
--    with the workflow: so many papers a day, and a share of that limit. What is
--    over it waits, with the reason in its row; nothing is lost.
-- 3. platform.file_reading_answered: the answer, once, and what it did cost. No
--    answer frees the row for another try, after a pause that grows from ten
--    seconds to six hours; the row says that it waits. After ten tries, some
--    fifteen hours, it is given up.
-- 4. platform.file_reading_settle: what became of it, once. Of a draft that was
--    made it is written in the transaction of that draft: both stand, or neither.
--
-- 5. north_star_internal.file_readings_read: slice C, the list of what was read.
--    All of a row for who reads the mailbox its email came to. Of one that made
--    a record or found one, everybody else is told that much, without a word of
--    the paper, and the list shows it only to who may open that record.
-- 6. The words of a paper do not stay for ever: they go with the words of its
--    email, at once, and after a year (platform.file_readings_blank, for the
--    login that runs workflows). That it was read, when, and what became of it stays,
--    and so do how many places there were to look at and our own fixed sentences
--    about them (another account, a strange address): they repeat no word of it.
--
-- They are for a run that is under way, its own call, and its own robot or the
-- person whose start it is. The purpose 'paper' joins the three of 0279. No role,
-- right or login is new. EXECUTE goes to north_star_runtime, 5 to
-- north_star_module_runtime, 6 to north_star_workflow_worker.

ALTER TABLE platform.assistant_spending_calls DROP CONSTRAINT assistant_spending_calls_purpose_check,
  ADD CONSTRAINT assistant_spending_calls_purpose_check CHECK (purpose IN ('newRecord', 'change', 'chat', 'paper'));

CREATE TABLE platform.file_readings (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  reading_id uuid NOT NULL DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL,
  workflow_id text NOT NULL,
  run_id uuid NOT NULL,
  effect_id uuid NOT NULL,
  message_id uuid NOT NULL,
  record_type text NOT NULL,
  -- SHA-256 of the bytes, and of the question they were asked with.
  digest text NOT NULL CHECK (digest ~ '^[0-9a-f]{64}$'),
  question text NOT NULL CHECK (question ~ '^[0-9a-f]{64}$'),
  file_name text NOT NULL CHECK (length(file_name) <= 300),
  content_type text NOT NULL,
  began_at timestamptz NOT NULL,
  asked_at timestamptz,
  tries integer NOT NULL DEFAULT 0 CHECK (tries BETWEEN 0 AND 10),
  -- The reader gave no answer: not before this moment is it asked again.
  again_at timestamptz,
  call_id uuid,
  waits text CHECK (waits IN ('dayFull', 'limitReached', 'noLimit', 'readerAway')),
  answer text CHECK (octet_length(answer) <= 4194304),
  answered_at timestamptz,
  outcome text CHECK (outcome IN ('made', 'there', 'refused')),
  reason text CHECK (length(reason) <= 2000),
  record_id uuid,
  marks jsonb CHECK (marks IS NULL OR (jsonb_typeof(marks) = 'array' AND octet_length(marks::text) <= 1048576)),
  -- How many marks there were; it stays when words of them go.
  to_look_at integer NOT NULL DEFAULT 0 CHECK (to_look_at >= 0),
  settled_at timestamptz,
  blanked_at timestamptz,
  PRIMARY KEY (tenant_id, environment_id, reading_id),
  UNIQUE (tenant_id, environment_id, run_id, effect_id),
  FOREIGN KEY (tenant_id, environment_id) REFERENCES platform.environments (tenant_id, id),
  CHECK (blanked_at IS NOT NULL OR (answer IS NULL) = (answered_at IS NULL)),
  CHECK (blanked_at IS NULL OR (num_nonnulls(answer, reason) = 0 AND file_name = '')),
  CHECK ((outcome IS NULL) = (settled_at IS NULL)),
  CHECK (outcome IS NOT NULL OR (reason IS NULL AND record_id IS NULL AND marks IS NULL)),
  CHECK (outcome <> 'made' OR record_id IS NOT NULL),
  CHECK (outcome <> 'refused' OR (record_id IS NULL AND (reason IS NOT NULL OR blanked_at IS NOT NULL)))
);
CREATE INDEX file_readings_same ON platform.file_readings (tenant_id, environment_id, company_id, record_type, digest, question);
CREATE INDEX file_readings_day ON platform.file_readings (tenant_id, environment_id, company_id, workflow_id, record_type, asked_at);
CREATE INDEX file_readings_email ON platform.file_readings (tenant_id, environment_id, message_id);
CREATE INDEX file_readings_kept_until ON platform.file_readings (tenant_id, environment_id, began_at) WHERE blanked_at IS NULL;
ALTER TABLE platform.file_readings ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.file_readings FORCE ROW LEVEL SECURITY;
REVOKE ALL ON platform.file_readings FROM PUBLIC;

-- A mark that says nothing of the paper: one of our own sentences, about no line,
-- no column and no figure.
CREATE FUNCTION north_star_internal.paper_mark_fixed(one jsonb) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT num_nonnulls(one->>'kind', one->>'line', one->>'column', one->>'quotes') = 0 $$;
-- What stays of the marks of a paper when its words go.
CREATE FUNCTION north_star_internal.paper_marks_left(marks jsonb) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE WHEN marks IS NOT NULL THEN (SELECT coalesce(jsonb_agg(one ORDER BY at) FILTER (WHERE north_star_internal.paper_mark_fixed(one)), '[]'::jsonb)
    FROM jsonb_array_elements(marks) WITH ORDINALITY every(one, at)) END $$;

-- What was read is kept as it was; an answer and an outcome are written once.
-- Its words may only be taken away, whole.
CREATE FUNCTION north_star_internal.file_readings_kept() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF TG_OP = 'UPDATE' AND OLD.blanked_at IS NULL AND NEW.blanked_at IS NOT NULL
    AND to_jsonb(NEW) - ARRAY['blanked_at','file_name','answer','reason','marks'] = to_jsonb(OLD) - ARRAY['blanked_at','file_name','answer','reason','marks']
    AND NEW.marks IS NOT DISTINCT FROM north_star_internal.paper_marks_left(OLD.marks) THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND OLD.outcome IS NULL AND num_nonnulls(OLD.blanked_at, NEW.blanked_at) = 0
    AND (NEW.tenant_id, NEW.environment_id, NEW.reading_id, NEW.company_id, NEW.workflow_id, NEW.run_id, NEW.effect_id, NEW.message_id,
         NEW.record_type, NEW.digest, NEW.question, NEW.file_name, NEW.content_type, NEW.began_at)
      = (OLD.tenant_id, OLD.environment_id, OLD.reading_id, OLD.company_id, OLD.workflow_id, OLD.run_id, OLD.effect_id, OLD.message_id,
         OLD.record_type, OLD.digest, OLD.question, OLD.file_name, OLD.content_type, OLD.began_at)
    AND (OLD.answer IS NULL OR NEW.answer IS NOT DISTINCT FROM OLD.answer) THEN RETURN NEW; END IF;
  RAISE EXCEPTION 'paper.kept'; END $$;
CREATE TRIGGER file_readings_kept BEFORE UPDATE OR DELETE ON platform.file_readings
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.file_readings_kept();
CREATE TRIGGER file_readings_no_truncate BEFORE TRUNCATE ON platform.file_readings
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.file_readings_kept();

-- The run of this call as it stands now, for its own robot or whose start it is:
-- its company, its email and what was approved for this type. Null: it is not.
CREATE FUNCTION north_star_internal.paper_call(run uuid, effect uuid, typ text) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT jsonb_build_object('company', i.legal_entity_id, 'message', i.mail_id, 'workflow', r.workflow_id, 'fill', fill)
    FROM platform.workflow_runs r
    JOIN platform.workflow_instances i USING (tenant_id, environment_id, instance_id)
    JOIN platform.workflow_effect_outbox e USING (tenant_id, environment_id, run_id)
    JOIN platform.workflow_definitions d ON (d.tenant_id, d.environment_id, d.release_id, d.workflow_id)
      = (r.tenant_id, r.environment_id, r.release_id, r.workflow_id)
    CROSS JOIN LATERAL jsonb_array_elements(coalesce(d.grants->'papers', '[]'::jsonb)) fill
   WHERE (r.tenant_id, r.environment_id, r.run_id) = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), run)
     AND r.status = 'RUNNABLE' AND e.idempotency_key = effect AND i.mail_id IS NOT NULL AND fill->>'recordTypeId' = typ
     AND nullif(current_setting('north_star.principal_id', true), '')::uuid IN (d.automation_principal_id, i.trigger_principal_id) $$;

CREATE FUNCTION platform.file_reading_begin(run uuid, effect uuid, typ text, hash text, asked text, name text, mime text, model text, most bigint)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  actor uuid := nullif(current_setting('north_star.principal_id', true), '')::uuid;
  c jsonb; own platform.file_readings; same platform.file_readings; allowed bigint; used bigint; papers bigint; counted date; why text; made uuid;
  moment timestamptz; BEGIN
  IF current_setting('transaction_isolation') <> 'read committed' THEN RAISE EXCEPTION 'paper.isolation'; END IF;
  -- 0279's lock: the sums below see every question that was reserved before.
  PERFORM pg_advisory_xact_lock(hashtextextended('northstar.assistant-spending:' || t::text || ':' || e::text, 0));
  moment := clock_timestamp();
  c := north_star_internal.paper_call(run, effect, typ);
  IF c IS NULL OR most IS NULL OR most <= 0 THEN RAISE EXCEPTION 'paper.unavailable'; END IF;
  INSERT INTO platform.file_readings (tenant_id, environment_id, company_id, workflow_id, run_id, effect_id, message_id, record_type, digest, question,
      file_name, content_type, began_at)
    VALUES (t, e, (c->>'company')::uuid, c->>'workflow', run, effect, (c->>'message')::uuid, typ, hash, asked, left(name, 300), mime, moment)
    ON CONFLICT (tenant_id, environment_id, run_id, effect_id) DO NOTHING;
  SELECT * INTO STRICT own FROM platform.file_readings f WHERE (f.tenant_id, f.environment_id, f.run_id, f.effect_id) = (t, e, run, effect) FOR UPDATE;
  IF own.blanked_at IS NOT NULL OR (own.record_type, own.digest) IS DISTINCT FROM (typ, hash) THEN RAISE EXCEPTION 'paper.unavailable'; END IF;
  IF own.outcome IS NOT NULL THEN RETURN jsonb_build_object('state', 'settled', 'outcome', own.outcome, 'recordId', own.record_id, 'reason', own.reason, 'doubts', own.to_look_at); END IF;
  IF own.answer IS NOT NULL THEN RETURN jsonb_build_object('state', 'answered', 'answer', own.answer); END IF;
  -- The same bytes, asked the same: the answer that is there, or the one that is on its way.
  SELECT * INTO same FROM platform.file_readings f
    WHERE (f.tenant_id, f.environment_id, f.company_id, f.record_type, f.digest, f.question) = (t, e, own.company_id, typ, hash, own.question)
      AND f.reading_id <> own.reading_id AND (f.answer IS NOT NULL OR f.asked_at > moment - interval '5 minutes')
    ORDER BY f.answer IS NULL, f.answered_at LIMIT 1;
  IF same.answer IS NOT NULL THEN
    UPDATE platform.file_readings f SET answer = same.answer, answered_at = moment, waits = NULL WHERE (f.tenant_id, f.environment_id, f.reading_id) = (t, e, own.reading_id);
    RETURN jsonb_build_object('state', 'answered', 'answer', same.answer); END IF;
  IF FOUND OR own.asked_at > moment - interval '5 minutes' THEN RETURN jsonb_build_object('state', 'asked'); END IF;
  IF own.again_at > moment THEN
    RETURN jsonb_build_object('state', 'waits', 'why', 'readerAway', 'seconds', ceil(extract(epoch FROM own.again_at - moment))::integer); END IF;
  IF own.tries >= 10 THEN RETURN jsonb_build_object('state', 'givenUp'); END IF;
  SELECT l.monthly_limit_micros INTO allowed FROM platform.assistant_spending_limits l
    WHERE (l.tenant_id, l.environment_id) = (t, e) ORDER BY l.revision DESC LIMIT 1;
  counted := date_trunc('month', moment AT TIME ZONE 'UTC')::date;
  SELECT coalesce(sum(coalesce(s.settled_micros, s.reserved_micros)), 0), coalesce(sum(coalesce(s.settled_micros, s.reserved_micros)) FILTER (WHERE s.purpose = 'paper'), 0)
    INTO used, papers FROM platform.assistant_spending_calls s WHERE (s.tenant_id, s.environment_id, s.month) = (t, e, counted);
  why := CASE WHEN coalesce(allowed, 0) = 0 THEN 'noLimit'
    WHEN used + most > allowed OR papers + most > allowed * (c#>>'{fill,sharePercent}')::integer / 100 THEN 'limitReached'
    -- The last 24 hours: no midnight at which a flood begins anew.
    WHEN (SELECT count(*) FROM platform.file_readings f WHERE (f.tenant_id, f.environment_id, f.company_id, f.workflow_id, f.record_type)
        = (t, e, own.company_id, own.workflow_id, typ) AND f.asked_at > moment - interval '24 hours') >= (c#>>'{fill,mostADay}')::integer THEN 'dayFull' END;
  IF why IS NOT NULL THEN
    UPDATE platform.file_readings f SET waits = why WHERE (f.tenant_id, f.environment_id, f.reading_id) = (t, e, own.reading_id);
    RETURN jsonb_build_object('state', 'waits', 'why', why); END IF;
  INSERT INTO platform.assistant_spending_calls (tenant_id, environment_id, month, principal_id, purpose, model_id, reserved_micros, started_at)
    VALUES (t, e, counted, actor, 'paper', model, most, moment) RETURNING call_id INTO made;
  UPDATE platform.file_readings f SET asked_at = moment, tries = f.tries + 1, call_id = made, waits = NULL, again_at = NULL
    WHERE (f.tenant_id, f.environment_id, f.reading_id) = (t, e, own.reading_id);
  RETURN jsonb_build_object('state', 'ask', 'try', own.tries + 1); END $$;

-- The run may have been stopped while the reader answered: what was paid for is
-- kept all the same, by the call alone. `turn`: the try it is the answer of.
CREATE FUNCTION platform.file_reading_answered(run uuid, effect uuid, turn integer, said text, cost bigint)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE own platform.file_readings; BEGIN
  SELECT * INTO own FROM platform.file_readings f WHERE (f.tenant_id, f.environment_id, f.run_id, f.effect_id)
    = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), run, effect) FOR UPDATE;
  IF NOT FOUND OR cost < 0 THEN RAISE EXCEPTION 'paper.unavailable'; END IF;
  IF own.blanked_at IS NOT NULL OR own.answer IS NOT NULL OR own.outcome IS NOT NULL OR own.tries <> turn OR own.asked_at IS NULL THEN RETURN false; END IF;
  -- Not known what it did cost: the whole reservation goes on counting.
  IF cost IS NOT NULL THEN
    UPDATE platform.assistant_spending_calls s SET settled_micros = cost, settled_at = clock_timestamp()
      WHERE (s.tenant_id, s.environment_id, s.call_id) = (own.tenant_id, own.environment_id, own.call_id) AND s.settled_at IS NULL; END IF;
  UPDATE platform.file_readings f SET answer = said, answered_at = CASE WHEN said IS NOT NULL THEN clock_timestamp() END,
      asked_at = CASE WHEN said IS NOT NULL THEN f.asked_at END,
      -- 10 seconds, 30, 90 and so on, at most six hours.
      waits = CASE WHEN said IS NULL THEN 'readerAway' END,
      again_at = CASE WHEN said IS NULL AND f.tries < 10 THEN clock_timestamp() + least(10 * power(3, f.tries - 1), 21600) * interval '1 second' END
    WHERE (f.tenant_id, f.environment_id, f.reading_id) = (own.tenant_id, own.environment_id, own.reading_id);
  RETURN true; END $$;

CREATE FUNCTION platform.file_reading_settle(run uuid, effect uuid, typ text, became text, why text, record uuid, doubts jsonb)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE own platform.file_readings; BEGIN
  IF north_star_internal.paper_call(run, effect, typ) IS NULL THEN RAISE EXCEPTION 'paper.unavailable'; END IF;
  UPDATE platform.file_readings f SET outcome = became, reason = left(why, 2000), record_id = record, marks = doubts,
      to_look_at = coalesce(jsonb_array_length(doubts), 0), settled_at = clock_timestamp(), waits = NULL
    WHERE (f.tenant_id, f.environment_id, f.run_id, f.effect_id, f.record_type)
      = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), run, effect, typ) AND f.outcome IS NULL;
  -- Settled before: that stands.
  SELECT * INTO STRICT own FROM platform.file_readings f WHERE (f.tenant_id, f.environment_id, f.run_id, f.effect_id)
    = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), run, effect);
  RETURN jsonb_build_object('outcome', own.outcome, 'recordId', own.record_id, 'reason', coalesce(own.reason, ''), 'doubts', own.to_look_at); END $$;

-- `whole`: this person reads the mailbox. To others no word of the paper: not its
-- figures, not what a line said, only the sentences that are the same for every paper.
CREATE FUNCTION north_star_internal.file_readings_read(company uuid, since date, readings uuid[], records uuid[])
RETURNS TABLE (reading_id uuid, began_at timestamptz, workflow_id text, record_type text, file_name text, stands text, waits text, record_id uuid,
  reason text, marks jsonb, kept_back integer, blanked boolean, whole boolean)
LANGUAGE sql STABLE ROWS 1000 SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET jit = off AS $$
  WITH me AS MATERIALIZED (SELECT north_star_internal.trusted_tenant_id() AS t, north_star_internal.trusted_environment_id() AS e, north_star_internal.connection_principal() AS p),
  boxes AS MATERIALIZED (SELECT b.connection_id, north_star_internal.mail_may_read(me.t, me.e, me.p, b.connection_id) AS mine FROM me
    JOIN platform.mailboxes b ON (b.tenant_id, b.environment_id, b.company_id) = (me.t, me.e, company) AND b.keep_days IS NOT NULL)
  SELECT f.reading_id, f.began_at, f.workflow_id, f.record_type, nullif(f.file_name, ''),
      coalesce(f.outcome, CASE WHEN r.status IS DISTINCT FROM 'RUNNABLE' THEN 'ended' WHEN f.waits IS NOT NULL THEN 'waits' ELSE 'asked' END),
      f.waits, f.record_id, CASE WHEN b.mine THEN f.reason END, said.shown, f.to_look_at - coalesce(jsonb_array_length(said.shown), 0), f.blanked_at IS NOT NULL, coalesce(b.mine, false)
    FROM me JOIN platform.file_readings f ON (f.tenant_id, f.environment_id, f.company_id) = (me.t, me.e, company)
    LEFT JOIN platform.workflow_runs r ON (r.tenant_id, r.environment_id, r.run_id) = (f.tenant_id, f.environment_id, f.run_id)
    LEFT JOIN platform.mail_received m ON (m.tenant_id, m.environment_id, m.message_id) = (f.tenant_id, f.environment_id, f.message_id)
    LEFT JOIN boxes b ON b.connection_id = m.connection_id
    LEFT JOIN LATERAL (SELECT jsonb_agg(x.one ORDER BY x.at) FILTER (WHERE b.mine OR x.fixed) AS shown
      FROM (SELECT one, at, north_star_internal.paper_mark_fixed(one) AS fixed
        FROM jsonb_array_elements(f.marks) WITH ORDINALITY every(one, at)) x) said ON true
    WHERE (since IS NULL OR f.began_at >= since) AND (readings IS NULL OR f.reading_id = ANY(readings)) AND (records IS NULL OR f.record_id = ANY(records))
      AND (b.mine OR f.record_id IS NOT NULL) $$;

CREATE FUNCTION north_star_internal.file_readings_with_email() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  UPDATE platform.file_readings f SET blanked_at = clock_timestamp(), file_name = '', answer = NULL, reason = NULL, marks = north_star_internal.paper_marks_left(f.marks)
    WHERE (f.tenant_id, f.environment_id, f.message_id) = (NEW.tenant_id, NEW.environment_id, NEW.message_id) AND f.blanked_at IS NULL;
  RETURN NULL; END $$;
CREATE TRIGGER file_readings_with_email AFTER UPDATE OF blanked_at ON platform.mail_received
  FOR EACH ROW WHEN (OLD.blanked_at IS NULL AND NEW.blanked_at IS NOT NULL) EXECUTE FUNCTION north_star_internal.file_readings_with_email();

-- Nothing but its age decides; so many at a time, the oldest first.
CREATE FUNCTION platform.file_readings_blank() RETURNS integer
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ DECLARE gone integer; BEGIN
  UPDATE platform.file_readings f SET blanked_at = clock_timestamp(), file_name = '', answer = NULL, reason = NULL, marks = north_star_internal.paper_marks_left(f.marks)
    WHERE (f.tenant_id, f.environment_id, f.reading_id) IN (SELECT o.tenant_id, o.environment_id, o.reading_id FROM platform.file_readings o
      WHERE (o.tenant_id, o.environment_id) = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id())
        AND o.blanked_at IS NULL AND o.began_at < clock_timestamp() - interval '1 year' ORDER BY o.began_at LIMIT 500 FOR UPDATE SKIP LOCKED);
  GET DIAGNOSTICS gone = ROW_COUNT; RETURN gone; END $$;

REVOKE ALL ON FUNCTION north_star_internal.file_readings_read(uuid,date,uuid[],uuid[]), north_star_internal.file_readings_with_email(), platform.file_readings_blank() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION north_star_internal.file_readings_read(uuid,date,uuid[],uuid[]) TO north_star_module_runtime;
GRANT EXECUTE ON FUNCTION platform.file_readings_blank() TO north_star_workflow_worker;
REVOKE ALL ON FUNCTION north_star_internal.file_readings_kept(), north_star_internal.paper_mark_fixed(jsonb), north_star_internal.paper_marks_left(jsonb), north_star_internal.paper_call(uuid,uuid,text),
  platform.file_reading_begin(uuid,uuid,text,text,text,text,text,text,bigint), platform.file_reading_answered(uuid,uuid,integer,text,bigint),
  platform.file_reading_settle(uuid,uuid,text,text,text,uuid,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.file_reading_begin(uuid,uuid,text,text,text,text,text,text,bigint), platform.file_reading_answered(uuid,uuid,integer,text,bigint),
  platform.file_reading_settle(uuid,uuid,text,text,text,uuid,jsonb) TO north_star_runtime;

-- 0418's answer which stopped run a person may let go on, and one more: papers were not read here
-- when it asked. `run-ends.ts` says the same; a test compares the two (WAIT-DAY-1).
CREATE OR REPLACE FUNCTION north_star_internal.workflow_may_go_on(status text, reason text) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT status IN ('QUARANTINED','SUSPENDED') AND (reason ~ '^[A-Z][A-Z0-9_]{2,99}$'
    OR reason IN ('kept-failing','clock-person-no-right','host-watchdog-expired','current-policy-refused','company-query-gave-no-rows','approval-no-longer-stands','no-reader-of-papers'))
$$;
