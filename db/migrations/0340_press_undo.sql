-- START-UNDO-1 (docs/execution/packets/START-UNDO-1.md): a button that takes back all that one press
-- made, while nothing has happened with it.
--
-- 1. press_made: which presses of one button or action on one record made records, newest first, and
--    all that each of them did, from what a press stores already: the once-store of a button (0160,
--    0274) names the press, the occurrences of its transaction (0070, 0075) what was made and moved in
--    it, the change documents of the same transaction (0098) whatever else it did. Nothing is left
--    out: what is no creation in this company and no move of the pressed record is told as "also".
-- 2. press_touched: what has happened since with records, for the engines that keep it in tables of
--    their own. It answers with counts, never with a figure, a name or a person: who may read more
--    reads it through the reads that decide that. Links between records are asked by the caller. Which
--    table is asked, and why another is not, stands in test/architecture/press-undo-tables.test.ts.
-- 3. staff_member_closed_part (0335's text) and staff_part_waits (0332's), each its last: the button stays
--    closed for a signed-in owner until its own review. staff-review-kinds.ts holds the same.
-- Both new functions only read, in the trusted tenant and environment and the company named by the
-- server. No table, right, role or grant to a person; two indexes, to find a press by its record
-- and by its transaction.
CREATE INDEX record_creation_occurrences_made_idx ON platform.record_creation_occurrences
  (tenant_id, environment_id, record_id) WHERE kind = 'created';
CREATE INDEX trust_business_change_documents_writer_idx ON platform.trust_business_change_documents
  (tenant_id, environment_id, writer_xid) WHERE writer_xid IS NOT NULL;

-- act: 'made', a record of this company; 'pressed', the pressed record's own move by this action, with
-- its stages; 'also', anything else. `sources`: the records the button may stand on; for a button that
-- makes one for each linked record, those that link to the pressed one.
CREATE FUNCTION platform.press_made(company uuid, pressed uuid, operation text, sources uuid[])
RETURNS TABLE (press text, act text, entity text, record text, from_stage text, to_stage text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  WITH at AS (SELECT north_star_internal.trusted_tenant_id() AS t, north_star_internal.trusted_environment_id() AS e),
  raised AS (
    SELECT o.writer_xid, d.request_key FROM at
      JOIN platform.docgen_raised_records d
        ON (d.tenant_id, d.environment_id, d.legal_entity_id, d.operation_id) = (at.t, at.e, company, operation)
       AND d.source_record_id = ANY (sources)
      JOIN platform.record_creation_occurrences o
        ON (o.tenant_id, o.environment_id, o.record_type, o.record_id, o.company_id, o.kind)
         = (at.t, at.e, d.target_entity_id, d.target_record_id, company, 'created')),
  presses AS (
    SELECT r.writer_xid FROM raised r
    UNION
    SELECT o.writer_xid FROM at JOIN platform.record_creation_occurrences o
        ON (o.tenant_id, o.environment_id, o.record_id, o.company_id, o.action_id, o.kind)
         = (at.t, at.e, pressed, company, operation, 'transitioned')
    ORDER BY 1 DESC LIMIT 20),
  happened AS (
    SELECT p.writer_xid, o.kind, o.record_type, o.record_id, o.company_id, o.action_id, o.request_id, o.from_state, o.to_state
      FROM at CROSS JOIN presses p
      JOIN platform.record_creation_occurrences o
        ON (o.tenant_id, o.environment_id, o.writer_xid) = (at.t, at.e, p.writer_xid)
     WHERE o.kind IN ('created', 'transitioned')),
  own AS (SELECT DISTINCT h.writer_xid, h.record_type, h.record_id FROM happened h
    WHERE h.kind = 'created' AND h.company_id = company)
  SELECT o.writer_xid::text, 'made', o.record_type, o.record_id::text, NULL, NULL FROM own o
  UNION
  SELECT h.writer_xid::text, CASE WHEN h.record_id = pressed AND h.action_id = operation AND h.kind = 'transitioned'
           THEN 'pressed' ELSE 'also' END, h.record_type, h.record_id::text, h.from_state, h.to_state
    FROM happened h
   WHERE NOT EXISTS (SELECT FROM own WHERE (own.writer_xid, own.record_type, own.record_id) = (h.writer_xid, h.record_type, h.record_id))
  UNION
  -- Whatever else left a document. A command that only makes records may leave its own on the record it
  -- started from, and the press leaves its own on the pressed record.
  SELECT c.writer_xid::text, 'also', c.record_type, c.record_id, NULL, NULL
    FROM at CROSS JOIN presses p
    JOIN platform.trust_business_change_documents c
      ON (c.tenant_id, c.environment_id, c.writer_xid) = (at.t, at.e, p.writer_xid)
   WHERE NOT EXISTS (SELECT FROM own WHERE (own.writer_xid, own.record_type, own.record_id::text) = (c.writer_xid, c.record_type, c.record_id))
     AND NOT (c.record_id = pressed::text AND c.action_id = operation)
     AND NOT (EXISTS (SELECT FROM happened h WHERE (h.writer_xid, h.request_id, h.action_id) = (c.writer_xid, c.request_id, c.action_id))
       AND NOT EXISTS (SELECT FROM happened h WHERE (h.writer_xid, h.request_id, h.action_id) = (c.writer_xid, c.request_id, c.action_id)
         AND h.kind <> 'created'))
  UNION
  -- One press key, but a record of it was made for something that no longer belongs here.
  SELECT r.writer_xid::text, 'also', d.source_entity_id, d.source_record_id::text, NULL, NULL
    FROM at CROSS JOIN (SELECT DISTINCT raised.writer_xid, raised.request_key FROM raised) r
    JOIN platform.docgen_raised_records d
      ON (d.tenant_id, d.environment_id, d.request_key) = (at.t, at.e, r.request_key)
   WHERE d.source_record_id <> ALL (sources) OR d.legal_entity_id <> company
   ORDER BY 1 DESC, 2, 3, 4
$$;
REVOKE ALL ON FUNCTION platform.press_made(uuid,uuid,text,uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.press_made(uuid,uuid,text,uuid[]) TO north_star_runtime;

CREATE FUNCTION platform.press_touched(company uuid, press text, entities text[], records uuid[])
RETURNS TABLE (record uuid, what text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); BEGIN
  IF t IS NULL OR e IS NULL OR company IS NULL OR press !~ '^[0-9]{1,20}$'
    OR cardinality(entities) IS DISTINCT FROM cardinality(records) OR cardinality(records) > 10000
    THEN RAISE EXCEPTION 'pressUndo.unbound'; END IF;
  RETURN QUERY WITH asked AS MATERIALIZED (SELECT DISTINCT a.entity, a.id FROM unnest(entities, records) a(entity, id)),
  found(id, what) AS (
    -- Written by any transaction but the press's own.
    SELECT a.id, 'changed' FROM asked a JOIN platform.trust_business_change_documents c
        ON (c.tenant_id, c.environment_id, c.record_type, c.record_id) = (t, e, a.entity, a.id::text)
     WHERE c.writer_xid IS DISTINCT FROM press::xid8
    UNION ALL SELECT a.id, 'moved' FROM asked a JOIN platform.record_creation_occurrences o
        ON (o.tenant_id, o.environment_id, o.record_id, o.kind) = (t, e, a.id, 'transitioned')
       AND o.record_type = a.entity AND o.writer_xid <> press::xid8
    -- Time and work.
    UNION ALL SELECT a.id, 'clock' FROM asked a JOIN platform.time_entry_heads h
        ON (h.tenant_id, h.environment_id, h.entity_id, h.record_id) = (t, e, a.entity, a.id) AND h.state <> 'void'
    UNION ALL SELECT a.id, 'worked' FROM asked a JOIN platform.work_log_entries w
        ON (w.tenant_id, w.environment_id, w.entity_id, w.record_id) = (t, e, a.entity, a.id)
    -- Bookings: as the record that books, and as the thing booked; who holds whom; goods in custody.
    UNION ALL SELECT a.id, 'booking' FROM asked a JOIN platform.booking_owner_cursors o
        ON (o.tenant_id, o.environment_id, o.entity_id, o.record_id) = (t, e, a.entity, a.id)
      JOIN platform.booking_commitments b ON (b.tenant_id, b.environment_id, b.owner_key) = (t, e, o.owner_key)
     WHERE b.parent_id IS NULL
    UNION ALL SELECT a.id, 'booking' FROM asked a JOIN platform.booking_resources r
        ON (r.tenant_id, r.environment_id, r.entity_id, r.record_id) = (t, e, a.entity, a.id)
      JOIN platform.booking_commitments b ON (b.tenant_id, b.environment_id) = (t, e)
       AND r.resource_key IN (b.resource_key, b.requested_resource_key, b.assigned_unit_key)
    UNION ALL SELECT a.id, 'held' FROM asked a JOIN platform.record_holds h
        ON (h.tenant_id, h.environment_id) = (t, e) AND h.let_go_at IS NULL
       AND ((h.holder_entity, h.holder_id) = (a.entity, a.id) OR (h.held_entity, h.held_id) = (a.entity, a.id))
    UNION ALL SELECT a.id, 'custody' FROM asked a JOIN platform.custody_events x
        ON (x.tenant_id, x.environment_id, x.legal_entity_id) = (t, e, company) AND a.id IN (x.source_id, x.line_id)
    -- Stock, costs and the books.
    UNION ALL SELECT a.id, 'stock' FROM asked a JOIN platform.inventory_movement_facts m
        ON (m.tenant_id, m.environment_id, m.company_id) = (t, e, company)
       AND a.id IN (m.source_record_id, m.source_line_id, m.cost_object_record_id)
    UNION ALL SELECT a.id, 'stock' FROM asked a JOIN platform.stock_cost_additions m
        ON (m.tenant_id, m.environment_id, m.company_id, m.source_record_id) = (t, e, company, a.id)
    UNION ALL SELECT a.id, 'stock' FROM asked a JOIN platform.progress_allocations m
        ON (m.tenant_id, m.environment_id, m.company_id) = (t, e, company)
       AND a.id IN (m.source_line_id, m.source_parent_id, m.target_header_id, m.target_line_id)
    UNION ALL SELECT a.id, 'cost' FROM asked a JOIN platform.cost_plans p
        ON (p.tenant_id, p.environment_id, p.entity_id, p.record_id) = (t, e, a.entity, a.id)
    UNION ALL SELECT a.id, 'posted' FROM asked a JOIN platform.ledger_entries l
        ON (l.tenant_id, l.environment_id, l.company_id, l.record_id) = (t, e, company, a.id)
    UNION ALL SELECT a.id, 'posted' FROM asked a JOIN platform.fixed_assets x
        ON (x.tenant_id, x.environment_id, x.company_id, x.entity_id, x.record_id) = (t, e, company, a.entity, a.id)
    -- Bills: on a draft or an issued one, and charges by a price rule.
    UNION ALL SELECT a.id, 'billed' FROM asked a JOIN platform.open_item_supplied_lines s
        ON (s.tenant_id, s.environment_id) = (t, e) AND s.released_at IS NULL
       AND s.sources @> jsonb_build_array(jsonb_build_object('entityId', a.entity, 'recordId', a.id::text))
    UNION ALL SELECT a.id, 'billed' FROM asked a JOIN platform.billing_charge_sets c
        ON (c.tenant_id, c.environment_id, c.legal_entity_id, c.service_entity, c.service_record) = (t, e, company, a.entity, a.id)
    UNION ALL SELECT a.id, 'billed' FROM asked a JOIN platform.billing_service_coverage c
        ON (c.tenant_id, c.environment_id, c.service_entity, c.service_record) = (t, e, a.entity, a.id)
    -- Papers, files, signatures, customers, messages, approvals, other systems.
    UNION ALL SELECT a.id, 'signature' FROM asked a JOIN platform.signature_obligations s
        ON (s.tenant_id, s.environment_id, s.entity_id, s.record_id) = (t, e, a.entity, a.id)
    UNION ALL SELECT a.id, 'paper' FROM asked a JOIN platform.document_versions v
        ON (v.tenant_id, v.environment_id, v.entity_id, v.record_id) = (t, e, a.entity, a.id)
    UNION ALL SELECT a.id, 'sent' FROM asked a JOIN platform.document_emails m
        ON (m.tenant_id, m.environment_id, m.entity_id, m.record_id) = (t, e, a.entity, a.id)
    UNION ALL SELECT a.id, 'sent' FROM asked a JOIN platform.contact_grants g
        ON (g.tenant_id, g.environment_id, g.entity_id, g.record_id) = (t, e, a.entity, a.id)
    UNION ALL SELECT a.id, 'sent' FROM asked a JOIN platform.contact_decisions g
        ON (g.tenant_id, g.environment_id, g.entity_id, g.record_id) = (t, e, a.entity, a.id)
    UNION ALL SELECT a.id, 'sent' FROM asked a JOIN platform.contact_enrollments g
        ON (g.tenant_id, g.environment_id, g.record_id) = (t, e, a.id)
    UNION ALL SELECT a.id, 'message' FROM asked a JOIN platform.communication_record_links m
        ON (m.tenant_id, m.environment_id, m.entity_id, m.record_id) = (t, e, a.entity, a.id)
    UNION ALL SELECT a.id, 'message' FROM asked a JOIN platform.communication_threads m
        ON (m.tenant_id, m.environment_id, m.company_id, m.primary_entity, m.primary_record) = (t, e, company, a.entity, a.id)
    UNION ALL SELECT a.id, 'message' FROM asked a JOIN platform.communication_discussion_anchors m
        ON (m.tenant_id, m.environment_id, m.company_id, m.primary_entity, m.primary_record) = (t, e, company, a.entity, a.id)
    UNION ALL SELECT a.id, 'approval' FROM asked a JOIN platform.record_move_approvals p
        ON (p.tenant_id, p.environment_id, p.record_type, p.record_id) = (t, e, a.entity, a.id)
    UNION ALL SELECT a.id, 'outside' FROM asked a JOIN platform.connection_links c
        ON (c.tenant_id, c.environment_id, c.entity_id, c.record_id) = (t, e, a.entity, a.id)
    -- Lines filled from a list, and a record that a button made from it, wherever that one links to.
    UNION ALL SELECT a.id, 'changed' FROM asked a JOIN platform.line_fill_claims c
        ON (c.tenant_id, c.environment_id, c.company_id) = (t, e, company) AND a.id IN (c.target_id, c.line_id)
    UNION ALL SELECT a.id, 'made' FROM asked a JOIN platform.docgen_raised_records d
        ON (d.tenant_id, d.environment_id) = (t, e) AND a.id IN (d.source_record_id, d.source_line_id)
     WHERE NOT EXISTS (SELECT FROM asked own WHERE own.id = d.target_record_id)
       -- What the press itself made, called off since or not, is no record made later.
       AND NOT EXISTS (SELECT FROM platform.record_creation_occurrences o
        WHERE (o.tenant_id, o.environment_id, o.record_type, o.record_id, o.kind, o.writer_xid)
            = (t, e, d.target_entity_id, d.target_record_id, 'created', press::xid8)))
  SELECT DISTINCT f.id, f.what FROM found f ORDER BY f.id, f.what; END $$;
REVOKE ALL ON FUNCTION platform.press_touched(uuid,text,text[],uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.press_touched(uuid,text,text[],uuid[]) TO north_star_runtime;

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
      -- PAPERS-LINKED-1: what stands on linked records, printed.
      ('addDocumentTemplateRevision','$.**.kind ? (@ == "linkedTable")'),
      ('addDocumentTemplateRevision','$.**.kind ? (@ == "worked")'),
      ('addReportRevision','$.**.kind ? (@ == "chart")'),
      ('addMeasureRevision','$.**.kind ? (@ == "chart")'),
      ('addBookingSlotTasks','$.**.corrections'),
      ('addBookingSlotTasks','$.**.dates'),
      ('saveListView','$.**.link'),
      ('addDerivedValue','$.**.kind ? (@ == "made")'),
      -- PARTS-BY-SECTION-1: an action that waits for the record a line stands on.
      ('guardMove','$.**.throughLines')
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
        || @.kind == "ready" || @.kind == "takeBack")')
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
