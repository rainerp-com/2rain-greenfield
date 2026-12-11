-- RUNNING-CHARGE-1 (option A): one List page's quote terms in one read. The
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
