-- TASKS-SURVIVE-1 S1: the Task journal. A confirmed Task's plan, request keys
-- and each step's exact input are written before the step runs, and what the
-- step produced after it commits, so a Task cut by a restart, a deploy or a
-- second server is finished from its record page with exactly the remaining
-- steps. Nothing is written before Confirm.
--
-- Session state, not business data: a journal row is erased when its Task
-- finishes, and by the sweep when no step was ever started. A journal with a
-- step started and steps still to run is never swept. WAL archives, base
-- backups and replicas keep erased rows until their own retention ends.
--
-- No role holds a table privilege. The ERP login (north_star_runtime) uses
-- the functions below; the private part (`frame`, step inputs and results)
-- is returned only to a caller presenting the Task token whose SHA-256 is
-- the key, as the person who started it, and for a staff session only with
-- that person's live session handle verified here. The record's status
-- function returns labels, the starter's name and times, never a value.

CREATE TABLE platform.task_journals (
  token_digest bytea PRIMARY KEY CHECK (octet_length(token_digest) = 32),
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  principal_id uuid NOT NULL,
  staff_session boolean NOT NULL,
  starter_name text,
  release_id text NOT NULL,
  fence bigint NOT NULL,
  surface_id text NOT NULL,
  action_id text NOT NULL,
  record_id text NOT NULL,
  task_label text NOT NULL,
  run_labels jsonb NOT NULL CHECK (jsonb_typeof(run_labels) = 'array'),
  frame jsonb NOT NULL CHECK (jsonb_typeof(frame) = 'object'),
  run_count integer NOT NULL CHECK (run_count > 0),
  next_run integer NOT NULL DEFAULT 0,
  started_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  touched_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (next_run BETWEEN 0 AND run_count),
  -- Backstops only: the functions refuse an oversized write first, with a
  -- fixed message that carries no row content.
  CHECK (octet_length(frame::text) + octet_length(run_labels::text) <= 262144),
  FOREIGN KEY (tenant_id, environment_id) REFERENCES platform.environments (tenant_id, id)
);
CREATE INDEX task_journals_principal ON platform.task_journals (tenant_id, environment_id, principal_id);
CREATE INDEX task_journals_record ON platform.task_journals (tenant_id, environment_id, record_id, action_id);
CREATE INDEX task_journals_touched ON platform.task_journals (touched_at);

CREATE TABLE platform.task_journal_steps (
  token_digest bytea NOT NULL REFERENCES platform.task_journals (token_digest) ON DELETE CASCADE,
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  run integer NOT NULL CHECK (run >= 0),
  input jsonb NOT NULL,
  produced jsonb,
  committed_at timestamptz,
  PRIMARY KEY (token_digest, run),
  CHECK (octet_length(input::text) <= 262144),
  CHECK (produced IS NULL OR octet_length(produced::text) <= 262144),
  FOREIGN KEY (tenant_id, environment_id) REFERENCES platform.environments (tenant_id, id)
);

ALTER TABLE platform.task_journals ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.task_journals FORCE ROW LEVEL SECURITY;
ALTER TABLE platform.task_journal_steps ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.task_journal_steps FORCE ROW LEVEL SECURITY;
REVOKE ALL ON platform.task_journals FROM PUBLIC;
REVOKE ALL ON platform.task_journal_steps FROM PUBLIC;

-- The caller's own journal by its token: tenant, environment and principal
-- from the trusted request context, and for a journal started in a staff
-- session a live session handle of that same person. NULL otherwise, with no
-- difference between "no such Task" and "not yours".
CREATE FUNCTION north_star_internal.task_journal_owned(token text, handle bytea)
RETURNS bytea LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  p uuid := nullif(current_setting('north_star.principal_id', true), '')::uuid; j platform.task_journals%ROWTYPE; BEGIN
  IF t IS NULL OR e IS NULL OR p IS NULL OR token IS NULL OR length(token) < 32 OR length(token) > 256 THEN RETURN NULL; END IF;
  SELECT * INTO j FROM platform.task_journals
   WHERE token_digest = sha256(convert_to(token, 'UTF8')) AND tenant_id = t AND environment_id = e;
  IF NOT FOUND OR j.principal_id <> p THEN RETURN NULL; END IF;
  IF j.staff_session AND (handle IS NULL
      OR platform.staff_session_principal(t, e, handle, false, false) IS DISTINCT FROM p) THEN RETURN NULL; END IF;
  RETURN j.token_digest; END $$;
REVOKE ALL ON FUNCTION north_star_internal.task_journal_owned(text, bytea) FROM PUBLIC;

-- At Confirm, before the first step: the plan, keys, rows and reviewed values.
CREATE FUNCTION platform.task_journal_open(token text, handle bytea, starter text, release text, release_fence bigint,
  surface text, action text, record text, label text, labels jsonb, task_frame jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  p uuid := nullif(current_setting('north_star.principal_id', true), '')::uuid; BEGIN
  IF t IS NULL OR e IS NULL OR p IS NULL OR token IS NULL OR length(token) < 32 OR length(token) > 256
      OR labels IS NULL OR jsonb_typeof(labels) <> 'array' OR jsonb_array_length(labels) = 0
      OR task_frame IS NULL OR jsonb_typeof(task_frame) <> 'object' THEN
    RAISE EXCEPTION 'taskJournal.refused' USING ERRCODE = '22023'; END IF;
  IF handle IS NOT NULL AND platform.staff_session_principal(t, e, handle, false, false) IS DISTINCT FROM p THEN
    RAISE EXCEPTION 'taskJournal.refused' USING ERRCODE = '42501'; END IF;
  IF octet_length(task_frame::text) + octet_length(labels::text) > 262144 THEN
    RAISE EXCEPTION 'taskJournal.tooLarge' USING ERRCODE = '54000'; END IF;
  IF (SELECT count(*) FROM platform.task_journals WHERE tenant_id = t AND environment_id = e AND principal_id = p) >= 50 THEN
    RAISE EXCEPTION 'taskJournal.limit' USING ERRCODE = '54000'; END IF;
  INSERT INTO platform.task_journals (token_digest, tenant_id, environment_id, principal_id, staff_session, starter_name,
      release_id, fence, surface_id, action_id, record_id, task_label, run_labels, frame, run_count)
    VALUES (sha256(convert_to(token, 'UTF8')), t, e, p, handle IS NOT NULL, starter, release, release_fence, surface,
      action, record, label, labels, task_frame, jsonb_array_length(labels)); END $$;
REVOKE ALL ON FUNCTION platform.task_journal_open(text, bytea, text, text, bigint, text, text, text, text, jsonb, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.task_journal_open(text, bytea, text, text, bigint, text, text, text, text, jsonb, jsonb) TO north_star_runtime;

-- The whole journal, to the person presenting its token: what Finish needs.
CREATE FUNCTION platform.task_journal_claim(token text, handle bytea)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE d bytea := north_star_internal.task_journal_owned(token, handle); j platform.task_journals%ROWTYPE; BEGIN
  IF d IS NULL THEN RETURN NULL; END IF;
  SELECT * INTO j FROM platform.task_journals WHERE token_digest = d;
  RETURN jsonb_build_object('releaseId', j.release_id, 'fence', j.fence, 'surfaceId', j.surface_id,
    'actionId', j.action_id, 'recordId', j.record_id, 'frame', j.frame, 'nextRun', j.next_run, 'runCount', j.run_count,
    'steps', coalesce((SELECT jsonb_agg(jsonb_build_object('run', s.run, 'input', s.input, 'produced', s.produced,
      'committed', s.committed_at IS NOT NULL) ORDER BY s.run) FROM platform.task_journal_steps s WHERE s.token_digest = d), '[]')); END $$;
REVOKE ALL ON FUNCTION platform.task_journal_claim(text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.task_journal_claim(text, bytea) TO north_star_runtime;

-- Before a step runs: its exact input. A run already written keeps the input
-- written first (it may have committed); that stored input is returned.
CREATE FUNCTION platform.task_journal_step(token text, handle bytea, step_run integer, step_input jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE d bytea := north_star_internal.task_journal_owned(token, handle); j platform.task_journals%ROWTYPE; stored jsonb; BEGIN
  IF d IS NULL THEN RAISE EXCEPTION 'taskJournal.refused' USING ERRCODE = '42501'; END IF;
  IF step_input IS NULL OR octet_length(step_input::text) > 262144 THEN
    RAISE EXCEPTION 'taskJournal.tooLarge' USING ERRCODE = '54000'; END IF;
  SELECT * INTO j FROM platform.task_journals WHERE token_digest = d FOR UPDATE;
  IF step_run IS NULL OR step_run < j.next_run OR step_run >= j.run_count THEN
    RAISE EXCEPTION 'taskJournal.refused' USING ERRCODE = '22023'; END IF;
  INSERT INTO platform.task_journal_steps (token_digest, tenant_id, environment_id, run, input)
    VALUES (d, j.tenant_id, j.environment_id, step_run, step_input) ON CONFLICT (token_digest, run) DO NOTHING;
  UPDATE platform.task_journals SET touched_at = clock_timestamp() WHERE token_digest = d;
  SELECT input INTO stored FROM platform.task_journal_steps WHERE token_digest = d AND run = step_run;
  RETURN stored; END $$;
REVOKE ALL ON FUNCTION platform.task_journal_step(text, bytea, integer, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.task_journal_step(text, bytea, integer, jsonb) TO north_star_runtime;

-- After a step committed: what it produced (its read-back), and the next run.
CREATE FUNCTION platform.task_journal_done(token text, handle bytea, step_run integer, step_produced jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE d bytea := north_star_internal.task_journal_owned(token, handle); BEGIN
  IF d IS NULL THEN RAISE EXCEPTION 'taskJournal.refused' USING ERRCODE = '42501'; END IF;
  IF step_produced IS NOT NULL AND octet_length(step_produced::text) > 262144 THEN
    RAISE EXCEPTION 'taskJournal.tooLarge' USING ERRCODE = '54000'; END IF;
  UPDATE platform.task_journal_steps SET produced = step_produced, committed_at = clock_timestamp()
   WHERE token_digest = d AND run = step_run;
  IF NOT FOUND THEN RAISE EXCEPTION 'taskJournal.refused' USING ERRCODE = '22023'; END IF;
  UPDATE platform.task_journals SET next_run = greatest(next_run, step_run + 1), touched_at = clock_timestamp()
   WHERE token_digest = d; END $$;
REVOKE ALL ON FUNCTION platform.task_journal_done(text, bytea, integer, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.task_journal_done(text, bytea, integer, jsonb) TO north_star_runtime;

-- Finish, for a step whose input was written and whose outcome was never
-- recorded: did a write with that step's own request key commit? Read from
-- the operation receipts, for this person and release only. Returns the id
-- of the record it produced when the receipt names one, never a value; the
-- caller re-reads that record instead of replaying a door that cannot
-- answer a repeated request from its receipt.
CREATE FUNCTION platform.task_journal_committed(token text, handle bytea, step_run integer)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE d bytea := north_star_internal.task_journal_owned(token, handle); j platform.task_journals%ROWTYPE;
  k text; r jsonb; BEGIN
  IF d IS NULL OR step_run IS NULL THEN RETURN NULL; END IF;
  SELECT * INTO j FROM platform.task_journals WHERE token_digest = d;
  k := j.frame -> 'keys' ->> step_run;
  IF k IS NULL OR k !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      OR j.release_id !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN RETURN NULL; END IF;
  SELECT receipt.mutation_result INTO r FROM platform.semantic_operation_receipts receipt
   WHERE receipt.tenant_id = j.tenant_id AND receipt.environment_id = j.environment_id
     AND receipt.principal_id = j.principal_id AND receipt.release_id = j.release_id::uuid
     AND receipt.idempotency_key = k::uuid
   LIMIT 1;
  IF NOT FOUND THEN RETURN NULL; END IF;
  RETURN jsonb_build_object('recordId', CASE WHEN jsonb_typeof(r) = 'object' AND jsonb_typeof(r -> 'recordId') = 'string'
    THEN r ->> 'recordId' END); END $$;
REVOKE ALL ON FUNCTION platform.task_journal_committed(text, bytea, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.task_journal_committed(text, bytea, integer) TO north_star_runtime;

-- The Task finished, or its first step was refused before anything committed
-- (a refusal that returns to entry): the journal is erased at once.
CREATE FUNCTION platform.task_journal_close(token text, handle bytea)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE d bytea := north_star_internal.task_journal_owned(token, handle); BEGIN
  IF d IS NULL THEN RETURN; END IF;
  DELETE FROM platform.task_journals WHERE token_digest = d; END $$;
REVOKE ALL ON FUNCTION platform.task_journal_close(text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.task_journal_close(text, bytea) TO north_star_runtime;

-- What anyone who may open the record sees: who started each unfinished Task
-- on it, when, and which steps are done. Labels only, never a typed value.
CREATE FUNCTION platform.task_journal_on_record(record text)
RETURNS TABLE (action_id text, task_label text, starter_name text, started_by_me boolean, started_at timestamptz,
  release_id text, fence bigint, run_labels jsonb, next_run integer, run_count integer, uncertain boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT j.action_id, j.task_label, j.starter_name,
         j.principal_id = nullif(current_setting('north_star.principal_id', true), '')::uuid,
         j.started_at, j.release_id, j.fence, j.run_labels, j.next_run, j.run_count,
         EXISTS (SELECT FROM platform.task_journal_steps s WHERE s.token_digest = j.token_digest
                  AND s.run = j.next_run AND s.committed_at IS NULL)
    FROM platform.task_journals j
   WHERE j.tenant_id = north_star_internal.trusted_tenant_id()
     AND j.environment_id = north_star_internal.trusted_environment_id()
     AND j.record_id = record AND j.next_run < j.run_count
   ORDER BY j.started_at $$;
REVOKE ALL ON FUNCTION platform.task_journal_on_record(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.task_journal_on_record(text) TO north_star_runtime;

-- The sweep, for the workflow worker only: erases journals no step of which
-- ever started, an hour after their last touch, and finished journals whose
-- erase was cut. A journal with a step started and steps still to run is
-- never erased here. Bounded batches; returns a count, never a value.
CREATE FUNCTION platform.task_journal_sweep(batch integer)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE n integer; BEGIN
  WITH doomed AS (
    SELECT j.token_digest FROM platform.task_journals j
     WHERE j.next_run = j.run_count
        OR (j.touched_at < clock_timestamp() - interval '1 hour'
            AND NOT EXISTS (SELECT FROM platform.task_journal_steps s WHERE s.token_digest = j.token_digest))
     ORDER BY j.touched_at LIMIT greatest(1, least(coalesce(batch, 100), 1000))
     FOR UPDATE SKIP LOCKED)
  DELETE FROM platform.task_journals j USING doomed WHERE j.token_digest = doomed.token_digest;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n; END $$;
REVOKE ALL ON FUNCTION platform.task_journal_sweep(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.task_journal_sweep(integer) TO north_star_workflow_worker;

-- Bind parameters (typed values, reviewed inputs) never reach the server log
-- from the two logins that carry them, on success or on error.
ALTER ROLE north_star_runtime SET log_parameter_max_length = 0;
ALTER ROLE north_star_runtime SET log_parameter_max_length_on_error = 0;
ALTER ROLE north_star_approval_issuer SET log_parameter_max_length = 0;
ALTER ROLE north_star_approval_issuer SET log_parameter_max_length_on_error = 0;
