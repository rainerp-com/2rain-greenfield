-- PAY-FILE-1 (docs/execution/packets/PAY-FILE-1.md): a file for another program, each record in one alone.
--
-- 1. platform.list_files, one row for each file made of a saved view that keeps them: which view, its number,
--    how many records and what they add up to, a digest, who and when; and who took it back, when and why.
--    platform.list_file_rows: which record stood in it. What the file says is never stored: an account
--    number stands nowhere but in the company's own records.
-- 2. A record stands in one file of its type at a time, whatever view it is made from: a unique index over the
--    rows that still count is the wall. A file taken back lets its records go and stays in the list.
-- 3. platform.list_file_make and list_file_take_back ask inside that the person holds, now and in this
--    company, the right they name: that of the press that posts this type, else the right to change it.
--    platform.list_files_read asks the type's own read right. A name is told as record_change_people (0298)
--    tells one: only of somebody the asking person shares a company with.
-- 4. north_star_internal.staff_member_closed_part: the last text (`bank_match_own_money`, with the rows of
--    FORMULAS-1); the new parts stay closed in the real sign-in until their own review, and
--    staff_part_waits says the same of a set: `words` stands in a kind that the ready forms write.
-- No role, permission or table grant. Three EXECUTE grants, for the serving login.

CREATE TABLE platform.list_files (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, file_id uuid NOT NULL,
  entity_id text NOT NULL, company_id uuid, view_id text NOT NULL,
  view_label text NOT NULL CHECK (btrim(view_label)<>'' AND length(view_label)<=200),
  file_number bigint NOT NULL CHECK (file_number>0),
  file_day date NOT NULL,
  record_count integer NOT NULL CHECK (record_count BETWEEN 1 AND 5000),
  -- [{label, value, unit, field}]: what the file adds up, as its last row says it, and the field whose sum it is:
  -- the program tells it only to who sees that field.
  sums jsonb NOT NULL CHECK (jsonb_typeof(sums)='array'),
  file_sha256 text NOT NULL CHECK (file_sha256 ~ '^[a-f0-9]{64}$'),
  principal_id uuid NOT NULL,
  made_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  taken_back_by uuid, taken_back_at timestamptz, taken_back_reason text,
  PRIMARY KEY (tenant_id,environment_id,file_id),
  FOREIGN KEY (tenant_id,environment_id) REFERENCES platform.environments(tenant_id,id),
  CONSTRAINT list_files_number_once UNIQUE NULLS NOT DISTINCT (tenant_id,environment_id,company_id,view_id,file_number),
  CONSTRAINT list_files_taken_back CHECK ((taken_back_by IS NULL)=(taken_back_at IS NULL)
    AND (taken_back_by IS NULL)=(taken_back_reason IS NULL)
    AND (taken_back_reason IS NULL OR (btrim(taken_back_reason)<>'' AND length(taken_back_reason)<=500)))
);
CREATE INDEX list_files_of_type ON platform.list_files(tenant_id,environment_id,entity_id,made_at DESC);
CREATE TABLE platform.list_file_rows (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, file_id uuid NOT NULL,
  entity_id text NOT NULL, record_id uuid NOT NULL,
  -- Its place in the file, and what it was when the file was made.
  place integer NOT NULL CHECK (place>0), revision bigint NOT NULL,
  counts boolean NOT NULL DEFAULT true,
  PRIMARY KEY (tenant_id,environment_id,file_id,record_id),
  FOREIGN KEY (tenant_id,environment_id,file_id) REFERENCES platform.list_files
);
CREATE UNIQUE INDEX list_file_rows_once ON platform.list_file_rows(tenant_id,environment_id,entity_id,record_id) WHERE counts;

-- A file is only ever taken back, once; nothing else of it changes and nothing goes.
CREATE FUNCTION north_star_internal.list_file_kept() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  IF TG_OP='UPDATE' THEN
    IF TG_TABLE_NAME='list_files' THEN
      IF OLD.taken_back_at IS NULL AND NEW.taken_back_at IS NOT NULL
        AND to_jsonb(NEW)-ARRAY['taken_back_by','taken_back_at','taken_back_reason']
          = to_jsonb(OLD)-ARRAY['taken_back_by','taken_back_at','taken_back_reason'] THEN RETURN NEW; END IF;
    ELSIF OLD.counts AND NOT NEW.counts AND to_jsonb(NEW)-'counts'=to_jsonb(OLD)-'counts' THEN RETURN NEW; END IF; END IF;
  RAISE EXCEPTION 'listFile.kept' USING ERRCODE='55000'; END $$;
REVOKE ALL ON FUNCTION north_star_internal.list_file_kept() FROM PUBLIC;
DO $$ DECLARE one text; BEGIN
  FOREACH one IN ARRAY ARRAY['list_files','list_file_rows'] LOOP
    EXECUTE format('ALTER TABLE platform.%I ENABLE ROW LEVEL SECURITY',one);
    EXECUTE format('ALTER TABLE platform.%I FORCE ROW LEVEL SECURITY',one);
    EXECUTE format('REVOKE ALL ON platform.%I FROM PUBLIC,north_star_runtime',one);
    EXECUTE format('CREATE TRIGGER row_kept BEFORE UPDATE OR DELETE ON platform.%I
      FOR EACH ROW EXECUTE FUNCTION north_star_internal.list_file_kept()',one);
    EXECUTE format('CREATE TRIGGER table_kept BEFORE TRUNCATE ON platform.%I
      FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.list_file_kept()',one); END LOOP; END $$;

-- Only a person makes a file or takes one back: a robot is refused as in every such column (0245).
CREATE TRIGGER standing_never_a_person BEFORE INSERT OR UPDATE OF principal_id,taken_back_by ON platform.list_files
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.standing_never_a_person('principal_id','taken_back_by');

-- What a person is called, to whoever shares a company with them; the rule of record_change_people (0298).
CREATE FUNCTION north_star_internal.list_file_person(who uuid) RETURNS text
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  WITH own AS (SELECT north_star_internal.trusted_tenant_id() AS t,north_star_internal.trusted_environment_id() AS e,
      nullif(current_setting('north_star.principal_id',true),'')::uuid AS p),
    held AS (SELECT m.principal_id,m.legal_entity_id,ro.role_key,m.revoked_at IS NULL AND ro.revoked_at IS NULL AS live
      FROM own JOIN platform.current_policy_memberships m ON (m.tenant_id,m.environment_id)=(own.t,own.e)
      JOIN platform.current_policy_roles ro USING (tenant_id,environment_id,role_id)
      WHERE m.principal_id IN (own.p,who))
  SELECT a.display_name FROM own JOIN platform.staff_accounts a ON (a.tenant_id,a.environment_id,a.principal_id)=(own.t,own.e,who)
    WHERE who=own.p
      OR (SELECT coalesce(bool_or(legal_entity_id IS NULL AND role_key='staff-owner') OR NOT bool_or(legal_entity_id IS NOT NULL),false)
        FROM held WHERE principal_id=own.p AND live)
      OR (SELECT coalesce(bool_or(legal_entity_id IS NULL AND role_key='staff-owner') OR NOT bool_or(legal_entity_id IS NOT NULL),false)
        FROM held WHERE principal_id=who)
      OR EXISTS (SELECT FROM held theirs JOIN held mine USING (legal_entity_id)
        WHERE theirs.principal_id=who AND mine.principal_id=own.p AND mine.live)
$$;
REVOKE ALL ON FUNCTION north_star_internal.list_file_person(uuid) FROM PUBLIC;

-- `records`: [{r: record, v: its revision}], in the order of the file. Answers "made"; "again" when another file
-- of the view took the number meanwhile; "taken" when a record stands in another file that counts.
CREATE FUNCTION platform.list_file_make(permission text,entity text,company uuid,file uuid,view text,label text,number bigint,
  day date,sums jsonb,digest text,records jsonb) RETURNS text
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE tn uuid:=north_star_internal.trusted_tenant_id(); en uuid:=north_star_internal.trusted_environment_id(); BEGIN
  IF NOT coalesce(north_star_internal.file_import_reader(permission,entity,company),false) THEN
    RAISE EXCEPTION 'listFile.right' USING ERRCODE='42501'; END IF;
  IF jsonb_typeof(records) IS DISTINCT FROM 'array' OR jsonb_array_length(records) NOT BETWEEN 1 AND 5000 THEN
    RAISE EXCEPTION 'listFile.records'; END IF;
  -- One after the other for a record type: whoever waits here sees what the one before it wrote.
  PERFORM pg_advisory_xact_lock(hashtextextended(format('northstar.list-file:%s:%s:%s',tn,en,entity),0));
  IF number IS DISTINCT FROM (SELECT coalesce(max(f.file_number),0)+1 FROM platform.list_files f
      WHERE (f.tenant_id,f.environment_id,f.view_id)=(tn,en,view) AND f.company_id IS NOT DISTINCT FROM company) THEN
    RETURN 'again'; END IF;
  IF EXISTS (SELECT FROM jsonb_to_recordset(records) x(r uuid) JOIN platform.list_file_rows o
      ON (o.tenant_id,o.environment_id,o.entity_id,o.record_id)=(tn,en,entity,x.r) AND o.counts) THEN
    RETURN 'taken'; END IF;
  INSERT INTO platform.list_files(tenant_id,environment_id,file_id,entity_id,company_id,view_id,view_label,file_number,
      file_day,record_count,sums,file_sha256,principal_id)
    VALUES(tn,en,file,entity,company,view,label,number,day,jsonb_array_length(records),sums,digest,
      nullif(current_setting('north_star.principal_id',true),'')::uuid);
  INSERT INTO platform.list_file_rows(tenant_id,environment_id,file_id,entity_id,record_id,place,revision)
    SELECT tn,en,file,entity,(x.one->>'r')::uuid,x.at,(x.one->>'v')::bigint
      FROM jsonb_array_elements(records) WITH ORDINALITY x(one,at);
  RETURN 'made'; END $$;

-- True when this press took it back; false when it had been before.
CREATE FUNCTION platform.list_file_take_back(permission text,entity text,company uuid,file uuid,reason text) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE tn uuid:=north_star_internal.trusted_tenant_id(); en uuid:=north_star_internal.trusted_environment_id(); done boolean; BEGIN
  IF NOT coalesce(north_star_internal.file_import_reader(permission,entity,company),false) THEN
    RAISE EXCEPTION 'listFile.right' USING ERRCODE='42501'; END IF;
  IF btrim(coalesce(reason,''))='' THEN RAISE EXCEPTION 'listFile.reason'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(format('northstar.list-file:%s:%s:%s',tn,en,entity),0));
  UPDATE platform.list_files f SET taken_back_by=nullif(current_setting('north_star.principal_id',true),'')::uuid,
      taken_back_at=clock_timestamp(),taken_back_reason=btrim(reason)
    WHERE (f.tenant_id,f.environment_id,f.file_id,f.entity_id)=(tn,en,file,entity)
      AND f.company_id IS NOT DISTINCT FROM company AND f.taken_back_at IS NULL;
  done:=FOUND;
  IF done THEN UPDATE platform.list_file_rows o SET counts=false
    WHERE (o.tenant_id,o.environment_id,o.file_id)=(tn,en,file) AND o.counts; END IF;
  RETURN done; END $$;

-- The files of a record type in this company, the newest first (those of a view by their number, whatever the clock said):
-- all of them, those of a view, those named, or those that count and hold one of `records`. `held` names the rows that were asked for: [{r, v, n}].
CREATE FUNCTION platform.list_files_read(permission text,entity text,company uuid,view text,files uuid[],records uuid[],most integer)
RETURNS TABLE(file_id uuid,view_id text,view_label text,file_number bigint,file_day date,record_count integer,sums jsonb,
  file_sha256 text,made_at timestamptz,made_by text,made_by_me boolean,taken_back_at timestamptz,taken_back_by text,
  taken_back_reason text,held jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT f.file_id,f.view_id,f.view_label,f.file_number,f.file_day,f.record_count,f.sums,f.file_sha256,f.made_at,
      north_star_internal.list_file_person(f.principal_id),
      f.principal_id=nullif(current_setting('north_star.principal_id',true),'')::uuid,
      f.taken_back_at,CASE WHEN f.taken_back_by IS NOT NULL THEN north_star_internal.list_file_person(f.taken_back_by) END,
      f.taken_back_reason,own.held
    FROM platform.list_files f CROSS JOIN LATERAL (SELECT CASE WHEN files IS NOT NULL OR records IS NOT NULL THEN
        (SELECT jsonb_agg(jsonb_build_object('r',o.record_id,'v',o.revision,'n',o.place) ORDER BY o.place)
          FROM platform.list_file_rows o WHERE (o.tenant_id,o.environment_id,o.file_id)=(f.tenant_id,f.environment_id,f.file_id)
            AND (records IS NULL OR (o.counts AND o.record_id=ANY(records)))) END AS held) own
    WHERE (f.tenant_id,f.environment_id,f.entity_id)=(north_star_internal.trusted_tenant_id(),
        north_star_internal.trusted_environment_id(),entity)
      AND f.company_id IS NOT DISTINCT FROM company AND north_star_internal.file_import_reader(permission,entity,company)
      AND (view IS NULL OR f.view_id=view) AND (files IS NULL OR f.file_id=ANY(files))
      AND (records IS NULL OR f.file_id IN (SELECT o.file_id FROM platform.list_file_rows o
        WHERE (o.tenant_id,o.environment_id,o.entity_id)=(north_star_internal.trusted_tenant_id(),
          north_star_internal.trusted_environment_id(),entity) AND o.counts AND o.record_id=ANY(records)))
    ORDER BY CASE WHEN view IS NOT NULL THEN f.file_number END DESC,f.made_at DESC,f.file_id LIMIT least(greatest(most,1),5000)
$$;
REVOKE ALL ON FUNCTION platform.list_file_make(text,text,uuid,uuid,text,text,bigint,date,jsonb,text,jsonb),
  platform.list_file_take_back(text,text,uuid,uuid,text),platform.list_files_read(text,text,uuid,text,uuid[],uuid[],integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.list_file_make(text,text,uuid,uuid,text,text,bigint,date,jsonb,text,jsonb),
  platform.list_file_take_back(text,text,uuid,uuid,text),platform.list_files_read(text,text,uuid,text,uuid[],uuid[],integer) TO north_star_runtime;

CREATE OR REPLACE FUNCTION north_star_internal.staff_member_closed_part(member jsonb) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS (SELECT FROM (VALUES
      ('addDocumentTemplateRevision','$.**.retireCustomerLinks'),
      ('retireDocumentTemplate','$.**.retireCustomerLinks'),
      ('addDocumentField','$.**.type ? (@ == "signature")'),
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
      ('guardMove','$.**.kind ? (@ == "bankMatched")')
    ) closed(kind,part) WHERE closed.kind=member->>'kind' AND jsonb_path_exists(member,closed.part::jsonpath))
$$;

-- And inside a set, which asks this one and not the list above: the last text with these parts; anything
-- else stops here. `onNoForm` in staff-review-kinds.ts holds the same.
DO $$ DECLARE said text; was constant text:='    -- LINK-DAYS-1: a customer link that stays open for days.'; BEGIN
  said:=pg_catalog.pg_get_functiondef('north_star_internal.staff_part_waits(uuid,uuid,jsonb)'::regprocedure);
  IF length(said)-length(replace(said,was,'')) IS DISTINCT FROM length(was) THEN
    RAISE EXCEPTION 'PAY-FILE-1: staff_part_waits is not the text this change was written for'; END IF;
  EXECUTE replace(said,was,$b$    -- PAY-FILE-1: nor an amount in words, who changed a field, or a file in a layout or kept.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "addDocumentTemplateRevision").**.words')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "guardMove").** ? (@.kind == "unchangedFor")')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "saveListView").** ? (exists(@.fileLayout) || exists(@.fileOnce))')
$b$||was); END $$;
