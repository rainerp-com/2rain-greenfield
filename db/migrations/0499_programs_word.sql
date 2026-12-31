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
-- decide a step of a workflow with their passkey. No migration, command or release ever wrote it. It goes.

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

DROP TABLE north_star_internal.staff_workflow_decision_openings;
DELETE FROM north_star_internal.erasing_columns WHERE table_name = 'staff_workflow_decision_openings';
DELETE FROM north_star_internal.erasing_tables WHERE table_name = 'staff_workflow_decision_openings';

-- No run begins while programs are closed, whoever claims it and whatever started it.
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
