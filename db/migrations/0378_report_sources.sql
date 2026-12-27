-- BOOKS-REPORT-1: the posted books as rows that any report can read. Two functions that only read: the
-- lines of the entries of a period, and what each account holds at the end of a day. Both ask the gate of
-- the statements first (ledger_report_access): one company, the pinned release, the live policy, the
-- person's own right to the journal. More rows than asked for is an answer of its own, never a part.
-- Nothing here posts, and no table, role, permission or table grant is new.

-- 1. One row for each posted line, day by day. `touching` keeps the entries that have a line on an account
--    of one of those kinds, whole: a report sorts money by what stands against it. The record an entry came
--    from, and the job it is for, are told only to a person who may read that type in this company; for
--    another the row says that there is one (`hidden`), so that nothing is sorted as if there were none.
CREATE FUNCTION platform.ledger_source_lines(company uuid, released uuid, pinned_fence bigint, epoch text,
  since_day date, through_day date, touching text[], most integer)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  catalog jsonb; answer jsonb; BEGIN
  IF platform.ledger_report_access(company, released, pinned_fence, epoch) IS NOT TRUE THEN RETURN NULL; END IF;
  IF since_day IS NULL OR through_day IS NULL OR NOT isfinite(since_day) OR NOT isfinite(through_day)
     OR since_day > through_day OR most IS NULL OR most NOT BETWEEN 1 AND 20000
     OR NOT EXISTS (SELECT FROM platform.ledger_companies c
       WHERE (c.tenant_id, c.environment_id, c.company_id) = (t, e, company) AND c.books_start IS NOT NULL) THEN RETURN NULL; END IF;
  catalog := north_star_internal.ledger_release_projection(released, 'northstar.compiler:projection-family.query-catalog');
  WITH touched AS (
    SELECT a.account_id FROM platform.ledger_accounts a WHERE (a.tenant_id, a.environment_id, a.company_id) = (t, e, company)
      AND split_part(a.kind_role_id, ':role.', 2) = ANY (touching)
  ), read AS MATERIALIZED (
    SELECT x.entry_number, x.accounting_date, l.line_number, l.account_id, l.currency_code, l.side, l.amount, l.dimension_set_id,
        x.entry_kind, x.source_type_id, x.record_id,
        x.reverses_entry_id IS NOT NULL OR coalesce(x.reason_code, '') IN ('openItem.void', 'openItem.carryInVoid', 'postingRule.reverse') AS mirror
      FROM platform.ledger_entries x JOIN platform.ledger_lines l USING (tenant_id, environment_id, company_id, entry_id, currency_code)
      WHERE (x.tenant_id, x.environment_id, x.company_id) = (t, e, company) AND x.accounting_date BETWEEN since_day AND through_day
        AND (touching IS NULL OR EXISTS (SELECT FROM platform.ledger_lines o JOIN touched USING (account_id)
          WHERE (o.tenant_id, o.environment_id, o.entry_id) = (t, e, x.entry_id)))
      LIMIT most + 1
  ), jobs AS (
    SELECT s.set_id, m->>'entityId' AS type_id, m->>'recordId' AS record_id
      FROM platform.ledger_dimension_sets s CROSS JOIN LATERAL jsonb_array_elements(s.members) m
      WHERE (s.tenant_id, s.environment_id, s.company_id) = (t, e, company) AND m->>'dimensionId' = 'costObject'
        AND s.set_id IN (SELECT r.dimension_set_id FROM read r)
  ), types AS MATERIALIZED (
    -- The one plain read of a type, as the drill of the general ledger finds it (ledger_visible_source, 0106).
    SELECT n.type_id, coalesce((SELECT count(*) = 1 AND bool_and(north_star_internal.ledger_may(company, q->>'permissionId', n.type_id))
        FROM jsonb_array_elements(catalog->'queries') q WHERE q->>'sourceEntityId' = n.type_id AND q->>'queryType' = 'get'
          AND q->>'tier' = 'q0' AND q->>'lifecycle' = 'active' AND NOT (q ? 'readModel')
          AND q#>>'{legalEntityScope,cardinality}' = 'exactlyOne' AND q#>>'{filter,kind}' = 'booleanPredicate'
          AND q#>>'{filter,value}' = 'true'), false) AS seen
      FROM (SELECT source_type_id AS type_id FROM read WHERE source_type_id IS NOT NULL UNION SELECT j.type_id FROM jobs j) n
  )
  SELECT CASE WHEN (SELECT count(*) FROM read) > most THEN '{"kind":"narrow"}'::jsonb
    ELSE jsonb_build_object('kind', 'lines', 'rows', coalesce((SELECT jsonb_agg(jsonb_build_object(
        'entry', r.entry_number::text, 'day', to_char(r.accounting_date, 'YYYY-MM-DD'), 'code', a.account_code, 'label', a.label,
        'role', a.kind_role_id, 'class', k.role_class, 'currency', r.currency_code, 'minorUnit', u.minor_unit, 'side', r.side,
        'amount', r.amount::text, 'how', r.entry_kind, 'back', r.mirror,
        'from', CASE WHEN r.source_type_id IS NULL THEN NULL WHEN f.seen THEN jsonb_build_array(r.source_type_id, r.record_id)
          ELSE '"hidden"'::jsonb END,
        'job', CASE WHEN j.set_id IS NULL THEN NULL WHEN g.seen THEN jsonb_build_array(j.type_id, j.record_id)
          ELSE '"hidden"'::jsonb END) ORDER BY r.entry_number, r.line_number)
      FROM read r JOIN platform.ledger_accounts a ON (a.tenant_id, a.environment_id, a.company_id, a.account_id) = (t, e, company, r.account_id)
      JOIN platform.ledger_core_roles k ON k.role_id = a.kind_role_id
      JOIN platform.ledger_currencies u ON u.currency_code = r.currency_code
      LEFT JOIN types f ON f.type_id = r.source_type_id
      LEFT JOIN jobs j ON j.set_id = r.dimension_set_id
      LEFT JOIN types g ON g.type_id = j.type_id), '[]')) END INTO answer;
  RETURN answer; END $$;

-- 2. What every account holds at the end of a day, summed from the lines themselves and apart from the
--    first function, so that a start, a movement and an end check each other. Without a day: today, by the
--    company's own calendar. Asked for no row at all, it says only the days the books know.
CREATE FUNCTION platform.ledger_source_balances(company uuid, released uuid, pinned_fence bigint, epoch text, through_day date, most integer)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  today date; books date; closed date; meta jsonb; answer jsonb; BEGIN
  IF platform.ledger_report_access(company, released, pinned_fence, epoch) IS NOT TRUE THEN RETURN NULL; END IF;
  SELECT c.books_start, c.closed_through INTO books, closed FROM platform.ledger_companies c
    WHERE (c.tenant_id, c.environment_id, c.company_id) = (t, e, company);
  today := north_star_internal.ledger_business_day(company, statement_timestamp());
  through_day := coalesce(through_day, today);
  IF books IS NULL OR NOT isfinite(through_day) OR most IS NULL OR most NOT BETWEEN 0 AND 20000 THEN RETURN NULL; END IF;
  meta := jsonb_build_object('kind', 'balances', 'today', to_char(today, 'YYYY-MM-DD'), 'day', to_char(through_day, 'YYYY-MM-DD'),
    'booksStart', to_char(books, 'YYYY-MM-DD'), 'closedThrough', to_char(closed, 'YYYY-MM-DD'), 'rows', '[]'::jsonb);
  IF most = 0 THEN RETURN meta; END IF;
  WITH held AS MATERIALIZED (
    SELECT l.account_id, l.currency_code, sum(CASE l.side WHEN 'D' THEN l.amount::numeric ELSE 0 END) AS debit,
        sum(CASE l.side WHEN 'C' THEN l.amount::numeric ELSE 0 END) AS credit
      FROM platform.ledger_entries x JOIN platform.ledger_lines l USING (tenant_id, environment_id, company_id, entry_id, currency_code)
      WHERE (x.tenant_id, x.environment_id, x.company_id) = (t, e, company) AND x.accounting_date <= through_day
      GROUP BY 1, 2 LIMIT most + 1
  )
  SELECT CASE WHEN (SELECT count(*) FROM held) > most THEN '{"kind":"narrow"}'::jsonb
    ELSE meta || jsonb_build_object('rows', coalesce((SELECT jsonb_agg(jsonb_build_object('code', a.account_code, 'label', a.label, 'role', a.kind_role_id,
          'class', k.role_class, 'currency', h.currency_code, 'minorUnit', u.minor_unit, 'debit', h.debit::text, 'credit', h.credit::text)
          ORDER BY h.currency_code COLLATE "C", a.account_code COLLATE "C")
        FROM held h JOIN platform.ledger_accounts a ON (a.tenant_id, a.environment_id, a.company_id, a.account_id) = (t, e, company, h.account_id)
        JOIN platform.ledger_core_roles k ON k.role_id = a.kind_role_id
        JOIN platform.ledger_currencies u ON u.currency_code = h.currency_code), '[]')) END INTO answer;
  RETURN answer; END $$;
REVOKE ALL ON FUNCTION platform.ledger_source_lines(uuid, uuid, bigint, text, date, date, text[], integer),
  platform.ledger_source_balances(uuid, uuid, bigint, text, date, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.ledger_source_lines(uuid, uuid, bigint, text, date, date, text[], integer),
  platform.ledger_source_balances(uuid, uuid, bigint, text, date, integer) TO north_star_runtime;

-- 3. Such a report stays closed in the real sign-in until a ruling names it: STAFF_PARTS_CLOSED in
--    staff-review-kinds.ts holds the same. 0372's text, one line more.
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
      -- BOOKS-REPORT-1: a report over what an engine lists: the books, the stock.
      ('addReportRevision','$.**.sourceId'),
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
      ('declareDocumentGeneration','$.**.kind ? (@ == "rules")')
    ) closed(kind,part) WHERE closed.kind=member->>'kind' AND jsonb_path_exists(member,closed.part::jsonpath))
$$;
