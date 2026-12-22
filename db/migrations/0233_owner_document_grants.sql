-- DOC-GRANTS-1 (design RENTAL-JOURNEY-1 P1, ruling O1 (a)): the owner seat also
-- holds the platform's document and signing rights. Those permissions are not
-- entries of the design's own `permissions`, so 0192's seat never named them
-- and no installed company could open, generate or send a document.
--
-- The rights, for the design given (mirrors releasePolicyBindings in
-- serving-gateways.ts; a PostgreSQL test pins the two together):
--   always: view, download, upload and void-signature on attachments, and
--           document_attach_<type> for each active record type;
--   only when the design has a customer link: issue and enroll contacts, and
--           customer_disclose_<field> for the company name and exactly the
--           fields those links disclose.
CREATE FUNCTION north_star_internal.staff_owner_document_grants(definition jsonb)
RETURNS jsonb LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  WITH links AS (
    SELECT link FROM jsonb_array_elements(coalesce(definition->'customerLinks','[]')) link
  ), granted(permission,resource) AS (
    SELECT 'northstar.documents:permission.'||action,'northstar.documents:resource.attachments'
      FROM unnest(ARRAY['view','download','upload','void-signature']) action
    UNION
    SELECT replace(entity->>'entityId',':entity.',':permission.document_attach_'),entity->>'entityId'
      FROM jsonb_array_elements(coalesce(definition->'entities','[]')) entity
     WHERE entity->>'lifecycle'='active'
    UNION
    SELECT 'northstar.contacts:permission.'||action,'northstar.contacts:resource.links'
      FROM unnest(ARRAY['issue','enroll']) action WHERE EXISTS (SELECT FROM links)
    UNION
    SELECT replace(field,':field.',':permission.customer_disclose_'),field
      FROM (SELECT 'northstar.app:field.legal_entity_name' WHERE EXISTS (SELECT FROM links)
            UNION
            SELECT disclosed FROM links
             CROSS JOIN LATERAL jsonb_array_elements_text(coalesce(link #> '{purpose,disclosedFieldIds}','[]')) disclosed
           ) AS shown(field)
  )
  SELECT jsonb_agg(jsonb_build_array(permission,resource) ORDER BY permission COLLATE "C",resource COLLATE "C")
    FROM granted
$$;
REVOKE ALL ON FUNCTION north_star_internal.staff_owner_document_grants(jsonb) FROM PUBLIC;

-- 0192's sync, unchanged but for the document grants. Still add-only (a revoked
-- row stays revoked), still role_key 'staff-owner' of this tenant and
-- environment only, still executable by nobody but the schema's owner.
CREATE OR REPLACE FUNCTION north_star_internal.staff_owner_seat_sync(t uuid,e uuid)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE added integer; BEGIN
  INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
    SELECT r.tenant_id,r.environment_id,r.role_id,pair->>0,pair->>1
      FROM platform.current_policy_roles r
      CROSS JOIN north_star_internal.staff_verified_app(t,e) app
      CROSS JOIN LATERAL jsonb_array_elements(
        coalesce(north_star_internal.staff_selected_grants(app.definition,
          (SELECT coalesce(jsonb_agg(permission->>'permissionId'),'[]'::jsonb)
             FROM jsonb_array_elements(coalesce(app.definition->'permissions','[]')) permission
            WHERE permission->>'lifecycle'='active'),false),'[]')
        || '[["northstar.runtime:permission.customize_author","northstar.runtime:customization.application"],
             ["northstar.ledger:permission.books_configure","northstar.ledger:capability.books"]]'::jsonb
        || north_star_internal.staff_owner_document_grants(app.definition)) pair
     WHERE (r.tenant_id,r.environment_id)=(t,e) AND r.role_key='staff-owner' AND r.revoked_at IS NULL
    ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS added = ROW_COUNT;
  RETURN added; END $$;
