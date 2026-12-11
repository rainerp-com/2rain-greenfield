-- SCHED-2a (docs/design-notes/SCHEDULER-SHARED.md §3, §5; design read amendments 1, 13, 16, 22-25):
-- the shared scheduler's store. A schedule is tenant data: one company, one owner,
-- a calendar rule and a payload. An occurrence is the "fired once" fact, keyed by
-- the civil date TypeScript computed (amendment 16: SQL never re-derives wall time;
-- it stores the key and instant it is given and checks only that keys increase).
--
-- Nothing here runs unattended: no authority, no execution principal and no real
-- kind exist until SCHED-3a (amendment 25), and no host registers the worker.
-- Every row carries tenant, environment and company. The tables have forced RLS
-- and no grants; only the definers below read or write them, each bound to the
-- trusted tenant and environment, and the runtime definers to a live membership
-- of the session principal in the company.

CREATE TABLE platform.schedules (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL, schedule_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind ~ '^[a-z]+\.[a-zA-Z]+$' AND length(kind) <= 64),
  owner_principal_id uuid NOT NULL,
  revision integer NOT NULL CHECK (revision >= 1),
  recurrence jsonb NOT NULL CHECK (jsonb_typeof(recurrence) = 'object' AND octet_length(recurrence::text) <= 2048),
  payload jsonb NOT NULL CHECK (jsonb_typeof(payload) = 'object' AND octet_length(payload::text) <= 16384),
  state text NOT NULL CHECK (state IN ('active','paused','ended','suspended')),
  suspended_reason text CHECK (suspended_reason IN ('holder','authority','release','calendar','recurrence')),
  armed_at timestamptz NOT NULL,
  next_key date, next_due_at timestamptz,
  due_floor timestamptz NOT NULL DEFAULT '-infinity',
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, environment_id, schedule_id),
  CONSTRAINT schedules_company_key UNIQUE (tenant_id, environment_id, company_id, schedule_id),
  FOREIGN KEY (tenant_id, environment_id) REFERENCES platform.environments (tenant_id, id),
  FOREIGN KEY (tenant_id, environment_id, owner_principal_id) REFERENCES platform.staff_accounts,
  CONSTRAINT schedules_next_pair CHECK ((next_key IS NULL) = (next_due_at IS NULL)),
  CONSTRAINT schedules_suspended_reason CHECK ((state = 'suspended') = (suspended_reason IS NOT NULL)),
  CONSTRAINT schedules_active_next CHECK (state <> 'active' OR next_key IS NOT NULL)
);
CREATE INDEX schedules_due ON platform.schedules (tenant_id, environment_id, next_due_at) WHERE state = 'active';

CREATE TABLE platform.schedule_revisions (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL, schedule_id uuid NOT NULL,
  revision integer NOT NULL CHECK (revision >= 1),
  recurrence jsonb NOT NULL, payload jsonb NOT NULL,
  actor_principal_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, environment_id, schedule_id, revision),
  FOREIGN KEY (tenant_id, environment_id, company_id, schedule_id)
    REFERENCES platform.schedules (tenant_id, environment_id, company_id, schedule_id)
);

CREATE TABLE platform.schedule_occurrences (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL, schedule_id uuid NOT NULL,
  occurrence_key date NOT NULL,
  due_at timestamptz NOT NULL,
  schedule_revision integer NOT NULL,
  state text NOT NULL CHECK (state IN ('due','claimed','done','withheld','failed','skipped')),
  skip_reason text CHECK (skip_reason IN ('paused','superseded','stale','beforeArmed','suspended','ended')),
  lease_token uuid, lease_until timestamptz,
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  claimed_at timestamptz, finished_at timestamptz,
  outcome jsonb CHECK (outcome IS NULL OR (jsonb_typeof(outcome) = 'object' AND octet_length(outcome::text) <= 4096)),
  CONSTRAINT schedule_occurrences_once PRIMARY KEY (tenant_id, environment_id, schedule_id, occurrence_key),
  FOREIGN KEY (tenant_id, environment_id, company_id, schedule_id)
    REFERENCES platform.schedules (tenant_id, environment_id, company_id, schedule_id),
  FOREIGN KEY (tenant_id, environment_id, schedule_id, schedule_revision)
    REFERENCES platform.schedule_revisions (tenant_id, environment_id, schedule_id, revision),
  CONSTRAINT schedule_occurrences_lease CHECK ((state = 'claimed') = (lease_token IS NOT NULL AND lease_until IS NOT NULL)),
  CONSTRAINT schedule_occurrences_finished CHECK ((state IN ('done','withheld','failed','skipped')) = (finished_at IS NOT NULL)),
  CONSTRAINT schedule_occurrences_skip CHECK ((state = 'skipped') = (skip_reason IS NOT NULL))
);
CREATE UNIQUE INDEX schedule_occurrences_lease_token ON platform.schedule_occurrences (lease_token)
  WHERE lease_token IS NOT NULL;
CREATE INDEX schedule_occurrences_claimed ON platform.schedule_occurrences (tenant_id, environment_id, lease_until)
  WHERE state = 'claimed';

ALTER TABLE platform.schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.schedules FORCE ROW LEVEL SECURITY;
ALTER TABLE platform.schedule_revisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.schedule_revisions FORCE ROW LEVEL SECURITY;
ALTER TABLE platform.schedule_occurrences ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.schedule_occurrences FORCE ROW LEVEL SECURITY;
REVOKE ALL ON platform.schedules, platform.schedule_revisions, platform.schedule_occurrences
  FROM PUBLIC, north_star_runtime, north_star_workflow_worker;

-- No delete path (AGENTS §5): a schedule ends, it is never removed.
CREATE FUNCTION north_star_internal.schedule_no_delete() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  RAISE EXCEPTION 'schedule.deleteRefused'; END $$;
CREATE TRIGGER schedules_no_delete BEFORE DELETE ON platform.schedules
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.schedule_no_delete();
CREATE TRIGGER schedules_no_truncate BEFORE TRUNCATE ON platform.schedules
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.schedule_no_delete();
CREATE TRIGGER schedule_revisions_append_only BEFORE UPDATE OR DELETE ON platform.schedule_revisions
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.schedule_no_delete();
CREATE TRIGGER schedule_revisions_no_truncate BEFORE TRUNCATE ON platform.schedule_revisions
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.schedule_no_delete();
CREATE TRIGGER schedule_occurrences_no_delete BEFORE DELETE ON platform.schedule_occurrences
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.schedule_no_delete();
CREATE TRIGGER schedule_occurrences_no_truncate BEFORE TRUNCATE ON platform.schedule_occurrences
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.schedule_no_delete();

-- A schedule never changes tenant, company, kind or owner (SCHED-3b's take-over
-- issues a new authority and changes this trigger in its own migration).
CREATE FUNCTION north_star_internal.schedule_identity_fixed() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF (NEW.tenant_id, NEW.environment_id, NEW.company_id, NEW.schedule_id, NEW.kind, NEW.owner_principal_id)
     IS DISTINCT FROM (OLD.tenant_id, OLD.environment_id, OLD.company_id, OLD.schedule_id, OLD.kind, OLD.owner_principal_id)
    THEN RAISE EXCEPTION 'schedule.identityFixed'; END IF;
  RETURN NEW; END $$;
CREATE TRIGGER schedules_identity_fixed BEFORE UPDATE ON platform.schedules
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.schedule_identity_fixed();

-- A finished occurrence never changes; its key, instant and owner never move.
CREATE FUNCTION north_star_internal.schedule_occurrence_final() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF OLD.state IN ('done','withheld','failed','skipped') THEN RAISE EXCEPTION 'schedule.occurrenceFinal'; END IF;
  IF (NEW.tenant_id, NEW.environment_id, NEW.company_id, NEW.schedule_id, NEW.occurrence_key, NEW.due_at, NEW.schedule_revision)
     IS DISTINCT FROM (OLD.tenant_id, OLD.environment_id, OLD.company_id, OLD.schedule_id, OLD.occurrence_key, OLD.due_at, OLD.schedule_revision)
    THEN RAISE EXCEPTION 'schedule.occurrenceFixed'; END IF;
  RETURN NEW; END $$;
CREATE TRIGGER schedule_occurrences_final BEFORE UPDATE ON platform.schedule_occurrences
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.schedule_occurrence_final();

-- The session principal is an active staff account with a live membership whose
-- company scope covers the company (the company wall for every runtime definer).
CREATE FUNCTION north_star_internal.schedule_member(c uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT c IS NOT NULL AND EXISTS (SELECT FROM platform.staff_accounts s
    JOIN platform.current_policy_memberships m USING (tenant_id, environment_id, principal_id)
    JOIN platform.current_policy_roles r USING (tenant_id, environment_id, role_id)
    WHERE (s.tenant_id, s.environment_id, s.principal_id) = (north_star_internal.trusted_tenant_id(),
          north_star_internal.trusted_environment_id(), north_star_internal.address_principal())
      AND s.status = 'active' AND m.revoked_at IS NULL AND r.revoked_at IS NULL
      AND (m.legal_entity_id IS NULL OR m.legal_entity_id = c))
$$;

-- The company's calendar versions, oldest first: the tenant default up to the
-- company override's first version, then the override (0073's resolution order).
CREATE FUNCTION north_star_internal.schedule_calendar_rows(t uuid, e uuid, c uuid)
RETURNS TABLE (calendar_id uuid, version integer, effective_from timestamptz, time_zone text,
  business_day_boundary time without time zone, week_start smallint)
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  WITH own AS (
    SELECT v.* FROM platform.business_calendars b
    JOIN platform.business_calendar_versions v ON (v.tenant_id, v.calendar_id) = (b.tenant_id, b.calendar_id)
    WHERE (b.tenant_id, b.environment_id, b.company_id) = (t, e, c)
  ), base AS (
    SELECT v.* FROM platform.business_calendars b
    JOIN platform.business_calendar_versions v ON (v.tenant_id, v.calendar_id) = (b.tenant_id, b.calendar_id)
    WHERE b.tenant_id = t AND b.company_id IS NULL
      AND v.effective_from < coalesce((SELECT min(effective_from) FROM own), 'infinity')
  )
  SELECT calendar_id, version, effective_from, time_zone, business_day_boundary, week_start
  FROM (SELECT * FROM base UNION ALL SELECT * FROM own) x ORDER BY effective_from
$$;

-- Runtime: save (create, or revise one's own schedule at the expected revision).
-- `next_key`/`next_due_at` are what calendarRecurrence returned for the first
-- occurrence after the save; null with `unarmed` 'calendar' when the company has
-- no calendar, null alone when the rule has no further occurrence. Armed now:
-- nothing at or before the save's instant is ever claimed (design §6, D8).
CREATE FUNCTION platform.schedule_save(c uuid, id uuid, schedule_kind text, rule jsonb, body jsonb,
  expected_revision integer, next_occurrence date, next_instant timestamptz, unarmed text)
RETURNS integer
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  p uuid := north_star_internal.address_principal(); armed timestamptz := transaction_timestamp();
  existing platform.schedules; next_state text; next_revision integer; BEGIN
  IF t IS NULL OR e IS NULL OR p IS NULL OR id IS NULL OR NOT north_star_internal.schedule_member(c) THEN
    RAISE EXCEPTION 'schedule.unavailable'; END IF;
  IF (next_occurrence IS NULL) <> (next_instant IS NULL) OR (unarmed IS NOT NULL AND next_occurrence IS NOT NULL)
     OR unarmed NOT IN ('calendar') THEN RAISE EXCEPTION 'schedule.invalid'; END IF;
  IF next_instant IS NOT NULL AND next_instant <= armed THEN RAISE EXCEPTION 'schedule.beforeArmed'; END IF;
  next_state := CASE WHEN unarmed IS NOT NULL THEN 'suspended' WHEN next_occurrence IS NULL THEN 'ended' ELSE 'active' END;
  SELECT * INTO existing FROM platform.schedules s
    WHERE (s.tenant_id, s.environment_id, s.company_id, s.schedule_id) = (t, e, c, id) FOR UPDATE;
  IF NOT FOUND THEN
    IF expected_revision IS DISTINCT FROM 0 THEN RAISE EXCEPTION 'schedule.conflict'; END IF;
    IF EXISTS (SELECT FROM platform.schedules s WHERE (s.tenant_id, s.environment_id, s.schedule_id) = (t, e, id)) THEN
      RAISE EXCEPTION 'schedule.unavailable'; END IF;
    INSERT INTO platform.schedules (tenant_id, environment_id, company_id, schedule_id, kind, owner_principal_id,
      revision, recurrence, payload, state, suspended_reason, armed_at, next_key, next_due_at)
    VALUES (t, e, c, id, schedule_kind, p, 1, rule, body, next_state, unarmed, armed, next_occurrence, next_instant);
    next_revision := 1;
  ELSE
    IF existing.owner_principal_id <> p THEN RAISE EXCEPTION 'schedule.unavailable'; END IF;
    IF existing.kind <> schedule_kind OR existing.revision IS DISTINCT FROM expected_revision OR existing.state = 'ended' THEN
      RAISE EXCEPTION 'schedule.conflict'; END IF;
    next_revision := existing.revision + 1;
    UPDATE platform.schedules s SET revision = next_revision, recurrence = rule, payload = body, state = next_state,
      suspended_reason = unarmed, armed_at = armed, next_key = next_occurrence, next_due_at = next_instant
      WHERE (s.tenant_id, s.environment_id, s.company_id, s.schedule_id) = (t, e, c, id); END IF;
  INSERT INTO platform.schedule_revisions (tenant_id, environment_id, company_id, schedule_id, revision, recurrence,
    payload, actor_principal_id) VALUES (t, e, c, id, next_revision, rule, body, p);
  RETURN next_revision; END $$;

-- Runtime: the caller's own schedules in one company.
CREATE FUNCTION platform.schedule_list(c uuid)
RETURNS TABLE (schedule_id uuid, kind text, revision integer, recurrence jsonb, payload jsonb, state text,
  suspended_reason text, armed_at timestamptz, next_key date, next_due_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
#variable_conflict use_column BEGIN
  IF NOT north_star_internal.schedule_member(c) THEN RETURN; END IF;
  RETURN QUERY SELECT s.schedule_id, s.kind, s.revision, s.recurrence, s.payload, s.state, s.suspended_reason,
      s.armed_at, s.next_key, s.next_due_at
    FROM platform.schedules s
    WHERE (s.tenant_id, s.environment_id, s.company_id, s.owner_principal_id) = (north_star_internal.trusted_tenant_id(),
          north_star_internal.trusted_environment_id(), c, north_star_internal.address_principal())
    ORDER BY s.created_at, s.schedule_id; END $$;

-- Runtime: the newest occurrences of one of the caller's schedules.
CREATE FUNCTION platform.schedule_occurrence_list(c uuid, id uuid)
RETURNS TABLE (occurrence_key date, due_at timestamptz, state text, skip_reason text, attempts integer,
  finished_at timestamptz, outcome jsonb)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
#variable_conflict use_column BEGIN
  IF NOT north_star_internal.schedule_member(c) THEN RETURN; END IF;
  RETURN QUERY SELECT o.occurrence_key, o.due_at, o.state, o.skip_reason, o.attempts, o.finished_at, o.outcome
    FROM platform.schedule_occurrences o JOIN platform.schedules s USING (tenant_id, environment_id, company_id, schedule_id)
    WHERE (o.tenant_id, o.environment_id, o.company_id, o.schedule_id, s.owner_principal_id) = (north_star_internal.trusted_tenant_id(),
          north_star_internal.trusted_environment_id(), c, id, north_star_internal.address_principal())
    ORDER BY o.occurrence_key DESC LIMIT 50; END $$;

-- The company calendar the recurrence is computed over: the runtime's (a member
-- of the company) and the worker's (the trusted scope only).
CREATE FUNCTION platform.schedule_calendar(c uuid)
RETURNS TABLE (calendar_id uuid, version integer, effective_from timestamptz, time_zone text,
  business_day_boundary time without time zone, week_start smallint)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF NOT north_star_internal.schedule_member(c) THEN RAISE EXCEPTION 'schedule.unavailable'; END IF;
  RETURN QUERY SELECT * FROM north_star_internal.schedule_calendar_rows(north_star_internal.trusted_tenant_id(),
    north_star_internal.trusted_environment_id(), c); END $$;
CREATE FUNCTION platform.schedule_worker_calendar(c uuid)
RETURNS TABLE (calendar_id uuid, version integer, effective_from timestamptz, time_zone text,
  business_day_boundary time without time zone, week_start smallint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT * FROM north_star_internal.schedule_calendar_rows(north_star_internal.trusted_tenant_id(),
    north_star_internal.trusted_environment_id(), c)
$$;

-- Worker: claim up to `row_limit` occurrences in the trusted scope. Due-ness is
-- decided at greatest(due_floor, least(requested_at, clock_timestamp())): an
-- injected clock may hold the decision back, never push it forward, and the stored
-- floor keeps a backward clock step from re-opening a decided instant (0059).
-- First expired leases (a new token; the third expiry fails the occurrence), then
-- due schedules: one occurrence per (schedule, civil date), inserted once. A row
-- with `advance` owes schedule_advance in the same transaction; its lease_token is
-- null when the civil date already has an occurrence (a re-saved wall time).
CREATE FUNCTION platform.schedule_claim_due(row_limit integer, requested_at timestamptz)
RETURNS TABLE (company_id uuid, schedule_id uuid, kind text, revision integer, recurrence jsonb, payload jsonb,
  occurrence_key date, due_at timestamptz, lease_token uuid, attempts integer, advance boolean)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
#variable_conflict use_column
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  now_ timestamptz := least(coalesce(requested_at, clock_timestamp()), clock_timestamp());
  decided timestamptz; token uuid; taken integer := 0; r record; BEGIN
  IF t IS NULL OR e IS NULL OR row_limit IS NULL OR row_limit < 1 OR row_limit > 100 THEN
    RAISE EXCEPTION 'schedule.claimInvalid'; END IF;
  FOR r IN SELECT o.company_id, o.schedule_id, o.occurrence_key, o.due_at, o.attempts, o.schedule_revision,
        s.kind, s.due_floor, v.recurrence, v.payload
      FROM platform.schedule_occurrences o
      JOIN platform.schedules s USING (tenant_id, environment_id, company_id, schedule_id)
      JOIN platform.schedule_revisions v ON (v.tenant_id, v.environment_id, v.schedule_id, v.revision)
        = (o.tenant_id, o.environment_id, o.schedule_id, o.schedule_revision)
      WHERE (o.tenant_id, o.environment_id) = (t, e) AND o.state = 'claimed' AND o.lease_until <= greatest(s.due_floor, now_)
      ORDER BY o.lease_until, o.schedule_id LIMIT row_limit FOR UPDATE OF o, s SKIP LOCKED LOOP
    decided := greatest(r.due_floor, now_);
    UPDATE platform.schedules s SET due_floor = decided
      WHERE (s.tenant_id, s.environment_id, s.company_id, s.schedule_id) = (t, e, r.company_id, r.schedule_id);
    IF r.attempts >= 3 THEN
      UPDATE platform.schedule_occurrences o SET state = 'failed', lease_token = NULL, lease_until = NULL,
        finished_at = decided, outcome = jsonb_build_object('reason', 'attempts.exhausted')
        WHERE (o.tenant_id, o.environment_id, o.company_id, o.schedule_id, o.occurrence_key)
          = (t, e, r.company_id, r.schedule_id, r.occurrence_key);
      CONTINUE; END IF;
    token := gen_random_uuid();
    UPDATE platform.schedule_occurrences o SET lease_token = token, lease_until = decided + interval '5 minutes',
      attempts = o.attempts + 1, claimed_at = decided
      WHERE (o.tenant_id, o.environment_id, o.company_id, o.schedule_id, o.occurrence_key)
        = (t, e, r.company_id, r.schedule_id, r.occurrence_key);
    taken := taken + 1;
    company_id := r.company_id; schedule_id := r.schedule_id; kind := r.kind; revision := r.schedule_revision;
    recurrence := r.recurrence; payload := r.payload; occurrence_key := r.occurrence_key; due_at := r.due_at;
    lease_token := token; attempts := r.attempts + 1; advance := false;
    RETURN NEXT; END LOOP;
  IF taken >= row_limit THEN RETURN; END IF;
  FOR r IN SELECT s.company_id, s.schedule_id, s.kind, s.revision, s.recurrence, s.payload, s.next_key, s.next_due_at,
        s.due_floor
      FROM platform.schedules s
      WHERE (s.tenant_id, s.environment_id) = (t, e) AND s.state = 'active'
        AND s.next_due_at <= greatest(s.due_floor, now_) AND s.next_due_at > s.armed_at
      ORDER BY s.next_due_at, s.schedule_id LIMIT row_limit - taken FOR UPDATE SKIP LOCKED LOOP
    decided := greatest(r.due_floor, now_);
    UPDATE platform.schedules s SET due_floor = decided
      WHERE (s.tenant_id, s.environment_id, s.company_id, s.schedule_id) = (t, e, r.company_id, r.schedule_id);
    token := gen_random_uuid();
    INSERT INTO platform.schedule_occurrences AS o (tenant_id, environment_id, company_id, schedule_id, occurrence_key,
      due_at, schedule_revision, state, lease_token, lease_until, attempts, claimed_at)
    VALUES (t, e, r.company_id, r.schedule_id, r.next_key, r.next_due_at, r.revision, 'claimed', token,
      decided + interval '5 minutes', 1, decided)
    ON CONFLICT ON CONSTRAINT schedule_occurrences_once DO NOTHING;
    IF NOT FOUND THEN token := NULL; END IF;
    company_id := r.company_id; schedule_id := r.schedule_id; kind := r.kind; revision := r.revision;
    recurrence := r.recurrence; payload := r.payload; occurrence_key := r.next_key; due_at := r.next_due_at;
    lease_token := token; attempts := CASE WHEN token IS NULL THEN 0 ELSE 1 END; advance := true;
    RETURN NEXT; END LOOP; END $$;

-- Worker: move a claimed schedule to its next occurrence (TypeScript computed it).
-- Compare-and-set on the key just claimed; keys only increase (amendment 16).
CREATE FUNCTION platform.schedule_advance(c uuid, id uuid, from_key date, next_occurrence date,
  next_instant timestamptz, unarmed text)
RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF (next_occurrence IS NULL) <> (next_instant IS NULL) OR (unarmed IS NOT NULL AND next_occurrence IS NOT NULL)
     OR unarmed NOT IN ('calendar') OR next_occurrence <= from_key THEN RAISE EXCEPTION 'schedule.advanceRefused'; END IF;
  UPDATE platform.schedules s SET next_key = next_occurrence, next_due_at = next_instant, suspended_reason = unarmed,
      state = CASE WHEN unarmed IS NOT NULL THEN 'suspended' WHEN next_occurrence IS NULL THEN 'ended' ELSE s.state END
    WHERE (s.tenant_id, s.environment_id, s.company_id, s.schedule_id) = (north_star_internal.trusted_tenant_id(),
          north_star_internal.trusted_environment_id(), c, id)
      AND s.state = 'active' AND s.next_key = from_key;
  IF NOT FOUND THEN RAISE EXCEPTION 'schedule.advanceRefused'; END IF; END $$;

-- Worker: step past a schedule whose next occurrence could not be decided or
-- stored (the recurrence threw, or schedule_advance refused). Called in the claim
-- transaction after rolling back to a savepoint, so the claim of `from_key` still
-- holds its lock: the occurrence just claimed is failed visibly with the reason,
-- and the schedule leaves the queue suspended ('recurrence'), so it is never the
-- earliest due row again and never starves the schedules due after it. A save
-- by its owner re-arms it. `token` is null when the civil date already had an
-- occurrence (nothing was claimed for it).
CREATE FUNCTION platform.schedule_step_past(c uuid, id uuid, from_key date, token uuid, code text)
RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); BEGIN
  IF t IS NULL OR e IS NULL OR code IS NULL OR code !~ '^[a-zA-Z.]{1,64}$' THEN
    RAISE EXCEPTION 'schedule.stepPastInvalid'; END IF;
  UPDATE platform.schedules s SET state = 'suspended', suspended_reason = 'recurrence'
    WHERE (s.tenant_id, s.environment_id, s.company_id, s.schedule_id) = (t, e, c, id)
      AND s.state = 'active' AND s.next_key = from_key;
  IF NOT FOUND THEN RAISE EXCEPTION 'schedule.stepPastRefused'; END IF;
  IF token IS NOT NULL THEN
    UPDATE platform.schedule_occurrences o SET state = 'failed', finished_at = clock_timestamp(),
        lease_token = NULL, lease_until = NULL,
        outcome = jsonb_build_object('reason', 'schedule.advanceFailed', 'code', code)
      WHERE (o.tenant_id, o.environment_id, o.company_id, o.schedule_id, o.occurrence_key) = (t, e, c, id, from_key)
        AND o.lease_token = token AND o.state = 'claimed';
    IF NOT FOUND THEN RAISE EXCEPTION 'schedule.stepPastRefused'; END IF; END IF; END $$;

-- Worker: finish a claimed occurrence. Only the holder of the current lease token
-- finishes it (amendment 13); a stale claimer gets false and changes nothing.
CREATE FUNCTION platform.schedule_finish(c uuid, id uuid, key date, token uuid, final_state text, result jsonb)
RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF final_state NOT IN ('done','withheld','failed') OR token IS NULL THEN RAISE EXCEPTION 'schedule.finishInvalid'; END IF;
  UPDATE platform.schedule_occurrences o SET state = final_state, outcome = result, finished_at = clock_timestamp(),
      lease_token = NULL, lease_until = NULL
    WHERE (o.tenant_id, o.environment_id, o.company_id, o.schedule_id, o.occurrence_key)
        = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), c, id, key)
      AND o.state = 'claimed' AND o.lease_token = token;
  RETURN FOUND; END $$;

REVOKE ALL ON FUNCTION north_star_internal.schedule_no_delete(), north_star_internal.schedule_identity_fixed(),
  north_star_internal.schedule_occurrence_final(), north_star_internal.schedule_member(uuid),
  north_star_internal.schedule_calendar_rows(uuid, uuid, uuid),
  platform.schedule_save(uuid, uuid, text, jsonb, jsonb, integer, date, timestamptz, text),
  platform.schedule_list(uuid), platform.schedule_occurrence_list(uuid, uuid), platform.schedule_calendar(uuid),
  platform.schedule_worker_calendar(uuid), platform.schedule_claim_due(integer, timestamptz), platform.schedule_advance(uuid, uuid, date, date, timestamptz, text),
  platform.schedule_step_past(uuid, uuid, date, uuid, text),
  platform.schedule_finish(uuid, uuid, date, uuid, text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.schedule_save(uuid, uuid, text, jsonb, jsonb, integer, date, timestamptz, text),
  platform.schedule_list(uuid), platform.schedule_occurrence_list(uuid, uuid), platform.schedule_calendar(uuid)
  TO north_star_runtime;
GRANT EXECUTE ON FUNCTION platform.schedule_worker_calendar(uuid), platform.schedule_claim_due(integer, timestamptz),
  platform.schedule_advance(uuid, uuid, date, date, timestamptz, text),
  platform.schedule_step_past(uuid, uuid, date, uuid, text),
  platform.schedule_finish(uuid, uuid, date, uuid, text, jsonb) TO north_star_workflow_worker;
