-- LABOUR-COST-1 part 1: a permission can be declared "given by name only"
-- (`byNameOnly: true` on its permissionDefinition in the authored app). Such a
-- permission is never part of a role's "all" selection, the shipped Admin
-- included. The owner seat names every active permission, so it holds it; a
-- role that names it holds it (staff_selected_grants admits a named permission
-- before it consults the explicit set). Absent means unchanged: a release with
-- no mark resolves exactly as before. The declaration is read from each
-- release's own verified definition, so it is per release.
-- One source of truth for SQL; its TypeScript reading is
-- packages/canonical-model/src/permission-by-name.ts.
CREATE FUNCTION north_star_internal.permission_by_name_only(definition jsonb)
RETURNS SETOF text LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT DISTINCT permission->>'permissionId'
    FROM jsonb_array_elements(coalesce(definition->'permissions','[]')) permission
   WHERE permission->'byNameOnly'='true'::jsonb AND permission->>'permissionId' IS NOT NULL
$$;
REVOKE ALL ON FUNCTION north_star_internal.permission_by_name_only(jsonb) FROM PUBLIC;
-- staff_selected_grants, from its latest body (0197) unchanged except that its
-- explicit set also takes the permissions given by name only.
CREATE OR REPLACE FUNCTION north_star_internal.staff_selected_grants(definition jsonb, selection jsonb, manage boolean)
RETURNS jsonb LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  WITH explicit AS (
    SELECT op #>> '{permission,targetId}' AS permission
      FROM jsonb_array_elements(coalesce(definition->'operations','[]')) op
      JOIN platform.capability_engine_grants g ON g.explicit_only AND g.binding=''
        AND g.capability_id=op #>> '{effect,capability,targetId}'
     WHERE op #>> '{effect,kind}'='registeredCapabilityEffect' AND op #>> '{permission,targetId}' IS NOT NULL
    UNION
    SELECT north_star_internal.booking_explicit_permissions(definition)
    UNION
    SELECT north_star_internal.permission_by_name_only(definition)
  ), base AS (
    SELECT * FROM (VALUES
      ('northstar.runtime:permission.semantic-query-boundary','northstar.runtime:gateway.semantic-query'),
      ('northstar.runtime:permission.semantic-operation-boundary','northstar.runtime:gateway.semantic-operation'),
      ('northstar.runtime:permission.legal-entity-read-scope','northstar.runtime:scope.legal-entity')) v(permission,resource)
    UNION
    SELECT 'northstar.runtime:permission.staff_company_manage','northstar.runtime:gateway.staff-membership' WHERE manage
    UNION
    SELECT permission->>'permissionId',permission #>> '{resource,targetId}'
      FROM jsonb_array_elements(coalesce(definition->'permissions','[]')) permission
     WHERE permission->>'lifecycle'='active'
       AND (selection ? (permission->>'permissionId') OR (selection='"all"'::jsonb
         AND permission->>'permissionId' NOT IN (SELECT permission FROM explicit)))
  ), engine AS (
    SELECT g.permission_id AS permission, g.resource_id AS resource
      FROM platform.capability_engine_grants g
     WHERE g.permission_id NOT IN (SELECT permission FROM base)
       AND (EXISTS (
         SELECT FROM jsonb_array_elements(coalesce(definition->'operations','[]')) op
          WHERE op->>'lifecycle' IS DISTINCT FROM 'retired' AND g.binding=''
            AND op #>> '{effect,kind}'='registeredCapabilityEffect'
            AND op #>> '{effect,capability,targetId}'=g.capability_id
            AND op #>> '{permission,targetId}' IN (SELECT permission FROM base))
       OR EXISTS (
         SELECT FROM jsonb_array_elements(coalesce(definition->'queries','[]')) q
          WHERE q->>'lifecycle' IS DISTINCT FROM 'retired' AND g.binding<>''
            AND q #>> '{readModel,capability,targetId}'=g.capability_id
            AND q #>> '{readModel,binding}'=g.binding
            AND q #>> '{permission,targetId}' IN (SELECT permission FROM base)))
  )
  SELECT jsonb_agg(jsonb_build_array(permission,resource) ORDER BY permission COLLATE "C",resource COLLATE "C")
    FROM (SELECT * FROM base UNION SELECT * FROM engine) AS selected(permission,resource)
$$;
