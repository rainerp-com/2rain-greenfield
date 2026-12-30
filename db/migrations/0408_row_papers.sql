-- YEAR-SLIPS-1: a paper for each row of a report, kept (docs/execution/packets/YEAR-SLIPS-1.md).
--
-- 1. platform.report_paper_sets, one row for each press: which report, which time, what the reader
--    answered, what it read, what it all came to and what got no paper. platform.report_papers, one row
--    for each paper it made: the record it is for, its version, the one it takes the place of, its
--    figures and every printed word. A row that was as before gets no new paper. Nothing is ever
--    changed or deleted.
-- 2. report_papers_make keeps a set whole or not at all. It asks, inside: the person may see and add
--    files in that company, reads the company, and holds the read right of every list the figures and
--    fields rest on; the release is the running one and its design has that report with that layout;
--    nobody made a set since the person looked. It adds the papers that stand and what got none up
--    again, and refuses unless they are the total of the report.
-- 3. report_papers_standing tells whoever may make a set what it goes on from. report_papers_times,
--    report_papers_list and report_papers_read ask the same without adding, by the lists each paper
--    itself was made from.
-- 4. north_star_internal.staff_member_closed_part: 0407's text, and the layout for rows of a report.
-- No role, permission or table grant. Five EXECUTE grants, for the serving login.

CREATE TABLE platform.report_paper_sets (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL, set_id uuid NOT NULL,
  report_id text NOT NULL,
  -- The time and the answers a set is of: the same again is the next set of one series.
  series text NOT NULL CHECK (length(series) BETWEEN 1 AND 2000),
  set_no integer NOT NULL CHECK (set_no>0),
  record_type text NOT NULL,
  -- What it was made from, asked again of whoever opens a paper of it.
  reads jsonb NOT NULL, rests text[] NOT NULL CHECK (cardinality(rests)>0),
  -- What the page says of it: the days, how many got none and why, the sums.
  facts jsonb NOT NULL,
  digest text NOT NULL CHECK (digest ~ '^[0-9a-f]{64}$'),
  release_id uuid NOT NULL, made_by uuid NOT NULL, made_at timestamptz NOT NULL DEFAULT transaction_timestamp(),
  PRIMARY KEY (tenant_id,environment_id,set_id),
  UNIQUE (tenant_id,environment_id,company_id,report_id,series,set_no),
  FOREIGN KEY (tenant_id,environment_id,release_id) REFERENCES platform.tenant_releases(tenant_id,environment_id,release_id)
);
CREATE TABLE platform.report_papers (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL, paper_id uuid NOT NULL,
  set_id uuid NOT NULL, report_id text NOT NULL, series text NOT NULL,
  record_type text NOT NULL, record_id uuid NOT NULL, title text NOT NULL,
  version integer NOT NULL CHECK (version>0), predecessor uuid,
  -- The record has nothing in the report any more: this version says so.
  gone boolean NOT NULL,
  -- [{"f":which figure,"per":currency or unit,"v":exact amount}]
  figures jsonb NOT NULL CHECK (jsonb_typeof(figures)='array' AND (NOT gone OR figures='[]'::jsonb)),
  digest text NOT NULL CHECK (digest ~ '^[0-9a-f]{64}$'),
  content jsonb NOT NULL,
  PRIMARY KEY (tenant_id,environment_id,paper_id),
  UNIQUE (tenant_id,environment_id,company_id,report_id,series,record_type,record_id,version),
  UNIQUE (tenant_id,environment_id,predecessor),
  FOREIGN KEY (tenant_id,environment_id,set_id) REFERENCES platform.report_paper_sets(tenant_id,environment_id,set_id),
  FOREIGN KEY (tenant_id,environment_id,predecessor) REFERENCES platform.report_papers(tenant_id,environment_id,paper_id),
  CHECK ((predecessor IS NULL)=(version=1)), CHECK (NOT gone OR version>1)
);
CREATE INDEX report_papers_of_set ON platform.report_papers(tenant_id,environment_id,set_id);
CREATE TRIGGER report_paper_sets_kept BEFORE UPDATE OR DELETE OR TRUNCATE ON platform.report_paper_sets
  FOR EACH STATEMENT EXECUTE FUNCTION platform.reject_document_mutation();
CREATE TRIGGER report_papers_kept BEFORE UPDATE OR DELETE OR TRUNCATE ON platform.report_papers
  FOR EACH STATEMENT EXECUTE FUNCTION platform.reject_document_mutation();
ALTER TABLE platform.report_paper_sets ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.report_paper_sets FORCE ROW LEVEL SECURITY;
ALTER TABLE platform.report_papers ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.report_papers FORCE ROW LEVEL SECURITY;
REVOKE ALL ON platform.report_paper_sets,platform.report_papers FROM PUBLIC,north_star_runtime;

-- Whether the asking person may make (`adding`) or open papers that rest on these lists, in this company.
-- A list the running design has no more is held by nobody.
CREATE FUNCTION north_star_internal.report_papers_may(co uuid,lists text[],adding boolean) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT co IS NOT NULL AND cardinality(lists)>0
    AND platform.document_boundary_granted('northstar.runtime:permission.semantic-query-boundary','northstar.runtime:gateway.semantic-query')
    AND platform.document_granted(co::text,'northstar.runtime:permission.legal-entity-read-scope','northstar.runtime:scope.legal-entity')
    AND platform.document_granted(co::text,'northstar.documents:permission.view','northstar.documents:resource.attachments')
    AND platform.document_granted(co::text,'northstar.documents:permission.'||CASE WHEN adding THEN 'upload' ELSE 'download' END,
      'northstar.documents:resource.attachments')
    AND NOT EXISTS (SELECT FROM unnest(lists) one(list) WHERE NOT EXISTS (
      SELECT FROM platform.document_identity() i, LATERAL (SELECT platform.document_app(i.tenant_id,i.environment_id) AS def OFFSET 0) app,
        jsonb_array_elements(app.def->'queries') q, jsonb_array_elements(app.def->'permissions') p
      WHERE q->>'queryId'=one.list AND q->>'lifecycle'='active' AND p->>'lifecycle'='active'
        AND p->>'permissionId'=q #>> '{permission,targetId}'
        AND north_star_internal.file_import_reader(p->>'permissionId',p #>> '{resource,targetId}',
          CASE WHEN q ? 'legalEntityScope' THEN co END)))
$$;
REVOKE ALL ON FUNCTION north_star_internal.report_papers_may(uuid,text[],boolean) FROM PUBLIC;

-- Keeps one set. `made`: report, series, layout, recordType, seen (the last set the person saw, or null), reads,
-- rests, facts, digest, total and apart ([{f,per,v}]: the report's own total, and what got no paper), papers
-- ([{id,record,title,gone,figures,digest,content,version,predecessor}]). Answers the set.
CREATE FUNCTION platform.report_papers_make(company uuid,released uuid,expected_fence bigint,made jsonb) RETURNS uuid
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE i record; lists text[]; last platform.report_paper_sets; made_id uuid:=gen_random_uuid(); wrong boolean; BEGIN
  SELECT * INTO i FROM platform.document_identity();
  SELECT array_agg(value) INTO lists FROM jsonb_array_elements_text(made->'rests');
  IF i.principal_id IS NULL OR NOT EXISTS (SELECT FROM platform.active_release_pointers p WHERE
      (p.tenant_id,p.environment_id,p.release_id,p.fence)=(i.tenant_id,i.environment_id,released,expected_fence) FOR SHARE) THEN
    RAISE EXCEPTION 'rowPapers.lookAgain'; END IF;
  PERFORM platform.lock_current_policy_epoch(i.tenant_id,i.environment_id);
  IF NOT coalesce(north_star_internal.report_papers_may(company,lists,true),false) THEN RAISE EXCEPTION 'rowPapers.notAllowed'; END IF;
  -- The running design has this report, and it makes papers of this type by this layout.
  IF NOT EXISTS (SELECT FROM platform.document_app(i.tenant_id,i.environment_id) app,
      jsonb_array_elements(app->'surfaces') s, jsonb_array_elements(app->'documentTemplatePointers') t,
      jsonb_array_elements(app->'documentTemplateRevisions') r
    WHERE s #>> '{report,reportId}'=made->>'report' AND s->>'lifecycle'='active'
      AND s #>> '{report,body,engine,papers,layout}'=made->>'layout' AND t->>'templateId'=made->>'layout'
      AND r->>'revisionId'=t->>'activeRevisionId' AND r->>'documentKind'='reportRow' AND r->>'entityId'=made->>'recordType') THEN
    RAISE EXCEPTION 'rowPapers.lookAgain'; END IF;
  -- One at a time for a report and a time.
  PERFORM pg_advisory_xact_lock(hashtextextended(concat_ws('|','report_papers',i.tenant_id,i.environment_id,company,made->>'report',made->>'series'),0));
  SELECT * INTO last FROM platform.report_paper_sets x WHERE (x.tenant_id,x.environment_id,x.company_id,x.report_id,x.series)=
    (i.tenant_id,i.environment_id,company,made->>'report',made->>'series') ORDER BY x.set_no DESC LIMIT 1;
  IF last.set_id IS DISTINCT FROM (made->>'seen')::uuid THEN RAISE EXCEPTION 'rowPapers.madeMeanwhile'; END IF;
  INSERT INTO platform.report_paper_sets(tenant_id,environment_id,company_id,set_id,report_id,series,set_no,record_type,reads,rests,facts,digest,release_id,made_by)
    VALUES(i.tenant_id,i.environment_id,company,made_id,made->>'report',made->>'series',coalesce(last.set_no,0)+1,made->>'recordType',
      made->'reads',lists,made->'facts',made->>'digest',released,i.principal_id);
  -- Each goes on from the newest version of its record, and from no other.
  SELECT EXISTS (SELECT FROM jsonb_to_recordset(made->'papers') n(record uuid,version integer,predecessor uuid)
    LEFT JOIN LATERAL (SELECT p.version,p.paper_id FROM platform.report_papers p WHERE
      (p.tenant_id,p.environment_id,p.company_id,p.report_id,p.series,p.record_type,p.record_id)=
      (i.tenant_id,i.environment_id,company,made->>'report',made->>'series',made->>'recordType',n.record)
      ORDER BY p.version DESC LIMIT 1) old ON true
    WHERE n.version IS DISTINCT FROM coalesce(old.version,0)+1 OR n.predecessor IS DISTINCT FROM old.paper_id) INTO wrong;
  IF wrong THEN RAISE EXCEPTION 'rowPapers.madeMeanwhile'; END IF;
  INSERT INTO platform.report_papers(tenant_id,environment_id,company_id,paper_id,set_id,report_id,series,record_type,record_id,title,version,predecessor,gone,figures,digest,content)
    SELECT i.tenant_id,i.environment_id,company,n.id,made_id,made->>'report',made->>'series',made->>'recordType',n.record,n.title,n.version,
      n.predecessor,n.gone,n.figures,n.digest,n.content
    FROM jsonb_to_recordset(made->'papers') n(id uuid,record uuid,title text,version integer,predecessor uuid,gone boolean,figures jsonb,digest text,content jsonb);
  -- The papers that stand, and what got none, are the total of the report: each figure, each currency.
  SELECT EXISTS (SELECT FROM (
    SELECT (x->>'f')::integer AS f,x->>'per' AS per,(x->>'v')::numeric AS v FROM (
        SELECT DISTINCT ON (p.record_id) p.figures FROM platform.report_papers p WHERE
          (p.tenant_id,p.environment_id,p.company_id,p.report_id,p.series,p.record_type)=
          (i.tenant_id,i.environment_id,company,made->>'report',made->>'series',made->>'recordType')
        ORDER BY p.record_id,p.version DESC) standing, jsonb_array_elements(standing.figures) x
    UNION ALL SELECT (x->>'f')::integer,x->>'per',(x->>'v')::numeric FROM jsonb_array_elements(made->'apart') x
    UNION ALL SELECT (x->>'f')::integer,x->>'per',-(x->>'v')::numeric FROM jsonb_array_elements(made->'total') x) every
    GROUP BY f,per HAVING sum(v)<>0) INTO wrong;
  IF wrong THEN RAISE EXCEPTION 'rowPapers.sum'; END IF;
  RETURN made_id; END $$;

-- The sets of a report that stand newest for their time, for whoever may open their papers.
CREATE FUNCTION platform.report_papers_times(company uuid,report text) RETURNS TABLE(series text,set_id uuid,set_no integer,facts jsonb,made_at timestamptz,papers integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT x.series,x.set_id,x.set_no,x.facts,x.made_at,(SELECT count(DISTINCT p.record_id)::integer FROM platform.report_papers p WHERE
      (p.tenant_id,p.environment_id,p.company_id,p.report_id,p.series)=(x.tenant_id,x.environment_id,x.company_id,x.report_id,x.series))
  FROM (SELECT DISTINCT ON (y.series) y.* FROM platform.document_identity() i JOIN platform.report_paper_sets y USING (tenant_id,environment_id)
    WHERE (y.company_id,y.report_id)=(company,report) ORDER BY y.series,y.set_no DESC) x
  WHERE north_star_internal.report_papers_may(company,x.rests,false) ORDER BY x.made_at DESC,x.series
$$;

-- What a set goes on from, for whoever may make one that rests on `lists`: the last set of the series and the newest
-- version of each record, by its digest, without a figure or a printed word.
CREATE FUNCTION platform.report_papers_standing(company uuid,report text,time_of text,lists text[]) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT jsonb_build_object('set',(SELECT x.set_id FROM platform.report_paper_sets x WHERE (x.tenant_id,x.environment_id,x.company_id,x.report_id,x.series)=
        (i.tenant_id,i.environment_id,company,report,time_of) ORDER BY x.set_no DESC LIMIT 1),
    'papers',coalesce((SELECT jsonb_agg(jsonb_build_object('id',n.paper_id,'record',n.record_id,'title',n.title,'version',n.version,'gone',n.gone,
        'digest',n.digest,'made',n.made_at)) FROM (SELECT DISTINCT ON (p.record_type,p.record_id) p.*,x.made_at FROM platform.report_papers p
          JOIN platform.report_paper_sets x USING (tenant_id,environment_id,set_id)
          WHERE (p.tenant_id,p.environment_id,p.company_id,p.report_id,p.series)=(i.tenant_id,i.environment_id,company,report,time_of)
          ORDER BY p.record_type,p.record_id,p.version DESC) n),'[]'::jsonb))
  FROM platform.document_identity() i WHERE north_star_internal.report_papers_may(company,lists,true)
$$;

-- The newest paper of each record of a series, by name, with the versions before it: each asked by the lists it was made
-- from itself. `words` finds by name.
CREATE FUNCTION platform.report_papers_list(company uuid,report text,time_of text,words text,skip integer,take integer)
RETURNS TABLE(paper_id uuid,record_id uuid,title text,version integer,gone boolean,figures jsonb,made_at timestamptz,older jsonb,every integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  WITH sets AS MATERIALIZED (SELECT y.set_id,y.made_at,y.rests FROM platform.document_identity() i JOIN platform.report_paper_sets y USING (tenant_id,environment_id)
      WHERE (y.company_id,y.report_id,y.series)=(company,report,time_of)),
  allowed AS MATERIALIZED (SELECT s.set_id,s.made_at FROM sets s JOIN (SELECT DISTINCT rests FROM sets) r USING (rests)
    WHERE north_star_internal.report_papers_may(company,r.rests,false)),
  mine AS (SELECT p.paper_id,p.record_id,p.title,p.version,p.gone,p.figures,s.made_at,
      row_number() OVER (PARTITION BY p.record_type,p.record_id ORDER BY p.version DESC) AS place
    FROM platform.document_identity() i JOIN platform.report_papers p USING (tenant_id,environment_id) JOIN allowed s USING (set_id)),
  newest AS (SELECT m.*,count(*) OVER ()::integer AS every FROM mine m
    WHERE m.place=1 AND (words IS NULL OR position(lower(words) IN lower(m.title))>0)
    ORDER BY m.title COLLATE "C",m.record_id OFFSET skip LIMIT take)
  SELECT n.paper_id,n.record_id,n.title,n.version,n.gone,n.figures,n.made_at,
    coalesce((SELECT jsonb_agg(jsonb_build_object('id',o.paper_id,'version',o.version,'made',o.made_at) ORDER BY o.version DESC)
      FROM mine o WHERE o.record_id=n.record_id AND o.version<n.version),'[]'::jsonb),n.every
  FROM newest n ORDER BY n.title COLLATE "C",n.record_id
$$;

-- What stands on these papers, in the order they are asked for; one that may not be opened is not told.
CREATE FUNCTION platform.report_papers_read(company uuid,ids uuid[]) RETURNS TABLE(paper_id uuid,title text,version integer,content jsonb,reads jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  WITH asked AS MATERIALIZED (SELECT p.*,a.place FROM platform.document_identity() i JOIN platform.report_papers p USING (tenant_id,environment_id)
      JOIN unnest(ids) WITH ORDINALITY a(id,place) ON a.id=p.paper_id WHERE p.company_id=company),
  allowed AS MATERIALIZED (SELECT x.set_id,x.reads FROM platform.document_identity() i JOIN platform.report_paper_sets x USING (tenant_id,environment_id)
    WHERE x.company_id=company AND x.set_id IN (SELECT set_id FROM asked) AND north_star_internal.report_papers_may(company,x.rests,false))
  SELECT p.paper_id,p.title,p.version,p.content,x.reads FROM asked p JOIN allowed x USING (set_id) ORDER BY p.place
$$;
REVOKE ALL ON FUNCTION platform.report_papers_make(uuid,uuid,bigint,jsonb),platform.report_papers_times(uuid,text),
  platform.report_papers_standing(uuid,text,text,text[]),platform.report_papers_list(uuid,text,text,text,integer,integer),platform.report_papers_read(uuid,uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.report_papers_make(uuid,uuid,bigint,jsonb),platform.report_papers_times(uuid,text),
  platform.report_papers_standing(uuid,text,text,text[]),platform.report_papers_list(uuid,text,text,text,integer,integer),platform.report_papers_read(uuid,uuid[]) TO north_star_runtime;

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
      -- YEAR-SLIPS-1: a layout for the rows of a report, its figures and fields of the company.
      ('addDocumentTemplateRevision','$.**.documentKind ? (@ == "reportRow")'),
      ('addDocumentTemplateRevision','$.**.kind ? (@ == "row")'),
      ('addDocumentTemplateRevision','$.**.kind ? (@ == "company")'),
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
