-- IMPORT-BOOKS-1 (docs/execution/packets/IMPORT-BOOKS-1.md): an import may replace what stands on a record that
-- is there, may be one of several pages of its type, and may be made of many transactions, one for each row.
--
-- 1. file_imports says which page of the design brought it in, and which step ran on each record with the
--    operation that undoes it: an import is taken back by the undo of the step that ran, whatever the page says by
--    then. The columns are empty for an import without them, as every one before this was.
-- 2. file_import_changes: the records an import changed and did not make, by the change document of that edit.
-- 3. record_file_import is stated again (last text: 0377). A record with `w` was changed. Where a step ran, each
--    row registers itself in its own transaction: the import is then the same person's, type, company and file, or
--    it is refused. It still takes nobody's word: each record has its change document of this transaction.
-- 4. file_import_list and file_import_rows are stated again (last text: 0377) with the changed records.
-- 5. staff_member_closed_part is stated again (last text: 0378): a page whose rows run a step stays closed for a
--    signed-in owner until a review of its own (STAFF_PARTS_CLOSED holds the same).
-- No role, permission or table grant. The same EXECUTE grants on the functions that take the place of the old.

ALTER TABLE platform.file_imports ADD COLUMN page_id text, ADD COLUMN step_id text, ADD COLUMN undo_id text,
  ADD CONSTRAINT file_imports_undo_of_a_step CHECK (undo_id IS NULL OR step_id IS NOT NULL);
CREATE TABLE platform.file_import_changes (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, import_id uuid NOT NULL,
  entity_id text NOT NULL, record_id uuid NOT NULL, file_row integer NOT NULL CHECK (file_row>1),
  change_document_id uuid NOT NULL,
  -- What stood there before, in the words the page showed, each with its field: [{f: field, l: its name, v: value}].
  -- Read back only to who may read the type, and by the page only what that person may see of the record.
  before_values jsonb NOT NULL CHECK (jsonb_typeof(before_values)='array' AND length(before_values::text)<=65536),
  PRIMARY KEY (tenant_id,environment_id,import_id,entity_id,record_id),
  FOREIGN KEY (tenant_id,environment_id,import_id) REFERENCES platform.file_imports,
  FOREIGN KEY (tenant_id,environment_id,change_document_id) REFERENCES platform.trust_business_change_documents
);
ALTER TABLE platform.file_import_changes ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.file_import_changes FORCE ROW LEVEL SECURITY;
REVOKE ALL ON platform.file_import_changes FROM PUBLIC,north_star_runtime;
CREATE TRIGGER row_kept BEFORE UPDATE OR DELETE OR TRUNCATE ON platform.file_import_changes
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.file_import_row_kept();

DROP FUNCTION platform.record_file_import(uuid,text,uuid,text,text,jsonb);
DROP FUNCTION platform.file_import_list(text,text,uuid);
DROP FUNCTION platform.file_import_rows(text,text,uuid,uuid);

-- `records`: [{e: record type, r: record, n: row of the file, w: what stood there, for one that was changed}], all
-- made or changed in this transaction.
CREATE FUNCTION platform.record_file_import(import uuid,entity text,company uuid,file text,digest text,records jsonb,page text,step text,undo text) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE tn uuid:=north_star_internal.trusted_tenant_id(); en uuid:=north_star_internal.trusted_environment_id();
  person uuid:=nullif(current_setting('north_star.principal_id',true),'')::uuid; kept integer; more integer; BEGIN
  IF jsonb_typeof(records) IS DISTINCT FROM 'array' OR jsonb_array_length(records) NOT BETWEEN 1 AND 1200 THEN
    RAISE EXCEPTION 'import.reviewChanged'; END IF;
  INSERT INTO platform.file_imports(tenant_id,environment_id,import_id,entity_id,company_id,principal_id,file_name,file_sha256,page_id,step_id,undo_id)
    VALUES(tn,en,import,entity,company,person,file,digest,page,step,undo) ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS kept=ROW_COUNT;
  -- Only an import whose rows are each a transaction of their own goes on, and only as itself.
  IF kept=0 AND (step IS NULL OR NOT EXISTS (SELECT FROM platform.file_imports f WHERE (f.tenant_id,f.environment_id,f.import_id)=(tn,en,import)
      AND (f.entity_id,f.company_id,f.principal_id,f.file_name,f.file_sha256,f.page_id,f.step_id,f.undo_id)
        IS NOT DISTINCT FROM (entity,company,person,file,digest,page,step,undo))) THEN
    RAISE EXCEPTION 'import.reviewChanged'; END IF;
  INSERT INTO platform.file_import_records(tenant_id,environment_id,import_id,entity_id,record_id,file_row,change_document_id)
    SELECT tn,en,import,x.e,x.r,x.n,p.id FROM jsonb_to_recordset(records) x(e text,r uuid,n integer,w jsonb)
      CROSS JOIN LATERAL (SELECT north_star_internal.file_import_press(x.e,x.r,'IMPORT') AS id) p WHERE x.w IS NULL AND p.id IS NOT NULL;
  GET DIAGNOSTICS kept=ROW_COUNT;
  INSERT INTO platform.file_import_changes(tenant_id,environment_id,import_id,entity_id,record_id,file_row,change_document_id,before_values)
    SELECT tn,en,import,x.e,x.r,x.n,p.id,x.w FROM jsonb_to_recordset(records) x(e text,r uuid,n integer,w jsonb)
      CROSS JOIN LATERAL (SELECT north_star_internal.file_import_press(x.e,x.r,'IMPORT') AS id) p WHERE x.w IS NOT NULL AND p.id IS NOT NULL;
  GET DIAGNOSTICS more=ROW_COUNT;
  IF kept+more<>jsonb_array_length(records) THEN RAISE EXCEPTION 'import.reviewChanged'; END IF; END $$;

-- The last imports of a type, for this company or for the records all companies share.
CREATE FUNCTION platform.file_import_list(permission text,entity text,company uuid)
RETURNS TABLE(import_id uuid,file_name text,imported_at timestamptz,document_id uuid,records integer,returned integer,changed integer,page_id text,step_id text,undo_id text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT f.import_id,f.file_name,f.imported_at,coalesce(n.document_id,w.document_id),n.records,n.returned,w.changed,f.page_id,f.step_id,f.undo_id
    FROM platform.file_imports f
    CROSS JOIN LATERAL (SELECT (array_agg(r.change_document_id ORDER BY r.file_row))[1] AS document_id,count(*)::integer AS records,
        (count(*) FILTER (WHERE EXISTS (SELECT FROM platform.file_import_returns b
          WHERE (b.tenant_id,b.environment_id,b.entity_id,b.record_id)=(r.tenant_id,r.environment_id,r.entity_id,r.record_id))))::integer AS returned
      FROM platform.file_import_records r
      WHERE (r.tenant_id,r.environment_id,r.import_id,r.entity_id)=(f.tenant_id,f.environment_id,f.import_id,f.entity_id)) n
    CROSS JOIN LATERAL (SELECT (array_agg(c.change_document_id ORDER BY c.file_row))[1] AS document_id,count(*)::integer AS changed
      FROM platform.file_import_changes c
      WHERE (c.tenant_id,c.environment_id,c.import_id,c.entity_id)=(f.tenant_id,f.environment_id,f.import_id,f.entity_id)) w
    WHERE (f.tenant_id,f.environment_id,f.entity_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),entity)
      AND f.company_id IS NOT DISTINCT FROM company AND north_star_internal.file_import_reader(permission,entity,company)
    ORDER BY f.imported_at DESC,f.import_id LIMIT 20
$$;
-- `before_values`: null for a record the import made.
CREATE FUNCTION platform.file_import_rows(permission text,entity text,company uuid,import uuid)
RETURNS TABLE(entity_id text,record_id uuid,file_row integer,returned boolean,before_values jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT r.entity_id,r.record_id,r.file_row,EXISTS (SELECT FROM platform.file_import_returns b
      WHERE (b.tenant_id,b.environment_id,b.entity_id,b.record_id)=(r.tenant_id,r.environment_id,r.entity_id,r.record_id)),r.before_values
    FROM platform.file_imports f JOIN (
        SELECT m.tenant_id,m.environment_id,m.import_id,m.entity_id,m.record_id,m.file_row,NULL::jsonb AS before_values FROM platform.file_import_records m
        UNION ALL SELECT c.tenant_id,c.environment_id,c.import_id,c.entity_id,c.record_id,c.file_row,c.before_values FROM platform.file_import_changes c
      ) r USING (tenant_id,environment_id,import_id)
    WHERE (f.tenant_id,f.environment_id,f.import_id,f.entity_id)=(north_star_internal.trusted_tenant_id(),
        north_star_internal.trusted_environment_id(),import,entity)
      AND f.company_id IS NOT DISTINCT FROM company AND north_star_internal.file_import_reader(permission,entity,company)
    ORDER BY r.file_row,r.entity_id
$$;
REVOKE ALL ON FUNCTION platform.record_file_import(uuid,text,uuid,text,text,jsonb,text,text,text),
  platform.file_import_list(text,text,uuid),platform.file_import_rows(text,text,uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.record_file_import(uuid,text,uuid,text,text,jsonb,text,text,text),
  platform.file_import_list(text,text,uuid),platform.file_import_rows(text,text,uuid,uuid) TO north_star_runtime;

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
      -- IMPORT-BOOKS-1: a step on every record of a list, which may post.
      ('declareFileImport','$.**.step'),
      ('declareBudget','$.**.step'),
      ('declareOpenItemCarryIn','$.**.step')
    ) closed(kind,part) WHERE closed.kind=member->>'kind' AND jsonb_path_exists(member,closed.part::jsonpath))
$$;
