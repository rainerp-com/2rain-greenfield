-- ROLE-OUTLIVES-1 (docs/execution/packets/ROLE-OUTLIVES-1.md): a role that an owner gave to a workflow (0510)
-- outlived it. Nobody saw it any more, and another workflow saved under the same ID worked with it at once.
--
--   1. The go-live that takes a workflow off the design marks what was signed for it (`left_at`). From then on it
--      counts for nobody: whatever runs under that ID later, also the very same program, needs a new yes.
--   2. The robot keeps the role, and the list shows it, until an owner takes it away. While it is there nothing
--      under that ID does a step; once it is gone, a workflow there is like one that never had a role.
--   3. One that rests, or is changed in place, was never off the design and keeps its role. Hence the design is
--      asked and not `workflow_definitions`, which has no row for one that rests.
--
-- It gives nothing and opens nothing: all of it stays shut with the word `programs`.
-- Lock order as in 0510: release pointer, then the choice, then the membership.

ALTER TABLE platform.workflow_roles ADD COLUMN left_at timestamptz,
  -- A role that waits for its passkey is dropped instead; only taking away can wait with the mark.
  ADD CONSTRAINT workflow_roles_left CHECK (left_at IS NULL OR proof_id IS NOT NULL OR role_version IS NULL);
COMMENT ON COLUMN platform.workflow_roles.left_at IS
  'ROLE-OUTLIVES-1: when the workflow was taken off the design. What was signed before counts for no workflow after it.';
INSERT INTO north_star_internal.erasing_columns(schema_name, table_name, column_name, answer) VALUES ('platform', 'workflow_roles', 'left_at', 'none');

CREATE FUNCTION north_star_internal.workflow_roles_left() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE at timestamptz := clock_timestamp(); there text[]; BEGIN
  IF NOT EXISTS (SELECT FROM platform.workflow_roles y WHERE (y.tenant_id, y.environment_id) = (NEW.tenant_id, NEW.environment_id)
      AND y.left_at IS NULL AND y.dropped_at IS NULL) THEN RETURN NULL; END IF;
  SELECT coalesce(array_agg(w->>'workflowId'), '{}') INTO there
    FROM jsonb_array_elements(coalesce(platform.document_app(NEW.tenant_id, NEW.environment_id, NEW.release_id)->'workflows', '[]')) w;
  -- Nobody signs any more for a workflow that is gone.
  UPDATE platform.workflow_roles y SET dropped_at = at WHERE (y.tenant_id, y.environment_id) = (NEW.tenant_id, NEW.environment_id)
    AND y.proof_id IS NULL AND y.dropped_at IS NULL AND y.role_version IS NOT NULL AND y.workflow_id <> ALL (there);
  UPDATE platform.workflow_roles y SET left_at = at WHERE (y.tenant_id, y.environment_id) = (NEW.tenant_id, NEW.environment_id)
    AND y.left_at IS NULL AND y.dropped_at IS NULL AND y.workflow_id <> ALL (there);
  RETURN NULL; END $$;
REVOKE ALL ON FUNCTION north_star_internal.workflow_roles_left() FROM PUBLIC;
CREATE TRIGGER workflow_roles_left AFTER UPDATE OF release_id ON platform.active_release_pointers
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.workflow_roles_left();

-- Functions of 0510, each in one place.
DO $$ DECLARE x record; said text; BEGIN
  FOR x IN SELECT * FROM (VALUES
    -- The mark is set once, and with it nothing else.
    ('north_star_internal.workflow_roles_fixed()', $was$  IF OLD.proof_id IS NOT NULL OR$was$,
      $now$  IF OLD.left_at IS NULL AND NEW.left_at IS NOT NULL AND to_jsonb(NEW) - 'left_at' = to_jsonb(OLD) - 'left_at' THEN RETURN NEW; END IF;
  IF OLD.proof_id IS NOT NULL OR$now$),
    -- Taking away what a workflow left behind says nothing about the one that is there now.
    ('platform.workflow_role_put(uuid,text,uuid)', $was$label, grants, chosen_by)$was$, $now$label, grants, chosen_by, left_at)$now$),
    ('platform.workflow_role_put(uuid,text,uuid)', $was$role.grants, p);$was$, $now$role.grants, p, CASE WHEN chosen IS NULL THEN last.left_at END);$now$),
    -- The release pointer first, as the go-live takes it: the two never wait for each other in a ring.
    ('north_star_internal.workflow_role_terms(uuid,uuid,uuid,uuid)', $was$  SELECT * INTO y FROM platform.workflow_roles x$was$,
      $now$  PERFORM north_star_internal.program_design_held(t, e);
  SELECT * INTO y FROM platform.workflow_roles x$now$),
    ('north_star_internal.workflow_role_terms(uuid,uuid,uuid,uuid)', $was$'whatFollows', 'It stops at its next step, also a run that is under way, and what that run asked for can no longer be answered.',$was$,
      $now$'whatFollows', CASE WHEN before.left_at IS NOT NULL THEN 'The workflow that had this role was taken off the design. Nothing works with it, and this takes it away.'
        WHEN EXISTS (SELECT FROM platform.active_release_pointers a JOIN platform.workflow_definitions d USING (tenant_id, environment_id, release_id)
            WHERE (a.tenant_id, a.environment_id, d.workflow_id) = (t, e, y.workflow_id) AND NOT north_star_internal.workflow_takes_role(d.event_type))
          THEN 'What starts this workflow now takes no role. Nothing works with this one, and this takes it away. The workflow itself runs on.'
        ELSE 'It stops at its next step, also a run that is under way, and what that run asked for can no longer be answered.' END,$now$),
    ('north_star_internal.workflow_role_terms(uuid,uuid,uuid,uuid)', $was$  RETURN jsonb_strip_nulls($was$,
      $now$  -- What another workflow under this ID had is not what this one has until now.
  IF before.left_at IS NOT NULL THEN before := NULL; END IF;
  RETURN jsonb_strip_nulls($now$)
  ) AS v(routine, was, becomes) LOOP
    said := pg_catalog.pg_get_functiondef(x.routine::regprocedure);
    IF length(said) - length(replace(said, x.was, '')) IS DISTINCT FROM length(x.was) THEN
      RAISE EXCEPTION 'role outlives: % no longer says what is exchanged here', x.routine; END IF;
    EXECUTE replace(said, x.was, x.becomes); END LOOP; END $$;

-- As in 0510, and what a workflow left behind holds up whatever runs under its ID until an owner says what is to be.
CREATE OR REPLACE FUNCTION platform.workflow_role_gone(run uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce((SELECT CASE WHEN signed.choice_id IS NULL THEN false WHEN signed.left_at IS NULL THEN NOT own.held ELSE own.held END
      FROM platform.workflow_runs r JOIN platform.workflow_instances i USING (tenant_id, environment_id, instance_id)
      JOIN platform.workflow_definitions d ON (d.tenant_id, d.environment_id, d.release_id, d.workflow_id) = (r.tenant_id, r.environment_id, r.release_id, r.workflow_id)
      CROSS JOIN LATERAL north_star_internal.workflow_role_signed(d.tenant_id, d.environment_id, i.legal_entity_id, d.workflow_id) signed
      CROSS JOIN LATERAL (SELECT EXISTS (SELECT FROM north_star_internal.workflow_robot_holds(d.tenant_id, d.environment_id, i.legal_entity_id, d.automation_principal_id) h WHERE h.for_programs) AS held) own
     WHERE (r.tenant_id, r.environment_id, r.run_id) = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), run)
       AND north_star_internal.workflow_takes_role(d.event_type)), false) $$;

-- The list of 0510 with one answer more, `kept`: why a role stands there that is not used. NULL: it is used, or
-- there is none. `before`: a workflow that was taken off had it, and another has its ID now. `gone`: the workflow
-- is off the design. `rests`: it is there, and nothing starts it. `other`: something starts it now that takes no role.
DROP FUNCTION platform.workflow_role_standing(uuid, jsonb);
CREATE FUNCTION platform.workflow_role_standing(company uuid, needs jsonb)
RETURNS TABLE (workflow_id text, role_label text, since timestamptz, waits text, waits_role text, lacks jsonb, approver text, approver_lacks jsonb, may_give boolean, kept text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  WITH me AS (SELECT north_star_internal.trusted_tenant_id() AS t, north_star_internal.trusted_environment_id() AS e, north_star_internal.connection_principal() AS person)
  , shown AS (
  SELECT d.workflow_id, CASE WHEN own.held THEN signed.label END, CASE WHEN own.held THEN signed.signed_at END,
      CASE WHEN open.choice_id IS NULL THEN NULL WHEN open.role_version IS NULL THEN 'takeAway' ELSE 'give' END, open.label,
      (SELECT coalesce(jsonb_agg(need ORDER BY need), '[]') FROM jsonb_array_elements_text(coalesce(needs->d.workflow_id, '[]')) need
        WHERE signed.left_at IS NOT NULL
          OR NOT EXISTS (SELECT FROM north_star_internal.workflow_robot_holds(me.t, me.e, company, d.automation_principal_id) h WHERE h.permission_id = need)),
      north_star_internal.workflow_person_name(me.t, me.e, w.approver_id),
      (SELECT coalesce(jsonb_agg(need ORDER BY need), '[]') FROM jsonb_array_elements_text(coalesce(needs->d.workflow_id, '[]')) need
        -- The mark for a list that all companies share is a role's; whoever approved reads that list for all of them.
        WHERE need NOT LIKE 'northstar.programs:%' AND NOT EXISTS (SELECT FROM jsonb_array_elements(w.approver_grants) g
          JOIN platform.current_policy_memberships m ON (m.tenant_id, m.environment_id, m.principal_id, m.role_id) = (me.t, me.e, w.approver_id, (g->>3)::uuid)
            AND m.legal_entity_id IS NOT DISTINCT FROM (g->>2)::uuid AND m.revoked_at IS NULL
          JOIN platform.current_policy_roles r ON (r.tenant_id, r.environment_id, r.role_id) = (me.t, me.e, m.role_id) AND r.revoked_at IS NULL
          JOIN platform.current_policy_permission_grants q ON (q.tenant_id, q.environment_id, q.role_id, q.permission_id, q.resource_id) = (me.t, me.e, m.role_id, need, g->>1) AND q.revoked_at IS NULL
         WHERE g->>0 = need AND (g->>2 IS NULL OR (g->>2)::uuid = company AND NOT needs->d.workflow_id ? ('northstar.programs:permission.shared_read_' || split_part(g->>1, ':entity.', 2))))),
      north_star_internal.standing_is_owner(me.t, me.e, me.person), CASE WHEN own.held AND signed.left_at IS NOT NULL THEN 'before' END
    FROM me JOIN platform.active_release_pointers a ON (a.tenant_id, a.environment_id) = (me.t, me.e)
    JOIN platform.workflow_definitions d USING (tenant_id, environment_id, release_id)
    JOIN platform.workflow_activation_watermarks w ON (w.tenant_id, w.environment_id, w.pointer_id, w.fence) = (a.tenant_id, a.environment_id, a.pointer_id, a.fence)
    LEFT JOIN LATERAL north_star_internal.workflow_role_signed(me.t, me.e, company, d.workflow_id) signed ON true
    LEFT JOIN platform.workflow_roles open ON (open.tenant_id, open.environment_id, open.company_id, open.workflow_id) = (me.t, me.e, company, d.workflow_id)
      AND open.proof_id IS NULL AND open.dropped_at IS NULL
    CROSS JOIN LATERAL (SELECT signed.role_version IS NOT NULL
      AND EXISTS (SELECT FROM north_star_internal.workflow_robot_holds(me.t, me.e, company, d.automation_principal_id) h WHERE h.for_programs) AS held) own
   WHERE north_star_internal.workflow_takes_role(d.event_type)
  UNION ALL
  SELECT had.workflow_id, signed.label, signed.signed_at, CASE WHEN open.choice_id IS NOT NULL THEN 'takeAway' END, NULL, '[]', NULL, '[]',
      north_star_internal.standing_is_owner(me.t, me.e, me.person), CASE WHEN live.event_type IS NOT NULL THEN 'other' WHEN signed.left_at IS NOT NULL THEN 'gone' ELSE 'rests' END
    FROM me JOIN platform.active_release_pointers a ON (a.tenant_id, a.environment_id) = (me.t, me.e)
    CROSS JOIN LATERAL (SELECT DISTINCT y.workflow_id FROM platform.workflow_roles y WHERE (y.tenant_id, y.environment_id, y.company_id) = (me.t, me.e, company) AND y.proof_id IS NOT NULL) had
    CROSS JOIN LATERAL north_star_internal.workflow_role_signed(me.t, me.e, company, had.workflow_id) signed
    LEFT JOIN platform.workflow_definitions live ON (live.tenant_id, live.environment_id, live.release_id, live.workflow_id) = (me.t, me.e, a.release_id, had.workflow_id)
    LEFT JOIN platform.workflow_roles open ON (open.tenant_id, open.environment_id, open.company_id, open.workflow_id) = (me.t, me.e, company, had.workflow_id)
      AND open.proof_id IS NULL AND open.dropped_at IS NULL AND open.role_version IS NULL
   WHERE signed.role_version IS NOT NULL AND (live.event_type IS NULL OR NOT north_star_internal.workflow_takes_role(live.event_type))
     AND EXISTS (SELECT FROM (SELECT d.automation_principal_id AS robot FROM platform.workflow_definitions d
           WHERE (d.tenant_id, d.environment_id, d.workflow_id) = (me.t, me.e, had.workflow_id) LIMIT 1) of
         CROSS JOIN LATERAL north_star_internal.workflow_robot_holds(me.t, me.e, company, of.robot) h WHERE h.for_programs))
  SELECT shown.* FROM me CROSS JOIN shown
   WHERE north_star_internal.code_open('programs') AND north_star_internal.schedule_member(company)
     AND (north_star_internal.workflow_person_may_stop(me.t, me.person) OR me.person = north_star_internal.workflow_owner_of(me.t, me.e, company, shown.workflow_id)) $$;
REVOKE ALL ON FUNCTION platform.workflow_role_standing(uuid, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.workflow_role_standing(uuid, jsonb) TO north_star_runtime;
