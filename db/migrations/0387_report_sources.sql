-- BOOKS-REPORT-1: the posted books as rows that any report or list can read. Three functions that only read:
-- the days the books know, the lines of the entries of a period, and what each account holds at the end of a
-- day. Each asks the gate of the statements first (ledger_report_access): one company, the pinned release, the
-- live policy, the person's own right to the journal. The two that answer rows are relations, so that whoever
-- reads them groups and adds up in the same statement; a report over a year is not fetched line by line.
-- Nothing here posts, and no table, role, permission or table grant is new.

-- 1. The company's day by its own calendar, and the days of its books. No row: not this person's, or no books.
CREATE FUNCTION north_star_internal.ledger_source_days(company uuid, released uuid, pinned_fence bigint, epoch text)
RETURNS TABLE (today date, books_start date, closed_through date)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT north_star_internal.ledger_business_day(company, statement_timestamp()), c.books_start, c.closed_through
    FROM platform.ledger_companies c
    WHERE platform.ledger_report_access(company, released, pinned_fence, epoch)
      AND (c.tenant_id, c.environment_id, c.company_id) =
        (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), company)
      AND c.books_start IS NOT NULL
$$;

-- 2. One row for each posted line. The record an entry came from, and the job a line is for, are told only to a
--    person who may read that type in this company; for another the type reads `hidden`, so that nothing is
--    sorted as if there were none.
CREATE FUNCTION north_star_internal.ledger_source_lines(company uuid, released uuid, pinned_fence bigint, epoch text, since_day date, through_day date)
RETURNS TABLE (row_id text, entry text, day date, code text, account text, kind text, class text, currency text,
  debit numeric, credit numeric, net numeric, how text, takes_back text,
  from_type text, from_record uuid, job_type text, job_record uuid)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
#variable_conflict use_column
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  catalog jsonb; seen text[]; BEGIN
  IF NOT EXISTS (SELECT FROM north_star_internal.ledger_source_days(company, released, pinned_fence, epoch)) THEN
    RAISE EXCEPTION 'ledger.unavailable' USING ERRCODE = '42501'; END IF;
  catalog := north_star_internal.ledger_release_projection(released, 'northstar.compiler:projection-family.query-catalog');
  -- The one plain read of a type, as the drill of the general ledger finds it (ledger_visible_source, 0106).
  SELECT coalesce(array_agg(r.type_id), '{}') INTO seen FROM (
    SELECT q->>'sourceEntityId' AS type_id FROM jsonb_array_elements(catalog->'queries') q
      WHERE q->>'queryType' = 'get' AND q->>'tier' = 'q0' AND q->>'lifecycle' = 'active' AND NOT (q ? 'readModel')
        AND q#>>'{legalEntityScope,cardinality}' = 'exactlyOne' AND q#>>'{filter,kind}' = 'booleanPredicate' AND q#>>'{filter,value}' = 'true'
        AND q->>'sourceEntityId' IN (
          SELECT x.source_type_id FROM platform.ledger_entries x WHERE (x.tenant_id, x.environment_id, x.company_id) = (t, e, company)
            AND x.accounting_date BETWEEN since_day AND through_day AND x.source_type_id IS NOT NULL
          UNION SELECT m->>'entityId' FROM platform.ledger_dimension_sets s CROSS JOIN LATERAL jsonb_array_elements(s.members) m
            WHERE (s.tenant_id, s.environment_id, s.company_id) = (t, e, company))
      GROUP BY 1 HAVING count(*) = 1 AND bool_and(north_star_internal.ledger_may(company, q->>'permissionId', q->>'sourceEntityId'))) r;
  RETURN QUERY
    SELECT x.entry_number || '/' || l.line_number, x.entry_number::text, x.accounting_date, a.account_code, a.account_code || ' ' || a.label,
        split_part(a.kind_role_id, ':role.', 2), k.role_class, l.currency_code, d.debit, d.credit, d.debit - d.credit, x.entry_kind,
        CASE WHEN x.reverses_entry_id IS NOT NULL OR coalesce(x.reason_code, '') IN ('openItem.void', 'openItem.carryInVoid', 'postingRule.reverse')
          THEN 'yes' ELSE 'no' END,
        CASE WHEN x.source_type_id = ANY (seen) THEN x.source_type_id WHEN x.source_type_id IS NOT NULL THEN 'hidden' END,
        CASE WHEN x.source_type_id = ANY (seen) THEN x.record_id END,
        CASE WHEN j.type_id = ANY (seen) THEN j.type_id WHEN j.type_id IS NOT NULL THEN 'hidden' END,
        CASE WHEN j.type_id = ANY (seen) THEN j.record_id END
      FROM platform.ledger_entries x
      JOIN platform.ledger_lines l USING (tenant_id, environment_id, company_id, entry_id, currency_code)
      JOIN platform.ledger_accounts a USING (tenant_id, environment_id, company_id, account_id)
      JOIN platform.ledger_core_roles k ON k.role_id = a.kind_role_id
      JOIN platform.ledger_currencies u ON u.currency_code = l.currency_code
      CROSS JOIN LATERAL (SELECT
        round(CASE l.side WHEN 'D' THEN l.amount ELSE 0 END / 10::numeric ^ u.minor_unit, u.minor_unit) AS debit,
        round(CASE l.side WHEN 'C' THEN l.amount ELSE 0 END / 10::numeric ^ u.minor_unit, u.minor_unit) AS credit) d
      LEFT JOIN LATERAL (SELECT m->>'entityId' AS type_id, (m->>'recordId')::uuid AS record_id
        FROM platform.ledger_dimension_sets s CROSS JOIN LATERAL jsonb_array_elements(s.members) m
        WHERE (s.tenant_id, s.environment_id, s.company_id, s.set_id) = (t, e, company, l.dimension_set_id)
          AND m->>'dimensionId' = 'costObject' LIMIT 1) j ON true
      WHERE (x.tenant_id, x.environment_id, x.company_id) = (t, e, company) AND x.accounting_date BETWEEN since_day AND through_day; END $$;

-- 3. What every account holds at the end of a day, summed from the lines themselves and apart from the second
--    function, so that a start, a movement and an end check each other. `this_year` says whether what an income
--    or a cost account holds is of the fiscal year of that day, or of the years before it (earnings not closed).
CREATE FUNCTION north_star_internal.ledger_source_balances(company uuid, released uuid, pinned_fence bigint, epoch text, through_day date)
RETURNS TABLE (row_id text, code text, account text, kind text, class text, currency text,
  debit numeric, credit numeric, net numeric, this_year text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
#variable_conflict use_column
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); fiscal date; BEGIN
  IF NOT EXISTS (SELECT FROM north_star_internal.ledger_source_days(company, released, pinned_fence, epoch)) THEN
    RAISE EXCEPTION 'ledger.unavailable' USING ERRCODE = '42501'; END IF;
  SELECT north_star_internal.ledger_fiscal_start(through_day, c.fiscal_month) INTO fiscal
    FROM north_star_internal.calendar_for_civil_day(t, e, company, through_day) c;
  RETURN QUERY
    SELECT a.account_id || '/' || h.currency_code || '/' || h.this_year, a.account_code, a.account_code || ' ' || a.label,
        split_part(a.kind_role_id, ':role.', 2), k.role_class, h.currency_code,
        round(h.debit / 10::numeric ^ u.minor_unit, u.minor_unit), round(h.credit / 10::numeric ^ u.minor_unit, u.minor_unit),
        round((h.debit - h.credit) / 10::numeric ^ u.minor_unit, u.minor_unit), h.this_year
      FROM (SELECT l.account_id, l.currency_code, sum(CASE l.side WHEN 'D' THEN l.amount::numeric ELSE 0 END) AS debit,
          sum(CASE l.side WHEN 'C' THEN l.amount::numeric ELSE 0 END) AS credit,
          CASE WHEN r.role_class NOT IN ('income', 'expense') OR x.accounting_date >= fiscal THEN 'yes' ELSE 'no' END AS this_year
        FROM platform.ledger_entries x JOIN platform.ledger_lines l USING (tenant_id, environment_id, company_id, entry_id, currency_code)
        JOIN platform.ledger_accounts o USING (tenant_id, environment_id, company_id, account_id)
        JOIN platform.ledger_core_roles r ON r.role_id = o.kind_role_id
        WHERE (x.tenant_id, x.environment_id, x.company_id) = (t, e, company) AND x.accounting_date <= through_day
        GROUP BY 1, 2, 5) h
      JOIN platform.ledger_accounts a ON (a.tenant_id, a.environment_id, a.company_id, a.account_id) = (t, e, company, h.account_id)
      JOIN platform.ledger_core_roles k ON k.role_id = a.kind_role_id
      JOIN platform.ledger_currencies u ON u.currency_code = h.currency_code; END $$;
REVOKE ALL ON FUNCTION north_star_internal.ledger_source_days(uuid, uuid, bigint, text),
  north_star_internal.ledger_source_lines(uuid, uuid, bigint, text, date, date),
  north_star_internal.ledger_source_balances(uuid, uuid, bigint, text, date) FROM PUBLIC;
-- The role a page's rows are read as groups them; the functions above decide what it is given.
GRANT EXECUTE ON FUNCTION north_star_internal.ledger_source_days(uuid, uuid, bigint, text),
  north_star_internal.ledger_source_lines(uuid, uuid, bigint, text, date, date),
  north_star_internal.ledger_source_balances(uuid, uuid, bigint, text, date) TO north_star_module_runtime;

-- 4. The items of a company whose lots have a last good day: a list by days says how many lots have none.
CREATE FUNCTION north_star_internal.stock_dated_items(company uuid) RETURNS SETOF uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT p.item_id FROM platform.stock_parts_on(company) p WHERE p.part = 'lotExpiry' AND p.item_id IS NOT NULL
$$;
REVOKE ALL ON FUNCTION north_star_internal.stock_dated_items(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION north_star_internal.stock_dated_items(uuid) TO north_star_module_runtime;

-- 5. The cash flow statement written by hand (0310) goes: a report of the company takes its place.
DROP FUNCTION platform.ledger_cash_flow_page(uuid, uuid, bigint, text, date, date);

-- 6. Such a report stays closed in the real sign-in until a ruling names it: STAFF_PARTS_CLOSED in
--    staff-review-kinds.ts holds the same. 0378's text, one line more.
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
      -- SMALL-GAPS-275: what is still to bill, on one list; a number an action gives.
      ('declareDocumentGeneration','$.**.kind ? (@ == "ready")'),
      ('declareNumbering','$.**.onMoves'),
      -- START-UNDO-1: one yes that calls off all that a press made.
      ('declareDocumentGeneration','$.**.kind ? (@ == "takeBack")'),
      -- LINES-MOVE-1: lines with their hours and held stock on another record.
      ('declareDocumentGeneration','$.**.kind ? (@ == "moveLines")'),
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
      -- FEE-AT-28-1: a fee charged once, billed with the first bill of its time.
      ('addRatePlanVersion','$.**.orWith'),
      ('bindRatePlan','$.**.pricedBy'),
      ('bindRatePlan','$.**.gaps'),
      ('bindRatePlan','$.**.within'),
      ('bindRatePlan','$.**.rhythm'),
      ('guardMove','$.**.kind ? (@ == "creditLimit")'),
      -- SMALL-GAPS-275: whom and what a record is agreed for.
      ('guardMove','$.**.kind ? (@ == "linkedActive")'),
      ('guardMove','$.**.kind ? (@ == "linksAgree")'),
      -- JOB-GAPS-276: what an action needs on the record, and the amounts a fill copies.
      ('guardMove','$.**.kind ? (@ == "hasLine")'),
      ('guardMove','$.**.kind ? (@ == "numberGiven")'),
      ('guardMove','$.**.kind ? (@ == "filesGiven")'),
      ('declareLineFill','$.**.amounts'),
      -- SELL-HOME-1: what may be sold or written off, and how its stock leaves.
      ('guardMove','$.**.nobodyHas'),
      ('guardMove','$.**.stockLeaves'),
      -- PAPERS-LINKED-1: what stands on linked records, printed.
      ('addDocumentTemplateRevision','$.**.kind ? (@ == "linkedTable")'),
      ('addDocumentTemplateRevision','$.**.kind ? (@ == "worked")'),
      -- PAPER-NAMES-1: a field of a linked record, printed.
      ('addDocumentTemplateRevision','$.**.via'),
      ('addReportRevision','$.**.kind ? (@ == "chart")'),
      ('addMeasureRevision','$.**.kind ? (@ == "chart")'),
      -- REPORT-OPENS-1: grouped by the record a paper was raised from.
      ('addReportRevision','$.**.raised'),
      ('addReportRevision','$.**.booked'),
      ('addMeasureRevision','$.**.raised'),
      ('addMeasureRevision','$.**.booked'),
      ('addBookingSlotTasks','$.**.corrections'),
      ('addBookingSlotTasks','$.**.dates'),
      -- EXCHANGE-ASKS-1: what an exchange asks, and the record it is written down as.
      ('addBookingSlotTasks','$.**.asks'),
      ('addBookingSlotTasks','$.**.placeChanges'),
      -- KIND-COUNT-1: what is booked by its name is asked for by kind too.
      ('addBookingSlotTasks','$.**.byKind'),
      ('saveListView','$.**.link'),
      ('addDerivedValue','$.**.kind ? (@ == "made")'),
      -- BILL-PRICE-1: a bill at another price than its goods came in at.
      ('declareStockCosts','$.**.billPrice'),
      -- PRICE-LIST-ANY-1: a formula over amounts people typed on saved records.
      ('addDerivedValue','$.**.savedRecords'),
      -- BATCH-276: a credit that lowers the account each of its lines was billed to.
      ('declareOpenItem','$.**.eachAccount'),
      -- PARTS-BY-SECTION-1: an action that waits for the record a line stands on.
      ('guardMove','$.**.throughLines'),
      -- LOST-UNIT-2: a loss, and what an action does on the day, on another record and back.
      ('addBookingSlotTasks','$.**.losses'),
      ('extendLifecycle','$.**.asks'),
      ('extendLifecycle','$.**.right'),
      ('addLinkedStep','$.**.booked'),
      ('addLinkedStep','$.**.onDay'),
      ('addLinkedStep','$.**.addLine'),
      ('addLinkedStep','$.**.whenNothing'),
      ('addLinkedStep','$.**.undoes'),
      ('addLinkedStep','$.**.above'),
      -- RENT-STOPS-1: that it was collected, both moments put right, and a record that follows the stop.
      ('addBookingSlotTasks','$.**.moments'),
      ('declareFollower','$.**.stopOf'),
      -- FACTS-OF-DATES-1: months, weeks and days between two dates; a condition on a link.
      ('addDerivedValue','$.**.kind ? (@ == "booking")'),
      ('addDerivedValue','$.**.kind ? (@ == "calendarCount")'),
      ('addValidation','$.**.whenThen'),
      ('guardMove','$.**.kind ? (@ == "whenThen")'),
      ('declareDocumentGeneration','$.**.kind ? (@ == "condition")'),
      -- LINES-FOLLOW-1: held and taken stock that follows a changed line; an item chosen later.
      ('extendLifecycle','$.**.linesFollow'),
      ('extendLifecycle','$.**.itemLater'),
      -- STAGE-BILLS-1: an agreed total, what waits, a difference and a deposit that follows.
      ('declareDocumentGeneration','$.**.kind ? (@ == "rules")'),
      -- SMART-LIST-1: a view that compares days, numbers and amounts.
      ('saveListView','$.**.conditions'),
      -- BOOKS-REPORT-1: a report on what an engine lists.
      ('addReportRevision','$.**.sourceId')
    ) closed(kind,part) WHERE closed.kind=member->>'kind' AND jsonb_path_exists(member,closed.part::jsonpath))
$$;
