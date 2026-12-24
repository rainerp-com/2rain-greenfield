-- SHOP-PLAN-1 (docs/execution/packets/SHOP-PLAN-1.md): a work plan asks for the clocked seconds of all
-- its open records at once. 0161 decided the reader's right again for every record, about 16 ms each:
-- 1,000 records took 16 s. The right depends on the person, the company and the record type only, so it
-- is now decided once for each company asked about.
--
-- Same name, arguments, callers, grants and answers as 0161: a record without a company, or in a company
-- whose time the reader may not see, still returns no row. No table, permission or grant is added.
CREATE OR REPLACE FUNCTION platform.time_seconds_for_records(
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
    -- The right depends on the person and the company only: it is decided once
    -- for each company, not once for each record of it.
    companies_asked AS MATERIALIZED (SELECT DISTINCT asked.company_id FROM asked),
    companies_allowed AS MATERIALIZED (
      SELECT c.company_id FROM companies_asked c
       WHERE north_star_internal.time_holds(t,e,p,c.company_id,permission,entity)
         -- The gateway authorizes the record. This read decides its time.
         -- The employee and the person must both hold the Time grant here.
         AND (NOT platform.is_ai_employee(t,e,p) OR EXISTS (
           SELECT FROM platform.ai_employee_issuances i
            WHERE (i.tenant_id,i.environment_id,i.issuance_id) =
              (t,e,nullif(current_setting('north_star.ai_issuance_id',true),'')::uuid)
              AND platform.ai_employee_may_act(i.issuance_id,i.human_id,c.company_id)
              AND north_star_internal.time_holds(t,e,i.human_id,c.company_id,permission,entity)))),
    allowed AS (
      SELECT asked.record_id, asked.company_id, asked.counted
        FROM asked JOIN companies_allowed USING (company_id))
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
