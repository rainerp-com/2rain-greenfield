-- Read only the evidence column the scoped release binds. Archived business
-- records retain their evidence and protect the same rollback boundary.
CREATE FUNCTION north_star_internal.release_holds_measured_entry(released uuid, destination text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, pg_temp SET row_security = off AS $$
DECLARE
  t uuid := north_star_internal.trusted_tenant_id();
  e uuid := north_star_internal.trusted_environment_id();
  tab text; col text; held boolean;
BEGIN
  IF t IS NULL OR e IS NULL OR nullif(current_setting('north_star.principal_id',true),'') IS NULL THEN
    RAISE EXCEPTION 'module.trustedScopeRequired';
  END IF;
  SELECT ent->>'physicalTableName', fld->>'physicalName' INTO STRICT tab,col
    FROM platform.tenant_releases r
    JOIN platform.tenant_release_projection_links projection USING (tenant_id,environment_id,release_id)
    JOIN platform.tenant_release_chunk_links chunk USING (tenant_id,environment_id,release_id,projection_instance_id)
    JOIN platform.release_artifact_blobs blob ON blob.content_hash=chunk.chunk_hash AND blob.artifact_kind='projectionChunk'
    JOIN platform.app_package_revisions rev ON rev.tenant_id=r.tenant_id AND rev.revision_id=r.app_package_revision_id
    CROSS JOIN LATERAL jsonb_array_elements(convert_from(rev.desired_state,'UTF8')::jsonb->'quantityEntries') binding
    CROSS JOIN LATERAL jsonb_array_elements(convert_from(blob.canonical_bytes,'UTF8')::jsonb->'entities') ent
    CROSS JOIN LATERAL jsonb_array_elements(ent->'columns') fld
   WHERE (r.tenant_id,r.environment_id,r.release_id)=(t,e,released)
     AND projection.projection_family_id='northstar.compiler:projection-family.storage-target'
     AND binding->>'fieldId'=destination AND ent->>'entityId'=binding->>'entityId'
     AND fld->>'canonicalFieldId'=binding->>'enteredCodeId';
  IF to_regclass(format('north_star_module.%I',tab)) IS NULL THEN RETURN false; END IF;
  EXECUTE format('SELECT EXISTS (SELECT FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2 AND %I IS NOT NULL)',tab,col)
    INTO held USING t,e;
  RETURN held;
END $$;
REVOKE ALL ON FUNCTION north_star_internal.release_holds_measured_entry(uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION north_star_internal.release_holds_measured_entry(uuid,text) TO north_star_runtime,north_star_activation_verifier;

