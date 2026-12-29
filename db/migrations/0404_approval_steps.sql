-- APPROVAL-STEPS-1: who has to say yes, by any condition, in steps that follow each other.
--
-- The runtime answers every condition under the record's row lock, at the request, at each decision
-- and at the press, and hands over for each asked step the digest of what a yes to it covers. A step
-- is a request of its own in 0119's table, as in 0300. What is new here:
-- 1. A request, or a yes that was not used, can be withdrawn, once and for good: when it is asked again
--    for another version, when its step is asked no more, and when the record changes its stage.
-- 2. Steps need not follow each other number by number, and two of them can wait at the same time.
--    Their images differ where a yes covers only what its condition reads, so steps of one approval
--    are found by the record and by not being withdrawn, no longer by one image. A request of an older
--    form keeps 0300's rule, its bytes and its digests.
-- 3. The rows of one record are found by an index before anything is worked out for them.
-- No table, right or role. Every function that is made again has the callers it had; the two new ones
-- have none. `inOrder` marks what is new. Restated from their last texts (0119, 0222, 0300, 0353,
-- 0360, 0373, 0396, 0399).

ALTER TABLE platform.record_move_approvals ADD COLUMN withdrawn_at timestamptz;
DROP INDEX platform.record_move_approvals_live_move;
CREATE UNIQUE INDEX record_move_approvals_live_move
  ON platform.record_move_approvals
     (tenant_id, environment_id, record_type, legal_entity_id, record_id, operation_id, image_digest, arguments_digest, release_id, pointer_fence) NULLS NOT DISTINCT
  WHERE approval_kind = 'move' AND status IN ('PENDING', 'APPROVED') AND withdrawn_at IS NULL;
CREATE INDEX record_move_approvals_of_record
  ON platform.record_move_approvals (tenant_id, environment_id, record_type, record_id);
CREATE INDEX record_move_approvals_open
  ON platform.record_move_approvals (tenant_id, environment_id)
  WHERE status IN ('PENDING', 'APPROVED') AND withdrawn_at IS NULL;

-- 0222: what was asked never changes. A withdrawal changes nothing else and is never taken back, and
-- nothing is decided or used after it.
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
  IF OLD.withdrawn_at IS NOT NULL THEN
    RAISE EXCEPTION 'a withdrawn approval is neither decided nor used' USING ERRCODE = '55000'; END IF;
  IF NEW.withdrawn_at IS NOT NULL THEN
    IF OLD.status NOT IN ('PENDING', 'APPROVED') OR (to_jsonb(NEW) - 'withdrawn_at') IS DISTINCT FROM (to_jsonb(OLD) - 'withdrawn_at') THEN
      RAISE EXCEPTION 'a withdrawal changes nothing else' USING ERRCODE = '55000'; END IF;
    RETURN NEW; END IF;
  IF NOT ((OLD.status = 'PENDING' AND NEW.status IN ('APPROVED', 'DECLINED', 'CONSUMED'))
       OR (OLD.status = 'APPROVED' AND NEW.status IN ('APPROVED', 'CONSUMED'))) THEN
    RAISE EXCEPTION 'a move approval decision only moves forward' USING ERRCODE = '55000'; END IF;
  RETURN NEW; END $$;

-- The open requests of steps of one record and action that are not those of `p_live` ({step: digest});
-- all of them, of every action, without it. The caller holds the record's row.
CREATE FUNCTION north_star_internal.move_approval_withdraw(
  p_record_type text, p_record uuid, p_company uuid, p_operation text, p_release uuid, p_fence bigint, p_live jsonb
) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  UPDATE platform.record_move_approvals a SET withdrawn_at = clock_timestamp()
   WHERE (a.tenant_id, a.environment_id, a.record_type, a.record_id) = (
           north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), p_record_type, p_record)
     AND a.legal_entity_id IS NOT DISTINCT FROM p_company AND a.approval_kind = 'move'
     AND a.status IN ('PENDING', 'APPROVED') AND a.withdrawn_at IS NULL
     AND a.staged_input#>'{approvalStep,inOrder}' = 'true'::jsonb
     AND (p_operation IS NULL OR (a.operation_id = p_operation
       AND ((a.release_id, a.pointer_fence) IS DISTINCT FROM (p_release, p_fence)
         OR a.image_digest IS DISTINCT FROM p_live->>(a.staged_input#>>'{approvalStep,step}'))))
$$;
REVOKE ALL ON FUNCTION north_star_internal.move_approval_withdraw(text, uuid, uuid, text, uuid, bigint, jsonb) FROM PUBLIC;

-- A yes belongs to one passage. Whoever changes the stage of a company's record names it here (0075), so
-- values that come back later bring no old yes back. A record shared between companies names no stage;
-- there a yes is always for the whole record, its revision with it.
CREATE FUNCTION north_star_internal.move_approval_passage_over() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  UPDATE platform.record_move_approvals a SET withdrawn_at = clock_timestamp()
   WHERE (a.tenant_id, a.environment_id, a.record_type, a.record_id)
       = (NEW.tenant_id, NEW.environment_id, NEW.record_type, NEW.record_id)
     AND a.legal_entity_id = NEW.company_id AND a.approval_kind = 'move'
     AND a.status IN ('PENDING', 'APPROVED') AND a.withdrawn_at IS NULL
     AND a.staged_input#>'{approvalStep,inOrder}' = 'true'::jsonb;
  RETURN NULL; END $$;
REVOKE ALL ON FUNCTION north_star_internal.move_approval_passage_over() FROM PUBLIC;
CREATE TRIGGER record_passage_ends_approvals AFTER INSERT ON platform.record_creation_occurrences
  FOR EACH ROW WHEN (NEW.kind = 'transitioned') EXECUTE FUNCTION north_star_internal.move_approval_passage_over();

-- 0300, with the steps in order.
CREATE OR REPLACE FUNCTION north_star_internal.move_approval_other_step(
  p_other platform.record_move_approvals, p_target platform.record_move_approvals
) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT (p_other.tenant_id, p_other.environment_id, p_other.record_type, p_other.record_id,
          p_other.operation_id, p_other.release_id, p_other.pointer_fence)
       = (p_target.tenant_id, p_target.environment_id, p_target.record_type, p_target.record_id,
          p_target.operation_id, p_target.release_id, p_target.pointer_fence)
     -- Steps in order that wait or stand now, or were used by the same press.
     AND CASE WHEN p_target.staged_input#>'{approvalStep,inOrder}' = 'true'::jsonb THEN
           p_other.staged_input#>'{approvalStep,inOrder}' = 'true'::jsonb
           AND p_other.withdrawn_at IS NULL AND p_target.withdrawn_at IS NULL
           AND p_other.consumed_xact IS NOT DISTINCT FROM p_target.consumed_xact
         ELSE p_other.image_digest = p_target.image_digest END
     AND p_other.legal_entity_id IS NOT DISTINCT FROM p_target.legal_entity_id
     AND p_other.approval_kind = 'move'
     AND p_other.staged_input ? 'approvalStep' AND p_target.staged_input ? 'approvalStep'
     AND north_star_internal.move_approval_step(p_other) <> north_star_internal.move_approval_step(p_target)
$$;
-- Where the company lets one person give several steps, whoever asked for one still gives none.
CREATE OR REPLACE FUNCTION north_star_internal.move_approval_had_part(
  p_step platform.record_move_approvals, p_person uuid
) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce((p_step.status = 'APPROVED' AND (p_step.requested_by = p_person OR (p_step.decided_by = p_person
      AND coalesce(p_step.staged_input#>'{approvalStep,several}' <> 'true'::jsonb, true))))
    OR (p_step.status = 'PENDING' AND p_step.requested_by = p_person), false)
$$;
CREATE OR REPLACE FUNCTION north_star_internal.move_approval_step_free(
  p_target platform.record_move_approvals, p_person uuid, p_excluded text[], p_role text
) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT jsonb_agg(p.display_name ORDER BY p.display_name, p.principal_id)
    FROM north_star_internal.move_approval_other_people(p_person, p_target.decider_permission_id,
           p_target.decider_resource_id, p_target.legal_entity_id, p_excluded) p
   WHERE coalesce(north_star_internal.move_approval_qualifies(p.principal_id, p_target, p_excluded, p_role),
           'selfRefused') <> 'selfRefused'
     AND NOT EXISTS (SELECT FROM platform.record_move_approvals o
       WHERE (o.tenant_id, o.environment_id, o.record_type, o.record_id)
           = (p_target.tenant_id, p_target.environment_id, p_target.record_type, p_target.record_id)
         AND north_star_internal.move_approval_other_step(o, p_target)
         AND north_star_internal.move_approval_had_part(o, p.principal_id))
$$;
CREATE OR REPLACE FUNCTION north_star_internal.move_approval_gives_way(
  p_target platform.record_move_approvals, p_excluded text[], p_role text
) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE WHEN p_target.status = 'APPROVED' AND p_target.staged_input ? 'approvalStep'
      AND coalesce(p_target.staged_input#>'{approvalStep,several}' <> 'true'::jsonb, true) THEN
    EXISTS (SELECT FROM platform.record_move_approvals o
      WHERE (o.tenant_id, o.environment_id, o.record_type, o.record_id)
           = (p_target.tenant_id, p_target.environment_id, p_target.record_type, p_target.record_id)
         AND north_star_internal.move_approval_other_step(o, p_target)
        AND (o.status = 'PENDING' OR (o.status = 'APPROVED' AND coalesce(north_star_internal.move_approval_qualifies(
              o.decided_by, o, p_excluded, o.approver_role_key), 'selfRefused') = 'selfRefused'))
        AND coalesce(north_star_internal.move_approval_qualifies(
              p_target.decided_by, o, p_excluded, o.approver_role_key), 'selfRefused') <> 'selfRefused'
        AND north_star_internal.move_approval_step_free(o, p_target.decided_by, p_excluded, o.approver_role_key) IS NULL)
    AND north_star_internal.move_approval_step_free(p_target, p_target.decided_by, p_excluded, p_role) IS NOT NULL
  ELSE false END
$$;
CREATE OR REPLACE FUNCTION north_star_internal.move_approval_instead(
  p_target platform.record_move_approvals, p_person uuid, p_excluded text[], p_role text
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  here integer := north_star_internal.move_approval_step(p_target);
  names jsonb;
  given platform.record_move_approvals; BEGIN
  IF p_target.staged_input ? 'approvalStep' IS NOT TRUE THEN RETURN NULL; END IF;
  IF NOT EXISTS (SELECT FROM platform.record_move_approvals o
       WHERE (o.tenant_id, o.environment_id, o.record_type, o.record_id)
           = (p_target.tenant_id, p_target.environment_id, p_target.record_type, p_target.record_id)
         AND north_star_internal.move_approval_other_step(o, p_target)
         AND north_star_internal.move_approval_had_part(o, p_person))
     AND NOT (p_target.decided_by IS NOT DISTINCT FROM p_person
       AND north_star_internal.move_approval_gives_way(p_target, p_excluded, p_role)) THEN
    RETURN NULL; END IF;
  names := north_star_internal.move_approval_step_free(p_target, p_person, p_excluded, p_role);
  IF names IS NOT NULL THEN RETURN jsonb_build_object('step', here, 'names', names); END IF;
  FOR given IN SELECT o.* FROM platform.record_move_approvals o
       WHERE (o.tenant_id, o.environment_id, o.record_type, o.record_id)
           = (p_target.tenant_id, p_target.environment_id, p_target.record_type, p_target.record_id)
         AND north_star_internal.move_approval_other_step(o, p_target) AND o.status = 'APPROVED'
         AND o.decided_by = p_person ORDER BY north_star_internal.move_approval_step(o) LOOP
    names := north_star_internal.move_approval_step_free(given, p_person, p_excluded, given.approver_role_key);
    IF names IS NOT NULL THEN
      RETURN jsonb_build_object('step', north_star_internal.move_approval_step(given), 'names', names); END IF; END LOOP;
  IF platform.staff_has_role(north_star_internal.trusted_tenant_id(),
       north_star_internal.trusted_environment_id(), p_person, 'staff-owner') THEN RETURN NULL; END IF;
  RETURN jsonb_build_object('step', here, 'names', '[]'::jsonb); END $$;

-- 0300: whether a yes still counts; a withdrawn one never does.
CREATE OR REPLACE FUNCTION north_star_internal.move_approval_stands(
  p_target platform.record_move_approvals, p_excluded text[], p_role text
) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT p_target.withdrawn_at IS NULL AND CASE WHEN p_role IS NULL THEN north_star_internal.move_approval_holds(
      p_target.decided_by, p_target.decider_permission_id, p_target.decider_resource_id,
      p_target.legal_entity_id, p_excluded)
    ELSE coalesce(north_star_internal.move_approval_qualifies(
      p_target.decided_by, p_target, p_excluded, p_role), 'selfRefused') <> 'selfRefused'
      AND NOT north_star_internal.move_approval_gives_way(p_target, p_excluded, p_role) END
$$;

-- 0222: a request of a step takes the place of every older one that is for another version, or for a
-- step that is asked no more. Whoever gave a step that still counts does not ask for the others (NA001):
-- they would be the one who asks and the one who answers.
CREATE OR REPLACE FUNCTION north_star_internal.move_approval_request(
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
  IF p_staged_input#>'{approvalStep,inOrder}' = 'true'::jsonb THEN
    IF EXISTS (SELECT FROM platform.record_move_approvals a
       WHERE (a.tenant_id, a.environment_id, a.record_type, a.record_id) = (
               north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), p_record_type, p_record)
         AND a.legal_entity_id IS NOT DISTINCT FROM p_legal_entity AND a.operation_id = p_operation
         AND (a.release_id, a.pointer_fence) = (p_release, p_fence)
         AND a.status = 'APPROVED' AND a.withdrawn_at IS NULL
         AND a.decided_by = principal AND a.requested_by <> principal AND a.decided_as <> 'sole-owner'
         AND north_star_internal.move_approval_step(a) <> (p_staged_input#>>'{approvalStep,step}')::integer
         AND a.image_digest = p_staged_input#>>ARRAY['approvalStep','live',north_star_internal.move_approval_step(a)::text]) THEN
      RAISE EXCEPTION 'move approval asked by one of its givers' USING ERRCODE = 'NA001'; END IF;
    PERFORM north_star_internal.move_approval_withdraw(p_record_type, p_record, p_legal_entity, p_operation,
      p_release, p_fence, p_staged_input#>'{approvalStep,live}'); END IF;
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

-- 0222: nothing is decided on a request that was withdrawn; whoever may decide reads that it changed.
CREATE OR REPLACE FUNCTION north_star_internal.move_approval_decide(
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
  IF target.withdrawn_at IS NOT NULL THEN RETURN 'stale'; END IF;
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

-- 0222: the press. Every step in order has its yes here, so none is in the way of another one: the rule of
-- one person for one step was asked when each was given.
CREATE OR REPLACE FUNCTION north_star_internal.move_approval_consume(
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
          AND c.approval_kind = 'move' AND c.status = 'APPROVED' AND c.withdrawn_at IS NULL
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
     AND CASE WHEN a.staged_input#>'{approvalStep,inOrder}' = 'true'::jsonb THEN
           coalesce(north_star_internal.move_approval_qualifies(a.decided_by, a, p_decider_excluded, p_approver_role), 'selfRefused') <> 'selfRefused'
         ELSE north_star_internal.move_approval_stands(a, p_decider_excluded, p_approver_role) END
  RETURNING a.approval_id INTO chosen;
  RETURN chosen IS NOT NULL; END $$;

-- 0300: the next request; of steps in order, any later one.
CREATE OR REPLACE FUNCTION north_star_internal.move_approval_next_step(
  p_approval uuid, p_staged_input jsonb, p_arguments_digest text, p_approver_role text
) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  created uuid := gen_random_uuid(); BEGIN
  PERFORM north_star_internal.move_approval_hold_policy();
  PERFORM north_star_internal.move_approval_withdraw(a.record_type, a.record_id, a.legal_entity_id, a.operation_id,
      a.release_id, a.pointer_fence, p_staged_input#>'{approvalStep,live}')
    FROM platform.record_move_approvals a
   WHERE (a.tenant_id, a.environment_id, a.approval_id) = (
           north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), p_approval)
     AND a.status = 'APPROVED' AND a.decided_by = nullif(current_setting('north_star.principal_id', true), '')::uuid
     AND a.staged_input#>'{approvalStep,inOrder}' = 'true'::jsonb
     AND p_staged_input#>'{approvalStep,inOrder}' = 'true'::jsonb;
  INSERT INTO platform.record_move_approvals
    (tenant_id, environment_id, approval_id, approval_kind, record_type, record_id,
     legal_entity_id, operation_id, transition_id, staged_input, arguments_digest, release_id,
     pointer_fence, decider_permission_id, decider_resource_id, requester_may_decide,
     image_digest, requested_by, approver_role_key)
  SELECT a.tenant_id, a.environment_id, created, a.approval_kind, a.record_type, a.record_id,
         a.legal_entity_id, a.operation_id, a.transition_id, p_staged_input, p_arguments_digest, a.release_id,
         a.pointer_fence, a.decider_permission_id, a.decider_resource_id, a.requester_may_decide,
         CASE WHEN a.staged_input#>'{approvalStep,inOrder}' = 'true'::jsonb
           THEN p_staged_input#>>ARRAY['approvalStep','live',p_staged_input#>>'{approvalStep,step}'] ELSE a.image_digest END,
         a.requested_by, p_approver_role
    FROM platform.record_move_approvals a
   WHERE (a.tenant_id, a.environment_id, a.approval_id) = (
           north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), p_approval)
     AND a.approval_kind = 'move' AND a.status = 'APPROVED' AND a.withdrawn_at IS NULL
     AND a.decided_by = nullif(current_setting('north_star.principal_id', true), '')::uuid
     AND CASE WHEN a.staged_input#>'{approvalStep,inOrder}' = 'true'::jsonb THEN
           p_staged_input#>'{approvalStep,inOrder}' = 'true'::jsonb
           AND (p_staged_input#>>'{approvalStep,step}')::integer > north_star_internal.move_approval_step(a)
         ELSE (p_staged_input#>>'{approvalStep,step}')::integer = north_star_internal.move_approval_step(a) + 1 END
  ON CONFLICT DO NOTHING;
  RETURN EXISTS (SELECT FROM platform.record_move_approvals a
    JOIN platform.record_move_approvals later
      ON (later.tenant_id, later.environment_id, later.record_type, later.record_id)
       = (a.tenant_id, a.environment_id, a.record_type, a.record_id)
     AND north_star_internal.move_approval_other_step(later, a)
   WHERE (a.tenant_id, a.environment_id, a.approval_id) = (
           north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), p_approval)
     AND later.status = 'PENDING'
     AND north_star_internal.move_approval_step(later) > north_star_internal.move_approval_step(a)); END $$;

-- 0399's worklist: a withdrawn request waits for nobody and stands only in the history of its record. Two
-- columns more: when it was decided, and whether it was withdrawn. Same grant.
DROP FUNCTION north_star_internal.move_approval_worklist(jsonb, uuid, uuid, uuid, bigint);
CREATE FUNCTION north_star_internal.move_approval_worklist(p_bindings jsonb, p_record uuid, p_company uuid, p_release uuid, p_fence bigint)
RETURNS TABLE (
  approval_id uuid, approval_kind text, record_id uuid, record_type text, company_id uuid,
  operation_id text, staged_input jsonb, requested_by uuid,
  approval_status text, decided_by uuid, decision_reason text, target_id uuid,
  viewer_basis text, decided_as text, departures jsonb, approver_label text, deciders jsonb, blocked jsonb,
  requested_by_name text, decided_by_name text, lapsed text, only_to_say boolean, instead jsonb, gave_more boolean,
  decided_at timestamptz, withdrawn boolean
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT a.approval_id, a.approval_kind, a.record_id, a.record_type, a.legal_entity_id,
         a.operation_id, a.staged_input, a.requested_by,
         a.status, a.decided_by, a.decision_reason, a.target_id,
         CASE WHEN a.withdrawn_at IS NULL THEN viewer.basis END, a.decided_as,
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
           WHERE (o.tenant_id, o.environment_id, o.record_type, o.record_id)
               = (a.tenant_id, a.environment_id, a.record_type, a.record_id)
             AND north_star_internal.move_approval_other_step(o, a)
             AND o.status IN ('APPROVED', 'CONSUMED') AND o.decided_by = a.decided_by),
         a.decided_at, a.withdrawn_at IS NOT NULL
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
    CROSS JOIN LATERAL (SELECT CASE WHEN a.status IN ('PENDING', 'APPROVED') AND a.withdrawn_at IS NULL AND viewer.basis <> 'selfRefused' THEN
      north_star_internal.move_approval_instead(a, nullif(current_setting('north_star.principal_id', true), '')::uuid,
        binding.excluded, binding.approver_role) END AS instead) AS other
    CROSS JOIN LATERAL (SELECT CASE
      WHEN a.approval_kind <> 'move' OR a.status <> 'APPROVED' OR a.withdrawn_at IS NOT NULL OR binding.approver_role IS NULL THEN NULL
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
    CROSS JOIN LATERAL (SELECT a.status = 'PENDING' AND a.withdrawn_at IS NULL AND binding.approver_role IS NOT NULL AND viewer.basis IS NULL
      AND a.requested_by IS DISTINCT FROM nullif(current_setting('north_star.principal_id', true), '')::uuid
      AND platform.staff_has_role(a.tenant_id, a.environment_id,
        nullif(current_setting('north_star.principal_id', true), '')::uuid, 'staff-owner') AS owner) AS watch
    CROSS JOIN LATERAL (SELECT (a.status = 'PENDING' AND a.withdrawn_at IS NULL AND binding.approver_role IS NOT NULL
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
     -- Asked first, because it costs nothing: what was decided long ago is not worked out to be left out.
     AND (p_record IS NOT NULL OR (a.status IN ('PENDING', 'APPROVED') AND a.withdrawn_at IS NULL))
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

CREATE OR REPLACE FUNCTION north_star_internal.move_approval_rows(p_bindings jsonb,p_company uuid,p_release uuid,p_fence bigint,p_zone text,p_since date)
RETURNS TABLE (approval_id uuid,record_type text,record_id uuid,operation_id text,step integer,steps integer,
  standing text,mine boolean,can boolean,asked boolean,requested_by_name text,requested_at timestamptz,
  decided_by_name text,decided_at timestamptz,decision_reason text,image_digest text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET jit = off AS $$
  WITH me AS MATERIALIZED (SELECT nullif(current_setting('north_star.principal_id',true),'')::uuid AS id),
  bound AS MATERIALIZED (SELECT b.*,
      north_star_internal.move_approval_holds(me.id,b.permission,b.resource,p_company,b.excluded) AS decides,
      north_star_internal.move_approval_holds(me.id,b.requester_permission,b.requester_resource,p_company,b.requester_excluded) AS asks
    FROM me CROSS JOIN jsonb_to_recordset(p_bindings) AS b(
      operation text,record_type text,permission text,resource text,excluded text[],
      requester_permission text,requester_resource text,requester_excluded text[],
      approver_role text,step integer,steps integer)),
  waiting AS MATERIALIZED (SELECT w.approval_id,w.lapsed,
      coalesce(w.viewer_basis <> 'selfRefused' AND w.instead IS NULL,false) AS mine,
      -- Whoever had a part in another step may still say no to this one.
      coalesce(w.viewer_basis <> 'selfRefused' AND (w.instead IS NULL OR w.approval_status = 'PENDING'),false) AS can
    FROM north_star_internal.move_approval_worklist(
      CASE WHEN p_zone IS NULL THEN p_bindings ELSE '[]'::jsonb END,NULL,NULL,p_release,p_fence) w),
  -- Which ones, before anything is worked out for each: a long history costs a look at its day alone.
  few AS MATERIALIZED (SELECT w.approval_id FROM waiting w
    UNION SELECT a.approval_id FROM me CROSS JOIN platform.record_move_approvals a
      WHERE (a.tenant_id,a.environment_id)
          = (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id())
        AND a.legal_entity_id = p_company
        AND CASE WHEN p_zone IS NULL THEN a.status = 'PENDING' AND a.withdrawn_at IS NULL AND a.requested_by = me.id
          ELSE a.status <> 'PENDING' AND a.decided_at >= (p_since::timestamp AT TIME ZONE p_zone) END),
  found AS MATERIALIZED (SELECT a.approval_id,b.approver_role,b.excluded,b.step AS at_step,w.lapsed,
      coalesce(w.mine,false) AS mine,coalesce(w.can,false) AS can,a.requested_by = me.id AS asked
    FROM me CROSS JOIN few JOIN platform.record_move_approvals a ON (a.tenant_id,a.environment_id,a.approval_id)
      = (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),few.approval_id)
    JOIN bound b ON (a.operation_id,a.record_type,a.decider_permission_id,a.decider_resource_id)
        = (b.operation,b.record_type,b.permission,b.resource)
      AND b.step = least(north_star_internal.move_approval_step(a),b.steps)
    LEFT JOIN waiting w ON w.approval_id = a.approval_id
    WHERE a.legal_entity_id = p_company
      AND (w.approval_id IS NOT NULL OR (a.requested_by = me.id AND b.asks) OR (a.status <> 'PENDING' AND b.decides)))
  SELECT a.approval_id,a.record_type,a.record_id,a.operation_id,
      CASE WHEN a.staged_input ? 'approvalStep' THEN f.at_step END,
      CASE WHEN a.staged_input ? 'approvalStep' THEN (a.staged_input#>>'{approvalStep,of}')::integer END,
      CASE WHEN f.lapsed IS NOT NULL OR (a.status = 'APPROVED' AND a.approval_kind = 'move' AND f.approver_role IS NOT NULL
        AND ((a.release_id,a.pointer_fence) IS DISTINCT FROM (p_release,p_fence)
          OR NOT north_star_internal.move_approval_stands(a,f.excluded,f.approver_role))) THEN 'LAPSED' ELSE a.status END,
      f.mine,f.can,f.asked,
      (SELECT s.display_name FROM platform.staff_accounts s
        WHERE (s.tenant_id,s.environment_id,s.principal_id) = (a.tenant_id,a.environment_id,a.requested_by)),
      a.requested_at,
      (SELECT s.display_name FROM platform.staff_accounts s
        WHERE (s.tenant_id,s.environment_id,s.principal_id) = (a.tenant_id,a.environment_id,a.decided_by)),
      a.decided_at,a.decision_reason,a.image_digest
    FROM found f JOIN platform.record_move_approvals a ON (a.tenant_id,a.environment_id,a.approval_id)
      = (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),f.approval_id) $$;

-- 0373: also, of steps in order, which ones were used by that passage and what each went by. Same grant.
DROP FUNCTION north_star_internal.move_approval_standing(text, uuid, uuid, jsonb);
CREATE FUNCTION north_star_internal.move_approval_standing(
  p_record_type text, p_record uuid, p_company uuid, p_moves jsonb
) RETURNS TABLE (operation text, went boolean, approved boolean, amount text, currency text, names jsonb, given jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  WITH scope AS (SELECT north_star_internal.trusted_tenant_id() AS t, north_star_internal.trusted_environment_id() AS e)
  SELECT m.operation,
         CASE WHEN p_company IS NOT NULL THEN last.at IS NOT NULL AND NOT EXISTS (
           SELECT FROM platform.record_creation_occurrences back
            WHERE (back.tenant_id, back.environment_id, back.record_id) = (scope.t, scope.e, p_record)
              AND back.kind = 'transitioned' AND back.record_type = p_record_type
              AND back.company_id = p_company AND back.to_state = m."from"
              AND back.occurrence_order > last.at) END,
         used.names IS NOT NULL, used.amount, used.currency, coalesce(used.names, '[]'::jsonb),
         coalesce(used.given, '[]'::jsonb)
    FROM scope
    CROSS JOIN jsonb_to_recordset(p_moves) AS m(operation text, transition text, "from" text)
    LEFT JOIN LATERAL (
      SELECT o.occurrence_order AS at, o.writer_xid FROM platform.record_creation_occurrences o
       WHERE (o.tenant_id, o.environment_id, o.record_id) = (scope.t, scope.e, p_record)
         AND o.kind = 'transitioned' AND o.record_type = p_record_type
         AND o.company_id = p_company AND o.action_id = m.operation AND o.from_state = m."from"
       ORDER BY o.occurrence_order DESC LIMIT 1) last ON true
    CROSS JOIN LATERAL (
      SELECT jsonb_agg(s.display_name ORDER BY north_star_internal.move_approval_step(a)) AS names,
             max(a.staged_input#>>'{approvalStep,amount}') AS amount,
             max(a.staged_input#>>'{approvalStep,currency}') AS currency,
             jsonb_agg(a.staged_input#>'{approvalStep,goes}' ORDER BY north_star_internal.move_approval_step(a))
               FILTER (WHERE a.staged_input#>'{approvalStep,inOrder}' = 'true'::jsonb) AS given
        FROM platform.record_move_approvals a
        LEFT JOIN platform.staff_accounts s
          ON (s.tenant_id, s.environment_id, s.principal_id) = (a.tenant_id, a.environment_id, a.decided_by)
       WHERE (a.tenant_id, a.environment_id) = (scope.t, scope.e)
         AND a.approval_kind = 'move' AND a.status = 'CONSUMED'
         AND a.record_type = p_record_type AND a.record_id = p_record
         AND a.legal_entity_id IS NOT DISTINCT FROM p_company
         AND a.operation_id = m.operation AND a.transition_id = m.transition
         AND a.consumed_xact = CASE WHEN p_company IS NOT NULL THEN last.writer_xid ELSE (
           SELECT c.consumed_xact FROM platform.record_move_approvals c
            WHERE (c.tenant_id, c.environment_id) = (scope.t, scope.e)
              AND c.approval_kind = 'move' AND c.status = 'CONSUMED'
              AND c.record_type = p_record_type AND c.record_id = p_record AND c.legal_entity_id IS NULL
              AND c.operation_id = m.operation AND c.transition_id = m.transition
            ORDER BY c.consumed_at DESC LIMIT 1) END) used
$$;
REVOKE ALL ON FUNCTION north_star_internal.move_approval_standing(text, uuid, uuid, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION north_star_internal.move_approval_standing(text, uuid, uuid, jsonb)
  TO north_star_runtime, north_star_module_runtime;

-- A withdrawn request keeps no line and no link of its record from moving (0353, 0360). And the real sign-in
-- (0396): steps in order are admitted in their one exact shape, wait for a name of their own
-- (`approvalSteps`), which nobody opened yet, and take the owner's seat of whoever wrote them. Each text is
-- the last one, with that one thing more; anything else stops here.
DO $$ DECLARE one record; said text; BEGIN
  FOR one IN SELECT * FROM (VALUES
      ('platform', 'lines_move_facts', $a$p.status IN ('PENDING', 'APPROVED')$a$,
        $b$p.status IN ('PENDING', 'APPROVED') AND p.withdrawn_at IS NULL$b$),
      ('north_star_internal', 'link_rests', $a$WHERE p.status = 'PENDING' OR (p.approval_kind = 'move' AND p.status = 'APPROVED')$a$,
        $b$WHERE p.withdrawn_at IS NULL AND (p.status = 'PENDING' OR (p.approval_kind = 'move' AND p.status = 'APPROVED'))$b$),
      ('north_star_internal', 'staff_reviewable_without_storage', $a$    WHEN 'changeSet' THEN change - ARRAY['kind','patches']$a$,
        $b$      -- APPROVAL-STEPS-1: or in steps, as exactly.
      OR (jsonb_typeof(change->'action')='string' AND jsonb_typeof(change->'inOrder')='object'
        AND change - ARRAY['kind','entity','action','inOrder'] = '{}'::jsonb
        AND (change->'inOrder') - ARRAY['steps','severalByOne'] = '{}'::jsonb
        AND jsonb_typeof(change#>'{inOrder,steps}')='array')
    WHEN 'changeSet' THEN change - ARRAY['kind','patches']$b$),
      ('north_star_internal', 'staff_part_waits', $a$      -- BILL-CONTROL-1: money paid to a supplier before$a$,
        $b$      -- APPROVAL-STEPS-1: by its own name, also where the older forms are open.
      ('approvalSteps',jsonb_path_exists(change,'$.** ? (@.kind == "requireApproval").inOrder')),
      -- BILL-CONTROL-1: money paid to a supplier before$b$),
      ('north_star_internal', 'staff_approvals_kept', $a$(member ? 'steps' OR member ? 'lines' OR change->>'kind'='changeSet')$a$,
        $b$(member ?| ARRAY['steps','lines','inOrder'] OR change->>'kind'='changeSet')$b$),
      ('north_star_internal', 'staff_approvals_kept', $a$member ? 'approver' OR member ? 'steps' OR member ? 'lines')$a$,
        $b$member ?| ARRAY['approver','steps','lines','inOrder'])$b$)) AS t(space, routine, was, becomes) LOOP
    said := pg_catalog.pg_get_functiondef((SELECT p.oid FROM pg_catalog.pg_proc p
      WHERE p.pronamespace=one.space::regnamespace AND p.proname=one.routine));
    IF length(said) - length(replace(said, one.was, '')) IS DISTINCT FROM length(one.was) THEN
      RAISE EXCEPTION 'APPROVAL-STEPS-1: % is not the text this change was written for', one.routine; END IF;
    EXECUTE replace(said, one.was, one.becomes); END LOOP; END $$;
