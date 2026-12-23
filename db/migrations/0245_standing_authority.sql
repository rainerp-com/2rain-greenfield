-- SCHED-3A (docs/design-notes/SCHEDULER-SHARED.md §4 with its read's amendments 7,
-- 10-12, 25, 27, 28, 34; BILL-RUN-DESIGN read, changes 9-17; ADR-0073 "Standing
-- authority"): the authority of work that runs without a person.
--
--   1. A robot is a principal of its own, one per schedule. It never has a staff
--      account, a role, a membership or a grant, and it never stands where a person
--      is asked for (`standing_never_a_person`).
--   2. A standing authority lets one executor carry out listed operations in one
--      company for one owner, the holder. Only the holder's own signed decision
--      (0092) makes it live. Any owner ends it at once. It is suspended when the
--      holder loses a listed right, the company, the owner's seat or the account.
--      Ended and suspended are final: running again takes a new authority.
--   3. `standing_authority_grants` answers every permission question: the holder's
--      live rights ∩ the list ∩ the company, while the work is leased.
--   4. `standing_attribution_guard` asks it all again under lock on the audit row,
--      inside the write's own transaction.
--
-- Nothing here is switched on: no kind of work is registered, no host runs one, and no
-- page offers the decision. Tables carry no grants; only the definers below reach them.
-- Lock order everywhere: policy epoch, holder's account, authority, schedule, work.

CREATE TABLE platform.standing_robots (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL,
  principal_id uuid NOT NULL DEFAULT gen_random_uuid(),
  schedule_id uuid NOT NULL,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, environment_id, principal_id),
  -- One robot for the life of a schedule. An operation receipt (0010) names its
  -- principal, so a new holder's run must still find what the last one wrote.
  CONSTRAINT standing_robots_schedule UNIQUE (tenant_id, environment_id, schedule_id),
  FOREIGN KEY (tenant_id, environment_id, company_id, schedule_id)
    REFERENCES platform.schedules (tenant_id, environment_id, company_id, schedule_id)
);

CREATE TABLE platform.standing_authorities (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL,
  authority_id uuid NOT NULL DEFAULT gen_random_uuid(),
  schedule_id uuid NOT NULL,
  -- What was signed is what runs: an edited schedule needs a new yes.
  schedule_revision integer NOT NULL,
  robot_principal_id uuid, ai_principal_id uuid,
  holder_principal_id uuid NOT NULL,
  -- Sorted [{operation, permission, resource}]; a null operation is a read or a
  -- gateway boundary the listed operations need.
  allowed jsonb NOT NULL CHECK (jsonb_typeof(allowed) = 'array'),
  state text NOT NULL DEFAULT 'prepared' CHECK (state IN ('prepared','live','suspended','ended')),
  prepared_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  proof_id uuid REFERENCES platform.staff_decision_proofs,
  granted_at timestamptz,
  stopped_at timestamptz, stopped_by uuid,
  stop_reason text CHECK (stop_reason IN ('owner','replaced','account','seat','company','right')),
  PRIMARY KEY (tenant_id, environment_id, authority_id),
  FOREIGN KEY (tenant_id, environment_id, company_id, schedule_id)
    REFERENCES platform.schedules (tenant_id, environment_id, company_id, schedule_id),
  FOREIGN KEY (tenant_id, environment_id, schedule_id, schedule_revision)
    REFERENCES platform.schedule_revisions (tenant_id, environment_id, schedule_id, revision),
  FOREIGN KEY (tenant_id, environment_id, robot_principal_id) REFERENCES platform.standing_robots,
  FOREIGN KEY (tenant_id, environment_id, ai_principal_id) REFERENCES platform.ai_employee_accounts,
  FOREIGN KEY (tenant_id, environment_id, holder_principal_id) REFERENCES platform.staff_accounts,
  CONSTRAINT standing_authorities_one_executor CHECK (num_nonnulls(robot_principal_id, ai_principal_id) = 1),
  CONSTRAINT standing_authorities_granted CHECK ((proof_id IS NULL) = (granted_at IS NULL)
    AND (state <> 'prepared' OR granted_at IS NULL) AND (state NOT IN ('live','suspended') OR granted_at IS NOT NULL)),
  CONSTRAINT standing_authorities_stopped CHECK ((state IN ('suspended','ended')) = (stopped_at IS NOT NULL)
    AND (stopped_at IS NULL) = (stop_reason IS NULL)
    AND (stopped_by IS NOT NULL) = (stop_reason IS NOT NULL AND stop_reason IN ('owner','replaced')))
);
CREATE UNIQUE INDEX standing_authorities_one_live ON platform.standing_authorities
  (tenant_id, environment_id, schedule_id) WHERE state = 'live';

ALTER TABLE platform.standing_robots ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.standing_robots FORCE ROW LEVEL SECURITY;
ALTER TABLE platform.standing_authorities ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.standing_authorities FORCE ROW LEVEL SECURITY;
REVOKE ALL ON platform.standing_robots, platform.standing_authorities
  FROM PUBLIC, north_star_runtime, north_star_workflow_worker;

-- Robot ids are minted here and never reused, so the tenant and the id decide.
CREATE FUNCTION platform.is_standing_robot(t uuid, p uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT p IS NOT NULL AND EXISTS (SELECT FROM platform.standing_robots r
    WHERE (r.tenant_id, r.principal_id) = (t, p))
$$;
-- Amendment 10: the one answer to "is this principal something other than a person".
CREATE FUNCTION north_star_internal.is_not_a_person(t uuid, e uuid, p uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT p IS NULL OR platform.is_ai_employee(t, e, p) OR platform.is_standing_robot(t, p)
    OR EXISTS (SELECT FROM platform.workflow_definitions w WHERE w.tenant_id = t AND w.automation_principal_id = p)
$$;

-- Every column where the platform records a person, a decider, a signer, the owner of
-- a yes or somebody who holds rights: a robot is refused there, whatever wrote the row.
-- Rows that reference a staff account (sessions, proofs, inbox, time) need no more.
CREATE FUNCTION north_star_internal.standing_never_a_person() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE written jsonb := to_jsonb(NEW); named text; BEGIN
  FOREACH named IN ARRAY TG_ARGV LOOP
    IF platform.is_standing_robot(NEW.tenant_id, (written->>named)::uuid) THEN
      RAISE EXCEPTION 'standing.notAPerson'; END IF; END LOOP;
  RETURN NEW; END $$;
DO $$ DECLARE x record; BEGIN
  FOR x IN SELECT * FROM (VALUES
    -- accounts and rights
    ('staff_accounts', '{principal_id}'::text[]), ('ai_employee_accounts', '{principal_id}'),
    ('workflow_definitions', '{automation_principal_id}'), ('current_policy_memberships', '{principal_id}'),
    ('release_approver_eligibility_events', '{principal_id,changed_by}'),
    ('release_executor_authority_events', '{principal_id,changed_by}'),
    -- deciders, approvers, signers, holders
    ('release_approvals', '{approving_human_id,initiating_human_id,issuing_actor_id}'),
    ('ai_employee_issuances', '{human_id}'),
    ('ai_employee_decisions', '{decided_by}'), ('ai_settings', '{set_by}'),
    ('record_move_approvals', '{decided_by}'), ('record_move_approval_decisions', '{decided_by,requested_by}'),
    ('workflow_pending_approvals', '{decided_by}'), ('workflow_retry_decisions', '{decided_by}'),
    ('record_import_decisions', '{principal_id}'), ('record_template_reviews', '{principal_id}'),
    ('tax_catalog_reviews', '{principal_id}'), ('connection_mapping_confirmations', '{confirmed_by}'),
    ('fixed_asset_account_settings', '{set_by}'), ('staff_activation_settings', '{set_by}'),
    ('release_activation_history', '{approving_human_id,initiating_human_id}'),
    ('workflow_activation_watermarks', '{approver_id}'), ('signature_outcomes', '{signer_principal_id}'), ('schedules', '{owner_principal_id}'),
    -- a person's yes, spent by the writer it was given to (amendment 7, invariant S10)
    ('confirmation_grants', '{principal_id}'), ('ledger_approval_grants', '{principal_id,human_id}'),
    ('open_item_approval_grants', '{principal_id,human_id}'), ('booking_approval_grants', '{principal_id,human_id}'),
    ('inventory_document_grants', '{principal_id,human_id}'), ('inventory_legacy_grants', '{principal_id,human_id}'),
    ('custody_grants', '{principal_id,human_id}'), ('linked_step_runs', '{human_id}'),
    -- who recorded a send or took one back (0243), and the owner's one-way yes to lots and serials (0244)
    ('open_item_sends', '{recorded_by}'), ('open_item_send_withdrawals', '{recorded_by}'),
    ('stock_tracking_switches', '{principal_id}')
  ) AS v(tab, named) LOOP
    EXECUTE format('CREATE TRIGGER standing_never_a_person BEFORE INSERT OR UPDATE OF %s ON platform.%I
      FOR EACH ROW EXECUTE FUNCTION north_star_internal.standing_never_a_person(%s)',
      (SELECT string_agg(quote_ident(c), ',') FROM unnest(x.named) c), x.tab,
      (SELECT string_agg(quote_literal(c), ',') FROM unnest(x.named) c)); END LOOP; END $$;

-- 0222's question asked no account or membership, so a robot passed it.
CREATE OR REPLACE FUNCTION north_star_internal.move_approval_is_person(p_principal uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT NOT north_star_internal.is_not_a_person(north_star_internal.trusted_tenant_id(),
    north_star_internal.trusted_environment_id(), p_principal)
$$;

-- 0244 asked only about AI employees.
CREATE OR REPLACE FUNCTION platform.stock_tracking_owner() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(platform.staff_has_role(t, e, p, 'staff-owner') AND NOT north_star_internal.is_not_a_person(t, e, p), false)
    FROM (SELECT north_star_internal.trusted_tenant_id() AS t, north_star_internal.trusted_environment_id() AS e,
                 nullif(current_setting('north_star.principal_id', true), '')::uuid AS p) who
$$;

CREATE FUNCTION north_star_internal.standing_is_owner(t uuid, e uuid, p uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT NOT north_star_internal.is_not_a_person(t, e, p) AND platform.staff_has_role(t, e, p, 'staff-owner')
$$;

-- One principal's live grants of one permission that reach the company.
CREATE FUNCTION north_star_internal.standing_live_grants(t uuid, e uuid, p uuid, c uuid, permission text, resource text)
RETURNS TABLE (grant_role_id uuid, role_key text, legal_entity_id uuid)
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT g.role_id, r.role_key, m.legal_entity_id
    FROM platform.current_policy_memberships m
    JOIN platform.current_policy_roles r USING (tenant_id, environment_id, role_id)
    JOIN platform.current_policy_permission_grants g USING (tenant_id, environment_id, role_id)
   WHERE (m.tenant_id, m.environment_id, m.principal_id) = (t, e, p)
     AND m.revoked_at IS NULL AND r.revoked_at IS NULL AND g.revoked_at IS NULL
     AND (g.permission_id, g.resource_id) = (permission, resource)
     AND (c IS NULL OR m.legal_entity_id IS NULL OR m.legal_entity_id = c)
$$;

-- Why the holder no longer carries the authority, read now; null while they do.
CREATE FUNCTION north_star_internal.standing_holder_lapse(a platform.standing_authorities) RETURNS text
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE
    WHEN NOT EXISTS (SELECT FROM platform.staff_accounts s WHERE (s.tenant_id, s.environment_id, s.principal_id)
        = (a.tenant_id, a.environment_id, a.holder_principal_id) AND s.status = 'active') THEN 'account'
    WHEN NOT north_star_internal.standing_is_owner(a.tenant_id, a.environment_id, a.holder_principal_id) THEN 'seat'
    ELSE (SELECT min(CASE WHEN EXISTS (SELECT FROM north_star_internal.standing_live_grants(a.tenant_id, a.environment_id,
          a.holder_principal_id, NULL, x->>'permission', x->>'resource')) THEN 'company' ELSE 'right' END)
        FROM jsonb_array_elements(a.allowed) x
       WHERE NOT EXISTS (SELECT FROM north_star_internal.standing_live_grants(a.tenant_id, a.environment_id,
          a.holder_principal_id, a.company_id, x->>'permission', x->>'resource'))) END
$$;

-- BILL-RUN read, change 14: the one question "is this work leased to the caller now,
-- under this authority". It knows occurrences; a later kind of work item is added here
-- and nowhere else. `hold` keeps the schedule and the work until the caller commits.
-- A rule that has run out is 'ended' without its owner ending it (0162): the last
-- occurrence still runs. A pause outlives a quick resume for a lease held at the time.
CREATE FUNCTION north_star_internal.standing_work_leased(a platform.standing_authorities, work text, token uuid, hold boolean)
RETURNS boolean LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF token IS NULL OR work IS NULL THEN RETURN false; END IF;
  IF hold THEN
    PERFORM 1 FROM platform.schedules s WHERE (s.tenant_id, s.environment_id, s.company_id, s.schedule_id)
      = (a.tenant_id, a.environment_id, a.company_id, a.schedule_id) FOR SHARE;
    PERFORM 1 FROM platform.schedule_occurrences o WHERE (o.tenant_id, o.environment_id, o.schedule_id, o.lease_token)
      = (a.tenant_id, a.environment_id, a.schedule_id, token) FOR SHARE; END IF;
  RETURN EXISTS (SELECT FROM platform.schedule_occurrences o
    JOIN platform.schedules s USING (tenant_id, environment_id, company_id, schedule_id)
    WHERE (o.tenant_id, o.environment_id, o.company_id, o.schedule_id) = (a.tenant_id, a.environment_id, a.company_id, a.schedule_id)
      AND o.schedule_revision = a.schedule_revision
      AND work = 'occurrence:' || o.schedule_id::text || ':' || o.occurrence_key::text
      AND o.state = 'claimed' AND o.lease_token = token AND o.stop_on_expiry IS NULL
      AND o.lease_until > greatest(s.due_floor, clock_timestamp())
      AND (s.state = 'active' OR (s.state = 'ended' AND NOT s.owner_ended))); END $$;

-- The authority the caller may act under now, or null: live, this executor's, its
-- holder still standing, its work leased. `hold` takes the locks in the file's order,
-- so a write and whatever would stop it happen one after the other.
CREATE FUNCTION north_star_internal.standing_open(authority uuid, executor uuid, work text, token uuid, hold boolean)
RETURNS platform.standing_authorities LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  a platform.standing_authorities; BEGIN
  SELECT * INTO a FROM platform.standing_authorities x
    WHERE (x.tenant_id, x.environment_id, x.authority_id) = (t, e, authority);
  IF hold AND a.authority_id IS NOT NULL THEN
    PERFORM 1 FROM platform.current_policy_epochs x WHERE (x.tenant_id, x.environment_id) = (t, e) FOR SHARE;
    PERFORM 1 FROM platform.staff_accounts x
      WHERE (x.tenant_id, x.environment_id, x.principal_id) = (t, e, a.holder_principal_id) FOR SHARE;
    PERFORM 1 FROM platform.ai_employee_accounts x
      WHERE (x.tenant_id, x.environment_id, x.principal_id) = (t, e, a.ai_principal_id) FOR SHARE;
    SELECT * INTO a FROM platform.standing_authorities x
      WHERE (x.tenant_id, x.environment_id, x.authority_id) = (t, e, authority) FOR SHARE; END IF;
  IF a.state IS DISTINCT FROM 'live' OR executor IS NULL
    OR executor IS DISTINCT FROM coalesce(a.robot_principal_id, a.ai_principal_id)
    OR (a.ai_principal_id IS NOT NULL AND NOT EXISTS (SELECT FROM platform.ai_employee_accounts x
      WHERE (x.tenant_id, x.environment_id, x.principal_id) = (t, e, a.ai_principal_id) AND x.status = 'active' AND NOT x.stopped))
    OR north_star_internal.standing_holder_lapse(a) IS NOT NULL
    OR NOT north_star_internal.standing_work_leased(a, work, token, hold)
    THEN RETURN NULL; END IF;
  RETURN a; END $$;

-- What the request context names (request-context.ts), as 0156 names an issuance.
CREATE FUNCTION north_star_internal.standing_open_here(hold boolean) RETURNS platform.standing_authorities
LANGUAGE sql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
  SELECT north_star_internal.standing_open(nullif(current_setting('north_star.standing_authority_id', true), '')::uuid,
    nullif(current_setting('north_star.principal_id', true), '')::uuid,
    nullif(current_setting('north_star.standing_work', true), ''),
    nullif(current_setting('north_star.standing_lease', true), '')::uuid, hold)
$$;

-- BILL-RUN read, change 10: the one SQL answer to "the holder's live rights ∩ this
-- authority's list ∩ this company". The policy gateway asks it on every decision; a SQL
-- function that must one day admit a run asks it too. An entry that names an operation
-- answers only for that operation.
CREATE FUNCTION platform.standing_authority_grants(holder uuid, company uuid, permission text, resource text, operation text)
RETURNS TABLE (grant_role_id uuid, role_key text, legal_entity_id uuid, executor_is_ai boolean)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE a platform.standing_authorities := north_star_internal.standing_open_here(false); BEGIN
  IF a.authority_id IS NULL OR (a.holder_principal_id, a.company_id) IS DISTINCT FROM (holder, company)
    OR NOT EXISTS (SELECT FROM jsonb_array_elements(a.allowed) x
      WHERE (x->>'permission', x->>'resource') = (permission, resource)
        AND (x->>'operation' IS NULL OR x->>'operation' = operation)) THEN RETURN; END IF;
  RETURN QUERY SELECT g.*, a.ai_principal_id IS NOT NULL
    FROM north_star_internal.standing_live_grants(a.tenant_id, a.environment_id, a.holder_principal_id, a.company_id,
      permission, resource) g; END $$;

-- An authority only moves forward, and goes live only on its holder's own consumed proof.
CREATE FUNCTION north_star_internal.standing_authority_only_ends() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.state <> 'prepared' THEN RAISE EXCEPTION 'standing.proofRequired'; END IF;
    RETURN NEW; END IF;
  IF TG_OP <> 'UPDATE' OR to_jsonb(NEW) - '{state,proof_id,granted_at,stopped_at,stopped_by,stop_reason}'::text[]
      IS DISTINCT FROM to_jsonb(OLD) - '{state,proof_id,granted_at,stopped_at,stopped_by,stop_reason}'::text[]
    OR (OLD.state, NEW.state) NOT IN (('prepared','live'), ('prepared','ended'), ('live','suspended'), ('live','ended'), ('suspended','ended'))
    OR (NEW.state <> 'live' AND (NEW.proof_id, NEW.granted_at) IS DISTINCT FROM (OLD.proof_id, OLD.granted_at))
    THEN RAISE EXCEPTION 'standing.onlyEnds'; END IF;
  IF NEW.state = 'live' AND NOT EXISTS (SELECT FROM platform.staff_decision_proofs p
      JOIN platform.staff_decision_receipts d USING (tenant_id, environment_id, proof_id)
      WHERE (p.tenant_id, p.environment_id, p.company_id, p.proof_id, p.principal_id, p.decision_kind, p.target_ids)
        = (NEW.tenant_id, NEW.environment_id, NEW.company_id, NEW.proof_id, NEW.holder_principal_id, 'standingAuthority',
           ARRAY[NEW.authority_id]) AND d.refusal IS NULL)
    THEN RAISE EXCEPTION 'standing.proofRequired'; END IF;
  RETURN NEW; END $$;
CREATE TRIGGER standing_authority_only_ends BEFORE INSERT OR UPDATE OR DELETE ON platform.standing_authorities
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.standing_authority_only_ends();
CREATE TRIGGER standing_authorities_no_truncate BEFORE TRUNCATE ON platform.standing_authorities
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.schedule_no_delete();
CREATE TRIGGER standing_robots_fixed BEFORE UPDATE OR DELETE ON platform.standing_robots
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.schedule_no_delete();
CREATE TRIGGER standing_robots_no_truncate BEFORE TRUNCATE ON platform.standing_robots
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.schedule_no_delete();

-- A loss is remembered, so rights that come back do not restart anything. Checked when
-- the losing transaction commits: a role moved to its next version loses nothing.
CREATE FUNCTION north_star_internal.standing_suspend_lapsed() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE a platform.standing_authorities; reason text; BEGIN
  FOR a IN SELECT * FROM platform.standing_authorities x
      WHERE (x.tenant_id, x.environment_id, x.state) = (OLD.tenant_id, OLD.environment_id, 'live') ORDER BY x.authority_id LOOP
    reason := north_star_internal.standing_holder_lapse(a);
    IF reason IS NOT NULL THEN
      UPDATE platform.standing_authorities x SET state = 'suspended', stopped_at = clock_timestamp(), stop_reason = reason
        WHERE (x.tenant_id, x.environment_id, x.authority_id, x.state) = (a.tenant_id, a.environment_id, a.authority_id, 'live'); END IF; END LOOP;
  RETURN NULL; END $$;
CREATE CONSTRAINT TRIGGER standing_suspend_lapsed AFTER UPDATE OR DELETE ON platform.current_policy_memberships
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION north_star_internal.standing_suspend_lapsed();
CREATE CONSTRAINT TRIGGER standing_suspend_lapsed AFTER UPDATE OR DELETE ON platform.current_policy_roles
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION north_star_internal.standing_suspend_lapsed();
CREATE CONSTRAINT TRIGGER standing_suspend_lapsed AFTER UPDATE OR DELETE ON platform.current_policy_permission_grants
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION north_star_internal.standing_suspend_lapsed();
CREATE CONSTRAINT TRIGGER standing_suspend_lapsed AFTER UPDATE OF status ON platform.staff_accounts
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status)
  EXECUTE FUNCTION north_star_internal.standing_suspend_lapsed();

-- Runtime: an owner writes down what a run of one schedule may do for them. It gives
-- nothing until they sign it. `ai` null: the schedule's own robot carries it out.
CREATE FUNCTION platform.standing_authority_prepare(c uuid, schedule uuid, expected_revision integer, listed jsonb, ai uuid)
RETURNS uuid LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  p uuid := north_star_internal.address_principal(); s platform.schedules; robot uuid; a platform.standing_authorities; BEGIN
  PERFORM 1 FROM platform.current_policy_epochs x WHERE (x.tenant_id, x.environment_id) = (t, e) FOR SHARE;
  IF NOT north_star_internal.standing_is_owner(t, e, p) THEN RAISE EXCEPTION 'standing.ownerOnly'; END IF;
  SELECT * INTO s FROM platform.schedules x
    WHERE (x.tenant_id, x.environment_id, x.company_id, x.schedule_id) = (t, e, c, schedule) FOR SHARE;
  IF NOT FOUND OR s.owner_ended OR NOT north_star_internal.schedule_member(c) THEN RAISE EXCEPTION 'standing.unavailable'; END IF;
  IF s.revision IS DISTINCT FROM expected_revision THEN RAISE EXCEPTION 'standing.scheduleChanged'; END IF;
  IF coalesce(jsonb_typeof(listed), '') <> 'array' THEN RAISE EXCEPTION 'standing.listInvalid'; END IF;
  IF jsonb_array_length(listed) NOT BETWEEN 1 AND 64 OR octet_length(listed::text) > 32768
    OR EXISTS (SELECT FROM jsonb_array_elements(listed) x WHERE jsonb_typeof(x) <> 'object'
      OR x - '{operation,permission,resource}'::text[] <> '{}' OR NOT x ?& '{operation,permission,resource}'::text[]
      OR jsonb_typeof(x->'operation') NOT IN ('string','null')
      OR jsonb_typeof(x->'permission') <> 'string' OR jsonb_typeof(x->'resource') <> 'string')
    OR NOT EXISTS (SELECT FROM jsonb_array_elements(listed) x WHERE x->>'operation' IS NOT NULL)
    THEN RAISE EXCEPTION 'standing.listInvalid'; END IF;
  IF ai IS NOT NULL THEN
    PERFORM 1 FROM platform.ai_employee_accounts x WHERE (x.tenant_id, x.environment_id, x.principal_id) = (t, e, ai)
      AND x.status = 'active' AND NOT x.stopped;
    IF NOT FOUND THEN RAISE EXCEPTION 'standing.unavailable'; END IF;
  ELSE
    INSERT INTO platform.standing_robots (tenant_id, environment_id, company_id, schedule_id, created_by)
      VALUES (t, e, c, schedule, p) ON CONFLICT ON CONSTRAINT standing_robots_schedule DO NOTHING;
    SELECT x.principal_id INTO STRICT robot FROM platform.standing_robots x
      WHERE (x.tenant_id, x.environment_id, x.schedule_id) = (t, e, schedule); END IF;
  INSERT INTO platform.standing_authorities (tenant_id, environment_id, company_id, schedule_id, schedule_revision,
      robot_principal_id, ai_principal_id, holder_principal_id, allowed)
    VALUES (t, e, c, schedule, s.revision, robot, ai, p, (SELECT jsonb_agg(DISTINCT x) FROM jsonb_array_elements(listed) x))
    RETURNING * INTO a;
  IF north_star_internal.standing_holder_lapse(a) IS NOT NULL THEN RAISE EXCEPTION 'standing.notHeld'; END IF;
  RETURN a.authority_id; END $$;

-- The signed decision (0092): the identity service shows these facts, the owner signs
-- them with their passkey, and the verifier applies them once, within five minutes.
CREATE FUNCTION north_star_internal.standing_decision_authority(t uuid, e uuid, p uuid, company uuid, kind text, answer text, ids uuid[])
RETURNS boolean LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  PERFORM 1 FROM platform.current_policy_epochs x WHERE (x.tenant_id, x.environment_id) = (t, e) FOR SHARE;
  RETURN north_star_internal.standing_is_owner(t, e, p); END $$;
CREATE FUNCTION north_star_internal.standing_decision_terms(t uuid, e uuid, p uuid, company uuid, kind text, answer text, target uuid)
RETURNS jsonb LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE a platform.standing_authorities; s platform.schedules; BEGIN
  SELECT * INTO a FROM platform.standing_authorities x
    WHERE (x.tenant_id, x.environment_id, x.company_id, x.authority_id, x.holder_principal_id, x.state)
      = (t, e, company, target, p, 'prepared') FOR UPDATE;
  IF NOT FOUND OR north_star_internal.standing_holder_lapse(a) IS NOT NULL THEN RETURN NULL; END IF;
  SELECT * INTO s FROM platform.schedules x WHERE (x.tenant_id, x.environment_id, x.company_id, x.schedule_id, x.revision)
      = (t, e, company, a.schedule_id, a.schedule_revision) AND NOT x.owner_ended FOR SHARE;
  IF NOT FOUND THEN RETURN NULL; END IF;
  RETURN jsonb_build_object('label', 'Let scheduled work act for you', 'authority', a.authority_id, 'holder', p,
    'actsAs', CASE WHEN a.ai_principal_id IS NULL THEN 'robot' ELSE 'aiEmployee' END,
    'executor', coalesce(a.robot_principal_id, a.ai_principal_id), 'schedule', s.schedule_id, 'work', s.kind,
    'revision', s.revision, 'recurrence', s.recurrence, 'payload', s.payload, 'allowed', a.allowed); END $$;
CREATE FUNCTION north_star_internal.standing_decision_consume(proof platform.staff_decision_proofs, facts jsonb)
RETURNS text LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  UPDATE platform.standing_authorities x SET state = 'ended', stopped_at = clock_timestamp(),
      stopped_by = proof.principal_id, stop_reason = 'replaced'
    WHERE (x.tenant_id, x.environment_id, x.schedule_id, x.state)
      = (proof.tenant_id, proof.environment_id, (facts#>>'{targets,0,schedule}')::uuid, 'live');
  UPDATE platform.standing_authorities x SET state = 'live', proof_id = proof.proof_id, granted_at = clock_timestamp()
    WHERE (x.tenant_id, x.environment_id, x.authority_id) = (proof.tenant_id, proof.environment_id, proof.target_ids[1]);
  IF NOT FOUND THEN RAISE EXCEPTION 'decision target unavailable'; END IF;
  RETURN 'complete'; END $$;
INSERT INTO platform.staff_decision_kinds
  (kind, outcomes, company_mode, max_targets, authority_function, label, display_order, terms_reader, consume_function)
VALUES ('standingAuthority', '{grant}', 'required', 1, 'standing_decision_authority', 'Let scheduled work act for you', 90,
  'standing_decision_terms', 'standing_decision_consume');

-- Runtime: any owner stops one, whoever holds it and whatever its state. A write that
-- already holds the authority finishes first; every later one is refused.
CREATE FUNCTION platform.standing_authority_end(authority uuid) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  p uuid := north_star_internal.address_principal(); BEGIN
  PERFORM 1 FROM platform.current_policy_epochs x WHERE (x.tenant_id, x.environment_id) = (t, e) FOR SHARE;
  IF NOT north_star_internal.standing_is_owner(t, e, p) THEN RAISE EXCEPTION 'standing.ownerOnly'; END IF;
  UPDATE platform.standing_authorities x SET state = 'ended', stopped_at = clock_timestamp(), stopped_by = p, stop_reason = 'owner'
    WHERE (x.tenant_id, x.environment_id, x.authority_id) = (t, e, authority) AND x.state <> 'ended';
  RETURN FOUND; END $$;

-- Runtime: the authorities of one company, for its owners.
CREATE FUNCTION platform.standing_authority_list(c uuid)
RETURNS TABLE (authority_id uuid, schedule_id uuid, holder_principal_id uuid, executor_principal_id uuid, allowed jsonb,
  state text, granted_at timestamptz, stopped_at timestamptz, stopped_by uuid, stop_reason text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT a.authority_id, a.schedule_id, a.holder_principal_id, coalesce(a.robot_principal_id, a.ai_principal_id), a.allowed,
      a.state, a.granted_at, a.stopped_at, a.stopped_by, a.stop_reason
    FROM platform.standing_authorities a
   WHERE (a.tenant_id, a.environment_id, a.company_id) = (north_star_internal.trusted_tenant_id(),
         north_star_internal.trusted_environment_id(), c)
     AND north_star_internal.standing_is_owner(a.tenant_id, a.environment_id, north_star_internal.address_principal())
   ORDER BY a.prepared_at, a.authority_id
$$;

-- Worker: whom the occurrence it leased acts as and for, while it may act at all.
CREATE FUNCTION platform.standing_authority_for_occurrence(c uuid, schedule uuid, key date, token uuid)
RETURNS TABLE (authority_id uuid, executor_principal_id uuid, executor text, holder_principal_id uuid, company_id uuid, work text)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE a platform.standing_authorities; leased text := 'occurrence:' || schedule::text || ':' || key::text; BEGIN
  SELECT * INTO a FROM platform.standing_authorities x WHERE (x.tenant_id, x.environment_id, x.company_id, x.schedule_id, x.state)
    = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), c, schedule, 'live');
  a := north_star_internal.standing_open(a.authority_id, coalesce(a.robot_principal_id, a.ai_principal_id), leased, token, false);
  IF a.authority_id IS NULL THEN RETURN; END IF;
  RETURN QUERY SELECT a.authority_id, coalesce(a.robot_principal_id, a.ai_principal_id),
    CASE WHEN a.ai_principal_id IS NULL THEN 'robot' ELSE 'aiEmployee' END, a.holder_principal_id, a.company_id, leased; END $$;

-- The audit row of every write. A robot is recorded as AUTOMATION acting for the holder
-- under its authority, with no approving person, in every row, refusals included. A
-- SUCCEEDED row is an accepted write: it also names the company and a listed operation,
-- and the authority is read again under lock. Keyed on who executes (amendment 11), so
-- workflow, human and AI chat rows are untouched.
CREATE FUNCTION north_star_internal.standing_attribution_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE robot boolean := platform.is_standing_robot(NEW.tenant_id, NEW.execution_principal_id);
  a platform.standing_authorities; written text; BEGIN
  IF platform.is_standing_robot(NEW.tenant_id, NEW.initiating_human_id)
    OR platform.is_standing_robot(NEW.tenant_id, NEW.approving_human_id)
    OR platform.is_standing_robot(NEW.tenant_id, NEW.delegating_principal_id)
    OR (platform.is_standing_robot(NEW.tenant_id, NEW.subject_principal_id) AND NEW.subject_principal_kind <> 'AUTOMATION')
    THEN RAISE EXCEPTION 'standing.attribution'; END IF;
  SELECT * INTO a FROM platform.standing_authorities x
    WHERE (x.tenant_id, x.environment_id, x.authority_id) = (NEW.tenant_id, NEW.environment_id, NEW.delegation_id);
  IF NOT robot AND a.authority_id IS NULL THEN RETURN NEW; END IF;
  IF a.authority_id IS NULL
    OR NEW.execution_principal_id IS DISTINCT FROM coalesce(a.robot_principal_id, a.ai_principal_id)
    OR NEW.execution_principal_kind <> (CASE WHEN robot THEN 'AUTOMATION' ELSE 'AGENT' END)
    OR NEW.delegating_principal_kind IS DISTINCT FROM 'HUMAN' OR NEW.delegating_principal_id IS DISTINCT FROM a.holder_principal_id
    OR NEW.initiating_human_id IS DISTINCT FROM a.holder_principal_id
    THEN RAISE EXCEPTION 'standing.attribution'; END IF;
  IF NEW.approving_human_id IS NOT NULL THEN RAISE EXCEPTION 'standing.needsAPerson'; END IF;
  IF NEW.outcome <> 'SUCCEEDED' THEN RETURN NEW; END IF;
  written := CASE WHEN NEW.policy_inputs #>> '{legalEntityId,representation}' = 'VALUE'
    THEN NEW.policy_inputs #>> '{legalEntityId,value}' END;
  IF written IS DISTINCT FROM a.company_id::text THEN RAISE EXCEPTION 'standing.otherCompany'; END IF;
  IF NOT EXISTS (SELECT FROM jsonb_array_elements(a.allowed) x WHERE x->>'operation' = NEW.action_id)
    THEN RAISE EXCEPTION 'standing.notListed'; END IF;
  -- The transaction names the authority and its lease; the row must name the same one.
  a := north_star_internal.standing_open_here(true);
  IF a.authority_id IS NULL OR a.authority_id IS DISTINCT FROM NEW.delegation_id
    THEN RAISE EXCEPTION 'standing.notOpen'; END IF;
  RETURN NEW; END $$;
CREATE TRIGGER standing_attribution_guard BEFORE INSERT ON platform.trust_action_invocations
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.standing_attribution_guard();

-- The change document repeats the attribution of its invocation: the same people.
CREATE FUNCTION north_star_internal.standing_change_attribution_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF platform.is_standing_robot(NEW.tenant_id, NEW.initiating_human_id)
    OR platform.is_standing_robot(NEW.tenant_id, NEW.approving_human_id)
    OR platform.is_standing_robot(NEW.tenant_id, NEW.delegating_principal_id)
    OR (platform.is_standing_robot(NEW.tenant_id, NEW.execution_principal_id)
      AND (NEW.execution_principal_kind <> 'AUTOMATION' OR NEW.approving_human_id IS NOT NULL))
    THEN RAISE EXCEPTION 'standing.attribution'; END IF;
  RETURN NEW; END $$;
CREATE TRIGGER standing_change_attribution_guard BEFORE INSERT ON platform.trust_business_change_documents
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.standing_change_attribution_guard();

-- Amendment 12: what a run submits for approval is requested by its holder, so the
-- requester-is-not-the-decider bar holds for them. A request naming no company is refused.
CREATE FUNCTION north_star_internal.standing_requester_is_the_holder() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE a platform.standing_authorities; BEGIN
  IF platform.is_standing_robot(NEW.tenant_id, NEW.requested_by) THEN
    a := north_star_internal.standing_open_here(true);
    IF a.authority_id IS NULL OR a.robot_principal_id IS DISTINCT FROM NEW.requested_by
      OR a.company_id IS DISTINCT FROM NEW.legal_entity_id
      OR NOT EXISTS (SELECT FROM jsonb_array_elements(a.allowed) x WHERE x->>'operation' = NEW.operation_id)
      THEN RAISE EXCEPTION 'standing.requesterUnknown'; END IF;
    NEW.requested_by := a.holder_principal_id; END IF;
  RETURN NEW; END $$;
CREATE TRIGGER standing_requester_is_the_holder BEFORE INSERT ON platform.record_move_approvals
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.standing_requester_is_the_holder();

-- 0156's guard with one addition: the chat-issuance path is unchanged.
CREATE OR REPLACE FUNCTION north_star_internal.ai_attribution_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE a platform.ai_employee_accounts; i platform.ai_employee_issuances; written text; BEGIN
  -- Whatever the row's kind, an AI employee is never its initiating, approving or delegating
  -- person.
  IF platform.is_ai_employee(NEW.tenant_id, NEW.environment_id, NEW.initiating_human_id)
    OR platform.is_ai_employee(NEW.tenant_id, NEW.environment_id, NEW.approving_human_id)
    OR platform.is_ai_employee(NEW.tenant_id, NEW.environment_id, NEW.delegating_principal_id)
    THEN RAISE EXCEPTION 'ai_employee.attribution'; END IF;
  IF NEW.execution_principal_kind <> 'AGENT' THEN
    IF platform.is_ai_employee(NEW.tenant_id, NEW.environment_id, NEW.execution_principal_id)
      THEN RAISE EXCEPTION 'ai_employee.attribution'; END IF;
    RETURN NEW; END IF;
  -- FOR SHARE (account and issuance): a stop or an end waits for this write, and a write
  -- waits for a stop or an end that came first, so "refused in the write's own
  -- transaction" is exact. TRAIN-10 restored the issuance lock (4db7579b6, dropped by
  -- merge 71e4ed891; AI-EMPLOYEE-S1 confirm ruling 1).
  SELECT * INTO a FROM platform.ai_employee_accounts x
   WHERE (x.tenant_id, x.environment_id, x.principal_id) = (NEW.tenant_id, NEW.environment_id, NEW.execution_principal_id)
   FOR SHARE;
  -- An AGENT that is not an AI employee keeps the trust substrate's own rules. An AI
  -- employee's write always names it (RLS binds the execution principal to the trusted one).
  IF a.principal_id IS NULL THEN RETURN NEW; END IF;
  -- SCHED-3A (amendment 11): a routine's row names a standing authority issued to this
  -- same AI employee. The guard after this one decides it, the off switch included.
  IF EXISTS (SELECT FROM platform.standing_authorities s WHERE (s.tenant_id, s.environment_id, s.authority_id, s.ai_principal_id)
      = (NEW.tenant_id, NEW.environment_id, NEW.delegation_id, NEW.execution_principal_id)) THEN RETURN NEW; END IF;
  SELECT * INTO i FROM platform.ai_employee_issuances x
   WHERE (x.tenant_id, x.environment_id, x.issuance_id, x.principal_id) =
     (NEW.tenant_id, NEW.environment_id, NEW.delegation_id, NEW.execution_principal_id)
   FOR SHARE;
  written := CASE WHEN NEW.policy_inputs #>> '{legalEntityId,representation}' = 'VALUE'
    THEN NEW.policy_inputs #>> '{legalEntityId,value}' END;
  IF a.principal_id IS NULL OR i.issuance_id IS NULL
    OR NEW.delegating_principal_kind IS DISTINCT FROM 'HUMAN' OR NEW.delegating_principal_id IS DISTINCT FROM i.human_id
    OR NEW.initiating_human_id IS DISTINCT FROM i.human_id
    OR (NEW.approving_human_id IS NOT NULL AND NEW.approving_human_id <> i.human_id)
    OR (written IS NOT NULL AND written IS DISTINCT FROM i.company_id::text)
    THEN RAISE EXCEPTION 'ai_employee.attribution'; END IF;
  IF NEW.outcome = 'SUCCEEDED' AND (a.status <> 'active' OR a.stopped OR i.ended_at IS NOT NULL)
    THEN RAISE EXCEPTION 'ai_employee.stopped'; END IF;
  RETURN NEW; END $$;

DO $$ DECLARE fn regprocedure; BEGIN
  FOR fn IN SELECT p.oid::regprocedure FROM pg_proc p WHERE p.pronamespace IN ('platform'::regnamespace, 'north_star_internal'::regnamespace)
      AND (p.proname LIKE 'standing\_%' OR p.proname IN ('is_standing_robot', 'is_not_a_person')) LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', fn); END LOOP; END $$;
GRANT EXECUTE ON FUNCTION platform.standing_authority_prepare(uuid, uuid, integer, jsonb, uuid),
  platform.standing_authority_end(uuid), platform.standing_authority_list(uuid),
  platform.standing_authority_grants(uuid, uuid, text, text, text) TO north_star_runtime;
GRANT EXECUTE ON FUNCTION platform.standing_authority_for_occurrence(uuid, uuid, date, uuid) TO north_star_workflow_worker;
