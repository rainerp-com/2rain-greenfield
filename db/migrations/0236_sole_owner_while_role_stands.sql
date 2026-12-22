-- APPROVAL-FORM-2, review finding S1 (ruling 2026-12-22, ADR-0006): the owner
-- decides alone only while nobody else stands in the role that approves.
-- Taking an approval off takes the Approve right out of every holder's version
-- of the role (0217), and putting it back returns it to nobody; the same holds
-- for a person given the role before it could approve. 0222 counted only
-- holders of the right, so the owner then approved alone beside such a person.
-- This only tightens: no permission, grant or table changes. The way out is
-- 0222's own sentence: give the role again, or name another role.

-- Whether another person is in the role named as the approver, in this company,
-- by whatever version of it. People are counted as move_approval_other_people
-- counts them. Not granted.
CREATE FUNCTION north_star_internal.move_approval_role_standing(
  p_principal uuid, p_company uuid, p_role text
) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (
    SELECT FROM platform.staff_accounts s
      JOIN platform.current_policy_memberships m USING (tenant_id, environment_id, principal_id)
      JOIN platform.current_policy_roles r USING (tenant_id, environment_id, role_id)
     WHERE (s.tenant_id, s.environment_id) = (
             north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id())
       AND s.principal_id IS DISTINCT FROM p_principal
       AND (s.status = 'active' OR (s.status = 'pending' AND (
         EXISTS (SELECT FROM platform.staff_invitations i
           WHERE (i.tenant_id, i.environment_id, i.principal_id) = (s.tenant_id, s.environment_id, s.principal_id)
             AND i.kind = 'recover' AND i.retired_at IS NULL)
         OR EXISTS (SELECT FROM platform.staff_credentials c
           WHERE (c.tenant_id, c.environment_id, c.principal_id) = (s.tenant_id, s.environment_id, s.principal_id)))))
       AND m.revoked_at IS NULL AND r.revoked_at IS NULL
       AND r.role_key = 'staff-business:' || p_role || ':' || r.role_id::text
       AND (m.legal_entity_id IS NULL OR m.legal_entity_id = p_company)
       AND north_star_internal.move_approval_is_person(s.principal_id))
$$;
REVOKE ALL ON FUNCTION north_star_internal.move_approval_role_standing(uuid, uuid, text) FROM PUBLIC;

-- 0222's rule 2, unchanged but for the last condition of the sole owner.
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
  IF platform.staff_has_role(north_star_internal.trusted_tenant_id(),
       north_star_internal.trusted_environment_id(), p_principal, 'staff-owner')
     AND NOT EXISTS (SELECT FROM north_star_internal.move_approval_other_people(p_principal,
       p_target.decider_permission_id, p_target.decider_resource_id, p_target.legal_entity_id, p_excluded))
     AND NOT north_star_internal.move_approval_role_standing(p_principal, p_target.legal_entity_id, p_role) THEN
    RETURN 'sole-owner'; END IF;
  RETURN CASE WHEN own THEN 'selfRefused' END; END $$;

-- 0222's worklist, unchanged but for 'another': a person who stands in the
-- role ends the owner's unused approval too, and the page says so.
CREATE OR REPLACE FUNCTION north_star_internal.move_approval_worklist(p_bindings jsonb, p_record uuid, p_company uuid, p_release uuid, p_fence bigint)
RETURNS TABLE (
  approval_id uuid, approval_kind text, record_id uuid, record_type text, company_id uuid,
  operation_id text, staged_input jsonb, requested_by uuid,
  approval_status text, decided_by uuid, decision_reason text, target_id uuid,
  viewer_basis text, decided_as text, departures jsonb, approver_label text, deciders jsonb, blocked jsonb,
  requested_by_name text, decided_by_name text, lapsed text, only_to_say boolean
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
         void.why, watch.owner AND stuck.blocked IS NOT NULL
    FROM platform.record_move_approvals AS a
    JOIN jsonb_to_recordset(p_bindings) AS binding(
      operation text, record_type text, permission text, resource text, excluded text[],
      requester_permission text, requester_resource text, requester_excluded text[],
      approver_role text
    ) ON (a.operation_id, a.record_type, a.decider_permission_id, a.decider_resource_id)
       = (binding.operation, binding.record_type, binding.permission, binding.resource)
    CROSS JOIN LATERAL (SELECT north_star_internal.move_approval_qualifies(
      nullif(current_setting('north_star.principal_id', true), '')::uuid, a, binding.excluded,
      binding.approver_role) AS basis) AS viewer
    CROSS JOIN LATERAL (SELECT CASE
      WHEN a.approval_kind <> 'move' OR a.status <> 'APPROVED' OR binding.approver_role IS NULL THEN NULL
      WHEN (a.release_id, a.pointer_fence) IS DISTINCT FROM (p_release, p_fence) THEN 'release'
      WHEN north_star_internal.move_approval_stands(a, binding.excluded, binding.approver_role) THEN NULL
      WHEN a.decided_as = 'sole-owner'
        AND north_star_internal.move_approval_holds(a.decided_by, a.decider_permission_id, a.decider_resource_id,
          a.legal_entity_id, binding.excluded)
        AND (EXISTS (SELECT FROM north_star_internal.move_approval_other_people(a.decided_by, a.decider_permission_id,
          a.decider_resource_id, a.legal_entity_id, binding.excluded))
          OR north_star_internal.move_approval_role_standing(a.decided_by, a.legal_entity_id, binding.approver_role)) THEN 'another'
      ELSE 'decider' END AS why) AS void
    CROSS JOIN LATERAL (SELECT a.status = 'PENDING' AND binding.approver_role IS NOT NULL AND viewer.basis IS NULL
      AND a.requested_by IS DISTINCT FROM nullif(current_setting('north_star.principal_id', true), '')::uuid
      AND platform.staff_has_role(a.tenant_id, a.environment_id,
        nullif(current_setting('north_star.principal_id', true), '')::uuid, 'staff-owner') AS owner) AS watch
    CROSS JOIN LATERAL (SELECT (a.status = 'PENDING' AND binding.approver_role IS NOT NULL
      AND (p_record IS NOT NULL OR viewer.basis = 'selfRefused' OR watch.owner))
      OR (p_record IS NOT NULL AND void.why IN ('another', 'decider')) AS wanted) AS w
    LEFT JOIN LATERAL (SELECT c.label
        FROM north_star_internal.staff_role_catalog(a.tenant_id, a.environment_id) c
       WHERE w.wanted AND c.role_key = binding.approver_role LIMIT 1) AS named ON true
    CROSS JOIN LATERAL (
      SELECT coalesce(jsonb_agg(s.display_name ORDER BY s.display_name, s.principal_id)
               FILTER (WHERE s.principal_id IS NOT NULL), '[]'::jsonb) AS names,
             count(*) = 0 AS nobody
        FROM (SELECT DISTINCT m.principal_id FROM platform.current_policy_memberships m
               WHERE (m.tenant_id, m.environment_id) = (a.tenant_id, a.environment_id) AND m.revoked_at IS NULL) AS p
        LEFT JOIN platform.staff_accounts s
          ON (s.tenant_id, s.environment_id, s.principal_id) = (a.tenant_id, a.environment_id, p.principal_id)
       WHERE w.wanted AND coalesce(north_star_internal.move_approval_qualifies(p.principal_id, a, binding.excluded,
               binding.approver_role), 'selfRefused') <> 'selfRefused') AS can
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
