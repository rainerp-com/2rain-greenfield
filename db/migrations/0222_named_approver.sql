-- OWNER-APPROVER-1 (gap G11): the owner names who approves a record's
-- approval step. The approver is declared on the approval in Customize (one
-- staff role of the application) and compiled into the pinned
-- catalog; the request service passes it here from the request's pinned
-- release. It NARROWS the existing decider permission: a decider must still
-- hold that permission in the record's company under the effective policy rule
-- (0119 move_approval_holds) AND hold it through a live membership of the
-- named staff role (stored as 'staff-business:<roleKey>:<role id>', 0118). A
-- release carries no principal identity (compiler invariant), so one person is
-- named by a role assigned to that person alone. No permission or grant is added
-- or widened; the EXECUTE grants below re-state 0119/0120's for the replaced
-- signatures, to the same two runtime roles.
--
-- Rules (packet record OWNER-APPROVER-1):
--  1. Who decides is read from the release the decision is made under (the
--     caller's pinned catalog), never from the request row. A request opened
--     before the owner changed the approver is decided only by the approver
--     named now (approving it is stale anyway: the release moved; the new
--     approver may decline it). The approver named at request time is kept on
--     the row as a record only.
--  2. The asker never decides their own request (0119 X8). Only where an
--     approver is NAMED is there an exception (ADR-0006, amended 2026-12-21):
--     a person who holds this tenant's owner seat and the Approve right in the
--     record's company, in the named role or not, may decide while NO other
--     person holds that Approve right by any route. People are counted as
--     0209 counts them: staff accounts that are active or re-enrolling a lost
--     passkey, never an AI employee or an automation principal. Recorded as
--     decided_as 'sole-owner'. With no approver named there is no
--     exception: 0119's rule exactly.
--  3. Every decision (approve, decline, a replacement approval, an applied
--     change) writes one append-only audit row, by trigger, in the deciding
--     transaction: who, how they qualified, under which approver, why, and for
--     a sole-owner decision who lost the Approve right in the last 30 days.
--  4. A decision counts only while its decider would still qualify: a
--     sole-owner approval not yet used stops counting once another person can
--     approve, who may then replace it (0209 rule 2's second half).

ALTER TABLE platform.record_move_approvals
  ADD COLUMN approver_role_key text CHECK (approver_role_key ~ '^[a-z][a-z0-9-]{0,63}$'),
  ADD COLUMN decided_as text CHECK (decided_as IN ('holder', 'named-approver', 'sole-owner')),
  -- The approver named by the release the decision was made under (rule 1).
  ADD COLUMN decided_under_role_key text CHECK (decided_under_role_key ~ '^[a-z][a-z0-9-]{0,63}$'),
  ADD CONSTRAINT record_move_approvals_decided_as
    CHECK (decided_as IS NULL OR decided_by IS NOT NULL);

-- The storage self-approval check (0119 X8) admits the recorded sole-owner
-- decision and nothing else: IS NOT DISTINCT FROM, because a CHECK accepts
-- NULL, so a self-decision with no basis would pass a plain equality.
-- decided_as is not itself required: a decision made before this migration has
-- none, and its row must still be consumable.
DO $$ DECLARE c text; BEGIN
  SELECT conname INTO STRICT c FROM pg_constraint
   WHERE conrelid = 'platform.record_move_approvals'::regclass AND contype = 'c'
     AND pg_get_constraintdef(oid) LIKE '%requester_may_decide OR (decided_by IS DISTINCT FROM requested_by)%';
  EXECUTE format('ALTER TABLE platform.record_move_approvals DROP CONSTRAINT %I', c); END $$;
ALTER TABLE platform.record_move_approvals ADD CONSTRAINT record_move_approvals_not_own
  CHECK (requester_may_decide OR decided_by IS DISTINCT FROM requested_by
         OR decided_as IS NOT DISTINCT FROM 'sole-owner');

-- X6, as 0119, with the approver named at request time immutable too.
CREATE OR REPLACE FUNCTION north_star_internal.record_move_approvals_immutable()
RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'a move approval is never deleted' USING ERRCODE = '55000'; END IF;
  IF (OLD.tenant_id, OLD.environment_id, OLD.approval_id, OLD.approval_kind, OLD.record_type,
      OLD.record_id, OLD.legal_entity_id, OLD.operation_id, OLD.transition_id, OLD.target_type,
      OLD.target_id, OLD.target_digest, OLD.staged_input, OLD.arguments_digest, OLD.release_id,
      OLD.pointer_fence, OLD.decider_permission_id, OLD.decider_resource_id,
      OLD.requester_may_decide, OLD.image_digest, OLD.requested_by, OLD.requested_at,
      OLD.approver_role_key)
     IS DISTINCT FROM
     (NEW.tenant_id, NEW.environment_id, NEW.approval_id, NEW.approval_kind, NEW.record_type,
      NEW.record_id, NEW.legal_entity_id, NEW.operation_id, NEW.transition_id, NEW.target_type,
      NEW.target_id, NEW.target_digest, NEW.staged_input, NEW.arguments_digest, NEW.release_id,
      NEW.pointer_fence, NEW.decider_permission_id, NEW.decider_resource_id,
      NEW.requester_may_decide, NEW.image_digest, NEW.requested_by, NEW.requested_at,
      NEW.approver_role_key) THEN
    RAISE EXCEPTION 'a requested approval is immutable' USING ERRCODE = '55000'; END IF;
  IF NOT ((OLD.status = 'PENDING' AND NEW.status IN ('APPROVED', 'DECLINED', 'CONSUMED'))
       OR (OLD.status = 'APPROVED' AND NEW.status IN ('APPROVED', 'CONSUMED'))) THEN
    RAISE EXCEPTION 'a move approval decision only moves forward' USING ERRCODE = '55000'; END IF;
  RETURN NEW; END $$;

-- Rule 3: one audit row per decision, append-only, RLS forced with no policy.
CREATE TABLE platform.record_move_approval_decisions (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  decision_id uuid NOT NULL DEFAULT gen_random_uuid(),
  approval_id uuid NOT NULL,
  decision text NOT NULL CHECK (decision IN ('APPROVED', 'DECLINED', 'CONSUMED')),
  decided_by uuid NOT NULL,
  -- NULL only for a decision written outside the deciding functions (a
  -- superuser's direct edit): still recorded, with no stated basis.
  decided_as text CHECK (decided_as IN ('holder', 'named-approver', 'sole-owner')),
  requested_by uuid NOT NULL,
  approver_role_key text,
  decision_reason text,
  -- Sole-owner decisions only: who lost the Approve right in the last 30 days.
  departures jsonb CHECK (jsonb_typeof(departures) = 'array'),
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, environment_id, decision_id),
  CHECK ((decided_as IS NOT DISTINCT FROM 'sole-owner') = (departures IS NOT NULL)),
  FOREIGN KEY (tenant_id, environment_id, approval_id)
    REFERENCES platform.record_move_approvals (tenant_id, environment_id, approval_id)
);
ALTER TABLE platform.record_move_approval_decisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.record_move_approval_decisions FORCE ROW LEVEL SECURITY;
REVOKE ALL ON platform.record_move_approval_decisions FROM PUBLIC;

CREATE FUNCTION north_star_internal.record_move_approval_decisions_append_only()
RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  RAISE EXCEPTION 'an approval decision record is never changed' USING ERRCODE = '55000'; END $$;
CREATE TRIGGER record_move_approval_decisions_append_only
  BEFORE UPDATE OR DELETE OR TRUNCATE ON platform.record_move_approval_decisions
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.record_move_approval_decisions_append_only();
REVOKE ALL ON FUNCTION north_star_internal.record_move_approval_decisions_append_only() FROM PUBLIC;

-- The narrowed authority: 0119's effective rule AND the named approver. With
-- no approver named it is exactly move_approval_holds. Not granted.
CREATE FUNCTION north_star_internal.move_approval_named(
  p_principal uuid, p_permission text, p_resource text, p_company uuid, p_excluded text[],
  p_role text
) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT north_star_internal.move_approval_holds(p_principal, p_permission, p_resource, p_company, p_excluded)
     AND (p_role IS NULL OR EXISTS (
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
REVOKE ALL ON FUNCTION north_star_internal.move_approval_named(uuid, text, text, uuid, text[], text) FROM PUBLIC;

-- A person: never an AI employee or a workflow's automation principal.
CREATE FUNCTION north_star_internal.move_approval_is_person(p_principal uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT p_principal IS NOT NULL
     AND NOT platform.is_ai_employee(north_star_internal.trusted_tenant_id(),
       north_star_internal.trusted_environment_id(), p_principal)
     AND NOT EXISTS (SELECT FROM platform.workflow_definitions w
       WHERE w.tenant_id = north_star_internal.trusted_tenant_id()
         AND w.automation_principal_id = p_principal)
$$;
REVOKE ALL ON FUNCTION north_star_internal.move_approval_is_person(uuid) FROM PUBLIC;

-- Rule 2's count: the people other than p_principal who hold this Approve
-- right in this company by any route. Accounts as 0209
-- staff_design_approver_rows: active, or re-enrolling a lost passkey.
CREATE FUNCTION north_star_internal.move_approval_other_people(
  p_principal uuid, p_permission text, p_resource text, p_company uuid, p_excluded text[]
) RETURNS TABLE (principal_id uuid, display_name text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT s.principal_id, s.display_name FROM platform.staff_accounts s
   WHERE (s.tenant_id, s.environment_id) = (
           north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id())
     AND s.principal_id IS DISTINCT FROM p_principal
     AND (s.status = 'active' OR (s.status = 'pending' AND (
       EXISTS (SELECT FROM platform.staff_invitations i
         WHERE (i.tenant_id, i.environment_id, i.principal_id) = (s.tenant_id, s.environment_id, s.principal_id)
           AND i.kind = 'recover' AND i.retired_at IS NULL)
       OR EXISTS (SELECT FROM platform.staff_credentials c
         WHERE (c.tenant_id, c.environment_id, c.principal_id) = (s.tenant_id, s.environment_id, s.principal_id)))))
     AND north_star_internal.move_approval_is_person(s.principal_id)
     AND north_star_internal.move_approval_holds(s.principal_id, p_permission, p_resource, p_company, p_excluded)
$$;
REVOKE ALL ON FUNCTION north_star_internal.move_approval_other_people(uuid, text, text, uuid, text[]) FROM PUBLIC;

-- Hold every other account of the environment for share before counting them,
-- so an enrolment, removal or recovery in flight is waited for and then read
-- as committed (0209). The caller already holds the policy epoch.
CREATE FUNCTION north_star_internal.move_approval_hold_people(p_role text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF p_role IS NULL THEN RETURN; END IF;
  PERFORM 1 FROM platform.staff_accounts s
    WHERE (s.tenant_id, s.environment_id) = (
      north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id())
    ORDER BY s.principal_id FOR SHARE; END $$;
REVOKE ALL ON FUNCTION north_star_internal.move_approval_hold_people(text) FROM PUBLIC;

-- Rule 3: who could give this approval and lost the right in the last 30 days
-- (0209's window), with how, when and by whom. Every loss ends a membership:
-- an owner's removal or change of role (0118), a role published without the
-- right (0195) and a deactivation (0047).
CREATE FUNCTION north_star_internal.move_approval_departures(
  p_principal uuid, p_permission text, p_resource text, p_company uuid
) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  WITH scope AS (SELECT north_star_internal.trusted_tenant_id() AS t, north_star_internal.trusted_environment_id() AS e),
  gone AS (
    SELECT DISTINCT ON (m.principal_id) m.principal_id AS person, s.display_name AS name, m.revoked_at AS at, r.role_key
      FROM scope
      JOIN platform.current_policy_memberships m ON (m.tenant_id, m.environment_id) = (scope.t, scope.e)
      JOIN platform.current_policy_roles r USING (tenant_id, environment_id, role_id)
      JOIN platform.current_policy_permission_grants g USING (tenant_id, environment_id, role_id)
      JOIN platform.staff_accounts s USING (tenant_id, environment_id, principal_id)
     WHERE m.revoked_at >= clock_timestamp() - north_star_internal.staff_departure_window()
       AND m.principal_id IS DISTINCT FROM p_principal
       AND g.permission_id = p_permission AND g.resource_id = p_resource
       AND (m.legal_entity_id IS NULL OR m.legal_entity_id = p_company)
       AND north_star_internal.move_approval_is_person(m.principal_id)
       AND NOT north_star_internal.move_approval_holds(m.principal_id, p_permission, p_resource, p_company, NULL)
     ORDER BY m.principal_id, m.revoked_at DESC)
  SELECT coalesce(jsonb_agg(jsonb_build_object('person', gone.person, 'name', gone.name,
      'how', CASE WHEN audit.actor_id IS NOT NULL THEN 'deactivated'
        WHEN narrowed.found THEN 'a published change to the role no longer allows it'
        WHEN proof.decision_kind = 'grant' THEN 'given another role'
        ELSE 'removed from the role' END,
      'by', coalesce(audit.actor_id, proof.principal_id),
      'byName', (SELECT b.display_name FROM platform.staff_accounts b, scope
        WHERE (b.tenant_id, b.environment_id, b.principal_id) = (scope.t, scope.e, coalesce(audit.actor_id, proof.principal_id))),
      'at', to_char(gone.at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')) ORDER BY gone.at DESC, gone.person), '[]'::jsonb)
    FROM gone CROSS JOIN scope
    LEFT JOIN LATERAL (SELECT p.decision_kind, p.principal_id FROM platform.staff_decision_receipts d
        JOIN platform.staff_decision_proofs p USING (tenant_id, environment_id, proof_id)
       WHERE (d.tenant_id, d.environment_id, d.decided_at) = (scope.t, scope.e, gone.at) AND d.refusal IS NULL
         AND p.decision_kind IN ('grant', 'revoke') AND p.target_ids[1] = gone.person LIMIT 1) proof ON true
    LEFT JOIN LATERAL (SELECT true AS found FROM north_star_internal.staff_role_narrowings n
       WHERE (n.tenant_id, n.environment_id, n.principal_id, n.narrowed_at) = (scope.t, scope.e, gone.person, gone.at) LIMIT 1) narrowed ON true
    LEFT JOIN LATERAL (SELECT au.actor_id FROM platform.staff_authentication_audit au
       WHERE (au.tenant_id, au.environment_id, au.subject_id) = (scope.t, scope.e, gone.person)
         AND au.event_type = 'deactivate' AND proof.decision_kind IS NULL AND narrowed.found IS NULL
         AND au.occurred_at BETWEEN gone.at - interval '1 minute' AND gone.at + interval '1 minute'
       ORDER BY au.occurred_at DESC LIMIT 1) audit ON true
$$;
REVOKE ALL ON FUNCTION north_star_internal.move_approval_departures(uuid, text, text, uuid) FROM PUBLIC;

-- A decision is a change of decided_at (approve, decline, replacement, apply)
-- or a row stored already decided; consuming an approved move is not a
-- decision and writes none.
CREATE FUNCTION north_star_internal.record_move_approval_audit()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF NEW.decided_at IS NULL THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' THEN
    IF NEW.decided_at IS NOT DISTINCT FROM OLD.decided_at THEN RETURN NEW; END IF; END IF;
  INSERT INTO platform.record_move_approval_decisions
    (tenant_id, environment_id, approval_id, decision, decided_by, decided_as, requested_by,
     approver_role_key, decision_reason, departures)
  VALUES (NEW.tenant_id, NEW.environment_id, NEW.approval_id, NEW.status, NEW.decided_by,
          NEW.decided_as, NEW.requested_by, NEW.decided_under_role_key, NEW.decision_reason,
          CASE WHEN NEW.decided_as = 'sole-owner' THEN north_star_internal.move_approval_departures(
            NEW.decided_by, NEW.decider_permission_id, NEW.decider_resource_id, NEW.legal_entity_id) END);
  RETURN NEW; END $$;
CREATE TRIGGER record_move_approval_audit
  AFTER INSERT OR UPDATE ON platform.record_move_approvals
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.record_move_approval_audit();
REVOKE ALL ON FUNCTION north_star_internal.record_move_approval_audit() FROM PUBLIC;

-- How a principal qualifies to decide this request, or NULL when they may not
-- (rule 2). 'selfRefused' is the asker deciding their own outside the rule.
CREATE FUNCTION north_star_internal.move_approval_qualifies(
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
       p_target.decider_permission_id, p_target.decider_resource_id, p_target.legal_entity_id, p_excluded)) THEN
    RETURN 'sole-owner'; END IF;
  RETURN CASE WHEN own THEN 'selfRefused' END; END $$;
REVOKE ALL ON FUNCTION north_star_internal.move_approval_qualifies(uuid, platform.record_move_approvals, text[], text) FROM PUBLIC;

-- Rule 4: whether a stored decision still counts: its decider would qualify
-- now. With no approver named this is 0119's "still holds the grant".
CREATE FUNCTION north_star_internal.move_approval_stands(
  p_target platform.record_move_approvals, p_excluded text[], p_role text
) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE WHEN p_role IS NULL THEN north_star_internal.move_approval_holds(
      p_target.decided_by, p_target.decider_permission_id, p_target.decider_resource_id,
      p_target.legal_entity_id, p_excluded)
    ELSE coalesce(north_star_internal.move_approval_qualifies(
      p_target.decided_by, p_target, p_excluded, p_role), 'selfRefused') <> 'selfRefused' END
$$;
REVOKE ALL ON FUNCTION north_star_internal.move_approval_stands(platform.record_move_approvals, text[], text) FROM PUBLIC;

DROP FUNCTION north_star_internal.move_approval_request(text, text, uuid, uuid, text, text, text, uuid, text, jsonb, text, uuid, bigint, text, text, boolean, text, text, text, text[]);
CREATE FUNCTION north_star_internal.move_approval_request(
  p_kind text, p_record_type text, p_record uuid, p_legal_entity uuid, p_operation text,
  p_transition text, p_target_type text, p_target uuid, p_target_digest text,
  p_staged_input jsonb, p_arguments_digest text, p_release uuid, p_fence bigint,
  p_permission text, p_resource text, p_requester_may_decide boolean, p_digest text,
  p_requester_permission text, p_requester_resource text, p_requester_excluded text[],
  p_approver_role text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  principal uuid := nullif(current_setting('north_star.principal_id', true), '')::uuid;
  created uuid := gen_random_uuid(); BEGIN
  PERFORM north_star_internal.move_approval_hold_policy();
  IF NOT north_star_internal.move_approval_holds(
       principal, p_requester_permission, p_requester_resource, p_legal_entity, p_requester_excluded) THEN
    RAISE EXCEPTION 'move approval request not allowed' USING ERRCODE = '42501'; END IF;
  IF NOT north_star_internal.move_approval_release_is_active(p_release, p_fence) THEN
    RAISE EXCEPTION 'move approval release changed' USING ERRCODE = '40001'; END IF;
  INSERT INTO platform.record_move_approvals
    (tenant_id, environment_id, approval_id, approval_kind, record_type, record_id,
     legal_entity_id, operation_id, transition_id, target_type, target_id, target_digest,
     staged_input, arguments_digest, release_id, pointer_fence, decider_permission_id,
     decider_resource_id, requester_may_decide, image_digest, requested_by,
     approver_role_key)
  VALUES (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(),
          created, p_kind, p_record_type, p_record, p_legal_entity, p_operation, p_transition,
          p_target_type, p_target, p_target_digest, p_staged_input, p_arguments_digest,
          p_release, p_fence, p_permission, p_resource, p_requester_may_decide, p_digest, principal,
          p_approver_role)
  ON CONFLICT DO NOTHING;
  IF NOT FOUND THEN RETURN NULL; END IF;
  RETURN created; END $$;
REVOKE ALL ON FUNCTION north_star_internal.move_approval_request(text, text, uuid, uuid, text, text, text, uuid, text, jsonb, text, uuid, bigint, text, text, boolean, text, text, text, text[], text) FROM PUBLIC;

-- 0119's decide, with the narrowed authority (rule 1: the approver passed is
-- the one the caller's release names) and the sole-owner exception (rule 2).
DROP FUNCTION north_star_internal.move_approval_decide(uuid, text, uuid, uuid, text, text, uuid, bigint, text, text, text, text[]);
CREATE FUNCTION north_star_internal.move_approval_decide(
  p_approval uuid, p_record_type text, p_record uuid, p_legal_entity uuid, p_operation text,
  p_arguments_digest text, p_release uuid, p_fence bigint, p_decision text, p_digest text,
  p_reason text, p_decider_excluded text[], p_approver_role text
) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  principal uuid := nullif(current_setting('north_star.principal_id', true), '')::uuid;
  target platform.record_move_approvals%ROWTYPE;
  basis text; BEGIN
  IF p_decision IS NULL OR p_decision NOT IN ('APPROVED', 'DECLINED') THEN
    RAISE EXCEPTION 'move approval decision is APPROVED or DECLINED'; END IF;
  PERFORM north_star_internal.move_approval_hold_policy();
  PERFORM north_star_internal.move_approval_hold_people(p_approver_role);
  SELECT * INTO target FROM platform.record_move_approvals AS a
   WHERE (a.tenant_id, a.environment_id, a.approval_id) =
         (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), p_approval)
     AND a.record_type = p_record_type AND a.record_id = p_record
     AND a.legal_entity_id IS NOT DISTINCT FROM p_legal_entity
   FOR UPDATE;
  IF NOT FOUND THEN RETURN 'notDecidable'; END IF;
  -- Rule 1: the approver of the caller's release, never the row's.
  basis := north_star_internal.move_approval_qualifies(principal, target, p_decider_excluded, p_approver_role);
  IF basis IS NULL THEN RETURN 'notDecidable'; END IF;
  IF basis = 'selfRefused' THEN RETURN 'selfRefused'; END IF;
  IF target.status = 'APPROVED' AND (p_decision = 'DECLINED' OR north_star_internal.move_approval_stands(
       target, p_decider_excluded, p_approver_role)) THEN
    RETURN 'alreadyDecided'; END IF;
  IF target.status NOT IN ('PENDING', 'APPROVED') THEN RETURN 'alreadyDecided'; END IF;
  IF p_decision = 'APPROVED' AND target.approval_kind = 'change' THEN
    RAISE EXCEPTION 'a proposed change is approved by applying it' USING ERRCODE = '22023'; END IF;
  IF p_decision = 'APPROVED' AND (
       target.operation_id IS DISTINCT FROM p_operation
       OR target.arguments_digest IS DISTINCT FROM p_arguments_digest
       OR (target.release_id, target.pointer_fence) IS DISTINCT FROM (p_release, p_fence)
       OR NOT north_star_internal.move_approval_release_is_active(p_release, p_fence)
       OR target.image_digest IS DISTINCT FROM p_digest) THEN
    RETURN 'stale'; END IF;
  UPDATE platform.record_move_approvals AS a
     SET status = p_decision, decided_by = principal, decided_at = clock_timestamp(),
         decision_reason = p_reason, decided_as = basis,
         decided_under_role_key = p_approver_role
   WHERE (a.tenant_id, a.environment_id, a.approval_id) =
         (target.tenant_id, target.environment_id, target.approval_id)
     AND a.legal_entity_id IS NOT DISTINCT FROM p_legal_entity;
  RETURN 'decided'; END $$;
REVOKE ALL ON FUNCTION north_star_internal.move_approval_decide(uuid, text, uuid, uuid, text, text, uuid, bigint, text, text, text, text[], text) FROM PUBLIC;

DROP FUNCTION north_star_internal.move_approval_apply_change(uuid, text, uuid, uuid, text, text, uuid, text, uuid, bigint, text, text, text, text[]);
CREATE FUNCTION north_star_internal.move_approval_apply_change(
  p_approval uuid, p_record_type text, p_record uuid, p_legal_entity uuid, p_operation text,
  p_target_type text, p_target uuid, p_arguments_digest text, p_release uuid, p_fence bigint,
  p_digest text, p_target_digest text, p_reason text, p_decider_excluded text[],
  p_approver_role text
) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  principal uuid := nullif(current_setting('north_star.principal_id', true), '')::uuid;
  target platform.record_move_approvals%ROWTYPE;
  basis text; BEGIN
  PERFORM north_star_internal.move_approval_hold_policy();
  PERFORM north_star_internal.move_approval_hold_people(p_approver_role);
  SELECT * INTO target FROM platform.record_move_approvals AS a
   WHERE (a.tenant_id, a.environment_id, a.approval_id) =
         (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), p_approval)
     AND a.approval_kind = 'change'
     AND a.record_type = p_record_type AND a.record_id = p_record
     AND a.legal_entity_id IS NOT DISTINCT FROM p_legal_entity
   FOR UPDATE;
  IF NOT FOUND THEN RETURN 'notDecidable'; END IF;
  basis := north_star_internal.move_approval_qualifies(
    principal, target, p_decider_excluded, p_approver_role);
  IF basis IS NULL THEN RETURN 'notDecidable'; END IF;
  IF basis = 'selfRefused' THEN RETURN 'selfRefused'; END IF;
  IF target.status <> 'PENDING' THEN RETURN 'alreadyDecided'; END IF;
  IF target.operation_id IS DISTINCT FROM p_operation
     OR (target.target_type, target.target_id) IS DISTINCT FROM (p_target_type, p_target)
     OR target.arguments_digest IS DISTINCT FROM p_arguments_digest
     OR (target.release_id, target.pointer_fence) IS DISTINCT FROM (p_release, p_fence)
     OR NOT north_star_internal.move_approval_release_is_active(p_release, p_fence)
     OR target.image_digest IS DISTINCT FROM p_digest
     OR target.target_digest IS DISTINCT FROM p_target_digest THEN
    RETURN 'stale'; END IF;
  UPDATE platform.record_move_approvals AS a
     SET status = 'CONSUMED', decided_by = principal, decided_at = clock_timestamp(),
         decision_reason = p_reason, consumed_at = clock_timestamp(),
         consumed_xact = pg_current_xact_id(), decided_as = basis,
         decided_under_role_key = p_approver_role
   WHERE (a.tenant_id, a.environment_id, a.approval_id) =
         (target.tenant_id, target.environment_id, target.approval_id)
     AND a.legal_entity_id IS NOT DISTINCT FROM p_legal_entity;
  RETURN 'decided'; END $$;
REVOKE ALL ON FUNCTION north_star_internal.move_approval_apply_change(uuid, text, uuid, uuid, text, text, uuid, text, uuid, bigint, text, text, text, text[], text) FROM PUBLIC;

DROP FUNCTION north_star_internal.move_approval_review(uuid, text, uuid, uuid, text[]);
CREATE FUNCTION north_star_internal.move_approval_review(
  p_approval uuid, p_record_type text, p_record uuid, p_legal_entity uuid, p_decider_excluded text[],
  p_approver_role text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  principal uuid := nullif(current_setting('north_star.principal_id', true), '')::uuid;
  target platform.record_move_approvals%ROWTYPE; BEGIN
  PERFORM north_star_internal.move_approval_hold_policy();
  SELECT * INTO target FROM platform.record_move_approvals AS a
   WHERE (a.tenant_id, a.environment_id, a.approval_id) =
         (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), p_approval)
     AND a.record_type = p_record_type AND a.record_id = p_record
     AND a.legal_entity_id IS NOT DISTINCT FROM p_legal_entity;
  IF NOT FOUND OR north_star_internal.move_approval_qualifies(
       principal, target, p_decider_excluded, p_approver_role) IS NULL THEN
    RETURN NULL; END IF;
  RETURN jsonb_build_object('kind', target.approval_kind, 'operationId', target.operation_id, 'targetType', target.target_type,
    'targetId', target.target_id, 'company', target.legal_entity_id, 'input', target.staged_input, 'status', target.status); END $$;
REVOKE ALL ON FUNCTION north_star_internal.move_approval_review(uuid, text, uuid, uuid, text[], text) FROM PUBLIC;

-- The move consumes a decision whose decider would STILL qualify (rules 1 and
-- 4, at the moment the move runs).
DROP FUNCTION north_star_internal.move_approval_consume(text, uuid, uuid, text, text, text, uuid, bigint, text, text[]);
CREATE FUNCTION north_star_internal.move_approval_consume(
  p_record_type text, p_record uuid, p_legal_entity uuid, p_operation text,
  p_transition text, p_arguments_digest text, p_release uuid, p_fence bigint, p_digest text, p_decider_excluded text[],
  p_approver_role text
) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  chosen uuid; BEGIN
  PERFORM north_star_internal.move_approval_hold_policy();
  PERFORM north_star_internal.move_approval_hold_people(p_approver_role);
  UPDATE platform.record_move_approvals AS a
     SET status = 'CONSUMED', consumed_at = clock_timestamp(),
         consumed_xact = pg_current_xact_id()
   WHERE (a.tenant_id, a.environment_id) =
         (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id())
     AND a.approval_id = (
       SELECT c.approval_id FROM platform.record_move_approvals AS c
        WHERE (c.tenant_id, c.environment_id) =
              (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id())
          AND c.approval_kind = 'move' AND c.status = 'APPROVED'
          AND c.record_type = p_record_type AND c.record_id = p_record
          AND c.image_digest = p_digest
        ORDER BY (c.legal_entity_id IS NOT DISTINCT FROM p_legal_entity
                  AND c.operation_id = p_operation
                  AND c.transition_id = p_transition
                  AND c.arguments_digest = p_arguments_digest
                  AND (c.release_id, c.pointer_fence) = (p_release, p_fence)) DESC,
                 c.approval_id
        LIMIT 1 FOR UPDATE)
     AND a.legal_entity_id IS NOT DISTINCT FROM p_legal_entity
     AND a.operation_id = p_operation
     AND a.transition_id = p_transition
     AND a.arguments_digest = p_arguments_digest
     AND (a.release_id, a.pointer_fence) = (p_release, p_fence)
     AND north_star_internal.move_approval_release_is_active(p_release, p_fence)
     AND north_star_internal.move_approval_stands(a, p_decider_excluded, p_approver_role)
  RETURNING a.approval_id INTO chosen;
  RETURN chosen IS NOT NULL; END $$;
REVOKE ALL ON FUNCTION north_star_internal.move_approval_consume(text, uuid, uuid, text, text, text, uuid, bigint, text, text[], text) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION
  north_star_internal.move_approval_request(text, text, uuid, uuid, text, text, text, uuid, text, jsonb, text, uuid, bigint, text, text, boolean, text, text, text, text[], text),
  north_star_internal.move_approval_decide(uuid, text, uuid, uuid, text, text, uuid, bigint, text, text, text, text[], text),
  north_star_internal.move_approval_apply_change(uuid, text, uuid, uuid, text, text, uuid, text, uuid, bigint, text, text, text, text[], text),
  north_star_internal.move_approval_review(uuid, text, uuid, uuid, text[], text),
  north_star_internal.move_approval_consume(text, uuid, uuid, text, text, text, uuid, bigint, text, text[], text)
  TO north_star_runtime, north_star_module_runtime;

-- Why no one at all can decide a request under a named approver: people hold
-- the role by a version from before it carried the Approve right ('earlier',
-- with their names; a wider role reaches a holder only when given again), no
-- one holds it ('empty'), the asker alone holds it ('asker'), or neither is
-- the cause ('other', such as a policy exclusion). Not granted.
CREATE FUNCTION north_star_internal.move_approval_blocked(
  p_target platform.record_move_approvals, p_role text
) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  WITH holders AS (
    SELECT m.principal_id AS person, s.display_name AS name,
           m.principal_id IS NOT DISTINCT FROM p_target.requested_by AND NOT p_target.requester_may_decide AS asker,
           bool_or(EXISTS (SELECT FROM platform.current_policy_permission_grants g
             WHERE (g.tenant_id, g.environment_id, g.role_id) = (r.tenant_id, r.environment_id, r.role_id)
               AND g.revoked_at IS NULL
               AND (g.permission_id, g.resource_id) = (p_target.decider_permission_id, p_target.decider_resource_id))) AS able
      FROM platform.current_policy_memberships m
      JOIN platform.current_policy_roles r USING (tenant_id, environment_id, role_id)
      LEFT JOIN platform.staff_accounts s USING (tenant_id, environment_id, principal_id)
     WHERE (m.tenant_id, m.environment_id) = (
             north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id())
       AND m.revoked_at IS NULL AND r.revoked_at IS NULL
       AND r.role_key = concat('staff-business:', p_role, ':', r.role_id)
       AND (m.legal_entity_id IS NULL OR m.legal_entity_id = p_target.legal_entity_id)
       AND north_star_internal.move_approval_is_person(m.principal_id)
     GROUP BY 1, 2, 3)
  SELECT CASE
    WHEN EXISTS (SELECT FROM holders WHERE NOT able AND NOT asker AND name IS NOT NULL) THEN
      jsonb_build_object('because', 'earlier', 'names', (
        SELECT jsonb_agg(name ORDER BY name, person) FROM holders WHERE NOT able AND NOT asker AND name IS NOT NULL))
    WHEN NOT EXISTS (SELECT FROM holders) THEN jsonb_build_object('because', 'empty')
    WHEN NOT EXISTS (SELECT FROM holders WHERE NOT asker) THEN jsonb_build_object('because', 'asker')
    ELSE jsonb_build_object('because', 'other') END
$$;
REVOKE ALL ON FUNCTION north_star_internal.move_approval_blocked(platform.record_move_approvals, text) FROM PUBLIC;

-- 0120's worklist with more to say: each binding also carries the approver its
-- pinned operation names. Who sees a row: whoever qualifies to decide it; the
-- requester, on their own record's history; and only to read, never to decide,
-- where an approver is named: a holder of the Approve right outside the role,
-- a decided row of a record's history (as before a role was named); and the
-- owner seat, a waiting request nobody can decide (only_to_say: the service
-- lists it only to a viewer who may read the record).
-- viewer_basis is how the viewer would decide the row now. lapsed says, for an
-- approved move under a named approver, why it no longer counts: 'release' (the
-- design moved on: ask again), 'another' (the owner decided alone and someone
-- else can now), 'decider' (its decider may no longer approve); NULL while it
-- stands. deciders names the people who can decide a waiting or lapsed request
-- (their staff names) and blocked says why no one can. The *_name columns are
-- staff names, where there is an account. Same grant as 0120.
DROP FUNCTION north_star_internal.move_approval_worklist(jsonb, uuid, uuid, uuid, bigint);
CREATE FUNCTION north_star_internal.move_approval_worklist(p_bindings jsonb, p_record uuid, p_company uuid, p_release uuid, p_fence bigint)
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
        AND EXISTS (SELECT FROM north_star_internal.move_approval_other_people(a.decided_by, a.decider_permission_id,
          a.decider_resource_id, a.legal_entity_id, binding.excluded)) THEN 'another'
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
REVOKE ALL ON FUNCTION north_star_internal.move_approval_worklist(jsonb, uuid, uuid, uuid, bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION north_star_internal.move_approval_worklist(jsonb, uuid, uuid, uuid, bigint) TO north_star_module_runtime;
