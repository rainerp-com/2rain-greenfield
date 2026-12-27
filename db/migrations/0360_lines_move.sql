-- LINES-MOVE-1 (docs/execution/packets/LINES-MOVE-1.md): chosen lines of a record go to another open
-- record of the same type, or into a new one, and come back while nothing has happened since.
--
-- 1. lines_move_facts: what stands on lines, and on the records they belong to, in the engines that keep
--    it in tables of their own: a clock that runs or ran, a bill or a draft of one, charges by a price
--    rule, a signature or a customer's answer, an approval that waits, a booking, goods in custody,
--    quantities another record counted, and what a button made from them. It answers with a kind and a count, never with an amount, a
--    name or a person: who may read more reads it through the reads that decide that. Which kinds stop
--    a move and which go along is the caller's to say (lines-moved.ts).
-- 2. lines_moved_last: the last move or taken-back move of one button on one record, from the change
--    document that the press left on both records (0098). No table of its own.
-- 3. lines_move_cost: what was booked for lines from stock, to whoever may see what items cost; it stays
--    where it was booked. It reads by line_cost_events (0334).
-- 4. lines_stand_elsewhere: the records that hold lines now which left these ones by such a move. A record a
--    button made is not over for its source while one of them stands: docgen_raised_over (0308) keeps its
--    text under the name docgen_raised_ended and is asked with that beside it, so its three callers are
--    asked it without being stated again.
-- 5. staff_member_closed_part and staff_part_waits, each from its last text (0358): the button stays
--    closed for a signed-in owner until their own review.
--    staff-review-kinds.ts holds the same.
-- The new functions only read, in the trusted tenant and environment and the company the server names.
-- No table, right, role or grant to a person; one index, to find what was made from a line.
CREATE INDEX docgen_raised_records_line ON platform.docgen_raised_records
  (tenant_id, environment_id, source_line_id) WHERE released_at IS NULL AND source_line_id IS NOT NULL;
CREATE FUNCTION platform.lines_move_facts(company uuid, entities text[], records uuid[])
RETURNS TABLE (record uuid, what text, many bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); BEGIN
  IF t IS NULL OR e IS NULL OR company IS NULL
    OR cardinality(entities) IS DISTINCT FROM cardinality(records) OR cardinality(records) > 2000
    THEN RAISE EXCEPTION 'linesMove.unbound'; END IF;
  RETURN QUERY WITH asked AS MATERIALIZED (SELECT DISTINCT a.entity, a.id FROM unnest(entities, records) a(entity, id)),
  raised AS (
    SELECT a.id, 'made' AS what, d.target_entity_id, d.target_record_id FROM asked a JOIN platform.docgen_raised_records d
        ON (d.tenant_id, d.environment_id, d.legal_entity_id, d.source_line_id) = (t, e, company, a.id) AND d.released_at IS NULL
    UNION ALL SELECT a.id, 'raised', d.target_entity_id, d.target_record_id FROM asked a JOIN platform.docgen_raised_records d
        ON (d.tenant_id, d.environment_id, d.legal_entity_id, d.source_record_id) = (t, e, company, a.id) AND d.released_at IS NULL),
  found(id, what) AS (
    SELECT a.id, CASE WHEN h.ended_at IS NULL THEN 'running' ELSE 'clocked' END FROM asked a JOIN platform.time_entry_heads h
        ON (h.tenant_id, h.environment_id, h.entity_id, h.record_id, h.company_id) = (t, e, a.entity, a.id, company) AND h.state <> 'void'
    UNION ALL SELECT a.id, 'worked' FROM asked a JOIN platform.work_log_entries w
        ON (w.tenant_id, w.environment_id, w.entity_id, w.record_id) = (t, e, a.entity, a.id)
    -- On a draft or an issued bill, and charged by a price rule.
    UNION ALL SELECT a.id, 'billed' FROM asked a JOIN platform.open_item_supplied_lines s
        ON (s.tenant_id, s.environment_id, s.legal_entity_id) = (t, e, company) AND s.released_at IS NULL
       AND s.sources @> jsonb_build_array(jsonb_build_object('entityId', a.entity, 'recordId', a.id::text))
    -- A bill's own line that a button drafted: its claim names that bill for good (0082).
    UNION ALL SELECT a.id, 'billed' FROM asked a JOIN platform.open_item_supplied_lines s
        ON (s.tenant_id, s.environment_id, s.legal_entity_id, s.line_id) = (t, e, company, a.id) AND s.released_at IS NULL
    UNION ALL SELECT a.id, 'billed' FROM asked a JOIN platform.billing_charge_sets c
        ON (c.tenant_id, c.environment_id, c.legal_entity_id, c.service_entity, c.service_record) = (t, e, company, a.entity, a.id)
    UNION ALL SELECT a.id, 'billed' FROM asked a JOIN platform.billing_service_coverage c
        ON (c.tenant_id, c.environment_id, c.legal_entity_id, c.service_entity, c.service_record) = (t, e, company, a.entity, a.id)
    -- What a customer signed or answered stands for the lines as they were.
    UNION ALL SELECT a.id, 'signed' FROM asked a JOIN platform.signature_obligations s
        ON (s.tenant_id, s.environment_id, s.company_id, s.entity_id, s.record_id) = (t, e, company, a.entity, a.id)
     WHERE s.status = 'complete'
    UNION ALL SELECT a.id, 'signed' FROM asked a JOIN platform.contact_decisions d
        ON (d.tenant_id, d.environment_id, d.company_id, d.entity_id, d.record_id) = (t, e, company, a.entity, a.id)
    -- One that is still open asks for the lines as they are.
    UNION ALL SELECT a.id, 'asked' FROM asked a JOIN platform.signature_obligations s
        ON (s.tenant_id, s.environment_id, s.company_id, s.entity_id, s.record_id) = (t, e, company, a.entity, a.id)
     WHERE s.status = 'open'
    UNION ALL SELECT a.id, 'approval' FROM asked a JOIN platform.record_move_approvals p
        ON (p.tenant_id, p.environment_id) = (t, e) AND p.status IN ('PENDING', 'APPROVED')
       AND ((p.record_type, p.record_id) = (a.entity, a.id) OR (p.target_type, p.target_id) = (a.entity, a.id))
    UNION ALL SELECT a.id, 'booked' FROM asked a JOIN platform.booking_owner_cursors o
        ON (o.tenant_id, o.environment_id, o.entity_id, o.record_id, o.company_id) = (t, e, a.entity, a.id, company)
      JOIN platform.booking_commitments b ON (b.tenant_id, b.environment_id, b.owner_key) = (t, e, o.owner_key)
     WHERE b.parent_id IS NULL
    UNION ALL SELECT a.id, 'custody' FROM asked a JOIN platform.custody_events x
        ON (x.tenant_id, x.environment_id, x.legal_entity_id) = (t, e, company) AND a.id IN (x.source_id, x.line_id)
    -- Stock that moved for the line itself, and what a receipt or a delivery counted against it.
    UNION ALL SELECT a.id, 'stock' FROM asked a JOIN platform.inventory_movement_facts m
        ON (m.tenant_id, m.environment_id, m.company_id) = (t, e, company) AND a.id IN (m.source_line_id, m.cost_object_record_id)
    UNION ALL SELECT a.id, 'counted' FROM asked a JOIN platform.progress_allocations m
        ON (m.tenant_id, m.environment_id, m.company_id) = (t, e, company) AND a.id IN (m.source_line_id, m.target_line_id)
    UNION ALL SELECT a.id, 'posted' FROM asked a JOIN platform.ledger_entries l
        ON (l.tenant_id, l.environment_id, l.company_id, l.record_id) = (t, e, company, a.id)
    -- What a button made from the line, while it stands: the once-store (0160) knows the line by its record
    -- too, so on another record the same button would make it again. And what was made from a record itself.
    UNION ALL SELECT r.id, r.what FROM raised r
      JOIN (SELECT x.target_entity_id AS made_type, north_star_internal.docgen_raised_over(x.target_entity_id, array_agg(DISTINCT x.target_record_id)) AS ended
              FROM raised x GROUP BY x.target_entity_id) o ON o.made_type = r.target_entity_id
     WHERE NOT r.target_record_id = ANY (o.ended))
  SELECT f.id, f.what, count(*) FROM found f GROUP BY f.id, f.what ORDER BY f.id, f.what; END $$;
REVOKE ALL ON FUNCTION platform.lines_move_facts(uuid,text[],uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.lines_move_facts(uuid,text[],uuid[]) TO north_star_runtime;

CREATE FUNCTION platform.lines_moved_last(entity text, record uuid, operation text)
RETURNS TABLE (kept jsonb, moved_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT change->'newState'->'value', d.recorded_at
    FROM platform.trust_business_change_documents d
   CROSS JOIN LATERAL jsonb_array_elements(d.changes) change
   WHERE d.tenant_id = north_star_internal.trusted_tenant_id()
     AND d.environment_id = north_star_internal.trusted_environment_id()
     AND d.record_type = entity AND d.record_id = record::text
     AND d.action_id = operation AND change->>'fieldId' = 'linesMoved'
   ORDER BY d.stored_order DESC LIMIT 1
$$;
REVOKE ALL ON FUNCTION platform.lines_moved_last(text,uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.lines_moved_last(text,uuid,text) TO north_star_runtime;

-- [{line, currency, amount}]; null for whoever may not see what items cost.
CREATE FUNCTION platform.lines_move_cost(released uuid, company uuid, host text, slip_line_entity text, slip_table text, slip_column text, lines uuid[])
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE told jsonb := '[]'; line uuid; own jsonb; BEGIN
  IF north_star_internal.trusted_tenant_id() IS NULL OR company IS NULL OR cardinality(lines) > 2000
    OR slip_table !~ '^[a-z][a-z0-9_]{0,62}$' OR slip_column !~ '^[a-z][a-z0-9_]{0,62}$' THEN RAISE EXCEPTION 'linesMove.unbound'; END IF;
  IF NOT (north_star_internal.stock_cost_right(company, released) AND north_star_internal.stock_cost_reads(company, released, host)) THEN RETURN NULL; END IF;
  FOREACH line IN ARRAY lines LOOP
    SELECT coalesce(jsonb_agg(jsonb_build_object('line', line, 'currency', c.currency,
        'amount', round(c.minor / power(10::numeric, c.digits), c.digits)::text) ORDER BY c.currency), '[]') INTO own
      FROM (SELECT v.currency, max(v.digits) AS digits, sum(v.minor) AS minor
        FROM north_star_internal.line_cost_events(company, slip_line_entity, slip_table, slip_column, ARRAY[line]) v
        WHERE NOT v.waits GROUP BY 1 HAVING sum(v.minor) <> 0) c;
    told := told || own; END LOOP;
  RETURN told; END $$;
REVOKE ALL ON FUNCTION platform.lines_move_cost(uuid,uuid,text,text,text,text,uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.lines_move_cost(uuid,uuid,text,text,text,text,uuid[]) TO north_star_runtime;

ALTER FUNCTION north_star_internal.docgen_raised_over(text,uuid[]) RENAME TO docgen_raised_ended;
CREATE FUNCTION north_star_internal.lines_stand_elsewhere(target_entity text, records uuid[])
RETURNS TABLE (record uuid, other uuid)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  plan jsonb; gone record; tab text; col text; BEGIN
  IF t IS NULL OR e IS NULL THEN RAISE EXCEPTION 'linesMove.unbound'; END IF;
  FOR gone IN SELECT d.record_id::uuid AS source, l->>'table' AS relation, array_agg(DISTINCT (l->>'id')::uuid) AS ids
      FROM platform.trust_business_change_documents d
     CROSS JOIN LATERAL jsonb_array_elements(d.changes) change
     CROSS JOIN LATERAL jsonb_array_elements((change->'newState'->>'value')::jsonb->'lines') l
     WHERE (d.tenant_id, d.environment_id, d.record_type) = (t, e, target_entity) AND d.record_id = ANY (records::text[])
       AND change->>'fieldId' = 'linesMoved' AND (change->'newState'->>'value')::jsonb->>'side' = 'from'
     GROUP BY 1, 2 LOOP
    plan := coalesce(plan, platform.document_storage(t, e));
    SELECT v->>'physicalTableName', r#>>'{relationColumn,physicalName}' INTO tab, col
      FROM jsonb_array_elements(plan->'relations') r JOIN jsonb_array_elements(plan->'entities') v ON v->>'entityId' = r->>'sourceEntityId'
     WHERE r->>'relationId' = gone.relation AND r->>'targetEntityId' = target_entity;
    -- A line table that is gone holds no line that stands.
    CONTINUE WHEN tab IS NULL OR col IS NULL;
    RETURN QUERY EXECUTE format('SELECT DISTINCT $3, l.%1$I FROM north_star_module.%2$I l
        WHERE (l.tenant_id, l.environment_id) = ($1, $2) AND l.record_id = ANY ($4) AND l.archived_at IS NULL AND l.%1$I <> $3
          AND NOT l.%1$I = ANY (north_star_internal.docgen_raised_ended($5, ARRAY[l.%1$I]))', col, tab)
      USING t, e, gone.source, gone.ids, target_entity; END LOOP; END $$;
REVOKE ALL ON FUNCTION north_star_internal.lines_stand_elsewhere(text,uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION north_star_internal.lines_stand_elsewhere(text,uuid[]) TO north_star_runtime, north_star_module_runtime;
CREATE FUNCTION north_star_internal.docgen_raised_over(target_entity text, targets uuid[]) RETURNS uuid[]
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(array_agg(x), ARRAY[]::uuid[]) FROM unnest(north_star_internal.docgen_raised_ended(target_entity, targets)) x
   WHERE NOT EXISTS (SELECT FROM north_star_internal.lines_stand_elsewhere(target_entity, ARRAY[x]))
$$;
REVOKE ALL ON FUNCTION north_star_internal.docgen_raised_over(text,uuid[]) FROM PUBLIC;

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
      ('declareDocumentGeneration','$.**.kind ? (@ == "condition")')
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
    -- corrected time, which only "Correct time" writes. SMALL-GAPS-275: nor the list of what is
    -- ready to bill. START-UNDO-1: nor a button that undoes a press.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareDocumentGeneration").**
      ? (exists(@.perLinked) || exists(@.share) || exists(@.mark) || exists(@.moments)
        || @.kind == "unusedTime" || @.kind == "correctedTime"
        || @.kind == "ready" || @.kind == "takeBack" || @.kind == "condition"
        || @.kind == "moveLines")')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "addBookingSlotTasks").**
      ? (exists(@.downTime) || exists(@.chargeStop) || exists(@.corrections) || exists(@.dates)
        || exists(@.asks) || exists(@.placeChanges) || exists(@.losses) || exists(@.byKind) || exists(@.moments))')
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
    -- BATCH-276: nor a credit line by line of a supplier's bill, or of an invoice whose lines choose their account.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareOpenItem").creditsLines.eachAccount')
    -- LINK-DAYS-1: a customer link that stays open for days.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareCustomerLink" && @.maximumLifetimeHours > 24)')
$$;
