-- OUTSIDE-1-B3: the prices of something nobody saved a record for, of a rate plan that prices by
-- what is taken or its group (`bindings.pricedBy`). No table, role, login, permission or table grant.
--
-- platform.billing_quote_terms_of: billing_quote_terms_for (0336) told the thing instead of finding
-- it from a billed record. The same checks of the reader and the same prices by the same conditions,
-- but none agreed on a record and none a record was billed at, for there is no record.
--
-- `things` are what the plan prices by: its items, or, of a plan by group alone, its groups. Each must
-- be a live record of that type in this company, by the check a price for it is published under
-- (`billing_selector_fits`), or nothing is told. The group of an item is found, never taken from the
-- caller: as `billing_priced` finds it for what was not handed over yet.
CREATE FUNCTION platform.billing_quote_terms_of(released uuid, company uuid, canonical_plan text, things uuid[], customers text[], starts timestamptz[])
RETURNS TABLE(asked bigint, tables jsonb[], assignments jsonb[], as_of timestamptz, item uuid, item_group uuid)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  t uuid := north_star_internal.trusted_tenant_id();
  e uuid := north_star_internal.trusted_environment_id();
  plan jsonb := canonical_plan::jsonb;
  plan_hash text := north_star_internal.billing_digest(canonical_plan);
  priced_by jsonb := canonical_plan::jsonb #> '{bindings,pricedBy}';
  permitted integer; storage jsonb; wanted uuid; BEGIN
  WITH bound AS (
    SELECT value AS p FROM jsonb_array_elements(north_star_internal.billing_projection(released,'surface-manifest')->'billingPlans')
      WHERE value=plan
  )
  SELECT count(DISTINCT q->>'queryId') INTO permitted FROM bound,jsonb_array_elements(north_star_internal.billing_projection(released,'query-catalog')->'queries') q
    WHERE CASE WHEN q->>'queryId' IN (p->'bindings'->>'quoteQueryId',p->'bindings'->>'evidenceQueryId')
      THEN north_star_internal.billing_has_grant(company,q->>'permissionId',q->>'sourceEntityId') END;
  IF permitted <> 2 OR NOT north_star_internal.billing_has_grant(company,'northstar.runtime:permission.legal-entity-read-scope','northstar.runtime:scope.legal-entity') THEN RAISE insufficient_privilege; END IF;
  IF priced_by IS NULL OR things IS NULL OR customers IS NULL OR starts IS NULL
    OR cardinality(things) > 50 OR cardinality(things) <> cardinality(customers)
    OR cardinality(things) <> cardinality(starts) OR array_position(things, NULL) IS NOT NULL
    OR array_position(customers, NULL) IS NOT NULL THEN RAISE EXCEPTION 'BILLING_TERMS_PAGE_INVALID'; END IF;
  FOR wanted IN SELECT DISTINCT u FROM unnest(things) u LOOP
    IF NOT north_star_internal.billing_selector_fits(released, company, plan, CASE WHEN priced_by ? 'item'
      THEN jsonb_build_object('kind','item','itemId',wanted) ELSE jsonb_build_object('kind','group','groupId',wanted) END)
      THEN RAISE EXCEPTION 'BILLING_PRICED_ITEM_INVALID'; END IF; END LOOP;
  storage := north_star_internal.billing_projection(released, 'storage-target');
  RETURN QUERY SELECT c.n,
    ARRAY(SELECT prices.entry FROM (
      SELECT p.body || jsonb_build_object('publishedAt',to_char(p.published_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')) AS entry
      FROM platform.billing_rate_tables p WHERE (p.tenant_id,p.environment_id,p.company_id,p.plan_digest)=(t,e,company,plan_hash)
        AND (p.selector->>'kind'='base'
          OR (p.selector->>'kind' IN ('item','customerItem') AND p.selector->>'itemId'=x.item::text
            AND coalesce(p.selector->>'customerId',c.customer)=c.customer)
          OR (p.selector->>'kind' IN ('group','customerGroup') AND p.selector->>'groupId'=g.item_group::text
            AND coalesce(p.selector->>'customerId',c.customer)=c.customer)
          OR ((p.selector->>'kind'='priceList' OR (p.selector->>'kind'='listGroup' AND p.selector->>'groupId'=g.item_group::text)) AND p.selector->>'listId' IN (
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
    statement_timestamp(), x.item, g.item_group
  FROM unnest(things,customers,starts) WITH ORDINALITY c(thing,customer,start,n)
    CROSS JOIN LATERAL (SELECT CASE WHEN priced_by ? 'item' THEN c.thing END AS item) x
    CROSS JOIN LATERAL (SELECT CASE WHEN x.item IS NULL THEN c.thing
      WHEN priced_by ? 'group' THEN north_star_internal.billing_link_at(storage, t, e, company, priced_by #>> '{group,relationId}', x.item,
        CASE WHEN priced_by #>> '{item,source,kind}' <> 'booked' THEN c.start END) END AS item_group) g; END $$;

REVOKE ALL ON FUNCTION platform.billing_quote_terms_of(uuid,uuid,text,uuid[],text[],timestamptz[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.billing_quote_terms_of(uuid,uuid,text,uuid[],text[],timestamptz[]) TO north_star_runtime;
