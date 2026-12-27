-- FACTS-OF-DATES-1: when the record's own booking in one role went out and when its charge ended, as
-- it stands now, for the totals that count its months, weeks and days. One call answers for many records.
-- * Who may see it is decided here once more, once for each company: the permission of the record's
--   own bookings read, for the person and, for an assistant, for the person it acts for, as the
--   clocked hours do (0285). A record without it returns no row, so the total is hidden, never less.
-- * The use that stands counts: each hand-over with its return, without what was taken back. An
--   exchange goes on in the same moment. `whole` is false where a time lies between a return and the
--   next hand-over.
-- * BATCH-279: `back_at` is the end of the CHARGE (RENT-STOPS-1, `booking_charge_ended`): when it was
--   stopped, else collected, else back. Empty while a charge goes on; a stop still to come does not
--   count before its moment. A stop of an earlier hand-over is not taken out, as any time in between.
-- * The clock is that of the company's business calendar on the day it went out.
-- No table, right or role.
CREATE FUNCTION platform.booking_moments_for_records(
  permission text, entity text, slot text, records uuid[], companies uuid[]
) RETURNS TABLE(record uuid, out_at timestamptz, back_at timestamptz, whole boolean, zone text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET timezone='UTC' AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  p uuid := nullif(current_setting('north_star.principal_id',true),'')::uuid; BEGIN
  IF p IS NULL OR permission IS NULL OR entity IS NULL OR slot IS NULL OR records IS NULL OR companies IS NULL
    OR cardinality(records) <> cardinality(companies) OR cardinality(records) > 1000 THEN RETURN; END IF;
  RETURN QUERY
    WITH asked AS (
      SELECT DISTINCT a.record_id, a.company_id FROM unnest(records,companies) AS a(record_id,company_id)
       WHERE a.record_id IS NOT NULL AND a.company_id IS NOT NULL),
    companies_allowed AS MATERIALIZED (
      SELECT c.company_id FROM (SELECT DISTINCT asked.company_id FROM asked) c
       WHERE north_star_internal.time_holds(t,e,p,c.company_id,permission,entity)
         AND (NOT platform.is_ai_employee(t,e,p) OR EXISTS (
           SELECT FROM platform.ai_employee_issuances i
            WHERE (i.tenant_id,i.environment_id,i.issuance_id) =
              (t,e,nullif(current_setting('north_star.ai_issuance_id',true),'')::uuid)
              AND platform.ai_employee_may_act(i.issuance_id,i.human_id,c.company_id)
              AND north_star_internal.time_holds(t,e,i.human_id,c.company_id,permission,entity)))),
    used AS (
      SELECT asked.record_id, u.effective_start, u.effective_end,
             CASE WHEN c.ended <= north_star_internal.booking_now() THEN c.ended ELSE coalesce(u.effective_end,'infinity') END AS charged_until,
             max(coalesce(u.effective_end,'infinity')) OVER (PARTITION BY asked.record_id
               ORDER BY u.effective_start, u.evidence_id ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING) AS until_then
        FROM asked JOIN companies_allowed USING (company_id)
        JOIN platform.booking_owner_cursors o
          ON (o.tenant_id,o.environment_id,o.entity_id,o.record_id,o.company_id)=(t,e,entity,asked.record_id,asked.company_id)
        JOIN platform.booking_commitments b
          ON (b.tenant_id,b.environment_id,b.owner_key,b.slot_id)=(t,e,o.owner_key,slot) AND b.parent_id IS NULL
        CROSS JOIN LATERAL north_star_internal.booking_current_evidence(b) u
        CROSS JOIN LATERAL (SELECT north_star_internal.booking_charge_ended(b) AS ended) c
       WHERE u.evidence_kind='use' AND NOT u.voided)
    SELECT asked.record_id, min(used.effective_start),
           nullif(max(used.charged_until),'infinity'),
           coalesce(bool_and(used.until_then IS NULL OR used.effective_start <= used.until_then),true),
           (SELECT cal.time_zone FROM north_star_internal.business_calendar_at(t,e,asked.company_id,
              coalesce(min(used.effective_start),statement_timestamp())) cal)
      FROM asked JOIN companies_allowed USING (company_id) LEFT JOIN used ON used.record_id=asked.record_id
     GROUP BY asked.record_id, asked.company_id; END $$;
REVOKE ALL ON FUNCTION platform.booking_moments_for_records(text,text,text,uuid[],uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.booking_moments_for_records(text,text,text,uuid[],uuid[]) TO north_star_runtime;
