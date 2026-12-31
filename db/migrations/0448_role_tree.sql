-- RECORD-TREE-6: what is a role's own passes down a tree of records, where a company chose it.
-- For the owner, all that is new here. One part of a change stays closed in the real sign-in, alone and inside a set
-- (staff_member_closed_part, 0445's text and one line more). Two functions that only the ones below may ask: own_rule
-- (which records a choice makes own, so that two roles are compared by all of it) and record_own_by_tree (whether one
-- record names the person, or stands under one that does). The two questions of 0379 are stated again with them, and
-- their copies for a page of ended links (0393) are made from the new texts. No table, login, role, right or grant.
CREATE OR REPLACE FUNCTION north_star_internal.staff_member_closed_part(member jsonb) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS (SELECT FROM (VALUES
      ('addDocumentTemplateRevision','$.**.retireCustomerLinks'),
      ('retireDocumentTemplate','$.**.retireCustomerLinks'),
      ('addDocumentField','$.**.type ? (@ == "signature")'),
      -- BANK-RULES-1: a rule that goes with nobody asked.
      ('declareRowRule','$.**.alone'),
      -- BANK-MATCH-1: what is booked with nobody asked.
      ('declareMatching','$.**.byItself'),
      ('guardMove','$.**.kind ? (@ == "signed")'),
      ('addUploadCategory','$.**.visibility ? (@ == "customer")'),
      ('addLink','$.**.recipientScope'),
      ('addPopupActionRevision','$.**.kind ? (@ == "workflowStart")'),
      -- BUTTON-ACTS-1: a button that starts an engine's action.
      ('addPopupActionRevision','$.**.kind ? (@ == "engineAction")'),
      ('declareDocumentGeneration','$.**.taxCode'),
      ('declareDocumentGeneration','$.**.perLinked'),
      ('declareDocumentGeneration','$.**.share'),
      -- TOGETHER-1: a customer of each line, one draft for each.
      ('declareDocumentGeneration','$.**.eachCustomer'),
      ('declareDocumentGeneration','$.**.kind ? (@ == "unusedTime")'),
      -- RECORD-FOLLOWS-2: two buttons told apart by a choice; dates copied with their time.
      ('declareDocumentGeneration','$.**.mark'),
      ('declareDocumentGeneration','$.**.moments'),
      -- OUTSIDE-1-A5: several lists of lines, chosen lines, copied choices and addresses.
      ('declareDocumentGeneration','$.**.moreLines'),
      ('declareDocumentGeneration','$.**.only'),
      ('declareDocumentGeneration','$.**.answers'),
      ('declareDocumentGeneration','$.**.kind ? (@ == "answers")'),
      ('declareDocumentGeneration','$.**.addresses'),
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
      -- PAY-FILE-1: who changed a field and when; files in a layout, each record in one alone; words.
      ('guardMove','$.**.kind ? (@ == "unchangedFor")'),
      ('saveListView','$.**.fileLayout'),
      ('saveListView','$.**.fileOnce'),
      ('addDocumentTemplateRevision','$.**.words'),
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
      -- FORMULAS-1: a formula that works with texts, days and yes or no, and a rule with a formula.
      ('addDerivedValue','$.**.kind ? (@ == "call")'),
      ('addDerivedValue','$.**.kind ? (@ == "choose")'),
      ('addDerivedValue','$.**.kind ? (@ == "test")'),
      ('addDerivedValue','$.**.kind ? (@ == "textLiteral")'),
      ('addDerivedValue','$.**.kind ? (@ == "dateLiteral")'),
      ('addDerivedValue','$.**.kind ? (@ == "yesNoLiteral")'),
      ('addDerivedValue','$.**.kind ? (@ == "not")'),
      ('addDerivedValue','$.**.kind ? (@ == "yes")'),
      ('addDerivedValue','$.**.as'),
      ('addDerivedValue','$.**.gives'),
      ('addDerivedValue','$.**.emptyIs'),
      ('addDerivedValue','$.**.rounding ? (@ == "awayFromZero")'),
      ('addDerivedValue','$.**.rounding ? (@ == "towardZero")'),
      ('addValidation','$.**.expression'),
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
      -- EXPLAIN-1: what changed between its two columns, line by line.
      ('addReportRevision','$.**.explain'),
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
      ('declareFarDates','$.**.of ? (@ == "stockBack")'),
      -- BANK-MATCH-1: an action that waits until the bank shows the money of its record.
      ('guardMove','$.**.kind ? (@ == "bankMatched")'),
      -- RECORD-TREE-6: what is a role's own passes down a tree of records.
      ('declareRoleReads','$.**.ownUnder')
    ) closed(kind,part) WHERE closed.kind=member->>'kind' AND jsonb_path_exists(member,closed.part::jsonpath))
$$;

-- Which records a role's choice makes a person's own: the link, the tree and that role's own links above. NULL: the
-- role reads them all. The same as `ownRule` (role-reads.ts); the type of a line's record stands in the tree.
CREATE FUNCTION platform.own_rule(own jsonb) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT CASE WHEN jsonb_typeof(own)='object' THEN jsonb_build_array(own->'relationId',own->'tree') END
$$;

-- Whether a record is the person's by a tree: it, or one it stands under, names them by the role's own link on that
-- type. The same as `ownRecordsPredicate` answers for a list, asked upwards here. Every step is held to the tenant,
-- the environment and, between two records of a company, that company; it ends at 20 levels. Two companies can hold a
-- record under one ID: then both must be theirs, as in `isOwnRecord`. No such record, or no such tree: not theirs.
CREATE FUNCTION platform.record_own_by_tree(t uuid,e uuid,storage jsonb,tree jsonb,type text,record_key uuid) RETURNS boolean
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE one record; steps text; named text; entity jsonb; mine boolean; BEGIN
  SELECT x INTO entity FROM jsonb_array_elements(storage->'entities') x WHERE x->>'entityId'=type;
  IF entity IS NULL THEN RETURN false; END IF;
  FOR one IN SELECT l->>'from' AS below,l->>'to' AS above,f->>'physicalTableName' AS stored,f #>> '{recordIdentity,column}' AS id,
      f #>> '{legalEntity,column}' AS company,a #>> '{legalEntity,column}' AS company_above,r #>> '{relationColumn,physicalName}' AS link
      FROM jsonb_array_elements(tree->'links') l
      LEFT JOIN jsonb_array_elements(storage->'entities') f ON f->>'entityId'=l->>'from'
      LEFT JOIN jsonb_array_elements(storage->'entities') a ON a->>'entityId'=l->>'to'
      LEFT JOIN jsonb_array_elements(storage->'relations') r ON r->>'relationId'=l->>'relationId' AND r->>'sourceEntityId'=l->>'from' LOOP
    IF one.stored IS NULL OR one.link IS NULL THEN RETURN false; END IF;
    steps:=concat_ws(' UNION ALL ',steps,format('SELECT %L::text AS type,c.%I AS id,%s AS company FROM north_star_module.%I c
      WHERE w.type=%L AND c.%I=w.id AND c.%I IS NOT NULL AND c.tenant_id=$1 AND c.environment_id=$2%s',one.above,one.link,
      CASE WHEN one.company IS NULL OR one.company_above IS NULL THEN 'NULL::uuid' ELSE 'w.company' END,one.stored,one.below,one.id,one.link,
      CASE WHEN one.company IS NULL THEN '' ELSE format(' AND c.%I=w.company',one.company) END)); END LOOP;
  FOR one IN SELECT o->>'entityId' AS type,f->>'physicalTableName' AS stored,f #>> '{recordIdentity,column}' AS id,
      f #>> '{legalEntity,column}' AS company,r #>> '{relationColumn,physicalName}' AS link,r->>'targetEntityId' AS person
      FROM jsonb_array_elements(tree->'own') o
      LEFT JOIN jsonb_array_elements(storage->'entities') f ON f->>'entityId'=o->>'entityId'
      LEFT JOIN jsonb_array_elements(storage->'relations') r ON r->>'relationId'=o->>'relationId' AND r->>'sourceEntityId'=o->>'entityId' LOOP
    IF one.stored IS NULL OR one.link IS NULL THEN RETURN false; END IF;
    named:=concat_ws(' OR ',named,format('(w.type=%L AND EXISTS(SELECT FROM north_star_module.%I c WHERE c.%I=w.id AND c.tenant_id=$1 AND c.environment_id=$2%s
      AND c.%I=(SELECT l.record_id FROM north_star_internal.staff_linked_record_read() l WHERE l.entity_id=%L)))',one.type,one.stored,one.id,
      CASE WHEN one.company IS NULL THEN '' ELSE format(' AND c.%I=w.company',one.company) END,one.link,one.person)); END LOOP;
  IF steps IS NULL OR named IS NULL THEN RETURN false; END IF;
  EXECUTE format('WITH RECURSIVE w(root,type,id,company,d) AS (
      SELECT %1$s,%2$L::text,c.%3$I,%1$s,0 FROM north_star_module.%4$I c WHERE c.tenant_id=$1 AND c.environment_id=$2 AND c.%3$I=$3
      UNION ALL SELECT w.root,n.type,n.id,n.company,w.d+1 FROM w CROSS JOIN LATERAL (%5$s) n WHERE w.d<20)
    SELECT bool_and(theirs) FROM (SELECT bool_or(%6$s) AS theirs FROM w GROUP BY w.root) every_company',
    CASE WHEN entity #>> '{legalEntity,column}' IS NULL THEN 'NULL::uuid' ELSE format('c.%I',entity #>> '{legalEntity,column}') END,
    type,entity #>> '{recordIdentity,column}',entity->>'physicalTableName',steps,named) INTO mine USING t,e,record_key;
  RETURN coalesce(mine,false); END $$;
REVOKE ALL ON FUNCTION platform.own_rule(jsonb),platform.record_own_by_tree(uuid,uuid,jsonb,jsonb,text,uuid) FROM PUBLIC;

-- Whether one record is somebody else's for this person (`ownRecordsFor`): 0379's text, and a choice with a tree.
CREATE OR REPLACE FUNCTION platform.record_kept_from_roles(co text,type text,record_key uuid) RETURNS boolean
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE i record; reads jsonb:=platform.live_role_reads(); held text[]; storage jsonb; plan jsonb; rel jsonb; stored uuid; BEGIN
  IF NOT EXISTS(SELECT FROM jsonb_array_elements(reads) v WHERE v->>'entityId'=type AND jsonb_typeof(v->'own')='object') THEN RETURN false; END IF;
  SELECT * INTO i FROM platform.document_identity();
  held:=platform.roles_that_read(platform.document_app(i.tenant_id,i.environment_id),type,co);
  IF NOT platform.only_own_records(reads,held,type) THEN RETURN false; END IF;
  storage:=platform.document_storage(i.tenant_id,i.environment_id);
  FOR plan IN SELECT DISTINCT v->'own' FROM jsonb_array_elements(reads) v WHERE v->>'entityId'=type AND jsonb_typeof(v->'own')='object'
    AND (coalesce(cardinality(held),0)=0 OR v->>'roleKey'=ANY(held)) LOOP
    -- RECORD-TREE-6: by the tree, with the role's own links above. A line is asked through its record here too.
    IF jsonb_typeof(plan->'tree')='object' THEN
      IF plan ? 'parentRelationId' OR NOT platform.record_own_by_tree(i.tenant_id,i.environment_id,storage,plan->'tree',type,record_key) THEN RETURN true; END IF;
      CONTINUE; END IF;
    rel:=(SELECT x FROM jsonb_array_elements(storage->'relations') x WHERE x->>'relationId'=plan->>'relationId' AND x->>'sourceEntityId'=type);
    -- A line is asked through its record, never by itself.
    IF rel IS NULL OR plan ? 'parentRelationId' THEN RETURN true; END IF;
    EXECUTE format('SELECT %I FROM north_star_module.%I WHERE (tenant_id,environment_id,record_id)=($1,$2,$3)',rel #>> '{relationColumn,physicalName}',
      (SELECT x->>'physicalTableName' FROM jsonb_array_elements(storage->'entities') x WHERE x->>'entityId'=type))
      INTO stored USING i.tenant_id,i.environment_id,record_key;
    IF stored IS NULL OR stored IS DISTINCT FROM (SELECT l.record_id FROM north_star_internal.staff_linked_record_read() l
      WHERE l.entity_id=rel->>'targetEntityId') THEN RETURN true; END IF; END LOOP;
  RETURN false; END $$;

-- Whether a paper shows this person something their roles do not: 0379's text, with roles compared by the whole rule.
CREATE OR REPLACE FUNCTION platform.paper_kept_from_roles(source jsonb,co text,entity text,record_key uuid) RETURNS boolean
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE i record; reads jsonb:=platform.live_role_reads(); app jsonb; parts jsonb; part jsonb; held text[]; printed text[]; type text; BEGIN
  IF reads='[]'::jsonb THEN RETURN false; END IF;
  IF source IS NULL OR platform.record_kept_from_roles(co,entity,record_key) THEN RETURN true; END IF;
  SELECT * INTO i FROM platform.document_identity();
  app:=platform.document_app(i.tenant_id,i.environment_id);
  parts:=(source->'queries') || coalesce(source->'linkedNames','[]');
  printed:=ARRAY(SELECT f->>'fieldId' FROM jsonb_array_elements(parts) q,jsonb_array_elements(q->'fields') f
    UNION SELECT x FROM jsonb_array_elements(parts) q,jsonb_array_elements_text(coalesce(q->'worked','[]') || coalesce(q->'compare','[]')) x);
  FOR type IN SELECT DISTINCT v->>'entityId' FROM jsonb_array_elements(reads) v,jsonb_array_elements_text(v->'hiddenFieldIds') f WHERE f=ANY(printed) LOOP
    held:=platform.roles_that_read(app,type,co);
    -- A role that shows a field only on its own records does not lift it for one that reads them all.
    IF EXISTS(SELECT FROM (SELECT DISTINCT f FROM jsonb_array_elements(reads) v,jsonb_array_elements_text(v->'hiddenFieldIds') f
        WHERE v->>'entityId'=type AND f=ANY(printed)) hidden
      WHERE NOT EXISTS(SELECT FROM unnest(held) k
        LEFT JOIN LATERAL (SELECT platform.own_rule(v->'own') AS rule FROM jsonb_array_elements(reads) v
          WHERE v->>'entityId'=type AND v->>'roleKey'=k) mine ON true
        WHERE NOT EXISTS(SELECT FROM jsonb_array_elements(reads) v WHERE v->>'entityId'=type AND v->'hiddenFieldIds' ? hidden.f
          AND (v->>'roleKey'=k OR (mine.rule IS NOT NULL AND platform.own_rule(v->'own') IS DISTINCT FROM mine.rule))))) THEN RETURN true; END IF; END LOOP;
  FOR part IN SELECT q FROM jsonb_array_elements(parts) WITH ORDINALITY x(q,n) WHERE n>1 LOOP
    type:=part->>'entityId';
    IF part ? 'recordIds' THEN
      IF EXISTS(SELECT FROM jsonb_array_elements_text(part->'recordIds') one WHERE platform.record_kept_from_roles(co,type,one::uuid)) THEN RETURN true; END IF;
    -- The lines of a record that is theirs are theirs; those of a type kept by a link of its own are not.
    ELSIF EXISTS(SELECT FROM jsonb_array_elements(reads) v WHERE v->>'entityId'=type AND jsonb_typeof(v->'own')='object'
        AND (part ? 'path' OR NOT v->'own' ? 'parentRelationId'))
      AND platform.only_own_records(reads,platform.roles_that_read(app,type,co),type) THEN RETURN true; END IF; END LOOP;
  RETURN false; END $$;

-- The copies for a page of ended links (0393), made again from the two texts above in the same way.
DO $$ DECLARE judge text; one text; said text; asked text[]:=ARRAY['record_kept_from_roles','paper_kept_from_roles','document_app','document_storage']; BEGIN
  FOREACH judge IN ARRAY ARRAY['record_kept_from_roles','paper_kept_from_roles'] LOOP
    said:=replace(pg_catalog.pg_get_functiondef((SELECT p.oid FROM pg_catalog.pg_proc p WHERE p.pronamespace='platform'::regnamespace AND p.proname=judge)),
      'platform.live_role_reads()','(page[4])');
    FOREACH one IN ARRAY asked LOOP
      said:=replace(said,'platform.'||one||'(','platform.'||one||'_on_page(page,'); END LOOP;
    said:=replace(said,'FUNCTION platform.'||judge||'_on_page(page,','FUNCTION platform.'||judge||'_on_page(page jsonb[], ');
    EXECUTE said; END LOOP; END $$;
