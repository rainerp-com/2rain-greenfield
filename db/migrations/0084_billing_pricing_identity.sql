-- Both billing_publish and billing_quote_terms verify the caller's canonical
-- pricing plan against this scoped, active release. For that comparison, omit
-- only the classifications written at Generate. The stored manifest stays whole.
CREATE OR REPLACE FUNCTION north_star_internal.billing_projection(released uuid,family text) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  WITH projection(payload) AS (
    SELECT (SELECT convert_from(b.canonical_bytes,'UTF8')::jsonb FROM platform.tenant_release_chunk_links l
    JOIN platform.tenant_release_projection_links p USING (tenant_id,environment_id,release_id,projection_instance_id)
    JOIN platform.release_artifact_blobs b ON b.content_hash=l.chunk_hash AND b.artifact_kind='projectionChunk'
    JOIN platform.active_release_pointers a USING (tenant_id,environment_id,release_id)
    WHERE (l.tenant_id,l.environment_id,l.release_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),released)
      AND p.projection_family_id='northstar.compiler:projection-family.'||family)
  )
  SELECT CASE WHEN family='surface-manifest' AND payload ? 'billingPlans' THEN
    jsonb_set(payload, '{billingPlans}', (
      SELECT coalesce(jsonb_agg(plan #- '{bindings,drafts,lines}' ORDER BY ordinal), '[]'::jsonb)
      FROM jsonb_array_elements(payload->'billingPlans') WITH ORDINALITY AS plans(plan,ordinal)
    ))
    ELSE payload END
  FROM projection
$$;
