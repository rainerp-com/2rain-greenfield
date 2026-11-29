-- X30-APPROVAL-BLOCK (skeleton): approval as a general block on a lifecycle move.
--
-- A transition that declares `approval` moves only with a decision bound to a
-- REVISION IMAGE: the digest of the stored record row and its active line rows
-- (docs/design-notes/X30-APPROVAL-BLOCK.md, "Revision image"). Any write to the
-- record or a line changes the image, so a decision never survives an edit.
--
-- This is a sibling of platform.workflow_pending_approvals (0036), not a row in
-- it: that table's key and foreign key are a workflow run's cursor and fence,
-- and a person's move on a record has neither. The vocabulary and the decision
-- CHECK are the same.
--
-- The table has RLS forced and no policy: only the three definer functions
-- below read or write it, each scoped to the trusted tenant and environment.
-- Authority is the live current-policy grant of the declared decider
-- permission, in a membership that covers the RECORD's stored company (A2 of
-- the design note), checked when deciding and again when the move consumes it.

CREATE TABLE platform.record_move_approvals (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  approval_id uuid NOT NULL,
  record_type text NOT NULL CHECK (record_type ~ '^[a-z][a-z0-9_.:-]{0,190}$'),
  record_id uuid NOT NULL,
  company_id uuid,
  transition_id text NOT NULL CHECK (transition_id ~ '^[a-z][a-z0-9_.:-]{0,190}$'),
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
  consumed_at timestamptz,
  PRIMARY KEY (tenant_id, environment_id, approval_id),
  CHECK ((decided_by IS NULL) = (decided_at IS NULL)
    AND (status = 'PENDING') = (decided_by IS NULL)
    AND (status = 'CONSUMED') = (consumed_at IS NOT NULL)),
  -- Self-approval is refused in storage too, not only in the function.
  CHECK (requester_may_decide OR decided_by IS DISTINCT FROM requested_by)
);
-- One live request per move of one revision image.
CREATE UNIQUE INDEX record_move_approvals_live_key
  ON platform.record_move_approvals
     (tenant_id, environment_id, record_type, record_id, transition_id, image_digest)
  WHERE status IN ('PENDING', 'APPROVED');
ALTER TABLE platform.record_move_approvals ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.record_move_approvals FORCE ROW LEVEL SECURITY;
REVOKE ALL ON platform.record_move_approvals FROM PUBLIC;

-- The trusted principal holds the decider permission, live, in a membership
-- whose company scope covers the record's company (NULL membership company is
-- tenant-wide; a NULL record company is a shared record and needs tenant-wide).
CREATE FUNCTION north_star_internal.move_approval_may_decide(
  permission text, resource text, company uuid
) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT nullif(current_setting('north_star.principal_id', true), '') IS NOT NULL AND EXISTS (
    SELECT FROM platform.current_policy_memberships m
    JOIN platform.current_policy_roles r USING (tenant_id, environment_id, role_id)
    JOIN platform.current_policy_permission_grants g USING (tenant_id, environment_id, role_id)
    WHERE (m.tenant_id, m.environment_id, m.principal_id) = (
            north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(),
            nullif(current_setting('north_star.principal_id', true), '')::uuid)
      AND m.revoked_at IS NULL AND r.revoked_at IS NULL AND g.revoked_at IS NULL
      AND g.permission_id = permission AND g.resource_id = resource
      AND (m.legal_entity_id IS NULL OR m.legal_entity_id = company))
$$;
REVOKE ALL ON FUNCTION north_star_internal.move_approval_may_decide(text, text, uuid) FROM PUBLIC;

-- Submit: the caller computed the image under the record lock (header, then
-- lines in record order). The requester must hold the MOVE's own permission in
-- the record's company ('notAllowed' otherwise, as for an unknown record). A
-- second submit of the same image is refused (NULL).
CREATE FUNCTION north_star_internal.move_approval_request(
  p_record_type text, p_record uuid, p_company uuid, p_transition text,
  p_permission text, p_resource text, p_requester_may_decide boolean, p_digest text,
  p_move_permission text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  principal uuid := nullif(current_setting('north_star.principal_id', true), '')::uuid;
  created uuid := gen_random_uuid(); BEGIN
  IF principal IS NULL OR north_star_internal.trusted_tenant_id() IS NULL THEN
    RAISE EXCEPTION 'move approval request outside a trusted request'; END IF;
  IF NOT north_star_internal.move_approval_may_decide(p_move_permission, p_record_type, p_company) THEN
    RAISE EXCEPTION 'move approval request not allowed' USING ERRCODE = '42501'; END IF;
  INSERT INTO platform.record_move_approvals
    (tenant_id, environment_id, approval_id, record_type, record_id, company_id, transition_id,
     decider_permission_id, decider_resource_id, requester_may_decide, image_digest, requested_by)
  VALUES (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(),
          created, p_record_type, p_record, p_company, p_transition, p_permission, p_resource,
          p_requester_may_decide, p_digest, principal)
  ON CONFLICT DO NOTHING;
  IF NOT FOUND THEN RETURN NULL; END IF;
  RETURN created; END $$;
REVOKE ALL ON FUNCTION north_star_internal.move_approval_request(text, uuid, uuid, text, text, text, boolean, text, text) FROM PUBLIC;

-- Decide. Outcomes: 'decided', 'notDecidable' (unknown id, another tenant, or
-- no grant in the record's company: one answer, no existence oracle),
-- 'selfRefused', 'alreadyDecided', 'stale' (the record changed since submit).
CREATE FUNCTION north_star_internal.move_approval_decide(
  p_approval uuid, p_decision text, p_current_digest text
) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  principal uuid := nullif(current_setting('north_star.principal_id', true), '')::uuid;
  target platform.record_move_approvals%ROWTYPE; BEGIN
  IF p_decision IS NULL OR p_decision NOT IN ('APPROVED', 'DECLINED') THEN
    RAISE EXCEPTION 'move approval decision is APPROVED or DECLINED'; END IF;
  SELECT * INTO target FROM platform.record_move_approvals AS a
   WHERE (a.tenant_id, a.environment_id, a.approval_id) =
         (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), p_approval)
   FOR UPDATE;
  IF NOT FOUND OR principal IS NULL OR NOT north_star_internal.move_approval_may_decide(
       target.decider_permission_id, target.decider_resource_id, target.company_id) THEN
    RETURN 'notDecidable'; END IF;
  IF NOT target.requester_may_decide AND target.requested_by = principal THEN
    RETURN 'selfRefused'; END IF;
  IF target.status <> 'PENDING' THEN RETURN 'alreadyDecided'; END IF;
  IF p_current_digest IS DISTINCT FROM target.image_digest THEN RETURN 'stale'; END IF;
  UPDATE platform.record_move_approvals AS a
     SET status = p_decision, decided_by = principal, decided_at = clock_timestamp()
   WHERE (a.tenant_id, a.environment_id, a.approval_id) =
         (target.tenant_id, target.environment_id, target.approval_id);
  RETURN 'decided'; END $$;
REVOKE ALL ON FUNCTION north_star_internal.move_approval_decide(uuid, text, text) FROM PUBLIC;

-- The move: one APPROVED decision for exactly this record, company, move,
-- declared decider and current image, whose decider STILL holds the grant in
-- the record's company. It is consumed in the move's own transaction, so a
-- decision moves a record once. Returns false when there is none.
CREATE FUNCTION north_star_internal.move_approval_consume(
  p_record_type text, p_record uuid, p_company uuid, p_transition text,
  p_permission text, p_resource text, p_requester_may_decide boolean, p_digest text
) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  chosen uuid; BEGIN
  SELECT a.approval_id INTO chosen FROM platform.record_move_approvals AS a
   WHERE (a.tenant_id, a.environment_id) =
         (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id())
     AND a.record_type = p_record_type AND a.record_id = p_record
     AND a.company_id IS NOT DISTINCT FROM p_company AND a.transition_id = p_transition
     AND a.decider_permission_id = p_permission AND a.decider_resource_id = p_resource
     AND a.requester_may_decide = p_requester_may_decide
     AND a.image_digest = p_digest AND a.status = 'APPROVED'
     AND EXISTS (
       SELECT FROM platform.current_policy_memberships m
       JOIN platform.current_policy_roles r USING (tenant_id, environment_id, role_id)
       JOIN platform.current_policy_permission_grants g USING (tenant_id, environment_id, role_id)
       WHERE (m.tenant_id, m.environment_id, m.principal_id) = (a.tenant_id, a.environment_id, a.decided_by)
         AND m.revoked_at IS NULL AND r.revoked_at IS NULL AND g.revoked_at IS NULL
         AND g.permission_id = a.decider_permission_id AND g.resource_id = a.decider_resource_id
         AND (m.legal_entity_id IS NULL OR m.legal_entity_id = a.company_id))
   ORDER BY a.approval_id LIMIT 1
   FOR UPDATE OF a;
  IF chosen IS NULL THEN RETURN false; END IF;
  UPDATE platform.record_move_approvals AS a
     SET status = 'CONSUMED', consumed_at = clock_timestamp()
   WHERE (a.tenant_id, a.environment_id, a.approval_id) =
         (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), chosen);
  RETURN true; END $$;
REVOKE ALL ON FUNCTION north_star_internal.move_approval_consume(text, uuid, uuid, text, text, text, boolean, text) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION
  north_star_internal.move_approval_request(text, uuid, uuid, text, text, text, boolean, text, text),
  north_star_internal.move_approval_decide(uuid, text, text),
  north_star_internal.move_approval_consume(text, uuid, uuid, text, text, text, boolean, text)
  TO north_star_runtime, north_star_module_runtime;
