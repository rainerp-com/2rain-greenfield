-- HISTORY-1: the changes on a record's page.
--
-- 1. The change documents of one record are asked for by the record each time its page opens; until
--    now only the merges among them had an index.
-- 2. The names of the people who made some of those changes. It answers only for changes of a record
--    type whose own read right the asking person holds (in the company named, or in any company for a
--    record that belongs to none), and only with a name: no address, no sign-in, no role.
-- No table, role, permission or table grant. One EXECUTE grant, for the reading login.

CREATE INDEX trust_change_documents_record ON platform.trust_business_change_documents
  (tenant_id,environment_id,record_type,record_id,recorded_at DESC);

CREATE FUNCTION platform.record_change_people(permission text,entity text,company uuid,documents uuid[])
RETURNS TABLE (principal_id uuid,name text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  p uuid := nullif(current_setting('north_star.principal_id',true),'')::uuid; BEGIN
  IF p IS NULL OR permission IS NULL OR NOT EXISTS (SELECT FROM platform.current_policy_memberships m
    JOIN platform.current_policy_roles ro USING (tenant_id,environment_id,role_id)
    JOIN platform.current_policy_permission_grants g USING (tenant_id,environment_id,role_id)
    WHERE (m.tenant_id,m.environment_id,m.principal_id)=(t,e,p)
      AND m.revoked_at IS NULL AND ro.revoked_at IS NULL AND g.revoked_at IS NULL
      AND (company IS NULL OR m.legal_entity_id IS NULL OR m.legal_entity_id=company)
      AND (g.permission_id,g.resource_id)=(permission,entity))
  THEN RETURN; END IF;
  RETURN QUERY SELECT DISTINCT a.principal_id,a.display_name::text
    FROM platform.trust_business_change_documents d
    JOIN platform.staff_accounts a ON (a.tenant_id,a.environment_id)=(d.tenant_id,d.environment_id)
      AND a.principal_id IN (d.initiating_human_id,d.execution_principal_id)
    WHERE (d.tenant_id,d.environment_id)=(t,e) AND d.change_document_id=ANY(documents)
      AND d.record_type IN (entity,replace(entity,':entity.',':record.'));
END $$;
REVOKE ALL ON FUNCTION platform.record_change_people(text,text,uuid,uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.record_change_people(text,text,uuid,uuid[]) TO north_star_runtime;
