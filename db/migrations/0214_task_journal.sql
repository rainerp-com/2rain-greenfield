-- TASKS-SURVIVE-1 S1: the Task journal. A confirmed Task's plan, request keys
-- and each step's exact input are written before the step runs, and what the
-- step produced after it commits, so a Task cut by a restart, a deploy or a
-- second server is finished from its record page with exactly the remaining
-- steps. Nothing is written before Confirm.
--
-- Session state, not business data: a journal row is erased when its Task
-- finishes, when its first step is refused before anything committed, when it
-- is dismissed, and by the sweep when no step was ever started (or its first
-- step provably never committed). A journal with a step that committed, or
-- whose outcome is unknown, is never swept: only Finish or Dismiss ends it.
-- One-step Tasks write no journal. WAL archives, base backups and replicas
-- keep erased rows (with the confirmed values) until their own retention ends.
--
-- TASKS-SURVIVE-3: the frame keeps, per run, whether that run's door writes
-- its receipt under the request key in the same transaction as its business
-- write (`receipted`); only for such a run is "no receipt" read as "nothing
-- happened". Dismissed Tasks leave an audit line (who, when, which steps were
-- done, which never will be, which are unknown), never a typed value.
--
-- No role holds a table privilege. The ERP login (north_star_runtime) uses
-- the functions below; the private part (`frame`, step inputs and results)
-- is returned only to a caller presenting the Task token whose SHA-256 is
-- the key, as the person who started it, and for a staff session only with
-- that person's live session handle verified here. The record's status
-- function returns labels, the starter's name and times, never a value.
--
-- BATCH-249E (ruling over TASKS-SURVIVE-3 B1/M2): an unfinished journal is
-- running (a step may be executing now), unknown (a step may have been done),
-- or refused (the step's own door answered no, it writes its receipt with its
-- business write, and no receipt under the step's key exists). Only running
-- and unknown protect against doing something twice: a refused journal never
-- counts as running, is dismissed at once, and never blocks a new Task on its
-- record. `step_attempt` names the process that wrote the last step input, so
-- a refusal is recorded only by the attempt the door refused, never over a
-- later attempt (Finish elsewhere) whose write may still be in flight.

CREATE TABLE platform.task_journals (
  token_digest bytea PRIMARY KEY CHECK (octet_length(token_digest) = 32),
  -- What the record page names a journal by (Dismiss); not a secret, and not
  -- enough to claim the journal or read a value.
  journal_id uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE,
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
  step_attempt uuid,
  refused_run integer,
  refused_reason text CHECK (octet_length(refused_reason) <= 2400),
  CHECK (next_run BETWEEN 0 AND run_count),
  CHECK ((refused_run IS NULL) = (refused_reason IS NULL)),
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

-- A dismissed Task: who started it, who dismissed it and when, its step
-- labels by outcome. Insert-only through task_journal_dismiss; no values.
CREATE TABLE platform.task_journal_dismissals (
  dismissal_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  record_id text NOT NULL,
  action_id text NOT NULL,
  task_label text NOT NULL,
  starter_principal_id uuid NOT NULL,
  starter_name text,
  started_at timestamptz NOT NULL,
  dismissed_by uuid NOT NULL,
  dismisser_name text,
  dismissed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  steps_done jsonb NOT NULL CHECK (jsonb_typeof(steps_done) = 'array'),
  steps_never jsonb NOT NULL CHECK (jsonb_typeof(steps_never) = 'array'),
  steps_unknown jsonb NOT NULL CHECK (jsonb_typeof(steps_unknown) = 'array'),
  FOREIGN KEY (tenant_id, environment_id) REFERENCES platform.environments (tenant_id, id)
);
CREATE INDEX task_journal_dismissals_record ON platform.task_journal_dismissals (tenant_id, environment_id, record_id);
ALTER TABLE platform.task_journal_dismissals ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.task_journal_dismissals FORCE ROW LEVEL SECURITY;
REVOKE ALL ON platform.task_journal_dismissals FROM PUBLIC;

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
  -- TASKS-SURVIVE-3: never a second journal while one with a started step
  -- exists for this record and action (anyone's): that one is finished or
  -- dismissed first. BATCH-249E: a refused one does not block.
  IF EXISTS (SELECT FROM platform.task_journals j
              WHERE j.tenant_id = t AND j.environment_id = e AND j.record_id = record AND j.action_id = action
                AND j.refused_run IS DISTINCT FROM j.next_run
                AND EXISTS (SELECT FROM platform.task_journal_steps s WHERE s.token_digest = j.token_digest)) THEN
    RAISE EXCEPTION 'taskJournal.started' USING ERRCODE = '55000'; END IF;
  INSERT INTO platform.task_journals (token_digest, tenant_id, environment_id, principal_id, staff_session, starter_name,
      release_id, fence, surface_id, action_id, record_id, task_label, run_labels, frame, run_count)
    VALUES (sha256(convert_to(token, 'UTF8')), t, e, p, handle IS NOT NULL, starter, release, release_fence, surface,
      action, record, label, labels, task_frame, jsonb_array_length(labels)); END $$;
REVOKE ALL ON FUNCTION platform.task_journal_open(text, bytea, text, text, bigint, text, text, text, text, jsonb, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.task_journal_open(text, bytea, text, text, bigint, text, text, text, text, jsonb, jsonb) TO north_star_runtime;

-- BATCH-249D: one statement per Task boundary, sent by the ERP login outside
-- any transaction of its own (so without the envelope's login check and
-- identity statements). The same authority checks run here instead: the
-- login is the unprivileged north_star_runtime (as the envelope checks it);
-- tenant, environment and person are the trusted request's, and a staff
-- session's handle must resolve to that person exactly as the envelope's
-- write identity resolves it; they are set for this one transaction only.
-- Then what the journal learns at the boundary is written together: the
-- opening (at Confirm; the starter's name read here), the run that just
-- committed and what it produced, then either the next run's exact input
-- (returned as stored: a run written earlier keeps its first input) or the
-- end (the journal is erased; the record's other unfinished Tasks are
-- returned as task_journal_on_record returns them, labels only, so the page
-- drawn next does not ask again). Each part keeps its own function's checks.
-- BATCH-249F (J1): the next run's write carries its attempt (249E, R1).
CREATE FUNCTION platform.task_journal_write(t uuid, e uuid, p uuid, handle bytea, foreground boolean, token text,
  opening jsonb, done_run integer, done_produced jsonb, next_run integer, next_input jsonb, finish boolean,
  attempt uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE login record; finished_record text; BEGIN
  SELECT r.rolsuper, r.rolbypassrls, r.rolcanlogin, r.rolcreatedb, r.rolcreaterole, r.rolinherit, r.rolreplication
    INTO login FROM pg_catalog.pg_roles r WHERE r.rolname = session_user;
  IF session_user::text <> 'north_star_runtime' OR login.rolcanlogin IS NOT TRUE OR login.rolsuper OR login.rolbypassrls
      OR login.rolcreatedb OR login.rolcreaterole OR login.rolinherit OR login.rolreplication THEN
    RAISE EXCEPTION 'taskJournal.refused' USING ERRCODE = '42501'; END IF;
  IF t IS NULL OR e IS NULL OR p IS NULL OR (opening IS NOT NULL AND jsonb_typeof(opening) <> 'object') THEN
    RAISE EXCEPTION 'taskJournal.refused' USING ERRCODE = '22023'; END IF;
  IF handle IS NOT NULL AND platform.staff_session_principal(t, e, handle, true, foreground IS TRUE) IS DISTINCT FROM p THEN
    RAISE EXCEPTION 'taskJournal.refused' USING ERRCODE = '42501'; END IF;
  PERFORM set_config('north_star.tenant_id', t::text, true), set_config('north_star.environment_id', e::text, true),
    set_config('north_star.principal_id', p::text, true);
  IF opening IS NOT NULL THEN
    PERFORM platform.task_journal_open(token, handle, platform.viewer_display_name(), opening ->> 'releaseId',
      (opening ->> 'fence')::bigint, opening ->> 'surfaceId', opening ->> 'actionId', opening ->> 'recordId',
      opening ->> 'label', opening -> 'runLabels', opening -> 'frame'); END IF;
  IF done_run IS NOT NULL THEN PERFORM platform.task_journal_done(token, handle, done_run, done_produced); END IF;
  IF finish IS TRUE THEN
    SELECT j.record_id INTO finished_record FROM platform.task_journals j
     WHERE j.token_digest = north_star_internal.task_journal_owned(token, handle);
    PERFORM platform.task_journal_close(token, handle);
    IF finished_record IS NULL THEN RETURN NULL; END IF;
    RETURN jsonb_build_object('recordId', finished_record, 'journals',
      coalesce((SELECT jsonb_agg(to_jsonb(o) ORDER BY o.started_at) FROM platform.task_journal_on_record(finished_record) o), '[]')); END IF;
  IF next_run IS NOT NULL THEN RETURN platform.task_journal_step(token, handle, next_run, next_input, attempt); END IF;
  RETURN NULL; END $$;
REVOKE ALL ON FUNCTION platform.task_journal_write(uuid, uuid, uuid, bytea, boolean, text, jsonb, integer, jsonb, integer, jsonb, boolean, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.task_journal_write(uuid, uuid, uuid, bytea, boolean, text, jsonb, integer, jsonb, integer, jsonb, boolean, uuid) TO north_star_runtime;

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
-- BATCH-249E: the writing attempt is recorded and any refusal cleared: from
-- here the step may be executing again. BATCH-249F (R1): only an attempt
-- that is the first to write this step, or that follows a refusal recorded
-- at this step, is recorded; when the step's row already existed otherwise,
-- an earlier attempt's outcome is unknown (it may still commit), so no
-- attempt is stored and no refusal can be recorded: the journal stays unknown.
CREATE FUNCTION platform.task_journal_step(token text, handle bytea, step_run integer, step_input jsonb, attempt uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE d bytea := north_star_internal.task_journal_owned(token, handle); j platform.task_journals%ROWTYPE; stored jsonb;
  fresh integer; BEGIN
  IF d IS NULL THEN RAISE EXCEPTION 'taskJournal.refused' USING ERRCODE = '42501'; END IF;
  IF step_input IS NULL OR octet_length(step_input::text) > 262144 THEN
    RAISE EXCEPTION 'taskJournal.tooLarge' USING ERRCODE = '54000'; END IF;
  SELECT * INTO j FROM platform.task_journals WHERE token_digest = d FOR UPDATE;
  IF step_run IS NULL OR step_run < j.next_run OR step_run >= j.run_count THEN
    RAISE EXCEPTION 'taskJournal.refused' USING ERRCODE = '22023'; END IF;
  INSERT INTO platform.task_journal_steps (token_digest, tenant_id, environment_id, run, input)
    VALUES (d, j.tenant_id, j.environment_id, step_run, step_input) ON CONFLICT (token_digest, run) DO NOTHING;
  GET DIAGNOSTICS fresh = ROW_COUNT;
  UPDATE platform.task_journals SET touched_at = clock_timestamp(),
      step_attempt = CASE WHEN fresh = 1 OR j.refused_run IS NOT DISTINCT FROM step_run THEN attempt END,
      refused_run = NULL, refused_reason = NULL WHERE token_digest = d;
  SELECT input INTO stored FROM platform.task_journal_steps WHERE token_digest = d AND run = step_run;
  RETURN stored; END $$;
REVOKE ALL ON FUNCTION platform.task_journal_step(text, bytea, integer, jsonb, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.task_journal_step(text, bytea, integer, jsonb, uuid) TO north_star_runtime;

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
-- recorded: did a write with that step's own request key (one of this
-- journal's keys) commit? Read from
-- the operation receipts, for this person and release only. Returns the id
-- of the record it produced when the receipt names one, never a value; the
-- caller re-reads that record instead of replaying a door that cannot
-- answer a repeated request from its receipt.
CREATE FUNCTION platform.task_journal_committed(token text, handle bytea, step_key uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE d bytea := north_star_internal.task_journal_owned(token, handle); j platform.task_journals%ROWTYPE;
  r jsonb; BEGIN
  IF d IS NULL OR step_key IS NULL THEN RETURN NULL; END IF;
  SELECT * INTO j FROM platform.task_journals WHERE token_digest = d;
  IF NOT (j.frame -> 'keys') ? step_key::text
      OR j.release_id !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN RETURN NULL; END IF;
  SELECT receipt.mutation_result INTO r FROM platform.semantic_operation_receipts receipt
   WHERE receipt.tenant_id = j.tenant_id AND receipt.environment_id = j.environment_id
     AND receipt.principal_id = j.principal_id AND receipt.release_id = j.release_id::uuid
     AND receipt.idempotency_key = step_key
   LIMIT 1;
  IF NOT FOUND THEN RETURN NULL; END IF;
  RETURN jsonb_build_object('recordId', CASE WHEN jsonb_typeof(r) = 'object' AND jsonb_typeof(r -> 'recordId') = 'string'
    THEN r ->> 'recordId' END); END $$;
REVOKE ALL ON FUNCTION platform.task_journal_committed(text, bytea, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.task_journal_committed(text, bytea, uuid) TO north_star_runtime;

-- BATCH-249E: the door of the step this attempt wrote refused it. Recorded
-- only when the refusal is certain as the Task code defines it: this attempt
-- wrote the step's input last, the step is the next one and never committed,
-- its door writes its receipt with its business write, and no receipt under
-- its key exists. Otherwise nothing changes and the journal stays unknown.
-- The reason is the refusal's plain sentence, never a typed value. True when
-- recorded.
CREATE FUNCTION platform.task_journal_refused(token text, handle bytea, step_run integer, attempt uuid, reason text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE d bytea := north_star_internal.task_journal_owned(token, handle); j platform.task_journals%ROWTYPE; BEGIN
  IF d IS NULL OR step_run IS NULL OR attempt IS NULL OR reason IS NULL OR reason = '' THEN RETURN false; END IF;
  SELECT * INTO j FROM platform.task_journals WHERE token_digest = d FOR UPDATE;
  IF j.next_run <> step_run OR j.step_attempt IS DISTINCT FROM attempt
      OR j.frame -> 'receipted' -> step_run IS DISTINCT FROM 'true'::jsonb
      OR NOT EXISTS (SELECT FROM platform.task_journal_steps s
                      WHERE s.token_digest = d AND s.run = step_run AND s.committed_at IS NULL)
      OR EXISTS (SELECT FROM platform.semantic_operation_receipts receipt
                  WHERE receipt.tenant_id = j.tenant_id AND receipt.environment_id = j.environment_id
                    AND receipt.principal_id = j.principal_id
                    AND receipt.idempotency_key::text = j.frame -> 'keys' ->> step_run) THEN
    RETURN false; END IF;
  UPDATE platform.task_journals SET refused_run = step_run, refused_reason = left(reason, 600)
   WHERE token_digest = d;
  RETURN true; END $$;
REVOKE ALL ON FUNCTION platform.task_journal_refused(text, bytea, integer, uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.task_journal_refused(text, bytea, integer, uuid, text) TO north_star_runtime;

-- The Task finished, or its first step was refused before anything committed
-- (a refusal that returns to entry): the journal is erased at once.
CREATE FUNCTION platform.task_journal_close(token text, handle bytea)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE d bytea := north_star_internal.task_journal_owned(token, handle); BEGIN
  IF d IS NULL THEN RETURN; END IF;
  DELETE FROM platform.task_journals WHERE token_digest = d; END $$;
REVOKE ALL ON FUNCTION platform.task_journal_close(text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.task_journal_close(text, bytea) TO north_star_runtime;

-- TASKS-SURVIVE-3 (M3): Dismiss. The person who started the Task, or one the
-- caller says may edit the record (the application checks that permission
-- under policy before it calls; the ERP login is trusted with the principal as
-- everywhere), ends an unfinished Task. A step whose outcome is unknown is
-- resolved first by its receipt: a receipt makes it done; none makes it never
-- done when its door writes its receipt with its business write, and unknown
-- otherwise. Nothing is undone. An audit line is written (who, when, labels
-- by outcome), and the journal with its typed values is erased, which frees
-- the starter's count. Returns the audit line's labels; NULL when there is no
-- such journal or the caller may not dismiss it. BATCH-249B (P2): refused
-- ('taskJournal.running') while the journal was touched in the last two
-- minutes: its process may be alive with a step's write in flight, which
-- would commit after a "never" was written. The function is the guard, not
-- the page. BATCH-249E: a refused journal is dismissed at once.
-- BATCH-249F: with refused_only (the starter's restart), NULL unless the
-- journal is recorded refused at its next step when this call locks it: the
-- database, not the page's earlier read, decides.
CREATE FUNCTION platform.task_journal_dismiss(journal uuid, handle bytea, may_edit boolean, dismisser text,
  refused_only boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  p uuid := nullif(current_setting('north_star.principal_id', true), '')::uuid; j platform.task_journals%ROWTYPE;
  pending platform.task_journal_steps%ROWTYPE; done_to integer; unknown_run integer; labels jsonb; BEGIN
  IF t IS NULL OR e IS NULL OR p IS NULL OR journal IS NULL THEN RETURN NULL; END IF;
  IF handle IS NOT NULL AND platform.staff_session_principal(t, e, handle, false, false) IS DISTINCT FROM p THEN
    RETURN NULL; END IF;
  SELECT * INTO j FROM platform.task_journals WHERE journal_id = journal AND tenant_id = t AND environment_id = e FOR UPDATE;
  IF NOT FOUND OR j.next_run >= j.run_count THEN RETURN NULL; END IF;
  IF j.principal_id <> p AND may_edit IS NOT TRUE THEN RETURN NULL; END IF;
  IF refused_only IS TRUE AND j.refused_run IS DISTINCT FROM j.next_run THEN RETURN NULL; END IF;
  -- BATCH-249E: a refused journal is not running: its door answered no.
  IF j.touched_at > clock_timestamp() - interval '2 minutes' AND j.refused_run IS DISTINCT FROM j.next_run THEN
    RAISE EXCEPTION 'taskJournal.running' USING ERRCODE = '55006'; END IF;
  done_to := j.next_run;
  SELECT * INTO pending FROM platform.task_journal_steps s
   WHERE s.token_digest = j.token_digest AND s.run = j.next_run AND s.committed_at IS NULL;
  IF FOUND THEN
    IF EXISTS (SELECT FROM platform.semantic_operation_receipts receipt
                WHERE receipt.tenant_id = j.tenant_id AND receipt.environment_id = j.environment_id
                  AND receipt.principal_id = j.principal_id
                  AND receipt.idempotency_key::text = j.frame -> 'keys' ->> pending.run) THEN
      done_to := pending.run + 1;
    ELSIF j.frame -> 'receipted' -> pending.run IS DISTINCT FROM 'true'::jsonb THEN
      unknown_run := pending.run; END IF; END IF;
  labels := jsonb_build_object(
    'label', j.task_label,
    'done', coalesce((SELECT jsonb_agg(l ORDER BY n) FROM jsonb_array_elements(j.run_labels) WITH ORDINALITY x(l, n)
                       WHERE n <= done_to), '[]'),
    'unknown', coalesce((SELECT jsonb_agg(l ORDER BY n) FROM jsonb_array_elements(j.run_labels) WITH ORDINALITY x(l, n)
                       WHERE n - 1 = unknown_run), '[]'),
    'never', coalesce((SELECT jsonb_agg(l ORDER BY n) FROM jsonb_array_elements(j.run_labels) WITH ORDINALITY x(l, n)
                       WHERE n > done_to AND n - 1 IS DISTINCT FROM unknown_run), '[]'));
  INSERT INTO platform.task_journal_dismissals (tenant_id, environment_id, record_id, action_id, task_label,
      starter_principal_id, starter_name, started_at, dismissed_by, dismisser_name, steps_done, steps_never, steps_unknown)
    VALUES (j.tenant_id, j.environment_id, j.record_id, j.action_id, j.task_label, j.principal_id, j.starter_name,
      j.started_at, p, dismisser, labels -> 'done', labels -> 'never', labels -> 'unknown');
  DELETE FROM platform.task_journals WHERE token_digest = j.token_digest;
  RETURN labels; END $$;
REVOKE ALL ON FUNCTION platform.task_journal_dismiss(uuid, bytea, boolean, text, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.task_journal_dismiss(uuid, bytea, boolean, text, boolean) TO north_star_runtime;

-- What anyone who may open the record sees: who started each unfinished Task
-- on it, when, and which steps are done. Labels only, never a typed value.
-- BATCH-249E: a refused journal is neither uncertain nor running, and its
-- refusal's plain sentence is returned. BATCH-249F: to its starter only (it
-- may name a field or a count the reader may not see); others read that the
-- reason is shown to the starter.
CREATE FUNCTION platform.task_journal_on_record(record text)
RETURNS TABLE (journal_id uuid, action_id text, task_label text, starter_name text, started_by_me boolean,
  started_at timestamptz, release_id text, fence bigint, run_labels jsonb, next_run integer, run_count integer,
  uncertain boolean, started boolean, running boolean, refused_reason text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT j.journal_id, j.action_id, j.task_label, j.starter_name,
         j.principal_id = nullif(current_setting('north_star.principal_id', true), '')::uuid,
         j.started_at, j.release_id, j.fence, j.run_labels, j.next_run, j.run_count,
         j.refused_run IS DISTINCT FROM j.next_run
           AND EXISTS (SELECT FROM platform.task_journal_steps s WHERE s.token_digest = j.token_digest
                  AND s.run = j.next_run AND s.committed_at IS NULL),
         EXISTS (SELECT FROM platform.task_journal_steps s WHERE s.token_digest = j.token_digest),
         j.refused_run IS DISTINCT FROM j.next_run AND j.touched_at > clock_timestamp() - interval '2 minutes',
         CASE WHEN j.refused_run IS DISTINCT FROM j.next_run THEN NULL
              WHEN j.principal_id = nullif(current_setting('north_star.principal_id', true), '')::uuid THEN j.refused_reason
              ELSE 'Its reason is shown to the person who started it.' END
    FROM platform.task_journals j
   WHERE j.tenant_id = north_star_internal.trusted_tenant_id()
     AND j.environment_id = north_star_internal.trusted_environment_id()
     AND j.record_id = record AND j.next_run < j.run_count
   ORDER BY j.started_at $$;
REVOKE ALL ON FUNCTION platform.task_journal_on_record(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.task_journal_on_record(text) TO north_star_runtime;

-- The sweep, for the workflow worker only: erases journals no step of which
-- ever started, an hour after their last touch; finished journals whose erase
-- was cut; and (TASKS-SURVIVE-3) a journal whose first step was written and
-- never committed, a week after its last touch (the Task cookie's life): only
-- when that step's door writes its receipt with its business write and no
-- receipt under its key exists. A journal with a committed step, or with an
-- unknown outcome, is never erased here. Bounded batches; returns a count.
CREATE FUNCTION platform.task_journal_sweep(batch integer)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE n integer; BEGIN
  WITH doomed AS (
    SELECT j.token_digest FROM platform.task_journals j
     WHERE j.next_run = j.run_count
        OR (j.touched_at < clock_timestamp() - interval '1 hour'
            AND NOT EXISTS (SELECT FROM platform.task_journal_steps s WHERE s.token_digest = j.token_digest))
        OR (j.next_run = 0 AND j.touched_at < clock_timestamp() - interval '7 days'
            AND j.frame -> 'receipted' -> 0 = 'true'::jsonb
            AND NOT EXISTS (SELECT FROM platform.semantic_operation_receipts receipt
                             WHERE receipt.tenant_id = j.tenant_id AND receipt.environment_id = j.environment_id
                               AND receipt.principal_id = j.principal_id
                               AND receipt.idempotency_key::text = j.frame -> 'keys' ->> 0))
     ORDER BY j.touched_at LIMIT greatest(1, least(coalesce(batch, 100), 1000))
     FOR UPDATE SKIP LOCKED)
  DELETE FROM platform.task_journals j USING doomed WHERE j.token_digest = doomed.token_digest;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n; END $$;
REVOKE ALL ON FUNCTION platform.task_journal_sweep(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.task_journal_sweep(integer) TO north_star_workflow_worker;

-- Bind parameters (typed values) never reach the server log from the ERP
-- login: the ALTER ROLE lines are in 0213_confirmation_grants.sql, once.
