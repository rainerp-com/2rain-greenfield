-- SCHED-2b (docs/design-notes/SCHEDULER-SHARED.md §5, §6; design read amendments
-- 14, 15, 24, 31; SCHED-2a confirm ruling item 13): a schedule can be paused,
-- resumed and ended; missed occurrences follow the schedule's catch-up policy; a
-- failed (or held-back) occurrence can be retried by its owner, a bounded number
-- of times, under the same civil-date key.
--
-- Never twice: every occurrence is still one row per (schedule, civil date)
-- (0143's primary key); catch-up records each missed date once, as fired, waiting
-- or skipped with its reason. A retry moves the same row back to 'due'; it never
-- adds a key, so a handler finds the effect it already made.
-- Exhausting a rule stops future dates. Only an explicit end, a pause or a
-- suspension cancels recorded work. A pause survives even a quick resume for
-- the lease that was running at the time.
-- TypeScript still computes every key and instant (amendment 16); SQL stores
-- them, checks that keys increase, and decides only by comparing instants.

-- The catch-up policy (design §2.2, §6, D7) and the switch-on bound (amendment
-- 15, Recommended 3) are stored per schedule; the kind sets them at creation and
-- the owner may change them (`schedule_set_catch_up`).
ALTER TABLE platform.schedules
  ADD COLUMN owner_ended boolean NOT NULL DEFAULT false CHECK (NOT owner_ended OR state = 'ended'),
  ADD COLUMN catch_up text NOT NULL DEFAULT 'latestOnly' CHECK (catch_up IN ('each','latestOnly')),
  ADD COLUMN stale_after interval CHECK (stale_after IS NULL OR stale_after > interval '0'),
  ADD COLUMN backlog_limit integer NOT NULL DEFAULT 3 CHECK (backlog_limit BETWEEN 1 AND 24),
  -- Confirm item 13: why a schedule was stepped past, even when the civil date
  -- already had an occurrence to carry the reason (a refusal code, never text).
  ADD COLUMN suspended_code text CHECK (suspended_code ~ '^[a-zA-Z.]{1,64}$');

ALTER TABLE platform.schedule_occurrences
  ADD COLUMN stop_on_expiry text CHECK (stop_on_expiry IN ('paused','suspended')),
  ADD COLUMN retries integer NOT NULL DEFAULT 0 CHECK (retries >= 0),
  DROP CONSTRAINT schedule_occurrences_skip_reason_check,
  ADD CONSTRAINT schedule_occurrences_skip_reason CHECK (skip_reason IN
    ('paused','superseded','stale','beforeArmed','suspended','ended','backlog'));

-- Who paused, resumed, ended or retried, when, and what a retry replaced
-- (append-only). A retry row is the only way a finished occurrence moves again.
CREATE TABLE platform.schedule_actions (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL, schedule_id uuid NOT NULL,
  action_id uuid NOT NULL DEFAULT gen_random_uuid(),
  action text NOT NULL CHECK (action IN ('pause','resume','end','retry','catchUp')),
  occurrence_key date, retry_number integer CHECK (retry_number >= 1),
  previous_state text NOT NULL,
  previous_outcome jsonb,
  skipped integer NOT NULL DEFAULT 0 CHECK (skipped >= 0),
  not_listed integer NOT NULL DEFAULT 0 CHECK (not_listed >= 0),
  -- The worker alone records the overflow count; never attribute it to a person.
  actor_principal_id uuid,
  CHECK ((action = 'catchUp') = (actor_principal_id IS NULL)),
  CHECK (action <> 'catchUp' OR not_listed > 0),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, environment_id, action_id),
  CONSTRAINT schedule_actions_retry_once UNIQUE (tenant_id, environment_id, schedule_id, occurrence_key, retry_number),
  CONSTRAINT schedule_actions_retry_shape CHECK ((action = 'retry') = (occurrence_key IS NOT NULL AND retry_number IS NOT NULL)),
  -- The retry's occurrence is bound by schedule_occurrence_final (a retry moves
  -- the row only with its action row); no foreign key onto the occurrence key.
  FOREIGN KEY (tenant_id, environment_id, company_id, schedule_id)
    REFERENCES platform.schedules (tenant_id, environment_id, company_id, schedule_id)
);
ALTER TABLE platform.schedule_actions ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.schedule_actions FORCE ROW LEVEL SECURITY;
REVOKE ALL ON platform.schedule_actions FROM PUBLIC, north_star_runtime, north_star_workflow_worker;
CREATE TRIGGER schedule_actions_append_only BEFORE UPDATE OR DELETE ON platform.schedule_actions
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.schedule_no_delete();
CREATE TRIGGER schedule_actions_no_truncate BEFORE TRUNCATE ON platform.schedule_actions
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.schedule_no_delete();

-- A finished occurrence never changes, with one exception (amendment 14): its
-- owner's retry moves a failed occurrence, or one held back by the switch-on
-- bound, to 'due' under the same key, once per recorded retry action.
CREATE OR REPLACE FUNCTION north_star_internal.schedule_occurrence_final() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF OLD.state IN ('done','withheld','failed','skipped') AND NOT (NEW.state = 'due'
       AND (OLD.state = 'failed' OR OLD.skip_reason = 'backlog') AND NEW.retries = OLD.retries + 1
       AND EXISTS (SELECT FROM platform.schedule_actions a
         WHERE (a.tenant_id, a.environment_id, a.schedule_id, a.occurrence_key, a.retry_number, a.action)
             = (NEW.tenant_id, NEW.environment_id, NEW.schedule_id, NEW.occurrence_key, NEW.retries, 'retry')))
    THEN RAISE EXCEPTION 'schedule.occurrenceFinal'; END IF;
  IF NEW.retries <> OLD.retries AND NEW.state <> 'due' THEN RAISE EXCEPTION 'schedule.occurrenceFinal'; END IF;
  IF (NEW.tenant_id, NEW.environment_id, NEW.company_id, NEW.schedule_id, NEW.occurrence_key, NEW.due_at, NEW.schedule_revision)
     IS DISTINCT FROM (OLD.tenant_id, OLD.environment_id, OLD.company_id, OLD.schedule_id, OLD.occurrence_key, OLD.due_at, OLD.schedule_revision)
    THEN RAISE EXCEPTION 'schedule.occurrenceFixed'; END IF;
  RETURN NEW; END $$;

-- A paused schedule is not revised (resume it first: a save would re-arm it and
-- drop the paused dates unrecorded); a reason code lives only while suspended.
CREATE FUNCTION north_star_internal.schedule_lifecycle_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF OLD.state = 'paused' AND NEW.revision <> OLD.revision THEN RAISE EXCEPTION 'schedule.paused'; END IF;
  IF NEW.state <> 'suspended' THEN NEW.suspended_code := NULL; END IF;
  IF NEW.state = 'suspended' AND OLD.state <> 'suspended' THEN
    UPDATE platform.schedule_occurrences o SET stop_on_expiry = 'suspended'
      WHERE (o.tenant_id, o.environment_id, o.company_id, o.schedule_id) =
        (OLD.tenant_id, OLD.environment_id, OLD.company_id, OLD.schedule_id) AND o.state = 'claimed';
    UPDATE platform.schedule_occurrences o SET state = 'skipped', skip_reason = 'suspended', finished_at = clock_timestamp(),
        outcome = jsonb_build_object('reason', 'schedule.suspended')
      WHERE (o.tenant_id, o.environment_id, o.company_id, o.schedule_id) =
        (OLD.tenant_id, OLD.environment_id, OLD.company_id, OLD.schedule_id) AND o.state = 'due'; END IF;
  RETURN NEW; END $$;
CREATE TRIGGER schedules_lifecycle_guard BEFORE UPDATE ON platform.schedules
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.schedule_lifecycle_guard();

-- Worker: claim up to `row_limit` occurrences in the trusted scope. Due-ness is
-- decided at greatest(due_floor, least(requested_at, clock_timestamp())) as in
-- 0143, and the decision instant is returned (`decided_at`) so TypeScript lists
-- the missed occurrences through exactly that instant. Three sources, in order:
-- expired leases, occurrences waiting their turn ('due': a retry or a catch-up's
-- next), then each active schedule's next occurrence. A naturally exhausted
-- rule can finish its recorded work. One at a time per schedule (amendment 31: the next
-- waits while the previous is claimed or waiting).
DROP FUNCTION platform.schedule_claim_due(integer, timestamptz);
CREATE FUNCTION platform.schedule_claim_due(row_limit integer, requested_at timestamptz)
RETURNS TABLE (company_id uuid, schedule_id uuid, kind text, revision integer, recurrence jsonb, payload jsonb,
  occurrence_key date, due_at timestamptz, lease_token uuid, attempts integer, retries integer, advance boolean,
  decided_at timestamptz)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
#variable_conflict use_column
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  now_ timestamptz := least(coalesce(requested_at, clock_timestamp()), clock_timestamp());
  decided timestamptz; token uuid; taken integer := 0; r record; BEGIN
  IF t IS NULL OR e IS NULL OR row_limit IS NULL OR row_limit < 1 OR row_limit > 100 THEN
    RAISE EXCEPTION 'schedule.claimInvalid'; END IF;
  FOR r IN SELECT o.company_id, o.schedule_id, o.occurrence_key, o.due_at, o.attempts, o.retries, o.schedule_revision,
        s.kind, s.due_floor, s.state AS schedule_state, s.owner_ended, o.stop_on_expiry, v.recurrence, v.payload
      FROM platform.schedule_occurrences o
      JOIN platform.schedules s USING (tenant_id, environment_id, company_id, schedule_id)
      JOIN platform.schedule_revisions v ON (v.tenant_id, v.environment_id, v.schedule_id, v.revision)
        = (o.tenant_id, o.environment_id, o.schedule_id, o.schedule_revision)
      WHERE (o.tenant_id, o.environment_id) = (t, e) AND o.state = 'claimed' AND o.lease_until <= greatest(s.due_floor, now_)
      ORDER BY o.lease_until, o.schedule_id LIMIT row_limit FOR UPDATE OF o, s SKIP LOCKED LOOP
    decided := greatest(r.due_floor, now_);
    UPDATE platform.schedules s SET due_floor = decided
      WHERE (s.tenant_id, s.environment_id, s.company_id, s.schedule_id) = (t, e, r.company_id, r.schedule_id);
    IF r.stop_on_expiry IS NOT NULL OR r.owner_ended OR r.schedule_state IN ('paused','suspended') THEN
      UPDATE platform.schedule_occurrences o SET state = 'skipped',
        skip_reason = coalesce(r.stop_on_expiry, r.schedule_state), lease_token = NULL,
        lease_until = NULL, finished_at = decided, outcome = jsonb_build_object('reason', 'schedule.notActive')
        WHERE (o.tenant_id, o.environment_id, o.company_id, o.schedule_id, o.occurrence_key)
          = (t, e, r.company_id, r.schedule_id, r.occurrence_key);
      CONTINUE; END IF;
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
    lease_token := token; attempts := r.attempts + 1; retries := r.retries; advance := false; decided_at := decided;
    RETURN NEXT; END LOOP;
  IF taken >= row_limit THEN RETURN; END IF;
  FOR r IN SELECT o.company_id, o.schedule_id, o.occurrence_key, o.due_at, o.retries, o.schedule_revision,
        s.kind, s.due_floor, s.stale_after, s.owner_ended, s.state AS schedule_state, v.recurrence, v.payload
      FROM platform.schedule_occurrences o
      JOIN platform.schedules s USING (tenant_id, environment_id, company_id, schedule_id)
      JOIN platform.schedule_revisions v ON (v.tenant_id, v.environment_id, v.schedule_id, v.revision)
        = (o.tenant_id, o.environment_id, o.schedule_id, o.schedule_revision)
      WHERE (o.tenant_id, o.environment_id) = (t, e) AND o.state = 'due' AND o.due_at <= greatest(s.due_floor, now_)
        AND NOT EXISTS (SELECT FROM platform.schedule_occurrences p
          WHERE (p.tenant_id, p.environment_id, p.schedule_id) = (t, e, o.schedule_id)
            AND (p.state = 'claimed' OR (p.state = 'due' AND p.occurrence_key < o.occurrence_key)))
      ORDER BY o.due_at, o.schedule_id LIMIT row_limit - taken FOR UPDATE OF o, s SKIP LOCKED LOOP
    decided := greatest(r.due_floor, now_);
    UPDATE platform.schedules s SET due_floor = decided
      WHERE (s.tenant_id, s.environment_id, s.company_id, s.schedule_id) = (t, e, r.company_id, r.schedule_id);
    IF r.owner_ended OR r.schedule_state IN ('paused','suspended')
       OR (r.stale_after IS NOT NULL AND decided > r.due_at + r.stale_after) THEN
      UPDATE platform.schedule_occurrences o SET state = 'skipped', finished_at = decided,
        skip_reason = CASE WHEN r.owner_ended OR r.schedule_state IN ('paused','suspended')
          THEN r.schedule_state ELSE 'stale' END,
        outcome = jsonb_build_object('reason', 'schedule.notRun')
        WHERE (o.tenant_id, o.environment_id, o.company_id, o.schedule_id, o.occurrence_key)
          = (t, e, r.company_id, r.schedule_id, r.occurrence_key);
      CONTINUE; END IF;
    token := gen_random_uuid();
    UPDATE platform.schedule_occurrences o SET state = 'claimed', lease_token = token,
      lease_until = decided + interval '5 minutes', attempts = o.attempts + 1, claimed_at = decided
      WHERE (o.tenant_id, o.environment_id, o.company_id, o.schedule_id, o.occurrence_key)
        = (t, e, r.company_id, r.schedule_id, r.occurrence_key);
    taken := taken + 1;
    company_id := r.company_id; schedule_id := r.schedule_id; kind := r.kind; revision := r.schedule_revision;
    recurrence := r.recurrence; payload := r.payload; occurrence_key := r.occurrence_key; due_at := r.due_at;
    lease_token := token; attempts := 1; retries := r.retries; advance := false; decided_at := decided;
    RETURN NEXT; END LOOP;
  IF taken >= row_limit THEN RETURN; END IF;
  FOR r IN SELECT s.company_id, s.schedule_id, s.kind, s.revision, s.recurrence, s.payload, s.next_key, s.next_due_at,
        s.due_floor
      FROM platform.schedules s
      WHERE (s.tenant_id, s.environment_id) = (t, e) AND s.state = 'active'
        AND s.next_due_at <= greatest(s.due_floor, now_) AND s.next_due_at > s.armed_at
        AND NOT EXISTS (SELECT FROM platform.schedule_occurrences p
          WHERE (p.tenant_id, p.environment_id, p.schedule_id) = (t, e, s.schedule_id) AND p.state IN ('claimed','due'))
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
    lease_token := token; attempts := CASE WHEN token IS NULL THEN 0 ELSE 1 END; retries := 0; advance := true;
    decided_at := decided;
    RETURN NEXT; END LOOP; END $$;

-- Worker: move a freshly claimed schedule past every occurrence due by the
-- claim's decision and apply its catch-up policy (design §6). TypeScript listed
-- the occurrences after `from_key` due by then (`missed_*`, oldest first, at most
-- 400; `not_listed` older ones beyond that) and the first one after
-- (`next_*`). Compare-and-set on the key just claimed; keys only increase.
--   latestOnly: only the last fires; older ones are skipped 'superseded'.
--   each: the newest `backlog_limit` fire, oldest first (amendment 15); older
--     ones are held 'backlog' for a person to run (`schedule_retry`).
--   stale_after: one later than that is skipped 'stale' instead of firing.
-- The first to fire is claimed now and returned; the others wait as 'due' and
-- run one at a time after it (amendment 31). Nothing is ever dropped unrecorded.
DROP FUNCTION platform.schedule_advance(uuid, uuid, date, date, timestamptz, text);
CREATE FUNCTION platform.schedule_advance(c uuid, id uuid, from_key date, token uuid, missed_keys date[],
  missed_due timestamptz[], not_listed integer, next_occurrence date, next_instant timestamptz, unarmed text)
RETURNS TABLE (occurrence_key date, due_at timestamptz, lease_token uuid, attempts integer)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
#variable_conflict use_column
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  s platform.schedules; n integer := coalesce(cardinality(missed_keys), 0); keys date[]; dues timestamptz[];
  listed integer; fire_from integer; fired boolean := false; reason text; last_key date := from_key; claim uuid; BEGIN
  IF (next_occurrence IS NULL) <> (next_instant IS NULL) OR (unarmed IS NOT NULL AND next_occurrence IS NOT NULL)
     OR unarmed NOT IN ('calendar') OR n <> coalesce(cardinality(missed_due), 0) OR n > 400
     OR not_listed IS NULL OR not_listed < 0 THEN RAISE EXCEPTION 'schedule.advanceRefused'; END IF;
  SELECT * INTO s FROM platform.schedules x
    WHERE (x.tenant_id, x.environment_id, x.company_id, x.schedule_id) = (t, e, c, id)
      AND x.state = 'active' AND x.next_key = from_key FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'schedule.advanceRefused'; END IF;
  -- Each listed occurrence follows the last (amendment 16), was due at the
  -- decision (S2: nothing early) and is after the arming (D8: no back-firing).
  FOR i IN 1..n LOOP
    IF missed_keys[i] IS NULL OR missed_keys[i] <= last_key OR missed_due[i] IS NULL
       OR missed_due[i] > s.due_floor OR missed_due[i] <= s.armed_at THEN RAISE EXCEPTION 'schedule.advanceRefused'; END IF;
    last_key := missed_keys[i]; END LOOP;
  IF next_occurrence <= last_key OR next_instant <= s.due_floor THEN RAISE EXCEPTION 'schedule.advanceRefused'; END IF;
  UPDATE platform.schedules x SET next_key = next_occurrence, next_due_at = next_instant, suspended_reason = unarmed,
      state = CASE WHEN unarmed IS NOT NULL THEN 'suspended' WHEN next_occurrence IS NULL THEN 'ended' ELSE x.state END
    WHERE (x.tenant_id, x.environment_id, x.company_id, x.schedule_id) = (t, e, c, id);
  -- The original key can already exist (token is null), or its skipped
  -- outcome can be replaced on retry. The count belongs to this advance.
  IF not_listed > 0 THEN
    INSERT INTO platform.schedule_actions (tenant_id, environment_id, company_id, schedule_id,
        action, previous_state, not_listed)
      VALUES (t, e, c, id, 'catchUp', s.state, not_listed); END IF;
  keys := coalesce(missed_keys, '{}'); dues := coalesce(missed_due, '{}');
  IF token IS NOT NULL THEN
    -- The claimed occurrence is the oldest of the backlog.
    keys := ARRAY[from_key] || keys;
    dues := ARRAY[(SELECT o.due_at FROM platform.schedule_occurrences o
      WHERE (o.tenant_id, o.environment_id, o.company_id, o.schedule_id, o.occurrence_key) = (t, e, c, id, from_key)
        AND o.state = 'claimed' AND o.lease_token = token)] || dues;
    IF dues[1] IS NULL THEN RAISE EXCEPTION 'schedule.advanceRefused'; END IF; END IF;
  listed := cardinality(keys);
  fire_from := CASE WHEN s.catch_up = 'latestOnly' THEN listed
    ELSE greatest(1, listed - s.backlog_limit + 1) END;
  FOR i IN 1..listed LOOP
    reason := CASE WHEN unarmed IS NOT NULL THEN 'suspended'
      WHEN s.stale_after IS NOT NULL AND s.due_floor > dues[i] + s.stale_after THEN 'stale'
      WHEN i < fire_from AND s.catch_up = 'latestOnly' THEN 'superseded'
      WHEN i < fire_from THEN 'backlog' END;
    IF reason IS NOT NULL AND i = 1 AND token IS NOT NULL THEN
      UPDATE platform.schedule_occurrences o SET state = 'skipped', skip_reason = reason, lease_token = NULL,
        lease_until = NULL, finished_at = s.due_floor,
        outcome = jsonb_build_object('reason', 'schedule.catchUp')
        WHERE (o.tenant_id, o.environment_id, o.company_id, o.schedule_id, o.occurrence_key) = (t, e, c, id, from_key);
    ELSIF reason IS NOT NULL THEN
      INSERT INTO platform.schedule_occurrences AS o (tenant_id, environment_id, company_id, schedule_id, occurrence_key,
        due_at, schedule_revision, state, skip_reason, finished_at, outcome)
      VALUES (t, e, c, id, keys[i], dues[i], s.revision, 'skipped', reason, s.due_floor,
        jsonb_build_object('reason', 'schedule.catchUp'))
      ON CONFLICT ON CONSTRAINT schedule_occurrences_once DO NOTHING;
    ELSIF fired THEN
      INSERT INTO platform.schedule_occurrences AS o (tenant_id, environment_id, company_id, schedule_id, occurrence_key,
        due_at, schedule_revision, state)
      VALUES (t, e, c, id, keys[i], dues[i], s.revision, 'due')
      ON CONFLICT ON CONSTRAINT schedule_occurrences_once DO NOTHING;
    ELSE
      fired := true;
      IF i = 1 AND token IS NOT NULL THEN claim := token;
      ELSE
        claim := gen_random_uuid();
        INSERT INTO platform.schedule_occurrences AS o (tenant_id, environment_id, company_id, schedule_id,
          occurrence_key, due_at, schedule_revision, state, lease_token, lease_until, attempts, claimed_at)
        VALUES (t, e, c, id, keys[i], dues[i], s.revision, 'claimed', claim, s.due_floor + interval '5 minutes', 1,
          s.due_floor)
        ON CONFLICT ON CONSTRAINT schedule_occurrences_once DO NOTHING;
        IF NOT FOUND THEN claim := NULL; END IF; END IF;
      IF claim IS NOT NULL THEN
        occurrence_key := keys[i]; due_at := dues[i]; lease_token := claim; attempts := 1;
        RETURN NEXT; END IF; END IF; END LOOP; END $$;

-- Worker: step past a schedule whose next occurrence could not be decided or
-- stored (0143). SCHED-2b (confirm item 13): called only for a refusal, never a
-- transient error (TypeScript re-raises those and the claim rolls back), and the
-- code is kept on the schedule even when no occurrence was claimed to carry it.
CREATE OR REPLACE FUNCTION platform.schedule_step_past(c uuid, id uuid, from_key date, token uuid, code text)
RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); BEGIN
  IF t IS NULL OR e IS NULL OR code IS NULL OR code !~ '^[a-zA-Z.]{1,64}$' THEN
    RAISE EXCEPTION 'schedule.stepPastInvalid'; END IF;
  UPDATE platform.schedules s SET state = 'suspended', suspended_reason = 'recurrence', suspended_code = code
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

-- Runtime: the caller's own schedule in one company, locked (the company wall of
-- 0143's definers: a live membership, role and staff account).
CREATE FUNCTION north_star_internal.schedule_own(c uuid, id uuid) RETURNS platform.schedules
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE s platform.schedules; BEGIN
  IF id IS NULL OR NOT north_star_internal.schedule_member(c) THEN RAISE EXCEPTION 'schedule.unavailable'; END IF;
  SELECT * INTO s FROM platform.schedules x
    WHERE (x.tenant_id, x.environment_id, x.company_id, x.schedule_id, x.owner_principal_id)
      = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), c, id,
         north_star_internal.address_principal()) FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'schedule.unavailable'; END IF;
  RETURN s; END $$;

-- Runtime: pause. Nothing of a paused schedule fires: what waits is skipped
-- 'paused' now; a claim already running finishes, and if its lease expires it is
-- skipped, never run again (schedule_claim_due).
CREATE FUNCTION platform.schedule_pause(c uuid, id uuid) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE s platform.schedules := north_star_internal.schedule_own(c, id); BEGIN
  IF s.state <> 'active' THEN RAISE EXCEPTION 'schedule.notActive'; END IF;
  UPDATE platform.schedules x SET state = 'paused'
    WHERE (x.tenant_id, x.environment_id, x.company_id, x.schedule_id) = (s.tenant_id, s.environment_id, c, id);
  -- Its current holder may still finish, but this lease must never be reclaimed.
  UPDATE platform.schedule_occurrences o SET stop_on_expiry = 'paused'
    WHERE (o.tenant_id, o.environment_id, o.company_id, o.schedule_id) = (s.tenant_id, s.environment_id, c, id)
      AND o.state = 'claimed';
  UPDATE platform.schedule_occurrences o SET state = 'skipped', skip_reason = 'paused', finished_at = clock_timestamp(),
      outcome = jsonb_build_object('reason', 'schedule.paused')
    WHERE (o.tenant_id, o.environment_id, o.company_id, o.schedule_id) = (s.tenant_id, s.environment_id, c, id)
      AND o.state = 'due';
  INSERT INTO platform.schedule_actions (tenant_id, environment_id, company_id, schedule_id, action, previous_state,
    actor_principal_id) VALUES (s.tenant_id, s.environment_id, c, id, 'pause', s.state,
    north_star_internal.address_principal()); END $$;

-- Runtime: end. Final: an ended schedule is never saved, resumed or claimed again.
CREATE FUNCTION platform.schedule_end(c uuid, id uuid) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE s platform.schedules := north_star_internal.schedule_own(c, id); BEGIN
  IF s.owner_ended THEN RAISE EXCEPTION 'schedule.notActive'; END IF;
  UPDATE platform.schedules x SET state = 'ended', owner_ended = true, suspended_reason = NULL, next_key = NULL, next_due_at = NULL
    WHERE (x.tenant_id, x.environment_id, x.company_id, x.schedule_id) = (s.tenant_id, s.environment_id, c, id);
  UPDATE platform.schedule_occurrences o SET state = 'skipped', skip_reason = 'ended', finished_at = clock_timestamp(),
      outcome = jsonb_build_object('reason', 'schedule.ended')
    WHERE (o.tenant_id, o.environment_id, o.company_id, o.schedule_id) = (s.tenant_id, s.environment_id, c, id)
      AND o.state = 'due';
  INSERT INTO platform.schedule_actions (tenant_id, environment_id, company_id, schedule_id, action, previous_state,
    actor_principal_id) VALUES (s.tenant_id, s.environment_id, c, id, 'end', s.state,
    north_star_internal.address_principal()); END $$;

-- Runtime: resume a paused schedule (or one suspended for its rule or calendar),
-- armed again at this instant (D8, GL amendment 30: the paused dates never fire).
-- TypeScript listed the dates from the stored next key that fell before the
-- resume (`skipped_*`, at most 400, `not_listed` older) and the first after it;
-- each listed date is recorded skipped ('paused' or 'suspended').
CREATE FUNCTION platform.schedule_resume(c uuid, id uuid, from_key date, skipped_keys date[],
  skipped_due timestamptz[], not_listed integer, next_occurrence date, next_instant timestamptz, unarmed text)
RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE s platform.schedules := north_star_internal.schedule_own(c, id); armed timestamptz := transaction_timestamp();
  n integer := coalesce(cardinality(skipped_keys), 0); last_key date; missed_reason text; BEGIN
  IF NOT (s.state = 'paused' OR (s.state = 'suspended' AND s.suspended_reason IN ('recurrence','calendar'))) THEN
    RAISE EXCEPTION 'schedule.resumeRefused'; END IF;
  IF from_key IS DISTINCT FROM s.next_key THEN RAISE EXCEPTION 'schedule.conflict'; END IF;
  IF (next_occurrence IS NULL) <> (next_instant IS NULL) OR (unarmed IS NOT NULL AND next_occurrence IS NOT NULL)
     OR unarmed NOT IN ('calendar') OR n <> coalesce(cardinality(skipped_due), 0) OR n > 400
     OR not_listed IS NULL OR not_listed < 0 OR (from_key IS NULL AND n + not_listed > 0) THEN
    RAISE EXCEPTION 'schedule.invalid'; END IF;
  IF next_instant IS NOT NULL AND next_instant <= armed THEN RAISE EXCEPTION 'schedule.beforeArmed'; END IF;
  missed_reason := CASE s.state WHEN 'paused' THEN 'paused' ELSE 'suspended' END;
  FOR i IN 1..n LOOP
    IF skipped_keys[i] IS NULL OR skipped_keys[i] < from_key OR skipped_keys[i] <= last_key OR skipped_due[i] IS NULL
       OR skipped_due[i] >= next_instant THEN RAISE EXCEPTION 'schedule.invalid'; END IF;
    last_key := skipped_keys[i];
    INSERT INTO platform.schedule_occurrences AS o (tenant_id, environment_id, company_id, schedule_id, occurrence_key,
      due_at, schedule_revision, state, skip_reason, finished_at, outcome)
    VALUES (s.tenant_id, s.environment_id, c, id, skipped_keys[i], skipped_due[i], s.revision,
      'skipped', missed_reason, armed,
      jsonb_build_object('reason', 'schedule.' || s.state))
    ON CONFLICT ON CONSTRAINT schedule_occurrences_once DO NOTHING; END LOOP;
  IF next_occurrence <= last_key THEN RAISE EXCEPTION 'schedule.invalid'; END IF;
  UPDATE platform.schedules x SET armed_at = armed, next_key = next_occurrence, next_due_at = next_instant,
      suspended_reason = unarmed,
      state = CASE WHEN unarmed IS NOT NULL THEN 'suspended' WHEN next_occurrence IS NULL THEN 'ended' ELSE 'active' END
    WHERE (x.tenant_id, x.environment_id, x.company_id, x.schedule_id) = (s.tenant_id, s.environment_id, c, id);
  INSERT INTO platform.schedule_actions (tenant_id, environment_id, company_id, schedule_id, action, previous_state,
    skipped, not_listed, actor_principal_id) VALUES (s.tenant_id, s.environment_id, c, id, 'resume', s.state, n,
    not_listed, north_star_internal.address_principal()); END $$;

-- Runtime: retry a failed occurrence, or run one the switch-on bound held back,
-- under the SAME key (amendment 14: a retry is never a second effect; the
-- handler's effect key is the schedule and civil date). Bounded: three retries
-- per occurrence. Visible: each retry is an action row holding what it replaced.
-- Run-out schedules can retry too, within the same stale window.
CREATE FUNCTION platform.schedule_retry(c uuid, id uuid, key date) RETURNS integer
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE s platform.schedules := north_star_internal.schedule_own(c, id); o platform.schedule_occurrences; BEGIN
  IF s.owner_ended OR s.state IN ('paused','suspended') THEN RAISE EXCEPTION 'schedule.notActive'; END IF;
  SELECT * INTO o FROM platform.schedule_occurrences x
    WHERE (x.tenant_id, x.environment_id, x.company_id, x.schedule_id, x.occurrence_key)
      = (s.tenant_id, s.environment_id, c, id, key) FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'schedule.unavailable'; END IF;
  IF NOT (o.state = 'failed' OR (o.state = 'skipped' AND o.skip_reason = 'backlog')) THEN
    RAISE EXCEPTION 'schedule.retryRefused'; END IF;
  IF o.retries >= 3 THEN RAISE EXCEPTION 'schedule.retryExhausted'; END IF;
  IF s.stale_after IS NOT NULL AND greatest(s.due_floor, clock_timestamp()) > o.due_at + s.stale_after THEN
    RAISE EXCEPTION 'schedule.retryStale'; END IF;
  INSERT INTO platform.schedule_actions (tenant_id, environment_id, company_id, schedule_id, action, occurrence_key,
    retry_number, previous_state, previous_outcome, actor_principal_id)
  VALUES (s.tenant_id, s.environment_id, c, id, 'retry', key, o.retries + 1, o.state, o.outcome,
    north_star_internal.address_principal());
  UPDATE platform.schedule_occurrences x SET state = 'due', skip_reason = NULL, finished_at = NULL, outcome = NULL,
      attempts = 0, retries = o.retries + 1, stop_on_expiry = NULL
    WHERE (x.tenant_id, x.environment_id, x.company_id, x.schedule_id, x.occurrence_key)
      = (s.tenant_id, s.environment_id, c, id, key);
  RETURN o.retries + 1; END $$;

-- The initial policy is part of creation, even if the rule was exhausted
-- before arming. Keep the normal owner's setter closed on ended schedules.
CREATE FUNCTION platform.schedule_create(c uuid, id uuid, schedule_kind text, rule jsonb, body jsonb,
  next_occurrence date, next_instant timestamptz, unarmed text, policy text, stale interval, backlog integer)
RETURNS integer
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE revision integer; BEGIN
  revision := platform.schedule_save(c, id, schedule_kind, rule, body, 0, next_occurrence, next_instant, unarmed);
  UPDATE platform.schedules x SET catch_up = policy, stale_after = stale, backlog_limit = backlog
    WHERE (x.tenant_id, x.environment_id, x.company_id, x.schedule_id) =
      (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), c, id);
  RETURN revision; END $$;
REVOKE ALL ON FUNCTION platform.schedule_create(uuid, uuid, text, jsonb, jsonb, date, timestamptz, text, text, interval, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.schedule_create(uuid, uuid, text, jsonb, jsonb, date, timestamptz, text, text, interval, integer) TO north_star_runtime;

-- Runtime: the catch-up policy (the kind's at creation; the owner's afterwards).
CREATE FUNCTION platform.schedule_set_catch_up(c uuid, id uuid, policy text, stale interval, backlog integer)
RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE s platform.schedules := north_star_internal.schedule_own(c, id); BEGIN
  IF s.state = 'ended' THEN RAISE EXCEPTION 'schedule.notActive'; END IF;
  UPDATE platform.schedules x SET catch_up = policy, stale_after = stale, backlog_limit = backlog
    WHERE (x.tenant_id, x.environment_id, x.company_id, x.schedule_id) = (s.tenant_id, s.environment_id, c, id); END $$;

-- Runtime: what was done to one of the caller's schedules, newest first (who
-- paused, resumed, ended or retried it, and what each retry replaced).
CREATE FUNCTION platform.schedule_history(c uuid, id uuid)
RETURNS TABLE (action text, occurrence_key date, retry_number integer, previous_state text, previous_outcome jsonb,
  skipped integer, not_listed integer, actor_principal_id uuid, created_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
#variable_conflict use_column BEGIN
  IF NOT north_star_internal.schedule_member(c) THEN RETURN; END IF;
  RETURN QUERY SELECT a.action, a.occurrence_key, a.retry_number, a.previous_state, a.previous_outcome, a.skipped,
      a.not_listed, a.actor_principal_id, a.created_at
    FROM platform.schedule_actions a JOIN platform.schedules s USING (tenant_id, environment_id, company_id, schedule_id)
    WHERE (a.tenant_id, a.environment_id, a.company_id, a.schedule_id, s.owner_principal_id) = (north_star_internal.trusted_tenant_id(),
          north_star_internal.trusted_environment_id(), c, id, north_star_internal.address_principal())
    ORDER BY a.created_at DESC, a.action_id LIMIT 100; END $$;

REVOKE ALL ON FUNCTION north_star_internal.schedule_lifecycle_guard(), north_star_internal.schedule_own(uuid, uuid),
  platform.schedule_claim_due(integer, timestamptz),
  platform.schedule_advance(uuid, uuid, date, uuid, date[], timestamptz[], integer, date, timestamptz, text),
  platform.schedule_pause(uuid, uuid), platform.schedule_end(uuid, uuid),
  platform.schedule_resume(uuid, uuid, date, date[], timestamptz[], integer, date, timestamptz, text),
  platform.schedule_retry(uuid, uuid, date), platform.schedule_set_catch_up(uuid, uuid, text, interval, integer),
  platform.schedule_history(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.schedule_pause(uuid, uuid), platform.schedule_end(uuid, uuid),
  platform.schedule_resume(uuid, uuid, date, date[], timestamptz[], integer, date, timestamptz, text),
  platform.schedule_retry(uuid, uuid, date), platform.schedule_set_catch_up(uuid, uuid, text, interval, integer),
  platform.schedule_history(uuid, uuid) TO north_star_runtime;
GRANT EXECUTE ON FUNCTION platform.schedule_claim_due(integer, timestamptz),
  platform.schedule_advance(uuid, uuid, date, uuid, date[], timestamptz[], integer, date, timestamptz, text)
  TO north_star_workflow_worker;
