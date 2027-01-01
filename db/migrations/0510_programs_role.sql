-- PROGRAMS-ROLE-1 (docs/execution/packets/PROGRAMS-ROLE-1.md): a workflow that a RECORD starts works with the
-- rights of its own robot, and nobody could give that robot any. An owner gives it a role that is made for
-- programs, with their passkey: the mark (`app`) and the decision (`connectionActivate`) of 0469, used for the
-- robot of a workflow too. No second kind of role, no second kind of decision.
--
--   1. Such a role goes to a program or to the robot of a workflow, never to a person; a person's role gives a
--      robot nothing. The robot holds one in a company that is named, and only what an owner signed for it there.
--   2. It never adds. What a run may is asked in the gateway as before: the grants of the workflow, what its
--      approver held when it went live and holds today, AND this role.
--   3. Giving it, changing it and taking it away each count from the passkey. A go-live can only narrow it
--      (0195). A new version of the workflow has the same robot, and so the same role and no wider one.
--   4. Once the role is gone no step of a run goes on, also none that asks for no right (a proposal, a wait).
--   5. Shut with the word `programs` (0507): nothing is chosen, shown to sign or signed while it is closed.
--
-- What a clock, an email or a file starts has the rights of its person (ADR-0073) and takes no such role.
-- Lock order: release pointer, then the choice, then the membership.

CREATE FUNCTION north_star_internal.is_workflow_robot(t uuid, p uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT p IS NOT NULL AND EXISTS (SELECT FROM platform.workflow_definitions d WHERE (d.tenant_id, d.automation_principal_id) = (t, p)) $$;
-- What starts for a person has that person's rights: the twin of `startedForPerson`.
CREATE FUNCTION north_star_internal.workflow_takes_role(event_type text) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT event_type NOT IN ('northstar.runtime:event.clock-due', 'northstar.runtime:event.mail-received', 'northstar.runtime:event.file-handed-in') $$;
-- The workflow as it is live now, if a role is for it.
CREATE FUNCTION north_star_internal.workflow_with_role(t uuid, e uuid, workflow text) RETURNS platform.workflow_definitions
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT d FROM platform.active_release_pointers a JOIN platform.workflow_definitions d USING (tenant_id, environment_id, release_id)
   WHERE (a.tenant_id, a.environment_id, d.workflow_id) = (t, e, workflow) AND north_star_internal.workflow_takes_role(d.event_type) $$;

-- Each choice of an owner, and which yes signed it. The last signed one counts. No role: it is taken away.
CREATE TABLE platform.workflow_roles (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL,
  workflow_id text NOT NULL CHECK (workflow_id ~ '^[a-z][a-z0-9_.:-]{0,159}$'),
  choice_id uuid NOT NULL DEFAULT gen_random_uuid(),
  role_version uuid, role_key text, label text,
  -- Pairs of a permission and what it is on, as the role had them.
  grants jsonb CHECK (jsonb_typeof(grants) = 'array'),
  chosen_by uuid NOT NULL, chosen_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  proof_id uuid REFERENCES platform.staff_decision_receipts(proof_id), signed_at timestamptz,
  -- Another choice took its place, or the owner took it back, before anybody signed it.
  dropped_at timestamptz,
  PRIMARY KEY (tenant_id, environment_id, choice_id),
  CHECK (num_nonnulls(role_version, role_key, label, grants) IN (0, 4)),
  CHECK ((proof_id IS NULL) = (signed_at IS NULL) AND num_nonnulls(proof_id, dropped_at) < 2)
);
CREATE UNIQUE INDEX workflow_roles_open ON platform.workflow_roles (tenant_id, environment_id, company_id, workflow_id) WHERE proof_id IS NULL AND dropped_at IS NULL;
CREATE INDEX workflow_roles_signed ON platform.workflow_roles (tenant_id, environment_id, company_id, workflow_id, signed_at DESC) WHERE proof_id IS NOT NULL;
ALTER TABLE platform.workflow_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.workflow_roles FORCE ROW LEVEL SECURITY;
REVOKE ALL ON platform.workflow_roles FROM PUBLIC, north_star_runtime, north_star_workflow_worker;
CREATE TRIGGER workflow_roles_no_delete BEFORE DELETE ON platform.workflow_roles FOR EACH ROW EXECUTE FUNCTION north_star_internal.schedule_no_delete();
CREATE TRIGGER workflow_roles_no_truncate BEFORE TRUNCATE ON platform.workflow_roles FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.schedule_no_delete();
-- What was chosen never changes, and what was signed or dropped not at all.
CREATE FUNCTION north_star_internal.workflow_roles_fixed() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF OLD.proof_id IS NOT NULL OR OLD.dropped_at IS NOT NULL
    OR to_jsonb(NEW) - ARRAY['proof_id', 'signed_at', 'dropped_at'] IS DISTINCT FROM to_jsonb(OLD) - ARRAY['proof_id', 'signed_at', 'dropped_at']
    THEN RAISE EXCEPTION 'workflowRole.fixed'; END IF;
  RETURN NEW; END $$;
CREATE TRIGGER workflow_roles_fixed BEFORE UPDATE ON platform.workflow_roles FOR EACH ROW EXECUTE FUNCTION north_star_internal.workflow_roles_fixed();

CREATE FUNCTION north_star_internal.workflow_role_signed(t uuid, e uuid, company uuid, workflow text) RETURNS platform.workflow_roles
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT y FROM platform.workflow_roles y WHERE (y.tenant_id, y.environment_id, y.company_id, y.workflow_id) = (t, e, company, workflow)
    AND y.proof_id IS NOT NULL ORDER BY y.signed_at DESC, y.choice_id LIMIT 1 $$;

-- 0469's guard on who holds which role, with the robot of a workflow beside the app.
CREATE OR REPLACE FUNCTION north_star_internal.program_stands_in_its_company() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE for_programs boolean; BEGIN
  IF platform.is_program(NEW.tenant_id, NEW.principal_id) AND NOT EXISTS (SELECT FROM platform.connections c
      WHERE (c.tenant_id, c.environment_id, c.service_principal, c.company_id)
        = (NEW.tenant_id, NEW.environment_id, NEW.principal_id, NEW.legal_entity_id))
    THEN RAISE EXCEPTION 'program.otherCompany' USING ERRCODE = '42501'; END IF;
  -- A role for an app goes to no person. A role of the company that is not for an app gives
  -- an app, and the robot of a workflow, nothing: a go-live that takes the mark off a role
  -- ends it for them there.
  IF NEW.revoked_at IS NULL THEN
    for_programs := north_star_internal.program_role(NEW.tenant_id, NEW.environment_id, NEW.role_id);
    IF platform.is_program(NEW.tenant_id, NEW.principal_id) OR north_star_internal.is_workflow_robot(NEW.tenant_id, NEW.principal_id) THEN
      IF NOT for_programs AND EXISTS (SELECT FROM platform.current_policy_roles r WHERE (r.tenant_id, r.environment_id, r.role_id) = (NEW.tenant_id, NEW.environment_id, NEW.role_id)
          AND r.staff_role_version) THEN RETURN NULL; END IF;
      -- PROGRAMS-ROLE-1: of a workflow only what an owner signed last for it, in that company, or less.
      IF for_programs AND NOT platform.is_program(NEW.tenant_id, NEW.principal_id) AND NOT EXISTS (
          SELECT FROM (SELECT DISTINCT d.workflow_id FROM platform.workflow_definitions d
              WHERE (d.tenant_id, d.environment_id, d.automation_principal_id) = (NEW.tenant_id, NEW.environment_id, NEW.principal_id)) w
            CROSS JOIN LATERAL north_star_internal.workflow_role_signed(NEW.tenant_id, NEW.environment_id, NEW.legal_entity_id, w.workflow_id) y
           WHERE NOT EXISTS (SELECT FROM platform.current_policy_permission_grants g WHERE (g.tenant_id, g.environment_id, g.role_id) = (NEW.tenant_id, NEW.environment_id, NEW.role_id)
             AND g.revoked_at IS NULL AND NOT coalesce(y.grants @> jsonb_build_array(jsonb_build_array(g.permission_id, g.resource_id)), false)))
        THEN RAISE EXCEPTION 'program.roleNotSigned' USING ERRCODE = '42501'; END IF;
    ELSIF for_programs THEN
      RAISE EXCEPTION 'program.roleForApps' USING ERRCODE = '42501'; END IF; END IF;
  RETURN NEW; END $$;

-- What a robot holds in a company, live.
CREATE FUNCTION north_star_internal.workflow_robot_holds(t uuid, e uuid, company uuid, robot uuid) RETURNS TABLE (permission_id text, resource_id text, for_programs boolean)
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT DISTINCT g.permission_id, g.resource_id, north_star_internal.program_role(t, e, r.role_id)
    FROM platform.current_policy_memberships m JOIN platform.current_policy_roles r USING (tenant_id, environment_id, role_id)
    JOIN platform.current_policy_permission_grants g USING (tenant_id, environment_id, role_id)
   WHERE (m.tenant_id, m.environment_id, m.principal_id) = (t, e, robot) AND (m.legal_entity_id IS NULL OR m.legal_entity_id = company)
     AND m.revoked_at IS NULL AND r.revoked_at IS NULL AND g.revoked_at IS NULL $$;

-- The owner chooses a role for a workflow, or none: take it away. Each waits for the passkey.
CREATE FUNCTION platform.workflow_role_put(company uuid, workflow text, chosen uuid) RETURNS text
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  p uuid := north_star_internal.connection_owner(company); role record; last platform.workflow_roles; waited integer; BEGIN
  IF NOT north_star_internal.code_open('programs') THEN RAISE EXCEPTION 'programs.closed' USING ERRCODE = '42501'; END IF;
  PERFORM north_star_internal.program_design_held(t, e);
  -- Two owners at one moment: one after the other, so that the later one replaces the earlier.
  PERFORM pg_advisory_xact_lock(hashtextextended(concat_ws(':', 'workflow-role', t, e, company, workflow), 0));
  last := north_star_internal.workflow_role_signed(t, e, company, workflow);
  SELECT NULL::uuid AS version, NULL::text AS role_key, NULL::text AS label, NULL::jsonb AS grants INTO role;
  IF chosen IS NOT NULL THEN
    IF (north_star_internal.workflow_with_role(t, e, workflow)).workflow_id IS NULL THEN RAISE EXCEPTION 'workflowRole.notLive' USING ERRCODE = '42704'; END IF;
    SELECT * INTO role FROM north_star_internal.staff_role_catalog(t, e) r WHERE r.version = chosen;
    IF role.version IS NULL OR NOT role.grants @> '[["northstar.programs:permission.app_role"]]' THEN
      RAISE EXCEPTION 'connection.roleNotForApps' USING ERRCODE = '42704'; END IF; END IF;
  UPDATE platform.workflow_roles y SET dropped_at = clock_timestamp() WHERE (y.tenant_id, y.environment_id, y.company_id, y.workflow_id) = (t, e, company, workflow)
    AND y.proof_id IS NULL AND y.dropped_at IS NULL;
  GET DIAGNOSTICS waited = ROW_COUNT;
  IF chosen IS NULL AND last.role_version IS NULL THEN RETURN CASE WHEN waited > 0 THEN 'takenBack' ELSE 'nothing' END; END IF;
  INSERT INTO platform.workflow_roles (tenant_id, environment_id, company_id, workflow_id, role_version, role_key, label, grants, chosen_by)
    VALUES (t, e, company, workflow, role.version, role.role_key, role.label, role.grants, p);
  RETURN 'needsPasskey'; END $$;

-- Acts of the design that these rights bring, by the names the company gave them; `asks`: those it only may ask
-- a person for. And what else is in the role, by its own name, so that nothing is signed unread.
CREATE FUNCTION north_star_internal.workflow_acts_told(t uuid, e uuid, pairs jsonb, asks boolean) RETURNS text
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT string_agg(DISTINCT x->>'label', ', ') FROM platform.active_release_pointers a, LATERAL jsonb_array_elements(platform.document_app(t, e, a.release_id)->'permissions') x
   WHERE (a.tenant_id, a.environment_id) = (t, e) AND x->>'action' <> 'read' AND x->>'lifecycle' IS DISTINCT FROM 'retired'
     AND (pairs @> jsonb_build_array(jsonb_build_array(x->>'permissionId', x #>> '{resource,targetId}'))) IS DISTINCT FROM asks
     AND (NOT asks OR pairs @> jsonb_build_array(jsonb_build_array('northstar.programs:permission.ask_' || split_part(x->>'permissionId', ':permission.', 2)))) $$;
CREATE FUNCTION north_star_internal.workflow_more_told(t uuid, e uuid, pairs jsonb) RETURNS text
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT string_agg(DISTINCT pair->>0, ', ') FROM jsonb_array_elements(pairs) pair
   WHERE pair->>0 NOT LIKE 'northstar.runtime:%' AND pair->>0 NOT LIKE 'northstar.programs:%'
     AND NOT EXISTS (SELECT FROM platform.active_release_pointers a, LATERAL jsonb_array_elements(platform.document_app(t, e, a.release_id)->'permissions') x
       WHERE (a.tenant_id, a.environment_id) = (t, e) AND x->>'permissionId' = pair->>0) $$;

CREATE FUNCTION north_star_internal.workflow_role_digest(y platform.workflow_roles) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT encode(sha256(convert_to(jsonb_build_array(y.choice_id, y.company_id, y.workflow_id, y.role_version, y.grants)::text, 'UTF8')), 'hex') $$;
CREATE FUNCTION north_star_internal.workflow_role_terms(t uuid, e uuid, company uuid, target uuid) RETURNS jsonb
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE y platform.workflow_roles; before platform.workflow_roles; BEGIN
  IF NOT north_star_internal.code_open('programs') THEN RETURN NULL; END IF;
  SELECT * INTO y FROM platform.workflow_roles x WHERE (x.tenant_id, x.environment_id, x.company_id, x.choice_id) = (t, e, company, target)
    AND x.proof_id IS NULL AND x.dropped_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RETURN NULL; END IF;
  before := north_star_internal.workflow_role_signed(t, e, company, y.workflow_id);
  IF y.role_version IS NULL THEN
    RETURN jsonb_build_object('label', 'Take the role from the workflow ' || y.workflow_id, 'workflow', y.workflow_id, 'choice', y.choice_id, 'untilNow', before.label,
      'whatFollows', 'It stops at its next step, also a run that is under way, and what that run asked for can no longer be answered.', 'digestOfRights', north_star_internal.workflow_role_digest(y)); END IF;
  -- A role that is no longer there as it was chosen, or a workflow that is not live, has to be chosen again.
  IF NOT EXISTS (SELECT FROM north_star_internal.staff_role_catalog(t, e) r WHERE r.version = y.role_version)
    OR (north_star_internal.workflow_with_role(t, e, y.workflow_id)).workflow_id IS NULL THEN RETURN NULL; END IF;
  RETURN jsonb_strip_nulls(jsonb_build_object('label', 'Give the workflow ' || y.workflow_id || ' the role ' || y.label, 'workflow', y.workflow_id, 'role', y.label, 'choice', y.choice_id,
    'itMayRead', north_star_internal.program_reads_told(t, e, y.grants),
    'itMayDoItself', north_star_internal.workflow_acts_told(t, e, y.grants, false),
    'notByItself', north_star_internal.workflow_acts_told(t, e, y.grants, true),
    'andBesides', north_star_internal.workflow_more_told(t, e, y.grants),
    'untilNow', before.label,
    'untilNowItRead', CASE WHEN before.role_version IS NOT NULL THEN north_star_internal.program_reads_told(t, e, before.grants) END,
    'untilNowItDidItself', CASE WHEN before.role_version IS NOT NULL THEN north_star_internal.workflow_acts_told(t, e, before.grants, false) END,
    'howFar', 'It does only what its approved text does, and only what whoever approved its live version might do themselves, on that day and today. This role adds nothing to that.',
    'remember', 'A later version of this workflow that is approved works with the same role, and may use all that is in it. It never gets more than is in it without a new yes. Every company has a yes of its own. Taking the role away stops it at its next step.',
    'digestOfRights', north_star_internal.workflow_role_digest(y))); END $$;

-- The decision of 0469, in three parts, each with the robot of a workflow beside an app.
ALTER FUNCTION north_star_internal.connection_staff_terms(uuid, uuid, uuid, uuid, text, text, uuid) RENAME TO connection_staff_terms_apps;
ALTER FUNCTION north_star_internal.connection_consume(platform.staff_decision_proofs, jsonb) RENAME TO connection_consume_apps;
ALTER FUNCTION north_star_internal.connection_choices(uuid, uuid) RENAME TO connection_choices_apps;
CREATE FUNCTION north_star_internal.connection_choices(t uuid, e uuid) RETURNS TABLE (id uuid, company uuid, created_at timestamptz)
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT * FROM north_star_internal.connection_choices_apps(t, e)
  UNION SELECT y.choice_id, y.company_id, y.chosen_at FROM platform.workflow_roles y
   WHERE (y.tenant_id, y.environment_id) = (t, e) AND y.proof_id IS NULL AND y.dropped_at IS NULL AND north_star_internal.code_open('programs') $$;
CREATE FUNCTION north_star_internal.connection_staff_terms(t uuid, e uuid, p uuid, c uuid, kind text, answer text, target uuid) RETURNS jsonb
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF EXISTS (SELECT FROM platform.workflow_roles y WHERE (y.tenant_id, y.environment_id, y.choice_id) = (t, e, target)) THEN
    RETURN north_star_internal.workflow_role_terms(t, e, c, target); END IF;
  RETURN north_star_internal.connection_staff_terms_apps(t, e, p, c, kind, answer, target); END $$;
CREATE FUNCTION north_star_internal.connection_consume(proof platform.staff_decision_proofs, facts jsonb) RETURNS text
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE y platform.workflow_roles; robot uuid; BEGIN
  IF NOT EXISTS (SELECT FROM platform.workflow_roles x WHERE (x.tenant_id, x.environment_id, x.choice_id) = (proof.tenant_id, proof.environment_id, proof.target_ids[1])) THEN
    RETURN north_star_internal.connection_consume_apps(proof, facts); END IF;
  IF NOT north_star_internal.code_open('programs') THEN RAISE EXCEPTION 'programs.closed' USING ERRCODE = '42501'; END IF;
  PERFORM north_star_internal.program_design_held(proof.tenant_id, proof.environment_id);
  UPDATE platform.workflow_roles x SET proof_id = proof.proof_id, signed_at = clock_timestamp()
    WHERE (x.tenant_id, x.environment_id, x.company_id, x.choice_id) = (proof.tenant_id, proof.environment_id, proof.company_id, proof.target_ids[1])
      AND x.proof_id IS NULL AND x.dropped_at IS NULL RETURNING * INTO y;
  -- Kept is what the page said.
  IF y.choice_id IS NULL OR facts #>> '{targets,0,digestOfRights}' IS DISTINCT FROM north_star_internal.workflow_role_digest(y) THEN
    RAISE EXCEPTION 'connection.changed' USING ERRCODE = '40001'; END IF;
  -- The same in every release, also after the workflow was taken off.
  SELECT DISTINCT d.automation_principal_id INTO STRICT robot FROM platform.workflow_definitions d
    WHERE (d.tenant_id, d.environment_id, d.workflow_id) = (y.tenant_id, y.environment_id, y.workflow_id);
  proof.target_ids := ARRAY[robot, y.role_version]; proof.outcome := CASE WHEN y.role_version IS NULL THEN 'revoke' ELSE 'grant' END;
  RETURN north_star_internal.staff_consume_membership(proof, jsonb_build_object('targets', jsonb_build_array(jsonb_build_object('staff', robot),
    jsonb_build_object('roleVersion', y.role_version, 'roleKey', y.role_key, 'permissions', y.grants)))); END $$;

-- Asked before each step of a run that a record began: whether the role that an owner signed is gone. One that
-- never had a role stands at its first question of a right, as before.
CREATE FUNCTION platform.workflow_role_gone(run uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce((SELECT (north_star_internal.workflow_role_signed(d.tenant_id, d.environment_id, i.legal_entity_id, d.workflow_id)).choice_id IS NOT NULL
        AND NOT EXISTS (SELECT FROM north_star_internal.workflow_robot_holds(d.tenant_id, d.environment_id, i.legal_entity_id, d.automation_principal_id) h WHERE h.for_programs)
      FROM platform.workflow_runs r JOIN platform.workflow_instances i USING (tenant_id, environment_id, instance_id)
      JOIN platform.workflow_definitions d ON (d.tenant_id, d.environment_id, d.release_id, d.workflow_id) = (r.tenant_id, r.environment_id, r.release_id, r.workflow_id)
     WHERE (r.tenant_id, r.environment_id, r.run_id) = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), run)
       AND north_star_internal.workflow_takes_role(d.event_type)), false) $$;

-- How each workflow that a role is for stands in a company: which role it has, which waits for a passkey, and of
-- what it needs (`needs`: by workflow the permissions that the application worked out from its approved text) what its
-- role lacks and what whoever approved the live version may not do. For whom the list of workflows shows it to.
CREATE FUNCTION platform.workflow_role_standing(company uuid, needs jsonb)
RETURNS TABLE (workflow_id text, role_label text, since timestamptz, waits text, waits_role text, lacks jsonb, approver text, approver_lacks jsonb, may_give boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  WITH me AS (SELECT north_star_internal.trusted_tenant_id() AS t, north_star_internal.trusted_environment_id() AS e, north_star_internal.connection_principal() AS person)
  SELECT d.workflow_id, CASE WHEN own.held THEN signed.label END, CASE WHEN own.held THEN signed.signed_at END,
      CASE WHEN open.choice_id IS NULL THEN NULL WHEN open.role_version IS NULL THEN 'takeAway' ELSE 'give' END, open.label,
      (SELECT coalesce(jsonb_agg(need ORDER BY need), '[]') FROM jsonb_array_elements_text(coalesce(needs->d.workflow_id, '[]')) need
        WHERE NOT EXISTS (SELECT FROM north_star_internal.workflow_robot_holds(me.t, me.e, company, d.automation_principal_id) h WHERE h.permission_id = need)),
      north_star_internal.workflow_person_name(me.t, me.e, w.approver_id),
      (SELECT coalesce(jsonb_agg(need ORDER BY need), '[]') FROM jsonb_array_elements_text(coalesce(needs->d.workflow_id, '[]')) need
        -- The mark for a list that all companies share is a role's; whoever approved reads that list for all of them.
        WHERE need NOT LIKE 'northstar.programs:%' AND NOT EXISTS (SELECT FROM jsonb_array_elements(w.approver_grants) g
          JOIN platform.current_policy_memberships m ON (m.tenant_id, m.environment_id, m.principal_id, m.role_id) = (me.t, me.e, w.approver_id, (g->>3)::uuid)
            AND m.legal_entity_id IS NOT DISTINCT FROM (g->>2)::uuid AND m.revoked_at IS NULL
          JOIN platform.current_policy_roles r ON (r.tenant_id, r.environment_id, r.role_id) = (me.t, me.e, m.role_id) AND r.revoked_at IS NULL
          JOIN platform.current_policy_permission_grants q ON (q.tenant_id, q.environment_id, q.role_id, q.permission_id, q.resource_id) = (me.t, me.e, m.role_id, need, g->>1) AND q.revoked_at IS NULL
         WHERE g->>0 = need AND (g->>2 IS NULL OR (g->>2)::uuid = company AND NOT needs->d.workflow_id ? ('northstar.programs:permission.shared_read_' || split_part(g->>1, ':entity.', 2))))),
      north_star_internal.standing_is_owner(me.t, me.e, me.person)
    FROM me JOIN platform.active_release_pointers a ON (a.tenant_id, a.environment_id) = (me.t, me.e)
    JOIN platform.workflow_definitions d USING (tenant_id, environment_id, release_id)
    JOIN platform.workflow_activation_watermarks w ON (w.tenant_id, w.environment_id, w.pointer_id, w.fence) = (a.tenant_id, a.environment_id, a.pointer_id, a.fence)
    LEFT JOIN LATERAL north_star_internal.workflow_role_signed(me.t, me.e, company, d.workflow_id) signed ON true
    LEFT JOIN platform.workflow_roles open ON (open.tenant_id, open.environment_id, open.company_id, open.workflow_id) = (me.t, me.e, company, d.workflow_id)
      AND open.proof_id IS NULL AND open.dropped_at IS NULL
    CROSS JOIN LATERAL (SELECT signed.role_version IS NOT NULL
      AND EXISTS (SELECT FROM north_star_internal.workflow_robot_holds(me.t, me.e, company, d.automation_principal_id) h WHERE h.for_programs) AS held) own
   WHERE north_star_internal.workflow_takes_role(d.event_type) AND north_star_internal.code_open('programs') AND north_star_internal.schedule_member(company)
     AND (north_star_internal.workflow_person_may_stop(me.t, me.person) OR me.person = north_star_internal.workflow_owner_of(me.t, me.e, company, d.workflow_id)) $$;

-- The roles for programs that the running design has, for the owner who chooses one.
CREATE FUNCTION platform.workflow_role_choices(company uuid) RETURNS TABLE (version uuid, label text, reads text, does text, grants jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT r.version, r.label, north_star_internal.program_reads_told(me.t, me.e, r.grants), north_star_internal.workflow_acts_told(me.t, me.e, r.grants, false), r.grants
    FROM (SELECT north_star_internal.trusted_tenant_id() AS t, north_star_internal.trusted_environment_id() AS e) me
    CROSS JOIN LATERAL north_star_internal.staff_role_catalog(me.t, me.e) r
   WHERE north_star_internal.code_open('programs') AND north_star_internal.schedule_member(company)
     AND north_star_internal.standing_is_owner(me.t, me.e, north_star_internal.connection_principal())
     AND r.grants @> '[["northstar.programs:permission.app_role"]]' ORDER BY r.label $$;

DO $$ DECLARE fn regprocedure; BEGIN
  FOR fn IN SELECT p.oid::regprocedure FROM pg_proc p WHERE p.pronamespace IN ('platform'::regnamespace, 'north_star_internal'::regnamespace)
      AND p.proname IN ('is_workflow_robot', 'workflow_takes_role', 'workflow_with_role', 'workflow_roles_fixed', 'workflow_role_signed', 'workflow_robot_holds', 'workflow_role_put', 'workflow_acts_told',
        'workflow_more_told', 'workflow_role_digest', 'workflow_role_terms', 'connection_choices', 'connection_staff_terms', 'connection_consume', 'workflow_role_gone', 'workflow_role_standing', 'workflow_role_choices') LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', fn); END LOOP; END $$;
GRANT EXECUTE ON FUNCTION platform.workflow_role_put(uuid, text, uuid), platform.workflow_role_standing(uuid, jsonb), platform.workflow_role_choices(uuid) TO north_star_runtime;
GRANT EXECUTE ON FUNCTION platform.workflow_role_gone(uuid) TO north_star_workflow_worker;

SELECT north_star_internal.erasing_answer('workflow_roles', NULL, false, 'who may do what, and how they sign in', '', '', '', 'workflow_id role_key label grants');
SELECT north_star_internal.program_guard_tables();
