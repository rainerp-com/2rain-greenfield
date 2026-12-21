-- OWNER-APPROVER-1 (gap G11): the owner names who approves a record's
-- approval step. The approver is declared on the approval in Customize (one
-- staff role of the application, or one person) and compiled into the pinned
-- catalog; the request service passes it here from the request's pinned
-- release. It NARROWS the existing decider permission: a decider must still
-- hold that permission in the record's company under the effective policy rule
-- (0119 move_approval_holds) AND be the named approver: the named person, or a
-- holder through a live membership of the named staff role (stored as
-- 'staff-business:<roleKey>:<role id>', 0118). No permission or grant is added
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
--  2. The asker never decides their own request (0119 X8), except under the
--     sole-owner rule (SOLE-OWNER-APPROVAL-1, owner decision 2026-12-20): the
--     asker holds this tenant's owner seat, is a person (not an AI employee),
--     passes the narrowed authority themself, and NO other principal passes
--     it for this record's company. Counted conservatively: any live grant
--     counts, staff account status aside. Recorded as decided_as 'sole-owner'.
--  3. Every decision (approve, decline, a replacement approval, an applied
--     change) writes one append-only audit row, by trigger, in the deciding
--     transaction: who, how they qualified, under which approver, why.

ALTER TABLE platform.record_move_approvals
  ADD COLUMN approver_role_key text CHECK (approver_role_key ~ '^[a-z][a-z0-9-]{0,63}$'),
  ADD COLUMN approver_principal_id uuid,
  ADD COLUMN decided_as text CHECK (decided_as IN ('holder', 'named-approver', 'sole-owner')),
  -- The approver named by the release the decision was made under (rule 1).
  ADD COLUMN decided_under_role_key text CHECK (decided_under_role_key ~ '^[a-z][a-z0-9-]{0,63}$'),
  ADD COLUMN decided_under_principal_id uuid,
  ADD CONSTRAINT record_move_approvals_one_approver
    CHECK (approver_role_key IS NULL OR approver_principal_id IS NULL),
  ADD CONSTRAINT record_move_approvals_decided_as
    CHECK (decided_as IS NULL OR decided_by IS NOT NULL);

-- The storage self-approval check (0119 X8) admits the recorded sole-owner
-- decision and nothing else.
DO $$ DECLARE c text; BEGIN
  SELECT conname INTO STRICT c FROM pg_constraint
   WHERE conrelid = 'platform.record_move_approvals'::regclass AND contype = 'c'
     AND pg_get_constraintdef(oid) LIKE '%requester_may_decide OR (decided_by IS DISTINCT FROM requested_by)%';
  EXECUTE format('ALTER TABLE platform.record_move_approvals DROP CONSTRAINT %I', c); END $$;
ALTER TABLE platform.record_move_approvals ADD CONSTRAINT record_move_approvals_not_own
  CHECK (requester_may_decide OR decided_by IS DISTINCT FROM requested_by OR decided_as = 'sole-owner');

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
      OLD.approver_role_key, OLD.approver_principal_id)
     IS DISTINCT FROM
     (NEW.tenant_id, NEW.environment_id, NEW.approval_id, NEW.approval_kind, NEW.record_type,
      NEW.record_id, NEW.legal_entity_id, NEW.operation_id, NEW.transition_id, NEW.target_type,
      NEW.target_id, NEW.target_digest, NEW.staged_input, NEW.arguments_digest, NEW.release_id,
      NEW.pointer_fence, NEW.decider_permission_id, NEW.decider_resource_id,
      NEW.requester_may_decide, NEW.image_digest, NEW.requested_by, NEW.requested_at,
      NEW.approver_role_key, NEW.approver_principal_id) THEN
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
  decided_as text NOT NULL CHECK (decided_as IN ('holder', 'named-approver', 'sole-owner')),
  requested_by uuid NOT NULL,
  approver_role_key text,
  approver_principal_id uuid,
  decision_reason text,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, environment_id, decision_id),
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
  BEFORE UPDATE OR DELETE ON platform.record_move_approval_decisions
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.record_move_approval_decisions_append_only();
REVOKE ALL ON FUNCTION north_star_internal.record_move_approval_decisions_append_only() FROM PUBLIC;

-- A decision is a change of decided_at (approve, decline, replacement, apply);
-- consuming an approved move is not a decision and writes none. A decision
-- with no stated basis is refused, so no path can decide unrecorded.
CREATE FUNCTION north_star_internal.record_move_approval_audit()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF NEW.decided_at IS NOT DISTINCT FROM OLD.decided_at THEN RETURN NEW; END IF;
  IF NEW.decided_as IS NULL THEN
    RAISE EXCEPTION 'an approval decision states how its decider qualified' USING ERRCODE = '23514'; END IF;
  INSERT INTO platform.record_move_approval_decisions
    (tenant_id, environment_id, approval_id, decision, decided_by, decided_as, requested_by,
     approver_role_key, approver_principal_id, decision_reason)
  VALUES (NEW.tenant_id, NEW.environment_id, NEW.approval_id, NEW.status, NEW.decided_by,
          NEW.decided_as, NEW.requested_by, NEW.decided_under_role_key,
          NEW.decided_under_principal_id, NEW.decision_reason);
  RETURN NEW; END $$;
CREATE TRIGGER record_move_approval_audit
  AFTER UPDATE ON platform.record_move_approvals
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.record_move_approval_audit();
REVOKE ALL ON FUNCTION north_star_internal.record_move_approval_audit() FROM PUBLIC;

-- The narrowed authority: 0119's effective rule AND the named approver. With
-- no approver named it is exactly move_approval_holds. Not granted.
CREATE FUNCTION north_star_internal.move_approval_named(
  p_principal uuid, p_permission text, p_resource text, p_company uuid, p_excluded text[],
  p_role text, p_person uuid
) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT north_star_internal.move_approval_holds(p_principal, p_permission, p_resource, p_company, p_excluded)
     AND (p_person IS NULL OR p_principal = p_person)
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
REVOKE ALL ON FUNCTION north_star_internal.move_approval_named(uuid, text, text, uuid, text[], text, uuid) FROM PUBLIC;

-- How the caller qualifies to decide this request, or NULL when they may not
-- (rule 2). 'selfRefused' is the asker deciding their own outside the rule.
CREATE FUNCTION north_star_internal.move_approval_qualifies(
  p_principal uuid, p_target platform.record_move_approvals, p_excluded text[],
  p_role text, p_person uuid
) RETURNS text
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF NOT north_star_internal.move_approval_named(p_principal, p_target.decider_permission_id,
       p_target.decider_resource_id, p_target.legal_entity_id, p_excluded, p_role, p_person) THEN
    RETURN NULL; END IF;
  IF p_target.requested_by IS DISTINCT FROM p_principal OR p_target.requester_may_decide THEN
    RETURN CASE WHEN p_role IS NULL AND p_person IS NULL THEN 'holder' ELSE 'named-approver' END; END IF;
  IF platform.staff_has_role(north_star_internal.trusted_tenant_id(),
       north_star_internal.trusted_environment_id(), p_principal, 'staff-owner')
     AND NOT platform.is_ai_employee(north_star_internal.trusted_tenant_id(),
       north_star_internal.trusted_environment_id(), p_principal)
     AND NOT EXISTS (
       SELECT FROM platform.current_policy_memberships m
        WHERE (m.tenant_id, m.environment_id) = (
                north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id())
          AND m.revoked_at IS NULL AND m.principal_id IS DISTINCT FROM p_principal
          AND north_star_internal.move_approval_named(m.principal_id, p_target.decider_permission_id,
                p_target.decider_resource_id, p_target.legal_entity_id, p_excluded, p_role, p_person)) THEN
    RETURN 'sole-owner'; END IF;
  RETURN 'selfRefused'; END $$;
REVOKE ALL ON FUNCTION north_star_internal.move_approval_qualifies(uuid, platform.record_move_approvals, text[], text, uuid) FROM PUBLIC;

DROP FUNCTION north_star_internal.move_approval_request(text, text, uuid, uuid, text, text, text, uuid, text, jsonb, text, uuid, bigint, text, text, boolean, text, text, text, text[]);
CREATE FUNCTION north_star_internal.move_approval_request(
  p_kind text, p_record_type text, p_record uuid, p_legal_entity uuid, p_operation text,
  p_transition text, p_target_type text, p_target uuid, p_target_digest text,
  p_staged_input jsonb, p_arguments_digest text, p_release uuid, p_fence bigint,
  p_permission text, p_resource text, p_requester_may_decide boolean, p_digest text,
  p_requester_permission text, p_requester_resource text, p_requester_excluded text[],
  p_approver_role text, p_approver_person uuid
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
     approver_role_key, approver_principal_id)
  VALUES (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(),
          created, p_kind, p_record_type, p_record, p_legal_entity, p_operation, p_transition,
          p_target_type, p_target, p_target_digest, p_staged_input, p_arguments_digest,
          p_release, p_fence, p_permission, p_resource, p_requester_may_decide, p_digest, principal,
          p_approver_role, p_approver_person)
  ON CONFLICT DO NOTHING;
  IF NOT FOUND THEN RETURN NULL; END IF;
  RETURN created; END $$;
REVOKE ALL ON FUNCTION north_star_internal.move_approval_request(text, text, uuid, uuid, text, text, text, uuid, text, jsonb, text, uuid, bigint, text, text, boolean, text, text, text, text[], text, uuid) FROM PUBLIC;

-- 0119's decide, with the narrowed authority (rule 1: the approver passed is
-- the one the caller's release names) and the sole-owner exception (rule 2).
DROP FUNCTION north_star_internal.move_approval_decide(uuid, text, uuid, uuid, text, text, uuid, bigint, text, text, text, text[]);
CREATE FUNCTION north_star_internal.move_approval_decide(
  p_approval uuid, p_record_type text, p_record uuid, p_legal_entity uuid, p_operation text,
  p_arguments_digest text, p_release uuid, p_fence bigint, p_decision text, p_digest text,
  p_reason text, p_decider_excluded text[], p_approver_role text, p_approver_person uuid
) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  principal uuid := nullif(current_setting('north_star.principal_id', true), '')::uuid;
  target platform.record_move_approvals%ROWTYPE;
  basis text; BEGIN
  IF p_decision IS NULL OR p_decision NOT IN ('APPROVED', 'DECLINED') THEN
    RAISE EXCEPTION 'move approval decision is APPROVED or DECLINED'; END IF;
  PERFORM north_star_internal.move_approval_hold_policy();
  SELECT * INTO target FROM platform.record_move_approvals AS a
   WHERE (a.tenant_id, a.environment_id, a.approval_id) =
         (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), p_approval)
     AND a.record_type = p_record_type AND a.record_id = p_record
     AND a.legal_entity_id IS NOT DISTINCT FROM p_legal_entity
   FOR UPDATE;
  IF NOT FOUND THEN RETURN 'notDecidable'; END IF;
  basis := north_star_internal.move_approval_qualifies(
    principal, target, p_decider_excluded, p_approver_role, p_approver_person);
  IF basis IS NULL THEN RETURN 'notDecidable'; END IF;
  IF basis = 'selfRefused' THEN RETURN 'selfRefused'; END IF;
  IF target.status = 'APPROVED' AND (p_decision = 'DECLINED' OR north_star_internal.move_approval_named(
       target.decided_by, target.decider_permission_id, target.decider_resource_id,
       target.legal_entity_id, p_decider_excluded, p_approver_role, p_approver_person)) THEN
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
         decided_under_role_key = p_approver_role, decided_under_principal_id = p_approver_person
   WHERE (a.tenant_id, a.environment_id, a.approval_id) =
         (target.tenant_id, target.environment_id, target.approval_id)
     AND a.legal_entity_id IS NOT DISTINCT FROM p_legal_entity;
  RETURN 'decided'; END $$;
REVOKE ALL ON FUNCTION north_star_internal.move_approval_decide(uuid, text, uuid, uuid, text, text, uuid, bigint, text, text, text, text[], text, uuid) FROM PUBLIC;

DROP FUNCTION north_star_internal.move_approval_apply_change(uuid, text, uuid, uuid, text, text, uuid, text, uuid, bigint, text, text, text, text[]);
CREATE FUNCTION north_star_internal.move_approval_apply_change(
  p_approval uuid, p_record_type text, p_record uuid, p_legal_entity uuid, p_operation text,
  p_target_type text, p_target uuid, p_arguments_digest text, p_release uuid, p_fence bigint,
  p_digest text, p_target_digest text, p_reason text, p_decider_excluded text[],
  p_approver_role text, p_approver_person uuid
) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  principal uuid := nullif(current_setting('north_star.principal_id', true), '')::uuid;
  target platform.record_move_approvals%ROWTYPE;
  basis text; BEGIN
  PERFORM north_star_internal.move_approval_hold_policy();
  SELECT * INTO target FROM platform.record_move_approvals AS a
   WHERE (a.tenant_id, a.environment_id, a.approval_id) =
         (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), p_approval)
     AND a.approval_kind = 'change'
     AND a.record_type = p_record_type AND a.record_id = p_record
     AND a.legal_entity_id IS NOT DISTINCT FROM p_legal_entity
   FOR UPDATE;
  IF NOT FOUND THEN RETURN 'notDecidable'; END IF;
  basis := north_star_internal.move_approval_qualifies(
    principal, target, p_decider_excluded, p_approver_role, p_approver_person);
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
         decided_under_role_key = p_approver_role, decided_under_principal_id = p_approver_person
   WHERE (a.tenant_id, a.environment_id, a.approval_id) =
         (target.tenant_id, target.environment_id, target.approval_id)
     AND a.legal_entity_id IS NOT DISTINCT FROM p_legal_entity;
  RETURN 'decided'; END $$;
REVOKE ALL ON FUNCTION north_star_internal.move_approval_apply_change(uuid, text, uuid, uuid, text, text, uuid, text, uuid, bigint, text, text, text, text[], text, uuid) FROM PUBLIC;

DROP FUNCTION north_star_internal.move_approval_review(uuid, text, uuid, uuid, text[]);
CREATE FUNCTION north_star_internal.move_approval_review(
  p_approval uuid, p_record_type text, p_record uuid, p_legal_entity uuid, p_decider_excluded text[],
  p_approver_role text, p_approver_person uuid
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
  IF NOT FOUND OR NOT north_star_internal.move_approval_named(
       principal, target.decider_permission_id, target.decider_resource_id,
       target.legal_entity_id, p_decider_excluded, p_approver_role, p_approver_person) THEN
    RETURN NULL; END IF;
  RETURN jsonb_build_object('kind', target.approval_kind, 'operationId', target.operation_id, 'targetType', target.target_type,
    'targetId', target.target_id, 'company', target.legal_entity_id, 'input', target.staged_input, 'status', target.status); END $$;
REVOKE ALL ON FUNCTION north_star_internal.move_approval_review(uuid, text, uuid, uuid, text[], text, uuid) FROM PUBLIC;

-- The move consumes a decision whose decider is STILL the named approver
-- holding the grant (rule 1, at the moment the move runs).
DROP FUNCTION north_star_internal.move_approval_consume(text, uuid, uuid, text, text, text, uuid, bigint, text, text[]);
CREATE FUNCTION north_star_internal.move_approval_consume(
  p_record_type text, p_record uuid, p_legal_entity uuid, p_operation text,
  p_transition text, p_arguments_digest text, p_release uuid, p_fence bigint, p_digest text, p_decider_excluded text[],
  p_approver_role text, p_approver_person uuid
) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  chosen uuid; BEGIN
  PERFORM north_star_internal.move_approval_hold_policy();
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
     AND north_star_internal.move_approval_named(
           a.decided_by, a.decider_permission_id, a.decider_resource_id, a.legal_entity_id,
           p_decider_excluded, p_approver_role, p_approver_person)
  RETURNING a.approval_id INTO chosen;
  RETURN chosen IS NOT NULL; END $$;
REVOKE ALL ON FUNCTION north_star_internal.move_approval_consume(text, uuid, uuid, text, text, text, uuid, bigint, text, text[], text, uuid) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION
  north_star_internal.move_approval_request(text, text, uuid, uuid, text, text, text, uuid, text, jsonb, text, uuid, bigint, text, text, boolean, text, text, text, text[], text, uuid),
  north_star_internal.move_approval_decide(uuid, text, uuid, uuid, text, text, uuid, bigint, text, text, text, text[], text, uuid),
  north_star_internal.move_approval_apply_change(uuid, text, uuid, uuid, text, text, uuid, text, uuid, bigint, text, text, text, text[], text, uuid),
  north_star_internal.move_approval_review(uuid, text, uuid, uuid, text[], text, uuid),
  north_star_internal.move_approval_consume(text, uuid, uuid, text, text, text, uuid, bigint, text, text[], text, uuid)
  TO north_star_runtime, north_star_module_runtime;

-- 0120's worklist, same signature and grant: each binding also carries the
-- approver its pinned operation names, and the viewer must pass the narrowed
-- authority (or be the requester on their own record's history).
CREATE OR REPLACE FUNCTION north_star_internal.move_approval_worklist(p_bindings jsonb, p_record uuid, p_company uuid, p_release uuid, p_fence bigint)
RETURNS TABLE (
  approval_id uuid, approval_kind text, record_id uuid, record_type text, company_id uuid,
  operation_id text, staged_input jsonb, requested_by uuid,
  approval_status text, decided_by uuid, decision_reason text, target_id uuid
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT a.approval_id, a.approval_kind, a.record_id, a.record_type, a.legal_entity_id,
         a.operation_id, a.staged_input, a.requested_by,
         a.status, a.decided_by, a.decision_reason, a.target_id
    FROM platform.record_move_approvals AS a
    JOIN jsonb_to_recordset(p_bindings) AS binding(
      operation text, record_type text, permission text, resource text, excluded text[],
      requester_permission text, requester_resource text, requester_excluded text[],
      approver_role text, approver_person uuid
    ) ON (a.operation_id, a.record_type, a.decider_permission_id, a.decider_resource_id)
       = (binding.operation, binding.record_type, binding.permission, binding.resource)
   WHERE (a.tenant_id, a.environment_id) = (
           north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id())
     AND (CASE WHEN p_record IS NULL THEN
           (a.status = 'PENDING' OR (
             a.approval_kind = 'move' AND a.status = 'APPROVED'
             AND (a.release_id, a.pointer_fence) = (p_release, p_fence)
             AND (a.requester_may_decide OR a.requested_by IS DISTINCT FROM
                   nullif(current_setting('north_star.principal_id', true), '')::uuid)
             AND NOT north_star_internal.move_approval_named(
               a.decided_by, a.decider_permission_id, a.decider_resource_id,
               a.legal_entity_id, binding.excluded, binding.approver_role, binding.approver_person)
           ))
         ELSE a.record_id = p_record AND a.legal_entity_id IS NOT DISTINCT FROM p_company END)
     AND (north_star_internal.move_approval_named(
           nullif(current_setting('north_star.principal_id', true), '')::uuid,
           a.decider_permission_id, a.decider_resource_id, a.legal_entity_id,
           binding.excluded, binding.approver_role, binding.approver_person
         ) OR (
           p_record IS NOT NULL AND a.requested_by = nullif(current_setting('north_star.principal_id', true), '')::uuid
           AND north_star_internal.move_approval_holds(
             a.requested_by, binding.requester_permission, binding.requester_resource,
             a.legal_entity_id, binding.requester_excluded
           )
         ))
   ORDER BY a.requested_at, a.approval_id
$$;
