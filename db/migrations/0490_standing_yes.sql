-- STANDING-YES-1, slice 2 (docs/execution/packets/STANDING-YES-1-design.md): a standing yes. An owner
-- signs beforehand that ONE program (a workflow of the company, or an outside app) may have ONE act done on
-- ONE record type in ONE company without anybody reading it, up to a number a day and, where the act has an
-- amount, up to a sum. It rests on the standing authority of 0245: a holder with rights of now, a signature,
-- an end, a suspension, a robot that is never a person. A program gets no way to act: it puts a row in
-- `platform.workflow_proposals`, as before; new is only that this robot may answer it.
--
--   1. Whoever answers is the robot; the holder answers FOR it and is never told to have confirmed it.
--   2. What was signed is what runs: the program (body, trigger, clock, grants, author) and the act (its line
--      in the catalogue, its operation) each have a digest. Nothing of a release, an engine or a host is in it.
--   3. The figure is read here, from what the transaction wrote, never taken from a caller; the day is the
--      company's; the counter stands under a lock in the same transaction, and only grows.
--   4. Whatever is not a plain yes undoes the act and leaves the proposal to a person, with the reason.
--   5. `take` writes down what may be written, and nothing is written after the count.
--
-- Closed in a signed-in store by a word of its own (`aloneRecords`). Tables carry no grants.
-- Lock order: release pointer, policy epoch, holder's account, authority, stop of the company, run or
-- connection, proposal, what the act locks, the day's counter last, at the end of the act.

CREATE OR REPLACE FUNCTION north_star_internal.code_open(word text) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE word
    WHEN 'preparesMore' THEN NOT EXISTS (SELECT FROM north_star_internal.staff_store_mode WHERE mode='pilot')
    WHEN 'aloneRecords' THEN NOT EXISTS (SELECT FROM north_star_internal.staff_store_mode WHERE mode='pilot')
    -- Goods that move, slips, and drafts of bills; it never opens before the records.
    WHEN 'aloneStock' THEN NOT EXISTS (SELECT FROM north_star_internal.staff_store_mode WHERE mode='pilot')
    ELSE false END
$$;

-- An authority is for a schedule, as before, or for what one asker prepares.
ALTER TABLE platform.standing_robots ALTER COLUMN schedule_id DROP NOT NULL,
  ADD COLUMN asker text CHECK (asker ~ '^(workflow:[a-z][a-z0-9_.:-]{0,159}|app:[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12})$'),
  ADD CONSTRAINT standing_robots_for_one CHECK (num_nonnulls(schedule_id, asker) = 1),
  ADD CONSTRAINT standing_robots_asker UNIQUE (tenant_id, environment_id, company_id, asker);
ALTER TABLE platform.standing_authorities ALTER COLUMN schedule_id DROP NOT NULL, ALTER COLUMN schedule_revision DROP NOT NULL,
  ADD COLUMN asker text, ADD COLUMN act text CHECK (length(act) <= 200), ADD COLUMN record_type text CHECK (length(record_type) <= 200),
  ADD CONSTRAINT standing_authorities_for_one CHECK (num_nonnulls(schedule_id, asker) = 1
    AND num_nonnulls(schedule_id, schedule_revision) <> 1 AND num_nonnulls(asker, act, record_type) IN (0, 3)
    AND (asker IS NULL OR robot_principal_id IS NOT NULL));
CREATE UNIQUE INDEX standing_yes_one_live ON platform.standing_authorities
  (tenant_id, environment_id, company_id, asker, act, record_type) WHERE state = 'live' AND asker IS NOT NULL;

-- What was signed, one row for each such authority. Never changed.
CREATE TABLE platform.standing_yes_terms (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL, authority_id uuid NOT NULL,
  most_count integer NOT NULL CHECK (most_count BETWEEN 1 AND 10000),
  -- What is counted beside the number. Limits are whole smallest units; no limit is below zero.
  measure text NOT NULL CHECK (measure IN ('none','field','quantity','receivers','total')),
  measure_field text, currency text CHECK (currency IN ('CAD','USD','EUR')), currency_field text,
  unit text CHECK (length(unit) BETWEEN 1 AND 200), unit_scale smallint CHECK (unit_scale BETWEEN 0 AND 9),
  most_one bigint CHECK (most_one >= 0), most_day bigint CHECK (most_day >= 0),
  last_day date,
  -- How many days before today what it writes may be dated; nothing said is none.
  days_back smallint NOT NULL DEFAULT 0 CHECK (days_back BETWEEN 0 AND 366),
  -- A yes-or-no field of the record: while it says yes, only a person touches it.
  untouched_field text,
  -- The only fields that the program may send in; none for a move or a button that makes a record.
  fields text[] NOT NULL DEFAULT '{}' CHECK (cardinality(fields) <= 64 AND array_position(fields, NULL) IS NULL),
  -- What does not fit in a day, and what waited already when it was signed: a person's, unless chosen.
  full_day text NOT NULL DEFAULT 'person' CHECK (full_day IN ('person','nextDay')),
  waiting text NOT NULL DEFAULT 'person' CHECK (waiting IN ('person','too')),
  -- What the signer fixed, and what they wrote themselves for a reason only a person may give.
  fixed jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(fixed) = 'object' AND octet_length(fixed::text) <= 8000),
  program_digest text NOT NULL CHECK (program_digest ~ '^[0-9a-f]{64}$'),
  act_contract text NOT NULL CHECK (act_contract ~ '^[0-9a-f]{64}$'),
  act_line text NOT NULL CHECK (act_line ~ '^[0-9a-f]{64}$'),
  -- The word that keeps acts of this kind closed in a signed-in store.
  word text NOT NULL CHECK (word IN ('aloneRecords','aloneStock')),
  -- What it was called when it was signed, for the page, the signature and the history.
  words jsonb NOT NULL CHECK (jsonb_typeof(words) = 'object' AND words ?& ARRAY['program','act','type'] AND octet_length(words::text) <= 8000),
  PRIMARY KEY (tenant_id, environment_id, authority_id),
  FOREIGN KEY (tenant_id, environment_id, authority_id) REFERENCES platform.standing_authorities,
  CHECK (CASE measure WHEN 'none' THEN num_nonnulls(most_one, most_day, measure_field, currency, currency_field, unit, unit_scale) = 0
    WHEN 'field' THEN num_nonnulls(most_one, most_day, measure_field) = 3 AND num_nonnulls(unit, unit_scale) = 0 AND (currency_field IS NULL OR currency IS NOT NULL)
    WHEN 'total' THEN num_nonnulls(most_one, most_day, currency) = 3 AND num_nonnulls(measure_field, currency_field, unit, unit_scale) = 0
    WHEN 'quantity' THEN num_nonnulls(most_one, most_day, unit, unit_scale) = 4 AND num_nonnulls(measure_field, currency, currency_field) = 0
    ELSE num_nonnulls(most_one, most_day) = 2 AND num_nonnulls(measure_field, currency, currency_field, unit, unit_scale) = 0 END),
  CHECK (most_one <= most_day)
);

-- The day's counter. It hangs on the four that a yes is about and not on the yes: signing again on one day
-- starts nothing anew. One count over all, and one sum for each measure with its currency or unit. What was
-- taken back later stays counted.
CREATE TABLE platform.standing_yes_days (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL,
  asker text NOT NULL, act text NOT NULL, record_type text NOT NULL, day date NOT NULL,
  n integer NOT NULL CHECK (n >= 0),
  PRIMARY KEY (tenant_id, environment_id, company_id, asker, act, record_type, day)
);
CREATE TABLE platform.standing_yes_sums (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL,
  asker text NOT NULL, act text NOT NULL, record_type text NOT NULL, day date NOT NULL,
  counted_in text NOT NULL CHECK (length(counted_in) BETWEEN 1 AND 300), sum bigint NOT NULL CHECK (sum >= 0),
  PRIMARY KEY (tenant_id, environment_id, company_id, asker, act, record_type, day, counted_in),
  FOREIGN KEY (tenant_id, environment_id, company_id, asker, act, record_type, day) REFERENCES platform.standing_yes_days
);

-- Each proposal that a standing yes looked at, once for each yes, and how that ended.
CREATE TABLE platform.standing_yes_asks (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL, proposal_id uuid NOT NULL,
  authority_id uuid NOT NULL,
  state text NOT NULL CHECK (state IN ('leased','done','waits','full')),
  lease_token uuid, lease_until timestamptz, tries integer NOT NULL DEFAULT 1 CHECK (tries BETWEEN 1 AND 3),
  -- Why a person is asked after all; of a full day, which one it was. `why` names the figure, and is told only
  -- to who may read the field it stands in; `plainly` names none.
  why text CHECK (length(why) BETWEEN 1 AND 500), plainly text CHECK (length(plainly) BETWEEN 1 AND 500), full_on date,
  -- What this act may write: `take` says it, each pair of operation and key is used once.
  pairs jsonb CHECK (jsonb_typeof(pairs) = 'array'),
  figure bigint CHECK (figure >= 0), day date, day_n integer, day_sum bigint, done_xid xid8,
  at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, environment_id, proposal_id, authority_id),
  FOREIGN KEY (tenant_id, environment_id, proposal_id) REFERENCES platform.workflow_proposals (tenant_id, environment_id, proposal_id),
  FOREIGN KEY (tenant_id, environment_id, authority_id) REFERENCES platform.standing_yes_terms,
  CHECK ((state = 'leased') = (lease_token IS NOT NULL) AND (lease_token IS NULL) = (lease_until IS NULL)),
  CHECK ((state IN ('waits','full')) = (why IS NOT NULL) AND (plainly IS NULL OR why IS NOT NULL) AND (state = 'full') = (full_on IS NOT NULL)),
  CHECK ((state = 'done') = (done_xid IS NOT NULL) AND (state = 'done') = (num_nonnulls(day, day_n, day_sum) = 3))
);
-- One yes at a time holds a proposal, and one does it.
CREATE UNIQUE INDEX standing_yes_asks_held ON platform.standing_yes_asks (tenant_id, environment_id, proposal_id) WHERE state IN ('leased','done');
CREATE INDEX standing_yes_asks_of ON platform.standing_yes_asks (tenant_id, environment_id, authority_id, at DESC);

-- The releases for which a yes was compared with what was signed, and found the same.
CREATE TABLE platform.standing_yes_checked (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, authority_id uuid NOT NULL, release_id uuid NOT NULL,
  PRIMARY KEY (tenant_id, environment_id, authority_id, release_id),
  FOREIGN KEY (tenant_id, environment_id, authority_id) REFERENCES platform.standing_yes_terms
);

-- One row for each company with a yes, made with the first: there is always one to lock.
CREATE TABLE platform.standing_stops (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL,
  stopped_at timestamptz, stopped_by uuid,
  -- The signature by which all went on after the last stop.
  went_on_by uuid,
  PRIMARY KEY (tenant_id, environment_id, company_id),
  CHECK ((stopped_at IS NULL) = (stopped_by IS NULL))
);

DO $$ DECLARE name text; BEGIN
  FOREACH name IN ARRAY ARRAY['standing_yes_terms','standing_yes_days','standing_yes_sums','standing_yes_asks','standing_yes_checked','standing_stops'] LOOP
    EXECUTE format('ALTER TABLE platform.%I ENABLE ROW LEVEL SECURITY', name);
    EXECUTE format('ALTER TABLE platform.%I FORCE ROW LEVEL SECURITY', name);
    EXECUTE format('REVOKE ALL ON platform.%I FROM PUBLIC, north_star_runtime, north_star_workflow_worker', name);
    EXECUTE format('CREATE TRIGGER %I BEFORE DELETE ON platform.%I FOR EACH ROW EXECUTE FUNCTION north_star_internal.schedule_no_delete()', name||'_no_delete', name);
    EXECUTE format('CREATE TRIGGER %I BEFORE TRUNCATE ON platform.%I FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.schedule_no_delete()', name||'_no_truncate', name); END LOOP; END $$;
CREATE TRIGGER standing_yes_terms_fixed BEFORE UPDATE ON platform.standing_yes_terms
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.schedule_no_delete();
CREATE FUNCTION north_star_internal.standing_yes_only_grows() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF (to_jsonb(NEW)->>TG_ARGV[0])::bigint < (to_jsonb(OLD)->>TG_ARGV[0])::bigint OR to_jsonb(NEW) - TG_ARGV[0] IS DISTINCT FROM to_jsonb(OLD) - TG_ARGV[0]
    THEN RAISE EXCEPTION 'standingYes.onlyGrows'; END IF;
  RETURN NEW; END $$;
CREATE TRIGGER standing_yes_only_grows BEFORE UPDATE ON platform.standing_yes_days
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.standing_yes_only_grows('n');
CREATE TRIGGER standing_yes_only_grows BEFORE UPDATE ON platform.standing_yes_sums
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.standing_yes_only_grows('sum');
CREATE TRIGGER standing_yes_checked_fixed BEFORE UPDATE ON platform.standing_yes_checked
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.schedule_no_delete();

-- 0245's texts, each changed at one place: what goes live rests on the decision of its own kind, and the
-- list of the schedules stays one of schedules.
DO $$ DECLARE x record; said text; BEGIN
  FOR x IN SELECT * FROM (VALUES
    ('north_star_internal.standing_authority_only_ends()', '''standingAuthority'',', 'CASE WHEN NEW.asker IS NULL THEN ''standingAuthority'' ELSE ''standingYes'' END,'),
    ('platform.standing_authority_list(uuid)', '     AND north_star_internal.standing_is_owner(', '     AND a.schedule_id IS NOT NULL AND north_star_internal.standing_is_owner(')
  ) AS v(routine, was, becomes) LOOP
    said := pg_catalog.pg_get_functiondef(x.routine::regprocedure);
    IF length(said) - length(replace(said, x.was, '')) IS DISTINCT FROM length(x.was) THEN
      RAISE EXCEPTION 'standing yes: % no longer asks what is exchanged here', x.routine; END IF;
    EXECUTE replace(said, x.was, x.becomes); END LOOP; END $$;

-- Who asks, by the name an authority has for them.
CREATE FUNCTION north_star_internal.standing_yes_asker(p platform.workflow_proposals) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE p.asked_by WHEN 'workflow' THEN 'workflow:'||p.workflow_id WHEN 'app' THEN 'app:'||p.connection_id::text END $$;

-- The program as it is live now; null where there is none. Of a workflow: what it is, when it starts, what it
-- may, and who wrote it. Of an app: who made it and where its data goes, for its program nobody here sees.
CREATE FUNCTION north_star_internal.standing_program_digest(t uuid, e uuid, c uuid, asker text) RETURNS text
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT encode(sha256(convert_to(told::text,'UTF8')),'hex') FROM (
    SELECT jsonb_build_array('workflow',d.workflow_id,d.event_type,d.body_digest,d.grants,d.authored_by,d.record_type,d.to_state,d.from_state,
        d.fact_id,d.field_id,d.schedule,d.condition,d.clock) AS told
      FROM platform.active_release_pointers p JOIN platform.workflow_definitions d USING (tenant_id,environment_id,release_id)
     WHERE asker LIKE 'workflow:%' AND (p.tenant_id,p.environment_id,d.workflow_id)=(t,e,substr(asker,10))
    UNION ALL
    SELECT jsonb_build_array('app',x.connection_id,x.made_by,x.data_goes)
      FROM platform.connection_programs x JOIN platform.connections k USING (connection_id)
     WHERE asker LIKE 'app:%' AND (x.tenant_id,x.environment_id,x.company_id,x.connection_id::text)=(t,e,c,substr(asker,5)) AND k.status='active') one
$$;

-- The design of the live release. It is large: whoever asks it keeps it.
CREATE FUNCTION north_star_internal.standing_design(t uuid, e uuid) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$ SELECT platform.document_app(t,e,NULL) $$;
CREATE FUNCTION north_star_internal.standing_rows(design jsonb, section text) RETURNS SETOF jsonb
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT x FROM jsonb_array_elements(CASE WHEN jsonb_typeof(design->section)='array' THEN design->section ELSE '[]' END) x
   WHERE jsonb_typeof(x)='object' AND x->>'lifecycle' IS DISTINCT FROM 'retired' $$;
-- One act on one type as this design has it: its operation, the move it makes, the button that makes a record,
-- and the type whose record it leaves behind.
CREATE FUNCTION north_star_internal.standing_act_of(design jsonb, act text) RETURNS TABLE (o jsonb, move jsonb, makes jsonb, writes text)
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT x, (SELECT tr FROM north_star_internal.standing_rows(design,'stateMachines') m, jsonb_array_elements(m->'transitions') tr
        WHERE tr->>'transitionId'=x#>>'{effect,transition,targetId}' LIMIT 1),
      (SELECT g FROM north_star_internal.standing_rows(design,'documentGenerations') g WHERE g->>'operationId'=act LIMIT 1),
      -- What stands in the audit for it: of a button, the making of the record that it makes.
      coalesce((SELECT c->>'operationId' FROM north_star_internal.standing_rows(design,'documentGenerations') g, north_star_internal.standing_rows(design,'operations') c
        WHERE g->>'operationId'=act AND c#>>'{effect,kind}'='createRecordEffect' AND c#>>'{effect,entity,targetId}'=g#>>'{target,entityId}' LIMIT 1),act)
    FROM north_star_internal.standing_rows(design,'operations') x WHERE x->>'operationId'=act $$;
-- What the act leaves behind and is no change of its record: the type, and the link by which that names the record
-- it was made from. Of a move, a document of goods or the draft of a bill the record itself says it.
CREATE FUNCTION north_star_internal.standing_act_leaves(design jsonb, act text) RETURNS TABLE (type text, back text)
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE WHEN x.makes#>>'{target,kind}'='create' THEN x.makes#>>'{target,entityId}' ELSE r#>>'{sourceEntity,targetId}' END,
      CASE WHEN x.makes#>>'{target,kind}'='create' THEN x.makes#>>'{target,backLinkRelationId}' ELSE r->>'relationId' END
    FROM north_star_internal.standing_act_of(design,act) x LEFT JOIN LATERAL north_star_internal.standing_rows(design,'relations') r ON r->>'relationId'=x.o#>>'{lineStock,slip,host}'
   WHERE x.makes#>>'{target,kind}'='create' OR r IS NOT NULL $$;
-- The act as it was read when it was signed: its operation, its move or button, and every part of the design that
-- works with a named field, with the stage a move leads to, or with the move itself. Left out are the parts that only show, and
-- names for people, by their keys; a text that an act writes counts. So a field on another type changes nothing
-- here, and a field that begins to decide something does.
CREATE FUNCTION north_star_internal.standing_act_contract(design jsonb, act text, named text[]) RETURNS text
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  WITH it AS (SELECT * FROM north_star_internal.standing_act_of(design,act)),
  ids AS (SELECT unnest(named) AS id UNION SELECT move#>>'{toState,targetId}' FROM it UNION SELECT move->>'transitionId' FROM it UNION SELECT o#>>'{documentPosting,state,to}' FROM it),
  parts AS (
    SELECT s.key, x::text AS said FROM jsonb_each(design) s, LATERAL north_star_internal.standing_rows(design,s.key) x
      WHERE s.key NOT IN ('assertions','changeHistories','documentTemplatePointers','documentTemplateRevisions','entities','fileImports','firstPages','mapPlacements',
          'menuCounts','modules','ownPages','permissions','queries','recordCodes','staffRoles','stateMachines','storageMappings','surfaces')
        AND EXISTS (SELECT FROM ids WHERE id IS NOT NULL AND position('"'||id||'"' IN x::text)>0)
    UNION ALL
    -- Of a life only the moves that name one of them, and the stage itself.
    SELECT 'move', tr::text FROM north_star_internal.standing_rows(design,'stateMachines') m, jsonb_array_elements(m->'transitions') tr
      WHERE EXISTS (SELECT FROM unnest(named) id WHERE position('"'||id||'"' IN tr::text)>0)
    UNION ALL
    SELECT 'stage', st::text FROM north_star_internal.standing_rows(design,'stateMachines') m, jsonb_array_elements(m->'states') st, it
      WHERE st->>'stateId'=it.move#>>'{toState,targetId}')
  SELECT encode(sha256(convert_to(regexp_replace(jsonb_build_array(it.o,it.move,it.makes,
        (SELECT jsonb_agg(jsonb_build_array(p.key,p.said::jsonb) ORDER BY p.key,p.said) FROM parts p))::text,
      '"(label|help|title|description)": "([^"\\]|\\.)*"','','g'),'UTF8')),'hex') FROM it $$;

-- Of which kind an act is, by its operation and its button: what counts it, and which word opens it. Null: no
-- kind that a standing yes is there for.
CREATE FUNCTION north_star_internal.standing_yes_kind(o jsonb, makes jsonb) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE o#>>'{effect,kind}' WHEN 'transitionStateEffect' THEN 'record' WHEN 'updateRecordEffect' THEN 'record'
    WHEN 'registeredCapabilityEffect' THEN CASE o#>>'{effect,capability,targetId}'
      WHEN 'northstar.docgen:capability.generate' THEN CASE makes#>>'{target,kind}' WHEN 'create' THEN 'record' WHEN 'bill' THEN 'bill' END
      WHEN 'northstar.inventory:capability.line_stock_draft' THEN CASE WHEN o ? 'lineStock' THEN 'slip' END
      -- A document that brings goods in, sends them back or takes them out. Finished goods, a count and a
      -- correction are a person's.
      WHEN 'northstar.inventory:capability.posting' THEN CASE WHEN o#>>'{documentPosting,effect}' IN ('issue','receive','sendBack','takeBack')
        AND NOT o#>'{documentPosting}' ? 'gathered' AND NOT o ? 'stockBinding' THEN 'goods' END END END $$;
-- Where the lines of a document of this type keep what they come to: their type and the field.
CREATE FUNCTION north_star_internal.standing_bill_lines(design jsonb, document text) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT jsonb_build_object('type',r#>>'{sourceEntity,targetId}','field',i#>>'{lines,amountFieldId}','currency',i->>'currencyFieldId')
    FROM north_star_internal.standing_rows(design,'openItems') i JOIN LATERAL north_star_internal.standing_rows(design,'relations') r ON r->>'relationId'=i#>>'{lines,relationId}'
   WHERE i->>'entityId'=document AND i#>>'{lines,amountFieldId}' IS NOT NULL LIMIT 1 $$;
CREATE FUNCTION north_star_internal.standing_yes_word(kind text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$ SELECT CASE kind WHEN 'record' THEN 'aloneRecords' ELSE 'aloneStock' END $$;

-- What this act does to money, stock and rights on this type, by the design; in words what speaks against a
-- standing yes for it, null where nothing does. The one function that says so: it is asked when a yes is
-- written down, when it is signed, and by `take` for each release anew.
CREATE FUNCTION north_star_internal.standing_yes_never(design jsonb, act text, type text, y platform.standing_yes_terms) RETURNS text
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE o jsonb; move jsonb; makes jsonb; kind text; family text; holds jsonb; f jsonb; id text; BEGIN
  SELECT x.o,x.move,x.makes INTO o,move,makes FROM north_star_internal.standing_act_of(design,act) x;
  IF o IS NULL THEN RETURN 'the act is not there any more'; END IF;
  kind := o#>>'{effect,kind}';
  -- A move, a change of a record, a button that makes one record, a slip or the draft of a bill, or a document
  -- that moves goods: nothing is taken away or sent, and nothing is booked but what goods cost.
  family := north_star_internal.standing_yes_kind(o,makes);
  IF family IS NULL THEN RETURN 'an act of this kind is always a person’s'; END IF;
  IF o ? 'changeApproval' OR move ? 'approval' THEN RETURN 'it needs an approval of its own'; END IF;
  IF position('"kind": "wordsAgreed"' IN move::text)>0 THEN RETURN 'somebody agrees to words before it'; END IF;
  IF jsonb_array_length(coalesce(nullif(move->'linkedSteps','null'),'[]'))>0 OR o ? 'opens'
    OR EXISTS (SELECT FROM north_star_internal.standing_rows(design,'logicBlocks') l, jsonb_array_elements(CASE WHEN jsonb_typeof(l->'uses')='array' THEN l->'uses' ELSE '[]' END) u
        WHERE u#>>'{proposes,transitionId}'=move->>'transitionId') THEN RETURN 'it also does other steps'; END IF;
  IF o ?| ARRAY['booking','custody','documentPosting','lineStock','openItem','openItemApplication','progress','stockCost','gatheredCost','structure','documentSend','lineFill','returns']
      AND NOT (family='goods' AND NOT o ?| ARRAY['booking','custody','lineStock','openItem','openItemApplication','progress','stockCost','gatheredCost','structure','documentSend','lineFill','returns'])
      AND NOT (family='slip' AND NOT o ?| ARRAY['booking','custody','documentPosting','openItem','openItemApplication','progress','stockCost','gatheredCost','structure','documentSend','lineFill','returns'])
    THEN RETURN 'it books, sends or moves stock'; END IF;
  -- Whatever else of the design names this move does something with it: a rule that books, for one. What only
  -- defines and shows is left out by name, so a part that is new tomorrow counts until somebody has looked.
  IF move IS NOT NULL AND EXISTS (SELECT FROM jsonb_object_keys(design) s, LATERAL north_star_internal.standing_rows(design,s) x
      WHERE s NOT IN ('assertions','changeHistories','documentTemplatePointers','documentTemplateRevisions','entities','fields','fileImports','firstPages','mapPlacements',
          'menuCounts','modules','operations','ownPages','permissions','queries','recordCodes','staffRoles','stateMachines','storageMappings','surfaces','workflows')
        AND position('"'||(move->>'transitionId')||'"' IN x::text)>0) THEN RETURN 'another part of the application does something at this step'; END IF;
  IF kind='updateRecordEffect' AND o->>'confirmation' IS DISTINCT FROM 'none' THEN RETURN 'a person confirms this change for its own sake'; END IF;
  IF makes#>>'{target,kind}'='create' AND makes#>>'{target,repeat}' IS DISTINCT FROM 'once' THEN RETURN 'an act of this kind is always a person’s'; END IF;
  -- What counts it follows from what it is: goods by their quantity, a draft by the lines it makes.
  IF y.measure IS DISTINCT FROM (CASE family WHEN 'goods' THEN 'quantity' WHEN 'bill' THEN 'total' WHEN 'slip' THEN 'none' ELSE CASE WHEN y.measure='field' THEN 'field' ELSE 'none' END END)
    THEN RETURN 'it is counted by '||CASE family WHEN 'goods' THEN 'its quantity' WHEN 'bill' THEN 'what it bills' ELSE 'its number a day' END; END IF;
  IF family='bill' AND north_star_internal.standing_bill_lines(design,makes#>>'{target,documentEntityId}') IS NULL THEN RETURN 'nothing says what its lines come to'; END IF;
  IF makes#>>'{target,kind}'='create' AND (makes->'target')-'{kind,entityId,backLinkRelationId,stampFieldIds,header,repeat}'::text[]<>'{}' THEN RETURN 'it also makes lines, and nothing counts those yet'; END IF;
  IF EXISTS (SELECT FROM unnest(ARRAY[type,o#>>'{effect,entity,targetId}',makes#>>'{target,entityId}']) named
      WHERE split_part(named,':entity.',2) IN ('legal_entity','tax_code','tax_registration','inventory_period_lock','bookkeeping_draft','bookkeeping_draft_line',
        'inventory_transaction','inventory_transaction_line','stock_count','stock_count_line','reservation','price_list','price_list_entry','price_list_assignment'))
    THEN RETURN 'it says how the company, its tax, its books or its stock are kept'; END IF;
  -- Stock is held for what stands in a line, and by a move that places or frees it: no measure counts that yet.
  SELECT coalesce(jsonb_agg(x->'lineStock'),'[]') INTO holds FROM north_star_internal.standing_rows(design,'operations') x WHERE x ? 'lineStock';
  IF move IS NOT NULL AND position('"'||(move->>'transitionId')||'"' IN holds::text)>0 THEN RETURN 'it places or frees stock that is held'; END IF;
  IF kind<>'transitionStateEffect' AND EXISTS (SELECT FROM jsonb_array_elements(holds) h, unnest(ARRAY[type,makes#>>'{target,entityId}',makes#>>'{target,lines,entityId}']) named
      WHERE h#>>'{host,lineEntity}'=named) THEN RETURN 'stock is held by what stands in it'; END IF;
  -- The fields it may fill in: of this type, each by its name.
  IF kind<>'updateRecordEffect' AND cardinality(y.fields)>0 OR kind='updateRecordEffect' AND cardinality(y.fields)=0 THEN RETURN 'the fields it fills in are not named'; END IF;
  FOREACH id IN ARRAY y.fields LOOP
    SELECT x INTO f FROM north_star_internal.standing_rows(design,'fields') x WHERE x->>'fieldId'=id AND x#>>'{entity,targetId}'=type;
    IF f IS NULL OR f ? 'numbering' THEN RETURN 'a field it names is not there to fill in'; END IF;
    IF EXISTS (SELECT FROM north_star_internal.standing_rows(design,'stateMachines') m WHERE m#>>'{stateField,fieldId}'=id) THEN RETURN 'the stage of a record is changed by a move'; END IF;
    IF id=y.untouched_field THEN RETURN 'the field that keeps programs away is a person’s'; END IF;
    IF id IS DISTINCT FROM y.measure_field AND (f#>>'{fieldType,kind}'='moneyFieldType' OR EXISTS (SELECT FROM north_star_internal.standing_rows(design,'entities') n,
        jsonb_array_elements(coalesce(n#>'{reportSource,amounts}','[]')) m WHERE m->>'fieldId'=id)) THEN RETURN 'an amount is filled in only where it is counted'; END IF;
    IF EXISTS (SELECT FROM north_star_internal.standing_rows(design,'logicalFields') l WHERE l->>'fieldId'=id AND l->>'logicalType'='currencyCode')
      OR EXISTS (SELECT FROM unnest(ARRAY['documentTaxes','roleReads']) s, LATERAL north_star_internal.standing_rows(design,s) x
          WHERE position('"'||id||'"' IN (x-'{hiddenFieldIds,shownFieldIds}'::text[])::text)>0)
      OR EXISTS (SELECT FROM north_star_internal.standing_rows(design,'outsideViews') x WHERE position('"'||id||'"' IN (x-'{parts,order,title}'::text[])::text)>0)
      OR EXISTS (SELECT FROM north_star_internal.standing_rows(design,'stateMachines') m, jsonb_array_elements(m->'transitions') tr WHERE position('"'||id||'"' IN (tr->'approval')::text)>0)
      OR EXISTS (SELECT FROM north_star_internal.standing_rows(design,'operations') x WHERE position('"'||id||'"' IN (x->'changeApproval')::text)>0)
      THEN RETURN 'a field it names decides a tax, a currency, an approval or who sees what'; END IF; END LOOP;
  -- What it asks of whoever does it: a text, and only by words that the signer wrote for it.
  IF EXISTS (SELECT FROM jsonb_array_elements(coalesce(move->'argumentFields','[]')) g WHERE NOT y.fixed ? (g->>'targetId') OR NOT EXISTS (
      SELECT FROM north_star_internal.standing_rows(design,'fields') x WHERE x->>'fieldId'=g->>'targetId' AND x#>>'{fieldType,kind}'='textFieldType'))
    THEN RETURN 'it asks something that only a person answers'; END IF;
  IF EXISTS (SELECT FROM jsonb_object_keys(y.fixed) k WHERE NOT EXISTS (SELECT FROM jsonb_array_elements(coalesce(move->'argumentFields','[]')) g WHERE g->>'targetId'=k))
    THEN RETURN 'it is not asked for the words that were fixed'; END IF;
  -- What is counted stands on the record it leaves behind.
  IF y.measure='field' AND NOT EXISTS (SELECT FROM north_star_internal.standing_rows(design,'fields') x WHERE x->>'fieldId'=y.measure_field
      AND x#>>'{entity,targetId}'=coalesce(makes#>>'{target,entityId}',type) AND x#>>'{fieldType,kind}' IN ('moneyFieldType','exactDecimalFieldType')
      AND (x#>>'{fieldType,currencyCode}' IS NULL OR x#>>'{fieldType,currencyCode}'=y.currency)) THEN RETURN 'the amount it counts is not there'; END IF;
  RETURN NULL; END $$;
-- No program fills in what another live yes counts by, or what keeps programs away from a record there.
CREATE FUNCTION north_star_internal.standing_yes_crosses(a platform.standing_authorities, y platform.standing_yes_terms) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT FROM platform.standing_authorities b JOIN platform.standing_yes_terms z USING (tenant_id,environment_id,authority_id)
    WHERE (b.tenant_id,b.environment_id,b.company_id,b.state)=(a.tenant_id,a.environment_id,a.company_id,'live')
      AND (b.asker,b.act,b.record_type) IS DISTINCT FROM (a.asker,a.act,a.record_type)
      AND (ARRAY[z.measure_field,z.untouched_field,z.currency_field] && y.fields OR ARRAY[y.measure_field,y.untouched_field,y.currency_field] && z.fields)) $$;

-- 0245's one question knows a third kind of work: `ask:` and the ID of a proposal that this very authority
-- has leased. The yes, the four it is about and the word are asked with it.
ALTER FUNCTION north_star_internal.standing_work_leased(platform.standing_authorities, text, uuid, boolean) RENAME TO standing_schedule_leased;
CREATE FUNCTION north_star_internal.standing_ask_named(work text) RETURNS uuid
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE WHEN work ~ '^ask:[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' THEN substr(work,5)::uuid END $$;
CREATE FUNCTION north_star_internal.standing_work_leased(a platform.standing_authorities, work text, token uuid, hold boolean)
RETURNS boolean LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE stopped timestamptz; BEGIN
  IF token IS NULL OR work IS NULL THEN RETURN false; END IF;
  IF (a.asker IS NOT NULL) IS DISTINCT FROM (work LIKE 'ask:%') THEN RETURN false; END IF;
  IF a.asker IS NULL THEN RETURN north_star_internal.standing_schedule_leased(a,work,token,hold); END IF;
  IF NOT north_star_internal.code_open('aloneRecords') THEN RETURN false; END IF;
  -- An act under way ends whole, or not at all: a stop waits for it, and it for a stop that came first.
  IF hold THEN
    PERFORM 1 FROM platform.standing_stops s WHERE (s.tenant_id,s.environment_id,s.company_id)=(a.tenant_id,a.environment_id,a.company_id) FOR SHARE; END IF;
  SELECT s.stopped_at INTO stopped FROM platform.standing_stops s
    WHERE (s.tenant_id,s.environment_id,s.company_id)=(a.tenant_id,a.environment_id,a.company_id);
  RETURN FOUND AND stopped IS NULL AND EXISTS (SELECT FROM platform.standing_yes_terms y WHERE (y.tenant_id,y.environment_id,y.authority_id)=(a.tenant_id,a.environment_id,a.authority_id)
      AND north_star_internal.code_open(y.word)) AND EXISTS (SELECT FROM platform.standing_yes_asks q
    JOIN platform.workflow_proposals p USING (tenant_id,environment_id,company_id,proposal_id)
    WHERE (q.tenant_id,q.environment_id,q.company_id,q.authority_id)=(a.tenant_id,a.environment_id,a.company_id,a.authority_id)
      AND q.proposal_id=north_star_internal.standing_ask_named(work)
      AND (north_star_internal.standing_yes_asker(p),p.act,p.record_type)=(a.asker,a.act,a.record_type)
      -- Once it is done, the rest of its own transaction still stands under it.
      AND ((q.state='leased' AND q.lease_token=token AND q.lease_until>clock_timestamp()) OR (q.state='done' AND q.done_xid=pg_current_xact_id_if_assigned()))); END $$;

-- One lease is one act. `take` wrote down each pair of operation and key that it may write, and each is used
-- once; the record that changes is the proposal's own, or was not there before. Once the act was counted (the
-- check at the commit may run early) nothing more is written under this lease.
CREATE FUNCTION north_star_internal.standing_ask_open_here(t uuid, e uuid) RETURNS platform.standing_yes_asks
LANGUAGE sql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
  SELECT q FROM platform.standing_yes_asks q WHERE (q.tenant_id,q.environment_id,q.proposal_id,q.authority_id,q.state)
    =(t,e,north_star_internal.standing_ask_named(current_setting('north_star.standing_work',true)),nullif(current_setting('north_star.standing_authority_id',true),'')::uuid,'leased') $$;
CREATE FUNCTION north_star_internal.standing_ask_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE q platform.standing_yes_asks; p platform.workflow_proposals; BEGIN
  q := north_star_internal.standing_ask_open_here(NEW.tenant_id,NEW.environment_id);
  IF q.pairs IS NULL THEN RAISE EXCEPTION 'standing.afterTheCount'; END IF;
  SELECT x.* INTO STRICT p FROM platform.workflow_proposals x WHERE (x.tenant_id,x.environment_id,x.proposal_id)=(NEW.tenant_id,NEW.environment_id,q.proposal_id);
  IF p.taken_xid IS DISTINCT FROM pg_current_xact_id() THEN RAISE EXCEPTION 'standing.otherRequest'; END IF;
  IF TG_TABLE_NAME='trust_action_invocations' THEN
    IF NOT EXISTS (SELECT FROM jsonb_array_elements(q.pairs) x WHERE x->>'operation'=to_jsonb(NEW)->>'action_id' AND NOT x ? 'written') THEN RAISE EXCEPTION 'standing.otherStep'; END IF;
    UPDATE platform.standing_yes_asks a SET pairs=(SELECT jsonb_agg(CASE WHEN x->>'operation'=to_jsonb(NEW)->>'action_id' THEN x||'{"written":true}' ELSE x END) FROM jsonb_array_elements(q.pairs) x)
      WHERE (a.tenant_id,a.environment_id,a.proposal_id,a.authority_id)=(q.tenant_id,q.environment_id,q.proposal_id,q.authority_id);
  ELSIF TG_TABLE_NAME='semantic_operation_receipts' THEN
    IF NOT EXISTS (SELECT FROM jsonb_array_elements(q.pairs) x WHERE (x->>'operation',x->>'key')=(to_jsonb(NEW)->>'action_id',to_jsonb(NEW)->>'idempotency_key') AND NOT x ? 'kept') THEN RAISE EXCEPTION 'standing.otherRequest'; END IF;
    UPDATE platform.standing_yes_asks a SET pairs=(SELECT jsonb_agg(CASE WHEN x->>'operation'=to_jsonb(NEW)->>'action_id' THEN x||'{"kept":true}' ELSE x END) FROM jsonb_array_elements(q.pairs) x)
      WHERE (a.tenant_id,a.environment_id,a.proposal_id,a.authority_id)=(q.tenant_id,q.environment_id,q.proposal_id,q.authority_id);
  ELSIF NOT EXISTS (SELECT FROM jsonb_array_elements(q.pairs) x WHERE x->>'operation'=to_jsonb(NEW)->>'action_id'
      AND CASE WHEN x->>'record' IS NOT NULL THEN (x->>'type',x->>'record')=(to_jsonb(NEW)->>'record_type',to_jsonb(NEW)->>'record_id')
        ELSE x->>'type'=to_jsonb(NEW)->>'record_type' AND to_jsonb(NEW)->>'record_id'<>p.record_id::text END) THEN RAISE EXCEPTION 'standing.otherRecord'; END IF;
  -- Of a change only the fields that were signed, whatever the caller sent; the document names a field as the
  -- writer does (`auditFieldId`).
  IF TG_TABLE_NAME='trust_business_change_documents' AND EXISTS (SELECT FROM jsonb_array_elements(q.pairs) x WHERE x ? 'fields') AND EXISTS (
      SELECT FROM jsonb_array_elements(to_jsonb(NEW)->'changes') c WHERE NOT EXISTS (SELECT FROM jsonb_array_elements(q.pairs) x, jsonb_array_elements_text(x->'fields') f
        WHERE c->>'fieldId' IN (regexp_replace(f,'[^A-Za-z0-9_.-]','.','g'),'field.'||encode(sha256(convert_to(f,'UTF8')),'hex')))) THEN RAISE EXCEPTION 'standing.otherField'; END IF;
  RETURN NEW; END $$;
CREATE TRIGGER standing_ask_guard BEFORE INSERT ON platform.trust_action_invocations FOR EACH ROW
  WHEN (NEW.outcome = 'SUCCEEDED' AND current_setting('north_star.standing_work', true) LIKE 'ask:%')
  EXECUTE FUNCTION north_star_internal.standing_ask_guard();
CREATE TRIGGER standing_ask_guard BEFORE INSERT ON platform.semantic_operation_receipts FOR EACH ROW
  WHEN (current_setting('north_star.standing_work', true) LIKE 'ask:%') EXECUTE FUNCTION north_star_internal.standing_ask_guard();
CREATE TRIGGER standing_ask_guard BEFORE INSERT ON platform.trust_business_change_documents FOR EACH ROW
  WHEN (current_setting('north_star.standing_work', true) LIKE 'ask:%') EXECUTE FUNCTION north_star_internal.standing_ask_guard();

-- The day of a company, one for the whole of a transaction: what is asked before the act and what is counted
-- after it is the same day. None where it has no calendar, and then a person is asked.
CREATE FUNCTION north_star_internal.standing_yes_day(t uuid, e uuid, c uuid) RETURNS date
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT north_star_internal.business_day_of(cal.time_zone,cal.business_day_boundary,now())
    FROM north_star_internal.business_calendar_at(t,e,c,now()) cal
$$;

-- One value of a record, as its table holds it.
CREATE FUNCTION north_star_internal.standing_record_value(t uuid, e uuid, type text, record uuid, field text) RETURNS text
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE target jsonb; col text; said text; BEGIN
  SELECT x INTO target FROM platform.active_release_pointers p, LATERAL jsonb_array_elements(
      north_star_internal.workflow_release_projection(t,e,p.release_id,'storage-target')->'entities') x
    WHERE (p.tenant_id,p.environment_id)=(t,e) AND x->>'entityId'=type;
  SELECT k->>'physicalName' INTO col FROM jsonb_array_elements(target->'columns') k WHERE k->>'canonicalFieldId'=field;
  IF col IS NULL OR target->>'physicalTableName' IS NULL THEN RAISE EXCEPTION 'standingYes.noField'; END IF;
  EXECUTE format('SELECT %I::text FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2 AND %I=$3 FOR SHARE',
    col, target->>'physicalTableName', target#>>'{recordIdentity,column}') INTO said USING t,e,record;
  RETURN said; END $$;

-- Whether what was changed is the record that the program named, or was made from it, by the link that its
-- button keeps to it.
CREATE FUNCTION north_star_internal.standing_yes_its_own(p platform.workflow_proposals) RETURNS boolean
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE back text; target jsonb; col text; said uuid; BEGIN
  SELECT x.back INTO back FROM north_star_internal.standing_act_leaves(north_star_internal.standing_design(p.tenant_id,p.environment_id),p.act) x;
  IF back IS NULL THEN RETURN (p.made_type,p.made_id) IS NOT DISTINCT FROM (p.record_type,p.record_id); END IF;
  SELECT l INTO target FROM platform.active_release_pointers x, LATERAL (SELECT north_star_internal.workflow_release_projection(p.tenant_id,p.environment_id,x.release_id,'storage-target') AS l) l
    WHERE (x.tenant_id,x.environment_id)=(p.tenant_id,p.environment_id);
  SELECT k#>>'{relationColumn,physicalName}' INTO col FROM jsonb_array_elements(target->'relations') k WHERE k->>'relationId'=back;
  SELECT x INTO target FROM jsonb_array_elements(target->'entities') x WHERE x->>'entityId'=p.made_type;
  IF col IS NULL OR target IS NULL THEN RETURN false; END IF;
  EXECUTE format('SELECT %I FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2 AND %I=$3 FOR SHARE',
    col, target->>'physicalTableName', target#>>'{recordIdentity,column}') INTO said USING p.tenant_id,p.environment_id,p.made_id;
  RETURN said IS NOT DISTINCT FROM p.record_id; END $$;

-- The figure of what this transaction did for a proposal, read from the one place its measure names, in whole
-- smallest units. Anything that is no plain amount above or at nothing, in the signed currency, is refused.
CREATE FUNCTION north_star_internal.standing_yes_figure(p platform.workflow_proposals, y platform.standing_yes_terms) RETURNS bigint
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE on_type text; on_record uuid; said text; amount numeric; bill jsonb; others integer; elsewhere integer;
  day date := north_star_internal.standing_yes_day(p.tenant_id,p.environment_id,p.company_id); BEGIN
  IF NOT north_star_internal.standing_yes_its_own(p) THEN RAISE EXCEPTION 'standing.otherRecord'; END IF;
  IF EXISTS (SELECT FROM jsonb_each_text(y.fixed) f WHERE north_star_internal.standing_record_value(p.tenant_id,p.environment_id,p.record_type,p.record_id,f.key) IS DISTINCT FROM f.value)
    THEN RAISE EXCEPTION 'standingYes.otherWords'; END IF;
  IF y.measure='none' THEN RETURN 0; END IF;
  IF y.measure='quantity' THEN
    -- Every piece of stock that this very transaction moved, each by its size, whichever way it went.
    SELECT sum(abs(m.quantity_delta)),count(*) FILTER (WHERE m.base_unit_id<>y.unit),
        count(*) FILTER (WHERE m.business_day NOT BETWEEN day-y.days_back AND day OR m.company_id<>p.company_id)
      INTO amount,others,elsewhere FROM platform.inventory_movement_facts m WHERE (m.tenant_id,m.environment_id,m.written_xact)=(p.tenant_id,p.environment_id,pg_current_xact_id());
    IF others>0 THEN RAISE EXCEPTION 'standingYes.otherUnit'; END IF;
    IF elsewhere>0 THEN RAISE EXCEPTION 'standingYes.otherDay'; END IF;
    amount := amount*(10::numeric^y.unit_scale);
    IF amount IS NULL OR amount<>trunc(amount) OR amount>9000000000000000 THEN RAISE EXCEPTION 'standingYes.noFigure'; END IF;
    RETURN amount::bigint; END IF;
  IF y.measure='total' THEN
    -- The draft of a bill: the lines that this very transaction made, also where the draft was there before.
    SELECT north_star_internal.standing_bill_lines(q.d,x.makes#>>'{target,documentEntityId}') INTO bill
      FROM (SELECT north_star_internal.standing_design(p.tenant_id,p.environment_id) AS d) q, LATERAL north_star_internal.standing_act_of(q.d,p.act) x;
    IF bill IS NULL THEN RAISE EXCEPTION 'standingYes.notMeasured'; END IF;
    -- By the act's own invocation: what it supplied to a draft, each line once, and in no other currency.
    SELECT sum(v.said::numeric),count(*) FILTER (WHERE NOT pg_input_is_valid(coalesce(v.said,'-'),'numeric') OR v.said::numeric<0),count(*) FILTER (WHERE l.currency IS DISTINCT FROM y.currency)
      INTO amount,others,elsewhere FROM platform.trust_business_change_documents c
      JOIN platform.open_item_supplied_lines l ON (l.tenant_id,l.environment_id,l.invocation_id)=(c.tenant_id,c.environment_id,c.invocation_id),
        LATERAL (SELECT north_star_internal.standing_record_value(p.tenant_id,p.environment_id,bill->>'type',l.line_id,bill->>'field') AS said) v
     WHERE (c.tenant_id,c.environment_id,c.change_document_id)=(p.tenant_id,p.environment_id,p.change_document_id);
    IF elsewhere>0 THEN RAISE EXCEPTION 'standingYes.otherCurrency'; END IF;
    IF others>0 THEN RAISE EXCEPTION 'standingYes.belowZero'; END IF;
    -- A line of such a document that this transaction made and nothing says it supplied is not its own.
    IF EXISTS (SELECT FROM platform.record_creation_occurrences o WHERE (o.tenant_id,o.environment_id,o.writer_xid,o.record_type,o.kind)=(p.tenant_id,p.environment_id,pg_current_xact_id(),bill->>'type','created')
        AND NOT EXISTS (SELECT FROM platform.trust_business_change_documents c JOIN platform.open_item_supplied_lines l ON (l.tenant_id,l.environment_id,l.invocation_id)=(c.tenant_id,c.environment_id,c.invocation_id)
          WHERE (c.tenant_id,c.environment_id,c.change_document_id,l.line_id)=(p.tenant_id,p.environment_id,p.change_document_id,o.record_id))) THEN RAISE EXCEPTION 'standing.otherRecord'; END IF;
    amount := amount*100;
    IF amount IS NULL OR amount<>trunc(amount) OR amount>9000000000000000 THEN RAISE EXCEPTION 'standingYes.noFigure'; END IF;
    RETURN amount::bigint; END IF;
  IF y.measure<>'field' THEN RAISE EXCEPTION 'standingYes.notMeasured'; END IF;
  SELECT CASE WHEN p.made_id IS NULL THEN p.record_type ELSE p.made_type END, coalesce(p.made_id,p.record_id) INTO on_type, on_record;
  said := north_star_internal.standing_record_value(p.tenant_id,p.environment_id,on_type,on_record,y.measure_field);
  IF said IS NULL OR NOT pg_input_is_valid(said,'numeric') THEN RAISE EXCEPTION 'standingYes.noFigure'; END IF;
  amount := said::numeric*100;
  IF amount<0 THEN RAISE EXCEPTION 'standingYes.belowZero'; END IF;
  IF amount<>trunc(amount) OR amount>9000000000000000 THEN RAISE EXCEPTION 'standingYes.noFigure'; END IF;
  IF y.currency_field IS NOT NULL AND north_star_internal.standing_record_value(p.tenant_id,p.environment_id,on_type,on_record,y.currency_field) IS DISTINCT FROM y.currency
    THEN RAISE EXCEPTION 'standingYes.otherCurrency'; END IF;
  RETURN amount::bigint; END $$;

-- The fields whose meaning was signed.
CREATE FUNCTION north_star_internal.standing_yes_named(y platform.standing_yes_terms) RETURNS text[]
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT array_remove(y.fields||y.measure_field||y.currency_field||y.untouched_field,NULL) $$;
-- An owner writes down a standing yes. It gives nothing until they sign it.
CREATE FUNCTION platform.standing_yes_prepare(c uuid, asker text, act text, type text, listed jsonb, terms jsonb, line text) RETURNS uuid
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
#variable_conflict use_column
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  p uuid := north_star_internal.address_principal(); robot uuid; a platform.standing_authorities; y platform.standing_yes_terms; design jsonb; program text; contract text; no text; o jsonb; k jsonb; writes text; BEGIN
  IF NOT north_star_internal.code_open('aloneRecords') THEN RAISE EXCEPTION 'standingYes.closed'; END IF;
  PERFORM 1 FROM platform.active_release_pointers x WHERE (x.tenant_id,x.environment_id)=(t,e) FOR SHARE;
  PERFORM 1 FROM platform.current_policy_epochs x WHERE (x.tenant_id,x.environment_id)=(t,e) FOR SHARE;
  IF NOT north_star_internal.standing_is_owner(t,e,p) THEN RAISE EXCEPTION 'standing.ownerOnly'; END IF;
  IF NOT north_star_internal.schedule_member(c) THEN RAISE EXCEPTION 'standing.unavailable'; END IF;
  program := north_star_internal.standing_program_digest(t,e,c,standing_yes_prepare.asker);
  design := north_star_internal.standing_design(t,e);
  SELECT x.o,x.writes,x.makes INTO o,writes,k FROM north_star_internal.standing_act_of(design,standing_yes_prepare.act) x;
  y := jsonb_populate_record(NULL::platform.standing_yes_terms,jsonb_build_object('fields','[]'::jsonb,'days_back',0,'full_day','person','waiting','person','fixed','{}'::jsonb)
    ||terms-'{tenant_id,environment_id,company_id,authority_id,program_digest,act_contract,act_line,word}'::text[]);
  contract := north_star_internal.standing_act_contract(design,standing_yes_prepare.act,north_star_internal.standing_yes_named(y));
  IF program IS NULL OR contract IS NULL THEN RAISE EXCEPTION 'standing.unavailable'; END IF;
  no := north_star_internal.standing_yes_never(design,standing_yes_prepare.act,type,y);
  IF no IS NOT NULL THEN RAISE EXCEPTION 'standingYes.never' USING DETAIL = no; END IF;
  -- A program that may not prepare it has nothing to be signed for.
  IF standing_yes_prepare.asker LIKE 'workflow:%' AND NOT EXISTS (SELECT FROM platform.active_release_pointers x JOIN platform.workflow_definitions d USING (tenant_id,environment_id,release_id)
      WHERE (x.tenant_id,x.environment_id,d.workflow_id)=(t,e,substr(standing_yes_prepare.asker,10)) AND d.grants->'proposes' ? standing_yes_prepare.act)
    OR standing_yes_prepare.asker LIKE 'app:%' AND NOT EXISTS (SELECT FROM platform.connections k JOIN platform.active_release_pointers x USING (tenant_id,environment_id)
      WHERE (k.tenant_id,k.environment_id,k.company_id,k.connection_id::text)=(t,e,c,substr(standing_yes_prepare.asker,5))
        AND north_star_internal.program_act_line(k,x.release_id,standing_yes_prepare.act) IS NOT NULL) THEN RAISE EXCEPTION 'standingYes.notPrepared'; END IF;
  -- Goods are reviewed with what they cost and where they are kept: those reads belong to the act.
  IF north_star_internal.standing_yes_kind(o,k)='goods' AND jsonb_typeof(listed)='array' THEN
    listed := listed||coalesce((SELECT jsonb_agg(DISTINCT jsonb_build_object('operation',NULL,'permission',n.permission,'resource',n.resource)) FROM platform.active_release_pointers x, LATERAL (
        SELECT need->>'permissionId' AS permission,need->>'resourceId' AS resource FROM jsonb_array_elements(north_star_internal.inventory_stock_operations(t,e,x.release_id)) v, jsonb_array_elements(v->'reads') need
          WHERE v->>'operationId'=standing_yes_prepare.act UNION SELECT c.permission,c.resource FROM north_star_internal.stock_cost_query_reads(x.release_id) c) n
      WHERE (x.tenant_id,x.environment_id)=(t,e) AND n.permission IS NOT NULL AND n.resource IS NOT NULL),'[]'); END IF;
  IF coalesce(jsonb_typeof(listed),'')<>'array' OR jsonb_array_length(listed) NOT BETWEEN 1 AND 64 OR octet_length(listed::text)>32768
    OR EXISTS (SELECT FROM jsonb_array_elements(listed) x WHERE jsonb_typeof(x)<>'object' OR x-'{operation,permission,resource}'::text[]<>'{}'
      OR NOT x ?& '{operation,permission,resource}'::text[] OR jsonb_typeof(x->'operation') NOT IN ('string','null')
      OR jsonb_typeof(x->'permission')<>'string' OR jsonb_typeof(x->'resource')<>'string'
      -- Beside reads, the list holds the act, under the right that the design asks for it, and nothing else.
      OR (x->>'operation' IS NOT NULL AND (x->>'operation' NOT IN (standing_yes_prepare.act,writes) OR x->>'permission'<>o#>>'{permission,targetId}')))
    OR NOT EXISTS (SELECT FROM jsonb_array_elements(listed) x WHERE x->>'operation'=standing_yes_prepare.act)
    THEN RAISE EXCEPTION 'standing.listInvalid'; END IF;
  INSERT INTO platform.standing_stops (tenant_id,environment_id,company_id) VALUES (t,e,c) ON CONFLICT DO NOTHING;
  INSERT INTO platform.standing_robots (tenant_id,environment_id,company_id,asker,created_by) VALUES (t,e,c,standing_yes_prepare.asker,p)
    ON CONFLICT ON CONSTRAINT standing_robots_asker DO NOTHING;
  SELECT x.principal_id INTO STRICT robot FROM platform.standing_robots x WHERE (x.tenant_id,x.environment_id,x.company_id,x.asker)=(t,e,c,standing_yes_prepare.asker);
  INSERT INTO platform.standing_authorities (tenant_id,environment_id,company_id,asker,act,record_type,robot_principal_id,holder_principal_id,allowed)
    VALUES (t,e,c,standing_yes_prepare.asker,standing_yes_prepare.act,type,robot,p,(SELECT jsonb_agg(DISTINCT x) FROM jsonb_array_elements(listed) x)) RETURNING * INTO a;
  IF north_star_internal.standing_holder_lapse(a) IS NOT NULL THEN RAISE EXCEPTION 'standing.notHeld'; END IF;
  y.tenant_id := t; y.environment_id := e; y.company_id := c; y.authority_id := a.authority_id;
  y.program_digest := program; y.act_contract := contract; y.act_line := line;
  y.word := north_star_internal.standing_yes_word(north_star_internal.standing_yes_kind(o,k));
  IF NOT north_star_internal.code_open(y.word) THEN RAISE EXCEPTION 'standingYes.closed'; END IF;
  IF north_star_internal.standing_yes_crosses(a,y) THEN RAISE EXCEPTION 'standingYes.crosses'; END IF;
  INSERT INTO platform.standing_yes_terms SELECT y.*;
  RETURN a.authority_id; END $$;

CREATE FUNCTION north_star_internal.standing_yes_money(n bigint, called text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$ SELECT concat_ws(' ',called,to_char(n/100.0,'FM999,999,999,999,990.00')) $$;
-- A figure as a person reads it: money in its currency, a quantity in its unit; bare: beside one that says it.
CREATE FUNCTION north_star_internal.standing_yes_said(n bigint, y platform.standing_yes_terms, bare boolean DEFAULT false) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE y.measure WHEN 'quantity' THEN trim_scale(round(n/(10::numeric^y.unit_scale),y.unit_scale))::text||CASE WHEN bare THEN '' ELSE ' '||coalesce(y.words->>'unit',y.unit) END
    ELSE CASE WHEN bare THEN to_char(n/100.0,'FM999999999999990.00') ELSE concat_ws(' ',y.currency,to_char(n/100.0,'FM999999999999990.00')) END END $$;
CREATE FUNCTION north_star_internal.standing_yes_shown(n bigint, y platform.standing_yes_terms) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE y.measure WHEN 'quantity' THEN north_star_internal.standing_yes_said(n,y) ELSE north_star_internal.standing_yes_money(n,y.currency) END $$;
CREATE FUNCTION north_star_internal.standing_yes_limits(y platform.standing_yes_terms) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE y.measure WHEN 'none' THEN y.most_count::text||' a day'
    ELSE north_star_internal.standing_yes_shown(y.most_one,y)||' each, '||north_star_internal.standing_yes_shown(y.most_day,y)||' and '||y.most_count::text||' a day' END $$;
-- The signed decision (0092). What is shown and signed is the row, word for word.
CREATE FUNCTION north_star_internal.standing_yes_terms_of(t uuid, e uuid, p uuid, company uuid, kind text, answer text, target uuid) RETURNS jsonb
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE a platform.standing_authorities; y platform.standing_yes_terms; design jsonb; BEGIN
  IF NOT north_star_internal.code_open('aloneRecords') THEN RETURN NULL; END IF;
  PERFORM 1 FROM platform.active_release_pointers x WHERE (x.tenant_id,x.environment_id)=(t,e) FOR SHARE;
  SELECT * INTO a FROM platform.standing_authorities x WHERE (x.tenant_id,x.environment_id,x.company_id,x.authority_id,x.holder_principal_id,x.state)
    =(t,e,company,target,p,'prepared') AND x.asker IS NOT NULL FOR UPDATE;
  IF NOT FOUND OR north_star_internal.standing_holder_lapse(a) IS NOT NULL THEN RETURN NULL; END IF;
  SELECT * INTO STRICT y FROM platform.standing_yes_terms x WHERE (x.tenant_id,x.environment_id,x.authority_id)=(t,e,target);
  design := north_star_internal.standing_design(t,e);
  IF north_star_internal.standing_program_digest(t,e,company,a.asker) IS DISTINCT FROM y.program_digest
    OR north_star_internal.standing_act_contract(design,a.act,north_star_internal.standing_yes_named(y)) IS DISTINCT FROM y.act_contract
    OR NOT north_star_internal.code_open(y.word)
    OR north_star_internal.standing_yes_never(design,a.act,a.record_type,y) IS NOT NULL OR north_star_internal.standing_yes_crosses(a,y) THEN RETURN NULL; END IF;
  -- The page of the signature shows each of these under its name.
  RETURN jsonb_strip_nulls(jsonb_build_object('label','Let “'||(y.words->>'program')||'” do this by itself: '||(y.words->>'act'),
    'program',y.words->>'program','mayDo',(y.words->>'act')||', on '||(y.words->>'type'),'fillsInOnly',y.words->>'fields','whatThatOpens',y.words->>'opens',
    'upTo',north_star_internal.standing_yes_limits(y),'counted',CASE y.measure WHEN 'none' THEN 'No amount is counted here. An order or a draft can lead to money later.'
      WHEN 'quantity' THEN 'By the quantity of every piece of stock it moves, in or out. What the goods cost is booked with them as today, and only the quantity is counted.'
      WHEN 'total' THEN 'By what the lines that it makes come to, never by what the program says.'
      ELSE 'By the amount “'||(y.words->>'amount')||'” as it stands on the record, never by what the program says.' END,
    'dated',CASE WHEN y.days_back>0 THEN 'Today, or up to '||y.days_back::text||' days back.' END,
    'lastDay',y.last_day::text,'leavesAlone','Records where “'||(y.words->>'untouched')||'” is yes.','reasonGiven',y.words->>'reason',
    'aboveTheLimit','Waits for a person, who reads it as today.'||CASE WHEN north_star_internal.workflow_somebody_may(t,e,(SELECT x.o#>>'{permission,targetId}' FROM north_star_internal.standing_act_of(design,a.act) x),company) THEN '' ELSE ' Nobody in this company could say yes to that now.' END,
    'whenTheDayIsFull',CASE y.full_day WHEN 'nextDay' THEN 'What does not fit goes on the next day, in the order it came.' ELSE 'What does not fit waits for a person.' END,
    'waitsAlready',(SELECT count(*)::text||CASE y.waiting WHEN 'too' THEN ' now, and they go as well.' ELSE ' now, and they stay a person’s.' END FROM platform.workflow_proposals w
      WHERE (w.tenant_id,w.environment_id,w.company_id,w.status,w.act,w.record_type)=(t,e,company,'open',a.act,a.record_type) AND north_star_internal.standing_yes_asker(w)=a.asker),
    'goodToKnow','A limit for one does not stop many small ones; only the sum of the day does. Nobody reads one before it is done. What was begun or sent on its way before a stop still ends.'
      ||CASE WHEN a.asker LIKE 'app:%' THEN ' We cannot see the program of an app: this yes ends when who made it, or where its data goes, is changed.' ELSE ' A new version of this program needs a new yes.' END,
    'allYesesTogether',(SELECT count(*)::text||CASE count(*) WHEN 0 THEN ' others stand in this company.' ELSE ' others stand in this company: '||string_agg(north_star_internal.standing_yes_limits(z),'; ' ORDER BY b.authority_id) END
      FROM platform.standing_authorities b JOIN platform.standing_yes_terms z USING (tenant_id,environment_id,authority_id)
      WHERE (b.tenant_id,b.environment_id,b.company_id,b.state)=(t,e,company,'live') AND (b.asker,b.act,b.record_type) IS DISTINCT FROM (a.asker,a.act,a.record_type)),
    'whoAnswersForIt',(SELECT h.display_name FROM platform.staff_accounts h WHERE (h.tenant_id,h.environment_id,h.principal_id)=(t,e,p)),
    'signedText',(jsonb_build_object('authority',a.authority_id,'holder',p,'company',company,'asker',a.asker,'act',a.act,'recordType',a.record_type,'allowed',a.allowed)
      ||to_jsonb(y)-'{tenant_id,environment_id,company_id,authority_id,words}'::text[])::text)); END $$;
-- What waits for an owner's passkey: the newest that was written down for each of the four.
CREATE FUNCTION north_star_internal.standing_yes_choices(t uuid, e uuid) RETURNS TABLE (id uuid, company uuid, created_at timestamptz)
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT DISTINCT ON (a.company_id,a.asker,a.act,a.record_type) a.authority_id,a.company_id,a.prepared_at FROM platform.standing_authorities a
   WHERE (a.tenant_id,a.environment_id,a.state)=(t,e,'prepared') AND a.asker IS NOT NULL AND north_star_internal.code_open('aloneRecords')
     AND NOT EXISTS (SELECT FROM platform.standing_authorities b WHERE (b.tenant_id,b.environment_id,b.company_id,b.asker,b.act,b.record_type)=(a.tenant_id,a.environment_id,a.company_id,a.asker,a.act,a.record_type)
       AND b.granted_at>a.prepared_at)
   ORDER BY a.company_id,a.asker,a.act,a.record_type,a.prepared_at DESC,a.authority_id $$;
CREATE FUNCTION north_star_internal.standing_go_on_choices(t uuid, e uuid) RETURNS TABLE (id uuid, company uuid, created_at timestamptz)
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT s.company_id,s.company_id,s.stopped_at FROM platform.standing_stops s WHERE (s.tenant_id,s.environment_id)=(t,e) AND s.stopped_at IS NOT NULL AND north_star_internal.code_open('aloneRecords') $$;
-- Whether the page of the signatures shows these two at all: not before an owner wrote down a first one.
CREATE FUNCTION platform.standing_yes_offered(t uuid, e uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT north_star_internal.code_open('aloneRecords') AND EXISTS (SELECT FROM platform.standing_stops s WHERE (s.tenant_id,s.environment_id)=(t,e)) $$;
CREATE FUNCTION north_star_internal.standing_yes_consume(proof platform.staff_decision_proofs, facts jsonb) RETURNS text
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE a platform.standing_authorities; BEGIN
  SELECT * INTO STRICT a FROM platform.standing_authorities x WHERE (x.tenant_id,x.environment_id,x.authority_id)=(proof.tenant_id,proof.environment_id,proof.target_ids[1]);
  UPDATE platform.standing_authorities x SET state='ended',stopped_at=clock_timestamp(),stopped_by=proof.principal_id,stop_reason='replaced'
    WHERE (x.tenant_id,x.environment_id,x.company_id,x.asker,x.act,x.record_type,x.state)=(a.tenant_id,a.environment_id,a.company_id,a.asker,a.act,a.record_type,'live');
  UPDATE platform.standing_authorities x SET state='live',proof_id=proof.proof_id,granted_at=clock_timestamp()
    WHERE (x.tenant_id,x.environment_id,x.authority_id)=(a.tenant_id,a.environment_id,a.authority_id);
  RETURN 'complete'; END $$;
INSERT INTO platform.staff_decision_kinds (kind,outcomes,company_mode,max_targets,authority_function,label,display_order,terms_reader,consume_function,choices_reader)
  VALUES ('standingYes','{grant}','required',1,'standing_decision_authority','Let a program do something by itself',91,'standing_yes_terms_of','standing_yes_consume','standing_yes_choices');

-- One press stops all code of a company that acts by itself; to let it go on is signed like a new yes, so that
-- whoever takes over the pages starts nothing again that an owner stopped.
CREATE FUNCTION platform.standing_yes_stop_all(c uuid) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); p uuid := north_star_internal.address_principal(); BEGIN
  PERFORM 1 FROM platform.current_policy_epochs x WHERE (x.tenant_id,x.environment_id)=(t,e) FOR SHARE;
  IF NOT north_star_internal.standing_is_owner(t,e,p) OR NOT north_star_internal.schedule_member(c) THEN RAISE EXCEPTION 'standing.ownerOnly'; END IF;
  INSERT INTO platform.standing_stops (tenant_id,environment_id,company_id) VALUES (t,e,c) ON CONFLICT DO NOTHING;
  UPDATE platform.standing_stops x SET stopped_at=clock_timestamp(),stopped_by=p WHERE (x.tenant_id,x.environment_id,x.company_id)=(t,e,c) AND x.stopped_at IS NULL;
  RETURN FOUND; END $$;
CREATE FUNCTION north_star_internal.standing_go_on_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF OLD.stopped_at IS NOT NULL AND NEW.stopped_at IS NULL AND NOT EXISTS (SELECT FROM platform.staff_decision_proofs d JOIN platform.staff_decision_receipts r USING (tenant_id,environment_id,proof_id)
      WHERE (d.tenant_id,d.environment_id,d.company_id,d.proof_id,d.decision_kind)=(NEW.tenant_id,NEW.environment_id,NEW.company_id,NEW.went_on_by,'standingYesGoOn') AND r.refusal IS NULL AND d.expires_at>OLD.stopped_at)
    THEN RAISE EXCEPTION 'standing.proofRequired'; END IF;
  RETURN NEW; END $$;
CREATE CONSTRAINT TRIGGER standing_go_on_guard AFTER UPDATE ON platform.standing_stops DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.standing_go_on_guard();
CREATE FUNCTION north_star_internal.standing_go_on_terms(t uuid, e uuid, p uuid, company uuid, kind text, answer text, target uuid) RETURNS jsonb
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE s platform.standing_stops; BEGIN
  IF NOT north_star_internal.code_open('aloneRecords') OR target IS DISTINCT FROM company THEN RETURN NULL; END IF;
  SELECT * INTO s FROM platform.standing_stops x WHERE (x.tenant_id,x.environment_id,x.company_id)=(t,e,company) AND x.stopped_at IS NOT NULL FOR UPDATE;
  IF NOT FOUND THEN RETURN NULL; END IF;
  RETURN jsonb_build_object('label','Let the programs of this company go on','company',company,'stoppedAt',to_char(s.stopped_at AT TIME ZONE 'UTC','YYYY-MM-DD HH24:MI')||' (UTC)',
    'goOn',(SELECT coalesce(string_agg((y.words->>'program')||': '||(y.words->>'act')||', on '||(y.words->>'type')||', '||north_star_internal.standing_yes_limits(y),'; ' ORDER BY a.authority_id),'None: no standing yes is live.')
      FROM platform.standing_authorities a JOIN platform.standing_yes_terms y USING (tenant_id,environment_id,authority_id)
      WHERE (a.tenant_id,a.environment_id,a.company_id,a.state)=(t,e,company,'live') AND a.asker IS NOT NULL),
    'goodToKnow','What waited while everything was stopped is done as well, up to the numbers of the day.'); END $$;
CREATE FUNCTION north_star_internal.standing_go_on_consume(proof platform.staff_decision_proofs, facts jsonb) RETURNS text
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  UPDATE platform.standing_stops x SET stopped_at=NULL,stopped_by=NULL,went_on_by=proof.proof_id
    WHERE (x.tenant_id,x.environment_id,x.company_id)=(proof.tenant_id,proof.environment_id,proof.target_ids[1]) AND x.stopped_at IS NOT NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'decision target unavailable'; END IF;
  RETURN 'complete'; END $$;
INSERT INTO platform.staff_decision_kinds (kind,outcomes,company_mode,max_targets,authority_function,label,display_order,terms_reader,consume_function,choices_reader)
  VALUES ('standingYesGoOn','{grant}','required',1,'standing_decision_authority','Let the programs of a company go on',92,'standing_go_on_terms','standing_go_on_consume','standing_go_on_choices');

-- Worker: leases one open proposal that a live yes covers. It holds nothing, so a person may say yes at any
-- moment: whoever takes the proposal first has it. Without a live yes it is one look at an index.
CREATE FUNCTION platform.standing_yes_claim() RETURNS TABLE (proposal_id uuid, authority_id uuid, lease_token uuid, executor_principal_id uuid,
  holder_principal_id uuid, company_id uuid, asked_by text, work text)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
#variable_conflict use_column
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); a platform.standing_authorities; y platform.standing_yes_terms; p platform.workflow_proposals; today date; token uuid; BEGIN
  IF NOT north_star_internal.code_open('aloneRecords') THEN RETURN; END IF;
  FOR a IN SELECT x.* FROM platform.standing_authorities x JOIN platform.standing_stops s USING (tenant_id,environment_id,company_id)
      WHERE (x.tenant_id,x.environment_id,x.state)=(t,e,'live') AND x.asker IS NOT NULL AND s.stopped_at IS NULL ORDER BY x.authority_id LOOP
    today := north_star_internal.standing_yes_day(t,e,a.company_id);
    SELECT * INTO STRICT y FROM platform.standing_yes_terms x WHERE (x.tenant_id,x.environment_id,x.authority_id)=(t,e,a.authority_id);
    CONTINUE WHEN NOT north_star_internal.code_open(y.word);
    -- What was begun three times and never ended is a person's: nobody holds a lease to say so any more.
    UPDATE platform.standing_yes_asks q SET state='waits',why='It was begun three times and never ended.',lease_token=NULL,lease_until=NULL,at=clock_timestamp()
      WHERE (q.tenant_id,q.environment_id,q.authority_id,q.state)=(t,e,a.authority_id,'leased') AND q.tries>=3 AND q.lease_until<=clock_timestamp();
    SELECT w.* INTO p FROM platform.workflow_proposals w LEFT JOIN platform.standing_yes_asks q ON (q.tenant_id,q.environment_id,q.proposal_id,q.authority_id)=(w.tenant_id,w.environment_id,w.proposal_id,a.authority_id)
      WHERE (w.tenant_id,w.environment_id,w.company_id,w.status,w.act,w.record_type)=(t,e,a.company_id,'open',a.act,a.record_type)
        AND north_star_internal.standing_yes_asker(w)=a.asker
        AND (w.until_at IS NULL OR w.until_at>floor(extract(epoch FROM clock_timestamp())*1000))
        -- What waited already when it was signed is a person's, unless the owner let it go too.
        AND (y.waiting='too' OR w.proposed_at>=a.granted_at)
        AND (q.proposal_id IS NULL OR (q.state='leased' AND q.lease_until<=clock_timestamp()) OR (q.state='full' AND q.full_on<today))
        AND NOT EXISTS (SELECT FROM platform.standing_yes_asks o WHERE (o.tenant_id,o.environment_id,o.proposal_id)=(w.tenant_id,w.environment_id,w.proposal_id)
          AND o.authority_id<>a.authority_id AND (o.state='done' OR (o.state='leased' AND o.lease_until>clock_timestamp())))
      ORDER BY w.proposed_at,w.proposal_id LIMIT 1 FOR UPDATE OF w SKIP LOCKED;
    CONTINUE WHEN NOT FOUND;
    token := gen_random_uuid();
    UPDATE platform.standing_yes_asks o SET state='waits',why='Another standing yes took its place.',lease_token=NULL,lease_until=NULL,at=clock_timestamp()
      WHERE (o.tenant_id,o.environment_id,o.proposal_id,o.state)=(t,e,p.proposal_id,'leased') AND o.authority_id<>a.authority_id;
    INSERT INTO platform.standing_yes_asks AS q (tenant_id,environment_id,company_id,proposal_id,authority_id,state,lease_token,lease_until)
      VALUES (t,e,a.company_id,p.proposal_id,a.authority_id,'leased',token,clock_timestamp()+interval '1 minute')
      ON CONFLICT (tenant_id,environment_id,proposal_id,authority_id) DO UPDATE SET at=clock_timestamp(),state='leased',why=NULL,plainly=NULL,full_on=NULL,pairs=NULL,
        tries=CASE WHEN q.state='full' THEN 1 ELSE q.tries+1 END,lease_token=token,lease_until=clock_timestamp()+interval '1 minute';
    RETURN QUERY SELECT p.proposal_id,a.authority_id,token,a.robot_principal_id,a.holder_principal_id,a.company_id,p.asked_by,'ask:'||p.proposal_id::text;
    RETURN; END LOOP; END $$;
-- Worker: why a person is asked after all, or that the day was full. What was done already is said to nobody
-- as waiting.
CREATE FUNCTION platform.standing_yes_waits(proposal uuid, token uuid, words text, without text, day_full boolean) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  UPDATE platform.standing_yes_asks q SET state=x.state,why=left(btrim(words),500),plainly=left(btrim(without),500),full_on=CASE WHEN x.state='full' THEN x.day END,lease_token=NULL,lease_until=NULL,pairs=NULL,at=clock_timestamp()
    FROM (SELECT y.authority_id,north_star_internal.standing_yes_day(y.tenant_id,y.environment_id,y.company_id) AS day,
        CASE WHEN day_full AND y.full_day='nextDay' THEN 'full' ELSE 'waits' END AS state FROM platform.standing_yes_terms y
        WHERE (y.tenant_id,y.environment_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id())) x
    WHERE (q.tenant_id,q.environment_id,q.proposal_id,q.state,q.lease_token,q.authority_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),proposal,'leased',token,x.authority_id);
  RETURN FOUND; END $$;
-- Worker: whom a leased proposal is answered as and for, read now; the same process enters with the pages'
-- login as that robot, and both logins ask the lease.
CREATE FUNCTION platform.standing_yes_identity(proposal uuid, token uuid) RETURNS TABLE (authority_id uuid, executor_principal_id uuid, executor text, holder_principal_id uuid, company_id uuid, work text, operations text[])
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE a platform.standing_authorities; BEGIN
  SELECT x.* INTO a FROM platform.standing_authorities x JOIN platform.standing_yes_asks q USING (tenant_id,environment_id,authority_id)
    WHERE (q.tenant_id,q.environment_id,q.proposal_id,q.lease_token,q.state)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),proposal,token,'leased');
  a := north_star_internal.standing_open(a.authority_id,a.robot_principal_id,'ask:'||proposal::text,token,false);
  IF a.authority_id IS NULL THEN RETURN; END IF;
  RETURN QUERY SELECT a.authority_id,a.robot_principal_id,'robot',a.holder_principal_id,a.company_id,'ask:'||proposal::text,
    ARRAY(SELECT DISTINCT x->>'operation' FROM jsonb_array_elements(a.allowed) x WHERE x->>'operation' IS NOT NULL); END $$;

-- The robot's own look at the one proposal it has leased, as the pages read theirs.
CREATE FUNCTION platform.standing_yes_row(proposal uuid) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE a platform.standing_authorities := north_star_internal.standing_open_here(false); BEGIN
  IF a.authority_id IS NULL OR a.asker IS NULL OR north_star_internal.standing_ask_named(current_setting('north_star.standing_work',true)) IS DISTINCT FROM proposal THEN RETURN NULL; END IF;
  RETURN (SELECT jsonb_build_object('proposal_id',p.proposal_id,'company_id',p.company_id,'act',p.act,'record_type',p.record_type,'record_id',p.record_id,
      'asked_by',p.asked_by,'workflow_id',p.workflow_id,'run_id',p.run_id,'cursor',p.cursor,'proposed_at',p.proposed_at,'status',p.status,
      'plan',CASE WHEN p.plan IS NOT NULL THEN convert_from(p.plan,'UTF8')::jsonb END,
      'digest',CASE p.asked_by WHEN 'app' THEN north_star_internal.program_ask_digest(p) ELSE p.plan_digest END,
      'app_input',p.app_input,'app_seen',p.app_seen,'fixed',y.fixed,'measure',y.measure)
    FROM platform.workflow_proposals p, platform.standing_yes_terms y
    WHERE (p.tenant_id,p.environment_id,p.proposal_id)=(a.tenant_id,a.environment_id,proposal)
      AND (y.tenant_id,y.environment_id,y.authority_id)=(a.tenant_id,a.environment_id,a.authority_id)); END $$;

-- Whether the caller answers this very proposal under a yes that stands now, all of it asked under lock.
CREATE FUNCTION north_star_internal.standing_yes_answers(proposal uuid) RETURNS boolean
LANGUAGE sql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(current_setting('north_star.standing_work',true),'')='ask:'||proposal::text
    AND (north_star_internal.standing_open_here(true)).asker IS NOT NULL $$;
DO $$ DECLARE x record; said text; BEGIN
  FOR x IN SELECT * FROM (VALUES
    ('north_star_internal.workflow_answerable(uuid,text)', 'IF person IS NULL OR north_star_internal.is_not_a_person(t,e,person) THEN',
      'IF person IS NULL OR (north_star_internal.is_not_a_person(t,e,person) AND NOT north_star_internal.standing_yes_answers(proposal)) THEN'),
    ('north_star_internal.program_ask_answerable(platform.workflow_proposals,text)', 'OR coalesce(current_setting(''north_star.standing_authority_id'', true), '''') <> '''' THEN',
      'OR (coalesce(current_setting(''north_star.standing_authority_id'', true), '''') <> '''' AND NOT north_star_internal.standing_yes_answers(asked.proposal_id)) THEN')
  ) AS v(routine, was, becomes) LOOP
    said := pg_catalog.pg_get_functiondef(x.routine::regprocedure);
    IF length(said) - length(replace(said, x.was, '')) IS DISTINCT FROM length(x.was) THEN
      RAISE EXCEPTION 'standing yes: % no longer asks what is exchanged here', x.routine; END IF;
    EXECUTE replace(said, x.was, x.becomes); END LOOP; END $$;

-- The yes itself, first thing in the transaction of the act. 'taken', or in words why a person is asked.
CREATE FUNCTION platform.standing_yes_take(proposal uuid, digest text, line text) RETURNS TABLE (answer text, why text, seen jsonb, revision bigint)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  a platform.standing_authorities; y platform.standing_yes_terms; p platform.workflow_proposals; design jsonb; live uuid; today date; no text; sent text[]; made text; writes text; BEGIN
  SELECT x.release_id INTO live FROM platform.active_release_pointers x WHERE (x.tenant_id,x.environment_id)=(t,e) FOR SHARE;
  a := north_star_internal.standing_open_here(true);
  IF a.authority_id IS NULL OR a.asker IS NULL OR north_star_internal.standing_ask_named(current_setting('north_star.standing_work',true)) IS DISTINCT FROM proposal THEN
    answer := 'refused'; why := 'The standing yes does not stand any more.'; RETURN NEXT; RETURN; END IF;
  SELECT * INTO STRICT y FROM platform.standing_yes_terms x WHERE (x.tenant_id,x.environment_id,x.authority_id)=(t,e,a.authority_id);
  SELECT * INTO STRICT p FROM platform.workflow_proposals x WHERE (x.tenant_id,x.environment_id,x.proposal_id)=(t,e,proposal);
  today := north_star_internal.standing_yes_day(t,e,a.company_id);
  design := north_star_internal.standing_design(t,e);
  -- What was signed is compared once for each release; the design of one never changes.
  IF NOT EXISTS (SELECT FROM platform.standing_yes_checked k WHERE (k.tenant_id,k.environment_id,k.authority_id,k.release_id)=(t,e,a.authority_id,live)) THEN
    IF north_star_internal.standing_act_contract(design,a.act,north_star_internal.standing_yes_named(y)) IS DISTINCT FROM y.act_contract
      THEN no := 'The act changed since the standing yes was signed: '||coalesce(north_star_internal.standing_yes_never(design,a.act,a.record_type,y),'something works with it that did not then')||'.';
    ELSE no := north_star_internal.standing_yes_never(design,a.act,a.record_type,y);
      IF no IS NOT NULL THEN no := 'It is never done by itself: '||no||'.';
      ELSE INSERT INTO platform.standing_yes_checked VALUES (t,e,a.authority_id,live) ON CONFLICT DO NOTHING; END IF; END IF; END IF;
  -- What the program sends in: fields, and where a record is made also links.
  sent := ARRAY(SELECT jsonb_object_keys(coalesce(p.app_input->'values','{}')||coalesce(p.app_input->'links','{}')
    ||CASE WHEN p.plan IS NULL THEN '{}' ELSE coalesce(convert_from(p.plan,'UTF8')::jsonb#>'{input,patch}','{}') END));
  why := CASE
    WHEN today IS NULL THEN 'The company has no calendar, so no day to count in.'
    WHEN y.last_day<today THEN 'The standing yes ended on '||y.last_day::text||'.'
    WHEN north_star_internal.standing_program_digest(t,e,a.company_id,a.asker) IS DISTINCT FROM y.program_digest THEN 'The program changed since the standing yes was signed.'
    WHEN line IS DISTINCT FROM y.act_line THEN 'The act changed since the standing yes was signed.'
    WHEN no IS NOT NULL THEN no
    WHEN NOT sent<@y.fields THEN 'It fills in something that the standing yes does not name.'
    WHEN y.untouched_field IS NOT NULL AND north_star_internal.standing_record_value(t,e,p.record_type,p.record_id,y.untouched_field)='true' THEN 'The record says that only a person may touch it.' END;
  IF why IS NOT NULL THEN answer := 'waits'; RETURN NEXT; RETURN; END IF;
  SELECT k.answer,k.seen INTO answer,seen FROM platform.workflow_take_proposal(proposal,digest) k;
  IF answer='taken' AND EXISTS (SELECT FROM jsonb_array_elements(seen) n WHERE (n->>'archived')::boolean OR NOT EXISTS (
      SELECT FROM jsonb_array_elements(CASE WHEN p.plan IS NULL THEN p.app_seen ELSE convert_from(p.plan,'UTF8')::jsonb->'seen' END) w
        WHERE (w->>'recordTypeId',w->>'recordId',w->>'revision')=(n->>'recordTypeId',n->>'recordId',n->>'revision'))) THEN answer := 'changed'; END IF;
  IF answer<>'taken' THEN why := CASE answer WHEN 'changed' THEN 'Something it goes by was changed since the program prepared it.' ELSE 'It cannot be answered any more.' END; RETURN NEXT; RETURN; END IF;
  SELECT n.revision INTO revision FROM north_star_internal.workflow_record_now(t,e,live,a.record_type,p.record_id) n WHERE NOT n.archived;
  IF NOT FOUND THEN answer := 'waits'; why := 'Its record is not there any more.'; RETURN NEXT; RETURN; END IF;
  SELECT x.writes,(SELECT l.type FROM north_star_internal.standing_act_leaves(design,a.act) l) INTO writes,made FROM north_star_internal.standing_act_of(design,a.act) x;
  UPDATE platform.standing_yes_asks q SET pairs=jsonb_build_array(jsonb_build_object('operation',writes,'key',proposal,'type',coalesce(made,a.record_type),'record',CASE WHEN made IS NULL THEN p.record_id END)
      ||CASE WHEN cardinality(y.fields)>0 THEN jsonb_build_object('fields',to_jsonb(y.fields)) ELSE '{}' END)
    WHERE (q.tenant_id,q.environment_id,q.proposal_id,q.authority_id)=(t,e,proposal,a.authority_id);
  RETURN NEXT; END $$;

-- The count, last thing in the transaction of the act: what it came to is read here, and the day takes it or
-- all of it is undone. The numbers are told for the words that a person reads.
CREATE FUNCTION platform.standing_yes_count(proposal uuid) RETURNS TABLE (counted boolean, why text, plainly text, day_full boolean)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE a platform.standing_authorities := north_star_internal.standing_open_here(true); y platform.standing_yes_terms; p platform.workflow_proposals; d platform.standing_yes_days; money bigint; total bigint := 0; today date; one_in text; BEGIN
  counted := false; day_full := false;
  SELECT x.* INTO p FROM platform.workflow_proposals x WHERE (x.tenant_id,x.environment_id,x.proposal_id)=(a.tenant_id,a.environment_id,proposal);
  IF a.asker IS NULL OR p.status IS DISTINCT FROM 'done' OR p.taken_xid IS DISTINCT FROM pg_current_xact_id() OR p.answered_by IS DISTINCT FROM a.robot_principal_id
    OR north_star_internal.standing_ask_named(current_setting('north_star.standing_work',true)) IS DISTINCT FROM proposal THEN RAISE EXCEPTION 'standingYes.nothingDone'; END IF;
  SELECT * INTO STRICT y FROM platform.standing_yes_terms x WHERE (x.tenant_id,x.environment_id,x.authority_id)=(a.tenant_id,a.environment_id,a.authority_id);
  today := north_star_internal.standing_yes_day(a.tenant_id,a.environment_id,a.company_id);
  money := north_star_internal.standing_yes_figure(p,y);
  one_in := CASE y.measure WHEN 'none' THEN NULL ELSE y.measure||' '||coalesce(y.currency,y.unit,y.measure_field) END;
  INSERT INTO platform.standing_yes_days VALUES (a.tenant_id,a.environment_id,a.company_id,a.asker,a.act,a.record_type,today,0) ON CONFLICT DO NOTHING;
  -- The one lock of the day: two at once come here one after the other.
  SELECT * INTO STRICT d FROM platform.standing_yes_days x WHERE (x.tenant_id,x.environment_id,x.company_id,x.asker,x.act,x.record_type,x.day)=(a.tenant_id,a.environment_id,a.company_id,a.asker,a.act,a.record_type,today) FOR UPDATE;
  IF one_in IS NOT NULL THEN
    SELECT coalesce(max(x.sum),0) INTO total FROM platform.standing_yes_sums x WHERE (x.tenant_id,x.environment_id,x.company_id,x.asker,x.act,x.record_type,x.day,x.counted_in)
      =(a.tenant_id,a.environment_id,a.company_id,a.asker,a.act,a.record_type,today,one_in); END IF;
  total := total+money;
  why := CASE WHEN y.measure<>'none' AND money>y.most_one THEN north_star_internal.standing_yes_said(money,y)||' is above '||north_star_internal.standing_yes_said(y.most_one,y,true)||', the most for one.'
    WHEN d.n>=y.most_count THEN 'It would be number '||(d.n+1)::text||' of the day, and '||y.most_count::text||' are allowed.'
    WHEN y.measure<>'none' AND total>y.most_day THEN north_star_internal.standing_yes_said(total,y)||' that day would be above '||north_star_internal.standing_yes_said(y.most_day,y,true)||', the most for a day.' END;
  -- The same without a figure, for whoever may not read the field.
  plainly := CASE WHEN why IS NULL THEN NULL WHEN y.measure<>'none' AND money>y.most_one THEN 'It is above the most for one that was signed.'
    WHEN d.n>=y.most_count THEN why ELSE 'With it the day would come to more than was signed.' END;
  IF why IS NOT NULL THEN day_full := NOT (y.measure<>'none' AND money>y.most_one); RETURN NEXT; RETURN; END IF;
  UPDATE platform.standing_yes_days x SET n=x.n+1 WHERE (x.tenant_id,x.environment_id,x.company_id,x.asker,x.act,x.record_type,x.day)=(a.tenant_id,a.environment_id,a.company_id,a.asker,a.act,a.record_type,today) RETURNING * INTO d;
  IF one_in IS NOT NULL THEN
    INSERT INTO platform.standing_yes_sums AS x VALUES (a.tenant_id,a.environment_id,a.company_id,a.asker,a.act,a.record_type,today,one_in,money)
      ON CONFLICT (tenant_id,environment_id,company_id,asker,act,record_type,day,counted_in) DO UPDATE SET sum=x.sum+money; END IF;
  -- Closed with the count: whatever is written after it is refused by the guards.
  UPDATE platform.standing_yes_asks q SET state='done',lease_token=NULL,lease_until=NULL,figure=money,day=today,day_n=d.n,day_sum=total,done_xid=pg_current_xact_id(),at=clock_timestamp()
    WHERE (q.tenant_id,q.environment_id,q.proposal_id,q.state,q.authority_id)=(a.tenant_id,a.environment_id,proposal,'leased',a.authority_id);
  IF NOT FOUND THEN RAISE EXCEPTION 'standingYes.nothingDone'; END IF;
  counted := true; RETURN NEXT; END $$;

-- At the commit: what a robot answered was counted by this very transaction, and still comes to what was
-- counted. It hangs on the proposals alone, so nobody without such code pays for it.
CREATE FUNCTION north_star_internal.standing_yes_kept() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE q platform.standing_yes_asks; y platform.standing_yes_terms; p platform.workflow_proposals; BEGIN
  IF NOT platform.is_standing_robot(NEW.tenant_id,NEW.answered_by) THEN RETURN NULL; END IF;
  SELECT * INTO STRICT p FROM platform.workflow_proposals x WHERE (x.tenant_id,x.environment_id,x.proposal_id)=(NEW.tenant_id,NEW.environment_id,NEW.proposal_id);
  SELECT * INTO q FROM platform.standing_yes_asks x WHERE (x.tenant_id,x.environment_id,x.proposal_id,x.state)=(NEW.tenant_id,NEW.environment_id,NEW.proposal_id,'done');
  IF NOT FOUND OR q.done_xid IS DISTINCT FROM p.taken_xid THEN RAISE EXCEPTION 'standingYes.notCounted'; END IF;
  IF p.taken_xid IS DISTINCT FROM pg_current_xact_id() THEN RETURN NULL; END IF;
  SELECT * INTO STRICT y FROM platform.standing_yes_terms x WHERE (x.tenant_id,x.environment_id,x.authority_id)=(q.tenant_id,q.environment_id,q.authority_id);
  IF north_star_internal.standing_yes_figure(p,y) IS DISTINCT FROM q.figure THEN RAISE EXCEPTION 'standingYes.otherFigure'; END IF;
  RETURN NULL; END $$;
CREATE CONSTRAINT TRIGGER standing_yes_kept AFTER UPDATE ON platform.workflow_proposals DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW WHEN (NEW.status = 'done' AND NEW.answered_by IS NOT NULL) EXECUTE FUNCTION north_star_internal.standing_yes_kept();

-- For the owners of a company: each yes, what was signed, how it stands and what it did today. `needs`: it
-- ended by itself, or it does far more today than on its ordinary day (as DOOR-2 says it of an app), so every
-- owner is told on every page until they look after it.
CREATE FUNCTION north_star_internal.standing_yes_list(c uuid) RETURNS TABLE (authority_id uuid, asker text, act text, record_type text, program text, may_do text, counts text, holder text, stands text,
  signed_at timestamptz, last_day date, used integer, used_sum text, ordinary integer, waiting integer, needs boolean, prepared_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  WITH d AS MATERIALIZED (SELECT north_star_internal.standing_yes_day(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c) AS today),
  live AS MATERIALIZED (SELECT x.release_id, CASE WHEN EXISTS (SELECT FROM platform.standing_authorities a WHERE (a.tenant_id,a.environment_id,a.company_id,a.state)=(x.tenant_id,x.environment_id,c,'live') AND a.asker IS NOT NULL
      AND NOT EXISTS (SELECT FROM platform.standing_yes_checked k WHERE (k.tenant_id,k.environment_id,k.authority_id,k.release_id)=(x.tenant_id,x.environment_id,a.authority_id,x.release_id)))
      THEN north_star_internal.standing_design(x.tenant_id,x.environment_id) END AS design
    FROM platform.active_release_pointers x WHERE (x.tenant_id,x.environment_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id())),
  told AS (SELECT a.*,y.words,y.last_day,north_star_internal.standing_yes_limits(y) AS counts,h.display_name,coalesce(u.n,0) AS n,
      CASE WHEN y.measure<>'none' THEN north_star_internal.standing_yes_shown((SELECT coalesce(max(x.sum),0)::bigint FROM platform.standing_yes_sums x WHERE (x.tenant_id,x.environment_id,x.company_id,x.asker,x.act,x.record_type,x.day,x.counted_in)
        =(a.tenant_id,a.environment_id,a.company_id,a.asker,a.act,a.record_type,d.today,y.measure||' '||coalesce(y.currency,y.unit,y.measure_field))),y) END AS sum_words,
      (SELECT coalesce(percentile_disc(0.5) WITHIN GROUP (ORDER BY o.n),0) FROM platform.standing_yes_days o WHERE (o.tenant_id,o.environment_id,o.company_id,o.asker,o.act,o.record_type)
        =(a.tenant_id,a.environment_id,a.company_id,a.asker,a.act,a.record_type) AND o.day<d.today AND o.day>=d.today-28) AS ordinary,
      (SELECT count(*)::int FROM platform.standing_yes_asks q JOIN platform.workflow_proposals p USING (tenant_id,environment_id,proposal_id)
        WHERE (q.tenant_id,q.environment_id,q.authority_id)=(a.tenant_id,a.environment_id,a.authority_id) AND q.state IN ('waits','full') AND p.status='open') AS waiting,
      CASE a.state WHEN 'prepared' THEN 'unsigned' WHEN 'ended' THEN 'ended' WHEN 'suspended' THEN 'suspended'
        ELSE CASE WHEN EXISTS (SELECT FROM platform.standing_stops s WHERE (s.tenant_id,s.environment_id,s.company_id)=(a.tenant_id,a.environment_id,a.company_id) AND s.stopped_at IS NOT NULL) THEN 'stopped'
          WHEN NOT EXISTS (SELECT FROM platform.standing_yes_checked k WHERE (k.tenant_id,k.environment_id,k.authority_id,k.release_id)=(a.tenant_id,a.environment_id,a.authority_id,live.release_id))
            AND north_star_internal.standing_act_contract(live.design,a.act,north_star_internal.standing_yes_named(y)) IS DISTINCT FROM y.act_contract THEN 'act'
          WHEN north_star_internal.standing_program_digest(a.tenant_id,a.environment_id,a.company_id,a.asker) IS DISTINCT FROM y.program_digest THEN 'program'
          WHEN d.today IS NULL THEN 'calendar' WHEN y.last_day<d.today THEN 'over' ELSE 'on' END END AS stands
    FROM platform.standing_authorities a JOIN platform.standing_yes_terms y USING (tenant_id,environment_id,authority_id)
    JOIN platform.staff_accounts h ON (h.tenant_id,h.environment_id,h.principal_id)=(a.tenant_id,a.environment_id,a.holder_principal_id) CROSS JOIN d CROSS JOIN live
    LEFT JOIN platform.standing_yes_days u ON (u.tenant_id,u.environment_id,u.company_id,u.asker,u.act,u.record_type,u.day)=(a.tenant_id,a.environment_id,a.company_id,a.asker,a.act,a.record_type,d.today)
   WHERE (a.tenant_id,a.environment_id,a.company_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c)
     AND north_star_internal.standing_is_owner(a.tenant_id,a.environment_id,north_star_internal.address_principal())
     -- Of one that was only written down, the newest; one that another took the place of says nothing more.
     AND NOT (a.state IN ('prepared','ended','suspended') AND EXISTS (SELECT FROM platform.standing_authorities b WHERE (b.tenant_id,b.environment_id,b.company_id,b.asker,b.act,b.record_type)
       =(a.tenant_id,a.environment_id,a.company_id,a.asker,a.act,a.record_type) AND b.prepared_at>a.prepared_at)))
  SELECT t.authority_id,t.asker,t.act,t.record_type,t.words->>'program',(t.words->>'act')||', on '||(t.words->>'type'),t.counts,t.display_name,t.stands,t.granted_at,t.last_day,t.n,t.sum_words,t.ordinary,t.waiting,
      t.stands IN ('suspended','program','act','calendar') OR (t.stands='on' AND t.n>greatest(50,5*t.ordinary)),t.prepared_at
    FROM told t ORDER BY t.prepared_at DESC,t.authority_id
$$;

-- Beside documents that this reader was given already: which of them a program did by itself, under whose yes.
CREATE FUNCTION platform.standing_yes_told(documents uuid[]) RETURNS TABLE (document_id uuid, program text, holder text, signed_at timestamptz, measure text, called_in text,
  most_count integer, most_one bigint, most_day bigint, figure bigint, day_n integer, day_sum bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT p.change_document_id,y.words->>'program',h.display_name,a.granted_at,y.measure,coalesce(y.currency,y.unit),y.most_count,y.most_one,y.most_day,q.figure,q.day_n,q.day_sum
    FROM platform.workflow_proposals p JOIN platform.standing_yes_asks q USING (tenant_id,environment_id,proposal_id)
    JOIN platform.standing_authorities a USING (tenant_id,environment_id,authority_id) JOIN platform.standing_yes_terms y USING (tenant_id,environment_id,authority_id)
    JOIN platform.staff_accounts h ON (h.tenant_id,h.environment_id,h.principal_id)=(a.tenant_id,a.environment_id,a.holder_principal_id)
   WHERE (p.tenant_id,p.environment_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id()) AND q.state='done' AND p.change_document_id=ANY(documents)
$$;
-- Why a proposal waits for a person although a standing yes covers its act; for who may see the proposal.
CREATE FUNCTION platform.standing_yes_why(proposals uuid[]) RETURNS TABLE (proposal_id uuid, why text, plainly text, counted_by text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT DISTINCT ON (q.proposal_id) q.proposal_id,q.why,q.plainly,y.measure_field FROM platform.standing_yes_asks q JOIN platform.standing_yes_terms y USING (tenant_id,environment_id,authority_id)
   WHERE (q.tenant_id,q.environment_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id()) AND q.state IN ('waits','full') AND q.proposal_id=ANY(proposals)
     AND NOT north_star_internal.is_not_a_person(q.tenant_id,q.environment_id,nullif(current_setting('north_star.principal_id',true),'')::uuid)
   ORDER BY q.proposal_id,q.at DESC
$$;

DO $$ DECLARE fn regprocedure; BEGIN
  FOR fn IN SELECT p.oid::regprocedure FROM pg_proc p WHERE p.pronamespace IN ('platform'::regnamespace,'north_star_internal'::regnamespace)
      AND (p.proname LIKE 'standing\_%' OR p.proname='code_open') AND p.proname NOT IN ('standing_authority_prepare','standing_authority_end','standing_authority_list','standing_authority_grants','standing_authority_for_occurrence') LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC',fn); END LOOP; END $$;
GRANT EXECUTE ON FUNCTION platform.standing_yes_prepare(uuid,text,text,text,jsonb,jsonb,text),platform.standing_yes_stop_all(uuid),platform.standing_yes_row(uuid),
  platform.standing_yes_take(uuid,text,text),platform.standing_yes_count(uuid),north_star_internal.standing_yes_list(uuid),platform.standing_yes_told(uuid[]),platform.standing_yes_why(uuid[]) TO north_star_runtime;
GRANT EXECUTE ON FUNCTION north_star_internal.standing_yes_list(uuid) TO north_star_module_runtime;
-- Who may ask for what, for the form of an owner: a workflow by what it proposes, an app by what its role lets
-- it ask a person for.
CREATE FUNCTION platform.standing_yes_askers(c uuid) RETURNS TABLE (asker text, name text, acts text[])
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT 'workflow:'||d.workflow_id,replace(d.workflow_id,'_',' '),ARRAY(SELECT jsonb_array_elements_text(d.grants->'proposes'))
    FROM platform.active_release_pointers p JOIN platform.workflow_definitions d USING (tenant_id,environment_id,release_id)
   WHERE (p.tenant_id,p.environment_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id()) AND jsonb_typeof(d.grants->'proposes')='array'
     AND north_star_internal.standing_is_owner(p.tenant_id,p.environment_id,north_star_internal.address_principal()) AND north_star_internal.schedule_member(c)
  UNION ALL
  SELECT 'app:'||k.connection_id::text,x.name,ARRAY(SELECT o->>'operationId' FROM jsonb_array_elements(north_star_internal.workflow_release_projection(p.tenant_id,p.environment_id,p.release_id,'operation-catalog')->'operations') o
        WHERE o->>'lifecycle'='active' AND north_star_internal.program_act_line(k,p.release_id,o->>'operationId') IS NOT NULL)
    FROM platform.active_release_pointers p JOIN platform.connections k USING (tenant_id,environment_id) JOIN platform.connection_programs x USING (connection_id)
   WHERE (p.tenant_id,p.environment_id,k.company_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c) AND k.status='active'
     AND north_star_internal.standing_is_owner(p.tenant_id,p.environment_id,north_star_internal.address_principal()) AND north_star_internal.schedule_member(c)
$$;
REVOKE ALL ON FUNCTION platform.standing_yes_askers(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.standing_yes_askers(uuid) TO north_star_runtime;

-- DOOR-2's two lists take in what an app did under a standing yes.
CREATE OR REPLACE FUNCTION north_star_internal.program_did_read(company uuid, only_these uuid[], since timestamptz, most integer)
RETURNS TABLE (act_id uuid, connection_id uuid, name text, done_at timestamptz, operation text, makes boolean, record_type text, record_id text, revision bigint, changes jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT * FROM (
    SELECT a.act_id, a.connection_id, x.name, a.opened_at, a.operation, a.makes, a.record_type, a.record_id::text, d.revision, d.changes
    FROM north_star_internal.program_app_rights(company) may
    CROSS JOIN LATERAL (SELECT * FROM platform.connection_acts y
        WHERE (y.tenant_id, y.environment_id, y.company_id) = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), company) AND y.stands = 'done'
          AND (only_these IS NULL OR y.act_id = ANY (only_these)) AND y.opened_at >= greatest(since, clock_timestamp() - interval '90 days')
        ORDER BY y.opened_at DESC, y.act_id LIMIT most) a
    JOIN platform.connection_programs x USING (connection_id)
    JOIN platform.trust_business_change_documents d ON (d.tenant_id, d.environment_id, d.invocation_id) = (a.tenant_id, a.environment_id, a.invocation_id)
   WHERE may.owner
   UNION ALL
   SELECT p.proposal_id, p.connection_id, x.name || ', under a standing yes', p.answered_at, p.act, (p.made_type, p.made_id) IS DISTINCT FROM (p.record_type, p.record_id), d.record_type, d.record_id, d.revision, d.changes
    FROM north_star_internal.program_app_rights(company) may
    CROSS JOIN LATERAL (SELECT q.* FROM platform.workflow_proposals q JOIN platform.standing_yes_asks k USING (tenant_id, environment_id, proposal_id)
        WHERE (q.tenant_id, q.environment_id, q.company_id, q.asked_by, k.state) = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), company, 'app', 'done')
          AND (only_these IS NULL OR q.proposal_id = ANY (only_these)) AND q.answered_at >= greatest(since, clock_timestamp() - interval '90 days')
        ORDER BY q.answered_at DESC, q.proposal_id LIMIT most) p
    JOIN platform.connection_programs x USING (connection_id)
    JOIN platform.trust_business_change_documents d ON (d.tenant_id, d.environment_id, d.change_document_id) = (p.tenant_id, p.environment_id, p.change_document_id)
   WHERE may.owner) every(act_id, connection_id, name, done_at, operation, makes, record_type, record_id, revision, changes)
  ORDER BY done_at DESC, act_id LIMIT most
$$;
CREATE OR REPLACE FUNCTION north_star_internal.program_unusual_read(company uuid)
RETURNS TABLE (connection_id uuid, revision bigint, name text, today integer, ordinary integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  WITH days AS (
    SELECT y.connection_id, y.day, y.done FROM platform.connection_act_days y JOIN platform.connections c USING (connection_id)
      WHERE (c.tenant_id, c.environment_id, c.company_id) = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), company)
    UNION ALL SELECT substr(y.asker, 5)::uuid, y.day, y.n FROM platform.standing_yes_days y
      WHERE (y.tenant_id, y.environment_id, y.company_id) = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), company) AND y.asker LIKE 'app:%'),
  each AS (SELECT x.connection_id, x.day, sum(x.done)::int AS done FROM days x GROUP BY x.connection_id, x.day)
  SELECT c.connection_id, c.revision, x.name, d.done, coalesce(o.ordinary, 0)
    FROM north_star_internal.program_app_rights(company) may
    JOIN platform.connections c ON (c.tenant_id, c.environment_id, c.company_id) = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), company) AND c.status = 'active'
    JOIN platform.connection_programs x USING (connection_id)
    JOIN each d ON d.connection_id = c.connection_id AND d.day = north_star_internal.program_day(c)
    CROSS JOIN LATERAL (SELECT percentile_disc(0.5) WITHIN GROUP (ORDER BY y.done) AS ordinary FROM each y
        WHERE y.connection_id = c.connection_id AND y.day < d.day AND y.day >= d.day - 28) o
   WHERE (may.owner OR may.manages) AND d.done > greatest(50, 5 * coalesce(o.ordinary, 0))
$$;

GRANT EXECUTE ON FUNCTION platform.standing_yes_offered(uuid,uuid) TO north_star_identity;
GRANT EXECUTE ON FUNCTION platform.standing_yes_claim(),platform.standing_yes_waits(uuid,uuid,text,text,boolean),platform.standing_yes_identity(uuid,uuid) TO north_star_workflow_worker;

-- What each new table and column holds, for whoever erases words of a person (0467).
SELECT north_star_internal.erasing_answer(x.named, NULL, false, x.why, x.goes, '', '', x.wordless) FROM (VALUES
  ('standing_yes_terms','who may do what, and how they sign in','','measure measure_field currency currency_field unit fields last_day full_day waiting untouched_field fixed program_digest act_contract act_line word words'),
  ('standing_yes_days','that it was done, and how often; no value of a record','','asker act record_type day'),
  ('standing_yes_sums','that it was done, and what it came to in all','','asker act record_type day counted_in'),
  ('standing_yes_asks','that it was looked at, and how that ended','why plainly','state pairs day full_on'),
  ('standing_yes_checked','a design, a release or how it is stored','',''),
  ('standing_stops','who may do what, and how they sign in','','')
) x(named,why,goes,wordless);
INSERT INTO north_star_internal.erasing_columns (schema_name,table_name,column_name,answer)
  VALUES ('platform','standing_robots','asker','none'),('platform','standing_authorities','asker','none'),('platform','standing_authorities','act','none'),('platform','standing_authorities','record_type','none');
