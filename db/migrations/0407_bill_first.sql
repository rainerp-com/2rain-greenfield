-- BILL-FIRST-1: the paper that comes first decides the way.
--
-- 1. north_star_internal.staff_member_closed_part: 0396's text, and how many days back goods may be
--    dated stays closed in the real sign-in until its own review (the limit itself is asked by the
--    posting kernel, from the release the press is pinned to). north_star_internal.staff_part_waits:
--    0395's text, and a bill compared with its arrival alone waits for a yes by its own name,
--    billArrivalAlone.
-- 2. north_star_internal.bill_issue_exact_terms (0181), bill_issue_exact_review (0348),
--    bill_issue_exact_lock (0181) and match_posted_source (0171), each from its last text: a bill type
--    may be compared with its arrival alone. The arrival's own supplier, item, unit, currency and price
--    stand in for the order's. Only for arrivals that count on no order; one that an order counts all
--    the same is refused, never billed as if there were none. With an order nothing changes.
-- 3. platform.bill_clearing_claims.movements, a new column: which arrivals a bill clears, written before
--    its entry. north_star_internal.open_item_post_claimed (0348) writes it; north_star_internal.
--    ledger_entry_planned (0311) lets a supplier's bill stand beside an arrival of this very transaction,
--    read from it, and beside no older one.
-- 4. north_star_internal.stock_book_document_v7 (0301): an arrival of a list of steps whose entry would be
--    held is refused with the month or the account. By hand it is held as before.
-- No table, role, right or grant.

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
      -- BUTTON-ACTS-1: a button that starts an engine's action.
      ('addPopupActionRevision','$.**.kind ? (@ == "engineAction")'),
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
      -- GOING-OUT-1: what goes out only when it is paid, and who lets it go; and after its booked end.
      ('guardMove','$.**.kind ? (@ == "billsPaid")'),
      ('addBookingSlotTasks','$.**.late'),
      -- SMALL-GAPS-275: whom and what a record is agreed for.
      ('guardMove','$.**.kind ? (@ == "linkedActive")'),
      ('guardMove','$.**.kind ? (@ == "linksAgree")'),
      -- BILL-FIRST-1: the same one is never dealt with twice.
      ('guardMove','$.**.kind ? (@ == "noOther")'),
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
      -- SCAN-1: the code of the record on a paper, and labels.
      ('addDocumentTemplateRevision','$.**.kind ? (@ == "code")'),
      ('addDocumentTemplateRevision','$.**.documentKind ? (@ == "label")'),
      ('declareRecordCodes','$.**.camera'),
      -- and a button that a scan starts.
      ('addPopupActionRevision','$.**.scan'),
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
      -- BILL-FIRST-1: a step that posts a record which is there; a day copied into a new one.
      ('addLinkedStep','$.**.posts'),
      ('addLinkedStep','$.**.kind ? (@ == "field")'),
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
      -- SMART-LIST-1: a view that compares days, numbers and amounts, a list of its own over an
      -- engine's rows, a changed or taken off view, what is added up, and what a change takes over.
      ('saveListView','$.**.conditions'),
      ('saveListView','$.**.listLabel'),
      ('saveListView','$.**.view'),
      ('saveListView','$.**.off'),
      ('saveListView','$.**.totals'),
      ('saveListView','$.**.written'),
      ('arrangeLayout','$.**.written'),
      -- BOOKS-REPORT-1: a report on what an engine lists.
      ('addReportRevision','$.**.sourceId'),
      -- TICK-ACT-1: a button over the ticked rows of a list.
      ('addPopupActionRevision','$.**.kind ? (@ == "tickedRows")'),
      -- RECORD-PARTS-1: what an engine knows of a record, placed on its page.
      ('addLayoutRevision','$.**.kind ? (@ == "arrangeParts")'),
      ('addLayoutRevision','$.**.kind ? (@ == "placePart")'),
      ('addLayoutRevision','$.**.kind ? (@ == "removePart")'),
      -- IMPORT-BOOKS-1: an import whose rows run a step.
      ('declareFileImport','$.**.step'),
      ('declareBudget','$.**.step'),
      ('declareOpenItemCarryIn','$.**.step'),
      -- BILL-FIRST-1: how many days back stock may be dated.
      ('declareFarDates','$.**.of ? (@ == "stockBack")')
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
      -- BILL-CONTROL-1: by its own name, also where approval by amount is open.
      ('approvalLines',jsonb_path_exists(change,'$.** ? (@.kind == "requireApproval").lines')),
      -- BILL-CONTROL-1: money paid to a supplier before the bill, or paid back.
      ('supplierMoney',jsonb_path_exists(change,'$.**.supplierMoney')),
      -- BILL-FIRST-1: a supplier's bill compared with its arrival, without an order.
      ('billArrivalAlone',jsonb_path_exists(change,'$.**.arrivalAccountRelationId')),
      ('directDelivery',jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareLineStock").direct')),
      ('roleChoices',jsonb_path_exists(change,'$.role.choices')),
      -- ROLE-PDF-1: waits for its own yes, also where the other ticks are open.
      ('rolePapers',jsonb_path_exists(change,'$.role.choices[*] ? (@ == "makePapers")')),
      -- ONE-SHOP-ROLE-1: the tick, and the link that says whose it is, by their own name.
      ('ownResult',jsonb_path_exists(change,'$.role.choices[*] ? (@ == "ownResult")')
        OR jsonb_path_exists(change,'$.** ? (@.kind == "declareResultMark").person')),
      -- ROLE-SHARED-1: each of the two waits for a yes of its own beside it.
      ('rolePartiesAdd',jsonb_path_exists(change,'$.role.choices[*] ? (@ == "addParties")')),
      ('roleMonthPrepare',jsonb_path_exists(change,'$.role.choices[*] ? (@ == "prepareMonth")')),
      -- ROLE-SEND-1: and so does sending them, also where papers are open.
      ('roleSends',jsonb_path_exists(change,'$.role.choices[*] ? (@ == "sendPapers")'))) part(name,stands)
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
        || @.kind == "moveLines" || @.kind == "rules")')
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
    -- FEE-AT-28-1: a fee charged once, billed with the first bill of its time.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "addRatePlanVersion").**.orWith')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareOpenItemPosting").spreadCosts')
    -- BATCH-272: nor income booked over months.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareOpenItemPosting").recognizeOverTime')
    -- BILL-ACCOUNT-1: nor lines that say which account they go to.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareOpenItemPosting").lineAccounts')
    -- BATCH-276: nor a credit line by line of a supplier's bill, or of an invoice whose lines choose their account.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareOpenItem").creditsLines.eachAccount')
    -- LINK-DAYS-1: a customer link that stays open for days.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareCustomerLink" && (@.maximumLifetimeHours > 24 || exists(@.readableDays)))')
$$;

-- 2. The comparison with the arrival alone.
CREATE OR REPLACE FUNCTION north_star_internal.bill_issue_exact_terms(binding jsonb, storage jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path=pg_catalog,pg_temp AS $$
DECLARE
  t uuid:=north_star_internal.trusted_tenant_id();
  e uuid:=north_star_internal.trusted_environment_id();
  stock jsonb:=binding#>'{item,posting,counterRole,stockLines}';
  bill text:=binding#>>'{item,entityId}'; bill_line text:=binding#>>'{item,lines,entityId}';
  released uuid; def jsonb; posting jsonb; link jsonb; measure jsonb;
  arrival jsonb; receipt_line text; order_line text; order_head text; party text; bill_order text; terms jsonb; BEGIN
  IF stock IS NULL OR bill_line IS NULL THEN RETURN NULL; END IF;
  SELECT p.release_id,convert_from(v.desired_state,'UTF8')::jsonb INTO released,def
    FROM platform.active_release_pointers p
    JOIN platform.tenant_releases r ON (r.tenant_id,r.environment_id,r.release_id)=(p.tenant_id,p.environment_id,p.release_id)
    JOIN platform.app_package_revisions v ON (v.tenant_id,v.revision_id)=(r.tenant_id,r.app_package_revision_id)
    WHERE (p.tenant_id,p.environment_id)=(t,e);
  IF def->>'languageVersion' IS DISTINCT FROM 'v6'
     OR NOT EXISTS (SELECT FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,
          'northstar.compiler:projection-family.operation-catalog')->'operations') op
        WHERE op->>'lifecycle'='active' AND binding IN (op->'openItem',op#>'{openItem,issue}'))
     OR north_star_internal.ledger_release_projection(released,
          'northstar.compiler:projection-family.storage-target') IS DISTINCT FROM storage THEN
    RETURN NULL; END IF;
  SELECT p INTO posting FROM jsonb_array_elements(def->'openItemPostings') p
    WHERE p->>'openItemEntityId'=bill AND p->>'id'=binding#>>'{item,posting,id}';
  IF posting->'receiptComparison' IS NULL
     OR (posting#>>'{counterRole,stockLines,receiptLink}',posting#>>'{counterRole,stockLines,itemFieldId}',
         posting#>>'{counterRole,stockLines,quantityFieldId}')
        IS DISTINCT FROM (stock->>'receiptLink',stock->>'itemFieldId',stock->>'quantityFieldId') THEN
    RETURN NULL; END IF;
  SELECT r#>>'{targetEntity,targetId}' INTO receipt_line FROM jsonb_array_elements(def->'relations') r
    WHERE r->>'relationId'=stock->>'receiptLink' AND r#>>'{sourceEntity,targetId}'=bill_line;
  -- BILL-FIRST-1: compared with the arrival alone, by the arrival's own supplier. Only where its
  -- lines count on no order: every role comes from the arrival's own posting.
  IF posting->'receiptComparison' ? 'arrivalAccountRelationId' THEN
    SELECT CASE WHEN count(*)=1 THEN jsonb_agg(o->'documentPosting')->0 END INTO arrival
      FROM jsonb_array_elements(def->'operations') o JOIN jsonb_array_elements(def->'relations') r
        ON r->>'relationId'=o#>>'{documentPosting,lines,relation}' AND r#>>'{sourceEntity,targetId}'=receipt_line
      WHERE o->>'lifecycle'='active' AND o#>>'{documentPosting,effect}'='receive';
    SELECT r#>>'{targetEntity,targetId}' INTO party FROM jsonb_array_elements(def->'relations') r
      WHERE r->>'relationId'=binding#>>'{item,counterpartyRelationId}' AND r#>>'{sourceEntity,targetId}'=bill
        AND r->>'ownership'='reference';
    IF party IS NULL OR arrival->>'bindingVersion' IS DISTINCT FROM 'documentStock/v5'
       OR EXISTS (SELECT FROM jsonb_array_elements(coalesce(def->'progressLinks','[]')) l WHERE l->>'targetLineType'=receipt_line)
       OR NOT EXISTS (SELECT FROM jsonb_array_elements(def->'relations') r
         WHERE r->>'relationId'=posting#>>'{receiptComparison,arrivalAccountRelationId}'
           AND r#>>'{sourceEntity,targetId}'=arrival#>>'{header,entity}' AND r#>>'{targetEntity,targetId}'=party
           AND r->>'lifecycle'='active' AND r->>'ownership'='reference' AND r->>'cardinality'='manyToOne') THEN
      RETURN NULL; END IF;
    terms:=jsonb_build_object('alone','yes','receiptEntity',arrival#>>'{header,entity}','receiptLineEntity',receipt_line,
      'billTable',north_star_internal.bill_issue_storage_table(storage,bill),
      'billParty',north_star_internal.bill_issue_storage_relation(storage,binding#>>'{item,counterpartyRelationId}',bill),
      'lineTable',north_star_internal.bill_issue_storage_table(storage,bill_line),
      'lineParent',north_star_internal.bill_issue_storage_relation(storage,binding#>>'{item,lines,relationId}',bill_line),
      'lineUnit',north_star_internal.bill_issue_storage_field(storage,bill_line,replace(bill_line,':entity.',':field.')||'_unit'),
      'linePrice',north_star_internal.bill_issue_storage_field(storage,bill_line,replace(bill_line,':entity.',':field.')||'_price'),
      'receiptTable',north_star_internal.bill_issue_storage_table(storage,receipt_line),
      'receiptItem',north_star_internal.bill_issue_storage_relation(storage,arrival#>>'{roles,item}',receipt_line),
      'receiptUnit',north_star_internal.bill_issue_storage_field(storage,receipt_line,arrival#>>'{roles,unit}'),
      'receiptParent',north_star_internal.bill_issue_storage_relation(storage,arrival#>>'{lines,relation}',receipt_line),
      'arrivalTable',north_star_internal.bill_issue_storage_table(storage,arrival#>>'{header,entity}'),
      'arrivalParty',north_star_internal.bill_issue_storage_relation(storage,posting#>>'{receiptComparison,arrivalAccountRelationId}',arrival#>>'{header,entity}'),
      'arrivalCurrency',north_star_internal.bill_issue_storage_field(storage,arrival#>>'{header,entity}',arrival#>>'{roles,currency}'));
    IF EXISTS (SELECT FROM jsonb_each(terms) x WHERE jsonb_typeof(x.value)<>'string') THEN RETURN NULL; END IF;
    RETURN terms; END IF;
  IF (SELECT count(*) FROM jsonb_array_elements(def->'progressLinks') l WHERE l->>'targetLineType'=receipt_line)<>1 THEN
    RETURN NULL; END IF;
  SELECT l INTO link FROM jsonb_array_elements(def->'progressLinks') l WHERE l->>'targetLineType'=receipt_line;
  SELECT m INTO measure FROM jsonb_array_elements(def->'progressMeasures') m WHERE m->>'id'=link->>'measureId';
  IF NOT link ? 'referenceMatch' OR link ? 'kind' OR measure#>>'{cap,kind}' IS DISTINCT FROM 'storedField'
     OR NOT EXISTS (SELECT FROM jsonb_array_elements(def->'relations') r
       WHERE r->>'relationId'=link->>'lineParentRelation' AND r#>>'{sourceEntity,targetId}'=receipt_line
         AND r#>>'{targetEntity,targetId}'=link->>'targetHeaderType') THEN
    RETURN NULL; END IF;
  order_line:=measure->>'sourceLineType';
  SELECT r#>>'{targetEntity,targetId}' INTO order_head FROM jsonb_array_elements(def->'relations') r
    WHERE r->>'relationId'=measure->>'sourceParentRelation' AND r#>>'{sourceEntity,targetId}'=order_line
      AND r->>'ownership'='parentScopedChild';
  SELECT r#>>'{targetEntity,targetId}' INTO party FROM jsonb_array_elements(def->'relations') r
    WHERE r->>'relationId'=binding#>>'{item,counterpartyRelationId}' AND r#>>'{sourceEntity,targetId}'=bill
      AND r->>'ownership'='reference';
  -- The supplier on the order is the published comparison's, never inferred.
  IF party IS NULL OR NOT EXISTS (SELECT FROM jsonb_array_elements(def->'relations') r
      WHERE r->>'relationId'=posting#>>'{receiptComparison,orderAccountRelationId}'
        AND r#>>'{sourceEntity,targetId}'=order_head AND r#>>'{targetEntity,targetId}'=party
        AND r->>'lifecycle'='active' AND r->>'required'='true' AND r->>'ownership'='reference'
        AND r->>'cardinality'='manyToOne') THEN
    RETURN NULL; END IF;
  -- The bill line names its order line through exactly one reference.
  IF (SELECT count(*) FROM jsonb_array_elements(def->'relations') r
      WHERE r#>>'{sourceEntity,targetId}'=bill_line AND r#>>'{targetEntity,targetId}'=order_line
        AND r->>'lifecycle'='active' AND r->>'ownership'='reference')<>1 THEN
    RETURN NULL; END IF;
  SELECT r->>'relationId' INTO bill_order FROM jsonb_array_elements(def->'relations') r
    WHERE r#>>'{sourceEntity,targetId}'=bill_line AND r#>>'{targetEntity,targetId}'=order_line
      AND r->>'lifecycle'='active' AND r->>'ownership'='reference' AND r->>'required'='true'
      AND r->>'cardinality'='manyToOne';
  terms:=jsonb_build_object('measureId',measure->>'id','linkId',link->>'id',
    'receiptEntity',link->>'targetHeaderType','receiptLineEntity',receipt_line,'orderEntity',order_head,
    'billTable',north_star_internal.bill_issue_storage_table(storage,bill),
    'billParty',north_star_internal.bill_issue_storage_relation(storage,binding#>>'{item,counterpartyRelationId}',bill),
    'lineTable',north_star_internal.bill_issue_storage_table(storage,bill_line),
    'lineParent',north_star_internal.bill_issue_storage_relation(storage,binding#>>'{item,lines,relationId}',bill_line),
    'lineOrder',north_star_internal.bill_issue_storage_relation(storage,bill_order,bill_line),
    -- The bill's unit and unit price are the published charge columns
    -- (editable-charge.ts chargeColumns), as the stored comparison reads them.
    'lineUnit',north_star_internal.bill_issue_storage_field(storage,bill_line,replace(bill_line,':entity.',':field.')||'_unit'),
    'linePrice',north_star_internal.bill_issue_storage_field(storage,bill_line,replace(bill_line,':entity.',':field.')||'_price'),
    'receiptTable',north_star_internal.bill_issue_storage_table(storage,receipt_line),
    'receiptOrigin',north_star_internal.bill_issue_storage_relation(storage,link->>'sourceRelation',receipt_line),
    'receiptItem',north_star_internal.bill_issue_storage_relation(storage,link#>>'{referenceMatch,targetReference}',receipt_line),
    'receiptUnit',north_star_internal.bill_issue_storage_field(storage,receipt_line,link->>'unitField'),
    'orderLineTable',north_star_internal.bill_issue_storage_table(storage,order_line),
    'orderLineParent',north_star_internal.bill_issue_storage_relation(storage,measure->>'sourceParentRelation',order_line),
    'orderLineItem',north_star_internal.bill_issue_storage_relation(storage,link#>>'{referenceMatch,sourceReference}',order_line),
    'orderLineUnit',north_star_internal.bill_issue_storage_field(storage,order_line,measure->>'unitField'),
    'orderTable',north_star_internal.bill_issue_storage_table(storage,order_head),
    -- The order's currency is its published currency column
    -- (posted-delivery.ts receiptOrderCurrency), as the matcher reads it.
    'orderCurrency',north_star_internal.bill_issue_storage_field(storage,order_head,replace(order_head,':entity.',':field.')||'_currency'),
    'orderParty',north_star_internal.bill_issue_storage_relation(storage,posting#>>'{receiptComparison,orderAccountRelationId}',order_head));
  IF EXISTS (SELECT FROM jsonb_each(terms) x WHERE jsonb_typeof(x.value)<>'string') THEN RETURN NULL; END IF;
  RETURN terms; END $$;

CREATE OR REPLACE FUNCTION north_star_internal.bill_issue_exact_review(
  binding jsonb, storage jsonb, item_id uuid, company uuid, facts jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path=pg_catalog,pg_temp AS $$
DECLARE
  t uuid:=north_star_internal.trusted_tenant_id();
  e uuid:=north_star_internal.trusted_environment_id();
  stock jsonb:=binding#>'{item,posting,counterRole,stockLines}';
  child jsonb; receipt_type text; quantity_column text; parent_column text; terms jsonb;
  supplier text; matched jsonb; hit jsonb; saved_line jsonb; posted jsonb;
  quantities jsonb; cur text:=facts->>'currency'; scale smallint;
  saved jsonb; claims jsonb:='[]'; grp record; share record; follows boolean; BEGIN
  IF binding->>'bindingVersion' IS DISTINCT FROM 'openItem.issue/v2'
     OR binding#>>'{item,direction}' IS DISTINCT FROM 'payable'
     OR binding#>>'{item,side}' IS DISTINCT FROM 'debit'
     OR stock IS NULL
     OR NOT EXISTS (SELECT FROM platform.stock_accounting_companies s
       WHERE (s.tenant_id,s.environment_id,s.company_id)=(t,e,company))
     OR jsonb_typeof(facts->'lines') IS DISTINCT FROM 'array' OR facts->'lines'='[]'::jsonb
     -- Every line is a receipt-linked stock line: no charge, no mixed line.
     OR EXISTS (SELECT FROM jsonb_array_elements(facts->'lines') l
       WHERE l->>'lineId' IS NULL OR l->>'receipt' IS NULL OR l->>'item' IS NULL
          OR NOT north_star_internal.open_item_stock_line(company,l)) THEN
    RETURN jsonb_build_object('refused','billClaim.notStockRoute'); END IF;
  terms:=north_star_internal.bill_issue_exact_terms(binding,storage);
  IF terms IS NULL THEN RETURN jsonb_build_object('refused','billClaim.matchUndeclared'); END IF;

  -- The receipt comparison, read from the saved records: each receipt line's
  -- one live origin is the order line the bill line names, on an order from
  -- the bill's supplier, for the same item, in the same unit.
  EXECUTE format('SELECT %I::text FROM north_star_module.%I
    WHERE (tenant_id,environment_id,record_id,legal_entity_id)=($1,$2,$3,$4) AND archived_at IS NULL',
    terms->>'billParty',terms->>'billTable') INTO supplier USING t,e,item_id,company;
  -- BILL-FIRST-1: without an order the arrival's own header says the supplier and the currency. An
  -- arrival line that some order counts all the same is never billed as if there were none.
  IF terms ? 'alone' THEN
    EXECUTE format('SELECT jsonb_agg(jsonb_build_object(''id'',l->>''lineId'',''item'',l->>''item'',
        ''receipt'',l->>''receipt'',''origins'',(SELECT count(*) FROM platform.progress_allocations a
          WHERE (a.tenant_id,a.environment_id,a.company_id,a.target_line_id)=($1,$2,$3,(l->>''receipt'')::uuid)
            AND a.compensates IS NULL AND NOT EXISTS (SELECT FROM platform.progress_allocations u WHERE u.compensates=a.allocation_id)),
        ''billUnit'',bl.%2$I::text,''receiptItem'',rl.%5$I::text,''receiptUnit'',rl.%6$I::text,
        ''receiptHeader'',h.record_id,''billPrice'',bl.%8$I::text,
        ''arrivalSupplier'',h.%10$I::text,''arrivalCurrency'',h.%11$I::text) ORDER BY l->>''lineId'')
      FROM jsonb_array_elements($4) l
      LEFT JOIN north_star_module.%1$I bl
        ON (bl.tenant_id,bl.environment_id,bl.record_id,bl.legal_entity_id,bl.%3$I)=($1,$2,(l->>''lineId'')::uuid,$3,$5)
          AND bl.archived_at IS NULL
      LEFT JOIN north_star_module.%4$I rl
        ON (rl.tenant_id,rl.environment_id,rl.record_id,rl.legal_entity_id)=($1,$2,(l->>''receipt'')::uuid,$3)
          AND rl.archived_at IS NULL
      LEFT JOIN north_star_module.%9$I h
        ON (h.tenant_id,h.environment_id,h.record_id,h.legal_entity_id)=($1,$2,rl.%7$I,$3) AND h.archived_at IS NULL',
      terms->>'lineTable',terms->>'lineUnit',terms->>'lineParent',terms->>'receiptTable',terms->>'receiptItem',
      terms->>'receiptUnit',terms->>'receiptParent',terms->>'linePrice',terms->>'arrivalTable',
      terms->>'arrivalParty',terms->>'arrivalCurrency')
      INTO matched USING t,e,company,facts->'lines',item_id;
    FOR hit IN SELECT x FROM jsonb_array_elements(matched) x LOOP
      IF (hit->>'origins')::int<>0 THEN RETURN jsonb_build_object('refused','billClaim.originAmbiguous'); END IF;
      IF supplier IS NULL OR hit->>'arrivalSupplier' IS DISTINCT FROM supplier THEN
        RETURN jsonb_build_object('refused','billClaim.supplierMismatch'); END IF;
      IF hit->>'receiptItem' IS DISTINCT FROM hit->>'item' THEN
        RETURN jsonb_build_object('refused','billClaim.itemMismatch'); END IF;
      IF hit->>'billUnit' IS NULL OR hit->>'receiptUnit' IS DISTINCT FROM hit->>'billUnit' THEN
        RETURN jsonb_build_object('refused','billClaim.unitMismatch'); END IF;
      IF cur IS NULL OR hit->>'arrivalCurrency' IS DISTINCT FROM cur THEN
        RETURN jsonb_build_object('refused','billClaim.currencyMismatch'); END IF; END LOOP;
  ELSE
  EXECUTE format('SELECT jsonb_agg(jsonb_build_object(''id'',l->>''lineId'',''item'',l->>''item'',
      ''receipt'',l->>''receipt'',''origins'',coalesce(a.n,0),''orderId'',a.parent,''orderLineId'',a.line,
      ''billOrder'',bl.%2$I::text,''billUnit'',bl.%3$I::text,
      ''receiptOrigin'',rl.%6$I::text,''receiptItem'',rl.%7$I::text,''receiptUnit'',rl.%8$I::text,
      ''orderLineParent'',ol.%10$I::text,''orderItem'',ol.%11$I::text,''orderUnit'',ol.%12$I::text,
      ''orderSupplier'',o.%14$I::text,''receiptHeader'',a.header,''billPrice'',bl.%15$I::text,
      ''orderCurrency'',o.%16$I::text) ORDER BY l->>''lineId'')
    FROM jsonb_array_elements($4) l
    LEFT JOIN north_star_module.%1$I bl
      ON (bl.tenant_id,bl.environment_id,bl.record_id,bl.legal_entity_id,bl.%4$I)=($1,$2,(l->>''lineId'')::uuid,$3,$5)
        AND bl.archived_at IS NULL
    LEFT JOIN LATERAL (SELECT count(*) OVER () AS n,a.source_parent_id AS parent,a.source_line_id AS line,
        a.target_header_id AS header
      FROM platform.progress_allocations a
      WHERE (a.tenant_id,a.environment_id,a.company_id,a.measure_id,a.link_id,a.target_line_id)=
            ($1,$2,$3,$6,$7,(l->>''receipt'')::uuid)
        AND a.compensates IS NULL AND NOT a.reduces
        AND NOT EXISTS (SELECT FROM platform.progress_allocations u WHERE u.compensates=a.allocation_id)
      LIMIT 1) a ON true
    LEFT JOIN north_star_module.%5$I rl
      ON (rl.tenant_id,rl.environment_id,rl.record_id,rl.legal_entity_id)=($1,$2,(l->>''receipt'')::uuid,$3)
        AND rl.archived_at IS NULL
    LEFT JOIN north_star_module.%9$I ol
      ON (ol.tenant_id,ol.environment_id,ol.record_id,ol.legal_entity_id)=($1,$2,a.line,$3) AND ol.archived_at IS NULL
    LEFT JOIN north_star_module.%13$I o
      ON (o.tenant_id,o.environment_id,o.record_id,o.legal_entity_id)=($1,$2,a.parent,$3) AND o.archived_at IS NULL',
    terms->>'lineTable',terms->>'lineOrder',terms->>'lineUnit',terms->>'lineParent',
    terms->>'receiptTable',terms->>'receiptOrigin',terms->>'receiptItem',terms->>'receiptUnit',
    terms->>'orderLineTable',terms->>'orderLineParent',terms->>'orderLineItem',terms->>'orderLineUnit',
    terms->>'orderTable',terms->>'orderParty',terms->>'linePrice',terms->>'orderCurrency')
    INTO matched USING t,e,company,facts->'lines',item_id,terms->>'measureId',terms->>'linkId';
  FOR hit IN SELECT x FROM jsonb_array_elements(matched) x LOOP
    IF (hit->>'origins')::int<>1 THEN RETURN jsonb_build_object('refused','billClaim.originAmbiguous'); END IF;
    IF supplier IS NULL OR hit->>'orderSupplier' IS DISTINCT FROM supplier THEN
      RETURN jsonb_build_object('refused','billClaim.supplierMismatch'); END IF;
    IF (hit->>'billOrder',hit->>'receiptOrigin',hit->>'orderLineParent')
       IS DISTINCT FROM (hit->>'orderLineId',hit->>'orderLineId',hit->>'orderId') THEN
      RETURN jsonb_build_object('refused','billClaim.orderLineMismatch'); END IF;
    IF (hit->>'receiptItem',hit->>'orderItem') IS DISTINCT FROM (hit->>'item',hit->>'item') THEN
      RETURN jsonb_build_object('refused','billClaim.itemMismatch'); END IF;
    IF hit->>'billUnit' IS NULL OR (hit->>'receiptUnit',hit->>'orderUnit') IS DISTINCT FROM (hit->>'billUnit',hit->>'billUnit') THEN
      RETURN jsonb_build_object('refused','billClaim.unitMismatch'); END IF;
    IF cur IS NULL OR hit->>'orderCurrency' IS DISTINCT FROM cur THEN
      RETURN jsonb_build_object('refused','billClaim.currencyMismatch'); END IF; END LOOP; END IF;

  SELECT c INTO child FROM jsonb_array_elements(storage->'entities') c
    WHERE c->>'entityId'=binding#>>'{item,lines,entityId}' AND c ? 'legalEntity';
  SELECT f->>'physicalName' INTO quantity_column FROM jsonb_array_elements(child->'columns') f
    WHERE f->>'canonicalFieldId'=stock->>'quantityFieldId';
  SELECT r#>>'{relationColumn,physicalName}' INTO parent_column FROM jsonb_array_elements(storage->'relations') r
    WHERE r->>'relationId'=binding#>>'{item,lines,relationId}' AND r->>'sourceEntityId'=child->>'entityId'
      AND r->>'targetEntityId'=binding#>>'{item,entityId}' AND r->>'ownership'='parentScopedChild';
  SELECT r->>'targetEntityId' INTO receipt_type FROM jsonb_array_elements(storage->'relations') r
    WHERE r->>'relationId'=stock->>'receiptLink' AND r->>'sourceEntityId'=child->>'entityId';
  SELECT c.minor_unit INTO scale FROM platform.ledger_currencies c WHERE c.currency_code=cur;
  IF quantity_column IS NULL OR parent_column IS NULL OR receipt_type IS NULL OR scale IS NULL THEN
    RETURN jsonb_build_object('refused','billClaim.matchUndeclared'); END IF;
  EXECUTE format('SELECT jsonb_object_agg(record_id,trim_scale(%I::numeric)::text)
    FROM north_star_module.%I WHERE (tenant_id,environment_id,%I,legal_entity_id)=($1,$2,$3,$4)
      AND archived_at IS NULL',quantity_column,child->>'physicalTableName',parent_column)
    INTO quantities USING t,e,item_id,company;

  -- The same movement resolution as 0177, but an ambiguous or missing credit
  -- is "not this route", never an error in a preview.
  SELECT jsonb_agg(jsonb_build_object('id',l->>'lineId','quantity',quantities->>(l->>'lineId'),
      'cents',north_star_internal.ledger_minor_units((l->>'base')::numeric,scale),
      'movement',m.ids[1],'credits',coalesce(cardinality(m.ids),0)) ORDER BY l->>'lineId')
    INTO saved FROM jsonb_array_elements(facts->'lines') l
    CROSS JOIN LATERAL (
      SELECT array_agg(r.movement_id) AS ids FROM platform.stock_clearing_entitlements r
      JOIN platform.inventory_movement_facts f
        ON (f.tenant_id,f.environment_id,f.company_id,f.transaction_id,f.movement_id)=
           (r.tenant_id,r.environment_id,r.company_id,r.transaction_id,r.movement_id)
      WHERE (r.tenant_id,r.environment_id,r.company_id,r.currency_code)=(t,e,company,cur)
        AND f.source_line_entity_id=receipt_type
        AND r.source_line_id=(l->>'receipt')::uuid AND r.item_id=(l->>'item')::uuid) m;
  IF EXISTS (SELECT FROM jsonb_array_elements(saved) s
      WHERE (s->>'credits')::int<>1 OR s->>'quantity' IS NULL
        OR s->>'quantity' !~ '^(0|[1-9][0-9]{0,19})([.][0-9]{1,18})?$' OR (s->>'quantity')::numeric<=0
        OR (s->>'cents')::bigint<=0) THEN
    RETURN jsonb_build_object('refused','billClaim.receiptCredit'); END IF;

  -- BILL-PRICE-1: a bill type that chose it, for a person who may add its costs
  -- to stock and read what every one of these arrivals cost.
  follows:=north_star_internal.bill_price_follows(company,binding#>>'{item,entityId}',
    ARRAY(SELECT (s->>'movement')::uuid FROM jsonb_array_elements(saved) s));

  -- Held-free, full quantity: each receipt is unretired and this bill takes
  -- all of what is still open on it, at exactly its share of the cost. Where the
  -- difference follows the goods it may take a part, at the price it says.
  FOR grp IN
    SELECT r.movement_id,r.clearing_account_id,r.original_entry_id,r.original_line_number,
           r.quantity-used.units AS open_quantity,(r.amount_minor-used.cents)::bigint AS open_minor,
           EXISTS (SELECT FROM platform.stock_clearing_retirements x
             WHERE (x.tenant_id,x.environment_id,x.company_id,x.movement_id)=(t,e,company,r.movement_id)) AS retired,
           lines.billed,lines.cents,lines.items
    FROM (SELECT (s->>'movement')::uuid AS movement_id,sum((s->>'quantity')::numeric) AS billed,
            sum((s->>'cents')::bigint) AS cents,
            jsonb_agg(jsonb_build_object('id',s->>'id','quantity',s->>'quantity')) AS items
          FROM jsonb_array_elements(saved) s GROUP BY 1) lines
    JOIN platform.stock_clearing_entitlements r
      ON (r.tenant_id,r.environment_id,r.company_id,r.movement_id)=(t,e,company,lines.movement_id)
    CROSS JOIN LATERAL (
      SELECT coalesce(sum(s.quantity),0) AS units,coalesce(sum(s.clearing_minor),0) AS cents
      FROM platform.bill_clearing_settlements s
      WHERE (s.tenant_id,s.environment_id,s.company_id,s.movement_id)=(t,e,company,r.movement_id)
        AND s.reversal_of IS NULL AND NOT EXISTS (
          SELECT FROM platform.bill_clearing_settlements undo
          WHERE (undo.tenant_id,undo.environment_id,undo.company_id,undo.reversal_of)=(t,e,company,s.settlement_id))
    ) used
    ORDER BY r.movement_id LOOP
    IF grp.retired OR grp.open_quantity<=0 OR grp.open_minor<=0 THEN
      RETURN jsonb_build_object('refused','billClaim.receiptClosed'); END IF;
    IF grp.billed<>grp.open_quantity AND (NOT follows OR grp.billed>grp.open_quantity) THEN
      RETURN jsonb_build_object('refused','billClaim.partialQuantity'); END IF;
    IF grp.cents<>grp.open_minor AND NOT follows THEN
      RETURN jsonb_build_object('refused','billClaim.partialCost'); END IF;
    FOR share IN SELECT * FROM north_star_internal.bill_clearing_relief(grp.open_quantity,grp.open_minor,grp.items) LOOP
      SELECT s INTO saved_line FROM jsonb_array_elements(saved) s WHERE s->>'id'=share.bill_line_id::text;
      IF NOT follows AND share.clearing_minor IS DISTINCT FROM (saved_line->>'cents')::bigint THEN
        RETURN jsonb_build_object('refused','billClaim.lineShare'); END IF;
      SELECT x INTO hit FROM jsonb_array_elements(matched) x WHERE x->>'id'=share.bill_line_id::text;
      claims:=claims || jsonb_build_array(jsonb_build_object(
        'lineId',share.bill_line_id,'movementId',grp.movement_id,
        'quantity',(SELECT s->>'quantity' FROM jsonb_array_elements(saved) s WHERE s->>'id'=share.bill_line_id::text),
        'clearingMinor',share.clearing_minor::text,'clearingAccountId',grp.clearing_account_id,
        'originalEntryId',grp.original_entry_id,'originalLine',grp.original_line_number,
        'openQuantity',trim_scale(grp.open_quantity)::text,'openMinor',grp.open_minor::text,
        'supplierId',supplier,'orderId',hit->>'orderId','orderLineId',hit->>'orderLineId',
        'receiptLineId',hit->>'receipt','unit',hit->>'billUnit')
        || CASE WHEN terms ? 'alone' THEN jsonb_build_object('receiptId',hit->>'receiptHeader') ELSE '{}'::jsonb END
        || CASE WHEN share.clearing_minor=(saved_line->>'cents')::bigint THEN '{}'::jsonb
          ELSE jsonb_build_object('lineCostMinor',saved_line->>'cents','billPrice',hit->>'billPrice') END); END LOOP; END LOOP;
  IF jsonb_array_length(claims)<>jsonb_array_length(facts->'lines') THEN
    RETURN jsonb_build_object('refused','billClaim.linesChanged'); END IF;

  -- The matcher's own read of each posted receipt (0171), then its line
  -- checks (match-variance.ts): the posted currency and unit, the saved amount
  -- as quantity x unit price rounded once at the currency scale, and no price
  -- difference from the receipt's unit cost, so nothing can be held, unless the
  -- difference follows the goods.
  FOR hit IN SELECT x FROM jsonb_array_elements(matched) x LOOP
    SELECT s INTO saved_line FROM jsonb_array_elements(saved) s WHERE s->>'id'=hit->>'id';
    SELECT jsonb_agg(to_jsonb(p)) INTO posted FROM north_star_internal.match_posted_source(company,
      terms->>'receiptEntity',terms->>'receiptLineEntity',(hit->>'receiptHeader')::uuid,(hit->>'receipt')::uuid,
      terms->>'measureId',terms->>'linkId',terms->>'orderEntity',(hit->>'orderId')::uuid,
      (hit->>'orderLineId')::uuid,(hit->>'item')::uuid) p;
    IF jsonb_array_length(coalesce(posted,'[]'))<>1 OR posted->0->>'movement_id' IS DISTINCT FROM saved_line->>'movement' THEN
      RETURN jsonb_build_object('refused','billClaim.sourceUnavailable'); END IF;
    IF posted->0->>'currency' IS DISTINCT FROM cur THEN
      RETURN jsonb_build_object('refused','billClaim.currencyMismatch'); END IF;
    IF posted->0->>'unit_id' IS DISTINCT FROM hit->>'billUnit' THEN
      RETURN jsonb_build_object('refused','billClaim.unitMismatch'); END IF;
    IF hit->>'billPrice' IS NULL OR hit->>'billPrice' !~ '^[0-9]{1,24}([.][0-9]{1,18})?$'
       OR posted->0->>'unit_cost' !~ '^[0-9]{1,24}([.][0-9]{1,18})?$'
       OR round((saved_line->>'quantity')::numeric*(hit->>'billPrice')::numeric*power(10::numeric,scale)) IS DISTINCT FROM (saved_line->>'cents')::numeric THEN
      RETURN jsonb_build_object('refused','billClaim.amountMismatch'); END IF;
    IF (hit->>'billPrice')::numeric<>(posted->0->>'unit_cost')::numeric AND NOT follows THEN
      RETURN jsonb_build_object('refused','billClaim.priceVariance'); END IF;
    SELECT jsonb_agg(CASE WHEN c->>'lineId'=hit->>'id' AND c ? 'lineCostMinor'
        THEN c||jsonb_build_object('receivedPrice',posted->0->>'unit_cost') ELSE c END) INTO claims FROM jsonb_array_elements(claims) c; END LOOP;
  RETURN jsonb_build_object('claims',(SELECT jsonb_agg(c ORDER BY c->>'lineId') FROM jsonb_array_elements(claims) c)); END $$;

CREATE OR REPLACE FUNCTION north_star_internal.bill_issue_exact_lock(binding jsonb, storage jsonb, company uuid, claims jsonb)
RETURNS void LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  terms jsonb:=north_star_internal.bill_issue_exact_terms(binding,storage); s record; BEGIN
  IF terms IS NULL THEN RAISE EXCEPTION 'openItemPost.previewChanged'; END IF;
  FOR s IN SELECT * FROM (VALUES (1,'lineTable','lineId'),(2,'orderLineTable','orderLineId'),
      (3,'orderTable','orderId'),(4,'receiptTable','receiptLineId'),(5,'arrivalTable','receiptId')) v(n,tbl,id)
      -- BILL-FIRST-1: of a bill without an order the arrival itself says who supplied it.
      WHERE terms ? v.tbl ORDER BY n LOOP
    EXECUTE format('SELECT FROM north_star_module.%I WHERE (tenant_id,environment_id,legal_entity_id)=($1,$2,$3)
      AND record_id=ANY($4) ORDER BY record_id FOR SHARE',terms->>s.tbl)
      USING t,e,company,ARRAY(SELECT DISTINCT (c->>s.id)::uuid FROM jsonb_array_elements(claims) c); END LOOP; END $$;

CREATE OR REPLACE FUNCTION north_star_internal.match_posted_source(
  p_company uuid, p_delivery_entity text, p_line_entity text,
  p_delivery uuid, p_line uuid, p_measure text, p_link text,
  p_order_entity text, p_order uuid, p_order_line uuid, p_item uuid)
RETURNS TABLE(movement_id uuid, order_line_id uuid, delivery_line_id uuid,
  unit_id text, currency text, quantity text, amount_minor text,
  unit_cost text, minor_scale integer)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog,pg_temp AS $$
  -- Reopening and confirming again leaves both the old allocation and
  -- its compensation. Only a single live allocation can establish origin.
  WITH live AS (
    SELECT a.*,count(*) OVER () AS origins
    FROM platform.progress_allocations a
    WHERE a.tenant_id=north_star_internal.trusted_tenant_id()
      AND a.environment_id=north_star_internal.trusted_environment_id()
      AND a.company_id=p_company
      AND a.measure_id=p_measure
      AND a.link_id=p_link
      AND a.target_header_id=p_delivery
      AND a.target_line_id=p_line
      AND a.compensates IS NULL AND NOT a.reduces
      AND NOT EXISTS (SELECT FROM platform.progress_allocations undo
        WHERE undo.compensates=a.allocation_id)
  -- BILL-FIRST-1: asked without a measure, the goods came without an order: the arrival's own line is
  -- the origin, and only where no order counts it.
  ), origin AS (
    SELECT l.tenant_id,l.environment_id,l.company_id,l.target_header_id,l.target_line_id,
      l.source_parent_id,l.source_line_id,l.unit_id,l.quantity,l.origins FROM live l
    UNION ALL
    SELECT north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),p_company,p_delivery,p_line,
      NULL::uuid,NULL::uuid,NULL::text,NULL::numeric,1
    WHERE p_measure IS NULL AND p_link IS NULL AND p_order_line IS NULL
      AND NOT EXISTS (SELECT FROM platform.progress_allocations a
        WHERE a.tenant_id=north_star_internal.trusted_tenant_id() AND a.environment_id=north_star_internal.trusted_environment_id()
          AND a.company_id=p_company AND a.target_line_id=p_line AND a.compensates IS NULL
          AND NOT EXISTS (SELECT FROM platform.progress_allocations undo WHERE undo.compensates=a.allocation_id))
  ), booked AS (
    SELECT m.movement_id,a.source_line_id,m.source_line_id AS delivered,
      m.base_unit_id,k.currency,trim_scale(r.quantity)::text AS units,
      r.amount_minor::text AS minor,line->>'unitCost' AS price,k.minor_scale::integer,
      count(*) OVER () AS candidates
    FROM origin a
    JOIN platform.inventory_movement_facts m
      ON (m.tenant_id,m.environment_id,m.company_id,m.source_record_id,m.source_line_id)=
         (a.tenant_id,a.environment_id,a.company_id,a.target_header_id,a.target_line_id)
    JOIN platform.inventory_document_grants g
      ON (g.tenant_id,g.environment_id,g.company_id,g.transaction_id)=
         (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)
    JOIN LATERAL jsonb_array_elements(g.reviewed->'lines') line ON line->>'id'=m.source_line_id::text
    JOIN platform.stock_clearing_entitlements r
      ON (r.tenant_id,r.environment_id,r.company_id,r.movement_id,r.transaction_id)=
         (m.tenant_id,m.environment_id,m.company_id,m.movement_id,m.transaction_id)
    JOIN platform.inventory_cost_components k
      ON (k.tenant_id,k.environment_id,k.company_id,k.movement_id)=
         (m.tenant_id,m.environment_id,m.company_id,m.movement_id)
    JOIN platform.stock_accounting_outcomes o
      ON (o.tenant_id,o.environment_id,o.company_id,o.transaction_id)=
         (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)
    LEFT JOIN platform.stock_accounting_releases x
      ON (x.tenant_id,x.environment_id,x.company_id,x.transaction_id)=
         (o.tenant_id,o.environment_id,o.company_id,o.transaction_id)
    JOIN platform.ledger_lines l
      ON (l.tenant_id,l.environment_id,l.company_id,l.entry_id,l.line_number)=
         (r.tenant_id,r.environment_id,r.company_id,r.original_entry_id,r.original_line_number)
    WHERE a.origins=1
      AND m.source_entity_id=p_delivery_entity
      AND m.source_line_entity_id=p_line_entity
      AND CASE WHEN p_measure IS NULL THEN m.effect='receive' AND m.reversal_of_movement_id IS NULL
        ELSE a.source_parent_id=p_order AND a.source_line_id=p_order_line
          AND m.cost_object_entity_id=p_order_entity AND m.cost_object_record_id=a.source_parent_id
          AND m.base_unit_id=a.unit_id AND m.quantity_delta=a.quantity END
      AND m.item_id=p_item
      AND north_star_internal.stock_receipt_line_matches(g,m)
      AND north_star_internal.inventory_cost_matches(g,m)
      AND line->>'currency'=k.currency
      -- The percentage check uses the reviewed decimal. Compare it to
      -- the frozen rational without division or rounding.
      AND CASE WHEN line->>'unitCost' ~ '^[0-9]{1,24}([.][0-9]{1,18})?$'
        THEN (k.unit_cost->>'n')::numeric=(line->>'unitCost')::numeric*(k.unit_cost->>'d')::numeric
        ELSE false END
      AND (r.source_entity_id,r.source_record_id,r.source_line_id,r.item_id,r.base_unit_id,r.quantity)=
          (m.source_entity_id,m.source_record_id,m.source_line_id,m.item_id,m.base_unit_id,m.quantity_delta)
      AND r.amount_minor=k.minor_delta AND r.currency_code=k.currency
      AND o.mirror_of IS NULL AND m.movement_id=ANY(o.movement_ids)
      AND o.currency_code=k.currency AND coalesce(o.entry_id,x.entry_id)=r.original_entry_id
      AND l.side='C' AND l.account_id=r.clearing_account_id
      AND l.amount=r.amount_minor AND l.currency_code=r.currency_code
      AND NOT EXISTS (SELECT FROM platform.stock_clearing_retirements retired
        WHERE (retired.tenant_id,retired.environment_id,retired.company_id,retired.movement_id)=
              (r.tenant_id,r.environment_id,r.company_id,r.movement_id))
  )
  SELECT b.movement_id,b.source_line_id,b.delivered,b.base_unit_id,b.currency,
         b.units,b.minor,b.price,b.minor_scale FROM booked b WHERE b.candidates=1
$$;

-- A bill beside its own arrival, in one transaction (part 3b). `movements`: which arrivals a bill clears,
-- written before its entry. IDs only; nobody reads them but the function below. Older rows have none.
ALTER TABLE platform.bill_clearing_claims ADD COLUMN movements uuid[];

-- 0348's text: the claim names its movements.
CREATE OR REPLACE FUNCTION north_star_internal.open_item_post_claimed(grant_key uuid, released uuid, operation text, item_id uuid)
RETURNS void LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  g platform.open_item_approval_grants; binding jsonb; item jsonb; storage jsonb; header jsonb; company uuid;
  facts jsonb; plan jsonb; claim uuid; taxed jsonb; claims jsonb; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  SELECT * INTO g FROM platform.open_item_approval_grants a WHERE (a.tenant_id,a.environment_id,a.grant_id)=(t,e,grant_key);
  IF FOUND THEN binding := north_star_internal.open_item_post_binding(released,operation,g.capability_id); END IF;
  -- BC-2: a claimed bill's void claims its exact mirror, then undoes every
  -- settlement of the issue, in the same writer call.
  IF binding->>'bindingVersion' = 'openItem.void/v1' AND EXISTS (SELECT FROM platform.bill_clearing_claims c
      WHERE (c.tenant_id,c.environment_id,c.entity_id,c.record_id,c.reason_code)=
            (t,e,binding#>>'{item,entityId}',item_id,'openItem.issue')) THEN
    PERFORM north_star_internal.bill_void_exact(grant_key,released,operation,item_id,binding);
    RETURN; END IF;
  IF binding->>'bindingVersion' IS DISTINCT FROM 'openItem.issue/v2'
     OR g.capability_id IS DISTINCT FROM 'northstar.openitem:capability.open_item_issue'
     OR g.consumed_xact IS DISTINCT FROM pg_current_xact_id() THEN
    -- The moved v2 body refuses any such grant itself; anything else is v1 or void.
    IF binding->>'bindingVersion' = 'openItem.issue/v2' THEN
      PERFORM north_star_internal.open_item_post(grant_key,released,operation,item_id);
    ELSE PERFORM north_star_internal.open_item_post_v1(grant_key,released,operation,item_id); END IF;
    RETURN; END IF;
  item := binding->'item';
  storage := north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.storage-target');
  SELECT h INTO STRICT header FROM jsonb_array_elements(storage->'entities') h WHERE h->>'entityId'=item->>'entityId' AND h ? 'legalEntity';
  EXECUTE format('SELECT legal_entity_id FROM north_star_module.%I WHERE (tenant_id,environment_id,record_id)=($1,$2,$3)
    AND archived_at IS NULL FOR NO KEY UPDATE',header->>'physicalTableName') INTO company USING t,e,item_id;
  IF company IS NOT NULL THEN facts := north_star_internal.open_item_post_facts(binding,storage,item_id,company); END IF;
  IF facts ? 'billClaims' THEN
    -- The compared records, then the receipts in movement order, then the
    -- claims again from a fresh snapshot: a supplier, order, unit or bill that
    -- changed after approval changes them, so the confirmed digest no longer
    -- matches and nothing is claimed.
    taxed := north_star_internal.open_item_assessed_tax(item->>'entityId',item_id,company,g.invocation_id);
    PERFORM north_star_internal.bill_price_lock(storage,company,ARRAY(SELECT (c->>'movementId')::uuid
      FROM jsonb_array_elements(north_star_internal.bill_tax_claims(facts->'billClaims',taxed->'allocations',facts->>'currency')) c WHERE c ? 'lineCostMinor'));
    PERFORM north_star_internal.bill_issue_exact_lock(binding,storage,company,facts->'billClaims');
    PERFORM FROM north_star_internal.bill_lock_receipts(company,facts->>'currency',
      ARRAY(SELECT DISTINCT (c->>'movementId')::uuid FROM jsonb_array_elements(facts->'billClaims') c));
    facts := north_star_internal.open_item_post_facts(binding,storage,item_id,company);
    IF NOT facts ? 'billClaims' THEN RAISE EXCEPTION 'openItemPost.previewChanged'; END IF;
    claims := north_star_internal.bill_tax_claims(facts->'billClaims',taxed->'allocations',facts->>'currency');
    plan := north_star_internal.open_item_post_plan(binding,company,item_id,facts || taxed-'components',taxed->'components');
    IF plan->>'disposition'='posted' AND g.input#>>'{arguments,postingDigest}' = plan->>'postingDigest' THEN
      -- The provenance is the confirmed body's own (0102), so the claim's
      -- digest is the entry's digest or the writer refuses.
      INSERT INTO platform.bill_clearing_claims
        (tenant_id,environment_id,company_id,entity_id,record_id,reason_code,grant_id,release_id,taken_from,movements,inputs_digest)
        VALUES (t,e,company,item->>'entityId',item_id,'openItem.issue',grant_key,released,
          CASE WHEN plan ? 'priceDifference' THEN (SELECT jsonb_agg(DISTINCT l->'item') FROM jsonb_array_elements(plan#>'{priceDifference,lines}') l)
            -- And each record that nothing but tax goes to: the take names it, nobody chose it.
            || (SELECT coalesce(jsonb_agg(r ORDER BY r::text COLLATE "C"),'[]') FROM (SELECT jsonb_build_object('entity',took->'entity','record',took->'record') AS r
              FROM jsonb_array_elements(plan#>'{priceDifference,lines}') l CROSS JOIN LATERAL jsonb_array_elements(l->'gone') took
              WHERE took->>'record' IS NOT NULL GROUP BY 1 HAVING bool_and(l->>'receivedPrice' IS NULL)) alone) END,
          ARRAY(SELECT DISTINCT (c->>'movementId')::uuid FROM jsonb_array_elements(facts->'billClaims') c),
          north_star_internal.ledger_entry_digest(company,'posting',facts->>'currency',
            north_star_internal.ledger_civil_date(facts->>'day'),plan->'legs',
            jsonb_build_object('sourceTypeId',item->>'entityId','recordId',item_id,'sourceHeaderRevision',facts->'revision','sourceLineSetVersion',0,
              'ruleId',item#>>'{posting,id}','ruleVersion',item#>>'{posting,version}','reasonCode','openItem.issue','mapVersion',plan->'mapVersion',
              'lineSetDigest',g.input#>>'{arguments,lineSetDigest}','postingDigest',plan->>'postingDigest','grantId',grant_key)))
        RETURNING claim_id INTO claim; END IF; END IF;
  PERFORM north_star_internal.open_item_post(grant_key,released,operation,item_id);
  -- After the one writer call, so the confirmed body's own plan sees the
  -- receipts as approved. The deferred check below ties both to the entry.
  IF claim IS NOT NULL THEN
    INSERT INTO platform.bill_clearing_settlements
      (tenant_id,environment_id,company_id,claim_id,movement_id,bill_line_id,currency_code,
       quantity,clearing_minor,line_cost_minor,price_variance_minor,tax_variance_minor)
      SELECT t,e,company,claim,(c->>'movementId')::uuid,(c->>'lineId')::uuid,facts->>'currency',
        (c->>'quantity')::numeric,(c->>'clearingMinor')::bigint,coalesce(c->>'lineCostMinor',c->>'clearingMinor')::bigint,
        coalesce(c->>'lineCostMinor',c->>'clearingMinor')::bigint-(c->>'clearingMinor')::bigint-coalesce(c->>'taxMinor','0')::bigint,
        coalesce(c->>'taxMinor','0')::bigint
      FROM jsonb_array_elements(claims) c ORDER BY c->>'lineId';
    IF plan ? 'priceDifference' THEN
      PERFORM north_star_internal.bill_price_book(released,operation,company,item->>'entityId',item_id,grant_key,plan->'priceDifference'); END IF; END IF; END $$;

-- 0311's text and one more kind of entry.
CREATE OR REPLACE FUNCTION north_star_internal.ledger_entry_planned(company uuid, kind text, lines jsonb, provenance jsonb, original uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE WHEN cardinality(s.mirrors) > 0
    THEN s.company_id = company AND north_star_internal.ledger_mirror_planned(s, kind, provenance, original)
    ELSE coalesce(kind = 'posting' AND (original IS NULL OR provenance->>'reasonCode' = 'stock.shipmentMirror')
      AND s.company_id = company
      AND CASE
        -- DROP-SHIP-1: an arrival beside the slip that takes the same goods to the customer; and
        -- the undo of both: the slip put back, the goods sent back. Each item its movements name.
        WHEN provenance->>'reasonCode' IN ('stock.receipt', 'stock.shipmentPartReturn', 'stock.shipmentMirror', 'stock.supplierReturn')
          THEN provenance->>'sourceTypeId' = 'northstar.stock:transaction'
          AND (SELECT bool_and(m.item_id = ANY (s.items) AND (m.effect, m.quantity_delta > 0) IN (VALUES
              ('receive', provenance->>'reasonCode' = 'stock.receipt'),
              ('return', provenance->>'reasonCode' IN ('stock.shipmentPartReturn', 'stock.shipmentMirror')))
              AND (m.effect = 'receive') = (provenance->>'reasonCode' IN ('stock.receipt', 'stock.supplierReturn')))
            FROM platform.inventory_movement_facts m WHERE (m.tenant_id, m.environment_id, m.company_id, m.transaction_id) =
              (s.tenant_id, s.environment_id, s.company_id, (provenance->>'recordId')::uuid)) IS TRUE
        ELSE CASE provenance->>'reasonCode'
        -- A slip at cost: each item its stock movements name.
        WHEN 'stock.shipment' THEN provenance->>'sourceTypeId' = 'northstar.stock:transaction'
          AND EXISTS (SELECT FROM platform.inventory_movement_facts m WHERE (m.tenant_id, m.environment_id, m.company_id, m.transaction_id) =
            (s.tenant_id, s.environment_id, s.company_id, (provenance->>'recordId')::uuid))
          AND NOT EXISTS (SELECT FROM platform.inventory_movement_facts m WHERE (m.tenant_id, m.environment_id, m.company_id, m.transaction_id) =
            (s.tenant_id, s.environment_id, s.company_id, (provenance->>'recordId')::uuid)
              AND (m.effect <> 'issue' OR m.item_id <> ALL (s.items)))
        -- A customer's invoice, or a payment to a supplier: the series its number came from.
        WHEN 'openItem.issue' THEN EXISTS (SELECT FROM platform.open_item_issued_numbers n
            WHERE (n.tenant_id, n.environment_id, n.legal_entity_id, n.record_id) =
              (s.tenant_id, s.environment_id, s.company_id, (provenance->>'recordId')::uuid) AND n.sequence_id = ANY (s.sequences))
          AND ((EXISTS (SELECT FROM jsonb_array_elements(lines) l
              WHERE l->>'roleId' = 'northstar.ledger:role.receivable' AND l->>'side' = 'D')
            AND NOT EXISTS (SELECT FROM jsonb_array_elements(lines) l WHERE l->>'roleId' = 'northstar.ledger:role.payable'))
          -- BOOKS-MONTH-1: payable against cash alone. A supplier's bill or credit has another line.
          OR (jsonb_array_length(lines) = 2
            AND EXISTS (SELECT FROM jsonb_array_elements(lines) l WHERE l->>'roleId' = 'northstar.ledger:role.payable' AND l->>'side' = 'D')
            AND EXISTS (SELECT FROM jsonb_array_elements(lines) l WHERE l->>'roleId' = 'northstar.ledger:role.cash' AND l->>'side' = 'C'))
          -- BILL-FIRST-1: a supplier's bill whose goods came in in this very transaction: its claim
          -- names their movements, and every one was written here, of an item the plan holds. What it
          -- clears then belongs to nobody else, so nothing is waited for behind the books.
          OR EXISTS (SELECT FROM platform.bill_clearing_claims c
            WHERE (c.tenant_id, c.environment_id, c.company_id, c.entity_id, c.record_id, c.reason_code, c.claimed_xact) =
              (s.tenant_id, s.environment_id, s.company_id, provenance->>'sourceTypeId', (provenance->>'recordId')::uuid,
                'openItem.issue', s.planned_xact)
              AND cardinality(c.movements) > 0
              AND NOT EXISTS (SELECT FROM unnest(c.movements) named(id) LEFT JOIN platform.inventory_movement_facts m
                ON (m.tenant_id, m.environment_id, m.company_id, m.movement_id) = (s.tenant_id, s.environment_id, s.company_id, named.id)
                WHERE (m.effect = 'receive' AND m.quantity_delta > 0 AND m.item_id = ANY (s.items)
                  AND m.xmin = pg_current_xact_id()::xid) IS NOT TRUE)))
          -- A line that bills what was taken holds the key of its order line (0262): no class of the plan.
          AND NOT EXISTS (SELECT FROM platform.open_item_supplied_lines o WHERE (o.tenant_id, o.environment_id, o.item_id) =
            (s.tenant_id, s.environment_id, (provenance->>'recordId')::uuid) AND o.origin_line_id IS NOT NULL AND o.released_at IS NULL)
        ELSE false END END, false) END
    FROM north_star_internal.ledger_entry_plans s WHERE (s.tenant_id, s.environment_id, s.planned_xact) =
      (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), pg_current_xact_id())
      AND s.began_at = transaction_timestamp() $$;

-- 0301's text: an arrival of a list is refused where its entry would be held.
CREATE OR REPLACE FUNCTION north_star_internal.stock_book_document_v7(a platform.inventory_document_grants) RETURNS void
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=a.tenant_id; e uuid:=a.environment_id; c uuid:=a.company_id; tx uuid:=a.transaction_id;
  instant timestamptz:=(a.reviewed->>'effectiveAt')::timestamptz; revision bigint:=a.source_revision+1;
  b platform.stock_accounting_companies; books platform.ledger_companies; cur text; total bigint;
  original uuid; source platform.stock_accounting_outcomes; held text; entry uuid; ids uuid[];
  asset_account uuid; counter_account uuid; part boolean:=a.reviewed ? 'partReturn'; incoming boolean:=coalesce(a.reviewed->>'effect'='receive',false); BEGIN
  SELECT * INTO b FROM platform.stock_accounting_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c);
  IF NOT FOUND THEN
    IF a.reviewed ? 'stockJournal' THEN RAISE EXCEPTION 'stockAccounting.unavailable'; END IF;
    RETURN; END IF;
  -- A unit's transfer moves no value: one neutral decision and no journal. Its pair
  -- was compared with the review and the stored rows by inventory_reviewed_movements.
  IF a.reviewed ? 'custody' THEN
    IF a.book_plan IS NOT NULL OR a.reviewed ? 'stockJournal'
      OR (SELECT count(*)=2 AND count(DISTINCT m.effect)=2 AND count(DISTINCT m.item_id)=1 AND sum(m.quantity_delta)=0
          AND bool_and(m.effect IN ('transferIn','transferOut') AND m.disposition='quantityOnly' AND m.basis_digest IS NULL
            AND m.operation_id=a.operation_id AND m.source_record_id=a.source_record_id)
        FROM platform.inventory_movement_facts m WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx)) IS NOT TRUE
      OR EXISTS (SELECT FROM platform.inventory_movement_facts m JOIN platform.inventory_cost_components k
        USING(tenant_id,environment_id,company_id,movement_id)
        WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx))
      THEN RAISE EXCEPTION 'stockAccounting.costHoldRefused'; END IF;
    -- As a legacy location transfer (0164): not before the company's books start.
    IF (SELECT bool_and(north_star_internal.ledger_business_day(c,m.effective_at)>=l.books_start)
        FROM platform.inventory_movement_facts m JOIN platform.ledger_companies l USING(tenant_id,environment_id,company_id)
        WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx)) IS NOT TRUE
      THEN RAISE EXCEPTION 'stockAccounting.beforeBooks'; END IF;
    INSERT INTO platform.stock_accounting_obligations(tenant_id,environment_id,company_id,transaction_id,document_grant,document_xact)
      VALUES(t,e,c,tx,a.grant_id,pg_current_xact_id());
    INSERT INTO platform.stock_accounting_outcomes(tenant_id,environment_id,company_id,transaction_id,disposition)
      VALUES(t,e,c,tx,'neutralTransfer');
    RETURN; END IF;
  IF a.reviewed ? 'merge' THEN
    PERFORM north_star_internal.stock_book_merge(a);
    RETURN; END IF;
  IF a.book_plan IS NULL OR NOT a.reviewed @> '{"stockJournal":true}'
      OR north_star_internal.inventory_press_route(a.operation_id,c,a.release_id) IS NULL
      OR NOT EXISTS (SELECT FROM platform.stock_document_routes WHERE
        (tenant_id,environment_id,company_id,release_id,operation_id)=(t,e,c,a.release_id,a.operation_id))
    THEN RAISE EXCEPTION 'stockAccounting.valuedRefused'; END IF;
  IF incoming THEN
    counter_account:=b.clearing_account;
  ELSE
    SELECT cost_account INTO STRICT counter_account FROM platform.stock_cost_of_sales_accounts
      WHERE (tenant_id,environment_id,company_id)=(t,e,c); END IF;
  IF EXISTS (SELECT FROM platform.inventory_movement_facts m
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx)
        AND (m.disposition<>'complete' OR m.operation_id<>a.operation_id OR m.source_record_id<>a.source_record_id
          OR m.effect<>CASE WHEN incoming THEN 'receive' WHEN a.reviewed ? 'originalTransaction' THEN 'return' ELSE 'issue' END
          OR north_star_internal.inventory_cost_matches(a,m) IS NOT TRUE
          OR (SELECT count(*) FROM platform.inventory_cost_components k
            WHERE (k.tenant_id,k.environment_id,k.company_id,k.movement_id)=(t,e,c,m.movement_id))<>1))
    THEN RAISE EXCEPTION 'stockAccounting.costHoldRefused'; END IF;
  IF a.reviewed ? 'originalTransaction' THEN
    SELECT * INTO source FROM platform.stock_accounting_outcomes WHERE
      (tenant_id,environment_id,company_id,transaction_id)=(t,e,c,(a.reviewed->>'originalTransaction')::uuid);
    IF NOT FOUND OR source.disposition='neutralTransfer' THEN RAISE EXCEPTION 'stockAccounting.partialReversal'; END IF;
    cur:=source.currency_code;
    original:=coalesce(source.entry_id,(SELECT r.entry_id FROM platform.stock_accounting_releases r
      WHERE (r.tenant_id,r.environment_id,r.company_id,r.transaction_id)=(t,e,c,source.transaction_id)));
    IF source.disposition='held' AND original IS NULL THEN RAISE EXCEPTION 'stockAccounting.heldReversal'; END IF;
    IF part THEN
      -- Chosen lines at the cost they went out at: each part's exact share, and
      -- its cents by the one formula, were compared with the original by
      -- inventory_reviewed_movements. Here: one posted issue, in one currency.
      IF source.mirror_of IS NOT NULL OR source.returns_of IS NOT NULL OR EXISTS (SELECT FROM platform.inventory_movement_facts m
          JOIN platform.inventory_cost_components k USING(tenant_id,environment_id,company_id,movement_id)
          WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx)
            AND NOT EXISTS (SELECT FROM platform.inventory_movement_facts issued
              WHERE (issued.tenant_id,issued.environment_id,issued.company_id,issued.movement_id)=(t,e,c,m.reversal_of_movement_id)
                AND issued.transaction_id=source.transaction_id AND issued.effect='issue' AND k.currency=cur
                AND k.covered_quantity_delta=north_star_internal.stock_rational_of(m.quantity_delta)))
        THEN RAISE EXCEPTION 'stockAccounting.partialReversal'; END IF; END IF;
    -- The full movement bijection, original issue and opposite quantities
    -- were checked by inventory_reviewed_movements. Mirror each frozen cent.
    IF NOT part AND EXISTS (SELECT FROM platform.inventory_movement_facts m
        JOIN platform.inventory_cost_components k USING(tenant_id,environment_id,company_id,movement_id)
        WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx)
          AND NOT EXISTS (SELECT FROM platform.inventory_cost_components v JOIN platform.inventory_movement_facts issued
              USING(tenant_id,environment_id,company_id,movement_id)
            WHERE (v.tenant_id,v.environment_id,v.company_id,v.movement_id,v.currency)=(t,e,c,m.reversal_of_movement_id,cur)
              AND issued.transaction_id=source.transaction_id AND issued.effect='issue'
              AND k.currency=v.currency AND k.minor_scale=v.minor_scale AND k.minor_delta=-v.minor_delta
              AND k.unit_cost=v.unit_cost AND k.covered_quantity_delta=north_star_internal.stock_rational_of(m.quantity_delta)
              AND k.value_delta=jsonb_build_object('n',(-(v.value_delta->>'n')::numeric)::text,'d',v.value_delta->>'d')))
      THEN RAISE EXCEPTION 'stockAccounting.partialReversal'; END IF;
  ELSIF incoming THEN
    -- inventory_actual_receipt_matches has already reconciled the grant to
    -- the posted fields. Require the stored components in that one currency.
    cur:=a.reviewed#>>'{lines,0,currency}';
    IF cur IS NULL OR EXISTS (
      SELECT FROM platform.inventory_movement_facts m
        JOIN platform.inventory_cost_components k USING(tenant_id,environment_id,company_id,movement_id)
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx)
        AND (k.currency<>cur OR k.minor_delta<0 OR m.quantity_delta<=0))
      THEN RAISE EXCEPTION 'stockAccounting.costHoldRefused'; END IF;
  ELSE
    cur:=north_star_internal.stock_ship_relief(t,e,c,tx); END IF;
  -- Check after all reads which can accept a hold release. At READ COMMITTED
  -- a release can become visible during relief; once read, it is immutable.
  -- Validate its day before any decision, including a zero-value decision.
  PERFORM north_star_internal.stock_require_append(t,e,c,tx);
  SELECT coalesce(sum(k.minor_delta),0),array_agg(m.movement_id ORDER BY m.source_line_id) INTO total,ids
    FROM platform.inventory_movement_facts m LEFT JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
    WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx);
  INSERT INTO platform.stock_accounting_obligations(tenant_id,environment_id,company_id,transaction_id,document_grant,document_xact)
    VALUES(t,e,c,tx,a.grant_id,pg_current_xact_id());
  IF total=0 THEN
    INSERT INTO platform.stock_accounting_outcomes(tenant_id,environment_id,company_id,transaction_id,disposition,currency_code,known_minor,mirror_of,returns_of,movement_ids)
      VALUES(t,e,c,tx,'zeroValue',cur,0,CASE WHEN NOT part THEN source.transaction_id END,CASE WHEN part THEN source.transaction_id END,ids);
    RETURN; END IF;
  -- A part goes back to the accounts its issue used, not to today's settings.
  asset_account:=b.asset_account;
  IF part THEN
    SELECT min(l.account_id::text) FILTER (WHERE l.role_id='northstar.ledger:role.inventory_asset')::uuid,
        min(l.account_id::text) FILTER (WHERE l.role_id='northstar.ledger:role.cost_of_sales')::uuid INTO asset_account,counter_account
      FROM platform.ledger_lines l WHERE (l.tenant_id,l.environment_id,l.company_id,l.entry_id,l.currency_code)=(t,e,c,original,cur);
    IF asset_account IS NULL OR counter_account IS NULL THEN RAISE EXCEPTION 'stockAccounting.partialReversal'; END IF; END IF;
  -- The writer's closed-through row, FOR SHARE, decides open or held under the lock the writer itself takes.
  SELECT * INTO STRICT books FROM platform.ledger_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c) FOR SHARE;
  -- A mirror can legally use a retired account in the general writer.
  -- Freeze both mappings in writer order before deciding whether to hold.
  PERFORM FROM platform.ledger_accounts WHERE (tenant_id,environment_id,company_id)=(t,e,c)
    AND account_id IN (asset_account,counter_account) ORDER BY account_id FOR SHARE;
  IF books.closed_through IS NOT NULL AND north_star_internal.ledger_business_day(c,instant)<=books.closed_through THEN held:='ledgerClosed';
  ELSIF (SELECT count(*) FROM platform.ledger_accounts WHERE (tenant_id,environment_id,company_id)=(t,e,c) AND active
      AND account_id IN (asset_account,counter_account))<>2 THEN held:='missingMap'; END IF;
  -- BILL-FIRST-1: by hand the arrival waits for the books. In a list all of it stands or nothing; the mark
  -- only ever refuses.
  IF held IS NOT NULL AND incoming AND current_setting('north_star.goods_in_list',true)='yes' THEN
    RAISE EXCEPTION 'stockAccounting.heldInList: %',held||CASE WHEN held='ledgerClosed'
      THEN ' '||books.closed_through||' '||north_star_internal.ledger_business_day(c,instant) ELSE '' END; END IF;
  IF held IS NULL AND part THEN
    entry:=north_star_internal.stock_books_return_part(a.release_id,c,tx,cur,instant,original,'stock.shipmentPartReturn',revision);
  ELSIF held IS NULL THEN
    entry:=north_star_internal.stock_books_write(a.release_id,c,tx,cur,instant,original,
      CASE WHEN incoming THEN 'stock.receipt' WHEN original IS NULL THEN 'stock.shipment' ELSE 'stock.shipmentMirror' END,revision); END IF;
  INSERT INTO platform.stock_accounting_outcomes(tenant_id,environment_id,company_id,transaction_id,disposition,currency_code,
      known_minor,entry_id,hold_reason,mirror_of,returns_of,movement_ids)
    VALUES(t,e,c,tx,CASE WHEN held IS NULL THEN 'posted' ELSE 'held' END,cur,total,entry,held,
      CASE WHEN NOT part THEN source.transaction_id END,CASE WHEN part THEN source.transaction_id END,ids); END $$;

-- 0174's text with 0181's SECURITY DEFINER, stated again: a bill's entry may stand beside the entry of
-- goods that came in only when this very transaction wrote that arrival and this very bill settles each of
-- its lines that has a cost. It reads what was settled, not the names on the claim. Unknown refuses.
CREATE OR REPLACE FUNCTION north_star_internal.bill_claim_posted() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  IF NEW.claimed_xact<>pg_current_xact_id() OR NOT EXISTS (
    SELECT FROM platform.open_item_post_dispositions d
    JOIN platform.open_item_approval_grants g USING(tenant_id,environment_id,grant_id)
    JOIN platform.ledger_entries e USING(tenant_id,environment_id,company_id,entry_id,currency_code)
    JOIN north_star_internal.ledger_claimed_origins a
      ON (a.tenant_id,a.environment_id,a.company_id,a.release_id,a.claimed_xact,a.inputs_digest)=
         (d.tenant_id,d.environment_id,d.company_id,g.release_id,g.consumed_xact,e.inputs_digest)
    WHERE (d.tenant_id,d.environment_id,d.company_id,d.entity_id,d.record_id,d.reason_code,d.grant_id)=
          (NEW.tenant_id,NEW.environment_id,NEW.company_id,NEW.entity_id,NEW.record_id,NEW.reason_code,NEW.grant_id)
      AND (a.release_id,a.claimed_xact,a.inputs_digest)=(NEW.release_id,NEW.claimed_xact,NEW.inputs_digest)
      AND a.original_entry_id IS NOT DISTINCT FROM NEW.original_entry_id
      AND NOT EXISTS (SELECT FROM platform.stock_books_claims b WHERE b.claimed_xact=a.claimed_xact AND (
            NEW.reason_code='openItem.issue'
        AND (b.tenant_id,b.environment_id,b.company_id)=(NEW.tenant_id,NEW.environment_id,NEW.company_id)
        AND b.original_entry_id IS NULL
        AND b.inputs_digest<>NEW.inputs_digest
        -- A document's arrival written by this transaction, not an older one released in it.
        AND EXISTS (SELECT FROM platform.stock_accounting_obligations o
          WHERE (o.tenant_id,o.environment_id,o.company_id,o.transaction_id)=(b.tenant_id,b.environment_id,b.company_id,b.transaction_id)
            AND o.document_xact=NEW.claimed_xact)
        AND EXISTS (SELECT FROM platform.stock_clearing_entitlements r
          WHERE (r.tenant_id,r.environment_id,r.company_id,r.transaction_id)=(b.tenant_id,b.environment_id,b.company_id,b.transaction_id))
        AND NOT EXISTS (SELECT FROM platform.inventory_movement_facts m
          LEFT JOIN platform.stock_clearing_entitlements r USING (tenant_id,environment_id,company_id,movement_id)
          WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(b.tenant_id,b.environment_id,b.company_id,b.transaction_id)
            AND (m.effect<>'receive' OR m.quantity_delta<=0 OR m.reversal_of_movement_id IS NOT NULL
              OR (r.movement_id IS NOT NULL AND (r.original_entry_id=d.entry_id OR NOT EXISTS (
                SELECT FROM platform.bill_clearing_settlements s
                WHERE (s.tenant_id,s.environment_id,s.company_id,s.claim_id,s.movement_id)=
                      (NEW.tenant_id,NEW.environment_id,NEW.company_id,NEW.claim_id,m.movement_id) AND s.reversal_of IS NULL)))))
      ) IS NOT TRUE)
  ) THEN RAISE EXCEPTION 'billClaim.postingRequired'; END IF;
  RETURN NULL; END $$;
