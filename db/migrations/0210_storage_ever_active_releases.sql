-- STORAGE-RETIRE-2 (review L6): "never live" also asks the activation history.
-- A retired generation's leftovers are accounted as inert only when its target
-- was never an active pointer. The materializer cannot read the activation
-- history (0007 revokes it), so this read-only function returns, for the
-- caller's own trusted scope only, every release the history shows was (or may
-- have been) swapped in. Same scope guards as module_storage_read_kernel_live_roots.
CREATE FUNCTION north_star_internal.module_storage_read_ever_active_releases(
  requested_tenant_id uuid,
  requested_environment_id uuid
)
RETURNS TABLE (release_id uuid)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
  SELECT history.to_release_id
    FROM platform.release_activation_history AS history
   WHERE requested_tenant_id IS NOT NULL
     AND requested_environment_id IS NOT NULL
     AND requested_tenant_id =
           nullif(current_setting('north_star.tenant_id', true), '')::uuid
     AND requested_environment_id =
           nullif(current_setting('north_star.environment_id', true), '')::uuid
     AND history.tenant_id = requested_tenant_id
     AND history.environment_id = requested_environment_id
     AND history.pointer_outcome IN (
       'SWAPPED', 'SWAPPED_THEN_SUPERSEDED', 'AMBIGUOUS'
     )
  UNION
  SELECT pointer.release_id
    FROM platform.active_release_pointers AS pointer
   WHERE requested_tenant_id IS NOT NULL
     AND requested_environment_id IS NOT NULL
     AND requested_tenant_id =
           nullif(current_setting('north_star.tenant_id', true), '')::uuid
     AND requested_environment_id =
           nullif(current_setting('north_star.environment_id', true), '')::uuid
     AND pointer.tenant_id = requested_tenant_id
     AND pointer.environment_id = requested_environment_id
     AND pointer.release_id IS NOT NULL
$$;

REVOKE ALL ON FUNCTION
  north_star_internal.module_storage_read_ever_active_releases(uuid, uuid)
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION
  north_star_internal.module_storage_read_ever_active_releases(uuid, uuid)
  TO north_star_module_materializer;
