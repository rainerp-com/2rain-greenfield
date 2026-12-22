-- TIME-TOTALS-1 (FAB-GAPS-3 §5, F4): the clocked seconds of a set of
-- records, for a total over time entries ("Actual hours") and a roll-up of
-- those totals. Design: docs/design-notes/TIME-TOTALS-1-DESIGN.md, with the
-- design read's amendments (docs/execution/reviews/TIME-TOTALS-1-design-read.md).
--
-- - One call per statement for every record a total reads (set-based; the
--   caller bounds the set by the total's line maximum, and so does this).
-- - Each record is asked in ITS OWN company. A record with no company, or
--   whose company the viewer does not hold the Time list's read permission
--   in, returns no row: the caller withholds the whole total ("Hidden").
--   It never raises, so the record page never fails on it.
-- - Counted: the head revision of each entry that has ENDED (it has seconds)
--   and is not void, in that company. Stated by fact, not by state name, so
--   an approved revision (TIME-COST-1) still counts; an open clock does not.
-- - `counted` says, per record, whether its seconds are added. A roll-up
--   also asks for the totalling record itself, NOT counted: it decides the
--   permission of an empty roll-up and never adds its own time, even when the
--   linked records are its own type (a phase under a phase). A record asked
--   both counted and not (in one company) is counted: it is linked.
-- - `permission` and `entity` come from the compiled release (the Time list
--   read the block minted), never from a request. EXECUTE: the runtime only.
CREATE FUNCTION platform.time_seconds_for_records(
  r uuid, permission text, entity text, records uuid[], companies uuid[], counted boolean[]
) RETURNS TABLE(record uuid, seconds numeric, entries bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET timezone='UTC' AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  p uuid := nullif(current_setting('north_star.principal_id',true),'')::uuid; BEGIN
  IF p IS NULL OR r IS NULL OR permission IS NULL OR entity IS NULL OR records IS NULL OR companies IS NULL OR counted IS NULL
    OR cardinality(records) <> cardinality(companies) OR cardinality(records) <> cardinality(counted) THEN RETURN; END IF;
  -- A full roll-up has 100,000 children and one uncounted permission
  -- check for its parent. The extra slot cannot add another child.
  IF cardinality(records) > 100001 OR
    (cardinality(records) = 100001 AND counted[array_upper(counted,1)] IS DISTINCT FROM false)
    THEN RETURN; END IF;
  -- The release pins time rules only when it declares a time block.
  IF north_star_internal.booking_projection(t,e,r,'storageTargetPayload')->'timeClockRules' IS NULL THEN RETURN; END IF;
  RETURN QUERY
    WITH asked AS (
      SELECT a.record_id, a.company_id, bool_or(a.counted) AS counted
        FROM unnest(records,companies,counted) AS a(record_id,company_id,counted)
       WHERE a.record_id IS NOT NULL AND a.company_id IS NOT NULL AND a.counted IS NOT NULL
       GROUP BY a.record_id, a.company_id),
    allowed AS (
      SELECT asked.record_id, asked.company_id, asked.counted FROM asked
       WHERE north_star_internal.time_holds(t,e,p,asked.company_id,permission,entity)
         -- The gateway authorizes the record. This read decides its time.
         -- The employee and the person must both hold the Time grant here.
         AND (NOT platform.is_ai_employee(t,e,p) OR EXISTS (
           SELECT FROM platform.ai_employee_issuances i
            WHERE (i.tenant_id,i.environment_id,i.issuance_id) =
              (t,e,nullif(current_setting('north_star.ai_issuance_id',true),'')::uuid)
              AND platform.ai_employee_may_act(i.issuance_id,i.human_id,asked.company_id)
              AND north_star_internal.time_holds(t,e,i.human_id,asked.company_id,permission,entity))))
    SELECT allowed.record_id,
           coalesce(sum(v.seconds),0)::numeric,
           count(v.entry_id)
      FROM allowed
      LEFT JOIN platform.time_entry_heads h
        ON (h.tenant_id,h.environment_id,h.entity_id,h.record_id)=(t,e,entity,allowed.record_id)
       AND h.company_id = allowed.company_id
       AND allowed.counted
      LEFT JOIN platform.time_entry_revisions v
        ON (v.tenant_id,v.environment_id,v.entry_id,v.revision)=(h.tenant_id,h.environment_id,h.entry_id,h.revision)
       AND v.seconds IS NOT NULL AND v.ended_at IS NOT NULL AND v.state <> 'void'
     WHERE allowed.record_id IN (SELECT asked.record_id FROM asked GROUP BY asked.record_id HAVING count(*) = 1)
     GROUP BY allowed.record_id; END $$;
REVOKE ALL ON FUNCTION platform.time_seconds_for_records(uuid,text,text,uuid[],uuid[],boolean[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.time_seconds_for_records(uuid,text,text,uuid[],uuid[],boolean[]) TO north_star_runtime;
