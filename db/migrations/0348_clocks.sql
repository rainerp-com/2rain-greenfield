-- CLOCKS-1 (docs/execution/packets/CLOCKS-1.md): what a sum says of a clock that still runs, and a day
-- clock that goes with the clock on a job.
--
-- 1. One moment per page. The first read of a transaction that asks for it fixes the instant, every
--    later one answers with the same, so a list and its total never differ by the time between them.
CREATE FUNCTION north_star_internal.time_read_at() RETURNS timestamptz
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE at text := nullif(current_setting('north_star.reading_at',true),''); BEGIN
  IF at IS NULL THEN at := set_config('north_star.reading_at',north_star_internal.time_now()::text,true); END IF;
  RETURN at::timestamptz; END $$;
REVOKE ALL ON FUNCTION north_star_internal.time_read_at() FROM PUBLIC;

-- 2. 0312's body, asked at that moment. A clock that runs longer than the owner's own length
--    (`flagOpenAfterHours`, the mark "Open too long") may have been forgotten: it is counted apart and
--    its time is in no sum. Rights as before: only a record whose time platform.time_seconds_for_records
--    answers to this person is answered here.
DROP FUNCTION platform.time_running_for_records(uuid,text,text,uuid[],uuid[],boolean[]);
CREATE FUNCTION platform.time_running_for_records(
  r uuid, permission text, entity text, records uuid[], companies uuid[], counted boolean[]
) RETURNS TABLE(record uuid, clocks bigint, seconds numeric, forgotten bigint, after_hours integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET timezone='UTC' AS $$
  WITH n AS MATERIALIZED (SELECT north_star_internal.time_read_at() AS at,
      (north_star_internal.booking_projection(north_star_internal.trusted_tenant_id(),
        north_star_internal.trusted_environment_id(), r, 'storageTargetPayload')
        #>>'{timeClockRules,flagOpenAfterHours}')::integer AS after_hours),
  runs AS (
    SELECT h.record_id, n.after_hours, greatest(0, floor(extract(epoch FROM n.at - v.started_at)))::numeric AS seconds
      FROM platform.time_seconds_for_records(r, permission, entity, records, companies, counted) shown
      JOIN (SELECT DISTINCT a.record_id, a.company_id
              FROM unnest(records, companies, counted) AS a(record_id, company_id, counted)
             WHERE a.counted) asked ON asked.record_id = shown.record
      CROSS JOIN n
      JOIN platform.time_entry_heads h
        ON (h.tenant_id, h.environment_id, h.entity_id, h.record_id, h.company_id) =
           (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(),
            entity, asked.record_id, asked.company_id)
       AND h.state = 'open'
      JOIN platform.time_entry_revisions v
        ON (v.tenant_id, v.environment_id, v.entry_id, v.revision) =
           (h.tenant_id, h.environment_id, h.entry_id, h.revision))
  SELECT runs.record_id, count(*),
         coalesce(sum(runs.seconds) FILTER (WHERE runs.seconds <= runs.after_hours * 3600), 0)::numeric,
         count(*) FILTER (WHERE runs.seconds > runs.after_hours * 3600), max(runs.after_hours)
    FROM runs GROUP BY runs.record_id $$;
REVOKE ALL ON FUNCTION platform.time_running_for_records(uuid,text,text,uuid[],uuid[],boolean[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.time_running_for_records(uuid,text,text,uuid[],uuid[],boolean[]) TO north_star_runtime;
