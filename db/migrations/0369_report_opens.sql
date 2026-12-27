-- REPORT-OPENS-1: a report groups invoices, and their lines, by the record billing wrote them from.
--
-- 1. report_raised_from: for papers (or, by_line, for lines of papers) of one company, the record of
--    one type that Generate charges, a bill button or Collect wrote them from, as
--    open_item_supplied_lines (0082) keeps it: the sources of a line, and the record its line stands on
--    (header_fence, 0159). `several` says that a paper names more than one; the caller then names none.
--    A line withdrawn from a draft no longer counts; a line issued and since voided still does, so a
--    void paper keeps its place when somebody asks for void papers.
--    It answers IDs of the trusted tenant and the named company only. The caller joins the record
--    itself under the reader's own row rules: what a person may not see stays "Restricted".
-- 2. report_booked_by: what those records had out by one of their slots: the thing itself, of the slot's
--    type. A hold, a booking called off and one that nobody came for do not count. After an exchange a
--    record had several out, and `several` says so; no amount is split by a guess.
-- 3. staff_member_closed_part from its last text (0352), its rows for reports: such a report stays closed for a
--    signed-in owner until its own review.
-- No table, no permission, and no grant beyond those of the two new reads.
CREATE FUNCTION north_star_internal.report_raised_from(company uuid,source_entity text,by_line boolean,ids uuid[])
RETURNS TABLE(id uuid,source_id uuid,several boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT w.id,min(w.source_id COLLATE "C")::uuid,count(DISTINCT w.source_id)>1
    FROM (SELECT CASE WHEN by_line THEN s.line_id ELSE s.item_id END AS id,x.value->>'recordId' AS source_id
        FROM platform.open_item_supplied_lines s CROSS JOIN LATERAL jsonb_array_elements(s.sources||s.header_fence) x
        WHERE (s.tenant_id,s.environment_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id())
          AND s.legal_entity_id=company AND ((by_line AND s.line_id=ANY(ids)) OR (NOT by_line AND s.item_id=ANY(ids)))
          AND (s.released_at IS NULL OR s.issued_at IS NOT NULL)
          AND x.value->>'entityId'=source_entity) w
    WHERE w.source_id IS NOT NULL GROUP BY w.id
$$;
REVOKE ALL ON FUNCTION north_star_internal.report_raised_from(uuid,text,boolean,uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION north_star_internal.report_raised_from(uuid,text,boolean,uuid[]) TO north_star_module_runtime;

CREATE FUNCTION north_star_internal.report_booked_by(company uuid,slot text,thing_entity text,owners uuid[])
RETURNS TABLE(id uuid,source_id uuid,several boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT o.record_id,min(u.record_id::text COLLATE "C")::uuid,count(DISTINCT u.record_id)>1
    FROM platform.booking_owner_cursors o
      JOIN platform.booking_commitments c ON (c.tenant_id,c.environment_id,c.owner_key)=(o.tenant_id,o.environment_id,o.owner_key)
      JOIN platform.booking_resources u ON u.resource_key=coalesce(c.assigned_unit_key,c.resource_key)
        AND (u.tenant_id,u.environment_id)=(o.tenant_id,o.environment_id)
    WHERE (o.tenant_id,o.environment_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id())
      AND o.company_id=company AND o.record_id=ANY(owners) AND c.slot_id=slot AND u.entity_id=thing_entity
      AND c.state NOT IN ('hold','cancelled','noShow')
    GROUP BY o.record_id
$$;
REVOKE ALL ON FUNCTION north_star_internal.report_booked_by(uuid,text,text,uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION north_star_internal.report_booked_by(uuid,text,text,uuid[]) TO north_star_module_runtime;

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
      ('declareDocumentGeneration','$.**.kind ? (@ == "rules")')
    ) closed(kind,part) WHERE closed.kind=member->>'kind' AND jsonb_path_exists(member,closed.part::jsonpath))
$$;
