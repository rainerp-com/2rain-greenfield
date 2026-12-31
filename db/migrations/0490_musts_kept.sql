-- CHANGE-MUST: a box or a link that records in use may lack becomes one that every record has only when no record lacks
-- it, of any company, archived ones too. The switch to the release that says so asks it on its own transaction, after
-- the live pointer is locked, with the table locked against every write, and the switch is refused with the number if
-- there is one. No login of the switch reads module tables: it is given the table and the columns of the release, and
-- answers a number for each. A step back, to a release that was live here before the live one ever was, is never refused.
-- No table, role or permission.
-- `asked`: [{"id": .., "table": .., "column": ..}]
CREATE FUNCTION north_star_internal.musts_lacking(live uuid, next uuid, asked jsonb)
RETURNS TABLE (id text, many bigint) LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
-- An owner that row security would filter errors here rather than answering "no record lacks it".
SET row_security = off SET jit = off AS $$
DECLARE
  t uuid := nullif(current_setting('north_star.tenant_id', true), '')::uuid;
  e uuid := nullif(current_setting('north_star.environment_id', true), '')::uuid; one jsonb; BEGIN
  IF t IS NULL OR e IS NULL OR nullif(current_setting('north_star.principal_id', true), '') IS NULL THEN
    RAISE EXCEPTION 'module.trustedScopeRequired'; END IF;
  IF jsonb_typeof(asked) IS DISTINCT FROM 'array' OR jsonb_array_length(asked) = 0 THEN
    RAISE EXCEPTION 'module.invalidMusts'; END IF;
  IF north_star_internal.release_goes_back(t, e, live, next) THEN RETURN; END IF;
  -- One order for all, so that two switches never wait for each other.
  FOR one IN SELECT DISTINCT jsonb_build_object('table', a->>'table') FROM jsonb_array_elements(asked) a ORDER BY 1 LOOP
    EXECUTE format('LOCK TABLE north_star_module.%I IN SHARE MODE', one->>'table'); END LOOP;
  FOR one IN SELECT value FROM jsonb_array_elements(asked) LOOP
    id := one->>'id';
    EXECUTE format('SELECT count(*) FROM north_star_module.%I x WHERE (x.tenant_id, x.environment_id) = ($1, $2)
        AND (x.%I IS NULL OR x.%2$I::text !~ ''[^[:space:]]'')', one->>'table', one->>'column') INTO many USING t, e;
    IF many > 0 THEN RETURN NEXT; END IF; END LOOP; END $$;
REVOKE ALL ON FUNCTION north_star_internal.musts_lacking(uuid, uuid, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION north_star_internal.musts_lacking(uuid, uuid, jsonb)
  TO north_star_runtime, north_star_activation_verifier;

-- What people call a box or a link in the live design, for the refusal of an engine that wrote a record without it.
CREATE FUNCTION north_star_internal.must_label(asked text) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT one->>'label' FROM platform.active_release_pointers p
    JOIN platform.tenant_releases r USING (tenant_id, environment_id, release_id)
    JOIN platform.app_package_revisions v ON (v.tenant_id, v.revision_id) = (r.tenant_id, r.app_package_revision_id)
    CROSS JOIN LATERAL jsonb_array_elements(convert_from(v.desired_state, 'UTF8')::jsonb->'fields') one
   WHERE (p.tenant_id, p.environment_id) = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id())
     AND one->>'fieldId' = asked LIMIT 1
$$;
REVOKE ALL ON FUNCTION north_star_internal.must_label(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION north_star_internal.must_label(text) TO north_star_module_runtime, north_star_runtime;
