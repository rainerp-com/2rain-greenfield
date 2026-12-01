-- X30-APPROVAL-BLOCK: approval as a general block on a lifecycle move and on
-- a declared change (docs/design-notes/X30-APPROVAL-BLOCK.md, rulings X1-X14).
--
-- A transition that declares `approval` moves only with a decision bound to
-- (X2) the record, its STORED company (X1, `legal_entity_id`), the move's
-- operation and reviewed arguments, the release and pointer fence it was
-- requested under, and a REVISION IMAGE: the digest of the stored record row,
-- its line rows and its attachment versions (X7). An operation that declares
-- `changeApproval` is applied only by a decision on ONE immutable typed
-- operation (X6) bound to the target row's image and the header's image.
--
-- This is a sibling of platform.workflow_pending_approvals (0036), not a row in
-- it: that table's key and foreign key are a workflow run's cursor and fence.
--
-- RLS is forced with no policy: only the definer functions below read or write
-- the table. Authority (X3) is the effective current-policy rule, evaluated
-- here for any principal (the runtime's RLS lets a request read only its own
-- principal's grants, so the decider's grants at consume can only be read by a
-- definer): a live membership of a live role holding a live grant of the
-- permission on its resource, whose company is NULL (tenant-wide) or the
-- record's stored company, and whose role key is not excluded by an operation
-- role narrowing. Every function first holds the policy epoch FOR SHARE
-- (move_approval_hold_policy), so a policy change waits for the decision or
-- move that read it, and a later one reads the change.

CREATE TABLE platform.record_move_approvals (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  approval_id uuid NOT NULL,
  approval_kind text NOT NULL CHECK (approval_kind IN ('move', 'change')),
  -- The record the decision is about: the moved record, or the header whose
  -- line (or itself) a change writes. One pending change per header (X6).
  record_type text NOT NULL CHECK (record_type ~ '^[a-z][a-z0-9_.:-]{0,190}$'),
  record_id uuid NOT NULL,
  -- X1: the record's stored company; NULL for a shared record type.
  legal_entity_id uuid,
  operation_id text NOT NULL CHECK (operation_id ~ '^[a-z][a-z0-9_.:-]{0,190}$'),
  transition_id text CHECK (transition_id ~ '^[a-z][a-z0-9_.:-]{0,190}$'),
  -- A change: the row the staged operation writes (a line, or the header).
  target_type text CHECK (target_type ~ '^[a-z][a-z0-9_.:-]{0,190}$'),
  target_id uuid,
  target_digest text CHECK (target_digest ~ '^[0-9a-f]{64}$'),
  staged_input jsonb,
  -- X2: what was reviewed and where.
  arguments_digest text NOT NULL CHECK (arguments_digest ~ '^[0-9a-f]{64}$'),
  release_id uuid NOT NULL,
  pointer_fence bigint NOT NULL CHECK (pointer_fence >= 0),
  decider_permission_id text NOT NULL CHECK (decider_permission_id ~ '^[a-z][a-z0-9_.:-]{0,190}$'),
  decider_resource_id text NOT NULL CHECK (decider_resource_id ~ '^[a-z][a-z0-9_.:-]{0,190}$'),
  requester_may_decide boolean NOT NULL,
  image_digest text NOT NULL CHECK (image_digest ~ '^[0-9a-f]{64}$'),
  requested_by uuid NOT NULL,
  requested_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  status text NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING', 'APPROVED', 'DECLINED', 'CONSUMED')),
  decided_by uuid,
  decided_at timestamptz,
  decision_reason text CHECK (length(decision_reason) BETWEEN 1 AND 2000),
  consumed_at timestamptz,
  -- X15: the transaction that consumed it, so the single state writer can ask
  -- whether THIS transaction consumed a decision for the move it writes.
  consumed_xact xid8,
  PRIMARY KEY (tenant_id, environment_id, approval_id),
  FOREIGN KEY (tenant_id, environment_id, release_id)
    REFERENCES platform.tenant_releases (tenant_id, environment_id, release_id),
  CHECK ((decided_by IS NULL) = (decided_at IS NULL)
    AND (status = 'PENDING') = (decided_by IS NULL)
    AND (status = 'CONSUMED') = (consumed_at IS NOT NULL)
    AND (status = 'CONSUMED') = (consumed_xact IS NOT NULL)),
  CHECK ((approval_kind = 'move') = (transition_id IS NOT NULL)),
  CHECK ((staged_input IS NULL OR jsonb_typeof(staged_input) = 'object')
    AND (approval_kind <> 'change' OR staged_input IS NOT NULL)
    AND (approval_kind = 'change') = (target_type IS NOT NULL)
    AND (approval_kind = 'change') = (target_id IS NOT NULL)
    AND (approval_kind = 'change') = (target_digest IS NOT NULL)),
  -- Self-approval is refused in storage too, not only in the function (X8).
  CHECK (requester_may_decide OR decided_by IS DISTINCT FROM requested_by)
);
-- One live request per move of one revision image.
CREATE UNIQUE INDEX record_move_approvals_live_move
  ON platform.record_move_approvals
     (tenant_id, environment_id, record_type, legal_entity_id, record_id, operation_id, image_digest, arguments_digest, release_id, pointer_fence) NULLS NOT DISTINCT
  WHERE approval_kind = 'move' AND status IN ('PENDING', 'APPROVED');
-- X6: one pending proposed change per record (header).
CREATE UNIQUE INDEX record_move_approvals_pending_change
  ON platform.record_move_approvals (tenant_id, environment_id, record_type, legal_entity_id, record_id) NULLS NOT DISTINCT
  WHERE approval_kind = 'change' AND status = 'PENDING';
ALTER TABLE platform.record_move_approvals ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.record_move_approvals FORCE ROW LEVEL SECURITY;
REVOKE ALL ON platform.record_move_approvals FROM PUBLIC;

-- X6: what was requested never changes; only the decision columns move, and
-- only forward (PENDING -> APPROVED | DECLINED | CONSUMED, APPROVED -> CONSUMED,
-- or APPROVED -> APPROVED by a replacement decider).
CREATE FUNCTION north_star_internal.record_move_approvals_immutable()
RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'a move approval is never deleted' USING ERRCODE = '55000'; END IF;
  IF (OLD.tenant_id, OLD.environment_id, OLD.approval_id, OLD.approval_kind, OLD.record_type,
      OLD.record_id, OLD.legal_entity_id, OLD.operation_id, OLD.transition_id, OLD.target_type,
      OLD.target_id, OLD.target_digest, OLD.staged_input, OLD.arguments_digest, OLD.release_id,
      OLD.pointer_fence, OLD.decider_permission_id, OLD.decider_resource_id,
      OLD.requester_may_decide, OLD.image_digest, OLD.requested_by, OLD.requested_at)
     IS DISTINCT FROM
     (NEW.tenant_id, NEW.environment_id, NEW.approval_id, NEW.approval_kind, NEW.record_type,
      NEW.record_id, NEW.legal_entity_id, NEW.operation_id, NEW.transition_id, NEW.target_type,
      NEW.target_id, NEW.target_digest, NEW.staged_input, NEW.arguments_digest, NEW.release_id,
      NEW.pointer_fence, NEW.decider_permission_id, NEW.decider_resource_id,
      NEW.requester_may_decide, NEW.image_digest, NEW.requested_by, NEW.requested_at) THEN
    RAISE EXCEPTION 'a requested approval is immutable' USING ERRCODE = '55000'; END IF;
  IF NOT ((OLD.status = 'PENDING' AND NEW.status IN ('APPROVED', 'DECLINED', 'CONSUMED'))
       OR (OLD.status = 'APPROVED' AND NEW.status IN ('APPROVED', 'CONSUMED'))) THEN
    RAISE EXCEPTION 'a move approval decision only moves forward' USING ERRCODE = '55000'; END IF;
  RETURN NEW; END $$;
CREATE TRIGGER record_move_approvals_immutable
  BEFORE UPDATE OR DELETE ON platform.record_move_approvals
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.record_move_approvals_immutable();
REVOKE ALL ON FUNCTION north_star_internal.record_move_approvals_immutable() FROM PUBLIC;

-- X3: the effective policy rule for ANY principal (see the header). Not
-- granted: only the definers below call it.
CREATE FUNCTION north_star_internal.move_approval_holds(
  p_principal uuid, p_permission text, p_resource text, p_company uuid, p_excluded text[]
) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT p_principal IS NOT NULL AND EXISTS (
    SELECT FROM platform.current_policy_memberships m
    JOIN platform.current_policy_roles r USING (tenant_id, environment_id, role_id)
    JOIN platform.current_policy_permission_grants g USING (tenant_id, environment_id, role_id)
    WHERE (m.tenant_id, m.environment_id, m.principal_id) = (
            north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(),
            p_principal)
      AND m.revoked_at IS NULL AND r.revoked_at IS NULL AND g.revoked_at IS NULL
      AND g.permission_id = p_permission AND g.resource_id = p_resource
      AND (m.legal_entity_id IS NULL OR m.legal_entity_id = p_company)
      AND (p_excluded IS NULL OR (r.role_key IS NOT NULL AND NOT r.role_key = ANY (p_excluded))))
$$;
REVOKE ALL ON FUNCTION north_star_internal.move_approval_holds(uuid, text, text, uuid, text[]) FROM PUBLIC;

-- X3: hold the trusted scope's policy epoch FOR SHARE to this transaction's
-- commit, so authority read after it cannot be revoked under it.
CREATE FUNCTION north_star_internal.move_approval_hold_policy()
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE held text; BEGIN
  IF north_star_internal.trusted_tenant_id() IS NULL
     OR nullif(current_setting('north_star.principal_id', true), '') IS NULL THEN
    RAISE EXCEPTION 'move approval outside a trusted request' USING ERRCODE = '42501'; END IF;
  SELECT e.policy_version::text INTO held FROM platform.current_policy_epochs AS e
   WHERE (e.tenant_id, e.environment_id) =
         (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id())
   FOR SHARE;
  RETURN coalesce(held, '0'); END $$;
REVOKE ALL ON FUNCTION north_star_internal.move_approval_hold_policy() FROM PUBLIC;

-- X7: the record's attachment versions, as part of its image.
CREATE FUNCTION north_star_internal.move_approval_attachments(p_entity text, p_record uuid, p_company uuid)
RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_array(v.link_id, v.version_id, v.digest, v.field_id,
                                              v.category_id) ORDER BY v.link_id)::text, '[]')
    FROM platform.document_versions AS v
   WHERE (v.tenant_id, v.environment_id, v.entity_id, v.record_id) =
         (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(),
          p_entity, p_record)
     AND v.owner_scope = coalesce(p_company::text, 'shared')
$$;
REVOKE ALL ON FUNCTION north_star_internal.move_approval_attachments(text, uuid, uuid) FROM PUBLIC;

-- Keep the bound release active until the approval transaction commits (X2).
CREATE FUNCTION north_star_internal.move_approval_release_is_active(p_release uuid, p_fence bigint)
RETURNS boolean
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT FROM platform.active_release_pointers AS p
    WHERE (p.tenant_id, p.environment_id, p.release_id, p.fence) =
          (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(),
           p_release, p_fence)
    FOR SHARE)
$$;
REVOKE ALL ON FUNCTION north_star_internal.move_approval_release_is_active(uuid, bigint) FROM PUBLIC;

-- X3: authorize the caller BEFORE any other answer about the record, so a
-- foreign record and a missing one answer alike (the caller then says
-- "not found" for both). It reads only the caller's own authority.
CREATE FUNCTION north_star_internal.move_approval_caller_holds(
  p_permission text, p_resource text, p_company uuid, p_excluded text[]
) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  PERFORM north_star_internal.move_approval_hold_policy();
  RETURN north_star_internal.move_approval_holds(
    nullif(current_setting('north_star.principal_id', true), '')::uuid,
    p_permission, p_resource, p_company, p_excluded); END $$;
REVOKE ALL ON FUNCTION north_star_internal.move_approval_caller_holds(text, text, uuid, text[]) FROM PUBLIC;

-- Submit a move or a change. The caller holds the header lock and computed
-- the images from stored rows. The requester must hold the requested
-- operation's own permission in the record's company under the effective rule
-- (42501 otherwise, which the caller answers as an unknown record). A second
-- live request of the same move image, or a second pending change on the same
-- record, returns NULL.
CREATE FUNCTION north_star_internal.move_approval_request(
  p_kind text, p_record_type text, p_record uuid, p_legal_entity uuid, p_operation text,
  p_transition text, p_target_type text, p_target uuid, p_target_digest text,
  p_staged_input jsonb, p_arguments_digest text, p_release uuid, p_fence bigint,
  p_permission text, p_resource text, p_requester_may_decide boolean, p_digest text,
  p_requester_permission text, p_requester_resource text, p_requester_excluded text[]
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
     decider_resource_id, requester_may_decide, image_digest, requested_by)
  VALUES (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(),
          created, p_kind, p_record_type, p_record, p_legal_entity, p_operation, p_transition,
          p_target_type, p_target, p_target_digest, p_staged_input, p_arguments_digest,
          p_release, p_fence, p_permission, p_resource, p_requester_may_decide, p_digest, principal)
  ON CONFLICT DO NOTHING;
  IF NOT FOUND THEN RETURN NULL; END IF;
  RETURN created; END $$;
REVOKE ALL ON FUNCTION north_star_internal.move_approval_request(text, text, uuid, uuid, text, text, text, uuid, text, jsonb, text, uuid, bigint, text, text, boolean, text, text, text, text[]) FROM PUBLIC;

-- Decide a move, or decline a change. Outcomes: 'decided', 'notDecidable'
-- (unknown id, another record or company, or no effective grant in the
-- record's company: one answer, no existence oracle; authority is checked
-- before anything else is said), 'selfRefused', 'alreadyDecided', 'stale' (the
-- record, the reviewed operation or arguments, or the release changed since
-- the request). A stale request can still be DECLINED, which clears it. An
-- APPROVED request whose decider no longer holds the grant may be decided
-- again by one who does (a replacement decision; the record is not edited).
CREATE FUNCTION north_star_internal.move_approval_decide(
  p_approval uuid, p_record_type text, p_record uuid, p_legal_entity uuid, p_operation text,
  p_arguments_digest text, p_release uuid, p_fence bigint, p_decision text, p_digest text,
  p_reason text, p_decider_excluded text[]
) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  principal uuid := nullif(current_setting('north_star.principal_id', true), '')::uuid;
  target platform.record_move_approvals%ROWTYPE; BEGIN
  IF p_decision IS NULL OR p_decision NOT IN ('APPROVED', 'DECLINED') THEN
    RAISE EXCEPTION 'move approval decision is APPROVED or DECLINED'; END IF;
  PERFORM north_star_internal.move_approval_hold_policy();
  SELECT * INTO target FROM platform.record_move_approvals AS a
   WHERE (a.tenant_id, a.environment_id, a.approval_id) =
         (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), p_approval)
     AND a.record_type = p_record_type AND a.record_id = p_record
     AND a.legal_entity_id IS NOT DISTINCT FROM p_legal_entity
   FOR UPDATE;
  IF NOT FOUND OR NOT north_star_internal.move_approval_holds(
       principal, target.decider_permission_id, target.decider_resource_id,
       target.legal_entity_id, p_decider_excluded) THEN
    RETURN 'notDecidable'; END IF;
  IF NOT target.requester_may_decide AND target.requested_by = principal THEN
    RETURN 'selfRefused'; END IF;
  IF target.status = 'APPROVED' AND (p_decision = 'DECLINED' OR north_star_internal.move_approval_holds(
       target.decided_by, target.decider_permission_id, target.decider_resource_id,
       target.legal_entity_id, p_decider_excluded)) THEN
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
         decision_reason = p_reason
   WHERE (a.tenant_id, a.environment_id, a.approval_id) =
         (target.tenant_id, target.environment_id, target.approval_id)
     AND a.legal_entity_id IS NOT DISTINCT FROM p_legal_entity;
  RETURN 'decided'; END $$;
REVOKE ALL ON FUNCTION north_star_internal.move_approval_decide(uuid, text, uuid, uuid, text, text, uuid, bigint, text, text, text, text[]) FROM PUBLIC;

-- Apply a proposed change: called by the generic writer inside the staged
-- operation's own transaction, after the target row and the header are locked
-- and both images recomputed. Outcomes as decide; on 'decided' the request is
-- CONSUMED in this transaction, so the change and its decision commit or roll
-- back together.
CREATE FUNCTION north_star_internal.move_approval_apply_change(
  p_approval uuid, p_record_type text, p_record uuid, p_legal_entity uuid, p_operation text,
  p_target_type text, p_target uuid, p_arguments_digest text, p_release uuid, p_fence bigint,
  p_digest text, p_target_digest text, p_reason text, p_decider_excluded text[]
) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  principal uuid := nullif(current_setting('north_star.principal_id', true), '')::uuid;
  target platform.record_move_approvals%ROWTYPE; BEGIN
  PERFORM north_star_internal.move_approval_hold_policy();
  SELECT * INTO target FROM platform.record_move_approvals AS a
   WHERE (a.tenant_id, a.environment_id, a.approval_id) =
         (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), p_approval)
     AND a.approval_kind = 'change'
     AND a.record_type = p_record_type AND a.record_id = p_record
     AND a.legal_entity_id IS NOT DISTINCT FROM p_legal_entity
   FOR UPDATE;
  IF NOT FOUND OR NOT north_star_internal.move_approval_holds(
       principal, target.decider_permission_id, target.decider_resource_id,
       target.legal_entity_id, p_decider_excluded) THEN
    RETURN 'notDecidable'; END IF;
  IF NOT target.requester_may_decide AND target.requested_by = principal THEN
    RETURN 'selfRefused'; END IF;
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
         consumed_xact = pg_current_xact_id()
   WHERE (a.tenant_id, a.environment_id, a.approval_id) =
         (target.tenant_id, target.environment_id, target.approval_id)
     AND a.legal_entity_id IS NOT DISTINCT FROM p_legal_entity;
  RETURN 'decided'; END $$;
REVOKE ALL ON FUNCTION north_star_internal.move_approval_apply_change(uuid, text, uuid, uuid, text, text, uuid, text, uuid, bigint, text, text, text, text[]) FROM PUBLIC;

-- The staged operation of one pending change, read by its approver before the
-- change is applied: NULL unless the caller may decide it (the same rule as
-- decide, so a foreign or unknown id reads alike).
CREATE FUNCTION north_star_internal.move_approval_review(
  p_approval uuid, p_record_type text, p_record uuid, p_legal_entity uuid, p_decider_excluded text[]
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
  IF NOT FOUND OR NOT north_star_internal.move_approval_holds(
       principal, target.decider_permission_id, target.decider_resource_id,
       target.legal_entity_id, p_decider_excluded) THEN
    RETURN NULL; END IF;
  RETURN jsonb_build_object('kind', target.approval_kind, 'operationId', target.operation_id, 'targetType', target.target_type,
    'targetId', target.target_id, 'company', target.legal_entity_id, 'input', target.staged_input, 'status', target.status); END $$;
REVOKE ALL ON FUNCTION north_star_internal.move_approval_review(uuid, text, uuid, uuid, text[]) FROM PUBLIC;

-- The move: consume one APPROVED decision for exactly this record, company,
-- operation, transition, reviewed arguments, release and fence, and current image, whose
-- decider STILL holds the grant in that company. One statement decides it, so
-- the company predicate is on the consuming UPDATE itself (X1). Consumed in the
-- move's own transaction: a decision moves a record once.
CREATE FUNCTION north_star_internal.move_approval_consume(
  p_record_type text, p_record uuid, p_legal_entity uuid, p_operation text,
  p_transition text, p_arguments_digest text, p_release uuid, p_fence bigint, p_digest text, p_decider_excluded text[]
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
        -- The exact binding first; the UPDATE below re-states every term.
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
     AND north_star_internal.move_approval_holds(
           a.decided_by, a.decider_permission_id, a.decider_resource_id, a.legal_entity_id,
           p_decider_excluded)
  RETURNING a.approval_id INTO chosen;
  RETURN chosen IS NOT NULL; END $$;
REVOKE ALL ON FUNCTION north_star_internal.move_approval_consume(text, uuid, uuid, text, text, text, uuid, bigint, text, text[]) FROM PUBLIC;

-- X15: the single state writer's question. Did THIS transaction consume a
-- move decision for exactly this record, company and transition? Whoever the
-- caller is (the generic writer or a capability), a move on an approved edge
-- is written only when it did; a capability never consumes one, so it is
-- refused on every approved edge.
CREATE FUNCTION north_star_internal.move_approval_consumed_here(
  p_record_type text, p_record uuid, p_legal_entity uuid, p_transition text
) RETURNS boolean
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1 FROM platform.record_move_approvals AS a
     WHERE (a.tenant_id, a.environment_id) =
           (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id())
       AND a.approval_kind = 'move' AND a.status = 'CONSUMED'
       AND a.record_type = p_record_type AND a.record_id = p_record
       AND a.legal_entity_id IS NOT DISTINCT FROM p_legal_entity
       AND a.transition_id = p_transition
       AND a.consumed_xact = pg_current_xact_id_if_assigned()) $$;
REVOKE ALL ON FUNCTION north_star_internal.move_approval_consumed_here(text, uuid, uuid, text) FROM PUBLIC;

-- The delegated amendment must see the exact decided line, revision and value
-- consumed by this same transaction. No row contents are exposed to the role.
CREATE FUNCTION north_star_internal.change_approval_consumed_here(
  p_operation text, p_header_type text, p_header uuid, p_company uuid,
  p_target_type text, p_target uuid, p_revision bigint, p_field text, p_value text
) RETURNS boolean
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1 FROM platform.record_move_approvals a
     WHERE (a.tenant_id, a.environment_id) =
           (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id())
       AND a.approval_kind = 'change' AND a.status = 'CONSUMED'
       AND (a.operation_id, a.record_type, a.record_id, a.target_type, a.target_id) =
           (p_operation, p_header_type, p_header, p_target_type, p_target)
       AND a.legal_entity_id IS NOT DISTINCT FROM p_company
       AND a.staged_input -> 'expectedRevision' = to_jsonb(p_revision)
       AND a.staged_input -> 'patch' = jsonb_build_object(p_field, p_value)
       AND a.consumed_xact = pg_current_xact_id_if_assigned()) $$;
REVOKE ALL ON FUNCTION north_star_internal.change_approval_consumed_here(text, text, uuid, uuid, text, uuid, bigint, text, text) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION
  north_star_internal.change_approval_consumed_here(text, text, uuid, uuid, text, uuid, bigint, text, text),
  north_star_internal.move_approval_consumed_here(text, uuid, uuid, text),
  north_star_internal.move_approval_attachments(text, uuid, uuid),
  north_star_internal.move_approval_caller_holds(text, text, uuid, text[]),
  north_star_internal.move_approval_request(text, text, uuid, uuid, text, text, text, uuid, text, jsonb, text, uuid, bigint, text, text, boolean, text, text, text, text[]),
  north_star_internal.move_approval_decide(uuid, text, uuid, uuid, text, text, uuid, bigint, text, text, text, text[]),
  north_star_internal.move_approval_apply_change(uuid, text, uuid, uuid, text, text, uuid, text, uuid, bigint, text, text, text, text[]),
  north_star_internal.move_approval_review(uuid, text, uuid, uuid, text[]),
  north_star_internal.move_approval_consume(text, uuid, uuid, text, text, text, uuid, bigint, text, text[])
  TO north_star_runtime, north_star_module_runtime;
