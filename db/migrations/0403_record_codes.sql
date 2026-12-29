-- SCAN-1 (docs/execution/packets/SCAN-1-charter.md): which record a barcode, a QR code or a tag belongs to.
--
-- 1. platform.record_codes, one row for each code that was put on a record: the code as it was read, the key it
--    is compared by, the record, the batch or unit of it where the code names only that, the company (none for a
--    type every company shares), who and when, and who took it off and when. A row is never changed otherwise and
--    never deleted, so a code that was moved keeps its history.
-- 2. A live code names one thing. Two companies may each use the code 1001 on records of their own; a code of a
--    record all companies share is free in none of them.
-- 3. record_code_add, record_code_make and record_code_remove ask for the type's own edit right in the record's
--    company; record_codes_of for its read right. The caller has just read the record as the asking person.
--    record_code_find says only which record a code names: the caller reads that record as the asking person, and
--    says "unknown" when they may not.
-- 4. record_code_move takes a code off one record and puts it on another, both or nothing. record_code_standing says
--    before a yes what adding would answer, and where the code was before. Every change keeps the key of the form
--    that made it, so record_code_did can say what a person's own form did when an answer was lost.
-- 5. A code of a batch or a unit (tracking_number) is always of the company whose stock it is, also where all companies
--    share the item: no company learns which numbers another one has.
-- No role, permission or table grant. Eight EXECUTE grants, for the serving login.

-- The one rule by which two codes are the same: letters without their case, no spaces or signs nobody sees, and
-- a 12-digit UPC as the 13-digit number other scanners read from the very same bars.
CREATE FUNCTION north_star_internal.record_code_key(code text) RETURNS text
LANGUAGE sql IMMUTABLE STRICT SET search_path=pg_catalog,pg_temp AS $$
  SELECT CASE WHEN k ~ '^[0-9]{12}$' THEN '0'||k ELSE k END FROM (SELECT translate(regexp_replace(normalize(code,NFKC),
    '[\u0001-\u0020\u007F-\u00A0\u00AD\u1680\u2000-\u200F\u2028-\u202F\u205F-\u2064\u3000\uFEFF]','','g'),
    'abcdefghijklmnopqrstuvwxyz','ABCDEFGHIJKLMNOPQRSTUVWXYZ') AS k) one
$$;
REVOKE ALL ON FUNCTION north_star_internal.record_code_key(text) FROM PUBLIC;

CREATE TABLE platform.record_codes (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, code_id uuid NOT NULL,
  code_key text NOT NULL CHECK (length(code_key) BETWEEN 3 AND 120),
  code_text text NOT NULL CHECK (length(code_text) BETWEEN 3 AND 120),
  -- Made here, and not read from something a thing came with.
  made boolean NOT NULL,
  entity_id text NOT NULL, record_id uuid NOT NULL,
  -- The batch or the unit of the record, by its tracking number (0244); none: the record itself.
  tracking_number text CHECK (btrim(tracking_number)<>''),
  company_id uuid CHECK (company_id IS NOT NULL OR tracking_number IS NULL),
  added_by uuid NOT NULL, added_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  removed_by uuid, removed_at timestamptz,
  -- The form that put it on, and the one that took it off: each does its work once.
  added_key uuid, removed_key uuid,
  CHECK ((removed_by IS NULL)=(removed_at IS NULL)), CHECK (removed_key IS NULL OR removed_at IS NOT NULL),
  PRIMARY KEY (tenant_id,environment_id,code_id),
  FOREIGN KEY (tenant_id,environment_id) REFERENCES platform.environments(tenant_id,id)
);
CREATE UNIQUE INDEX record_codes_live ON platform.record_codes
  (tenant_id,environment_id,code_key,(coalesce(company_id,'00000000-0000-0000-0000-000000000000'::uuid))) WHERE removed_at IS NULL;
CREATE UNIQUE INDEX record_codes_added_key ON platform.record_codes(tenant_id,environment_id,added_by,added_key) WHERE added_key IS NOT NULL;
CREATE UNIQUE INDEX record_codes_removed_key ON platform.record_codes(tenant_id,environment_id,removed_by,removed_key) WHERE removed_key IS NOT NULL;
CREATE INDEX record_codes_of_record ON platform.record_codes(tenant_id,environment_id,entity_id,record_id,added_at);
CREATE FUNCTION north_star_internal.record_code_kept() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  IF TG_OP='UPDATE' AND OLD.removed_at IS NULL AND NEW.removed_at IS NOT NULL
    AND to_jsonb(NEW)-ARRAY['removed_at','removed_by','removed_key']=to_jsonb(OLD)-ARRAY['removed_at','removed_by','removed_key'] THEN RETURN NEW; END IF;
  RAISE EXCEPTION 'recordCode.kept' USING ERRCODE='55000'; END $$;
REVOKE ALL ON FUNCTION north_star_internal.record_code_kept() FROM PUBLIC;
CREATE TRIGGER row_kept BEFORE UPDATE OR DELETE ON platform.record_codes
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.record_code_kept();
CREATE TRIGGER table_kept BEFORE TRUNCATE ON platform.record_codes
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.record_code_kept();
ALTER TABLE platform.record_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.record_codes FORCE ROW LEVEL SECURITY;
REVOKE ALL ON platform.record_codes FROM PUBLIC,north_star_runtime;

-- Puts a code on a record. The same code on the same record again is the row that is there.
CREATE FUNCTION platform.record_code_add(permission text,entity text,company uuid,record uuid,tracking text,code text,form uuid) RETURNS uuid
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE tn uuid:=north_star_internal.trusted_tenant_id(); en uuid:=north_star_internal.trusted_environment_id();
  k text:=north_star_internal.record_code_key(code); live platform.record_codes; made_id uuid:=gen_random_uuid(); BEGIN
  IF NOT north_star_internal.file_import_reader(permission,entity,company) THEN RAISE EXCEPTION 'recordCode.notAllowed'; END IF;
  IF k IS NULL OR length(k)<3 OR length(btrim(code))<3 THEN RAISE EXCEPTION 'recordCode.tooShort'; END IF;
  IF length(k)>120 OR length(btrim(code))>120 THEN RAISE EXCEPTION 'recordCode.tooLong'; END IF;
  -- One at a time for each code, whichever company asks.
  PERFORM pg_advisory_xact_lock(hashtextextended('record_code:'||tn::text||en::text||k,0));
  SELECT * INTO live FROM platform.record_codes c WHERE (c.tenant_id,c.environment_id,c.code_key)=(tn,en,k)
    -- A company's own record beside its own and the shared ones; a shared record beside
    -- shared ones only: no answer here rests on what another company has.
    AND c.removed_at IS NULL AND (c.company_id IS NULL OR c.company_id=company) LIMIT 1;
  IF FOUND THEN
    IF (live.entity_id,live.record_id)=(entity,record) AND live.tracking_number IS NOT DISTINCT FROM tracking THEN
      RETURN live.code_id; END IF;
    RAISE EXCEPTION 'recordCode.taken'; END IF;
  INSERT INTO platform.record_codes(tenant_id,environment_id,code_id,code_key,code_text,made,entity_id,record_id,tracking_number,company_id,added_by,added_key)
    VALUES(tn,en,made_id,k,btrim(code),false,entity,record,tracking,company,nullif(current_setting('north_star.principal_id',true),'')::uuid,form);
  RETURN made_id; END $$;

-- Makes a code for a record: ten letters and digits nobody confuses (no I, L, O or U), 50 random bits.
CREATE FUNCTION platform.record_code_make(permission text,entity text,company uuid,record uuid,tracking text,form uuid) RETURNS text
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE tn uuid:=north_star_internal.trusted_tenant_id(); en uuid:=north_star_internal.trusted_environment_id(); k text;
  me uuid:=nullif(current_setting('north_star.principal_id',true),'')::uuid; BEGIN
  IF NOT north_star_internal.file_import_reader(permission,entity,company) THEN RAISE EXCEPTION 'recordCode.notAllowed'; END IF;
  -- The same form at the same moment twice makes one code.
  IF form IS NOT NULL THEN
    PERFORM pg_advisory_xact_lock(hashtextextended('record_code_form:'||tn::text||en::text||me::text||form::text,0));
    SELECT c.code_text INTO k FROM platform.record_codes c WHERE (c.tenant_id,c.environment_id,c.added_by,c.added_key)=(tn,en,me,form);
    IF FOUND THEN RETURN k; END IF; END IF;
  LOOP
    -- Bytes 6 and 8 of a random UUID also say its version.
    SELECT string_agg(substr('0123456789ABCDEFGHJKMNPQRSTVWXYZ',(get_byte(b.v,i)&31)+1,1),'' ORDER BY i) INTO k
      FROM (SELECT uuid_send(gen_random_uuid()) AS v OFFSET 0) b, unnest(ARRAY[0,1,2,3,4,5,9,10,11,12]) i;
    PERFORM pg_advisory_xact_lock(hashtextextended('record_code:'||tn::text||en::text||k,0));
    EXIT WHEN NOT EXISTS (SELECT FROM platform.record_codes c WHERE (c.tenant_id,c.environment_id,c.code_key)=(tn,en,k)); END LOOP;
  INSERT INTO platform.record_codes(tenant_id,environment_id,code_id,code_key,code_text,made,entity_id,record_id,tracking_number,company_id,added_by,added_key)
    VALUES(tn,en,gen_random_uuid(),k,k,true,entity,record,tracking,company,me,form);
  RETURN k; END $$;

-- Takes a code off its record; false when it was off already. It is free again at once.
CREATE FUNCTION platform.record_code_remove(permission text,entity text,company uuid,record uuid,code uuid,form uuid) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  IF NOT north_star_internal.file_import_reader(permission,entity,company) THEN RAISE EXCEPTION 'recordCode.notAllowed'; END IF;
  UPDATE platform.record_codes c SET removed_at=clock_timestamp(),removed_by=nullif(current_setting('north_star.principal_id',true),'')::uuid,removed_key=form
    WHERE (c.tenant_id,c.environment_id,c.code_id,c.entity_id,c.record_id)=(north_star_internal.trusted_tenant_id(),
        north_star_internal.trusted_environment_id(),code,entity,record)
      AND c.company_id IS NOT DISTINCT FROM company AND c.removed_at IS NULL;
  RETURN FOUND; END $$;

-- Moves a code to another record: off there and on here, or neither. It names a whole record, before and after, and
-- never goes from one company to another. The right to change both records is asked.
CREATE FUNCTION platform.record_code_move(permission text,entity text,company uuid,record uuid,code uuid,
  to_permission text,to_entity text,to_company uuid,to_record uuid,form uuid) RETURNS uuid
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE tn uuid:=north_star_internal.trusted_tenant_id(); en uuid:=north_star_internal.trusted_environment_id();
  me uuid:=nullif(current_setting('north_star.principal_id',true),'')::uuid; old platform.record_codes; made_id uuid:=gen_random_uuid(); BEGIN
  IF NOT north_star_internal.file_import_reader(permission,entity,company)
    OR NOT north_star_internal.file_import_reader(to_permission,to_entity,to_company)
    OR (company IS NOT NULL AND to_company IS NOT NULL AND company<>to_company) THEN RAISE EXCEPTION 'recordCode.notAllowed'; END IF;
  SELECT * INTO old FROM platform.record_codes c WHERE (c.tenant_id,c.environment_id,c.code_id,c.entity_id,c.record_id)=(tn,en,code,entity,record)
    AND c.company_id IS NOT DISTINCT FROM company AND c.tracking_number IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'recordCode.gone'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('record_code:'||tn::text||en::text||old.code_key,0));
  UPDATE platform.record_codes c SET removed_at=clock_timestamp(),removed_by=me,removed_key=form
    WHERE (c.tenant_id,c.environment_id,c.code_id)=(tn,en,code) AND c.removed_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'recordCode.gone'; END IF;
  IF EXISTS (SELECT FROM platform.record_codes c WHERE (c.tenant_id,c.environment_id,c.code_key)=(tn,en,old.code_key)
    AND c.removed_at IS NULL AND (c.company_id IS NULL OR c.company_id=to_company)) THEN RAISE EXCEPTION 'recordCode.taken'; END IF;
  INSERT INTO platform.record_codes(tenant_id,environment_id,code_id,code_key,code_text,made,entity_id,record_id,company_id,added_by,added_key)
    VALUES(tn,en,made_id,old.code_key,old.code_text,old.made,to_entity,to_record,to_company,me,form);
  RETURN made_id; END $$;

-- What adding this code to this record would answer now (free, here, taken, tooShort, tooLong), and the record it was
-- taken off last, for this company or a shared one: the caller reads that record as the asking person.
CREATE FUNCTION platform.record_code_standing(permission text,entity text,company uuid,record uuid,tracking text,code text)
RETURNS TABLE(standing text,was_entity text,was_record uuid,was_until timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE tn uuid:=north_star_internal.trusted_tenant_id(); en uuid:=north_star_internal.trusted_environment_id();
  k text:=north_star_internal.record_code_key(code); BEGIN
  IF NOT north_star_internal.file_import_reader(permission,entity,company) THEN RAISE EXCEPTION 'recordCode.notAllowed'; END IF;
  SELECT CASE WHEN k IS NULL OR length(k)<3 OR length(btrim(code))<3 THEN 'tooShort' WHEN length(k)>120 OR length(btrim(code))>120 THEN 'tooLong'
    ELSE coalesce((SELECT CASE WHEN (c.entity_id,c.record_id)=(entity,record) AND c.tracking_number IS NOT DISTINCT FROM tracking THEN 'here' ELSE 'taken' END
      FROM platform.record_codes c WHERE (c.tenant_id,c.environment_id,c.code_key)=(tn,en,k)
        AND c.removed_at IS NULL AND (c.company_id IS NULL OR c.company_id=company) LIMIT 1),'free') END INTO standing;
  IF standing='free' THEN
    SELECT c.entity_id,c.record_id,c.removed_at INTO was_entity,was_record,was_until FROM platform.record_codes c
      WHERE (c.tenant_id,c.environment_id,c.code_key)=(tn,en,k) AND c.removed_at IS NOT NULL
        AND (c.company_id IS NULL OR c.company_id=company) ORDER BY c.removed_at DESC,c.code_id LIMIT 1; END IF;
  RETURN NEXT; END $$;

-- What this person's own form did, whatever happened since: nothing of anybody else.
CREATE FUNCTION platform.record_code_did(form uuid)
RETURNS TABLE(code text,entity_id text,record_id uuid,added boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT c.code_text,c.entity_id,c.record_id,false FROM platform.record_codes c
    WHERE (c.tenant_id,c.environment_id,c.removed_key)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),form)
      AND c.removed_by=nullif(current_setting('north_star.principal_id',true),'')::uuid
  UNION ALL SELECT c.code_text,c.entity_id,c.record_id,true FROM platform.record_codes c
    WHERE (c.tenant_id,c.environment_id,c.added_key)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),form)
      AND c.added_by=nullif(current_setting('north_star.principal_id',true),'')::uuid
$$;

-- The codes of one record, or of one batch or unit of it alone: live ones first, and the record's own before those of its
-- batches and units, which are left out unless `numbers` says that the person sees them: nobody is told of what is not
-- theirs to see, not even that there is more. One more than a page shows, so that it can say so. `wanted` is one of them
-- by its ID, `looked` those with this text in the code or in the number, so that each can be reached however many there are.
CREATE FUNCTION platform.record_codes_of(permission text,entity text,company uuid,record uuid,tracking text,numbers boolean,
  wanted uuid,looked text)
RETURNS TABLE(code_id uuid,code text,made boolean,tracking_number text,added_at timestamptz,removed_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT c.code_id,c.code_text,c.made,c.tracking_number,c.added_at,c.removed_at FROM platform.record_codes c
    WHERE (c.tenant_id,c.environment_id,c.entity_id,c.record_id)=(north_star_internal.trusted_tenant_id(),
        north_star_internal.trusted_environment_id(),entity,record)
      AND (c.company_id IS NULL OR c.company_id=company) AND (tracking IS NULL OR c.tracking_number=tracking)
      AND (numbers OR c.tracking_number IS NULL)
      AND (wanted IS NULL OR c.code_id=wanted)
      AND (looked IS NULL OR strpos(c.code_key,north_star_internal.record_code_key(looked))>0
        OR strpos(north_star_internal.record_code_key(c.tracking_number),north_star_internal.record_code_key(looked))>0)
      AND north_star_internal.file_import_reader(permission,entity,c.company_id)
    ORDER BY c.removed_at IS NOT NULL,
      looked IS NOT NULL AND north_star_internal.record_code_key(looked) NOT IN (c.code_key,
        coalesce(north_star_internal.record_code_key(c.tracking_number),c.code_key)),
      c.tracking_number IS NOT NULL,c.removed_at DESC,c.added_at,c.code_id LIMIT 201
$$;

-- What a code names for a person who works in this company.
CREATE FUNCTION platform.record_code_find(code text,company uuid)
RETURNS TABLE(entity_id text,record_id uuid,tracking_number text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT c.entity_id,c.record_id,c.tracking_number FROM platform.record_codes c
    WHERE (c.tenant_id,c.environment_id,c.code_key)=(north_star_internal.trusted_tenant_id(),
        north_star_internal.trusted_environment_id(),north_star_internal.record_code_key(code))
      AND c.removed_at IS NULL AND (c.company_id IS NULL OR c.company_id=company)
$$;
REVOKE ALL ON FUNCTION platform.record_code_add(text,text,uuid,uuid,text,text,uuid),platform.record_code_make(text,text,uuid,uuid,text,uuid),
  platform.record_code_remove(text,text,uuid,uuid,uuid,uuid),platform.record_code_move(text,text,uuid,uuid,uuid,text,text,uuid,uuid,uuid),
  platform.record_code_standing(text,text,uuid,uuid,text,text),platform.record_code_did(uuid),
  platform.record_codes_of(text,text,uuid,uuid,text,boolean,uuid,text),platform.record_code_find(text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.record_code_add(text,text,uuid,uuid,text,text,uuid),platform.record_code_make(text,text,uuid,uuid,text,uuid),
  platform.record_code_remove(text,text,uuid,uuid,uuid,uuid),platform.record_code_move(text,text,uuid,uuid,uuid,text,text,uuid,uuid,uuid),
  platform.record_code_standing(text,text,uuid,uuid,text,text),platform.record_code_did(uuid),
  platform.record_codes_of(text,text,uuid,uuid,text,boolean,uuid,text),platform.record_code_find(text,uuid) TO north_star_runtime;

-- The parts of a change that stay closed for a signed-in owner until their own review: the text of 0392, with
-- four rows of this packet. Batch 283 states it last; whoever joins the two keeps every row of both.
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
      ('declareOpenItemCarryIn','$.**.step')
    ) closed(kind,part) WHERE closed.kind=member->>'kind' AND jsonb_path_exists(member,closed.part::jsonpath))
$$;
