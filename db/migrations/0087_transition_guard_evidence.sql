-- X3 A9: a transition guard's "evidence present" reads the governed files
-- field. It is TRUE only for a PUBLISHED version (a staged upload never
-- counts) of this exact record, entity, company scope and declared field
-- slot (another record's photo never counts), uploaded (not generated), that
-- the field's compiled file policy still admits with its retained class.
-- Published versions are immutable and never deleted, so presence is
-- monotone inside the move's transaction. The move's own permission stays
-- the authority; this reads presence only, never content or signer.
CREATE FUNCTION north_star_internal.transition_guard_evidence(
  entity text, scope text, record_key uuid, field text, definition jsonb
) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (
    SELECT FROM platform.document_versions v
    JOIN platform.document_blobs b USING (tenant_id, environment_id, owner_scope, digest)
    WHERE v.tenant_id = north_star_internal.trusted_tenant_id()
      AND v.environment_id = north_star_internal.trusted_environment_id()
      AND (v.owner_scope, v.entity_id, v.record_id, v.field_id) = (scope, entity, record_key, field)
      AND v.generated_source IS NULL
      AND EXISTS (
        SELECT FROM platform.document_file_policy(definition, v.field_id, v.category_id,
          b.content_type, b.byte_length) policy
        WHERE policy IS NOT NULL
          AND (policy->>'retention') IS NOT DISTINCT FROM v.retention_class))
$$;

REVOKE ALL ON FUNCTION north_star_internal.transition_guard_evidence(text,text,uuid,text,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION north_star_internal.transition_guard_evidence(text,text,uuid,text,jsonb)
  TO north_star_module_runtime;
