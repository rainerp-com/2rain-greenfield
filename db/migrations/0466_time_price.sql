-- TIME-PRICE-1: when a fee that repeats ends, and three choices that stay closed.
-- 1. billing_things_back: of what was handed over for some records, how much is back and when the first and the
--    last of it came back or was lost, together for each record they belong to (its lines hold some of it). It
--    names no booking, thing or person. `hold`: nobody hands over or takes back for them until the transaction ends.
-- 2. staff_member_closed_part and staff_part_waits, each changed in place from the text that stands: the three
--    choices wait for a review of their own, alone and inside a set. STAFF_PARTS_CLOSED and `onNoForm` in
--    staff-review-kinds.ts hold the same.
-- No table, role or right; one read more for the application's own login.
CREATE FUNCTION platform.billing_things_back(owners uuid[], belongs uuid[], hold boolean)
RETURNS TABLE (record uuid, things int, back int, first_back timestamptz, last_back timestamptz,
  first_lost boolean, last_lost boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); BEGIN
  IF t IS NULL OR e IS NULL OR hold IS NULL OR cardinality(owners) IS DISTINCT FROM cardinality(belongs)
    OR cardinality(owners) > 20000 THEN RAISE EXCEPTION 'BILLING_THINGS_INVALID'; END IF;
  IF hold THEN
    PERFORM FROM platform.booking_owner_cursors o WHERE (o.tenant_id, o.environment_id) = (t, e) AND o.record_id = ANY (owners)
      ORDER BY o.owner_key FOR SHARE; END IF;
  RETURN QUERY SELECT thing.of, count(*)::int, count(*) FILTER (WHERE thing.returned < 'infinity')::int,
      min(thing.returned) FILTER (WHERE thing.returned < 'infinity'), max(thing.returned) FILTER (WHERE thing.returned < 'infinity'),
      -- Whether what came first, and last, was lost; of two at one moment the one that is really back is told.
      coalesce((array_agg(thing.lost ORDER BY thing.returned, thing.lost) FILTER (WHERE thing.returned < 'infinity'))[1], false),
      coalesce((array_agg(thing.lost ORDER BY thing.returned DESC, thing.lost) FILTER (WHERE thing.returned < 'infinity'))[1], false)
    FROM (SELECT a.of, f.booking_id, max(coalesce(u.effective_end, 'infinity')) AS returned,
          bool_or(north_star_internal.booking_lost(f)) AS lost
        FROM unnest(owners, belongs) AS a(id, of)
        JOIN platform.booking_owner_cursors o ON (o.tenant_id, o.environment_id, o.record_id) = (t, e, a.id)
        JOIN platform.booking_commitments f ON (f.tenant_id, f.environment_id, f.owner_key) = (t, e, o.owner_key)
          AND f.binding->>'operation' IS DISTINCT FROM 'recordOutage'
        CROSS JOIN LATERAL north_star_internal.booking_current_evidence(f) u
       WHERE u.evidence_kind = 'use' AND NOT u.voided
       GROUP BY a.of, f.booking_id) thing
   GROUP BY thing.of; END $$;
REVOKE ALL ON FUNCTION platform.billing_things_back(uuid[], uuid[], boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.billing_things_back(uuid[], uuid[], boolean) TO north_star_runtime;

DO $$ DECLARE said text; was constant text:='      (''addRatePlanVersion'',''$.**.orWith''),'; BEGIN
  said:=pg_catalog.pg_get_functiondef('north_star_internal.staff_member_closed_part(jsonb)'::regprocedure);
  IF length(said)-length(replace(said,was,'')) IS DISTINCT FROM length(was) THEN
    RAISE EXCEPTION 'TIME-PRICE-1: staff_member_closed_part is not the text this change was written for'; END IF;
  EXECUTE replace(said,was,was||$b$
      -- TIME-PRICE-1: a price for a block of hours, what ends a fee that repeats, a line worked out from others.
      ('addRatePlanVersion','$.**.blockHours'),
      ('addRatePlanVersion','$.**.serviceEnds'),
      ('bindRatePlan','$.**.serviceEnds'),
      ('declareDocumentGeneration','$.**.workedOut'),$b$); END $$;

DO $$ DECLARE said text; was constant text:='        || exists(@.addresses) || exists(@.eachCustomer) || exists(@.taxCode))'')'; BEGIN
  said:=pg_catalog.pg_get_functiondef('north_star_internal.staff_part_waits(uuid,uuid,jsonb)'::regprocedure);
  IF length(said)-length(replace(said,was,'')) IS DISTINCT FROM length(was) THEN
    RAISE EXCEPTION 'TIME-PRICE-1: staff_part_waits is not the text this change was written for'; END IF;
  EXECUTE replace(said,was,$b$        || exists(@.addresses) || exists(@.eachCustomer) || exists(@.taxCode) || exists(@.workedOut))')$b$); END $$;
DO $$ DECLARE said text; was constant text:='    OR jsonb_path_exists(change,''$.patches[*] ? (@.kind == "addRatePlanVersion").**.orWith'')'; BEGIN
  said:=pg_catalog.pg_get_functiondef('north_star_internal.staff_part_waits(uuid,uuid,jsonb)'::regprocedure);
  IF length(said)-length(replace(said,was,'')) IS DISTINCT FROM length(was) THEN
    RAISE EXCEPTION 'TIME-PRICE-1: staff_part_waits is not the text this change was written for'; END IF;
  EXECUTE replace(said,was,was||$b$
    -- TIME-PRICE-1: a price for a block of hours, and what ends a fee that repeats.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "addRatePlanVersion").**.blockHours')
    OR jsonb_path_exists(change,'$.patches[*]
      ? (@.kind == "bindRatePlan" || @.kind == "addRatePlanVersion").**.serviceEnds')$b$); END $$;
