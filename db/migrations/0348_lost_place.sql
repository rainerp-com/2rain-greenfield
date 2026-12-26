-- LOST-SAYS-1: the place of a lost unit cannot change, and now the reason says so: on which day it
-- was lost, in the calendar of the booking it was lost on, as that booking's own page tells it. It
-- reads and decides nothing: `unit_place_rests` (0346) refuses as before, and only a write that was
-- refused asks. No table, role, right or grant for a person; the one EXECUTE is for the login that
-- asks why a place may not change. The use is the one `booking_unit_lost` (0347) looks at.
CREATE FUNCTION north_star_internal.unit_lost_on(of_entity text,of_unit uuid) RETURNS date
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT ((u.effective_end-interval '1 millisecond') AT TIME ZONE (f.calendar->>'zone'))::date
    FROM platform.booking_resources d
    JOIN platform.booking_use_revisions u ON u.resource_key=d.resource_key AND u.evidence_kind='use'
    JOIN platform.booking_commitments f ON (f.tenant_id,f.environment_id,f.booking_id)=(u.tenant_id,u.environment_id,u.booking_id)
     AND f.resource_key=d.resource_key
   WHERE (d.tenant_id,d.environment_id,d.entity_id,d.record_id)
         =(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),of_entity,of_unit)
     AND north_star_internal.booking_unit_lost(d.resource_key)
   ORDER BY u.effective_start DESC,u.recorded_at DESC LIMIT 1
$$;
REVOKE ALL ON FUNCTION north_star_internal.unit_lost_on(text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION north_star_internal.unit_lost_on(text,uuid) TO north_star_module_runtime;
