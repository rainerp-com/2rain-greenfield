-- Resolve the creation day and its declared offsets in one authorized calendar read.
-- A UTC control needs an actual instant on its default day, including across DST.
CREATE FUNCTION north_star_internal.module_civil_days(company uuid, entered timestamptz, offsets integer[])
RETURNS TABLE (day_offset integer, day date, starts_at timestamptz)
LANGUAGE sql STABLE STRICT SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT n, d, d::timestamp AT TIME ZONE v.time_zone
    FROM north_star_internal.business_calendar_at(north_star_internal.trusted_tenant_id(),
      north_star_internal.trusted_environment_id(), company, entered) v
    CROSS JOIN unnest(offsets) n
    CROSS JOIN LATERAL (SELECT (entered AT TIME ZONE v.time_zone)::date + n AS d) days
    WHERE EXISTS (SELECT FROM platform.business_calendar_read(company))
$$;
REVOKE ALL ON FUNCTION north_star_internal.module_civil_days(uuid, timestamptz, integer[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION north_star_internal.module_civil_days(uuid, timestamptz, integer[]) TO north_star_module_runtime;

CREATE OR REPLACE FUNCTION north_star_internal.module_civil_date(company uuid, entered timestamptz)
RETURNS date LANGUAGE sql STABLE STRICT SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT day FROM north_star_internal.module_civil_days(company, entered, ARRAY[0])
$$;
