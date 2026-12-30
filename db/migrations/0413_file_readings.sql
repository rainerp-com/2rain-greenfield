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
--    answer frees the row for another try; after three it is given up.
-- 4. platform.file_reading_settle: what became of it, once.
--
-- They are for a run that is under way, its own call, and its own robot or the
-- person whose start it is. The purpose 'paper' joins the three of 0279. No role,
-- right or login is new. EXECUTE goes to north_star_runtime alone.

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
  tries integer NOT NULL DEFAULT 0 CHECK (tries BETWEEN 0 AND 3),
  call_id uuid,
  waits text CHECK (waits IN ('dayFull', 'limitReached', 'noLimit')),
  answer text CHECK (octet_length(answer) <= 4194304),
  answered_at timestamptz,
  outcome text CHECK (outcome IN ('made', 'there', 'refused')),
  reason text CHECK (length(reason) <= 2000),
  record_id uuid,
  marks jsonb CHECK (marks IS NULL OR (jsonb_typeof(marks) = 'array' AND octet_length(marks::text) <= 1048576)),
  settled_at timestamptz,
  PRIMARY KEY (tenant_id, environment_id, reading_id),
  UNIQUE (tenant_id, environment_id, run_id, effect_id),
  FOREIGN KEY (tenant_id, environment_id) REFERENCES platform.environments (tenant_id, id),
  CHECK ((answer IS NULL) = (answered_at IS NULL)),
  CHECK ((outcome IS NULL) = (settled_at IS NULL)),
  CHECK (outcome IS NOT NULL OR (reason IS NULL AND record_id IS NULL AND marks IS NULL)),
  CHECK (outcome <> 'made' OR record_id IS NOT NULL),
  CHECK (outcome <> 'refused' OR (record_id IS NULL AND reason IS NOT NULL))
);
CREATE INDEX file_readings_same ON platform.file_readings (tenant_id, environment_id, company_id, record_type, digest, question);
CREATE INDEX file_readings_day ON platform.file_readings (tenant_id, environment_id, company_id, workflow_id, record_type, asked_at);
ALTER TABLE platform.file_readings ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.file_readings FORCE ROW LEVEL SECURITY;
REVOKE ALL ON platform.file_readings FROM PUBLIC;

-- What was read is kept as it was; an answer and an outcome are written once.
CREATE FUNCTION north_star_internal.file_readings_kept() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF TG_OP = 'UPDATE' AND OLD.outcome IS NULL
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
  IF (own.record_type, own.digest) IS DISTINCT FROM (typ, hash) THEN RAISE EXCEPTION 'paper.unavailable'; END IF;
  IF own.outcome IS NOT NULL THEN RETURN jsonb_build_object('state', 'settled', 'outcome', own.outcome, 'recordId', own.record_id, 'reason', own.reason); END IF;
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
  IF own.tries >= 3 THEN RETURN jsonb_build_object('state', 'givenUp'); END IF;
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
  UPDATE platform.file_readings f SET asked_at = moment, tries = f.tries + 1, call_id = made, waits = NULL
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
  IF own.answer IS NOT NULL OR own.outcome IS NOT NULL OR own.tries <> turn OR own.asked_at IS NULL THEN RETURN false; END IF;
  -- Not known what it did cost: the whole reservation goes on counting.
  IF cost IS NOT NULL THEN
    UPDATE platform.assistant_spending_calls s SET settled_micros = cost, settled_at = clock_timestamp()
      WHERE (s.tenant_id, s.environment_id, s.call_id) = (own.tenant_id, own.environment_id, own.call_id) AND s.settled_at IS NULL; END IF;
  UPDATE platform.file_readings f SET answer = said, answered_at = CASE WHEN said IS NOT NULL THEN clock_timestamp() END,
      asked_at = CASE WHEN said IS NOT NULL THEN f.asked_at END
    WHERE (f.tenant_id, f.environment_id, f.reading_id) = (own.tenant_id, own.environment_id, own.reading_id);
  RETURN true; END $$;

CREATE FUNCTION platform.file_reading_settle(run uuid, effect uuid, typ text, became text, why text, record uuid, doubts jsonb)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE own platform.file_readings; BEGIN
  IF north_star_internal.paper_call(run, effect, typ) IS NULL THEN RAISE EXCEPTION 'paper.unavailable'; END IF;
  UPDATE platform.file_readings f SET outcome = became, reason = left(why, 2000), record_id = record, marks = doubts, settled_at = clock_timestamp(), waits = NULL
    WHERE (f.tenant_id, f.environment_id, f.run_id, f.effect_id, f.record_type)
      = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), run, effect, typ) AND f.outcome IS NULL;
  -- Settled before: that stands.
  SELECT * INTO STRICT own FROM platform.file_readings f WHERE (f.tenant_id, f.environment_id, f.run_id, f.effect_id)
    = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), run, effect);
  RETURN jsonb_build_object('outcome', own.outcome, 'recordId', own.record_id, 'reason', coalesce(own.reason, '')); END $$;

REVOKE ALL ON FUNCTION north_star_internal.file_readings_kept(), north_star_internal.paper_call(uuid,uuid,text),
  platform.file_reading_begin(uuid,uuid,text,text,text,text,text,text,bigint), platform.file_reading_answered(uuid,uuid,integer,text,bigint),
  platform.file_reading_settle(uuid,uuid,text,text,text,uuid,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.file_reading_begin(uuid,uuid,text,text,text,text,text,text,bigint), platform.file_reading_answered(uuid,uuid,integer,text,bigint),
  platform.file_reading_settle(uuid,uuid,text,text,text,uuid,jsonb) TO north_star_runtime;
