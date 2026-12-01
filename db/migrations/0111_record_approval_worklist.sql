-- The worklist authorizes each row with the decider contract of the pinned
-- operation, in the row's stored company. Only server-resolved bindings are
-- passed by the request service.
CREATE FUNCTION north_star_internal.move_approval_worklist(p_bindings jsonb, p_record uuid, p_company uuid, p_release uuid, p_fence bigint)
RETURNS TABLE (
  approval_id uuid, approval_kind text, record_id uuid, record_type text, company_id uuid,
  operation_id text, staged_input jsonb, requested_by uuid,
  approval_status text, decided_by uuid, decision_reason text, target_id uuid
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT a.approval_id, a.approval_kind, a.record_id, a.record_type, a.legal_entity_id,
         a.operation_id, a.staged_input, a.requested_by,
         a.status, a.decided_by, a.decision_reason, a.target_id
    FROM platform.record_move_approvals AS a
    JOIN jsonb_to_recordset(p_bindings) AS binding(
      operation text, record_type text, permission text, resource text, excluded text[],
      requester_permission text, requester_resource text, requester_excluded text[]
    ) ON (a.operation_id, a.record_type, a.decider_permission_id, a.decider_resource_id)
       = (binding.operation, binding.record_type, binding.permission, binding.resource)
   WHERE (a.tenant_id, a.environment_id) = (
           north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id())
     AND (CASE WHEN p_record IS NULL THEN
           (a.status = 'PENDING' OR (
             a.approval_kind = 'move' AND a.status = 'APPROVED'
             AND (a.release_id, a.pointer_fence) = (p_release, p_fence)
             AND (a.requester_may_decide OR a.requested_by IS DISTINCT FROM
                   nullif(current_setting('north_star.principal_id', true), '')::uuid)
             AND NOT north_star_internal.move_approval_holds(
               a.decided_by, a.decider_permission_id, a.decider_resource_id,
               a.legal_entity_id, binding.excluded)
           ))
         ELSE a.record_id = p_record AND a.legal_entity_id IS NOT DISTINCT FROM p_company END)
     AND (north_star_internal.move_approval_holds(
           nullif(current_setting('north_star.principal_id', true), '')::uuid,
           a.decider_permission_id, a.decider_resource_id, a.legal_entity_id,
           binding.excluded
         ) OR (
           p_record IS NOT NULL AND a.requested_by = nullif(current_setting('north_star.principal_id', true), '')::uuid
           AND north_star_internal.move_approval_holds(
             a.requested_by, binding.requester_permission, binding.requester_resource,
             a.legal_entity_id, binding.requester_excluded
           )
         ))
   ORDER BY a.requested_at, a.approval_id
$$;
REVOKE ALL ON FUNCTION north_star_internal.move_approval_worklist(jsonb, uuid, uuid, uuid, bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION north_star_internal.move_approval_worklist(jsonb, uuid, uuid, uuid, bigint) TO north_star_module_runtime;
