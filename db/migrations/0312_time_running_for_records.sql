-- SMALL-GAPS-271 (docs/execution/packets/SMALL-GAPS-271.md): a total of clocked hours adds the entries
-- that have ended. This says beside it how much is still running: for each record asked about, how many
-- clocks are open on it and their seconds until now.
--
-- It decides no right of its own: only a record whose time platform.time_seconds_for_records answers
-- to this person is answered here, so the two can never disagree about who may see what. It reads the
-- same rows by the same keys and writes nothing. The clock is the one that writes the entries.
CREATE FUNCTION platform.time_running_for_records(
  r uuid, permission text, entity text, records uuid[], companies uuid[], counted boolean[]
) RETURNS TABLE(record uuid, clocks bigint, seconds numeric)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET timezone='UTC' AS $$
  SELECT h.record_id, count(*),
         sum(greatest(0, floor(extract(epoch FROM n.at - v.started_at))))::numeric
    FROM platform.time_seconds_for_records(r, permission, entity, records, companies, counted) shown
    JOIN (SELECT DISTINCT a.record_id, a.company_id
            FROM unnest(records, companies, counted) AS a(record_id, company_id, counted)
           WHERE a.counted) asked ON asked.record_id = shown.record
    CROSS JOIN (SELECT north_star_internal.time_now() AS at) n
    JOIN platform.time_entry_heads h
      ON (h.tenant_id, h.environment_id, h.entity_id, h.record_id, h.company_id) =
         (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(),
          entity, asked.record_id, asked.company_id)
     AND h.state = 'open'
    JOIN platform.time_entry_revisions v
      ON (v.tenant_id, v.environment_id, v.entry_id, v.revision) =
         (h.tenant_id, h.environment_id, h.entry_id, h.revision)
   GROUP BY h.record_id $$;
REVOKE ALL ON FUNCTION platform.time_running_for_records(uuid,text,text,uuid[],uuid[],boolean[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.time_running_for_records(uuid,text,text,uuid[],uuid[],boolean[]) TO north_star_runtime;
