-- HISTORY-1: the changes on a record's page.
--
-- 1. The order in which changes were stored. `recorded_at` comes from two clocks (the database's for an
--    edit, the application's, cut to milliseconds, for a stock posting), so two close changes of one
--    record could change places. A document is written while its record is locked, so this number says
--    which came first; the database gives it, and no writer can name one. Documents stored before this
--    column are numbered in the order they lie on disk. That is mostly, not always, the order they were
--    stored in, so two old changes of one record can change places. No customer has a database yet, and
--    in a new one the table is empty here. The changes of a record are found by the index 0097 made on
--    (record type, record, revision).
-- 2. Who made some of those changes, and what a stock posting of a booked unit was: the unit went out,
--    came back, or had its times corrected. It answers only for changes of a record type whose own read
--    right the asking person holds (in the company named, or in any company for a record that belongs to
--    none). A colleague is named: no address, no sign-in, no role. Somebody the asking person shares no
--    company with is not: only the company they work for is told. A person works in the companies their
--    roles name; a role in every company says that only for the owner, or where no role names a company
--    (a record every company shares can be read through such a role alone).
-- No table, role, permission or table grant. One EXECUTE grant, for the reading login.

ALTER TABLE platform.trust_business_change_documents
  ADD COLUMN stored_order bigint GENERATED ALWAYS AS IDENTITY;

CREATE FUNCTION platform.record_change_people(permission text,entity text,company uuid,documents uuid[])
RETURNS TABLE (document_id uuid,principal_id uuid,name text,works_for uuid,unit_step text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  p uuid := nullif(current_setting('north_star.principal_id',true),'')::uuid; everywhere boolean; BEGIN
  IF p IS NULL OR permission IS NULL OR NOT EXISTS (SELECT FROM platform.current_policy_memberships m
    JOIN platform.current_policy_roles ro USING (tenant_id,environment_id,role_id)
    JOIN platform.current_policy_permission_grants g USING (tenant_id,environment_id,role_id)
    WHERE (m.tenant_id,m.environment_id,m.principal_id)=(t,e,p)
      AND m.revoked_at IS NULL AND ro.revoked_at IS NULL AND g.revoked_at IS NULL
      AND (company IS NULL OR m.legal_entity_id IS NULL OR m.legal_entity_id=company)
      AND (g.permission_id,g.resource_id)=(permission,entity))
  THEN RETURN; END IF;
  SELECT coalesce(bool_or(m.legal_entity_id IS NULL AND ro.role_key='staff-owner')
      OR NOT bool_or(m.legal_entity_id IS NOT NULL),false) INTO everywhere
    FROM platform.current_policy_memberships m JOIN platform.current_policy_roles ro USING (tenant_id,environment_id,role_id)
    WHERE (m.tenant_id,m.environment_id,m.principal_id)=(t,e,p) AND m.revoked_at IS NULL AND ro.revoked_at IS NULL;
  RETURN QUERY SELECT d.change_document_id,a.principal_id,CASE WHEN together.shared THEN a.display_name::text END,
      CASE WHEN NOT together.shared THEN (SELECT w.legal_entity_id FROM platform.current_policy_memberships w
        WHERE (w.tenant_id,w.environment_id,w.principal_id)=(t,e,a.principal_id)
        AND w.legal_entity_id IS NOT NULL
        ORDER BY w.revoked_at IS NOT NULL,w.granted_at,w.legal_entity_id LIMIT 1) END,
      (SELECT CASE WHEN s.reviewed->'custody' ? 'corrects' THEN 'corrected' ELSE s.reviewed#>>'{custody,phase}' END
         FROM platform.inventory_document_grants s WHERE s.invocation_id=d.invocation_id AND s.reviewed ? 'custody')
    FROM platform.trust_business_change_documents d
    LEFT JOIN platform.staff_accounts a ON (a.tenant_id,a.environment_id)=(d.tenant_id,d.environment_id)
      AND a.principal_id IN (d.initiating_human_id,d.execution_principal_id)
    -- A role that has ended still counts for the person who made the change: a colleague who left keeps
    -- the name.
    CROSS JOIN LATERAL (SELECT everywhere OR a.principal_id=p
      OR coalesce(bool_or(theirs.legal_entity_id IS NULL AND ro.role_key='staff-owner')
        OR NOT bool_or(theirs.legal_entity_id IS NOT NULL)
        OR bool_or(EXISTS (SELECT FROM platform.current_policy_memberships mine
          WHERE (mine.tenant_id,mine.environment_id,mine.principal_id,mine.legal_entity_id)=(t,e,p,theirs.legal_entity_id)
            AND mine.revoked_at IS NULL)),false) AS shared
      FROM platform.current_policy_memberships theirs JOIN platform.current_policy_roles ro USING (tenant_id,environment_id,role_id)
      WHERE (theirs.tenant_id,theirs.environment_id,theirs.principal_id)=(t,e,a.principal_id)) together
    WHERE (d.tenant_id,d.environment_id)=(t,e) AND d.change_document_id=ANY(documents)
      -- The posting service names a built-in document by the capability that posted it.
      AND (d.record_type=entity OR split_part(d.record_type,':record.',2) IN (split_part(entity,':entity.',2),
        CASE WHEN entity LIKE '%:entity.inventory\_transaction' THEN 'adjustment' END,
        CASE WHEN entity LIKE '%:entity.inventory\_transaction' THEN 'transfer' END)); END $$;
REVOKE ALL ON FUNCTION platform.record_change_people(text,text,uuid,uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.record_change_people(text,text,uuid,uuid[]) TO north_star_runtime;
