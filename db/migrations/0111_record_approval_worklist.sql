-- The worklist authorizes each row with the decider contract of the pinned
-- operation, in the row's stored company. Only server-resolved bindings are
-- passed by the request service.
CREATE FUNCTION north_star_internal.move_approval_worklist(p_bindings jsonb)
RETURNS TABLE (
  approval_id uuid, approval_kind text, record_id uuid, company_id uuid,
  operation_id text, staged_input jsonb, requested_by uuid
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT a.approval_id, a.approval_kind, a.record_id, a.legal_entity_id,
         a.operation_id, a.staged_input, a.requested_by
    FROM platform.record_move_approvals AS a
    JOIN jsonb_to_recordset(p_bindings) AS binding(
      operation text, record_type text, permission text, resource text, excluded text[]
    ) ON (a.operation_id, a.record_type, a.decider_permission_id, a.decider_resource_id)
       = (binding.operation, binding.record_type, binding.permission, binding.resource)
   WHERE (a.tenant_id, a.environment_id) = (
           north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id())
     AND a.status = 'PENDING'
     AND north_star_internal.move_approval_holds(
           nullif(current_setting('north_star.principal_id', true), '')::uuid,
           a.decider_permission_id, a.decider_resource_id, a.legal_entity_id,
           binding.excluded
         )
   ORDER BY a.requested_at, a.approval_id
$$;
REVOKE ALL ON FUNCTION north_star_internal.move_approval_worklist(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION north_star_internal.move_approval_worklist(jsonb) TO north_star_module_runtime;
