-- APPROVE-BY-AMOUNT-1: who must approve from which amount, in which order.
--
-- The amount is worked out by the runtime under the record's lock, at the
-- request, at each decision and at the press. Every step an amount asks for is a
-- request of its own in 0119's table: its arguments digest also holds the step,
-- the amount and its currency, so everything 0119 and 0222 bind, refuse, audit
-- and consume holds for each step as it stands. A step's request is written when
-- the one before it is approved. `@owner` names the owner's seat as an approver;
-- no staff role can have that name. No right, grant for a person or table is
-- added. Restated from their last text (0222, 0236, 0277, 0287, 0295), with
-- what is new marked by a comment or by `@owner`.

ALTER TABLE platform.record_move_approvals
  DROP CONSTRAINT record_move_approvals_approver_role_key_check,
  DROP CONSTRAINT record_move_approvals_decided_under_role_key_check,
  ADD CONSTRAINT record_move_approvals_approver_role_key_check
    CHECK (approver_role_key ~ '^([a-z][a-z0-9-]{0,63}|@owner)$'),
  ADD CONSTRAINT record_move_approvals_decided_under_role_key_check
    CHECK (decided_under_role_key ~ '^([a-z][a-z0-9-]{0,63}|@owner)$');

-- 0222: an approver named by role, or the owner's seat. Never without the right.
CREATE OR REPLACE FUNCTION north_star_internal.move_approval_named(
  p_principal uuid, p_permission text, p_resource text, p_company uuid, p_excluded text[],
  p_role text
) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT north_star_internal.move_approval_holds(p_principal, p_permission, p_resource, p_company, p_excluded)
     AND (p_role IS NULL OR (p_role = '@owner' AND platform.staff_has_role(
       north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(),
       p_principal, 'staff-owner')) OR EXISTS (
       SELECT FROM platform.current_policy_memberships m
       JOIN platform.current_policy_roles r USING (tenant_id, environment_id, role_id)
       JOIN platform.current_policy_permission_grants g USING (tenant_id, environment_id, role_id)
       WHERE (m.tenant_id, m.environment_id, m.principal_id) = (
               north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(),
               p_principal)
         AND m.revoked_at IS NULL AND r.revoked_at IS NULL AND g.revoked_at IS NULL
         AND r.role_key = 'staff-business:' || p_role || ':' || r.role_id::text
         AND g.permission_id = p_permission AND g.resource_id = p_resource
         AND (m.legal_entity_id IS NULL OR m.legal_entity_id = p_company)
         AND (p_excluded IS NULL OR NOT r.role_key = ANY (p_excluded))))
$$;

-- 0236: whether another person stands where the approval looks.
CREATE OR REPLACE FUNCTION north_star_internal.move_approval_role_standing(
  p_principal uuid, p_company uuid, p_role text
) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (
    SELECT FROM platform.staff_accounts s
     WHERE (s.tenant_id, s.environment_id) = (
             north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id())
       AND s.principal_id IS DISTINCT FROM p_principal
       AND (s.status = 'active' OR (s.status = 'pending' AND (
         EXISTS (SELECT FROM platform.staff_invitations i
           WHERE (i.tenant_id, i.environment_id, i.principal_id) = (s.tenant_id, s.environment_id, s.principal_id)
             AND i.kind = 'recover' AND i.retired_at IS NULL)
         OR EXISTS (SELECT FROM platform.staff_credentials c
           WHERE (c.tenant_id, c.environment_id, c.principal_id) = (s.tenant_id, s.environment_id, s.principal_id)))))
       AND CASE WHEN p_role = '@owner'
         THEN platform.staff_has_role(s.tenant_id, s.environment_id, s.principal_id, 'staff-owner')
         ELSE EXISTS (SELECT FROM platform.current_policy_memberships m
           JOIN platform.current_policy_roles r USING (tenant_id, environment_id, role_id)
           WHERE (m.tenant_id, m.environment_id, m.principal_id) = (s.tenant_id, s.environment_id, s.principal_id)
             AND m.revoked_at IS NULL AND r.revoked_at IS NULL
             AND r.role_key = concat('staff-business:', p_role, ':', r.role_id)
             AND (m.legal_entity_id IS NULL OR m.legal_entity_id = p_company)) END
       AND north_star_internal.move_approval_is_person(s.principal_id))
$$;

-- 0236's rule 2. The person who asks decides alone only as the sole owner; at the
-- owner's own step that is the only person in the owner's seat.
CREATE OR REPLACE FUNCTION north_star_internal.move_approval_qualifies(
  p_principal uuid, p_target platform.record_move_approvals, p_excluded text[],
  p_role text
) RETURNS text
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  own boolean := p_target.requested_by IS NOT DISTINCT FROM p_principal AND NOT p_target.requester_may_decide; BEGIN
  IF NOT north_star_internal.move_approval_holds(p_principal, p_target.decider_permission_id,
       p_target.decider_resource_id, p_target.legal_entity_id, p_excluded) THEN
    RETURN NULL; END IF;
  -- No approver named: 0119's rule and nothing else (no sole-owner exception).
  IF p_role IS NULL THEN RETURN CASE WHEN own THEN 'selfRefused' ELSE 'holder' END; END IF;
  IF NOT north_star_internal.move_approval_is_person(p_principal) THEN RETURN NULL; END IF;
  IF NOT own AND north_star_internal.move_approval_named(p_principal, p_target.decider_permission_id,
       p_target.decider_resource_id, p_target.legal_entity_id, p_excluded, p_role) THEN
    RETURN 'named-approver'; END IF;
  -- The owner's own step: only another owner could decide it instead.
  IF p_role = '@owner' THEN RETURN CASE
    WHEN own AND platform.staff_has_role(north_star_internal.trusted_tenant_id(),
        north_star_internal.trusted_environment_id(), p_principal, 'staff-owner')
      AND NOT north_star_internal.move_approval_role_standing(p_principal, p_target.legal_entity_id, '@owner')
    THEN 'sole-owner' WHEN own THEN 'selfRefused' END; END IF;
  IF platform.staff_has_role(north_star_internal.trusted_tenant_id(),
       north_star_internal.trusted_environment_id(), p_principal, 'staff-owner')
     AND NOT EXISTS (SELECT FROM north_star_internal.move_approval_other_people(p_principal,
       p_target.decider_permission_id, p_target.decider_resource_id, p_target.legal_entity_id, p_excluded))
     AND NOT north_star_internal.move_approval_role_standing(p_principal, p_target.legal_entity_id, p_role) THEN
    RETURN 'sole-owner'; END IF;
  RETURN CASE WHEN own THEN 'selfRefused' END; END $$;

-- Which step a request is; a request of an approval without steps is the first.
CREATE FUNCTION north_star_internal.move_approval_step(p_target platform.record_move_approvals) RETURNS integer
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce((p_target.staged_input#>>'{approvalStep,step}')::integer, 1)
$$;
REVOKE ALL ON FUNCTION north_star_internal.move_approval_step(platform.record_move_approvals) FROM PUBLIC;

-- Another step of the same approval: the same record, version, action and release.
CREATE FUNCTION north_star_internal.move_approval_other_step(
  p_other platform.record_move_approvals, p_target platform.record_move_approvals
) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT (p_other.tenant_id, p_other.environment_id, p_other.record_type, p_other.record_id,
          p_other.operation_id, p_other.release_id, p_other.pointer_fence, p_other.image_digest)
       = (p_target.tenant_id, p_target.environment_id, p_target.record_type, p_target.record_id,
          p_target.operation_id, p_target.release_id, p_target.pointer_fence, p_target.image_digest)
     AND p_other.legal_entity_id IS NOT DISTINCT FROM p_target.legal_entity_id
     AND p_other.approval_kind = 'move'
     AND p_other.staged_input ? 'approvalStep' AND p_target.staged_input ? 'approvalStep'
     AND north_star_internal.move_approval_step(p_other) <> north_star_internal.move_approval_step(p_target)
$$;
REVOKE ALL ON FUNCTION north_star_internal.move_approval_other_step(platform.record_move_approvals, platform.record_move_approvals) FROM PUBLIC;

-- Whether somebody had a part in a step: they gave it, or asked for it while it
-- waits or stands. Nobody gives a step of what they asked for themselves.
CREATE FUNCTION north_star_internal.move_approval_had_part(
  p_step platform.record_move_approvals, p_person uuid
) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce((p_step.status = 'APPROVED' AND p_person IN (p_step.decided_by, p_step.requested_by))
    OR (p_step.status = 'PENDING' AND p_step.requested_by = p_person), false)
$$;
REVOKE ALL ON FUNCTION north_star_internal.move_approval_had_part(platform.record_move_approvals, uuid) FROM PUBLIC;

-- Who else could give this step now: another active person (0236's reading of it)
-- who qualifies for it and had no part in another step. NULL: nobody.
CREATE FUNCTION north_star_internal.move_approval_step_free(
  p_target platform.record_move_approvals, p_person uuid, p_excluded text[], p_role text
) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT jsonb_agg(p.display_name ORDER BY p.display_name, p.principal_id)
    FROM north_star_internal.move_approval_other_people(p_person, p_target.decider_permission_id,
           p_target.decider_resource_id, p_target.legal_entity_id, p_excluded) p
   WHERE coalesce(north_star_internal.move_approval_qualifies(p.principal_id, p_target, p_excluded, p_role),
           'selfRefused') <> 'selfRefused'
     AND NOT EXISTS (SELECT FROM platform.record_move_approvals o
       WHERE north_star_internal.move_approval_other_step(o, p_target)
         AND north_star_internal.move_approval_had_part(o, p.principal_id))
$$;
REVOKE ALL ON FUNCTION north_star_internal.move_approval_step_free(platform.record_move_approvals, uuid, text[], text) FROM PUBLIC;

-- A yes that is in the way: its giver is the only one who could give another step
-- that is still open, and somebody else could give this one. It is replaced by them.
CREATE FUNCTION north_star_internal.move_approval_gives_way(
  p_target platform.record_move_approvals, p_excluded text[], p_role text
) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE WHEN p_target.status = 'APPROVED' AND p_target.staged_input ? 'approvalStep' THEN
    EXISTS (SELECT FROM platform.record_move_approvals o
      WHERE north_star_internal.move_approval_other_step(o, p_target)
        AND (o.status = 'PENDING' OR (o.status = 'APPROVED' AND coalesce(north_star_internal.move_approval_qualifies(
              o.decided_by, o, p_excluded, o.approver_role_key), 'selfRefused') = 'selfRefused'))
        AND coalesce(north_star_internal.move_approval_qualifies(
              p_target.decided_by, o, p_excluded, o.approver_role_key), 'selfRefused') <> 'selfRefused'
        AND north_star_internal.move_approval_step_free(o, p_target.decided_by, p_excluded, o.approver_role_key) IS NULL)
    AND north_star_internal.move_approval_step_free(p_target, p_target.decided_by, p_excluded, p_role) IS NOT NULL
  ELSE false END
$$;
REVOKE ALL ON FUNCTION north_star_internal.move_approval_gives_way(platform.record_move_approvals, text[], text) FROM PUBLIC;

-- One person gives one step; whoever asked for another step gives none either. The
-- owner may give a second one only when no other active person could give it, or
-- the one the owner already gave, now. NULL: this person may give it. Otherwise the
-- step somebody else gives instead, and who could.
CREATE FUNCTION north_star_internal.move_approval_instead(
  p_target platform.record_move_approvals, p_person uuid, p_excluded text[], p_role text
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  here integer := north_star_internal.move_approval_step(p_target);
  names jsonb;
  given platform.record_move_approvals; BEGIN
  IF p_target.staged_input ? 'approvalStep' IS NOT TRUE THEN RETURN NULL; END IF;
  IF NOT EXISTS (SELECT FROM platform.record_move_approvals o
       WHERE north_star_internal.move_approval_other_step(o, p_target)
         AND north_star_internal.move_approval_had_part(o, p_person))
     AND NOT (p_target.decided_by IS NOT DISTINCT FROM p_person
       AND north_star_internal.move_approval_gives_way(p_target, p_excluded, p_role)) THEN
    RETURN NULL; END IF;
  names := north_star_internal.move_approval_step_free(p_target, p_person, p_excluded, p_role);
  IF names IS NOT NULL THEN RETURN jsonb_build_object('step', here, 'names', names); END IF;
  FOR given IN SELECT o.* FROM platform.record_move_approvals o
       WHERE north_star_internal.move_approval_other_step(o, p_target) AND o.status = 'APPROVED'
         AND o.decided_by = p_person ORDER BY north_star_internal.move_approval_step(o) LOOP
    names := north_star_internal.move_approval_step_free(given, p_person, p_excluded, given.approver_role_key);
    IF names IS NOT NULL THEN
      RETURN jsonb_build_object('step', north_star_internal.move_approval_step(given), 'names', names); END IF; END LOOP;
  IF platform.staff_has_role(north_star_internal.trusted_tenant_id(),
       north_star_internal.trusted_environment_id(), p_person, 'staff-owner') THEN RETURN NULL; END IF;
  RETURN jsonb_build_object('step', here, 'names', '[]'::jsonb); END $$;
REVOKE ALL ON FUNCTION north_star_internal.move_approval_instead(platform.record_move_approvals, uuid, text[], text) FROM PUBLIC;

-- 0222: whether a yes still counts; also not while it is in the way of another step.
CREATE OR REPLACE FUNCTION north_star_internal.move_approval_stands(
  p_target platform.record_move_approvals, p_excluded text[], p_role text
) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE WHEN p_role IS NULL THEN north_star_internal.move_approval_holds(
      p_target.decided_by, p_target.decider_permission_id, p_target.decider_resource_id,
      p_target.legal_entity_id, p_excluded)
    ELSE coalesce(north_star_internal.move_approval_qualifies(
      p_target.decided_by, p_target, p_excluded, p_role), 'selfRefused') <> 'selfRefused'
      AND NOT north_star_internal.move_approval_gives_way(p_target, p_excluded, p_role) END
$$;

-- The rule above for the decision the caller just made, in its own transaction:
-- the policy epoch, the staff accounts and the request are locked by it.
CREATE FUNCTION north_star_internal.move_approval_caller_refused(p_approval uuid, p_excluded text[], p_role text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT FROM platform.record_move_approvals a
   WHERE (a.tenant_id, a.environment_id, a.approval_id) = (
           north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), p_approval)
     AND a.decided_by = nullif(current_setting('north_star.principal_id', true), '')::uuid
     AND north_star_internal.move_approval_instead(a, a.decided_by, p_excluded, p_role) IS NOT NULL)
$$;
REVOKE ALL ON FUNCTION north_star_internal.move_approval_caller_refused(uuid, text[], text) FROM PUBLIC;

-- After a yes: the next step's request, for the person who asked, bound to the
-- same record, version, action and release. Only whoever just gave that yes
-- writes it. An already waiting or approved one stays. Answers whether a later
-- step waits for its approver now.
CREATE FUNCTION north_star_internal.move_approval_next_step(
  p_approval uuid, p_staged_input jsonb, p_arguments_digest text, p_approver_role text
) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  created uuid := gen_random_uuid(); BEGIN
  PERFORM north_star_internal.move_approval_hold_policy();
  INSERT INTO platform.record_move_approvals
    (tenant_id, environment_id, approval_id, approval_kind, record_type, record_id,
     legal_entity_id, operation_id, transition_id, staged_input, arguments_digest, release_id,
     pointer_fence, decider_permission_id, decider_resource_id, requester_may_decide,
     image_digest, requested_by, approver_role_key)
  SELECT a.tenant_id, a.environment_id, created, a.approval_kind, a.record_type, a.record_id,
         a.legal_entity_id, a.operation_id, a.transition_id, p_staged_input, p_arguments_digest, a.release_id,
         a.pointer_fence, a.decider_permission_id, a.decider_resource_id, a.requester_may_decide,
         a.image_digest, a.requested_by, p_approver_role
    FROM platform.record_move_approvals a
   WHERE (a.tenant_id, a.environment_id, a.approval_id) = (
           north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), p_approval)
     AND a.approval_kind = 'move' AND a.status = 'APPROVED'
     AND a.decided_by = nullif(current_setting('north_star.principal_id', true), '')::uuid
     AND (p_staged_input#>>'{approvalStep,step}')::integer = north_star_internal.move_approval_step(a) + 1
  ON CONFLICT DO NOTHING;
  RETURN EXISTS (SELECT FROM platform.record_move_approvals a
    JOIN platform.record_move_approvals later ON north_star_internal.move_approval_other_step(later, a)
   WHERE (a.tenant_id, a.environment_id, a.approval_id) = (
           north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), p_approval)
     AND later.status = 'PENDING'
     AND north_star_internal.move_approval_step(later) > north_star_internal.move_approval_step(a)); END $$;
REVOKE ALL ON FUNCTION north_star_internal.move_approval_next_step(uuid, jsonb, text, text) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION
  north_star_internal.move_approval_caller_refused(uuid, text[], text),
  north_star_internal.move_approval_next_step(uuid, jsonb, text, text)
  TO north_star_runtime, north_star_module_runtime;

-- 0236's worklist: a binding for each step, who gives a step in place of a viewer
-- who had a part in another, and whether one person gave several. Same grant.
DROP FUNCTION north_star_internal.move_approval_worklist(jsonb, uuid, uuid, uuid, bigint);
CREATE FUNCTION north_star_internal.move_approval_worklist(p_bindings jsonb, p_record uuid, p_company uuid, p_release uuid, p_fence bigint)
RETURNS TABLE (
  approval_id uuid, approval_kind text, record_id uuid, record_type text, company_id uuid,
  operation_id text, staged_input jsonb, requested_by uuid,
  approval_status text, decided_by uuid, decision_reason text, target_id uuid,
  viewer_basis text, decided_as text, departures jsonb, approver_label text, deciders jsonb, blocked jsonb,
  requested_by_name text, decided_by_name text, lapsed text, only_to_say boolean, instead jsonb, gave_more boolean
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT a.approval_id, a.approval_kind, a.record_id, a.record_type, a.legal_entity_id,
         a.operation_id, a.staged_input, a.requested_by,
         a.status, a.decided_by, a.decision_reason, a.target_id,
         viewer.basis, a.decided_as,
         (SELECT d.departures FROM platform.record_move_approval_decisions d
           WHERE (d.tenant_id, d.environment_id, d.approval_id) = (a.tenant_id, a.environment_id, a.approval_id)
             AND a.decided_as = 'sole-owner'
           ORDER BY d.recorded_at DESC, d.decision_id LIMIT 1),
         named.label, CASE WHEN w.wanted THEN can.names END, stuck.blocked,
         (SELECT s.display_name FROM platform.staff_accounts s
           WHERE (s.tenant_id, s.environment_id, s.principal_id) = (a.tenant_id, a.environment_id, a.requested_by)),
         (SELECT s.display_name FROM platform.staff_accounts s
           WHERE (s.tenant_id, s.environment_id, s.principal_id) = (a.tenant_id, a.environment_id, a.decided_by)),
         void.why, watch.owner AND stuck.blocked IS NOT NULL, other.instead,
         a.status IN ('APPROVED', 'CONSUMED') AND EXISTS (SELECT FROM platform.record_move_approvals o
           WHERE north_star_internal.move_approval_other_step(o, a)
             AND o.status IN ('APPROVED', 'CONSUMED') AND o.decided_by = a.decided_by)
    FROM platform.record_move_approvals AS a
    JOIN jsonb_to_recordset(p_bindings) AS binding(
      operation text, record_type text, permission text, resource text, excluded text[],
      requester_permission text, requester_resource text, requester_excluded text[],
      approver_role text, step integer, steps integer
    ) ON (a.operation_id, a.record_type, a.decider_permission_id, a.decider_resource_id)
       = (binding.operation, binding.record_type, binding.permission, binding.resource)
      -- Each step has its own approver; a design with fewer steps now keeps the last.
      AND binding.step = least(north_star_internal.move_approval_step(a), binding.steps)
    CROSS JOIN LATERAL (SELECT north_star_internal.move_approval_qualifies(
      nullif(current_setting('north_star.principal_id', true), '')::uuid, a, binding.excluded,
      binding.approver_role) AS basis) AS viewer
    CROSS JOIN LATERAL (SELECT CASE WHEN a.status IN ('PENDING', 'APPROVED') AND viewer.basis <> 'selfRefused' THEN
      north_star_internal.move_approval_instead(a, nullif(current_setting('north_star.principal_id', true), '')::uuid,
        binding.excluded, binding.approver_role) END AS instead) AS other
    CROSS JOIN LATERAL (SELECT CASE
      WHEN a.approval_kind <> 'move' OR a.status <> 'APPROVED' OR binding.approver_role IS NULL THEN NULL
      WHEN (a.release_id, a.pointer_fence) IS DISTINCT FROM (p_release, p_fence) THEN 'release'
      WHEN north_star_internal.move_approval_stands(a, binding.excluded, binding.approver_role) THEN NULL
      WHEN a.decided_as = 'sole-owner'
        AND north_star_internal.move_approval_holds(a.decided_by, a.decider_permission_id, a.decider_resource_id,
          a.legal_entity_id, binding.excluded)
        AND ((binding.approver_role <> '@owner' AND EXISTS (SELECT FROM north_star_internal.move_approval_other_people(a.decided_by, a.decider_permission_id,
          a.decider_resource_id, a.legal_entity_id, binding.excluded)))
          OR north_star_internal.move_approval_role_standing(a.decided_by, a.legal_entity_id, binding.approver_role)) THEN 'another'
      WHEN coalesce(north_star_internal.move_approval_qualifies(a.decided_by, a, binding.excluded,
        binding.approver_role), 'selfRefused') <> 'selfRefused' THEN 'step'
      ELSE 'decider' END AS why) AS void
    CROSS JOIN LATERAL (SELECT a.status = 'PENDING' AND binding.approver_role IS NOT NULL AND viewer.basis IS NULL
      AND a.requested_by IS DISTINCT FROM nullif(current_setting('north_star.principal_id', true), '')::uuid
      AND platform.staff_has_role(a.tenant_id, a.environment_id,
        nullif(current_setting('north_star.principal_id', true), '')::uuid, 'staff-owner') AS owner) AS watch
    CROSS JOIN LATERAL (SELECT (a.status = 'PENDING' AND binding.approver_role IS NOT NULL
      AND (p_record IS NOT NULL OR viewer.basis = 'selfRefused' OR watch.owner))
      OR (p_record IS NOT NULL AND void.why IN ('another', 'decider', 'step')) AS wanted) AS w
    LEFT JOIN LATERAL (SELECT 'Owner' AS label WHERE w.wanted AND binding.approver_role = '@owner' UNION ALL SELECT c.label
        FROM north_star_internal.staff_role_catalog(a.tenant_id, a.environment_id) c
       WHERE w.wanted AND c.role_key = binding.approver_role LIMIT 1) AS named ON true
    CROSS JOIN LATERAL (
      SELECT coalesce(jsonb_agg(s.display_name ORDER BY s.display_name, s.principal_id)
               FILTER (WHERE s.principal_id IS NOT NULL AND mine.instead IS NULL), '[]'::jsonb) AS names,
             count(*) = 0 AS nobody
        FROM (SELECT DISTINCT m.principal_id FROM platform.current_policy_memberships m
               WHERE (m.tenant_id, m.environment_id) = (a.tenant_id, a.environment_id) AND m.revoked_at IS NULL) AS p
        LEFT JOIN platform.staff_accounts s
          ON (s.tenant_id, s.environment_id, s.principal_id) = (a.tenant_id, a.environment_id, p.principal_id)
        CROSS JOIN LATERAL (SELECT CASE WHEN w.wanted THEN north_star_internal.move_approval_instead(
          a, p.principal_id, binding.excluded, binding.approver_role) END AS instead) AS mine
       WHERE w.wanted AND coalesce(north_star_internal.move_approval_qualifies(p.principal_id, a, binding.excluded,
               binding.approver_role), 'selfRefused') <> 'selfRefused'
         -- Whoever can give it once somebody else gave the other step is not nobody.
         AND (mine.instead IS NULL OR (mine.instead->>'step')::integer <> north_star_internal.move_approval_step(a))) AS can
    CROSS JOIN LATERAL (SELECT CASE WHEN w.wanted AND can.nobody THEN
      north_star_internal.move_approval_blocked(a, binding.approver_role) END AS blocked) AS stuck
   WHERE (a.tenant_id, a.environment_id) = (
           north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id())
     AND (CASE WHEN p_record IS NULL THEN
           (a.status = 'PENDING' OR (
             a.approval_kind = 'move' AND a.status = 'APPROVED'
             AND (a.release_id, a.pointer_fence) = (p_release, p_fence)
             AND viewer.basis IS DISTINCT FROM 'selfRefused'
             AND NOT north_star_internal.move_approval_stands(a, binding.excluded, binding.approver_role)
           ))
         ELSE a.record_id = p_record AND a.legal_entity_id IS NOT DISTINCT FROM p_company END)
     AND (viewer.basis IS NOT NULL OR (
           p_record IS NOT NULL AND a.requested_by = nullif(current_setting('north_star.principal_id', true), '')::uuid
           AND north_star_internal.move_approval_holds(
             a.requested_by, binding.requester_permission, binding.requester_resource,
             a.legal_entity_id, binding.requester_excluded
           )
         ) OR (
           p_record IS NOT NULL AND a.status <> 'PENDING' AND north_star_internal.move_approval_holds(
             nullif(current_setting('north_star.principal_id', true), '')::uuid,
             a.decider_permission_id, a.decider_resource_id, a.legal_entity_id, binding.excluded)
         ) OR (watch.owner AND stuck.blocked IS NOT NULL))
   ORDER BY a.requested_at, a.approval_id
$$;
REVOKE ALL ON FUNCTION north_star_internal.move_approval_worklist(jsonb, uuid, uuid, uuid, bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION north_star_internal.move_approval_worklist(jsonb, uuid, uuid, uuid, bigint) TO north_star_module_runtime;

-- The real sign-in. An approval by amount is admitted in its one shape (0287),
-- waits for a row of its own, `approvalAmount` (0293), and needs the owner's seat
-- of whoever wrote it (0277), as naming an approver does.
CREATE OR REPLACE FUNCTION north_star_internal.staff_reviewable_without_storage(change jsonb)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(CASE change->>'kind'
    WHEN 'saveStaffRole' THEN true
    WHEN 'requireApproval' THEN jsonb_typeof(change->'action')='string'
      AND change - ARRAY['kind','entity','action','required','approver','requesterMayDecide'] = '{}'::jsonb
      -- APPROVE-BY-AMOUNT-1: or by amount, in its one exact shape.
      OR (jsonb_typeof(change->'action')='string'
        AND change - ARRAY['kind','entity','action','amount','steps'] = '{}'::jsonb
        AND jsonb_typeof(change->'amount')='object' AND jsonb_typeof(change->'steps')='array')
    WHEN 'changeSet' THEN change - ARRAY['kind','patches'] = '{}'::jsonb
      AND jsonb_typeof(change->'patches')='array' AND jsonb_array_length(change->'patches')=2
      AND change#>>'{patches,0,kind}'='requireApproval'
      AND jsonb_typeof(change#>'{patches,0,action}')='string'
      AND (change#>'{patches,0}') - ARRAY['kind','entity','action','requesterMayDecide'] = '{}'::jsonb
      AND change#>>'{patches,1,kind}'='extendLifecycle'
      AND change#>>'{patches,1,entity}'=change#>>'{patches,0,entity}'
      AND change#>'{patches,1,states}'='[]'::jsonb AND change#>'{patches,1,transitions}'='[]'::jsonb
      AND (change#>'{patches,1}') - ARRAY['kind','entity','states','transitions','stock'] = '{}'::jsonb
      AND jsonb_typeof(change#>'{patches,1,stock,takeIn}')='array'
      AND (change#>'{patches,1,stock}') - ARRAY['lines','takeIn','beforeApproval'] = '{}'::jsonb
    ELSE false END, false)
$$;

CREATE OR REPLACE FUNCTION north_star_internal.staff_part_waits(t uuid,e uuid,change jsonb) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS (SELECT FROM (SELECT jsonb_path_exists(change,'$.**.gathers')
        OR jsonb_path_exists(change,'$.**.ownLine') AS makes) held
    CROSS JOIN LATERAL (VALUES ('finishedGoods',held.makes),
      ('goodsBack',NOT held.makes AND jsonb_path_exists(change,'$.**.sendStockBack')),
      ('approvalStock',jsonb_path_exists(change,'$.patches[*] ? (@.kind == "extendLifecycle").stock')),
      ('pricedBy',jsonb_path_exists(change,'$.**.pricedBy')),
      ('fillGaps',jsonb_path_exists(change,'$.**.gaps')),
      ('approvalAmount',jsonb_path_exists(change,'$.** ? (@.kind == "requireApproval").steps'))) part(name,stands)
    WHERE part.stands AND part.name<>ALL(north_star_internal.staff_open_change_kinds(t,e)))
    -- Parts of kinds the forms use that no form writes (0277, 0283): one press
    -- for each linked record, shares, a credit for unused time, time that is not
    -- charged; BATCH-268: booked hours that change, a hand-over or return put right, a rule that
    -- prepares its own drafts. No name opens them inside a set.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareDocumentGeneration").**
      ? (exists(@.perLinked) || exists(@.share) || @.kind == "unusedTime")')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "addBookingSlotTasks").**
      ? (exists(@.downTime) || exists(@.chargeStop) || exists(@.corrections) || exists(@.dates))')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "addRatePlanVersion").**.prepared')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareOpenItemPosting").spreadCosts')
    -- LINK-DAYS-1: a customer link that stays open for days.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareCustomerLink" && @.maximumLifetimeHours > 24)')
$$;

CREATE OR REPLACE FUNCTION north_star_internal.staff_approvals_kept(t uuid,e uuid,live uuid,change jsonb,author uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT NOT EXISTS (
    SELECT FROM jsonb_array_elements(CASE WHEN change->>'kind' IS DISTINCT FROM 'changeSet' THEN jsonb_build_array(change)
      WHEN jsonb_typeof(change->'patches')='array' THEN change->'patches' ELSE '[]' END) member
     WHERE CASE member->>'kind'
      -- APPROVE-BY-AMOUNT-1: steps name who approves too, alone or in a set.
      WHEN 'requireApproval' THEN (member ? 'steps' OR change->>'kind'='changeSet')
        AND (member->'required'='false'::jsonb OR member ? 'approver' OR member ? 'steps')
        AND (member->>'entity' IS NULL OR EXISTS (
          SELECT FROM jsonb_array_elements(platform.document_app(t,e,live)->'entities') entity
           WHERE entity->>'entityId'=member->>'entity'))
      WHEN 'extendLifecycle' THEN EXISTS (
        SELECT FROM (SELECT platform.document_app(t,e,live) AS app) now
         CROSS JOIN LATERAL jsonb_array_elements(coalesce(app->'stateMachines','[]')) machine
         WHERE (member->>'entity' IS NULL OR machine->'entity'->>'targetId'=member->>'entity')
           AND (EXISTS (SELECT FROM jsonb_array_elements(coalesce(machine->'transitions','[]')) move
               WHERE jsonb_typeof(move->'approval')='object')
             -- An edit that needs an approval while the record is in a stage of
             -- this type: another stage would be a way round it.
             OR EXISTS (SELECT FROM jsonb_array_elements(coalesce(app->'operations','[]')) edit
               CROSS JOIN LATERAL jsonb_array_elements(coalesce(edit#>'{changeApproval,whileIn}','[]')) held
               JOIN jsonb_array_elements(coalesce(machine->'states','[]')) stage ON stage->>'stateId'=held->>'targetId')))
      ELSE false END)
    OR platform.staff_has_role(t,e,author,'staff-owner')
$$;
