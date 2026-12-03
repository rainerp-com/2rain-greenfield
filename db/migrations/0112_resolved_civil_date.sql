-- Convert a supplied instant in the owning company's historical calendar zone.
-- The existing calendar read admits the trusted principal for this company.
CREATE FUNCTION north_star_internal.module_civil_date(company uuid, entered timestamptz)
RETURNS date LANGUAGE sql STABLE STRICT SECURITY DEFINER
SET search_path = pg_catalog, pg_temp AS $$
  SELECT (entered AT TIME ZONE v.time_zone)::date
    FROM north_star_internal.business_calendar_at(north_star_internal.trusted_tenant_id(),
      north_star_internal.trusted_environment_id(), company, entered) v
    WHERE EXISTS (SELECT FROM platform.business_calendar_read(company))
$$;
REVOKE ALL ON FUNCTION north_star_internal.module_civil_date(uuid, timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION north_star_internal.module_civil_date(uuid, timestamptz) TO north_star_module_runtime;
