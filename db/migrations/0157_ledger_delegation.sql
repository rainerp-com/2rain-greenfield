-- A confirmation identifies the person who agreed to an action. The ledger
-- still requires that person's own engine grant for the same company, even
-- when the application permission and the employee's grant both allow it.
-- Keep the check inside the ledger transaction. Existing callers take the
-- policy lock before authorizing a write, and the attribution trigger locks
-- the account and issuance again before the write can commit.
-- Preserve the private functions' ownership and ACLs from 0071 and 0074.
CREATE OR REPLACE FUNCTION north_star_internal.ledger_may(company uuid, permission text, resource text) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT company IS NOT NULL AND EXISTS (SELECT FROM platform.current_policy_memberships m
    JOIN platform.current_policy_roles r USING (tenant_id, environment_id, role_id)
    JOIN platform.current_policy_permission_grants g USING (tenant_id, environment_id, role_id)
    WHERE (m.tenant_id, m.environment_id, m.principal_id) = (north_star_internal.trusted_tenant_id(),
        north_star_internal.trusted_environment_id(), nullif(current_setting('north_star.principal_id', true), '')::uuid)
      AND m.revoked_at IS NULL AND r.revoked_at IS NULL AND g.revoked_at IS NULL
      AND (m.legal_entity_id IS NULL OR m.legal_entity_id = company)
      AND (g.permission_id, g.resource_id) = (permission, resource)
      AND (NOT platform.is_ai_employee(m.tenant_id, m.environment_id, m.principal_id)
        OR EXISTS (
          SELECT FROM platform.ai_employee_issuances i
          WHERE (i.tenant_id, i.environment_id, i.principal_id, i.company_id) =
                (m.tenant_id, m.environment_id, m.principal_id, company)
            AND i.issuance_id = nullif(current_setting('north_star.ai_issuance_id', true), '')::uuid
            AND platform.ai_employee_may_act(i.issuance_id, i.human_id, company)
            AND EXISTS (
              SELECT FROM platform.ai_employee_person_grants(i.issuance_id, permission, resource) asker
              WHERE asker.legal_entity_id IS NULL OR asker.legal_entity_id = company
            )
        )))
$$;

-- Journal reads, including the coverage read inside Close, use the same
-- intersection as other ledger grants.
CREATE OR REPLACE FUNCTION north_star_internal.ledger_may_read(company uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT north_star_internal.ledger_may(company,
    'northstar.ledger:permission.journal_read', 'northstar.ledger:capability.journal')
$$;

-- For Close and Reopen, the approved record is the company itself. Pin
-- the issuance when 0074 consumes the grant, before checking permissions.
-- A second open session of the same employee cannot supply another person's
-- grants. A deferred receipt must match this pin even if the request context
-- has already been cleared. Human and historical grants retain a null pin.
ALTER TABLE platform.ledger_approval_grants ADD COLUMN consuming_issuance_id uuid;

CREATE OR REPLACE FUNCTION north_star_internal.ledger_grant_immutable() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF TG_OP <> 'UPDATE' THEN RAISE EXCEPTION 'ledger.grantImmutable'; END IF;
  IF OLD.consumed_at IS NOT NULL OR NEW.consumed_at IS NULL
     OR (to_jsonb(NEW) - 'consumed_at' - 'invocation_id') <> (to_jsonb(OLD) - 'consumed_at' - 'invocation_id') THEN
    RAISE EXCEPTION 'ledger.grantImmutable'; END IF;
  IF NEW.capability_id IN ('northstar.ledger:capability.ledger_books_close', 'northstar.ledger:capability.ledger_books_reopen')
     AND platform.is_ai_employee(NEW.tenant_id, NEW.environment_id, NEW.principal_id) THEN
    NEW.consuming_issuance_id := nullif(current_setting('north_star.ai_issuance_id', true), '')::uuid;
    IF NOT platform.ai_employee_may_act(NEW.consuming_issuance_id, NEW.human_id, (NEW.input->>'recordId')::uuid)
      THEN RAISE EXCEPTION 'ledger.approvalDelegation'; END IF; END IF;
  RETURN NEW; END $$;

CREATE OR REPLACE FUNCTION north_star_internal.ledger_grant_receipt() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF NEW.invocation_id IS NOT NULL AND NOT EXISTS (SELECT FROM platform.trust_action_invocations i
      JOIN platform.trust_business_change_documents d
        ON (d.tenant_id, d.environment_id, d.change_document_id, d.invocation_id) =
           (i.tenant_id, i.environment_id, i.change_document_id, i.invocation_id)
      WHERE (i.tenant_id, i.environment_id, i.invocation_id) = (NEW.tenant_id, NEW.environment_id, NEW.invocation_id)
        AND i.action_id = NEW.operation_id
        AND i.execution_principal_id = NEW.principal_id
        AND i.release_id = NEW.release_id AND i.outcome = 'SUCCEEDED'
        AND i.channel = NEW.channel
        AND (NEW.consuming_issuance_id IS NULL OR i.delegation_id = NEW.consuming_issuance_id)
        AND NEW.human_id = coalesce(i.approving_human_id,
              CASE WHEN i.execution_principal_kind = 'HUMAN' THEN i.execution_principal_id END)
        AND d.record_id = NEW.input->>'recordId') THEN
    RAISE EXCEPTION 'ledger.receiptUnverified'; END IF;
  RETURN NULL; END $$;
