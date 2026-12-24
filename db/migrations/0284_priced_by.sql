-- PRICE-KIND-1: prices for one record, one item or a group of items, beside those for a
-- customer, a price list or everyone. The same table holds them (`billing_rate_tables`, by
-- `selector`); what is new is finding what a billed record's prices are for, and reading them.
--
-- 1. billing_priced: which item and group one billed record is priced by, as its rate plan
--    says (`bindings.pricedBy`), from stored links and bookings, never from the caller.
-- 2. billing_quote_terms_for: billing_quote_terms for such a plan, for one record or a page.
-- 3. billing_publish (0068), whole, with what such a price must be: for something this plan
--    prices by, in this company; a price for one record only from that record, and counting
--    from no time of it that is billed. Prices for an item or a group are prices for everyone, so the
--    plan's publish action has them; those of one customer or one record its override action.
-- 4. require_record_archivable (0264), whole, with one more: a record that has prices of its
--    own as an item or a group, or as a customer for one of them, is not merged away.
--
-- 5. billing_quote_terms (0057) and its page form (0227), whole, refuse such a plan: they know
--    only the customer. A plan without `pricedBy` reads what it read. No table, permission or
--    table grant is added.

-- The record a stored to-one link of one record names, in this company. A type every company
-- shares has no company of its own.
CREATE FUNCTION north_star_internal.billing_link_target(storage jsonb, t uuid, e uuid, company uuid, link_id text, holder uuid)
RETURNS uuid LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE link jsonb; spec jsonb; found uuid; live boolean; BEGIN
  SELECT value INTO STRICT link FROM jsonb_array_elements(storage->'relations') WHERE value->>'relationId' = link_id;
  SELECT value INTO STRICT spec FROM jsonb_array_elements(storage->'entities') WHERE value->>'entityId' = link->>'sourceEntityId';
  EXECUTE format('SELECT %I, true FROM north_star_module.%I WHERE (tenant_id, environment_id, record_id) = ($1, $2, $3) AND %s',
    link #>> '{relationColumn,physicalName}', spec->>'physicalTableName',
    CASE WHEN spec #>> '{legalEntity,column}' IS NULL THEN '$4::uuid IS NOT NULL'
      ELSE format('%I = $4', spec #>> '{legalEntity,column}') END)
    INTO found, live USING t, e, holder, company;
  IF live IS NOT TRUE THEN RAISE EXCEPTION 'BILLING_PRICED_ITEM_INVALID'; END IF;
  RETURN found; END $$;

-- The same as it stood at an instant, by the record's own change history: the value before the
-- first change after it. A record made after that instant is read as it was made.
CREATE FUNCTION north_star_internal.billing_link_at(storage jsonb, t uuid, e uuid, company uuid, link_id text, holder uuid, at timestamptz)
RETURNS uuid LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  found uuid := north_star_internal.billing_link_target(storage, t, e, company, link_id, holder);
  readable text := regexp_replace(link_id, '[^A-Za-z0-9_.-]', '.', 'g'); kept jsonb; was jsonb; BEGIN
  IF at IS NULL THEN RETURN found; END IF;
  -- The name a change has in the history (`auditFieldId`).
  IF length(readable) > 120 THEN readable := 'field.' || encode(sha256(convert_to(link_id, 'UTF8')), 'hex'); END IF;
  SELECT c INTO kept FROM platform.trust_business_change_documents d CROSS JOIN LATERAL jsonb_array_elements(d.changes) c
    WHERE (d.tenant_id, d.environment_id, d.record_type, d.record_id) = (t, e,
        (SELECT value->>'sourceEntityId' FROM jsonb_array_elements(storage->'relations') WHERE value->>'relationId' = link_id), holder::text)
      AND d.invocation_outcome = 'SUCCEEDED' AND d.recorded_at > at AND c->>'fieldId' = readable
    ORDER BY d.revision, d.recorded_at LIMIT 1;
  IF kept IS NULL THEN RETURN found; END IF;
  was := CASE WHEN kept #>> '{oldState,state}' = 'ABSENT' THEN kept->'newState' ELSE kept->'oldState' END;
  IF was->>'state' = 'CLEARED' THEN RETURN NULL; END IF;
  IF was->>'state' IS DISTINCT FROM 'VALUE' OR was->>'value' IS NULL THEN RAISE EXCEPTION 'BILLING_PRICED_ITEM_INVALID'; END IF;
  RETURN (was->>'value')::uuid; END $$;

-- The item: of a booked role, the first unit handed over (its earliest use not voided), so a
-- unit exchanged later keeps the price that was agreed; with no use yet, the one booked now.
-- Its group: the one it had when the hand-over was recorded, or when the service starts; a
-- group changed later never prices the time again.
CREATE FUNCTION north_star_internal.billing_priced(released uuid, company uuid, plan jsonb, billed uuid, starts timestamptz)
RETURNS TABLE(item uuid, item_group uuid, handed_over timestamptz, frozen_at timestamptz) LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  t uuid := north_star_internal.trusted_tenant_id();
  e uuid := north_star_internal.trusted_environment_id();
  priced_by jsonb := plan #> '{bindings,pricedBy}'; source jsonb := plan #> '{bindings,pricedBy,item,source}';
  storage jsonb := north_star_internal.billing_projection(released, 'storage-target'); subject text; BEGIN
  IF source->>'kind' = 'booked' THEN
    SELECT value->>'sourceEntityId' INTO STRICT subject FROM jsonb_array_elements(north_star_internal.billing_projection(released, 'query-catalog')->'queries')
      WHERE value->>'queryId' = plan #>> '{bindings,evidenceQueryId}';
    SELECT d.record_id, used.effective_start, (SELECT min(first.recorded_at) FROM platform.booking_use_revisions first
          WHERE (first.tenant_id, first.environment_id, first.booking_id, first.evidence_id) = (f.tenant_id, f.environment_id, f.booking_id, used.evidence_id))
        INTO item, handed_over, frozen_at FROM platform.booking_owner_cursors o
      JOIN platform.booking_commitments f USING (tenant_id, environment_id, owner_key)
      LEFT JOIN LATERAL (SELECT u.resource_key, u.effective_start, u.evidence_id FROM north_star_internal.booking_current_evidence(f) u
        WHERE u.evidence_kind = 'use' AND NOT u.voided ORDER BY u.effective_start, u.evidence_id LIMIT 1) used ON true
      JOIN platform.booking_resources d ON (d.tenant_id, d.environment_id, d.resource_key) =
        (f.tenant_id, f.environment_id, coalesce(used.resource_key, f.resource_key))
      WHERE (o.tenant_id, o.environment_id, o.entity_id, o.company_id, o.record_id) = (t, e, subject, company, billed)
        AND f.slot_id = source->>'slotId' AND f.parent_id IS NULL AND d.entity_id = priced_by #>> '{item,entityId}'
        AND f.binding->>'operation' IS DISTINCT FROM 'recordOutage'
        AND (used.resource_key IS NOT NULL OR f.state IN ('hold', 'confirmed', 'inUse'))
      ORDER BY used.effective_start NULLS LAST, f.booking_id LIMIT 1;
  ELSIF source->>'kind' = 'link' THEN
    item := north_star_internal.billing_link_target(storage, t, e, company, source->>'relationId', billed); END IF;
  IF priced_by ? 'group' AND (source IS NULL OR item IS NOT NULL) THEN
    item_group := CASE WHEN source IS NULL
      THEN north_star_internal.billing_link_target(storage, t, e, company, priced_by #>> '{group,relationId}', billed)
      ELSE north_star_internal.billing_link_at(storage, t, e, company, priced_by #>> '{group,relationId}', item,
        CASE WHEN source->>'kind' = 'booked' THEN frozen_at ELSE starts END) END; END IF;
  RETURN NEXT; END $$;

-- billing_quote_terms' checks, verbatim, once for the call. Each billed record gets the prices
-- for everyone, its customer's price lists, and those for itself, its item and its group; and
-- every set it was billed at already, whatever its item belongs to now.
CREATE FUNCTION platform.billing_quote_terms_for(released uuid, company uuid, canonical_plan text, billed uuid[], customers text[], starts timestamptz[])
RETURNS TABLE(record uuid, tables jsonb[], assignments jsonb[], as_of timestamptz, item uuid, item_group uuid, handed_over timestamptz, frozen_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  t uuid := north_star_internal.trusted_tenant_id();
  e uuid := north_star_internal.trusted_environment_id();
  plan jsonb := canonical_plan::jsonb;
  plan_hash text := north_star_internal.billing_digest(canonical_plan);
  permitted integer; subject text; BEGIN
  WITH bound AS (
    SELECT value AS p FROM jsonb_array_elements(north_star_internal.billing_projection(released,'surface-manifest')->'billingPlans')
      WHERE value=plan
  )
  SELECT count(DISTINCT q->>'queryId') INTO permitted FROM bound,jsonb_array_elements(north_star_internal.billing_projection(released,'query-catalog')->'queries') q
    WHERE q->>'queryId' IN (p->'bindings'->>'quoteQueryId',p->'bindings'->>'evidenceQueryId')
      AND north_star_internal.billing_has_grant(company,q->>'permissionId',q->>'sourceEntityId');
  IF permitted <> 2 OR NOT north_star_internal.billing_has_grant(company,'northstar.runtime:permission.legal-entity-read-scope','northstar.runtime:scope.legal-entity') THEN RAISE insufficient_privilege; END IF;
  IF NOT coalesce(plan->'bindings' ? 'pricedBy', false) OR billed IS NULL OR customers IS NULL
    OR cardinality(billed) > 50 OR cardinality(billed) <> cardinality(customers)
    OR cardinality(billed) IS DISTINCT FROM cardinality(starts) THEN RAISE EXCEPTION 'BILLING_TERMS_PAGE_INVALID'; END IF;
  SELECT value->>'sourceEntityId' INTO STRICT subject FROM jsonb_array_elements(north_star_internal.billing_projection(released,'query-catalog')->'queries')
    WHERE value->>'queryId' = plan #>> '{bindings,evidenceQueryId}';
  RETURN QUERY SELECT c.id,
    ARRAY(SELECT prices.entry FROM (
      SELECT p.body || jsonb_build_object('publishedAt',to_char(p.published_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')) AS entry
      FROM platform.billing_rate_tables p WHERE (p.tenant_id,p.environment_id,p.company_id,p.plan_digest)=(t,e,company,plan_hash)
        AND (p.selector->>'kind'='base'
          OR (p.selector->>'kind'='record' AND p.selector->>'recordId'=c.id::text)
          OR (p.selector->>'kind' IN ('item','customerItem') AND p.selector->>'itemId'=x.item::text
            AND coalesce(p.selector->>'customerId',c.customer)=c.customer)
          OR (p.selector->>'kind' IN ('group','customerGroup') AND p.selector->>'groupId'=x.item_group::text
            AND coalesce(p.selector->>'customerId',c.customer)=c.customer)
          OR ((p.selector->>'kind'='priceList' OR (p.selector->>'kind'='listGroup' AND p.selector->>'groupId'=x.item_group::text)) AND p.selector->>'listId' IN (
            SELECT lists.list_id FROM (
              SELECT l.list_id FROM platform.billing_list_assignments l
              WHERE (l.tenant_id,l.environment_id,l.company_id,l.plan_digest,l.customer_id)=(t,e,company,plan_hash,c.customer)
              ORDER BY l.effective_from,l.revision_id LIMIT 129) lists))
          OR p.version_id IN (SELECT v FROM platform.billing_service_coverage b
            CROSS JOIN LATERAL jsonb_array_elements(b.term_pins) pin
            CROSS JOIN LATERAL regexp_split_to_table(pin->>'version','[+]') v
            WHERE (b.tenant_id,b.environment_id,b.legal_entity_id,b.service_entity,b.service_record,b.plan_id)=(t,e,company,subject,c.id,plan->>'id')
              AND b.pins_customer=c.customer))
      ORDER BY p.effective_from,p.version_id LIMIT 257) prices),
    ARRAY(SELECT lists.entry FROM (
      SELECT l.body || jsonb_build_object('publishedAt',to_char(l.published_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')) AS entry
      FROM platform.billing_list_assignments l
      WHERE (l.tenant_id,l.environment_id,l.company_id,l.plan_digest,l.customer_id)=(t,e,company,plan_hash,c.customer)
      ORDER BY l.effective_from,l.revision_id LIMIT 129) lists),
    statement_timestamp(), x.item, x.item_group, x.handed_over, x.frozen_at
  FROM (SELECT DISTINCT u.id, u.customer, u.start FROM unnest(billed,customers,starts) u(id,customer,start)) c
    CROSS JOIN LATERAL north_star_internal.billing_priced(released,company,plan,c.id,c.start) x; END $$;

REVOKE ALL ON FUNCTION north_star_internal.billing_link_target(jsonb,uuid,uuid,uuid,text,uuid),
  north_star_internal.billing_link_at(jsonb,uuid,uuid,uuid,text,uuid,timestamptz),
  north_star_internal.billing_priced(uuid,uuid,jsonb,uuid,timestamptz),
  platform.billing_quote_terms_for(uuid,uuid,text,uuid[],text[],timestamptz[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.billing_quote_terms_for(uuid,uuid,text,uuid[],text[],timestamptz[]) TO north_star_runtime;

-- 0057 whole, with the one refusal.
CREATE OR REPLACE FUNCTION platform.billing_quote_terms(released uuid,company uuid,canonical_plan text,customer text)
RETURNS TABLE(tables jsonb[],assignments jsonb[],as_of timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  t uuid := north_star_internal.trusted_tenant_id();
  e uuid := north_star_internal.trusted_environment_id();
  plan jsonb := canonical_plan::jsonb;
  plan_hash text := north_star_internal.billing_digest(canonical_plan);
  permitted integer; BEGIN
  -- Resolve both read grants from the actual plan in the pinned release.
  WITH bound AS (
    SELECT value AS p FROM jsonb_array_elements(north_star_internal.billing_projection(released,'surface-manifest')->'billingPlans')
      WHERE value=plan
  )
  SELECT count(DISTINCT q->>'queryId') INTO permitted FROM bound,jsonb_array_elements(north_star_internal.billing_projection(released,'query-catalog')->'queries') q
    WHERE q->>'queryId' IN (p->'bindings'->>'quoteQueryId',p->'bindings'->>'evidenceQueryId')
      AND north_star_internal.billing_has_grant(company,q->>'permissionId',q->>'sourceEntityId');
  IF permitted <> 2 OR NOT north_star_internal.billing_has_grant(company,'northstar.runtime:permission.legal-entity-read-scope','northstar.runtime:scope.legal-entity') THEN RAISE insufficient_privilege; END IF;
  -- PRICE-KIND-1: this read knows only the customer. Of a rule that prices by something it
  -- would leave the closest price out without a word, so it refuses.
  IF plan->'bindings' ? 'pricedBy' THEN RAISE EXCEPTION 'BILLING_TERMS_PRICED_BY'; END IF;
  RETURN QUERY WITH lists AS (
    SELECT l.list_id,l.body || jsonb_build_object('publishedAt',to_char(l.published_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')) AS entry
    FROM platform.billing_list_assignments l WHERE (l.tenant_id,l.environment_id,l.company_id,l.plan_digest,l.customer_id)=(t,e,company,plan_hash,customer)
    ORDER BY l.effective_from,l.revision_id LIMIT 129
  ), prices AS (
    SELECT p.body || jsonb_build_object('publishedAt',to_char(p.published_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')) AS entry
    FROM platform.billing_rate_tables p WHERE (p.tenant_id,p.environment_id,p.company_id,p.plan_digest)=(t,e,company,plan_hash)
      AND (p.selector->>'kind'='base' OR (p.selector->>'kind'='customer' AND p.selector->>'customerId'=customer)
        OR (p.selector->>'kind'='priceList' AND p.selector->>'listId' IN (SELECT list_id FROM lists)))
    ORDER BY p.effective_from,p.version_id LIMIT 257
  ) SELECT ARRAY(SELECT entry FROM prices),ARRAY(SELECT entry FROM lists),statement_timestamp(); END $$;

-- 0227 whole, with the one refusal.
CREATE OR REPLACE FUNCTION platform.billing_quote_terms_page(released uuid,company uuid,canonical_plan text,customers text[])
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
  -- PRICE-KIND-1: this read knows only the customer. Of a rule that prices by something it
  -- would leave the closest price out without a word, so it refuses.
  IF plan->'bindings' ? 'pricedBy' THEN RAISE EXCEPTION 'BILLING_TERMS_PRICED_BY'; END IF;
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

-- Agreeing a price on a record and issuing a draft that bills it wait for each other here, so no
-- draft goes out at a price agreed before the last one. Always the last lock either takes.
CREATE FUNCTION north_star_internal.billing_agreed_lock(billed uuid) RETURNS void
LANGUAGE sql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
  SELECT pg_advisory_xact_lock(hashtextextended('northstar.billing.agreed:'||north_star_internal.trusted_tenant_id()::text||':'
    ||north_star_internal.trusted_environment_id()::text||':'||billed::text,0)) $$;
-- Whether the price a draft line was worked out under is still the last one agreed on the record,
-- or taken back. It answers yes or no and never which.
CREATE FUNCTION platform.billing_agreed_stands(billed uuid, plan_hash text, version text) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE newest text; BEGIN
  PERFORM north_star_internal.billing_agreed_lock(billed);
  SELECT p.version_id INTO newest FROM platform.billing_rate_tables p
    WHERE (p.tenant_id,p.environment_id,p.plan_digest)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),plan_hash)
      AND p.selector->>'kind'='record' AND p.selector->>'recordId'=billed::text
    ORDER BY date_trunc('milliseconds',p.published_at) DESC,p.version_id DESC LIMIT 1;
  RETURN coalesce(newest,'')=version; END $$;
REVOKE ALL ON FUNCTION north_star_internal.billing_agreed_lock(uuid), platform.billing_agreed_stands(uuid,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.billing_agreed_stands(uuid,text,text) TO north_star_runtime;

-- Whether what a price is for is this plan's to price, and a live record of this company (or of
-- a type every company shares). A plan without `pricedBy` has none of these prices, and one with
-- it no price for a customer alone.
CREATE FUNCTION north_star_internal.billing_selector_fits(released uuid, company uuid, plan jsonb, selector jsonb) RETURNS boolean
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  t uuid := north_star_internal.trusted_tenant_id();
  e uuid := north_star_internal.trusted_environment_id();
  storage jsonb; spec jsonb; wanted record; live boolean; kind text := selector->>'kind'; BEGIN
  IF kind IN ('base', 'priceList') THEN RETURN true; END IF;
  IF kind = 'customer' THEN RETURN NOT plan->'bindings' ? 'pricedBy'; END IF;
  IF NOT coalesce(plan->'bindings' ? 'pricedBy', false) OR kind NOT IN ('record','item','group','customerItem','customerGroup','listGroup') THEN RETURN false; END IF;
  IF (selector ? 'itemId' AND NOT plan #> '{bindings,pricedBy}' ? 'item')
    OR (selector ? 'groupId' AND NOT plan #> '{bindings,pricedBy}' ? 'group') THEN RETURN false; END IF;
  storage := north_star_internal.billing_projection(released, 'storage-target');
  FOR wanted IN SELECT * FROM (VALUES
      (selector->>'itemId', plan #>> '{bindings,pricedBy,item,entityId}'),
      (selector->>'groupId', plan #>> '{bindings,pricedBy,group,entityId}'),
      -- A customer read as a text code names no record to look for.
      (selector->>'customerId', (SELECT value->>'targetEntityId' FROM jsonb_array_elements(storage->'relations')
        WHERE value->>'relationId' = plan #>> '{bindings,agreedInterval,customerFieldId}'))) v(id, entity)
      WHERE id IS NOT NULL AND entity IS NOT NULL LOOP
    SELECT value INTO STRICT spec FROM jsonb_array_elements(storage->'entities') WHERE value->>'entityId' = wanted.entity;
    EXECUTE format('SELECT true FROM north_star_module.%I WHERE (tenant_id, environment_id) = ($1, $2) AND record_id::text = $3 AND %s',
      spec->>'physicalTableName', CASE WHEN spec #>> '{legalEntity,column}' IS NULL THEN '$4::uuid IS NOT NULL'
        ELSE format('%I = $4', spec #>> '{legalEntity,column}') END) INTO live USING t, e, wanted.id, company;
    IF live IS NOT TRUE THEN RETURN false; END IF; END LOOP;
  RETURN true; END $$;
REVOKE ALL ON FUNCTION north_star_internal.billing_selector_fits(uuid,uuid,jsonb,jsonb) FROM PUBLIC;

-- 0068 whole, with the conditions on what a price is for.
CREATE OR REPLACE FUNCTION platform.billing_publish(action text, request_key uuid, canonical_body text,canonical_plan text) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  t uuid := north_star_internal.trusted_tenant_id();
  e uuid := north_star_internal.trusted_environment_id();
  actor uuid := nullif(current_setting('north_star.principal_id',true),'')::uuid;
  plan jsonb; operation jsonb; entity jsonb; proposal_column text; matches boolean;
  publication record; body jsonb := canonical_body::jsonb; hash text := north_star_internal.billing_digest(canonical_body); BEGIN
  SELECT r.release_id,r.invocation_id,r.recorded_at,r.mutation_result->>'planDigest' AS plan,
    (i.metadata->'companyId'->>'value')::uuid AS company, v.event_type,c.record_type,c.record_id,c.revision
    INTO STRICT publication FROM platform.semantic_operation_receipts r
    JOIN platform.trust_action_invocations i USING (tenant_id,environment_id,invocation_id,action_id,release_id)
    JOIN platform.trust_business_change_documents c ON (c.tenant_id,c.environment_id,c.invocation_id,c.change_document_id)=(r.tenant_id,r.environment_id,r.invocation_id,r.change_document_id)
    JOIN platform.trust_domain_events v ON (v.tenant_id,v.environment_id,v.invocation_id,v.domain_event_id)=(r.tenant_id,r.environment_id,r.invocation_id,r.domain_event_id)
    JOIN platform.trust_outbox o ON (o.tenant_id,o.environment_id,o.invocation_id,o.outbox_id)=(r.tenant_id,r.environment_id,r.invocation_id,r.outbox_id)
    WHERE (r.tenant_id,r.environment_id,r.principal_id,r.action_id,r.idempotency_key)=(t,e,actor,action,request_key)
      AND r.xmin=pg_current_xact_id()::xid AND i.execution_principal_id=actor AND i.policy_decision='ALLOW'
      AND i.metadata->'tableDigest'->>'value'=hash AND r.mutation_result->>'recordId'=c.record_id;
  SELECT value INTO STRICT plan FROM jsonb_array_elements(north_star_internal.billing_projection(publication.release_id,'surface-manifest')->'billingPlans')
    WHERE value=canonical_plan::jsonb AND publication.plan=north_star_internal.billing_digest(canonical_plan)
      AND value->'bindings'->>(CASE WHEN publication.event_type='northstar.billing:event.list_assigned' THEN 'assignmentOperationId'
        WHEN body->'selector'->>'kind' IN ('base','item','group') THEN 'publishOperationId' ELSE 'overrideOperationId' END)=action;
  SELECT value INTO STRICT operation FROM jsonb_array_elements(north_star_internal.billing_projection(publication.release_id,'operation-catalog')->'operations')
    WHERE value->>'operationId'=action AND value->>'readBackQueryId'=plan->'bindings'->>'termsQueryId'
      AND value->'effect'->'capability'->>'targetId'='northstar.billing:capability.terms';
  IF NOT north_star_internal.billing_has_grant(publication.company,operation->>'permissionId',publication.record_type)
    THEN RAISE insufficient_privilege; END IF;
  SELECT value INTO STRICT entity FROM jsonb_array_elements(north_star_internal.billing_projection(publication.release_id,'storage-target')->'entities')
    WHERE value->>'entityId'=publication.record_type;
  SELECT value->>'physicalName' INTO STRICT proposal_column FROM jsonb_array_elements(entity->'columns')
    WHERE value->>'canonicalFieldId'=plan->'bindings'->>'termsFieldId';
  EXECUTE format('SELECT %I::jsonb=$1 FROM north_star_module.%I WHERE (tenant_id,environment_id,record_id,revision,%I)=($2,$3,$4,$5,$6)
    AND archived_at IS NULL FOR SHARE',proposal_column,entity->>'physicalTableName',entity->'legalEntity'->>'column')
    INTO matches USING body,t,e,publication.record_id::uuid,publication.revision,publication.company;
  IF matches IS DISTINCT FROM true THEN RAISE EXCEPTION 'BILLING_TERMS_INVALID'; END IF;
  -- PRICE-KIND-1: a price is for something this plan prices by, in this company.
  IF body ? 'selector' AND NOT north_star_internal.billing_selector_fits(publication.release_id,publication.company,plan,body->'selector')
    THEN RAISE EXCEPTION 'BILLING_TERMS_INVALID'; END IF;
  -- One agreed on a record is that record's alone. Billed time keeps its price, so once something
  -- is billed it counts from no earlier than that ends. The coverage row is Generate's own lock.
  IF body->'selector'->>'kind'='record' THEN
    IF body->'selector'->>'recordId' IS DISTINCT FROM publication.record_id THEN RAISE EXCEPTION 'BILLING_TERMS_INVALID'; END IF;
    PERFORM platform.billing_coverage_lock(publication.company,publication.record_type,publication.record_id::uuid,plan->>'id');
    PERFORM north_star_internal.billing_agreed_lock(publication.record_id::uuid);
    IF EXISTS (SELECT FROM jsonb_array_elements(platform.billing_coverage_state(publication.company,publication.record_type,publication.record_id::uuid,plan->>'id')->'lines') l
      WHERE (l->>'issued')::boolean AND NOT (l->>'released')::boolean AND (l->>'periodEnd')::timestamptz>(body->>'effectiveFrom')::timestamptz) THEN RAISE EXCEPTION 'BILLING_PRICE_ALREADY_BILLED'; END IF; END IF;
  IF publication.event_type='northstar.billing:event.list_assigned' AND body->>'schemaVersion'='northstar.billing-list-assignment/v1' THEN
    INSERT INTO platform.billing_list_assignments
      (tenant_id,environment_id,company_id,plan_digest,customer_id,list_id,revision_id,effective_from,content_digest,body,release_id,actor_id,published_at,invocation_id)
      VALUES(t,e,publication.company,publication.plan,body->>'customerId',body->>'listId',body->>'revision',(body->>'effectiveFrom')::timestamptz,
        hash,body,publication.release_id,actor,publication.recorded_at,publication.invocation_id);
  ELSIF publication.event_type='northstar.billing:event.rate_table_published' AND body->>'schemaVersion'='northstar.billing-rate-table/v1'
     AND body->>'planDigest'=publication.plan THEN
    INSERT INTO platform.billing_rate_tables
      (tenant_id,environment_id,company_id,plan_digest,version_id,selector,effective_from,content_digest,body,release_id,actor_id,published_at,invocation_id)
      VALUES(t,e,publication.company,publication.plan,body->>'version',body->'selector',(body->>'effectiveFrom')::timestamptz,
        hash,body,publication.release_id,actor,publication.recorded_at,publication.invocation_id);
  ELSE RAISE EXCEPTION 'BILLING_TERMS_INVALID'; END IF; END $$;

-- 0264 whole, with the one condition on prices for this record.
CREATE OR REPLACE FUNCTION north_star_internal.require_record_archivable(entity text,record uuid) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE names jsonb:=nullif(current_setting('north_star.merging_names',true),'')::jsonb; busy jsonb; BEGIN
  PERFORM north_star_internal.booking_require_isolation();
  -- Which of the finished records that name the duplicate, or of their lines, still has a unit out,
  -- a booking, a running clock, a live customer link, clocked time not billed yet or goods the
  -- supplier still has to credit: a stage never says that. All in one answer.
  IF names IS NOT NULL THEN
    WITH n AS MATERIALIZED (SELECT DISTINCT x.e,x.r,x.t FROM jsonb_to_recordset(names) x(e text,r uuid,t jsonb)), live AS (
      SELECT f.state,o.entity_id AS e,o.record_id AS r FROM platform.booking_commitments f
        JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key)
        WHERE f.tenant_id=north_star_internal.trusted_tenant_id() AND f.environment_id=north_star_internal.trusted_environment_id()
          AND f.state IN ('hold','confirmed','inUse')
      UNION ALL SELECT f.state,d.entity_id,d.record_id FROM platform.booking_commitments f
        JOIN platform.booking_resources d ON (d.tenant_id,d.environment_id)=(f.tenant_id,f.environment_id)
          AND d.resource_key IN (f.resource_key,f.assigned_unit_key)
        WHERE f.tenant_id=north_star_internal.trusted_tenant_id() AND f.environment_id=north_star_internal.trusted_environment_id()
          AND f.state IN ('hold','confirmed','inUse')
    ), hits AS (
      SELECT n.e,n.r,CASE WHEN live.state='inUse' THEN 1 ELSE 2 END AS rank FROM n JOIN live USING (e,r)
      UNION ALL SELECT n.e,n.r,3 FROM n JOIN platform.time_entry_heads h ON (h.entity_id,h.record_id)=(n.e,n.r)
        WHERE (h.tenant_id,h.environment_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id())
          AND h.ended_at IS NULL
      -- As contact_open_link_count (0140): a link of an older release no longer opens.
      UNION ALL SELECT n.e,n.r,4 FROM n JOIN platform.contact_grants g ON (g.entity_id,g.record_id)=(n.e,n.r)
        JOIN platform.active_release_pointers p USING (tenant_id,environment_id,release_id,fence)
        JOIN platform.contact_realms m USING (tenant_id,environment_id,restore_generation)
        JOIN platform.contact_accounts a USING (tenant_id,environment_id,company_id,account_id,generation)
        WHERE (g.tenant_id,g.environment_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id())
          AND g.revoked_at IS NULL AND g.expires_at>clock_timestamp()
      -- `t`: a button of this release bills the time of the record at its present stage. An ended entry
      -- stays open until an issued line holds it. Where only approved time is billed, one that ended
      -- after the record's present approval never is; an approval its history does not show is unknown.
      UNION ALL SELECT n.e,n.r,5 FROM n
        LEFT JOIN LATERAL (SELECT min(a.at) FILTER (WHERE a.rev>coalesce(a.before,0)) AS since
          FROM (SELECT d.recorded_at AS at,d.revision AS rev,
              max(d.revision) FILTER (WHERE NOT n.t->'approved' ? (c#>>'{newState,value}')) OVER () AS before
            FROM platform.trust_business_change_documents d CROSS JOIN LATERAL jsonb_array_elements(d.changes) c
            WHERE (d.tenant_id,d.environment_id,d.record_type,d.record_id)=
                (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),n.e,n.r::text)
              AND d.invocation_outcome='SUCCEEDED' AND c->>'fieldId'=n.t->>'field' AND c#>>'{newState,value}' IS NOT NULL) a) entered ON true
        WHERE n.t IS NOT NULL AND EXISTS (SELECT FROM platform.time_entry_heads h
          WHERE (h.tenant_id,h.environment_id,h.entity_id,h.record_id)=
              (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),n.e,n.r)
            AND extract(epoch FROM h.ended_at-h.started_at)::bigint>0
            AND (NOT n.t ? 'approved' OR entered.since IS NULL
              OR floor(extract(epoch FROM h.ended_at))<floor(extract(epoch FROM entered.since)))
            AND NOT EXISTS (SELECT FROM platform.open_item_supplied_lines s
              WHERE (s.tenant_id,s.environment_id)=(h.tenant_id,h.environment_id) AND s.issued_at IS NOT NULL AND s.released_at IS NULL
                AND s.sources @> jsonb_build_array(jsonb_build_object('entityId',n.e,'recordId',n.r::text))
                AND s.sources#>'{0,entries}' ? h.entry_id::text))
      -- Billed goods that went back: on the return, on the bill, on the arrival, on the part itself.
      UNION ALL SELECT n.e,n.r,6 FROM platform.stock_return_credits_due d
        JOIN platform.inventory_movement_facts m USING (tenant_id,environment_id,company_id,movement_id)
        JOIN platform.inventory_movement_facts o ON (o.tenant_id,o.environment_id,o.company_id,o.movement_id)=
          (d.tenant_id,d.environment_id,d.company_id,d.receipt_movement_id)
        JOIN platform.bill_clearing_claims b ON (b.tenant_id,b.environment_id,b.company_id,b.claim_id)=
          (d.tenant_id,d.environment_id,d.company_id,d.bill_claim_id)
        JOIN n ON n.r=m.item_id OR (n.e,n.r) IN ((m.source_entity_id,m.source_record_id),(o.source_entity_id,o.source_record_id),(b.entity_id,b.record_id))
        WHERE (d.tenant_id,d.environment_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id())
          AND d.quantity>coalesce((SELECT sum(u.quantity) FROM platform.stock_return_credit_uses u
            WHERE (u.tenant_id,u.environment_id,u.company_id,u.movement_id)=(d.tenant_id,d.environment_id,d.company_id,d.movement_id)),0)
      -- BOOKING-EDGES-1: a record that has another one, or that another one has.
      UNION ALL SELECT n.e,n.r,7 FROM n JOIN north_star_internal.record_holds_among((SELECT array_agg(n.r) FROM n)) h ON (h.entity_id,h.record_id)=(n.e,n.r)
    ) SELECT jsonb_agg(jsonb_build_object('r',h.r,'why',(ARRAY['out','booked','clock','link','time','credit','held'])[h.rank]))
      INTO busy FROM (SELECT DISTINCT hits.r,hits.rank FROM hits) h;
    IF busy IS NOT NULL THEN RAISE EXCEPTION 'merge.namedLive' USING DETAIL=busy::text; END IF; END IF;
  IF EXISTS (SELECT FROM platform.booking_commitments f JOIN platform.booking_resources d USING (tenant_id,environment_id,resource_key)
    JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key)
    WHERE f.tenant_id=north_star_internal.trusted_tenant_id() AND f.environment_id=north_star_internal.trusted_environment_id()
      AND ((d.entity_id,d.record_id)=(entity,record) OR (o.entity_id,o.record_id)=(entity,record))
      AND f.state IN ('hold','confirmed','inUse')) THEN RAISE EXCEPTION 'booking.activeAllocation'; END IF;
  IF EXISTS (SELECT FROM platform.booking_class_members m JOIN platform.booking_resources u ON u.resource_key=m.unit_key
    WHERE (u.tenant_id,u.environment_id,u.entity_id,u.record_id)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),entity,record))
    THEN RAISE EXCEPTION 'booking.classMemberActive'; END IF;
  IF current_setting('north_star.merging_record',true) IS DISTINCT FROM record::text THEN RETURN; END IF;
  IF EXISTS (SELECT FROM platform.staff_record_links l WHERE (l.tenant_id,l.environment_id,l.entity_id,l.record_id)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),entity,record) AND l.unlinked_at IS NULL)
    THEN RAISE EXCEPTION 'merge.staffLink'; END IF;
  IF EXISTS (SELECT FROM platform.time_entry_heads h WHERE (h.tenant_id,h.environment_id,h.entity_id,h.record_id)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),entity,record) AND h.ended_at IS NULL)
    THEN RAISE EXCEPTION 'merge.runningClock'; END IF;
  IF EXISTS (SELECT FROM platform.contact_accounts a WHERE (a.tenant_id,a.environment_id,a.contact_type,a.contact_id)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),entity,record))
    THEN RAISE EXCEPTION 'merge.contactAccount'; END IF;
  IF EXISTS (SELECT FROM platform.connection_links c WHERE (c.tenant_id,c.environment_id,c.entity_id,c.record_id)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),entity,record))
    THEN RAISE EXCEPTION 'merge.connection'; END IF;
  IF EXISTS (SELECT FROM platform.billing_list_assignments b WHERE (b.tenant_id,b.environment_id,b.customer_id)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),record::text))
    THEN RAISE EXCEPTION 'merge.agreedPrices'; END IF;
  -- PRICE-KIND-1: prices for this item or group, or for this customer on one of them.
  IF EXISTS (SELECT FROM platform.billing_rate_tables b WHERE (b.tenant_id,b.environment_id)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id())
      AND b.selector->>'kind' IN ('record','item','group','customerItem','customerGroup','listGroup')
      AND record::text IN (b.selector->>'recordId',b.selector->>'itemId',b.selector->>'groupId',b.selector->>'customerId'))
    THEN RAISE EXCEPTION 'merge.agreedPrices'; END IF;
  IF EXISTS (SELECT FROM platform.fixed_assets f WHERE (f.tenant_id,f.environment_id,f.entity_id,f.record_id)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),entity,record) AND f.disposed_on IS NULL)
    THEN RAISE EXCEPTION 'merge.fixedAsset'; END IF;
  IF EXISTS (SELECT FROM north_star_internal.record_holds_among(ARRAY[record]) h WHERE (h.entity_id,h.record_id)=(entity,record))
    THEN RAISE EXCEPTION 'merge.held'; END IF; END $$;
