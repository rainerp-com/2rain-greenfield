-- SERVICE-END-COMPANY-1: the same owner tuple as booking_owner_cursors.
-- A shared type has a null company. A shared type never matches a company row.
-- Keep the production login, trusted tenant and environment and original lock order.
DROP FUNCTION platform.billing_things_back(uuid[], uuid[], boolean);
CREATE FUNCTION platform.billing_things_back(owners uuid[], kinds text[], companies uuid[], belongs uuid[], hold boolean)
RETURNS TABLE (record uuid, things int, back int, first_back timestamptz, last_back timestamptz,
  first_lost boolean, last_lost boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); BEGIN
  IF t IS NULL OR e IS NULL OR hold IS NULL OR cardinality(owners) IS DISTINCT FROM cardinality(belongs)
    OR owners IS NULL OR cardinality(owners) IS DISTINCT FROM cardinality(kinds)
    OR cardinality(owners) IS DISTINCT FROM cardinality(companies) OR cardinality(owners) > 20000 THEN RAISE EXCEPTION 'BILLING_THINGS_INVALID'; END IF;
  IF hold THEN
    PERFORM FROM platform.booking_owner_cursors o
      JOIN unnest(owners, kinds, companies) AS a(id, kind, company)
        ON (o.tenant_id, o.environment_id, o.entity_id, o.record_id) = (t, e, a.kind, a.id)
       AND o.company_id IS NOT DISTINCT FROM a.company
      ORDER BY o.owner_key FOR SHARE OF o; END IF;
  RETURN QUERY SELECT thing.of, count(*)::int, count(*) FILTER (WHERE thing.returned < 'infinity')::int,
      min(thing.returned) FILTER (WHERE thing.returned < 'infinity'), max(thing.returned) FILTER (WHERE thing.returned < 'infinity'),
      -- Whether what came first, and last, was lost; of two at one moment the one that is really back is told.
      coalesce((array_agg(thing.lost ORDER BY thing.returned, thing.lost) FILTER (WHERE thing.returned < 'infinity'))[1], false),
      coalesce((array_agg(thing.lost ORDER BY thing.returned DESC, thing.lost) FILTER (WHERE thing.returned < 'infinity'))[1], false)
    FROM (SELECT a.of, f.booking_id, max(coalesce(u.effective_end, 'infinity')) AS returned,
          bool_or(north_star_internal.booking_lost(f)) AS lost
        FROM unnest(owners, kinds, companies, belongs) AS a(id, kind, company, of)
        JOIN platform.booking_owner_cursors o ON (o.tenant_id, o.environment_id, o.entity_id, o.record_id) = (t, e, a.kind, a.id)
          AND o.company_id IS NOT DISTINCT FROM a.company
        JOIN platform.booking_commitments f ON (f.tenant_id, f.environment_id, f.owner_key) = (t, e, o.owner_key)
          AND f.binding->>'operation' IS DISTINCT FROM 'recordOutage'
        CROSS JOIN LATERAL north_star_internal.booking_current_evidence(f) u
       WHERE u.evidence_kind = 'use' AND NOT u.voided
       GROUP BY a.of, f.booking_id) thing
   GROUP BY thing.of; END $$;
REVOKE ALL ON FUNCTION platform.billing_things_back(uuid[], text[], uuid[], uuid[], boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.billing_things_back(uuid[], text[], uuid[], uuid[], boolean) TO north_star_runtime;

-- Stage conditions must ask about exactly the same record owners.
DROP FUNCTION platform.bookings_of_records(uuid[]);
CREATE FUNCTION platform.bookings_of_records(owners uuid[], kinds text[], companies uuid[]) RETURNS text
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE answer text; BEGIN
  IF owners IS NULL OR cardinality(owners) IS DISTINCT FROM cardinality(kinds)
    OR cardinality(owners) IS DISTINCT FROM cardinality(companies) THEN RAISE EXCEPTION 'BOOKINGS_OF_RECORDS_INVALID'; END IF;
  SELECT CASE WHEN count(*) = 0 THEN 'none' WHEN bool_or(f.state IN ('hold','confirmed','inUse')) THEN 'open' ELSE 'over' END
    INTO answer FROM platform.booking_owner_cursors o
    JOIN platform.booking_commitments f USING (tenant_id, environment_id, owner_key)
    JOIN unnest(owners, kinds, companies) AS a(id, kind, company)
      ON o.record_id=a.id AND o.entity_id=a.kind AND o.company_id IS NOT DISTINCT FROM a.company
    WHERE (o.tenant_id, o.environment_id) = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id())
      AND f.parent_id IS NULL AND f.binding->>'operation' IS DISTINCT FROM 'recordOutage';
  RETURN answer; END $$;
REVOKE ALL ON FUNCTION platform.bookings_of_records(uuid[], text[], uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.bookings_of_records(uuid[], text[], uuid[]) TO north_star_runtime;
