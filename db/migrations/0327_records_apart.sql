-- RECORD-FOLLOWS-2 (docs/execution/packets/RECORD-FOLLOWS-2.md): two buttons may make one type of
-- record from the same one: a delivery and a collection of one order, in one list. Each tells its
-- own apart by a choice it writes, and then its record answers for the button itself: source_table
-- holds the button's own ID, where 0274 keeps '' (all of the record), '*' or a line table.
-- docgen_raised_repeats is 0274's text with one case more, after '*' (one made for each linked
-- record still answers for whatever is made from it): where either of two is told apart like that,
-- they are the same thing only when one button made both. So what the first button made before it
-- told its own apart ('') stays that button's, and is in nobody else's way.
-- The index docgen_raised_records_once stays as it is: it holds different texts apart already.
-- staff_member_closed_part and staff_part_waits, each its last text (0325): the choice a button
-- writes and the dates it copies with their time stay closed for a signed-in owner until their
-- own review. STAFF_PARTS_CLOSED and `onNoForm` in staff-review-kinds.ts hold the same.
-- No row is changed, no right added or widened, no signature changed.
CREATE OR REPLACE FUNCTION north_star_internal.docgen_raised_repeats(one platform.docgen_raised_records,
  two platform.docgen_raised_records) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT (one.tenant_id, one.environment_id, one.legal_entity_id, one.source_record_id, one.target_entity_id)
      = (two.tenant_id, two.environment_id, two.legal_entity_id, two.source_record_id, two.target_entity_id)
    AND one.target_record_id <> two.target_record_id
    AND CASE
      WHEN '*' IN (coalesce(one.source_table, ''), coalesce(two.source_table, '')) THEN true
      WHEN one.source_table = one.operation_id OR two.source_table = two.operation_id
        THEN one.operation_id = two.operation_id
      WHEN one.source_line_id IS NOT NULL OR two.source_line_id IS NOT NULL
        THEN one.source_line_id IS NOT DISTINCT FROM two.source_line_id
      WHEN one.source_table IS NOT NULL AND two.source_table IS NOT NULL
        THEN one.source_table = two.source_table OR '' IN (one.source_table, two.source_table)
      WHEN one.operation_id = two.operation_id THEN true
      ELSE EXISTS (SELECT FROM (VALUES (one.source_table, one.operation_id), (two.source_table, two.operation_id))
          unknown(source_table, operation_id)
        WHERE unknown.source_table IS NULL AND NOT EXISTS (SELECT
          FROM platform.active_release_pointers p,
            jsonb_array_elements(coalesce(north_star_internal.ledger_release_projection(p.release_id,
              'northstar.compiler:projection-family.surface-manifest')->'documentGenerations', '[]'::jsonb)) g
          WHERE (p.tenant_id, p.environment_id) = (one.tenant_id, one.environment_id)
            AND g->>'operationId' = unknown.operation_id)) END
$$;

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
      ('bindRatePlan','$.**.pricedBy'),
      ('bindRatePlan','$.**.gaps'),
      ('bindRatePlan','$.**.within'),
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
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareOpenItemPosting").spreadCosts')
    -- BATCH-272: nor income booked over months.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareOpenItemPosting").recognizeOverTime')
    -- LINK-DAYS-1: a customer link that stays open for days.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareCustomerLink" && @.maximumLifetimeHours > 24)')
$$;
