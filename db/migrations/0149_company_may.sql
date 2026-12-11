-- ME-2a COMPANY-ACCESS-WALK (docs/design-notes/MULTI-ENTITY.md §3.1; design read
-- amendment 6): the one shared company-access predicate. The trusted principal
-- holds `permission` on `resource` through a live membership (membership, role and
-- grant all unrevoked) that is unscoped (legal_entity_id NULL = every company,
-- including companies created later) or scoped to `company`. A NULL company is
-- never permitted.
--
-- This is the GENERALIZE candidate named at 0074 (ledger_may). No existing definer
-- is re-created here. test/postgres/company-access-walk compares this predicate
-- with four of them only -- ledger_may, ledger_may_read, tax_granted and
-- document_granted -- over the four fixture principals and a revoked membership,
-- role and grant; each NULL-company difference is pinned by name. No other definer
-- (booking_company_visible, address_company_access, card_may_operate,
-- record_import_in_scope and the rest) has been compared: before one becomes a
-- wrapper, add it to that comparison. Owner-only: definers call it, nobody else.
CREATE FUNCTION north_star_internal.company_may(company uuid, permission text, resource text) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT company IS NOT NULL AND EXISTS (SELECT FROM platform.current_policy_memberships m
    JOIN platform.current_policy_roles r USING (tenant_id, environment_id, role_id)
    JOIN platform.current_policy_permission_grants g USING (tenant_id, environment_id, role_id)
    WHERE (m.tenant_id, m.environment_id, m.principal_id) = (north_star_internal.trusted_tenant_id(),
        north_star_internal.trusted_environment_id(), nullif(current_setting('north_star.principal_id', true), '')::uuid)
      AND m.revoked_at IS NULL AND r.revoked_at IS NULL AND g.revoked_at IS NULL
      AND (m.legal_entity_id IS NULL OR m.legal_entity_id = company)
      AND (g.permission_id, g.resource_id) = (permission, resource))
$$;
REVOKE ALL ON FUNCTION north_star_internal.company_may(uuid, text, text) FROM PUBLIC;
