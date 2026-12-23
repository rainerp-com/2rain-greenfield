-- DAILY-STEP (docs/design-notes/BILL-RUN.md §4; its read's changes 1, 2, 8, 14, 15,
-- 17, 24; ADR-0073 "Standing authority"): "every day, for each record where X is due,
-- do Y", built switched off.
--
--   1. One row per run, record and step. The run (an occurrence, 0143) only lists.
--      Each row is then its own short piece of work under its own lease, so one
--      failure never stops the rest and a second worker or run is harmless.
--   2. `standing_work_leased` accepts such an item as leased work. Everything 0245
--      asks of a run it asks here too: the authority, the holder's live rights, the
--      company, the listed operation. An item also carries out its own step only.
--   3. A pause, an end and a suspension stop items as they stop occurrences. A lost
--      right, or an owner's Stop, stops the items and pauses that one schedule.
--
-- Nothing here is switched on: no kind of work is registered and no host runs one.
-- The table has no grants. Only the worker login may execute the functions below.
-- Lock order: 0245's (policy epoch, account, authority, schedule, work). A claim
-- skips what another transaction holds, so it never waits.

CREATE TABLE platform.daily_items (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL,
  schedule_id uuid NOT NULL, occurrence_key date NOT NULL,
  record_id uuid NOT NULL,
  -- The one operation the item carries out.
  step text NOT NULL CHECK (step ~ '^[a-z][a-z0-9.]*:operation\.[a-z0-9_.-]+$' AND length(step) <= 200),
  item_id uuid NOT NULL DEFAULT gen_random_uuid(),
  -- The yes it was listed under; another yes never carries it.
  authority_id uuid NOT NULL,
  -- What makes the record due, never the day: the request key is made from it.
  because text NOT NULL CHECK (length(because) BETWEEN 1 AND 200),
  state text NOT NULL DEFAULT 'waiting' CHECK (state IN ('waiting','claimed','done','nothing','failed','stopped')),
  reason text CHECK (length(reason) BETWEEN 1 AND 500),
  -- The operation's input as first tried; a retry sends the same bytes.
  request jsonb CHECK (octet_length(request::text) <= 65536),
  result jsonb CHECK (jsonb_typeof(result) = 'object' AND octet_length(result::text) <= 4096),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  lease_token uuid, lease_until timestamptz,
  -- Set on work under way when its run is stopped: this lease is the last.
  stop_on_expiry text CHECK (length(stop_on_expiry) BETWEEN 1 AND 500),
  listed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  finished_at timestamptz,
  CONSTRAINT daily_items_once PRIMARY KEY (tenant_id, environment_id, schedule_id, occurrence_key, record_id, step),
  CONSTRAINT daily_items_id UNIQUE (tenant_id, environment_id, item_id),
  FOREIGN KEY (tenant_id, environment_id, company_id, schedule_id)
    REFERENCES platform.schedules (tenant_id, environment_id, company_id, schedule_id),
  FOREIGN KEY (tenant_id, environment_id, schedule_id, occurrence_key) REFERENCES platform.schedule_occurrences,
  FOREIGN KEY (tenant_id, environment_id, authority_id) REFERENCES platform.standing_authorities,
  CONSTRAINT daily_items_lease CHECK ((state = 'claimed') = (lease_token IS NOT NULL AND lease_until IS NOT NULL)),
  CONSTRAINT daily_items_finished CHECK ((state IN ('done','nothing','failed','stopped')) = (finished_at IS NOT NULL)),
  CONSTRAINT daily_items_reason CHECK (state NOT IN ('nothing','failed','stopped') OR reason IS NOT NULL)
);
-- At most one unfinished item per company, record and step, across all days.
CREATE UNIQUE INDEX daily_items_one_open ON platform.daily_items
  (tenant_id, environment_id, company_id, step, record_id) WHERE state IN ('waiting','claimed');
CREATE INDEX daily_items_next ON platform.daily_items
  (tenant_id, environment_id, occurrence_key, record_id) WHERE state IN ('waiting','claimed');
CREATE INDEX daily_items_authority ON platform.daily_items
  (tenant_id, environment_id, authority_id) WHERE state IN ('waiting','claimed');

ALTER TABLE platform.daily_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.daily_items FORCE ROW LEVEL SECURITY;
REVOKE ALL ON platform.daily_items FROM PUBLIC, north_star_runtime, north_star_workflow_worker;

CREATE FUNCTION north_star_internal.daily_item_final() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF OLD.state IN ('done','nothing','failed','stopped') THEN RAISE EXCEPTION 'daily.itemFinal'; END IF;
  IF to_jsonb(NEW) - '{state,reason,request,result,attempts,lease_token,lease_until,stop_on_expiry,finished_at}'::text[]
      IS DISTINCT FROM to_jsonb(OLD) - '{state,reason,request,result,attempts,lease_token,lease_until,stop_on_expiry,finished_at}'::text[]
    OR (OLD.request IS NOT NULL AND NEW.request IS DISTINCT FROM OLD.request)
    OR (OLD.stop_on_expiry IS NOT NULL AND NEW.stop_on_expiry IS DISTINCT FROM OLD.stop_on_expiry)
    THEN RAISE EXCEPTION 'daily.itemFixed'; END IF;
  RETURN NEW; END $$;
CREATE TRIGGER daily_items_final BEFORE UPDATE ON platform.daily_items
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.daily_item_final();
CREATE TRIGGER daily_items_no_delete BEFORE DELETE ON platform.daily_items
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.schedule_no_delete();
CREATE TRIGGER daily_items_no_truncate BEFORE TRUNCATE ON platform.daily_items
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.schedule_no_delete();

-- 0245's question keeps its text under a name of its own; the one question in front of
-- it now knows two kinds of work. An item is leased while it is claimed under the
-- current token, not expired, listed under this very authority, not told to stop, and
-- its schedule still stands.
ALTER FUNCTION north_star_internal.standing_work_leased(platform.standing_authorities, text, uuid, boolean)
  RENAME TO standing_occurrence_leased;
CREATE FUNCTION north_star_internal.standing_work_leased(a platform.standing_authorities, work text, token uuid, hold boolean)
RETURNS boolean LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF token IS NULL OR work IS NULL THEN RETURN false; END IF;
  IF work NOT LIKE 'item:%' THEN RETURN north_star_internal.standing_occurrence_leased(a, work, token, hold); END IF;
  IF hold THEN
    PERFORM 1 FROM platform.schedules s WHERE (s.tenant_id, s.environment_id, s.company_id, s.schedule_id)
      = (a.tenant_id, a.environment_id, a.company_id, a.schedule_id) FOR SHARE;
    PERFORM 1 FROM platform.daily_items i WHERE (i.tenant_id, i.environment_id, i.item_id::text)
      = (a.tenant_id, a.environment_id, substr(work, 6)) FOR SHARE; END IF;
  RETURN EXISTS (SELECT FROM platform.daily_items i
    JOIN platform.schedules s USING (tenant_id, environment_id, company_id, schedule_id)
    WHERE (i.tenant_id, i.environment_id, i.company_id, i.schedule_id) = (a.tenant_id, a.environment_id, a.company_id, a.schedule_id)
      AND i.item_id::text = substr(work, 6)
      AND i.authority_id = a.authority_id
      AND i.state = 'claimed' AND i.lease_token = token
      AND i.stop_on_expiry IS NULL
      AND i.lease_until > greatest(s.due_floor, clock_timestamp())
      AND (s.state = 'active' OR (s.state = 'ended' AND NOT s.owner_ended))); END $$;

-- An item's accepted write is its own step, whatever else the authority lists. The
-- guard of 0245 on the same row decides everything else.
CREATE FUNCTION north_star_internal.standing_step_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF NOT EXISTS (SELECT FROM platform.daily_items i WHERE (i.tenant_id, i.environment_id, i.step) = (NEW.tenant_id, NEW.environment_id, NEW.action_id)
      AND i.item_id::text = substr(current_setting('north_star.standing_work', true), 6))
    THEN RAISE EXCEPTION 'standing.otherStep'; END IF;
  RETURN NEW; END $$;
CREATE TRIGGER standing_step_guard BEFORE INSERT ON platform.trust_action_invocations FOR EACH ROW
  WHEN (NEW.outcome = 'SUCCEEDED' AND current_setting('north_star.standing_work', true) LIKE 'item:%')
  EXECUTE FUNCTION north_star_internal.standing_step_guard();

-- A run's transaction that holds an accepted write's audit row says so, for the check
-- at its commit (request-context.ts). The setting is the transaction's own: it goes
-- when the row goes, a savepoint taken back included.
CREATE FUNCTION north_star_internal.standing_write_recorded() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  PERFORM set_config('north_star.standing_recorded', 'yes', true);
  RETURN NULL; END $$;
CREATE TRIGGER standing_write_recorded AFTER INSERT ON platform.trust_action_invocations FOR EACH ROW
  WHEN (NEW.outcome = 'SUCCEEDED' AND current_setting('north_star.standing_authority_id', true) <> '')
  EXECUTE FUNCTION north_star_internal.standing_write_recorded();

CREATE FUNCTION north_star_internal.daily_stop_words(code text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT 'Stopped: ' || CASE code
    WHEN 'right' THEN 'the owner this work was done for no longer has a right it needs.'
    WHEN 'company' THEN 'the owner this work was done for no longer has access to this company.'
    WHEN 'seat' THEN 'the person this work was done for is no longer an owner.'
    WHEN 'account' THEN 'the account of the owner this work was done for is not active.'
    WHEN 'executor' THEN 'the AI employee this work was given to is switched off.'
    WHEN 'owner' THEN 'an owner took back the permission for this work.'
    WHEN 'replaced' THEN 'a newer permission replaced the one this was listed under.'
    WHEN 'paused' THEN 'the schedule was paused.'
    WHEN 'ended' THEN 'the schedule was ended.'
    ELSE 'the schedule was suspended.' END
$$;

-- BILL-RUN read, change 15: what waits is stopped now. Work under way may still say
-- how it ended, but its lease is the last, even after a quick resume (0162's rule).
CREATE FUNCTION north_star_internal.daily_items_stop(t uuid, e uuid, schedule uuid, authority uuid, code text) RETURNS void
LANGUAGE sql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
  UPDATE platform.daily_items i SET state = 'stopped', reason = north_star_internal.daily_stop_words(code), finished_at = clock_timestamp()
    WHERE (i.tenant_id, i.environment_id, i.schedule_id, i.state) = (t, e, schedule, 'waiting')
      AND (authority IS NULL OR i.authority_id = authority);
  UPDATE platform.daily_items i SET stop_on_expiry = north_star_internal.daily_stop_words(code)
    WHERE (i.tenant_id, i.environment_id, i.schedule_id, i.state) = (t, e, schedule, 'claimed')
      AND (authority IS NULL OR i.authority_id = authority) AND i.stop_on_expiry IS NULL;
$$;
CREATE FUNCTION north_star_internal.daily_items_follow_schedule() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  PERFORM north_star_internal.daily_items_stop(NEW.tenant_id, NEW.environment_id, NEW.schedule_id, NULL, NEW.state);
  RETURN NULL; END $$;
CREATE TRIGGER daily_items_follow_schedule AFTER UPDATE ON platform.schedules FOR EACH ROW
  WHEN ((NEW.state IS DISTINCT FROM OLD.state AND NEW.state IN ('paused','suspended')) OR (NEW.owner_ended AND NOT OLD.owner_ended))
  EXECUTE FUNCTION north_star_internal.daily_items_follow_schedule();

-- Why no authority carries this work any more, and what follows from it, decided here
-- from the rows and never on the worker's word; null while one does. Lost or taken
-- back: the schedule is suspended, this one only, and nothing starts it again by
-- itself. Never given, or given for an earlier text of the schedule: nothing is
-- paused, the run is withheld and tomorrow's asks again.
CREATE FUNCTION north_star_internal.daily_lapse(t uuid, e uuid, c uuid, schedule uuid, authority uuid) RETURNS text
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE s platform.schedules; a platform.standing_authorities; code text; BEGIN
  SELECT * INTO s FROM platform.schedules x
    WHERE (x.tenant_id, x.environment_id, x.company_id, x.schedule_id) = (t, e, c, schedule) FOR UPDATE;
  IF NOT FOUND THEN RETURN 'schedule'; END IF;
  IF s.state IN ('paused','suspended') OR s.owner_ended THEN RETURN s.state; END IF;
  SELECT * INTO a FROM platform.standing_authorities x WHERE (x.tenant_id, x.environment_id, x.company_id, x.schedule_id) = (t, e, c, schedule)
      AND CASE WHEN authority IS NOT NULL THEN x.authority_id = authority
        ELSE x.schedule_revision = s.revision AND x.granted_at IS NOT NULL END
    ORDER BY (x.state = 'live') DESC, x.granted_at DESC LIMIT 1;
  IF NOT FOUND THEN RETURN CASE WHEN EXISTS (SELECT FROM platform.standing_authorities x
      WHERE (x.tenant_id, x.environment_id, x.schedule_id) = (t, e, schedule) AND x.granted_at IS NOT NULL)
    THEN 'changed' ELSE 'noYes' END; END IF;
  code := CASE WHEN a.state = 'live' THEN north_star_internal.standing_holder_lapse(a) ELSE a.stop_reason END;
  -- An AI employee that carries the work and is switched off is no lost right (0156).
  IF code IS NULL AND a.ai_principal_id IS NOT NULL AND NOT EXISTS (SELECT FROM platform.ai_employee_accounts x
      WHERE (x.tenant_id, x.environment_id, x.principal_id) = (t, e, a.ai_principal_id) AND x.status = 'active' AND NOT x.stopped)
    THEN code := 'executor'; END IF;
  IF code IS NULL THEN RETURN NULL; END IF;
  PERFORM north_star_internal.daily_items_stop(t, e, schedule, a.authority_id, code);
  IF s.state = 'active' AND NOT EXISTS (SELECT FROM platform.standing_authorities x
      WHERE (x.tenant_id, x.environment_id, x.schedule_id, x.state) = (t, e, schedule, 'live') AND x.authority_id <> a.authority_id) THEN
    UPDATE platform.schedules x SET state = 'suspended', suspended_reason = 'authority', suspended_code = 'standing.' || code
      WHERE (x.tenant_id, x.environment_id, x.company_id, x.schedule_id) = (t, e, c, schedule); END IF;
  RETURN code; END $$;

-- Worker: list records under the leased run. A record already listed today, or still
-- unfinished from another day, is counted and left alone. `last` lets a run that was
-- cut off go on where it stood; an empty list asks only that.
CREATE FUNCTION platform.daily_items_list(c uuid, schedule uuid, key date, token uuid, operation text, records jsonb)
RETURNS TABLE (listed integer, already integer, total integer, last uuid)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  a platform.standing_authorities; BEGIN
  IF jsonb_typeof(records) IS DISTINCT FROM 'array' OR jsonb_array_length(records) > 500 THEN RAISE EXCEPTION 'daily.listInvalid'; END IF;
  SELECT * INTO a FROM platform.standing_authorities x
    WHERE (x.tenant_id, x.environment_id, x.company_id, x.schedule_id, x.state) = (t, e, c, schedule, 'live');
  a := north_star_internal.standing_open(a.authority_id, coalesce(a.robot_principal_id, a.ai_principal_id),
    'occurrence:' || schedule::text || ':' || key::text, token, true);
  IF a.authority_id IS NULL THEN RAISE EXCEPTION 'daily.notOpen'; END IF;
  IF NOT EXISTS (SELECT FROM jsonb_array_elements(a.allowed) x WHERE x->>'operation' = operation)
    THEN RAISE EXCEPTION 'daily.stepNotListed'; END IF;
  INSERT INTO platform.daily_items (tenant_id, environment_id, company_id, schedule_id, occurrence_key, record_id, step, authority_id, because)
    SELECT t, e, c, schedule, key, (x->>'recordId')::uuid, operation, a.authority_id, x->>'because'
      FROM jsonb_array_elements(records) x ORDER BY 6 ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS listed = ROW_COUNT;
  already := jsonb_array_length(records) - listed;
  SELECT count(*), (array_agg(i.record_id ORDER BY i.record_id DESC))[1] INTO total, last FROM platform.daily_items i
    WHERE (i.tenant_id, i.environment_id, i.schedule_id, i.occurrence_key, i.step) = (t, e, schedule, key, operation);
  RETURN NEXT; END $$;

-- Worker: claim one item, in a fixed order (the day, then the record). Due-ness of a
-- lease is decided as 0143 decides it: a clock may hold the claim back, never push it.
CREATE FUNCTION platform.daily_item_claim(requested_at timestamptz)
RETURNS TABLE (company_id uuid, schedule_id uuid, kind text, payload jsonb, occurrence_key date, record_id uuid, step text,
  because text, request jsonb, item_id uuid, lease_token uuid, attempts integer)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
#variable_conflict use_column
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  now_ timestamptz := least(coalesce(requested_at, clock_timestamp()), clock_timestamp()); decided timestamptz; r record; BEGIN
  IF t IS NULL OR e IS NULL THEN RAISE EXCEPTION 'daily.claimInvalid'; END IF;
  LOOP
    SELECT i.*, s.kind AS schedule_kind, s.due_floor, v.payload AS body INTO r
      FROM platform.daily_items i
      JOIN platform.schedules s USING (tenant_id, environment_id, company_id, schedule_id)
      JOIN platform.standing_authorities a USING (tenant_id, environment_id, authority_id)
      JOIN platform.schedule_revisions v ON (v.tenant_id, v.environment_id, v.schedule_id, v.revision)
        = (a.tenant_id, a.environment_id, a.schedule_id, a.schedule_revision)
      WHERE (i.tenant_id, i.environment_id) = (t, e)
        AND (i.state = 'waiting' OR (i.state = 'claimed' AND i.lease_until <= greatest(s.due_floor, now_)))
      ORDER BY i.occurrence_key, i.record_id, i.schedule_id LIMIT 1 FOR UPDATE OF i SKIP LOCKED FOR SHARE OF s SKIP LOCKED;
    IF NOT FOUND THEN RETURN; END IF;
    decided := greatest(r.due_floor, now_);
    IF r.stop_on_expiry IS NOT NULL OR r.attempts >= 3 THEN
      UPDATE platform.daily_items i SET state = CASE WHEN r.stop_on_expiry IS NULL THEN 'failed' ELSE 'stopped' END,
          reason = coalesce(r.stop_on_expiry, 'It was tried three times and never finished.'),
          lease_token = NULL, lease_until = NULL, finished_at = decided
        WHERE (i.tenant_id, i.environment_id, i.item_id) = (t, e, r.item_id);
      CONTINUE; END IF;
    lease_token := gen_random_uuid();
    UPDATE platform.daily_items i SET state = 'claimed', lease_token = daily_item_claim.lease_token,
        lease_until = decided + interval '5 minutes', attempts = r.attempts + 1
      WHERE (i.tenant_id, i.environment_id, i.item_id) = (t, e, r.item_id);
    company_id := r.company_id; schedule_id := r.schedule_id; kind := r.schedule_kind; payload := r.body;
    occurrence_key := r.occurrence_key; record_id := r.record_id; step := r.step; because := r.because;
    request := r.request; item_id := r.item_id; attempts := r.attempts + 1;
    RETURN NEXT; RETURN; END LOOP; END $$;

-- Worker: whom the item it leased acts as and for, while it may act at all.
CREATE FUNCTION platform.daily_item_authority(item uuid, token uuid)
RETURNS TABLE (authority_id uuid, executor_principal_id uuid, executor text, holder_principal_id uuid, company_id uuid, work text)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE a platform.standing_authorities; leased text := 'item:' || item::text; BEGIN
  SELECT x.* INTO a FROM platform.standing_authorities x JOIN platform.daily_items i USING (tenant_id, environment_id, authority_id)
    WHERE (i.tenant_id, i.environment_id, i.item_id) = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), item);
  a := north_star_internal.standing_open(a.authority_id, coalesce(a.robot_principal_id, a.ai_principal_id), leased, token, false);
  IF a.authority_id IS NULL THEN RETURN; END IF;
  RETURN QUERY SELECT a.authority_id, coalesce(a.robot_principal_id, a.ai_principal_id),
    CASE WHEN a.ai_principal_id IS NULL THEN 'robot' ELSE 'aiEmployee' END, a.holder_principal_id, a.company_id, leased; END $$;

-- Worker: keep the operation's input as first tried, and hand back what is kept; null
-- when the item is no longer the caller's.
CREATE FUNCTION platform.daily_item_request(item uuid, token uuid, input jsonb) RETURNS jsonb
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  UPDATE platform.daily_items i SET request = coalesce(i.request, input)
    WHERE (i.tenant_id, i.environment_id, i.item_id, i.state, i.lease_token)
      = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), item, 'claimed', token)
    RETURNING i.request
$$;

-- Worker: say how the item ended. Only the holder of the current token does.
CREATE FUNCTION platform.daily_item_finish(item uuid, token uuid, final_state text, words text, outcome jsonb) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF final_state IS NULL OR final_state NOT IN ('done','nothing','failed') THEN RAISE EXCEPTION 'daily.finishInvalid'; END IF;
  UPDATE platform.daily_items i SET state = final_state, reason = words, result = outcome,
      lease_token = NULL, lease_until = NULL, finished_at = clock_timestamp()
    WHERE (i.tenant_id, i.environment_id, i.item_id, i.state, i.lease_token)
      = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), item, 'claimed', token);
  RETURN FOUND; END $$;

-- Worker: the item it leased was refused. If its authority no longer stands, the item
-- is stopped with the reason and `daily_lapse` decides the rest. 'lease': the lease
-- ran out or is another's, so nothing is said here. Null: the authority stands.
CREATE FUNCTION platform.daily_item_lapse(item uuid, token uuid) RETURNS text
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  i platform.daily_items; code text; BEGIN
  SELECT * INTO i FROM platform.daily_items x
    WHERE (x.tenant_id, x.environment_id, x.item_id, x.state, x.lease_token) = (t, e, item, 'claimed', token);
  IF NOT FOUND THEN RETURN 'lease'; END IF;
  code := north_star_internal.daily_lapse(t, e, i.company_id, i.schedule_id, i.authority_id);
  -- Told to stop while it was under way (a pause, even one already over).
  IF code IS NULL AND i.stop_on_expiry IS NOT NULL THEN code := 'stopped'; END IF;
  IF code IS NULL THEN RETURN CASE WHEN i.lease_until <= clock_timestamp() THEN 'lease' END; END IF;
  UPDATE platform.daily_items x SET state = 'stopped', reason = coalesce(x.stop_on_expiry, north_star_internal.daily_stop_words(code)),
      lease_token = NULL, lease_until = NULL, finished_at = clock_timestamp()
    WHERE (x.tenant_id, x.environment_id, x.item_id, x.state, x.lease_token) = (t, e, item, 'claimed', token);
  RETURN CASE WHEN FOUND THEN code ELSE 'lease' END; END $$;

-- Worker: the same for a run it leased that found no authority to act under.
CREATE FUNCTION platform.daily_run_lapse(c uuid, schedule uuid, key date, token uuid) RETURNS text
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); BEGIN
  IF NOT EXISTS (SELECT FROM platform.schedule_occurrences o WHERE (o.tenant_id, o.environment_id, o.company_id, o.schedule_id,
      o.occurrence_key, o.state, o.lease_token) = (t, e, c, schedule, key, 'claimed', token)
      AND o.lease_until > clock_timestamp()) THEN RETURN 'lease'; END IF;
  RETURN north_star_internal.daily_lapse(t, e, c, schedule, NULL); END $$;

-- Worker: is this a store people sign in to? A store that never said is taken for one.
CREATE FUNCTION platform.daily_items_signed_in_store() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT NOT EXISTS (SELECT FROM north_star_internal.staff_store_mode WHERE mode = 'demo')
$$;

DO $$ DECLARE fn regprocedure; BEGIN
  FOR fn IN SELECT p.oid::regprocedure FROM pg_proc p WHERE p.pronamespace IN ('platform'::regnamespace, 'north_star_internal'::regnamespace)
      AND (p.proname LIKE 'daily\_%' OR p.proname IN ('standing_work_leased', 'standing_occurrence_leased', 'standing_step_guard', 'standing_write_recorded')) LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', fn); END LOOP; END $$;
GRANT EXECUTE ON FUNCTION platform.daily_items_list(uuid, uuid, date, uuid, text, jsonb), platform.daily_item_claim(timestamptz),
  platform.daily_item_authority(uuid, uuid), platform.daily_item_request(uuid, uuid, jsonb),
  platform.daily_item_finish(uuid, uuid, text, text, jsonb), platform.daily_item_lapse(uuid, uuid),
  platform.daily_run_lapse(uuid, uuid, date, uuid), platform.daily_items_signed_in_store() TO north_star_workflow_worker;
