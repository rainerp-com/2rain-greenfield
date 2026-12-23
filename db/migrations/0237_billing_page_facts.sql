-- BILL-AT-CAP-1: what stands behind the charges of the records on one page,
-- whatever price rule made them, read only. Beside billing_charges_page, which
-- answers one rule at a time and cannot say when a charge was freed.
-- voided: invoices whose charges for the record were issued and then freed by
--   a void, with nothing drafted for the record since (a later Generate, by
--   "Bill this again" or on the record itself, ends the hold).
-- drafts: the record's charges that stand on a draft, each with the revision
--   it was written at, its cents and when it was drafted, and every line Billing or another supplier wrote onto
--   that draft, so that a line a person added is told apart.
-- One company the viewer may read, at most 50 records, as the page it serves.
CREATE FUNCTION platform.billing_page_facts(company uuid, entity text, records uuid[])
RETURNS TABLE(record uuid, voided jsonb, drafts jsonb)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  t uuid := north_star_internal.trusted_tenant_id();
  e uuid := north_star_internal.trusted_environment_id(); BEGIN
  IF NOT north_star_internal.billing_has_grant(company,'northstar.runtime:permission.legal-entity-read-scope','northstar.runtime:scope.legal-entity') THEN RAISE insufficient_privilege; END IF;
  IF records IS NULL OR cardinality(records) > 50 THEN RAISE EXCEPTION 'BILLING_PAGE_FACTS_INVALID'; END IF;
  RETURN QUERY WITH asked AS (SELECT DISTINCT u AS id FROM unnest(records) u),
  charged AS (
    SELECT cs.service_record AS id, cs.created_at AS drafted_at, l.cents, s.item_id, s.line_id, s.line_revision, s.issued_at, s.released_at,
           max(cs.created_at) OVER (PARTITION BY cs.service_record) AS last_drafted
      FROM platform.billing_charge_sets cs
      JOIN platform.billing_charge_lines l USING (tenant_id, environment_id, charge_set_id)
      JOIN platform.open_item_supplied_lines s USING (tenant_id, environment_id, line_id)
     WHERE (cs.tenant_id, cs.environment_id, cs.legal_entity_id, cs.service_entity) = (t, e, company, entity)
       AND cs.service_record = ANY(records)
  )
  SELECT a.id,
    coalesce((SELECT jsonb_agg(v.fact ORDER BY v.at) FROM (
      SELECT max(c.released_at) AS at, jsonb_build_object('documentId', c.item_id, 'voidedAt', max(c.released_at),
          'number', (SELECT n.number FROM platform.open_item_issued_numbers n
            WHERE (n.tenant_id, n.environment_id, n.legal_entity_id, n.record_id) = (t, e, company, c.item_id) LIMIT 1)) AS fact
        FROM charged c WHERE c.id = a.id AND c.issued_at IS NOT NULL AND c.released_at > c.last_drafted
       GROUP BY c.item_id) v), '[]'::jsonb),
    coalesce((SELECT jsonb_agg(jsonb_build_object('documentId', c.item_id, 'lineId', c.line_id, 'lineRevision', c.line_revision, 'madeAt', c.drafted_at, 'cents', c.cents::text,
        'supplied', (SELECT jsonb_agg(o.line_id) FROM platform.open_item_supplied_lines o
          WHERE (o.tenant_id, o.environment_id, o.item_id) = (t, e, c.item_id))) ORDER BY c.item_id, c.line_id)
        FROM charged c WHERE c.id = a.id AND c.issued_at IS NULL AND c.released_at IS NULL), '[]'::jsonb)
  FROM asked a; END $$;
REVOKE ALL ON FUNCTION platform.billing_page_facts(uuid,text,uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.billing_page_facts(uuid,text,uuid[]) TO north_star_runtime;
