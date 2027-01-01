-- PROGRAMS-SIGNED-1 (docs/execution/packets/PROGRAMS-SIGNED-1.md): a company's own programs (workflows, and the
-- apps of others through the door) are closed in a store with the real sign-in by ONE word, `programs`, asked in
-- `code_open`. Before it some twenty functions each compared the mode of the store by themselves. Nothing opens
-- here: in such a store each of them answers as it did. To open, one later migration changes the one line of
-- `programs` below, once the owner said so.
--
-- The words of STANDING-YES-1 stand on this one: whatever they say, they are no while programs are closed.
-- Not moved to it, for they do not ask whether programs are open but how a person of such a store proves who
-- they are, and must go on asking after it opened: staff_bind_approval, staff_bind_workflow_decision,
-- staff_bind_retry_decision, staff_guard_workflow_retry and, in workflow_lock_runnable_effect, whether the
-- signed yes stands. The record names the others that stay.
--
-- Three doors had no such question and get one: a run that a record starts, a step that is about to write, and
-- a call of an app. So the word shuts what runs as well, also past the application.
--
-- The table staff_workflow_decision_openings (0276) was a second word for the same thing: whether a person may
-- decide a step of a workflow with their passkey. No migration, command or release ever wrote it. Nothing asks it
-- any more; it stays where it is, empty, until the next re-baseline.

-- Whether a person decides a step of a workflow with their passkey: in a store with the real sign-in, once
-- programs are open there.
CREATE FUNCTION north_star_internal.programs_signed() RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT FROM north_star_internal.staff_store_mode WHERE mode='pilot') AND north_star_internal.code_open('programs') $$;
REVOKE ALL ON FUNCTION north_star_internal.programs_signed() FROM PUBLIC;

DO $$ DECLARE x record; said text; BEGIN
  FOR x IN SELECT * FROM (VALUES
    ('north_star_internal.code_open(text)',
      'SELECT CASE word',
      'SELECT (word = ''programs'' OR north_star_internal.code_open(''programs'')) AND CASE word
    WHEN ''programs'' THEN NOT EXISTS (SELECT FROM north_star_internal.staff_store_mode WHERE mode=''pilot'')'),
    -- What starts one: a clock, an email, a handed-in file. A record starts one by its event alone.
    ('north_star_internal.workflow_clock_set()',
      'EXISTS (SELECT FROM north_star_internal.staff_store_mode WHERE mode = ''pilot'')', 'NOT north_star_internal.code_open(''programs'')'),
    ('north_star_internal.workflow_clock_instance()',
      'EXISTS (SELECT FROM north_star_internal.staff_store_mode WHERE mode = ''pilot'')', 'NOT north_star_internal.code_open(''programs'')'),
    ('north_star_internal.mail_start_set()',
      'EXISTS (SELECT FROM north_star_internal.staff_store_mode WHERE mode = ''pilot'')', 'NOT north_star_internal.code_open(''programs'')'),
    ('north_star_internal.workflow_mail_instance()',
      'EXISTS (SELECT FROM north_star_internal.staff_store_mode WHERE mode = ''pilot'')', 'NOT north_star_internal.code_open(''programs'')'),
    ('platform.mail_start_next()',
      'EXISTS (SELECT FROM north_star_internal.staff_store_mode WHERE mode = ''pilot'')', 'NOT north_star_internal.code_open(''programs'')'),
    ('north_star_internal.file_start_set()',
      'EXISTS (SELECT FROM north_star_internal.staff_store_mode WHERE mode = ''pilot'')', 'NOT north_star_internal.code_open(''programs'')'),
    ('north_star_internal.workflow_file_instance()',
      'EXISTS (SELECT FROM north_star_internal.staff_store_mode WHERE mode = ''pilot'')', 'NOT north_star_internal.code_open(''programs'')'),
    ('platform.file_start_next()',
      'EXISTS (SELECT FROM north_star_internal.staff_store_mode WHERE mode = ''pilot'')', 'NOT north_star_internal.code_open(''programs'')'),
    -- What a person reads of them, answers, stops and lets go on.
    ('north_star_internal.workflow_answerable(uuid,text)',
      'EXISTS (SELECT FROM north_star_internal.staff_store_mode WHERE mode=''pilot'')', 'NOT north_star_internal.code_open(''programs'')'),
    ('platform.workflow_proposal_rows(uuid,uuid,uuid,integer)',
      'NOT EXISTS (SELECT FROM north_star_internal.staff_store_mode WHERE mode=''pilot'')', 'north_star_internal.code_open(''programs'')'),
    ('platform.workflow_run_rows(uuid,uuid,uuid,integer,boolean)',
      'NOT EXISTS (SELECT FROM north_star_internal.staff_store_mode WHERE mode=''pilot'')', 'north_star_internal.code_open(''programs'')'),
    ('platform.workflow_standing(uuid)',
      'NOT EXISTS (SELECT FROM north_star_internal.staff_store_mode WHERE mode=''pilot'')', 'north_star_internal.code_open(''programs'')'),
    ('platform.workflow_may_stop()',
      'NOT EXISTS (SELECT FROM north_star_internal.staff_store_mode WHERE mode=''pilot'')', 'north_star_internal.code_open(''programs'')'),
    ('platform.workflow_stop_run(uuid)',
      'EXISTS (SELECT FROM north_star_internal.staff_store_mode WHERE mode=''pilot'')', 'NOT north_star_internal.code_open(''programs'')'),
    ('platform.workflow_try_again(uuid)',
      'EXISTS (SELECT FROM north_star_internal.staff_store_mode WHERE mode=''pilot'')', 'NOT north_star_internal.code_open(''programs'')'),
    ('platform.workflow_asked_rows(uuid,uuid,uuid)',
      'NOT EXISTS (SELECT FROM north_star_internal.staff_store_mode WHERE mode=''pilot'')', 'north_star_internal.code_open(''programs'')'),
    -- Runs that waited for their turn: none begins and none wakes. Nothing is refused, for a pass goes on after it.
    ('platform.workflow_resume_capacity()',
      'IF NOT FOUND THEN RETURN 0; END IF;', 'IF NOT FOUND OR NOT north_star_internal.code_open(''programs'') THEN RETURN 0; END IF;'),
    -- An approver ends a run that stands still, or lets it go on with a new version (0192).
    ('platform.workflow_apply_remedy(uuid,bigint,bigint,text,integer)',
      'OR principal IS NULL OR request IS NULL', 'OR principal IS NULL OR request IS NULL OR NOT north_star_internal.code_open(''programs'')'),
    -- A step that is about to write. The question of 0276, whether the signed yes stands, is asked before it.
    ('platform.workflow_lock_runnable_effect(uuid,uuid,uuid,bigint,uuid)',
      '  RETURN true; END', '  RETURN north_star_internal.code_open(''programs''); END'),
    -- A step that a workflow does itself after a yes: who may sign that yes, and what stands on their list.
    ('north_star_internal.staff_workflow_deciders(uuid,uuid,uuid,text,jsonb,uuid)',
      'IF NOT EXISTS (SELECT FROM north_star_internal.staff_workflow_decision_openings o WHERE (o.tenant_id,o.environment_id)=(t,e))', 'IF NOT north_star_internal.programs_signed()'),
    ('north_star_internal.staff_workflow_choices(uuid,uuid,uuid)',
      'FROM north_star_internal.staff_workflow_decision_openings o', 'FROM (SELECT t AS tenant_id,e AS environment_id WHERE north_star_internal.programs_signed()) o'),
    -- A call of an app, when it knocks and when it is answered.
    ('platform.connection_call_open(uuid,bytea,bytea)',
      'IF k.key_id IS NULL OR c.status <> ''active'' THEN', 'IF k.key_id IS NULL OR c.status <> ''active'' OR NOT north_star_internal.code_open(''programs'') THEN'),
    ('platform.connection_pass_take(text,bytea)',
      'IF x.call_id IS NULL OR', 'IF x.call_id IS NULL OR NOT north_star_internal.code_open(''programs'') OR'),
    -- What an app of others asks a person for.
    ('platform.program_ask_rows(uuid,uuid,uuid,integer)',
      'NOT EXISTS (SELECT FROM north_star_internal.staff_store_mode WHERE mode = ''pilot'')', 'north_star_internal.code_open(''programs'')'),
    -- Writing an app down and letting it in: until now in a store claimed for the demo alone. One that nobody
    -- has claimed stays closed.
    ('platform.program_app_put(uuid,uuid,text,text,text)',
      'NOT EXISTS (SELECT FROM north_star_internal.staff_store_mode WHERE mode = ''demo'')', 'NOT north_star_internal.program_apps_open()'),
    ('north_star_internal.connection_staff_terms(uuid,uuid,uuid,uuid,text,text,uuid)',
      'NOT EXISTS (SELECT FROM north_star_internal.staff_store_mode WHERE mode = ''demo'')', 'NOT north_star_internal.program_apps_open()'),
    -- The words a person signs name the store they are in, as the first yes of any connection does.
    ('north_star_internal.connection_staff_terms(uuid,uuid,uuid,uuid,text,text,uuid)',
      '''mode'', ''demo'', ''label'', ''Let the app ''', '''mode'', (SELECT mode FROM north_star_internal.staff_store_mode), ''label'', ''Let the app '''),
    ('north_star_internal.connection_staff_terms_general(uuid,uuid,uuid,uuid,text,text,uuid)',
      'NOT EXISTS (SELECT FROM north_star_internal.staff_store_mode WHERE mode = ''demo'')', 'NOT EXISTS (SELECT FROM north_star_internal.staff_store_mode WHERE mode = ''demo'')
    AND NOT (north_star_internal.program_apps_open() AND EXISTS (SELECT FROM platform.connection_programs q WHERE (q.tenant_id,q.environment_id,q.company_id,q.connection_id)=(t,e,c,target)))'),
    ('north_star_internal.connection_staff_terms_general(uuid,uuid,uuid,uuid,text,text,uuid)',
      '''mode'',''demo'')', '''mode'',(SELECT mode FROM north_star_internal.staff_store_mode))')
  ) AS v(routine, was, becomes) LOOP
    said := pg_catalog.pg_get_functiondef(x.routine::regprocedure);
    IF length(said) - length(replace(said, x.was, '')) IS DISTINCT FROM length(x.was) THEN
      RAISE EXCEPTION 'programs: % no longer asks what is exchanged here', x.routine; END IF;
    EXECUTE replace(said, x.was, x.becomes); END LOOP; END $$;

COMMENT ON TABLE north_star_internal.staff_workflow_decision_openings IS
  'Asked by nothing since the word programs of code_open (PROGRAMS-SIGNED-1). A row here opens nothing. It goes with the next re-baseline.';

-- No run begins while programs are closed, whoever claims it and whatever started it. This is a wall and not an
-- answer: it refuses the whole claim. `staff programs` asks the word before its pass and never meets it.
CREATE FUNCTION north_star_internal.programs_begin() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp SECURITY DEFINER AS $$ BEGIN
  IF NOT north_star_internal.code_open('programs') THEN RAISE EXCEPTION 'programs.closed' USING ERRCODE = '42501'; END IF;
  RETURN NEW; END $$;
REVOKE ALL ON FUNCTION north_star_internal.programs_begin() FROM PUBLIC;
-- After those of a clock, an email and a file, whose own words come first.
CREATE TRIGGER zz_programs_begin BEFORE INSERT ON platform.workflow_instances
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.programs_begin();

-- Whether an app of others may be written down and let in here. A store that nobody has claimed is neither.
CREATE FUNCTION north_star_internal.program_apps_open() RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT north_star_internal.code_open('programs') AND EXISTS (SELECT FROM north_star_internal.staff_store_mode) $$;
REVOKE ALL ON FUNCTION north_star_internal.program_apps_open() FROM PUBLIC;

-- What the application asks before it says something of programs: whether they are open here, and whether what
-- a workflow does itself after a yes, and going on after a new version, take a passkey on Decisions.
CREATE FUNCTION platform.programs_here() RETURNS TABLE (open boolean, signs boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT north_star_internal.code_open('programs'), EXISTS (SELECT FROM north_star_internal.staff_store_mode WHERE mode='pilot') $$;
REVOKE ALL ON FUNCTION platform.programs_here() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.programs_here() TO north_star_runtime, north_star_workflow_worker;

-- The words that a workflow was compiled against, kept beside their digest. The program goes on with these
-- after we changed a line of ours; what a call may be is judged by the version (`sdk_version`) and at each call.
ALTER TABLE platform.workflow_definitions ADD COLUMN sdk_words text
  CHECK (sdk_words IS NULL OR encode(sha256(convert_to(sdk_words,'UTF8')),'hex') = sdk_digest);
INSERT INTO north_star_internal.erasing_columns(schema_name,table_name,column_name,answer) VALUES ('platform','workflow_definitions','sdk_words','none');
-- What changed in the words is no change of the program that an owner signed for (0498).
DO $$ DECLARE said text; was constant text := 'sdk_digest,'; BEGIN
  said := pg_catalog.pg_get_functiondef('north_star_internal.standing_program_digest(uuid,uuid,uuid,text)'::regprocedure);
  IF length(said) - length(replace(said, was, '')) IS DISTINCT FROM length(was) THEN RAISE EXCEPTION 'programs: the digest of a program is built in another way'; END IF;
  EXECUTE replace(said, was, was || 'sdk_words,'); END $$;

-- What an approval is bound to, of each workflow of a release: one place, for the terms a person signs and for
-- the row of the approval. The terms of 0055 had another, shorter list: of a workflow that a record, a clock or a
-- file starts the two never agreed, so no approval was recorded in a store with the real sign-in, of that release
-- and of every one after it.
CREATE FUNCTION north_star_internal.workflow_approval_bindings(t uuid, e uuid, evidence uuid, release uuid, root text) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT jsonb_object_agg(d.workflow_id, jsonb_build_object('digest', v.binding_digest, 'eventType', d.event_type, 'unattendedOperations', v.unattended_operations)
      || CASE WHEN d.record_type IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('recordType', d.record_type) END
      || CASE WHEN d.to_state IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('toState', d.to_state)
           || CASE WHEN d.from_state IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('fromState', d.from_state) END END
      || CASE WHEN d.fact_id IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('factId', d.fact_id) END
      || CASE WHEN d.field_id IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('fieldId', d.field_id, 'schedule', d.schedule) END
      || CASE WHEN d.condition IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('condition', d.condition) END
      || CASE WHEN d.clock IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('clock', d.clock) END
      || CASE WHEN d.mail IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('mail', d.mail) END)
    FROM platform.workflow_verification_evidence v
    JOIN platform.workflow_definitions d ON (d.tenant_id, d.environment_id, d.release_id, d.workflow_id)
        = (v.tenant_id, v.environment_id, v.verified_release_id, v.workflow_id) AND v.binding_digest = platform.workflow_definition_digest(d)
    JOIN platform.tenant_releases r ON (r.tenant_id, r.environment_id, r.release_id, r.verification_evidence_id, r.content_hash)
        = (v.tenant_id, v.environment_id, v.verified_release_id, v.verification_evidence_id, v.verified_release_root)
   WHERE (v.tenant_id, v.environment_id, v.verification_evidence_id, v.verified_release_id, v.verified_release_root) = (t, e, evidence, release, root) $$;

CREATE OR REPLACE FUNCTION platform.workflow_bind_release_approval() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  NEW.workflow_definition_bindings := north_star_internal.workflow_approval_bindings(NEW.tenant_id, NEW.environment_id,
    NEW.verification_evidence_id, NEW.target_release_id, encode(NEW.target_manifest_root, 'hex'));
  RETURN NEW; END $$;

-- What a program does, its sample runs and its whole text, as they were made from this release by whoever verified
-- it. No login of the application writes that row. In the demo nobody approves a workflow without it; what a person
-- signed on Decisions named the workflow alone. Only what is new, or another than in the live release, is told.
ALTER TABLE platform.workflow_verification_evidence ADD COLUMN review_words text;
INSERT INTO north_star_internal.erasing_columns(schema_name,table_name,column_name,answer) VALUES ('platform','workflow_verification_evidence','review_words','none');
-- A program whose text cannot be found is signed by nobody: there are no terms then.
CREATE FUNCTION north_star_internal.workflow_words_to_sign(t uuid, e uuid, evidence uuid, release uuid, live uuid) RETURNS text
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$ DECLARE said text; missing boolean; BEGIN
  SELECT string_agg('The workflow ' || d.workflow_id || E'\n\n' || x.words, E'\n\n' ORDER BY d.workflow_id), bool_or(x.words IS NULL) INTO said, missing
    FROM platform.workflow_verification_evidence v
    JOIN platform.workflow_definitions d ON (d.tenant_id, d.environment_id, d.release_id, d.workflow_id) = (v.tenant_id, v.environment_id, v.verified_release_id, v.workflow_id)
    CROSS JOIN LATERAL (SELECT nullif(btrim(coalesce(v.review_words, (SELECT convert_from(b.bundle, 'UTF8')::jsonb->>'body'
      FROM platform.workflow_body_blobs b WHERE (b.tenant_id, b.environment_id, b.body_digest) = (t, e, d.body_digest)))), '') AS words) x
    LEFT JOIN platform.workflow_definitions was ON (was.tenant_id, was.environment_id, was.release_id, was.workflow_id) = (t, e, live, d.workflow_id)
   WHERE (v.tenant_id, v.environment_id, v.verification_evidence_id, v.verified_release_id) = (t, e, evidence, release)
     AND (was.workflow_id IS NULL OR to_jsonb(d) - '{release_id,executable,executable_digest,sdk_digest,sdk_words,engine_build,host_version,sdk_version,drawn}'::text[]
       IS DISTINCT FROM to_jsonb(was) - '{release_id,executable,executable_digest,sdk_digest,sdk_words,engine_build,host_version,sdk_version,drawn}'::text[]);
  IF missing THEN RAISE EXCEPTION 'the text of a program cannot be found, so nobody can sign for it'; END IF;
  RETURN said; END $$;
REVOKE ALL ON FUNCTION north_star_internal.workflow_approval_bindings(uuid,uuid,uuid,uuid,text), north_star_internal.workflow_words_to_sign(uuid,uuid,uuid,uuid,uuid) FROM PUBLIC;
DO $$ DECLARE said text; was constant text := $was$'workflowDefinitions',(SELECT jsonb_object_agg(d.workflow_id, jsonb_build_object('digest',we.binding_digest,
      'eventType',d.event_type,'unattendedOperations',we.unattended_operations)) FROM platform.workflow_verification_evidence we
      JOIN platform.workflow_definitions d ON (d.tenant_id,d.environment_id,d.release_id,d.workflow_id) =
        (we.tenant_id,we.environment_id,we.verified_release_id,we.workflow_id) AND we.binding_digest=platform.workflow_definition_digest(d)
      WHERE (we.tenant_id,we.environment_id,we.verification_evidence_id,we.verified_release_id,we.verified_release_root) =
        (r.tenant_id,r.environment_id,r.verification_evidence_id,r.release_id,r.content_hash)),$was$; BEGIN
  said := pg_catalog.pg_get_functiondef((SELECT p.oid FROM pg_proc p WHERE p.pronamespace = 'north_star_internal'::regnamespace AND p.proname = 'staff_release_terms'));
  IF length(said) - length(replace(said, was, '')) IS DISTINCT FROM length(was) THEN RAISE EXCEPTION 'programs: the terms of a release are built in another way'; END IF;
  EXECUTE replace(said, was, $now$'workflowDefinitions',north_star_internal.workflow_approval_bindings(r.tenant_id,r.environment_id,r.verification_evidence_id,r.release_id,r.content_hash),
    'whatItsProgramsDo',north_star_internal.workflow_words_to_sign(r.tenant_id,r.environment_id,r.verification_evidence_id,r.release_id,a.release_id),$now$); END $$;

-- A run that failed (a right that was lost, a lost connection) goes on where it stood once somebody says so. In a
-- store with the real sign-in that could not happen at all: the guard of 0055 asks for a signed Retry, and a
-- Retry was of a new version alone. Now a Retry is of such a run too, in words of its own, and there is no other
-- way there: the press on a page is for a store without passkeys.
CREATE FUNCTION north_star_internal.workflow_goes_on(run uuid, person uuid) RETURNS boolean
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); r platform.workflow_runs; i platform.workflow_instances; BEGIN
  SELECT x.* INTO r FROM platform.workflow_runs x WHERE (x.tenant_id,x.environment_id,x.run_id)=(t,e,run) FOR UPDATE;
  SELECT x.* INTO i FROM platform.workflow_instances x WHERE (x.tenant_id,x.environment_id,x.instance_id)=(t,e,r.instance_id);
  IF r.run_id IS NULL OR NOT north_star_internal.workflow_may_go_on(r.status,r.reason) OR NOT north_star_internal.workflow_run_stands(r)
     OR north_star_internal.workflow_begun_for_gone(i) OR NOT platform.workflow_may_stop() THEN RETURN false; END IF;
  INSERT INTO platform.workflow_journal (tenant_id,environment_id,run_id,cursor,kind,canonical_bytes) VALUES (t,e,run,0,'CONTROL',
    convert_to(format('{"fence":"%s","operator":"%s","reason":"goes-on"}',r.execution_fence,person),'UTF8'));
  UPDATE platform.workflow_runs x SET status='RUNNABLE', reason=NULL WHERE (x.tenant_id,x.environment_id,x.run_id)=(t,e,run);
  RETURN true; END $$;
REVOKE ALL ON FUNCTION north_star_internal.workflow_goes_on(uuid,uuid) FROM PUBLIC;
-- Why it stood still, in the words its page has (`run-ends.ts`; `workflow-wait-day` compares the two).
CREATE FUNCTION north_star_internal.workflow_stood_for(reason text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$ SELECT CASE reason
    WHEN 'kept-failing' THEN 'A step was tried ten times and did not get through, for a reason that is not the workflow’s own.'
    WHEN 'WAITS_FOR_DAY_NO_CALENDAR' THEN 'It waited for a day while this company had no calendar, so nobody could say which day it was there. Whoever runs this system sets the company’s time zone and the start of its day.'
    WHEN 'host-watchdog-expired' THEN 'Its program did not answer in time.'
    WHEN 'current-policy-refused' THEN 'The role of the workflow does not let it do this, or it has none, or who approved it may not. The list of clocks says which.'
    WHEN 'clock-person-no-right' THEN 'Whose clock or start began it does not have a right it needs, may not read the mailbox or open the file it began at, or is no longer in this company.'
    WHEN 'company-query-gave-no-rows' THEN 'A query of your own that it reads gave no rows. Open it under “Your calculations and queries” to see why.'
    WHEN 'no-reader-of-papers' THEN 'Papers are not read here yet: nobody has set up a reader of files.'
    WHEN 'approval-no-longer-stands' THEN 'The yes it had for this step no longer stands.'
    ELSE 'A step was refused by the record or the list it was for. Look at what it was about to do, and put that right first.' END $$;
REVOKE ALL ON FUNCTION north_star_internal.workflow_stood_for(text) FROM PUBLIC;
DROP TRIGGER staff_workflow_retry ON platform.workflow_runs;
CREATE TRIGGER staff_workflow_retry BEFORE UPDATE OF execution_fence, status ON platform.workflow_runs FOR EACH ROW
  WHEN (OLD.execution_fence <> NEW.execution_fence OR (OLD.status IN ('SUSPENDED','QUARANTINED') AND NEW.status = 'RUNNABLE'))
  EXECUTE FUNCTION north_star_internal.staff_guard_workflow_retry();
DO $$ DECLARE x record; said text; BEGIN
  FOR x IN SELECT * FROM (VALUES
    ('staff_retry_terms', 'SELECT jsonb_build_object(''run'',r.run_id', 'SELECT CASE WHEN p.fence=r.execution_fence THEN jsonb_build_object(''stoodStillFor'',north_star_internal.workflow_stood_for(r.reason),
      ''whatHappens'',''It goes on where it stood. What it did before is not done again. Every further step asks the rights of today.'') ELSE ''{}''::jsonb END || jsonb_build_object(''run'',r.run_id'),
    ('staff_retry_terms', 'AND r.status=''SUSPENDED'' AND r.reason=''stale-release-pin'' AND p.fence>r.execution_fence', 'AND north_star_internal.code_open(''programs'') AND (r.status=''SUSPENDED'' AND r.reason=''stale-release-pin'' AND p.fence>r.execution_fence
      OR north_star_internal.workflow_may_go_on(r.status,r.reason) AND p.fence=r.execution_fence AND NOT north_star_internal.workflow_begun_for_gone(i))'),
    ('staff_retry_choices', 'AND r.status=''SUSPENDED''', 'AND north_star_internal.code_open(''programs'') AND (r.status=''SUSPENDED'' OR north_star_internal.workflow_may_go_on(r.status,r.reason))'),
    -- A workflow that fails at each record makes 64 failed runs in half an hour, and so many of the newest decisions
    -- are listed. So a Retry has sixteen places of its own after the others, as the steps of a workflow have.
    ('staff_review_choices', 'told integer := 0;', 'told integer := 0; again integer := 0;'),
    ('staff_review_choices', 'NOT IN (''approver'',''workflow'')', 'NOT IN (''approver'',''workflow'',''retry'')'),
    ('staff_review_choices', 'FROM c WHERE c.kind=''workflow'')', 'FROM c WHERE c.kind IN (''workflow'',''retry''))'),
    ('staff_review_choices', 'ORDER BY x.kind=''approver'',x.kind=''workflow'',', 'ORDER BY x.kind=''approver'',x.kind=''workflow'',x.kind=''retry'','),
    ('staff_review_choices', 'CONTINUE WHEN', 'CONTINUE WHEN choice.kind=''retry'' AND again>=16; CONTINUE WHEN'),
    ('staff_review_choices', 'THEN steps := steps+1;', 'THEN steps := steps+1; ELSIF choice.kind=''retry'' THEN again := again+1;'),
    ('staff_consume_retry', 'IF NOT platform.workflow_apply_remedy(', 'IF target->>''previousFence''=target->>''fence'' THEN
      IF NOT north_star_internal.workflow_goes_on((target->>''run'')::uuid,proof.principal_id) THEN RAISE EXCEPTION ''reviewed workflow Retry is unavailable''; END IF;
      CONTINUE; END IF;
    IF NOT platform.workflow_apply_remedy('),
    ('staff_guard_workflow_retry', 'AND OLD.status=''SUSPENDED'' AND NEW.status=''RUNNABLE'' AND NEW.execution_fence>OLD.execution_fence)', 'AND NEW.status=''RUNNABLE'' AND (OLD.status=''SUSPENDED'' AND NEW.execution_fence>OLD.execution_fence
        OR NEW.execution_fence=OLD.execution_fence AND north_star_internal.workflow_may_go_on(OLD.status,OLD.reason)))'),
    ('workflow_try_again', 'IF NOT north_star_internal.code_open(''programs'') THEN', 'IF NOT north_star_internal.code_open(''programs'') OR north_star_internal.programs_signed() THEN')
  ) AS v(routine, was, becomes) LOOP
    said := pg_catalog.pg_get_functiondef((SELECT p.oid FROM pg_proc p WHERE p.pronamespace IN ('platform'::regnamespace,'north_star_internal'::regnamespace) AND p.proname = x.routine));
    IF length(said) - length(replace(said, x.was, '')) IS DISTINCT FROM length(x.was) THEN
      RAISE EXCEPTION 'programs: % no longer asks what is exchanged here', x.routine; END IF;
    EXECUTE replace(said, x.was, x.becomes); END LOOP; END $$;
