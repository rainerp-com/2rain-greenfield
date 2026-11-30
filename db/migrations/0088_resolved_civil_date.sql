-- Capture a document's business day at the instant it was entered. Tenant and
-- environment come from the trusted transaction. Only the date leaves this function.
CREATE FUNCTION north_star_internal.module_business_date(company uuid, entered timestamptz)
RETURNS date LANGUAGE sql STABLE STRICT SECURITY DEFINER
SET search_path = pg_catalog, pg_temp AS $$
  SELECT north_star_internal.business_day(north_star_internal.trusted_tenant_id(),
    north_star_internal.trusted_environment_id(), company, entered)
$$;
REVOKE ALL ON FUNCTION north_star_internal.module_business_date(uuid, timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION north_star_internal.module_business_date(uuid, timestamptz) TO north_star_module_runtime;
