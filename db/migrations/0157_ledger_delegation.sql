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
