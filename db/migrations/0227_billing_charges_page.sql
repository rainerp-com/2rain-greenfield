-- RUNNING-CHARGE-2: one List page's quote terms in one read. The
-- page's rows share the release, the company, the plan and the viewer, so the
-- plan and grant verification billing_quote_terms runs per call (about 38 ms of
-- its 39 ms: two release projections decoded) is identical for every row and is
-- run once here. What is each customer's own -- the price-list assignments and
-- the rate tables they select -- is read per customer with exactly the per-call
-- statement's filters, order and limits. One statement: one as_of for the page.
-- billing_quote_terms is unchanged; a single quote and Generate still use it.
CREATE FUNCTION platform.billing_quote_terms_page(released uuid,company uuid,canonical_plan text,customers text[])
RETURNS TABLE(customer text,tables jsonb[],assignments jsonb[],as_of timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  t uuid := north_star_internal.trusted_tenant_id();
  e uuid := north_star_internal.trusted_environment_id();
  plan jsonb := canonical_plan::jsonb;
  plan_hash text := north_star_internal.billing_digest(canonical_plan);
  permitted integer; BEGIN
  -- billing_quote_terms' verification, verbatim: both read grants from the
  -- actual plan in the pinned release, and the company read scope.
  WITH bound AS (
    SELECT value AS p FROM jsonb_array_elements(north_star_internal.billing_projection(released,'surface-manifest')->'billingPlans')
      WHERE value=plan
  )
  SELECT count(DISTINCT q->>'queryId') INTO permitted FROM bound,jsonb_array_elements(north_star_internal.billing_projection(released,'query-catalog')->'queries') q
    WHERE q->>'queryId' IN (p->'bindings'->>'quoteQueryId',p->'bindings'->>'evidenceQueryId')
      AND north_star_internal.billing_has_grant(company,q->>'permissionId',q->>'sourceEntityId');
  IF permitted <> 2 OR NOT north_star_internal.billing_has_grant(company,'northstar.runtime:permission.legal-entity-read-scope','northstar.runtime:scope.legal-entity') THEN RAISE insufficient_privilege; END IF;
  IF customers IS NULL OR cardinality(customers) > 50 THEN RAISE EXCEPTION 'BILLING_TERMS_PAGE_INVALID'; END IF;
  RETURN QUERY SELECT c.customer,
    ARRAY(SELECT prices.entry FROM (
      SELECT p.body || jsonb_build_object('publishedAt',to_char(p.published_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')) AS entry
      FROM platform.billing_rate_tables p WHERE (p.tenant_id,p.environment_id,p.company_id,p.plan_digest)=(t,e,company,plan_hash)
        AND (p.selector->>'kind'='base' OR (p.selector->>'kind'='customer' AND p.selector->>'customerId'=c.customer)
          OR (p.selector->>'kind'='priceList' AND p.selector->>'listId' IN (
            SELECT lists.list_id FROM (
              SELECT l.list_id FROM platform.billing_list_assignments l
              WHERE (l.tenant_id,l.environment_id,l.company_id,l.plan_digest,l.customer_id)=(t,e,company,plan_hash,c.customer)
              ORDER BY l.effective_from,l.revision_id LIMIT 129) lists)))
      ORDER BY p.effective_from,p.version_id LIMIT 257) prices),
    ARRAY(SELECT lists.entry FROM (
      SELECT l.body || jsonb_build_object('publishedAt',to_char(l.published_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')) AS entry
      FROM platform.billing_list_assignments l
      WHERE (l.tenant_id,l.environment_id,l.company_id,l.plan_digest,l.customer_id)=(t,e,company,plan_hash,c.customer)
      ORDER BY l.effective_from,l.revision_id LIMIT 129) lists),
    statement_timestamp()
  FROM (SELECT DISTINCT u AS customer FROM unnest(customers) u) c; END $$;
REVOKE ALL ON FUNCTION platform.billing_quote_terms_page(uuid,uuid,text,text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.billing_quote_terms_page(uuid,uuid,text,text[]) TO north_star_runtime;

-- RUNNING-CHARGE-2: what one page's records have already been charged, read
-- without the lock Generate takes. billing_coverage_state is reused whole; the
-- pins and their customer come from the coverage row, or the values a first
-- Generate starts from when there is none (revision 0, no pins). It reads one
-- company the viewer may read, at most 50 records under at most 16 plans, and
-- writes nothing. Who may see the charges is decided before it is called.
CREATE FUNCTION platform.billing_charges_page(company uuid,entity text,records uuid[],plans text[])
RETURNS TABLE(record uuid,plan text,revision bigint,pins_customer text,term_pins jsonb,state jsonb)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  t uuid := north_star_internal.trusted_tenant_id();
  e uuid := north_star_internal.trusted_environment_id(); BEGIN
  IF NOT north_star_internal.billing_has_grant(company,'northstar.runtime:permission.legal-entity-read-scope','northstar.runtime:scope.legal-entity') THEN RAISE insufficient_privilege; END IF;
  IF records IS NULL OR cardinality(records) > 50 OR plans IS NULL OR cardinality(plans) > 16 THEN RAISE EXCEPTION 'BILLING_CHARGES_PAGE_INVALID'; END IF;
  RETURN QUERY SELECT r.id,p.id,coalesce(c.revision,0::bigint),c.pins_customer,coalesce(c.term_pins,'[]'::jsonb),
      platform.billing_coverage_state(company,entity,r.id,p.id)
    FROM (SELECT DISTINCT u AS id FROM unnest(records) u) r CROSS JOIN (SELECT DISTINCT u AS id FROM unnest(plans) u) p
    LEFT JOIN platform.billing_service_coverage c ON
      (c.tenant_id,c.environment_id,c.legal_entity_id,c.service_entity,c.service_record,c.plan_id)=(t,e,company,entity,r.id,p.id); END $$;
REVOKE ALL ON FUNCTION platform.billing_charges_page(uuid,text,uuid[],text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.billing_charges_page(uuid,text,uuid[],text[]) TO north_star_runtime;
