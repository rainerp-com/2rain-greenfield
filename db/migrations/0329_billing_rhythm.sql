-- RHYTHM-CUSTOMER-1: a price rule may be billed as often as the billed record says, else its
-- customer, else as its own schedule says (`bindings.rhythm`).
--
-- 1. billing_rhythm_said: what those records say, for one record or a page of them, in the
--    order the rule names them. Which fields are read comes from the rule in the pinned
--    release, never from the caller, and is asked under the rights of billing_quote_terms.
--    What the CUSTOMER says counts as it stood when the record was agreed: a change of it
--    holds for records agreed later. Agreed is the first moment a booking that stands was
--    confirmed, of the role whose use is billed; a rule that bills agreed dates has no
--    booking, and there it is the moment the record was made. Until then it counts as it
--    stands now. What the record says itself, or the one it belongs to, counts as it stands.
-- 2. staff_member_closed_part and staff_part_waits (0328), whole, with the new parts: closed
--    in the real sign-in until their own review.
-- No table, role, permission or table grant is added.

-- One stored value as text; with `at`, as it stood then, by the record's own change history:
-- the value before the first change after it. A record made after that is read as it was made.
CREATE FUNCTION north_star_internal.billing_value_at(spec jsonb, t uuid, e uuid, company uuid, holder uuid, field_id text, at timestamptz)
RETURNS text LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  found text; live boolean; kept jsonb; was jsonb;
  -- The name a change has in the history (`auditFieldId`).
  readable text := regexp_replace(field_id, '[^A-Za-z0-9_.-]', '.', 'g'); BEGIN
  EXECUTE format('SELECT %I::text, true FROM north_star_module.%I WHERE (tenant_id, environment_id, record_id) = ($1, $2, $3) AND %s',
    (SELECT value->>'physicalName' FROM jsonb_array_elements(spec->'columns') WHERE value->>'canonicalFieldId' = field_id),
    spec->>'physicalTableName',
    CASE WHEN spec #>> '{legalEntity,column}' IS NULL THEN '$4::uuid IS NOT NULL'
      ELSE format('%I = $4', spec #>> '{legalEntity,column}') END)
    INTO found, live USING t, e, holder, company;
  IF live IS NOT TRUE THEN RAISE EXCEPTION 'BILLING_RHYTHM_UNREADABLE'; END IF;
  IF at IS NULL THEN RETURN found; END IF;
  IF length(readable) > 120 THEN readable := 'field.' || encode(sha256(convert_to(field_id, 'UTF8')), 'hex'); END IF;
  SELECT c INTO kept FROM platform.trust_business_change_documents d CROSS JOIN LATERAL jsonb_array_elements(d.changes) c
    WHERE (d.tenant_id, d.environment_id, d.record_type, d.record_id) = (t, e, spec->>'entityId', holder::text)
      AND d.invocation_outcome = 'SUCCEEDED' AND d.recorded_at > at AND c->>'fieldId' = readable
    ORDER BY d.revision, d.recorded_at LIMIT 1;
  IF kept IS NULL THEN RETURN found; END IF;
  was := CASE WHEN kept #>> '{oldState,state}' = 'ABSENT' THEN kept->'newState' ELSE kept->'oldState' END;
  IF was->>'state' = 'CLEARED' THEN RETURN NULL; END IF;
  -- A value the history does not show is never guessed.
  IF was->>'state' IS DISTINCT FROM 'VALUE' OR was->>'value' IS NULL THEN RAISE EXCEPTION 'BILLING_RHYTHM_UNREADABLE'; END IF;
  RETURN was->>'value'; END $$;

-- `says`: for each record asked, in the rule's own order and the customer last, the texts of
-- how many days, which day of the month, when it is done, and ahead.
CREATE FUNCTION platform.billing_rhythm_said(released uuid, company uuid, canonical_plan text, billed uuid[], customers uuid[])
RETURNS TABLE(record uuid, customer uuid, agreed_at timestamptz, says jsonb)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  t uuid := north_star_internal.trusted_tenant_id();
  e uuid := north_star_internal.trusted_environment_id();
  plan jsonb := canonical_plan::jsonb;
  queries jsonb := north_star_internal.billing_projection(released, 'query-catalog')->'queries';
  storage jsonb; permitted integer; subject text; slot text; asked jsonb; spec jsonb; holder uuid; one record; BEGIN
  -- billing_quote_terms' checks: both read grants from the actual plan in the pinned release.
  WITH bound AS (
    SELECT value AS p FROM jsonb_array_elements(north_star_internal.billing_projection(released,'surface-manifest')->'billingPlans')
      WHERE value=plan
  )
  SELECT count(DISTINCT q->>'queryId') INTO permitted FROM bound,jsonb_array_elements(queries) q
    WHERE q->>'queryId' IN (p->'bindings'->>'quoteQueryId',p->'bindings'->>'evidenceQueryId')
      AND north_star_internal.billing_has_grant(company,q->>'permissionId',q->>'sourceEntityId');
  IF permitted <> 2 OR NOT north_star_internal.billing_has_grant(company,'northstar.runtime:permission.legal-entity-read-scope','northstar.runtime:scope.legal-entity') THEN RAISE insufficient_privilege; END IF;
  IF NOT coalesce(plan->'bindings' ? 'rhythm', false) OR billed IS NULL OR customers IS NULL
    OR cardinality(billed) > 50 OR cardinality(billed) <> cardinality(customers) THEN RAISE EXCEPTION 'BILLING_TERMS_PAGE_INVALID'; END IF;
  storage := north_star_internal.billing_projection(released, 'storage-target');
  SELECT value->>'sourceEntityId' INTO STRICT subject FROM jsonb_array_elements(queries)
    WHERE value->>'queryId' = plan #>> '{bindings,evidenceQueryId}';
  slot := coalesce(plan #>> '{bindings,arrearsSource,subjectId}', plan #>> '{bindings,arrearsSource,slotId}');
  FOR one IN SELECT DISTINCT u.id, u.payer FROM unnest(billed, customers) u(id, payer) LOOP
    record := one.id; customer := one.payer; says := '[]'::jsonb;
    IF slot IS NULL THEN
      SELECT min(d.recorded_at) INTO agreed_at FROM platform.trust_business_change_documents d
        WHERE (d.tenant_id, d.environment_id, d.record_type, d.record_id) = (t, e, subject, one.id::text) AND d.invocation_outcome = 'SUCCEEDED';
    ELSE
      SELECT min(h.recorded_at) INTO agreed_at FROM platform.booking_owner_cursors o
        JOIN platform.booking_commitments f USING (tenant_id, environment_id, owner_key)
        JOIN platform.booking_history h USING (tenant_id, environment_id, booking_id)
        WHERE (o.tenant_id, o.environment_id, o.entity_id, o.company_id, o.record_id) = (t, e, subject, company, one.id)
          AND f.slot_id = slot AND f.parent_id IS NULL AND f.state NOT IN ('hold', 'cancelled')
          AND h.after_fact->>'state' IN ('confirmed', 'inUse'); END IF;
    FOR asked IN SELECT value || jsonb_build_object('payer', false) FROM jsonb_array_elements(plan #> '{bindings,rhythm,records}')
        UNION ALL SELECT (plan #> '{bindings,rhythm,customer}') || jsonb_build_object('payer', true) LOOP
      SELECT value INTO STRICT spec FROM jsonb_array_elements(storage->'entities') WHERE value->>'entityId' = asked->>'entityId';
      holder := CASE WHEN (asked->>'payer')::boolean THEN one.payer
        WHEN asked->>'entityId' = subject THEN one.id
        ELSE north_star_internal.billing_link_target(storage, t, e, company, plan #>> '{bindings,drafts,within,relationId}', one.id) END;
      says := says || jsonb_build_array((SELECT jsonb_object_agg(f.name, CASE WHEN f.id IS NOT NULL THEN
          north_star_internal.billing_value_at(spec, t, e, company, holder, f.id, CASE WHEN (asked->>'payer')::boolean THEN agreed_at END) END)
        FROM (VALUES ('days', asked->>'daysFieldId'), ('day', asked->>'dayFieldId'), ('done', asked->>'doneFieldId'), ('ahead', asked->>'aheadFieldId')) f(name, id))); END LOOP;
    RETURN NEXT; END LOOP; END $$;

REVOKE ALL ON FUNCTION north_star_internal.billing_value_at(jsonb,uuid,uuid,uuid,uuid,text,timestamptz),
  platform.billing_rhythm_said(uuid,uuid,text,uuid[],uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.billing_rhythm_said(uuid,uuid,text,uuid[],uuid[]) TO north_star_runtime;

CREATE OR REPLACE FUNCTION north_star_internal.staff_member_closed_part(member jsonb) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS (SELECT FROM (VALUES
      ('addDocumentTemplateRevision','$.**.retireCustomerLinks'),
      ('retireDocumentTemplate','$.**.retireCustomerLinks'),
      ('addDocumentField','$.**.type ? (@ == "signature")'),
      ('guardMove','$.**.kind ? (@ == "signed")'),
      ('addUploadCategory','$.**.visibility ? (@ == "customer")'),
      ('addLink','$.**.recipientScope'),
      ('addPopupActionRevision','$.**.kind ? (@ == "workflowStart")'),
      ('declareDocumentGeneration','$.**.taxCode'),
      ('declareDocumentGeneration','$.**.perLinked'),
      ('declareDocumentGeneration','$.**.share'),
      ('declareDocumentGeneration','$.**.kind ? (@ == "unusedTime")'),
      -- RECORD-FOLLOWS-2: two buttons told apart by a choice; dates copied with their time.
      ('declareDocumentGeneration','$.**.mark'),
      ('declareDocumentGeneration','$.**.moments'),
      ('bindRatePlan','$.**.taxCode'),
      ('addRatePlanVersion','$.**.taxCode'),
      ('requireApproval','$.**.argumentFields'),
      ('requireApproval','$.**.changes'),
      ('requireApproval','$.**.whileIn'),
      -- Q3, until its own review.
      ('addRecordType','$.**.pricedLines'),
      ('declareLifecycle','$.**.receiveStock'),
      ('declareLifecycle','$.**.sendStockBack'),
      ('declareLifecycle','$.**.progress'),
      ('extendLifecycle','$.**.stock'),
      ('extendLifecycle','$.**.cancels'),
      -- WAITING-STOCK-1: lines that get free stock with nobody pressing.
      ('extendLifecycle','$.**.waitsFrom'),
      ('addLinkedStep','$.**.madeBy'),
      ('declareLineStock','$.**.beforeApproval'),
      ('declarePreparedBills','$.**.prepare'),
      ('addRatePlanVersion','$.**.prepared'),
      ('addRatePlanVersion','$.**.pricedBy'),
      ('addRatePlanVersion','$.**.gaps'),
      ('addRatePlanVersion','$.**.within'),
      ('addRatePlanVersion','$.**.rhythm'),
      ('addRatePlanVersion','$.**.closingDay'),
      ('bindRatePlan','$.**.pricedBy'),
      ('bindRatePlan','$.**.gaps'),
      ('bindRatePlan','$.**.within'),
      ('bindRatePlan','$.**.rhythm'),
      ('guardMove','$.**.kind ? (@ == "creditLimit")'),
      -- PAPERS-LINKED-1: what stands on linked records, printed.
      ('addDocumentTemplateRevision','$.**.kind ? (@ == "linkedTable")'),
      ('addDocumentTemplateRevision','$.**.kind ? (@ == "worked")'),
      ('addReportRevision','$.**.kind ? (@ == "chart")'),
      ('addMeasureRevision','$.**.kind ? (@ == "chart")'),
      ('addBookingSlotTasks','$.**.corrections'),
      ('addBookingSlotTasks','$.**.dates'),
      ('saveListView','$.**.link'),
      ('addDerivedValue','$.**.kind ? (@ == "made")')
    ) closed(kind,part) WHERE closed.kind=member->>'kind' AND jsonb_path_exists(member,closed.part::jsonpath))
$$;

CREATE OR REPLACE FUNCTION north_star_internal.staff_part_waits(t uuid,e uuid,change jsonb) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS (SELECT FROM (SELECT jsonb_path_exists(change,'$.**.gathers')
        OR jsonb_path_exists(change,'$.**.ownLine') AS makes) held
    CROSS JOIN LATERAL (VALUES ('finishedGoods',held.makes),
      ('goodsBack',NOT held.makes AND jsonb_path_exists(change,'$.**.sendStockBack')),
      ('approvalStock',jsonb_path_exists(change,'$.patches[*] ? (@.kind == "extendLifecycle").stock')),
      ('pricedBy',jsonb_path_exists(change,'$.**.pricedBy')),
      ('fillGaps',jsonb_path_exists(change,'$.**.gaps')),
      ('approvalAmount',jsonb_path_exists(change,'$.** ? (@.kind == "requireApproval").steps')),
      ('directDelivery',jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareLineStock").direct')),
      ('roleChoices',jsonb_path_exists(change,'$.role.choices'))) part(name,stands)
    WHERE part.stands AND part.name<>ALL(north_star_internal.staff_open_change_kinds(t,e)))
    -- Parts of kinds the forms use that no form writes (0277, 0283): one press
    -- for each linked record, shares, a credit for unused time, time that is not
    -- charged; BATCH-268: booked hours that change, a hand-over or return put right, a rule that
    -- prepares its own drafts. No name opens them inside a set. CLOCK-FIX-1: nor a credit for
    -- corrected time, which only "Correct time" writes.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareDocumentGeneration").**
      ? (exists(@.perLinked) || exists(@.share) || exists(@.mark) || exists(@.moments)
        || @.kind == "unusedTime" || @.kind == "correctedTime")')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "addBookingSlotTasks").**
      ? (exists(@.downTime) || exists(@.chargeStop) || exists(@.corrections) || exists(@.dates))')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "addRatePlanVersion").**.prepared')
    -- SEVERAL-UNITS-1: a price on a line, billed with its record.
    OR jsonb_path_exists(change,'$.patches[*]
      ? (@.kind == "bindRatePlan" || @.kind == "addRatePlanVersion").**.within')
    -- RHYTHM-CUSTOMER-1: how often is billed as the customer or the record says,
    -- and a month that ends with a day of its own.
    OR jsonb_path_exists(change,'$.patches[*]
      ? (@.kind == "bindRatePlan" || @.kind == "addRatePlanVersion").**.rhythm')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "addRatePlanVersion").**.closingDay')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareOpenItemPosting").spreadCosts')
    -- BATCH-272: nor income booked over months.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareOpenItemPosting").recognizeOverTime')
    -- LINK-DAYS-1: a customer link that stays open for days.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareCustomerLink" && @.maximumLifetimeHours > 24)')
$$;
